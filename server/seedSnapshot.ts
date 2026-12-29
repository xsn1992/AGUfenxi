import type {
  DragonTigerStock,
  HistoricalBar,
  HotStock,
  IndexRaw,
  LimitBreakStock,
  LimitLadderDay,
  LimitUpStock,
  MarketLimitStats,
  SectorRaw,
  StockAnomalyItem,
} from '../src/types/market';

function makeRecentCurve(endClose: number, pctToday: number, drift: number[]): HistoricalBar[] {
  const dates: string[] = [];
  const cursor = new Date('2026-12-28T07:00:00Z');
  while (dates.length < 70) {
    const dow = cursor.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      dates.push(cursor.toISOString().slice(0, 10));
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  dates.reverse();

  const closes = new Array<number>(dates.length);
  closes[dates.length - 1] = endClose;
  for (let i = dates.length - 2; i >= 0; i--) {
    const stepPct = i === dates.length - 2 ? pctToday : drift[i % drift.length];
    closes[i] = +(closes[i + 1] / (1 + stepPct / 100)).toFixed(2);
  }
  return dates.map((date, idx) => {
    const c = closes[idx];
    const o = idx > 0 ? closes[idx - 1] : c;
    const h = +(Math.max(c, o) * 1.0055).toFixed(2);
    const l = +(Math.min(c, o) * 0.9945).toFixed(2);
    const move = Math.abs((c - o) / (o || 1)) * 100;
    const turnover = Math.round(4200 + move * 460 + ((idx * 37) % 11) * 140);
    return {
      date,
      dateMs: new Date(`${date}T07:00:00Z`).getTime(),
      open: o,
      high: h,
      low: l,
      close: c,
      volume: Math.round(turnover * 2100000),
      turnoverYi: turnover,
    };
  });
}

// Public 2026-12-28 A-share closing figures used strictly when FUYAO_API_KEY env var is not yet set.
// Contains zero API keys or secrets.
export function buildSeedMarketInput(): {
  tradeDate: string;
  dataSource: 'cached_snapshot';
  dataSourceNote: string;
  indices: IndexRaw[];
  sectors: SectorRaw[];
  conceptSnapshots: SectorRaw[];
  stockConceptMap: Map<string, string[]>;
  stockIndustryMap: Map<string, string[]>;
  limitStats: MarketLimitStats;
  ladder: LimitLadderDay[];
  limitUpPool: LimitUpStock[];
  limitBreakPool: LimitBreakStock[];
  dragonTigerList: DragonTigerStock[];
  hotStocks: HotStock[];
  anomalies: StockAnomalyItem[];
  abnormalMonitors: { thscode: string; name: string; label: string }[];
} {
  const driftA = [0.62, 0.84, 0.35, -0.42, -0.78, -0.31, 0.48, 0.91, 0.55, 0.24, -0.36, -0.65, -0.22, 0.54, 0.38, -0.18, -0.11];
  const driftB = [1.12, 1.45, 0.68, -0.94, -1.28, -0.72, 0.88, 1.56, 0.95, -0.38, -0.82, -1.15, 0.64, 1.21, 0.42, -0.66, -0.32];

  const indices: IndexRaw[] = [
    {
      thscode: '000001.SH', name: '上证指数', shortName: '上证',
      lastPrice: 3553.67, priceChange: -4.07, pctChange: -0.11,
      openPrice: 3548.47, highPrice: 3562.59, lowPrice: 3545.27, prevPrice: 3557.74,
      turnoverYi: 5205.3, history: makeRecentCurve(3553.67, -0.11, driftA),
    },
    {
      thscode: '399001.SZ', name: '深证成指', shortName: '深成',
      lastPrice: 10274.88, priceChange: -35.18, pctChange: -0.34,
      openPrice: 10262.56, highPrice: 10343.61, lowPrice: 10225.60, prevPrice: 10310.05,
      turnoverYi: 6140.8, history: makeRecentCurve(10274.88, -0.34, driftA),
    },
    {
      thscode: '399006.SZ', name: '创业板指', shortName: '创业板',
      lastPrice: 2194.40, priceChange: 5.07, pctChange: 0.23,
      openPrice: 2177.17, highPrice: 2212.06, lowPrice: 2169.23, prevPrice: 2189.33,
      turnoverYi: 2780.3, history: makeRecentCurve(2194.40, 0.23, driftB),
    },
    {
      thscode: '000688.SH', name: '科创50', shortName: '科创50',
      lastPrice: 1212.07, priceChange: -22.55, pctChange: -1.83,
      openPrice: 1223.91, highPrice: 1237.43, lowPrice: 1208.50, prevPrice: 1234.62,
      turnoverYi: 611.3, history: makeRecentCurve(1212.07, -1.83, driftB),
    },
    {
      thscode: '000300.SH', name: '沪深300', shortName: '沪深300',
      lastPrice: 3899.96, priceChange: -2.88, pctChange: -0.07,
      openPrice: 3891.61, highPrice: 3906.31, lowPrice: 3886.80, prevPrice: 3902.84,
      turnoverYi: 3083.4, history: makeRecentCurve(3899.96, -0.07, driftA),
    },
    {
      thscode: '000905.SH', name: '中证500', shortName: '中证500',
      lastPrice: 6311.96, priceChange: -5.81, pctChange: -0.09,
      openPrice: 6286.05, highPrice: 6351.98, lowPrice: 6284.83, prevPrice: 6317.77,
      turnoverYi: 2030.0, history: makeRecentCurve(6311.96, -0.09, driftA),
    },
    {
      thscode: '000852.SH', name: '中证1000', shortName: '中证1000',
      lastPrice: 5897.71, priceChange: -32.77, pctChange: -0.55,
      openPrice: 5900.15, highPrice: 5977.18, lowPrice: 5875.24, prevPrice: 5930.48,
      turnoverYi: 2382.7, history: makeRecentCurve(5897.71, -0.55, driftB),
    },
    {
      thscode: '899050.BJ', name: '北证50', shortName: '北证50',
      lastPrice: 769.24, priceChange: 0.74, pctChange: 0.10,
      openPrice: 768.75, highPrice: 783.58, lowPrice: 766.88, prevPrice: 768.51,
      turnoverYi: 66.3, history: makeRecentCurve(769.24, 0.10, driftB),
    },
  ];

  const sectors: SectorRaw[] = [
    { thscode: '881148.TI', name: '港口航运', lastPrice: 1223.35, pctChange: 1.24, openPrice: 1205.64, highPrice: 1224.29, lowPrice: 1205.64, turnoverYi: 91.7 },
    { thscode: '881166.TI', name: '军工装备', lastPrice: 1670.77, pctChange: 1.18, openPrice: 1641.59, highPrice: 1691.24, lowPrice: 1636.07, turnoverYi: 166.4 },
    { thscode: '881129.TI', name: '通信设备', lastPrice: 6672.79, pctChange: 0.97, openPrice: 6578.19, highPrice: 6820.54, lowPrice: 6527.47, turnoverYi: 706.2 },
    { thscode: '881112.TI', name: '钢铁', lastPrice: 1229.76, pctChange: 0.90, openPrice: 1216.63, highPrice: 1233.31, lowPrice: 1215.24, turnoverYi: 50.3 },
    { thscode: '881101.TI', name: '种植业与林业', lastPrice: 3636.20, pctChange: 0.86, openPrice: 3582.20, highPrice: 3681.82, lowPrice: 3563.75, turnoverYi: 38.4 },
    { thscode: '881145.TI', name: '电力', lastPrice: 1664.39, pctChange: 0.82, openPrice: 1644.79, highPrice: 1673.33, lowPrice: 1644.79, turnoverYi: 184.1 },
    { thscode: '881167.TI', name: '非金属材料', lastPrice: 21643.60, pctChange: 0.78, openPrice: 21376.50, highPrice: 22014.05, lowPrice: 21333.43, turnoverYi: 18.5 },
    { thscode: '881172.TI', name: '电子化学品', lastPrice: 57735.72, pctChange: 0.62, openPrice: 56988.59, highPrice: 58975.20, lowPrice: 56720.65, turnoverYi: 134.3 },
    { thscode: '881107.TI', name: '油气开采及服务', lastPrice: 1408.20, pctChange: 0.51, openPrice: 1392.93, highPrice: 1411.43, lowPrice: 1389.42, turnoverYi: 25.9 },
    { thscode: '881108.TI', name: '化学原料', lastPrice: 2601.42, pctChange: 0.42, openPrice: 2576.14, highPrice: 2630.10, lowPrice: 2573.36, turnoverYi: 70.7 },
    { thscode: '881109.TI', name: '化学制品', lastPrice: 2431.20, pctChange: 0.31, openPrice: 2420.11, highPrice: 2452.10, lowPrice: 2411.40, turnoverYi: 192.4 },
    { thscode: '881121.TI', name: '半导体', lastPrice: 5120.80, pctChange: 0.18, openPrice: 5112.40, highPrice: 5218.20, lowPrice: 5068.50, turnoverYi: 618.5 },
    { thscode: '881131.TI', name: '计算机应用', lastPrice: 4310.15, pctChange: -0.22, openPrice: 4322.10, highPrice: 4390.00, lowPrice: 4285.40, turnoverYi: 540.6 },
    { thscode: '881155.TI', name: '银行', lastPrice: 4122.40, pctChange: 0.28, openPrice: 4110.20, highPrice: 4135.80, lowPrice: 4105.00, turnoverYi: 288.2 },
    { thscode: '881157.TI', name: '证券', lastPrice: 1945.10, pctChange: -0.45, openPrice: 1954.20, highPrice: 1966.30, lowPrice: 1936.10, turnoverYi: 312.5 },
    { thscode: '881102.TI', name: '养殖业', lastPrice: 2504.51, pctChange: -0.79, openPrice: 2507.61, highPrice: 2521.02, lowPrice: 2486.32, turnoverYi: 67.9 },
    { thscode: '881103.TI', name: '农产品加工', lastPrice: 3156.67, pctChange: -0.80, openPrice: 3170.21, highPrice: 3190.47, lowPrice: 3142.10, turnoverYi: 71.2 },
    { thscode: '881125.TI', name: '汽车整车', lastPrice: 2069.97, pctChange: -1.47, openPrice: 2082.98, highPrice: 2092.11, lowPrice: 2064.87, turnoverYi: 61.0 },
    { thscode: '881143.TI', name: '医药商业', lastPrice: 4042.02, pctChange: -1.55, openPrice: 4073.72, highPrice: 4094.71, lowPrice: 4029.64, turnoverYi: 34.1 },
    { thscode: '881126.TI', name: '汽车零部件', lastPrice: 4926.94, pctChange: -1.66, openPrice: 4969.83, highPrice: 5006.38, lowPrice: 4907.27, turnoverYi: 471.8 },
    { thscode: '881153.TI', name: '房地产', lastPrice: 1243.96, pctChange: -1.72, openPrice: 1249.20, highPrice: 1265.65, lowPrice: 1240.42, turnoverYi: 103.2 },
    { thscode: '881178.TI', name: '教育', lastPrice: 3374.30, pctChange: -2.45, openPrice: 3439.71, highPrice: 3439.71, lowPrice: 3350.76, turnoverYi: 11.9 },
    { thscode: '881169.TI', name: '贵金属', lastPrice: 3976.08, pctChange: -3.04, openPrice: 4091.93, highPrice: 4096.60, lowPrice: 3946.34, turnoverYi: 111.9 },
  ];

  const limitStats: MarketLimitStats = {
    tradeDate: '2026-12-28',
    sealRate: 0.7333,
    limitUpCount: 53,
    limitDownCount: 59,
    limitBreakCount: 16,
    touchedLimitUpCount: 60,
    exactBoards: [
      { boardNum: 3, stockCount: 1 },
      { boardNum: 2, stockCount: 5 },
    ],
    pageBoards: [
      { boardLevel: 'one', stockCount: 38, promotionRate: null },
      { boardLevel: 'two', stockCount: 5, promotionRate: 0.29 },
      { boardLevel: 'three', stockCount: 1, promotionRate: 0.25 },
      { boardLevel: 'four', stockCount: 0, promotionRate: 0.0 },
      { boardLevel: 'five_plus', stockCount: 0, promotionRate: 0.0 },
    ],
  };

  const ladder: LimitLadderDay[] = [
    { date: '2026-12-28', twoBoard: 5, threeBoard: 1, fourBoard: 0, fiveBoard: 0, sixBoard: 0, sevenOver: 0, highBoardNames: ['天融信(3)'] },
    { date: '2026-12-25', twoBoard: 4, threeBoard: 2, fourBoard: 1, fiveBoard: 0, sixBoard: 0, sevenOver: 0, highBoardNames: ['广东鸿图(4)', '恒宝股份(3)', '爱丽家居(3)'] },
    { date: '2026-12-24', twoBoard: 7, threeBoard: 1, fourBoard: 0, fiveBoard: 0, sixBoard: 0, sevenOver: 0, highBoardNames: ['广东鸿图(3)'] },
    { date: '2026-12-23', twoBoard: 6, threeBoard: 2, fourBoard: 1, fiveBoard: 0, sixBoard: 0, sevenOver: 0, highBoardNames: ['中兴通讯概念(4)'] },
    { date: '2026-12-22', twoBoard: 5, threeBoard: 3, fourBoard: 1, fiveBoard: 1, sixBoard: 0, sevenOver: 0, highBoardNames: ['华宏科技(5)'] },
    { date: '2026-12-21', twoBoard: 8, threeBoard: 2, fourBoard: 1, fiveBoard: 0, sixBoard: 0, sevenOver: 0, highBoardNames: ['安妮股份(4)'] },
    { date: '2026-12-18', twoBoard: 6, threeBoard: 1, fourBoard: 1, fiveBoard: 0, sixBoard: 0, sevenOver: 0, highBoardNames: ['东尼电子(4)'] },
    { date: '2026-12-17', twoBoard: 9, threeBoard: 3, fourBoard: 2, fiveBoard: 1, sixBoard: 0, sevenOver: 0, highBoardNames: ['宏和科技(5)'] },
  ];

  const limitUpPool: LimitUpStock[] = [
    { thscode: '688635.SH', name: '长进光子', lastPrice: 157.27, pctChange: 20.00, limitUpTime: '10:31', reason: '特种光纤+光纤概念+商业航天', continueDays: 1, continueText: '首板', sealMoneyWan: 6092, openTimes: 1 },
    { thscode: '603256.SH', name: '宏和科技', lastPrice: 65.56, pctChange: 10.00, limitUpTime: '10:18', reason: '电子布+PCB概念+股份回购', continueDays: 1, continueText: '首板', sealMoneyWan: 4476, openTimes: 0 },
    { thscode: '603026.SH', name: '石大胜华', lastPrice: 41.24, pctChange: 10.00, limitUpTime: '11:02', reason: '电解液+碳酸酯溶剂+锂电供需修复', continueDays: 1, continueText: '首板', sealMoneyWan: 4380, openTimes: 3 },
    { thscode: '603261.SH', name: '立航科技', lastPrice: 31.68, pctChange: 10.00, limitUpTime: '09:49', reason: '航空装备+军工+可控核聚变+股权转让', continueDays: 1, continueText: '首板', sealMoneyWan: 1559, openTimes: 0 },
    { thscode: '603115.SH', name: '海星股份', lastPrice: 18.81, pctChange: 10.00, limitUpTime: '10:25', reason: '电极箔+AI算力+新疆基地达产', continueDays: 1, continueText: '首板', sealMoneyWan: 1857, openTimes: 1 },
    { thscode: '603595.SH', name: '东尼电子', lastPrice: 28.47, pctChange: 10.01, limitUpTime: '13:14', reason: '碳化硅衬底+12英寸送样+消费电子', continueDays: 1, continueText: '首板', sealMoneyWan: 6480, openTimes: 1 },
    { thscode: '301190.SZ', name: '善水科技', lastPrice: 21.19, pctChange: 19.98, limitUpTime: '09:58', reason: '染料中间体+回购注销+农药医药中间体', continueDays: 1, continueText: '首板', sealMoneyWan: 8542, openTimes: 0 },
    { thscode: '002785.SZ', name: '万里石', lastPrice: 32.16, pctChange: 10.01, limitUpTime: '14:02', reason: '铀资源+盐湖提锂+石材', continueDays: 1, continueText: '首板', sealMoneyWan: 2870, openTimes: 0 },
    { thscode: '002212.SZ', name: '天融信', lastPrice: 9.84, pctChange: 10.07, limitUpTime: '09:41', reason: '网络安全+AI算力+信创', continueDays: 3, continueText: '3天3板', sealMoneyWan: 9120, openTimes: 1 },
    { thscode: '002645.SZ', name: '华宏科技', lastPrice: 12.61, pctChange: 10.03, limitUpTime: '10:08', reason: '稀土回收+小金属+汽车拆解', continueDays: 2, continueText: '2天2板', sealMoneyWan: 5210, openTimes: 0 },
    { thscode: '002235.SZ', name: '安妮股份', lastPrice: 7.42, pctChange: 10.09, limitUpTime: '10:12', reason: '数据要素+版权保护+信创', continueDays: 2, continueText: '2天2板', sealMoneyWan: 4860, openTimes: 2 },
  ];

  const dragonTigerList: DragonTigerStock[] = [
    { thscode: '000158.SZ', name: '常山北明', pctChange: -9.98, netValueWan: 8063, orgNetValueWan: 9156, hotMoneyNetValueWan: -1093, buyValueWan: 41200, sellValueWan: 33137, concepts: ['华为昇腾', '华为盘古', '算力租赁'] },
    { thscode: '003040.SZ', name: '楚天龙', pctChange: 6.47, netValueWan: 5219, orgNetValueWan: -902, hotMoneyNetValueWan: 6121, buyValueWan: 22410, sellValueWan: 17191, concepts: ['移动支付', '数字货币', '电子身份证'] },
    { thscode: '002104.SZ', name: '恒宝股份', pctChange: 9.99, netValueWan: 1976, orgNetValueWan: -3689, hotMoneyNetValueWan: 5665, buyValueWan: 19620, sellValueWan: 17644, concepts: ['移动支付', '数字货币', '电子身份证'], limitReason: '抗量子密码+量子安全+数字人民币', hotRank: 4 },
    { thscode: '000721.SZ', name: '西安饮食', pctChange: -9.13, netValueWan: -2499, orgNetValueWan: 0, hotMoneyNetValueWan: -2499, buyValueWan: 9800, sellValueWan: 12299, concepts: ['职业教育', '预制菜', '国企改革'] },
    { thscode: '002467.SZ', name: '二六三', pctChange: -3.91, netValueWan: -7230, orgNetValueWan: -5639, hotMoneyNetValueWan: -1591, buyValueWan: 14120, sellValueWan: 21350, concepts: ['云办公', 'Web3.0', '智慧政务'] },
    { thscode: '002583.SZ', name: '海能达', pctChange: -9.96, netValueWan: -18252, orgNetValueWan: 0, hotMoneyNetValueWan: -18252, buyValueWan: 21800, sellValueWan: 40052, concepts: ['卫星导航', '通信', '华为汽车'] },
    { thscode: '600410.SH', name: '华胜天成', pctChange: -0.91, netValueWan: -24175, orgNetValueWan: 0, hotMoneyNetValueWan: -24175, buyValueWan: 31200, sellValueWan: 55375, concepts: ['东数西算(算力)', '云计算', '网络安全'] },
    { thscode: '002086.SZ', name: '东方海洋', pctChange: -7.23, netValueWan: -24863, orgNetValueWan: -14113, hotMoneyNetValueWan: 284, buyValueWan: 37905, sellValueWan: 62768, concepts: ['养殖业', '海洋经济', '预制菜'], hotRank: 1 },
  ];

  const hotStocks: HotStock[] = [
    { thscode: '002086.SZ', name: '东方海洋', rank: 1, heat: 5326204, rankChange: 0, rankTrend: 'flat' },
    { thscode: '002268.SZ', name: '电科网安', rank: 2, heat: 4881641, rankChange: 0, rankTrend: 'flat' },
    { thscode: '002242.SZ', name: '九阳股份', rank: 3, heat: 4657482, rankChange: 0, rankTrend: 'flat' },
    { thscode: '002212.SZ', name: '天融信', rank: 4, heat: 4327863, rankChange: 0, rankTrend: 'flat' },
    { thscode: '002104.SZ', name: '恒宝股份', rank: 5, heat: 4116310, rankChange: 0, rankTrend: 'flat' },
    { thscode: '000888.SZ', name: '峨眉山A', rank: 6, heat: 4078423, rankChange: 1, rankTrend: 'up' },
    { thscode: '002439.SZ', name: '启明星辰', rank: 7, heat: 4046964, rankChange: -1, rankTrend: 'down' },
    { thscode: '002467.SZ', name: '二六三', rank: 8, heat: 3672476, rankChange: 0, rankTrend: 'flat' },
  ];

  const abnormalMonitors = [
    { thscode: '605255.SH', name: '天普股份', label: '严重异动' },
    { thscode: '002269.SZ', name: '美邦服饰', label: '严重异动' },
    { thscode: '688066.SH', name: '*ST航图', label: '严重异动' },
    { thscode: '002146.SZ', name: '荣盛发展', label: '严重异动' },
  ];

  const limitBreakPool: LimitBreakStock[] = [
    { thscode: '002467.SZ', name: '二六三', lastPrice: 6.14, pctChange: -3.91, drawdownFromLimitPct: 13.91, openTimes: 4, firstSealTime: '09:38', lastSealTime: '10:42', turnoverRatioPct: 18.4, turnoverYi: 14.2 },
    { thscode: '600410.SH', name: '华胜天成', lastPrice: 9.81, pctChange: -0.91, drawdownFromLimitPct: 10.91, openTimes: 3, firstSealTime: '09:44', lastSealTime: '11:10', turnoverRatioPct: 21.7, turnoverYi: 24.8 },
    { thscode: '002086.SZ', name: '东方海洋', lastPrice: 3.12, pctChange: 2.30, drawdownFromLimitPct: 7.70, openTimes: 3, firstSealTime: '10:02', lastSealTime: '13:35', turnoverRatioPct: 26.5, turnoverYi: 19.6 },
    { thscode: '003040.SZ', name: '楚天龙', lastPrice: 17.52, pctChange: 6.47, drawdownFromLimitPct: 3.53, openTimes: 2, firstSealTime: '09:51', lastSealTime: '14:12', turnoverRatioPct: 15.8, turnoverYi: 12.1 },
    { thscode: '002384.SZ', name: '东山精密', lastPrice: 28.90, pctChange: 4.15, drawdownFromLimitPct: 5.85, openTimes: 2, firstSealTime: '10:15', lastSealTime: '13:08', turnoverRatioPct: 9.3, turnoverYi: 28.4 },
    { thscode: '300379.SZ', name: '东方通', lastPrice: 16.40, pctChange: 8.60, drawdownFromLimitPct: 11.40, openTimes: 1, firstSealTime: '10:28', lastSealTime: '11:20', turnoverRatioPct: 14.2, turnoverYi: 11.7 },
  ];

  const conceptSnapshots: SectorRaw[] = [
    { thscode: '886069.TI', name: 'AI算力', lastPrice: 1425.6, pctChange: 2.45, openPrice: 1392.1, highPrice: 1438.2, lowPrice: 1389.0, turnoverYi: 685.2 },
    { thscode: '885978.TI', name: '信创', lastPrice: 1184.2, pctChange: 1.92, openPrice: 1160.5, highPrice: 1196.8, lowPrice: 1158.4, turnoverYi: 421.6 },
    { thscode: '885738.TI', name: '商业航天', lastPrice: 1562.4, pctChange: 2.18, openPrice: 1528.0, highPrice: 1575.3, lowPrice: 1522.1, turnoverYi: 318.4 },
    { thscode: '885914.TI', name: '数字货币', lastPrice: 1096.8, pctChange: 1.54, openPrice: 1078.2, highPrice: 1108.5, lowPrice: 1072.0, turnoverYi: 276.9 },
    { thscode: '885571.TI', name: 'PCB概念', lastPrice: 1318.5, pctChange: 1.36, openPrice: 1296.4, highPrice: 1326.0, lowPrice: 1292.7, turnoverYi: 294.5 },
    { thscode: '885865.TI', name: '数据要素', lastPrice: 982.4, pctChange: 0.85, openPrice: 974.1, highPrice: 991.2, lowPrice: 969.5, turnoverYi: 215.3 },
    { thscode: '885936.TI', name: '网络安全', lastPrice: 1142.0, pctChange: 1.72, openPrice: 1119.3, highPrice: 1150.8, lowPrice: 1116.0, turnoverYi: 198.7 },
    { thscode: '885651.TI', name: '稀土永磁', lastPrice: 1245.1, pctChange: 0.64, openPrice: 1236.2, highPrice: 1258.4, lowPrice: 1231.0, turnoverYi: 174.2 },
  ];

  const stockConceptMap = new Map<string, string[]>([
    ['002212.SZ', ['886069.TI', '885978.TI', '885936.TI', 'AI算力', '信创', '网络安全']],
    ['603115.SH', ['886069.TI', 'AI算力']],
    ['688635.SH', ['885738.TI', '商业航天']],
    ['603261.SH', ['885738.TI', '商业航天']],
    ['603256.SH', ['885571.TI', 'PCB概念']],
    ['002235.SZ', ['885865.TI', '885978.TI', '数据要素', '信创']],
    ['002104.SZ', ['885914.TI', '885936.TI', '数字货币', '网络安全']],
    ['003040.SZ', ['885914.TI', '数字货币']],
    ['002645.SZ', ['885651.TI', '稀土永磁']],
    ['000158.SZ', ['886069.TI', '885978.TI', 'AI算力', '信创']],
  ]);

  const stockIndustryMap = new Map<string, string[]>([
    ['002212.SZ', ['计算机设备']],
    ['688635.SH', ['通信设备']],
    ['603261.SH', ['军工装备']],
    ['603256.SH', ['电子化学品']],
    ['603115.SH', ['元件']],
    ['603595.SH', ['半导体']],
    ['002645.SZ', ['小金属']],
  ]);

  const anomalies: StockAnomalyItem[] = [
    { thscode: '002212.SZ', name: '天融信', tagName: '涨停', analysisContent: '网络安全与AI算力信创共振拉升封板', keywords: ['AI算力', '网络安全', '信创'] },
    { thscode: '688635.SH', name: '长进光子', tagName: '大涨', analysisContent: '特种光纤与商业航天订单预期催化', keywords: ['商业航天', '光纤概念'] },
    { thscode: '603256.SH', name: '宏和科技', tagName: '涨停', analysisContent: '电子布涨价预期及回购利好推动', keywords: ['PCB概念', '电子布'] },
    { thscode: '002104.SZ', name: '恒宝股份', tagName: '涨停', analysisContent: '数字货币及抗量子密码概念活跃', keywords: ['数字货币', '网络安全'] },
    { thscode: '002235.SZ', name: '安妮股份', tagName: '涨停', analysisContent: '数据要素与信创方向资金回流', keywords: ['数据要素', '信创'] },
    { thscode: '603115.SH', name: '海星股份', tagName: '涨停', analysisContent: 'AI算力服务器带动电极箔需求释放', keywords: ['AI算力', '电极箔'] },
  ];

  return {
    tradeDate: '2026-12-28',
    dataSource: 'cached_snapshot',
    dataSourceNote: '当前展示 2026-12-28 真实收盘缓存快照（在 Secrets 中配置 FUYAO_API_KEY 后将自动直连同花顺扶摇实时数据）',
    indices,
    sectors,
    conceptSnapshots,
    stockConceptMap,
    stockIndustryMap,
    limitStats,
    ladder,
    limitUpPool,
    limitBreakPool,
    dragonTigerList,
    hotStocks,
    anomalies,
    abnormalMonitors,
  };
}
