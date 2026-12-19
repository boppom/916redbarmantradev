export type RealOptionOhlcTuple = [number, number, number, number]; // [open, high, low, close]

export interface LockCandidateSnapshot {
  symbol: string;
  strike: number;
  ltp: number;
  selected: boolean;
}

export interface RealOptionSelection {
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

interface GrowwFnoChartJson {
  candles?: Array<[number, number, number, number, number, number?]>;
}

interface GrowwOptionChainJson {
  optionChain?: {
    expiryDetailsDto?: { currentExpiry?: string; expiryLotSize?: number };
    optionChains?: Array<{
      strikePrice?: number;
      callOption?: { growwContractId?: string; ltp?: number };
      putOption?: { growwContractId?: string; ltp?: number };
    }>;
  };
}

const FNO_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  Accept: 'application/json',
};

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

function approxBsPrice(
  forward: number,
  strike: number,
  side: 'CE' | 'PE',
  remDays: number,
  ivPct: number
): number {
  const T = Math.max(0.025, remDays) / 252.0;
  const sqrtT = Math.sqrt(T);
  const sigma = Math.max(0.06, Math.min(0.65, ivPct / 100));
  const d1 = (Math.log(forward / strike) + 0.5 * sigma * sigma * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  return side === 'CE'
    ? Math.max(0.5, forward * normCdf(d1) - strike * normCdf(d2))
    : Math.max(0.5, strike * normCdf(-d2) - forward * normCdf(-d1));
}

function toIstDateAndHm(unixSec: number): { dateStr: string; hhmm: string } {
  const iso = new Date((unixSec + 19800) * 1000).toISOString();
  return { dateStr: iso.slice(0, 10), hhmm: iso.slice(11, 16) };
}

function remainingTradingDaysBetween(dateStr: string, expiryDateStr: string, timeStr: string): number {
  const [ty, tm, td] = dateStr.split('-').map(Number);
  const [ey, em, ed] = expiryDateStr.split('-').map(Number);
  const base = new Date(Date.UTC(ty, tm - 1, td));
  const diff = Math.max(0, Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) / 86_400_000));
  const [hh, mm] = timeStr.split(':').map(Number);
  const minsOfDay = hh * 60 + mm;
  const open = 9 * 60 + 15;
  const close = 15 * 60 + 30;
  let rem = minsOfDay <= open ? 1 : minsOfDay < close ? (close - minsOfDay) / 375 : 0;
  for (let off = 1; off <= diff; off++) {
    const d = new Date(base.getTime() + off * 86_400_000);
    const wd = d.getUTCDay();
    if (wd >= 1 && wd <= 5) rem += 1;
  }
  return Math.max(0.05, rem);
}

/** Run async tasks with bounded concurrency to prevent Groww API throttling/drops */
async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;
  const runWorker = async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx]);
    }
  };
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

/** In-memory cache of fetched contract multi-day 1m OHLC maps (symbol -> dateStr -> hhmm -> tuple) */
const contractCache = new Map<
  string,
  { ts: number; byDate: Record<string, Record<string, RealOptionOhlcTuple>> }
>();

