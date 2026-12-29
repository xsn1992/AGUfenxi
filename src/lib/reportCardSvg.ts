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

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="820" viewBox="0 0 1200 820">
  <rect width="1200" height="820" fill="#F5F6F8"/>

  <!-- Top Header Band -->
  <rect width="1200" height="84" fill="#0F172A"/>
  <text x="44" y="42" font-family="${FONT_SANS}" font-size="24" font-weight="700" fill="#FFFFFF">A股收盘量化总览 · 收评</text>
  <text x="44" y="66" font-family="${FONT_SANS}" font-size="12.5" fill="#94A3B8">数据来源：同花顺扶摇 Financial-API · 交易日 ${escapeXml(tradeDate)}</text>
  <text x="1156" y="44" text-anchor="end" font-family="${FONT_MONO}" font-size="18" font-weight="600" fill="#FFFFFF">${escapeXml(tradeDate)}</text>
  <text x="1156" y="65" text-anchor="end" font-family="${FONT_SANS}" font-size="12" fill="#CBD5E1">明日倾向：${escapeXml(forecast.overallBias)} · 仓位 ${escapeXml(forecast.recommendedPositionPct)}</text>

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

  <!-- Right Key Conclusion -->
  <text x="774" y="156" font-family="${FONT_SANS}" font-size="12" font-weight="600" fill="#64748B">收盘定调与操作锚点</text>
  <text x="774" y="186" font-family="${FONT_SANS}" font-size="20" font-weight="700" fill="#0F172A">${escapeXml(forecast.overallBias)}</text>
  <text x="774" y="210" font-family="${FONT_SANS}" font-size="13" fill="#475569">建议总仓位：${escapeXml(forecast.recommendedPositionPct)}</text>
  <text x="774" y="238" font-family="${FONT_SANS}" font-size="12" fill="#475569">${escapeXml(marketSentiment.advice.slice(0, 28))}</text>
  <text x="774" y="258" font-family="${FONT_SANS}" font-size="12" fill="#475569">${escapeXml(marketSentiment.advice.slice(28, 56))}</text>
  <text x="774" y="278" font-family="${FONT_SANS}" font-size="12" fill="#475569">${escapeXml(marketSentiment.advice.slice(56, 86))}</text>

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
  <text x="44" y="796" font-family="${FONT_SANS}" font-size="11" fill="#94A3B8">A股收盘量化复盘引擎 · 量化数据自动生成，仅供参考，不构成任何投资建议</text>
  <text x="1156" y="796" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">CARD 01 / OVERVIEW</text>
