import React, { useMemo, useState } from 'react';
import {
  ActivePosition,
  ClosedTrade,
  OptionCandle,
  SelectedStrikes,
  StrategyAlert,
} from '../engine/scannerEngine';
import { CopySymbolButton } from './CopySymbolButton';

interface OptionChartProps {
  selectedStrikes: SelectedStrikes | null;
  ceCandles: OptionCandle[];
  peCandles: OptionCandle[];
  ceLiveLtp?: number | null;
  peLiveLtp?: number | null;
  activePosition: ActivePosition | null;
  closedTrades: ClosedTrade[];
  alerts: StrategyAlert[];
  isDark: boolean;
}

export const OptionChart: React.FC<OptionChartProps> = ({
  selectedStrikes,
  ceCandles,
  peCandles,
  ceLiveLtp,
  peLiveLtp,
  activePosition,
  closedTrades,
  alerts,
  isDark,
}) => {
  const [manualSide, setManualSide] = useState<'CE' | 'PE' | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const activeSide: 'CE' | 'PE' =
    manualSide ?? activePosition?.side ?? closedTrades[closedTrades.length - 1]?.side ?? 'CE';

  const candles = activeSide === 'CE' ? ceCandles : peCandles;
  const currentLiveLtp = activeSide === 'CE' ? ceLiveLtp : peLiveLtp;
  const contractSymbol = selectedStrikes
    ? activeSide === 'CE'
      ? selectedStrikes.ceSymbol
      : selectedStrikes.peSymbol
    : null;
  const strikeNumber = selectedStrikes
    ? activeSide === 'CE'
      ? selectedStrikes.ceStrike
      : selectedStrikes.peStrike
    : null;

  // Find latest entry/SL/T1/T2 levels for this option contract
  const contractLevels = useMemo(() => {
    if (!contractSymbol) return null;
    if (activePosition && activePosition.symbol === contractSymbol) {
      return {
        entry: activePosition.entryPrice,
        sl: activePosition.stopLoss,
        t1: activePosition.target1,
        t2: activePosition.target2,
        entryTime: activePosition.entryTime,
      };
    }
    const matchingTrade = [...closedTrades]
      .reverse()
      .find((t) => t.symbol === contractSymbol);
    if (matchingTrade) {
      return {
        entry: matchingTrade.entryPrice,
        sl: matchingTrade.stopLoss,
        t1: matchingTrade.target1,
        t2: matchingTrade.target2,
        entryTime: matchingTrade.entryTime,
      };
    }
    return null;
  }, [contractSymbol, activePosition, closedTrades]);

  const width = 920;
  const height = 270;
  const padLeft = 16;
  const padRight = 68;
  const padTop = 22;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minP, maxP } = useMemo(() => {
    const prices: number[] = [];
    for (const b of candles) {
      prices.push(b.high, b.low);
    }
    if (contractLevels) {
      prices.push(contractLevels.sl, contractLevels.entry, contractLevels.t1, contractLevels.t2);
    }
    if (prices.length === 0) return { minP: 20, maxP: 100 };
    const rawMin = Math.min(...prices);
    const rawMax = Math.max(...prices);
    const span = Math.max(12, rawMax - rawMin);
    return {
      minP: Math.max(0, rawMin - span * 0.1),
      maxP: rawMax + span * 0.1,
    };
  }, [candles, contractLevels]);

  const yScale = (price: number) => {
    const ratio = (price - minP) / (maxP - minP || 1);
    return padTop + plotH - ratio * plotH;
  };

  const totalSlots = Math.max(31, candles.length);
  const slotW = plotW / totalSlots;
  const candleW = Math.max(2, Math.min(22, slotW * 0.62));
  const xTickStride = Math.max(5, Math.ceil(candles.length / 8));
  const xCenter = (idx: number) => padLeft + idx * slotW + slotW / 2;

  const yTicks = useMemo(() => {
    const steps = 5;
    const arr: number[] = [];
    for (let i = 0; i <= steps; i++) {
      arr.push(minP + ((maxP - minP) * i) / steps);
    }
    return arr;
  }, [minP, maxP]);

  const hoveredBar =
    hoverIdx !== null && candles[hoverIdx]
      ? candles[hoverIdx]
      : candles[candles.length - 1];

  const contractMarkers = useMemo(() => {
    if (!contractSymbol) return [];
    const map = new Map<string, StrategyAlert>();
    for (const a of alerts) {
      if (a.symbol === contractSymbol) {
        map.set(a.timeStr, a);
      }
    }
    return candles
      .map((b, idx) => ({ bar: b, idx, alert: map.get(b.timeStr) }))
      .filter((item) => Boolean(item.alert));
  }, [candles, alerts, contractSymbol]);

  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const axisFill = isDark ? '#94a3b8' : '#475569';
  const xTickFill = isDark ? '#64748b' : '#475569';
  const t2Color = isDark ? '#34d399' : '#059669';
  const t1Color = isDark ? '#38bdf8' : '#0284c7';
  const entryColor = isDark ? '#fbbf24' : '#b45309';
  const slColor = isDark ? '#fb7185' : '#e11d48';

  return (
    <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
            Options Premium Chart
          </span>

          {contractSymbol && (
            <div className="flex items-center gap-2">
              <span
                className={`text-xs font-mono font-semibold ${
                  activeSide === 'CE'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {contractSymbol}
              </span>
              <CopySymbolButton text={contractSymbol} label="Copy Symbol" compact />
              {strikeNumber && (
                <CopySymbolButton text={String(strikeNumber)} label={`Copy ${strikeNumber}`} compact />
              )}
              {typeof currentLiveLtp === 'number' && currentLiveLtp > 0 && (
                <span className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                  LTP ₹{currentLiveLtp.toFixed(2)}
                </span>
              )}
            </div>
          )}

          {hoveredBar && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <span className="text-slate-500 dark:text-slate-400">{hoveredBar.timeStr} IST</span>
              <span>O <strong className="text-slate-900 dark:text-slate-100 font-medium">₹{hoveredBar.open.toFixed(1)}</strong></span>
              <span>H <strong className="text-slate-900 dark:text-slate-100 font-medium">₹{hoveredBar.high.toFixed(1)}</strong></span>
              <span>L <strong className="text-slate-900 dark:text-slate-100 font-medium">₹{hoveredBar.low.toFixed(1)}</strong></span>
              <span>C <strong className={hoveredBar.close >= hoveredBar.open ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-rose-600 dark:text-rose-400 font-medium'}>₹{hoveredBar.close.toFixed(1)}</strong></span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 rounded-md">
          <button
            type="button"
            onClick={() => setManualSide('CE')}
            className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              activeSide === 'CE'
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {selectedStrikes ? `${selectedStrikes.ceStrike} CE` : 'CE Chart'}
          </button>
          <button
            type="button"
            onClick={() => setManualSide('PE')}
            className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              activeSide === 'PE'
                ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {selectedStrikes ? `${selectedStrikes.peStrike} PE` : 'PE Chart'}
          </button>
        </div>
      </div>

      {!selectedStrikes ? (
        <div className="py-12 px-6 text-center text-xs text-slate-600 dark:text-slate-400">
          Advance past the 09:16+ First Red Bar candle to lock the ₹40 CE &amp; PE contracts and plot their live option premium candles.
        </div>
      ) : (
        <div className="p-2 sm:p-4">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto select-none"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {yTicks.map((tick, i) => {
              const y = yScale(tick);
              return (
                <g key={i}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke={gridStroke}
                    strokeWidth="1"
                    strokeDasharray={i === 0 || i === yTicks.length - 1 ? undefined : '3 4'}
                  />
                  <text
                    x={width - padRight + 8}
                    y={y + 4}
                    fill={axisFill}
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    ₹{tick.toFixed(0)}
                  </text>
                </g>
              );
            })}

            {/* Entry / SL / T1 / T2 Lines */}
            {contractLevels && (
              <g>
                <line
                  x1={padLeft}
                  y1={yScale(contractLevels.t2)}
                  x2={width - padRight}
                  y2={yScale(contractLevels.t2)}
                  stroke={t2Color}
                  strokeWidth="1.1"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft + 6}
                  y={yScale(contractLevels.t2) - 4}
                  fill={t2Color}
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  T2 (1:3) ₹{contractLevels.t2.toFixed(1)}
                </text>

                <line
                  x1={padLeft}
                  y1={yScale(contractLevels.t1)}
                  x2={width - padRight}
                  y2={yScale(contractLevels.t1)}
                  stroke={t1Color}
                  strokeWidth="1.1"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft + 6}
                  y={yScale(contractLevels.t1) - 4}
                  fill={t1Color}
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  T1 (1:2) ₹{contractLevels.t1.toFixed(1)}
                </text>

                <line
                  x1={padLeft}
                  y1={yScale(contractLevels.entry)}
                  x2={width - padRight}
                  y2={yScale(contractLevels.entry)}
                  stroke={entryColor}
                  strokeWidth="1.1"
                  strokeDasharray="2 3"
                />
                <text
                  x={padLeft + 6}
                  y={yScale(contractLevels.entry) - 4}
                  fill={entryColor}
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  ENTRY ₹{contractLevels.entry.toFixed(1)}
                </text>

                <line
                  x1={padLeft}
                  y1={yScale(contractLevels.sl)}
                  x2={width - padRight}
                  y2={yScale(contractLevels.sl)}
                  stroke={slColor}
                  strokeWidth="1.15"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft + 6}
                  y={yScale(contractLevels.sl) + 11}
                  fill={slColor}
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  SL ₹{contractLevels.sl.toFixed(1)}
                </text>
              </g>
            )}

            {/* Option Candles */}
            {candles.map((bar, idx) => {
              const cx = xCenter(idx);
              const isGreen = bar.close >= bar.open;
              const bodyTop = yScale(Math.max(bar.open, bar.close));
              const bodyBottom = yScale(Math.min(bar.open, bar.close));
              const bodyH = Math.max(2, bodyBottom - bodyTop);
              const color = isGreen ? '#10b981' : '#f43f5e';
              const isLockedTime = bar.timeStr === selectedStrikes.lockedAtTime;

              return (
                <g
                  key={bar.timeStr}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onClick={() => setHoverIdx(idx)}
                  className="cursor-crosshair"
                >
                  <rect x={cx - slotW / 2} y={padTop} width={slotW} height={plotH} fill="transparent" />
                  {isLockedTime && (
                    <line
                      x1={cx}
                      y1={padTop}
                      x2={cx}
                      y2={padTop + plotH}
                      stroke="#f59e0b"
                      strokeOpacity="0.4"
                      strokeDasharray="3 3"
                    />
                  )}
                  <line
                    x1={cx}
                    y1={yScale(bar.high)}
                    x2={cx}
                    y2={yScale(bar.low)}
                    stroke={color}
                    strokeWidth="1.35"
                  />
                  <rect
                    x={cx - candleW / 2}
                    y={bodyTop}
                    width={candleW}
                    height={bodyH}
                    fill={color}
                    stroke={color}
                    strokeWidth="1"
                    rx="1"
                  />
                  {(idx % xTickStride === 0 || idx === candles.length - 1) && (
                    <text
                      x={cx}
                      y={height - 8}
                      textAnchor="middle"
                      fill={xTickFill}
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {bar.timeStr}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Trade Event Markers on Option Chart */}
            {contractMarkers.map(({ bar, idx, alert }) => {
              if (!alert) return null;
              const cx = xCenter(idx);
              const isExit = alert.category === 'EXIT';
              const isTarget = alert.category === 'TARGET';
              const isSweep = alert.category === 'SWEEP';
              const markerColor = isTarget
                ? t1Color
                : isSweep
                ? entryColor
                : isExit
                ? slColor
                : t2Color;
              const label = isTarget
                ? alert.title.includes('Target 2')
                  ? 'T2'
                  : 'T1'
                : isSweep
                ? 'SWEEP'
                : isExit
                ? 'EXIT'
                : 'BUY';
              const yPos = isExit ? yScale(bar.low) + 14 : yScale(bar.high) - 10;

              return (
                <g key={alert.id}>
                  <circle
                    cx={cx}
                    cy={isExit ? yScale(bar.low) + 4 : yScale(bar.high) - 4}
                    r="2.8"
                    fill={markerColor}
                  />
                  <text
                    x={cx}
                    y={yPos}
                    textAnchor="middle"
                    fill={markerColor}
                    fontSize="9"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {label}
                  </text>
                </g>
              );
            })}

            {hoverIdx !== null && candles[hoverIdx] && (
              <line
                x1={xCenter(hoverIdx)}
                y1={padTop}
                x2={xCenter(hoverIdx)}
                y2={padTop + plotH}
                stroke={axisFill}
                strokeWidth="1"
                strokeOpacity="0.4"
                strokeDasharray="3 3"
              />
            )}
          </svg>
        </div>
      )}
    </div>
  );
};
