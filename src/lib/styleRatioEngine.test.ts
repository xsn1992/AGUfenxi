import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGrowthDividendRatio } from './styleRatioEngine';
import type { HistoricalBar } from '../types/market';

function makeSeries(startDate: Date, closes: number[]): HistoricalBar[] {
  return closes.map((close, idx) => {
    const dt = new Date(startDate.getTime() + idx * 86400 * 1000);
    const iso = dt.toISOString().slice(0, 10);
    return {
      date: iso,
      dateMs: dt.getTime(),
      open: close,
      high: close * 1.01,
      low: close * 0.99,
      close,
      volume: 1000,
      turnoverYi: 500,
    };
  });
}

test('computeGrowthDividendRatio detects extreme bottom and computes causal forward stats', () => {
  const start = new Date('2024-01-01T00:00:00Z');
  const len = 360;
  // Cyclical ratio wave: ends at a deep trough so stage should be growth_low / extreme_growth_bottom
  const growthCloses: number[] = [];
  const divCloses: number[] = [];
  for (let i = 0; i < len; i++) {
    const wave = Math.sin((i / 60) * Math.PI);
    growthCloses.push(2200 + wave * 420 - (i > 330 ? (i - 330) * 14 : 0));
    divCloses.push(10000 - wave * 500);
  }

  const res = computeGrowthDividendRatio({
    growthCode: '399006.SZ',
    growthName: '创业板指',
    growthBars: makeSeries(start, growthCloses),
    dividendCode: 'H30269.CSI',
    dividendName: '红利低波',
    dividendBars: makeSeries(start, divCloses),
  });

  assert.ok(res, 'should return summary');
  assert.equal(res.lookbackDays, len);
  assert.equal(res.zoneKey, 'low');
  assert.ok(res.stage === 'extreme_growth_bottom' || res.stage === 'growth_low');
  assert.ok(res.percentileAll <= 35);
  assert.ok(res.series.length <= 240);
  assert.equal(res.forwardStats.length, 3);
  const t60 = res.forwardStats.find((s) => s.horizonDays === 60)!;
  assert.ok(t60.sampleCount > 0, 'causal backtest should collect historical low-zone samples');
  assert.ok(res.summary.includes('红利低波'));
});

test('computeGrowthDividendRatio detects extreme top when growth surges over dividend', () => {
  const start = new Date('2024-01-01T00:00:00Z');
  const len = 260;
  const growthCloses = Array.from({ length: len }, (_, i) => 1800 + i * 5);
  const divCloses = Array.from({ length: len }, () => 10000);

  const res = computeGrowthDividendRatio({
    growthCode: '399006.SZ',
    growthName: '创业板指',
    growthBars: makeSeries(start, growthCloses),
    dividendCode: 'H30269.CSI',
    dividendName: '红利低波',
    dividendBars: makeSeries(start, divCloses),
  });

  assert.ok(res);
  assert.equal(res.stage, 'extreme_growth_top');
  assert.equal(res.zoneKey, 'high');
  assert.ok(res.percentileAll >= 99);
  assert.ok(res.zScoreAll > 1.2);
});

test('computeGrowthDividendRatio returns null when overlapping history is too short', () => {
  const start = new Date('2026-12-01T00:00:00Z');
  const res = computeGrowthDividendRatio({
    growthCode: '399006.SZ',
    growthName: '创业板指',
    growthBars: makeSeries(start, [2000, 2010, 2020]),
    dividendCode: 'H30269.CSI',
    dividendName: '红利低波',
    dividendBars: makeSeries(start, [10000, 10010, 10020]),
  });
  assert.equal(res, null);
});
