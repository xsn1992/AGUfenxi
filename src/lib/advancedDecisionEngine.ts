import type {
  DailyHistorySnapshot,
  DragonTigerStock,
  EmotionCycleMetrics,
  ExecutiveDecisionSignal,
  HistoricalAnalogSummary,
  HistoricalBar,
  IndexRaw,
  LimitDownStock,
  LimitDownStructure,
  MarketLimitStats,
  MarketSentimentOverall,
  MoneyEffectMetrics,
  SectorRotationItem,
  SectorRotationSummary,
  SectorScore,
  SmartMoneySectorItem,
  SmartMoneySummary,
  TomorrowForecast,
  TopBottomPayload,
  TrendRiskSwitch,
  UnifiedPositionModel,
} from '../types/market';

function round(val: number, digits = 2): number {
  if (!Number.isFinite(val)) return 0;
  const p = 10 ** digits;
  return Math.round(val * p) / p;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(val) ? val : min));
}

function calcReturnPct(bars: HistoricalBar[], lookback: number): number {
  if (bars.length < 2) return 0;
  const last = bars[bars.length - 1].close;
  const baseIdx = Math.max(0, bars.length - 1 - lookback);
  const base = bars[baseIdx].close;
  if (base <= 0 || last <= 0) return 0;
  return ((last - base) / base) * 100;
}

function calcPercentile60(bars: HistoricalBar[], fallbackPct: number): number {
  if (bars.length < 5) {
    return clamp(50 + fallbackPct * 8, 10, 90);
  }
  const slice = bars.slice(-60);
  const closes = slice.map((b) => b.close).filter((v) => v > 0);
  if (closes.length < 2) return 50;
  const lo = Math.min(...closes);
  const hi = Math.max(...closes);
  if (hi - lo <= 1e-6) return 50;
  const last = closes[closes.length - 1];
  return round(clamp(((last - lo) / (hi - lo)) * 100, 0, 100), 1);
}

/**
 * 1) Sector rotation 4-quadrant (RRG-style) & turnover crowding alert.
 */
