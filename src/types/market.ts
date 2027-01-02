export interface HistoricalBar {
  date: string;
  dateMs: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  turnoverYi: number;
}

export interface IndexRaw {
  thscode: string;
  name: string;
  shortName: string;
  lastPrice: number;
  priceChange: number;
  pctChange: number;
  openPrice: number;
  highPrice: number;
  lowPrice: number;
  prevPrice: number;
  turnoverYi: number;
  history: HistoricalBar[];
}

export type SentimentLevel = 'ice_extreme' | 'ice' | 'neutral' | 'warm' | 'overheated';

export interface IndexSentimentScore {
  thscode: string;
  name: string;
  shortName: string;
  score: number;
  level: SentimentLevel;
  label: string;
  intradayPos: number; // 0..1
  ma5BiasPct: number | null;
  ma20BiasPct: number | null;
  diagnosis: string;
  support: number;
  resistance: number;
}

export interface MarketLimitStats {
  tradeDate: string;
  sealRate: number; // 0..1
  limitUpCount: number;
  limitDownCount: number;
  limitBreakCount: number;
  touchedLimitUpCount: number;
  exactBoards: { boardNum: number; stockCount: number }[];
  pageBoards: { boardLevel: string; stockCount: number; promotionRate: number | null }[];
}

export interface LimitLadderDay {
  date: string;
  twoBoard: number;
  threeBoard: number;
  fourBoard: number;
  fiveBoard: number;
  sixBoard: number;
  sevenOver: number;
  highBoardNames: string[];
}

export interface LimitUpStock {
  thscode: string;
  name: string;
  lastPrice: number;
  pctChange: number;
  limitUpTime: string;
  reason: string;
  continueDays: number;
  continueText: string;
  sealMoneyWan: number;
  openTimes: number;
}

export interface DragonTigerStock {
  thscode: string;
  name: string;
  pctChange: number;
  netValueWan: number;
  orgNetValueWan: number;
  hotMoneyNetValueWan: number;
  buyValueWan: number;
  sellValueWan: number;
  concepts: string[];
  limitReason?: string;
  hotRank?: number;
}

export interface HotStock {
  thscode: string;
  name: string;
  rank: number;
  heat: number;
  rankChange: number;
  rankTrend: 'up' | 'down' | 'flat';
}

export interface SectorRaw {
  thscode: string;
  name: string;
  lastPrice: number;
  pctChange: number;
  openPrice: number;
  highPrice: number;
  lowPrice: number;
  turnoverYi: number;
}

export type SectorCategory = 'strong_main' | 'active_rotation' | 'defensive_dip' | 'risk_avoid';

export interface SectorFocusStock {
  thscode: string;
  name: string;
  tag: string;
  metric: string;
  reason: string;
}

export interface SectorScore {
  thscode: string;
  name: string;
  lastPrice: number;
  pctChange: number;
  turnoverYi: number;
  score: number;
  category: SectorCategory;
  categoryLabel: string;
  factors: {
    momentum: number; // max 25
    support: number; // max 20
    liquidity: number; // max 20
    catalyst: number; // max 20
    capital: number; // max 15
  };
  limitUpMatches: number;
  lhbNetWan: number;
  reasoning: string;
  focusStocks: SectorFocusStock[];
}

export interface ForecastScenario {
  name: string;
  probability: number;
  trigger: string;
  strategy: string;
  tone: 'bull' | 'neutral' | 'bear';
}

export interface TomorrowForecast {
  overallBias: '偏多试错' | '震荡轮动' | '防守控仓';
  recommendedPositionPct: string;
  coreView: string;
  scenarios: ForecastScenario[];
  keyLevels: {
    thscode: string;
    name: string;
    close: number;
    support: number;
    resistance: number;
    pivotNote: string;
  }[];
  watchPoints: string[];
}

export interface MarketSentimentOverall {
  score: number;
  level: SentimentLevel;
  label: string;
  summary: string;
  advice: string;
  maxBoardHeight: number;
  upDownRatioLabel: string;
  components: {
    label: string;
    score: number;
    detail: string;
  }[];
}

export interface LimitBreakStock {
  thscode: string;
  name: string;
  lastPrice: number;
  pctChange: number;
  drawdownFromLimitPct: number;
  openTimes: number;
  firstSealTime: string | null;
  lastSealTime: string | null;
  turnoverRatioPct: number;
  turnoverYi: number;
}

export interface LimitBreakSummary {
  count: number;
  avgPctChange: number;
  avgDrawdownPct: number;
  bigLossCount: number;
  brokenRatePct: number;
  riskLevel: 'mild' | 'caution' | 'severe';
  riskLabel: '温和可控' | '分歧偏大' | '大面蔓延';
  note: string;
}

export interface ConceptScore {
  thscode: string;
  name: string;
  pctChange: number;
  turnoverYi: number;
  score: number;
  limitUpMatches: number;
  lhbNetWan: number;
  anomalyKeywords: string[];
  focusStocks: string[];
}

export interface StockAnomalyItem {
  thscode: string;
  name: string;
  tagName: string;
  analysisContent: string;
  keywords: string[];
}

export interface AnomalyKeywordStat {
  keyword: string;
  count: number;
  sampleStocks: string[];
  sampleTag: string;
}

export type TopBottomStage =
  | 'deep_bottom'
  | 'accumulation'
  | 'balanced'
  | 'distribution'
  | 'top_alert';

export interface PricePositionZone {
  id: 'deep_bottom' | 'accumulation' | 'balanced' | 'distribution' | 'top_alert';
  label: string;
  actionLabel: string;
  minPrice: number;
  maxPrice: number;
  rangeText: string;
  targetTotalPct: number; // Recommended cumulative position % in this zone (0..100)
  stepActionPct: number; // +add or -trim delta vs neutral anchor
  isCurrent: boolean;
  tone: 'buy_strong' | 'buy' | 'hold' | 'trim' | 'sell';
  note: string;
}

