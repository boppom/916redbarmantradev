type RecentBarTuple = [string, number, number, number, number, number];

interface RecentBacktestDay {
  dateStr: string;
  weekday: number;
  vix: number;
  expiryPrefix: string;
  expiryDateStr: string;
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

function round2(n: number): number {
  return Math.round(n * 100) / 100;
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

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  try {
    const q = req.query ?? {};
    const rawDays = Array.isArray(q.days) ? q.days[0] : q.days;
    const numDays = Math.max(1, Math.min(10, Number(rawDays) || 5));

    const now = Date.now();
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Accept: 'application/json',
    };

    const win1Start = now - 18 * 86_400_000;
    const win1End = now - 8 * 86_400_000;
    const win2Start = now - 9 * 86_400_000;
    const win2End = now;

    const [vixJson, yahooNiftyJson, g1, g2] = await Promise.all([
      fetch('https://query1.finance.yahoo.com/v8/finance/chart/%5EINDIAVIX?interval=1d&range=1mo', {
        headers,
        signal: AbortSignal.timeout(5500),
      })
        .then((r) => (r.ok ? (r.json() as Promise<YahooChartJson>) : null))
        .catch(() => null),
      fetch('https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=1m&range=8d', {
        headers,
        signal: AbortSignal.timeout(6500),
      })
        .then((r) => (r.ok ? (r.json() as Promise<YahooChartJson>) : null))
        .catch(() => null),
      fetch(
        `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/NIFTY?endTimeInMillis=${win1End}&intervalInMinutes=1&startTimeInMillis=${win1Start}`,
        { headers, signal: AbortSignal.timeout(6000) }
      )
        .then((r) => (r.ok ? (r.json() as Promise<GrowwChartJson>) : null))
        .catch(() => null),
      fetch(
        `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/NIFTY?endTimeInMillis=${win2End}&intervalInMinutes=1&startTimeInMillis=${win2Start}`,
        { headers, signal: AbortSignal.timeout(6000) }
      )
        .then((r) => (r.ok ? (r.json() as Promise<GrowwChartJson>) : null))
        .catch(() => null),
    ]);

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

    // Populate from Yahoo ^NSEI 1m (reliable across cloud/Vercel IPs) first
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

    // Overlay Groww CASH 1m candles where available (often fuller 375-bar history)
    for (const json of [g1, g2]) {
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
      throw new Error('Unable to load recent 5-day 1-minute Nifty 50 candles.');
    }

    const startIdx = Math.max(0, parsedDays.length - numDays);
    const days: RecentBacktestDay[] = [];
    for (let i = parsedDays.length - 1; i >= startIdx; i--) {
      const day = parsedDays[i];
      const prevDay = i > 0 ? parsedDays[i - 1] : null;
      const { expiryPrefix, expiryDateStr } = getTuesdayExpiryForDate(day.dateStr);
      const toTuple = (b: IntradayBar): RecentBarTuple => [
        b.timeStr,
        b.open,
        b.high,
        b.low,
        b.close,
        b.volume,
      ];
      days.push({
        dateStr: day.dateStr,
        weekday: day.weekday,
        vix: day.vix,
        expiryPrefix,
        expiryDateStr,
        bars: day.bars.map(toTuple),
        warmupBars: prevDay ? prevDay.bars.slice(-35).map(toTuple) : [],
      });
    }

    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=180');
    res.status(200).json({ ok: true, days });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to fetch last 5 trading days',
    });
  }
}
