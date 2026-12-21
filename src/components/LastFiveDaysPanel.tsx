import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, Download, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import {
  generateTradesCsv,
  RawBarTuple,
  RealOptionOhlcTuple,
  runSimulationUpToStep,
  SelectedStrikes,
  SimulationSnapshot,
  StrategyParams,
} from '../engine/scannerEngine';
import { SpotChart } from './SpotChart';
import { OptionChart } from './OptionChart';
import { CopySymbolButton } from './CopySymbolButton';
import { formatBrokerStrikeLabel } from '../utils/marketTime';

export interface RecentBacktestDayDto {
  dateStr: string;
  weekday: number;
  vix: number;
  expiryPrefix: string;
  expiryDateStr: string;
  forwardBasis?: number;
  optionPriceSource?: 'NSE_FNO_ACTUAL' | 'ESTIMATED_BS';
  realOptionCandles?: Record<string, Record<string, RealOptionOhlcTuple>> | null;
  realOptionSelection?: SelectedStrikes | null;
  bars: RawBarTuple[];
  warmupBars: RawBarTuple[];
}

interface DaySimulatedResult {
  day: RecentBacktestDayDto;
  snapshot: SimulationSnapshot;
  dayOpen: number;
  dayClose: number;
  dayChangePct: number;
  uniqueTradesCount: number;
  winsCount: number;
  lossesCount: number;
  netPnlInr: number;
  capitalEmployedInr: number;
  dayRoiPct: number;
}

interface LastFiveDaysPanelProps {
  params: StrategyParams;
  isDark: boolean;
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatInrSigned(val: number): string {
  const abs = Math.abs(Math.round(val)).toLocaleString('en-IN');
  return `${val >= 0 ? '+' : '-'}₹${abs}`;
}

function getEntryMomentumBadge(adx?: number, chop?: number): {
  label: string;
  className: string;
} {
  if (typeof adx !== 'number' || typeof chop !== 'number') {
    return { label: '—', className: 'text-slate-400' };
  }
  if (chop > 61.8 || adx < 18) {
    return { label: 'CHOPPY', className: 'text-rose-600 dark:text-rose-400 font-semibold' };
  }
  if (adx >= 25 && chop < 38.2) {
    return { label: 'FAST MOVE', className: 'text-emerald-700 dark:text-emerald-400 font-semibold' };
  }
  if (adx >= 22 && chop < 50) {
    return { label: 'TRENDING', className: 'text-sky-700 dark:text-sky-400 font-semibold' };
  }
  return { label: 'MODERATE', className: 'text-amber-700 dark:text-amber-300 font-semibold' };
}

export const LastFiveDaysPanel: React.FC<LastFiveDaysPanelProps> = ({ params, isDark }) => {
  const [days, setDays] = useState<RecentBacktestDayDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [spotTimeframe, setSpotTimeframe] = useState<'1m' | '5m'>('5m');
  const [showAllDaysTrades, setShowAllDaysTrades] = useState<boolean>(false);

  const loadFiveDays = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/backtest-5d?days=5');
      const rawText = await res.text();
      let json: {
        ok: boolean;
        days?: RecentBacktestDayDto[];
        error?: string;
      };
      try {
        json = JSON.parse(rawText) as {
          ok: boolean;
          days?: RecentBacktestDayDto[];
          error?: string;
        };
      } catch {
        throw new Error(
          `Server returned non-JSON response (HTTP ${res.status}): ${rawText.slice(0, 120)}`
        );
      }
      if (!res.ok || !json.ok || !json.days || json.days.length === 0) {
        throw new Error(json.error || `5-Day Backtest HTTP ${res.status}`);
      }
      setDays(json.days);
      setSelectedDate((prev) =>
        prev && json.days!.some((d) => d.dateStr === prev) ? prev : json.days![0].dateStr
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch last 5 trading days');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFiveDays();
  }, [loadFiveDays]);

