import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeEmotionCycle,
  computeExecutiveDecisionSignal,
  computeLimitDownStructure,
  computeSectorRotation,
  computeSmartMoneyConsensus,
  computeTrendRiskSwitch,
} from './advancedDecisionEngine';
import type {
  DailyHistorySnapshot,
  DragonTigerStock,
  HistoricalBar,
  IndexRaw,
  LimitDownStock,
  MarketLimitStats,
  SectorScore,
  TopBottomPayload,
} from '../types/market';

function makeBars(closes: number[], startDate = '2026-09-01'): HistoricalBar[] {
  const baseMs = Date.parse(startDate);
  return closes.map((c, idx) => ({
    date: `${startDate.slice(0, 8)}${String((idx % 28) + 1).padStart(2, '0')}`,
    dateMs: baseMs + idx * 86400000,
    open: c * 0.995,
    high: c * 1.01,
    low: c * 0.99,
    close: c,
    volume: 1000000,
    turnoverYi: 3000,
  }));
}

function makeSector(code: string, name: string, pctChange: number, turnoverYi: number, score: number): SectorScore {
  return {
    thscode: code,
    name,
    lastPrice: 1010,
    pctChange,
    turnoverYi,
    score,
    category: 'strong_main',
    categoryLabel: '主线强势',
    factors: { momentum: 20, support: 15, liquidity: 16, catalyst: 14, capital: 10 },
    limitUpMatches: 3,
    lhbNetWan: 5000,
    reasoning: '',
    focusStocks: [],
  };
}

function makeLimitStats(
  tradeDate: string,
  limitUpCount: number,
  limitDownCount: number,
  limitBreakCount: number,
  touchedLimitUpCount: number,
  sealRate: number
): MarketLimitStats {
  return {
    tradeDate,
    limitUpCount,
    limitDownCount,
    limitBreakCount,
    touchedLimitUpCount,
    sealRate,
    exactBoards: [],
    pageBoards: [],
  };
}

test('computeSectorRotation computes 4-quadrant rotation and crowding alerts with real history', () => {
  const shHistory = makeBars(Array.from({ length: 65 }, (_, i) => 3000 + i * 2));
  const leaderBars = makeBars(Array.from({ length: 65 }, (_, i) => 1000 + i * 8));
  const improvingBars = makeBars([
    ...Array.from({ length: 55 }, (_, i) => 1200 - i * 3),
    ...Array.from({ length: 10 }, (_, i) => 1035 + i * 10),
  ]);
  const weakBars = makeBars(Array.from({ length: 65 }, (_, i) => 1500 - i * 6));

  const sectors = [
    makeSector('881101.TI', '半导体', 3.5, 950, 82),
    makeSector('881102.TI', '光伏设备', 2.2, 320, 68),
    makeSector('881103.TI', '煤炭开采', -1.8, 120, 35),
    makeSector('881104.TI', '食品饮料', 1.4, 210, 60),
  ];
  const map = new Map<string, HistoricalBar[]>([
    ['881101.TI', leaderBars],
    ['881102.TI', improvingBars],
    ['881103.TI', weakBars],
    ['881104.TI', leaderBars],
  ]);

  const res = computeSectorRotation({
    sectors,
    totalTurnoverYi: 10000,
    shHistory,
    sectorHistoryMap: map,
  });

  assert.equal(res.historyCount, 4);
  assert.equal(res.leadingCount + res.improvingCount + res.weakeningCount + res.laggingCount, res.items.length);
  const semi = res.items.find((i) => i.thscode === '881101.TI')!;
  assert.equal(semi.turnoverSharePct, 9.5);
  assert.equal(semi.crowdingLevel, '过热拥挤');
  assert.equal(semi.quadrant, 'weakening');
  assert.ok(res.crowdedSectors.includes('半导体'));
});

test('computeSectorRotation gracefully falls back when sectorHistoryMap is absent', () => {
  const shHistory = makeBars([3000, 3010, 3020]);
  const res = computeSectorRotation({
    sectors: [makeSector('881101.TI', '军工', 2.5, 250, 72)],
    totalTurnoverYi: 10000,
    shHistory,
  });
  assert.equal(res.historyCount, 0);
  assert.equal(res.items[0].hasHistory, false);
  assert.match(res.summary, /接入历史日线/);
});