export function computeSectorRotation(params: {
  sectors: SectorScore[];
  totalTurnoverYi: number;
  shHistory: HistoricalBar[];
  sectorHistoryMap?: Map<string, HistoricalBar[]>;
}): SectorRotationSummary {
  const { sectors, totalTurnoverYi, shHistory, sectorHistoryMap } = params;
  const shRet5 = calcReturnPct(shHistory, 5);
  const shRet20 = calcReturnPct(shHistory, 20);
  const safeTotalTurnover = Math.max(1, totalTurnoverYi);

  // Evaluate top 18 sectors by score plus bottom 4 for full rotation picture
  const pickedCodes = new Set<string>();
  const picked: SectorScore[] = [];
  for (const s of [...sectors.slice(0, 18), ...sectors.slice(-4)]) {
    if (!pickedCodes.has(s.thscode)) {
      pickedCodes.add(s.thscode);
      picked.push(s);
    }
  }

  let historyCount = 0;
  const items: SectorRotationItem[] = picked.map((s) => {
    const bars = sectorHistoryMap?.get(s.thscode) || [];
    const hasHistory = bars.length >= 10;
    if (hasHistory) historyCount += 1;

    const turnoverSharePct = round((Math.max(0, s.turnoverYi) / safeTotalTurnover) * 100, 2);
    const crowdingLevel: SectorRotationItem['crowdingLevel'] =
      turnoverSharePct >= 7.5
        ? '过热拥挤'
        : turnoverSharePct >= 4.2
          ? '活跃放量'
          : turnoverSharePct >= 1.2
            ? '正常'
            : '低迷';

    // Real relative momentum vs SH when history exists; single-day relative fallback otherwise
    const relMomentum5dPct = hasHistory
      ? round(calcReturnPct(bars, 5) - shRet5, 2)
      : round(s.pctChange - calcReturnPct(shHistory, 1), 2);
    const relMomentum20dPct = hasHistory
      ? round(calcReturnPct(bars, 20) - shRet20, 2)
      : round(relMomentum5dPct * 1.15, 2);
    const percentile60d = calcPercentile60(bars, s.pctChange);

    let quadrant: SectorRotationItem['quadrant'] = 'lagging';
    let quadrantLabel: SectorRotationItem['quadrantLabel'] = '走弱滞后';

    if (relMomentum20dPct >= 0 && relMomentum5dPct >= 0) {
      if (
        (crowdingLevel === '过热拥挤' && (percentile60d >= 68 || relMomentum20dPct >= 6)) ||
        (percentile60d >= 78 && turnoverSharePct >= 5.5)
      ) {
        quadrant = 'weakening';
        quadrantLabel = '高位拥挤';
      } else {
        quadrant = 'leading';
        quadrantLabel = '趋势领涨';
      }
    } else if (relMomentum20dPct < 0 && relMomentum5dPct >= 0) {
      quadrant = 'improving';
      quadrantLabel = '低位启动';
    } else if (relMomentum20dPct >= 0 && relMomentum5dPct < 0) {
      quadrant = 'weakening';
      quadrantLabel = '高位拥挤';
    } else {
      quadrant = 'lagging';
      quadrantLabel = '走弱滞后';
    }

    return {
      thscode: s.thscode,
      name: s.name,
      score: s.score,
      pctChange: s.pctChange,
      turnoverYi: s.turnoverYi,
      turnoverSharePct,
      crowdingLevel,
      relMomentum5dPct,
      relMomentum20dPct,
      percentile60d,
      hasHistory,
      quadrant,
      quadrantLabel,
    };
  });

  const leadingCount = items.filter((i) => i.quadrant === 'leading').length;
  const improvingCount = items.filter((i) => i.quadrant === 'improving').length;
  const weakeningCount = items.filter((i) => i.quadrant === 'weakening').length;
  const laggingCount = items.filter((i) => i.quadrant === 'lagging').length;
  const crowdedSectors = items
    .filter((i) => i.crowdingLevel === '过热拥挤' || i.quadrant === 'weakening')
    .sort((a, b) => b.turnoverSharePct - a.turnoverSharePct)
    .slice(0, 4)
    .map((i) => i.name);

  const summary =
    historyCount > 0
      ? `已基于 ${historyCount} 个行业板块真实日线定位四象限：趋势领涨 ${leadingCount} 个、低位启动 ${improvingCount} 个、高位拥挤 ${weakeningCount} 个、走弱滞后 ${laggingCount} 个${crowdedSectors.length > 0 ? `；需警惕拥挤分歧：${crowdedSectors.join('、')}` : ''}。`
      : `当前展示当日相对强弱与成交占比拥挤度（趋势领涨 ${leadingCount} / 低位启动 ${improvingCount} / 高位拥挤 ${weakeningCount} / 走弱滞后 ${laggingCount}），接入历史日线后自动升级为 20/60 日真实轮动轨迹。`;

  return {
    items,
    historyCount,
    leadingCount,
    improvingCount,
    weakeningCount,
    laggingCount,
    crowdedSectors,
    summary,
  };
}

function classifyMoneyConsensus(org: number, hot: number): SmartMoneySectorItem['consensusLabel'] {
  const th = 200; // 200万 threshold to avoid noise
  if (org > th && hot > th) return '机构游资共振';
  if (org < -th && hot < -th) return '双双净卖';
  if ((org > th && hot < -th) || (org < -th && hot > th)) return '资金分歧';
  if (org > th) return '机构主导';
  if (hot > th) return '游资主导';
  if (org < -th && hot <= th) return '单边净卖';
  if (hot < -th && org <= th) return '单边净卖';
  return '资金分歧';
}

/**
 * 2A) Institutional vs Hot-Money Dragon-Tiger consensus aggregation by sector/concept.
 */
