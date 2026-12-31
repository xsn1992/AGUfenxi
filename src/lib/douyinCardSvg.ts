import type { MarketOverviewPayload } from '../types/market';
import { addWatermarkOverlay, escapeXml } from './reportCardSvg';

const FONT_SANS = 'Noto Sans SC, PingFang SC, Microsoft YaHei, sans-serif';
const FONT_MONO = 'JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace';

const HEADER_COPYRIGHT = '版权所有，禁止转载，分析源于：深度思考';
const HEADER_SOURCE = '数据来源：同花顺';
const FOOTER_TEXT = 'A股收盘分析系统引擎，仅供参考，不提供任何建议';

export type DouyinChartKind =
  | 'overview'
  | 'sentiment'
  | 'sectors'
  | 'concepts'
  | 'positions'
  | 'deep'
  | 'ratio'
  | 'funds';

/**
 * Terms that Douyin OCR / financial-compliance review commonly flags or throttles.
 * Used both by our deterministic rewriter and automated compliance unit tests.
 */
export const DOUYIN_SVG_BANNED_TERMS = [
  '买入',
  '卖出',
  '抄底',
  '逃顶',
  '加仓',
  '减仓',
  '重仓',
  '空仓',
  '满仓',
  '底仓',
  '仓位',
  '低吸',
  '高抛',
  '止盈',
  '止损',
  '建仓',
  '荐股',
  '牛股',
  '妖股',
  '翻倍',
  '暴涨',
  '稳赚',
  '必涨',
  '保本',
  '跟单',
  '私信',
  '加群',
  '微信',
  'V信',
  '公众号',
  '二维码',
  '导流',
  '操作建议',
  '投资建议',
  '操作锚点',
  '弱势回避',
  '风险回避',
  '回避',
  '关注个股',
  '代表标的',
  '龙头股',
  '积极配置',
  '逢高减配',
  '激进试错',
  '偏多试错',
  '试错',
  '强攻',
  '大面',
  '量化',
  '防守控仓',
  '控仓',
  '追高',
  '割肉',
  '梭哈',
  '满融',
  '目标价',
];

function num(n: number | null | undefined, fallback = 0): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, num(n, min)));
}

function shortDateCn(tradeDate: string): string {
  const m = tradeDate.match(/^\d{4}-(\d{2})-(\d{2})$/);
  if (!m) return tradeDate;
  return `${Number(m[1])}月${Number(m[2])}日`;
}

function trunc(text: string, maxLen: number): string {
  const arr = Array.from(text.trim());
  if (arr.length <= maxLen) return text.trim();
  return `${arr.slice(0, Math.max(1, maxLen - 1)).join('')}…`;
}

function parseBandNumbers(band: string, fallback = 45): [number, number] {
  const nums = (band || '').match(/\d+/g)?.map(Number) || [];
  if (nums.length >= 2) return [Math.max(0, Math.min(100, nums[0])), Math.max(0, Math.min(100, nums[1]))];
  if (nums.length === 1) {
    const v = Math.max(0, Math.min(100, nums[0]));
    return [Math.max(0, v - 5), Math.min(100, v + 5)];
  }
  return [Math.max(0, fallback - 5), Math.min(100, fallback + 5)];
}

/**
 * Rewrite dynamic report/market sentences into natural, easy-to-understand Chinese
 * that avoids Douyin OCR financial-advice & diversion triggers while preserving meaning.
 */
export function sanitizeDouyinText(input: string): string {
  if (!input) return '';
  let out = input;

  // Strip stock codes (6-digit with optional .SH/.SZ/.BJ) and masked stock names
  out = out.replace(/\b\d{6}\.(?:SH|SZ|BJ)\b/gi, '');
  out = out.replace(/（\d{6}）|\(\d{6}\)/g, '');
  out = out.replace(/\b[0368]\d{5}\b/g, '');
  out = out.replace(/[\u4e00-\u9fa5A-Za-z0-9]{1,4}\*{1,2}/g, '');

  const replacements: Array<[RegExp, string]> = [
    [/操作建议|投资建议/g, '数据观察'],
    [/建议总?仓位/g, '热度区间'],
    [/操作锚点/g, '盘面特征'],
    [/弱势回避|风险回避/g, '走弱观察'],
    [/注意回避/g, '留意波动'],
    [/回避/g, '谨慎观察'],
    [/关注个股|代表标的/g, '板块特征'],
    [/龙头股/g, '领涨方向'],
    [/偏多试错/g, '偏强震荡'],
    [/激进试错|试错/g, '活跃'],
    [/高开强攻/g, '偏强开局'],
    [/强攻/g, '偏强运行'],
    [/防守控仓|控仓/g, '偏稳观察'],
    [/顶部防守区/g, '高位拥挤区'],
    [/偏高减仓区/g, '偏高观察区'],
    [/中枢底仓区/g, '中枢震荡区'],
    [/左侧低吸区/g, '偏低蓄势区'],
    [/底部重仓区/g, '低位关注区'],
    [/分批止盈/g, '留意波动'],
    [/逢高减配/g, '压力测试'],
    [/持有轮动/g, '结构轮动'],
    [/分批加仓/g, '关注承接'],
    [/积极配置/g, '跟踪企稳'],
    [/低吸高抛/g, '区间震荡'],
    [/低吸/g, '承接'],
    [/高抛/g, '兑现'],
    [/追高/g, '高位波动'],
    [/减仓锚点/g, '上沿参考'],
    [/低吸锚点/g, '下沿参考'],
    [/买入|建仓|加仓|抄底|重仓|满仓|空仓|底仓|仓位/g, ''],
    [/卖出|减仓|逃顶|止盈|止损|割肉|梭哈|跟单/g, ''],
    [/大面蔓延/g, '分歧显著'],
    [/大面率/g, '深幅回落比'],
    [/大面/g, '大幅回落'],
    [/量能支撑/g, '量能活跃'],
    [/做均线承接与\s*T\+0[，,]?\s*高潮脉冲兑现/g, '呈现板块轮动与情绪起伏特征'],
    [/T\+0/g, '日内波动'],
    [/高潮脉冲兑现/g, '冲高后分歧加大'],
    [/顺势锁定核心前排分歧回封机会[，,]?\s*切忌盲目跟风后排杂毛/g, '关注前排板块承接强度与后排分化情况'],
    [/优先收缩高位亏损头寸[，,]?\s*等待恐慌盘出清与冰点拐点信号/g, '观察高位板块波动及情绪企稳信号'],
    [/支持?位?|支撑位?/g, '下沿参考'],
    [/阻力位?|压力位?/g, '上沿参考'],
    [/荐股|牛股|妖股|稳赚|必涨|保本|翻倍|暴涨|目标价/g, ''],
    [/私信|加群|微信|V信|公众号|二维码|导流/g, ''],
    [/量化/g, '统计'],
    [/个股/g, '标的'],
    [/（\s*）/g, ''],
    [/\(\s*\)/g, ''],
    [/\s{2,}/g, ' '],
  ];

  for (const [pattern, target] of replacements) {
    out = out.replace(pattern, target);
  }

  return out.replace(/[，,、；;]\s*[，,、；;]+/g, '，').trim();
}

export function checkDouyinSvgCompliance(svg: string): string[] {
  // Strip XML tags so we check visible text & titles only
  const plainText = svg.replace(/<[^>]+>/g, ' ');
  const hits: string[] = [];
  for (const term of DOUYIN_SVG_BANNED_TERMS) {
    if (plainText.includes(term)) hits.push(term);
  }
  if (/\d{6}\.(SH|SZ|BJ)/i.test(plainText)) hits.push('INDEX_OR_STOCK_CODE');
  if (/\*{2}/.test(plainText)) hits.push('MASKED_NAME');
  return hits;
}

function sentimentColor(score: number): string {
  if (score >= 78) return '#DC2626';
  if (score >= 62) return '#EA580C';
  if (score >= 42) return '#D97706';
  if (score >= 25) return '#0284C7';
  return '#0F766E';
}

function safeSectorCategory(category: string): string {
  if (category === 'strong_main') return '领涨活跃';
  if (category === 'active_rotation') return '轮动偏强';
  if (category === 'defensive_dip') return '抗跌整理';
  return '走弱观察';
}

function safeStageLabel(stage: string): string {
  if (stage === 'top_alert') return '高位拥挤区';
  if (stage === 'distribution') return '偏高观察区';
  if (stage === 'balanced') return '中枢震荡区';
  if (stage === 'accumulation') return '偏低蓄势区';
  return '低位关注区';
}

function safeBiasLabel(bias: string): string {
  if (bias.includes('偏多') || bias.includes('强')) return '偏强震荡';
  if (bias.includes('防守') || bias.includes('弱')) return '偏弱承压';
  return '结构轮动';
}

function safeScenarioName(name: string, tone: 'bull' | 'neutral' | 'bear'): string {
  if (tone === 'bull') return '偏强延续情景';
  if (tone === 'bear') return '偏弱承压情景';
  return name.includes('震荡') ? sanitizeDouyinText(name) : '震荡分化情景';
}

function buildChrome(params: {
  title: string;
  rightTop: string;
  rightBottom: string;
  pageTag: string;
  accentColor?: string;
}): { top: string; bottom: string } {
  return {
    top: `
  <rect width="1080" height="128" fill="#0F172A"/>
  <rect x="0" y="124" width="1080" height="4" fill="${params.accentColor ?? '#F59E0B'}"/>
  <text x="44" y="48" font-family="${FONT_SANS}" font-size="29" font-weight="700" fill="#FFFFFF">${escapeXml(params.title)}</text>
  <text x="44" y="79" font-family="${FONT_SANS}" font-size="15.5" font-weight="500" fill="#FDE68A">${escapeXml(HEADER_COPYRIGHT)}</text>
  <text x="44" y="106" font-family="${FONT_SANS}" font-size="15" fill="#94A3B8">${escapeXml(HEADER_SOURCE)}</text>
  <text x="1036" y="48" text-anchor="end" font-family="${FONT_MONO}" font-size="21" font-weight="700" fill="#FFFFFF">${escapeXml(params.rightTop)}</text>
  <text x="1036" y="82" text-anchor="end" font-family="${FONT_SANS}" font-size="15" fill="#CBD5E1">${escapeXml(params.rightBottom)}</text>
  <!-- CHROME_TOP_END -->`,
    bottom: `<!-- CHROME_BOTTOM_START -->
  <line x1="44" y1="1384" x2="1036" y2="1384" stroke="#E2E8F0" stroke-width="1"/>
  <text x="44" y="1414" font-family="${FONT_SANS}" font-size="14.5" font-weight="500" fill="#64748B">${escapeXml(FOOTER_TEXT)}</text>
  <text x="1036" y="1414" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" fill="#94A3B8">${escapeXml(params.pageTag)}</text>`,
  };
}

