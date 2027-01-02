import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy, RefreshCw } from 'lucide-react';
import type { EtfEquityPoint, EtfProfileKey, EtfQuantPayload } from '../types/market';
import { buildEtfQuantDingTalkMarkdown } from '../lib/etfQuantEngine';

interface EtfQuantViewProps {
  data?: EtfQuantPayload | null;
  loading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
}

const PROFILE_ORDER: EtfProfileKey[] = ['allweather', 'balanced', 'growth'];

function EquityCurveChart({
  curve,
  label,
}: {
  curve: EtfEquityPoint[];
  label: string;
}) {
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

    const gridLevels = 4;
    const navTicks = Array.from({ length: gridLevels + 1 }, (_, k) => minNav + (navSpan * k) / gridLevels);

    const xTicks: Array<{ idx: number; label: string }> = [];
    const step = Math.max(1, Math.floor(curve.length / 5));
    for (let i = 0; i < curve.length; i += step) {
      xTicks.push({ idx: i, label: curve[i].date.slice(0, 7) });
    }
    if (xTicks[xTicks.length - 1]?.idx !== curve.length - 1) {
      xTicks.push({ idx: curve.length - 1, label: curve[curve.length - 1].date.slice(0, 7) });
    }

    return {
      width,
      height,
      padL,
      padR,
      padT,
      navBottom,
      ddTop,
      ddBottom,
      minDd,
      xOf,
      yNav,
      yDd,
      stratPath,
      benchPath,
      ddArea,
      navTicks,
      xTicks,
    };
  }, [curve]);

  if (!chart) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-slate-400">
        净值曲线数据不足
      </div>
    );
  }

  const last = curve[curve.length - 1];
  const active = hoverIdx !== null && curve[hoverIdx] ? curve[hoverIdx] : last;
  const activeIdx = hoverIdx !== null && curve[hoverIdx] ? hoverIdx : curve.length - 1;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
            <span className="w-3 h-0.5 bg-[#C81E1E] inline-block" aria-hidden="true" />
            {label}
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <span
              className="w-3 h-0 border-t border-dashed border-slate-500 inline-block"
              aria-hidden="true"
            />
            沪深300ETF 基准
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <span className="w-2.5 h-2 bg-[#0E7C5A]/20 inline-block rounded-[1px]" aria-hidden="true" />
            动态回撤
          </span>
        </div>
        <div className="font-mono tabular-nums text-slate-600 flex flex-wrap items-center gap-3">
          <span>{active.date}</span>
          <span className="text-[#C81E1E] font-medium">策略 {active.strategyNav.toFixed(3)}</span>
          <span className="text-slate-500">基准 {active.benchmarkNav.toFixed(3)}</span>
          <span className="text-[#0E7C5A]">回撤 {active.drawdownPct.toFixed(2)}%</span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${chart.width} ${chart.height}`}
          className="w-full min-w-[600px] h-auto select-none"
          role="img"
          aria-label={`${label}历史净值与回撤曲线`}
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * chart.width;
            const usable = chart.width - chart.padL - chart.padR;
            const ratio = Math.max(0, Math.min(1, (relX - chart.padL) / usable));
            setHoverIdx(Math.round(ratio * (curve.length - 1)));
          }}
        >
          {/* Horizontal NAV grid */}
          {chart.navTicks.map((t) => (
            <g key={t}>
              <line
                x1={chart.padL}
                x2={chart.width - chart.padR}
                y1={chart.yNav(t)}
                y2={chart.yNav(t)}
                stroke="#E2E8F0"
                strokeWidth="1"
              />
              <text
                x={chart.padL - 8}
                y={chart.yNav(t) + 3.5}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {t.toFixed(2)}
              </text>
            </g>
          ))}

          {/* Reference 1.00 baseline */}
          <line
            x1={chart.padL}
            x2={chart.width - chart.padR}
            y1={chart.yNav(1)}
            y2={chart.yNav(1)}
            stroke="#CBD5E1"
            strokeDasharray="2 3"
            strokeWidth="1"
          />

          {/* Drawdown zero line and bottom border */}
          <line
            x1={chart.padL}
            x2={chart.width - chart.padR}
            y1={chart.ddTop}
            y2={chart.ddTop}
            stroke="#CBD5E1"
            strokeWidth="1"
          />
          <text
            x={chart.padL - 8}
            y={chart.ddTop + 4}
            textAnchor="end"
            className="fill-slate-400 text-[9.5px] font-mono tabular-nums"
          >
            0%
          </text>
          <text
            x={chart.padL - 8}
            y={chart.ddBottom}
            textAnchor="end"
            className="fill-slate-400 text-[9.5px] font-mono tabular-nums"
          >
            {chart.minDd.toFixed(0)}%
          </text>

          {/* Drawdown shaded area */}
          <path d={chart.ddArea} fill="#0E7C5A" fillOpacity="0.16" />

          {/* Benchmark line */}
          <path
            d={chart.benchPath}
            fill="none"
            stroke="#64748B"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />

          {/* Strategy line */}
          <path d={chart.stratPath} fill="none" stroke="#C81E1E" strokeWidth="2.1" />

          {/* End labels */}
          <text
            x={chart.width - chart.padR + 6}
            y={chart.yNav(last.strategyNav) + 3.5}
            className="fill-[#C81E1E] text-[10px] font-mono font-semibold tabular-nums"
          >
            {last.strategyNav.toFixed(2)}
          </text>
          <text
            x={chart.width - chart.padR + 6}
            y={chart.yNav(last.benchmarkNav) + 3.5}
            className="fill-slate-500 text-[10px] font-mono tabular-nums"
          >
            {last.benchmarkNav.toFixed(2)}
          </text>

          {/* Hover crosshair */}
          <line
            x1={chart.xOf(activeIdx)}
            x2={chart.xOf(activeIdx)}
            y1={chart.padT}
            y2={chart.ddBottom}
            stroke="#94A3B8"
            strokeDasharray="3 3"
            strokeWidth="1"
            opacity={hoverIdx === null ? 0 : 0.9}
          />
          <circle
            cx={chart.xOf(activeIdx)}
            cy={chart.yNav(active.strategyNav)}
            r="3.5"
            fill="#C81E1E"
            stroke="#ffffff"
            strokeWidth="1.5"
          />
          <circle
            cx={chart.xOf(activeIdx)}
            cy={chart.yNav(active.benchmarkNav)}
            r="3"
            fill="#64748B"
            stroke="#ffffff"
            strokeWidth="1.2"
          />

          {/* X-axis ticks */}
          {chart.xTicks.map((tk) => (
            <text
              key={tk.idx}
              x={chart.xOf(tk.idx)}
              y={chart.height - 6}
              textAnchor="middle"
              className="fill-slate-400 text-[10px] font-mono tabular-nums"
            >
              {tk.label}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}

export function EtfQuantView({ data, loading, error, onRefresh }: EtfQuantViewProps) {
  const [profileKey, setProfileKey] = useState<EtfProfileKey>('balanced');
  const [copied, setCopied] = useState(false);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-48 bg-white border border-slate-200 rounded-lg animate-pulse" />
        <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
        <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return (
      <section className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-3">
        <h2 className="text-base font-semibold text-slate-900">ETF 量化数据暂未加载</h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          {error || '未能连接前复权 ETF 日线数据源，请点击下方重试按钮。'}
        </p>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F172A] rounded-md hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>重新加载 ETF 量化模型</span>
          </button>
        )}
      </section>
    );
  }

  const profile = data.profiles[profileKey];
  const m = profile.metrics;
  const dm = profile.driftMonitor;
  const riskyQdii = (data.qdiiPremiums || []).filter(
    (q) => q.riskLevel !== 'normal' || q.subscribeStatus.includes('暂停')
  );

  const regimeColor =
    profile.regimeStatus === '风险进攻'
      ? 'text-[#C81E1E]'
      : profile.regimeStatus === '防守避险'
        ? 'text-[#0E7C5A]'
        : 'text-[#B45309]';

  // Bucket weight totals for compact allocation bar
  const equityW = profile.activeActions
    .filter(
      (a) =>
        a.bucket === 'core' ||
        a.bucket === 'growth' ||
        a.bucket === 'dividend' ||
        a.bucket === 'sector' ||
        a.bucket === 'global'
    )
    .reduce((s, a) => s + a.targetWeightPct, 0);
  const goldW = profile.activeActions
    .filter((a) => a.bucket === 'safe')
    .reduce((s, a) => s + a.targetWeightPct, 0);
  const bondW = profile.activeActions
    .filter((a) => a.bucket === 'bond')
    .reduce((s, a) => s + a.targetWeightPct, 0);
  const cashW = Math.max(0, Math.round((100 - equityW - goldW - bondW) * 10) / 10);

  const handleCopy = async () => {
    try {
      const md = buildEtfQuantDingTalkMarkdown(data, profileKey, '收评');
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Anchor & 3-Profile Switcher */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>截至 {data.tradeDate} 收盘</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {data.riskUniverseCount ?? data.universeCount} 只风险 + {data.bondUniverseCount ?? 0} 只国债 · {m.startDate.slice(0, 4)}–{m.endDate.slice(0, 4)} ({m.tradingDays} 日)
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-slate-700">{m.execModeLabel} · 动态上市日</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#92400E] font-medium">仅限私阅复盘 · 不入抖音合图</span>
            </div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 flex flex-wrap items-baseline gap-2.5">
              <span>多资产 ETF 量化轮动决策</span>
              <span className={`text-base font-semibold ${regimeColor}`}>{profile.regimeStatus}</span>
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-4xl">{profile.summary}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>刷新日线</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F172A] rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? '已复制 ETF 信号' : '复制私阅信号'}</span>
            </button>
          </div>
        </div>

        {/* 3-Strategy Segmented Switcher */}
        <div className="space-y-2 pt-4 border-t border-slate-100">
          <div className="inline-flex flex-wrap sm:flex-nowrap gap-1 p-1 bg-slate-100 rounded-md w-fit max-w-full overflow-x-auto" role="tablist" aria-label="ETF策略风险偏好">
            {PROFILE_ORDER.map((key) => {
              const p = data.profiles[key];
              const active = key === profileKey;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setProfileKey(key)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#0F172A] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>{p.label}</span>
                  <span
                    className={`ml-1.5 font-mono tabular-nums ${
                      active ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {p.metrics.cagrPct >= 0 ? '+' : ''}
                    {p.metrics.cagrPct.toFixed(1)}% / {p.metrics.maxDrawdownPct.toFixed(1)}%
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>{profile.paramsSummary}</span>
            {dm && (
              <span
                className={`font-mono tabular-nums whitespace-nowrap ${
                  dm.status === 'healthy'
                    ? 'text-[#0E7C5A]'
                    : dm.status === 'watch'
                      ? 'text-[#B45309]'
                      : 'text-[#C81E1E] font-medium'
                }`}
                title={dm.diagnosis}
              >
                漂移监控：{dm.statusLabel} · 60日夏普 {dm.rolling60dSharpe.toFixed(2)} · 120日夏普 {dm.rolling120dSharpe.toFixed(2)} · 60日回撤 {dm.rolling60dDdPct.toFixed(1)}%
              </span>
            )}
          </div>
        </div>

        {/* 5-KPI Strip vs Benchmark */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-x-6 gap-y-4 pt-4 border-t border-slate-100">
          <div>
            <div className="text-xs text-slate-500">全周期年化（CAGR）</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-[#C81E1E] mt-0.5">
              {m.cagrPct >= 0 ? '+' : ''}
              {m.cagrPct.toFixed(2)}%
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              沪深300 {m.benchmarkCagrPct >= 0 ? '+' : ''}
              {m.benchmarkCagrPct.toFixed(1)}% · 超额 +{m.excessCagrPct.toFixed(1)}%
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">最大回撤（MaxDD）</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-[#0E7C5A] mt-0.5">
              {m.maxDrawdownPct.toFixed(2)}%
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5 whitespace-nowrap">
              沪深300 {m.benchmarkMaxDrawdownPct.toFixed(1)}% · {m.positiveYearsCount}/{m.yearlyReturns.length}年正收益
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">夏普 / 卡玛比率</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
              {m.sharpeRatio.toFixed(2)}
              <span className="text-slate-300 mx-1.5 text-lg">/</span>
              {m.calmarRatio.toFixed(2)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5 whitespace-nowrap">
              累计 +{m.totalReturnPct.toFixed(1)}%（{m.years}年）
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">{m.focusYear} 全年实战</div>
            <div
              className={`text-2xl font-mono font-semibold tabular-nums mt-0.5 ${
                m.focusYearPct >= 0 ? 'text-[#C81E1E]' : 'text-[#0E7C5A]'
              }`}
            >
              {m.focusYearPct >= 0 ? '+' : ''}
              {m.focusYearPct.toFixed(2)}%
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5 whitespace-nowrap">
              沪深300 {m.focusYearBenchPct >= 0 ? '+' : ''}
              {m.focusYearBenchPct.toFixed(1)}% · 超额 {(m.focusYearPct - m.focusYearBenchPct) >= 0 ? '+' : ''}
              {(m.focusYearPct - m.focusYearBenchPct).toFixed(1)}%
            </div>
          </div>

          <div className="col-span-2 lg:col-span-1">
            <div className="text-xs text-slate-500">胜率 / 年化单边换手</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
              {m.winRatePct.toFixed(1)}%
              <span className="text-slate-300 mx-1.5 text-lg">/</span>
              <span className="text-xl">{m.avgAnnualTurnover.toFixed(1)}x</span>
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5 whitespace-nowrap">
              {m.winCount}/{m.tradeCount}笔 · 盈亏{m.profitFactor.toFixed(2)} · {m.avgHoldingDays}日
            </div>
          </div>
        </div>
      </section>

      {/* Live QDII Premium Guard Banner */}
      {riskyQdii.length > 0 && (
        <section
          role="alert"
          className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-5 py-3.5 flex flex-col gap-2 text-xs text-[#7F1D1D]"
        >
          <div className="flex items-center gap-2 font-semibold text-[#991B1B]">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>QDII 场内实时溢价风控警报（来源：同花顺扶摇实时净值 / 东财兜底）</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2">
            {riskyQdii.map((q) => (
              <div key={q.code} className="space-y-0.5">
                <div className="flex flex-wrap items-baseline gap-1.5 font-mono tabular-nums">
                  <span className="font-sans font-semibold text-slate-900">{q.name}</span>
                  <span className="text-slate-500">{q.code.replace(/\.(SH|SZ)$/i, '')}</span>
                  <span className={q.riskLevel === 'high_risk' ? 'text-[#C81E1E] font-bold' : 'text-[#B45309] font-semibold'}>
                    溢价 {q.premiumPct >= 0 ? '+' : ''}{q.premiumPct.toFixed(2)}%
                  </span>
                  <span className="font-sans text-[#991B1B]">{q.subscribeStatus}</span>
                </div>
                <div className="text-[11px] text-slate-600">
                  收盘 {q.close.toFixed(3)} / 净值 {q.nav.toFixed(4)}（{q.navDate}）
                  {q.alternativeHint ? ` · ${q.alternativeHint}` : ''}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Section 01: Tomorrow's ETF Action List */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">01. 次日 ETF 买卖与调仓清单</h3>
            <p className="text-xs text-slate-500 mt-0.5">{profile.nextRebalanceHint}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-600">
            <span>权益 {equityW.toFixed(1)}%</span>
            <span>商品 {goldW.toFixed(1)}%</span>
            <span>国债 {bondW.toFixed(1)}%</span>
            <span>现金 {cashW.toFixed(1)}%</span>
          </div>
        </div>

        {/* Allocation strip */}
        <div className="px-6 pt-3">
          <div
            className="w-full h-2.5 rounded-sm overflow-hidden flex bg-slate-100"
            role="img"
            aria-label={`权益 ${equityW.toFixed(1)}%，商品 ${goldW.toFixed(1)}%，国债 ${bondW.toFixed(1)}%，现金 ${cashW.toFixed(1)}%`}
          >
            <div className="bg-[#C81E1E] h-full" style={{ width: `${equityW}%` }} />
            <div className="bg-[#B45309] h-full" style={{ width: `${goldW}%` }} />
            <div className="bg-[#0F172A] h-full" style={{ width: `${bondW}%` }} />
            <div className="bg-slate-200 h-full" style={{ width: `${cashW}%` }} />
          </div>
        </div>

        <div className="divide-y divide-slate-100 mt-2">
          {profile.activeActions.length > 0 ? (
            profile.activeActions.map((a) => {
              const actionColor =
                a.action === '买入' || a.action === '加仓'
                  ? 'text-[#C81E1E]'
                  : a.action === '卖出换出' || a.action === '减仓'
                    ? 'text-[#0E7C5A]'
                    : 'text-slate-800';
              return (
                <div key={a.code} className="px-6 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <span className={`text-sm font-semibold ${actionColor}`}>{a.action}</span>
                      <span className="text-base font-semibold text-slate-900">{a.name}</span>
                      <span className="text-xs font-mono text-slate-400">
                        {a.code.replace(/\.(SH|SZ)$/i, '')}
                      </span>
                      {a.isQdii && (
                        <span className="text-[11px] font-medium text-[#B45309]">QDII · T+0</span>
                      )}
                      {!a.isQdii && a.isT0 && (
                        <span className="text-[11px] font-medium text-slate-600">T+0</span>
                      )}
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-xs text-slate-500">{a.bucketLabel}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        动量 {a.score >= 0 ? '+' : ''}{a.score.toFixed(3)}（R² {a.r2.toFixed(2)}）
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {a.entryPriceHint} · {a.trailingRule}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-baseline gap-5 shrink-0 font-mono tabular-nums text-xs">
                    <div className="text-right">
                      <div className="text-slate-400 text-[11px]">目标仓位</div>
                      <div className="text-base font-semibold text-slate-900">
                        {a.targetWeightPct.toFixed(1)}%
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-slate-400 text-[11px]">较前仓</div>
                      <div className={a.deltaWeightPct >= 0 ? 'text-[#C81E1E]' : 'text-[#0E7C5A]'}>
                        {a.deltaWeightPct >= 0 ? '+' : ''}
                        {a.deltaWeightPct.toFixed(1)}%
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-slate-400 text-[11px]">收盘参考</div>
                      <div className="text-slate-800">{a.close.toFixed(3)}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-slate-400 text-[11px]">风控止损</div>
                      <div className="text-[#0E7C5A] font-medium">{a.stopLossPrice.toFixed(3)}</div>
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="px-6 py-8 text-center text-xs text-slate-500">
              当前全部 ETF 均未达动量过滤阈值，建议持有货币基金或短融 ETF 等待趋势确认。
            </div>
          )}
        </div>
      </section>

      {/* Section 02: Real Equity Curve + Yearly Breakdown */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">02. 真实历史净值与年度收益对比</h3>
            <p className="text-xs text-slate-500 mt-0.5">{profile.costNote}</p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            累计摩擦成本 -{m.totalCostPct.toFixed(2)}%
          </span>
        </div>

        <EquityCurveChart curve={profile.equityCurve} label={profile.label} />

        {/* Execution realism & multi-regime robustness strip */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-x-5 gap-y-3 pt-4 border-t border-slate-100 text-xs">
          <div>
            <div className="text-slate-400">T+1 开盘成交</div>
            <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {m.cagrPct >= 0 ? '+' : ''}{m.cagrPct.toFixed(2)}%
              <span className="text-slate-400 font-normal ml-1">/ {m.maxDrawdownPct.toFixed(1)}%</span>
            </div>
          </div>
          <div>
            <div className="text-slate-400">收盘价成交对照</div>
            <div className="font-mono tabular-nums text-slate-700 mt-0.5">
              {m.closeFillCagrPct >= 0 ? '+' : ''}{m.closeFillCagrPct.toFixed(2)}%
              <span className="text-slate-400 ml-1">/ {m.closeFillMaxDdPct.toFixed(1)}%</span>
            </div>
          </div>
          <div>
            <div className="text-slate-400">0.20% 高压成本</div>
            <div className="font-mono tabular-nums text-slate-700 mt-0.5">
              {m.highCostCagrPct >= 0 ? '+' : ''}{m.highCostCagrPct.toFixed(2)}%
              <span className="text-slate-400 ml-1">年化</span>
            </div>
          </div>
          <div>
            <div className="text-slate-400">2015–2018 牛熊</div>
            <div className="font-mono tabular-nums font-medium text-slate-800 mt-0.5">
              {m.seg2015_2018CagrPct !== null
                ? `${m.seg2015_2018CagrPct >= 0 ? '+' : ''}${m.seg2015_2018CagrPct.toFixed(1)}% / 年`
                : '—'}
            </div>
          </div>
          <div>
            <div className="text-slate-400">2019–2022 切换</div>
            <div className="font-mono tabular-nums font-medium text-slate-800 mt-0.5">
              {m.seg2019_2022CagrPct !== null
                ? `${m.seg2019_2022CagrPct >= 0 ? '+' : ''}${m.seg2019_2022CagrPct.toFixed(1)}% / 年`
                : '—'}
            </div>
          </div>
          <div>
            <div className="text-slate-400">2023–2025 修复</div>
            <div className="font-mono tabular-nums font-medium text-[#C81E1E] mt-0.5">
              {m.seg2023_2025CagrPct !== null
                ? `${m.seg2023_2025CagrPct >= 0 ? '+' : ''}${m.seg2023_2025CagrPct.toFixed(1)}% / 年`
                : '—'}
            </div>
          </div>
        </div>

        {/* Honest Pareto Frontier Empirical Disclosure */}
        {data.frontierAuditNote && (
          <div className="px-4 py-2.5 bg-slate-50 border border-slate-200/80 rounded-md text-xs text-slate-600 leading-relaxed">
            {data.frontierAuditNote}
          </div>
        )}

        {/* Yearly returns matrix (2015-2026) */}
        <div className="pt-4 border-t border-slate-100 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-500 font-medium">
                <th className="py-2 pr-3 whitespace-nowrap">年度</th>
                {m.yearlyReturns.map((y) => (
                  <th key={y.year} className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                    {y.year}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              <tr>
                <td className="py-2.5 pr-3 font-sans text-slate-800 font-medium whitespace-nowrap">
                  {profile.label}
                </td>
                {m.yearlyReturns.map((y) => (
                  <td
                    key={y.year}
                    className={`py-2.5 px-2 text-right font-semibold whitespace-nowrap ${
                      y.strategyPct >= 0 ? 'text-[#C81E1E]' : 'text-[#0E7C5A]'
                    }`}
                  >
                    {y.strategyPct >= 0 ? '+' : ''}
                    {y.strategyPct.toFixed(1)}%
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-3 font-sans text-slate-500 whitespace-nowrap">沪深300ETF</td>
                {m.yearlyReturns.map((y) => (
                  <td
                    key={y.year}
                    className={`py-2.5 px-2 text-right whitespace-nowrap ${
                      y.benchmarkPct >= 0 ? 'text-slate-700' : 'text-slate-500'
                    }`}
                  >
                    {y.benchmarkPct >= 0 ? '+' : ''}
                    {y.benchmarkPct.toFixed(1)}%
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-3 font-sans text-slate-500 whitespace-nowrap">超额收益</td>
                {m.yearlyReturns.map((y) => (
                  <td
                    key={y.year}
                    className={`py-2.5 px-2 text-right whitespace-nowrap ${
                      y.excessPct >= 0 ? 'text-[#C81E1E]' : 'text-[#0E7C5A]'
                    }`}
                  >
                    {y.excessPct >= 0 ? '+' : ''}
                    {y.excessPct.toFixed(1)}%
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        {/* 2026 Focus Year Monthly Attribution */}
        {m.monthlyFocusYear.length > 0 && (
          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">
                {m.focusYear} 年逐月实战盈亏与主导持仓归因
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-500">
                全年策略{' '}
                <span className={m.focusYearPct >= 0 ? 'text-[#C81E1E] font-semibold' : 'text-[#0E7C5A] font-semibold'}>
                  {m.focusYearPct >= 0 ? '+' : ''}{m.focusYearPct.toFixed(2)}%
                </span>
                {' '}vs 沪深300{' '}
                <span>{m.focusYearBenchPct >= 0 ? '+' : ''}{m.focusYearBenchPct.toFixed(2)}%</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 font-medium">
                    <th className="py-2 pr-3 whitespace-nowrap">月份</th>
                    {m.monthlyFocusYear.map((mo) => (
                      <th key={mo.month} className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {mo.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  <tr>
                    <td className="py-2 pr-3 font-sans text-slate-800 font-medium whitespace-nowrap">策略月度</td>
                    {m.monthlyFocusYear.map((mo) => (
                      <td
                        key={mo.month}
                        className={`py-2 px-2 text-right font-semibold whitespace-nowrap ${
                          mo.strategyPct >= 0 ? 'text-[#C81E1E]' : 'text-[#0E7C5A]'
                        }`}
                      >
                        {mo.strategyPct >= 0 ? '+' : ''}{mo.strategyPct.toFixed(1)}%
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-sans text-slate-500 whitespace-nowrap">沪深300</td>
                    {m.monthlyFocusYear.map((mo) => (
                      <td key={mo.month} className="py-2 px-2 text-right text-slate-500 whitespace-nowrap">
                        {mo.benchmarkPct >= 0 ? '+' : ''}{mo.benchmarkPct.toFixed(1)}%
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-sans text-slate-500 whitespace-nowrap">主导资产</td>
                    {m.monthlyFocusYear.map((mo) => (
                      <td key={mo.month} className="py-2 px-2 text-right font-sans text-[11px] text-slate-600 whitespace-nowrap">
                        {mo.topHolding}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Section 03: Full 17-ETF Factor Radar */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              03. {data.universeCount} 只核心 ETF 量化因子雷达
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              12 只低相关核心池参与轮动（含能源化工/银行/煤炭/半导体/通信/日经225） + 4 只卫星监控池（按「无加权对数斜率 × 拟合度 R²」排序）+ {data.bondUniverseCount ?? 3} 只国债 ETF 动态避险底池
            </p>
          </div>
          <span className="text-xs text-slate-400">{data.dataSourceNote}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-500 font-medium">
                <th className="py-2.5 px-6 whitespace-nowrap">ETF 标的</th>
                <th className="py-2.5 px-3 whitespace-nowrap">资产桶</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">收盘 / 日涨跌</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">20日 / 60日</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">斜率×R²</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">偏离MA20</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">年化波动</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">RSI14</th>
                <th className="py-2.5 px-4 whitespace-nowrap">过滤判定</th>
                <th className="py-2.5 px-6 text-right whitespace-nowrap">动作 / 权重</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profile.universeTable.map((u) => {
                const actionColor =
                  u.action === '买入' || u.action === '加仓'
                    ? 'text-[#C81E1E] font-medium'
                    : u.action === '卖出换出' || u.action === '减仓'
                      ? 'text-[#0E7C5A] font-medium'
                      : u.targetWeightPct > 0
                        ? 'text-slate-900 font-medium'
                        : 'text-slate-400';
                return (
                  <tr key={u.code} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-6 whitespace-nowrap">
                      <span className="font-medium text-slate-900">{u.name}</span>
                      <span className="ml-1.5 font-mono text-slate-400">
                        {u.code.replace(/\.(SH|SZ)$/i, '')}
                      </span>
                      <span
                        className={`ml-1.5 text-[10px] font-medium ${
                          u.poolTag === 'macro'
                            ? 'text-[#0F172A]'
                            : u.poolTag === 'bond'
                              ? 'text-[#0E7C5A]'
                              : 'text-slate-400'
                        }`}
                      >
                        {u.poolTag === 'macro' ? '宏观' : u.poolTag === 'bond' ? '债底' : '卫星'}
                      </span>
                      {u.isQdii && (
                        <span className="ml-1 text-[10px] font-medium text-[#B45309]">QDII</span>
                      )}
                      {!u.isQdii && u.isT0 && (
                        <span className="ml-1 text-[10px] text-slate-400">T+0</span>
                      )}
                      {u.qdiiPremiumPct !== null && u.qdiiPremiumPct !== undefined && (
                        <span
                          className={`ml-1.5 text-[10px] font-mono tabular-nums font-medium ${
                            u.qdiiPremiumPct > 3
                              ? 'text-[#C81E1E]'
                              : u.qdiiPremiumPct > 1.5
                                ? 'text-[#B45309]'
                                : 'text-[#0E7C5A]'
                          }`}
                          title={u.qdiiNavDate ? `净值日期 ${u.qdiiNavDate} · ${u.qdiiSubscribeStatus ?? ''}` : undefined}
                        >
                          溢价{u.qdiiPremiumPct >= 0 ? '+' : ''}{u.qdiiPremiumPct.toFixed(1)}%
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{u.bucketLabel}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="text-slate-900">{u.close.toFixed(3)}</span>
                      <span
                        className={`ml-1.5 ${
                          u.pct1d >= 0 ? 'text-[#C81E1E]' : 'text-[#0E7C5A]'
                        }`}
                      >
                        {u.pct1d >= 0 ? '+' : ''}
                        {u.pct1d.toFixed(2)}%
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className={u.ret20dPct >= 0 ? 'text-[#C81E1E]' : 'text-[#0E7C5A]'}>
                        {u.ret20dPct >= 0 ? '+' : ''}
                        {u.ret20dPct.toFixed(1)}%
                      </span>
                      <span className="text-slate-300 mx-1">/</span>
                      <span className={u.ret60dPct >= 0 ? 'text-slate-700' : 'text-slate-500'}>
                        {u.ret60dPct >= 0 ? '+' : ''}
                        {u.ret60dPct.toFixed(1)}%
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className={u.score > 0 ? 'text-slate-900 font-semibold' : 'text-slate-400'}>
                        {u.score >= 0 ? '+' : ''}
                        {u.score.toFixed(3)}
                      </span>
                      <span className="text-[11px] text-slate-400 ml-1">R²{u.r2.toFixed(2)}</span>
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        Math.abs(u.biasMa20Pct) < 0.05
                          ? 'text-slate-500'
                          : u.biasMa20Pct > 0
                            ? 'text-[#C81E1E]'
                            : 'text-[#0E7C5A]'
                      }`}
                    >
                      {Math.abs(u.biasMa20Pct) < 0.05
                        ? '0.0%'
                        : `${u.biasMa20Pct > 0 ? '+' : ''}${u.biasMa20Pct.toFixed(1)}%`}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {u.vol20dPct.toFixed(1)}%
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        u.rsi14 >= 80 ? 'text-[#B45309] font-medium' : 'text-slate-600'
                      }`}
                    >
                      {u.rsi14.toFixed(1)}
                    </td>
                    <td
                      className={`py-2.5 px-4 whitespace-nowrap ${
                        u.eligible ? 'text-[#C81E1E]' : 'text-slate-500'
                      }`}
                    >
                      {u.filterReason}
                    </td>
                    <td className={`py-2.5 px-6 text-right font-mono tabular-nums whitespace-nowrap ${actionColor}`}>
                      {u.action}
                      {u.targetWeightPct > 0 ? ` ${u.targetWeightPct.toFixed(1)}%` : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 04: Recent Closed Trades */}
      {profile.recentTrades.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h3 className="text-base font-semibold text-slate-900">04. 近期真实平仓轮动记录</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              展示最近 {profile.recentTrades.length} 笔已平仓交易（含双边 0.13% 成本扣除）
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 font-medium">
                  <th className="py-2.5 px-6 whitespace-nowrap">ETF 标的</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">建仓日期 → 平仓日期</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">买价 → 卖价</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">持仓天数</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">扣费净收益</th>
                  <th className="py-2.5 px-6 whitespace-nowrap">退出原因</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profile.recentTrades.map((tr) => (
                  <tr key={`${tr.code}-${tr.entryDate}-${tr.exitDate}`} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-6 whitespace-nowrap">
                      <span className="font-medium text-slate-900">{tr.name}</span>
                      <span className="ml-1.5 font-mono text-slate-400">
                        {tr.code.replace(/\.(SH|SZ)$/i, '')}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {tr.entryDate} → {tr.exitDate}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {tr.entryPrice.toFixed(3)} → {tr.exitPrice.toFixed(3)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {tr.holdingDays} 日
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        tr.netReturnPct >= 0 ? 'text-[#C81E1E]' : 'text-[#0E7C5A]'
                      }`}
                    >
                      {tr.netReturnPct >= 0 ? '+' : ''}
                      {tr.netReturnPct.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-6 text-slate-600 whitespace-nowrap">{tr.exitReason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Real-world Execution Discipline & Compliance Isolation Footnote */}
      <div className="px-4 py-3 bg-slate-50 border border-slate-200/80 rounded-lg text-xs text-slate-500 leading-relaxed space-y-1">
        <div>
          实盘执行纪律：T 日收盘确认信号后于次日 09:25 集合竞价或开盘限价 ±0.3% 内成交；涉及纳指/标普/日经等 QDII 标的（T+0）务必提前核对券商溢价率（溢价 &gt;3% 时严禁追高市价买入，改用低溢价替代或等待回落）。
        </div>
        <div>
          合规隔离说明：本页「多资产 ETF 量化轮动决策」仅展示在网页端并作为独立私阅消息推送至钉钉，已严格排除在抖音 8 合 1 高清竖版合成图与 200 字公开文案之外。{data.complianceNotice}
        </div>
      </div>
    </div>
  );
}