export function computeSmartMoneyConsensus(
  dragonTigerList: DragonTigerStock[],
  stockIndustryMap?: Map<string, string[]>
): SmartMoneySummary {
  let totalOrgNetWan = 0;
  let totalHotMoneyNetWan = 0;
  let totalLhbNetWan = 0;

  const bucket = new Map<string, { org: number; hot: number; total: number; count: number }>();

  for (const st of dragonTigerList) {
    const org = Number.isFinite(st.orgNetValueWan) ? st.orgNetValueWan : 0;
    const hot = Number.isFinite(st.hotMoneyNetValueWan) ? st.hotMoneyNetValueWan : 0;
    const tot = Number.isFinite(st.netValueWan) ? st.netValueWan : org + hot;
    totalOrgNetWan += org;
    totalHotMoneyNetWan += hot;
    totalLhbNetWan += tot;

    const code = String(st.thscode || '').toUpperCase();
    const rawIndustries = stockIndustryMap?.get(code) || [];
    // Keep readable Chinese names (skip pure codes like 881129.TI)
    const labelName =
      rawIndustries.find((x) => !/^\d{6}\.[A-Z]+$/i.test(x)) ||
      st.concepts.find((c) => c && c.length <= 8) ||
      '其他活跃';

    const cur = bucket.get(labelName) || { org: 0, hot: 0, total: 0, count: 0 };
    cur.org += org;
    cur.hot += hot;
    cur.total += tot;
    cur.count += 1;
    bucket.set(labelName, cur);
  }

  const topSectors: SmartMoneySectorItem[] = [...bucket.entries()]
    .map(([name, v]) => ({
      name,
      orgNetWan: Math.round(v.org),
      hotMoneyNetWan: Math.round(v.hot),
      totalNetWan: Math.round(v.total),
      stockCount: v.count,
      consensusLabel: classifyMoneyConsensus(v.org, v.hot),
    }))
    .sort((a, b) => Math.abs(b.totalNetWan) - Math.abs(a.totalNetWan))
    .slice(0, 8);

  totalOrgNetWan = Math.round(totalOrgNetWan);
  totalHotMoneyNetWan = Math.round(totalHotMoneyNetWan);
  totalLhbNetWan = Math.round(totalLhbNetWan);

  let overallLabel: SmartMoneySummary['overallLabel'] = '机构游资分歧';
  if (totalOrgNetWan > 0 && totalHotMoneyNetWan > 0) overallLabel = '机构游资共振';
  else if (totalOrgNetWan < 0 && totalHotMoneyNetWan < 0) overallLabel = '资金净流出偏空';
  else if (totalOrgNetWan > 0 && totalHotMoneyNetWan <= 0) overallLabel = '机构主导流入';
  else if (totalHotMoneyNetWan > 0 && totalOrgNetWan <= 0) overallLabel = '游资主导博弈';

  const fmtYi = (wan: number) => `${wan >= 0 ? '+' : ''}${(wan / 10000).toFixed(2)}亿`;
  const summary = `龙虎榜机构净额 ${fmtYi(totalOrgNetWan)}、游资净额 ${fmtYi(totalHotMoneyNetWan)}，整体呈「${overallLabel}」。`;

  return {
    totalOrgNetWan,
    totalHotMoneyNetWan,
    totalLhbNetWan,
    overallLabel,
    summary,
    topSectors,
  };
}

/**
 * 2B) Limit-down pool structure (consecutive limit-downs & high-board crash / nuclear button counts).
 */
export function computeLimitDownStructure(
  limitDownPool: LimitDownStock[],
  totalLimitDownCount: number
): LimitDownStructure {
  const sampleCount = limitDownPool.length;
  const effectiveTotal = Math.max(totalLimitDownCount, sampleCount);
  const consecutiveCount = limitDownPool.filter((s) => s.continueDays >= 2).length;
  const maxConsecutiveDays = limitDownPool.reduce((m, s) => Math.max(m, s.continueDays), 0);
  const bigDropCount = limitDownPool.filter((s) => s.pctChange <= -9.5).length;
  const highBoardCrashCount = limitDownPool.filter(
    (s) =>
      s.continueDays >= 2 ||
      /高位|连板|退潮|异动/.test(s.reason) ||
      (s.turnoverRatioPct >= 18 && s.pctChange <= -9.5)
  ).length;

  let pressureLevel: LimitDownStructure['pressureLevel'] = 'mild';
  let pressureLabel: LimitDownStructure['pressureLabel'] = '抛压可控';
  if (effectiveTotal >= 35 || consecutiveCount >= 8 || highBoardCrashCount >= 6) {
    pressureLevel = 'severe';
    pressureLabel = '恐慌杀跌';
  } else if (effectiveTotal >= 18 || consecutiveCount >= 3 || highBoardCrashCount >= 3) {
    pressureLevel = 'caution';
    pressureLabel = '局部退潮';
  }

  const summary =
    sampleCount > 0
      ? `跌停共 ${effectiveTotal} 家（明细采样 ${sampleCount} 家）：连跌停 ${consecutiveCount} 家（最高 ${maxConsecutiveDays} 连跌）、高位/高换手核按钮特征 ${highBoardCrashCount} 家，抛压评级「${pressureLabel}」。`
      : `跌停共 ${effectiveTotal} 家，当前暂无逐股跌停池明细样本，抛压评级「${pressureLabel}」。`;

  return {
    totalCount: effectiveTotal,
    sampleCount,
    consecutiveCount,
    bigDropCount,
    highBoardCrashCount,
    maxConsecutiveDays,
    pressureLevel,
    pressureLabel,
    summary,
    sampleStocks: [...limitDownPool]
      .sort((a, b) => b.continueDays - a.continueDays || a.pctChange - b.pctChange)
      .slice(0, 12),
  };
}

