import type {
  EtfEquityPoint,
  EtfMonthlyReturn,
  EtfYearlyReturn,
  FactorIcSummary,
  FullMarketSnapshotSummary,
  StockAssetSignal,
  StockBacktestMetrics,
  StockFactorRanks,
  StockProfileKey,
  StockQuantPayload,
  StockStrategyResult,
  StockTradeRecord,
} from '../types/market';
import { calcAshareSideCost, getStockLimitPct } from './stockQuantEngine';

export interface FullMarketStockMeta {
  code: string;
  symbol: string;
  name: string;
  board: string;
  mktcapYi?: number;
  nmcYi?: number;
  pe?: number;
  pb?: number;
  turnoverRatioPct?: number;
  barsCount?: number;
}

export interface FullMarketEtfSeries {
  code: string;
  name: string;
  open: Float64Array;
  close: Float64Array;
  ok: Uint8Array;
}

export interface FullMarketLiveSnapshotMeta {
  liveTotalCount: number;
  capOver1000Yi: number;
  cap300To1000Yi: number;
  cap100To300Yi: number;
  cap50To100Yi: number;
  capUnder50Yi: number;
  sampleRule: string;
  medianDailyAmtYi: number;
  byCode?: Map<string, { mktcapYi?: number; pe?: number; pb?: number; name?: string }>;
}

export interface FullMarketPanel {
  dates: string[];
  nStock: number;
  nDays: number;
  bars: Float32Array; // planar [O, C, H, L, AMT, RC], each nStock * nDays
  stocks: FullMarketStockMeta[];
  bonds: FullMarketEtfSeries[]; // [511010.SH, 511260.SH, 511090.SH]
  benchmark: FullMarketEtfSeries; // 510300.SH
  gold?: FullMarketEtfSeries; // 518880.SH (optional defensive comparison)
  dataSource: StockQuantPayload['dataSource'];
  dataSourceNote: string;
  snapshotMeta?: FullMarketLiveSnapshotMeta;
}

type FactorKey =
  | 'ivol20'
  | 'neg_max20'
  | 'intraday_rev20'
  | 'resid_rev20'
  | 'neg_ma60'
  | 'pv_corr20'
  | 'amt_cv20'
  | 'low_amt20'
  | 'low_amt_spike'
  | 'neg_up_vol20';

type FactorWeights = Partial<Record<FactorKey, number>>;

interface StockFactorSnap {
  j: number;
  amt20: number;
  ivol20: number;
  neg_max20: number;
  intraday_rev20: number;
  resid_rev20: number;
  neg_ma60: number;
  pv_corr20: number;
  amt_cv20: number;
  low_amt20: number;
  low_amt_spike: number;
  neg_up_vol20: number;
  vol20: number;
  ret20: number;
  ret60: number;
  ma60: number;
  close: number;
}

interface TierConfig {
  key: StockProfileKey;
  label: string;
  tagline: string;
  rebal: number;
  tranches: number;
  topN: number;
  holdBuf: number;
  minAmt: number;
  minPrice: number;
  bucket: number;
  weights: FactorWeights;
  maWin: 10 | 15 | 20;
  targetVol: number; // annualized, >=0.90 disables vol throttling
  maxScale: number;
  panic4: number;
  brdEnter: number;
  brdHold: number;
  paramsSummary: string;
}

export const FULL_MARKET_WEIGHTS_IVOL: FactorWeights = {
  ivol20: 0.25,
  neg_max20: 0.15,
  intraday_rev20: 0.15,
  resid_rev20: 0.15,
  neg_ma60: 0.10,
  pv_corr20: 0.10,
  amt_cv20: 0.10,
};

export const FULL_MARKET_WEIGHTS_REVIV: FactorWeights = {
  ivol20: 0.18,
  resid_rev20: 0.22,
  intraday_rev20: 0.20,
  neg_ma60: 0.14,
  neg_max20: 0.10,
  pv_corr20: 0.08,
  amt_cv20: 0.08,
};

export const FULL_MARKET_TIER_CONFIGS: TierConfig[] = [
  {
    key: 'defensive',
    label: '稳健防守型（低回撤）',
    tagline: '7因子特质低波反转 + 3错峰子仓(15日) + 2.0x缓冲 + MA15护盾 + 22%目标波动(上限85%)',
    rebal: 15,
    tranches: 3,
    topN: 20,
    holdBuf: 2.0,
    minAmt: 2e7,
    minPrice: 2.0,
    bucket: 0.20,
    weights: FULL_MARKET_WEIGHTS_IVOL,
    maWin: 15,
    targetVol: 0.22,
    maxScale: 0.85,
    panic4: -0.05,
    brdEnter: 0.48,
    brdHold: 0.52,
    paramsSummary:
      '两阶段漏斗(日均成交额>=2000万/股价>=2元→最低20%流动桶) · 7因子等权评分 · 20股持仓(2.0x缓冲区降换手) · 15日调仓×3错峰子仓 · MA15+宽度迟滞护盾+波动率控仓(目标22%/上限85%)',
  },
  {
    key: 'balanced',
    label: '均衡主力型（高夏普）',
    tagline: '7因子特质低波反转 + 3错峰子仓(15日) + 2.0x缓冲 + MA15护盾 + 26%目标波动(上限100%)',
    rebal: 15,
    tranches: 3,
    topN: 20,
    holdBuf: 2.0,
    minAmt: 2e7,
    minPrice: 2.0,
    bucket: 0.20,
    weights: FULL_MARKET_WEIGHTS_IVOL,
    maWin: 15,
    targetVol: 0.26,
    maxScale: 1.0,
    panic4: -0.05,
    brdEnter: 0.48,
    brdHold: 0.52,
    paramsSummary:
      '两阶段漏斗(日均成交额>=2000万/股价>=2元→最低20%流动桶) · 7因子等权评分 · 20股持仓(2.0x缓冲区降换手) · 15日调仓×3错峰子仓 · MA15+宽度迟滞护盾+波动率控仓(目标26%/上限100%)',
  },
  {
    key: 'growth',
    label: '进取弹性型（高收益）',
    tagline: '残差反转增强7因子 + 3错峰子仓(15日) + 2.0x缓冲 + MA15迟滞护盾(无波动压制)',
    rebal: 15,
    tranches: 3,
    topN: 20,
    holdBuf: 2.0,
    minAmt: 2e7,
    minPrice: 2.0,
    bucket: 0.20,
    weights: FULL_MARKET_WEIGHTS_REVIV,
    maWin: 15,
    targetVol: 0.99,
    maxScale: 1.0,
    panic4: -0.05,
    brdEnter: 0.48,
    brdHold: 0.52,
    paramsSummary:
      '两阶段漏斗(日均成交额>=2000万/股价>=2元→最低20%流动桶) · 残差反转强化7因子 · 20股持仓(2.0x缓冲区降换手) · 15日调仓×3错峰子仓 · MA15+宽度迟滞护盾(无波动率压制)',
  },
];

const FACTOR_META: Array<{
  key: FactorKey;
  label: string;
  category: FactorIcSummary['category'];
}> = [
  { key: 'ivol20', label: '特质低波动 (-IVOL20)', category: '波动/反彩票' },
  { key: 'neg_up_vol20', label: '反上行高波 (-UpVol20)', category: '波动/反彩票' },
  { key: 'neg_max20', label: '反彩票效应 (-MAX20)', category: '波动/反彩票' },
  { key: 'low_amt20', label: '中小盘流动溢价 (-LogAmt20)', category: '规模/流动性' },
  { key: 'neg_ma60', label: '中期偏离回归 (-MA60偏离)', category: '反转/均值回归' },
  { key: 'intraday_rev20', label: '日内涨跌反转 (-Intra20)', category: '反转/均值回归' },
  { key: 'resid_rev20', label: '残差反转 (-ResidRev20)', category: '反转/均值回归' },
  { key: 'pv_corr20', label: '价量背离 (-PVCorr20)', category: '量价/换手' },
  { key: 'low_amt_spike', label: '反异常放量 (-Amt5/Amt60)', category: '量价/换手' },
  { key: 'amt_cv20', label: '换手稳定性 (-AmtCV20)', category: '量价/换手' },
];

const FACTOR_GETTERS: Record<FactorKey, (s: StockFactorSnap) => number> = {
  ivol20: (s) => s.ivol20,
  neg_max20: (s) => s.neg_max20,
  intraday_rev20: (s) => s.intraday_rev20,
  resid_rev20: (s) => s.resid_rev20,
  neg_ma60: (s) => s.neg_ma60,
  pv_corr20: (s) => s.pv_corr20,
  amt_cv20: (s) => s.amt_cv20,
  low_amt20: (s) => s.low_amt20,
  low_amt_spike: (s) => s.low_amt_spike,
  neg_up_vol20: (s) => s.neg_up_vol20,
};

/** Cross-sectional percentile ranks in [0, 1] (higher value -> higher rank). */
export function computeCrossSectionalRanks(values: number[]): number[] {
  const n = values.length;
  if (n === 0) return [];
  if (n === 1) return [0.5];
  const idx = Array.from({ length: n }, (_, i) => i);
  idx.sort((a, b) => values[a] - values[b]);
  const out = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && values[idx[j + 1]] === values[idx[i]]) j++;
    const avgRank = (i + j) / 2 / (n - 1);
    for (let k = i; k <= j; k++) out[idx[k]] = avgRank;
    i = j + 1;
  }
  return out;
}

