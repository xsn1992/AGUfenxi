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
  };

  // Weighted Risk-Position Score (0 = Extreme Bottom, 100 = Extreme Top)
  const pctComponent = pricePercentile; // 25%
  const biasRef = bias60Pct !== null ? bias20Pct * 0.55 + bias60Pct * 0.45 : bias20Pct;
  const biasComponent = clamp(50 + biasRef * 6.5, 0, 100); // 20%
  const rsiComponent = clamp((rsi14 - 20) * (100 / 60), 0, 100); // 20% (RSI 20->0, 50->50, 80->100)
  const bollComponent = clamp(bb.percentB * 100, 0, 100); // 15%
  const macdComponent =
    macd.signal === 'golden_turn'
      ? 38
      : macd.signal === 'death_turn'
        ? 68
        : macd.signal === 'bull_expand'
          ? 60
          : 36; // 10%
  const sentimentComponent = clamp(marketSentimentScore, 0, 100); // 10%

  const riskPositionScore = Math.round(
    clamp(
      pctComponent * 0.25 +
        biasComponent * 0.2 +
        rsiComponent * 0.2 +
        bollComponent * 0.15 +
        macdComponent * 0.1 +
        sentimentComponent * 0.1,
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
      bias: macd.signal === 'golden_turn' || macd.hist > 0 && macd.dif < 0 ? 'bottom' : macd.signal === 'death_turn' ? 'top' : 'neutral',
    },
  ];

  // Build chart series (last 60 bars max for clean rendering)
  const chartSlice = bars.slice(-60);
  const startIdx = Math.max(0, closes.length - chartSlice.length);
  const historySeries = chartSlice.map((b, i) => {
    const absEnd = startIdx + i + 1;
    const prefix = closes.slice(0, absEnd);
    const s20 = computeSMA(prefix, 20);
    const s60 = computeSMA(prefix, 60);
    let upper: number | null = null;
    let lower: number | null = null;
    if (prefix.length >= 20) {
      const bbi = computeBollinger(prefix, 20, 2);
      upper = round(bbi.upper, 2);
      lower = round(bbi.lower, 2);
    }
    return {
      date: b.date,
      close: i === chartSlice.length - 1 ? index.lastPrice : b.close,
      ma20: s20 !== null ? round(s20, 2) : null,
      ma60: s60 !== null ? round(s60, 2) : null,
      bollUpper: upper,
      bollLower: lower,
    };
  });

  const verdict = `${index.name}当前处于「${stageLabel}」（顶底风险分 ${riskPositionScore}/100，性价比 ${opportunityScore}/100），参考仓位 ${suggestedPositionBand}。下方低吸锚点 ${bottomAnchor}、上方减仓锚点 ${topAnchor}。`;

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

  const summary = sh
    ? `八大指数平均顶底风险分 ${avgRisk}/100（${overallStageLabel}），建议整体参考仓位 ${recommendedTotalPositionBand}。上证指数现价 ${sh.lastPrice.toFixed(2)}，下方分批低吸区 ${sh.bottomAnchor} 以下，上方分批减仓区 ${sh.topAnchor} 以上。`
    : `综合顶底风险分 ${avgRisk}/100（${overallStageLabel}），建议参考仓位 ${recommendedTotalPositionBand}。`;

  return {
    tradeDate,
    primaryIndexCode: sh?.thscode || '000001.SH',
    overallStage,
    overallStageLabel,
    overallRiskScore: avgRisk,
    recommendedTotalPositionPct,
    recommendedTotalPositionBand,
    summary,
    indices: analyses,
  };
}