test('computeSmartMoneyConsensus groups dragon-tiger flows by industry and classifies consensus', () => {
  const lhb: DragonTigerStock[] = [
    {
      thscode: '300001.SZ',
      name: '样本A',
      pctChange: 10,
      netValueWan: 8000,
      orgNetValueWan: 5000,
      hotMoneyNetValueWan: 3000,
      buyValueWan: 15000,
      sellValueWan: 7000,
      concepts: ['AI算力'],
    },
    {
      thscode: '000002.SZ',
      name: '样本B',
      pctChange: -5,
      netValueWan: -4000,
      orgNetValueWan: -2500,
      hotMoneyNetValueWan: -1500,
      buyValueWan: 4000,
      sellValueWan: 8000,
      concepts: ['地产'],
    },
  ];
  const map = new Map<string, string[]>([
    ['300001.SZ', ['881129.TI', '半导体']],
    ['000002.SZ', ['房地产']],
  ]);
  const res = computeSmartMoneyConsensus(lhb, map);
  assert.equal(res.totalOrgNetWan, 2500);
  assert.equal(res.totalHotMoneyNetWan, 1500);
  assert.equal(res.overallLabel, '机构游资共振');
  assert.equal(res.topSectors[0].name, '半导体');
  assert.equal(res.topSectors[0].consensusLabel, '机构游资共振');
  assert.equal(res.topSectors[1].name, '房地产');
  assert.equal(res.topSectors[1].consensusLabel, '双双净卖');
});

test('computeLimitDownStructure detects consecutive limit-downs and nuclear button pressure', () => {
  const pool: LimitDownStock[] = Array.from({ length: 10 }, (_, i) => ({
    thscode: `0000${String(i).padStart(2, '0')}.SZ`,
    name: `跌停${i}`,
    lastPrice: 10,
    pctChange: -10,
    continueDays: i < 4 ? 3 : 1,
    continueText: i < 4 ? '3连跌' : '首跌',
    reason: i === 5 ? '高位退潮' : '一字跌停',
    openTimes: 0,
    turnoverRatioPct: i === 6 ? 22 : 5,
    turnoverYi: 1.2,
  }));
  const res = computeLimitDownStructure(pool, 38);
  assert.equal(res.totalCount, 38);
  assert.equal(res.consecutiveCount, 4);
  assert.equal(res.maxConsecutiveDays, 3);
  assert.equal(res.highBoardCrashCount, 6);
  assert.equal(res.pressureLevel, 'severe');
  assert.equal(res.pressureLabel, '恐慌杀跌');
});

test('computeEmotionCycle reports honest empty state on day 1 and real next-day premium when prior snapshot exists', () => {
  const day1 = computeEmotionCycle({
    tradeDate: '2026-12-29',
    limitStats: makeLimitStats('2026-12-29', 65, 10, 15, 80, 0.81),
    brokenRatePct: 18.8,
    maxBoardHeight: 5,
    history: [],
  });
  assert.equal(day1.hasYesterdayPremium, false);
  assert.equal(day1.phase, 'main_rise');
  assert.equal(day1.phaseLabel, '主升发酵');
  assert.match(day1.summary, /下一交易日收盘后自动结算/);

  const prevSnap: DailyHistorySnapshot = {
    tradeDate: '2026-12-28',
    savedAt: '2026-12-28T10:00:00Z',
    shClose: 3400,
    shSupport: 3350,
    shResistance: 3450,
    overallBias: '偏多试错',
    sentimentScore: 62,
    sentimentLabel: '偏暖',
    topSectors: [],
    limitUpSnapshot: [
      { thscode: '000001.SZ', name: '甲', lastPrice: 10, continueDays: 2 },
      { thscode: '000002.SZ', name: '乙', lastPrice: 20, continueDays: 1 },
    ],
    limitBreakSnapshot: [{ thscode: '000003.SZ', name: '丙', lastPrice: 15 }],
  };
  const nextQuotes = new Map([
    ['000001.SZ', { openPrice: 10.5, lastPrice: 11.0, prevPrice: 10 }],
    ['000002.SZ', { openPrice: 19.6, lastPrice: 18.6, prevPrice: 20 }],
    ['000003.SZ', { openPrice: 14.5, lastPrice: 14.4, prevPrice: 15 }],
  ]);
  const day2 = computeEmotionCycle({
    tradeDate: '2026-12-29',
    limitStats: makeLimitStats('2026-12-29', 40, 38, 22, 62, 0.64),
    brokenRatePct: 35,
    maxBoardHeight: 4,
    history: [prevSnap],
    prevStockSnapshots: nextQuotes,
  });
  assert.equal(day2.hasYesterdayPremium, true);
  assert.equal(day2.avgOpenPremiumPct, 1.5);
  assert.equal(day2.avgClosePremiumPct, 1.5);
  assert.equal(day2.brokenBigDropRatePct, 50);
  assert.equal(day2.limitBreakNextAvgPct, -4);
  assert.equal(day2.phase, 'ebb_tide');
  assert.equal(day2.phaseLabel, '退潮期');
});

