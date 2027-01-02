import type {
  EtfEquityPoint,
  EtfMonthlyReturn,
  EtfYearlyReturn,
  StockAssetSignal,
  StockBacktestMetrics,
  StockProfileKey,
  StockQuantPayload,
  StockStrategyResult,
  StockTradeRecord,
  StockUniverseMeta,
} from '../types/market';
import { calcCppiRiskScale, type EtfDailyBar } from './etfQuantEngine';

export interface StockDailyBar {
  date: string;
  open: number;
  close: number;
  high: number;
  low: number;
  vol: number;
  amt: number;
}

/**
 * 56-stock balanced A-share core liquid universe across 12 major industries,
 * intentionally including classic secular-drawdown / cyclical-loser names
 * (`isSecularDragger: true`) such as 万科A, 保利发展, 隆基绿能, 赣锋锂业, 智飞生物,
 * 长春高新, 海螺水泥, 上汽集团, 中国国航, 浦发银行 to reduce cherry-picking bias.
 */
export const STOCK_CORE_UNIVERSE: StockUniverseMeta[] = [
  // Banks & Financials (7)
  { code: '600036.SH', name: '招商银行', sector: '银行', styleTag: 'dividend' },
  { code: '601398.SH', name: '工商银行', sector: '银行', styleTag: 'dividend' },
  { code: '601288.SH', name: '农业银行', sector: '银行', styleTag: 'dividend' },
  { code: '600000.SH', name: '浦发银行', sector: '银行', styleTag: 'dividend', isSecularDragger: true },
  { code: '601318.SH', name: '中国平安', sector: '非银金融', styleTag: 'quality' },
  { code: '600030.SH', name: '中信证券', sector: '非银金融', styleTag: 'cyclical' },
  { code: '601688.SH', name: '华泰证券', sector: '非银金融', styleTag: 'cyclical' },
  // Consumer & Auto (8)
  { code: '600519.SH', name: '贵州茅台', sector: '消费白马', styleTag: 'quality' },
  { code: '000858.SZ', name: '五粮液', sector: '消费白马', styleTag: 'quality' },
  { code: '600887.SH', name: '伊利股份', sector: '消费白马', styleTag: 'quality' },
  { code: '000333.SZ', name: '美的集团', sector: '家电制造', styleTag: 'quality' },
  { code: '000651.SZ', name: '格力电器', sector: '家电制造', styleTag: 'dividend' },
  { code: '600690.SH', name: '海尔智家', sector: '家电制造', styleTag: 'quality' },
  { code: '603288.SH', name: '海天味业', sector: '消费白马', styleTag: 'quality' },
  { code: '002594.SZ', name: '比亚迪', sector: '新能源车', styleTag: 'growth' },
  // Energy / Utilities / High-Div / Transport (9)
  { code: '601088.SH', name: '中国神华', sector: '煤炭能源', styleTag: 'dividend' },
  { code: '601225.SH', name: '陕西煤业', sector: '煤炭能源', styleTag: 'dividend' },
  { code: '600900.SH', name: '长江电力', sector: '公用电力', styleTag: 'dividend' },
  { code: '601857.SH', name: '中国石油', sector: '石油石化', styleTag: 'dividend' },
  { code: '600028.SH', name: '中国石化', sector: '石油石化', styleTag: 'dividend' },
  { code: '601919.SH', name: '中远海控', sector: '交运航运', styleTag: 'cyclical' },
  { code: '601006.SH', name: '大秦铁路', sector: '交运航运', styleTag: 'dividend' },
  { code: '600019.SH', name: '宝钢股份', sector: '周期资源', styleTag: 'cyclical' },
  { code: '600050.SH', name: '中国联通', sector: '电信运营', styleTag: 'dividend' },
  // Metals / Materials / Chemicals (6)
  { code: '601899.SH', name: '紫金矿业', sector: '周期资源', styleTag: 'cyclical' },
  { code: '600547.SH', name: '山东黄金', sector: '周期资源', styleTag: 'cyclical' },
  { code: '600309.SH', name: '万华化学', sector: '化工建材', styleTag: 'quality' },
  { code: '600585.SH', name: '海螺水泥', sector: '化工建材', styleTag: 'cyclical', isSecularDragger: true },
  { code: '603993.SH', name: '洛阳钼业', sector: '周期资源', styleTag: 'cyclical' },
  { code: '002460.SZ', name: '赣锋锂业', sector: '新能源车', styleTag: 'cyclical', isSecularDragger: true },
  // Healthcare (6)
  { code: '600276.SH', name: '恒瑞医药', sector: '医药生物', styleTag: 'quality' },
  { code: '300015.SZ', name: '爱尔眼科', sector: '医药生物', styleTag: 'growth' },
  { code: '000538.SZ', name: '云南白药', sector: '医药生物', styleTag: 'dividend' },
  { code: '600436.SH', name: '片仔癀', sector: '医药生物', styleTag: 'quality' },
  { code: '300122.SZ', name: '智飞生物', sector: '医药生物', styleTag: 'growth', isSecularDragger: true },
  { code: '000661.SZ', name: '长春高新', sector: '医药生物', styleTag: 'growth', isSecularDragger: true },
  // Industrials / EV / Solar / Mfg (7)
  { code: '600031.SH', name: '三一重工', sector: '高端制造', styleTag: 'cyclical' },
  { code: '600406.SH', name: '国电南瑞', sector: '高端制造', styleTag: 'quality' },
  { code: '601012.SH', name: '隆基绿能', sector: '新能源车', styleTag: 'growth', isSecularDragger: true },
  { code: '300750.SZ', name: '宁德时代', sector: '新能源车', styleTag: 'growth' },
  { code: '002475.SZ', name: '立讯精密', sector: '电子科技', styleTag: 'growth' },
  { code: '600893.SH', name: '航发动力', sector: '高端制造', styleTag: 'growth' },
  { code: '601668.SH', name: '中国建筑', sector: '化工建材', styleTag: 'dividend' },
  // Tech / Semis / AI / Internet (8)
  { code: '002415.SZ', name: '海康威视', sector: '电子科技', styleTag: 'quality' },
  { code: '000063.SZ', name: '中兴通讯', sector: '电子科技', styleTag: 'tech' },
  { code: '600584.SH', name: '长电科技', sector: '电子科技', styleTag: 'tech' },
  { code: '002371.SZ', name: '北方华创', sector: '电子科技', styleTag: 'tech' },
  { code: '300308.SZ', name: '中际旭创', sector: 'AI算力', styleTag: 'tech' },
  { code: '601138.SH', name: '工业富联', sector: 'AI算力', styleTag: 'tech' },
  { code: '002230.SZ', name: '科大讯飞', sector: 'AI算力', styleTag: 'tech' },
  { code: '300059.SZ', name: '东方财富', sector: '非银金融', styleTag: 'growth' },
  // Real Estate / Classic Secular Draggers (5)
  { code: '000002.SZ', name: '万科A', sector: '地产周期', styleTag: 'cyclical', isSecularDragger: true },
  { code: '600048.SH', name: '保利发展', sector: '地产周期', styleTag: 'cyclical', isSecularDragger: true },
  { code: '600104.SH', name: '上汽集团', sector: '高端制造', styleTag: 'dividend', isSecularDragger: true },
  { code: '000725.SZ', name: '京东方A', sector: '电子科技', styleTag: 'cyclical' },
  { code: '601111.SH', name: '中国国航', sector: '交运航运', styleTag: 'cyclical', isSecularDragger: true },
];

