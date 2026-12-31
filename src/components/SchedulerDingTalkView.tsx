import { useEffect, useState } from 'react';
import {
  Clock,
  Send,
  Save,
  CheckCircle2,
  AlertCircle,
  Download,
  RefreshCw,
  Copy,
  Check,
} from 'lucide-react';
import type { AppSettings, DeepAnalysisReport, PushLogEntry } from '../types/market';

interface SchedulerDingTalkViewProps {
  settings: AppSettings;
  pushLogs: PushLogEntry[];
  activeReport: DeepAnalysisReport | null;
  tradeDate: string;
  onSaveSettings: (payload: {
    dingtalkWebhookUrl?: string;
    dingtalkKeyword?: string;
    includeImagesInPush?: boolean;
    publicImageBaseUrl?: string;
    autoScheduleEnabled?: boolean;
    scheduleTimeCST?: string;
    weekdaysOnly?: boolean;
  }) => Promise<void>;
  onTestPush: (payload: {
    title: string;
    markdown: string;
    webhookUrl?: string;
    keyword?: string;
    includeImages?: boolean;
    mode?: 'report' | 'douyin';
    douyinText?: string;
    includeDouyin?: boolean;
  }) => Promise<void>;
}

function formatBeijingClock(now: Date): string {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now);
}