/**
 * 3) Yesterday limit-up / limit-break next-day real premium + emotion cycle phase.
 */
export function computeEmotionCycle(params: {
  tradeDate: string;
  limitStats: MarketLimitStats;
  brokenRatePct: number;
  maxBoardHeight: number;
  history: DailyHistorySnapshot[];
  prevStockSnapshots?: Map<string, { openPrice: number; lastPrice: number; prevPrice: number }>;
}): EmotionCycleMetrics {
  const { tradeDate, limitStats, brokenRatePct, maxBoardHeight, history, prevStockSnapshots } = params;
  const priorDays = history
    .filter((h) => h.tradeDate < tradeDate)
    .sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
  const latestPrev = priorDays.length > 0 ? priorDays[priorDays.length - 1] : null;

  const luSnap = latestPrev?.limitUpSnapshot || [];
  const lbSnap = latestPrev?.limitBreakSnapshot || [];

  const openPrems: number[] = [];
  const closePrems: number[] = [];
  let bigDrops = 0;

  if (prevStockSnapshots && luSnap.length > 0) {
    for (const st of luSnap) {
      const code = String(st.thscode || '').toUpperCase();
      if (!code) continue;
      const q = prevStockSnapshots.get(code);
      const base = q && q.prevPrice > 0 ? q.prevPrice : st.lastPrice;
      if (!q || base <= 0) continue;
      if (q.openPrice > 0) openPrems.push(((q.openPrice - base) / base) * 100);
      if (q.lastPrice > 0) {
        const ret = ((q.lastPrice - base) / base) * 100;
        closePrems.push(ret);
        if (ret <= -5) bigDrops += 1;
      }
    }
  }

  const breakNextRets: number[] = [];
  if (prevStockSnapshots && lbSnap.length > 0) {
    for (const st of lbSnap) {
      const code = String(st.thscode || '').toUpperCase();
      if (!code) continue;
      const q = prevStockSnapshots.get(code);
      const base = q && q.prevPrice > 0 ? q.prevPrice : st.lastPrice;
      if (!q || base <= 0 || q.lastPrice <= 0) continue;
      breakNextRets.push(((q.lastPrice - base) / base) * 100);
    }
  }

  const avg = (arr: number[]) => (arr.length > 0 ? round(arr.reduce((a, b) => a + b, 0) / arr.length, 2) : null);
  const avgOpenPremiumPct = avg(openPrems);
  const avgClosePremiumPct = avg(closePrems);
  const brokenBigDropRatePct =
    closePrems.length > 0 ? round((bigDrops / closePrems.length) * 100, 1) : null;
  const limitBreakNextAvgPct = avg(breakNextRets);
  const hasYesterdayPremium = closePrems.length > 0;

  const downUpRatio = limitStats.limitDownCount / Math.max(1, limitStats.limitUpCount);
  const sealPct = limitStats.sealRate * 100;

  let phase: EmotionCycleMetrics['phase'] = 'chaos';
  let phaseLabel: EmotionCycleMetrics['phaseLabel'] = '混沌震荡';

  if (
    downUpRatio >= 0.7 ||
    limitStats.limitDownCount >= 35 ||
    (brokenBigDropRatePct !== null && brokenBigDropRatePct >= 28) ||
    (avgClosePremiumPct !== null && avgClosePremiumPct <= -1.8)
  ) {
    phase = 'ebb_tide';
    phaseLabel = '退潮期';
  } else if (
    limitStats.limitUpCount >= 75 &&
    (brokenRatePct >= 28 || sealPct < 70)
  ) {
    phase = 'climax_diverge';
    phaseLabel = '高潮分歧';
  } else if (
    limitStats.limitUpCount >= 52 &&
    sealPct >= 75 &&
    downUpRatio <= 0.45 &&
    maxBoardHeight >= 4 &&
    (avgClosePremiumPct === null || avgClosePremiumPct >= 0.8)
  ) {
    phase = 'main_rise';
    phaseLabel = '主升发酵';
  } else if (
    limitStats.limitUpCount <= 40 &&
    limitStats.limitDownCount <= 22 &&
    sealPct >= 62
  ) {
    phase = 'ice_start';
    phaseLabel = '冰点启动';
  } else {
    phase = 'chaos';
    phaseLabel = '混沌震荡';
  }

  const premText = hasYesterdayPremium
    ? `昨日涨停今日均开盘溢价 ${avgOpenPremiumPct !== null ? `${avgOpenPremiumPct >= 0 ? '+' : ''}${avgOpenPremiumPct.toFixed(2)}%` : '—'}、收盘溢价 ${avgClosePremiumPct !== null ? `${avgClosePremiumPct >= 0 ? '+' : ''}${avgClosePremiumPct.toFixed(2)}%` : '—'}（大跌≥5%占 ${brokenBigDropRatePct?.toFixed(1)}%）。`
    : '昨日涨停快照已纳入归档，下一交易日收盘后自动结算真实次日溢价率与核按钮占比。';

  const summary = `当前短线周期定位「${phaseLabel}」（涨停 ${limitStats.limitUpCount} / 跌停 ${limitStats.limitDownCount} / 封板率 ${sealPct.toFixed(1)}% / 炸板率 ${brokenRatePct.toFixed(1)}% / 最高 ${maxBoardHeight} 板）。${premText}`;

  return {
    phase,
    phaseLabel,
    summary,
    hasYesterdayPremium,
    yesterdayLimitUpCount: luSnap.length,
    matchedLimitUpCount: closePrems.length,
    avgOpenPremiumPct,
    avgClosePremiumPct,
    brokenBigDropRatePct,
    yesterdayBreakCount: lbSnap.length,
    limitBreakNextAvgPct,
  };
}

