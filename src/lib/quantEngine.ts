import type {
  AnomalyKeywordStat,
  ConceptScore,
  DeepAnalysisReport,
  DragonTigerStock,
  HotStock,
  IndexRaw,
  IndexSentimentScore,
  LimitBreakStock,
  LimitBreakSummary,
  LimitLadderDay,
  LimitUpStock,
  MarketLimitStats,
  MarketOverviewPayload,
  MarketSentimentOverall,
  SectorCategory,
  SectorFocusStock,
  SectorRaw,
  SectorScore,
  SentimentLevel,
  StockAnomalyItem,
  TomorrowForecast,
} from '../types/market';

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function classifySentiment(score: number): {
  level: SentimentLevel;
  label: string;
  advice: string;
} {
  const s = clamp(score, 0, 100);
  if (s < 25) {
    return {
      level: 'ice_extreme',
      label: '极度冰点',
      advice: '连板亏钱效应极端释放，严禁盲目接力高位，等待次日分歧转一致信号试错首板或超跌核心。',
    };
  }
  if (s < 42) {
    return {
      level: 'ice',
      label: '冰点偏冷',
      advice: '市场处于退潮防守区间，控制总仓位在三成以内，关注低位新题材发酵与放量承接的红盘抗跌方向。',
    };
  }
  if (s < 62) {
    return {
      level: 'neutral',
      label: '中性震荡',
      advice: '指数与短线呈现结构性分化，宜围绕核心主线低吸高抛，控制追高频率，仓位维持四至五成。',
    };
  }
  if (s < 78) {
    return {
      level: 'warm',
      label: '偏暖活跃',
      advice: '接力与主线趋势共振良好，可积极围绕前排强势板块做去弱留强，仓位提升至六至七成。',
    };
  }
  return {
    level: 'overheated',
    label: '过热警惕',
    advice: '短期情绪一致度偏高，次日易出现分歧兑现；避免午后情绪高潮追涨，关注前排分批兑现。',
  };
}

export function computeSimpleMA(closes: number[], period: number): number | null {
  if (closes.length < period || period <= 0) return null;
  const slice = closes.slice(-period);
  const sum = slice.reduce((acc, v) => acc + v, 0);
  return sum / period;
}

export function computeIntradayPosition(open: number, high: number, low: number, close: number): number {
  const range = high - low;
  if (!Number.isFinite(range) || range <= 0.0001) {
    return close >= open ? 0.5 : 0.4;
  }
  return clamp((close - low) / range, 0, 1);
}

export function computeIndexPivot(index: IndexRaw): { support: number; resistance: number } {
  const pivot = (index.highPrice + index.lowPrice + index.lastPrice) / 3;
  const rawR1 = 2 * pivot - index.lowPrice;
  const rawS1 = 2 * pivot - index.highPrice;
  // Ensure realistic band even on ultra-narrow trading days
  const minBand = index.lastPrice * 0.006;
  const resistance = Math.max(rawR1, index.lastPrice + minBand);
  const support = Math.min(rawS1, index.lastPrice - minBand);
  return {
    support: round(support, 2),
    resistance: round(resistance, 2),
  };
}

export function getMaxBoardHeight(ladder: LimitLadderDay[], stats: MarketLimitStats): number {
  const today = ladder[0];
  let maxH = 0;
  if (today) {
    if (today.sevenOver > 0) maxH = Math.max(maxH, 7);
    else if (today.sixBoard > 0) maxH = Math.max(maxH, 6);
    else if (today.fiveBoard > 0) maxH = Math.max(maxH, 5);
    else if (today.fourBoard > 0) maxH = Math.max(maxH, 4);
    else if (today.threeBoard > 0) maxH = Math.max(maxH, 3);
    else if (today.twoBoard > 0) maxH = Math.max(maxH, 2);
  }
  for (const b of stats.exactBoards) {
    if (b.stockCount > 0) maxH = Math.max(maxH, b.boardNum);
  }
  if (maxH === 0 && stats.limitUpCount > 0) maxH = 1;
  return maxH;
}

export function scoreIndexSentiment(
  index: IndexRaw,
  stats: MarketLimitStats,
  maxBoardHeight: number
): IndexSentimentScore {
  const intradayPos = computeIntradayPosition(
    index.openPrice,
    index.highPrice,
    index.lowPrice,
    index.lastPrice
  );

  const closes = index.history.map((h) => h.close);
  if (closes.length === 0 || closes[closes.length - 1] !== index.lastPrice) {
    closes.push(index.lastPrice);
  }
  const ma5 = computeSimpleMA(closes, 5);
  const ma20 = computeSimpleMA(closes, 20);
  const ma5BiasPct = ma5 ? round(((index.lastPrice - ma5) / ma5) * 100, 2) : null;
  const ma20BiasPct = ma20 ? round(((index.lastPrice - ma20) / ma20) * 100, 2) : null;

  // 1) Daily pct momentum (base 22, +/- scaled)
  const pctScore = clamp(22 + index.pctChange * 8.5, 0, 44);
  // 2) Intraday close position (0..18)
  const posScore = intradayPos * 18;
  // 3) Moving average trend bias (0..18, neutral 9)
  let maScore = 9;
  if (ma5BiasPct !== null) maScore += clamp(ma5BiasPct * 2.2, -5, 5);
  if (ma20BiasPct !== null) maScore += clamp(ma20BiasPct * 1.1, -4, 4);
  // 4) Market short-term breadth modifier (0..20)
  const sealComponent = clamp(stats.sealRate * 10, 0, 10);
  const luTotal = Math.max(1, stats.limitUpCount + stats.limitDownCount);
  const luRatioComponent = (stats.limitUpCount / luTotal) * 6;
  const heightComponent = clamp((maxBoardHeight / 6) * 4, 0, 4);

  const totalScore = Math.round(clamp(pctScore + posScore + maScore + sealComponent + luRatioComponent + heightComponent, 5, 98));
  const { level, label } = classifySentiment(totalScore);
  const { support, resistance } = computeIndexPivot(index);

  const parts: string[] = [];
  if (index.pctChange >= 0.8) parts.push(`日内强势上行 ${index.pctChange.toFixed(2)}%`);
  else if (index.pctChange <= -0.8) parts.push(`日内承压回调 ${index.pctChange.toFixed(2)}%`);
  else parts.push(`日内窄幅波动 ${index.pctChange >= 0 ? '+' : ''}${index.pctChange.toFixed(2)}%`);

  if (intradayPos >= 0.65) parts.push('尾盘收于日内高位，承接较强');
  else if (intradayPos <= 0.35) parts.push('收于日内低位区间，抛压尚待消化');
  else parts.push('收盘位于振幅中枢附近');

  if (ma5BiasPct !== null) {
    parts.push(
      ma5BiasPct >= 0
        ? `站稳5日线(+${ma5BiasPct.toFixed(2)}%)`
        : `位于5日线下方(${ma5BiasPct.toFixed(2)}%)`
    );
  }

  return {
    thscode: index.thscode,
    name: index.name,
    shortName: index.shortName,
    score: totalScore,
    level,
    label,
    intradayPos: round(intradayPos, 2),
    ma5BiasPct,
    ma20BiasPct,
    diagnosis: parts.join('，') + '。',
    support,
    resistance,
  };
}