export interface TopBottomTechnicals {
  barsUsed: number;
  ma5: number;
  ma10: number;
  ma20: number;
  ma60: number | null;
  bias20Pct: number;
  bias60Pct: number | null;
  rsi14: number;
  bollUpper: number;
  bollMid: number;
  bollLower: number;
  bollPercentB: number; // 0 = lower band, 1 = upper band
  macdDif: number;
  macdDea: number;
  macdHist: number;
  macdSignal: 'golden_turn' | 'bull_expand' | 'death_turn' | 'bear_expand';
  macdSignalLabel: string;
  atr14: number;
  rangeLow: number;
  rangeHigh: number;
  pricePercentile: number; // 0..100 within lookback window
  volMa5Yi: number;
  volMa20Yi: number;
  volRatioToday: number; // today turnover / 20-day avg turnover
  volRatio5v20: number; // 5-day avg turnover / 20-day avg turnover
  vwap20: number; // 20-day volume-weighted average price anchor
  obvDivergence: 'bull_div' | 'bear_div' | 'aligned_up' | 'aligned_down' | 'neutral';
  obvDivergenceLabel: string;
  volumePriceState:
    | 'vol_up'
    | 'shrink_up'
    | 'vol_stall'
    | 'vol_down'
    | 'shrink_down'
    | 'balanced';
  volumePriceLabel: string;
  volumePriceRiskScore: number; // 0 (底部承接/地量企稳) .. 100 (高位放量滞涨/顶背离)
}

export interface IndexTopBottomAnalysis {
  thscode: string;
  name: string;
  shortName: string;
  lastPrice: number;
  pctChange: number;
  stage: TopBottomStage;
  stageLabel: string;
  riskPositionScore: number; // 0 (极度低估底部) .. 100 (极度过热顶部)
  opportunityScore: number; // 100 - riskPositionScore
  suggestedPositionPct: number;
  suggestedPositionBand: string;
  bottomAnchor: number;
  topAnchor: number;
  technicals: TopBottomTechnicals;
  signals: {
    name: string;
    reading: string;
    bias: 'bottom' | 'neutral' | 'top';
  }[];
  zones: PricePositionZone[];
  historySeries: {
    date: string;
    close: number;
    ma20: number | null;
    ma60: number | null;
    bollUpper: number | null;
    bollLower: number | null;
    turnoverYi: number;
    volMa20Yi: number | null;
    isUp: boolean;
  }[];
  verdict: string;
}

export interface TopBottomPayload {
  tradeDate: string;
  primaryIndexCode: string;
  overallStage: TopBottomStage;
  overallStageLabel: string;
  overallRiskScore: number; // 0..100 (higher = nearer top)
  recommendedTotalPositionPct: number;
  recommendedTotalPositionBand: string;
  overallVolumeRatio: number;
  overallVolumeLabel: string;
  summary: string;
  indices: IndexTopBottomAnalysis[];
}

export interface SignalBacktestHorizon {
  horizonDays: 3 | 5 | 10;
  sampleCount: number;
  winRatePct: number;
  avgReturnPct: number;
  maxDrawdownPct: number;
}

export interface SignalBacktestStat {
  id:
    | 'low_zone'
    | 'high_zone'
    | 'low_vol'
    | 'high_vol'
    | 'obv_bull_div'
    | 'obv_bear_div'
    | 'oversold_rsi'
    | 'overbought_rsi';
  label: string;
  ruleText: string;
  isActiveToday: boolean;
  sampleCount: number; // T+5 sample count across lookback window
  winRate5dPct: number;
  avgReturn5dPct: number;
  maxDrawdown5dPct: number;
  horizons: SignalBacktestHorizon[];
  reliabilityLabel: '样本充足' | '参考有限' | '样本较少';
}

export interface SignalBacktestSummary {
  scopeLabel: string;
  lookbackBars: number;
  evaluatedPoints: number;
  activeSignals: string[];
  stats: SignalBacktestStat[];
  note: string;
}

export interface StyleSpreadPair {
  id: 'large_vs_small' | 'value_vs_growth' | 'star_vs_bluechip';
  label: string;
  leftName: string;
  rightName: string;
  spread5dPct: number;
  spread20dPct: number;
  winner5d: string;
  winner20d: string;
  series20d: { date: string; spreadPct: number }[];
}

export interface CrossIndexConsensus {
  totalIndices: number;
  lowZoneCount: number;
  midZoneCount: number;
  highZoneCount: number;
  bullDivCount: number;
  bearDivCount: number;
  lowVolCount: number;
  highVolCount: number;
  consensusLabel: string;
  consensusTone: 'low' | 'neutral' | 'high';
  summary: string;
}

export interface MoneyEffectMetrics {
  score: number; // 0..100
  label: '赚钱效应强' | '结构性赚钱' | '分歧加剧' | '亏钱效应扩散';
  summary: string;
  avgPromotionRatePct: number | null;
  boardPromotions: { boardLevel: string; stockCount: number; promotionRatePct: number | null }[];
  ladderContinuations: { step: string; prevCount: number; currCount: number; ratePct: number | null }[];
  downUpRatio: number;
  deepBreakCount: number;
  deepBreakPct: number;
  bigLossCount: number;
  brokenRatePct: number;
  avgDrawdownPct: number;
}

export interface SectorContinuityItem {
  name: string;
  consecutiveDays: number;
  prevRank: number | null;
  rankDelta: number | null; // positive = moved up
  tag: '持续主线' | '新晋升温' | '震荡延续' | '首次入榜';
}

export interface YesterdayReview {
  prevTradeDate: string;
  prevBias: string;
  prevShClose: number;
  currShClose: number;
  actualShPct: number;
  prevSupport: number;
  prevResistance: number;
  rangeStatus: '上沿上方' | '区间内震荡' | '下沿下方';
  directionStatus: '方向命中' | '震荡符合' | '出现偏差';
  reviewScore: number; // 0..100
  topSectorsAvgPct: number | null;
  summary: string;
}

export interface LimitDownStock {
  thscode: string;
  name: string;
  lastPrice: number;
  pctChange: number;
  continueDays: number;
  continueText: string;
  openTimes: number;
  turnoverYi: number;
  turnoverRatioPct: number;
  reason: string;
}

export interface SectorRotationItem {
  thscode: string;
  name: string;
  score: number;
  pctChange: number;
  turnoverYi: number;
  turnoverSharePct: number; // sector turnover / total market turnover * 100
  crowdingLevel: '过热拥挤' | '活跃放量' | '正常' | '低迷';
  relMomentum5dPct: number; // 5D return minus SH 5D return
  relMomentum20dPct: number; // 20D return minus SH 20D return
  percentile60d: number; // 0..100 within available sector history (or intraday fallback)
  hasHistory: boolean;
  quadrant: 'leading' | 'improving' | 'weakening' | 'lagging';
  quadrantLabel: '趋势领涨' | '低位启动' | '高位拥挤' | '走弱滞后';
}

