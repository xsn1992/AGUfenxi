import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeHistoricalAnalogMatch,
  computeLeaderDivergenceRadar,
  computeMoneyFlowSlopes,
} from './deepDecisionEngine';
import type { HistoricalBar, SectorScore } from '../types/market';

function makeSector(code: string, name: string, pctChange: number, turnoverYi: number, score: number): SectorScore {
  return {
    thscode: code,
    name,
    lastPrice: 1000,
    pctChange,
    turnoverYi,
    score,
    category: 'strong_main',
    categoryLabel: '强势主线',
    factors: { momentum: 18, support: 15, liquidity: 14, catalyst: 14, capital: 10 },
    limitUpMatches: 1,
    lhbNetWan: 5000,
    reasoning: '',
    focusStocks: [],
  };
}

function makeBars(items: Array<{ close: number; high?: number; low?: number; turnoverYi?: number }>): HistoricalBar[] {
  const base = Date.parse('2025-01-01');
  return items.map((it, idx) => {
    const hi = it.high ?? it.close * 1.015;
    const lo = it.low ?? it.close * 0.985;
    return {
      date: new Date(base + idx * 86400000).toISOString().slice(0, 10),
      dateMs: base + idx * 86400000,
      open: it.close * 0.995,
      high: hi,
      low: lo,
      close: it.close,
      volume: 1_000_000,
      turnoverYi: it.turnoverYi ?? 200,
    };
  });
}

test('computeMoneyFlowSlopes separates accelerating accumulation from one-day pulse and steady outflow', () => {
  const accelBars = makeBars(
    Array.from({ length: 10 }, (_, i) => ({
      close: 100 + i * 2.2,
      low: 98 + i * 2.2,
      high: 100.3 + i * 2.2, // closes right at high -> strong inflow
      turnoverYi: 200 + i * 25,
    }))
  );
  const pulseBars = makeBars([
    ...Array.from({ length: 9 }, (_, i) => ({
      close: 120 - i * 1.1,
      low: 119.5 - i * 1.1,
      high: 122 - i * 1.1, // prior days closed near low
      turnoverYi: 150,
    })),
    { close: 116, low: 110, high: 116.1, turnoverYi: 320 }, // single spike day
  ]);
  const outBars = makeBars(
    Array.from({ length: 10 }, (_, i) => ({
      close: 130 - i * 2.1,
      low: 129.8 - i * 2.1,
      high: 133 - i * 2.1, // closes at low -> outflow
      turnoverYi: 220,
    }))
  );

  const map = new Map<string, HistoricalBar[]>([
    ['881101.TI', accelBars],
    ['881102.TI', pulseBars],
    ['881103.TI', outBars],
  ]);

  const res = computeMoneyFlowSlopes({
    sectors: [
      makeSector('881101.TI', '半导体', 2.4, 425, 80),
      makeSector('881102.TI', '航运', 3.5, 320, 68),
      makeSector('881103.TI', '教育', -2.1, 220, 32),
    ],
    sectorHistoryMap: map,
  });

  assert.equal(res.historyCount, 3);
  const semi = res.items.find((x) => x.thscode === '881101.TI')!;
  const ship = res.items.find((x) => x.thscode === '881102.TI')!;
  const edu = res.items.find((x) => x.thscode === '881103.TI')!;

  assert.equal(semi.signal, 'accelerating');
  assert.ok(semi.flowSlopePct > 6);
  assert.ok(semi.consecutiveInflowDays >= 5);
  assert.equal(ship.signal, 'one_day_pulse');
  assert.equal(edu.signal, 'steady_outflow');
  assert.ok(edu.flowSlopePct < -3.5);
});