export async function fetchActiveGrowwChainMeta(spotHint?: number): Promise<{
  expiryPrefix: string | null;
  expiryDate: string | null;
  forwardBasis: number;
}> {
  try {
    const r = await fetch('https://groww.in/v1/api/option_chain_service/v1/option_chain/nifty', {
      headers: FNO_HEADERS,
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) return { expiryPrefix: null, expiryDate: null, forwardBasis: 0 };
    const j = (await r.json()) as GrowwOptionChainJson;
    const expiryDate = j.optionChain?.expiryDetailsDto?.currentExpiry ?? null;
    const list = j.optionChain?.optionChains ?? [];
    let expiryPrefix: string | null = null;
    const rows: Array<{ strike: number; ce: number; pe: number }> = [];
    for (const item of list) {
      const strike = Math.round(Number(item.strikePrice ?? 0) / 100);
      const ceSym = item.callOption?.growwContractId;
      const ce = Number(item.callOption?.ltp ?? 0);
      const pe = Number(item.putOption?.ltp ?? 0);
      if (!expiryPrefix && ceSym && strike > 0 && ceSym.endsWith(`${strike}CE`)) {
        expiryPrefix = ceSym.slice(0, -(String(strike).length + 2));
      }
      if (strike > 0 && ce > 0 && pe > 0) rows.push({ strike, ce, pe });
    }
    let forwardBasis = 0;
    if (spotHint && spotHint > 0 && rows.length > 0) {
      const atm3 = [...rows].sort((a, b) => Math.abs(a.strike - spotHint) - Math.abs(b.strike - spotHint)).slice(0, 3);
      forwardBasis = round2(
        Math.max(-120, Math.min(250, atm3.reduce((acc, r) => acc + (r.strike + r.ce - r.pe - spotHint), 0) / atm3.length))
      );
    }
    return { expiryPrefix, expiryDate, forwardBasis };
  } catch {
    return { expiryPrefix: null, expiryDate: null, forwardBasis: 0 };
  }
}

export async function fetchGrowwOptionContractHistory(
  symbol: string,
  daysBack: number = 8,
  ttlMs: number = 120_000,
  retries: number = 1
): Promise<Record<string, Record<string, RealOptionOhlcTuple>>> {
  const now = Date.now();
  const cached = contractCache.get(symbol);
  if (cached && now - cached.ts < ttlMs && Object.keys(cached.byDate).length > 0) {
    return cached.byDate;
  }

  const startMs = now - daysBack * 86_400_000;
  const url = `https://groww.in/v1/api/stocks_fo_data/v1/charting_service/delayed/chart/exchange/NSE/segment/FNO/${symbol}?endTimeInMillis=${now}&intervalInMinutes=1&startTimeInMillis=${startMs}`;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(url, {
        headers: FNO_HEADERS,
        signal: AbortSignal.timeout(7000),
      });
      if (resp.status === 404) return {};
      if (!resp.ok) {
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
          continue;
        }
        return {};
      }
      const json = (await resp.json()) as GrowwFnoChartJson;
      const candles = json.candles ?? [];
      const byDate: Record<string, Record<string, RealOptionOhlcTuple>> = {};
      for (const c of candles) {
        const [tsSec, o, h, l, cl] = c;
        if (
          typeof tsSec !== 'number' ||
          typeof o !== 'number' ||
          typeof h !== 'number' ||
          typeof l !== 'number' ||
          typeof cl !== 'number'
        ) {
          continue;
        }
        const { dateStr, hhmm } = toIstDateAndHm(tsSec);
        if (hhmm < '09:15' || hhmm > '15:29') continue;
        if (!byDate[dateStr]) byDate[dateStr] = {};
        byDate[dateStr][hhmm] = [round2(o), round2(h), round2(l), round2(cl)];
      }
      if (Object.keys(byDate).length > 0) {
        contractCache.set(symbol, { ts: now, byDate });
      }
      return byDate;
    } catch {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
        continue;
      }
      return {};
    }
  }
  return {};
}

export function buildCandidateStrikesForTarget(
  spot: number,
  side: 'CE' | 'PE',
  remDays: number,
  ivPct: number,
  forwardBasis: number,
  halfBandSteps: number = 4
): number[] {
  const forward = spot + forwardBasis;
  const atm = Math.round(forward / 50) * 50;
  let bestStrike = atm;
  let bestDiff = Infinity;
  for (let offset = -1200; offset <= 1200; offset += 50) {
    const k = atm + offset;
    if (side === 'CE' && k < atm) continue;
    if (side === 'PE' && k > atm) continue;
    const px = approxBsPrice(forward, k, side, remDays, ivPct);
    const diff = Math.abs(px - 35);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestStrike = k;
    }
  }
  const strikes: number[] = [];
  for (let step = -halfBandSteps; step <= halfBandSteps; step++) {
    strikes.push(bestStrike + step * 50);
  }
  return strikes;
}