export interface SectorRotationSummary {
  items: SectorRotationItem[];
  historyCount: number;
  leadingCount: number;
  improvingCount: number;
  weakeningCount: number;
  laggingCount: number;
  crowdedSectors: string[];
  summary: string;
}

export interface SmartMoneySectorItem {
  name: string;
  orgNetWan: number;
  hotMoneyNetWan: number;
  totalNetWan: number;
  stockCount: number;
  consensusLabel: '机构游资共振' | '机构主导' | '游资主导' | '资金分歧' | '双双净卖' | '单边净卖';
}

export interface SmartMoneySummary {
  totalOrgNetWan: number;
  totalHotMoneyNetWan: number;
  totalLhbNetWan: number;
  overallLabel: '机构游资共振' | '机构主导流入' | '游资主导博弈' | '机构游资分歧' | '资金净流出偏空';
  summary: string;
  topSectors: SmartMoneySectorItem[];
}

export interface LimitDownStructure {
  totalCount: number;
  sampleCount: number;
  consecutiveCount: number; // continueDays >= 2
  bigDropCount: number; // pctChange <= -9.5%
  highBoardCrashCount: number; // stocks that were multi-board yesterday or tagged high-board/consecutive crash
  maxConsecutiveDays: number;
  pressureLevel: 'mild' | 'caution' | 'severe';
  pressureLabel: '抛压可控' | '局部退潮' | '恐慌杀跌';
  summary: string;
  sampleStocks: LimitDownStock[];
}

export interface EmotionCycleMetrics {
  phase: 'ice_start' | 'main_rise' | 'climax_diverge' | 'ebb_tide' | 'chaos';
  phaseLabel: '冰点启动' | '主升发酵' | '高潮分歧' | '退潮期' | '混沌震荡';
  summary: string;
  hasYesterdayPremium: boolean;
  yesterdayLimitUpCount: number;
  matchedLimitUpCount: number;
  avgOpenPremiumPct: number | null;
  avgClosePremiumPct: number | null;
  brokenBigDropRatePct: number | null;
  yesterdayBreakCount: number;
  limitBreakNextAvgPct: number | null;
}

export interface TrendRiskSwitch {
  mode: 'tailwind' | 'choppy' | 'defense';
  modeLabel: '趋势顺风' | '震荡摩擦' | '破位防守';
  totalIndices: number;
  aboveMa20Count: number;
  aboveMa60Count: number;
  avgAtrPct: number; // avg ATR14 / close * 100
  avgDrawdownFrom60dHighPct: number;
  volatilityLabel: '低波平稳' | '中波常态' | '高波放大';
  riskCapPositionPct: number; // max suggested ceiling under current trend & vol regime
  drawdownWarningPct: number; // single-swing portfolio warning threshold
  guidance: string;
  indexFlags: {
    thscode: string;
    shortName: string;
    aboveMa20: boolean;
    aboveMa60: boolean;
    atrPct: number;
    drawdownFrom60dHighPct: number;
  }[];
}

export interface DailyHistorySnapshot {
  tradeDate: string;
  savedAt: string;
  shClose: number;
  shSupport: number;
  shResistance: number;
  overallBias: string;
  sentimentScore: number;
  sentimentLabel: string;
  topSectors: { name: string; score: number; pctChange: number; turnoverSharePct?: number }[];
  limitUpSnapshot?: { thscode: string; name: string; lastPrice: number; continueDays: number }[];
  limitBreakSnapshot?: { thscode: string; name: string; lastPrice: number }[];
}

export interface UnifiedPositionModel {
  band: string;
  centerPct: number;
  emotionAnchorPct: number;
  emotionBand: string;
  valuationAnchorPct: number;
  valuationBand: string;
  riskCapPct: number;
  analogTiltPct: number;
  cappedByRisk: boolean;
  formulaNote: string;
}

export interface ExecutiveDecisionSignal {
  signal: 'attack' | 'selective' | 'balance' | 'defense';
  signalLabel: '积极进攻' | '轻指数重主线' | '谨慎轮动' | '防守观望';
  effectivePositionBand: string;
  positionModel?: UnifiedPositionModel;
  hasConflict: boolean;
  conflictTitle: string | null;
  coreThesis: string;
  focusDirections: string[];
  cautionDirections: string[];
  actionRules: {
    stage: string;
    detail: string;
  }[];
}

export interface MoneyFlowSlopeItem {
  thscode: string;
  name: string;
  score: number;
  pctChange: number;
  turnoverYi: number;
  flow3dYi: number;
  flow5dYi: number;
  flowSlopePct: number; // OLS slope of 5-day cumulative CLV money flow normalized by avg daily turnover (%/day)
  intensity3dPct: number; // 3-day flow / avg daily turnover * 100
  consecutiveInflowDays: number;
  consecutiveOutflowDays: number;
  lhbNetWan: number;
  signal: 'accelerating' | 'steady_inflow' | 'one_day_pulse' | 'steady_outflow' | 'neutral';
  signalLabel: '加速建仓' | '连续流入' | '脉冲一日游' | '持续流出' | '震荡平衡';
  hasHistory: boolean;
}

export interface MoneyFlowSlopeSummary {
  historyCount: number;
  items: MoneyFlowSlopeItem[];
  topInflow: MoneyFlowSlopeItem[];
  pulseRisks: MoneyFlowSlopeItem[];
  outflowRisks: MoneyFlowSlopeItem[];
  summary: string;
}

export interface LeaderDivergenceItem {
  thscode: string;
  name: string;
  sectorScore: number;
  sectorPctChange: number;
  sector5dRelPct: number | null;
  leaderCount: number;
  firstBoardCount: number;
  maxBoardHeight: number;
  avgOpenTimes: number;
  brokenCount: number;
  limitDownCount: number;
  leaderAvgPct: number | null;
  leaderNames: string[];
  status: 'resonance' | 'leader_divergence' | 'catch_up_opportunity' | 'broad_weak' | 'neutral';
  statusLabel: '主升共振' | '龙头背离预警' | '低位补涨雷达' | '同步退潮' | '分化观察';
  note: string;
}

export interface LeaderDivergenceSummary {
  resonanceCount: number;
  divergenceCount: number;
  catchUpCount: number;
  weakCount: number;
  items: LeaderDivergenceItem[];
  summary: string;
}

