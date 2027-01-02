import fs from 'fs';
import path from 'path';
import type { EtfQuantPayload } from '../src/types/market';
import {
  buildEtfQuantPayload,
  ETF_CORE_UNIVERSE,
  type EtfDailyBar,
} from '../src/lib/etfQuantEngine';
import { fetchQdiiPremiums } from './qdiiPremiumClient';

const FUYAO_BASE = 'https://fuyao.aicubes.cn';
const DATA_DIR = path.resolve(process.cwd(), '.data');
const CACHE_FILE_V3 = path.join(DATA_DIR, 'etf-bars-cache-v3.json');
const CACHE_FILE_V2 = path.join(DATA_DIR, 'etf-bars-cache-v2.json');
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const FETCH_TIMEOUT_MS = 15_000;
const FUYAO_MAX_BATCH = 10;
const FUYAO_WINDOW_MS = Math.floor(4.85 * 365 * 24 * 3600 * 1000); // stay safely within Fuyao 5y cap
// ETFs known to have listed before 2021-01-01; if disk cache starts after 2021-06-01, backfill archive.
const PRE_2022_EXPECTED_CODES = new Set(
  ETF_CORE_UNIVERSE.map((m) => m.code).filter((c) => c !== '511090.SH')
);

function hasIncompleteArchive(barsByCode: Record<string, EtfDailyBar[]>): boolean {
  for (const code of PRE_2022_EXPECTED_CODES) {
    const bars = barsByCode[code];
    if (!Array.isArray(bars) || bars.length < 120) return true;
    if (bars[0].date > '2021-06-01') return true;
  }
  return false;
}

