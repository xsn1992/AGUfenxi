import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { getMarketOverview } from '../server/fuyaoClient';
import { generateGeminiDeepReport } from '../server/geminiAnalyzer';
import { renderAllReportCharts, renderDouyinPosterPng } from '../server/chartRenderer';
import { sendDingTalkMarkdown, sendDingTalkText, uploadChartsToDingTalkMedia } from '../server/dingtalk';
import {
  buildDefaultAnalysisReport,
  buildDouyinSummary200,
  evaluateTradingDayPushGuard,
  sanitizeDouyinCopy,
} from '../src/lib/quantEngine';
import { buildTradePlanDingTalkMarkdown } from '../src/lib/tradePlanEngine';
import { getEtfQuantAnalysis } from '../server/etfDataClient';
import { buildEtfQuantDingTalkMarkdown } from '../src/lib/etfQuantEngine';

function git(args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function probeImageUrl(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'image/png,image/*;q=0.8' },
    });
    if (!res.ok) return false;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('image/')) return false;
    const buf = await res.arrayBuffer();
    return buf.byteLength > 1000;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolve a China/DingTalk-reachable HTTPS base URL for the 3 committed daily PNGs.
 * Avoids raw.githubusercontent.com (often blocked/timing out in mainland China).
 */
async function resolveWarmCdnBase(ghRepo: string, commitSha: string): Promise<string | null> {
  const customBase = process.env.CUSTOM_IMAGE_BASE_URL?.trim().replace(/\/+$/, '');
  if (customBase && /^https:\/\//i.test(customBase)) {
    return customBase;
  }

  const preferredHost = process.env.IMAGE_CDN_HOST?.trim().toLowerCase();
  // Prioritize China-accessible CDN mirrors first: GitHub Actions runs in the US, where
  // cdn.jsdelivr.net always succeeds fast even though DingTalk / mainland China often stalls on it.
  const defaultHosts = [
    'cdn.jsdmirror.com',
    'fastly.jsdelivr.net',
    'testingcf.jsdelivr.net',
    'gcore.jsdelivr.net',
    'cdn.jsdelivr.net',
  ];
  const hosts: string[] = [];
  if (preferredHost && /^[a-z0-9.-]+$/.test(preferredHost)) {
    hosts.push(preferredHost);
  }
  for (const h of defaultHosts) {
    if (!hosts.includes(h)) hosts.push(h);
  }

  const files = [
    'latest-overview.png',
    'latest-sentiment.png',
    'latest-sectors.png',
    'latest-concepts.png',
    'latest-positions.png',
    'latest-deep.png',
    'latest-ratio.png',
    'latest-funds.png',
    'latest-douyin-poster.png',
  ];
  for (const host of hosts) {
    const base = `https://${host}/gh/${ghRepo}@${commitSha}/daily-charts`;
    for (let attempt = 1; attempt <= 4; attempt++) {
      const results = await Promise.all(files.map((f) => probeImageUrl(`${base}/${f}`)));
      if (results.every(Boolean)) {
        console.log(`CDN 全量预热成功 (${files.length}/${files.length}): ${base}`);
        return base;
      }
      await sleep(2500);
    }
    console.warn(`CDN 节点暂未全量就绪，尝试下一节点: ${host}`);
  }

  // Fallback to China-friendly mirror even if runner probe timed out
  console.warn(
    '所有 CDN 节点预热均未全部返回 200 图片，请确认 GitHub 仓库已设为公开(Public)；仍将使用首优先级镜像发送。'
  );
  return `https://${hosts[0]}/gh/${ghRepo}@${commitSha}/daily-charts`;
}

/**
 * Standalone daily post-market runner for GitHub Actions (100% free serverless cron).
 * 1. Fetches live data from Fuyao Financial-API
 * 2. Generates 5 PNG charts: 收盘总览图 + 市场综合情绪拆解与近8日连板天梯 + 行业板块五维量化评分 + 概念题材热度与炸板大面监控 + 顶底量化定位与阶梯仓位分布
 * 3. Generates report (Gemini AI if GEMINI_API_KEY is set, otherwise pure quant rules)
 * 4. Commits PNGs under daily-charts/ and embeds China-friendly jsDelivr commit-pinned HTTPS URLs
 * 5. Sends Markdown with embedded PNG images + 500-word brief to DingTalk robot
 */