export interface HistoricalAnalogHorizon {
  horizonDays: 1 | 3 | 5;
  sampleCount: number;
  winRatePct: number;
  avgReturnPct: number;
  medianReturnPct: number;
  maxGainPct: number;
  maxLossPct: number;
}

export interface HistoricalAnalogMatch {
  date: string;
  similarityPct: number;
  r1Pct: number;
  r5Pct: number;
  volRatio: number;
  next1dPct: number;
  next3dPct: number;
  next5dPct: number;
}

export interface HistoricalAnalogSummary {
  indexCode: string;
  indexName: string;
  lookbackBars: number;
  candidateCount: number;
  matchCount: number;
  bias: 'bull' | 'neutral' | 'bear';
  biasLabel: '历史偏多占优' | '历史中性拉锯' | '历史偏弱防守';
  horizons: HistoricalAnalogHorizon[];
  matches: HistoricalAnalogMatch[];
  summary: string;
}

export type StyleRatioStage =
  | 'extreme_growth_bottom'
  | 'growth_low'
  | 'balanced'
  | 'growth_high'
  | 'extreme_growth_top';

export interface StyleRatioPoint {
  date: string;
  ratio: number;
  ma60: number | null;
  mean: number;
  upper1Sd: number;
  lower1Sd: number;
  upper2Sd: number;
  lower2Sd: number;
  growthClose: number;
  dividendClose: number;
}

export interface StyleRatioForwardStat {
  horizonDays: number;
  sampleCount: number;
  clusterCount: number;
  ratioUpWinRatePct: number; // % of times ChiNext outperformed Dividend Low-Vol
  avgRatioChangePct: number;
  avgGrowthReturnPct: number;
  avgDividendReturnPct: number;
}

export interface GrowthDividendRatioSummary {
  growthCode: string;
  growthName: string;
  dividendCode: string;
  dividendName: string;
  latestDate: string;
  latestGrowthClose: number;
  latestDividendClose: number;
  currentRatio: number;
  change1dPct: number;
  change20dPct: number;
  change60dPct: number;
  percentileAll: number; // 0..100 over lookbackDays
  percentile250d: number;
  percentile60d: number;
  zScoreAll: number;
  meanRatio: number;
  stdRatio: number;
  ma60: number | null;
  highRatio: number;
  highDate: string;
  lowRatio: number;
  lowDate: string;
  lookbackDays: number;
  startDate: string;
  stage: StyleRatioStage;
  stageLabel: string;
  predictionLabel: string;
  zoneKey: 'low' | 'mid' | 'high';
  zoneLabel: string;
  summary: string;
  actionHint: string;
  forwardStats: StyleRatioForwardStat[];
  series: StyleRatioPoint[];
}

export type BottomIndicatorStatus = 'met' | 'partial' | 'unmet' | 'unavailable';

export interface BottomChecklistItem {
  id: string;
  category: '趋势' | '量能' | '估值' | '风格' | '情绪' | '杠杆' | '资金';
  name: string;
  historicalRule: string;
  currentReading: string;
  status: BottomIndicatorStatus;
  statusLabel: '已满足' | '部分满足' | '未满足' | '待接入';
  weight: number;
  progressPct: number;
  detail: string;
  sourceNote: string;
}

export interface HistoricalBottomCase {
  period: string;
  indexLow: string;
  drawdownPct: string;
  keyTraits: string;
  ignitionSignal: string;
}

export interface BullMainlineItem {
  id: string;
  rank: number;
  name: string;
  category: '科技成长' | '自主可控' | '高端制造' | '红利底仓' | '政策顺周期' | '医药消费';
  convictionScore: number;
  stageLabel: '核心长主线' | '高弹性主线' | '底部反转备选' | '压舱石底仓';
  thesis: string;
  catalysts: string;
  confirmationMetric: string;
  riskTrigger: string;
  linkedSectors: string[];
}

export interface WeeklyBullMainlinePlan {
  weekKey: string;
  lockedAt: string;
  lockExpiresAt: string;
  validDays: number;
  isLocked: boolean;
  lockNote: string;
  regimeSummary: string;
  mainlines: BullMainlineItem[];
}

export interface BottomChecklistPayload {
  tradeDate: string;
  metCount: number;
  partialCount: number;
  unmetCount: number;
  totalEvaluated: number;
  maturityPct: number;
  stageLabel: '大底左侧蓄势' | '磨底验证中' | '结构震荡' | '偏热非底部';
  summary: string;
  metSummary: string;
  missingSummary: string;
  marginBalanceYi?: number | null;
  marginRatioPct?: number | null;
  marginNetBuyYi?: number | null;
  marginDate?: string | null;
  indicators: BottomChecklistItem[];
  historicalCases: HistoricalBottomCase[];
  weeklyMainlines: WeeklyBullMainlinePlan;
}

export interface FuturesMemberItem {
  companyName: string;
  longPosition: number;
  longChange: number;
  shortPosition: number;
  shortChange: number;
  netPosition: number;
  netChange: number;
  threeDayNetChange: number | null;
  fiveDayNetChange: number | null;
  dayMood: number | null;
}

export interface FuturesVarietySummary {
  varietyCode: 'IF' | 'IH' | 'IC' | 'IM';
  varietyName: string;
  indexName: string;
  date: string;
  volume: number;
  volumeChange: number;
  longPosition: number;
  longChange: number;
  shortPosition: number;
  shortChange: number;
  netPosition: number;
  netChange: number;
  mainClosePrice: number | null;
  mainChangePct: number | null;
  topLongMembers: FuturesMemberItem[];
  topShortMembers: FuturesMemberItem[];
}

export interface InstitutionalFuturesPayload {
  tradeDate: string;
  dataSource: 'fuyao_live' | 'unavailable';
  dataSourceNote: string;
  totalLong: number;
  totalLongChange: number;
  totalShort: number;
  totalShortChange: number;
  totalNet: number;
  totalNetChange: number;
  biasLabel: '机构净偏多' | '空头回补偏暖' | '多空均衡' | '空头加码偏谨慎' | '暂无实盘数据';
  summary: string;
  varieties: FuturesVarietySummary[];
}

export interface EntityCapitalFlowItem {
  code: string;
  name: string;
  pctChange: number;
  mainNetYi: number; // 超大单 + 大单
  mainRatioPct: number | null;
  superBigNetYi: number | null; // 超大单（机构/超级主力）
  bigNetYi: number | null; // 大单（大户）
  midNetYi: number | null; // 中单
  smallNetYi: number | null; // 小单（散户）
  smallRatioPct: number | null;
  orgParticipatePct?: number | null;
  primeCost?: number | null;
  primeCost20d?: number | null;
  tag: 'big_money' | 'retail_inflow' | 'mixed';
}

