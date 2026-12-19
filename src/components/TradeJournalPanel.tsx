import React from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { ClosedTrade, generateTradesCsv } from '../engine/scannerEngine';
import { formatBrokerStrikeLabel } from '../utils/marketTime';

interface TradeJournalPanelProps {
  trades: ClosedTrade[];
  totalRealizedPnl: number;
  lotSize: number;
  isLiveMode?: boolean;
  onResetLiveJournal?: () => void;
}

export const TradeJournalPanel: React.FC<TradeJournalPanelProps> = ({
  trades,
  totalRealizedPnl,
  lotSize,
  isLiveMode = false,
  onResetLiveJournal,
}) => {
  const filename = isLiveMode ? 'live_nse_trades.csv' : 'trial_trades.csv';
  const handleDownloadCsv = () => {
    const csv = generateTradesCsv(trades);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const winningCount = trades.filter((t) => t.pnlInr > 0).length;
  const totalLotsClosed = trades.reduce((acc, t) => acc + t.lots, 0);
  const uniqueTrades = new Set(trades.map((t) => `${t.tradeId}-${t.entryTime}-${t.side}`)).size;
  const totalCostBasis = trades.reduce((acc, t) => acc + t.entryPrice * t.qty, 0);
  const avgTradeCapital = uniqueTrades > 0 ? totalCostBasis / uniqueTrades : 0;
  const sessionCapitalRoiPct =
    avgTradeCapital > 0 ? (totalRealizedPnl / avgTradeCapital) * 100 : 0;

  return (
    <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 px-3.5 sm:px-4 py-3 border-b border-slate-200 dark:border-slate-800/80">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
              {isLiveMode
                ? 'Live NSE Trade Journal (Closed Trades Frozen)'
                : 'Simulated Trade Journal (Fixed Replay)'}
            </h2>
            <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300">
              {isLiveMode ? 'Frozen on Exit' : 'Isolated from Live Feed'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-400 mt-1 font-mono tabular-nums">
            <span>Trades: {uniqueTrades}</span>
            <span aria-hidden="true">·</span>
            <span>Lots: {totalLotsClosed} ({totalLotsClosed * lotSize} qty)</span>
            <span aria-hidden="true">·</span>
            <span>Wins: {winningCount}/{trades.length}</span>
            <span aria-hidden="true">·</span>
            <span className={totalRealizedPnl >= 0 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-700 dark:text-rose-400 font-semibold'}>
              Net: {totalRealizedPnl >= 0 ? '+' : ''}₹{totalRealizedPnl.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              {avgTradeCapital > 0 && (
                <span className="ml-1">
                  ({sessionCapitalRoiPct >= 0 ? '+' : ''}{sessionCapitalRoiPct.toFixed(1)}% on ₹{Math.round(avgTradeCapital).toLocaleString('en-IN')})
                </span>
              )}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
          {isLiveMode && onResetLiveJournal && (
            <button
              type="button"
              onClick={onResetLiveJournal}
              title="Clear cached live journal entries and re-sync cleanly using current Max Trades/Day"
              className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Re-sync Journal</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={trades.length === 0}
            className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download CSV</span>
          </button>
        </div>
      </div>

      {trades.length === 0 ? (
        <div className="py-10 px-4 sm:px-6 text-center">
          <p className="text-sm text-slate-700 dark:text-slate-300 font-medium">
            No closed or partially booked trades yet at the current simulation step.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Advance the simulation past 09:25 IST to observe the Liquidity Sweep exit and Target 1 / Target 2 bookings.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Card List (< md) */}
          <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800/70">
            {trades.map((t, index) => {
              const isProfit = t.pnlInr >= 0;
              const costBasis = t.entryPrice * t.qty;
              const pnlPct = costBasis > 0 ? (t.pnlInr / costBasis) * 100 : 0;
              const isT1Partial = t.exitReason.includes('Target 1');
              const hasSplitPair = trades.some(
                (other, idx) => idx !== index && other.tradeId === t.tradeId && other.entryTime === t.entryTime
              );
              return (
                <div key={`m-${t.tradeId}-${t.exitTime}-${index}`} className="p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-mono">
                        <span className="text-slate-500 dark:text-slate-400">#{t.tradeId}</span>
                        {hasSplitPair && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {isT1Partial ? 'Part 1' : 'Runner'}
                          </span>
                        )}
                        <span className={`font-semibold ${t.side === 'CE' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                          {t.side} BUY
                        </span>
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                        {formatBrokerStrikeLabel(t.symbol)}
                        <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-500 dark:text-slate-400">
                          {t.symbol}
                        </span>
                      </div>
                    </div>

                    <div className={`text-right font-mono tabular-nums shrink-0 ${isProfit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      <div className="text-sm font-bold">
                        {isProfit ? '+' : ''}₹{t.pnlInr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="text-[11px] font-semibold">
                        {pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(1)}% ({t.pnlPoints >= 0 ? '+' : ''}{t.pnlPoints.toFixed(1)} pts)
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                    <span>
                      In {t.entryTime} ₹{t.entryPrice.toFixed(1)} → Out {t.exitTime} ₹{t.exitPrice.toFixed(1)}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {t.lots} lots ({t.qty} qty) · Cap ₹{Math.round(costBasis).toLocaleString('en-IN')}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                    <span className="font-mono tabular-nums">
                      SL {t.stopLoss.toFixed(1)} · T1 {t.target1.toFixed(1)} · T2 {t.target2.toFixed(1)}
                    </span>
                    <span className="text-slate-700 dark:text-slate-300 font-medium">{t.exitReason}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-[#0b0f17] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2.5 px-3 text-left font-medium">Trade</th>
                  <th className="py-2.5 px-3 text-left font-medium">Contract</th>
                  <th className="py-2.5 px-3 text-left font-medium">Side</th>
                  <th className="py-2.5 px-3 text-right font-medium">Lots (Qty)</th>
                  <th className="py-2.5 px-3 text-right font-medium">Entry</th>
                  <th className="py-2.5 px-3 text-right font-medium">Exit</th>
                  <th className="py-2.5 px-3 text-right font-medium">SL / T1 / T2</th>
                  <th className="py-2.5 px-3 text-right font-medium">Pts</th>
                  <th className="py-2.5 px-3 text-right font-medium">P&amp;L (₹ / %)</th>
                  <th className="py-2.5 px-3 text-left font-medium">Exit Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-mono tabular-nums">
                {trades.map((t, index) => {
                  const isProfit = t.pnlInr >= 0;
                  const costBasis = t.entryPrice * t.qty;
                  const pnlPct = costBasis > 0 ? (t.pnlInr / costBasis) * 100 : 0;
                  const isT1Partial = t.exitReason.includes('Target 1');
                  const hasSplitPair = trades.some(
                    (other, idx) => idx !== index && other.tradeId === t.tradeId && other.entryTime === t.entryTime
                  );
                  return (
                    <tr key={`${t.tradeId}-${t.exitTime}-${index}`} className="hover:bg-slate-100/70 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        #{t.tradeId}
                        {hasSplitPair && (
                          <span className="ml-1 text-[10px] text-slate-400 dark:text-slate-500">
                            {isT1Partial ? '· Part 1' : '· Runner'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-900 dark:text-slate-100 font-medium whitespace-nowrap">
                        <div className="font-sans font-semibold">{formatBrokerStrikeLabel(t.symbol)}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">{t.symbol}</div>
                      </td>
                      <td className={`py-2.5 px-3 font-medium ${t.side === 'CE' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                        {t.side} BUY
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                        {t.lots} ({t.qty})
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                        {t.entryTime} · ₹{t.entryPrice.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                        {t.exitTime} · ₹{t.exitPrice.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-500 dark:text-slate-400">
                        {t.stopLoss.toFixed(1)} / {t.target1.toFixed(1)} / {t.target2.toFixed(1)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-medium ${isProfit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                        {t.pnlPoints >= 0 ? '+' : ''}{t.pnlPoints.toFixed(2)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-semibold whitespace-nowrap ${isProfit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                        {isProfit ? '+' : ''}₹{t.pnlInr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        <span className="ml-1 text-[11px] opacity-90">
                          ({pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(1)}%)
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-left font-sans text-slate-700 dark:text-slate-300">{t.exitReason}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