function makeSparkline(
  closes: number[],
  x: number,
  y: number,
  w: number,
  h: number,
  stroke: string
): string {
  const pts = closes.filter((v) => Number.isFinite(v));
  if (pts.length < 2) return '';
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = Math.max(1e-6, max - min);
  const d = pts
    .map((v, i) => {
      const px = x + (i / (pts.length - 1)) * w;
      const py = y + h - ((v - min) / span) * h;
      return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
    })
    .join(' ');
  return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`;
}

/**
 * Douyin Card 1/5 (1080 x 1440, 3:4): A股收盘数据全景
 */
export function buildDouyinOverviewSvg(payload: MarketOverviewPayload): string {
  const {
    tradeDate,
    totalTurnoverYi,
    indices,
    indexSentiments,
    marketSentiment,
    limitStats,
    sectors,
    forecast,
    topBottom,
  } = payload;
  const sColor = sentimentColor(marketSentiment.score);
  const gx = 190;
  const gy = 304;
  const gr = 78;
  const circ = Math.PI * gr;
  const dashOffset = circ * (1 - clamp(marketSentiment.score, 0, 100) / 100);
  const turnoverText =
    totalTurnoverYi >= 10000
      ? `${(totalTurnoverYi / 10000).toFixed(2)}万亿`
      : `${Math.round(totalTurnoverYi)}亿`;
  const sealPct = `${(num(limitStats.sealRate) * 100).toFixed(1)}%`;

  const biasText = safeBiasLabel(forecast.overallBias);
  const safeSummary = trunc(
    sanitizeDouyinText(
      `两市成交约${turnoverText}，量比${num(topBottom.overallVolumeRatio, 1).toFixed(2)}（${topBottom.overallVolumeLabel}）。涨停${limitStats.limitUpCount}家、跌停${limitStats.limitDownCount}家，封板率${sealPct}，盘面偏向${biasText}，板块呈结构轮动特征。`
    ),
    68
  );

  // 8 index cards (2 columns x 4 rows)
  const sentMap = new Map(indexSentiments.map((s) => [s.thscode, s]));
  const idxCards = indices
    .slice(0, 8)
    .map((idx, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = 44 + col * 504;
      const cy = 468 + row * 176;
      const s = sentMap.get(idx.thscode);
      const up = idx.pctChange >= 0;
      const pColor = up ? '#C81E1E' : '#0E7C5A';
      const scColor = sentimentColor(s?.score ?? 50);
      const recent = idx.history.slice(-24).map((b) => b.close);
      const rangeLow = s ? Math.round(s.support) : Math.round(idx.lowPrice);
      const rangeHigh = s ? Math.round(s.resistance) : Math.round(idx.highPrice);

      return `
  <g>
    <rect x="${cx}" y="${cy}" width="488" height="162" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
    <text x="${cx + 22}" y="${cy + 34}" font-family="${FONT_SANS}" font-size="20" font-weight="700" fill="#0F172A">${escapeXml(idx.name)}</text>
    <text x="${cx + 466}" y="${cy + 33}" text-anchor="end" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="${scColor}">温度 ${s?.score ?? 50} · ${escapeXml(s?.label ?? '震荡')}</text>
    <text x="${cx + 22}" y="${cy + 78}" font-family="${FONT_MONO}" font-size="30" font-weight="700" fill="${pColor}">${idx.lastPrice.toFixed(2)}</text>
    <text x="${cx + 216}" y="${cy + 76}" font-family="${FONT_MONO}" font-size="20" font-weight="600" fill="${pColor}">${up ? '+' : ''}${idx.pctChange.toFixed(2)}%</text>
    ${makeSparkline(recent, cx + 298, cy + 48, 166, 46, pColor)}
    <line x1="${cx + 22}" y1="${cy + 114}" x2="${cx + 466}" y2="${cy + 114}" stroke="#F1F5F9" stroke-width="1"/>
    <text x="${cx + 22}" y="${cy + 142}" font-family="${FONT_SANS}" font-size="14.5" fill="#64748B">成交 ${Math.round(idx.turnoverYi)}亿</text>
    <text x="${cx + 466}" y="${cy + 142}" text-anchor="end" font-family="${FONT_MONO}" font-size="14.5" fill="#475569">下沿 ${rangeLow} / 上沿 ${rangeHigh}</text>
  </g>`;
    })
    .join('\n');

  const top3 = sectors.slice(0, 3);
  const weak2 = sectors.slice(-2).reverse();
  const topChips = top3
    .map((sec, i) => {
      const bx = 44 + i * 338;
      return `
  <g>
    <rect x="${bx}" y="1214" width="322" height="72" rx="10" fill="#FEF2F2" stroke="#FECACA" stroke-width="1"/>
    <text x="${bx + 16}" y="1244" font-family="${FONT_SANS}" font-size="18" font-weight="700" fill="#991B1B">${escapeXml(trunc(sec.name, 7))}</text>
    <text x="${bx + 306}" y="1244" text-anchor="end" font-family="${FONT_MONO}" font-size="17" font-weight="700" fill="#C81E1E">${sec.score}分</text>
    <text x="${bx + 16}" y="1272" font-family="${FONT_MONO}" font-size="14.5" fill="#7F1D1D">${sec.pctChange >= 0 ? '+' : ''}${sec.pctChange.toFixed(2)}% · ${Math.round(sec.turnoverYi)}亿 · 领涨活跃</text>
  </g>`;
    })
    .join('\n');

  const weakChips = weak2
    .map((sec, i) => {
      const bx = 44 + i * 504;
      return `
  <g>
    <rect x="${bx}" y="1298" width="488" height="66" rx="10" fill="#F0FDF4" stroke="#BBF7D0" stroke-width="1"/>
    <text x="${bx + 16}" y="1328" font-family="${FONT_SANS}" font-size="17" font-weight="700" fill="#166534">${escapeXml(trunc(sec.name, 8))} · 走弱观察</text>
    <text x="${bx + 472}" y="1328" text-anchor="end" font-family="${FONT_MONO}" font-size="16" font-weight="700" fill="#0E7C5A">${sec.score}分</text>
    <text x="${bx + 16}" y="1352" font-family="${FONT_MONO}" font-size="14" fill="#166534">涨跌幅 ${sec.pctChange >= 0 ? '+' : ''}${sec.pctChange.toFixed(2)}% · 成交额 ${Math.round(sec.turnoverYi)}亿 · 留意波动</text>
  </g>`;
    })
    .join('\n');

  const chrome = buildChrome({
    title: `A股收盘数据全景 · ${shortDateCn(tradeDate)}`,
    rightTop: `${marketSentiment.score} 分`,
    rightBottom: `市场温度：${marketSentiment.label}`,
    pageTag: 'DOUYIN 01 / 08',
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" viewBox="0 0 1080 1440">
  <rect width="1080" height="1440" fill="#F5F6F8"/>
  ${chrome.top}

  <!-- Hero Summary Card -->
  <rect x="44" y="152" width="992" height="258" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <path d="M ${gx - gr} ${gy} A ${gr} ${gr} 0 0 1 ${gx + gr} ${gy}" fill="none" stroke="#E2E8F0" stroke-width="18" stroke-linecap="round"/>
  <path d="M ${gx - gr} ${gy} A ${gr} ${gr} 0 0 1 ${gx + gr} ${gy}" fill="none" stroke="${sColor}" stroke-width="18" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"/>
  <text x="${gx}" y="${gy - 18}" text-anchor="middle" font-family="${FONT_MONO}" font-size="46" font-weight="700" fill="#0F172A">${marketSentiment.score}</text>
  <text x="${gx}" y="${gy + 12}" text-anchor="middle" font-family="${FONT_SANS}" font-size="18" font-weight="700" fill="${sColor}">${escapeXml(marketSentiment.label)}</text>
  <text x="${gx - gr}" y="${gy + 38}" font-family="${FONT_SANS}" font-size="13.5" fill="#94A3B8">0 冰点</text>
  <text x="${gx + gr}" y="${gy + 38}" text-anchor="end" font-family="${FONT_SANS}" font-size="13.5" fill="#94A3B8">100 过热</text>

  <!-- 2x2 Key Metrics -->
  <line x1="336" y1="180" x2="336" y2="336" stroke="#E2E8F0" stroke-width="1"/>
  <text x="366" y="206" font-family="${FONT_SANS}" font-size="15.5" fill="#64748B">沪深成交额</text>
  <text x="366" y="246" font-family="${FONT_MONO}" font-size="30" font-weight="700" fill="#0F172A">${escapeXml(turnoverText)}</text>
  <text x="366" y="286" font-family="${FONT_SANS}" font-size="15.5" fill="#64748B">封板率 / 炸板</text>
  <text x="366" y="324" font-family="${FONT_MONO}" font-size="26" font-weight="700" fill="#0F172A">${escapeXml(sealPct)} / ${limitStats.limitBreakCount}家</text>

  <text x="700" y="206" font-family="${FONT_SANS}" font-size="15.5" fill="#64748B">涨停 / 跌停家数</text>
  <text x="700" y="246" font-family="${FONT_MONO}" font-size="30" font-weight="700" fill="#C81E1E">${limitStats.limitUpCount}<tspan fill="#CBD5E1"> / </tspan><tspan fill="#0E7C5A">${limitStats.limitDownCount}</tspan></text>
  <text x="700" y="286" font-family="${FONT_SANS}" font-size="15.5" fill="#64748B">连板最高高度</text>
  <text x="700" y="324" font-family="${FONT_MONO}" font-size="26" font-weight="700" fill="#0F172A">${marketSentiment.maxBoardHeight} 板 · 触板${limitStats.touchedLimitUpCount}家</text>

  <!-- Neutral Summary + Unified Reference Water-Level Strip -->
  ${(() => {
    const pm = payload.decisionInsights?.executiveDecision?.positionModel;
    const band = pm?.band || forecast.recommendedPositionPct;
    const [bLow, bHigh] = parseBandNumbers(band, pm?.centerPct ?? 45);
    const barColor = pm?.cappedByRisk ? '#D97706' : '#0E7C5A';
    const trackX = 392;
    const trackW = 280;
    const fillX = trackX + (bLow / 100) * trackW;
    const fillW = Math.max(10, ((bHigh - bLow) / 100) * trackW);
    const capX = pm ? trackX + (Math.max(0, Math.min(100, pm.riskCapPct)) / 100) * trackW : null;
    const emoX = pm ? trackX + (Math.max(0, Math.min(100, pm.emotionAnchorPct)) / 100) * trackW : null;
    const valX = pm ? trackX + (Math.max(0, Math.min(100, pm.valuationAnchorPct)) / 100) * trackW : null;
    const meta = pm
      ? `情绪${pm.emotionAnchorPct}% · 位置${pm.valuationAnchorPct}% · 上沿≤${pm.riskCapPct}%`
      : '短线与趋势综合区间';
    return `
  <rect x="72" y="346" width="936" height="54" rx="10" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1"/>
  <text x="90" y="368" font-family="${FONT_SANS}" font-size="13.5" font-weight="700" fill="#0F172A">综合参考水位</text>
  <text x="190" y="369" font-family="${FONT_MONO}" font-size="17" font-weight="700" fill="${barColor}">${escapeXml(band)}</text>
  <text x="306" y="368" font-family="${FONT_MONO}" font-size="13" fill="#475569">${pm ? `基准 ${pm.centerPct}%` : ''}</text>
  <rect x="${trackX}" y="357" width="${trackW}" height="12" rx="6" fill="#E2E8F0"/>
  <rect x="${fillX.toFixed(1)}" y="357" width="${fillW.toFixed(1)}" height="12" rx="6" fill="${barColor}"/>
  ${emoX !== null ? `<circle cx="${emoX.toFixed(1)}" cy="363" r="4" fill="#0F172A" stroke="#FFFFFF" stroke-width="1.2"/>` : ''}
  ${valX !== null ? `<circle cx="${valX.toFixed(1)}" cy="363" r="4" fill="#2563EB" stroke="#FFFFFF" stroke-width="1.2"/>` : ''}
  ${capX !== null ? `<line x1="${capX.toFixed(1)}" y1="352" x2="${capX.toFixed(1)}" y2="374" stroke="#C81E1E" stroke-width="1.8" stroke-dasharray="2 2"/>` : ''}
  <text x="990" y="368" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" fill="#475569">${escapeXml(meta)}</text>
  <text x="90" y="391" font-family="${FONT_SANS}" font-size="13.5" fill="#334155">${escapeXml(safeSummary)}</text>`;
  })()}

  <!-- Section Title: 8 Indices -->
  <text x="44" y="446" font-family="${FONT_SANS}" font-size="20" font-weight="700" fill="#0F172A">八大核心指数行情与温度（区间上下沿供参考）</text>
  ${idxCards}

  <!-- Sector Summary -->
  <text x="44" y="1198" font-family="${FONT_SANS}" font-size="19" font-weight="700" fill="#0F172A">行业冷暖概览：领涨活跃 TOP 3 · 走弱观察 TOP 2</text>
  ${topChips}
  ${weakChips}

  ${chrome.bottom}
</svg>`;
}

/**
 * Douyin Card 2/5 (1080 x 1440, 3:4): 市场情绪温度与近8日连板梯队
 */
