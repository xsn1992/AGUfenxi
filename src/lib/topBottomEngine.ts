import type {
  HistoricalBar,
  IndexRaw,
  IndexTopBottomAnalysis,
  MarketSentimentOverall,
  PricePositionZone,
  TopBottomPayload,
  TopBottomStage,
  TopBottomTechnicals,
} from '../types/market';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round(v: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

export function computeSMA(values: number[], period: number): number | null {
  if (values.length < period || period <= 0) return null;
  let sum = 0;
  for (let i = values.length - period; i < values.length; i++) sum += values[i];
  return sum / period;
}

export function computeEMASeries(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out = new Array<number>(values.length);
  out[0] = values[0];
  for (let i = 1; i < values.length; i++) {
    out[i] = values[i] * k + out[i - 1] * (1 - k);
  }
  return out;
}

export function computeRSI(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  const rs = avgGain / avgLoss;
  return clamp(100 - 100 / (1 + rs), 0, 100);
}

export function computeBollinger(
  closes: number[],
  period = 20,
  mult = 2
): { upper: number; mid: number; lower: number; percentB: number } {
  const n = Math.min(closes.length, period);
  if (n === 0) return { upper: 0, mid: 0, lower: 0, percentB: 0.5 };
  const slice = closes.slice(-n);
  const mid = slice.reduce((a, b) => a + b, 0) / n;
  const variance = slice.reduce((a, b) => a + (b - mid) ** 2, 0) / n;
  const std = Math.sqrt(variance);
  const upper = mid + mult * std;
  const lower = mid - mult * std;
  const last = closes[closes.length - 1];
  const width = upper - lower;
  const percentB = width > 0 ? (last - lower) / width : 0.5;
  return { upper, mid, lower, percentB };
}

export function computeMACD(closes: number[]): {
  dif: number;
  dea: number;
  hist: number;
  signal: TopBottomTechnicals['macdSignal'];
  signalLabel: string;
} {
  if (closes.length < 3) {
    return { dif: 0, dea: 0, hist: 0, signal: 'bull_expand', signalLabel: '数据偏短' };
  }
  const ema12 = computeEMASeries(closes, 12);
  const ema26 = computeEMASeries(closes, 26);
  const difSeries = ema12.map((v, i) => v - ema26[i]);
  const deaSeries = computeEMASeries(difSeries, 9);
  const last = closes.length - 1;
  const dif = difSeries[last];
  const dea = deaSeries[last];
  const hist = (dif - dea) * 2;
  const prevHist = (difSeries[last - 1] - deaSeries[last - 1]) * 2;

  let signal: TopBottomTechnicals['macdSignal'] = 'bear_expand';
  let signalLabel = '绿柱运行';
  if (hist >= 0 && prevHist < 0) {
    signal = 'golden_turn';
    signalLabel = '水下/零轴金叉';
  } else if (hist >= 0) {
    signal = 'bull_expand';
    signalLabel = hist >= prevHist ? '红柱放大' : '红柱收敛';
  } else if (hist < 0 && prevHist >= 0) {
    signal = 'death_turn';
    signalLabel = '高位/零轴死叉';
  } else {
    signal = 'bear_expand';
    signalLabel = hist > prevHist ? '绿柱缩短' : '绿柱放大';
  }
  return { dif, dea, hist, signal, signalLabel };
}

export function computeATR(bars: HistoricalBar[], period = 14): number {
  if (bars.length < 2) {
    const last = bars[bars.length - 1];
    return last ? Math.max(last.high - last.low, last.close * 0.01) : 1;
  }
  const trs: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const cur = bars[i];
    const prevClose = bars[i - 1].close;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prevClose),
      Math.abs(cur.low - prevClose)
    );
    trs.push(tr);
  }
  const slice = trs.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

