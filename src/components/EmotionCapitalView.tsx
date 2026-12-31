import { useState } from 'react';
import type { MarketOverviewPayload } from '../types/market';
import { getPctColorClass, getSentimentTone, LadderBarChart } from './Charts';
import { FuturesCapitalFlowPanel } from './FuturesCapitalFlowPanel';

interface EmotionCapitalViewProps {
  data: MarketOverviewPayload;
}

type CapitalTab = 'limit_up' | 'limit_down' | 'limit_break' | 'dragon_tiger' | 'hot_stocks' | 'anomalies' | 'abnormal';

export function EmotionCapitalView({ data }: EmotionCapitalViewProps) {
  const [subTab, setSubTab] = useState<CapitalTab>('limit_up');

  return (
    <div className="space-y-6">
      {/* Section 1: 5-Factor Market Sentiment Decomposition + Ladder History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">市场综合情绪拆解</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              当前得分 <span className="font-mono font-semibold text-slate-900">{data.marketSentiment.score}</span> 分 · {data.marketSentiment.label}
            </p>
          </div>
          <div className="mt-4 space-y-4">
            {data.marketSentiment.components.map((comp) => (
              <div key={comp.label}>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-slate-800">{comp.label}</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {comp.score} / 100
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-xs overflow-hidden">
                  <div
                    className={
                      comp.score >= 65
                        ? 'h-full bg-[#C81E1E]'
                        : comp.score < 40
                          ? 'h-full bg-[#0E7C5A]'
                          : 'h-full bg-[#D97706]'
                    }
                    style={{ width: `${Math.max(4, Math.min(100, comp.score))}%` }}
                  />
                </div>
                <div className="text-[11px] text-slate-500 mt-1">{comp.detail}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="pb-3 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">近 8 个交易日连板天梯</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  追踪短线接力高度与梯队断层风险
                </p>
              </div>
              <div className="text-xs font-mono text-slate-600">
                今日最高 {data.marketSentiment.maxBoardHeight} 板
              </div>
            </div>
            <div className="mt-3">
              <LadderBarChart ladder={data.ladder} />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              今日高标：{data.ladder[0]?.highBoardNames.join('、') || '暂无高标连板'}
            </span>
            <span className="font-mono text-slate-500">
              昨日高标：{data.ladder[1]?.highBoardNames.join('、') || '-'}
            </span>
          </div>
        </section>
      </div>

      {/* Section 1.5: Institutional Futures Long/Short Positions & 4-Tier Capital Flow */}
      {(data.decisionInsights?.institutionalFutures || data.decisionInsights?.capitalFlowStructure) && (
        <FuturesCapitalFlowPanel
          futures={data.decisionInsights.institutionalFutures}
          capitalFlow={data.decisionInsights.capitalFlowStructure}
        />
      )}

      {/* Section 2: All 8 Core Indices Sentiment Diagnosis Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">八大指数情绪打分明细</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            0–24 极度冰点 · 25–41 冰点偏冷 · 42–61 中性震荡 · 62–77 偏暖活跃 · 78–100 过热警惕
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 pl-5 pr-2 text-left font-medium whitespace-nowrap">指数</th>
                <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">收盘点位</th>
                <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">涨跌幅</th>
                <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">日内分位</th>
                <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">5日偏离</th>
                <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">情绪分</th>
                <th className="py-2.5 px-2 text-left font-medium whitespace-nowrap">状态</th>
                <th className="py-2.5 pl-2 pr-5 text-left font-medium whitespace-nowrap">量化诊断与支撑阻力</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.indexSentiments.map((s, i) => {
                const raw = data.indices[i];
                const tone = getSentimentTone(s.level);
                return (
                  <tr key={s.thscode} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 pl-5 pr-2 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{s.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">{s.thscode}</div>
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {raw?.lastPrice.toFixed(2)}
                    </td>
                    <td className={`py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(raw?.pctChange ?? 0)}`}>
                      {(raw?.pctChange ?? 0) >= 0 ? '+' : ''}
                      {raw?.pctChange.toFixed(2)}%
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {(s.intradayPos * 100).toFixed(0)}%
                    </td>
                    <td className={`py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap ${s.ma5BiasPct === null ? 'text-slate-400' : getPctColorClass(s.ma5BiasPct)}`}>
                      {s.ma5BiasPct === null ? '-' : `${s.ma5BiasPct >= 0 ? '+' : ''}${s.ma5BiasPct.toFixed(2)}%`}
                    </td>
                    <td className={`py-3 px-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${tone.text}`}>
                      {s.score}
                    </td>
                    <td className={`py-3 px-2 text-xs font-medium whitespace-nowrap ${tone.text}`}>
                      {s.label}
                    </td>
                    <td className="py-3 pl-2 pr-5 text-xs text-slate-600 min-w-[260px]">
                      {s.diagnosis} 明日支撑 <span className="font-mono">{s.support}</span> / 阻力{' '}
                      <span className="font-mono">{s.resistance}</span>。
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2.2: Short-Term Money-Effect Hard Metrics */}
      {data.decisionInsights?.moneyEffect && (() => {
        const me = data.decisionInsights.moneyEffect;
        const badgeClass =
          me.score >= 65
            ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
            : me.score >= 48
              ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
              : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E7C5A]';
        return (
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">短线「赚钱效应」硬指标</h3>
                <p className="text-xs text-slate-500 mt-0.5">{me.summary}</p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="text-2xl font-mono font-bold tabular-nums text-slate-900">
                  {me.score}
                  <span className="text-xs font-normal text-slate-400 ml-0.5">分</span>
                </span>
                <span className={`px-2.5 py-1 text-xs font-semibold rounded-sm border whitespace-nowrap ${badgeClass}`}>
                  {me.label}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 bg-slate-50 border border-slate-100 rounded-md">
                <div className="text-[11px] text-slate-500">平均晋级率</div>
                <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                  {me.avgPromotionRatePct === null ? '—' : `${me.avgPromotionRatePct.toFixed(1)}%`}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-100 rounded-md">
                <div className="text-[11px] text-slate-500">跌停 / 涨停比</div>
                <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                  {(me.downUpRatio * 100).toFixed(1)}%
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-100 rounded-md">
                <div className="text-[11px] text-slate-500">深幅炸板(&ge;5%)</div>
                <div className="text-lg font-mono font-semibold tabular-nums text-[#0E7C5A] mt-0.5">
                  {me.deepBreakCount} 家
                  <span className="text-xs font-normal text-slate-500 ml-1">({me.deepBreakPct.toFixed(0)}%)</span>
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-100 rounded-md">
                <div className="text-[11px] text-slate-500">炸板率 / 大面家数</div>
                <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                  {me.brokenRatePct.toFixed(1)}%
                  <span className="text-xs font-normal text-slate-500 ml-1">/ {me.bigLossCount}家</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-1">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-800">各板位晋级率（同花顺统计）</div>
                {me.boardPromotions.length === 0 ? (
                  <div className="text-xs text-slate-400">暂无分板位晋级率数据</div>
                ) : (
                  <div className="space-y-2">
                    {me.boardPromotions.map((bp) => {
                      const pct = bp.promotionRatePct ?? 0;
                      return (
                        <div key={bp.boardLevel}>
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="text-slate-700">
                              {bp.boardLevel}
                              <span className="text-slate-400 ml-1.5 font-mono">{bp.stockCount}家</span>
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-slate-900">
                              {bp.promotionRatePct === null ? '—' : `${pct.toFixed(1)}%`}
                            </span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-xs overflow-hidden">
                            <div
                              className={pct >= 35 ? 'h-full bg-[#C81E1E]' : pct >= 20 ? 'h-full bg-[#D97706]' : 'h-full bg-[#0E7C5A]'}
                              style={{ width: `${Math.max(4, Math.min(100, pct))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-800">梯队日环比续板率（今日高板 ÷ 昨日低一板）</div>
                {me.ladderContinuations.length === 0 ? (
                  <div className="text-xs text-slate-400">暂无足够两日梯队样本</div>
                ) : (
                  <div className="grid grid-cols-3 gap-2.5">
                    {me.ladderContinuations.map((lc) => (
                      <div key={lc.step} className="p-3 rounded-md border border-slate-100 bg-slate-50/70">
                        <div className="text-xs font-semibold text-slate-800">{lc.step}</div>
                        <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-1">
                          {lc.ratePct === null ? '—' : `${lc.ratePct.toFixed(0)}%`}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                          {lc.currCount} / {lc.prevCount} 家
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Section 2.3: Emotion Cycle & Next-Day Premium + Smart-Money Consensus & Limit-Down Structure */}
      {(data.decisionInsights?.emotionCycle || data.decisionInsights?.smartMoney || data.decisionInsights?.limitDownStructure) && (
        <div className="space-y-6">
          {data.decisionInsights?.emotionCycle && (() => {
            const ec = data.decisionInsights.emotionCycle;
            const pTone =
              ec.phase === 'main_rise'
                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
                : ec.phase === 'ebb_tide'
                  ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E7C5A]'
                  : ec.phase === 'climax_diverge'
                    ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                    : 'bg-slate-50 border-slate-200 text-slate-700';
            return (
              <section className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900">短线情绪周期与次日真实溢价</span>
                    <span className={`px-2 py-0.5 font-semibold rounded-sm border ${pTone}`}>
                      {ec.phaseLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{ec.summary}</p>
                </div>
                <div className="flex items-center gap-6 shrink-0 lg:border-l lg:border-slate-100 lg:pl-6">
                  <div>
                    <div className="text-[11px] text-slate-500">昨涨停开盘溢价</div>
                    <div className={`text-base font-mono font-semibold tabular-nums ${ec.avgOpenPremiumPct === null ? 'text-slate-400' : getPctColorClass(ec.avgOpenPremiumPct)}`}>
                      {ec.avgOpenPremiumPct === null ? '次日结算' : `${ec.avgOpenPremiumPct >= 0 ? '+' : ''}${ec.avgOpenPremiumPct.toFixed(2)}%`}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">昨涨停收盘溢价</div>
                    <div className={`text-base font-mono font-semibold tabular-nums ${ec.avgClosePremiumPct === null ? 'text-slate-400' : getPctColorClass(ec.avgClosePremiumPct)}`}>
                      {ec.avgClosePremiumPct === null ? '次日结算' : `${ec.avgClosePremiumPct >= 0 ? '+' : ''}${ec.avgClosePremiumPct.toFixed(2)}%`}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">断板大跌(&le;-5%)</div>
                    <div className="text-base font-mono font-semibold tabular-nums text-slate-700">
                      {ec.brokenBigDropRatePct === null ? '—' : `${ec.brokenBigDropRatePct.toFixed(1)}%`}
                    </div>
                  </div>
                </div>
              </section>
            );
          })()}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {data.decisionInsights?.smartMoney && (() => {
              const sm = data.decisionInsights.smartMoney;
              const fmtYi = (w: number) => `${w >= 0 ? '+' : ''}${(w / 10000).toFixed(2)}亿`;
              const fmtWan = (w: number) =>
                Math.abs(w) >= 10000 ? `${w >= 0 ? '+' : ''}${(w / 10000).toFixed(2)}亿` : `${w >= 0 ? '+' : ''}${w}万`;
              return (
                <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">机构 vs 游资「资金共识度」</h3>
                      <p className="text-xs text-slate-500 mt-0.5">{sm.summary}</p>
                    </div>
                    <span className="px-2 py-0.5 text-xs font-semibold rounded-sm border bg-slate-50 border-slate-200 text-slate-800 whitespace-nowrap">
                      {sm.overallLabel}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="p-2.5 bg-slate-50 border border-slate-100 rounded-md">
                      <div className="text-[11px] text-slate-500">机构席位净额</div>
                      <div className={`text-base font-mono font-semibold tabular-nums mt-0.5 ${getPctColorClass(sm.totalOrgNetWan)}`}>
                        {fmtYi(sm.totalOrgNetWan)}
                      </div>
                    </div>
                    <div className="p-2.5 bg-slate-50 border border-slate-100 rounded-md">
                      <div className="text-[11px] text-slate-500">游资席位净额</div>
                      <div className={`text-base font-mono font-semibold tabular-nums mt-0.5 ${getPctColorClass(sm.totalHotMoneyNetWan)}`}>
                        {fmtYi(sm.totalHotMoneyNetWan)}
                      </div>
                    </div>
                    <div className="p-2.5 bg-slate-50 border border-slate-100 rounded-md">
                      <div className="text-[11px] text-slate-500">龙虎榜总净额</div>
                      <div className={`text-base font-mono font-semibold tabular-nums mt-0.5 ${getPctColorClass(sm.totalLhbNetWan)}`}>
                        {fmtYi(sm.totalLhbNetWan)}
                      </div>
                    </div>
                  </div>
                  {sm.topSectors.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="py-2 pl-3 pr-2 text-left font-medium">方向</th>
                            <th className="py-2 px-2 text-right font-medium">上榜数</th>
                            <th className="py-2 px-2 text-right font-medium">机构净额</th>
                            <th className="py-2 px-2 text-right font-medium">游资净额</th>
                            <th className="py-2 pl-2 pr-3 text-left font-medium">共识信号</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {sm.topSectors.slice(0, 6).map((sec) => (
                            <tr key={sec.name} className="hover:bg-slate-50">
                              <td className="py-2 pl-3 pr-2 font-medium text-slate-900 whitespace-nowrap">{sec.name}</td>
                              <td className="py-2 px-2 text-right font-mono text-slate-600">{sec.stockCount}只</td>
                              <td className={`py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(sec.orgNetWan)}`}>
                                {fmtWan(sec.orgNetWan)}
                              </td>
                              <td className={`py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(sec.hotMoneyNetWan)}`}>
                                {fmtWan(sec.hotMoneyNetWan)}
                              </td>
                              <td className="py-2 pl-2 pr-3 whitespace-nowrap">
                                <span
                                  className={
                                    sec.consensusLabel === '机构游资共振'
                                      ? 'text-[#C81E1E] font-semibold'
                                      : sec.consensusLabel === '双双净卖' || sec.consensusLabel === '单边净卖'
                                        ? 'text-[#0E7C5A] font-semibold'
                                        : 'text-slate-600'
                                  }
                                >
                                  {sec.consensusLabel}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              );
            })()}

            {data.decisionInsights?.limitDownStructure && (() => {
              const ld = data.decisionInsights.limitDownStructure;
              const badge =
                ld.pressureLevel === 'severe'
                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                  : ld.pressureLevel === 'caution'
                    ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                    : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E7C5A]';
              return (
                <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-3">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">跌停池与核按钮结构</h3>
                        <p className="text-xs text-slate-500 mt-0.5">识别真实亏钱扩散源与连续跌停抛压</p>
                      </div>
                      <span className={`px-2 py-0.5 text-xs font-semibold rounded-sm border whitespace-nowrap ${badge}`}>
                        {ld.pressureLabel}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-3 bg-slate-50 border border-slate-100 rounded-md">
                        <div className="text-[11px] text-slate-500">跌停总数</div>
                        <div className="text-lg font-mono font-semibold tabular-nums text-[#0E7C5A] mt-0.5">
                          {ld.totalCount} 家
                        </div>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-100 rounded-md">
                        <div className="text-[11px] text-slate-500">连续跌停</div>
                        <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                          {ld.consecutiveCount} 家
                          <span className="text-[11px] font-normal text-slate-400 ml-1">最高{ld.maxConsecutiveDays}</span>
                        </div>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-100 rounded-md">
                        <div className="text-[11px] text-slate-500">高位/高换手核按钮</div>
                        <div className="text-lg font-mono font-semibold tabular-nums text-[#C81E1E] mt-0.5">
                          {ld.highBoardCrashCount} 家
                        </div>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-100 rounded-md">
                        <div className="text-[11px] text-slate-500">深跌(&le;-9.5%)</div>
                        <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                          {ld.bigDropCount} 家
                        </div>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed pt-2 border-t border-slate-100">
                    {ld.summary}
                  </p>
                </section>
              );
            })()}
          </div>
        </div>
      )}

      {/* Section 2.5: Limit-Break Risk Warning + Anomaly Catalyst Keywords */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="pb-3 border-b border-slate-100 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">炸板池与“大面率”预警</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                衡量短线追高亏钱效应与封板分歧强度
              </p>
            </div>
            <span
              className={`px-2.5 py-1 text-xs font-semibold rounded-sm whitespace-nowrap border ${
                data.limitBreakSummary.riskLevel === 'severe'
                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                  : data.limitBreakSummary.riskLevel === 'caution'
                    ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                    : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E7C5A]'
              }`}
            >
              {data.limitBreakSummary.riskLabel}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-slate-50 border border-slate-100 rounded-md">
              <div className="text-[11px] text-slate-500">炸板家数</div>
              <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {data.limitBreakSummary.count} 家
              </div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-100 rounded-md">
              <div className="text-[11px] text-slate-500">炸板率</div>
              <div
                className={`text-lg font-mono font-semibold tabular-nums mt-0.5 ${
                  data.limitBreakSummary.brokenRatePct >= 30 ? 'text-[#C81E1E]' : 'text-slate-900'
                }`}
              >
                {data.limitBreakSummary.brokenRatePct.toFixed(1)}%
              </div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-100 rounded-md">
              <div className="text-[11px] text-slate-500">距涨停均回落</div>
              <div className="text-lg font-mono font-semibold tabular-nums text-[#0E7C5A] mt-0.5">
                -{data.limitBreakSummary.avgDrawdownPct.toFixed(1)}%
              </div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-100 rounded-md">
              <div className="text-[11px] text-slate-500">大面(&lt;2%)</div>
              <div
                className={`text-lg font-mono font-semibold tabular-nums mt-0.5 ${
                  data.limitBreakSummary.bigLossCount >= 5 ? 'text-[#C81E1E]' : 'text-slate-900'
                }`}
              >
                {data.limitBreakSummary.bigLossCount} 家
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            {data.limitBreakSummary.note}
          </p>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">今日个股异动催化热词</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              聚合涨停与龙虎榜核心个股官方异动原因关键词（TOP 8）
            </p>
          </div>
          {data.anomalyKeywords.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">暂无异动催化关键词数据。</div>
          ) : (
            <div className="space-y-2.5">
              {data.anomalyKeywords.slice(0, 6).map((kw, idx) => {
                const maxCount = Math.max(...data.anomalyKeywords.map((k) => k.count), 1);
                const widthPct = Math.max(8, Math.round((kw.count / maxCount) * 100));
                return (
                  <div key={kw.keyword}>
                    <div className="flex items-center justify-between text-xs mb-1 gap-2">
                      <div className="min-w-0 truncate">
                        <span className="font-medium text-slate-900">{kw.keyword}</span>
                        <span className="text-slate-400 ml-2 text-[11px]">
                          {kw.sampleTag || '异动催化'} · {kw.sampleStocks.slice(0, 2).join('、')}
                        </span>
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-slate-700 shrink-0">
                        {kw.count} 家
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-xs overflow-hidden">
                      <div
                        className={idx < 2 ? 'h-full bg-[#C81E1E]' : 'h-full bg-slate-500'}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Section 3: Limit-Up Pool, Limit-Break Pool, Dragon-Tiger List, Hot Stocks, Anomalies & Abnormal Monitor */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { key: 'limit_up', label: `涨停池 (${data.limitUpPool.length})` },
                { key: 'limit_down', label: `跌停池 (${data.limitDownPool?.length || 0})` },
                { key: 'limit_break', label: `炸板池 (${data.limitBreakPool.length})` },
                { key: 'dragon_tiger', label: `龙虎榜 (${data.dragonTigerList.length})` },
                { key: 'hot_stocks', label: `热股榜 (${data.hotStocks.length})` },
                { key: 'anomalies', label: `异动原因 (${data.anomalies.length})` },
                { key: 'abnormal', label: `严重异动 (${data.abnormalMonitors.length})` },
              ] as { key: CapitalTab; label: string }[]
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setSubTab(t.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                  subTab === t.key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500">数据来源：同花顺扶摇特色数据接口</span>
        </div>

        <div className="overflow-x-auto">
          {subTab === 'limit_up' && (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pl-5 pr-2 text-left font-medium">股票</th>
                  <th className="py-2.5 px-2 text-right font-medium">涨幅</th>
                  <th className="py-2.5 px-2 text-left font-medium">连板</th>
                  <th className="py-2.5 px-2 text-right font-medium">封板时间</th>
                  <th className="py-2.5 px-2 text-right font-medium">封单额</th>
                  <th className="py-2.5 pl-2 pr-5 text-left font-medium">涨停催化原因</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.limitUpPool.map((st) => (
                  <tr key={st.thscode} className="hover:bg-slate-50">
                    <td className="py-2.5 pl-5 pr-2 whitespace-nowrap">
                      <span className="font-medium text-slate-900">{st.name}</span>{' '}
                      <span className="text-[11px] font-mono text-slate-400">{st.thscode}</span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#C81E1E] whitespace-nowrap">
                      +{st.pctChange.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-2 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {st.continueText}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {st.limitUpTime}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {st.sealMoneyWan.toFixed(0)}万
                    </td>
                    <td className="py-2.5 pl-2 pr-5 text-xs text-slate-600">{st.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {subTab === 'limit_down' && (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pl-5 pr-2 text-left font-medium">股票</th>
                  <th className="py-2.5 px-2 text-right font-medium">涨跌幅</th>
                  <th className="py-2.5 px-2 text-left font-medium">连跌</th>
                  <th className="py-2.5 px-2 text-right font-medium">开板次数</th>
                  <th className="py-2.5 px-2 text-right font-medium">换手率</th>
                  <th className="py-2.5 px-2 text-right font-medium">成交额</th>
                  <th className="py-2.5 pl-2 pr-5 text-left font-medium">备注</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(!data.limitDownPool || data.limitDownPool.length === 0) ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-sm text-slate-500">
                      当前暂无跌停个股明细。
                    </td>
                  </tr>
                ) : (
                  data.limitDownPool.map((st) => (
                    <tr key={st.thscode} className="hover:bg-slate-50">
                      <td className="py-2.5 pl-5 pr-2 whitespace-nowrap">
                        <span className="font-medium text-slate-900">{st.name}</span>{' '}
                        <span className="text-[11px] font-mono text-slate-400">{st.thscode}</span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#0E7C5A] whitespace-nowrap">
                        {st.pctChange.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-2 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {st.continueText || `${st.continueDays}天`}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {st.openTimes} 次
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {st.turnoverRatioPct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {st.turnoverYi.toFixed(2)}亿
                      </td>
                      <td className="py-2.5 pl-2 pr-5 text-xs text-slate-500">{st.reason || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {subTab === 'limit_break' && (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pl-5 pr-2 text-left font-medium">股票</th>
                  <th className="py-2.5 px-2 text-right font-medium">收盘涨幅</th>
                  <th className="py-2.5 px-2 text-right font-medium">距涨停回落</th>
                  <th className="py-2.5 px-2 text-right font-medium">炸板次数</th>
                  <th className="py-2.5 px-2 text-right font-medium">首封时间</th>
                  <th className="py-2.5 px-2 text-right font-medium">换手率</th>
                  <th className="py-2.5 pl-2 pr-5 text-right font-medium">成交额</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.limitBreakPool.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-sm text-slate-500">
                      今日暂无炸板个股明细。
                    </td>
                  </tr>
                ) : (
                  data.limitBreakPool.map((st) => (
                    <tr key={st.thscode} className="hover:bg-slate-50">
                      <td className="py-2.5 pl-5 pr-2 whitespace-nowrap">
                        <span className="font-medium text-slate-900">{st.name}</span>{' '}
                        <span className="text-[11px] font-mono text-slate-400">{st.thscode}</span>
                      </td>
                      <td className={`py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(st.pctChange)}`}>
                        {st.pctChange >= 0 ? '+' : ''}
                        {st.pctChange.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#0E7C5A] whitespace-nowrap">
                        -{st.drawdownFromLimitPct.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {st.openTimes} 次
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {st.firstSealTime || '-'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {st.turnoverRatioPct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 pl-2 pr-5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {st.turnoverYi.toFixed(2)}亿
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {subTab === 'dragon_tiger' && (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pl-5 pr-2 text-left font-medium">股票</th>
                  <th className="py-2.5 px-2 text-right font-medium">涨跌幅</th>
                  <th className="py-2.5 px-2 text-right font-medium">龙虎榜净额</th>
                  <th className="py-2.5 px-2 text-right font-medium">机构净额</th>
                  <th className="py-2.5 px-2 text-right font-medium">游资净额</th>
                  <th className="py-2.5 pl-2 pr-5 text-left font-medium">核心概念标签</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.dragonTigerList.map((st) => (
                  <tr key={st.thscode} className="hover:bg-slate-50">
                    <td className="py-2.5 pl-5 pr-2 whitespace-nowrap">
                      <span className="font-medium text-slate-900">{st.name}</span>{' '}
                      <span className="text-[11px] font-mono text-slate-400">{st.thscode}</span>
                    </td>
                    <td className={`py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(st.pctChange)}`}>
                      {st.pctChange >= 0 ? '+' : ''}
                      {st.pctChange.toFixed(2)}%
                    </td>
                    <td className={`py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(st.netValueWan)}`}>
                      {st.netValueWan >= 0 ? '+' : ''}
                      {st.netValueWan.toFixed(0)}万
                    </td>
                    <td className={`py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(st.orgNetValueWan)}`}>
                      {st.orgNetValueWan === 0 ? '-' : `${st.orgNetValueWan > 0 ? '+' : ''}${st.orgNetValueWan.toFixed(0)}万`}
                    </td>
                    <td className={`py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(st.hotMoneyNetValueWan)}`}>
                      {st.hotMoneyNetValueWan === 0 ? '-' : `${st.hotMoneyNetValueWan > 0 ? '+' : ''}${st.hotMoneyNetValueWan.toFixed(0)}万`}
                    </td>
                    <td className="py-2.5 pl-2 pr-5 text-xs text-slate-600">
                      {st.concepts.join(' · ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {subTab === 'hot_stocks' && (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pl-5 pr-2 text-left font-medium">排名</th>
                  <th className="py-2.5 px-2 text-left font-medium">股票</th>
                  <th className="py-2.5 px-2 text-right font-medium">热度指数</th>
                  <th className="py-2.5 pl-2 pr-5 text-right font-medium">排名变化</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.hotStocks.map((st) => (
                  <tr key={st.thscode} className="hover:bg-slate-50">
                    <td className="py-2.5 pl-5 pr-2 font-mono font-semibold text-slate-700 w-20">
                      {st.rank}
                    </td>
                    <td className="py-2.5 px-2">
                      <span className="font-medium text-slate-900">{st.name}</span>{' '}
                      <span className="text-[11px] font-mono text-slate-400">{st.thscode}</span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                      {st.heat.toLocaleString('zh-CN')}
                    </td>
                    <td className={`py-2.5 pl-2 pr-5 text-right text-xs font-mono tabular-nums ${
                      st.rankTrend === 'up' ? 'text-[#C81E1E]' : st.rankTrend === 'down' ? 'text-[#0E7C5A]' : 'text-slate-400'
                    }`}>
                      {st.rankTrend === 'up' ? `↑ ${st.rankChange}` : st.rankTrend === 'down' ? `↓ ${Math.abs(st.rankChange)}` : '持平'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {subTab === 'anomalies' && (
            <div className="divide-y divide-slate-100">
              {data.anomalies.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">当前暂无个股异动原因解析数据。</div>
              ) : (
                data.anomalies.map((item) => (
                  <div key={item.thscode} className="px-5 py-3.5 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-medium text-slate-900">{item.name}</span>{' '}
                        <span className="text-[11px] font-mono text-slate-400">{item.thscode}</span>
                      </div>
                      <span className="text-xs font-medium text-[#C81E1E]">
                        {item.tagName || '个股异动'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {item.analysisContent || '—'}
                    </p>
                    {item.keywords.length > 0 && (
                      <div className="text-[11px] text-slate-500">
                        关键词：{item.keywords.join(' · ')}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {subTab === 'abnormal' && (
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {data.abnormalMonitors.length === 0 ? (
                <div className="text-sm text-slate-500">当前无重点严重异动监控标的。</div>
              ) : (
                data.abnormalMonitors.map((item) => (
                  <div key={item.thscode} className="border border-slate-200 rounded-md p-3">
                    <div className="text-sm font-medium text-slate-900">{item.name}</div>
                    <div className="text-xs font-mono text-slate-400 mt-0.5">{item.thscode}</div>
                    <div className="text-xs text-[#B45309] font-medium mt-2">{item.label}</div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
