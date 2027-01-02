import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { getMarketOverview } from './server/fuyaoClient';
import { getEtfQuantAnalysis } from './server/etfDataClient';
import { getFullMarketQuantAnalysis } from './server/fullMarketDataClient';
import { fetchQdiiPremiums } from './server/qdiiPremiumClient';
import { loadTradePlanHistoryEntries } from './server/tradePlanHistoryStore';
import { summarizeTradePlanHistory } from './src/lib/tradePlanReviewEngine';
import {
  appendLedgerFill,
  deleteLedgerPosition,
  loadPortfolioLedger,
  updateLedgerSettings,
  upsertLedgerPosition,
} from './server/portfolioLedgerStore';
import { evaluatePortfolioLedger } from './src/lib/portfolioEngine';
import { computeRiskGovernance } from './src/lib/riskGovernanceEngine';
import { buildPeriodicReview } from './src/lib/periodicReviewEngine';
import { buildMorningAuctionDingTalkMarkdown } from './src/lib/auctionAlertBuilder';
import type { ApiHealthCheckItem, ApiHealthSummary, EtfProfileKey } from './src/types/market';
import { generateGeminiDeepReport } from './server/geminiAnalyzer';
import { sendDingTalkMarkdown, sendDingTalkText, uploadChartsToDingTalkMedia } from './server/dingtalk';
import {
  renderAllReportCharts,
  renderChartPng,
  renderDouyinChartPng,
  renderDouyinPosterPng,
  type ChartKind,
} from './server/chartRenderer';
import {
  appendPushLog,
  getEffectiveDingTalkCredentials,
  getPublicSettings,
  loadPushLogs,
  loadReports,
  loadStoredConfig,
  saveReport,
  updateStoredConfig,
} from './server/storage';
import {
  buildDefaultAnalysisReport,
  buildDouyinSummary200,
  evaluateTradingDayPushGuard,
  getBeijingParts,
  sanitizeDouyinCopy,
  validateDingTalkWebhook,
} from './src/lib/quantEngine';
import {
  buildBottomFundsCardSvg,
  buildConceptsCardSvg,
  buildDeepRadarCardSvg,
  buildOverviewCardSvg,
  buildPositionsCardSvg,
  buildSectorsCardSvg,
  buildSentimentCardSvg,
  buildStyleRatioCardSvg,
} from './src/lib/reportCardSvg';
import {
  buildDouyinCardSvg,
  buildDouyinLongPosterSvg,
  type DouyinChartKind,
} from './src/lib/douyinCardSvg';

const PORT = 3000;

function resolvePublicBaseUrl(req?: express.Request): string {
  const cfg = loadStoredConfig();
  if (cfg.publicImageBaseUrl) return cfg.publicImageBaseUrl.replace(/\/+$/, '');
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) return envUrl.replace(/\/+$/, '');
  if (req) {
    const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const xfHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
    const host = xfHost || req.get('host') || '';
    if (host) {
      const proto = xfProto || (host.includes('localhost') || host.startsWith('127.') ? 'http' : 'https');
      return `${proto}://${host}`;
    }
  }
  return '';
}

function isPublicHttpsUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h.endsWith('.local')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function attachChartImagesToMarkdown(
  markdown: string,
  tradeDate: string,
  baseUrl: string,
  includeImages: boolean
): { finalMarkdown: string; attached: boolean; reason?: string } {
  if (!includeImages) return { finalMarkdown: markdown, attached: false };
  if (!baseUrl || !isPublicHttpsUrl(baseUrl)) {
    return {
      finalMarkdown: markdown,
      attached: false,
      reason: '当前站点不是公网 HTTPS 地址，钉钉无法抓取图片（已自动仅发送文字版；部署到公网后填写公网域名即可附图）',
    };
  }
  const ts = Date.now();
  const overviewImg = `${baseUrl}/api/charts/overview/${tradeDate}.png?v=${ts}`;
  const sentimentImg = `${baseUrl}/api/charts/sentiment/${tradeDate}.png?v=${ts}`;
  const sectorsImg = `${baseUrl}/api/charts/sectors/${tradeDate}.png?v=${ts}`;
  const conceptsImg = `${baseUrl}/api/charts/concepts/${tradeDate}.png?v=${ts}`;
  const positionsImg = `${baseUrl}/api/charts/positions/${tradeDate}.png?v=${ts}`;
  const deepImg = `${baseUrl}/api/charts/deep/${tradeDate}.png?v=${ts}`;
  const ratioImg = `${baseUrl}/api/charts/ratio/${tradeDate}.png?v=${ts}`;
  const fundsImg = `${baseUrl}/api/charts/funds/${tradeDate}.png?v=${ts}`;
  const douyinPosterImg = `${baseUrl}/api/charts/douyin/poster/${tradeDate}.png?v=${ts}`;
  const imagesBlock = [
    `![A股收盘总览](${overviewImg})`,
    '',
    `![市场综合情绪拆解与近8个交易日连板天梯](${sentimentImg})`,
    '',
    `![行业板块五维量化评分](${sectorsImg})`,
    '',
    `![概念题材热度与炸板大面监控](${conceptsImg})`,
    '',
    `![顶底量化定位与阶梯仓位分布](${positionsImg})`,
    '',
    `![深度决策雷达（资金斜率 · 背离补涨 · 相似胜率）](${deepImg})`,
    '',
    `![创业板与红利低波历史比值顶底预测](${ratioImg})`,
    '',
    `![底部指标清单 · 周度主线 · 机构期指与四维资金](${fundsImg})`,
    '',
    `![抖音8合1高清竖版合图长海报](${douyinPosterImg})`,
    '',
    '---',
    '',
  ].join('\n');
  return {
    finalMarkdown: `${imagesBlock}${markdown}`,
    attached: true,
  };
}

