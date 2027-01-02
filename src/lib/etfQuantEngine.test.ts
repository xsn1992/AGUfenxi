import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEtfQuantDingTalkMarkdown,
  buildEtfQuantPayload,
  calcCppiRiskScale,
  ETF_CORE_UNIVERSE,
  type EtfDailyBar,
} from './etfQuantEngine';
import { mergeFuyaoBarsWithBase } from '../../server/etfDataClient';
import type { EtfAssetSignal, EtfStrategyResult } from '../types/market';

function makeSyntheticBars(
  days: number,
  dailyDrift: number,
  oscAmp = 0.004,
  phase = 0,
  startIso = '2024-01-02',
  openGapMult = 1.0
): EtfDailyBar[] {
  const bars: EtfDailyBar[] = [];
  let price = 1.0;
  const d = new Date(`${startIso}T00:00:00Z`);
  while (bars.length < days) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      const i = bars.length;
      const ret = dailyDrift + oscAmp * Math.sin(i / 7 + phase);
      const prevPrice = price;
      price = Math.max(0.2, price * (1 + ret));
      const openPx = Number((prevPrice * openGapMult * (1 + ret * 0.25)).toFixed(4));
      bars.push({
        date: d.toISOString().slice(0, 10),
        open: Math.max(0.15, openPx),
        close: Number(price.toFixed(4)),
        high: Number((Math.max(openPx, price) * 1.005).toFixed(4)),
        low: Number((Math.min(openPx, price) * 0.995).toFixed(4)),
        vol: 1_000_000,
        amt: 100_000_000,
      });
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return bars;
}

test('buildEtfQuantPayload rotates safely into treasury bond/gold during equity downtrend with T+1 open fill', () => {
  const barsByCode: Record<string, EtfDailyBar[]> = {};
  ETF_CORE_UNIVERSE.forEach((u, idx) => {
    if (u.bucket === 'bond') {
      barsByCode[u.code] = makeSyntheticBars(360, u.code === '511090.SH' ? 0.00035 : 0.0002, 0.0006, idx);
    } else if (u.code === '518880.SH') {
      barsByCode[u.code] = makeSyntheticBars(360, 0.0005, 0.002, idx);
    } else {
      barsByCode[u.code] = makeSyntheticBars(360, -0.0012, 0.0012, idx);
    }
  });

  const payload = buildEtfQuantPayload({
    barsByCode,
    dataSource: 'fuyao_live',
    dataSourceNote: 'synthetic test',
    qdiiPremiums: [
      {
        code: '513100.SH',
        name: '纳指ETF',
        close: 2.18,
        nav: 1.84,
        navDate: '2026-12-30',
        premiumPct: 18.48,
        subscribeStatus: '暂停申购',
        redeemStatus: '开放赎回',
        riskLevel: 'high_risk',
        isBlockedHighPremium: true,
        alternativeHint: '建议改用低溢价场外联接或等待溢价回落至 <3%',
        source: 'fuyao_live',
      },
    ],
  });
  if (!payload) throw new Error('payload should be generated');
  assert.equal(payload.universeCount, ETF_CORE_UNIVERSE.length);
  assert.equal(payload.riskUniverseCount, 16);
  assert.equal(payload.bondUniverseCount, 3);
  assert.ok(payload.frontierAuditNote.length > 20, 'should disclose honest empirical frontier note');
  assert.equal(payload.qdiiPremiums.length, 1);

  const nasdaqRow = payload.profiles.balanced.universeTable.find((u) => u.code === '513100.SH');
  assert.ok(nasdaqRow);
  assert.equal(nasdaqRow.poolTag, 'macro');
  assert.equal(nasdaqRow.qdiiPremiumPct, 18.48);
  assert.equal(nasdaqRow.qdiiRiskLevel, 'high_risk');
  assert.match(nasdaqRow.entryPriceHint, /溢价 \+18\.48%/);

  const profileKeys: Array<'allweather' | 'balanced' | 'growth'> = ['allweather', 'balanced', 'growth'];
  for (const key of profileKeys) {
    const p: EtfStrategyResult = payload.profiles[key];
    const m = p.metrics;
    assert.ok(Number.isFinite(m.cagrPct));
    assert.ok(Number.isFinite(m.closeFillCagrPct));
    assert.ok(Number.isFinite(m.highCostCagrPct));
    assert.ok(Number.isFinite(m.maxDrawdownPct));
    assert.ok(Number.isFinite(m.sharpeRatio));
    assert.equal(m.execModeLabel, 'T+1 开盘价成交');
    assert.ok(m.highCostCagrPct <= m.cagrPct + 0.05, 'higher cost should not improve CAGR');
    assert.ok(p.driftMonitor && Number.isFinite(p.driftMonitor.rolling60dSharpe));
    assert.ok(['healthy', 'watch', 'drift_alert'].includes(p.driftMonitor.status));
    assert.ok(p.equityCurve.length > 10);
    assert.ok(
      m.cagrPct > m.benchmarkCagrPct,
      `${key} should outperform falling benchmark`
    );
    const sumW = p.activeActions.reduce((s: number, a: EtfAssetSignal) => s + a.targetWeightPct, 0);
    assert.ok(sumW <= 100.5, `weight sum ${sumW} exceeded 100%`);
  }

  // Verify sorting: macro -> satellite -> bond
  const tags = payload.profiles.balanced.universeTable.map((u) => u.poolTag);
  const firstSat = tags.indexOf('satellite');
  const firstBond = tags.indexOf('bond');
  assert.ok(firstSat > 0 && firstBond > firstSat, 'universeTable should group macro, satellite, then bond');

  // Balanced strategy must allocate predominantly to safe-haven bond/gold during equity bear market
  const safeW = payload.profiles.balanced.activeActions
    .filter((a) => a.bucket === 'bond' || a.bucket === 'safe')
    .reduce((s, a) => s + a.targetWeightPct, 0);
  assert.ok(safeW >= 60, `expected safe-haven weight >= 60%, got ${safeW}`);

  const md = buildEtfQuantDingTalkMarkdown(payload, 'balanced', '收评');
  assert.match(md, /私阅ETF量化·勿发抖音/);
  assert.match(md, /T\+1开盘价成交/);
  assert.match(md, /严禁放入抖音合成图/);
});

