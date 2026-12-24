import { formatBrokerStrikeLabel } from '../utils/marketTime';

export interface Candle {
  idx: number;
  timeStr: string;
  isSession: boolean; // false for prior-day warm-up bars, true for 09:15+
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  isClosed: boolean;
  sma30: number;
  sma31: number;
  atr14?: number;
  adx14?: number;
  plusDi14?: number;
  minusDi14?: number;
  chop14?: number;
}

export interface FiveMinCandle {
  timeStr: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  isClosed: boolean;
  sma30: number;
  sma31: number;
  atr14?: number;
  adx14?: number;
  plusDi14?: number;
  minusDi14?: number;
  chop14?: number;
}

export interface MomentumTimeframeMetrics {
  atr14: number;
  atrBaseline: number;
  atrRatio: number;
  volatilityLabel: 'EXPANDING' | 'NORMAL' | 'COMPRESSED';
  adx14: number;
  plusDi14: number;
  minusDi14: number;
  directionBias: 'BULL' | 'BEAR' | 'FLAT';
  chop14: number;
  chopLabel: 'TRENDING' | 'MIXED' | 'CHOPPY';
  barsAvailable: number;
  warmedUp: boolean;
}

export type MomentumRegime = 'HIGH_MOMENTUM' | 'TRENDING' | 'MODERATE' | 'CHOPPY';

export interface MomentumSnapshot {
  m1: MomentumTimeframeMetrics;
  m5: MomentumTimeframeMetrics;
  regime: MomentumRegime;
  headline: string;
  detail: string;
}

export interface RedBarReference {
  timeframe: '1-MIN' | '5-MIN';
  barTime: string;
  open: number;
  high: number;
  low: number;
  close: number;
  mid: number;
}

export interface OptionChainRow {
  strike: number;
  ceSymbol: string;
  ceLtp: number;
  ceDelta: number;
  peSymbol: string;
  peLtp: number;
  peDelta: number;
  isLockedCe: boolean;
  isLockedPe: boolean;
}

export interface LockCandidateSnapshot {
  symbol: string;
  strike: number;
  ltp: number;
  selected: boolean;
}

export interface SelectedStrikes {
  ceSymbol: string;
  ceStrike: number;
  ceEntryScanLtp: number;
  peSymbol: string;
  peStrike: number;
  peEntryScanLtp: number;
  lockedAtTime: string;
  ceCandidates?: LockCandidateSnapshot[];
  peCandidates?: LockCandidateSnapshot[];
}

export interface ActivePosition {
  tradeId: number;
  side: 'CE' | 'PE';
  symbol: string;
  entryTime: string;
  entryPrice: number;
  currentLtp: number;
  stopLoss: number;
  target1: number;
  target2: number;
  lots: number;
  lotSize: number;
  remainingLots: number;
  reason: string;
  t1Booked: boolean;
  tslActive: boolean;
  peakLtp: number;
  riskPts: number;
  realizedPnl: number;
  unrealizedPnl: number;
  entryAtr14?: number;
  entryAdx14?: number;
  entryPlusDi14?: number;
  entryMinusDi14?: number;
  entryChop14?: number;
}

export interface ClosedTrade {
  tradeId: number;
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
  pnlPoints: number;
  pnlInr: number;
  exitReason: string;
  entryAtr14?: number;
  entryAdx14?: number;
  entryPlusDi14?: number;
  entryMinusDi14?: number;
  entryChop14?: number;
}

export type AlertCategory = 'INFO' | 'LOCK' | 'STRIKE' | 'SIGNAL' | 'SWEEP' | 'TARGET' | 'EXIT';

export interface StrategyAlert {
  id: string;
  timeStr: string;
  category: AlertCategory;
  title: string;
  detail: string;
  symbol?: string;
  secondarySymbol?: string;
  entryPrice?: number;
  stopLoss?: number;
  target1?: number;
  target2?: number;
  lots?: number;
  qty?: number;
}

export interface LiveChainRow {
  strike: number;
  ceSymbol: string;
  ceLtp: number;
  ceDelta: number;
  peSymbol: string;
  peLtp: number;
  peDelta: number;
}

export type FyersChainRow = LiveChainRow;

export type OptionChainSourceType = 'FYERS_LIVE' | 'NSE_LIVE' | 'ESTIMATED_BS';

export type RealOptionOhlcTuple = [number, number, number, number]; // [open, high, low, close]

export interface LiveChainOverride {
  indiaVix?: number | null;
  impliedIvPct?: number | null;
  forwardBasis?: number | null;
  optionChainSource?: OptionChainSourceType;
  liveRows?: LiveChainRow[] | null;
  fyersRows?: LiveChainRow[] | null;
  todayDateIst?: string;
  expiryDateStr?: string | null;
  lockedStrikes?: SelectedStrikes | null;
  recordedMinuteQuotes?: Record<string, Record<number, { ceLtp: number; peLtp: number }>>;
  /** Real exchange-traded 1-minute OHLC option candles indexed by contract symbol -> HH:MM -> [open, high, low, close] */
  realOptionCandles?: Record<string, Record<string, RealOptionOhlcTuple>> | null;
  runningBar?: {
    timeStr: string;
    open: number;
    high: number;
    low: number;
    close: number;
  } | null;
}

export interface StrategyParams {
  expiryPrefix: string;
  lotSize: number;
  lots: number;
  maxRiskPts: number;
  enable2xFlip: boolean;
  enableLastLotTsl?: boolean;
  maxTradesPerDay?: number; // 0 = unlimited, default 2
  customCeStrike?: number | null;
  customPeStrike?: number | null;
  customSlByTrade?: Record<string, number>; // key: `${tradeId}-${entryTime}`
}

export interface OptionCandle {
  timeStr: string;
  open: number;
  high: number;
  low: number;
  close: number;
  isClosed?: boolean;
  sma30?: number;
  sma31?: number;
}

export interface SimulationSnapshot {
  stepIndex: number; // 0 = before 09:15, 1..31 = 09:15..09:45
  totalSessionBars: number;
  currentTimeStr: string;
  spotClose: number;
  sma30: number;
  sma31: number;
  sessionCandles: Candle[];
  fiveMinCandles: FiveMinCandle[];
  redBar1m: RedBarReference | null;
  redBar5m: RedBarReference | null;
  selectedStrikes: SelectedStrikes | null;
  optionChain: OptionChainRow[];
  optionChainSource: OptionChainSourceType;
  realFnoOptionData?: boolean;
  indiaVixUsed: number;
  impliedIvUsed: number;
  remainingDteDays: number;
  activePosition: ActivePosition | null;
  closedTrades: ClosedTrade[];
  alerts: StrategyAlert[];
  totalRealizedPnl: number;
  totalUnrealizedPnl: number;
  ceLiveLtp: number | null;
  peLiveLtp: number | null;
  ceCandles: OptionCandle[];
  peCandles: OptionCandle[];
  ceFiveMinCandles: OptionCandle[];
  peFiveMinCandles: OptionCandle[];
  ceRunningBar: OptionCandle | null;
  peRunningBar: OptionCandle | null;
  ceRedBar1m: RedBarReference | null;
  ceRedBar5m: RedBarReference | null;
  peRedBar1m: RedBarReference | null;
  peRedBar5m: RedBarReference | null;
  momentum: MomentumSnapshot;
}

const SESSION_BARS_RAW: Array<[string, number, number, number, number, number]> = [
  ['09:15', 25920.0, 25965.0, 25895.0, 25910.0, 245000],
  ['09:16', 25912.0, 25942.0, 25905.0, 25938.0, 182000],
  ['09:17', 25939.0, 25954.0, 25916.0, 25922.0, 174000],
  ['09:18', 25922.5, 25936.0, 25917.5, 25929.0, 132000],
  ['09:19', 25929.0, 25944.0, 25921.0, 25932.0, 128000],
  ['09:20', 25932.0, 25948.0, 25920.0, 25924.0, 141000],
  ['09:21', 25923.5, 25926.0, 25905.0, 25908.5, 198000],
  ['09:22', 25908.5, 25914.0, 25899.0, 25904.0, 186000],
  ['09:23', 25904.0, 25915.0, 25901.5, 25912.0, 165000],
  ['09:24', 25912.0, 25928.0, 25910.0, 25922.0, 158000],
  ['09:25', 25922.5, 25944.0, 25921.0, 25941.0, 212000],
  ['09:26', 25941.0, 25953.0, 25936.0, 25951.5, 179000],
  ['09:27', 25951.5, 25967.0, 25949.0, 25962.0, 226000],
  ['09:28', 25962.0, 25974.0, 25957.0, 25970.5, 194000],
  ['09:29', 25970.5, 25982.0, 25965.0, 25978.0, 181000],
  ['09:30', 25978.0, 25989.0, 25972.0, 25984.5, 175000],
  ['09:31', 25984.5, 25995.0, 25979.0, 25991.0, 169000],
  ['09:32', 25991.0, 25998.0, 25983.0, 25986.0, 152000],
  ['09:33', 25986.0, 26002.0, 25984.5, 25999.0, 177000],
  ['09:34', 25999.0, 26014.0, 25996.0, 26010.5, 204000],
  ['09:35', 26010.5, 26022.0, 26005.0, 26018.0, 191000],
  ['09:36', 26018.0, 26026.0, 26011.0, 26023.0, 168000],
  ['09:37', 26023.0, 26034.0, 26019.0, 26031.5, 184000],
  ['09:38', 26031.5, 26045.0, 26028.0, 26041.0, 210000],
  ['09:39', 26041.0, 26052.0, 26037.0, 26048.5, 198000],
  ['09:40', 26048.5, 26056.0, 26041.0, 26044.0, 156000],
  ['09:41', 26044.0, 26051.0, 26038.0, 26047.0, 144000],
  ['09:42', 26047.0, 26055.0, 26042.0, 26052.0, 149000],
  ['09:43', 26052.0, 26059.0, 26046.0, 26055.5, 151000],
  ['09:44', 26055.5, 26063.0, 26049.0, 26058.0, 162000],
  ['09:45', 26058.0, 26065.0, 26051.0, 26060.5, 155000],
];

export const TOTAL_SESSION_BARS = SESSION_BARS_RAW.length;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export type RawBarTuple = [string, number, number, number, number, number];

export function buildFullDataset(
  customBars?: RawBarTuple[],
  warmupBars?: RawBarTuple[]
): { candles: Candle[]; warmupCount: number } {
  const rawBars: Array<{
    timeStr: string;
    isSession: boolean;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  }> = [];

  if (warmupBars && warmupBars.length > 0) {
    for (const [timeStr, open, high, low, close, volume] of warmupBars) {
      rawBars.push({
        timeStr,
        isSession: false,
        open,
        high,
        low,
        close,
        volume,
      });
    }
  } else {
    // 35 prior-session warm-up candles so SMA-30 and SMA-31 are active at 09:15
    let price = customBars && customBars.length > 0 ? customBars[0][1] - 15 : 25905.0;
    for (let i = 0; i < 35; i++) {
      const mins = 55 + i;
      const hh = 14 + Math.floor(mins / 60);
      const mm = mins % 60;
      const tStr = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      const delta = round2(Math.sin(i * 0.35) * 3.5 + 0.45);
      const o = round2(price);
      const c = round2(price + delta);
      const h = round2(Math.max(o, c) + 4.5);
      const l = round2(Math.min(o, c) - 4.0);
      rawBars.push({
        timeStr: tStr,
        isSession: false,
        open: o,
        high: h,
        low: l,
        close: c,
        volume: 95000 + i * 400,
      });
      price = c;
    }
  }

  const warmupCount = rawBars.length;
  const activeBars = customBars && customBars.length > 0 ? customBars : SESSION_BARS_RAW;
  for (const [timeStr, open, high, low, close, volume] of activeBars) {
    rawBars.push({
      timeStr,
      isSession: true,
      open,
      high,
      low,
      close,
      volume,
    });
  }

  const candles = rawBars.map((bar, idx) => {
    const start30 = Math.max(0, idx - 29);
    const slice30 = rawBars.slice(start30, idx + 1);
    const sma30 = round2(slice30.reduce((acc, b) => acc + b.close, 0) / slice30.length);

    const start31 = Math.max(0, idx - 30);
    const slice31 = rawBars.slice(start31, idx + 1);
    const sma31 = round2(slice31.reduce((acc, b) => acc + b.close, 0) / slice31.length);

    return {
      idx,
      ...bar,
      isClosed: true,
      sma30,
      sma31,
    };
  });

  const mom1m = computeMomentumSeries(candles, 14);
  const enrichedCandles: Candle[] = candles.map((c, idx) => ({
    ...c,
    ...mom1m[idx],
  }));

  return { candles: enrichedCandles, warmupCount };
}