export function scoreMarketSentiment(
  indexSentiments: IndexSentimentScore[],
  stats: MarketLimitStats,
  ladder: LimitLadderDay[],
  totalTurnoverYi: number
): MarketSentimentOverall {
  const maxBoardHeight = getMaxBoardHeight(ladder, stats);
  const avgIndexScore =
    indexSentiments.length > 0
      ? indexSentiments.reduce((acc, s) => acc + s.score, 0) / indexSentiments.length
      : 50;

  // Component 1: Seal rate (0..100)
  const sealScore = Math.round(clamp(stats.sealRate * 100, 0, 100));
  // Component 2: Limit up vs limit down balance (0..100)
  const totalBoards = Math.max(1, stats.limitUpCount + stats.limitDownCount);
  const breadthScore = Math.round(clamp((stats.limitUpCount / totalBoards) * 100, 0, 100));
  // Component 3: Relay height score (height 3=45, 5=75, 7=100)
  const heightScore = Math.round(clamp((maxBoardHeight / 7) * 100, 10, 100));
  // Component 4: Liquidity score (10000亿 -> 60, 15000亿 -> 80, 20000亿 -> 95)
  const liquidityScore = Math.round(clamp(20 + (totalTurnoverYi / 20000) * 75, 15, 98));

  const composite = Math.round(
    clamp(
      avgIndexScore * 0.3 +
        sealScore * 0.25 +
        breadthScore * 0.25 +
        heightScore * 0.12 +
        liquidityScore * 0.08,
      5,
      98
    )
  );

  const { level, label, advice } = classifySentiment(composite);
  const ratioLabel =
    stats.limitDownCount > 0
      ? `${stats.limitUpCount} : ${stats.limitDownCount} (${round(stats.limitUpCount / stats.limitDownCount, 2)}倍)`
      : `${stats.limitUpCount} : 0`;

  const prevLadder = ladder[1];
  const prevMaxH = prevLadder
    ? prevLadder.sevenOver > 0
      ? 7
      : prevLadder.sixBoard > 0
        ? 6
        : prevLadder.fiveBoard > 0
          ? 5
          : prevLadder.fourBoard > 0
            ? 4
            : prevLadder.threeBoard > 0
              ? 3
              : 2
    : maxBoardHeight;

  const heightDelta =
    maxBoardHeight < prevMaxH
      ? `较前日 ${prevMaxH} 板有所回落`
      : maxBoardHeight > prevMaxH
        ? `较前日 ${prevMaxH} 板拓开空间`
        : `与前日 ${prevMaxH} 板持平`;

  const summary = `全市场情绪得分 ${composite} 分（${label}）。两市涨停 ${stats.limitUpCount} 家、跌停 ${stats.limitDownCount} 家、炸板 ${stats.limitBreakCount} 家，封板率 ${(stats.sealRate * 100).toFixed(1)}%，连板最高高度 ${maxBoardHeight} 板（${heightDelta}）。`;

  return {
    score: composite,
    level,
    label,
    summary,
    advice,
    maxBoardHeight,
    upDownRatioLabel: ratioLabel,
    components: [
      { label: '指数趋势', score: Math.round(avgIndexScore), detail: '八大核心指数动量与日内承接均值' },
      { label: '封板强度', score: sealScore, detail: `封板率 ${(stats.sealRate * 100).toFixed(1)}% · 炸板 ${stats.limitBreakCount} 家` },
      { label: '涨跌停比', score: breadthScore, detail: `涨停 ${stats.limitUpCount} 家 vs 跌停 ${stats.limitDownCount} 家` },
      { label: '连板高度', score: heightScore, detail: `最高 ${maxBoardHeight} 板 · ${heightDelta}` },
      { label: '量能支撑', score: liquidityScore, detail: `核心指数合计成交约 ${Math.round(totalTurnoverYi)} 亿` },
    ],
  };
}

// Semantic keyword bridge to connect THS industry sector names with limit-up reasons & dragon-tiger concepts
const SECTOR_KEYWORDS: Record<string, string[]> = {
  通信设备: ['通信', '光纤', '光模块', 'CPO', '算力', '5G', '6G', '卫星'],
  军工装备: ['军工', '航空', '航天', '商业航天', '卫星', '雷达', '低空', '国防'],
  军工电子: ['军工', '航空', '航天', '雷达', '北斗', '国防'],
  港口航运: ['航运', '港口', '集运', '海运', '物流', '船'],
  半导体: ['半导体', '芯片', '存储', '光刻', '封装', '晶圆', '碳化硅', '国产替代'],
  电子化学品: ['光刻', '电子布', '电子化学', '半导体材料', 'PCB', '覆铜板'],
  元件: ['PCB', '电容', '电感', '电极箔', '电子元件'],
  光学光电子: ['光学', '显示', '面板', 'LED', '光纤', '激光'],
  消费电子: ['消费电子', '苹果', '华为', '手机', 'AI终端', '耳机'],
  计算机设备: ['算力', '服务器', '信创', 'AI', '网络安全', '计算机'],
  计算机应用: ['AI', '软件', '大模型', '网络安全', '数据要素', '信创', '数字货币', '云'],
  电力: ['电力', '核电', '风电', '光伏', '水电', '特高压', '绿电', '核聚变'],
  电网设备: ['电网', '特高压', '变压器', '智能电网', '充电桩'],
  电池: ['锂电', '电解液', '固态电池', '储能', '电池', '碳酸锂'],
  化学原料: ['化工', '氯碱', '纯碱', '碳酸酯', '氟化工'],
  化学制品: ['化工', '染料', '中间体', '农药', '精细化工', '钛白粉'],
  钢铁: ['钢铁', '特钢', '不锈钢'],
  小金属: ['小金属', '稀土', '钨', '钼', '锑', '锂', '钴', '铀'],
  贵金属: ['黄金', '贵金属', '白银', '金矿'],
  工业金属: ['铜', '铝', '锌', '铅', '有色'],
  油气开采及服务: ['油气', '石油', '天然气', '油服', '页岩气'],
  煤炭开采加工: ['煤炭', '焦煤', '动力煤'],
  种植业与林业: ['农业', '种业', '粮食', '转基因', '林业'],
  养殖业: ['养殖', '生猪', '水产', '海洋', '鸡'],
  农产品加工: ['农产品', '粮油', '预制菜', '饲料'],
  医药商业: ['医药商业', '药店', '流通', '医药'],
  化学制药: ['制药', '创新药', '原料药', '医药'],
  中药: ['中药', '医药', '中医'],
  生物制品: ['生物', '疫苗', '创新药', '蛋白'],
  汽车整车: ['整车', '汽车', '新能源车', '自动驾驶'],
  汽车零部件: ['汽车零部件', '汽配', '压铸', '底盘', '特斯拉', '一体化压铸'],
  房地产: ['房地产', '地产', '楼市', '物业'],
  教育: ['教育', '职业教育', 'AI教育', '培训'],
  非金属材料: ['玻璃', '碳纤维', '金刚石', '新材料', '石材', '非金属'],
  银行: ['银行', '高股息', '红利'],
  证券: ['证券', '券商', '金融'],
  保险: ['保险', '险资'],
  旅游及酒店: ['旅游', '酒店', '景区', '免税'],
  零售: ['零售', '商超', '百货', '电商'],
  食品加工制造: ['食品', '零食', '乳业', '预制菜'],
  白酒: ['白酒', '酿酒', '酒'],
  传媒: ['传媒', '游戏', '短剧', '影视', 'IP'],
  文化传媒: ['传媒', '游戏', '短剧', '影视', 'IP'],
};

function matchesSector(sectorName: string, text: string): boolean {
  if (!text) return false;
  if (text.includes(sectorName.replace(/及.*|制造|加工|设备|服务/g, '').trim())) return true;
  const kws = SECTOR_KEYWORDS[sectorName] || [];
  return kws.some((kw) => kw.length >= 2 && text.includes(kw));
}

