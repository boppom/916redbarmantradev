import React, { useState } from 'react';
import { StrategyParams } from '../engine/scannerEngine';

interface StrategyGuidePanelProps {
  params: StrategyParams;
  onUpdateMaxRiskPts?: (pts: number) => void;
}

export const StrategyGuidePanel: React.FC<StrategyGuidePanelProps> = ({
  params,
  onUpdateMaxRiskPts,
}) => {
  const [plannedPremium, setPlannedPremium] = useState<number>(38);
  const [premiumDraft, setPremiumDraft] = useState<string>('38');
  const [slDraft, setSlDraft] = useState<string>(String(params.maxRiskPts));

  React.useEffect(() => {
    setSlDraft(String(params.maxRiskPts));
  }, [params.maxRiskPts]);

  const totalQty = params.lots * params.lotSize;
  const capitalRequired = plannedPremium * totalQty;
  const riskPerLotInr = params.maxRiskPts * params.lotSize;
  const totalRiskInr = params.maxRiskPts * totalQty;
  const t1Pts = params.maxRiskPts * 2;
  const t2Pts = params.maxRiskPts * 3;
  const t1Lots = params.lots > 1 ? Math.max(1, params.lots - 1) : params.lots;
  const t2Lots = params.lots - t1Lots;
  const t1ProfitInr = t1Pts * t1Lots * params.lotSize;
  const t2ProfitInr = t2Pts * t2Lots * params.lotSize;
  const totalTargetInr = t1ProfitInr + t2ProfitInr;

  const flipLots = params.enable2xFlip ? params.lots * 2 : params.lots;
  const flipCapitalInr = plannedPremium * flipLots * params.lotSize;
  const slPrice = Math.max(1, plannedPremium - params.maxRiskPts);
  const slRiskPct = capitalRequired > 0 ? (totalRiskInr / capitalRequired) * 100 : 0;
  const r1Pct = plannedPremium > 0 ? (params.maxRiskPts / plannedPremium) * 100 : 0;
  const t1LevelPct = plannedPremium > 0 ? (t1Pts / plannedPremium) * 100 : 0;
  const t2LevelPct = plannedPremium > 0 ? (t2Pts / plannedPremium) * 100 : 0;
  const totalTargetPct = capitalRequired > 0 ? (totalTargetInr / capitalRequired) * 100 : 0;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Live Capital & SL Planner */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 pb-4 border-b border-slate-200 dark:border-slate-800/80">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 font-display">
              Capital &amp; Risk-Reward Planner (Lot Size: {params.lotSize})
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Plan exact option buying capital, max stop-loss %, and 1:1 / 1:2 / 1:3 target % returns on your capital.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {onUpdateMaxRiskPts && (
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <span>Stop-Loss (pts)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={slDraft}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^0-9.]/g, '');
                    setSlDraft(raw);
                    const val = Number(raw);
                    if (Number.isFinite(val) && val >= 1 && val <= 100) {
                      onUpdateMaxRiskPts(val);
                    }
                  }}
                  onBlur={() => setSlDraft(String(params.maxRiskPts))}
                  className="w-20 min-h-[42px] sm:min-h-0 px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#0b0f17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono tabular-nums text-base sm:text-xs focus:outline-none focus:border-amber-500"
                />
              </label>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <span>Planned Entry (₹)</span>
              <input
                type="text"
                inputMode="numeric"
                value={premiumDraft}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^0-9.]/g, '');
                  setPremiumDraft(raw);
                  const val = Number(raw);
                  if (Number.isFinite(val) && val >= 5 && val <= 500) {
                    setPlannedPremium(val);
                  }
                }}
                onBlur={() => setPremiumDraft(String(plannedPremium))}
                className="w-20 min-h-[42px] sm:min-h-0 px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#0b0f17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono tabular-nums text-base sm:text-xs focus:outline-none focus:border-amber-500"
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 pt-4 font-mono tabular-nums">
          <div>
            <span className="text-xs font-sans text-slate-600 dark:text-slate-400">Entry Capital ({params.lots} lots)</span>
            <p className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
              ₹{capitalRequired.toLocaleString('en-IN')}
            </p>
            <p className="text-[11px] sm:text-xs font-sans text-slate-500 mt-1">
              100% deployed ({totalQty} qty) · 1:1 = +{r1Pct.toFixed(1)}%
            </p>
          </div>

          <div>
            <span className="text-xs font-sans text-slate-600 dark:text-slate-400">Max SL Risk ({params.maxRiskPts} pts)</span>
            <p className="text-lg sm:text-xl font-bold text-rose-600 dark:text-rose-400 mt-1">
              -₹{totalRiskInr.toLocaleString('en-IN')} <span className="text-sm font-semibold">(-{slRiskPct.toFixed(1)}%)</span>
            </p>
            <p className="text-[11px] sm:text-xs font-sans text-slate-500 mt-1">
              SL at ₹{slPrice.toFixed(2)} (-₹{riskPerLotInr.toLocaleString('en-IN')}/lot)
            </p>
          </div>

          <div>
            <span className="text-xs font-sans text-slate-600 dark:text-slate-400">Target 1 (1:2 · +{t1Pts} pts)</span>
            <p className="text-lg sm:text-xl font-bold text-sky-600 dark:text-sky-400 mt-1">
              +₹{t1ProfitInr.toLocaleString('en-IN')} <span className="text-sm font-semibold">(+{t1LevelPct.toFixed(1)}%)</span>
            </p>
            <p className="text-[11px] sm:text-xs font-sans text-slate-500 mt-1">
              Book {t1Lots} lot(s) at ₹{(plannedPremium + t1Pts).toFixed(2)}; trail rest to cost
            </p>
          </div>

          <div>
            <span className="text-xs font-sans text-slate-600 dark:text-slate-400">Full T1 + T2 (1:3)</span>
            <p className="text-lg sm:text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
              +₹{totalTargetInr.toLocaleString('en-IN')} <span className="text-sm font-semibold">(+{totalTargetPct.toFixed(1)}%)</span>
            </p>
            <p className="text-[11px] sm:text-xs font-sans text-slate-500 mt-1">
              {t2Lots > 0
                ? `Final ${t2Lots} lot at ₹${(plannedPremium + t2Pts).toFixed(2)} (+${t2LevelPct.toFixed(1)}%)`
                : `Single lot full exit at T1`}
            </p>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-400">
          <span>
            Recommended Margin Buffer (including brokerage &amp; potential flip):{' '}
            <strong className="text-slate-900 dark:text-slate-200 font-mono tabular-nums">
              ₹{Math.round(flipCapitalInr * 1.25).toLocaleString('en-IN')}
            </strong>
          </span>
          <span>
            2x Sweep Flip Status:{' '}
            <strong className={params.enable2xFlip ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-slate-200'}>
              {params.enable2xFlip
                ? `ON (${flipLots} lots = ₹${flipCapitalInr.toLocaleString('en-IN')})`
                : `OFF (${flipLots} lots = ₹${flipCapitalInr.toLocaleString('en-IN')})`}
            </strong>
          </span>
        </div>
      </section>

      {/* Step-by-Step Entry & Exit Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display border-b border-slate-200 dark:border-slate-800/80 pb-2.5">
            01. Entry Rules — When to Buy CE or PE
          </h3>
          <ol className="space-y-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-decimal list-inside">
            <li>
              <strong className="text-slate-900 dark:text-slate-100">Ignore 09:15 IST:</strong> Never trade or mark the 09:15:00 opening candle; it absorbs overnight gap volatility.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-slate-100">Lock 1st 5m Red Bar (09:20+ · Execution Zone):</strong> Ignore the opening 09:15–09:19 5-min bar. Mark <strong>only the 1st closed 5-minute Red Bar</strong> (<code className="font-mono text-rose-600 dark:text-rose-300">Close &lt; Open</code>) from 09:20 onwards on both Spot and Option charts (do not mark subsequent red bars). All entries, exits, opposite-boundary invalidations, strike selection, and liquidity sweep flips run strictly on <strong>completed 5-minute candles</strong>. The <strong>1-minute chart</strong> is strictly for observation.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-slate-100">Pick ₹30–₹50 Strikes on 5m Entry:</strong> Once Spot + SMA 30/31 align on a completed 5-minute candle, the scanner checks the chain at that exact 5m close and locks a CE or PE strike trading strictly above ₹30 and below ₹50 (₹30.01–₹49.99) before confirming the 5m option close and initiating the trade.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-slate-100">5m Closed-Candle Entry (Spot + Option 5m Close):</strong> Never enter on a running tick, wick, or 1-minute candle—<strong>completed 5m closing is mandatory</strong>. Buy <strong>CE</strong> only when 5m Spot closes strictly above <code className="font-mono text-emerald-700 dark:text-emerald-300">5m RB High</code> AND the CE option&apos;s completed 5m candle closes green strictly above its <strong>1st 5m Option Red Bar High</strong> (above Mid for sweep flips). Buy <strong>PE</strong> only when 5m Spot closes below <code className="font-mono text-rose-600 dark:text-rose-300">5m RB Low</code> AND the PE option&apos;s completed 5m candle closes green strictly above its 1st 5m Option Red Bar High. Exit opposite legs on a 5m close back below <code className="font-mono">5m RB Low</code> (CE) or above <code className="font-mono">5m RB High</code> (PE).
            </li>
            <li>
              <strong className="text-slate-900 dark:text-slate-100">SMA 30/31 Cloud Trend Filter (Shown on Spot &amp; Option Charts):</strong> Never take a counter-trend entry. When the SMA 30/31 cloud is <strong>Bearish Red</strong> (<code className="font-mono text-rose-600 dark:text-rose-300">SMA 30 &lt; SMA 31</code>), <strong>no CE trade</strong> (standard or flip) is allowed. When it is <strong>Bullish Green</strong> (<code className="font-mono text-emerald-700 dark:text-emerald-300">SMA 30 ≥ SMA 31</code>), <strong>no PE trade</strong> is allowed.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-slate-100">5m Liquidity Sweep Flip (5m RB Mid):</strong> If a completed 5m Spot candle closes below 5m RB Low and a later 5m candle snaps back to close strictly above <code className="font-mono text-amber-700 dark:text-amber-300">5m RB Mid</code> with 5m CE option close confirmation, exit PE immediately and flip into CE only if SMA 30/31 is Bullish Green (and vice versa if a 5m Spot candle closes above 5m RB High then below 5m RB Mid with 5m PE confirmation—flip to PE only if SMA 30/31 is Bearish Red).
            </li>
          </ol>
        </section>

        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display border-b border-slate-200 dark:border-slate-800/80 pb-2.5">
            02. Exit Rules &amp; Simulator Controls Explained
          </h3>
          <div className="space-y-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <p>
              <strong className="text-slate-900 dark:text-slate-100">Editable Stop-Loss (SL) &amp; 1R Risk:</strong> Set any SL risk distance (e.g., 5–50 pts, default {params.maxRiskPts} pts) from the toolbar, Risk Strip, or Active Trade card: <code className="font-mono text-rose-600 dark:text-rose-300">SL = Entry - {params.maxRiskPts} pts</code>. For example, if you buy at <strong>₹38</strong> with {params.maxRiskPts} pts SL, your <code className="font-mono">1R Risk = {params.maxRiskPts} pts</code>.
            </p>
            <p>
              <strong className="text-slate-900 dark:text-slate-100">How 1:2 &amp; 1:3 Targets Are Calculated:</strong> Target 1 (<code className="font-mono text-sky-700 dark:text-sky-300">1:2 RR = Entry + 2 × Risk</code>) = <code className="font-mono">40 + 30 = ₹70</code>. Target 2 (<code className="font-mono text-emerald-700 dark:text-emerald-300">1:3 RR = Entry + 3 × Risk</code>) = <code className="font-mono">40 + 45 = ₹85</code>.
            </p>
            <p>
              <strong className="text-slate-900 dark:text-slate-100">Partial Booking &amp; Last-1-Lot Profit-Lock TSL:</strong> At <strong>Target 1 (1:2)</strong>, book {t1Lots} lots in realized profit and shift the last <strong>{Math.max(1, t2Lots)} runner lot</strong> SL to your <strong>Entry Price (₹40)</strong>. Once LTP reaches <strong>1:3 (₹85)</strong>, instead of closing early, <strong>Last-Lot TSL</strong> locks minimum <strong>+2R (₹70)</strong> and continuously trails upward locking ~72% of peak open profit (e.g., if option rallies to ₹140, TSL rises to ~₹133), letting big trend runners ride without losing notional profit.
            </p>
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 space-y-2">
              <p className="font-semibold text-slate-900 dark:text-slate-100">What the Simulator Controls Do:</p>
              <ul className="space-y-1.5 text-slate-600 dark:text-slate-400">
                <li>
                  <strong className="text-slate-900 dark:text-slate-200">Stream 1m / Pause:</strong> Auto-plays the 09:15–09:45 session one 1-minute candle at a time (every 0.65 seconds) so you can watch signals trigger live.
                </li>
                <li>
                  <strong className="text-slate-900 dark:text-slate-200">Step +1m:</strong> Advances the simulation by exactly one closed 1-minute candle for candle-by-candle study.
                </li>
                <li>
                  <strong className="text-slate-900 dark:text-slate-200">Run to 09:45:</strong> Fast-forwards the entire morning session to 09:45 IST to inspect the complete chart and `trial_trades.csv` journal.
                </li>
                <li>
                  <strong className="text-slate-900 dark:text-slate-200">5m Execution / 1m Observe (Chart Toggle):</strong> Switches between the <strong>5-minute execution chart</strong> (marking only the single 1st 5m Red Bar post-09:15) and the <strong>1-minute observation chart</strong> (marking only the single 1st 1m Red Bar post-09:15).
                </li>
              </ul>
            </div>
          </div>
        </section>
      </div>

      {/* How to Confirm the Scanner Is Actively Running */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display border-b border-slate-200 dark:border-slate-800/80 pb-2.5">
          03. How to Know the Scanner Is Running on a Trading Day
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <div className="space-y-2">
            <p className="font-semibold text-slate-900 dark:text-slate-100">In This Live Web Terminal (Market Live Tab):</p>
            <ul className="space-y-1.5 text-slate-600 dark:text-slate-400">
              <li>
                <strong className="text-slate-900 dark:text-slate-200">Scan Counter &amp; Last Checked IST:</strong> Increments every 8 seconds while polling live NSE Nifty 50 1-minute candles (`Scan #1, #2, #3...`).
              </li>
              <li>
                <strong className="text-slate-900 dark:text-slate-200">Next 1m Close Countdown:</strong> Counts down the exact seconds remaining until the current 1-minute candle closes and gets evaluated.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-slate-200">Strategy Stage Checklist:</strong> Shows live progress from `09:15 Excluded` → `First Red Bar Locked` → `₹30–₹50 Strike Check` → `Closed-Bar Eval`.
              </li>
            </ul>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-slate-900 dark:text-slate-100">In Python (`nifty_916_scanner.py --live`):</p>
            <ul className="space-y-1.5 text-slate-600 dark:text-slate-400">
              <li>
                <strong className="text-slate-900 dark:text-slate-200">Console Heartbeat Line:</strong> Prints `[HEARTBEAT HH:MM:SS IST] Scanner active | Last Closed Bar | Spot` every polling cycle so you know the process has not stalled.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-slate-200">Candle-Close Event Banner:</strong> Prints each new 1-minute close, locked Red Bar box, dynamically selected ₹30–₹50 strikes, and logs fills to `trial_trades.csv`.
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Deep Dive: Liquidity Sweep & Reversal Flip */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-5 space-y-4">
        <div className="border-b border-slate-200 dark:border-slate-800/80 pb-2.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
            04. What Is a Liquidity Sweep &amp; Reversal Flip?
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            A Liquidity Sweep happens when Nifty Spot pokes outside the First Red Bar box to trigger breakout traders&apos; stop-losses, immediately runs out of follow-through, and snaps back across the Red Bar Midpoint—signaling a high-conviction trap reversal.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <div className="p-3.5 rounded-md bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/50 space-y-2">
            <p className="font-semibold text-emerald-800 dark:text-emerald-300">
              Bullish Liquidity Sweep (PE Exit → CE Flip)
            </p>
            <ol className="list-decimal list-inside space-y-1 text-slate-700 dark:text-slate-300">
              <li>First 5-Min Red Bar locks (09:20+ closed red; 09:15–09:19 ignored) with its High / Mid / Low box.</li>
              <li>Nifty closes below <strong>5m RB Low</strong>, sweeping retail stop-losses (a PE Buy may trigger if SMA 30/31 is Bearish Red).</li>
              <li>Buyers absorb the selling and a subsequent candle <strong>closes strictly above 5m RB Mid</strong>.</li>
              <li><strong>Scanner Action:</strong> Immediately exits any losing PE leg and flips into a <strong>₹30–₹50 CE contract</strong> locked at entry time (using {params.enable2xFlip ? `2x lots (${params.lots * 2})` : `${params.lots} lots`}) only when SMA 30/31 is <strong>Bullish Green</strong> (<code className="font-mono">SMA 30 ≥ SMA 31</code>); otherwise the CE flip is skipped. 1m Red Bar confirmation is shown in the alert.</li>
            </ol>
          </div>

          <div className="p-3.5 rounded-md bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/50 space-y-2">
            <p className="font-semibold text-rose-800 dark:text-rose-300">
              Bearish Liquidity Sweep (CE Exit → PE Flip)
            </p>
            <ol className="list-decimal list-inside space-y-1 text-slate-700 dark:text-slate-300">
              <li>First 5-Min Red Bar locks its High / Mid / Low box from 09:20+ onwards.</li>
              <li>Nifty closes above <strong>5m RB High</strong>, trapping late CE breakout buyers.</li>
              <li>Sellers step in and a subsequent candle <strong>closes strictly below 5m RB Mid</strong>.</li>
              <li><strong>Scanner Action:</strong> Immediately closes any open CE position and flips into a <strong>₹30–₹50 PE contract</strong> locked at entry time only when SMA 30/31 is <strong>Bearish Red</strong> (<code className="font-mono">SMA 30 &lt; SMA 31</code>); otherwise the PE flip is skipped. 1m Red Bar confirmation is shown in the alert.</li>
            </ol>
          </div>
        </div>
      </section>

      {/* Pre-Trade Momentum Guide: ATR, ADX & Choppiness */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-5 space-y-3">
        <div className="border-b border-slate-200 dark:border-slate-800/80 pb-2.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
            04b. Pre-Trade Momentum Guide (ATR, ADX &amp; Choppiness)
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Displayed above the Spot chart as a <strong>non-blocking</strong> quick check before you take a trade—helping you spot fast directional moves where option premiums expand quickly instead of decaying sideways.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <div className="space-y-1">
            <p className="font-semibold text-slate-900 dark:text-slate-100">ATR (14) — Speed / Move Size</p>
            <p className="text-slate-600 dark:text-slate-400">
              Measures the average candle move in Nifty points. <strong>Expanding ATR (≥1.2× recent average)</strong> means candles are stretching fast—ideal for quick option spikes. <strong>Compressed ATR (&lt;0.85×)</strong> means a quiet coil; watch for breakout expansion.
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-slate-900 dark:text-slate-100">ADX (14) — Trend Strength</p>
            <p className="text-slate-600 dark:text-slate-400">
              Shows how strong the trend is (regardless of direction). <strong>≥25</strong> = strong trend for fast profits, <strong>20–25</strong> = building, <strong>&lt;20</strong> = weak/flat. Use <code className="font-mono text-emerald-700 dark:text-emerald-400">+DI</code> vs <code className="font-mono text-rose-600 dark:text-rose-400">-DI</code> to confirm buyer vs seller control.
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-slate-900 dark:text-slate-100">Choppiness (14) — Clean vs Sideways</p>
            <p className="text-slate-600 dark:text-slate-400">
              Ranges from 0 to 100. <strong>Below 38.2</strong> = clean trending market (best for option buyers). <strong>38.2–61.8</strong> = mixed transition (be selective). <strong>Above 61.8</strong> = choppy sideways range where theta eats option premiums.
            </p>
          </div>
        </div>
      </section>

      {/* Fyers API v3 Keys & GitHub -> Vercel Encrypted Deployment */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-5 space-y-4">
        <div className="border-b border-slate-200 dark:border-slate-800/80 pb-2.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
            05. Required Fyers API v3 Keys &amp; GitHub → Vercel Security
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Live NSE Option Chain &amp; 1-minute alerts work right away on GitHub and Vercel with zero API keys while you observe signals. When ready to switch to full Fyers algo execution, generate credentials from <span className="font-mono">myapi.fyers.in</span> and add them strictly on the server.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <div className="space-y-2">
            <p className="font-semibold text-slate-900 dark:text-slate-100">4 Credentials Required by Fyers API v3:</p>
            <ul className="space-y-1.5 text-slate-600 dark:text-slate-400">
              <li>
                <code className="font-mono text-amber-700 dark:text-amber-300">FYERS_CLIENT_ID</code>: Your App ID + app type suffix (e.g., <span className="font-mono">XJ12345-100</span>).
              </li>
              <li>
                <code className="font-mono text-amber-700 dark:text-amber-300">FYERS_SECRET_ID</code>: Private App Secret used to sign the SHA-256 auth exchange.
              </li>
              <li>
                <code className="font-mono text-amber-700 dark:text-amber-300">FYERS_REDIRECT_URI</code>: Your deployed callback URL (e.g., <span className="font-mono">https://your-app.vercel.app/api/fyers/callback</span>).
              </li>
              <li>
                <code className="font-mono text-amber-700 dark:text-amber-300">FYERS_ACCESS_TOKEN</code>: Daily OAuth session token generated after login (expires every morning per SEBI rules).
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-slate-900 dark:text-slate-100">Vercel Encryption &amp; GitHub Safety Rules:</p>
            <ul className="space-y-1.5 text-slate-600 dark:text-slate-400">
              <li>
                <strong className="text-slate-900 dark:text-slate-200">Yes, Vercel Encrypts Env Vars:</strong> Variables added in Vercel Project Settings → Environment Variables are encrypted at rest (AES-256) and served over HTTPS/TLS.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-slate-200">Never Use VITE_ Prefix for Secrets:</strong> Only read Fyers keys inside serverless <span className="font-mono">/api/*</span> routes or Python—anything prefixed with <span className="font-mono">VITE_</span> gets bundled into public browser JS.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-slate-200">Safe to Push to GitHub:</strong> <span className="font-mono">.gitignore</span> excludes <span className="font-mono">.env*</span> and <span className="font-mono">trial_trades.csv</span>, and <span className="font-mono">/api/live-nifty.ts</span> + <span className="font-mono">vercel.json</span> are ready for Vercel. (Note: Use Fyers REST polling on Vercel serverless; run the Python script for persistent WebSocket streaming.)
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
};


