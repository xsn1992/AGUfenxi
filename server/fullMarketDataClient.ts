import fs from 'node:fs';
import path from 'node:path';
import type { StockQuantPayload } from '../src/types/market';
import {
  buildFullMarketQuantPayload,
  type FullMarketEtfSeries,
  type FullMarketLiveSnapshotMeta,
  type FullMarketPanel,
  type FullMarketStockMeta,
} from '../src/lib/fullMarketQuantEngine';
import { getStockQuantAnalysis } from './stockDataClient';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const META_PATH = path.join(DATA_DIR, 'full-market-meta-v1.json');
const BARS_PATH = path.join(DATA_DIR, 'full-market-bars-v1.bin');
const SNAP_PATH = path.join(DATA_DIR, 'full-market-snapshot-v1.json');
const ETF_CACHE_PATH = path.join(DATA_DIR, 'etf-bars-cache-v3.json');

const BOND_ETFS = [
  { code: '511010.SH', name: '国债ETF(5年)' },
  { code: '511260.SH', name: '十年国债ETF' },
  { code: '511090.SH', name: '30年国债ETF' },
];

interface RawSnapshotRow {
  symbol: string;
  code: string;
  name: string;
  per?: number;
  pb?: number;
  mktcap?: number;
  amount?: number;
}

let cachedPayload: StockQuantPayload | null = null;
let cachedAtMs = 0;
let cachedKey = '';
let inflight: Promise<StockQuantPayload> | null = null;

function alignEtf(
  barsByCode: Record<string, Array<{ date: string; open?: number; close: number }>>,
  code: string,
  name: string,
  dates: string[]
): FullMarketEtfSeries {
  const T = dates.length;
  const open = new Float64Array(T);
  const close = new Float64Array(T);
  const ok = new Uint8Array(T);
  const byDate = new Map<string, { open?: number; close: number }>();
  for (const b of barsByCode[code] || []) {
    if (b && b.date && b.close > 0) byDate.set(b.date, b);
  }
  let lastC = 0;
  let cnt = 0;
  for (let t = 0; t < T; t++) {
    const b = byDate.get(dates[t]);
    if (b && b.close > 0) {
      open[t] = b.open && b.open > 0 ? b.open : b.close;
      close[t] = b.close;
      lastC = b.close;
      cnt++;
      if (cnt >= 45) ok[t] = 1;
    } else if (lastC > 0) {
      open[t] = lastC;
      close[t] = lastC;
    }
  }
  return { code, name, open, close, ok };
}

function summarizeSnapshot(
  rows: RawSnapshotRow[],
  sampleRule: string,
  bars: Float32Array,
  nStock: number,
  nDays: number
): FullMarketLiveSnapshotMeta {
  let capOver1000Yi = 0;
  let cap300To1000Yi = 0;
  let cap100To300Yi = 0;
  let cap50To100Yi = 0;
  let capUnder50Yi = 0;
  const byCode = new Map<string, { mktcapYi?: number; pe?: number; pb?: number; name?: string }>();

  for (const r of rows) {
    const mktYi = Number.isFinite(Number(r.mktcap)) ? Number(r.mktcap) / 10000 : 0;
    if (mktYi >= 1000) capOver1000Yi++;
    else if (mktYi >= 300) cap300To1000Yi++;
    else if (mktYi >= 100) cap100To300Yi++;
    else if (mktYi >= 50) cap50To100Yi++;
    else capUnder50Yi++;

    const ex = r.symbol?.startsWith('sh') ? 'SH' : 'SZ';
    byCode.set(`${r.code}.${ex}`, {
      mktcapYi: mktYi > 0 ? Math.round(mktYi * 100) / 100 : undefined,
      pe: Number.isFinite(Number(r.per)) ? Math.round(Number(r.per) * 100) / 100 : undefined,
      pb: Number.isFinite(Number(r.pb)) ? Math.round(Number(r.pb) * 100) / 100 : undefined,
      name: r.name,
    });
  }

  // Median 20d avg amount in latest panel slice
  const stride = nStock * nDays;
  const amts: number[] = [];
  for (let j = 0; j < nStock; j++) {
    let s = 0;
    let c = 0;
    for (let t = nDays - 1; t >= Math.max(0, nDays - 25) && c < 20; t--) {
      const a = bars[4 * stride + j * nDays + t];
      if (a > 0) {
        s += a;
        c++;
      }
    }
    if (c >= 10) amts.push(s / c / 1e8);
  }
  amts.sort((a, b) => a - b);
  const medianDailyAmtYi = amts.length ? Math.round(amts[Math.floor(amts.length / 2)] * 100) / 100 : 0.77;

  return {
    liveTotalCount: rows.length,
    capOver1000Yi,
    cap300To1000Yi,
    cap100To300Yi,
    cap50To100Yi,
    capUnder50Yi,
    sampleRule,
    medianDailyAmtYi,
    byCode,
  };
}