export function scoreSectors(
  sectors: SectorRaw[],
  limitUpPool: LimitUpStock[],
  dragonTigerList: DragonTigerStock[],
  hotStocks: HotStock[],
  stockIndustryMap?: Map<string, string[]>
): SectorScore[] {
  if (sectors.length === 0) return [];
  const maxTurnover = Math.max(...sectors.map((s) => s.turnoverYi), 1);

  return sectors
    .map((sec) => {
      // 1) Momentum (0..25): pctChange -3% -> 0, 0% -> 12.5, +3% -> 25
      const momentum = round(clamp(12.5 + sec.pctChange * 4.1, 0, 25), 1);

      // 2) Intraday support / close position (0..20)
      const intradayPos = computeIntradayPosition(
        sec.openPrice,
        sec.highPrice,
        sec.lowPrice,
        sec.lastPrice
      );
      const support = round(intradayPos * 20, 1);

      // 3) Liquidity activity (0..20): log-scaled turnover so mid-cap sectors aren't crushed
      const liquidity = round(
        clamp((Math.log10(Math.max(sec.turnoverYi, 1) + 1) / Math.log10(maxTurnover + 1)) * 20, 2, 20),
        1
      );

      // 4) Catalyst resonance from limit-up pool (prefer official THS stock->industry map when available)
      const matchedLU = limitUpPool.filter((st) => {
        const mapped = stockIndustryMap?.get(st.thscode);
        if (mapped && mapped.length > 0) {
          return mapped.includes(sec.thscode) || mapped.includes(sec.name);
        }
        return matchesSector(sec.name, st.reason);
      });
      const catalyst = round(clamp(matchedLU.length * 5.2 + (sec.pctChange > 0.5 ? 2 : 0), 0, 20), 1);

      // 5) Capital resonance from dragon-tiger list (prefer official THS map when available)
      const matchedLHB = dragonTigerList.filter((st) => {
        const mapped = stockIndustryMap?.get(st.thscode);
        if (mapped && mapped.length > 0) {
          return mapped.includes(sec.thscode) || mapped.includes(sec.name);
        }
        return matchesSector(sec.name, [...st.concepts, st.limitReason || ''].join(' '));
      });
      const lhbNetWan = matchedLHB.reduce((acc, st) => acc + st.netValueWan, 0);
      const capitalBase = matchedLHB.length > 0 ? 8.0 : 6.5;
      const capital = round(clamp(capitalBase + clamp(lhbNetWan / 25000, -1, 1) * 5.5, 1.5, 15), 1);

      const score = Math.round(clamp(momentum + support + liquidity + catalyst + capital, 5, 99));

      let category: SectorCategory = 'active_rotation';
      let categoryLabel = '震荡活跃';
      if (score >= 60 && sec.pctChange >= 0.5) {
        category = 'strong_main';
        categoryLabel = '强势主线';
      } else if (score < 42 || sec.pctChange <= -1.2) {
        category = 'risk_avoid';
        categoryLabel = '风险回避';
      } else if (intradayPos >= 0.6 && sec.pctChange >= -0.4 && sec.pctChange < 0.8) {
        category = 'defensive_dip';
        categoryLabel = '防御低吸';
      }

      // Build focus stocks from matched limit-up, hot, and dragon-tiger stocks
      const focusStocks: SectorFocusStock[] = [];
      const seenCodes = new Set<string>();
      for (const st of matchedLU.slice(0, 3)) {
        if (seenCodes.has(st.thscode)) continue;
        seenCodes.add(st.thscode);
        focusStocks.push({
          thscode: st.thscode,
          name: st.name,
          tag: st.continueText || `${st.continueDays}板`,
          metric: `封单 ${Math.round(st.sealMoneyWan)} 万`,
          reason: st.reason,
        });
      }
      for (const st of matchedLHB) {
        if (focusStocks.length >= 4 || seenCodes.has(st.thscode)) continue;
        seenCodes.add(st.thscode);
        focusStocks.push({
          thscode: st.thscode,
          name: st.name,
          tag: st.netValueWan >= 0 ? '龙虎榜净买' : '龙虎榜分歧',
          metric: `${st.netValueWan >= 0 ? '+' : ''}${Math.round(st.netValueWan)} 万`,
          reason: st.limitReason || st.concepts.slice(0, 2).join(' + '),
        });
      }
      for (const h of hotStocks) {
        if (focusStocks.length >= 4 || seenCodes.has(h.thscode)) continue;
        if (matchedLHB.some((l) => l.thscode === h.thscode) || matchedLU.some((u) => u.thscode === h.thscode)) {
          continue;
        }
      }

      // Explain WHY this score was generated
      const reasons: string[] = [];
      reasons.push(
        `收盘 ${sec.pctChange >= 0 ? '+' : ''}${sec.pctChange.toFixed(2)}%（动量分 ${momentum}/25）`
      );
      reasons.push(
        intradayPos >= 0.65
          ? `收盘处于日内 ${(intradayPos * 100).toFixed(0)}% 高分位，资金承接扎扎实实`
          : intradayPos <= 0.35
            ? `收盘处于日内 ${(intradayPos * 100).toFixed(0)}% 低分位，冲高回落或抛压较重`
            : `收盘处于振幅 ${(intradayPos * 100).toFixed(0)}% 中位`
      );
      if (sec.turnoverYi >= 150) {
        reasons.push(`成交额达 ${sec.turnoverYi.toFixed(1)} 亿，机构/主力容积充足`);
      } else {
        reasons.push(`成交额 ${sec.turnoverYi.toFixed(1)} 亿，属中小体量弹性方向`);
      }
      if (matchedLU.length > 0) {
        reasons.push(`涨停池共振 ${matchedLU.length} 只（代表：${matchedLU[0].name}）`);
      }
      if (matchedLHB.length > 0) {
        reasons.push(
          `龙虎榜净额 ${lhbNetWan >= 0 ? '+' : ''}${Math.round(lhbNetWan)} 万`
        );
      }

      return {
        thscode: sec.thscode,
        name: sec.name,
        lastPrice: sec.lastPrice,
        pctChange: round(sec.pctChange, 2),
        turnoverYi: round(sec.turnoverYi, 1),
        score,
        category,
        categoryLabel,
        factors: { momentum, support, liquidity, catalyst, capital },
        limitUpMatches: matchedLU.length,
        lhbNetWan: Math.round(lhbNetWan),
        reasoning: reasons.join('；') + '。',
        focusStocks,
      };
    })
    .sort((a, b) => b.score - a.score || b.pctChange - a.pctChange);
}

