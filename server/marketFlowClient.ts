import fs from 'fs';
import path from 'path';
import type {
  EntityCapitalFlowItem,
  FuturesMemberItem,
  FuturesVarietySummary,
  InstitutionalFuturesPayload,
  MarketCapitalFlowPayload,
} from '../src/types/market';
import type { MarginSnapshotInput } from '../src/lib/bottomMainlineEngine';
import { round } from '../src/lib/quantEngine';

const CAPFLOW_CACHE_FILE = path.resolve(process.cwd(), '.data', 'capital_flow_cache.json');

function loadCapFlowCache(tradeDate: string): MarketCapitalFlowPayload | null {
  try {
    if (!fs.existsSync(CAPFLOW_CACHE_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(CAPFLOW_CACHE_FILE, 'utf8')) as MarketCapitalFlowPayload;
    if (raw && raw.dataSource === 'eastmoney_live' && raw.tradeDate === tradeDate) {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

function saveCapFlowCache(payload: MarketCapitalFlowPayload): void {
  try {
    if (payload.dataSource !== 'eastmoney_live') return;
    fs.mkdirSync(path.dirname(CAPFLOW_CACHE_FILE), { recursive: true });
    fs.writeFileSync(CAPFLOW_CACHE_FILE, JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // non-fatal cache write
  }
}

const FUYAO_BASE = 'https://fuyao.aicubes.cn';

const INDEX_FUTURES_META: Array<{
  code: 'IF' | 'IH' | 'IC' | 'IM';
  name: string;
  indexName: string;
}> = [
  { code: 'IF', name: '沪深300股指期货', indexName: '沪深300' },
  { code: 'IH', name: '上证50股指期货', indexName: '上证50' },
  { code: 'IC', name: '中证500股指期货', indexName: '中证500' },
  { code: 'IM', name: '中证1000股指期货', indexName: '中证1000' },
];

// Official EastMoney industry sector codes (verified via push2his.eastmoney.com fflow daykline)
const EM_INDUSTRY_SECTORS: Array<{ secid: string; code: string; name: string }> = [
  { secid: '90.BK1036', code: 'BK1036', name: '半导体' },
  { secid: '90.BK0475', code: 'BK0475', name: '银行' },
  { secid: '90.BK0473', code: 'BK0473', name: '证券' },
  { secid: '90.BK0474', code: 'BK0474', name: '保险' },
  { secid: '90.BK0737', code: 'BK0737', name: '软件开发' },
  { secid: '90.BK0448', code: 'BK0448', name: '通信设备' },
  { secid: '90.BK0447', code: 'BK0447', name: '通信服务' },
  { secid: '90.BK0428', code: 'BK0428', name: '电力行业' },
  { secid: '90.BK0481', code: 'BK0481', name: '汽车整车' },
  { secid: '90.BK1031', code: 'BK1031', name: '光伏设备' },
  { secid: '90.BK1033', code: 'BK1033', name: '电池' },
  { secid: '90.BK0465', code: 'BK0465', name: '化学制药' },
  { secid: '90.BK0477', code: 'BK0477', name: '酿酒行业' },
  { secid: '90.BK0451', code: 'BK0451', name: '房地产开发' },
  { secid: '90.BK0478', code: 'BK0478', name: '有色金属' },
  { secid: '90.BK0437', code: 'BK0437', name: '煤炭行业' },
  { secid: '90.BK0459', code: 'BK0459', name: '电子元件' },
  { secid: '90.BK0458', code: 'BK0458', name: '光学光电子' },
  { secid: '90.BK0486', code: 'BK0486', name: '互联网服务' },
  { secid: '90.BK0450', code: 'BK0450', name: '航运港口' },
  { secid: '90.BK0457', code: 'BK0457', name: '电网设备' },
  { secid: '90.BK0480', code: 'BK0480', name: '航天航空' },
  { secid: '90.BK0456', code: 'BK0456', name: '家电行业' },
  { secid: '90.BK0545', code: 'BK0545', name: '通用设备' },
  { secid: '90.BK0537', code: 'BK0537', name: '专用设备' },
  { secid: '90.BK1029', code: 'BK1029', name: '能源金属' },
  { secid: '90.BK0433', code: 'BK0433', name: '农牧饲渔' },
  { secid: '90.BK0420', code: 'BK0420', name: '航空机场' },
];

async function fetchJsonWithTimeout<T = any>(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 8000
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function getPreviousWeekdayDates(startDate: string, count = 4): string[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate);
  const dt = m
    ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
    : new Date();
  const out: string[] = [];
  for (let i = 0; i < count + 4 && out.length < count; i++) {
    const dow = dt.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      out.push(
        `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
      );
    }
    dt.setUTCDate(dt.getUTCDate() - 1);
  }
  return out;
}

/**
 * Fetch real CFFEX stock-index futures institutional long/short positions
 * from 同花顺扶摇 Financial-API (/api/futures/positions/*).
 */
export async function fetchInstitutionalFuturesPositions(
  apiKey: string,
  tradeDate: string
): Promise<InstitutionalFuturesPayload> {
  const empty: InstitutionalFuturesPayload = {
    tradeDate,
    dataSource: 'unavailable',
    dataSourceNote: '同花顺扶摇期指机构持仓接口暂未返回当日结算数据（通常于交易日 17:00-18:00 后公布）',
    totalLong: 0,
    totalLongChange: 0,
    totalShort: 0,
    totalShortChange: 0,
    totalNet: 0,
    totalNetChange: 0,
    biasLabel: '暂无实盘数据',
    summary: '当前暂未获取到中金所四大股指期货（沪深300 IF / 上证50 IH / 中证500 IC / 中证1000 IM）机构日持仓数据。',
    varieties: [],
  };

  if (!apiKey) return empty;
  const headers = { 'X-api-key': apiKey, Accept: 'application/json' };
  const candidateDates = getPreviousWeekdayDates(tradeDate, 4);

  let matchedDate: string | null = null;
  let varietyRows: any[] = [];

  for (const dt of candidateDates) {
    const json = await fetchJsonWithTimeout<{ code: number; data?: { item?: any[] } }>(
      `${FUYAO_BASE}/api/futures/positions/variety-daily?date=${dt}`,
      headers,
      10000
    );
    const items = json?.code === 0 && Array.isArray(json.data?.item) ? json.data!.item : [];
    const matched = items.filter((it) =>
      INDEX_FUTURES_META.some((m) => m.code === String(it.variety_code || '').toUpperCase())
    );
    if (matched.length > 0) {
      matchedDate = dt;
      varietyRows = matched;
      break;
    }
  }

  if (!matchedDate || varietyRows.length === 0) {
    return empty;
  }

  const companyJson = await fetchJsonWithTimeout<{ code: number; data?: { item?: any[] } }>(
    `${FUYAO_BASE}/api/futures/positions/company-variety-daily?date=${matchedDate}&varieties=IF,IH,IC,IM`,
    headers,
    12000
  );
  const companyItems =
    companyJson?.code === 0 && Array.isArray(companyJson.data?.item)
      ? companyJson.data!.item
      : [];

  const varieties: FuturesVarietySummary[] = [];
  for (const meta of INDEX_FUTURES_META) {
    const vr = varietyRows.find((x) => String(x.variety_code || '').toUpperCase() === meta.code);
    if (!vr) continue;
    const members: FuturesMemberItem[] = companyItems
      .filter((c) => String(c.variety_code || '').toUpperCase() === meta.code && c.company_name)
      .map((c) => ({
        companyName: String(c.company_name),
        longPosition: Math.round(Number(c.long_position ?? 0)),
        longChange: Math.round(Number(c.long_position_change ?? 0)),
        shortPosition: Math.round(Number(c.short_position ?? 0)),
        shortChange: Math.round(Number(c.short_position_change ?? 0)),
        netPosition: Math.round(Number(c.net_position ?? 0)),
        netChange: Math.round(Number(c.net_position_change ?? 0)),
        threeDayNetChange:
          c.three_day_net_change === null || c.three_day_net_change === undefined
            ? null
            : Math.round(Number(c.three_day_net_change)),
        fiveDayNetChange:
          c.five_day_net_change === null || c.five_day_net_change === undefined
            ? null
            : Math.round(Number(c.five_day_net_change)),
        dayMood:
          c.day_mood === null || c.day_mood === undefined ? null : round(Number(c.day_mood), 2),
      }));

    const topLongMembers = [...members]
      .sort((a, b) => b.longPosition - a.longPosition)
      .slice(0, 5);
    const topShortMembers = [...members]
      .sort((a, b) => b.shortPosition - a.shortPosition)
      .slice(0, 5);

    varieties.push({
      varietyCode: meta.code,
      varietyName: meta.name,
      indexName: meta.indexName,
      date: matchedDate,
      volume: Math.round(Number(vr.volume ?? 0)),
      volumeChange: Math.round(Number(vr.volume_change ?? 0)),
      longPosition: Math.round(Number(vr.long_position ?? 0)),
      longChange: Math.round(Number(vr.long_position_change ?? 0)),
      shortPosition: Math.round(Number(vr.short_position ?? 0)),
      shortChange: Math.round(Number(vr.short_position_change ?? 0)),
      netPosition: Math.round(Number(vr.net_position ?? 0)),
      netChange: Math.round(Number(vr.net_position_change ?? 0)),
      mainClosePrice:
        vr.main_close_price === null || vr.main_close_price === undefined
          ? null
          : round(Number(vr.main_close_price), 1),
      mainChangePct:
        vr.main_change_ratio === null || vr.main_change_ratio === undefined
          ? null
          : round(Number(vr.main_change_ratio) * 100, 2),
      topLongMembers,
      topShortMembers,
    });
  }

  const totalLong = varieties.reduce((s, v) => s + v.longPosition, 0);
  const totalLongChange = varieties.reduce((s, v) => s + v.longChange, 0);
  const totalShort = varieties.reduce((s, v) => s + v.shortPosition, 0);
  const totalShortChange = varieties.reduce((s, v) => s + v.shortChange, 0);
  const totalNet = varieties.reduce((s, v) => s + v.netPosition, 0);
  const totalNetChange = varieties.reduce((s, v) => s + v.netChange, 0);

  const biasLabel: InstitutionalFuturesPayload['biasLabel'] =
    totalNet > 0
      ? '机构净偏多'
      : totalNetChange >= 1500
        ? '空头回补偏暖'
        : totalNetChange <= -1500
          ? '空头加码偏谨慎'
          : '多空均衡';

  const dateHint = matchedDate === tradeDate ? `当日 ${matchedDate}` : `最新结算 ${matchedDate}`;
  const vSummary = varieties
    .map((v) => `${v.varietyName}(${v.varietyCode}) 净${v.netPosition >= 0 ? '+' : ''}${v.netPosition}(${v.netChange >= 0 ? '+' : ''}${v.netChange})`)
    .join(' · ');

  console.log(`[futures] 成功匹配 ${matchedDate}: ${varieties.length} 品种, 净变化 ${totalNetChange}`);

  return {
    tradeDate: matchedDate,
    dataSource: 'fuyao_live',
    dataSourceNote: `已直连同花顺扶摇 /api/futures/positions/*（${dateHint} 中金所机构持仓）`,
    totalLong,
    totalLongChange,
    totalShort,
    totalShortChange,
    totalNet,
    totalNetChange,
    biasLabel,
    summary: `四大期指合计多头 ${totalLong.toLocaleString()}手(${totalLongChange >= 0 ? '+' : ''}${totalLongChange})、空头 ${totalShort.toLocaleString()}手(${totalShortChange >= 0 ? '+' : ''}${totalShortChange})，净持仓 ${totalNet >= 0 ? '+' : ''}${totalNet.toLocaleString()}手（较前日 ${totalNetChange >= 0 ? '+' : ''}${totalNetChange}手）。${vSummary}`,
    varieties,
  };
}

interface ParsedFflowRow {
  date: string;
  mainNetYi: number;
  smallNetYi: number;
  midNetYi: number;
  bigNetYi: number;
  superBigNetYi: number;
  mainRatioPct: number | null;
  smallRatioPct: number | null;
}

function parseEmFflowLatest(json: any): ParsedFflowRow | null {
  const klines: string[] = json?.data?.klines;
  if (!Array.isArray(klines) || klines.length === 0) return null;
  const last = klines[klines.length - 1];
  const parts = String(last).split(',');
  if (parts.length < 6) return null;
  return {
    date: parts[0],
    mainNetYi: round(Number(parts[1]) / 1e8, 2),
    smallNetYi: round(Number(parts[2]) / 1e8, 2),
    midNetYi: round(Number(parts[3]) / 1e8, 2),
    bigNetYi: round(Number(parts[4]) / 1e8, 2),
    superBigNetYi: round(Number(parts[5]) / 1e8, 2),
    mainRatioPct: parts[6] !== undefined && parts[6] !== '-' ? round(Number(parts[6]), 2) : null,
    smallRatioPct: parts[7] !== undefined && parts[7] !== '-' ? round(Number(parts[7]), 2) : null,
  };
}

const EM_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; AGUfenxi/1.0)',
  Referer: 'https://data.eastmoney.com/',
};

async function fetchEmFflow(secid: string): Promise<ParsedFflowRow | null> {
  const url = `https://push2his.eastmoney.com/api/qt/stock/fflow/daykline/get?secid=${secid}&fields1=f1,f2,f3,f7&fields2=f51,f52,f53,f54,f55,f56,f57,f58&lmt=2`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const json = await fetchJsonWithTimeout(url, EM_HEADERS, 7500);
    const parsed = parseEmFflowLatest(json);
    if (parsed) return parsed;
    if (attempt === 0) await new Promise((r) => setTimeout(r, 350));
  }
  return null;
}

/**
 * Fetch real A-share margin trading balance & ratio (两融余额与占流通市值比)
 * for the historical bottom indicator checklist.
 */
export async function fetchMarginHistorySummary(): Promise<MarginSnapshotInput | null> {
  const url =
    'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPTA_RZRQ_LSHJ&columns=DIM_DATE,RZYE,RZYEZB,RZJME&pageSize=1&sortColumns=DIM_DATE&sortTypes=-1';
  const json = await fetchJsonWithTimeout(url, EM_HEADERS, 8000);
  const row = json?.result?.data?.[0];
  if (!row || !row.RZYE) return null;
  const dateRaw = String(row.DIM_DATE || '').slice(0, 10);
  return {
    date: dateRaw,
    balanceYi: round(Number(row.RZYE) / 1e8, 0),
    ratioOfFloatCapPct: round(Number(row.RZYEZB ?? 0), 2),
    netBuyYi: round(Number(row.RZJME ?? 0) / 1e8, 1),
  };
}

function toEmSecid(secucode: string): string {
  const upper = secucode.toUpperCase();
  const code = upper.split('.')[0];
  const market = upper.endsWith('.SH') ? '1' : '0';
  return `${market}.${code}`;
}

function mapClistItem(r: any, marketPrefix: string, tag: EntityCapitalFlowItem['tag']): EntityCapitalFlowItem {
  const rawCode = String(r.f12 || '').trim();
  const suffix = marketPrefix === '1' || r.f13 === 1 ? '.SH' : marketPrefix === '0' || r.f13 === 0 ? '.SZ' : '';
  const code = rawCode.startsWith('BK') ? rawCode : `${rawCode}${suffix}`;
  const mainNetYi = round(Number(r.f62 ?? 0) / 1e8, 2);
  const superBigNetYi = r.f66 !== undefined && r.f66 !== '-' ? round(Number(r.f66) / 1e8, 2) : null;
  const bigNetYi = r.f72 !== undefined && r.f72 !== '-' ? round(Number(r.f72) / 1e8, 2) : null;
  const midNetYi = r.f78 !== undefined && r.f78 !== '-' ? round(Number(r.f78) / 1e8, 2) : null;
  const smallNetYi = r.f84 !== undefined && r.f84 !== '-' ? round(Number(r.f84) / 1e8, 2) : null;
  const mainRatioPct = r.f184 !== undefined && r.f184 !== '-' ? round(Number(r.f184), 2) : null;
  return {
    code,
    name: String(r.f14 || rawCode),
    pctChange: round(Number(r.f3 ?? 0), 2),
    mainNetYi,
    mainRatioPct,
    superBigNetYi,
    bigNetYi,
    midNetYi,
    smallNetYi,
    smallRatioPct: null,
    tag,
  };
}

/**
 * Fetch real 4-tier A-share capital flow (机构/主力/超大单/大单/中单/小单散户)
 * using reliable push2.eastmoney.com/api/qt/clist/get endpoints (with RPT_DMSK_TS_STOCKNEW & cache fallback).
 */
export async function fetchCapitalFlowStructure(
  tradeDate: string,
  lhbOrgNetWan: number,
  lhbHotMoneyNetWan: number,
  _sectorPctMap?: Map<string, number>
): Promise<MarketCapitalFlowPayload> {
  const orgLhbNetYi = round(lhbOrgNetWan / 10000, 2);
  const hotMoneyLhbNetYi = round(lhbHotMoneyNetWan / 10000, 2);

  // Primary path: single parallel burst against push2 clist (verified HTTP 200, exact f62/f66/f72/f78/f84)
  const idxUrl =
    'https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=10&po=1&np=1&fltt=2&invt=2&fs=i:1.000001,i:0.399001,i:0.399006,i:1.000688&fields=f12,f13,f14,f2,f3,f62,f66,f72,f78,f84,f184';
  const secBigUrl =
    'https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=12&po=1&np=1&fltt=2&invt=2&fid=f62&fs=m:90+t:2+f:!50&fields=f12,f14,f2,f3,f62,f66,f72,f78,f84,f184';
  const secRetailUrl =
    'https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=12&po=1&np=1&fltt=2&invt=2&fid=f84&fs=m:90+t:2+f:!50&fields=f12,f14,f2,f3,f62,f66,f72,f78,f84,f184';
  const stkBigUrl =
    'https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=12&po=1&np=1&fltt=2&invt=2&fid=f62&fs=m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23&fields=f12,f13,f14,f2,f3,f62,f66,f72,f78,f84,f184';
  const stkRetailUrl =
    'https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=12&po=1&np=1&fltt=2&invt=2&fid=f84&fs=m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23&fields=f12,f13,f14,f2,f3,f62,f66,f72,f78,f84,f184';

  const [idxJson, secBigJson, secRetailJson, stkBigJson, stkRetailJson] = await Promise.all([
    fetchJsonWithTimeout(idxUrl, EM_HEADERS, 8500),
    fetchJsonWithTimeout(secBigUrl, EM_HEADERS, 8500),
    fetchJsonWithTimeout(secRetailUrl, EM_HEADERS, 8500),
    fetchJsonWithTimeout(stkBigUrl, EM_HEADERS, 8500),
    fetchJsonWithTimeout(stkRetailUrl, EM_HEADERS, 8500),
  ]);

  const idxDiff: any[] = Array.isArray(idxJson?.data?.diff) ? idxJson.data.diff : [];
  const shRow = idxDiff.find((d) => String(d.f12) === '000001');
  const szRow = idxDiff.find((d) => String(d.f12) === '399001');
  const cybRow = idxDiff.find((d) => String(d.f12) === '399006');
  const kcRow = idxDiff.find((d) => String(d.f12) === '000688');

  if (shRow && szRow) {
    const numYi = (v: unknown) => round(Number(v ?? 0) / 1e8, 2);
    const mainNetYi = round(numYi(shRow.f62) + numYi(szRow.f62), 2);
    const superBigNetYi = round(numYi(shRow.f66) + numYi(szRow.f66), 2);
    const bigNetYi = round(numYi(shRow.f72) + numYi(szRow.f72), 2);
    const midNetYi = round(numYi(shRow.f78) + numYi(szRow.f78), 2);
    const smallNetYi = round(numYi(shRow.f84) + numYi(szRow.f84), 2);

    const secBigDiff: any[] = Array.isArray(secBigJson?.data?.diff) ? secBigJson.data.diff : [];
    const secRetailDiff: any[] = Array.isArray(secRetailJson?.data?.diff) ? secRetailJson.data.diff : [];
    const stkBigDiff: any[] = Array.isArray(stkBigJson?.data?.diff) ? stkBigJson.data.diff : [];
    const stkRetailDiff: any[] = Array.isArray(stkRetailJson?.data?.diff) ? stkRetailJson.data.diff : [];

    const bigMoneySectors = secBigDiff
      .filter((r) => r && r.f14)
      .slice(0, 8)
      .map((r) => mapClistItem(r, 'BK', 'big_money'));
    const retailInflowSectors = secRetailDiff
      .filter((r) => r && r.f14)
      .slice(0, 8)
      .map((r) => mapClistItem(r, 'BK', 'retail_inflow'));
    const bigMoneyStocks = stkBigDiff
      .filter((r) => r && r.f12 && !String(r.f14 || '').includes('ST'))
      .slice(0, 8)
      .map((r) => mapClistItem(r, String(r.f13 ?? '0'), 'big_money'));
    const retailInflowStocks = stkRetailDiff
      .filter((r) => r && r.f12 && !String(r.f14 || '').includes('ST'))
      .slice(0, 8)
      .map((r) => mapClistItem(r, String(r.f13 ?? '0'), 'retail_inflow'));

    const label: MarketCapitalFlowPayload['marketTiers']['label'] =
      mainNetYi >= 150
        ? '主力机构主导流入'
        : mainNetYi >= 20
          ? '大额温和回流'
          : smallNetYi > 30 && mainNetYi < -50
            ? '散户接盘警惕'
            : '多方分歧流出';

    const summary = `两市(${tradeDate})主力净额 ${mainNetYi >= 0 ? '+' : ''}${mainNetYi.toFixed(1)}亿（超大单 ${superBigNetYi >= 0 ? '+' : ''}${superBigNetYi.toFixed(1)}亿 / 大单 ${bigNetYi >= 0 ? '+' : ''}${bigNetYi.toFixed(1)}亿），中单 ${midNetYi >= 0 ? '+' : ''}${midNetYi.toFixed(1)}亿，散户小单 ${smallNetYi >= 0 ? '+' : ''}${smallNetYi.toFixed(1)}亿；龙虎榜机构席位 ${orgLhbNetYi >= 0 ? '+' : ''}${orgLhbNetYi.toFixed(2)}亿。`;

    console.log(
      `[capitalFlow] push2直连成功 ${tradeDate}: 主力${mainNetYi}亿, 超大单${superBigNetYi}亿, 散户小单${smallNetYi}亿, 行业${bigMoneySectors.length}+${retailInflowSectors.length}, 个股${bigMoneyStocks.length}+${retailInflowStocks.length}`
    );

    const payload: MarketCapitalFlowPayload = {
      tradeDate,
      dataSource: 'eastmoney_live',
      dataSourceNote: `东财实时资金流 push2.eastmoney.com（${tradeDate} 四维超大单/大单/中单/小单）+ 同花顺龙虎榜机构席位`,
      marketTiers: {
        orgLhbNetYi,
        hotMoneyLhbNetYi,
        superBigNetYi,
        bigNetYi,
        mainNetYi,
        midNetYi,
        smallNetYi,
        shMainNetYi: numYi(shRow.f62),
        szMainNetYi: numYi(szRow.f62),
        cybMainNetYi: cybRow ? numYi(cybRow.f62) : 0,
        kc50MainNetYi: kcRow ? numYi(kcRow.f62) : 0,
        label,
        summary,
      },
      bigMoneySectors,
      retailInflowSectors,
      bigMoneyStocks,
      retailInflowStocks,
    };
    saveCapFlowCache(payload);
    return payload;
  }

  // Fallback 1: cached same-day payload
  const cached = loadCapFlowCache(tradeDate);
  if (cached) {
    return {
      ...cached,
      marketTiers: {
        ...cached.marketTiers,
        orgLhbNetYi,
        hotMoneyLhbNetYi,
      },
      dataSourceNote: `${cached.dataSourceNote}（东财实时接口短暂波动，已复用当日缓存）`,
    };
  }

  // Fallback 2: EastMoney datacenter RPT_DMSK_TS_STOCKNEW (exact SUPERDEAL/BIGDEAL/PRIME_INFLOW)
  const cols =
    'SECUCODE,SECURITY_NAME_ABBR,TRADE_DATE,CLOSE_PRICE,CHANGE_RATE,PRIME_INFLOW,SUPERDEAL_INFLOW,SUPERDEAL_OUTFLOW,BIGDEAL_INFLOW,BIGDEAL_OUTFLOW,ORG_PARTICIPATE,PRIME_COST,PRIME_COST_20DAYS';
  const fetchDc = async (sortDir: -1 | 1) => {
    const url = `https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_DMSK_TS_STOCKNEW&columns=${cols}&pageSize=10&sortColumns=PRIME_INFLOW&sortTypes=${sortDir}`;
    const json = await fetchJsonWithTimeout(url, EM_HEADERS, 8000);
    return Array.isArray(json?.result?.data) ? json.result.data : [];
  };
  const [topInDc, topOutDc] = await Promise.all([fetchDc(-1), fetchDc(1)]);
  const mapDcRow = (r: any, tag: EntityCapitalFlowItem['tag']): EntityCapitalFlowItem => {
    const mainNet = round(Number(r.PRIME_INFLOW ?? 0) / 1e8, 2);
    const superNet =
      r.SUPERDEAL_INFLOW !== undefined && r.SUPERDEAL_OUTFLOW !== undefined
        ? round((Number(r.SUPERDEAL_INFLOW) - Number(r.SUPERDEAL_OUTFLOW)) / 1e8, 2)
        : null;
    const bigNet =
      r.BIGDEAL_INFLOW !== undefined && r.BIGDEAL_OUTFLOW !== undefined
        ? round((Number(r.BIGDEAL_INFLOW) - Number(r.BIGDEAL_OUTFLOW)) / 1e8, 2)
        : null;
    return {
      code: String(r.SECUCODE || ''),
      name: String(r.SECURITY_NAME_ABBR || ''),
      pctChange: round(Number(r.CHANGE_RATE ?? 0), 2),
      mainNetYi: mainNet,
      mainRatioPct: null,
      superBigNetYi: superNet,
      bigNetYi: bigNet,
      midNetYi: null,
      smallNetYi: round(-mainNet, 2),
      smallRatioPct: null,
      orgParticipatePct:
        r.ORG_PARTICIPATE !== null && r.ORG_PARTICIPATE !== undefined
          ? round(Number(r.ORG_PARTICIPATE) * 100, 1)
          : null,
      primeCost:
        r.PRIME_COST !== null && r.PRIME_COST !== undefined ? round(Number(r.PRIME_COST), 2) : null,
      primeCost20d:
        r.PRIME_COST_20DAYS !== null && r.PRIME_COST_20DAYS !== undefined
          ? round(Number(r.PRIME_COST_20DAYS), 2)
          : null,
      tag,
    };
  };

  const bigMoneyStocksDc = topInDc.map((r: any) => mapDcRow(r, 'big_money')).slice(0, 8);
  const retailStocksDc = topOutDc.map((r: any) => mapDcRow(r, 'retail_inflow')).slice(0, 8);
  const dcDate = String(topInDc[0]?.TRADE_DATE || tradeDate).slice(0, 10);

  if (bigMoneyStocksDc.length > 0 || retailStocksDc.length > 0) {
    return {
      tradeDate: dcDate,
      dataSource: 'eastmoney_live',
      dataSourceNote: `东财主力资金表 RPT_DMSK_TS_STOCKNEW（${dcDate} 个股超大单/大单实时）+ 同花顺龙虎榜机构席位`,
      marketTiers: {
        orgLhbNetYi,
        hotMoneyLhbNetYi,
        superBigNetYi: 0,
        bigNetYi: 0,
        mainNetYi: 0,
        midNetYi: 0,
        smallNetYi: 0,
        shMainNetYi: 0,
        szMainNetYi: 0,
        cybMainNetYi: 0,
        kc50MainNetYi: 0,
        label: '仅龙虎榜可得',
        summary: `龙虎榜机构席位 ${orgLhbNetYi >= 0 ? '+' : ''}${orgLhbNetYi.toFixed(2)}亿、游资 ${hotMoneyLhbNetYi >= 0 ? '+' : ''}${hotMoneyLhbNetYi.toFixed(2)}亿；东财个股超大单/大单排行已就绪。`,
      },
      bigMoneySectors: [],
      retailInflowSectors: [],
      bigMoneyStocks: bigMoneyStocksDc,
      retailInflowStocks: retailStocksDc,
    };
  }

  return {
    tradeDate,
    dataSource: 'fuyao_lhb_only',
    dataSourceNote: '东财盘后资金流接口暂未响应，当前仅展示同花顺龙虎榜机构/游资净额',
    marketTiers: {
      orgLhbNetYi,
      hotMoneyLhbNetYi,
      superBigNetYi: 0,
      bigNetYi: 0,
      mainNetYi: 0,
      midNetYi: 0,
      smallNetYi: 0,
      shMainNetYi: 0,
      szMainNetYi: 0,
      cybMainNetYi: 0,
      kc50MainNetYi: 0,
      label: '仅龙虎榜可得',
      summary: `龙虎榜机构席位净额 ${orgLhbNetYi >= 0 ? '+' : ''}${orgLhbNetYi.toFixed(2)}亿，游资席位净额 ${hotMoneyLhbNetYi >= 0 ? '+' : ''}${hotMoneyLhbNetYi.toFixed(2)}亿。`,
    },
    bigMoneySectors: [],
    retailInflowSectors: [],
    bigMoneyStocks: [],
    retailInflowStocks: [],
  };
}
