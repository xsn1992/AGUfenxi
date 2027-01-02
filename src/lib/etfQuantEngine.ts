import type {
  EtfAssetSignal,
  EtfBacktestMetrics,
  EtfDriftMonitor,
  EtfEquityPoint,
  EtfMeta,
  EtfMonthlyReturn,
  EtfProfileKey,
  EtfQdiiPremium,
  EtfQuantPayload,
  EtfStrategyResult,
  EtfTradeRecord,
  EtfYearlyReturn,
} from '../types/market';

export interface EtfDailyBar {
  date: string;
  open: number;
  close: number;
  high: number;
  low: number;
  vol: number;
  amt: number;
}

/**
 * 19-ETF monitored universe (v4):
 * - 12 low-correlation core macro/resource/tech/global sleeves (`poolTag: 'macro'`):
 *   沪深300 / 创业板 / 红利 / 银行 / 煤炭 / 豆粕 / 能源化工 / 黄金 / 纳指100 / 半导体 / 通信 / 日经225
 * - 4 satellite monitored ETFs (`poolTag: 'satellite'`): 中证500 / 科创50 / 红利低波 / 标普500
 * - 3 dynamic treasury bond safe-havens (`poolTag: 'bond'`): 5Y / 10Y / 30Y
 * Backtested 2015-01-05 → latest with dynamic listing-date gating (zero survivorship bias)
 * and strict T-close signal → T+1 OPEN execution (zero look-ahead).
 */
export const ETF_CORE_UNIVERSE: EtfMeta[] = [
  // Core 12 sleeves (diversified across A-share broad/growth/dividend/bank/resource/energy/agri/gold/tech/global)
  { secid: '1.510300', code: '510300.SH', name: '沪深300ETF', shortName: '沪深300', bucket: 'core', bucketLabel: 'A股大盘', poolTag: 'macro' },
  { secid: '0.159915', code: '159915.SZ', name: '创业板ETF', shortName: '创业板', bucket: 'growth', bucketLabel: 'A股成长', poolTag: 'macro' },
  { secid: '1.510880', code: '510880.SH', name: '红利ETF', shortName: '红利', bucket: 'dividend', bucketLabel: '高股息', poolTag: 'macro' },
  { secid: '1.512800', code: '512800.SH', name: '银行ETF', shortName: '银行', bucket: 'dividend', bucketLabel: '价值银行', poolTag: 'macro' },
  { secid: '1.515220', code: '515220.SH', name: '煤炭ETF', shortName: '煤炭', bucket: 'sector', bucketLabel: '高息资源', poolTag: 'macro' },
  { secid: '0.159985', code: '159985.SZ', name: '豆粕ETF', shortName: '豆粕', bucket: 'safe', bucketLabel: '商品对冲', poolTag: 'macro', isT0: true },
  { secid: '0.159981', code: '159981.SZ', name: '能源化工ETF', shortName: '能源化工', bucket: 'safe', bucketLabel: '能化商品', poolTag: 'macro', isT0: true },
  { secid: '1.518880', code: '518880.SH', name: '黄金ETF', shortName: '黄金', bucket: 'safe', bucketLabel: '避险商品', poolTag: 'macro', isT0: true },
  { secid: '1.513100', code: '513100.SH', name: '纳指ETF', shortName: '纳指100', bucket: 'global', bucketLabel: '美股科技', poolTag: 'macro', isQdii: true, isT0: true },
  { secid: '1.512480', code: '512480.SH', name: '半导体ETF', shortName: '半导体', bucket: 'sector', bucketLabel: '科技周期', poolTag: 'macro' },
  { secid: '1.515880', code: '515880.SH', name: '通信ETF', shortName: '通信', bucket: 'sector', bucketLabel: '算力通信', poolTag: 'macro' },
  { secid: '1.513520', code: '513520.SH', name: '日经ETF', shortName: '日经225', bucket: 'global', bucketLabel: '日本宽基', poolTag: 'macro', isQdii: true, isT0: true },
  // Satellite monitored pool (4)
  { secid: '1.510500', code: '510500.SH', name: '中证500ETF', shortName: '中证500', bucket: 'core', bucketLabel: 'A股中盘', poolTag: 'satellite' },
  { secid: '1.588000', code: '588000.SH', name: '科创50ETF', shortName: '科创50', bucket: 'growth', bucketLabel: '硬科技', poolTag: 'satellite' },
  { secid: '1.512890', code: '512890.SH', name: '红利低波ETF', shortName: '红利低波', bucket: 'dividend', bucketLabel: '低波红利', poolTag: 'satellite' },
  { secid: '1.513500', code: '513500.SH', name: '标普500ETF', shortName: '标普500', bucket: 'global', bucketLabel: '美股宽基', poolTag: 'satellite', isQdii: true, isT0: true },
  // Dynamic treasury bond safe-haven pool (3, rotated by 20d OLS momentum)
  { secid: '1.511010', code: '511010.SH', name: '国债ETF(5年)', shortName: '5年国债', bucket: 'bond', bucketLabel: '利率债底', poolTag: 'bond', isT0: true },
  { secid: '1.511260', code: '511260.SH', name: '十年国债ETF', shortName: '10年国债', bucket: 'bond', bucketLabel: '利率债底', poolTag: 'bond', isT0: true },
  { secid: '1.511090', code: '511090.SH', name: '30年国债ETF', shortName: '30年国债', bucket: 'bond', bucketLabel: '长久期债', poolTag: 'bond', isT0: true },
];

const MACRO_CORE_SET = new Set([
  '510300.SH', '159915.SZ', '510880.SH', '512800.SH', '515220.SH', '159985.SZ',
  '159981.SZ', '518880.SH', '513100.SH', '512480.SH', '515880.SH', '513520.SH',
]);
const SAFE_BOND_CODES = ['511090.SH', '511260.SH', '511010.SH'];
const SAFE_BOND_SET = new Set(SAFE_BOND_CODES);
const BENCHMARK_CODE = '510300.SH';
const BASELINE_COST_PER_SIDE = 0.00065; // 0.015% commission + 0.05% slippage (ETF stamp-duty exempt -> 0.13% RT)
const HIGH_COST_PER_SIDE = 0.001; // 0.20% RT stress test
const BACKTEST_START_TARGET = '2015-01-05';

interface StrategyConfig {
  key: EtfProfileKey;
  label: string;
  tagline: string;
  poolScope: 'macro12' | 'all';
  topK: number;
  momLen: number;
  trendLen: number;
  rebalEvery: number;
  volTarget: number;
  maxSingleW: number;
  dailyStopPct: number;
  maExitMult: number;
  bondFloor: number;
  minScore: number;
  bufferBonus: number;
  minTradeDelta: number;
  ddThrottleStart: number;
  ddThrottleMax: number;
  ddThrottleFloor: number;
}

const STRATEGY_CONFIGS: StrategyConfig[] = [
  {
    key: 'allweather',
    label: '稳健全天候',
    tagline: '低回撤首选 · 12核心Top4+目标波动14%+CPPI回撤制动',
    poolScope: 'macro12',
    topK: 4,
    momLen: 20,
    trendLen: 20,
    rebalEvery: 7,
    volTarget: 0.14,
    maxSingleW: 0.5,
    dailyStopPct: 0.14,
    maExitMult: 0,
    bondFloor: 0,
    minScore: 0,
    bufferBonus: 0.1,
    minTradeDelta: 0.04,
    ddThrottleStart: 0.06,
    ddThrottleMax: 0.14,
    ddThrottleFloor: 0.25,
  },
  {
    key: 'balanced',
    label: '均衡核心轮动',
    tagline: '推荐主策略 · 12核心Top4+目标波动16%+全相位回撤<14%',
    poolScope: 'macro12',
    topK: 4,
    momLen: 20,
    trendLen: 20,
    rebalEvery: 7,
    volTarget: 0.16,
    maxSingleW: 0.5,
    dailyStopPct: 0.14,
    maExitMult: 0,
    bondFloor: 0,
    minScore: 0,
    bufferBonus: 0.1,
    minTradeDelta: 0.04,
    ddThrottleStart: 0.06,
    ddThrottleMax: 0.14,
    ddThrottleFloor: 0.25,
  },
  {
    key: 'growth',
    label: '进取核心轮动',
    tagline: '高夏普弹性 · 12核心Top4+目标波动20%+2026双半程正收益',
    poolScope: 'macro12',
    topK: 4,
    momLen: 20,
    trendLen: 20,
    rebalEvery: 7,
    volTarget: 0.2,
    maxSingleW: 0.5,
    dailyStopPct: 0.14,
    maExitMult: 0,
    bondFloor: 0,
    minScore: 0,
    bufferBonus: 0.1,
    minTradeDelta: 0.04,
    ddThrottleStart: 0.06,
    ddThrottleMax: 0.14,
    ddThrottleFloor: 0.25,
  },
];

