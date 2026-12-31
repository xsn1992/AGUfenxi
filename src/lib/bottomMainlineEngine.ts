import type {
  BottomChecklistItem,
  BottomChecklistPayload,
  BottomIndicatorStatus,
  BullMainlineItem,
  EmotionCycleMetrics,
  GrowthDividendRatioSummary,
  HistoricalBottomCase,
  InstitutionalFuturesPayload,
  LimitDownStructure,
  MarketCapitalFlowPayload,
  SectorScore,
  SmartMoneySummary,
  TopBottomPayload,
  TrendRiskSwitch,
  WeeklyBullMainlinePlan,
} from '../types/market';

export const HISTORICAL_BOTTOM_CASES: HistoricalBottomCase[] = [
  {
    period: '2005年6月（998点）',
    indexLow: '上证 998',
    drawdownPct: '-55.6%',
    keyTraits: '股权分置改革落地，破净股大面积出现，两市地量极致萎缩后长时间横盘磨底',
    ignitionSignal: '制度改革破局 + 成交量较底部均值放大 2 倍以上 + 券商/有色率先突围',
  },
  {
    period: '2008年10月（1664点）',
    indexLow: '上证 1664',
    drawdownPct: '-72.8%',
    keyTraits: 'PE/PB 极低估值出清，跌停潮集中释放，情绪进入极致冰点',
    ignitionSignal: '四万亿财政与降息降准双宽松 + 周期/基建/金融放量长阳启动',
  },
  {
    period: '2013年6月-2014年（1849点）',
    indexLow: '上证 1849',
    drawdownPct: '-46.7%',
    keyTraits: '钱荒砸出情绪与流动性冰点，主板长期低迷而创业板提前走出结构底',
    ignitionSignal: '降息周期开启 + 杠杆与流动性共振，互联网+/券商领涨大牛',
  },
  {
    period: '2019年1月（2440点）',
    indexLow: '上证 2440',
    drawdownPct: '-32.0%',
    keyTraits: '去杠杆+贸易摩擦双重压制，股权质押风险出清，破净与低估值占比创阶段新高',
    ignitionSignal: '政策转向宽信用 + 外资连续大幅净买 + 半导体/消费/核心资产开启主升',
  },
  {
    period: '2022年4月/10月（2863/2885点）',
    indexLow: '上证 2863',
    drawdownPct: '-23.3%',
    keyTraits: '成长估值与高位赛道急跌，双创大幅跑输红利，恐慌杀跌后双底夯实',
    ignitionSignal: '流动性边际宽松 + 产业催化（新能源/AI/出海）带动盈利预期修复',
  },
  {
    period: '2024年2月/9月（2635/2689点）',
    indexLow: '上证 2635',
    drawdownPct: '-29.0%',
    keyTraits: '微盘流动性冲击引发连板与杠杆急出清，创业板/红利比值触及多年极低赔率区',
    ignitionSignal: '稳市工具与降准降息超预期组合拳（9·24）+ 两市成交迅速破 1.5 万亿',
  },
];

export interface MarginSnapshotInput {
  date: string;
  balanceYi: number; // 两融余额 (亿元)
  ratioOfFloatCapPct: number; // 两融占流通市值比 (%)
  netBuyYi: number; // 融资净买入 (亿元)
}

function getStatusLabel(status: BottomIndicatorStatus): BottomChecklistItem['statusLabel'] {
  switch (status) {
    case 'met':
      return '已满足';
    case 'partial':
      return '部分满足';
    case 'unmet':
      return '未满足';
    case 'unavailable':
      return '待接入';
  }
}