export function buildTomorrowForecast(
  indices: IndexRaw[],
  marketSentiment: MarketSentimentOverall,
  sectors: SectorScore[],
  stats: MarketLimitStats
): TomorrowForecast {
  const s = marketSentiment.score;
  let bullProb = 25;
  let neutralProb = 50;
  let bearProb = 25;
  let overallBias: TomorrowForecast['overallBias'] = '震荡轮动';
  let recommendedPositionPct = '40% - 50%';

  if (s >= 72) {
    bullProb = 35;
    neutralProb = 40;
    bearProb = 25;
    overallBias = '偏多试错';
    recommendedPositionPct = '50% - 65%';
  } else if (s >= 58) {
    bullProb = 35;
    neutralProb = 45;
    bearProb = 20;
    overallBias = '偏多试错';
    recommendedPositionPct = '55% - 70%';
  } else if (s <= 35) {
    bullProb = 20;
    neutralProb = 35;
    bearProb = 45;
    overallBias = '防守控仓';
    recommendedPositionPct = '20% - 35%';
  } else if (s <= 48) {
    bullProb = 25;
    neutralProb = 45;
    bearProb = 30;
    overallBias = '震荡轮动';
    recommendedPositionPct = '30% - 45%';
  }

  const keyTargets = ['000001.SH', '399006.SZ', '000688.SH', '000300.SH'];
  const keyLevels = indices
    .filter((i) => keyTargets.includes(i.thscode))
    .map((idx) => {
      const { support, resistance } = computeIndexPivot(idx);
      return {
        thscode: idx.thscode,
        name: idx.shortName,
        close: round(idx.lastPrice, 2),
        support,
        resistance,
        pivotNote:
          idx.pctChange >= 0
            ? `关注能否放量突破 ${resistance}，下方防守 ${support}`
            : `先看早盘对 ${support} 的承接，反抽阻力 ${resistance}`,
      };
    });

  const topNames = sectors.slice(0, 3).map((x) => x.name).join('、');
  const weakNames = sectors.slice(-2).map((x) => x.name).join('、');

  const coreView = `当前全市场情绪评分 ${s} 分（${marketSentiment.label}），封板率 ${(stats.sealRate * 100).toFixed(1)}%，涨跌停比 ${stats.limitUpCount}:${stats.limitDownCount}。预计明日大概率维持「${overallBias}」格局，主线聚焦 ${topNames} 等高分方向，规避 ${weakNames} 等弱势补跌方向。`;

  return {
    overallBias,
    recommendedPositionPct,
    coreView,
    scenarios: [
      {
        name: '高开强攻',
        probability: bullProb,
        trigger: `早盘半小时放量超前日 15%，且 ${sectors[0]?.name || '领涨主线'} 出现前排一字加强`,
        strategy: '顺势锁定核心前排分歧回封机会，切忌盲目跟风后排杂毛',
        tone: 'bull',
      },
      {
        name: '震荡轮动',
        probability: neutralProb,
        trigger: '两市量能维持平稳，权重指数护盘、题材板块高低切换',
        strategy: `围绕 ${topNames} 做均线低吸与 T+0，高潮脉冲兑现`,
        tone: 'neutral',
      },
      {
        name: '低开探底',
        probability: bearProb,
        trigger: `跌停家数开盘迅速扩容超 ${Math.max(25, Math.round(stats.limitDownCount * 0.6))} 家或封板率跌破 60%`,
        strategy: '优先收缩高位亏损头寸，等待恐慌盘出清与冰点拐点信号',
        tone: 'bear',
      },
    ],
    keyLevels,
    watchPoints: [
      `竞价阶段盯紧连板高标（当前最高 ${marketSentiment.maxBoardHeight} 板）溢价率及核按钮家数。`,
      `观察前一日跌停股是否出现大面积撬板修复，确认短线亏钱效应是否收敛。`,
      `量能门槛：若沪深两市午盘前成交额显著萎缩，避免对日内脉冲板块追涨。`,
    ],
  };
}

export function inferLimitCapPct(thscode: string): number {
  if (thscode.endsWith('.BJ')) return 30;
  if (thscode.startsWith('300') || thscode.startsWith('301') || thscode.startsWith('688')) return 20;
  return 10;
}

export function summarizeLimitBreaks(
  items: LimitBreakStock[],
  stats: MarketLimitStats
): LimitBreakSummary {
  const count = Math.max(stats.limitBreakCount, items.length);
  const denom = Math.max(1, stats.limitUpCount + stats.limitBreakCount);
  const brokenRatePct = round((stats.limitBreakCount / denom) * 100, 1);

  if (items.length === 0) {
    return {
      count,
      avgPctChange: 0,
      avgDrawdownPct: 0,
      bigLossCount: 0,
      brokenRatePct,
      riskLevel: brokenRatePct >= 30 ? 'severe' : brokenRatePct >= 20 ? 'caution' : 'mild',
      riskLabel: brokenRatePct >= 30 ? '大面蔓延' : brokenRatePct >= 20 ? '分歧偏大' : '温和可控',
      note: `今日炸板 ${count} 家（炸板率 ${brokenRatePct.toFixed(1)}%），暂无个股明细回撤样本。`,
    };
  }

  const avgPctChange = round(items.reduce((acc, x) => acc + x.pctChange, 0) / items.length, 2);
  const avgDrawdownPct = round(
    items.reduce((acc, x) => acc + x.drawdownFromLimitPct, 0) / items.length,
    2
  );
  const bigLossCount = items.filter((x) => x.pctChange < 2).length;
  const bigLossRatio = bigLossCount / items.length;

  let riskLevel: LimitBreakSummary['riskLevel'] = 'mild';
  let riskLabel: LimitBreakSummary['riskLabel'] = '温和可控';
  if (avgDrawdownPct >= 7.5 || bigLossRatio >= 0.45 || brokenRatePct >= 32) {
    riskLevel = 'severe';
    riskLabel = '大面蔓延';
  } else if (avgDrawdownPct >= 4.5 || bigLossRatio >= 0.25 || brokenRatePct >= 22) {
    riskLevel = 'caution';
    riskLabel = '分歧偏大';
  }

  const note = `炸板 ${count} 家（炸板率 ${brokenRatePct.toFixed(1)}%），样本均涨 ${avgPctChange >= 0 ? '+' : ''}${avgPctChange.toFixed(2)}%，距涨停平均回落 ${avgDrawdownPct.toFixed(2)}%，涨幅<2%“大面” ${bigLossCount} 家。`;
  return {
    count,
    avgPctChange,
    avgDrawdownPct,
    bigLossCount,
    brokenRatePct,
    riskLevel,
    riskLabel,
    note,
  };
}

export function aggregateAnomalyKeywords(anomalies: StockAnomalyItem[]): AnomalyKeywordStat[] {
  const map = new Map<string, { count: number; stocks: string[]; tag: string }>();
  for (const a of anomalies) {
    for (const rawKw of a.keywords) {
      const kw = rawKw.trim();
      if (!kw || kw.length < 2 || kw.length > 12) continue;
      const cur = map.get(kw) || { count: 0, stocks: [], tag: a.tagName || '异动' };
      cur.count += 1;
      if (cur.stocks.length < 3 && !cur.stocks.includes(a.name)) cur.stocks.push(a.name);
      map.set(kw, cur);
    }
  }
  return [...map.entries()]
    .map(([keyword, info]) => ({
      keyword,
      count: info.count,
      sampleStocks: info.stocks,
      sampleTag: info.tag,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);
}

export function scoreConcepts(
  conceptSnapshots: SectorRaw[],
  limitUpPool: LimitUpStock[],
  dragonTigerList: DragonTigerStock[],
  stockConceptMap: Map<string, string[]>,
  anomalies: StockAnomalyItem[]
): ConceptScore[] {
  if (conceptSnapshots.length === 0) return [];
  const maxTurnover = Math.max(...conceptSnapshots.map((c) => c.turnoverYi), 1);

  const anomalyByCode = new Map<string, StockAnomalyItem>();
  for (const a of anomalies) anomalyByCode.set(a.thscode, a);

  return conceptSnapshots
    .map((c) => {
      const matchedLU = limitUpPool.filter((st) => {
        const list = stockConceptMap.get(st.thscode) || [];
        return list.includes(c.thscode) || list.includes(c.name);
      });
      const matchedLHB = dragonTigerList.filter((st) => {
        const list = stockConceptMap.get(st.thscode) || [];
        return list.includes(c.thscode) || list.includes(c.name) || st.concepts.includes(c.name);
      });
      const lhbNetWan = matchedLHB.reduce((acc, st) => acc + st.netValueWan, 0);

      const kwCount = new Map<string, number>();
      for (const st of [...matchedLU, ...matchedLHB]) {
        const an = anomalyByCode.get(st.thscode);
        for (const k of an?.keywords || []) {
          if (k.length >= 2 && k.length <= 10) kwCount.set(k, (kwCount.get(k) || 0) + 1);
        }
      }
      const anomalyKeywords = [...kwCount.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k]) => k);

      const momentum = clamp(12 + c.pctChange * 3.8, 0, 26);
      const catalyst = clamp(matchedLU.length * 6.5, 0, 34);
      const liquidity = clamp(
        (Math.log10(Math.max(c.turnoverYi, 1) + 1) / Math.log10(maxTurnover + 1)) * 20,
        2,
        20
      );
      const capital = clamp(10 + clamp(lhbNetWan / 20000, -1, 1) * 10, 0, 20);
      const score = Math.round(clamp(momentum + catalyst + liquidity + capital, 8, 99));

      const focusStocks: string[] = [];
      for (const st of [...matchedLU, ...matchedLHB]) {
        if (!focusStocks.includes(st.name) && focusStocks.length < 3) focusStocks.push(st.name);
      }

      return {
        thscode: c.thscode,
        name: c.name,
        pctChange: c.pctChange,
        turnoverYi: c.turnoverYi,
        score,
        limitUpMatches: matchedLU.length,
        lhbNetWan: round(lhbNetWan, 0),
        anomalyKeywords,
        focusStocks,
      };
    })
    .sort((a, b) => b.score - a.score || b.limitUpMatches - a.limitUpMatches)
    .slice(0, 12);
}