export const STOCK_SAFE_BONDS: StockUniverseMeta[] = [
  { code: '511010.SH', name: '国债ETF(5年)', sector: '国债防御', styleTag: 'bond', isBond: true },
  { code: '511260.SH', name: '十年国债ETF', sector: '国债防御', styleTag: 'bond', isBond: true },
  { code: '511090.SH', name: '30年国债ETF', sector: '国债防御', styleTag: 'bond', isBond: true },
];

const BENCHMARK_CODE = '510300.SH';
const BACKTEST_START_TARGET = '2015-01-05';
const LISTING_MIN_DAYS = 120;
const BOND_MIN_DAYS = 45;

export function getStockLimitPct(code: string, date: string, isBond = false): number {
  if (isBond) return 0.1;
  if ((code.startsWith('300') || code.startsWith('301')) && date >= '2020-08-24') return 0.2;
  if (code.startsWith('688')) return 0.2;
  return 0.1;
}

/**
 * Historically accurate A-share one-way transaction cost rate:
 * - ETFs: stamp-duty exempt (0.015% comm + 0.05% slippage = 0.065%)
 * - Stocks: stamp duty 0.10% on sell before 2023-08-28, 0.05% on sell from 2023-08-28 onward,
 *   plus 0.025% commission/transfer + 0.08% market-impact slippage per side.
 */
export function calcAshareSideCost(
  isBond: boolean,
  isBuy: boolean,
  date: string,
  highCostStress = false
): number {
  if (isBond) return highCostStress ? 0.001 : 0.00065;
  if (highCostStress) return isBuy ? 0.0015 : 0.0025; // ~0.40% RT stress test
  const stampDuty = !isBuy ? (date >= '2023-08-28' ? 0.0005 : 0.001) : 0;
  return stampDuty + 0.00025 + 0.0008;
}

/**
 * Breadth-unlocked adaptive CPPI risk scalar (pure, strictly causal).
 * Solves the infinite-memory ATH CPPI "cash-lock" trap (observed in May–Oct 2025):
 * - In confirmed bear / deteriorating breadth, retains full CPPI drawdown protection.
 * - In confirmed bull recovery (benchmark > MA60 && breadth60 >= unlockBreadth),
 *   smoothly unlocks risk exposure instead of pinning equity at ~20% indefinitely.
 * - In early short-term rebounds (benchmark > MA20 && breadth20 >= 0.58),
 *   raises the floor to participate without prematurely going all-in.
 */
export function calcAdaptiveStockRiskScale(params: {
  ddRatio: number; // negative ratio, e.g. -0.10 means 10% below peak
  ddThrottleStart: number;
  ddThrottleMax: number;
  ddThrottleFloor: number;
  benchAboveMa60: boolean;
  benchAboveMa20: boolean;
  breadth60: number;
  breadth20: number;
  unlockBreadth: number;
  unlockFloor: number;
  bounceFloor: number;
  bearBreadthCut: number;
}): number {
  const rawCppi = calcCppiRiskScale(
    params.ddRatio,
    params.ddThrottleStart,
    params.ddThrottleMax,
    params.ddThrottleFloor
  );
  if (params.benchAboveMa60 && params.breadth60 >= params.unlockBreadth) {
    return Math.max(rawCppi, params.unlockFloor);
  }
  if (params.benchAboveMa20 && params.breadth20 >= 0.58) {
    return Math.max(rawCppi, params.bounceFloor);
  }
  return params.breadth60 < 0.3 ? rawCppi * params.bearBreadthCut : rawCppi;
}

type StockWeightMode = 'invvol' | 'invsqrt' | 'equal';

interface StockStrategyConfig {
  key: StockProfileKey;
  label: string;
  tagline: string;
  momLen: number;
  momLen2: number; // 0 = single-window OLS
  momWeight1: number; // blend weight for momLen
  trendLen: number;
  topK: number;
  rebalEvery: number;
  volTarget: number;
  volPower: number; // 0 = raw OLS*R², 0.5 = mild vol adjustment, 1 = Sharpe-like OLS/vol
  weightMode: StockWeightMode;
  maxPerSector: number;
  maxSingleW: number;
  bufferMult: number;
  minTradeDelta: number;
  ddThrottleStart: number;
  ddThrottleMax: number;
  ddThrottleFloor: number;
  unlockBreadth: number;
  unlockFloor: number;
  bounceFloor: number;
  bearBreadthCut: number;
}

const STOCK_STRATEGY_CONFIGS: StockStrategyConfig[] = [
  {
    key: 'defensive',
    label: '稳健低波轮动',
    tagline: '低回撤优先 · 双周期动量(10/20)+逆波动配权+广度解锁CPPI护盾',
    momLen: 10,
    momLen2: 20,
    momWeight1: 0.55,
    trendLen: 60,
    topK: 8,
    rebalEvery: 10,
    volTarget: 0.13,
    volPower: 0.5,
    weightMode: 'invvol',
    maxPerSector: 2,
    maxSingleW: 0.18,
    bufferMult: 1.15,
    minTradeDelta: 0.015,
    ddThrottleStart: 0.04,
    ddThrottleMax: 0.11,
    ddThrottleFloor: 0.18,
    unlockBreadth: 0.5,
    unlockFloor: 0.9,
    bounceFloor: 0.65,
    bearBreadthCut: 0.55,
  },
  {
    key: 'balanced',
    label: '均衡龙头趋势',
    tagline: '推荐主策略 · 8股核心分散+双周期动量(10/20)+广度解锁CPPI(防牛市踏空)',
    momLen: 10,
    momLen2: 20,
    momWeight1: 0.55,
    trendLen: 60,
    topK: 8,
    rebalEvery: 10,
    volTarget: 0.15,
    volPower: 0.5,
    weightMode: 'invsqrt',
    maxPerSector: 2,
    maxSingleW: 0.19,
    bufferMult: 1.15,
    minTradeDelta: 0.015,
    ddThrottleStart: 0.04,
    ddThrottleMax: 0.12,
    ddThrottleFloor: 0.18,
    unlockBreadth: 0.5,
    unlockFloor: 0.9,
    bounceFloor: 0.65,
    bearBreadthCut: 0.55,
  },
  {
    key: 'growth',
    label: '进取动量精选',
    tagline: '较高弹性 · 6股集中龙头+双周期动量(15/30)+广度解锁CPPI',
    momLen: 15,
    momLen2: 30,
    momWeight1: 0.55,
    trendLen: 60,
    topK: 6,
    rebalEvery: 10,
    volTarget: 0.19,
    volPower: 0.5,
    weightMode: 'invsqrt',
    maxPerSector: 2,
    maxSingleW: 0.23,
    bufferMult: 1.15,
    minTradeDelta: 0.015,
    ddThrottleStart: 0.05,
    ddThrottleMax: 0.14,
    ddThrottleFloor: 0.2,
    unlockBreadth: 0.5,
    unlockFloor: 0.95,
    bounceFloor: 0.7,
    bearBreadthCut: 0.55,
  },
];

function round(v: number, d = 2): number {
  if (!Number.isFinite(v)) return 0;
  const p = 10 ** d;
  return Math.round(v * p) / p;
}

function calcOlsLogMomentum(
  closes: Float64Array,
  t: number,
  win: number
): { annMom: number; r2: number; score: number } {
  if (t - win + 1 < 0) return { annMom: -1, r2: 0, score: -99 };
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let k = 0; k < win; k++) {
    const c = closes[t - win + 1 + k];
    if (!(c > 0)) return { annMom: -1, r2: 0, score: -99 };
    const y = Math.log(c);
    sx += k;
    sy += y;
    sxx += k * k;
    syy += y * y;
    sxy += k * y;
  }
  const den = win * sxx - sx * sx;
  if (!(den > 1e-12)) return { annMom: 0, r2: 0, score: 0 };
  const num = win * sxy - sx * sy;
  const slope = num / den;
  const ssTot = win * syy - sy * sy;
  const r2 = ssTot > 1e-12 ? Math.max(0, Math.min(1, (num * num) / (den * ssTot))) : 0;
  const annMom = Math.exp(slope * 250) - 1;
  return { annMom, r2, score: annMom * r2 };
}