/**
 * 4) Multi-index MA20/MA60 trend filter switch & ATR volatility risk cap.
 */
export function computeTrendRiskSwitch(
  indices: IndexRaw[],
  topBottom: TopBottomPayload
): TrendRiskSwitch {
  const byCode = new Map(indices.map((i) => [i.thscode, i]));
  const indexFlags: TrendRiskSwitch['indexFlags'] = [];

  for (const tb of topBottom.indices) {
    const raw = byCode.get(tb.thscode);
    const bars = raw?.history || [];
    const lastClose = tb.lastPrice;
    const aboveMa20 = tb.technicals.ma20 > 0 ? lastClose >= tb.technicals.ma20 : false;
    const aboveMa60 =
      tb.technicals.ma60 !== null && tb.technicals.ma60 > 0 ? lastClose >= tb.technicals.ma60 : false;
    const atrPct = lastClose > 0 ? round((tb.technicals.atr14 / lastClose) * 100, 2) : 0;

    const peak60 =
      bars.length > 0
        ? Math.max(...bars.slice(-60).map((b) => Math.max(b.high, b.close)))
        : lastClose;
    const drawdownFrom60dHighPct =
      peak60 > 0 ? round(((lastClose - peak60) / peak60) * 100, 2) : 0;

    indexFlags.push({
      thscode: tb.thscode,
      shortName: tb.shortName,
      aboveMa20,
      aboveMa60,
      atrPct,
      drawdownFrom60dHighPct,
    });
  }

  const totalIndices = indexFlags.length;
  const aboveMa20Count = indexFlags.filter((f) => f.aboveMa20).length;
  const aboveMa60Count = indexFlags.filter((f) => f.aboveMa60).length;
  const avgAtrPct =
    totalIndices > 0
      ? round(indexFlags.reduce((a, f) => a + f.atrPct, 0) / totalIndices, 2)
      : 0;
  const avgDrawdownFrom60dHighPct =
    totalIndices > 0
      ? round(indexFlags.reduce((a, f) => a + f.drawdownFrom60dHighPct, 0) / totalIndices, 2)
      : 0;

  const volatilityLabel: TrendRiskSwitch['volatilityLabel'] =
    avgAtrPct >= 2.2 ? '高波放大' : avgAtrPct >= 1.2 ? '中波常态' : '低波平稳';

  let mode: TrendRiskSwitch['mode'] = 'choppy';
  let modeLabel: TrendRiskSwitch['modeLabel'] = '震荡摩擦';
  let riskCapPositionPct = 60;

  if (aboveMa20Count >= Math.ceil(totalIndices * 0.625) && aboveMa60Count >= Math.ceil(totalIndices * 0.5)) {
    mode = 'tailwind';
    modeLabel = '趋势顺风';
    riskCapPositionPct = volatilityLabel === '高波放大' ? 75 : 85;
  } else if (aboveMa20Count <= Math.floor(totalIndices * 0.25) && aboveMa60Count <= Math.floor(totalIndices * 0.25)) {
    mode = 'defense';
    modeLabel = '破位防守';
    riskCapPositionPct = volatilityLabel === '高波放大' ? 35 : 45;
  } else {
    mode = 'choppy';
    modeLabel = '震荡摩擦';
    riskCapPositionPct = volatilityLabel === '高波放大' ? 50 : 65;
  }

  // Volatility-aware swing stop / drawdown warning (approx. 2.2x daily ATR, bounded 3%~8%)
  const drawdownWarningPct = round(clamp(avgAtrPct * 2.2, 3.0, 8.0), 1);

  const guidance =
    mode === 'defense'
      ? `趋势开关为「破位防守」（仅 ${aboveMa20Count}/${totalIndices} 只站上 MA20、${aboveMa60Count}/${totalIndices} 只站上 MA60）。即使指标偏低也宜按左侧分批控制节奏、不急于重仓，风险上限建议 ≤${riskCapPositionPct}%，组合波段回撤警戒 -${drawdownWarningPct}%。`
      : mode === 'tailwind'
        ? `趋势开关为「趋势顺风」（${aboveMa20Count}/${totalIndices} 只站上 MA20、${aboveMa60Count}/${totalIndices} 只站上 MA60，波动 ${avgAtrPct}%）。可围绕主线右侧跟随，风险上限参考 ${riskCapPositionPct}%，回撤警戒 -${drawdownWarningPct}%。`
        : `趋势开关为「震荡摩擦」（${aboveMa20Count}/${totalIndices} 只站上 MA20、${aboveMa60Count}/${totalIndices} 只站上 MA60，距60日高点均回撤 ${avgDrawdownFrom60dHighPct}%）。建议高抛低吸轮动应对，风险上限参考 ${riskCapPositionPct}%，单段回撤警戒 -${drawdownWarningPct}%。`;

  return {
    mode,
    modeLabel,
    totalIndices,
    aboveMa20Count,
    aboveMa60Count,
    avgAtrPct,
    avgDrawdownFrom60dHighPct,
    volatilityLabel,
    riskCapPositionPct,
    drawdownWarningPct,
    guidance,
    indexFlags,
  };
}

