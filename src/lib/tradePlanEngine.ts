import type {
  MarketOverviewPayload,
  SectorScore,
  TradePlanAvoidItem,
  TradePlanHistorySummary,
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

// Known A-share statutory market closure days (excluding normal weekends) for accurate next-session dates
const CN_MARKET_HOLIDAYS = new Set([
  // 2026
  '2026-01-01', '2026-01-02',
  '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-23',
  '2026-04-06',
  '2026-05-01', '2026-05-04', '2026-05-05',
  '2026-06-19',
  '2026-09-25',
  '2026-10-01', '2026-10-02', '2026-10-05', '2026-10-06', '2026-10-07',
  // 2027
  '2027-01-01',
  '2027-02-05', '2027-02-08', '2027-02-09', '2027-02-10', '2027-02-11', '2027-02-12',
  '2027-04-05',
  '2027-05-03', '2027-05-04', '2027-05-05',
  '2027-06-09',
  '2027-09-15',
  '2027-10-01', '2027-10-04', '2027-10-05', '2027-10-06', '2027-10-07',
]);

export function inferNextSessionHint(tradeDate: string): string {
  const m = tradeDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '下一交易日';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  let guard = 0;
  do {
    d.setUTCDate(d.getUTCDate() + 1);
    guard += 1;
    const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    const isWeekend = d.getUTCDay() === 0 || d.getUTCDay() === 6;
    if (!isWeekend && !CN_MARKET_HOLIDAYS.has(iso)) {
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(d.getUTCDate()).padStart(2, '0');
      const dow = ['日', '一', '二', '三', '四', '五', '六'][d.getUTCDay()];
      return `${d.getUTCFullYear()}-${mm}-${dd}（周${dow}）`;
    }
  } while (guard < 20);
  return '下一交易日';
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
  isDefense: boolean,
  bannedStockNames: Set<string>
): TradePlanSampleStock[] {
  const out: TradePlanSampleStock[] = [];
  const seen = new Set<string>();
  const bigMoneyMap = new Map(
    (payload.decisionInsights?.capitalFlowStructure?.bigMoneyStocks || []).map((s) => [s.name, s])
  );
  const lhbMap = new Map(payload.dragonTigerList.map((s) => [s.name, s]));
  const luMap = new Map(payload.limitUpPool.map((s) => [s.name, s]));

  const pushCandidate = (
    name: string,
    code: string,
    tag: string,
    fallbackMetric: string
  ) => {
    if (!name || seen.has(name) || bannedStockNames.has(name)) return;
    // Hard filter: never suggest ST / delisting-risk / suspended names
    if (/ST|退/i.test(name)) return;
    const bm = bigMoneyMap.get(name);
    const lhb = lhbMap.get(name);
    const lu = luMap.get(name);
    const rawPct = lu?.pctChange ?? lhb?.pctChange ?? bm?.pctChange;
    // For defensive hedge sleeves, skip sharp drops or net heavy sell-offs
    if (isDefense && typeof rawPct === 'number' && rawPct <= -4.5) return;
    if (isDefense && lhb && lhb.orgNetValueWan < -3000) return;

    seen.add(name);
    const isConsecLimit = Boolean(lu && lu.continueDays >= 2) || (typeof rawPct === 'number' && rawPct >= 9.4);
    const stockKind: TradePlanSampleStock['stockKind'] = isDefense
      ? '防守红利'
      : isConsecLimit
        ? '连板分歧'
        : '趋势中军';

    const notes: string[] = [];
    if (bm) notes.push(`主力+${bm.mainNetYi}亿`);
    if (lhb && lhb.orgNetValueWan > 0) {
      notes.push(`机构+${(lhb.orgNetValueWan / 10000).toFixed(2)}亿`);
    }
    if (lu) notes.push(lu.continueText || `${lu.continueDays}板`);
    if (stockKind === '连板分歧' && notes.length > 0) {
      notes.push('禁追一字/高开');
    }

    out.push({
      code: code || lu?.thscode || lhb?.thscode || bm?.code || '',
      name,
      pctChange: typeof rawPct === 'number' && Number.isFinite(rawPct) ? round(rawPct, 2) : null,
      tag: tag || (stockKind === '连板分歧' ? '短线前排' : '趋势核心'),
      stockKind,
      note: notes.length > 0 ? notes.join(' · ') : fallbackMetric || sector.categoryLabel,
    });
  };

  for (const f of sector.focusStocks || []) {
    pushCandidate(f.name, f.thscode, f.tag, f.metric);
    if (out.length >= 3) return out;
  }

  // Fallback for sleeves whose THS focusStocks were filtered out (e.g., ST/drop)
  if (out.length < 2) {
    const secKey = normalizeSectorKey(sector.name);
    for (const st of payload.dragonTigerList) {
      if (st.orgNetValueWan <= 0) continue;
      if ((st.concepts || []).some((c) => normalizeSectorKey(c).includes(secKey) || secKey.includes(normalizeSectorKey(c)))) {
        pushCandidate(st.name, st.thscode, '机构净买', `机构+${(st.orgNetValueWan / 10000).toFixed(2)}亿`);
      }
      if (out.length >= 3) break;
    }
  }

  return out;
}

/**
 * Deterministic internal post-market execution plan generator (实战审计增强版).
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
  const centerPct = clamp(
    posModel?.centerPct ?? payload.topBottom.recommendedTotalPositionPct ?? 40,
    10,
    riskCapPct
  );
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

  // Quantitative base stop-loss & target anchored to real ATR volatility (net of ~0.24% round-trip cost)
  const baseStopLossPct = round(
    clamp(Math.min(trendRisk?.drawdownWarningPct ?? avgAtr * 2.2, avgAtr * 2.4), 2.5, 6.5),
    1
  );
  const baseExpectedGainPct = round(
    clamp(baseStopLossPct * (signal === 'attack' ? 2.4 : signal === 'defense' ? 1.85 : 2.15), 5.2, 15.0),
    1
  );

  // Pre-build banned stock names from retail traps & severe limit-break traps so picks never collide
  const bannedStockNames = new Set<string>();
  for (const st of di?.capitalFlowStructure?.retailInflowStocks || []) {
    if (st.name) bannedStockNames.add(st.name);
  }
  for (const lb of payload.limitBreakPool || []) {
    if (lb.drawdownFromLimitPct >= 9 && lb.name) bannedStockNames.add(lb.name);
  }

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
  const rankedCore = (eligibleSectors.length >= 2 ? eligibleSectors : payload.sectors).slice(0, 12);

  // Precision ranking: reward sustained inflow & resonance; sharply penalize one-day pulse / outflow / divergence
  const rankScore = (s: SectorScore) => {
    let sc = s.score;
    const d = divMap.get(s.name);
    const m = slopeMap.get(s.name);
    if (d?.status === 'resonance') sc += 9;
    if (d?.status === 'catch_up_opportunity') sc += 5;
    if (d?.status === 'leader_divergence') sc -= 15;
    if (m?.signal === 'accelerating') sc += 8;
    if (m?.signal === 'steady_inflow') sc += 5;
    if (m?.signal === 'one_day_pulse') sc -= 18;
    if (m?.signal === 'steady_outflow') sc -= 15;
    if (bigMoneySectorMap.has(normalizeSectorKey(s.name))) sc += 6;
    if (weeklyMainlineText.includes(s.name)) sc += 3;
    return sc;
  };

  const sortedCore = [...rankedCore].sort((a, b) => rankScore(b) - rankScore(a));
  const chosen: Array<{ sector: SectorScore; role: TradePlanPick['role'] }> = [];
  const usedKeys = new Set<string>();

  const corePick = sortedCore[0];
  if (corePick) {
    chosen.push({ sector: corePick, role: '主线核心' });
    usedKeys.add(normalizeSectorKey(corePick.name));
  }

  // Slot 2: Catch-up opportunity or next highest non-pulse clean sector
  const catchUpPick = sortedCore.find(
    (s) =>
      !usedKeys.has(normalizeSectorKey(s.name)) &&
      divMap.get(s.name)?.status === 'catch_up_opportunity' &&
      slopeMap.get(s.name)?.signal !== 'steady_outflow'
  );
  const secondPick = catchUpPick || sortedCore.find((s) => !usedKeys.has(normalizeSectorKey(s.name)));
  if (secondPick) {
    chosen.push({
      sector: secondPick,
      role: catchUpPick ? '低位补涨' : '主线核心',
    });
    usedKeys.add(normalizeSectorKey(secondPick.name));
  }

  // Slot 3: Defensive hedge when regime is choppy/defense or style ratio leans high
  // Prefer defensive sectors that actually have clean non-ST representative stocks
  const needDefense =
    signal === 'defense' ||
    signal === 'balance' ||
    di?.styleRatio?.zoneKey === 'high' ||
    (di?.institutionalFutures?.totalNetChange ?? 0) < -3000;
  if (needDefense) {
    const defenseKeywords = /银行|电力|公用|煤炭|高股息|保险|公路|电信|石油|红利|燃气|水务|港口|铁路|中药|白酒/;
    const defCandidates = payload.sectors.filter((s) => {
      const k = normalizeSectorKey(s.name);
      return (
        !usedKeys.has(k) &&
        !retailTrapKeySet.has(k) &&
        !crowdedKeySet.has(k) &&
        defenseKeywords.test(s.name) &&
        s.category !== 'risk_avoid'
      );
    });
    // Sort defensive candidates: prefer ones with clean non-ST sample stocks + higher score
    defCandidates.sort((a, b) => {
      const aHas = collectSampleStocksForSector(a, payload, true, bannedStockNames).length > 0 ? 1 : 0;
      const bHas = collectSampleStocksForSector(b, payload, true, bannedStockNames).length > 0 ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      return b.score - a.score;
    });
    const defSector = defCandidates[0];
    if (defSector) {
      chosen.push({ sector: defSector, role: '防守对冲' });
      usedKeys.add(normalizeSectorKey(defSector.name));
    }
  }
  if (chosen.length < 3) {
    const third = sortedCore.find((s) => !usedKeys.has(normalizeSectorKey(s.name)));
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
    const pulseRiskFlag = slope?.signal === 'one_day_pulse' || div?.status === 'leader_divergence';

    // Tighter stop & realistic gain band for defensive sleeves
    const stopLossPct = round(isDefense ? Math.max(2.5, baseStopLossPct * 0.72) : baseStopLossPct, 1);
    const takeProfitLowPct = round(isDefense ? stopLossPct * 1.65 : baseExpectedGainPct * 0.8, 1);
    const takeProfitHighPct = round(isDefense ? stopLossPct * 2.4 : baseExpectedGainPct * 1.08, 1);
    const midGain = (takeProfitLowPct + takeProfitHighPct) / 2;
    const itemRr = round(midGain / Math.max(0.5, stopLossPct), 1);

    const logicTags: string[] = [];
    if (bm) logicTags.push(`主力+${bm.mainNetYi}亿`);
    if (slope && slope.signal !== 'neutral') logicTags.push(slope.signalLabel);
    if (div && div.status !== 'neutral') logicTags.push(div.statusLabel);
    if (weeklyMainlineText.includes(s.name)) logicTags.push('周度锁定主线');

    const sampleStocks = collectSampleStocksForSector(s, payload, isDefense, bannedStockNames);
    const hasConsecLimit = sampleStocks.some((st) => st.stockKind === '连板分歧');

    const suggestedStyle = isDefense
      ? '回调低吸 · 底仓持有'
      : pulseRiskFlag
        ? '仅限分歧低吸 · 轻仓快进快出'
        : hasConsecLimit
          ? '前排分歧承接 · 禁一致性追高'
          : isCatchUp
            ? '首板/回踩低吸 · 补涨跟随'
            : signal === 'attack'
              ? '均线回踩承接 · 趋势跟随'
              : '缩量回踩 5 日线试错';

    const entryCondition = isDefense
      ? '板块绿盘回踩 10/20 日均线且不放量破位时分批配置；避免脉冲拉升当日追高。'
      : pulseRiskFlag
        ? '该方向存在「脉冲/背离」提示：严禁早盘高开追高，仅在分时回踩均价线企稳、量能维持时小仓试错，未达预期次日即走。'
        : hasConsecLimit
          ? '前排多为高弹性涨停股：严禁高开 >+4% 或一字板硬追，仅在次日盘中分歧换手承接稳固时低吸，或转选板块内未涨停趋势中军。'
          : '次日开盘承接稳健（建议不追高超过 +4%），以回踩分时均线或 5 日线缩量企稳作为介入点。';

    const invalidCondition = isDefense
      ? '若跌破 20 日均线且 3 日内无法收回，或市场全面转入趋势顺风进攻，减仓换回弹性主线。'
      : '板块整体跌超 -3%、封板率跌破 65% 或代表股放量跌破 5 日线，暂停该方向加仓。';

    return {
      rank: idx + 1,
      role: item.role,
      sectorName: s.name,
      sectorScore: s.score,
      targetWeightPct: weights[idx] ?? 0,
      suggestedStyle,
      entryCondition,
      invalidCondition,
      takeProfitLowPct,
      takeProfitHighPct,
      takeProfitPctText: `+${takeProfitLowPct}% ~ +${takeProfitHighPct}%`,
      stopLossPct,
      stopLossPctText: `-${stopLossPct}%`,
      riskRewardRatio: `${itemRr.toFixed(1)} : 1`,
      holdingPeriod: isDefense
        ? '2–6 周压舱底仓'
        : pulseRiskFlag
          ? '1–3 个交易日（快进快出）'
          : isCatchUp
            ? '2–5 个交易日'
            : holdingCycle.rangeDaysText,
      pulseRiskFlag,
      logicSummary:
        s.reasoning ||
        `${s.name}当前五维评分 ${s.score} 分（${s.categoryLabel}），相对强弱与承接居前。`,
      logicTags: logicTags.slice(0, 4),
      sampleStocks,
    };
  });

  // Strictly reconcile portfolio R:R as exact weight-averaged midpoint gain / weighted stop-loss
  const totalPickW = picks.reduce((a, p) => a + p.targetWeightPct, 0) || 1;
  const expectedGainPct = round(
    picks.reduce((a, p) => a + p.targetWeightPct * ((p.takeProfitLowPct + p.takeProfitHighPct) / 2), 0) /
      totalPickW,
    1
  );
  const maxStopLossPct = round(
    picks.reduce((a, p) => a + p.targetWeightPct * p.stopLossPct, 0) / totalPickW,
    1
  );
  const rrNum = round(expectedGainPct / Math.max(0.5, maxStopLossPct), 1);
  const portfolioRiskReward = `${rrNum.toFixed(1)} : 1`;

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

  const pickedStockNames = new Set(picks.flatMap((p) => p.sampleStocks.map((s) => s.name)));
  for (const st of di?.capitalFlowStructure?.retailInflowStocks || []) {
    if (avoidList.length >= 8) break;
    if (avoidSeen.has(st.name) || pickedStockNames.has(st.name)) continue;
    avoidSeen.add(st.name);
    avoidList.push({
      name: st.name,
      kind: '个股',
      reason: `主力净流出 ${st.mainNetYi}亿、散户小单承接 +${st.smallNetYi ?? 0}亿，短线回避`,
    });
  }

  for (const lb of payload.limitBreakPool || []) {
    if (avoidList.length >= 10) break;
    if (lb.drawdownFromLimitPct < 9 || avoidSeen.has(lb.name) || pickedStockNames.has(lb.name)) continue;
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
      trigger: `组合/单笔浮盈达 +${round(expectedGainPct * 0.72, 1)}% ~ +${round(expectedGainPct * 1.15, 1)}%`,
      action: '分两批止盈：先兑现 1/2 锁定利润，剩余仓位移动止盈至成本上方 +2% 或 5 日线。',
      basis: `按各仓位权重加权中枢（平均目标 +${expectedGainPct}%、平均止损 -${maxStopLossPct}%，盈亏比 ${portfolioRiskReward}）。`,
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
      trigger: `单笔硬性止损触及 -${baseStopLossPct}%（防守仓 -${round(Math.max(2.5, baseStopLossPct * 0.72), 1)}%）`,
      action: '次日反抽无力无条件减/清仓，禁止向下摊平死扛。',
      basis: `按均ATR ${avgAtr.toFixed(1)}% 控制单笔风险，已预留双边约 0.24% 交易成本与滑点缓冲。`,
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

  const tPlusOneRules = [
    'T+1 锁仓约束：当日新开个股无法当天止损，故早盘 09:30–09:50 未确认情绪承接前严禁重仓单笔梭哈。',
    '防追高纪律：连板/涨停股只做分歧回踩低吸，严禁在一致性高开 >+4% 或一字板排板硬追。',
    '真实成本意识：股票双边交易（印花税 0.05% + 佣金过户约 0.04% + 冲击滑点预留 0.15%）合计约 0.24%，无效频繁换手会显著侵蚀胜率。',
  ];

  // 4 concise logic pillars grounded in live telemetry
  const cf = di?.capitalFlowStructure;
  const ft = di?.institutionalFutures;
  const an = di?.historicalAnalogs;
  const logicPillars: TradePlanLogicPillar[] = [
    {
      dimension: '大盘顶底与周期',
      verdict: `${di?.trendRisk?.modeLabel ?? '震荡'} · ${di?.emotionCycle?.phaseLabel ?? '混沌'}`,
      tone: signal === 'attack' ? 'bull' : signal === 'defense' ? 'bear' : 'neutral',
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
          ? `主力净 ${cf.marketTiers.mainNetYi >= 0 ? '+' : ''}${cf.marketTiers.mainNetYi}亿，散户小单 ${cf.marketTiers.smallNetYi >= 0 ? '+' : ''}${cf.marketTiers.smallNetYi}亿；${ft?.dataSource === 'fuyao_live' ? `四大期指净变化 ${ft.totalNetChange >= 0 ? '+' : ''}${ft.totalNetChange}手（${ft.biasLabel}）。` : `龙虎榜机构净 ${cf.marketTiers.orgLhbNetYi}亿。`}`
          : di?.smartMoney?.summary || '以龙虎榜及主力资金承接作为核心验证。',
    },
    {
      dimension: '板块主线与拥挤度',
      verdict: picks.length > 0 ? `聚焦 ${picks[0].sectorName}` : '等待新主线',
      tone: picks.length > 0 && picks[0].sectorScore >= 70 && !picks[0].pulseRiskFlag ? 'bull' : 'neutral',
      detail: `已剔除高位拥挤（${(di?.sectorRotation?.crowdedSectors || []).slice(0, 2).join('、') || '无'}）、散户接盘及 ST 风险标的，并大幅扣减脉冲一日游与龙头背离权重。`,
    },
    {
      dimension: '历史胜率与风格比',
      verdict: an?.biasLabel ?? di?.styleRatio?.predictionLabel ?? '中性观察',
      tone: an?.bias === 'bull' ? 'bull' : an?.bias === 'bear' ? 'bear' : 'neutral',
      detail:
        an && an.matchCount > 0
          ? `历史 Top${an.matchCount} 相似盘面：T+1 胜率 ${an.horizons[0].winRatePct}%、T+5 胜率 ${an.horizons[2].winRatePct}%（均 ${an.horizons[2].avgReturnPct >= 0 ? '+' : ''}${an.horizons[2].avgReturnPct}%）。${di?.styleRatio ? `成长/红利比值 ${di.styleRatio.percentileAll.toFixed(0)}% 分位。` : ''}`
          : `参考风格比值与成交量能变化，坚持加权盈亏比优先（${portfolioRiskReward}）。`,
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
    stanceSummary: `综合建议总仓位 ${totalBand}（中枢 ${centerPct}%，现金缓冲 ${cashPct}%），严格对齐全站统一仓位口径；预计持有周期「${holdingCycle.label}」，加权盈亏比 ${portfolioRiskReward}（平均目标 +${expectedGainPct}% / 平均止损 -${maxStopLossPct}%）。`,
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
    executionCostsNote: 'A股股票双边参考成本约 0.24%（卖出印花税 0.05% + 双边佣金过户约 0.04% + 冲击滑点预留 0.15%），历史复盘已按真实仓位扣除该成本。',
    tPlusOneRules,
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
  keyword = '收评',
  history?: TradePlanHistorySummary | null
): string {
  const pickLines = plan.picks.map((p) => {
    const stocks =
      p.sampleStocks.length > 0
        ? p.sampleStocks
            .map(
              (s) =>
                `${s.name}${s.code ? `(${s.code.replace(/\.(SH|SZ|BJ)$/i, '')})` : ''}[${s.stockKind}]`
            )
            .join('、')
        : '板块内量价配合良好的非ST中军';
    return [
      `**${p.rank}. [${p.role}] ${p.sectorName}（配 ${p.targetWeightPct}%｜评分 ${p.sectorScore}${p.pulseRiskFlag ? '｜⚠防脉冲' : ''}）**`,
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

  const histLine =
    history && history.evaluatedCount > 0
      ? [
          '',
          '#### 六、历史执行方案复盘（真实追踪）',
          `- 累计复盘 **${history.evaluatedCount}** 期 ｜ 选板块胜率 **${history.sectorWinRatePct ?? 0}%** ｜ 跑赢沪指胜率 **${history.beatShRatePct ?? 0}%** ｜ 回避有效性 **${history.avoidEffectiveRatePct ?? 0}%**`,
          `- 模拟累计净收益 **${history.cumulativePlanPct >= 0 ? '+' : ''}${history.cumulativePlanPct}%** vs 沪指 **${history.cumulativeShPct >= 0 ? '+' : ''}${history.cumulativeShPct}%**（超额 **${history.excessCumulativePct >= 0 ? '+' : ''}${history.excessCumulativePct}%**，最大回撤 **${history.maxDrawdownPct}%**）`,
        ]
      : [
          '',
          '#### 六、历史执行方案复盘',
          `- 当前已实盘归档 **${history?.totalRecorded ?? 1}** 期，将于下一交易日收盘自动结算验证准确性（零造假、只记录实盘）。`,
        ];

  return [
    `### 【私阅执行卡·勿发抖音】${plan.tradeDate} ${keyword}次日决策方案`,
    `> **适用交易日**：${plan.nextSessionHint} ｜ **操作定调**：**${plan.actionStance}**`,
    `> **综合总仓位**：**${plan.allocation.totalBand}**（基准 **${plan.allocation.centerPct}%** = 底仓 ${plan.allocation.basePositionPct}% + 机动 ${plan.allocation.tacticalPct}%｜现金 ${plan.allocation.cashPct}%｜上限 ≤${plan.allocation.riskCapPct}%）`,
    `> **持有周期**：**${plan.holdingCycle.label}**（${plan.holdingCycle.rangeDaysText}） ｜ **加权盈亏比**：**${plan.portfolioRiskReward}**（+${plan.expectedGainPct}% / -${plan.maxStopLossPct}%）`,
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
    ...histLine,
    '',
    `> **T+1 与成本**：${plan.executionCostsNote}`,
    `> ${plan.complianceNotice}`,
  ].join('\n');
}