/** Spearman rank correlation in [-1, 1]. */
export function computeSpearmanRankCorr(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 5) return 0;
  const ra = computeCrossSectionalRanks(a.slice(0, n));
  const rb = computeCrossSectionalRanks(b.slice(0, n));
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += ra[i];
    mb += rb[i];
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const xa = ra[i] - ma;
    const xb = rb[i] - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
}

export interface RiskShieldInput {
  prevInRiskOn: boolean;
  smIdx: number;
  smMa: number;
  smMa20: number;
  brd20: number;
  d4Ret: number;
  d3EwRet: number;
  ewRet1d: number;
  smVol20: number;
  ewVol20: number;
  panic4: number;
  brdEnter: number;
  brdHold: number;
  targetVol: number;
  maxScale: number;
}

/** Pure causal hysteresis risk shield: avoids whipsaw & cuts crashes promptly. */
export function evalFullMarketRiskShield(input: RiskShieldInput): {
  inRiskOn: boolean;
  targetScale: number;
} {
  let inRiskOn = input.prevInRiskOn;
  const panic =
    input.d4Ret < input.panic4 ||
    input.d3EwRet < input.panic4 * 0.9 ||
    input.ewRet1d < -0.032;

  if (panic) {
    inRiskOn = false;
  } else if (inRiskOn) {
    if (input.smIdx < input.smMa * 0.995 && input.brd20 < input.brdHold) {
      inRiskOn = false;
    } else if (input.smIdx < input.smMa20 * 0.99) {
      inRiskOn = false;
    }
  } else {
    if (input.smIdx > input.smMa * 1.005 && input.brd20 >= input.brdEnter) {
      inRiskOn = true;
    }
  }

  if (!inRiskOn) return { inRiskOn, targetScale: 0 };

  let sc = input.maxScale;
  if (input.targetVol < 0.9) {
    const dailyTarget = input.targetVol / Math.sqrt(243);
    const realized = Math.max(0.006, Math.max(input.smVol20, input.ewVol20));
    sc *= Math.min(1.0, dailyTarget / realized);
  }
  return {
    inRiskOn,
    targetScale: Math.max(0.25, Math.min(input.maxScale, sc)),
  };
}

function rollingMean(arr: Float64Array, n: number): Float64Array {
  const out = new Float64Array(arr.length);
  let s = 0;
  for (let t = 0; t < arr.length; t++) {
    s += arr[t];
    if (t >= n) s -= arr[t - n];
    out[t] = t >= n - 1 ? s / n : arr[t];
  }
  return out;
}

function rollingStd(arr: Float64Array, n: number): Float64Array {
  const out = new Float64Array(arr.length);
  for (let t = n; t < arr.length; t++) {
    let m = 0;
    for (let k = t - n + 1; k <= t; k++) m += arr[k];
    m /= n;
    let v = 0;
    for (let k = t - n + 1; k <= t; k++) v += (arr[k] - m) ** 2;
    out[t] = Math.sqrt(v / n);
  }
  return out;
}

