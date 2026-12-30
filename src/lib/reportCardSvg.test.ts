import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConceptsCardSvg,
  buildDeepRadarCardSvg,
  buildOverviewCardSvg,
  buildPositionsCardSvg,
  buildSectorsCardSvg,
  buildSentimentCardSvg,
  buildStyleRatioCardSvg,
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
  assert.ok(svg.includes('综合建议总仓位'));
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
  assert.ok(svg.includes('综合建议总仓位'));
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

test('buildStyleRatioCardSvg renders populated Growth/Dividend ratio and empty fallback without NaN', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const emptySvg = buildStyleRatioCardSvg(payload);
  assert.ok(emptySvg.startsWith('<?xml version="1.0"'));
  assert.ok(emptySvg.includes(HEADER_COPYRIGHT));
  assert.ok(emptySvg.includes(FOOTER_TEXT));
  assert.ok(!emptySvg.includes('量化'));
  assert.ok(!emptySvg.includes('NaN'));

  const withRatio = {
    ...payload,
    decisionInsights: {
      ...payload.decisionInsights!,
      styleRatio: {
        growthCode: '399006.SZ',
        growthName: '创业板指',
        dividendCode: 'H30269.CSI',
        dividendName: '红利低波',
        latestDate: '2026-12-30',
        latestGrowthClose: 2150,
        latestDividendClose: 10800,
        currentRatio: 0.199,
        change1dPct: 0.85,
        change20dPct: -3.4,
        change60dPct: -6.2,
        percentileAll: 18.5,
        percentile250d: 14.0,
        percentile60d: 12.0,
        zScoreAll: -1.35,
        meanRatio: 0.245,
        stdRatio: 0.034,
        ma60: 0.212,
        highRatio: 0.34,
        highDate: '2023-02-15',
        lowRatio: 0.185,
        lowDate: '2026-11-04',
        lookbackDays: 900,
        startDate: '2023-01-03',
        stage: 'growth_low' as const,
        stageLabel: '成长偏低区',
        predictionLabel: '偏底部蓄势',
        zoneKey: 'low' as const,
        zoneLabel: '低位区',
        summary: '当前创业板/红利低波处于历史低位区，具备估值修复弹性。',
        actionHint: '可留意成长低位修复与红利均衡配置。',
        forwardStats: [
          { horizonDays: 20, sampleCount: 45, clusterCount: 6, ratioUpWinRatePct: 64, avgRatioChangePct: 2.1, avgGrowthReturnPct: 3.4, avgDividendReturnPct: 1.2 },
          { horizonDays: 60, sampleCount: 40, clusterCount: 5, ratioUpWinRatePct: 72, avgRatioChangePct: 5.5, avgGrowthReturnPct: 7.2, avgDividendReturnPct: 1.6 },
          { horizonDays: 120, sampleCount: 32, clusterCount: 4, ratioUpWinRatePct: 78, avgRatioChangePct: 9.8, avgGrowthReturnPct: 12.0, avgDividendReturnPct: 2.1 },
        ],
        series: Array.from({ length: 40 }, (_, i) => ({
          date: `2026-${String(Math.floor(i / 20) + 11).padStart(2, '0')}-${String((i % 20) + 1).padStart(2, '0')}`,
          ratio: 0.26 - i * 0.0015 + Math.sin(i / 3) * 0.008,
          ma60: 0.23,
          mean: 0.245,
          upper1Sd: 0.279,
          lower1Sd: 0.211,
          upper2Sd: 0.313,
          lower2Sd: 0.177,
          growthClose: 2200 - i * 2,
          dividendClose: 10500 + i * 5,
        })),
      },
    },
  };
  const svg = buildStyleRatioCardSvg(withRatio);
  assert.ok(svg.startsWith('<?xml version="1.0"'));
  assert.ok(svg.includes('</svg>'));
  assert.ok(svg.includes('创业板指 / 红利低波'));
  assert.ok(svg.includes('0.199'));
  assert.ok(svg.includes(HEADER_COPYRIGHT));
  assert.ok(svg.includes(FOOTER_TEXT));
  assert.ok(!svg.includes('量化'));
  assert.ok(!svg.includes('NaN'));
});