</svg>`;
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

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
  <rect width="1200" height="800" fill="#F5F6F8"/>

  <!-- Top Header Band -->
  <rect width="1200" height="84" fill="#0F172A"/>
  <text x="44" y="42" font-family="${FONT_SANS}" font-size="24" font-weight="700" fill="#FFFFFF">市场综合情绪拆解与连板天梯 · 收评</text>
  <text x="44" y="66" font-family="${FONT_SANS}" font-size="12.5" fill="#94A3B8">情绪分档：0-24 极度冰点 · 25-41 冰点偏冷 · 42-61 中性震荡 · 62-77 偏暖活跃 · 78-100 过热警惕</text>
  <text x="1156" y="44" text-anchor="end" font-family="${FONT_MONO}" font-size="22" font-weight="700" fill="${sColor === '#D97706' ? '#FBBF24' : '#F87171'}">${marketSentiment.score} 分</text>
  <text x="1156" y="65" text-anchor="end" font-family="${FONT_SANS}" font-size="12" fill="#CBD5E1">${escapeXml(marketSentiment.label)} · ${escapeXml(tradeDate)}</text>

  <!-- Card Top Left: 5-Factor Breakdown -->
  <rect x="44" y="108" width="532" height="356" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="72" y="142" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">市场综合情绪五维拆解</text>
  <text x="72" y="162" font-family="${FONT_SANS}" font-size="11.5" fill="#64748B">当前综合得分 ${marketSentiment.score} 分（${escapeXml(marketSentiment.label)}）</text>
  <line x1="72" y1="172" x2="532" y2="172" stroke="#F1F5F9" stroke-width="1"/>
  ${factorBars}

  <!-- Card Top Right: Consecutive Limit-Up Ladder -->
  <rect x="608" y="108" width="548" height="356" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="636" y="142" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="#0F172A">近 8 个交易日连板天梯</text>
  <text x="636" y="162" font-family="${FONT_SANS}" font-size="11.5" fill="#64748B">追踪短线接力高度与梯队断层风险</text>
  <text x="1128" y="144" text-anchor="end" font-family="${FONT_MONO}" font-size="13" font-weight="600" fill="#0F172A">最高 ${marketSentiment.maxBoardHeight} 板</text>
  <line x1="636" y1="${chartBaseY}" x2="1128" y2="${chartBaseY}" stroke="#CBD5E1" stroke-width="1"/>
  ${ladderCols}
  <!-- Legend -->
  <rect x="876" y="438" width="10" height="10" fill="#F87171"/>
  <text x="892" y="447" font-family="${FONT_SANS}" font-size="11" fill="#475569">2板</text>
  <rect x="936" y="438" width="10" height="10" fill="#DC2626"/>
  <text x="952" y="447" font-family="${FONT_SANS}" font-size="11" fill="#475569">3板</text>
  <rect x="996" y="438" width="10" height="10" fill="#991B1B"/>
  <text x="1012" y="447" font-family="${FONT_SANS}" font-size="11" fill="#475569">4板及以上</text>
  <text x="636" y="447" font-family="${FONT_SANS}" font-size="11" fill="#64748B">今日高标：${escapeXml(ladder[0]?.highBoardNames.slice(0, 2).map(maskHighBoardLabel).join('、') || '首板主导')}</text>

  <!-- Card Bottom Left: 8-Index Sentiment Horizontal Bars -->
  <rect x="44" y="488" width="532" height="258" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="72" y="518" font-family="${FONT_SANS}" font-size="15" font-weight="700" fill="#0F172A">八大指数情绪温度对比</text>
  ${idxBars}

  <!-- Card Bottom Right: Tomorrow Forecast Scenarios -->
  <rect x="608" y="488" width="548" height="258" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="636" y="518" font-family="${FONT_SANS}" font-size="15" font-weight="700" fill="#0F172A">明日行情三情景概率推演（${escapeXml(forecast.overallBias)}）</text>
  ${scenRows}

  <!-- Footer -->
  <text x="44" y="776" font-family="${FONT_SANS}" font-size="11" fill="#94A3B8">A股收盘量化复盘引擎 · 量化数据自动生成，仅供参考，不构成任何投资建议</text>
  <text x="1156" y="776" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">CARD 02 / SENTIMENT &amp; LADDER</text>
</svg>`;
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

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="880" viewBox="0 0 1200 880">
  <rect width="1200" height="880" fill="#F5F6F8"/>

  <!-- Top Header Band -->
  <rect width="1200" height="84" fill="#0F172A"/>
  <text x="44" y="42" font-family="${FONT_SANS}" font-size="24" font-weight="700" fill="#FFFFFF">行业板块五维量化评分 · 收评</text>
  <text x="44" y="66" font-family="${FONT_SANS}" font-size="12.5" fill="#94A3B8">五维权重：动量 25 分 · 承接 20 分 · 流动性 20 分 · 涨停催化 20 分 · 资金龙虎 15 分（满分 100）</text>
  <text x="1156" y="44" text-anchor="end" font-family="${FONT_MONO}" font-size="18" font-weight="600" fill="#FFFFFF">${escapeXml(tradeDate)}</text>
  <text x="1156" y="65" text-anchor="end" font-family="${FONT_SANS}" font-size="12" fill="#CBD5E1">共评估 ${sectors.length} 个行业板块</text>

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
  <text x="456" y="170" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="#64748B">五维量化评分构成（满分 100）</text>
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
  <text x="44" y="854" font-family="${FONT_SANS}" font-size="11" fill="#94A3B8">A股收盘量化复盘引擎 · 量化数据自动生成，仅供参考，不构成任何投资建议</text>
  <text x="1156" y="854" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="#94A3B8">CARD 03 / SECTORS</text>
</svg>`;
}