function formatCountdown(targetIso: string, now: Date): string {
  const diffMs = Math.max(0, new Date(targetIso).getTime() - now.getTime());
  const totalSec = Math.floor(diffMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function SchedulerDingTalkView({
  settings,
  pushLogs,
  activeReport,
  tradeDate,
  onSaveSettings,
  onTestPush,
}: SchedulerDingTalkViewProps) {
  const [now, setNow] = useState(() => new Date());
  const [webhookInput, setWebhookInput] = useState('');
  const [keyword, setKeyword] = useState(settings.dingtalkKeyword);
  const [includeImages, setIncludeImages] = useState(settings.includeImagesInPush);
  const [publicBaseUrl, setPublicBaseUrl] = useState(settings.publicImageBaseUrl);
  const [scheduleTime, setScheduleTime] = useState(settings.scheduleTimeCST);
  const [autoEnabled, setAutoEnabled] = useState(settings.autoScheduleEnabled);
  const [weekdaysOnly, setWeekdaysOnly] = useState(settings.weekdaysOnly);
  const [title, setTitle] = useState(activeReport?.headline || 'A股收评');
  const [markdown, setMarkdown] = useState(activeReport?.dingtalkMarkdown || '');
  const [douyinText, setDouyinText] = useState(activeReport?.douyinSummary200 || '');
  const [copiedDouyin, setCopiedDouyin] = useState(false);
  const [pushingDouyin, setPushingDouyin] = useState(false);
  const [chartVersion, setChartVersion] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setKeyword(settings.dingtalkKeyword);
    setIncludeImages(settings.includeImagesInPush);
    setPublicBaseUrl(settings.publicImageBaseUrl);
    setScheduleTime(settings.scheduleTimeCST);
    setAutoEnabled(settings.autoScheduleEnabled);
    setWeekdaysOnly(settings.weekdaysOnly);
  }, [settings]);

  useEffect(() => {
    if (activeReport) {
      setTitle(activeReport.headline);
      setMarkdown(activeReport.dingtalkMarkdown);
      setDouyinText(activeReport.douyinSummary200 || '');
    }
  }, [activeReport?.id]);

  const overviewPngUrl = `/api/charts/overview/${tradeDate}.png?v=${chartVersion}`;
  const sentimentPngUrl = `/api/charts/sentiment/${tradeDate}.png?v=${chartVersion}`;
  const sectorsPngUrl = `/api/charts/sectors/${tradeDate}.png?v=${chartVersion}`;
  const conceptsPngUrl = `/api/charts/concepts/${tradeDate}.png?v=${chartVersion}`;
  const positionsPngUrl = `/api/charts/positions/${tradeDate}.png?v=${chartVersion}`;
  const deepPngUrl = `/api/charts/deep/${tradeDate}.png?v=${chartVersion}`;
  const ratioPngUrl = `/api/charts/ratio/${tradeDate}.png?v=${chartVersion}`;
  const fundsPngUrl = `/api/charts/funds/${tradeDate}.png?v=${chartVersion}`;
  const douyinPosterPngUrl = `/api/charts/douyin/poster/${tradeDate}.png?v=${chartVersion}`;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveSettings({
        dingtalkWebhookUrl: webhookInput.trim() || undefined,
        dingtalkKeyword: keyword.trim(),
        includeImagesInPush: includeImages,
        publicImageBaseUrl: publicBaseUrl.trim(),
        autoScheduleEnabled: autoEnabled,
        scheduleTimeCST: scheduleTime,
        weekdaysOnly,
      });
      setWebhookInput('');
      setFeedback({ type: 'ok', text: '定时任务、图片推送与钉钉配置已保存到服务端。' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : '保存失败' });
    } finally {
      setSaving(false);
    }
  };

  const handlePush = async () => {
    setPushing(true);
    setFeedback(null);
    try {
      await onTestPush({
        title: title.trim() || 'A股收评',
        markdown: markdown.trim(),
        webhookUrl: webhookInput.trim() || undefined,
        keyword: keyword.trim() || undefined,
        includeImages,
        douyinText: douyinText.trim() || undefined,
        includeDouyin: true,
      });
      setFeedback({
        type: 'ok',
        text: includeImages
          ? '收评图文已发送，且抖音 ≤200 字文案已作为独立纯文本消息单独推送。'
          : '收评正文已发送，且抖音 ≤200 字文案已作为独立纯文本消息单独推送。',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : '推送失败' });
    } finally {
      setPushing(false);
    }
  };

  const handlePushDouyinOnly = async () => {
    if (!douyinText.trim()) return;
    setPushingDouyin(true);
    setFeedback(null);
    try {
      await onTestPush({
        title: `${tradeDate} 抖音独立文案`,
        markdown: '',
        webhookUrl: webhookInput.trim() || undefined,
        keyword: keyword.trim() || undefined,
        includeImages: false,
        mode: 'douyin',
        douyinText: douyinText.trim(),
      });
      setFeedback({ type: 'ok', text: '抖音独立纯文本已单独推送至钉钉，可直接长按/一键复制。' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : '抖音文案推送失败' });
    } finally {
      setPushingDouyin(false);
    }
  };

  const handleCopyDouyin = async () => {
    if (!douyinText.trim()) return;
    try {
      await navigator.clipboard.writeText(douyinText.trim());
      setCopiedDouyin(true);
      setTimeout(() => setCopiedDouyin(false), 1800);
    } catch {
      setFeedback({ type: 'err', text: '复制失败，请手动选中文本复制。' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Row: Live 18:00 CST Schedule Overview */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>当前北京时间 (UTC+8)</span>
            </div>
            <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
              {formatBeijingClock(now)}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              自动任务状态：{autoEnabled ? '已启用' : '已暂停'}
            </div>
          </div>

          <div className="md:border-l md:border-slate-100 md:pl-6">
            <div className="text-xs text-slate-500">下次 18:00 自动执行倒计时</div>
            <div className="text-xl font-mono font-semibold tabular-nums text-[#C81E1E] mt-1">
              {autoEnabled ? formatCountdown(settings.nextRunAtIso, now) : '--:--:--'}
            </div>
            <div className="text-xs text-slate-500 mt-1">{settings.nextRunLabel}</div>
          </div>

          <div className="md:border-l md:border-slate-100 md:pl-6">
            <div className="text-xs text-slate-500">数据与接口状态</div>
            <div className="mt-1.5 space-y-1 text-xs text-slate-700">
              <div>
                扶摇行情源：{settings.fuyaoConfigured ? '已直连实时 API' : '使用缓存快照（待配置 FUYAO_API_KEY）'}
              </div>
              <div>
                钉钉机器人：{settings.dingtalkWebhookConfigured ? '已配置 Webhook' : '尚未配置 Webhook'}
              </div>
              <div>
                AI 深度研报：{settings.geminiConfigured ? '已就绪' : '待配置环境变量'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-lg px-4 py-3 text-sm border ${
            feedback.type === 'ok'
              ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Rendered PNG Charts Preview Strip */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">随推送附带的收评图片预览</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              服务端实时渲染八张 2400px 超清 PNG 图表（收盘总览含综合仓位条、情绪拆解与近 8 日连板天梯、行业板块五维评分、概念题材热度与炸板大面监控、顶底定位与阶梯仓位分布、深度决策雷达、创业板/红利低波历史比值顶底预测、底部指标清单/周度主线/机构期指与四维资金），个股名称后两位自动脱敏打码，经多线路加速供钉钉直接展开查看。所有图表均已标注：仅供参考，不提供任何建议。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setChartVersion(Date.now())}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            重新渲染图片
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <figure className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <figcaption className="font-medium text-slate-800">图 1：收盘总览（指数矩阵 + 情绪表盘 + 领涨板块）</figcaption>
              <a
                href={`/api/charts/overview/${tradeDate}.png?refresh=1&v=${chartVersion}`}
                download={`A股收盘总览-${tradeDate}.png`}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                下载 PNG
              </a>
            </div>
            <div className="border border-slate-200 rounded-md overflow-hidden bg-[#F5F6F8]">
              <img
                src={overviewPngUrl}
                alt={`${tradeDate} A股收盘总览图`}
                className="w-full h-auto block"
              />
            </div>
          </figure>

          <figure className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <figcaption className="font-medium text-slate-800">图 2：市场综合情绪拆解与近 8 个交易日连板天梯</figcaption>
              <a
                href={`/api/charts/sentiment/${tradeDate}.png?refresh=1&v=${chartVersion}`}
                download={`A股情绪拆解与连板天梯-${tradeDate}.png`}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                下载 PNG
              </a>
            </div>
            <div className="border border-slate-200 rounded-md overflow-hidden bg-[#F5F6F8]">
              <img
                src={sentimentPngUrl}
                alt={`${tradeDate} 市场综合情绪拆解与近8个交易日连板天梯图`}
                className="w-full h-auto block"
              />
            </div>
          </figure>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
          <figure className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <figcaption className="font-medium text-slate-800">图 3：行业板块五维量化评分（TOP 10 五维构成 + 回避 TOP 4）</figcaption>
              <a
                href={`/api/charts/sectors/${tradeDate}.png?refresh=1&v=${chartVersion}`}
                download={`A股行业板块五维量化评分-${tradeDate}.png`}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                下载 PNG
              </a>
            </div>
            <div className="border border-slate-200 rounded-md overflow-hidden bg-[#F5F6F8]">
              <img
                src={sectorsPngUrl}
                alt={`${tradeDate} 行业板块五维量化评分图`}
                className="w-full h-auto block"
              />
            </div>
          </figure>

          <figure className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <figcaption className="font-medium text-slate-800">图 4：概念题材热度与炸板大面监控（概念 TOP 8 + 炸板预警 + 异动热词）</figcaption>
              <a
                href={`/api/charts/concepts/${tradeDate}.png?refresh=1&v=${chartVersion}`}
                download={`A股概念题材与炸板大面监控-${tradeDate}.png`}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                下载 PNG
              </a>
            </div>
            <div className="border border-slate-200 rounded-md overflow-hidden bg-[#F5F6F8]">
              <img
                src={conceptsPngUrl}
                alt={`${tradeDate} 概念题材热度与炸板大面监控图`}
                className="w-full h-auto block"
              />
            </div>
          </figure>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
          <figure className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <figcaption className="font-medium text-slate-800 truncate">图 5：顶底定位与阶梯仓位分布（通道 + 5档仓位 + 八大指数）</figcaption>
              <a
                href={`/api/charts/positions/${tradeDate}.png?refresh=1&v=${chartVersion}`}
                download={`A股顶底定位与仓位分布-${tradeDate}.png`}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                下载 PNG
              </a>
            </div>
            <div className="border border-slate-200 rounded-md overflow-hidden bg-[#F5F6F8]">
              <img
                src={positionsPngUrl}
                alt={`${tradeDate} 顶底量化定位与阶梯仓位分布图`}
                className="w-full h-auto block"
              />
            </div>
          </figure>

          <figure className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <figcaption className="font-medium text-slate-800 truncate">图 6：深度决策雷达（资金斜率 + 龙头背离/补涨 + 相似胜率）</figcaption>
              <a
                href={`/api/charts/deep/${tradeDate}.png?refresh=1&v=${chartVersion}`}
                download={`A股深度决策雷达-${tradeDate}.png`}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                下载 PNG
              </a>
            </div>
            <div className="border border-slate-200 rounded-md overflow-hidden bg-[#F5F6F8]">
              <img
                src={deepPngUrl}
                alt={`${tradeDate} 深度决策雷达图`}
                className="w-full h-auto block"
              />
            </div>
          </figure>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
          <figure className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <figcaption className="font-medium text-slate-800 truncate">
                图 7：创业板 / 红利低波历史比值顶底预测（±1σ/±2σ 通道 + 胜率）
              </figcaption>
              <a
                href={`/api/charts/ratio/${tradeDate}.png?refresh=1&v=${chartVersion}`}
                download={`A股创业板红利低波比值-${tradeDate}.png`}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                下载 PNG
              </a>
            </div>
            <div className="border border-slate-200 rounded-md overflow-hidden bg-[#F5F6F8]">
              <img
                src={ratioPngUrl}
                alt={`${tradeDate} 创业板除以红利低波历史比值顶底预测图`}
                className="w-full h-auto block"
              />
            </div>
          </figure>

          <figure className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <figcaption className="font-medium text-slate-800 truncate">
                图 8：底部指标清单 · 周度主线 · 机构期指与四维资金
              </figcaption>
              <a
                href={`/api/charts/funds/${tradeDate}.png?refresh=1&v=${chartVersion}`}
                download={`A股底部清单期指与四维资金-${tradeDate}.png`}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                下载 PNG
              </a>
            </div>
            <div className="border border-slate-200 rounded-md overflow-hidden bg-[#F5F6F8]">
              <img
                src={fundsPngUrl}
                alt={`${tradeDate} 底部指标清单、周度主线、机构期指持仓与四维资金流向图`}
                className="w-full h-auto block"
              />
            </div>
          </figure>
        </div>

        <div className="pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-md border border-slate-200 bg-slate-50">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-900">
                附赠图 9（钉钉第 4 条直推）：8 合 1 高清抖音竖版长海报（合规去敏版）
              </div>
              <p className="text-[11px] text-slate-500">
                将 8 大竖版模块无缝拼接为一张超清长图（顶部含综合参考水位，含低位清单、周度主线、期指与四维资金板块聚合统计），仅保留顶部统一版权与底部免责声明，适合手机端一滑到底及抖音图文发布。
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={douyinPosterPngUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                预览高清长图
              </a>
              <a
                href={`/api/charts/douyin/poster/${tradeDate}.png?download=1&v=${chartVersion}`}
                download={`douyin-poster-8in1-${tradeDate}.png`}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#0F172A] rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                下载长海报
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Main Split: Config Form + Live DingTalk Payload Tester */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <form onSubmit={handleSave} className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">定时复盘与钉钉 API 配置</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              服务端将于每日设定时间自动拉取收盘行情、生成八张高清图、8 合 1 长海报与精炼文章并推送钉钉。
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <label htmlFor="auto-enabled" className="text-sm font-medium text-slate-900">
                  启用每日自动收盘分析
                </label>
                <div className="text-xs text-slate-500">默认北京时间 18:00 触发完整流程</div>
              </div>
              <input
                id="auto-enabled"
                type="checkbox"
                checked={autoEnabled}
                onChange={(e) => setAutoEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#0F172A]"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <label htmlFor="weekdays-only" className="text-sm font-medium text-slate-900">
                  仅工作日执行
                </label>
                <div className="text-xs text-slate-500">自动跳过周六、周日非交易日</div>
              </div>
              <input
                id="weekdays-only"
                type="checkbox"
                checked={weekdaysOnly}
                onChange={(e) => setWeekdaysOnly(e.target.checked)}
                className="w-4 h-4 accent-[#0F172A]"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <label htmlFor="include-images" className="text-sm font-medium text-slate-900">
                  推送时附带八张高清收评图与长海报
                </label>
                <div className="text-xs text-slate-500">以公网 HTTPS 图片链接嵌入钉钉 Markdown</div>
              </div>
              <input
                id="include-images"
                type="checkbox"
                checked={includeImages}
                onChange={(e) => setIncludeImages(e.target.checked)}
                className="w-4 h-4 accent-[#0F172A]"
              />
            </div>

            <div>
              <label htmlFor="schedule-time" className="block text-xs font-medium text-slate-700 mb-1">
                执行时间（北京时间）
              </label>
              <input
                id="schedule-time"
                type="time"
                value={scheduleTime}
                onChange={(e) => setScheduleTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div className="pt-3 border-t border-slate-100">
              <label htmlFor="dt-webhook" className="block text-xs font-medium text-slate-700 mb-1">
                钉钉自定义机器人 Webhook 地址
              </label>
              {settings.dingtalkWebhookConfigured && (
                <div className="text-[11px] font-mono text-slate-500 mb-1.5">
                  已保存：{settings.dingtalkWebhookMasked}（留空保持不变）
                </div>
              )}
              <input
                id="dt-webhook"
                type="url"
                value={webhookInput}
                onChange={(e) => setWebhookInput(e.target.value)}
                placeholder="https://oapi.dingtalk.com/robot/send?access_token=..."
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div>
              <label htmlFor="dt-keyword" className="block text-xs font-medium text-slate-700 mb-1">
                自定义关键词校验（自动包含在推送标题与正文中）
              </label>
              <input
                id="dt-keyword"
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="例如：收评"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div>
              <label htmlFor="public-base-url" className="block text-xs font-medium text-slate-700 mb-1">
                公网图片域名（用于钉钉加载图片，留空则自动使用 APP_URL）
              </label>
              <input
                id="public-base-url"
                type="url"
                value={publicBaseUrl}
                onChange={(e) => setPublicBaseUrl(e.target.value)}
                placeholder="https://your-app.example.com"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0F172A] rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? '保存中…' : '保存配置'}
          </button>
        </form>

        {/* Right: Editable DingTalk Markdown Preview & Manual Trigger */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">钉钉推送预览与手动触发</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {includeImages
                  ? '推送将拆分发送：主收评正文 + 独立纯文本抖音文案（便于复制）+ 高清图解。'
                  : '推送将拆分发送：主收评正文 + 独立纯文本抖音文案（便于复制）。'}
              </p>
            </div>
            <button
              type="button"
              disabled={pushing}
              onClick={handlePush}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#C81E1E] rounded-md hover:bg-[#991B1B] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {pushing ? '推送中…' : '立即推送到钉钉'}
            </button>
          </div>

          <div>
            <label htmlFor="push-title" className="block text-xs font-medium text-slate-700 mb-1">
              推送标题
            </label>
            <input
              id="push-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>

          <div className="flex-1 flex flex-col">
            <label htmlFor="push-body" className="block text-xs font-medium text-slate-700 mb-1">
              主收评 Markdown 正文（不含抖音文案，避免复制干扰）
            </label>
            <textarea
              id="push-body"
              rows={15}
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              className="w-full flex-1 min-h-[260px] px-3 py-2.5 text-xs font-mono leading-relaxed border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="push-douyin" className="text-xs font-semibold text-slate-900">
                抖音文案（独立纯文本消息推送 · {Array.from(douyinText).length} / 200 字）
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyDouyin}
                  disabled={!douyinText.trim()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedDouyin ? <Check className="w-3.5 h-3.5 text-[#0E7C5A]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedDouyin ? '已复制' : '复制文案'}
                </button>
                <button
                  type="button"
                  disabled={pushingDouyin || !douyinText.trim()}
                  onClick={handlePushDouyinOnly}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F172A] border border-slate-300 bg-white rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {pushingDouyin ? '发送中…' : '单独推送'}
                </button>
              </div>
            </div>
            <textarea
              id="push-douyin"
              rows={4}
              value={douyinText}
              onChange={(e) => setDouyinText(e.target.value)}
              placeholder="系统自动生成的 ≤200 字抖音合规文案将作为单独纯文本消息发送到钉钉群，无 Markdown 符号方便一键复制。"
              className="w-full px-3 py-2 text-xs leading-relaxed border border-[#FDE68A]/80 rounded-md bg-[#FFFBEB]/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>
        </section>
      </div>

      {/* Free Automated Deployment Guide */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="pb-3 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">免费每日 18:00 自动运行与部署方案</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            项目已内置完整的自动化脚本与定时触发接口，推荐以下两种零成本部署方式：
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm">
          <div className="p-4 rounded-md border border-slate-200 space-y-2">
            <div className="font-semibold text-slate-900">方案 A：GitHub Actions 全免费无服务器推送（已错峰 18:11）</div>
            <p className="text-xs text-slate-600 leading-relaxed">
              无需购买服务器，也不怕网页休眠。仓库内 <span className="font-mono text-slate-800">.github/workflows/daily-a-share-report.yml</span> 已改为工作日北京时间 18:11（<span className="font-mono">11 10 * * 1-5</span>，避开整点高峰排队，且内置 A 股交易日校验，周末与法定节假日自动跳过）：
            </p>
            <ol className="text-xs text-slate-600 space-y-1 list-decimal list-inside leading-relaxed">
              <li>将最新代码推送到你的 GitHub 仓库（公开库免费），使错峰时间、交易日校验与 8 合 1 抖音长图生效。</li>
              <li>在仓库 Settings → Secrets → Actions 中填入 <span className="font-mono">FUYAO_API_KEY</span> 和 <span className="font-mono">DINGTALK_WEBHOOK_URL</span>（推荐同时填入 <span className="font-mono">DINGTALK_APP_KEY</span>、<span className="font-mono">DINGTALK_APP_SECRET</span> 启用钉钉 <span className="font-mono">media_id</span> 秒传；可选 <span className="font-mono">GEMINI_API_KEY</span>）。</li>
              <li>到点自动拉取行情并分批发送至钉钉：8 张横版高清图（1/4～3/4）+ 8 合 1 高清抖音竖版长海报（4/4）。</li>
            </ol>
            <p className="text-[11px] text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] rounded px-2.5 py-1.5 leading-relaxed">
              提示：若此前总在凌晨收到推送，是因为 GitHub Actions 整点定时任务常排队数小时；现已错峰至 18:11，如需分秒不差准点 18:00，建议采用右侧方案 B 的 cron-job.org 触发。
            </p>
          </div>

          <div className="p-4 rounded-md border border-slate-200 space-y-2">
            <div className="font-semibold text-slate-900">方案 B：准点 18:00 触发（cron-job.org 免费唤醒）</div>
            <p className="text-xs text-slate-600 leading-relaxed">
              如果你希望每天工作日准点北京时间 18:00 收到推送（无 GitHub 排队延迟），可将项目部署到 Render（免费层）或 Railway / Zeabur，再由外部免费定时服务触发：
            </p>
            <ol className="text-xs text-slate-600 space-y-1 list-decimal list-inside leading-relaxed">
              <li>部署时配置环境变量 <span className="font-mono">FUYAO_API_KEY</span>、<span className="font-mono">DINGTALK_WEBHOOK_URL</span>、<span className="font-mono">CRON_SECRET</span>（自定义随机口令）。</li>
              <li>在 <span className="font-mono">cron-job.org</span>（免费）将时区设为 <span className="font-mono">Asia/Shanghai</span>、周一至周五 18:00，发送 <span className="font-mono">POST /api/cron/daily-report</span> 并附带请求头 <span className="font-mono">Authorization: Bearer 你的CRON_SECRET</span>。</li>
              <li>接口内置交易日校验：法定休市日或未拿到当日实时行情时自动跳过不误推；需强制补发时可加 <span className="font-mono">?force=1</span>。</li>
            </ol>
          </div>
        </div>
      </section>

      {/* Push Delivery Logs */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">推送执行记录</h3>
        </div>
        {pushLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            暂无钉钉推送记录。配置 Webhook 并点击「立即推送到钉钉」或等待 18:00 自动触发。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pl-5 pr-2 text-left font-medium whitespace-nowrap">时间</th>
                  <th className="py-2.5 px-2 text-left font-medium whitespace-nowrap">触发方式</th>
                  <th className="py-2.5 px-2 text-left font-medium whitespace-nowrap">报告标题</th>
                  <th className="py-2.5 px-2 text-left font-medium whitespace-nowrap">结果</th>
                  <th className="py-2.5 pl-2 pr-5 text-left font-medium whitespace-nowrap">返回详情</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pushLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pl-5 pr-2 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString('zh-CN', { hour12: false })}
                    </td>
                    <td className="py-2.5 px-2 text-xs text-slate-600 whitespace-nowrap">
                      {log.trigger === 'scheduled_1800' ? '18:00 自动' : '手动推送'}
                    </td>
                    <td className="py-2.5 px-2 text-xs text-slate-900">{log.reportTitle}</td>
                    <td className={`py-2.5 px-2 text-xs font-medium whitespace-nowrap ${log.status === 'success' ? 'text-[#0E7C5A]' : 'text-[#C81E1E]'}`}>
                      {log.status === 'success' ? '成功' : '失败'}
                    </td>
                    <td className="py-2.5 pl-2 pr-5 text-xs text-slate-600">{log.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