export function getIsoWeekKey(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const dt = m
    ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
    : new Date();
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((dt.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function addCalendarDays(dateStr: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const dt = m
    ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
    : new Date();
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function buildWeeklyBullMainlines(params: {
  tradeDate: string;
  sectors: SectorScore[];
  smartMoney?: SmartMoneySummary;
  capitalFlow?: MarketCapitalFlowPayload;
  styleRatio?: GrowthDividendRatioSummary;
  maturityPct: number;
  validDays?: number;
}): WeeklyBullMainlinePlan {
  const validDays = Math.max(7, params.validDays ?? 7);
  const weekKey = getIsoWeekKey(params.tradeDate);
  const lockExpiresAt = addCalendarDays(params.tradeDate, validDays);

  const sectorBoost = (keywords: string[]): { boost: number; matched: string[] } => {
    const matched: string[] = [];
    let scoreSum = 0;
    let cnt = 0;
    for (const s of params.sectors) {
      if (keywords.some((kw) => s.name.includes(kw))) {
        matched.push(s.name);
        scoreSum += s.score;
        cnt += 1;
      }
    }
    if (params.capitalFlow?.bigMoneySectors) {
      for (const bm of params.capitalFlow.bigMoneySectors.slice(0, 8)) {
        if (keywords.some((kw) => bm.name.includes(kw))) {
          scoreSum += 12;
          if (!matched.includes(bm.name)) matched.push(bm.name);
        }
      }
    }
    const avg = cnt > 0 ? scoreSum / cnt : 50;
    const boost = Math.max(-8, Math.min(12, Math.round((avg - 52) * 0.45)));
    return { boost, matched: matched.slice(0, 3) };
  };

  const ratioLow = params.styleRatio ? params.styleRatio.percentile250d <= 35 : false;
  const ratioHigh = params.styleRatio ? params.styleRatio.percentileAll >= 70 : false;

  const definitions: Array<{
    id: string;
    name: string;
    category: BullMainlineItem['category'];
    baseScore: number;
    keywords: string[];
    stageLabel: BullMainlineItem['stageLabel'];
    thesis: string;
    catalysts: string;
    confirmationMetric: string;
    riskTrigger: string;
    fallbackSectors: string[];
  }> = [
    {
      id: 'ai_semis',
      name: 'AI 算力链与自主可控半导体',
      category: '科技成长',
      baseScore: 84 + (ratioLow ? 5 : 0),
      keywords: ['半导体', '电子', '通信', '计算机', '软件', '元件', '光学'],
      stageLabel: '核心长主线',
      thesis:
        '历次大牛市必有渗透率跃升的产业主线。AI 资本开支从海外算力外溢至国产算力芯片、光模块、先进封装与端侧应用，叠加自主可控替代周期，具备跨越数年的业绩与估值共振潜力。',
      catalysts: '国产算力/半导体设备订单兑现、大模型商业化应用加速、行业资本开支上修',
      confirmationMetric: '板块成交占全市场比例稳定 ≥12%，机构与超大单连续净流入',
      riskTrigger: '海外算力资本开支明显下修，或关键技术环节出口限制超预期收紧',
      fallbackSectors: ['半导体', '通信设备', '软件开发'],
    },
    {
      id: 'new_productivity',
      name: '高端制造、人形机器人与新质生产力',
      category: '高端制造',
      baseScore: 78 + (ratioLow ? 3 : 0),
      keywords: ['机器人', '自动化', '专用设备', '通用设备', '航天', '航空', '电网', '电池', '汽车'],
      stageLabel: '高弹性主线',
      thesis:
        '参照 2019-2021 新能源主升路径，具备全球工程师红利与规模化降本能力的高端制造（机器人核心部件、低空经济、电网升级与商业航天）最易在情绪转暖后接力形成戴维斯双击。',
      catalysts: '量产节点落地、电网投资与设备更新政策加速、出海订单高增长',
      confirmationMetric: '核心龙头突破 60 日均线且板块 20 日相对收益跑赢创业板指',
      riskTrigger: '量产进度反复推迟或行业价格战导致毛利率下滑',
      fallbackSectors: ['通用设备', '电网设备', '航天航空'],
    },
    {
      id: 'broker_procyclical',
      name: '非银券商与顺周期政策弹性',
      category: '政策顺周期',
      baseScore: 74 + (params.maturityPct >= 60 ? 6 : 0),
      keywords: ['证券', '保险', '金属', '有色', '小金属', '化工', '建筑', '建材'],
      stageLabel: '底部反转备选',
      thesis:
        '复盘 2005/2008/2014/2024 四轮大底反转，成交额放大与牛市预期启动的第一波旗手几乎均为券商+核心资源顺周期。适合在「放量突破信号」确认后捕捉 beta 弹性。',
      catalysts: '两市成交额重返 1.5 万亿以上、并购重组加速、宏观稳增长政策超预期加码',
      confirmationMetric: '券商板块放量突破并带动沪深300站稳 MA60，融资余额连续回升',
      riskTrigger: '成交额快速回落至地量区间，或政策力度低于市场预期',
      fallbackSectors: ['证券', '小金属', '有色金属'],
    },
    {
      id: 'dividend_core',
      name: '红利低波与高自由现金流央国企',
      category: '红利底仓',
      baseScore: 76 + (ratioHigh ? 6 : 0),
      keywords: ['银行', '煤炭', '电力', '航运', '港口', '公用', '家电'],
      stageLabel: '压舱石底仓',
      thesis:
        '在低利率与机构长钱（险资、养老金、耐心资本）持续入市背景下，稳定分红与高自由现金流资产是牛市蓄势期与震荡回撤期的核心压舱石，兼顾防御性与估值重塑。',
      catalysts: '长端利率下行、市值管理与分红指引强化、险资增配权益',
      confirmationMetric: '股息率相对 10 年期国债利差维持高位，板块回撤显著小于大盘',
      riskTrigger: '无风险利率快速上行或大宗商品/电价大幅下跌侵蚀现金流',
      fallbackSectors: ['银行', '电力', '港口航运'],
    },
    {
      id: 'biotech_consumption',
      name: '创新药出海与结构性消费修复',
      category: '医药消费',
      baseScore: 70 + (ratioLow ? 2 : 0),
      keywords: ['制药', '医药', '生物', '医疗', '酿酒', '食品', '旅游', '零售'],
      stageLabel: '底部反转备选',
      thesis:
        '医药与必选/服务消费历经多年估值压缩，筹码出清较为彻底。创新药 BD 出海兑现现金流，叠加内需托底政策，往往在牛市中后段迎来估值修复与补涨行情。',
      catalysts: '重磅海外授权交易落地、医保目录与支付端政策改善、社零增速企稳回升',
      confirmationMetric: '行业营收/利润增速拐点确认，北向与公募机构持股比例停止下滑并回升',
      riskTrigger: '集采降价超预期或居民消费意愿恢复偏慢',
      fallbackSectors: ['化学制药', '医疗器械', '酿酒行业'],
    },
  ];

  const mainlines: BullMainlineItem[] = definitions
    .map((def) => {
      const { boost, matched } = sectorBoost(def.keywords);
      return {
        id: def.id,
        rank: 0,
        name: def.name,
        category: def.category,
        convictionScore: Math.max(55, Math.min(96, def.baseScore + boost)),
        stageLabel: def.stageLabel,
        thesis: def.thesis,
        catalysts: def.catalysts,
        confirmationMetric: def.confirmationMetric,
        riskTrigger: def.riskTrigger,
        linkedSectors: matched.length > 0 ? matched : def.fallbackSectors,
      };
    })
    .sort((a, b) => b.convictionScore - a.convictionScore)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  const regimeSummary =
    params.maturityPct >= 65
      ? `本周（${weekKey}）锁定主线：当前底部特征较为成熟，建议以「${mainlines[0].name}」与「${mainlines[1].name}」作为未来牛市主攻弹性方向，辅以「${mainlines.find((m) => m.category === '红利底仓')?.name || '红利底仓'}」做底仓缓冲。`
      : `本周（${weekKey}）锁定主线：市场仍处于震荡磨底与结构验证期，中期主线锚定「${mainlines[0].name}」「${mainlines[1].name}」，磨底期保持红利底仓平衡，待放量信号确认后再强化券商顺周期弹性。`;

  return {
    weekKey,
    lockedAt: params.tradeDate,
    lockExpiresAt,
    validDays,
    isLocked: true,
    lockNote: `每周锁定一次（${weekKey}，有效期至 ${lockExpiresAt}），避免每日追涨杀跌频繁更换主线结论。`,
    regimeSummary,
    mainlines,
  };
}

export function evaluateBottomChecklist(params: {
  tradeDate: string;
  topBottom: TopBottomPayload;
  trendRisk?: TrendRiskSwitch;
  emotionCycle?: EmotionCycleMetrics;
  limitDownStructure?: LimitDownStructure;
  styleRatio?: GrowthDividendRatioSummary;
  smartMoney?: SmartMoneySummary;
  sectors: SectorScore[];
  margin?: MarginSnapshotInput | null;
  institutionalFutures?: InstitutionalFuturesPayload;
  capitalFlow?: MarketCapitalFlowPayload;
  lockedWeeklyMainlines?: WeeklyBullMainlinePlan | null;
}): BottomChecklistPayload {
  const {
    tradeDate,
    topBottom,
    trendRisk,
    emotionCycle,
    limitDownStructure,
    styleRatio,
    smartMoney,
    sectors,
    margin,
    institutionalFutures,
    capitalFlow,
  } = params;

  const indicators: BottomChecklistItem[] = [];

  // 1. 全市场顶底温度分位
  {
    const score = topBottom.overallRiskScore;
    const status: BottomIndicatorStatus =
      score <= 30 ? 'met' : score <= 45 ? 'partial' : 'unmet';
    indicators.push({
      id: 'overall_risk_score',
      category: '估值',
      name: '全市场顶底温度位置',
      historicalRule: '历史大底通常 ≤30 分（2019/2022/2024 极端低点均在 15-30 区间）',
      currentReading: `${score} 分（${topBottom.overallStageLabel}）`,
      status,
      statusLabel: getStatusLabel(status),
      weight: 18,
      progressPct: Math.max(0, Math.min(100, Math.round(((100 - score) / 75) * 100))),
      detail:
        status === 'met'
          ? '八大指数整体处于历史低位/超跌区域，具备底部赔率优势。'
          : status === 'partial'
            ? '处于偏低蓄势带，仍有进一步向下震荡探底或反复磨底的可能。'
            : '整体温度偏高或处于中性偏热区，不属于历史大底左侧低吸窗口。',
      sourceNote: '同花顺八大指数日线多因子',
    });
  }

  // 2. 趋势均线破位与出清程度
  {
    const above20 = trendRisk?.aboveMa20Count ?? 0;
    const above60 = trendRisk?.aboveMa60Count ?? 0;
    const total = Math.max(1, trendRisk?.totalIndices ?? 8);
    const avgDd = trendRisk?.avgDrawdownFrom60dHighPct ?? 0;
    const status: BottomIndicatorStatus =
      above60 <= 1 && above20 <= 2
        ? 'met'
        : above60 <= 3 && above20 <= 4
          ? 'partial'
          : 'unmet';
    indicators.push({
      id: 'trend_washout',
      category: '趋势',
      name: '趋势均线出清与回撤',
      historicalRule: '底部区域常表现为 ≤2/8 指数站上 MA20、≤1/8 站上 MA60（右侧拐点再重新站回）',
      currentReading: `MA20上 ${above20}/${total} · MA60上 ${above60}/${total} · 均回撤 ${avgDd.toFixed(1)}%`,
      status,
      statusLabel: getStatusLabel(status),
      weight: 12,
      progressPct: Math.max(0, Math.min(100, Math.round(((total - above60) / total) * 65 + ((total - above20) / total) * 35))),
      detail:
        status === 'met'
          ? '趋势筹码已充分出清，但需等待放量站回 MA20 确认右侧启动。'
          : '部分指数仍运行于均线上方，调整充分度与一致出清信号尚未完全到位。',
      sourceNote: '同花顺八大指数 MA20/MA60',
    });
  }

  // 3. 成交量能（地量萎缩或底部放量突破）
  {
    const vr = topBottom.overallVolumeRatio;
    const lowVolCnt = topBottom.indices.filter((i) => i.technicals.volRatioToday <= 0.85).length;
    let status: BottomIndicatorStatus = 'unmet';
    let reading = `均量比 ${vr.toFixed(2)} · 缩量指数 ${lowVolCnt}/8`;
    let progress = 30;
    if (vr <= 0.78 || lowVolCnt >= 5) {
      status = 'met';
      progress = 92;
      reading += '（地量信号显现）';
    } else if (vr >= 1.25 && topBottom.overallRiskScore <= 40) {
      status = 'met';
      progress = 96;
      reading += '（低位放量启动）';
    } else if (vr <= 0.92 || lowVolCnt >= 3) {
      status = 'partial';
      progress = 62;
      reading += '（接近缩量区）';
    }
    indicators.push({
      id: 'volume_regime',
      category: '量能',
      name: '地量窒息 / 低位放量确认',
      historicalRule: '历史底部常经历「极度缩量（量比≤0.78）」磨底，或低位出现「量比≥1.25」放量长阳点火',
      currentReading: reading,
      status,
      statusLabel: getStatusLabel(status),
      weight: 14,
      progressPct: progress,
      detail:
        vr <= 0.78
          ? '抛压明显衰减接近地量区，仍需关注后续放量阳线作为启动确认。'
          : vr >= 1.25 && topBottom.overallRiskScore <= 40
            ? '低位放量信号已触发，资金承接与右侧点火特征较强。'
            : '量能尚未极致萎缩也未出现放量突破，磨底换手可能仍需时间。',
      sourceNote: '同花顺指数 20 日均量比',
    });
  }

  // 4. 创业板 / 红利比值极值分位
  if (styleRatio) {
    const p250 = styleRatio.percentile250d;
    const pAll = styleRatio.percentileAll;
    const status: BottomIndicatorStatus =
      p250 <= 20 || pAll <= 25
        ? 'met'
        : p250 <= 40 || pAll <= 45
          ? 'partial'
          : 'unmet';
    indicators.push({
      id: 'style_ratio_extreme',
      category: '风格',
      name: `成长/红利比值分位（${styleRatio.dividendName}）`,
      historicalRule: '历史底部末期常见成长大幅跑输红利（近1年分位 ≤20% 或 5年分位 ≤25%），酝酿风格切换',
      currentReading: `比值 ${styleRatio.currentRatio.toFixed(3)} · 近1年 ${p250.toFixed(0)}% / 5年 ${pAll.toFixed(0)}%`,
      status,
      statusLabel: getStatusLabel(status),
      weight: 14,
      progressPct: Math.max(0, Math.min(100, Math.round(100 - Math.min(p250, pAll)))),
      detail:
        p250 <= 20
          ? `近 1 年维度成长相对${styleRatio.dividendName}已压缩至极端低分位，成长左侧赔率正在累积。`
          : `长期维度处于 ${pAll.toFixed(0)}% 分位，尚未全面进入极端低赔率区。`,
      sourceNote: `${styleRatio.growthCode} / ${styleRatio.dividendCode}`,
    });
  }

  // 5. 情绪周期与跌停恐慌出清
  {
    const phase = emotionCycle?.phase;
    const ldCount = limitDownStructure?.totalCount ?? 0;
    const pressure = limitDownStructure?.pressureLevel;
    let status: BottomIndicatorStatus = 'unmet';
    let progress = 35;
    if (phase === 'ice_start') {
      status = 'met';
      progress = 95;
    } else if (phase === 'ebb_tide' && (pressure === 'severe' || ldCount >= 35)) {
      status = 'partial';
      progress = 68;
    } else if (phase === 'ebb_tide' || phase === 'chaos') {
      status = 'partial';
      progress = 50;
    }
    indicators.push({
      id: 'emotion_washout',
      category: '情绪',
      name: '短线恐慌出清与冰点拐点',
      historicalRule: '大底前常经历退潮期高标补跌与跌停放量释放，随后转入「冰点启动」',
      currentReading: `${emotionCycle?.phaseLabel || '震荡'} · 跌停 ${ldCount} 家（${limitDownStructure?.pressureLabel || '一般'}）`,
      status,
      statusLabel: getStatusLabel(status),
      weight: 12,
      progressPct: progress,
      detail:
        phase === 'ice_start'
          ? '情绪已走出恐慌进入冰点修复窗口，短线抛压衰减明显。'
          : phase === 'ebb_tide'
            ? '仍处于退潮释放期，需等待跌停家数明显收敛与情绪止跌企稳。'
            : '短线未现极致恐慌出清，仍需观察高标与亏钱效应演化。',
      sourceNote: '同花顺涨跌停与连板梯队',
    });
  }

  // 6. 两融杠杆占比（实盘东财数据）
  if (margin && margin.ratioOfFloatCapPct > 0) {
    const r = margin.ratioOfFloatCapPct;
    const status: BottomIndicatorStatus = r <= 2.1 ? 'met' : r <= 2.55 ? 'partial' : 'unmet';
    indicators.push({
      id: 'margin_leverage',
      category: '杠杆',
      name: '两融余额占流通市值比',
      historicalRule: '历史大底常见去杠杆至 ≤2.1%；高位狂热区常 >2.8%',
      currentReading: `${r.toFixed(2)}%（余额 ${margin.balanceYi.toFixed(0)}亿 · 净买 ${margin.netBuyYi >= 0 ? '+' : ''}${margin.netBuyYi.toFixed(0)}亿）`,
      status,
      statusLabel: getStatusLabel(status),
      weight: 12,
      progressPct: Math.max(0, Math.min(100, Math.round(((3.2 - r) / 1.3) * 100))),
      detail:
        status === 'met'
          ? '杠杆资金已明显降温，踩踏风险显著释放。'
          : status === 'partial'
            ? '杠杆处于历史中性偏高过渡带，去杠杆出清尚不彻底。'
            : '两融占流通市值比偏高，杠杆筹码仍偏拥挤，未见典型大底去杠杆特征。',
      sourceNote: `东财两融汇总（${margin.date}）`,
    });
  } else {
    indicators.push({
      id: 'margin_leverage',
      category: '杠杆',
      name: '两融余额占流通市值比',
      historicalRule: '历史大底常见去杠杆至 ≤2.1%；高位狂热区常 >2.8%',
      currentReading: '暂未拉取到最新两融汇总',
      status: 'unavailable',
      statusLabel: '待接入',
      weight: 0,
      progressPct: 0,
      detail: '待两融汇总接口响应后自动纳入底部评估。',
      sourceNote: '东财两融汇总',
    });
  }

  // 7. 机构与主力大额资金逆势承接
  {
    const orgYi = (smartMoney?.totalOrgNetWan ?? 0) / 10000;
    const isLhbFallbackOnly = capitalFlow?.marketTiers.label === '仅龙虎榜可得';
    const hasLiveAgg =
      capitalFlow?.dataSource === 'eastmoney_live' && !isLhbFallbackOnly;
    const mainYi = hasLiveAgg ? capitalFlow.marketTiers.mainNetYi : null;
    const superYi = hasLiveAgg ? capitalFlow.marketTiers.superBigNetYi : null;
    let status: BottomIndicatorStatus = 'unmet';
    let progress = 25;
    if (
      (mainYi !== null && mainYi > 30) ||
      (!isLhbFallbackOnly && orgYi > 1.5 && (mainYi === null || mainYi >= -10))
    ) {
      status = 'met';
      progress = 90;
    } else if (
      orgYi > 0 ||
      (superYi !== null && superYi > 0) ||
      (mainYi !== null && mainYi > -80)
    ) {
      status = 'partial';
      progress = 58;
    }
    const reading =
      mainYi !== null
        ? `两市主力 ${mainYi >= 0 ? '+' : ''}${mainYi.toFixed(1)}亿 · 超大单 ${superYi! >= 0 ? '+' : ''}${superYi!.toFixed(1)}亿 · 龙虎榜机构 ${orgYi >= 0 ? '+' : ''}${orgYi.toFixed(2)}亿`
        : isLhbFallbackOnly
          ? `龙虎榜机构 ${orgYi >= 0 ? '+' : ''}${orgYi.toFixed(2)}亿（两市汇总限流待刷）`
          : `龙虎榜机构净买 ${orgYi >= 0 ? '+' : ''}${orgYi.toFixed(2)}亿`;
    indicators.push({
      id: 'smart_money_absorption',
      category: '资金',
      name: '机构与大额主力资金承接',
      historicalRule: '历史底部拐点往往伴随机构席位与超大单持续逆势净买入，而非散户单边接盘',
      currentReading: reading,
      status,
      statusLabel: getStatusLabel(status),
      weight: 10,
      progressPct: progress,
      detail:
        status === 'met'
          ? '机构/大额主力呈现明显净流入承接，具备聪慧资金左侧或拐点托底特征。'
          : status === 'partial'
            ? isLhbFallbackOnly
              ? '两市盘后分档汇总暂受限流，仅龙虎榜机构呈净买入，待汇总恢复后复核。'
              : '大额资金分歧中局部回流，尚未形成全面一致性抢筹。'
            : '主力与机构资金净流出，底部反转仍缺乏长钱/大资金合力共振。',
      sourceNote: mainYi !== null ? '东财主力资金流 + 同花顺龙虎榜' : '同花顺龙虎榜机构席位',
    });
  }

  // 8. 股指期货机构净多空变化
  if (institutionalFutures && institutionalFutures.dataSource === 'fuyao_live') {
    const netChg = institutionalFutures.totalNetChange;
    const status: BottomIndicatorStatus =
      netChg > 1500 ? 'met' : netChg >= -800 ? 'partial' : 'unmet';
    indicators.push({
      id: 'futures_institutional_shift',
      category: '资金',
      name: '期指机构净多空单日变化',
      historicalRule: '磨底转强前常出现四大期指（沪深300IF/上证50IH/中证500IC/中证1000IM）机构净空单连续收敛或净多大幅增加',
      currentReading: `总净持仓 ${institutionalFutures.totalNet >= 0 ? '+' : ''}${institutionalFutures.totalNet}手 · 较昨日 ${netChg >= 0 ? '+' : ''}${netChg}手`,
      status,
      statusLabel: getStatusLabel(status),
      weight: 8,
      progressPct: Math.max(0, Math.min(100, Math.round(50 + netChg / 100))),
      detail:
        netChg > 1500
          ? '机构空单明显回补或多头加仓，衍生品端释放底部偏暖信号。'
          : netChg >= -800
            ? '机构多空变动温和，暂未出现极端押注。'
            : '机构空头仍在加码，短线对冲防御情绪偏重。',
      sourceNote: '同花顺扶摇 CFFEX 期货持仓',
    });
  } else {
    indicators.push({
      id: 'futures_institutional_shift',
      category: '资金',
      name: '期指机构净多空单日变化',
      historicalRule: '磨底转强前常出现四大期指（沪深300IF/上证50IH/中证500IC/中证1000IM）机构净空单连续收敛或净多大幅增加',
      currentReading: '等待盘后结算持仓更新',
      status: 'unavailable',
      statusLabel: '待接入',
      weight: 0,
      progressPct: 0,
      detail: '若中金所盘后持仓尚未发布或接口暂不可用，不计入总分权重。',
      sourceNote: '同花顺扶摇期货接口',
    });
  }

  const evaluated = indicators.filter((x) => x.status !== 'unavailable');
  const metItems = evaluated.filter((x) => x.status === 'met');
  const partialItems = evaluated.filter((x) => x.status === 'partial');
  const unmetItems = evaluated.filter((x) => x.status === 'unmet');

  const totalWeight = evaluated.reduce((s, x) => s + Math.max(1, x.weight), 0) || 1;
  const weightedScore = evaluated.reduce((s, x) => {
    const credit = x.status === 'met' ? 1 : x.status === 'partial' ? 0.52 : 0.1;
    return s + credit * Math.max(1, x.weight);
  }, 0);
  const maturityPct = Math.round((weightedScore / totalWeight) * 100);

  const stageLabel: BottomChecklistPayload['stageLabel'] =
    maturityPct >= 72
      ? '大底左侧蓄势'
      : maturityPct >= 50
        ? '磨底验证中'
        : maturityPct >= 34
          ? '结构震荡'
          : '偏热非底部';

  const metNames = metItems.map((i) => i.name).slice(0, 4);
  const missNames = [...unmetItems, ...partialItems].map((i) => i.name).slice(0, 4);
  const metSummary =
    metNames.length > 0 ? `已满足 ${metItems.length} 项：${metNames.join('、')}。` : '当前暂无完全满足的历史大底硬指标。';
  const missingSummary =
    missNames.length > 0 ? `仍欠缺/待巩固：${missNames.join('、')}。` : '全部已评估底部指标均已就绪。';

  const summary = `对照 A 股历次大底（998/1664/1849/2440/2863/2635），当前底部成熟度 ${maturityPct}%（${stageLabel}）。${metSummary}${missingSummary}`;

  // Reuse locked weekly mainlines if passed and still valid (at least 7 days!)
  const weeklyMainlines =
    params.lockedWeeklyMainlines &&
    params.lockedWeeklyMainlines.lockExpiresAt > tradeDate &&
    params.lockedWeeklyMainlines.mainlines.length >= 3
      ? { ...params.lockedWeeklyMainlines, isLocked: true }
      : buildWeeklyBullMainlines({
          tradeDate,
          sectors,
          smartMoney,
          capitalFlow,
          styleRatio,
          maturityPct,
        });

  return {
    tradeDate,
    metCount: metItems.length,
    partialCount: partialItems.length,
    unmetCount: unmetItems.length,
    totalEvaluated: evaluated.length,
    maturityPct,
    stageLabel,
    summary,
    metSummary,
    missingSummary,
    marginBalanceYi: margin?.balanceYi ?? null,
    marginRatioPct: margin?.ratioOfFloatCapPct ?? null,
    marginNetBuyYi: margin?.netBuyYi ?? null,
    marginDate: margin?.date ?? null,
    indicators,
    historicalCases: HISTORICAL_BOTTOM_CASES,
    weeklyMainlines,
  };
}
