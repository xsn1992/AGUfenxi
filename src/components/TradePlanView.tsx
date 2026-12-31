import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { TradePlanPayload } from '../types/market';
import { buildTradePlanDingTalkMarkdown } from '../lib/tradePlanEngine';

interface TradePlanViewProps {
  plan?: TradePlanPayload | null;
}

export function TradePlanView({ plan }: TradePlanViewProps) {
  const [copied, setCopied] = useState(false);

  if (!plan) {
    return (
      <section className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2">
        <h2 className="text-base font-semibold text-slate-900">暂无次日交易执行方案</h2>
        <p className="text-sm text-slate-500">
          请点击右上角「刷新行情」，系统将基于最新收盘数据生成统一的仓位与执行纪律。
        </p>
      </section>
    );
  }

  const { allocation, holdingCycle } = plan;
  const stanceColor =
    plan.actionStance === '积极进攻'
      ? 'text-[#C81E1E]'
      : plan.actionStance === '防守控仓'
        ? 'text-[#0E7C5A]'
        : 'text-[#B45309]';

  const handleCopy = async () => {
    try {
      const text = buildTradePlanDingTalkMarkdown(plan, '收评');
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Row 1: Unified Allocation Anchor + 4-Metric Strip */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{plan.tradeDate} 收盘生成</span>
              <span aria-hidden="true">·</span>
              <span>适用 {plan.nextSessionHint}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#92400E] font-medium">仅限私阅复盘 · 未写入抖音合成图</span>
            </div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 flex flex-wrap items-baseline gap-2.5">
              <span>次日交易执行方案</span>
              <span className={`text-base font-semibold ${stanceColor}`}>{plan.actionStance}</span>
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-4xl">
              {plan.stanceSummary}
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F172A] rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? '已复制执行卡' : '复制私阅执行卡'}</span>
          </button>
        </div>

        {/* 4-Column Key Decision KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-4 pt-4 border-t border-slate-100">
          <div>
            <div className="text-xs text-slate-500">综合建议总仓位</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
              {allocation.centerPct}%
            </div>
            <div className="text-xs text-slate-500 tabular-nums mt-0.5">
              区间 {allocation.totalBand} · 上限 ≤{allocation.riskCapPct}%
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">建议持有周期</div>
            <div className="text-lg font-semibold text-slate-900 mt-1">
              {holdingCycle.label}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">{holdingCycle.rangeDaysText}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">目标盈亏比（R:R）</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
              {plan.portfolioRiskReward}
            </div>
            <div className="text-xs font-mono tabular-nums mt-0.5">
              <span className="text-[#C81E1E]">目标 +{plan.expectedGainPct}%</span>
              <span className="text-slate-300 mx-1.5">/</span>
              <span className="text-[#0E7C5A]">止损 -{plan.maxStopLossPct}%</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">集中度纪律</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
              ≤{allocation.singleStockMaxPct}%
            </div>
            <div className="text-xs text-slate-500 tabular-nums mt-0.5">
              单票上限 · 单板块 ≤{allocation.singleSectorMaxPct}%
            </div>
          </div>
        </div>

        {/* Visual Position Allocation Bar */}
        <div className="space-y-2 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-800">仓位结构拆分（合计 100%）</span>
            <div className="flex flex-wrap items-center gap-4 text-slate-600 font-mono tabular-nums">
              <span>核心底仓 {allocation.basePositionPct}%</span>
              <span>机动波段 {allocation.tacticalPct}%</span>
              <span>现金缓冲 {allocation.cashPct}%</span>
            </div>
          </div>
          <div
            className="w-full h-3 rounded-sm overflow-hidden flex bg-slate-100"
            role="img"
            aria-label={`核心底仓 ${allocation.basePositionPct}%，机动波段 ${allocation.tacticalPct}%，现金缓冲 ${allocation.cashPct}%`}
          >
            <div
              className="bg-[#0F172A] h-full"
              style={{ width: `${allocation.basePositionPct}%` }}
            />
            <div
              className="bg-[#C81E1E] h-full"
              style={{ width: `${allocation.tacticalPct}%` }}
            />
            <div
              className="bg-slate-200 h-full"
              style={{ width: `${allocation.cashPct}%` }}
            />
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            建仓节奏：{allocation.entryRhythm}
          </p>
        </div>
      </section>

      {/* Row 2: What to Buy & How Much Allocation */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">01. 买什么与配多少仓位</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              已自动剔除高位拥挤与散户接盘方向，各方向建议配比之和严格等于综合基准仓位 {allocation.centerPct}%
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            共 {plan.picks.length} 个执行方向
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {plan.picks.map((pick) => {
            const roleColor =
              pick.role === '主线核心'
                ? 'text-[#C81E1E]'
                : pick.role === '防守对冲'
                  ? 'text-[#0E7C5A]'
                  : 'text-[#B45309]';
            return (
              <div key={pick.sectorName} className="p-6 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-baseline lg:justify-between gap-2">
                  <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
                    <span className="text-sm font-mono tabular-nums text-slate-400">
                      0{pick.rank}
                    </span>
                    <h4 className="text-base font-semibold text-slate-900">
                      {pick.sectorName}
                    </h4>
                    <span className={`text-xs font-medium ${roleColor}`}>{pick.role}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      五维评分 {pick.sectorScore}
                    </span>
                    {pick.logicTags.length > 0 && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-xs text-slate-500">
                          {pick.logicTags.slice(0, 3).join(' / ')}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-baseline gap-4 shrink-0 font-mono tabular-nums text-xs">
                    <span className="text-slate-900 font-semibold text-sm">
                      建议配 {pick.targetWeightPct}%
                    </span>
                    <span className="text-[#C81E1E]">止盈 {pick.takeProfitPctText}</span>
                    <span className="text-[#0E7C5A]">止损 {pick.stopLossPctText}</span>
                    <span className="text-slate-500">盈亏比 {pick.riskRewardRatio}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs leading-relaxed">
                  <div className="lg:col-span-5 space-y-1">
                    <div className="text-slate-400 font-medium">代表观察标的（{pick.suggestedStyle}）</div>
                    {pick.sampleStocks.length > 0 ? (
                      <div className="space-y-1 text-slate-800">
                        {pick.sampleStocks.map((st) => (
                          <div
                            key={`${pick.sectorName}-${st.name}`}
                            className="flex flex-wrap items-baseline justify-between gap-2"
                          >
                            <span className="font-medium">
                              {st.name}
                              {st.code && (
                                <span className="text-slate-400 font-mono ml-1.5">
                                  {st.code.replace(/\.(SH|SZ|BJ)$/i, '')}
                                </span>
                              )}
                            </span>
                            <span className="text-slate-500 font-mono tabular-nums">
                              {st.pctChange !== null
                                ? `${st.pctChange >= 0 ? '+' : ''}${st.pctChange.toFixed(2)}%`
                                : ''}
                              {st.pctChange !== null ? ' · ' : ''}
                              {st.note}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-slate-500">以板块内量价配合度居前的中军或首板龙头为主。</div>
                    )}
                  </div>

                  <div className="lg:col-span-4 space-y-1">
                    <div className="text-slate-400 font-medium">买入条件与持有周期（{pick.holdingPeriod}）</div>
                    <p className="text-slate-700">{pick.entryCondition}</p>
                  </div>

                  <div className="lg:col-span-3 space-y-1">
                    <div className="text-slate-400 font-medium">失效放弃条件</div>
                    <p className="text-slate-600">{pick.invalidCondition}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Row 3: Take-Profit & Stop-Loss Triggers */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="mb-4">
          <h3 className="text-base font-semibold text-slate-900">02. 止盈与止损定量触发线</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            把退出纪律写在交易前，触及任一硬性阈值即优先执行，拒绝盘中情绪化决策
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-3">
            <div className="text-xs font-semibold text-[#C81E1E] pb-2 border-b border-slate-100">
              分批止盈条件（锁定波段利润）
            </div>
            <div className="divide-y divide-slate-100">
              {plan.takeProfitRules.map((rule, i) => (
                <div key={rule.trigger} className="py-3 first:pt-1 space-y-1">
                  <div className="text-sm font-medium text-slate-900">
                    {i + 1}. {rule.trigger}
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{rule.action}</p>
                  <p className="text-[11px] text-slate-400">{rule.basis}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="text-xs font-semibold text-[#0E7C5A] pb-2 border-b border-slate-100">
              硬性止损风控线（严控单笔与组合回撤）
            </div>
            <div className="divide-y divide-slate-100">
              {plan.stopLossRules.map((rule, i) => (
                <div key={rule.trigger} className="py-3 first:pt-1 space-y-1">
                  <div className="text-sm font-medium text-slate-900">
                    {i + 1}. {rule.trigger}
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{rule.action}</p>
                  <p className="text-[11px] text-slate-400">{rule.basis}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Row 4: Core Buy/Sell Logic + Holding Cycle + Next-Day Open Scenarios */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div>
          <h3 className="text-base font-semibold text-slate-900">03. 买卖核心逻辑与持有周期依据</h3>
          <p className="text-xs text-slate-500 mt-0.5">{holdingCycle.regimeReason}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 pt-2 border-t border-slate-100">
          {plan.logicPillars.map((pillar) => {
            const verdictClass =
              pillar.tone === 'bull'
                ? 'text-[#C81E1E]'
                : pillar.tone === 'bear'
                  ? 'text-[#0E7C5A]'
                  : 'text-slate-700';
            return (
              <div key={pillar.dimension} className="space-y-1.5">
                <div className="text-xs text-slate-500">{pillar.dimension}</div>
                <div className={`text-sm font-semibold ${verdictClass}`}>{pillar.verdict}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{pillar.detail}</p>
              </div>
            );
          })}
        </div>

        <div className="pt-4 border-t border-slate-100 text-xs text-slate-600">
          <span className="font-medium text-slate-900">复核节奏：</span>
          {holdingCycle.recheckTiming}
        </div>
      </section>

      {/* Row 5: Next-Day Open 3 Scenarios */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">04. 次日开盘三剧本预案</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            对照 09:25 集合竞价结果直接套用对应剧本，避免临盘追涨杀跌
          </p>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-2 border-t border-slate-100">
          {plan.nextDayScenarios.map((sc) => (
            <div key={sc.openType} className="space-y-2">
              <div className="text-sm font-semibold text-slate-900">{sc.openType}</div>
              <div className="text-xs text-slate-500">{sc.trigger}</div>
              <p className="text-xs text-slate-700 leading-relaxed">{sc.execution}</p>
              <div className="text-xs font-medium text-slate-900 pt-1">{sc.positionAction}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Row 6: Avoid / Do-Not-Buy List */}
      {plan.avoidList.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h3 className="text-base font-semibold text-slate-900">05. 明确回避 / 不买清单</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              包含高位拥挤板块、弱势破位方向、散户接盘派发股及大面炸板股
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-xs text-slate-500 font-medium">
                  <th className="py-2.5 px-6 whitespace-nowrap">类型</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">名称</th>
                  <th className="py-2.5 px-6">回避依据</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {plan.avoidList.map((item) => (
                  <tr key={`${item.kind}-${item.name}`} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-6 text-slate-500 whitespace-nowrap">{item.kind}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {item.name}
                    </td>
                    <td className="py-2.5 px-6 text-slate-600">{item.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Compliance Isolation Footnote */}
      <div className="px-4 py-3 bg-slate-50 border border-slate-200/80 rounded-lg text-xs text-slate-500 leading-relaxed">
        合规隔离说明：本页「次日交易执行方案」仅展示在网页端并作为独立私阅卡片推送到钉钉，已严格排除在抖音 8 合 1 高清竖版合成图与 200 字公开文案之外，避免触发平台违规限流。{plan.complianceNotice}
      </div>
    </div>
  );
}
