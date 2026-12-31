import type { HistoricalBar, MarketOverviewPayload, SentimentLevel } from '../types/market';

const FONT_SANS = "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif";
const FONT_MONO = "'JetBrains Mono', 'Noto Sans SC', monospace";

export function escapeXml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Overlay a subtle diagonal tiled watermark across an SVG without hurting readability.
 * On dark headers the dark low-opacity glyphs vanish naturally; on light cards they stay gently visible.
 */
export function addWatermarkOverlay(
  svg: string,
  text = '深度思考',
  opacity = 0.055,
  patternId = 'wm-deepthink'
): string {
  const sizeMatch = svg.match(/<svg[^>]*\bwidth="(\d+)"[^>]*\bheight="(\d+)"/);
  const width = sizeMatch ? sizeMatch[1] : '1200';
  const height = sizeMatch ? sizeMatch[2] : '960';
  const safeText = escapeXml(text);
  const defs = `<defs>
    <pattern id="${patternId}" width="320" height="210" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
      <text x="16" y="74" font-family="${FONT_SANS}" font-size="28" font-weight="700" letter-spacing="6" fill="#0F172A" fill-opacity="${opacity}">${safeText}</text>
      <text x="176" y="178" font-family="${FONT_SANS}" font-size="28" font-weight="700" letter-spacing="6" fill="#0F172A" fill-opacity="${opacity}">${safeText}</text>
    </pattern>
  </defs>`;
  const rect = `<rect x="0" y="0" width="${width}" height="${height}" fill="url(#${patternId})" pointer-events="none"/>`;
  return svg
    .replace(/(<svg[^>]*>)/, `$1\n  ${defs}`)
    .replace(/<\/svg>\s*$/, `  ${rect}\n</svg>`);
}

/**
 * Mask the last two characters of an individual stock name for compliance in group pushes.
 * e.g. "声迅股份" -> "声迅**", "奇安信-U" -> "奇安信**", "凯瑞德" -> "凯**", "万科" -> "万*"
 */
export function maskStockName(name: string): string {
  const clean = String(name ?? '').trim();
  if (!clean) return '—';
  const chars = Array.from(clean);
  if (chars.length <= 1) return '*';
  if (chars.length === 2) return `${chars[0]}*`;
  return `${chars.slice(0, -2).join('')}**`;
}

function maskHighBoardLabel(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  const match = trimmed.match(/^(.+?)(\(\d+\))$/);
  if (match) {
    return `${maskStockName(match[1])}${match[2]}`;
  }
  return maskStockName(trimmed);
}

function sentimentColor(level: SentimentLevel): string {
  switch (level) {
    case 'ice_extreme':
      return '#065F46';
    case 'ice':
      return '#0E7C5A';
    case 'neutral':
      return '#D97706';
    case 'warm':
      return '#DC2626';
    case 'overheated':
      return '#991B1B';
  }
}

function pctColor(pct: number): string {
  if (pct > 0.005) return '#C81E1E';
  if (pct < -0.005) return '#0E7C5A';
  return '#475569';
}

function buildSparklineSvg(
  bars: HistoricalBar[],
  x: number,
  y: number,
  w: number,
  h: number,
  positive: boolean
): string {
  if (!bars || bars.length < 2) {
    return `<line x1="${x}" y1="${y + h / 2}" x2="${x + w}" y2="${y + h / 2}" stroke="#CBD5E1" stroke-width="1.5"/>`;
  }
  const vals = bars.map((b) => b.close);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const range = max - min || 1;
  const pts = vals.map((v, i) => {
    const px = x + (i / (vals.length - 1)) * w;
    const py = y + 3 + (1 - (v - min) / range) * (h - 6);
    return `${px.toFixed(1)},${py.toFixed(1)}`;
  });
  const stroke = positive ? '#C81E1E' : '#0E7C5A';
  const fill = positive ? '#C81E1E' : '#0E7C5A';
  const line = `M ${pts.join(' L ')}`;
  const area = `${line} L ${(x + w).toFixed(1)},${(y + h).toFixed(1)} L ${x.toFixed(1)},${(y + h).toFixed(1)} Z`;
  return `
    <path d="${area}" fill="${fill}" fill-opacity="0.12" />
    <path d="${line}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
  `;
}

function parseBandRange(band: string, fallback = 45): [number, number] {
  const nums = (band || '').match(/\d+/g)?.map(Number) || [];
  if (nums.length >= 2) return [Math.max(0, Math.min(100, nums[0])), Math.max(0, Math.min(100, nums[1]))];
  if (nums.length === 1) {
    const v = Math.max(0, Math.min(100, nums[0]));
    return [Math.max(0, v - 5), Math.min(100, v + 5)];
  }
  return [Math.max(0, fallback - 5), Math.min(100, fallback + 5)];
}

/**
 * Card 1: 收盘总览图 (1200 x 820)
 * Sentiment gauge + breadth KPIs + 8 core indices sparklines + top/bottom sector strip
 */
