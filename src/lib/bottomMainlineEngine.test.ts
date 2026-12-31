import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCalendarDays,
  buildWeeklyBullMainlines,
  evaluateBottomChecklist,
  getIsoWeekKey,
} from './bottomMainlineEngine';
import { buildMarketOverview } from '../../server/fuyaoClient';
import { buildSeedMarketInput } from '../../server/seedSnapshot';

test('getIsoWeekKey and addCalendarDays compute stable weekly lock windows', () => {
  assert.equal(getIsoWeekKey('2026-12-30'), '2026-W53');
  assert.equal(getIsoWeekKey('2026-12-31'), '2026-W53');
  assert.equal(addCalendarDays('2026-12-30', 7), '2027-01-06');
});

test('evaluateBottomChecklist produces met/missing breakdown and preserves locked weekly mainlines', () => {
  const ov = buildMarketOverview(buildSeedMarketInput());
  const lockedPlan = buildWeeklyBullMainlines({
    tradeDate: '2026-12-28',
    sectors: ov.sectors,
    maturityPct: 60,
  });
  // Modify name of first item to verify lock reuse works strictly across days within the 7-day window
  lockedPlan.mainlines[0] = { ...lockedPlan.mainlines[0], name: 'LOCKED_TEST_MAINLINE' };

  const res = evaluateBottomChecklist({
    tradeDate: '2026-12-30',
    topBottom: ov.topBottom,
    trendRisk: ov.decisionInsights?.trendRisk,
    emotionCycle: ov.decisionInsights?.emotionCycle,
    limitDownStructure: ov.decisionInsights?.limitDownStructure,
    smartMoney: ov.decisionInsights?.smartMoney,
    sectors: ov.sectors,
    margin: { date: '2026-12-30', balanceYi: 15200, ratioOfFloatCapPct: 1.95, netBuyYi: 12.5 },
    lockedWeeklyMainlines: lockedPlan,
  });

  assert.ok(res.indicators.length >= 6);
  assert.ok(res.historicalCases.length >= 6);
  assert.ok(res.maturityPct >= 0 && res.maturityPct <= 100);
  assert.ok(res.metCount + res.partialCount + res.unmetCount === res.totalEvaluated);
  assert.equal(res.weeklyMainlines.mainlines[0].name, 'LOCKED_TEST_MAINLINE');
  assert.equal(res.weeklyMainlines.isLocked, true);
  assert.ok(res.metSummary.length > 0);
  assert.ok(res.missingSummary.length > 0);
});

test('evaluateBottomChecklist regenerates weekly mainlines once lock window expires', () => {
  const ov = buildMarketOverview(buildSeedMarketInput());
  const expiredPlan = buildWeeklyBullMainlines({
    tradeDate: '2026-12-20',
    sectors: ov.sectors,
    maturityPct: 40,
  });
  expiredPlan.lockExpiresAt = '2026-12-27';
  expiredPlan.mainlines[0] = { ...expiredPlan.mainlines[0], name: 'OLD_EXPIRED_MAINLINE' };

  const res = evaluateBottomChecklist({
    tradeDate: '2026-12-30',
    topBottom: ov.topBottom,
    sectors: ov.sectors,
    lockedWeeklyMainlines: expiredPlan,
  });

  assert.notEqual(res.weeklyMainlines.mainlines[0].name, 'OLD_EXPIRED_MAINLINE');
  assert.equal(res.weeklyMainlines.lockExpiresAt, '2027-01-06');
});
