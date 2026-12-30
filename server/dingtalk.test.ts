import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  getDingTalkAppAccessToken,
  sendDingTalkMarkdown,
  sendDingTalkText,
  uploadChartsToDingTalkMedia,
  uploadDingTalkImageMedia,
} from './dingtalk';

const TEST_WEBHOOK = 'https://oapi.dingtalk.com/robot/send?access_token=testtoken1234567890';

test('sendDingTalkMarkdown does NOT retry on errcode -1 to prevent duplicate pushes', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return new Response(JSON.stringify({ errcode: -1, errmsg: 'system error' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const res = await sendDingTalkMarkdown({
      webhookUrl: TEST_WEBHOOK,
      keyword: '收评',
      title: '测试收评',
      markdown: '### 今日收评测试',
    });
    assert.equal(calls, 1, 'must not retry errcode -1');
    assert.equal(res.ok, false);
    assert.equal(res.errcode, -1);
    assert.equal(res.ambiguousDelivery, true);
    assert.match(res.message, /避免重复推送/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('sendDingTalkMarkdown retries on HTTP 429 and succeeds on next attempt', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  let sentBody = '';
  globalThis.fetch = (async (_url, init) => {
    calls += 1;
    sentBody = String(init?.body ?? '');
    if (calls === 1) {
      return new Response(JSON.stringify({ errcode: 429, errmsg: 'rate limited' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ errcode: 0, errmsg: 'ok' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const res = await sendDingTalkMarkdown({
      webhookUrl: TEST_WEBHOOK,
      keyword: '收评',
      title: '行情速递',
      markdown: '### 正文内容',
    });
    assert.equal(calls, 2);
    assert.equal(res.ok, true);
    assert.equal(res.errcode, 0);
    const parsed = JSON.parse(sentBody) as { markdown: { title: string; text: string } };
    assert.ok(parsed.markdown.title.includes('收评'));
    assert.ok(parsed.markdown.text.includes('收评'));
    assert.ok(parsed.markdown.text.includes('仅供参考，不提供任何建议'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('getDingTalkAppAccessToken fetches token and hides secrets on failure', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url) => {
    const u = String(url);
    assert.ok(u.startsWith('https://oapi.dingtalk.com/gettoken?'));
    return new Response(JSON.stringify({ errcode: 0, access_token: 'dt_token_abc' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const token = await getDingTalkAppAccessToken('my_app_key', 'my_app_secret');
    assert.equal(token, 'dt_token_abc');

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ errcode: 40096, errmsg: 'invalid appsecret' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    await assert.rejects(
      () => getDingTalkAppAccessToken('my_app_key', 'super_secret_value'),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(!err.message.includes('super_secret_value'));
        assert.match(err.message, /40096/);
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('uploadDingTalkImageMedia and uploadChartsToDingTalkMedia normalize @media_id cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-media-test-'));
  const img1 = path.join(tmpDir, 'chart1.png');
  const img2 = path.join(tmpDir, 'chart2.png');
  fs.writeFileSync(img1, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  fs.writeFileSync(img2, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

  const originalFetch = globalThis.fetch;
  let uploadCount = 0;
  globalThis.fetch = (async (url, init) => {
    const u = String(url);
    if (u.includes('/gettoken')) {
      return new Response(JSON.stringify({ errcode: 0, access_token: 'tok_xyz' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    assert.ok(u.startsWith('https://oapi.dingtalk.com/media/upload?'));
    assert.ok(u.includes('type=image'));
    assert.ok(init?.body instanceof FormData);
    assert.ok(init.body.get('media') instanceof Blob);
    uploadCount += 1;
    // First lacks '@', second already includes '@'
    const rawId = uploadCount === 1 ? 'lADP111111' : '@lADP222222';
    return new Response(JSON.stringify({ errcode: 0, media_id: rawId }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const single = await uploadDingTalkImageMedia('tok_xyz', img1);
    assert.equal(single, '@lADP111111');

    uploadCount = 0;
    const batch = await uploadChartsToDingTalkMedia({
      appKey: 'k',
      appSecret: 's',
      items: [
        { label: '图1', filePath: img1 },
        { label: '图2', filePath: img2 },
      ],
    });
    assert.deepEqual(batch, [
      { label: '图1', mediaId: '@lADP111111' },
      { label: '图2', mediaId: '@lADP222222' },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('sendDingTalkText sends clean plain-text message without markdown wrappers', async () => {
  const originalFetch = globalThis.fetch;
  const payloads: Array<{ msgtype: string; text?: { content: string } }> = [];
  globalThis.fetch = (async (_url, init) => {
    payloads.push(JSON.parse(String(init?.body ?? '{}')));
    return new Response(JSON.stringify({ errcode: 0, errmsg: 'ok' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const cleanCopy = '【12月30日收评】上证平稳震荡，情绪中性。 仅供参考，不提供任何建议。';
    const res1 = await sendDingTalkText({
      webhookUrl: TEST_WEBHOOK,
      keyword: '收评',
      content: cleanCopy,
    });
    assert.equal(res1.ok, true);
    assert.equal(payloads[0].msgtype, 'text');
    assert.equal(payloads[0].text?.content, cleanCopy);

    const res2 = await sendDingTalkText({
      webhookUrl: TEST_WEBHOOK,
      keyword: '日报',
      content: '市场缩量轮动。',
    });
    assert.equal(res2.ok, true);
    assert.equal(payloads[1].msgtype, 'text');
    assert.equal(payloads[1].text?.content, '【日报】市场缩量轮动。 仅供参考，不提供任何建议。');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