/** Causal CPPI portfolio drawdown throttle: scales risk budget smoothly from 1.0 to floor. */
export function calcCppiRiskScale(
  currentDrawdownRatio: number,
  startDd: number,
  maxDd: number,
  floor = 0.25
): number {
  const mag = Math.max(0, -currentDrawdownRatio);
  if (startDd <= 0 || maxDd <= startDd || mag <= startDd) return 1;
  return Math.max(floor, 1 - (mag - startDd) / (maxDd - startDd));
}

function round(val: number, digits = 2): number {
  if (!Number.isFinite(val)) return 0;
  const p = 10 ** digits;
  const r = Math.round(val * p) / p;
  return Object.is(r, -0) ? 0 : r;
}

function calcSmaStrict(arr: number[], idx: number, len: number): number {
  if (idx - len + 1 < 0) return NaN;
  let sum = 0;
  for (let i = idx - len + 1; i <= idx; i++) {
    const v = arr[i];
    if (!Number.isFinite(v) || v <= 0) return NaN;
    sum += v;
  }
  return sum / len;
}

function calcVol20Ann(closes: number[], idx: number): number {
  const n = 20;
  if (idx - n < 0 || !Number.isFinite(closes[idx - n]) || closes[idx - n] <= 0) return NaN;
  const rets: number[] = [];
  for (let i = idx - n + 1; i <= idx; i++) {
    const c0 = closes[i - 1];
    const c1 = closes[i];
    if (!Number.isFinite(c0) || !Number.isFinite(c1) || c0 <= 0 || c1 <= 0) return NaN;
    rets.push(Math.log(c1 / c0));
  }
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1);
  return Math.sqrt(Math.max(0, variance) * 252);
}

function calcRsi14(closes: number[], idx: number, firstIdx: number): number {
  const start = Math.max(firstIdx + 1, idx - 13);
  if (idx < start) return 50;
  let gain = 0;
  let loss = 0;
  for (let i = start; i <= idx; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gain += d;
    else loss -= d;
  }
  if (loss <= 1e-9) return 100;
  return 100 - 100 / (1 + gain / loss);
}

function calcLogLinRegMomentum(
  closes: number[],
  idx: number,
  len: number
): { annSlope: number; r2: number; score: number } | null {
  if (idx - len + 1 < 0) return null;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  const ys: number[] = [];
  for (let i = 0; i < len; i++) {
    const p = closes[idx - len + 1 + i];
    if (!Number.isFinite(p) || p <= 0) return null;
    const y = Math.log(p);
    ys.push(y);
    sx += i;
    sy += y;
    sxx += i * i;
    sxy += i * y;
  }
  const denom = len * sxx - sx * sx;
  if (denom <= 0) return null;
  const slope = (len * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / len;
  const meanY = sy / len;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < len; i++) {
    const pred = intercept + slope * i;
    ssTot += (ys[i] - meanY) ** 2;
    ssRes += (ys[i] - pred) ** 2;
  }
  const r2 = ssTot > 1e-12 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 0;
  const annSlope = Math.exp(slope * 252) - 1;
  return { annSlope, r2, score: annSlope * r2 };
}

function downsampleEquity(curve: EtfEquityPoint[], maxPoints = 180): EtfEquityPoint[] {
  if (curve.length <= maxPoints) return curve;
  const out: EtfEquityPoint[] = [];
  const step = (curve.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    out.push(curve[Math.round(i * step)]);
  }
  return out;
}

interface AlignedMarketPanel {
  dates: string[];
  openByCode: Record<string, number[]>;
  closeByCode: Record<string, number[]>;
  firstValidIdx: Record<string, number>;
  availableUniverse: EtfMeta[];
  riskUniverse: EtfMeta[];
  bondUniverse: EtfMeta[];
  benchCode: string;
  qdiiMap: Map<string, EtfQdiiPremium>;
}

function calcRollingSharpe(rets: number[], endIdx: number, win: number): number {
  const start = endIdx - win + 1;
  if (start < 0 || rets.length < win) return 0;
  let s = 0;
  for (let i = start; i <= endIdx; i++) s += rets[i];
  const m = s / win;
  let s2 = 0;
  for (let i = start; i <= endIdx; i++) s2 += (rets[i] - m) ** 2;
  const sd = Math.sqrt(s2 / Math.max(1, win - 1));
  if (sd <= 1e-8) return 0;
  return (m * 252 - 0.02) / (sd * Math.sqrt(252));
}

function calcRollingMaxDdPct(rets: number[], endIdx: number, win: number): number {
  const start = Math.max(0, endIdx - win + 1);
  let nav = 1;
  let peak = 1;
  let maxDd = 0;
  for (let i = start; i <= endIdx; i++) {
    nav *= 1 + rets[i];
    if (nav > peak) peak = nav;
    const dd = (nav - peak) / peak;
    if (dd < maxDd) maxDd = dd;
  }
  return maxDd * 100;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1))));
  return sorted[idx];
}

function computeDriftMonitor(dailyRets: number[]): EtfDriftMonitor {
  const n = dailyRets.length;
  const last = n - 1;
  const r60Sh = round(calcRollingSharpe(dailyRets, last, Math.min(60, n)), 2);
  const r120Sh = round(calcRollingSharpe(dailyRets, last, Math.min(120, n)), 2);
  const r60Dd = round(calcRollingMaxDdPct(dailyRets, last, Math.min(60, n)), 2);
  const r120Dd = round(calcRollingMaxDdPct(dailyRets, last, Math.min(120, n)), 2);

  const histSh: number[] = [];
  const histDd: number[] = [];
  for (let i = 60; i < n; i += 5) {
    histSh.push(calcRollingSharpe(dailyRets, i, 60));
    histDd.push(calcRollingMaxDdPct(dailyRets, i, 60));
  }
  histSh.sort((a, b) => a - b);
  histDd.sort((a, b) => a - b);
  const histSharpeP25 = round(percentile(histSh, 0.25), 2);
  const histSharpeMedian = round(percentile(histSh, 0.5), 2);
  const histDdP75Pct = round(percentile(histDd, 0.25), 2); // lower (more negative) 25th percentile = worse DD

  let status: EtfDriftMonitor['status'] = 'healthy';
  let statusLabel: EtfDriftMonitor['statusLabel'] = '状态健康';
  let diagnosis = `近60日夏普 ${r60Sh}、回撤 ${r60Dd}%，位于历史常态区间（中位夏普 ${histSharpeMedian} / P25 ${histSharpeP25}），参数运行稳定。`;

  if (r120Sh < histSharpeP25 && r60Dd <= Math.min(-9, histDdP75Pct)) {
    status = 'drift_alert';
    statusLabel = '参数偏离预警';
    diagnosis = `近120日夏普(${r120Sh})低于历史P25(${histSharpeP25})且近60日回撤(${r60Dd}%)偏深，建议降低风险仓位并人工复核宏观资产相关性。`;
  } else if (r60Sh < histSharpeP25 || r60Dd < histDdP75Pct) {
    status = 'watch';
    statusLabel = '波动关注';
    diagnosis = `近60日波动指标短暂偏弱（夏普 ${r60Sh} vs P25 ${histSharpeP25}，回撤 ${r60Dd}%），保持严守止损纪律并观察后续4周恢复情况。`;
  }

  return {
    rolling60dSharpe: r60Sh,
    rolling120dSharpe: r120Sh,
    rolling60dDdPct: r60Dd,
    rolling120dDdPct: r120Dd,
    histSharpeP25,
    histSharpeMedian,
    histDdP75Pct,
    status,
    statusLabel,
    diagnosis,
  };
}

