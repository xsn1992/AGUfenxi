import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMarketOverview } from '../../server/fuyaoClient';
import { buildSeedMarketInput } from '../../server/seedSnapshot';
import {
  buildTradeExecutionPlan,
  buildTradePlanDingTalkMarkdown,
  inferNextSessionHint,
} from './tradePlanEngine';

test('inferNextSessionHint skips weekends and 2027 New Year statutory holidays', () => {
  assert.equal(inferNextSessionHint('2026-12-31'), '2027-01-04（周一）');
  assert.equal(inferNextSessionHint('2026-12-25'), '2026-12-28（周一）');
});

test('buildTradeExecutionPlan reconciles unified weights, exact weighted R:R, and zero avoid overlap', () => {
  const overview = buildMarketOverview(buildSeedMarketInput());
  const plan = buildTradeExecutionPlan(overview);

  const posModel = overview.decisionInsights?.executiveDecision?.positionModel;
  assert.ok(posModel, 'expected unified positionModel');
  assert.equal(plan.allocation.centerPct, posModel.centerPct);
  assert.equal(plan.allocation.riskCapPct, posModel.riskCapPct);
  assert.ok(plan.allocation.centerPct <= plan.allocation.riskCapPct);
  assert.equal(
    plan.allocation.basePositionPct + plan.allocation.tacticalPct,
    plan.allocation.centerPct
  );
  assert.equal(plan.allocation.centerPct + plan.allocation.cashPct, 100);

  const pickWeightSum = plan.picks.reduce((acc, p) => acc + p.targetWeightPct, 0);
  assert.equal(pickWeightSum, plan.allocation.centerPct);

  assert.ok(plan.picks.length >= 2 && plan.picks.length <= 3);
  assert.ok(plan.takeProfitRules.length === 4);
  assert.ok(plan.stopLossRules.length === 4);
  assert.ok(plan.logicPillars.length === 4);
  assert.ok(plan.nextDayScenarios.length === 3);
  assert.ok(plan.tPlusOneRules.length >= 2);
  assert.match(plan.executionCostsNote, /0\.24%/);

  // Exact weight-averaged portfolio expected gain & stop loss
  const totalW = plan.picks.reduce((s, p) => s + p.targetWeightPct, 0) || 1;
  const expectedGainCheck =
    Math.round(
      (plan.picks.reduce(
        (s, p) => s + p.targetWeightPct * ((p.takeProfitLowPct + p.takeProfitHighPct) / 2),
        0
      ) /
        totalW) *
        10
    ) / 10;
  const expectedStopCheck =
    Math.round(
      (plan.picks.reduce((s, p) => s + p.targetWeightPct * p.stopLossPct, 0) / totalW) * 10
    ) / 10;
  assert.equal(plan.expectedGainPct, expectedGainCheck);
  assert.equal(plan.maxStopLossPct, expectedStopCheck);

  const norm = (s: string) => s.replace(/(行业|板块)$/, '');
  const pickedSectorKeys = new Set(plan.picks.map((p) => norm(p.sectorName)));
  const pickedStockNames = new Set(
    plan.picks.flatMap((p) => p.sampleStocks.map((st) => st.name))
  );
  for (const p of plan.picks) {
    assert.ok(typeof p.pulseRiskFlag === 'boolean');
    for (const st of p.sampleStocks) {
      assert.ok(!/ST|退/i.test(st.name), `ST/delisting stock ${st.name} must be filtered`);
      assert.ok(
        st.stockKind === '趋势中军' || st.stockKind === '连板分歧' || st.stockKind === '防守红利'
      );
    }
  }
  for (const av of plan.avoidList) {
    if (av.kind === '板块') {
      assert.ok(!pickedSectorKeys.has(norm(av.name)), `avoid sector ${av.name} overlapped picks`);
    } else {
      assert.ok(!pickedStockNames.has(av.name), `avoid stock ${av.name} overlapped sampleStocks`);
    }
  }
});

test('buildTradePlanDingTalkMarkdown keeps explicit private non-Douyin warning, keyword, and optional history', () => {
  const overview = buildMarketOverview(buildSeedMarketInput());
  const plan = buildTradeExecutionPlan(overview);
  const md = buildTradePlanDingTalkMarkdown(plan, '收评', {
    totalRecorded: 2,
    evaluatedCount: 1,
    pendingCount: 1,
    sectorWinRatePct: 100,
    beatShRatePct: 100,
    avoidEffectiveRatePct: 100,
    cumulativePlanPct: 0.92,
    cumulativeShPct: 0.35,
    excessCumulativePct: 0.57,
    maxDrawdownPct: 0,
    avgPickReturnPct: 2.1,
    avgAvoidReturnPct: -0.8,
    entries: [],
  });

  assert.match(md, /私阅执行卡·勿发抖音/);
  assert.match(md, /收评/);
  assert.match(md, /买什么 & 配多少仓位/);
  assert.match(md, /止盈与止损触发线/);
  assert.match(md, /历史执行方案复盘/);
  assert.match(md, /严禁放入抖音合成图/);
});
