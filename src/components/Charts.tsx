import type { HistoricalBar, LimitLadderDay, SectorScore, SentimentLevel } from '../types/market';

// Authentic A-share color helpers (Red = Rising/Warm, Green = Falling/Cold)
export function getPctColorClass(pct: number): string {
  if (pct > 0.005) return 'text-[#C81E1E]';
  if (pct < -0.005) return 'text-[#0E7C5A]';
  return 'text-[#475569]';
}

export function getSentimentTone(level: SentimentLevel): {
  text: string;
  stroke: string;
  bgSoft: string;
  dot: string;
} {
  switch (level) {
    case 'ice_extreme':
      return { text: 'text-[#065F46]', stroke: '#065F46', bgSoft: 'bg-[#ECFDF5]', dot: '#065F46' };
    case 'ice':
      return { text: 'text-[#0E7C5A]', stroke: '#0E7C5A', bgSoft: 'bg-[#F0FDF4]', dot: '#0E7C5A' };
    case 'neutral':
      return { text: 'text-[#B45309]', stroke: '#D97706', bgSoft: 'bg-[#FFFBEB]', dot: '#D97706' };
    case 'warm':
      return { text: 'text-[#C81E1E]', stroke: '#DC2626', bgSoft: 'bg-[#FEF2F2]', dot: '#DC2626' };
    case 'overheated':
      return { text: 'text-[#991B1B]', stroke: '#991B1B', bgSoft: 'bg-[#FEE2E2]', dot: '#991B1B' };
  }
}

export function SparklineChart({
  data,
  positive,
  height = 40,
}: {
  data: HistoricalBar[];
  positive: boolean;
  height?: number;
}) {
  if (data.length < 2) {
    return <div className="h-10 flex items-center text-xs text-slate-400">暂无走势</div>;
  }
  const width = 180;
  const padY = 4;
  const values = data.map((d) => d.close);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = padY + (1 - (v - min) / range) * (height - padY * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const linePath = `M ${points.join(' L ')}`;
  const areaPath = `${linePath} L ${width},${height} L 0,${height} Z`;
  const stroke = positive ? '#C81E1E' : '#0E7C5A';
  const fillId = `spark-${positive ? 'up' : 'dn'}-${Math.round(values[0] * 100)}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full overflow-visible"
      style={{ height }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.18" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.01" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${fillId})`} />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function SentimentGauge({
  score,
  level,
  label,
}: {
  score: number;
  level: SentimentLevel;
  label: string;
}) {
  const tone = getSentimentTone(level);
  const radius = 64;
  const cx = 80;
  const cy = 78;
  const circumference = Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 160 94" className="w-40 h-[94px]" role="img" aria-label={`综合情绪评分 ${score} 分，状态 ${label}`}>
        {/* Background track */}
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke="#E2E8F0"
          strokeWidth="12"
          strokeLinecap="round"
        />
        {/* Active arc */}
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke={tone.stroke}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
        <text
          x={cx}
          y={cy - 16}
          textAnchor="middle"
          className="font-mono font-semibold fill-[#0F172A] tabular-nums"
          fontSize="30"
        >
          {score}
        </text>
        <text
          x={cx}
          y={cy + 6}
          textAnchor="middle"
          className="font-medium"
          fill={tone.stroke}
          fontSize="12"
        >
          {label}
        </text>
      </svg>
      <div className="w-40 flex justify-between text-[11px] text-slate-400 px-1">
        <span>0 冰点</span>
        <span>50 中性</span>
        <span>100 过热</span>
      </div>
    </div>
  );
}

export function LadderBarChart({ ladder }: { ladder: LimitLadderDay[] }) {
  const days = [...ladder].slice(0, 8).reverse();
  if (days.length === 0) {
    return <div className="text-sm text-slate-400 py-8 text-center">暂无连板梯队数据</div>;
  }
  const totals = days.map(
    (d) => d.twoBoard + d.threeBoard + d.fourBoard + d.fiveBoard + d.sixBoard + d.sevenOver
  );
  const maxTotal = Math.max(...totals, 10);

  return (
    <div>
      <div className="flex items-end justify-between gap-2 h-44 pt-4 pb-2 border-b border-slate-200">
        {days.map((d, idx) => {
          const total = totals[idx];
          const highPlus = d.fourBoard + d.fiveBoard + d.sixBoard + d.sevenOver;
          const hTwo = (d.twoBoard / maxTotal) * 100;
          const hThree = (d.threeBoard / maxTotal) * 100;
          const hHigh = (highPlus / maxTotal) * 100;
          return (
            <div key={d.date} className="flex-1 flex flex-col items-center h-full justify-end group">
              <span className="text-[11px] font-mono tabular-nums text-slate-500 mb-1">
                {total}
              </span>
              <div className="w-full max-w-[34px] flex flex-col justify-end rounded-t-sm overflow-hidden" style={{ height: '82%' }}>
                {highPlus > 0 && (
                  <div
                    className="w-full bg-[#991B1B] transition-opacity"
                    style={{ height: `${hHigh}%`, minHeight: '4px' }}
                    title={`${d.date} 4板及以上: ${highPlus}家`}
                  />
                )}
                {d.threeBoard > 0 && (
                  <div
                    className="w-full bg-[#DC2626] transition-opacity"
                    style={{ height: `${hThree}%`, minHeight: '4px' }}
                    title={`${d.date} 3板: ${d.threeBoard}家`}
                  />
                )}
                {d.twoBoard > 0 && (
                  <div
                    className="w-full bg-[#F87171] transition-opacity"
                    style={{ height: `${hTwo}%`, minHeight: '4px' }}
                    title={`${d.date} 2板: ${d.twoBoard}家`}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex justify-between gap-2 pt-2">
        {days.map((d) => (
          <div key={d.date} className="flex-1 text-center text-[11px] font-mono text-slate-500">
            {d.date.slice(5)}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-end gap-4 mt-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-[#F87171] rounded-xs" />
          2板
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-[#DC2626] rounded-xs" />
          3板
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-[#991B1B] rounded-xs" />
          4板及以上
        </span>
      </div>
    </div>
  );
}

export function FactorBreakdownBars({ factors }: { factors: SectorScore['factors'] }) {
  const rows = [
    { label: '涨幅动量', value: factors.momentum, max: 25, color: 'bg-[#C81E1E]' },
    { label: '盘中承接', value: factors.support, max: 20, color: 'bg-[#1E40AF]' },
    { label: '量能活跃', value: factors.liquidity, max: 20, color: 'bg-[#334155]' },
    { label: '涨停催化', value: factors.catalyst, max: 20, color: 'bg-[#D97706]' },
    { label: '龙虎榜资金', value: factors.capital, max: 15, color: 'bg-[#0E7C5A]' },
  ];

  return (
    <div className="space-y-3">
      {rows.map((r) => {
        const pct = Math.max(0, Math.min(100, (r.value / r.max) * 100));
        return (
          <div key={r.label}>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-600">{r.label}</span>
              <span className="font-mono tabular-nums text-slate-900 font-medium">
                {r.value.toFixed(1)} / {r.max}
              </span>
            </div>
            <div className="h-2 w-full bg-slate-100 rounded-xs overflow-hidden">
              <div className={`h-full ${r.color}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
