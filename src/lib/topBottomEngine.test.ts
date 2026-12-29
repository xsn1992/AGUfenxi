import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeIndexTopBottom,
  buildTopBottomPayload,
  computeATR,
  computeBollinger,
  computeMACD,
  computeRSI,
  computeSMA,
} from './topBottomEngine';
import type { HistoricalBar, IndexRaw, MarketSentimentOverall } from '../types/market';

function makeBars(closes: number[]): HistoricalBar[] {
  return closes.map((close, idx) => ({
    date: `2026-${String(Math.floor(idx / 28) + 9).padStart(2, '0')}-${String((idx % 28) + 1).padStart(2, '0')}`,
    dateMs: Date.UTC(2026, 8, 1) + idx * 86400 * 1000,
    open: close * 0.996,
    high: close * 1.012,
    low: close * 0.988,
    close,
    volume: 1000000,
    turnoverYi: 5000,
  }));
}

const neutralSentiment: MarketSentimentOverall = {
  score: 52,
  level: 'neutral',
  label: '中性震荡',
  summary: '',
  advice: '',
  maxBoardHeight: 3,
  upDownRatioLabel: '1:1',
  components: [],
};

test('technical indicators compute accurate MA, RSI, Bollinger, MACD, and ATR', () => {
  const uptrend = Array.from({ length: 70 }, (_, i) => 3000 + i * 8);
  const downtrend = Array.from({ length: 70 }, (_, i) => 3600 - i * 8);

  assert.equal(computeSMA([1, 2, 3, 4, 5], 5), 3);
  assert.ok(computeRSI(uptrend, 14) > 80);
  assert.ok(computeRSI(downtrend, 14) < 20);

  const bbUp = computeBollinger(uptrend, 20, 2);
  assert.ok(bbUp.upper > bbUp.mid && bbUp.mid > bbUp.lower);
  assert.ok(bbUp.percentB > 0.7);

  const macdUp = computeMACD(uptrend);
  assert.ok(macdUp.dif > 0);
  assert.ok(computeATR(makeBars(uptrend), 14) > 0);
});

test('analyzeIndexTopBottom ranks deep selloff closer to bottom and higher position than rally peak', () => {
  const bottomCloses = Array.from({ length: 70 }, (_, i) => 3700 - i * 7 + (i % 3 === 0 ? 12 : -4));
  const topCloses = Array.from({ length: 70 }, (_, i) => 3100 + i * 7 + (i % 3 === 0 ? -12 : 4));

  const bottomIdx: IndexRaw = {
    thscode: '000001.SH',
    name: '上证指数',
    shortName: '上证',
    lastPrice: bottomCloses[bottomCloses.length - 1],
    priceChange: -10,
    pctChange: -0.35,
    openPrice: bottomCloses[bottomCloses.length - 1] + 8,
    highPrice: bottomCloses[bottomCloses.length - 1] + 15,
    lowPrice: bottomCloses[bottomCloses.length - 1] - 10,
    prevPrice: bottomCloses[bottomCloses.length - 1] + 10,
    turnoverYi: 4200,
    history: makeBars(bottomCloses),
  };

  const topIdx: IndexRaw = {
    ...bottomIdx,
    lastPrice: topCloses[topCloses.length - 1],
    pctChange: 1.5,
    openPrice: topCloses[topCloses.length - 1] - 25,
    highPrice: topCloses[topCloses.length - 1] + 8,
    lowPrice: topCloses[topCloses.length - 1] - 30,
    prevPrice: topCloses[topCloses.length - 1] - 50,
    history: makeBars(topCloses),
  };

  const bottomAnalysis = analyzeIndexTopBottom(bottomIdx, 24);
  const topAnalysis = analyzeIndexTopBottom(topIdx, 82);

  assert.ok(bottomAnalysis.riskPositionScore < 35);
  assert.ok(topAnalysis.riskPositionScore > 75);
  assert.ok(bottomAnalysis.suggestedPositionPct > topAnalysis.suggestedPositionPct);

  // Verify zones are strictly descending from top_alert -> deep_bottom with exactly 1 current zone
  assert.equal(bottomAnalysis.zones.length, 5);
  assert.equal(bottomAnalysis.zones.filter((z) => z.isCurrent).length, 1);
  assert.ok(bottomAnalysis.zones[0].minPrice > bottomAnalysis.zones[1].minPrice);
  assert.ok(bottomAnalysis.zones[1].minPrice > bottomAnalysis.zones[2].minPrice);
  assert.ok(bottomAnalysis.zones[2].minPrice > bottomAnalysis.zones[3].minPrice);

  const payload = buildTopBottomPayload('2026-12-29', [bottomIdx, topIdx], neutralSentiment);
  assert.equal(payload.indices.length, 2);
  assert.ok(payload.recommendedTotalPositionPct >= 10 && payload.recommendedTotalPositionPct <= 90);
});
