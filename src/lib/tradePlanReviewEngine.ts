import type {
  MarketOverviewPayload,
  TradePlanHistoryEntry,
  TradePlanHistoryEvaluation,
  TradePlanHistorySummary,
} from '../types/market';

function round(val: number, digits = 2): number {
  if (!Number.isFinite(val)) return 0;
  const p = 10 ** digits;
  return Math.round(val * p) / p;
}

function normKey(name: string): string {
  return String(name || '').trim().replace(/(行业|板块)$/, '');
}

/**
 * Pure, honest historical accuracy evaluator for prior post-market execution plans.
 * Strictly zero fabricated records: only evaluates real stored snapshots against actual next-day market data.
 */
export function buildTradePlanSnapshotEntry(
  payload: MarketOverviewPayload
): TradePlanHistoryEntry | null {
  const plan = payload.decisionInsights?.tradePlan;
  if (!plan) return null;
  const sh = payload.indices.find((i) => i.thscode === '000001.SH') || payload.indices[0];
  if (!sh || sh.lastPrice <= 0) return null;

  return {
    tradeDate: payload.tradeDate,
    savedAt: new Date().toISOString(),
    actionStance: plan.actionStance,
    centerPct: plan.allocation.centerPct,
    riskCapPct: plan.allocation.riskCapPct,
    shClose: round(sh.lastPrice, 2),
    holdingCycleLabel: plan.holdingCycle.label,
    picks: plan.picks.map((p) => ({
      sectorName: p.sectorName,
      role: p.role,
      targetWeightPct: p.targetWeightPct,
      stopLossPct: p.stopLossPct,
      takeProfitLowPct: p.takeProfitLowPct,
      takeProfitHighPct: p.takeProfitHighPct,
    })),
    avoidSectors: plan.avoidList
      .filter((a) => a.kind === '板块')
      .map((a) => a.name)
      .slice(0, 6),
    status: 'pending',
    evaluation: null,
  };
}

export function evaluatePendingPlanEntries(
  entries: TradePlanHistoryEntry[],
  currentPayload: MarketOverviewPayload,
  roundTripCostPct = 0.24
): TradePlanHistoryEntry[] {
  const curDate = currentPayload.tradeDate;
  const sh =
    currentPayload.indices.find((i) => i.thscode === '000001.SH') || currentPayload.indices[0];
  const curShClose = sh?.lastPrice ?? 0;
  if (!curShClose || curShClose <= 0) return entries;

  const sectorPctMap = new Map<string, number>();
  for (const s of currentPayload.sectors) {
    sectorPctMap.set(normKey(s.name), s.pctChange);
  }

  // Only settle the immediately preceding pending entry using currentPayload's exact single-day sector return
  // (avoids attributing a 1-day sector pctChange to a multi-day gap snapshot).
  const ordered = [...entries].sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
  const priorIdx = [...ordered]
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.tradeDate < curDate)
    .pop()?.i;

  if (priorIdx === undefined) return ordered;
  const target = ordered[priorIdx];
  if (target.status === 'evaluated') return ordered;

  const shReturnPct =
    target.shClose > 0 ? round(((curShClose - target.shClose) / target.shClose) * 100, 2) : 0;

  let weightedSum = 0;
  let weightTotal = 0;
  let hitStopLoss = false;
  let hitTakeProfit = false;
  const sectorDetails: TradePlanHistoryEvaluation['sectorDetails'] = [];

  for (const p of target.picks) {
    const pct = sectorPctMap.get(normKey(p.sectorName));
    const hasPct = typeof pct === 'number' && Number.isFinite(pct);
    sectorDetails.push({
      sectorName: p.sectorName,
      weightPct: p.targetWeightPct,
      pctChange: hasPct ? round(pct, 2) : null,
    });
    if (hasPct) {
      weightedSum += p.targetWeightPct * pct;
      weightTotal += p.targetWeightPct;
      if (pct <= -p.stopLossPct) hitStopLoss = true;
      if (pct >= p.takeProfitLowPct) hitTakeProfit = true;
    }
  }

  const weightedPickReturnPct = weightTotal > 0 ? round(weightedSum / weightTotal, 2) : 0;

  const avoidReturns: number[] = [];
  for (const av of target.avoidSectors) {
    const pct = sectorPctMap.get(normKey(av));
    if (typeof pct === 'number' && Number.isFinite(pct)) avoidReturns.push(pct);
  }
  const avgAvoidReturnPct =
    avoidReturns.length > 0
      ? round(avoidReturns.reduce((a, b) => a + b, 0) / avoidReturns.length, 2)
      : null;

  const exposure = Math.max(0, Math.min(1, target.centerPct / 100));
  // Half-turn daily rebalance cost approximation on active exposure
  const costDeductedPct = round(exposure * (roundTripCostPct * 0.5), 3);
  const simulatedNetReturnPct = round(exposure * weightedPickReturnPct - costDeductedPct, 2);
  const excessVsShPct = round(simulatedNetReturnPct - shReturnPct, 2);
  const avoidAlphaPct =
    avgAvoidReturnPct !== null ? round(weightedPickReturnPct - avgAvoidReturnPct, 2) : null;

  let verdict: TradePlanHistoryEvaluation['verdict'] = '震荡持平';
  if (weightedPickReturnPct > 0.3 && excessVsShPct >= 0 && (avoidAlphaPct === null || avoidAlphaPct >= 0)) {
    verdict = '精准命中';
  } else if (excessVsShPct >= 0.2 || (avoidAlphaPct !== null && avoidAlphaPct >= 0.5)) {
    verdict = '跑赢基准';
  } else if (simulatedNetReturnPct <= -1.2 || excessVsShPct <= -0.8 || hitStopLoss) {
    verdict = '策略失效';
  }

  const lesson =
    verdict === '精准命中'
      ? `精选方向加权 ${weightedPickReturnPct >= 0 ? '+' : ''}${weightedPickReturnPct}% 跑赢沪指（${shReturnPct >= 0 ? '+' : ''}${shReturnPct}%）且优于回避板块，执行节奏有效。`
      : verdict === '跑赢基准'
        ? `虽有波动但组合净值相对沪指超额 ${excessVsShPct >= 0 ? '+' : ''}${excessVsShPct}%，风控与回避清单发挥缓冲作用。`
        : verdict === '策略失效'
          ? `精选板块遭遇分歧回调（${weightedPickReturnPct}%），需严格复核脉冲一日游与早盘竞价承接过滤条件。`
          : `整体收益与基准基本同步，震荡市中坚持分批试错与严守止损。`;

  ordered[priorIdx] = {
    ...target,
    status: 'evaluated',
    evaluation: {
      evalTradeDate: curDate,
      shReturnPct,
      weightedPickReturnPct,
      avgAvoidReturnPct,
      excessVsShPct,
      avoidAlphaPct,
      simulatedNetReturnPct,
      costDeductedPct,
      hitStopLoss,
      hitTakeProfit,
      verdict,
      sectorDetails,
      lesson,
    },
  };

  return ordered;
}

