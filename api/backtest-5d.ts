type RecentBarTuple = [string, number, number, number, number, number];
type RealOptionOhlcTuple = [number, number, number, number];

interface LockCandidateSnapshot {
  symbol: string;
  strike: number;
  ltp: number;
  selected: boolean;
}

interface RealOptionSelection {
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

interface RecentBacktestDay {
  dateStr: string;
  weekday: number;
  vix: number;
  expiryPrefix: string;
  expiryDateStr: string;
  forwardBasis: number;
  optionPriceSource: 'NSE_FNO_ACTUAL' | 'ESTIMATED_BS';
  realOptionCandles: Record<string, Record<string, RealOptionOhlcTuple>> | null;
  realOptionSelection: RealOptionSelection | null;
  bars: RecentBarTuple[];
  warmupBars: RecentBarTuple[];
}

interface VercelReq {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

interface IntradayBar {
  timeStr: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface GrowwChartJson {
  candles?: Array<[number, number, number, number, number, number?]>;
}

interface GrowwOptionChainJson {
  optionChain?: {
    expiryDetailsDto?: { currentExpiry?: string };
    optionChains?: Array<{
      strikePrice?: number;
      callOption?: { growwContractId?: string; ltp?: number };
      putOption?: { growwContractId?: string; ltp?: number };
    }>;
  };
}

interface YahooChartJson {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
  };
}

const HEADERS = {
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

function approxBsPrice(forward: number, strike: number, side: 'CE' | 'PE', remDays: number, ivPct: number): number {
  const T = Math.max(0.025, remDays) / 252.0;
  const sqrtT = Math.sqrt(T);
  const sigma = Math.max(0.06, Math.min(0.65, ivPct / 100));
  const d1 = (Math.log(forward / strike) + 0.5 * sigma * sigma * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  return side === 'CE'
    ? Math.max(0.5, forward * normCdf(d1) - strike * normCdf(d2))
    : Math.max(0.5, strike * normCdf(-d2) - forward * normCdf(-d1));
}

function remainingTradingDaysBetween(dateStr: string, expiryDateStr: string, timeStr: string): number {
  const [ty, tm, td] = dateStr.split('-').map(Number);
  const [ey, em, ed] = expiryDateStr.split('-').map(Number);
  const base = new Date(Date.UTC(ty, tm - 1, td));
  const diff = Math.max(0, Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) / 86_400_000));
  const [hh, mm] = timeStr.split(':').map(Number);
  const mins = hh * 60 + mm;
  let rem = mins <= 555 ? 1 : mins < 930 ? (930 - mins) / 375 : 0;
  for (let off = 1; off <= diff; off++) {
    const wd = new Date(base.getTime() + off * 86_400_000).getUTCDay();
    if (wd >= 1 && wd <= 5) rem += 1;
  }
  return Math.max(0.05, rem);
}

function buildCandidates(spot: number, side: 'CE' | 'PE', remDays: number, ivPct: number, basis: number): number[] {
  const fwd = spot + basis;
  const atm = Math.round(fwd / 50) * 50;
  let bestK = atm;
  let bestDiff = Infinity;
  for (let off = -1200; off <= 1200; off += 50) {
    const k = atm + off;
    if (side === 'CE' && k < atm) continue;
    if (side === 'PE' && k > atm) continue;
    const diff = Math.abs(approxBsPrice(fwd, k, side, remDays, ivPct) - 40);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestK = k;
    }
  }
  const out: number[] = [];
  for (let s = -5; s <= 5; s++) out.push(bestK + s * 50);
  return out;
}

function toIstStamp(unixSec: number): { dateStr: string; hhmm: string; weekday: number } {
  const ist = new Date((unixSec + 19800) * 1000);
  const iso = ist.toISOString();
  return {
    dateStr: iso.slice(0, 10),
    hhmm: iso.slice(11, 16),
    weekday: ist.getUTCDay(),
  };
}

function getTuesdayExpiryForDate(dateStr: string): {
  expiryPrefix: string;
  expiryDateStr: string;
} {
  const [y, m, d] = dateStr.split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  const wd = base.getUTCDay();
  const daysToTue = (2 - wd + 7) % 7;
  base.setUTCDate(base.getUTCDate() + daysToTue);
  const ey = base.getUTCFullYear();
  const em = base.getUTCMonth() + 1;
  const ed = base.getUTCDate();
  const yy = String(ey).slice(-2);
  const monCode = em === 10 ? 'O' : em === 11 ? 'N' : em === 12 ? 'D' : String(em);
  const dd = String(ed).padStart(2, '0');
  return {
    expiryPrefix: `NIFTY${yy}${monCode}${dd}`,
    expiryDateStr: `${ey}-${String(em).padStart(2, '0')}-${dd}`,
  };
}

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
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker()));
  return results;
}