interface MomentumBarInput {
  high: number;
  low: number;
  close: number;
}

interface MomentumBarOutput {
  atr14: number;
  adx14: number;
  plusDi14: number;
  minusDi14: number;
  chop14: number;
}

function computeMomentumSeries(bars: MomentumBarInput[], period: number = 14): MomentumBarOutput[] {
  const n = bars.length;
  if (n === 0) return [];

  const tr: number[] = new Array(n).fill(0);
  const plusDm: number[] = new Array(n).fill(0);
  const minusDm: number[] = new Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    const cur = bars[i];
    if (i === 0) {
      tr[i] = Math.max(0, cur.high - cur.low);
      continue;
    }
    const prev = bars[i - 1];
    tr[i] = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close)
    );
    const upMove = cur.high - prev.high;
    const downMove = prev.low - cur.low;
    plusDm[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    minusDm[i] = downMove > upMove && downMove > 0 ? downMove : 0;
  }

  const out: MomentumBarOutput[] = new Array(n);
  const dxArr: number[] = new Array(n).fill(0);

  let smTr = 0;
  let smPlus = 0;
  let smMinus = 0;
  let smAdx = 0;
  let dxSeedCount = 0;
  let dxSeedSum = 0;

  for (let i = 0; i < n; i++) {
    let atrVal = 0;
    let pDi = 0;
    let mDi = 0;

    if (i === 0) {
      atrVal = tr[0];
      dxArr[0] = 0;
    } else if (i < period) {
      // Early warm-up fallback so indicators are smooth and NaN-free before 14 bars exist
      let sumTr = 0;
      let sumP = 0;
      let sumM = 0;
      for (let k = 1; k <= i; k++) {
        sumTr += tr[k];
        sumP += plusDm[k];
        sumM += minusDm[k];
      }
      atrVal = sumTr / i;
      pDi = sumTr > 1e-9 ? (100 * sumP) / sumTr : 0;
      mDi = sumTr > 1e-9 ? (100 * sumM) / sumTr : 0;
      const diSum = pDi + mDi;
      dxArr[i] = diSum > 1e-9 ? (100 * Math.abs(pDi - mDi)) / diSum : 0;
    } else if (i === period) {
      smTr = 0;
      smPlus = 0;
      smMinus = 0;
      for (let k = 1; k <= period; k++) {
        smTr += tr[k];
        smPlus += plusDm[k];
        smMinus += minusDm[k];
      }
      atrVal = smTr / period;
      pDi = smTr > 1e-9 ? (100 * smPlus) / smTr : 0;
      mDi = smTr > 1e-9 ? (100 * smMinus) / smTr : 0;
      const diSum = pDi + mDi;
      dxArr[i] = diSum > 1e-9 ? (100 * Math.abs(pDi - mDi)) / diSum : 0;
    } else {
      // Wilder's smoothing
      smTr = smTr - smTr / period + tr[i];
      smPlus = smPlus - smPlus / period + plusDm[i];
      smMinus = smMinus - smMinus / period + minusDm[i];
      atrVal = smTr / period;
      pDi = smTr > 1e-9 ? (100 * smPlus) / smTr : 0;
      mDi = smTr > 1e-9 ? (100 * smMinus) / smTr : 0;
      const diSum = pDi + mDi;
      dxArr[i] = diSum > 1e-9 ? (100 * Math.abs(pDi - mDi)) / diSum : 0;
    }

    let adxVal = 0;
    if (i < period) {
      let dSum = 0;
      for (let k = 1; k <= i; k++) dSum += dxArr[k];
      adxVal = i > 0 ? dSum / i : 0;
    } else {
      dxSeedCount += 1;
      if (dxSeedCount < period) {
        dxSeedSum += dxArr[i];
        adxVal = dxSeedSum / dxSeedCount;
      } else if (dxSeedCount === period) {
        dxSeedSum += dxArr[i];
        smAdx = dxSeedSum / period;
        adxVal = smAdx;
      } else {
        smAdx = (smAdx * (period - 1) + dxArr[i]) / period;
        adxVal = smAdx;
      }
    }

    // Standard Choppiness Index (14): 100 * log10(sum(TR) / (maxHigh - minLow)) / log10(window)
    const win = Math.min(period, i + 1);
    let chopVal = 50;
    if (win >= 2) {
      const start = i - win + 1;
      let sumTrWin = 0;
      let maxH = -Infinity;
      let minL = Infinity;
      for (let k = start; k <= i; k++) {
        sumTrWin += tr[k];
        if (bars[k].high > maxH) maxH = bars[k].high;
        if (bars[k].low < minL) minL = bars[k].low;
      }
      const range = maxH - minL;
      if (range > 1e-9 && sumTrWin > 0) {
        const rawChop = (100 * Math.log10(sumTrWin / range)) / Math.log10(win);
        chopVal = Math.max(0, Math.min(100, rawChop));
      }
    }

    out[i] = {
      atr14: round2(atrVal),
      adx14: round2(adxVal),
      plusDi14: round2(pDi),
      minusDi14: round2(mDi),
      chop14: round2(chopVal),
    };
  }

  return out;
}

function summarizeMomentumMetrics(
  series: MomentumBarOutput[],
  period: number = 14
): MomentumTimeframeMetrics {
  const n = series.length;
  if (n === 0) {
    return {
      atr14: 0,
      atrBaseline: 0,
      atrRatio: 1,
      volatilityLabel: 'NORMAL',
      adx14: 0,
      plusDi14: 0,
      minusDi14: 0,
      directionBias: 'FLAT',
      chop14: 50,
      chopLabel: 'MIXED',
      barsAvailable: 0,
      warmedUp: false,
    };
  }
  const latest = series[n - 1];
  const baseStart = Math.max(0, n - 21);
  const baseEnd = n > 1 ? n - 1 : n;
  let baseSum = 0;
  let baseCount = 0;
  for (let i = baseStart; i < baseEnd; i++) {
    baseSum += series[i].atr14;
    baseCount += 1;
  }
  const atrBaseline = round2(baseCount > 0 ? baseSum / baseCount : latest.atr14);
  const atrRatio = atrBaseline > 1e-6 ? round2(latest.atr14 / atrBaseline) : 1;
  const volatilityLabel: 'EXPANDING' | 'NORMAL' | 'COMPRESSED' =
    atrRatio >= 1.2 ? 'EXPANDING' : atrRatio < 0.85 ? 'COMPRESSED' : 'NORMAL';
  const directionBias: 'BULL' | 'BEAR' | 'FLAT' =
    latest.plusDi14 - latest.minusDi14 > 1
      ? 'BULL'
      : latest.minusDi14 - latest.plusDi14 > 1
      ? 'BEAR'
      : 'FLAT';
  const chopLabel: 'TRENDING' | 'MIXED' | 'CHOPPY' =
    latest.chop14 < 38.2 ? 'TRENDING' : latest.chop14 > 61.8 ? 'CHOPPY' : 'MIXED';

  return {
    atr14: latest.atr14,
    atrBaseline,
    atrRatio,
    volatilityLabel,
    adx14: latest.adx14,
    plusDi14: latest.plusDi14,
    minusDi14: latest.minusDi14,
    directionBias,
    chop14: latest.chop14,
    chopLabel,
    barsAvailable: n,
    warmedUp: n >= period + 1,
  };
}