test('computeLeaderDivergenceRadar identifies resonance, divergence, and catch-up setups', () => {
  const sectors = [
    makeSector('881101.TI', '小金属', 2.2, 300, 76),
    makeSector('881102.TI', '通信设备', 1.9, 500, 74),
    makeSector('881103.TI', '算力', 1.6, 400, 70),
  ];
  const map = new Map<string, string[]>([
    ['000001.SZ', ['881101.TI', '小金属']],
    ['000002.SZ', ['881102.TI', '通信设备']],
    ['000003.SZ', ['881102.TI', '通信设备']],
    ['000004.SZ', ['881103.TI', '算力']],
    ['000005.SZ', ['881103.TI', '算力']],
  ]);

  const res = computeLeaderDivergenceRadar({
    sectors,
    limitUpPool: [
      { thscode: '000001.SZ', name: '甲金属', lastPrice: 10, pctChange: 10, limitUpTime: '09:35', reason: '小金属', continueDays: 1, continueText: '首板', sealMoneyWan: 8000, openTimes: 0 },
      { thscode: '000004.SZ', name: '高标算', lastPrice: 20, pctChange: 10, limitUpTime: '09:32', reason: '算力', continueDays: 3, continueText: '3连板', sealMoneyWan: 9000, openTimes: 0 },
      { thscode: '000005.SZ', name: '首板算', lastPrice: 12, pctChange: 10, limitUpTime: '10:05', reason: '算力', continueDays: 1, continueText: '首板', sealMoneyWan: 5000, openTimes: 1 },
    ],
    limitBreakPool: [
      { thscode: '000002.SZ', name: '炸板通', lastPrice: 15, pctChange: 2.1, drawdownFromLimitPct: 7.9, openTimes: 3, firstSealTime: '09:40', lastSealTime: null, turnoverRatioPct: 18, turnoverYi: 8 },
    ],
    limitDownPool: [
      { thscode: '000003.SZ', name: '跌停通', lastPrice: 9, pctChange: -10, continueDays: 1, continueText: '首跌', openTimes: 0, turnoverYi: 2, turnoverRatioPct: 5, reason: '补跌' },
    ],
    dragonTigerList: [],
    stockIndustryMap: map,
  });

  const metal = res.items.find((i) => i.thscode === '881101.TI')!;
  const telecom = res.items.find((i) => i.thscode === '881102.TI')!;
  const ai = res.items.find((i) => i.thscode === '881103.TI')!;

  assert.equal(metal.status, 'resonance');
  assert.equal(telecom.status, 'leader_divergence');
  assert.equal(ai.status, 'catch_up_opportunity');
  assert.equal(res.resonanceCount, 1);
  assert.equal(res.divergenceCount, 1);
  assert.equal(res.catchUpCount, 1);
});

test('computeHistoricalAnalogMatch returns zero-lookahead KNN analog win rates and handles short history', () => {
  const shortRes = computeHistoricalAnalogMatch({
    indexCode: '000001.SH',
    indexName: '上证指数',
    bars: makeBars(Array.from({ length: 20 }, (_, i) => ({ close: 3000 + i }))),
  });
  assert.equal(shortRes.matchCount, 0);

  // Build 140 bars with repeating gentle wave so historical analogs exist cleanly
  const waveBars = makeBars(
    Array.from({ length: 140 }, (_, i) => {
      const c = 3200 + Math.sin(i / 5) * 90 + i * 1.2;
      return {
        close: c,
        high: c * 1.012,
        low: c * 0.988,
        turnoverYi: 4500 + Math.cos(i / 4) * 600,
      };
    })
  );

  const res = computeHistoricalAnalogMatch({
    indexCode: '000001.SH',
    indexName: '上证指数',
    bars: waveBars,
    topK: 10,
  });

  assert.equal(res.matchCount, 10);
  assert.equal(res.horizons.length, 3);
  assert.equal(res.matches.length, 5);
  assert.ok(res.horizons[0].winRatePct >= 0 && res.horizons[0].winRatePct <= 100);
  assert.ok(res.matches[0].similarityPct >= res.matches[4].similarityPct);
  assert.ok(res.matches.every((m) => m.date < waveBars[waveBars.length - 5].date));
});