export function computeVolumePriceMetrics(
  bars: HistoricalBar[],
  lastPrice: number,
  pctChange: number,
  pricePercentile: number
): {
  volMa5Yi: number;
  volMa20Yi: number;
  volRatioToday: number;
  volRatio5v20: number;
  vwap20: number;
  obvDivergence: TopBottomTechnicals['obvDivergence'];
  obvDivergenceLabel: string;
  volumePriceState: TopBottomTechnicals['volumePriceState'];
  volumePriceLabel: string;
  volumePriceRiskScore: number;
} {
  // Use turnoverYi when populated, falling back to volume so unit tests with volume-only bars work too
  const hasTurnover = bars.some((b) => b.turnoverYi > 0);
  const vols = bars.map((b) => (hasTurnover ? Math.max(0, b.turnoverYi) : Math.max(0, b.volume)));
  const lastVol = vols[vols.length - 1] ?? 0;

  const volMa5Raw = computeSMA(vols, Math.min(5, Math.max(1, vols.length))) ?? lastVol;
  const volMa20Raw = computeSMA(vols, Math.min(20, Math.max(1, vols.length))) ?? (volMa5Raw || 1);
  const safeMa20 = volMa20Raw > 0 ? volMa20Raw : 1;

  const volRatioToday = round(lastVol / safeMa20, 2);
  const volRatio5v20 = round(volMa5Raw / safeMa20, 2);

  // 20-day Volume-Weighted Average Price (量价成本重心)
  const wSlice = bars.slice(-20);
  let pvSum = 0;
  let vSum = 0;
  for (const b of wSlice) {
    const w = hasTurnover ? Math.max(0, b.turnoverYi) : Math.max(0, b.volume);
    pvSum += b.close * w;
    vSum += w;
  }
  const vwap20 = vSum > 0 ? round(pvSum / vSum, 2) : round(lastPrice, 2);

  // Cumulative OBV series for divergence detection (last 10 trading days vs prior)
  const obv: number[] = [];
  let running = 0;
  for (let i = 0; i < bars.length; i++) {
    if (i === 0) {
      running = 0;
    } else if (bars[i].close > bars[i - 1].close) {
      running += vols[i];
    } else if (bars[i].close < bars[i - 1].close) {
      running -= vols[i];
    }
    obv.push(running);
  }

  let obvDivergence: TopBottomTechnicals['obvDivergence'] = 'neutral';
  let obvDivergenceLabel = '量能同步';
  let pct10 = pctChange;
  if (bars.length >= 12) {
    const look = Math.min(10, bars.length - 1);
    const oldClose = bars[bars.length - 1 - look].close || lastPrice;
    pct10 = ((lastPrice - oldClose) / oldClose) * 100;
    const obvNow = obv[obv.length - 1];
    const obvPrev = obv[obv.length - 1 - look];
    const avgVolWindow = safeMa20 * look;
    const obvDeltaNorm = avgVolWindow > 0 ? (obvNow - obvPrev) / avgVolWindow : 0;

    if (pct10 <= -1.5 && obvDeltaNorm >= 0.08) {
      obvDivergence = 'bull_div';
      obvDivergenceLabel = '量价底背离';
    } else if (pct10 >= 1.8 && obvDeltaNorm <= -0.08) {
      obvDivergence = 'bear_div';
      obvDivergenceLabel = '量价顶背离';
    } else if (pct10 > 1.2 && obvDeltaNorm > 0.15) {
      obvDivergence = 'aligned_up';
      obvDivergenceLabel = '量增价涨';
    } else if (pct10 < -1.2 && obvDeltaNorm < -0.15) {
      obvDivergence = 'aligned_down';
      obvDivergenceLabel = '量价齐弱';
    }
  }

  // Classify daily volume-price state
  let pct5 = pctChange;
  if (bars.length >= 6) {
    const prev5 = bars[bars.length - 6].close || lastPrice;
    pct5 = ((lastPrice - prev5) / prev5) * 100;
  }
  const isHighVol = volRatioToday >= 1.2;
  const isLowVol = volRatioToday <= 0.85;
  const lastBar = bars[bars.length - 1];
  const upperShadow =
    lastBar && lastBar.high > lastBar.low
      ? (lastBar.high - Math.max(lastBar.open, lastBar.close)) / (lastBar.high - lastBar.low)
      : 0;

  let volumePriceState: TopBottomTechnicals['volumePriceState'] = 'balanced';
  let volumePriceLabel = '量价平稳';
  if (pricePercentile >= 62 && isHighVol && (pctChange <= 0.35 || upperShadow >= 0.45)) {
    volumePriceState = 'vol_stall';
    volumePriceLabel = '放量滞涨';
  } else if (pctChange >= 0.45 && isHighVol) {
    volumePriceState = 'vol_up';
    volumePriceLabel = '放量上攻';
  } else if ((pctChange >= 0.4 || pct5 >= 1.8) && (isLowVol || volRatio5v20 <= 0.88)) {
    volumePriceState = 'shrink_up';
    volumePriceLabel = '缩量上攻';
  } else if (pctChange <= -0.55 && isHighVol) {
    volumePriceState = 'vol_down';
    volumePriceLabel = '放量下挫';
  } else if (pctChange <= 0.1 && (isLowVol || volRatio5v20 <= 0.88)) {
    volumePriceState = 'shrink_down';
    volumePriceLabel = pricePercentile <= 35 ? '地量蓄势' : '缩量回调';
  }

  // Composite volume-price risk score (0 = bottom absorption / low-vol base, 100 = top distribution / divergence)
  let vpRisk = 50;
  if (obvDivergence === 'bear_div') vpRisk += 22;
  else if (obvDivergence === 'bull_div') vpRisk -= 22;

  if (volumePriceState === 'vol_stall') vpRisk += 22;
  else if (volumePriceState === 'shrink_up') vpRisk += 14;
  else if (volumePriceState === 'vol_up') {
    vpRisk += pricePercentile >= 72 ? 12 : -12; // low-level breakout bullish vs high-level climax
  } else if (volumePriceState === 'shrink_down') {
    vpRisk -= pricePercentile <= 40 ? 18 : 6;
  } else if (volumePriceState === 'vol_down') {
    vpRisk += pricePercentile <= 30 ? -10 : 12; // capitulation near lows vs breakdown near highs
  }

  // Distance relative to 20-day volume-weighted cost anchor
  if (vwap20 > 0) {
    const vwapBiasPct = ((lastPrice - vwap20) / vwap20) * 100;
    vpRisk += clamp(vwapBiasPct * 3.2, -14, 14);
  }

  return {
    volMa5Yi: round(volMa5Raw, 1),
    volMa20Yi: round(volMa20Raw, 1),
    volRatioToday,
    volRatio5v20,
    vwap20,
    obvDivergence,
    obvDivergenceLabel,
    volumePriceState,
    volumePriceLabel,
    volumePriceRiskScore: Math.round(clamp(vpRisk, 5, 95)),
  };
}

