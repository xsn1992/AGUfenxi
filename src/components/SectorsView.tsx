import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type {
  ConceptScore,
  DecisionInsightsPayload,
  SectorCategory,
  SectorRotationItem,
  SectorRotationSummary,
  SectorScore,
} from '../types/market';
import { FactorBreakdownBars, getPctColorClass } from './Charts';

interface SectorsViewProps {
  sectors: SectorScore[];
  concepts: ConceptScore[];
  selectedSectorCode: string | null;
  onSelectSectorCode: (code: string) => void;
  decisionInsights?: DecisionInsightsPayload;
}

function quadStyle(q: SectorRotationItem['quadrant']): { fill: string; text: string; bg: string; border: string } {
  switch (q) {
    case 'leading':
      return { fill: '#C81E1E', text: 'text-[#C81E1E]', bg: 'bg-[#FEF2F2]', border: 'border-[#FECACA]' };
    case 'improving':
      return { fill: '#2563EB', text: 'text-[#1D4ED8]', bg: 'bg-[#EFF6FF]', border: 'border-[#BFDBFE]' };
    case 'weakening':
      return { fill: '#D97706', text: 'text-[#B45309]', bg: 'bg-[#FFFBEB]', border: 'border-[#FDE68A]' };
    case 'lagging':
      return { fill: '#0E7C5A', text: 'text-[#0E7C5A]', bg: 'bg-[#F0FDF4]', border: 'border-[#BBF7D0]' };
  }
}

