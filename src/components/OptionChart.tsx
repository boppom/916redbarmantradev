import React, { useMemo, useState } from 'react';
import {
  ActivePosition,
  ClosedTrade,
  OptionCandle,
  RedBarReference,
  SelectedStrikes,
  StrategyAlert,
} from '../engine/scannerEngine';
import { CopySymbolButton } from './CopySymbolButton';
import { formatBrokerStrikeLabel } from '../utils/marketTime';

interface OptionChartProps {
  selectedStrikes: SelectedStrikes | null;
  ceCandles: OptionCandle[];
  peCandles: OptionCandle[];
  ceFiveMinCandles: OptionCandle[];
  peFiveMinCandles: OptionCandle[];
  ceRunningBar?: OptionCandle | null;
  peRunningBar?: OptionCandle | null;
  ceRedBar1m: RedBarReference | null;
  ceRedBar5m: RedBarReference | null;
  peRedBar1m: RedBarReference | null;
  peRedBar5m: RedBarReference | null;
  ceLiveLtp?: number | null;
  peLiveLtp?: number | null;
  activePosition: ActivePosition | null;
  closedTrades: ClosedTrade[];
  alerts: StrategyAlert[];
  isDark: boolean;
  realFnoOptionData?: boolean;
}

interface SingleOptionChartProps {
  side: 'CE' | 'PE';
  timeframe: '1m' | '5m';
  selectedStrikes: SelectedStrikes;
  candles: OptionCandle[];
  runningBar?: OptionCandle | null;
  activeRedBar: RedBarReference | null;
  fiveMinRedBar?: RedBarReference | null;
  currentLiveLtp?: number | null;
  activePosition: ActivePosition | null;
  closedTrades: ClosedTrade[];
  alerts: StrategyAlert[];
  isDark: boolean;
}

const toFiveMinBucket = (hhmm: string): string => {
  const [hh, mm] = hhmm.split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return hhmm;
  const bucketMin = Math.floor(mm / 5) * 5;
  return `${String(hh).padStart(2, '0')}:${String(bucketMin).padStart(2, '0')}`;
};

