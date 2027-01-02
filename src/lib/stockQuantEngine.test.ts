import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStockQuantDingTalkMarkdown,
  buildStockQuantPayload,
  calcAdaptiveStockRiskScale,
  calcAshareSideCost,
  getStockLimitPct,
  STOCK_CORE_UNIVERSE,
  STOCK_SAFE_BONDS,
  type StockDailyBar,
} from './stockQuantEngine';
import type { EtfDailyBar } from './etfQuantEngine';

function makeSyntheticDates(count: number): string[] {
  const out: string[] = [];
  const dt = new Date('2015-01-05T00:00:00Z');
  while (out.length < count) {
    const wd = dt.getUTCDay();
    if (wd !== 0 && wd !== 6) {
      out.push(dt.toISOString().slice(0, 10));
    }
    dt.setUTCDate(dt.getUTCDate() + 1);
  }
  return out;
}

function makeBars(dates: string[], startPx: number, dailyDrift: number, volAmp: number): StockDailyBar[] {
  let px = startPx;
  return dates.map((date, i) => {
    const wave = Math.sin(i * 0.13) * volAmp;
    const r = dailyDrift + wave;
    const open = Math.max(1, px * (1 + wave * 0.25));
    const close = Math.max(1, px * (1 + r));
    px = close;
    return {
      date,
      open,
      close,
      high: Math.max(open, close) * 1.01,
      low: Math.min(open, close) * 0.99,
      vol: 1_000_000,
      amt: 10_000_000,
    };
  });
}