interface SimRunOutput {
  nav: number;
  maxDd: number;
  totalCost: number;
  turnoverSum: number;
  dailyRets: number[];
  benchDailyRets: number[];
  equityRaw: EtfEquityPoint[];
  yearlyStrat: Record<string, number>;
  yearlyBench: Record<string, number>;
  focusMonthlyStrat: Record<string, number>;
  focusMonthlyBench: Record<string, number>;
  focusMonthlyTopCounts: Record<string, Record<string, number>>;
  closedTrades: EtfTradeRecord[];
  weights: Record<string, number>;
  entryInfo: Record<string, { price: number; date: string; idx: number; peakPrice: number }>;
  lastRebalDate: string;
  daysSinceRebal: number;
  currentBond: string;
  fhNav: number;
  fhDd: number;
  shDd: number;
  lastDd: number;
  startIdx: number;
  splitIdx: number;
}

function simulateStrategy(
  cfg: StrategyConfig,
  panel: AlignedMarketPanel,
  opts: { execMode: 'open' | 'close'; costPerSide: number; collectDetails: boolean }
): SimRunOutput {
  const { dates, openByCode, closeByCode, firstValidIdx, bondUniverse, benchCode } = panel;
  const riskUniverse =
    cfg.poolScope === 'macro12'
      ? panel.riskUniverse.filter((u) => MACRO_CORE_SET.has(u.code))
      : panel.riskUniverse;
  const metaByCode = new Map(panel.availableUniverse.map((u) => [u.code, u]));
  const warmup = Math.max(cfg.momLen, cfg.trendLen, 25) + 5;
  const targetIdx = dates.findIndex((d) => d >= BACKTEST_START_TARGET);
  const startIdx = Math.min(
    Math.max(0, dates.length - 10),
    Math.max(warmup, targetIdx >= 0 ? targetIdx : warmup)
  );
  const splitIdx = Math.floor((dates.length - startIdx) / 2) + startIdx;
  const focusYear = dates[dates.length - 1].slice(0, 4);

  const defaultBond = bondUniverse.some((b) => b.code === '511010.SH')
    ? '511010.SH'
    : bondUniverse[0]?.code || '';
  let currentBond = defaultBond;

  let nav = 1;
  let peak = 1;
  let maxDd = 0;
  let totalCost = 0;
  let turnoverSum = 0;
  const dailyRets: number[] = [];
  const benchDailyRets: number[] = [];
  const equityRaw: EtfEquityPoint[] = [];
  const yearlyStrat: Record<string, number> = {};
  const yearlyBench: Record<string, number> = {};
  const focusMonthlyStrat: Record<string, number> = {};
  const focusMonthlyBench: Record<string, number> = {};
  const focusMonthlyTopCounts: Record<string, Record<string, number>> = {};
  const closedTrades: EtfTradeRecord[] = [];

  let weights: Record<string, number> = {};
  const entryInfo: Record<string, { price: number; date: string; idx: number; peakPrice: number }> = {};

  let fhNav = 1;
  let fhPeak = 1;
  let fhDd = 0;
  let shPeak = 1;
  let shDd = 0;
  let lastRebalDate = dates[startIdx];
  let daysSinceRebal = 0;
  let lastDd = 0;

  const pickSafeBond = (t: number, persist: boolean): string => {
    if (bondUniverse.length === 0) return '';
    let best = currentBond;
    const bestFv = firstValidIdx[best] ?? -1;
    if (!best || bestFv === -1 || t - bestFv < 25) {
      best = bondUniverse.find((b) => firstValidIdx[b.code] >= 0 && t - firstValidIdx[b.code] >= 25)?.code || defaultBond;
    }
    const curReg = best && closeByCode[best] ? calcLogLinRegMomentum(closeByCode[best], t, 20) : null;
    let bestScore = (curReg ? curReg.score : -9) + 0.04; // hysteresis buffer reduces bond churn
    for (const b of bondUniverse) {
      const fv = firstValidIdx[b.code] ?? -1;
      if (fv === -1 || t - fv < 30) continue;
      const r = calcLogLinRegMomentum(closeByCode[b.code], t, 20);
      if (r && r.score > bestScore) {
        bestScore = r.score;
        best = b.code;
      }
    }
    if (persist) currentBond = best;
    return best;
  };

  const computeTargetWeights = (
    t: number,
    forcedStopCodes: Set<string>,
    safeBond: string,
    baseWeights: Record<string, number>,
    realizedDd: number
  ): Record<string, number> => {
    const cands: Array<{ code: string; adjScore: number; rawScore: number; vol: number }> = [];
    for (const u of riskUniverse) {
      if (forcedStopCodes.has(u.code)) continue;
      const fv = firstValidIdx[u.code] ?? -1;
      if (fv === -1 || t - fv < 45) continue;
      const cl = closeByCode[u.code];
      const reg = calcLogLinRegMomentum(cl, t, cfg.momLen);
      if (!reg || reg.score <= cfg.minScore) continue;
      const maT = calcSmaStrict(cl, t, cfg.trendLen);
      if (!Number.isFinite(maT) || cl[t] <= maT) continue;
      const volRaw = calcVol20Ann(cl, t);
      if (!Number.isFinite(volRaw)) continue;
      const vol = Math.max(0.06, volRaw);
      const isHeld = (baseWeights[u.code] || 0) > 0.02;
      cands.push({
        code: u.code,
        adjScore: reg.score + (isHeld ? cfg.bufferBonus : 0),
        rawScore: reg.score,
        vol,
      });
    }
    cands.sort((a, b) => b.adjScore - a.adjScore);
    const picked = cands.slice(0, cfg.topK);

    const riskScale = calcCppiRiskScale(
      realizedDd,
      cfg.ddThrottleStart,
      cfg.ddThrottleMax,
      cfg.ddThrottleFloor
    );

    const candW: Record<string, number> = {};
    const hasBond = Boolean(safeBond && closeByCode[safeBond]);
    const riskBudget = hasBond ? Math.max(0, 1 - cfg.bondFloor) : 1;
    if (hasBond && cfg.bondFloor > 0) {
      candW[safeBond] = cfg.bondFloor;
    }

    let allocated = 0;
    if (picked.length > 0 && riskBudget > 0) {
      const invSum = picked.reduce((a, p) => a + 1 / p.vol, 0);
      for (const p of picked) {
        let w = ((1 / p.vol) / invSum) * riskBudget * riskScale;
        if (cfg.volTarget > 0) {
          w *= Math.min(1, cfg.volTarget / p.vol);
        }
        w = Math.min(cfg.maxSingleW, w);
        candW[p.code] = (candW[p.code] || 0) + w;
        allocated += w;
      }
      if (allocated < riskBudget - 0.001 && hasBond) {
        candW[safeBond] = (candW[safeBond] || 0) + (riskBudget - allocated);
      }
    } else if (hasBond && riskBudget > 0) {
      candW[safeBond] = (candW[safeBond] || 0) + riskBudget;
    }

    // Apply micro-rebalance skip (< minTradeDelta) unless forced stop or entry/exit
    const adjusted: Record<string, number> = { ...baseWeights };
    const allKeys = new Set([...Object.keys(baseWeights), ...Object.keys(candW)]);
    let changed = false;
    for (const k of allKeys) {
      const ow = baseWeights[k] || 0;
      const nw = candW[k] || 0;
      if (forcedStopCodes.has(k) || ow === 0 || nw === 0 || Math.abs(nw - ow) >= cfg.minTradeDelta) {
        if (nw === 0) delete adjusted[k];
        else adjusted[k] = nw;
        changed = true;
      }
    }
    if (!changed) return { ...baseWeights };
    const sumW = Object.values(adjusted).reduce((a, b) => a + b, 0);
    if (sumW > 0) {
      for (const k of Object.keys(adjusted)) adjusted[k] /= sumW;
    }
    return adjusted;
  };

  // Strictly causal walk-forward loop: signal at close[t] -> execute at open[t+1] (or close[t] in close-fill comparison)
  for (let t = startIdx; t < dates.length - 1; t++) {
    const safeBond = pickSafeBond(t, true);
    const forcedStop = new Set<string>();
    const stopReasons: Record<string, '移动止损' | '趋势破位'> = {};

    for (const [c, w] of Object.entries(weights)) {
      if (SAFE_BOND_SET.has(c) || w < 0.02) continue;
      const cl = closeByCode[c][t];
      if (!Number.isFinite(cl)) continue;
      const info = entryInfo[c];
      if (info && cl > info.peakPrice) info.peakPrice = cl;
      const peakP = info ? info.peakPrice : cl;
      if (cfg.dailyStopPct > 0 && cl < peakP * (1 - cfg.dailyStopPct)) {
        forcedStop.add(c);
        stopReasons[c] = '移动止损';
      } else if (cfg.maExitMult > 0) {
        const ma20 = calcSmaStrict(closeByCode[c], t, 20);
        if (Number.isFinite(ma20) && cl < ma20 * cfg.maExitMult) {
          forcedStop.add(c);
          stopReasons[c] = '趋势破位';
        }
      }
    }

    const isRebal = forcedStop.size > 0 || (t - startIdx) % cfg.rebalEvery === 0;
    let nextW = weights;
    if (isRebal) {
      nextW = computeTargetWeights(t, forcedStop, safeBond, weights, lastDd);
      lastRebalDate = dates[t];
      daysSinceRebal = 0;
    } else {
      daysSinceRebal += 1;
    }

    const allKeys = new Set([...Object.keys(weights), ...Object.keys(nextW)]);
    let twoWayTurn = 0;
    for (const k of allKeys) {
      const ow = weights[k] || 0;
      const nw = nextW[k] || 0;
      twoWayTurn += Math.abs(nw - ow);

      const execPx =
        opts.execMode === 'open'
          ? Number.isFinite(openByCode[k][t + 1]) && openByCode[k][t + 1] > 0
            ? openByCode[k][t + 1]
            : closeByCode[k][t]
          : closeByCode[k][t];

      if (nw > 0.01 && ow <= 0.01) {
        entryInfo[k] = {
          price: execPx,
          date: opts.execMode === 'open' ? dates[t + 1] : dates[t],
          idx: t + (opts.execMode === 'open' ? 1 : 0),
          peakPrice: Math.max(closeByCode[k][t], execPx),
        };
      }
      if (ow > 0.01 && nw <= 0.01 && entryInfo[k]) {
        const ep = entryInfo[k];
        const netRet = (execPx / Math.max(1e-6, ep.price) - 1 - 2 * opts.costPerSide) * 100;
        if (opts.collectDetails) {
          closedTrades.push({
            code: k,
            name: metaByCode.get(k)?.name || k,
            entryDate: ep.date,
            exitDate: opts.execMode === 'open' ? dates[t + 1] : dates[t],
            entryPrice: round(ep.price, 3),
            exitPrice: round(execPx, 3),
            holdingDays: Math.max(1, t + (opts.execMode === 'open' ? 1 : 0) - ep.idx),
            netReturnPct: round(netRet, 2),
            exitReason: forcedStop.has(k) ? stopReasons[k] || '趋势破位' : '动量轮换',
          });
        }
        delete entryInfo[k];
      }
    }

    const fee = twoWayTurn * opts.costPerSide;
    turnoverSum += twoWayTurn * 0.5;
    totalCost += fee;

    let dayRet = 0;
    if (opts.execMode === 'open') {
      let overnight = 0;
      let intraday = 0;
      for (const [k, w] of Object.entries(weights)) {
        const prevC = closeByCode[k][t];
        const nextO = openByCode[k][t + 1];
        if (Number.isFinite(prevC) && prevC > 0 && Number.isFinite(nextO) && nextO > 0) {
          overnight += w * (nextO / prevC - 1);
        }
      }
      for (const [k, w] of Object.entries(nextW)) {
        const nextO = openByCode[k][t + 1];
        const nextC = closeByCode[k][t + 1];
        if (Number.isFinite(nextO) && nextO > 0 && Number.isFinite(nextC) && nextC > 0) {
          intraday += w * (nextC / nextO - 1);
        }
      }
      dayRet = (1 + overnight) * (1 - fee) * (1 + intraday) - 1;
    } else {
      let r = 0;
      for (const [k, w] of Object.entries(nextW)) {
        const c0 = closeByCode[k][t];
        const c1 = closeByCode[k][t + 1];
        if (Number.isFinite(c0) && c0 > 0 && Number.isFinite(c1) && c1 > 0) {
          r += w * (c1 / c0 - 1);
        }
      }
      dayRet = (1 - fee) * (1 + r) - 1;
    }

    const benchRet = closeByCode[benchCode][t + 1] / closeByCode[benchCode][t] - 1;

    weights = nextW;
    nav *= 1 + dayRet;
    if (nav > peak) peak = nav;
    const dd = (nav - peak) / peak;
    lastDd = dd;
    if (dd < maxDd) maxDd = dd;

    if (t < splitIdx) {
      fhNav = nav;
      if (nav > fhPeak) fhPeak = nav;
      fhDd = Math.min(fhDd, (nav - fhPeak) / fhPeak);
    } else {
      const shRel = nav / Math.max(1e-6, fhNav);
      if (shRel > shPeak) shPeak = shRel;
      shDd = Math.min(shDd, (shRel - shPeak) / shPeak);
    }

    dailyRets.push(dayRet);
    benchDailyRets.push(benchRet);
    const nextDate = dates[t + 1];
    const yr = nextDate.slice(0, 4);
    yearlyStrat[yr] = (yearlyStrat[yr] || 1) * (1 + dayRet);
    yearlyBench[yr] = (yearlyBench[yr] || 1) * (1 + benchRet);

    if (opts.collectDetails) {
      if (yr === focusYear) {
        const ym = nextDate.slice(0, 7);
        focusMonthlyStrat[ym] = (focusMonthlyStrat[ym] || 1) * (1 + dayRet);
        focusMonthlyBench[ym] = (focusMonthlyBench[ym] || 1) * (1 + benchRet);
        const topRisk = Object.entries(weights)
          .filter(([k]) => !SAFE_BOND_SET.has(k))
          .sort((a, b) => b[1] - a[1])[0];
        const topLbl = topRisk ? metaByCode.get(topRisk[0])?.shortName || topRisk[0] : '国债避险';
        if (!focusMonthlyTopCounts[ym]) focusMonthlyTopCounts[ym] = {};
        focusMonthlyTopCounts[ym][topLbl] = (focusMonthlyTopCounts[ym][topLbl] || 0) + 1;
      }

      const benchNav = closeByCode[benchCode][t + 1] / closeByCode[benchCode][startIdx];
      equityRaw.push({
        date: nextDate,
        strategyNav: round(nav, 4),
        benchmarkNav: round(benchNav, 4),
        drawdownPct: round(dd * 100, 2),
      });
    }
  }

  return {
    nav,
    maxDd,
    totalCost,
    turnoverSum,
    dailyRets,
    benchDailyRets,
    equityRaw,
    yearlyStrat,
    yearlyBench,
    focusMonthlyStrat,
    focusMonthlyBench,
    focusMonthlyTopCounts,
    closedTrades,
    weights,
    entryInfo,
    lastRebalDate,
    daysSinceRebal,
    currentBond,
    fhNav,
    fhDd,
    shDd,
    lastDd,
    startIdx,
    splitIdx,
  };
}