interface EtfBarsCacheFile {
  savedAt: number;
  latestTradeDate: string;
  barsByCode: Record<string, EtfDailyBar[]>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readDiskCache(): EtfBarsCacheFile | null {
  for (const file of [CACHE_FILE_V3, CACHE_FILE_V2]) {
    try {
      if (!fs.existsSync(file)) continue;
      const raw = fs.readFileSync(file, 'utf8');
      const parsed = JSON.parse(raw) as EtfBarsCacheFile;
      if (parsed && typeof parsed.savedAt === 'number' && parsed.barsByCode) {
        return {
          ...parsed,
          // Force refresh once when migrating from v2 -> v3 so new ETFs & Fuyao bars are fetched
          savedAt: file === CACHE_FILE_V3 ? parsed.savedAt : 0,
        };
      }
    } catch {
      continue;
    }
  }
  return null;
}

function writeDiskCache(barsByCode: Record<string, EtfDailyBar[]>, latestTradeDate: string): void {
  try {
    ensureDir();
    // Safety guard: never overwrite a longer historical archive on disk with a truncated series
    const existing = readDiskCache();
    const safeBars: Record<string, EtfDailyBar[]> = { ...barsByCode };
    if (existing) {
      for (const [code, prevBars] of Object.entries(existing.barsByCode)) {
        const nextBars = safeBars[code];
        if (
          Array.isArray(prevBars) &&
          prevBars.length > 0 &&
          Array.isArray(nextBars) &&
          nextBars.length > 0 &&
          prevBars[0].date < nextBars[0].date &&
          nextBars[0].date > '2021-06-01'
        ) {
          safeBars[code] = mergeFuyaoBarsWithBase(prevBars, nextBars);
        }
      }
    }
    const payload: EtfBarsCacheFile = {
      savedAt: Date.now(),
      latestTradeDate,
      barsByCode: safeBars,
    };
    const tmp = `${CACHE_FILE_V3}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmp, CACHE_FILE_V3);
  } catch (err) {
    console.warn('[etfDataClient] cache write failed:', err instanceof Error ? err.message : err);
  }
}

function formatShanghaiDate(msOrStr: unknown): string {
  if (typeof msOrStr === 'string' && /^\d{4}-\d{2}-\d{2}/.test(msOrStr.trim())) {
    return msOrStr.trim().slice(0, 10);
  }
  const n = Number(msOrStr);
  if (!Number.isFinite(n) || n <= 0) return '';
  const ts = n > 1e11 ? n : n * 1000;
  const cst = new Date(ts + 8 * 3600 * 1000);
  const y = cst.getUTCFullYear();
  const m = String(cst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(cst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function median(vals: number[]): number {
  if (vals.length === 0) return 1;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Seamlessly splices Fuyao's latest 5-year forward-adjusted daily bars onto older
 * pre-2022 base bars. If forward-adjustment basis differs at the overlap window,
 * older bars are rescaled by the median overlap ratio so returns remain jump-free.
 */
export function mergeFuyaoBarsWithBase(
  baseBars: EtfDailyBar[],
  fuyaoBars: EtfDailyBar[]
): EtfDailyBar[] {
  if (fuyaoBars.length === 0) return [...baseBars];
  const sortedFuyao = [...fuyaoBars]
    .filter((b) => /^\d{4}-\d{2}-\d{2}$/.test(b.date) && Number.isFinite(b.close) && b.close > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (sortedFuyao.length === 0) return [...baseBars];
  if (baseBars.length === 0) return sortedFuyao;

  const fuyaoStart = sortedFuyao[0].date;
  const fuyaoByDate = new Map(sortedFuyao.map((b) => [b.date, b]));
  const overlapRatios: number[] = [];
  for (const b of baseBars) {
    if (b.date < fuyaoStart || !Number.isFinite(b.close) || b.close <= 0) continue;
    const fb = fuyaoByDate.get(b.date);
    if (fb && fb.close > 0) {
      overlapRatios.push(fb.close / b.close);
      if (overlapRatios.length >= 10) break;
    }
  }

  let scale = 1;
  if (overlapRatios.length > 0) {
    const med = median(overlapRatios);
    if (Number.isFinite(med) && med > 0.2 && med < 5 && Math.abs(med - 1) > 0.002) {
      scale = med;
    }
  }

  const olderScaled: EtfDailyBar[] = baseBars
    .filter((b) => b.date < fuyaoStart && Number.isFinite(b.close) && b.close > 0)
    .map((b) =>
      scale === 1
        ? b
        : {
            ...b,
            open: b.open * scale,
            close: b.close * scale,
            high: b.high * scale,
            low: b.low * scale,
          }
    );

  const byDate = new Map<string, EtfDailyBar>();
  for (const b of olderScaled) byDate.set(b.date, b);
  for (const b of sortedFuyao) byDate.set(b.date, b);
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

interface FuyaoHistBatchItem {
  thscode?: string;
  item?: Array<{
    date_ms?: number | string;
    date?: number | string;
    open_price?: number | string;
    high_price?: number | string;
    low_price?: number | string;
    close_price?: number | string;
    volume?: number | string;
    turnover?: number | string;
  }>;
}

interface FuyaoHistBatchResp {
  data?: {
    item?: FuyaoHistBatchItem[];
  };
}

async function fetchFuyaoBatchBars(codes: string[], apiKey: string): Promise<Map<string, EtfDailyBar[]>> {
  const out = new Map<string, EtfDailyBar[]>();
  const endMs = Date.now();
  const startMs = endMs - FUYAO_WINDOW_MS;

  for (let i = 0; i < codes.length; i += FUYAO_MAX_BATCH) {
    const chunk = codes.slice(i, i + FUYAO_MAX_BATCH);
    const url =
      `${FUYAO_BASE}/api/fund/market/historical-batch` +
      `?thscodes=${encodeURIComponent(chunk.join(','))}` +
      `&interval=1d&start=${startMs}&end=${endMs}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        headers: {
          'X-api-key': apiKey,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        console.warn(`[etfDataClient] Fuyao batch HTTP ${res.status} for ${chunk.length} ETFs`);
        continue;
      }
      const json = (await res.json()) as FuyaoHistBatchResp;
      for (const entry of json?.data?.item || []) {
        const code = String(entry.thscode || '').toUpperCase();
        if (!code || !Array.isArray(entry.item)) continue;
        const bars: EtfDailyBar[] = [];
        for (const r of entry.item) {
          const date = formatShanghaiDate(r.date_ms ?? r.date);
          const close = Number(r.close_price);
          const open = Number(r.open_price);
          const high = Number(r.high_price);
          const low = Number(r.low_price);
          const vol = Number(r.volume ?? 0);
          const amt = Number(r.turnover ?? 0);
          if (!date || !Number.isFinite(close) || close <= 0) continue;
          bars.push({
            date,
            open: Number.isFinite(open) && open > 0 ? open : close,
            close,
            high: Number.isFinite(high) && high > 0 ? high : close,
            low: Number.isFinite(low) && low > 0 ? low : close,
            vol: Number.isFinite(vol) ? vol : 0,
            amt: Number.isFinite(amt) ? amt : 0,
          });
        }
        if (bars.length >= 60) {
          bars.sort((a, b) => a.date.localeCompare(b.date));
          out.set(code, bars);
        }
      }
    } catch (err) {
      console.warn(
        `[etfDataClient] Fuyao batch failed:`,
        err instanceof Error ? err.message : err
      );
    } finally {
      clearTimeout(timer);
    }
    if (i + FUYAO_MAX_BATCH < codes.length) {
      await sleep(250);
    }
  }
  return out;
}

