import type {
  EtfStrategyResult,
  MarketOverviewPayload,
  RiskGovernanceSummary,
  RiskGovernanceVote,
} from '../types/market';

function round(v: number, d = 1): number {
  if (!Number.isFinite(v)) return 0;
  const p = 10 ** d;
  return Math.round(v * p) / p;
}

/**
 * Cross-module position cap and drawdown circuit-breaker engine.
 * Combines: (1) Valuation Top/Bottom anchor, (2) Market sentiment/emotion cycle,
 * (3) ETF quant regime & risk equity allocation, and (4) Real ledger monthly drawdown.
 * Circuit-breaker thresholds:
 *   - Monthly drawdown <= -3%: yellow caution (-15% cap buffer)
 *   - Monthly drawdown <= -5%: red circuit-breaker (cuts unified max exposure cap in half!)
 */
export function computeRiskGovernance(params: {
  market: MarketOverviewPayload | null;
  etfStrategy: EtfStrategyResult | null;
  monthlyDrawdownPct: number;
}): RiskGovernanceSummary {
  const { market, etfStrategy, monthlyDrawdownPct } = params;
  const votes: RiskGovernanceVote[] = [];

  // 1. Valuation Top/Bottom anchor
  if (market?.topBottom) {
    const pos = market.topBottom.recommendedTotalPositionPct;
    const tone: RiskGovernanceVote['tone'] =
      pos >= 60 ? 'bull' : pos >= 40 ? 'neutral' : 'bear';
    votes.push({
      module: '顶底估值锚',
      reading: `${market.topBottom.overallStageLabel}（风险分 ${market.topBottom.overallRiskScore}）`,
      suggestedCapPct: pos,
      tone,
      weight: 0.3,
    });
  }

  // 2. Market sentiment & emotion cycle
  if (market?.marketSentiment) {
    const sc = market.marketSentiment.score;
    const cy = market.decisionInsights?.emotionCycle?.phaseLabel || '';
    const cap =
      cy === '退潮期'
        ? 30
        : sc >= 78
          ? 65
          : sc >= 58
            ? 80
            : sc >= 42
              ? 55
              : 35;
    const tone: RiskGovernanceVote['tone'] =
      cap >= 70 ? 'bull' : cap >= 50 ? 'neutral' : 'bear';
    votes.push({
      module: '情绪与周期',
      reading: `${market.marketSentiment.label}（${sc}分${cy ? ` · ${cy}` : ''}）`,
      suggestedCapPct: cap,
      tone,
      weight: 0.25,
    });
  }

  // 3. Trend / Risk-Off switch
  if (market?.decisionInsights?.trendRisk) {
    const tr = market.decisionInsights.trendRisk;
    const tone: RiskGovernanceVote['tone'] =
      tr.mode === 'tailwind' ? 'bull' : tr.mode === 'choppy' ? 'neutral' : 'bear';
    votes.push({
      module: '趋势风控开关',
      reading: `${tr.modeLabel}（波动 ${tr.volatilityLabel}）`,
      suggestedCapPct: tr.riskCapPositionPct,
      tone,
      weight: 0.2,
    });
  }

  // 4. ETF Quant Regime (excluding bond safe-haven)
  if (etfStrategy) {
    const riskTarget = etfStrategy.universeTable
      .filter((u) => u.bucket !== 'bond')
      .reduce((s, u) => s + u.targetWeightPct, 0);
    const cap = Math.min(100, Math.max(15, round(riskTarget, 0)));
    const tone: RiskGovernanceVote['tone'] =
      etfStrategy.regimeStatus === '风险进攻'
        ? 'bull'
        : etfStrategy.regimeStatus === '均衡配置'
          ? 'neutral'
          : 'bear';
    votes.push({
      module: 'ETF量化信号',
      reading: `${etfStrategy.regimeStatus}（风险仓目标 ${round(riskTarget, 1)}%）`,
      suggestedCapPct: cap,
      tone,
      weight: 0.25,
    });
  }

  const totalW = votes.reduce((s, v) => s + v.weight, 0);
  const baseMaxExposurePct =
    totalW > 0
      ? round(votes.reduce((s, v) => s + v.suggestedCapPct * v.weight, 0) / totalW, 0)
      : 60;

  let circuitBreakerLevel: RiskGovernanceSummary['circuitBreakerLevel'] = 'normal';
  let circuitBreakerLabel: RiskGovernanceSummary['circuitBreakerLabel'] = '风控正常';
  let unifiedMaxExposurePct = baseMaxExposurePct;
  let reason = `综合 ${votes.length} 大模块投票，建议组合风险敞口上限为 ${baseMaxExposurePct}%（其余留作国债/现金缓冲）。`;
  const actionChecklist: string[] = [];

  if (monthlyDrawdownPct <= -5) {
    circuitBreakerLevel = 'halved';
    circuitBreakerLabel = '红灯熔断减半';
    unifiedMaxExposurePct = Math.max(10, Math.round(baseMaxExposurePct * 0.5));
    reason = `账本本月实际回撤已达 ${monthlyDrawdownPct.toFixed(2)}%（突破 -5.0% 熔断线），系统强制将总敞口上限减半至 ${unifiedMaxExposurePct}%！`;
    actionChecklist.push(
      '立即暂停新开高弹性个股/卫星题材仓位，仅保留最低波动核心底仓或国债 ETF。',
      '优先平掉已触发移动止损的持仓，禁止在熔断期摊平亏损仓位。',
      '连续 5 个交易日净值不再创新低且回撤修复至 -3% 内再恢复正常档位。'
    );
  } else if (monthlyDrawdownPct <= -3) {
    circuitBreakerLevel = 'caution';
    circuitBreakerLabel = '黄灯降档';
    unifiedMaxExposurePct = Math.max(15, Math.round(baseMaxExposurePct - 15));
    reason = `账本本月实际回撤达 ${monthlyDrawdownPct.toFixed(2)}%（触及 -3.0% 警戒线），敞口上限自动下调 15% 至 ${unifiedMaxExposurePct}%。`;
    actionChecklist.push(
      '单笔买入上限压缩至平日的 70%，严禁追高开 >3% 或高溢价 QDII。',
      '复核所有持仓移动止损位，未跟涨弱势标的逢反抽减半。'
    );
  } else {
    actionChecklist.push(
      `当前月度回撤 ${monthlyDrawdownPct.toFixed(2)}% 处于安全区间，严格按 ${unifiedMaxExposurePct}% 上限控仓。`,
      '买入 ETF 前核对 QDII 溢价率（>3% 一律暂缓），个股严格执行次日分批限价。'
    );
  }

  return {
    unifiedMaxExposurePct,
    circuitBreakerLevel,
    circuitBreakerLabel,
    monthlyDrawdownPct: round(monthlyDrawdownPct, 2),
    baseMaxExposurePct,
    reason,
    actionChecklist,
    moduleVotes: votes,
  };
}