export function buildBriefArticle500(payload: MarketOverviewPayload): string {
  const sh = payload.indices.find((i) => i.thscode === '000001.SH');
  const cyb = payload.indices.find((i) => i.thscode === '399006.SZ');
  const kc = payload.indices.find((i) => i.thscode === '000688.SH');
  const top3 = payload.sectors.slice(0, 3);
  const bottom2 = payload.sectors.slice(-2);
  const focusStockNames = top3
    .flatMap((s) => s.focusStocks.map((f) => f.name))
    .slice(0, 4)
    .join('、');

  const di = payload.decisionInsights;
  const flowInTop = di?.moneyFlowSlopes?.topInflow?.slice(0, 2).map((x) => `${x.name}(${x.flowSlopePct >= 0 ? '+' : ''}${x.flowSlopePct}%/日)`).join('、');
  const flowPulse = di?.moneyFlowSlopes?.pulseRisks?.slice(0, 2).map((x) => x.name).join('、');
  const divItems = di?.leaderDivergence?.items?.filter((x) => x.status === 'leader_divergence').slice(0, 2).map((x) => x.name).join('、');
  const catchItems = di?.leaderDivergence?.items?.filter((x) => x.status === 'catch_up_opportunity').slice(0, 2).map((x) => x.name).join('、');
  const analog = di?.historicalAnalogs;
  const analogText =
    analog && analog.matchCount > 0
      ? `历史相似盘面匹配（近${analog.lookbackBars}日Top${analog.matchCount}）：T+1收涨概率${analog.horizons[0].winRatePct}%（均${analog.horizons[0].avgReturnPct >= 0 ? '+' : ''}${analog.horizons[0].avgReturnPct}%），T+5收涨概率${analog.horizons[2].winRatePct}%（均${analog.horizons[2].avgReturnPct >= 0 ? '+' : ''}${analog.horizons[2].avgReturnPct}%），统计倾向「${analog.biasLabel}」。`
      : '';

  const deepSentence = [
    flowInTop ? `资金斜率连续流入居前：${flowInTop}` : '',
    flowPulse ? `单日脉冲警惕：${flowPulse}` : '',
    catchItems ? `低位补涨雷达：${catchItems}` : '',
    divItems ? `龙头背离预警：${divItems}` : '',
  ]
    .filter(Boolean)
    .join('；');

  const lines = [
    `【${payload.tradeDate} A股收盘量化简报】`,

    `今日大盘呈现结构分化，上证指数报${sh?.lastPrice.toFixed(2) ?? '-'}点（${(sh?.pctChange ?? 0) >= 0 ? '+' : ''}${sh?.pctChange.toFixed(2) ?? '0'}%），创业板指报${cyb?.lastPrice.toFixed(2) ?? '-'}点（${(cyb?.pctChange ?? 0) >= 0 ? '+' : ''}${cyb?.pctChange.toFixed(2) ?? '0'}%），科创50报${kc?.lastPrice.toFixed(2) ?? '-'}点（${(kc?.pctChange ?? 0) >= 0 ? '+' : ''}${kc?.pctChange.toFixed(2) ?? '0'}%），核心指数合计成交约${Math.round(payload.totalTurnoverYi)}亿元。`,
    `情绪面方面，综合情绪评分${payload.marketSentiment.score}分，处于「${payload.marketSentiment.label}」区间。全市场涨停${payload.limitStats.limitUpCount}家、跌停${payload.limitStats.limitDownCount}家、炸板${payload.limitStats.limitBreakCount}家（平均回落${payload.limitBreakSummary.avgDrawdownPct.toFixed(1)}%，状态「${payload.limitBreakSummary.riskLabel}」），封板率${(payload.limitStats.sealRate * 100).toFixed(1)}%，连板最高高度${payload.marketSentiment.maxBoardHeight}板。`,
    `行业主线居前为：${top3.map((s) => `${s.name}(${s.score}分/${s.pctChange >= 0 ? '+' : ''}${s.pctChange.toFixed(2)}%)`).join('、')}；概念题材热度居前为：${payload.concepts.slice(0, 3).map((c) => `${c.name}(${c.limitUpMatches}板)`).join('、') || '主线轮动'}；弱势回避方向集中在${bottom2.map((s) => `${s.name}(${s.score}分/${s.pctChange.toFixed(2)}%)`).join('、')}。个股关注锚点：${focusStockNames || '前排连板与机构净买核心'}。`,
    ...(deepSentence || analogText ? [`深度挖掘：${[deepSentence, analogText].filter(Boolean).join('。')}`] : []),
    `明日展望：模型判断倾向「${payload.forecast.overallBias}」，综合建议总仓位控制在${di?.executiveDecision?.positionModel ? `${di.executiveDecision.positionModel.band}（已综合短线情绪${di.executiveDecision.positionModel.emotionAnchorPct}%、顶底估值${di.executiveDecision.positionModel.valuationAnchorPct}%与风控上限≤${di.executiveDecision.positionModel.riskCapPct}%）` : payload.forecast.recommendedPositionPct}。操作上聚焦主线分歧低吸，严控高位后排追涨，上证核心支撑${payload.forecast.keyLevels[0]?.support ?? '-'}、阻力${payload.forecast.keyLevels[0]?.resistance ?? '-'}。若早盘高标溢价良好且跌停收敛，可适度积极试错；反之继续以防守为主。`,
    `（量化模型自动生成，仅供参考，不提供任何建议。）`,
  ];

  return lines.join('\n\n');
}

const DOUYIN_BANNED_TERMS: [RegExp, string][] = [
  [/荐股|诊股|带单|跟单|喊单|老师|私信|加群|进群|微信|VX|vx|QQ|公众号|直播间|领资料|领福利|免费领/gi, ''],
  [/必涨|必买|稳赚|稳赢|躺赢|翻倍|暴涨|暴跌|绝对底|绝对顶|抄底|逃顶|上车|下车/gi, '波动'],
  [/推荐|建议买入|建议卖出|建议加仓|建议减仓|建议重仓|建议空仓|重仓|满仓|空仓|加仓|减仓|低吸|高抛|止盈|止损|买入|卖出|目标价|龙头股/gi, '观察'],
  [/\b\d{6}\.(?:SH|SZ|BJ)\b/gi, ''],
];