export function pickBestBelow40WithProof(
  symbolSeries: Map<string, Record<string, RealOptionOhlcTuple>>,
  prefix: string,
  side: 'CE' | 'PE',
  atTime: string
): { symbol: string; strike: number; ltp: number; candidates: LockCandidateSnapshot[] } | null {
  const list: Array<{ symbol: string; strike: number; ltp: number }> = [];
  for (const [sym, map] of symbolSeries.entries()) {
    if (!sym.startsWith(prefix) || !sym.endsWith(side)) continue;
    const bar = map[atTime];
    if (!bar || !(bar[3] > 0)) continue;
    const strikeStr = sym.slice(prefix.length, -2);
    const strike = Number(strikeStr);
    if (!Number.isFinite(strike) || strike <= 0) continue;
    list.push({ symbol: sym, strike, ltp: round2(bar[3]) });
  }
  if (list.length === 0) return null;

  const pref = list.filter((c) => c.ltp >= 15 && c.ltp < 40).sort((a, b) => b.ltp - a.ltp);
  const below40 = list.filter((c) => c.ltp > 0 && c.ltp < 40).sort((a, b) => b.ltp - a.ltp);
  const chosen =
    pref.length > 0
      ? pref[0]
      : below40.length > 0
      ? below40[0]
      : [...list].sort((a, b) => a.ltp - b.ltp)[0];

  // Sort by strike ascending so proof shows exact adjacent ITM/OTM pair around ₹40
  const byStrike = [...list].sort((a, b) => a.strike - b.strike);
  const chosenIdx = byStrike.findIndex((c) => c.symbol === chosen.symbol);
  const startIdx = Math.max(0, chosenIdx - 1);
  const endIdx = Math.min(byStrike.length, chosenIdx + 2);
  const candidates: LockCandidateSnapshot[] = byStrike.slice(startIdx, endIdx).map((c) => ({
    symbol: c.symbol,
    strike: c.strike,
    ltp: c.ltp,
    selected: c.symbol === chosen.symbol,
  }));

  return { ...chosen, candidates };
}

export function pickBestBelow40FromRealMap(
  symbolSeries: Map<string, Record<string, RealOptionOhlcTuple>>,
  prefix: string,
  side: 'CE' | 'PE',
  atTime: string
): { symbol: string; strike: number; ltp: number } | null {
  const res = pickBestBelow40WithProof(symbolSeries, prefix, side, atTime);
  return res ? { symbol: res.symbol, strike: res.strike, ltp: res.ltp } : null;
}

/**
 * Ensures the true ₹40 boundary strike is definitely present by fetching any missing
 * adjacent ±50 strike closer to ATM (if best < 40) or further OTM (if best >= 40).
 */
async function ensureBoundaryStrikesPresent(
  daySeries: Map<string, Record<string, RealOptionOhlcTuple>>,
  prefix: string,
  side: 'CE' | 'PE',
  dateStr: string,
  atTime: string,
  daysBack: number,
  ttlMs: number
): Promise<void> {
  for (let step = 0; step < 3; step++) {
    const picked = pickBestBelow40WithProof(daySeries, prefix, side, atTime);
    if (!picked) break;
    // Direction toward higher premium: CE -> lower strike (-50), PE -> higher strike (+50)
    const towardHigher = side === 'CE' ? -50 : 50;
    const neighborStrike =
      picked.ltp < 40 ? picked.strike + towardHigher : picked.strike - towardHigher;
    const neighborSym = `${prefix}${neighborStrike}${side}`;
    if (daySeries.has(neighborSym)) break;
    const byDate = await fetchGrowwOptionContractHistory(neighborSym, daysBack, ttlMs, 1);
    const map = byDate[dateStr];
    if (!map || !map[atTime]) break;
    daySeries.set(neighborSym, map);
  }
}

