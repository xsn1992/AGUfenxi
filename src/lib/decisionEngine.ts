import type {
  CrossIndexConsensus,
  DailyHistorySnapshot,
  DecisionInsightsPayload,
  IndexRaw,
  LimitLadderDay,
  MarketLimitStats,
  MoneyEffectMetrics,
  SectorContinuityItem,
  SectorScore,
  SignalBacktestHorizon,
  SignalBacktestStat,
  SignalBacktestSummary,
  StyleSpreadPair,
  TopBottomPayload,
  YesterdayReview,
} from '../types/market';
import {
  computeRSI,
  computeVolumePriceMetrics,
} from './topBottomEngine';

function round(val: number, digits = 2): number {
  if (!Number.isFinite(val)) return 0;
  const p = 10 ** digits;
  return Math.round(val * p) / p;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(val) ? val : min));
}

function computePercentileAt(closes: number[], idx: number, window = 60): number {
  const start = Math.max(0, idx - window + 1);
  const slice = closes.slice(start, idx + 1);
  if (slice.length === 0) return 50;
  const lo = Math.min(...slice);
  const hi = Math.max(...slice);
  if (hi - lo <= 1e-6) return 50;
  return ((closes[idx] - lo) / (hi - lo)) * 100;
}

function summarizeHorizon(
  returns: number[],
  drawdowns: number[],
  horizonDays: 3 | 5 | 10
): SignalBacktestHorizon {
  if (returns.length === 0) {
    return { horizonDays, sampleCount: 0, winRatePct: 0, avgReturnPct: 0, maxDrawdownPct: 0 };
  }
  const wins = returns.filter((r) => r > 0).length;
  const avg = returns.reduce((a, b) => a + b, 0) / returns.length;
  const worstDd = drawdowns.length > 0 ? Math.min(...drawdowns) : 0;
  return {
    horizonDays,
    sampleCount: returns.length,
    winRatePct: round((wins / returns.length) * 100, 1),
    avgReturnPct: round(avg, 2),
    maxDrawdownPct: round(worstDd, 2),
  };
}

/**
 * Walk-forward signal backtest across all 8 indices' real 120-day daily bars (strictly no lookahead).
 * Uses minimum 60-day history window at each bar before evaluating forward T+3 / T+5 / T+10 returns.
 */
