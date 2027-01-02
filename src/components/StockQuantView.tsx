import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy, RefreshCw, Search } from 'lucide-react';
import type { EtfEquityPoint, StockProfileKey, StockQuantPayload } from '../types/market';
import { buildFullMarketDingTalkMarkdown } from '../lib/fullMarketQuantEngine';

interface StockQuantViewProps {
  data?: StockQuantPayload | null;
  loading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
}

const PROFILE_ORDER: StockProfileKey[] = ['defensive', 'balanced', 'growth'];

function StockEquityChart({ curve, label }: { curve: EtfEquityPoint[]; label: string }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chart = useMemo(() => {
    if (curve.length < 2) return null;
    const width = 920;
    const height = 286;
    const padL = 52;
    const padR = 64;
    const padT = 18;
    const navBottom = 184;
    const ddTop = 212;
    const ddBottom = 256;

    const vals = curve.flatMap((p) => [p.strategyNav, p.benchmarkNav]);
    const minNav = Math.min(...vals) * 0.96;
    const maxNav = Math.max(...vals) * 1.03;
    const navSpan = Math.max(0.05, maxNav - minNav);
    const minDd = Math.min(-5, ...curve.map((p) => p.drawdownPct)) * 1.15;

    const xOf = (i: number) =>
      padL + (i / Math.max(1, curve.length - 1)) * (width - padL - padR);
    const yNav = (v: number) => navBottom - ((v - minNav) / navSpan) * (navBottom - padT);
    const yDd = (d: number) =>
      ddTop + (Math.max(minDd, Math.min(0, d)) / minDd) * (ddBottom - ddTop);

    const stratPath = curve
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yNav(p.strategyNav).toFixed(1)}`)
      .join(' ');
    const benchPath = curve
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yNav(p.benchmarkNav).toFixed(1)}`)
      .join(' ');
    const ddArea =
      `M${xOf(0).toFixed(1)},${ddTop} ` +
      curve.map((p, i) => `L${xOf(i).toFixed(1)},${yDd(p.drawdownPct).toFixed(1)}`).join(' ') +
      ` L${xOf(curve.length - 1).toFixed(1)},${ddTop} Z`;

    const navTicks = Array.from({ length: 5 }, (_, k) => minNav + (navSpan * k) / 4);
    const step = Math.max(1, Math.floor(curve.length / 5));
    const xTicks: Array<{ idx: number; label: string }> = [];
    for (let i = 0; i < curve.length; i += step) {
      xTicks.push({ idx: i, label: curve[i].date.slice(0, 7) });
    }
    if (xTicks[xTicks.length - 1]?.idx !== curve.length - 1) {
      xTicks.push({ idx: curve.length - 1, label: curve[curve.length - 1].date.slice(0, 7) });
    }

    return { width, height, padL, padR, padT, navBottom, ddTop, ddBottom, minDd, xOf, yNav, yDd, stratPath, benchPath, ddArea, navTicks, xTicks };
  }, [curve]);

  if (!chart) {
    return <div className="h-56 flex items-center justify-center text-xs text-slate-400">净值曲线数据不足</div>;
  }

  const activeIdx = hoverIdx !== null && curve[hoverIdx] ? hoverIdx : curve.length - 1;
  const active = curve[activeIdx];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
            <span className="w-3 h-0.5 bg-[#C81E1E] inline-block" aria-hidden="true" />
            {label}
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <span className="w-3 h-0 border-t border-dashed border-slate-500 inline-block" aria-hidden="true" />
            沪深300ETF 基准
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <span className="w-2.5 h-2 bg-[#0E7C5A]/20 inline-block rounded-[1px]" aria-hidden="true" />
            动态回撤
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 tabular-nums text-slate-600">
          <span>{active.date}</span>
          <span className="text-slate-900 font-medium">策略 {active.strategyNav.toFixed(2)}</span>
          <span>基准 {active.benchmarkNav.toFixed(2)}</span>
          <span className="text-[#0E7C5A]">回撤 {active.drawdownPct.toFixed(2)}%</span>
          <span className="text-slate-500">股票 {(active.riskWeightPct ?? 0).toFixed(0)}% / 债 {(active.bondWeightPct ?? 0).toFixed(0)}%</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        className="w-full h-auto select-none"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * chart.width;
          const ratio = (x - chart.padL) / (chart.width - chart.padL - chart.padR);
          const idx = Math.max(0, Math.min(curve.length - 1, Math.round(ratio * (curve.length - 1))));
          setHoverIdx(idx);
        }}
      >
        {chart.navTicks.map((tick, idx) => (
          <g key={idx}>
            <line
              x1={chart.padL}
              y1={chart.yNav(tick)}
              x2={chart.width - chart.padR}
              y2={chart.yNav(tick)}
              stroke="#E2E8F0"
              strokeWidth="1"
            />
            <text
              x={chart.padL - 8}
              y={chart.yNav(tick) + 4}
              textAnchor="end"
              fontSize="10"
              fill="#64748B"
            >
              {tick.toFixed(1)}
            </text>
          </g>
        ))}

        <path d={chart.benchPath} fill="none" stroke="#64748B" strokeWidth="1.35" strokeDasharray="4 3" />
        <path d={chart.stratPath} fill="none" stroke="#C81E1E" strokeWidth="2" />

        <line x1={chart.padL} y1={chart.ddTop} x2={chart.width - chart.padR} y2={chart.ddTop} stroke="#CBD5E1" strokeWidth="1" />
        <path d={chart.ddArea} fill="rgba(14,124,90,0.18)" stroke="#0E7C5A" strokeWidth="1" />
        <text x={chart.width - chart.padR + 6} y={chart.ddTop + 6} fontSize="10" fill="#64748B">0%</text>
        <text x={chart.width - chart.padR + 6} y={chart.ddBottom} fontSize="10" fill="#0E7C5A">
          {chart.minDd.toFixed(0)}%
        </text>

        <line
          x1={chart.xOf(activeIdx)}
          y1={chart.padT}
          x2={chart.xOf(activeIdx)}
          y2={chart.ddBottom}
          stroke="#94A3B8"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <circle cx={chart.xOf(activeIdx)} cy={chart.yNav(active.strategyNav)} r="3.5" fill="#C81E1E" />

        {chart.xTicks.map((tk) => (
          <text
            key={tk.idx}
            x={chart.xOf(tk.idx)}
            y={chart.height - 6}
            textAnchor="middle"
            fontSize="10"
            fill="#64748B"
          >
            {tk.label}
          </text>
        ))}
      </svg>
    </div>
  );
}

