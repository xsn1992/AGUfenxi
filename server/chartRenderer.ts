import fs from 'fs';
import path from 'path';
import { Resvg } from '@resvg/resvg-js';
import type { MarketOverviewPayload } from '../src/types/market';
import {
  buildBottomFundsCardSvg,
  buildConceptsCardSvg,
  buildDeepRadarCardSvg,
  buildOverviewCardSvg,
  buildPositionsCardSvg,
  buildSectorsCardSvg,
  buildSentimentCardSvg,
  buildStyleRatioCardSvg,
} from '../src/lib/reportCardSvg';
import {
  buildDouyinCardSvg,
  buildDouyinLongPosterSvg,
  type DouyinChartKind,
} from '../src/lib/douyinCardSvg';

export type ChartKind =
  | 'overview'
  | 'sentiment'
  | 'sectors'
  | 'concepts'
  | 'positions'
  | 'deep'
  | 'ratio'
  | 'funds';

const CHARTS_DIR = path.resolve(process.cwd(), '.data', 'charts');
const FONTS_DIR = path.resolve(process.cwd(), '.data', 'fonts');
const NOTO_SC_PATH = path.join(FONTS_DIR, 'NotoSansSC-Regular.otf');
const NOTO_SC_URL =
  'https://cdn.jsdelivr.net/gh/notofonts/noto-cjk@main/Sans/SubsetOTF/SC/NotoSansSC-Regular.otf';

const FALLBACK_SYSTEM_FONTS = [
  '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Regular.ttf',
  '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf',
  '/usr/share/fonts/opentype/unifont/unifont.otf',
];

let fontDownloadPromise: Promise<string | null> | null = null;

async function ensureCjkFont(): Promise<string | null> {
  if (fs.existsSync(NOTO_SC_PATH) && fs.statSync(NOTO_SC_PATH).size > 1_000_000) {
    return NOTO_SC_PATH;
  }
  if (fontDownloadPromise) return fontDownloadPromise;

  fontDownloadPromise = (async () => {
    try {
      fs.mkdirSync(FONTS_DIR, { recursive: true });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch(NOTO_SC_URL, { signal: controller.signal });
        if (!res.ok) return null;
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 1_000_000) return null;
        fs.writeFileSync(NOTO_SC_PATH, buf);
        return NOTO_SC_PATH;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return null;
    } finally {
      fontDownloadPromise = null;
    }
  })();

  return fontDownloadPromise;
}

export function getChartFilePath(kind: ChartKind, tradeDate: string): string {
  if (
    kind !== 'overview' &&
    kind !== 'sentiment' &&
    kind !== 'sectors' &&
    kind !== 'concepts' &&
    kind !== 'positions' &&
    kind !== 'deep' &&
    kind !== 'ratio' &&
    kind !== 'funds'
  ) {
    throw new Error('无效的图表类型');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tradeDate)) {
    throw new Error('无效的交易日期格式');
  }
  const resolved = path.resolve(CHARTS_DIR, `${kind}-${tradeDate}.png`);
  if (!resolved.startsWith(CHARTS_DIR + path.sep)) {
    throw new Error('非法文件路径');
  }
  return resolved;
}

export async function renderChartPng(
  kind: ChartKind,
  payload: MarketOverviewPayload,
  forceRegenerate = false
): Promise<{ filePath: string; buffer: Buffer }> {
  const filePath = getChartFilePath(kind, payload.tradeDate);
  if (!forceRegenerate && fs.existsSync(filePath)) {
    return { filePath, buffer: fs.readFileSync(filePath) };
  }

  const svg =
    kind === 'overview'
      ? buildOverviewCardSvg(payload)
      : kind === 'sentiment'
        ? buildSentimentCardSvg(payload)
        : kind === 'sectors'
          ? buildSectorsCardSvg(payload)
          : kind === 'concepts'
            ? buildConceptsCardSvg(payload)
            : kind === 'positions'
              ? buildPositionsCardSvg(payload)
              : kind === 'deep'
                ? buildDeepRadarCardSvg(payload)
                : kind === 'ratio'
                  ? buildStyleRatioCardSvg(payload)
                  : buildBottomFundsCardSvg(payload);
  const cjkFont = await ensureCjkFont();
  const fontFiles = [
    ...(cjkFont ? [cjkFont] : []),
    ...FALLBACK_SYSTEM_FONTS.filter((f) => fs.existsSync(f)),
  ];

  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 2400 },
    font: {
      fontFiles,
      loadSystemFonts: !cjkFont,
      defaultFontFamily: cjkFont ? 'Noto Sans SC' : 'sans-serif',
    },
  });

  const pngBuffer = Buffer.from(resvg.render().asPng());
  fs.mkdirSync(CHARTS_DIR, { recursive: true });
  fs.writeFileSync(filePath, pngBuffer);
  return { filePath, buffer: pngBuffer };
}

