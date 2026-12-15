import React from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { ClosedTrade, generateTradesCsv } from '../engine/scannerEngine';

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

  return (
    <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 border-b border-slate-200 dark:border-slate-800/80">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
              {isLiveMode
                ? 'Live NSE Trade Journal (Closed Trades Frozen)'
                : 'Simulated Trade Journal (Fixed Replay — trial_trades.csv)'}
            </h2>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded border border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              {isLiveMode ? 'Frozen on Exit · No Live Drift' : 'Isolated from Live Feed'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            <span>Trades: {uniqueTrades}</span>
            <span aria-hidden="true">·</span>
            <span>Exit Rows: {trades.length}</span>
            <span aria-hidden="true">·</span>
            <span>Lots Booked: {totalLotsClosed} ({totalLotsClosed * lotSize} qty)</span>
            <span aria-hidden="true">·</span>
            <span>Winning Rows: {winningCount}/{trades.length}</span>
            <span aria-hidden="true">·</span>
            <span className={totalRealizedPnl >= 0 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-700 dark:text-rose-400 font-semibold'}>
              Net Realized P&amp;L: ₹{totalRealizedPnl.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isLiveMode && onResetLiveJournal && (
            <button
              type="button"
              onClick={onResetLiveJournal}
              title="Clear cached live journal entries and re-sync cleanly using current Max Trades/Day"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Re-sync Journal</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={trades.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download {filename}</span>
          </button>
        </div>
      </div>

      {trades.length === 0 ? (
        <div className="py-12 px-6 text-center">
          <p className="text-sm text-slate-700 dark:text-slate-300 font-medium">
            No closed or partially booked trades yet at the current simulation step.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Advance the simulation past 09:25 IST to observe the Liquidity Sweep exit and Target 1 / Target 2 bookings.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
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
                <th className="py-2.5 px-3 text-right font-medium">P&amp;L (₹)</th>
                <th className="py-2.5 px-3 text-left font-medium">Exit Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-mono tabular-nums">
              {trades.map((t, index) => {
                const isProfit = t.pnlInr >= 0;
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
                    <td className="py-2.5 px-3 text-slate-900 dark:text-slate-100 font-medium">{t.symbol}</td>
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
                    <td className={`py-2.5 px-3 text-right font-semibold ${isProfit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                      {isProfit ? '+' : ''}₹{t.pnlInr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-3 text-left font-sans text-slate-700 dark:text-slate-300">{t.exitReason}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
