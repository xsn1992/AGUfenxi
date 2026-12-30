import { GoogleGenAI } from '@google/genai';
import type { DeepAnalysisReport, MarketOverviewPayload } from '../src/types/market';
import { buildDingTalkMarkdown, buildDouyinSummary200, sanitizeDouyinCopy } from '../src/lib/quantEngine';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('未检测到 GEMINI_API_KEY 环境变量，请先在 Settings > Secrets 中配置。');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function generateGeminiDeepReport(
  payload: MarketOverviewPayload
): Promise<DeepAnalysisReport> {
  const ai = getGeminiClient();

  const digest = {
    tradeDate: payload.tradeDate,
    totalTurnoverYi: payload.totalTurnoverYi,
    marketSentiment: {
      score: payload.marketSentiment.score,
      label: payload.marketSentiment.label,
      maxBoardHeight: payload.marketSentiment.maxBoardHeight,
      components: payload.marketSentiment.components,
    },
    limitStats: payload.limitStats,
    indices: payload.indices.map((idx, i) => ({
      name: idx.name,
      close: idx.lastPrice,
      pctChange: idx.pctChange,
      turnoverYi: idx.turnoverYi,
      sentimentScore: payload.indexSentiments[i]?.score,
      sentimentLabel: payload.indexSentiments[i]?.label,
      support: payload.indexSentiments[i]?.support,
      resistance: payload.indexSentiments[i]?.resistance,
    })),
    topSectors: payload.sectors.slice(0, 8).map((s) => ({
      name: s.name,
      score: s.score,
      pctChange: s.pctChange,
      turnoverYi: s.turnoverYi,
      limitUpMatches: s.limitUpMatches,
      lhbNetWan: s.lhbNetWan,
      reasoning: s.reasoning,
      focusStocks: s.focusStocks.map((f) => `${f.name}(${f.tag},${f.metric})`),
    })),
    bottomSectors: payload.sectors.slice(-5).map((s) => ({
      name: s.name,
      score: s.score,
      pctChange: s.pctChange,
      turnoverYi: s.turnoverYi,
    })),
    dragonTigerHighlights: payload.dragonTigerList.slice(0, 8).map((d) => ({
      name: d.name,
      pctChange: d.pctChange,
      netValueWan: d.netValueWan,
      orgNetValueWan: d.orgNetValueWan,
      concepts: d.concepts,
    })),
    limitUpSample: payload.limitUpPool.slice(0, 10).map((u) => ({
      name: u.name,
      days: u.continueText,
      reason: u.reason,
      sealMoneyWan: u.sealMoneyWan,
    })),
    topConcepts: payload.concepts.slice(0, 8).map((c) => ({
      name: c.name,
      score: c.score,
      pctChange: c.pctChange,
      turnoverYi: c.turnoverYi,
      limitUpMatches: c.limitUpMatches,
      lhbNetWan: c.lhbNetWan,
      anomalyKeywords: c.anomalyKeywords,
      focusStocks: c.focusStocks,
    })),
    limitBreakSummary: payload.limitBreakSummary,
    anomalyKeywords: payload.anomalyKeywords.slice(0, 8).map((k) => ({
      keyword: k.keyword,
      count: k.count,
      sampleTag: k.sampleTag,
      sampleStocks: k.sampleStocks,
    })),
    topBottom: {
      overallStageLabel: payload.topBottom.overallStageLabel,
      overallRiskScore: payload.topBottom.overallRiskScore,
      overallVolumeRatio: payload.topBottom.overallVolumeRatio,
      overallVolumeLabel: payload.topBottom.overallVolumeLabel,
      recommendedTotalPositionBand: payload.topBottom.recommendedTotalPositionBand,
      indices: payload.topBottom.indices.map((a) => ({
        name: a.name,
        stageLabel: a.stageLabel,
        riskPositionScore: a.riskPositionScore,
        suggestedPositionBand: a.suggestedPositionBand,
        bottomAnchor: a.bottomAnchor,
        topAnchor: a.topAnchor,
        rsi14: a.technicals.rsi14,
        pricePercentile: a.technicals.pricePercentile,
        volRatioToday: a.technicals.volRatioToday,
        volumePriceLabel: a.technicals.volumePriceLabel,
        obvDivergenceLabel: a.technicals.obvDivergenceLabel,
        vwap20: a.technicals.vwap20,
      })),
    },
    decisionInsights: payload.decisionInsights
      ? {
          executiveDecision: payload.decisionInsights.executiveDecision
            ? {
                signalLabel: payload.decisionInsights.executiveDecision.signalLabel,
                effectivePositionBand: payload.decisionInsights.executiveDecision.effectivePositionBand,
                hasConflict: payload.decisionInsights.executiveDecision.hasConflict,
                coreThesis: payload.decisionInsights.executiveDecision.coreThesis,
              }
            : null,
          emotionCycle: payload.decisionInsights.emotionCycle?.phaseLabel ?? null,
          trendRisk: payload.decisionInsights.trendRisk
            ? {
                modeLabel: payload.decisionInsights.trendRisk.modeLabel,
                aboveMa20Count: payload.decisionInsights.trendRisk.aboveMa20Count,
                totalIndices: payload.decisionInsights.trendRisk.totalIndices,
                riskCapPositionPct: payload.decisionInsights.trendRisk.riskCapPositionPct,
              }
            : null,
          moneyFlowSlopes: payload.decisionInsights.moneyFlowSlopes
            ? {
                topInflow: payload.decisionInsights.moneyFlowSlopes.topInflow
                  .slice(0, 3)
                  .map((x) => `${x.name}(${x.flowSlopePct}%/日,${x.signalLabel})`),
                pulseRisks: payload.decisionInsights.moneyFlowSlopes.pulseRisks
                  .slice(0, 2)
                  .map((x) => x.name),
                outflowRisks: payload.decisionInsights.moneyFlowSlopes.outflowRisks
                  .slice(0, 2)
                  .map((x) => `${x.name}(${x.flowSlopePct}%/日)`),
              }
            : null,
          leaderDivergence: payload.decisionInsights.leaderDivergence
            ? {
                resonanceCount: payload.decisionInsights.leaderDivergence.resonanceCount,
                catchUpCount: payload.decisionInsights.leaderDivergence.catchUpCount,
                divergenceCount: payload.decisionInsights.leaderDivergence.divergenceCount,
                highlights: payload.decisionInsights.leaderDivergence.items
                  .slice(0, 5)
                  .map((x) => `${x.name}:${x.statusLabel}`),
              }
            : null,
          historicalAnalogs: payload.decisionInsights.historicalAnalogs
            ? {
                lookbackBars: payload.decisionInsights.historicalAnalogs.lookbackBars,
                matchCount: payload.decisionInsights.historicalAnalogs.matchCount,
                biasLabel: payload.decisionInsights.historicalAnalogs.biasLabel,
                horizons: payload.decisionInsights.historicalAnalogs.horizons.map(
                  (h) => `T+${h.horizonDays}胜率${h.winRatePct}%(均${h.avgReturnPct}%)`
                ),
              }
            : null,
        }
      : null,
  };

  const schema = {
    type: 'object',
    properties: {
      headline: { type: 'string', description: '简洁有力的收盘复盘标题，20字以内' },
      executiveSummary: { type: 'string', description: '核心结论摘要，100-140字' },
      marketDepthAnalysis: {
        type: 'array',
        items: { type: 'string' },
        description: '3至4段具有机构研究深度的复盘剖析（指数结构、情绪周期、资金流向、风险点）',
      },
      positionGuidance: { type: 'string', description: '总仓位与节奏建议' },
      preferredDirections: {
        type: 'array',
        items: { type: 'string' },
        description: '2-3个重点关注方向及理由',
      },
      avoidDirections: {
        type: 'array',
        items: { type: 'string' },
        description: '2-3个注意回避方向及理由',
      },
      executionRules: {
        type: 'array',
        items: { type: 'string' },
        description: '3条具体可执行的明日盘中操作纪律',
      },
      sectorHighlights: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            score: { type: 'number' },
            thesis: { type: 'string' },
            focusStocks: { type: 'array', items: { type: 'string' } },
          },
          required: ['name', 'score', 'thesis', 'focusStocks'],
        },
        description: '前5个高分板块的深度点评与代表个股',
      },
      tomorrowBias: { type: 'string', description: '明日总体研判倾向（如：偏多试错 / 震荡轮动 / 防守控仓）' },
      tomorrowSummary: { type: 'string', description: '明日行情推演总结' },
      keyLevels: {
        type: 'array',
        items: { type: 'string' },
        description: '上证、创业板、科创50、沪深300的明日支撑阻力参考',
      },
      sentimentConclusion: { type: 'string', description: '综合情绪及是否冰点/过热的定性研判' },
      briefArticle500: {
        type: 'string',
        description: '一篇精炼的约500字（450-560字）中文A股收盘分析文章，结构清晰（盘面总览、情绪定位、主线板块与个股、明日预测与操作策略），适合直接推送至钉钉群。末尾注明“仅供参考，不提供任何建议”。',
      },
      douyinSummary200: {
        type: 'string',
        description: '用于抖音图文/口播宣发的合规精简总结，以“【MM月DD日收评】”开头，总字数（含结尾免责声明）严格控制在135-175字以内（绝对不超过190字）。必须精炼融入：主要指数涨跌与成交量比、情绪分与周期阶段、MA20趋势强弱(如MA20上X/8)、涨跌停、活跃行业、资金斜率(连续偏暖/单日脉冲)、同步/扩散/分歧数量、历史相似盘面T+1与T+5收涨统计、参考区间。严禁出现任何个股名称、股票代码、买卖建议、仓位指令、龙头股、建仓、抄底逃顶、必涨稳赚、荐股、私信加群或导流词汇。末尾必须以“仅供参考，不提供任何建议。”结尾。',
      },
    },
    required: [
      'headline',
      'executiveSummary',
      'marketDepthAnalysis',
      'positionGuidance',
      'preferredDirections',
      'avoidDirections',
      'executionRules',
      'sectorHighlights',
      'tomorrowBias',
      'tomorrowSummary',
      'keyLevels',
      'sentimentConclusion',
      'briefArticle500',
      'douyinSummary200',
    ],
  };

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      '你是顶级A股量化研究总监，风格克制、专业、直击本质，所有结论必须严格基于用户提供的实时盘面 JSON 数据，绝不编造数据中不存在的股票代码或涨跌幅。请使用中文输出结构化深度复盘报告，并生成一篇约500字的精炼钉钉推送文章。',
    input: `请基于以下 ${payload.tradeDate} A股收盘量化数据，生成深度复盘、板块评分逻辑解读、情绪冰点/过热诊断、操作建议、明日行情预测及约500字精炼文章：\n\n${JSON.stringify(digest)}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Gemini 模型未返回有效的分析内容，请稍后重试。');
  }

  const parsed = JSON.parse(text) as {
    headline: string;
    executiveSummary: string;
    marketDepthAnalysis: string[];
    positionGuidance: string;
    preferredDirections: string[];
    avoidDirections: string[];
    executionRules: string[];
    sectorHighlights: { name: string; score: number; thesis: string; focusStocks: string[] }[];
    tomorrowBias: string;
    tomorrowSummary: string;
    keyLevels: string[];
    sentimentConclusion: string;
    briefArticle500: string;
    douyinSummary200?: string;
  };

  const id = `rpt-${payload.tradeDate}-ai-${Date.now()}`;
  const rawArticle = parsed.briefArticle500.trim();
  const article = rawArticle.includes('仅供参考，不提供任何建议')
    ? rawArticle
    : `${rawArticle}\n\n（仅供参考，不提供任何建议。）`;
  const douyinSummary = parsed.douyinSummary200?.trim()
    ? sanitizeDouyinCopy(parsed.douyinSummary200)
    : buildDouyinSummary200(payload);

  return {
    id,
    tradeDate: payload.tradeDate,
    createdAt: new Date().toISOString(),
    generatedBy: 'gemini_ai',
    headline: parsed.headline,
    executiveSummary: parsed.executiveSummary,
    marketDepthAnalysis: parsed.marketDepthAnalysis,
    operationStrategy: {
      positionGuidance: parsed.positionGuidance,
      preferredDirections: parsed.preferredDirections,
      avoidDirections: parsed.avoidDirections,
      executionRules: parsed.executionRules,
    },
    sectorHighlights: parsed.sectorHighlights,
    tomorrowOutlook: {
      bias: parsed.tomorrowBias,
      summary: parsed.tomorrowSummary,
      scenarios: payload.forecast.scenarios,
      keyLevels: parsed.keyLevels,
    },
    sentimentConclusion: parsed.sentimentConclusion,
    briefArticle500: article,
    douyinSummary200: douyinSummary,
    dingtalkMarkdown: buildDingTalkMarkdown(parsed.headline, payload, article, douyinSummary),
    wordCount: article.replace(/\s+/g, '').length,
  };
}