async function fetchFnoHistory(
  sym: string,
  now: number,
  retries: number = 1
): Promise<Record<string, Record<string, RealOptionOhlcTuple>>> {
  const startMs = now - 8 * 86_400_000;
  const url = `https://groww.in/v1/api/stocks_fo_data/v1/charting_service/delayed/chart/exchange/NSE/segment/FNO/${sym}?endTimeInMillis=${now}&intervalInMinutes=1&startTimeInMillis=${startMs}`;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(7000) });
      if (r.status === 404) return {};
      if (!r.ok) {
        if (attempt < retries) {
          await new Promise((res) => setTimeout(res, 250 * (attempt + 1)));
          continue;
        }
        return {};
      }
      const j = (await r.json()) as GrowwChartJson;
      const byDate: Record<string, Record<string, RealOptionOhlcTuple>> = {};
      for (const c of j.candles ?? []) {
        const [ts, o, h, l, cl] = c;
        if (typeof ts !== 'number' || typeof o !== 'number' || typeof h !== 'number' || typeof l !== 'number' || typeof cl !== 'number') continue;
        const st = toIstStamp(ts);
        if (st.hhmm < '09:15' || st.hhmm > '15:29') continue;
        if (!byDate[st.dateStr]) byDate[st.dateStr] = {};
        byDate[st.dateStr][st.hhmm] = [round2(o), round2(h), round2(l), round2(cl)];
      }
      return byDate;
    } catch {
      if (attempt < retries) {
        await new Promise((res) => setTimeout(res, 250 * (attempt + 1)));
        continue;
      }
      return {};
    }
  }
  return {};
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  try {
    const q = req.query ?? {};
    const rawDays = Array.isArray(q.days) ? q.days[0] : q.days;
    const rawBefore = Array.isArray(q.before) ? q.before[0] : q.before;
    const beforeDateStr =
      typeof rawBefore === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawBefore.trim())
        ? rawBefore.trim()
        : null;
    const numDays = Math.max(1, Math.min(260, Number(rawDays) || 50));

    const now = Date.now();
    const yearCutoffMs = now - 372 * 86_400_000;
    let windowEndMs = now;
    if (beforeDateStr) {
      const [by, bm, bd] = beforeDateStr.split('-').map(Number);
      // Anchor to end of the day immediately before beforeDateStr in IST
      const beforeStartUtcMs = Date.UTC(by, bm - 1, bd, 18, 30, 0) - 86_400_000;
      windowEndMs = Math.min(now, beforeStartUtcMs);
    }

    const ranges: Array<[number, number]> = [];
    if (numDays <= 10 && !beforeDateStr) {
      ranges.push([now - 18 * 86_400_000, now - 8 * 86_400_000]);
      ranges.push([now - 9 * 86_400_000, now]);
    } else {
      const spanDays = Math.ceil(numDays * 1.65) + 18;
      const windowStartMs = Math.max(yearCutoffMs, windowEndMs - spanDays * 86_400_000);
      for (let end = windowEndMs; end > windowStartMs; end -= 7 * 86_400_000) {
        ranges.push([Math.max(windowStartMs, end - 8 * 86_400_000), end]);
      }
    }

    const vixRange = numDays <= 10 && !beforeDateStr ? '1mo' : '1y';
    const [vixJson, yahooNiftyJson, chainJson] = await Promise.all([
      fetch(`https://query1.finance.yahoo.com/v8/finance/chart/%5EINDIAVIX?interval=1d&range=${vixRange}`, {
        headers: HEADERS,
        signal: AbortSignal.timeout(6500),
      })
        .then((r) => (r.ok ? (r.json() as Promise<YahooChartJson>) : null))
        .catch(() => null),
      !beforeDateStr
        ? fetch('https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=1m&range=8d', {
            headers: HEADERS,
            signal: AbortSignal.timeout(6500),
          })
            .then((r) => (r.ok ? (r.json() as Promise<YahooChartJson>) : null))
            .catch(() => null)
        : Promise.resolve(null),
      !beforeDateStr
        ? fetch('https://groww.in/v1/api/option_chain_service/v1/option_chain/nifty', {
            headers: HEADERS,
            signal: AbortSignal.timeout(4500),
          })
            .then((r) => (r.ok ? (r.json() as Promise<GrowwOptionChainJson>) : null))
            .catch(() => null)
        : Promise.resolve(null),
    ]);

    const growwResults: Array<GrowwChartJson | null> = [];
    const batchSize = 8;
    for (let i = 0; i < ranges.length; i += batchSize) {
      const batch = ranges.slice(i, i + batchSize);
      const resBatch = await Promise.all(
        batch.map(([s, e]) =>
          fetch(
            `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/NIFTY?endTimeInMillis=${e}&intervalInMinutes=1&startTimeInMillis=${s}`,
            { headers: HEADERS, signal: AbortSignal.timeout(7500) }
          )
            .then((r) => (r.ok ? (r.json() as Promise<GrowwChartJson>) : null))
            .catch(() => null)
        )
      );
      growwResults.push(...resBatch);
    }

    const vixByDate = new Map<string, number>();
    const vixRes = vixJson?.chart?.result?.[0];
    const vixTs = vixRes?.timestamp ?? [];
    const vixCloses = vixRes?.indicators?.quote?.[0]?.close ?? [];
    for (let i = 0; i < vixTs.length; i++) {
      const c = vixCloses[i];
      if (typeof c === 'number' && c > 0) {
        vixByDate.set(toIstStamp(vixTs[i]).dateStr, round2(c));
      }
    }

    const dayMap = new Map<string, { weekday: number; barMap: Map<string, IntradayBar> }>();

    const yRes = yahooNiftyJson?.chart?.result?.[0];
    const yTs = yRes?.timestamp ?? [];
    const yQuote = yRes?.indicators?.quote?.[0];
    const yOpens = yQuote?.open ?? [];
    const yHighs = yQuote?.high ?? [];
    const yLows = yQuote?.low ?? [];
    const yCloses = yQuote?.close ?? [];
    const yVols = yQuote?.volume ?? [];
    for (let i = 0; i < yTs.length; i++) {
      const o = yOpens[i];
      const h = yHighs[i];
      const l = yLows[i];
      const cl = yCloses[i];
      if (o == null || h == null || l == null || cl == null) continue;
      const st = toIstStamp(yTs[i]);
      if (st.weekday < 1 || st.weekday > 5) continue;
      if (st.hhmm < '09:15' || st.hhmm > '15:29') continue;
      let entry = dayMap.get(st.dateStr);
      if (!entry) {
        entry = { weekday: st.weekday, barMap: new Map() };
        dayMap.set(st.dateStr, entry);
      }
      entry.barMap.set(st.hhmm, {
        timeStr: st.hhmm,
        open: round2(o),
        high: round2(h),
        low: round2(l),
        close: round2(cl),
        volume: Math.max(1000, Math.round(yVols[i] ?? 120000)),
      });
    }

    for (const json of growwResults) {
      const candles = json?.candles;
      if (!candles || candles.length === 0) continue;
      for (const c of candles) {
        const [tsSec, o, h, l, cl, vol] = c;
        if (
          typeof tsSec !== 'number' ||
          typeof o !== 'number' ||
          typeof h !== 'number' ||
          typeof l !== 'number' ||
          typeof cl !== 'number'
        ) {
          continue;
        }
        const st = toIstStamp(tsSec);
        if (st.weekday < 1 || st.weekday > 5) continue;
        if (st.hhmm < '09:15' || st.hhmm > '15:29') continue;
        let entry = dayMap.get(st.dateStr);
        if (!entry) {
          entry = { weekday: st.weekday, barMap: new Map() };
          dayMap.set(st.dateStr, entry);
        }
        entry.barMap.set(st.hhmm, {
          timeStr: st.hhmm,
          open: round2(o),
          high: round2(h),
          low: round2(l),
          close: round2(cl),
          volume: typeof vol === 'number' && vol > 0 ? Math.round(vol) : 120000,
        });
      }
    }

    const sortedDates = Array.from(dayMap.keys()).sort();
    let lastKnownVix = 13.5;
    const parsedDays: Array<{
      dateStr: string;
      weekday: number;
      vix: number;
      bars: IntradayBar[];
    }> = [];

    for (const dateStr of sortedDates) {
      const entry = dayMap.get(dateStr)!;
      if (entry.barMap.size < 30) continue;
      if (vixByDate.has(dateStr)) {
        lastKnownVix = vixByDate.get(dateStr)!;
      }
      const bars = Array.from(entry.barMap.values()).sort((a, b) =>
        a.timeStr.localeCompare(b.timeStr)
      );
      parsedDays.push({
        dateStr,
        weekday: entry.weekday,
        vix: lastKnownVix,
        bars,
      });
    }

    if (parsedDays.length === 0) {
      throw new Error('Unable to load recent 1-minute Nifty 50 candles.');
    }

    // Extract active expiryPrefix & live forwardBasis from Groww option chain
    const newestSpot = parsedDays[parsedDays.length - 1]?.bars.slice(-1)[0]?.close ?? 0;
    let activePrefix: string | null = null;
    let forwardBasis = 0;
    const chainRows: Array<{ strike: number; ce: number; pe: number }> = [];
    for (const item of chainJson?.optionChain?.optionChains ?? []) {
      const k = Math.round(Number(item.strikePrice ?? 0) / 100);
      const ceSym = item.callOption?.growwContractId;
      const ce = Number(item.callOption?.ltp ?? 0);
      const pe = Number(item.putOption?.ltp ?? 0);
      if (!activePrefix && ceSym && k > 0 && ceSym.endsWith(`${k}CE`)) {
        activePrefix = ceSym.slice(0, -(String(k).length + 2));
      }
      if (k > 0 && ce > 0 && pe > 0) chainRows.push({ strike: k, ce, pe });
    }
    if (newestSpot > 0 && chainRows.length > 0) {
      const atm3 = [...chainRows].sort((a, b) => Math.abs(a.strike - newestSpot) - Math.abs(b.strike - newestSpot)).slice(0, 3);
      forwardBasis = round2(
        Math.max(-120, Math.min(250, atm3.reduce((acc, r) => acc + (r.strike + r.ce - r.pe - newestSpot), 0) / atm3.length))
      );
    }

    let endExclusive = parsedDays.length;
    if (beforeDateStr) {
      while (endExclusive > 0 && parsedDays[endExclusive - 1].dateStr >= beforeDateStr) {
        endExclusive -= 1;
      }
    }
    const startIdx = Math.max(0, endExclusive - numDays);
    const baseDays = [];
    for (let i = endExclusive - 1; i >= startIdx; i--) {
      const day = parsedDays[i];
      const prevDay = i > 0 ? parsedDays[i - 1] : null;
      const { expiryPrefix, expiryDateStr } = getTuesdayExpiryForDate(day.dateStr);
      const toTuple = (b: IntradayBar): RecentBarTuple => [b.timeStr, b.open, b.high, b.low, b.close, b.volume];
      baseDays.push({
        dateStr: day.dateStr,
        weekday: day.weekday,
        vix: day.vix,
        expiryPrefix,
        expiryDateStr,
        bars: day.bars.map(toTuple),
        warmupBars: prevDay ? prevDay.bars.slice(-35).map(toTuple) : [],
      });
    }

    const oldestReturned = baseDays.length > 0 ? baseDays[baseDays.length - 1].dateStr : null;
    const cutoffDateStr = toIstStamp(Math.floor(yearCutoffMs / 1000)).dateStr;
    const hasMore =
      startIdx > 0 || Boolean(oldestReturned && oldestReturned > cutoffDateStr && baseDays.length >= numDays);

    if (beforeDateStr) {
      const olderDays: RecentBacktestDay[] = baseDays.map((day) => ({
        ...day,
        forwardBasis: 0,
        optionPriceSource: 'ESTIMATED_BS',
        realOptionCandles: null,
        realOptionSelection: null,
      }));
      res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=7200');
      res.status(200).json({
        ok: true,
        days: olderDays,
        hasMore,
        nextBefore: oldestReturned,
      });
      return;
    }

    // Fetch real NSE F&O 1-minute option candles for active-expiry days in parallel
    const resolvedActivePrefix = activePrefix ?? baseDays[0]?.expiryPrefix ?? '';
    const candidateSyms = new Set<string>();
    const rbByDate = new Map<string, { time: string; spot: number }>();

    for (const day of baseDays) {
      const rb = day.bars.find((b) => b[0] >= '09:16' && b[4] < b[1]);
      if (rb) rbByDate.set(day.dateStr, { time: rb[0], spot: rb[4] });
      if (day.expiryPrefix !== resolvedActivePrefix || !rb) continue;
      const rem = remainingTradingDaysBetween(day.dateStr, day.expiryDateStr, rb[0]);
      for (const k of buildCandidates(rb[4], 'CE', rem, day.vix, forwardBasis)) candidateSyms.add(`${resolvedActivePrefix}${k}CE`);
      for (const k of buildCandidates(rb[4], 'PE', rem, day.vix, forwardBasis)) candidateSyms.add(`${resolvedActivePrefix}${k}PE`);
    }

    const symHist = new Map<string, Record<string, Record<string, RealOptionOhlcTuple>>>();
    if (candidateSyms.size > 0) {
      const fetched = await mapWithConcurrency(Array.from(candidateSyms), 6, async (sym) => ({
        sym,
        byDate: await fetchFnoHistory(sym, now, 1),
      }));
      for (const { sym, byDate } of fetched) {
        if (Object.keys(byDate).length > 0) symHist.set(sym, byDate);
      }
    }

    const pickReal = (
      daySeries: Map<string, Record<string, RealOptionOhlcTuple>>,
      prefix: string,
      side: 'CE' | 'PE',
      atTime: string
    ) => {
      const list: Array<{ symbol: string; strike: number; ltp: number }> = [];
      for (const [sym, map] of daySeries.entries()) {
        if (!sym.startsWith(prefix) || !sym.endsWith(side)) continue;
        const bar = map[atTime];
        if (!bar || !(bar[3] > 0)) continue;
        const strike = Number(sym.slice(prefix.length, -2));
        if (!Number.isFinite(strike) || strike <= 0) continue;
        list.push({ symbol: sym, strike, ltp: round2(bar[3]) });
      }
      if (!list.length) return null;
      const pref = list.filter((c) => c.ltp > 30 && c.ltp < 50).sort((a, b) => b.ltp - a.ltp);
      const below = list.filter((c) => c.ltp > 0 && c.ltp < 50).sort((a, b) => b.ltp - a.ltp);
      const chosen = pref.length ? pref[0] : below.length ? below[0] : [...list].sort((a, b) => a.ltp - b.ltp)[0];
      const byStrike = [...list].sort((a, b) => a.strike - b.strike);
      const cIdx = byStrike.findIndex((c) => c.symbol === chosen.symbol);
      const candidates: LockCandidateSnapshot[] = byStrike
        .slice(Math.max(0, cIdx - 1), Math.min(byStrike.length, cIdx + 2))
        .map((c) => ({ symbol: c.symbol, strike: c.strike, ltp: c.ltp, selected: c.symbol === chosen.symbol }));
      return { ...chosen, candidates };
    };

    const ensureBoundary = async (
      daySeries: Map<string, Record<string, RealOptionOhlcTuple>>,
      prefix: string,
      side: 'CE' | 'PE',
      dateStr: string,
      atTime: string
    ) => {
      for (let step = 0; step < 3; step++) {
        const picked = pickReal(daySeries, prefix, side, atTime);
        if (!picked) break;
        const towardHigher = side === 'CE' ? -50 : 50;
        const neighborStrike = picked.ltp < 50 ? picked.strike + towardHigher : picked.strike - towardHigher;
        const neighborSym = `${prefix}${neighborStrike}${side}`;
        if (daySeries.has(neighborSym)) break;
        const byDate = await fetchFnoHistory(neighborSym, now, 1);
        const map = byDate[dateStr];
        if (!map || !map[atTime]) break;
        daySeries.set(neighborSym, map);
      }
    };

    const days: RecentBacktestDay[] = [];
    for (const day of baseDays) {
      const rb = rbByDate.get(day.dateStr);
      if (day.expiryPrefix !== resolvedActivePrefix || !rb) {
        days.push({
          ...day,
          forwardBasis,
          optionPriceSource: 'ESTIMATED_BS',
          realOptionCandles: null,
          realOptionSelection: null,
        });
        continue;
      }
      const daySeries = new Map<string, Record<string, RealOptionOhlcTuple>>();
      for (const [sym, byDate] of symHist.entries()) {
        const m = byDate[day.dateStr];
        if (m && Object.keys(m).length > 0) daySeries.set(sym, m);
      }
      await Promise.all([
        ensureBoundary(daySeries, day.expiryPrefix, 'CE', day.dateStr, rb.time),
        ensureBoundary(daySeries, day.expiryPrefix, 'PE', day.dateStr, rb.time),
      ]);
      const bestCe = pickReal(daySeries, day.expiryPrefix, 'CE', rb.time);
      const bestPe = pickReal(daySeries, day.expiryPrefix, 'PE', rb.time);
      if (!bestCe || !bestPe) {
        days.push({
          ...day,
          forwardBasis,
          optionPriceSource: 'ESTIMATED_BS',
          realOptionCandles: null,
          realOptionSelection: null,
        });
        continue;
      }
      const allDayRealCandles: Record<string, Record<string, RealOptionOhlcTuple>> = {};
      for (const [sym, map] of daySeries.entries()) {
        allDayRealCandles[sym] = map;
      }
      days.push({
        ...day,
        forwardBasis,
        optionPriceSource: 'NSE_FNO_ACTUAL',
        realOptionCandles: allDayRealCandles,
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

    res.setHeader(
      'Cache-Control',
      numDays > 10 ? 's-maxage=300, stale-while-revalidate=600' : 's-maxage=60, stale-while-revalidate=180'
    );
    res.status(200).json({
      ok: true,
      days,
      hasMore,
      nextBefore: oldestReturned,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to fetch recent trading days',
    });
  }
}