export function summarizeTradePlanHistory(
  entries: TradePlanHistoryEntry[]
): TradePlanHistorySummary {
  const asc = [...entries].sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
  const evaluated = asc.filter((e) => e.status === 'evaluated' && e.evaluation);
  const pendingCount = asc.length - evaluated.length;

  let planNav = 1;
  let shNav = 1;
  let peak = 1;
  let maxDdPct = 0;
  let sectorWins = 0;
  let beatSh = 0;
  let avoidValid = 0;
  let avoidDenom = 0;
  let sumPick = 0;
  let sumAvoid = 0;

  for (const e of evaluated) {
    const ev = e.evaluation!;
    if (ev.weightedPickReturnPct > 0) sectorWins += 1;
    if (ev.simulatedNetReturnPct >= ev.shReturnPct) beatSh += 1;
    if (ev.avgAvoidReturnPct !== null) {
      avoidDenom += 1;
      sumAvoid += ev.avgAvoidReturnPct;
      if (ev.weightedPickReturnPct >= ev.avgAvoidReturnPct) avoidValid += 1;
    }
    sumPick += ev.weightedPickReturnPct;
    planNav *= 1 + ev.simulatedNetReturnPct / 100;
    shNav *= 1 + ev.shReturnPct / 100;
    if (planNav > peak) peak = planNav;
    const dd = ((planNav - peak) / peak) * 100;
    if (dd < maxDdPct) maxDdPct = dd;
  }

  const cumulativePlanPct = round((planNav - 1) * 100, 2);
  const cumulativeShPct = round((shNav - 1) * 100, 2);

  return {
    totalRecorded: asc.length,
    evaluatedCount: evaluated.length,
    pendingCount,
    sectorWinRatePct: evaluated.length > 0 ? round((sectorWins / evaluated.length) * 100, 1) : null,
    beatShRatePct: evaluated.length > 0 ? round((beatSh / evaluated.length) * 100, 1) : null,
    avoidEffectiveRatePct: avoidDenom > 0 ? round((avoidValid / avoidDenom) * 100, 1) : null,
    cumulativePlanPct,
    cumulativeShPct,
    excessCumulativePct: round(cumulativePlanPct - cumulativeShPct, 2),
    maxDrawdownPct: round(maxDdPct, 2),
    avgPickReturnPct: evaluated.length > 0 ? round(sumPick / evaluated.length, 2) : null,
    avgAvoidReturnPct: avoidDenom > 0 ? round(sumAvoid / avoidDenom, 2) : null,
    entries: [...asc].reverse(), // newest first for UI display
  };
}