export function buildDouyinSentimentSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, marketSentiment, ladder, forecast, limitStats } = payload;
  const sColor = sentimentColor(marketSentiment.score);

  const compRows = marketSentiment.components
    .slice(0, 5)
    .map((c, i) => {
      const y = 266 + i * 66;
      const pct = clamp(c.score, 0, 100);
      const barColor = sentimentColor(c.score);
      const safeDetail = trunc(sanitizeDouyinText(c.detail), 28);
      return `
  <g>
    <text x="72" y="${y}" font-family="${FONT_SANS}" font-size="17" font-weight="700" fill="#0F172A">${escapeXml(sanitizeDouyinText(c.label))}</text>
    <text x="1008" y="${y}" text-anchor="end" font-family="${FONT_MONO}" font-size="17" font-weight="700" fill="${barColor}">${c.score} 分</text>
    <rect x="72" y="${y + 12}" width="936" height="14" rx="7" fill="#F1F5F9"/>
    <rect x="72" y="${y + 12}" width="${Math.max(10, (pct / 100) * 936).toFixed(1)}" height="14" rx="7" fill="${barColor}"/>
    <text x="72" y="${y + 44}" font-family="${FONT_SANS}" font-size="13.5" fill="#64748B">${escapeXml(safeDetail)}</text>
  </g>`;
    })
    .join('\n');

  // 8-day ladder chart (always ascending, latest 8 trading days)
  const recent = [...ladder].sort((a, b) => a.date.localeCompare(b.date)).slice(-8);
  const maxTotal = Math.max(
    1,
    ...recent.map((d) => d.twoBoard + d.threeBoard + d.fourBoard + d.fiveBoard + d.sixBoard + d.sevenOver)
  );
  const ladderBars = recent
    .map((d, i) => {
      const colW = 86;
      const bx = 94 + i * 116;
      const baseY = 930;
      const maxH = 220;
      const segs = [
        { v: d.twoBoard, color: '#94A3B8' },
        { v: d.threeBoard, color: '#3B82F6' },
        { v: d.fourBoard, color: '#F59E0B' },
        { v: d.fiveBoard + d.sixBoard + d.sevenOver, color: '#C81E1E' },
      ];
      let curY = baseY;
      const total = d.twoBoard + d.threeBoard + d.fourBoard + d.fiveBoard + d.sixBoard + d.sevenOver;
      const parts = segs
        .map((seg) => {
          if (seg.v <= 0) return '';
          const h = Math.max(6, (seg.v / maxTotal) * maxH);
          curY -= h;
          return `<rect x="${bx}" y="${curY.toFixed(1)}" width="${colW}" height="${h.toFixed(1)}" rx="3" fill="${seg.color}"/>`;
        })
        .join('');
      const dateLbl = d.date.slice(5);
      return `
  <g>
    ${parts}
    <text x="${bx + colW / 2}" y="${(curY - 10).toFixed(1)}" text-anchor="middle" font-family="${FONT_MONO}" font-size="15" font-weight="700" fill="#0F172A">${total}</text>
    <text x="${bx + colW / 2}" y="958" text-anchor="middle" font-family="${FONT_MONO}" font-size="14" fill="#475569">${escapeXml(dateLbl)}</text>
  </g>`;
    })
    .join('\n');

  // 3 scenarios
  const scenCards = forecast.scenarios
    .slice(0, 3)
    .map((sc, i) => {
      const y = 1070 + i * 96;
      const barCol = sc.tone === 'bull' ? '#C81E1E' : sc.tone === 'bear' ? '#0E7C5A' : '#D97706';
      const bg = sc.tone === 'bull' ? '#FEF2F2' : sc.tone === 'bear' ? '#F0FDF4' : '#FFFBEB';
      const safeName = safeScenarioName(sc.name, sc.tone);
      const safeTrigger = trunc(sanitizeDouyinText(sc.trigger), 36);
      const safeStrat = trunc(sanitizeDouyinText(sc.strategy), 36);
      return `
  <g>
    <rect x="72" y="${y}" width="936" height="84" rx="12" fill="${bg}" stroke="#E2E8F0" stroke-width="1"/>
    <rect x="72" y="${y}" width="7" height="84" rx="3" fill="${barCol}"/>
    <text x="96" y="${y + 30}" font-family="${FONT_SANS}" font-size="18" font-weight="700" fill="#0F172A">${escapeXml(safeName)}</text>
    <text x="988" y="${y + 32}" text-anchor="end" font-family="${FONT_MONO}" font-size="22" font-weight="700" fill="${barCol}">统计概率 ${sc.probability}%</text>
    <text x="96" y="${y + 54}" font-family="${FONT_SANS}" font-size="14" fill="#334155">观察条件：${escapeXml(safeTrigger)}</text>
    <text x="96" y="${y + 74}" font-family="${FONT_SANS}" font-size="14" fill="#475569">盘面特征：${escapeXml(safeStrat)}</text>
  </g>`;
    })
    .join('\n');

  const chrome = buildChrome({
    title: '市场情绪温度与连板梯队',
    rightTop: `${marketSentiment.score} 分`,
    rightBottom: `${marketSentiment.label}${payload.decisionInsights?.emotionCycle ? ` · 周期:${payload.decisionInsights.emotionCycle.phaseLabel}` : ''} · ${shortDateCn(tradeDate)}`,
    pageTag: 'DOUYIN 02 / 08',
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" viewBox="0 0 1080 1440">
  <rect width="1080" height="1440" fill="#F5F6F8"/>
  ${chrome.top}

  <!-- Upper Card: 5-Factor Breakdown -->
  <rect x="44" y="152" width="992" height="456" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="196" font-family="${FONT_SANS}" font-size="21" font-weight="700" fill="#0F172A">五维情绪温度拆解</text>
  <text x="1008" y="196" text-anchor="end" font-family="${FONT_SANS}" font-size="14.5" fill="#64748B">0-24 冰点 · 25-41 偏冷 · 42-61 震荡 · 62-77 偏暖 · 78+ 过热</text>
  <text x="72" y="226" font-family="${FONT_SANS}" font-size="14.5" fill="${sColor}">今日结论：${escapeXml(trunc(sanitizeDouyinText(`综合温度 ${marketSentiment.score} 分（${marketSentiment.label}），涨停${limitStats.limitUpCount}/跌停${limitStats.limitDownCount}，最高${marketSentiment.maxBoardHeight}板${payload.decisionInsights?.moneyEffect ? `，短线活性${payload.decisionInsights.moneyEffect.score}分${payload.decisionInsights.moneyEffect.avgPromotionRatePct !== null ? `，均晋级${payload.decisionInsights.moneyEffect.avgPromotionRatePct.toFixed(0)}%` : ''}` : ''}。`), 56))}</text>
  ${compRows}

  <!-- Middle Card: 8-Day Limit-Up Ladder -->
  <rect x="44" y="628" width="992" height="360" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="670" font-family="${FONT_SANS}" font-size="21" font-weight="700" fill="#0F172A">近 8 个交易日连板梯队数量分布</text>
  <rect x="650" y="655" width="12" height="12" rx="2" fill="#94A3B8"/><text x="668" y="667" font-family="${FONT_SANS}" font-size="13.5" fill="#475569">2板</text>
  <rect x="720" y="655" width="12" height="12" rx="2" fill="#3B82F6"/><text x="738" y="667" font-family="${FONT_SANS}" font-size="13.5" fill="#475569">3板</text>
  <rect x="790" y="655" width="12" height="12" rx="2" fill="#F59E0B"/><text x="808" y="667" font-family="${FONT_SANS}" font-size="13.5" fill="#475569">4板</text>
  <rect x="860" y="655" width="12" height="12" rx="2" fill="#C81E1E"/><text x="878" y="667" font-family="${FONT_SANS}" font-size="13.5" fill="#475569">5板及以上</text>
  <line x1="72" y1="930" x2="1008" y2="930" stroke="#CBD5E1" stroke-width="1.2"/>
  ${ladderBars}

  <!-- Lower Card: 3 Scenarios -->
  <rect x="44" y="1008" width="992" height="356" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="1048" font-family="${FONT_SANS}" font-size="21" font-weight="700" fill="#0F172A">次日盘面三种情景推演（仅作数据统计观察）</text>
  ${scenCards}

  ${chrome.bottom}
</svg>`;
}

function formatFlowCn(wan: number): string {
  const abs = Math.abs(wan);
  const sign = wan >= 0 ? '+' : '-';
  if (abs >= 10000) return `${sign}${(abs / 10000).toFixed(2)}亿`;
  if (abs >= 1) return `${sign}${Math.round(abs)}万`;
  return '0万';
}

/**
 * Douyin Card 3/5 (1080 x 1440, 3:4): 行业板块五维活跃度评分 (ZERO stock names / masked names)
 */
export function buildDouyinSectorsSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, sectors } = payload;
  const top10 = sectors.slice(0, 10);
  const weak4 = sectors.slice(-4).reverse();
  const totalSecTurnover = Math.max(
    1,
    sectors.reduce((acc, s) => acc + Math.max(0, s.turnoverYi), 0)
  );

  const rows = top10
    .map((sec, i) => {
      const y = 288 + i * 76;
      const bg = i % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
      const up = sec.pctChange >= 0;
      const pColor = up ? '#C81E1E' : '#0E7C5A';
      const rankBg = i < 3 ? '#C81E1E' : '#334155';
      const sharePct = ((sec.turnoverYi / totalSecTurnover) * 100).toFixed(1);
      const bx = 468;
      const bw = 292;
      const segs = [
        { v: sec.factors.momentum, c: '#DC2626' },
        { v: sec.factors.support, c: '#EA580C' },
        { v: sec.factors.liquidity, c: '#2563EB' },
        { v: sec.factors.catalyst, c: '#7C3AED' },
        { v: sec.factors.capital, c: '#0F766E' },
      ];
      let cx = bx;
      const bars = segs
        .map((sg) => {
          const w = Math.max(0, (clamp(sg.v, 0, 25) / 100) * bw);
          const rect = `<rect x="${cx.toFixed(1)}" y="${y - 16}" width="${w.toFixed(1)}" height="16" fill="${sg.c}"/>`;
          cx += w;
          return rect;
        })
        .join('');
      const fLabel = `动${Math.round(sec.factors.momentum)} 承${Math.round(sec.factors.support)} 流${Math.round(sec.factors.liquidity)} 催${Math.round(sec.factors.catalyst)} 资${Math.round(sec.factors.capital)}`;
      return `
  <g>
    <rect x="64" y="${y - 34}" width="952" height="70" rx="8" fill="${bg}"/>
    <rect x="76" y="${y - 15}" width="32" height="32" rx="6" fill="${rankBg}"/>
    <text x="92" y="${y + 7}" text-anchor="middle" font-family="${FONT_MONO}" font-size="16" font-weight="700" fill="#FFFFFF">${i + 1}</text>
    <text x="122" y="${y - 4}" font-family="${FONT_SANS}" font-size="18.5" font-weight="700" fill="#0F172A">${escapeXml(trunc(sec.name, 7))}</text>
    <text x="122" y="${y + 22}" font-family="${FONT_SANS}" font-size="13.5" fill="#64748B">${escapeXml(safeSectorCategory(sec.category))} · 涨停${sec.limitUpMatches}家</text>
    <text x="346" y="${y + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="18" font-weight="700" fill="${pColor}">${up ? '+' : ''}${sec.pctChange.toFixed(2)}%</text>
    <text x="444" y="${y + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="16" fill="#334155">${Math.round(sec.turnoverYi)}亿</text>
    <text x="444" y="${y + 24}" text-anchor="end" font-family="${FONT_MONO}" font-size="12.5" fill="#94A3B8">占${sharePct}%</text>
    <rect x="${bx}" y="${y - 16}" width="${bw}" height="16" rx="4" fill="#E2E8F0"/>
    ${bars}
    <text x="${bx}" y="${y + 22}" font-family="${FONT_SANS}" font-size="13" fill="#64748B">${fLabel}</text>
    <text x="844" y="${y + 4}" text-anchor="end" font-family="${FONT_MONO}" font-size="22" font-weight="700" fill="#0F172A">${sec.score}</text>
    <text x="1002" y="${y + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="15" font-weight="600" fill="${sec.lhbNetWan >= 0 ? '#C81E1E' : '#0E7C5A'}">${formatFlowCn(sec.lhbNetWan)}</text>
  </g>`;
    })
    .join('\n');

  const weakChips = weak4
    .map((sec, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const bx = 72 + col * 476;
      const by = 1170 + row * 82;
      return `
  <g>
    <rect x="${bx}" y="${by}" width="460" height="68" rx="10" fill="#F0FDF4" stroke="#BBF7D0" stroke-width="1"/>
    <text x="${bx + 18}" y="${by + 30}" font-family="${FONT_SANS}" font-size="18" font-weight="700" fill="#166534">${escapeXml(trunc(sec.name, 8))}</text>
    <text x="${bx + 442}" y="${by + 30}" text-anchor="end" font-family="${FONT_MONO}" font-size="18" font-weight="700" fill="#0E7C5A">${sec.score}分</text>
    <text x="${bx + 18}" y="${by + 54}" font-family="${FONT_MONO}" font-size="14" fill="#166534">${sec.pctChange >= 0 ? '+' : ''}${sec.pctChange.toFixed(2)}% · 成交${Math.round(sec.turnoverYi)}亿 · 波动偏大</text>
  </g>`;
    })
    .join('\n');

  const chrome = buildChrome({
    title: '行业板块五维活跃度评分',
    rightTop: shortDateCn(tradeDate),
    rightBottom: `共统计 ${sectors.length} 个行业板块${payload.decisionInsights?.sectorRotation?.crowdedSectors?.[0] ? ` · 活跃集中:${trunc(payload.decisionInsights.sectorRotation.crowdedSectors[0], 6)}` : ''}`,
    pageTag: 'DOUYIN 03 / 08',
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" viewBox="0 0 1080 1440">
  <rect width="1080" height="1440" fill="#F5F6F8"/>
  ${chrome.top}

  <!-- Top 10 Sectors Card -->
  <rect x="44" y="152" width="992" height="944" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="196" font-family="${FONT_SANS}" font-size="21" font-weight="700" fill="#0F172A">行业板块综合评分 TOP 10（五维满分 100）</text>
  <rect x="598" y="182" width="12" height="12" rx="2" fill="#DC2626"/><text x="615" y="194" font-family="${FONT_SANS}" font-size="13" fill="#475569">动量25</text>
  <rect x="676" y="182" width="12" height="12" rx="2" fill="#EA580C"/><text x="693" y="194" font-family="${FONT_SANS}" font-size="13" fill="#475569">承接20</text>
  <rect x="754" y="182" width="12" height="12" rx="2" fill="#2563EB"/><text x="771" y="194" font-family="${FONT_SANS}" font-size="13" fill="#475569">流动20</text>
  <rect x="832" y="182" width="12" height="12" rx="2" fill="#7C3AED"/><text x="849" y="194" font-family="${FONT_SANS}" font-size="13" fill="#475569">催化20</text>
  <rect x="910" y="182" width="12" height="12" rx="2" fill="#0F766E"/><text x="927" y="194" font-family="${FONT_SANS}" font-size="13" fill="#475569">资金15</text>

  <line x1="64" y1="214" x2="1016" y2="214" stroke="#E2E8F0" stroke-width="1"/>
  <text x="122" y="238" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#64748B">板块与状态</text>
  <text x="346" y="238" text-anchor="end" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#64748B">涨跌幅</text>
  <text x="444" y="238" text-anchor="end" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#64748B">成交/占比</text>
  <text x="468" y="238" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#64748B">五维构成拆解</text>
  <text x="844" y="238" text-anchor="end" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#64748B">总分</text>
  <text x="1002" y="238" text-anchor="end" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#64748B">资金净额</text>
  ${rows}

  <text x="72" y="1076" font-family="${FONT_SANS}" font-size="13.5" fill="#64748B">说明：评分基于行业涨跌幅、日内承接度、成交占比、涨停共振与机构游资统计合成，不含任何具体公司名称。</text>

  <!-- Weak 4 Card -->
  <rect x="44" y="1116" width="992" height="248" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="1154" font-family="${FONT_SANS}" font-size="20" font-weight="700" fill="#0F172A">走弱观察行业 TOP 4（短期波动偏大）</text>
  ${weakChips}

  ${chrome.bottom}
</svg>`;
}

/**
 * Douyin Card 4/5 (1080 x 1440, 3:4): 概念题材热度与分歧监控 (ZERO stock names / masked names)
 */
export function buildDouyinConceptsSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, concepts, limitBreakPool, limitBreakSummary, anomalyKeywords } = payload;
  const top8 = concepts.slice(0, 8);
  const safeRisk =
    limitBreakSummary.riskLevel === 'severe'
      ? '分歧显著'
      : limitBreakSummary.riskLevel === 'caution'
        ? '分歧偏大'
        : '温和可控';
  const riskColor =
    limitBreakSummary.riskLevel === 'severe'
      ? '#C81E1E'
      : limitBreakSummary.riskLevel === 'caution'
        ? '#D97706'
        : '#0E7C5A';

  const conceptRows = top8
    .map((c, i) => {
      const y = 278 + i * 58;
      const bg = i % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
      const up = c.pctChange >= 0;
      const pColor = up ? '#C81E1E' : '#0E7C5A';
      const barW = Math.max(12, (clamp(c.score, 0, 100) / 100) * 260);
      const kw = c.anomalyKeywords.slice(0, 3).map(sanitizeDouyinText).filter(Boolean).join(' / ') || '板块联动';
      return `
  <g>
    <rect x="64" y="${y - 26}" width="952" height="52" rx="8" fill="${bg}"/>
    <text x="84" y="${y + 7}" font-family="${FONT_MONO}" font-size="16" font-weight="700" fill="${i < 3 ? '#C81E1E' : '#64748B'}">${String(i + 1).padStart(2, '0')}</text>
    <text x="122" y="${y + 7}" font-family="${FONT_SANS}" font-size="18" font-weight="700" fill="#0F172A">${escapeXml(trunc(sanitizeDouyinText(c.name), 10))}</text>
    <text x="334" y="${y + 7}" text-anchor="end" font-family="${FONT_MONO}" font-size="16.5" font-weight="700" fill="${pColor}">${up ? '+' : ''}${c.pctChange.toFixed(2)}%</text>
    <text x="412" y="${y + 7}" text-anchor="end" font-family="${FONT_SANS}" font-size="15" fill="#334155">${c.limitUpMatches}家</text>
    <rect x="436" y="${y - 7}" width="260" height="14" rx="7" fill="#E2E8F0"/>
    <rect x="436" y="${y - 7}" width="${barW.toFixed(1)}" height="14" rx="7" fill="${i < 3 ? '#C81E1E' : '#2563EB'}"/>
    <text x="744" y="${y + 7}" text-anchor="end" font-family="${FONT_MONO}" font-size="17" font-weight="700" fill="#0F172A">${c.score}</text>
    <text x="768" y="${y + 7}" font-family="${FONT_SANS}" font-size="14" fill="#64748B">${escapeXml(trunc(kw, 12))}</text>
  </g>`;
    })
    .join('\n');

  // Distribution of limit-break drawdown severity (aggregate stats only — zero stock names!)
  const mildBreaks = limitBreakPool.filter((b) => b.drawdownFromLimitPct < 3).length;
  const midBreaks = limitBreakPool.filter(
    (b) => b.drawdownFromLimitPct >= 3 && b.drawdownFromLimitPct < 5
  ).length;
  const deepBreaks = limitBreakPool.filter((b) => b.drawdownFromLimitPct >= 5).length;
  const totalBreaks = Math.max(1, limitBreakPool.length);
  const avgOpenTimes =
    limitBreakPool.length > 0
      ? (limitBreakPool.reduce((acc, b) => acc + num(b.openTimes), 0) / limitBreakPool.length).toFixed(1)
      : '0.0';
  const highTurnoverBreaks = limitBreakPool.filter((b) => num(b.turnoverRatioPct) >= 15).length;

  const buckets = [
    { label: '轻度回落 (<3%)', count: mildBreaks, color: '#0E7C5A', desc: '承接相对平稳' },
    { label: '中度回落 (3%-5%)', count: midBreaks, color: '#D97706', desc: '盘中分歧换手' },
    { label: '深幅回落 (≥5%)', count: deepBreaks, color: '#C81E1E', desc: '波动显著放大' },
  ];
  const bucketRows = buckets
    .map((bk, i) => {
      const y = 890 + i * 58;
      const pct = Math.round((bk.count / totalBreaks) * 100);
      const w = Math.max(8, (bk.count / totalBreaks) * 520);
      return `
  <g>
    <text x="76" y="${y + 6}" font-family="${FONT_SANS}" font-size="16" font-weight="600" fill="#0F172A">${escapeXml(bk.label)}</text>
    <rect x="276" y="${y - 9}" width="520" height="18" rx="9" fill="#F1F5F9"/>
    <rect x="276" y="${y - 9}" width="${w.toFixed(1)}" height="18" rx="9" fill="${bk.color}"/>
    <text x="814" y="${y + 6}" font-family="${FONT_MONO}" font-size="16" font-weight="700" fill="${bk.color}">${bk.count}家 (${pct}%)</text>
    <text x="1004" y="${y + 6}" text-anchor="end" font-family="${FONT_SANS}" font-size="13.5" fill="#64748B">${escapeXml(bk.desc)}</text>
  </g>`;
    })
    .join('\n');

  const kwTop = anomalyKeywords.slice(0, 6);
  const kwCards = kwTop
    .map((kw, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const bx = 72 + col * 316;
      const by = 1152 + row * 94;
      const safeKw = trunc(sanitizeDouyinText(kw.keyword), 9);
      const safeTag = trunc(sanitizeDouyinText(kw.sampleTag || '盘面联动'), 10);
      return `
  <g>
    <rect x="${bx}" y="${by}" width="300" height="80" rx="12" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
    <text x="${bx + 18}" y="${by + 34}" font-family="${FONT_SANS}" font-size="19" font-weight="700" fill="#0F172A">${escapeXml(safeKw)}</text>
    <text x="${bx + 282}" y="${by + 34}" text-anchor="end" font-family="${FONT_MONO}" font-size="18" font-weight="700" fill="#2563EB">${kw.count}次</text>
    <text x="${bx + 18}" y="${by + 62}" font-family="${FONT_SANS}" font-size="14" fill="#64748B">特征：${escapeXml(safeTag)}</text>
  </g>`;
    })
    .join('\n');

  const chrome = buildChrome({
    title: '概念题材热度与分歧监控',
    rightTop: safeRisk,
    rightBottom: `热点 ${concepts.length} 个 · ${shortDateCn(tradeDate)}`,
    pageTag: 'DOUYIN 04 / 08',
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" viewBox="0 0 1080 1440">
  <rect width="1080" height="1440" fill="#F5F6F8"/>
  ${chrome.top}

  <!-- Top 8 Concepts -->
  <rect x="44" y="152" width="992" height="584" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="194" font-family="${FONT_SANS}" font-size="21" font-weight="700" fill="#0F172A">热点概念题材综合热度 TOP 8</text>
  <line x1="64" y1="210" x2="1016" y2="210" stroke="#E2E8F0" stroke-width="1"/>
  <text x="122" y="228" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#64748B">概念名称</text>
  <text x="334" y="228" text-anchor="end" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#64748B">涨跌幅</text>
  <text x="412" y="228" text-anchor="end" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#64748B">涨停</text>
  <text x="436" y="228" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#64748B">热度条</text>
  <text x="744" y="228" text-anchor="end" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#64748B">总分</text>
  <text x="768" y="228" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="#64748B">核心驱动词</text>
  ${conceptRows}

  <!-- Limit Break Aggregate Monitoring (Zero stock names) -->
  <rect x="44" y="756" width="992" height="320" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="798" font-family="${FONT_SANS}" font-size="21" font-weight="700" fill="#0F172A">炸板分歧回落统计（聚合数据，不列具体名称）</text>
  <text x="1008" y="798" text-anchor="end" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="${riskColor}">分歧评级：${safeRisk}</text>

  <rect x="72" y="814" width="222" height="50" rx="8" fill="#F8FAFC"/>
  <text x="86" y="845" font-family="${FONT_SANS}" font-size="14.5" fill="#475569">炸板总数 <tspan font-family="${FONT_MONO}" font-weight="700" fill="#0F172A">${limitBreakSummary.count}家</tspan></text>
  <rect x="308" y="814" width="228" height="50" rx="8" fill="#F8FAFC"/>
  <text x="322" y="845" font-family="${FONT_SANS}" font-size="14.5" fill="#475569">均回落 <tspan font-family="${FONT_MONO}" font-weight="700" fill="${riskColor}">-${num(limitBreakSummary.avgDrawdownPct).toFixed(1)}%</tspan></text>
  <rect x="550" y="814" width="228" height="50" rx="8" fill="#F8FAFC"/>
  <text x="564" y="845" font-family="${FONT_SANS}" font-size="14.5" fill="#475569">均开板 <tspan font-family="${FONT_MONO}" font-weight="700" fill="#0F172A">${avgOpenTimes}次</tspan></text>
  <rect x="792" y="814" width="216" height="50" rx="8" fill="#F8FAFC"/>
  <text x="806" y="845" font-family="${FONT_SANS}" font-size="14.5" fill="#475569">高换手 <tspan font-family="${FONT_MONO}" font-weight="700" fill="#0F172A">${highTurnoverBreaks}家</tspan></text>

  ${bucketRows}
  <text x="76" y="1058" font-family="${FONT_SANS}" font-size="13.5" fill="#64748B">炸板率 ${num(limitBreakSummary.brokenRatePct).toFixed(1)}% · 较板位回落≥5%共 ${deepBreaks} 家（收盘跌幅超5%共 ${limitBreakSummary.bigLossCount} 家），反映盘中冲高分歧热度。</text>

  <!-- Anomaly Keywords TOP 6 -->
  <rect x="44" y="1096" width="992" height="268" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="1136" font-family="${FONT_SANS}" font-size="20" font-weight="700" fill="#0F172A">今日盘面异动催化热词 TOP 6</text>
  ${kwCards}

  ${chrome.bottom}
</svg>`;
}

/**
 * Douyin Card 5/5 (1080 x 1440, 3:4): 八大指数位置区与量价观察 (ZERO position/buy/sell wording)
 */
export function buildDouyinPositionsSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, topBottom } = payload;
  const primary =
    topBottom.indices.find((i) => i.thscode === topBottom.primaryIndexCode) || topBottom.indices[0];
  const series = primary.historySeries.slice(-60);
  const overallSafeLabel = safeStageLabel(topBottom.overallStage);
  const stageColor =
    topBottom.overallRiskScore >= 65
      ? '#B45309'
      : topBottom.overallRiskScore <= 35
        ? '#0E7C5A'
        : '#334155';

  // Price channel chart (x=76..994, y=236..444)
  const chartX = 76;
  const chartW = 918;
  const chartY = 236;
  const chartH = 200;
  const vals: number[] = [];
  for (const pt of series) {
    vals.push(pt.close);
    if (pt.ma20 !== null) vals.push(pt.ma20);
    if (pt.ma60 !== null) vals.push(pt.ma60);
    if (pt.bollUpper !== null) vals.push(pt.bollUpper);
    if (pt.bollLower !== null) vals.push(pt.bollLower);
  }
  const minP = Math.min(...vals);
  const maxP = Math.max(...vals);
  const spanP = Math.max(1e-6, maxP - minP);
  const px = (i: number) => chartX + (i / Math.max(1, series.length - 1)) * chartW;
  const py = (v: number) => chartY + chartH - ((v - minP) / spanP) * chartH;

  const bandUpper: string[] = [];
  const bandLower: string[] = [];
  series.forEach((pt, i) => {
    if (pt.bollUpper !== null && pt.bollLower !== null) {
      bandUpper.push(`${bandUpper.length === 0 ? 'M' : 'L'} ${px(i).toFixed(1)} ${py(pt.bollUpper).toFixed(1)}`);
      bandLower.unshift(`L ${px(i).toFixed(1)} ${py(pt.bollLower).toFixed(1)}`);
    }
  });
  const bollPath = bandUpper.length > 1 ? `${bandUpper.join(' ')} ${bandLower.join(' ')} Z` : '';

  const lineOf = (getter: (pt: (typeof series)[number]) => number | null) => {
    let d = '';
    series.forEach((pt, i) => {
      const v = getter(pt);
      if (v === null) return;
      d += `${d ? ' L ' : 'M '}${px(i).toFixed(1)} ${py(v).toFixed(1)}`;
    });
    return d;
  };
  const closePath = lineOf((pt) => pt.close);
  const ma20Path = lineOf((pt) => pt.ma20);
  const ma60Path = lineOf((pt) => pt.ma60);

  // Volume sub-panel (y=464..544)
  const volY = 464;
  const volH = 74;
  const maxVol = Math.max(1, ...series.map((pt) => Math.max(pt.turnoverYi, pt.volMa20Yi ?? 0)));
  const barW = Math.max(4, chartW / Math.max(1, series.length) - 2.5);
  const volBars = series
    .map((pt, i) => {
      const h = Math.max(2, (pt.turnoverYi / maxVol) * volH);
      const bx = px(i) - barW / 2;
      const by = volY + volH - h;
      return `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" fill="${pt.isUp ? '#EF4444' : '#10B981'}" opacity="0.72"/>`;
    })
    .join('');
  const volMaPath = (() => {
    let d = '';
    series.forEach((pt, i) => {
      if (pt.volMa20Yi === null) return;
      const vy = volY + volH - (pt.volMa20Yi / maxVol) * volH;
      d += `${d ? ' L ' : 'M '}${px(i).toFixed(1)} ${vy.toFixed(1)}`;
    });
    return d;
  })();

  // 5-zone objective temperature ladder (ZERO buy/sell/position terms!)
  const zoneMeta: Record<string, { label: string; rhythm: string; pct: number; color: string; bg: string }> = {
    top_alert: { label: '高位拥挤区', rhythm: '热度偏高 · 留意波动', pct: 90, color: '#B91C1C', bg: '#FEF2F2' },
    distribution: { label: '偏高观察区', rhythm: '压力测试 · 防冲高回落', pct: 70, color: '#D97706', bg: '#FFFBEB' },
    balanced: { label: '中枢震荡区', rhythm: '多空拉锯 · 结构轮动', pct: 50, color: '#475569', bg: '#F8FAFC' },
    accumulation: { label: '偏低蓄势区', rhythm: '筹码沉淀 · 关注承接', pct: 30, color: '#0E7C5A', bg: '#F0FDF4' },
    deep_bottom: { label: '低位关注区', rhythm: '情绪降温 · 跟踪企稳', pct: 10, color: '#047857', bg: '#ECFDF5' },
  };
  const zoneRows = primary.zones
    .map((z, i) => {
      const m = zoneMeta[z.id] || zoneMeta.balanced;
      const y = 636 + i * 52;
      return `
  <g>
    <rect x="72" y="${y}" width="936" height="44" rx="8" fill="${m.bg}" stroke="${z.isCurrent ? '#0F172A' : '#E2E8F0'}" stroke-width="${z.isCurrent ? '2' : '1'}"/>
    <text x="90" y="${y + 28}" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="${m.color}">${m.label}</text>
    <text x="218" y="${y + 28}" font-family="${FONT_MONO}" font-size="15.5" font-weight="700" fill="#0F172A">${escapeXml(z.rangeText)}</text>
    ${z.isCurrent ? `<rect x="378" y="${y + 10}" width="76" height="24" rx="5" fill="#0F172A"/><text x="416" y="${y + 27}" text-anchor="middle" font-family="${FONT_SANS}" font-size="12.5" font-weight="700" fill="#FFFFFF">当前所在</text>` : ''}
    <rect x="476" y="${y + 16}" width="210" height="12" rx="6" fill="#E2E8F0"/>
    <rect x="476" y="${y + 16}" width="${(m.pct / 100) * 210}" height="12" rx="6" fill="${m.color}"/>
    <text x="702" y="${y + 28}" font-family="${FONT_MONO}" font-size="13.5" fill="#475569">分位~${m.pct}%</text>
    <text x="990" y="${y + 28}" text-anchor="end" font-family="${FONT_SANS}" font-size="14" font-weight="600" fill="#334155">${m.rhythm}</text>
  </g>`;
    })
    .join('\n');

  // 8-index full comparison matrix (all 8 indices, all metrics preserved!)
  const tableRows = topBottom.indices
    .slice(0, 8)
    .map((idx, i) => {
      const y = 1018 + i * 42;
      const bg = i % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
      const up = idx.pctChange >= 0;
      const scColor = idx.riskPositionScore >= 65 ? '#B91C1C' : idx.riskPositionScore <= 35 ? '#0E7C5A' : '#334155';
      const safeStage = safeStageLabel(idx.stage);
      return `
  <g>
    <rect x="64" y="${y - 24}" width="952" height="38" rx="5" fill="${bg}"/>
    <text x="76" y="${y + 2}" font-family="${FONT_SANS}" font-size="15" font-weight="700" fill="#0F172A">${escapeXml(idx.shortName)}</text>
    <text x="208" y="${y + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="14.5" fill="#0F172A">${idx.lastPrice.toFixed(1)}</text>
    <text x="292" y="${y + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="14.5" font-weight="700" fill="${up ? '#C81E1E' : '#0E7C5A'}">${up ? '+' : ''}${idx.pctChange.toFixed(2)}%</text>
    <text x="366" y="${y + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="14" fill="#334155">${Math.round(idx.technicals.pricePercentile)}%</text>
    <text x="434" y="${y + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="14" fill="#334155">${idx.technicals.rsi14.toFixed(1)}</text>
    <text x="504" y="${y + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="14" fill="#334155">${idx.technicals.volRatioToday.toFixed(2)}</text>
    <text x="524" y="${y + 2}" font-family="${FONT_SANS}" font-size="13.5" fill="#475569">${escapeXml(idx.technicals.volumePriceLabel)}</text>
    <text x="668" y="${y + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="15" font-weight="700" fill="${scColor}">${idx.riskPositionScore}</text>
    <text x="688" y="${y + 2}" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="${scColor}">${safeStage}</text>
    <text x="896" y="${y + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" fill="#0E7C5A">${Math.round(idx.bottomAnchor)}</text>
    <text x="998" y="${y + 2}" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" fill="#B91C1C">${Math.round(idx.topAnchor)}</text>
  </g>`;
    })
    .join('\n');

  const chrome = buildChrome({
    title: '八大指数位置区与量价观察',
    rightTop: `温度 ${topBottom.overallRiskScore}/100`,
    rightBottom: `${overallSafeLabel} · 均量比${topBottom.overallVolumeRatio.toFixed(2)}`,
    pageTag: 'DOUYIN 05 / 08',
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" viewBox="0 0 1080 1440">
  <rect width="1080" height="1440" fill="#F5F6F8"/>
  ${chrome.top}

  <!-- Upper Card: SH 60d Price Channel + Volume Bars -->
  <rect x="44" y="150" width="992" height="432" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="182" font-family="${FONT_SANS}" font-size="19" font-weight="700" fill="#0F172A">上证指数 60 日量价通道</text>
  <text x="1008" y="182" text-anchor="end" font-family="${FONT_SANS}" font-size="15" font-weight="700" fill="${stageColor}">位置分 ${primary.riskPositionScore} · ${safeStageLabel(primary.stage)} · ${escapeXml(primary.technicals.obvDivergenceLabel)}</text>
  ${(() => {
    const pm = payload.decisionInsights?.executiveDecision?.positionModel;
    const band = pm?.band || topBottom.recommendedTotalPositionBand;
    const [bLow, bHigh] = parseBandNumbers(band, pm?.centerPct ?? 45);
    const barColor = pm?.cappedByRisk ? '#D97706' : '#0E7C5A';
    const tx = 412;
    const tw = 278;
    const fx = tx + (bLow / 100) * tw;
    const fw = Math.max(10, ((bHigh - bLow) / 100) * tw);
    const capX = pm ? tx + (Math.max(0, Math.min(100, pm.riskCapPct)) / 100) * tw : null;
    const valX = pm ? tx + (Math.max(0, Math.min(100, pm.valuationAnchorPct)) / 100) * tw : null;
    return `
  <rect x="72" y="192" width="936" height="32" rx="7" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1"/>
  <text x="86" y="213" font-family="${FONT_SANS}" font-size="13" font-weight="700" fill="#0F172A">综合参考水位</text>
  <text x="180" y="214" font-family="${FONT_MONO}" font-size="15.5" font-weight="700" fill="${barColor}">${escapeXml(band)}</text>
  <text x="296" y="213" font-family="${FONT_MONO}" font-size="12.5" fill="#475569">${pm ? `基准 ${pm.centerPct}%` : ''}</text>
  <rect x="${tx}" y="203" width="${tw}" height="10" rx="5" fill="#E2E8F0"/>
  <rect x="${fx.toFixed(1)}" y="203" width="${fw.toFixed(1)}" height="10" rx="5" fill="${barColor}"/>
  ${valX !== null ? `<circle cx="${valX.toFixed(1)}" cy="208" r="3.5" fill="#2563EB" stroke="#FFFFFF" stroke-width="1"/>` : ''}
  ${capX !== null ? `<line x1="${capX.toFixed(1)}" y1="199" x2="${capX.toFixed(1)}" y2="217" stroke="#C81E1E" stroke-width="1.6" stroke-dasharray="2 2"/>` : ''}
  <text x="994" y="213" text-anchor="end" font-family="${FONT_SANS}" font-size="12" fill="#475569">${pm ? escapeXml(`短线${pm.emotionAnchorPct}% · 位置${pm.valuationAnchorPct}% · 上沿≤${pm.riskCapPct}%`) : '与全景页统一口径'}</text>`;
  })()}

  <line x1="${chartX}" y1="${chartY}" x2="${chartX + chartW}" y2="${chartY}" stroke="#F1F5F9" stroke-width="1"/>
  <line x1="${chartX}" y1="${chartY + chartH / 2}" x2="${chartX + chartW}" y2="${chartY + chartH / 2}" stroke="#F1F5F9" stroke-width="1"/>
  <line x1="${chartX}" y1="${chartY + chartH}" x2="${chartX + chartW}" y2="${chartY + chartH}" stroke="#E2E8F0" stroke-width="1"/>
  <text x="76" y="${chartY + 13}" font-family="${FONT_MONO}" font-size="12" fill="#94A3B8">${Math.round(maxP)}</text>
  <text x="76" y="${chartY + chartH - 4}" font-family="${FONT_MONO}" font-size="12" fill="#94A3B8">${Math.round(minP)}</text>

  ${bollPath ? `<path d="${bollPath}" fill="#DBEAFE" opacity="0.55"/>` : ''}
  ${ma60Path ? `<path d="${ma60Path}" fill="none" stroke="#94A3B8" stroke-width="1.8" stroke-dasharray="5 4"/>` : ''}
  ${ma20Path ? `<path d="${ma20Path}" fill="none" stroke="#F59E0B" stroke-width="2.2"/>` : ''}
  ${closePath ? `<path d="${closePath}" fill="none" stroke="#0F172A" stroke-width="2.6" stroke-linejoin="round"/>` : ''}

  <line x1="${chartX}" y1="${volY + volH}" x2="${chartX + chartW}" y2="${volY + volH}" stroke="#E2E8F0" stroke-width="1"/>
  ${volBars}
  ${volMaPath ? `<path d="${volMaPath}" fill="none" stroke="#475569" stroke-width="1.6" stroke-dasharray="4 3"/>` : ''}
  <text x="72" y="566" font-family="${FONT_SANS}" font-size="13.5" fill="#475569">60日分位 ${Math.round(primary.technicals.pricePercentile)}% · RSI ${primary.technicals.rsi14.toFixed(1)} · 布林%B ${Math.round(primary.technicals.bollPercentB * 100)}% · 量比 ${primary.technicals.volRatioToday.toFixed(2)}（${escapeXml(primary.technicals.volumePriceLabel)}） · 20日成本重心 ${primary.technicals.vwap20.toFixed(1)}</text>

  <!-- Middle Card: 5-Zone Temperature Ladder -->
  <rect x="44" y="596" width="992" height="318" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="626" font-family="${FONT_SANS}" font-size="19" font-weight="700" fill="#0F172A">五档点位温度分布（上证 · 客观区间参考）</text>
  ${zoneRows}

  <!-- Bottom Card: 8-Index Comparison Table -->
  <rect x="44" y="928" width="992" height="436" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="962" font-family="${FONT_SANS}" font-size="19" font-weight="700" fill="#0F172A">八大核心指数位置分与量价总览</text>
  <text x="1008" y="962" text-anchor="end" font-family="${FONT_SANS}" font-size="12" fill="#475569">${escapeXml((() => {
    const di = payload.decisionInsights;
    if (!di) return '分数越低越靠近阶段低位，越高越靠近阶段高位';
    const c = di.consensus;
    const sp = di.styleSpreads[0];
    const spPart = sp ? `5日${sp.winner5d}` : '';
    const activeBt = di.backtest.stats.find((s) => s.isActiveToday && s.sampleCount > 0);
    const btPart = activeBt ? `历史T+5收涨${activeBt.winRate5dPct.toFixed(0)}%` : '无极端信号';
    const tr = di.trendRisk;
    const trPart = tr ? `趋势:${tr.modeLabel}(MA20上方${tr.aboveMa20Count}/${tr.totalIndices})` : '';
    return sanitizeDouyinText([`共振 低${c.lowZoneCount}/中${c.midZoneCount}/高${c.highZoneCount}`, trPart, spPart, btPart].filter(Boolean).join(' · '));
  })())}</text>
  <line x1="64" y1="974" x2="1016" y2="974" stroke="#E2E8F0" stroke-width="1"/>
  <text x="76" y="990" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">指数</text>
  <text x="208" y="990" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">点位</text>
  <text x="292" y="990" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">涨跌</text>
  <text x="366" y="990" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">分位</text>
  <text x="434" y="990" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">RSI</text>
  <text x="504" y="990" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">量比</text>
  <text x="524" y="990" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">量价状态</text>
  <text x="668" y="990" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">位置分</text>
  <text x="688" y="990" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">区间状态</text>
  <text x="896" y="990" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">下沿参考</text>
  <text x="998" y="990" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">上沿参考</text>
  ${tableRows}

  ${chrome.bottom}
</svg>`;
}

function safeFlowSignal(signal: string): string {
  switch (signal) {
    case 'accelerating':
      return '持续转强';
    case 'steady_inflow':
      return '连续偏暖';
    case 'one_day_pulse':
      return '单日脉冲';
    case 'steady_outflow':
      return '持续走弱';
    default:
      return '震荡拉锯';
  }
}

function safeDivStatus(status: string): string {
  switch (status) {
    case 'leader_divergence':
      return '前排分歧';
    case 'resonance':
      return '同步走强';
    case 'catch_up_opportunity':
      return '低位扩散';
    case 'broad_weak':
      return '同步承压';
    default:
      return '分化观察';
  }
}

function safeAnalogBias(bias: string): string {
  if (bias === 'bull') return '统计偏强';
  if (bias === 'bear') return '统计偏弱';
  return '统计中性';
}

export function buildDouyinDeepRadarSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, decisionInsights } = payload;
  const flows = decisionInsights?.moneyFlowSlopes;
  const div = decisionInsights?.leaderDivergence;
  const analog = decisionInsights?.historicalAnalogs;

  const chrome = buildChrome({
    title: `深度数据雷达 · ${shortDateCn(tradeDate)}`,
    rightTop: safeAnalogBias(analog?.bias || 'neutral'),
    rightBottom: `覆盖${flows?.historyCount ?? 0}行业 · 相似${analog?.matchCount ?? 0}日`,
    pageTag: 'DOUYIN 06 / 08',
  });

  // Panel 1: Multi-day directional flow slopes (y=156..518)
  const flowDisplay = [
    ...(flows?.topInflow.slice(0, 4) || []),
    ...(flows?.pulseRisks.slice(0, 2) || []),
    ...(flows?.outflowRisks.slice(0, 2) || []),
    ...[...(flows?.items || [])].sort((a, b) => Math.abs(b.flowSlopePct) - Math.abs(a.flowSlopePct)),
  ];
  const seenFlow = new Set<string>();
  const flowRowsData = flowDisplay
    .filter((f) => {
      if (seenFlow.has(f.thscode)) return false;
      seenFlow.add(f.thscode);
      return true;
    })
    .slice(0, 7);
  const maxSlope = Math.max(8, ...flowRowsData.map((r) => Math.abs(r.flowSlopePct)));

  const flowRowsSvg =
    flowRowsData.length > 0
      ? flowRowsData
          .map((item, idx) => {
            const ry = 232 + idx * 40;
            const center = 560;
            const halfMax = 185;
            const bw = Math.max(5, Math.min(halfMax, (Math.abs(item.flowSlopePct) / maxSlope) * halfMax));
            const isPos = item.flowSlopePct >= 0;
            const bx = isPos ? center : center - bw;
            const color =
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
            return `
              <line x1="72" y1="${ry + 26}" x2="1008" y2="${ry + 26}" stroke="#F1F5F9" stroke-width="1"/>
              <text x="72" y="${ry + 14}" font-family="${FONT_SANS}" font-size="16" font-weight="600" fill="#0F172A">${escapeXml(trunc(item.name, 6))}</text>
              <text x="260" y="${ry + 14}" text-anchor="end" font-family="${FONT_MONO}" font-size="14.5" fill="${item.pctChange >= 0 ? '#C81E1E' : '#0E7C5A'}">${item.pctChange >= 0 ? '+' : ''}${item.pctChange.toFixed(1)}%</text>
              <text x="345" y="${ry + 14}" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" fill="#475569">${item.consecutiveInflowDays > 0 ? `连暖${item.consecutiveInflowDays}日` : item.consecutiveOutflowDays > 0 ? `连弱${item.consecutiveOutflowDays}日` : '拉锯'}</text>
              <rect x="${center - halfMax}" y="${ry + 1}" width="${halfMax * 2}" height="18" rx="4" fill="#F8FAFC"/>
              <line x1="${center}" y1="${ry - 2}" x2="${center}" y2="${ry + 22}" stroke="#CBD5E1" stroke-width="1.2"/>
              <rect x="${bx.toFixed(1)}" y="${ry + 2}" width="${bw.toFixed(1)}" height="16" rx="3" fill="${color}"/>
              <text x="840" y="${ry + 14}" text-anchor="end" font-family="${FONT_MONO}" font-size="14.5" font-weight="700" fill="${color}">${item.flowSlopePct >= 0 ? '+' : ''}${item.flowSlopePct.toFixed(1)}%</text>
              <rect x="862" y="${ry - 2}" width="146" height="24" rx="5" fill="${badgeBg}"/>
              <text x="935" y="${ry + 14.5}" text-anchor="middle" font-family="${FONT_SANS}" font-size="13" font-weight="600" fill="${color}">${escapeXml(safeFlowSignal(item.signal))}</text>
            `;
          })
          .join('\n')
      : `<text x="540" y="370" text-anchor="middle" font-family="${FONT_SANS}" font-size="17" fill="#94A3B8">待接入行业历史日线后自动统计近5日资金流斜率</text>`;

  // Panel 2: Sector vs front-row divergence & low-level catch-up radar (y=536..922) — zero stock names
  const divRowsData = (div?.items || []).slice(0, 6);
  const divRowsSvg =
    divRowsData.length > 0
      ? divRowsData
          .map((item, idx) => {
            const ry = 636 + idx * 45;
            const color =
              item.status === 'leader_divergence'
                ? '#D97706'
                : item.status === 'resonance'
                  ? '#C81E1E'
                  : item.status === 'catch_up_opportunity'
                    ? '#2563EB'
                    : item.status === 'broad_weak'
                      ? '#0E7C5A'
                      : '#64748B';
            const bg =
              item.status === 'leader_divergence'
                ? '#FFFBEB'
                : item.status === 'resonance'
                  ? '#FEF2F2'
                  : item.status === 'catch_up_opportunity'
                    ? '#EFF6FF'
                    : item.status === 'broad_weak'
                      ? '#F0FDF4'
                      : '#F1F5F9';
            const detailText = `高标${item.maxBoardHeight}板 · 首板${item.firstBoardCount}家 · 炸板${item.brokenCount}/跌停${item.limitDownCount}`;
            return `
              <line x1="72" y1="${ry + 31}" x2="1008" y2="${ry + 31}" stroke="#F1F5F9" stroke-width="1"/>
              <text x="72" y="${ry + 16}" font-family="${FONT_SANS}" font-size="16" font-weight="600" fill="#0F172A">${escapeXml(trunc(item.name, 6))}</text>
              <text x="260" y="${ry + 16}" text-anchor="end" font-family="${FONT_MONO}" font-size="14.5" fill="${item.sectorPctChange >= 0 ? '#C81E1E' : '#0E7C5A'}">${item.sectorPctChange >= 0 ? '+' : ''}${item.sectorPctChange.toFixed(1)}%</text>
              <rect x="292" y="${ry - 2}" width="136" height="26" rx="5" fill="${bg}"/>
              <text x="360" y="${ry + 15.5}" text-anchor="middle" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="${color}">${escapeXml(safeDivStatus(item.status))}</text>
              <text x="456" y="${ry + 16}" font-family="${FONT_MONO}" font-size="13.5" fill="#475569">${escapeXml(detailText)}</text>
              <text x="1008" y="${ry + 16}" text-anchor="end" font-family="${FONT_SANS}" font-size="13" fill="#64748B">均开板 ${item.avgOpenTimes} 次</text>
            `;
          })
          .join('\n')
      : `<text x="540" y="740" text-anchor="middle" font-family="${FONT_SANS}" font-size="17" fill="#94A3B8">当前无显著行业前排分化样本</text>`;

  // Panel 3: Historical Analog Win-Rate Projection (y=940..1360)
  const horizons = analog?.horizons || [];
  const horizonCards = horizons
    .map((h, i) => {
      const cx = 72 + i * 318;
      const fill = h.winRatePct >= 60 ? '#C81E1E' : h.winRatePct <= 40 ? '#0E7C5A' : '#D97706';
      const barW = Math.round((clamp(h.winRatePct, 0, 100) / 100) * 260);
      return `
        <rect x="${cx}" y="1028" width="298" height="148" rx="12" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
        <text x="${cx + 18}" y="1058" font-family="${FONT_SANS}" font-size="15.5" font-weight="700" fill="#0F172A">T+${h.horizonDays} 历史收涨占比</text>
        <text x="${cx + 280}" y="1062" text-anchor="end" font-family="${FONT_MONO}" font-size="30" font-weight="700" fill="${fill}">${h.winRatePct.toFixed(0)}%</text>
        <rect x="${cx + 18}" y="1078" width="260" height="10" rx="5" fill="#E2E8F0"/>
        <rect x="${cx + 18}" y="1078" width="${barW}" height="10" rx="5" fill="${fill}"/>
        <text x="${cx + 18}" y="1116" font-family="${FONT_SANS}" font-size="13" fill="#64748B">均变动</text>
        <text x="${cx + 132}" y="1116" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" font-weight="600" fill="${h.avgReturnPct >= 0 ? '#C81E1E' : '#0E7C5A'}">${h.avgReturnPct >= 0 ? '+' : ''}${h.avgReturnPct.toFixed(2)}%</text>
        <text x="${cx + 156}" y="1116" font-family="${FONT_SANS}" font-size="13" fill="#64748B">中位数</text>
        <text x="${cx + 280}" y="1116" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" fill="${h.medianReturnPct >= 0 ? '#C81E1E' : '#0E7C5A'}">${h.medianReturnPct >= 0 ? '+' : ''}${h.medianReturnPct.toFixed(2)}%</text>
        <text x="${cx + 18}" y="1148" font-family="${FONT_SANS}" font-size="12.5" fill="#64748B">区间极值</text>
        <text x="${cx + 280}" y="1148" text-anchor="end" font-family="${FONT_MONO}" font-size="12.5" fill="#475569">${h.maxLossPct.toFixed(2)}% ~ +${h.maxGainPct.toFixed(2)}%</text>
      `;
    })
    .join('\n');

  const topMatches = (analog?.matches || []).slice(0, 4);
  const matchStrip =
    topMatches.length > 0
      ? topMatches
          .map((m, i) => {
            const ry = 1232 + i * 29;
            return `
              <text x="84" y="${ry}" font-family="${FONT_MONO}" font-size="13.5" fill="#0F172A">${escapeXml(m.date)}</text>
              <text x="275" y="${ry}" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" font-weight="700" fill="#2563EB">相似度 ${m.similarityPct.toFixed(1)}%</text>
              <text x="470" y="${ry}" text-anchor="end" font-family="${FONT_MONO}" font-size="13" fill="#475569">当日 ${m.r1Pct >= 0 ? '+' : ''}${m.r1Pct.toFixed(2)}%</text>
              <text x="665" y="${ry}" text-anchor="end" font-family="${FONT_MONO}" font-size="13" font-weight="600" fill="${m.next1dPct >= 0 ? '#C81E1E' : '#0E7C5A'}">T+1 ${m.next1dPct >= 0 ? '+' : ''}${m.next1dPct.toFixed(2)}%</text>
              <text x="835" y="${ry}" text-anchor="end" font-family="${FONT_MONO}" font-size="13" fill="${m.next3dPct >= 0 ? '#C81E1E' : '#0E7C5A'}">T+3 ${m.next3dPct >= 0 ? '+' : ''}${m.next3dPct.toFixed(2)}%</text>
              <text x="996" y="${ry}" text-anchor="end" font-family="${FONT_MONO}" font-size="13" font-weight="600" fill="${m.next5dPct >= 0 ? '#C81E1E' : '#0E7C5A'}">T+5 ${m.next5dPct >= 0 ? '+' : ''}${m.next5dPct.toFixed(2)}%</text>
            `;
          })
          .join('\n')
      : `<text x="540" y="1280" text-anchor="middle" font-family="${FONT_SANS}" font-size="15" fill="#94A3B8">历史样本积累中，暂未匹配相似日期</text>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" viewBox="0 0 1080 1440">
  <rect width="1080" height="1440" fill="#F5F6F8"/>
  ${chrome.top}

  <!-- Panel 1: Multi-day Money Flow Slope -->
  <rect x="44" y="156" width="992" height="362" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="190" font-family="${FONT_SANS}" font-size="21" font-weight="700" fill="#0F172A">行业近 3/5 日量价资金流斜率</text>
  <text x="1008" y="190" text-anchor="end" font-family="${FONT_SANS}" font-size="13.5" fill="#64748B">区分连续偏暖 vs 单日放量脉冲（仅统计聚合数据）</text>
  <line x1="72" y1="205" x2="1008" y2="205" stroke="#E2E8F0" stroke-width="1"/>
  <text x="72" y="222" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">行业方向</text>
  <text x="260" y="222" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">当日</text>
  <text x="345" y="222" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">持续性</text>
  <text x="560" y="222" text-anchor="middle" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">5日累积斜率 (左弱 / 右强)</text>
  <text x="840" y="222" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">%/日</text>
  <text x="935" y="222" text-anchor="middle" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">形态状态</text>
  ${flowRowsSvg}

  <!-- Panel 2: Leader Divergence & Catch-up Radar (Sector-level aggregated, zero stock names) -->
  <rect x="44" y="536" width="992" height="386" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="570" font-family="${FONT_SANS}" font-size="21" font-weight="700" fill="#0F172A">领涨方向前排分歧与低位扩散雷达</text>
  <text x="1008" y="570" text-anchor="end" font-family="${FONT_SANS}" font-size="13.5" fill="#64748B">同步走强 ${div?.resonanceCount ?? 0} · 低位扩散 ${div?.catchUpCount ?? 0} · 前排分歧 ${div?.divergenceCount ?? 0}</text>
  <line x1="72" y1="586" x2="1008" y2="586" stroke="#E2E8F0" stroke-width="1"/>
  <text x="72" y="610" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">行业方向</text>
  <text x="260" y="610" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">当日涨跌</text>
  <text x="360" y="610" text-anchor="middle" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">结构信号</text>
  <text x="456" y="610" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">梯队与分歧统计（不列具体名称）</text>
  <text x="1008" y="610" text-anchor="end" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#64748B">开板均值</text>
  ${divRowsSvg}

  <!-- Panel 3: Historical Analog Win-Rate Projection -->
  <rect x="44" y="940" width="992" height="420" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="974" font-family="${FONT_SANS}" font-size="21" font-weight="700" fill="#0F172A">历史相似盘面匹配统计（近 ${analog?.lookbackBars ?? 0} 日）</text>
  <text x="1008" y="974" text-anchor="end" font-family="${FONT_SANS}" font-size="14" font-weight="700" fill="${analog?.bias === 'bull' ? '#C81E1E' : analog?.bias === 'bear' ? '#0E7C5A' : '#B45309'}">${escapeXml(safeAnalogBias(analog?.bias || 'neutral'))} · 匹配 Top ${analog?.matchCount ?? 0}</text>
  <text x="72" y="1004" font-family="${FONT_SANS}" font-size="13.5" fill="#64748B">${escapeXml((() => {
    if (!analog || analog.matchCount === 0) return '按六维历史量价特征做相似状态客观统计，不构成未来承诺。';
    const h1 = analog.horizons.find((h) => h.horizonDays === 1);
    const h5 = analog.horizons.find((h) => h.horizonDays === 5);
    return `有效候选 ${analog.candidateCount} 日，匹配最相似 ${analog.matchCount} 日 · T+1收涨占比 ${h1 ? `${h1.winRatePct.toFixed(0)}%` : '—'} · T+5收涨占比 ${h5 ? `${h5.winRatePct.toFixed(0)}%` : '—'} · 结论：${safeAnalogBias(analog.bias)}`;
  })())}</text>
  ${horizonCards}

  <rect x="72" y="1194" width="936" height="148" rx="10" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
  <text x="84" y="1214" font-family="${FONT_SANS}" font-size="12.5" font-weight="700" fill="#475569">最相似历史交易日样本（客观历史回溯 · 非预测保证）</text>
  ${matchStrip}

  ${chrome.bottom}
</svg>`;
}

/**
 * Douyin Card 7 (1080 x 1440, 3:4): 创业板 / 红利低波 历史比值与高低位观察
 * Strictly neutral wording with ZERO banned Douyin OCR terms.
 */
export function buildDouyinStyleRatioSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, decisionInsights } = payload;
  const sr = decisionInsights?.styleRatio;
  const pm = decisionInsights?.executiveDecision?.positionModel;

  const chrome = buildChrome({
    title: sr ? `创业板 / ${sr.dividendName} · 历史比值观察` : '创业板 / 红利低波 · 历史比值观察',
    rightTop: sr ? `分位 ${sr.percentileAll.toFixed(0)}%` : '待更新',
    rightBottom: sr
      ? sanitizeDouyinText(`比值 ${sr.currentRatio.toFixed(3)} · ${sr.stageLabel}`)
      : '多年度数据待同步',
    pageTag: 'DOUYIN 07 / 08',
  });

  if (!sr || sr.series.length < 2) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" viewBox="0 0 1080 1440">
  <rect width="1080" height="1440" fill="#F5F6F8"/>
  ${chrome.top}
  <rect x="44" y="180" width="992" height="1140" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="540" y="740" text-anchor="middle" font-family="${FONT_SANS}" font-size="22" fill="#64748B">接入实时同花顺数据后自动呈现历史比值曲线与高低位统计</text>
  ${chrome.bottom}
</svg>`;
  }

  const stageColor =
    sr.zoneKey === 'low' ? '#0E7C5A' : sr.zoneKey === 'high' ? '#C81E1E' : '#B45309';
  const stageBg =
    sr.zoneKey === 'low' ? '#F0FDF4' : sr.zoneKey === 'high' ? '#FEF2F2' : '#FFFBEB';
  const safeStage = sanitizeDouyinText(sr.stageLabel);
  const safePred = sanitizeDouyinText(sr.predictionLabel);
  const safeHint = trunc(sanitizeDouyinText(sr.actionHint), 60);
  const yearsText = (sr.lookbackDays / 242).toFixed(1);

  // Ratio curve panel (x=88..986, y=428..776)
  const pts = sr.series;
  const cx0 = 88;
  const cw = 890;
  const cy0 = 428;
  const ch = 336;
  const allVals: number[] = [];
  for (const p of pts) allVals.push(p.ratio, p.upper1Sd, p.lower1Sd, sr.meanRatio);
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

  const forwardRows = sr.forwardStats
    .slice(0, 3)
    .map((f, i) => {
      const fy = 898 + i * 116;
      const winColor = f.ratioUpWinRatePct >= 60 ? '#C81E1E' : f.ratioUpWinRatePct <= 40 ? '#0E7C5A' : '#D97706';
      const fillW = Math.round((Math.max(0, Math.min(100, f.ratioUpWinRatePct)) / 100) * 320);
      return `
  <g>
    <rect x="72" y="${fy}" width="936" height="98" rx="12" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
    <text x="96" y="${fy + 38}" font-family="${FONT_SANS}" font-size="19" font-weight="700" fill="#0F172A">往后 ${f.horizonDays} 个交易日</text>
    <text x="96" y="${fy + 70}" font-family="${FONT_MONO}" font-size="14" fill="#64748B">样本 ${f.sampleCount} 日 / ${f.clusterCount} 段</text>
    <text x="330" y="${fy + 42}" font-family="${FONT_MONO}" font-size="30" font-weight="700" fill="${winColor}">${f.ratioUpWinRatePct.toFixed(0)}%</text>
    <text x="418" y="${fy + 40}" font-family="${FONT_SANS}" font-size="14" fill="#475569">创业板跑赢比例</text>
    <rect x="330" y="${fy + 58}" width="320" height="12" rx="6" fill="#E2E8F0"/>
    <rect x="330" y="${fy + 58}" width="${fillW}" height="12" rx="6" fill="${winColor}"/>
    <text x="984" y="${fy + 36}" text-anchor="end" font-family="${FONT_MONO}" font-size="16" font-weight="700" fill="${f.avgRatioChangePct >= 0 ? '#C81E1E' : '#0E7C5A'}">相对均差 ${f.avgRatioChangePct >= 0 ? '+' : ''}${f.avgRatioChangePct.toFixed(1)}%</text>
    <text x="984" y="${fy + 68}" text-anchor="end" font-family="${FONT_MONO}" font-size="14.5" fill="#475569">创业板 ${f.avgGrowthReturnPct >= 0 ? '+' : ''}${f.avgGrowthReturnPct.toFixed(1)}% · ${escapeXml(sr.dividendName)} ${f.avgDividendReturnPct >= 0 ? '+' : ''}${f.avgDividendReturnPct.toFixed(1)}%</text>
  </g>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" viewBox="0 0 1080 1440">
  <rect width="1080" height="1440" fill="#F5F6F8"/>
  ${chrome.top}

  <!-- KPI Summary Card -->
  <rect x="44" y="152" width="992" height="196" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="190" font-family="${FONT_SANS}" font-size="16" fill="#64748B">当前比值（${escapeXml(sr.growthName)} ÷ ${escapeXml(sr.dividendName)}）</text>
  <text x="72" y="242" font-family="${FONT_MONO}" font-size="42" font-weight="700" fill="#0F172A">${sr.currentRatio.toFixed(3)}</text>
  <text x="72" y="274" font-family="${FONT_MONO}" font-size="15" fill="${sr.change20dPct >= 0 ? '#C81E1E' : '#0E7C5A'}">20日 ${sr.change20dPct >= 0 ? '+' : ''}${sr.change20dPct.toFixed(1)}% · 60日 ${sr.change60dPct >= 0 ? '+' : ''}${sr.change60dPct.toFixed(1)}%</text>

  <line x1="382" y1="176" x2="382" y2="282" stroke="#E2E8F0" stroke-width="1"/>
  <text x="410" y="190" font-family="${FONT_SANS}" font-size="15.5" fill="#64748B">近${yearsText}年历史分位</text>
  <text x="410" y="240" font-family="${FONT_MONO}" font-size="38" font-weight="700" fill="${stageColor}">${sr.percentileAll.toFixed(0)}%</text>
  <text x="410" y="274" font-family="${FONT_MONO}" font-size="14.5" fill="#64748B">偏离均值 ${sr.zScoreAll >= 0 ? '+' : ''}${sr.zScoreAll.toFixed(2)}σ（均值 ${sr.meanRatio.toFixed(3)}）</text>

  <rect x="708" y="178" width="300" height="96" rx="12" fill="${stageBg}" stroke="${stageColor}" stroke-width="1.2"/>
  <text x="858" y="216" text-anchor="middle" font-family="${FONT_SANS}" font-size="22" font-weight="700" fill="${stageColor}">${escapeXml(safeStage)}</text>
  <text x="858" y="252" text-anchor="middle" font-family="${FONT_SANS}" font-size="17" font-weight="600" fill="#0F172A">${escapeXml(safePred)}</text>

  <rect x="72" y="294" width="936" height="38" rx="8" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
  <text x="90" y="319" font-family="${FONT_SANS}" font-size="14.5" fill="#334155">${escapeXml(safeHint)}</text>

  <!-- Ratio Channel Chart -->
  <rect x="44" y="366" width="992" height="444" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="402" font-family="${FONT_SANS}" font-size="19" font-weight="700" fill="#0F172A">多年度比值走势与 ±1σ 中枢带（${escapeXml(sr.startDate)} 至 ${escapeXml(sr.latestDate)}）</text>
  <text x="1008" y="402" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" fill="#64748B">顶 ${sr.highRatio.toFixed(3)} / 底 ${sr.lowRatio.toFixed(3)}</text>

  <rect x="${cx0}" y="${Math.max(cy0, yU1).toFixed(1)}" width="${cw}" height="${Math.max(4, Math.min(cy0 + ch, yL1) - Math.max(cy0, yU1)).toFixed(1)}" fill="#DBEAFE" fill-opacity="0.35"/>
  <line x1="${cx0}" y1="${yU1.toFixed(1)}" x2="${cx0 + cw}" y2="${yU1.toFixed(1)}" stroke="#EA580C" stroke-width="1.5" stroke-dasharray="6 5"/>
  <line x1="${cx0}" y1="${yMean.toFixed(1)}" x2="${cx0 + cw}" y2="${yMean.toFixed(1)}" stroke="#64748B" stroke-width="1.8" stroke-dasharray="8 5"/>
  <line x1="${cx0}" y1="${yL1.toFixed(1)}" x2="${cx0 + cw}" y2="${yL1.toFixed(1)}" stroke="#0E7C5A" stroke-width="1.5" stroke-dasharray="6 5"/>
  <text x="${cx0 + cw + 6}" y="${(yU1 + 5).toFixed(1)}" font-family="${FONT_MONO}" font-size="12" fill="#EA580C">+1σ</text>
  <text x="${cx0 + cw + 6}" y="${(yMean + 5).toFixed(1)}" font-family="${FONT_MONO}" font-size="12" fill="#64748B">均值</text>
  <text x="${cx0 + cw + 6}" y="${(yL1 + 5).toFixed(1)}" font-family="${FONT_MONO}" font-size="12" fill="#0E7C5A">-1σ</text>

  ${maPath ? `<path d="${maPath}" fill="none" stroke="#F59E0B" stroke-width="2.2" opacity="0.9"/>` : ''}
  <path d="${ratioPath}" fill="none" stroke="#0F172A" stroke-width="2.8" stroke-linejoin="round"/>
  <circle cx="${xOf(highIdx).toFixed(1)}" cy="${yOf(pts[highIdx].ratio).toFixed(1)}" r="5" fill="#C81E1E" stroke="#FFFFFF" stroke-width="1.8"/>
  <circle cx="${xOf(lowIdx).toFixed(1)}" cy="${yOf(pts[lowIdx].ratio).toFixed(1)}" r="5" fill="#0E7C5A" stroke="#FFFFFF" stroke-width="1.8"/>
  <circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="7" fill="${stageColor}" stroke="#FFFFFF" stroke-width="2.5"/>
  <text x="${cx0}" y="${cy0 + ch + 24}" font-family="${FONT_MONO}" font-size="13" fill="#94A3B8">${escapeXml(pts[0].date)}</text>
  <text x="${cx0 + cw / 2}" y="${cy0 + ch + 24}" text-anchor="middle" font-family="${FONT_SANS}" font-size="13" fill="#64748B">黑线比值 · 橙线60日均值 · 浅蓝带为±1σ常见波动区间</text>
  <text x="${cx0 + cw}" y="${cy0 + ch + 24}" text-anchor="end" font-family="${FONT_MONO}" font-size="13" fill="#94A3B8">${escapeXml(pts[lastIdx].date)}</text>

  <!-- Historical Forward Statistics -->
  <rect x="44" y="828" width="992" height="528" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="868" font-family="${FONT_SANS}" font-size="19.5" font-weight="700" fill="#0F172A">历史处于同类「${escapeXml(sr.zoneLabel)}」后的统计表现</text>
  <text x="1008" y="868" text-anchor="end" font-family="${FONT_SANS}" font-size="13.5" fill="#64748B">无未来函数 · 因果滚动统计</text>
  ${forwardRows}
  <text x="72" y="1310" font-family="${FONT_SANS}" font-size="14.5" fill="#475569">当前指数：${escapeXml(sr.growthName)} ${sr.latestGrowthClose.toFixed(0)} · ${escapeXml(sr.dividendName)} ${sr.latestDividendClose.toFixed(0)}${pm ? ` · 综合参考水位 ${escapeXml(pm.band)}` : ''}</text>
  <text x="72" y="1338" font-family="${FONT_SANS}" font-size="13" fill="#94A3B8">注：历史统计规律仅用于客观复盘观察，不代表未来必然重复。数据日期：${escapeXml(tradeDate)}</text>

  ${chrome.bottom}
</svg>`;
}

function fmtSignedIntDy(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  const r = Math.round(val);
  return `${r > 0 ? '+' : ''}${r}`;
}

function fmtSignedYiDy(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  const abs = Math.abs(val);
  return `${sign}${abs >= 100 ? abs.toFixed(0) : abs.toFixed(1)}亿`;
}

/**
 * Douyin Card 8 (1080 x 1440, 3:4): 底部指标 · 周度方向 · 期指持仓与四维资金统计
 * Zero stock names/codes, strictly neutral OCR-safe phrasing.
 */
export function buildDouyinBottomFundsSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, decisionInsights } = payload;
  const bc = decisionInsights?.bottomChecklist;
  const fut = decisionInsights?.institutionalFutures;
  const cf = decisionInsights?.capitalFlowStructure;
  const weekPlan = bc?.weeklyMainlines;

  const maturityPct = bc ? Math.max(0, Math.min(100, Math.round(bc.maturityPct))) : 0;
  const maturityColor = maturityPct >= 70 ? '#0E7C5A' : maturityPct >= 45 ? '#D97706' : '#C81E1E';
  const safeBcStage = sanitizeDouyinText(bc?.stageLabel || '阶段观察');

  const chrome = buildChrome({
    title: `低位清单 · 期指持仓与资金流向`,
    rightTop: `成熟度 ${maturityPct}%`,
    rightBottom: `${safeBcStage}${weekPlan ? ` · 周锁${weekPlan.weekKey}` : ''} · ${shortDateCn(tradeDate)}`,
    pageTag: 'DOUYIN 08 / 08',
  });

  // Panel 1: Bottom checklist + weekly locked mainlines (y=152..694)
  const items = (bc?.indicators || []).slice(0, 8);
  const checkRows =
    items.length > 0
      ? items
          .map((item, idx) => {
            const col = idx % 2;
            const row = Math.floor(idx / 2);
            const cx = 72 + col * 476;
            const cy = 266 + row * 48;
            const stCol =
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
            const safeName = trunc(sanitizeDouyinText(item.name), 10);
            const safeRead = trunc(sanitizeDouyinText(item.currentReading), 15);
            return `
              <rect x="${cx}" y="${cy}" width="460" height="40" rx="8" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="0.9"/>
              <rect x="${cx + 8}" y="${cy + 9}" width="62" height="22" rx="5" fill="${stBg}"/>
              <text x="${cx + 39}" y="${cy + 25}" text-anchor="middle" font-family="${FONT_SANS}" font-size="12" font-weight="700" fill="${stCol}">${escapeXml(item.statusLabel)}</text>
              <text x="${cx + 78}" y="${cy + 25}" font-family="${FONT_SANS}" font-size="14" font-weight="600" fill="#0F172A">${escapeXml(safeName)}</text>
              <text x="${cx + 448}" y="${cy + 25}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" fill="#475569">${escapeXml(safeRead)}</text>
            `;
          })
          .join('\n')
      : `<text x="540" y="340" text-anchor="middle" font-family="${FONT_SANS}" font-size="17" fill="#94A3B8">待同步历史周期观察数据</text>`;

  const mainlines = (weekPlan?.mainlines || []).slice(0, 5);
  const mlRows =
    mainlines.length > 0
      ? mainlines
          .map((m, idx) => {
            const ry = 514 + idx * 36;
            const safeTitle = trunc(sanitizeDouyinText(m.name), 17);
            const safeStage = sanitizeDouyinText(
              m.stageLabel.replace('压舱石底仓', '稳健压舱')
            );
            const safeSec = trunc(sanitizeDouyinText(m.linkedSectors.slice(0, 3).join('/')), 18);
            return `
              <line x1="72" y1="${ry + 24}" x2="1008" y2="${ry + 24}" stroke="#F1F5F9" stroke-width="1"/>
              <rect x="72" y="${ry - 3}" width="24" height="22" rx="5" fill="#0F172A"/>
              <text x="84" y="${ry + 13}" text-anchor="middle" font-family="${FONT_MONO}" font-size="12.5" font-weight="700" fill="#FDE68A">${m.rank}</text>
              <text x="108" y="${ry + 13}" font-family="${FONT_SANS}" font-size="15.5" font-weight="700" fill="#0F172A">${escapeXml(safeTitle)}</text>
              <text x="416" y="${ry + 13}" font-family="${FONT_SANS}" font-size="13.5" fill="#64748B">${escapeXml(safeSec)}</text>
              <rect x="824" y="${ry - 4}" width="112" height="24" rx="5" fill="#EFF6FF"/>
              <text x="880" y="${ry + 13}" text-anchor="middle" font-family="${FONT_SANS}" font-size="12.5" font-weight="600" fill="#1D4ED8">${escapeXml(safeStage)}</text>
              <text x="1008" y="${ry + 13}" text-anchor="end" font-family="${FONT_MONO}" font-size="15" font-weight="700" fill="#C81E1E">${m.convictionScore}分</text>
            `;
          })
          .join('\n')
      : `<text x="540" y="590" text-anchor="middle" font-family="${FONT_SANS}" font-size="16" fill="#94A3B8">待生成本周锁定观察方向</text>`;

  // Panel 2: Institutional Futures Positions (y=720..988)
  const varieties = fut?.varieties || [];
  const futBias = sanitizeDouyinText(fut?.biasLabel || '暂无实盘数据');
  const futColor = (v: number) => (v > 0 ? '#C81E1E' : v < 0 ? '#0E7C5A' : '#475569');
  const futRows =
    fut && fut.dataSource === 'fuyao_live' && varieties.length > 0
      ? varieties
          .slice(0, 4)
          .map((v, idx) => {
            const ry = 834 + idx * 36;
            return `
              <line x1="72" y1="${ry + 22}" x2="1008" y2="${ry + 22}" stroke="#F1F5F9" stroke-width="1"/>
              <text x="72" y="${ry + 12}" font-family="${FONT_MONO}" font-size="15.5" font-weight="700" fill="#0F172A">${escapeXml(v.varietyCode)}</text>
              <text x="112" y="${ry + 12}" font-family="${FONT_SANS}" font-size="14" fill="#475569">${escapeXml(v.varietyName || `${v.indexName}股指期货`)}</text>
              <text x="396" y="${ry + 12}" text-anchor="end" font-family="${FONT_MONO}" font-size="14.5" fill="#C81E1E">${Math.round(v.longPosition)}</text>
              <text x="500" y="${ry + 12}" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" fill="${futColor(v.longChange)}">${fmtSignedIntDy(v.longChange)}</text>
              <text x="646" y="${ry + 12}" text-anchor="end" font-family="${FONT_MONO}" font-size="14.5" fill="#0E7C5A">${Math.round(v.shortPosition)}</text>
              <text x="750" y="${ry + 12}" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" fill="${futColor(v.shortChange)}">${fmtSignedIntDy(v.shortChange)}</text>
              <text x="892" y="${ry + 12}" text-anchor="end" font-family="${FONT_MONO}" font-size="14.5" font-weight="700" fill="${futColor(v.netPosition)}">${fmtSignedIntDy(v.netPosition)}</text>
              <text x="1008" y="${ry + 12}" text-anchor="end" font-family="${FONT_MONO}" font-size="14.5" font-weight="700" fill="${futColor(v.netChange)}">${fmtSignedIntDy(v.netChange)}</text>
            `;
          })
          .join('\n')
      : `<rect x="72" y="828" width="936" height="118" rx="10" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
         <text x="540" y="882" text-anchor="middle" font-family="${FONT_SANS}" font-size="16" fill="#64748B">股指期货机构席位持仓尚未公布或待同步</text>
         <text x="540" y="914" text-anchor="middle" font-family="${FONT_SANS}" font-size="13.5" fill="#94A3B8">通常于盘后 17:00 左右发布，不作估算展示</text>`;

  // Panel 3: 4-tier market capital flows & sector comparison (ZERO stock names!) (y=1008..1360)
  const mt = cf?.marketTiers;
  const isLhbOnly = mt?.label === '仅龙虎榜可得';
  const safeTierLabel = sanitizeDouyinText(mt?.label || '数据统计中');
  const tierCards = [
    { label: '两市主力净额', val: isLhbOnly ? null : mt?.mainNetYi },
    { label: '超大单(机构)', val: isLhbOnly ? null : mt?.superBigNetYi },
    { label: '大单(大户)', val: isLhbOnly ? null : mt?.bigNetYi },
    { label: '中单资金', val: isLhbOnly ? null : mt?.midNetYi },
    { label: '小单(散户)', val: isLhbOnly ? null : mt?.smallNetYi },
  ];
  const tierCardsSvg = tierCards
    .map((t, i) => {
      const tx = 72 + i * 190;
      const v = typeof t.val === 'number' && Number.isFinite(t.val) ? t.val : null;
      const c = v === null ? '#64748B' : v > 0 ? '#C81E1E' : v < 0 ? '#0E7C5A' : '#475569';
      return `
        <rect x="${tx}" y="1064" width="176" height="72" rx="10" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
        <text x="${tx + 88}" y="1091" text-anchor="middle" font-family="${FONT_SANS}" font-size="13.5" fill="#64748B">${escapeXml(t.label)}</text>
        <text x="${tx + 88}" y="1122" text-anchor="middle" font-family="${FONT_MONO}" font-size="20" font-weight="700" fill="${c}">${fmtSignedYiDy(v)}</text>
      `;
    })
    .join('');

  const bigSecs = (cf?.bigMoneySectors || []).slice(0, 5);
  const retSecs = (cf?.retailInflowSectors || []).slice(0, 5);
  const renderSecRows = (
    rows: Array<{ name: string; val: number | null; pct: number }>,
    xL: number,
    xR: number,
    color: string
  ) =>
    rows.length > 0
      ? rows
          .map((s, idx) => {
            const ry = 1196 + idx * 32;
            const safeN = trunc(sanitizeDouyinText(s.name), 8);
            return `
              <text x="${xL}" y="${ry}" font-family="${FONT_SANS}" font-size="15" font-weight="600" fill="#0F172A">${escapeXml(safeN)}</text>
              <text x="${xR - 86}" y="${ry}" text-anchor="end" font-family="${FONT_MONO}" font-size="14.5" font-weight="700" fill="${color}">${fmtSignedYiDy(s.val)}</text>
              <text x="${xR}" y="${ry}" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" fill="${s.pct >= 0 ? '#C81E1E' : '#0E7C5A'}">${s.pct >= 0 ? '+' : ''}${s.pct.toFixed(1)}%</text>
            `;
          })
          .join('')
      : `<text x="${xL}" y="1230" font-family="${FONT_SANS}" font-size="14.5" fill="#94A3B8">待同步实时板块流向</text>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" viewBox="0 0 1080 1440">
  <rect width="1080" height="1440" fill="#F5F6F8"/>
  ${chrome.top}

  <!-- Panel 1: Historical Bottom Indicators & Weekly-Locked Mainlines -->
  <rect x="44" y="152" width="992" height="552" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="190" font-family="${FONT_SANS}" font-size="21" font-weight="700" fill="#0F172A">历次低位规律指标清单（8 维对照统计）</text>
  <text x="1008" y="190" text-anchor="end" font-family="${FONT_MONO}" font-size="15.5" font-weight="700" fill="${maturityColor}">满足 ${bc?.metCount ?? 0} · 部分 ${bc?.partialCount ?? 0} · 未满 ${bc?.unmetCount ?? 0}</text>
  <rect x="72" y="206" width="936" height="14" rx="7" fill="#E2E8F0"/>
  <rect x="72" y="206" width="${Math.max(12, (maturityPct / 100) * 936).toFixed(1)}" height="14" rx="7" fill="${maturityColor}"/>
  <text x="72" y="246" font-family="${FONT_SANS}" font-size="13.5" fill="#334155">已满足：${escapeXml(trunc(sanitizeDouyinText((bc?.metSummary || '暂无').replace(/^已满足\s*\d+\s*项[：:]/, '').replace(/[。；]$/, '')), 29))}  ·  仍欠缺：${escapeXml(trunc(sanitizeDouyinText((bc?.missingSummary || '暂无').replace(/^仍欠缺(?:\/待巩固)?[：:]/, '').replace(/[。；]$/, '')), 29))}</text>
  ${checkRows}

  <line x1="72" y1="466" x2="1008" y2="466" stroke="#E2E8F0" stroke-width="1"/>
  <text x="72" y="496" font-family="${FONT_SANS}" font-size="19" font-weight="700" fill="#0F172A">后续周期关注方向（按周锁定 ≥7 天不变）</text>
  <text x="1008" y="496" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" fill="#B45309">${weekPlan ? escapeXml(`周锁 ${weekPlan.weekKey} · 至 ${weekPlan.lockExpiresAt}`) : '周度锁定'}</text>
  ${mlRows}

  <!-- Panel 2: Institutional Index Futures -->
  <rect x="44" y="720" width="992" height="270" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="758" font-family="${FONT_SANS}" font-size="20" font-weight="700" fill="#0F172A">机构股指期货多空持仓与变化（沪深300/上证50/中证500/中证1000）</text>
  <text x="1008" y="758" text-anchor="end" font-family="${FONT_SANS}" font-size="15.5" font-weight="700" fill="${fut && fut.totalNetChange > 0 ? '#C81E1E' : fut && fut.totalNetChange < 0 ? '#0E7C5A' : '#64748B'}">${escapeXml(futBias)} · ${escapeXml(fut?.tradeDate || tradeDate)}</text>
  <rect x="72" y="772" width="936" height="32" rx="7" fill="#F8FAFC"/>
  <text x="86" y="793" font-family="${FONT_SANS}" font-size="14" fill="#475569">四品种合计净持仓：<tspan font-family="${FONT_MONO}" font-weight="700" fill="${fut ? futColor(fut.totalNet) : '#64748B'}">${fut && fut.dataSource === 'fuyao_live' ? fmtSignedIntDy(fut.totalNet) : '—'} 手</tspan>   ·   今日净变化：<tspan font-family="${FONT_MONO}" font-weight="700" fill="${fut ? futColor(fut.totalNetChange) : '#64748B'}">${fut && fut.dataSource === 'fuyao_live' ? fmtSignedIntDy(fut.totalNetChange) : '—'} 手</tspan></text>
  <text x="72" y="822" font-family="${FONT_SANS}" font-size="13" font-weight="600" fill="#64748B">品种</text>
  <text x="396" y="822" text-anchor="end" font-family="${FONT_SANS}" font-size="13" font-weight="600" fill="#64748B">多单</text>
  <text x="500" y="822" text-anchor="end" font-family="${FONT_SANS}" font-size="13" font-weight="600" fill="#64748B">多Δ</text>
  <text x="646" y="822" text-anchor="end" font-family="${FONT_SANS}" font-size="13" font-weight="600" fill="#64748B">空单</text>
  <text x="750" y="822" text-anchor="end" font-family="${FONT_SANS}" font-size="13" font-weight="600" fill="#64748B">空Δ</text>
  <text x="892" y="822" text-anchor="end" font-family="${FONT_SANS}" font-size="13" font-weight="600" fill="#64748B">净持仓</text>
  <text x="1008" y="822" text-anchor="end" font-family="${FONT_SANS}" font-size="13" font-weight="600" fill="#64748B">净Δ</text>
  ${futRows}

  <!-- Panel 3: 4-tier Capital Flows (Aggregate Sector Only) -->
  <rect x="44" y="1008" width="992" height="354" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.2"/>
  <text x="72" y="1046" font-family="${FONT_SANS}" font-size="21" font-weight="700" fill="#0F172A">主力 · 大户 · 机构 · 散户四维资金流向</text>
  <text x="1008" y="1046" text-anchor="end" font-family="${FONT_SANS}" font-size="15.5" font-weight="700" fill="${mt && mt.mainNetYi > 0 ? '#C81E1E' : mt && mt.mainNetYi < 0 ? '#0E7C5A' : '#64748B'}">${escapeXml(safeTierLabel)}</text>
  ${tierCardsSvg}

  <line x1="72" y1="1152" x2="1008" y2="1152" stroke="#E2E8F0" stroke-width="1"/>
  <text x="72" y="1174" font-family="${FONT_SANS}" font-size="15.5" font-weight="700" fill="#C81E1E">大额资金流入居前板块 TOP 5</text>
  <text x="562" y="1174" font-family="${FONT_SANS}" font-size="15.5" font-weight="700" fill="#D97706">散户小单流入居前板块 TOP 5</text>
  <line x1="540" y1="1162" x2="540" y2="1340" stroke="#F1F5F9" stroke-width="1.2"/>
  ${renderSecRows(
    bigSecs.map((s) => ({ name: s.name, val: s.mainNetYi, pct: s.pctChange })),
    72,
    518,
    '#C81E1E'
  )}
  ${renderSecRows(
    retSecs.map((s) => ({ name: s.name, val: s.smallNetYi, pct: s.pctChange })),
    562,
    1008,
    '#D97706'
  )}
  <text x="72" y="1352" font-family="${FONT_SANS}" font-size="12.5" fill="#94A3B8">注：本页仅展示板块级聚合资金统计与期指持仓，不列具体名称。数据日：${escapeXml(tradeDate)}</text>

  ${chrome.bottom}
</svg>`;
}