export function buildOverviewCardSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, marketSentiment, limitStats, indices, indexSentiments, sectors, forecast } = payload;
  const sColor = sentimentColor(marketSentiment.level);

  // Semicircle gauge geometry
  const gx = 160;
  const gy = 258;
  const gr = 74;
  const circ = Math.PI * gr;
  const clampedScore = Math.max(0, Math.min(100, marketSentiment.score));
  const dashOffset = circ * (1 - clampedScore / 100);

  // 8 core index cards (4 x 2 grid)
  const cardW = 266;
  const cardH = 148;
  const gapX = 16;
  const gapY = 16;
  const startX = 44;
  const startY = 344;

  const indexCards = indices
    .slice(0, 8)
    .map((idx, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const cx = startX + col * (cardW + gapX);
      const cy = startY + row * (cardH + gapY);
      const sent = indexSentiments[i];
      const sc = sent ? sentimentColor(sent.level) : '#475569';
      const pColor = pctColor(idx.pctChange);
      const sign = idx.pctChange >= 0 ? '+' : '';
      const spark = buildSparklineSvg(idx.history, cx + 16, cy + 84, cardW - 32, 32, idx.pctChange >= 0);

      return `
        <g>
          <rect x="${cx}" y="${cy}" width="${cardW}" height="${cardH}" rx="8" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
          <text x="${cx + 16}" y="${cy + 26}" font-family="${FONT_SANS}" font-size="14" font-weight="600" fill="#0F172A">${escapeXml(idx.name)}</text>
          <text x="${cx + 16}" y="${cy + 42}" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">${escapeXml(idx.thscode)}</text>
          <text x="${cx + cardW - 16}" y="${cy + 26}" text-anchor="end" font-family="${FONT_MONO}" font-size="14" font-weight="600" fill="${sc}">${sent?.score ?? '-'}分</text>
          <text x="${cx + cardW - 16}" y="${cy + 42}" text-anchor="end" font-family="${FONT_SANS}" font-size="11" font-weight="500" fill="${sc}">${escapeXml(sent?.label ?? '-')}</text>
          <text x="${cx + 16}" y="${cy + 72}" font-family="${FONT_MONO}" font-size="22" font-weight="600" fill="${pColor}">${idx.lastPrice.toFixed(2)}</text>
          <text x="${cx + cardW - 16}" y="${cy + 72}" text-anchor="end" font-family="${FONT_MONO}" font-size="13" font-weight="600" fill="${pColor}">${sign}${idx.pctChange.toFixed(2)}%</text>
          ${spark}
          <line x1="${cx + 16}" y1="${cy + 123}" x2="${cx + cardW - 16}" y2="${cy + 123}" stroke="#F1F5F9" stroke-width="1"/>
          <text x="${cx + 16}" y="${cy + 138}" font-family="${FONT_MONO}" font-size="10.5" fill="#64748B">额 ${idx.turnoverYi.toFixed(0)}亿</text>
          <text x="${cx + cardW - 16}" y="${cy + 138}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="#64748B">撑 ${sent ? sent.support.toFixed(0) : '-'} / 压 ${sent ? sent.resistance.toFixed(0) : '-'}</text>
        </g>
      `;
    })
    .join('\n');

  const top3 = sectors.slice(0, 3);
  const weak2 = sectors.slice(-2).reverse();
  const topChips = top3
    .map((s, i) => {
      const bx = 136 + i * 194;
      const sign = s.pctChange >= 0 ? '+' : '';
      return `
        <g>
          <rect x="${bx}" y="704" width="182" height="44" rx="6" fill="#FEF2F2" stroke="#FECACA" stroke-width="1"/>
          <text x="${bx + 12}" y="724" font-family="${FONT_SANS}" font-size="13" font-weight="600" fill="#0F172A">${escapeXml(s.name)}</text>
          <text x="${bx + 170}" y="724" text-anchor="end" font-family="${FONT_MONO}" font-size="13" font-weight="600" fill="#C81E1E">${s.score}分</text>
          <text x="${bx + 12}" y="740" font-family="${FONT_MONO}" font-size="11" fill="#991B1B">${sign}${s.pctChange.toFixed(2)}% · 额${s.turnoverYi.toFixed(0)}亿</text>
        </g>
      `;
    })
    .join('\n');

  const weakChips = weak2
    .map((s, i) => {
      const bx = 796 + i * 176;
      return `
        <g>
          <rect x="${bx}" y="704" width="166" height="44" rx="6" fill="#F0FDF4" stroke="#BBF7D0" stroke-width="1"/>
          <text x="${bx + 12}" y="724" font-family="${FONT_SANS}" font-size="13" font-weight="600" fill="#0F172A">${escapeXml(s.name)}</text>
          <text x="${bx + 154}" y="724" text-anchor="end" font-family="${FONT_MONO}" font-size="13" font-weight="600" fill="#0E7C5A">${s.score}分</text>
          <text x="${bx + 12}" y="740" font-family="${FONT_MONO}" font-size="11" fill="#166534">${s.pctChange.toFixed(2)}% · ${escapeXml(s.categoryLabel)}</text>
        </g>
      `;
    })
    .join('\n');

  return addWatermarkOverlay(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="820" viewBox="0 0 1200 820">
  <rect width="1200" height="820" fill="#F5F6F8"/>

  <!-- Top Header Band -->
  <rect width="1200" height="94" fill="#0F172A"/>
  <text x="44" y="32" font-family="${FONT_SANS}" font-size="22" font-weight="700" fill="#FFFFFF">A股收盘总览 · 收评</text>
  <text x="44" y="56" font-family="${FONT_SANS}" font-size="12" font-weight="500" fill="#FDE68A">版权所有，禁止转载，分析源于：深度思考</text>
  <text x="44" y="78" font-family="${FONT_SANS}" font-size="12" fill="#94A3B8">数据来源：同花顺</text>
  <text x="1156" y="44" text-anchor="end" font-family="${FONT_MONO}" font-size="18" font-weight="600" fill="#FFFFFF">${escapeXml(tradeDate)}</text>
  <text x="1156" y="70" text-anchor="end" font-family="${FONT_SANS}" font-size="12" fill="#CBD5E1">明日倾向：${escapeXml(forecast.overallBias)} · 综合仓位 ${escapeXml(payload.decisionInsights?.executiveDecision?.positionModel?.band || forecast.recommendedPositionPct)}</text>

  <!-- Hero Summary Card -->
  <rect x="44" y="108" width="1112" height="196" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <!-- Gauge -->
  <path d="M ${gx - gr} ${gy} A ${gr} ${gr} 0 0 1 ${gx + gr} ${gy}" fill="none" stroke="#E2E8F0" stroke-width="14" stroke-linecap="round"/>
  <path d="M ${gx - gr} ${gy} A ${gr} ${gr} 0 0 1 ${gx + gr} ${gy}" fill="none" stroke="${sColor}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"/>
  <text x="${gx}" y="${gy - 18}" text-anchor="middle" font-family="${FONT_MONO}" font-size="40" font-weight="700" fill="#0F172A">${marketSentiment.score}</text>
  <text x="${gx}" y="${gy + 8}" text-anchor="middle" font-family="${FONT_SANS}" font-size="14" font-weight="600" fill="${sColor}">${escapeXml(marketSentiment.label)}</text>
  <text x="${gx - gr}" y="${gy + 28}" text-anchor="start" font-family="${FONT_SANS}" font-size="11" fill="#94A3B8">0 冰点</text>
  <text x="${gx + gr}" y="${gy + 28}" text-anchor="end" font-family="${FONT_SANS}" font-size="11" fill="#94A3B8">100 过热</text>

  <!-- Divider 1 -->
  <line x1="288" y1="136" x2="288" y2="278" stroke="#F1F5F9" stroke-width="1.5"/>

  <!-- KPI 2x2 Grid -->
  <text x="322" y="156" font-family="${FONT_SANS}" font-size="12" fill="#64748B">沪深两市成交额</text>
  <text x="322" y="188" font-family="${FONT_MONO}" font-size="28" font-weight="700" fill="#0F172A">${(payload.totalTurnoverYi / 10000).toFixed(2)}万亿</text>
  <text x="322" y="206" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">${Math.round(payload.totalTurnoverYi)} 亿元</text>

  <text x="530" y="156" font-family="${FONT_SANS}" font-size="12" fill="#64748B">涨停 / 跌停家数</text>
  <text x="530" y="188" font-family="${FONT_MONO}" font-size="28" font-weight="700" fill="#C81E1E">${limitStats.limitUpCount}</text>
  <text x="582" y="188" font-family="${FONT_MONO}" font-size="24" font-weight="400" fill="#CBD5E1">/</text>
  <text x="602" y="188" font-family="${FONT_MONO}" font-size="28" font-weight="700" fill="#0E7C5A">${limitStats.limitDownCount}</text>
  <text x="530" y="206" font-family="${FONT_SANS}" font-size="11" fill="#94A3B8">比值 ${escapeXml(marketSentiment.upDownRatioLabel)}</text>

  <text x="322" y="240" font-family="${FONT_SANS}" font-size="12" fill="#64748B">封板率 / 炸板</text>
  <text x="322" y="272" font-family="${FONT_MONO}" font-size="28" font-weight="700" fill="#0F172A">${(limitStats.sealRate * 100).toFixed(1)}%</text>
  <text x="322" y="290" font-family="${FONT_SANS}" font-size="11" fill="#94A3B8">炸板 ${limitStats.limitBreakCount} 家 · 触板 ${limitStats.touchedLimitUpCount} 家</text>

  <text x="530" y="240" font-family="${FONT_SANS}" font-size="12" fill="#64748B">连板最高高度</text>
  <text x="530" y="272" font-family="${FONT_MONO}" font-size="28" font-weight="700" fill="#0F172A">${marketSentiment.maxBoardHeight} 板</text>
  <text x="530" y="290" font-family="${FONT_SANS}" font-size="11" fill="#64748B">${escapeXml(payload.ladder[0]?.highBoardNames.slice(0, 2).map(maskHighBoardLabel).join('、') || '首板主导')}</text>

  <!-- Divider 2 -->
  <line x1="744" y1="136" x2="744" y2="278" stroke="#F1F5F9" stroke-width="1.5"/>

  <!-- Right Key Conclusion + Prominent Unified Position Gauge -->
  ${(() => {
    const pm = payload.decisionInsights?.executiveDecision?.positionModel;
    const bandText = pm?.band || forecast.recommendedPositionPct;
    const [bLow, bHigh] = parseBandRange(bandText, pm?.centerPct ?? 45);
    const barX = 774;
    const barW = 352;
    const capX = pm ? barX + (Math.max(0, Math.min(100, pm.riskCapPct)) / 100) * barW : null;
    const valX = pm ? barX + (Math.max(0, Math.min(100, pm.valuationAnchorPct)) / 100) * barW : null;
    const barColor = pm?.cappedByRisk ? '#D97706' : '#0E7C5A';
    const subLine = pm
      ? `情绪${pm.emotionAnchorPct}% · 估值${pm.valuationAnchorPct}% · 上限≤${pm.riskCapPct}%${pm.cappedByRisk ? '(触发风控)' : ''}`
      : '短线与趋势综合参考区间';
    return `
  <text x="774" y="148" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">综合建议总仓位（与图5统一口径）</text>
  <text x="1126" y="148" text-anchor="end" font-family="${FONT_SANS}" font-size="11.5" font-weight="700" fill="#0F172A">${escapeXml(forecast.overallBias)}</text>
  <rect x="774" y="156" width="352" height="62" rx="8" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1"/>
  <text x="788" y="180" font-family="${FONT_MONO}" font-size="20" font-weight="700" fill="#0F172A">${escapeXml(bandText)}</text>
  <text x="1112" y="179" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" fill="${barColor}">${pm ? `基准 ${pm.centerPct}%` : '综合锚点'}</text>
  <rect x="${barX + 14}" y="191" width="${barW - 28}" height="8" rx="4" fill="#E2E8F0"/>
  <rect x="${(barX + 14 + (bLow / 100) * (barW - 28)).toFixed(1)}" y="191" width="${Math.max(8, ((bHigh - bLow) / 100) * (barW - 28)).toFixed(1)}" height="8" rx="4" fill="${barColor}"/>
  ${valX !== null ? `<circle cx="${(barX + 14 + ((pm!.valuationAnchorPct) / 100) * (barW - 28)).toFixed(1)}" cy="195" r="3.5" fill="#2563EB" stroke="#FFFFFF" stroke-width="1"/>` : ''}
  ${capX !== null ? `<line x1="${(barX + 14 + (pm!.riskCapPct / 100) * (barW - 28)).toFixed(1)}" y1="187" x2="${(barX + 14 + (pm!.riskCapPct / 100) * (barW - 28)).toFixed(1)}" y2="203" stroke="#C81E1E" stroke-width="1.6" stroke-dasharray="2 2"/>` : ''}
  <text x="788" y="212" font-family="${FONT_SANS}" font-size="10.2" fill="#475569">${escapeXml(subLine)}</text>
  <text x="774" y="242" font-family="${FONT_SANS}" font-size="11.5" fill="#475569">${escapeXml(marketSentiment.advice.slice(0, 29))}</text>
  <text x="774" y="262" font-family="${FONT_SANS}" font-size="11.5" fill="#475569">${escapeXml(marketSentiment.advice.slice(29, 58))}</text>
  <text x="774" y="282" font-family="${FONT_SANS}" font-size="11.5" fill="#475569">${escapeXml(marketSentiment.advice.slice(58, 86))}</text>
    `;
  })()}

  <!-- Section Title: 8 Core Indices -->
  <text x="44" y="330" font-family="${FONT_SANS}" font-size="14" font-weight="600" fill="#0F172A">八大核心指数行情与情绪打分</text>
  ${indexCards}

  <!-- Sector Summary Strip -->
  <rect x="44" y="684" width="1112" height="84" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="64" y="723" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#C81E1E">领涨主线</text>
  <text x="64" y="741" font-family="${FONT_SANS}" font-size="11" fill="#94A3B8">综合TOP3</text>
  ${topChips}
  <text x="734" y="723" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#0E7C5A">弱势回避</text>
  <text x="734" y="741" font-family="${FONT_SANS}" font-size="11" fill="#94A3B8">评分靠后</text>
  ${weakChips}

  <!-- Footer -->
  <text x="44" y="796" font-family="${FONT_SANS}" font-size="11.5" font-weight="500" fill="#64748B">A股收盘分析系统引擎，仅供参考，不提供任何建议</text>
  <text x="1156" y="796" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">CARD 01 / OVERVIEW</text>
</svg>`);
}

/**
 * Card 2: 市场综合情绪拆解图 (1200 x 800)
 * 5-factor sentiment bars + 8-day consecutive board ladder + 8-index sentiment compare + tomorrow scenarios
 */
export function buildSentimentCardSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, marketSentiment, indexSentiments, ladder, forecast } = payload;
  const sColor = sentimentColor(marketSentiment.level);

  // 1) Left top: 5-factor sentiment breakdown
  const factorBars = marketSentiment.components
    .slice(0, 5)
    .map((c, i) => {
      const y = 190 + i * 54;
      const barW = 460;
      const fillW = Math.max(4, Math.round((Math.max(0, Math.min(100, c.score)) / 100) * barW));
      const color = c.score >= 65 ? '#C81E1E' : c.score < 40 ? '#0E7C5A' : '#D97706';
      return `
        <g>
          <text x="72" y="${y}" font-family="${FONT_SANS}" font-size="13" font-weight="600" fill="#0F172A">${escapeXml(c.label)}</text>
          <text x="532" y="${y}" text-anchor="end" font-family="${FONT_MONO}" font-size="13" font-weight="600" fill="${color}">${c.score} / 100</text>
          <rect x="72" y="${y + 8}" width="${barW}" height="10" rx="3" fill="#F1F5F9"/>
          <rect x="72" y="${y + 8}" width="${fillW}" height="10" rx="3" fill="${color}"/>
          <text x="72" y="${y + 33}" font-family="${FONT_SANS}" font-size="11" fill="#64748B">${escapeXml(c.detail)}</text>
        </g>
      `;
    })
    .join('\n');

  // 2) Right top: 8-day consecutive limit-up ladder stacked bars
  const days = [...ladder].slice(0, 8).reverse();
  const totals = days.map(
    (d) => d.twoBoard + d.threeBoard + d.fourBoard + d.fiveBoard + d.sixBoard + d.sevenOver
  );
  const maxT = Math.max(...totals, 8);
  const chartBaseY = 408;
  const chartMaxH = 190;
  const ladderCols = days
    .map((d, i) => {
      const colX = 640 + i * 62;
      const barW = 34;
      const high = d.fourBoard + d.fiveBoard + d.sixBoard + d.sevenOver;
      const hTwo = Math.round((d.twoBoard / maxT) * chartMaxH);
      const hThree = Math.round((d.threeBoard / maxT) * chartMaxH);
      const hHigh = Math.round((high / maxT) * chartMaxH);
      const total = totals[i];

      let yCursor = chartBaseY;
      let rects = '';
      if (hTwo > 0) {
        yCursor -= hTwo;
        rects += `<rect x="${colX}" y="${yCursor}" width="${barW}" height="${hTwo}" fill="#F87171"/>`;
        if (hTwo >= 18) {
          rects += `<text x="${colX + barW / 2}" y="${yCursor + hTwo / 2 + 4}" text-anchor="middle" font-family="${FONT_MONO}" font-size="10" font-weight="600" fill="#FFFFFF">${d.twoBoard}</text>`;
        }
      }
      if (hThree > 0) {
        yCursor -= hThree;
        rects += `<rect x="${colX}" y="${yCursor}" width="${barW}" height="${hThree}" fill="#DC2626"/>`;
        if (hThree >= 18) {
          rects += `<text x="${colX + barW / 2}" y="${yCursor + hThree / 2 + 4}" text-anchor="middle" font-family="${FONT_MONO}" font-size="10" font-weight="600" fill="#FFFFFF">${d.threeBoard}</text>`;
        }
      }
      if (hHigh > 0) {
        yCursor -= hHigh;
        rects += `<rect x="${colX}" y="${yCursor}" width="${barW}" height="${hHigh}" fill="#991B1B"/>`;
        if (hHigh >= 18) {
          rects += `<text x="${colX + barW / 2}" y="${yCursor + hHigh / 2 + 4}" text-anchor="middle" font-family="${FONT_MONO}" font-size="10" font-weight="600" fill="#FFFFFF">${high}</text>`;
        }
      }

      return `
        <g>
          ${rects}
          <text x="${colX + barW / 2}" y="${yCursor - 8}" text-anchor="middle" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" fill="#334155">${total}</text>
          <text x="${colX + barW / 2}" y="${chartBaseY + 20}" text-anchor="middle" font-family="${FONT_MONO}" font-size="11" fill="#64748B">${escapeXml(d.date.slice(5))}</text>
        </g>
      `;
    })
    .join('\n');

  // 3) Bottom left: 8-index sentiment horizontal bar comparison
  const idxBars = indexSentiments
    .slice(0, 8)
    .map((s, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const bx = 72 + col * 242;
      const by = 542 + row * 48;
      const w = 148;
      const fillW = Math.max(4, Math.round((s.score / 100) * w));
      const color = sentimentColor(s.level);
      return `
        <g>
          <text x="${bx}" y="${by}" font-family="${FONT_SANS}" font-size="12" font-weight="600" fill="#0F172A">${escapeXml(s.shortName)}</text>
          <text x="${bx + 216}" y="${by}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" font-weight="600" fill="${color}">${s.score}分 · ${escapeXml(s.label)}</text>
          <rect x="${bx}" y="${by + 8}" width="216" height="8" rx="3" fill="#F1F5F9"/>
          <rect x="${bx}" y="${by + 8}" width="${Math.round((fillW / w) * 216)}" height="8" rx="3" fill="${color}"/>
        </g>
      `;
    })
    .join('\n');

  // 4) Bottom right: Tomorrow scenario probabilities
  const scenRows = forecast.scenarios
    .map((sc, i) => {
      const sy = 544 + i * 62;
      const color = sc.tone === 'bull' ? '#C81E1E' : sc.tone === 'bear' ? '#0E7C5A' : '#475569';
      const fillW = Math.max(6, Math.round((sc.probability / 100) * 480));
      return `
        <g>
          <text x="636" y="${sy}" font-family="${FONT_SANS}" font-size="13" font-weight="600" fill="${color}">${escapeXml(sc.name)}</text>
          <text x="1116" y="${sy}" text-anchor="end" font-family="${FONT_MONO}" font-size="14" font-weight="700" fill="#0F172A">${sc.probability}%</text>
          <rect x="636" y="${sy + 8}" width="480" height="9" rx="3" fill="#F1F5F9"/>
          <rect x="636" y="${sy + 8}" width="${fillW}" height="9" rx="3" fill="${color}"/>
          <text x="636" y="${sy + 33}" font-family="${FONT_SANS}" font-size="11" fill="#64748B">${escapeXml(sc.trigger.slice(0, 38))}</text>
        </g>
      `;
    })
    .join('\n');

  return addWatermarkOverlay(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
  <rect width="1200" height="800" fill="#F5F6F8"/>

  <!-- Top Header Band -->
  <rect width="1200" height="94" fill="#0F172A"/>
  <text x="44" y="32" font-family="${FONT_SANS}" font-size="22" font-weight="700" fill="#FFFFFF">市场综合情绪拆解与连板天梯 · 收评</text>
  <text x="44" y="56" font-family="${FONT_SANS}" font-size="12" font-weight="500" fill="#FDE68A">版权所有，禁止转载，分析源于：深度思考</text>
  <text x="44" y="78" font-family="${FONT_SANS}" font-size="12" fill="#94A3B8">数据来源：同花顺</text>
  <text x="1156" y="44" text-anchor="end" font-family="${FONT_MONO}" font-size="22" font-weight="700" fill="${sColor === '#D97706' ? '#FBBF24' : '#F87171'}">${marketSentiment.score} 分</text>
  <text x="1156" y="70" text-anchor="end" font-family="${FONT_SANS}" font-size="12" fill="#CBD5E1">${escapeXml(marketSentiment.label)}${payload.decisionInsights?.emotionCycle ? ` · 周期:${escapeXml(payload.decisionInsights.emotionCycle.phaseLabel)}` : ''} · ${escapeXml(tradeDate)}</text>

  <!-- Card Top Left: 5-Factor Breakdown -->
  <rect x="44" y="108" width="532" height="356" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="72" y="142" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">市场综合情绪五维拆解</text>
  <text x="72" y="162" font-family="${FONT_SANS}" font-size="11.5" fill="#64748B">综合 ${marketSentiment.score} 分（${escapeXml(marketSentiment.label)}）${payload.decisionInsights?.moneyEffect ? ` · 赚钱效应 ${payload.decisionInsights.moneyEffect.score}分${payload.decisionInsights.moneyEffect.avgPromotionRatePct !== null ? ` · 晋级 ${payload.decisionInsights.moneyEffect.avgPromotionRatePct.toFixed(1)}%` : ''}` : ''}</text>
  <line x1="72" y1="172" x2="532" y2="172" stroke="#F1F5F9" stroke-width="1"/>
  ${factorBars}

  <!-- Card Top Right: Consecutive Limit-Up Ladder -->
  <rect x="608" y="108" width="548" height="356" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="636" y="142" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">近 8 个交易日连板天梯</text>
  <text x="636" y="162" font-family="${FONT_SANS}" font-size="11.5" fill="#64748B">${payload.decisionInsights?.smartMoney ? `龙虎榜：${escapeXml(payload.decisionInsights.smartMoney.overallLabel)}（机构${payload.decisionInsights.smartMoney.totalOrgNetWan >= 0 ? '+' : ''}${(payload.decisionInsights.smartMoney.totalOrgNetWan / 10000).toFixed(1)}亿 / 游资${payload.decisionInsights.smartMoney.totalHotMoneyNetWan >= 0 ? '+' : ''}${(payload.decisionInsights.smartMoney.totalHotMoneyNetWan / 10000).toFixed(1)}亿）` : '追踪短线接力高度与梯队断层风险'}</text>
  <text x="1128" y="144" text-anchor="end" font-family="${FONT_MONO}" font-size="13" font-weight="600" fill="#0F172A">最高 ${marketSentiment.maxBoardHeight} 板</text>
  <line x1="636" y1="${chartBaseY}" x2="1128" y2="${chartBaseY}" stroke="#CBD5E1" stroke-width="1"/>
  ${ladderCols}
  <!-- Legend -->
  <rect x="896" y="438" width="10" height="10" fill="#F87171"/>
  <text x="912" y="447" font-family="${FONT_SANS}" font-size="11" fill="#475569">2板</text>
  <rect x="952" y="438" width="10" height="10" fill="#DC2626"/>
  <text x="968" y="447" font-family="${FONT_SANS}" font-size="11" fill="#475569">3板</text>
  <rect x="1008" y="438" width="10" height="10" fill="#991B1B"/>
  <text x="1024" y="447" font-family="${FONT_SANS}" font-size="11" fill="#475569">4板及以上</text>
  <text x="636" y="447" font-family="${FONT_SANS}" font-size="11" fill="#64748B">高标：${escapeXml(ladder[0]?.highBoardNames.slice(0, 2).map(maskHighBoardLabel).join('、') || '首板主导')} · 炸板回落 ${payload.limitBreakSummary.avgDrawdownPct.toFixed(1)}%</text>

  <!-- Card Bottom Left: 8-Index Sentiment Horizontal Bars -->
  <rect x="44" y="488" width="532" height="258" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="72" y="518" font-family="${FONT_SANS}" font-size="15" font-weight="700" fill="#0F172A">八大指数情绪温度对比</text>
  ${idxBars}

  <!-- Card Bottom Right: Tomorrow Forecast Scenarios -->
  <rect x="608" y="488" width="548" height="258" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="636" y="518" font-family="${FONT_SANS}" font-size="15" font-weight="700" fill="#0F172A">明日行情三情景概率推演（${escapeXml(forecast.overallBias)}）</text>
  ${scenRows}

  <!-- Footer -->
  <text x="44" y="776" font-family="${FONT_SANS}" font-size="11.5" font-weight="500" fill="#64748B">A股收盘分析系统引擎，仅供参考，不提供任何建议</text>
  <text x="1156" y="776" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">CARD 02 / SENTIMENT &amp; LADDER</text>
</svg>`);
}

function categoryBadgeStyle(category: string): { bg: string; border: string; text: string } {
  switch (category) {
    case 'strong_main':
      return { bg: '#FEF2F2', border: '#FECACA', text: '#C81E1E' };
    case 'active_rotation':
      return { bg: '#FFFBEB', border: '#FDE68A', text: '#B45309' };
    case 'defensive_dip':
      return { bg: '#EFF6FF', border: '#BFDBFE', text: '#1D4ED8' };
    default:
      return { bg: '#F0FDF4', border: '#BBF7D0', text: '#0E7C5A' };
  }
}

/**
 * Card 3: 行业板块五维量化评分图 (1200 x 880)
 * Top 10 sectors with 5-factor stacked bars (动量25/承接20/流动性20/催化20/资金15) + bottom 4 risk-avoidance strip
 */
