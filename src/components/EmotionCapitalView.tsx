import { useState } from 'react';
import type { MarketOverviewPayload } from '../types/market';
import { getPctColorClass, getSentimentTone, LadderBarChart } from './Charts';

interface EmotionCapitalViewProps {
  data: MarketOverviewPayload;
}

type CapitalTab = 'limit_up' | 'dragon_tiger' | 'hot_stocks' | 'abnormal';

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

      {/* Section 3: Limit-Up Pool, Dragon-Tiger List, Hot Stocks & Abnormal Monitor */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { key: 'limit_up', label: `涨停池 (${data.limitUpPool.length})` },
                { key: 'dragon_tiger', label: `龙虎榜 (${data.dragonTigerList.length})` },
                { key: 'hot_stocks', label: `热股榜 (${data.hotStocks.length})` },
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