/**
 * 5) Executive 3-second decision signal: reconciles short-term emotion vs index trend,
 * highlights conflicts, focus/caution sectors, and concrete next-day execution rules.
 */
export function computeExecutiveDecisionSignal(params: {
  marketSentiment: MarketSentimentOverall;
  limitStats: MarketLimitStats;
  topBottom: TopBottomPayload;
  forecast: TomorrowForecast;
  sectors: SectorScore[];
  trendRisk?: TrendRiskSwitch;
  emotionCycle?: EmotionCycleMetrics;
  moneyEffect?: MoneyEffectMetrics;
  sectorRotation?: SectorRotationSummary;
  limitDownStructure?: LimitDownStructure;
  smartMoney?: SmartMoneySummary;
  historicalAnalogs?: HistoricalAnalogSummary;
}): ExecutiveDecisionSignal {
  const {
    marketSentiment,
    limitStats,
    topBottom,
    forecast,
    sectors,
    trendRisk,
    emotionCycle,
    moneyEffect,
    sectorRotation,
    limitDownStructure,
    smartMoney,
    historicalAnalogs,
  } = params;

  const primary =
    topBottom.indices.find((i) => i.thscode === topBottom.primaryIndexCode) || topBottom.indices[0];
  const sentScore = marketSentiment.score;
  const riskCap = trendRisk?.riskCapPositionPct ?? 70;
  const trendMode = trendRisk?.mode ?? 'choppy';
  const cyclePhase = emotionCycle?.phase ?? 'chaos';
  const downPressure = limitDownStructure?.pressureLevel ?? 'mild';

  let signal: ExecutiveDecisionSignal['signal'] = 'balance';
  let signalLabel: ExecutiveDecisionSignal['signalLabel'] = '谨慎轮动';
  let hasConflict = false;
  let conflictTitle: string | null = null;

  if (trendMode === 'defense' && (sentScore >= 58 || cyclePhase === 'main_rise')) {
    signal = 'selective';
    signalLabel = '轻指数重主线';
    hasConflict = true;
    conflictTitle = `短线情绪偏暖(${sentScore}分/${emotionCycle?.phaseLabel ?? '活跃'}) vs 趋势破位(${trendRisk?.aboveMa20Count ?? 0}/${trendRisk?.totalIndices ?? 8}站上MA20)`;
  } else if (trendMode === 'defense' && (downPressure === 'severe' || sentScore < 42)) {
    signal = 'defense';
    signalLabel = '防守观望';
  } else if (trendMode === 'tailwind' && sentScore >= 60 && downPressure !== 'severe' && cyclePhase !== 'ebb_tide') {
    signal = 'attack';
    signalLabel = '积极进攻';
  } else if (cyclePhase === 'ebb_tide' || downPressure === 'severe') {
    signal = 'defense';
    signalLabel = '防守观望';
    if (topBottom.overallRiskScore <= 38) {
      hasConflict = true;
      conflictTitle = `指数位置偏低(${topBottom.overallRiskScore}分) vs 短线退潮(跌停${limitStats.limitDownCount}家)`;
    }
  } else {
    signal = 'balance';
    signalLabel = '谨慎轮动';
    if (trendMode === 'tailwind' && sentScore < 45) {
      hasConflict = true;
      conflictTitle = `趋势尚在多头(${trendRisk?.aboveMa20Count ?? 0}/${trendRisk?.totalIndices ?? 8}站上MA20) vs 短线情绪偏冷(${sentScore}分)`;
    }
  }

  // Single-source-of-truth unified position band reconciling:
  // 1) short-term emotion anchor (forecast.recommendedPositionPct)
  // 2) medium-term valuation/mean-reversion anchor (topBottom.recommendedTotalPositionPct)
  // 3) historical analog tilt (-5 / 0 / +5)
  // 4) trend & ATR volatility hard cap (riskCap)
  const bandNums = forecast.recommendedPositionPct.match(/\d+/g)?.map(Number) || [];
  const emotionAnchorPct =
    bandNums.length >= 2
      ? Math.round((bandNums[0] + bandNums[1]) / 2)
      : bandNums[0] ?? 45;
  const valuationAnchorPct = Number.isFinite(topBottom.recommendedTotalPositionPct)
    ? Math.round(topBottom.recommendedTotalPositionPct)
    : emotionAnchorPct;
  const wEmotion = trendMode === 'defense' ? 0.6 : trendMode === 'tailwind' ? 0.45 : 0.5;
  const wValuation = 1 - wEmotion;
  const analogTiltPct =
    historicalAnalogs && historicalAnalogs.matchCount > 0
      ? historicalAnalogs.bias === 'bull'
        ? 5
        : historicalAnalogs.bias === 'bear'
          ? -5
          : 0
      : 0;
  const rawComposite = emotionAnchorPct * wEmotion + valuationAnchorPct * wValuation + analogTiltPct;
  const cappedByRisk = rawComposite > riskCap || Math.max(emotionAnchorPct, valuationAnchorPct) > riskCap;
  const high =
    rawComposite >= riskCap
      ? Math.max(15, riskCap)
      : clamp(Math.round((rawComposite + 5) / 5) * 5, 15, Math.max(15, riskCap));
  const low = clamp(high - 10, 10, high - 5);
  const centerPct = Math.round((low + high) / 2);
  const unifiedBand = `${low}% - ${high}%`;

  const formulaParts = [
    `短线情绪 ${emotionAnchorPct}%×${Math.round(wEmotion * 100)}%`,
    `顶底估值 ${valuationAnchorPct}%×${Math.round(wValuation * 100)}%`,
    analogTiltPct !== 0 ? `相似盘面 ${analogTiltPct > 0 ? '+' : ''}${analogTiltPct}%` : '',
  ].filter(Boolean);
  const formulaNote = cappedByRisk
    ? `${formulaParts.join(' + ')} → 受${trendRisk?.modeLabel ?? '趋势风控'}上限 ≤${riskCap}% 收敛为 ${unifiedBand}`
    : `${formulaParts.join(' + ')} → 综合建议 ${unifiedBand}（风控上限 ≤${riskCap}%）`;

  const positionModel: UnifiedPositionModel = {
    band: unifiedBand,
    centerPct,
    emotionAnchorPct,
    emotionBand: forecast.recommendedPositionPct,
    valuationAnchorPct,
    valuationBand: topBottom.recommendedTotalPositionBand,
    riskCapPct: riskCap,
    analogTiltPct,
    cappedByRisk,
    formulaNote,
  };

  const effectivePositionBand = cappedByRisk
    ? `${unifiedBand}（上限 ≤ ${riskCap}%）`
    : unifiedBand;

  const crowdedSet = new Set(sectorRotation?.crowdedSectors || []);
  const focusDirections = sectors
    .filter((s) => s.category === 'strong_main' || s.category === 'active_rotation')
    .sort((a, b) => {
      const ac = crowdedSet.has(a.name) ? 1 : 0;
      const bc = crowdedSet.has(b.name) ? 1 : 0;
      if (ac !== bc) return ac - bc;
      return b.score - a.score;
    })
    .slice(0, 2)
    .map((s) => `${s.name}(${s.score}分${crowdedSet.has(s.name) ? '·防拥挤' : ''})`);

  const cautionNames = new Set<string>();
  for (const name of sectorRotation?.crowdedSectors || []) {
    if (cautionNames.size < 2) cautionNames.add(`${name}(拥挤分歧)`);
  }
  for (const s of [...sectors].reverse()) {
    if (cautionNames.size >= 3) break;
    if (s.category === 'risk_avoid') cautionNames.add(`${s.name}(弱势)`);
  }
  const cautionDirections = [...cautionNames].slice(0, 3);

  const moneyText = moneyEffect
    ? `赚钱效应 ${moneyEffect.score}分(${moneyEffect.label})`
    : `封板率 ${(limitStats.sealRate * 100).toFixed(1)}%`;
  const lhbText = smartMoney ? `，龙虎榜「${smartMoney.overallLabel}」` : '';

  const coreThesis = hasConflict
    ? `当前出现多空背离：${conflictTitle}。${moneyText}${lhbText}；建议不追高后排跟风，总风险暴露收敛至 ${riskCap}% 以内。`
    : `当前综合信号「${signalLabel}」：短线周期「${emotionCycle?.phaseLabel ?? '震荡'}」，趋势开关「${trendRisk?.modeLabel ?? '震荡'}」，${moneyText}${lhbText}，参考仓位 ${effectivePositionBand}。`;

  const actionRules: ExecutiveDecisionSignal['actionRules'] = [
    {
      stage: '开盘验证',
      detail: `盯住昨日涨停溢价与开盘跌停家数：若跌停扩容超 ${Math.max(25, limitStats.limitDownCount + 10)} 家或封板率跌破 65%，暂停新开仓。`,
    },
    {
      stage: '盘中节奏',
      detail: primary
        ? `${primary.shortName}下方低吸锚点 ${primary.bottomAnchor}、上方减仓锚点 ${primary.topAnchor}；无量冲高宜兑现，放量突破再跟随。`
        : '围绕强主线前排低吸轮动，无量脉冲以兑现为主。',
    },
    {
      stage: '风控铁律',
      detail: `单段回撤警戒 -${trendRisk?.drawdownWarningPct ?? 4.5}%（基于均ATR ${trendRisk?.avgAtrPct ?? 1.8}%），严格遵守总仓位上限 ≤${riskCap}%。`,
    },
  ];

  return {
    signal,
    signalLabel,
    effectivePositionBand,
    positionModel,
    hasConflict,
    conflictTitle,
    coreThesis,
    focusDirections,
    cautionDirections,
    actionRules,
  };
}