function verifyBearerCronSecret(req: express.Request): boolean {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) return false;
  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function runDailyPipeline(params: {
  trigger: 'manual' | 'scheduled_1800';
  baseUrl: string;
  force?: boolean;
}) {
  if (params.trigger === 'scheduled_1800' && !params.force) {
    const preGuard = evaluateTradingDayPushGuard({ force: false });
    if (!preGuard.shouldPush) {
      return { report: null, pushed: false, skipped: true, message: preGuard.reason || '非交易日已跳过' };
    }
  }

  const overview = await getMarketOverview(true);
  if (params.trigger === 'scheduled_1800' && !params.force) {
    const postGuard = evaluateTradingDayPushGuard({
      tradeDate: overview.tradeDate,
      dataSource: overview.dataSource,
      force: false,
    });
    if (!postGuard.shouldPush) {
      return { report: null, pushed: false, skipped: true, message: postGuard.reason || '非交易日已跳过' };
    }
  }

  const [charts, douyinPoster] = await Promise.all([
    renderAllReportCharts(overview, true),
    renderDouyinPosterPng(overview, true),
  ]);

  let report;
  if (process.env.GEMINI_API_KEY?.trim()) {
    try {
      report = await generateGeminiDeepReport(overview);
    } catch {
      report = buildDefaultAnalysisReport(overview);
    }
  } else {
    report = buildDefaultAnalysisReport(overview);
  }
  saveReport(report);

  const cfg = loadStoredConfig();
  const creds = getEffectiveDingTalkCredentials();
  if (!creds.webhookUrl) {
    return { report, pushed: false, skipped: false, message: '未配置钉钉 Webhook，已完成报告与图表生成。' };
  }

  const appKey = process.env.DINGTALK_APP_KEY?.trim() || '';
  const appSecret = process.env.DINGTALK_APP_SECRET?.trim() || '';
  const localMediaTargets = [
    { label: '收盘总览', filePath: charts.overviewPath },
    { label: '情绪拆解与近8日连板天梯', filePath: charts.sentimentPath },
    { label: '行业板块五维评分', filePath: charts.sectorsPath },
    { label: '概念题材热度与炸板监控', filePath: charts.conceptsPath },
    { label: '顶底定位与仓位分布', filePath: charts.positionsPath },
    { label: '深度决策雷达（资金斜率·背离补涨·相似胜率）', filePath: charts.deepPath },
    { label: '创业板/红利低波历史比值顶底预测', filePath: charts.ratioPath },
    { label: '底部指标清单·周度主线·期指与四维资金', filePath: charts.fundsPath },
    { label: '抖音8合1高清竖版长海报', filePath: douyinPoster.filePath },
  ];

  let sendRes = { ok: false, message: '' };
  let detailMsg = '';

  if (cfg.includeImagesInPush && appKey && appSecret) {
    try {
      const uploaded = await uploadChartsToDingTalkMedia({
        appKey,
        appSecret,
        items: localMediaTargets,
      });
      sendRes = await sendDingTalkMarkdown({
        webhookUrl: creds.webhookUrl,
        keyword: creds.keyword,
        title: report.headline,
        markdown: report.dingtalkMarkdown,
      });
      const douyinCopy = sanitizeDouyinCopy(report.douyinSummary200 || buildDouyinSummary200(overview));
      await new Promise((r) => setTimeout(r, 1000));
      await sendDingTalkText({
        webhookUrl: creds.webhookUrl,
        keyword: creds.keyword,
        content: douyinCopy,
      });
      const groups = [
        { title: `${overview.tradeDate} ${creds.keyword}图解（1/4）`, items: uploaded.slice(0, 3) },
        { title: `${overview.tradeDate} ${creds.keyword}图解（2/4）`, items: uploaded.slice(3, 5) },
        { title: `${overview.tradeDate} ${creds.keyword}图解（3/4）`, items: uploaded.slice(5, 8) },
        { title: `${overview.tradeDate} ${creds.keyword}抖音竖版长图（4/4）`, items: uploaded.slice(8) },
      ];
      for (const g of groups) {
        if (g.items.length === 0) continue;
        await new Promise((r) => setTimeout(r, 1000));
        await sendDingTalkMarkdown({
          webhookUrl: creds.webhookUrl,
          keyword: creds.keyword,
          title: g.title,
          markdown: [
            `### ${g.title}`,
            '',
            ...g.items.flatMap((it) => [`**${it.label}**`, '', `![${it.label}](${it.mediaId})`, '']),
            '> 仅供参考，不提供任何建议',
          ].join('\n'),
        });
      }
      detailMsg = `${sendRes.message}（含独立抖音纯文本 + media_id 直传 8 张横图 + 抖音 8 合 1 高清竖版长图）`;
    } catch (err) {
      console.warn('media_id 直传失败，回退公网 URL 模式:', err instanceof Error ? err.message : err);
    }
  }

  if (!detailMsg) {
    const imgResult = attachChartImagesToMarkdown(
      report.dingtalkMarkdown,
      overview.tradeDate,
      params.baseUrl,
      cfg.includeImagesInPush
    );
    sendRes = await sendDingTalkMarkdown({
      webhookUrl: creds.webhookUrl,
      keyword: creds.keyword,
      title: report.headline,
      markdown: imgResult.finalMarkdown,
    });
    const douyinCopy = sanitizeDouyinCopy(report.douyinSummary200 || buildDouyinSummary200(overview));
    await new Promise((r) => setTimeout(r, 1000));
    const dyRes = await sendDingTalkText({
      webhookUrl: creds.webhookUrl,
      keyword: creds.keyword,
      content: douyinCopy,
    });
    const dyNote = dyRes.ok ? '已单独推送抖音纯文本' : `抖音纯文本发送提示：${dyRes.message}`;
    detailMsg = imgResult.reason
      ? `${sendRes.message}（${dyNote}；${imgResult.reason}）`
      : imgResult.attached
        ? `${sendRes.message}（${dyNote}；已附八张横图 + 抖音 8 合 1 高清竖版长图）`
        : `${sendRes.message}（${dyNote}）`;
  }

  const logs = appendPushLog({
    id: `push-${params.trigger}-${Date.now()}`,
    timestamp: new Date().toISOString(),
    tradeDate: report.tradeDate,
    status: sendRes.ok ? 'success' : 'error',
    message: detailMsg,
    reportTitle: report.headline,
    trigger: params.trigger,
  });

  return { report, pushed: sendRes.ok, skipped: false, message: detailMsg, pushLogs: logs };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // GET /api/market/overview?refresh=1
  app.get('/api/market/overview', async (req, res) => {
    try {
      const refresh = req.query.refresh === '1';
      const payload = await getMarketOverview(refresh);
      res.json(payload);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '获取行情数据失败',
      });
    }
  });

  // GET /api/etf/quant?refresh=1 — multi-asset low-drawdown ETF rotation signals & real 5.4yr backtests
  app.get('/api/etf/quant', async (req, res) => {
    try {
      const refresh = req.query.refresh === '1';
      const payload = await getEtfQuantAnalysis(refresh);
      if (!payload) {
        res.status(503).json({ error: 'ETF 日线数据源暂不可用，请稍后重试。' });
        return;
      }
      res.json(payload);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'ETF 量化模型计算失败',
      });
    }
  });

  // GET /api/stock/quant?refresh=1 — causal full-market multi-factor A-share quant signals & real friction backtests
  app.get('/api/stock/quant', async (req, res) => {
    try {
      const refresh = req.query.refresh === '1';
      const payload = await getFullMarketQuantAnalysis(refresh);
      if (!payload) {
        res.status(503).json({ error: '股票量化数据源暂不可用，请稍后重试。' });
        return;
      }
      res.json(payload);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '股票量化模型计算失败',
      });
    }
  });

  // GET /api/trade-plan/history — real persisted post-market execution plan ledger
  app.get('/api/trade-plan/history', (_req, res) => {
    try {
      const entries = loadTradePlanHistoryEntries();
      res.json(summarizeTradePlanHistory(entries));
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '读取交易方案历史复盘失败',
      });
    }
  });

  // GET /api/health — real upstream dependency probe (JSON, never SPA HTML)
  app.get('/api/health', async (_req, res) => {
    const probe = async (key: string, name: string, fn: () => Promise<string>): Promise<ApiHealthCheckItem> => {
      const t0 = Date.now();
      try {
        const detail = await fn();
        return { key, name, ok: true, latencyMs: Date.now() - t0, detail };
      } catch (err) {
        return {
          key,
          name,
          ok: false,
          latencyMs: Date.now() - t0,
          detail: err instanceof Error ? err.message : '异常',
        };
      }
    };

    const emHeaders = { 'User-Agent': 'Mozilla/5.0 (compatible; AGUfenxi/1.0)', Referer: 'https://quote.eastmoney.com/' };
    const checks = await Promise.all([
      probe('fuyao', '同花顺扶摇行情', async () => {
        const o = await getMarketOverview(false);
        return `${o.dataSource} · ${o.tradeDate} · 涨停${o.limitStats.limitUpCount}`;
      }),
      probe('eastmoney_fflow', '四维资金流(扶摇端外未开放，东财补充)', async () => {
        const r = await fetch(
          'https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=2&po=1&np=1&fltt=2&invt=2&fs=i:1.000001,i:0.399001&fields=f12,f62',
          { headers: emHeaders, signal: AbortSignal.timeout(5000) }
        );
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = (await r.json()) as { data?: { diff?: any[] } };
        if (!j?.data?.diff?.length) throw new Error('empty diff');
        return `返回 ${j.data.diff.length} 指数资金流`;
      }),
      probe('fuyao_fund_nav', '同花顺扶摇QDII净值', async () => {
        const items = await fetchQdiiPremiums({ '513100.SH': 0, '513500.SH': 0, '513520.SH': 0 }, false);
        const nas = items.find((q) => q.code === '513100.SH');
        if (!nas) throw new Error('QDII 净值暂不可用');
        const src = nas.source === 'fuyao_live' ? '扶摇直连' : '东财兜底';
        return `${src} · 513100 净值 ${nas.nav} (${nas.navDate}) · 溢价 ${nas.premiumPct >= 0 ? '+' : ''}${nas.premiumPct}%`;
      }),
      probe('fuyao_fund_hist', 'ETF量化引擎(扶摇近5年+底座)', async () => {
        const e = await getEtfQuantAnalysis(false);
        if (!e) throw new Error('ETF数据暂不可用');
        return `${e.dataSource} · ${e.universeCount}只 · ${e.tradeDate}`;
      }),
      probe('stock_quant', '股票量化引擎(全市场多因子+国债防线)', async () => {
        const s = await getFullMarketQuantAnalysis(false);
        if (!s) throw new Error('股票数据暂不可用');
        return `${s.dataSource} · ${s.liveUniverseCount || s.stockUniverseCount}实时/${s.stockUniverseCount}回测 · ${s.tradeDate}`;
      }),
      probe('dingtalk', '钉钉机器人配置', async () => {
        const c = getEffectiveDingTalkCredentials();
        if (!c.webhookUrl) throw new Error('未配置 Webhook');
        return `已配置（关键词：${c.keyword || '默认'}）`;
      }),
    ]);

    const okCount = checks.filter((c) => c.ok).length;
    const summary: ApiHealthSummary = {
      checkedAt: new Date().toISOString(),
      allOk: okCount === checks.length,
      okCount,
      totalCount: checks.length,
      checks,
    };
    res.json(summary);
  });

  // GET /api/push/logs
  app.get('/api/push/logs', (_req, res) => {
    res.json({ pushLogs: loadPushLogs() });
  });

  // Helper to assemble live portfolio + governance + periodic review bundle
  const buildPortfolioBundle = async (profileParam?: string) => {
    const ledger = loadPortfolioLedger();
    const [market, etf] = await Promise.all([
      getMarketOverview(false).catch(() => null),
      getEtfQuantAnalysis(false).catch(() => null),
    ]);
    const pKey: EtfProfileKey =
      profileParam === 'allweather' || profileParam === 'balanced' || profileParam === 'growth'
        ? profileParam
        : etf?.defaultProfile || 'balanced';
    const strategy = etf ? etf.profiles[pKey] : null;
    const preVal = evaluatePortfolioLedger({ ledger, strategy, trailingStopPct: 9 });
    const governance = computeRiskGovernance({
      market,
      etfStrategy: strategy,
      monthlyDrawdownPct: preVal.monthlyDrawdownPct,
    });
    const valuation = evaluatePortfolioLedger({
      ledger,
      strategy,
      trailingStopPct: 9,
      exposureCapPct: governance.unifiedMaxExposurePct,
    });
    const review = buildPeriodicReview({
      entries: loadTradePlanHistoryEntries(),
      etfStrategy: strategy,
    });
    const auctionMarkdown = buildMorningAuctionDingTalkMarkdown({
      tradeDate: market?.tradeDate || etf?.tradeDate || getBeijingParts().dateStr,
      keyword: getEffectiveDingTalkCredentials().keyword || '收评',
      etf,
      portfolio: valuation,
      governance,
    });
    return { ledger, profileKey: pKey, valuation, governance, review, auctionMarkdown };
  };

  // GET /api/portfolio/ledger
  app.get('/api/portfolio/ledger', async (req, res) => {
    try {
      const profile = typeof req.query.profile === 'string' ? req.query.profile : undefined;
      res.json(await buildPortfolioBundle(profile));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : '读取实盘账本失败' });
    }
  });

  // PUT /api/portfolio/ledger — update capital / monthStartEquity
  app.put('/api/portfolio/ledger', async (req, res) => {
    try {
      const body = req.body || {};
      const totalCapital = body.totalCapital !== undefined ? Number(body.totalCapital) : undefined;
      const monthStartEquity = body.monthStartEquity !== undefined ? Number(body.monthStartEquity) : undefined;
      updateLedgerSettings({ totalCapital, monthStartEquity });
      res.json(await buildPortfolioBundle(typeof body.profile === 'string' ? body.profile : undefined));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '更新账本资金失败' });
    }
  });

  // POST /api/portfolio/ledger/positions — upsert real position
  app.post('/api/portfolio/ledger/positions', async (req, res) => {
    try {
      const b = req.body || {};
      const code = String(b.code || '').trim().toUpperCase();
      if (!code || code.length < 6) {
        res.status(400).json({ error: '请输入有效证券代码（如 518880.SH）' });
        return;
      }
      const shares = Number(b.shares);
      const costPrice = Number(b.costPrice);
      if (!Number.isFinite(shares) || shares < 0 || !Number.isFinite(costPrice) || costPrice <= 0) {
        res.status(400).json({ error: '持仓股数与成本价必须为有效数字' });
        return;
      }
      upsertLedgerPosition({
        code,
        name: String(b.name || code),
        assetType: b.assetType === 'stock' ? 'stock' : 'etf',
        shares,
        costPrice,
        lastPrice: Number(b.lastPrice) > 0 ? Number(b.lastPrice) : costPrice,
        peakPrice: Number(b.peakPrice) > 0 ? Number(b.peakPrice) : costPrice,
        entryDate: String(b.entryDate || getBeijingParts().dateStr),
        note: typeof b.note === 'string' ? b.note.slice(0, 80) : undefined,
      });
      res.json(await buildPortfolioBundle(typeof b.profile === 'string' ? b.profile : undefined));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '保存持仓失败' });
    }
  });

  // DELETE /api/portfolio/ledger/positions/:code
  app.delete('/api/portfolio/ledger/positions/:code', async (req, res) => {
    try {
      deleteLedgerPosition(req.params.code);
      res.json(await buildPortfolioBundle(typeof req.query.profile === 'string' ? req.query.profile : undefined));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '删除持仓失败' });
    }
  });

  // POST /api/portfolio/ledger/fills — record actual fill price vs planned open price
  app.post('/api/portfolio/ledger/fills', async (req, res) => {
    try {
      const b = req.body || {};
      const code = String(b.code || '').trim().toUpperCase();
      const shares = Number(b.shares);
      const plannedPrice = Number(b.plannedPrice);
      const actualPrice = Number(b.actualPrice);
      if (!code || !Number.isFinite(shares) || shares <= 0 || plannedPrice <= 0 || actualPrice <= 0) {
        res.status(400).json({ error: '成交记录字段不完整' });
        return;
      }
      appendLedgerFill({
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? String(b.date) : getBeijingParts().dateStr,
        code,
        name: String(b.name || code),
        side: b.side === 'sell' ? 'sell' : 'buy',
        shares: Math.round(shares),
        plannedPrice,
        actualPrice,
        feeYuan: Number.isFinite(Number(b.feeYuan)) ? Math.max(0, Number(b.feeYuan)) : 0,
        note: typeof b.note === 'string' ? b.note.slice(0, 80) : undefined,
      });
      res.json(await buildPortfolioBundle(typeof b.profile === 'string' ? b.profile : undefined));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '记录成交失败' });
    }
  });

  // POST /api/dingtalk/push-auction — send private 09:25 morning auction alert (never Douyin)
  app.post('/api/dingtalk/push-auction', async (req, res) => {
    try {
      const stored = getEffectiveDingTalkCredentials();
      const webhookUrl = stored.webhookUrl;
      if (!webhookUrl) {
        res.status(400).json({ error: '尚未配置钉钉机器人 Webhook 地址，请先在「定时与钉钉」中保存。' });
        return;
      }
      const profile = typeof req.body?.profile === 'string' ? req.body.profile : undefined;
      const bundle = await buildPortfolioBundle(profile);
      const title = `【早盘09:25竞价预案】${getBeijingParts().dateStr} ${stored.keyword || '收评'}`;
      const result = await sendDingTalkMarkdown({
        webhookUrl,
        keyword: stored.keyword || '收评',
        title,
        markdown: bundle.auctionMarkdown,
      });
      const logs = appendPushLog({
        id: `push-auction-${Date.now()}`,
        timestamp: new Date().toISOString(),
        tradeDate: getBeijingParts().dateStr,
        status: result.ok ? 'success' : 'error',
        message: result.message,
        reportTitle: title,
        trigger: 'manual',
      });
      if (!result.ok) {
        res.status(400).json({ error: result.message, pushLogs: logs });
        return;
      }
      res.json({ ok: true, message: result.message, pushLogs: logs, auctionMarkdown: bundle.auctionMarkdown });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : '推送早盘竞价预案失败' });
    }
  });

  // GET /api/charts/douyin/poster/:tradeDate.(png|svg) — 5-in-1 stitched high-res vertical Douyin poster
  app.get('/api/charts/douyin/poster/:file', async (req, res) => {
    try {
      const file = req.params.file;
      const match = file.match(/^(\d{4}-\d{2}-\d{2})\.(png|svg)$/);
      if (!match) {
        res.status(400).json({ error: '无效的海报文件名' });
        return;
      }
      const [, tradeDate, ext] = match;
      const overview = await getMarketOverview(false);

      if (ext === 'svg') {
        const svg = buildDouyinLongPosterSvg(overview);
        res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.send(svg);
        return;
      }

      const { buffer } = await renderDouyinPosterPng(overview, req.query.refresh === '1');
      res.setHeader('Content-Type', 'image/png');
      if (req.query.download === '1') {
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="douyin-poster-8in1-${tradeDate}.png"`
        );
      }
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '生成抖音 8 合 1 长海报失败',
      });
    }
  });

  // GET /api/charts/douyin/:kind/:tradeDate.(png|svg) — 3:4 Douyin-compliant vertical cards
  app.get('/api/charts/douyin/:kind/:file', async (req, res) => {
    try {
      const kind = req.params.kind as DouyinChartKind;
      const file = req.params.file;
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
        res.status(404).json({ error: '无效的抖音图表类型' });
        return;
      }
      const match = file.match(/^(\d{4}-\d{2}-\d{2})\.(png|svg)$/);
      if (!match) {
        res.status(400).json({ error: '无效的图表文件名' });
        return;
      }
      const [, tradeDate, ext] = match;
      const overview = await getMarketOverview(false);

      if (ext === 'svg') {
        const svg = buildDouyinCardSvg(kind, overview);
        res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.send(svg);
        return;
      }

      const { buffer } = await renderDouyinChartPng(kind, overview, req.query.refresh === '1');
      res.setHeader('Content-Type', 'image/png');
      if (req.query.download === '1') {
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="douyin-${kind}-${tradeDate}.png"`
        );
      }
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '生成抖音竖版图表失败',
      });
    }
  });

  // GET /api/charts/:kind/:tradeDate.png
  app.get('/api/charts/:kind/:file', async (req, res) => {
    try {
      const kind = req.params.kind as ChartKind;
      const file = req.params.file;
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
        res.status(404).json({ error: '无效的图表类型' });
        return;
      }
      const match = file.match(/^(\d{4}-\d{2}-\d{2})\.(png|svg)$/);
      if (!match) {
        res.status(400).json({ error: '无效的图表文件名' });
        return;
      }
      const [, tradeDate, ext] = match;
      const overview = await getMarketOverview(false);

      if (ext === 'svg') {
        const svg =
          kind === 'overview'
            ? buildOverviewCardSvg(overview)
            : kind === 'sentiment'
              ? buildSentimentCardSvg(overview)
              : kind === 'sectors'
                ? buildSectorsCardSvg(overview)
                : kind === 'concepts'
                  ? buildConceptsCardSvg(overview)
                  : kind === 'positions'
                    ? buildPositionsCardSvg(overview)
                    : kind === 'deep'
                      ? buildDeepRadarCardSvg(overview)
                      : kind === 'ratio'
                        ? buildStyleRatioCardSvg(overview)
                        : buildBottomFundsCardSvg(overview);
        res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.send(svg);
        return;
      }

      const force = req.query.refresh === '1' || overview.tradeDate === tradeDate;
      const { buffer } = await renderChartPng(kind, overview, force && req.query.refresh === '1');
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '生成图表失败',
      });
    }
  });

  // GET /api/reports
  app.get('/api/reports', async (_req, res) => {
    try {
      let reports = loadReports();
      if (reports.length === 0) {
        const overview = await getMarketOverview(false);
        const initial = buildDefaultAnalysisReport(overview);
        reports = saveReport(initial);
      }
      res.json({ reports });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '读取复盘报告失败',
      });
    }
  });

  // POST /api/analysis/generate { mode: 'gemini_ai' | 'quant_rule' }
  app.post('/api/analysis/generate', async (req, res) => {
    try {
      const mode = req.body?.mode === 'quant_rule' ? 'quant_rule' : 'gemini_ai';
      const refresh = Boolean(req.body?.refresh);
      const overview = await getMarketOverview(refresh);

      let report;
      if (mode === 'gemini_ai') {
        report = await generateGeminiDeepReport(overview);
      } else {
        report = buildDefaultAnalysisReport(overview);
      }

      // Keep all 5 rendered PNG charts fresh for the new report
      await renderAllReportCharts(overview, true).catch(() => undefined);

      const reports = saveReport(report);
      res.json({ report, reports, overview });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : '生成深度复盘报告失败',
      });
    }
  });

  // GET /api/settings
  app.get('/api/settings', (_req, res) => {
    res.json({
      settings: getPublicSettings(),
      pushLogs: loadPushLogs(),
    });
  });

  // PUT /api/settings
  app.put('/api/settings', (req, res) => {
    const body = req.body || {};
    const patch: Record<string, unknown> = {};

    if (typeof body.dingtalkWebhookUrl === 'string' && body.dingtalkWebhookUrl.trim()) {
      const check = validateDingTalkWebhook(body.dingtalkWebhookUrl);
      if (!check.valid) {
        res.status(400).json({ error: check.reason });
        return;
      }
      patch.dingtalkWebhookUrl = body.dingtalkWebhookUrl.trim();
    }
    if (body.clearDingTalkWebhook === true) {
      patch.dingtalkWebhookUrl = '';
    }
    if (typeof body.dingtalkKeyword === 'string') {
      patch.dingtalkKeyword = body.dingtalkKeyword.trim().slice(0, 24);
    }
    if (typeof body.includeImagesInPush === 'boolean') {
      patch.includeImagesInPush = body.includeImagesInPush;
    }
    if (typeof body.publicImageBaseUrl === 'string') {
      const trimmed = body.publicImageBaseUrl.trim();
      if (trimmed && !/^https:\/\/[a-zA-Z0-9.-]+(:\d+)?(\/.*)?$/.test(trimmed)) {
        res.status(400).json({ error: '公网图片域名必须以 https:// 开头' });
        return;
      }
      patch.publicImageBaseUrl = trimmed;
    }
    if (typeof body.autoScheduleEnabled === 'boolean') {
      patch.autoScheduleEnabled = body.autoScheduleEnabled;
    }
    if (typeof body.weekdaysOnly === 'boolean') {
      patch.weekdaysOnly = body.weekdaysOnly;
    }
    if (typeof body.scheduleTimeCST === 'string' && /^\d{2}:\d{2}$/.test(body.scheduleTimeCST)) {
      const [hh, mm] = body.scheduleTimeCST.split(':').map(Number);
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        patch.scheduleTimeCST = body.scheduleTimeCST;
      }
    }

    updateStoredConfig(patch);
    res.json({
      settings: getPublicSettings(),
      pushLogs: loadPushLogs(),
    });
  });

  // POST /api/dingtalk/push
  app.post('/api/dingtalk/push', async (req, res) => {
    try {
      const body = req.body || {};
      const stored = getEffectiveDingTalkCredentials();
      const cfg = loadStoredConfig();
      const webhookUrl =
        typeof body.webhookUrl === 'string' && body.webhookUrl.trim()
          ? body.webhookUrl.trim()
          : stored.webhookUrl;
      const keyword =
        typeof body.keyword === 'string' && body.keyword.trim() ? body.keyword.trim() : stored.keyword;
      const includeImages =
        typeof body.includeImages === 'boolean' ? body.includeImages : cfg.includeImagesInPush;

      if (!webhookUrl) {
        res.status(400).json({ error: '尚未配置钉钉机器人 Webhook 地址，请先填写并保存。' });
        return;
      }

      const overview = await getMarketOverview(false);
      const reports = loadReports();
      const targetReport =
        reports.find((r) => r.id === body.reportId) || reports[0] || buildDefaultAnalysisReport(overview);

      const mode = body.mode === 'douyin' ? 'douyin' : 'report';
      const douyinCopy = sanitizeDouyinCopy(
        typeof body.douyinText === 'string' && body.douyinText.trim()
          ? body.douyinText.trim()
          : targetReport.douyinSummary200 || buildDouyinSummary200(overview)
      );

      if (mode === 'douyin') {
        const dyRes = await sendDingTalkText({
          webhookUrl,
          keyword,
          content: douyinCopy,
        });
        const dyMsg = dyRes.ok
          ? `${dyRes.message}（抖音独立纯文本 ${Array.from(douyinCopy).length}/200 字）`
          : dyRes.message;
        const logs = appendPushLog({
          id: `push-dy-${Date.now()}`,
          timestamp: new Date().toISOString(),
          tradeDate: targetReport.tradeDate,
          status: dyRes.ok ? 'success' : 'error',
          message: dyMsg,
          reportTitle: `${targetReport.tradeDate} 抖音独立文案`,
          trigger: 'manual',
        });
        if (!dyRes.ok) {
          res.status(400).json({ error: dyMsg, pushLogs: logs });
          return;
        }
        res.json({ ok: true, message: dyMsg, attachedImages: false, pushLogs: logs });
        return;
      }

      const title =
        typeof body.title === 'string' && body.title.trim() ? body.title.trim() : targetReport.headline;
      const baseMarkdown =
        typeof body.markdown === 'string' && body.markdown.trim()
          ? body.markdown.trim()
          : targetReport.dingtalkMarkdown;
      const includeDouyin = body.includeDouyin !== false;

      if (includeImages) {
        await renderAllReportCharts(overview, true);
      }
      const baseUrl = resolvePublicBaseUrl(req);
      const imgResult = attachChartImagesToMarkdown(
        baseMarkdown,
        overview.tradeDate,
        baseUrl,
        includeImages
      );

      const result = await sendDingTalkMarkdown({
        webhookUrl,
        keyword,
        title,
        markdown: imgResult.finalMarkdown,
      });

      let dyNote = '';
      if (result.ok && includeDouyin && douyinCopy) {
        await new Promise((r) => setTimeout(r, 800));
        const dyRes = await sendDingTalkText({
          webhookUrl,
          keyword,
          content: douyinCopy,
        });
        dyNote = dyRes.ok ? '已单独推送抖音纯文本' : `抖音独立文案未送达：${dyRes.message}`;
      }

      const extraParts = [dyNote, imgResult.reason || (imgResult.attached ? '已附带八张高清收评图与8合1长海报' : '')].filter(Boolean);
      const finalMsg = extraParts.length > 0 ? `${result.message}（${extraParts.join('；')}）` : result.message;

      const logs = appendPushLog({
        id: `push-${Date.now()}`,
        timestamp: new Date().toISOString(),
        tradeDate: targetReport.tradeDate,
        status: result.ok ? 'success' : 'error',
        message: finalMsg,
        reportTitle: title,
        trigger: 'manual',
      });

      if (!result.ok) {
        res.status(400).json({ error: finalMsg, pushLogs: logs });
        return;
      }
      res.json({ ok: true, message: finalMsg, attachedImages: imgResult.attached, pushLogs: logs });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '推送过程发生异常',
      });
    }
  });

  // POST /api/cron/daily-report (Bearer CRON_SECRET required for external schedulers)
  app.post('/api/cron/daily-report', async (req, res) => {
    if (!process.env.CRON_SECRET?.trim()) {
      res.status(503).json({ error: '服务端未配置 CRON_SECRET 环境变量' });
      return;
    }
    if (!verifyBearerCronSecret(req)) {
      res.status(401).json({ error: '定时触发凭证校验失败' });
      return;
    }
    try {
      const baseUrl = resolvePublicBaseUrl(req);
      const force = req.query.force === '1';
      const out = await runDailyPipeline({ trigger: 'scheduled_1800', baseUrl, force });
      res.json({
        ok: true,
        pushed: out.pushed,
        skipped: Boolean(out.skipped),
        message: out.message,
        tradeDate: out.report?.tradeDate ?? getBeijingParts().dateStr,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '定时复盘执行失败',
      });
    }
  });

  // In-process 18:00 Asia/Shanghai (UTC+8) weekday scheduler loop
  let schedulerBusy = false;
  setInterval(async () => {
    if (schedulerBusy) return;
    const cfg = loadStoredConfig();
    if (!cfg.autoScheduleEnabled) return;

    const bj = getBeijingParts(new Date());
    if (cfg.weekdaysOnly && (bj.dayOfWeek === 0 || bj.dayOfWeek === 6)) return;

    const [targetHour, targetMinute] = (cfg.scheduleTimeCST || '18:00').split(':').map(Number);
    if (bj.hour !== targetHour || bj.minute !== targetMinute) return;
    if (cfg.lastScheduledRunDate === bj.dateStr) return;

    schedulerBusy = true;
    try {
      updateStoredConfig({ lastScheduledRunDate: bj.dateStr });
      await runDailyPipeline({ trigger: 'scheduled_1800', baseUrl: resolvePublicBaseUrl() });
    } finally {
      schedulerBusy = false;
    }
  }, 30 * 1000);

  // Vite dev middleware or production static files
  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`A-Share Quant Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