test('computeTrendRiskSwitch computes tailwind vs defense modes and ATR-based risk cap', () => {
  const makeIdx = (code: string, name: string, close: number, ma20: number, ma60: number, atr14: number) => ({
    thscode: code,
    name,
    shortName: name,
    lastPrice: close,
    pctChange: 0.5,
    riskPositionScore: 50,
    stage: 'balanced' as const,
    stageLabel: '震荡',
    suggestedPositionBand: '50%-60%',
    actionHeadline: '',
    bottomAnchor: close * 0.95,
    topAnchor: close * 1.05,
    technicals: {
      barsUsed: 65,
      ma5: close,
      ma10: close,
      ma20,
      ma60,
      atr14,
      rsi14: 52,
      pricePercentile: 55,
      bollUpper: close * 1.04,
      bollLower: close * 0.96,
      bollPercentB: 0.5,
      bias20Pct: 1,
      bias60Pct: 2,
      drawdown60dPct: -2,
      volRatioToday: 1.05,
      volRatio5d: 1.02,
      volMa20Yi: 2000,
      obvDivergence: 'none' as const,
      obvDivergenceLabel: '量价同步',
      volumePriceState: 'normal' as const,
      volumePriceLabel: '量价平稳',
      vwap20: close * 0.99,
      volumeScoreAdjust: 0,
    },
    zones: [],
    historySeries: [],
  });

  const bullTopBottom = {
    primaryIndexCode: '000001.SH',
    overallRiskScore: 55,
    overallStage: 'balanced',
    overallStageLabel: '中性',
    recommendedTotalPositionBand: '60%-70%',
    overallVolumeRatio: 1.05,
    overallVolumeLabel: '平稳',
    summary: '',
    indices: [
      makeIdx('000001.SH', '上证', 3400, 3300, 3200, 40),
      makeIdx('399001.SZ', '深证', 11000, 10500, 10200, 150),
      makeIdx('399006.SZ', '创业板', 2200, 2100, 2000, 40),
      makeIdx('000300.SH', '沪深300', 4000, 3900, 3800, 45),
    ],
  } as unknown as TopBottomPayload;

  const rawIndices: IndexRaw[] = bullTopBottom.indices.map((i) => ({
    thscode: i.thscode,
    name: i.name,
    shortName: i.shortName,
    lastPrice: i.lastPrice,
    priceChange: i.lastPrice * 0.005,
    openPrice: i.lastPrice,
    highPrice: i.lastPrice,
    lowPrice: i.lastPrice,
    prevPrice: i.lastPrice * 0.995,
    pctChange: 0.5,
    turnoverYi: 3000,
    history: makeBars(Array.from({ length: 65 }, () => i.lastPrice * 1.01)),
  }));

  const tailwind = computeTrendRiskSwitch(rawIndices, bullTopBottom);
  assert.equal(tailwind.mode, 'tailwind');
  assert.equal(tailwind.modeLabel, '趋势顺风');
  assert.equal(tailwind.aboveMa20Count, 4);
  assert.equal(tailwind.aboveMa60Count, 4);
  assert.ok(tailwind.riskCapPositionPct >= 75);
  assert.ok(tailwind.drawdownWarningPct >= 3 && tailwind.drawdownWarningPct <= 8);

  const bearTopBottom = {
    ...bullTopBottom,
    indices: bullTopBottom.indices.map((i) => ({
      ...i,
      technicals: { ...i.technicals, ma20: i.lastPrice * 1.05, ma60: i.lastPrice * 1.08, atr14: i.lastPrice * 0.025 },
    })),
  };
  const defense = computeTrendRiskSwitch(rawIndices, bearTopBottom);
  assert.equal(defense.mode, 'defense');
  assert.equal(defense.modeLabel, '破位防守');
  assert.equal(defense.riskCapPositionPct, 35);
});