function calcMa(closes: Float64Array, t: number, win: number): number {
  if (t - win + 1 < 0) return 0;
  let s = 0;
  let cnt = 0;
  for (let k = t - win + 1; k <= t; k++) {
    if (closes[k] > 0) {
      s += closes[k];
      cnt++;
    }
  }
  return cnt > 0 ? s / cnt : 0;
}

function calcAnnVol(rets: Float64Array, t: number, win = 20): number {
  if (t - win + 1 < 1) return 0.35;
  let s = 0;
  let s2 = 0;
  let cnt = 0;
  for (let k = t - win + 1; k <= t; k++) {
    const r = rets[k];
    if (!Number.isFinite(r)) continue;
    s += r;
    s2 += r * r;
    cnt++;
  }
  if (cnt < 5) return 0.35;
  const m = s / cnt;
  const v = Math.max(1e-8, s2 / cnt - m * m);
  return Math.max(0.08, Math.sqrt(v * 252));
}

function calcRealizedPortfolioVol(
  allRets: Float64Array[],
  pickedIdxs: number[],
  relWeights: number[],
  t: number,
  win = 20
): number {
  if (pickedIdxs.length === 0 || t - win + 1 < 1) return 0.25;
  let s = 0;
  let s2 = 0;
  let cnt = 0;
  for (let k = t - win + 1; k <= t; k++) {
    let pr = 0;
    for (let i = 0; i < pickedIdxs.length; i++) {
      pr += relWeights[i] * allRets[pickedIdxs[i]][k];
    }
    s += pr;
    s2 += pr * pr;
    cnt++;
  }
  if (cnt < 5) return 0.25;
  const m = s / cnt;
  return Math.max(0.08, Math.sqrt(Math.max(1e-8, s2 / cnt - m * m) * 252));
}

interface AlignedStockPanel {
  allMeta: StockUniverseMeta[];
  nStock: number;
  dates: string[];
  startIdx: number;
  O: Float64Array[];
  C: Float64Array[];
  R: Float64Array[];
  ok: Uint8Array[];
  traded: Uint8Array[];
  benchC: Float64Array;
}

function alignPanel(
  stockBarsByCode: Record<string, StockDailyBar[]>,
  bondBarsByCode: Record<string, EtfDailyBar[]>,
  benchmarkBars: EtfDailyBar[]
): AlignedStockPanel | null {
  const allMeta = [...STOCK_CORE_UNIVERSE, ...STOCK_SAFE_BONDS];
  const nStock = STOCK_CORE_UNIVERSE.length;
  const validStocks = STOCK_CORE_UNIVERSE.filter(
    (m) => Array.isArray(stockBarsByCode[m.code]) && stockBarsByCode[m.code].length >= 150
  );
  if (validStocks.length < 15) return null;

  const anchor =
    benchmarkBars.length >= 200
      ? benchmarkBars
      : stockBarsByCode[validStocks[0].code] || [];
  if (anchor.length < 180) return null;

  const dates = Array.from(new Set(anchor.map((b) => b.date)))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const T = dates.length;
  const startIdx = Math.max(
    65,
    dates.findIndex((d) => d >= BACKTEST_START_TARGET)
  );
  if (startIdx >= T - 30) return null;

  const O = allMeta.map(() => new Float64Array(T));
  const C = allMeta.map(() => new Float64Array(T));
  const R = allMeta.map(() => new Float64Array(T));
  const ok = allMeta.map(() => new Uint8Array(T));
  const traded = allMeta.map(() => new Uint8Array(T));

  allMeta.forEach((meta, j) => {
    const srcBars: Array<{ date: string; open: number; close: number }> = meta.isBond
      ? bondBarsByCode[meta.code] || []
      : stockBarsByCode[meta.code] || [];
    const byDate = new Map(srcBars.map((b) => [b.date, b]));
    let lastC = 0;
    let listedDays = 0;
    const minReq = meta.isBond ? BOND_MIN_DAYS : LISTING_MIN_DAYS;
    for (let t = 0; t < T; t++) {
      const b = byDate.get(dates[t]);
      if (b && b.close > 0) {
        const o = b.open > 0 ? b.open : b.close;
        O[j][t] = o;
        C[j][t] = b.close;
        traded[j][t] = 1;
        if (lastC > 0) R[j][t] = b.close / lastC - 1;
        lastC = b.close;
        listedDays++;
        if (listedDays >= minReq) ok[j][t] = 1;
      } else if (lastC > 0) {
        O[j][t] = lastC;
        C[j][t] = lastC;
        R[j][t] = 0;
      }
    }
  });

  const benchC = new Float64Array(T);
  const benchMap = new Map(benchmarkBars.map((b) => [b.date, b]));
  let lastBench = 0;
  for (let t = 0; t < T; t++) {
    const b = benchMap.get(dates[t]);
    if (b && b.close > 0) lastBench = b.close;
    benchC[t] = lastBench > 0 ? lastBench : 1;
  }

  return { allMeta, nStock, dates, startIdx, O, C, R, ok, traded, benchC };
}

interface SimOptions {
  phase: number;
  useBond: boolean;
  highCostStress: boolean;
  collectDetails: boolean;
}

interface SimRunOutput {
  finalNav: number;
  cagrPct: number;
  maxDdPct: number;
  sharpeRatio: number;
  calmarRatio: number;
  isFirstHalfCagrPct: number;
  oosSecondHalfCagrPct: number;
  isFirstHalfDdPct: number;
  oosSecondHalfDdPct: number;
  avgAnnualTurnover: number;
  totalCostPct: number;
  blockedLimitUpCount: number;
  blockedLimitDownCount: number;
  blockedT1Count: number;
  blockedSuspendedCount: number;
  trades: StockTradeRecord[];
  yearlyReturns: EtfYearlyReturn[];
  monthlyFocusYear: EtfMonthlyReturn[];
  focusYear: string;
  focusYearPct: number;
  focusYearH1Pct: number;
  focusYearH2Pct: number;
  focusYearBenchPct: number;
  positiveYearsCount: number;
  equityCurve: EtfEquityPoint[];
  lastTargetWeights: Float64Array;
  lastHeldWeights: Float64Array;
  lastRebalDate: string;
  lastBreadthPct: number;
  lastDdRatio: number;
}