function buildMomentumSnapshot(
  m1: MomentumTimeframeMetrics,
  m5: MomentumTimeframeMetrics
): MomentumSnapshot {
  let regime: MomentumRegime = 'MODERATE';
  let headline = 'Moderate Momentum — Be Selective';
  let detail = `1m ADX ${m1.adx14.toFixed(1)} · CHOP ${m1.chop14.toFixed(1)} (${m1.chopLabel.toLowerCase()}). Wait for clean breakout close.`;

  if (m1.chop14 > 61.8 || m1.adx14 < 18) {
    regime = 'CHOPPY';
    headline = 'Choppy / Low Momentum — Avoid Rush';
    detail =
      m1.chop14 > 61.8
        ? `CHOP ${m1.chop14.toFixed(1)} (>61.8) signals sideways range where option theta decays fast.`
        : `ADX ${m1.adx14.toFixed(1)} (<18) shows weak directional push — wait for expansion.`;
  } else if (m1.adx14 >= 25 && m1.chop14 < 38.2) {
    regime = 'HIGH_MOMENTUM';
    headline = 'High Momentum — Fast Move Zone';
    detail = `ADX ${m1.adx14.toFixed(1)} (≥25) with CHOP ${m1.chop14.toFixed(1)} (<38.2) and ${m1.volatilityLabel.toLowerCase()} ATR (${m1.atr14.toFixed(1)} pts) favors quick option gains.`;
  } else if (m1.adx14 >= 22 && m1.chop14 < 50) {
    regime = 'TRENDING';
    headline = 'Trending — Favorable for Options';
    detail = `ADX ${m1.adx14.toFixed(1)} (${m1.directionBias === 'BULL' ? '+DI' : m1.directionBias === 'BEAR' ? '-DI' : 'DI'} lead) with CHOP ${m1.chop14.toFixed(1)} supports clean continuation moves.`;
  }

  return { m1, m5, regime, headline, detail };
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

export function getRemainingTradingDaysToTuesdayExpiry(
  timeStr: string = '09:30',
  todayDateIst?: string,
  expiryDateStr?: string | null
): number {
  let refIst: Date;
  if (todayDateIst && /^\d{4}-\d{2}-\d{2}$/.test(todayDateIst)) {
    const [y, m, d] = todayDateIst.split('-').map(Number);
    refIst = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  } else {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
    refIst = new Date(utcMs + 330 * 60_000);
  }

  const istDay = todayDateIst ? refIst.getUTCDay() : refIst.getDay();
  const [hh, mm] = timeStr.split(':').map((n) => Number(n) || 0);
  const minsOfDay = hh * 60 + mm;

  const marketOpen = 9 * 60 + 15;
  const marketClose = 15 * 60 + 30;
  const sessionMins = marketClose - marketOpen; // 375 mins

  let daysToExpiry = (2 - istDay + 7) % 7; // Default weekly Tuesday = 2
  if (daysToExpiry === 0 && minsOfDay >= marketClose) {
    daysToExpiry = 7;
  }

  if (
    todayDateIst &&
    /^\d{4}-\d{2}-\d{2}$/.test(todayDateIst) &&
    expiryDateStr &&
    /^\d{4}-\d{2}-\d{2}$/.test(expiryDateStr)
  ) {
    const [ty, tm, td] = todayDateIst.split('-').map(Number);
    const [ey, em, ed] = expiryDateStr.split('-').map(Number);
    const diff = Math.round(
      (Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) / 86_400_000
    );
    if (diff >= 0 && diff <= 14) {
      daysToExpiry = diff;
    }
  }

  // Remaining fraction of today's trading session
  let remainingDays = 0;
  if (istDay >= 1 && istDay <= 5) {
    if (minsOfDay <= marketOpen) {
      remainingDays += 1.0;
    } else if (minsOfDay < marketClose) {
      remainingDays += (marketClose - minsOfDay) / sessionMins;
    }
  }

  // Add full weekday trading sessions strictly between tomorrow and expiry day (inclusive)
  for (let offset = 1; offset <= daysToExpiry; offset++) {
    const wd = (istDay + offset) % 7;
    if (wd >= 1 && wd <= 5) {
      remainingDays += 1.0;
    }
  }

  return Math.max(0.025, Math.round(remainingDays * 1000) / 1000);
}

export function blackScholesOptionGreeks(
  spot: number,
  strike: number,
  optType: 'CE' | 'PE',
  remainingTradingDays: number,
  effectiveIvPct: number,
  forwardBasis: number = 0,
  applyDefaultSkew: boolean = true
): { price: number; delta: number } {
  const forward = Math.max(100, spot + forwardBasis);
  const T = Math.max(0.025, remainingTradingDays) / 252.0;
  const sqrtT = Math.sqrt(T);
  const baseIv = Math.max(0.04, Math.min(0.85, effectiveIvPct / 100));
  const relDist = Math.abs(forward - strike) / Math.max(1, forward);
  const sigma = applyDefaultSkew
    ? baseIv * (1 + Math.min(0.22, relDist * 6.5))
    : baseIv;

  const d1 = (Math.log(forward / strike) + 0.5 * sigma * sigma * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;

  if (optType === 'CE') {
    const price = forward * normCdf(d1) - strike * normCdf(d2);
    const delta = normCdf(d1);
    return { price: round2(Math.max(0.5, price)), delta: round2(delta) };
  }
  const price = strike * normCdf(-d2) - forward * normCdf(-d1);
  const delta = normCdf(d1) - 1;
  return { price: round2(Math.max(0.5, price)), delta: round2(delta) };
}

export function syntheticOptionLtp(
  spot: number,
  strike: number,
  optType: 'CE' | 'PE',
  timeStr: string = '09:30',
  effectiveIvPct: number = 12.0,
  todayDateIst?: string,
  forwardBasis: number = 0
): number {
  const dteDays = getRemainingTradingDaysToTuesdayExpiry(timeStr, todayDateIst);
  return blackScholesOptionGreeks(spot, strike, optType, dteDays, effectiveIvPct, forwardBasis).price;
}

function parseStrikeFromSymbol(symbol: string, expiryPrefix: string): { strike: number; side: 'CE' | 'PE' } {
  const side: 'CE' | 'PE' = symbol.endsWith('CE') ? 'CE' : 'PE';
  const prefixMatch = symbol.startsWith(expiryPrefix)
    ? symbol.slice(expiryPrefix.length, -2)
    : symbol.replace(/^[A-Z]+?\d{2}(?:[A-Z]{3}|[1-9OND]\d{2})/, '').slice(0, -2);
  const digits = prefixMatch.replace(/\D/g, '');
  return { strike: Number(digits), side };
}

function buildOptionChain(
  spot: number,
  expiryPrefix: string,
  selected: SelectedStrikes | null,
  timeStr: string,
  effectiveIvPct: number,
  todayDateIst?: string,
  liveRows?: LiveChainRow[] | null,
  forwardBasis: number = 0,
  calibratedModel?: (spotPrice: number, strike: number, side: 'CE' | 'PE', barTime: string) => { price: number; delta: number },
  expiryDateStr?: string | null
): OptionChainRow[] {
  if (liveRows && liveRows.length > 0) {
    return liveRows.map((row) => ({
      strike: row.strike,
      ceSymbol: row.ceSymbol,
      ceLtp: row.ceLtp,
      ceDelta: row.ceDelta,
      peSymbol: row.peSymbol,
      peLtp: row.peLtp,
      peDelta: row.peDelta,
      isLockedCe: selected?.ceStrike === row.strike || selected?.ceSymbol === row.ceSymbol,
      isLockedPe: selected?.peStrike === row.strike || selected?.peSymbol === row.peSymbol,
    }));
  }

  const atm = Math.round(spot / 50) * 50;
  const dteDays = getRemainingTradingDaysToTuesdayExpiry(timeStr, todayDateIst, expiryDateStr);
  const rows: OptionChainRow[] = [];
  for (let strike = atm - 1500; strike <= atm + 1500; strike += 50) {
    const ceSymbol = `${expiryPrefix}${strike}CE`;
    const peSymbol = `${expiryPrefix}${strike}PE`;
    const ceGreeks = calibratedModel
      ? calibratedModel(spot, strike, 'CE', timeStr)
      : blackScholesOptionGreeks(spot, strike, 'CE', dteDays, effectiveIvPct, forwardBasis);
    const peGreeks = calibratedModel
      ? calibratedModel(spot, strike, 'PE', timeStr)
      : blackScholesOptionGreeks(spot, strike, 'PE', dteDays, effectiveIvPct, forwardBasis);
    rows.push({
      strike,
      ceSymbol,
      ceLtp: ceGreeks.price,
      ceDelta: ceGreeks.delta,
      peSymbol,
      peLtp: peGreeks.price,
      peDelta: peGreeks.delta,
      isLockedCe: selected?.ceStrike === strike || selected?.ceSymbol === ceSymbol,
      isLockedPe: selected?.peStrike === strike || selected?.peSymbol === peSymbol,
    });
  }
  return rows;
}

function buildFiveMinCandles(sessionCandles: Candle[]): FiveMinCandle[] {
  const buckets = new Map<string, Candle[]>();
  for (const c of sessionCandles) {
    const [hh, mm] = c.timeStr.split(':').map(Number);
    const bucketMin = Math.floor(mm / 5) * 5;
    const bucketStr = `${String(hh).padStart(2, '0')}:${String(bucketMin).padStart(2, '0')}`;
    const arr = buckets.get(bucketStr) ?? [];
    arr.push(c);
    buckets.set(bucketStr, arr);
  }
  const result: FiveMinCandle[] = [];
  for (const [timeStr, bars] of buckets.entries()) {
    const lastBar = bars[bars.length - 1];
    result.push({
      timeStr,
      open: bars[0].open,
      high: Math.max(...bars.map((b) => b.high)),
      low: Math.min(...bars.map((b) => b.low)),
      close: lastBar.close,
      volume: bars.reduce((acc, b) => acc + b.volume, 0),
      isClosed: bars.length >= 5,
      sma30: lastBar.sma30,
      sma31: lastBar.sma31,
    });
  }
  return result;
}

function buildOptionFiveMinCandles(optCandles: OptionCandle[]): OptionCandle[] {
  const buckets = new Map<string, OptionCandle[]>();
  for (const c of optCandles) {
    const [hh, mm] = c.timeStr.split(':').map(Number);
    const bucketMin = Math.floor(mm / 5) * 5;
    const bucketStr = `${String(hh).padStart(2, '0')}:${String(bucketMin).padStart(2, '0')}`;
    const arr = buckets.get(bucketStr) ?? [];
    arr.push(c);
    buckets.set(bucketStr, arr);
  }
  const result: OptionCandle[] = [];
  for (const [timeStr, bars] of buckets.entries()) {
    const lastBar = bars[bars.length - 1];
    result.push({
      timeStr,
      open: bars[0].open,
      high: Math.max(...bars.map((b) => b.high)),
      low: Math.min(...bars.map((b) => b.low)),
      close: lastBar.close,
      isClosed: bars.length >= 5,
      sma30: lastBar.sma30,
      sma31: lastBar.sma31,
    });
  }
  return result;
}

function findOptionRedBar(
  optCandles: OptionCandle[],
  timeframe: '1-MIN' | '5-MIN'
): RedBarReference | null {
  const minTime = timeframe === '1-MIN' ? '09:16' : '09:20';
  const match = optCandles.find(
    (b) => b.timeStr >= minTime && b.isClosed !== false && b.close < b.open
  );
  if (!match) return null;
  return {
    timeframe,
    barTime: match.timeStr,
    open: match.open,
    high: match.high,
    low: match.low,
    close: match.close,
    mid: round2((match.high + match.low) / 2),
  };
}

export function runSimulationUpToStep(
  stepIndex: number,
  params: StrategyParams,
  customBars?: RawBarTuple[],
  warmupBars?: RawBarTuple[],
  isLiveFeed: boolean = false,
  runningSpotPrice?: number,
  liveChainOverride?: LiveChainOverride
): SimulationSnapshot {
  const indiaVixUsed =
    typeof liveChainOverride?.indiaVix === 'number' && liveChainOverride.indiaVix > 0
      ? liveChainOverride.indiaVix
      : 13.5;
  const impliedIvUsed =
    typeof liveChainOverride?.impliedIvPct === 'number' && liveChainOverride.impliedIvPct > 0
      ? liveChainOverride.impliedIvPct
      : indiaVixUsed;
  const liveRows = liveChainOverride?.liveRows ?? liveChainOverride?.fyersRows ?? null;
  const todayDateIst = liveChainOverride?.todayDateIst;
  const expiryDateStr = liveChainOverride?.expiryDateStr;
  const optionChainSource: OptionChainSourceType =
    liveRows && liveRows.length > 0
      ? liveChainOverride?.optionChainSource ?? 'NSE_LIVE'
      : 'ESTIMATED_BS';

  const { candles: allCandles, warmupCount } = buildFullDataset(customBars, warmupBars);
  const sessionAll = allCandles.slice(warmupCount);
  const clampedStep = Math.max(1, Math.min(stepIndex, sessionAll.length));
  const visibleSession = sessionAll.slice(0, clampedStep);

  let redBar1m: RedBarReference | null = null;
  let redBar5m: RedBarReference | null = null;
  let selectedStrikes: SelectedStrikes | null = null;

  let brokeLowPreviously = false;
  let brokeHighPreviously = false;
  let sweepAlertFired = false;
  let peArmed = true;
  let ceArmed = true;
  let peCloudBlockLogged = false;
  let ceCloudBlockLogged = false;
  let peOptCloseWaitLogged = false;
  let ceOptCloseWaitLogged = false;
  let pePriceBlockLogged = false;
  let cePriceBlockLogged = false;
  const MIN_OPTION_ENTRY_PRICE = 30;
  const MAX_OPTION_ENTRY_PRICE = 50;
  const isPriceInEntryBand = (px: number): boolean =>
    px > MIN_OPTION_ENTRY_PRICE && px < MAX_OPTION_ENTRY_PRICE;
  const ceOptHistory: OptionCandle[] = [];
  const peOptHistory: OptionCandle[] = [];
  let ceOptRedBar5m: RedBarReference | null = null;
  let peOptRedBar5m: RedBarReference | null = null;

  let activePos: ActivePosition | null = null;
  const closedTrades: ClosedTrade[] = [];
  const alerts: StrategyAlert[] = [];
  let tradeCounter = 0;
  const maxTrades = typeof params.maxTradesPerDay === 'number' ? params.maxTradesPerDay : 2;
  const canOpenNewTrade = () => maxTrades === 0 || tradeCounter < maxTrades;

  const latestSessionBar = visibleSession[visibleSession.length - 1];
  const calibrationSpot =
    isLiveFeed && typeof runningSpotPrice === 'number' && runningSpotPrice > 0
      ? runningSpotPrice
      : latestSessionBar.close;

  const forwardBasis = (() => {
    if (typeof liveChainOverride?.forwardBasis === 'number') {
      return liveChainOverride.forwardBasis;
    }
    if (!liveRows || liveRows.length === 0 || calibrationSpot <= 0) return 0;
    const valid = liveRows
      .filter((r) => r.ceLtp > 0 && r.peLtp > 0)
      .sort((a, b) => Math.abs(a.strike - calibrationSpot) - Math.abs(b.strike - calibrationSpot))
      .slice(0, 3);
    if (!valid.length) return 0;
    const avg =
      valid.reduce((acc, r) => acc + (r.strike + r.ceLtp - r.peLtp - calibrationSpot), 0) /
      valid.length;
    return round2(Math.max(-120, Math.min(250, avg)));
  })();

  // Solve per-(strike, side) exact Black-76 IV & residual against real live NSE Option Chain LTP
  const strikeCalMap = new Map<string, { iv: number; residual: number }>();
  if (liveRows && liveRows.length > 0 && calibrationSpot > 0) {
    const refDte = getRemainingTradingDaysToTuesdayExpiry(
      latestSessionBar.timeStr,
      todayDateIst,
      expiryDateStr
    );
    for (const row of liveRows) {
      for (const side of ['CE', 'PE'] as const) {
        const target = side === 'CE' ? row.ceLtp : row.peLtp;
        if (!(target > 0)) continue;
        let lo = 4;
        let hi = 85;
        for (let iter = 0; iter < 24; iter++) {
          const mid = (lo + hi) / 2;
          const est = blackScholesOptionGreeks(
            calibrationSpot,
            row.strike,
            side,
            refDte,
            mid,
            forwardBasis,
            false
          ).price;
          if (est < target) lo = mid;
          else hi = mid;
        }
        const solvedIv = round2((lo + hi) / 2);
        const solvedPrice = blackScholesOptionGreeks(
          calibrationSpot,
          row.strike,
          side,
          refDte,
          solvedIv,
          forwardBasis,
          false
        ).price;
        strikeCalMap.set(`${row.strike}-${side}`, {
          iv: solvedIv,
          residual: round2(target - solvedPrice),
        });
      }
    }
  }

  const getCalibratedGreeks = (
    spotPrice: number,
    strike: number,
    side: 'CE' | 'PE',
    timeStr: string
  ): { price: number; delta: number } => {
    const dte = getRemainingTradingDaysToTuesdayExpiry(timeStr, todayDateIst, expiryDateStr);
    const cal = strikeCalMap.get(`${strike}-${side}`);
    if (cal) {
      const g = blackScholesOptionGreeks(spotPrice, strike, side, dte, cal.iv, forwardBasis, false);
      return {
        price: round2(Math.max(0.5, g.price + cal.residual)),
        delta: g.delta,
      };
    }
    return blackScholesOptionGreeks(spotPrice, strike, side, dte, impliedIvUsed, forwardBasis, true);
  };

  const getLiveChainQuote = (strike: number, side: 'CE' | 'PE'): number | null => {
    if (!liveRows) return null;
    const match = liveRows.find((r) => r.strike === strike);
    if (!match) return null;
    return side === 'CE' ? match.ceLtp : match.peLtp;
  };

  const realOptionCandles = liveChainOverride?.realOptionCandles ?? null;
  const getRealOptTuple = (sym: string, timeStr: string): RealOptionOhlcTuple | null => {
    const symMap = realOptionCandles?.[sym];
    if (!symMap) return null;
    if (symMap[timeStr]) return symMap[timeStr];
    // For illiquid minutes with no trades, carry forward the closest earlier traded candle
    let latestKey = '';
    for (const k of Object.keys(symMap)) {
      if (k <= timeStr && k > latestKey) latestKey = k;
    }
    return latestKey ? symMap[latestKey] : null;
  };

  const recordedQuotes = liveChainOverride?.recordedMinuteQuotes;
  const getOptLtp = (
    sym: string,
    spotPrice: number,
    timeStr: string,
    useLiveChain = false,
    preferLiveTick = false
  ): number => {
    const { strike, side } = parseStrikeFromSymbol(sym, params.expiryPrefix);
    if (preferLiveTick && useLiveChain) {
      const liveLtp = getLiveChainQuote(strike, side);
      if (liveLtp !== null && liveLtp > 0) return liveLtp;
    }
    const realTuple = getRealOptTuple(sym, timeStr);
    if (realTuple && realTuple[3] > 0) {
      return round2(realTuple[3]);
    }
    const recorded = recordedQuotes?.[timeStr]?.[strike];
    if (recorded) {
      const recVal = side === 'CE' ? recorded.ceLtp : recorded.peLtp;
      if (recVal > 0) return recVal;
    }
    if (useLiveChain) {
      const liveLtp = getLiveChainQuote(strike, side);
      if (liveLtp !== null && liveLtp > 0) return liveLtp;
    }
    return getCalibratedGreeks(spotPrice, strike, side, timeStr).price;
  };

  const getClosedOptCandle = (
    sym: string,
    bar: Candle
  ): { open: number; high: number; low: number; close: number } => {
    const realTuple = getRealOptTuple(sym, bar.timeStr);
    if (realTuple && realTuple[3] > 0) {
      return {
        open: round2(realTuple[0]),
        high: round2(realTuple[1]),
        low: round2(realTuple[2]),
        close: round2(realTuple[3]),
      };
    }
    const { strike, side } = parseStrikeFromSymbol(sym, params.expiryPrefix);
    const open = getCalibratedGreeks(bar.open, strike, side, bar.timeStr).price;
    let close = getCalibratedGreeks(bar.close, strike, side, bar.timeStr).price;
    const recorded = recordedQuotes?.[bar.timeStr]?.[strike];
    if (recorded) {
      const recVal = side === 'CE' ? recorded.ceLtp : recorded.peLtp;
      if (recVal > 0) close = recVal;
    }
    const p1 = getCalibratedGreeks(bar.high, strike, side, bar.timeStr).price;
    const p2 = getCalibratedGreeks(bar.low, strike, side, bar.timeStr).price;
    return {
      open,
      high: Math.max(open, close, p1, p2),
      low: Math.min(open, close, p1, p2),
      close,
    };
  };

  const toFiveMinBucketKey = (hhmm: string): string => {
    const [hh, mm] = hhmm.split(':').map(Number);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return hhmm;
    return `${String(hh).padStart(2, '0')}:${String(Math.floor(mm / 5) * 5).padStart(2, '0')}`;
  };

  const getOptionCloseConfirmation = (
    sym: string,
    side: 'CE' | 'PE',
    bar: Candle,
    mode: 'ENTRY' | 'SWEEP'
  ): { confirmed: boolean; reason: string; optClose: number; refLevel: number | null } => {
    const hist = side === 'CE' ? ceOptHistory : peOptHistory;
    const opt5mList = buildOptionFiveMinCandles(hist);
    const bucketKey = toFiveMinBucketKey(bar.timeStr);
    const optBar =
      opt5mList.find((b) => b.timeStr === bucketKey && b.isClosed !== false) ??
      [...opt5mList].reverse().find((b) => b.isClosed !== false) ??
      getClosedOptCandle(sym, bar);
    const optRed5m = side === 'CE' ? ceOptRedBar5m : peOptRedBar5m;
    const isGreen = optBar.close > optBar.open;
    if (!optRed5m) {
      return {
        confirmed: isGreen,
        reason: isGreen
          ? `5m Opt closed green (₹${optBar.close.toFixed(2)} > O ₹${optBar.open.toFixed(2)})`
          : `5m Opt closed red (₹${optBar.close.toFixed(2)} ≤ O ₹${optBar.open.toFixed(2)})`,
        optClose: optBar.close,
        refLevel: null,
      };
    }
    const refLevel = mode === 'ENTRY' ? optRed5m.high : optRed5m.mid;
    const refLabel = mode === 'ENTRY' ? '5m Opt RB High' : '5m Opt RB Mid';
    const aboveRef = optBar.close > refLevel;
    const confirmed = isGreen && aboveRef;
    return {
      confirmed,
      reason: confirmed
        ? `5m Opt Close ₹${optBar.close.toFixed(2)} > ${refLabel} ₹${refLevel.toFixed(2)}`
        : !aboveRef
        ? `5m Opt Close ₹${optBar.close.toFixed(2)} ≤ ${refLabel} ₹${refLevel.toFixed(2)}`
        : `5m Opt closed red (₹${optBar.close.toFixed(2)} ≤ O ₹${optBar.open.toFixed(2)})`,
      optClose: optBar.close,
      refLevel,
    };
  };

  const logTrade = (
    pos: ActivePosition,
    exitTime: string,
    exitPrice: number,
    lotsClosed: number,
    exitReason: string
  ) => {
    const qty = lotsClosed * pos.lotSize;
    const pnlPoints = round2(exitPrice - pos.entryPrice);
    const pnlInr = round2(pnlPoints * qty);
    pos.realizedPnl = round2(pos.realizedPnl + pnlInr);
    closedTrades.push({
      tradeId: pos.tradeId,
      symbol: pos.symbol,
      side: pos.side,
      lots: lotsClosed,
      qty,
      entryTime: pos.entryTime,
      entryPrice: pos.entryPrice,
      exitTime,
      exitPrice,
      stopLoss: pos.stopLoss,
      target1: pos.target1,
      target2: pos.target2,
      pnlPoints,
      pnlInr,
      exitReason,
      entryAtr14: pos.entryAtr14,
      entryAdx14: pos.entryAdx14,
      entryPlusDi14: pos.entryPlusDi14,
      entryMinusDi14: pos.entryMinusDi14,
      entryChop14: pos.entryChop14,
    });
  };

  const openPosition = (
    side: 'CE' | 'PE',
    symbol: string,
    bar: Candle,
    reason: string,
    title: string,
    category: AlertCategory,
    lotsOverride?: number
  ): ActivePosition => {
    // Strictly evaluate entry on closed candle prices (never mid-minute unclosed ticks)
    const entryLtp = getOptLtp(symbol, bar.close, bar.timeStr, false, false);
    const requestedRisk = Math.max(1, round2(params.maxRiskPts));
    let stopLoss = round2(Math.max(1, entryLtp - requestedRisk));
    const nextTradeId = tradeCounter + 1;
    const customSl = params.customSlByTrade?.[`${nextTradeId}-${bar.timeStr}`];
    if (typeof customSl === 'number' && customSl >= 0.5 && customSl < entryLtp) {
      stopLoss = round2(customSl);
    }
    const risk = Math.max(1, round2(entryLtp - stopLoss));

    const target1 = round2(entryLtp + risk * 2);
    const target2 = round2(entryLtp + risk * 3);
    const lots = lotsOverride ?? params.lots;

    tradeCounter = nextTradeId;
    const pos: ActivePosition = {
      tradeId: tradeCounter,
      side,
      symbol,
      entryTime: bar.timeStr,
      entryPrice: entryLtp,
      currentLtp: entryLtp,
      stopLoss,
      target1,
      target2,
      lots,
      lotSize: params.lotSize,
      remainingLots: lots,
      reason,
      t1Booked: false,
      tslActive: false,
      peakLtp: entryLtp,
      riskPts: risk,
      realizedPnl: 0,
      unrealizedPnl: 0,
      entryAtr14: bar.atr14,
      entryAdx14: bar.adx14,
      entryPlusDi14: bar.plusDi14,
      entryMinusDi14: bar.minusDi14,
      entryChop14: bar.chop14,
    };

    alerts.unshift({
      id: `${bar.timeStr}-${category}-${tradeCounter}`,
      timeStr: bar.timeStr,
      category,
      title,
      detail: reason,
      symbol,
      entryPrice: entryLtp,
      stopLoss,
      target1,
      target2,
      lots,
      qty: lots * params.lotSize,
    });
    return pos;
  };

  // Track 1m bars purely for observation; ALL strategy decisions run strictly on completed 5-minute candles
  let lastEvaluated5mBucket = '';
  for (let i = 0; i < visibleSession.length; i++) {
    const bar = visibleSession[i];
    const isLatestClosedBar = isLiveFeed && i === visibleSession.length - 1;
    const curBucket = toFiveMinBucketKey(bar.timeStr);

    // Rule 1: Strictly ignore 09:15 opening candle (and 09:15–09:19 1st 5m candle)
    if (bar.timeStr === '09:15') {
      alerts.unshift({
        id: '09:15-IGNORE',
        timeStr: '09:15',
        category: 'INFO',
        title: '09:15 Market Open Filter',
        detail: `Ignored opening candle (O:${bar.open.toFixed(1)} H:${bar.high.toFixed(1)} L:${bar.low.toFixed(1)} C:${bar.close.toFixed(1)}). 09:15–09:19 5m bar ignored; 1m is observation only.`,
      });
      continue;
    }

    // Record 1-Min First Red Bar strictly for observation display (never triggers trades or locks strikes)
    if (!redBar1m && bar.close < bar.open) {
      redBar1m = {
        timeframe: '1-MIN',
        barTime: bar.timeStr,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        mid: round2((bar.high + bar.low) / 2),
      };
      alerts.unshift({
        id: `${bar.timeStr}-1M-LOCK`,
        timeStr: bar.timeStr,
        category: 'LOCK',
        title: `1-Min First Red Bar (${bar.timeStr}) — Observation Only`,
        detail: `High ${redBar1m.high.toFixed(2)} · Mid ${redBar1m.mid.toFixed(2)} · Low ${redBar1m.low.toFixed(2)} (observation only; all execution runs on 5m candles).`,
      });
    }

    // Always append closed 1m option candles when strikes are loaded so 5m option candles aggregate accurately
    if (selectedStrikes) {
      if (ceOptHistory.length === 0 && i > 0) {
        for (let k = 0; k < i; k++) {
          const prevBar = visibleSession[k];
          if (prevBar.timeStr < '09:15') continue;
          ceOptHistory.push({
            timeStr: prevBar.timeStr,
            ...getClosedOptCandle(selectedStrikes.ceSymbol, prevBar),
            isClosed: true,
          });
          peOptHistory.push({
            timeStr: prevBar.timeStr,
            ...getClosedOptCandle(selectedStrikes.peSymbol, prevBar),
            isClosed: true,
          });
        }
      }
      ceOptHistory.push({ timeStr: bar.timeStr, ...getClosedOptCandle(selectedStrikes.ceSymbol, bar), isClosed: true });
      peOptHistory.push({ timeStr: bar.timeStr, ...getClosedOptCandle(selectedStrikes.peSymbol, bar), isClosed: true });
      if (!ceOptRedBar5m) {
        ceOptRedBar5m = findOptionRedBar(buildOptionFiveMinCandles(ceOptHistory), '5-MIN');
      }
      if (!peOptRedBar5m) {
        peOptRedBar5m = findOptionRedBar(buildOptionFiveMinCandles(peOptHistory), '5-MIN');
      }
    }

    // Determine whether this bar completes a full 5-minute candle (mm % 5 === 4 with 5 constituent 1m bars)
    const fiveBarsSoFar = buildFiveMinCandles(visibleSession.slice(0, i + 1));
    const currentFiveBar = fiveBarsSoFar.find((fb) => fb.timeStr === curBucket);
    const isFiveMinClose =
      Boolean(currentFiveBar && currentFiveBar.isClosed) && curBucket !== lastEvaluated5mBucket;

    if (!isFiveMinClose || !currentFiveBar) {
      // 1-minute bar is strictly for observation — no strike lock, entry, exit, or sweep evaluation
      continue;
    }
    lastEvaluated5mBucket = curBucket;

    // Strictly ignore the opening 09:15–09:19 5-minute candle
    if (currentFiveBar.timeStr < '09:20') {
      continue;
    }

    // Lock 1st 5-Min Red Bar (post ignored 09:15–09:19 candle) + load preview ₹30–₹50 strikes
    if (!redBar5m) {
      if (currentFiveBar.close < currentFiveBar.open) {
        redBar5m = {
          timeframe: '5-MIN',
          barTime: currentFiveBar.timeStr,
          open: currentFiveBar.open,
          high: currentFiveBar.high,
          low: currentFiveBar.low,
          close: currentFiveBar.close,
          mid: round2((currentFiveBar.high + currentFiveBar.low) / 2),
        };
        alerts.unshift({
          id: `${bar.timeStr}-5M-LOCK`,
          timeStr: bar.timeStr,
          category: 'LOCK',
          title: `1st 5-Min Red Bar Locked (${currentFiveBar.timeStr}) — Execution Zone`,
          detail: `09:15 1st 5m candle ignored. High ${redBar5m.high.toFixed(2)} / Mid ${redBar5m.mid.toFixed(2)} / Low ${redBar5m.low.toFixed(2)}.`,
        });

        // Build chain at 1st 5m Red Bar close (prefer real NSE F&O prices at bar.timeStr whenever available)
        const baseChain = buildOptionChain(
          bar.close,
          params.expiryPrefix,
          null,
          bar.timeStr,
          impliedIvUsed,
          todayDateIst,
          isLatestClosedBar ? liveRows : null,
          forwardBasis,
          getCalibratedGreeks,
          expiryDateStr
        );
        const chain = baseChain.map((row) => {
          const ceReal = getRealOptTuple(row.ceSymbol, bar.timeStr);
          const peReal = getRealOptTuple(row.peSymbol, bar.timeStr);
          return {
            ...row,
            ceLtp: ceReal && ceReal[3] > 0 ? round2(ceReal[3]) : row.ceLtp,
            peLtp: peReal && peReal[3] > 0 ? round2(peReal[3]) : row.peLtp,
          };
        });
        const pickBest = (type: 'CE' | 'PE') => {
          const customStrike = type === 'CE' ? params.customCeStrike : params.customPeStrike;
          if (typeof customStrike === 'number' && customStrike > 0) {
            const customRow = chain.find((r) => r.strike === customStrike);
            if (customRow) return customRow;
            const sym = `${params.expiryPrefix}${customStrike}${type}`;
            const realAtBar = getRealOptTuple(sym, bar.timeStr);
            const calGreeks = getCalibratedGreeks(bar.close, customStrike, type, bar.timeStr);
            const realPrice = realAtBar && realAtBar[3] > 0 ? round2(realAtBar[3]) : calGreeks.price;
            return {
              strike: customStrike,
              ceSymbol: sym,
              ceLtp: realPrice,
              ceDelta: calGreeks.delta,
              peSymbol: sym,
              peLtp: realPrice,
              peDelta: calGreeks.delta,
              isLockedCe: false,
              isLockedPe: false,
            };
          }
          const inBandPreferred = chain.filter((r) => {
            const ltp = type === 'CE' ? r.ceLtp : r.peLtp;
            return ltp > MIN_OPTION_ENTRY_PRICE && ltp < MAX_OPTION_ENTRY_PRICE;
          });
          const belowMaxAny =
            inBandPreferred.length > 0
              ? inBandPreferred
              : chain.filter((r) => {
                  const ltp = type === 'CE' ? r.ceLtp : r.peLtp;
                  return ltp > 0 && ltp < MAX_OPTION_ENTRY_PRICE;
                });
          if (belowMaxAny.length > 0) {
            return [...belowMaxAny].sort((a, b) => {
              const la = type === 'CE' ? a.ceLtp : a.peLtp;
              const lb = type === 'CE' ? b.ceLtp : b.peLtp;
              return lb - la;
            })[0];
          }
          return [...chain].sort((a, b) => {
            const la = type === 'CE' ? a.ceLtp : a.peLtp;
            const lb = type === 'CE' ? b.ceLtp : b.peLtp;
            return la - lb;
          })[0];
        };

        const lockedOverride = liveChainOverride?.lockedStrikes;
        const canUseLockedOverride =
          !params.customCeStrike &&
          !params.customPeStrike &&
          lockedOverride &&
          (lockedOverride.lockedAtTime === bar.timeStr || lockedOverride.lockedAtTime === currentFiveBar.timeStr) &&
          lockedOverride.ceSymbol.startsWith(params.expiryPrefix) &&
          lockedOverride.peSymbol.startsWith(params.expiryPrefix);

        const bestCe = pickBest('CE');
        const bestPe = pickBest('PE');
        const ceCandidates: LockCandidateSnapshot[] | undefined = canUseLockedOverride
          ? lockedOverride.ceCandidates
          : [...chain]
              .filter((r) => r.ceLtp > 0)
              .sort((a, b) => a.strike - b.strike)
              .reduce<LockCandidateSnapshot[]>((acc, r, _, arr) => {
                const idx = arr.findIndex((x) => x.strike === bestCe.strike);
                const pos = arr.indexOf(r);
                if (idx !== -1 && pos >= idx - 1 && pos <= idx + 1) {
                  acc.push({
                    symbol: r.ceSymbol,
                    strike: r.strike,
                    ltp: r.ceLtp,
                    selected: r.strike === bestCe.strike,
                  });
                }
                return acc;
              }, []);

        const peCandidates: LockCandidateSnapshot[] | undefined = canUseLockedOverride
          ? lockedOverride.peCandidates
          : [...chain]
              .filter((r) => r.peLtp > 0)
              .sort((a, b) => a.strike - b.strike)
              .reduce<LockCandidateSnapshot[]>((acc, r, _, arr) => {
                const idx = arr.findIndex((x) => x.strike === bestPe.strike);
                const pos = arr.indexOf(r);
                if (idx !== -1 && pos >= idx - 1 && pos <= idx + 1) {
                  acc.push({
                    symbol: r.peSymbol,
                    strike: r.strike,
                    ltp: r.peLtp,
                    selected: r.strike === bestPe.strike,
                  });
                }
                return acc;
              }, []);

        selectedStrikes = canUseLockedOverride
          ? lockedOverride
          : {
              ceSymbol: bestCe.ceSymbol,
              ceStrike: bestCe.strike,
              ceEntryScanLtp: bestCe.ceLtp,
              peSymbol: bestPe.peSymbol,
              peStrike: bestPe.strike,
              peEntryScanLtp: bestPe.peLtp,
              lockedAtTime: bar.timeStr,
              ceCandidates,
              peCandidates,
            };

        // Backfill option history up through bar i so 1st 5m Opt Red Bar is locked cleanly
        ceOptHistory.length = 0;
        peOptHistory.length = 0;
        for (let k = 0; k <= i; k++) {
          const prevBar = visibleSession[k];
          if (prevBar.timeStr < '09:15') continue;
          ceOptHistory.push({
            timeStr: prevBar.timeStr,
            ...getClosedOptCandle(selectedStrikes.ceSymbol, prevBar),
            isClosed: true,
          });
          peOptHistory.push({
            timeStr: prevBar.timeStr,
            ...getClosedOptCandle(selectedStrikes.peSymbol, prevBar),
            isClosed: true,
          });
        }
        ceOptRedBar5m = findOptionRedBar(buildOptionFiveMinCandles(ceOptHistory), '5-MIN');
        peOptRedBar5m = findOptionRedBar(buildOptionFiveMinCandles(peOptHistory), '5-MIN');

        const hasRealPair =
          Boolean(realOptionCandles?.[selectedStrikes.ceSymbol]) &&
          Boolean(realOptionCandles?.[selectedStrikes.peSymbol]);
        const isCustom = Boolean(params.customCeStrike || params.customPeStrike);
        const ceBrokerName = formatBrokerStrikeLabel(selectedStrikes.ceSymbol);
        const peBrokerName = formatBrokerStrikeLabel(selectedStrikes.peSymbol);
        const formatProof = (list?: LockCandidateSnapshot[], side?: 'CE' | 'PE') => {
          if (!list || list.length === 0) return '';
          return list
            .map((c) => `${c.strike}${side ?? ''} ₹${c.ltp.toFixed(2)}${c.selected ? ' ✓' : ''}`)
            .join(' | ');
        };
        const ceProofStr = formatProof(selectedStrikes.ceCandidates, 'CE');
        const peProofStr = formatProof(selectedStrikes.peCandidates, 'PE');
        const proofLine =
          ceProofStr || peProofStr
            ? `\n@${bar.timeStr} (5m close) — ${ceProofStr ? `CE: ${ceProofStr}` : ''}${ceProofStr && peProofStr ? ' · ' : ''}${peProofStr ? `PE: ${peProofStr}` : ''}`
            : '';

        alerts.unshift({
          id: `${bar.timeStr}-STRIKE-LOCK`,
          timeStr: bar.timeStr,
          category: 'STRIKE',
          title: isCustom
            ? hasRealPair
              ? 'Custom Broker Strikes Pinned (Real NSE F&O)'
              : 'Custom Broker Strikes Pinned'
            : hasRealPair
            ? '₹30–₹50 Preview Strikes Loaded (5m Close · Real NSE F&O)'
            : optionChainSource === 'FYERS_LIVE'
            ? `₹30–₹50 Preview Strikes (5m Close · Fyers Live · IV ${impliedIvUsed.toFixed(1)}%)`
            : optionChainSource === 'NSE_LIVE'
            ? `₹30–₹50 Preview Strikes (5m Close · NSE Live · IV ${impliedIvUsed.toFixed(1)}%)`
            : `Est. Preview Strikes (5m Close · BS Est. · IV ${impliedIvUsed.toFixed(1)}%)`,
          detail: `${ceBrokerName} @ ₹${selectedStrikes.ceEntryScanLtp.toFixed(2)}  ·  ${peBrokerName} @ ₹${selectedStrikes.peEntryScanLtp.toFixed(2)}${proofLine}\n(Re-checks & locks a fresh >₹30 and <₹50 strike on 5m entry if price moves out of range.)`,
          symbol: selectedStrikes.ceSymbol,
          secondarySymbol: selectedStrikes.peSymbol,
        });
      } else {
        alerts.unshift({
          id: `${bar.timeStr}-5M-SCAN`,
          timeStr: bar.timeStr,
          category: 'INFO',
          title: `5m Green Candle (${currentFiveBar.timeStr}) — Continuing Scan`,
          detail: `Close ${currentFiveBar.close.toFixed(2)} >= Open ${currentFiveBar.open.toFixed(2)}. Waiting for 1st 5m Red Bar (Close < Open).`,
        });
      }
      continue;
    }

    // Manage active position SL / T1 / T2 / Last-Lot Profit-Lock TSL strictly on completed 5-minute candle closes
    let closedThisBar = false;
    const useLastLotTsl = params.enableLastLotTsl !== false;
    if (activePos) {
      const ltp = getOptLtp(activePos.symbol, bar.close, bar.timeStr, false, false);
      activePos.currentLtp = ltp;
      activePos.peakLtp = Math.max(activePos.peakLtp, ltp);
      activePos.unrealizedPnl = round2(
        (ltp - activePos.entryPrice) * activePos.remainingLots * activePos.lotSize
      );

      if (ltp <= activePos.stopLoss) {
        const exitReason = activePos.tslActive
          ? 'Last-Lot Profit-Lock TSL Hit'
          : activePos.t1Booked
          ? 'Breakeven Cost SL Hit'
          : 'Stop-Loss Hit';
        const exitTitle = activePos.tslActive
          ? `Trailing SL Hit (Profit Locked): ${activePos.symbol}`
          : activePos.t1Booked
          ? `Cost SL Exit: ${activePos.symbol}`
          : `Stop-Loss Hit: ${activePos.symbol}`;
        logTrade(activePos, bar.timeStr, activePos.stopLoss, activePos.remainingLots, exitReason);
        alerts.unshift({
          id: `${bar.timeStr}-SL`,
          timeStr: bar.timeStr,
          category: activePos.tslActive ? 'TARGET' : 'EXIT',
          title: exitTitle,
          detail: `Exited ${activePos.remainingLots} lots @ ₹${activePos.stopLoss.toFixed(2)} (${exitReason})`,
          symbol: activePos.symbol,
        });
        activePos = null;
        closedThisBar = true;
      } else {
        if (!activePos.t1Booked && ltp >= activePos.target1) {
          const bookLots =
            activePos.remainingLots > 1
              ? Math.max(1, activePos.remainingLots - 1)
              : useLastLotTsl
              ? 0
              : activePos.remainingLots;
          if (bookLots > 0) {
            logTrade(
              activePos,
              bar.timeStr,
              activePos.target1,
              bookLots,
              'Target 1 (1:2 RR) Partial Book'
            );
            activePos.remainingLots -= bookLots;
          }
          activePos.t1Booked = true;
          activePos.stopLoss = activePos.entryPrice; // Move runner SL to Cost (Breakeven)
          alerts.unshift({
            id: `${bar.timeStr}-T1`,
            timeStr: bar.timeStr,
            category: 'TARGET',
            title: `Target 1 (1:2 RR) Achieved: ${activePos.symbol}`,
            detail:
              bookLots > 0
                ? `Booked ${bookLots} lots @ ₹${activePos.target1.toFixed(2)}. Trailing ${activePos.remainingLots} runner lot at cost SL ₹${activePos.stopLoss.toFixed(2)}.`
                : `1:2 RR reached @ ₹${activePos.target1.toFixed(2)}. Moved 1 runner lot SL to cost ₹${activePos.stopLoss.toFixed(2)}.`,
            symbol: activePos.symbol,
          });
          if (activePos.remainingLots === 0) {
            activePos = null;
            closedThisBar = true;
          }
        }

        if (activePos && activePos.remainingLots > 0) {
          if (useLastLotTsl) {
            if (!activePos.tslActive && ltp >= activePos.target2) {
              activePos.tslActive = true;
              const tslGap = Math.max(4, round2(activePos.riskPts * 0.45));
              const profitFloor = round2(
                activePos.entryPrice + (activePos.peakLtp - activePos.entryPrice) * 0.72
              );
              activePos.stopLoss = round2(
                Math.max(activePos.stopLoss, activePos.target1, activePos.peakLtp - tslGap, profitFloor)
              );
              alerts.unshift({
                id: `${bar.timeStr}-T2-TSL`,
                timeStr: bar.timeStr,
                category: 'TARGET',
                title: `Target 2 (1:3 RR) Hit — TSL Trailing Runner: ${activePos.symbol}`,
                detail: `LTP ₹${ltp.toFixed(2)} crossed 1:3 (₹${activePos.target2.toFixed(2)}). Keeping last ${activePos.remainingLots} lot open with Profit-Lock TSL at ₹${activePos.stopLoss.toFixed(2)}.`,
                symbol: activePos.symbol,
              });
            } else if (activePos.tslActive) {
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
          } else if (ltp >= activePos.target2) {
            logTrade(
              activePos,
              bar.timeStr,
              activePos.target2,
              activePos.remainingLots,
              'Target 2 (1:3 RR) Full Exit'
            );
            alerts.unshift({
              id: `${bar.timeStr}-T2`,
              timeStr: bar.timeStr,
              category: 'TARGET',
              title: `Target 2 (1:3 RR) Achieved: ${activePos.symbol}`,
              detail: `Exited final ${activePos.remainingLots} lot @ ₹${activePos.target2.toFixed(2)}.`,
              symbol: activePos.symbol,
            });
            activePos = null;
            closedThisBar = true;
          }
        }
      }
    }

    if (!selectedStrikes || !redBar5m) continue;

    // 1-Min Red Bar is strictly observation-only (never triggers, confirms, or blocks 5m trades)
    const get1mConfirmText = (side: 'CE' | 'PE', closePx: number): string => {
      const rb1m = redBar1m;
      if (!rb1m) return '1m Obs: Pending';
      if (side === 'CE') {
        return closePx > rb1m.high
          ? `1m Obs (5m C > 1m H ${rb1m.high.toFixed(2)})`
          : `1m Obs (H ${rb1m.high.toFixed(2)} / L ${rb1m.low.toFixed(2)})`;
      }
      return closePx < rb1m.low
        ? `1m Obs (5m C < 1m L ${rb1m.low.toFixed(2)})`
        : `1m Obs (H ${rb1m.high.toFixed(2)} / L ${rb1m.low.toFixed(2)})`;
    };

    // Opposite 5-Min Red-Bar boundary invalidation on closed candle:
    // never keep a CE active when Spot closes strictly below 5m Red Bar Low, or PE active above 5m Red Bar High
    if (activePos && activePos.side === 'CE' && bar.close < redBar5m.low) {
      const exitLtp = getOptLtp(activePos.symbol, bar.close, bar.timeStr, false, false);
      logTrade(
        activePos,
        bar.timeStr,
        exitLtp,
        activePos.remainingLots,
        'Opposite 5m Red Bar Low Breakdown Exit'
      );
      alerts.unshift({
        id: `${bar.timeStr}-EXIT-CE-RBLOW`,
        timeStr: bar.timeStr,
        category: 'EXIT',
        title: `Exit CE (Closed Below 5m RB Low): ${activePos.symbol}`,
        detail: `Spot closed at ${bar.close.toFixed(2)} < 5m RB Low ${redBar5m.low.toFixed(2)}. Exited ${activePos.remainingLots} lots @ ₹${exitLtp.toFixed(2)}.`,
        symbol: activePos.symbol,
      });
      activePos = null;
      closedThisBar = true;
    } else if (activePos && activePos.side === 'PE' && bar.close > redBar5m.high) {
      const exitLtp = getOptLtp(activePos.symbol, bar.close, bar.timeStr, false, false);
      logTrade(
        activePos,
        bar.timeStr,
        exitLtp,
        activePos.remainingLots,
        'Opposite 5m Red Bar High Breakout Exit'
      );
      alerts.unshift({
        id: `${bar.timeStr}-EXIT-PE-RBHIGH`,
        timeStr: bar.timeStr,
        category: 'EXIT',
        title: `Exit PE (Closed Above 5m RB High): ${activePos.symbol}`,
        detail: `Spot closed at ${bar.close.toFixed(2)} > 5m RB High ${redBar5m.high.toFixed(2)}. Exited ${activePos.remainingLots} lots @ ₹${exitLtp.toFixed(2)}.`,
        symbol: activePos.symbol,
      });
      activePos = null;
      closedThisBar = true;
    }

    // Closed-candle only tracking for prior 5-Min Red Bar break (never unclosed wicks)
    if (bar.close < redBar5m.low) {
      brokeLowPreviously = true;
    }
    if (bar.close > redBar5m.high) {
      brokeHighPreviously = true;
    }

    // Dynamic entry-time strike selector: when entry/sweep conditions satisfy,
    // lock a fresh CE/PE strike priced strictly above ₹30 and below ₹50.
    const resolveAndLockEntryStrike = (
      side: 'CE' | 'PE'
    ): { symbol: string; strike: number; ltp: number; switched: boolean; inBand: boolean } => {
      const currentSym = side === 'CE' ? selectedStrikes!.ceSymbol : selectedStrikes!.peSymbol;
      const currentStrike = side === 'CE' ? selectedStrikes!.ceStrike : selectedStrikes!.peStrike;
      const currentLtp = getOptLtp(currentSym, bar.close, bar.timeStr, false, false);
      const customStrike = side === 'CE' ? params.customCeStrike : params.customPeStrike;

      // Respect manually pinned custom strike — just validate > 30 and < 50
      if (typeof customStrike === 'number' && customStrike > 0) {
        return {
          symbol: currentSym,
          strike: currentStrike,
          ltp: currentLtp,
          switched: false,
          inBand: isPriceInEntryBand(currentLtp),
        };
      }

      // If already-tracked strike is still strictly inside (30, 50), keep it to avoid churn
      if (isPriceInEntryBand(currentLtp)) {
        return {
          symbol: currentSym,
          strike: currentStrike,
          ltp: currentLtp,
          switched: false,
          inBand: true,
        };
      }

      // Search the option chain at this exact closed bar for any strike strictly > ₹30 and < ₹50
      const baseChain = buildOptionChain(
        bar.close,
        params.expiryPrefix,
        null,
        bar.timeStr,
        impliedIvUsed,
        todayDateIst,
        isLatestClosedBar ? liveRows : null,
        forwardBasis,
        getCalibratedGreeks,
        expiryDateStr
      );
      const chainAtBar = baseChain.map((row) => {
        const sym = side === 'CE' ? row.ceSymbol : row.peSymbol;
        const realTuple = getRealOptTuple(sym, bar.timeStr);
        const ltp = realTuple && realTuple[3] > 0 ? round2(realTuple[3]) : side === 'CE' ? row.ceLtp : row.peLtp;
        return { strike: row.strike, symbol: sym, ltp };
      });
      const inBand = chainAtBar
        .filter((c) => isPriceInEntryBand(c.ltp))
        .sort((a, b) => b.ltp - a.ltp);

      if (inBand.length === 0) {
        return {
          symbol: currentSym,
          strike: currentStrike,
          ltp: currentLtp,
          switched: false,
          inBand: false,
        };
      }

      const chosen = inBand[0];
      const byStrike = [...chainAtBar].filter((c) => c.ltp > 0).sort((a, b) => a.strike - b.strike);
      const cIdx = byStrike.findIndex((c) => c.strike === chosen.strike);
      const candidates: LockCandidateSnapshot[] = byStrike
        .slice(Math.max(0, cIdx - 1), Math.min(byStrike.length, cIdx + 2))
        .map((c) => ({
          symbol: c.symbol,
          strike: c.strike,
          ltp: c.ltp,
          selected: c.strike === chosen.strike,
        }));

      const switched = chosen.symbol !== currentSym;
      if (switched) {
        // Rebuild option history and 5m Option Red Bar cleanly up to bar i (zero lookahead)
        const targetHist = side === 'CE' ? ceOptHistory : peOptHistory;
        targetHist.length = 0;
        for (let k = 0; k <= i; k++) {
          const histBar = visibleSession[k];
          if (histBar.timeStr < '09:15') continue;
          const oc = getClosedOptCandle(chosen.symbol, histBar);
          targetHist.push({
            timeStr: histBar.timeStr,
            open: oc.open,
            high: oc.high,
            low: oc.low,
            close: oc.close,
            isClosed: true,
          });
        }
        const nextOptRb = findOptionRedBar(buildOptionFiveMinCandles(targetHist), '5-MIN');
        if (side === 'CE') {
          ceOptRedBar5m = nextOptRb;
          selectedStrikes = {
            ...selectedStrikes!,
            ceSymbol: chosen.symbol,
            ceStrike: chosen.strike,
            ceEntryScanLtp: chosen.ltp,
            lockedAtTime: bar.timeStr,
            ceCandidates: candidates,
          };
          ceOptCloseWaitLogged = false;
        } else {
          peOptRedBar5m = nextOptRb;
          selectedStrikes = {
            ...selectedStrikes!,
            peSymbol: chosen.symbol,
            peStrike: chosen.strike,
            peEntryScanLtp: chosen.ltp,
            lockedAtTime: bar.timeStr,
            peCandidates: candidates,
          };
          peOptCloseWaitLogged = false;
        }

        const isReal = Boolean(getRealOptTuple(chosen.symbol, bar.timeStr));
        alerts.unshift({
          id: `${bar.timeStr}-STRIKE-RELOCK-${side}-${chosen.strike}`,
          timeStr: bar.timeStr,
          category: 'STRIKE',
          title: `Entry-Time ${side} Strike Locked (₹30–₹50${isReal ? ' · Real NSE' : ' · BS Est.'})`,
          detail: `Locked ${formatBrokerStrikeLabel(chosen.symbol)} @ ₹${chosen.ltp.toFixed(2)} (replaced ${formatBrokerStrikeLabel(currentSym)} @ ₹${currentLtp.toFixed(2)} which moved outside ₹30–₹50).`,
          symbol: chosen.symbol,
        });
      }

      return {
        symbol: chosen.symbol,
        strike: chosen.strike,
        ltp: chosen.ltp,
        switched,
        inBand: true,
      };
    };

    // Match SpotChart.tsx SMA 30/31 cloud color exactly:
    // Green (Bullish): sma30 >= sma31 -> CE only (block PE)
    // Red (Bearish): sma30 < sma31 -> PE only (block CE)
    const smaBullish = bar.sma30 >= bar.sma31;
    const smaBearish = bar.sma30 < bar.sma31;

    // Rule 5: Liquidity Sweep & Reversal Flip Detection against 5m Red Bar Mid (+ entry-time ₹30–₹50 strike pick)
    const ceSweepReady = brokeLowPreviously && !sweepAlertFired && bar.close > redBar5m.mid;
    const ceSweepPick = ceSweepReady && smaBullish ? resolveAndLockEntryStrike('CE') : null;
    const ceSweepOptConfirm = getOptionCloseConfirmation(
      ceSweepPick ? ceSweepPick.symbol : selectedStrikes.ceSymbol,
      'CE',
      bar,
      'SWEEP'
    );
    if (ceSweepReady && (!smaBullish || (ceSweepPick?.inBand && ceSweepOptConfirm.confirmed))) {
      sweepAlertFired = true;
      if (activePos && activePos.side === 'PE') {
        const exitLtp = getOptLtp(activePos.symbol, bar.close, bar.timeStr, false, false);
        logTrade(activePos, bar.timeStr, exitLtp, activePos.remainingLots, '5m Liquidity Sweep Reversal Exit');
        alerts.unshift({
          id: `${bar.timeStr}-EXIT-PE`,
          timeStr: bar.timeStr,
          category: 'EXIT',
          title: `Exit Losing Leg: ${activePos.symbol}`,
          detail: `Closed ${activePos.remainingLots} lots @ ₹${exitLtp.toFixed(2)} on Bullish 5m Liquidity Sweep.`,
          symbol: activePos.symbol,
        });
        activePos = null;
      }

      if (canOpenNewTrade()) {
        if (!smaBullish) {
          alerts.unshift({
            id: `${bar.timeStr}-CE-FLIP-SMA-BLOCK`,
            timeStr: bar.timeStr,
            category: 'INFO',
            title: 'CE Flip Blocked (Bearish Red SMA 30/31)',
            detail: `SMA-30 (${bar.sma30.toFixed(2)}) < SMA-31 (${bar.sma31.toFixed(2)}). Skipped counter-trend CE flip despite 5m bullish sweep.`,
          });
        } else if (!ceSweepPick || !ceSweepPick.inBand) {
          alerts.unshift({
            id: `${bar.timeStr}-CE-FLIP-PRICE-BLOCK`,
            timeStr: bar.timeStr,
            category: 'INFO',
            title: 'CE Flip Blocked (No Strike in ₹30–₹50)',
            detail: `No CE strike is currently trading strictly above ₹30 and below ₹50.`,
            symbol: selectedStrikes.ceSymbol,
          });
        } else {
          const flipLots = params.enable2xFlip ? params.lots * 2 : params.lots;
          ceArmed = false;
          ceCloudBlockLogged = false;
          ceOptCloseWaitLogged = false;
          cePriceBlockLogged = false;
          activePos = openPosition(
            'CE',
            ceSweepPick.symbol,
            bar,
            `Closed Spot (${bar.close.toFixed(2)} > 5m Mid ${redBar5m.mid.toFixed(2)}), ${ceSweepOptConfirm.reason}, Opt ₹${ceSweepPick.ltp.toFixed(2)} (₹30–₹50) & SMA 30/31 Green · ${get1mConfirmText('CE', bar.close)} (${params.enable2xFlip ? '2x Flip Active' : 'Standard Size'})`,
            'LIQUIDITY SWEEP REVERSAL ALERT (CE FLIP)',
            'SWEEP',
            flipLots
          );
        }
      }
      continue;
    }

    const peSweepReady = brokeHighPreviously && !sweepAlertFired && bar.close < redBar5m.mid;
    const peSweepPick = peSweepReady && smaBearish ? resolveAndLockEntryStrike('PE') : null;
    const peSweepOptConfirm = getOptionCloseConfirmation(
      peSweepPick ? peSweepPick.symbol : selectedStrikes.peSymbol,
      'PE',
      bar,
      'SWEEP'
    );
    if (peSweepReady && (!smaBearish || (peSweepPick?.inBand && peSweepOptConfirm.confirmed))) {
      sweepAlertFired = true;
      if (activePos && activePos.side === 'CE') {
        const exitLtp = getOptLtp(activePos.symbol, bar.close, bar.timeStr, false, false);
        logTrade(activePos, bar.timeStr, exitLtp, activePos.remainingLots, '5m Liquidity Sweep Reversal Exit');
        alerts.unshift({
          id: `${bar.timeStr}-EXIT-CE`,
          timeStr: bar.timeStr,
          category: 'EXIT',
          title: `Exit Losing Leg: ${activePos.symbol}`,
          detail: `Closed ${activePos.remainingLots} lots @ ₹${exitLtp.toFixed(2)} on Bearish 5m Liquidity Sweep.`,
          symbol: activePos.symbol,
        });
        activePos = null;
      }

      if (canOpenNewTrade()) {
        if (!smaBearish) {
          alerts.unshift({
            id: `${bar.timeStr}-PE-FLIP-SMA-BLOCK`,
            timeStr: bar.timeStr,
            category: 'INFO',
            title: 'PE Flip Blocked (Bullish Green SMA 30/31)',
            detail: `SMA-30 (${bar.sma30.toFixed(2)}) >= SMA-31 (${bar.sma31.toFixed(2)}). Skipped counter-trend PE flip despite 5m bearish sweep.`,
          });
        } else if (!peSweepPick || !peSweepPick.inBand) {
          alerts.unshift({
            id: `${bar.timeStr}-PE-FLIP-PRICE-BLOCK`,
            timeStr: bar.timeStr,
            category: 'INFO',
            title: 'PE Flip Blocked (No Strike in ₹30–₹50)',
            detail: `No PE strike is currently trading strictly above ₹30 and below ₹50.`,
            symbol: selectedStrikes.peSymbol,
          });
        } else {
          const flipLots = params.enable2xFlip ? params.lots * 2 : params.lots;
          peArmed = false;
          peCloudBlockLogged = false;
          peOptCloseWaitLogged = false;
          pePriceBlockLogged = false;
          activePos = openPosition(
            'PE',
            peSweepPick.symbol,
            bar,
            `Closed Spot (${bar.close.toFixed(2)} < 5m Mid ${redBar5m.mid.toFixed(2)}), ${peSweepOptConfirm.reason}, Opt ₹${peSweepPick.ltp.toFixed(2)} (₹30–₹50) & SMA 30/31 Red · ${get1mConfirmText('PE', bar.close)} (${params.enable2xFlip ? '2x Flip Active' : 'Standard Size'})`,
            'LIQUIDITY SWEEP REVERSAL ALERT (PE FLIP)',
            'SWEEP',
            flipLots
          );
        }
      }
      continue;
    }

    // Re-arm PE/CE only if Spot closes back inside or across the 5m Red Bar boundary
    if (bar.close >= redBar5m.low) {
      peArmed = true;
      peCloudBlockLogged = false;
      peOptCloseWaitLogged = false;
      pePriceBlockLogged = false;
    } else if (smaBearish) {
      peCloudBlockLogged = false;
    }
    if (bar.close <= redBar5m.high) {
      ceArmed = true;
      ceCloudBlockLogged = false;
      ceOptCloseWaitLogged = false;
      cePriceBlockLogged = false;
    } else if (smaBullish) {
      ceCloudBlockLogged = false;
    }

    // Rule 4: Standard Closed-Candle Entry Signals (Spot >/< 5m RB + SMA 30/31 aligned -> Lock fresh ₹30–₹50 strike -> Option close confirmed -> Buy)
    if (!activePos && !closedThisBar && canOpenNewTrade()) {
      if (peArmed && bar.close < redBar5m.low) {
        if (!smaBearish) {
          if (!peCloudBlockLogged) {
            peCloudBlockLogged = true;
            alerts.unshift({
              id: `${bar.timeStr}-PE-SMA-BLOCK`,
              timeStr: bar.timeStr,
              category: 'INFO',
              title: 'PE Entry Blocked (Bullish Green SMA 30/31)',
              detail: `SMA-30 (${bar.sma30.toFixed(2)}) >= SMA-31 (${bar.sma31.toFixed(2)}). Waiting for bearish red cloud before PE entry.`,
            });
          }
        } else {
          const pePick = resolveAndLockEntryStrike('PE');
          if (!pePick.inBand) {
            if (!pePriceBlockLogged) {
              pePriceBlockLogged = true;
              alerts.unshift({
                id: `${bar.timeStr}-PE-PRICE-BLOCK`,
                timeStr: bar.timeStr,
                category: 'INFO',
                title: `PE Entry Waiting (No Strike in ₹30–₹50)`,
                detail: `Latest ${pePick.symbol} is ₹${pePick.ltp.toFixed(2)}. Entry requires a strike strictly above ₹30 and below ₹50.`,
                symbol: pePick.symbol,
              });
            }
          } else {
            pePriceBlockLogged = false;
            const peOptConfirm = getOptionCloseConfirmation(pePick.symbol, 'PE', bar, 'ENTRY');
            if (!peOptConfirm.confirmed) {
              if (!peOptCloseWaitLogged) {
                peOptCloseWaitLogged = true;
                alerts.unshift({
                  id: `${bar.timeStr}-PE-OPT-CLOSE-WAIT`,
                  timeStr: bar.timeStr,
                  category: 'INFO',
                  title: 'PE Waiting: Option Close Below Trigger',
                  detail: `${peOptConfirm.reason}. Candle closing strictly above option price level is required before PE entry.`,
                  symbol: pePick.symbol,
                });
              }
            } else {
              peArmed = false;
              peCloudBlockLogged = false;
              peOptCloseWaitLogged = false;
              pePriceBlockLogged = false;
              activePos = openPosition(
                'PE',
                pePick.symbol,
                bar,
                `Closed Spot (${bar.close.toFixed(2)} < 5m RB Low ${redBar5m.low.toFixed(2)}), ${peOptConfirm.reason}, Opt ₹${pePick.ltp.toFixed(2)} (₹30–₹50) & SMA 30/31 Red · ${get1mConfirmText('PE', bar.close)}`,
                'PE BUY SIGNAL',
                'SIGNAL'
              );
            }
          }
        }
      } else if (ceArmed && bar.close > redBar5m.high) {
        if (!smaBullish) {
          if (!ceCloudBlockLogged) {
            ceCloudBlockLogged = true;
            alerts.unshift({
              id: `${bar.timeStr}-CE-SMA-BLOCK`,
              timeStr: bar.timeStr,
              category: 'INFO',
              title: 'CE Entry Blocked (Bearish Red SMA 30/31)',
              detail: `SMA-30 (${bar.sma30.toFixed(2)}) < SMA-31 (${bar.sma31.toFixed(2)}). Waiting for bullish green cloud before CE entry.`,
            });
          }
        } else {
          const cePick = resolveAndLockEntryStrike('CE');
          if (!cePick.inBand) {
            if (!cePriceBlockLogged) {
              cePriceBlockLogged = true;
              alerts.unshift({
                id: `${bar.timeStr}-CE-PRICE-BLOCK`,
                timeStr: bar.timeStr,
                category: 'INFO',
                title: `CE Entry Waiting (No Strike in ₹30–₹50)`,
                detail: `Latest ${cePick.symbol} is ₹${cePick.ltp.toFixed(2)}. Entry requires a strike strictly above ₹30 and below ₹50.`,
                symbol: cePick.symbol,
              });
            }
          } else {
            cePriceBlockLogged = false;
            const ceOptConfirm = getOptionCloseConfirmation(cePick.symbol, 'CE', bar, 'ENTRY');
            if (!ceOptConfirm.confirmed) {
              if (!ceOptCloseWaitLogged) {
                ceOptCloseWaitLogged = true;
                alerts.unshift({
                  id: `${bar.timeStr}-CE-OPT-CLOSE-WAIT`,
                  timeStr: bar.timeStr,
                  category: 'INFO',
                  title: 'CE Waiting: Option Close Below Trigger',
                  detail: `${ceOptConfirm.reason}. Candle closing strictly above option price level is required before CE entry.`,
                  symbol: cePick.symbol,
                });
              }
            } else {
              ceArmed = false;
              ceCloudBlockLogged = false;
              ceOptCloseWaitLogged = false;
              cePriceBlockLogged = false;
              activePos = openPosition(
                'CE',
                cePick.symbol,
                bar,
                `Closed Spot (${bar.close.toFixed(2)} > 5m RB High ${redBar5m.high.toFixed(2)}), ${ceOptConfirm.reason}, Opt ₹${cePick.ltp.toFixed(2)} (₹30–₹50) & SMA 30/31 Green · ${get1mConfirmText('CE', bar.close)}`,
                'CE BUY SIGNAL',
                'SIGNAL'
              );
            }
          }
        }
      }
    }
  }

  // Close open position cleanly at final session bar (09:45 in trial, or >=15:25 IST in live)
  const latestBar = visibleSession[visibleSession.length - 1];
  const shouldCloseAtSessionEnd = isLiveFeed
    ? latestBar.timeStr >= '15:25'
    : clampedStep === sessionAll.length;

  if (shouldCloseAtSessionEnd && activePos) {
    const finalLtp = getOptLtp(activePos.symbol, latestBar.close, latestBar.timeStr, true);
    logTrade(
      activePos,
      latestBar.timeStr,
      finalLtp,
      activePos.remainingLots,
      isLiveFeed ? 'Intraday 15:25 Square-Off' : 'End of Simulation Close'
    );
    alerts.unshift({
      id: `${latestBar.timeStr}-EOS`,
      timeStr: latestBar.timeStr,
      category: 'INFO',
      title: `Session Wrap-Up: ${activePos.symbol}`,
      detail: `Closed remaining ${activePos.remainingLots} lot(s) @ ₹${finalLtp.toFixed(2)} at ${latestBar.timeStr} IST.`,
    });
    activePos = null;
  }

  const valuationSpot =
    isLiveFeed && typeof runningSpotPrice === 'number' && runningSpotPrice > 0
      ? runningSpotPrice
      : latestBar.close;

  // Refresh live unrealized P&L & preview TSL ratchet on activePos
  if (activePos) {
    const ltp = getOptLtp(activePos.symbol, valuationSpot, latestBar.timeStr, true, true);
    activePos.currentLtp = ltp;
    activePos.peakLtp = Math.max(activePos.peakLtp, ltp);
    if (params.enableLastLotTsl !== false && activePos.tslActive) {
      const tslGap = Math.max(4, round2(activePos.riskPts * 0.45));
      const profitFloor = round2(
        activePos.entryPrice + (activePos.peakLtp - activePos.entryPrice) * 0.72
      );
      activePos.stopLoss = round2(
        Math.max(activePos.stopLoss, activePos.target1, activePos.peakLtp - tslGap, profitFloor)
      );
    }
    activePos.unrealizedPnl = round2(
      (ltp - activePos.entryPrice) * activePos.remainingLots * activePos.lotSize
    );
  }

  const totalRealizedPnl = round2(closedTrades.reduce((acc, t) => acc + t.pnlInr, 0));
  const totalUnrealizedPnl = activePos ? activePos.unrealizedPnl : 0;

  const buildOptSeries = (strike: number, side: 'CE' | 'PE'): OptionCandle[] => {
    const sym =
      side === 'CE'
        ? selectedStrikes?.ceSymbol ?? `${params.expiryPrefix}${strike}CE`
        : selectedStrikes?.peSymbol ?? `${params.expiryPrefix}${strike}PE`;

    const rawSession: OptionCandle[] = visibleSession.map((b) => {
      const realTuple = getRealOptTuple(sym, b.timeStr);
      if (realTuple && realTuple[3] > 0) {
        return {
          timeStr: b.timeStr,
          open: round2(realTuple[0]),
          high: round2(realTuple[1]),
          low: round2(realTuple[2]),
          close: round2(realTuple[3]),
          isClosed: true,
        };
      }
      const o = getCalibratedGreeks(b.open, strike, side, b.timeStr).price;
      let c = getCalibratedGreeks(b.close, strike, side, b.timeStr).price;
      const p1 = getCalibratedGreeks(b.high, strike, side, b.timeStr).price;
      const p2 = getCalibratedGreeks(b.low, strike, side, b.timeStr).price;
      const recorded = recordedQuotes?.[b.timeStr]?.[strike];
      if (recorded) {
        const recVal = side === 'CE' ? recorded.ceLtp : recorded.peLtp;
        if (recVal > 0) c = recVal;
      }
      return {
        timeStr: b.timeStr,
        open: o,
        high: Math.max(o, c, p1, p2),
        low: Math.min(o, c, p1, p2),
        close: c,
        isClosed: true,
      };
    });

    // Seed option SMA-30/31 with warm-up bars shifted smoothly to session open so early-morning cloud has real polarity
    const warmupSpot = allCandles.slice(0, warmupCount);
    const warmupOptRaw = warmupSpot.map((wb) =>
      getCalibratedGreeks(wb.close, strike, side, wb.timeStr).price
    );
    const anchorOffset =
      rawSession.length > 0 && warmupOptRaw.length > 0
        ? rawSession[0].open - warmupOptRaw[warmupOptRaw.length - 1]
        : 0;
    const closeWin: number[] = warmupOptRaw
      .slice(-35)
      .map((px) => Math.max(0.5, px + anchorOffset));

    return rawSession.map((bar) => {
      closeWin.push(bar.close);
      if (closeWin.length > 35) closeWin.shift();
      const w30 = closeWin.slice(-30);
      const w31 = closeWin.slice(-31);
      const sma30 = round2(w30.reduce((acc, v) => acc + v, 0) / w30.length);
      const sma31 = round2(w31.reduce((acc, v) => acc + v, 0) / w31.length);
      return {
        ...bar,
        sma30,
        sma31,
      };
    });
  };

  const ceCandles = selectedStrikes ? buildOptSeries(selectedStrikes.ceStrike, 'CE') : [];
  const peCandles = selectedStrikes ? buildOptSeries(selectedStrikes.peStrike, 'PE') : [];
  const realFnoOptionData = Boolean(
    selectedStrikes &&
      realOptionCandles?.[selectedStrikes.ceSymbol] &&
      Object.keys(realOptionCandles[selectedStrikes.ceSymbol]).length > 0 &&
      realOptionCandles?.[selectedStrikes.peSymbol] &&
      Object.keys(realOptionCandles[selectedStrikes.peSymbol]).length > 0
  );
  const ceFiveMinCandles = buildOptionFiveMinCandles(ceCandles);
  const peFiveMinCandles = buildOptionFiveMinCandles(peCandles);
  const ceRedBar1m = findOptionRedBar(ceCandles, '1-MIN');
  const ceRedBar5m = findOptionRedBar(ceFiveMinCandles, '5-MIN');
  const peRedBar1m = findOptionRedBar(peCandles, '1-MIN');
  const peRedBar5m = findOptionRedBar(peFiveMinCandles, '5-MIN');

  const buildRunningOptBar = (strike: number, side: 'CE' | 'PE'): OptionCandle | null => {
    const rb = liveChainOverride?.runningBar;
    if (!isLiveFeed || !rb) return null;
    if (visibleSession.some((b) => b.timeStr === rb.timeStr)) return null;
    const sym =
      side === 'CE'
        ? selectedStrikes?.ceSymbol ?? `${params.expiryPrefix}${strike}CE`
        : selectedStrikes?.peSymbol ?? `${params.expiryPrefix}${strike}PE`;
    const liveQuote = getLiveChainQuote(strike, side);
    const liveRealBar = realOptionCandles?.[sym]?.[rb.timeStr];
    if (liveRealBar && liveRealBar[3] > 0) {
      const cVal = liveQuote !== null && liveQuote > 0 ? liveQuote : round2(liveRealBar[3]);
      return {
        timeStr: rb.timeStr,
        open: round2(liveRealBar[0]),
        high: Math.max(round2(liveRealBar[1]), cVal),
        low: Math.min(round2(liveRealBar[2]), cVal),
        close: cVal,
        isClosed: false,
      };
    }
    const prevReal = getRealOptTuple(sym, rb.timeStr);
    if (prevReal && liveQuote !== null && liveQuote > 0) {
      const openVal = round2(prevReal[3]);
      return {
        timeStr: rb.timeStr,
        open: openVal,
        high: Math.max(openVal, liveQuote),
        low: Math.min(openVal, liveQuote),
        close: liveQuote,
        isClosed: false,
      };
    }
    const o = getCalibratedGreeks(rb.open, strike, side, rb.timeStr).price;
    const p1 = getCalibratedGreeks(rb.high, strike, side, rb.timeStr).price;
    const p2 = getCalibratedGreeks(rb.low, strike, side, rb.timeStr).price;
    const c =
      liveQuote !== null && liveQuote > 0
        ? liveQuote
        : getCalibratedGreeks(rb.close, strike, side, rb.timeStr).price;
    return {
      timeStr: rb.timeStr,
      open: o,
      high: Math.max(o, c, p1, p2),
      low: Math.min(o, c, p1, p2),
      close: c,
      isClosed: false,
    };
  };

  const ceRunningBar = selectedStrikes
    ? buildRunningOptBar(selectedStrikes.ceStrike, 'CE')
    : null;
  const peRunningBar = selectedStrikes
    ? buildRunningOptBar(selectedStrikes.peStrike, 'PE')
    : null;

  const remainingDteDays = getRemainingTradingDaysToTuesdayExpiry(
    latestBar.timeStr,
    todayDateIst,
    expiryDateStr
  );

  const uniqueAlerts: StrategyAlert[] = [];
  const seenAlertIds = new Set<string>();
  for (const a of alerts) {
    if (seenAlertIds.has(a.id)) continue;
    seenAlertIds.add(a.id);
    uniqueAlerts.push(a);
  }

  const visibleAll1m = allCandles.slice(0, warmupCount + clampedStep);
  const warmup1m = allCandles.slice(0, warmupCount);
  const all5mWarmup = buildFiveMinCandles(warmup1m);
  const session5mRaw = buildFiveMinCandles(visibleSession);
  const combined5m = [...all5mWarmup, ...session5mRaw];
  const mom5mFull = computeMomentumSeries(combined5m, 14);
  const fiveMinCandlesWithMom: FiveMinCandle[] = session5mRaw.map((bar, idx) => ({
    ...bar,
    ...mom5mFull[all5mWarmup.length + idx],
  }));

  const mom1mVisible: MomentumBarOutput[] = visibleAll1m.map((c) => ({
    atr14: c.atr14 ?? 0,
    adx14: c.adx14 ?? 0,
    plusDi14: c.plusDi14 ?? 0,
    minusDi14: c.minusDi14 ?? 0,
    chop14: c.chop14 ?? 50,
  }));
  const momentum = buildMomentumSnapshot(
    summarizeMomentumMetrics(mom1mVisible, 14),
    summarizeMomentumMetrics(mom5mFull, 14)
  );

  return {
    stepIndex: clampedStep,
    totalSessionBars: sessionAll.length,
    currentTimeStr: latestBar.timeStr,
    spotClose: valuationSpot,
    sma30: latestBar.sma30,
    sma31: latestBar.sma31,
    sessionCandles: visibleSession,
    fiveMinCandles: fiveMinCandlesWithMom,
    redBar1m,
    redBar5m,
    momentum,
    selectedStrikes,
    optionChain: buildOptionChain(
      valuationSpot,
      params.expiryPrefix,
      selectedStrikes,
      latestBar.timeStr,
      impliedIvUsed,
      todayDateIst,
      liveRows,
      forwardBasis,
      getCalibratedGreeks,
      expiryDateStr
    ),
    optionChainSource,
    realFnoOptionData,
    indiaVixUsed,
    impliedIvUsed,
    remainingDteDays,
    activePosition: activePos,
    closedTrades,
    alerts: uniqueAlerts,
    totalRealizedPnl,
    totalUnrealizedPnl,
    ceLiveLtp: selectedStrikes
      ? getOptLtp(selectedStrikes.ceSymbol, valuationSpot, latestBar.timeStr, true, true)
      : null,
    peLiveLtp: selectedStrikes
      ? getOptLtp(selectedStrikes.peSymbol, valuationSpot, latestBar.timeStr, true, true)
      : null,
    ceCandles,
    peCandles,
    ceFiveMinCandles,
    peFiveMinCandles,
    ceRunningBar,
    peRunningBar,
    ceRedBar1m,
    ceRedBar5m,
    peRedBar1m,
    peRedBar5m,
  };
}

export function generateTradesCsv(trades: ClosedTrade[]): string {
  const headers = [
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
  const rows = trades.map((t) => [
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
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
