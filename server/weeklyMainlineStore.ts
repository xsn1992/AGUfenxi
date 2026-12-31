import fs from 'fs';
import path from 'path';
import type { WeeklyBullMainlinePlan } from '../src/types/market';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'weekly_mainlines.json');

export function loadLockedWeeklyMainlines(tradeDate: string): WeeklyBullMainlinePlan | null {
  try {
    if (!fs.existsSync(STORE_PATH)) return null;
    const raw = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as WeeklyBullMainlinePlan;
    if (!raw || !raw.lockExpiresAt || !Array.isArray(raw.mainlines) || raw.mainlines.length === 0) {
      return null;
    }
    // Keep locked plan active strictly until lockExpiresAt (at least 7 calendar days)
    if (tradeDate < raw.lockExpiresAt) {
      return { ...raw, isLocked: true };
    }
    return null;
  } catch {
    return null;
  }
}

export function persistWeeklyMainlines(plan: WeeklyBullMainlinePlan): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(plan, null, 2), 'utf8');
  } catch (err) {
    console.warn('[weeklyMainlineStore] 保存周度主线失败:', err instanceof Error ? err.message : err);
  }
}