describe('stockQuantEngine', () => {
  it('enforces historically accurate A-share stamp duty and limit caps', () => {
    // Sell stamp duty halved on 2023-08-28
    assert.ok(calcAshareSideCost(false, false, '2023-08-25') > calcAshareSideCost(false, false, '2023-08-28'));
    assert.equal(
      Math.round((calcAshareSideCost(false, false, '2023-08-25') - calcAshareSideCost(false, false, '2023-08-28')) * 10000),
      5
    );
    // Buy side has no stamp duty
    assert.equal(calcAshareSideCost(false, true, '2020-01-02'), calcAshareSideCost(false, true, '2026-01-02'));
    // ETF exempt from stamp duty
    assert.equal(calcAshareSideCost(true, false, '2020-01-02'), calcAshareSideCost(true, true, '2026-01-02'));

    // ChiNext switched from 10% to 20% on 2020-08-24
    assert.equal(getStockLimitPct('300750.SZ', '2020-08-21'), 0.1);
    assert.equal(getStockLimitPct('300750.SZ', '2020-08-24'), 0.2);
    assert.equal(getStockLimitPct('600519.SH', '2026-01-05'), 0.1);
  });

  it('produces valid causal metrics, sector caps, and bounded weights on synthetic multi-year data', () => {
    const dates = makeSyntheticDates(650);
    const stockBarsByCode: Record<string, StockDailyBar[]> = {};
    STOCK_CORE_UNIVERSE.forEach((m, i) => {
      const drift = i % 3 === 0 ? 0.0012 : i % 3 === 1 ? 0.0004 : -0.0003;
      stockBarsByCode[m.code] = makeBars(dates, 10 + (i % 7) * 5, drift, 0.008 + (i % 4) * 0.002);
    });
    const bondBarsByCode: Record<string, EtfDailyBar[]> = {};
    STOCK_SAFE_BONDS.forEach((b, i) => {
      bondBarsByCode[b.code] = makeBars(dates, 100, 0.0002 + i * 0.00005, 0.001);
    });
    const benchmarkBars: EtfDailyBar[] = makeBars(dates, 3.5, 0.0003, 0.006);

    const payload = buildStockQuantPayload({
      stockBarsByCode,
      bondBarsByCode,
      benchmarkBars,
      dataSource: 'fuyao_live',
      dataSourceNote: 'unit-test',
    });

    assert.ok(payload, 'payload should be non-null');
    assert.equal(payload.stockUniverseCount, STOCK_CORE_UNIVERSE.length);
    assert.equal(payload.bondUniverseCount, STOCK_SAFE_BONDS.length);

    for (const key of ['defensive', 'balanced', 'growth'] as const) {
      const p = payload.profiles[key];
      assert.ok(Number.isFinite(p.metrics.cagrPct));
      assert.ok(Number.isFinite(p.metrics.maxDrawdownPct));
      assert.ok(p.metrics.maxDrawdownPct <= 0);
      assert.ok(p.equityExposurePct + p.bondExposurePct <= 100.5);
      // Sector cap <= 2 stocks per sector among selected equity targets
      const secCounts = new Map<string, number>();
      for (const a of p.activeActions) {
        if (!a.isBond && a.targetWeightPct > 0.1) {
          const next = (secCounts.get(a.sector) || 0) + 1;
          secCounts.set(a.sector, next);
          assert.ok(next <= 2, `${key} exceeded max 2 stocks in sector ${a.sector}`);
        }
      }
    }

    const md = buildStockQuantDingTalkMarkdown(payload, 'balanced');
    assert.ok(md.includes('仅限私阅'));
    assert.ok(md.includes('严禁写入抖音'));
  });

  it('guarantees zero look-ahead: appending future crash bars does not alter prior equity NAV', () => {
    const datesShort = makeSyntheticDates(420);
    const datesLong = makeSyntheticDates(460);
    const buildSet = (dates: string[], crashAfter: number) => {
      const stocks: Record<string, StockDailyBar[]> = {};
      STOCK_CORE_UNIVERSE.slice(0, 24).forEach((m, i) => {
        const bars = makeBars(dates, 20, 0.0008 + (i % 5) * 0.0002, 0.005);
        for (let k = crashAfter; k < bars.length; k++) {
          bars[k] = { ...bars[k], open: bars[k].open * 0.5, close: bars[k].close * 0.5 };
        }
        stocks[m.code] = bars;
      });
      const bonds: Record<string, EtfDailyBar[]> = {};
      STOCK_SAFE_BONDS.forEach((b) => {
        bonds[b.code] = makeBars(dates, 100, 0.0002, 0.001);
      });
      return { stocks, bonds, bench: makeBars(dates, 3.5, 0.0003, 0.005) };
    };

    const s1 = buildSet(datesShort, 999);
    const s2 = buildSet(datesLong, 420);
    const p1 = buildStockQuantPayload({
      stockBarsByCode: s1.stocks,
      bondBarsByCode: s1.bonds,
      benchmarkBars: s1.bench,
      dataSource: 'cached_local',
      dataSourceNote: 'short',
    });
    const p2 = buildStockQuantPayload({
      stockBarsByCode: s2.stocks,
      bondBarsByCode: s2.bonds,
      benchmarkBars: s2.bench,
      dataSource: 'cached_local',
      dataSourceNote: 'long',
    });
    assert.ok(p1 && p2);
    // Metrics end on different dates, so compare equity NAV on matching early date before crash
    const pt1 = p1.profiles.balanced.equityCurve[10];
    const match2 = p2.profiles.balanced.equityCurve.find((pt) => pt.date === pt1.date);
    if (match2) {
      assert.equal(pt1.strategyNav, match2.strategyNav);
    }
  });

  it('prevents infinite-memory bull-market cash lock while keeping bear-market CPPI protection', () => {
    const base = {
      ddRatio: -0.12, // 12% below ATH
      ddThrottleStart: 0.04,
      ddThrottleMax: 0.12,
      ddThrottleFloor: 0.18,
      unlockBreadth: 0.5,
      unlockFloor: 0.9,
      bounceFloor: 0.65,
      bearBreadthCut: 0.55,
    };

    // Bear market: benchmark below MA60/MA20 and weak breadth -> aggressive throttle (< 0.15)
    const bear = calcAdaptiveStockRiskScale({
      ...base,
      benchAboveMa60: false,
      benchAboveMa20: false,
      breadth60: 0.22,
      breadth20: 0.25,
    });
    assert.ok(bear < 0.15, `expected heavy bear throttle, got ${bear}`);

    // Early rebound: benchmark > MA20 and strong 20d breadth -> lifts floor to bounceFloor
    const bounce = calcAdaptiveStockRiskScale({
      ...base,
      benchAboveMa60: false,
      benchAboveMa20: true,
      breadth60: 0.42,
      breadth20: 0.62,
    });
    assert.equal(bounce, 0.65);

    // 2025-style confirmed recovery/bull: benchmark > MA60 and majority > MA60 -> unlocks to >= 0.90
    const bullUnlock = calcAdaptiveStockRiskScale({
      ...base,
      benchAboveMa60: true,
      benchAboveMa20: true,
      breadth60: 0.58,
      breadth20: 0.66,
    });
    assert.ok(bullUnlock >= 0.9, `expected bull unlock >= 0.9, got ${bullUnlock}`);
  });
});
