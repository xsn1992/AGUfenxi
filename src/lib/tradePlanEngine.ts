import type {
  MarketOverviewPayload,
  SectorScore,
  TradePlanAvoidItem,
  TradePlanHoldingCycle,
  TradePlanLogicPillar,
  TradePlanPayload,
  TradePlanPick,
  TradePlanRuleItem,
  TradePlanSampleStock,
  TradePlanScenario,
} from '../types/market';

function round(val: number, digits = 1): number {
  if (!Number.isFinite(val)) return 0;
  const p = 10 ** digits;
  return Math.round(val * p) / p;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(val) ? val : min));
}

function normalizeSectorKey(name: string): string {
  return String(name || '').trim().replace(/(行业|板块)$/, '');
}

function inferNextSessionHint(tradeDate: string): string {
  const m = tradeDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '下一交易日';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  // Skip weekend; exact statutory holidays are guarded by the scheduler
  do {
    d.setUTCDate(d.getUTCDate() + 1);
  } while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const dow = ['日', '一', '二', '三', '四', '五', '六'][d.getUTCDay()];
  return `${mm}-${dd}（周${dow}，遇节假日顺延）`;
}

function distributeWeights(totalPct: number, ratios: number[]): number[] {
  if (ratios.length === 0) return [];
  const safeTotal = Math.max(0, Math.round(totalPct));
  if (safeTotal === 0) return ratios.map(() => 0);
  const sumR = ratios.reduce((a, b) => a + Math.max(0, b), 0) || 1;
  const raw = ratios.map((r) => (Math.max(0, r) / sumR) * safeTotal);
  const floored = raw.map((v) => Math.floor(v));
  let remainder = safeTotal - floored.reduce((a, b) => a + b, 0);
  const order = raw
    .map((v, i) => ({ i, frac: v - floored[i] }))
    .sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < order.length && remainder > 0; k++) {
    floored[order[k].i] += 1;
    remainder -= 1;
  }
  return floored;
}

function resolveHoldingCycle(payload: MarketOverviewPayload): TradePlanHoldingCycle {
  const di = payload.decisionInsights;
  const trendMode = di?.trendRisk?.mode ?? 'choppy';
  const phase = di?.emotionCycle?.phase ?? 'chaos';
  const signal = di?.executiveDecision?.signal ?? 'balance';
  const bottomMaturity = di?.bottomChecklist?.maturityPct ?? 0;

  if (signal === 'attack' && trendMode === 'tailwind') {
    return {
      label: '1–4 周趋势主线',
      rangeDaysText: '5–20 个交易日',
      regimeReason: `趋势开关「趋势顺风」且情绪偏暖（${payload.marketSentiment.score}分），顺势主线持续性较强，宜沿着 10/20 日均线持有。`,
      recheckTiming: '每日收盘后复核板块资金斜率与 5/10 日线得失；未破趋势线且无天量长上影可继续持有。',
    };
  }
  if (signal === 'defense') {
    if (bottomMaturity >= 62 || payload.topBottom.overallRiskScore <= 35) {
      return {
        label: '分批左侧潜伏',
        rangeDaysText: '观察为主 · 试错 2–5 日',
        regimeReason: `当前偏防守（${payload.marketSentiment.score}分），但底部特征成熟度达 ${bottomMaturity}%，仅适合极小仓分批观察高股息/低位主线。`,
        recheckTiming: '重点跟踪跌停家数是否收敛、成交额是否放量站回 5 日线，未见转强信号不加仓。',
      };
    }
    return {
      label: '1–3 日超短博弈',
      rangeDaysText: '0–3 个交易日（宁缺毋滥）',
      regimeReason: `趋势偏弱且短线承接不佳（跌停 ${payload.limitStats.limitDownCount} 家），防守期内只做确定性高的快进快出或空仓等待。`,
      recheckTiming: '次日早盘 09:30–10:00 核对竞价溢价与跌停数量，不及预期立刻收缩风险敞口。',
    };
  }
  if (phase === 'main_rise' || phase === 'ice_start') {
    return {
      label: '3–8 日波段轮动',
      rangeDaysText: '3–8 个交易日',
      regimeReason: `短线处于「${di?.emotionCycle?.phaseLabel ?? '活跃'}」阶段，但大盘尚未全面共振，波段滚动收益风险比优于死拿。`,
      recheckTiming: '冲高偏离 5 日线过远分批兑现，回踩均线缩量企稳再接回，避免坐过山车。',
    };
  }
  return {
    label: '3–8 日波段轮动',
    rangeDaysText: '2–7 个交易日',
    regimeReason: `市场处于「${di?.trendRisk?.modeLabel ?? '震荡摩擦'} / ${di?.emotionCycle?.phaseLabel ?? '混沌震荡'}」，板块轮动节奏快，重在节奏高抛低吸。`,
    recheckTiming: '每 2–3 个交易日复核主线排名是否切换；一旦出现「脉冲一日游」信号果断切出。',
  };
}

