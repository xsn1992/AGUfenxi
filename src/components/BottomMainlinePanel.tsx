import { useState } from 'react';
import { Lock, CheckCircle2, AlertTriangle, CircleDashed, History } from 'lucide-react';
import type { BottomChecklistPayload, BottomIndicatorStatus } from '../types/market';

interface BottomMainlinePanelProps {
  data: BottomChecklistPayload;
}

function getStatusBadge(status: BottomIndicatorStatus): string {
  switch (status) {
    case 'met':
      return 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]';
    case 'partial':
      return 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]';
    case 'unmet':
      return 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]';
    case 'unavailable':
      return 'bg-slate-50 border-slate-200 text-slate-400';
  }
}

function getMainlineTone(stageLabel: string): string {
  if (stageLabel === '核心长主线') return 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]';
  if (stageLabel === '高弹性主线') return 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]';
  if (stageLabel === '压舱石底仓') return 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]';
  return 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E7C5A]';
}

export function BottomMainlinePanel({ data }: BottomMainlinePanelProps) {
  const [showCases, setShowCases] = useState(false);

  const stageTone =
    data.maturityPct >= 72
      ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
      : data.maturityPct >= 50
        ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
        : 'bg-slate-100 border-slate-200 text-slate-700';

  const barColor =
    data.maturityPct >= 72
      ? 'bg-[#0E7C5A]'
      : data.maturityPct >= 50
        ? 'bg-[#D97706]'
        : 'bg-[#64748B]';

  return (
    <div className="space-y-6">
      {/* Bottom Checklist Card */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                历次 A 股大底规律与当前底部指标清单
              </h3>
              <span className={`px-2 py-0.5 text-[11px] font-semibold rounded-sm border ${stageTone}`}>
                {data.stageLabel} · 成熟度 {data.maturityPct}%
              </span>
            </div>
            <p className="text-xs text-slate-500">{data.summary}</p>
          </div>
          <div className="flex items-center gap-4 shrink-0 text-xs font-mono tabular-nums">
            <div className="text-center">
              <div className="text-[10.5px] font-sans text-slate-400">已满足</div>
              <div className="text-lg font-bold text-[#065F46]">{data.metCount}</div>
            </div>
            <div className="text-center">
              <div className="text-[10.5px] font-sans text-slate-400">部分满足</div>
              <div className="text-lg font-bold text-[#B45309]">{data.partialCount}</div>
            </div>
            <div className="text-center">
              <div className="text-[10.5px] font-sans text-slate-400">未满足</div>
              <div className="text-lg font-bold text-[#C81E1E]">{data.unmetCount}</div>
            </div>
            <div className="text-center pl-3 border-l border-slate-100">
              <div className="text-[10.5px] font-sans text-slate-400">已评估</div>
              <div className="text-lg font-bold text-slate-900">{data.totalEvaluated}</div>
            </div>
          </div>
        </div>

        <div className="px-5 py-4 space-y-4">
          {/* Maturity Progress Bar + Met/Missing Summary */}
          <div className="space-y-2.5">
            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div className={`h-full ${barColor} transition-all`} style={{ width: `${data.maturityPct}%` }} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-md bg-[#F0FDF4]/80 border border-[#BBF7D0]/80 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0E7C5A] shrink-0 mt-0.5" />
                <div className="text-slate-700 leading-relaxed">
                  <span className="font-semibold text-[#065F46]">当前已满足：</span>
                  {data.metSummary.replace(/^已满足\s*\d+\s*项[：:]/, '')}
                </div>
              </div>
              <div className="p-3 rounded-md bg-[#FEF2F2]/70 border border-[#FECACA]/80 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-[#C81E1E] shrink-0 mt-0.5" />
                <div className="text-slate-700 leading-relaxed">
                  <span className="font-semibold text-[#991B1B]">当前仍欠缺：</span>
                  {data.missingSummary.replace(/^仍欠缺(?:\/待巩固)?[：:]/, '')}
                </div>
              </div>
            </div>
          </div>

          {/* Indicator Checklist Table */}
          <div className="overflow-x-auto border border-slate-100 rounded-md">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pl-4 pr-2 text-left font-medium whitespace-nowrap">维度 / 指标</th>
                  <th className="py-2.5 px-2 text-left font-medium whitespace-nowrap">状态</th>
                  <th className="py-2.5 px-2 text-left font-medium min-w-[200px]">当前实测读数</th>
                  <th className="py-2.5 px-2 text-left font-medium min-w-[230px]">历次底部规律阈值</th>
                  <th className="py-2.5 pl-2 pr-4 text-left font-medium min-w-[220px]">判断与来源</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.indicators.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 pl-4 pr-2 whitespace-nowrap">
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-xs bg-slate-100 text-slate-600 mr-1.5">
                        {item.category}
                      </span>
                      <span className="font-semibold text-slate-900">{item.name}</span>
                    </td>
                    <td className="py-3 px-2 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold rounded-sm border ${getStatusBadge(item.status)}`}
                      >
                        {item.status === 'unavailable' && <CircleDashed className="w-3 h-3" />}
                        {item.statusLabel}
                      </span>
                    </td>
                    <td className="py-3 px-2 font-mono text-slate-900 leading-relaxed">
                      {item.currentReading}
                    </td>
                    <td className="py-3 px-2 text-slate-500 leading-relaxed">
                      {item.historicalRule}
                    </td>
                    <td className="py-3 pl-2 pr-4 text-slate-600 leading-relaxed">
                      <div>{item.detail}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{item.sourceNote}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Historical Bottom Cases Toggle */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowCases((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              {showCases ? '收起' : '展开'} A 股历次 6 大历史底部规律对照表（998 / 1664 / 1849 / 2440 / 2863 / 2635）
            </button>
            {showCases && (
              <div className="mt-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {data.historicalCases.map((hc) => (
                  <div key={hc.period} className="p-3.5 rounded-md bg-slate-50 border border-slate-200/80 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{hc.period}</span>
                      <span className="font-mono text-[11px] font-semibold text-[#0E7C5A]">{hc.drawdownPct}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">{hc.indexLow}</div>
                    <p className="text-slate-600 leading-relaxed">
                      <span className="font-medium text-slate-800">底部特征：</span>
                      {hc.keyTraits}
                    </p>
                    <p className="text-slate-600 leading-relaxed">
                      <span className="font-medium text-[#C81E1E]">启动信号：</span>
                      {hc.ignitionSignal}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Weekly-Locked Future Bull Market Mainlines */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">后期牛市预计主线</h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-sm border bg-slate-900 text-white border-slate-900">
                <Lock className="w-3 h-3" />
                周度锁定 · {data.weeklyMainlines.weekKey}
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                锁定至 {data.weeklyMainlines.lockExpiresAt}（≥{data.weeklyMainlines.validDays}天不变）
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{data.weeklyMainlines.regimeSummary}</p>
          </div>
          <div className="text-[11px] text-slate-400 shrink-0 max-w-[260px] text-right">
            {data.weeklyMainlines.lockNote}
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5">
          {data.weeklyMainlines.mainlines.map((ml) => (
            <div
              key={ml.id}
              className="p-4 rounded-md border border-slate-200 bg-slate-50/40 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-slate-400">TOP {ml.rank}</span>
                  <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded-sm border ${getMainlineTone(ml.stageLabel)}`}>
                    {ml.stageLabel}
                  </span>
                </div>
                <div className="text-sm font-semibold text-slate-900 leading-snug">{ml.name}</div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-slate-500">周度锚定分</span>
                  <span className="font-mono font-bold text-slate-900">{ml.convictionScore}</span>
                  <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div className="h-full bg-[#0F172A]" style={{ width: `${ml.convictionScore}%` }} />
                  </div>
                </div>
                <p className="text-[11.5px] text-slate-600 leading-relaxed">{ml.thesis}</p>
              </div>

              <div className="space-y-1.5 pt-2.5 border-t border-slate-200/70 text-[11px] leading-relaxed">
                <div>
                  <span className="font-medium text-slate-800">核心催化：</span>
                  <span className="text-slate-600">{ml.catalysts}</span>
                </div>
                <div>
                  <span className="font-medium text-[#0E7C5A]">确认指标：</span>
                  <span className="text-slate-600">{ml.confirmationMetric}</span>
                </div>
                <div>
                  <span className="font-medium text-[#C81E1E]">失效警惕：</span>
                  <span className="text-slate-600">{ml.riskTrigger}</span>
                </div>
                <div className="flex flex-wrap gap-1 pt-1">
                  {ml.linkedSectors.map((s) => (
                    <span key={s} className="px-1.5 py-0.5 text-[10px] rounded-xs bg-white border border-slate-200 text-slate-600">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="px-5 py-2.5 bg-slate-50/70 border-t border-slate-100 text-[11px] text-slate-500">
          主线结论按周锁定至少 7 天，避免因单日板块轮动误导中长期方向判断；仅供参考，不提供任何建议。
        </div>
      </section>
    </div>
  );
}
