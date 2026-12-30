import type {
  GrowthDividendRatioSummary,
  HistoricalBar,
  StyleRatioForwardStat,
  StyleRatioPoint,
  StyleRatioStage,
} from '../types/market';

function round(n: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function percentileRank(sorted: number[], value: number): number {
  if (sorted.length === 0) return 50;
  let lessOrEq = 0;
  for (const v of sorted) {
    if (v <= value) lessOrEq += 1;
  }
  return round((lessOrEq / sorted.length) * 100, 1);
}

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function stdDev(arr: number[], avg: number): number {
  if (arr.length < 2) return 0;
  const variance = arr.reduce((sum, v) => sum + (v - avg) ** 2, 0) / arr.length;
  return Math.sqrt(variance);
}

function downsampleSeries(points: StyleRatioPoint[], maxPoints = 240): StyleRatioPoint[] {
  if (points.length <= maxPoints) return points;
  const step = (points.length - 1) / (maxPoints - 1);
  const picked = new Set<number>();
  picked.add(0);
  picked.add(points.length - 1);

  // Always preserve global min/max ratio extrema so peaks/troughs remain accurate
  let minIdx = 0;
  let maxIdx = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i].ratio < points[minIdx].ratio) minIdx = i;
    if (points[i].ratio > points[maxIdx].ratio) maxIdx = i;
  }
  picked.add(minIdx);
  picked.add(maxIdx);

  for (let i = 1; i < maxPoints - 1 && picked.size < maxPoints; i++) {
    picked.add(Math.round(i * step));
  }
  return Array.from(picked)
    .sort((a, b) => a - b)
    .map((idx) => points[idx]);
}

function classifyStage(percentileAll: number, zScoreAll: number, dividendName: string): {
  stage: StyleRatioStage;
  stageLabel: string;
  predictionLabel: string;
  zoneKey: 'low' | 'mid' | 'high';
  zoneLabel: string;
  actionHint: string;
} {
  if (percentileAll <= 15 || zScoreAll <= -1.2) {
    return {
      stage: 'extreme_growth_bottom',
      stageLabel: '极低赔率区',
      predictionLabel: '创业板酝酿阶段底',
      zoneKey: 'low',
      zoneLabel: '低位区（≤35%分位）',
      actionHint: `成长相对${dividendName}已处于历史极低区间，历史均值回归倾向成长弹性修复。`,
    };
  }
  if (percentileAll <= 35) {
    return {
      stage: 'growth_low',
      stageLabel: '成长偏低区',
      predictionLabel: '成长相对占优窗口',
      zoneKey: 'low',
      zoneLabel: '低位区（≤35%分位）',
      actionHint: '比值处于历史偏低位置，若量能企稳配合，可留意风格向成长方向渐进切换。',
    };
  }
  if (percentileAll >= 85 || zScoreAll >= 1.2) {
    return {
      stage: 'extreme_growth_top',
      stageLabel: '极高拥挤区',
      predictionLabel: '警惕成长阶段顶',
      zoneKey: 'high',
      zoneLabel: '高位区（≥65%分位）',
      actionHint: `成长相对${dividendName}偏贵且交易拥挤，历史极值后${dividendName}防御胜率显著抬升。`,
    };
  }
  if (percentileAll >= 65) {
    return {
      stage: 'growth_high',
      stageLabel: '成长偏高区',
      predictionLabel: '均衡偏红利防守',
      zoneKey: 'high',
      zoneLabel: '高位区（≥65%分位）',
      actionHint: `成长比值偏高，追高性价比下降，关注${dividendName}在分歧阶段的底仓缓冲作用。`,
    };
  }
  return {
    stage: 'balanced',
    stageLabel: '中枢均衡区',
    predictionLabel: '风格轮动拉锯',
    zoneKey: 'mid',
    zoneLabel: '中枢区（35%-65%分位）',
    actionHint: '比值位于历史中枢附近，暂无极端风格顶部或底部信号，更宜跟随景气与量能轮动。',
  };
}