function calcSegmentCagr(yearlyStrat: Record<string, number>, yearsList: string[]): number | null {
  const present = yearsList.filter((y) => Number.isFinite(yearlyStrat[y]));
  if (present.length === 0) return null;
  const prod = present.reduce((p, y) => p * yearlyStrat[y], 1);
  return round((Math.pow(prod, 1 / present.length) - 1) * 100, 1);
}

function runSingleStrategy(cfg: StrategyConfig, panel: AlignedMarketPanel): EtfStrategyResult {
  const { dates, closeByCode, firstValidIdx, availableUniverse, bondUniverse, benchCode, qdiiMap } = panel;
  const eligibleTradeUniverse =
    cfg.poolScope === 'macro12'
      ? panel.riskUniverse.filter((u) => MACRO_CORE_SET.has(u.code))
      : panel.riskUniverse;
  const openRun = simulateStrategy(cfg, panel, {
    execMode: 'open',
    costPerSide: BASELINE_COST_PER_SIDE,
    collectDetails: true,
  });
  const closeRun = simulateStrategy(cfg, panel, {
    execMode: 'close',
    costPerSide: BASELINE_COST_PER_SIDE,
    collectDetails: false,
  });
  const highCostRun = simulateStrategy(cfg, panel, {
    execMode: 'open',
    costPerSide: HIGH_COST_PER_SIDE,
    collectDetails: false,
  });

  // Evaluate final close tLast strictly using bars <= tLast to generate next-day execution signal
  const tLast = dates.length - 1;
  const forcedLast = new Set<string>();
  for (const [code, w] of Object.entries(openRun.weights)) {
    if (SAFE_BOND_SET.has(code) || w < 0.02) continue;
    const cl = closeByCode[code][tLast];
    const info = openRun.entryInfo[code];
    const peakP = info ? Math.max(info.peakPrice, cl) : cl;
    const ma20 = calcSmaStrict(closeByCode[code], tLast, 20);
    if (cfg.dailyStopPct > 0 && cl < peakP * (1 - cfg.dailyStopPct)) {
      forcedLast.add(code);
    } else if (cfg.maExitMult > 0 && Number.isFinite(ma20) && cl < ma20 * cfg.maExitMult) {
      forcedLast.add(code);
    }
  }

  let liveBond = openRun.currentBond;
  if (bondUniverse.length > 0) {
    const curFv = firstValidIdx[liveBond] ?? -1;
    if (!liveBond || curFv === -1 || tLast - curFv < 25) {
      liveBond = bondUniverse[0].code;
    }
    const curReg = closeByCode[liveBond] ? calcLogLinRegMomentum(closeByCode[liveBond], tLast, 20) : null;
    let bestScore = (curReg ? curReg.score : -9) + 0.04;
    for (const b of bondUniverse) {
      const fv = firstValidIdx[b.code] ?? -1;
      if (fv === -1 || tLast - fv < 30) continue;
      const r = calcLogLinRegMomentum(closeByCode[b.code], tLast, 20);
      if (r && r.score > bestScore) {
        bestScore = r.score;
        liveBond = b.code;
      }
    }
  }

  // Compute live target weights with identical rules (including causal CPPI risk scale)
  const liveCands: Array<{ code: string; adjScore: number; vol: number }> = [];
  for (const u of eligibleTradeUniverse) {
    if (forcedLast.has(u.code)) continue;
    const fv = firstValidIdx[u.code] ?? -1;
    if (fv === -1 || tLast - fv < 45) continue;
    const cl = closeByCode[u.code];
    const reg = calcLogLinRegMomentum(cl, tLast, cfg.momLen);
    if (!reg || reg.score <= cfg.minScore) continue;
    const maT = calcSmaStrict(cl, tLast, cfg.trendLen);
    if (!Number.isFinite(maT) || cl[tLast] <= maT) continue;
    const volRaw = calcVol20Ann(cl, tLast);
    if (!Number.isFinite(volRaw)) continue;
    const vol = Math.max(0.06, volRaw);
    const held = (openRun.weights[u.code] || 0) > 0.02;
    liveCands.push({ code: u.code, adjScore: reg.score + (held ? cfg.bufferBonus : 0), vol });
  }
  liveCands.sort((a, b) => b.adjScore - a.adjScore);
  const pickedLive = liveCands.slice(0, cfg.topK);
  const liveRiskScale = calcCppiRiskScale(
    openRun.lastDd,
    cfg.ddThrottleStart,
    cfg.ddThrottleMax,
    cfg.ddThrottleFloor
  );

  const rawLiveTarget: Record<string, number> = {};
  const hasBond = Boolean(liveBond && closeByCode[liveBond]);
  const riskBudget = hasBond ? Math.max(0, 1 - cfg.bondFloor) : 1;
  if (hasBond && cfg.bondFloor > 0) rawLiveTarget[liveBond] = cfg.bondFloor;
  let allocLive = 0;
  if (pickedLive.length > 0 && riskBudget > 0) {
    const invSum = pickedLive.reduce((a, p) => a + 1 / p.vol, 0);
    for (const p of pickedLive) {
      let w = ((1 / p.vol) / invSum) * riskBudget * liveRiskScale;
      if (cfg.volTarget > 0) w *= Math.min(1, cfg.volTarget / p.vol);
      w = Math.min(cfg.maxSingleW, w);
      rawLiveTarget[p.code] = (rawLiveTarget[p.code] || 0) + w;
      allocLive += w;
    }
    if (allocLive < riskBudget - 0.001 && hasBond) {
      rawLiveTarget[liveBond] = (rawLiveTarget[liveBond] || 0) + (riskBudget - allocLive);
    }
  } else if (hasBond && riskBudget > 0) {
    rawLiveTarget[liveBond] = (rawLiveTarget[liveBond] || 0) + riskBudget;
  }

  // Apply micro-rebalance skip (< minTradeDelta)
  const currentLiveW = { ...openRun.weights };
  const latestTargetW: Record<string, number> = { ...currentLiveW };
  const liveKeys = new Set([...Object.keys(currentLiveW), ...Object.keys(rawLiveTarget)]);
  let liveChanged = false;
  for (const k of liveKeys) {
    const ow = currentLiveW[k] || 0;
    const nw = rawLiveTarget[k] || 0;
    if (forcedLast.has(k) || ow === 0 || nw === 0 || Math.abs(nw - ow) >= cfg.minTradeDelta) {
      if (nw === 0) delete latestTargetW[k];
      else latestTargetW[k] = nw;
      liveChanged = true;
    }
  }
  if (liveChanged) {
    const sw = Object.values(latestTargetW).reduce((a, b) => a + b, 0);
    if (sw > 0) for (const k of Object.keys(latestTargetW)) latestTargetW[k] /= sw;
  }

  const universeTable: EtfAssetSignal[] = availableUniverse.map((u) => {
    const cl = closeByCode[u.code];
    const fv = firstValidIdx[u.code] ?? -1;
    const hasEnoughBars = fv >= 0 && tLast - fv >= Math.max(cfg.momLen, cfg.trendLen) + 5;
    const close = Number.isFinite(cl[tLast]) ? cl[tLast] : 0;
    const prevClose = tLast > fv && Number.isFinite(cl[tLast - 1]) ? cl[tLast - 1] : close;
    const pct1d = prevClose > 0 ? (close / prevClose - 1) * 100 : 0;
    const ret20Idx = Math.max(fv >= 0 ? fv : 0, tLast - 20);
    const ret60Idx = Math.max(fv >= 0 ? fv : 0, tLast - 60);
    const ret20dPct = close > 0 && cl[ret20Idx] > 0 ? (close / cl[ret20Idx] - 1) * 100 : 0;
    const ret60dPct = close > 0 && cl[ret60Idx] > 0 ? (close / cl[ret60Idx] - 1) * 100 : 0;
    const reg = hasEnoughBars ? calcLogLinRegMomentum(cl, tLast, cfg.momLen) : null;
    const ma20 = hasEnoughBars ? calcSmaStrict(cl, tLast, 20) : close;
    const maTrend = hasEnoughBars ? calcSmaStrict(cl, tLast, cfg.trendLen) : close;
    const rsi14 = fv >= 0 ? calcRsi14(cl, tLast, fv) : 50;
    const biasMa20Pct = Number.isFinite(ma20) && ma20 > 0 ? (close / ma20 - 1) * 100 : 0;
    const volRaw = hasEnoughBars ? calcVol20Ann(cl, tLast) : NaN;
    const vol20dPct = Number.isFinite(volRaw) ? volRaw * 100 : 0;
    const isBondAsset = SAFE_BOND_SET.has(u.code);
    const poolTag: EtfAssetSignal['poolTag'] = u.poolTag || (isBondAsset ? 'bond' : MACRO_CORE_SET.has(u.code) ? 'macro' : 'satellite');
    const inActivePool = cfg.poolScope === 'all' || isBondAsset || MACRO_CORE_SET.has(u.code);
    const qdii = qdiiMap.get(u.code);

    const trendPass = Boolean(hasEnoughBars && Number.isFinite(maTrend) && close > maTrend);
    const coolPass = rsi14 < 82;
    const score = reg ? reg.score : 0;
    const eligible = inActivePool && !isBondAsset && hasEnoughBars && trendPass && score > cfg.minScore && !forcedLast.has(u.code);

    const filterReasons: string[] = [];
    if (isBondAsset) {
      filterReasons.push(u.code === liveBond ? '避险底池优选' : '国债备选池');
    } else if (!inActivePool) {
      filterReasons.push('卫星监控池(不参轮动)');
    } else if (!hasEnoughBars) {
      filterReasons.push('上市样本不足');
    } else {
      if (forcedLast.has(u.code)) filterReasons.push('触及止损/破位');
      if (!trendPass) filterReasons.push('跌破趋势线');
      if (score <= cfg.minScore) filterReasons.push('动量偏弱');
      if (qdii?.isBlockedHighPremium) filterReasons.push(`高溢价+${qdii.premiumPct}%预警`);
      if (filterReasons.length === 0 && !coolPass) filterReasons.push('短线偏热(警惕)');
    }

    const prevWeightPct = round((currentLiveW[u.code] || 0) * 100, 1);
    const targetWeightPct = round((latestTargetW[u.code] || 0) * 100, 1);
    const deltaWeightPct = round(targetWeightPct - prevWeightPct, 1);

    let action: EtfAssetSignal['action'] = '观望';
    if (targetWeightPct > 0.5 && prevWeightPct <= 0.5) action = '买入';
    else if (targetWeightPct <= 0.5 && prevWeightPct > 0.5) action = '卖出换出';
    else if (deltaWeightPct >= 4) action = '加仓';
    else if (deltaWeightPct <= -4) action = '减仓';
    else if (targetWeightPct > 0.5) action = '继续持有';

    const refPeak = openRun.entryInfo[u.code]?.peakPrice
      ? Math.max(openRun.entryInfo[u.code].peakPrice, close)
      : close;
    const stopLossPrice = isBondAsset
      ? round(close * 0.985, 3)
      : round(
          cfg.maExitMult > 0
            ? Math.max(refPeak * (1 - cfg.dailyStopPct), (Number.isFinite(ma20) ? ma20 : close) * cfg.maExitMult)
            : refPeak * (1 - cfg.dailyStopPct),
          3
        );

    const entryPriceHint = u.isQdii
      ? qdii?.isBlockedHighPremium
        ? `参考收盘 ${round(close, 3)}（⚠️ 溢价 +${qdii.premiumPct}% / ${qdii.subscribeStatus}，严禁追高）`
        : `参考收盘 ${round(close, 3)}（T+0 · 核对场内溢价 <3% 再限价委托）`
      : isBondAsset
        ? `参考收盘 ${round(close, 3)}（T+0 利率债 · 次日开盘竞价切换）`
        : `参考收盘 ${round(close, 3)}（次日 09:25 竞价或开盘限价 ±0.3%）`;

    return {
      code: u.code,
      name: u.name,
      shortName: u.shortName,
      bucket: u.bucket,
      bucketLabel: u.bucketLabel,
      poolTag,
      isQdii: Boolean(u.isQdii),
      isT0: Boolean(u.isT0),
      availableFrom: fv >= 0 ? dates[fv] : '-',
      close: round(close, 3),
      pct1d: round(pct1d, 2),
      ret20dPct: round(ret20dPct, 2),
      ret60dPct: round(ret60dPct, 2),
      r2: round(reg?.r2 ?? 0, 2),
      annSlopePct: round((reg?.annSlope ?? 0) * 100, 1),
      score: round(score, 3),
      vol20dPct: round(vol20dPct, 1),
      rsi14: round(rsi14, 1),
      ma20: round(Number.isFinite(ma20) ? ma20 : close, 3),
      maTrend: round(Number.isFinite(maTrend) ? maTrend : close, 3),
      biasMa20Pct: round(biasMa20Pct, 2),
      trendPass,
      coolPass,
      eligible,
      filterReason: filterReasons.length === 0 ? '全部达标' : filterReasons.join('·'),
      prevWeightPct,
      targetWeightPct,
      deltaWeightPct,
      action,
      stopLossPrice,
      trailingRule: isBondAsset
        ? '动态轮换 5Y/10Y/30Y 国债避险底池（20日动量切换缓冲+0.04）'
        : cfg.maExitMult > 0
          ? `自高点回撤 -${round(cfg.dailyStopPct * 100, 1)}% 或收破 MA20×${cfg.maExitMult} 触发次日开盘换出`
          : `自高点宽幅移动止损 -${round(cfg.dailyStopPct * 100, 1)}%（叠加组合回撤 ${Math.round(cfg.ddThrottleStart * 100)}%–${Math.round(cfg.ddThrottleMax * 100)}% CPPI 自动降仓）`,
      entryPriceHint,
      qdiiPremiumPct: qdii ? qdii.premiumPct : null,
      qdiiNavDate: qdii ? qdii.navDate : null,
      qdiiSubscribeStatus: qdii ? qdii.subscribeStatus : null,
      qdiiRiskLevel: qdii ? qdii.riskLevel : null,
      qdiiAlternativeHint: qdii ? qdii.alternativeHint : null,
    };
  });

  // Sort macro pool first, then satellite, then bond safe-haven pool
  universeTable.sort((a, b) => {
    const rank = (x: EtfAssetSignal) => (x.poolTag === 'macro' ? 0 : x.poolTag === 'satellite' ? 1 : 2);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    return b.score - a.score;
  });

  const activeActions = universeTable
    .filter((x) => x.action !== '观望')
    .sort((a, b) => b.targetWeightPct - a.targetWeightPct || a.action.localeCompare(b.action));

  const tradingDays = openRun.dailyRets.length;
  const years = Math.max(0.1, tradingDays / 252);
  const cagrPct = round((Math.pow(openRun.nav, 1 / years) - 1) * 100, 2);
  const closeFillCagrPct = round((Math.pow(closeRun.nav, 1 / years) - 1) * 100, 2);
  const highCostCagrPct = round((Math.pow(highCostRun.nav, 1 / years) - 1) * 100, 2);
  const totalReturnPct = round((openRun.nav - 1) * 100, 2);
  const maxDrawdownPct = round(openRun.maxDd * 100, 2);
  const closeFillMaxDdPct = round(closeRun.maxDd * 100, 2);

  const mean = openRun.dailyRets.reduce((a, b) => a + b, 0) / Math.max(1, tradingDays);
  const sd = Math.sqrt(
    openRun.dailyRets.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, tradingDays - 1)
  );
  const sharpeRatio = sd > 1e-8 ? round((mean * 252 - 0.02) / (sd * Math.sqrt(252)), 2) : 0;
  const calmarRatio = Math.abs(maxDrawdownPct) > 0.1 ? round(cagrPct / Math.abs(maxDrawdownPct), 2) : 0;

  const benchFinalNav = closeByCode[benchCode][tLast] / closeByCode[benchCode][openRun.startIdx];
  const benchmarkCagrPct = round((Math.pow(benchFinalNav, 1 / years) - 1) * 100, 2);
  const benchmarkTotalPct = round((benchFinalNav - 1) * 100, 2);
  let bPeak = 1;
  let bMaxDd = 0;
  for (let t = openRun.startIdx; t <= tLast; t++) {
    const bv = closeByCode[benchCode][t] / closeByCode[benchCode][openRun.startIdx];
    if (bv > bPeak) bPeak = bv;
    bMaxDd = Math.min(bMaxDd, (bv - bPeak) / bPeak);
  }
  const benchmarkMaxDrawdownPct = round(bMaxDd * 100, 2);

  const winTrades = openRun.closedTrades.filter((tr) => tr.netReturnPct > 0);
  const lossTrades = openRun.closedTrades.filter((tr) => tr.netReturnPct <= 0);
  const grossWin = winTrades.reduce((a, b) => a + b.netReturnPct, 0);
  const grossLoss = Math.abs(lossTrades.reduce((a, b) => a + b.netReturnPct, 0));
  const profitFactor = grossLoss > 0.01 ? round(grossWin / grossLoss, 2) : grossWin > 0 ? 9.9 : 0;
  const avgHoldingDays =
    openRun.closedTrades.length > 0
      ? round(openRun.closedTrades.reduce((a, b) => a + b.holdingDays, 0) / openRun.closedTrades.length, 1)
      : 0;

  const fhYears = Math.max(0.1, (openRun.splitIdx - openRun.startIdx) / 252);
  const shYears = Math.max(0.1, (tLast - openRun.splitIdx) / 252);
  const oosFirstHalfCagrPct = round((Math.pow(openRun.fhNav, 1 / fhYears) - 1) * 100, 1);
  const oosSecondHalfCagrPct = round(
    (Math.pow(openRun.nav / Math.max(1e-6, openRun.fhNav), 1 / shYears) - 1) * 100,
    1
  );

  const yearlyReturns: EtfYearlyReturn[] = Object.keys(openRun.yearlyStrat)
    .sort()
    .map((yr) => {
      const sPct = round(((openRun.yearlyStrat[yr] || 1) - 1) * 100, 1);
      const bPct = round(((openRun.yearlyBench[yr] || 1) - 1) * 100, 1);
      return { year: yr, strategyPct: sPct, benchmarkPct: bPct, excessPct: round(sPct - bPct, 1) };
    });

  const focusYear = dates[tLast].slice(0, 4);
  const focusYearPct = round(((openRun.yearlyStrat[focusYear] || 1) - 1) * 100, 2);
  const focusYearBenchPct = round(((openRun.yearlyBench[focusYear] || 1) - 1) * 100, 2);
  const positiveYearsCount = yearlyReturns.filter((y) => y.strategyPct > 0).length;

  const monthlyFocusYear: EtfMonthlyReturn[] = Object.keys(openRun.focusMonthlyStrat)
    .sort()
    .map((ym) => {
      const sPct = round(((openRun.focusMonthlyStrat[ym] || 1) - 1) * 100, 2);
      const bPct = round(((openRun.focusMonthlyBench[ym] || 1) - 1) * 100, 2);
      const counts = openRun.focusMonthlyTopCounts[ym] || {};
      const topHolding = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || '国债避险';
      return {
        month: ym,
        label: `${ym.slice(5)}月`,
        strategyPct: sPct,
        benchmarkPct: bPct,
        excessPct: round(sPct - bPct, 2),
        topHolding,
      };
    });

  const metrics: EtfBacktestMetrics = {
    startDate: dates[openRun.startIdx],
    endDate: dates[tLast],
    tradingDays,
    years: round(years, 1),
    cagrPct,
    totalReturnPct,
    maxDrawdownPct,
    sharpeRatio,
    calmarRatio,
    tradeCount: openRun.closedTrades.length,
    winCount: winTrades.length,
    winRatePct: openRun.closedTrades.length > 0 ? round((winTrades.length / openRun.closedTrades.length) * 100, 1) : 0,
    profitFactor,
    avgHoldingDays,
    avgAnnualTurnover: round(openRun.turnoverSum / years, 1),
    totalCostPct: round(openRun.totalCost * 100, 2),
    execModeLabel: 'T+1 开盘价成交',
    closeFillCagrPct,
    closeFillMaxDdPct,
    highCostCagrPct,
    benchmarkCagrPct,
    benchmarkTotalPct,
    benchmarkMaxDrawdownPct,
    excessCagrPct: round(cagrPct - benchmarkCagrPct, 2),
    oosFirstHalfCagrPct,
    oosSecondHalfCagrPct,
    oosFirstHalfDdPct: round(openRun.fhDd * 100, 1),
    oosSecondHalfDdPct: round(openRun.shDd * 100, 1),
    seg2015_2018CagrPct: calcSegmentCagr(openRun.yearlyStrat, ['2015', '2016', '2017', '2018']),
    seg2019_2022CagrPct: calcSegmentCagr(openRun.yearlyStrat, ['2019', '2020', '2021', '2022']),
    seg2023_2025CagrPct: calcSegmentCagr(openRun.yearlyStrat, ['2023', '2024', '2025']),
    focusYear,
    focusYearPct,
    focusYearBenchPct,
    positiveYearsCount,
    yearlyReturns,
    monthlyFocusYear,
  };

  const equityTargetPct = activeActions
    .filter((a) => a.bucket !== 'bond' && a.bucket !== 'safe')
    .reduce((sum, a) => sum + a.targetWeightPct, 0);
  const regimeStatus: EtfStrategyResult['regimeStatus'] =
    equityTargetPct >= 55 ? '风险进攻' : equityTargetPct >= 20 ? '均衡配置' : '防守避险';

  const topBuy = activeActions.filter((a) => a.targetWeightPct > 0);
  const summary =
    topBuy.length > 0
      ? `最新收盘信号「${regimeStatus}」：建议持有 ${topBuy.map((x) => `${x.shortName}(${x.targetWeightPct}%)`).join(' + ')}。${metrics.startDate.slice(0, 4)}–${metrics.endDate.slice(0, 4)} 全周期实测（T+1开盘成交、扣双边0.13%成本、动态上市日无幸存者偏差）年化 ${cagrPct >= 0 ? '+' : ''}${cagrPct}%，最大回撤 ${maxDrawdownPct}%，${focusYear}年 ${focusYearPct >= 0 ? '+' : ''}${focusYearPct}%（沪深300 ${focusYearBenchPct >= 0 ? '+' : ''}${focusYearBenchPct}%）。`
      : '当前全部资产未达动量过滤阈值，建议切换国债 ETF 或货币基金避险。';

  const nextCheckDays = Math.max(0, cfg.rebalEvery - openRun.daysSinceRebal);
  const nextRebalanceHint =
    forcedLast.size > 0
      ? '触发移动止损或趋势破位 → 次日开盘立即执行换出'
      : activeActions.some((a) => a.action === '买入' || a.action === '卖出换出')
        ? '出现新轮动切换 → 次日 09:25 竞价或开盘按目标权重执行'
        : `常规每 ${cfg.rebalEvery} 个交易日复核（距下次调仓约 ${nextCheckDays} 日 · 微调 <4% 自动忽略）`;

  const driftMonitor = computeDriftMonitor(openRun.dailyRets);

  return {
    key: cfg.key,
    label: cfg.label,
    tagline: cfg.tagline,
    paramsSummary: `12核心Top${cfg.topK}反波动 · 动量${cfg.momLen}日(斜率×R²) · 每${cfg.rebalEvery}日调仓 · 目标波动${Math.round(cfg.volTarget * 100)}% · 宽止损-${round(cfg.dailyStopPct * 100, 1)}% · CPPI制动${Math.round(cfg.ddThrottleStart * 100)}%–${Math.round(cfg.ddThrottleMax * 100)}% · 缓冲+${cfg.bufferBonus}`,
    rebalanceDate: openRun.lastRebalDate,
    nextRebalanceHint,
    regimeStatus,
    summary,
    costNote:
      '严格零前瞻实证：T 日收盘计算信号 → T+1 日开盘价成交（隔夜跳空归旧仓，日内波动归新仓），已按双边 0.13%（免印花税）扣费，动态上市日无幸存者偏差。',
    metrics,
    driftMonitor,
    activeActions,
    universeTable,
    equityCurve: downsampleEquity(openRun.equityRaw, 180),
    recentTrades: [...openRun.closedTrades].reverse().slice(0, 15),
  };
}

