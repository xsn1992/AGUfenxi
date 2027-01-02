import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePortfolioLedger, roundToLot } from './portfolioEngine';
import { computeRiskGovernance } from './riskGovernanceEngine';
import { buildPeriodicReview } from './periodicReviewEngine';
import { buildMorningAuctionDingTalkMarkdown } from './auctionAlertBuilder';
import type {
  EtfQuantPayload,
  EtfStrategyResult,
  MarketOverviewPayload,
  PortfolioLedger,
  TradePlanHistoryEntry,
} from '../types/market';

test('roundToLot floors buy and sell shares strictly to 100-share lots', () => {
  assert.equal(roundToLot(1299), 1200);
  assert.equal(roundToLot(99), 0);
  assert.equal(roundToLot(-345), -300);
  assert.equal(roundToLot(-99), 0);
  assert.equal(roundToLot(0), 0);
});

test('evaluatePortfolioLedger computes PnL, trailing stops, slippage, and exposure-capped lot orders', () => {
  const ledger: PortfolioLedger = {
    updatedAt: '2026-12-30T10:00:00Z',
    totalCapital: 100000,
    monthStartEquity: 105000,
    positions: [
      {
        code: '518880.SH',
        name: '黄金ETF',
        assetType: 'etf',
        shares: 5000,
        costPrice: 6.0,
        lastPrice: 6.3,
        peakPrice: 6.5,
        entryDate: '2026-12-01',
      },
      {
        code: '159915.SZ',
        name: '创业板ETF',
        assetType: 'etf',
        shares: 10000,
        costPrice: 2.5,
        lastPrice: 2.1,
        peakPrice: 2.6, // trailing stop 9%: 2.366 -> triggered!
        entryDate: '2026-12-05',
      },
    ],
    fills: [
      {
        id: 'f1',
        date: '2026-12-10',
        code: '518880.SH',
        name: '黄金ETF',
        side: 'buy',
        shares: 5000,
        plannedPrice: 6.0,
        actualPrice: 6.006,
        slippageBps: 10,
        feeYuan: 5,
      },
      {
        id: 'f2',
        date: '2026-12-11',
        code: '159915.SZ',
        name: '创业板ETF',
        side: 'buy',
        shares: 10000,
        plannedPrice: 2.5,
        actualPrice: 2.51,
        slippageBps: 40,
        feeYuan: 5,
      },
    ],
  };

  const mockStrategy = {
    key: 'balanced',
    label: '均衡宏观轮动',
    regimeStatus: '均衡配置',
    activeActions: [
      {
        code: '518880.SH',
        name: '黄金ETF',
        bucket: 'safe',
        close: 6.3,
        targetWeightPct: 50,
        action: '加仓',
        stopLossPrice: 5.9,
      },
      {
        code: '513100.SH',
        name: '纳指ETF',
        bucket: 'global',
        isQdii: true,
        close: 2.18,
        targetWeightPct: 30,
        action: '买入',
        stopLossPrice: 1.98,
        qdiiPremiumPct: 18.5,
        qdiiRiskLevel: 'high_risk',
        qdiiSubscribeStatus: '暂停申购',
        qdiiAlternativeHint: '溢价过高勿追高',
      },
      {
        code: '511090.SH',
        name: '30年国债ETF',
        bucket: 'bond',
        close: 118.0,
        targetWeightPct: 20,
        action: '买入',
        stopLossPrice: 116.2,
      },
    ],
    universeTable: [
      {
        code: '518880.SH',
        name: '黄金ETF',
        bucket: 'safe',
        close: 6.3,
        targetWeightPct: 50,
      },
      {
        code: '513100.SH',
        name: '纳指ETF',
        bucket: 'global',
        isQdii: true,
        close: 2.18,
        targetWeightPct: 30,
        qdiiPremiumPct: 18.5,
        qdiiRiskLevel: 'high_risk',
        qdiiSubscribeStatus: '暂停申购',
        qdiiAlternativeHint: '溢价过高勿追高',
      },
      {
        code: '511090.SH',
        name: '30年国债ETF',
        bucket: 'bond',
        close: 118.0,
        targetWeightPct: 20,
      },
      {
        code: '159915.SZ',
        name: '创业板ETF',
        bucket: 'growth',
        close: 2.1,
        targetWeightPct: 0,
      },
    ],
  } as unknown as EtfStrategyResult;

  const val = evaluatePortfolioLedger({
    ledger,
    strategy: mockStrategy,
    trailingStopPct: 9,
    exposureCapPct: 40, // cap risk assets (50 + 30 = 80%) down by 0.5x!
  });

  // gold +1500, cyb -4000 => totalPnl -2500, equity 97500
  assert.equal(val.totalPnlYuan, -2500);
  assert.equal(val.totalEquity, 97500);
  assert.ok(val.monthlyDrawdownPct < -5, 'equity 97500 vs monthStart 105000 should be < -5%');
  assert.equal(val.avgSlippageBps, 25);

  const cyb = val.valuedPositions.find((p) => p.code === '159915.SZ')!;
  assert.equal(cyb.stopTriggered, true);

  const gold = val.valuedPositions.find((p) => p.code === '518880.SH')!;
  assert.equal(gold.stopTriggered, false);

  const nasdaqOrder = val.orderSuggestions.find((o) => o.code === '513100.SH')!;
  assert.equal(nasdaqOrder.targetWeightPct, 15); // scaled 30 * 0.5
  assert.equal(nasdaqOrder.deltaShares % 100, 0);
  assert.equal(nasdaqOrder.qdiiWarning, '溢价过高勿追高');

  const cybOrder = val.orderSuggestions.find((o) => o.code === '159915.SZ')!;
  assert.equal(cybOrder.action, '卖出换出');
  assert.equal(cybOrder.deltaShares, -10000);
});

