import type {
  DragonTigerStock,
  HistoricalBar,
  HotStock,
  IndexRaw,
  LimitBreakStock,
  LimitDownStock,
  LimitLadderDay,
  LimitUpStock,
  MarketLimitStats,
  MarketOverviewPayload,
  SectorRaw,
  StockAnomalyItem,
} from '../src/types/market';
import {
  aggregateAnomalyKeywords,
  buildTomorrowForecast,
  getMaxBoardHeight,
  inferLimitCapPct,
  round,
  scoreConcepts,
  scoreIndexSentiment,
  scoreMarketSentiment,
  scoreSectors,
  summarizeLimitBreaks,
} from '../src/lib/quantEngine';
import { buildTopBottomPayload } from '../src/lib/topBottomEngine';
import { buildDecisionInsightsBase } from '../src/lib/decisionEngine';
import {
  computeExecutiveDecisionSignal,
  computeLimitDownStructure,
  computeSectorRotation,
  computeSmartMoneyConsensus,
  computeTrendRiskSwitch,
} from '../src/lib/advancedDecisionEngine';
import {
  computeHistoricalAnalogMatch,
  computeLeaderDivergenceRadar,
  computeMoneyFlowSlopes,
} from '../src/lib/deepDecisionEngine';
import { computeGrowthDividendRatio } from '../src/lib/styleRatioEngine';
import { buildTradeExecutionPlan } from '../src/lib/tradePlanEngine';
import { recordAndSummarizeTradePlanHistory } from './tradePlanHistoryStore';
import {
  evaluateBottomChecklist,
  type MarginSnapshotInput,
} from '../src/lib/bottomMainlineEngine';
import {
  loadLockedWeeklyMainlines,
  persistWeeklyMainlines,
} from './weeklyMainlineStore';
import {
  fetchCapitalFlowStructure,
  fetchInstitutionalFuturesPositions,
  fetchMarginHistorySummary,
} from './marketFlowClient';
import { attachHistoryInsights, getLatestPriorSnapshot } from './historyStore';
import { buildSeedMarketInput } from './seedSnapshot';

const FUYAO_BASE = 'https://fuyao.aicubes.cn';

export const CORE_INDICES: { thscode: string; name: string; shortName: string }[] = [
  { thscode: '000001.SH', name: '上证指数', shortName: '上证' },
  { thscode: '399001.SZ', name: '深证成指', shortName: '深成' },
  { thscode: '399006.SZ', name: '创业板指', shortName: '创业板' },
  { thscode: '000688.SH', name: '科创50', shortName: '科创50' },
  { thscode: '000300.SH', name: '沪深300', shortName: '沪深300' },
  { thscode: '000905.SH', name: '中证500', shortName: '中证500' },
  { thscode: '000852.SH', name: '中证1000', shortName: '中证1000' },
  { thscode: '899050.BJ', name: '北证50', shortName: '北证50' },
];

interface RawMarketBundle {
  tradeDate: string;
  dataSource: 'fuyao_live' | 'cached_snapshot';
  dataSourceNote: string;
  indices: IndexRaw[];
  sectors: SectorRaw[];
  conceptSnapshots: SectorRaw[];
  stockConceptMap: Map<string, string[]>;
  stockIndustryMap: Map<string, string[]>;
  limitStats: MarketLimitStats;
  ladder: LimitLadderDay[];
  limitUpPool: LimitUpStock[];
  limitDownPool?: LimitDownStock[];
  limitBreakPool: LimitBreakStock[];
  dragonTigerList: DragonTigerStock[];
  hotStocks: HotStock[];
  anomalies: StockAnomalyItem[];
  abnormalMonitors: { thscode: string; name: string; label: string }[];
  sectorHistoryMap?: Map<string, HistoricalBar[]>;
  prevStockSnapshots?: Map<string, { openPrice: number; lastPrice: number; prevPrice: number }>;
  styleRatioInput?: {
    growthCode: string;
    growthName: string;
    growthBars: HistoricalBar[];
    dividendCode: string;
    dividendName: string;
    dividendBars: HistoricalBar[];
  };
  marginSnapshot?: MarginSnapshotInput | null;
  institutionalFutures?: MarketOverviewPayload['decisionInsights'] extends infer D
    ? D extends { institutionalFutures?: infer F }
      ? F
      : never
    : never;
  capitalFlowStructure?: MarketOverviewPayload['decisionInsights'] extends infer D
    ? D extends { capitalFlowStructure?: infer C }
      ? C
      : never
    : never;
}

const DIVIDEND_CANDIDATES: Array<{ thscode: string; name: string }> = [
  { thscode: 'H30269.CSI', name: '红利低波' },
  { thscode: 'H30269.SH', name: '红利低波' },
  { thscode: '930955.CSI', name: '红利低波100' },
  { thscode: '000922.CSI', name: '中证红利' },
  { thscode: '000922.SH', name: '中证红利' },
  { thscode: '399324.SZ', name: '深证红利' },
  { thscode: '000015.SH', name: '上证红利' },
];