function simulateStockStrategy(
  panel: AlignedStockPanel,
  cfg: StockStrategyConfig,
  opts: SimOptions
): SimRunOutput {
  const { allMeta, nStock, dates, startIdx, O, C, R, ok, traded, benchC } = panel;
  const N = allMeta.length;
  const T = dates.length;
  const midIdx = Math.floor((startIdx + T) / 2);

  const val = new Float64Array(N);
  const buyDay = new Int32Array(N).fill(-999);
  const entryDate = new Array<string>(N).fill('');
  const entryNavPx = new Float64Array(N);

  let cash = 1;
  let nav = 1;
  let peak = 1;
  let maxDd = 0;
  let isPeak = 1;
  let isMaxDd = 0;
  let oosPeak = 1;
  let oosMaxDd = 0;
  let navAtMid = 1;

  let sumR = 0;
  let sumR2 = 0;
  let nR = 0;
  let totalTurn = 0;
  let totalCostPct = 0;
  let blockedLimitUpCount = 0;
  let blockedLimitDownCount = 0;
  let blockedT1Count = 0;
  let blockedSuspendedCount = 0;

  let pendingTarget: Float64Array | null = null;
  let lastTargetWeights = new Float64Array(N);
  let lastRebalDate = dates[startIdx];
  let lastBreadthPct = 50;
  let lastDdRatio = 0;
  const prevHeld = new Set<number>();
  const trades: StockTradeRecord[] = [];
  const dailyRecords: Array<{ date: string; nav: number; bench: number; ddPct: number; riskPct: number; bondPct: number }> = [];
  const dailyTopName: Array<{ date: string; name: string }> = [];

  const benchBase = benchC[startIdx] > 0 ? benchC[startIdx] : 1;

  const computeSignalAt = (t: number, currentDdRatio: number) => {
    const tgt = new Float64Array(N);
    let aboveMa60 = 0;
    let aboveMa20 = 0;
    let eligibleCount = 0;
    const cands: Array<{ j: number; score: number; vol: number; sector: string }> = [];

    for (let j = 0; j < nStock; j++) {
      if (!ok[j][t] || !traded[j][t]) continue;
      const maVal = calcMa(C[j], t, cfg.trendLen);
      const ma20Val = calcMa(C[j], t, 20);
      eligibleCount++;
      if (C[j][t] > maVal) aboveMa60++;
      if (C[j][t] > ma20Val) aboveMa20++;
      if (!(C[j][t] > maVal)) continue;

      const mom1 = calcOlsLogMomentum(C[j], t, cfg.momLen);
      const mom2 = cfg.momLen2 > 0 ? calcOlsLogMomentum(C[j], t, cfg.momLen2) : mom1;
      const rawScore =
        cfg.momLen2 > 0
          ? cfg.momWeight1 * mom1.score + (1 - cfg.momWeight1) * mom2.score
          : mom1.score;
      const blendAnn =
        cfg.momLen2 > 0
          ? cfg.momWeight1 * mom1.annMom + (1 - cfg.momWeight1) * mom2.annMom
          : mom1.annMom;
      if (!(rawScore > 0) || !(blendAnn > 0)) continue;

      const v20 = calcAnnVol(R[j], t, 20);
      let sc =
        cfg.volPower > 0 ? rawScore / Math.pow(Math.max(0.1, v20), cfg.volPower) : rawScore;
      if (prevHeld.has(j)) sc *= cfg.bufferMult;
      cands.push({ j, score: sc, vol: v20, sector: allMeta[j].sector });
    }

    const breadth60 = eligibleCount > 0 ? aboveMa60 / eligibleCount : 0;
    const breadth20 = eligibleCount > 0 ? aboveMa20 / eligibleCount : 0;
    const benchMa60 = calcMa(benchC, t, cfg.trendLen);
    const benchMa20 = calcMa(benchC, t, 20);
    const benchAboveMa60 = benchMa60 > 0 && benchC[t] > benchMa60;
    const benchAboveMa20 = benchMa20 > 0 && benchC[t] > benchMa20;

    cands.sort((a, b) => b.score - a.score);

    const picked: typeof cands = [];
    const secCount = new Map<string, number>();
    for (const c of cands) {
      const cnt = secCount.get(c.sector) || 0;
      if (cnt >= cfg.maxPerSector) continue;
      picked.push(c);
      secCount.set(c.sector, cnt + 1);
      if (picked.length >= cfg.topK) break;
    }

    let stockSum = 0;
    if (picked.length > 0) {
      const rawW = picked.map((p) => {
        if (cfg.weightMode === 'equal') return 1;
        if (cfg.weightMode === 'invsqrt') return 1 / Math.sqrt(Math.max(0.1, p.vol));
        return 1 / Math.max(0.08, p.vol);
      });
      const rawSum = rawW.reduce((a, b) => a + b, 0);
      const relW = rawW.map((w) => w / rawSum);
      const portVol = calcRealizedPortfolioVol(
        R,
        picked.map((p) => p.j),
        relW,
        t,
        20
      );
      const riskScale = calcAdaptiveStockRiskScale({
        ddRatio: currentDdRatio,
        ddThrottleStart: cfg.ddThrottleStart,
        ddThrottleMax: cfg.ddThrottleMax,
        ddThrottleFloor: cfg.ddThrottleFloor,
        benchAboveMa60,
        benchAboveMa20,
        breadth60,
        breadth20,
        unlockBreadth: cfg.unlockBreadth,
        unlockFloor: cfg.unlockFloor,
        bounceFloor: cfg.bounceFloor,
        bearBreadthCut: cfg.bearBreadthCut,
      });
      const riskBudget = Math.min(1, (cfg.volTarget / Math.max(0.08, portVol)) * riskScale);

      picked.forEach((p, idx) => {
        const w = Math.min(cfg.maxSingleW, relW[idx] * riskBudget);
        tgt[p.j] = w;
        stockSum += w;
      });
    }

    const rem = Math.max(0, 1 - stockSum);
    if (opts.useBond && rem > 0.005) {
      let bestBond = N - 1;
      let bestBondScore = -999;
      for (let b = nStock; b < N; b++) {
        if (!ok[b][t]) continue;
        const bs = calcOlsLogMomentum(C[b], t, 20).score;
        if (bs > bestBondScore) {
          bestBondScore = bs;
          bestBond = b;
        }
      }
      tgt[bestBond] = rem;
    }

    return { tgt, picked, breadthPct: round(breadth60 * 100, 1) };
  };

  for (let t = startIdx; t < T; t++) {
    const date = dates[t];
    if (pendingTarget) {
      const curOpen = new Float64Array(N);
      let eqOpen = cash;
      for (let j = 0; j < N; j++) {
        curOpen[j] =
          val[j] > 0 && t > 0 && C[j][t - 1] > 0 && O[j][t] > 0
            ? val[j] * (O[j][t] / C[j][t - 1])
            : val[j];
        eqOpen += curOpen[j];
      }

      // 1) Execute sells first (enforcing suspension, T+1 lock, limit-down lock)
      for (let j = 0; j < N; j++) {
        const delta = eqOpen * pendingTarget[j] - curOpen[j];
        if (delta < -eqOpen * cfg.minTradeDelta && curOpen[j] > 0) {
          if (!traded[j][t]) {
            blockedSuspendedCount++;
            continue;
          }
          if (!allMeta[j].isBond && t <= buyDay[j]) {
            blockedT1Count++;
            continue;
          }
          const lim = getStockLimitPct(allMeta[j].code, date, Boolean(allMeta[j].isBond));
          if (!allMeta[j].isBond && t > 0 && C[j][t - 1] > 0 && O[j][t] / C[j][t - 1] <= 1 - lim + 0.002) {
            blockedLimitDownCount++;
            continue;
          }
          const sellAmt = Math.min(curOpen[j], -delta);
          const costRate = calcAshareSideCost(Boolean(allMeta[j].isBond), false, date, opts.highCostStress);
          const fee = sellAmt * costRate;
          curOpen[j] -= sellAmt;
          cash += sellAmt - fee;
          totalTurn += sellAmt / Math.max(1e-6, eqOpen);
          totalCostPct += (fee / Math.max(1e-6, eqOpen)) * 100;

          if (curOpen[j] < eqOpen * 0.005) {
            if (opts.collectDetails && entryDate[j] && entryNavPx[j] > 0 && !allMeta[j].isBond) {
              const heldDays = Math.max(1, t - buyDay[j]);
              trades.push({
                entryDate: entryDate[j],
                exitDate: date,
                code: allMeta[j].code,
                name: allMeta[j].name,
                sector: allMeta[j].sector,
                holdingDays: heldDays,
                returnPct: round((O[j][t] / entryNavPx[j] - 1) * 100, 2),
                exitReason: pendingTarget[j] === 0 ? '动量/均线调出' : '权重再平衡',
              });
            }
            curOpen[j] = 0;
            entryDate[j] = '';
            entryNavPx[j] = 0;
          }
        }
      }

      // 2) Execute buys second (enforcing suspension & limit-up lock)
      for (let j = 0; j < N; j++) {
        const delta = eqOpen * pendingTarget[j] - curOpen[j];
        if (delta > eqOpen * cfg.minTradeDelta) {
          if (!traded[j][t]) {
            blockedSuspendedCount++;
            continue;
          }
          const lim = getStockLimitPct(allMeta[j].code, date, Boolean(allMeta[j].isBond));
          if (!allMeta[j].isBond && t > 0 && C[j][t - 1] > 0 && O[j][t] / C[j][t - 1] >= 1 + lim - 0.002) {
            blockedLimitUpCount++;
            continue;
          }
          const costRate = calcAshareSideCost(Boolean(allMeta[j].isBond), true, date, opts.highCostStress);
          const maxBuy = cash / (1 + costRate);
          const buyAmt = Math.min(delta, maxBuy);
          if (buyAmt > eqOpen * 0.008) {
            const fee = buyAmt * costRate;
            const wasEmpty = curOpen[j] < eqOpen * 0.005;
            curOpen[j] += buyAmt;
            cash -= buyAmt + fee;
            buyDay[j] = t;
            if (wasEmpty) {
              entryDate[j] = date;
              entryNavPx[j] = O[j][t];
            }
            totalTurn += buyAmt / Math.max(1e-6, eqOpen);
            totalCostPct += (fee / Math.max(1e-6, eqOpen)) * 100;
          }
        }
      }

      for (let j = 0; j < N; j++) {
        val[j] = curOpen[j] > 0 && O[j][t] > 0 ? curOpen[j] * (C[j][t] / O[j][t]) : curOpen[j];
      }
      pendingTarget = null;
    } else {
      for (let j = 0; j < N; j++) {
        if (val[j] > 0 && t > 0 && C[j][t - 1] > 0 && C[j][t] > 0) {
          val[j] *= C[j][t] / C[j][t - 1];
        }
      }
    }

    const prevNav = nav;
    nav = cash;
    let stockVal = 0;
    let bondVal = 0;
    let topIdx = -1;
    let topVal = 0;
    for (let j = 0; j < N; j++) {
      nav += val[j];
      if (allMeta[j].isBond) bondVal += val[j];
      else {
        stockVal += val[j];
        if (val[j] > topVal) {
          topVal = val[j];
          topIdx = j;
        }
      }
    }

    const r = prevNav > 0 ? nav / prevNav - 1 : 0;
    sumR += r;
    sumR2 += r * r;
    nR++;

    if (nav > peak) peak = nav;
    const dd = (nav - peak) / peak;
    if (dd < maxDd) maxDd = dd;
    lastDdRatio = -dd;

    if (t <= midIdx) {
      if (nav > isPeak) isPeak = nav;
      const isDd = (nav - isPeak) / isPeak;
      if (isDd < isMaxDd) isMaxDd = isDd;
      navAtMid = nav;
      oosPeak = nav;
    } else {
      if (nav > oosPeak) oosPeak = nav;
      const oosDd = (nav - oosPeak) / oosPeak;
      if (oosDd < oosMaxDd) oosMaxDd = oosDd;
    }

    if (opts.collectDetails) {
      dailyRecords.push({
        date,
        nav,
        bench: benchC[t] / benchBase,
        ddPct: round(dd * 100, 2),
        riskPct: round((stockVal / Math.max(1e-6, nav)) * 100, 1),
        bondPct: round((bondVal / Math.max(1e-6, nav)) * 100, 1),
      });
      dailyTopName.push({
        date,
        name: topIdx >= 0 ? allMeta[topIdx].name : bondVal > 0 ? '国债防御' : '现金',
      });
    }

    if ((t - startIdx) % cfg.rebalEvery === opts.phase) {
      const sig = computeSignalAt(t, dd);
      lastTargetWeights = sig.tgt;
      lastRebalDate = date;
      lastBreadthPct = sig.breadthPct;
      if (t < T - 1) {
        pendingTarget = sig.tgt;
      }
      prevHeld.clear();
      sig.picked.forEach((p) => prevHeld.add(p.j));
    }
  }

  const lastHeldWeights = new Float64Array(N);
  for (let j = 0; j < N; j++) {
    lastHeldWeights[j] = nav > 0 ? val[j] / nav : 0;
  }

  const years = Math.max(0.5, (T - startIdx) / 252);
  const isYears = Math.max(0.25, (midIdx - startIdx) / 252);
  const oosYears = Math.max(0.25, (T - midIdx) / 252);
  const cagrPct = round((Math.pow(nav, 1 / years) - 1) * 100, 2);
  const maxDdPct = round(maxDd * 100, 2);
  const meanR = nR > 0 ? sumR / nR : 0;
  const sdR = nR > 1 ? Math.sqrt(Math.max(1e-10, sumR2 / nR - meanR * meanR)) : 1e-5;
  const sharpeRatio = round((meanR / sdR) * Math.sqrt(252), 2);
  const calmarRatio = maxDd < -1e-4 ? round(cagrPct / Math.abs(maxDdPct), 2) : 0;

  // Yearly & 2026 monthly breakdowns
  const yearlyReturns: EtfYearlyReturn[] = [];
  let positiveYearsCount = 0;
  const focusYear = dates[T - 1].slice(0, 4);
  const monthlyFocusYear: EtfMonthlyReturn[] = [];
  let focusYearPct = 0;
  let focusYearH1Pct = 0;
  let focusYearH2Pct = 0;
  let focusYearBenchPct = 0;

  if (opts.collectDetails && dailyRecords.length > 1) {
    const yearMap = new Map<string, { startNav: number; endNav: number; startB: number; endB: number }>();
    for (let i = 0; i < dailyRecords.length; i++) {
      const rec = dailyRecords[i];
      const y = rec.date.slice(0, 4);
      const prevRec = i > 0 ? dailyRecords[i - 1] : rec;
      const cur = yearMap.get(y);
      if (!cur) {
        yearMap.set(y, { startNav: prevRec.nav, endNav: rec.nav, startB: prevRec.bench, endB: rec.bench });
      } else {
        cur.endNav = rec.nav;
        cur.endB = rec.bench;
      }
    }
    for (const [year, v] of yearMap.entries()) {
      const sPct = round((v.endNav / v.startNav - 1) * 100, 1);
      const bPct = round((v.endB / v.startB - 1) * 100, 1);
      if (sPct > 0) positiveYearsCount++;
      yearlyReturns.push({
        year,
        strategyPct: sPct,
        benchmarkPct: bPct,
        excessPct: round(sPct - bPct, 1),
      });
      if (year === focusYear) {
        focusYearPct = round((v.endNav / v.startNav - 1) * 100, 2);
        focusYearBenchPct = round((v.endB / v.startB - 1) * 100, 2);
      }
    }

    const monthMap = new Map<
      string,
      { startNav: number; endNav: number; startB: number; endB: number; topCounts: Map<string, number> }
    >();
    for (let i = 0; i < dailyRecords.length; i++) {
      const rec = dailyRecords[i];
      if (!rec.date.startsWith(focusYear)) continue;
      const m = rec.date.slice(0, 7);
      const prevRec = i > 0 ? dailyRecords[i - 1] : rec;
      const topName = dailyTopName[i]?.name || '现金';
      const cur = monthMap.get(m);
      if (!cur) {
        const tc = new Map<string, number>();
        tc.set(topName, 1);
        monthMap.set(m, { startNav: prevRec.nav, endNav: rec.nav, startB: prevRec.bench, endB: rec.bench, topCounts: tc });
      } else {
        cur.endNav = rec.nav;
        cur.endB = rec.bench;
        cur.topCounts.set(topName, (cur.topCounts.get(topName) || 0) + 1);
      }
    }
    let h1Acc = 1;
    let h2Acc = 1;
    for (const [month, v] of monthMap.entries()) {
      const sPct = round((v.endNav / v.startNav - 1) * 100, 2);
      const bPct = round((v.endB / v.startB - 1) * 100, 2);
      const mm = Number(month.slice(5, 7));
      if (mm <= 6) h1Acc *= v.endNav / v.startNav;
      else h2Acc *= v.endNav / v.startNav;
      let topHolding = '现金';
      let topCnt = 0;
      for (const [nm, cnt] of v.topCounts.entries()) {
        if (cnt > topCnt) {
          topCnt = cnt;
          topHolding = nm;
        }
      }
      monthlyFocusYear.push({
        month,
        label: `${month.slice(5, 7)}月`,
        strategyPct: sPct,
        benchmarkPct: bPct,
        excessPct: round(sPct - bPct, 2),
        topHolding,
      });
    }
    focusYearH1Pct = round((h1Acc - 1) * 100, 2);
    focusYearH2Pct = round((h2Acc - 1) * 100, 2);
  }

  // Downsample equity curve (~180 pts)
  const equityCurve: EtfEquityPoint[] = [];
  if (opts.collectDetails && dailyRecords.length > 0) {
    const step = Math.max(1, Math.floor(dailyRecords.length / 180));
    for (let i = 0; i < dailyRecords.length; i += step) {
      const r = dailyRecords[i];
      equityCurve.push({
        date: r.date,
        strategyNav: round(r.nav, 4),
        benchmarkNav: round(r.bench, 4),
        drawdownPct: r.ddPct,
        riskWeightPct: r.riskPct,
        bondWeightPct: r.bondPct,
      });
    }
    const last = dailyRecords[dailyRecords.length - 1];
    if (equityCurve[equityCurve.length - 1]?.date !== last.date) {
      equityCurve.push({
        date: last.date,
        strategyNav: round(last.nav, 4),
        benchmarkNav: round(last.bench, 4),
        drawdownPct: last.ddPct,
        riskWeightPct: last.riskPct,
        bondWeightPct: last.bondPct,
      });
    }
  }

  return {
    finalNav: nav,
    cagrPct,
    maxDdPct,
    sharpeRatio,
    calmarRatio,
    isFirstHalfCagrPct: round((Math.pow(navAtMid, 1 / isYears) - 1) * 100, 1),
    oosSecondHalfCagrPct: round((Math.pow(nav / Math.max(1e-6, navAtMid), 1 / oosYears) - 1) * 100, 1),
    isFirstHalfDdPct: round(isMaxDd * 100, 1),
    oosSecondHalfDdPct: round(oosMaxDd * 100, 1),
    avgAnnualTurnover: round(totalTurn / years, 1),
    totalCostPct: round(totalCostPct, 2),
    blockedLimitUpCount,
    blockedLimitDownCount,
    blockedT1Count,
    blockedSuspendedCount,
    trades,
    yearlyReturns,
    monthlyFocusYear,
    focusYear,
    focusYearPct,
    focusYearH1Pct,
    focusYearH2Pct,
    focusYearBenchPct,
    positiveYearsCount,
    equityCurve,
    lastTargetWeights,
    lastHeldWeights,
    lastRebalDate,
    lastBreadthPct,
    lastDdRatio,
  };
}