const SingleOptionChart: React.FC<SingleOptionChartProps> = ({
  side,
  timeframe,
  selectedStrikes,
  candles,
  runningBar = null,
  activeRedBar,
  fiveMinRedBar = null,
  currentLiveLtp,
  activePosition,
  closedTrades,
  alerts,
  isDark,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const displayCandles = useMemo(() => {
    if (!runningBar) return candles;
    const prev = candles[candles.length - 1];
    if (timeframe === '1m') {
      if (candles.some((b) => b.timeStr === runningBar.timeStr)) return candles;
      return [
        ...candles,
        {
          ...runningBar,
          isClosed: false,
          sma30: runningBar.sma30 ?? prev?.sma30,
          sma31: runningBar.sma31 ?? prev?.sma31,
        },
      ];
    }
    const bucket = toFiveMinBucket(runningBar.timeStr);
    const next = [...candles];
    const idx = next.findIndex((b) => b.timeStr === bucket);
    if (idx !== -1) {
      const target = next[idx];
      next[idx] = {
        ...target,
        high: Math.max(target.high, runningBar.high),
        low: Math.min(target.low, runningBar.low),
        close: runningBar.close,
        isClosed: false,
      };
    } else {
      next.push({
        ...runningBar,
        timeStr: bucket,
        isClosed: false,
        sma30: runningBar.sma30 ?? prev?.sma30,
        sma31: runningBar.sma31 ?? prev?.sma31,
      });
    }
    return next;
  }, [candles, timeframe, runningBar]);

  const contractSymbol = side === 'CE' ? selectedStrikes.ceSymbol : selectedStrikes.peSymbol;
  const strikeNumber = side === 'CE' ? selectedStrikes.ceStrike : selectedStrikes.peStrike;
  const lockRefLtp = side === 'CE' ? selectedStrikes.ceEntryScanLtp : selectedStrikes.peEntryScanLtp;

  // Find latest entry/SL/1:1/T1/T2 levels for this option contract
  const contractLevels = useMemo(() => {
    if (activePosition && activePosition.symbol === contractSymbol) {
      return {
        entry: activePosition.entryPrice,
        sl: activePosition.stopLoss,
        r1: Math.round((activePosition.entryPrice + activePosition.riskPts) * 100) / 100,
        t1: activePosition.target1,
        t2: activePosition.target2,
        entryTime: activePosition.entryTime,
      };
    }
    const matchingTrade = [...closedTrades]
      .reverse()
      .find((t) => t.symbol === contractSymbol);
    if (matchingTrade) {
      const riskPts = Math.max(1, (matchingTrade.target1 - matchingTrade.entryPrice) / 2);
      return {
        entry: matchingTrade.entryPrice,
        sl: matchingTrade.stopLoss,
        r1: Math.round((matchingTrade.entryPrice + riskPts) * 100) / 100,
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
  const padTop = 24;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minP, maxP } = useMemo(() => {
    const prices: number[] = [];
    for (const b of displayCandles) {
      prices.push(b.high, b.low);
      if (typeof b.sma30 === 'number') prices.push(b.sma30);
      if (typeof b.sma31 === 'number') prices.push(b.sma31);
    }
    if (fiveMinRedBar) {
      prices.push(fiveMinRedBar.high, fiveMinRedBar.low);
    }
    if (activeRedBar) {
      prices.push(activeRedBar.high, activeRedBar.low);
    }
    if (contractLevels) {
      prices.push(
        contractLevels.sl,
        contractLevels.entry,
        contractLevels.r1,
        contractLevels.t1,
        contractLevels.t2
      );
    }
    if (prices.length === 0) return { minP: 15, maxP: 65 };
    const rawMin = Math.min(...prices);
    const rawMax = Math.max(...prices);
    const span = Math.max(10, rawMax - rawMin);
    return {
      minP: Math.max(0, rawMin - span * 0.12),
      maxP: rawMax + span * 0.12,
    };
  }, [displayCandles, activeRedBar, fiveMinRedBar, contractLevels]);

  const yScale = (price: number) => {
    const ratio = (price - minP) / (maxP - minP || 1);
    return padTop + plotH - ratio * plotH;
  };

  const totalSlots =
    timeframe === '1m' ? Math.max(31, displayCandles.length) : Math.max(7, displayCandles.length);
  const slotW = plotW / totalSlots;
  const candleW = Math.max(2, Math.min(22, slotW * 0.62));
  const xTickStride =
    timeframe === '1m'
      ? Math.max(5, Math.ceil(displayCandles.length / 8))
      : Math.max(1, Math.ceil(displayCandles.length / 8));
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
    hoverIdx !== null && displayCandles[hoverIdx]
      ? displayCandles[hoverIdx]
      : displayCandles[displayCandles.length - 1];

  const contractMarkers = useMemo(() => {
    const byBarKey = new Map<string, StrategyAlert[]>();
    for (const a of alerts) {
      if (a.symbol === contractSymbol) {
        const key = timeframe === '1m' ? a.timeStr : toFiveMinBucket(a.timeStr);
        const list = byBarKey.get(key) ?? [];
        list.push(a);
        byBarKey.set(key, list);
      }
    }
    const markers: Array<{ bar: OptionCandle; idx: number; alert: StrategyAlert; slotIdx: number }> = [];
    displayCandles.forEach((b, idx) => {
      const list = byBarKey.get(b.timeStr);
      if (!list) return;
      list.forEach((alert, slotIdx) => {
        markers.push({ bar: b, idx, alert, slotIdx });
      });
    });
    return markers;
  }, [displayCandles, alerts, contractSymbol, timeframe]);

  // SMA 30 & 31 Trend-Hold Cloud segments (identical polarity rule to SpotChart: Green >= , Red <)
  const cloudSegments = useMemo(() => {
    const pts: Array<{ x: number; y30: number; y31: number; diff: number }> = [];
    displayCandles.forEach((b, idx) => {
      if (typeof b.sma30 === 'number' && typeof b.sma31 === 'number') {
        pts.push({
          x: xCenter(idx),
          y30: yScale(b.sma30),
          y31: yScale(b.sma31),
          diff: b.sma30 - b.sma31,
        });
      }
    });
    if (pts.length < 2) return [];
    const segs: Array<{
      key: string;
      polygon: string;
      line30: string;
      line31: string;
      bullish: boolean;
    }> = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const crosses = (a.diff > 0 && b.diff < 0) || (a.diff < 0 && b.diff > 0);
      if (crosses) {
        const denom = Math.abs(a.diff) + Math.abs(b.diff) || 1;
        const t = Math.abs(a.diff) / denom;
        const xc = a.x + (b.x - a.x) * t;
        const yc = a.y30 + (b.y30 - a.y30) * t;
        segs.push({
          key: `opt-seg-${i}-a`,
          polygon: `${a.x.toFixed(1)},${a.y30.toFixed(1)} ${xc.toFixed(1)},${yc.toFixed(1)} ${a.x.toFixed(1)},${a.y31.toFixed(1)}`,
          line30: `M${a.x.toFixed(1)},${a.y30.toFixed(1)} L${xc.toFixed(1)},${yc.toFixed(1)}`,
          line31: `M${a.x.toFixed(1)},${a.y31.toFixed(1)} L${xc.toFixed(1)},${yc.toFixed(1)}`,
          bullish: a.diff >= 0,
        });
        segs.push({
          key: `opt-seg-${i}-b`,
          polygon: `${xc.toFixed(1)},${yc.toFixed(1)} ${b.x.toFixed(1)},${b.y30.toFixed(1)} ${b.x.toFixed(1)},${b.y31.toFixed(1)}`,
          line30: `M${xc.toFixed(1)},${yc.toFixed(1)} L${b.x.toFixed(1)},${b.y30.toFixed(1)}`,
          line31: `M${xc.toFixed(1)},${yc.toFixed(1)} L${b.x.toFixed(1)},${b.y31.toFixed(1)}`,
          bullish: b.diff >= 0,
        });
      } else {
        const bullish = Math.abs(a.diff) > 0 ? a.diff >= 0 : b.diff >= 0;
        segs.push({
          key: `opt-seg-${i}`,
          polygon: `${a.x.toFixed(1)},${a.y30.toFixed(1)} ${b.x.toFixed(1)},${b.y30.toFixed(1)} ${b.x.toFixed(1)},${b.y31.toFixed(1)} ${a.x.toFixed(1)},${a.y31.toFixed(1)}`,
          line30: `M${a.x.toFixed(1)},${a.y30.toFixed(1)} L${b.x.toFixed(1)},${b.y30.toFixed(1)}`,
          line31: `M${a.x.toFixed(1)},${a.y31.toFixed(1)} L${b.x.toFixed(1)},${b.y31.toFixed(1)}`,
          bullish,
        });
      }
    }
    return segs;
  }, [displayCandles, minP, maxP, slotW]);

  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const axisFill = isDark ? '#94a3b8' : '#475569';
  const xTickFill = isDark ? '#64748b' : '#475569';
  const t2Color = isDark ? '#34d399' : '#059669';
  const t1Color = isDark ? '#38bdf8' : '#0284c7';
  const r1Color = isDark ? '#a78bfa' : '#7c3aed';
  const entryColor = isDark ? '#fbbf24' : '#b45309';
  const slColor = isDark ? '#fb7185' : '#e11d48';
  const rbHighColor = isDark ? '#34d399' : '#059669';
  const rbMidColor = isDark ? '#fbbf24' : '#b45309';
  const rbLowColor = isDark ? '#fb7185' : '#e11d48';
  const hatchPatternId = `ignoredHatchOpt-${side}`;

  const formatPctFromEntry = (price: number) => {
    if (!contractLevels || contractLevels.entry <= 0) return '';
    const pct = ((price - contractLevels.entry) / contractLevels.entry) * 100;
    return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
  };

  const liveChangePct =
    contractLevels && typeof currentLiveLtp === 'number' && currentLiveLtp > 0 && contractLevels.entry > 0
      ? ((currentLiveLtp - contractLevels.entry) / contractLevels.entry) * 100
      : null;

  return (
    <div className="border-t border-slate-200 dark:border-slate-800/80 first:border-t-0">
      {/* Contract & Red Bar Sub-Header */}
      <div className="px-3 sm:px-4 py-2.5 bg-slate-50/70 dark:bg-[#0d131f] border-b border-slate-200/80 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
              side === 'CE'
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
            }`}
          >
            {side}
          </span>
          {activePosition && activePosition.symbol === contractSymbol && (
            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-400 text-slate-950">
              ACTIVE
            </span>
          )}
          <span
            className={`text-xs font-semibold truncate ${
              side === 'CE'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
            title={contractSymbol}
          >
            {formatBrokerStrikeLabel(contractSymbol)}
          </span>
          <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
            ({contractSymbol})
          </span>
          <CopySymbolButton text={contractSymbol} label="Copy" compact />
          <CopySymbolButton text={String(strikeNumber)} label={`${strikeNumber}`} compact />
          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Lock ₹{lockRefLtp.toFixed(1)}
          </span>
          {typeof currentLiveLtp === 'number' && currentLiveLtp > 0 && (
            <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              LTP ₹{currentLiveLtp.toFixed(2)}
              {liveChangePct !== null && (
                <span
                  className={`ml-1.5 ${
                    liveChangePct >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  ({liveChangePct >= 0 ? '+' : ''}
                  {liveChangePct.toFixed(1)}%)
                </span>
              )}
            </span>
          )}
        </div>

        {/* Option First Red Bar Summary (5m execution trigger + 1m observation) */}
        <div className="text-[11px] font-mono tabular-nums">
          {fiveMinRedBar ? (
            <span className="text-amber-700 dark:text-amber-300 font-medium">
              5m 1st RB ({fiveMinRedBar.barTime}): H ₹{fiveMinRedBar.high.toFixed(1)} · M ₹
              {fiveMinRedBar.mid.toFixed(1)} · L ₹{fiveMinRedBar.low.toFixed(1)}
              {activeRedBar ? (
                <span className="ml-2 text-sky-700 dark:text-cyan-300">
                  | 1m Obs ({activeRedBar.barTime}): H ₹{activeRedBar.high.toFixed(1)}
                </span>
              ) : null}
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              {activeRedBar
                ? `5m 1st RB: Scanning 09:20+ · 1m Obs (${activeRedBar.barTime}): H ₹${activeRedBar.high.toFixed(1)}`
                : '5m 1st RB: Scanning 09:20+ · 1m Obs: 09:16+...'}
            </span>
          )}
        </div>
      </div>

      {/* OHLC + SMA 30/31 Cloud Readout Row */}
      {hoveredBar && (
        <div className="px-3 sm:px-4 pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
          <span className="text-slate-500 dark:text-slate-400">{hoveredBar.timeStr} IST</span>
          <span>
            O <strong className="text-slate-900 dark:text-slate-100 font-medium">₹{hoveredBar.open.toFixed(1)}</strong>
          </span>
          <span>
            H <strong className="text-slate-900 dark:text-slate-100 font-medium">₹{hoveredBar.high.toFixed(1)}</strong>
          </span>
          <span>
            L <strong className="text-slate-900 dark:text-slate-100 font-medium">₹{hoveredBar.low.toFixed(1)}</strong>
          </span>
          <span>
            C{' '}
            <strong
              className={
                hoveredBar.close >= hoveredBar.open
                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                  : 'text-rose-600 dark:text-rose-400 font-medium'
              }
            >
              ₹{hoveredBar.close.toFixed(1)}
            </strong>
          </span>
          {typeof hoveredBar.sma30 === 'number' && typeof hoveredBar.sma31 === 'number' && (
            <>
              <span className="text-slate-400">|</span>
              <span>
                SMA30 <strong className="font-medium text-slate-900 dark:text-slate-100">₹{hoveredBar.sma30.toFixed(2)}</strong>
              </span>
              <span>
                SMA31 <strong className="font-medium text-slate-900 dark:text-slate-100">₹{hoveredBar.sma31.toFixed(2)}</strong>
              </span>
              <span
                className={`text-[10px] font-sans font-bold uppercase px-1.5 py-0.5 rounded ${
                  hoveredBar.sma30 >= hoveredBar.sma31
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                }`}
              >
                {hoveredBar.sma30 >= hoveredBar.sma31 ? 'BULL GREEN' : 'BEAR RED'}
              </span>
            </>
          )}
        </div>
      )}

      <div className="p-2 sm:p-4 pt-1 sm:pt-2">
        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full min-w-[580px] sm:min-w-0 h-auto select-none touch-pan-x"
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <pattern
                id={hatchPatternId}
                width="6"
                height="6"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <line x1="0" y1="0" x2="0" y2="6" stroke="#64748b" strokeWidth="1.5" strokeOpacity="0.45" />
              </pattern>
            </defs>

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
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    ₹{tick.toFixed(0)}
                  </text>
                </g>
              );
            })}

            {/* Primary 5-Min Option Red Bar Box (Entry requires candle CLOSE strictly above High; Sweep above Mid) */}
            {fiveMinRedBar && (
              <g>
                <rect
                  x={padLeft}
                  y={yScale(fiveMinRedBar.high)}
                  width={plotW}
                  height={Math.max(2, yScale(fiveMinRedBar.low) - yScale(fiveMinRedBar.high))}
                  fill="#f59e0b"
                  fillOpacity={isDark ? '0.07' : '0.11'}
                />
                <line
                  x1={padLeft}
                  y1={yScale(fiveMinRedBar.high)}
                  x2={width - padRight}
                  y2={yScale(fiveMinRedBar.high)}
                  stroke={rbHighColor}
                  strokeWidth="1.25"
                  strokeDasharray="5 4"
                />
                <text
                  x={width - padRight - 6}
                  y={yScale(fiveMinRedBar.high) - 4}
                  textAnchor="end"
                  fill={rbHighColor}
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  5m RB CLOSE&gt; ₹{fiveMinRedBar.high.toFixed(1)}
                </text>

                <line
                  x1={padLeft}
                  y1={yScale(fiveMinRedBar.mid)}
                  x2={width - padRight}
                  y2={yScale(fiveMinRedBar.mid)}
                  stroke={rbMidColor}
                  strokeWidth="1"
                  strokeDasharray="2 3"
                />
                <text
                  x={width - padRight - 6}
                  y={yScale(fiveMinRedBar.mid) - 4}
                  textAnchor="end"
                  fill={rbMidColor}
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  5m MID ₹{fiveMinRedBar.mid.toFixed(1)}
                </text>

                <line
                  x1={padLeft}
                  y1={yScale(fiveMinRedBar.low)}
                  x2={width - padRight}
                  y2={yScale(fiveMinRedBar.low)}
                  stroke={rbLowColor}
                  strokeWidth="1.2"
                  strokeDasharray="5 4"
                />
                <text
                  x={width - padRight - 6}
                  y={yScale(fiveMinRedBar.low) + 12}
                  textAnchor="end"
                  fill={rbLowColor}
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  5m RB LOW ₹{fiveMinRedBar.low.toFixed(1)}
                </text>
              </g>
            )}

            {/* Secondary 1-Min Option Red Bar Observation Reference (1m view only) */}
            {timeframe === '1m' && activeRedBar && (() => {
              const rb1HighColor = isDark ? '#22d3ee' : '#0284c7';
              const labelX = padLeft + plotW * 0.5;
              return (
                <g>
                  <line
                    x1={padLeft}
                    y1={yScale(activeRedBar.high)}
                    x2={width - padRight}
                    y2={yScale(activeRedBar.high)}
                    stroke={rb1HighColor}
                    strokeWidth="1.05"
                    strokeDasharray="7 4"
                    strokeOpacity="0.8"
                  />
                  <text
                    x={labelX}
                    y={yScale(activeRedBar.high) - 4}
                    textAnchor="middle"
                    fill={rb1HighColor}
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    1m OBS H ₹{activeRedBar.high.toFixed(1)}
                  </text>
                </g>
              );
            })()}

            {/* SMA 30 & 31 Trend-Hold Cloud on both CE & PE (1m & 5m) */}
            {cloudSegments.length > 0 && (
              <g>
                {cloudSegments.map((seg) => {
                  const cloudFill = seg.bullish ? '#10b981' : '#f43f5e';
                  const line30Color = seg.bullish
                    ? isDark
                      ? '#34d399'
                      : '#059669'
                    : isDark
                    ? '#fb7185'
                    : '#e11d48';
                  const line31Color = seg.bullish ? '#10b981' : '#f43f5e';
                  return (
                    <g key={seg.key}>
                      <polygon
                        points={seg.polygon}
                        fill={cloudFill}
                        fillOpacity={isDark ? '0.24' : '0.18'}
                      />
                      <path
                        d={seg.line30}
                        fill="none"
                        stroke={line30Color}
                        strokeWidth="1.4"
                        strokeOpacity="0.9"
                      />
                      <path
                        d={seg.line31}
                        fill="none"
                        stroke={line31Color}
                        strokeWidth="1.1"
                        strokeOpacity="0.75"
                      />
                    </g>
                  );
                })}
              </g>
            )}

            {/* Entry / SL / 1:1 / T1 / T2 Lines */}
            {contractLevels && (
              <g>
                <line
                  x1={padLeft}
                  y1={yScale(contractLevels.t2)}
                  x2={width - padRight}
                  y2={yScale(contractLevels.t2)}
                  stroke={t2Color}
                  strokeWidth="1.15"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft + 6}
                  y={yScale(contractLevels.t2) - 4}
                  fill={t2Color}
                  fontSize="10.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  T2 (1:3) ₹{contractLevels.t2.toFixed(1)} ({formatPctFromEntry(contractLevels.t2)})
                </text>

                <line
                  x1={padLeft}
                  y1={yScale(contractLevels.t1)}
                  x2={width - padRight}
                  y2={yScale(contractLevels.t1)}
                  stroke={t1Color}
                  strokeWidth="1.15"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft + 6}
                  y={yScale(contractLevels.t1) - 4}
                  fill={t1Color}
                  fontSize="10.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  T1 (1:2) ₹{contractLevels.t1.toFixed(1)} ({formatPctFromEntry(contractLevels.t1)})
                </text>

                <line
                  x1={padLeft}
                  y1={yScale(contractLevels.r1)}
                  x2={width - padRight}
                  y2={yScale(contractLevels.r1)}
                  stroke={r1Color}
                  strokeWidth="1.05"
                  strokeDasharray="3 4"
                />
                <text
                  x={padLeft + 6}
                  y={yScale(contractLevels.r1) - 4}
                  fill={r1Color}
                  fontSize="10.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  1:1 ₹{contractLevels.r1.toFixed(1)} ({formatPctFromEntry(contractLevels.r1)} · Info)
                </text>

                <line
                  x1={padLeft}
                  y1={yScale(contractLevels.entry)}
                  x2={width - padRight}
                  y2={yScale(contractLevels.entry)}
                  stroke={entryColor}
                  strokeWidth="1.15"
                  strokeDasharray="2 3"
                />
                <text
                  x={padLeft + 6}
                  y={yScale(contractLevels.entry) - 4}
                  fill={entryColor}
                  fontSize="10.5"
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
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft + 6}
                  y={yScale(contractLevels.sl) + 12}
                  fill={slColor}
                  fontSize="10.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  SL ₹{contractLevels.sl.toFixed(1)} ({formatPctFromEntry(contractLevels.sl)})
                </text>
              </g>
            )}

            {/* Option Candles */}
            {displayCandles.map((bar, idx) => {
              const cx = xCenter(idx);
              const isGreen = bar.close >= bar.open;
              const isIgnored0915 = bar.timeStr === '09:15';
              // Mark ONLY the single 1st Red Bar candle post-09:15 (never mark all red bars or all 5 candles in a 5m bucket)
              const isLockedRedBar =
                !isIgnored0915 &&
                timeframe === '5m' &&
                fiveMinRedBar !== null &&
                fiveMinRedBar.barTime === bar.timeStr;
              const isLocked1mRedBar =
                !isIgnored0915 &&
                timeframe === '1m' &&
                activeRedBar !== null &&
                activeRedBar.barTime === bar.timeStr;
              const isClosed = bar.isClosed !== false;
              const bodyTop = yScale(Math.max(bar.open, bar.close));
              const bodyBottom = yScale(Math.min(bar.open, bar.close));
              const bodyH = Math.max(2, bodyBottom - bodyTop);
              const wickTop = yScale(bar.high);
              const wickBottom = yScale(bar.low);
              const color = isIgnored0915 ? '#64748b' : isGreen ? '#10b981' : '#f43f5e';
              const fillColor = isIgnored0915
                ? `url(#${hatchPatternId})`
                : isClosed
                ? color
                : 'transparent';
              const isLockedTime =
                timeframe === '1m'
                  ? bar.timeStr === selectedStrikes.lockedAtTime
                  : bar.timeStr === toFiveMinBucket(selectedStrikes.lockedAtTime);

              return (
                <g
                  key={bar.timeStr}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onTouchStart={() => setHoverIdx(idx)}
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
                      strokeOpacity="0.35"
                      strokeDasharray="3 3"
                    />
                  )}

                  {/* Single 1st 5-Min Red Bar (post-09:15 ignored) Primary Highlight Column */}
                  {isLockedRedBar && (
                    <rect
                      x={cx - candleW / 2 - 3}
                      y={wickTop - 4}
                      width={candleW + 6}
                      height={Math.max(8, wickBottom - wickTop + 8)}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="1.35"
                      rx="2"
                    />
                  )}

                  {/* Single 1st 1-Min Red Bar Observation Highlight Column (post-09:15 ignored) */}
                  {isLocked1mRedBar && (
                    <rect
                      x={cx - candleW / 2 - 4}
                      y={wickTop - 5}
                      width={candleW + 8}
                      height={Math.max(10, wickBottom - wickTop + 10)}
                      fill="none"
                      stroke={isDark ? '#22d3ee' : '#0284c7'}
                      strokeWidth="1.35"
                      strokeDasharray="4 2"
                      rx="2"
                    />
                  )}

                  <line
                    x1={cx}
                    y1={wickTop}
                    x2={cx}
                    y2={wickBottom}
                    stroke={color}
                    strokeWidth="1.35"
                  />
                  <rect
                    x={cx - candleW / 2}
                    y={bodyTop}
                    width={candleW}
                    height={bodyH}
                    fill={fillColor}
                    stroke={color}
                    strokeWidth={isClosed ? '1' : '1.35'}
                    strokeDasharray={isClosed ? undefined : '2 2'}
                    rx="1"
                  />

                  {isIgnored0915 && (
                    <text
                      x={cx}
                      y={wickTop - 6}
                      textAnchor="middle"
                      fill={axisFill}
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      IGNORED
                    </text>
                  )}

                  {isLockedRedBar && (
                    <text
                      x={cx}
                      y={wickTop - 8}
                      textAnchor="middle"
                      fill={rbMidColor}
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      1st RB
                    </text>
                  )}

                  {isLocked1mRedBar && (
                    <text
                      x={cx}
                      y={wickTop - 9}
                      textAnchor="middle"
                      fill={isDark ? '#22d3ee' : '#0284c7'}
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      1st RB
                    </text>
                  )}

                  {!isClosed && (
                    <text
                      x={cx}
                      y={wickTop - 6}
                      textAnchor="middle"
                      fill={rbMidColor}
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      LIVE
                    </text>
                  )}

                  {(idx % xTickStride === 0 || idx === displayCandles.length - 1) && (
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
            {contractMarkers.map(({ bar, idx, alert, slotIdx }) => {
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
              const stackOffset = slotIdx * 10;
              const yPos = isExit
                ? yScale(bar.low) + 14 + stackOffset
                : yScale(bar.high) - 10 - stackOffset;

              return (
                <g key={`${alert.id}-${slotIdx}`}>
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

            {hoverIdx !== null && displayCandles[hoverIdx] && (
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
      </div>
    </div>
  );
};

export const OptionChart: React.FC<OptionChartProps> = ({
  selectedStrikes,
  ceCandles,
  peCandles,
  ceFiveMinCandles,
  peFiveMinCandles,
  ceRunningBar = null,
  peRunningBar = null,
  ceRedBar1m,
  ceRedBar5m,
  peRedBar1m,
  peRedBar5m,
  ceLiveLtp,
  peLiveLtp,
  activePosition,
  closedTrades,
  alerts,
  isDark,
  realFnoOptionData = false,
}) => {
  const [viewMode, setViewMode] = useState<'BOTH' | 'CE' | 'PE'>('BOTH');
  const [timeframe, setTimeframe] = useState<'1m' | '5m'>('5m');

  const ceBars = timeframe === '1m' ? ceCandles : ceFiveMinCandles;
  const peBars = timeframe === '1m' ? peCandles : peFiveMinCandles;
  // Always display the 1m Red Bar range on both 1m and 5m Filter for clear observation
  const ceRedBar = ceRedBar1m;
  const peRedBar = peRedBar1m;

  return (
    <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg overflow-hidden">
      {/* Options Chart Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 px-3 sm:px-4 py-3 border-b border-slate-200 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
            Options Premium Charts (₹30–₹50 Band)
          </span>
          <span
            className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded ${
              realFnoOptionData
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            {realFnoOptionData ? 'Real NSE F&O 1m' : 'BS Estimate'}
          </span>
          <span className="text-xs text-slate-600 dark:text-slate-400 hidden sm:inline">
            {timeframe === '5m'
              ? '5m Execution (1st RB Close · SMA-30/31 Cloud)'
              : '1m Observation Only · SMA-30/31 Cloud'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* 5m Execution / 1m Observation Timeframe Toggle */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 rounded-md flex-1 sm:flex-initial">
            <button
              type="button"
              onClick={() => setTimeframe('5m')}
              className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 sm:py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                timeframe === '5m'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100 dark:shadow-none'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              5m Execution
            </button>
            <button
              type="button"
              onClick={() => setTimeframe('1m')}
              className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 sm:py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                timeframe === '1m'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100 dark:shadow-none'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              1m Observe
            </button>
          </div>

          {/* Both / CE / PE Selector */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 rounded-md flex-1 sm:flex-initial">
            <button
              type="button"
              onClick={() => setViewMode('BOTH')}
              className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 sm:py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'BOTH'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100 dark:shadow-none'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Both
            </button>
            <button
              type="button"
              onClick={() => setViewMode('CE')}
              className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 sm:py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'CE'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {selectedStrikes ? `${selectedStrikes.ceStrike} CE` : 'CE'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('PE')}
              className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 sm:py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'PE'
                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {selectedStrikes ? `${selectedStrikes.peStrike} PE` : 'PE'}
            </button>
          </div>
        </div>
      </div>

      {!selectedStrikes ? (
        <div className="py-10 px-4 sm:px-6 text-center text-xs text-slate-600 dark:text-slate-400">
          Advance past the 1st 5-minute Red Bar (09:20+) to load preview ₹30–₹50 CE &amp; PE contracts (re-locked dynamically on 5m entry).
        </div>
      ) : (
        <div>
          {((viewMode === 'BOTH'
            ? (activePosition?.side === 'PE' ? (['PE', 'CE'] as const) : (['CE', 'PE'] as const))
            : ([viewMode] as const))
          ).map((chartSide) =>
            chartSide === 'CE' ? (
              <SingleOptionChart
                key="CE"
                side="CE"
                timeframe={timeframe}
                selectedStrikes={selectedStrikes}
                candles={ceBars}
                runningBar={ceRunningBar}
                activeRedBar={ceRedBar}
                fiveMinRedBar={ceRedBar5m}
                currentLiveLtp={ceLiveLtp}
                activePosition={activePosition}
                closedTrades={closedTrades}
                alerts={alerts}
                isDark={isDark}
              />
            ) : (
              <SingleOptionChart
                key="PE"
                side="PE"
                timeframe={timeframe}
                selectedStrikes={selectedStrikes}
                candles={peBars}
                runningBar={peRunningBar}
                activeRedBar={peRedBar}
                fiveMinRedBar={peRedBar5m}
                currentLiveLtp={peLiveLtp}
                activePosition={activePosition}
                closedTrades={closedTrades}
                alerts={alerts}
                isDark={isDark}
              />
            )
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2 border-t border-slate-200 dark:border-slate-800/60 text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>09:15: Hatched / Ignored</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-700 dark:text-amber-300">
                Amber Box: 1st 5m Opt RB Only (Post 09:15 Ignored)
              </span>
              <span aria-hidden="true">·</span>
              <span>
                SMA-30/31 Cloud:{' '}
                <strong className="text-emerald-700 dark:text-emerald-400 font-medium">Green Bullish</strong>
                {' / '}
                <strong className="text-rose-600 dark:text-rose-400 font-medium">Red Bearish</strong>
              </span>
            </div>
            <span className="font-mono tabular-nums text-slate-500">
              <span className="sm:hidden">Swipe chart ↔ · </span>5m Close Required · 1m: Observation
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
