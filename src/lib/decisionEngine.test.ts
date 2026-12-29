import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type {
  DailyHistorySnapshot,
  HistoricalBar,
  IndexRaw,
  LimitLadderDay,
  MarketLimitStats,
  SectorScore,
} from '../types/market';
import { buildTopBottomPayload } from './topBottomEngine';
import {
  computeCrossIndexConsensus,
  computeMoneyEffect,
  computeSectorContinuityAndReview,
  computeSignalBacktest,
  computeStyleSpreads,
} from './decisionEngine';

function makeBars(count: number, startClose: number, driftFn: (i: number) => number, volFn?: (i: number) => number): HistoricalBar[] {
  const bars: HistoricalBar[] = [];
  let close = startClose;
  const startMs = Date.UTC(2026, 5, 1);
  for (let i = 0; i < count; i++) {
    const pct = driftFn(i);
    close = Math.max(100, close * (1 + pct));
    const ms = startMs + i * 86400 * 1000;
    const d = new Date(ms);
    const date = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    const vol = volFn ? volFn(i) : 3000 + (i % 7) * 180;
    bars.push({
      date,
      dateMs: ms,
      open: Number((close * 0.996).toFixed(2)),
      high: Number((close * 1.008).toFixed(2)),
      low: Number((close * 0.992).toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: vol * 1e6,
      turnoverYi: Number(vol.toFixed(1)),
    });
  }
  return bars;
}

function makeIndex(thscode: string, name: string, shortName: string, bars: HistoricalBar[]): IndexRaw {
  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 2] ?? last;
  return {
    thscode,
    name,
    shortName,
    lastPrice: last.close,
    priceChange: Number((last.close - prev.close).toFixed(2)),
    pctChange: Number((((last.close - prev.close) / prev.close) * 100).toFixed(2)),
    openPrice: last.open,
    highPrice: last.high,
    lowPrice: last.low,
    prevPrice: prev.close,
    turnoverYi: last.turnoverYi,
    history: bars,
  };
}

function makeSector(name: string, score: number, pctChange: number): SectorScore {
  return {
    thscode: '881101.TI',
    name,
    lastPrice: 1000,
    pctChange,
    turnoverYi: 200,
    score,
    category: score >= 70 ? 'strong_main' : 'active_rotation',
    categoryLabel: score >= 70 ? '强势主线' : '震荡活跃',
    factors: { momentum: 18, support: 15, liquidity: 14, catalyst: 14, capital: 10 },
    limitUpMatches: 3,
    lhbNetWan: 5000,
    reasoning: 'test',
    focusStocks: [],
  };
}