export interface MarketCapitalFlowPayload {
  tradeDate: string;
  dataSource: 'eastmoney_live' | 'fuyao_lhb_only' | 'unavailable';
  dataSourceNote: string;
  marketTiers: {
    orgLhbNetYi: number;
    hotMoneyLhbNetYi: number;
    superBigNetYi: number; // 两市超大单（上证+深成）
    bigNetYi: number; // 两市大单
    mainNetYi: number; // 两市主力 = 超大+大单
    midNetYi: number; // 两市中单
    smallNetYi: number; // 两市小单（散户）
    shMainNetYi: number;
    szMainNetYi: number;
    cybMainNetYi: number;
    kc50MainNetYi: number;
    label: '主力机构主导流入' | '大额温和回流' | '散户接盘警惕' | '多方分歧流出' | '仅龙虎榜可得';
    summary: string;
  };
  bigMoneySectors: EntityCapitalFlowItem[];
  retailInflowSectors: EntityCapitalFlowItem[];
  bigMoneyStocks: EntityCapitalFlowItem[];
  retailInflowStocks: EntityCapitalFlowItem[];
}

export interface TradePlanAllocation {
  totalBand: string;
  centerPct: number;
  riskCapPct: number;
  basePositionPct: number;
  tacticalPct: number;
  cashPct: number;
  singleStockMaxPct: number;
  singleSectorMaxPct: number;
  entryRhythm: string;
  formulaNote: string;
}

export interface TradePlanSampleStock {
  code: string;
  name: string;
  pctChange: number | null;
  tag: string;
  stockKind: '趋势中军' | '连板分歧' | '防守红利';
  note: string;
}

export interface TradePlanPick {
  rank: number;
  role: '主线核心' | '低位补涨' | '防守对冲';
  sectorName: string;
  sectorScore: number;
  targetWeightPct: number;
  suggestedStyle: string;
  entryCondition: string;
  invalidCondition: string;
  takeProfitLowPct: number;
  takeProfitHighPct: number;
  takeProfitPctText: string;
  stopLossPct: number;
  stopLossPctText: string;
  riskRewardRatio: string;
  holdingPeriod: string;
  pulseRiskFlag: boolean;
  logicSummary: string;
  logicTags: string[];
  sampleStocks: TradePlanSampleStock[];
}

export interface TradePlanRuleItem {
  trigger: string;
  action: string;
  basis: string;
}

export interface TradePlanAvoidItem {
  name: string;
  kind: '板块' | '个股';
  reason: string;
}

export interface TradePlanLogicPillar {
  dimension: string;
  verdict: string;
  tone: 'bull' | 'neutral' | 'bear';
  detail: string;
}

export interface TradePlanScenario {
  openType: '高开一致性' | '平开良性震荡' | '低开分歧承压';
  trigger: string;
  execution: string;
  positionAction: string;
}

export interface TradePlanHoldingCycle {
  label: '1–3 日超短博弈' | '3–8 日波段轮动' | '1–4 周趋势主线' | '分批左侧潜伏';
  rangeDaysText: string;
  regimeReason: string;
  recheckTiming: string;
}

export interface TradePlanPayload {
  tradeDate: string;
  nextSessionHint: string;
  actionStance: '积极进攻' | '轻指数重主线' | '分批试错' | '防守控仓';
  stanceSummary: string;
  allocation: TradePlanAllocation;
  holdingCycle: TradePlanHoldingCycle;
  expectedGainPct: number;
  maxStopLossPct: number;
  portfolioRiskReward: string;
  executionCostsNote: string;
  tPlusOneRules: string[];
  picks: TradePlanPick[];
  avoidList: TradePlanAvoidItem[];
  takeProfitRules: TradePlanRuleItem[];
  stopLossRules: TradePlanRuleItem[];
  logicPillars: TradePlanLogicPillar[];
  nextDayScenarios: TradePlanScenario[];
  complianceNotice: string;
}

export interface TradePlanHistoryPickSnapshot {
  sectorName: string;
  role: '主线核心' | '低位补涨' | '防守对冲';
  targetWeightPct: number;
  stopLossPct: number;
  takeProfitLowPct: number;
  takeProfitHighPct: number;
}

export interface TradePlanHistoryEvaluation {
  evalTradeDate: string;
  shReturnPct: number;
  weightedPickReturnPct: number;
  avgAvoidReturnPct: number | null;
  excessVsShPct: number;
  avoidAlphaPct: number | null;
  simulatedNetReturnPct: number; // after centerPct exposure and realistic round-trip costs
  costDeductedPct: number;
  hitStopLoss: boolean;
  hitTakeProfit: boolean;
  verdict: '精准命中' | '跑赢基准' | '震荡持平' | '策略失效';
  sectorDetails: Array<{
    sectorName: string;
    weightPct: number;
    pctChange: number | null;
  }>;
  lesson: string;
}

export interface TradePlanHistoryEntry {
  tradeDate: string;
  savedAt: string;
  actionStance: TradePlanPayload['actionStance'];
  centerPct: number;
  riskCapPct: number;
  shClose: number;
  holdingCycleLabel: string;
  picks: TradePlanHistoryPickSnapshot[];
  avoidSectors: string[];
  status: 'evaluated' | 'pending';
  evaluation: TradePlanHistoryEvaluation | null;
}

export interface TradePlanHistorySummary {
  totalRecorded: number;
  evaluatedCount: number;
  pendingCount: number;
  sectorWinRatePct: number | null; // % evaluated days with weightedPickReturnPct > 0
  beatShRatePct: number | null; // % evaluated days where simulatedNetReturnPct >= shReturnPct
  avoidEffectiveRatePct: number | null; // % where picks outperformed avoided sectors
  cumulativePlanPct: number;
  cumulativeShPct: number;
  excessCumulativePct: number;
  maxDrawdownPct: number;
  avgPickReturnPct: number | null;
  avgAvoidReturnPct: number | null;
  entries: TradePlanHistoryEntry[]; // newest first
}

export type EtfProfileKey = 'allweather' | 'balanced' | 'growth';

export type EtfAssetBucket = 'core' | 'growth' | 'dividend' | 'sector' | 'safe' | 'bond' | 'global';

