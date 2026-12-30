import { validateDingTalkWebhook } from '../src/lib/quantEngine';

export interface DingTalkSendResult {
  ok: boolean;
  message: string;
  errcode?: number;
  ambiguousDelivery?: boolean;
}

const RETRY_DELAYS_MS = [1500, 3500];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

function isPreConnectNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = `${err.message} ${(err as { cause?: { code?: string } }).cause?.code ?? ''}`;
  return /ENOTFOUND|ECONNREFUSED|EAI_AGAIN|EHOSTUNREACH/i.test(msg);
}

async function postDingTalkWebhook(params: {
  webhookUrl: string;
  body: string;
}): Promise<DingTalkSendResult> {
  const targetUrl = params.webhookUrl.trim();
  let lastMessage = '钉钉推送失败';
  let lastErrcode: number | undefined;
  let ambiguousDelivery = false;
  const maxAttempts = RETRY_DELAYS_MS.length + 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    let shouldRetry = false;

    try {
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: params.body,
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as { errcode?: number; errmsg?: string };

      if (res.ok && data.errcode === 0) {
        return {
          ok: true,
          errcode: 0,
          message: attempt > 1 ? `钉钉机器人推送成功（第 ${attempt} 次重试成功）` : '钉钉机器人推送成功',
        };
      }

      const code = data.errcode ?? res.status;
      lastErrcode = code;
      if (data.errcode === -1) {
        // DingTalk often returns errcode -1 ("system error") AFTER queueing the message
        // when external markdown image fetching stalls; retrying creates duplicate spam.
        ambiguousDelivery = true;
        lastMessage = `钉钉返回异常 (-1): ${data.errmsg || 'system error'}（消息可能已送达，已跳过自动重试以避免重复推送）`;
        shouldRetry = false;
      } else {
        lastMessage = `钉钉返回异常 (${code}): ${data.errmsg || '未知错误'}`;
        shouldRetry = isRetryableStatus(res.status);
      }
    } catch (err) {
      if (isPreConnectNetworkError(err)) {
        lastMessage = `推送连接失败：${err instanceof Error ? err.message : '网络异常'}`;
        shouldRetry = true;
      } else {
        // Timeout/abort after request dispatch may already have reached DingTalk
        ambiguousDelivery = true;
        lastMessage = `推送响应超时（${err instanceof Error ? err.message : '网络连接超时'}；消息可能已送达，已跳过自动重试）`;
        shouldRetry = false;
      }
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

  return { ok: false, errcode: lastErrcode, ambiguousDelivery, message: lastMessage };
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

  const kw = (params.keyword ?? '收评').trim() || '收评';
  const cleanTitle = params.title.replace(/[\r\n]+/g, ' ').trim();
  const finalTitle = (cleanTitle.includes(kw) ? cleanTitle : `[${kw}] ${cleanTitle}`).slice(0, 80);
  const disclaimer = '仅供参考，不提供任何建议';
  const withKeyword = params.markdown.includes(kw) ? params.markdown : `**${kw}**\n\n${params.markdown}`;
  const finalBody = withKeyword.includes(disclaimer)
    ? withKeyword
    : `${withKeyword}\n\n---\n\n> ${disclaimer}`;

  const body = JSON.stringify({
    msgtype: 'markdown',
    markdown: {
      title: finalTitle,
      text: finalBody,
    },
  });

  return postDingTalkWebhook({ webhookUrl: params.webhookUrl, body });
}

export async function sendDingTalkText(params: {
  webhookUrl: string;
  keyword?: string;
  content: string;
}): Promise<DingTalkSendResult> {
  const validation = validateDingTalkWebhook(params.webhookUrl);
  if (!validation.valid) {
    return { ok: false, message: validation.reason || 'Webhook 地址校验失败' };
  }

  const raw = params.content.trim();
  if (!raw) {
    return { ok: false, message: '推送文本内容为空' };
  }

  const kw = (params.keyword ?? '收评').trim() || '收评';
  const disclaimer = '仅供参考，不提供任何建议';
  const withKeyword = raw.includes(kw) ? raw : `【${kw}】${raw}`;
  const finalText = withKeyword.includes(disclaimer)
    ? withKeyword
    : `${withKeyword} ${disclaimer}。`;

  const body = JSON.stringify({
    msgtype: 'text',
    text: {
      content: finalText,
    },
  });

  return postDingTalkWebhook({ webhookUrl: params.webhookUrl, body });
}

export async function getDingTalkAppAccessToken(
  appKey: string,
  appSecret: string
): Promise<string> {
  const key = appKey.trim();
  const secret = appSecret.trim();
  if (!key || !secret) {
    throw new Error('缺少 DINGTALK_APP_KEY 或 DINGTALK_APP_SECRET');
  }

  const url = `https://oapi.dingtalk.com/gettoken?appkey=${encodeURIComponent(key)}&appsecret=${encodeURIComponent(secret)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { method: 'GET', signal: controller.signal });
    const data = (await res.json().catch(() => ({}))) as {
      errcode?: number;
      errmsg?: string;
      access_token?: string;
    };
    if (!res.ok || data.errcode !== 0 || !data.access_token) {
      throw new Error(`获取钉钉应用凭证失败 (${data.errcode ?? res.status}): ${data.errmsg || '未知错误'}`);
    }
    return data.access_token;
  } finally {
    clearTimeout(timer);
  }
}

export async function uploadDingTalkImageMedia(
  accessToken: string,
  filePath: string,
  fileName?: string
): Promise<string> {
  const token = accessToken.trim();
  if (!token) {
    throw new Error('缺少钉钉 access_token');
  }

  const { readFileSync } = await import('fs');
  const { basename } = await import('path');
  const buffer = readFileSync(filePath);
  const uploadName = fileName || basename(filePath) || 'chart.png';
  const form = new FormData();
  form.append('media', new Blob([buffer], { type: 'image/png' }), uploadName);

  const url = `https://oapi.dingtalk.com/media/upload?access_token=${encodeURIComponent(token)}&type=image`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(url, { method: 'POST', body: form, signal: controller.signal });
    const data = (await res.json().catch(() => ({}))) as {
      errcode?: number;
      errmsg?: string;
      media_id?: string;
    };
    if (!res.ok || data.errcode !== 0 || !data.media_id) {
      throw new Error(`上传钉钉图片失败 (${data.errcode ?? res.status}): ${data.errmsg || '未知错误'}`);
    }
    return data.media_id.startsWith('@') ? data.media_id : `@${data.media_id}`;
  } finally {
    clearTimeout(timer);
  }
}

export async function uploadChartsToDingTalkMedia(params: {
  appKey: string;
  appSecret: string;
  items: Array<{ label: string; filePath: string }>;
}): Promise<Array<{ label: string; mediaId: string }>> {
  const accessToken = await getDingTalkAppAccessToken(params.appKey, params.appSecret);
  const uploaded: Array<{ label: string; mediaId: string }> = [];
  for (let i = 0; i < params.items.length; i++) {
    const item = params.items[i];
    const mediaId = await uploadDingTalkImageMedia(
      accessToken,
      item.filePath,
      `report-chart-${i + 1}.png`
    );
    uploaded.push({ label: item.label, mediaId });
  }
  return uploaded;
}
