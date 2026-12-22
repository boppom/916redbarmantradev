import React, { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { Backtest1YearSummary } from '../engine/backtestEngine';
import { StrategyParams } from '../engine/scannerEngine';
import { LastFiveDaysPanel } from './LastFiveDaysPanel';

interface BacktestPanelProps {
  params: StrategyParams;
  isDark: boolean;
}

function plainExitLabel(reason: string): string {
  if (reason.includes('Last-Lot Profit-Lock TSL')) return 'Trailing SL Locked Profit';
  if (reason.includes('Breakeven Cost SL')) return 'Exited at Cost (No Loss)';
  if (reason.includes('Stop-Loss')) return 'Hit Stop-Loss';
  if (reason.includes('Target 1')) return 'Hit Target 1 (2x Gain)';
  if (reason.includes('Target 2')) return 'Hit Target 2 (3x Gain)';
  if (reason.includes('Sweep')) return 'Market Reversed (Sweep Flip)';
  if (reason.includes('15:25')) return 'Day Ended (3:25 PM Close)';
  return reason;
}

export const BacktestPanel: React.FC<BacktestPanelProps> = ({ params, isDark }) => {
  const [viewMode, setViewMode] = useState<'5d' | '1y'>('5d');
  const [summary1m, setSummary1m] = useState<Backtest1YearSummary | null>(null);
  const [summary5m, setSummary5m] = useState<Backtest1YearSummary | null>(null);
  const [timeframe, setTimeframe] = useState<'1m' | '5m'>('1m');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [filterSide, setFilterSide] = useState<'ALL' | 'CE' | 'PE' | 'TSL' | 'SWEEP'>('ALL');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [showAllTrades, setShowAllTrades] = useState<boolean>(false);

  const useLastLotTsl = params.enableLastLotTsl !== false;
  const maxTrades = typeof params.maxTradesPerDay === 'number' ? params.maxTradesPerDay : 2;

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
        maxTradesPerDay: String(maxTrades),
      });
      const res = await fetch(`/api/backtest-1y?${qs.toString()}`);
      const rawText = await res.text();
      let json: {
        ok: boolean;
        summary1m?: Backtest1YearSummary;
        summary5m?: Backtest1YearSummary;
        summary?: Backtest1YearSummary;
        error?: string;
      };
      try {
        json = JSON.parse(rawText) as {
          ok: boolean;
          summary1m?: Backtest1YearSummary;
          summary5m?: Backtest1YearSummary;
          summary?: Backtest1YearSummary;
          error?: string;
        };
      } catch {
        throw new Error(
          `Server returned non-JSON response (HTTP ${res.status}): ${rawText.slice(0, 120)}`
        );
      }
      if (!res.ok || !json.ok || (!json.summary1m && !json.summary)) {
        throw new Error(json.error || `Backtest HTTP ${res.status}`);
      }
      setSummary1m(json.summary1m ?? json.summary ?? null);
      setSummary5m(json.summary5m ?? json.summary ?? null);
      setMonthFilter('ALL');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load 1-year backtest history');
    } finally {
      setLoading(false);
    }
  }, [params.lots, params.lotSize, params.maxRiskPts, params.enable2xFlip, useLastLotTsl, maxTrades]);

  useEffect(() => {
    if (viewMode === '1y') {
      void loadBacktest();
    }
  }, [viewMode, loadBacktest]);

  const activeSummary = timeframe === '1m' ? summary1m ?? summary5m : summary5m ?? summary1m;

  const filteredTrades = useMemo(() => {
    if (!activeSummary) return [];
    return activeSummary.trades.filter((t) => {
      if (monthFilter !== 'ALL' && !t.date.startsWith(monthFilter)) return false;
      if (filterSide === 'CE' && t.side !== 'CE') return false;
      if (filterSide === 'PE' && t.side !== 'PE') return false;
      if (filterSide === 'TSL' && !t.exitReason.includes('TSL')) return false;
      if (filterSide === 'SWEEP' && !t.exitReason.includes('Sweep') && t.lots <= params.lots) return false;
      return true;
    });
  }, [activeSummary, monthFilter, filterSide, params.lots]);

  const visibleTrades = showAllTrades ? filteredTrades : filteredTrades.slice(0, 100);

  const handleDownloadCsv = () => {
    if (!activeSummary) return;
    const headers = [
      'id',
      'date',
      'timeframe',
      'symbol',
      'direction',
      'lots',
      'qty',
      'bought_time',
      'bought_price',
      'sold_time',
      'sold_price',
      'stop_loss',
      'target_1',
      'target_2',
      'highest_price',
      'pnl_points',
      'pnl_inr',
      'running_total_inr',
      'what_happened',
    ];
    const rows = filteredTrades.map((t) => [
      t.id,
      t.date,
      t.resolution === '1m-actual' ? '1-Min' : '5-Min',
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
      `"${plainExitLabel(t.exitReason)}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nifty_916_${timeframe}_1yr_backtest_${activeSummary.dateFrom}_to_${activeSummary.dateTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Build simple profit/loss over time SVG line chart
  const chartData = useMemo(() => {
    if (!activeSummary || activeSummary.equityCurve.length < 2) return null;
    const w = 960;
    const h = 230;
    const padL = 78;
    const padR = 20;
    const padT = 18;
    const padB = 28;
    const vals = activeSummary.equityCurve.flatMap((p) => [p.equityInr, p.fixedEquityInr, 0]);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(1000, maxV - minV);
    const xStep = (w - padL - padR) / Math.max(1, activeSummary.equityCurve.length - 1);
    const yFor = (v: number) => padT + ((maxV - v) / span) * (h - padT - padB);

    const tslPath = activeSummary.equityCurve
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(padL + idx * xStep).toFixed(1)},${yFor(p.equityInr).toFixed(1)}`)
      .join(' ');
    const fixedPath = activeSummary.equityCurve
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(padL + idx * xStep).toFixed(1)},${yFor(p.fixedEquityInr).toFixed(1)}`)
      .join(' ');

    return { w, h, padL, padR, padT, padB, minV, maxV, zeroY: yFor(0), tslPath, fixedPath };
  }, [activeSummary]);

  const viewSwitcher = (
    <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-2.5 sm:px-4 sm:py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 rounded-md w-full sm:w-auto">
        <button
          type="button"
          onClick={() => setViewMode('5d')}
          className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-semibold rounded transition-colors ${
            viewMode === '5d'
              ? 'bg-amber-500 text-slate-950 shadow-sm'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          Last 1 Year (Charts + SL/Target)
        </button>
        <button
          type="button"
          onClick={() => setViewMode('1y')}
          className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-semibold rounded transition-colors ${
            viewMode === '1y'
              ? 'bg-amber-500 text-slate-950 shadow-sm'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          1-Year Statistical Report
        </button>
      </div>
      <span className="text-xs text-slate-500 dark:text-slate-400">
        {viewMode === '5d'
          ? 'Full 1-year 1-min Spot + CE/PE Strike charts with monthly breakdown, SL/T1/T2 & entry momentum.'
          : '250-day aggregate equity curve, monthly breakdown, and full trade log.'}
      </span>
    </div>
  );

  if (viewMode === '5d') {
    return (
      <div className="space-y-4 sm:space-y-5">
        {viewSwitcher}
        <LastFiveDaysPanel params={params} isDark={isDark} />
      </div>
    );
  }

  if (loading && !activeSummary) {
    return (
      <div className="space-y-4 sm:space-y-5">
        {viewSwitcher}
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Loading Full 1-Year 1-Minute &amp; 5-Minute Market History...
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Testing {params.lots} lots ({params.lotSize} qty/lot), max ₹{params.maxRiskPts} loss per point, and up to {maxTrades === 0 ? 'unlimited' : maxTrades} trades per day.
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4 sm:space-y-5">
        {viewSwitcher}
        <div className="bg-white dark:bg-[#111827] border border-rose-300 dark:border-rose-800/70 rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-rose-700 dark:text-rose-400">Could Not Load 1-Year History</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadBacktest()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
        </div>
      </div>
    );
  }

  if (!activeSummary) return viewSwitcher;

  const avgDailyInr =
    activeSummary.totalTradingDays > 0
      ? Math.round(activeSummary.netPnlInr / activeSummary.totalTradingDays)
      : 0;
  const greenMonths = activeSummary.monthlyBreakdown.filter((m) => m.netPnlInr > 0).length;
  const estCap = activeSummary.estimatedCapitalInr || 1;
  const netReturnPct = (activeSummary.netPnlInr / estCap) * 100;
  const avgWinPct = (activeSummary.avgWinInr / estCap) * 100;
  const avgLossPct = (activeSummary.avgLossInr / estCap) * 100;

  return (
    <div className="space-y-4 sm:space-y-5">
      {viewSwitcher}
      {/* Simple Header + 1-Min / 5-Min 1-Year Switcher */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-3.5 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 font-display">
              1-Year Past Performance Report ({activeSummary.dateFrom} to {activeSummary.dateTo})
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Practice test on real past Nifty 50 days ({activeSummary.totalTradingDays} trading days) using{' '}
              <strong className="text-slate-900 dark:text-slate-200">{params.lots} lots ({params.lots * params.lotSize} qty)</strong>, max Stop-Loss{' '}
              <strong className="text-slate-900 dark:text-slate-200">₹{params.maxRiskPts}/pt</strong>, max{' '}
              <strong className="text-slate-900 dark:text-slate-200">{maxTrades === 0 ? 'unlimited' : `${maxTrades}`} trades/day</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => void loadBacktest()}
              disabled={loading}
              className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Updating...' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download CSV</span>
            </button>
          </div>
        </div>

        {/* Switch strictly between Full 1-Year 1-Min and Full 1-Year 5-Min */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800/80">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 rounded-md w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setTimeframe('1m');
                setMonthFilter('ALL');
              }}
              className={`flex-1 sm:flex-initial min-h-[42px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-xs font-medium rounded transition-colors ${
                timeframe === '1m'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100 dark:shadow-none'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              1-Min ({summary1m?.totalTradingDays ?? activeSummary.totalTradingDays}d · 1 Yr)
            </button>
            <button
              type="button"
              onClick={() => {
                setTimeframe('5m');
                setMonthFilter('ALL');
              }}
              className={`flex-1 sm:flex-initial min-h-[42px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-xs font-medium rounded transition-colors ${
                timeframe === '5m'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100 dark:shadow-none'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              5-Min ({summary5m?.totalTradingDays ?? activeSummary.totalTradingDays}d · 1 Yr)
            </button>
          </div>

          <span className="text-xs text-slate-500 dark:text-slate-400">
            {timeframe === '1m'
              ? 'Real 1-minute market candles for all 12 months (matches your live 9:16 scanner).'
              : 'Real 5-minute market candles for all 12 months (fewer fake breakouts).'}
          </span>
        </div>

        {/* Plain-English Guide Box for Any 9th Grader */}
        <div className="rounded-md bg-slate-50 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 p-3.5 text-xs text-slate-700 dark:text-slate-300 space-y-1.5 leading-relaxed">
          <p className="font-semibold text-slate-900 dark:text-slate-100">
            How to read this report in simple words:
          </p>
          <p>
            1. <strong>1-Min vs 5-Min Comparison (Full 1 Year):</strong> On real <strong>1-Minute</strong> candles ({summary1m?.totalTradingDays ?? 0} days), net result is{' '}
            <strong className={summary1m && summary1m.netPnlInr >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
              {summary1m && summary1m.netPnlInr >= 0 ? '+' : ''}₹{Math.round(summary1m?.netPnlInr ?? 0).toLocaleString('en-IN')}
            </strong>{' '}
            ({Math.round(summary1m?.winRatePct ?? 0)}% wins). On smoother <strong>5-Minute</strong> candles ({summary5m?.totalTradingDays ?? 0} days), net result is{' '}
            <strong className={summary5m && summary5m.netPnlInr >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
              {summary5m && summary5m.netPnlInr >= 0 ? '+' : ''}₹{Math.round(summary5m?.netPnlInr ?? 0).toLocaleString('en-IN')}
            </strong>{' '}
            ({Math.round(summary5m?.winRatePct ?? 0)}% wins).
          </p>
          <p>
            2. <strong>How the math works on your capital (~₹{estCap.toLocaleString('en-IN')}):</strong> Every losing trade cuts losses early (avg{' '}
            <strong className="text-rose-600 dark:text-rose-400">-₹{Math.round(activeSummary.avgLossInr).toLocaleString('en-IN')} / -{avgLossPct.toFixed(1)}%</strong>), while winning trades aim for 2x–3x bigger payouts (avg{' '}
            <strong className="text-emerald-700 dark:text-emerald-400">+₹{Math.round(activeSummary.avgWinInr).toLocaleString('en-IN')} / +{avgWinPct.toFixed(1)}%</strong>).
          </p>
        </div>
      </section>

      {/* 4 Simple Report Card Boxes */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
            Total Profit / Loss ({activeSummary.totalTradingDays}d · {timeframe.toUpperCase()})
          </div>
          <div
            className={`mt-1 text-lg sm:text-xl font-bold font-mono tabular-nums ${
              activeSummary.netPnlInr >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {activeSummary.netPnlInr >= 0 ? '+' : ''}₹
            {Math.round(activeSummary.netPnlInr).toLocaleString('en-IN')}
            <span className="block sm:inline sm:ml-1.5 text-xs sm:text-sm font-semibold">
              ({netReturnPct >= 0 ? '+' : ''}{netReturnPct.toFixed(1)}% ROI)
            </span>
          </div>
          <div className="mt-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            Avg {avgDailyInr >= 0 ? '+' : ''}₹{avgDailyInr.toLocaleString('en-IN')}/day · Cap ~₹{estCap.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">How Trailing SL Helped</div>
          <div
            className={`mt-1 text-lg sm:text-xl font-bold font-mono tabular-nums ${
              activeSummary.tslExtraPnlInr >= 0 ? 'text-sky-700 dark:text-sky-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {activeSummary.tslExtraPnlInr >= 0 ? '+' : ''}₹
            {Math.round(activeSummary.tslExtraPnlInr).toLocaleString('en-IN')}
          </div>
          <div className="mt-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            Without TSL: {activeSummary.fixed1to3NetPnlInr >= 0 ? '+' : ''}₹
            {Math.round(activeSummary.fixed1to3NetPnlInr).toLocaleString('en-IN')}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">Wins vs Losses</div>
          <div className="mt-1 text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {activeSummary.winningTrades}W · {activeSummary.losingTrades}L ({Math.round(activeSummary.winRatePct)}%)
          </div>
          <div className="mt-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            Win +{avgWinPct.toFixed(1)}% · Loss -{avgLossPct.toFixed(1)}%
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">Best Day vs Worst Day</div>
          <div className="mt-1 text-base sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            <span className="text-emerald-700 dark:text-emerald-400">+₹{Math.round(activeSummary.bestDayInr).toLocaleString('en-IN')}</span>
            {' / '}
            <span className="text-rose-600 dark:text-rose-400">₹{Math.round(activeSummary.worstDayInr).toLocaleString('en-IN')}</span>
          </div>
          <div className="mt-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            {greenMonths} green month(s) / {activeSummary.monthlyBreakdown.length}
          </div>
        </div>
      </section>

      {/* Simple Money-Over-Time Line Chart */}
      {chartData && (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
                Running Total Profit / Loss Over 1 Year (Starting at ₹0)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upward line means your money grew; downward line means losses happened during that period.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono">
              <span className="text-emerald-600 dark:text-emerald-400">━━ With Trailing SL</span>
              <span className="text-slate-500 dark:text-slate-400">┄┄ Without Trailing SL</span>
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
                Start ₹0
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
                {activeSummary.dateFrom}
              </text>
              <text
                x={chartData.w - chartData.padR - 70}
                y={chartData.h - 6}
                fill={isDark ? '#94a3b8' : '#64748b'}
                fontSize="10"
                fontFamily="monospace"
              >
                {activeSummary.dateTo}
              </text>
            </svg>
          </div>
        </section>
      )}

      {/* Month-by-Month Scorecard */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg overflow-hidden">
        <div className="px-3.5 sm:px-4 py-3 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
            Month-by-Month 1-Year Scorecard ({timeframe.toUpperCase()})
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Tap any month to filter trades below
          </span>
        </div>

        {/* Mobile Monthly Cards (< md) */}
        <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800/60">
          {activeSummary.monthlyBreakdown.map((m) => {
            const wr = m.trades > 0 ? Math.round((m.wins / m.trades) * 100) : 0;
            const mPct = (m.netPnlInr / estCap) * 100;
            const selected = monthFilter === m.month;
            return (
              <button
                key={`m-${m.month}`}
                type="button"
                onClick={() => setMonthFilter(selected ? 'ALL' : m.month)}
                className={`w-full text-left px-3.5 py-3 flex items-center justify-between gap-3 transition-colors ${
                  selected ? 'bg-amber-50 dark:bg-amber-500/10' : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                }`}
              >
                <div>
                  <div className="font-mono font-semibold text-xs text-slate-900 dark:text-slate-100">
                    {m.month} · {m.days} days
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {m.trades} exits · {m.wins} wins ({wr}%) · TSL {m.tslBoostInr >= 0 ? '+' : ''}₹{Math.round(m.tslBoostInr).toLocaleString('en-IN')}
                  </div>
                </div>
                <div className={`text-right font-mono tabular-nums ${m.netPnlInr >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  <div className="text-xs font-bold">
                    {m.netPnlInr >= 0 ? '+' : ''}₹{Math.round(m.netPnlInr).toLocaleString('en-IN')}
                  </div>
                  <div className="text-[11px]">
                    {mPct >= 0 ? '+' : ''}{mPct.toFixed(1)}%
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Desktop Monthly Table (>= md) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 dark:bg-[#0b0f17] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th className="py-2 px-3 text-left font-medium">Month</th>
                <th className="py-2 px-3 text-right font-medium">Market Days</th>
                <th className="py-2 px-3 text-right font-medium">Trade Exits</th>
                <th className="py-2 px-3 text-right font-medium">Wins</th>
                <th className="py-2 px-3 text-right font-medium">Without TSL</th>
                <th className="py-2 px-3 text-right font-medium">TSL Helped</th>
                <th className="py-2 px-3 text-right font-medium">Final Profit / Loss (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-mono tabular-nums">
              {activeSummary.monthlyBreakdown.map((m) => {
                const wr = m.trades > 0 ? Math.round((m.wins / m.trades) * 100) : 0;
                const mPct = (m.netPnlInr / estCap) * 100;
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
                    <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                      {m.wins} ({wr}%)
                    </td>
                    <td className={`py-2 px-3 text-right ${m.fixed1to3PnlInr >= 0 ? 'text-slate-700 dark:text-slate-300' : 'text-rose-600 dark:text-rose-400'}`}>
                      {m.fixed1to3PnlInr >= 0 ? '+' : ''}₹{Math.round(m.fixed1to3PnlInr).toLocaleString('en-IN')}
                    </td>
                    <td className={`py-2 px-3 text-right ${m.tslBoostInr >= 0 ? 'text-sky-700 dark:text-sky-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {m.tslBoostInr >= 0 ? '+' : ''}₹{Math.round(m.tslBoostInr).toLocaleString('en-IN')}
                    </td>
                    <td className={`py-2 px-3 text-right font-semibold ${m.netPnlInr >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {m.netPnlInr >= 0 ? '+' : ''}₹{Math.round(m.netPnlInr).toLocaleString('en-IN')}{' '}
                      <span className="text-[11px] opacity-90">
                        ({mPct >= 0 ? '+' : ''}{mPct.toFixed(1)}%)
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Simple Trade-by-Trade History */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg overflow-hidden">
        <div className="px-3.5 sm:px-4 py-3 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
              Every Past Trade ({filteredTrades.length} trade exits)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Each entry shows buy price, sell price, % return on trade capital, and exit reason.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(['ALL', 'CE', 'PE', 'TSL', 'SWEEP'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilterSide(f)}
                className={`min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded border font-medium transition-colors whitespace-nowrap ${
                  filterSide === f
                    ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                {f === 'ALL'
                  ? 'All'
                  : f === 'CE'
                  ? 'CE (Up)'
                  : f === 'PE'
                  ? 'PE (Down)'
                  : f === 'TSL'
                  ? 'Trailing SL Wins'
                  : 'Sweep Flips'}
              </button>
            ))}
            {monthFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setMonthFilter('ALL')}
                className="min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded border border-sky-400 bg-sky-50 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300 font-medium whitespace-nowrap"
              >
                Clear {monthFilter}
              </button>
            )}
          </div>
        </div>

        {/* Mobile Trade History Cards (< md) */}
        <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800/60 max-h-[540px] overflow-y-auto">
          {visibleTrades.map((t) => {
            const pos = t.pnlInr >= 0;
            const cost = t.entryPrice * t.qty;
            const pct = cost > 0 ? (t.pnlInr / cost) * 100 : 0;
            return (
              <div key={`m-${t.id}`} className="p-3.5 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      #{t.id} · {t.date} · {t.resolution === '1m-actual' ? '1-Min' : '5-Min'}
                    </div>
                    <div className={`font-mono font-semibold truncate mt-0.5 ${t.side === 'CE' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                      {t.symbol} ({t.lots} lots)
                    </div>
                  </div>
                  <div className={`text-right font-mono tabular-nums shrink-0 ${pos ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    <div className="font-bold">
                      {pos ? '+' : ''}₹{Math.round(t.pnlInr).toLocaleString('en-IN')}
                    </div>
                    <div className="text-[11px] font-semibold">
                      {pct >= 0 ? '+' : ''}{pct.toFixed(1)}%
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                  <span>
                    {t.entryTime} ₹{t.entryPrice.toFixed(1)} → {t.exitTime} ₹{t.exitPrice.toFixed(1)} (Top ₹{t.peakLtp.toFixed(0)})
                  </span>
                  <span className="font-sans text-slate-600 dark:text-slate-400">{plainExitLabel(t.exitReason)}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Trade History Table (>= md) */}
        <div className="hidden md:block overflow-x-auto max-h-[540px] overflow-y-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-100 dark:bg-[#0b0f17] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th className="py-2 px-3 text-left font-medium">#</th>
                <th className="py-2 px-3 text-left font-medium">Date</th>
                <th className="py-2 px-3 text-left font-medium">Candle</th>
                <th className="py-2 px-3 text-left font-medium">Option Contract</th>
                <th className="py-2 px-3 text-right font-medium">Lots</th>
                <th className="py-2 px-3 text-right font-medium">Bought At</th>
                <th className="py-2 px-3 text-right font-medium">Sold At (Peak)</th>
                <th className="py-2 px-3 text-right font-medium">Profit / Loss (%)</th>
                <th className="py-2 px-3 text-left font-medium">What Happened</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-mono tabular-nums">
              {visibleTrades.map((t) => {
                const pos = t.pnlInr >= 0;
                const cost = t.entryPrice * t.qty;
                const pct = cost > 0 ? (t.pnlInr / cost) * 100 : 0;
                return (
                  <tr key={t.id} className="hover:bg-slate-100/70 dark:hover:bg-slate-800/30">
                    <td className="py-2 px-3 text-slate-500">{t.id}</td>
                    <td className="py-2 px-3 text-slate-700 dark:text-slate-300">{t.date}</td>
                    <td className="py-2 px-3 text-[11px] font-sans text-slate-500">
                      {t.resolution === '1m-actual' ? '1-Min' : '5-Min'}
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
                      <span className="text-[10px] text-slate-500">(Top ₹{t.peakLtp.toFixed(0)})</span>
                    </td>
                    <td className={`py-2 px-3 text-right font-semibold whitespace-nowrap ${pos ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {pos ? '+' : ''}₹{Math.round(t.pnlInr).toLocaleString('en-IN')}{' '}
                      <span className="text-[11px] opacity-90">
                        ({pct >= 0 ? '+' : ''}{pct.toFixed(1)}%)
                      </span>
                    </td>
                    <td className="py-2 px-3 text-left font-sans text-slate-700 dark:text-slate-300">
                      {plainExitLabel(t.exitReason)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredTrades.length > 100 && !showAllTrades && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800/80 text-center">
            <button
              type="button"
              onClick={() => setShowAllTrades(true)}
              className="min-h-[42px] sm:min-h-0 px-4 py-2 sm:py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Show All {filteredTrades.length} Trades
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