function collectSampleStocksForSector(
  sector: SectorScore,
  payload: MarketOverviewPayload,
  isDefense = false
): TradePlanSampleStock[] {
  const out: TradePlanSampleStock[] = [];
  const seen = new Set<string>();
  const bigMoneySet = new Map(
    (payload.decisionInsights?.capitalFlowStructure?.bigMoneyStocks || []).map((s) => [s.name, s])
  );
  const lhbMap = new Map(payload.dragonTigerList.map((s) => [s.name, s]));
  const luMap = new Map(payload.limitUpPool.map((s) => [s.name, s]));

  for (const f of sector.focusStocks || []) {
    if (!f.name || seen.has(f.name)) continue;
    // Never suggest ST / delisting-risk stocks in execution candidates
    if (/ST|退/i.test(f.name)) continue;
    const bm = bigMoneySet.get(f.name);
    const lhb = lhbMap.get(f.name);
    const lu = luMap.get(f.name);
    const rawPct = lu?.pctChange ?? lhb?.pctChange ?? bm?.pctChange;
    // For defensive hedge sleeves, skip sharp single-day drop or heavy outflow names
    if (isDefense && typeof rawPct === 'number' && rawPct <= -5) continue;
    seen.add(f.name);
    const notes: string[] = [];
    if (bm) notes.push(`主力+${bm.mainNetYi}亿`);
    if (lhb && lhb.orgNetValueWan > 0) notes.push(`机构龙虎+${Math.round(lhb.orgNetValueWan / 100) / 100}亿`);
    if (lu) notes.push(lu.continueText || `${lu.continueDays}板`);
    out.push({
      code: f.thscode || lu?.thscode || lhb?.thscode || bm?.code || '',
      name: f.name,
      pctChange: typeof rawPct === 'number' && Number.isFinite(rawPct) ? round(rawPct, 2) : null,
      tag: f.tag || '板块代表',
      note: notes.length > 0 ? notes.join(' · ') : f.metric || sector.categoryLabel,
    });
    if (out.length >= 3) break;
  }
  return out;
}

/**
 * Deterministic internal post-market execution plan generator.
 * STRICTLY FOR WEB DASHBOARD & PRIVATE DINGTALK REVIEW — NEVER EMBED IN DOUYIN COMBINED POSTERS.
 */