export function computeSignalBacktest(
  indices: IndexRaw[],
  topBottom: TopBottomPayload
): SignalBacktestSummary {
  const defs: Array<{
    id: SignalBacktestStat['id'];
    label: string;
    ruleText: string;
  }> = [
    { id: 'low_zone', label: '低位蓄势', ruleText: '60日分位 ≤ 25%' },
    { id: 'high_zone', label: '高位拥挤', ruleText: '60日分位 ≥ 80%' },
    { id: 'oversold_rsi', label: 'RSI偏冷', ruleText: 'RSI(14) ≤ 38' },
    { id: 'overbought_rsi', label: 'RSI偏热', ruleText: 'RSI(14) ≥ 68' },
    { id: 'low_vol', label: '地量缩量', ruleText: '量比 ≤ 0.78' },
    { id: 'high_vol', label: '放量异动', ruleText: '量比 ≥ 1.25' },
    { id: 'obv_bull_div', label: '量价底背离', ruleText: 'OBV 10日底背离' },
    { id: 'obv_bear_div', label: '量价顶背离', ruleText: 'OBV 10日顶背离' },
  ];

  const buckets = new Map<
    SignalBacktestStat['id'],
    Record<3 | 5 | 10, { ret: number[]; dd: number[] }>
  >();
  for (const d of defs) {
    buckets.set(d.id, {
      3: { ret: [], dd: [] },
      5: { ret: [], dd: [] },
      10: { ret: [], dd: [] },
    });
  }

  let evaluatedPoints = 0;
  let maxBars = 0;

  for (const idx of indices) {
    const bars = idx.history;
    if (bars.length > maxBars) maxBars = bars.length;
    if (bars.length < 72) continue;

    const closes = bars.map((b) => b.close);
    // Step by 2 bars to reduce overlapping sample autocorrelation while keeping rich coverage
    for (let i = 60; i <= bars.length - 4; i += 2) {
      const slice = bars.slice(0, i + 1);
      const pct60 = computePercentileAt(closes, i, 60);
      const rsi = computeRSI(closes.slice(0, i + 1));
      const curClose = bars[i].close;
      const prevClose = i > 0 ? bars[i - 1].close : curClose;
      const dayPct = prevClose > 0 ? ((curClose - prevClose) / prevClose) * 100 : 0;
      const vp = computeVolumePriceMetrics(slice, curClose, dayPct, pct60);
      evaluatedPoints += 1;

      const matched: SignalBacktestStat['id'][] = [];
      if (pct60 <= 25) matched.push('low_zone');
      if (pct60 >= 80) matched.push('high_zone');
      if (rsi <= 38) matched.push('oversold_rsi');
      if (rsi >= 68) matched.push('overbought_rsi');
      if (vp.volRatioToday > 0 && vp.volRatioToday <= 0.78) matched.push('low_vol');
      if (vp.volRatioToday >= 1.25) matched.push('high_vol');
      if (vp.obvDivergence === 'bull_div') matched.push('obv_bull_div');
      if (vp.obvDivergence === 'bear_div') matched.push('obv_bear_div');

      const base = bars[i].close;
      if (base <= 0) continue;

      for (const h of [3, 5, 10] as const) {
        if (i + h >= bars.length) continue;
        const fwdRet = ((bars[i + h].close - base) / base) * 100;
        let minFwd = base;
        for (let k = 1; k <= h; k++) {
          if (bars[i + k].close < minFwd) minFwd = bars[i + k].close;
        }
        const dd = ((minFwd - base) / base) * 100;
        for (const id of matched) {
          const b = buckets.get(id)!;
          b[h].ret.push(fwdRet);
          b[h].dd.push(dd);
        }
      }
    }
  }

  // Determine which signals are currently active on primary SH or across >= 2 indices
  const primary =
    topBottom.indices.find((i) => i.thscode === topBottom.primaryIndexCode) || topBottom.indices[0];
  const activeSet = new Set<SignalBacktestStat['id']>();
  if (primary) {
    if (primary.technicals.pricePercentile <= 25) activeSet.add('low_zone');
    if (primary.technicals.pricePercentile >= 80) activeSet.add('high_zone');
    if (primary.technicals.rsi14 <= 38) activeSet.add('oversold_rsi');
    if (primary.technicals.rsi14 >= 68) activeSet.add('overbought_rsi');
    if (primary.technicals.volRatioToday > 0 && primary.technicals.volRatioToday <= 0.78) {
      activeSet.add('low_vol');
    }
    if (primary.technicals.volRatioToday >= 1.25) activeSet.add('high_vol');
  }
  if (topBottom.indices.filter((i) => i.technicals.obvDivergence === 'bull_div').length >= 1) {
    activeSet.add('obv_bull_div');
  }
  if (topBottom.indices.filter((i) => i.technicals.obvDivergence === 'bear_div').length >= 1) {
    activeSet.add('obv_bear_div');
  }

  const stats: SignalBacktestStat[] = defs.map((d) => {
    const b = buckets.get(d.id)!;
    const h3 = summarizeHorizon(b[3].ret, b[3].dd, 3);
    const h5 = summarizeHorizon(b[5].ret, b[5].dd, 5);
    const h10 = summarizeHorizon(b[10].ret, b[10].dd, 10);
    const reliabilityLabel: SignalBacktestStat['reliabilityLabel'] =
      h5.sampleCount >= 20 ? '样本充足' : h5.sampleCount >= 6 ? '参考有限' : '样本较少';

    return {
      id: d.id,
      label: d.label,
      ruleText: d.ruleText,
      isActiveToday: activeSet.has(d.id),
      sampleCount: h5.sampleCount,
      winRate5dPct: h5.winRatePct,
      avgReturn5dPct: h5.avgReturnPct,
      maxDrawdown5dPct: h5.maxDrawdownPct,
      horizons: [h3, h5, h10],
      reliabilityLabel,
    };
  });

  const activeSignals = stats.filter((s) => s.isActiveToday).map((s) => s.label);
  return {
    scopeLabel: `八大核心指数汇总（近 ${maxBars || 120} 日样本）`,
    lookbackBars: maxBars || 120,
    evaluatedPoints,
    activeSignals,
    stats,
    note: '基于各指数真实历史日线按无未来函数滚动统计（每2日采样一次）；历史统计不代表未来表现，仅供参考，不提供任何建议。',
  };
}