export function buildSectorsCardSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, sectors } = payload;
  const top10 = sectors.slice(0, 10);
  const weak4 = sectors.slice(-4).reverse();

  const barMaxW = 320; // 100 max pts => 3.2px / pt
  const pxPerPt = barMaxW / 100;

  const rows = top10
    .map((s, i) => {
      const y = 186 + i * 50;
      const zebra = i % 2 === 1 ? `<rect x="56" y="${y - 4}" width="1088" height="48" rx="4" fill="#F8FAFC"/>` : '';
      const badge = categoryBadgeStyle(s.category);
      const sign = s.pctChange >= 0 ? '+' : '';
      const pColor = pctColor(s.pctChange);
      const scoreColor = s.score >= 60 ? '#C81E1E' : s.score >= 40 ? '#D97706' : '#0E7C5A';

      const f = s.factors;
      const segs = [
        { v: Math.max(0, f.momentum), c: '#DC2626' },
        { v: Math.max(0, f.support), c: '#EA580C' },
        { v: Math.max(0, f.liquidity), c: '#2563EB' },
        { v: Math.max(0, f.catalyst), c: '#7C3AED' },
        { v: Math.max(0, f.capital), c: '#0E7C5A' },
      ];
      let bx = 456;
      const barRects = segs
        .map((seg) => {
          const w = Number((seg.v * pxPerPt).toFixed(1));
          if (w <= 0) return '';
          const rect = `<rect x="${bx.toFixed(1)}" y="${y + 8}" width="${w}" height="12" fill="${seg.c}"/>`;
          bx += w;
          return rect;
        })
        .join('');

      const focusText = s.focusStocks.length > 0
        ? s.focusStocks.slice(0, 2).map((fs) => maskStockName(fs.name)).join('、')
        : '—';

      const rankBg = i < 3 ? '#C81E1E' : '#334155';
      const displayName = s.name.length > 6 ? `${s.name.slice(0, 6)}…` : s.name;

      return `
        <g>
          ${zebra}
          <rect x="68" y="${y + 9}" width="22" height="22" rx="4" fill="${rankBg}"/>
          <text x="79" y="${y + 24}" text-anchor="middle" font-family="${FONT_MONO}" font-size="11.5" font-weight="700" fill="#FFFFFF">${i + 1}</text>
          <text x="100" y="${y + 25}" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#0F172A">${escapeXml(displayName)}</text>
          <rect x="218" y="${y + 9}" width="64" height="22" rx="4" fill="${badge.bg}" stroke="${badge.border}" stroke-width="1"/>
          <text x="250" y="${y + 24}" text-anchor="middle" font-family="${FONT_SANS}" font-size="11" font-weight="600" fill="${badge.text}">${escapeXml(s.categoryLabel)}</text>
          <text x="352" y="${y + 25}" text-anchor="end" font-family="${FONT_MONO}" font-size="13" font-weight="600" fill="${pColor}">${sign}${s.pctChange.toFixed(2)}%</text>
          <text x="434" y="${y + 25}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" fill="#334155">${s.turnoverYi.toFixed(0)}亿</text>
          <rect x="456" y="${y + 8}" width="${barMaxW}" height="12" rx="2" fill="#E2E8F0"/>
          ${barRects}
          <text x="456" y="${y + 35}" font-family="${FONT_MONO}" font-size="10.5" fill="#475569">动${Math.round(f.momentum)}  承${Math.round(f.support)}  流${Math.round(f.liquidity)}  催${Math.round(f.catalyst)}  资${Math.round(f.capital)}</text>
          <text x="842" y="${y + 25}" text-anchor="end" font-family="${FONT_MONO}" font-size="12.5" font-weight="600" fill="#334155">${s.limitUpMatches}家</text>
          <text x="920" y="${y + 26}" text-anchor="end" font-family="${FONT_MONO}" font-size="16" font-weight="700" fill="${scoreColor}">${s.score}分</text>
          <text x="944" y="${y + 25}" font-family="${FONT_SANS}" font-size="12.5" font-weight="500" fill="#334155">${escapeXml(focusText)}</text>
        </g>
      `;
    })
    .join('\n');

  const weakChips = weak4
    .map((s, i) => {
      const wx = 192 + i * 240;
      const displayName = s.name.length > 6 ? `${s.name.slice(0, 6)}…` : s.name;
      return `
        <g>
          <rect x="${wx}" y="758" width="226" height="48" rx="6" fill="#F0FDF4" stroke="#BBF7D0" stroke-width="1"/>
          <text x="${wx + 12}" y="779" font-family="${FONT_SANS}" font-size="13" font-weight="600" fill="#0F172A">${escapeXml(displayName)}</text>
          <text x="${wx + 214}" y="779" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" font-weight="700" fill="#0E7C5A">${s.score}分</text>
          <text x="${wx + 12}" y="796" font-family="${FONT_MONO}" font-size="11" fill="#166534">${s.pctChange.toFixed(2)}% · 额${s.turnoverYi.toFixed(0)}亿 · ${escapeXml(s.categoryLabel)}</text>
        </g>
      `;
    })
    .join('\n');

  return addWatermarkOverlay(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="880" viewBox="0 0 1200 880">
  <rect width="1200" height="880" fill="#F5F6F8"/>

  <!-- Top Header Band -->
  <rect width="1200" height="94" fill="#0F172A"/>
  <text x="44" y="32" font-family="${FONT_SANS}" font-size="22" font-weight="700" fill="#FFFFFF">行业板块五维评分 · 收评</text>
  <text x="44" y="56" font-family="${FONT_SANS}" font-size="12" font-weight="500" fill="#FDE68A">版权所有，禁止转载，分析源于：深度思考</text>
  <text x="44" y="78" font-family="${FONT_SANS}" font-size="12" fill="#94A3B8">数据来源：同花顺</text>
  <text x="1156" y="44" text-anchor="end" font-family="${FONT_MONO}" font-size="18" font-weight="600" fill="#FFFFFF">${escapeXml(tradeDate)}</text>
  <text x="1156" y="70" text-anchor="end" font-family="${FONT_SANS}" font-size="12" fill="#CBD5E1">共评估 ${sectors.length} 个行业板块${payload.decisionInsights?.sectorRotation?.crowdedSectors?.[0] ? ` · 拥挤观察:${escapeXml(payload.decisionInsights.sectorRotation.crowdedSectors[0])}` : ''}</text>

  <!-- Main Card: Top 10 Ranked Sectors -->
  <rect x="44" y="104" width="1112" height="614" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="136" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">行业板块综合评分 TOP 10（含五维因子拆解）</text>

  <!-- 5-Factor Legend -->
  <rect x="756" y="125" width="10" height="10" rx="2" fill="#DC2626"/>
  <text x="771" y="134" font-family="${FONT_SANS}" font-size="11" fill="#475569">动量25</text>
  <rect x="826" y="125" width="10" height="10" rx="2" fill="#EA580C"/>
  <text x="841" y="134" font-family="${FONT_SANS}" font-size="11" fill="#475569">承接20</text>
  <rect x="896" y="125" width="10" height="10" rx="2" fill="#2563EB"/>
  <text x="911" y="134" font-family="${FONT_SANS}" font-size="11" fill="#475569">流动20</text>
  <rect x="966" y="125" width="10" height="10" rx="2" fill="#7C3AED"/>
  <text x="981" y="134" font-family="${FONT_SANS}" font-size="11" fill="#475569">催化20</text>
  <rect x="1036" y="125" width="10" height="10" rx="2" fill="#0E7C5A"/>
  <text x="1051" y="134" font-family="${FONT_SANS}" font-size="11" fill="#475569">资金15</text>

  <!-- Column Headers -->
  <line x1="68" y1="150" x2="1132" y2="150" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="170" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">排名 / 板块名称</text>
  <text x="250" y="170" text-anchor="middle" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">状态定位</text>
  <text x="352" y="170" text-anchor="end" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">涨跌幅</text>
  <text x="434" y="170" text-anchor="end" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">成交额</text>
  <text x="456" y="170" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">五维评分构成（满分 100）</text>
  <text x="842" y="170" text-anchor="end" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">涨停</text>
  <text x="920" y="170" text-anchor="end" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">总分</text>
  <text x="944" y="170" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">关注个股锚点</text>
  <line x1="68" y1="178" x2="1132" y2="178" stroke="#E2E8F0" stroke-width="1"/>

  ${rows}

  <!-- Bottom Strip: Risk Avoidance Sectors -->
  <rect x="44" y="738" width="1112" height="88" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="778" font-family="${FONT_SANS}" font-size="13.5" font-weight="700" fill="#0E7C5A">弱势回避板块</text>
  <text x="68" y="797" font-family="${FONT_SANS}" font-size="11" fill="#94A3B8">综合评分靠后 TOP 4</text>
  ${weakChips}

  <!-- Footer -->
  <text x="44" y="854" font-family="${FONT_SANS}" font-size="11.5" font-weight="500" fill="#64748B">A股收盘分析系统引擎，仅供参考，不提供任何建议</text>
  <text x="1156" y="854" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">CARD 03 / SECTORS</text>
</svg>`);
}

/**
 * Card 4: 概念题材热度与炸板大面监控图 (1200 x 880)
 * Top 8 concepts + limit-break pool & big-loss risk warning + anomaly catalyst keywords TOP 6
 * All individual stock names are masked at the last two characters for group-push compliance.
 */
export function buildConceptsCardSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, concepts, limitBreakPool, limitBreakSummary, anomalyKeywords } = payload;
  const top8 = concepts.slice(0, 8);
  const topBreaks = limitBreakPool.slice(0, 5);
  const topKeywords = anomalyKeywords.slice(0, 6);

  const maxConceptScore = Math.max(...top8.map((c) => c.score), 100);
  const conceptRows =
    top8.length === 0
      ? `<text x="600" y="310" text-anchor="middle" font-family="${FONT_SANS}" font-size="13" fill="#94A3B8">今日暂无有效概念题材指数数据</text>`
      : top8
          .map((c, i) => {
            const y = 178 + i * 42;
            const zebra =
              i % 2 === 1
                ? `<rect x="56" y="${y - 4}" width="1088" height="40" rx="4" fill="#F8FAFC"/>`
                : '';
            const sign = c.pctChange >= 0 ? '+' : '';
            const pColor = pctColor(c.pctChange);
            const scoreColor = c.score >= 60 ? '#C81E1E' : c.score >= 40 ? '#D97706' : '#0E7C5A';
            const rankBg = i < 3 ? '#C81E1E' : '#334155';
            const displayName = c.name.length > 10 ? `${c.name.slice(0, 10)}…` : c.name;
            const barMaxW = 132;
            const barW = Math.max(6, Math.round((Math.max(0, c.score) / maxConceptScore) * barMaxW));
            const lhbWan = c.lhbNetWan;
            const lhbText =
              Math.abs(lhbWan) >= 10000
                ? `${lhbWan >= 0 ? '+' : ''}${(lhbWan / 10000).toFixed(2)}亿`
                : `${lhbWan >= 0 ? '+' : ''}${Math.round(lhbWan)}万`;
            const lhbColor = lhbWan > 0 ? '#C81E1E' : lhbWan < 0 ? '#0E7C5A' : '#64748B';
            const kwText =
              c.anomalyKeywords.length > 0 ? c.anomalyKeywords.slice(0, 2).join(' · ') : '—';
            const focusText =
              c.focusStocks.length > 0
                ? c.focusStocks.slice(0, 2).map((n) => maskStockName(n)).join('、')
                : '—';

            return `
              <g>
                ${zebra}
                <rect x="68" y="${y + 5}" width="22" height="22" rx="4" fill="${rankBg}"/>
                <text x="79" y="${y + 20}" text-anchor="middle" font-family="${FONT_MONO}" font-size="11.5" font-weight="700" fill="#FFFFFF">${i + 1}</text>
                <text x="100" y="${y + 21}" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#0F172A">${escapeXml(displayName)}</text>
                <text x="312" y="${y + 21}" text-anchor="end" font-family="${FONT_MONO}" font-size="13" font-weight="600" fill="${pColor}">${sign}${c.pctChange.toFixed(2)}%</text>
                <text x="392" y="${y + 21}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" fill="#334155">${c.turnoverYi.toFixed(0)}亿</text>
                <text x="458" y="${y + 21}" text-anchor="end" font-family="${FONT_MONO}" font-size="12.5" font-weight="600" fill="#334155">${c.limitUpMatches}家</text>
                <text x="556" y="${y + 21}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" fill="${lhbColor}">${escapeXml(lhbText)}</text>
                <text x="576" y="${y + 21}" font-family="${FONT_SANS}" font-size="11" fill="#475569">${escapeXml(kwText.length > 14 ? `${kwText.slice(0, 14)}…` : kwText)}</text>
                <rect x="744" y="${y + 11}" width="${barMaxW}" height="10" rx="2" fill="#E2E8F0"/>
                <rect x="744" y="${y + 11}" width="${barW}" height="10" rx="2" fill="${scoreColor}"/>
                <text x="932" y="${y + 21}" text-anchor="end" font-family="${FONT_MONO}" font-size="14" font-weight="700" fill="${scoreColor}">${c.score}分</text>
                <text x="954" y="${y + 21}" font-family="${FONT_SANS}" font-size="12" fill="#334155">${escapeXml(focusText)}</text>
              </g>
            `;
          })
          .join('\n');

  const riskBadge =
    limitBreakSummary.riskLevel === 'severe'
      ? { bg: '#FEF2F2', border: '#FECACA', text: '#991B1B' }
      : limitBreakSummary.riskLevel === 'caution'
        ? { bg: '#FFFBEB', border: '#FDE68A', text: '#B45309' }
        : { bg: '#F0FDF4', border: '#BBF7D0', text: '#0E7C5A' };

  const breakRows =
    topBreaks.length === 0
      ? `<text x="348" y="756" text-anchor="middle" font-family="${FONT_SANS}" font-size="12" fill="#94A3B8">今日暂无炸板个股明细</text>`
      : topBreaks
          .map((b, i) => {
            const by = 674 + i * 28;
            const zebra =
              i % 2 === 1
                ? `<rect x="64" y="${by - 15}" width="568" height="26" rx="3" fill="#F8FAFC"/>`
                : '';
            const sign = b.pctChange >= 0 ? '+' : '';
            const pColor = pctColor(b.pctChange);
            const masked = maskStockName(b.name);
            return `
              <g>
                ${zebra}
                <text x="74" y="${by + 2}" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#0F172A">${escapeXml(masked)}</text>
                <text x="200" y="${by + 2}" font-family="${FONT_MONO}" font-size="10.5" fill="#94A3B8">${escapeXml(b.thscode)}</text>
                <text x="364" y="${by + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" font-weight="600" fill="${pColor}">${sign}${b.pctChange.toFixed(2)}%</text>
                <text x="454" y="${by + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" font-weight="600" fill="#0E7C5A">-${b.drawdownFromLimitPct.toFixed(1)}%</text>
                <text x="530" y="${by + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" fill="#334155">${b.openTimes}次</text>
                <text x="620" y="${by + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" fill="#64748B">${b.turnoverRatioPct.toFixed(1)}%</text>
              </g>
            `;
          })
          .join('\n');

  const maxKwCount = Math.max(...topKeywords.map((k) => k.count), 1);
  const kwRows =
    topKeywords.length === 0
      ? `<text x="908" y="698" text-anchor="middle" font-family="${FONT_SANS}" font-size="12" fill="#94A3B8">今日暂无异动催化热词</text>`
      : topKeywords
          .map((k, i) => {
            const ky = 594 + i * 37;
            const barMaxW = 190;
            const barW = Math.max(8, Math.round((k.count / maxKwCount) * barMaxW));
            const maskedSamples = k.sampleStocks
              .slice(0, 2)
              .map((s) => maskStockName(s))
              .join('、');
            const labelText = k.keyword.length > 8 ? `${k.keyword.slice(0, 8)}…` : k.keyword;
            return `
              <g>
                <text x="700" y="${ky}" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#0F172A">${escapeXml(labelText)}</text>
                <rect x="822" y="${ky - 10}" width="${barMaxW}" height="10" rx="2" fill="#F1F5F9"/>
                <rect x="822" y="${ky - 10}" width="${barW}" height="10" rx="2" fill="${i < 2 ? '#C81E1E' : '#475569'}"/>
                <text x="1126" y="${ky}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" font-weight="600" fill="#334155">${k.count}家</text>
                <text x="700" y="${ky + 16}" font-family="${FONT_SANS}" font-size="10.5" fill="#64748B">${escapeXml(k.sampleTag || '异动催化')} · ${escapeXml(maskedSamples || '—')}</text>
              </g>
            `;
          })
          .join('\n');

  return addWatermarkOverlay(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="880" viewBox="0 0 1200 880">
  <rect width="1200" height="880" fill="#F5F6F8"/>

  <!-- Top Header Band -->
  <rect width="1200" height="94" fill="#0F172A"/>
  <text x="44" y="32" font-family="${FONT_SANS}" font-size="22" font-weight="700" fill="#FFFFFF">概念题材热度与炸板大面监控 · 收评</text>
  <text x="44" y="56" font-family="${FONT_SANS}" font-size="12" font-weight="500" fill="#FDE68A">版权所有，禁止转载，分析源于：深度思考</text>
  <text x="44" y="78" font-family="${FONT_SANS}" font-size="12" fill="#94A3B8">数据来源：同花顺</text>
  <text x="1156" y="44" text-anchor="end" font-family="${FONT_MONO}" font-size="18" font-weight="600" fill="#FFFFFF">${escapeXml(tradeDate)}</text>
  <text x="1156" y="70" text-anchor="end" font-family="${FONT_SANS}" font-size="12" fill="#CBD5E1">炸板评级：${escapeXml(limitBreakSummary.riskLabel)} · 共 ${concepts.length} 个热点概念</text>

  <!-- Main Card: Top 8 Concepts -->
  <rect x="44" y="104" width="1112" height="416" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="135" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">同花顺热点概念题材综合评分 TOP 8（含涨停反查与异动热词）</text>
  <text x="1132" y="135" text-anchor="end" font-family="${FONT_SANS}" font-size="11.5" fill="#64748B">已剔除融资融券/沪深股通等泛化概念</text>

  <line x1="68" y1="148" x2="1132" y2="148" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="166" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">排名 / 概念名称</text>
  <text x="312" y="166" text-anchor="end" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">涨跌幅</text>
  <text x="392" y="166" text-anchor="end" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">成交额</text>
  <text x="458" y="166" text-anchor="end" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">涨停共振</text>
  <text x="556" y="166" text-anchor="end" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">龙虎净额</text>
  <text x="576" y="166" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">异动催化词</text>
  <text x="744" y="166" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">热度评分条</text>
  <text x="932" y="166" text-anchor="end" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">总分</text>
  <text x="954" y="166" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">前排锚点(脱敏)</text>
  <line x1="68" y1="173" x2="1132" y2="173" stroke="#E2E8F0" stroke-width="1"/>
  ${conceptRows}

  <!-- Bottom Left Card: Limit Break Pool & Big-Loss Warning -->
  <rect x="44" y="540" width="608" height="290" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="570" font-family="${FONT_SANS}" font-size="15.5" font-weight="700" fill="#0F172A">炸板池明细与“大面率”预警</text>
  <rect x="546" y="553" width="84" height="24" rx="4" fill="${riskBadge.bg}" stroke="${riskBadge.border}" stroke-width="1"/>
  <text x="588" y="569" text-anchor="middle" font-family="${FONT_SANS}" font-size="11.5" font-weight="700" fill="${riskBadge.text}">${escapeXml(limitBreakSummary.riskLabel)}</text>

  <!-- 4 Summary KPI Boxes -->
  <rect x="64" y="586" width="134" height="50" rx="6" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
  <text x="76" y="604" font-family="${FONT_SANS}" font-size="10.5" fill="#64748B">炸板家数</text>
  <text x="76" y="627" font-family="${FONT_MONO}" font-size="18" font-weight="700" fill="#0F172A">${limitBreakSummary.count} 家</text>

  <rect x="208" y="586" width="134" height="50" rx="6" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
  <text x="220" y="604" font-family="${FONT_SANS}" font-size="10.5" fill="#64748B">炸板率</text>
  <text x="220" y="627" font-family="${FONT_MONO}" font-size="18" font-weight="700" fill="${limitBreakSummary.brokenRatePct >= 30 ? '#C81E1E' : '#0F172A'}">${limitBreakSummary.brokenRatePct.toFixed(1)}%</text>

  <rect x="352" y="586" width="134" height="50" rx="6" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
  <text x="364" y="604" font-family="${FONT_SANS}" font-size="10.5" fill="#64748B">距涨停均回落</text>
  <text x="364" y="627" font-family="${FONT_MONO}" font-size="18" font-weight="700" fill="#0E7C5A">-${limitBreakSummary.avgDrawdownPct.toFixed(1)}%</text>

  <rect x="496" y="586" width="134" height="50" rx="6" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
  <text x="508" y="604" font-family="${FONT_SANS}" font-size="10.5" fill="#64748B">大面家数(&lt;2%)</text>
  <text x="508" y="627" font-family="${FONT_MONO}" font-size="18" font-weight="700" fill="${limitBreakSummary.bigLossCount >= 5 ? '#C81E1E' : '#0F172A'}">${limitBreakSummary.bigLossCount} 家</text>

  <!-- Break Pool Mini Table -->
  <text x="74" y="654" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">股票(脱敏)</text>
  <text x="364" y="654" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">收盘涨幅</text>
  <text x="454" y="654" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">回落幅度</text>
  <text x="530" y="654" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">炸板</text>
  <text x="620" y="654" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">换手率</text>
  <line x1="64" y1="659" x2="632" y2="659" stroke="#E2E8F0" stroke-width="1"/>
  ${breakRows}
  <text x="68" y="817" font-family="${FONT_SANS}" font-size="10.5" fill="#64748B">${escapeXml(limitBreakSummary.note)}</text>

  <!-- Bottom Right Card: Anomaly Keywords TOP 6 -->
  <rect x="676" y="540" width="480" height="290" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="700" y="570" font-family="${FONT_SANS}" font-size="15.5" font-weight="700" fill="#0F172A">今日个股异动催化热词 TOP 6</text>
  <line x1="700" y1="579" x2="1132" y2="579" stroke="#F1F5F9" stroke-width="1"/>
  ${kwRows}

  <!-- Footer -->
  <text x="44" y="854" font-family="${FONT_SANS}" font-size="11.5" font-weight="500" fill="#64748B">A股收盘分析系统引擎，仅供参考，不提供任何建议</text>
  <text x="1156" y="854" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">CARD 04 / CONCEPTS &amp; BREAKS</text>
</svg>`);
}