function round2(v: number): number {
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

function calcNavStats(nav: Float64Array, startIdx: number, midIdx: number) {
  const T = nav.length;
  const yrs = Math.max(0.1, (T - 1 - startIdx) / 243);
  const base = Math.max(1e-9, nav[startIdx]);
  const end = Math.max(1e-9, nav[T - 1]);
  const cagrPct = (Math.pow(end / base, 1 / yrs) - 1) * 100;
  const totalReturnPct = (end / base - 1) * 100;

  let peak = base;
  let mdd = 0;
  let sR = 0;
  let sR2 = 0;
  let cnt = 0;
  for (let t = startIdx; t < T; t++) {
    if (nav[t] > peak) peak = nav[t];
    const dd = nav[t] / Math.max(1e-9, peak) - 1;
    if (dd < mdd) mdd = dd;
    if (t > startIdx) {
      const r = nav[t] / Math.max(1e-9, nav[t - 1]) - 1;
      sR += r;
      sR2 += r * r;
      cnt++;
    }
  }
  const meanR = cnt > 0 ? sR / cnt : 0;
  const volR = cnt > 0 ? Math.sqrt(Math.max(1e-12, sR2 / cnt - meanR * meanR)) : 0;
  const sharpeRatio = volR > 0 ? (meanR * 243 - 0.02) / (volR * Math.sqrt(243)) : 0;
  const maxDrawdownPct = mdd * 100;
  const calmarRatio = Math.abs(maxDrawdownPct) > 0.01 ? cagrPct / Math.abs(maxDrawdownPct) : 0;

  const isY = Math.max(0.1, (midIdx - startIdx) / 243);
  const oosY = Math.max(0.1, (T - 1 - midIdx) / 243);
  const isFirstHalfCagrPct = (Math.pow(Math.max(1e-9, nav[midIdx]) / base, 1 / isY) - 1) * 100;
  const oosSecondHalfCagrPct = (Math.pow(end / Math.max(1e-9, nav[midIdx]), 1 / oosY) - 1) * 100;

  let isPk = base;
  let isDd = 0;
  for (let t = startIdx; t <= midIdx; t++) {
    if (nav[t] > isPk) isPk = nav[t];
    isDd = Math.min(isDd, nav[t] / Math.max(1e-9, isPk) - 1);
  }
  let oosPk = nav[midIdx];
  let oosDd = 0;
  for (let t = midIdx; t < T; t++) {
    if (nav[t] > oosPk) oosPk = nav[t];
    oosDd = Math.min(oosDd, nav[t] / Math.max(1e-9, oosPk) - 1);
  }

  return {
    years: yrs,
    cagrPct,
    totalReturnPct,
    maxDrawdownPct,
    sharpeRatio,
    calmarRatio,
    isFirstHalfCagrPct,
    oosSecondHalfCagrPct,
    isFirstHalfDdPct: isDd * 100,
    oosSecondHalfDdPct: oosDd * 100,
  };
}

interface PhaseRunResult {
  nav: Float64Array;
  eqExp: Float64Array;
  bondExp: Float64Array;
  costTot: number;
  turnoverTot: number;
  blockedLimitUp: number;
  blockedLimitDown: number;
  blockedT1: number;
  blockedSuspended: number;
  closedTrades: StockTradeRecord[];
  latestHoldings: Map<number, { weightPct: number }>;
  latestBondWeightPct: number;
  latestTargetWeights: Map<number, number>;
  latestSignalDate: string;
  latestInRiskOn: boolean;
  latestTargetScale: number;
}

export function buildFullMarketQuantPayload(panel: FullMarketPanel): StockQuantPayload {
  const { dates, nStock, nDays: T, bars, stocks, bonds, benchmark, gold } = panel;
  const stride = nStock * T;
  const O = (j: number, t: number) => bars[0 * stride + j * T + t];
  const C = (j: number, t: number) => bars[1 * stride + j * T + t];
  const AMT = (j: number, t: number) => bars[4 * stride + j * T + t];
  const RC = (j: number, t: number) => bars[5 * stride + j * T + t];
  const codes = stocks.map((s) => s.code);

  // Precompute listedDays and prevCloseValid
  const listed = Array.from({ length: nStock }, () => new Uint16Array(T));
  const prevCloseValid = new Float32Array(stride);
  for (let j = 0; j < nStock; j++) {
    let cnt = 0;
    let last = 0;
    const base = j * T;
    for (let t = 0; t < T; t++) {
      prevCloseValid[base + t] = last;
      const c = C(j, t);
      if (c > 0) {
        cnt++;
        last = c;
      }
      listed[j][t] = cnt;
    }
  }

  const startIdxCandidate = dates.findIndex((d) => d >= '2015-01-05');
  const startIdx = Math.min(Math.max(125, startIdxCandidate >= 0 ? startIdxCandidate : 125), Math.max(0, T - 2));
  const midIdx = Math.floor((startIdx + T) / 2);

  // Causal equal-weight market index, small-cap index, and breadth
  const ewRet = new Float64Array(T);
  const ewIdx = new Float64Array(T);
  const smRet = new Float64Array(T);
  const smIdx = new Float64Array(T);
  const brd20 = new Float64Array(T);
  const brd60 = new Float64Array(T);
  const sumC20 = new Float64Array(T);
  const sumC60 = new Float64Array(T);
  const cntBrd = new Float64Array(T);
  const retSum = new Float64Array(T);
  const retCnt = new Float64Array(T);
  const smSum = new Float64Array(T);
  const smCnt = new Float64Array(T);

  for (let j = 0; j < nStock; j++) {
    let a20 = 0;
    let s20 = 0;
    let s60 = 0;
    let n20 = 0;
    let n60 = 0;
    let ptr = 0;
    const cH = new Float64Array(65);
    const aH = new Float64Array(25);
    for (let t = 0; t < T; t++) {
      const c = C(j, t);
      const p = t > 0 ? C(j, t - 1) : 0;
      const amt = AMT(j, t);
      if (c > 0) {
        const old20 = cH[(ptr - 20 + 65) % 65];
        const old60 = cH[(ptr - 60 + 65) % 65];
        const oldA = aH[(ptr - 20 + 25) % 25];
        cH[ptr % 65] = c;
        aH[ptr % 25] = amt;
        s20 += c;
        a20 += amt;
        n20++;
        if (n20 > 20) {
          s20 -= old20;
          a20 -= oldA;
        }
        s60 += c;
        n60++;
        if (n60 > 60) s60 -= old60;
        const ma20 = s20 / Math.min(20, n20);
        const ma60 = s60 / Math.min(60, n60);
        const avgA = a20 / Math.min(20, n20);
        if (listed[j][t] >= 65 && avgA >= 2e7 && RC(j, t) >= 2.5) {
          cntBrd[t]++;
          if (c > ma20) sumC20[t]++;
          if (c > ma60) sumC60[t]++;
          if (p > 0) {
            const r = c / p - 1;
            if (Math.abs(r) < 0.25) {
              retSum[t] += r;
              retCnt[t]++;
              if (avgA < 7e7) {
                smSum[t] += r;
                smCnt[t]++;
              }
            }
          }
        }
        ptr++;
      }
    }
  }

  ewIdx[0] = 1;
  smIdx[0] = 1;
  for (let t = 1; t < T; t++) {
    ewRet[t] = retCnt[t] > 0 ? retSum[t] / retCnt[t] : 0;
    smRet[t] = smCnt[t] > 0 ? smSum[t] / smCnt[t] : ewRet[t];
    ewIdx[t] = ewIdx[t - 1] * (1 + ewRet[t]);
    smIdx[t] = smIdx[t - 1] * (1 + smRet[t]);
    brd20[t] = cntBrd[t] > 0 ? sumC20[t] / cntBrd[t] : 0.5;
    brd60[t] = cntBrd[t] > 0 ? sumC60[t] / cntBrd[t] : 0.5;
  }

  const smMa10 = rollingMean(smIdx, 10);
  const smMa15 = rollingMean(smIdx, 15);
  const smMa20 = rollingMean(smIdx, 20);
  const ewVol20 = rollingStd(ewRet, 20);
  const smVol20 = rollingStd(smRet, 20);
  const goldMa20 = gold ? rollingMean(gold.close, 20) : new Float64Array(T);
  const goldMa60 = gold ? rollingMean(gold.close, 60) : new Float64Array(T);

  // Market return summary for 2025 & 2026 (real sampled universe)
  const calcUniverseYearStats = (year: string) => {
    const first = dates.findIndex((d) => d >= `${year}-01-01`);
    let last = -1;
    for (let k = T - 1; k >= 0; k--) {
      if (dates[k].startsWith(year)) {
        last = k;
        break;
      }
    }
    if (first <= 0 || last <= first) return { avg: 0, median: 0 };
    const rets: number[] = [];
    for (let j = 0; j < nStock; j++) {
      const c1 = C(j, first - 1) || C(j, first);
      const c2 = C(j, last);
      if (c1 > 0 && c2 > 0) {
        const r = (c2 / c1 - 1) * 100;
        if (Math.abs(r) < 500) rets.push(r);
      }
    }
    if (rets.length === 0) return { avg: 0, median: 0 };
    rets.sort((a, b) => a - b);
    const avg = rets.reduce((a, b) => a + b, 0) / rets.length;
    const median = rets[Math.floor(rets.length / 2)];
    return { avg: round2(avg), median: round2(median) };
  };
  const yr2025Univ = calcUniverseYearStats('2025');
  const yr2026Univ = calcUniverseYearStats('2026');

  // Snapshot extraction (memoized by day t)
  const snapCache = new Map<number, StockFactorSnap[]>();
  const extractDay = (t: number): StockFactorSnap[] => {
    const cached = snapCache.get(t);
    if (cached) return cached;
    const out: StockFactorSnap[] = [];
    for (let j = 0; j < nStock; j++) {
      if (listed[j][t] < 120) continue;
      if (C(j, t) <= 0 || RC(j, t) < 2.0 || AMT(j, t) <= 0) continue;
      const vc: number[] = [];
      const vo: number[] = [];
      const va: number[] = [];
      const vt: number[] = [];
      let sA5 = 0;
      let sA20 = 0;
      let sA60 = 0;
      for (let k = t; k >= 0 && vc.length < 61 && t - k < 80; k--) {
        const ck = C(j, k);
        const ak = AMT(j, k);
        if (ck > 0 && ak > 0) {
          vc.push(ck);
          vo.push(O(j, k) > 0 ? O(j, k) : ck);
          va.push(ak);
          vt.push(k);
          const idx = vc.length;
          if (idx <= 5) sA5 += ak;
          if (idx <= 20) sA20 += ak;
          if (idx <= 60) sA60 += ak;
        }
      }
      if (vc.length < 61) continue;
      const amt20 = sA20 / 20;
      if (amt20 < 2e7) continue;

      let maxR = -1e9;
      let sR = 0;
      let sR2 = 0;
      let sM = 0;
      let sM2 = 0;
      let sRM = 0;
      let sIntra = 0;
      let sUp2 = 0;
      let nUp = 0;
      let sC = 0;
      let sV = 0;
      let sC2 = 0;
      let sV2 = 0;
      let sCV = 0;
      let sA = 0;
      let sA2 = 0;
      const rets = new Float64Array(20);
      const mrts = new Float64Array(20);
      for (let i = 0; i < 20; i++) {
        const r = vc[i] / vc[i + 1] - 1;
        const mr = ewRet[vt[i]];
        rets[i] = r;
        mrts[i] = mr;
        if (r > maxR) maxR = r;
        if (r > 0) {
          sUp2 += r * r;
          nUp++;
        }
        sR += r;
        sR2 += r * r;
        sM += mr;
        sM2 += mr * mr;
        sRM += r * mr;
        sIntra += Math.log(vc[i] / vo[i]);
        const px = vc[i];
        const vol = va[i] / Math.max(0.01, RC(j, vt[i]));
        sC += px;
        sV += vol;
        sC2 += px * px;
        sV2 += vol * vol;
        sCV += px * vol;
        sA += va[i];
        sA2 += va[i] * va[i];
      }
      const mR = sR / 20;
      const stdR = Math.sqrt(Math.max(1e-12, sR2 / 20 - mR * mR));
      const mM = sM / 20;
      const beta = Math.max(
        -1,
        Math.min(3, (sRM / 20 - mR * mM) / Math.max(1e-10, sM2 / 20 - mM * mM))
      );
      let sE = 0;
      let sE2 = 0;
      let sResid = 0;
      for (let i = 0; i < 20; i++) {
        const e = rets[i] - beta * mrts[i];
        sE += e;
        sE2 += e * e;
        sResid += rets[i] - mrts[i];
      }
      const ivol = Math.sqrt(Math.max(1e-12, sE2 / 20 - (sE / 20) ** 2));
      const dPV = Math.sqrt(Math.max(1e-18, (sC2 - (sC * sC) / 20) * (sV2 - (sV * sV) / 20)));
      const pvCorr = dPV > 1e-12 ? (sCV - (sC * sV) / 20) / dPV : 0;
      const mA = sA / 20;
      const amtCv = Math.sqrt(Math.max(0, sA2 / 20 - mA * mA)) / (mA + 1);
      let sC60 = 0;
      for (let i = 0; i < 60; i++) sC60 += vc[i];
      const ma60 = sC60 / 60;

      out.push({
        j,
        amt20,
        ivol20: -ivol,
        neg_max20: -maxR,
        intraday_rev20: -sIntra,
        resid_rev20: -sResid,
        neg_ma60: -(vc[0] / ma60 - 1),
        pv_corr20: -pvCorr,
        amt_cv20: -amtCv,
        low_amt20: -Math.log(amt20),
        low_amt_spike: -Math.log((sA5 / 5 + 1) / (sA60 / 60 + 1)),
        neg_up_vol20: -(nUp > 0 ? Math.sqrt(sUp2 / nUp) : stdR),
        vol20: stdR,
        ret20: (vc[0] / vc[20] - 1) * 100,
        ret60: (vc[0] / vc[60] - 1) * 100,
        ma60,
        close: vc[0],
      });
    }
    snapCache.set(t, out);
    return out;
  };

  // Pre-cache snapshots every 2 trading days from startIdx (covers all offsets 0,2,4,6,8 and IC step=10)
  for (let t = startIdx; t < T - 1; t += 2) extractDay(t);
  extractDay(T - 1);

  // Compute genuine 12-year Rank IC table (non-overlapping 10d open->open)
  const factorIcTable: FactorIcSummary[] = [];
  if (T - startIdx > 30) {
    const icAll: Record<string, number[]> = {};
    const icIS: Record<string, number[]> = {};
    const icOOS: Record<string, number[]> = {};
    const icSm: Record<string, number[]> = {};
    const tbAll: Record<string, number[]> = {};
    FACTOR_META.forEach((f) => {
      icAll[f.key] = [];
      icIS[f.key] = [];
      icOOS[f.key] = [];
      icSm[f.key] = [];
      tbAll[f.key] = [];
    });

    for (let t = startIdx; t < T - 12; t += 10) {
      const pool = extractDay(t).filter((s) => s.amt20 >= 3e7 && RC(s.j, t) >= 2.5);
      const valid: Array<{ s: StockFactorSnap; fwd: number }> = [];
      for (const s of pool) {
        const o1 = O(s.j, t + 1);
        const o2 = O(s.j, t + 11);
        if (o1 > 0 && o2 > 0 && AMT(s.j, t + 1) > 0 && AMT(s.j, t + 11) > 0) {
          const f = o2 / o1 - 1;
          if (Math.abs(f) < 1.5) valid.push({ s, fwd: f });
        }
      }
      if (valid.length < 40) continue;
      const fwdArr = valid.map((v) => v.fwd);
      const sortedAmt = [...valid].sort((a, b) => a.s.amt20 - b.s.amt20);
      const sm = sortedAmt.slice(0, Math.floor(sortedAmt.length * 0.4));
      const smFwd = sm.map((v) => v.fwd);

      for (const fm of FACTOR_META) {
        const getter = FACTOR_GETTERS[fm.key];
        const fArr = valid.map((v) => getter(v.s));
        const ic = computeSpearmanRankCorr(fArr, fwdArr);
        icAll[fm.key].push(ic);
        if (t < midIdx) icIS[fm.key].push(ic);
        else icOOS[fm.key].push(ic);

        icSm[fm.key].push(
          computeSpearmanRankCorr(
            sm.map((v) => getter(v.s)),
            smFwd
          )
        );

        const pairs = valid.map((v, idx) => ({ x: fArr[idx], y: v.fwd })).sort((a, b) => a.x - b.x);
        const d = Math.max(5, Math.floor(pairs.length * 0.1));
        let lo = 0;
        let hi = 0;
        for (let i = 0; i < d; i++) lo += pairs[i].y;
        for (let i = pairs.length - d; i < pairs.length; i++) hi += pairs[i].y;
        tbAll[fm.key].push((hi - lo) / d);
      }
    }

    const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
    const std = (a: number[]) => {
      if (a.length < 2) return 1;
      const m = avg(a);
      return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length);
    };

    for (const fm of FACTOR_META) {
      const m = avg(icAll[fm.key]);
      const sd = std(icAll[fm.key]);
      factorIcTable.push({
        key: fm.key,
        label: fm.label,
        category: fm.category,
        rankIcPct: round2(m * 100),
        icir: round2(m / Math.max(1e-6, sd)),
        isIcPct: round2(avg(icIS[fm.key]) * 100),
        oosIcPct: round2(avg(icOOS[fm.key]) * 100),
        small40IcPct: round2(avg(icSm[fm.key]) * 100),
        longShortAnnPct: round2(avg(tbAll[fm.key]) * 24.3 * 100),
        weightBalancedPct: Math.round((FULL_MARKET_WEIGHTS_IVOL[fm.key] || 0) * 100),
        weightGrowthPct: Math.round((FULL_MARKET_WEIGHTS_REVIV[fm.key] || 0) * 100),
      });
    }
    factorIcTable.sort((a, b) => b.rankIcPct - a.rankIcPct);
  }

  const scorePool = (pool: StockFactorSnap[], weights: FactorWeights) => {
    const n = pool.length;
    const totals = new Float64Array(n);
    const rankByKey: Partial<Record<FactorKey, number[]>> = {};
    let ws = 0;
    for (const [kRaw, w] of Object.entries(weights)) {
      if (!w) continue;
      const k = kRaw as FactorKey;
      ws += w;
      const ranks = computeCrossSectionalRanks(pool.map(FACTOR_GETTERS[k]));
      rankByKey[k] = ranks;
      for (let i = 0; i < n; i++) totals[i] += w * ranks[i];
    }
    const map = new Map<number, { score: number; snap: StockFactorSnap; ranks: StockFactorRanks }>();
    for (let i = 0; i < n; i++) {
      const s = pool[i];
      map.set(s.j, {
        score: ws > 0 ? totals[i] / ws : 0.5,
        snap: s,
        ranks: {
          ivol20: round2((rankByKey.ivol20?.[i] ?? 0.5) * 100),
          negMax20: round2((rankByKey.neg_max20?.[i] ?? 0.5) * 100),
          intradayRev20: round2((rankByKey.intraday_rev20?.[i] ?? 0.5) * 100),
          residRev20: round2((rankByKey.resid_rev20?.[i] ?? 0.5) * 100),
          negMa60: round2((rankByKey.neg_ma60?.[i] ?? 0.5) * 100),
          pvCorr20: round2((rankByKey.pv_corr20?.[i] ?? 0.5) * 100),
          amtCv20: round2((rankByKey.amt_cv20?.[i] ?? 0.5) * 100),
        },
      });
    }
    return map;
  };

  const isBuyLocked = (j: number, t: number) => {
    const p = prevCloseValid[j * T + t];
    const o = O(j, t);
    return p <= 0 || o <= 0 || o >= p * (1 + getStockLimitPct(codes[j], dates[t]) - 0.004);
  };
  const isSellLocked = (j: number, t: number) => {
    const p = prevCloseValid[j * T + t];
    const o = O(j, t);
    return p <= 0 || o <= 0 || o <= p * (1 - getStockLimitPct(codes[j], dates[t]) + 0.004);
  };

  const runSinglePhase = (
    cfg: TierConfig,
    offset: number,
    opts?: { cashOnly?: boolean; highCostStress?: boolean; defGold?: boolean; recordTrades?: boolean; minAmtOverride?: number; bucketOverride?: number; disableShield?: boolean }
  ): PhaseRunResult => {
    const nav = new Float64Array(T);
    const eqExp = new Float64Array(T);
    const bondExp = new Float64Array(T);
    let cash = 1.0;
    let equity = 1.0;
    let curScale = 1.0;
    let inRiskOn = true;
    let costTot = 0;
    let turnoverTot = 0;
    let blockedLimitUp = 0;
    let blockedLimitDown = 0;
    let blockedT1 = 0;
    let blockedSuspended = 0;

    const minAmt = opts?.minAmtOverride ?? cfg.minAmt;
    const bucket = opts?.bucketOverride ?? cfg.bucket;
    const highCostStress = Boolean(opts?.highCostStress);
    const stockH = new Map<number, { sh: number; buyT: number; entryDate: string; entryPx: number }>();
    const bondH = bonds.map(() => 0);
    let goldSh = 0;
    const closedTrades: StockTradeRecord[] = [];
    const smMa = cfg.maWin === 10 ? smMa10 : cfg.maWin === 15 ? smMa15 : smMa20;

    let pendingStock: Map<number, number> | null = null;
    let pendingScale: number | null = null;
    let latestTargetWeights = new Map<number, number>();
    let latestSignalDate = dates[startIdx];
    let latestTargetScale = 1.0;

    const pickTargets = (t: number) => {
      const basePool = extractDay(t);
      let pool = basePool.filter((s) => s.amt20 >= minAmt && RC(s.j, t) >= cfg.minPrice);
      if (bucket < 1 && pool.length > 60) {
        pool = [...pool].sort((a, b) => a.amt20 - b.amt20).slice(0, Math.floor(pool.length * bucket));
      }
      const scMap = scorePool(pool, cfg.weights);
      const ranked = Array.from(scMap.entries()).sort((a, b) => b[1].score - a[1].score);
      const bufRank = Math.floor(cfg.topN * cfg.holdBuf);
      const keep = new Set<number>();
      for (let i = 0; i < Math.min(bufRank, ranked.length); i++) {
        if (stockH.has(ranked[i][0])) keep.add(ranked[i][0]);
      }
      const picked: number[] = [];
      for (const r of ranked) {
        if (picked.length >= cfg.topN) break;
        if (keep.has(r[0])) picked.push(r[0]);
      }
      for (const r of ranked) {
        if (picked.length >= cfg.topN) break;
        if (!keep.has(r[0])) picked.push(r[0]);
      }
      const nw = new Map<number, number>();
      picked.forEach((j) => nw.set(j, 1 / picked.length));
      return nw;
    };

    for (let t = startIdx; t < T; t++) {
      const dt = dates[t];
      if (pendingStock !== null || pendingScale !== null) {
        const targetScale = pendingScale !== null ? pendingScale : curScale;
        let navOpen = cash;
        for (const [j, h] of stockH) {
          const px = O(j, t) > 0 && AMT(j, t) > 0 ? O(j, t) : prevCloseValid[j * T + t] || h.entryPx;
          navOpen += h.sh * px;
        }
        for (let bi = 0; bi < bonds.length; bi++) {
          navOpen += bondH[bi] * (bonds[bi].open[t] || bonds[bi].close[t]);
        }
        if (gold && goldSh > 0) navOpen += goldSh * (gold.open[t] || gold.close[t]);

        const desired = new Map<number, number>();
        if (pendingStock !== null) {
          for (const [j, w] of pendingStock) desired.set(j, navOpen * targetScale * w);
        } else {
          let curSt = 0;
          for (const [j, h] of stockH) {
            const px = O(j, t) > 0 && AMT(j, t) > 0 ? O(j, t) : prevCloseValid[j * T + t] || h.entryPx;
            curSt += h.sh * px;
          }
          if (curSt > 0 && targetScale > 0) {
            const ratio = (navOpen * targetScale) / curSt;
            for (const [j, h] of stockH) {
              const px = O(j, t) > 0 && AMT(j, t) > 0 ? O(j, t) : prevCloseValid[j * T + t] || h.entryPx;
              desired.set(j, h.sh * px * ratio);
            }
          }
        }

        if (targetScale > curScale || pendingStock !== null) {
          for (let bi = 0; bi < bonds.length; bi++) {
            if (bondH[bi] > 0 && bonds[bi].open[t] > 0) {
              const v = bondH[bi] * bonds[bi].open[t];
              const c = v * 0.0001;
              cash += v - c;
              costTot += c;
              bondH[bi] = 0;
            }
          }
          if (gold && goldSh > 0 && gold.open[t] > 0) {
            const v = goldSh * gold.open[t];
            const c = v * 0.0003;
            cash += v - c;
            costTot += c;
            goldSh = 0;
          }
        }

        // Sells first (strict T+1 + limit-down + suspension check + real A-share stamp duty)
        const sellFee = calcAshareSideCost(false, false, dt, highCostStress);
        for (const [j, h] of Array.from(stockH.entries())) {
          const des = desired.get(j) || 0;
          const px = O(j, t);
          if (px <= 0 || AMT(j, t) <= 0) {
            if (des < h.sh * (prevCloseValid[j * T + t] || h.entryPx) - navOpen * 0.005) blockedSuspended++;
            continue;
          }
          const curV = h.sh * px;
          if (des < curV - navOpen * 0.005) {
            if (h.buyT >= t) {
              blockedT1++;
              continue;
            }
            if (isSellLocked(j, t)) {
              blockedLimitDown++;
              continue;
            }
            const sellV = Math.min(curV, curV - des);
            const c = sellV * sellFee;
            cash += sellV - c;
            costTot += c;
            turnoverTot += sellV / Math.max(1e-6, navOpen);
            const isFullExit = des <= navOpen * 0.004 || sellV >= curV * 0.995;
            if (isFullExit) {
              if (opts?.recordTrades) {
                closedTrades.push({
                  entryDate: h.entryDate,
                  exitDate: dt,
                  code: codes[j],
                  name: stocks[j].name,
                  sector: stocks[j].board,
                  holdingDays: Math.max(1, t - h.buyT),
                  returnPct: round2(((px * (1 - sellFee)) / h.entryPx - 1) * 100),
                  exitReason: targetScale <= 0.05 ? '风险护盾清仓' : '因子排名跌出缓冲区',
                });
              }
              stockH.delete(j);
            } else {
              h.sh -= sellV / px;
            }
          }
        }

        // Buys second (strict limit-up + suspension check + real A-share commission & slippage)
        const buyFee = calcAshareSideCost(false, true, dt, highCostStress);
        for (const [j, des] of desired.entries()) {
          if (des <= navOpen * 0.004) continue;
          const px = O(j, t);
          if (px <= 0 || AMT(j, t) <= 0) {
            blockedSuspended++;
            continue;
          }
          const cur = stockH.get(j);
          const curV = cur ? cur.sh * px : 0;
          if (des > curV + navOpen * 0.005) {
            if (isBuyLocked(j, t)) {
              blockedLimitUp++;
              continue;
            }
            const spend = Math.min(des - curV, cash / (1 + buyFee));
            if (spend > navOpen * 0.004) {
              const c = spend * buyFee;
              cash -= spend + c;
              costTot += c;
              turnoverTot += spend / Math.max(1e-6, navOpen);
              const addSh = spend / px;
              if (cur) {
                cur.entryPx = (cur.entryPx * cur.sh + px * addSh) / (cur.sh + addSh);
                cur.sh += addSh;
                cur.buyT = t;
              } else {
                stockH.set(j, { sh: addSh, buyT: t, entryDate: dt, entryPx: px });
              }
            }
          }
        }

        // Defensive sleeve (3 Treasury bond ETFs; optional Gold ETF only for reference comparison)
        if (!opts?.cashOnly && cash > navOpen * 0.01) {
          if (opts?.defGold && gold && t > 0 && gold.ok[t - 1] && gold.close[t - 1] > goldMa20[t - 1] && gold.open[t] > 0) {
            const use = cash * (gold.close[t - 1] > goldMa60[t - 1] ? 0.35 : 0.2);
            const c = use * 0.0003;
            goldSh += (use - c) / gold.open[t];
            cash -= use;
            costTot += c;
          }
          const avail: number[] = [];
          for (let bi = 0; bi < bonds.length; bi++) {
            if (t > 0 && bonds[bi].ok[t - 1] && bonds[bi].open[t] > 0) avail.push(bi);
          }
          if (avail.length > 0 && cash > navOpen * 0.01) {
            const bi = avail[avail.length - 1]; // prefer 30Y->10Y->5Y when live
            const c = cash * 0.0001;
            bondH[bi] += (cash - c) / bonds[bi].open[t];
            costTot += c;
            cash = 0;
          }
        }

        curScale = targetScale;
        pendingStock = null;
        pendingScale = null;
      }

      // Mark-to-close
      let stVal = 0;
      for (const [j, h] of stockH) {
        const px = C(j, t) > 0 ? C(j, t) : prevCloseValid[j * T + t] || h.entryPx;
        stVal += h.sh * px;
      }
      let bdVal = gold && goldSh > 0 ? goldSh * gold.close[t] : 0;
      for (let bi = 0; bi < bonds.length; bi++) bdVal += bondH[bi] * bonds[bi].close[t];
      equity = cash + stVal + bdVal;
      nav[t] = equity;
      eqExp[t] = equity > 0 ? (stVal / equity) * 100 : 0;
      bondExp[t] = equity > 0 ? (bdVal / equity) * 100 : 0;

      // Signal generation at close[t] -> execute at open[t+1]
      const shieldRes: { inRiskOn: boolean; targetScale: number } = opts?.disableShield
        ? { inRiskOn: true, targetScale: cfg.maxScale }
        : evalFullMarketRiskShield({
            prevInRiskOn: inRiskOn,
            smIdx: smIdx[t],
            smMa: smMa[t],
            smMa20: smMa20[t],
            brd20: brd20[t],
            d4Ret: smIdx[t] / Math.max(1e-9, smIdx[Math.max(0, t - 4)]) - 1,
            d3EwRet: ewIdx[t] / Math.max(1e-9, ewIdx[Math.max(0, t - 3)]) - 1,
            ewRet1d: ewRet[t],
            smVol20: smVol20[t],
            ewVol20: ewVol20[t],
            panic4: cfg.panic4,
            brdEnter: cfg.brdEnter,
            brdHold: cfg.brdHold,
            targetVol: cfg.targetVol,
            maxScale: cfg.maxScale,
          });
      inRiskOn = shieldRes.inRiskOn;
      const ds = shieldRes.targetScale;

      const isRebal = (t - startIdx) % cfg.rebal === offset;
      if (isRebal && ds > 0.05) {
        const nw = pickTargets(t);
        pendingStock = nw;
        pendingScale = ds;
        latestTargetWeights = nw;
        latestSignalDate = dt;
        latestTargetScale = ds;
      } else if (isRebal && ds <= 0.05) {
        pendingStock = new Map();
        pendingScale = 0;
        latestTargetWeights = new Map();
        latestSignalDate = dt;
        latestTargetScale = 0;
      } else if (Math.abs(ds - curScale) >= 0.22 || (ds === 0 && curScale > 0)) {
        pendingScale = ds;
        latestTargetScale = ds;
        if (ds > 0 && stockH.size === 0) {
          const nw = pickTargets(t);
          pendingStock = nw;
          latestTargetWeights = nw;
          latestSignalDate = dt;
        }
      }
    }

    const latestHoldings = new Map<number, { weightPct: number }>();
    const lastT = T - 1;
    let totalEnd = cash;
    for (const [j, h] of stockH) {
      totalEnd += h.sh * (C(j, lastT) > 0 ? C(j, lastT) : prevCloseValid[j * T + lastT] || h.entryPx);
    }
    let bdEnd = 0;
    for (let bi = 0; bi < bonds.length; bi++) bdEnd += bondH[bi] * bonds[bi].close[lastT];
    totalEnd += bdEnd;
    for (const [j, h] of stockH) {
      const px = C(j, lastT) > 0 ? C(j, lastT) : prevCloseValid[j * T + lastT] || h.entryPx;
      latestHoldings.set(j, { weightPct: totalEnd > 0 ? ((h.sh * px) / totalEnd) * 100 : 0 });
    }

    return {
      nav,
      eqExp,
      bondExp,
      costTot,
      turnoverTot,
      blockedLimitUp,
      blockedLimitDown,
      blockedT1,
      blockedSuspended,
      closedTrades,
      latestHoldings,
      latestBondWeightPct: totalEnd > 0 ? (bdEnd / totalEnd) * 100 : 0,
      latestTargetWeights,
      latestSignalDate,
      latestInRiskOn: inRiskOn,
      latestTargetScale,
    };
  };

  // Precompute benchmark stats
  const benchBase = Math.max(1e-9, benchmark.close[startIdx]);
  const benchNorm = new Float64Array(T);
  for (let t = startIdx; t < T; t++) benchNorm[t] = benchmark.close[t] / benchBase;
  const benchStats = calcNavStats(benchNorm, startIdx, midIdx);

  // Latest-day full-market factor cross-section for UI monitoring
  const latestT = T - 1;
  const latestPoolAll = extractDay(latestT);
  const latestSmall20Pool = [...latestPoolAll]
    .sort((a, b) => a.amt20 - b.amt20)
    .slice(0, Math.floor(latestPoolAll.length * 0.2));
  const latestSmall20ScoredIvol = scorePool(latestSmall20Pool, FULL_MARKET_WEIGHTS_IVOL);
  const latestSmall20ScoredReviv = scorePool(latestSmall20Pool, FULL_MARKET_WEIGHTS_REVIV);
  const latestAllScoredIvol = scorePool(latestPoolAll, FULL_MARKET_WEIGHTS_IVOL);

  const buildYearMonthly = (nav: Float64Array, focusYear: string) => {
    const yearsSet = Array.from(new Set(dates.slice(startIdx).map((d) => d.slice(0, 4))));
    const yearlyReturns: EtfYearlyReturn[] = yearsSet.map((yr) => {
      const i1 = dates.findIndex((d) => d >= `${yr}-01-01`);
      let i2 = T - 1;
      for (let k = T - 1; k >= 0; k--) {
        if (dates[k].startsWith(yr)) {
          i2 = k;
          break;
        }
      }
      const p = i1 > startIdx ? i1 - 1 : startIdx;
      const sPct = (nav[i2] / Math.max(1e-9, nav[p]) - 1) * 100;
      const bPct = (benchNorm[i2] / Math.max(1e-9, benchNorm[p]) - 1) * 100;
      return {
        year: yr,
        strategyPct: round2(sPct),
        benchmarkPct: round2(bPct),
        excessPct: round2(sPct - bPct),
      };
    });

    const monthlyFocusYear: EtfMonthlyReturn[] = [];
    for (let m = 1; m <= 12; m++) {
      const mm = String(m).padStart(2, '0');
      const i1 = dates.findIndex((d) => d >= `${focusYear}-${mm}-01`);
      let i2 = -1;
      for (let k = T - 1; k >= 0; k--) {
        if (dates[k].startsWith(`${focusYear}-${mm}`)) {
          i2 = k;
          break;
        }
      }
      if (i1 < 0 || i2 < i1) continue;
      const p = i1 > startIdx ? i1 - 1 : startIdx;
      const sPct = (nav[i2] / Math.max(1e-9, nav[p]) - 1) * 100;
      const bPct = (benchNorm[i2] / Math.max(1e-9, benchNorm[p]) - 1) * 100;
      monthlyFocusYear.push({
        month: `${focusYear}-${mm}`,
        label: `${m}月`,
        strategyPct: round2(sPct),
        benchmarkPct: round2(bPct),
        excessPct: round2(sPct - bPct),
        topHolding: sPct === 0 && bPct !== 0 ? '国债防御' : '全市场多因子篮子',
      });
    }

    const rngRet = (d1: string, d2: string) => {
      const i1 = dates.findIndex((d) => d >= d1);
      let i2 = -1;
      for (let k = T - 1; k >= 0; k--) {
        if (dates[k] <= d2) {
          i2 = k;
          break;
        }
      }
      if (i1 < 0 || i2 < i1) return 0;
      const p = i1 > startIdx ? i1 - 1 : startIdx;
      return round2((nav[i2] / Math.max(1e-9, nav[p]) - 1) * 100);
    };

    const focusYearRow = yearlyReturns.find((y) => y.year === focusYear);
    return {
      yearlyReturns,
      monthlyFocusYear,
      focusYearPct: focusYearRow?.strategyPct ?? 0,
      focusYearBenchPct: focusYearRow?.benchmarkPct ?? 0,
      focusYearH1Pct: rngRet(`${focusYear}-01-01`, `${focusYear}-06-30`),
      focusYearH2Pct: rngRet(`${focusYear}-07-01`, `${focusYear}-12-31`),
    };
  };

  const focusYear = dates[T - 1]?.slice(0, 4) || '2026';
  const profiles = {} as Record<StockProfileKey, StockStrategyResult>;

  const runBlended = (
    cfg: TierConfig,
    opts?: { cashOnly?: boolean; highCostStress?: boolean; defGold?: boolean; minAmtOverride?: number; bucketOverride?: number; disableShield?: boolean }
  ) => {
    const nav = new Float64Array(T);
    const eqExp = new Float64Array(T);
    const bondExp = new Float64Array(T);
    let costTot = 0;
    let turnoverTot = 0;
    let bUp = 0;
    let bDown = 0;
    let bT1 = 0;
    let bSusp = 0;
    const runs: PhaseRunResult[] = [];
    for (let tr = 0; tr < cfg.tranches; tr++) {
      const off = Math.floor((tr * cfg.rebal) / cfg.tranches);
      const r = runSinglePhase(cfg, off, { ...opts, recordTrades: tr === 0 });
      runs.push(r);
      for (let t = startIdx; t < T; t++) {
        nav[t] += r.nav[t] / cfg.tranches;
        eqExp[t] += r.eqExp[t] / cfg.tranches;
        bondExp[t] += r.bondExp[t] / cfg.tranches;
      }
      costTot += r.costTot / cfg.tranches;
      turnoverTot += r.turnoverTot / cfg.tranches;
      bUp += r.blockedLimitUp / cfg.tranches;
      bDown += r.blockedLimitDown / cfg.tranches;
      bT1 += r.blockedT1 / cfg.tranches;
      bSusp += r.blockedSuspended / cfg.tranches;
    }
    return { nav, eqExp, bondExp, costTot, turnoverTot, bUp, bDown, bT1, bSusp, runs };
  };

  for (const cfg of FULL_MARKET_TIER_CONFIGS) {
    const main = runBlended(cfg);
    const cashOnly = runBlended(cfg, { cashOnly: true });
    const highCost = runBlended(cfg, { highCostStress: true }); // exact 0.40% total round-trip!
    const st = calcNavStats(main.nav, startIdx, midIdx);
    const cashSt = calcNavStats(cashOnly.nav, startIdx, midIdx);
    const hiSt = calcNavStats(highCost.nav, startIdx, midIdx);

    // 5-phase robustness across single offsets 0, 2, 4, 6, 8
    const phaseOffsets = [0, 2, 4, 6, 8];
    const phaseCagrs: number[] = [];
    const phaseDds: number[] = [];
    for (const off of phaseOffsets) {
      const pr = runSinglePhase(cfg, off);
      const pst = calcNavStats(pr.nav, startIdx, midIdx);
      phaseCagrs.push(pst.cagrPct);
      phaseDds.push(pst.maxDrawdownPct);
    }
    const phaseAvgCagrPct = phaseCagrs.reduce((a, b) => a + b, 0) / phaseCagrs.length;
    const phaseAvgMaxDdPct = phaseDds.reduce((a, b) => a + b, 0) / phaseDds.length;
    const phaseWorstMaxDdPct = Math.min(...phaseDds);

    const { yearlyReturns, monthlyFocusYear, focusYearPct, focusYearBenchPct, focusYearH1Pct, focusYearH2Pct } =
      buildYearMonthly(main.nav, focusYear);

    const trades = main.runs[0].closedTrades;
    const wins = trades.filter((t) => t.returnPct > 0);
    const sumWin = wins.reduce((s, t) => s + t.returnPct, 0);
    const sumLoss = trades.filter((t) => t.returnPct < 0).reduce((s, t) => s + Math.abs(t.returnPct), 0);
    const avgHold = trades.length ? trades.reduce((s, t) => s + t.holdingDays, 0) / trades.length : 0;

    // Sample equity curve down to ~220-260 points for smooth SVG rendering
    const step = Math.max(1, Math.floor((T - startIdx) / 240));
    const equityCurve: EtfEquityPoint[] = [];
    let pk = main.nav[startIdx];
    for (let t = startIdx; t < T; t++) {
      if (main.nav[t] > pk) pk = main.nav[t];
      if ((t - startIdx) % step === 0 || t === T - 1) {
        equityCurve.push({
          date: dates[t],
          strategyNav: round2(main.nav[t]),
          benchmarkNav: round2(benchNorm[t]),
          drawdownPct: round2((main.nav[t] / Math.max(1e-9, pk) - 1) * 100),
          riskWeightPct: round2(main.eqExp[t]),
          bondWeightPct: round2(main.bondExp[t]),
        });
      }
    }

    // Aggregate current/target holdings across staggered tranches
    const curWMap = new Map<number, number>();
    const tgtWMap = new Map<number, number>();
    let avgBondW = 0;
    let anyRiskOn = false;
    let avgTgtScale = 0;
    for (const r of main.runs) {
      avgBondW += r.latestBondWeightPct / cfg.tranches;
      avgTgtScale += r.latestTargetScale / cfg.tranches;
      if (r.latestInRiskOn) anyRiskOn = true;
      for (const [j, h] of r.latestHoldings) {
        curWMap.set(j, (curWMap.get(j) || 0) + h.weightPct / cfg.tranches);
      }
      for (const [j, w] of r.latestTargetWeights) {
        tgtWMap.set(j, (tgtWMap.get(j) || 0) + ((w * r.latestTargetScale * 100) / cfg.tranches));
      }
    }

    const latestScoredMap = cfg.key === 'growth' ? latestSmall20ScoredReviv : latestSmall20ScoredIvol;
    const snapLive = panel.snapshotMeta?.byCode;

    const toAssetSignal = (j: number): StockAssetSignal => {
      const m = stocks[j];
      const live = snapLive?.get(m.code);
      const bucketEntry = latestScoredMap.get(j);
      const allEntry = latestAllScoredIvol.get(j);
      const entry = bucketEntry || allEntry;
      const curW = round2(curWMap.get(j) || 0);
      const tgtW = round2(tgtWMap.get(j) || 0);
      const delta = round2(tgtW - curW);
      const c = C(j, latestT) > 0 ? C(j, latestT) : prevCloseValid[j * T + latestT];
      const prevC = prevCloseValid[j * T + latestT];
      const pct1d = prevC > 0 && c > 0 ? ((c / prevC - 1) * 100) : 0;
      const isSusp = AMT(j, latestT) <= 0;
      const aboveMa60 = entry ? entry.snap.close > entry.snap.ma60 : false;
      let status: StockAssetSignal['status'] = '均线下方';
      if (isSusp) status = '停牌';
      else if (tgtW > 0.1) status = '入选持仓';
      else if (bucketEntry) status = '趋势合格';
      else if (listed[j][latestT] < 120) status = '新股观察';

      let action: StockAssetSignal['action'] = '观察';
      if (tgtW > 0.1 && curW < 0.1) action = '买入';
      else if (delta > 0.8) action = '加仓';
      else if (tgtW < 0.1 && curW > 0.1) action = '卖出换出';
      else if (delta < -0.8) action = '减仓';
      else if (curW > 0.1) action = '持有不动';

      return {
        code: m.code,
        name: live?.name || m.name,
        sector: m.board,
        styleTag: bucketEntry ? 'growth' : 'quality',
        board: m.board,
        mktcapYi: live?.mktcapYi ?? m.mktcapYi,
        pe: live?.pe ?? m.pe,
        pb: live?.pb ?? m.pb,
        amt20Yi: entry ? round2(entry.snap.amt20 / 1e8) : undefined,
        factorRanks: entry?.ranks,
        close: round2(RC(j, latestT) > 0 ? RC(j, latestT) : c),
        pctChange1d: round2(pct1d),
        ret20dPct: entry ? round2(entry.snap.ret20) : 0,
        ret60dPct: entry ? round2(entry.snap.ret60) : 0,
        olsMomentumPct: entry ? round2(entry.ranks.ivol20) : 0, // repurposed display for IVOL percentile when factorRanks present
        rSquared: entry ? round2(entry.ranks.residRev20 / 100) : 0,
        compositeScore: entry ? round2(entry.score * 100) : 0,
        annVolPct: entry ? round2(entry.snap.vol20 * Math.sqrt(243) * 100) : 0,
        ma60: entry ? round2(entry.snap.ma60) : 0,
        aboveMa60,
        limitPct: round2(getStockLimitPct(m.code, dates[latestT]) * 100),
        status,
        action,
        currentWeightPct: curW,
        targetWeightPct: tgtW,
        deltaWeightPct: delta,
        reason:
          tgtW > 0.1
            ? `流动桶综合${entry ? (entry.score * 100).toFixed(1) : '--'}分 · 特质低波${entry?.ranks.ivol20.toFixed(0) ?? '--'}%分位`
            : bucketEntry
              ? `流动桶候选 · 评分${(bucketEntry.score * 100).toFixed(1)}`
              : '非当前20%小微流动桶',
      };
    };

    // Active actions (all held or target stocks + Treasury bond defense slice)
    const activeIdx = new Set<number>([...curWMap.keys(), ...tgtWMap.keys()]);
    const activeActions: StockAssetSignal[] = Array.from(activeIdx)
      .map(toAssetSignal)
      .sort((a, b) => b.targetWeightPct - a.targetWeightPct || b.currentWeightPct - a.currentWeightPct);

    const tgtBondPct = round2(Math.max(0, 100 - avgTgtScale * 100));
    if (avgBondW > 0.5 || tgtBondPct > 0.5) {
      const liveBond = bonds[bonds.length - 1];
      activeActions.push({
        code: liveBond.code,
        name: liveBond.name,
        sector: '国债防御',
        styleTag: 'bond',
        isBond: true,
        board: '债券ETF',
        close: round2(liveBond.close[latestT]),
        pctChange1d:
          latestT > 0 && liveBond.close[latestT - 1] > 0
            ? round2((liveBond.close[latestT] / liveBond.close[latestT - 1] - 1) * 100)
            : 0,
        ret20dPct:
          latestT >= 20 && liveBond.close[latestT - 20] > 0
            ? round2((liveBond.close[latestT] / liveBond.close[latestT - 20] - 1) * 100)
            : 0,
        ret60dPct:
          latestT >= 60 && liveBond.close[latestT - 60] > 0
            ? round2((liveBond.close[latestT] / liveBond.close[latestT - 60] - 1) * 100)
            : 0,
        olsMomentumPct: 0,
        rSquared: 0,
        compositeScore: 100,
        annVolPct: 0,
        ma60: 0,
        aboveMa60: true,
        limitPct: 10,
        status: '国债防御',
        action: tgtBondPct > avgBondW + 1 ? '买入' : tgtBondPct < avgBondW - 1 ? '卖出换出' : '持有不动',
        currentWeightPct: round2(avgBondW),
        targetWeightPct: tgtBondPct,
        deltaWeightPct: round2(tgtBondPct - avgBondW),
        reason: anyRiskOn ? '波动率控仓/剩余现金停泊国债ETF' : 'MA护盾触发防守，全额避险国债ETF',
      });
    }

    // Monitor table: all active + top 120 in small-cap 20% bucket + 40 largest-cap stocks across all boards
    const topSmallIdx = Array.from(latestScoredMap.entries())
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, 120)
      .map((x) => x[0]);
    const bigCapIdx = stocks
      .map((s, idx) => ({ idx, cap: s.mktcapYi || 0 }))
      .sort((a, b) => b.cap - a.cap)
      .slice(0, 40)
      .map((x) => x.idx);
    const monitorSet = new Set<number>([...activeIdx, ...topSmallIdx, ...bigCapIdx]);
    const universeTable: StockAssetSignal[] = Array.from(monitorSet)
      .map(toAssetSignal)
      .sort((a, b) => b.targetWeightPct - a.targetWeightPct || b.compositeScore - a.compositeScore);

    const metrics: StockBacktestMetrics = {
      startDate: dates[startIdx],
      endDate: dates[latestT],
      tradingDays: T - startIdx,
      years: round2(st.years),
      cagrPct: round2(st.cagrPct),
      highCostCagrPct: round2(hiSt.cagrPct),
      cashOnlyCagrPct: round2(cashSt.cagrPct),
      cashOnlyMaxDdPct: round2(cashSt.maxDrawdownPct),
      totalReturnPct: round2(st.totalReturnPct),
      maxDrawdownPct: round2(st.maxDrawdownPct),
      sharpeRatio: round2(st.sharpeRatio),
      calmarRatio: round2(st.calmarRatio),
      phaseAvgCagrPct: round2(phaseAvgCagrPct),
      phaseAvgMaxDdPct: round2(phaseAvgMaxDdPct),
      phaseWorstMaxDdPct: round2(phaseWorstMaxDdPct),
      phaseCount: phaseOffsets.length,
      tradeCount: trades.length,
      winCount: wins.length,
      winRatePct: trades.length ? round2((wins.length / trades.length) * 100) : 0,
      profitFactor: sumLoss > 0 ? round2(sumWin / sumLoss) : 0,
      avgHoldingDays: round2(avgHold),
      avgAnnualTurnover: round2(main.turnoverTot / st.years),
      totalCostPct: round2((main.costTot / Math.max(1e-6, main.nav[startIdx])) * 100),
      blockedLimitUpCount: Math.round(main.bUp),
      blockedLimitDownCount: Math.round(main.bDown),
      blockedT1Count: Math.round(main.bT1),
      blockedSuspendedCount: Math.round(main.bSusp),
      benchmarkCagrPct: round2(benchStats.cagrPct),
      benchmarkTotalPct: round2(benchStats.totalReturnPct),
      benchmarkMaxDrawdownPct: round2(benchStats.maxDrawdownPct),
      excessCagrPct: round2(st.cagrPct - benchStats.cagrPct),
      isFirstHalfCagrPct: round2(st.isFirstHalfCagrPct),
      oosSecondHalfCagrPct: round2(st.oosSecondHalfCagrPct),
      isFirstHalfDdPct: round2(st.isFirstHalfDdPct),
      oosSecondHalfDdPct: round2(st.oosSecondHalfDdPct),
      focusYear,
      focusYearPct,
      focusYearH1Pct,
      focusYearH2Pct,
      focusYearBenchPct,
      positiveYearsCount: yearlyReturns.filter((y) => y.strategyPct > 0).length,
      yearlyReturns,
      monthlyFocusYear,
    };

    const eqNow = round2(main.eqExp[latestT]);
    const bdNow = round2(main.bondExp[latestT]);
    const regimeStatus: StockStrategyResult['regimeStatus'] =
      eqNow >= 65 ? '风险进攻' : eqNow >= 25 ? '均衡配置' : '防守避险';

    profiles[cfg.key] = {
      key: cfg.key,
      label: cfg.label,
      tagline: cfg.tagline,
      paramsSummary: cfg.paramsSummary,
      rebalanceDate: main.runs[0].latestSignalDate,
      nextRebalanceHint: '3个5日错峰子仓轮流于收盘后生成信号，次日开盘价T+1撮合执行；日度护盾每日收盘检查',
      regimeStatus,
      equityExposurePct: eqNow,
      bondExposurePct: bdNow,
      breadthAboveMa60Pct: round2(brd60[latestT] * 100),
      summary: `${cfg.label}在全市场${nStock}只无偏分层样本(代表${panel.snapshotMeta?.liveTotalCount || 5031}只实时非ST A股)上实测年化${metrics.cagrPct.toFixed(2)}%、最大回撤${metrics.maxDrawdownPct.toFixed(2)}%、夏普${metrics.sharpeRatio.toFixed(2)}，${focusYear}年收益${focusYearPct >= 0 ? '+' : ''}${focusYearPct.toFixed(2)}%。`,
      costNote:
        '实盘撮合严格按A股股票成本扣减：历史印花税(2023-08-28前卖出0.10%，其后0.05%) + 双边佣金0.025% + 单边滑点0.08%(正常双边约0.26%–0.31%RT)；高成本压测按0.40%RT(买0.15%/卖0.25%)。涨停禁买、跌停禁卖、T+1锁仓、停牌顺延全部生效。',
      metrics,
      activeActions,
      universeTable,
      equityCurve,
      recentTrades: trades.slice(-30).reverse(),
    };
  }

  // Honest ablations & optional gold-defensive comparison
  const balCfg = FULL_MARKET_TIER_CONFIGS[1];
  const defCfg = FULL_MARKET_TIER_CONFIGS[0];
  const grwCfg = FULL_MARKET_TIER_CONFIGS[2];
  const noSmallRes = runBlended(balCfg, { minAmtOverride: 1e8, bucketOverride: 1.0 });
  const unhedgedRes = runBlended(balCfg, { disableShield: true });
  const noSmallSt = calcNavStats(noSmallRes.nav, startIdx, midIdx);
  const unhedgedSt = calcNavStats(unhedgedRes.nav, startIdx, midIdx);
  const goldDefRes = gold ? runBlended(defCfg, { defGold: true }) : null;
  const goldGrwRes = gold ? runBlended(grwCfg, { defGold: true }) : null;
  const goldDefSt = goldDefRes ? calcNavStats(goldDefRes.nav, startIdx, midIdx) : null;
  const goldGrwSt = goldGrwRes ? calcNavStats(goldGrwRes.nav, startIdx, midIdx) : null;

  const boardCounts: Record<string, number> = {};
  for (const s of stocks) boardCounts[s.board] = (boardCounts[s.board] || 0) + 1;

  const fullMarketMeta: FullMarketSnapshotSummary = {
    liveTotalCount: panel.snapshotMeta?.liveTotalCount ?? nStock,
    sampledBacktestCount: nStock,
    sampleRule: panel.snapshotMeta?.sampleRule ?? '全市场非ST沪深A股按代码等距1/5无偏分层抽样',
    capOver1000Yi: panel.snapshotMeta?.capOver1000Yi ?? 0,
    cap300To1000Yi: panel.snapshotMeta?.cap300To1000Yi ?? 0,
    cap100To300Yi: panel.snapshotMeta?.cap100To300Yi ?? 0,
    cap50To100Yi: panel.snapshotMeta?.cap50To100Yi ?? 0,
    capUnder50Yi: panel.snapshotMeta?.capUnder50Yi ?? 0,
    boardCounts,
    medianDailyAmtYi: panel.snapshotMeta?.medianDailyAmtYi ?? 0.77,
    universeAvgRet2025Pct: yr2025Univ.avg,
    universeAvgRet2026Pct: yr2026Univ.avg,
    universeMedianRet2026Pct: yr2026Univ.median,
    noSmallCapAblationCagrPct: round2(noSmallSt.cagrPct),
    noSmallCapAblationDdPct: round2(noSmallSt.maxDrawdownPct),
    pureUnhedgedCagrPct: round2(unhedgedSt.cagrPct),
    pureUnhedgedDdPct: round2(unhedgedSt.maxDrawdownPct),
    goldHedgeDefCagrPct: goldDefSt ? round2(goldDefSt.cagrPct) : 0,
    goldHedgeDefDdPct: goldDefSt ? round2(goldDefSt.maxDrawdownPct) : 0,
    goldHedgeGrwCagrPct: goldGrwSt ? round2(goldGrwSt.cagrPct) : 0,
    goldHedgeGrwDdPct: goldGrwSt ? round2(goldGrwSt.maxDrawdownPct) : 0,
    legacy56Note: '已弃用旧版56只主观蓝筹池；新版改为全市场5,031只实时快照 + 999只12年无偏分层抽样全量选股。',
  };

  return {
    tradeDate: dates[latestT],
    dataSource: panel.dataSource,
    dataSourceNote: panel.dataSourceNote,
    engineMode: 'full_market_multifactor',
    liveUniverseCount: fullMarketMeta.liveTotalCount,
    stockUniverseCount: nStock,
    bondUniverseCount: bonds.length,
    commonStartDate: dates[startIdx],
    commonEndDate: dates[latestT],
    commonDays: T - startIdx,
    defaultProfile: 'balanced',
    researchLimitsNote: `诚实边界说明：本策略基于全市场${fullMarketMeta.liveTotalCount}只非ST沪深A股中按代码1/5无偏抽样的${nStock}只样本(覆盖主板/创业板/科创板全大小盘)进行2015–${focusYear}严格因果回测，按真实A股印花税(0.10%/0.05%)+佣金0.025%+滑点0.08%扣费(约0.26%–0.31%RT)，绝无未来函数，也未在历史回测中使用当前PE/PB。免费数据源仍不含2015–2025已退市股票及历史PIT财报。在纯日线量价+国债ETF真实摩擦约束下，稳健/均衡/进取分别达到${profiles.defensive.metrics.cagrPct.toFixed(1)}%/${profiles.defensive.metrics.maxDrawdownPct.toFixed(1)}%、${profiles.balanced.metrics.cagrPct.toFixed(1)}%/${profiles.balanced.metrics.maxDrawdownPct.toFixed(1)}%、${profiles.growth.metrics.cagrPct.toFixed(1)}%/${profiles.growth.metrics.maxDrawdownPct.toFixed(1)}%；“30%+且回撤<15%”需分钟/L2或PIT基本面多源数据，不做过拟合伪造。`,
    factorIcTable,
    fullMarketMeta,
    profiles,
    complianceNotice: '本页面仅为全市场量化研究与历史回测模拟，不构成投资建议；严禁进入抖音公开图文/海报及对外短文案。',
  };
}