export function buildTradeExecutionPlan(payload: MarketOverviewPayload): TradePlanPayload {
  const di = payload.decisionInsights;
  const exec = di?.executiveDecision;
  const posModel = exec?.positionModel;
  const trendRisk = di?.trendRisk;
  const primary =
    payload.topBottom.indices.find((i) => i.thscode === payload.topBottom.primaryIndexCode) ||
    payload.topBottom.indices[0];
  const avgAtr = clamp(trendRisk?.avgAtrPct ?? 1.8, 0.9, 4.5);
  const riskCapPct = posModel?.riskCapPct ?? trendRisk?.riskCapPositionPct ?? 70;
  const centerPct = clamp(posModel?.centerPct ?? payload.topBottom.recommendedTotalPositionPct ?? 40, 10, riskCapPct);
  const totalBand = posModel?.band ?? payload.forecast.recommendedPositionPct;
  const cashPct = Math.max(0, 100 - centerPct);

  // Split total position into base core + tactical swing strictly summing to centerPct
  const signal = exec?.signal ?? 'balance';
  const baseShare = signal === 'attack' ? 0.65 : signal === 'defense' ? 0.5 : 0.55;
  const basePositionPct = Math.round(centerPct * baseShare);
  const tacticalPct = Math.max(0, centerPct - basePositionPct);
  const singleStockMaxPct = Math.min(20, Math.max(5, Math.round(centerPct * 0.35)));
  const singleSectorMaxPct = Math.min(35, Math.max(10, Math.round(centerPct * 0.55)));

  const actionStance: TradePlanPayload['actionStance'] =
    signal === 'attack'
      ? '积极进攻'
      : signal === 'selective'
        ? '轻指数重主线'
        : signal === 'defense'
          ? '防守控仓'
          : '分批试错';

  const firstTranchePct = Math.round(centerPct * 0.5);
  const secondTranchePct = Math.max(0, centerPct - firstTranchePct);
  const entryRhythm =
    signal === 'defense'
      ? `总仓上限压至 ${riskCapPct}% 以内：仅保留底仓或轻仓试错（首笔 ≤${Math.max(5, Math.round(centerPct * 0.35))}%），未见跌停收敛不加仓，常备现金 ${cashPct}%。`
      : signal === 'attack'
        ? `分两笔推进：开盘承接确认先配 ${Math.round(centerPct * 0.6)}%，午后或回踩均线不破再补剩余 ${centerPct - Math.round(centerPct * 0.6)}%（合计 ${centerPct}%，常备现金 ${cashPct}%）。`
        : `分批试错推进：首笔 ${firstTranchePct}% 试错，次日盘中确认承接再补 ${secondTranchePct}%（合计 ${centerPct}%），留 ${cashPct}% 现金应对分歧。`;

  const holdingCycle = resolveHoldingCycle(payload);

  // Quantitative target & stop-loss anchored to real ATR volatility (strict R:R >= 1.8)
  const maxStopLossPct = round(clamp(Math.min(trendRisk?.drawdownWarningPct ?? avgAtr * 2.2, avgAtr * 2.4), 2.5, 6.5), 1);
  const expectedGainPct = round(clamp(maxStopLossPct * (signal === 'attack' ? 2.4 : signal === 'defense' ? 1.8 : 2.1), 5.0, 15.0), 1);
  const rrNum = round(expectedGainPct / Math.max(0.5, maxStopLossPct), 1);
  const portfolioRiskReward = `${rrNum.toFixed(1)} : 1`;

  // Pick selection: exclude crowded, weak, and retail-trap sectors (normalized so 电力 == 电力行业)
  const crowdedKeySet = new Set((di?.sectorRotation?.crowdedSectors || []).map(normalizeSectorKey));
  const retailTrapKeySet = new Set(
    (di?.capitalFlowStructure?.retailInflowSectors || []).slice(0, 4).map((s) => normalizeSectorKey(s.name))
  );
  const bigMoneySectorMap = new Map(
    (di?.capitalFlowStructure?.bigMoneySectors || []).map((s) => [normalizeSectorKey(s.name), s])
  );
  const slopeMap = new Map((di?.moneyFlowSlopes?.items || []).map((s) => [s.name, s]));
  const divMap = new Map((di?.leaderDivergence?.items || []).map((s) => [s.name, s]));
  const weeklyMainlineText = (di?.bottomChecklist?.weeklyMainlines?.mainlines || [])
    .flatMap((m) => m.linkedSectors)
    .join('|');

  const eligibleSectors = payload.sectors.filter((s) => {
    const k = normalizeSectorKey(s.name);
    return (
      s.category !== 'risk_avoid' &&
      !crowdedKeySet.has(k) &&
      !(retailTrapKeySet.has(k) && !bigMoneySectorMap.has(k))
    );
  });
  const rankedCore = (eligibleSectors.length >= 2 ? eligibleSectors : payload.sectors).slice(0, 8);

  const chosen: Array<{ sector: SectorScore; role: TradePlanPick['role'] }> = [];
  const usedKeys = new Set<string>();

  // Slot 1: Strongest main sector (prefer resonance + accelerating inflow)
  const corePick = [...rankedCore].sort((a, b) => {
    const bonus = (s: SectorScore) => {
      let sc = s.score;
      const d = divMap.get(s.name);
      const m = slopeMap.get(s.name);
      if (d?.status === 'resonance') sc += 8;
      if (d?.status === 'leader_divergence') sc -= 12;
      if (m?.signal === 'accelerating') sc += 6;
      if (m?.signal === 'steady_inflow') sc += 3;
      if (bigMoneySectorMap.has(normalizeSectorKey(s.name))) sc += 5;
      if (weeklyMainlineText.includes(s.name)) sc += 3;
      return sc;
    };
    return bonus(b) - bonus(a);
  })[0];
  if (corePick) {
    chosen.push({ sector: corePick, role: '主线核心' });
    usedKeys.add(normalizeSectorKey(corePick.name));
  }

  // Slot 2: Catch-up opportunity or second clean active sector
  const catchUpPick = rankedCore.find(
    (s) => !usedKeys.has(normalizeSectorKey(s.name)) && divMap.get(s.name)?.status === 'catch_up_opportunity'
  );
  const secondPick = catchUpPick || rankedCore.find((s) => !usedKeys.has(normalizeSectorKey(s.name)));
  if (secondPick) {
    chosen.push({
      sector: secondPick,
      role: catchUpPick ? '低位补涨' : '主线核心',
    });
    usedKeys.add(normalizeSectorKey(secondPick.name));
  }

  // Slot 3: Defensive hedge when regime is choppy/defense or style ratio leans high
  const needDefense =
    signal === 'defense' ||
    signal === 'balance' ||
    (di?.styleRatio?.zoneKey === 'high') ||
    (di?.institutionalFutures?.totalNetChange ?? 0) < -3000;
  if (needDefense) {
    const defenseKeywords = /银行|电力|公用|煤炭|高股息|保险|公路|电信|石油|红利|燃气|水务|港口/;
    const defSector = payload.sectors.find((s) => {
      const k = normalizeSectorKey(s.name);
      return (
        !usedKeys.has(k) &&
        !retailTrapKeySet.has(k) &&
        !crowdedKeySet.has(k) &&
        defenseKeywords.test(s.name) &&
        s.category !== 'risk_avoid'
      );
    });
    if (defSector) {
      chosen.push({ sector: defSector, role: '防守对冲' });
      usedKeys.add(normalizeSectorKey(defSector.name));
    }
  }
  if (chosen.length < 3) {
    const third = rankedCore.find((s) => !usedKeys.has(normalizeSectorKey(s.name)));
    if (third) {
      chosen.push({ sector: third, role: '低位补涨' });
      usedKeys.add(normalizeSectorKey(third.name));
    }
  }

  const weightRatios =
    chosen.length === 3
      ? chosen[2].role === '防守对冲'
        ? signal === 'defense'
          ? [0.35, 0.25, 0.4]
          : [0.45, 0.3, 0.25]
        : [0.45, 0.33, 0.22]
      : chosen.length === 2
        ? [0.6, 0.4]
        : [1];
  const weights = distributeWeights(centerPct, weightRatios);

  const picks: TradePlanPick[] = chosen.map((item, idx) => {
    const s = item.sector;
    const slope = slopeMap.get(s.name);
    const div = divMap.get(s.name);
    const bm = bigMoneySectorMap.get(normalizeSectorKey(s.name));
    const isDefense = item.role === '防守对冲';
    const isCatchUp = item.role === '低位补涨';
    const stopPct = round(isDefense ? Math.max(2.5, maxStopLossPct * 0.75) : maxStopLossPct, 1);
    const gainLow = round(isDefense ? stopPct * 1.6 : expectedGainPct * 0.75, 1);
    const gainHigh = round(isDefense ? stopPct * 2.3 : expectedGainPct, 1);
    const itemRr = round(((gainLow + gainHigh) / 2) / Math.max(0.5, stopPct), 1);

    const logicTags: string[] = [];
    if (bm) logicTags.push(`主力+${bm.mainNetYi}亿`);
    if (slope && slope.signal !== 'neutral') logicTags.push(slope.signalLabel);
    if (div && div.status !== 'neutral') logicTags.push(div.statusLabel);
    if (weeklyMainlineText.includes(s.name)) logicTags.push('周度锁定主线');

    const suggestedStyle = isDefense
      ? '回调低吸 · 底仓持有'
      : isCatchUp
        ? '首板/分歧低吸 · 补涨跟随'
        : signal === 'attack'
          ? '均线回踩承接 · 趋势跟随'
          : '缩量回踩 5 日线试错';

    const entryCondition = isDefense
      ? `板块绿盘回踩 10/20 日均线且不放量破位时分批配置；避免脉冲拉升当日追高。`
      : `次日开盘承接稳健、板块跌幅可控（建议不追高超过 +4.5%），以回踩分时均线或 5 日线企稳作为介入点。`;

    const invalidCondition = isDefense
      ? `若跌破 20 日均线且 3 日内无法收回，或市场全面转入趋势顺风进攻，减仓换回弹性主线。`
      : `板块整体跌超 -3%、封板率跌破 65% 或代表股出现放量跌破 5 日线，暂停该方向加仓。`;

    return {
      rank: idx + 1,
      role: item.role,
      sectorName: s.name,
      sectorScore: s.score,
      targetWeightPct: weights[idx] ?? 0,
      suggestedStyle,
      entryCondition,
      invalidCondition,
      takeProfitPctText: `+${gainLow}% ~ +${gainHigh}%`,
      stopLossPctText: `-${stopPct}%`,
      riskRewardRatio: `${itemRr.toFixed(1)} : 1`,
      holdingPeriod: isDefense ? '2–6 周压舱底仓' : isCatchUp ? '2–5 个交易日' : holdingCycle.rangeDaysText,
      logicSummary:
        s.reasoning ||
        `${s.name}当前五维评分 ${s.score} 分（${s.categoryLabel}），相对强弱与承接居前。`,
      logicTags: logicTags.slice(0, 4),
      sampleStocks: collectSampleStocksForSector(s, payload, isDefense),
    };
  });

  // Avoid / do-not-buy list strictly disjoint from picked sectors (normalized key match)
  const avoidList: TradePlanAvoidItem[] = [];
  const avoidSeen = new Set<string>(usedKeys);

  for (const name of di?.sectorRotation?.crowdedSectors || []) {
    const k = normalizeSectorKey(name);
    if (!name || avoidSeen.has(k)) continue;
    avoidSeen.add(k);
    avoidList.push({
      name,
      kind: '板块',
      reason: '成交拥挤度偏高，高位一致后易发生兑现分歧',
    });
    if (avoidList.length >= 2) break;
  }

  for (const s of [...payload.sectors].reverse()) {
    if (avoidList.length >= 4) break;
    const k = normalizeSectorKey(s.name);
    if (avoidSeen.has(k)) continue;
    if (s.category === 'risk_avoid') {
      avoidSeen.add(k);
      avoidList.push({
        name: s.name,
        kind: '板块',
        reason: `五维评分偏低（${s.score}分，${s.pctChange >= 0 ? '+' : ''}${s.pctChange.toFixed(2)}%），弱势破位不接飞刀`,
      });
    }
  }

  for (const rt of di?.capitalFlowStructure?.retailInflowSectors || []) {
    if (avoidList.length >= 6) break;
    const k = normalizeSectorKey(rt.name);
    if (avoidSeen.has(k)) continue;
    avoidSeen.add(k);
    avoidList.push({
      name: rt.name,
      kind: '板块',
      reason: `散户小单净流入 +${rt.smallNetYi ?? 0}亿 而主力偏流出，谨防筹码派发`,
    });
  }

  for (const st of di?.capitalFlowStructure?.retailInflowStocks || []) {
    if (avoidList.length >= 8) break;
    if (avoidSeen.has(st.name)) continue;
    avoidSeen.add(st.name);
    avoidList.push({
      name: st.name,
      kind: '个股',
      reason: `主力净流出 ${st.mainNetYi}亿、散户小单承接 +${st.smallNetYi ?? 0}亿，短线回避`,
    });
  }

  for (const lb of payload.limitBreakPool || []) {
    if (avoidList.length >= 9) break;
    if (lb.drawdownFromLimitPct < 9 || avoidSeen.has(lb.name)) continue;
    avoidSeen.add(lb.name);
    avoidList.push({
      name: lb.name,
      kind: '个股',
      reason: `炸板回落 -${lb.drawdownFromLimitPct.toFixed(1)}%（大面效应），次日谨防低开核按钮`,
    });
  }

  const downTrigger = Math.max(25, payload.limitStats.limitDownCount + 12);
  const sealTrigger = 65;

  const takeProfitRules: TradePlanRuleItem[] = [
    {
      trigger: `单笔盈利达 +${round(expectedGainPct * 0.6, 1)}% ~ +${expectedGainPct}%`,
      action: '分两批止盈：先兑现 1/2 锁定利润，剩余仓位移动止盈至成本上方 +2% 或 5 日线。',
      basis: `按当前平均波动率 ATR ${avgAtr.toFixed(1)}% 与盈亏比 ${portfolioRiskReward} 反推。`,
    },
    {
      trigger: '情绪高潮分歧（封板率骤降至 65% 以下 / 炸板家数激增）',
      action: '高位连板与偏离 5 日线超 8% 的标的优先兑现，留利润去弱留强。',
      basis: `今日封板率 ${(payload.limitStats.sealRate * 100).toFixed(1)}%、炸板 ${payload.limitStats.limitBreakCount} 家。`,
    },
    {
      trigger: '板块资金斜率转负或主力连续 2 日大额净流出',
      action: '不再恋战，反弹无量接近分时高点果断止盈切换。',
      basis: '防「脉冲一日游」利润回吐，保持资金在持续建仓方向。',
    },
    {
      trigger: di?.styleRatio
        ? `${di.styleRatio.growthName}/${di.styleRatio.dividendName}比值升至高分位（≥80%）`
        : '成长相对红利短期过度拥挤',
      action: '将弹性成长浮盈分批切换至低波动红利压舱石，锁住波段收益。',
      basis: di?.styleRatio
        ? `当前比值 ${di.styleRatio.currentRatio.toFixed(3)}（${di.styleRatio.percentileAll.toFixed(0)}%分位）。`
        : '风格均值回归纪律。',
    },
  ];

  const stopLossRules: TradePlanRuleItem[] = [
    {
      trigger: `单笔硬性止损触及 -${maxStopLossPct}%`,
      action: '收盘或盘中反抽无力无条件减/清仓，禁止向下摊平死扛。',
      basis: `严格控制单笔亏损 ≤ 2.4×ATR（均ATR ${avgAtr.toFixed(1)}%）。`,
    },
    {
      trigger: primary
        ? `${primary.shortName}放量跌破关键支撑 ${primary.bottomAnchor}`
        : '核心宽基指数放量跌破 20 日均线',
      action: `总仓位强制降档至 ≤${Math.max(15, centerPct - 20)}%，暂停新开一切进攻仓位。`,
      basis: primary
        ? `基于 ${primary.shortName} 当前顶底锚点 ${primary.bottomAnchor}–${primary.topAnchor}。`
        : '系统性趋势破位风控线。',
    },
    {
      trigger: `盘中跌停扩容超 ${downTrigger} 家或封板率跌破 ${sealTrigger}%`,
      action: '触发短线退潮熔断：手头破位弱势票立刻止损，不参与核按钮接飞刀。',
      basis: `今日跌停 ${payload.limitStats.limitDownCount} 家（参考阀值 +12 家扩容警戒）。`,
    },
    {
      trigger: '个股 T+1 竞价低开低于 -4% 且 10:00 前不能翻红站上均价线',
      action: '视为资金承接失败，反抽均价线附近直接止损离场，保留机动现金。',
      basis: '短线纠错纪律，避免亏损扩大成深套。',
    },
  ];

  // 4 concise logic pillars grounded in live telemetry
  const cf = di?.capitalFlowStructure;
  const ft = di?.institutionalFutures;
  const an = di?.historicalAnalogs;
  const logicPillars: TradePlanLogicPillar[] = [
    {
      dimension: '大盘顶底与周期',
      verdict: `${di?.trendRisk?.modeLabel ?? '震荡'} · ${di?.emotionCycle?.phaseLabel ?? '混沌'}`,
      tone:
        signal === 'attack' ? 'bull' : signal === 'defense' ? 'bear' : 'neutral',
      detail: `顶底风险分 ${payload.topBottom.overallRiskScore}，站上 MA20 宽基 ${di?.trendRisk?.aboveMa20Count ?? 0}/${di?.trendRisk?.totalIndices ?? 8} 个；底部成熟度 ${di?.bottomChecklist?.maturityPct ?? 0}%（${di?.bottomChecklist?.stageLabel ?? '观察中'}）。`,
    },
    {
      dimension: '资金与期指共振',
      verdict:
        cf?.dataSource === 'eastmoney_live'
          ? cf.marketTiers.label
          : di?.smartMoney?.overallLabel ?? '结构观察',
      tone:
        (cf?.marketTiers.mainNetYi ?? 0) > 30
          ? 'bull'
          : (cf?.marketTiers.mainNetYi ?? 0) < -50 || (ft?.totalNetChange ?? 0) < -3000
            ? 'bear'
            : 'neutral',
      detail:
        cf?.dataSource === 'eastmoney_live'
          ? `主力净 ${cf.marketTiers.mainNetYi >= 0 ? '+' : ''}${cf.marketTiers.mainNetYi}亿，散户小单 ${cf.marketTiers.smallNetYi >= 0 ? '+' : ''}${cf.marketTiers.smallNetYi}亿；${ft?.dataSource === 'fuyao_live' ? `四大期指净变化 ${ft.totalNetChange >= 0 ? '+' : ''}${ft.totalNetChange}手（${ft.biasLabel}）。` : '龙虎榜机构净 ' + cf.marketTiers.orgLhbNetYi + '亿。'}`
          : `${di?.smartMoney?.summary || '以龙虎榜及主力资金承接作为核心验证。'}`,
    },
    {
      dimension: '板块主线与拥挤度',
      verdict: picks.length > 0 ? `聚焦 ${picks[0].sectorName}` : '等待新主线',
      tone: picks.length > 0 && (picks[0].sectorScore >= 70) ? 'bull' : 'neutral',
      detail: `已剔除高位拥挤（${(di?.sectorRotation?.crowdedSectors || []).slice(0, 2).join('、') || '无'}）与散户接盘方向，优先锁定评分靠前且获资金持续承接的核心分支。`,
    },
    {
      dimension: '历史胜率与风格比',
      verdict: an?.biasLabel ?? di?.styleRatio?.predictionLabel ?? '中性观察',
      tone:
        an?.bias === 'bull' ? 'bull' : an?.bias === 'bear' ? 'bear' : 'neutral',
      detail: an && an.matchCount > 0
        ? `历史 Top${an.matchCount} 相似盘面：T+1 胜率 ${an.horizons[0].winRatePct}%、T+5 胜率 ${an.horizons[2].winRatePct}%（均 ${an.horizons[2].avgReturnPct >= 0 ? '+' : ''}${an.horizons[2].avgReturnPct}%）。${di?.styleRatio ? `成长/红利比值 ${di.styleRatio.percentileAll.toFixed(0)}% 分位。` : ''}`
        : `参考风格比值与成交量能变化，坚持盈亏比优先（${portfolioRiskReward}）。`,
    },
  ];

  const nextDayScenarios: TradePlanScenario[] = [
    {
      openType: '高开一致性',
      trigger: primary ? `${primary.shortName}高开 ≥+0.6% 或核心主线集体高开超 +3%` : '核心主线集体高开',
      execution: '早盘 09:30–10:00 不追高一字板与加速高开票，等待分歧回踩分时均线承接确认后再低吸前排。',
      positionAction: `维持总仓 ≤${centerPct}%，若盘中量能不足且冲高回落则顺势兑现机动仓 ${tacticalPct}%。`,
    },
    {
      openType: '平开良性震荡',
      trigger: primary ? `${primary.shortName}在 ±0.5% 区间窄幅开盘、跌停未见扩容` : '大盘平开震荡、情绪稳定',
      execution: `最优执行剧本：按「首笔 ${firstTranchePct}% + 确认 ${secondTranchePct}%」节奏在 ${picks.slice(0, 2).map((p) => p.sectorName).join('、') || '核心主线'} 均线回踩位分批低吸。`,
      positionAction: `稳步推进至目标中枢 ${centerPct}%（底仓 ${basePositionPct}% + 机动 ${tacticalPct}%）。`,
    },
    {
      openType: '低开分歧承压',
      trigger: `低开超 -0.6% 或开盘跌停超 ${Math.max(18, payload.limitStats.limitDownCount + 5)} 家`,
      execution: '开盘前 30 分钟管住手不急于抄底；仅观察率先翻红抗跌的龙头与防守红利板块承接力度。',
      positionAction: `总仓主动收缩至 ≤${Math.max(15, centerPct - 15)}%，严格执行破位止损，保留现金等待冰点拐点。`,
    },
  ];

  return {
    tradeDate: payload.tradeDate,
    nextSessionHint: inferNextSessionHint(payload.tradeDate),
    actionStance,
    stanceSummary: `综合建议总仓位 ${totalBand}（中枢 ${centerPct}%，现金缓冲 ${cashPct}%），严格对齐全站统一仓位口径；预计持有周期「${holdingCycle.label}」，目标盈亏比 ${portfolioRiskReward}。`,
    allocation: {
      totalBand,
      centerPct,
      riskCapPct,
      basePositionPct,
      tacticalPct,
      cashPct,
      singleStockMaxPct,
      singleSectorMaxPct,
      entryRhythm,
      formulaNote: posModel?.formulaNote || `受风控上限 ≤${riskCapPct}% 约束，中枢目标 ${centerPct}%。`,
    },
    holdingCycle,
    expectedGainPct,
    maxStopLossPct,
    portfolioRiskReward,
    picks,
    avoidList,
    takeProfitRules,
    stopLossRules,
    logicPillars,
    nextDayScenarios,
    complianceNotice: '仅限内部复盘与钉钉私阅，严禁放入抖音合成图或公开文案；仅供参考，不构成投资建议。',
  };
}