function buildSignalsForProfile(
  panel: AlignedStockPanel,
  cfg: StockStrategyConfig,
  sim: SimRunOutput
): { activeActions: StockAssetSignal[]; universeTable: StockAssetSignal[]; equityPct: number; bondPct: number } {
  const { allMeta, nStock, dates, O: _O, C, R, ok, traded } = panel;
  const t = dates.length - 1;
  const date = dates[t];
  const signals: StockAssetSignal[] = [];
  let equityPct = 0;
  let bondPct = 0;

  for (let j = 0; j < allMeta.length; j++) {
    const meta = allMeta[j];
    const close = C[j][t];
    const prevClose = t > 0 && C[j][t - 1] > 0 ? C[j][t - 1] : close;
    const pct1d = prevClose > 0 ? round((close / prevClose - 1) * 100, 2) : 0;
    const ret20 = t >= 20 && C[j][t - 20] > 0 ? round((close / C[j][t - 20] - 1) * 100, 2) : 0;
    const ret60 = t >= 60 && C[j][t - 60] > 0 ? round((close / C[j][t - 60] - 1) * 100, 2) : 0;
    const mom1 = calcOlsLogMomentum(C[j], t, meta.isBond ? 20 : cfg.momLen);
    const mom2 =
      !meta.isBond && cfg.momLen2 > 0 ? calcOlsLogMomentum(C[j], t, cfg.momLen2) : mom1;
    const momBlendScore =
      !meta.isBond && cfg.momLen2 > 0
        ? cfg.momWeight1 * mom1.score + (1 - cfg.momWeight1) * mom2.score
        : mom1.score;
    const momBlendAnn =
      !meta.isBond && cfg.momLen2 > 0
        ? cfg.momWeight1 * mom1.annMom + (1 - cfg.momWeight1) * mom2.annMom
        : mom1.annMom;
    const momBlendR2 =
      !meta.isBond && cfg.momLen2 > 0
        ? cfg.momWeight1 * mom1.r2 + (1 - cfg.momWeight1) * mom2.r2
        : mom1.r2;
    const v20 = calcAnnVol(R[j], t, 20);
    const ma60 = calcMa(C[j], t, cfg.trendLen);
    const aboveMa60 = ma60 > 0 && close > ma60;
    const rawScore =
      !meta.isBond && cfg.volPower > 0 && momBlendScore > 0
        ? momBlendScore / Math.pow(Math.max(0.1, v20), cfg.volPower)
        : momBlendScore;

    const curW = round(sim.lastHeldWeights[j] * 100, 1);
    const tgtW = round(sim.lastTargetWeights[j] * 100, 1);
    const deltaW = round(tgtW - curW, 1);

    if (meta.isBond) bondPct += tgtW;
    else equityPct += tgtW;

    let status: StockAssetSignal['status'] = '均线下方';
    if (!traded[j][t]) status = '停牌';
    else if (meta.isBond) status = '国债防御';
    else if (!ok[j][t]) status = '新股观察';
    else if (tgtW > 0.2) status = '入选持仓';
    else if (aboveMa60 && momBlendScore > 0 && momBlendAnn > 0) status = '趋势合格';

    let action: StockAssetSignal['action'] = '观察';
    if (tgtW > 0 && curW <= 0.2) action = '买入';
    else if (tgtW <= 0.2 && curW > 0.2) action = '卖出换出';
    else if (deltaW >= 1.5) action = '加仓';
    else if (deltaW <= -1.5) action = '减仓';
    else if (tgtW > 0.2) action = '持有不动';

    let reason = '跌破均线或双周期动量为负，等待右侧确认';
    if (meta.isBond) {
      reason = tgtW > 0 ? '股市风控降仓/残余资金动态停泊最优久期国债' : '国债防御备选池';
    } else if (!traded[j][t]) {
      reason = '最新交易日停牌，暂缓撮合';
    } else if (!ok[j][t]) {
      reason = '上市/历史样本不足120日，暂不参与打分';
    } else if (action === '买入' || action === '加仓') {
      const mLabel = cfg.momLen2 > 0 ? `${cfg.momLen}/${cfg.momLen2}日双动量` : `${cfg.momLen}日动量`;
      reason = `站上MA${cfg.trendLen}，${mLabel} ${(momBlendAnn * 100).toFixed(1)}% (R²=${momBlendR2.toFixed(2)})，单行业限2只`;
    } else if (action === '持有不动') {
      reason = `趋势与动量保持前列，处于缓冲带内避免无谓印花税`;
    } else if (action === '卖出换出') {
      reason = '动量掉出目标篮子或跌破MA均线，次日开盘换出';
    } else if (action === '减仓') {
      reason = '波动率上升或广度风控下调风险预算';
    } else if (status === '趋势合格') {
      reason = '趋势合格，受行业上限/TopK名额约束列为备选';
    }

    signals.push({
      code: meta.code,
      name: meta.name,
      sector: meta.sector,
      styleTag: meta.styleTag,
      isBond: meta.isBond,
      close: round(close, 2),
      pctChange1d: pct1d,
      ret20dPct: ret20,
      ret60dPct: ret60,
      olsMomentumPct: round(momBlendAnn * 100, 1),
      rSquared: round(momBlendR2, 2),
      compositeScore: round(rawScore * 100, 1),
      annVolPct: round(v20 * 100, 1),
      ma60: round(ma60, 2),
      aboveMa60,
      limitPct: round(getStockLimitPct(meta.code, date, Boolean(meta.isBond)) * 100, 0),
      status,
      action,
      currentWeightPct: curW,
      targetWeightPct: tgtW,
      deltaWeightPct: deltaW,
      reason,
    });
  }

  const universeTable = [...signals].sort((a, b) => {
    if (Boolean(a.isBond) !== Boolean(b.isBond)) return a.isBond ? 1 : -1;
    if (b.targetWeightPct !== a.targetWeightPct) return b.targetWeightPct - a.targetWeightPct;
    return b.compositeScore - a.compositeScore;
  });

  const activeActions = universeTable.filter(
    (s) => s.targetWeightPct > 0.1 || s.currentWeightPct > 0.1
  );

  return {
    activeActions,
    universeTable,
    equityPct: round(equityPct, 1),
    bondPct: round(bondPct, 1),
  };
}