function SectorRotationChart({
  rotation,
  onSelectCode,
}: {
  rotation: SectorRotationSummary;
  onSelectCode: (code: string) => void;
}) {
  const W = 540;
  const H = 310;
  const padL = 44;
  const padR = 22;
  const padT = 24;
  const padB = 34;
  const pw = W - padL - padR;
  const ph = H - padT - padB;

  const xs = rotation.items.map((i) => i.relMomentum20dPct);
  const ys = rotation.items.map((i) => i.relMomentum5dPct);
  const maxX = Math.max(4, ...xs.map((v) => Math.abs(v))) * 1.15;
  const maxY = Math.max(3, ...ys.map((v) => Math.abs(v))) * 1.18;

  const xOf = (v: number) => padL + ((v + maxX) / (2 * maxX)) * pw;
  const yOf = (v: number) => padT + (1 - (v + maxY) / (2 * maxY)) * ph;
  const zx = xOf(0);
  const zy = yOf(0);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="行业轮动四象限图">
      {/* Quadrant backgrounds */}
      <rect x={zx} y={padT} width={padL + pw - zx} height={zy - padT} fill="#FEF2F2" fillOpacity="0.45" />
      <rect x={padL} y={padT} width={zx - padL} height={zy - padT} fill="#EFF6FF" fillOpacity="0.45" />
      <rect x={zx} y={zy} width={padL + pw - zx} height={padT + ph - zy} fill="#FFFBEB" fillOpacity="0.45" />
      <rect x={padL} y={zy} width={zx - padL} height={padT + ph - zy} fill="#F0FDF4" fillOpacity="0.45" />

      {/* Outer frame & zero axes */}
      <rect x={padL} y={padT} width={pw} height={ph} fill="none" stroke="#E2E8F0" strokeWidth="1" />
      <line x1={zx} y1={padT} x2={zx} y2={padT + ph} stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />
      <line x1={padL} y1={zy} x2={padL + pw} y2={zy} stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />

      {/* Quadrant labels */}
      <text x={padL + pw - 8} y={padT + 14} textAnchor="end" fontSize="10.5" fontWeight="600" fill="#B91C1C">趋势领涨</text>
      <text x={padL + 8} y={padT + 14} textAnchor="start" fontSize="10.5" fontWeight="600" fill="#1D4ED8">低位启动</text>
      <text x={padL + pw - 8} y={padT + ph - 8} textAnchor="end" fontSize="10.5" fontWeight="600" fill="#B45309">高位拥挤/转弱</text>
      <text x={padL + 8} y={padT + ph - 8} textAnchor="start" fontSize="10.5" fontWeight="600" fill="#0E7C5A">走弱滞后</text>

      {/* Axis captions */}
      <text x={padL + pw / 2} y={H - 8} textAnchor="middle" fontSize="10" fill="#64748B">
        20日相对上证强弱 (%)
      </text>
      <text
        x={13}
        y={padT + ph / 2}
        textAnchor="middle"
        fontSize="10"
        fill="#64748B"
        transform={`rotate(-90 13 ${padT + ph / 2})`}
      >
        5日相对强弱 (%)
      </text>

      {/* Dots */}
      {rotation.items.slice(0, 16).map((item, idx) => {
        const cx = xOf(item.relMomentum20dPct);
        const cy = yOf(item.relMomentum5dPct);
        const r = Math.max(4.5, Math.min(11, 3.8 + item.turnoverSharePct * 0.9));
        const st = quadStyle(item.quadrant);
        const showLabel = idx < 10 || item.crowdingLevel === '过热拥挤';
        const tx = cx > padL + pw - 62 ? cx - r - 3 : cx + r + 3;
        const anchor = cx > padL + pw - 62 ? 'end' : 'start';
        return (
          <g
            key={item.thscode}
            className="cursor-pointer"
            onClick={() => onSelectCode(item.thscode)}
          >
            <circle cx={cx} cy={cy} r={r} fill={st.fill} fillOpacity="0.72" stroke="#FFFFFF" strokeWidth="1.2">
              <title>{`${item.name} · 20日相对${item.relMomentum20dPct >= 0 ? '+' : ''}${item.relMomentum20dPct}% · 5日相对${item.relMomentum5dPct >= 0 ? '+' : ''}${item.relMomentum5dPct}% · 成交占比${item.turnoverSharePct}%`}</title>
            </circle>
            {showLabel && (
              <text x={tx} y={cy + 3.5} textAnchor={anchor} fontSize="10" fontWeight="500" fill="#1E293B">
                {item.name.length > 5 ? item.name.slice(0, 5) : item.name}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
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
      {/* Sector Rotation 4-Quadrant & Crowding Panel */}
      {decisionInsights?.sectorRotation && (() => {
        const rot = decisionInsights.sectorRotation;
        return (
          <section className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">行业轮动四象限与成交拥挤度预警</h3>
                <p className="text-xs text-slate-500 mt-0.5">{rot.summary}</p>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                气泡大小 = 占两市成交比 · 历史覆盖 {rot.historyCount} 行业
              </span>
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 mt-3 items-center">
              <div className="xl:col-span-6">
                <SectorRotationChart rotation={rot} onSelectCode={onSelectSectorCode} />
              </div>
              <div className="xl:col-span-6 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 pl-3 pr-2 text-left font-medium">板块</th>
                      <th className="py-2 px-2 text-left font-medium">象限</th>
                      <th className="py-2 px-2 text-right font-medium">5日相对</th>
                      <th className="py-2 px-2 text-right font-medium">20日相对</th>
                      <th className="py-2 px-2 text-right font-medium">成交占比</th>
                      <th className="py-2 pl-2 pr-3 text-left font-medium">拥挤度</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rot.items.slice(0, 8).map((item) => {
                      const qs = quadStyle(item.quadrant);
                      return (
                        <tr
                          key={item.thscode}
                          onClick={() => onSelectSectorCode(item.thscode)}
                          className="hover:bg-slate-50 cursor-pointer"
                        >
                          <td className="py-2 pl-3 pr-2 font-medium text-slate-900 whitespace-nowrap">{item.name}</td>
                          <td className="py-2 px-2 whitespace-nowrap">
                            <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded-xs border ${qs.bg} ${qs.border} ${qs.text}`}>
                              {item.quadrantLabel}
                            </span>
                          </td>
                          <td className={`py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(item.relMomentum5dPct)}`}>
                            {item.relMomentum5dPct >= 0 ? '+' : ''}
                            {item.relMomentum5dPct.toFixed(1)}%
                          </td>
                          <td className={`py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(item.relMomentum20dPct)}`}>
                            {item.relMomentum20dPct >= 0 ? '+' : ''}
                            {item.relMomentum20dPct.toFixed(1)}%
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {item.turnoverSharePct.toFixed(2)}%
                          </td>
                          <td
                            className={`py-2 pl-2 pr-3 whitespace-nowrap ${
                              item.crowdingLevel === '过热拥挤'
                                ? 'text-[#C81E1E] font-semibold'
                                : item.crowdingLevel === '活跃放量'
                                  ? 'text-[#B45309]'
                                  : 'text-slate-500'
                            }`}
                          >
                            {item.crowdingLevel}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Deep Decision Panels: Money-Flow Slopes (3/5D) + Leader Divergence & Catch-up Radar */}
      {(decisionInsights?.moneyFlowSlopes || decisionInsights?.leaderDivergence) && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
          {decisionInsights.moneyFlowSlopes && (() => {
            const flows = decisionInsights.moneyFlowSlopes;
            const rows = [
              ...flows.topInflow.slice(0, 4),
              ...flows.pulseRisks.slice(0, 2),
              ...flows.outflowRisks.slice(0, 3),
            ].filter((item, idx, arr) => arr.findIndex((x) => x.thscode === item.thscode) === idx).slice(0, 8);
            const maxAbs = Math.max(8, ...rows.map((r) => Math.abs(r.flowSlopePct)));
            return (
              <section className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
                <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">资金流连续 3/5 日净流入斜率</h3>
                    <p className="text-xs text-slate-500 mt-0.5">{flows.summary}</p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0">
                    覆盖 {flows.historyCount} 行业
                  </span>
                </div>
                {rows.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center py-8 text-xs text-slate-400">
                    暂未获取到行业历史日线序列，接入后自动测算 3/5 日量价资金流斜率。
                  </div>
                ) : (
                  <div className="overflow-x-auto mt-2">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2 pl-2 pr-2 text-left font-medium">板块</th>
                          <th className="py-2 px-2 text-right font-medium">当日</th>
                          <th className="py-2 px-2 text-center font-medium">5日流向斜率</th>
                          <th className="py-2 px-2 text-right font-medium">持续</th>
                          <th className="py-2 pl-2 pr-2 text-left font-medium">形态判定</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rows.map((item) => {
                          const pos = item.flowSlopePct >= 0;
                          const pctW = Math.min(50, Math.max(4, (Math.abs(item.flowSlopePct) / maxAbs) * 50));
                          const badgeCls =
                            item.signal === 'accelerating'
                              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
                              : item.signal === 'steady_inflow'
                                ? 'bg-[#FFF7ED] border-[#FED7AA] text-[#C2410C]'
                                : item.signal === 'one_day_pulse'
                                  ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                                  : item.signal === 'steady_outflow'
                                    ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E7C5A]'
                                    : 'bg-slate-50 border-slate-200 text-slate-600';
                          const barColor =
                            item.signal === 'accelerating'
                              ? 'bg-[#C81E1E]'
                              : item.signal === 'steady_inflow'
                                ? 'bg-[#EA580C]'
                                : item.signal === 'one_day_pulse'
                                  ? 'bg-[#D97706]'
                                  : item.signal === 'steady_outflow'
                                    ? 'bg-[#0E7C5A]'
                                    : 'bg-slate-400';
                          return (
                            <tr
                              key={item.thscode}
                              onClick={() => onSelectSectorCode(item.thscode)}
                              className="hover:bg-slate-50 cursor-pointer"
                            >
                              <td className="py-2 pl-2 pr-2 font-medium text-slate-900 whitespace-nowrap">{item.name}</td>
                              <td className={`py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(item.pctChange)}`}>
                                {item.pctChange >= 0 ? '+' : ''}
                                {item.pctChange.toFixed(1)}%
                              </td>
                              <td className="py-2 px-2 whitespace-nowrap">
                                <div className="flex items-center gap-2 justify-center">
                                  <div className="relative w-24 h-2.5 bg-slate-100 rounded-xs overflow-hidden">
                                    <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-300" />
                                    <div
                                      className={`absolute top-0 bottom-0 ${barColor}`}
                                      style={pos ? { left: '50%', width: `${pctW}%` } : { right: '50%', width: `${pctW}%` }}
                                    />
                                  </div>
                                  <span className={`font-mono text-[11px] tabular-nums w-12 text-right ${pos ? 'text-[#C81E1E]' : 'text-[#0E7C5A]'}`}>
                                    {pos ? '+' : ''}
                                    {item.flowSlopePct.toFixed(1)}%
                                  </span>
                                </div>
                              </td>
                              <td className="py-2 px-2 text-right font-mono text-[11px] text-slate-600 whitespace-nowrap">
                                {item.consecutiveInflowDays > 0
                                  ? `连入${item.consecutiveInflowDays}日`
                                  : item.consecutiveOutflowDays > 0
                                    ? `连出${item.consecutiveOutflowDays}日`
                                    : '拉锯'}
                              </td>
                              <td className="py-2 pl-2 pr-2 whitespace-nowrap">
                                <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded-xs border ${badgeCls}`}>
                                  {item.signalLabel}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })()}

          {decisionInsights.leaderDivergence && (() => {
            const ld = decisionInsights.leaderDivergence;
            return (
              <section className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
                <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">领涨板块与龙头股背离 / 补涨雷达</h3>
                    <p className="text-xs text-slate-500 mt-0.5">{ld.summary}</p>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-mono shrink-0">
                    <span className="px-1.5 py-0.5 rounded-xs bg-[#FEF2F2] text-[#C81E1E]">共振 {ld.resonanceCount}</span>
                    <span className="px-1.5 py-0.5 rounded-xs bg-[#EFF6FF] text-[#1D4ED8]">补涨 {ld.catchUpCount}</span>
                    <span className="px-1.5 py-0.5 rounded-xs bg-[#FFFBEB] text-[#B45309]">背离 {ld.divergenceCount}</span>
                  </div>
                </div>
                <div className="overflow-x-auto mt-2">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2 pl-2 pr-2 text-left font-medium">板块</th>
                        <th className="py-2 px-2 text-right font-medium">涨跌</th>
                        <th className="py-2 px-2 text-left font-medium">信号</th>
                        <th className="py-2 px-2 text-left font-medium">梯队 / 炸跌停</th>
                        <th className="py-2 pl-2 pr-2 text-left font-medium">代表前排</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ld.items.slice(0, 8).map((item) => {
                        const cls =
                          item.status === 'leader_divergence'
                            ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                            : item.status === 'resonance'
                              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
                              : item.status === 'catch_up_opportunity'
                                ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]'
                                : item.status === 'broad_weak'
                                  ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E7C5A]'
                                  : 'bg-slate-50 border-slate-200 text-slate-600';
                        return (
                          <tr
                            key={item.thscode}
                            title={item.note}
                            onClick={() => onSelectSectorCode(item.thscode)}
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="py-2 pl-2 pr-2 font-medium text-slate-900 whitespace-nowrap">{item.name}</td>
                            <td className={`py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(item.sectorPctChange)}`}>
                              {item.sectorPctChange >= 0 ? '+' : ''}
                              {item.sectorPctChange.toFixed(1)}%
                            </td>
                            <td className="py-2 px-2 whitespace-nowrap">
                              <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded-xs border ${cls}`}>
                                {item.statusLabel}
                              </span>
                            </td>
                            <td className="py-2 px-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                              {item.maxBoardHeight}板 · 首{item.firstBoardCount} · 炸{item.brokenCount}/跌{item.limitDownCount}
                            </td>
                            <td className="py-2 pl-2 pr-2 text-[11px] text-slate-600 whitespace-nowrap">
                              {item.leaderNames.length > 0 ? item.leaderNames.join('、') : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })()}
        </div>
      )}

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
