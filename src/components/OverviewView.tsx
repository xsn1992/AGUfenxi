import { ArrowRight } from 'lucide-react';
import type { MarketOverviewPayload, SectorScore } from '../types/market';
import { getPctColorClass, getSentimentTone, SentimentGauge, SparklineChart } from './Charts';

interface OverviewViewProps {
  data: MarketOverviewPayload;
  onSelectSector: (sector: SectorScore) => void;
  onNavigate: (tab: 'overview' | 'plan' | 'sectors' | 'emotion' | 'positions' | 'report' | 'dingtalk') => void;
}

export function OverviewView({ data, onSelectSector, onNavigate }: OverviewViewProps) {
  const { marketSentiment, limitStats, indices, indexSentiments, sectors, forecast, decisionInsights } = data;
  const topSectors = sectors.slice(0, 6);
  const weakSectors = [...sectors].slice(-4).reverse();
  const yesterdayReview = decisionInsights?.yesterdayReview ?? null;
  const historyDaysSaved = decisionInsights?.historyDaysSaved ?? 0;

  return (
    <div className="space-y-6">
      {/* Row 1: Executive Sentiment Anchor + Market Breadth KPI Strip */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-3 flex justify-center lg:border-r lg:border-slate-100 lg:pr-6">
            <SentimentGauge
              score={marketSentiment.score}
              level={marketSentiment.level}
              label={marketSentiment.label}
            />
          </div>
          <div className="lg:col-span-5 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{data.tradeDate} 收盘定调</span>
              <span aria-hidden="true">·</span>
              <span>{data.dataSource === 'fuyao_live' ? '扶摇实时接口' : '缓存收盘快照'}</span>
              {decisionInsights?.emotionCycle && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="px-1.5 py-0.5 font-medium rounded-xs border bg-slate-50 border-slate-200 text-slate-700">
                    周期：{decisionInsights.emotionCycle.phaseLabel}
                  </span>
                </>
              )}
              {decisionInsights?.trendRisk && (
                <span
                  className={`px-1.5 py-0.5 font-medium rounded-xs border ${
                    decisionInsights.trendRisk.mode === 'tailwind'
                      ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
                      : decisionInsights.trendRisk.mode === 'defense'
                        ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E7C5A]'
                        : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                  }`}
                >
                  趋势：{decisionInsights.trendRisk.modeLabel}
                </span>
              )}
            </div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              {forecast.overallBias} · 综合建议总仓位{' '}
              {decisionInsights?.executiveDecision?.positionModel?.band || forecast.recommendedPositionPct}
              {decisionInsights?.executiveDecision?.positionModel && (
                <span className="text-sm font-normal text-slate-500 ml-1.5 tabular-nums">
                  （基准 {decisionInsights.executiveDecision.positionModel.centerPct}%）
                </span>
              )}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {marketSentiment.summary} {marketSentiment.advice}
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('plan')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#C81E1E] underline underline-offset-4 hover:text-[#991B1B] transition-colors cursor-pointer"
              >
                查看次日交易执行方案
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('report')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0F172A] hover:text-[#C81E1E] transition-colors cursor-pointer"
              >
                深度复盘稿
              </button>
              <button
                type="button"
                onClick={() => onNavigate('positions')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
              >
                顶底定位与仓位图
              </button>
              <button
                type="button"
                onClick={() => onNavigate('emotion')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
              >
                连板天梯与龙虎榜
              </button>
            </div>
          </div>
          <div className="lg:col-span-4 grid grid-cols-2 gap-x-6 gap-y-4 lg:border-l lg:border-slate-100 lg:pl-6">
            <div>
              <div className="text-xs text-slate-500">沪深两市成交额</div>
              <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {(data.totalTurnoverYi / 10000).toFixed(2)}万亿
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400">
                {Math.round(data.totalTurnoverYi)} 亿元
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">涨停 / 跌停家数</div>
              <div className="text-xl font-mono font-semibold tabular-nums mt-0.5">
                <span className="text-[#C81E1E]">{limitStats.limitUpCount}</span>
                <span className="text-slate-300 mx-1">/</span>
                <span className="text-[#0E7C5A]">{limitStats.limitDownCount}</span>
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                比值 {marketSentiment.upDownRatioLabel}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">封板率 / 炸板</div>
              <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {(limitStats.sealRate * 100).toFixed(1)}%
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                炸板 {limitStats.limitBreakCount} 家 · 触板 {limitStats.touchedLimitUpCount} 家
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">连板最高高度</div>
              <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {marketSentiment.maxBoardHeight} 板
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {data.ladder[0]?.highBoardNames.join('、') || '首板主导'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Row 1.2: Executive 3-Second Decision Signal & Execution Discipline Card */}
      {decisionInsights?.executiveDecision && (() => {
        const exec = decisionInsights.executiveDecision;
        const tone =
          exec.signal === 'attack'
            ? {
                border: 'border-l-[#C81E1E]',
                badge: 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]',
                dot: 'bg-[#C81E1E]',
              }
            : exec.signal === 'selective'
              ? {
                  border: 'border-l-[#D97706]',
                  badge: 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]',
                  dot: 'bg-[#D97706]',
                }
              : exec.signal === 'defense'
                ? {
                    border: 'border-l-[#0E7C5A]',
                    badge: 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E7C5A]',
                    dot: 'bg-[#0E7C5A]',
                  }
                : {
                    border: 'border-l-[#475569]',
                    badge: 'bg-slate-50 border-slate-200 text-slate-700',
                    dot: 'bg-slate-500',
                  };
        return (
          <section
            aria-label="一屏决策红绿灯与执行纪律"
            className={`bg-white border border-slate-200 border-l-4 ${tone.border} rounded-lg p-5 space-y-4`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-sm font-semibold text-slate-900">一屏决策红绿灯</span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-sm border ${tone.badge}`}
                >
                  <span className={`w-2 h-2 rounded-full ${tone.dot}`} aria-hidden="true" />
                  {exec.signalLabel}
                </span>
                {exec.hasConflict && exec.conflictTitle && (
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-sm bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E]">
                    多空背离：{exec.conflictTitle}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs shrink-0">
                <span className="text-slate-500">综合建议总仓位</span>
                <span className="font-mono font-semibold text-slate-900 bg-slate-50 border border-slate-200 px-2.5 py-0.5 rounded-sm">
                  {exec.effectivePositionBand}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-700 leading-relaxed">{exec.coreThesis}</p>
            {exec.positionModel && (
              <div className="text-[11px] font-mono text-slate-500 bg-slate-50/90 border border-slate-200/70 rounded-md px-3 py-1.5">
                仓位合成口径：{exec.positionModel.formulaNote}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-slate-100">
              <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-[#FEF2F2]/50 border border-[#FECACA]/70 rounded-md px-3 py-2.5">
                  <div className="text-[11px] font-semibold text-[#C81E1E] mb-1">优先关注（剔除过热拥挤）</div>
                  <div className="text-xs text-slate-800 leading-relaxed">
                    {exec.focusDirections.length > 0 ? exec.focusDirections.join('、') : '暂无明显共振主线'}
                  </div>
                </div>
                <div className="bg-[#F0FDF4]/60 border border-[#BBF7D0]/80 rounded-md px-3 py-2.5">
                  <div className="text-[11px] font-semibold text-[#0E7C5A] mb-1">谨慎回避 / 拥挤预警</div>
                  <div className="text-xs text-slate-800 leading-relaxed">
                    {exec.cautionDirections.length > 0 ? exec.cautionDirections.join('、') : '当前无显著拥挤回避方向'}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {exec.actionRules.map((rule) => (
                  <div key={rule.stage} className="bg-slate-50 border border-slate-200/80 rounded-md px-3 py-2.5">
                    <div className="text-[11px] font-semibold text-slate-900 mb-1">{rule.stage}</div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">{rule.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Row 1.5: Yesterday Forecast Review Closed-Loop */}
      {decisionInsights && (
        <section className="bg-white border border-slate-200 rounded-lg px-5 py-4">
          {yesterdayReview ? (
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-900">昨日复盘闭环</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-500 font-mono">对比 {yesterdayReview.prevTradeDate}</span>
                  <span
                    className={`px-2 py-0.5 font-medium rounded-sm border ${
                      yesterdayReview.directionStatus === '方向命中'
                        ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                        : yesterdayReview.directionStatus === '震荡符合'
                          ? 'bg-slate-50 border-slate-200 text-slate-700'
                          : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                    }`}
                  >
                    {yesterdayReview.directionStatus}
                  </span>
                  <span className="px-2 py-0.5 font-medium rounded-sm border bg-slate-50 border-slate-200 text-slate-700">
                    {yesterdayReview.rangeStatus}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{yesterdayReview.summary}</p>
              </div>
              <div className="flex items-center gap-6 shrink-0 lg:border-l lg:border-slate-100 lg:pl-6">
                <div>
                  <div className="text-[11px] text-slate-500">复盘得分</div>
                  <div className="text-lg font-mono font-semibold tabular-nums text-slate-900">
                    {yesterdayReview.reviewScore}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">上证实涨跌</div>
                  <div className={`text-lg font-mono font-semibold tabular-nums ${getPctColorClass(yesterdayReview.actualShPct)}`}>
                    {yesterdayReview.actualShPct >= 0 ? '+' : ''}
                    {yesterdayReview.actualShPct.toFixed(2)}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">前5板块均涨跌</div>
                  <div
                    className={`text-lg font-mono font-semibold tabular-nums ${
                      yesterdayReview.topSectorsAvgPct === null
                        ? 'text-slate-400'
                        : getPctColorClass(yesterdayReview.topSectorsAvgPct)
                    }`}
                  >
                    {yesterdayReview.topSectorsAvgPct === null
                      ? '—'
                      : `${yesterdayReview.topSectorsAvgPct >= 0 ? '+' : ''}${yesterdayReview.topSectorsAvgPct.toFixed(2)}%`}
                  </div>
                </div>
                <div className="hidden sm:block">
                  <div className="text-[11px] text-slate-500">已归档交易日</div>
                  <div className="text-lg font-mono font-semibold tabular-nums text-slate-700">
                    {historyDaysSaved} 天
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-600">
                <span className="font-semibold text-slate-900">昨日复盘闭环</span>
                <span className="text-slate-400">·</span>
                <span>
                  {historyDaysSaved > 0
                    ? `今日已归档第 ${historyDaysSaved} 条真实记录，下一交易日收盘后自动对比预测方向、支撑阻力与板块连续性。`
                    : '当前为缓存快照或暂未积累实时归档，接入同花顺实时行情后每日收盘自动积累对比记录。'}
                </span>
              </div>
              <span className="font-mono text-slate-400 shrink-0">已归档 {historyDaysSaved} 天</span>
            </div>
          )}
        </section>
      )}

      {/* Row 2: 8 Core A-Share Indices Matrix with Individual Sentiment Scores */}
      <section aria-labelledby="indices-heading">
        <div className="flex items-center justify-between mb-3">
          <h3 id="indices-heading" className="text-sm font-semibold text-slate-900">
            核心指数行情与情绪打分
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('emotion')}
            className="text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
          >
            查看完整诊断
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {indices.map((idx, i) => {
            const sent = indexSentiments[i];
            const tone = sent ? getSentimentTone(sent.level) : getSentimentTone('neutral');
            const isUp = idx.pctChange >= 0;
            return (
              <article
                key={idx.thscode}
                className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between hover:border-slate-300 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{idx.name}</div>
                    <div className="text-[11px] font-mono text-slate-400">{idx.thscode}</div>
                  </div>
                  {sent && (
                    <div className="text-right">
                      <div className={`text-sm font-mono font-semibold tabular-nums ${tone.text}`}>
                        {sent.score}分
                      </div>
                      <div className={`text-[11px] font-medium ${tone.text}`}>
                        {sent.label}
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <div className={`text-xl font-mono font-semibold tabular-nums ${getPctColorClass(idx.pctChange)}`}>
                    {idx.lastPrice.toFixed(2)}
                  </div>
                  <div className={`text-xs font-mono font-medium tabular-nums ${getPctColorClass(idx.pctChange)}`}>
                    {isUp ? '+' : ''}
                    {idx.pctChange.toFixed(2)}%
                  </div>
                </div>

                <div className="mt-2">
                  <SparklineChart data={idx.history} positive={isUp} height={36} />
                </div>

                <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                  <span>额 {idx.turnoverYi.toFixed(0)}亿</span>
                  {sent && (
                    <span>
                      撑 {sent.support.toFixed(0)} / 压 {sent.resistance.toFixed(0)}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Row 3: Sector Highlights & Tomorrow Forecast Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Sector Scoring Summary */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">板块量化评分榜</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                基于动量、盘中承接、量能活跃度、涨停共振及龙虎榜资金五维合成
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sectors')}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              全部 {sectors.length} 个板块
            </button>
          </div>

          <div className="overflow-x-auto mt-2">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] text-slate-400 border-b border-slate-100">
                  <th className="py-2 text-left font-medium">板块名称</th>
                  <th className="py-2 text-right font-medium">涨跌幅</th>
                  <th className="py-2 text-right font-medium">成交额</th>
                  <th className="py-2 text-right font-medium">量化评分</th>
                  <th className="py-2 pl-3 text-left font-medium">定性</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...topSectors, ...weakSectors].map((sec) => (
                  <tr
                    key={sec.thscode}
                    onClick={() => onSelectSector(sec)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <td className="py-2.5 pr-2 font-medium text-slate-900 whitespace-nowrap">
                      {sec.name}
                    </td>
                    <td className={`py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(sec.pctChange)}`}>
                      {sec.pctChange >= 0 ? '+' : ''}
                      {sec.pctChange.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {sec.turnoverYi.toFixed(0)}亿
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {sec.score}
                    </td>
                    <td className="py-2.5 pl-3 text-xs whitespace-nowrap">
                      <span
                        className={
                          sec.category === 'strong_main'
                            ? 'text-[#C81E1E] font-medium'
                            : sec.category === 'risk_avoid'
                              ? 'text-[#0E7C5A] font-medium'
                              : 'text-slate-600'
                        }
                      >
                        {sec.categoryLabel}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Tomorrow Scenario Probabilities */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">明日行情情景推演</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  核心判断：{forecast.overallBias}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('report')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
              >
                详细预测
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {forecast.scenarios.map((sc) => {
                const barColor =
                  sc.tone === 'bull'
                    ? 'bg-[#C81E1E]'
                    : sc.tone === 'bear'
                      ? 'bg-[#0E7C5A]'
                      : 'bg-[#64748B]';
                const textColor =
                  sc.tone === 'bull'
                    ? 'text-[#C81E1E]'
                    : sc.tone === 'bear'
                      ? 'text-[#0E7C5A]'
                      : 'text-slate-700';
                return (
                  <div key={sc.name}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className={`font-medium ${textColor}`}>{sc.name}</span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900">
                        {sc.probability}%
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-xs overflow-hidden mb-1.5">
                      <div className={`h-full ${barColor}`} style={{ width: `${sc.probability}%` }} />
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      条件：{sc.trigger}。策略：{sc.strategy}。
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="text-xs font-medium text-slate-700 mb-2">明日开盘重点观察</div>
            <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
              {forecast.watchPoints.map((pt, i) => (
                <li key={i} className="flex gap-2">
                  <span className="font-mono text-slate-400 shrink-0">0{i + 1}.</span>
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