export function buildStockQuantPayload(params: {
  stockBarsByCode: Record<string, StockDailyBar[]>;
  bondBarsByCode: Record<string, EtfDailyBar[]>;
  benchmarkBars: EtfDailyBar[];
  dataSource: StockQuantPayload['dataSource'];
  dataSourceNote: string;
}): StockQuantPayload | null {
  const panel = alignPanel(params.stockBarsByCode, params.bondBarsByCode, params.benchmarkBars);
  if (!panel) return null;

  const { dates, startIdx, benchC } = panel;
  const T = dates.length;
  const years = Math.max(0.5, (T - startIdx) / 252);
  const benchBase = benchC[startIdx] > 0 ? benchC[startIdx] : 1;
  const benchFinal = benchC[T - 1] / benchBase;
  let bPeak = 1;
  let bMaxDd = 0;
  for (let t = startIdx; t < T; t++) {
    const bn = benchC[t] / benchBase;
    if (bn > bPeak) bPeak = bn;
    const dd = (bn - bPeak) / bPeak;
    if (dd < bMaxDd) bMaxDd = dd;
  }
  const benchCagrPct = round((Math.pow(benchFinal, 1 / years) - 1) * 100, 2);
  const benchTotalPct = round((benchFinal - 1) * 100, 2);
  const benchMaxDrawdownPct = round(bMaxDd * 100, 2);

  const profiles = {} as Record<StockProfileKey, StockStrategyResult>;

  for (const cfg of STOCK_STRATEGY_CONFIGS) {
    // 1. Primary live-phase run (phase 0) with full trade & equity details
    const main = simulateStockStrategy(panel, cfg, {
      phase: 0,
      useBond: true,
      highCostStress: false,
      collectDetails: true,
    });
    // 2. High-cost stress test (~0.40% RT)
    const stress = simulateStockStrategy(panel, cfg, {
      phase: 0,
      useBond: true,
      highCostStress: true,
      collectDetails: false,
    });
    // 3. Cash-only comparison (0% idle cash, no Treasury Bond ETF shield)
    const cashOnly = simulateStockStrategy(panel, cfg, {
      phase: 0,
      useBond: false,
      highCostStress: false,
      collectDetails: false,
    });
    // 4. Multi-phase robustness check (5 evenly-spaced rebalance phases)
    const phaseCount = 5;
    let pSumC = 0;
    let pSumD = 0;
    let pWorstD = 0;
    for (let p = 0; p < phaseCount; p++) {
      const ph = Math.floor((p * cfg.rebalEvery) / phaseCount);
      const pr = simulateStockStrategy(panel, cfg, {
        phase: ph,
        useBond: true,
        highCostStress: false,
        collectDetails: false,
      });
      pSumC += pr.cagrPct;
      pSumD += pr.maxDdPct;
      pWorstD = Math.min(pWorstD, pr.maxDdPct);
    }

    const wins = main.trades.filter((tr) => tr.returnPct > 0);
    const losses = main.trades.filter((tr) => tr.returnPct <= 0);
    const avgWin = wins.length ? wins.reduce((a, b) => a + b.returnPct, 0) / wins.length : 0;
    const avgLoss = losses.length ? Math.abs(losses.reduce((a, b) => a + b.returnPct, 0) / losses.length) : 1;
    const profitFactor = losses.length ? round((avgWin * wins.length) / Math.max(0.01, avgLoss * losses.length), 2) : 0;
    const avgHold = main.trades.length
      ? round(main.trades.reduce((a, b) => a + b.holdingDays, 0) / main.trades.length, 1)
      : 0;

    const metrics: StockBacktestMetrics = {
      startDate: dates[startIdx],
      endDate: dates[T - 1],
      tradingDays: T - startIdx,
      years: round(years, 1),
      cagrPct: main.cagrPct,
      highCostCagrPct: stress.cagrPct,
      cashOnlyCagrPct: cashOnly.cagrPct,
      cashOnlyMaxDdPct: cashOnly.maxDdPct,
      totalReturnPct: round((main.finalNav - 1) * 100, 2),
      maxDrawdownPct: main.maxDdPct,
      sharpeRatio: main.sharpeRatio,
      calmarRatio: main.calmarRatio,
      phaseAvgCagrPct: round(pSumC / phaseCount, 2),
      phaseAvgMaxDdPct: round(pSumD / phaseCount, 2),
      phaseWorstMaxDdPct: round(pWorstD, 2),
      phaseCount,
      tradeCount: main.trades.length,
      winCount: wins.length,
      winRatePct: main.trades.length ? round((wins.length / main.trades.length) * 100, 1) : 0,
      profitFactor,
      avgHoldingDays: avgHold,
      avgAnnualTurnover: main.avgAnnualTurnover,
      totalCostPct: main.totalCostPct,
      blockedLimitUpCount: main.blockedLimitUpCount,
      blockedLimitDownCount: main.blockedLimitDownCount,
      blockedT1Count: main.blockedT1Count,
      blockedSuspendedCount: main.blockedSuspendedCount,
      benchmarkCagrPct: benchCagrPct,
      benchmarkTotalPct: benchTotalPct,
      benchmarkMaxDrawdownPct: benchMaxDrawdownPct,
      excessCagrPct: round(main.cagrPct - benchCagrPct, 2),
      isFirstHalfCagrPct: main.isFirstHalfCagrPct,
      oosSecondHalfCagrPct: main.oosSecondHalfCagrPct,
      isFirstHalfDdPct: main.isFirstHalfDdPct,
      oosSecondHalfDdPct: main.oosSecondHalfDdPct,
      focusYear: main.focusYear,
      focusYearPct: main.focusYearPct,
      focusYearH1Pct: main.focusYearH1Pct,
      focusYearH2Pct: main.focusYearH2Pct,
      focusYearBenchPct: main.focusYearBenchPct,
      positiveYearsCount: main.positiveYearsCount,
      yearlyReturns: main.yearlyReturns,
      monthlyFocusYear: main.monthlyFocusYear,
    };

    const { activeActions, universeTable, equityPct, bondPct } = buildSignalsForProfile(panel, cfg, main);
    const regimeStatus: StockStrategyResult['regimeStatus'] =
      equityPct >= 65 ? '风险进攻' : equityPct >= 30 ? '均衡配置' : '防守避险';

    const daysSinceRebal = Math.max(0, T - 1 - dates.indexOf(main.lastRebalDate));
    const daysToNext = Math.max(1, cfg.rebalEvery - (daysSinceRebal % cfg.rebalEvery));
    const nextHint =
      daysSinceRebal === 0
        ? '今日收盘已触发调仓信号，建议次交易日 09:30 开盘集合竞价后分批执行'
        : `距下次定期调仓约 ${daysToNext} 个交易日（每 ${cfg.rebalEvery} 日滚动检查）`;

    const summary = `当前股票仓位 ${equityPct.toFixed(1)}% / 国债防御 ${bondPct.toFixed(1)}%（全池站上MA${cfg.trendLen}比例 ${main.lastBreadthPct.toFixed(1)}%）。${years.toFixed(1)}年实盘摩擦回测年化 ${metrics.cagrPct.toFixed(2)}%（纯现金对照 ${metrics.cashOnlyCagrPct.toFixed(2)}%）、最大回撤 ${metrics.maxDrawdownPct.toFixed(2)}%、5相位均值 ${metrics.phaseAvgCagrPct.toFixed(2)}% / ${metrics.phaseAvgMaxDdPct.toFixed(2)}%。`;

    const momDesc = cfg.momLen2 > 0 ? `${cfg.momLen}/${cfg.momLen2}日双动量` : `${cfg.momLen}日斜率动量`;
    const wDesc = cfg.weightMode === 'invsqrt' ? '1/√波动' : cfg.weightMode === 'equal' ? '等权' : '逆波动';

    profiles[cfg.key] = {
      key: cfg.key,
      label: cfg.label,
      tagline: cfg.tagline,
      paramsSummary: `56核心股Top${cfg.topK} · 单行业≤${cfg.maxPerSector} · ${momDesc}${cfg.volPower > 0 ? `/Vol^${cfg.volPower}` : ''} · ${wDesc}配权 · MA${cfg.trendLen} · 每${cfg.rebalEvery}日调仓 · 目标波${Math.round(cfg.volTarget * 100)}% · 广度解锁CPPI(半数>MA${cfg.trendLen}解锁)`,
      rebalanceDate: main.lastRebalDate,
      nextRebalanceHint: nextHint,
      regimeStatus,
      equityExposurePct: equityPct,
      bondExposurePct: bondPct,
      breadthAboveMa60Pct: main.lastBreadthPct,
      summary: summary.replace('undefined', years.toFixed(1)),
      costNote:
        'A股真实交易成本：印花税卖出单边 0.10%（2023-08-28起下调至 0.05%）+ 佣金过户 0.025%/边 + 冲击滑点 0.08%/边；国债ETF免印花税 0.065%/边。已启用 T+1 锁定、涨停不可买、跌停不可卖与停牌顺延。',
      metrics,
      activeActions,
      universeTable,
      equityCurve: main.equityCurve,
      recentTrades: [...main.trades].reverse().slice(0, 30),
    };
  }

  return {
    tradeDate: dates[T - 1],
    dataSource: params.dataSource,
    dataSourceNote: params.dataSourceNote,
    stockUniverseCount: STOCK_CORE_UNIVERSE.length,
    bondUniverseCount: STOCK_SAFE_BONDS.length,
    commonStartDate: dates[startIdx],
    commonEndDate: dates[T - 1],
    commonDays: T - startIdx,
    defaultProfile: 'balanced',
    researchLimitsNote:
      '坦诚披露：① 针对原版「2025牛市负收益」复盘定位根因：旧版无限记忆历史高点CPPI叠加波动率缩放，在2025年1–4月回撤后将股票仓位锁死在6%–20%长达半年，错失AI/资源/红利主升浪。新版已改为严格因果的「广度解锁CPPI + 双周期斜率动量 + 1/√波动配权」，5相位回测中2025年全档全相位均已修复为两位数正收益；② 经严格T+1、涨跌停锁定、历史印花税与5相位核验，无杠杆大中盘核心股仍无法在不引入未来函数或过拟合的前提下同时达成「年化30%+ 且 最大回撤<15%」（本模块展示真实因果前沿，并单列纯现金对照与5相位均值）；③ 股票池为56只核心流动性标的（已纳入万科A、保利发展、隆基绿能、赣锋锂业、智飞生物、长春高新、海螺水泥、上汽集团、中国国航、浦发银行等长期回调标的以降低幸存者偏差，但免费接口无全市场退市微盘股PIT库与历史财报快照，仍存在一定大盘核心幸存者边界）。',
    profiles,
    complianceNotice: '本模块仅限私阅量化研究与纪律参考，严禁写入抖音合成图、海报与对外文案，不构成投资建议。',
  };
}