export function computeCrossIndexConsensus(topBottom: TopBottomPayload): CrossIndexConsensus {
  const list = topBottom.indices;
  const totalIndices = list.length;
  const lowZoneCount = list.filter((i) => i.riskPositionScore <= 35).length;
  const highZoneCount = list.filter((i) => i.riskPositionScore >= 65).length;
  const midZoneCount = Math.max(0, totalIndices - lowZoneCount - highZoneCount);
  const bullDivCount = list.filter((i) => i.technicals.obvDivergence === 'bull_div').length;
  const bearDivCount = list.filter((i) => i.technicals.obvDivergence === 'bear_div').length;
  const lowVolCount = list.filter(
    (i) => i.technicals.volRatioToday > 0 && i.technicals.volRatioToday <= 0.78
  ).length;
  const highVolCount = list.filter((i) => i.technicals.volRatioToday >= 1.2).length;

  let consensusLabel = '多指数结构分化';
  let consensusTone: CrossIndexConsensus['consensusTone'] = 'neutral';
  if (lowZoneCount >= Math.ceil(totalIndices * 0.625)) {
    consensusLabel = '多指数低位共振';
    consensusTone = 'low';
  } else if (highZoneCount >= Math.ceil(totalIndices * 0.625)) {
    consensusLabel = '多指数高位拥挤';
    consensusTone = 'high';
  } else if (lowZoneCount >= 4) {
    consensusLabel = '偏低位占优';
    consensusTone = 'low';
  } else if (highZoneCount >= 4) {
    consensusLabel = '偏高位警惕';
    consensusTone = 'high';
  }

  const parts: string[] = [
    `${totalIndices}大指数中 ${lowZoneCount} 个处于低位区、${midZoneCount} 个中枢区、${highZoneCount} 个高位区`,
  ];
  if (bullDivCount > 0) parts.push(`${bullDivCount} 个出现量价底背离`);
  if (bearDivCount > 0) parts.push(`${bearDivCount} 个出现量价顶背离`);
  if (lowVolCount >= 3) parts.push(`${lowVolCount} 个呈缩量地量状态`);
  if (highVolCount >= 3) parts.push(`${highVolCount} 个放量活跃`);

  return {
    totalIndices,
    lowZoneCount,
    midZoneCount,
    highZoneCount,
    bullDivCount,
    bearDivCount,
    lowVolCount,
    highVolCount,
    consensusLabel,
    consensusTone,
    summary: parts.join('，') + '。',
  };
}

function buildSpreadPair(
  id: StyleSpreadPair['id'],
  label: string,
  left: IndexRaw | undefined,
  right: IndexRaw | undefined
): StyleSpreadPair | null {
  if (!left || !right) return null;
  const rightByDate = new Map(right.history.map((b) => [b.date, b.close]));
  const aligned = left.history
    .filter((b) => rightByDate.has(b.date) && (rightByDate.get(b.date) ?? 0) > 0 && b.close > 0)
    .map((b) => ({
      date: b.date,
      lClose: b.close,
      rClose: rightByDate.get(b.date)!,
    }));

  if (aligned.length < 6) return null;
  const last = aligned[aligned.length - 1];
  const base5 = aligned[Math.max(0, aligned.length - 6)];
  const base20 = aligned[Math.max(0, aligned.length - 21)];

  const ret5L = ((last.lClose - base5.lClose) / base5.lClose) * 100;
  const ret5R = ((last.rClose - base5.rClose) / base5.rClose) * 100;
  const spread5dPct = round(ret5L - ret5R, 2);

  const ret20L = ((last.lClose - base20.lClose) / base20.lClose) * 100;
  const ret20R = ((last.rClose - base20.rClose) / base20.rClose) * 100;
  const spread20dPct = round(ret20L - ret20R, 2);

  const seriesSlice = aligned.slice(-21);
  const sBaseL = seriesSlice[0].lClose;
  const sBaseR = seriesSlice[0].rClose;
  const series20d = seriesSlice.map((pt) => ({
    date: pt.date,
    spreadPct: round(((pt.lClose - sBaseL) / sBaseL) * 100 - ((pt.rClose - sBaseR) / sBaseR) * 100, 2),
  }));

  const pickWinner = (spread: number) =>
    Math.abs(spread) < 0.6 ? '风格均衡' : spread > 0 ? `${left.shortName}占优` : `${right.shortName}占优`;

  return {
    id,
    label,
    leftName: left.shortName,
    rightName: right.shortName,
    spread5dPct,
    spread20dPct,
    winner5d: pickWinner(spread5dPct),
    winner20d: pickWinner(spread20dPct),
    series20d,
  };
}

