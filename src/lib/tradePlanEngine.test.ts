import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMarketOverview } from '../../server/fuyaoClient';
import { buildSeedMarketInput } from '../../server/seedSnapshot';
import {
  buildTradeExecutionPlan,
  buildTradePlanDingTalkMarkdown,
} from './tradePlanEngine';

test('buildTradeExecutionPlan reconciles unified position weights strictly', () => {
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
  assert.ok(plan.expectedGainPct > plan.maxStopLossPct);
  assert.ok(plan.takeProfitRules.length === 4);
  assert.ok(plan.stopLossRules.length === 4);
  assert.ok(plan.logicPillars.length === 4);
  assert.ok(plan.nextDayScenarios.length === 3);

  const pickedSectorNames = new Set(plan.picks.map((p) => p.sectorName));
  for (const av of plan.avoidList) {
    if (av.kind === '板块') {
      assert.ok(!pickedSectorNames.has(av.name), `avoid sector ${av.name} should not be in picks`);
    }
  }
});

test('buildTradePlanDingTalkMarkdown keeps explicit private non-Douyin warning and keyword', () => {
  const overview = buildMarketOverview(buildSeedMarketInput());
  const plan = buildTradeExecutionPlan(overview);
  const md = buildTradePlanDingTalkMarkdown(plan, '收评');

  assert.match(md, /私阅执行卡·勿发抖音/);
  assert.match(md, /收评/);
  assert.match(md, /买什么 & 配多少仓位/);
  assert.match(md, /止盈与止损触发线/);
  assert.match(md, /严禁放入抖音合成图/);
});
