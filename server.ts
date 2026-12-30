import express from 'express';
import type { Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { runOneYearBacktest } from './src/engine/backtestEngine';
import {
  fetchOneYearHistoricalDays,
  fetchRecentTradingDaysPage,
} from './src/engine/historicalFetcher';
import {
  enrichRecentDaysWithRealFnoOptions,
  fetchRealOptionsForDayAndRedBar,
} from './src/engine/fnoOptionFetcher';
import {
  FYERS_SESSION_COOKIE,
  OAUTH_CALLBACK_PATH,
  OAUTH_NONCE_COOKIE,
  buildCookieOptions,
  buildFyersAuthorizeUrl,
  consumeOAuthState,
  createOAuthState,
  createSession,
  deleteSession,
  fyersFetch,
  getActiveAccessToken,
  getCachedOrderResult,
  getFyersClientId,
  getFyersSecretId,
  getValidatedProxyUrl,
  isAllowedRequestOrigin,
  isFyersConfigured,
  renderOAuthCallbackHtml,
  saveCachedOrderResult,
  sha256Hex,
} from './server/fyersOAuth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;

export type RawBarTuple = [string, number, number, number, number, number];

export interface LiveOptionRow {
  strike: number;
  ceSymbol: string;
  ceLtp: number;
  ceDelta: number;
  peSymbol: string;
  peLtp: number;
  peDelta: number;
}

export interface LiveNiftyPayload {
  ok: boolean;
  source: string;
  fetchedAtIst: string;
  todayDateIst: string;
  liveSpotPrice: number;
  forwardBasis?: number | null;
  indiaVix: number | null;
  impliedIvPct: number | null;
  optionChainSource: 'FYERS_LIVE' | 'NSE_LIVE' | 'ESTIMATED_BS';
  spotDataSource?: 'FYERS_LIVE' | 'YAHOO_FALLBACK';
  liveOptionChain: LiveOptionRow[] | null;
  nseExpiryPrefix?: string | null;
  nseExpiryDate?: string | null;
  nseLotSize?: number | null;
  fyersError?: string;
  quoteTimestampMs: number;
  quoteAgeSec: number;
  isStale: boolean;
  lastTickIst: string;
  lastClosedBarTime: string | null;
  warmupBars: RawBarTuple[];
  closedBars: RawBarTuple[];
  runningBar: {
    timeStr: string;
    open: number;
    high: number;
    low: number;
    close: number;
    tickTimeIst: string;
  } | null;
  error?: string;
}

interface IstParts {
  dateStr: string; // YYYY-MM-DD
  hhmm: string; // HH:MM
  hhmmss: string; // HH:MM:SS
  weekday: number; // 0=Sun..6=Sat
  minsOfDay: number;
}

function getIstParts(date: Date = new Date()): IstParts {
  const utcMs = date.getTime() + date.getTimezoneOffset() * 60_000;
  const ist = new Date(utcMs + 330 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = ist.getFullYear();
  const m = pad(ist.getMonth() + 1);
  const d = pad(ist.getDate());
  const hh = ist.getHours();
  const mm = ist.getMinutes();
  const ss = ist.getSeconds();
  return {
    dateStr: `${y}-${m}-${d}`,
    hhmm: `${pad(hh)}:${pad(mm)}`,
    hhmmss: `${pad(hh)}:${pad(mm)}:${pad(ss)}`,
    weekday: ist.getDay(),
    minsOfDay: hh * 60 + mm,
  };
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

function getRemainingTradingDaysServer(ist: IstParts, expiryDateStr?: string | null): number {
  const marketOpen = 9 * 60 + 15;
  const marketClose = 15 * 60 + 30;
  const sessionMins = marketClose - marketOpen;
  let calendarDays = (2 - ist.weekday + 7) % 7;
  if (calendarDays === 0 && ist.minsOfDay >= marketClose) {
    calendarDays = 7;
  }
  if (expiryDateStr && /^\d{4}-\d{2}-\d{2}$/.test(expiryDateStr)) {
    const [ty, tm, td] = ist.dateStr.split('-').map(Number);
    const [ey, em, ed] = expiryDateStr.split('-').map(Number);
    const diff = Math.round(
      (Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) / 86_400_000
    );
    if (diff >= 0 && diff <= 14) {
      calendarDays = diff;
    }
  }
  let remDays = 0;
  if (ist.weekday >= 1 && ist.weekday <= 5) {
    if (ist.minsOfDay <= marketOpen) {
      remDays += 1.0;
    } else if (ist.minsOfDay < marketClose) {
      remDays += (marketClose - ist.minsOfDay) / sessionMins;
    }
  }
  for (let offset = 1; offset <= calendarDays; offset++) {
    const wd = (ist.weekday + offset) % 7;
    if (wd >= 1 && wd <= 5) remDays += 1.0;
  }
  return Math.max(0.025, remDays);
}

function bsPriceDeltaServer(
  forwardPrice: number,
  strike: number,
  optType: 'CE' | 'PE',
  remDays: number,
  ivPct: number
): { price: number; delta: number } {
  const T = Math.max(0.025, remDays) / 252.0;
  const sqrtT = Math.sqrt(T);
  const sigma = Math.max(0.05, Math.min(0.8, ivPct / 100));
  const d1 = (Math.log(forwardPrice / strike) + 0.5 * sigma * sigma * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  if (optType === 'CE') {
    return {
      price: forwardPrice * normCdf(d1) - strike * normCdf(d2),
      delta: round2(normCdf(d1)),
    };
  }
  return {
    price: strike * normCdf(-d2) - forwardPrice * normCdf(-d1),
    delta: round2(normCdf(d1) - 1),
  };
}

function solveForwardBasis(
  rows: Array<{ strike: number; ceLtp: number; peLtp: number }>,
  spot: number
): number {
  if (!rows.length || spot <= 0) return 0;
  const valid = rows
    .filter((r) => r.ceLtp > 0 && r.peLtp > 0)
    .sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot))
    .slice(0, 3);
  if (!valid.length) return 0;
  const avgBasis =
    valid.reduce((acc, r) => acc + (r.strike + r.ceLtp - r.peLtp - spot), 0) / valid.length;
  return round2(Math.max(-120, Math.min(250, avgBasis)));
}

function solveAtmImpliedIv(
  rows: Array<{ strike: number; ceLtp: number; peLtp: number }>,
  spot: number,
  remDays: number,
  forwardBasis: number = 0
): number | null {
  if (!rows.length || spot <= 0) return null;
  const forward = spot + forwardBasis;
  const atmStrike = Math.round(forward / 50) * 50;
  const atmRow =
    rows.find((r) => r.strike === atmStrike) ??
    [...rows].sort((a, b) => Math.abs(a.strike - forward) - Math.abs(b.strike - forward))[0];
  if (!atmRow || atmRow.ceLtp <= 0 || atmRow.peLtp <= 0) return null;

  const targetStraddle = atmRow.ceLtp + atmRow.peLtp;
  let lo = 4;
  let hi = 70;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    const est =
      bsPriceDeltaServer(forward, atmRow.strike, 'CE', remDays, mid).price +
      bsPriceDeltaServer(forward, atmRow.strike, 'PE', remDays, mid).price;
    if (est < targetStraddle) lo = mid;
    else hi = mid;
  }
  return round2((lo + hi) / 2);
}

async function fetchYahooIndiaVix(): Promise<number | null> {
  try {
    const resp = await fetch(
      'https://query1.finance.yahoo.com/v8/finance/chart/%5EINDIAVIX?interval=5m&range=1d',
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      chart?: {
        result?: Array<{
          meta?: { regularMarketPrice?: number };
          indicators?: { quote?: Array<{ close?: Array<number | null> }> };
        }>;
      };
    };
    const res = json.chart?.result?.[0];
    const metaVix = res?.meta?.regularMarketPrice;
    if (typeof metaVix === 'number' && metaVix > 0) {
      return round2(metaVix);
    }
    const closes = res?.indicators?.quote?.[0]?.close ?? [];
    for (let i = closes.length - 1; i >= 0; i--) {
      const val = closes[i];
      if (typeof val === 'number' && val > 0) return round2(val);
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchFyersOptionChain(overrideToken?: string): Promise<{
  rows: LiveOptionRow[] | null;
  vix: number | null;
  spotPrice: number | null;
  error?: string;
}> {
  const clientId = getFyersClientId();
  const accessToken = overrideToken?.trim() || (process.env.FYERS_ACCESS_TOKEN?.trim() ?? '');
  if (
    !clientId ||
    !accessToken ||
    clientId.includes('PASTE_YOUR') ||
    accessToken.includes('PASTE_YOUR')
  ) {
    return { rows: null, vix: null, spotPrice: null };
  }

  try {
    const resp = await fyersFetch(
      'https://api-t1.fyers.in/data/options-chain-v3?symbol=NSE:NIFTY50-INDEX&strikecount=12',
      {
        headers: {
          Authorization: `${clientId}:${accessToken}`,
          Accept: 'application/json',
        },
        timeoutMs: 6000,
      }
    );
    const json = resp.json() as {
      s?: string;
      message?: string;
      data?: {
        indiavixData?: { ltp?: number };
        optionsChain?: Array<{
          symbol?: string;
          strike_price?: number;
          option_type?: string;
          ltp?: number;
          delta?: number;
          greeks?: { delta?: number };
        }>;
      };
    };

    if (!resp.ok || json.s !== 'ok' || !json.data?.optionsChain) {
      return {
        rows: null,
        vix: null,
        spotPrice: null,
        error: json.message || `Fyers optionchain HTTP ${resp.status}`,
      };
    }

    let spotPrice: number | null = null;
    const byStrike = new Map<number, Partial<LiveOptionRow>>();
    for (const item of json.data.optionsChain) {
      const optType = item.option_type;
      const strike = Number(item.strike_price);
      if (
        (item.symbol?.includes('NIFTY50-INDEX') || (!optType && strike <= 0)) &&
        typeof item.ltp === 'number' &&
        item.ltp > 0
      ) {
        spotPrice = round2(item.ltp);
        continue;
      }
      if ((optType !== 'CE' && optType !== 'PE') || !Number.isFinite(strike) || strike <= 0) {
        continue;
      }
      const cleanSymbol = (item.symbol ?? '').replace(/^NSE:/, '');
      const ltp = round2(Number(item.ltp ?? 0));
      const rawDelta = item.greeks?.delta ?? item.delta ?? 0;
      const delta = round2(Number(rawDelta));
      const existing = byStrike.get(strike) ?? { strike };

      if (optType === 'CE') {
        existing.ceSymbol = cleanSymbol;
        existing.ceLtp = ltp;
        existing.ceDelta = delta;
      } else {
        existing.peSymbol = cleanSymbol;
        existing.peLtp = ltp;
        existing.peDelta = delta;
      }
      byStrike.set(strike, existing);
    }

    const rows: LiveOptionRow[] = Array.from(byStrike.values())
      .filter(
        (r): r is LiveOptionRow =>
          Boolean(r.strike && r.ceSymbol && r.peSymbol && r.ceLtp !== undefined && r.peLtp !== undefined)
      )
      .sort((a, b) => a.strike - b.strike);

    const fyersVix =
      typeof json.data.indiavixData?.ltp === 'number' && json.data.indiavixData.ltp > 0
        ? round2(json.data.indiavixData.ltp)
        : null;

    return { rows: rows.length > 0 ? rows : null, vix: fyersVix, spotPrice };
  } catch (err) {
    return {
      rows: null,
      vix: null,
      spotPrice: null,
      error: err instanceof Error ? err.message : 'Fyers option chain error',
    };
  }
}

async function fetchFyersIntradayBars(
  accessToken: string,
  nowIst: IstParts,
  isIntradayLive: boolean
): Promise<{
  warmupBars: RawBarTuple[];
  closedBars: RawBarTuple[];
  runningBar: LiveNiftyPayload['runningBar'];
  latestEpochMs: number | null;
} | null> {
  const clientId = getFyersClientId();
  if (!clientId || !accessToken) return null;
  try {
    const fromDate = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);
    const toDate = nowIst.dateStr;
    const url = `https://api-t1.fyers.in/data/history?symbol=NSE:NIFTY50-INDEX&resolution=1&date_format=1&range_from=${fromDate}&range_to=${toDate}&cont_flag=1`;
    const resp = await fyersFetch(url, {
      headers: {
        Authorization: `${clientId}:${accessToken}`,
        Accept: 'application/json',
      },
      timeoutMs: 6000,
    });
    if (!resp.ok) return null;
    const json = resp.json() as {
      s?: string;
      candles?: Array<[number, number, number, number, number, number]>;
    };
    if (json.s !== 'ok' || !Array.isArray(json.candles) || json.candles.length === 0) {
      return null;
    }

    const prevBars: RawBarTuple[] = [];
    const todayClosedMap = new Map<string, RawBarTuple>();
    let runningBar: LiveNiftyPayload['runningBar'] = null;
    let latestEpochMs: number | null = null;

    for (const c of json.candles) {
      const [tsSec, o, h, l, cl, vol] = c;
      if (!Number.isFinite(tsSec) || !Number.isFinite(cl) || cl <= 0) continue;
      const ms = tsSec * 1000;
      if (latestEpochMs === null || ms > latestEpochMs) latestEpochMs = ms;
      const barIst = getIstParts(new Date(ms));
      const tuple: RawBarTuple = [
        barIst.hhmm,
        round2(o),
        round2(h),
        round2(l),
        round2(cl),
        Math.round(vol ?? 0),
      ];
      if (barIst.dateStr < nowIst.dateStr) {
        if (barIst.hhmm >= '09:15' && barIst.hhmm <= '15:29') {
          prevBars.push(tuple);
        }
      } else if (barIst.dateStr === nowIst.dateStr) {
        if (barIst.hhmm < '09:15' || barIst.hhmm > '15:29') continue;
        if (isIntradayLive && barIst.hhmm >= nowIst.hhmm) {
          runningBar = {
            timeStr: barIst.hhmm,
            open: tuple[1],
            high: tuple[2],
            low: tuple[3],
            close: tuple[4],
            tickTimeIst: nowIst.hhmmss,
          };
        } else {
          todayClosedMap.set(barIst.hhmm, tuple);
        }
      }
    }

    const closedBars = Array.from(todayClosedMap.values()).sort((a, b) =>
      a[0].localeCompare(b[0])
    );
    return {
      warmupBars: prevBars.slice(-35),
      closedBars,
      runningBar,
      latestEpochMs,
    };
  } catch {
    return null;
  }
}

async function fetchPublicNseOptionChain(): Promise<{
  rows: Array<{
    strike: number;
    ceSymbol: string;
    ceLtp: number;
    peSymbol: string;
    peLtp: number;
  }>;
  expiryPrefix: string | null;
  expiryDate: string | null;
  lotSize: number | null;
} | null> {
  try {
    const resp = await fetch(
      'https://groww.in/v1/api/option_chain_service/v1/option_chain/nifty',
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      optionChain?: {
        expiryDetailsDto?: { currentExpiry?: string; expiryLotSize?: number };
        optionChains?: Array<{
          strikePrice?: number;
          callOption?: { growwContractId?: string; ltp?: number; marketLot?: number };
          putOption?: { growwContractId?: string; ltp?: number; marketLot?: number };
        }>;
      };
    };

    const list = json.optionChain?.optionChains ?? [];
    const parsed: Array<{
      strike: number;
      ceSymbol: string;
      ceLtp: number;
      peSymbol: string;
      peLtp: number;
    }> = [];
    let detectedPrefix: string | null = null;
    let detectedLotSize: number | null = json.optionChain?.expiryDetailsDto?.expiryLotSize ?? null;
    const detectedExpiryDate: string | null = json.optionChain?.expiryDetailsDto?.currentExpiry ?? null;

    for (const item of list) {
      const strike = Math.round(Number(item.strikePrice ?? 0) / 100);
      const ce = item.callOption;
      const pe = item.putOption;
      if (
        !strike ||
        !ce?.growwContractId ||
        !pe?.growwContractId ||
        typeof ce.ltp !== 'number' ||
        typeof pe.ltp !== 'number'
      ) {
        continue;
      }
      if (!detectedPrefix && ce.growwContractId.endsWith(`${strike}CE`)) {
        detectedPrefix = ce.growwContractId.slice(0, -(String(strike).length + 2));
      }
      if (!detectedLotSize && typeof ce.marketLot === 'number' && ce.marketLot > 0) {
        detectedLotSize = ce.marketLot;
      }
      parsed.push({
        strike,
        ceSymbol: ce.growwContractId,
        ceLtp: round2(ce.ltp),
        peSymbol: pe.growwContractId,
        peLtp: round2(pe.ltp),
      });
    }

    return parsed.length > 0
      ? {
          rows: parsed.sort((a, b) => a.strike - b.strike),
          expiryPrefix: detectedPrefix,
          expiryDate: detectedExpiryDate,
          lotSize: detectedLotSize,
        }
      : null;
  } catch {
    return null;
  }
}

let cachedPayload: { ts: number; data: LiveNiftyPayload } | null = null;

async function fetchYahooLiveNifty(sessionFyersToken?: string): Promise<LiveNiftyPayload> {
  const nowMs = Date.now();
  // Only share the global cache for unauthenticated public polls; never share user-session Fyers data
  if (!sessionFyersToken && cachedPayload && nowMs - cachedPayload.ts < 4000) {
    const cachedAgeSec = Math.max(0, Math.round((nowMs - cachedPayload.data.quoteTimestampMs) / 1000));
    return {
      ...cachedPayload.data,
      quoteAgeSec: cachedAgeSec,
    };
  }

  const nowIst = getIstParts(new Date(nowMs));
  const isIntradayLive =
    nowIst.weekday >= 1 &&
    nowIst.weekday <= 5 &&
    nowIst.hhmm >= '09:15' &&
    nowIst.hhmm <= '15:30';

  // If authenticated with Fyers session token, prioritize Fyers live spot + candles + option chain
  if (sessionFyersToken) {
    const [fyersChain, fyersHistory, publicChain] = await Promise.all([
      fetchFyersOptionChain(sessionFyersToken),
      fetchFyersIntradayBars(sessionFyersToken, nowIst, isIntradayLive),
      fetchPublicNseOptionChain(),
    ]);
    if (fyersChain.rows && fyersChain.rows.length > 0 && fyersHistory) {
      const liveSpotPrice = round2(
        fyersChain.spotPrice ??
          fyersHistory.runningBar?.close ??
          (fyersHistory.closedBars.length > 0
            ? fyersHistory.closedBars[fyersHistory.closedBars.length - 1][4]
            : 25900)
      );
      const remDays = getRemainingTradingDaysServer(nowIst, publicChain?.expiryDate);
      const forwardBasis = solveForwardBasis(fyersChain.rows, liveSpotPrice);
      const impliedIvPct = solveAtmImpliedIv(fyersChain.rows, liveSpotPrice, remDays, forwardBasis);
      // Fresh Fyers live quote timestamp (use nowMs because Fyers v3 option chain returns real-time LTP)
      const quoteTimestampMs = nowMs;
      const quoteAgeSec = 0;
      return {
        ok: true,
        source: 'Fyers Live Spot + Option Chain v3',
        fetchedAtIst: nowIst.hhmmss,
        todayDateIst: nowIst.dateStr,
        liveSpotPrice,
        forwardBasis,
        indiaVix: fyersChain.vix,
        impliedIvPct,
        optionChainSource: 'FYERS_LIVE',
        spotDataSource: 'FYERS_LIVE',
        liveOptionChain: fyersChain.rows,
        nseExpiryPrefix: publicChain?.expiryPrefix ?? null,
        nseExpiryDate: publicChain?.expiryDate ?? null,
        nseLotSize: publicChain?.lotSize ?? null,
        quoteTimestampMs,
        quoteAgeSec,
        isStale: false,
        lastTickIst: nowIst.hhmmss,
        lastClosedBarTime:
          fyersHistory.closedBars.length > 0
            ? fyersHistory.closedBars[fyersHistory.closedBars.length - 1][0]
            : null,
        warmupBars: fyersHistory.warmupBars,
        closedBars: fyersHistory.closedBars,
        runningBar: fyersHistory.runningBar,
      };
    }
  }

  const url = 'https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=1m&range=5d';
  const [resp, yahooVix, fyersChain, publicChain] = await Promise.all([
    fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    }),
    fetchYahooIndiaVix(),
    fetchFyersOptionChain(sessionFyersToken),
    fetchPublicNseOptionChain(),
  ]);

  if (!resp.ok) {
    throw new Error(`Market feed returned HTTP ${resp.status}`);
  }

  const json = (await resp.json()) as {
    chart?: {
      result?: Array<{
        meta?: { regularMarketPrice?: number; regularMarketTime?: number };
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
  };

  const result = json.chart?.result?.[0];
  if (!result || !result.timestamp || !result.indicators?.quote?.[0]) {
    throw new Error('Market feed returned empty chart series');
  }

  const timestamps = result.timestamp;
  const quote = result.indicators.quote[0];
  const opens = quote.open ?? [];
  const highs = quote.high ?? [];
  const lows = quote.low ?? [];
  const closes = quote.close ?? [];
  const vols = quote.volume ?? [];

  const prevBars: RawBarTuple[] = [];
  const todayClosedMap = new Map<string, RawBarTuple>();
  let runningBar: LiveNiftyPayload['runningBar'] = null;

  for (let i = 0; i < timestamps.length; i++) {
    const o = opens[i];
    const h = highs[i];
    const l = lows[i];
    const c = closes[i];
    const v = vols[i] ?? 100000;
    if (o == null || h == null || l == null || c == null) continue;

    const barDate = new Date(timestamps[i] * 1000);
    const barIst = getIstParts(barDate);
    const tuple: RawBarTuple = [
      barIst.hhmm,
      round2(o),
      round2(h),
      round2(l),
      round2(c),
      Math.max(1000, Math.round(v)),
    ];

    if (barIst.dateStr < nowIst.dateStr) {
      prevBars.push(tuple);
    } else if (barIst.dateStr === nowIst.dateStr) {
      if (barIst.hhmm < '09:15' || barIst.hhmm > '15:29') continue;

      const isCurrentFormingMinute =
        isIntradayLive && (barIst.hhmm >= nowIst.hhmm || !barIst.hhmmss.endsWith(':00'));

      if (isCurrentFormingMinute) {
        runningBar = {
          timeStr: barIst.hhmm,
          open: tuple[1],
          high: tuple[2],
          low: tuple[3],
          close: tuple[4],
          tickTimeIst: barIst.hhmmss,
        };
      } else {
        todayClosedMap.set(barIst.hhmm, tuple);
      }
    }
  }

  const closedBars = Array.from(todayClosedMap.values()).sort((a, b) =>
    a[0].localeCompare(b[0])
  );
  const warmupBars = prevBars.slice(-35);

  const metaPrice = result.meta?.regularMarketPrice;
  const metaTimeIst = result.meta?.regularMarketTime
    ? getIstParts(new Date(result.meta.regularMarketTime * 1000)).hhmmss
    : nowIst.hhmmss;

  const fallbackSpot =
    runningBar?.close ??
    (closedBars.length > 0 ? closedBars[closedBars.length - 1][4] : undefined) ??
    (warmupBars.length > 0 ? warmupBars[warmupBars.length - 1][4] : 25900);

  const liveSpotPrice = round2(typeof metaPrice === 'number' ? metaPrice : fallbackSpot);
  const remDays = getRemainingTradingDaysServer(nowIst, publicChain?.expiryDate);

  let optionChainSource: 'FYERS_LIVE' | 'NSE_LIVE' | 'ESTIMATED_BS' = 'ESTIMATED_BS';
  let liveOptionChain: LiveOptionRow[] | null = null;
  let impliedIvPct: number | null = null;
  let forwardBasis: number | null = null;

  if (fyersChain.rows && fyersChain.rows.length > 0) {
    optionChainSource = 'FYERS_LIVE';
    liveOptionChain = fyersChain.rows;
    forwardBasis = solveForwardBasis(fyersChain.rows, liveSpotPrice);
    impliedIvPct = solveAtmImpliedIv(fyersChain.rows, liveSpotPrice, remDays, forwardBasis);
  } else if (publicChain && publicChain.rows.length > 0) {
    optionChainSource = 'NSE_LIVE';
    const atm = Math.round(liveSpotPrice / 50) * 50;
    const nearby = publicChain.rows.filter((r) => r.strike >= atm - 900 && r.strike <= atm + 900);
    const slice = nearby.length > 0 ? nearby : publicChain.rows.slice(0, 37);
    forwardBasis = solveForwardBasis(slice, liveSpotPrice);
    const forward = liveSpotPrice + forwardBasis;
    impliedIvPct = solveAtmImpliedIv(slice, liveSpotPrice, remDays, forwardBasis);
    const deltaIv = impliedIvPct ?? fyersChain.vix ?? yahooVix ?? 12.0;
    liveOptionChain = slice.map((r) => ({
      strike: r.strike,
      ceSymbol: r.ceSymbol,
      ceLtp: r.ceLtp,
      ceDelta: bsPriceDeltaServer(forward, r.strike, 'CE', remDays, deltaIv).delta,
      peSymbol: r.peSymbol,
      peLtp: r.peLtp,
      peDelta: bsPriceDeltaServer(forward, r.strike, 'PE', remDays, deltaIv).delta,
    }));
  }

  const quoteTimestampMs = result.meta?.regularMarketTime
    ? result.meta.regularMarketTime * 1000
    : nowMs;
  const quoteAgeSec = Math.max(0, Math.round((nowMs - quoteTimestampMs) / 1000));
  const isStale = isIntradayLive && quoteAgeSec > 45;

  const payload: LiveNiftyPayload = {
    ok: true,
    source:
      optionChainSource === 'FYERS_LIVE'
        ? 'NSE Nifty 50 Live + Fyers Option Chain v3'
        : optionChainSource === 'NSE_LIVE'
        ? 'NSE Nifty 50 Live + Real-Time NSE Option Chain'
        : 'NSE Nifty 50 Live (^NSEI 1-Min)',
    fetchedAtIst: nowIst.hhmmss,
    todayDateIst: nowIst.dateStr,
    liveSpotPrice:
      optionChainSource === 'FYERS_LIVE' && fyersChain.spotPrice
        ? fyersChain.spotPrice
        : liveSpotPrice,
    forwardBasis,
    indiaVix: fyersChain.vix ?? yahooVix,
    impliedIvPct,
    optionChainSource,
    spotDataSource:
      optionChainSource === 'FYERS_LIVE' && fyersChain.spotPrice ? 'FYERS_LIVE' : 'YAHOO_FALLBACK',
    liveOptionChain,
    nseExpiryPrefix: publicChain?.expiryPrefix ?? null,
    nseExpiryDate: publicChain?.expiryDate ?? null,
    nseLotSize: publicChain?.lotSize ?? null,
    ...(fyersChain.error ? { fyersError: fyersChain.error } : {}),
    quoteTimestampMs,
    quoteAgeSec,
    isStale,
    lastTickIst: metaTimeIst,
    lastClosedBarTime: closedBars.length > 0 ? closedBars[closedBars.length - 1][0] : null,
    warmupBars,
    closedBars,
    runningBar,
  };

  if (!sessionFyersToken && !isStale) {
    cachedPayload = { ts: nowMs, data: payload };
  }
  return payload;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timeIst: getIstParts().hhmmss });
  });

  // --- Fyers API v3 OAuth 2.0 & Terminal Order Execution Routes ---
  app.get('/api/fyers/status', (req: Request, res: Response) => {
    const sessionId =
      typeof req.cookies?.[FYERS_SESSION_COOKIE] === 'string'
        ? req.cookies[FYERS_SESSION_COOKIE]
        : undefined;
    const active = getActiveAccessToken(sessionId);
    res.json({
      ok: true,
      connected: Boolean(active),
      configured: isFyersConfigured(),
      staticIpProxyConfigured: Boolean(getValidatedProxyUrl()),
      tokenSource: active?.source ?? null,
      profile: active?.profile ?? null,
    });
  });

  app.get('/api/fyers/auth/url', (_req: Request, res: Response) => {
    if (!isFyersConfigured()) {
      res.status(400).json({
        ok: false,
        error:
          'Fyers credentials are not configured yet. Add FYERS_CLIENT_ID and FYERS_SECRET_ID in Settings > Secrets.',
      });
      return;
    }
    const { state, nonce } = createOAuthState();
    res.cookie(OAUTH_NONCE_COOKIE, nonce, buildCookieOptions(OAUTH_CALLBACK_PATH, 10 * 60 * 1000));
    res.json({
      ok: true,
      url: buildFyersAuthorizeUrl(state),
    });
  });

  app.get([OAUTH_CALLBACK_PATH, `${OAUTH_CALLBACK_PATH}/`], async (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.clearCookie(OAUTH_NONCE_COOKIE, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: OAUTH_CALLBACK_PATH,
    });

    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    const nonce =
      typeof req.cookies?.[OAUTH_NONCE_COOKIE] === 'string'
        ? req.cookies[OAUTH_NONCE_COOKIE]
        : '';

    if (!consumeOAuthState(state, nonce)) {
      res.status(400).send(
        renderOAuthCallbackHtml({
          type: 'OAUTH_AUTH_ERROR',
          error: 'Invalid or expired login request. Please click Connect Fyers again.',
        })
      );
      return;
    }

    const fyersStatusParam = typeof req.query.s === 'string' ? req.query.s.trim().toLowerCase() : '';
    // Fyers API v3 sends auth_code=... along with code=200
    const authCode =
      typeof req.query.auth_code === 'string' && req.query.auth_code.trim()
        ? req.query.auth_code.trim()
        : typeof req.query.code === 'string' && req.query.code.trim() !== '200'
        ? req.query.code.trim()
        : '';

    if (fyersStatusParam === 'error' || !authCode) {
      res.status(400).send(
        renderOAuthCallbackHtml({
          type: 'OAUTH_AUTH_ERROR',
          error: 'Fyers authorization was cancelled or did not return an auth code.',
        })
      );
      return;
    }

    const clientId = getFyersClientId();
    const secretId = getFyersSecretId();
    if (!clientId || !secretId) {
      res.status(400).send(
        renderOAuthCallbackHtml({
          type: 'OAUTH_AUTH_ERROR',
          error: 'Server Fyers credentials are missing.',
        })
      );
      return;
    }

    try {
      const appIdHash = sha256Hex(`${clientId}:${secretId}`);
      const tokenResp = await fyersFetch('https://api-t1.fyers.in/api/v3/validate-authcode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          appIdHash,
          code: authCode,
        }),
      });
      const tokenJson = tokenResp.json() as {
        s?: string;
        access_token?: string;
        message?: string;
      };

      if (!tokenResp.ok || tokenJson.s !== 'ok' || !tokenJson.access_token) {
        res.status(400).send(
          renderOAuthCallbackHtml({
            type: 'OAUTH_AUTH_ERROR',
            error: tokenJson.message || 'Could not validate Fyers authorization code.',
          })
        );
        return;
      }

      const accessToken = tokenJson.access_token;
      let profile = { fyId: 'FYERS', name: 'Fyers User' } as {
        fyId: string;
        name: string;
        emailMasked?: string;
      };

      try {
        const profileResp = await fyersFetch('https://api-t1.fyers.in/api/v3/profile', {
          headers: {
            Authorization: `${clientId}:${accessToken}`,
            Accept: 'application/json',
          },
          timeoutMs: 8000,
        });
        if (profileResp.ok) {
          const profileJson = profileResp.json() as {
            s?: string;
            data?: { fy_id?: string; name?: string; email_id?: string };
          };
          if (profileJson.s === 'ok' && profileJson.data) {
            const rawEmail = profileJson.data.email_id ?? '';
            const maskedEmail = rawEmail.includes('@')
              ? `${rawEmail.slice(0, 2)}***@${rawEmail.split('@')[1]}`
              : undefined;
            profile = {
              fyId: profileJson.data.fy_id || 'FYERS',
              name: profileJson.data.name || profileJson.data.fy_id || 'Fyers User',
              emailMasked: maskedEmail,
            };
          }
        }
      } catch {
        // Profile fetch is non-fatal after successful token exchange
      }

      const sessionId = createSession(accessToken, profile);
      res.cookie(FYERS_SESSION_COOKIE, sessionId, buildCookieOptions('/', 12 * 60 * 60 * 1000));
      res.status(200).send(renderOAuthCallbackHtml({ type: 'OAUTH_AUTH_SUCCESS' }));
    } catch {
      res.status(500).send(
        renderOAuthCallbackHtml({
          type: 'OAUTH_AUTH_ERROR',
          error: 'Failed to communicate with Fyers authentication service.',
        })
      );
    }
  });

  app.post('/api/fyers/logout', (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.get('origin'))) {
      res.status(403).json({ ok: false, error: 'Forbidden origin' });
      return;
    }
    const sessionId =
      typeof req.cookies?.[FYERS_SESSION_COOKIE] === 'string'
        ? req.cookies[FYERS_SESSION_COOKIE]
        : undefined;
    deleteSession(sessionId);
    res.clearCookie(FYERS_SESSION_COOKIE, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    });
    res.json({ ok: true });
  });

  app.get('/api/fyers/orders', async (req: Request, res: Response) => {
    const sessionId =
      typeof req.cookies?.[FYERS_SESSION_COOKIE] === 'string'
        ? req.cookies[FYERS_SESSION_COOKIE]
        : undefined;
    const active = getActiveAccessToken(sessionId);
    const clientId = getFyersClientId();
    if (!active || !clientId) {
      res.status(401).json({ ok: false, error: 'Not authenticated with Fyers.' });
      return;
    }
    try {
      const resp = await fyersFetch('https://api-t1.fyers.in/api/v3/orders', {
        headers: {
          Authorization: `${clientId}:${active.token}`,
          Accept: 'application/json',
        },
        timeoutMs: 10_000,
      });
      const json = resp.json() as {
        s?: string;
        message?: string;
        orderBook?: Array<{
          id?: string;
          symbol?: string;
          side?: number;
          qty?: number;
          status?: number;
          tradedPrice?: number;
          limitPrice?: number;
          orderDateTime?: string;
          message?: string;
        }>;
      };
      if (!resp.ok || json.s !== 'ok') {
        res.status(resp.status === 401 ? 401 : 400).json({
          ok: false,
          error: json.message || 'Unable to fetch Fyers orders.',
        });
        return;
      }
      res.json({ ok: true, orders: Array.isArray(json.orderBook) ? json.orderBook : [] });
    } catch {
      res.status(500).json({ ok: false, error: 'Failed to reach Fyers orders API.' });
    }
  });

  app.post('/api/fyers/order', async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.get('origin'))) {
      res.status(403).json({ ok: false, error: 'Forbidden origin' });
      return;
    }
    const sessionId =
      typeof req.cookies?.[FYERS_SESSION_COOKIE] === 'string'
        ? req.cookies[FYERS_SESSION_COOKIE]
        : undefined;
    const active = getActiveAccessToken(sessionId);
    const clientId = getFyersClientId();
    if (!active || !clientId) {
      res.status(401).json({ ok: false, error: 'Fyers is not connected.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawSymbol = typeof body.symbol === 'string' ? body.symbol.trim().toUpperCase() : '';
    const symbol = rawSymbol.startsWith('NSE:') ? rawSymbol : `NSE:${rawSymbol}`;
    const side = body.side === 1 || body.side === -1 ? body.side : 0;
    const qty = typeof body.qty === 'number' && Number.isInteger(body.qty) ? body.qty : 0;
    const productType = body.productType === 'MARGIN' ? 'MARGIN' : 'INTRADAY';
    const orderType = body.orderType === 1 ? 1 : 2;
    const limitPrice =
      typeof body.limitPrice === 'number' && Number.isFinite(body.limitPrice)
        ? Math.round(body.limitPrice * 100) / 100
        : 0;
    const clientOrderKey =
      typeof body.clientOrderKey === 'string' ? body.clientOrderKey.trim() : '';

    if (!/^NSE:NIFTY[A-Z0-9]{5,24}(CE|PE)$/.test(symbol)) {
      res.status(400).json({ ok: false, error: 'Invalid Nifty option contract symbol.' });
      return;
    }
    if (side !== 1 && side !== -1) {
      res.status(400).json({ ok: false, error: 'Order side must be 1 (BUY) or -1 (SELL).' });
      return;
    }
    if (qty < 1 || qty > 10000) {
      res.status(400).json({ ok: false, error: 'Order quantity must be an integer between 1 and 10000.' });
      return;
    }
    if (orderType === 1 && limitPrice <= 0) {
      res.status(400).json({ ok: false, error: 'Limit orders require a positive limitPrice.' });
      return;
    }
    if (!clientOrderKey || clientOrderKey.length > 180 || !/^[A-Za-z0-9:._-]+$/.test(clientOrderKey)) {
      res.status(400).json({ ok: false, error: 'Missing or invalid clientOrderKey.' });
      return;
    }

    const cached = getCachedOrderResult(clientOrderKey);
    if (cached) {
      res.status(cached.status).json({
        ok: cached.ok,
        orderId: cached.orderId,
        message: cached.message,
        duplicate: true,
      });
      return;
    }

    try {
      const resp = await fyersFetch('https://api-t1.fyers.in/api/v3/orders/sync', {
        method: 'POST',
        headers: {
          Authorization: `${clientId}:${active.token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          symbol,
          qty,
          type: orderType,
          side,
          productType,
          limitPrice: orderType === 1 ? limitPrice : 0,
          stopPrice: 0,
          validity: 'DAY',
          disclosedQty: 0,
          offlineOrder: false,
        }),
        timeoutMs: 12_000,
      });

      const json = resp.json() as {
        s?: string;
        id?: string;
        message?: string;
        code?: number;
      };

      const isSuccess = resp.ok && json.s === 'ok';
      const result = {
        ok: isSuccess,
        orderId: json.id,
        message: json.message || (isSuccess ? 'Order placed on Fyers.' : 'Fyers rejected the order.'),
        status: isSuccess ? 200 : resp.status === 401 ? 401 : 400,
        timestamp: Date.now(),
      };

      if (isSuccess || (resp.status >= 400 && resp.status < 500 && resp.status !== 401)) {
        saveCachedOrderResult(clientOrderKey, result);
      }

      res.status(result.status).json({
        ok: result.ok,
        orderId: result.orderId,
        message: result.message,
      });
    } catch {
      res.status(500).json({
        ok: false,
        error: 'Network error sending order to Fyers. Verify FYERS_PROXY_URL if using TrueIP.',
      });
    }
  });

  app.get('/api/live-nifty', async (req: Request, res: Response) => {
    try {
      const sessionId =
        typeof req.cookies?.[FYERS_SESSION_COOKIE] === 'string'
          ? req.cookies[FYERS_SESSION_COOKIE]
          : undefined;
      const active = getActiveAccessToken(sessionId);
      const payload = await fetchYahooLiveNifty(active?.token);
      res.setHeader('Cache-Control', 'no-store');
      res.json(payload);
    } catch (err) {
      const nowMs = Date.now();
      const nowIst = getIstParts(new Date(nowMs));
      const message = err instanceof Error ? err.message : 'Unable to fetch live Nifty 50 feed';
      res.status(502).json({
        ok: false,
        source: 'NSE Nifty 50 Live',
        fetchedAtIst: nowIst.hhmmss,
        todayDateIst: nowIst.dateStr,
        liveSpotPrice: 0,
        indiaVix: null,
        impliedIvPct: null,
        optionChainSource: 'ESTIMATED_BS',
        spotDataSource: 'YAHOO_FALLBACK',
        liveOptionChain: null,
        quoteTimestampMs: 0,
        quoteAgeSec: 999,
        isStale: true,
        lastTickIst: nowIst.hhmmss,
        lastClosedBarTime: null,
        warmupBars: [],
        closedBars: [],
        runningBar: null,
        error: message,
      });
    }
  });

  app.get('/api/backtest-1y', async (req: Request, res: Response) => {
    try {
      const lots = Math.max(1, Math.min(50, Number(req.query.lots) || 3));
      const lotSize = Math.max(1, Math.min(500, Number(req.query.lotSize) || 65));
      const maxRiskPts = Math.max(5, Math.min(50, Number(req.query.maxRiskPts) || 15));
      const enable2xFlip = req.query.enable2xFlip === 'true';
      const enableLastLotTsl = req.query.enableLastLotTsl !== 'false';
      const maxTradesPerDay =
        req.query.maxTradesPerDay !== undefined ? Math.max(0, Number(req.query.maxTradesPerDay) || 0) : 2;

      const btParams = {
        lots,
        lotSize,
        maxRiskPts,
        enable2xFlip,
        enableLastLotTsl,
        maxTradesPerDay,
      };
      const days5m = await fetchOneYearHistoricalDays();
      const summary5m = runOneYearBacktest(days5m, btParams);
      res.json({ ok: true, summary5m, summary: summary5m });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to compute 1-year backtest',
      });
    }
  });

  app.get('/api/backtest-5d', async (req: Request, res: Response) => {
    try {
      const numDays = Math.max(1, Math.min(260, Number(req.query.days) || 50));
      const before = typeof req.query.before === 'string' ? req.query.before.trim() : null;
      const page = await fetchRecentTradingDaysPage(numDays, before);
      // Only enrich active-expiry live option candles when fetching the newest chunk
      const days = before ? page.days : await enrichRecentDaysWithRealFnoOptions(page.days);
      res.json({
        ok: true,
        days,
        hasMore: page.hasMore,
        nextBefore: page.nextBefore,
        totalAvailable: page.totalAvailable,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to fetch recent trading days',
      });
    }
  });

  app.get('/api/option-candles', async (req: Request, res: Response) => {
    try {
      const dateStr = String(req.query.date ?? '').trim();
      const prefix = String(req.query.prefix ?? '').trim();
      const expiryDate = String(req.query.expiryDate ?? dateStr).trim();
      const spot = Number(req.query.spot) || 0;
      const atTime = String(req.query.atTime ?? '09:17').trim();
      const iv = Number(req.query.iv) || 13.5;
      const basis = Number(req.query.basis) || 0;
      const extraSymbols = String(req.query.symbols ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || (!prefix && extraSymbols.length === 0)) {
        res.status(400).json({ ok: false, error: 'Missing date and prefix/symbols' });
        return;
      }

      const data = await fetchRealOptionsForDayAndRedBar(
        dateStr,
        prefix,
        expiryDate,
        spot,
        atTime,
        iv,
        basis,
        extraSymbols,
        20_000
      );
      res.json({ ok: true, dateStr, ...data });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to fetch real NSE F&O option candles',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Nifty 9:16 Server] Listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
