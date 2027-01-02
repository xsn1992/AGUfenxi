import { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck, AlertTriangle, Plus, Trash2, Send, Activity, Copy, Check } from 'lucide-react';
import type {
  ApiHealthSummary,
  EtfProfileKey,
  PeriodicReviewPayload,
  PortfolioLedger,
  PortfolioValuationSummary,
  RiskGovernanceSummary,
} from '../types/market';

interface BundleResponse {
  ledger: PortfolioLedger;
  profileKey: EtfProfileKey;
  valuation: PortfolioValuationSummary;
  governance: RiskGovernanceSummary;
  review: PeriodicReviewPayload;
  auctionMarkdown: string;
}

const fmtYuan = (v: number) => `¥${Math.round(v).toLocaleString()}`;
const fmtPct = (v: number | null | undefined, digits = 2) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return '-';
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}%`;
};

export function PortfolioRiskView({ tradeDate }: { tradeDate: string }) {
  const [profileKey, setProfileKey] = useState<EtfProfileKey>('balanced');
  const [bundle, setBundle] = useState<BundleResponse | null>(null);
  const [health, setHealth] = useState<ApiHealthSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [copiedAuction, setCopiedAuction] = useState(false);

  // Settings form
  const [capitalInput, setCapitalInput] = useState('');
  const [monthEqInput, setMonthEqInput] = useState('');

  // Add position form
  const [posCode, setPosCode] = useState('');
  const [posName, setPosName] = useState('');
  const [posType, setPosType] = useState<'etf' | 'stock'>('etf');
  const [posShares, setPosShares] = useState('');
  const [posCost, setPosCost] = useState('');

  // Add fill form
  const [fillCode, setFillCode] = useState('');
  const [fillName, setFillName] = useState('');
  const [fillSide, setFillSide] = useState<'buy' | 'sell'>('buy');
  const [fillShares, setFillShares] = useState('');
  const [fillPlanned, setFillPlanned] = useState('');
  const [fillActual, setFillActual] = useState('');

  const [reviewTab, setReviewTab] = useState<'monthly' | 'weekly'>('monthly');

  const loadBundle = useCallback(async (pk: EtfProfileKey) => {
    setLoading(true);
    try {
      const [bRes, hRes] = await Promise.all([
        fetch(`/api/portfolio/ledger?profile=${pk}`),
        fetch('/api/health'),
      ]);
      if (bRes.ok) {
        const b = (await bRes.json()) as BundleResponse;
        setBundle(b);
        setCapitalInput(String(b.ledger.totalCapital));
        setMonthEqInput(String(b.ledger.monthStartEquity));
      }
      if (hRes.ok) {
        setHealth((await hRes.json()) as ApiHealthSummary);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBundle(profileKey);
  }, [loadBundle, profileKey]);

  const showToast = (tone: 'ok' | 'err', text: string) => {
    setFeedback({ tone, text });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const handleSaveCapital = async (e: React.FormEvent) => {
    e.preventDefault();
    const totalCapital = Number(capitalInput);
    const monthStartEquity = Number(monthEqInput);
    if (!Number.isFinite(totalCapital) || totalCapital <= 0) {
      showToast('err', '请输入有效的总资金金额');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/portfolio/ledger', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ totalCapital, monthStartEquity, profile: profileKey }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '保存失败');
      setBundle(data as BundleResponse);
      showToast('ok', '账本资金基准已更新');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : '保存失败');
    } finally {
      setBusy(false);
    }
  };

  const handleAddPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/portfolio/ledger/positions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: posCode.trim().toUpperCase(),
          name: posName.trim() || posCode.trim().toUpperCase(),
          assetType: posType,
          shares: Number(posShares),
          costPrice: Number(posCost),
          entryDate: tradeDate,
          profile: profileKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '录入失败');
      setBundle(data as BundleResponse);
      setPosCode('');
      setPosName('');
      setPosShares('');
      setPosCost('');
      showToast('ok', '持仓已保存并实时重算风控与止损价');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : '录入失败');
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePosition = async (code: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/portfolio/ledger/positions/${encodeURIComponent(code)}?profile=${profileKey}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '删除失败');
      setBundle(data as BundleResponse);
      showToast('ok', `已移除 ${code}`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : '删除失败');
    } finally {
      setBusy(false);
    }
  };

  const handleAddFill = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/portfolio/ledger/fills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: tradeDate,
          code: fillCode.trim().toUpperCase(),
          name: fillName.trim() || fillCode.trim().toUpperCase(),
          side: fillSide,
          shares: Number(fillShares),
          plannedPrice: Number(fillPlanned),
          actualPrice: Number(fillActual),
          profile: profileKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '录入成交失败');
      setBundle(data as BundleResponse);
      setFillCode('');
      setFillName('');
      setFillShares('');
      setFillPlanned('');
      setFillActual('');
      showToast('ok', '成交记录已归档，滑点偏差已自动计算');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : '录入成交失败');
    } finally {
      setBusy(false);
    }
  };

  const handlePushAuction = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/dingtalk/push-auction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: profileKey }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '推送失败');
      showToast('ok', '早盘 09:25 竞价预案已私阅推送至钉钉');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : '推送失败');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyAuction = async () => {
    if (!bundle?.auctionMarkdown) return;
    await navigator.clipboard.writeText(bundle.auctionMarkdown);
    setCopiedAuction(true);
    window.setTimeout(() => setCopiedAuction(false), 2000);
  };

  if (loading && !bundle) {
    return (
      <div className="space-y-4">
        <div className="h-36 bg-white border border-slate-200 rounded-lg animate-pulse" />
        <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  if (!bundle) return null;

  const { governance, valuation, review, ledger } = bundle;
  const cbStyles =
    governance.circuitBreakerLevel === 'halved'
      ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
      : governance.circuitBreakerLevel === 'caution'
        ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
        : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]';
  const CbIcon =
    governance.circuitBreakerLevel === 'halved'
      ? ShieldAlert
      : governance.circuitBreakerLevel === 'caution'
        ? AlertTriangle
        : ShieldCheck;

  const periods = reviewTab === 'monthly' ? review.monthly : review.weekly;

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`rounded-md px-4 py-2.5 text-xs font-medium border ${
            feedback.tone === 'ok'
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 1. Cross-module Exposure Cap & Drawdown Circuit-Breaker */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <CbIcon className="w-5 h-5 shrink-0 text-slate-800" />
              <h2 className="text-base font-bold text-slate-900">组合总敞口上限与回撤熔断控制台</h2>
              <span className={`px-2 py-0.5 text-xs font-semibold rounded border whitespace-nowrap ${cbStyles}`}>
                {governance.circuitBreakerLabel}
              </span>
            </div>
            <p className="text-xs text-slate-600">{governance.reason}</p>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-md">
            {(
              [
                ['allweather', '稳健全天候'],
                ['balanced', '均衡宏观'],
                ['growth', '进取宏观'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setProfileKey(k)}
                className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap cursor-pointer transition-colors ${
                  profileKey === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-slate-50 border border-slate-200/80 rounded-md p-3.5">
            <div className="text-xs text-slate-500">统一风险敞口上限</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {governance.unifiedMaxExposurePct}%
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">基准合成 {governance.baseMaxExposurePct}%</div>
          </div>
          <div className="bg-slate-50 border border-slate-200/80 rounded-md p-3.5">
            <div className="text-xs text-slate-500">账本总权益 / 现仓位</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {fmtYuan(valuation.totalEquity)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              当前持仓 {valuation.exposurePct}% · 现金 {fmtYuan(valuation.cashAvailable)}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200/80 rounded-md p-3.5">
            <div className="text-xs text-slate-500">本月实际回撤</div>
            <div
              className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                valuation.monthlyDrawdownPct <= -5
                  ? 'text-[#C81E1E]'
                  : valuation.monthlyDrawdownPct <= -3
                    ? 'text-[#B45309]'
                    : 'text-[#0E7C5A]'
              }`}
            >
              {valuation.monthlyDrawdownPct.toFixed(2)}%
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">黄灯 -3% / 红灯减半 -5%</div>
          </div>
          <div className="bg-slate-50 border border-slate-200/80 rounded-md p-3.5">
            <div className="text-xs text-slate-500">累计浮盈亏 / 平均滑点</div>
            <div
              className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                valuation.totalPnlYuan > 0
                  ? 'text-[#C81E1E]'
                  : valuation.totalPnlYuan < 0
                    ? 'text-[#0E7C5A]'
                    : 'text-slate-900'
              }`}
            >
              {valuation.totalPnlYuan >= 0 ? '+' : ''}
              {Math.round(valuation.totalPnlYuan).toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {fmtPct(valuation.totalPnlPct)} · 滑点 {valuation.avgSlippageBps === null ? '-' : `${valuation.avgSlippageBps} bps`}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {governance.moduleVotes.map((v) => (
            <div key={v.module} className="border border-slate-200 rounded-md px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800">{v.module}</div>
                <div className="text-[11px] text-slate-500 truncate">{v.reading}</div>
              </div>
              <div
                className={`text-sm font-bold font-mono tabular-nums shrink-0 ${
                  v.tone === 'bull' ? 'text-[#C81E1E]' : v.tone === 'bear' ? 'text-[#0E7C5A]' : 'text-[#B45309]'
                }`}
              >
                {v.suggestedCapPct}%
              </div>
            </div>
          ))}
        </div>

        <ul className="text-xs text-slate-600 space-y-1 bg-slate-50 border border-slate-200/70 rounded-md px-4 py-2.5">
          {governance.actionChecklist.map((line, idx) => (
            <li key={idx}>• {line}</li>
          ))}
        </ul>
      </section>

      {/* 2. Real Portfolio Ledger & 100-Share Lot-Rounded Orders */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">实盘持仓与移动止损账本</h3>
              <p className="text-xs text-slate-500">持仓持久化于本地 .data/portfolio-ledger.json · 自动计算浮盈亏与 -9% 移动止损线</p>
            </div>
          </div>

          <form onSubmit={handleSaveCapital} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 p-3 rounded-md border border-slate-200/70">
            <label className="text-[11px] text-slate-600 space-y-1">
              <span>总资金本金（元）</span>
              <input
                type="number"
                value={capitalInput}
                onChange={(e) => setCapitalInput(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
              />
            </label>
            <label className="text-[11px] text-slate-600 space-y-1">
              <span>月初净值基准（算回撤）</span>
              <input
                type="number"
                value={monthEqInput}
                onChange={(e) => setMonthEqInput(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
              />
            </label>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy}
                className="w-full px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                保存资金基准
              </button>
            </div>
          </form>

          <form onSubmit={handleAddPosition} className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <input
              type="text"
              placeholder="代码 518880.SH"
              value={posCode}
              onChange={(e) => setPosCode(e.target.value)}
              className="w-full min-w-0 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
              required
            />
            <input
              type="text"
              placeholder="名称(选填)"
              value={posName}
              onChange={(e) => setPosName(e.target.value)}
              className="w-full min-w-0 px-2.5 py-1.5 text-xs border border-slate-300 rounded"
            />
            <select
              value={posType}
              onChange={(e) => setPosType(e.target.value as 'etf' | 'stock')}
              className="w-full min-w-0 px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
            >
              <option value="etf">ETF</option>
              <option value="stock">个股</option>
            </select>
            <input
              type="number"
              placeholder="股数"
              value={posShares}
              onChange={(e) => setPosShares(e.target.value)}
              className="w-full min-w-0 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
              required
            />
            <input
              type="number"
              step="0.001"
              placeholder="成本价"
              value={posCost}
              onChange={(e) => setPosCost(e.target.value)}
              className="w-full min-w-0 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="col-span-2 sm:col-span-1 w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#0F172A] text-white rounded hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>录入持仓</span>
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-2 font-medium">标的</th>
                  <th className="py-2 px-2 font-medium text-right">股数</th>
                  <th className="py-2 px-2 font-medium text-right">成本 / 现价</th>
                  <th className="py-2 px-2 font-medium text-right">浮盈亏</th>
                  <th className="py-2 px-2 font-medium text-right">移动止损价</th>
                  <th className="py-2 pl-2 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {valuation.valuedPositions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400">
                      暂未录入实盘持仓，上方录入后系统将自动计算 100 股一手调仓单与移动止损价
                    </td>
                  </tr>
                ) : (
                  valuation.valuedPositions.map((p) => (
                    <tr key={p.code} className={p.stopTriggered ? 'bg-[#FEF2F2]/60' : ''}>
                      <td className="py-2.5 pr-2">
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {p.code} · {p.weightPct}%
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">{p.shares.toLocaleString()}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                        {p.costPrice.toFixed(3)} / <span className="text-slate-900 font-medium">{p.lastPrice.toFixed(3)}</span>
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums font-medium ${
                          p.pnlYuan > 0 ? 'text-[#C81E1E]' : p.pnlYuan < 0 ? 'text-[#0E7C5A]' : 'text-slate-600'
                        }`}
                      >
                        <div>{p.pnlYuan >= 0 ? '+' : ''}{Math.round(p.pnlYuan).toLocaleString()}</div>
                        <div className="text-[11px]">{fmtPct(p.pnlPct)}</div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                        <div className={p.stopTriggered ? 'text-[#C81E1E] font-bold' : 'text-slate-700'}>
                          {p.trailingStopPrice.toFixed(3)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {p.stopTriggered ? '已触及止损' : `距高点 ${p.drawdownFromPeakPct.toFixed(1)}%`}
                        </div>
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeletePosition(p.code)}
                          className="p-1 text-slate-400 hover:text-[#C81E1E] cursor-pointer"
                          title="删除持仓"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right: 100-Share Lot-Rounded Orders + Slippage Log */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">次日委托单（按 100 股一手取整）</h3>
            <p className="text-xs text-slate-500">已联动风控敞口上限 {governance.unifiedMaxExposurePct}% 与实时 QDII 溢价拦截</p>
          </div>
          <div className="space-y-2">
            {valuation.orderSuggestions.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center">等待 ETF 信号加载…</div>
            ) : (
              valuation.orderSuggestions.map((o) => (
                <div
                  key={o.code}
                  className={`border rounded-md p-3 text-xs space-y-1 ${
                    o.qdiiWarning ? 'border-[#FECACA] bg-[#FEF2F2]/60' : 'border-slate-200 bg-slate-50/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-slate-900">
                      [{o.action}] {o.name} <span className="font-mono text-slate-400 font-normal">{o.code}</span>
                    </div>
                    <div className="font-mono tabular-nums font-bold text-slate-900">
                      {o.deltaShares === 0 ? '不动' : `${o.deltaShares > 0 ? '买' : '卖'} ${Math.abs(o.deltaShares).toLocaleString()}股`}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-600 flex flex-wrap justify-between gap-1 font-mono tabular-nums">
                    <span>目标 {o.targetWeightPct}%（现 {o.currentWeightPct}%）</span>
                    <span>参考 {o.refPrice} · 约 {fmtYuan(o.estAmountYuan)}</span>
                  </div>
                  {o.qdiiWarning && (
                    <div className="text-[11px] text-[#991B1B] font-medium">⚠️ {o.qdiiWarning}</div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2.5">
            <div className="text-xs font-semibold text-slate-800">记录实际成交与滑点偏差</div>
            <form onSubmit={handleAddFill} className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="代码"
                value={fillCode}
                onChange={(e) => setFillCode(e.target.value)}
                className="px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                required
              />
              <input
                type="text"
                placeholder="名称"
                value={fillName}
                onChange={(e) => setFillName(e.target.value)}
                className="px-2 py-1 text-xs border border-slate-300 rounded"
              />
              <select
                value={fillSide}
                onChange={(e) => setFillSide(e.target.value as 'buy' | 'sell')}
                className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              >
                <option value="buy">买入</option>
                <option value="sell">卖出</option>
              </select>
              <input
                type="number"
                placeholder="成交股数"
                value={fillShares}
                onChange={(e) => setFillShares(e.target.value)}
                className="px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                required
              />
              <input
                type="number"
                step="0.001"
                placeholder="计划价"
                value={fillPlanned}
                onChange={(e) => setFillPlanned(e.target.value)}
                className="px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                required
              />
              <input
                type="number"
                step="0.001"
                placeholder="实成交价"
                value={fillActual}
                onChange={(e) => setFillActual(e.target.value)}
                className="px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                required
              />
              <button
                type="submit"
                disabled={busy}
                className="col-span-2 sm:col-span-3 py-1.5 text-xs font-medium bg-slate-800 text-white rounded hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
              >
                归档成交并核算滑点(bps)
              </button>
            </form>
            {ledger.fills.length > 0 && (
              <div className="max-h-32 overflow-y-auto divide-y divide-slate-100 text-[11px] font-mono tabular-nums">
                {ledger.fills.slice(0, 6).map((f) => (
                  <div key={f.id} className="py-1.5 flex items-center justify-between gap-2 text-slate-600">
                    <span>
                      {f.date} {f.side === 'buy' ? '买' : '卖'} {f.name} {f.shares}股
                    </span>
                    <span className={f.slippageBps > 15 ? 'text-[#C81E1E] font-semibold' : 'text-slate-700'}>
                      {f.plannedPrice}→{f.actualPrice} ({f.slippageBps >= 0 ? '+' : ''}{f.slippageBps}bps)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 3. Morning 09:25 Auction Alert & DingTalk Push */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">早盘 09:25 竞价执行预案（私阅钉钉 · 不入抖音合图）</h3>
            <p className="text-xs text-slate-500">自动整合 QDII 高溢价拦截、100 股一手委托单与高/平/低开三情景纪律</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAuction}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
            >
              {copiedAuction ? <Check className="w-3.5 h-3.5 text-[#0E7C5A]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedAuction ? '已复制' : '复制预案'}</span>
            </button>
            <button
              type="button"
              onClick={handlePushAuction}
              disabled={busy}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#0F172A] text-white rounded hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>推送早盘钉钉</span>
            </button>
          </div>
        </div>
        <pre className="bg-slate-50 border border-slate-200/80 rounded-md p-3.5 text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed max-h-60 overflow-y-auto">
          {bundle.auctionMarkdown}
        </pre>
      </section>

      {/* 4. Weekly / Monthly Review + Strategy Drift Monitor + API Health */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900">周度 / 月度自动复盘与参数漂移监控</h3>
              {review.driftSummary && (
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  [{review.driftSummary.statusLabel}] {review.driftSummary.diagnosis}
                </p>
              )}
            </div>
            <div className="flex bg-slate-100 p-1 rounded-md text-xs shrink-0 whitespace-nowrap w-fit">
              <button
                type="button"
                onClick={() => setReviewTab('monthly')}
                className={`px-2.5 py-1 rounded cursor-pointer ${reviewTab === 'monthly' ? 'bg-white text-slate-900 font-medium' : 'text-slate-600'}`}
              >
                月度复盘
              </button>
              <button
                type="button"
                onClick={() => setReviewTab('weekly')}
                className={`px-2.5 py-1 rounded cursor-pointer ${reviewTab === 'weekly' ? 'bg-white text-slate-900 font-medium' : 'text-slate-600'}`}
              >
                周度复盘
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-2 font-medium">周期</th>
                  <th className="py-2 px-2 font-medium text-right">决策方案</th>
                  <th className="py-2 px-2 font-medium text-right">ETF轮动</th>
                  <th className="py-2 px-2 font-medium text-right">基准</th>
                  <th className="py-2 px-2 font-medium">主导持仓/摘要</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {periods.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">暂无已评估周期数据</td>
                  </tr>
                ) : (
                  periods.map((row) => (
                    <tr key={row.periodKey}>
                      <td className="py-2 pr-2 font-mono font-medium text-slate-900 whitespace-nowrap">{row.label}</td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums">
                        {fmtPct(row.planReturnPct)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-mono tabular-nums font-medium ${
                          (row.etfReturnPct ?? 0) > 0 ? 'text-[#C81E1E]' : (row.etfReturnPct ?? 0) < 0 ? 'text-[#0E7C5A]' : 'text-slate-600'
                        }`}
                      >
                        {fmtPct(row.etfReturnPct)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-600">
                        {fmtPct(row.shReturnPct)}
                      </td>
                      <td className="py-2 px-2 text-slate-600">{row.note}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-slate-700" />
              <h3 className="text-sm font-bold text-slate-900">实时接口健康巡检</h3>
            </div>
            {health && (
              <span
                className={`text-[11px] font-semibold font-mono px-2 py-0.5 rounded border ${
                  health.allOk
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                }`}
              >
                {health.okCount}/{health.totalCount} 正常
              </span>
            )}
          </div>
          <div className="space-y-2">
            {health?.checks.map((c) => (
              <div key={c.key} className="border border-slate-200/80 rounded-md px-3 py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-800">{c.name}</span>
                  <span className={`font-mono text-[11px] font-semibold ${c.ok ? 'text-[#0E7C5A]' : 'text-[#C81E1E]'}`}>
                    {c.ok ? `OK · ${c.latencyMs}ms` : '异常'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 truncate">{c.detail}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