export async function fetchRealOptionsForDayAndRedBar(
  dateStr: string,
  expiryPrefix: string,
  expiryDateStr: string,
  spotAtRedBar: number,
  redBarTime: string,
  ivPct: number,
  forwardBasis: number,
  extraSymbols: string[] = [],
  ttlMs: number = 30_000
): Promise<{
  realOptionCandles: Record<string, Record<string, RealOptionOhlcTuple>>;
  realOptionSelection: RealOptionSelection | null;
}> {
  const remDays = remainingTradingDaysBetween(dateStr, expiryDateStr, redBarTime);
  const ceStrikes = buildCandidateStrikesForTarget(spotAtRedBar, 'CE', remDays, ivPct, forwardBasis, 4);
  const peStrikes = buildCandidateStrikesForTarget(spotAtRedBar, 'PE', remDays, ivPct, forwardBasis, 4);
  const symSet = new Set<string>([
    ...ceStrikes.map((k) => `${expiryPrefix}${k}CE`),
    ...peStrikes.map((k) => `${expiryPrefix}${k}PE`),
    ...extraSymbols.filter(Boolean),
  ]);

  const fetched = await mapWithConcurrency(Array.from(symSet), 6, async (sym) => ({
    sym,
    byDate: await fetchGrowwOptionContractHistory(sym, 8, ttlMs, 1),
  }));

  const daySeries = new Map<string, Record<string, RealOptionOhlcTuple>>();
  for (const { sym, byDate } of fetched) {
    const map = byDate[dateStr];
    if (map && Object.keys(map).length > 0) {
      daySeries.set(sym, map);
    }
  }

  // Verify the immediate ₹40 boundary neighbor is fetched on both sides
  await Promise.all([
    ensureBoundaryStrikesPresent(daySeries, expiryPrefix, 'CE', dateStr, redBarTime, 8, ttlMs),
    ensureBoundaryStrikesPresent(daySeries, expiryPrefix, 'PE', dateStr, redBarTime, 8, ttlMs),
  ]);

  const bestCe = pickBestBelow40WithProof(daySeries, expiryPrefix, 'CE', redBarTime);
  const bestPe = pickBestBelow40WithProof(daySeries, expiryPrefix, 'PE', redBarTime);

  const realOptionCandles: Record<string, Record<string, RealOptionOhlcTuple>> = {};
  if (bestCe && daySeries.has(bestCe.symbol)) {
    realOptionCandles[bestCe.symbol] = daySeries.get(bestCe.symbol)!;
  }
  if (bestPe && daySeries.has(bestPe.symbol)) {
    realOptionCandles[bestPe.symbol] = daySeries.get(bestPe.symbol)!;
  }
  for (const ex of extraSymbols) {
    if (ex && daySeries.has(ex)) {
      realOptionCandles[ex] = daySeries.get(ex)!;
    }
  }

  const realOptionSelection: RealOptionSelection | null =
    bestCe && bestPe
      ? {
          ceSymbol: bestCe.symbol,
          ceStrike: bestCe.strike,
          ceEntryScanLtp: bestCe.ltp,
          peSymbol: bestPe.symbol,
          peStrike: bestPe.strike,
          peEntryScanLtp: bestPe.ltp,
          lockedAtTime: redBarTime,
          ceCandidates: bestCe.candidates,
          peCandidates: bestPe.candidates,
        }
      : null;

  return { realOptionCandles, realOptionSelection };
}

export async function enrichRecentDaysWithRealFnoOptions<
  T extends {
    dateStr: string;
    vix: number;
    expiryPrefix: string;
    expiryDateStr: string;
    bars: Array<[string, number, number, number, number, number]>;
  }
>(
  days: T[]
): Promise<
  Array<
    T & {
      forwardBasis: number;
      optionPriceSource: 'NSE_FNO_ACTUAL' | 'ESTIMATED_BS';
      realOptionCandles: Record<string, Record<string, RealOptionOhlcTuple>> | null;
      realOptionSelection: RealOptionSelection | null;
    }
  >