export function computeStyleSpreads(indices: IndexRaw[]): StyleSpreadPair[] {
  const byCode = new Map(indices.map((i) => [i.thscode, i]));
  const pairs = [
    buildSpreadPair('large_vs_small', '大小盘剪刀差', byCode.get('000300.SH'), byCode.get('000852.SH')),
    buildSpreadPair('value_vs_growth', '价值成长剪刀差', byCode.get('000001.SH'), byCode.get('399006.SZ')),
    buildSpreadPair('star_vs_bluechip', '科创蓝筹弹性差', byCode.get('000688.SH'), byCode.get('000300.SH')),
  ];
  return pairs.filter((p): p is StyleSpreadPair => p !== null);
}

export function computeMoneyEffect(
  limitStats: MarketLimitStats,
  ladder: LimitLadderDay[],
  limitBreakPool: Array<{ drawdownFromLimitPct: number }>,
  limitBreakSummary: {
    count: number;
    avgDrawdownPct: number;
    bigLossCount: number;
    brokenRatePct: number;
  }
): MoneyEffectMetrics {
  const boardLabelMap: Record<string, string> = {
    one: '首板',
    two: '二板',
    three: '三板',
    four: '四板',
    five_plus: '五板+',
  };
  const boardPromotions = (limitStats.pageBoards || []).map((b) => ({
    boardLevel: boardLabelMap[b.boardLevel] || b.boardLevel,
    stockCount: b.stockCount,
    promotionRatePct:
      typeof b.promotionRate === 'number' && Number.isFinite(b.promotionRate)
        ? round(b.promotionRate <= 1.05 ? b.promotionRate * 100 : b.promotionRate, 1)
        : null,
  }));

  // Weight average promotion rate across non-empty board buckets (skip 0-count levels)
  const activePromoBuckets = boardPromotions.filter(
    (b) => b.promotionRatePct !== null && b.stockCount > 0 && b.promotionRatePct >= 0
  );
  const totalPromoStocks = activePromoBuckets.reduce((acc, b) => acc + b.stockCount, 0);
  const fallbackRates = boardPromotions
    .map((b) => b.promotionRatePct)
    .filter((v): v is number => v !== null && v >= 0);
  const avgPromotionRatePct =
    totalPromoStocks > 0
      ? round(
          activePromoBuckets.reduce((acc, b) => acc + (b.promotionRatePct ?? 0) * b.stockCount, 0) /
            totalPromoStocks,
          1
        )
      : fallbackRates.length > 0
        ? round(fallbackRates.reduce((a, b) => a + b, 0) / fallbackRates.length, 1)
        : null;

  // Compute day-over-day ladder continuation ratios from last 2 ladder dates
  const ladderContinuations: MoneyEffectMetrics['ladderContinuations'] = [];
  if (ladder.length >= 2) {
    // Ladder may come descending or ascending by date; sort ascending by date string
    const sorted = [...ladder].sort((a, b) => a.date.localeCompare(b.date));
    const prev = sorted[sorted.length - 2];
    const curr = sorted[sorted.length - 1];
    const steps: Array<{ step: string; prevCount: number; currCount: number }> = [
      { step: '2进3', prevCount: prev.twoBoard, currCount: curr.threeBoard },
      { step: '3进4', prevCount: prev.threeBoard, currCount: curr.fourBoard },
      { step: '4进5', prevCount: prev.fourBoard, currCount: curr.fiveBoard },
    ];
    for (const s of steps) {
      if (s.prevCount > 0 || s.currCount > 0) {
        ladderContinuations.push({
          step: s.step,
          prevCount: s.prevCount,
          currCount: s.currCount,
          ratePct: s.prevCount > 0 ? round(Math.min(100, (s.currCount / s.prevCount) * 100), 1) : null,
        });
      }
    }
  }

  const downUpRatio = round(
    limitStats.limitDownCount / Math.max(1, limitStats.limitUpCount),
    2
  );
  const deepBreakCount = limitBreakPool.filter((b) => b.drawdownFromLimitPct >= 5).length;
  const deepBreakPct =
    limitBreakPool.length > 0 ? round((deepBreakCount / limitBreakPool.length) * 100, 1) : 0;

  // Composite 0-100 money-making effect score (penalizes high limit-down/limit-up ratios strictly)
  const sealScore = clamp(limitStats.sealRate * 100, 0, 100);
  const ratioScore = clamp(100 - downUpRatio * 90, 0, 100);
  const promoScore = avgPromotionRatePct !== null ? clamp(avgPromotionRatePct * 2.1, 0, 100) : 50;
  const drawdownScore = clamp(100 - limitBreakSummary.avgDrawdownPct * 14 - deepBreakPct * 0.4, 0, 100);

  const score = Math.round(
    clamp(sealScore * 0.28 + ratioScore * 0.32 + promoScore * 0.2 + drawdownScore * 0.2, 0, 100)
  );

  const label: MoneyEffectMetrics['label'] =
    score >= 70
      ? '赚钱效应强'
      : score >= 52
        ? '结构性赚钱'
        : score >= 36
          ? '分歧加剧'
          : '亏钱效应扩散';

  const promoNote =
    avgPromotionRatePct !== null ? `均晋级率 ${avgPromotionRatePct}%` : '晋级率待补充';
  const summary = `综合评分 ${score}（${label}），封板率 ${(limitStats.sealRate * 100).toFixed(1)}%、跌停/涨停比 ${downUpRatio}，${promoNote}，炸板深幅回落占比 ${deepBreakPct}%。`;

  return {
    score,
    label,
    summary,
    avgPromotionRatePct,
    boardPromotions,
    ladderContinuations,
    downUpRatio,
    deepBreakCount,
    deepBreakPct,
    bigLossCount: limitBreakSummary.bigLossCount,
    brokenRatePct: limitBreakSummary.brokenRatePct,
    avgDrawdownPct: limitBreakSummary.avgDrawdownPct,
  };
}