export function sanitizeDouyinCopy(raw: string): string {
  const disclaimer = '仅供参考，不提供任何建议。';
  let text = String(raw ?? '').replace(/\s+/g, ' ').trim();
  for (const [pattern, replacement] of DOUYIN_BANNED_TERMS) {
    text = text.replace(pattern, replacement);
  }
  // Remove standalone 6-digit stock codes that could trigger stock-picking filters
  text = text.replace(/(?<!\d)\d{6}(?!\d)/g, '');
  // Clean leftover punctuation duplicates
  text = text.replace(/[，,、；;]{2,}/g, '，').replace(/\s{2,}/g, ' ').trim();
  // Ensure disclaimer exists exactly once at the end
  text = text.replace(/（?仅供参考[，,]不(?:提供|构成)任何(?:投资)?建议。?）?/g, '').trim();
  const suffix = ` ${disclaimer}`;
  const maxBodyLen = Math.max(20, 200 - Array.from(suffix).length);
  const chars = Array.from(text);
  if (chars.length > maxBodyLen) {
    text = chars.slice(0, maxBodyLen - 1).join('').replace(/[，,、；;：:\s]+$/, '') + '。';
  } else if (text && !/[。！!？?]$/.test(text)) {
    text += '。';
  }
  return `${text}${suffix}`.trim();
}

function safeDouyinFlowTag(signal: string): string {
  switch (signal) {
    case 'accelerating':
      return '持续转强';
    case 'steady_inflow':
      return '连续偏暖';
    case 'one_day_pulse':
      return '单日脉冲';
    case 'steady_outflow':
      return '持续走弱';
    default:
      return '震荡平衡';
  }
}

function safeDouyinCycle(label?: string): string {
  if (!label) return '';
  return label
    .replace('冰点启动', '冰点初企')
    .replace('主升发酵', '偏暖扩散')
    .replace('高潮分歧', '高热分化')
    .replace('退潮期', '降温期')
    .replace('混沌震荡', '震荡期');
}

function safeDouyinTrend(label?: string): string {
  if (!label) return '';
  return label
    .replace('趋势顺风', '偏强运行')
    .replace('震荡摩擦', '震荡拉锯')
    .replace('破位防守', '偏弱防守');
}

function safeDouyinBias(bias?: string): string {
  if (bias === 'bull') return '偏强';
  if (bias === 'bear') return '偏弱';
  return '中性';
}

export function buildDouyinSummary200(payload: MarketOverviewPayload): string {
  const datePart = payload.tradeDate.slice(5).replace('-', '月') + '日';
  const sh = payload.indices.find((i) => i.thscode === '000001.SH');
  const cyb = payload.indices.find((i) => i.thscode === '399006.SZ');
  const shPct = sh ? `${sh.pctChange >= 0 ? '+' : ''}${sh.pctChange.toFixed(1)}%` : '0.0%';
  const cybPct = cyb ? `${cyb.pctChange >= 0 ? '+' : ''}${cyb.pctChange.toFixed(1)}%` : '0.0%';
  const turnoverWanYi = (payload.totalTurnoverYi / 10000).toFixed(2);
  const top2 = payload.sectors
    .slice(0, 2)
    .map((s) => s.name)
    .join('、');
  const vr = payload.topBottom?.overallVolumeRatio;
  const volPart = vr ? `量比${vr.toFixed(2)}` : '';

  const di = payload.decisionInsights;
  const cycleShort = safeDouyinCycle(di?.emotionCycle?.phaseLabel);
  const moodPart = `情绪${payload.marketSentiment.score}分(${cycleShort || payload.marketSentiment.label})`;

  const tr = di?.trendRisk;
  const trendPart = tr ? `${safeDouyinTrend(tr.modeLabel)}(MA20上${tr.aboveMa20Count}/${tr.totalIndices})` : '';

  const flowTop = di?.moneyFlowSlopes?.topInflow?.[0];
  const flowPulse = di?.moneyFlowSlopes?.pulseRisks?.[0];
  const flowPart = flowTop
    ? `斜率:${flowTop.name}${safeDouyinFlowTag(flowTop.signal)}`
    : flowPulse
      ? `留意${flowPulse.name}单日脉冲`
      : '';

  const ld = di?.leaderDivergence;
  const divPart = ld
    ? `同步${ld.resonanceCount}/扩散${ld.catchUpCount}/分歧${ld.divergenceCount}`
    : '';

  const analog = di?.historicalAnalogs;
  const analogPart =
    analog && analog.matchCount > 0
      ? `相似T+1收涨${analog.horizons[0].winRatePct.toFixed(0)}%/T+5:${analog.horizons[2].winRatePct.toFixed(0)}%(${safeDouyinBias(analog.bias)})`
      : '';

  const shLevel = payload.forecast.keyLevels[0];
  const levelPart = shLevel ? `参考区间${Math.round(shLevel.support)}-${Math.round(shLevel.resistance)}` : '';

  const parts = [
    `【${datePart}收评】上证${sh?.lastPrice.toFixed(0) ?? '-'}(${shPct})创业板${cybPct}，成交${turnoverWanYi}万亿${volPart ? `(${volPart})` : ''}`,
    `${moodPart}${trendPart ? `，${trendPart}` : ''}`,
    `涨停${payload.limitStats.limitUpCount}/跌停${payload.limitStats.limitDownCount}`,
    top2 ? `活跃:${top2}` : '',
    [flowPart, divPart].filter(Boolean).join('，'),
    analogPart,
    levelPart,
  ].filter(Boolean);

  return sanitizeDouyinCopy(parts.join('；') + '。');
}

