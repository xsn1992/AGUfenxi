import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Target,
  Layers,
  ShieldCheck,
  BarChart3,
  Activity,
  Compass,
  FileText,
  Send,
  RefreshCw,
  Menu,
  X,
  TrendingUp,
} from 'lucide-react';
import type {
  AppSettings,
  DeepAnalysisReport,
  EtfQuantPayload,
  MarketOverviewPayload,
  PushLogEntry,
  SectorScore,
  StockQuantPayload,
} from './types/market';
import { OverviewView } from './components/OverviewView';
import { SectorsView } from './components/SectorsView';
import { EmotionCapitalView } from './components/EmotionCapitalView';
import { ReportForecastView } from './components/ReportForecastView';
import { SchedulerDingTalkView } from './components/SchedulerDingTalkView';
import { TopBottomPositionView } from './components/TopBottomPositionView';
import { TradePlanView } from './components/TradePlanView';
import { EtfQuantView } from './components/EtfQuantView';
import { StockQuantView } from './components/StockQuantView';
import { PortfolioRiskView } from './components/PortfolioRiskView';

type TabKey = 'overview' | 'plan' | 'etf' | 'stock' | 'portfolio' | 'sectors' | 'emotion' | 'positions' | 'report' | 'dingtalk';

const NAV_ITEMS: { key: TabKey; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'overview', label: '收盘总览', icon: LayoutDashboard },
  { key: 'plan', label: '决策执行', icon: Target },
  { key: 'etf', label: 'ETF量化', icon: Layers },
  { key: 'stock', label: '股票量化', icon: TrendingUp },
  { key: 'portfolio', label: '实盘与风控', icon: ShieldCheck },
  { key: 'sectors', label: '板块评分', icon: BarChart3 },
  { key: 'emotion', label: '情绪与资金', icon: Activity },
  { key: 'positions', label: '顶底与仓位', icon: Compass },
  { key: 'report', label: '深度复盘', icon: FileText },
  { key: 'dingtalk', label: '定时与钉钉', icon: Send },
];