async function fetchStyleRatioHistory(
  apiKey: string,
  endMs: number
): Promise<RawMarketBundle['styleRatioInput']> {
  const start5y = endMs - 1825 * 86400 * 1000;
  const parseBars = (series: any): HistoricalBar[] =>
    (series?.item || [])
      .map((b: any) => ({
        date: formatDateFromMs(b.date_ms),
        dateMs: b.date_ms,
        open: round(b.open_price ?? 0, 2),
        high: round(b.high_price ?? 0, 2),
        low: round(b.low_price ?? 0, 2),
        close: round(b.close_price ?? 0, 2),
        volume: b.volume ?? 0,
        turnoverYi: round((b.turnover ?? 0) / 1e8, 1),
      }))
      .filter((b: HistoricalBar) => b.close > 0);

  const codes = ['399006.SZ', ...DIVIDEND_CANDIDATES.map((c) => c.thscode)].join(',');
  try {
    const res = await fuyaoGet(
      `/api/a-share-index/prices/historical-batch?thscodes=${codes}&interval=1d&start=${start5y}&end=${endMs}`,
      apiKey
    );
    const byCode = new Map<string, HistoricalBar[]>();
    for (const s of res?.item || []) {
      const bars = parseBars(s);
      if (bars.length > 0) byCode.set(String(s.thscode || '').toUpperCase(), bars);
    }
    const growthBars = byCode.get('399006.SZ') || [];
    if (growthBars.length >= 60) {
      for (const cand of DIVIDEND_CANDIDATES) {
        const divBars = byCode.get(cand.thscode.toUpperCase());
        if (divBars && divBars.length >= 60) {
          console.log(`[styleRatio] 匹配指数: 创业板指(${growthBars.length}日) / ${cand.name}(${cand.thscode}, ${divBars.length}日)`);
          return {
            growthCode: '399006.SZ',
            growthName: '创业板指',
            growthBars,
            dividendCode: cand.thscode,
            dividendName: cand.name,
            dividendBars: divBars,
          };
        }
      }
    }
  } catch (err) {
    console.warn('[styleRatio] 批量历史拉取失败，尝试单码探测:', err instanceof Error ? err.message : err);
  }

  // Fallback: fetch growth & candidates individually so one unsupported code can't break the whole batch
  try {
    const gRes = await fuyaoGet(
      `/api/a-share-index/prices/historical-batch?thscodes=399006.SZ&interval=1d&start=${start5y}&end=${endMs}`,
      apiKey
    );
    const growthBars = parseBars(gRes?.item?.[0]);
    if (growthBars.length < 60) return undefined;

    for (const cand of DIVIDEND_CANDIDATES) {
      try {
        const dRes = await fuyaoGet(
          `/api/a-share-index/prices/historical-batch?thscodes=${cand.thscode}&interval=1d&start=${start5y}&end=${endMs}`,
          apiKey
        );
        const divBars = parseBars(dRes?.item?.[0]);
        if (divBars.length >= 60) {
          console.log(`[styleRatio] 单码匹配成功: 创业板指(${growthBars.length}日) / ${cand.name}(${cand.thscode}, ${divBars.length}日)`);
          return {
            growthCode: '399006.SZ',
            growthName: '创业板指',
            growthBars,
            dividendCode: cand.thscode,
            dividendName: cand.name,
            dividendBars: divBars,
          };
        }
      } catch {
        // try next official candidate
      }
    }
  } catch {
    // ignore cleanly
  }
  return undefined;
}