  const simulatedDays = useMemo<DaySimulatedResult[]>(() => {
    return days.map((day) => {
      const dayParams: StrategyParams = {
        ...params,
        expiryPrefix: day.expiryPrefix,
      };
      const snapshot = runSimulationUpToStep(
        day.bars.length,
        dayParams,
        day.bars,
        day.warmupBars,
        false,
        undefined,
        {
          indiaVix: day.vix,
          forwardBasis: typeof day.forwardBasis === 'number' ? day.forwardBasis : 0,
          todayDateIst: day.dateStr,
          expiryDateStr: day.expiryDateStr,
          realOptionCandles: day.realOptionCandles ?? null,
          lockedStrikes:
            !params.customCeStrike && !params.customPeStrike
              ? day.realOptionSelection ?? null
              : null,
        }
      );

      const firstBar = day.bars[0];
      const lastBar = day.bars[day.bars.length - 1];
      const dayOpen = firstBar ? firstBar[1] : 0;
      const dayClose = lastBar ? lastBar[4] : 0;
      const dayChangePct = dayOpen > 0 ? ((dayClose - dayOpen) / dayOpen) * 100 : 0;

      const uniqueTradeMap = new Map<string, number>();
      let winsCount = 0;
      let lossesCount = 0;
      for (const t of snapshot.closedTrades) {
        const key = `${t.tradeId}-${t.entryTime}-${t.side}`;
        if (!uniqueTradeMap.has(key)) {
          uniqueTradeMap.set(key, t.entryPrice * params.lots * params.lotSize);
        }
      }
      // Group partial legs by tradeId for win/loss counting
      const pnlByTrade = new Map<number, number>();
      for (const t of snapshot.closedTrades) {
        pnlByTrade.set(t.tradeId, (pnlByTrade.get(t.tradeId) ?? 0) + t.pnlInr);
      }
      for (const net of pnlByTrade.values()) {
        if (net >= 0) winsCount += 1;
        else lossesCount += 1;
      }

      const capValues = Array.from(uniqueTradeMap.values());
      const capitalEmployedInr =
        capValues.length > 0
          ? Math.max(...capValues)
          : 40 * params.lots * params.lotSize;
      const netPnlInr = snapshot.totalRealizedPnl;
      const dayRoiPct = capitalEmployedInr > 0 ? (netPnlInr / capitalEmployedInr) * 100 : 0;

      return {
        day,
        snapshot,
        dayOpen,
        dayClose,
        dayChangePct,
        uniqueTradesCount: uniqueTradeMap.size,
        winsCount,
        lossesCount,
        netPnlInr,
        capitalEmployedInr,
        dayRoiPct,
      };
    });
  }, [days, params]);

  const fiveDaySummary = useMemo(() => {
    const totalPnl = simulatedDays.reduce((acc, d) => acc + d.netPnlInr, 0);
    const totalTrades = simulatedDays.reduce((acc, d) => acc + d.uniqueTradesCount, 0);
    const totalWins = simulatedDays.reduce((acc, d) => acc + d.winsCount, 0);
    const totalLosses = simulatedDays.reduce((acc, d) => acc + d.lossesCount, 0);
    const greenDays = simulatedDays.filter((d) => d.netPnlInr > 0).length;
    const redDays = simulatedDays.filter((d) => d.netPnlInr < 0).length;
    const estCapital =
      simulatedDays.length > 0
        ? simulatedDays.reduce((acc, d) => acc + d.capitalEmployedInr, 0) / simulatedDays.length
        : 40 * params.lots * params.lotSize;
    const roiPct = estCapital > 0 ? (totalPnl / estCapital) * 100 : 0;
    const bestDay =
      simulatedDays.length > 0
        ? simulatedDays.reduce((best, cur) => (cur.netPnlInr > best.netPnlInr ? cur : best))
        : null;
    const worstDay =
      simulatedDays.length > 0
        ? simulatedDays.reduce((worst, cur) => (cur.netPnlInr < worst.netPnlInr ? cur : worst))
        : null;

    return {
      totalPnl,
      totalTrades,
      totalWins,
      totalLosses,
      winRatePct: totalTrades > 0 ? Math.round((totalWins / totalTrades) * 100) : 0,
      greenDays,
      redDays,
      estCapital,
      roiPct,
      bestDay,
      worstDay,
    };
  }, [simulatedDays, params.lots, params.lotSize]);

  const selectedResult = useMemo(() => {
    if (simulatedDays.length === 0) return null;
    return (
      simulatedDays.find((d) => d.day.dateStr === selectedDate) ?? simulatedDays[0]
    );
  }, [simulatedDays, selectedDate]);

  const consolidatedTrades = useMemo(() => {
    const rows: Array<{
      dateStr: string;
      weekday: number;
      vix: number;
      expiryPrefix: string;
      trade: SimulationSnapshot['closedTrades'][number];
    }> = [];
    for (const d of simulatedDays) {
      for (const t of d.snapshot.closedTrades) {
        rows.push({
          dateStr: d.day.dateStr,
          weekday: d.day.weekday,
          vix: d.day.vix,
          expiryPrefix: d.day.expiryPrefix,
          trade: t,
        });
      }
    }
    return rows;
  }, [simulatedDays]);

