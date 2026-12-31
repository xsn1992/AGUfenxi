import { useState } from 'react';
import type {
  EntityCapitalFlowItem,
  InstitutionalFuturesPayload,
  MarketCapitalFlowPayload,
} from '../types/market';

interface FuturesCapitalFlowPanelProps {
  futures?: InstitutionalFuturesPayload;
  capitalFlow?: MarketCapitalFlowPayload;
}

function fmtSignedYi(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return `${val >= 0 ? '+' : ''}${val.toFixed(digits)}亿`;
}

function fmtSignedInt(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return `${val >= 0 ? '+' : ''}${Math.round(val).toLocaleString()}`;
}

function flowColor(val: number | null | undefined): string {
  if (val === null || val === undefined || val === 0) return 'text-slate-600';
  return val > 0 ? 'text-[#C81E1E]' : 'text-[#0E7C5A]';
}

function EntityFlowTable({
  title,
  subtitle,
  items,
  sortMode,
  isStock,
}: {
  title: string;
  subtitle: string;
  items: EntityCapitalFlowItem[];
  sortMode: 'big_money' | 'retail';
  isStock?: boolean;
}) {
  return (
    <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
      <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70">
        <div className="text-xs font-semibold text-slate-900">{title}</div>
        <div className="text-[11px] text-slate-500 mt-0.5">{subtitle}</div>
      </div>
      {items.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-400">暂无符合条件的实时资金明细</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-[10.5px] text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2 pl-3 pr-2 text-left font-medium whitespace-nowrap">
                  {isStock ? '个股' : '板块'}
                </th>
                <th className="py-2 px-1.5 text-right font-medium whitespace-nowrap">涨跌</th>
                <th className="py-2 px-1.5 text-right font-medium whitespace-nowrap">
                  {sortMode === 'big_money' ? '主力净额' : '散户小单'}
                </th>
                <th className="py-2 px-1.5 text-right font-medium whitespace-nowrap">超大单</th>
                <th className="py-2 px-1.5 text-right font-medium whitespace-nowrap">大单</th>
                <th className="py-2 pl-1.5 pr-3 text-right font-medium whitespace-nowrap">
                  {sortMode === 'big_money' ? '散户小单' : '主力净额'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {items.map((it) => (
                <tr key={it.code} className="hover:bg-slate-50/80">
                  <td className="py-2.5 pl-3 pr-2 font-sans whitespace-nowrap">
                    <div className="font-medium text-slate-900">{it.name}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {it.code}
                      {isStock && it.orgParticipatePct !== null && it.orgParticipatePct !== undefined
                        ? ` · 机构参与${it.orgParticipatePct.toFixed(0)}%`
                        : ''}
                    </div>
                  </td>
                  <td className={`py-2.5 px-1.5 text-right whitespace-nowrap ${flowColor(it.pctChange)}`}>
                    {it.pctChange >= 0 ? '+' : ''}
                    {it.pctChange.toFixed(2)}%
                  </td>
                  <td
                    className={`py-2.5 px-1.5 text-right font-semibold whitespace-nowrap ${flowColor(
                      sortMode === 'big_money' ? it.mainNetYi : it.smallNetYi
                    )}`}
                  >
                    {fmtSignedYi(sortMode === 'big_money' ? it.mainNetYi : it.smallNetYi)}
                  </td>
                  <td className={`py-2.5 px-1.5 text-right whitespace-nowrap ${flowColor(it.superBigNetYi)}`}>
                    {fmtSignedYi(it.superBigNetYi)}
                  </td>
                  <td className={`py-2.5 px-1.5 text-right whitespace-nowrap ${flowColor(it.bigNetYi)}`}>
                    {fmtSignedYi(it.bigNetYi)}
                  </td>
                  <td
                    className={`py-2.5 pl-1.5 pr-3 text-right whitespace-nowrap ${flowColor(
                      sortMode === 'big_money' ? it.smallNetYi : it.mainNetYi
                    )}`}
                  >
                    {fmtSignedYi(sortMode === 'big_money' ? it.smallNetYi : it.mainNetYi)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function FuturesCapitalFlowPanel({ futures, capitalFlow }: FuturesCapitalFlowPanelProps) {
  const [selectedVariety, setSelectedVariety] = useState<'IF' | 'IH' | 'IC' | 'IM'>('IF');
  const isLhbOnly = capitalFlow?.marketTiers.label === '仅龙虎榜可得';
  const defaultFlowView: 'sectors' | 'stocks' =
    (capitalFlow?.bigMoneySectors?.length || 0) === 0 && (capitalFlow?.bigMoneyStocks?.length || 0) > 0
      ? 'stocks'
      : 'sectors';
  const [flowView, setFlowView] = useState<'sectors' | 'stocks'>(defaultFlowView);

  const activeVariety =
    futures?.varieties.find((v) => v.varietyCode === selectedVariety) || futures?.varieties[0];

  return (
    <div className="space-y-6">
      {/* 1. Institutional Stock-Index Futures Long/Short Positions */}
      {futures && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  机构今日股指期货多空持仓与变化（沪深300 IF / 上证50 IH / 中证500 IC / 中证1000 IM）
                </h3>
                <span
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-sm border ${
                    futures.dataSource === 'unavailable'
                      ? 'bg-slate-50 border-slate-200 text-slate-500'
                      : futures.totalNetChange >= 1500
                        ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
                        : futures.totalNetChange <= -1500
                          ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E7C5A]'
                          : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                  }`}
                >
                  {futures.biasLabel}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{futures.summary}</p>
            </div>
            <div className="text-[11px] text-slate-400 shrink-0">{futures.dataSourceNote}</div>
          </div>

          {futures.dataSource === 'fuyao_live' && futures.varieties.length > 0 ? (
            <div className="p-5 space-y-4">
              {/* 4 Variety Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {futures.varieties.map((v) => {
                  const selected = activeVariety?.varietyCode === v.varietyCode;
                  return (
                    <button
                      key={v.varietyCode}
                      type="button"
                      onClick={() => setSelectedVariety(v.varietyCode)}
                      className={`text-left p-3.5 rounded-md border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50/70 text-slate-900 border-slate-200 hover:bg-slate-100/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">
                          {v.varietyName}（{v.varietyCode}）
                        </span>
                        {v.mainChangePct !== null && (
                          <span
                            className={`font-mono text-[11px] ${
                              selected
                                ? v.mainChangePct >= 0
                                  ? 'text-red-300'
                                  : 'text-emerald-300'
                                : flowColor(v.mainChangePct)
                            }`}
                          >
                            {v.mainChangePct >= 0 ? '+' : ''}
                            {v.mainChangePct.toFixed(2)}%
                          </span>
                        )}
                      </div>
                      <div className="mt-2 font-mono tabular-nums space-y-1 text-[11px]">
                        <div className="flex justify-between">
                          <span className={selected ? 'text-slate-300' : 'text-slate-500'}>净持仓</span>
                          <span className="font-bold">{fmtSignedInt(v.netPosition)}手</span>
                        </div>
                        <div className="flex justify-between">
                          <span className={selected ? 'text-slate-300' : 'text-slate-500'}>较昨日</span>
                          <span
                            className={`font-semibold ${
                              selected
                                ? v.netChange >= 0
                                  ? 'text-red-300'
                                  : 'text-emerald-300'
                                : flowColor(v.netChange)
                            }`}
                          >
                            {fmtSignedInt(v.netChange)}手
                          </span>
                        </div>
                        <div className="flex justify-between pt-1 border-t border-current/10 text-[10.5px]">
                          <span className={selected ? 'text-slate-300' : 'text-slate-500'}>
                            多 {v.longPosition.toLocaleString()} ({fmtSignedInt(v.longChange)})
                          </span>
                          <span className={selected ? 'text-slate-300' : 'text-slate-500'}>
                            空 {v.shortPosition.toLocaleString()} ({fmtSignedInt(v.shortChange)})
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Top Member Seats for Selected Variety */}
              {activeVariety && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="border border-slate-200 rounded-md overflow-hidden">
                    <div className="px-4 py-2.5 bg-[#FEF2F2]/70 border-b border-slate-100 text-xs font-semibold text-[#991B1B]">
                      {activeVariety.varietyName}（{activeVariety.varietyCode}）多头持仓 TOP 5 机构席位
                    </div>
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-[10.5px] text-slate-500 border-b border-slate-100">
                        <tr>
                          <th className="py-2 pl-3 pr-2 text-left font-medium">机构名称</th>
                          <th className="py-2 px-2 text-right font-medium">多单</th>
                          <th className="py-2 px-2 text-right font-medium">日增减</th>
                          <th className="py-2 pl-2 pr-3 text-right font-medium">净持仓(变化)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {activeVariety.topLongMembers.map((m) => (
                          <tr key={m.companyName} className="hover:bg-slate-50">
                            <td className="py-2 pl-3 pr-2 font-sans font-medium text-slate-800 whitespace-nowrap">
                              {m.companyName}
                            </td>
                            <td className="py-2 px-2 text-right text-slate-900 whitespace-nowrap">
                              {m.longPosition.toLocaleString()}
                            </td>
                            <td className={`py-2 px-2 text-right whitespace-nowrap ${flowColor(m.longChange)}`}>
                              {fmtSignedInt(m.longChange)}
                            </td>
                            <td className={`py-2 pl-2 pr-3 text-right whitespace-nowrap ${flowColor(m.netChange)}`}>
                              {fmtSignedInt(m.netPosition)} ({fmtSignedInt(m.netChange)})
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="border border-slate-200 rounded-md overflow-hidden">
                    <div className="px-4 py-2.5 bg-[#F0FDF4]/80 border-b border-slate-100 text-xs font-semibold text-[#065F46]">
                      {activeVariety.varietyName}（{activeVariety.varietyCode}）空头持仓 TOP 5 机构席位
                    </div>
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-[10.5px] text-slate-500 border-b border-slate-100">
                        <tr>
                          <th className="py-2 pl-3 pr-2 text-left font-medium">机构名称</th>
                          <th className="py-2 px-2 text-right font-medium">空单</th>
                          <th className="py-2 px-2 text-right font-medium">日增减</th>
                          <th className="py-2 pl-2 pr-3 text-right font-medium">净持仓(变化)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {activeVariety.topShortMembers.map((m) => (
                          <tr key={m.companyName} className="hover:bg-slate-50">
                            <td className="py-2 pl-3 pr-2 font-sans font-medium text-slate-800 whitespace-nowrap">
                              {m.companyName}
                            </td>
                            <td className="py-2 px-2 text-right text-slate-900 whitespace-nowrap">
                              {m.shortPosition.toLocaleString()}
                            </td>
                            <td className={`py-2 px-2 text-right whitespace-nowrap ${flowColor(-m.shortChange)}`}>
                              {fmtSignedInt(m.shortChange)}
                            </td>
                            <td className={`py-2 pl-2 pr-3 text-right whitespace-nowrap ${flowColor(m.netChange)}`}>
                              {fmtSignedInt(m.netPosition)} ({fmtSignedInt(m.netChange)})
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-6 text-xs text-slate-500 text-center">
              {futures.dataSourceNote}
            </div>
          )}
        </section>
      )}

      {/* 2. 4-Tier Capital Flow Structure (主力 / 大户 / 机构 / 散户) */}
      {capitalFlow && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  今日主力 · 大户 · 机构 · 散户资金全景
                </h3>
                <span
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-sm border ${
                    capitalFlow.marketTiers.mainNetYi >= 20
                      ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
                      : capitalFlow.marketTiers.smallNetYi > 30 && capitalFlow.marketTiers.mainNetYi < -50
                        ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                        : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E7C5A]'
                  }`}
                >
                  {capitalFlow.marketTiers.label}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{capitalFlow.marketTiers.summary}</p>
            </div>
            <div className="text-[11px] text-slate-400 max-w-[300px] text-right">
              {capitalFlow.dataSourceNote}
            </div>
          </div>

          <div className="p-5 space-y-5">
            {/* 4-Tier Market KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div className="p-3 rounded-md bg-slate-50 border border-slate-100">
                <div className="text-[10.5px] text-slate-500">主力净额（超大+大）</div>
                <div className={`text-base font-mono font-bold tabular-nums mt-0.5 ${isLhbOnly ? 'text-slate-400' : flowColor(capitalFlow.marketTiers.mainNetYi)}`}>
                  {isLhbOnly ? '—' : fmtSignedYi(capitalFlow.marketTiers.mainNetYi)}
                </div>
                <div className="text-[10px] text-slate-400 font-mono">
                  {isLhbOnly
                    ? '两市汇总限流待刷'
                    : `沪${fmtSignedYi(capitalFlow.marketTiers.shMainNetYi, 0)} / 深${fmtSignedYi(capitalFlow.marketTiers.szMainNetYi, 0)}`}
                </div>
              </div>
              <div className="p-3 rounded-md bg-slate-50 border border-slate-100">
                <div className="text-[10.5px] text-slate-500">超大单（机构/超级主力）</div>
                <div className={`text-base font-mono font-bold tabular-nums mt-0.5 ${isLhbOnly ? 'text-slate-400' : flowColor(capitalFlow.marketTiers.superBigNetYi)}`}>
                  {isLhbOnly ? '—' : fmtSignedYi(capitalFlow.marketTiers.superBigNetYi)}
                </div>
                <div className="text-[10px] text-slate-400">单笔大额主动成交</div>
              </div>
              <div className="p-3 rounded-md bg-slate-50 border border-slate-100">
                <div className="text-[10.5px] text-slate-500">大单（大户资金）</div>
                <div className={`text-base font-mono font-bold tabular-nums mt-0.5 ${isLhbOnly ? 'text-slate-400' : flowColor(capitalFlow.marketTiers.bigNetYi)}`}>
                  {isLhbOnly ? '—' : fmtSignedYi(capitalFlow.marketTiers.bigNetYi)}
                </div>
                <div className="text-[10px] text-slate-400">中大型主力/大户</div>
              </div>
              <div className="p-3 rounded-md bg-slate-50 border border-slate-100">
                <div className="text-[10.5px] text-slate-500">中单（中户资金）</div>
                <div className={`text-base font-mono font-bold tabular-nums mt-0.5 ${isLhbOnly ? 'text-slate-400' : flowColor(capitalFlow.marketTiers.midNetYi)}`}>
                  {isLhbOnly ? '—' : fmtSignedYi(capitalFlow.marketTiers.midNetYi)}
                </div>
                <div className="text-[10px] text-slate-400">中等规模委托</div>
              </div>
              <div className="p-3 rounded-md bg-slate-50 border border-slate-100">
                <div className="text-[10.5px] text-slate-500">小单（散户资金）</div>
                <div className={`text-base font-mono font-bold tabular-nums mt-0.5 ${isLhbOnly ? 'text-slate-400' : flowColor(capitalFlow.marketTiers.smallNetYi)}`}>
                  {isLhbOnly ? '—' : fmtSignedYi(capitalFlow.marketTiers.smallNetYi)}
                </div>
                <div className="text-[10px] text-slate-400">散户情绪净流向</div>
              </div>
              <div className="p-3 rounded-md bg-slate-50 border border-slate-100">
                <div className="text-[10.5px] text-slate-500">龙虎榜机构席位</div>
                <div className={`text-base font-mono font-bold tabular-nums mt-0.5 ${flowColor(capitalFlow.marketTiers.orgLhbNetYi)}`}>
                  {fmtSignedYi(capitalFlow.marketTiers.orgLhbNetYi)}
                </div>
                <div className="text-[10px] text-slate-400 font-mono">
                  游资 {fmtSignedYi(capitalFlow.marketTiers.hotMoneyLhbNetYi)}
                </div>
              </div>
            </div>

            {capitalFlow.dataSource === 'eastmoney_live' && (
              <>
                <div className="flex items-center justify-between gap-3">
                  <div className="inline-flex p-1 bg-slate-100 rounded-md gap-1">
                    <button
                      type="button"
                      onClick={() => setFlowView('sectors')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                        flowView === 'sectors'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      行业板块资金榜
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlowView('stocks')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                        flowView === 'stocks'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      个股大额 vs 散户榜
                    </button>
                  </div>
                  {!isLhbOnly && (
                    <div className="text-[11px] font-mono text-slate-500 hidden sm:block">
                      创业板主力 {fmtSignedYi(capitalFlow.marketTiers.cybMainNetYi)} · 科创50主力{' '}
                      {fmtSignedYi(capitalFlow.marketTiers.kc50MainNetYi)}
                    </div>
                  )}
                </div>

                {flowView === 'sectors' ? (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    <EntityFlowTable
                      title="大额资金流入多 · 行业板块 TOP 8"
                      subtitle="按主力净流入（超大单+大单）排序，识别机构/大户主攻方向"
                      items={capitalFlow.bigMoneySectors}
                      sortMode="big_money"
                    />
                    <EntityFlowTable
                      title="散户小资金流入多 · 行业板块 TOP 8"
                      subtitle="按小单净流入排序，留意散户逆势接盘而主力流出的分歧风险"
                      items={capitalFlow.retailInflowSectors}
                      sortMode="retail"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    <EntityFlowTable
                      title="大额资金流入多 · 个股 TOP 8"
                      subtitle="全市场主力净流入居前标的，结合机构参与度验证真实承接"
                      items={capitalFlow.bigMoneyStocks}
                      sortMode="big_money"
                      isStock
                    />
                    <EntityFlowTable
                      title="散户小资金流入多 · 个股 TOP 8"
                      subtitle="主力大额流出背景下散户小单净买入居前标的，谨防筹码派发"
                      items={capitalFlow.retailInflowStocks}
                      sortMode="retail"
                      isStock
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
