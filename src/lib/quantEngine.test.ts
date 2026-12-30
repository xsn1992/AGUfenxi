import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateAnomalyKeywords,
  buildBriefArticle500,
  buildDingTalkMarkdown,
  buildDouyinSummary200,
  buildTomorrowForecast,
  classifySentiment,
  computeIntradayPosition,
  evaluateTradingDayPushGuard,
  getBeijingParts,
  getNextBeijingSchedule,
  sanitizeDouyinCopy,
  scoreConcepts,
  scoreIndexSentiment,
  scoreMarketSentiment,
  scoreSectors,
  summarizeLimitBreaks,
  validateDingTalkWebhook,
} from './quantEngine';
import { buildMarketOverview } from '../../server/fuyaoClient';
import { buildSeedMarketInput } from '../../server/seedSnapshot';
import type { IndexRaw, LimitLadderDay, MarketLimitStats, SectorRaw } from '../types/market';

const sampleStats: MarketLimitStats = {
  tradeDate: '2026-12-28',
  sealRate: 0.733,
  limitUpCount: 53,
  limitDownCount: 59,
  limitBreakCount: 16,
  touchedLimitUpCount: 60,
  exactBoards: [
    { boardNum: 3, stockCount: 1 },
    { boardNum: 2, stockCount: 5 },
  ],
  pageBoards: [
    { boardLevel: 'one', stockCount: 38, promotionRate: null },
    { boardLevel: 'two', stockCount: 5, promotionRate: 0.29 },
  ],
};

const sampleLadder: LimitLadderDay[] = [
  { date: '2026-12-28', twoBoard: 5, threeBoard: 1, fourBoard: 0, fiveBoard: 0, sixBoard: 0, sevenOver: 0, highBoardNames: ['天融信(3)'] },
  { date: '2026-12-25', twoBoard: 4, threeBoard: 2, fourBoard: 1, fiveBoard: 0, sixBoard: 0, sevenOver: 0, highBoardNames: ['广东鸿图(4)'] },
];

test('classifySentiment maps score bands to Chinese emotion states', () => {
  assert.equal(classifySentiment(15).level, 'ice_extreme');
  assert.equal(classifySentiment(35).level, 'ice');
  assert.equal(classifySentiment(52).level, 'neutral');
  assert.equal(classifySentiment(70).level, 'warm');
  assert.equal(classifySentiment(88).level, 'overheated');
});

test('computeIntradayPosition bounds flat and normal ranges', () => {
  assert.equal(computeIntradayPosition(100, 110, 90, 110), 1);
  assert.equal(computeIntradayPosition(100, 110, 90, 90), 0);
  assert.equal(computeIntradayPosition(100, 100, 100, 100), 0.5);
});

test('scoreIndexSentiment and scoreMarketSentiment return valid 0..100 scores', () => {
  const sh: IndexRaw = {
    thscode: '000001.SH',
    name: '上证指数',
    shortName: '上证',
    lastPrice: 3553.67,
    priceChange: -4.07,
    pctChange: -0.11,
    openPrice: 3548.47,
    highPrice: 3562.59,
    lowPrice: 3545.27,
    prevPrice: 3557.74,
    turnoverYi: 5205.3,
    history: [
      { date: '2026-12-22', dateMs: 1, open: 3560, high: 3570, low: 3540, close: 3550, volume: 1, turnoverYi: 5000 },
      { date: '2026-12-23', dateMs: 2, open: 3550, high: 3565, low: 3542, close: 3555, volume: 1, turnoverYi: 5100 },
      { date: '2026-12-24', dateMs: 3, open: 3555, high: 3568, low: 3548, close: 3559, volume: 1, turnoverYi: 5050 },
      { date: '2026-12-25', dateMs: 4, open: 3559, high: 3562, low: 3545, close: 3557.74, volume: 1, turnoverYi: 4980 },
      { date: '2026-12-28', dateMs: 5, open: 3548.47, high: 3562.59, low: 3545.27, close: 3553.67, volume: 1, turnoverYi: 5205.3 },
    ],
  };

  const idxScore = scoreIndexSentiment(sh, sampleStats, 3);
  assert.ok(idxScore.score >= 5 && idxScore.score <= 98);
  assert.ok(idxScore.support < sh.lastPrice);
  assert.ok(idxScore.resistance > sh.lastPrice);

  const overall = scoreMarketSentiment([idxScore], sampleStats, sampleLadder, 11346);
  assert.ok(overall.score >= 5 && overall.score <= 98);
  assert.equal(overall.maxBoardHeight, 3);
  assert.equal(overall.components.length, 5);
});