test('dynamic listing-date gating prevents survivorship bias and monthly focus-year returns compound accurately', () => {
  const fullBars = makeSyntheticBars(420, 0.0002, 0.002, 0, '2025-01-02');
  const barsByCode: Record<string, EtfDailyBar[]> = {};

  ETF_CORE_UNIVERSE.forEach((u, idx) => {
    if (u.code === '588000.SH') {
      // Simulate late-listing ETF: only last 180 bars exist
      barsByCode[u.code] = fullBars.slice(-180).map((b, i) => ({
        ...b,
        close: Number((b.close * (1 + 0.0004 * i)).toFixed(4)),
        open: Number((b.open * (1 + 0.0004 * i)).toFixed(4)),
      }));
    } else if (u.bucket === 'bond') {
      barsByCode[u.code] = makeSyntheticBars(420, 0.00018, 0.0004, idx, '2025-01-02');
    } else {
      barsByCode[u.code] = makeSyntheticBars(420, 0.00015 + (idx % 3) * 0.0002, 0.003, idx, '2025-01-02');
    }
  });

  const payload = buildEtfQuantPayload({
    barsByCode,
    dataSource: 'eastmoney_live',
    dataSourceNote: 'dynamic listing test',
  });
  assert.ok(payload);

  const kcSignal = payload.profiles.balanced.universeTable.find((u) => u.code === '588000.SH');
  assert.ok(kcSignal, 'late-listed ETF should still appear in current radar table');
  assert.equal(kcSignal.availableFrom, fullBars[fullBars.length - 180].date);

  const m = payload.profiles.balanced.metrics;
  assert.equal(m.focusYear, '2026');
  assert.ok(m.monthlyFocusYear.length >= 6, 'should generate monthly 2026 attribution rows');

  // Verify monthly returns compound to focusYearPct (within rounding tolerance)
  const compounded =
    (m.monthlyFocusYear.reduce((acc, row) => acc * (1 + row.strategyPct / 100), 1) - 1) * 100;
  assert.ok(
    Math.abs(compounded - m.focusYearPct) < 0.25,
    `compounded monthly ${compounded.toFixed(2)}% vs focusYearPct ${m.focusYearPct}%`
  );
});

