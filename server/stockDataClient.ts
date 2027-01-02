import fs from 'fs';
import path from 'path';
import type { StockQuantPayload } from '../src/types/market';
import type { EtfDailyBar } from '../src/lib/etfQuantEngine';
import {
  buildStockQuantPayload,
  STOCK_CORE_UNIVERSE,
  STOCK_SAFE_BONDS,
  type StockDailyBar,
} from '../src/lib/stockQuantEngine';

const FUYAO_BASE = 'https://fuyao.aicubes.cn';
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STOCK_CACHE_FILE = path.join(DATA_DIR, 'stock-bars-cache-v1.json');
const ETF_CACHE_FILE = path.join(DATA_DIR, 'etf-bars-cache-v3.json');
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MEMORY_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 14_000;
const BENCHMARK_CODE = '510300.SH';

interface StockBarsCacheFile {
  savedAt: number;
  latestTradeDate: string;
  barsByCode: Record<string, StockDailyBar[]>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readDiskCache(): StockBarsCacheFile | null {
  try {
    if (!fs.existsSync(STOCK_CACHE_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(STOCK_CACHE_FILE, 'utf8')) as StockBarsCacheFile;
    if (parsed && typeof parsed.savedAt === 'number' && parsed.barsByCode) return parsed;
  } catch {
    return null;
  }
  return null;
}

function writeDiskCache(barsByCode: Record<string, StockDailyBar[]>, latestTradeDate: string): void {
  try {
    ensureDir();
    const existing = readDiskCache();
    const safeBars: Record<string, StockDailyBar[]> = { ...barsByCode };
    if (existing) {
      for (const [code, prev] of Object.entries(existing.barsByCode)) {
        const next = safeBars[code];
        if (Array.isArray(prev) && prev.length > (next?.length || 0) && (!next || prev[0].date < next[0].date)) {
          safeBars[code] = prev;
        }
      }
    }
    const tmp = `${STOCK_CACHE_FILE}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ savedAt: Date.now(), latestTradeDate, barsByCode: safeBars }),
      'utf8'
    );
    fs.renameSync(tmp, STOCK_CACHE_FILE);
  } catch (err) {
    console.warn('[stockDataClient] cache write failed:', err instanceof Error ? err.message : err);
  }
}

function readEtfArchive(): Record<string, EtfDailyBar[]> {
  try {
    if (!fs.existsSync(ETF_CACHE_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(ETF_CACHE_FILE, 'utf8')) as {
      barsByCode?: Record<string, EtfDailyBar[]>;
    };
    return parsed?.barsByCode || {};
  } catch {
    return {};
  }
}

async function fetchTencentStockHistory(code: string, minDate = '2014-06-01'): Promise<StockDailyBar[]> {
  const m = code.match(/^(\d{6})\.(SH|SZ)$/i);
  if (!m) throw new Error(`Invalid stock code: ${code}`);
  const sym = `${m[2].toLowerCase()}${m[1]}`;
  const byDate = new Map<string, StockDailyBar>();
  let curEnd = new Date().toISOString().slice(0, 10);

  for (let page = 0; page < 9; page++) {
    const url = `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${sym},day,${minDate},${curEnd},640,qfq`;
    let rows: string[][] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AShareQuantEngine/1.0)' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (!text.trim().startsWith('{')) throw new Error('upstream non-JSON response');
        const json = JSON.parse(text) as {
          data?: Record<string, { qfqday?: string[][]; day?: string[][] }>;
        };
        rows = json?.data?.[sym]?.qfqday || json?.data?.[sym]?.day || [];
        break;
      } catch (err) {
        if (attempt === 2) throw err;
        await sleep(600 * (attempt + 1));
      } finally {
        clearTimeout(timer);
      }
    }
    if (!Array.isArray(rows) || rows.length === 0) break;
    let earliest = curEnd;
    for (const row of rows) {
      const date = String(row[0] || '').trim();
      const open = Number(row[1]);
      const close = Number(row[2]);
      const high = Number(row[3]);
      const low = Number(row[4]);
      const vol = Number(row[5] ?? 0);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(close) || close <= 0) continue;
      if (date < earliest) earliest = date;
      byDate.set(date, {
        date,
        open: Number.isFinite(open) && open > 0 ? open : close,
        close,
        high: Number.isFinite(high) && high > 0 ? high : close,
        low: Number.isFinite(low) && low > 0 ? low : close,
        vol: Number.isFinite(vol) ? vol : 0,
        amt: 0,
      });
    }
    if (earliest <= minDate || earliest >= curEnd || rows.length < 50) break;
    const dt = new Date(`${earliest}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() - 1);
    curEnd = dt.toISOString().slice(0, 10);
  }
  const bars = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  if (bars.length < 150) throw new Error(`insufficient bars (${bars.length})`);
  return bars;
}

interface FuyaoSnapItem {
  thscode?: string;
  trade_date?: string;
  open_price?: number | string;
  last_price?: number | string;
  high_price?: number | string;
  low_price?: number | string;
  volume?: number | string;
  turnover?: number | string;
}

/** Uses Hithink Fuyao live snapshot API to refresh the latest trading day bar when newer than archive. */
async function overlayFuyaoSnapshots(
  barsByCode: Record<string, StockDailyBar[]>,
  apiKey: string
): Promise<number> {
  let updated = 0;
  const codes = STOCK_CORE_UNIVERSE.map((m) => m.code);
  const chunkSize = 20;
  for (let i = 0; i < codes.length; i += chunkSize) {
    const chunk = codes.slice(i, i + chunkSize);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const url = `${FUYAO_BASE}/api/a-share/prices/snapshot?thscodes=${encodeURIComponent(chunk.join(','))}`;
      const res = await fetch(url, {
        headers: { 'X-api-key': apiKey, Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { data?: { item?: FuyaoSnapItem[] }; item?: FuyaoSnapItem[] };
      const items = json?.data?.item || json?.item || [];
      for (const it of items) {
        const code = String(it.thscode || '').toUpperCase();
        const close = Number(it.last_price);
        const date = String(it.trade_date || '').slice(0, 10);
        if (!code || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !(close > 0)) continue;
        const arr = barsByCode[code];
        if (!arr || arr.length === 0) continue;
        const last = arr[arr.length - 1];
        if (date < last.date) continue;
        const bar: StockDailyBar = {
          date,
          open: Number(it.open_price) > 0 ? Number(it.open_price) : close,
          close,
          high: Number(it.high_price) > 0 ? Number(it.high_price) : close,
          low: Number(it.low_price) > 0 ? Number(it.low_price) : close,
          vol: Number(it.volume) || 0,
          amt: Number(it.turnover) || 0,
        };
        if (date === last.date) {
          arr[arr.length - 1] = bar;
        } else {
          arr.push(bar);
        }
        updated++;
      }
    } catch {
      // Snapshot overlay is best-effort; full qfq archive still valid
    } finally {
      clearTimeout(timer);
    }
  }
  return updated;
}

let memoryCache: { payload: StockQuantPayload; fetchedAt: number } | null = null;

function buildFromBars(
  stockBarsByCode: Record<string, StockDailyBar[]>,
  dataSource: StockQuantPayload['dataSource'],
  dataSourceNote: string
): StockQuantPayload | null {
  const etfArchive = readEtfArchive();
  const bondBarsByCode: Record<string, EtfDailyBar[]> = {};
  for (const b of STOCK_SAFE_BONDS) {
    if (Array.isArray(etfArchive[b.code])) {
      bondBarsByCode[b.code] = etfArchive[b.code];
    }
  }
  const benchmarkBars = etfArchive[BENCHMARK_CODE] || [];
  return buildStockQuantPayload({
    stockBarsByCode,
    bondBarsByCode,
    benchmarkBars,
    dataSource,
    dataSourceNote,
  });
}

export async function getStockQuantAnalysis(forceRefresh = false): Promise<StockQuantPayload | null> {
  if (!forceRefresh && memoryCache && Date.now() - memoryCache.fetchedAt < MEMORY_TTL_MS) {
    return memoryCache.payload;
  }

  const disk = readDiskCache();
  const hasMost =
    disk &&
    STOCK_CORE_UNIVERSE.filter(
      (m) => Array.isArray(disk.barsByCode[m.code]) && disk.barsByCode[m.code].length >= 150
    ).length >=
      STOCK_CORE_UNIVERSE.length - 3;

  if (!forceRefresh && disk && hasMost && Date.now() - disk.savedAt < CACHE_TTL_MS) {
    const built = buildFromBars(
      disk.barsByCode,
      'cached_local',
      `已命中本地 ${Object.keys(disk.barsByCode).length} 只核心股前复权日线缓存（截至 ${disk.latestTradeDate}）· 含国债ETF防御底座`
    );
    if (built) {
      memoryCache = { payload: built, fetchedAt: Date.now() };
      return built;
    }
  }

  const nextBars: Record<string, StockDailyBar[]> = { ...(disk?.barsByCode || {}) };
  const needFetch = STOCK_CORE_UNIVERSE.filter((m) => {
    const arr = nextBars[m.code];
    if (!arr || arr.length < 150) return true;
    return false;
  });

  const wave = 2;
  for (let i = 0; i < needFetch.length; i += wave) {
    const chunk = needFetch.slice(i, i + wave);
    await Promise.all(
      chunk.map(async (meta) => {
        try {
          nextBars[meta.code] = await fetchTencentStockHistory(meta.code);
        } catch (err) {
          console.warn(
            `[stockDataClient] fetch failed for ${meta.code}:`,
            err instanceof Error ? err.message : err
          );
        }
      })
    );
    if (i + wave < needFetch.length) await sleep(900);
  }

  const apiKey = (process.env.FUYAO_API_KEY || '').trim();
  const fuyaoUpdated = apiKey ? await overlayFuyaoSnapshots(nextBars, apiKey) : 0;

  const availCount = Object.keys(nextBars).filter((c) => (nextBars[c]?.length || 0) >= 150).length;
  if (availCount >= 20) {
    const dataSource: StockQuantPayload['dataSource'] =
      fuyaoUpdated > 0 ? 'fuyao_live' : 'tencent_live';
    const note =
      fuyaoUpdated > 0
        ? `扶摇实时快照已校准 ${fuyaoUpdated} 只核心股最新交易日；12年前复权长历史底座由腾讯前复权日线提供（${availCount}/${STOCK_CORE_UNIVERSE.length} 只可用），并复用本地国债ETF防线`
        : `12年前复权日线由腾讯行情源提供（${availCount}/${STOCK_CORE_UNIVERSE.length} 只可用），并复用本地国债ETF防线与沪深300ETF基准`;
    const built = buildFromBars(nextBars, dataSource, note);
    if (built) {
      writeDiskCache(nextBars, built.tradeDate);
      memoryCache = { payload: built, fetchedAt: Date.now() };
      return built;
    }
  }

  if (disk) {
    const built = buildFromBars(
      disk.barsByCode,
      'cached_local',
      `实时拉取暂不可用，已回退本地股票历史缓存（截至 ${disk.latestTradeDate}）`
    );
    if (built) {
      memoryCache = { payload: built, fetchedAt: Date.now() };
      return built;
    }
  }

  return null;
}
