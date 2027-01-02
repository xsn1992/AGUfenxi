import type {
  EtfQuantPayload,
  PortfolioValuationSummary,
  RiskGovernanceSummary,
} from '../types/market';

/**
 * Builds the private 09:25 Morning Auction Execution Alert for DingTalk.
 * Strictly internal — NEVER included in Douyin combined poster or 200-char copy.
 */
export function buildMorningAuctionDingTalkMarkdown(params: {
  tradeDate: string;
  keyword: string;
  etf: EtfQuantPayload | null;
  portfolio: PortfolioValuationSummary | null;
  governance: RiskGovernanceSummary | null;
}): string {
  const { tradeDate, keyword, etf, portfolio, governance } = params;
  const profile = etf ? etf.profiles[etf.defaultProfile] : null;
  const blockedQdii = (etf?.qdiiPremiums || []).filter((q) => q.isBlockedHighPremium || q.subscribeStatus.includes('暂停'));

  const lines: string[] = [
    `### 【早盘09:25竞价预案·私阅】${tradeDate} ${keyword}执行指令`,
  ];

  if (governance) {
    lines.push(
      `> **组合总敞口上限**：**${governance.unifiedMaxExposurePct}%** ｜ 风控状态：**${governance.circuitBreakerLabel}**（月度回撤 ${governance.monthlyDrawdownPct}%）`
    );
  }
  if (portfolio) {
    lines.push(
      `> **账本快照**：总权益 **¥${portfolio.totalEquity.toLocaleString()}** ｜ 当前仓位 **${portfolio.exposurePct}%** ｜ 可用现金 **¥${portfolio.cashAvailable.toLocaleString()}**`
    );
  }

  if (blockedQdii.length > 0) {
    lines.push('', '#### 一、QDII 高溢价拦截预警（开盘勿追！）');
    for (const q of blockedQdii) {
      lines.push(
        `- **${q.name}(${q.code.replace(/\.(SH|SZ)$/i, '')})**：场内 **${q.close}** vs 净值 **${q.nav}**（${q.navDate}）→ 溢价 **${q.premiumPct >= 0 ? '+' : ''}${q.premiumPct}%**｜状态：**${q.subscribeStatus}**`
      );
      if (q.alternativeHint) lines.push(`  - 替代建议：${q.alternativeHint}`);
    }
  }

  lines.push('', `#### ${blockedQdii.length > 0 ? '二' : '一'}、按100股一手取整的委托清单`);
  const orders = (portfolio?.orderSuggestions || []).filter((o) => o.action !== '持有不动' && o.deltaShares !== 0);
  if (orders.length > 0) {
    for (const o of orders) {
      const sign = o.deltaShares > 0 ? '买' : '卖';
      lines.push(
        `- **[${o.action}] ${o.name}(${o.code.replace(/\.(SH|SZ)$/i, '')})**：${sign} **${Math.abs(o.deltaShares)} 股**（约 ¥${o.estAmountYuan.toLocaleString()}）｜ 目标 ${o.targetWeightPct}%（现 ${o.currentWeightPct}%）｜ 参考价 ${o.refPrice}${o.qdiiWarning ? ` ｜ **⚠️${o.qdiiWarning}**` : ''}`
      );
    }
  } else if (profile && profile.activeActions.length > 0) {
    for (const a of profile.activeActions) {
      lines.push(
        `- **[${a.action}] ${a.name}(${a.code.replace(/\.(SH|SZ)$/i, '')})**：目标 **${a.targetWeightPct}%** ｜ 参考价 **${a.close}** ｜ 止损 **${a.stopLossPrice}**`
      );
    }
  } else {
    lines.push('- 今日无新增调仓指令，继续持有国债/现金或按原计划观察。');
  }

  lines.push(
    '',
    `#### ${blockedQdii.length > 0 ? '三' : '二'}、09:25 竞价三情景纪律`,
    '- **高开 >+2.5%**：一律不市价追高，挂昨日收盘至开盘均价分批限价；若为高溢价 QDII 直接放弃追买。',
    '- **平开 -1.0%~+1.5%**：09:25 集合竞价或 09:30–09:40 按参考价 ±0.3% 分批成交，记录实际滑点。',
    '- **低开 <-2.0%**：先确认是否触发持仓移动止损或大盘熔断；未破位标的等待 09:45 承接确认后再买。',
    '',
    '> 仅限内部私阅，严禁放入抖音合成图或公开文案；历史回测不代表未来收益，仅供参考。'
  );

  return lines.join('\n');
}
