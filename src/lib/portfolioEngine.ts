import type {
  EtfStrategyResult,
  PortfolioLedger,
  PortfolioOrderSuggestion,
  PortfolioPositionValued,
  PortfolioValuationSummary,
} from '../types/market';

function round(v: number, d = 2): number {
  if (!Number.isFinite(v)) return 0;
  const p = 10 ** d;
  const r = Math.round(v * p) / p;
  return Object.is(r, -0) ? 0 : r;
}

/**
 * Floors an A-share / ETF order share count to the nearest 100-share lot.
 */
export function roundToLot(rawShares: number, lotSize = 100): number {
  if (!Number.isFinite(rawShares) || rawShares === 0) return 0;
  const sign = rawShares >= 0 ? 1 : -1;
  const res = sign * Math.floor(Math.abs(rawShares) / lotSize) * lotSize;
  return res === 0 ? 0 : res;
}

/**
 * Evaluates real portfolio holdings, floating PnL, trailing stop prices, monthly drawdown,
 * and 100-share lot-rounded order suggestions against an active ETF strategy signal.
 */
export function evaluatePortfolioLedger(params: {
  ledger: PortfolioLedger;
  strategy?: EtfStrategyResult | null;
  livePricesByCode?: Record<string, number>;
  trailingStopPct?: number;
  exposureCapPct?: number; // optional cross-module circuit breaker cap (0..100)
}): PortfolioValuationSummary {
  const { ledger, strategy, livePricesByCode = {}, trailingStopPct = 9, exposureCapPct } = params;
  const stopMult = 1 - Math.max(0.01, Math.min(0.3, trailingStopPct / 100));

  const strategyMap = new Map((strategy?.universeTable || []).map((u) => [u.code.toUpperCase(), u]));

  let holdingsValue = 0;
  let totalCostValue = 0;

  const valuedPositions: PortfolioPositionValued[] = ledger.positions.map((pos) => {
    const code = pos.code.toUpperCase();
    const signal = strategyMap.get(code);
    const livePx = Number(livePricesByCode[code] ?? signal?.close ?? 0);
    const lastPrice = livePx > 0 ? livePx : pos.lastPrice > 0 ? pos.lastPrice : pos.costPrice;
    const peakPrice = Math.max(pos.peakPrice || 0, lastPrice, pos.costPrice);
    const marketValue = pos.shares * lastPrice;
    const costValue = pos.shares * pos.costPrice;
    const pnlYuan = marketValue - costValue;
    const pnlPct = costValue > 0 ? (pnlYuan / costValue) * 100 : 0;
    const drawdownFromPeakPct = peakPrice > 0 ? ((lastPrice - peakPrice) / peakPrice) * 100 : 0;
    const trailingStopPrice =
      pos.assetType === 'etf' && signal?.bucket === 'bond'
        ? round(lastPrice * 0.985, 3)
        : round(peakPrice * stopMult, 3);
    const stopTriggered = pos.shares > 0 && lastPrice <= trailingStopPrice;

    holdingsValue += marketValue;
    totalCostValue += costValue;

    return {
      ...pos,
      code,
      lastPrice: round(lastPrice, 3),
      peakPrice: round(peakPrice, 3),
      marketValue: round(marketValue, 2),
      costValue: round(costValue, 2),
      pnlYuan: round(pnlYuan, 2),
      pnlPct: round(pnlPct, 2),
      weightPct: 0,
      drawdownFromPeakPct: round(drawdownFromPeakPct, 2),
      trailingStopPrice,
      stopTriggered,
    };
  });

  // Total equity: treat ledger.totalCapital as base capital plus floating PnL when positions cost <= totalCapital
  const totalPnlYuan = holdingsValue - totalCostValue;
  const totalEquity = Math.max(0, ledger.totalCapital + totalPnlYuan);
  const cashAvailable = Math.max(0, totalEquity - holdingsValue);
  const exposurePct = totalEquity > 0 ? (holdingsValue / totalEquity) * 100 : 0;
  const totalPnlPct = ledger.totalCapital > 0 ? (totalPnlYuan / ledger.totalCapital) * 100 : 0;
  const baseEq = ledger.monthStartEquity > 0 ? ledger.monthStartEquity : ledger.totalCapital;
  const monthlyDrawdownPct = baseEq > 0 ? Math.min(0, ((totalEquity - baseEq) / baseEq) * 100) : 0;

  for (const vp of valuedPositions) {
    vp.weightPct = totalEquity > 0 ? round((vp.marketValue / totalEquity) * 100, 1) : 0;
  }

  // Average execution slippage across recorded fills
  const slipList = ledger.fills.filter((f) => Number.isFinite(f.slippageBps));
  const avgSlippageBps =
    slipList.length > 0
      ? round(slipList.reduce((s, f) => s + f.slippageBps, 0) / slipList.length, 1)
      : null;

  // Build 100-share lot-rounded order suggestions aligned with strategy target weights (scaled down if circuit breaker caps risk!)
  const orderSuggestions: PortfolioOrderSuggestion[] = [];
  if (strategy && totalEquity > 0) {
    const heldMap = new Map(valuedPositions.map((p) => [p.code, p]));
    const activeCodes = new Set<string>([
      ...strategy.activeActions.map((a) => a.code.toUpperCase()),
      ...valuedPositions.filter((p) => p.assetType === 'etf').map((p) => p.code),
    ]);

    // Scale only non-bond risk asset targets if exposureCapPct < total raw risk weight
    const rawRiskWeight = strategy.universeTable
      .filter((u) => u.bucket !== 'bond' && activeCodes.has(u.code.toUpperCase()))
      .reduce((s, u) => s + u.targetWeightPct, 0);
    const scaleFactor =
      typeof exposureCapPct === 'number' && exposureCapPct >= 0 && rawRiskWeight > exposureCapPct && rawRiskWeight > 0
        ? exposureCapPct / rawRiskWeight
        : 1;

    for (const code of activeCodes) {
      const sig = strategyMap.get(code);
      const held = heldMap.get(code);
      const refPrice = sig?.close || held?.lastPrice || 0;
      if (refPrice <= 0) continue;

      const isBond = sig?.bucket === 'bond';
      const rawTargetPct = sig?.targetWeightPct ?? 0;
      const targetWeightPct = isBond ? rawTargetPct : round(rawTargetPct * scaleFactor, 1);
      const currentWeightPct = held?.weightPct ?? 0;
      const targetValue = (totalEquity * targetWeightPct) / 100;
      const curValue = held?.marketValue ?? 0;
      const rawDeltaShares = (targetValue - curValue) / refPrice;
      const deltaShares = roundToLot(rawDeltaShares, 100);
      const deltaWeightPct = round(targetWeightPct - currentWeightPct, 1);

      let action: PortfolioOrderSuggestion['action'] = '持有不动';
      if (targetWeightPct <= 0.1 && (held?.shares ?? 0) > 0) action = '卖出换出';
      else if (currentWeightPct <= 0.5 && deltaShares >= 100) action = '买入';
      else if (deltaShares >= 100 && deltaWeightPct >= 3) action = '加仓';
      else if (deltaShares <= -100 && deltaWeightPct <= -3) action = '减仓';

      const qdiiWarning =
        sig?.isQdii && (sig.qdiiRiskLevel === 'high_risk' || (sig.qdiiSubscribeStatus || '').includes('暂停'))
          ? sig.qdiiAlternativeHint || `QDII 溢价偏高（${sig.qdiiPremiumPct ?? '-'}%），暂停追高`
          : null;

      orderSuggestions.push({
        code,
        name: sig?.name || held?.name || code,
        action,
        targetWeightPct,
        currentWeightPct,
        deltaWeightPct,
        refPrice: round(refPrice, 3),
        deltaShares: action === '持有不动' ? 0 : action === '卖出换出' ? -(held?.shares ?? 0) : deltaShares,
        estAmountYuan: round(
          Math.abs(action === '卖出换出' ? -(held?.shares ?? 0) : action === '持有不动' ? 0 : deltaShares) * refPrice,
          0
        ),
        qdiiWarning,
      });
    }

    orderSuggestions.sort((a, b) => Math.abs(b.deltaWeightPct) - Math.abs(a.deltaWeightPct));
  }

  return {
    totalEquity: round(totalEquity, 2),
    holdingsValue: round(holdingsValue, 2),
    cashAvailable: round(cashAvailable, 2),
    exposurePct: round(exposurePct, 1),
    totalPnlYuan: round(totalPnlYuan, 2),
    totalPnlPct: round(totalPnlPct, 2),
    monthlyDrawdownPct: round(monthlyDrawdownPct, 2),
    avgSlippageBps,
    valuedPositions,
    orderSuggestions,
  };
}
