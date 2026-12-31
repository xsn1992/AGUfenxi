import { useState } from 'react';
import type {
  DecisionInsightsPayload,
  GrowthDividendRatioSummary,
  IndexTopBottomAnalysis,
  PricePositionZone,
  StyleSpreadPair,
  TopBottomPayload,
  TopBottomStage,
} from '../types/market';
import { getPctColorClass } from './Charts';
import { BottomMainlinePanel } from './BottomMainlinePanel';

interface TopBottomPositionViewProps {
  data: TopBottomPayload;
  decisionInsights?: DecisionInsightsPayload;
}

function getStageTone(stage: TopBottomStage): { text: string; bg: string; border: string } {
  switch (stage) {
    case 'deep_bottom':
      return { text: 'text-[#065F46]', bg: 'bg-[#ECFDF5]', border: 'border-[#A7F3D0]' };
    case 'accumulation':
      return { text: 'text-[#0E7C5A]', bg: 'bg-[#F0FDF4]', border: 'border-[#BBF7D0]' };
    case 'balanced':
      return { text: 'text-[#B45309]', bg: 'bg-[#FFFBEB]', border: 'border-[#FDE68A]' };
    case 'distribution':
      return { text: 'text-[#C81E1E]', bg: 'bg-[#FEF2F2]', border: 'border-[#FECACA]' };
    case 'top_alert':
      return { text: 'text-[#991B1B]', bg: 'bg-[#FEE2E2]', border: 'border-[#FCA5A5]' };
  }
}

function zoneBarColor(tone: PricePositionZone['tone']): string {
  switch (tone) {
    case 'buy_strong':
      return 'bg-[#065F46]';
    case 'buy':
      return 'bg-[#0E7C5A]';
    case 'hold':
      return 'bg-[#64748B]';
    case 'trim':
      return 'bg-[#D97706]';
    case 'sell':
      return 'bg-[#C81E1E]';
  }
}

function zoneTextColor(tone: PricePositionZone['tone']): string {
  switch (tone) {
    case 'buy_strong':
      return 'text-[#065F46]';
    case 'buy':
      return 'text-[#0E7C5A]';
    case 'hold':
      return 'text-slate-700';
    case 'trim':
      return 'text-[#B45309]';
    case 'sell':
      return 'text-[#C81E1E]';
  }
}

function PriceChannelChart({ analysis }: { analysis: IndexTopBottomAnalysis }) {
  const series = analysis.historySeries;
  const W = 720;
  const H = 376;
  const padL = 58;
  const padR = 76;
  const padT = 18;
  const plotW = W - padL - padR;
  const priceH = 248;
  const volTop = padT + priceH + 18;
  const volH = 62;
  const volBottom = volTop + volH;

  if (series.length < 2) {
    return (
      <div className="h-[340px] flex items-center justify-center text-sm text-slate-400">
        历史日线样本不足，暂无法绘制量价通道图
      </div>
    );
  }

  const anchorPrices = [
    analysis.bottomAnchor,
    analysis.topAnchor,
    analysis.zones[0]?.minPrice ?? analysis.topAnchor,
    analysis.zones[3]?.minPrice ?? analysis.bottomAnchor,
  ];
  const allVals: number[] = [...anchorPrices];
  for (const s of series) {
    allVals.push(s.close);
    if (s.bollUpper !== null) allVals.push(s.bollUpper);
    if (s.bollLower !== null) allVals.push(s.bollLower);
    if (s.ma60 !== null) allVals.push(s.ma60);
  }
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const margin = (rawMax - rawMin || 1) * 0.08;
  const minY = rawMin - margin;
  const maxY = rawMax + margin;
  const spanY = maxY - minY || 1;

  const xOf = (i: number) => padL + (i / (series.length - 1)) * plotW;
  const yOf = (v: number) => padT + (1 - (v - minY) / spanY) * priceH;

  // Volume/turnover scaling
  const maxVol = Math.max(...series.map((s) => Math.max(s.turnoverYi, s.volMa20Yi ?? 0)), 1);
  const yVol = (v: number) => volBottom - (Math.max(0, v) / (maxVol * 1.12)) * volH;
  const barW = Math.max(2, Math.min(8, (plotW / series.length) * 0.68));

  // Build Bollinger shaded area
  const bbIndices = series
    .map((s, i) => (s.bollUpper !== null && s.bollLower !== null ? i : -1))
    .filter((i) => i >= 0);
  let bbArea = '';
  if (bbIndices.length >= 2) {
    const upperPts = bbIndices.map((i) => `${xOf(i).toFixed(1)},${yOf(series[i].bollUpper!).toFixed(1)}`);
    const lowerPts = [...bbIndices]
      .reverse()
      .map((i) => `${xOf(i).toFixed(1)},${yOf(series[i].bollLower!).toFixed(1)}`);
    bbArea = `M ${upperPts.join(' L ')} L ${lowerPts.join(' L ')} Z`;
  }

  const buildLine = (getter: (s: (typeof series)[number]) => number | null, yFn: (v: number) => number) => {
    const pts: string[] = [];
    series.forEach((s, i) => {
      const v = getter(s);
      if (v !== null) pts.push(`${pts.length === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)},${yFn(v).toFixed(1)}`);
    });
    return pts.join(' ');
  };

  const closePath = buildLine((s) => s.close, yOf);
  const ma20Path = buildLine((s) => s.ma20, yOf);
  const ma60Path = buildLine((s) => s.ma60, yOf);
  const volMa20Path = buildLine((s) => s.volMa20Yi, yVol);

  const gridTicks = 5;
  const yTicks = Array.from({ length: gridTicks }, (_, i) => minY + (spanY * i) / (gridTicks - 1));
  const lastX = xOf(series.length - 1);
  const lastY = yOf(analysis.lastPrice);

  const topLineY = yOf(analysis.topAnchor);
  const botLineY = yOf(analysis.bottomAnchor);

  const xLabelIndices = [0, Math.floor((series.length - 1) / 3), Math.floor(((series.length - 1) * 2) / 3), series.length - 1];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto block"
      role="img"
      aria-label={`${analysis.name} 量价通道、均线、成交额与顶底锚点图`}
    >
      {/* Horizontal grid & Y axis (Price) */}
      {yTicks.map((val, idx) => {
        const py = yOf(val);
        return (
          <g key={idx}>
            <line x1={padL} y1={py} x2={W - padR} y2={py} stroke="#F1F5F9" strokeWidth="1" />
            <text
              x={padL - 8}
              y={py + 4}
              textAnchor="end"
              className="font-mono fill-slate-400"
              fontSize="10.5"
            >
              {val.toFixed(0)}
            </text>
          </g>
        );
      })}

      {/* Shaded Bollinger Bands */}
      {bbArea && <path d={bbArea} fill="#3B82F6" fillOpacity="0.08" />}

      {/* Buy / Trim anchor dashed bands */}
      <line
        x1={padL}
        y1={topLineY}
        x2={W - padR}
        y2={topLineY}
        stroke="#C81E1E"
        strokeWidth="1.2"
        strokeDasharray="4 4"
      />
      <text x={W - padR + 6} y={topLineY + 4} className="font-mono fill-[#C81E1E] font-medium" fontSize="10.5">
        减仓 {analysis.topAnchor}
      </text>

      <line
        x1={padL}
        y1={botLineY}
        x2={W - padR}
        y2={botLineY}
        stroke="#0E7C5A"
        strokeWidth="1.2"
        strokeDasharray="4 4"
      />
      <text x={W - padR + 6} y={botLineY + 4} className="font-mono fill-[#0E7C5A] font-medium" fontSize="10.5">
        低吸 {analysis.bottomAnchor}
      </text>

      {/* MA60 & MA20 */}
      {ma60Path && <path d={ma60Path} fill="none" stroke="#64748B" strokeWidth="1.3" strokeDasharray="3 2" />}
      {ma20Path && <path d={ma20Path} fill="none" stroke="#D97706" strokeWidth="1.5" />}

      {/* Close Price */}
      <path d={closePath} fill="none" stroke="#0F172A" strokeWidth="2.1" strokeLinejoin="round" />

      {/* Current price marker */}
      <circle cx={lastX} cy={lastY} r="4.5" fill="#C81E1E" stroke="#FFFFFF" strokeWidth="1.5" />
      <text
        x={lastX + 7}
        y={Math.abs(lastY - topLineY) < 13 ? lastY + 14 : Math.abs(lastY - botLineY) < 13 ? lastY - 8 : lastY + 4}
        className="font-mono fill-[#0F172A] font-semibold"
        fontSize="10.5"
      >
        现 {analysis.lastPrice.toFixed(0)}
      </text>

      {/* Volume / Turnover Sub-panel */}
      <line x1={padL} y1={volTop - 2} x2={W - padR} y2={volTop - 2} stroke="#E2E8F0" strokeWidth="1" />
      <text x={padL - 8} y={volTop + 10} textAnchor="end" className="font-mono fill-slate-400" fontSize="9.5">
        {(maxVol).toFixed(0)}亿
      </text>
      <text x={padL - 8} y={volBottom} textAnchor="end" className="font-mono fill-slate-400" fontSize="9.5">
        0
      </text>
      {series.map((s, i) => {
        const bx = xOf(i) - barW / 2;
        const by = yVol(s.turnoverYi);
        const bh = Math.max(1.5, volBottom - by);
        return (
          <rect
            key={s.date}
            x={bx}
            y={by}
            width={barW}
            height={bh}
            fill={s.isUp ? '#C81E1E' : '#0E7C5A'}
            fillOpacity="0.62"
          />
        );
      })}
      {volMa20Path && (
        <path d={volMa20Path} fill="none" stroke="#334155" strokeWidth="1.25" strokeDasharray="3 2" />
      )}
      <line x1={padL} y1={volBottom} x2={W - padR} y2={volBottom} stroke="#CBD5E1" strokeWidth="1" />
      <text x={W - padR + 6} y={volTop + 18} className="font-mono fill-slate-700 font-semibold" fontSize="10">
        量比 {analysis.technicals.volRatioToday.toFixed(2)}
      </text>
      <text x={W - padR + 6} y={volTop + 34} className="fill-slate-500" fontSize="10">
        {analysis.technicals.volumePriceLabel}
      </text>

      {/* X axis date ticks */}
      {xLabelIndices.map((idx) => (
        <text
          key={idx}
          x={xOf(idx)}
          y={H - 12}
          textAnchor={idx === 0 ? 'start' : idx === series.length - 1 ? 'end' : 'middle'}
          className="font-mono fill-slate-400"
          fontSize="10.5"
        >
          {series[idx].date.slice(5)}
        </text>
      ))}
    </svg>
  );
}