export function computeSectorContinuityAndReview(
  currentTradeDate: string,
  currentShClose: number,
  currentSectors: SectorScore[],
  history: DailyHistorySnapshot[]
): {
  historyDaysSaved: number;
  sectorContinuity: SectorContinuityItem[];
  droppedSectors: string[];
  yesterdayReview: YesterdayReview | null;
} {
  // Use strictly prior trading dates sorted ascending
  const priorDays = history
    .filter((h) => h.tradeDate < currentTradeDate)
    .sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));

  const latestPrev = priorDays.length > 0 ? priorDays[priorDays.length - 1] : null;
  const top10 = currentSectors.slice(0, 10);

  const sectorContinuity: SectorContinuityItem[] = top10.map((sec, idx) => {
    const currRank = idx + 1;
    let consecutiveDays = 1;
    for (let i = priorDays.length - 1; i >= 0; i--) {
      if (priorDays[i].topSectors.some((s) => s.name === sec.name)) {
        consecutiveDays += 1;
      } else {
        break;
      }
    }

    const prevIdx = latestPrev ? latestPrev.topSectors.findIndex((s) => s.name === sec.name) : -1;
    const prevRank = prevIdx >= 0 ? prevIdx + 1 : null;
    const rankDelta = prevRank !== null ? prevRank - currRank : null;

    let tag: SectorContinuityItem['tag'] = '首次入榜';
    if (!latestPrev) {
      tag = '首次入榜';
    } else if (consecutiveDays >= 3) {
      tag = '持续主线';
    } else if (prevRank === null) {
      tag = '新晋升温';
    } else {
      tag = '震荡延续';
    }

    return {
      name: sec.name,
      consecutiveDays,
      prevRank,
      rankDelta,
      tag,
    };
  });

  const currTopNames = new Set(top10.map((s) => s.name));
  const droppedSectors = latestPrev
    ? latestPrev.topSectors.map((s) => s.name).filter((name) => !currTopNames.has(name)).slice(0, 4)
    : [];

  let yesterdayReview: YesterdayReview | null = null;
  if (latestPrev && latestPrev.shClose > 0) {
    const actualShPct = round(((currentShClose - latestPrev.shClose) / latestPrev.shClose) * 100, 2);
    const rangeStatus: YesterdayReview['rangeStatus'] =
      currentShClose > latestPrev.shResistance
        ? '上沿上方'
        : currentShClose < latestPrev.shSupport
          ? '下沿下方'
          : '区间内震荡';

    let directionStatus: YesterdayReview['directionStatus'] = '震荡符合';
    let reviewScore = 70;
    if (latestPrev.overallBias.includes('偏多')) {
      if (actualShPct >= -0.15) {
        directionStatus = '方向命中';
        reviewScore = 88;
      } else if (actualShPct >= -0.6) {
        directionStatus = '震荡符合';
        reviewScore = 62;
      } else {
        directionStatus = '出现偏差';
        reviewScore = 36;
      }
    } else if (latestPrev.overallBias.includes('防守')) {
      if (actualShPct <= 0.2) {
        directionStatus = '方向命中';
        reviewScore = 88;
      } else if (actualShPct <= 0.7) {
        directionStatus = '震荡符合';
        reviewScore = 62;
      } else {
        directionStatus = '出现偏差';
        reviewScore = 38;
      }
    } else {
      // 震荡轮动
      if (Math.abs(actualShPct) <= 0.8) {
        directionStatus = '方向命中';
        reviewScore = 85;
      } else if (Math.abs(actualShPct) <= 1.3) {
        directionStatus = '震荡符合';
        reviewScore = 60;
      } else {
        directionStatus = '出现偏差';
        reviewScore = 40;
      }
    }

    const secMap = new Map(currentSectors.map((s) => [s.name, s.pctChange]));
    const matchedChanges = latestPrev.topSectors
      .slice(0, 5)
      .map((s) => secMap.get(s.name))
      .filter((v): v is number => typeof v === 'number');
    const topSectorsAvgPct =
      matchedChanges.length > 0
        ? round(matchedChanges.reduce((a, b) => a + b, 0) / matchedChanges.length, 2)
        : null;

    if (topSectorsAvgPct !== null && topSectorsAvgPct > 0.5) {
      reviewScore = Math.min(100, reviewScore + 8);
    } else if (topSectorsAvgPct !== null && topSectorsAvgPct < -1.0) {
      reviewScore = Math.max(20, reviewScore - 8);
    }

    yesterdayReview = {
      prevTradeDate: latestPrev.tradeDate,
      prevBias: latestPrev.overallBias,
      prevShClose: latestPrev.shClose,
      currShClose: currentShClose,
      actualShPct,
      prevSupport: latestPrev.shSupport,
      prevResistance: latestPrev.shResistance,
      rangeStatus,
      directionStatus,
      reviewScore,
      topSectorsAvgPct,
      summary: `前日（${latestPrev.tradeDate}）判断「${latestPrev.overallBias}」，今日上证 ${actualShPct >= 0 ? '+' : ''}${actualShPct.toFixed(2)}%（${rangeStatus}），结果：${directionStatus}${topSectorsAvgPct !== null ? `，昨日TOP5行业今日均值 ${topSectorsAvgPct >= 0 ? '+' : ''}${topSectorsAvgPct.toFixed(2)}%` : ''}。`,
    };
  }

  return {
    historyDaysSaved: priorDays.length + 1,
    sectorContinuity,
    droppedSectors,
    yesterdayReview,
  };
}

export function buildDecisionInsightsBase(params: {
  indices: IndexRaw[];
  topBottom: TopBottomPayload;
  limitStats: MarketLimitStats;
  ladder: LimitLadderDay[];
  limitBreakPool: Array<{ drawdownFromLimitPct: number }>;
  limitBreakSummary: {
    count: number;
    avgDrawdownPct: number;
    bigLossCount: number;
    brokenRatePct: number;
  };
}): DecisionInsightsPayload {
  return {
    backtest: computeSignalBacktest(params.indices, params.topBottom),
    consensus: computeCrossIndexConsensus(params.topBottom),
    styleSpreads: computeStyleSpreads(params.indices),
    moneyEffect: computeMoneyEffect(
      params.limitStats,
      params.ladder,
      params.limitBreakPool,
      params.limitBreakSummary
    ),
    historyDaysSaved: 0,
    sectorContinuity: [],
    droppedSectors: [],
    yesterdayReview: null,
  };
}
