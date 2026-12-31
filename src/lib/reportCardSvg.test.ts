import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBottomFundsCardSvg,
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

test('buildBottomFundsCardSvg renders bottom checklist, weekly mainlines, futures, and 4-tier capital flows without NaN or banned terms', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const emptySvg = buildBottomFundsCardSvg(payload);
  assert.ok(emptySvg.startsWith('<?xml version="1.0"'));
  assert.ok(emptySvg.includes('</svg>'));
  assert.ok(emptySvg.includes(HEADER_COPYRIGHT));
  assert.ok(emptySvg.includes(FOOTER_TEXT));
  assert.ok(emptySvg.includes('CARD 08 / BOTTOM CHECKLIST'));
  assert.ok(!emptySvg.includes('量化'));
  assert.ok(!emptySvg.includes('NaN'));

  const populated = {
    ...payload,
    decisionInsights: {
      ...payload.decisionInsights!,
      institutionalFutures: {
        tradeDate: '2026-12-30',
        dataSource: 'fuyao_live' as const,
        dataSourceNote: '同花顺扶摇实时数据',
        totalLong: 120500,
        totalLongChange: 3200,
        totalShort: 131200,
        totalShortChange: -1400,
        totalNet: -10700,
        totalNetChange: 4600,
        biasLabel: '空头回补偏暖' as const,
        summary: '机构净空单收敛',
        varieties: [
          {
            varietyCode: 'IF' as const,
            varietyName: '沪深300股指期货',
            indexName: '沪深300',
            date: '2026-12-30',
            volume: 85000,
            volumeChange: 4100,
            longPosition: 45200,
            longChange: 1200,
            shortPosition: 48600,
            shortChange: -500,
            netPosition: -3400,
            netChange: 1700,
            mainClosePrice: 3920,
            mainChangePct: 0.55,
            topLongMembers: [
              { companyName: '中信期货', longPosition: 12400, longChange: 420, shortPosition: 8100, shortChange: -100, netPosition: 4300, netChange: 520, threeDayNetChange: 900, fiveDayNetChange: 1200, dayMood: 0.6 },
            ],
            topShortMembers: [
              { companyName: '海通期货', longPosition: 6200, longChange: -50, shortPosition: 11200, shortChange: -320, netPosition: -5000, netChange: 270, threeDayNetChange: 300, fiveDayNetChange: 400, dayMood: 0.4 },
            ],
          },
        ],
      },
      capitalFlowStructure: {
        tradeDate: '2026-12-30',
        dataSource: 'eastmoney_live' as const,
        dataSourceNote: '东方财富实时数据',
        marketTiers: {
          orgLhbNetYi: 12.4,
          hotMoneyLhbNetYi: 5.2,
          superBigNetYi: 96.2,
          bigNetYi: 3.9,
          mainNetYi: 100.1,
          midNetYi: -38.5,
          smallNetYi: -61.6,
          shMainNetYi: 62.1,
          szMainNetYi: 38.0,
          cybMainNetYi: 19.3,
          kc50MainNetYi: 11.4,
          label: '主力机构主导流入' as const,
          summary: '主力大幅流入，散户小单流出',
        },
        bigMoneySectors: [
          { code: 'BK0448', name: '通信设备', pctChange: 2.8, mainNetYi: 32.4, mainRatioPct: 6.2, superBigNetYi: 24.1, bigNetYi: 8.3, midNetYi: -12.1, smallNetYi: -20.3, smallRatioPct: -3.9, tag: 'big_money' as const },
        ],
        retailInflowSectors: [
          { code: 'BK0475', name: '银行', pctChange: -0.6, mainNetYi: -15.2, mainRatioPct: -2.1, superBigNetYi: -10.5, bigNetYi: -4.7, midNetYi: 3.1, smallNetYi: 12.1, smallRatioPct: 1.7, tag: 'retail_inflow' as const },
        ],
        bigMoneyStocks: [
          { code: '000938', name: '紫光股份', pctChange: 4.5, mainNetYi: 8.6, mainRatioPct: 14.2, superBigNetYi: 6.1, bigNetYi: 2.5, midNetYi: -3.4, smallNetYi: -5.2, smallRatioPct: -8.6, tag: 'big_money' as const },
        ],
        retailInflowStocks: [
          { code: '600519', name: '贵州茅台', pctChange: -0.8, mainNetYi: -4.3, mainRatioPct: -5.1, superBigNetYi: -2.8, bigNetYi: -1.5, midNetYi: 1.2, smallNetYi: 3.1, smallRatioPct: 3.7, tag: 'retail_inflow' as const },
        ],
      },
    },
  };
  const svg = buildBottomFundsCardSvg(populated);
  assert.ok(svg.includes('中信期货'));
  assert.ok(svg.includes('海通期货'));
  assert.ok(svg.includes('紫光**'));
  assert.ok(svg.includes('贵州**'));
  assert.ok(!svg.includes('紫光股份'));
  assert.ok(!svg.includes('贵州茅台'));
  assert.ok(svg.includes('通信设备'));
  assert.ok(svg.includes('+100亿'));
  assert.ok(!svg.includes('量化'));
  assert.ok(!svg.includes('NaN'));
});

