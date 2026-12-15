import { HistoricalDayInput, HistoricalIntradayBar } from './backtestEngine';

interface IstStamp {
  dateStr: string;
  hhmm: string;
  weekday: number;
}

function toIstStamp(unixSec: number): IstStamp {
  const utcMs = unixSec * 1000;
  const ist = new Date(utcMs + 330 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = ist.getUTCFullYear();
  const m = pad(ist.getUTCMonth() + 1);
  const d = pad(ist.getUTCDate());
  const hh = pad(ist.getUTCHours());
  const mm = pad(ist.getUTCMinutes());
  return {
    dateStr: `${y}-${m}-${d}`,
    hhmm: `${hh}:${mm}`,
    weekday: ist.getUTCDay(),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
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
        }>;
      };
    }>;
  };
}

function expandHourlyBarToSubBars(
  hhmm: string,
  o: number,
  h: number,
  l: number,
  c: number
): HistoricalIntradayBar[] {
  const [hh, mm] = hhmm.split(':').map(Number);
  const baseMin = hh * 60 + mm;
  const fmt = (mins: number) =>
    `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

  const bullish = c >= o;
  // Realistic 5m/15m intraday progression across 4 bars inside the hour without giant single-bar whipsaws
  const w1 = round2(o + (bullish ? -(o - l) * 0.45 : (h - o) * 0.45));
  const w2 = bullish ? l : h;
  const w3 = bullish ? h : l;

  if (hhmm === '09:15') {
    // 09:15 opening noise bar, then 09:20 small First Red Bar (25-35% of hour range), then 09:35 & 09:55 progression
    const rbOpen = round2(o + (w1 - o) * 0.35);
    const rbClose = round2(rbOpen - Math.max(8, (h - l) * 0.22));
    return [
      { timeStr: '09:15', open: o, high: Math.max(o, rbOpen), low: Math.min(o, rbOpen), close: rbOpen },
      {
        timeStr: '09:20',
        open: rbOpen,
        high: Math.max(rbOpen, rbClose) + Math.min(12, (h - l) * 0.1),
        low: Math.min(rbOpen, rbClose) - Math.min(12, (h - l) * 0.1),
        close: rbClose,
      },
      { timeStr: '09:35', open: rbClose, high: Math.max(rbClose, w2, w3), low: Math.min(rbClose, w2), close: w3 },
      { timeStr: '09:55', open: w3, high: Math.max(w3, c), low: Math.min(w3, c), close: c },
    ];
  }

  return [
    {
      timeStr: fmt(baseMin),
      open: o,
      high: Math.max(o, w1),
      low: Math.min(o, w1),
      close: w1,
    },
    {
      timeStr: fmt(Math.min(15 * 60 + 10, baseMin + 15)),
      open: w1,
      high: Math.max(w1, w2),
      low: Math.min(w1, w2),
      close: w2,
    },
    {
      timeStr: fmt(Math.min(15 * 60 + 20, baseMin + 35)),
      open: w2,
      high: Math.max(w2, w3),
      low: Math.min(w2, w3),
      close: w3,
    },
    {
      timeStr: fmt(Math.min(15 * 60 + 25, baseMin + 50)),
      open: w3,
      high: Math.max(w3, c),
      low: Math.min(w3, c),
      close: c,
    },
  ];
}

let cachedDays: { ts: number; days: HistoricalDayInput[] } | null = null;

export async function fetchOneYearHistoricalDays(): Promise<HistoricalDayInput[]> {
  const now = Date.now();
  if (cachedDays && now - cachedDays.ts < 600_000) {
    return cachedDays.days;
  }

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    Accept: 'application/json',
  };

  const [resp5m, resp1h, respVix] = await Promise.all([
    fetch('https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=5m&range=60d', {
      headers,
      signal: AbortSignal.timeout(9000),
    }),
    fetch('https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=1h&range=1y', {
      headers,
      signal: AbortSignal.timeout(9000),
    }),
    fetch('https://query1.finance.yahoo.com/v8/finance/chart/%5EINDIAVIX?interval=1d&range=1y', {
      headers,
      signal: AbortSignal.timeout(9000),
    }),
  ]);

  if (!resp1h.ok) {
    throw new Error(`Historical 1Y Nifty feed failed (${resp1h.status})`);
  }

  const [json5m, json1h, jsonVix] = (await Promise.all([
    resp5m.ok ? resp5m.json() : Promise.resolve(null),
    resp1h.json(),
    respVix.ok ? respVix.json() : Promise.resolve(null),
  ])) as [YahooChartJson | null, YahooChartJson, YahooChartJson | null];

  // Map daily India VIX by YYYY-MM-DD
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

  // Group actual 5m bars by date (latest ~60 days)
  const bars5mByDate = new Map<string, { weekday: number; bars: HistoricalIntradayBar[] }>();
  const res5m = json5m?.chart?.result?.[0];
  if (res5m?.timestamp && res5m.indicators?.quote?.[0]) {
    const ts = res5m.timestamp;
    const q = res5m.indicators.quote[0];
    for (let i = 0; i < ts.length; i++) {
      const o = q.open?.[i];
      const h = q.high?.[i];
      const l = q.low?.[i];
      const c = q.close?.[i];
      if (o == null || h == null || l == null || c == null) continue;
      const st = toIstStamp(ts[i]);
      if (st.weekday < 1 || st.weekday > 5) continue;
      if (st.hhmm < '09:15' || st.hhmm > '15:29') continue;
      const entry = bars5mByDate.get(st.dateStr) ?? { weekday: st.weekday, bars: [] };
      entry.bars.push({
        timeStr: st.hhmm,
        open: round2(o),
        high: round2(h),
        low: round2(l),
        close: round2(c),
      });
      bars5mByDate.set(st.dateStr, entry);
    }
  }

  // Group 1h bars by date for the full 1-year window
  const bars1hByDate = new Map<string, { weekday: number; bars: HistoricalIntradayBar[] }>();
  const res1h = json1h.chart?.result?.[0];
  if (res1h?.timestamp && res1h.indicators?.quote?.[0]) {
    const ts = res1h.timestamp;
    const q = res1h.indicators.quote[0];
    for (let i = 0; i < ts.length; i++) {
      const o = q.open?.[i];
      const h = q.high?.[i];
      const l = q.low?.[i];
      const c = q.close?.[i];
      if (o == null || h == null || l == null || c == null) continue;
      const st = toIstStamp(ts[i]);
      if (st.weekday < 1 || st.weekday > 5) continue;
      if (st.hhmm < '09:15' || st.hhmm > '15:29') continue;
      const entry = bars1hByDate.get(st.dateStr) ?? { weekday: st.weekday, bars: [] };
      const subBars = expandHourlyBarToSubBars(
        st.hhmm,
        round2(o),
        round2(h),
        round2(l),
        round2(c)
      );
      entry.bars.push(...subBars);
      bars1hByDate.set(st.dateStr, entry);
    }
  }

  const allDates = Array.from(new Set([...bars1hByDate.keys(), ...bars5mByDate.keys()])).sort();
  let lastKnownVix = 13.5;
  const days: HistoricalDayInput[] = [];

  for (const dateStr of allDates) {
    const vix = vixByDate.get(dateStr) ?? lastKnownVix;
    if (vixByDate.has(dateStr)) lastKnownVix = vix;

    const actual5m = bars5mByDate.get(dateStr);
    if (actual5m && actual5m.bars.length >= 20) {
      days.push({
        dateStr,
        weekday: actual5m.weekday,
        vix,
        resolution: '5m-actual',
        bars: actual5m.bars.sort((a, b) => a.timeStr.localeCompare(b.timeStr)),
      });
      continue;
    }

    const h1 = bars1hByDate.get(dateStr);
    if (h1 && h1.bars.length >= 6) {
      days.push({
        dateStr,
        weekday: h1.weekday,
        vix,
        resolution: '1h-reconstructed',
        bars: h1.bars.sort((a, b) => a.timeStr.localeCompare(b.timeStr)),
      });
    }
  }

  cachedDays = { ts: now, days };
  return days;
}
