import React from 'react';
import {
  OptionChainRow,
  OptionChainSourceType,
  SelectedStrikes,
} from '../engine/scannerEngine';
import { CopySymbolButton } from './CopySymbolButton';

interface OptionChainPanelProps {
  rows: OptionChainRow[];
  spotClose: number;
  selectedStrikes: SelectedStrikes | null;
  optionChainSource: OptionChainSourceType;
  indiaVix: number;
  impliedIv: number;
  remainingDteDays: number;
  customCeStrike?: number | null;
  customPeStrike?: number | null;
  onPinCeStrike: (strike: number | null) => void;
  onPinPeStrike: (strike: number | null) => void;
  onResetCustomStrikes: () => void;
}

export const OptionChainPanel: React.FC<OptionChainPanelProps> = ({
  rows,
  spotClose,
  selectedStrikes,
  optionChainSource,
  indiaVix,
  impliedIv,
  remainingDteDays,
  customCeStrike,
  customPeStrike,
  onPinCeStrike,
  onPinPeStrike,
  onResetCustomStrikes,
}) => {
  const atmStrike = Math.round(spotClose / 50) * 50;
  const hasCustomOverride = Boolean(customCeStrike || customPeStrike);
  const isLiveFeed = optionChainSource === 'FYERS_LIVE' || optionChainSource === 'NSE_LIVE';

  return (
    <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 border-b border-slate-200 dark:border-slate-800/80">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
              Weekly Nifty Option Chain (₹40 Premium Rule: ₹25–₹50 Filter)
            </h2>
            <span
              className={`text-[11px] font-mono font-medium px-2 py-0.5 rounded border ${
                isLiveFeed
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300'
                  : 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300'
              }`}
            >
              {optionChainSource === 'FYERS_LIVE'
                ? `Live Fyers Option Chain v3 · IV ${impliedIv.toFixed(1)}%`
                : optionChainSource === 'NSE_LIVE'
                ? `Live NSE Option Chain · IV ${impliedIv.toFixed(1)}% · ${remainingDteDays.toFixed(2)} DTE`
                : `Est. Black-Scholes · VIX ${indiaVix.toFixed(1)}% · ${remainingDteDays.toFixed(2)} DTE`}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Spot {spotClose.toFixed(2)} · ATM Strike {atmStrike} ·{' '}
            {optionChainSource === 'FYERS_LIVE'
              ? 'Real-time Fyers API v3 quotes active.'
              : optionChainSource === 'NSE_LIVE'
              ? 'Live NSE Option Chain active (auto-upgrades to Fyers v3 once API keys are added). Click Pin CE / Pin PE anytime to lock custom strikes.'
              : 'Estimated from India VIX & DTE — click Pin CE / Pin PE below to match your exact Fyers terminal strikes.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
          {selectedStrikes ? (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-emerald-700 dark:text-emerald-400">
                  CE: {selectedStrikes.ceSymbol} (₹{selectedStrikes.ceEntryScanLtp.toFixed(2)})
                </span>
                <CopySymbolButton text={selectedStrikes.ceSymbol} compact />
              </div>
              <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">/</span>
              <div className="flex items-center gap-1.5">
                <span className="text-rose-700 dark:text-rose-400">
                  PE: {selectedStrikes.peSymbol} (₹{selectedStrikes.peEntryScanLtp.toFixed(2)})
                </span>
                <CopySymbolButton text={selectedStrikes.peSymbol} compact />
              </div>
            </>
          ) : (
            <span className="text-slate-500 dark:text-slate-400 font-sans">
              Waiting for 09:16+ First Red Bar lock
            </span>
          )}

          {hasCustomOverride && (
            <button
              type="button"
              onClick={onResetCustomStrikes}
              className="px-2.5 py-1 rounded border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20 font-sans font-medium transition-colors"
            >
              Reset Auto ₹40
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-100 dark:bg-[#0b0f17] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <th className="py-2.5 px-3 text-left font-medium">CE Contract</th>
              <th className="py-2.5 px-3 text-right font-medium">CE Delta</th>
              <th className="py-2.5 px-3 text-right font-medium">CE LTP (₹)</th>
              <th className="py-2.5 px-4 text-center font-semibold text-slate-900 dark:text-slate-200 bg-slate-200/70 dark:bg-slate-900/80">
                Strike
              </th>
              <th className="py-2.5 px-3 text-right font-medium">PE LTP (₹)</th>
              <th className="py-2.5 px-3 text-right font-medium">PE Delta</th>
              <th className="py-2.5 px-3 text-right font-medium">PE Contract</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-mono tabular-nums">
            {rows.map((row) => {
              const isAtm = row.strike === atmStrike;
              const ceInWindow = row.ceLtp >= 25 && row.ceLtp <= 50;
              const peInWindow = row.peLtp >= 25 && row.peLtp <= 50;
              const isPinnedCe = customCeStrike === row.strike;
              const isPinnedPe = customPeStrike === row.strike;

              return (
                <tr
                  key={row.strike}
                  className={`transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/30 ${
                    isAtm ? 'bg-slate-100/80 dark:bg-slate-800/40' : ''
                  }`}
                >
                  <td
                    className={`py-2 px-3 text-left ${
                      row.isLockedCe
                        ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span>{row.ceSymbol}</span>
                      <CopySymbolButton text={row.ceSymbol} compact />
                      <button
                        type="button"
                        onClick={() => onPinCeStrike(isPinnedCe ? null : row.strike)}
                        title={isPinnedCe ? 'Unpin custom CE strike' : `Pin ${row.strike} CE to match broker`}
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-sans font-medium transition-colors ${
                          isPinnedCe
                            ? 'border-emerald-500 bg-emerald-600 text-white'
                            : 'border-slate-300 text-slate-600 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:text-slate-400 dark:hover:border-emerald-500/60 dark:hover:text-emerald-300'
                        }`}
                      >
                        {isPinnedCe ? 'Pinned CE' : 'Pin CE'}
                      </button>
                      {row.isLockedCe && !isPinnedCe && (
                        <span className="text-[11px] font-sans font-medium text-emerald-700 dark:text-emerald-400">
                          · Locked
                        </span>
                      )}
                    </div>
                  </td>
                  <td
                    className={`py-2 px-3 text-right ${
                      row.isLockedCe
                        ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {row.ceDelta.toFixed(2)}
                  </td>
                  <td
                    className={`py-2 px-3 text-right ${
                      row.isLockedCe
                        ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-semibold'
                        : ceInWindow
                        ? 'text-amber-700 dark:text-amber-300 font-medium'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    ₹{row.ceLtp.toFixed(2)}
                  </td>

                  <td className="py-2 px-4 text-center font-semibold bg-slate-100 dark:bg-slate-900/70 text-slate-900 dark:text-slate-100">
                    {row.strike}
                    {isAtm && (
                      <span className="ml-1.5 text-[10px] font-sans text-amber-600 dark:text-amber-400">ATM</span>
                    )}
                  </td>

                  <td
                    className={`py-2 px-3 text-right ${
                      row.isLockedPe
                        ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 font-semibold'
                        : peInWindow
                        ? 'text-amber-700 dark:text-amber-300 font-medium'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    ₹{row.peLtp.toFixed(2)}
                  </td>
                  <td
                    className={`py-2 px-3 text-right ${
                      row.isLockedPe
                        ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {row.peDelta.toFixed(2)}
                  </td>
                  <td
                    className={`py-2 px-3 text-right ${
                      row.isLockedPe
                        ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-end gap-2">
                      {row.isLockedPe && !isPinnedPe && (
                        <span className="text-[11px] font-sans font-medium text-rose-700 dark:text-rose-400">
                          Locked ·
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onPinPeStrike(isPinnedPe ? null : row.strike)}
                        title={isPinnedPe ? 'Unpin custom PE strike' : `Pin ${row.strike} PE to match broker`}
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-sans font-medium transition-colors ${
                          isPinnedPe
                            ? 'border-rose-500 bg-rose-600 text-white'
                            : 'border-slate-300 text-slate-600 hover:border-rose-400 hover:text-rose-700 dark:border-slate-700 dark:text-slate-400 dark:hover:border-rose-500/60 dark:hover:text-rose-300'
                        }`}
                      >
                        {isPinnedPe ? 'Pinned PE' : 'Pin PE'}
                      </button>
                      <CopySymbolButton text={row.peSymbol} compact />
                      <span>{row.peSymbol}</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
