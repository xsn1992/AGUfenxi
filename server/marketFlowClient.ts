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

/**
 * Fetch real 4-tier A-share capital flow (机构/主力/超大单/大单/中单/小单散户)
 * for the market, core industry sectors, and top big-money vs retail-inflow stocks.
 */
export async function fetchCapitalFlowStructure(
  tradeDate: string,
  lhbOrgNetWan: number,
  lhbHotMoneyNetWan: number,
  sectorPctMap?: Map<string, number>
): Promise<MarketCapitalFlowPayload> {
  const orgLhbNetYi = round(lhbOrgNetWan / 10000, 2);
  const hotMoneyLhbNetYi = round(lhbHotMoneyNetWan / 10000, 2);

  // 1. Market-level indices exact 4-tier flow
  const [shFlow, szFlow, cybFlow, kcFlow] = await Promise.all([
    fetchEmFflow('1.000001'),
    fetchEmFflow('0.399001'),
    fetchEmFflow('0.399006'),
    fetchEmFflow('1.000688'),
  ]);

  if (!shFlow || !szFlow) {
    const cached = loadCapFlowCache(tradeDate);
    if (cached) {
      return {
        ...cached,
        marketTiers: {
          ...cached.marketTiers,
          orgLhbNetYi,
          hotMoneyLhbNetYi,
        },
        dataSourceNote: `${cached.dataSourceNote}（东财历史流接口临时限流，已复用当日缓存）`,
      };
    }

    // Direct reliable fallback via EastMoney datacenter RPT_DMSK_TS_STOCKNEW (exact SUPERDEAL/BIGDEAL/PRIME_INFLOW)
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
        smallNetYi: round(-mainNet, 2), // 非主力(中小单)净承接估算参考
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
        dataSourceNote: `东财主力资金表 RPT_DMSK_TS_STOCKNEW（${dcDate} 个股超大单/大单/主力实时）+ 同花顺龙虎榜机构席位；两市汇总待 push2his 限流恢复后刷新`,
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
          summary: `龙虎榜机构席位 ${orgLhbNetYi >= 0 ? '+' : ''}${orgLhbNetYi.toFixed(2)}亿、游资 ${hotMoneyLhbNetYi >= 0 ? '+' : ''}${hotMoneyLhbNetYi.toFixed(2)}亿；东财个股超大单/大单排行已就绪（两市汇总与行业分档接口限流中）。`,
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

  // Note: SH + SZ approximates total two-market flow (do not double-count CYB / KC50)
  const mainNetYi = round(shFlow.mainNetYi + szFlow.mainNetYi, 2);
  const superBigNetYi = round(shFlow.superBigNetYi + szFlow.superBigNetYi, 2);
  const bigNetYi = round(shFlow.bigNetYi + szFlow.bigNetYi, 2);
  const midNetYi = round(shFlow.midNetYi + szFlow.midNetYi, 2);
  const smallNetYi = round(shFlow.smallNetYi + szFlow.smallNetYi, 2);

  // 2. Sector-level 4-tier flow across 28 official EastMoney industry codes (gentle batching)
  const sectorItems: EntityCapitalFlowItem[] = [];
  for (let i = 0; i < EM_INDUSTRY_SECTORS.length; i += 4) {
    if (i > 0) await new Promise((r) => setTimeout(r, 120));
    const chunk = EM_INDUSTRY_SECTORS.slice(i, i + 4);
    const resList = await Promise.all(
      chunk.map(async (s) => {
        const flow = await fetchEmFflow(s.secid);
        return { meta: s, flow };
      })
    );
    for (const { meta, flow } of resList) {
      if (!flow) continue;
      const cleanName = meta.name.replace(/行业$/, '');
      const aliasMap: Record<string, string[]> = {
        软件开发: ['计算机设备', 'IT服务', '互联网电商'],
        电力行业: ['电力'],
        酿酒行业: ['饮料制造'],
        房地产开发: ['房地产'],
        有色金属: ['工业金属', '小金属'],
        煤炭行业: ['煤炭开采加工'],
        电子元件: ['消费电子', '其他电子'],
        互联网服务: ['互联网电商', '文化传媒'],
        航运港口: ['港口航运'],
        航天航空: ['军工装备'],
        家电行业: ['白色家电', '黑色家电'],
        能源金属: ['小金属', '金属新材料'],
        农牧饲渔: ['养殖业', '种植业与林业'],
        航空机场: ['机场航运'],
        电池: ['电网设备', '汽车零部件'],
        光伏设备: ['电网设备'],
        电网设备: ['电力', '自动化设备'],
      };
      let pct: number | null =
        sectorPctMap?.get(meta.name) ?? sectorPctMap?.get(cleanName) ?? null;
      if (pct === null && aliasMap[meta.name]) {
        for (const cand of aliasMap[meta.name]) {
          const hit = sectorPctMap?.get(cand);
          if (typeof hit === 'number' && Number.isFinite(hit)) {
            pct = hit;
            break;
          }
        }
      }
      const tag: EntityCapitalFlowItem['tag'] =
        flow.mainNetYi > 0 && flow.superBigNetYi >= -2
          ? 'big_money'
          : flow.smallNetYi > 0 && flow.mainNetYi < 0
            ? 'retail_inflow'
            : 'mixed';
      sectorItems.push({
        code: meta.code,
        name: meta.name,
        pctChange: pct ?? 0,
        mainNetYi: flow.mainNetYi,
        mainRatioPct: flow.mainRatioPct,
        superBigNetYi: flow.superBigNetYi,
        bigNetYi: flow.bigNetYi,
        midNetYi: flow.midNetYi,
        smallNetYi: flow.smallNetYi,
        smallRatioPct: flow.smallRatioPct,
        tag,
      });
    }
  }

  const bigMoneySectors = [...sectorItems]
    .sort((a, b) => b.mainNetYi - a.mainNetYi)
    .slice(0, 8);
  const retailInflowSectors = [...sectorItems]
    .sort((a, b) => (b.smallNetYi ?? 0) - (a.smallNetYi ?? 0))
    .slice(0, 8);

  // 3. Stock-level leaderboards from EastMoney RPT_DMSK_TS_STOCKNEW + exact push2his 4-tier enrichment
  const flowDate = shFlow.date || tradeDate;
  const cols =
    'SECUCODE,SECURITY_NAME_ABBR,TRADE_DATE,CLOSE_PRICE,CHANGE_RATE,PRIME_INFLOW,ORG_PARTICIPATE,PRIME_COST,PRIME_COST_20DAYS';
  const fetchStocks = async (sortDir: -1 | 1, useDate: boolean) => {
    const filter = useDate ? `&filter=(TRADE_DATE='${flowDate}')` : '';
    const url = `https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_DMSK_TS_STOCKNEW&columns=${cols}&pageSize=10&sortColumns=PRIME_INFLOW&sortTypes=${sortDir}${filter}`;
    const json = await fetchJsonWithTimeout(url, EM_HEADERS, 8000);
    return Array.isArray(json?.result?.data) ? json.result.data : [];
  };

  let [topInRows, topOutRows] = await Promise.all([fetchStocks(-1, true), fetchStocks(1, true)]);
  if (topInRows.length === 0) {
    [topInRows, topOutRows] = await Promise.all([fetchStocks(-1, false), fetchStocks(1, false)]);
  }

  const enrichStocks = async (
    rows: any[],
    tag: EntityCapitalFlowItem['tag']
  ): Promise<EntityCapitalFlowItem[]> => {
    const results = await Promise.all(
      rows.slice(0, 8).map(async (r) => {
        const secucode = String(r.SECUCODE || '').toUpperCase();
        if (!secucode || secucode.endsWith('.BJ')) return null;
        const f = await fetchEmFflow(toEmSecid(secucode));
        return {
          code: secucode,
          name: String(r.SECURITY_NAME_ABBR || secucode),
          pctChange: round(Number(r.CHANGE_RATE ?? 0), 2),
          mainNetYi: f ? f.mainNetYi : round(Number(r.PRIME_INFLOW ?? 0) / 1e8, 2),
          mainRatioPct: f?.mainRatioPct ?? null,
          superBigNetYi: f?.superBigNetYi ?? null,
          bigNetYi: f?.bigNetYi ?? null,
          midNetYi: f?.midNetYi ?? null,
          smallNetYi: f?.smallNetYi ?? null,
          smallRatioPct: f?.smallRatioPct ?? null,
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
        } as EntityCapitalFlowItem;
      })
    );
    return results.filter((x): x is EntityCapitalFlowItem => x !== null);
  };

  const [bigMoneyStocksRaw, retailStocksRaw] = await Promise.all([
    enrichStocks(topInRows, 'big_money'),
    enrichStocks(topOutRows, 'retail_inflow'),
  ]);

  const bigMoneyStocks = bigMoneyStocksRaw
    .sort((a, b) => b.mainNetYi - a.mainNetYi)
    .slice(0, 8);
  // Sort retail candidates by actual small-order net inflow descending
  const retailInflowStocks = retailStocksRaw
    .sort((a, b) => (b.smallNetYi ?? 0) - (a.smallNetYi ?? 0))
    .slice(0, 8);

  const label: MarketCapitalFlowPayload['marketTiers']['label'] =
    mainNetYi >= 150
      ? '主力机构主导流入'
      : mainNetYi >= 20
        ? '大额温和回流'
        : smallNetYi > 30 && mainNetYi < -50
          ? '散户接盘警惕'
          : '多方分歧流出';

  const summary = `两市(${flowDate})主力净额 ${mainNetYi >= 0 ? '+' : ''}${mainNetYi.toFixed(1)}亿（超大单 ${superBigNetYi >= 0 ? '+' : ''}${superBigNetYi.toFixed(1)}亿 / 大单 ${bigNetYi >= 0 ? '+' : ''}${bigNetYi.toFixed(1)}亿），中单 ${midNetYi >= 0 ? '+' : ''}${midNetYi.toFixed(1)}亿，散户小单 ${smallNetYi >= 0 ? '+' : ''}${smallNetYi.toFixed(1)}亿；龙虎榜机构席位 ${orgLhbNetYi >= 0 ? '+' : ''}${orgLhbNetYi.toFixed(2)}亿。`;

  console.log(`[capitalFlow] 成功拉取 ${flowDate}: 主力${mainNetYi}亿, 散户小单${smallNetYi}亿, 板块${sectorItems.length}个, 个股${bigMoneyStocks.length}+${retailInflowStocks.length}只`);

  const finalResult: MarketCapitalFlowPayload = {
    tradeDate: flowDate,
    dataSource: 'eastmoney_live',
    dataSourceNote: `东财资金流（${flowDate}）+ 同花顺龙虎榜机构席位（因同花顺主力资金 REST 接口仅限端内使用）`,
    marketTiers: {
      orgLhbNetYi,
      hotMoneyLhbNetYi,
      superBigNetYi,
      bigNetYi,
      mainNetYi,
      midNetYi,
      smallNetYi,
      shMainNetYi: shFlow.mainNetYi,
      szMainNetYi: szFlow.mainNetYi,
      cybMainNetYi: cybFlow?.mainNetYi ?? 0,
      kc50MainNetYi: kcFlow?.mainNetYi ?? 0,
      label,
      summary,
    },
    bigMoneySectors,
    retailInflowSectors,
    bigMoneyStocks,
    retailInflowStocks,
  };
  saveCapFlowCache(finalResult);
  return finalResult;
}