test('strict T+1 open execution differs from close-fill when overnight gaps exist', () => {
  const barsByCode: Record<string, EtfDailyBar[]> = {};
  ETF_CORE_UNIVERSE.forEach((u, idx) => {
    if (u.bucket === 'bond') {
      barsByCode[u.code] = makeSyntheticBars(300, 0.00015, 0.0003, idx, '2025-01-02');
    } else {
      // Strong oscillating leaders with non-zero overnight open gap
      barsByCode[u.code] = makeSyntheticBars(
        300,
        0.0004,
        0.008,
        idx * 1.4,
        '2025-01-02',
        idx % 2 === 0 ? 1.004 : 0.996
      );
    }
  });

  const payload = buildEtfQuantPayload({
    barsByCode,
    dataSource: 'eastmoney_live',
    dataSourceNote: 'gap test',
  });
  assert.ok(payload);
  const m = payload.profiles.growth.metrics;
  assert.notEqual(
    m.cagrPct,
    m.closeFillCagrPct,
    'open-fill CAGR should differ from close-fill CAGR when overnight gaps occur'
  );
});

test('calcCppiRiskScale throttles smoothly between startDd and maxDd down to floor', () => {
  assert.equal(calcCppiRiskScale(0, 0.06, 0.14, 0.25), 1);
  assert.equal(calcCppiRiskScale(-0.05, 0.06, 0.14, 0.25), 1);
  assert.ok(Math.abs(calcCppiRiskScale(-0.1, 0.06, 0.14, 0.25) - 0.5) < 1e-6);
  assert.equal(calcCppiRiskScale(-0.2, 0.06, 0.14, 0.25), 0.25);
});

test('mergeFuyaoBarsWithBase rescales pre-overlap bars to avoid dividend-basis jumps', () => {
  const base: EtfDailyBar[] = [
    { date: '2021-12-30', open: 1.0, close: 1.0, high: 1.01, low: 0.99, vol: 10, amt: 10 },
    { date: '2021-12-31', open: 1.0, close: 1.02, high: 1.03, low: 0.99, vol: 10, amt: 10 },
    { date: '2022-01-04', open: 1.02, close: 1.04, high: 1.05, low: 1.01, vol: 10, amt: 10 },
    { date: '2022-01-05', open: 1.04, close: 1.06, high: 1.07, low: 1.03, vol: 10, amt: 10 },
  ];
  // Simulate Fuyao forward-adjusted basis being exactly 1.1x base
  const fuyao: EtfDailyBar[] = [
    { date: '2022-01-04', open: 1.122, close: 1.144, high: 1.155, low: 1.111, vol: 11, amt: 11 },
    { date: '2022-01-05', open: 1.144, close: 1.166, high: 1.177, low: 1.133, vol: 11, amt: 11 },
    { date: '2022-01-06', open: 1.166, close: 1.18, high: 1.19, low: 1.16, vol: 12, amt: 12 },
  ];
  const merged = mergeFuyaoBarsWithBase(base, fuyao);
  assert.equal(merged.length, 5);
  assert.ok(Math.abs(merged[1].close - 1.02 * 1.1) < 1e-6, 'older close should be rescaled seamlessly');
  // Day-over-day return across the splice boundary must match true unadjusted 1.04/1.02 - 1
  const spliceRet = merged[2].close / merged[1].close - 1;
  const trueRet = 1.04 / 1.02 - 1;
  assert.ok(Math.abs(spliceRet - trueRet) < 1e-6, `splice jump detected: ${spliceRet} vs ${trueRet}`);
});
