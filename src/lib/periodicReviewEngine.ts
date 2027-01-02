import type {
  EtfStrategyResult,
  PeriodicReviewPayload,
  PeriodicReviewPeriod,
  TradePlanHistoryEntry,
} from '../types/market';

function round(v: number, d = 2): number {
  if (!Number.isFinite(v)) return 0;
  const p = 10 ** d;
  return Math.round(v * p) / p;
}

function getIsoWeekKey(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return dateStr.slice(0, 7);
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function aggregatePlanEntries(
  entries: TradePlanHistoryEntry[],
  kind: 'week' | 'month',
  etfMonthlyMap: Map<string, { strategyPct: number; benchmarkPct: number; topHolding: string }>
): PeriodicReviewPeriod[] {
  const groups = new Map<string, TradePlanHistoryEntry[]>();
  for (const e of entries) {
    if (e.status !== 'evaluated' || !e.evaluation) continue;
    const key = kind === 'week' ? getIsoWeekKey(e.tradeDate) : e.tradeDate.slice(0, 7);
    const list = groups.get(key) || [];
    list.push(e);
    groups.set(key, list);
  }

  // Also include ETF focus-year months even if no trade-plan snapshot was evaluated that month
  if (kind === 'month') {
    for (const ym of etfMonthlyMap.keys()) {
      if (!groups.has(ym)) groups.set(ym, []);
    }
  }

  const keys = [...groups.keys()].sort().reverse().slice(0, kind === 'week' ? 8 : 12);
  return keys.map((key) => {
    const list = groups.get(key) || [];
    const etfM = kind === 'month' ? etfMonthlyMap.get(key) : undefined;
    if (list.length === 0 && etfM) {
      return {
        periodKey: key,
        label: `${key.slice(5)}月`,
        kind,
        tradeDaysCount: 0,
        planReturnPct: null,
        shReturnPct: round(etfM.benchmarkPct, 2),
        excessPct: round(etfM.strategyPct - etfM.benchmarkPct, 2),
        etfReturnPct: round(etfM.strategyPct, 2),
        winRatePct: null,
        topHolding: etfM.topHolding,
        note: `ETF实证主导持仓「${etfM.topHolding}」，相对沪深300 ${etfM.strategyPct - etfM.benchmarkPct >= 0 ? '+' : ''}${round(etfM.strategyPct - etfM.benchmarkPct, 2)}%`,
      };
    }

    let planNav = 1;
    let shNav = 1;
    let wins = 0;
    for (const e of list) {
      const ev = e.evaluation!;
      planNav *= 1 + ev.simulatedNetReturnPct / 100;
      shNav *= 1 + ev.shReturnPct / 100;
      if (ev.simulatedNetReturnPct > 0) wins += 1;
    }
    const planRet = round((planNav - 1) * 100, 2);
    const shRet = round((shNav - 1) * 100, 2);
    const excess = round(planRet - shRet, 2);
    const winRate = round((wins / list.length) * 100, 1);

    return {
      periodKey: key,
      label: kind === 'month' ? `${key.slice(5)}月` : key,
      kind,
      tradeDaysCount: list.length,
      planReturnPct: planRet,
      shReturnPct: shRet,
      excessPct: excess,
      etfReturnPct: etfM ? round(etfM.strategyPct, 2) : null,
      winRatePct: etfM ? winRate : winRate,
      topHolding: etfM?.topHolding ?? null,
      note:
        excess >= 0
          ? `${list.length}日实盘方案跑赢基准 +${excess}%（日胜率 ${winRate}%）`
          : `${list.length}日实盘方案跑输基准 ${excess}%（建议检查止损纪律与拥挤度）`,
    };
  });
}

export function buildPeriodicReview(params: {
  entries: TradePlanHistoryEntry[];
  etfStrategy?: EtfStrategyResult | null;
}): PeriodicReviewPayload {
  const { entries, etfStrategy } = params;
  const etfMonthlyMap = new Map<string, { strategyPct: number; benchmarkPct: number; topHolding: string }>();
  for (const m of etfStrategy?.metrics.monthlyFocusYear || []) {
    etfMonthlyMap.set(m.month, {
      strategyPct: m.strategyPct,
      benchmarkPct: m.benchmarkPct,
      topHolding: m.topHolding,
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    weekly: aggregatePlanEntries(entries, 'week', etfMonthlyMap),
    monthly: aggregatePlanEntries(entries, 'month', etfMonthlyMap),
    driftSummary: etfStrategy
      ? {
          profileLabel: etfStrategy.label,
          status: etfStrategy.driftMonitor.status,
          statusLabel: etfStrategy.driftMonitor.statusLabel,
          diagnosis: etfStrategy.driftMonitor.diagnosis,
          rolling60dSharpe: etfStrategy.driftMonitor.rolling60dSharpe,
          rolling120dSharpe: etfStrategy.driftMonitor.rolling120dSharpe,
          rolling60dDdPct: etfStrategy.driftMonitor.rolling60dDdPct,
        }
      : null,
  };
}