const TAB_TITLES: Record<TabKey, string> = {
  overview: '收盘量化总览',
  plan: '次日交易执行方案（私阅 · 不入抖音合图）',
  etf: '多资产 ETF 量化轮动决策（私阅 · 不入抖音合图）',
  stock: '全市场 A 股多因子量化系统（私阅 · 不入抖音合图）',
  portfolio: '实盘持仓账本、回撤熔断与定期复盘（私阅 · 不入抖音合图）',
  sectors: '行业板块五维量化评分',
  emotion: '指数情绪打分与短线资金生态',
  positions: '顶底量化定位与阶梯仓位分布',
  report: '深度复盘、操作建议与明日预测',
  dingtalk: '18:00 自动复盘与钉钉 API 推送',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [market, setMarket] = useState<MarketOverviewPayload | null>(null);
  const [etfQuant, setEtfQuant] = useState<EtfQuantPayload | null>(null);
  const [etfLoading, setEtfLoading] = useState(false);
  const [etfError, setEtfError] = useState<string | null>(null);
  const [stockQuant, setStockQuant] = useState<StockQuantPayload | null>(null);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  const [reports, setReports] = useState<DeepAnalysisReport[]>([]);
  const [activeReportId, setActiveReportId] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [pushLogs, setPushLogs] = useState<PushLogEntry[]>([]);
  const [selectedSectorCode, setSelectedSectorCode] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);

  const loadStockQuant = useCallback(async (forceRefresh = false) => {
    setStockLoading(true);
    setStockError(null);
    try {
      const res = await fetch(`/api/stock/quant${forceRefresh ? '?refresh=1' : ''}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || '股票量化接口暂不可用');
      }
      const data = (await res.json()) as StockQuantPayload;
      setStockQuant(data);
    } catch (err) {
      setStockError(err instanceof Error ? err.message : '加载股票量化数据失败');
    } finally {
      setStockLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'stock' && !stockQuant && !stockLoading) {
      loadStockQuant(false);
    }
  }, [activeTab, stockQuant, stockLoading, loadStockQuant]);

  const loadEtfQuant = useCallback(async (forceRefresh = false) => {
    setEtfLoading(true);
    setEtfError(null);
    try {
      const res = await fetch(`/api/etf/quant${forceRefresh ? '?refresh=1' : ''}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'ETF 量化接口暂不可用');
      }
      const data = (await res.json()) as EtfQuantPayload;
      setEtfQuant(data);
    } catch (err) {
      setEtfError(err instanceof Error ? err.message : '加载 ETF 量化数据失败');
    } finally {
      setEtfLoading(false);
    }
  }, []);

  const loadAll = useCallback(async (forceRefresh = false) => {
    try {
      setErrorBanner(null);
      const [mRes, rRes, sRes] = await Promise.all([
        fetch(`/api/market/overview${forceRefresh ? '?refresh=1' : ''}`),
        fetch('/api/reports'),
        fetch('/api/settings'),
      ]);
      if (!mRes.ok) throw new Error('行情接口返回异常');
      const mData = (await mRes.json()) as MarketOverviewPayload;
      setMarket(mData);
      if (mData.sectors.length > 0) {
        setSelectedSectorCode((prev) => prev || mData.sectors[0].thscode);
      }

      if (rRes.ok) {
        const rData = (await rRes.json()) as { reports: DeepAnalysisReport[] };
        setReports(rData.reports);
        if (rData.reports.length > 0) {
          setActiveReportId((prev) => prev || rData.reports[0].id);
        }
      }

      if (sRes.ok) {
        const sData = (await sRes.json()) as { settings: AppSettings; pushLogs: PushLogEntry[] };
        setSettings(sData.settings);
        setPushLogs(sData.pushLogs);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : '加载量化数据失败');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
    loadEtfQuant(false);
  }, [loadAll, loadEtfQuant]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadAll(true);
    loadEtfQuant(true);
  };

  const handleSelectSector = (sec: SectorScore) => {
    setSelectedSectorCode(sec.thscode);
    setActiveTab('sectors');
  };

  const handleGenerateReport = async (mode: 'gemini_ai' | 'quant_rule') => {
    setGenerating(true);
    setReportError(null);
    try {
      const res = await fetch('/api/analysis/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, refresh: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '生成复盘报告失败');
      }
      setReports(data.reports);
      setActiveReportId(data.report.id);
      if (data.overview) setMarket(data.overview);
      setActiveTab('report');
    } catch (err) {
      setReportError(err instanceof Error ? err.message : '生成失败');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveSettings = async (payload: {
    dingtalkWebhookUrl?: string;
    dingtalkKeyword?: string;
    includeImagesInPush?: boolean;
    publicImageBaseUrl?: string;
    autoScheduleEnabled?: boolean;
    scheduleTimeCST?: string;
    weekdaysOnly?: boolean;
  }) => {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || '保存配置失败');
    }
    setSettings(data.settings);
    setPushLogs(data.pushLogs);
  };

  const handleTestPush = async (payload: {
    title: string;
    markdown: string;
    webhookUrl?: string;
    keyword?: string;
    includeImages?: boolean;
    mode?: 'report' | 'douyin';
    douyinText?: string;
    includeDouyin?: boolean;
  }) => {
    const res = await fetch('/api/dingtalk/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.pushLogs) setPushLogs(data.pushLogs);
    if (!res.ok) {
      throw new Error(data.error || '钉钉推送失败');
    }
  };

  const handleQuickPushFromReport = (report: DeepAnalysisReport) => {
    setActiveReportId(report.id);
    setActiveTab('dingtalk');
  };

  const activeReport = reports.find((r) => r.id === activeReportId) || reports[0] || null;

  return (
    <div className="min-h-screen flex bg-[#F5F6F8] text-[#0F172A]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 bg-white border-r border-slate-200 shrink-0">
        <div className="h-16 px-5 flex items-center border-b border-slate-100">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            A股量化复盘引擎
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="主导航">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0F172A] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-500">
          <div className="font-medium text-slate-700">Financial-API 数据源</div>
          <div>
            {market?.dataSource === 'fuyao_live' ? '同花顺扶摇实时直连' : '2026-12-28 收盘快照'}
          </div>
          <div className="text-[11px] text-slate-400">
            每日 18:00 (UTC+8) 自动复盘
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/55 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-100">
              <span className="text-base font-bold text-slate-900">A股量化复盘引擎</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="关闭导航菜单"
                className="p-1.5 text-slate-600 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="p-3 space-y-1" aria-label="移动端主导航">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.key);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-md transition-colors ${
                      active ? 'bg-[#0F172A] text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="打开导航菜单"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-slate-900 truncate">
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing || loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>刷新行情</span>
            </button>
            <button
              type="button"
              onClick={() => handleGenerateReport('gemini_ai')}
              disabled={generating || loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F172A] rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{generating ? '生成中…' : '生成深度复盘'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto space-y-5">
          <div className="bg-slate-50 border border-slate-200/80 text-slate-600 rounded-md px-3.5 py-2 text-xs flex items-center justify-between gap-2">
            <span>本页面所有数据与图表由量化模型自动统计生成，仅供参考，不提供任何建议。</span>
          </div>
          {market?.dataSource === 'cached_snapshot' && (
            <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] rounded-lg px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
              <span>{market.dataSourceNote}</span>
            </div>
          )}

          {errorBanner && (
            <div role="alert" className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-lg px-4 py-3 text-sm">
              {errorBanner}
            </div>
          )}

          {loading || !market ? (
            <div className="space-y-4">
              <div className="h-44 bg-white border border-slate-200 rounded-lg animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-36 bg-white border border-slate-200 rounded-lg animate-pulse" />
                ))}
              </div>
              <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  data={market}
                  onSelectSector={handleSelectSector}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === 'plan' && (
                <TradePlanView
                  plan={market.decisionInsights?.tradePlan}
                  history={market.decisionInsights?.tradePlanHistory}
                />
              )}
              {activeTab === 'etf' && (
                <EtfQuantView
                  data={etfQuant}
                  loading={etfLoading}
                  error={etfError}
                  onRefresh={() => loadEtfQuant(true)}
                />
              )}
              {activeTab === 'stock' && (
                <StockQuantView
                  data={stockQuant}
                  loading={stockLoading}
                  error={stockError}
                  onRefresh={() => loadStockQuant(true)}
                />
              )}
              {activeTab === 'portfolio' && (
                <PortfolioRiskView tradeDate={market.tradeDate} />
              )}
              {activeTab === 'sectors' && (
                <SectorsView
                  sectors={market.sectors}
                  concepts={market.concepts}
                  selectedSectorCode={selectedSectorCode}
                  onSelectSectorCode={setSelectedSectorCode}
                  decisionInsights={market.decisionInsights}
                />
              )}
              {activeTab === 'emotion' && <EmotionCapitalView data={market} />}
              {activeTab === 'positions' && (
                <TopBottomPositionView
                  data={market.topBottom}
                  decisionInsights={market.decisionInsights}
                />
              )}
              {activeTab === 'report' && (
                <ReportForecastView
                  reports={reports}
                  activeReport={activeReport}
                  generating={generating}
                  error={reportError}
                  onSelectReport={setActiveReportId}
                  onGenerateReport={handleGenerateReport}
                  onPushDingTalk={handleQuickPushFromReport}
                />
              )}
              {activeTab === 'dingtalk' && settings && (
                <SchedulerDingTalkView
                  settings={settings}
                  pushLogs={pushLogs}
                  activeReport={activeReport}
                  tradeDate={market.tradeDate}
                  onSaveSettings={handleSaveSettings}
                  onTestPush={handleTestPush}
                />
              )}
            </>
          )}
        </main>

        <footer className="px-4 lg:px-8 py-4 border-t border-slate-200 bg-white text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span>A股收盘量化复盘引擎 · 数据接口适配同花顺</span>
          <span>仅供参考，不提供任何建议</span>
        </footer>
      </div>
    </div>
  );
}
