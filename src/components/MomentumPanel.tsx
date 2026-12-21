import React from 'react';
import { Gauge, Activity, Waves } from 'lucide-react';
import { MomentumSnapshot, MomentumTimeframeMetrics } from '../engine/scannerEngine';

interface MomentumPanelProps {
  momentum: MomentumSnapshot;
  activeTimeframe: '1m' | '5m';
  onTimeframeChange?: (tf: '1m' | '5m') => void;
}

export const MomentumPanel: React.FC<MomentumPanelProps> = ({
  momentum,
  activeTimeframe,
  onTimeframeChange,
}) => {
  const primary: MomentumTimeframeMetrics =
    activeTimeframe === '5m' ? momentum.m5 : momentum.m1;
  const secondary: MomentumTimeframeMetrics =
    activeTimeframe === '5m' ? momentum.m1 : momentum.m5;
  const secondaryLabel = activeTimeframe === '5m' ? '1m' : '5m';

  let displayRegime: 'HIGH_MOMENTUM' | 'TRENDING' | 'MODERATE' | 'CHOPPY' = 'MODERATE';
  let displayHeadline = 'Moderate Momentum — Be Selective';
  let displayDetail = `${activeTimeframe} ADX ${primary.adx14.toFixed(1)} · CHOP ${primary.chop14.toFixed(1)} (${primary.chopLabel.toLowerCase()}). Wait for clean breakout close.`;
  if (primary.chop14 > 61.8 || primary.adx14 < 18) {
    displayRegime = 'CHOPPY';
    displayHeadline = 'Choppy / Low Momentum — Avoid Rush';
    displayDetail =
      primary.chop14 > 61.8
        ? `CHOP ${primary.chop14.toFixed(1)} (>61.8) signals sideways range where option theta decays fast.`
        : `ADX ${primary.adx14.toFixed(1)} (<18) shows weak directional push — wait for expansion.`;
  } else if (primary.adx14 >= 25 && primary.chop14 < 38.2) {
    displayRegime = 'HIGH_MOMENTUM';
    displayHeadline = 'High Momentum — Fast Move Zone';
    displayDetail = `ADX ${primary.adx14.toFixed(1)} (≥25) with CHOP ${primary.chop14.toFixed(1)} (<38.2) and ${primary.volatilityLabel.toLowerCase()} ATR (${primary.atr14.toFixed(1)} pts) favors quick option gains.`;
  } else if (primary.adx14 >= 22 && primary.chop14 < 50) {
    displayRegime = 'TRENDING';
    displayHeadline = 'Trending — Favorable for Options';
    displayDetail = `ADX ${primary.adx14.toFixed(1)} (${primary.directionBias === 'BULL' ? '+DI' : primary.directionBias === 'BEAR' ? '-DI' : 'DI'} lead) with CHOP ${primary.chop14.toFixed(1)} supports clean continuation moves.`;
  }

  const regimeColors =
    displayRegime === 'HIGH_MOMENTUM'
      ? {
          border: 'border-emerald-300/70 dark:border-emerald-500/35',
          dot: 'bg-emerald-500',
          title: 'text-emerald-700 dark:text-emerald-400',
        }
      : displayRegime === 'TRENDING'
      ? {
          border: 'border-sky-300/70 dark:border-sky-500/35',
          dot: 'bg-sky-500',
          title: 'text-sky-700 dark:text-sky-400',
        }
      : displayRegime === 'CHOPPY'
      ? {
          border: 'border-rose-300/70 dark:border-rose-500/35',
          dot: 'bg-rose-500',
          title: 'text-rose-700 dark:text-rose-400',
        }
      : {
          border: 'border-amber-300/70 dark:border-amber-500/35',
          dot: 'bg-amber-500',
          title: 'text-amber-700 dark:text-amber-300',
        };

  const atrColor =
    primary.volatilityLabel === 'EXPANDING'
      ? 'text-emerald-700 dark:text-emerald-400'
      : primary.volatilityLabel === 'COMPRESSED'
      ? 'text-amber-700 dark:text-amber-300'
      : 'text-slate-700 dark:text-slate-300';

  const adxColor =
    primary.adx14 >= 25
      ? 'text-emerald-700 dark:text-emerald-400'
      : primary.adx14 >= 20
      ? 'text-sky-700 dark:text-sky-400'
      : 'text-rose-600 dark:text-rose-400';

  const chopColor =
    primary.chop14 < 38.2
      ? 'text-emerald-700 dark:text-emerald-400'
      : primary.chop14 > 61.8
      ? 'text-rose-600 dark:text-rose-400'
      : 'text-amber-700 dark:text-amber-300';

  const adxPct = Math.max(0, Math.min(100, (primary.adx14 / 50) * 100));
  const chopPct = Math.max(0, Math.min(100, primary.chop14));

  return (
    <section
      aria-label="Pre-Trade Momentum Check"
      className={`bg-white dark:bg-[#111827] border ${regimeColors.border} rounded-lg overflow-hidden`}
    >
      {/* Header Row */}
      <div className="px-3.5 sm:px-4 py-2.5 border-b border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <span
            className={`mt-1.5 sm:mt-0 w-2 h-2 rounded-full shrink-0 ${regimeColors.dot}`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Pre-Trade Momentum ({activeTimeframe})
              </span>
              <span className={`text-xs sm:text-sm font-semibold font-display ${regimeColors.title}`}>
                {displayHeadline}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
              {displayDetail}
            </p>
          </div>
        </div>

        {onTimeframeChange && (
          <div className="flex items-center gap-1 self-start sm:self-center shrink-0 p-0.5 rounded bg-slate-100 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800">
            {(['5m', '1m'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onTimeframeChange(tf)}
                className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors ${
                  activeTimeframe === tf
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100 dark:shadow-none font-semibold'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800/80">
        {/* ATR (14) — Volatility / Speed */}
        <div className="px-3.5 sm:px-4 py-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Activity className="w-3.5 h-3.5 text-slate-400" />
              ATR (14) Volatility
            </span>
            <span className={`font-mono font-semibold text-[10px] tracking-wide ${atrColor}`}>
              {primary.volatilityLabel}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {primary.atr14.toFixed(1)}{' '}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">pts</span>
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {secondaryLabel}: {secondary.atr14.toFixed(1)} pts
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span>Avg {primary.atrBaseline.toFixed(1)} pts ({primary.atrRatio.toFixed(2)}×)</span>
            <span>
              {primary.volatilityLabel === 'EXPANDING'
                ? 'Fast option move'
                : primary.volatilityLabel === 'COMPRESSED'
                ? 'Tight coil'
                : 'Steady range'}
            </span>
          </div>
        </div>

        {/* ADX (14) — Trend Strength + Directional Bias */}
        <div className="px-3.5 sm:px-4 py-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Gauge className="w-3.5 h-3.5 text-slate-400" />
              ADX (14) Strength
            </span>
            <span className={`font-mono font-semibold text-[10px] tracking-wide ${adxColor}`}>
              {primary.adx14 >= 25 ? 'STRONG ≥25' : primary.adx14 >= 20 ? 'BUILDING' : 'WEAK <20'}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <span className={`text-lg font-bold ${adxColor}`}>
              {primary.adx14.toFixed(1)}
            </span>
            <span className="text-[11px] text-slate-600 dark:text-slate-300">
              <span className="text-emerald-700 dark:text-emerald-400">+DI {primary.plusDi14.toFixed(1)}</span>
              {' / '}
              <span className="text-rose-600 dark:text-rose-400">-DI {primary.minusDi14.toFixed(1)}</span>
              <span className="ml-1.5 text-slate-400">({secondaryLabel}: {secondary.adx14.toFixed(1)})</span>
            </span>
          </div>
          <div className="relative h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                primary.adx14 >= 25
                  ? 'bg-emerald-500'
                  : primary.adx14 >= 20
                  ? 'bg-sky-500'
                  : 'bg-rose-500'
              }`}
              style={{ width: `${adxPct}%` }}
            />
            <span
              className="absolute top-0 bottom-0 w-px bg-slate-500/70 dark:bg-slate-300/60"
              style={{ left: '50%' }}
              title="ADX 25 threshold"
            />
          </div>
        </div>

        {/* Choppiness Index (14) — Trend vs Sideways */}
        <div className="px-3.5 sm:px-4 py-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Waves className="w-3.5 h-3.5 text-slate-400" />
              Choppiness (14)
            </span>
            <span className={`font-mono font-semibold text-[10px] tracking-wide ${chopColor}`}>
              {primary.chopLabel}
              {!primary.warmedUp && activeTimeframe === '5m' ? ' · EST' : ''}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <span className={`text-lg font-bold ${chopColor}`}>
              {primary.chop14.toFixed(1)}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {secondaryLabel}: {secondary.chop14.toFixed(1)}
              {' · '}
              {primary.chop14 < 38.2
                ? '<38.2 Trend'
                : primary.chop14 > 61.8
                ? '>61.8 Choppy'
                : '38–62 Mixed'}
            </span>
          </div>
          <div className="relative h-1.5 rounded-full overflow-hidden flex">
            <div className="h-full bg-emerald-500/50" style={{ width: '38.2%' }} />
            <div className="h-full bg-amber-400/50" style={{ width: '23.6%' }} />
            <div className="h-full bg-rose-500/50" style={{ width: '38.2%' }} />
            <span
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-slate-900 dark:bg-white border border-white dark:border-slate-900 shadow-sm"
              style={{ left: `${chopPct}%` }}
              title={`Choppiness ${primary.chop14.toFixed(1)}`}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