export function buildDouyinCardSvg(kind: DouyinChartKind, payload: MarketOverviewPayload): string {
  const raw = (() => {
    switch (kind) {
      case 'overview':
        return buildDouyinOverviewSvg(payload);
      case 'sentiment':
        return buildDouyinSentimentSvg(payload);
      case 'sectors':
        return buildDouyinSectorsSvg(payload);
      case 'concepts':
        return buildDouyinConceptsSvg(payload);
      case 'positions':
        return buildDouyinPositionsSvg(payload);
      case 'deep':
        return buildDouyinDeepRadarSvg(payload);
      case 'ratio':
        return buildDouyinStyleRatioSvg(payload);
      case 'funds':
        return buildDouyinBottomFundsSvg(payload);
    }
  })();
  return addWatermarkOverlay(raw, '深度思考', 0.055, `wm-dy-${kind}`);
}

function extractDouyinSectionBody(svg: string): string {
  const startMarker = '<!-- CHROME_TOP_END -->';
  const endMarker = '<!-- CHROME_BOTTOM_START -->';
  const sIdx = svg.indexOf(startMarker);
  const eIdx = svg.indexOf(endMarker);
  if (sIdx === -1 || eIdx === -1 || eIdx <= sIdx) {
    throw new Error('抖音卡片 SVG 缺少合图标记');
  }
  return svg.slice(sIdx + startMarker.length, eIdx);
}

