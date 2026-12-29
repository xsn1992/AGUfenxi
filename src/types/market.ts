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
  limitUpPool: LimitUpStock[];
  dragonTigerList: DragonTigerStock[];
  hotStocks: HotStock[];
  abnormalMonitors: { thscode: string; name: string; label: string }[];
  forecast: TomorrowForecast;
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