export async function renderAllReportCharts(
  payload: MarketOverviewPayload,
  forceRegenerate = true
): Promise<{
  overviewPath: string;
  sentimentPath: string;
  sectorsPath: string;
  conceptsPath: string;
  positionsPath: string;
  deepPath: string;
  ratioPath: string;
  fundsPath: string;
}> {
  const [ov, se, sc, cp, ps, dp, rt, fn] = await Promise.all([
    renderChartPng('overview', payload, forceRegenerate),
    renderChartPng('sentiment', payload, forceRegenerate),
    renderChartPng('sectors', payload, forceRegenerate),
    renderChartPng('concepts', payload, forceRegenerate),
    renderChartPng('positions', payload, forceRegenerate),
    renderChartPng('deep', payload, forceRegenerate),
    renderChartPng('ratio', payload, forceRegenerate),
    renderChartPng('funds', payload, forceRegenerate),
  ]);
  return {
    overviewPath: ov.filePath,
    sentimentPath: se.filePath,
    sectorsPath: sc.filePath,
    conceptsPath: cp.filePath,
    positionsPath: ps.filePath,
    deepPath: dp.filePath,
    ratioPath: rt.filePath,
    fundsPath: fn.filePath,
  };
}

export async function renderBothReportCharts(
  payload: MarketOverviewPayload,
  forceRegenerate = true
): Promise<{
  overviewPath: string;
  sentimentPath: string;
  sectorsPath: string;
  conceptsPath: string;
  positionsPath: string;
  deepPath: string;
  ratioPath: string;
  fundsPath: string;
}> {
  return renderAllReportCharts(payload, forceRegenerate);
}

export function getDouyinChartFilePath(kind: DouyinChartKind, tradeDate: string): string {
  if (
    kind !== 'overview' &&
    kind !== 'sentiment' &&
    kind !== 'sectors' &&
    kind !== 'concepts' &&
    kind !== 'positions' &&
    kind !== 'deep' &&
    kind !== 'ratio' &&
    kind !== 'funds'
  ) {
    throw new Error('无效的图表类型');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tradeDate)) {
    throw new Error('无效的交易日期格式');
  }
  const resolved = path.resolve(CHARTS_DIR, `douyin-${kind}-${tradeDate}.png`);
  if (!resolved.startsWith(CHARTS_DIR + path.sep)) {
    throw new Error('非法文件路径');
  }
  return resolved;
}

export async function renderDouyinChartPng(
  kind: DouyinChartKind,
  payload: MarketOverviewPayload,
  forceRegenerate = false
): Promise<{ filePath: string; buffer: Buffer }> {
  const filePath = getDouyinChartFilePath(kind, payload.tradeDate);
  if (!forceRegenerate && fs.existsSync(filePath)) {
    return { filePath, buffer: fs.readFileSync(filePath) };
  }

  const svg = buildDouyinCardSvg(kind, payload);
  const cjkFont = await ensureCjkFont();
  const fontFiles = [
    ...(cjkFont ? [cjkFont] : []),
    ...FALLBACK_SYSTEM_FONTS.filter((f) => fs.existsSync(f)),
  ];

  // 1080x1440 (3:4) rendered at 2x width = 2160x2880 crisp Retina PNG for Douyin
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 2160 },
    font: {
      fontFiles,
      loadSystemFonts: !cjkFont,
      defaultFontFamily: cjkFont ? 'Noto Sans SC' : 'sans-serif',
    },
  });

  const pngBuffer = Buffer.from(resvg.render().asPng());
  fs.mkdirSync(CHARTS_DIR, { recursive: true });
  fs.writeFileSync(filePath, pngBuffer);
  return { filePath, buffer: pngBuffer };
}

export async function renderAllDouyinCharts(
  payload: MarketOverviewPayload,
  forceRegenerate = true
): Promise<Array<{ kind: DouyinChartKind; filePath: string }>> {
  const kinds: DouyinChartKind[] = ['overview', 'sentiment', 'sectors', 'concepts', 'positions', 'deep', 'ratio', 'funds'];
  const results = await Promise.all(
    kinds.map((k) => renderDouyinChartPng(k, payload, forceRegenerate))
  );
  return kinds.map((kind, i) => ({ kind, filePath: results[i].filePath }));
}

export function getDouyinPosterFilePath(tradeDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tradeDate)) {
    throw new Error('无效的交易日期格式');
  }
  const resolved = path.resolve(CHARTS_DIR, `douyin-poster-${tradeDate}.png`);
  if (!resolved.startsWith(CHARTS_DIR + path.sep)) {
    throw new Error('非法文件路径');
  }
  return resolved;
}

export async function renderDouyinPosterPng(
  payload: MarketOverviewPayload,
  forceRegenerate = false
): Promise<{ filePath: string; buffer: Buffer }> {
  const filePath = getDouyinPosterFilePath(payload.tradeDate);
  if (!forceRegenerate && fs.existsSync(filePath)) {
    return { filePath, buffer: fs.readFileSync(filePath) };
  }

  const svg = buildDouyinLongPosterSvg(payload);
  const cjkFont = await ensureCjkFont();
  const fontFiles = [
    ...(cjkFont ? [cjkFont] : []),
    ...FALLBACK_SYSTEM_FONTS.filter((f) => fs.existsSync(f)),
  ];

  // 1440px wide seamless 5-in-1 vertical poster (crisp on phone zoom & compact for DingTalk upload)
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1440 },
    font: {
      fontFiles,
      loadSystemFonts: !cjkFont,
      defaultFontFamily: cjkFont ? 'Noto Sans SC' : 'sans-serif',
    },
  });

  const pngBuffer = Buffer.from(resvg.render().asPng());
  fs.mkdirSync(CHARTS_DIR, { recursive: true });
  fs.writeFileSync(filePath, pngBuffer);
  return { filePath, buffer: pngBuffer };
}