/**
 * Standalone DingTalk private Markdown message for the post-market execution plan.
 * Explicitly separated from Douyin copy and combined poster images.
 */
export function buildTradePlanDingTalkMarkdown(
  plan: TradePlanPayload,
  keyword = '收评'
): string {
  const pickLines = plan.picks.map((p) => {
    const stocks =
      p.sampleStocks.length > 0
        ? p.sampleStocks
            .map((s) => `${s.name}${s.code ? `(${s.code.replace(/\.(SH|SZ|BJ)$/i, '')})` : ''}`)
            .join('、')
        : '板块前排核心';
    return [
      `**${p.rank}. [${p.role}] ${p.sectorName}（配 ${p.targetWeightPct}%｜评分 ${p.sectorScore}）**`,
      `- 策略与周期：${p.suggestedStyle} ｜ 周期 **${p.holdingPeriod}**`,
      `- 代表观察：${stocks}`,
      `- 介入条件：${p.entryCondition}`,
      `- 止盈/止损：目标 **${p.takeProfitPctText}** / 止损 **${p.stopLossPctText}**（盈亏比 ${p.riskRewardRatio}）`,
    ].join('\n');
  });

  const avoidLines =
    plan.avoidList.length > 0
      ? plan.avoidList
          .slice(0, 6)
          .map((a) => `- [${a.kind}] **${a.name}**：${a.reason}`)
          .join('\n')
      : '- 暂无显著拥挤或派发回避标的';

  const tpLines = plan.takeProfitRules.map((r) => `- **${r.trigger}** → ${r.action}`).join('\n');
  const slLines = plan.stopLossRules.map((r) => `- **${r.trigger}** → ${r.action}`).join('\n');
  const logicLines = plan.logicPillars
    .map((l) => `- **${l.dimension}（${l.verdict}）**：${l.detail}`)
    .join('\n');
  const scLines = plan.nextDayScenarios
    .map((s) => `- **${s.openType}**：${s.execution}（${s.positionAction}）`)
    .join('\n');

  return [
    `### 【私阅执行卡·勿发抖音】${plan.tradeDate} ${keyword}次日决策方案`,
    `> **适用交易日**：${plan.nextSessionHint} ｜ **操作定调**：**${plan.actionStance}**`,
    `> **综合总仓位**：**${plan.allocation.totalBand}**（基准 **${plan.allocation.centerPct}%** = 底仓 ${plan.allocation.basePositionPct}% + 机动 ${plan.allocation.tacticalPct}%｜现金 ${plan.allocation.cashPct}%｜上限 ≤${plan.allocation.riskCapPct}%）`,
    `> **持有周期**：**${plan.holdingCycle.label}**（${plan.holdingCycle.rangeDaysText}） ｜ **目标盈亏比**：**${plan.portfolioRiskReward}**（+${plan.expectedGainPct}% / -${plan.maxStopLossPct}%）`,
    '',
    '#### 一、买什么 & 配多少仓位',
    ...pickLines,
    `> **建仓节奏**：${plan.allocation.entryRhythm}`,
    `> **仓位纪律**：单票上限 ≤**${plan.allocation.singleStockMaxPct}%** ｜ 单板块上限 ≤**${plan.allocation.singleSectorMaxPct}%**`,
    '',
    '#### 二、止盈与止损触发线',
    '**分批止盈**',
    tpLines,
    '',
    '**硬性止损**',
    slLines,
    '',
    '#### 三、买卖核心逻辑（4 维证据链）',
    logicLines,
    '',
    '#### 四、次日开盘三剧本预案',
    scLines,
    '',
    '#### 五、回避/不买清单（严禁接飞刀）',
    avoidLines,
    '',
    `> ${plan.complianceNotice}`,
  ].join('\n');
}
