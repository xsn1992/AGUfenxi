import fs from 'fs';
import path from 'path';
import type {
  MarketOverviewPayload,
  TradePlanHistoryEntry,
  TradePlanHistorySummary,
} from '../src/types/market';
import {
  buildTradePlanSnapshotEntry,
  evaluatePendingPlanEntries,
  summarizeTradePlanHistory,
} from '../src/lib/tradePlanReviewEngine';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const HISTORY_FILE = path.join(DATA_DIR, 'trade-plan-history.json');
const MAX_HISTORY_DAYS = 120;

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadTradePlanHistoryEntries(): TradePlanHistoryEntry[] {
  try {
    if (!fs.existsSync(HISTORY_FILE)) return [];
    const raw = fs.readFileSync(HISTORY_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is TradePlanHistoryEntry =>
        Boolean(e) && typeof e.tradeDate === 'string' && Array.isArray(e.picks)
    );
  } catch {
    return [];
  }
}

function saveTradePlanHistoryEntries(entries: TradePlanHistoryEntry[]): void {
  ensureDir();
  const trimmed = [...entries]
    .sort((a, b) => a.tradeDate.localeCompare(b.tradeDate))
    .slice(-MAX_HISTORY_DAYS);
  const tmpFile = `${HISTORY_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(trimmed, null, 2), 'utf8');
  fs.renameSync(tmpFile, HISTORY_FILE);
}

/**
 * Evaluates the immediately preceding pending execution plan against current live market data,
 * persists today's live snapshot, and returns an honest historical summary.
 * Only writes to disk when payload.dataSource === 'fuyao_live' so fallback snapshots never pollute history.
 */
export function recordAndSummarizeTradePlanHistory(
  payload: MarketOverviewPayload
): TradePlanHistorySummary {
  const existing = loadTradePlanHistoryEntries();

  if (payload.dataSource !== 'fuyao_live') {
    return summarizeTradePlanHistory(existing);
  }

  let updated = evaluatePendingPlanEntries(existing, payload);

  const snapshot = buildTradePlanSnapshotEntry(payload);
  if (snapshot) {
    const idx = updated.findIndex((e) => e.tradeDate === snapshot.tradeDate);
    if (idx >= 0) {
      // Preserve evaluated status if this date was somehow already settled, otherwise refresh today's pending snapshot
      if (updated[idx].status !== 'evaluated') {
        updated = [...updated];
        updated[idx] = snapshot;
      }
    } else {
      updated = [...updated, snapshot];
    }
  }

  try {
    saveTradePlanHistoryEntries(updated);
  } catch (err) {
    console.warn(
      '[tradePlanHistoryStore] failed to persist history:',
      err instanceof Error ? err.message : err
    );
  }

  return summarizeTradePlanHistory(updated);
}
