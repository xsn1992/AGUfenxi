import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOverviewCardSvg,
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

test('buildOverviewCardSvg renders complete valid SVG without NaN', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const svg = buildOverviewCardSvg(payload);
  assert.ok(svg.startsWith('<?xml version="1.0"'));
  assert.ok(svg.includes('<svg'));
  assert.ok(svg.includes('</svg>'));
  assert.ok(svg.includes('收评'));
  assert.ok(svg.includes('上证指数'));
  assert.ok(!svg.includes('NaN'));
});

test('buildSentimentCardSvg renders 5-factor breakdown, ladder, and scenarios without NaN', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const svg = buildSentimentCardSvg(payload);
  assert.ok(svg.includes('<svg'));
  assert.ok(svg.includes('</svg>'));
  assert.ok(svg.includes('指数趋势'));
  assert.ok(svg.includes('连板天梯'));
  assert.ok(svg.includes('高开强攻'));
  assert.ok(!svg.includes('NaN'));
});

test('buildSectorsCardSvg renders 5-factor sector rankings with masked stock names and no NaN', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const svg = buildSectorsCardSvg(payload);
  assert.ok(svg.startsWith('<?xml version="1.0"'));
  assert.ok(svg.includes('行业板块五维量化评分'));
  assert.ok(svg.includes('弱势回避板块'));
  assert.ok(svg.includes('**'));
  assert.ok(!svg.includes('NaN'));
});