export function buildFullMarketDingTalkMarkdown(
  payload: StockQuantPayload,
  key: StockProfileKey = payload.defaultProfile
): string {
  const p = payload.profiles[key] || payload.profiles.balanced;
  const m = p.metrics;
  const topTargets = p.activeActions
    .filter((a) => !a.isBond && a.targetWeightPct > 0.1)
    .slice(0, 8)
    .map(
      (a) =>
        `- ${a.name}(${a.code}/${a.board || a.sector}) 目标${a.targetWeightPct.toFixed(1)}% · 评分${a.compositeScore.toFixed(1)}`
    )
    .join('\n');

  return [
    `### 全市场股票量化 · ${p.label}（${payload.tradeDate}）`,
    `> 覆盖：${payload.liveUniverseCount || payload.stockUniverseCount}只实时A股 / ${payload.stockUniverseCount}只12年无偏抽样 + ${payload.bondUniverseCount}只国债防御`,
    `- **状态**：${p.regimeStatus} | 股票 ${p.equityExposurePct.toFixed(1)}% / 国债 ${p.bondExposurePct.toFixed(1)}%`,
    `- **12年实测**：年化 ${m.cagrPct.toFixed(2)}% | 回撤 ${m.maxDrawdownPct.toFixed(2)}% | 夏普 ${m.sharpeRatio.toFixed(2)} | ${m.focusYear}年 ${m.focusYearPct >= 0 ? '+' : ''}${m.focusYearPct.toFixed(2)}%`,
    `- **稳健性**：5相位均值 ${m.phaseAvgCagrPct.toFixed(1)}% | IS ${m.isFirstHalfCagrPct.toFixed(1)}% / OOS ${m.oosSecondHalfCagrPct.toFixed(1)}% | 0.4%RT压测 ${m.highCostCagrPct.toFixed(2)}%`,
    '',
    '**目标持仓前8（严格T+1次日开盘撮合）**',
    topTargets || '- 当前风险护盾触发，全部停泊国债防御ETF',
    '',
    `> *${payload.complianceNotice}*`,
  ].join('\n');
}