test('computeRiskGovernance triggers -3% caution and -5% halved circuit breaker', () => {
  const mockMarket = {
    topBottom: {
      recommendedTotalPositionPct: 60,
      overallStageLabel: '中位均衡',
      overallRiskScore: 52,
    },
    marketSentiment: {
      score: 60,
      label: '中性偏暖',
    },
    decisionInsights: {
      emotionCycle: { phaseLabel: '混沌震荡' },
      trendRisk: { mode: 'choppy', modeLabel: '震荡摩擦', volatilityLabel: '中波常态', riskCapPositionPct: 60 },
    },
  } as unknown as MarketOverviewPayload;

  const mockEtf = {
    regimeStatus: '均衡配置',
    universeTable: [
      { bucket: 'safe', targetWeightPct: 40 },
      { bucket: 'global', targetWeightPct: 20 },
      { bucket: 'bond', targetWeightPct: 40 },
    ],
  } as unknown as EtfStrategyResult;

  const normal = computeRiskGovernance({ market: mockMarket, etfStrategy: mockEtf, monthlyDrawdownPct: -1.2 });
  assert.equal(normal.circuitBreakerLevel, 'normal');
  assert.equal(normal.unifiedMaxExposurePct, normal.baseMaxExposurePct);

  const caution = computeRiskGovernance({ market: mockMarket, etfStrategy: mockEtf, monthlyDrawdownPct: -3.5 });
  assert.equal(caution.circuitBreakerLevel, 'caution');
  assert.equal(caution.unifiedMaxExposurePct, Math.max(15, Math.round(normal.baseMaxExposurePct - 15)));

  const halved = computeRiskGovernance({ market: mockMarket, etfStrategy: mockEtf, monthlyDrawdownPct: -5.4 });
  assert.equal(halved.circuitBreakerLevel, 'halved');
  assert.equal(halved.unifiedMaxExposurePct, Math.max(10, Math.round(normal.baseMaxExposurePct * 0.5)));
});

test('buildPeriodicReview aggregates weekly and monthly stats with drift summary', () => {
  const entries = [
    {
      tradeDate: '2026-12-21',
      status: 'evaluated',
      evaluation: { simulatedNetReturnPct: 1.2, shReturnPct: 0.4 },
    },
    {
      tradeDate: '2026-12-22',
      status: 'evaluated',
      evaluation: { simulatedNetReturnPct: -0.5, shReturnPct: -0.2 },
    },
    {
      tradeDate: '2026-12-28',
      status: 'evaluated',
      evaluation: { simulatedNetReturnPct: 0.8, shReturnPct: 0.1 },
    },
  ] as unknown as TradePlanHistoryEntry[];

  const mockEtf = {
    label: '均衡宏观轮动',
    metrics: {
      monthlyFocusYear: [
        { month: '2026-11', label: '11月', strategyPct: 2.1, benchmarkPct: -0.8, excessPct: 2.9, topHolding: '黄金' },
        { month: '2026-12', label: '12月', strategyPct: 1.4, benchmarkPct: 0.5, excessPct: 0.9, topHolding: '纳指100' },
      ],
    },
    driftMonitor: {
      status: 'healthy',
      statusLabel: '状态健康',
      diagnosis: '正常',
      rolling60dSharpe: 1.2,
      rolling120dSharpe: 1.1,
      rolling60dDdPct: -3.2,
    },
  } as unknown as EtfStrategyResult;

  const review = buildPeriodicReview({ entries, etfStrategy: mockEtf });
  assert.equal(review.monthly.length, 2);
  assert.equal(review.weekly.length, 2);
  const dec = review.monthly.find((m) => m.periodKey === '2026-12')!;
  assert.equal(dec.tradeDaysCount, 3);
  assert.equal(dec.etfReturnPct, 1.4);
  assert.equal(dec.topHolding, '纳指100');
  assert.equal(review.driftSummary?.status, 'healthy');
});

test('buildMorningAuctionDingTalkMarkdown includes QDII block warning and Douyin compliance guard', () => {
  const mockEtf = {
    defaultProfile: 'balanced',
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
        alternativeHint: '严禁追高',
      },
    ],
    profiles: {
      balanced: {
        activeActions: [],
      },
    },
  } as unknown as EtfQuantPayload;

  const md = buildMorningAuctionDingTalkMarkdown({
    tradeDate: '2026-12-30',
    keyword: '复盘',
    etf: mockEtf,
    portfolio: {
      totalEquity: 100000,
      holdingsValue: 50000,
      cashAvailable: 50000,
      exposurePct: 50,
      totalPnlYuan: 0,
      totalPnlPct: 0,
      monthlyDrawdownPct: -1.5,
      avgSlippageBps: null,
      valuedPositions: [],
      orderSuggestions: [
        {
          code: '518880.SH',
          name: '黄金ETF',
          action: '买入',
          targetWeightPct: 40,
          currentWeightPct: 0,
          deltaWeightPct: 40,
          refPrice: 6.3,
          deltaShares: 6300,
          estAmountYuan: 39690,
          qdiiWarning: null,
        },
      ],
    },
    governance: {
      unifiedMaxExposurePct: 60,
      circuitBreakerLevel: 'normal',
      circuitBreakerLabel: '风控正常',
      monthlyDrawdownPct: -1.5,
      baseMaxExposurePct: 60,
      reason: '正常',
      actionChecklist: [],
      moduleVotes: [],
    },
  });

  assert.match(md, /早盘09:25竞价预案·私阅/);
  assert.match(md, /QDII 高溢价拦截预警/);
  assert.match(md, /18\.48%/);
  assert.match(md, /6300 股/);
  assert.match(md, /严禁放入抖音合成图/);
});