  const handleDownload5DayCsv = () => {
    if (consolidatedTrades.length === 0) return;
    const headers = [
      'date',
      'weekday',
      'vix',
      'trade_id',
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
      'pnl_points',
      'pnl_inr',
      'exit_reason',
      'entry_atr14',
      'entry_adx14',
      'entry_plus_di14',
      'entry_minus_di14',
      'entry_chop14',
    ];
    const csvRows = consolidatedTrades.map(({ dateStr, weekday, vix, trade: t }) => [
      dateStr,
      WEEKDAY_NAMES[weekday] ?? '',
      vix.toFixed(2),
      t.tradeId,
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
      t.pnlPoints.toFixed(2),
      t.pnlInr.toFixed(2),
      `"${t.exitReason.replace(/"/g, '""')}"`,
      typeof t.entryAtr14 === 'number' ? t.entryAtr14.toFixed(2) : '',
      typeof t.entryAdx14 === 'number' ? t.entryAdx14.toFixed(2) : '',
      typeof t.entryPlusDi14 === 'number' ? t.entryPlusDi14.toFixed(2) : '',
      typeof t.entryMinusDi14 === 'number' ? t.entryMinusDi14.toFixed(2) : '',
      typeof t.entryChop14 === 'number' ? t.entryChop14.toFixed(2) : '',
    ]);
    const csv = [headers.join(','), ...csvRows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const newest = simulatedDays[0]?.day.dateStr ?? 'recent';
    const oldest = simulatedDays[simulatedDays.length - 1]?.day.dateStr ?? '5d';
    a.download = `nifty_916_last5days_${oldest}_to_${newest}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadDayCsv = () => {
    if (!selectedResult) return;
    const csv = generateTradesCsv(selectedResult.snapshot.closedTrades);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nifty_916_${selectedResult.day.dateStr}_trades.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && simulatedDays.length === 0) {
    return (
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-10 text-center space-y-2">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Loading Last 5 Trading Days (1-Min Candles + Option Strike Replay)...
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Preparing Spot charts, SMA 30/31 cloud, &lt;₹40 CE/PE strike charts, SL, T1 (1:2) &amp; T2 (1:3) levels.
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white dark:bg-[#111827] border border-rose-300 dark:border-rose-800/70 rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-rose-700 dark:text-rose-400">
            Could Not Load Last 5 Days Data
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{error}</p>
        </div>
        <button
          type="button"
          onClick={() => void loadFiveDays()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (!selectedResult) return null;

  const snap = selectedResult.snapshot;
  const maxTrades = typeof params.maxTradesPerDay === 'number' ? params.maxTradesPerDay : 2;
  const useLastLotTsl = params.enableLastLotTsl !== false;

  // Deduplicated trade entry setups for selected day's explicit SL/1:1/T1/T2 card
  const dayEntrySetups = (() => {
    const seen = new Set<string>();
    const list: Array<{
      tradeId: number;
      side: 'CE' | 'PE';
      symbol: string;
      entryTime: string;
      entryPrice: number;
      initialSl: number;
      r1: number;
      target1: number;
      target2: number;
      lots: number;
      netPnlInr: number;
      finalExitTime: string;
      finalExitPrice: number;
      finalReason: string;
      entryAtr14?: number;
      entryAdx14?: number;
      entryPlusDi14?: number;
      entryMinusDi14?: number;
      entryChop14?: number;
    }> = [];

    for (const t of snap.closedTrades) {
      const key = `${t.tradeId}-${t.entryTime}-${t.side}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const legs = snap.closedTrades.filter(
        (x) => x.tradeId === t.tradeId && x.entryTime === t.entryTime && x.side === t.side
      );
      const riskPts = Math.max(1, Math.round(((t.target1 - t.entryPrice) / 2) * 100) / 100);
      const initialSl = Math.max(1, Math.round((t.entryPrice - riskPts) * 100) / 100);
      const r1 = Math.round((t.entryPrice + riskPts) * 100) / 100;
      const totalLots = legs.reduce((acc, l) => acc + l.lots, 0);
      const netPnlInr = legs.reduce((acc, l) => acc + l.pnlInr, 0);
      const lastLeg = legs[legs.length - 1] ?? t;
      list.push({
        tradeId: t.tradeId,
        side: t.side,
        symbol: t.symbol,
        entryTime: t.entryTime,
        entryPrice: t.entryPrice,
        initialSl,
        r1,
        target1: t.target1,
        target2: t.target2,
        lots: totalLots,
        netPnlInr,
        finalExitTime: lastLeg.exitTime,
        finalExitPrice: lastLeg.exitPrice,
        finalReason: lastLeg.exitReason,
        entryAtr14: t.entryAtr14,
        entryAdx14: t.entryAdx14,
        entryPlusDi14: t.entryPlusDi14,
        entryMinusDi14: t.entryMinusDi14,
        entryChop14: t.entryChop14,
      });
    }
    return list;
  })();

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header + Settings Sync + CSV Actions */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-3.5 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 font-display">
              Last {simulatedDays.length} Trading Days Full Replay (Spot + Strike Charts + SL/Target)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Exact closed-candle replay on 1-min Nifty 50 CASH history with SMA 30/31 cloud, &lt;₹40 CE/PE strikes,{' '}
              <strong className="text-slate-900 dark:text-slate-200">
                SL ₹{params.maxRiskPts}/pt
              </strong>
              ,{' '}
              <strong className="text-slate-900 dark:text-slate-200">
                {params.lots} lots ({params.lots * params.lotSize} qty)
              </strong>
              ,{' '}
              <strong className="text-slate-900 dark:text-slate-200">
                {useLastLotTsl ? 'T1 1:2 + TSL Runner' : 'Fixed 1:2 / 1:3'}
              </strong>
              , and max{' '}
              <strong className="text-slate-900 dark:text-slate-200">
                {maxTrades === 0 ? 'unlimited' : maxTrades} trades/day
              </strong>
              . Adjusting SL or Lots above updates every day live.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => void loadFiveDays()}
              disabled={loading}
              className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Refreshing...' : 'Refresh 5D'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload5DayCsv}
              disabled={consolidatedTrades.length === 0}
              className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export 5D CSV</span>
            </button>
          </div>
        </div>

        {/* 5-Day Aggregate KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="rounded-md bg-slate-50 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              5-Day Combined Net P&amp;L
            </div>
            <div
              className={`mt-1 text-lg font-bold font-mono tabular-nums ${
                fiveDaySummary.totalPnl >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatInrSigned(fiveDaySummary.totalPnl)}
              <span className="ml-1.5 text-xs font-semibold">
                ({fiveDaySummary.roiPct >= 0 ? '+' : ''}
                {fiveDaySummary.roiPct.toFixed(1)}%)
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              {fiveDaySummary.greenDays} Green / {fiveDaySummary.redDays} Red Days
            </div>
          </div>

          <div className="rounded-md bg-slate-50 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              5-Day Trades &amp; Win Rate
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {fiveDaySummary.totalWins}W · {fiveDaySummary.totalLosses}L{' '}
              <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                ({fiveDaySummary.winRatePct}%)
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              {fiveDaySummary.totalTrades} setups · {consolidatedTrades.length} exit legs
            </div>
          </div>

          <div className="rounded-md bg-slate-50 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Best / Worst Session
            </div>
            <div className="mt-1 text-sm sm:text-base font-bold font-mono tabular-nums">
              <span className="text-emerald-700 dark:text-emerald-400">
                {fiveDaySummary.bestDay ? formatInrSigned(fiveDaySummary.bestDay.netPnlInr) : '₹0'}
              </span>
              <span className="text-slate-400 mx-1">/</span>
              <span className="text-rose-600 dark:text-rose-400">
                {fiveDaySummary.worstDay ? formatInrSigned(fiveDaySummary.worstDay.netPnlInr) : '₹0'}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              {fiveDaySummary.bestDay?.day.dateStr ?? ''} · {fiveDaySummary.worstDay?.day.dateStr ?? ''}
            </div>
          </div>

          <div className="rounded-md bg-slate-50 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Avg Capital / Trade
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              ₹{Math.round(fiveDaySummary.estCapital).toLocaleString('en-IN')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              Max Risk: ₹{(params.maxRiskPts * params.lots * params.lotSize).toLocaleString('en-IN')}/trade
            </div>
          </div>
        </div>

        {/* 5 Trading Day Selector Cards */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-amber-500" />
              Select any trading day to inspect Spot Chart, Strike Option Charts &amp; SL/Target lines:
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Newest → Oldest
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {simulatedDays.map((item) => {
              const isSelected = item.day.dateStr === selectedResult.day.dateStr;
              const isPos = item.netPnlInr >= 0;
              const wdName = WEEKDAY_NAMES[item.day.weekday] ?? '';
              const s = item.snapshot;
              return (
                <button
                  key={item.day.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(item.day.dateStr)}
                  className={`text-left rounded-lg border p-3 transition-all ${
                    isSelected
                      ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-500/10 ring-1 ring-amber-500/40'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0b0f17] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                      {item.day.dateStr}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {wdName} · VIX {item.day.vix.toFixed(1)}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <span
                      className={`font-mono tabular-nums text-sm font-bold ${
                        isPos
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatInrSigned(item.netPnlInr)}
                    </span>
                    <span
                      className={`font-mono tabular-nums text-[11px] font-semibold ${
                        isPos
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {item.dayRoiPct >= 0 ? '+' : ''}
                      {item.dayRoiPct.toFixed(1)}%
                    </span>
                  </div>

                  <div className="mt-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-400 space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span>Spot {item.dayClose.toFixed(0)}</span>
                      <span
                        className={
                          item.dayChangePct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {item.dayChangePct >= 0 ? '+' : ''}
                        {item.dayChangePct.toFixed(2)}%
                      </span>
                    </div>
                    <div className="truncate">
                      {item.uniqueTradesCount} trade{item.uniqueTradesCount === 1 ? '' : 's'} ({item.winsCount}W/{item.lossesCount}L)
                      {s.redBar5m ? ` · 5m RB ${s.redBar5m.barTime}` : s.redBar1m ? ` · 1m ${s.redBar1m.barTime}` : ''}
                    </div>
                    {s.selectedStrikes && (
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="truncate text-slate-500 dark:text-slate-400">
                          {s.selectedStrikes.ceStrike}CE / {s.selectedStrikes.peStrike}PE
                        </span>
                        <span
                          className={`shrink-0 font-semibold ${
                            s.realFnoOptionData
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {s.realFnoOptionData ? 'REAL' : 'BS'}
                        </span>
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Selected Day Reference Strip (Red Bars + Locked <40 Strikes + Exact SL / T1 / T2 Levels) */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800/80">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
              {selectedResult.day.dateStr} ({WEEKDAY_NAMES[selectedResult.day.weekday]}) — Spot &amp; Strike Levels Breakdown
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 font-mono">
              Expiry {selectedResult.day.expiryPrefix} ({selectedResult.day.expiryDateStr}) · India VIX {selectedResult.day.vix.toFixed(2)} · {selectedResult.day.bars.length} 1m bars ·{' '}
              <span
                className={
                  snap.realFnoOptionData
                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                    : 'text-amber-600 dark:text-amber-400'
                }
              >
                {snap.realFnoOptionData ? 'Real NSE F&O 1m Prices' : 'BS Estimate (Expired Contract)'}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadDayCsv}
            disabled={snap.closedTrades.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Day CSV</span>
          </button>
        </div>

        {/* 4 Level Cards: 5m Spot RB (Entry/Exit), 1m Spot RB (Confirmation), Locked <40 Strikes, Day Net Result */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
          <div className="rounded-md bg-slate-50 dark:bg-[#0b0f17] border border-amber-300/70 dark:border-amber-700/50 p-3">
            <div className="text-[11px] font-sans font-semibold text-amber-700 dark:text-amber-300">
              5-Min Red Bar — Entry/Exit {snap.redBar5m ? `(${snap.redBar5m.barTime} IST)` : ''}
            </div>
            {snap.redBar5m ? (
              <div className="mt-1.5 space-y-0.5">
                <div className="flex justify-between">
                  <span className="text-emerald-600 dark:text-emerald-400">High:</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{snap.redBar5m.high.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-amber-600 dark:text-amber-400">Mid:</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{snap.redBar5m.mid.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-rose-600 dark:text-rose-400">Low:</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{snap.redBar5m.low.toFixed(2)}</span>
                </div>
              </div>
            ) : (
              <div className="mt-1.5 text-slate-500">No 5m Red Bar formed</div>
            )}
          </div>

          <div className="rounded-md bg-slate-50 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
              1-Min Red Bar — Confirm Only {snap.redBar1m ? `(${snap.redBar1m.barTime} IST)` : ''}
            </div>
            {snap.redBar1m ? (
              <div className="mt-1.5 space-y-0.5">
                <div className="flex justify-between">
                  <span className="text-emerald-600 dark:text-emerald-400">High:</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{snap.redBar1m.high.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sky-600 dark:text-cyan-300">Mid:</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{snap.redBar1m.mid.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-rose-600 dark:text-rose-400">Low:</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{snap.redBar1m.low.toFixed(2)}</span>
                </div>
              </div>
            ) : (
              <div className="mt-1.5 text-slate-500">No 1m Red Bar formed</div>
            )}
          </div>

          <div className="rounded-md bg-slate-50 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
              Locked &lt;₹40 Option Strikes {snap.selectedStrikes ? `(@ ${snap.selectedStrikes.lockedAtTime})` : ''}
            </div>
            {snap.selectedStrikes ? (
              <div className="mt-1.5 space-y-2">
                <div>
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="min-w-0 flex items-center gap-1">
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold font-sans truncate">
                        {formatBrokerStrikeLabel(snap.selectedStrikes.ceSymbol)}
                      </span>
                      <CopySymbolButton text={snap.selectedStrikes.ceSymbol} compact />
                    </div>
                    <span className="text-slate-700 dark:text-slate-300 shrink-0 text-[11px]">
                      ₹{snap.selectedStrikes.ceEntryScanLtp.toFixed(2)} → ₹{(snap.ceLiveLtp ?? 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {snap.selectedStrikes.ceSymbol}
                    {snap.selectedStrikes.ceCandidates && snap.selectedStrikes.ceCandidates.length > 0 && (
                      <span className="ml-1.5">
                        · {snap.selectedStrikes.ceCandidates
                          .map((c) => `${c.strike}:₹${c.ltp.toFixed(1)}${c.selected ? '✓' : ''}`)
                          .join(' | ')}
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="min-w-0 flex items-center gap-1">
                      <span className="text-rose-700 dark:text-rose-400 font-semibold font-sans truncate">
                        {formatBrokerStrikeLabel(snap.selectedStrikes.peSymbol)}
                      </span>
                      <CopySymbolButton text={snap.selectedStrikes.peSymbol} compact />
                    </div>
                    <span className="text-slate-700 dark:text-slate-300 shrink-0 text-[11px]">
                      ₹{snap.selectedStrikes.peEntryScanLtp.toFixed(2)} → ₹{(snap.peLiveLtp ?? 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {snap.selectedStrikes.peSymbol}
                    {snap.selectedStrikes.peCandidates && snap.selectedStrikes.peCandidates.length > 0 && (
                      <span className="ml-1.5">
                        · {snap.selectedStrikes.peCandidates
                          .map((c) => `${c.strike}:₹${c.ltp.toFixed(1)}${c.selected ? '✓' : ''}`)
                          .join(' | ')}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-1.5 text-slate-500">No strikes locked</div>
            )}
          </div>

          <div className="rounded-md bg-slate-50 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
              Session Result &amp; Spot Move
            </div>
            <div
              className={`mt-1.5 text-base font-bold ${
                selectedResult.netPnlInr >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatInrSigned(selectedResult.netPnlInr)}{' '}
              <span className="text-xs">
                ({selectedResult.dayRoiPct >= 0 ? '+' : ''}
                {selectedResult.dayRoiPct.toFixed(1)}%)
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Spot {selectedResult.dayOpen.toFixed(0)} → {selectedResult.dayClose.toFixed(0)} ({selectedResult.dayChangePct >= 0 ? '+' : ''}
              {selectedResult.dayChangePct.toFixed(2)}%)
            </div>
          </div>
        </div>

        {/* Per-Trade Entry / SL / 1:1 / T1 (1:2) / T2 (1:3) Summary Cards */}
        {dayEntrySetups.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
            {dayEntrySetups.map((st) => {
              const isWin = st.netPnlInr >= 0;
              return (
                <div
                  key={`${st.tradeId}-${st.entryTime}-${st.symbol}`}
                  className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0b0f17] p-3 text-xs font-mono tabular-nums"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-slate-800">
                    <div className="flex items-center gap-2 min-w-0">
                      {st.side === 'CE' ? (
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : (
                        <TrendingDown className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      )}
                      <span className="font-bold text-slate-900 dark:text-slate-100 truncate font-sans">
                        #{st.tradeId} · {formatBrokerStrikeLabel(st.symbol)}
                      </span>
                      <CopySymbolButton text={st.symbol} compact />
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        ({st.lots}L)
                      </span>
                    </div>
                    <span
                      className={`font-bold ${
                        isWin
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatInrSigned(st.netPnlInr)}
                    </span>
                  </div>

                  <div className="mt-2 grid grid-cols-5 gap-1.5 text-[11px]">
                    <div>
                      <div className="text-slate-500">SL</div>
                      <div className="font-semibold text-rose-600 dark:text-rose-400">
                        ₹{st.initialSl.toFixed(1)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Entry ({st.entryTime})</div>
                      <div className="font-semibold text-amber-700 dark:text-amber-300">
                        ₹{st.entryPrice.toFixed(1)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">1:1 Info</div>
                      <div className="font-semibold text-violet-700 dark:text-violet-400">
                        ₹{st.r1.toFixed(1)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">T1 (1:2)</div>
                      <div className="font-semibold text-sky-700 dark:text-sky-400">
                        ₹{st.target1.toFixed(1)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">T2 (1:3)</div>
                      <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                        ₹{st.target2.toFixed(1)}
                      </div>
                    </div>
                  </div>

                  {typeof st.entryAtr14 === 'number' &&
                    typeof st.entryAdx14 === 'number' &&
                    typeof st.entryChop14 === 'number' && (() => {
                      const momTag = getEntryMomentumBadge(st.entryAdx14, st.entryChop14);
                      return (
                        <div className="mt-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-slate-600 dark:text-slate-300">
                            <span>
                              ATR <strong className="text-slate-900 dark:text-slate-100">{st.entryAtr14.toFixed(1)}</strong>
                            </span>
                            <span
                              className={
                                st.entryAdx14 >= 25
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : st.entryAdx14 >= 20
                                  ? 'text-sky-700 dark:text-sky-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }
                            >
                              ADX <strong>{st.entryAdx14.toFixed(1)}</strong>
                              {typeof st.entryPlusDi14 === 'number' && typeof st.entryMinusDi14 === 'number' && (
                                <span className="text-[10px] opacity-85">
                                  {' '}(+{st.entryPlusDi14.toFixed(0)}/-{st.entryMinusDi14.toFixed(0)})
                                </span>
                              )}
                            </span>
                            <span
                              className={
                                st.entryChop14 < 38.2
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : st.entryChop14 > 61.8
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-700 dark:text-amber-300'
                              }
                            >
                              CHOP <strong>{st.entryChop14.toFixed(1)}</strong>
                            </span>
                          </div>
                          <span className={`text-[10px] tracking-wide font-sans ${momTag.className}`}>
                            {momTag.label}
                          </span>
                        </div>
                      );
                    })()}

                  <div className="mt-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px] font-sans text-slate-600 dark:text-slate-400">
                    <span>
                      Exit {st.finalExitTime} @ <strong className="font-mono text-slate-800 dark:text-slate-200">₹{st.finalExitPrice.toFixed(2)}</strong>
                    </span>
                    <span>{st.finalReason}</span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] p-3 text-xs text-slate-600 dark:text-slate-400">
            No closed-candle breakout or sweep setup triggered on {selectedResult.day.dateStr} with current strategy filters.
          </div>
        )}
      </section>

      {/* Interactive Spot Chart for Selected Day */}
      <SpotChart
        candles1m={snap.sessionCandles}
        candles5m={snap.fiveMinCandles}
        redBar1m={snap.redBar1m}
        redBar5m={snap.redBar5m}
        alerts={snap.alerts}
        timeframe={spotTimeframe}
        onTimeframeChange={setSpotTimeframe}
        isDark={isDark}
      />

      {/* Interactive <40 CE & PE Strike Option Charts with SL / 1:1 / T1 / T2 Lines */}
      <OptionChart
        selectedStrikes={snap.selectedStrikes}
        ceCandles={snap.ceCandles}
        peCandles={snap.peCandles}
        ceFiveMinCandles={snap.ceFiveMinCandles}
        peFiveMinCandles={snap.peFiveMinCandles}
        ceRedBar1m={snap.ceRedBar1m}
        ceRedBar5m={snap.ceRedBar5m}
        peRedBar1m={snap.peRedBar1m}
        peRedBar5m={snap.peRedBar5m}
        ceLiveLtp={snap.ceLiveLtp}
        peLiveLtp={snap.peLiveLtp}
        activePosition={snap.activePosition}
        closedTrades={snap.closedTrades}
        alerts={snap.alerts}
        isDark={isDark}
        realFnoOptionData={Boolean(snap.realFnoOptionData)}
      />

      {/* Selected Day Detailed Trade Execution Table + Option to Toggle All 5 Days */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg overflow-hidden">
        <div className="px-3.5 sm:px-4 py-3 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
              {showAllDaysTrades
                ? `All 5 Trading Days Trade Executions (${consolidatedTrades.length} legs)`
                : `${selectedResult.day.dateStr} Trade Executions (${snap.closedTrades.length} legs)`}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Includes Entry, Exit, SL, T1 (1:2), T2 (1:3), Entry Momentum (ATR · ADX · CHOP), Points, Capital Return %, and Exit Reason.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 rounded-md text-xs">
            <button
              type="button"
              onClick={() => setShowAllDaysTrades(false)}
              className={`px-2.5 py-1 rounded font-medium transition-colors ${
                !showAllDaysTrades
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Selected Day ({snap.closedTrades.length})
            </button>
            <button
              type="button"
              onClick={() => setShowAllDaysTrades(true)}
              className={`px-2.5 py-1 rounded font-medium transition-colors ${
                showAllDaysTrades
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              All 5 Days ({consolidatedTrades.length})
            </button>
          </div>
        </div>

        {(() => {
          const rows = showAllDaysTrades
            ? consolidatedTrades
            : snap.closedTrades.map((t) => ({
                dateStr: selectedResult.day.dateStr,
                weekday: selectedResult.day.weekday,
                vix: selectedResult.day.vix,
                expiryPrefix: selectedResult.day.expiryPrefix,
                trade: t,
              }));

          if (rows.length === 0) {
            return (
              <div className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No trade executions recorded for this view.
              </div>
            );
          }

          return (
            <>
              {/* Mobile Trade Cards (< md) */}
              <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800/70">
                {rows.map(({ dateStr, trade: t }, idx) => {
                  const pos = t.pnlInr >= 0;
                  const cost = t.entryPrice * t.qty;
                  const pct = cost > 0 ? (t.pnlInr / cost) * 100 : 0;
                  return (
                    <div key={`m-5d-${dateStr}-${t.tradeId}-${idx}`} className="p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {dateStr} · #{t.tradeId} · {t.lots} lots ({t.qty} qty)
                          </div>
                          <div
                            className={`font-mono font-semibold truncate ${
                              t.side === 'CE'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {t.symbol}
                          </div>
                        </div>
                        <div
                          className={`text-right font-mono tabular-nums shrink-0 ${
                            pos
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          <div className="font-bold">{formatInrSigned(t.pnlInr)}</div>
                          <div className="text-[11px]">
                            {pct >= 0 ? '+' : ''}
                            {pct.toFixed(1)}%
                          </div>
                        </div>
                      </div>
                      <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>
                          In {t.entryTime} ₹{t.entryPrice.toFixed(1)} → Out {t.exitTime} ₹{t.exitPrice.toFixed(1)}
                        </span>
                        <span>
                          SL ₹{t.stopLoss.toFixed(1)} · T1 ₹{t.target1.toFixed(1)} · T2 ₹{t.target2.toFixed(1)}
                        </span>
                      </div>
                      {typeof t.entryAtr14 === 'number' &&
                        typeof t.entryAdx14 === 'number' &&
                        typeof t.entryChop14 === 'number' && (
                          <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                            <span>@Entry: ATR {t.entryAtr14.toFixed(1)}</span>
                            <span>
                              ADX {t.entryAdx14.toFixed(1)}
                              {typeof t.entryPlusDi14 === 'number' && typeof t.entryMinusDi14 === 'number'
                                ? ` (+${t.entryPlusDi14.toFixed(0)}/-${t.entryMinusDi14.toFixed(0)})`
                                : ''}
                            </span>
                            <span>CHOP {t.entryChop14.toFixed(1)}</span>
                            <span className={getEntryMomentumBadge(t.entryAdx14, t.entryChop14).className}>
                              {getEntryMomentumBadge(t.entryAdx14, t.entryChop14).label}
                            </span>
                          </div>
                        )}
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.exitReason}</div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Trade Table (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-[#0b0f17] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      {showAllDaysTrades && <th className="py-2 px-3 text-left font-medium">Date</th>}
                      <th className="py-2 px-3 text-left font-medium">#</th>
                      <th className="py-2 px-3 text-left font-medium">Strike Contract</th>
                      <th className="py-2 px-3 text-right font-medium">Lots</th>
                      <th className="py-2 px-3 text-right font-medium">Entry</th>
                      <th className="py-2 px-3 text-right font-medium">Exit</th>
                      <th className="py-2 px-3 text-right font-medium">SL (Exit/Trail)</th>
                      <th className="py-2 px-3 text-right font-medium">T1 (1:2) / T2 (1:3)</th>
                      <th className="py-2 px-3 text-left font-medium">Entry Mom (ATR · ADX · CHOP)</th>
                      <th className="py-2 px-3 text-right font-medium">Pts</th>
                      <th className="py-2 px-3 text-right font-medium">P&amp;L (₹ / %)</th>
                      <th className="py-2 px-3 text-left font-medium">Exit Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-mono tabular-nums">
                    {rows.map(({ dateStr, trade: t }, idx) => {
                      const pos = t.pnlInr >= 0;
                      const cost = t.entryPrice * t.qty;
                      const pct = cost > 0 ? (t.pnlInr / cost) * 100 : 0;
                      return (
                        <tr
                          key={`d-5d-${dateStr}-${t.tradeId}-${idx}`}
                          onClick={() => showAllDaysTrades && setSelectedDate(dateStr)}
                          className={`hover:bg-slate-100/70 dark:hover:bg-slate-800/30 ${
                            showAllDaysTrades ? 'cursor-pointer' : ''
                          }`}
                        >
                          {showAllDaysTrades && (
                            <td className="py-2 px-3 text-slate-700 dark:text-slate-300">{dateStr}</td>
                          )}
                          <td className="py-2 px-3 text-slate-500">#{t.tradeId}</td>
                          <td
                            className={`py-2 px-3 font-medium ${
                              t.side === 'CE'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {t.symbol}
                          </td>
                          <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                            {t.lots} ({t.qty})
                          </td>
                          <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                            {t.entryTime} · ₹{t.entryPrice.toFixed(2)}
                          </td>
                          <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                            {t.exitTime} · ₹{t.exitPrice.toFixed(2)}
                          </td>
                          <td className="py-2 px-3 text-right text-rose-600 dark:text-rose-400">
                            ₹{t.stopLoss.toFixed(2)}
                          </td>
                          <td className="py-2 px-3 text-right text-sky-700 dark:text-sky-400">
                            ₹{t.target1.toFixed(1)} / ₹{t.target2.toFixed(1)}
                          </td>
                          <td className="py-2 px-3 text-left whitespace-nowrap">
                            {typeof t.entryAtr14 === 'number' &&
                            typeof t.entryAdx14 === 'number' &&
                            typeof t.entryChop14 === 'number' ? (() => {
                              const tag = getEntryMomentumBadge(t.entryAdx14, t.entryChop14);
                              return (
                                <div className="leading-tight">
                                  <div className="text-[11px] text-slate-700 dark:text-slate-300">
                                    A:{t.entryAtr14.toFixed(1)}{' '}
                                    <span
                                      className={
                                        t.entryAdx14 >= 25
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : t.entryAdx14 >= 20
                                          ? 'text-sky-700 dark:text-sky-400'
                                          : 'text-rose-600 dark:text-rose-400'
                                      }
                                    >
                                      ADX:{t.entryAdx14.toFixed(1)}
                                    </span>{' '}
                                    <span
                                      className={
                                        t.entryChop14 < 38.2
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : t.entryChop14 > 61.8
                                          ? 'text-rose-600 dark:text-rose-400'
                                          : 'text-amber-700 dark:text-amber-300'
                                      }
                                    >
                                      C:{t.entryChop14.toFixed(1)}
                                    </span>
                                  </div>
                                  <div className={`text-[10px] font-sans ${tag.className}`}>
                                    {tag.label}
                                    {typeof t.entryPlusDi14 === 'number' && typeof t.entryMinusDi14 === 'number'
                                      ? ` · +${t.entryPlusDi14.toFixed(0)}/-${t.entryMinusDi14.toFixed(0)}`
                                      : ''}
                                  </div>
                                </div>
                              );
                            })() : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-semibold ${
                              pos
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {t.pnlPoints >= 0 ? '+' : ''}
                            {t.pnlPoints.toFixed(1)}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-semibold whitespace-nowrap ${
                              pos
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatInrSigned(t.pnlInr)}{' '}
                            <span className="text-[11px] opacity-90">
                              ({pct >= 0 ? '+' : ''}
                              {pct.toFixed(1)}%)
                            </span>
                          </td>
                          <td className="py-2 px-3 text-left font-sans text-slate-700 dark:text-slate-300">
                            {t.exitReason}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          );
        })()}
      </section>

      {/* Selected Day Scanner Timeline */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg overflow-hidden">
        <div className="px-3.5 sm:px-4 py-3 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
            {selectedResult.day.dateStr} Signal &amp; Alert Timeline ({snap.alerts.length} events)
          </h3>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Latest → Earliest
          </span>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800/60 max-h-72 overflow-y-auto">
          {snap.alerts.map((a) => (
            <div key={a.id} className="px-3.5 sm:px-4 py-2.5 flex items-start gap-3 text-xs">
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0 mt-0.5">
                {a.timeStr}
              </span>
              <span
                className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded shrink-0 mt-0.5 ${
                  a.category === 'TARGET'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : a.category === 'SWEEP'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                    : a.category === 'SIGNAL'
                    ? 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300'
                    : a.category === 'EXIT'
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {a.category}
              </span>
              <div className="min-w-0">
                <div className="font-medium text-slate-900 dark:text-slate-100">{a.title}</div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 break-words">
                  {a.detail}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
