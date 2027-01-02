import fs from 'fs';
import path from 'path';
import type { PortfolioFillRecord, PortfolioLedger, PortfolioPosition } from '../src/types/market';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const LEDGER_FILE = path.join(DATA_DIR, 'portfolio-ledger.json');

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function defaultLedger(): PortfolioLedger {
  return {
    updatedAt: new Date().toISOString(),
    totalCapital: 200000,
    monthStartEquity: 200000,
    positions: [],
    fills: [],
  };
}

export function loadPortfolioLedger(): PortfolioLedger {
  try {
    if (!fs.existsSync(LEDGER_FILE)) return defaultLedger();
    const raw = JSON.parse(fs.readFileSync(LEDGER_FILE, 'utf8')) as Partial<PortfolioLedger>;
    const totalCapital = Number.isFinite(Number(raw.totalCapital)) && Number(raw.totalCapital) > 0
      ? Number(raw.totalCapital)
      : 200000;
    const monthStartEquity =
      Number.isFinite(Number(raw.monthStartEquity)) && Number(raw.monthStartEquity) > 0
        ? Number(raw.monthStartEquity)
        : totalCapital;
    return {
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      totalCapital,
      monthStartEquity,
      positions: Array.isArray(raw.positions) ? raw.positions : [],
      fills: Array.isArray(raw.fills) ? raw.fills : [],
    };
  } catch {
    return defaultLedger();
  }
}

export function savePortfolioLedger(ledger: PortfolioLedger): PortfolioLedger {
  ensureDir();
  const next: PortfolioLedger = {
    ...ledger,
    updatedAt: new Date().toISOString(),
    fills: ledger.fills.slice(0, 120),
  };
  const tmp = `${LEDGER_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmp, LEDGER_FILE);
  return next;
}

export function updateLedgerSettings(patch: {
  totalCapital?: number;
  monthStartEquity?: number;
}): PortfolioLedger {
  const cur = loadPortfolioLedger();
  if (Number.isFinite(patch.totalCapital) && (patch.totalCapital as number) > 0) {
    cur.totalCapital = Math.round((patch.totalCapital as number) * 100) / 100;
  }
  if (Number.isFinite(patch.monthStartEquity) && (patch.monthStartEquity as number) > 0) {
    cur.monthStartEquity = Math.round((patch.monthStartEquity as number) * 100) / 100;
  }
  return savePortfolioLedger(cur);
}

export function upsertLedgerPosition(pos: PortfolioPosition): PortfolioLedger {
  const cur = loadPortfolioLedger();
  const normCode = pos.code.trim().toUpperCase();
  const idx = cur.positions.findIndex((p) => p.code.toUpperCase() === normCode);
  const clean: PortfolioPosition = {
    ...pos,
    code: normCode,
    name: pos.name.trim() || normCode,
    shares: Math.max(0, Math.round(pos.shares)),
    costPrice: Math.max(0, Number(pos.costPrice)),
    lastPrice: Math.max(0, Number(pos.lastPrice) || Number(pos.costPrice)),
    peakPrice: Math.max(Number(pos.peakPrice) || 0, Number(pos.lastPrice) || 0, Number(pos.costPrice) || 0),
    entryDate: /^\d{4}-\d{2}-\d{2}$/.test(pos.entryDate) ? pos.entryDate : new Date().toISOString().slice(0, 10),
  };
  if (clean.shares === 0) {
    cur.positions = cur.positions.filter((p) => p.code.toUpperCase() !== normCode);
  } else if (idx >= 0) {
    cur.positions[idx] = clean;
  } else {
    cur.positions.push(clean);
  }
  return savePortfolioLedger(cur);
}

export function deleteLedgerPosition(code: string): PortfolioLedger {
  const cur = loadPortfolioLedger();
  const normCode = code.trim().toUpperCase();
  cur.positions = cur.positions.filter((p) => p.code.toUpperCase() !== normCode);
  return savePortfolioLedger(cur);
}

export function appendLedgerFill(fill: Omit<PortfolioFillRecord, 'id' | 'slippageBps'>): PortfolioLedger {
  const cur = loadPortfolioLedger();
  const dir = fill.side === 'buy' ? 1 : -1;
  const slippageBps =
    fill.plannedPrice > 0
      ? Math.round(((fill.actualPrice - fill.plannedPrice) / fill.plannedPrice) * 10000 * dir * 10) / 10
      : 0;
  const record: PortfolioFillRecord = {
    ...fill,
    id: `fill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    code: fill.code.trim().toUpperCase(),
    slippageBps,
  };
  cur.fills = [record, ...cur.fills];
  return savePortfolioLedger(cur);
}
