import { useState } from 'react';
import { Copy, Check, RefreshCw, Send, FileText, Download, ShieldCheck } from 'lucide-react';
import type { DeepAnalysisReport } from '../types/market';

interface ReportForecastViewProps {
  reports: DeepAnalysisReport[];
  activeReport: DeepAnalysisReport | null;
  generating: boolean;
  error: string | null;
  onSelectReport: (id: string) => void;
  onGenerateReport: (mode: 'gemini_ai' | 'quant_rule') => void;
  onPushDingTalk: (report: DeepAnalysisReport) => void;
}

export function ReportForecastView({
  reports,
  activeReport,
  generating,
  error,
  onSelectReport,
  onGenerateReport,
  onPushDingTalk,
}: ReportForecastViewProps) {
  const [copied, setCopied] = useState(false);
  const [copiedDouyin, setCopiedDouyin] = useState(false);
  const [douyinRefreshKey, setDouyinRefreshKey] = useState(0);
  const [downloadingAll, setDownloadingAll] = useState(false);

  const douyinCards = [
    { kind: 'overview', index: '01', title: '收盘数据全景', desc: '情绪仪表 · 8大指数 · 行业冷暖' },
    { kind: 'sentiment', index: '02', title: '情绪温度与连板', desc: '5维拆解 · 8日梯队 · 3种推演' },
    { kind: 'sectors', index: '03', title: '行业五维活跃度', desc: 'TOP10拆解 · 资金占比 · 走弱观察' },
    { kind: 'concepts', index: '04', title: '概念热度与分歧', desc: 'TOP8题材 · 炸板回落 · 催化热词' },
    { kind: 'positions', index: '05', title: '位置区与量价', desc: '60日通道 · 5档温度 · 8大指数矩阵' },
    { kind: 'deep', index: '06', title: '深度数据雷达', desc: '资金斜率 · 前排分歧 · 相似胜率' },
  ] as const;

  const handleDownloadAllDouyin = () => {
    if (!activeReport || downloadingAll) return;
    setDownloadingAll(true);
    douyinCards.forEach((card, i) => {
      setTimeout(() => {
        const a = document.createElement('a');
        a.href = `/api/charts/douyin/${card.kind}/${activeReport.tradeDate}.png?download=1${douyinRefreshKey ? `&v=${douyinRefreshKey}` : ''}`;
        a.download = `douyin-${card.index}-${card.kind}-${activeReport.tradeDate}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        if (i === douyinCards.length - 1) setDownloadingAll(false);
      }, i * 350);
    });
  };

  const handleCopy = async () => {
    if (!activeReport) return;
    try {
      await navigator.clipboard.writeText(activeReport.briefArticle500);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored cleanly
    }
  };

  const handleCopyDouyin = async () => {
    if (!activeReport?.douyinSummary200) return;
    try {
      await navigator.clipboard.writeText(activeReport.douyinSummary200);
      setCopiedDouyin(true);
      setTimeout(() => setCopiedDouyin(false), 2000);
    } catch {
      // Fallback ignored cleanly
    }
  };

  return (
    <div className="space-y-6">
      {/* Control Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="report-select" className="text-xs font-medium text-slate-500">
            历史复盘档案
          </label>
          <select
            id="report-select"
            value={activeReport?.id || ''}
            onChange={(e) => onSelectReport(e.target.value)}
            className="px-3 py-1.5 text-sm border border-slate-200 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 max-w-xs"
          >
            {reports.map((r) => (
              <option key={r.id} value={r.id}>
                {r.generatedBy === 'gemini_ai' ? 'AI深度研报' : '量化规则简报'} · {r.headline}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={generating}
            onClick={() => onGenerateReport('quant_rule')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
            规则重算
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={() => onGenerateReport('gemini_ai')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F172A] rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            {generating ? '正在深度分析…' : '生成 AI 深度复盘与500字稿'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-lg px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {!activeReport ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
          暂无复盘报告，点击右上角按钮立即生成今日收盘深度分析。
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Full Editorial Post-Market Research Report */}
          <article className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-6 lg:p-8 space-y-6">
            <header className="pb-5 border-b border-slate-200">
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                <span>{activeReport.tradeDate} 收盘后复盘</span>
                <span aria-hidden="true">·</span>
                <span>{activeReport.generatedBy === 'gemini_ai' ? 'AI 深度研究版' : '量化规则版'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">
                  {new Date(activeReport.createdAt).toLocaleString('zh-CN', { hour12: false })}
                </span>
              </div>
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900 mt-2">
                {activeReport.headline}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed mt-3">
                {activeReport.executiveSummary}
              </p>
            </header>

            <section>
              <h3 className="text-sm font-semibold text-slate-900 mb-3">01. 盘面深度剖析</h3>
              <div className="space-y-3 text-sm text-slate-700 leading-7">
                {activeReport.marketDepthAnalysis.map((para, i) => (
                  <p key={i}>{para}</p>
                ))}
              </div>
            </section>

            <section className="pt-5 border-t border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">02. 情绪定性与操作建议</h3>
              <p className="text-sm text-slate-700 leading-relaxed mb-4">
                {activeReport.sentimentConclusion}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="p-4 bg-[#F8FAFC] rounded-md border border-slate-100">
                  <div className="text-xs font-semibold text-[#C81E1E] mb-2">优先关注方向</div>
                  <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                    {activeReport.operationStrategy.preferredDirections.map((d, i) => (
                      <li key={i}>• {d}</li>
                    ))}
                  </ul>
                </div>
                <div className="p-4 bg-[#F8FAFC] rounded-md border border-slate-100">
                  <div className="text-xs font-semibold text-[#0E7C5A] mb-2">注意回避方向</div>
                  <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                    {activeReport.operationStrategy.avoidDirections.map((d, i) => (
                      <li key={i}>• {d}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="mt-4">
                <div className="text-xs font-semibold text-slate-800 mb-1.5">
                  仓位与盘中执行纪律（{activeReport.operationStrategy.positionGuidance}）
                </div>
                <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
                  {activeReport.operationStrategy.executionRules.map((rule, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="font-mono text-slate-400">0{i + 1}.</span>
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <section className="pt-5 border-t border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">03. 重点板块评分与代表标的</h3>
              <div className="divide-y divide-slate-100">
                {activeReport.sectorHighlights.map((sec) => (
                  <div key={sec.name} className="py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm text-slate-900">{sec.name}</span>
                      <span className="font-mono font-semibold text-sm tabular-nums text-[#C81E1E]">
                        {sec.score} 分
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{sec.thesis}</p>
                    {sec.focusStocks.length > 0 && (
                      <div className="text-xs text-slate-500 mt-1.5">
                        关注个股：{sec.focusStocks.join('、')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section className="pt-5 border-t border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                04. 明日行情预测（{activeReport.tomorrowOutlook.bias}）
              </h3>
              <p className="text-sm text-slate-700 leading-relaxed mb-3">
                {activeReport.tomorrowOutlook.summary}
              </p>
              <div className="space-y-1.5 text-xs font-mono text-slate-600 bg-[#F8FAFC] p-3.5 rounded-md border border-slate-100">
                {activeReport.tomorrowOutlook.keyLevels.map((lvl, i) => (
                  <div key={i}>{lvl}</div>
                ))}
              </div>
            </section>

            <div className="pt-4 border-t border-slate-100 text-xs text-slate-500">
              免责声明：本报告所有内容由量化模型与数据自动生成，仅供参考，不提供任何建议。
            </div>
          </article>

          {/* Right: Refined 500-Word Article Ready for DingTalk Push */}
          <aside className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4 xl:sticky xl:top-20">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">精炼收盘文章（钉钉推送稿）</h3>
                <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  约 {activeReport.wordCount} 字 · 适合手机端 1 分钟速读
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#0E7C5A]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? '已复制' : '复制'}
                </button>
                <button
                  type="button"
                  onClick={() => onPushDingTalk(activeReport)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#C81E1E] rounded-md hover:bg-[#991B1B] transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  推送钉钉
                </button>
              </div>
            </div>

            <div className="text-sm text-slate-800 leading-7 whitespace-pre-wrap bg-[#F8FAFC] border border-slate-100 rounded-md p-4">
              {activeReport.briefArticle500}
            </div>

            {activeReport.douyinSummary200 && (
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">抖音宣发精简版（合规版）</div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {Array.from(activeReport.douyinSummary200).length} / 200 字 · 无个股/无买卖词/无导流 · 钉钉单独纯文本推送
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyDouyin}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
                  >
                    {copiedDouyin ? <Check className="w-3.5 h-3.5 text-[#0E7C5A]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedDouyin ? '已复制' : '复制'}
                  </button>
                </div>
                <div className="text-xs text-slate-800 leading-6 bg-[#FFFBEB]/60 border border-[#FDE68A]/70 rounded-md p-3">
                  {activeReport.douyinSummary200}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100">
              <div className="text-xs font-medium text-slate-600 mb-2">钉钉 Markdown 结构预览</div>
              <pre className="text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-100 rounded-md p-3 overflow-x-auto max-h-60 whitespace-pre-wrap leading-relaxed">
                {activeReport.dingtalkMarkdown}
              </pre>
            </div>

            <div className="text-[11px] text-slate-500">
              仅供参考，不提供任何建议。
            </div>
          </aside>
        </div>
      )}

      {activeReport && (
        <section className="bg-white border border-slate-200 rounded-lg p-5 lg:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-slate-900">抖音专版竖版图（3:4 · 合规去敏版）</h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#0E7C5A] bg-[#F0FDF4] border border-[#BBF7D0] rounded">
                  <ShieldCheck className="w-3 h-3" />
                  OCR 风险词已替换
                </span>
              </div>
              <p className="text-xs text-slate-500">
                2160×2880 高清竖图，完整保留 6 大模块核心数据（不缩减内容），已去掉个股名、代码与仓位买卖指令，适合抖音图文轮播。仅供参考，不提供任何建议。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setDouyinRefreshKey((k) => k + 1)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                刷新竖图
              </button>
              <a
                href={`/api/charts/douyin/poster/${activeReport.tradeDate}.png?download=1${douyinRefreshKey ? `&v=${douyinRefreshKey}` : ''}`}
                download={`douyin-poster-6in1-${activeReport.tradeDate}.png`}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#C81E1E] rounded-md hover:bg-[#991B1B] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                下载 6 合 1 高清抖音长图
              </a>
              <button
                type="button"
                disabled={downloadingAll}
                onClick={handleDownloadAllDouyin}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0F172A] rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {downloadingAll ? '正在逐张触发…' : '一键下载全部 6 张'}
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-4 py-2.5 rounded-md bg-slate-50 border border-slate-200 text-xs">
            <div className="text-slate-700">
              <span className="font-semibold text-slate-900">6 合 1 抖音竖版长海报</span>
              <span className="text-slate-400 mx-1.5">·</span>
              <span>已将下方 6 张模块无缝拼接为单张高清竖版大图（统一顶栏与底栏免责，钉钉第 3 条自动直推）。</span>
            </div>
            <a
              href={`/api/charts/douyin/poster/${activeReport.tradeDate}.png?${douyinRefreshKey ? `refresh=1&v=${douyinRefreshKey}` : ''}`}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-[#C81E1E] hover:underline whitespace-nowrap shrink-0"
            >
              新窗口预览高清长图 →
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {douyinCards.map((card) => {
              const refreshParam = douyinRefreshKey ? `&refresh=1&v=${douyinRefreshKey}` : '';
              const previewUrl = `/api/charts/douyin/${card.kind}/${activeReport.tradeDate}.png?${refreshParam.replace(/^&/, '')}`;
              const downloadUrl = `/api/charts/douyin/${card.kind}/${activeReport.tradeDate}.png?download=1${douyinRefreshKey ? `&v=${douyinRefreshKey}` : ''}`;
              return (
                <div
                  key={card.kind}
                  className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50 flex flex-col"
                >
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="block aspect-[3/4] bg-slate-100 overflow-hidden"
                    title="点击在新标签页查看高清原图"
                  >
                    <img
                      src={previewUrl}
                      alt={`抖音竖版图 ${card.index} ${card.title}`}
                      className="w-full h-full object-cover hover:scale-[1.02] transition-transform"
                      loading="lazy"
                    />
                  </a>
                  <div className="p-3 bg-white border-t border-slate-100 space-y-2 mt-auto">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        {card.index}. {card.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{card.desc}</div>
                    </div>
                    <a
                      href={downloadUrl}
                      download={`douyin-${card.index}-${card.kind}-${activeReport.tradeDate}.png`}
                      className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors"
                    >
                      <Download className="w-3 h-3" />
                      下载 3:4 原图
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
