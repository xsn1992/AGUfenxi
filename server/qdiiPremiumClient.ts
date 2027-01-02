import type { EtfQdiiPremium } from '../src/types/market';

const FUYAO_BASE = 'https://fuyao.aicubes.cn';
const EM_NAV_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; AGUfenxi/1.0)',
  Referer: 'https://fundf10.eastmoney.com/',
};

const QDII_TARGETS: Array<{ code: string; shortName: string; fallbackAlt: string }> = [
  { code: '513100.SH', shortName: '纳指ETF', fallbackAlt: '513520.SH 日经ETF 或 518880.SH 黄金ETF（规避高溢价与暂停申购风险）' },
  { code: '513500.SH', shortName: '标普500ETF', fallbackAlt: '518880.SH 黄金ETF 或 510300.SH 沪深300ETF（规避溢价回撤）' },
  { code: '513520.SH', shortName: '日经ETF', fallbackAlt: '510880.SH 红利ETF 或 518880.SH 黄金ETF' },
];

interface NavEntry {
  nav: number;
  navDate: string;
  lastPrice?: number;
  sgzt: string;
  shzt: string;
  quotaConfirmed: boolean;
  source: 'fuyao_live' | 'eastmoney_fallback';
}

const CACHE_TTL_MS = 10 * 60 * 1000;
let lastPremiumCache: { fetchedAt: number; items: Map<string, NavEntry> } | null = null;

