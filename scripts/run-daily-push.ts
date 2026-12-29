import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { getMarketOverview } from '../server/fuyaoClient';
import { generateGeminiDeepReport } from '../server/geminiAnalyzer';
import { renderBothReportCharts } from '../server/chartRenderer';
import { sendDingTalkMarkdown } from '../server/dingtalk';
import { buildDefaultAnalysisReport } from '../src/lib/quantEngine';

function git(args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/**
 * Standalone daily post-market runner for GitHub Actions (100% free serverless cron).
 * 1. Fetches live data from Fuyao Financial-API
 * 2. Generates PNG charts (收盘总览图 + 市场综合情绪拆解图)
 * 3. Generates report (Gemini AI if GEMINI_API_KEY is set, otherwise pure quant rules)
 * 4. In GitHub Actions, commits PNGs under daily-charts/ and embeds commit-pinned raw URLs
 * 5. Sends Markdown with embedded PNG images + 500-word brief to DingTalk robot
 *
 * Local verification: npx tsx scripts/run-daily-push.ts --dry-run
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
  const { overviewPath, sentimentPath } = await renderBothReportCharts(overview, true);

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
    console.log(`- 情绪图: ${sentimentPath} (${fs.statSync(sentimentPath).size} bytes)`);
    const hasKw = report.dingtalkMarkdown.includes(keyword) || report.headline.includes(keyword);
    console.log(`- 关键词「${keyword}」: ${hasKw ? '已包含' : '发送时将自动补全前缀'}`);
    return;
  }

  // Copy PNGs to daily-charts/ and commit in GitHub Actions so DingTalk fetches them via HTTPS
  let imagePrefix = '';
  const ghRepo = process.env.GITHUB_REPOSITORY?.trim();
  const ghBranch = process.env.GITHUB_REF_NAME?.trim() || 'main';
  if (ghRepo && process.env.GITHUB_ACTIONS === 'true') {
    const pubDir = path.resolve(process.cwd(), 'daily-charts');
    fs.mkdirSync(pubDir, { recursive: true });
    fs.copyFileSync(overviewPath, path.join(pubDir, 'latest-overview.png'));
    fs.copyFileSync(sentimentPath, path.join(pubDir, 'latest-sentiment.png'));

    try {
      git(['config', 'user.name', 'github-actions[bot]']);
      git(['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com']);
      git(['add', 'daily-charts/latest-overview.png', 'daily-charts/latest-sentiment.png']);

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

      // Pin URL to exact commit SHA so DingTalk never loads a stale CDN-cached image
      const commitSha = git(['rev-parse', 'HEAD']);
      const rawBase = `https://raw.githubusercontent.com/${ghRepo}/${commitSha}/daily-charts`;
      imagePrefix = [
        `![A股收盘总览](${rawBase}/latest-overview.png)`,
        '',
        `![市场综合情绪拆解](${rawBase}/latest-sentiment.png)`,
        '',
        '---',
        '',
      ].join('\n');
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