test('computeExecutiveDecisionSignal reconciles emotion vs trend conflict and caps position band', () => {
  const result = computeExecutiveDecisionSignal({
    marketSentiment: {
      score: 67,
      level: 'warm',
      label: '偏暖活跃',
      summary: '',
      advice: '',
      maxBoardHeight: 5,
      upDownRatioLabel: '2:1',
      components: [],
    },
    limitStats: makeLimitStats('2026-12-29', 55, 26, 18, 73, 0.75),
    topBottom: {
      tradeDate: '2026-12-29',
      primaryIndexCode: '000001.SH',
      overallRiskScore: 48,
      overallStage: 'balanced',
      overallStageLabel: '中性震荡',
      recommendedTotalPositionPct: 50,
      recommendedTotalPositionBand: '45%-55%',
      overallVolumeRatio: 1.0,
      overallVolumeLabel: '平稳',
      summary: '',
      indices: [
        {
          thscode: '000001.SH',
          name: '上证指数',
          shortName: '上证',
          lastPrice: 3550,
          pctChange: -0.2,
          stage: 'balanced',
          stageLabel: '震荡',
          riskPositionScore: 48,
          opportunityScore: 52,
          suggestedPositionPct: 50,
          suggestedPositionBand: '45%-55%',
          bottomAnchor: 3420,
          topAnchor: 3680,
          technicals: {} as any,
          signals: [],
          zones: [],
          historySeries: [],
          verdict: '',
        },
      ],
    },
    forecast: {
      overallBias: '偏多试错',
      recommendedPositionPct: '50%-65%',
      coreView: '',
      scenarios: [],
      keyLevels: [],
      watchPoints: [],
    },
    sectors: [
      makeSector('881101.TI', '半导体', 3.5, 950, 82),
      makeSector('881102.TI', '通信设备', 2.8, 500, 78),
      { ...makeSector('881103.TI', '房地产', -2.1, 180, 32), category: 'risk_avoid', categoryLabel: '弱势回避' },
    ],
    trendRisk: {
      mode: 'defense',
      modeLabel: '破位防守',
      totalIndices: 8,
      aboveMa20Count: 0,
      aboveMa60Count: 2,
      avgAtrPct: 1.9,
      avgDrawdownFrom60dHighPct: -6.2,
      volatilityLabel: '中波常态',
      riskCapPositionPct: 35,
      drawdownWarningPct: 4.2,
      guidance: '',
      indexFlags: [],
    },
    emotionCycle: {
      phase: 'main_rise',
      phaseLabel: '主升发酵',
      summary: '',
      hasYesterdayPremium: false,
      yesterdayLimitUpCount: 0,
      matchedLimitUpCount: 0,
      avgOpenPremiumPct: null,
      avgClosePremiumPct: null,
      brokenBigDropRatePct: null,
      yesterdayBreakCount: 0,
      limitBreakNextAvgPct: null,
    },
    sectorRotation: {
      items: [],
      historyCount: 3,
      leadingCount: 1,
      improvingCount: 0,
      weakeningCount: 1,
      laggingCount: 1,
      crowdedSectors: ['半导体'],
      summary: '',
    },
  });

  assert.equal(result.signal, 'selective');
  assert.equal(result.signalLabel, '轻指数重主线');
  assert.equal(result.hasConflict, true);
  assert.match(result.effectivePositionBand, /≤ 35%/);
  assert.ok(result.positionModel, 'positionModel should be populated');
  assert.equal(result.positionModel.riskCapPct, 35);
  assert.equal(result.positionModel.cappedByRisk, true);
  assert.equal(result.positionModel.band, '25% - 35%');
  assert.equal(result.positionModel.centerPct, 30);
  assert.ok(result.focusDirections[0].startsWith('通信设备'));
  assert.ok(result.cautionDirections.some((d) => d.includes('半导体')));
  assert.ok(result.cautionDirections.some((d) => d.includes('房地产')));
  assert.equal(result.actionRules.length, 3);
});

