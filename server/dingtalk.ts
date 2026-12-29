import { validateDingTalkWebhook } from '../src/lib/quantEngine';

export interface DingTalkSendResult {
  ok: boolean;
  message: string;
}

const RETRY_DELAYS_MS = [1500, 3500];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

export async function sendDingTalkMarkdown(params: {
  webhookUrl: string;
  keyword?: string;
  title: string;
  markdown: string;
}): Promise<DingTalkSendResult> {
  const validation = validateDingTalkWebhook(params.webhookUrl);
  if (!validation.valid) {
    return { ok: false, message: validation.reason || 'Webhook 地址校验失败' };
  }

  const targetUrl = params.webhookUrl.trim();
  const kw = (params.keyword ?? '收评').trim() || '收评';
  const cleanTitle = params.title.replace(/[\r\n]+/g, ' ').trim();
  const finalTitle = (cleanTitle.includes(kw) ? cleanTitle : `[${kw}] ${cleanTitle}`).slice(0, 80);
  const disclaimer = '仅供参考，不提供任何建议';
  const withKeyword = params.markdown.includes(kw) ? params.markdown : `**${kw}**\n\n${params.markdown}`;
  const finalBody = withKeyword.includes(disclaimer)
    ? withKeyword
    : `${withKeyword}\n\n---\n\n> ${disclaimer}`;

  const payload = JSON.stringify({
    msgtype: 'markdown',
    markdown: {
      title: finalTitle,
      text: finalBody,
    },
  });

  let lastMessage = '钉钉推送失败';
  const maxAttempts = RETRY_DELAYS_MS.length + 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let shouldRetry = false;

    try {
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: payload,
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as { errcode?: number; errmsg?: string };

      if (res.ok && data.errcode === 0) {
        return {
          ok: true,
          message: attempt > 1 ? `钉钉机器人推送成功（第 ${attempt} 次重试成功）` : '钉钉机器人推送成功',
        };
      }

      const code = data.errcode ?? res.status;
      lastMessage = `钉钉返回异常 (${code}): ${data.errmsg || '未知错误'}`;
      // Retry on DingTalk transient system error (-1) or upstream 429/5xx
      shouldRetry = data.errcode === -1 || isRetryableStatus(res.status);
    } catch (err) {
      lastMessage = `推送请求失败：${err instanceof Error ? err.message : '网络连接超时'}`;
      shouldRetry = true;
    } finally {
      clearTimeout(timer);
    }

    if (!shouldRetry || attempt === maxAttempts) {
      break;
    }
    const waitMs = RETRY_DELAYS_MS[attempt - 1];
    console.warn(`${lastMessage}，将在 ${waitMs}ms 后进行第 ${attempt + 1} 次重试...`);
    await sleep(waitMs);
  }

  return { ok: false, message: lastMessage };
}