function formatDateFromMs(ms: number): string {
  const bj = new Date(ms + 8 * 3600 * 1000);
  const y = bj.getUTCFullYear();
  const m = String(bj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(bj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function fuyaoGet<T = any>(path: string, apiKey: string, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(`${FUYAO_BASE}${path}`, {
        headers: {
          'X-api-key': apiKey,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        const retryable = res.status === 429 || res.status >= 500;
        const err = new Error(`Fuyao HTTP ${res.status}: ${path}`);
        if (retryable && attempt < maxAttempts) {
          lastErr = err;
          console.warn(`[fuyaoGet] retry ${attempt}/${maxAttempts} after HTTP ${res.status}: ${path}`);
          await new Promise((r) => setTimeout(r, 700 * attempt));
          continue;
        }
        throw err;
      }
      const json = (await res.json()) as { code: number; message: string; data: T };
      if (json.code !== 0) {
        throw new Error(`Fuyao API error (${json.code}): ${json.message}`);
      }
      return json.data;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/Fuyao API error|Fuyao HTTP 4\d\d/.test(msg) && !/HTTP 429/.test(msg)) {
        throw err;
      }
      if (attempt < maxAttempts) {
        console.warn(`[fuyaoGet] retry ${attempt}/${maxAttempts} after error (${msg}): ${path}`);
        await new Promise((r) => setTimeout(r, 700 * attempt));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(`Fuyao request failed: ${path}`);
}

export function buildMarketOverview(bundle: RawMarketBundle): MarketOverviewPayload {
  const maxBoardHeight = getMaxBoardHeight(bundle.ladder, bundle.limitStats);
  const indexSentiments = bundle.indices.map((idx) =>
    scoreIndexSentiment(idx, bundle.limitStats, maxBoardHeight)
  );
  // Shanghai + Shenzhen main boards approximate two-market total turnover
  const sh = bundle.indices.find((i) => i.thscode === '000001.SH');
  const sz = bundle.indices.find((i) => i.thscode === '399001.SZ');
  const totalTurnoverYi = round((sh?.turnoverYi ?? 0) + (sz?.turnoverYi ?? 0), 1);

  const marketSentiment = scoreMarketSentiment(
    indexSentiments,
    bundle.limitStats,
    bundle.ladder,
    totalTurnoverYi
  );

  const sectors = scoreSectors(
    bundle.sectors,
    bundle.limitUpPool,
    bundle.dragonTigerList,
    bundle.hotStocks,
    bundle.stockIndustryMap
  );

  const concepts = scoreConcepts(
    bundle.conceptSnapshots,
    bundle.limitUpPool,
    bundle.dragonTigerList,
    bundle.stockConceptMap,
    bundle.anomalies
  );

  const limitBreakSummary = summarizeLimitBreaks(bundle.limitBreakPool, bundle.limitStats);
  const anomalyKeywords = aggregateAnomalyKeywords(bundle.anomalies);

  const forecast = buildTomorrowForecast(
    bundle.indices,
    marketSentiment,
    sectors,
    bundle.limitStats
  );

  const topBottom = buildTopBottomPayload(bundle.tradeDate, bundle.indices, marketSentiment);
  const decisionInsights = buildDecisionInsightsBase({
    indices: bundle.indices,
    topBottom,
    limitStats: bundle.limitStats,
    ladder: bundle.ladder,
    limitBreakPool: bundle.limitBreakPool,
    limitBreakSummary,
  });

  decisionInsights.sectorRotation = computeSectorRotation({
    sectors,
    totalTurnoverYi,
    shHistory: sh?.history || [],
    sectorHistoryMap: bundle.sectorHistoryMap,
  });
  decisionInsights.smartMoney = computeSmartMoneyConsensus(
    bundle.dragonTigerList,
    bundle.stockIndustryMap
  );
  decisionInsights.limitDownStructure = computeLimitDownStructure(
    bundle.limitDownPool || [],
    bundle.limitStats.limitDownCount
  );
  decisionInsights.trendRisk = computeTrendRiskSwitch(bundle.indices, topBottom);
  decisionInsights.moneyFlowSlopes = computeMoneyFlowSlopes({
    sectors,
    sectorHistoryMap: bundle.sectorHistoryMap,
  });
  decisionInsights.leaderDivergence = computeLeaderDivergenceRadar({
    sectors,
    limitUpPool: bundle.limitUpPool,
    limitBreakPool: bundle.limitBreakPool,
    limitDownPool: bundle.limitDownPool,
    dragonTigerList: bundle.dragonTigerList,
    stockIndustryMap: bundle.stockIndustryMap,
    sectorRotation: decisionInsights.sectorRotation,
  });
  decisionInsights.historicalAnalogs = computeHistoricalAnalogMatch({
    indexCode: sh?.thscode || '000001.SH',
    indexName: sh?.name || '上证指数',
    bars: sh?.history || [],
    topK: 10,
  });
  if (bundle.styleRatioInput) {
    const ratio = computeGrowthDividendRatio(bundle.styleRatioInput);
    if (ratio) {
      decisionInsights.styleRatio = ratio;
    }
  }
  if (bundle.institutionalFutures) {
    decisionInsights.institutionalFutures = bundle.institutionalFutures;
  }
  if (bundle.capitalFlowStructure) {
    decisionInsights.capitalFlowStructure = bundle.capitalFlowStructure;
  }
  decisionInsights.bottomChecklist = evaluateBottomChecklist({
    tradeDate: bundle.tradeDate,
    topBottom,
    trendRisk: decisionInsights.trendRisk,
    emotionCycle: decisionInsights.emotionCycle,
    limitDownStructure: decisionInsights.limitDownStructure,
    styleRatio: decisionInsights.styleRatio,
    smartMoney: decisionInsights.smartMoney,
    sectors,
    margin: bundle.marginSnapshot ?? null,
    institutionalFutures: decisionInsights.institutionalFutures,
    capitalFlow: decisionInsights.capitalFlowStructure,
  });
  decisionInsights.executiveDecision = computeExecutiveDecisionSignal({
    marketSentiment,
    limitStats: bundle.limitStats,
    topBottom,
    forecast,
    sectors,
    trendRisk: decisionInsights.trendRisk,
    emotionCycle: decisionInsights.emotionCycle,
    moneyEffect: decisionInsights.moneyEffect,
    sectorRotation: decisionInsights.sectorRotation,
    limitDownStructure: decisionInsights.limitDownStructure,
    smartMoney: decisionInsights.smartMoney,
    historicalAnalogs: decisionInsights.historicalAnalogs,
  });

  return {
    tradeDate: bundle.tradeDate,
    updatedAt: new Date().toISOString(),
    dataSource: bundle.dataSource,
    dataSourceNote: bundle.dataSourceNote,
    totalTurnoverYi,
    indices: bundle.indices,
    indexSentiments,
    marketSentiment,
    limitStats: bundle.limitStats,
    ladder: bundle.ladder,
    sectors,
    concepts,
    limitUpPool: bundle.limitUpPool,
    limitDownPool: bundle.limitDownPool || [],
    limitBreakPool: bundle.limitBreakPool,
    limitBreakSummary,
    dragonTigerList: bundle.dragonTigerList,
    hotStocks: bundle.hotStocks,
    anomalies: bundle.anomalies,
    anomalyKeywords,
    abnormalMonitors: bundle.abnormalMonitors,
    forecast,
    topBottom,
    decisionInsights,
  };
}

let cachedOverview: { payload: MarketOverviewPayload; fetchedAt: number } | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000;

export async function fetchLiveFuyaoBundle(apiKey: string): Promise<RawMarketBundle> {
  const codes = CORE_INDICES.map((i) => i.thscode).join(',');
  const endMs = Date.now();
  const startMs = endMs - 420 * 86400 * 1000;

  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // Wave 1 (4 core calls): indices, history, sector catalog, limit stats
  const [idxSnap, idxHist, catalog, stats] = await Promise.all([
    fuyaoGet(`/api/a-share-index/prices/snapshot?thscodes=${codes}`, apiKey),
    fuyaoGet(
      `/api/a-share-index/prices/historical-batch?thscodes=${codes}&interval=1d&start=${startMs}&end=${endMs}`,
      apiKey
    ),
    fuyaoGet(`/api/a-share-index/catalog/ths-index-list?tag=industry`, apiKey),
    fuyaoGet(`/api/a-share/special-data/limit-up-statistics`, apiKey),
  ]);
  await pause(180);

  // Wave 2 (4 pool calls): limit-up, limit-down, ladder, dragon-tiger
  const [luPool, ldPool, ladderRes, lhbRes] = await Promise.all([
    fuyaoGet(`/api/a-share/special-data/limit-up-pool?page_size=50`, apiKey),
    fuyaoGet(`/api/a-share/special-data/limit-down-pool?page_size=40`, apiKey),
    fuyaoGet(`/api/a-share/special-data/limit-up-ladder`, apiKey),
    fuyaoGet(`/api/a-share/special-data/dragon-tiger-list?page_size=30`, apiKey),
  ]);
  await pause(180);

  // Wave 3 (3 secondary calls): limit-break, hot stocks, abnormal monitors
  const [lbPool, hotRes, abnRes] = await Promise.all([
    fuyaoGet(`/api/a-share/special-data/limit-break-pool?page=1&size=80&sort_field=open_times&sort_dir=desc`, apiKey).catch(() => ({ item: [] })),
    fuyaoGet(`/api/a-share/special-data/hot-stock-list`, apiKey),
    fuyaoGet(`/api/a-share/special-data/abnormal-monitor-list`, apiKey).catch(() => ({ item: [] })),
  ]);

  // Collect active stock codes for reverse concept/industry mapping and anomaly reasons
  const activeStockCodes: string[] = [];
  const seenStockCodes = new Set<string>();
  const pushCode = (c?: string) => {
    if (!c || !/^\d{6}\.(SH|SZ|BJ)$/i.test(c)) return;
    const norm = c.toUpperCase();
    if (!seenStockCodes.has(norm)) {
      seenStockCodes.add(norm);
      activeStockCodes.push(norm);
    }
  };
  for (const st of luPool?.item || []) pushCode(st.thscode);
  for (const st of lhbRes?.stock_items || []) pushCode(st.thscode);
  const reverseCodesCsv = activeStockCodes.slice(0, 80).join(',');
  const anomalyCodesCsv = activeStockCodes.slice(0, 48).join(',');

  // Fetch all 8811xx level-1/2 THS industry sectors
  const l1List: { thscode: string; name: string }[] = (catalog?.item || []).filter((i: any) =>
    /^8811\d\d\.TI$/.test(i.thscode)
  );
  const nameMap = new Map(l1List.map((i) => [i.thscode, i.name]));
  const chunks: string[][] = [];
  for (let i = 0; i < l1List.length; i += 35) {
    chunks.push(l1List.slice(i, i + 35).map((x) => x.thscode));
  }

  const secSnaps: any[] = [];
  for (let i = 0; i < chunks.length; i++) {
    if (i > 0) await pause(120);
    secSnaps.push(await fuyaoGet(`/api/a-share-index/prices/snapshot?thscodes=${chunks[i].join(',')}`, apiKey));
  }

  const [conceptMapRes, industryMapRes, anomalyRes] = await Promise.all([
    reverseCodesCsv
      ? fuyaoGet(
          `/api/a-share-index/constituents/ths-index-list-by-stock?thscode=${reverseCodesCsv}&type=cn_concept`,
          apiKey
        ).catch(() => ({ item: [] }))
      : Promise.resolve({ item: [] }),
    reverseCodesCsv
      ? fuyaoGet(
          `/api/a-share-index/constituents/ths-index-list-by-stock?thscode=${reverseCodesCsv}&type=industry`,
          apiKey
        ).catch(() => ({ item: [] }))
      : Promise.resolve({ item: [] }),
    anomalyCodesCsv
      ? fuyaoGet(`/api/a-share/special-data/anomaly-analysis-stock?thscodes=${anomalyCodesCsv}`, apiKey).catch(
          () => ({ item: [] })
        )
      : Promise.resolve({ item: [] }),
  ]);

  const histMap = new Map<string, HistoricalBar[]>();
  for (const series of idxHist?.item || []) {
    const bars: HistoricalBar[] = (series.item || []).map((b: any) => ({
      date: formatDateFromMs(b.date_ms),
      dateMs: b.date_ms,
      open: round(b.open_price ?? 0, 2),
      high: round(b.high_price ?? 0, 2),
      low: round(b.low_price ?? 0, 2),
      close: round(b.close_price ?? 0, 2),
      volume: b.volume ?? 0,
      turnoverYi: round((b.turnover ?? 0) / 1e8, 1),
    }));
    histMap.set(series.thscode, bars.slice(-260));
  }

  const snapByCode = new Map<string, any>();
  for (const it of idxSnap?.item || []) {
    snapByCode.set(it.thscode, it);
  }

  const indices: IndexRaw[] = CORE_INDICES.map((meta) => {
    const it = snapByCode.get(meta.thscode) || {};
    return {
      thscode: meta.thscode,
      name: meta.name,
      shortName: meta.shortName,
      lastPrice: round(it.last_price ?? 0, 2),
      priceChange: round(it.price_change ?? 0, 2),
      pctChange: round(it.price_change_ratio_pct ?? 0, 2),
      openPrice: round(it.open_price ?? 0, 2),
      highPrice: round(it.high_price ?? 0, 2),
      lowPrice: round(it.low_price ?? 0, 2),
      prevPrice: round(it.prev_price ?? 0, 2),
      turnoverYi: round((it.turnover ?? 0) / 1e8, 1),
      history: histMap.get(meta.thscode) || [],
    };
  });

  const sectors: SectorRaw[] = secSnaps
    .flatMap((s) => s?.item || [])
    .map((x: any) => ({
      thscode: x.thscode,
      name: nameMap.get(x.thscode) || x.thscode,
      lastPrice: round(x.last_price ?? 0, 2),
      pctChange: round(x.price_change_ratio_pct ?? 0, 2),
      openPrice: round(x.open_price ?? 0, 2),
      highPrice: round(x.high_price ?? 0, 2),
      lowPrice: round(x.low_price ?? 0, 2),
      turnoverYi: round((x.turnover ?? 0) / 1e8, 1),
    }));

  const tradeDate: string = stats?.trade_date || formatDateFromMs(Date.now());
  const yyyymmdd = tradeDate.replace(/-/g, '');
  const emHeaders = {
    'User-Agent': 'Mozilla/5.0 (compatible; AGUfenxi/1.0)',
    Referer: 'https://quote.eastmoney.com/',
  };
  const fetchEmPool = async (endpoint: 'getTopicZTPool' | 'getTopicDTPool' | 'getTopicZBPool', sort: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    try {
      const url = `https://push2ex.eastmoney.com/${endpoint}?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0&pagesize=80&sort=${encodeURIComponent(sort)}&date=${yyyymmdd}`;
      const res = await fetch(url, { headers: emHeaders, signal: controller.signal });
      if (!res.ok) return null;
      const json = (await res.json()) as { data?: { tc?: number; pool?: any[] } };
      return json?.data && Array.isArray(json.data.pool) ? json.data : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  const formatEmTime = (val: unknown): string => {
    const s = String(val ?? '').padStart(6, '0');
    if (!/^\d{6}$/.test(s) || s === '000000') return '-';
    return `${s.slice(0, 2)}:${s.slice(2, 4)}:${s.slice(4, 6)}`;
  };
  const toThsCode = (c: unknown, m: unknown): string => {
    const code = String(c || '').trim();
    const suf = Number(m) === 1 ? 'SH' : 'SZ';
    return `${code}.${suf}`;
  };

  let limitUpPool: LimitUpStock[] = (luPool?.item || [])
    .filter((st: any) => st && st.thscode)
    .map((st: any) => ({
      thscode: String(st.thscode),
      name: String(st.name || st.thscode),
      lastPrice: round(st.last_price ?? 0, 2),
      pctChange: round(st.price_change_ratio_pct ?? 0, 2),
      limitUpTime: st.limit_up_time || '-',
      reason: st.limit_up_reason || '题材催化',
      continueDays: Number(st.continue_day_cnt ?? 1),
      continueText: st.continue_day_text || `${st.continue_day_cnt ?? 1}板`,
      sealMoneyWan: round((st.seal_money ?? 0) / 1e4, 0),
      openTimes: Number(st.open_times ?? 0),
    }));

  let limitDownPool: LimitDownStock[] = (ldPool?.item || [])
    .filter((st: any) => st && st.thscode)
    .map((st: any) => {
      const rawTurnover = Number(st.turnover ?? st.turnover_value ?? st.amount ?? 0);
      const rawContinue = Number(st.continue_day_cnt ?? st.continue_days ?? st.consecutive_days ?? 1);
      return {
        thscode: String(st.thscode),
        name: String(st.name || st.thscode),
        lastPrice: round(Number(st.last_price ?? 0), 2),
        pctChange: round(Number(st.price_change_ratio_pct ?? 0), 2),
        continueDays: rawContinue,
        continueText: String(st.continue_day_text || `${rawContinue}连跌`),
        openTimes: Number(st.open_times ?? 0),
        turnoverYi: round(rawTurnover / 1e8, 2),
        turnoverRatioPct: round(Number(st.turnover_ratio_pct ?? st.turnover_rate ?? 0), 2),
        reason: String(st.limit_down_reason || st.down_reason || st.reason || st.limit_up_reason || ''),
      };
    });

  let limitBreakPool: LimitBreakStock[] = (lbPool?.item || [])
    .map((st: any) => {
      const thscode = String(st.thscode || '');
      const pct = round(Number(st.price_change_ratio_pct ?? 0), 2);
      const cap = inferLimitCapPct(thscode);
      return {
        thscode,
        name: String(st.name || thscode),
        lastPrice: round(Number(st.last_price ?? 0), 2),
        pctChange: pct,
        drawdownFromLimitPct: round(Math.max(0, cap - pct), 2),
        openTimes: Number(st.open_times ?? 0),
        firstSealTime: st.first_seal_time || null,
        lastSealTime: st.last_seal_time || null,
        turnoverRatioPct: round(Number(st.turnover_ratio_pct ?? 0), 2),
        turnoverYi: round(Number(st.turnover ?? 0) / 1e8, 1),
      };
    })
    .sort((a: LimitBreakStock, b: LimitBreakStock) => b.drawdownFromLimitPct - a.drawdownFromLimitPct);

  // Backfill empty Fuyao pools using verified EastMoney push2ex live pools
  let emZtTotal = 0;
  let emDtTotal = 0;
  let emZbTotal = 0;
  const needZt = limitUpPool.length === 0;
  const needDt = limitDownPool.length === 0;
  const needZb = limitBreakPool.length === 0;
  if (needZt || needDt || needZb) {
    const [emZt, emDt, emZb] = await Promise.all([
      needZt ? fetchEmPool('getTopicZTPool', 'fbt:asc') : Promise.resolve(null),
      needDt ? fetchEmPool('getTopicDTPool', 'fund:asc') : Promise.resolve(null),
      needZb ? fetchEmPool('getTopicZBPool', 'fbt:asc') : Promise.resolve(null),
    ]);
    if (emZt && emZt.pool && emZt.pool.length > 0) {
      emZtTotal = Number(emZt.tc ?? emZt.pool.length);
      limitUpPool = emZt.pool.map((r: any) => {
        const lbc = Number(r.lbc ?? 1);
        const days = Number(r.zttj?.days ?? lbc);
        const ct = Number(r.zttj?.ct ?? lbc);
        return {
          thscode: toThsCode(r.c, r.m),
          name: String(r.n || r.c),
          lastPrice: round(Number(r.p ?? 0) / 1000, 2),
          pctChange: round(Number(r.zdp ?? 0), 2),
          limitUpTime: formatEmTime(r.fbt),
          reason: String(r.hybk || '题材催化'),
          continueDays: lbc,
          continueText: lbc >= 2 ? `${lbc}连板` : days > 1 && ct > 1 ? `${days}天${ct}板` : '首板',
          sealMoneyWan: round(Number(r.fund ?? 0) / 1e4, 0),
          openTimes: Number(r.zbc ?? 0),
        };
      });
    }
    if (emDt && emDt.pool && emDt.pool.length > 0) {
      emDtTotal = Number(emDt.tc ?? emDt.pool.length);
      limitDownPool = emDt.pool.map((r: any) => {
        const cont = Number(r.days ?? 1);
        return {
          thscode: toThsCode(r.c, r.m),
          name: String(r.n || r.c),
          lastPrice: round(Number(r.p ?? 0) / 1000, 2),
          pctChange: round(Number(r.zdp ?? 0), 2),
          continueDays: cont,
          continueText: cont >= 2 ? `${cont}连跌` : '首跌',
          openTimes: Number(r.oc ?? 0),
          turnoverYi: round(Number(r.amount ?? 0) / 1e8, 2),
          turnoverRatioPct: round(Number(r.hs ?? 0), 2),
          reason: String(r.hybk || '退潮承压'),
        };
      });
    }
    if (emZb && emZb.pool && emZb.pool.length > 0) {
      emZbTotal = Number(emZb.tc ?? emZb.pool.length);
      limitBreakPool = emZb.pool
        .map((r: any) => {
          const thscode = toThsCode(r.c, r.m);
          const pct = round(Number(r.zdp ?? 0), 2);
          const cap = inferLimitCapPct(thscode);
          return {
            thscode,
            name: String(r.n || r.c),
            lastPrice: round(Number(r.p ?? 0) / 1000, 2),
            pctChange: pct,
            drawdownFromLimitPct: round(Math.max(0, cap - pct), 2),
            openTimes: Number(r.zbc ?? 0),
            firstSealTime: formatEmTime(r.fbt),
            lastSealTime: null,
            turnoverRatioPct: round(Number(r.hs ?? 0), 2),
            turnoverYi: round(Number(r.amount ?? 0) / 1e8, 1),
          };
        })
        .sort((a: LimitBreakStock, b: LimitBreakStock) => b.drawdownFromLimitPct - a.drawdownFromLimitPct);
    }
    console.log(`[fuyaoClient] push2ex补全(${yyyymmdd}): 涨停=${limitUpPool.length}(${emZtTotal}) 跌停=${limitDownPool.length}(${emDtTotal}) 炸板=${limitBreakPool.length}(${emZbTotal})`);
  }

  const pageBoardsSum = (stats?.page_boards || []).reduce(
    (s: number, b: any) => s + Number(b.stock_count ?? 0),
    0
  );
  const fuyaoLuTotal = Number(luPool?.pagination?.total ?? 0);
  const fuyaoLuStats = Number(stats?.limit_up_stock_count ?? 0);
  const resolvedLuCount = Math.max(fuyaoLuTotal, fuyaoLuStats, pageBoardsSum, emZtTotal, limitUpPool.length);
  const fuyaoLdTotal = Number(ldPool?.pagination?.total ?? 0);
  const resolvedLdCount = Math.max(fuyaoLdTotal, emDtTotal, limitDownPool.length);
  const resolvedLbCount = Math.max(Number(stats?.open_stock_count ?? 0), emZbTotal, limitBreakPool.length);
  const resolvedTouched = Math.max(
    Number(stats?.touched_limit_up_stock_count ?? 0),
    resolvedLuCount + resolvedLbCount
  );
  const rawSeal = Number(stats?.seal_rate ?? 0);
  const resolvedSealRate = rawSeal > 0 ? rawSeal : resolvedTouched > 0 ? round(resolvedLuCount / resolvedTouched, 4) : 0;

  const limitStats: MarketLimitStats = {
    tradeDate,
    sealRate: resolvedSealRate,
    limitUpCount: resolvedLuCount,
    limitDownCount: resolvedLdCount,
    limitBreakCount: resolvedLbCount,
    touchedLimitUpCount: resolvedTouched,
    exactBoards: (stats?.exact_boards || []).map((b: any) => ({
      boardNum: Number(b.board_num),
      stockCount: Number(b.stock_count),
    })),
    pageBoards: (stats?.page_boards || []).map((b: any) => ({
      boardLevel: String(b.board_level),
      stockCount: Number(b.stock_count),
      promotionRate: b.promotion_rate === null || b.promotion_rate === undefined ? null : Number(b.promotion_rate),
    })),
  };

  const ladder: LimitLadderDay[] = (ladderRes?.item || []).slice(0, 14).map((d: any) => {
    const b = d.boards || {};
    const highList = [
      ...(b.seven_over || []),
      ...(b.six_board || []),
      ...(b.five_board || []),
      ...(b.four_board || []),
      ...(b.three_board || []),
    ];
    return {
      date: d.date,
      twoBoard: (b.two_board || []).length,
      threeBoard: (b.three_board || []).length,
      fourBoard: (b.four_board || []).length,
      fiveBoard: (b.five_board || []).length,
      sixBoard: (b.six_board || []).length,
      sevenOver: (b.seven_over || []).length,
      highBoardNames: highList.slice(0, 5).map((s: any) => `${s.name}(${s.board_num})`),
    };
  });

  const dragonTigerList: DragonTigerStock[] = (lhbRes?.stock_items || [])
    .filter((st: any) => st && st.thscode)
    .map((st: any) => ({
      thscode: String(st.thscode),
      name: String(st.name || st.thscode),
      pctChange: round((st.change ?? 0) * 100, 2),
      netValueWan: round((st.net_value ?? 0) / 1e4, 0),
      orgNetValueWan: round((st.org_net_value ?? 0) / 1e4, 0),
      hotMoneyNetValueWan: round((st.hot_money_net_value ?? 0) / 1e4, 0),
      buyValueWan: round((st.buy_value ?? 0) / 1e4, 0),
      sellValueWan: round((st.sell_value ?? 0) / 1e4, 0),
      concepts: (st.concept_list || []).map((c: any) => c.name).slice(0, 4),
      limitReason: st.limit_reason,
      hotRank: st.hot_rank,
    }));

  const hotStocks: HotStock[] = (hotRes?.item || []).slice(0, 20).map((st: any) => ({
    thscode: st.thscode,
    name: st.name,
    rank: Number(st.rank ?? 0),
    heat: Number(st.heat ?? 0),
    rankChange: Number(st.rank_change ?? 0),
    rankTrend: st.rank_trend === 'up' || st.rank_trend === 'down' ? st.rank_trend : 'flat',
  }));

  // Build official stock -> concept & stock -> industry maps
  const stockConceptMap = new Map<string, string[]>();
  const conceptFreq = new Map<string, { code: string; name: string; count: number }>();
  const luCodeSet = new Set<string>(limitUpPool.map((st) => String(st.thscode || '').toUpperCase()));
  const SKIP_CONCEPTS = new Set(['融资融券', '转融券标的', '深股通', '沪股通', 'MSCI概念', '标普道琼斯A股', '富时罗素概念', '富时罗素概念股', '同花顺果指数', '央企国企改革', '地方国企改革', '国企改革', '百元股', '高股息精选', '证金持股', '汇金持股', '破净股', 'ST板块']);
  for (const row of conceptMapRes?.item || []) {
    const code = String(row.thscode || '').toUpperCase();
    const list: string[] = [];
    for (const idx of row.index_list || []) {
      const idxCode = String(idx.thscode || '');
      const idxName = String(idx.name || '');
      if (idxCode) list.push(idxCode);
      if (idxName) list.push(idxName);
      if (idxCode && idxName && !SKIP_CONCEPTS.has(idxName) && luCodeSet.has(code)) {
        const cur = conceptFreq.get(idxCode) || { code: idxCode, name: idxName, count: 0 };
        cur.count += 1;
        conceptFreq.set(idxCode, cur);
      }
    }
    stockConceptMap.set(code, list);
  }

  const stockIndustryMap = new Map<string, string[]>();
  for (const row of industryMapRes?.item || []) {
    const code = String(row.thscode || '').toUpperCase();
    const list: string[] = [];
    for (const idx of row.index_list || []) {
      if (idx.thscode) list.push(String(idx.thscode));
      if (idx.name) list.push(String(idx.name));
    }
    stockIndustryMap.set(code, list);
  }

  // Batch fetch live snapshots for the top 16 hottest concepts by real limit-up count
  const topConceptMetas = [...conceptFreq.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 16);
  const conceptNameMap = new Map(topConceptMetas.map((c) => [c.code, c.name]));
  const conceptSnapRes =
    topConceptMetas.length > 0
      ? await fuyaoGet(
          `/api/a-share-index/prices/snapshot?thscodes=${topConceptMetas.map((c) => c.code).join(',')}`,
          apiKey
        ).catch(() => ({ item: [] }))
      : { item: [] };

  const conceptSnapshots: SectorRaw[] = (conceptSnapRes?.item || []).map((x: any) => ({
    thscode: x.thscode,
    name: conceptNameMap.get(x.thscode) || x.thscode,
    lastPrice: round(x.last_price ?? 0, 2),
    pctChange: round(x.price_change_ratio_pct ?? 0, 2),
    openPrice: round(x.open_price ?? 0, 2),
    highPrice: round(x.high_price ?? 0, 2),
    lowPrice: round(x.low_price ?? 0, 2),
    turnoverYi: round((x.turnover ?? 0) / 1e8, 1),
  }));

  const anomalies: StockAnomalyItem[] = (anomalyRes?.item || []).map((a: any) => ({
    thscode: String(a.thscode || ''),
    name: String(a.stock_name || a.thscode || ''),
    tagName: String(a.tag_name || '异动'),
    analysisContent: String(a.analysis_content || ''),
    keywords: Array.isArray(a.keyword_list) ? a.keyword_list.map(String) : [],
  }));

  const abnormalMonitors = (abnRes?.item || []).slice(0, 12).map((a: any) => ({
    thscode: a.thscode,
    name: a.name,
    label: a.monitor_label || '重点监控',
  }));

  // Fetch real 90-day daily history for top 20 active industry sectors in chunks of 8
  const sectorHistCandidates = [...sectors]
    .sort((a, b) => Math.abs(b.pctChange) * 1.4 + b.turnoverYi / 200 - (Math.abs(a.pctChange) * 1.4 + a.turnoverYi / 200))
    .slice(0, 20)
    .map((s) => s.thscode);
  const sectorHistChunks: string[][] = [];
  for (let i = 0; i < sectorHistCandidates.length; i += 8) {
    sectorHistChunks.push(sectorHistCandidates.slice(i, i + 8));
  }
  const sectorHistStartMs = endMs - 110 * 86400 * 1000;
  const priorSnap = getLatestPriorSnapshot(tradeDate);
  const prevCodesCsv = priorSnap
    ? [...new Set([...(priorSnap.limitUpSnapshot || []).map((x) => x.thscode), ...(priorSnap.limitBreakSnapshot || []).map((x) => x.thscode)])]
        .slice(0, 75)
        .join(',')
    : '';

  const [sectorHistChunkResults, prevSnapRes] = await Promise.all([
    Promise.all(
      sectorHistChunks.map((chunk) =>
        fuyaoGet(
          `/api/a-share-index/prices/historical-batch?thscodes=${chunk.join(',')}&interval=1d&start=${sectorHistStartMs}&end=${endMs}`,
          apiKey
        ).catch((err) => {
          console.warn('[fuyaoClient] sector historical-batch failed:', chunk.join(','), err?.message || err);
          return { item: [] };
        })
      )
    ),
    prevCodesCsv
      ? fuyaoGet(`/api/a-share/prices/snapshot?thscodes=${prevCodesCsv}`, apiKey).catch((err) => {
          console.warn('[fuyaoClient] prev stock snapshot failed:', err?.message || err);
          return { item: [] };
        })
      : Promise.resolve({ item: [] }),
  ]);

  const sectorHistoryMap = new Map<string, HistoricalBar[]>();
  for (const chunkRes of sectorHistChunkResults) {
    for (const series of chunkRes?.item || []) {
      const bars: HistoricalBar[] = (series.item || []).map((b: any) => ({
        date: formatDateFromMs(b.date_ms),
        dateMs: b.date_ms,
        open: round(b.open_price ?? 0, 2),
        high: round(b.high_price ?? 0, 2),
        low: round(b.low_price ?? 0, 2),
        close: round(b.close_price ?? 0, 2),
        volume: b.volume ?? 0,
        turnoverYi: round((b.turnover ?? 0) / 1e8, 1),
      }));
      if (bars.length > 0) {
        sectorHistoryMap.set(series.thscode, bars.slice(-70));
      }
    }
  }

  const prevStockSnapshots = new Map<string, { openPrice: number; lastPrice: number; prevPrice: number }>();
  for (const q of prevSnapRes?.item || []) {
    const code = String(q.thscode || '').toUpperCase();
    if (!code) continue;
    prevStockSnapshots.set(code, {
      openPrice: round(Number(q.open_price ?? 0), 2),
      lastPrice: round(Number(q.last_price ?? 0), 2),
      prevPrice: round(Number(q.prev_price ?? 0), 2),
    });
  }

  const sectorPctMap = new Map<string, number>();
  for (const s of sectors) {
    sectorPctMap.set(s.name, s.pctChange);
    sectorPctMap.set(s.name.replace(/行业$/, ''), s.pctChange);
  }
  const lhbOrgNetWan = dragonTigerList.reduce((acc, st) => acc + (st.orgNetValueWan || 0), 0);
  const lhbHotMoneyNetWan = dragonTigerList.reduce((acc, st) => acc + (st.hotMoneyNetValueWan || 0), 0);

  // Defer heavy 5-year style-ratio history fetch to optional final wave so it never contends with core data
  const [styleRatioInput, institutionalFutures, capitalFlowStructure, marginSnapshot] = await Promise.all([
    fetchStyleRatioHistory(apiKey, endMs).catch(() => undefined),
    fetchInstitutionalFuturesPositions(apiKey, tradeDate).catch(() => undefined),
    fetchCapitalFlowStructure(tradeDate, lhbOrgNetWan, lhbHotMoneyNetWan, sectorPctMap).catch(() => undefined),
    fetchMarginHistorySummary().catch(() => null),
  ]);

  return {
    tradeDate,
    dataSource: 'fuyao_live',
    dataSourceNote: '已直连同花顺扶摇 Financial-API 实时行情、期指机构持仓、概念反查、炸板池、跌停明细、板块日线，并辅以东财主力/散户资金流与两融汇总',
    indices,
    sectors,
    conceptSnapshots,
    stockConceptMap,
    stockIndustryMap,
    limitStats,
    ladder,
    limitUpPool,
    limitDownPool,
    limitBreakPool,
    dragonTigerList,
    hotStocks,
    anomalies,
    abnormalMonitors,
    sectorHistoryMap,
    prevStockSnapshots,
    styleRatioInput,
    marginSnapshot,
    institutionalFutures,
    capitalFlowStructure,
  };
}

function finalizeOverview(
  payload: MarketOverviewPayload,
  marginSnapshot?: MarginSnapshotInput | null
): MarketOverviewPayload {
  if (payload.decisionInsights) {
    const locked = loadLockedWeeklyMainlines(payload.tradeDate);
    const updatedChecklist = evaluateBottomChecklist({
      tradeDate: payload.tradeDate,
      topBottom: payload.topBottom,
      trendRisk: payload.decisionInsights.trendRisk,
      emotionCycle: payload.decisionInsights.emotionCycle,
      limitDownStructure: payload.decisionInsights.limitDownStructure,
      styleRatio: payload.decisionInsights.styleRatio,
      smartMoney: payload.decisionInsights.smartMoney,
      sectors: payload.sectors,
      margin: marginSnapshot ?? (
        payload.decisionInsights.bottomChecklist?.marginBalanceYi
          ? {
              date: payload.decisionInsights.bottomChecklist.marginDate || payload.tradeDate,
              balanceYi: payload.decisionInsights.bottomChecklist.marginBalanceYi,
              ratioOfFloatCapPct: payload.decisionInsights.bottomChecklist.marginRatioPct || 0,
              netBuyYi: payload.decisionInsights.bottomChecklist.marginNetBuyYi || 0,
            }
          : null
      ),
      institutionalFutures: payload.decisionInsights.institutionalFutures,
      capitalFlow: payload.decisionInsights.capitalFlowStructure,
      lockedWeeklyMainlines: locked,
    });
    if (!locked) {
      persistWeeklyMainlines(updatedChecklist.weeklyMainlines);
    }
    payload.decisionInsights.bottomChecklist = updatedChecklist;

    payload.decisionInsights.executiveDecision = computeExecutiveDecisionSignal({
      marketSentiment: payload.marketSentiment,
      limitStats: payload.limitStats,
      topBottom: payload.topBottom,
      forecast: payload.forecast,
      sectors: payload.sectors,
      trendRisk: payload.decisionInsights.trendRisk,
      emotionCycle: payload.decisionInsights.emotionCycle,
      moneyEffect: payload.decisionInsights.moneyEffect,
      sectorRotation: payload.decisionInsights.sectorRotation,
      limitDownStructure: payload.decisionInsights.limitDownStructure,
      smartMoney: payload.decisionInsights.smartMoney,
      historicalAnalogs: payload.decisionInsights.historicalAnalogs,
    });

    // Strictly internal post-market execution plan (never included in Douyin combined poster or 200-char copy)
    payload.decisionInsights.tradePlan = buildTradeExecutionPlan(payload);
    payload.decisionInsights.tradePlanHistory = recordAndSummarizeTradePlanHistory(payload);
  }
  return payload;
}

export async function getMarketOverview(forceRefresh = false): Promise<MarketOverviewPayload> {
  const apiKey = process.env.FUYAO_API_KEY?.trim();

  if (!forceRefresh && cachedOverview && Date.now() - cachedOverview.fetchedAt < CACHE_TTL_MS) {
    // If key was added later, invalidate stale cached snapshot
    if (!(apiKey && cachedOverview.payload.dataSource === 'cached_snapshot')) {
      return cachedOverview.payload;
    }
  }

  if (apiKey) {
    try {
      const liveBundle = await fetchLiveFuyaoBundle(apiKey);
      const payload = finalizeOverview(
        attachHistoryInsights(buildMarketOverview(liveBundle), liveBundle.prevStockSnapshots),
        liveBundle.marginSnapshot
      );
      cachedOverview = { payload, fetchedAt: Date.now() };
      return payload;
    } catch (err) {
      console.error('[fuyaoClient] fetchLiveFuyaoBundle failed:', err instanceof Error ? err.stack || err.message : err);
      const seed = finalizeOverview(
        attachHistoryInsights(
          buildMarketOverview({
            ...buildSeedMarketInput(),
            dataSourceNote: `扶摇实时接口请求失败（${err instanceof Error ? err.message : '网络异常'}），暂展示 2026-12-28 收盘缓存快照`,
          })
        )
      );
      cachedOverview = { payload: seed, fetchedAt: Date.now() };
      return seed;
    }
  }

  const seed = finalizeOverview(attachHistoryInsights(buildMarketOverview(buildSeedMarketInput())));
  cachedOverview = { payload: seed, fetchedAt: Date.now() };
  return seed;
}
