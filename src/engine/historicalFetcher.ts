import { HistoricalDayInput, HistoricalIntradayBar } from './backtestEngine.js';

export interface OneYearHistoricalDatasets {
  days1m: HistoricalDayInput[];
  days5m: HistoricalDayInput[];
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

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

interface GrowwChartJson {
  candles?: Array<[number, number, number, number, number, number?]>;
}

interface YahooVixJson {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: { quote?: Array<{ close?: Array<number | null> }> };
    }>;
  };
}

async function fetchGrowwIntervalDays(
  intervalMinutes: 1 | 5,
  vixByDate: Map<string, number>
): Promise<HistoricalDayInput[]> {
  const now = Date.now();
  const yearMs = 365 * 86_400_000;
  const winDays = intervalMinutes === 1 ? 8 : 45;
  const stepDays = intervalMinutes === 1 ? 7 : 40;
  const batchSize = intervalMinutes === 1 ? 16 : 10;
  const minBarsForFullDay = intervalMinutes === 1 ? 120 : 20;

  const ranges: Array<[number, number]> = [];
  for (let end = now; end > now - yearMs; end -= stepDays * 86_400_000) {
    const start = Math.max(now - yearMs, end - winDays * 86_400_000);
    ranges.push([start, end]);
  }

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    Accept: 'application/json',
  };

  const dayMap = new Map<string, { weekday: number; barMap: Map<string, HistoricalIntradayBar> }>();

  for (let i = 0; i < ranges.length; i += batchSize) {
    const batch = ranges.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map(async ([startMs, endMs]) => {
        try {
          const url = `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/NIFTY?endTimeInMillis=${endMs}&intervalInMinutes=${intervalMinutes}&startTimeInMillis=${startMs}`;
          const resp = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
          if (!resp.ok) return null;
          return (await resp.json()) as GrowwChartJson;
        } catch {
          return null;
        }
      })
    );

    for (const json of results) {
      const candles = json?.candles;
      if (!candles || candles.length === 0) continue;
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
        });
      }
    }
  }

  const sortedDates = Array.from(dayMap.keys()).sort();
  let lastKnownVix = 13.5;
  const days: HistoricalDayInput[] = [];

  for (const dateStr of sortedDates) {
    const entry = dayMap.get(dateStr)!;
    if (entry.barMap.size < minBarsForFullDay) continue;

    if (vixByDate.has(dateStr)) {
      lastKnownVix = vixByDate.get(dateStr)!;
    }

    const bars = Array.from(entry.barMap.values()).sort((a, b) =>
      a.timeStr.localeCompare(b.timeStr)
    );

    days.push({
      dateStr,
      weekday: entry.weekday,
      vix: lastKnownVix,
      resolution: intervalMinutes === 1 ? '1m-actual' : '5m-actual',
      bars,
    });
  }

  return days;
}

let cachedDatasets: { ts: number; data: OneYearHistoricalDatasets } | null = null;

export async function fetchOneYearHistoricalDatasets(): Promise<OneYearHistoricalDatasets> {
  const now = Date.now();
  if (cachedDatasets && now - cachedDatasets.ts < 600_000) {
    return cachedDatasets.data;
  }

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    Accept: 'application/json',
  };

  // Fetch 1-year daily India VIX in parallel with full 1-year 1m & 5m Nifty candles
  const vixPromise = fetch(
    'https://query1.finance.yahoo.com/v8/finance/chart/%5EINDIAVIX?interval=1d&range=1y',
    { headers, signal: AbortSignal.timeout(8000) }
  )
    .then((r) => (r.ok ? (r.json() as Promise<YahooVixJson>) : null))
    .catch(() => null);

  const jsonVix = await vixPromise;
  const vixByDate = new Map<string, number>();
  const vixRes = jsonVix?.chart?.result?.[0];
  const vixTs = vixRes?.timestamp ?? [];
  const vixCloses = vixRes?.indicators?.quote?.[0]?.close ?? [];
  for (let i = 0; i < vixTs.length; i++) {
    const c = vixCloses[i];
    if (typeof c === 'number' && c > 0) {
      vixByDate.set(toIstStamp(vixTs[i]).dateStr, round2(c));
    }
  }

  const [days1m, days5m] = await Promise.all([
    fetchGrowwIntervalDays(1, vixByDate),
    fetchGrowwIntervalDays(5, vixByDate),
  ]);

  if (days1m.length === 0 && days5m.length === 0) {
    throw new Error('Unable to load 1-minute or 5-minute Nifty 50 history for the past 1 year.');
  }

  const data: OneYearHistoricalDatasets = { days1m, days5m };
  cachedDatasets = { ts: now, data };
  return data;
}

