import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFullMarketDingTalkMarkdown,
  buildFullMarketQuantPayload,
  computeCrossSectionalRanks,
  computeSpearmanRankCorr,
  evalFullMarketRiskShield,
  type FullMarketPanel,
} from './fullMarketQuantEngine';

test('computeCrossSectionalRanks handles ordering and ties cleanly', () => {
  const ranks = computeCrossSectionalRanks([10, 30, 20, 20]);
  assert.equal(ranks[0], 0);
  assert.equal(ranks[1], 1);
  assert.equal(ranks[2], 0.5);
  assert.equal(ranks[3], 0.5);
});

test('computeSpearmanRankCorr detects monotonic positive and negative relations', () => {
  assert.ok(computeSpearmanRankCorr([1, 2, 3, 4, 5, 6], [10, 20, 35, 50, 80, 120]) > 0.99);
  assert.ok(computeSpearmanRankCorr([1, 2, 3, 4, 5, 6], [90, 80, 60, 40, 20, 5]) < -0.99);
});

test('evalFullMarketRiskShield cuts risk on crash panic and restores cleanly on trend+breadth', () => {
  const panic = evalFullMarketRiskShield({
    prevInRiskOn: true,
    smIdx: 1.0,
    smMa: 1.0,
    smMa20: 1.0,
    brd20: 0.65,
    d4Ret: -0.06,
    d3EwRet: -0.02,
    ewRet1d: -0.01,
    smVol20: 0.015,
    ewVol20: 0.015,
    panic4: -0.05,
    brdEnter: 0.48,
    brdHold: 0.52,
    targetVol: 0.22,
    maxScale: 0.85,
  });
  assert.equal(panic.inRiskOn, false);
  assert.equal(panic.targetScale, 0);

  const stayOff = evalFullMarketRiskShield({
    prevInRiskOn: false,
    smIdx: 1.001,
    smMa: 1.0,
    smMa20: 1.0,
    brd20: 0.42,
    d4Ret: 0.01,
    d3EwRet: 0.01,
    ewRet1d: 0.005,
    smVol20: 0.012,
    ewVol20: 0.012,
    panic4: -0.05,
    brdEnter: 0.48,
    brdHold: 0.52,
    targetVol: 0.22,
    maxScale: 0.85,
  });
  assert.equal(stayOff.inRiskOn, false);
  assert.equal(stayOff.targetScale, 0);

  const recover = evalFullMarketRiskShield({
    prevInRiskOn: false,
    smIdx: 1.01,
    smMa: 1.0,
    smMa20: 1.0,
    brd20: 0.55,
    d4Ret: 0.03,
    d3EwRet: 0.02,
    ewRet1d: 0.01,
    smVol20: 0.012,
    ewVol20: 0.012,
    panic4: -0.05,
    brdEnter: 0.48,
    brdHold: 0.52,
    targetVol: 0.22,
    maxScale: 0.85,
  });
  assert.equal(recover.inRiskOn, true);
  assert.ok(recover.targetScale > 0.5 && recover.targetScale <= 0.85);
});

function makeSyntheticPanel(nStock: number, nDays: number, shockTail: boolean): FullMarketPanel {
  const dates: string[] = [];
  let y = 2014;
  let m = 7;
  let d = 1;
  for (let t = 0; t < nDays; t++) {
    dates.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    d++;
    if (d > 28) {
      d = 1;
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
  }
  const stride = nStock * nDays;
  const bars = new Float32Array(6 * stride);
  const stocks = Array.from({ length: nStock }, (_, j) => ({
    code: `${j % 2 === 0 ? '60' : '00'}${String(1000 + j).slice(-4)}.${j % 2 === 0 ? 'SH' : 'SZ'}`,
    symbol: `${j % 2 === 0 ? 'sh60' : 'sz00'}${String(1000 + j).slice(-4)}`,
    name: `样本${j}`,
    board: j % 3 === 0 ? '创业板' : '主板',
    mktcapYi: 20 + j * 3,
  }));

  for (let j = 0; j < nStock; j++) {
    let px = 10 + (j % 15);
    for (let t = 0; t < nDays; t++) {
      const wave = Math.sin((t + j * 7) * 0.13) * 0.015 + Math.cos((t - j * 3) * 0.05) * 0.008;
      let ret = 0.0004 + wave * (0.6 + (j % 5) * 0.2);
      if (shockTail && t >= nDays - 15) ret = -0.07; // future crash appended at tail
      const o = px;
      const c = Math.max(2.5, px * (1 + ret));
      const h = Math.max(o, c) * 1.01;
      const l = Math.min(o, c) * 0.99;
      const amt = (3e7 + (j % 20) * 1.5e7) * (1 + 0.2 * Math.sin(t * 0.2));
      bars[0 * stride + j * nDays + t] = o;
      bars[1 * stride + j * nDays + t] = c;
      bars[2 * stride + j * nDays + t] = h;
      bars[3 * stride + j * nDays + t] = l;
      bars[4 * stride + j * nDays + t] = amt;
      bars[5 * stride + j * nDays + t] = c;
      px = c;
    }
  }

  const mkEtf = (code: string, name: string, drift: number) => {
    const open = new Float64Array(nDays);
    const close = new Float64Array(nDays);
    const ok = new Uint8Array(nDays);
    let px = 100;
    for (let t = 0; t < nDays; t++) {
      open[t] = px;
      close[t] = px * (1 + drift);
      px = close[t];
      if (t >= 45) ok[t] = 1;
    }
    return { code, name, open, close, ok };
  };

  return {
    dates,
    nStock,
    nDays,
    bars,
    stocks,
    bonds: [
      mkEtf('511010.SH', '国债ETF(5年)', 0.00012),
      mkEtf('511260.SH', '十年国债ETF', 0.00014),
      mkEtf('511090.SH', '30年国债ETF', 0.00016),
    ],
    benchmark: mkEtf('510300.SH', '沪深300ETF', 0.0002),
    gold: mkEtf('518880.SH', '黄金ETF', 0.00025),
    dataSource: 'cached_local',
    dataSourceNote: 'synthetic test panel',
  };
}

test('buildFullMarketQuantPayload is strictly causal (future tail crash never alters prior NAV)', () => {
  const base = buildFullMarketQuantPayload(makeSyntheticPanel(48, 280, false));
  const shocked = buildFullMarketQuantPayload(makeSyntheticPanel(48, 280, true));

  const cutoffDate = base.profiles.balanced.equityCurve[Math.floor(base.profiles.balanced.equityCurve.length * 0.7)].date;
  const bPts = base.profiles.balanced.equityCurve.filter((p) => p.date <= cutoffDate);
  const sPts = shocked.profiles.balanced.equityCurve.filter((p) => p.date <= cutoffDate);
  assert.ok(bPts.length > 10);
  assert.equal(bPts.length, sPts.length);
  for (let i = 0; i < bPts.length; i++) {
    assert.equal(bPts[i].strategyNav, sPts[i].strategyNav, `NAV mismatch at ${bPts[i].date}`);
  }

  assert.equal(base.engineMode, 'full_market_multifactor');
  assert.ok(base.factorIcTable && base.factorIcTable.length >= 8);
  const md = buildFullMarketDingTalkMarkdown(base, 'balanced');
  assert.ok(md.includes('全市场股票量化'));
  assert.ok(md.includes('严禁进入抖音'));
});
