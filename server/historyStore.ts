import fs from 'fs';
import path from 'path';
import type { DailyHistorySnapshot, MarketOverviewPayload } from '../src/types/market';
import { computeSectorContinuityAndReview } from '../src/lib/decisionEngine';
import { computeEmotionCycle } from '../src/lib/advancedDecisionEngine';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const HISTORY_PATH = path.join(DATA_DIR, 'daily-history.json');
const MAX_HISTORY_DAYS = 60;

export function loadDailyHistory(): DailyHistorySnapshot[] {
  try {
    if (!fs.existsSync(HISTORY_PATH)) return [];
    const raw = JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf8'));
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (item): item is DailyHistorySnapshot =>
        item &&
        typeof item.tradeDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(item.tradeDate) &&
        typeof item.shClose === 'number' &&
        Array.isArray(item.topSectors)
    );
  } catch {
    return [];
  }
}

export function getLatestPriorSnapshot(tradeDate: string): DailyHistorySnapshot | null {
  const prior = loadDailyHistory()
    .filter((h) => h.tradeDate < tradeDate)
    .sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
  return prior.length > 0 ? prior[prior.length - 1] : null;
}

export function saveDailyHistorySnapshot(payload: MarketOverviewPayload): DailyHistorySnapshot[] {
  // Only persist live market snapshots so cached fallback data never pollutes real tracking
  if (payload.dataSource !== 'fuyao_live') {
    return loadDailyHistory();
  }
  const sh = payload.indices.find((i) => i.thscode === '000001.SH') || payload.indices[0];
  const shSent = payload.indexSentiments.find((s) => s.thscode === '000001.SH');
  if (!sh) return loadDailyHistory();
  const safeTotal = Math.max(1, payload.totalTurnoverYi);

  const snapshot: DailyHistorySnapshot = {
    tradeDate: payload.tradeDate,
    savedAt: new Date().toISOString(),
    shClose: sh.lastPrice,
    shSupport: shSent?.support ?? sh.lowPrice,
    shResistance: shSent?.resistance ?? sh.highPrice,
    overallBias: payload.forecast.overallBias,
    sentimentScore: payload.marketSentiment.score,
    sentimentLabel: payload.marketSentiment.label,
    topSectors: payload.sectors.slice(0, 10).map((s) => ({
      name: s.name,
      score: s.score,
      pctChange: s.pctChange,
      turnoverSharePct: Math.round((Math.max(0, s.turnoverYi) / safeTotal) * 10000) / 100,
    })),
    limitUpSnapshot: payload.limitUpPool
      .filter((st) => st && st.thscode)
      .slice(0, 50)
      .map((st) => ({
        thscode: String(st.thscode).toUpperCase(),
        name: String(st.name || st.thscode),
        lastPrice: st.lastPrice,
        continueDays: st.continueDays,
      })),
    limitBreakSnapshot: payload.limitBreakPool
      .filter((st) => st && st.thscode)
      .slice(0, 30)
      .map((st) => ({
        thscode: String(st.thscode).toUpperCase(),
        name: String(st.name || st.thscode),
        lastPrice: st.lastPrice,
      })),
  };

  const existing = loadDailyHistory().filter((h) => h.tradeDate !== payload.tradeDate);
  const next = [...existing, snapshot]
    .sort((a, b) => a.tradeDate.localeCompare(b.tradeDate))
    .slice(-MAX_HISTORY_DAYS);

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(HISTORY_PATH, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

export function attachHistoryInsights(
  payload: MarketOverviewPayload,
  prevStockSnapshots?: Map<string, { openPrice: number; lastPrice: number; prevPrice: number }>
): MarketOverviewPayload {
  const history = saveDailyHistorySnapshot(payload);
  const sh = payload.indices.find((i) => i.thscode === '000001.SH') || payload.indices[0];
  const shClose = sh?.lastPrice ?? 0;

  if (!payload.decisionInsights) return payload;
  const cont = computeSectorContinuityAndReview(
    payload.tradeDate,
    shClose,
    payload.sectors,
    history
  );
  const emotionCycle = computeEmotionCycle({
    tradeDate: payload.tradeDate,
    limitStats: payload.limitStats,
    brokenRatePct: payload.limitBreakSummary.brokenRatePct,
    maxBoardHeight: payload.marketSentiment.maxBoardHeight,
    history,
    prevStockSnapshots,
  });

  return {
    ...payload,
    decisionInsights: {
      ...payload.decisionInsights,
      historyDaysSaved: cont.historyDaysSaved,
      sectorContinuity: cont.sectorContinuity,
      droppedSectors: cont.droppedSectors,
      yesterdayReview: cont.yesterdayReview,
      emotionCycle,
    },
  };
}