export function buildDingTalkMarkdown(
  title: string,
  payload: MarketOverviewPayload,
  article: string,
  _douyinSummary?: string
): string {
  const top3 = payload.sectors.slice(0, 3);
  const weak2 = payload.sectors.slice(-2);
  const topConcepts = payload.concepts.slice(0, 3);
  const idxLines = payload.indexSentiments
    .slice(0, 4)
    .map((s) => {
      const raw = payload.indices.find((i) => i.thscode === s.thscode);
      return `> - **${s.shortName}**：${raw ? `${raw.lastPrice.toFixed(2)} (${raw.pctChange >= 0 ? '+' : ''}${raw.pctChange.toFixed(2)}%)` : '-'} ｜ 情绪 **${s.score}**（${s.label}）`;
    })
    .join('\n');

  const di = payload.decisionInsights;
  const flowLines: string[] = [];
  if (di?.moneyFlowSlopes && di.moneyFlowSlopes.historyCount > 0) {
    const ins = di.moneyFlowSlopes.topInflow.slice(0, 3).map((x) => `${x.name}(${x.flowSlopePct >= 0 ? '+' : ''}${x.flowSlopePct}%/日·${x.consecutiveInflowDays}日)`);
    const pulses = di.moneyFlowSlopes.pulseRisks.slice(0, 2).map((x) => x.name);
    const outs = di.moneyFlowSlopes.outflowRisks.slice(0, 2).map((x) => `${x.name}(${x.flowSlopePct}%/日)`);
    flowLines.push(
      `- **资金流 3/5 日斜率**：${ins.length > 0 ? `持续流入 ${ins.join(' · ')}` : '暂无持续多日流入行业'}${pulses.length > 0 ? ` ｜ 脉冲警惕 ${pulses.join('、')}` : ''}${outs.length > 0 ? ` ｜ 持续流出 ${outs.join('、')}` : ''}`
    );
  }
  if (di?.leaderDivergence) {
    const ld = di.leaderDivergence;
    const divNames = ld.items.filter((x) => x.status === 'leader_divergence').slice(0, 2).map((x) => x.name);
    const resNames = ld.items.filter((x) => x.status === 'resonance').slice(0, 2).map((x) => x.name);
    const catNames = ld.items.filter((x) => x.status === 'catch_up_opportunity').slice(0, 2).map((x) => x.name);
    flowLines.push(
      `- **背离与补涨雷达**：主升共振 ${resNames.length > 0 ? resNames.join('、') : `${ld.resonanceCount}个`} ｜ 低位补涨 ${catNames.length > 0 ? catNames.join('、') : `${ld.catchUpCount}个`} ｜ 龙头背离 ${divNames.length > 0 ? divNames.join('、') : `${ld.divergenceCount}个`}`
    );
  }
  if (di?.historicalAnalogs && di.historicalAnalogs.matchCount > 0) {
    const a = di.historicalAnalogs;
    flowLines.push(
      `- **历史相似盘面（Top${a.matchCount}/${a.lookbackBars}日）**：T+1 胜率 **${a.horizons[0].winRatePct}%**（均 ${a.horizons[0].avgReturnPct >= 0 ? '+' : ''}${a.horizons[0].avgReturnPct}%）｜ T+3 胜率 **${a.horizons[1].winRatePct}%** ｜ T+5 胜率 **${a.horizons[2].winRatePct}%**（均 ${a.horizons[2].avgReturnPct >= 0 ? '+' : ''}${a.horizons[2].avgReturnPct}%）→ **${a.biasLabel}**`
    );
  }
  if (di?.styleRatio) {
    const sr = di.styleRatio;
    const t60 = sr.forwardStats.find((s) => s.horizonDays === 60);
    flowLines.push(
      `- **${sr.growthName}/${sr.dividendName}比值顶底**：**${sr.currentRatio.toFixed(3)}**（${sr.percentileAll.toFixed(0)}%分位 / Z=${sr.zScoreAll >= 0 ? '+' : ''}${sr.zScoreAll.toFixed(2)}σ）→ **${sr.stageLabel} · ${sr.predictionLabel}**${t60 && t60.sampleCount > 0 ? `（历史同类T+60成长跑赢率 ${t60.ratioUpWinRatePct.toFixed(0)}%）` : ''}`
    );
  }
  if (di?.bottomChecklist) {
    const bc = di.bottomChecklist;
    const wl = bc.weeklyMainlines;
    flowLines.push(
      `- **历史底部清单（成熟度 ${bc.maturityPct}% · ${bc.stageLabel}）**：已满足 ${bc.metCount}/${bc.totalEvaluated} 项 ｜ ${bc.metSummary} ${bc.missingSummary}`
    );
    flowLines.push(
      `- **周度锁定牛市主线（${wl.weekKey}，锁至 ${wl.lockExpiresAt}）**：${wl.mainlines.slice(0, 3).map((m) => `${m.rank}.${m.name}`).join(' · ')}`
    );
  }
  if (di?.institutionalFutures && di.institutionalFutures.dataSource === 'fuyao_live') {
    const ft = di.institutionalFutures;
    const vText = ft.varieties
      .map((v) => `${v.indexName}期指(${v.varietyCode})${v.netChange >= 0 ? '+' : ''}${v.netChange}`)
      .join(' / ');
    flowLines.push(
      `- **期指机构净持仓（${ft.tradeDate}）**：合计净 **${ft.totalNet >= 0 ? '+' : ''}${ft.totalNet}手**（较前日 **${ft.totalNetChange >= 0 ? '+' : ''}${ft.totalNetChange}手** · ${ft.biasLabel}）｜ ${vText}`
    );
  }
  if (di?.capitalFlowStructure) {
    const cf = di.capitalFlowStructure;
    const mt = cf.marketTiers;
    if (cf.dataSource === 'eastmoney_live') {
      const bmSec = cf.bigMoneySectors.slice(0, 2).map((s) => `${s.name}(+${s.mainNetYi}亿)`).join('、');
      const rtSec = cf.retailInflowSectors.slice(0, 2).map((s) => `${s.name}(+${s.smallNetYi ?? 0}亿)`).join('、');
      flowLines.push(
        `- **四维资金结构（${cf.tradeDate}）**：主力 **${mt.mainNetYi >= 0 ? '+' : ''}${mt.mainNetYi}亿**（超大单 ${mt.superBigNetYi >= 0 ? '+' : ''}${mt.superBigNetYi}亿 / 大单 ${mt.bigNetYi >= 0 ? '+' : ''}${mt.bigNetYi}亿）｜ 散户小单 **${mt.smallNetYi >= 0 ? '+' : ''}${mt.smallNetYi}亿** ｜ 机构龙虎榜 ${mt.orgLhbNetYi >= 0 ? '+' : ''}${mt.orgLhbNetYi}亿`
      );
      if (bmSec || rtSec) {
        flowLines.push(
          `- **大额vs散户板块**：大额流入 ${bmSec || '—'} ｜ 散户接盘 ${rtSec || '—'}`
        );
      }
    }
  }

  return [
    `### ${title}`,
    `> **交易日**：${payload.tradeDate} ｜ **综合情绪**：${payload.marketSentiment.score} 分（${payload.marketSentiment.label}）`,
    `> **宽度与炸板**：涨停 ${payload.limitStats.limitUpCount} / 跌停 ${payload.limitStats.limitDownCount} / 炸板 ${payload.limitStats.limitBreakCount} ｜ 封板率 ${(payload.limitStats.sealRate * 100).toFixed(1)}% ｜ 均回落 ${payload.limitBreakSummary.avgDrawdownPct.toFixed(1)}%（${payload.limitBreakSummary.riskLabel}）`,
    '',
    '#### 核心指数情绪',
    idxLines,
    '',
    '#### 行业与概念评分',
    `- **行业主线**：${top3.map((s) => `${s.name} ${s.score}分`).join(' · ')}`,
    ...(topConcepts.length > 0
      ? [`- **热门概念**：${topConcepts.map((c) => `${c.name} ${c.score}分(${c.limitUpMatches}板)`).join(' · ')}`]
      : []),
    `- **注意回避**：${weak2.map((s) => `${s.name} ${s.score}分`).join(' · ')}`,
    ...(flowLines.length > 0 ? ['', '#### 深度决策雷达（资金斜率 · 背离补涨 · 相似胜率）', ...flowLines] : []),
    '',
    '#### 精炼复盘（约500字）',
    article,
    '',
    `#### 明日策略锚点`,
    `- **研判倾向**：${payload.forecast.overallBias} ｜ **建议仓位**：${di?.executiveDecision?.effectivePositionBand || payload.forecast.recommendedPositionPct}`,
    `- **量价环境**：量比 ${payload.topBottom?.overallVolumeRatio?.toFixed(2) ?? '-'}（${payload.topBottom?.overallVolumeLabel ?? '平稳'}）`,
    `- **触发条件**：${payload.forecast.scenarios[0]?.name}(${payload.forecast.scenarios[0]?.probability}%) / ${payload.forecast.scenarios[1]?.name}(${payload.forecast.scenarios[1]?.probability}%) / ${payload.forecast.scenarios[2]?.name}(${payload.forecast.scenarios[2]?.probability}%)`,
    '',
    '> 仅供参考，不提供任何建议。',
  ].join('\n');
}