export function classifyTopBottomStage(riskScore: number): {
  stage: TopBottomStage;
  label: string;
} {
  if (riskScore <= 24) return { stage: 'deep_bottom', label: '底部超跌区' };
  if (riskScore <= 42) return { stage: 'accumulation', label: '偏低蓄势区' };
  if (riskScore <= 60) return { stage: 'balanced', label: '中枢震荡区' };
  if (riskScore <= 77) return { stage: 'distribution', label: '偏高兑现区' };
  return { stage: 'top_alert', label: '顶部警惕区' };
}

function formatBand(centerPct: number): string {
  const lo = Math.max(0, Math.round((centerPct - 5) / 5) * 5);
  const hi = Math.min(95, lo + 15);
  return `${lo}% - ${hi}%`;
}

export function buildPositionZones(
  lastPrice: number,
  tech: TopBottomTechnicals
): { zones: PricePositionZone[]; bottomAnchor: number; topAnchor: number } {
  const atr = Math.max(tech.atr14, lastPrice * 0.01);
  // Build strictly ordered, market-realistic price boundaries using Bollinger Bands, MA20/60 & ATR
  const maRef = tech.ma60 ? Math.min(tech.ma20, tech.ma60) : tech.ma20;
  const maTop = tech.ma60 ? Math.max(tech.ma20, tech.ma60) : tech.ma20;

  const rawDeep = Math.min(tech.bollLower - atr * 0.4, tech.rangeLow * 1.005);
  const rawAccum = Math.min(tech.bollLower + atr * 0.35, maRef - atr * 0.45);
  const rawDist = Math.max(tech.bollUpper - atr * 0.35, maTop + atr * 0.45);
  const rawTop = Math.max(tech.bollUpper + atr * 0.4, tech.rangeHigh * 0.995);

  // Enforce strict monotonic separation >= 0.9% of price so zones never overlap or invert
  const minGap = Math.max(lastPrice * 0.009, atr * 0.55);
  const p2 = round(clamp(rawAccum, lastPrice * 0.82, lastPrice * 0.995), 0);
  const p1 = round(Math.min(rawDeep, p2 - minGap), 0);
  const p3 = round(clamp(rawDist, Math.max(p2 + minGap * 1.5, lastPrice * 1.005), lastPrice * 1.22), 0);
  const p4 = round(Math.max(rawTop, p3 + minGap), 0);

  const zonesRaw: Omit<PricePositionZone, 'isCurrent'>[] = [
    {
      id: 'top_alert',
      label: '顶部防守区',
      actionLabel: '分批止盈',
      minPrice: p4,
      maxPrice: round(p4 + atr * 2.5, 0),
      rangeText: `≥ ${p4}`,
      targetTotalPct: 10,
      stepActionPct: -20,
      tone: 'sell',
      note: '高于布林上轨或前高密集成交区，追高盈亏比偏低，宜逐步兑现利润。',
    },
    {
      id: 'distribution',
      label: '偏高减仓区',
      actionLabel: '逢高减配',
      minPrice: p3,
      maxPrice: p4,
      rangeText: `${p3} - ${p4}`,
      targetTotalPct: 30,
      stepActionPct: -20,
      tone: 'trim',
      note: '触及阶段压力带与布林上轨附近，反弹无量时优先降低高弹性仓位。',
    },
    {
      id: 'balanced',
      label: '中枢底仓区',
      actionLabel: '持有轮动',
      minPrice: p2,
      maxPrice: p3,
      rangeText: `${p2} - ${p3}`,
      targetTotalPct: 50,
      stepActionPct: 0,
      tone: 'hold',
      note: '围绕 MA20/MA60 中枢运行，保留半仓底仓做主线高抛低吸。',
    },
    {
      id: 'accumulation',
      label: '左侧低吸区',
      actionLabel: '分批加仓',
      minPrice: p1,
      maxPrice: p2,
      rangeText: `${p1} - ${p2}`,
      targetTotalPct: 70,
      stepActionPct: 20,
      tone: 'buy',
      note: '回踩布林下轨与均线下方支撑区，结合缩量企稳信号分 2 笔吸纳。',
    },
    {
      id: 'deep_bottom',
      label: '底部重仓区',
      actionLabel: '积极配置',
      minPrice: round(Math.max(0, p1 - atr * 2.5), 0),
      maxPrice: p1,
      rangeText: `≤ ${p1}`,
      targetTotalPct: 90,
      stepActionPct: 20,
      tone: 'buy_strong',
      note: '接近区间极值下沿与情绪冰点共振带，适合分批提升至高仓位中长线布局。',
    },
  ];

  let matchedIdx = 2; // balanced fallback
  if (lastPrice >= p4) matchedIdx = 0;
  else if (lastPrice >= p3) matchedIdx = 1;
  else if (lastPrice >= p2) matchedIdx = 2;
  else if (lastPrice >= p1) matchedIdx = 3;
  else matchedIdx = 4;

  const zones: PricePositionZone[] = zonesRaw.map((z, i) => ({
    ...z,
    isCurrent: i === matchedIdx,
  }));

  return { zones, bottomAnchor: p2, topAnchor: p3 };
}