describe('decisionEngine', () => {
  it('computes walk-forward signal backtest without lookahead errors', () => {
    const sh = makeIndex(
      '000001.SH',
      '上证指数',
      '上证',
      makeBars(
        120,
        3200,
        (i) => Math.sin(i / 6) * 0.012 + (i > 105 ? -0.008 : 0.001),
        (i) => (i % 15 === 0 ? 1800 : i % 11 === 0 ? 5200 : 3200)
      )
    );
    const sz = makeIndex(
      '399001.SZ',
      '深证成指',
      '深成',
      makeBars(120, 10000, (i) => Math.sin(i / 5.5) * 0.014)
    );
    const topBottom = buildTopBottomPayload('2026-12-29', [sh, sz], {
      score: 48,
      level: 'neutral',
      label: '中性震荡',
      summary: '',
      advice: '',
      maxBoardHeight: 4,
      upDownRatioLabel: '3:1',
      components: [],
    });

    const bt = computeSignalBacktest([sh, sz], topBottom);
    assert.ok(bt.evaluatedPoints > 40, 'should evaluate sufficient historical bars');
    assert.equal(bt.stats.length, 8);
    for (const s of bt.stats) {
      assert.equal(s.horizons.length, 3);
      assert.ok(['样本充足', '参考有限', '样本较少'].includes(s.reliabilityLabel));
      assert.ok(s.winRate5dPct >= 0 && s.winRate5dPct <= 100);
      assert.ok(s.maxDrawdown5dPct <= 0);
    }
  });

  it('computes cross-index consensus counts accurately', () => {
    const sh = makeIndex('000001.SH', '上证指数', '上证', makeBars(120, 3200, () => 0.002));
    const cyb = makeIndex('399006.SZ', '创业板指', '创业板', makeBars(120, 2200, () => -0.002));
    const hs300 = makeIndex('000300.SH', '沪深300', '沪深300', makeBars(120, 3900, () => 0.0005));
    const topBottom = buildTopBottomPayload('2026-12-29', [sh, cyb, hs300], {
      score: 50,
      level: 'neutral',
      label: '中性震荡',
      summary: '',
      advice: '',
      maxBoardHeight: 3,
      upDownRatioLabel: '2:1',
      components: [],
    });

    const consensus = computeCrossIndexConsensus(topBottom);
    assert.equal(consensus.totalIndices, 3);
    assert.equal(
      consensus.lowZoneCount + consensus.midZoneCount + consensus.highZoneCount,
      consensus.totalIndices
    );
    assert.ok(consensus.summary.includes('3大指数'));
  });

  it('computes style spreads with 20D series and winner detection', () => {
    const sh = makeIndex('000001.SH', '上证指数', '上证', makeBars(60, 3200, () => 0.001));
    const hs300 = makeIndex('000300.SH', '沪深300', '沪深300', makeBars(60, 3800, () => 0.003));
    const csi1000 = makeIndex('000852.SH', '中证1000', '中证1000', makeBars(60, 5800, () => -0.001));
    const cyb = makeIndex('399006.SZ', '创业板指', '创业板', makeBars(60, 2100, () => -0.002));
    const star = makeIndex('000688.SH', '科创50', '科创50', makeBars(60, 950, () => 0.004));

    const spreads = computeStyleSpreads([sh, hs300, csi1000, cyb, star]);
    assert.equal(spreads.length, 3);
    const largeSmall = spreads.find((p) => p.id === 'large_vs_small')!;
    assert.ok(largeSmall.spread5dPct > 0);
    assert.ok(largeSmall.spread20dPct > 0);
    assert.equal(largeSmall.winner5d, '沪深300占优');
    assert.equal(largeSmall.series20d.length, 21);
  });

  it('normalizes promotion rates and sorts ladder dates before continuation calculation', () => {
    const limitStats: MarketLimitStats = {
      tradeDate: '2026-12-29',
      sealRate: 0.72,
      limitUpCount: 60,
      limitDownCount: 6,
      limitBreakCount: 18,
      touchedLimitUpCount: 78,
      exactBoards: [],
      pageBoards: [
        { boardLevel: '首板', stockCount: 45, promotionRate: 0.25 }, // 0..1 fraction
        { boardLevel: '2板', stockCount: 10, promotionRate: 40 }, // already percent
      ],
    };
    // Intentionally pass descending order to ensure engine sorts ascending
    const ladder: LimitLadderDay[] = [
      { date: '2026-12-29', twoBoard: 10, threeBoard: 4, fourBoard: 2, fiveBoard: 1, sixBoard: 0, sevenOver: 0, highBoardNames: [] },
      { date: '2026-12-28', twoBoard: 8, threeBoard: 4, fourBoard: 2, fiveBoard: 0, sixBoard: 0, sevenOver: 0, highBoardNames: [] },
    ];
    const me = computeMoneyEffect(
      limitStats,
      ladder,
      [{ drawdownFromLimitPct: 6.2 }, { drawdownFromLimitPct: 2.1 }],
      { count: 18, avgDrawdownPct: 4.15, bigLossCount: 2, brokenRatePct: 23.1 }
    );
    assert.equal(me.boardPromotions[0].boardLevel, '首板');
    assert.equal(me.boardPromotions[0].promotionRatePct, 25);
    assert.equal(me.boardPromotions[1].boardLevel, '2板');
    assert.equal(me.boardPromotions[1].promotionRatePct, 40);
    assert.equal(me.avgPromotionRatePct, 27.7);
    assert.equal(me.deepBreakCount, 1);
    assert.equal(me.deepBreakPct, 50);
    const step23 = me.ladderContinuations.find((l) => l.step === '2进3')!;
    assert.equal(step23.ratePct, 50);
    const step34 = me.ladderContinuations.find((l) => l.step === '3进4')!;
    assert.equal(step34.ratePct, 50);
    assert.equal(me.downUpRatio, 0.1);
  });

  it('handles day-1 empty state and multi-day sector continuity + yesterday review scoring', () => {
    const todaySectors = [
      makeSector('半导体', 82, 3.2),
      makeSector('人工智能', 78, 2.5),
      makeSector('券商', 71, 1.4),
    ];

    // Day 1: no prior snapshots
    const day1 = computeSectorContinuityAndReview('2026-12-29', 3410, todaySectors, []);
    assert.equal(day1.yesterdayReview, null);
    assert.equal(day1.historyDaysSaved, 1);
    assert.equal(day1.sectorContinuity[0].tag, '首次入榜');
    assert.equal(day1.droppedSectors.length, 0);

    // Multi-day: 2 prior snapshots
    const history: DailyHistorySnapshot[] = [
      {
        tradeDate: '2026-12-25',
        savedAt: '2026-12-25T10:00:00Z',
        shClose: 3350,
        shSupport: 3320,
        shResistance: 3380,
        overallBias: '偏多试错',
        sentimentScore: 60,
        sentimentLabel: '偏暖',
        topSectors: [{ name: '半导体', score: 80, pctChange: 2.1 }],
      },
      {
        tradeDate: '2026-12-28',
        savedAt: '2026-12-28T10:00:00Z',
        shClose: 3390,
        shSupport: 3360,
        shResistance: 3420,
        overallBias: '偏多试错',
        sentimentScore: 65,
        sentimentLabel: '偏暖',
        topSectors: [
          { name: '煤炭', score: 79, pctChange: 1.9 },
          { name: '半导体', score: 77, pctChange: 1.5 },
          { name: '人工智能', score: 75, pctChange: 1.2 },
        ],
      },
    ];

    const multi = computeSectorContinuityAndReview('2026-12-29', 3410, todaySectors, history);
    assert.equal(multi.historyDaysSaved, 3);
    assert.equal(multi.sectorContinuity[0].name, '半导体');
    assert.equal(multi.sectorContinuity[0].consecutiveDays, 3);
    assert.equal(multi.sectorContinuity[0].tag, '持续主线');
    assert.equal(multi.sectorContinuity[0].rankDelta, 1); // moved from #2 to #1
    assert.equal(multi.sectorContinuity[2].tag, '新晋升温');
    assert.deepEqual(multi.droppedSectors, ['煤炭']);
    assert.ok(multi.yesterdayReview);
    assert.equal(multi.yesterdayReview.directionStatus, '方向命中');
    assert.equal(multi.yesterdayReview.rangeStatus, '区间内震荡');
    assert.ok(multi.yesterdayReview.reviewScore >= 88);
  });
});