function pctColor(val: number): string {
  if (val > 0) return 'text-[#C81E1E]';
  if (val < 0) return 'text-[#0E7C5A]';
  return 'text-slate-600';
}

function fmtSigned(val: number, suffix = '%'): string {
  const s = val > 0 ? '+' : '';
  return `${s}${val.toFixed(2)}${suffix}`;
}

export function StockQuantView({ data, loading, error, onRefresh }: StockQuantViewProps) {
  const [profileKey, setProfileKey] = useState<StockProfileKey>('balanced');
  const [query, setQuery] = useState('');
  const [sectorFilter, setSectorFilter] = useState('全部');
  const [copied, setCopied] = useState(false);

  const profile = data?.profiles[profileKey] || data?.profiles.balanced;

  const sectors = useMemo(() => {
    if (!profile) return ['全部'];
    const set = new Set(profile.universeTable.map((r) => r.sector));
    return ['全部', ...Array.from(set)];
  }, [profile]);

  const filteredTable = useMemo(() => {
    if (!profile) return [];
    const q = query.trim().toLowerCase();
    return profile.universeTable.filter((row) => {
      if (sectorFilter !== '全部' && row.sector !== sectorFilter) return false;
      if (!q) return true;
      return (
        row.code.toLowerCase().includes(q) ||
        row.name.toLowerCase().includes(q) ||
        row.sector.toLowerCase().includes(q)
      );
    });
  }, [profile, query, sectorFilter]);

  const handleCopyMarkdown = () => {
    if (!data) return;
    navigator.clipboard?.writeText(buildFullMarketDingTalkMarkdown(data, profileKey)).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-32 bg-white border border-slate-200 rounded-lg animate-pulse" />
        <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />
        <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
        <p className="text-xs text-slate-500 text-center">
          首次加载需读取全市场分层样本 12 年前复权日线并计算多因子 Rank IC（后续命中内存缓存毫秒级返回）…
        </p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 text-center space-y-3">
        <p className="text-sm text-[#991B1B]">{error}</p>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            重试加载
          </button>
        )}
      </div>
    );
  }

  if (!data || !profile) return null;
  const m = profile.metrics;

  return (
    <div className="space-y-6">
      {/* Header & Honest Limits Banner */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                {data.engineMode === 'full_market_multifactor'
                  ? `全市场 A 股多因子量化系统（${data.liveUniverseCount || data.stockUniverseCount}只实时 / ${data.stockUniverseCount}只12年无偏抽样 + ${data.bondUniverseCount}只国债防御）`
                  : `A股核心池股票量化轮动（${data.stockUniverseCount}只核心股 + ${data.bondUniverseCount}只国债防御）`}
              </h2>
              <span className="text-[11px] text-slate-500 border border-slate-200 px-1.5 py-0.5 rounded">
                {profile.regimeStatus}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {data.commonStartDate} → {data.commonEndDate}（{data.commonDays} 个交易日 / {m.years} 年）· {data.dataSourceNote}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#0E7C5A]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? '已复制' : '复制钉钉摘要'}</span>
            </button>
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>刷新股票数据</span>
              </button>
            )}
          </div>
        </div>

        {/* 3-tier selector */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {PROFILE_ORDER.map((k) => {
            const p = data.profiles[k];
            const active = k === profileKey;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setProfileKey(k)}
                className={`text-left p-3.5 rounded-md border transition-colors cursor-pointer ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{p.label}</span>
                  <span className={`text-xs font-semibold tabular-nums ${active ? 'text-amber-300' : pctColor(p.metrics.cagrPct)}`}>
                    年化 {fmtSigned(p.metrics.cagrPct)}
                  </span>
                </div>
                <p className={`text-[11px] mt-1 ${active ? 'text-slate-300' : 'text-slate-500'}`}>{p.tagline}</p>
                <div className={`mt-2 flex items-center gap-3 text-[11px] tabular-nums ${active ? 'text-slate-200' : 'text-slate-600'}`}>
                  <span>回撤 {p.metrics.maxDrawdownPct.toFixed(2)}%</span>
                  <span>夏普 {p.metrics.sharpeRatio.toFixed(2)}</span>
                  <span>{p.metrics.focusYear}年 {fmtSigned(p.metrics.focusYearPct)}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Honest Research Frontier & Survivorship Notice */}
        <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] rounded-md px-3.5 py-2.5 text-xs flex items-start gap-2 leading-relaxed">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{data.researchLimitsNote}</span>
        </div>

        {/* Full-market cap / board / ablation strip */}
        {data.fullMarketMeta && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-1 text-xs tabular-nums">
            <div className="bg-slate-50 border border-slate-200/80 rounded-md p-2.5">
              <div className="text-[11px] text-slate-500">全市场市值分层({data.fullMarketMeta.liveTotalCount}只)</div>
              <div className="text-slate-800 font-medium mt-1 leading-snug">
                &gt;1000亿 {data.fullMarketMeta.capOver1000Yi} · 300-1000亿 {data.fullMarketMeta.cap300To1000Yi} · &lt;50亿 {data.fullMarketMeta.capUnder50Yi}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-md p-2.5">
              <div className="text-[11px] text-slate-500">样本板块覆盖({data.fullMarketMeta.sampledBacktestCount}只)</div>
              <div className="text-slate-800 font-medium mt-1 leading-snug">
                {Object.entries(data.fullMarketMeta.boardCounts).map(([b, c]) => `${b}${c}`).join(' · ')}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-md p-2.5">
              <div className="text-[11px] text-slate-500">全市场真实背景(抽样基准)</div>
              <div className="text-slate-800 font-medium mt-1 leading-snug">
                2025均值 {data.fullMarketMeta.universeAvgRet2025Pct >= 0 ? '+' : ''}{data.fullMarketMeta.universeAvgRet2025Pct}% · 2026中位 {data.fullMarketMeta.universeMedianRet2026Pct}%
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-md p-2.5">
              <div className="text-[11px] text-slate-500">严谨消融与黄金对照</div>
              <div className="text-slate-800 font-medium mt-1 leading-snug">
                去小盘 {data.fullMarketMeta.noSmallCapAblationCagrPct}% · 无护盾 {data.fullMarketMeta.pureUnhedgedCagrPct}%/{data.fullMarketMeta.pureUnhedgedDdPct.toFixed(0)}% · 含黄金 {data.fullMarketMeta.goldHedgeDefCagrPct}%/{data.fullMarketMeta.goldHedgeDefDdPct.toFixed(1)}%
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Core KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {[
          { label: '全周期年化(CAGR)', val: fmtSigned(m.cagrPct), sub: `高成本0.4%RT: ${fmtSigned(m.highCostCagrPct)}`, color: pctColor(m.cagrPct) },
          { label: '最大回撤(MaxDD)', val: `${m.maxDrawdownPct.toFixed(2)}%`, sub: `基准回撤 ${m.benchmarkMaxDrawdownPct.toFixed(2)}%`, color: 'text-[#0E7C5A]' },
          { label: '夏普 / 卡玛', val: `${m.sharpeRatio.toFixed(2)} / ${m.calmarRatio.toFixed(2)}`, sub: `5相位均值 ${m.phaseAvgCagrPct.toFixed(1)}% / ${m.phaseAvgMaxDdPct.toFixed(1)}%`, color: 'text-slate-900' },
          { label: `${m.focusYear}年收益`, val: fmtSigned(m.focusYearPct), sub: `H1 ${m.focusYearH1Pct >= 0 ? '+' : ''}${m.focusYearH1Pct.toFixed(1)}% / H2 ${m.focusYearH2Pct >= 0 ? '+' : ''}${m.focusYearH2Pct.toFixed(1)}%`, color: pctColor(m.focusYearPct) },
          { label: '国债护盾 vs 纯现金', val: fmtSigned(m.cagrPct - m.cashOnlyCagrPct), sub: `纯现金 ${m.cashOnlyCagrPct.toFixed(2)}% / DD ${m.cashOnlyMaxDdPct.toFixed(1)}%`, color: pctColor(m.cagrPct - m.cashOnlyCagrPct) },
          { label: '胜率 / 盈亏比', val: `${m.winRatePct.toFixed(1)}% / ${m.profitFactor.toFixed(2)}`, sub: `正收益年 ${m.positiveYearsCount}/${m.yearlyReturns.length} · 均持 ${m.avgHoldingDays}日`, color: 'text-slate-900' },
        ].map((item) => (
          <div key={item.label} className="bg-white border border-slate-200 rounded-lg p-3.5">
            <div className="text-[11px] text-slate-500">{item.label}</div>
            <div className={`text-lg font-semibold tabular-nums mt-1 ${item.color}`}>{item.val}</div>
            <div className="text-[11px] text-slate-400 mt-1 tabular-nums">{item.sub}</div>
          </div>
        ))}
      </section>

      {/* Equity Curve + A-share Real Friction Audit */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">01 · 全周期净值与回撤曲线（T+1 开盘价撮合）</h3>
            <p className="text-xs text-slate-500 mt-0.5">{profile.paramsSummary}</p>
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            前半程(IS) {m.isFirstHalfCagrPct.toFixed(1)}% / {m.isFirstHalfDdPct.toFixed(1)}% · 后半程(OOS) {m.oosSecondHalfCagrPct.toFixed(1)}% / {m.oosSecondHalfDdPct.toFixed(1)}%
          </div>
        </div>

        <StockEquityChart curve={profile.equityCurve} label={profile.label} />

        {/* Real A-share Constraint Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 border-t border-slate-100 pt-3 text-xs tabular-nums">
          <div>
            <span className="text-slate-500 block text-[11px]">涨停不可买拦截</span>
            <span className="font-semibold text-slate-900">{m.blockedLimitUpCount} 次</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[11px]">跌停不可卖拦截</span>
            <span className="font-semibold text-slate-900">{m.blockedLimitDownCount} 次</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[11px]">T+1 锁仓拦截</span>
            <span className="font-semibold text-slate-900">{m.blockedT1Count} 次</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[11px]">停牌顺延次数</span>
            <span className="font-semibold text-slate-900">{m.blockedSuspendedCount} 次</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[11px]">年均换手 / 累计税费</span>
            <span className="font-semibold text-slate-900">{m.avgAnnualTurnover.toFixed(1)}x / {m.totalCostPct.toFixed(2)}%</span>
          </div>
        </div>
        <p className="text-[11px] text-slate-500 leading-relaxed">{profile.costNote}</p>
      </section>

      {/* Yearly & 2026 Monthly Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">02 · 年度收益对照（2015–{m.focusYear}）</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-left font-medium">年份</th>
                  <th className="py-2 text-right font-medium">策略</th>
                  <th className="py-2 text-right font-medium">沪深300</th>
                  <th className="py-2 text-right font-medium">超额</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {m.yearlyReturns.map((y) => (
                  <tr key={y.year}>
                    <td className="py-1.5 font-medium text-slate-800">{y.year}</td>
                    <td className={`py-1.5 text-right font-semibold ${pctColor(y.strategyPct)}`}>{y.strategyPct >= 0 ? '+' : ''}{y.strategyPct.toFixed(1)}%</td>
                    <td className={`py-1.5 text-right ${pctColor(y.benchmarkPct)}`}>{y.benchmarkPct >= 0 ? '+' : ''}{y.benchmarkPct.toFixed(1)}%</td>
                    <td className={`py-1.5 text-right ${pctColor(y.excessPct)}`}>{y.excessPct >= 0 ? '+' : ''}{y.excessPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">03 · {m.focusYear} 年逐月拆解</h3>
            <span className="text-[11px] text-slate-500 tabular-nums">
              H1 {m.focusYearH1Pct >= 0 ? '+' : ''}{m.focusYearH1Pct.toFixed(2)}% · H2 {m.focusYearH2Pct >= 0 ? '+' : ''}{m.focusYearH2Pct.toFixed(2)}%
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-left font-medium">月份</th>
                  <th className="py-2 text-right font-medium">策略</th>
                  <th className="py-2 text-right font-medium">基准</th>
                  <th className="py-2 text-right font-medium">主要持仓</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {m.monthlyFocusYear.map((mo) => (
                  <tr key={mo.month}>
                    <td className="py-1.5 font-medium text-slate-800">{mo.label}</td>
                    <td className={`py-1.5 text-right font-semibold ${pctColor(mo.strategyPct)}`}>{mo.strategyPct >= 0 ? '+' : ''}{mo.strategyPct.toFixed(2)}%</td>
                    <td className={`py-1.5 text-right ${pctColor(mo.benchmarkPct)}`}>{mo.benchmarkPct >= 0 ? '+' : ''}{mo.benchmarkPct.toFixed(2)}%</td>
                    <td className="py-1.5 text-right text-slate-600">{mo.topHolding}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Full-Market Factor Rank IC Validation Table */}
      {data.factorIcTable && data.factorIcTable.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">03B · 全市场单因子 Rank IC 实证检验（2015–{m.focusYear}，10日开盘→开盘）</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                实证揭示：全市场 A 股短期趋势动量 Rank IC 为负，而特质低波动、反彩票效应、日内/残差反转、价量背离与中小盘流动溢价在 IS 与 OOS 双阶段均显著为正。
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-left font-medium">因子名称</th>
                  <th className="py-2 text-left font-medium">类别</th>
                  <th className="py-2 text-right font-medium">全周期 IC</th>
                  <th className="py-2 text-right font-medium">ICIR</th>
                  <th className="py-2 text-right font-medium">IS(15-20)</th>
                  <th className="py-2 text-right font-medium">OOS(21-26)</th>
                  <th className="py-2 text-right font-medium">小盘40%桶IC</th>
                  <th className="py-2 text-right font-medium">多空年化差</th>
                  <th className="py-2 text-right font-medium">均衡/进取权重</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.factorIcTable.map((f) => (
                  <tr key={f.key}>
                    <td className="py-1.5 font-medium text-slate-900">{f.label}</td>
                    <td className="py-1.5 text-slate-500">{f.category}</td>
                    <td className={`py-1.5 text-right font-semibold ${pctColor(f.rankIcPct)}`}>{f.rankIcPct >= 0 ? '+' : ''}{f.rankIcPct.toFixed(2)}%</td>
                    <td className="py-1.5 text-right text-slate-800">{f.icir.toFixed(2)}</td>
                    <td className="py-1.5 text-right text-slate-600">{f.isIcPct.toFixed(2)}%</td>
                    <td className="py-1.5 text-right text-slate-600">{f.oosIcPct.toFixed(2)}%</td>
                    <td className="py-1.5 text-right text-slate-700">{f.small40IcPct.toFixed(2)}%</td>
                    <td className={`py-1.5 text-right font-medium ${pctColor(f.longShortAnnPct)}`}>{f.longShortAnnPct >= 0 ? '+' : ''}{f.longShortAnnPct.toFixed(1)}%</td>
                    <td className="py-1.5 text-right text-slate-500">
                      {f.weightBalancedPct > 0 || f.weightGrowthPct > 0 ? `${f.weightBalancedPct}% / ${f.weightGrowthPct}%` : '第一阶段漏斗/对照'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Active Target Holdings & Next Rebalance Instructions */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">04 · 当前目标持仓与调仓清单</h3>
            <p className="text-xs text-slate-500 mt-0.5">{profile.nextRebalanceHint} · 最近调仓信号日 {profile.rebalanceDate}</p>
          </div>
          <div className="text-xs tabular-nums text-slate-700 font-medium">
            股票 {profile.equityExposurePct.toFixed(1)}% / 国债 {profile.bondExposurePct.toFixed(1)}%
          </div>
        </div>

        {/* Simple allocation bar */}
        <div className="h-2.5 w-full bg-slate-100 rounded overflow-hidden flex" aria-label="股票与国债防御仓位比例">
          <div className="bg-[#C81E1E]" style={{ width: `${Math.min(100, profile.equityExposurePct)}%` }} />
          <div className="bg-slate-600" style={{ width: `${Math.min(100, profile.bondExposurePct)}%` }} />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 text-left font-medium">标的</th>
                <th className="py-2 text-left font-medium">板块</th>
                <th className="py-2 text-center font-medium">动作</th>
                <th className="py-2 text-right font-medium">当前→目标</th>
                <th className="py-2 text-right font-medium">低波分位 / 残差反转</th>
                <th className="py-2 text-right font-medium">20日均额 / 波动</th>
                <th className="py-2 text-left font-medium pl-3">依据</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profile.activeActions.map((row) => (
                <tr key={row.code}>
                  <td className="py-2 font-medium text-slate-900">
                    {row.name} <span className="text-[11px] text-slate-400">{row.code}</span>
                  </td>
                  <td className="py-2 text-slate-600">{row.board || row.sector}</td>
                  <td className="py-2 text-center font-semibold text-slate-800">{row.action}</td>
                  <td className="py-2 text-right">
                    {row.currentWeightPct.toFixed(1)}% → <span className="font-semibold text-slate-900">{row.targetWeightPct.toFixed(1)}%</span>
                  </td>
                  <td className="py-2 text-right text-slate-700">
                    {row.factorRanks
                      ? `${row.factorRanks.ivol20.toFixed(0)}% / ${row.factorRanks.residRev20.toFixed(0)}%`
                      : `${row.olsMomentumPct.toFixed(1)}% / ${row.rSquared.toFixed(2)}`}
                  </td>
                  <td className="py-2 text-right text-slate-600">
                    {row.amt20Yi !== undefined ? `${row.amt20Yi.toFixed(2)}亿 / ` : ''}{row.annVolPct.toFixed(1)}%
                  </td>
                  <td className="py-2 pl-3 text-slate-500 text-[11px]">{row.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Full 56-Stock Monitor Table */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {data.engineMode === 'full_market_multifactor'
              ? `05 · 流动桶优选与大盘对照监控（展示持仓+前120候选+40大市值，来自${data.stockUniverseCount}只回测池）`
              : `05 · 全池因子监控（${data.stockUniverseCount}只核心股 + ${data.bondUniverseCount}只国债）`}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索代码 / 简称 / 板块"
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-slate-500 w-44"
              />
            </div>
            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-700"
            >
              {sectors.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-xs tabular-nums">
            <thead className="sticky top-0 bg-white border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 text-left font-medium">标的</th>
                <th className="py-2 text-left font-medium">板块</th>
                <th className="py-2 text-right font-medium">市值(亿)</th>
                <th className="py-2 text-right font-medium">20日额(亿)</th>
                <th className="py-2 text-right font-medium">收盘</th>
                <th className="py-2 text-right font-medium">当日</th>
                <th className="py-2 text-right font-medium">20日</th>
                <th className="py-2 text-right font-medium">评分</th>
                <th className="py-2 text-right font-medium">PE/PB(实时参考)</th>
                <th className="py-2 text-center font-medium">状态</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTable.map((r) => (
                <tr key={r.code} className={r.targetWeightPct > 0.1 ? 'bg-red-50/40' : undefined}>
                  <td className="py-1.5 font-medium text-slate-900">
                    {r.name} <span className="text-[11px] text-slate-400">{r.code}</span>
                  </td>
                  <td className="py-1.5 text-slate-600">{r.board || r.sector}</td>
                  <td className="py-1.5 text-right text-slate-600">{r.mktcapYi ? r.mktcapYi.toFixed(0) : '--'}</td>
                  <td className="py-1.5 text-right text-slate-600">{r.amt20Yi !== undefined ? r.amt20Yi.toFixed(2) : '--'}</td>
                  <td className="py-1.5 text-right">{r.close.toFixed(2)}</td>
                  <td className={`py-1.5 text-right ${pctColor(r.pctChange1d)}`}>{r.pctChange1d >= 0 ? '+' : ''}{r.pctChange1d.toFixed(2)}%</td>
                  <td className={`py-1.5 text-right ${pctColor(r.ret20dPct)}`}>{r.ret20dPct >= 0 ? '+' : ''}{r.ret20dPct.toFixed(1)}%</td>
                  <td className="py-1.5 text-right font-semibold text-slate-900">{r.compositeScore.toFixed(1)}</td>
                  <td className="py-1.5 text-right text-slate-500">
                    {r.pe ? r.pe.toFixed(1) : '--'} / {r.pb ? r.pb.toFixed(2) : '--'}
                  </td>
                  <td className="py-1.5 text-center text-slate-700">{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Trades Log */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">06 · 近期已完成股票交易记录（最多 30 笔）</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 text-left font-medium">标的</th>
                <th className="py-2 text-left font-medium">板块</th>
                <th className="py-2 text-left font-medium">买入→卖出</th>
                <th className="py-2 text-right font-medium">持有天数</th>
                <th className="py-2 text-right font-medium">区间收益</th>
                <th className="py-2 text-left font-medium pl-3">出场原因</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profile.recentTrades.map((tr, i) => (
                <tr key={`${tr.code}-${tr.exitDate}-${i}`}>
                  <td className="py-1.5 font-medium text-slate-900">{tr.name} <span className="text-[11px] text-slate-400">{tr.code}</span></td>
                  <td className="py-1.5 text-slate-600">{tr.sector}</td>
                  <td className="py-1.5 text-slate-600">{tr.entryDate} → {tr.exitDate}</td>
                  <td className="py-1.5 text-right">{tr.holdingDays}日</td>
                  <td className={`py-1.5 text-right font-semibold ${pctColor(tr.returnPct)}`}>{tr.returnPct >= 0 ? '+' : ''}{tr.returnPct.toFixed(2)}%</td>
                  <td className="py-1.5 pl-3 text-slate-500">{tr.exitReason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-slate-400">{data.complianceNotice}</p>
      </section>
    </div>
  );
}