export async function fetchOneYearHistoricalDays(): Promise<HistoricalDayInput[]> {
  const { days5m } = await fetchOneYearHistoricalDatasets();
  return days5m;
}

export type RecentBarTuple = [string, number, number, number, number, number];

export interface RecentBacktestDay {
  dateStr: string;
  weekday: number;
  vix: number;
  expiryPrefix: string;
  expiryDateStr: string;
  bars: RecentBarTuple[];
  warmupBars: RecentBarTuple[];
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

let cachedRecent5d: { ts: number; data: RecentBacktestDay[] } | null = null;

export async function fetchRecentTradingDays1m(numDays: number = 5): Promise<RecentBacktestDay[]> {
  const now = Date.now();
  if (cachedRecent5d && now - cachedRecent5d.ts < 60_000 && cachedRecent5d.data.length >= numDays) {
    return cachedRecent5d.data.slice(0, numDays);
  }

  let days1mSource: HistoricalDayInput[] | null = null;
  if (cachedDatasets && now - cachedDatasets.ts < 600_000 && cachedDatasets.data.days1m.length >= numDays) {
    days1mSource = cachedDatasets.data.days1m;
  }

  if (!days1mSource) {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Accept: 'application/json',
    };

    const win1Start = now - 18 * 86_400_000;
    const win1End = now - 8 * 86_400_000;
    const win2Start = now - 9 * 86_400_000;
    const win2End = now;

    const [vixJson, g1, g2] = await Promise.all([
      fetch('https://query1.finance.yahoo.com/v8/finance/chart/%5EINDIAVIX?interval=1d&range=1mo', {
        headers,
        signal: AbortSignal.timeout(6000),
      })
        .then((r) => (r.ok ? (r.json() as Promise<YahooVixJson>) : null))
        .catch(() => null),
      fetch(
        `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/NIFTY?endTimeInMillis=${win1End}&intervalInMinutes=1&startTimeInMillis=${win1Start}`,
        { headers, signal: AbortSignal.timeout(7000) }
      )
        .then((r) => (r.ok ? (r.json() as Promise<GrowwChartJson>) : null))
        .catch(() => null),
      fetch(
        `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/NIFTY?endTimeInMillis=${win2End}&intervalInMinutes=1&startTimeInMillis=${win2Start}`,
        { headers, signal: AbortSignal.timeout(7000) }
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

    const dayMap = new Map<string, { weekday: number; barMap: Map<string, HistoricalIntradayBar> }>();
    for (const json of [g1, g2]) {
      const candles = json?.candles;
      if (!candles || candles.length === 0) continue;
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
        });
      }
    }

    const sortedDates = Array.from(dayMap.keys()).sort();
    let lastKnownVix = 13.5;
    const parsed: HistoricalDayInput[] = [];
    for (const dateStr of sortedDates) {
      const entry = dayMap.get(dateStr)!;
      if (entry.barMap.size < 30) continue;
      if (vixByDate.has(dateStr)) {
        lastKnownVix = vixByDate.get(dateStr)!;
      }
      const bars = Array.from(entry.barMap.values()).sort((a, b) =>
        a.timeStr.localeCompare(b.timeStr)
      );
      parsed.push({
        dateStr,
        weekday: entry.weekday,
        vix: lastKnownVix,
        resolution: '1m-actual',
        bars,
      });
    }
    days1mSource = parsed;
  }

  if (!days1mSource || days1mSource.length === 0) {
    throw new Error('Unable to load recent 5-day 1-minute Nifty 50 candles.');
  }

  const startIdx = Math.max(0, days1mSource.length - numDays);
  const recentDays: RecentBacktestDay[] = [];
  for (let i = days1mSource.length - 1; i >= startIdx; i--) {
    const day = days1mSource[i];
    const prevDay = i > 0 ? days1mSource[i - 1] : null;
    const { expiryPrefix, expiryDateStr } = getTuesdayExpiryForDate(day.dateStr);
    const toTuple = (b: HistoricalIntradayBar): RecentBarTuple => [
      b.timeStr,
      b.open,
      b.high,
      b.low,
      b.close,
      120000,
    ];
    recentDays.push({
      dateStr: day.dateStr,
      weekday: day.weekday,
      vix: day.vix,
      expiryPrefix,
      expiryDateStr,
      bars: day.bars.map(toTuple),
      warmupBars: prevDay ? prevDay.bars.slice(-35).map(toTuple) : [],
    });
  }

  cachedRecent5d = { ts: now, data: recentDays };
  return recentDays;
}