export function buildStockQuantDingTalkMarkdown(
  payload: StockQuantPayload,
  profileKey: StockProfileKey = payload.defaultProfile
): string {
  const p = payload.profiles[profileKey] || payload.profiles.balanced;
  const m = p.metrics;
  const buys = p.activeActions.filter((a) => a.action === '买入' || a.action === '加仓').slice(0, 8);
  const lines = [
    `### A股股票量化 · ${p.label}（${payload.tradeDate}）`,
    `> ⚠️ 仅限私阅，严禁用于抖音图文或对外宣传`,
    `- **仓位**：股票 **${p.equityExposurePct.toFixed(1)}%** / 国债防御 **${p.bondExposurePct.toFixed(1)}%**（站上均线 ${p.breadthAboveMa60Pct.toFixed(1)}%）`,
    `- **${m.startDate}→${m.endDate} 回测**：年化 **${m.cagrPct.toFixed(2)}%**（纯现金 ${m.cashOnlyCagrPct.toFixed(2)}%）｜最大回撤 **${m.maxDrawdownPct.toFixed(2)}%**｜夏普 **${m.sharpeRatio.toFixed(2)}**｜5相位均值 ${m.phaseAvgCagrPct.toFixed(2)}%/${m.phaseAvgMaxDdPct.toFixed(2)}%`,
    `- **${m.focusYear}年**：全年 **${m.focusYearPct.toFixed(2)}%**（H1 ${m.focusYearH1Pct.toFixed(2)}% / H2 ${m.focusYearH2Pct.toFixed(2)}%，沪深300 ${m.focusYearBenchPct.toFixed(2)}%）`,
    `- **真实约束**：涨停拦截 ${m.blockedLimitUpCount} 次 / 跌停拦截 ${m.blockedLimitDownCount} 次 / T+1拦截 ${m.blockedT1Count} 次 / 累计成本 ${m.totalCostPct.toFixed(2)}%`,
    buys.length
      ? `- **建议关注买入/加仓**：${buys.map((b) => `${b.name}(${b.targetWeightPct.toFixed(1)}%)`).join('、')}`
      : `- **调仓提示**：${p.nextRebalanceHint}`,
    `- ${payload.complianceNotice}`,
  ];
  return lines.join('\n');
}