function pctChange(curr: number, prev: number | undefined): number {
  if (!prev || prev <= 0) return 0;
  return round(((curr - prev) / prev) * 100, 2);
}

/**
 * Compute ChiNext / Dividend Low-Volatility historical ratio & top/bottom prediction.
 * Uses strictly causal (expanding/trailing) percentile ranks inside the forward-return
 * backtest to avoid lookahead bias.
 */
export function computeGrowthDividendRatio(params: {
  growthCode: string;
  growthName: string;
  growthBars: HistoricalBar[];
  dividendCode: string;
  dividendName: string;
  dividendBars: HistoricalBar[];
}): GrowthDividendRatioSummary | null {
  const gMap = new Map<string, number>();
  for (const b of params.growthBars) {
    if (b.close > 0) gMap.set(b.date, b.close);
  }
  const dMap = new Map<string, number>();
  for (const b of params.dividendBars) {
    if (b.close > 0) dMap.set(b.date, b.close);
  }

  const commonDates = Array.from(gMap.keys())
    .filter((d) => dMap.has(d))
    .sort();

  if (commonDates.length < 30) {
    return null;
  }

  const aligned = commonDates.map((date) => {
    const g = gMap.get(date)!;
    const d = dMap.get(date)!;
    return { date, growthClose: g, dividendClose: d, ratio: g / d };
  });

  const ratios = aligned.map((a) => a.ratio);
  const n = ratios.length;
  const avg = mean(ratios);
  const sd = stdDev(ratios, avg);
  const sortedAll = [...ratios].sort((a, b) => a - b);

  let highIdx = 0;
  let lowIdx = 0;
  for (let i = 1; i < n; i++) {
    if (ratios[i] > ratios[highIdx]) highIdx = i;
    if (ratios[i] < ratios[lowIdx]) lowIdx = i;
  }

  const latest = aligned[n - 1];
  const percentileAll = percentileRank(sortedAll, latest.ratio);
  const last250 = ratios.slice(-250);
  const last60 = ratios.slice(-60);
  const percentile250d = percentileRank([...last250].sort((a, b) => a - b), latest.ratio);
  const percentile60d = percentileRank([...last60].sort((a, b) => a - b), latest.ratio);
  const zScoreAll = sd > 1e-8 ? round((latest.ratio - avg) / sd, 2) : 0;

  const fullPoints: StyleRatioPoint[] = aligned.map((a, i) => {
    const ma60 =
      i >= 59
        ? round(mean(ratios.slice(i - 59, i + 1)), 4)
        : null;
    return {
      date: a.date,
      ratio: round(a.ratio, 4),
      ma60,
      mean: round(avg, 4),
      upper1Sd: round(avg + sd, 4),
      lower1Sd: round(Math.max(0.01, avg - sd), 4),
      upper2Sd: round(avg + 2 * sd, 4),
      lower2Sd: round(Math.max(0.01, avg - 2 * sd), 4),
      growthClose: round(a.growthClose, 2),
      dividendClose: round(a.dividendClose, 2),
    };
  });

  const stageInfo = classifyStage(percentileAll, zScoreAll, params.dividendName);

  // Causal forward-return statistics for T+20, T+60, T+120 within the same historical zone
  // Use trailing 250-bar (or expanding after 60 bars) percentile to eliminate future leakage.
  const causalZone: Array<'low' | 'mid' | 'high' | null> = aligned.map((a, i) => {
    if (i < 59) return null;
    const winStart = Math.max(0, i - 249);
    const window = ratios.slice(winStart, i + 1).sort((x, y) => x - y);
    const pct = percentileRank(window, a.ratio);
    if (pct <= 35) return 'low';
    if (pct >= 65) return 'high';
    return 'mid';
  });

  const horizons = [20, 60, 120];
  const forwardStats: StyleRatioForwardStat[] = horizons.map((h) => {
    const ratioChgs: number[] = [];
    const gRets: number[] = [];
    const dRets: number[] = [];
    let winCount = 0;
    let lastClusterIdx = -999;
    let clusterCount = 0;

    for (let i = 0; i < n - h; i++) {
      if (causalZone[i] !== stageInfo.zoneKey) continue;
      const base = aligned[i];
      const fut = aligned[i + h];
      const rChg = ((fut.ratio - base.ratio) / base.ratio) * 100;
      const gRet = ((fut.growthClose - base.growthClose) / base.growthClose) * 100;
      const dRet = ((fut.dividendClose - base.dividendClose) / base.dividendClose) * 100;
      ratioChgs.push(rChg);
      gRets.push(gRet);
      dRets.push(dRet);
      if (rChg > 0) winCount += 1;
      if (i - lastClusterIdx >= Math.max(15, Math.round(h / 2))) {
        clusterCount += 1;
        lastClusterIdx = i;
      }
    }

    const sampleCount = ratioChgs.length;
    return {
      horizonDays: h,
      sampleCount,
      clusterCount,
      ratioUpWinRatePct: sampleCount > 0 ? round((winCount / sampleCount) * 100, 1) : 0,
      avgRatioChangePct: sampleCount > 0 ? round(mean(ratioChgs), 2) : 0,
      avgGrowthReturnPct: sampleCount > 0 ? round(mean(gRets), 2) : 0,
      avgDividendReturnPct: sampleCount > 0 ? round(mean(dRets), 2) : 0,
    };
  });

  const t60 = forwardStats.find((s) => s.horizonDays === 60);
  const yearsApprox = Math.max(0.1, n / 242);
  const yearLabel = yearsApprox >= 1 ? `${yearsApprox.toFixed(1)}年` : `${n}个交易日`;
  const statSnippet =
    t60 && t60.sampleCount > 0
      ? `历史上处于同类${stageInfo.zoneLabel}时，未来60日创业板跑赢${params.dividendName}概率 ${t60.ratioUpWinRatePct.toFixed(0)}%（相对均差 ${t60.avgRatioChangePct >= 0 ? '+' : ''}${t60.avgRatioChangePct.toFixed(1)}%，样本 ${t60.sampleCount} 日/${t60.clusterCount} 段）。`
      : `当前样本长度 ${n} 日，暂不足以输出 60 日区间统计。`;

  const summary = `${params.growthName}/${params.dividendName} 当前比值 ${latest.ratio.toFixed(3)}（近${yearLabel} ${percentileAll.toFixed(0)}% 分位，Z=${zScoreAll >= 0 ? '+' : ''}${zScoreAll.toFixed(2)}），定性「${stageInfo.stageLabel} · ${stageInfo.predictionLabel}」。${statSnippet}`;

  return {
    growthCode: params.growthCode,
    growthName: params.growthName,
    dividendCode: params.dividendCode,
    dividendName: params.dividendName,
    latestDate: latest.date,
    latestGrowthClose: round(latest.growthClose, 2),
    latestDividendClose: round(latest.dividendClose, 2),
    currentRatio: round(latest.ratio, 4),
    change1dPct: pctChange(latest.ratio, ratios[n - 2]),
    change20dPct: pctChange(latest.ratio, ratios[Math.max(0, n - 21)]),
    change60dPct: pctChange(latest.ratio, ratios[Math.max(0, n - 61)]),
    percentileAll,
    percentile250d,
    percentile60d,
    zScoreAll,
    meanRatio: round(avg, 4),
    stdRatio: round(sd, 4),
    ma60: fullPoints[n - 1].ma60,
    highRatio: round(ratios[highIdx], 4),
    highDate: aligned[highIdx].date,
    lowRatio: round(ratios[lowIdx], 4),
    lowDate: aligned[lowIdx].date,
    lookbackDays: n,
    startDate: aligned[0].date,
    stage: stageInfo.stage,
    stageLabel: stageInfo.stageLabel,
    predictionLabel: stageInfo.predictionLabel,
    zoneKey: stageInfo.zoneKey,
    zoneLabel: stageInfo.zoneLabel,
    summary,
    actionHint: stageInfo.actionHint,
    forwardStats,
    series: downsampleSeries(fullPoints, 240),
  };
}