function parseEmKlineLine(line: string): EtfDailyBar | null {
  const parts = line.split(',');
  if (parts.length < 7) return null;
  const date = parts[0].trim();
  const open = Number(parts[1]);
  const close = Number(parts[2]);
  const high = Number(parts[3]);
  const low = Number(parts[4]);
  const vol = Number(parts[5]);
  const amt = Number(parts[6]);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(close) || close <= 0) {
    return null;
  }
  return { date, open, close, high, low, vol, amt };
}

async function fetchEastMoneyBaseBars(secid: string, retries = 3): Promise<EtfDailyBar[]> {
  const url =
    `https://push2his.eastmoney.com/api/qt/stock/kline/get` +
    `?secid=${encodeURIComponent(secid)}` +
    `&ut=fa5fd1943c7b386f172d6893dbfba10b` +
    `&fields1=f1,f2,f3,f4,f5,f6` +
    `&fields2=f51,f52,f53,f54,f55,f56,f57` +
    `&klt=101&fqt=1&beg=20140601&end=20500101&lmt=4000`;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AShareQuantEngine/1.0)',
          Referer: 'https://quote.eastmoney.com/',
          Accept: 'application/json',
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { data?: { klines?: string[] } };
      const lines = json?.data?.klines;
      if (!Array.isArray(lines) || lines.length === 0) throw new Error('empty klines');
      const bars = lines.map(parseEmKlineLine).filter((b): b is EtfDailyBar => b !== null);
      if (bars.length < 100) throw new Error(`insufficient bars (${bars.length})`);
      return bars;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) await sleep(800 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function fetchTencentBaseBars(code: string, minDate = '2014-06-01', maxDate = '2022-06-01'): Promise<EtfDailyBar[]> {
  const m = code.match(/^(\d{6})\.(SH|SZ)$/i);
  if (!m) throw new Error(`Invalid ETF code: ${code}`);
  const sym = `${m[2].toLowerCase()}${m[1]}`;
  const byDate = new Map<string, EtfDailyBar>();
  let curEnd = maxDate;

  for (let page = 0; page < 8; page++) {
    const url = `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${sym},day,${minDate},${curEnd},640,qfq`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AShareQuantEngine/1.0)',
        },
      });
      if (!res.ok) throw new Error(`Tencent HTTP ${res.status}`);
      const json = (await res.json()) as {
        data?: Record<string, { qfqday?: string[][]; day?: string[][] }>;
      };
      const rows = json?.data?.[sym]?.qfqday || json?.data?.[sym]?.day || [];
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
    } finally {
      clearTimeout(timer);
    }
  }
  const bars = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  if (bars.length < 100) throw new Error(`Tencent insufficient bars (${bars.length})`);
  return bars;
}

let memoryCache: { payload: EtfQuantPayload; fetchedAt: number; isComplete: boolean } | null = null;
const MEMORY_TTL_MS = 15 * 60 * 1000;
const INCOMPLETE_RETRY_MS = 15 * 1000;