test('scoreSectors ranks strong catalyst sectors above weak falling sectors', () => {
  const sectors: SectorRaw[] = [
    { thscode: '881129.TI', name: '通信设备', lastPrice: 6672, pctChange: 0.97, openPrice: 6578, highPrice: 6820, lowPrice: 6527, turnoverYi: 706.2 },
    { thscode: '881169.TI', name: '贵金属', lastPrice: 3976, pctChange: -3.04, openPrice: 4092, highPrice: 4096, lowPrice: 3946, turnoverYi: 111.9 },
  ];
  const scored = scoreSectors(
    sectors,
    [
      {
        thscode: '688635.SH',
        name: '长进光子',
        lastPrice: 157.27,
        pctChange: 20,
        limitUpTime: '10:31',
        reason: '特种光纤+光纤概念+商业航天',
        continueDays: 1,
        continueText: '首板',
        sealMoneyWan: 6092,
        openTimes: 1,
      },
    ],
    [],
    []
  );
  assert.equal(scored[0].name, '通信设备');
  assert.ok(scored[0].score > scored[1].score);
  assert.equal(scored[0].limitUpMatches, 1);
  assert.equal(scored[1].category, 'risk_avoid');
});

test('buildTomorrowForecast scenario probabilities sum to 100', () => {
  const overall = scoreMarketSentiment([], sampleStats, sampleLadder, 11346);
  const forecast = buildTomorrowForecast([], overall, [], sampleStats);
  const sum = forecast.scenarios.reduce((acc, s) => acc + s.probability, 0);
  assert.equal(sum, 100);
});

test('validateDingTalkWebhook enforces https official DingTalk host', () => {
  assert.equal(validateDingTalkWebhook('https://oapi.dingtalk.com/robot/send?access_token=abc123456789').valid, true);
  assert.equal(validateDingTalkWebhook('http://oapi.dingtalk.com/robot/send?access_token=abc').valid, false);
  assert.equal(validateDingTalkWebhook('https://evil.example.com/robot/send?access_token=abc').valid, false);
  assert.equal(validateDingTalkWebhook('https://oapi.dingtalk.com/robot/send').valid, false);
});

test('getNextBeijingSchedule skips weekends for 18:00 CST', () => {
  // Friday 2026-12-25 11:00 UTC = 19:00 CST -> next weekday 18:00 CST is Monday 2026-12-28
  const fridayNightUtc = new Date('2026-12-25T11:00:00Z');
  const bj = getBeijingParts(fridayNightUtc);
  assert.equal(bj.hour, 19);
  const next = getNextBeijingSchedule(18, 0, true, fridayNightUtc);
  assert.ok(next.label.startsWith('2026-12-28 18:00'));
});

test('summarizeLimitBreaks classifies risk level and counts big-loss stocks', () => {
  const summary = summarizeLimitBreaks(
    [
      { thscode: '000001.SZ', name: '甲公司', lastPrice: 10, pctChange: -1.5, drawdownFromLimitPct: 11.5, openTimes: 4, firstSealTime: '09:35', lastSealTime: '10:12', turnoverRatioPct: 22, turnoverYi: 8 },
      { thscode: '000002.SZ', name: '乙公司', lastPrice: 10, pctChange: 1.2, drawdownFromLimitPct: 8.8, openTimes: 2, firstSealTime: '09:42', lastSealTime: '11:02', turnoverRatioPct: 15, turnoverYi: 5 },
      { thscode: '000003.SZ', name: '丙公司', lastPrice: 10, pctChange: 0.4, drawdownFromLimitPct: 9.6, openTimes: 3, firstSealTime: '10:01', lastSealTime: '13:30', turnoverRatioPct: 19, turnoverYi: 6 },
      { thscode: '000004.SZ', name: '丁公司', lastPrice: 10, pctChange: 1.8, drawdownFromLimitPct: 8.2, openTimes: 1, firstSealTime: '10:15', lastSealTime: '14:05', turnoverRatioPct: 12, turnoverYi: 4 },
      { thscode: '000005.SZ', name: '戊公司', lastPrice: 10, pctChange: 0.9, drawdownFromLimitPct: 9.1, openTimes: 2, firstSealTime: '10:30', lastSealTime: '14:22', turnoverRatioPct: 14, turnoverYi: 3 },
      { thscode: '000006.SZ', name: '己公司', lastPrice: 10, pctChange: 1.1, drawdownFromLimitPct: 8.9, openTimes: 2, firstSealTime: '10:40', lastSealTime: '14:40', turnoverRatioPct: 11, turnoverYi: 2 },
    ],
    sampleStats
  );
  assert.equal(summary.count, sampleStats.limitBreakCount);
  assert.equal(summary.bigLossCount, 6);
  assert.equal(summary.riskLevel, 'severe');
  assert.ok(summary.avgDrawdownPct > 8);
});

