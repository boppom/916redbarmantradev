import React, { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { Backtest1YearSummary } from '../engine/backtestEngine';
import { StrategyParams } from '../engine/scannerEngine';

interface BacktestPanelProps {
  params: StrategyParams;
  isDark: boolean;
}

export const BacktestPanel: React.FC<BacktestPanelProps> = ({ params, isDark }) => {
  const [summary, setSummary] = useState<Backtest1YearSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [filterSide, setFilterSide] = useState<'ALL' | 'CE' | 'PE' | 'TSL' | 'SWEEP'>('ALL');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [showAllTrades, setShowAllTrades] = useState<boolean>(false);

  const useLastLotTsl = params.enableLastLotTsl !== false;

  const loadBacktest = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        lots: String(params.lots),
        lotSize: String(params.lotSize),
        maxRiskPts: String(params.maxRiskPts),
        enable2xFlip: String(params.enable2xFlip),
        enableLastLotTsl: String(useLastLotTsl),
      });
      const res = await fetch(`/api/backtest-1y?${qs.toString()}`);
      const json = (await res.json()) as {
        ok: boolean;
        summary?: Backtest1YearSummary;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.summary) {
        throw new Error(json.error || `Backtest HTTP ${res.status}`);
      }
      setSummary(json.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load 1-year backtest');
    } finally {
      setLoading(false);
    }
  }, [params.lots, params.lotSize, params.maxRiskPts, params.enable2xFlip, useLastLotTsl]);

  useEffect(() => {
    void loadBacktest();
  }, [loadBacktest]);

  const filteredTrades = useMemo(() => {
    if (!summary) return [];
    return summary.trades.filter((t) => {
      if (monthFilter !== 'ALL' && !t.date.startsWith(monthFilter)) return false;
      if (filterSide === 'CE' && t.side !== 'CE') return false;
      if (filterSide === 'PE' && t.side !== 'PE') return false;
      if (filterSide === 'TSL' && !t.exitReason.includes('TSL')) return false;
      if (filterSide === 'SWEEP' && !t.exitReason.includes('Sweep') && t.lots <= params.lots) return false;
      return true;
    });
  }, [summary, monthFilter, filterSide, params.lots]);

  const visibleTrades = showAllTrades ? filteredTrades : filteredTrades.slice(0, 120);

  const actual5mStats = useMemo(() => {
    if (!summary) return null;
    const rows = summary.trades.filter((t) => t.resolution === '5m-actual');
    const wins = rows.filter((t) => t.pnlInr > 0).length;
    const pnl = Math.round(rows.reduce((acc, t) => acc + t.pnlInr, 0));
    const wr = rows.length > 0 ? (wins / rows.length) * 100 : 0;
    return { count: rows.length, wins, wr, pnl };
  }, [summary]);

  const handleDownloadCsv = () => {
    if (!summary) return;
    const headers = [
      'id',
      'date',
      'resolution',
      'vix',
      'red_bar_time',
      'symbol',
      'side',
      'lots',
      'qty',
      'entry_time',
      'entry_price',
      'exit_time',
      'exit_price',
      'stop_loss',
      'target_1',
      'target_2',
      'peak_ltp',
      'pnl_points',
      'pnl_inr',
      'cumulative_pnl_inr',
      'exit_reason',
    ];
    const rows = filteredTrades.map((t) => [
      t.id,
      t.date,
      t.resolution,
      t.vix.toFixed(2),
      t.redBarTime,
      t.symbol,
      t.side,
      t.lots,
      t.qty,
      t.entryTime,
      t.entryPrice.toFixed(2),
      t.exitTime,
      t.exitPrice.toFixed(2),
      t.stopLoss.toFixed(2),
      t.target1.toFixed(2),
      t.target2.toFixed(2),
      t.peakLtp.toFixed(2),
      t.pnlPoints.toFixed(2),
      t.pnlInr.toFixed(2),
      t.cumulativePnlInr.toFixed(2),
      `"${t.exitReason.replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nifty_916_1yr_backtest_${summary.dateFrom}_to_${summary.dateTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Build SVG equity curve points
  const chartData = useMemo(() => {
    if (!summary || summary.equityCurve.length < 2) return null;
    const w = 960;
    const h = 230;
    const padL = 68;
    const padR = 20;
    const padT = 18;
    const padB = 28;
    const vals = summary.equityCurve.flatMap((p) => [p.equityInr, p.fixedEquityInr, 0]);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(1000, maxV - minV);
    const xStep = (w - padL - padR) / Math.max(1, summary.equityCurve.length - 1);
    const yFor = (v: number) => padT + ((maxV - v) / span) * (h - padT - padB);

    const tslPath = summary.equityCurve
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(padL + idx * xStep).toFixed(1)},${yFor(p.equityInr).toFixed(1)}`)
      .join(' ');
    const fixedPath = summary.equityCurve
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(padL + idx * xStep).toFixed(1)},${yFor(p.fixedEquityInr).toFixed(1)}`)
      .join(' ');

    return { w, h, padL, padR, padT, padB, minV, maxV, zeroY: yFor(0), tslPath, fixedPath };
  }, [summary]);

  if (loading && !summary) {
    return (
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-10 text-center space-y-2">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Fetching 1 Year of Real NSE Nifty 50 &amp; India VIX History...
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Evaluating ~247 trading days with {params.lots} lots ({params.lotSize} qty/lot), Max SL {params.maxRiskPts} pts, and Last-Lot TSL {useLastLotTsl ? 'ON' : 'OFF'}.
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white dark:bg-[#111827] border border-rose-300 dark:border-rose-800/70 rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-rose-700 dark:text-rose-400">Backtest Feed Error</p>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{error}</p>
        </div>
        <button
          type="button"
          onClick={() => void loadBacktest()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry 1-Year Backtest</span>
        </button>
      </div>
    );
  }

  if (!summary) return null;

  return (
    <div className="space-y-5">
      {/* Header & Methodology Summary */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 font-display">
              1-Year Strategy Backtest ({summary.dateFrom} to {summary.dateTo})
            </h2>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded border border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              {summary.totalTradingDays} Trading Days · {summary.totalTrades} Executions
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Real NSE Nifty 50 + India VIX daily historical series: latest{' '}
            <strong className="text-slate-900 dark:text-slate-200">{summary.actual5mDays} days</strong> on raw 5-minute candles and earlier{' '}
            <strong className="text-slate-900 dark:text-slate-200">{summary.hourly1hDays} days</strong> on 1-hour OHLC sequence with Tuesday DTE &amp; VIX-adjusted Black-Scholes premiums.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadBacktest()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Recalculating...' : 'Refresh Backtest'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Full 1Y CSV</span>
          </button>
        </div>
      </section>

      {/* Top 4 KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-4">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            1-Year Net P&amp;L ({useLastLotTsl ? 'Last-Lot TSL ON' : 'Fixed 1:3 Exit'})
          </div>
          <div
            className={`mt-1 text-xl font-bold font-mono tabular-nums ${
              summary.netPnlInr >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {summary.netPnlInr >= 0 ? '+' : ''}₹
            {summary.netPnlInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            ROI: {summary.roiPct >= 0 ? '+' : ''}{summary.roiPct.toFixed(1)}% on ₹{summary.estimatedCapitalInr.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-4">
          <div className="text-xs text-slate-600 dark:text-slate-400">Last-Lot TSL vs Fixed 1:3 Boost</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400">
            {summary.tslExtraPnlInr >= 0 ? '+' : ''}₹
            {summary.tslExtraPnlInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Fixed 1:3 Total: {summary.fixed1to3NetPnlInr >= 0 ? '+' : ''}₹
            {summary.fixed1to3NetPnlInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-4">
          <div className="text-xs text-slate-600 dark:text-slate-400">Win Rate &amp; Profit Factor</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {summary.winRatePct.toFixed(1)}% · PF {summary.profitFactor.toFixed(2)}
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {summary.winningTrades}W / {summary.losingTrades}L · Sweep WR {summary.sweepWinRatePct.toFixed(0)}% ({summary.sweepTradesCount})
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-4">
          <div className="text-xs text-slate-600 dark:text-slate-400">Max Drawdown &amp; Avg Win/Loss</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
            -₹{summary.maxDrawdownInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Avg +₹{summary.avgWinInr.toFixed(0)} / -₹{summary.avgLossInr.toFixed(0)} · Exp ₹{summary.expectancyPerTradeInr.toFixed(0)}
          </div>
        </div>
      </section>

      {/* Sub-Period Resolution Clarity Strip (Actual 5m 60d vs 1h Reconstructed) */}
      {actual5mStats && (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-slate-700 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-slate-100">Verified 5-Min Intraday Window (Latest {summary.actual5mDays} Days):</strong>{' '}
            <span className="font-mono tabular-nums">
              {actual5mStats.count} trades · {actual5mStats.wins} wins ({actual5mStats.wr.toFixed(1)}% WR) ·{' '}
              <span className={actual5mStats.pnl >= 0 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
                {actual5mStats.pnl >= 0 ? '+' : ''}₹{actual5mStats.pnl.toLocaleString('en-IN')}
              </span>
            </span>
          </div>
          <span className="text-slate-500 dark:text-slate-400">
            Note: Older {summary.hourly1hDays} days use 1H OHLC steps (wider intra-bar swings cause stricter SL hits than live 1m/5m bars).
          </span>
        </section>
      )}

      {/* Equity Curve Chart */}
      {chartData && (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
              1-Year Cumulative Equity Curve (Last-Lot TSL vs Fixed 1:3 Exit)
            </h3>
            <div className="flex items-center gap-4 text-xs font-mono">
              <span className="text-emerald-600 dark:text-emerald-400">━━ Last-Lot Profit-Lock TSL</span>
              <span className="text-slate-500 dark:text-slate-400">┄┄ Fixed 1:3 Exit</span>
            </div>
          </div>
          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${chartData.w} ${chartData.h}`} className="w-full h-56 min-w-[600px]">
              <line
                x1={chartData.padL}
                x2={chartData.w - chartData.padR}
                y1={chartData.zeroY}
                y2={chartData.zeroY}
                stroke={isDark ? '#334155' : '#cbd5e1'}
                strokeDasharray="4 4"
              />
              <text
                x={8}
                y={chartData.padT + 8}
                fill={isDark ? '#94a3b8' : '#475569'}
                fontSize="10"
                fontFamily="monospace"
              >
                ₹{Math.round(chartData.maxV).toLocaleString('en-IN')}
              </text>
              <text
                x={8}
                y={chartData.zeroY + 4}
                fill={isDark ? '#94a3b8' : '#475569'}
                fontSize="10"
                fontFamily="monospace"
              >
                ₹0
              </text>
              <text
                x={8}
                y={chartData.h - chartData.padB}
                fill={isDark ? '#94a3b8' : '#475569'}
                fontSize="10"
                fontFamily="monospace"
              >
                ₹{Math.round(chartData.minV).toLocaleString('en-IN')}
              </text>
              <path
                d={chartData.fixedPath}
                fill="none"
                stroke={isDark ? '#64748b' : '#94a3b8'}
                strokeWidth="1.75"
                strokeDasharray="5 4"
              />
              <path
                d={chartData.tslPath}
                fill="none"
                stroke={isDark ? '#10b981' : '#059669'}
                strokeWidth="2.5"
              />
              <text
                x={chartData.padL}
                y={chartData.h - 6}
                fill={isDark ? '#94a3b8' : '#64748b'}
                fontSize="10"
                fontFamily="monospace"
              >
                {summary.dateFrom}
              </text>
              <text
                x={chartData.w - chartData.padR - 70}
                y={chartData.h - 6}
                fill={isDark ? '#94a3b8' : '#64748b'}
                fontSize="10"
                fontFamily="monospace"
              >
                {summary.dateTo}
              </text>
            </svg>
          </div>
        </section>
      )}

      {/* Monthly Breakdown Table */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
            Month-by-Month 1-Year Profitability
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Click any month row to filter the full trade ledger below
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 dark:bg-[#0b0f17] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th className="py-2 px-3 text-left font-medium">Month</th>
                <th className="py-2 px-3 text-right font-medium">Days</th>
                <th className="py-2 px-3 text-right font-medium">Trades</th>
                <th className="py-2 px-3 text-right font-medium">Win Rate</th>
                <th className="py-2 px-3 text-right font-medium">Fixed 1:3 P&amp;L</th>
                <th className="py-2 px-3 text-right font-medium">TSL Extra Boost</th>
                <th className="py-2 px-3 text-right font-medium">Net P&amp;L (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-mono tabular-nums">
              {summary.monthlyBreakdown.map((m) => {
                const wr = m.trades > 0 ? (m.wins / m.trades) * 100 : 0;
                const selected = monthFilter === m.month;
                return (
                  <tr
                    key={m.month}
                    onClick={() => setMonthFilter(selected ? 'ALL' : m.month)}
                    className={`cursor-pointer transition-colors hover:bg-slate-100/80 dark:hover:bg-slate-800/40 ${
                      selected ? 'bg-amber-50 dark:bg-amber-500/10' : ''
                    }`}
                  >
                    <td className="py-2 px-3 font-semibold text-slate-900 dark:text-slate-100">{m.month}</td>
                    <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400">{m.days}</td>
                    <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">{m.trades}</td>
                    <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">{wr.toFixed(1)}%</td>
                    <td className={`py-2 px-3 text-right ${m.fixed1to3PnlInr >= 0 ? 'text-slate-700 dark:text-slate-300' : 'text-rose-600 dark:text-rose-400'}`}>
                      {m.fixed1to3PnlInr >= 0 ? '+' : ''}₹{m.fixed1to3PnlInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </td>
                    <td className={`py-2 px-3 text-right ${m.tslBoostInr >= 0 ? 'text-sky-700 dark:text-sky-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {m.tslBoostInr >= 0 ? '+' : ''}₹{m.tslBoostInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </td>
                    <td className={`py-2 px-3 text-right font-semibold ${m.netPnlInr >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {m.netPnlInr >= 0 ? '+' : ''}₹{m.netPnlInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Complete 1-Year Trade-by-Trade Data Ledger */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
              Full 1-Year Trade Ledger ({filteredTrades.length} matching executions)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Best Day: +₹{summary.bestDayInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} · Worst Day: ₹{summary.worstDayInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(['ALL', 'CE', 'PE', 'TSL', 'SWEEP'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilterSide(f)}
                className={`px-2.5 py-1 rounded border font-medium transition-colors ${
                  filterSide === f
                    ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                {f === 'ALL' ? 'All Trades' : f === 'TSL' ? 'TSL Exits' : f === 'SWEEP' ? 'Sweeps' : `${f} Only`}
              </button>
            ))}
            {monthFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setMonthFilter('ALL')}
                className="px-2.5 py-1 rounded border border-sky-400 bg-sky-50 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300 font-medium"
              >
                Clear {monthFilter}
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-100 dark:bg-[#0b0f17] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th className="py-2 px-3 text-left font-medium">#</th>
                <th className="py-2 px-3 text-left font-medium">Date</th>
                <th className="py-2 px-3 text-left font-medium">Data</th>
                <th className="py-2 px-3 text-left font-medium">Contract</th>
                <th className="py-2 px-3 text-right font-medium">Lots</th>
                <th className="py-2 px-3 text-right font-medium">Entry</th>
                <th className="py-2 px-3 text-right font-medium">Exit (Peak)</th>
                <th className="py-2 px-3 text-right font-medium">SL / T1 / T2</th>
                <th className="py-2 px-3 text-right font-medium">P&amp;L (₹)</th>
                <th className="py-2 px-3 text-left font-medium">Exit Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-mono tabular-nums">
              {visibleTrades.map((t) => {
                const pos = t.pnlInr >= 0;
                return (
                  <tr key={t.id} className="hover:bg-slate-100/70 dark:hover:bg-slate-800/30">
                    <td className="py-2 px-3 text-slate-500">{t.id}</td>
                    <td className="py-2 px-3 text-slate-700 dark:text-slate-300">{t.date}</td>
                    <td className="py-2 px-3 text-[11px] text-slate-500">
                      {t.resolution === '5m-actual' ? '5m' : '1h'} · V{t.vix.toFixed(1)}
                    </td>
                    <td className={`py-2 px-3 font-medium ${t.side === 'CE' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                      {t.symbol}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">{t.lots}</td>
                    <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                      {t.entryTime} · ₹{t.entryPrice.toFixed(1)}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                      {t.exitTime} · ₹{t.exitPrice.toFixed(1)}{' '}
                      <span className="text-[10px] text-slate-500">(Pk ₹{t.peakLtp.toFixed(0)})</span>
                    </td>
                    <td className="py-2 px-3 text-right text-slate-500">
                      {t.stopLoss.toFixed(0)}/{t.target1.toFixed(0)}/{t.target2.toFixed(0)}
                    </td>
                    <td className={`py-2 px-3 text-right font-semibold ${pos ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {pos ? '+' : ''}₹{t.pnlInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </td>
                    <td className="py-2 px-3 text-left font-sans text-slate-700 dark:text-slate-300">{t.exitReason}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredTrades.length > 120 && !showAllTrades && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800/80 text-center">
            <button
              type="button"
              onClick={() => setShowAllTrades(true)}
              className="px-4 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Show All {filteredTrades.length} Trades
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