export function analyzeIndexTopBottom(
  index: IndexRaw,
  marketSentimentScore: number
): IndexTopBottomAnalysis {
  const bars = [...(index.history || [])];
  // Ensure the latest live close is represented in series
  const closes = bars.map((b) => b.close);
  if (closes.length === 0) {
    closes.push(index.lastPrice);
  } else {
    closes[closes.length - 1] = index.lastPrice;
  }

  const ma5 = round(computeSMA(closes, 5) ?? index.lastPrice, 2);
  const ma10 = round(computeSMA(closes, 10) ?? index.lastPrice, 2);
  const ma20 = round(computeSMA(closes, 20) ?? index.lastPrice, 2);
  const ma60Raw = computeSMA(closes, 60);
  const ma60 = ma60Raw !== null ? round(ma60Raw, 2) : null;
  const bias20Pct = ma20 > 0 ? round(((index.lastPrice - ma20) / ma20) * 100, 2) : 0;
  const bias60Pct = ma60 && ma60 > 0 ? round(((index.lastPrice - ma60) / ma60) * 100, 2) : null;
  const rsi14 = round(computeRSI(closes, 14), 1);
  const bb = computeBollinger(closes, 20, 2);
  const macd = computeMACD(closes);
  const atr14 = round(computeATR(bars, 14), 2);

  const windowBars = bars.slice(-60);
  const lows = windowBars.map((b) => (b.low > 0 ? b.low : b.close));
  const highs = windowBars.map((b) => (b.high > 0 ? b.high : b.close));
  const rangeLow = round(lows.length > 0 ? Math.min(...lows, index.lowPrice || index.lastPrice) : index.lastPrice * 0.94, 2);
  const rangeHigh = round(highs.length > 0 ? Math.max(...highs, index.highPrice || index.lastPrice) : index.lastPrice * 1.06, 2);
  const span = rangeHigh - rangeLow;
  const pricePercentile = span > 0 ? round(clamp(((index.lastPrice - rangeLow) / span) * 100, 0, 100), 1) : 50;

  const barsWithLive = bars.map((b, i) =>
    i === bars.length - 1
      ? {
          ...b,
          close: index.lastPrice,
          turnoverYi: index.turnoverYi > 0 ? index.turnoverYi : b.turnoverYi,
        }
      : b
  );
  const vp = computeVolumePriceMetrics(barsWithLive, index.lastPrice, index.pctChange, pricePercentile);

  const technicals: TopBottomTechnicals = {
    barsUsed: bars.length,
    ma5,
    ma10,
    ma20,
    ma60,
    bias20Pct,
    bias60Pct,
    rsi14,
    bollUpper: round(bb.upper, 2),
    bollMid: round(bb.mid, 2),
    bollLower: round(bb.lower, 2),
    bollPercentB: round(bb.percentB, 2),
    macdDif: round(macd.dif, 2),
    macdDea: round(macd.dea, 2),
    macdHist: round(macd.hist, 2),
    macdSignal: macd.signal,
    macdSignalLabel: macd.signalLabel,
    atr14,
    rangeLow,
    rangeHigh,
    pricePercentile,
    volMa5Yi: vp.volMa5Yi,
    volMa20Yi: vp.volMa20Yi,
    volRatioToday: vp.volRatioToday,
    volRatio5v20: vp.volRatio5v20,
    vwap20: vp.vwap20,
    obvDivergence: vp.obvDivergence,
    obvDivergenceLabel: vp.obvDivergenceLabel,
    volumePriceState: vp.volumePriceState,
    volumePriceLabel: vp.volumePriceLabel,
    volumePriceRiskScore: vp.volumePriceRiskScore,
  };

  // Weighted Risk-Position Score (0 = Extreme Bottom, 100 = Extreme Top) — fused with Volume-Price (15%)
  const pctComponent = pricePercentile; // 20%
  const biasRef = bias60Pct !== null ? bias20Pct * 0.55 + bias60Pct * 0.45 : bias20Pct;
  const biasComponent = clamp(50 + biasRef * 6.5, 0, 100); // 18%
  const rsiComponent = clamp((rsi14 - 20) * (100 / 60), 0, 100); // 18% (RSI 20->0, 50->50, 80->100)
  const bollComponent = clamp(bb.percentB * 100, 0, 100); // 12%
  const vpComponent = vp.volumePriceRiskScore; // 15% (量价共振/背离与VWAP重心)
  const macdComponent =
    macd.signal === 'golden_turn'
      ? 38
      : macd.signal === 'death_turn'
        ? 68
        : macd.signal === 'bull_expand'
          ? 60
          : 36; // 9%
  const sentimentComponent = clamp(marketSentimentScore, 0, 100); // 8%

  const riskPositionScore = Math.round(
    clamp(
      pctComponent * 0.2 +
        biasComponent * 0.18 +
        rsiComponent * 0.18 +
        bollComponent * 0.12 +
        vpComponent * 0.15 +
        macdComponent * 0.09 +
        sentimentComponent * 0.08,
      5,
      96
    )
  );
  const opportunityScore = 100 - riskPositionScore;
  const { stage, label: stageLabel } = classifyTopBottomStage(riskPositionScore);

  // Smooth inverse mapping from risk score to suggested position % (high risk -> lower position)
  const suggestedPositionPct = Math.round(clamp(92 - riskPositionScore * 0.78, 10, 90) / 5) * 5;
  const suggestedPositionBand = formatBand(suggestedPositionPct);

  const { zones, bottomAnchor, topAnchor } = buildPositionZones(index.lastPrice, technicals);

  const signals: IndexTopBottomAnalysis['signals'] = [
    {
      name: `近${Math.min(60, Math.max(1, bars.length))}日价格分位`,
      reading: `${pricePercentile.toFixed(0)}%`,
      bias: pricePercentile <= 30 ? 'bottom' : pricePercentile >= 72 ? 'top' : 'neutral',
    },
    {
      name: 'RSI(14)',
      reading: rsi14.toFixed(1),
      bias: rsi14 <= 36 ? 'bottom' : rsi14 >= 66 ? 'top' : 'neutral',
    },
    {
      name: '布林带 %B',
      reading: `${(bb.percentB * 100).toFixed(0)}%`,
      bias: bb.percentB <= 0.2 ? 'bottom' : bb.percentB >= 0.85 ? 'top' : 'neutral',
    },
    {
      name: '20日均线乖离',
      reading: `${bias20Pct >= 0 ? '+' : ''}${bias20Pct.toFixed(2)}%`,
      bias: bias20Pct <= -3 ? 'bottom' : bias20Pct >= 3.5 ? 'top' : 'neutral',
    },
    {
      name: 'MACD 动量',
      reading: macd.signalLabel,
      bias: macd.signal === 'golden_turn' || (macd.hist > 0 && macd.dif < 0) ? 'bottom' : macd.signal === 'death_turn' ? 'top' : 'neutral',
    },
    {
      name: `量价（量比${vp.volRatioToday.toFixed(2)}）`,
      reading: vp.obvDivergence === 'bull_div' || vp.obvDivergence === 'bear_div' ? vp.obvDivergenceLabel : vp.volumePriceLabel,
      bias:
        vp.obvDivergence === 'bull_div' || vp.volumePriceState === 'shrink_down'
          ? 'bottom'
          : vp.obvDivergence === 'bear_div' || vp.volumePriceState === 'vol_stall' || vp.volumePriceState === 'shrink_up'
            ? 'top'
            : 'neutral',
    },
  ];

  // Build chart series (last 60 bars max for clean rendering)
  const chartSlice = barsWithLive.slice(-60);
  const startIdx = Math.max(0, closes.length - chartSlice.length);
  const turnoverSeries = barsWithLive.map((b) => Math.max(0, b.turnoverYi));
  const historySeries = chartSlice.map((b, i) => {
    const absEnd = startIdx + i + 1;
    const prefix = closes.slice(0, absEnd);
    const vPrefix = turnoverSeries.slice(0, absEnd);
    const s20 = computeSMA(prefix, 20);
    const s60 = computeSMA(prefix, 60);
    const vMa20 = computeSMA(vPrefix, 20);
    let upper: number | null = null;
    let lower: number | null = null;
    if (prefix.length >= 20) {
      const bbi = computeBollinger(prefix, 20, 2);
      upper = round(bbi.upper, 2);
      lower = round(bbi.lower, 2);
    }
    const closeVal = i === chartSlice.length - 1 ? index.lastPrice : b.close;
    const prevClose = i > 0 ? chartSlice[i - 1].close : b.open;
    return {
      date: b.date,
      close: closeVal,
      ma20: s20 !== null ? round(s20, 2) : null,
      ma60: s60 !== null ? round(s60, 2) : null,
      bollUpper: upper,
      bollLower: lower,
      turnoverYi: round(Math.max(0, b.turnoverYi), 1),
      volMa20Yi: vMa20 !== null ? round(vMa20, 1) : null,
      isUp: closeVal >= prevClose,
    };
  });

  const verdict = `${index.name}当前处于「${stageLabel}」（顶底风险分 ${riskPositionScore}/100，性价比 ${opportunityScore}/100），参考仓位 ${suggestedPositionBand}。量价呈「${vp.volumePriceLabel}」（量比 ${vp.volRatioToday.toFixed(2)}，${vp.obvDivergenceLabel}，20日成本重心 ${vp.vwap20}）。下方低吸锚点 ${bottomAnchor}、上方减仓锚点 ${topAnchor}。`;

  return {
    thscode: index.thscode,
    name: index.name,
    shortName: index.shortName,
    lastPrice: index.lastPrice,
    pctChange: index.pctChange,
    stage,
    stageLabel,
    riskPositionScore,
    opportunityScore,
    suggestedPositionPct,
    suggestedPositionBand,
    bottomAnchor,
    topAnchor,
    technicals,
    signals,
    zones,
    historySeries,
    verdict,
  };
}