/**
 * Card 5: 顶底量化定位与阶梯仓位分布图 (1200 x 880)
 * Upper-left: primary index (上证指数) price channel (Close, MA20, MA60, Bollinger Bands, anchors)
 * Upper-right: 5-zone stepwise position distribution ladder (exact point ranges & target %)
 * Bottom: 8 core indices top/bottom temperature, RSI14, price percentile, buy/trim anchors & suggested band
 */
export function buildPositionsCardSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, topBottom } = payload;
  const primary =
    topBottom.indices.find((i) => i.thscode === topBottom.primaryIndexCode) || topBottom.indices[0];

  const stageColor = (risk: number) =>
    risk <= 24 ? '#065F46' : risk <= 42 ? '#0E7C5A' : risk <= 60 ? '#B45309' : risk <= 77 ? '#C81E1E' : '#991B1B';

  const zoneColor = (tone: string) => {
    switch (tone) {
      case 'buy_strong':
        return '#065F46';
      case 'buy':
        return '#0E7C5A';
      case 'hold':
        return '#64748B';
      case 'trim':
        return '#D97706';
      default:
        return '#C81E1E';
    }
  };

  // Price channel SVG geometry inside left card (x: 44..648, y: 104..496)
  let chartSvg = `<text x="346" y="310" text-anchor="middle" font-family="${FONT_SANS}" font-size="13" fill="#94A3B8">历史日线数据不足</text>`;
  if (primary && primary.historySeries.length >= 2) {
    const s = primary.historySeries;
    const cx0 = 104;
    const cy0 = 184;
    const cw = 468;
    const ch = 178;
    const volTop = 374;
    const volH = 44;
    const volBottom = volTop + volH;
    const vals: number[] = [primary.bottomAnchor, primary.topAnchor];
    for (const pt of s) {
      vals.push(pt.close);
      if (pt.bollUpper !== null) vals.push(pt.bollUpper);
      if (pt.bollLower !== null) vals.push(pt.bollLower);
      if (pt.ma60 !== null) vals.push(pt.ma60);
    }
    const rMin = Math.min(...vals);
    const rMax = Math.max(...vals);
    const pad = (rMax - rMin || 1) * 0.08;
    const minY = rMin - pad;
    const maxY = rMax + pad;
    const span = maxY - minY || 1;
    const xOf = (i: number) => cx0 + (i / (s.length - 1)) * cw;
    const yOf = (v: number) => cy0 + (1 - (v - minY) / span) * ch;
    const maxVol = Math.max(...s.map((pt) => Math.max(pt.turnoverYi || 0, pt.volMa20Yi || 0)), 1);
    const yVol = (v: number) => volBottom - (Math.max(0, v) / (maxVol * 1.12)) * volH;
    const barW = Math.max(2, Math.min(6, (cw / s.length) * 0.68));

    const gridLines = [0, 0.25, 0.5, 0.75, 1]
      .map((t) => {
        const val = minY + span * t;
        const py = yOf(val);
        return `
          <line x1="${cx0}" y1="${py.toFixed(1)}" x2="${cx0 + cw}" y2="${py.toFixed(1)}" stroke="#F1F5F9" stroke-width="1"/>
          <text x="${cx0 - 8}" y="${(py + 4).toFixed(1)}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="#94A3B8">${val.toFixed(0)}</text>
        `;
      })
      .join('');

    const bbIdx = s
      .map((pt, i) => (pt.bollUpper !== null && pt.bollLower !== null ? i : -1))
      .filter((i) => i >= 0);
    let bbArea = '';
    if (bbIdx.length >= 2) {
      const up = bbIdx.map((i) => `${xOf(i).toFixed(1)},${yOf(s[i].bollUpper!).toFixed(1)}`);
      const dn = [...bbIdx].reverse().map((i) => `${xOf(i).toFixed(1)},${yOf(s[i].bollLower!).toFixed(1)}`);
      bbArea = `<path d="M ${up.join(' L ')} L ${dn.join(' L ')} Z" fill="#3B82F6" fill-opacity="0.10"/>`;
    }

    const buildLine = (getter: (pt: (typeof s)[number]) => number | null, yFn: (v: number) => number = yOf) => {
      const parts: string[] = [];
      s.forEach((pt, i) => {
        const v = getter(pt);
        if (v !== null) parts.push(`${parts.length === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)},${yFn(v).toFixed(1)}`);
      });
      return parts.join(' ');
    };

    const volBars = s
      .map((pt, i) => {
        const bx = xOf(i) - barW / 2;
        const by = yVol(pt.turnoverYi || 0);
        const bh = Math.max(1.5, volBottom - by);
        return `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" fill="${pt.isUp ? '#C81E1E' : '#0E7C5A'}" fill-opacity="0.62"/>`;
      })
      .join('');
    const volMa20Path = buildLine((pt) => pt.volMa20Yi, yVol);

    const topY = yOf(primary.topAnchor);
    const botY = yOf(primary.bottomAnchor);
    const lastX = xOf(s.length - 1);
    const lastY = yOf(primary.lastPrice);
    const labelY = Math.abs(lastY - topY) < 14 ? lastY + 15 : Math.abs(lastY - botY) < 14 ? lastY - 8 : lastY + 4;

    const xTicks = [0, Math.floor((s.length - 1) / 3), Math.floor(((s.length - 1) * 2) / 3), s.length - 1]
      .map(
        (idx) =>
          `<text x="${xOf(idx).toFixed(1)}" y="${volBottom + 16}" text-anchor="${idx === 0 ? 'start' : idx === s.length - 1 ? 'end' : 'middle'}" font-family="${FONT_MONO}" font-size="10.5" fill="#94A3B8">${escapeXml(s[idx].date.slice(5))}</text>`
      )
      .join('');

    chartSvg = `
      ${gridLines}
      ${bbArea}
      <line x1="${cx0}" y1="${topY.toFixed(1)}" x2="${cx0 + cw}" y2="${topY.toFixed(1)}" stroke="#C81E1E" stroke-width="1.3" stroke-dasharray="5 4"/>
      <text x="${cx0 + cw + 6}" y="${(topY + 4).toFixed(1)}" font-family="${FONT_MONO}" font-size="10.5" font-weight="600" fill="#C81E1E">减仓 ${primary.topAnchor}</text>
      <line x1="${cx0}" y1="${botY.toFixed(1)}" x2="${cx0 + cw}" y2="${botY.toFixed(1)}" stroke="#0E7C5A" stroke-width="1.3" stroke-dasharray="5 4"/>
      <text x="${cx0 + cw + 6}" y="${(botY + 4).toFixed(1)}" font-family="${FONT_MONO}" font-size="10.5" font-weight="600" fill="#0E7C5A">低吸 ${primary.bottomAnchor}</text>
      ${buildLine((pt) => pt.ma60) ? `<path d="${buildLine((pt) => pt.ma60)}" fill="none" stroke="#64748B" stroke-width="1.4" stroke-dasharray="4 3"/>` : ''}
      ${buildLine((pt) => pt.ma20) ? `<path d="${buildLine((pt) => pt.ma20)}" fill="none" stroke="#D97706" stroke-width="1.7"/>` : ''}
      <path d="${buildLine((pt) => pt.close)}" fill="none" stroke="#0F172A" stroke-width="2.2" stroke-linejoin="round"/>
      <circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="4.5" fill="#C81E1E" stroke="#FFFFFF" stroke-width="1.5"/>
      <text x="${(lastX + 7).toFixed(1)}" y="${labelY.toFixed(1)}" font-family="${FONT_MONO}" font-size="10.5" font-weight="700" fill="#0F172A">现 ${primary.lastPrice.toFixed(0)}</text>
      <line x1="${cx0}" y1="${volTop - 2}" x2="${cx0 + cw}" y2="${volTop - 2}" stroke="#E2E8F0" stroke-width="1"/>
      <text x="${cx0 - 8}" y="${volTop + 10}" text-anchor="end" font-family="${FONT_MONO}" font-size="9.5" fill="#94A3B8">${maxVol.toFixed(0)}亿</text>
      <text x="${cx0 - 8}" y="${volBottom}" text-anchor="end" font-family="${FONT_MONO}" font-size="9.5" fill="#94A3B8">0</text>
      ${volBars}
      ${volMa20Path ? `<path d="${volMa20Path}" fill="none" stroke="#334155" stroke-width="1.25" stroke-dasharray="3 2"/>` : ''}
      <line x1="${cx0}" y1="${volBottom}" x2="${cx0 + cw}" y2="${volBottom}" stroke="#CBD5E1" stroke-width="1"/>
      <text x="${cx0 + cw + 6}" y="${volTop + 16}" font-family="${FONT_MONO}" font-size="10" font-weight="600" fill="#334155">量比 ${primary.technicals.volRatioToday.toFixed(2)}</text>
      <text x="${cx0 + cw + 6}" y="${volTop + 31}" font-family="${FONT_SANS}" font-size="10" fill="#64748B">${escapeXml(primary.technicals.volumePriceLabel)}</text>
      ${xTicks}
    `;
  }

  // Right card: 5-zone stepwise position ladder (x: 672..1156, y: 104..496)
  const ladderRows = (primary?.zones || [])
    .map((z, i) => {
      const zy = 166 + i * 58;
      const barMaxW = 360;
      const fillW = Math.max(8, Math.round((z.targetTotalPct / 100) * barMaxW));
      const c = zoneColor(z.tone);
      const stroke = z.isCurrent ? '#0F172A' : '#E2E8F0';
      const sw = z.isCurrent ? 1.8 : 1;
      const bg = z.isCurrent ? '#F8FAFC' : '#FFFFFF';
      const deltaStr =
        z.stepActionPct === 0 ? z.actionLabel : `${z.actionLabel} (${z.stepActionPct > 0 ? '+' : ''}${z.stepActionPct}%)`;
      const curTag = z.isCurrent
        ? `<rect x="242" y="${zy + 6}" width="54" height="17" rx="3" fill="#0F172A"/><text x="269" y="${zy + 18}" text-anchor="middle" font-family="${FONT_SANS}" font-size="10" font-weight="600" fill="#FFFFFF">当前所在</text>`
        : '';
      return `
        <g>
          <rect x="692" y="${zy}" width="444" height="49" rx="6" fill="${bg}" stroke="${stroke}" stroke-width="${sw}"/>
          <text x="706" y="${zy + 19}" font-family="${FONT_SANS}" font-size="12.5" font-weight="700" fill="${c}">${escapeXml(z.label)}</text>
          <text x="786" y="${zy + 19}" font-family="${FONT_MONO}" font-size="12" font-weight="600" fill="#0F172A">${escapeXml(z.rangeText)}</text>
          ${curTag}
          <text x="1122" y="${zy + 19}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" font-weight="700" fill="${c}">目标 ${z.targetTotalPct}%</text>
          <rect x="706" y="${zy + 28}" width="${barMaxW}" height="10" rx="2" fill="#E2E8F0"/>
          <rect x="706" y="${zy + 28}" width="${fillW}" height="10" rx="2" fill="${c}"/>
          <text x="1122" y="${zy + 37}" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" fill="#475569">${escapeXml(deltaStr)}</text>
        </g>
      `;
    })
    .join('\n');

  // Fix x coordinate for curTag inside right card (offset +692)
  const ladderRowsAligned = ladderRows.replace('x="242"', 'x="920"').replace('x="269"', 'x="947"');

  // Bottom card: 8 core indices comparison table (x: 44..1156, y: 518..832)
  const tableRows = topBottom.indices
    .slice(0, 8)
    .map((r, i) => {
      const ry = 588 + i * 29;
      const zebra =
        i % 2 === 1 ? `<rect x="58" y="${ry - 17}" width="1084" height="27" rx="3" fill="#F8FAFC"/>` : '';
      const sc = stageColor(r.riskPositionScore);
      const pc = pctColor(r.pctChange);
      const sign = r.pctChange >= 0 ? '+' : '';
      const vpText =
        r.technicals.obvDivergence === 'bull_div' || r.technicals.obvDivergence === 'bear_div'
          ? r.technicals.obvDivergenceLabel
          : r.technicals.volumePriceLabel;
      const vpColor =
        r.technicals.obvDivergence === 'bull_div' || r.technicals.volumePriceState === 'shrink_down'
          ? '#0E7C5A'
          : r.technicals.obvDivergence === 'bear_div' || r.technicals.volumePriceState === 'vol_stall'
            ? '#C81E1E'
            : '#475569';
      return `
        <g>
          ${zebra}
          <text x="72" y="${ry + 1}" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#0F172A">${escapeXml(r.name)}</text>
          <text x="176" y="${ry + 1}" font-family="${FONT_MONO}" font-size="10.5" fill="#94A3B8">${escapeXml(r.thscode)}</text>
          <text x="316" y="${ry + 1}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" font-weight="600" fill="${pc}">${r.lastPrice.toFixed(2)}</text>
          <text x="386" y="${ry + 1}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="${pc}">${sign}${r.pctChange.toFixed(2)}%</text>
          <text x="454" y="${ry + 1}" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" fill="#334155">${r.technicals.pricePercentile.toFixed(0)}%</text>
          <text x="518" y="${ry + 1}" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" fill="#334155">${r.technicals.rsi14.toFixed(1)}</text>
          <text x="578" y="${ry + 1}" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" fill="#334155">${r.technicals.volRatioToday.toFixed(2)}</text>
          <text x="598" y="${ry + 1}" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="${vpColor}">${escapeXml(vpText)}</text>
          <text x="722" y="${ry + 1}" text-anchor="end" font-family="${FONT_MONO}" font-size="12.5" font-weight="700" fill="${sc}">${r.riskPositionScore}</text>
          <text x="742" y="${ry + 1}" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="${sc}">${escapeXml(r.stageLabel)}</text>
          <text x="928" y="${ry + 1}" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" fill="#0E7C5A">≤ ${r.bottomAnchor}</text>
          <text x="1024" y="${ry + 1}" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" fill="#C81E1E">≥ ${r.topAnchor}</text>
          <text x="1130" y="${ry + 1}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" font-weight="700" fill="#0F172A">${escapeXml(r.suggestedPositionBand)}</text>
        </g>
      `;
    })
    .join('\n');

  const overallColor = stageColor(topBottom.overallRiskScore);
  const sigTexts = primary
    ? `60日分位 ${primary.technicals.pricePercentile.toFixed(0)}%  ·  RSI ${primary.technicals.rsi14.toFixed(1)}  ·  布林%B ${(primary.technicals.bollPercentB * 100).toFixed(0)}%  ·  量比 ${primary.technicals.volRatioToday.toFixed(2)}  ·  ${primary.technicals.obvDivergenceLabel}  ·  20日成本 ${primary.technicals.vwap20}`
    : '';
  const insightsSummaryLine = (() => {
    const di = payload.decisionInsights;
    if (!di) return '顶底分越低越接近底部吸纳区，越高越接近顶部减仓区';
    const c = di.consensus;
    const sp = di.styleSpreads[0];
    const spText = sp
      ? `5日${sp.winner5d}(${sp.spread5dPct >= 0 ? '+' : ''}${sp.spread5dPct.toFixed(1)}%)`
      : '';
    const activeBt = di.backtest.stats.find((s) => s.isActiveToday && s.sampleCount > 0);
    const btText = activeBt
      ? `活跃[${activeBt.label}] T+5胜率${activeBt.winRate5dPct.toFixed(0)}%(n=${activeBt.sampleCount})`
      : '今日无极端信号触发';
    const tr = di.trendRisk;
    const trText = tr
      ? `趋势:${tr.modeLabel}(${tr.aboveMa20Count}/${tr.totalIndices}站MA20·上限≤${tr.riskCapPositionPct}%)`
      : '';
    return [`共振 低${c.lowZoneCount}/中${c.midZoneCount}/高${c.highZoneCount}`, trText, spText, btText]
      .filter(Boolean)
      .join(' · ');
  })();

  const pm5 = payload.decisionInsights?.executiveDecision?.positionModel;
  const band5 = pm5?.band || topBottom.recommendedTotalPositionBand;
  const [p5Low, p5High] = parseBandRange(band5, pm5?.centerPct ?? 45);
  const g5X = 436;
  const g5W = 684;
  const p5BarX = g5X + (p5Low / 100) * g5W;
  const p5BarW = Math.max(12, ((p5High - p5Low) / 100) * g5W);
  const p5Color = pm5?.cappedByRisk ? '#D97706' : '#0E7C5A';
  const p5EmoX = pm5 ? g5X + (Math.max(0, Math.min(100, pm5.emotionAnchorPct)) / 100) * g5W : null;
  const p5ValX = pm5 ? g5X + (Math.max(0, Math.min(100, pm5.valuationAnchorPct)) / 100) * g5W : null;
  const p5CapX = pm5 ? g5X + (Math.max(0, Math.min(100, pm5.riskCapPct)) / 100) * g5W : null;

  return addWatermarkOverlay(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="958" viewBox="0 0 1200 958">
  <rect width="1200" height="958" fill="#F5F6F8"/>

  <!-- Top Header Band -->
  <rect width="1200" height="94" fill="#0F172A"/>
  <text x="44" y="32" font-family="${FONT_SANS}" font-size="22" font-weight="700" fill="#FFFFFF">顶底定位与阶梯仓位分布 · 收评</text>
  <text x="44" y="56" font-family="${FONT_SANS}" font-size="12" font-weight="500" fill="#FDE68A">版权所有，禁止转载，分析源于：深度思考</text>
  <text x="44" y="78" font-family="${FONT_SANS}" font-size="12" fill="#94A3B8">数据来源：同花顺</text>
  <text x="1156" y="44" text-anchor="end" font-family="${FONT_MONO}" font-size="18" font-weight="700" fill="${overallColor === '#B45309' ? '#FBBF24' : '#34D399'}">综合仓位 ${escapeXml(band5)}</text>
  <text x="1156" y="70" text-anchor="end" font-family="${FONT_SANS}" font-size="12" fill="#CBD5E1">${pm5 ? `纯估值${escapeXml(pm5.valuationBand)} · 上限≤${pm5.riskCapPct}% · ` : ''}顶底分 ${topBottom.overallRiskScore}/100 · ${escapeXml(topBottom.overallStageLabel)} · ${escapeXml(tradeDate)}</text>

  <!-- Unified Position Synthesis Banner -->
  <rect x="44" y="106" width="1112" height="62" rx="10" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.2"/>
  <text x="68" y="129" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">综合建议总仓位（与图1及收盘总览统一口径）</text>
  <text x="68" y="156" font-family="${FONT_MONO}" font-size="24" font-weight="700" fill="#0F172A">${escapeXml(band5)}</text>
  <text x="236" y="155" font-family="${FONT_SANS}" font-size="12.5" font-weight="700" fill="${p5Color}">${pm5 ? `基准 ${pm5.centerPct}%${pm5.cappedByRisk ? ' · 受风控上限收敛' : ''}` : '综合参考'}</text>

  <!-- 0-100% Unified Ruler Bar -->
  <rect x="${g5X}" y="124" width="${g5W}" height="14" rx="7" fill="#E2E8F0"/>
  <rect x="${p5BarX.toFixed(1)}" y="124" width="${p5BarW.toFixed(1)}" height="14" rx="7" fill="${p5Color}"/>
  ${p5EmoX !== null ? `<circle cx="${p5EmoX.toFixed(1)}" cy="131" r="5" fill="#0F172A" stroke="#FFFFFF" stroke-width="1.5"/>` : ''}
  ${p5ValX !== null ? `<circle cx="${p5ValX.toFixed(1)}" cy="131" r="5" fill="#2563EB" stroke="#FFFFFF" stroke-width="1.5"/>` : ''}
  ${p5CapX !== null ? `<line x1="${p5CapX.toFixed(1)}" y1="118" x2="${p5CapX.toFixed(1)}" y2="144" stroke="#C81E1E" stroke-width="2" stroke-dasharray="3 2"/>` : ''}
  <text x="${g5X}" y="156" font-family="${FONT_MONO}" font-size="10.5" fill="#64748B">0%</text>
  <text x="${g5X + g5W * 0.5}" y="156" text-anchor="middle" font-family="${FONT_SANS}" font-size="10.5" fill="#475569">${pm5 ? escapeXml(`●黑点 短线情绪 ${pm5.emotionAnchorPct}%  ·  ●蓝点 纯顶底估值 ${pm5.valuationAnchorPct}% (${pm5.valuationBand})  ·  红虚线 趋势风控上限 ≤${pm5.riskCapPct}%`) : '下方各指数表格为纯估值锚点，总仓位以本条综合收敛区间为准'}</text>
  <text x="${g5X + g5W}" y="156" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="#64748B">100%</text>

  <g transform="translate(0, 74)">
  <!-- Upper Left: Primary Index Price Channel -->
  <rect x="44" y="104" width="604" height="392" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="135" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">${escapeXml(primary?.name || '上证指数')} 量价通道与顶底锚点</text>
  <text x="626" y="135" text-anchor="end" font-family="${FONT_MONO}" font-size="12" font-weight="600" fill="${overallColor}">顶底分 ${primary?.riskPositionScore ?? 50} · ${escapeXml(primary?.stageLabel || '-')}</text>
  <text x="68" y="156" font-family="${FONT_SANS}" font-size="11" fill="#64748B">黑线: 收盘 · 橙线: MA20 · 灰虚线: MA60 · 蓝带: 布林(20,2) · 柱状: 成交额(虚线20日均量)</text>
  <line x1="68" y1="168" x2="626" y2="168" stroke="#F1F5F9" stroke-width="1"/>
  ${chartSvg}
  <line x1="68" y1="454" x2="626" y2="454" stroke="#F1F5F9" stroke-width="1"/>
  <text x="68" y="476" font-family="${FONT_MONO}" font-size="10.5" fill="#475569">${escapeXml(sigTexts)}</text>

  <!-- Upper Right: 5-Zone Stepwise Position Ladder -->
  <rect x="672" y="104" width="484" height="392" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="692" y="135" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">点位阶梯仓位分布图（${escapeXml(primary?.shortName || '上证')}）</text>
  <text x="692" y="155" font-family="${FONT_SANS}" font-size="11" fill="#64748B">从高到低 5 档买卖区，数字为该区间对应的目标累计总仓位</text>
  ${ladderRowsAligned}
  <text x="692" y="476" font-family="${FONT_SANS}" font-size="10.5" fill="#64748B">提示：仅供参考，不提供任何建议；跌破关键支撑需关注量能变化。</text>

  <!-- Bottom Card: 8 Core Indices Top/Bottom Matrix -->
  <rect x="44" y="518" width="1112" height="314" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="547" font-family="${FONT_SANS}" font-size="15.5" font-weight="700" fill="#0F172A">八大核心指数顶底位置与量价总览</text>
  <text x="1132" y="547" text-anchor="end" font-family="${FONT_SANS}" font-size="11" fill="#475569">${escapeXml(insightsSummaryLine)}</text>
  <line x1="68" y1="556" x2="1132" y2="556" stroke="#E2E8F0" stroke-width="1"/>
  <text x="72" y="570" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">指数</text>
  <text x="316" y="570" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">现价</text>
  <text x="386" y="570" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">涨跌幅</text>
  <text x="454" y="570" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">60日分位</text>
  <text x="518" y="570" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">RSI14</text>
  <text x="578" y="570" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">量比</text>
  <text x="598" y="570" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">量价关系</text>
  <text x="722" y="570" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">顶底分</text>
  <text x="742" y="570" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">阶段判断</text>
  <text x="928" y="570" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">低吸锚点</text>
  <text x="1024" y="570" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">减仓锚点</text>
  <text x="1130" y="570" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">纯估值参考</text>
  <line x1="68" y1="575" x2="1132" y2="575" stroke="#E2E8F0" stroke-width="1"/>
  ${tableRows}
  </g>

  <!-- Footer -->
  <text x="44" y="934" font-family="${FONT_SANS}" font-size="11.5" font-weight="500" fill="#64748B">A股收盘分析系统引擎，仅供参考，不提供任何建议</text>
  <text x="1156" y="934" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">CARD 05 / TOP-BOTTOM &amp; POSITION</text>
</svg>`);
}

/**
 * Card 6: 深度决策雷达图 (1200 x 860)
 * Multi-day money-flow slopes + leader vs sector divergence/catch-up radar + historical analog win-rate projection
 */
export function buildDeepRadarCardSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, decisionInsights } = payload;
  const flows = decisionInsights?.moneyFlowSlopes;
  const div = decisionInsights?.leaderDivergence;
  const analog = decisionInsights?.historicalAnalogs;

  const flowDisplay = [
    ...(flows?.topInflow.slice(0, 4) || []),
    ...(flows?.pulseRisks.slice(0, 2) || []),
    ...(flows?.outflowRisks.slice(0, 3) || []),
    ...[...(flows?.items || [])].sort((a, b) => Math.abs(b.flowSlopePct) - Math.abs(a.flowSlopePct)),
  ];
  const seenFlow = new Set<string>();
  const flowRows = flowDisplay
    .filter((f) => {
      if (seenFlow.has(f.thscode)) return false;
      seenFlow.add(f.thscode);
      return true;
    })
    .slice(0, 8);
  const maxAbsSlope = Math.max(8, ...flowRows.map((r) => Math.abs(r.flowSlopePct)));

  const flowSvgRows =
    flowRows.length > 0
      ? flowRows
          .map((item, idx) => {
            const ry = 188 + idx * 34;
            const barCenter = 314;
            const maxHalf = 94;
            const barW = Math.max(4, Math.min(maxHalf, (Math.abs(item.flowSlopePct) / maxAbsSlope) * maxHalf));
            const isPos = item.flowSlopePct >= 0;
            const bx = isPos ? barCenter : barCenter - barW;
            const fill =
              item.signal === 'accelerating'
                ? '#C81E1E'
                : item.signal === 'steady_inflow'
                  ? '#EA580C'
                  : item.signal === 'one_day_pulse'
                    ? '#D97706'
                    : item.signal === 'steady_outflow'
                      ? '#0E7C5A'
                      : '#64748B';
            const badgeBg =
              item.signal === 'accelerating' || item.signal === 'steady_inflow'
                ? '#FEF2F2'
                : item.signal === 'one_day_pulse'
                  ? '#FFFBEB'
                  : item.signal === 'steady_outflow'
                    ? '#F0FDF4'
                    : '#F1F5F9';
            const shortName = item.name.length > 5 ? `${item.name.slice(0, 5)}…` : item.name;
            return `
              <line x1="68" y1="${ry + 22}" x2="594" y2="${ry + 22}" stroke="#F1F5F9" stroke-width="1"/>
              <text x="68" y="${ry + 11}" font-family="${FONT_SANS}" font-size="12" font-weight="600" fill="#0F172A">${escapeXml(shortName)}</text>
              <text x="186" y="${ry + 11}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="${pctColor(item.pctChange)}">${item.pctChange >= 0 ? '+' : ''}${item.pctChange.toFixed(1)}%</text>
              <rect x="218" y="${ry - 1}" width="192" height="14" rx="3" fill="#F8FAFC"/>
              <line x1="${barCenter}" y1="${ry - 3}" x2="${barCenter}" y2="${ry + 15}" stroke="#CBD5E1" stroke-width="1"/>
              <rect x="${bx.toFixed(1)}" y="${ry}" width="${barW.toFixed(1)}" height="12" rx="2" fill="${fill}"/>
              <text x="424" y="${ry + 11}" font-family="${FONT_MONO}" font-size="11" font-weight="600" fill="${fill}">${item.flowSlopePct >= 0 ? '+' : ''}${item.flowSlopePct.toFixed(1)}%</text>
              <rect x="492" y="${ry - 3}" width="92" height="19" rx="4" fill="${badgeBg}"/>
              <text x="538" y="${ry + 10.5}" text-anchor="middle" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="${fill}">${escapeXml(item.signalLabel)}</text>
            `;
          })
          .join('\n')
      : `<text x="331" y="310" text-anchor="middle" font-family="${FONT_SANS}" font-size="13" fill="#94A3B8">待接入行业历史日线后自动呈现 3/5 日资金斜率</text>`;

  const divRows = (div?.items || []).slice(0, 8);
  const divSvgRows =
    divRows.length > 0
      ? divRows
          .map((item, idx) => {
            const ry = 188 + idx * 34;
            const statusColor =
              item.status === 'leader_divergence'
                ? '#D97706'
                : item.status === 'resonance'
                  ? '#C81E1E'
                  : item.status === 'catch_up_opportunity'
                    ? '#2563EB'
                    : item.status === 'broad_weak'
                      ? '#0E7C5A'
                      : '#64748B';
            const statusBg =
              item.status === 'leader_divergence'
                ? '#FFFBEB'
                : item.status === 'resonance'
                  ? '#FEF2F2'
                  : item.status === 'catch_up_opportunity'
                    ? '#EFF6FF'
                    : item.status === 'broad_weak'
                      ? '#F0FDF4'
                      : '#F1F5F9';
            const shortName = item.name.length > 5 ? `${item.name.slice(0, 5)}…` : item.name;
            const leadersMasked =
              item.leaderNames.length > 0 ? item.leaderNames.map(maskStockName).join('/') : '—';
            const statText = `高标${item.maxBoardHeight}板 · 炸${item.brokenCount}/跌${item.limitDownCount}`;
            return `
              <line x1="654" y1="${ry + 22}" x2="1132" y2="${ry + 22}" stroke="#F1F5F9" stroke-width="1"/>
              <text x="654" y="${ry + 11}" font-family="${FONT_SANS}" font-size="12" font-weight="600" fill="#0F172A">${escapeXml(shortName)}</text>
              <text x="762" y="${ry + 11}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="${pctColor(item.sectorPctChange)}">${item.sectorPctChange >= 0 ? '+' : ''}${item.sectorPctChange.toFixed(1)}%</text>
              <rect x="772" y="${ry - 3}" width="88" height="19" rx="4" fill="${statusBg}"/>
              <text x="816" y="${ry + 10.5}" text-anchor="middle" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="${statusColor}">${escapeXml(item.statusLabel)}</text>
              <text x="872" y="${ry + 11}" font-family="${FONT_MONO}" font-size="10.5" fill="#475569">${escapeXml(statText)}</text>
              <text x="1132" y="${ry + 11}" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" fill="#64748B">${escapeXml(leadersMasked)}</text>
            `;
          })
          .join('\n')
      : `<text x="893" y="310" text-anchor="middle" font-family="${FONT_SANS}" font-size="13" fill="#94A3B8">暂无前排背离或补涨样本</text>`;

  const analogHorizons = analog?.horizons || [];
  const biasColor =
    analog?.bias === 'bull' ? '#C81E1E' : analog?.bias === 'bear' ? '#0E7C5A' : '#B45309';

  const horizonCards = analogHorizons
    .map((h, i) => {
      const cx = 68 + i * 168;
      const barW = Math.round((Math.max(0, Math.min(100, h.winRatePct)) / 100) * 124);
      const barFill = h.winRatePct >= 60 ? '#C81E1E' : h.winRatePct <= 40 ? '#0E7C5A' : '#D97706';
      return `
        <rect x="${cx}" y="582" width="154" height="198" rx="8" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
        <text x="${cx + 14}" y="608" font-family="${FONT_SANS}" font-size="12" font-weight="700" fill="#0F172A">T+${h.horizonDays} 历史胜率</text>
        <text x="${cx + 14}" y="648" font-family="${FONT_MONO}" font-size="30" font-weight="700" fill="${barFill}">${h.winRatePct.toFixed(0)}%</text>
        <rect x="${cx + 14}" y="662" width="124" height="8" rx="4" fill="#E2E8F0"/>
        <rect x="${cx + 14}" y="662" width="${barW}" height="8" rx="4" fill="${barFill}"/>
        <text x="${cx + 14}" y="694" font-family="${FONT_SANS}" font-size="11" fill="#64748B">均收益</text>
        <text x="${cx + 138}" y="694" text-anchor="end" font-family="${FONT_MONO}" font-size="12" font-weight="600" fill="${pctColor(h.avgReturnPct)}">${h.avgReturnPct >= 0 ? '+' : ''}${h.avgReturnPct.toFixed(2)}%</text>
        <text x="${cx + 14}" y="716" font-family="${FONT_SANS}" font-size="11" fill="#64748B">中位收益</text>
        <text x="${cx + 138}" y="716" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" fill="${pctColor(h.medianReturnPct)}">${h.medianReturnPct >= 0 ? '+' : ''}${h.medianReturnPct.toFixed(2)}%</text>
        <text x="${cx + 14}" y="738" font-family="${FONT_SANS}" font-size="11" fill="#64748B">最好涨幅</text>
        <text x="${cx + 138}" y="738" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" fill="#C81E1E">+${h.maxGainPct.toFixed(2)}%</text>
        <text x="${cx + 14}" y="760" font-family="${FONT_SANS}" font-size="11" fill="#64748B">最差回撤</text>
        <text x="${cx + 138}" y="760" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" fill="#0E7C5A">${h.maxLossPct.toFixed(2)}%</text>
      `;
    })
    .join('\n');

  const matchRows = (analog?.matches || []).slice(0, 5);
  const matchSvgRows =
    matchRows.length > 0
      ? matchRows
          .map((m, idx) => {
            const ry = 630 + idx * 30;
            return `
              <line x1="590" y1="${ry + 16}" x2="1132" y2="${ry + 16}" stroke="#F1F5F9" stroke-width="1"/>
              <text x="592" y="${ry + 7}" font-family="${FONT_MONO}" font-size="11.5" fill="#0F172A">${escapeXml(m.date)}</text>
              <text x="724" y="${ry + 7}" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" font-weight="700" fill="#2563EB">${m.similarityPct.toFixed(1)}%</text>
              <text x="802" y="${ry + 7}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="${pctColor(m.r1Pct)}">${m.r1Pct >= 0 ? '+' : ''}${m.r1Pct.toFixed(2)}%</text>
              <text x="880" y="${ry + 7}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="${pctColor(m.r5Pct)}">${m.r5Pct >= 0 ? '+' : ''}${m.r5Pct.toFixed(2)}%</text>
              <text x="960" y="${ry + 7}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" font-weight="600" fill="${pctColor(m.next1dPct)}">${m.next1dPct >= 0 ? '+' : ''}${m.next1dPct.toFixed(2)}%</text>
              <text x="1044" y="${ry + 7}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="${pctColor(m.next3dPct)}">${m.next3dPct >= 0 ? '+' : ''}${m.next3dPct.toFixed(2)}%</text>
              <text x="1130" y="${ry + 7}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" font-weight="600" fill="${pctColor(m.next5dPct)}">${m.next5dPct >= 0 ? '+' : ''}${m.next5dPct.toFixed(2)}%</text>
            `;
          })
          .join('\n')
      : `<text x="860" y="695" text-anchor="middle" font-family="${FONT_SANS}" font-size="12.5" fill="#94A3B8">历史样本不足，暂未匹配到相似日期</text>`;

  return addWatermarkOverlay(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="860" viewBox="0 0 1200 860">
  <rect width="1200" height="860" fill="#F5F6F8"/>

  <!-- Top Header Band -->
  <rect width="1200" height="94" fill="#0F172A"/>
  <text x="44" y="32" font-family="${FONT_SANS}" font-size="22" font-weight="700" fill="#FFFFFF">深度决策雷达 · 资金斜率 · 背离补涨 · 相似胜率</text>
  <text x="44" y="56" font-family="${FONT_SANS}" font-size="12" font-weight="500" fill="#FDE68A">版权所有，禁止转载，分析源于：深度思考</text>
  <text x="44" y="78" font-family="${FONT_SANS}" font-size="12" fill="#94A3B8">数据来源：同花顺</text>
  <text x="1156" y="44" text-anchor="end" font-family="${FONT_SANS}" font-size="17" font-weight="700" fill="${analog?.bias === 'bull' ? '#FCA5A5' : analog?.bias === 'bear' ? '#6EE7B7' : '#FDE68A'}">${escapeXml(analog?.biasLabel || '历史中性拉锯')}</text>
  <text x="1156" y="70" text-anchor="end" font-family="${FONT_SANS}" font-size="12" fill="#CBD5E1">资金覆盖 ${flows?.historyCount ?? 0} 行业 · 相似样本 ${analog?.matchCount ?? 0}/${analog?.lookbackBars ?? 0} 日 · ${escapeXml(tradeDate)}</text>

  <!-- Upper Left: Multi-Day Money Flow Slopes -->
  <rect x="44" y="108" width="574" height="378" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="138" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">行业资金流 3/5 日净流入斜率</text>
  <text x="594" y="138" text-anchor="end" font-family="${FONT_SANS}" font-size="11" fill="#64748B">区分连续建仓 vs 脉冲一日游</text>
  <text x="68" y="164" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">行业</text>
  <text x="186" y="164" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">当日</text>
  <text x="314" y="164" text-anchor="middle" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">近5日累积流向斜率 (左流出 / 右流入)</text>
  <text x="424" y="164" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">%/日</text>
  <text x="538" y="164" text-anchor="middle" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">状态判定</text>
  <line x1="68" y1="173" x2="594" y2="173" stroke="#E2E8F0" stroke-width="1"/>
  ${flowSvgRows}

  <!-- Upper Right: Leader Divergence & Catch-up Radar -->
  <rect x="632" y="108" width="524" height="378" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="654" y="138" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">领涨板块与龙头股背离 / 补涨雷达</text>
  <text x="1132" y="138" text-anchor="end" font-family="${FONT_SANS}" font-size="11" fill="#64748B">共振${div?.resonanceCount ?? 0} · 补涨${div?.catchUpCount ?? 0} · 背离${div?.divergenceCount ?? 0}</text>
  <text x="654" y="164" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">行业</text>
  <text x="762" y="164" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">涨跌</text>
  <text x="816" y="164" text-anchor="middle" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">信号</text>
  <text x="872" y="164" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">梯队/炸跌停</text>
  <text x="1132" y="164" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">前排(脱敏)</text>
  <line x1="654" y1="173" x2="1132" y2="173" stroke="#E2E8F0" stroke-width="1"/>
  ${divSvgRows}

  <!-- Bottom Card: Historical Analog KNN Matching -->
  <rect x="44" y="502" width="1112" height="314" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="534" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">历史相似盘面匹配与次日胜率推演（${escapeXml(analog?.indexName || '上证指数')} · 六维量价特征）</text>
  <text x="1132" y="534" text-anchor="end" font-family="${FONT_SANS}" font-size="12" font-weight="700" fill="${biasColor}">${escapeXml(analog?.biasLabel || '历史中性拉锯')} · 回溯 ${analog?.lookbackBars ?? 0} 日 · 匹配 Top ${analog?.matchCount ?? 0}</text>
  <text x="68" y="558" font-family="${FONT_SANS}" font-size="11.5" fill="#64748B">${escapeXml(analog?.summary || '历史样本不足，暂未输出相似盘面胜率统计。')}</text>
  <line x1="68" y1="569" x2="1132" y2="569" stroke="#F1F5F9" stroke-width="1"/>

  ${horizonCards}

  <!-- Right table: Top 5 similar dates -->
  <text x="592" y="596" font-family="${FONT_SANS}" font-size="12.5" font-weight="700" fill="#0F172A">最相似历史交易日 TOP 5（无未来函数）</text>
  <text x="592" y="616" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">日期</text>
  <text x="724" y="616" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">相似度</text>
  <text x="802" y="616" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">当日</text>
  <text x="880" y="616" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">前5日</text>
  <text x="960" y="616" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">后T+1</text>
  <text x="1044" y="616" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">后T+3</text>
  <text x="1130" y="616" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">后T+5</text>
  <line x1="590" y1="622" x2="1132" y2="622" stroke="#E2E8F0" stroke-width="1"/>
  ${matchSvgRows}

  <!-- Footer -->
  <text x="44" y="838" font-family="${FONT_SANS}" font-size="11.5" font-weight="500" fill="#64748B">A股收盘分析系统引擎，仅供参考，不提供任何建议</text>
  <text x="1156" y="838" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">CARD 06 / DEEP DECISION RADAR</text>
</svg>`);
}