export interface EtfMeta {
  secid: string;
  code: string;
  name: string;
  shortName: string;
  bucket: EtfAssetBucket;
  bucketLabel: string;
  poolTag?: 'macro' | 'satellite' | 'bond';
  isQdii?: boolean;
  isT0?: boolean;
}

export interface EtfQdiiPremium {
  code: string;
  name: string;
  close: number;
  nav: number;
  navDate: string;
  premiumPct: number;
  subscribeStatus: string;
  redeemStatus: string;
  riskLevel: 'normal' | 'caution' | 'high_risk';
  isBlockedHighPremium: boolean;
  alternativeHint: string | null;
  source?: 'fuyao_live' | 'eastmoney_fallback';
}

export interface EtfDriftMonitor {
  rolling60dSharpe: number;
  rolling120dSharpe: number;
  rolling60dDdPct: number;
  rolling120dDdPct: number;
  histSharpeP25: number;
  histSharpeMedian: number;
  histDdP75Pct: number;
  status: 'healthy' | 'watch' | 'drift_alert';
  statusLabel: '状态健康' | '波动关注' | '参数偏离预警';
  diagnosis: string;
}

export interface EtfAssetSignal {
  code: string;
  name: string;
  shortName: string;
  bucket: EtfAssetBucket;
  bucketLabel: string;
  poolTag: 'macro' | 'satellite' | 'bond';
  isQdii: boolean;
  isT0: boolean;
  availableFrom: string;
  close: number;
  pct1d: number;
  ret20dPct: number;
  ret60dPct: number;
  r2: number;
  annSlopePct: number;
  score: number;
  vol20dPct: number;
  rsi14: number;
  ma20: number;
  maTrend: number;
  biasMa20Pct: number;
  trendPass: boolean;
  coolPass: boolean;
  eligible: boolean;
  filterReason: string;
  prevWeightPct: number;
  targetWeightPct: number;
  deltaWeightPct: number;
  action: '买入' | '加仓' | '继续持有' | '减仓' | '卖出换出' | '观望';
  stopLossPrice: number;
  trailingRule: string;
  entryPriceHint: string;
  qdiiPremiumPct?: number | null;
  qdiiNavDate?: string | null;
  qdiiSubscribeStatus?: string | null;
  qdiiRiskLevel?: 'normal' | 'caution' | 'high_risk' | null;
  qdiiAlternativeHint?: string | null;
}

export interface EtfYearlyReturn {
  year: string;
  strategyPct: number;
  benchmarkPct: number;
  excessPct: number;
}

export interface EtfMonthlyReturn {
  month: string; // e.g. '2026-01'
  label: string; // e.g. '01月'
  strategyPct: number;
  benchmarkPct: number;
  excessPct: number;
  topHolding: string;
}

export interface EtfEquityPoint {
  date: string;
  strategyNav: number;
  benchmarkNav: number;
  drawdownPct: number;
  riskWeightPct?: number;
  bondWeightPct?: number;
}

export interface EtfTradeRecord {
  code: string;
  name: string;
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  holdingDays: number;
  netReturnPct: number;
  exitReason: '移动止损' | '动量轮换' | '趋势破位';
}

export interface EtfBacktestMetrics {
  startDate: string;
  endDate: string;
  tradingDays: number;
  years: number;
  cagrPct: number;
  totalReturnPct: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  calmarRatio: number;
  tradeCount: number;
  winCount: number;
  winRatePct: number;
  profitFactor: number;
  avgHoldingDays: number;
  avgAnnualTurnover: number; // one-way annual turnover multiple (e.g., 22.5x)
  totalCostPct: number;
  execModeLabel: string;
  closeFillCagrPct: number;
  closeFillMaxDdPct: number;
  highCostCagrPct: number; // stress-tested at 0.20% round-trip cost
  benchmarkCagrPct: number;
  benchmarkTotalPct: number;
  benchmarkMaxDrawdownPct: number;
  excessCagrPct: number;
  oosFirstHalfCagrPct: number;
  oosSecondHalfCagrPct: number;
  oosFirstHalfDdPct: number;
  oosSecondHalfDdPct: number;
  seg2015_2018CagrPct: number | null;
  seg2019_2022CagrPct: number | null;
  seg2023_2025CagrPct: number | null;
  focusYear: string; // e.g. '2026'
  focusYearPct: number;
  focusYearBenchPct: number;
  positiveYearsCount: number;
  yearlyReturns: EtfYearlyReturn[];
  monthlyFocusYear: EtfMonthlyReturn[];
}

export interface EtfStrategyResult {
  key: EtfProfileKey;
  label: string;
  tagline: string;
  paramsSummary: string;
  rebalanceDate: string;
  nextRebalanceHint: string;
  regimeStatus: '风险进攻' | '均衡配置' | '防守避险';
  summary: string;
  costNote: string;
  metrics: EtfBacktestMetrics;
  driftMonitor: EtfDriftMonitor;
  activeActions: EtfAssetSignal[]; // held or target > 0 or selling
  universeTable: EtfAssetSignal[]; // all 17 ETFs sorted by score (bonds tagged cleanly)
  equityCurve: EtfEquityPoint[]; // downsampled cleanly (~180 points)
  recentTrades: EtfTradeRecord[];
}

export interface EtfQuantPayload {
  tradeDate: string;
  dataSource: 'fuyao_live' | 'eastmoney_live' | 'cached_local' | 'unavailable';
  dataSourceNote: string;
  universeCount: number;
  riskUniverseCount: number;
  bondUniverseCount: number;
  commonStartDate: string;
  commonEndDate: string;
  commonDays: number;
  defaultProfile: EtfProfileKey;
  frontierAuditNote: string;
  qdiiPremiums: EtfQdiiPremium[];
  profiles: Record<EtfProfileKey, EtfStrategyResult>;
  complianceNotice: string;
}

export type StockProfileKey = 'defensive' | 'balanced' | 'growth';

export interface StockUniverseMeta {
  code: string;
  name: string;
  sector: string;
  styleTag: 'dividend' | 'quality' | 'cyclical' | 'growth' | 'tech' | 'bond';
  isBond?: boolean;
  isSecularDragger?: boolean; // intentionally included classic drawdown/loser stock to reduce cherry-picking bias
}

export interface StockFactorRanks {
  ivol20: number;
  negMax20: number;
  intradayRev20: number;
  residRev20: number;
  negMa60: number;
  pvCorr20: number;
  amtCv20: number;
}