test('aggregateAnomalyKeywords and scoreConcepts rank active concepts cleanly', () => {
  const kwStats = aggregateAnomalyKeywords([
    { thscode: '000001.SZ', name: '测试一', tagName: '业绩预增', analysisContent: '', keywords: ['算力', 'AI应用'] },
    { thscode: '000002.SZ', name: '测试二', tagName: '订单落地', analysisContent: '', keywords: ['算力'] },
  ]);
  assert.equal(kwStats[0].keyword, '算力');
  assert.equal(kwStats[0].count, 2);

  const conceptMap = new Map<string, string[]>([
    ['000001.SZ', ['算力租赁']],
  ]);
  const ranked = scoreConcepts(
    [
      { thscode: '885001.TI', name: '算力租赁', lastPrice: 1200, pctChange: 4.5, openPrice: 1160, highPrice: 1210, lowPrice: 1150, turnoverYi: 380 },
      { thscode: '885002.TI', name: '冷门题材', lastPrice: 900, pctChange: -1.2, openPrice: 915, highPrice: 918, lowPrice: 895, turnoverYi: 30 },
    ],
    [{ thscode: '000001.SZ', name: '测试一', lastPrice: 10, pctChange: 10, limitUpTime: '09:35', reason: '算力', continueDays: 2, continueText: '2连板', sealMoneyWan: 9000, openTimes: 0 }],
    [],
    conceptMap,
    [{ thscode: '000001.SZ', name: '测试一', tagName: '订单落地', analysisContent: '', keywords: ['算力'] }]
  );
  assert.equal(ranked[0].name, '算力租赁');
  assert.equal(ranked[0].limitUpMatches, 1);
  assert.ok(ranked[0].score > ranked[1].score);
});

test('generated brief article and DingTalk markdown include exact disclaimer and Douyin summary', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const article = buildBriefArticle500(payload);
  const dy = buildDouyinSummary200(payload);
  const md = buildDingTalkMarkdown('测试收评', payload, article, dy);
  assert.ok(article.includes('仅供参考，不提供任何建议'));
  assert.ok(md.includes('仅供参考，不提供任何建议'));
  assert.ok(!md.includes('抖音宣发精简版'), 'Douyin copy must be sent separately, not embedded in main markdown');
  assert.ok(Array.from(dy).length <= 200);
  assert.ok(dy.includes('收评'), `missing default keyword 收评: ${dy}`);
  assert.ok(dy.includes('仅供参考，不提供任何建议'));
  assert.ok(dy.includes('MA20上'), `missing trend MA20: ${dy}`);
  assert.ok(dy.includes('同步') && dy.includes('分歧'), `missing divergence counts: ${dy}`);
  assert.ok(dy.includes('参考区间'), `missing key range: ${dy}`);
  assert.ok(!/荐股|私信|加群|抄底|逃顶|必涨|稳赚|买入|卖出|000001\.SH/.test(dy));
});

test('sanitizeDouyinCopy removes banned Douyin terms, stock codes, and caps at 200 chars', () => {
  const dirty = '荐股老师私信加群微信VX必涨稳赚抄底买入000001.SH 600519，' + '市场数据观察'.repeat(40);
  const clean = sanitizeDouyinCopy(dirty);
  assert.ok(Array.from(clean).length <= 200);
  assert.ok(clean.includes('仅供参考，不提供任何建议'));
  assert.ok(!/荐股|老师|私信|加群|微信|VX|必涨|稳赚|抄底|买入|000001\.SH|600519/.test(clean));
});

test('evaluateTradingDayPushGuard skips weekends, cached snapshots, and holidays unless forced', () => {
  // Saturday 2026-12-26 18:00 CST (10:00 UTC)
  const sat = evaluateTradingDayPushGuard({ now: new Date('2026-12-26T10:00:00Z'), tradeDate: '2026-12-25', dataSource: 'fuyao_live' });
  assert.equal(sat.shouldPush, false);
  assert.match(sat.reason || '', /周末/);

  // Tuesday 2026-12-29 18:00 CST with cached snapshot
  const cached = evaluateTradingDayPushGuard({ now: new Date('2026-12-29T10:00:00Z'), tradeDate: '2026-12-29', dataSource: 'cached_snapshot' });
  assert.equal(cached.shouldPush, false);
  assert.match(cached.reason || '', /缓存快照/);

  // Statutory holiday simulation: weekday 2026-12-29 but Fuyao latest tradeDate is 2026-12-28
  const holiday = evaluateTradingDayPushGuard({ now: new Date('2026-12-29T10:00:00Z'), tradeDate: '2026-12-28', dataSource: 'fuyao_live' });
  assert.equal(holiday.shouldPush, false);
  assert.match(holiday.reason || '', /非 A 股交易日/);

  // Force bypasses all checks
  const forced = evaluateTradingDayPushGuard({ now: new Date('2026-12-26T10:00:00Z'), tradeDate: '2026-12-25', dataSource: 'cached_snapshot', force: true });
  assert.equal(forced.shouldPush, true);

  // Valid live trading day passes
  const live = evaluateTradingDayPushGuard({ now: new Date('2026-12-29T10:00:00Z'), tradeDate: '2026-12-29', dataSource: 'fuyao_live' });
  assert.equal(live.shouldPush, true);
  assert.equal(live.bjDateStr, '2026-12-29');
});

