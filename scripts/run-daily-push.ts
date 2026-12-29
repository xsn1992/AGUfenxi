import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { getMarketOverview } from '../server/fuyaoClient';
import { generateGeminiDeepReport } from '../server/geminiAnalyzer';
import { renderAllReportCharts } from '../server/chartRenderer';
import { sendDingTalkMarkdown } from '../server/dingtalk';
import { buildDefaultAnalysisReport } from '../src/lib/quantEngine';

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
  const defaultHosts = ['cdn.jsdelivr.net', 'fastly.jsdelivr.net', 'gcore.jsdelivr.net'];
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
  ];
  for (const host of hosts) {
    const base = `https://${host}/gh/${ghRepo}@${commitSha}/daily-charts`;
    for (let attempt = 1; attempt <= 4; attempt++) {
      const ok = await probeImageUrl(`${base}/${files[0]}`);
      if (ok) {
        // Pre-warm the other 2 PNGs so DingTalk hits a hot edge cache on first load
        await Promise.all(files.slice(1).map((f) => probeImageUrl(`${base}/${f}`)));
        console.log(`CDN 预热成功: ${base}`);
        return base;
      }
      await sleep(2500);
    }
    console.warn(`CDN 节点暂未就绪，尝试下一节点: ${host}`);
  }

  // Fallback to fastly/cdn jsDelivr even if runner probe timed out, unless repo might be private
  console.warn(
    '所有 jsDelivr 节点预热均未返回 200 图片，请确认 GitHub 仓库已设为公开(Public)；仍将使用 cdn.jsdelivr.net 地址发送。'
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
  const webhookUrl = process.env.DINGTALK_WEBHOOK_URL?.trim();
  const keyword = process.env.DINGTALK_KEYWORD?.trim() || '收评';

  if (!process.env.FUYAO_API_KEY?.trim() && !dryRun) {
    throw new Error('缺少 FUYAO_API_KEY 环境变量');
  }
  if (!webhookUrl && !dryRun) {
    throw new Error('缺少 DINGTALK_WEBHOOK_URL 环境变量');
  }

  const overview = await getMarketOverview(true);
  const { overviewPath, sentimentPath, sectorsPath, conceptsPath, positionsPath } =
    await renderAllReportCharts(overview, true);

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
    console.log('[DRY-RUN] 演练完成，未推送 GitHub 或钉钉');
    console.log(`- 交易日: ${overview.tradeDate} (数据源: ${overview.dataSource})`);
    console.log(`- 报告标题: ${report.headline} (引擎: ${report.generatedBy})`);
    console.log(`- 总览图: ${overviewPath} (${fs.statSync(overviewPath).size} bytes)`);
    console.log(`- 情绪与连板天梯图: ${sentimentPath} (${fs.statSync(sentimentPath).size} bytes)`);
    console.log(`- 行业板块五维评分图: ${sectorsPath} (${fs.statSync(sectorsPath).size} bytes)`);
    console.log(`- 概念题材与炸板监控图: ${conceptsPath} (${fs.statSync(conceptsPath).size} bytes)`);
    console.log(`- 顶底定位与仓位分布图: ${positionsPath} (${fs.statSync(positionsPath).size} bytes)`);
    const hasKw = report.dingtalkMarkdown.includes(keyword) || report.headline.includes(keyword);
    console.log(`- 关键词「${keyword}」: ${hasKw ? '已包含' : '发送时将自动补全前缀'}`);
    return;
  }

  let imagePrefix = '';
  const ghRepo = process.env.GITHUB_REPOSITORY?.trim();
  const ghBranch = process.env.GITHUB_REF_NAME?.trim() || 'main';
  if (ghRepo && process.env.GITHUB_ACTIONS === 'true') {
    const pubDir = path.resolve(process.cwd(), 'daily-charts');
    fs.mkdirSync(pubDir, { recursive: true });
    fs.copyFileSync(overviewPath, path.join(pubDir, 'latest-overview.png'));
    fs.copyFileSync(sentimentPath, path.join(pubDir, 'latest-sentiment.png'));
    fs.copyFileSync(sectorsPath, path.join(pubDir, 'latest-sectors.png'));
    fs.copyFileSync(conceptsPath, path.join(pubDir, 'latest-concepts.png'));
    fs.copyFileSync(positionsPath, path.join(pubDir, 'latest-positions.png'));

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
      const cdnBase = await resolveWarmCdnBase(ghRepo, commitSha);
      if (cdnBase) {
        imagePrefix = [
          `![A股收盘总览](${cdnBase}/latest-overview.png)`,
          '',
          `![市场综合情绪拆解与近8个交易日连板天梯](${cdnBase}/latest-sentiment.png)`,
          '',
          `![行业板块五维量化评分](${cdnBase}/latest-sectors.png)`,
          '',
          `![概念题材热度与炸板大面监控](${cdnBase}/latest-concepts.png)`,
          '',
          `![顶底量化定位与阶梯仓位分布](${cdnBase}/latest-positions.png)`,
          '',
          '---',
          '',
        ].join('\n');
      }
    } catch (err) {
      console.warn('GitHub 图表上传跳过（将仅发送文字版）:', err instanceof Error ? err.message : err);
    }
  }

  const finalMarkdown = `${imagePrefix}${report.dingtalkMarkdown}`;
  const res = await sendDingTalkMarkdown({
    webhookUrl: webhookUrl!,
    keyword,
    title: report.headline,
    markdown: finalMarkdown,
  });

  if (!res.ok) {
    throw new Error(res.message);
  }
  console.log(`推送成功: ${report.headline} (${overview.tradeDate})`);
}

main().catch((err) => {
  console.error('每日复盘执行失败:', err);
  process.exit(1);
});