> {
  const newestSpot = days[0]?.bars[days[0].bars.length - 1]?.[4] ?? 0;
  const meta = await fetchActiveGrowwChainMeta(newestSpot);
  const activePrefix = meta.expiryPrefix ?? days[0]?.expiryPrefix ?? '';
  const forwardBasis = meta.forwardBasis;

  // Build deduplicated candidate symbol list for all days on the active expiry
  const candidateSymbols = new Set<string>();
  const dayRedBars = new Map<string, { time: string; spot: number }>();

  for (const day of days) {
    const rb = day.bars.find((b) => b[0] >= '09:16' && b[4] < b[1]);
    if (rb) {
      dayRedBars.set(day.dateStr, { time: rb[0], spot: rb[4] });
    }
    if (day.expiryPrefix !== activePrefix || !rb) continue;
    const remDays = remainingTradingDaysBetween(day.dateStr, day.expiryDateStr, rb[0]);
    for (const k of buildCandidateStrikesForTarget(rb[4], 'CE', remDays, day.vix, forwardBasis, 4)) {
      candidateSymbols.add(`${activePrefix}${k}CE`);
    }
    for (const k of buildCandidateStrikesForTarget(rb[4], 'PE', remDays, day.vix, forwardBasis, 4)) {
      candidateSymbols.add(`${activePrefix}${k}PE`);
    }
  }

  const symHistory = new Map<string, Record<string, Record<string, RealOptionOhlcTuple>>>();
  if (candidateSymbols.size > 0) {
    const fetched = await mapWithConcurrency(Array.from(candidateSymbols), 6, async (sym) => ({
      sym,
      byDate: await fetchGrowwOptionContractHistory(sym, 8, 120_000, 1),
    }));
    for (const { sym, byDate } of fetched) {
      if (Object.keys(byDate).length > 0) {
        symHistory.set(sym, byDate);
      }
    }
  }

  const enriched = [];
  for (const day of days) {
    const rb = dayRedBars.get(day.dateStr);
    if (day.expiryPrefix !== activePrefix || !rb) {
      enriched.push({
        ...day,
        forwardBasis,
        optionPriceSource: 'ESTIMATED_BS' as const,
        realOptionCandles: null,
        realOptionSelection: null,
      });
      continue;
    }

    const daySeries = new Map<string, Record<string, RealOptionOhlcTuple>>();
    for (const [sym, byDate] of symHistory.entries()) {
      const m = byDate[day.dateStr];
      if (m && Object.keys(m).length > 0) {
        daySeries.set(sym, m);
      }
    }

    // Verify immediate ₹40 boundary neighbors exist for this specific day
    await Promise.all([
      ensureBoundaryStrikesPresent(daySeries, day.expiryPrefix, 'CE', day.dateStr, rb.time, 8, 120_000),
      ensureBoundaryStrikesPresent(daySeries, day.expiryPrefix, 'PE', day.dateStr, rb.time, 8, 120_000),
    ]);

    const bestCe = pickBestBelow40WithProof(daySeries, day.expiryPrefix, 'CE', rb.time);
    const bestPe = pickBestBelow40WithProof(daySeries, day.expiryPrefix, 'PE', rb.time);

    if (!bestCe || !bestPe) {
      enriched.push({
        ...day,
        forwardBasis,
        optionPriceSource: 'ESTIMATED_BS' as const,
        realOptionCandles: null,
        realOptionSelection: null,
      });
      continue;
    }

    enriched.push({
      ...day,
      forwardBasis,
      optionPriceSource: 'NSE_FNO_ACTUAL' as const,
      realOptionCandles: {
        [bestCe.symbol]: daySeries.get(bestCe.symbol)!,
        [bestPe.symbol]: daySeries.get(bestPe.symbol)!,
      },
      realOptionSelection: {
        ceSymbol: bestCe.symbol,
        ceStrike: bestCe.strike,
        ceEntryScanLtp: bestCe.ltp,
        peSymbol: bestPe.symbol,
        peStrike: bestPe.strike,
        peEntryScanLtp: bestPe.ltp,
        lockedAtTime: rb.time,
        ceCandidates: bestCe.candidates,
        peCandidates: bestPe.candidates,
      },
    });
  }
  return enriched;
}
