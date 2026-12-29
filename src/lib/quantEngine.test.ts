import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTomorrowForecast,
  classifySentiment,
  computeIntradayPosition,
  getBeijingParts,
  getNextBeijingSchedule,
  scoreIndexSentiment,
  scoreMarketSentiment,
  scoreSectors,
  validateDingTalkWebhook,
} from './quantEngine';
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