/**
 * Card 7: 创业板 / 红利低波 比值与历史顶底预测 (1200 x 840)
 */
export function buildStyleRatioCardSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, decisionInsights } = payload;
  const sr = decisionInsights?.styleRatio;
  const pm = decisionInsights?.executiveDecision?.positionModel;

  if (!sr || sr.series.length < 2) {
    return addWatermarkOverlay(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="840" viewBox="0 0 1200 840">
  <rect width="1200" height="840" fill="#F5F6F8"/>
  <rect width="1200" height="94" fill="#0F172A"/>
  <text x="44" y="32" font-family="${FONT_SANS}" font-size="22" font-weight="700" fill="#FFFFFF">创业板 / 红利低波 历史比值顶底预测</text>
  <text x="44" y="56" font-family="${FONT_SANS}" font-size="12" font-weight="500" fill="#FDE68A">版权所有，禁止转载，分析源于：深度思考</text>
  <text x="44" y="78" font-family="${FONT_SANS}" font-size="12" fill="#94A3B8">数据来源：同花顺</text>
  <text x="1156" y="44" text-anchor="end" font-family="${FONT_MONO}" font-size="18" font-weight="600" fill="#FFFFFF">${escapeXml(tradeDate)}</text>
  <rect x="44" y="130" width="1112" height="630" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="600" y="445" text-anchor="middle" font-family="${FONT_SANS}" font-size="16" fill="#64748B">待接入实时同花顺扶摇数据后自动呈现多年度比值历史通道与顶底预测</text>
  <text x="44" y="812" font-family="${FONT_SANS}" font-size="11.5" font-weight="500" fill="#64748B">A股收盘分析系统引擎，仅供参考，不提供任何建议</text>
  <text x="1156" y="812" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">CARD 07 / GROWTH VS DIVIDEND RATIO</text>
</svg>`);
  }

  const stageColor =
    sr.zoneKey === 'low' ? '#0E7C5A' : sr.zoneKey === 'high' ? '#C81E1E' : '#B45309';
  const stageBadgeBg =
    sr.zoneKey === 'low' ? '#F0FDF4' : sr.zoneKey === 'high' ? '#FEF2F2' : '#FFFBEB';

  // Plot geometry (x: 92..1116, y: 248..490)
  const pts = sr.series;
  const cx0 = 92;
  const cw = 1018;
  const cy0 = 248;
  const ch = 236;
  const allVals: number[] = [];
  for (const p of pts) {
    allVals.push(p.ratio, p.upper1Sd, p.lower1Sd, sr.meanRatio);
  }
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const pad = (rawMax - rawMin) * 0.1 || 0.05;
  const minV = Math.max(0.01, rawMin - pad);
  const maxV = rawMax + pad;
  const spanV = Math.max(1e-6, maxV - minV);
  const xOf = (i: number) => cx0 + (i / Math.max(1, pts.length - 1)) * cw;
  const yOf = (v: number) => cy0 + (1 - (v - minV) / spanV) * ch;

  const yMean = yOf(sr.meanRatio);
  const yU1 = yOf(sr.meanRatio + sr.stdRatio);
  const yL1 = yOf(Math.max(0.01, sr.meanRatio - sr.stdRatio));
  const yU2Raw = sr.meanRatio + 2 * sr.stdRatio;
  const yL2Raw = Math.max(0.01, sr.meanRatio - 2 * sr.stdRatio);
  const yU2 = yU2Raw <= maxV ? yOf(yU2Raw) : null;
  const yL2 = yL2Raw >= minV ? yOf(yL2Raw) : null;

  const ratioPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.ratio).toFixed(1)}`).join(' ');
  let maPath = '';
  pts.forEach((p, i) => {
    if (p.ma60 === null) return;
    maPath += `${maPath ? ' L ' : 'M '}${xOf(i).toFixed(1)} ${yOf(p.ma60).toFixed(1)}`;
  });

  let highIdx = 0;
  let lowIdx = 0;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].ratio > pts[highIdx].ratio) highIdx = i;
    if (pts[i].ratio < pts[lowIdx].ratio) lowIdx = i;
  }
  const lastIdx = pts.length - 1;
  const lastX = xOf(lastIdx);
  const lastY = yOf(pts[lastIdx].ratio);

  const yTicks = 4;
  const gridSvg = Array.from({ length: yTicks + 1 }, (_, i) => {
    const t = i / yTicks;
    const val = maxV - t * spanV;
    const gy = cy0 + t * ch;
    return `
      <line x1="${cx0}" y1="${gy.toFixed(1)}" x2="${cx0 + cw}" y2="${gy.toFixed(1)}" stroke="#F1F5F9" stroke-width="1"/>
      <text x="${cx0 - 10}" y="${(gy + 4).toFixed(1)}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="#94A3B8">${val.toFixed(3)}</text>
    `;
  }).join('');

  const xTickIndices = [0, Math.floor(lastIdx * 0.25), Math.floor(lastIdx * 0.5), Math.floor(lastIdx * 0.75), lastIdx];
  const xTicksSvg = xTickIndices
    .map(
      (idx, k) =>
        `<text x="${xOf(idx).toFixed(1)}" y="${cy0 + ch + 19}" text-anchor="${k === 0 ? 'start' : k === 4 ? 'end' : 'middle'}" font-family="${FONT_MONO}" font-size="10.5" fill="#94A3B8">${escapeXml(pts[idx].date)}</text>`
    )
    .join('');

  const forwardCards = sr.forwardStats
    .slice(0, 3)
    .map((f, i) => {
      const fx = 68 + i * 244;
      const barW = Math.round((Math.max(0, Math.min(100, f.ratioUpWinRatePct)) / 100) * 196);
      const winColor = f.ratioUpWinRatePct >= 60 ? '#C81E1E' : f.ratioUpWinRatePct <= 40 ? '#0E7C5A' : '#D97706';
      return `
        <rect x="${fx}" y="600" width="228" height="170" rx="8" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
        <text x="${fx + 16}" y="626" font-family="${FONT_SANS}" font-size="13" font-weight="700" fill="#0F172A">T+${f.horizonDays} 风格胜率</text>
        <text x="${fx + 212}" y="626" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="#64748B">n=${f.sampleCount}日/${f.clusterCount}段</text>
        <text x="${fx + 16}" y="666" font-family="${FONT_MONO}" font-size="29" font-weight="700" fill="${winColor}">${f.ratioUpWinRatePct.toFixed(0)}%</text>
        <text x="${fx + 106}" y="664" font-family="${FONT_SANS}" font-size="10.5" fill="#64748B">创业板跑赢概率</text>
        <rect x="${fx + 16}" y="678" width="196" height="8" rx="4" fill="#E2E8F0"/>
        <rect x="${fx + 16}" y="678" width="${barW}" height="8" rx="4" fill="${winColor}"/>
        <text x="${fx + 16}" y="708" font-family="${FONT_SANS}" font-size="11" fill="#64748B">相对比值均差</text>
        <text x="${fx + 212}" y="708" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" font-weight="700" fill="${pctColor(f.avgRatioChangePct)}">${f.avgRatioChangePct >= 0 ? '+' : ''}${f.avgRatioChangePct.toFixed(2)}%</text>
        <text x="${fx + 16}" y="731" font-family="${FONT_SANS}" font-size="11" fill="#64748B">创业板均收益</text>
        <text x="${fx + 212}" y="731" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" fill="${pctColor(f.avgGrowthReturnPct)}">${f.avgGrowthReturnPct >= 0 ? '+' : ''}${f.avgGrowthReturnPct.toFixed(2)}%</text>
        <text x="${fx + 16}" y="754" font-family="${FONT_SANS}" font-size="11" fill="#64748B">${escapeXml(sr.dividendName)}均收益</text>
        <text x="${fx + 212}" y="754" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" fill="${pctColor(f.avgDividendReturnPct)}">${f.avgDividendReturnPct >= 0 ? '+' : ''}${f.avgDividendReturnPct.toFixed(2)}%</text>
      `;
    })
    .join('\n');

  const yearsText = (sr.lookbackDays / 242).toFixed(1);

  return addWatermarkOverlay(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="840" viewBox="0 0 1200 840">
  <rect width="1200" height="840" fill="#F5F6F8"/>

  <!-- Top Header Band -->
  <rect width="1200" height="94" fill="#0F172A"/>
  <text x="44" y="32" font-family="${FONT_SANS}" font-size="22" font-weight="700" fill="#FFFFFF">${escapeXml(sr.growthName)} / ${escapeXml(sr.dividendName)} · 历史比值顶底预测</text>
  <text x="44" y="56" font-family="${FONT_SANS}" font-size="12" font-weight="500" fill="#FDE68A">版权所有，禁止转载，分析源于：深度思考</text>
  <text x="44" y="78" font-family="${FONT_SANS}" font-size="12" fill="#94A3B8">数据来源：同花顺 · ${escapeXml(sr.growthCode)} / ${escapeXml(sr.dividendCode)}（回溯 ${sr.lookbackDays} 交易日 / 约 ${yearsText} 年）</text>
  <text x="1156" y="44" text-anchor="end" font-family="${FONT_MONO}" font-size="19" font-weight="700" fill="${sr.zoneKey === 'low' ? '#34D399' : sr.zoneKey === 'high' ? '#FCA5A5' : '#FDE68A'}">比值 ${sr.currentRatio.toFixed(3)} · ${sr.percentileAll.toFixed(0)}% 分位</text>
  <text x="1156" y="70" text-anchor="end" font-family="${FONT_SANS}" font-size="12" fill="#CBD5E1">${escapeXml(sr.predictionLabel)}${pm ? ` · 综合仓位 ${escapeXml(pm.band)}` : ''} · ${escapeXml(tradeDate)}</text>

  <!-- KPI Summary Strip -->
  <rect x="44" y="108" width="1112" height="82" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="72" y="135" font-family="${FONT_SANS}" font-size="11.5" fill="#64748B">当前比值</text>
  <text x="72" y="166" font-family="${FONT_MONO}" font-size="25" font-weight="700" fill="#0F172A">${sr.currentRatio.toFixed(3)}</text>
  <text x="72" y="182" font-family="${FONT_MONO}" font-size="10.5" fill="${pctColor(sr.change20dPct)}">20日 ${sr.change20dPct >= 0 ? '+' : ''}${sr.change20dPct.toFixed(1)}% · 60日 ${sr.change60dPct >= 0 ? '+' : ''}${sr.change60dPct.toFixed(1)}%</text>

  <line x1="252" y1="124" x2="252" y2="176" stroke="#F1F5F9" stroke-width="1.5"/>
  <text x="276" y="135" font-family="${FONT_SANS}" font-size="11.5" fill="#64748B">历史分位（${yearsText}年）</text>
  <text x="276" y="166" font-family="${FONT_MONO}" font-size="25" font-weight="700" fill="${stageColor}">${sr.percentileAll.toFixed(1)}%</text>
  <text x="276" y="182" font-family="${FONT_MONO}" font-size="10.5" fill="#64748B">近1年 ${sr.percentile250d.toFixed(0)}% · 近60日 ${sr.percentile60d.toFixed(0)}%</text>

  <line x1="472" y1="124" x2="472" y2="176" stroke="#F1F5F9" stroke-width="1.5"/>
  <text x="496" y="135" font-family="${FONT_SANS}" font-size="11.5" fill="#64748B">偏离度 Z-Score</text>
  <text x="496" y="166" font-family="${FONT_MONO}" font-size="25" font-weight="700" fill="${stageColor}">${sr.zScoreAll >= 0 ? '+' : ''}${sr.zScoreAll.toFixed(2)}σ</text>
  <text x="496" y="182" font-family="${FONT_MONO}" font-size="10.5" fill="#64748B">均值 ${sr.meanRatio.toFixed(3)} · σ=${sr.stdRatio.toFixed(3)}</text>

  <line x1="686" y1="124" x2="686" y2="176" stroke="#F1F5F9" stroke-width="1.5"/>
  <text x="710" y="135" font-family="${FONT_SANS}" font-size="11.5" fill="#64748B">区间极值锚点</text>
  <text x="710" y="161" font-family="${FONT_MONO}" font-size="13.5" font-weight="700" fill="#C81E1E">顶 ${sr.highRatio.toFixed(3)} (${sr.highDate.slice(2)})</text>
  <text x="710" y="181" font-family="${FONT_MONO}" font-size="13.5" font-weight="700" fill="#0E7C5A">底 ${sr.lowRatio.toFixed(3)} (${sr.lowDate.slice(2)})</text>

  <line x1="920" y1="124" x2="920" y2="176" stroke="#F1F5F9" stroke-width="1.5"/>
  <rect x="942" y="122" width="194" height="54" rx="8" fill="${stageBadgeBg}" stroke="${stageColor}" stroke-width="1"/>
  <text x="1039" y="145" text-anchor="middle" font-family="${FONT_SANS}" font-size="13.5" font-weight="700" fill="${stageColor}">${escapeXml(sr.stageLabel)}</text>
  <text x="1039" y="166" text-anchor="middle" font-family="${FONT_SANS}" font-size="12" font-weight="600" fill="#0F172A">${escapeXml(sr.predictionLabel)}</text>

  <!-- Historical Ratio Curve Panel -->
  <rect x="44" y="204" width="1112" height="320" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="232" font-family="${FONT_SANS}" font-size="15.5" font-weight="700" fill="#0F172A">多年度比值走势与 ±1σ / ±2σ 顶底通道（${escapeXml(sr.startDate)} 至 ${escapeXml(sr.latestDate)}）</text>
  <text x="1132" y="232" text-anchor="end" font-family="${FONT_SANS}" font-size="11" fill="#64748B">黑线: 比值 · 橙线: MA60 · 灰虚线: 均值 · 浅灰带: ±1σ 正常中枢</text>

  ${gridSvg}
  <!-- ±1sd Shaded Band -->
  <rect x="${cx0}" y="${Math.max(cy0, yU1).toFixed(1)}" width="${cw}" height="${Math.max(2, Math.min(cy0 + ch, yL1) - Math.max(cy0, yU1)).toFixed(1)}" fill="#DBEAFE" fill-opacity="0.32"/>
  ${yU2 !== null ? `<line x1="${cx0}" y1="${yU2.toFixed(1)}" x2="${cx0 + cw}" y2="${yU2.toFixed(1)}" stroke="#C81E1E" stroke-width="1.2" stroke-dasharray="4 4"/><text x="${cx0 + cw + 4}" y="${(yU2 + 4).toFixed(1)}" font-family="${FONT_MONO}" font-size="10" fill="#C81E1E">+2σ</text>` : ''}
  <line x1="${cx0}" y1="${yU1.toFixed(1)}" x2="${cx0 + cw}" y2="${yU1.toFixed(1)}" stroke="#EA580C" stroke-width="1.1" stroke-dasharray="4 4"/>
  <text x="${cx0 + cw + 4}" y="${(yU1 + 4).toFixed(1)}" font-family="${FONT_MONO}" font-size="10" fill="#EA580C">+1σ</text>
  <line x1="${cx0}" y1="${yMean.toFixed(1)}" x2="${cx0 + cw}" y2="${yMean.toFixed(1)}" stroke="#64748B" stroke-width="1.3" stroke-dasharray="6 4"/>
  <text x="${cx0 + cw + 4}" y="${(yMean + 4).toFixed(1)}" font-family="${FONT_MONO}" font-size="10" fill="#64748B">均值</text>
  <line x1="${cx0}" y1="${yL1.toFixed(1)}" x2="${cx0 + cw}" y2="${yL1.toFixed(1)}" stroke="#0E7C5A" stroke-width="1.1" stroke-dasharray="4 4"/>
  <text x="${cx0 + cw + 4}" y="${(yL1 + 4).toFixed(1)}" font-family="${FONT_MONO}" font-size="10" fill="#0E7C5A">-1σ</text>
  ${yL2 !== null ? `<line x1="${cx0}" y1="${yL2.toFixed(1)}" x2="${cx0 + cw}" y2="${yL2.toFixed(1)}" stroke="#065F46" stroke-width="1.2" stroke-dasharray="4 4"/><text x="${cx0 + cw + 4}" y="${(yL2 + 4).toFixed(1)}" font-family="${FONT_MONO}" font-size="10" fill="#065F46">-2σ</text>` : ''}

  ${maPath ? `<path d="${maPath}" fill="none" stroke="#F59E0B" stroke-width="1.8" opacity="0.9"/>` : ''}
  <path d="${ratioPath}" fill="none" stroke="#0F172A" stroke-width="2.2" stroke-linejoin="round"/>
  <circle cx="${xOf(highIdx).toFixed(1)}" cy="${yOf(pts[highIdx].ratio).toFixed(1)}" r="4" fill="#C81E1E" stroke="#FFFFFF" stroke-width="1.4"/>
  <circle cx="${xOf(lowIdx).toFixed(1)}" cy="${yOf(pts[lowIdx].ratio).toFixed(1)}" r="4" fill="#0E7C5A" stroke="#FFFFFF" stroke-width="1.4"/>
  <circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="5.5" fill="${stageColor}" stroke="#FFFFFF" stroke-width="2"/>
  <text x="${Math.min(cx0 + cw - 42, lastX - 6).toFixed(1)}" y="${Math.max(cy0 + 14, lastY - 10).toFixed(1)}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" font-weight="700" fill="${stageColor}">现 ${sr.currentRatio.toFixed(3)}</text>
  ${xTicksSvg}

  <!-- Bottom Panel: Historical Conditional Forward-Return Statistics -->
  <rect x="44" y="540" width="1112" height="252" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="570" font-family="${FONT_SANS}" font-size="15.5" font-weight="700" fill="#0F172A">历史处于同类「${escapeXml(sr.zoneLabel)}」后的风格轮动回测（无未来函数）</text>
  <text x="1132" y="570" text-anchor="end" font-family="${FONT_SANS}" font-size="11" fill="#64748B">使用因果滚动 250 日分位筛选历史同类区间</text>
  <line x1="68" y1="582" x2="1132" y2="582" stroke="#F1F5F9" stroke-width="1"/>
  ${forwardCards}

  <!-- Right Insight Card -->
  <rect x="802" y="600" width="330" height="170" rx="8" fill="${stageBadgeBg}" stroke="#CBD5E1" stroke-width="1"/>
  <text x="820" y="628" font-family="${FONT_SANS}" font-size="13" font-weight="700" fill="#0F172A">顶底预测结论与应对思路</text>
  <text x="820" y="655" font-family="${FONT_SANS}" font-size="12" font-weight="700" fill="${stageColor}">${escapeXml(sr.stageLabel)} · ${escapeXml(sr.predictionLabel)}</text>
  <text x="820" y="682" font-family="${FONT_SANS}" font-size="11.5" fill="#334155">${escapeXml(sr.actionHint.slice(0, 24))}</text>
  <text x="820" y="704" font-family="${FONT_SANS}" font-size="11.5" fill="#334155">${escapeXml(sr.actionHint.slice(24, 48))}</text>
  <text x="820" y="726" font-family="${FONT_SANS}" font-size="11.5" fill="#334155">${escapeXml(sr.actionHint.slice(48, 72))}</text>
  <text x="820" y="754" font-family="${FONT_SANS}" font-size="10.5" fill="#64748B">当前点位：创业板 ${sr.latestGrowthClose.toFixed(0)} / ${escapeXml(sr.dividendName)} ${sr.latestDividendClose.toFixed(0)}</text>

  <!-- Footer -->
  <text x="44" y="818" font-family="${FONT_SANS}" font-size="11.5" font-weight="500" fill="#64748B">A股收盘分析系统引擎，仅供参考，不提供任何建议</text>
  <text x="1156" y="818" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">CARD 07 / GROWTH VS DIVIDEND RATIO</text>
</svg>`);
}

function fmtSignedInt(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  const r = Math.round(val);
  return `${r > 0 ? '+' : ''}${r}`;
}

function fmtSignedYi(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  const abs = Math.abs(val);
  return `${sign}${abs >= 100 ? abs.toFixed(0) : abs.toFixed(1)}亿`;
}

function truncateText(str: string, maxChars: number): string {
  const arr = Array.from(String(str ?? '').trim());
  if (arr.length <= maxChars) return arr.join('');
  return `${arr.slice(0, Math.max(1, maxChars - 1)).join('')}…`;
}

/**
 * Card 8: 底部指标清单 · 周度锁定主线 · 机构股指期货多空 · 四维资金结构 (1200 x 960)
 */
export function buildBottomFundsCardSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, decisionInsights } = payload;
  const bc = decisionInsights?.bottomChecklist;
  const fut = decisionInsights?.institutionalFutures;
  const cf = decisionInsights?.capitalFlowStructure;

  const maturityPct = bc ? Math.max(0, Math.min(100, Math.round(bc.maturityPct))) : 0;
  const maturityColor =
    maturityPct >= 70 ? '#0E7C5A' : maturityPct >= 45 ? '#D97706' : '#C81E1E';
  const weekPlan = bc?.weeklyMainlines;

  // --- Upper Left: 8-row Bottom Checklist ---
  const checklistItems = (bc?.indicators || []).slice(0, 8);
  const checklistSvg =
    checklistItems.length > 0
      ? checklistItems
          .map((item, idx) => {
            const ry = 216 + idx * 33;
            const stColor =
              item.status === 'met'
                ? '#0E7C5A'
                : item.status === 'partial'
                  ? '#D97706'
                  : item.status === 'unmet'
                    ? '#C81E1E'
                    : '#64748B';
            const stBg =
              item.status === 'met'
                ? '#F0FDF4'
                : item.status === 'partial'
                  ? '#FFFBEB'
                  : item.status === 'unmet'
                    ? '#FEF2F2'
                    : '#F1F5F9';
            return `
              <line x1="68" y1="${ry + 21}" x2="594" y2="${ry + 21}" stroke="#F1F5F9" stroke-width="1"/>
              <rect x="68" y="${ry - 3}" width="54" height="19" rx="4" fill="${stBg}"/>
              <text x="95" y="${ry + 10.5}" text-anchor="middle" font-family="${FONT_SANS}" font-size="10.5" font-weight="700" fill="${stColor}">${escapeXml(item.statusLabel)}</text>
              <text x="132" y="${ry + 10.5}" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#0F172A">${escapeXml(truncateText(item.name, 10))}</text>
              <text x="594" y="${ry + 10.5}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="#475569">${escapeXml(truncateText(item.currentReading, 26))}</text>
            `;
          })
          .join('\n')
      : `<text x="331" y="330" text-anchor="middle" font-family="${FONT_SANS}" font-size="13" fill="#94A3B8">待同步历史大底对比数据</text>`;

  // --- Upper Right: 5 Weekly-Locked Bull Mainlines ---
  const mainlines = (weekPlan?.mainlines || []).slice(0, 5);
  const mainlinesSvg =
    mainlines.length > 0
      ? mainlines
          .map((m, idx) => {
            const ry = 186 + idx * 59;
            const stageCol =
              m.stageLabel === '核心长主线'
                ? '#C81E1E'
                : m.stageLabel === '高弹性主线'
                  ? '#EA580C'
                  : m.stageLabel === '压舱石底仓'
                    ? '#2563EB'
                    : '#0E7C5A';
            const stageBg =
              m.stageLabel === '核心长主线'
                ? '#FEF2F2'
                : m.stageLabel === '高弹性主线'
                  ? '#FFF7ED'
                  : m.stageLabel === '压舱石底仓'
                    ? '#EFF6FF'
                    : '#F0FDF4';
            return `
              <rect x="652" y="${ry}" width="484" height="51" rx="7" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="0.9"/>
              <rect x="662" y="${ry + 10}" width="22" height="22" rx="5" fill="#0F172A"/>
              <text x="673" y="${ry + 25.5}" text-anchor="middle" font-family="${FONT_MONO}" font-size="11.5" font-weight="700" fill="#FDE68A">${m.rank}</text>
              <text x="692" y="${ry + 22}" font-family="${FONT_SANS}" font-size="12.5" font-weight="700" fill="#0F172A">${escapeXml(truncateText(m.name, 14))}</text>
              <rect x="976" y="${ry + 8}" width="84" height="19" rx="4" fill="${stageBg}"/>
              <text x="1018" y="${ry + 21}" text-anchor="middle" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="${stageCol}">${escapeXml(m.stageLabel)}</text>
              <text x="1126" y="${ry + 22}" text-anchor="end" font-family="${FONT_MONO}" font-size="12.5" font-weight="700" fill="${stageCol}">${m.convictionScore}分</text>
              <text x="692" y="${ry + 41}" font-family="${FONT_SANS}" font-size="10.5" fill="#64748B">${escapeXml(truncateText(`${m.linkedSectors.slice(0, 3).join('/')} · ${m.confirmationMetric}`, 38))}</text>
            `;
          })
          .join('\n')
      : `<text x="894" y="330" text-anchor="middle" font-family="${FONT_SANS}" font-size="13" fill="#94A3B8">待生成本周锁定主线</text>`;

  // --- Lower Left: Institutional Futures IF/IH/IC/IM ---
  const varieties = fut?.varieties || [];
  const futNetColor = (val: number) => (val > 0 ? '#C81E1E' : val < 0 ? '#0E7C5A' : '#475569');
  const futuresRowsSvg =
    fut && fut.dataSource === 'fuyao_live' && varieties.length > 0
      ? varieties
          .slice(0, 4)
          .map((v, idx) => {
            const ry = 630 + idx * 36;
            return `
              <line x1="68" y1="${ry + 22}" x2="562" y2="${ry + 22}" stroke="#F1F5F9" stroke-width="1"/>
              <text x="68" y="${ry + 11}" font-family="${FONT_MONO}" font-size="11.5" font-weight="700" fill="#0F172A">${escapeXml(v.varietyCode)}</text>
              <text x="92" y="${ry + 11}" font-family="${FONT_SANS}" font-size="10.5" fill="#475569">${escapeXml(v.varietyName || `${v.indexName}股指期货`)}</text>
              <text x="234" y="${ry + 11}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#C81E1E">${Math.round(v.longPosition)}</text>
              <text x="292" y="${ry + 11}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="${futNetColor(v.longChange)}">${fmtSignedInt(v.longChange)}</text>
              <text x="364" y="${ry + 11}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#0E7C5A">${Math.round(v.shortPosition)}</text>
              <text x="422" y="${ry + 11}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="${futNetColor(v.shortChange)}">${fmtSignedInt(v.shortChange)}</text>
              <text x="498" y="${ry + 11}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" font-weight="700" fill="${futNetColor(v.netPosition)}">${fmtSignedInt(v.netPosition)}</text>
              <text x="562" y="${ry + 11}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" font-weight="700" fill="${futNetColor(v.netChange)}">${fmtSignedInt(v.netChange)}</text>
            `;
          })
          .join('\n')
      : `<rect x="68" y="618" width="494" height="106" rx="8" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
         <text x="315" y="666" text-anchor="middle" font-family="${FONT_SANS}" font-size="12.5" fill="#64748B">中金所股指期货席位持仓尚未公布或待实时同步</text>
         <text x="315" y="690" text-anchor="middle" font-family="${FONT_SANS}" font-size="10.5" fill="#94A3B8">通常于交易日 17:00 后由扶摇接口更新（不伪造历史数据）</text>`;

  const primaryFut = varieties.find((v) => v.varietyCode === 'IF') || varieties[0];
  const topLongSeats = (primaryFut?.topLongMembers || []).slice(0, 3);
  const topShortSeats = (primaryFut?.topShortMembers || []).slice(0, 3);
  const seatsSvg =
    topLongSeats.length > 0 || topShortSeats.length > 0
      ? `
        <line x1="68" y1="780" x2="562" y2="780" stroke="#E2E8F0" stroke-width="1"/>
        <text x="68" y="800" font-family="${FONT_SANS}" font-size="11" font-weight="700" fill="#0F172A">${escapeXml(primaryFut?.varietyName || '沪深300股指期货')}(${escapeXml(primaryFut?.varietyCode || 'IF')}) 多头席位 TOP 3</text>
        <text x="328" y="800" font-family="${FONT_SANS}" font-size="11" font-weight="700" fill="#0F172A">${escapeXml(primaryFut?.varietyName || '沪深300股指期货')}(${escapeXml(primaryFut?.varietyCode || 'IF')}) 空头席位 TOP 3</text>
        ${topLongSeats
          .map(
            (m, i) => `
          <text x="68" y="${821 + i * 21}" font-family="${FONT_SANS}" font-size="10.5" fill="#334155">${escapeXml(truncateText(m.companyName, 6))}</text>
          <text x="298" y="${821 + i * 21}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="#C81E1E">${Math.round(m.longPosition)} (${fmtSignedInt(m.longChange)})</text>
        `
          )
          .join('')}
        ${topShortSeats
          .map(
            (m, i) => `
          <text x="328" y="${821 + i * 21}" font-family="${FONT_SANS}" font-size="10.5" fill="#334155">${escapeXml(truncateText(m.companyName, 6))}</text>
          <text x="562" y="${821 + i * 21}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="#0E7C5A">${Math.round(m.shortPosition)} (${fmtSignedInt(m.shortChange)})</text>
        `
          )
          .join('')}
      `
      : `<text x="68" y="828" font-family="${FONT_SANS}" font-size="11" fill="#94A3B8">提示：${escapeXml(truncateText(fut?.dataSourceNote || '机构席位明细将在盘后同步后展示', 44))}</text>`;

  // --- Lower Right: 4-Tier Capital Flow Structure + Big vs Retail Sectors/Stocks ---
  const mt = cf?.marketTiers;
  const isLhbOnly = mt?.label === '仅龙虎榜可得';
  const tierTiles = [
    { label: '两市主力', val: isLhbOnly ? null : mt?.mainNetYi },
    { label: '超大单(机构)', val: isLhbOnly ? null : mt?.superBigNetYi },
    { label: '大单(大户)', val: isLhbOnly ? null : mt?.bigNetYi },
    { label: '小单(散户)', val: isLhbOnly ? null : mt?.smallNetYi },
    { label: '龙虎榜机构', val: mt?.orgLhbNetYi },
  ];
  const tierTilesSvg = tierTiles
    .map((t, i) => {
      const tx = 622 + i * 104;
      const numVal = typeof t.val === 'number' && Number.isFinite(t.val) ? t.val : null;
      const color = numVal === null ? '#64748B' : numVal > 0 ? '#C81E1E' : numVal < 0 ? '#0E7C5A' : '#475569';
      return `
        <rect x="${tx}" y="556" width="96" height="52" rx="7" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="0.9"/>
        <text x="${tx + 48}" y="575" text-anchor="middle" font-family="${FONT_SANS}" font-size="10.5" fill="#64748B">${escapeXml(t.label)}</text>
        <text x="${tx + 48}" y="597" text-anchor="middle" font-family="${FONT_MONO}" font-size="13" font-weight="700" fill="${color}">${fmtSignedYi(numVal)}</text>
      `;
    })
    .join('');

  const bigSectors = (cf?.bigMoneySectors || []).slice(0, 4);
  const retailSectors = (cf?.retailInflowSectors || []).slice(0, 4);
  const bigStocks = (cf?.bigMoneyStocks || []).slice(0, 4);
  const retailStocks = (cf?.retailInflowStocks || []).slice(0, 4);

  const renderFlowMiniList = (
    items: Array<{ name: string; val: number | null; pct: number }>,
    xLeft: number,
    xRight: number,
    yStart: number,
    masked: boolean,
    accent: string
  ) =>
    items.length > 0
      ? items
          .map((it, idx) => {
            const y = yStart + idx * 24;
            const displayName = masked ? maskStockName(it.name) : truncateText(it.name, 7);
            return `
              <text x="${xLeft}" y="${y}" font-family="${FONT_SANS}" font-size="11" fill="#0F172A">${escapeXml(displayName)}</text>
              <text x="${xRight - 58}" y="${y}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" font-weight="700" fill="${accent}">${fmtSignedYi(it.val)}</text>
              <text x="${xRight}" y="${y}" text-anchor="end" font-family="${FONT_MONO}" font-size="10" fill="${pctColor(it.pct)}">${it.pct >= 0 ? '+' : ''}${it.pct.toFixed(1)}%</text>
            `;
          })
          .join('')
      : `<text x="${xLeft}" y="${yStart + 24}" font-family="${FONT_SANS}" font-size="10.5" fill="#94A3B8">暂无数据</text>`;

  return addWatermarkOverlay(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="960" viewBox="0 0 1200 960">
  <rect width="1200" height="960" fill="#F5F6F8"/>

  <!-- Top Header Band -->
  <rect width="1200" height="94" fill="#0F172A"/>
  <text x="44" y="32" font-family="${FONT_SANS}" font-size="22" font-weight="700" fill="#FFFFFF">底部指标清单 · 周度主线 · 机构期指与四维资金</text>
  <text x="44" y="56" font-family="${FONT_SANS}" font-size="12" font-weight="500" fill="#FDE68A">版权所有，禁止转载，分析源于：深度思考</text>
  <text x="44" y="78" font-family="${FONT_SANS}" font-size="12" fill="#94A3B8">数据来源：同花顺 · 东方财富四维资金与两融</text>
  <text x="1156" y="44" text-anchor="end" font-family="${FONT_MONO}" font-size="19" font-weight="700" fill="${maturityPct >= 70 ? '#34D399' : maturityPct >= 45 ? '#FBBF24' : '#FCA5A5'}">底部成熟度 ${maturityPct}% · ${escapeXml(bc?.stageLabel || '待评估')}</text>
  <text x="1156" y="70" text-anchor="end" font-family="${FONT_SANS}" font-size="12" fill="#CBD5E1">${weekPlan ? `主线周锁 ${escapeXml(weekPlan.weekKey)}（至 ${escapeXml(weekPlan.lockExpiresAt)}） · ` : ''}${escapeXml(tradeDate)}</text>

  <!-- Upper Left: Historical Bottom Checklist -->
  <rect x="44" y="108" width="574" height="382" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="138" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">历次大底规律指标清单（8 维对照）</text>
  <text x="594" y="138" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" font-weight="700" fill="${maturityColor}">满足 ${bc?.metCount ?? 0} · 部分 ${bc?.partialCount ?? 0} · 未满 ${bc?.unmetCount ?? 0}</text>

  <rect x="68" y="152" width="526" height="11" rx="5.5" fill="#E2E8F0"/>
  <rect x="68" y="152" width="${Math.max(8, (maturityPct / 100) * 526).toFixed(1)}" height="11" rx="5.5" fill="${maturityColor}"/>
  <text x="68" y="181" font-family="${FONT_SANS}" font-size="11" fill="#0E7C5A">已满足：${escapeXml(truncateText((bc?.metSummary || '暂无').replace(/^已满足\s*\d+\s*项[：:]/, '').replace(/[。；]$/, ''), 42))}</text>
  <text x="68" y="199" font-family="${FONT_SANS}" font-size="11" fill="#C81E1E">仍欠缺：${escapeXml(truncateText((bc?.missingSummary || '暂无').replace(/^仍欠缺(?:\/待巩固)?[：:]/, '').replace(/[。；]$/, ''), 42))}</text>
  <line x1="68" y1="208" x2="594" y2="208" stroke="#E2E8F0" stroke-width="1"/>
  ${checklistSvg}

  <!-- Upper Right: Weekly Locked Bull Mainlines -->
  <rect x="632" y="108" width="524" height="382" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="652" y="138" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">后期牛市预计主线（周度锁定 ≥7 天）</text>
  <rect x="1028" y="121" width="108" height="22" rx="5" fill="#FFFBEB" stroke="#FDE68A" stroke-width="1"/>
  <text x="1082" y="136" text-anchor="middle" font-family="${FONT_MONO}" font-size="10.5" font-weight="700" fill="#B45309">${escapeXml(weekPlan?.weekKey || '本周锁定')}</text>
  <text x="652" y="160" font-family="${FONT_SANS}" font-size="11" fill="#64748B">${weekPlan ? escapeXml(`锁定窗口：${weekPlan.lockedAt} 至 ${weekPlan.lockExpiresAt}（至少 7 天稳定不变）`) : '按周固化核心方向，避免逐日反复切换'}</text>
  <line x1="652" y1="172" x2="1136" y2="172" stroke="#F1F5F9" stroke-width="1"/>
  ${mainlinesSvg}

  <!-- Lower Left: Institutional Index Futures Positions -->
  <rect x="44" y="506" width="542" height="394" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="68" y="538" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">机构今日股指期货多空持仓与变化</text>
  <text x="562" y="538" text-anchor="end" font-family="${FONT_SANS}" font-size="11.5" font-weight="700" fill="${fut && fut.totalNetChange > 0 ? '#C81E1E' : fut && fut.totalNetChange < 0 ? '#0E7C5A' : '#64748B'}">${escapeXml(fut?.biasLabel || '暂无实盘数据')}</text>

  <rect x="68" y="554" width="494" height="44" rx="8" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="0.9"/>
  <text x="84" y="574" font-family="${FONT_SANS}" font-size="11" fill="#64748B">四品种合计净持仓</text>
  <text x="84" y="591" font-family="${FONT_MONO}" font-size="14" font-weight="700" fill="${fut ? futNetColor(fut.totalNet) : '#64748B'}">${fut && fut.dataSource === 'fuyao_live' ? fmtSignedInt(fut.totalNet) : '—'} 手</text>
  <text x="272" y="574" font-family="${FONT_SANS}" font-size="11" fill="#64748B">今日净变化</text>
  <text x="272" y="591" font-family="${FONT_MONO}" font-size="14" font-weight="700" fill="${fut ? futNetColor(fut.totalNetChange) : '#64748B'}">${fut && fut.dataSource === 'fuyao_live' ? fmtSignedInt(fut.totalNetChange) : '—'} 手</text>
  <text x="454" y="574" font-family="${FONT_SANS}" font-size="11" fill="#64748B">数据结算日</text>
  <text x="454" y="591" font-family="${FONT_MONO}" font-size="12.5" fill="#0F172A">${escapeXml(fut?.tradeDate || tradeDate)}</text>

  <text x="68" y="618" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">品种</text>
  <text x="234" y="618" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">多单</text>
  <text x="292" y="618" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">多Δ</text>
  <text x="364" y="618" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">空单</text>
  <text x="422" y="618" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">空Δ</text>
  <text x="498" y="618" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">净持仓</text>
  <text x="562" y="618" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" font-weight="600" fill="#64748B">净Δ</text>
  ${futuresRowsSvg}
  ${seatsSvg}

  <!-- Lower Right: 4-Tier Capital Flow + Big Money vs Retail -->
  <rect x="600" y="506" width="556" height="394" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="622" y="538" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">主力 / 大户 / 机构 / 散户资金流向</text>
  <text x="1134" y="538" text-anchor="end" font-family="${FONT_SANS}" font-size="11.5" font-weight="700" fill="${mt && mt.mainNetYi > 0 ? '#C81E1E' : mt && mt.mainNetYi < 0 ? '#0E7C5A' : '#64748B'}">${escapeXml(mt?.label || '仅龙虎榜可得')}</text>
  ${tierTilesSvg}

  <line x1="622" y1="622" x2="1134" y2="622" stroke="#E2E8F0" stroke-width="1"/>
  <text x="622" y="644" font-family="${FONT_SANS}" font-size="11.5" font-weight="700" fill="#C81E1E">大额资金流入 TOP 板块</text>
  <text x="890" y="644" font-family="${FONT_SANS}" font-size="11.5" font-weight="700" fill="#D97706">散户小单流入 TOP 板块</text>
  ${renderFlowMiniList(
    bigSectors.map((s) => ({ name: s.name, val: s.mainNetYi, pct: s.pctChange })),
    622,
    866,
    668,
    false,
    '#C81E1E'
  )}
  <line x1="878" y1="634" x2="878" y2="878" stroke="#F1F5F9" stroke-width="1"/>
  ${renderFlowMiniList(
    retailSectors.map((s) => ({ name: s.name, val: s.smallNetYi, pct: s.pctChange })),
    890,
    1134,
    668,
    false,
    '#D97706'
  )}

  <line x1="622" y1="756" x2="1134" y2="756" stroke="#F1F5F9" stroke-width="1"/>
  <text x="622" y="776" font-family="${FONT_SANS}" font-size="11.5" font-weight="700" fill="#C81E1E">大额资金流入 TOP 个股(脱敏)</text>
  <text x="890" y="776" font-family="${FONT_SANS}" font-size="11.5" font-weight="700" fill="#D97706">散户小单流入 TOP 个股(脱敏)</text>
  ${renderFlowMiniList(
    bigStocks.map((s) => ({ name: s.name, val: s.mainNetYi, pct: s.pctChange })),
    622,
    866,
    800,
    true,
    '#C81E1E'
  )}
  ${renderFlowMiniList(
    retailStocks.map((s) => ({ name: s.name, val: s.smallNetYi, pct: s.pctChange })),
    890,
    1134,
    800,
    true,
    '#D97706'
  )}

  <!-- Footer -->
  <text x="44" y="936" font-family="${FONT_SANS}" font-size="11.5" font-weight="500" fill="#64748B">A股收盘分析系统引擎，仅供参考，不提供任何建议</text>
  <text x="1156" y="936" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">CARD 08 / BOTTOM CHECKLIST · FUTURES · 4-TIER FUNDS</text>
</svg>`);
}