export function buildTopBottomPayload(
  tradeDate: string,
  indices: IndexRaw[],
  marketSentiment: MarketSentimentOverall
): TopBottomPayload {
  const analyses = indices.map((idx) => analyzeIndexTopBottom(idx, marketSentiment.score));
  const avgRisk =
    analyses.length > 0
      ? Math.round(analyses.reduce((acc, a) => acc + a.riskPositionScore, 0) / analyses.length)
      : 50;
  const { stage: overallStage, label: overallStageLabel } = classifyTopBottomStage(avgRisk);
  const sh = analyses.find((a) => a.thscode === '000001.SH') || analyses[0];
  const recommendedTotalPositionPct =
    Math.round(clamp(92 - avgRisk * 0.78, 10, 90) / 5) * 5;
  const recommendedTotalPositionBand = formatBand(recommendedTotalPositionPct);

  const avgVolRatio =
    analyses.length > 0
      ? round(analyses.reduce((acc, a) => acc + a.technicals.volRatioToday, 0) / analyses.length, 2)
      : 1;
  const overallVolumeLabel =
    avgVolRatio >= 1.25
      ? '整体放量'
      : avgVolRatio <= 0.85
        ? '整体缩量'
        : '量能平稳';

  const summary = sh
    ? `八大指数平均顶底风险分 ${avgRisk}/100（${overallStageLabel}），纯估值锚点 ${recommendedTotalPositionBand}（总仓位以综合收敛口径为准）；全市场均量比 ${avgVolRatio.toFixed(2)}（${overallVolumeLabel}）。上证指数现价 ${sh.lastPrice.toFixed(2)}（${sh.technicals.volumePriceLabel}/${sh.technicals.obvDivergenceLabel}，20日成本重心 ${sh.technicals.vwap20}），下方分批低吸区 ${sh.bottomAnchor} 以下，上方分批减仓区 ${sh.topAnchor} 以上。`
    : `综合顶底风险分 ${avgRisk}/100（${overallStageLabel}），纯估值锚点 ${recommendedTotalPositionBand}（总仓位以综合收敛口径为准）；量能比 ${avgVolRatio.toFixed(2)}（${overallVolumeLabel}）。`;

  return {
    tradeDate,
    primaryIndexCode: sh?.thscode || '000001.SH',
    overallStage,
    overallStageLabel,
    overallRiskScore: avgRisk,
    recommendedTotalPositionPct,
    recommendedTotalPositionBand,
    overallVolumeRatio: avgVolRatio,
    overallVolumeLabel,
    summary,
    indices: analyses,
  };
}
