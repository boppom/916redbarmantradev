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

interface VercelReq {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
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

function remainingTradingDays(dateStr: string, expiryDateStr: string, timeStr: string): number {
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
    const diff = Math.abs(approxBsPrice(fwd, k, side, remDays, ivPct) - 35);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestK = k;
    }
  }
  const out: number[] = [];
  for (let s = -4; s <= 4; s++) out.push(bestK + s * 50);
  return out;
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

async function fetchSymbolDay(
  sym: string,
  targetDate: string,
  retries: number = 1
): Promise<Record<string, RealOptionOhlcTuple>> {
  const now = Date.now();
  const start = now - 6 * 86_400_000;
  const url = `https://groww.in/v1/api/stocks_fo_data/v1/charting_service/delayed/chart/exchange/NSE/segment/FNO/${sym}?endTimeInMillis=${now}&intervalInMinutes=1&startTimeInMillis=${start}`;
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
      const j = (await r.json()) as { candles?: Array<[number, number, number, number, number, number?]> };
      const out: Record<string, RealOptionOhlcTuple> = {};
      for (const c of j.candles ?? []) {
        const [ts, o, h, l, cl] = c;
        if (typeof ts !== 'number' || typeof o !== 'number' || typeof h !== 'number' || typeof l !== 'number' || typeof cl !== 'number') continue;
        const iso = new Date((ts + 19800) * 1000).toISOString();
        if (iso.slice(0, 10) !== targetDate) continue;
        const hhmm = iso.slice(11, 16);
        if (hhmm < '09:15' || hhmm > '15:29') continue;
        out[hhmm] = [round2(o), round2(h), round2(l), round2(cl)];
      }
      return out;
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
    const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
    const dateStr = first(q.date) ?? '';
    const prefix = first(q.prefix) ?? '';
    const expiryDate = first(q.expiryDate) ?? dateStr;
    const spot = Number(first(q.spot)) || 0;
    const atTime = first(q.atTime) ?? '09:17';
    const iv = Number(first(q.iv)) || 13.5;
    const basis = Number(first(q.basis)) || 0;
    const extraRaw = first(q.symbols) ?? '';
    const extraSymbols = extraRaw.split(',').map((s) => s.trim()).filter(Boolean);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || (!prefix && extraSymbols.length === 0)) {
      res.status(400).json({ ok: false, error: 'Missing date and prefix/symbols' });
      return;
    }

    const symSet = new Set<string>(extraSymbols);
    if (prefix && spot > 0) {
      const rem = remainingTradingDays(dateStr, expiryDate, atTime);
      for (const k of buildCandidates(spot, 'CE', rem, iv, basis)) symSet.add(`${prefix}${k}CE`);
      for (const k of buildCandidates(spot, 'PE', rem, iv, basis)) symSet.add(`${prefix}${k}PE`);
    }

    const fetched = await mapWithConcurrency(Array.from(symSet), 6, async (sym) => ({
      sym,
      map: await fetchSymbolDay(sym, dateStr, 1),
    }));

    const daySeries = new Map<string, Record<string, RealOptionOhlcTuple>>();
    for (const { sym, map } of fetched) {
      if (Object.keys(map).length > 0) daySeries.set(sym, map);
    }

    const pick = (side: 'CE' | 'PE') => {
      if (!prefix) return null;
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
      const pref = list.filter((c) => c.ltp >= 15 && c.ltp < 40).sort((a, b) => b.ltp - a.ltp);
      const below = list.filter((c) => c.ltp > 0 && c.ltp < 40).sort((a, b) => b.ltp - a.ltp);
      const chosen = pref.length ? pref[0] : below.length ? below[0] : [...list].sort((a, b) => a.ltp - b.ltp)[0];
      const byStrike = [...list].sort((a, b) => a.strike - b.strike);
      const cIdx = byStrike.findIndex((c) => c.symbol === chosen.symbol);
      const candidates: LockCandidateSnapshot[] = byStrike
        .slice(Math.max(0, cIdx - 1), Math.min(byStrike.length, cIdx + 2))
        .map((c) => ({ symbol: c.symbol, strike: c.strike, ltp: c.ltp, selected: c.symbol === chosen.symbol }));
      return { ...chosen, candidates };
    };

    const ensureBoundary = async (side: 'CE' | 'PE') => {
      if (!prefix) return;
      for (let step = 0; step < 3; step++) {
        const picked = pick(side);
        if (!picked) break;
        const towardHigher = side === 'CE' ? -50 : 50;
        const neighborStrike = picked.ltp < 40 ? picked.strike + towardHigher : picked.strike - towardHigher;
        const neighborSym = `${prefix}${neighborStrike}${side}`;
        if (daySeries.has(neighborSym)) break;
        const map = await fetchSymbolDay(neighborSym, dateStr, 1);
        if (!map[atTime]) break;
        daySeries.set(neighborSym, map);
      }
    };

    await Promise.all([ensureBoundary('CE'), ensureBoundary('PE')]);

    const bestCe = pick('CE');
    const bestPe = pick('PE');
    const realOptionCandles: Record<string, Record<string, RealOptionOhlcTuple>> = {};
    if (bestCe && daySeries.has(bestCe.symbol)) realOptionCandles[bestCe.symbol] = daySeries.get(bestCe.symbol)!;
    if (bestPe && daySeries.has(bestPe.symbol)) realOptionCandles[bestPe.symbol] = daySeries.get(bestPe.symbol)!;
    for (const ex of extraSymbols) {
      if (daySeries.has(ex)) realOptionCandles[ex] = daySeries.get(ex)!;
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
            lockedAtTime: atTime,
            ceCandidates: bestCe.candidates,
            peCandidates: bestPe.candidates,
          }
        : null;

    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=30');
    res.status(200).json({ ok: true, dateStr, realOptionCandles, realOptionSelection });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to fetch real NSE F&O option candles',
    });
  }
}