export interface FactorIcSummary {
  key: string;
  label: string;
  category: '波动/反彩票' | '反转/均值回归' | '量价/换手' | '规模/流动性';
  rankIcPct: number;
  icir: number;
  isIcPct: number;
  oosIcPct: number;
  small40IcPct: number;
  longShortAnnPct: number;
  weightBalancedPct: number;
  weightGrowthPct: number;
}

export interface FullMarketSnapshotSummary {
  liveTotalCount: number;
  sampledBacktestCount: number;
  sampleRule: string;
  capOver1000Yi: number;
  cap300To1000Yi: number;
  cap100To300Yi: number;
  cap50To100Yi: number;
  capUnder50Yi: number;
  boardCounts: Record<string, number>;
  medianDailyAmtYi: number;
  universeAvgRet2025Pct: number;
  universeAvgRet2026Pct: number;
  universeMedianRet2026Pct: number;
  noSmallCapAblationCagrPct: number;
  noSmallCapAblationDdPct: number;
  pureUnhedgedCagrPct: number;
  pureUnhedgedDdPct: number;
  goldHedgeDefCagrPct: number;
  goldHedgeDefDdPct: number;
  goldHedgeGrwCagrPct: number;
  goldHedgeGrwDdPct: number;
  legacy56Note: string;
}

export interface StockAssetSignal {
  code: string;
  name: string;
  sector: string;
  styleTag: StockUniverseMeta['styleTag'];
  isBond?: boolean;
  board?: string;
  mktcapYi?: number;
  pe?: number;
  pb?: number;
  amt20Yi?: number;
  factorRanks?: StockFactorRanks;
  close: number;
  pctChange1d: number;
  ret20dPct: number;
  ret60dPct: number;
  olsMomentumPct: number;
  rSquared: number;
  compositeScore: number;
  annVolPct: number;
  ma60: number;
  aboveMa60: boolean;
  limitPct: number;
  status: '入选持仓' | '趋势合格' | '均线下方' | '新股观察' | '国债防御' | '停牌';
  action: '买入' | '加仓' | '减仓' | '卖出换出' | '持有不动' | '观察';
  currentWeightPct: number;
  targetWeightPct: number;
  deltaWeightPct: number;
  reason: string;
}

export interface StockTradeRecord {
  entryDate: string;
  exitDate: string;
  code: string;
  name: string;
  sector: string;
  holdingDays: number;
  returnPct: number;
  exitReason: string;
}

export interface StockBacktestMetrics {
  startDate: string;
  endDate: string;
  tradingDays: number;
  years: number;
  cagrPct: number;
  highCostCagrPct: number; // 0.40% RT stress test
  cashOnlyCagrPct: number; // comparison with 0% idle cash instead of Treasury Bond ETF shield
  cashOnlyMaxDdPct: number;
  totalReturnPct: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  calmarRatio: number;
  phaseAvgCagrPct: number;
  phaseAvgMaxDdPct: number;
  phaseWorstMaxDdPct: number;
  phaseCount: number;
  tradeCount: number;
  winCount: number;
  winRatePct: number;
  profitFactor: number;
  avgHoldingDays: number;
  avgAnnualTurnover: number;
  totalCostPct: number;
  blockedLimitUpCount: number;
  blockedLimitDownCount: number;
  blockedT1Count: number;
  blockedSuspendedCount: number;
  benchmarkCagrPct: number;
  benchmarkTotalPct: number;
  benchmarkMaxDrawdownPct: number;
  excessCagrPct: number;
  isFirstHalfCagrPct: number;
  oosSecondHalfCagrPct: number;
  isFirstHalfDdPct: number;
  oosSecondHalfDdPct: number;
  focusYear: string;
  focusYearPct: number;
  focusYearH1Pct: number;
  focusYearH2Pct: number;
  focusYearBenchPct: number;
  positiveYearsCount: number;
  yearlyReturns: EtfYearlyReturn[];
  monthlyFocusYear: EtfMonthlyReturn[];
}

export interface StockStrategyResult {
  key: StockProfileKey;
  label: string;
  tagline: string;
  paramsSummary: string;
  rebalanceDate: string;
  nextRebalanceHint: string;
  regimeStatus: '风险进攻' | '均衡配置' | '防守避险';
  equityExposurePct: number;
  bondExposurePct: number;
  breadthAboveMa60Pct: number;
  summary: string;
  costNote: string;
  metrics: StockBacktestMetrics;
  activeActions: StockAssetSignal[];
  universeTable: StockAssetSignal[];
  equityCurve: EtfEquityPoint[];
  recentTrades: StockTradeRecord[];
}

export interface StockQuantPayload {
  tradeDate: string;
  dataSource: 'fuyao_live' | 'tencent_live' | 'cached_local' | 'unavailable';
  dataSourceNote: string;
  engineMode?: 'full_market_multifactor' | 'core56_legacy';
  liveUniverseCount?: number;
  stockUniverseCount: number;
  bondUniverseCount: number;
  commonStartDate: string;
  commonEndDate: string;
  commonDays: number;
  defaultProfile: StockProfileKey;
  researchLimitsNote: string;
  factorIcTable?: FactorIcSummary[];
  fullMarketMeta?: FullMarketSnapshotSummary;
  profiles: Record<StockProfileKey, StockStrategyResult>;
  complianceNotice: string;
}

export interface PortfolioPosition {
  code: string;
  name: string;
  assetType: 'etf' | 'stock';
  shares: number;
  costPrice: number;
  lastPrice: number;
  peakPrice: number;
  entryDate: string;
  note?: string;
}

export interface PortfolioFillRecord {
  id: string;
  date: string;
  code: string;
  name: string;
  side: 'buy' | 'sell';
  shares: number;
  plannedPrice: number;
  actualPrice: number;
  slippageBps: number;
  feeYuan: number;
  note?: string;
}

export interface PortfolioLedger {
  updatedAt: string;
  totalCapital: number;
  monthStartEquity: number;
  positions: PortfolioPosition[];
  fills: PortfolioFillRecord[];
}

export interface PortfolioPositionValued extends PortfolioPosition {
  marketValue: number;
  costValue: number;
  pnlYuan: number;
  pnlPct: number;
  weightPct: number;
  drawdownFromPeakPct: number;
  trailingStopPrice: number;
  stopTriggered: boolean;
}