async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const force = process.argv.includes('--force');
  const webhookUrl = process.env.DINGTALK_WEBHOOK_URL?.trim();
  const keyword = process.env.DINGTALK_KEYWORD?.trim() || '收评';

  if (!dryRun && !force) {
    const preGuard = evaluateTradingDayPushGuard({ force: false });
    if (!preGuard.shouldPush) {
      console.log(`[SKIP] ${preGuard.reason}`);
      return;
    }
  }

  if (!process.env.FUYAO_API_KEY?.trim() && !dryRun) {
    throw new Error('缺少 FUYAO_API_KEY 环境变量');
  }
  if (!webhookUrl && !dryRun) {
    throw new Error('缺少 DINGTALK_WEBHOOK_URL 环境变量');
  }

  let overview = await getMarketOverview(true);
  if (!dryRun && !force && overview.dataSource !== 'fuyao_live') {
    console.warn(`[RETRY] 首次拉取未获实时行情（${overview.dataSourceNote}），4秒后重试一次...`);
    await sleep(4000);
    overview = await getMarketOverview(true);
  }
  if (!dryRun && !force) {
    const postGuard = evaluateTradingDayPushGuard({
      tradeDate: overview.tradeDate,
      dataSource: overview.dataSource,
      force: false,
    });
    if (!postGuard.shouldPush) {
      console.log(`[SKIP] ${postGuard.reason}｜详情：${overview.dataSourceNote}`);
      return;
    }
  }

  const [{ overviewPath, sentimentPath, sectorsPath, conceptsPath, positionsPath, deepPath, ratioPath, fundsPath }, douyinPoster, etfQuant] =
    await Promise.all([
      renderAllReportCharts(overview, true),
      renderDouyinPosterPng(overview, true),
      getEtfQuantAnalysis(true).catch((err) => {
        console.warn('ETF 量化数据拉取失败，跳过本次私阅 ETF 信号:', err instanceof Error ? err.message : err);
        return null;
      }),
    ]);

  let report;
  if (process.env.GEMINI_API_KEY?.trim()) {
    try {
      report = await generateGeminiDeepReport(overview);
    } catch (err) {
      console.warn('Gemini 不可用，回退至量化规则版:', err instanceof Error ? err.message : err);
      report = buildDefaultAnalysisReport(overview);
    }
  } else {
    report = buildDefaultAnalysisReport(overview);
  }

  if (dryRun) {
    const mediaDirectReady = Boolean(
      process.env.DINGTALK_APP_KEY?.trim() && process.env.DINGTALK_APP_SECRET?.trim()
    );
    console.log('[DRY-RUN] 演练完成，未推送 GitHub 或钉钉');
    console.log(`- 交易日: ${overview.tradeDate} (数据源: ${overview.dataSource})`);
    console.log(`- 报告标题: ${report.headline} (引擎: ${report.generatedBy})`);
    console.log(
      `- 图片推送模式: ${mediaDirectReady ? '钉钉 media_id 直传（免预热）' : 'CDN 镜像回退（未配置 DINGTALK_APP_KEY / DINGTALK_APP_SECRET）'}`
    );
    console.log(`- 总览图: ${overviewPath} (${fs.statSync(overviewPath).size} bytes)`);
    console.log(`- 情绪与连板天梯图: ${sentimentPath} (${fs.statSync(sentimentPath).size} bytes)`);
    console.log(`- 行业板块五维评分图: ${sectorsPath} (${fs.statSync(sectorsPath).size} bytes)`);
    console.log(`- 概念题材与炸板监控图: ${conceptsPath} (${fs.statSync(conceptsPath).size} bytes)`);
    console.log(`- 顶底定位与仓位分布图: ${positionsPath} (${fs.statSync(positionsPath).size} bytes)`);
    console.log(`- 深度决策雷达图: ${deepPath} (${fs.statSync(deepPath).size} bytes)`);
    console.log(`- 创业板/红利低波比值顶底图: ${ratioPath} (${fs.statSync(ratioPath).size} bytes)`);
    console.log(`- 底部清单/主线/期指与四维资金图: ${fundsPath} (${fs.statSync(fundsPath).size} bytes)`);
    console.log(`- 抖音8合1高清竖版长图: ${douyinPoster.filePath} (${fs.statSync(douyinPoster.filePath).size} bytes)`);
    const douyinCopy = sanitizeDouyinCopy(report.douyinSummary200 || buildDouyinSummary200(overview));
    const hasKw = report.dingtalkMarkdown.includes(keyword) || report.headline.includes(keyword);
    const dyHasKw = douyinCopy.includes(keyword);
    console.log(`- 关键词「${keyword}」: 报告${hasKw ? '已包含' : '将自动补全'} / 抖音文案${dyHasKw ? '已包含' : '将自动补全'}`);
    console.log(`- 抖音独立纯文本 (${Array.from(douyinCopy).length}/200字): ${douyinCopy}`);
    if (etfQuant) {
      const bm = etfQuant.profiles[etfQuant.defaultProfile].metrics;
      console.log(`- 私阅 ETF 量化 (${etfQuant.tradeDate}, ${etfQuant.commonDays}日): 均衡模式年化 ${bm.cagrPct}% / 回撤 ${bm.maxDrawdownPct}% / 夏普 ${bm.sharpeRatio}`);
    } else {
      console.log('- 私阅 ETF 量化: 本次未获取到行情');
    }
    return;
  }

  const localCharts = [
    { label: '收盘总览', filePath: overviewPath, remoteFile: 'latest-overview.png' },
    { label: '情绪拆解与近8日连板天梯', filePath: sentimentPath, remoteFile: 'latest-sentiment.png' },
    { label: '行业板块五维评分', filePath: sectorsPath, remoteFile: 'latest-sectors.png' },
    { label: '概念题材热度与炸板监控', filePath: conceptsPath, remoteFile: 'latest-concepts.png' },
    { label: '顶底定位与仓位分布', filePath: positionsPath, remoteFile: 'latest-positions.png' },
    { label: '深度决策雷达（资金斜率·背离补涨·相似胜率）', filePath: deepPath, remoteFile: 'latest-deep.png' },
    { label: '创业板/红利低波历史比值顶底预测', filePath: ratioPath, remoteFile: 'latest-ratio.png' },
    { label: '底部指标清单·周度主线·期指与四维资金', filePath: fundsPath, remoteFile: 'latest-funds.png' },
    { label: '抖音8合1高清竖版长图', filePath: douyinPoster.filePath, remoteFile: 'latest-douyin-poster.png' },
  ];

  const appKey = process.env.DINGTALK_APP_KEY?.trim() || '';
  const appSecret = process.env.DINGTALK_APP_SECRET?.trim() || '';
  let mediaItems: Array<{ label: string; url: string }> = [];
  let usingDirectMedia = false;

  // Priority 1: Direct DingTalk media_id upload (zero GitHub commit, zero CDN warm-up, zero external timeout)
  if (appKey && appSecret) {
    try {
      const uploaded = await uploadChartsToDingTalkMedia({
        appKey,
        appSecret,
        items: localCharts.map((c) => ({ label: c.label, filePath: c.filePath })),
      });
      mediaItems = uploaded.map((u) => ({ label: u.label, url: u.mediaId }));
      usingDirectMedia = true;
      console.log(`钉钉 media_id 直传成功 (${mediaItems.length}/${localCharts.length})，跳过 GitHub 图片提交与 CDN 预热`);
    } catch (err) {
      console.warn(
        `钉钉 media_id 直传失败，回退至 CDN 镜像模式: ${err instanceof Error ? err.message : err}`
      );
    }
  } else {
    console.log('未配置 DINGTALK_APP_KEY / DINGTALK_APP_SECRET，使用国内 CDN 镜像回退模式');
  }

  // Priority 2 fallback: Commit PNGs to daily-charts/ and warm China-friendly CDN mirrors
  let cdnBase: string | null = null;
  const ghRepo = process.env.GITHUB_REPOSITORY?.trim();
  const ghBranch = process.env.GITHUB_REF_NAME?.trim() || 'main';
  if (!usingDirectMedia && ghRepo && process.env.GITHUB_ACTIONS === 'true') {
    const pubDir = path.resolve(process.cwd(), 'daily-charts');
    fs.mkdirSync(pubDir, { recursive: true });
    fs.copyFileSync(overviewPath, path.join(pubDir, 'latest-overview.png'));
    fs.copyFileSync(sentimentPath, path.join(pubDir, 'latest-sentiment.png'));
    fs.copyFileSync(sectorsPath, path.join(pubDir, 'latest-sectors.png'));
    fs.copyFileSync(conceptsPath, path.join(pubDir, 'latest-concepts.png'));
    fs.copyFileSync(positionsPath, path.join(pubDir, 'latest-positions.png'));
    fs.copyFileSync(deepPath, path.join(pubDir, 'latest-deep.png'));
    fs.copyFileSync(ratioPath, path.join(pubDir, 'latest-ratio.png'));
    fs.copyFileSync(fundsPath, path.join(pubDir, 'latest-funds.png'));
    fs.copyFileSync(douyinPoster.filePath, path.join(pubDir, 'latest-douyin-poster.png'));

    try {
      git(['config', 'user.name', 'github-actions[bot]']);
      git(['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com']);
      git([
        'add',
        'daily-charts/latest-overview.png',
        'daily-charts/latest-sentiment.png',
        'daily-charts/latest-sectors.png',
        'daily-charts/latest-concepts.png',
        'daily-charts/latest-positions.png',
        'daily-charts/latest-deep.png',
        'daily-charts/latest-ratio.png',
        'daily-charts/latest-funds.png',
        'daily-charts/latest-douyin-poster.png',
      ]);

      let hasStagedChanges = false;
      try {
        execFileSync('git', ['diff', '--cached', '--quiet'], { stdio: 'ignore' });
      } catch {
        hasStagedChanges = true;
      }

      if (hasStagedChanges) {
        git(['commit', '-m', `chore: update A-share daily charts ${overview.tradeDate}`]);
        git(['pull', '--rebase', '--autostash', 'origin', ghBranch]);
        git(['push', 'origin', `HEAD:${ghBranch}`]);
      }

      const commitSha = git(['rev-parse', 'HEAD']);
      cdnBase = await resolveWarmCdnBase(ghRepo, commitSha);
    } catch (err) {
      console.warn('GitHub 图表上传跳过（将仅发送文字版）:', err instanceof Error ? err.message : err);
    }
  }

  // Send text report first (zero external image fetches) so DingTalk always returns errcode 0 cleanly.
  // When falling back to CDN URLs, include clickable backup links for clients that block inline images.
  const chartItems = usingDirectMedia
    ? mediaItems
    : cdnBase
      ? localCharts.map((c) => ({ label: c.label, url: `${cdnBase}/${c.remoteFile}` }))
      : [];

  const linkAppendix =
    !usingDirectMedia && chartItems.length
      ? [
          '',
          '---',
          '',
          '#### 高清原图直达（若内联图加载慢可点击打开）',
          ...chartItems.map((c, idx) => `> ${idx + 1}. [${c.label}](${c.url})`),
        ].join('\n')
      : '';

  const textRes = await sendDingTalkMarkdown({
    webhookUrl: webhookUrl!,
    keyword,
    title: report.headline,
    markdown: `${report.dingtalkMarkdown}${linkAppendix}`,
  });

  if (!textRes.ok) {
    if (textRes.ambiguousDelivery) {
      console.warn(`::warning::${textRes.message}`);
    } else {
      throw new Error(textRes.message);
    }
  } else {
    console.log(`文字复盘推送成功: ${report.headline} (${overview.tradeDate})`);
  }

  // Send Douyin ≤200-char compliant copy as a standalone plain-text message for easy one-tap copy.
  const douyinCopy = sanitizeDouyinCopy(report.douyinSummary200 || buildDouyinSummary200(overview));
  await sleep(1200);
  const douyinRes = await sendDingTalkText({
    webhookUrl: webhookUrl!,
    keyword,
    content: douyinCopy,
  });
  if (!douyinRes.ok) {
    if (douyinRes.ambiguousDelivery) {
      console.warn(`::warning::抖音独立文案 -> ${douyinRes.message}`);
    } else {
      console.warn(`::warning::抖音独立文案发送异常 -> ${douyinRes.message}`);
    }
  } else {
    console.log(`抖音独立文案推送成功 (${Array.from(douyinCopy).length}/200字)`);
  }

  // Send standalone private post-market execution plan (strictly excluded from Douyin poster & Douyin copy).
  const tradePlan = overview.decisionInsights?.tradePlan;
  if (tradePlan) {
    await sleep(1200);
    const planTitle = `【私阅执行卡·勿发抖音】${overview.tradeDate} ${keyword}次日决策方案`;
    const planMd = buildTradePlanDingTalkMarkdown(
      tradePlan,
      keyword,
      overview.decisionInsights?.tradePlanHistory
    );
    const planRes = await sendDingTalkMarkdown({
      webhookUrl: webhookUrl!,
      keyword,
      title: planTitle,
      markdown: planMd,
    });
    if (!planRes.ok) {
      if (planRes.ambiguousDelivery) {
        console.warn(`::warning::私阅执行卡 -> ${planRes.message}`);
      } else {
        console.warn(`::warning::私阅执行卡发送异常 -> ${planRes.message}`);
      }
    } else {
      console.log(`私阅执行卡推送成功: ${planTitle} (基准仓位 ${tradePlan.allocation.centerPct}%)`);
    }
  }

  // Send standalone private ETF rotation quant signal (strictly excluded from Douyin poster & Douyin copy).
  if (etfQuant) {
    await sleep(1200);
    const etfTitle = `【私阅ETF量化·勿发抖音】${etfQuant.tradeDate} ${keyword}次日ETF轮动信号`;
    const etfMd = buildEtfQuantDingTalkMarkdown(etfQuant, etfQuant.defaultProfile, keyword);
    const etfRes = await sendDingTalkMarkdown({
      webhookUrl: webhookUrl!,
      keyword,
      title: etfTitle,
      markdown: etfMd,
    });
    if (!etfRes.ok) {
      if (etfRes.ambiguousDelivery) {
        console.warn(`::warning::私阅ETF量化 -> ${etfRes.message}`);
      } else {
        console.warn(`::warning::私阅ETF量化发送异常 -> ${etfRes.message}`);
      }
    } else {
      const bm = etfQuant.profiles[etfQuant.defaultProfile].metrics;
      console.log(`私阅ETF量化推送成功: ${etfTitle} (均衡模式年化 ${bm.cagrPct}% / 最大回撤 ${bm.maxDrawdownPct}%)`);
    }
  }

  // Send inline charts in 4 small batches (3 + 2 + 2 + 1 long vertical poster) so DingTalk
  // never times out fetching large images at once.
  if (chartItems.length > 0) {
    const batches = [
      {
        title: `${overview.tradeDate} ${keyword}图解（1/4）`,
        heading: `### ${overview.tradeDate} ${keyword}图解（1/4：总览 · 情绪 · 板块）`,
        items: chartItems.slice(0, 3),
      },
      {
        title: `${overview.tradeDate} ${keyword}图解（2/4）`,
        heading: `### ${overview.tradeDate} ${keyword}图解（2/4：题材 · 顶底仓位）`,
        items: chartItems.slice(3, 5),
      },
      {
        title: `${overview.tradeDate} ${keyword}图解（3/4）`,
        heading: `### ${overview.tradeDate} ${keyword}图解（3/4：深度雷达 · 创业板/红利低波比值 · 底部清单/期指/四维资金）`,
        items: chartItems.slice(5, 8),
      },
      {
        title: `${overview.tradeDate} ${keyword}抖音竖版长图（4/4）`,
        heading: `### ${overview.tradeDate} ${keyword}抖音 8 合 1 高清竖版合图长海报`,
        items: chartItems.slice(8),
      },
    ];

    for (const batch of batches) {
      await sleep(1200);
      const batchMd = [
        batch.heading,
        '',
        ...batch.items.flatMap((c) => [`**${c.label}**`, '', `![${c.label}](${c.url})`, '']),
        '> 仅供参考，不提供任何建议',
      ].join('\n');

      const imgRes = await sendDingTalkMarkdown({
        webhookUrl: webhookUrl!,
        keyword,
        title: batch.title,
        markdown: batchMd,
      });

      if (!imgRes.ok) {
        if (imgRes.ambiguousDelivery) {
          console.warn(`::warning::${batch.title} -> ${imgRes.message}`);
        } else {
          console.warn(`::warning::${batch.title} 发送异常 -> ${imgRes.message}`);
        }
      } else {
        console.log(`图解推送成功: ${batch.title}`);
      }
    }
  }
}

main().catch((err) => {
  console.error('每日复盘执行失败:', err);
  process.exit(1);
});
