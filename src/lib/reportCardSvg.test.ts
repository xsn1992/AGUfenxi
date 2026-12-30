import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConceptsCardSvg,
  buildDeepRadarCardSvg,
  buildOverviewCardSvg,
  buildPositionsCardSvg,
  buildSectorsCardSvg,
  buildSentimentCardSvg,
  escapeXml,
  maskStockName,
} from './reportCardSvg';
import { buildMarketOverview } from '../../server/fuyaoClient';
import { buildSeedMarketInput } from '../../server/seedSnapshot';

test('escapeXml escapes special XML characters', () => {
  assert.equal(escapeXml('<A & "B">\''), '&lt;A &amp; &quot;B&quot;&gt;&#39;');
});

test('maskStockName masks the last two characters cleanly', () => {
  assert.equal(maskStockName('声迅股份'), '声迅**');
  assert.equal(maskStockName('奇安信-U'), '奇安信**');
  assert.equal(maskStockName('凯瑞德'), '凯**');
  assert.equal(maskStockName('万科'), '万*');
  assert.equal(maskStockName(''), '—');
});

const HEADER_COPYRIGHT = '版权所有，禁止转载，分析源于：深度思考';
const HEADER_SOURCE = '数据来源：同花顺';
const FOOTER_TEXT = 'A股收盘分析系统引擎，仅供参考，不提供任何建议';

test('buildOverviewCardSvg renders complete valid SVG without NaN', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const svg = buildOverviewCardSvg(payload);
  assert.ok(svg.startsWith('<?xml version="1.0"'));
  assert.ok(svg.includes('<svg'));
  assert.ok(svg.includes('</svg>'));
  assert.ok(svg.includes('A股收盘总览 · 收评'));
  assert.ok(svg.includes(HEADER_COPYRIGHT));
  assert.ok(svg.includes(HEADER_SOURCE));
  assert.ok(svg.includes(FOOTER_TEXT));
  assert.ok(!svg.includes('量化'));
  assert.ok(svg.includes('上证指数'));
  assert.ok(!svg.includes('NaN'));
});

test('buildSentimentCardSvg renders 5-factor breakdown, ladder, and scenarios without NaN', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const svg = buildSentimentCardSvg(payload);
  assert.ok(svg.includes('<svg'));
  assert.ok(svg.includes('</svg>'));
  assert.ok(svg.includes('市场综合情绪拆解与连板天梯 · 收评'));
  assert.ok(svg.includes(HEADER_COPYRIGHT));
  assert.ok(svg.includes(HEADER_SOURCE));
  assert.ok(svg.includes(FOOTER_TEXT));
  assert.ok(!svg.includes('量化'));
  assert.ok(svg.includes('指数趋势'));
  assert.ok(svg.includes('连板天梯'));
  assert.ok(svg.includes('高开强攻'));
  assert.ok(!svg.includes('NaN'));
});

test('buildSectorsCardSvg renders 5-factor sector rankings with masked stock names and no NaN', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const svg = buildSectorsCardSvg(payload);
  assert.ok(svg.startsWith('<?xml version="1.0"'));
  assert.ok(svg.includes('行业板块五维评分 · 收评'));
  assert.ok(svg.includes(HEADER_COPYRIGHT));
  assert.ok(svg.includes(HEADER_SOURCE));
  assert.ok(svg.includes(FOOTER_TEXT));
  assert.ok(!svg.includes('量化'));
  assert.ok(svg.includes('弱势回避板块'));
  assert.ok(svg.includes('**'));
  assert.ok(!svg.includes('NaN'));
});

test('buildConceptsCardSvg renders concepts, limit breaks, and anomaly keywords with masked stock names', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const svg = buildConceptsCardSvg(payload);
  assert.ok(svg.startsWith('<?xml version="1.0"'));
  assert.ok(svg.includes('概念题材热度与炸板大面监控 · 收评'));
  assert.ok(svg.includes(HEADER_COPYRIGHT));
  assert.ok(svg.includes(HEADER_SOURCE));
  assert.ok(svg.includes(FOOTER_TEXT));
  assert.ok(!svg.includes('量化'));
  assert.ok(svg.includes('炸板池明细与“大面率”预警'));
  assert.ok(svg.includes('今日个股异动催化热词 TOP 6'));
  assert.ok(svg.includes('**'));
  assert.ok(!svg.includes('NaN'));
});

test('buildPositionsCardSvg renders price channel, 5-zone position ladder, and 8-index matrix without NaN', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const svg = buildPositionsCardSvg(payload);
  assert.ok(svg.startsWith('<?xml version="1.0"'));
  assert.ok(svg.includes('顶底定位与阶梯仓位分布 · 收评'));
  assert.ok(svg.includes(HEADER_COPYRIGHT));
  assert.ok(svg.includes(HEADER_SOURCE));
  assert.ok(svg.includes(FOOTER_TEXT));
  assert.ok(!svg.includes('量化'));
  assert.ok(svg.includes('点位阶梯仓位分布图'));
  assert.ok(svg.includes('八大核心指数顶底位置与量价总览'));
  assert.ok(svg.includes('量比'));
  assert.ok(!svg.includes('NaN'));
});

test('buildDeepRadarCardSvg renders money-flow slopes, leader divergence radar, and historical analogs without NaN', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const svg = buildDeepRadarCardSvg(payload);
  assert.ok(svg.startsWith('<?xml version="1.0"'));
  assert.ok(svg.includes('</svg>'));
  assert.ok(svg.includes('深度决策雷达 · 资金斜率 · 背离补涨 · 相似胜率'));
  assert.ok(svg.includes(HEADER_COPYRIGHT));
  assert.ok(svg.includes(HEADER_SOURCE));
  assert.ok(svg.includes(FOOTER_TEXT));
  assert.ok(!svg.includes('量化'));
  assert.ok(svg.includes('行业资金流 3/5 日净流入斜率'));
  assert.ok(svg.includes('领涨板块与龙头股背离 / 补涨雷达'));
  assert.ok(svg.includes('历史相似盘面匹配与次日胜率推演'));
  assert.ok(svg.includes('CARD 06 / DEEP DECISION RADAR'));
  assert.ok(!svg.includes('NaN'));
});