function round(v: number, d = 2): number {
  if (!Number.isFinite(v)) return 0;
  const p = 10 ** d;
  return Math.round(v * p) / p;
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

async function fuyaoGetJson<T>(pathWithQuery: string, apiKey: string, timeoutMs = 8000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${FUYAO_BASE}${pathWithQuery}`, {
      headers: {
        'X-api-key': apiKey,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface FuyaoNavSnapshotResp {
  data?: {
    item?: Array<{
      thscode?: string;
      unit_nav?: number | string;
      adj_nav?: number | string;
      nav_date?: number | string;
    }>;
  };
}

interface FuyaoMarketSnapshotResp {
  data?: {
    item?: Array<{
      thscode?: string;
      last_price?: number | string;
    }>;
  };
}

interface FuyaoQuotaResp {
  data?: Array<{
    sub_tab?: Array<{
      fund_list?: Array<{
        thscode?: string;
        quota?: string;
      }>;
    }>;
  }>;
}

function normalizeQuotaText(rawQuota?: string): string | null {
  if (!rawQuota || typeof rawQuota !== 'string') return null;
  const q = rawQuota.trim();
  if (!q) return null;
  if (q.includes('暂停')) return '暂停申购';
  if (q.includes('限') || /\d/.test(q)) return q;
  if (q.includes('开放') || q.includes('不限')) return '正常申购';
  return q;
}

async function fetchFuyaoQdiiNavs(apiKey: string): Promise<Map<string, NavEntry>> {
  const codesCsv = QDII_TARGETS.map((t) => t.code).join(',');
  const tabParam = encodeURIComponent(JSON.stringify(['remen', 'meiguo', 'yatai']));

  const [navJson, snapJson, quotaJson] = await Promise.all([
    fuyaoGetJson<FuyaoNavSnapshotResp>(
      `/api/fund/performance/nav-snapshot?thscodes=${encodeURIComponent(codesCsv)}`,
      apiKey
    ),
    fuyaoGetJson<FuyaoMarketSnapshotResp>(
      `/api/fund/market/snapshot?thscode=${encodeURIComponent(codesCsv)}`,
      apiKey
    ),
    fuyaoGetJson<FuyaoQuotaResp>(`/api/fund/quota/list?tab=${tabParam}`, apiKey),
  ]);

  const priceByCode = new Map<string, number>();
  for (const row of snapJson?.data?.item || []) {
    const code = String(row.thscode || '').toUpperCase();
    const px = Number(row.last_price);
    if (code && Number.isFinite(px) && px > 0) {
      priceByCode.set(code, px);
    }
  }

  const quotaByCode = new Map<string, string>();
  for (const group of quotaJson?.data || []) {
    for (const sub of group.sub_tab || []) {
      for (const item of sub.fund_list || []) {
        const code = String(item.thscode || '').toUpperCase();
        const label = normalizeQuotaText(item.quota);
        if (code && label && !quotaByCode.has(code)) {
          quotaByCode.set(code, label);
        }
      }
    }
  }

  const out = new Map<string, NavEntry>();
  for (const row of navJson?.data?.item || []) {
    const code = String(row.thscode || '').toUpperCase();
    const nav = Number(row.unit_nav);
    if (!code || !Number.isFinite(nav) || nav <= 0) continue;
    const quotaLabel = quotaByCode.get(code);
    out.set(code, {
      nav,
      navDate: formatShanghaiDate(row.nav_date),
      lastPrice: priceByCode.get(code),
      sgzt: quotaLabel || '申购待核查',
      shzt: '正常赎回',
      quotaConfirmed: Boolean(quotaLabel),
      source: 'fuyao_live',
    });
  }
  return out;
}

async function fetchEastMoneyFundNav(fundCode: string): Promise<NavEntry | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const clean = fundCode.replace(/\.(SH|SZ)$/i, '');
    const url = `https://api.fund.eastmoney.com/f10/lsjz?fundCode=${encodeURIComponent(clean)}&pageIndex=1&pageSize=2`;
    const res = await fetch(url, { headers: EM_NAV_HEADERS, signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      Data?: { LSJZList?: Array<{ FSRQ?: string; DWJZ?: string; SGZT?: string; SHZT?: string }> };
    };
    const row = json?.Data?.LSJZList?.[0];
    if (!row || !row.DWJZ) return null;
    const nav = Number(row.DWJZ);
    if (!Number.isFinite(nav) || nav <= 0) return null;
    return {
      nav,
      navDate: String(row.FSRQ || ''),
      sgzt: String(row.SGZT || '申购待核查'),
      shzt: String(row.SHZT || '正常赎回'),
      quotaConfirmed: Boolean(row.SGZT),
      source: 'eastmoney_fallback',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches official QDII ETF NAV, live secondary-market price & subscription quota
 * using Hithink Fuyao API as primary source, falling back to EastMoney f10/lsjz
 * only if Fuyao fails, omits a target code, or lacks subscription-status text.
 */
export async function fetchQdiiPremiums(
  closeByCode: Record<string, number>,
  forceRefresh = false
): Promise<EtfQdiiPremium[]> {
  let navMap: Map<string, NavEntry>;
  if (!forceRefresh && lastPremiumCache && Date.now() - lastPremiumCache.fetchedAt < CACHE_TTL_MS) {
    navMap = lastPremiumCache.items;
  } else {
    navMap = new Map();
    const apiKey = (process.env.FUYAO_API_KEY || '').trim();
    if (apiKey) {
      const fuyaoMap = await fetchFuyaoQdiiNavs(apiKey);
      for (const [code, entry] of fuyaoMap.entries()) {
        navMap.set(code, entry);
      }
    }

    // Fallback to EastMoney for missing NAVs or unconfirmed subscription status (keep Fuyao NAV/price!)
    const needEm = QDII_TARGETS.filter((t) => {
      const ex = navMap.get(t.code.toUpperCase());
      return !ex || !ex.quotaConfirmed;
    });
    if (needEm.length > 0) {
      const fallbackRows = await Promise.all(
        needEm.map(async (t) => ({ code: t.code.toUpperCase(), data: await fetchEastMoneyFundNav(t.code) }))
      );
      for (const f of fallbackRows) {
        if (!f.data) continue;
        const existing = navMap.get(f.code);
        if (!existing) {
          navMap.set(f.code, f.data);
        } else if (!existing.quotaConfirmed && f.data.quotaConfirmed) {
          navMap.set(f.code, {
            ...existing,
            sgzt: f.data.sgzt,
            shzt: f.data.shzt,
            quotaConfirmed: true,
          });
        }
      }
    }

    if (navMap.size > 0) {
      lastPremiumCache = { fetchedAt: Date.now(), items: navMap };
    } else if (lastPremiumCache) {
      navMap = lastPremiumCache.items;
    }
  }

  const out: EtfQdiiPremium[] = [];
  for (const t of QDII_TARGETS) {
    const info = navMap.get(t.code.toUpperCase());
    const close = Number(info?.lastPrice ?? closeByCode[t.code] ?? 0);
    if (!info || close <= 0) continue;
    const premiumPct = round((close / info.nav - 1) * 100, 2);
    const isBlockedHighPremium = premiumPct > 3;
    const riskLevel: EtfQdiiPremium['riskLevel'] =
      premiumPct > 3 ? 'high_risk' : premiumPct > 1.5 ? 'caution' : 'normal';
    const suspended = info.sgzt.includes('暂停');
    out.push({
      code: t.code,
      name: t.shortName,
      close: round(close, 3),
      nav: round(info.nav, 4),
      navDate: info.navDate,
      premiumPct,
      subscribeStatus: info.sgzt,
      redeemStatus: info.shzt,
      riskLevel,
      isBlockedHighPremium,
      alternativeHint:
        isBlockedHighPremium || suspended
          ? `${premiumPct > 3 ? `溢价 ${premiumPct}% 超 3% 红线` : ''}${premiumPct > 3 && suspended ? '且' : ''}${suspended ? info.sgzt : ''}，建议暂停追高，可切换 ${t.fallbackAlt}`
          : null,
      source: info.source,
    });
  }
  return out;
}