export interface PortfolioOrderSuggestion {
  code: string;
  name: string;
  action: '买入' | '加仓' | '减仓' | '卖出换出' | '持有不动';
  targetWeightPct: number;
  currentWeightPct: number;
  deltaWeightPct: number;
  refPrice: number;
  deltaShares: number; // rounded to 100-share lots
  estAmountYuan: number;
  qdiiWarning: string | null;
}

export interface PortfolioValuationSummary {
  totalEquity: number;
  holdingsValue: number;
  cashAvailable: number;
  exposurePct: number;
  totalPnlYuan: number;
  totalPnlPct: number;
  monthlyDrawdownPct: number; // negative when below monthStartEquity
  avgSlippageBps: number | null;
  valuedPositions: PortfolioPositionValued[];
  orderSuggestions: PortfolioOrderSuggestion[];
}

export interface RiskGovernanceVote {
  module: string;
  reading: string;
  suggestedCapPct: number;
  tone: 'bull' | 'neutral' | 'bear';
  weight: number;
}

export interface RiskGovernanceSummary {
  unifiedMaxExposurePct: number;
  circuitBreakerLevel: 'normal' | 'caution' | 'halved';
  circuitBreakerLabel: '风控正常' | '黄灯降档' | '红灯熔断减半';
  monthlyDrawdownPct: number;
  baseMaxExposurePct: number;
  reason: string;
  actionChecklist: string[];
  moduleVotes: RiskGovernanceVote[];
}

export interface PeriodicReviewPeriod {
  periodKey: string;
  label: string;
  kind: 'week' | 'month';
  tradeDaysCount: number;
  planReturnPct: number | null;
  shReturnPct: number | null;
  excessPct: number | null;
  etfReturnPct: number | null;
  winRatePct: number | null;
  topHolding: string | null;
  note: string;
}

export interface PeriodicReviewPayload {
  generatedAt: string;
  weekly: PeriodicReviewPeriod[];
  monthly: PeriodicReviewPeriod[];
  driftSummary: {
    profileLabel: string;
    status: EtfDriftMonitor['status'];
    statusLabel: EtfDriftMonitor['statusLabel'];
    diagnosis: string;
    rolling60dSharpe: number;
    rolling120dSharpe: number;
    rolling60dDdPct: number;
  } | null;
}

export interface ApiHealthCheckItem {
  key: string;
  name: string;
  ok: boolean;
  latencyMs: number;
  detail: string;
}

export interface ApiHealthSummary {
  checkedAt: string;
  allOk: boolean;
  okCount: number;
  totalCount: number;
  checks: ApiHealthCheckItem[];
}

export interface DecisionInsightsPayload {
  backtest: SignalBacktestSummary;
  consensus: CrossIndexConsensus;
  styleSpreads: StyleSpreadPair[];
  moneyEffect: MoneyEffectMetrics;
  historyDaysSaved: number;
  sectorContinuity: SectorContinuityItem[];
  droppedSectors: string[];
  yesterdayReview: YesterdayReview | null;
  sectorRotation?: SectorRotationSummary;
  smartMoney?: SmartMoneySummary;
  limitDownStructure?: LimitDownStructure;
  emotionCycle?: EmotionCycleMetrics;
  trendRisk?: TrendRiskSwitch;
  executiveDecision?: ExecutiveDecisionSignal;
  moneyFlowSlopes?: MoneyFlowSlopeSummary;
  leaderDivergence?: LeaderDivergenceSummary;
  historicalAnalogs?: HistoricalAnalogSummary;
  styleRatio?: GrowthDividendRatioSummary;
  bottomChecklist?: BottomChecklistPayload;
  institutionalFutures?: InstitutionalFuturesPayload;
  capitalFlowStructure?: MarketCapitalFlowPayload;
  tradePlan?: TradePlanPayload;
  tradePlanHistory?: TradePlanHistorySummary;
  etfQuant?: EtfQuantPayload;
}

export interface MarketOverviewPayload {
  tradeDate: string;
  updatedAt: string;
  dataSource: 'fuyao_live' | 'cached_snapshot';
  dataSourceNote: string;
  totalTurnoverYi: number;
  indices: IndexRaw[];
  indexSentiments: IndexSentimentScore[];
  marketSentiment: MarketSentimentOverall;
  limitStats: MarketLimitStats;
  ladder: LimitLadderDay[];
  sectors: SectorScore[];
  concepts: ConceptScore[];
  limitUpPool: LimitUpStock[];
  limitDownPool?: LimitDownStock[];
  limitBreakPool: LimitBreakStock[];
  limitBreakSummary: LimitBreakSummary;
  dragonTigerList: DragonTigerStock[];
  hotStocks: HotStock[];
  anomalies: StockAnomalyItem[];
  anomalyKeywords: AnomalyKeywordStat[];
  abnormalMonitors: { thscode: string; name: string; label: string }[];
  forecast: TomorrowForecast;
  topBottom: TopBottomPayload;
  decisionInsights?: DecisionInsightsPayload;
}

export interface DeepAnalysisReport {
  id: string;
  tradeDate: string;
  createdAt: string;
  generatedBy: 'quant_rule' | 'gemini_ai';
  headline: string;
  executiveSummary: string;
  marketDepthAnalysis: string[];
  operationStrategy: {
    positionGuidance: string;
    preferredDirections: string[];
    avoidDirections: string[];
    executionRules: string[];
  };
  sectorHighlights: {
    name: string;
    score: number;
    thesis: string;
    focusStocks: string[];
  }[];
  tomorrowOutlook: {
    bias: string;
    summary: string;
    scenarios: ForecastScenario[];
    keyLevels: string[];
  };
  sentimentConclusion: string;
  briefArticle500: string;
  douyinSummary200?: string;
  dingtalkMarkdown: string;
  wordCount: number;
}

export interface PushLogEntry {
  id: string;
  timestamp: string;
  tradeDate: string;
  status: 'success' | 'error';
  message: string;
  reportTitle: string;
  trigger: 'manual' | 'scheduled_1800';
}

export interface AppSettings {
  dingtalkWebhookConfigured: boolean;
  dingtalkWebhookMasked: string;
  dingtalkKeyword: string;
  includeImagesInPush: boolean;
  publicImageBaseUrl: string;
  cronSecretConfigured: boolean;
  autoScheduleEnabled: boolean;
  scheduleTimeCST: string; // "18:00"
  weekdaysOnly: boolean;
  lastScheduledRunDate: string | null;
  fuyaoConfigured: boolean;
  geminiConfigured: boolean;
  nextRunAtIso: string;
  nextRunLabel: string;
}
