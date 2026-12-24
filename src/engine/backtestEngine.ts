export interface HistoricalIntradayBar {
  timeStr: string; // HH:MM IST
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface HistoricalDayInput {
  dateStr: string; // YYYY-MM-DD IST
  weekday: number; // 1=Mon..5=Fri
  vix: number;
  resolution: '1m-actual' | '5m-actual';
  bars: HistoricalIntradayBar[];
}

export interface BacktestParams {
  lots: number;
  lotSize: number;
  maxRiskPts: number;
  enable2xFlip: boolean;
  enableLastLotTsl: boolean;
  maxTradesPerDay?: number;
}

export interface BacktestTradeRecord {
  id: number;
  date: string;
  resolution: '1m-actual' | '5m-actual';
  vix: number;
  redBarTime: string;
  symbol: string;
  side: 'CE' | 'PE';
  lots: number;
  qty: number;
  entryTime: string;
  entryPrice: number;
  exitTime: string;
  exitPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  peakLtp: number;
  pnlPoints: number;
  pnlInr: number;
  exitReason: string;
  cumulativePnlInr: number;
}

export interface BacktestMonthSummary {
  month: string; // YYYY-MM
  days: number;
  trades: number;
  wins: number;
  netPnlInr: number;
  fixed1to3PnlInr: number;
  tslBoostInr: number;
}

export interface BacktestEquityPoint {
  date: string;
  equityInr: number;
  fixedEquityInr: number;
  spotClose: number;
  dayPnlInr: number;
}

export interface Backtest1YearSummary {
  dateFrom: string;
  dateTo: string;
  totalTradingDays: number;
  actual1mDays: number;
  actual5mDays: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRatePct: number;
  sweepTradesCount: number;
  sweepWinRatePct: number;
  netPnlInr: number;
  fixed1to3NetPnlInr: number;
  tslExtraPnlInr: number;
  grossProfitInr: number;
  grossLossInr: number;
  profitFactor: number;
  maxDrawdownInr: number;
  avgWinInr: number;
  avgLossInr: number;
  expectancyPerTradeInr: number;
  bestDayInr: number;
  worstDayInr: number;
  estimatedCapitalInr: number;
  roiPct: number;
  monthlyBreakdown: BacktestMonthSummary[];
  equityCurve: BacktestEquityPoint[];
  trades: BacktestTradeRecord[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return 0.5 * (1 + sign * y);
}

function getExpiryPrefixFromDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  const wd = base.getUTCDay();
  const daysToTue = (2 - wd + 7) % 7;
  base.setUTCDate(base.getUTCDate() + daysToTue);
  const yy = String(base.getUTCFullYear()).slice(-2);
  const mon = base.getUTCMonth() + 1;
  const monCode = mon === 10 ? 'O' : mon === 11 ? 'N' : mon === 12 ? 'D' : String(mon);
  const dd = String(base.getUTCDate()).padStart(2, '0');
  return `NIFTY${yy}${monCode}${dd}`;
}

function getRemainingTradingDaysForBar(weekday: number, timeStr: string): number {
  const [hh, mm] = timeStr.split(':').map(Number);
  const minsOfDay = hh * 60 + mm;
  const marketOpen = 9 * 60 + 15;
  const marketClose = 15 * 60 + 30;
  const sessionMins = marketClose - marketOpen;
  let daysToTue = (2 - weekday + 7) % 7;
  if (daysToTue === 0 && minsOfDay >= marketClose) {
    daysToTue = 7;
  }
  let remDays = 0;
  if (minsOfDay <= marketOpen) remDays += 1.0;
  else if (minsOfDay < marketClose) remDays += (marketClose - minsOfDay) / sessionMins;
  for (let offset = 1; offset <= daysToTue; offset++) {
    const wd = (weekday + offset) % 7;
    if (wd >= 1 && wd <= 5) remDays += 1.0;
  }
  return Math.max(0.025, remDays);
}

function bsOptionLtp(
  spot: number,
  strike: number,
  side: 'CE' | 'PE',
  remDays: number,
  ivPct: number
): number {
  const forward = spot + 25;
  const T = Math.max(0.025, remDays) / 252.0;
  const sqrtT = Math.sqrt(T);
  const baseSigma = Math.max(0.06, Math.min(0.65, ivPct / 100));
  const relDist = Math.abs(forward - strike) / Math.max(1, forward);
  const sigma = baseSigma * (1 + Math.min(0.22, relDist * 6.5));
  const d1 = (Math.log(forward / strike) + 0.5 * sigma * sigma * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const price =
    side === 'CE'
      ? forward * normCdf(d1) - strike * normCdf(d2)
      : strike * normCdf(-d2) - forward * normCdf(-d1);
  return round2(Math.max(0.5, price));
}

function pickStrikeIn30to50(
  spot: number,
  side: 'CE' | 'PE',
  remDays: number,
  ivPct: number
): { strike: number; ltp: number; inBand: boolean } {
  const atm = Math.round(spot / 50) * 50;
  const candidates: Array<{ strike: number; ltp: number }> = [];
  for (let s = atm - 1500; s <= atm + 1500; s += 50) {
    candidates.push({ strike: s, ltp: bsOptionLtp(spot, s, side, remDays, ivPct) });
  }
  const inBand = candidates.filter((c) => c.ltp > 30 && c.ltp < 50);
  if (inBand.length > 0) {
    const best = inBand.sort((a, b) => b.ltp - a.ltp)[0];
    return { ...best, inBand: true };
  }
  const below50 = candidates.filter((c) => c.ltp > 0 && c.ltp < 50);
  if (below50.length > 0) {
    const best = below50.sort((a, b) => b.ltp - a.ltp)[0];
    return { ...best, inBand: false };
  }
  const lowest = candidates.sort((a, b) => a.ltp - b.ltp)[0];
  return { ...lowest, inBand: false };
}

interface DayTradeOut {
  symbol: string;
  side: 'CE' | 'PE';
  lots: number;
  entryTime: string;
  entryPrice: number;
  exitTime: string;
  exitPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  peakLtp: number;
  pnlPoints: number;
  pnlInr: number;
  exitReason: string;
}

function aggregateBarsToFiveMin(rawBars: HistoricalIntradayBar[]): HistoricalIntradayBar[] {
  const buckets = new Map<string, HistoricalIntradayBar[]>();
  for (const b of rawBars) {
    const [hh, mm] = b.timeStr.split(':').map(Number);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue;
    const bucketStr = `${String(hh).padStart(2, '0')}:${String(Math.floor(mm / 5) * 5).padStart(2, '0')}`;
    const arr = buckets.get(bucketStr) ?? [];
    arr.push(b);
    buckets.set(bucketStr, arr);
  }
  const out: HistoricalIntradayBar[] = [];
  for (const [timeStr, list] of buckets.entries()) {
    if (list.length < 5 && timeStr < '15:25') continue;
    out.push({
      timeStr,
      open: list[0].open,
      high: Math.max(...list.map((x) => x.high)),
      low: Math.min(...list.map((x) => x.low)),
      close: list[list.length - 1].close,
    });
  }
  return out;
}

function simulateSingleDay(
  day: HistoricalDayInput,
  params: BacktestParams,
  useLastLotTsl: boolean,
  priorCloses: number[] = []
): { redBarTime: string; trades: DayTradeOut[] } {
  // All entries, exits, sweeps, strike locks & option confirmations execute strictly on 5-minute candles only
  const bars = day.resolution === '5m-actual' ? day.bars : aggregateBarsToFiveMin(day.bars);
  if (bars.length < 3) return { redBarTime: '-', trades: [] };

  const closeWindow: number[] = priorCloses.slice(-35);
  const prefix = getExpiryPrefixFromDate(day.dateStr);
  const iv = Math.max(8, Math.min(45, round2(day.vix)));

  let redHigh = 0;
  let redLow = 0;
  let redMid = 0;
  let redBarTime = '-';
  let locked = false;

  let ceStrike = 0;
  let peStrike = 0;
  let ceSymbol = '';
  let peSymbol = '';

  let brokeLowPrev = false;
  let brokeHighPrev = false;
  let sweepFired = false;
  let peArmed = true;
  let ceArmed = true;

  type OptBar = { timeStr: string; open: number; high: number; low: number; close: number };
  type OptRed5m = { high: number; mid: number; low: number };
  const ceOptHistory: OptBar[] = [];
  const peOptHistory: OptBar[] = [];
  let ceOptRed5m: OptRed5m | null = null;
  let peOptRed5m: OptRed5m | null = null;

  interface OpenPos {
    side: 'CE' | 'PE';
    strike: number;
    symbol: string;
    entryTime: string;
    entryPrice: number;
    stopLoss: number;
    target1: number;
    target2: number;
    riskPts: number;
    remainingLots: number;
    t1Booked: boolean;
    tslActive: boolean;
    peakLtp: number;
  }

  let activePos: OpenPos | null = null;
  const trades: DayTradeOut[] = [];
  let tradeCounter = 0;
  const maxTrades = typeof params.maxTradesPerDay === 'number' ? params.maxTradesPerDay : 2;
  const canOpenNewTrade = () => maxTrades === 0 || tradeCounter < maxTrades;

  const closeLeg = (pos: OpenPos, exitTime: string, exitPrice: number, lotsClosed: number, reason: string) => {
    const pts = round2(exitPrice - pos.entryPrice);
    const inr = round2(pts * lotsClosed * params.lotSize);
    trades.push({
      symbol: pos.symbol,
      side: pos.side,
      lots: lotsClosed,
      entryTime: pos.entryTime,
      entryPrice: pos.entryPrice,
      exitTime,
      exitPrice,
      stopLoss: pos.stopLoss,
      target1: pos.target1,
      target2: pos.target2,
      peakLtp: pos.peakLtp,
      pnlPoints: pts,
      pnlInr: inr,
      exitReason: reason,
    });
  };

  const openLeg = (side: 'CE' | 'PE', bar: HistoricalIntradayBar, lotsCount: number): OpenPos | null => {
    const strike = side === 'CE' ? ceStrike : peStrike;
    const symbol = side === 'CE' ? ceSymbol : peSymbol;
    const remDays = getRemainingTradingDaysForBar(day.weekday, bar.timeStr);
    const optOpen = bsOptionLtp(bar.open, strike, side, remDays, iv);
    const entryLtp = bsOptionLtp(bar.close, strike, side, remDays, iv);
    if (entryLtp <= 30 || entryLtp >= 50 || entryLtp <= optOpen) return null;

    const requestedRisk = Math.max(1, round2(params.maxRiskPts));
    const stopLoss = round2(Math.max(1, entryLtp - requestedRisk));
    const risk = Math.max(1, round2(entryLtp - stopLoss));
    tradeCounter += 1;
    return {
      side,
      strike,
      symbol,
      entryTime: bar.timeStr,
      entryPrice: entryLtp,
      stopLoss,
      target1: round2(entryLtp + risk * 2),
      target2: round2(entryLtp + risk * 3),
      riskPts: risk,
      remainingLots: lotsCount,
      t1Booked: false,
      tslActive: false,
      peakLtp: entryLtp,
    };
  };

  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    // Maintain rolling SMA-30 / SMA-31 cloud across every bar (including 09:15 and lock bar)
    closeWindow.push(bar.close);
    if (closeWindow.length > 35) closeWindow.shift();
    const w30 = closeWindow.slice(-30);
    const w31 = closeWindow.slice(-31);
    const sma30 = w30.reduce((sum, v) => sum + v, 0) / w30.length;
    const sma31 = w31.reduce((sum, v) => sum + v, 0) / w31.length;
    // Match SpotChart.tsx cloud color: Green (Bullish) = sma30 >= sma31, Red (Bearish) = sma30 < sma31
    const smaBullish = sma30 >= sma31;
    const smaBearish = sma30 < sma31;

    // Never mark or trade based on the 1st opening candle (09:15) in either 1m or 5m
    if (bar.timeStr === '09:15' || i === 0) continue;

    // Lock 1st 5-Min Red Bar (>= 09:20, strictly ignoring the 09:15 1st 5m candle)
    if (!locked) {
      if (bar.timeStr >= '09:20' && bar.close < bar.open) {
        locked = true;
        redBarTime = bar.timeStr;
        redHigh = bar.high;
        redLow = bar.low;
        redMid = round2((bar.high + bar.low) / 2);
        const remDays = getRemainingTradingDaysForBar(day.weekday, bar.timeStr);
        const cePick = pickStrikeIn30to50(bar.close, 'CE', remDays, iv);
        const pePick = pickStrikeIn30to50(bar.close, 'PE', remDays, iv);
        ceStrike = cePick.strike;
        peStrike = pePick.strike;
        ceSymbol = `${prefix}${ceStrike}CE`;
        peSymbol = `${prefix}${peStrike}PE`;
      }
      continue;
    }

    let closedThisBar = false;
    if (activePos) {
      const remDays = getRemainingTradingDaysForBar(day.weekday, bar.timeStr);
      const ltp = bsOptionLtp(bar.close, activePos.strike, activePos.side, remDays, iv);
      const optHigh = Math.max(
        bsOptionLtp(bar.high, activePos.strike, activePos.side, remDays, iv),
        bsOptionLtp(bar.low, activePos.strike, activePos.side, remDays, iv),
        ltp
      );
      const optLow = Math.min(
        bsOptionLtp(bar.high, activePos.strike, activePos.side, remDays, iv),
        bsOptionLtp(bar.low, activePos.strike, activePos.side, remDays, iv),
        ltp
      );
      activePos.peakLtp = Math.max(activePos.peakLtp, optHigh);

      if (optLow <= activePos.stopLoss) {
        const reason = activePos.tslActive
          ? 'Last-Lot Profit-Lock TSL Hit'
          : activePos.t1Booked
          ? 'Breakeven Cost SL Hit'
          : 'Stop-Loss Hit';
        closeLeg(activePos, bar.timeStr, activePos.stopLoss, activePos.remainingLots, reason);
        activePos = null;
        closedThisBar = true;
      } else {
        if (!activePos.t1Booked && optHigh >= activePos.target1) {
          const bookLots =
            activePos.remainingLots > 1
              ? Math.max(1, activePos.remainingLots - 1)
              : useLastLotTsl
              ? 0
              : activePos.remainingLots;
          if (bookLots > 0) {
            closeLeg(activePos, bar.timeStr, activePos.target1, bookLots, 'Target 1 (1:2 RR) Partial Book');
            activePos.remainingLots -= bookLots;
          }
          activePos.t1Booked = true;
          activePos.stopLoss = activePos.entryPrice;
          if (activePos.remainingLots === 0) {
            activePos = null;
            closedThisBar = true;
          }
        }

        if (activePos && activePos.remainingLots > 0) {
          if (useLastLotTsl) {
            if (!activePos.tslActive && optHigh >= activePos.target2) {
              activePos.tslActive = true;
            }
            if (activePos.tslActive) {
              const tslGap = Math.max(4, round2(activePos.riskPts * 0.45));
              const profitFloor = round2(
                activePos.entryPrice + (activePos.peakLtp - activePos.entryPrice) * 0.72
              );
              const nextTsl = round2(
                Math.max(activePos.stopLoss, activePos.target1, activePos.peakLtp - tslGap, profitFloor)
              );
              if (nextTsl > activePos.stopLoss) {
                activePos.stopLoss = nextTsl;
              }
            }
          } else if (optHigh >= activePos.target2) {
            closeLeg(activePos, bar.timeStr, activePos.target2, activePos.remainingLots, 'Target 2 (1:3 RR) Full Exit');
            activePos = null;
            closedThisBar = true;
          }
        }
      }
    }

    if (activePos && activePos.side === 'CE' && bar.close < redLow) {
      const remDays = getRemainingTradingDaysForBar(day.weekday, bar.timeStr);
      const exitLtp = bsOptionLtp(bar.close, activePos.strike, 'CE', remDays, iv);
      closeLeg(activePos, bar.timeStr, exitLtp, activePos.remainingLots, 'Opposite 5m Red Bar Low Breakdown Exit');
      activePos = null;
      closedThisBar = true;
    } else if (activePos && activePos.side === 'PE' && bar.close > redHigh) {
      const remDays = getRemainingTradingDaysForBar(day.weekday, bar.timeStr);
      const exitLtp = bsOptionLtp(bar.close, activePos.strike, 'PE', remDays, iv);
      closeLeg(activePos, bar.timeStr, exitLtp, activePos.remainingLots, 'Opposite 5m Red Bar High Breakout Exit');
      activePos = null;
      closedThisBar = true;
    }

    if (bar.close < redLow) brokeLowPrev = true;
    if (bar.close > redHigh) brokeHighPrev = true;

    const getOptBar = (side: 'CE' | 'PE', b: HistoricalIntradayBar): OptBar => {
      const strike = side === 'CE' ? ceStrike : peStrike;
      const remDays = getRemainingTradingDaysForBar(day.weekday, b.timeStr);
      const o = bsOptionLtp(b.open, strike, side, remDays, iv);
      const c = bsOptionLtp(b.close, strike, side, remDays, iv);
      const p1 = bsOptionLtp(b.high, strike, side, remDays, iv);
      const p2 = bsOptionLtp(b.low, strike, side, remDays, iv);
      return { timeStr: b.timeStr, open: o, high: Math.max(o, c, p1, p2), low: Math.min(o, c, p1, p2), close: c };
    };

    if (ceOptHistory.length === 0 && i > 0) {
      for (let k = 0; k < i; k++) {
        const prevBar = bars[k];
        if (prevBar.timeStr < '09:15') continue;
        ceOptHistory.push(getOptBar('CE', prevBar));
        peOptHistory.push(getOptBar('PE', prevBar));
      }
    }
    const ceOptBar = getOptBar('CE', bar);
    const peOptBar = getOptBar('PE', bar);
    ceOptHistory.push(ceOptBar);
    peOptHistory.push(peOptBar);

    const findOptRed5m = (hist: OptBar[]): OptRed5m | null => {
      const hit = hist.find((x) => x.timeStr >= '09:20' && x.close < x.open);
      return hit ? { high: hit.high, low: hit.low, mid: round2((hit.high + hit.low) / 2) } : null;
    };

    if (!ceOptRed5m) ceOptRed5m = findOptRed5m(ceOptHistory);
    if (!peOptRed5m) peOptRed5m = findOptRed5m(peOptHistory);

    const ensureEntryStrikeInBand = (side: 'CE' | 'PE'): boolean => {
      const remDays = getRemainingTradingDaysForBar(day.weekday, bar.timeStr);
      const curStrike = side === 'CE' ? ceStrike : peStrike;
      const curLtp = bsOptionLtp(bar.close, curStrike, side, remDays, iv);
      if (curLtp > 30 && curLtp < 50) return true;
      const picked = pickStrikeIn30to50(bar.close, side, remDays, iv);
      if (!picked.inBand) return false;
      if (side === 'CE') {
        ceStrike = picked.strike;
        ceSymbol = `${prefix}${picked.strike}CE`;
        ceOptHistory.length = 0;
        for (let k = 0; k <= i; k++) {
          if (bars[k].timeStr < '09:15') continue;
          ceOptHistory.push(getOptBar('CE', bars[k]));
        }
        ceOptRed5m = findOptRed5m(ceOptHistory);
      } else {
        peStrike = picked.strike;
        peSymbol = `${prefix}${picked.strike}PE`;
        peOptHistory.length = 0;
        for (let k = 0; k <= i; k++) {
          if (bars[k].timeStr < '09:15') continue;
          peOptHistory.push(getOptBar('PE', bars[k]));
        }
        peOptRed5m = findOptRed5m(peOptHistory);
      }
      return true;
    };

    const getCurOptBarForSide = (side: 'CE' | 'PE'): OptBar => {
      const hist = side === 'CE' ? ceOptHistory : peOptHistory;
      return hist[hist.length - 1] ?? getOptBar(side, bar);
    };

    const isOptClosedConfirmed = (side: 'CE' | 'PE', mode: 'ENTRY' | 'SWEEP'): boolean => {
      const optBar = getCurOptBarForSide(side);
      const optRed = side === 'CE' ? ceOptRed5m : peOptRed5m;
      if (!(optBar.close > optBar.open)) return false;
      if (!optRed) return true;
      return mode === 'ENTRY' ? optBar.close > optRed.high : optBar.close > optRed.mid;
    };

    if (brokeLowPrev && !sweepFired && bar.close > redMid) {
      const ceInBand = smaBullish ? ensureEntryStrikeInBand('CE') : false;
      if (!smaBullish || (ceInBand && isOptClosedConfirmed('CE', 'SWEEP'))) {
        sweepFired = true;
        if (activePos && activePos.side === 'PE') {
          const remDays = getRemainingTradingDaysForBar(day.weekday, bar.timeStr);
          const exitLtp = bsOptionLtp(bar.close, activePos.strike, 'PE', remDays, iv);
          closeLeg(activePos, bar.timeStr, exitLtp, activePos.remainingLots, 'Liquidity Sweep Reversal Exit');
          activePos = null;
        }
        if (canOpenNewTrade() && smaBullish && ceInBand) {
          const flipLots = params.enable2xFlip ? params.lots * 2 : params.lots;
          const opened = openLeg('CE', bar, flipLots);
          if (opened) {
            ceArmed = false;
            activePos = opened;
          }
        }
        continue;
      }
    }

    if (brokeHighPrev && !sweepFired && bar.close < redMid) {
      const peInBand = smaBearish ? ensureEntryStrikeInBand('PE') : false;
      if (!smaBearish || (peInBand && isOptClosedConfirmed('PE', 'SWEEP'))) {
        sweepFired = true;
        if (activePos && activePos.side === 'CE') {
          const remDays = getRemainingTradingDaysForBar(day.weekday, bar.timeStr);
          const exitLtp = bsOptionLtp(bar.close, activePos.strike, 'CE', remDays, iv);
          closeLeg(activePos, bar.timeStr, exitLtp, activePos.remainingLots, 'Liquidity Sweep Reversal Exit');
          activePos = null;
        }
        if (canOpenNewTrade() && smaBearish && peInBand) {
          const flipLots = params.enable2xFlip ? params.lots * 2 : params.lots;
          const opened = openLeg('PE', bar, flipLots);
          if (opened) {
            peArmed = false;
            activePos = opened;
          }
        }
        continue;
      }
    }

    if (bar.close >= redLow) peArmed = true;
    if (bar.close <= redHigh) ceArmed = true;

    if (!activePos && !closedThisBar && canOpenNewTrade() && bar.timeStr < '14:30') {
      if (peArmed && smaBearish && bar.close < redLow) {
        if (ensureEntryStrikeInBand('PE') && isOptClosedConfirmed('PE', 'ENTRY')) {
          const opened = openLeg('PE', bar, params.lots);
          if (opened) {
            peArmed = false;
            activePos = opened;
          }
        }
      } else if (ceArmed && smaBullish && bar.close > redHigh) {
        if (ensureEntryStrikeInBand('CE') && isOptClosedConfirmed('CE', 'ENTRY')) {
          const opened = openLeg('CE', bar, params.lots);
          if (opened) {
            ceArmed = false;
            activePos = opened;
          }
        }
      }
    }
  }

  if (activePos) {
    const lastBar = bars[bars.length - 1];
    const remDays = getRemainingTradingDaysForBar(day.weekday, lastBar.timeStr);
    const exitLtp = bsOptionLtp(lastBar.close, activePos.strike, activePos.side, remDays, iv);
    closeLeg(
      activePos,
      lastBar.timeStr,
      exitLtp,
      activePos.remainingLots,
      activePos.tslActive ? '15:25 Runner Square-Off (TSL Active)' : 'Intraday Square-Off (15:25)'
    );
  }

  return { redBarTime, trades };
}

export function runOneYearBacktest(
  days: HistoricalDayInput[],
  params: BacktestParams
): Backtest1YearSummary {
  const sortedDays = [...days].sort((a, b) => a.dateStr.localeCompare(b.dateStr));
  const trades: BacktestTradeRecord[] = [];
  const monthMap = new Map<string, BacktestMonthSummary>();
  const equityCurve: BacktestEquityPoint[] = [];

  let tradeId = 0;
  let runningEq = 0;
  let fixedRunningEq = 0;
  let peakEq = 0;
  let maxDrawdownInr = 0;
  let grossProfitInr = 0;
  let grossLossInr = 0;
  let bestDayInr = -Infinity;
  let worstDayInr = Infinity;
  let actual1mDays = 0;
  let actual5mDays = 0;
  let sweepTradesCount = 0;
  let sweepWins = 0;

  let priorCloses: number[] = [];

  for (const day of sortedDays) {
    if (day.resolution === '1m-actual') actual1mDays += 1;
    else actual5mDays += 1;

    const primaryRes = simulateSingleDay(day, params, params.enableLastLotTsl, priorCloses);
    const fixedRes = params.enableLastLotTsl
      ? simulateSingleDay(day, params, false, priorCloses)
      : primaryRes;
    const day5mBars = day.resolution === '5m-actual' ? day.bars : aggregateBarsToFiveMin(day.bars);
    priorCloses = priorCloses.concat(day5mBars.map((b) => b.close)).slice(-35);

    const dayPnl = round2(primaryRes.trades.reduce((acc, t) => acc + t.pnlInr, 0));
    const fixedDayPnl = round2(fixedRes.trades.reduce((acc, t) => acc + t.pnlInr, 0));

    runningEq = round2(runningEq + dayPnl);
    fixedRunningEq = round2(fixedRunningEq + fixedDayPnl);
    if (runningEq > peakEq) peakEq = runningEq;
    const dd = round2(peakEq - runningEq);
    if (dd > maxDrawdownInr) maxDrawdownInr = dd;

    if (dayPnl > bestDayInr) bestDayInr = dayPnl;
    if (dayPnl < worstDayInr) worstDayInr = dayPnl;

    for (const t of primaryRes.trades) {
      tradeId += 1;
      if (t.pnlInr >= 0) grossProfitInr = round2(grossProfitInr + t.pnlInr);
      else grossLossInr = round2(grossLossInr + Math.abs(t.pnlInr));

      if (t.exitReason.includes('Sweep') || t.lots > params.lots) {
        sweepTradesCount += 1;
        if (t.pnlInr > 0) sweepWins += 1;
      }

      const cumBefore = trades.length > 0 ? trades[trades.length - 1].cumulativePnlInr : 0;
      trades.push({
        id: tradeId,
        date: day.dateStr,
        resolution: day.resolution,
        vix: day.vix,
        redBarTime: primaryRes.redBarTime,
        symbol: t.symbol,
        side: t.side,
        lots: t.lots,
        qty: t.lots * params.lotSize,
        entryTime: t.entryTime,
        entryPrice: t.entryPrice,
        exitTime: t.exitTime,
        exitPrice: t.exitPrice,
        stopLoss: t.stopLoss,
        target1: t.target1,
        target2: t.target2,
        peakLtp: t.peakLtp,
        pnlPoints: t.pnlPoints,
        pnlInr: t.pnlInr,
        exitReason: t.exitReason,
        cumulativePnlInr: round2(cumBefore + t.pnlInr),
      });
    }

    const month = day.dateStr.slice(0, 7);
    const mEntry = monthMap.get(month) ?? {
      month,
      days: 0,
      trades: 0,
      wins: 0,
      netPnlInr: 0,
      fixed1to3PnlInr: 0,
      tslBoostInr: 0,
    };
    mEntry.days += 1;
    mEntry.trades += primaryRes.trades.length;
    mEntry.wins += primaryRes.trades.filter((t) => t.pnlInr > 0).length;
    mEntry.netPnlInr = round2(mEntry.netPnlInr + dayPnl);
    mEntry.fixed1to3PnlInr = round2(mEntry.fixed1to3PnlInr + fixedDayPnl);
    mEntry.tslBoostInr = round2(mEntry.netPnlInr - mEntry.fixed1to3PnlInr);
    monthMap.set(month, mEntry);

    const lastSpot = day.bars[day.bars.length - 1]?.close ?? 0;
    equityCurve.push({
      date: day.dateStr,
      equityInr: runningEq,
      fixedEquityInr: fixedRunningEq,
      spotClose: lastSpot,
      dayPnlInr: dayPnl,
    });
  }

  const winningTrades = trades.filter((t) => t.pnlInr > 0).length;
  const losingTrades = trades.filter((t) => t.pnlInr <= 0).length;
  const totalTrades = trades.length;
  const winRatePct = totalTrades > 0 ? round2((winningTrades / totalTrades) * 100) : 0;
  const sweepWinRatePct = sweepTradesCount > 0 ? round2((sweepWins / sweepTradesCount) * 100) : 0;
  const profitFactor =
    grossLossInr > 0 ? round2(grossProfitInr / grossLossInr) : grossProfitInr > 0 ? 99 : 0;
  const avgWinInr = winningTrades > 0 ? round2(grossProfitInr / winningTrades) : 0;
  const avgLossInr = losingTrades > 0 ? round2(grossLossInr / losingTrades) : 0;
  const expectancyPerTradeInr = totalTrades > 0 ? round2(runningEq / totalTrades) : 0;
  const estimatedCapitalInr = Math.round(
    45 * (params.enable2xFlip ? params.lots * 2 : params.lots) * params.lotSize * 1.25
  );
  const roiPct = estimatedCapitalInr > 0 ? round2((runningEq / estimatedCapitalInr) * 100) : 0;

  return {
    dateFrom: sortedDays[0]?.dateStr ?? '',
    dateTo: sortedDays[sortedDays.length - 1]?.dateStr ?? '',
    totalTradingDays: sortedDays.length,
    actual1mDays,
    actual5mDays,
    totalTrades,
    winningTrades,
    losingTrades,
    winRatePct,
    sweepTradesCount,
    sweepWinRatePct,
    netPnlInr: runningEq,
    fixed1to3NetPnlInr: fixedRunningEq,
    tslExtraPnlInr: round2(runningEq - fixedRunningEq),
    grossProfitInr,
    grossLossInr,
    profitFactor,
    maxDrawdownInr,
    avgWinInr,
    avgLossInr,
    expectancyPerTradeInr,
    bestDayInr: bestDayInr === -Infinity ? 0 : round2(bestDayInr),
    worstDayInr: worstDayInr === Infinity ? 0 : round2(worstDayInr),
    estimatedCapitalInr,
    roiPct,
    monthlyBreakdown: Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
    equityCurve,
    trades,
  };
}