/**
 * Stitches all 8 Douyin 3:4 compliant cards into a single seamless high-res vertical poster
 * with one unified top brand header, clean section dividers, and one bottom disclaimer footer.
 */
export function buildDouyinLongPosterSvg(payload: MarketOverviewPayload): string {
  const { tradeDate, marketSentiment, decisionInsights } = payload;
  const sections: Array<{ tag: string; title: string; svg: string }> = [
    { tag: '01', title: '收盘全景与八大核心指数温度', svg: buildDouyinOverviewSvg(payload) },
    { tag: '02', title: '五维情绪温度拆解与连板梯队', svg: buildDouyinSentimentSvg(payload) },
    { tag: '03', title: '行业板块五维活跃度评分', svg: buildDouyinSectorsSvg(payload) },
    { tag: '04', title: '概念题材热度与炸板分歧统计', svg: buildDouyinConceptsSvg(payload) },
    { tag: '05', title: '八大指数位置区与量价观察', svg: buildDouyinPositionsSvg(payload) },
    { tag: '06', title: '资金斜率 · 前排分歧 · 历史相似统计', svg: buildDouyinDeepRadarSvg(payload) },
    {
      tag: '07',
      title: `创业板 / ${decisionInsights?.styleRatio?.dividendName || '红利低波'} 历史比值高低位观察`,
      svg: buildDouyinStyleRatioSvg(payload),
    },
    {
      tag: '08',
      title: '低位清单 · 周度主线 · 期指与四维资金',
      svg: buildDouyinBottomFundsSvg(payload),
    },
  ];

  const headerH = 154;
  const dividerH = 52;
  const bodyH = 1236; // original card body sits at y=140..1376
  const bodyOffsetY = 140;
  const footerH = 88;
  const totalH = headerH + sections.length * (dividerH + bodyH) + footerH;

  const cycleLabel = decisionInsights?.emotionCycle?.phaseLabel;
  const trendLabel = decisionInsights?.trendRisk?.modeLabel;
  const pm = decisionInsights?.executiveDecision?.positionModel;
  const rightMeta = sanitizeDouyinText(
    [
      marketSentiment.label,
      cycleLabel ? `周期:${cycleLabel}` : '',
      trendLabel ? `趋势:${trendLabel}` : '',
    ]
      .filter(Boolean)
      .join(' · ')
  );

  let curY = headerH;
  const renderedSections = sections
    .map((sec) => {
      const dividerY = curY;
      const contentY = curY + dividerH;
      curY += dividerH + bodyH;
      const body = extractDouyinSectionBody(sec.svg);
      return `
  <!-- Section ${sec.tag} Divider -->
  <g transform="translate(0, ${dividerY})">
    <rect x="44" y="14" width="44" height="28" rx="6" fill="#0F172A"/>
    <text x="66" y="34" text-anchor="middle" font-family="${FONT_MONO}" font-size="15" font-weight="700" fill="#FDE68A">${sec.tag}</text>
    <text x="102" y="35" font-family="${FONT_SANS}" font-size="21" font-weight="700" fill="#0F172A">${escapeXml(sec.title)}</text>
    <line x1="560" y1="28" x2="1036" y2="28" stroke="#CBD5E1" stroke-width="1.2"/>
  </g>
  <!-- Section ${sec.tag} Body -->
  <g transform="translate(0, ${contentY - bodyOffsetY})">
    ${body}
  </g>`;
    })
    .join('\n');

  const footerY = curY;

  return addWatermarkOverlay(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${totalH}" viewBox="0 0 1080 ${totalH}">
  <rect width="1080" height="${totalH}" fill="#F5F6F8"/>

  <!-- Unified Brand Header -->
  <rect width="1080" height="${headerH}" fill="#0F172A"/>
  <rect x="0" y="${headerH - 5}" width="1080" height="5" fill="#F59E0B"/>
  <text x="44" y="54" font-family="${FONT_SANS}" font-size="34" font-weight="700" fill="#FFFFFF">A股收盘全景合图 · ${escapeXml(shortDateCn(tradeDate))}</text>
  <text x="44" y="88" font-family="${FONT_SANS}" font-size="17" font-weight="500" fill="#FDE68A">${escapeXml(HEADER_COPYRIGHT)}</text>
  <text x="44" y="118" font-family="${FONT_SANS}" font-size="15.5" fill="#94A3B8">${escapeXml(HEADER_SOURCE)}</text>
  <text x="1036" y="58" text-anchor="end" font-family="${FONT_MONO}" font-size="34" font-weight="700" fill="#FFFFFF">${marketSentiment.score} 分</text>
  <text x="1036" y="92" text-anchor="end" font-family="${FONT_SANS}" font-size="16" fill="#CBD5E1">${escapeXml(rightMeta)}</text>
  <text x="1036" y="120" text-anchor="end" font-family="${FONT_MONO}" font-size="13.5" fill="#94A3B8">${pm ? `综合参考 ${escapeXml(pm.band)} · ` : ''}${escapeXml(tradeDate)} · 8合1高清竖版长图</text>

  ${renderedSections}

  <!-- Unified Footer -->
  <g transform="translate(0, ${footerY})">
    <line x1="44" y1="18" x2="1036" y2="18" stroke="#CBD5E1" stroke-width="1.2"/>
    <text x="44" y="54" font-family="${FONT_SANS}" font-size="16" font-weight="600" fill="#475569">${escapeXml(FOOTER_TEXT)}</text>
    <text x="1036" y="54" text-anchor="end" font-family="${FONT_MONO}" font-size="14" fill="#94A3B8">DOUYIN POSTER · 8 IN 1</text>
  </g>
</svg>`, '深度思考', 0.055, 'wm-dy-poster');
}
