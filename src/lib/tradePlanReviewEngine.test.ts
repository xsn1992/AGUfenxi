import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMarketOverview } from '../../server/fuyaoClient';
import { buildSeedMarketInput } from '../../server/seedSnapshot';
import { buildTradeExecutionPlan } from './tradePlanEngine';
import {
  buildTradePlanSnapshotEntry,
  evaluatePendingPlanEntries,
  summarizeTradePlanHistory,
} from './tradePlanReviewEngine';

test('tradePlanReviewEngine snapshots, evaluates next-day return honestly with cost deduction, and summarizes NAV', () => {
  const day1 = buildMarketOverview(buildSeedMarketInput());
  day1.tradeDate = '2026-12-30';
  if (day1.decisionInsights) {
    day1.decisionInsights.tradePlan = buildTradeExecutionPlan(day1);
  }

  const snap = buildTradePlanSnapshotEntry(day1);
  assert.ok(snap);
  assert.equal(snap.status, 'pending');
  assert.equal(snap.evaluation, null);

  // Build day2 payload where picked sectors gain +2.5% and SH gains +0.5%
  const day2 = buildMarketOverview(buildSeedMarketInput());
  day2.tradeDate = '2026-12-31';
  const pickedSet = new Set(snap.picks.map((p) => p.sectorName.replace(/(行业|板块)$/, '')));
  const avoidSet = new Set(snap.avoidSectors.map((a) => a.replace(/(行业|板块)$/, '')));
  day2.indices = day2.indices.map((idx) =>
    idx.thscode === '000001.SH'
      ? { ...idx, lastPrice: Number((snap.shClose * 1.005).toFixed(2)) }
      : idx
  );
  day2.sectors = day2.sectors.map((s) => {
    const key = s.name.replace(/(行业|板块)$/, '');
    if (pickedSet.has(key)) return { ...s, pctChange: 2.5 };
    if (avoidSet.has(key)) return { ...s, pctChange: -1.4 };
    return s;
  });

  const evaluated = evaluatePendingPlanEntries([snap], day2, 0.24);
  assert.equal(evaluated.length, 1);
  assert.equal(evaluated[0].status, 'evaluated');
  const ev = evaluated[0].evaluation!;
  assert.equal(ev.evalTradeDate, '2026-12-31');
  assert.equal(ev.weightedPickReturnPct, 2.5);
  assert.ok(ev.costDeductedPct > 0, 'cost must be deducted');
  assert.equal(ev.shReturnPct, 0.5);
  assert.equal(ev.verdict, '精准命中');
  if (ev.avgAvoidReturnPct !== null) {
    assert.ok(ev.avoidAlphaPct !== null && ev.avoidAlphaPct > 0);
  }

  const summary = summarizeTradePlanHistory(evaluated);
  assert.equal(summary.totalRecorded, 1);
  assert.equal(summary.evaluatedCount, 1);
  assert.equal(summary.pendingCount, 0);
  assert.equal(summary.sectorWinRatePct, 100);
  assert.equal(summary.maxDrawdownPct, 0);
  assert.ok(summary.cumulativePlanPct > 0);
});

test('summarizeTradePlanHistory stays honest when no evaluated days exist', () => {
  const empty = summarizeTradePlanHistory([]);
  assert.equal(empty.totalRecorded, 0);
  assert.equal(empty.evaluatedCount, 0);
  assert.equal(empty.sectorWinRatePct, null);
  assert.equal(empty.beatShRatePct, null);
  assert.equal(empty.avoidEffectiveRatePct, null);
  assert.equal(empty.cumulativePlanPct, 0);
});