export function buildDefaultAnalysisReport(payload: MarketOverviewPayload): DeepAnalysisReport {
  const article = buildBriefArticle500(payload);
  const douyinSummary = buildDouyinSummary200(payload);
  const top5 = payload.sectors.slice(0, 5);
  const bottom3 = payload.sectors.slice(-3);
  const title = `${payload.tradeDate} A股收评 · ${payload.marketSentiment.label}`;

  return {
    id: `rpt-${payload.tradeDate}-rule`,
    tradeDate: payload.tradeDate,
    createdAt: payload.updatedAt,
    generatedBy: 'quant_rule',
    headline: title,
    executiveSummary: `${payload.marketSentiment.summary} ${payload.forecast.coreView}`,
    marketDepthAnalysis: [
      `指数层面：上证与创业板分化显现，${payload.indexSentiments[0]?.shortName}${payload.indexSentiments[0]?.diagnosis ?? ''} 整体来看，权重与成长尚未形成同频放量共振。`,
      `短线生态：全市场封板率 ${(payload.limitStats.sealRate * 100).toFixed(1)}%，炸板 ${payload.limitStats.limitBreakCount} 家，连板天梯最高停留在 ${payload.marketSentiment.maxBoardHeight} 板，说明高位接力情绪趋于谨慎，资金偏好向首板及趋势核心切换。`,
      `资金结构：跌停家数达 ${payload.limitStats.limitDownCount} 家，部分高位题材及缺乏业绩支撑的方向出现集中兑现；龙虎榜显示机构与游资存在明显分歧，建议紧跟净买入持续性较强的板块。`,
    ],
    operationStrategy: {
      positionGuidance: payload.decisionInsights?.executiveDecision?.positionModel
        ? `综合建议总仓位控制在 ${payload.decisionInsights.executiveDecision.positionModel.band}（基准 ${payload.decisionInsights.executiveDecision.positionModel.centerPct}%；已综合情绪${payload.decisionInsights.executiveDecision.positionModel.emotionAnchorPct}%、顶底估值${payload.decisionInsights.executiveDecision.positionModel.valuationAnchorPct}%及风控上限≤${payload.decisionInsights.executiveDecision.positionModel.riskCapPct}%），以「控制回撤、去弱留强」为第一原则。`
        : `建议总仓位控制在 ${payload.forecast.recommendedPositionPct}，以「控制回撤、去弱留强」为第一原则。`,
      preferredDirections: top5.slice(0, 3).map((s) => `${s.name}（${s.score}分，${s.categoryLabel}）`),
      avoidDirections: bottom3.map((s) => `${s.name}（${s.score}分，${s.pctChange.toFixed(2)}%）`),
      executionRules: [
        '早盘 09:30–10:00 仅观察竞价反馈与承接力度，不急于追高一致性过强的开盘一字。',
        '若持有跌破 5 日线且放量走弱的非主线个股，反弹均线阻力位果断减仓。',
        '单票仓位上限 20%，保留灵活现金应对明日盘中可能出现的冰点转强窗口。',
      ],
    },
    sectorHighlights: top5.map((s) => ({
      name: s.name,
      score: s.score,
      thesis: s.reasoning,
      focusStocks: s.focusStocks.map((f) => `${f.name}（${f.tag}）`),
    })),
    tomorrowOutlook: {
      bias: payload.forecast.overallBias,
      summary: payload.forecast.coreView,
      scenarios: payload.forecast.scenarios,
      keyLevels: payload.forecast.keyLevels.map(
        (k) => `${k.name}：支撑 ${k.support} / 收盘 ${k.close} / 阻力 ${k.resistance}`
      ),
    },
    sentimentConclusion: `${payload.marketSentiment.score}分 · ${payload.marketSentiment.label}。${payload.marketSentiment.advice}`,
    briefArticle500: article,
    douyinSummary200: douyinSummary,
    dingtalkMarkdown: buildDingTalkMarkdown(title, payload, article, douyinSummary),
    wordCount: article.replace(/\s+/g, '').length,
  };
}

export function validateDingTalkWebhook(rawUrl: string): { valid: boolean; reason?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: '请填写钉钉机器人 Webhook 地址。' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Webhook 地址格式无效，请输入完整的 HTTPS 链接。' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: '安全校验失败：Webhook 必须使用 HTTPS 协议。' };
  }
  if (parsed.hostname !== 'oapi.dingtalk.com' || parsed.pathname !== '/robot/send') {
    return {
      valid: false,
      reason: '仅支持官方钉钉机器人接口（https://oapi.dingtalk.com/robot/send）。',
    };
  }
  if (!parsed.searchParams.get('access_token')) {
    return { valid: false, reason: '链接缺少 access_token 参数。' };
  }
  return { valid: true };
}

export function maskWebhookUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  try {
    const u = new URL(rawUrl);
    const token = u.searchParams.get('access_token') || '';
    const masked = token.length > 10 ? `${token.slice(0, 6)}••••${token.slice(-4)}` : '••••••';
    return `${u.origin}${u.pathname}?access_token=${masked}`;
  } catch {
    return '已配置（格式待确认）';
  }
}

export function getBeijingParts(now = new Date()): {
  dateStr: string;
  hour: number;
  minute: number;
  second: number;
  dayOfWeek: number; // 0 Sun..6 Sat
} {
  // Asia/Shanghai is permanently UTC+8 (no DST)
  const bjMs = now.getTime() + 8 * 3600 * 1000;
  const bj = new Date(bjMs);
  const y = bj.getUTCFullYear();
  const m = String(bj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(bj.getUTCDate()).padStart(2, '0');
  return {
    dateStr: `${y}-${m}-${d}`,
    hour: bj.getUTCHours(),
    minute: bj.getUTCMinutes(),
    second: bj.getUTCSeconds(),
    dayOfWeek: bj.getUTCDay(),
  };
}

export function getNextBeijingSchedule(
  targetHour = 18,
  targetMinute = 0,
  weekdaysOnly = true,
  now = new Date()
): { nextRunAtIso: string; label: string; countdownMs: number } {
  const bjNowMs = now.getTime() + 8 * 3600 * 1000;
  const bj = new Date(bjNowMs);
  const candidate = new Date(
    Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate(), targetHour, targetMinute, 0, 0)
  );
  if (candidate.getTime() <= bjNowMs) {
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }
  while (weekdaysOnly && (candidate.getUTCDay() === 0 || candidate.getUTCDay() === 6)) {
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }
  // Convert Beijing wall clock back to real UTC timestamp
  const realUtcMs = candidate.getTime() - 8 * 3600 * 1000;
  const countdownMs = Math.max(0, realUtcMs - now.getTime());
  const y = candidate.getUTCFullYear();
  const mo = String(candidate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(candidate.getUTCDate()).padStart(2, '0');
  const hh = String(targetHour).padStart(2, '0');
  const mm = String(targetMinute).padStart(2, '0');
  return {
    nextRunAtIso: new Date(realUtcMs).toISOString(),
    label: `${y}-${mo}-${d} ${hh}:${mm} (北京时间)`,
    countdownMs,
  };
}

/**
 * Authoritative Beijing-time trading-day guard for scheduled A-share pushes.
 * Skips Sat/Sun immediately and skips statutory holidays whenever Fuyao's latest
 * trade_date is older than today's Beijing calendar date.
 */
export function evaluateTradingDayPushGuard(params: {
  now?: Date;
  tradeDate?: string;
  dataSource?: 'fuyao_live' | 'cached_snapshot';
  force?: boolean;
}): { shouldPush: boolean; reason?: string; bjDateStr: string } {
  const bj = getBeijingParts(params.now ?? new Date());
  if (params.force) {
    return { shouldPush: true, bjDateStr: bj.dateStr };
  }
  if (bj.dayOfWeek === 0 || bj.dayOfWeek === 6) {
    return {
      shouldPush: false,
      bjDateStr: bj.dateStr,
      reason: `今日 ${bj.dateStr} 为周末休市，已跳过定时推送`,
    };
  }
  if (params.dataSource === 'cached_snapshot') {
    return {
      shouldPush: false,
      bjDateStr: bj.dateStr,
      reason: `未获取到实时行情（当前仅缓存快照），已跳过今日 ${bj.dateStr} 定时推送以免误发旧数据`,
    };
  }
  if (params.tradeDate && params.tradeDate !== bj.dateStr) {
    return {
      shouldPush: false,
      bjDateStr: bj.dateStr,
      reason: `今日 ${bj.dateStr} 非 A 股交易日（最新行情日期为 ${params.tradeDate}），已跳过定时推送`,
    };
  }
  return { shouldPush: true, bjDateStr: bj.dateStr };
}