function SpreadSparkline({ pair }: { pair: StyleSpreadPair }) {
  const pts = pair.series20d;
  if (pts.length < 2) {
    return <div className="h-12 flex items-center text-[11px] text-slate-400">样本不足</div>;
  }
  const W = 240;
  const H = 48;
  const padX = 4;
  const padY = 6;
  const vals = pts.map((p) => p.spreadPct);
  const minV = Math.min(...vals, 0);
  const maxV = Math.max(...vals, 0);
  const span = Math.max(0.5, maxV - minV);
  const xOf = (i: number) => padX + (i / (pts.length - 1)) * (W - padX * 2);
  const yOf = (v: number) => padY + (1 - (v - minV) / span) * (H - padY * 2);
  const zeroY = yOf(0);
  const path = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)},${yOf(p.spreadPct).toFixed(1)}`)
    .join(' ');
  const lastVal = pts[pts.length - 1].spreadPct;
  const stroke = lastVal >= 0 ? '#C81E1E' : '#0E7C5A';

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-12 block" aria-label={`${pair.label} 近20日差值走势`}>
      <line x1={padX} y1={zeroY} x2={W - padX} y2={zeroY} stroke="#CBD5E1" strokeDasharray="3 3" strokeWidth="1" />
      <path d={path} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx={xOf(pts.length - 1)} cy={yOf(lastVal)} r="2.8" fill={stroke} />
    </svg>
  );
}

function StyleRatioChart({ ratio }: { ratio: GrowthDividendRatioSummary }) {
  const pts = ratio.series;
  if (pts.length < 2) {
    return (
      <div className="h-[260px] flex items-center justify-center text-sm text-slate-400">
        历史比值样本不足，暂无法绘制走势通道
      </div>
    );
  }
  const W = 760;
  const H = 290;
  const padL = 56;
  const padR = 72;
  const padT = 20;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const vals: number[] = [];
  for (const p of pts) {
    vals.push(p.ratio, p.upper2Sd, p.lower2Sd, p.mean);
    if (p.ma60 !== null) vals.push(p.ma60);
  }
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const margin = (rawMax - rawMin || 0.05) * 0.08;
  const minY = Math.max(0, rawMin - margin);
  const maxY = rawMax + margin;
  const spanY = maxY - minY || 0.1;

  const xOf = (i: number) => padL + (i / (pts.length - 1)) * plotW;
  const yOf = (v: number) => padT + (1 - (v - minY) / spanY) * plotH;

  const sd1Top = yOf(pts[0].upper1Sd);
  const sd1Bot = yOf(pts[0].lower1Sd);
  const sd2Top = yOf(pts[0].upper2Sd);
  const sd2Bot = yOf(pts[0].lower2Sd);
  const meanY = yOf(pts[0].mean);

  const ratioPath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)},${yOf(p.ratio).toFixed(1)}`)
    .join(' ');
  const ma60Pts: string[] = [];
  pts.forEach((p, i) => {
    if (p.ma60 !== null) ma60Pts.push(`${ma60Pts.length === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)},${yOf(p.ma60).toFixed(1)}`);
  });
  const ma60Path = ma60Pts.join(' ');

  const yTicks = Array.from({ length: 5 }, (_, i) => minY + (spanY * i) / 4);
  const xTickIdxs = [0, Math.floor((pts.length - 1) / 4), Math.floor((pts.length - 1) / 2), Math.floor(((pts.length - 1) * 3) / 4), pts.length - 1];

  let hiIdx = 0;
  let loIdx = 0;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].ratio > pts[hiIdx].ratio) hiIdx = i;
    if (pts[i].ratio < pts[loIdx].ratio) loIdx = i;
  }
  const lastIdx = pts.length - 1;
  const lastX = xOf(lastIdx);
  const lastY = yOf(pts[lastIdx].ratio);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto block"
      role="img"
      aria-label={`${ratio.growthName} 除以 ${ratio.dividendName} 历史比值与正负标准差通道`}
    >
      {/* ±1σ band */}
      <rect x={padL} y={Math.min(sd1Top, sd1Bot)} width={plotW} height={Math.max(1, Math.abs(sd1Bot - sd1Top))} fill="#3B82F6" fillOpacity="0.08" />

      {/* Horizontal grid */}
      {yTicks.map((val, idx) => {
        const py = yOf(val);
        return (
          <g key={idx}>
            <line x1={padL} y1={py} x2={W - padR} y2={py} stroke="#F1F5F9" strokeWidth="1" />
            <text x={padL - 8} y={py + 4} textAnchor="end" className="font-mono fill-slate-400" fontSize="10.5">
              {val.toFixed(3)}
            </text>
          </g>
        );
      })}

      {/* Reference lines */}
      <line x1={padL} y1={sd2Top} x2={W - padR} y2={sd2Top} stroke="#C81E1E" strokeWidth="1.1" strokeDasharray="4 4" />
      <text x={W - padR + 6} y={sd2Top + 3.5} className="font-mono fill-[#C81E1E]" fontSize="10">+2σ 极高</text>

      <line x1={padL} y1={sd1Top} x2={W - padR} y2={sd1Top} stroke="#D97706" strokeWidth="0.9" strokeDasharray="3 3" strokeOpacity="0.7" />
      <text x={W - padR + 6} y={sd1Top + 3.5} className="font-mono fill-[#B45309]" fontSize="9.5">+1σ</text>

      <line x1={padL} y1={meanY} x2={W - padR} y2={meanY} stroke="#64748B" strokeWidth="1" strokeDasharray="5 3" />
      <text x={W - padR + 6} y={meanY + 3.5} className="font-mono fill-slate-600" fontSize="10">均值 {ratio.meanRatio.toFixed(3)}</text>

      <line x1={padL} y1={sd1Bot} x2={W - padR} y2={sd1Bot} stroke="#0E7C5A" strokeWidth="0.9" strokeDasharray="3 3" strokeOpacity="0.7" />
      <text x={W - padR + 6} y={sd1Bot + 3.5} className="font-mono fill-[#0E7C5A]" fontSize="9.5">-1σ</text>

      <line x1={padL} y1={sd2Bot} x2={W - padR} y2={sd2Bot} stroke="#065F46" strokeWidth="1.1" strokeDasharray="4 4" />
      <text x={W - padR + 6} y={sd2Bot + 3.5} className="font-mono fill-[#065F46]" fontSize="10">-2σ 极低</text>

      {/* MA60 */}
      {ma60Path && <path d={ma60Path} fill="none" stroke="#D97706" strokeWidth="1.3" strokeOpacity="0.85" />}

      {/* Main Ratio Line */}
      <path d={ratioPath} fill="none" stroke="#0F172A" strokeWidth="2" strokeLinejoin="round" />

      {/* Historical High & Low Markers */}
      <circle cx={xOf(hiIdx)} cy={yOf(pts[hiIdx].ratio)} r="3.5" fill="#C81E1E" />
      <text x={Math.min(W - padR - 4, Math.max(padL + 4, xOf(hiIdx)))} y={Math.max(padT + 10, yOf(pts[hiIdx].ratio) - 7)} textAnchor="middle" className="font-mono fill-[#C81E1E]" fontSize="9.5">
        高 {pts[hiIdx].ratio.toFixed(3)}
      </text>

      <circle cx={xOf(loIdx)} cy={yOf(pts[loIdx].ratio)} r="3.5" fill="#065F46" />
      <text x={Math.min(W - padR - 4, Math.max(padL + 4, xOf(loIdx)))} y={Math.min(H - padB - 4, yOf(pts[loIdx].ratio) + 13)} textAnchor="middle" className="font-mono fill-[#065F46]" fontSize="9.5">
        低 {pts[loIdx].ratio.toFixed(3)}
      </text>

      {/* Current point */}
      <circle cx={lastX} cy={lastY} r="5" fill="#1D4ED8" stroke="#FFFFFF" strokeWidth="1.6" />
      <text
        x={lastX - 8}
        y={lastY + 16}
        textAnchor="end"
        className="font-mono fill-[#1D4ED8] font-semibold"
        fontSize="10.5"
        stroke="#FFFFFF"
        strokeWidth="3.5"
        paintOrder="stroke"
      >
        现 {ratio.currentRatio.toFixed(3)}
      </text>

      {/* X ticks */}
      {xTickIdxs.map((idx, k) => (
        <text
          key={`${idx}-${k}`}
          x={xOf(idx)}
          y={H - 12}
          textAnchor={k === 0 ? 'start' : k === xTickIdxs.length - 1 ? 'end' : 'middle'}
          className="font-mono fill-slate-400"
          fontSize="10"
        >
          {pts[idx].date}
        </text>
      ))}
    </svg>
  );
}

