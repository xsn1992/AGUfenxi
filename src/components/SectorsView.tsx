import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { ConceptScore, DecisionInsightsPayload, SectorCategory, SectorScore } from '../types/market';
import { FactorBreakdownBars, getPctColorClass } from './Charts';

interface SectorsViewProps {
  sectors: SectorScore[];
  concepts: ConceptScore[];
  selectedSectorCode: string | null;
  onSelectSectorCode: (code: string) => void;
  decisionInsights?: DecisionInsightsPayload;
}

type FilterKey = 'all' | SectorCategory;
type SortKey = 'score' | 'pctChange' | 'turnoverYi' | 'limitUpMatches';

const FILTER_OPTIONS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'strong_main', label: '强势主线' },
  { key: 'active_rotation', label: '震荡活跃' },
  { key: 'defensive_dip', label: '防御低吸' },
  { key: 'risk_avoid', label: '风险回避' },
];

export function SectorsView({
  sectors,
  concepts,
  selectedSectorCode,
  onSelectSectorCode,
  decisionInsights,
}: SectorsViewProps) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('score');

  const continuityMap = useMemo(() => {
    const map = new Map<string, NonNullable<DecisionInsightsPayload['sectorContinuity']>[number]>();
    for (const item of decisionInsights?.sectorContinuity ?? []) {
      map.set(item.name, item);
    }
    return map;
  }, [decisionInsights]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sectors
      .filter((s) => (filter === 'all' ? true : s.category === filter))
      .filter((s) => (q ? s.name.toLowerCase().includes(q) || s.thscode.toLowerCase().includes(q) : true))
      .sort((a, b) => b[sortKey] - a[sortKey]);
  }, [sectors, filter, query, sortKey]);

  const activeSector =
    sectors.find((s) => s.thscode === selectedSectorCode) || filtered[0] || sectors[0] || null;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setFilter(opt.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === opt.key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索板块名称或代码"
              aria-label="搜索板块名称或代码"
              className="pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/15 w-52"
            />
          </div>

          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            aria-label="排序方式"
            className="px-3 py-1.5 text-sm border border-slate-200 rounded-md bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
          >
            <option value="score">按综合评分排序</option>
            <option value="pctChange">按当日涨幅排序</option>
            <option value="turnoverYi">按成交额排序</option>
            <option value="limitUpMatches">按涨停共振排序</option>
          </select>
        </div>
      </div>

      {/* Main Split: Ranked Table + Scoring Explanation Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>共筛选出 {filtered.length} 个同花顺行业板块</span>
            <div className="flex items-center gap-3">
              {decisionInsights && (
                <span className="text-slate-400">
                  连续性档案：{decisionInsights.historyDaysSaved} 天
                </span>
              )}
              <span>点击行查看评分依据与关注个股</span>
            </div>
          </div>
          {decisionInsights?.droppedSectors && decisionInsights.droppedSectors.length > 0 && (
            <div className="px-5 py-2 bg-[#FEF2F2]/60 border-b border-slate-100 text-[11px] text-slate-600 flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-[#991B1B]">昨日强势今掉队观察：</span>
              <span>{decisionInsights.droppedSectors.join('、')}</span>
            </div>
          )}
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              未找到匹配的板块，请调整筛选条件或清空搜索词。
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[620px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 pl-5 pr-2 text-left font-medium">板块</th>
                    <th className="py-2.5 px-2 text-right font-medium">涨跌幅</th>
                    <th className="py-2.5 px-2 text-right font-medium">成交额</th>
                    <th className="py-2.5 px-2 text-right font-medium">涨停共振</th>
                    <th className="py-2.5 px-2 text-right font-medium">总评分</th>
                    <th className="py-2.5 pl-2 pr-5 text-left font-medium">评级</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((sec) => {
                    const isSelected = activeSector?.thscode === sec.thscode;
                    return (
                      <tr
                        key={sec.thscode}
                        onClick={() => onSelectSectorCode(sec.thscode)}
                        className={`transition-colors cursor-pointer ${
                          isSelected ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 pl-5 pr-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-slate-900">{sec.name}</span>
                            {(() => {
                              const ct = continuityMap.get(sec.name);
                              if (!ct) return null;
                              const badgeStyle =
                                ct.tag === '持续主线'
                                  ? 'bg-[#FEF2F2] text-[#C81E1E] border-[#FECACA]'
                                  : ct.tag === '新晋升温'
                                    ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                                    : 'bg-slate-50 text-slate-500 border-slate-200';
                              return (
                                <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded-xs border whitespace-nowrap ${badgeStyle}`}>
                                  {ct.tag === '持续主线'
                                    ? `连${ct.consecutiveDays}天`
                                    : ct.tag}
                                  {ct.rankDelta !== null && ct.rankDelta !== 0
                                    ? ct.rankDelta > 0
                                      ? ` ↑${ct.rankDelta}`
                                      : ` ↓${Math.abs(ct.rankDelta)}`
                                    : ''}
                                </span>
                              );
                            })()}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">{sec.thscode}</div>
                        </td>
                        <td className={`py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(sec.pctChange)}`}>
                          {sec.pctChange >= 0 ? '+' : ''}
                          {sec.pctChange.toFixed(2)}%
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {sec.turnoverYi.toFixed(1)}亿
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {sec.limitUpMatches} 只
                        </td>
                        <td className="py-3 px-2 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {sec.score}
                        </td>
                        <td className="py-3 pl-2 pr-5 text-xs whitespace-nowrap">
                          <span
                            className={
                              sec.category === 'strong_main'
                                ? 'text-[#C81E1E] font-medium'
                                : sec.category === 'risk_avoid'
                                  ? 'text-[#0E7C5A] font-medium'
                                  : sec.category === 'defensive_dip'
                                    ? 'text-[#1E40AF] font-medium'
                                    : 'text-slate-600'
                            }
                          >
                            {sec.categoryLabel}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Sector Score Reasoning & Focus Stocks */}
        <aside className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-6 xl:sticky xl:top-20">
          {activeSector ? (
            <>
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <div className="text-xs text-slate-500">
                    {activeSector.thscode} · {activeSector.categoryLabel}
                  </div>
                  <h3 className="text-xl font-semibold text-slate-900 mt-0.5">
                    {activeSector.name}
                  </h3>
                  <div className="flex items-center gap-3 mt-1.5 text-sm font-mono tabular-nums">
                    <span className={getPctColorClass(activeSector.pctChange)}>
                      {activeSector.pctChange >= 0 ? '+' : ''}
                      {activeSector.pctChange.toFixed(2)}%
                    </span>
                    <span className="text-slate-400">|</span>
                    <span className="text-slate-600">成交 {activeSector.turnoverYi.toFixed(1)} 亿</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">综合评分</div>
                  <div className="text-3xl font-mono font-semibold tabular-nums text-slate-900">
                    {activeSector.score}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-900 mb-3">五维评分拆解</h4>
                <FactorBreakdownBars factors={activeSector.factors} />
              </div>

              <div className="pt-4 border-t border-slate-100">
                <h4 className="text-xs font-semibold text-slate-900 mb-2">评分逻辑说明</h4>
                <p className="text-sm text-slate-600 leading-relaxed">{activeSector.reasoning}</p>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <h4 className="text-xs font-semibold text-slate-900 mb-3">值得关注的关联核心个股</h4>
                {activeSector.focusStocks.length === 0 ? (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    当日涨停池与龙虎榜中暂无直接匹配的强势催化个股，建议等待板块放量共振后再筛选前排标的。
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-100 rounded-md">
                    {activeSector.focusStocks.map((st) => (
                      <div key={st.thscode} className="p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-sm font-medium text-slate-900">
                            {st.name}{' '}
                            <span className="text-xs font-mono text-slate-400 font-normal">
                              {st.thscode}
                            </span>
                          </div>
                          <div className="text-xs font-mono tabular-nums text-[#C81E1E]">
                            {st.tag} · {st.metric}
                          </div>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 leading-relaxed">{st.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-500">请选择左侧任意板块查看评分拆解。</div>
          )}
        </aside>
      </div>

      {/* Hot Concept Index Scoring Section */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">同花顺热点概念题材综合评分</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              基于涨停池与龙虎榜个股官方所属概念反查并剔除泛化标签，评估题材共振热度（共 {concepts.length} 个活跃概念）
            </p>
          </div>
          <span className="text-xs text-slate-400">数据源：ths-index-list-by-stock + 概念指数快照</span>
        </div>

        {concepts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            当前暂无有效热点概念指数数据。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pl-5 pr-2 text-left font-medium whitespace-nowrap">排名 / 概念题材</th>
                  <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">涨跌幅</th>
                  <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">成交额</th>
                  <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">涨停共振</th>
                  <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">龙虎净额</th>
                  <th className="py-2.5 px-2 text-left font-medium whitespace-nowrap">异动催化词</th>
                  <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">综合评分</th>
                  <th className="py-2.5 pl-2 pr-5 text-left font-medium whitespace-nowrap">前排锚点个股</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {concepts.map((c, idx) => {
                  const lhbWan = c.lhbNetWan;
                  const lhbText =
                    Math.abs(lhbWan) >= 10000
                      ? `${lhbWan >= 0 ? '+' : ''}${(lhbWan / 10000).toFixed(2)}亿`
                      : `${lhbWan >= 0 ? '+' : ''}${Math.round(lhbWan)}万`;
                  return (
                    <tr key={c.thscode} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 pl-5 pr-2 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`inline-flex items-center justify-center w-5 h-5 rounded-xs font-mono text-[11px] font-semibold ${
                              idx < 3 ? 'bg-[#C81E1E] text-white' : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <div>
                            <div className="font-medium text-slate-900">{c.name}</div>
                            <div className="text-[11px] font-mono text-slate-400">{c.thscode}</div>
                          </div>
                        </div>
                      </td>
                      <td className={`py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(c.pctChange)}`}>
                        {c.pctChange >= 0 ? '+' : ''}
                        {c.pctChange.toFixed(2)}%
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {c.turnoverYi.toFixed(1)}亿
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {c.limitUpMatches} 只
                      </td>
                      <td className={`py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(lhbWan)}`}>
                        {lhbText}
                      </td>
                      <td className="py-3 px-2 text-xs text-slate-600">
                        {c.anomalyKeywords.length > 0 ? c.anomalyKeywords.slice(0, 3).join(' · ') : '—'}
                      </td>
                      <td className="py-3 px-2 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {c.score}
                      </td>
                      <td className="py-3 pl-2 pr-5 text-xs text-slate-600">
                        {c.focusStocks.length > 0 ? c.focusStocks.slice(0, 3).join('、') : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
