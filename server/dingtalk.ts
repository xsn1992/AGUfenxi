import { validateDingTalkWebhook } from '../src/lib/quantEngine';

export interface DingTalkSendResult {
  ok: boolean;
  message: string;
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
  const finalTitle = params.title.includes(kw) ? params.title : `[${kw}] ${params.title}`;
  const finalBody = params.markdown.includes(kw) ? params.markdown : `**${kw}**\n\n${params.markdown}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        msgtype: 'markdown',
        markdown: {
          title: finalTitle,
          text: finalBody,
        },
      }),
      signal: controller.signal,
    });
    const data = (await res.json()) as { errcode?: number; errmsg?: string };
    if (res.ok && data.errcode === 0) {
      return { ok: true, message: '钉钉机器人推送成功' };
    }
    return {
      ok: false,
      message: `钉钉返回异常 (${data.errcode ?? res.status}): ${data.errmsg || '未知错误'}`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `推送请求失败：${err instanceof Error ? err.message : '网络连接超时'}`,
    };
  } finally {
    clearTimeout(timer);
  }
}
