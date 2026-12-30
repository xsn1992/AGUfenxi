import type {
  DragonTigerStock,
  HistoricalAnalogHorizon,
  HistoricalAnalogMatch,
  HistoricalAnalogSummary,
  HistoricalBar,
  LeaderDivergenceItem,
  LeaderDivergenceSummary,
  LimitBreakStock,
  LimitDownStock,
  LimitUpStock,
  MoneyFlowSlopeItem,
  MoneyFlowSlopeSummary,
  SectorRotationSummary,
  SectorScore,
} from '../types/market';

function round2(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function round1(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function dailyDirectionalFlowYi(bar: HistoricalBar, prevClose: number): number {
  const turnover = Number.isFinite(bar.turnoverYi) && bar.turnoverYi > 0 ? bar.turnoverYi : 0;
  if (turnover <= 0) return 0;
  const span = bar.high - bar.low;
  const clv =
    span > 0.0001
      ? clamp((bar.close - bar.low - (bar.high - bar.close)) / span, -1, 1)
      : bar.close > prevClose
        ? 0.5
        : bar.close < prevClose
          ? -0.5
          : 0;
  // Blend intraday CLV (0.65) with close-vs-prev direction (0.35) so gap-up/down trend days are captured cleanly
  const dayRet = prevClose > 0 ? clamp((bar.close - prevClose) / prevClose, -0.1, 0.1) / 0.04 : 0;
  const dir = clamp(clv * 0.65 + clamp(dayRet, -1, 1) * 0.35, -1, 1);
  return turnover * dir;
}

function olsSlope(ys: number[]): number {
  const n = ys.length;
  if (n < 2) return 0;
  const meanX = (n - 1) / 2;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const dx = i - meanX;
    num += dx * (ys[i] - meanY);
    den += dx * dx;
  }
  return den === 0 ? 0 : num / den;
}

/**
 * 1) Multi-day (3D / 5D) directional money-flow slope per industry sector.
 * Distinguishes steady accumulation from one-day volume spikes using real daily OHLCV bars.
 */
export function computeMoneyFlowSlopes(params: {
  sectors: SectorScore[];
  sectorHistoryMap?: Map<string, HistoricalBar[]>;
}): MoneyFlowSlopeSummary {
  const { sectors, sectorHistoryMap } = params;
  const items: MoneyFlowSlopeItem[] = [];
  let historyCount = 0;

  for (const sec of sectors) {
    const bars = sectorHistoryMap?.get(sec.thscode);
    if (!bars || bars.length < 6) {
      if (items.length < 18) {
        items.push({
          thscode: sec.thscode,
          name: sec.name,
          score: sec.score,
          pctChange: sec.pctChange,
          turnoverYi: sec.turnoverYi,
          flow3dYi: 0,
          flow5dYi: 0,
          flowSlopePct: 0,
          intensity3dPct: 0,
          consecutiveInflowDays: 0,
          consecutiveOutflowDays: 0,
          lhbNetWan: sec.lhbNetWan,
          signal: 'neutral',
          signalLabel: '震荡平衡',
          hasHistory: false,
        });
      }
      continue;
    }

    historyCount += 1;
    const recent = bars.slice(-15);
    const flows: number[] = [];
    for (let i = 1; i < recent.length; i++) {
      flows.push(dailyDirectionalFlowYi(recent[i], recent[i - 1].close));
    }

    const last5 = flows.slice(-5);
    const last3 = flows.slice(-3);
    const lastTurnover5 = recent.slice(-5).map((b) => Math.max(1, b.turnoverYi));
    const avgTurn5 = lastTurnover5.reduce((a, b) => a + b, 0) / lastTurnover5.length;

    const flow3dYi = round1(last3.reduce((a, b) => a + b, 0));
    const flow5dYi = round1(last5.reduce((a, b) => a + b, 0));

    // Cumulative 5-day directional flow curve normalized by avg daily turnover
    let cum = 0;
    const cumCurve = last5.map((f) => {
      cum += f;
      return (cum / avgTurn5) * 100;
    });
    const flowSlopePct = round2(olsSlope(cumCurve));
    const intensity3dPct = round1((flow3dYi / avgTurn5) * 100);

    let consecutiveInflowDays = 0;
    for (let i = flows.length - 1; i >= 0; i--) {
      if (flows[i] > 0) consecutiveInflowDays += 1;
      else break;
    }
    let consecutiveOutflowDays = 0;
    for (let i = flows.length - 1; i >= 0; i--) {
      if (flows[i] < 0) consecutiveOutflowDays += 1;
      else break;
    }

    const todayFlow = flows[flows.length - 1] ?? 0;
    const prior4Sum = last5.slice(0, -1).reduce((a, b) => a + b, 0);

    let signal: MoneyFlowSlopeItem['signal'] = 'neutral';
    let signalLabel: MoneyFlowSlopeItem['signalLabel'] = '震荡平衡';

    if (consecutiveInflowDays >= 3 && flowSlopePct >= 6) {
      signal = 'accelerating';
      signalLabel = '加速建仓';
    } else if (consecutiveInflowDays >= 2 && flow3dYi > 0 && flowSlopePct >= 2.5) {
      signal = 'steady_inflow';
      signalLabel = '连续流入';
    } else if (todayFlow > avgTurn5 * 0.12 && sec.pctChange >= 1.0 && prior4Sum <= 0 && consecutiveInflowDays <= 1) {
      signal = 'one_day_pulse';
      signalLabel = '脉冲一日游';
    } else if (consecutiveOutflowDays >= 2 && flowSlopePct <= -3.5) {
      signal = 'steady_outflow';
      signalLabel = '持续流出';
    }

    items.push({
      thscode: sec.thscode,
      name: sec.name,
      score: sec.score,
      pctChange: sec.pctChange,
      turnoverYi: sec.turnoverYi,
      flow3dYi,
      flow5dYi,
      flowSlopePct,
      intensity3dPct,
      consecutiveInflowDays,
      consecutiveOutflowDays,
      lhbNetWan: sec.lhbNetWan,
      signal,
      signalLabel,
      hasHistory: true,
    });
  }

  const withHistory = items.filter((i) => i.hasHistory).sort((a, b) => b.flowSlopePct - a.flowSlopePct);
  const topInflow = withHistory
    .filter((i) => i.signal === 'accelerating' || i.signal === 'steady_inflow' || i.flowSlopePct > 0)
    .slice(0, 5);
  const pulseRisks = withHistory.filter((i) => i.signal === 'one_day_pulse').slice(0, 4);
  const outflowRisks = [...withHistory]
    .filter((i) => i.signal === 'steady_outflow' || i.flowSlopePct < 0)
    .sort((a, b) => a.flowSlopePct - b.flowSlopePct)
    .slice(0, 4);

  const summary =
    historyCount === 0
      ? '暂未获取到行业历史日线序列，接入后自动计算连续 3/5 日量价资金流斜率。'
      : `基于 ${historyCount} 个活跃行业近 5 日量价资金流斜率测算：${
          topInflow.length > 0
            ? `资金持续流入靠前为「${topInflow
                .slice(0, 3)
                .map((x) => `${x.name}(${x.flowSlopePct >= 0 ? '+' : ''}${x.flowSlopePct}%/日)`)
                .join('、')}」`
            : '当前暂未出现持续多日净流入的强趋势行业'
        }${
          pulseRisks.length > 0
            ? `；警惕单日脉冲「${pulseRisks.map((x) => x.name).join('、')}」`
            : ''
        }${
          outflowRisks.length > 0
            ? `；持续净流出压力「${outflowRisks
                .slice(0, 2)
                .map((x) => x.name)
                .join('、')}」`
            : ''
        }。`;

  return {
    historyCount,
    items: withHistory.length > 0 ? withHistory : items,
    topInflow,
    pulseRisks,
    outflowRisks,
    summary,
  };
}

function stockMatchesSector(
  thscode: string,
  reason: string,
  sec: SectorScore,
  stockIndustryMap?: Map<string, string[]>
): boolean {
  const code = String(thscode || '').toUpperCase();
  const mapped = stockIndustryMap?.get(code);
  if (mapped && mapped.length > 0) {
    if (mapped.includes(sec.thscode) || mapped.includes(sec.name)) return true;
  }
  if (reason && sec.name && reason.includes(sec.name)) return true;
  return false;
}

/**
 * 2) Leader vs Sector Divergence & Catch-up Radar.
 * Compares leading/active sector strength against front-row limit-up/LHB/limit-break/limit-down stocks.
 */
export function computeLeaderDivergenceRadar(params: {
  sectors: SectorScore[];
  limitUpPool: LimitUpStock[];
  limitBreakPool: LimitBreakStock[];
  limitDownPool?: LimitDownStock[];
  dragonTigerList: DragonTigerStock[];
  stockIndustryMap?: Map<string, string[]>;
  sectorRotation?: SectorRotationSummary;
}): LeaderDivergenceSummary {
  const {
    sectors,
    limitUpPool,
    limitBreakPool,
    limitDownPool = [],
    dragonTigerList,
    stockIndustryMap,
    sectorRotation,
  } = params;

  const rotMap = new Map<string, number>();
  for (const r of sectorRotation?.items || []) {
    rotMap.set(r.thscode, r.relMomentum5dPct);
  }

  const candidateSectors = sectors.slice(0, 14);
  const items: LeaderDivergenceItem[] = candidateSectors.map((sec) => {
    const matchedLu = limitUpPool.filter(
      (s) => s && s.thscode && stockMatchesSector(s.thscode, s.reason || '', sec, stockIndustryMap)
    );
    const matchedLb = limitBreakPool.filter(
      (s) => s && s.thscode && stockMatchesSector(s.thscode, '', sec, stockIndustryMap)
    );
    const matchedLd = limitDownPool.filter(
      (s) => s && s.thscode && stockMatchesSector(s.thscode, s.reason || '', sec, stockIndustryMap)
    );
    const matchedLhb = dragonTigerList.filter(
      (s) => s && s.thscode && stockMatchesSector(s.thscode, s.limitReason || '', sec, stockIndustryMap)
    );

    const seenPct = new Map<string, number>();
    for (const s of matchedLu) seenPct.set(s.thscode.toUpperCase(), s.pctChange);
    for (const s of matchedLb) seenPct.set(s.thscode.toUpperCase(), s.pctChange);
    for (const s of matchedLd) seenPct.set(s.thscode.toUpperCase(), s.pctChange);
    for (const s of matchedLhb) seenPct.set(s.thscode.toUpperCase(), s.pctChange);

    const pctVals = [...seenPct.values()];
    const leaderAvgPct = pctVals.length > 0 ? round2(pctVals.reduce((a, b) => a + b, 0) / pctVals.length) : null;
    const maxBoardHeight = matchedLu.reduce((m, s) => Math.max(m, s.continueDays || 1), 0);
    const firstBoardCount = matchedLu.filter((s) => (s.continueDays || 1) === 1).length;
    const openPool = [...matchedLu, ...matchedLb];
    const avgOpenTimes =
      openPool.length > 0
        ? round1(openPool.reduce((a, s) => a + (s.openTimes || 0), 0) / openPool.length)
        : 0;

    const leaderNameSet: string[] = [];
    for (const s of [...matchedLu].sort((a, b) => (b.continueDays || 1) - (a.continueDays || 1))) {
      if (s.name && !leaderNameSet.includes(s.name)) leaderNameSet.push(s.name);
      if (leaderNameSet.length >= 2) break;
    }
    if (leaderNameSet.length < 2) {
      for (const s of matchedLhb) {
        if (s.name && !leaderNameSet.includes(s.name)) leaderNameSet.push(s.name);
        if (leaderNameSet.length >= 2) break;
      }
    }

    const sector5dRelPct = rotMap.has(sec.thscode) ? rotMap.get(sec.thscode)! : null;
    const leaderCount = new Set([
      ...matchedLu.map((s) => s.thscode.toUpperCase()),
      ...matchedLhb.map((s) => s.thscode.toUpperCase()),
    ]).size;

    let status: LeaderDivergenceItem['status'] = 'neutral';
    let statusLabel: LeaderDivergenceItem['statusLabel'] = '分化观察';
    let note = '板块与前排联动暂不显著，继续跟踪量能与封板反馈。';

    const hasSevereBreak =
      matchedLd.length >= 1 || matchedLb.length >= 2 || (matchedLb.length >= 1 && avgOpenTimes >= 2);
    if (sec.pctChange >= 0.4 && hasSevereBreak) {
      status = 'leader_divergence';
      statusLabel = '龙头背离预警';
      note = `板块涨 ${sec.pctChange >= 0 ? '+' : ''}${sec.pctChange.toFixed(2)}%，但出现炸板 ${matchedLb.length} 只 / 跌停 ${matchedLd.length} 只（均开板 ${avgOpenTimes} 次），警惕前排掉队分歧。`;
    } else if (sec.pctChange >= 0.8 && matchedLu.length >= 1 && avgOpenTimes <= 1.2 && matchedLd.length === 0) {
      if (maxBoardHeight >= 2 && firstBoardCount >= 1) {
        status = 'catch_up_opportunity';
        statusLabel = '低位补涨雷达';
        note = `前排高标稳守 ${maxBoardHeight} 板，同行业新增 ${firstBoardCount} 只首板响应，资金向低位同题材扩散。`;
      } else {
        status = 'resonance';
        statusLabel = '主升共振';
        note = `板块涨 +${sec.pctChange.toFixed(2)}% 且涨停 ${matchedLu.length} 只（均开板 ${avgOpenTimes} 次），板块与前排同步走强。`;
      }
    } else if (sec.pctChange >= 0 && maxBoardHeight === 0 && firstBoardCount >= 2 && matchedLd.length === 0) {
      status = 'catch_up_opportunity';
      statusLabel = '低位补涨雷达';
      note = `尚无高位连板压制，低位首板联动 ${firstBoardCount} 只，呈现轮动启动补涨特征。`;
    } else if (sec.pctChange < 0 && (matchedLd.length >= 1 || matchedLb.length >= 1)) {
      status = 'broad_weak';
      statusLabel = '同步退潮';
      note = `板块回落 ${sec.pctChange.toFixed(2)}% 且伴随炸板 ${matchedLb.length} / 跌停 ${matchedLd.length} 只，短线承接偏弱。`;
    } else if (leaderCount > 0 && sec.pctChange < 0 && (leaderAvgPct ?? 0) > 2) {
      status = 'leader_divergence';
      statusLabel = '龙头背离预警';
      note = `前排个股仍逆势活跃，但板块整体转跌 ${sec.pctChange.toFixed(2)}%，谨防独木难支后补跌。`;
    } else if (matchedLu.length >= 1) {
      note = `板块内活跃涨停 ${matchedLu.length} 只（首板 ${firstBoardCount} 只，均开板 ${avgOpenTimes} 次）。`;
    }

    return {
      thscode: sec.thscode,
      name: sec.name,
      sectorScore: sec.score,
      sectorPctChange: sec.pctChange,
      sector5dRelPct,
      leaderCount,
      firstBoardCount,
      maxBoardHeight,
      avgOpenTimes,
      brokenCount: matchedLb.length,
      limitDownCount: matchedLd.length,
      leaderAvgPct,
      leaderNames: leaderNameSet,
      status,
      statusLabel,
      note,
    };
  });

  // Sort actionable signals first
  const priority: Record<LeaderDivergenceItem['status'], number> = {
    leader_divergence: 0,
    resonance: 1,
    catch_up_opportunity: 2,
    broad_weak: 3,
    neutral: 4,
  };
  const sorted = [...items].sort((a, b) => {
    const pDiff = priority[a.status] - priority[b.status];
    if (pDiff !== 0) return pDiff;
    return b.sectorScore - a.sectorScore;
  });

  const resonanceCount = items.filter((i) => i.status === 'resonance').length;
  const divergenceCount = items.filter((i) => i.status === 'leader_divergence').length;
  const catchUpCount = items.filter((i) => i.status === 'catch_up_opportunity').length;
  const weakCount = items.filter((i) => i.status === 'broad_weak').length;

  const summary = `前 ${items.length} 大活跃行业扫描：主升共振 ${resonanceCount} 个、低位补涨雷达 ${catchUpCount} 个、龙头背离预警 ${divergenceCount} 个、同步退潮 ${weakCount} 个。`;

  return {
    resonanceCount,
    divergenceCount,
    catchUpCount,
    weakCount,
    items: sorted,
    summary,
  };
}

/**
 * 3) Historical Analog KNN Matching & Forward Win-Rate Projection (zero lookahead).
 * Matches today's 6D price-volume state against real historical trading days of the primary index.
 */
export function computeHistoricalAnalogMatch(params: {
  indexCode: string;
  indexName: string;
  bars: HistoricalBar[];
  topK?: number;
}): HistoricalAnalogSummary {
  const { indexCode, indexName, bars, topK = 10 } = params;
  const n = bars.length;

  const emptyHorizons: HistoricalAnalogHorizon[] = ([1, 3, 5] as const).map((h) => ({
    horizonDays: h,
    sampleCount: 0,
    winRatePct: 0,
    avgReturnPct: 0,
    medianReturnPct: 0,
    maxGainPct: 0,
    maxLossPct: 0,
  }));

  if (n < 35) {
    return {
      indexCode,
      indexName,
      lookbackBars: n,
      candidateCount: 0,
      matchCount: 0,
      bias: 'neutral',
      biasLabel: '历史中性拉锯',
      horizons: emptyHorizons,
      matches: [],
      summary: `当前可用历史样本仅 ${n} 个交易日（至少需要 35 日），暂不足以进行相似盘面统计匹配。`,
    };
  }

  interface FeaturePoint {
    idx: number;
    date: string;
    vec: [number, number, number, number, number, number];
    r1: number;
    r5: number;
    volRatio: number;
  }

  const points: FeaturePoint[] = [];
  for (let t = 20; t < n; t++) {
    const cur = bars[t];
    const prev1 = bars[t - 1];
    const prev5 = bars[t - 5];
    const prev20 = bars[t - 20];
    if (prev1.close <= 0 || prev5.close <= 0 || prev20.close <= 0) continue;

    const r1 = ((cur.close - prev1.close) / prev1.close) * 100;
    const r5 = ((cur.close - prev5.close) / prev5.close) * 100;
    const r20 = ((cur.close - prev20.close) / prev20.close) * 100;

    let volSum = 0;
    let lo20 = Infinity;
    let hi20 = -Infinity;
    for (let k = t - 19; k <= t; k++) {
      volSum += Math.max(0, bars[k].turnoverYi);
      if (bars[k].close < lo20) lo20 = bars[k].close;
      if (bars[k].close > hi20) hi20 = bars[k].close;
    }
    const avgVol20 = volSum / 20 || 1;
    const volRatio = cur.turnoverYi / avgVol20;
    const bollPos = hi20 > lo20 ? (cur.close - lo20) / (hi20 - lo20) : 0.5;
    const span = cur.high - cur.low;
    const clv = span > 0.0001 ? clamp((2 * cur.close - cur.high - cur.low) / span, -1, 1) : 0;

    points.push({
      idx: t,
      date: cur.date,
      vec: [r1, r5, r20, volRatio, bollPos, clv],
      r1: round2(r1),
      r5: round2(r5),
      volRatio: round2(volRatio),
    });
  }

  const today = points[points.length - 1];
  const candidates = points.filter((p) => p.idx <= n - 6 && p.idx !== today?.idx);
  if (!today || candidates.length < 5) {
    return {
      indexCode,
      indexName,
      lookbackBars: n,
      candidateCount: candidates.length,
      matchCount: 0,
      bias: 'neutral',
      biasLabel: '历史中性拉锯',
      horizons: emptyHorizons,
      matches: [],
      summary: `当前有效历史候选日仅 ${candidates.length} 天，暂不足以输出相似盘面胜率统计。`,
    };
  }

  // Z-score standardize feature vectors using candidate distribution (zero lookahead bias)
  const dims = 6;
  const weights = [1.0, 1.2, 1.1, 0.9, 1.0, 0.8];
  const means = Array.from({ length: dims }, (_, d) => {
    return candidates.reduce((s, p) => s + p.vec[d], 0) / candidates.length;
  });
  const stds = Array.from({ length: dims }, (_, d) => {
    const variance =
      candidates.reduce((s, p) => s + Math.pow(p.vec[d] - means[d], 2), 0) / candidates.length;
    return Math.sqrt(variance) || 1;
  });

  const norm = (vec: number[]) => vec.map((v, d) => ((v - means[d]) / stds[d]) * weights[d]);
  const todayNorm = norm(today.vec);

  const scored = candidates
    .map((p) => {
      const pn = norm(p.vec);
      let sq = 0;
      for (let d = 0; d < dims; d++) sq += Math.pow(pn[d] - todayNorm[d], 2);
      const dist = Math.sqrt(sq);
      const similarityPct = clamp(round1(100 * Math.exp(-dist * 0.36)), 15, 99);
      const baseClose = bars[p.idx].close;
      const next1dPct = round2(((bars[p.idx + 1].close - baseClose) / baseClose) * 100);
      const next3dPct = round2(((bars[p.idx + 3].close - baseClose) / baseClose) * 100);
      const next5dPct = round2(((bars[p.idx + 5].close - baseClose) / baseClose) * 100);
      return {
        dist,
        match: {
          date: p.date,
          similarityPct,
          r1Pct: p.r1,
          r5Pct: p.r5,
          volRatio: p.volRatio,
          next1dPct,
          next3dPct,
          next5dPct,
        } satisfies HistoricalAnalogMatch,
      };
    })
    .sort((a, b) => a.dist - b.dist);

  const actualK = Math.min(topK, candidates.length);
  const picked = scored.slice(0, actualK).map((s) => s.match);

  const buildHorizon = (h: 1 | 3 | 5): HistoricalAnalogHorizon => {
    const vals = picked.map((m) => (h === 1 ? m.next1dPct : h === 3 ? m.next3dPct : m.next5dPct));
    const wins = vals.filter((v) => v > 0).length;
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return {
      horizonDays: h,
      sampleCount: vals.length,
      winRatePct: round1((wins / vals.length) * 100),
      avgReturnPct: round2(avg),
      medianReturnPct: round2(median(vals)),
      maxGainPct: round2(Math.max(...vals)),
      maxLossPct: round2(Math.min(...vals)),
    };
  };

  const horizons: HistoricalAnalogHorizon[] = [buildHorizon(1), buildHorizon(3), buildHorizon(5)];
  const h1 = horizons[0];
  const h5 = horizons[2];

  let bias: HistoricalAnalogSummary['bias'] = 'neutral';
  let biasLabel: HistoricalAnalogSummary['biasLabel'] = '历史中性拉锯';
  if (h5.winRatePct >= 60 && h5.avgReturnPct > 0.25 && h1.avgReturnPct >= -0.1) {
    bias = 'bull';
    biasLabel = '历史偏多占优';
  } else if (h5.winRatePct <= 40 || (h1.winRatePct <= 40 && h5.avgReturnPct < -0.25)) {
    bias = 'bear';
    biasLabel = '历史偏弱防守';
  }

  const summary = `基于${indexName}近 ${n} 个真实交易日（有效候选 ${candidates.length} 日），匹配最相似的 ${picked.length} 个收盘状态：T+1 收涨概率 ${h1.winRatePct}%（均 ${h1.avgReturnPct >= 0 ? '+' : ''}${h1.avgReturnPct}%），T+5 收涨概率 ${h5.winRatePct}%（均 ${h5.avgReturnPct >= 0 ? '+' : ''}${h5.avgReturnPct}%），统计结论「${biasLabel}」。`;

  return {
    indexCode,
    indexName,
    lookbackBars: n,
    candidateCount: candidates.length,
    matchCount: picked.length,
    bias,
    biasLabel,
    horizons,
    matches: picked.slice(0, 5),
    summary,
  };
}