function latestCloseMap(barsByCode: Record<string, EtfDailyBar[]>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [code, bars] of Object.entries(barsByCode)) {
    if (Array.isArray(bars) && bars.length > 0) {
      out[code] = bars[bars.length - 1].close;
    }
  }
  return out;
}

/**
 * Fetches forward-adjusted daily OHLCV bars for all 19 monitored ETFs:
 * - Primary (recent ~5y): Hithink Fuyao `/api/fund/market/historical-batch` (native forward-adjusted)
 * - Base archive (2014–2021): Local cache (seeded from EastMoney `push2his` with Tencent `fqkline` fallback
 *   only once for missing pre-2022 history, since Fuyao officially caps ETF history to 5 years).
 * - QDII NAV & premiums: Hithink Fuyao-first (`nav-snapshot` + `market/snapshot` + `quota/list`).
 */
export async function getEtfQuantAnalysis(forceRefresh = false): Promise<EtfQuantPayload | null> {
  if (
    !forceRefresh &&
    memoryCache &&
    Date.now() - memoryCache.fetchedAt < (memoryCache.isComplete ? MEMORY_TTL_MS : INCOMPLETE_RETRY_MS)
  ) {
    return memoryCache.payload;
  }

  const disk = readDiskCache();
  const hasAllUniverse =
    disk && ETF_CORE_UNIVERSE.every((m) => Array.isArray(disk.barsByCode[m.code]) && disk.barsByCode[m.code].length >= 120);
  const archiveIncomplete = !disk || hasIncompleteArchive(disk.barsByCode);

  if (!forceRefresh && disk && hasAllUniverse && !archiveIncomplete && Date.now() - disk.savedAt < CACHE_TTL_MS) {
    const qdiiPremiums = await fetchQdiiPremiums(latestCloseMap(disk.barsByCode), false).catch(() => []);
    const qdiiSrc = qdiiPremiums.some((q) => q.source === 'fuyao_live') ? '扶摇实时净值' : '东财净值兜底';
    const built = buildEtfQuantPayload({
      barsByCode: disk.barsByCode,
      dataSource: 'cached_local',
      dataSourceNote: `已命中本地 ${Object.keys(disk.barsByCode).length} 只 ETF 前复权日线缓存（截至 ${disk.latestTradeDate} · 近5年扶摇同步 · QDII ${qdiiSrc}）`,
      qdiiPremiums,
    });
    if (built) {
      memoryCache = { payload: built, fetchedAt: Date.now(), isComplete: true };
      return built;
    }
  }

  const baseBarsByCode: Record<string, EtfDailyBar[]> = { ...(disk?.barsByCode || {}) };
  const apiKey = (process.env.FUYAO_API_KEY || '').trim();
  const allCodes = ETF_CORE_UNIVERSE.map((m) => m.code);

  // Step 1: Fuyao-first incremental 5-year sync
  const fuyaoBarsMap = apiKey ? await fetchFuyaoBatchBars(allCodes, apiKey) : new Map<string, EtfDailyBar[]>();

  // Step 2: Fill missing base history (new ETFs, truncated pre-2022 archive, or Fuyao gaps) from EastMoney,
  // with Tencent paged qfq fallback when EastMoney drops connections.
  const needEmBase = ETF_CORE_UNIVERSE.filter((meta) => {
    const cached = baseBarsByCode[meta.code];
    const hasRecentFuyao = fuyaoBarsMap.has(meta.code);
    if (!cached || cached.length < 120) return true;
    if (PRE_2022_EXPECTED_CODES.has(meta.code) && cached[0].date > '2021-06-01') return true;
    if (!hasRecentFuyao) return true;
    return false;
  });

  const emFetched: Record<string, EtfDailyBar[]> = {};
  if (needEmBase.length > 0) {
    // Gentle waves of 3 avoid EastMoney burst throttling during cold-start seeding
    const waveSize = 3;
    for (let i = 0; i < needEmBase.length; i += waveSize) {
      const wave = needEmBase.slice(i, i + waveSize);
      const results = await Promise.all(
        wave.map(async (meta) => {
          try {
            const bars = await fetchEastMoneyBaseBars(meta.secid);
            return { code: meta.code, bars, ok: true as const };
          } catch (err) {
            console.warn(
              `[etfDataClient] EM base fetch failed for ${meta.code}:`,
              err instanceof Error ? err.message : err
            );
            // Fallback to Tencent paged qfq for pre-2022 base history when Fuyao covers recent 5y
            if (fuyaoBarsMap.has(meta.code)) {
              try {
                const tcBars = await fetchTencentBaseBars(meta.code);
                return { code: meta.code, bars: tcBars, ok: true as const };
              } catch (tcErr) {
                console.warn(
                  `[etfDataClient] Tencent fallback failed for ${meta.code}:`,
                  tcErr instanceof Error ? tcErr.message : tcErr
                );
              }
            }
            return { code: meta.code, bars: [] as EtfDailyBar[], ok: false as const };
          }
        })
      );
      for (const r of results) {
        if (r.ok && r.bars.length > 0) {
          emFetched[r.code] = r.bars;
        }
      }
      if (i + waveSize < needEmBase.length) await sleep(600);
    }
  }

  // Step 3: Seamlessly merge pre-2022 base + Fuyao latest 5-year forward-adjusted bars
  const mergedBars: Record<string, EtfDailyBar[]> = {};
  let fuyaoOkCount = 0;
  let emOnlyCount = 0;
  for (const meta of ETF_CORE_UNIVERSE) {
    const base = emFetched[meta.code] || baseBarsByCode[meta.code] || [];
    const fy = fuyaoBarsMap.get(meta.code) || [];
    if (fy.length > 0) {
      fuyaoOkCount += 1;
      mergedBars[meta.code] = mergeFuyaoBarsWithBase(base, fy);
    } else if (base.length > 0) {
      if (emFetched[meta.code]) emOnlyCount += 1;
      mergedBars[meta.code] = base;
    }
  }

  const totalAvail = Object.keys(mergedBars).length;
  if (totalAvail >= 8) {
    const qdiiPremiums = await fetchQdiiPremiums(latestCloseMap(mergedBars), forceRefresh).catch(() => []);
    const qdiiSrc = qdiiPremiums.some((q) => q.source === 'fuyao_live') ? '扶摇实时净值' : '东财净值兜底';
    const dataSource: EtfQuantPayload['dataSource'] =
      fuyaoOkCount > 0 ? 'fuyao_live' : 'eastmoney_live';
    const dataSourceNote =
      fuyaoOkCount > 0
        ? `近5年日线由同花顺扶摇直连更新（${fuyaoOkCount}/${ETF_CORE_UNIVERSE.length} 只），2015–2021 早期归档由本地前复权底座无缝拼接${emOnlyCount > 0 ? `（${emOnlyCount} 只东财补充）` : ''} · QDII ${qdiiSrc}`
        : `扶摇历史日线暂不可用，已回退东财前复权日线（${totalAvail}/${ETF_CORE_UNIVERSE.length} 只可用） · QDII ${qdiiSrc}`;

    const built = buildEtfQuantPayload({
      barsByCode: mergedBars,
      dataSource,
      dataSourceNote,
      qdiiPremiums,
    });

    if (built) {
      if (totalAvail >= ETF_CORE_UNIVERSE.length - 2) {
        writeDiskCache(mergedBars, built.tradeDate);
      }
      const isComplete = !hasIncompleteArchive(mergedBars);
      memoryCache = { payload: built, fetchedAt: Date.now(), isComplete };
      return built;
    }
  }

  // Fallback to stale disk cache if network fails completely
  if (disk) {
    const qdiiPremiums = await fetchQdiiPremiums(latestCloseMap(disk.barsByCode), false).catch(() => []);
    const built = buildEtfQuantPayload({
      barsByCode: disk.barsByCode,
      dataSource: 'cached_local',
      dataSourceNote: `实时拉取暂不可用，已回退本地历史日线缓存（截至 ${disk.latestTradeDate}）`,
      qdiiPremiums,
    });
    if (built) {
      memoryCache = { payload: built, fetchedAt: Date.now(), isComplete: false };
      return built;
    }
  }

  return null;
}