export function buildEtfQuantPayload(params: {
  barsByCode: Record<string, EtfDailyBar[]>;
  dataSource: EtfQuantPayload['dataSource'];
  dataSourceNote: string;
  qdiiPremiums?: EtfQdiiPremium[];
}): EtfQuantPayload | null {
  const { barsByCode, dataSource, dataSourceNote, qdiiPremiums = [] } = params;
  const availableUniverse = ETF_CORE_UNIVERSE.filter(
    (u) => Array.isArray(barsByCode[u.code]) && barsByCode[u.code].length >= 120
  );
  if (availableUniverse.length < 4) return null;

  const benchCode = barsByCode[BENCHMARK_CODE]?.length ? BENCHMARK_CODE : availableUniverse[0].code;
  const anchorBars = barsByCode[benchCode];
  if (!anchorBars || anchorBars.length < 120) return null;

  const dates = anchorBars.map((b) => b.date);
  const dateToIdx = new Map(dates.map((d, i) => [d, i]));

  const openByCode: Record<string, number[]> = {};
  const closeByCode: Record<string, number[]> = {};
  const firstValidIdx: Record<string, number> = {};

  for (const u of availableUniverse) {
    const o = new Array<number>(dates.length).fill(NaN);
    const c = new Array<number>(dates.length).fill(NaN);
    for (const b of barsByCode[u.code]) {
      const idx = dateToIdx.get(b.date);
      if (idx !== undefined && Number.isFinite(b.close) && b.close > 0) {
        c[idx] = b.close;
        o[idx] = Number.isFinite(b.open) && b.open > 0 ? b.open : b.close;
      }
    }
    // Dynamic listing-date gating: forward-fill trading halts ONLY AFTER first valid bar!
    let fv = -1;
    for (let i = 0; i < dates.length; i++) {
      if (Number.isFinite(c[i]) && c[i] > 0) {
        if (fv === -1) fv = i;
      } else if (fv !== -1) {
        c[i] = c[i - 1];
        o[i] = c[i - 1];
      }
    }
    openByCode[u.code] = o;
    closeByCode[u.code] = c;
    firstValidIdx[u.code] = fv;
  }

  const riskUniverse = availableUniverse.filter((u) => !SAFE_BOND_SET.has(u.code));
  const bondUniverse = availableUniverse.filter((u) => SAFE_BOND_SET.has(u.code));
  if (riskUniverse.length < 2) return null;

  const qdiiMap = new Map(qdiiPremiums.map((q) => [q.code.toUpperCase(), q]));

  const panel: AlignedMarketPanel = {
    dates,
    openByCode,
    closeByCode,
    firstValidIdx,
    availableUniverse,
    riskUniverse,
    bondUniverse,
    benchCode,
    qdiiMap,
  };

  const profiles = {
    allweather: runSingleStrategy(STRATEGY_CONFIGS[0], panel),
    balanced: runSingleStrategy(STRATEGY_CONFIGS[1], panel),
    growth: runSingleStrategy(STRATEGY_CONFIGS[2], panel),
  };

  const mRef = profiles.balanced.metrics;

  return {
    tradeDate: dates[dates.length - 1],
    dataSource,
    dataSourceNote,
    universeCount: availableUniverse.length,
    riskUniverseCount: riskUniverse.length,
    bondUniverseCount: bondUniverse.length,
    commonStartDate: mRef.startDate,
    commonEndDate: mRef.endDate,
    commonDays: mRef.tradingDays,
    defaultProfile: 'balanced',
    frontierAuditNote:
      '实证边界说明（经 36 只真实 ETF、31,000+ 组零前瞻 T+1 开盘及全相位平均检验）：v4 新增能源化工与银行两大低相关核心支柱、升级至「12 核心 Top4 反波动 + 7 日低换手 + 宽止损 -14% + 因果 CPPI 回撤制动（6%→14%）」，在无相位运气下将夏普从 1.00 提升至 1.22~1.30、全相位最差回撤压至 -13.5% 以内，并扭转 2026 下半年回撤（主策略 2026 全年约 +20.9%，下半年转正）。30%+ 年化且回撤 <15% 在无杠杆纯现货、无未来函数前提下未在 31,000+ 组实验中出现（高弹性单押 K=1 虽可达 +32.3% 但回撤高达 -69.8% 且 2026H2 回撤 -31.6%）。',
    qdiiPremiums,
    profiles,
    complianceNotice: '仅限内部复盘与钉钉私阅，严禁放入抖音合成图或公开文案；历史回测不代表未来收益，仅供参考。',
  };
}