async function fetchLiveSinaSnapshot(timeoutMs = 15000): Promise<RawSnapshotRow[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const all: RawSnapshotRow[] = [];
    const seen = new Set<string>();
    const pageSize = 100;
    for (let page = 1; page <= 65; page++) {
      const url = `https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?page=${page}&num=${pageSize}&sort=symbol&asc=1&node=hs_a&symbol=&_s_r_a=page`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Referer: 'https://finance.sina.com.cn/' },
      });
      if (!res.ok) break;
      const chunk = (await res.json()) as RawSnapshotRow[];
      if (!Array.isArray(chunk) || chunk.length === 0) break;
      for (const r of chunk) {
        if (!r.symbol || (!r.symbol.startsWith('sh6') && !r.symbol.startsWith('sz0') && !r.symbol.startsWith('sz3'))) continue;
        if (!r.name || r.name.includes('ST') || r.name.includes('退')) continue;
        if (seen.has(r.symbol)) continue;
        seen.add(r.symbol);
        all.push(r);
      }
      if (chunk.length < pageSize) break;
    }
    return all.length >= 4000 ? all : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function hasFullMarketCache(): boolean {
  return fs.existsSync(META_PATH) && fs.existsSync(BARS_PATH) && fs.existsSync(ETF_CACHE_PATH);
}

export async function getFullMarketQuantAnalysis(forceRefresh = false): Promise<StockQuantPayload | null> {
  if (!hasFullMarketCache()) {
    return getStockQuantAnalysis(forceRefresh);
  }

  const metaStat = fs.statSync(META_PATH);
  const etfStat = fs.statSync(ETF_CACHE_PATH);
  const cacheKey = `${metaStat.mtimeMs}:${etfStat.mtimeMs}`;

  if (!forceRefresh && cachedPayload && cachedKey === cacheKey && Date.now() - cachedAtMs < 6 * 3600 * 1000) {
    return cachedPayload;
  }

  if (inflight && !forceRefresh) return inflight;

  const task = (async (): Promise<StockQuantPayload> => {
    const meta = JSON.parse(fs.readFileSync(META_PATH, 'utf8')) as {
      dates: string[];
      N: number;
      T: number;
      sampleRule: string;
      totalFullMarketCount: number;
      stocks: FullMarketStockMeta[];
    };
    const rawBuf = fs.readFileSync(BARS_PATH);
    const floatLen = Math.floor(rawBuf.byteLength / 4);
    const alignedCopy = new Float32Array(floatLen);
    alignedCopy.set(new Float32Array(rawBuf.buffer, rawBuf.byteOffset, floatLen));

    const etfRaw = JSON.parse(fs.readFileSync(ETF_CACHE_PATH, 'utf8')) as {
      barsByCode: Record<string, Array<{ date: string; open?: number; close: number }>>;
    };

    let snapRows: RawSnapshotRow[] = [];
    let dataSource: StockQuantPayload['dataSource'] = 'cached_local';
    let liveUpdatedNote = '';

    if (fs.existsSync(SNAP_PATH)) {
      try {
        const s = JSON.parse(fs.readFileSync(SNAP_PATH, 'utf8')) as { stocks?: RawSnapshotRow[] };
        if (Array.isArray(s.stocks)) snapRows = s.stocks;
      } catch {
        snapRows = [];
      }
    }

    if (forceRefresh) {
      const liveRows = await fetchLiveSinaSnapshot(12000);
      if (liveRows && liveRows.length >= 4000) {
        snapRows = liveRows;
        dataSource = 'tencent_live';
        liveUpdatedNote = '（实时快照已通过新浪 hs_a 刷新）';
        try {
          fs.writeFileSync(
            SNAP_PATH,
            JSON.stringify({ savedAt: new Date().toISOString(), total: liveRows.length, stocks: liveRows })
          );
        } catch {
          // ignore write error
        }
      }
    }

    const bonds = BOND_ETFS.map((b) => alignEtf(etfRaw.barsByCode, b.code, b.name, meta.dates));
    const benchmark = alignEtf(etfRaw.barsByCode, '510300.SH', '沪深300ETF', meta.dates);
    const gold = alignEtf(etfRaw.barsByCode, '518880.SH', '黄金ETF', meta.dates);

    const snapshotMeta = summarizeSnapshot(
      snapRows.length > 0
        ? snapRows
        : meta.stocks.map((s) => ({
            symbol: s.symbol,
            code: s.code.slice(0, 6),
            name: s.name,
            per: s.pe,
            pb: s.pb,
            mktcap: (s.mktcapYi || 0) * 10000,
          })),
      meta.sampleRule || '全市场非ST沪深A股按代码1/5无偏分层抽样',
      alignedCopy,
      meta.N,
      meta.T
    );

    const panel: FullMarketPanel = {
      dates: meta.dates,
      nStock: meta.N,
      nDays: meta.T,
      bars: alignedCopy,
      stocks: meta.stocks,
      bonds,
      benchmark,
      gold,
      dataSource,
      dataSourceNote: `全市场${snapshotMeta.liveTotalCount}只非ST沪深A股快照 + ${meta.N}只12年前复权日线(${meta.dates[0]}→${meta.dates[meta.dates.length - 1]})${liveUpdatedNote}`,
      snapshotMeta,
    };

    const payload = buildFullMarketQuantPayload(panel);
    cachedPayload = payload;
    cachedAtMs = Date.now();
    cachedKey = cacheKey;
    return payload;
  })();

  inflight = task;
  try {
    return await task;
  } finally {
    inflight = null;
  }
}
