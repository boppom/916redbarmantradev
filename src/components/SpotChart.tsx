import React, { useMemo, useState } from 'react';
import {
  Candle,
  FiveMinCandle,
  RedBarReference,
  StrategyAlert,
} from '../engine/scannerEngine';

export interface RunningBarPreview {
  timeStr: string;
  open: number;
  high: number;
  low: number;
  close: number;
  tickTimeIst: string;
}

interface SpotChartProps {
  candles1m: Candle[];
  candles5m: FiveMinCandle[];
  redBar1m: RedBarReference | null;
  redBar5m: RedBarReference | null;
  alerts: StrategyAlert[];
  timeframe: '1m' | '5m';
  onTimeframeChange: (tf: '1m' | '5m') => void;
  isDark: boolean;
  runningBar?: RunningBarPreview | null;
}

export const SpotChart: React.FC<SpotChartProps> = ({
  candles1m,
  candles5m,
  redBar1m,
  redBar5m,
  alerts,
  timeframe,
  onTimeframeChange,
  isDark,
  runningBar = null,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 920;
  const height = 400;
  const padLeft = 16;
  const padRight = 68;
  const padTop = 24;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const toFiveMinBucket = (hhmm: string): string => {
    const [hh, mm] = hhmm.split(':').map(Number);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return hhmm;
    const bucketMin = Math.floor(mm / 5) * 5;
    return `${String(hh).padStart(2, '0')}:${String(bucketMin).padStart(2, '0')}`;
  };

  const activeBars = useMemo(() => {
    if (timeframe === '1m') {
      const base = candles1m.map((c) => ({
        timeStr: c.timeStr,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
        sma30: c.sma30 as number | null,
        sma31: c.sma31 as number | null,
        atr14: typeof c.atr14 === 'number' ? c.atr14 : null,
        adx14: typeof c.adx14 === 'number' ? c.adx14 : null,
        plusDi14: typeof c.plusDi14 === 'number' ? c.plusDi14 : null,
        minusDi14: typeof c.minusDi14 === 'number' ? c.minusDi14 : null,
        chop14: typeof c.chop14 === 'number' ? c.chop14 : null,
        isClosed: c.isClosed,
      }));
      if (runningBar && !base.some((b) => b.timeStr === runningBar.timeStr)) {
        const prev = base[base.length - 1];
        base.push({
          timeStr: runningBar.timeStr,
          open: runningBar.open,
          high: runningBar.high,
          low: runningBar.low,
          close: runningBar.close,
          volume: 0,
          sma30: prev?.sma30 ?? null,
          sma31: prev?.sma31 ?? null,
          atr14: prev?.atr14 ?? null,
          adx14: prev?.adx14 ?? null,
          plusDi14: prev?.plusDi14 ?? null,
          minusDi14: prev?.minusDi14 ?? null,
          chop14: prev?.chop14 ?? null,
          isClosed: false,
        });
      }
      return base;
    }

    const base5m = candles5m.map((c) => ({
      timeStr: c.timeStr,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
      sma30: c.sma30 as number | null,
      sma31: c.sma31 as number | null,
      atr14: typeof c.atr14 === 'number' ? c.atr14 : null,
      adx14: typeof c.adx14 === 'number' ? c.adx14 : null,
      plusDi14: typeof c.plusDi14 === 'number' ? c.plusDi14 : null,
      minusDi14: typeof c.minusDi14 === 'number' ? c.minusDi14 : null,
      chop14: typeof c.chop14 === 'number' ? c.chop14 : null,
      isClosed: c.isClosed,
    }));
    if (runningBar) {
      const bucket = toFiveMinBucket(runningBar.timeStr);
      const existingIdx = base5m.findIndex((b) => b.timeStr === bucket);
      const lastBar = base5m[base5m.length - 1];
      if (existingIdx !== -1) {
        const target = base5m[existingIdx];
        base5m[existingIdx] = {
          ...target,
          high: Math.max(target.high, runningBar.high),
          low: Math.min(target.low, runningBar.low),
          close: runningBar.close,
          isClosed: false,
        };
      } else {
        base5m.push({
          timeStr: bucket,
          open: runningBar.open,
          high: runningBar.high,
          low: runningBar.low,
          close: runningBar.close,
          volume: 0,
          sma30: lastBar?.sma30 ?? null,
          sma31: lastBar?.sma31 ?? null,
          atr14: lastBar?.atr14 ?? null,
          adx14: lastBar?.adx14 ?? null,
          plusDi14: lastBar?.plusDi14 ?? null,
          minusDi14: lastBar?.minusDi14 ?? null,
          chop14: lastBar?.chop14 ?? null,
          isClosed: false,
        });
      }
    }
    return base5m;
  }, [candles1m, candles5m, timeframe, runningBar]);

  // Primary Entry/Exit box is the 5-Min First Red Bar (09:20+); 1-Min Red Bar is shown strictly for confirmation
  const activeRedBar = redBar5m;

  const { minP, maxP } = useMemo(() => {
    const prices: number[] = [];
    for (const b of activeBars) {
      prices.push(b.high, b.low);
      if (b.sma30 !== null) prices.push(b.sma30);
      if (b.sma31 !== null) prices.push(b.sma31);
    }
    if (activeRedBar) {
      prices.push(activeRedBar.high, activeRedBar.low);
    }
    if (redBar1m) {
      prices.push(redBar1m.high, redBar1m.low);
    }
    if (prices.length === 0) return { minP: 25880, maxP: 26080 };
    const rawMin = Math.min(...prices);
    const rawMax = Math.max(...prices);
    const span = Math.max(20, rawMax - rawMin);
    return {
      minP: rawMin - span * 0.09,
      maxP: rawMax + span * 0.09,
    };
  }, [activeBars, activeRedBar, redBar5m, timeframe]);

  const yScale = (price: number) => {
    const ratio = (price - minP) / (maxP - minP || 1);
    return padTop + plotH - ratio * plotH;
  };

  const totalSlots = timeframe === '1m' ? Math.max(31, activeBars.length) : Math.max(7, activeBars.length);
  const slotW = plotW / totalSlots;
  const candleW = Math.max(2, Math.min(24, slotW * 0.62));
  const xTickStride = timeframe === '1m' ? Math.max(5, Math.ceil(activeBars.length / 8)) : Math.max(1, Math.ceil(activeBars.length / 8));

  const xCenter = (idx: number) => padLeft + idx * slotW + slotW / 2;

  const yTicks = useMemo(() => {
    const steps = 6;
    const arr: number[] = [];
    for (let i = 0; i <= steps; i++) {
      arr.push(minP + ((maxP - minP) * i) / steps);
    }
    return arr;
  }, [minP, maxP]);

  // SMA 30 & SMA 31 trend-colored cloud segments on both 1m and 5m (Green when SMA30 >= SMA31, Red when SMA30 < SMA31)
  const cloudSegments = useMemo(() => {
    if (activeBars.length < 2) return [];
    const pts: Array<{
      x: number;
      y30: number;
      y31: number;
      diff: number;
    }> = [];
    activeBars.forEach((b, idx) => {
      if (b.sma30 !== null && b.sma31 !== null) {
        pts.push({
          x: xCenter(idx),
          y30: yScale(b.sma30),
          y31: yScale(b.sma31),
          diff: b.sma30 - b.sma31,
        });
      }
    });
    if (pts.length < 2) return [];

    const segments: Array<{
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
        segments.push({
          key: `seg-${i}-a`,
          polygon: `${a.x.toFixed(1)},${a.y30.toFixed(1)} ${xc.toFixed(1)},${yc.toFixed(1)} ${a.x.toFixed(1)},${a.y31.toFixed(1)}`,
          line30: `M${a.x.toFixed(1)},${a.y30.toFixed(1)} L${xc.toFixed(1)},${yc.toFixed(1)}`,
          line31: `M${a.x.toFixed(1)},${a.y31.toFixed(1)} L${xc.toFixed(1)},${yc.toFixed(1)}`,
          bullish: a.diff >= 0,
        });
        segments.push({
          key: `seg-${i}-b`,
          polygon: `${xc.toFixed(1)},${yc.toFixed(1)} ${b.x.toFixed(1)},${b.y30.toFixed(1)} ${b.x.toFixed(1)},${b.y31.toFixed(1)}`,
          line30: `M${xc.toFixed(1)},${yc.toFixed(1)} L${b.x.toFixed(1)},${b.y30.toFixed(1)}`,
          line31: `M${xc.toFixed(1)},${yc.toFixed(1)} L${b.x.toFixed(1)},${b.y31.toFixed(1)}`,
          bullish: b.diff >= 0,
        });
      } else {
        const bullish = Math.abs(a.diff) > 0 ? a.diff >= 0 : b.diff >= 0;
        segments.push({
          key: `seg-${i}`,
          polygon: `${a.x.toFixed(1)},${a.y30.toFixed(1)} ${b.x.toFixed(1)},${b.y30.toFixed(1)} ${b.x.toFixed(1)},${b.y31.toFixed(1)} ${a.x.toFixed(1)},${a.y31.toFixed(1)}`,
          line30: `M${a.x.toFixed(1)},${a.y30.toFixed(1)} L${b.x.toFixed(1)},${b.y30.toFixed(1)}`,
          line31: `M${a.x.toFixed(1)},${a.y31.toFixed(1)} L${b.x.toFixed(1)},${b.y31.toFixed(1)}`,
          bullish,
        });
      }
    }
    return segments;
  }, [activeBars, timeframe, minP, maxP, totalSlots]);

  const hoveredBar = hoverIdx !== null && activeBars[hoverIdx] ? activeBars[hoverIdx] : activeBars[activeBars.length - 1];

  const signalMarkers = useMemo(() => {
    const byBarKey = new Map<string, StrategyAlert[]>();
    for (const a of alerts) {
      if (a.category === 'SIGNAL' || a.category === 'SWEEP' || a.category === 'TARGET') {
        const key = timeframe === '1m' ? a.timeStr : toFiveMinBucket(a.timeStr);
        const list = byBarKey.get(key) ?? [];
        list.push(a);
        byBarKey.set(key, list);
      }
    }
    const markers: Array<{ bar: (typeof activeBars)[number]; idx: number; alert: StrategyAlert; slotIdx: number }> = [];
    activeBars.forEach((b, idx) => {
      const list = byBarKey.get(b.timeStr);
      if (!list) return;
      list.forEach((alert, slotIdx) => {
        markers.push({ bar: b, idx, alert, slotIdx });
      });
    });
    return markers;
  }, [activeBars, alerts, timeframe]);

  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const axisFill = isDark ? '#94a3b8' : '#475569';
  const xTickFill = isDark ? '#64748b' : '#475569';
  const highColor = isDark ? '#34d399' : '#059669';
  const midColor = isDark ? '#fbbf24' : '#b45309';
  const lowColor = isDark ? '#fb7185' : '#e11d48';
  const targetColor = isDark ? '#38bdf8' : '#0284c7';

  return (
    <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg overflow-hidden">
      {/* Chart Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-4 px-3 sm:px-4 py-3 border-b border-slate-200 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
          <div>
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
              NSE:NIFTY50-INDEX
            </span>
            <span className="ml-2 text-xs text-slate-600 dark:text-slate-400 hidden sm:inline">
              {timeframe === '5m'
                ? '5-Minute Execution (Entry, Exit, Sweep & Strike Lock)'
                : '1-Minute Observation Only (No Trade Execution)'}
            </span>
          </div>

          {hoveredBar && (
            <div className="flex flex-wrap items-center gap-x-2.5 sm:gap-x-3 gap-y-1 text-[11px] sm:text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <span className="text-slate-500 dark:text-slate-400">{hoveredBar.timeStr} IST</span>
              <span>O <strong className="text-slate-900 dark:text-slate-100 font-medium">{hoveredBar.open.toFixed(1)}</strong></span>
              <span>H <strong className="text-slate-900 dark:text-slate-100 font-medium">{hoveredBar.high.toFixed(1)}</strong></span>
              <span>L <strong className="text-slate-900 dark:text-slate-100 font-medium">{hoveredBar.low.toFixed(1)}</strong></span>
              <span>C <strong className={hoveredBar.close >= hoveredBar.open ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-rose-600 dark:text-rose-400 font-medium'}>{hoveredBar.close.toFixed(1)}</strong></span>
              {hoveredBar.sma30 !== null && hoveredBar.sma31 !== null && (
                <span
                  className={
                    hoveredBar.sma30 >= hoveredBar.sma31
                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                      : 'text-rose-700 dark:text-rose-400 font-medium'
                  }
                >
                  SMA30/31 {hoveredBar.sma30.toFixed(1)}/{hoveredBar.sma31.toFixed(1)} (
                  {hoveredBar.sma30 >= hoveredBar.sma31 ? 'Bull' : 'Bear'})
                </span>
              )}
              {hoveredBar.atr14 !== null && (
                <span className="text-slate-600 dark:text-slate-300">
                  ATR <strong className="text-slate-900 dark:text-slate-100 font-medium">{hoveredBar.atr14.toFixed(1)}</strong>
                </span>
              )}
              {hoveredBar.adx14 !== null && (
                <span
                  className={
                    hoveredBar.adx14 >= 25
                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                      : hoveredBar.adx14 >= 20
                      ? 'text-sky-700 dark:text-sky-400 font-medium'
                      : 'text-rose-600 dark:text-rose-400 font-medium'
                  }
                >
                  ADX {hoveredBar.adx14.toFixed(1)}
                  {hoveredBar.plusDi14 !== null && hoveredBar.minusDi14 !== null && (
                    <span className="text-[10px] opacity-80">
                      {' '}(+{hoveredBar.plusDi14.toFixed(0)}/-{hoveredBar.minusDi14.toFixed(0)})
                    </span>
                  )}
                </span>
              )}
              {hoveredBar.chop14 !== null && (
                <span
                  className={
                    hoveredBar.chop14 < 38.2
                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                      : hoveredBar.chop14 > 61.8
                      ? 'text-rose-600 dark:text-rose-400 font-medium'
                      : 'text-amber-700 dark:text-amber-300 font-medium'
                  }
                >
                  CHOP {hoveredBar.chop14.toFixed(1)}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 rounded-md w-full sm:w-auto">
          <button
            type="button"
            onClick={() => onTimeframeChange('5m')}
            className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              timeframe === '5m'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100 dark:shadow-none'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            5m Execution
          </button>
          <button
            type="button"
            onClick={() => onTimeframeChange('1m')}
            className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              timeframe === '1m'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100 dark:shadow-none'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            1m Observe
          </button>
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="relative p-2 sm:p-4">
        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full min-w-[580px] sm:min-w-0 h-auto select-none touch-pan-x"
            onMouseLeave={() => setHoverIdx(null)}
          >
          <defs>
            <pattern id="ignoredHatch" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
              <line x1="0" y1="0" x2="0" y2="6" stroke="#64748b" strokeWidth="1.5" strokeOpacity="0.45" />
            </pattern>
          </defs>

          {/* Horizontal Grid Lines & Right Price Axis */}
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
                  {tick.toFixed(0)}
                </text>
              </g>
            );
          })}

          {/* Locked Red Bar Reference Box */}
          {activeRedBar && (
            <g>
              <rect
                x={padLeft}
                y={yScale(activeRedBar.high)}
                width={plotW}
                height={Math.max(2, yScale(activeRedBar.low) - yScale(activeRedBar.high))}
                fill="#f59e0b"
                fillOpacity={isDark ? '0.06' : '0.10'}
              />
              {/* Red Bar High */}
              <line
                x1={padLeft}
                y1={yScale(activeRedBar.high)}
                x2={width - padRight}
                y2={yScale(activeRedBar.high)}
                stroke={highColor}
                strokeWidth="1.25"
                strokeDasharray="5 4"
              />
              <text
                x={padLeft + 6}
                y={yScale(activeRedBar.high) - 5}
                fill={highColor}
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {activeRedBar.timeframe} RB HIGH {activeRedBar.high.toFixed(1)}
              </text>

              {/* Red Bar Mid */}
              <line
                x1={padLeft}
                y1={yScale(activeRedBar.mid)}
                x2={width - padRight}
                y2={yScale(activeRedBar.mid)}
                stroke={midColor}
                strokeWidth="1"
                strokeDasharray="2 3"
              />
              <text
                x={padLeft + 6}
                y={yScale(activeRedBar.mid) - 4}
                fill={midColor}
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                MID {activeRedBar.mid.toFixed(1)}
              </text>

              {/* Red Bar Low */}
              <line
                x1={padLeft}
                y1={yScale(activeRedBar.low)}
                x2={width - padRight}
                y2={yScale(activeRedBar.low)}
                stroke={lowColor}
                strokeWidth="1.25"
                strokeDasharray="5 4"
              />
              <text
                x={padLeft + 6}
                y={yScale(activeRedBar.low) + 12}
                fill={lowColor}
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {activeRedBar.timeframe} RB LOW {activeRedBar.low.toFixed(1)}
              </text>
            </g>
          )}

          {/* 1-Min First Red Bar Observation Reference (shown on 1m Observe view only) */}
          {timeframe === '1m' && redBar1m && (() => {
            const rb1HighColor = isDark ? '#22d3ee' : '#0284c7';
            const rb1MidColor = isDark ? '#c084fc' : '#7c3aed';
            const rb1LowColor = isDark ? '#fb923c' : '#ea580c';
            return (
              <g>
                <rect
                  x={padLeft}
                  y={yScale(redBar1m.high)}
                  width={plotW}
                  height={Math.max(2, yScale(redBar1m.low) - yScale(redBar1m.high))}
                  fill="#0ea5e9"
                  fillOpacity={isDark ? '0.04' : '0.05'}
                />
                <line
                  x1={padLeft}
                  y1={yScale(redBar1m.high)}
                  x2={width - padRight}
                  y2={yScale(redBar1m.high)}
                  stroke={rb1HighColor}
                  strokeWidth="1.15"
                  strokeDasharray="6 4"
                />
                <text
                  x={width - padRight - 6}
                  y={yScale(redBar1m.high) - 5}
                  textAnchor="end"
                  fill={rb1HighColor}
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  1m OBS H {redBar1m.high.toFixed(1)}
                </text>

                <line
                  x1={padLeft}
                  y1={yScale(redBar1m.mid)}
                  x2={width - padRight}
                  y2={yScale(redBar1m.mid)}
                  stroke={rb1MidColor}
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />
                <text
                  x={width - padRight - 6}
                  y={yScale(redBar1m.mid) - 4}
                  textAnchor="end"
                  fill={rb1MidColor}
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  1m MID {redBar1m.mid.toFixed(1)}
                </text>

                <line
                  x1={padLeft}
                  y1={yScale(redBar1m.low)}
                  x2={width - padRight}
                  y2={yScale(redBar1m.low)}
                  stroke={rb1LowColor}
                  strokeWidth="1.15"
                  strokeDasharray="6 4"
                />
                <text
                  x={width - padRight - 6}
                  y={yScale(redBar1m.low) + 12}
                  textAnchor="end"
                  fill={rb1LowColor}
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  1m OBS L {redBar1m.low.toFixed(1)}
                </text>
              </g>
            );
          })()}

          {/* SMA 30 & 31 Trend-Hold Cloud on both 1m and 5m (Green = Bullish SMA30>=31, Red = Bearish SMA30<31) */}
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
                      fillOpacity={isDark ? '0.26' : '0.20'}
                    />
                    <path
                      d={seg.line30}
                      fill="none"
                      stroke={line30Color}
                      strokeWidth="1.5"
                      strokeOpacity="0.92"
                    />
                    <path
                      d={seg.line31}
                      fill="none"
                      stroke={line31Color}
                      strokeWidth="1.15"
                      strokeOpacity="0.78"
                    />
                  </g>
                );
              })}
            </g>
          )}

          {/* Candlesticks */}
          {activeBars.map((bar, idx) => {
            const cx = xCenter(idx);
            const isGreen = bar.close >= bar.open;
            const isIgnored0915 = bar.timeStr === '09:15';
            // Mark ONLY the single 1st Red Bar candle post-09:15 (never box multiple bars inside a 5m bucket)
            const isLockedBar =
              !isIgnored0915 &&
              timeframe === '5m' &&
              activeRedBar !== null &&
              activeRedBar.barTime === bar.timeStr;
            const isLocked1mBar =
              !isIgnored0915 &&
              timeframe === '1m' &&
              redBar1m !== null &&
              redBar1m.barTime === bar.timeStr;

            const bodyTop = yScale(Math.max(bar.open, bar.close));
            const bodyBottom = yScale(Math.min(bar.open, bar.close));
            const bodyH = Math.max(2, bodyBottom - bodyTop);
            const wickTop = yScale(bar.high);
            const wickBottom = yScale(bar.low);

            const strokeColor = isIgnored0915
              ? '#64748b'
              : isGreen
              ? '#10b981'
              : '#f43f5e';
            const fillColor = isIgnored0915
              ? 'url(#ignoredHatch)'
              : isGreen
              ? '#10b981'
              : '#f43f5e';

            return (
              <g
                key={bar.timeStr}
                onMouseEnter={() => setHoverIdx(idx)}
                onTouchStart={() => setHoverIdx(idx)}
                onClick={() => setHoverIdx(idx)}
                className="cursor-crosshair"
              >
                {/* Invisible hover hit area */}
                <rect
                  x={cx - slotW / 2}
                  y={padTop}
                  width={slotW}
                  height={plotH}
                  fill="transparent"
                />

                {/* Single 1st 5-Min Red Bar Highlight Column (post-09:15 ignored) */}
                {isLockedBar && (
                  <g>
                    <rect
                      x={cx - candleW / 2 - 3}
                      y={yScale(bar.high) - 4}
                      width={candleW + 6}
                      height={Math.max(8, yScale(bar.low) - yScale(bar.high) + 8)}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="1.35"
                      rx="2"
                    />
                    <text
                      x={cx}
                      y={wickTop - 8}
                      textAnchor="middle"
                      fill={midColor}
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      1st RB
                    </text>
                  </g>
                )}

                {/* Single 1st 1-Min Red Bar Observation Highlight Column (post-09:15 ignored) */}
                {isLocked1mBar && (
                  <g>
                    <rect
                      x={cx - candleW / 2 - 4}
                      y={yScale(bar.high) - 5}
                      width={candleW + 8}
                      height={Math.max(10, yScale(bar.low) - yScale(bar.high) + 10)}
                      fill="none"
                      stroke={isDark ? '#22d3ee' : '#0284c7'}
                      strokeWidth="1.35"
                      strokeDasharray="4 2"
                      rx="2"
                    />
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
                  </g>
                )}

                {/* Wick */}
                <line
                  x1={cx}
                  y1={wickTop}
                  x2={cx}
                  y2={wickBottom}
                  stroke={strokeColor}
                  strokeWidth="1.4"
                />

                {/* Body */}
                <rect
                  x={cx - candleW / 2}
                  y={bodyTop}
                  width={candleW}
                  height={bodyH}
                  fill={bar.isClosed ? fillColor : 'transparent'}
                  stroke={strokeColor}
                  strokeWidth={bar.isClosed ? '1' : '1.4'}
                  strokeDasharray={bar.isClosed ? undefined : '2 2'}
                  rx="1"
                />

                {/* 09:15 Ignored tag */}
                {isIgnored0915 && (
                  <text
                    x={cx}
                    y={wickTop - 6}
                    textAnchor="middle"
                    fill={axisFill}
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    IGNORED
                  </text>
                )}

                {/* Unclosed forming candle indicator */}
                {!bar.isClosed && (
                  <text
                    x={cx}
                    y={wickTop - 6}
                    textAnchor="middle"
                    fill={midColor}
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    LIVE
                  </text>
                )}

                {/* X-axis timestamps */}
                {(idx % xTickStride === 0 || idx === activeBars.length - 1) && (
                  <text
                    x={cx}
                    y={height - 10}
                    textAnchor="middle"
                    fill={xTickFill}
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {bar.timeStr}
                  </text>
                )}
              </g>
            );
          })}

          {/* Strategy Signal Markers (mapped to 1m bars or containing 5m bucket) */}
          {signalMarkers.map(({ bar, idx, alert, slotIdx }) => {
            if (!alert) return null;
            const cx = xCenter(idx);
            const isSweep = alert.category === 'SWEEP';
            const isTarget = alert.category === 'TARGET';
            const isPe = alert.symbol?.endsWith('PE');
            const stackOffset = slotIdx * 11;
            const y = isPe
              ? yScale(bar.low) + 16 + stackOffset
              : yScale(bar.high) - 12 - stackOffset;
            const label = isSweep
              ? 'SWEEP FLIP'
              : isTarget
              ? alert.title.includes('Target 2')
                ? 'T2 1:3'
                : 'T1 1:2'
              : isPe
              ? 'PE BUY'
              : 'CE BUY';
            const color = isSweep
              ? midColor
              : isTarget
              ? targetColor
              : isPe
              ? lowColor
              : highColor;

            return (
              <g key={`${alert.id}-${slotIdx}`}>
                <circle cx={cx} cy={isPe ? yScale(bar.low) + 4 : yScale(bar.high) - 4} r="3" fill={color} />
                <text
                  x={cx}
                  y={y}
                  textAnchor="middle"
                  fill={color}
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {label}
                </text>
              </g>
            );
          })}

          {/* Hover Crosshair */}
          {hoverIdx !== null && activeBars[hoverIdx] && (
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

        {/* Chart Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4 px-2 pt-2 border-t border-slate-200 dark:border-slate-800/60 text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>09:15 (1m &amp; 5m): Hatched / Ignored</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-700 dark:text-amber-300">
              Amber Box: 1st 5m Red Bar (Post 09:15 Ignored)
            </span>
            {redBar1m && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-sky-700 dark:text-cyan-300">
                  1m Obs ({redBar1m.barTime}): H {redBar1m.high.toFixed(0)} · M {redBar1m.mid.toFixed(0)} · L {redBar1m.low.toFixed(0)}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>
              SMA-30/31 Cloud:{' '}
              <strong className="text-emerald-700 dark:text-emerald-400 font-medium">Green Bullish</strong>
              {' / '}
              <strong className="text-rose-600 dark:text-rose-400 font-medium">Red Bearish</strong>
            </span>
          </div>
          <span className="font-mono tabular-nums text-slate-500">
            <span className="sm:hidden">Swipe chart ↔ · </span>All Execution: 5m Only · 1m: Observation
          </span>
        </div>
      </div>
    </div>
  );
};