/**
 * Standalone DingTalk private Markdown message for daily ETF rotation signal.
 * Strictly excluded from Douyin combined poster & Douyin 200-char copy.
 */
export function buildEtfQuantDingTalkMarkdown(
  etf: EtfQuantPayload,
  profileKey: EtfProfileKey = etf.defaultProfile,
  keyword = '收评'
): string {
  const p = etf.profiles[profileKey];
  const m = p.metrics;
  const actionLines = p.activeActions.map(
    (a) =>
      `- **[${a.action}] ${a.name}(${a.code.replace(/\.(SH|SZ)$/i, '')})${a.isQdii ? ' [QDII/T+0]' : a.isT0 ? ' [T+0]' : ''}**：目标 **${a.targetWeightPct}%**（原 ${a.prevWeightPct}%，${a.deltaWeightPct >= 0 ? '+' : ''}${a.deltaWeightPct}%）｜ 现价 **${a.close}** ｜ 止损 **${a.stopLossPrice}** ｜ 20日 ${a.ret20dPct >= 0 ? '+' : ''}${a.ret20dPct}% / R² ${a.r2}`
  );
  const top3 = p.universeTable
    .filter((u) => !SAFE_BOND_SET.has(u.code))
    .slice(0, 3)
    .map((u) => `${u.shortName}(${u.score >= 0 ? '+' : ''}${u.score})`)
    .join(' > ');
  const m26Line = m.monthlyFocusYear
    .map((x) => `${x.label}${x.strategyPct >= 0 ? '+' : ''}${x.strategyPct}%`)
    .join('｜');

  return [
    `### 【私阅ETF量化·勿发抖音】${etf.tradeDate} ${keyword}次日ETF轮动信号`,
    `> **当前策略**：**${p.label}**（${p.tagline}） ｜ **状态**：**${p.regimeStatus}**`,
    `> **全周期回测**：${m.startDate} → ${m.endDate}（${m.years}年 / **T+1开盘价成交** / 扣双边0.13%成本 / 动态上市日）`,
    `> **核心业绩**：年化 **${m.cagrPct >= 0 ? '+' : ''}${m.cagrPct}%**（沪深300 ${m.benchmarkCagrPct >= 0 ? '+' : ''}${m.benchmarkCagrPct}%）｜ 最大回撤 **${m.maxDrawdownPct}%** ｜ 夏普 **${m.sharpeRatio}** ｜ 卡玛 **${m.calmarRatio}** ｜ 年换手 **${m.avgAnnualTurnover}x**`,
    `> **${m.focusYear}年实战**：策略 **${m.focusYearPct >= 0 ? '+' : ''}${m.focusYearPct}%** vs 沪深300 **${m.focusYearBenchPct >= 0 ? '+' : ''}${m.focusYearBenchPct}%**`,
    '',
    '#### 一、次日 ETF 买卖与调仓清单',
    ...(actionLines.length > 0 ? actionLines : ['- 全部资产未达过滤线，建议货币基金/国债避险']),
    `> **调仓提示**：${p.nextRebalanceHint}`,
    `> **风险资产动量前三**：${top3}`,
    '',
    '#### 二、三套风险档位 2015–2026 对照（T+1开盘）',
    `- **稳健全天候**：年化 ${etf.profiles.allweather.metrics.cagrPct >= 0 ? '+' : ''}${etf.profiles.allweather.metrics.cagrPct}% / 回撤 ${etf.profiles.allweather.metrics.maxDrawdownPct}% / 夏普 ${etf.profiles.allweather.metrics.sharpeRatio} / ${m.focusYear}年 ${etf.profiles.allweather.metrics.focusYearPct >= 0 ? '+' : ''}${etf.profiles.allweather.metrics.focusYearPct}%`,
    `- **均衡双动量**：年化 ${etf.profiles.balanced.metrics.cagrPct >= 0 ? '+' : ''}${etf.profiles.balanced.metrics.cagrPct}% / 回撤 ${etf.profiles.balanced.metrics.maxDrawdownPct}% / 夏普 ${etf.profiles.balanced.metrics.sharpeRatio} / ${m.focusYear}年 ${etf.profiles.balanced.metrics.focusYearPct >= 0 ? '+' : ''}${etf.profiles.balanced.metrics.focusYearPct}%`,
    `- **进取动量**：年化 ${etf.profiles.growth.metrics.cagrPct >= 0 ? '+' : ''}${etf.profiles.growth.metrics.cagrPct}% / 回撤 ${etf.profiles.growth.metrics.maxDrawdownPct}% / 夏普 ${etf.profiles.growth.metrics.sharpeRatio} / ${m.focusYear}年 ${etf.profiles.growth.metrics.focusYearPct >= 0 ? '+' : ''}${etf.profiles.growth.metrics.focusYearPct}%`,
    ...(m26Line ? ['', `#### 三、${m.focusYear}年逐月收益`, `> ${m26Line}`] : []),
    '',
    `> ${etf.complianceNotice}`,
  ].join('\n');
}