export function TopBottomPositionView({ data, decisionInsights }: TopBottomPositionViewProps) {
  const [selectedCode, setSelectedCode] = useState(data.primaryIndexCode);
  const active = data.indices.find((i) => i.thscode === selectedCode) || data.indices[0];
  const overallTone = getStageTone(data.overallStage);

  if (!active) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
        暂无可用的指数历史日线数据用于顶底与仓位测算。
      </div>
    );
  }

  const activeTone = getStageTone(active.stage);

  return (
    <div className="space-y-6">
      {/* Row 1: Overall Market Top/Bottom Anchor Summary */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-3 space-y-2 lg:border-r lg:border-slate-100 lg:pr-6">
            <div className="text-xs text-slate-500">全市场顶底温度（0底 / 100顶）</div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-4xl font-mono font-bold tabular-nums text-slate-900">
                {data.overallRiskScore}
              </span>
              <span
                className={`px-2 py-0.5 text-xs font-semibold rounded-sm border ${overallTone.bg} ${overallTone.border} ${overallTone.text}`}
              >
                {data.overallStageLabel}
              </span>
            </div>
            <div className="w-full h-2 rounded-xs overflow-hidden bg-gradient-to-r from-[#065F46] via-[#D97706] to-[#991B1B] relative">
              <div
                className="w-1.5 h-3.5 bg-slate-900 border border-white -top-0.5 absolute -translate-x-1/2 rounded-xs"
                style={{ left: `${Math.max(2, Math.min(98, data.overallRiskScore))}%` }}
              />
            </div>
            <div className="flex justify-between text-[10.5px] text-slate-400">
              <span>0 极度底部</span>
              <span>50 中枢</span>
              <span>100 顶部警惕</span>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-1.5">
            <div className="text-xs text-slate-500">
              {data.tradeDate} · 多因子顶底位置与仓位分析（融合 MA20/60、布林带、RSI14、MACD、ATR、量价关系与情绪）
            </div>
            {(() => {
              const pm = decisionInsights?.executiveDecision?.positionModel;
              return (
                <>
                  <h2 className="text-lg font-semibold text-slate-900">
                    综合建议总仓位：{pm ? pm.band : data.recommendedTotalPositionBand}
                    <span className="text-sm font-normal text-slate-500 ml-1.5 tabular-nums">
                      （基准 {pm ? pm.centerPct : data.recommendedTotalPositionPct}%）
                    </span>
                  </h2>
                  {pm && (
                    <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded-md px-2.5 py-1.5 leading-relaxed">
                      <span className="font-medium text-slate-800">与收盘总览已统一口径：</span>
                      纯顶底估值锚点 <span className="font-mono">{pm.valuationBand}</span>（基准 {pm.valuationAnchorPct}%），已结合短线情绪 <span className="font-mono">{pm.emotionAnchorPct}%</span>
                      {pm.analogTiltPct !== 0 ? `、历史相似 ${pm.analogTiltPct > 0 ? '+' : ''}${pm.analogTiltPct}%` : ''} 及趋势风控上限 <span className="font-mono">≤{pm.riskCapPct}%</span> 综合收敛。
                    </div>
                  )}
                </>
              );
            })()}
            <p className="text-sm text-slate-600 leading-relaxed">{data.summary}</p>
          </div>

          <div className="lg:col-span-3 lg:border-l lg:border-slate-100 lg:pl-6 text-xs text-slate-500 space-y-1.5 leading-relaxed">
            <div className="font-semibold text-slate-800">使用说明</div>
            <div>本模型输出分批买卖的量化概率区间与仓位配比，不预测绝对最高/最低点。</div>
            <div className="font-medium text-slate-700">仅供参考，不提供任何建议。</div>
          </div>
        </div>
      </section>

      {/* Row 1.5: Trend Filter Switch & Volatility Risk Ruler */}
      {decisionInsights?.trendRisk && (() => {
        const tr = decisionInsights.trendRisk;
        const badgeTone =
          tr.mode === 'tailwind'
            ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
            : tr.mode === 'defense'
              ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E7C5A]'
              : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]';
        return (
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3.5">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-3 border-b border-slate-100">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">趋势过滤开关与波动率风控尺</h3>
                  <span className={`px-2 py-0.5 text-xs font-semibold rounded-sm border ${badgeTone}`}>
                    {tr.modeLabel}
                  </span>
                  <span className="text-xs text-slate-400">· {tr.volatilityLabel}</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{tr.guidance}</p>
              </div>
              <div className="flex items-center gap-5 shrink-0 lg:border-l lg:border-slate-100 lg:pl-5">
                <div>
                  <div className="text-[11px] text-slate-500">MA20 / MA60站上</div>
                  <div className="text-base font-mono font-semibold tabular-nums text-slate-900">
                    {tr.aboveMa20Count} / {tr.aboveMa60Count}
                    <span className="text-xs font-normal text-slate-400 ml-0.5">({tr.totalIndices}只)</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">均ATR波动</div>
                  <div className="text-base font-mono font-semibold tabular-nums text-slate-900">
                    {tr.avgAtrPct.toFixed(2)}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">风控仓位上限</div>
                  <div className="text-base font-mono font-semibold tabular-nums text-[#C81E1E]">
                    &le;{tr.riskCapPositionPct}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">波段回撤警戒</div>
                  <div className="text-base font-mono font-semibold tabular-nums text-[#0E7C5A]">
                    -{tr.drawdownWarningPct.toFixed(1)}%
                  </div>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
              {tr.indexFlags.map((f) => (
                <div key={f.thscode} className="px-2.5 py-2 rounded-md border border-slate-100 bg-slate-50/70 text-[11px]">
                  <div className="font-semibold text-slate-800 truncate">{f.shortName}</div>
                  <div className="mt-1 flex items-center gap-1.5 font-mono text-[10px]">
                    <span className={f.aboveMa20 ? 'text-[#C81E1E] font-semibold' : 'text-[#0E7C5A]'}>
                      20{f.aboveMa20 ? '↑' : '↓'}
                    </span>
                    <span className={f.aboveMa60 ? 'text-[#C81E1E] font-semibold' : 'text-[#0E7C5A]'}>
                      60{f.aboveMa60 ? '↑' : '↓'}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                    回撤{f.drawdownFrom60dHighPct.toFixed(1)}%
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })()}

      {/* Row 2: 8-Index Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-slate-200 rounded-lg">
        {data.indices.map((idx) => {
          const isSelected = idx.thscode === active.thscode;
          return (
            <button
              key={idx.thscode}
              type="button"
              onClick={() => setSelectedCode(idx.thscode)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                isSelected
                  ? 'bg-[#0F172A] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span>{idx.shortName}</span>
              <span
                className={`font-mono text-[11px] ${
                  isSelected
                    ? 'text-slate-300'
                    : idx.riskPositionScore <= 38
                      ? 'text-[#0E7C5A]'
                      : idx.riskPositionScore >= 65
                        ? 'text-[#C81E1E]'
                        : 'text-slate-400'
                }`}
              >
                {idx.riskPositionScore}
              </span>
            </button>
          );
        })}
      </div>

      {/* Row 3: Price Channel Chart + Stepwise Position Distribution Ladder */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left: Channel Chart & Indicator Reading */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div className="text-xs text-slate-500">
                {active.thscode} · 近 {Math.min(60, active.historySeries.length)} 个交易日通道与锚点
              </div>
              <div className="flex items-baseline gap-2.5 mt-0.5">
                <h3 className="text-lg font-semibold text-slate-900">{active.name}</h3>
                <span className={`font-mono font-semibold tabular-nums ${getPctColorClass(active.pctChange)}`}>
                  {active.lastPrice.toFixed(2)} ({active.pctChange >= 0 ? '+' : ''}{active.pctChange.toFixed(2)}%)
                </span>
              </div>
            </div>
            <div className="text-right">
              <span
                className={`px-2 py-0.5 text-xs font-semibold rounded-sm border ${activeTone.bg} ${activeTone.border} ${activeTone.text}`}
              >
                {active.stageLabel} · {active.riskPositionScore}分
              </span>
              <div className="text-[11px] text-slate-500 mt-1">
                纯估值参考 <span className="font-mono font-semibold text-slate-900">{active.suggestedPositionBand}</span>
              </div>
            </div>
          </div>

          <PriceChannelChart analysis={active} />

          <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500 pt-1">
            <div className="flex flex-wrap items-center gap-3.5">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#0F172A] inline-block" /> 收盘价
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#D97706] inline-block" /> MA20
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#64748B] border-t border-dashed border-slate-500 inline-block" /> MA60
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 bg-blue-500/15 inline-block border border-blue-200" /> 布林带(20,2)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2 bg-[#C81E1E]/65 inline-block" /> 成交额(20日均量虚线)
              </span>
            </div>
            <span className="font-mono text-slate-400">
              20日成本重心 {active.technicals.vwap20} · ATR {active.technicals.atr14.toFixed(1)}
            </span>
          </div>

          {/* Key technical & volume-price signal boxes */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-3 border-t border-slate-100">
            {active.signals.map((sig) => (
              <div key={sig.name} className="p-2.5 rounded-md bg-slate-50 border border-slate-100">
                <div className="text-[10.5px] text-slate-500 truncate">{sig.name}</div>
                <div
                  className={`text-sm font-mono font-semibold tabular-nums mt-0.5 ${
                    sig.bias === 'bottom'
                      ? 'text-[#0E7C5A]'
                      : sig.bias === 'top'
                        ? 'text-[#C81E1E]'
                        : 'text-slate-800'
                  }`}
                >
                  {sig.reading}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {sig.bias === 'bottom' ? '偏低/支撑' : sig.bias === 'top' ? '偏高/压力' : '中性区间'}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Right: Stepwise Position Distribution Ladder */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">点位阶梯仓位分布图（{active.shortName}）</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                按布林带、MA20/MA60 与 ATR 波动率自动划定 5 档买卖点位及目标总仓位
              </p>
            </div>

            <div className="mt-4 space-y-3">
              {active.zones.map((z) => (
                <div
                  key={z.id}
                  className={`p-3 rounded-md border transition-colors ${
                    z.isCurrent
                      ? 'bg-slate-50 border-slate-900 shadow-xs'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`text-xs font-semibold whitespace-nowrap ${zoneTextColor(z.tone)}`}>
                        {z.label}
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {z.rangeText}
                      </span>
                      {z.isCurrent && (
                        <span className="text-[10px] font-semibold bg-[#0F172A] text-white px-1.5 py-0.5 rounded-xs whitespace-nowrap">
                          当前所在
                        </span>
                      )}
                    </div>
                    <span className={`text-xs font-mono font-semibold whitespace-nowrap ${zoneTextColor(z.tone)}`}>
                      目标 {z.targetTotalPct}%
                    </span>
                  </div>

                  <div className="mt-2 h-2.5 w-full bg-slate-100 rounded-xs overflow-hidden">
                    <div
                      className={`h-full ${zoneBarColor(z.tone)} transition-all`}
                      style={{ width: `${z.targetTotalPct}%` }}
                    />
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="truncate">{z.note}</span>
                    <span className="font-mono shrink-0 text-slate-700">
                      {z.actionLabel}
                      {z.stepActionPct !== 0 ? ` (${z.stepActionPct > 0 ? '+' : ''}${z.stepActionPct}%)` : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <p className="text-xs text-slate-600 pt-3 border-t border-slate-100 leading-relaxed">
            {active.verdict}
          </p>
        </section>
      </div>

      {/* Row 4: All 8 Core Indices Top/Bottom Comparison Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">八大核心指数顶底位置与建议仓位总览</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              点击任意行切换上方通道图与五档阶梯仓位分布
            </p>
          </div>
          <span className="text-xs text-slate-400">数据源：同花顺扶摇 120 日历史日线</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 pl-5 pr-2 text-left font-medium whitespace-nowrap">指数</th>
                <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">收盘点位</th>
                <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">60日分位</th>
                <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">RSI(14)</th>
                <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">布林%B</th>
                <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">量比</th>
                <th className="py-2.5 px-2 text-left font-medium whitespace-nowrap">量价关系</th>
                <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">顶底分</th>
                <th className="py-2.5 px-2 text-left font-medium whitespace-nowrap">阶段判断</th>
                <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">低吸锚点</th>
                <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">减仓锚点</th>
                <th className="py-2.5 pl-2 pr-5 text-right font-medium whitespace-nowrap">纯估值参考</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.indices.map((row) => {
                const isSelected = row.thscode === active.thscode;
                const tone = getStageTone(row.stage);
                return (
                  <tr
                    key={row.thscode}
                    onClick={() => setSelectedCode(row.thscode)}
                    className={`cursor-pointer transition-colors ${isSelected ? 'bg-slate-100/90' : 'hover:bg-slate-50'}`}
                  >
                    <td className="py-3 pl-5 pr-2 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{row.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">{row.thscode}</div>
                    </td>
                    <td className={`py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap ${getPctColorClass(row.pctChange)}`}>
                      {row.lastPrice.toFixed(2)}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {row.technicals.pricePercentile.toFixed(0)}%
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {row.technicals.rsi14.toFixed(1)}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {(row.technicals.bollPercentB * 100).toFixed(0)}%
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {row.technicals.volRatioToday.toFixed(2)}
                    </td>
                    <td
                      className={`py-3 px-2 text-xs font-medium whitespace-nowrap ${
                        row.technicals.obvDivergence === 'bull_div' || row.technicals.volumePriceState === 'shrink_down'
                          ? 'text-[#0E7C5A]'
                          : row.technicals.obvDivergence === 'bear_div' || row.technicals.volumePriceState === 'vol_stall'
                            ? 'text-[#C81E1E]'
                            : 'text-slate-600'
                      }`}
                    >
                      {row.technicals.obvDivergence === 'bull_div' || row.technicals.obvDivergence === 'bear_div'
                        ? row.technicals.obvDivergenceLabel
                        : row.technicals.volumePriceLabel}
                    </td>
                    <td className={`py-3 px-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${tone.text}`}>
                      {row.riskPositionScore}
                    </td>
                    <td className={`py-3 px-2 text-xs font-medium whitespace-nowrap ${tone.text}`}>
                      {row.stageLabel}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-[#0E7C5A] whitespace-nowrap">
                      ≤ {row.bottomAnchor}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-[#C81E1E] whitespace-nowrap">
                      ≥ {row.topAnchor}
                    </td>
                    <td className="py-3 pl-2 pr-5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {row.suggestedPositionBand}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Row 5: Cross-Index Consensus & Style Spread Scissors */}
      {decisionInsights && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
          <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">多指数共振度</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    统计 {decisionInsights.consensus.totalIndices} 大核心指数所处区间、OBV背离与量能共振
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 text-xs font-semibold rounded-sm border whitespace-nowrap ${
                    decisionInsights.consensus.consensusTone === 'low'
                      ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                      : decisionInsights.consensus.consensusTone === 'high'
                        ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  {decisionInsights.consensus.consensusLabel}
                </span>
              </div>

              {/* Stacked distribution bar */}
              <div>
                <div className="h-3 w-full rounded-xs overflow-hidden flex bg-slate-100">
                  {decisionInsights.consensus.lowZoneCount > 0 && (
                    <div
                      className="bg-[#0E7C5A] h-full"
                      style={{
                        width: `${(decisionInsights.consensus.lowZoneCount / Math.max(1, decisionInsights.consensus.totalIndices)) * 100}%`,
                      }}
                      title={`低位区 ${decisionInsights.consensus.lowZoneCount} 只`}
                    />
                  )}
                  {decisionInsights.consensus.midZoneCount > 0 && (
                    <div
                      className="bg-[#94A3B8] h-full"
                      style={{
                        width: `${(decisionInsights.consensus.midZoneCount / Math.max(1, decisionInsights.consensus.totalIndices)) * 100}%`,
                      }}
                      title={`中枢区 ${decisionInsights.consensus.midZoneCount} 只`}
                    />
                  )}
                  {decisionInsights.consensus.highZoneCount > 0 && (
                    <div
                      className="bg-[#C81E1E] h-full"
                      style={{
                        width: `${(decisionInsights.consensus.highZoneCount / Math.max(1, decisionInsights.consensus.totalIndices)) * 100}%`,
                      }}
                      title={`高位区 ${decisionInsights.consensus.highZoneCount} 只`}
                    />
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-[#0E7C5A]">低位区 {decisionInsights.consensus.lowZoneCount}</span>
                  <span className="text-slate-600">中枢区 {decisionInsights.consensus.midZoneCount}</span>
                  <span className="text-[#C81E1E]">高位区 {decisionInsights.consensus.highZoneCount}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 rounded-md bg-slate-50 border border-slate-100">
                  <div className="text-[10.5px] text-slate-500">OBV底背离</div>
                  <div className="text-base font-mono font-semibold text-[#0E7C5A] mt-0.5">
                    {decisionInsights.consensus.bullDivCount} 只
                  </div>
                </div>
                <div className="p-2.5 rounded-md bg-slate-50 border border-slate-100">
                  <div className="text-[10.5px] text-slate-500">OBV顶背离</div>
                  <div className="text-base font-mono font-semibold text-[#C81E1E] mt-0.5">
                    {decisionInsights.consensus.bearDivCount} 只
                  </div>
                </div>
                <div className="p-2.5 rounded-md bg-slate-50 border border-slate-100">
                  <div className="text-[10.5px] text-slate-500">地量缩量</div>
                  <div className="text-base font-mono font-semibold text-slate-800 mt-0.5">
                    {decisionInsights.consensus.lowVolCount} 只
                  </div>
                </div>
                <div className="p-2.5 rounded-md bg-slate-50 border border-slate-100">
                  <div className="text-[10.5px] text-slate-500">放量活跃</div>
                  <div className="text-base font-mono font-semibold text-slate-800 mt-0.5">
                    {decisionInsights.consensus.highVolCount} 只
                  </div>
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed pt-3 border-t border-slate-100">
              {decisionInsights.consensus.summary}
            </p>
          </section>

          <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">大小盘与风格剪刀差</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                基于真实收盘日线计算的 5 日与 20 日相对收益差（正值表示左侧占优，负值表示右侧占优）
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {decisionInsights.styleSpreads.map((pair) => (
                <div key={pair.id} className="p-3.5 rounded-md border border-slate-200 bg-slate-50/40 space-y-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{pair.label}</div>
                    <div className="text-[10.5px] text-slate-400">
                      {pair.leftName} - {pair.rightName}
                    </div>
                  </div>
                  <SpreadSparkline pair={pair} />
                  <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100 text-[11px]">
                    <div>
                      <div className="text-slate-400">5日差值</div>
                      <div className={`font-mono font-semibold tabular-nums ${getPctColorClass(pair.spread5dPct)}`}>
                        {pair.spread5dPct >= 0 ? '+' : ''}
                        {pair.spread5dPct.toFixed(2)}%
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">{pair.winner5d}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">20日差值</div>
                      <div className={`font-mono font-semibold tabular-nums ${getPctColorClass(pair.spread20dPct)}`}>
                        {pair.spread20dPct >= 0 ? '+' : ''}
                        {pair.spread20dPct.toFixed(2)}%
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">{pair.winner20d}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Row 5.5: ChiNext / Dividend Low-Vol Historical Ratio Top/Bottom Prediction */}
      {decisionInsights?.styleRatio && (() => {
        const sr = decisionInsights.styleRatio;
        const stageTone =
          sr.zoneKey === 'low'
            ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
            : sr.zoneKey === 'high'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]';
        const pctTone =
          sr.percentileAll <= 25
            ? 'text-[#065F46]'
            : sr.percentileAll >= 75
              ? 'text-[#C81E1E]'
              : 'text-slate-900';
        return (
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {sr.growthName} / {sr.dividendName} 历史比值与顶底预测
                  </h3>
                  <span className={`px-2 py-0.5 text-[11px] font-semibold rounded-sm border ${stageTone}`}>
                    {sr.stageLabel} · {sr.predictionLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  区间 {sr.startDate} 至 {sr.latestDate}（共 {sr.lookbackDays} 个共同交易日）· 对比基准：{sr.growthCode} / {sr.dividendCode}
                </p>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="text-[11px] font-sans text-slate-500">当前比值</div>
                <div className="text-xl font-bold text-slate-900 leading-tight">
                  {sr.currentRatio.toFixed(3)}
                </div>
              </div>
            </div>

            <div className="p-5 space-y-5">
              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="p-3 rounded-md bg-slate-50 border border-slate-100">
                  <div className="text-[10.5px] text-slate-500">全区间分位</div>
                  <div className={`text-base font-mono font-semibold tabular-nums mt-0.5 ${pctTone}`}>
                    {sr.percentileAll.toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">250日 {sr.percentile250d.toFixed(0)}%</div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-100">
                  <div className="text-[10.5px] text-slate-500">Z-Score 偏离</div>
                  <div className="text-base font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                    {sr.zScoreAll >= 0 ? '+' : ''}{sr.zScoreAll.toFixed(2)}σ
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">均值 {sr.meanRatio.toFixed(3)}</div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-100">
                  <div className="text-[10.5px] text-slate-500">20日 / 60日变化</div>
                  <div className={`text-base font-mono font-semibold tabular-nums mt-0.5 ${getPctColorClass(sr.change20dPct)}`}>
                    {sr.change20dPct >= 0 ? '+' : ''}{sr.change20dPct.toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    60日 {sr.change60dPct >= 0 ? '+' : ''}{sr.change60dPct.toFixed(1)}%
                  </div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-100">
                  <div className="text-[10.5px] text-slate-500">60日均线比值</div>
                  <div className="text-base font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                    {sr.ma60 !== null ? sr.ma60.toFixed(3) : '—'}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    当日 {sr.change1dPct >= 0 ? '+' : ''}{sr.change1dPct.toFixed(2)}%
                  </div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-100">
                  <div className="text-[10.5px] text-slate-500">历史极高</div>
                  <div className="text-base font-mono font-semibold tabular-nums text-[#C81E1E] mt-0.5">
                    {sr.highRatio.toFixed(3)}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">{sr.highDate}</div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-100">
                  <div className="text-[10.5px] text-slate-500">历史极低</div>
                  <div className="text-base font-mono font-semibold tabular-nums text-[#065F46] mt-0.5">
                    {sr.lowRatio.toFixed(3)}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">{sr.lowDate}</div>
                </div>
              </div>

              {/* Chart + Verdict/Forward Stats */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
                <div className="xl:col-span-8 border border-slate-100 rounded-md p-3.5 bg-white space-y-2">
                  <StyleRatioChart ratio={sr} />
                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 px-2">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-[#0F172A] inline-block" /> 比值曲线
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-[#D97706] inline-block" /> MA60
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-2 bg-blue-500/15 border border-blue-200 inline-block" /> ±1σ 常态带
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#1D4ED8] inline-block" /> 当前位置
                    </span>
                  </div>
                </div>

                <div className="xl:col-span-4 flex flex-col justify-between gap-3">
                  <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200/80 space-y-2">
                    <div className="text-xs font-semibold text-slate-900">历史同区间后续胜率回测（无前视偏差）</div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      仅回看历史上滚动 250 日分位同处「{sr.zoneLabel}」的样本，观察后续成长相对{sr.dividendName}的胜率与收益。
                    </p>
                    <div className="space-y-2 pt-1">
                      {sr.forwardStats.map((fs) => {
                        const winColor =
                          fs.ratioUpWinRatePct >= 60
                            ? 'text-[#C81E1E]'
                            : fs.ratioUpWinRatePct <= 40
                              ? 'text-[#0E7C5A]'
                              : 'text-[#B45309]';
                        return (
                          <div key={fs.horizonDays} className="p-2.5 rounded-md bg-white border border-slate-200/80 text-[11px]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800 font-mono">T+{fs.horizonDays}</span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                样本 {fs.sampleCount}（{fs.clusterCount}段）
                              </span>
                            </div>
                            {fs.sampleCount > 0 ? (
                              <>
                                <div className="mt-1 flex items-center justify-between">
                                  <span className="text-slate-500">成长跑赢概率</span>
                                  <span className={`font-mono font-semibold tabular-nums ${winColor}`}>
                                    {fs.ratioUpWinRatePct.toFixed(0)}%
                                  </span>
                                </div>
                                <div className="mt-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className={fs.ratioUpWinRatePct >= 55 ? 'h-full bg-[#C81E1E]' : fs.ratioUpWinRatePct <= 45 ? 'h-full bg-[#0E7C5A]' : 'h-full bg-[#D97706]'}
                                    style={{ width: `${Math.min(100, Math.max(0, fs.ratioUpWinRatePct))}%` }}
                                  />
                                </div>
                                <div className="mt-1.5 flex justify-between font-mono tabular-nums text-[10.5px]">
                                  <span className={getPctColorClass(fs.avgGrowthReturnPct)}>
                                    创 {fs.avgGrowthReturnPct >= 0 ? '+' : ''}{fs.avgGrowthReturnPct.toFixed(1)}%
                                  </span>
                                  <span className={getPctColorClass(fs.avgDividendReturnPct)}>
                                    红 {fs.avgDividendReturnPct >= 0 ? '+' : ''}{fs.avgDividendReturnPct.toFixed(1)}%
                                  </span>
                                  <span className={getPctColorClass(fs.avgRatioChangePct)}>
                                    比 {fs.avgRatioChangePct >= 0 ? '+' : ''}{fs.avgRatioChangePct.toFixed(1)}%
                                  </span>
                                </div>
                              </>
                            ) : (
                              <div className="mt-1 text-slate-400">暂无同区间成熟样本</div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50/60 space-y-1.5 text-xs leading-relaxed">
                    <div className="text-slate-700">{sr.summary}</div>
                    <div className="font-medium text-slate-900">{sr.actionHint}</div>
                    <div className="text-[10.5px] text-slate-400">仅供参考，历史统计不代表未来表现，不提供任何建议。</div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Row 6: Walk-Forward Historical Signal Backtest */}
      {decisionInsights && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                历史信号回测与胜率统计（无前视偏差）
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {decisionInsights.backtest.scopeLabel} · 共扫描{' '}
                <span className="font-mono">{decisionInsights.backtest.evaluatedPoints}</span> 个历史交易日样本 · 当前命中：
                {decisionInsights.backtest.activeSignals.length > 0
                  ? decisionInsights.backtest.activeSignals.join('、')
                  : '今日无极端信号触发'}
              </p>
            </div>
            <span className="text-xs text-slate-400">仅供参考，历史统计不代表未来表现</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pl-5 pr-2 text-left font-medium whitespace-nowrap">信号类型</th>
                  <th className="py-2.5 px-2 text-left font-medium whitespace-nowrap">判定规则</th>
                  <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">T+5样本</th>
                  <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">T+3胜率/均益</th>
                  <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">T+5胜率/均益</th>
                  <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">T+10胜率/均益</th>
                  <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">T+5最大回撤</th>
                  <th className="py-2.5 pl-2 pr-5 text-left font-medium whitespace-nowrap">可信度</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {decisionInsights.backtest.stats.map((st) => {
                  const h3 = st.horizons.find((h) => h.horizonDays === 3);
                  const h5 = st.horizons.find((h) => h.horizonDays === 5);
                  const h10 = st.horizons.find((h) => h.horizonDays === 10);
                  const formatH = (h?: { sampleCount: number; winRatePct: number; avgReturnPct: number }) =>
                    !h || h.sampleCount === 0
                      ? '—'
                      : `${h.winRatePct.toFixed(0)}% / ${h.avgReturnPct >= 0 ? '+' : ''}${h.avgReturnPct.toFixed(2)}%`;
                  return (
                    <tr
                      key={st.id}
                      className={st.isActiveToday ? 'bg-[#FFFBEB]/65 hover:bg-[#FFFBEB]' : 'hover:bg-slate-50'}
                    >
                      <td className="py-3 pl-5 pr-2 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-900">{st.label}</span>
                          {st.isActiveToday && (
                            <span className="text-[10px] font-semibold bg-[#0F172A] text-white px-1.5 py-0.5 rounded-xs">
                              今日触发
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-2 text-xs text-slate-500 whitespace-nowrap">{st.ruleText}</td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {st.sampleCount}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {formatH(h3)}
                      </td>
                      <td
                        className={`py-3 px-2 text-right font-mono tabular-nums text-xs font-semibold whitespace-nowrap ${
                          !h5 || h5.sampleCount === 0
                            ? 'text-slate-400'
                            : h5.avgReturnPct >= 0
                              ? 'text-[#C81E1E]'
                              : 'text-[#0E7C5A]'
                        }`}
                      >
                        {formatH(h5)}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {formatH(h10)}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-xs text-[#0E7C5A] whitespace-nowrap">
                        {st.sampleCount === 0 ? '—' : `${st.maxDrawdown5dPct.toFixed(2)}%`}
                      </td>
                      <td className="py-3 pl-2 pr-5 text-xs whitespace-nowrap">
                        <span
                          className={
                            st.reliabilityLabel === '样本充足'
                              ? 'text-[#0E7C5A] font-medium'
                              : st.reliabilityLabel === '参考有限'
                                ? 'text-[#B45309]'
                                : 'text-slate-400'
                          }
                        >
                          {st.reliabilityLabel}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-5 py-2.5 bg-slate-50/70 border-t border-slate-100 text-[11px] text-slate-500">
            {decisionInsights.backtest.note}
          </div>
        </section>
      )}

      {/* Bottom Checklist & Weekly-Locked Bull Market Mainlines */}
      {decisionInsights?.bottomChecklist && (
        <BottomMainlinePanel data={decisionInsights.bottomChecklist} />
      )}

      {/* Historical Analog KNN Matching & Win-Rate Projection */}
      {decisionInsights?.historicalAnalogs && (() => {
        const analog = decisionInsights.historicalAnalogs;
        const biasCls =
          analog.bias === 'bull'
            ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
            : analog.bias === 'bear'
              ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E7C5A]'
              : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]';
        return (
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    历史相似盘面匹配与次日胜率推演（{analog.indexName}）
                  </h3>
                  <span className={`px-2 py-0.5 text-[11px] font-semibold rounded-sm border ${biasCls}`}>
                    {analog.biasLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-500">{analog.summary}</p>
              </div>
              <div className="text-[11px] font-mono text-slate-400 shrink-0">
                回溯 {analog.lookbackBars} 日 · 候选 {analog.candidateCount} 日 · 匹配 Top {analog.matchCount}
              </div>
            </div>

            {analog.matchCount > 0 && (
              <div className="p-5 grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                <div className="xl:col-span-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {analog.horizons.map((h) => {
                    const color =
                      h.winRatePct >= 60
                        ? 'text-[#C81E1E]'
                        : h.winRatePct <= 40
                          ? 'text-[#0E7C5A]'
                          : 'text-[#B45309]';
                    const barColor =
                      h.winRatePct >= 60
                        ? 'bg-[#C81E1E]'
                        : h.winRatePct <= 40
                          ? 'bg-[#0E7C5A]'
                          : 'bg-[#D97706]';
                    return (
                      <div key={h.horizonDays} className="p-3.5 rounded-md border border-slate-200 bg-slate-50/70 space-y-2">
                        <div className="text-[11px] font-semibold text-slate-700">T+{h.horizonDays} 胜率</div>
                        <div className={`text-2xl font-mono font-semibold tabular-nums ${color}`}>
                          {h.winRatePct.toFixed(0)}%
                        </div>
                        <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div className={`h-full ${barColor}`} style={{ width: `${Math.min(100, h.winRatePct)}%` }} />
                        </div>
                        <div className="space-y-1 pt-1 text-[11px] font-mono tabular-nums text-slate-600">
                          <div className="flex justify-between">
                            <span className="font-sans text-slate-500">均益</span>
                            <span className={getPctColorClass(h.avgReturnPct)}>
                              {h.avgReturnPct >= 0 ? '+' : ''}{h.avgReturnPct.toFixed(2)}%
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="font-sans text-slate-500">中位</span>
                            <span className={getPctColorClass(h.medianReturnPct)}>
                              {h.medianReturnPct >= 0 ? '+' : ''}{h.medianReturnPct.toFixed(2)}%
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="font-sans text-slate-500">极值</span>
                            <span className="text-slate-700">
                              {h.maxLossPct.toFixed(1)}%/{h.maxGainPct >= 0 ? '+' : ''}{h.maxGainPct.toFixed(1)}%
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="xl:col-span-7 overflow-x-auto">
                  <div className="text-xs font-semibold text-slate-800 mb-2">最相似历史交易日 TOP 5（无未来函数）</div>
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2 pl-3 pr-2 text-left font-medium">日期</th>
                        <th className="py-2 px-2 text-right font-medium">相似度</th>
                        <th className="py-2 px-2 text-right font-medium">当日</th>
                        <th className="py-2 px-2 text-right font-medium">前5日</th>
                        <th className="py-2 px-2 text-right font-medium">量比</th>
                        <th className="py-2 px-2 text-right font-medium">后T+1</th>
                        <th className="py-2 px-2 text-right font-medium">后T+3</th>
                        <th className="py-2 pl-2 pr-3 text-right font-medium">后T+5</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {analog.matches.map((m) => (
                        <tr key={m.date} className="hover:bg-slate-50">
                          <td className="py-2 pl-3 pr-2 text-slate-900 whitespace-nowrap">{m.date}</td>
                          <td className="py-2 px-2 text-right font-semibold text-[#1D4ED8] whitespace-nowrap">
                            {m.similarityPct.toFixed(1)}%
                          </td>
                          <td className={`py-2 px-2 text-right whitespace-nowrap ${getPctColorClass(m.r1Pct)}`}>
                            {m.r1Pct >= 0 ? '+' : ''}{m.r1Pct.toFixed(2)}%
                          </td>
                          <td className={`py-2 px-2 text-right whitespace-nowrap ${getPctColorClass(m.r5Pct)}`}>
                            {m.r5Pct >= 0 ? '+' : ''}{m.r5Pct.toFixed(2)}%
                          </td>
                          <td className="py-2 px-2 text-right text-slate-600 whitespace-nowrap">{m.volRatio.toFixed(2)}</td>
                          <td className={`py-2 px-2 text-right font-semibold whitespace-nowrap ${getPctColorClass(m.next1dPct)}`}>
                            {m.next1dPct >= 0 ? '+' : ''}{m.next1dPct.toFixed(2)}%
                          </td>
                          <td className={`py-2 px-2 text-right whitespace-nowrap ${getPctColorClass(m.next3dPct)}`}>
                            {m.next3dPct >= 0 ? '+' : ''}{m.next3dPct.toFixed(2)}%
                          </td>
                          <td className={`py-2 pl-2 pr-3 text-right font-semibold whitespace-nowrap ${getPctColorClass(m.next5dPct)}`}>
                            {m.next5dPct >= 0 ? '+' : ''}{m.next5dPct.toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        );
      })()}
    </div>
  );
}
