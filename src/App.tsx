import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SkipForward,
  FastForward,
  Upload,
  Volume2,
  VolumeX,
  Sun,
  Moon,
  Activity,
  BookOpen,
  BarChart3,
  Wallet,
  Code2,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import scannerSource from '../python/nifty_916_scanner.py?raw';
import {
  ClosedTrade,
  LiveChainRow,
  OptionChainSourceType,
  RawBarTuple,
  RealOptionOhlcTuple,
  SelectedStrikes,
  StrategyParams,
  TOTAL_SESSION_BARS,
  runSimulationUpToStep,
} from './engine/scannerEngine';
import { RunningBarPreview, SpotChart } from './components/SpotChart';
import { OptionChart } from './components/OptionChart';
import { TradeJournalPanel } from './components/TradeJournalPanel';
import { BacktestPanel } from './components/BacktestPanel';
import { PythonSourcePanel } from './components/PythonSourcePanel';
import { StrategyGuidePanel } from './components/StrategyGuidePanel';
import { MomentumPanel } from './components/MomentumPanel';
import { CopySymbolButton } from './components/CopySymbolButton';
import {
  FyersConnectButton,
  FyersConnectionStatus,
  FyersOrderLogItem,
  FyersOrderPreferences,
  FyersSyncPanel,
} from './components/FyersConnectButton';
import { playCue, playStrategyAlertSound } from './utils/soundAlerts';
import type { RecentBacktestDayDto } from './components/LastFiveDaysPanel';
import {
  formatBrokerStrikeLabel,
  getCurrentWeekNiftyExpiry,
  getNseMarketState,
} from './utils/marketTime';

type ActiveTab = 'terminal' | 'journal' | 'backtest' | 'guide' | 'python';
type MarketModeTab = 'live' | 'closed_replay';

interface LiveFeedResponse {
  ok: boolean;
  source: string;
  fetchedAtIst: string;
  todayDateIst: string;
  liveSpotPrice: number;
  forwardBasis?: number | null;
  indiaVix?: number | null;
  impliedIvPct?: number | null;
  optionChainSource?: OptionChainSourceType;
  spotDataSource?: 'FYERS_LIVE' | 'YAHOO_FALLBACK';
  liveOptionChain?: LiveChainRow[] | null;
  nseExpiryPrefix?: string | null;
  nseExpiryDate?: string | null;
  nseLotSize?: number | null;
  fyersError?: string;
  quoteTimestampMs?: number;
  quoteAgeSec?: number;
  isStale?: boolean;
  lastTickIst: string;
  lastClosedBarTime: string | null;
  warmupBars: RawBarTuple[];
  closedBars: RawBarTuple[];
  runningBar: RunningBarPreview | null;
  error?: string;
}

export default function App() {
  const initialExpiry = useMemo(() => getCurrentWeekNiftyExpiry(), []);
  const initialMarketState = useMemo(() => getNseMarketState(), []);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('nifty916-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    }
    return 'dark';
  });

  const [marketTab, setMarketTab] = useState<MarketModeTab>(() =>
    initialMarketState.status === 'LIVE' ? 'live' : 'closed_replay'
  );
  const [marketState, setMarketState] = useState(() => getNseMarketState());
  const [expiryInfo, setExpiryInfo] = useState(() => getCurrentWeekNiftyExpiry());

  // Live Market Scanner state
  const [liveScanActive, setLiveScanActive] = useState<boolean>(true);
  const [liveFeed, setLiveFeed] = useState<LiveFeedResponse | null>(null);
  const [liveLoading, setLiveLoading] = useState<boolean>(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [scanCount, setScanCount] = useState<number>(0);

  const [activeTab, setActiveTab] = useState<ActiveTab>('terminal');
  const [chartTimeframe, setChartTimeframe] = useState<'1m' | '5m'>('5m');
  const [stepIndex, setStepIndex] = useState<number>(TOTAL_SESSION_BARS);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [customBars, setCustomBars] = useState<RawBarTuple[] | undefined>(undefined);
  const [customCsvName, setCustomCsvName] = useState<string | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [showMobileControls, setShowMobileControls] = useState<boolean>(false);

  const hasSavedManualLotSizeRef = useRef<boolean>(false);

  const [params, setParams] = useState<StrategyParams>(() => {
    let savedMaxRiskPts = 15;
    let savedLots = 3;
    let savedLotSize = 65;
    let savedMaxTradesPerDay = 2;
    if (typeof window !== 'undefined') {
      try {
        const rawSl = window.localStorage.getItem('nifty916-sl-risk-pts-v1');
        const parsedSl = rawSl !== null ? Number(rawSl) : NaN;
        if (Number.isFinite(parsedSl) && parsedSl >= 1 && parsedSl <= 100) {
          savedMaxRiskPts = parsedSl;
        }
        const rawLots = window.localStorage.getItem('nifty916-lots-v1');
        const parsedLots = rawLots !== null ? Number(rawLots) : NaN;
        if (Number.isInteger(parsedLots) && parsedLots >= 1 && parsedLots <= 50) {
          savedLots = parsedLots;
        }
        const rawLotSize = window.localStorage.getItem('nifty916-lot-size-v1');
        const parsedLotSize = rawLotSize !== null ? Number(rawLotSize) : NaN;
        if (Number.isInteger(parsedLotSize) && parsedLotSize >= 1 && parsedLotSize <= 500) {
          savedLotSize = parsedLotSize;
          hasSavedManualLotSizeRef.current = true;
        }
        const rawMaxTrades = window.localStorage.getItem('nifty916-max-trades-v1');
        const parsedMaxTrades = rawMaxTrades !== null ? Number(rawMaxTrades) : NaN;
        if (
          Number.isInteger(parsedMaxTrades) &&
          parsedMaxTrades >= 0 &&
          parsedMaxTrades <= 20
        ) {
          savedMaxTradesPerDay = parsedMaxTrades;
        }
      } catch {
        // ignore storage errors
      }
    }
    return {
      expiryPrefix: initialExpiry.prefix,
      lotSize: savedLotSize,
      lots: savedLots,
      maxRiskPts: savedMaxRiskPts,
      enable2xFlip: false,
      enableLastLotTsl: true,
      maxTradesPerDay: savedMaxTradesPerDay,
      customCeStrike: null,
      customPeStrike: null,
      customSlByTrade: {},
    };
  });

  const [fyersStatus, setFyersStatus] = useState<FyersConnectionStatus>({
    connected: false,
    configured: false,
    staticIpProxyConfigured: false,
    tokenSource: null,
    profile: null,
  });
  const [fyersPrefs, setFyersPrefs] = useState<FyersOrderPreferences>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('nifty916-fyers-prefs-v1');
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<FyersOrderPreferences>;
          return {
            // Always default auto-order push to OFF on fresh page load for live trading safety
            autoOrderEnabled: false,
            productType: parsed.productType === 'MARGIN' ? 'MARGIN' : 'INTRADAY',
            orderType: parsed.orderType === 1 ? 1 : 2,
          };
        }
      } catch {
        // ignore storage errors
      }
    }
    return {
      autoOrderEnabled: false,
      productType: 'INTRADAY',
      orderType: 2,
    };
  });
  const [fyersOrderLog, setFyersOrderLog] = useState<FyersOrderLogItem[]>([]);
  const [fyersConnecting, setFyersConnecting] = useState(false);
  const [fyersAuthError, setFyersAuthError] = useState<string | null>(null);
  const fyersPopupRef = useRef<Window | null>(null);
  const fyersPollTimerRef = useRef<number | null>(null);
  const fyersPushedRef = useRef<{ date: string; keys: Set<string>; placedEntries: Set<string> }>({
    date: '',
    keys: new Set(),
    placedEntries: new Set(),
  });

  const [lotsDraft, setLotsDraft] = useState<string>(() => String(params.lots));
  const [lotSizeDraft, setLotSizeDraft] = useState<string>(() => String(params.lotSize));
  const [slDraft, setSlDraft] = useState<string>(() => String(params.maxRiskPts));
  const [activeSlDraft, setActiveSlDraft] = useState<string>('');

  const clearFyersPopupTimer = React.useCallback(() => {
    if (fyersPollTimerRef.current !== null) {
      window.clearInterval(fyersPollTimerRef.current);
      fyersPollTimerRef.current = null;
    }
  }, []);

  const refreshFyersStatus = React.useCallback(async () => {
    try {
      const resp = await fetch('/api/fyers/status', { credentials: 'include' });
      if (!resp.ok) return;
      const json = (await resp.json()) as Partial<FyersConnectionStatus> & { ok?: boolean };
      if (json.ok) {
        setFyersStatus({
          connected: Boolean(json.connected),
          configured: Boolean(json.configured),
          staticIpProxyConfigured: Boolean(json.staticIpProxyConfigured),
          tokenSource: json.tokenSource ?? null,
          profile: json.profile ?? null,
        });
      }
    } catch {
      // ignore offline status check
    }
  }, []);

  const handleFyersConnect = React.useCallback(async () => {
    setFyersAuthError(null);
    setFyersConnecting(true);
    try {
      const resp = await fetch('/api/fyers/auth/url', { credentials: 'include' });
      const json = (await resp.json()) as { ok?: boolean; url?: string; error?: string };
      if (!resp.ok || !json.ok || !json.url) {
        setFyersConnecting(false);
        setFyersAuthError(
          json.error ||
            'Fyers API credentials are not configured yet. Add FYERS_CLIENT_ID and FYERS_SECRET_ID in Settings > Secrets.'
        );
        return;
      }

      const width = 560;
      const height = 700;
      const left = Math.max(0, window.screenX + (window.outerWidth - width) / 2);
      const top = Math.max(0, window.screenY + (window.outerHeight - height) / 2);
      const popup = window.open(
        json.url,
        'fyers_oauth_popup',
        `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,resizable=yes`
      );

      if (!popup) {
        setFyersConnecting(false);
        setFyersAuthError('Popup was blocked by your browser. Allow popups for this site and retry.');
        return;
      }

      fyersPopupRef.current = popup;
      clearFyersPopupTimer();
      fyersPollTimerRef.current = window.setInterval(() => {
        if (!fyersPopupRef.current || fyersPopupRef.current.closed) {
          clearFyersPopupTimer();
          fyersPopupRef.current = null;
          setFyersConnecting(false);
          void refreshFyersStatus();
        }
      }, 600);
    } catch {
      setFyersConnecting(false);
      setFyersAuthError('Failed to start Fyers login flow.');
    }
  }, [clearFyersPopupTimer, refreshFyersStatus]);

  const handleFocusFyersPanel = React.useCallback(() => {
    setActiveTab('terminal');
    window.setTimeout(() => {
      document.getElementById('fyers-sync-panel')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 60);
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (fyersPopupRef.current && event.source !== fyersPopupRef.current) return;
      const data = event.data as { type?: string; error?: string } | null;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        clearFyersPopupTimer();
        fyersPopupRef.current = null;
        setFyersConnecting(false);
        setFyersAuthError(null);
        void refreshFyersStatus();
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        clearFyersPopupTimer();
        fyersPopupRef.current = null;
        setFyersConnecting(false);
        setFyersAuthError(data.error || 'Fyers login did not complete.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      clearFyersPopupTimer();
    };
  }, [clearFyersPopupTimer, refreshFyersStatus]);

  useEffect(() => {
    void refreshFyersStatus();
  }, [refreshFyersStatus]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'nifty916-fyers-prefs-v1',
        JSON.stringify({
          productType: fyersPrefs.productType,
          orderType: fyersPrefs.orderType,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [fyersPrefs.productType, fyersPrefs.orderType]);

  useEffect(() => {
    setLotsDraft(String(params.lots));
    try {
      window.localStorage.setItem('nifty916-lots-v1', String(params.lots));
    } catch {
      // ignore storage errors
    }
  }, [params.lots]);

  useEffect(() => {
    setLotSizeDraft(String(params.lotSize));
  }, [params.lotSize]);

  useEffect(() => {
    setSlDraft(String(params.maxRiskPts));
    try {
      window.localStorage.setItem('nifty916-sl-risk-pts-v1', String(params.maxRiskPts));
    } catch {
      // ignore storage errors
    }
  }, [params.maxRiskPts]);

  useEffect(() => {
    const maxT = params.maxTradesPerDay ?? 2;
    try {
      window.localStorage.setItem('nifty916-max-trades-v1', String(maxT));
    } catch {
      // ignore storage errors
    }
  }, [params.maxTradesPerDay]);

  type MinuteQuoteMap = Record<string, Record<number, { ceLtp: number; peLtp: number }>>;
  const [recordedQuotesByDate, setRecordedQuotesByDate] = useState<Record<string, MinuteQuoteMap>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem('nifty916-live-quotes-v1');
      return raw ? (JSON.parse(raw) as Record<string, MinuteQuoteMap>) : {};
    } catch {
      return {};
    }
  });

  const getTradeLegKey = (t: ClosedTrade) =>
    `${t.tradeId}-${t.exitReason.includes('Target 1') ? 'T1' : 'FINAL'}`;

  const dedupeFrozenTrades = (list: ClosedTrade[], maxTrades: number): ClosedTrade[] => {
    const seen = new Set<string>();
    const out: ClosedTrade[] = [];
    for (const t of list) {
      if (maxTrades > 0 && t.tradeId > maxTrades) continue;
      const key = getTradeLegKey(t);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(t);
    }
    return out;
  };

  interface FrozenJournalEntry {
    configKey: string;
    trades: ClosedTrade[];
  }

  const liveConfigKey = useMemo(
    () =>
      [
        params.expiryPrefix,
        params.lots,
        params.lotSize,
        params.maxRiskPts,
        params.enable2xFlip ? '2x' : '1x',
        params.enableLastLotTsl !== false ? 'tsl' : 'noTsl',
        params.maxTradesPerDay ?? 2,
        params.customCeStrike ?? '',
        params.customPeStrike ?? '',
      ].join('|'),
    [
      params.expiryPrefix,
      params.lots,
      params.lotSize,
      params.maxRiskPts,
      params.enable2xFlip,
      params.enableLastLotTsl,
      params.maxTradesPerDay,
      params.customCeStrike,
      params.customPeStrike,
    ]
  );

  const [frozenLiveTradesByDate, setFrozenLiveTradesByDate] = useState<
    Record<string, FrozenJournalEntry>
  >(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem('nifty916-frozen-trades-v3');
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, FrozenJournalEntry>;
      const cleaned: Record<string, FrozenJournalEntry> = {};
      for (const [date, entry] of Object.entries(parsed)) {
        if (entry && typeof entry.configKey === 'string' && Array.isArray(entry.trades)) {
          const maxT = Number(entry.configKey.split('|')[6] ?? 2);
          cleaned[date] = {
            configKey: entry.configKey,
            trades: dedupeFrozenTrades(entry.trades, Number.isFinite(maxT) ? maxT : 2),
          };
        }
      }
      return cleaned;
    } catch {
      return {};
    }
  });

  const [lockedLiveStrikesByDate, setLockedLiveStrikesByDate] = useState<
    Record<string, SelectedStrikes>
  >(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem('nifty916-locked-strikes-v2');
      return raw ? (JSON.parse(raw) as Record<string, SelectedStrikes>) : {};
    } catch {
      return {};
    }
  });

  const [realFnoByDate, setRealFnoByDate] = useState<
    Record<
      string,
      {
        realOptionCandles: Record<string, Record<string, RealOptionOhlcTuple>>;
        realOptionSelection: SelectedStrikes | null;
      }
    >
  >({});

  // When Market is closed/pre-open (0 closed bars today), load the latest completed real NSE session
  // so Live Market Feed always displays real broker-matching strikes instead of demo Trial Replay data.
  const [lastSessionPreview, setLastSessionPreview] = useState<RecentBacktestDayDto | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('nifty916-theme', theme);
  }, [theme]);

  useEffect(() => {
    const clockTimer = window.setInterval(() => {
      const nextState = getNseMarketState();
      setMarketState(nextState);
      const nextExp = getCurrentWeekNiftyExpiry();
      setExpiryInfo(nextExp);
    }, 1000);
    return () => window.clearInterval(clockTimer);
  }, []);

  const expiryManuallyEditedRef = useRef<boolean>(false);
  const lotSizeManuallyEditedRef = useRef<boolean>(hasSavedManualLotSizeRef.current);

  const fetchLiveMarket = React.useCallback(async () => {
    setLiveLoading(true);
    try {
      const res = await fetch('/api/live-nifty', { credentials: 'include' });
      const data = (await res.json()) as LiveFeedResponse;
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Feed error HTTP ${res.status}`);
      }
      setLiveFeed((prev) => {
        // Guard against transient 5s upstream chain timeouts dropping NSE_LIVE/FYERS_LIVE back to ESTIMATED_BS for one poll
        if (
          prev &&
          prev.todayDateIst === data.todayDateIst &&
          prev.liveOptionChain &&
          prev.liveOptionChain.length > 0 &&
          (!data.liveOptionChain || data.liveOptionChain.length === 0) &&
          data.optionChainSource === 'ESTIMATED_BS'
        ) {
          return {
            ...data,
            optionChainSource: prev.optionChainSource,
            liveOptionChain: prev.liveOptionChain,
            impliedIvPct: prev.impliedIvPct,
            forwardBasis: prev.forwardBasis,
            nseExpiryPrefix: data.nseExpiryPrefix ?? prev.nseExpiryPrefix,
            nseExpiryDate: data.nseExpiryDate ?? prev.nseExpiryDate,
            nseLotSize: data.nseLotSize ?? prev.nseLotSize,
          };
        }
        return data;
      });
      setLiveError(null);
      setScanCount((c) => c + 1);
      if (data.todayDateIst && data.lastClosedBarTime && data.liveOptionChain && data.liveOptionChain.length > 0) {
        setRecordedQuotesByDate((prev) => {
          const dayMap = prev[data.todayDateIst] ?? {};
          if (dayMap[data.lastClosedBarTime!]) return prev;
          const strikeMap: Record<number, { ceLtp: number; peLtp: number }> = {};
          for (const row of data.liveOptionChain!) {
            strikeMap[row.strike] = { ceLtp: row.ceLtp, peLtp: row.peLtp };
          }
          const next = {
            [data.todayDateIst]: {
              ...dayMap,
              [data.lastClosedBarTime!]: strikeMap,
            },
          };
          try {
            window.localStorage.setItem('nifty916-live-quotes-v1', JSON.stringify(next));
          } catch {
            // ignore storage quota errors
          }
          return next;
        });
      }
      if (data.nseExpiryPrefix || data.nseLotSize) {
        setParams((prev) => ({
          ...prev,
          ...(data.nseExpiryPrefix && !expiryManuallyEditedRef.current
            ? { expiryPrefix: data.nseExpiryPrefix }
            : {}),
          ...(data.nseLotSize && !lotSizeManuallyEditedRef.current
            ? { lotSize: data.nseLotSize }
            : {}),
        }));
      }
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'Unable to reach live Nifty feed');
    } finally {
      setLiveLoading(false);
    }
  }, []);

  // Always load latest NSE Option Chain & spot on mount/live tab; poll every 8s during market hours
  useEffect(() => {
    void fetchLiveMarket();
  }, [fetchLiveMarket]);

  useEffect(() => {
    if (marketTab !== 'live') return;
    if (marketState.status !== 'LIVE' && marketState.status !== 'PRE_OPEN') return;

    void fetchLiveMarket();
    if (!liveScanActive) return;

    const pollTimer = window.setInterval(() => {
      void fetchLiveMarket();
    }, 8000);
    return () => window.clearInterval(pollTimer);
  }, [marketTab, marketState.status, liveScanActive, fetchLiveMarket]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const prevStepRef = useRef<number>(TOTAL_SESSION_BARS);
  const playedReplayAlertsRef = useRef<Set<string>>(new Set());
  const playedLiveAlertsRef = useRef<{ date: string | null; ids: Set<string> }>({
    date: null,
    ids: new Set(),
  });
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  const voiceEnabledRef = useRef<boolean>(voiceEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    voiceEnabledRef.current = voiceEnabled;
  }, [soundEnabled, voiceEnabled]);

  const hasLiveTodayBars = Boolean(liveFeed && liveFeed.closedBars.length > 0);
  const isUsingLiveBars =
    marketTab === 'live' &&
    hasLiveTodayBars &&
    (marketState.status === 'LIVE' || marketState.status === 'CLOSED');
  const isUsingLastSessionPreview =
    marketTab === 'live' && !isUsingLiveBars && Boolean(lastSessionPreview && lastSessionPreview.bars.length > 0);

  useEffect(() => {
    if (marketTab !== 'live' || hasLiveTodayBars || lastSessionPreview) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/backtest-5d?days=1');
        if (!res.ok) return;
        const json = (await res.json()) as { ok: boolean; days?: RecentBacktestDayDto[] };
        if (!cancelled && json.ok && json.days && json.days.length > 0) {
          setLastSessionPreview(json.days[0]);
        }
      } catch {
        // Leave preview null on transient failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [marketTab, hasLiveTodayBars, lastSessionPreview]);

  const maxSteps = isUsingLiveBars
    ? liveFeed!.closedBars.length
    : isUsingLastSessionPreview
    ? lastSessionPreview!.bars.length
    : customBars
    ? customBars.length
    : TOTAL_SESSION_BARS;

  // Fetch real exchange-traded NSE F&O 1-minute option candles for today's live session & custom strikes
  const liveRedBarForFno = useMemo(() => {
    if (!liveFeed || !liveFeed.closedBars.length) return null;
    const rb = liveFeed.closedBars.find((b) => b[0] >= '09:16' && b[4] < b[1]);
    return rb ? { time: rb[0], spot: rb[4] } : null;
  }, [liveFeed]);

  useEffect(() => {
    if (!isUsingLiveBars || !liveFeed || !liveRedBarForFno) return;
    let cancelled = false;
    const extraSyms: string[] = [];
    if (params.customCeStrike && params.customCeStrike > 0) {
      extraSyms.push(`${params.expiryPrefix}${params.customCeStrike}CE`);
    }
    if (params.customPeStrike && params.customPeStrike > 0) {
      extraSyms.push(`${params.expiryPrefix}${params.customPeStrike}PE`);
    }
    const fetchRealFno = async () => {
      try {
        const qs = new URLSearchParams({
          date: liveFeed.todayDateIst,
          prefix: params.expiryPrefix,
          expiryDate: liveFeed.nseExpiryDate ?? liveFeed.todayDateIst,
          spot: String(liveRedBarForFno.spot),
          atTime: liveRedBarForFno.time,
          iv: String(liveFeed.impliedIvPct ?? liveFeed.indiaVix ?? 13.5),
          basis: String(liveFeed.forwardBasis ?? 0),
        });
        if (extraSyms.length > 0) qs.set('symbols', extraSyms.join(','));
        const res = await fetch(`/api/option-candles?${qs.toString()}`);
        if (!res.ok) return;
        const json = (await res.json()) as {
          ok: boolean;
          dateStr?: string;
          realOptionCandles?: Record<string, Record<string, RealOptionOhlcTuple>>;
          realOptionSelection?: SelectedStrikes | null;
        };
        if (cancelled || !json.ok || !json.realOptionCandles) return;
        const targetDate = json.dateStr ?? liveFeed.todayDateIst;
        setRealFnoByDate((prev) => ({
          ...prev,
          [targetDate]: {
            realOptionCandles: {
              ...(prev[targetDate]?.realOptionCandles ?? {}),
              ...json.realOptionCandles,
            },
            realOptionSelection: json.realOptionSelection ?? prev[targetDate]?.realOptionSelection ?? null,
          },
        }));
      } catch {
        // Keep existing live option candles if transient network issue
      }
    };
    void fetchRealFno();
    if (marketState.status !== 'LIVE') {
      return () => {
        cancelled = true;
      };
    }
    const timer = window.setInterval(() => {
      void fetchRealFno();
    }, 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    isUsingLiveBars,
    liveFeed?.todayDateIst,
    liveFeed?.nseExpiryDate,
    liveRedBarForFno?.time,
    liveRedBarForFno?.spot,
    params.expiryPrefix,
    params.customCeStrike,
    params.customPeStrike,
    marketState.status,
  ]);

  const snapshot = useMemo(() => {
    if (isUsingLiveBars && liveFeed) {
      const fnoDay = realFnoByDate[liveFeed.todayDateIst];
      const realSelection =
        !params.customCeStrike && !params.customPeStrike ? fnoDay?.realOptionSelection ?? null : null;
      return runSimulationUpToStep(
        liveFeed.closedBars.length,
        params,
        liveFeed.closedBars,
        liveFeed.warmupBars,
        true,
        liveFeed.liveSpotPrice,
        {
          indiaVix: liveFeed.indiaVix,
          impliedIvPct: liveFeed.impliedIvPct,
          forwardBasis: liveFeed.forwardBasis,
          optionChainSource: liveFeed.optionChainSource,
          liveRows: liveFeed.liveOptionChain,
          todayDateIst: liveFeed.todayDateIst,
          expiryDateStr: liveFeed.nseExpiryDate,
          lockedStrikes: realSelection ?? lockedLiveStrikesByDate[liveFeed.todayDateIst] ?? null,
          recordedMinuteQuotes: recordedQuotesByDate[liveFeed.todayDateIst],
          realOptionCandles: fnoDay?.realOptionCandles ?? null,
          runningBar: liveFeed.runningBar,
        }
      );
    }
    if (isUsingLastSessionPreview && lastSessionPreview) {
      const previewParams: StrategyParams = {
        ...params,
        expiryPrefix: lastSessionPreview.expiryPrefix,
      };
      return runSimulationUpToStep(
        lastSessionPreview.bars.length,
        previewParams,
        lastSessionPreview.bars,
        lastSessionPreview.warmupBars,
        false,
        undefined,
        {
          indiaVix: lastSessionPreview.vix,
          forwardBasis:
            typeof lastSessionPreview.forwardBasis === 'number'
              ? lastSessionPreview.forwardBasis
              : 0,
          todayDateIst: lastSessionPreview.dateStr,
          expiryDateStr: lastSessionPreview.expiryDateStr,
          realOptionCandles: lastSessionPreview.realOptionCandles ?? null,
          lockedStrikes:
            !params.customCeStrike && !params.customPeStrike
              ? lastSessionPreview.realOptionSelection ?? null
              : null,
        }
      );
    }
    // Simulated Trial Replay is strictly isolated from live market polling so simulated trades stay deterministic
    return runSimulationUpToStep(stepIndex, params, customBars, undefined, false, undefined, {
      indiaVix: 13.5,
      todayDateIst: '2026-12-15',
    });
  }, [
    isUsingLiveBars,
    isUsingLastSessionPreview,
    lastSessionPreview,
    liveFeed,
    stepIndex,
    params,
    customBars,
    recordedQuotesByDate,
    lockedLiveStrikesByDate,
    realFnoByDate,
  ]);

  // Lock today's First Red Bar CE/PE strikes once selected on real NSE F&O / live option chain
  useEffect(() => {
    if (!isUsingLiveBars || !liveFeed || !snapshot.selectedStrikes) return;
    if (params.customCeStrike || params.customPeStrike) return;
    if (!snapshot.realFnoOptionData && snapshot.optionChainSource === 'ESTIMATED_BS') return;
    const dateKey = liveFeed.todayDateIst;
    const chosen = snapshot.selectedStrikes;
    setLockedLiveStrikesByDate((prev) => {
      const existing = prev[dateKey];
      if (
        existing &&
        existing.lockedAtTime === chosen.lockedAtTime &&
        existing.ceSymbol === chosen.ceSymbol &&
        existing.peSymbol === chosen.peSymbol &&
        !snapshot.realFnoOptionData
      ) {
        return prev;
      }
      if (
        existing &&
        existing.lockedAtTime === chosen.lockedAtTime &&
        existing.ceSymbol === chosen.ceSymbol &&
        existing.peSymbol === chosen.peSymbol &&
        existing.ceEntryScanLtp === chosen.ceEntryScanLtp &&
        existing.peEntryScanLtp === chosen.peEntryScanLtp
      ) {
        return prev;
      }
      const next = { [dateKey]: chosen };
      try {
        window.localStorage.setItem('nifty916-locked-strikes-v2', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, [
    isUsingLiveBars,
    liveFeed,
    snapshot.selectedStrikes,
    snapshot.optionChainSource,
    snapshot.realFnoOptionData,
    params.customCeStrike,
    params.customPeStrike,
    params.expiryPrefix,
  ]);

  useEffect(() => {
    if (snapshot.activePosition) {
      setActiveSlDraft(snapshot.activePosition.stopLoss.toFixed(2));
    } else {
      setActiveSlDraft('');
    }
  }, [snapshot.activePosition?.tradeId, snapshot.activePosition?.stopLoss]);

  // Freeze closed live trades by trade slot + active config so subsequent live polls never alter or duplicate exited trades
  useEffect(() => {
    if (!isUsingLiveBars || !liveFeed) return;
    const dateKey = liveFeed.todayDateIst;
    const maxT = params.maxTradesPerDay ?? 2;

    setFrozenLiveTradesByDate((prev) => {
      const currentEntry = prev[dateKey];
      const configChanged = !currentEntry || currentEntry.configKey !== liveConfigKey;

      if (configChanged) {
        const seeded = dedupeFrozenTrades(snapshot.closedTrades, maxT);
        if (seeded.length === 0 && !currentEntry) return prev;
        const next: Record<string, FrozenJournalEntry> = {
          [dateKey]: { configKey: liveConfigKey, trades: seeded },
        };
        try {
          window.localStorage.setItem('nifty916-frozen-trades-v3', JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        return next;
      }

      if (snapshot.closedTrades.length === 0) return prev;
      const existing = currentEntry.trades;
      const existingKeys = new Set(existing.map(getTradeLegKey));
      const newlyClosed: ClosedTrade[] = [];
      for (const t of snapshot.closedTrades) {
        if (maxT > 0 && t.tradeId > maxT) continue;
        const key = getTradeLegKey(t);
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          newlyClosed.push(t);
        }
      }
      if (newlyClosed.length === 0) return prev;
      const merged = dedupeFrozenTrades([...existing, ...newlyClosed], maxT);
      const next: Record<string, FrozenJournalEntry> = {
        [dateKey]: { configKey: liveConfigKey, trades: merged },
      };
      try {
        window.localStorage.setItem('nifty916-frozen-trades-v3', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, [isUsingLiveBars, liveFeed, snapshot.closedTrades, liveConfigKey, params.maxTradesPerDay]);

  // Trigger distinct sound & voice cues on replay step advance (play each alert id at most once per run)
  useEffect(() => {
    if (isUsingLiveBars || isUsingLastSessionPreview) return;
    if (stepIndex > prevStepRef.current) {
      const currentAlerts = snapshot.alerts.filter(
        (a) => a.timeStr === snapshot.currentTimeStr && !playedReplayAlertsRef.current.has(a.id)
      );
      if (currentAlerts.length > 0) {
        const priority =
          currentAlerts.find(
            (a) =>
              a.category === 'SWEEP' ||
              a.category === 'SIGNAL' ||
              a.category === 'TARGET' ||
              a.category === 'EXIT'
          ) ?? currentAlerts[0];
        for (const a of currentAlerts) {
          playedReplayAlertsRef.current.add(a.id);
        }
        playStrategyAlertSound(priority, soundEnabledRef.current, voiceEnabledRef.current);
      }
    }
    prevStepRef.current = stepIndex;
  }, [isUsingLiveBars, isUsingLastSessionPreview, stepIndex, snapshot.alerts, snapshot.currentTimeStr]);

  // Trigger sound & voice cues when a new live closed candle produces an unseen alert (never repeat same alert id)
  useEffect(() => {
    if (!isUsingLiveBars || !liveFeed || snapshot.alerts.length === 0) return;
    const today = liveFeed.todayDateIst;

    // On first live hydration for this date, load saved played IDs and seed existing history without replaying
    if (playedLiveAlertsRef.current.date !== today) {
      const restored = new Set<string>();
      try {
        const raw = window.localStorage.getItem('nifty916-played-alerts-v1');
        if (raw) {
          const parsed = JSON.parse(raw) as { date?: string; ids?: string[] };
          if (parsed.date === today && Array.isArray(parsed.ids)) {
            for (const id of parsed.ids) restored.add(id);
          }
        }
      } catch {
        // ignore storage errors
      }
      for (const a of snapshot.alerts) {
        restored.add(a.id);
      }
      playedLiveAlertsRef.current = { date: today, ids: restored };
      try {
        window.localStorage.setItem(
          'nifty916-played-alerts-v1',
          JSON.stringify({ date: today, ids: Array.from(restored) })
        );
      } catch {
        // ignore storage quota errors
      }
      return;
    }

    const unseen = snapshot.alerts.filter((a) => !playedLiveAlertsRef.current.ids.has(a.id));
    if (unseen.length === 0) return;

    for (const a of unseen) {
      playedLiveAlertsRef.current.ids.add(a.id);
    }
    try {
      window.localStorage.setItem(
        'nifty916-played-alerts-v1',
        JSON.stringify({ date: today, ids: Array.from(playedLiveAlertsRef.current.ids) })
      );
    } catch {
      // ignore storage quota errors
    }

    const triggerable = unseen.find(
      (a) =>
        a.category === 'SWEEP' ||
        a.category === 'SIGNAL' ||
        a.category === 'TARGET' ||
        a.category === 'EXIT' ||
        a.category === 'LOCK'
    );
    if (triggerable) {
      playStrategyAlertSound(triggerable, soundEnabledRef.current, voiceEnabledRef.current);
    }
  }, [isUsingLiveBars, liveFeed, snapshot.alerts]);

  // Push live 5-minute position entries & matching exits to Fyers when authenticated and Auto-Order is armed ON
  useEffect(() => {
    if (!isUsingLiveBars || !liveFeed) return;
    const today = liveFeed.todayDateIst;
    const maxT = params.maxTradesPerDay ?? 2;

    const persistPushed = () => {
      try {
        window.localStorage.setItem(
          'nifty916-fyers-pushed-v1',
          JSON.stringify({
            date: today,
            keys: Array.from(fyersPushedRef.current.keys),
            placedEntries: Array.from(fyersPushedRef.current.placedEntries),
          })
        );
      } catch {
        // ignore storage quota errors
      }
    };

    // First hydration for today: load persisted idempotency keys & seed existing state so historical signals never fire retroactively
    if (fyersPushedRef.current.date !== today) {
      const keys = new Set<string>();
      const placedEntries = new Set<string>();
      try {
        const raw = window.localStorage.getItem('nifty916-fyers-pushed-v1');
        if (raw) {
          const parsed = JSON.parse(raw) as {
            date?: string;
            keys?: string[];
            placedEntries?: string[];
          };
          if (parsed.date === today) {
            if (Array.isArray(parsed.keys)) {
              for (const k of parsed.keys) keys.add(k);
            }
            if (Array.isArray(parsed.placedEntries)) {
              for (const e of parsed.placedEntries) placedEntries.add(e);
            }
          }
        }
      } catch {
        // ignore storage errors
      }
      if (snapshot.activePosition) {
        const ap = snapshot.activePosition;
        keys.add(`entry:${today}:${ap.tradeId}:${ap.symbol}:${ap.entryTime}`);
      }
      for (const t of snapshot.closedTrades) {
        keys.add(`exit:${today}:${t.tradeId}:${t.symbol}:${t.exitTime}:${t.qty}`);
      }
      fyersPushedRef.current = { date: today, keys, placedEntries };
      persistPushed();
      return;
    }

    const pushOrder = async (payload: {
      clientOrderKey: string;
      action: 'BUY' | 'SELL';
      symbol: string;
      qty: number;
      limitPrice: number;
      entryRefKey?: string;
    }) => {
      const timeStr = new Date().toLocaleTimeString('en-IN', {
        hour12: false,
        timeZone: 'Asia/Kolkata',
      });
      try {
        const resp = await fetch('/api/fyers/order', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: payload.symbol,
            side: payload.action === 'BUY' ? 1 : -1,
            qty: payload.qty,
            productType: fyersPrefs.productType,
            orderType: fyersPrefs.orderType,
            limitPrice: fyersPrefs.orderType === 1 ? payload.limitPrice : 0,
            clientOrderKey: payload.clientOrderKey,
          }),
        });
        const json = (await resp.json()) as {
          ok?: boolean;
          orderId?: string;
          message?: string;
          error?: string;
        };
        if (resp.ok && json.ok) {
          if (payload.action === 'BUY' && payload.entryRefKey) {
            fyersPushedRef.current.placedEntries.add(payload.entryRefKey);
            persistPushed();
          }
          setFyersOrderLog((prev) => [
            {
              id: payload.clientOrderKey,
              timeStr,
              action: payload.action,
              symbol: payload.symbol,
              qty: payload.qty,
              status: 'PLACED',
              orderId: json.orderId,
              message: json.message || 'Sent to Fyers terminal.',
            },
            ...prev,
          ]);
        } else {
          setFyersOrderLog((prev) => [
            {
              id: payload.clientOrderKey,
              timeStr,
              action: payload.action,
              symbol: payload.symbol,
              qty: payload.qty,
              status: 'ERROR',
              message: json.error || json.message || 'Fyers order rejected.',
            },
            ...prev,
          ]);
        }
      } catch {
        setFyersOrderLog((prev) => [
          {
            id: payload.clientOrderKey,
            timeStr,
            action: payload.action,
            symbol: payload.symbol,
            qty: payload.qty,
            status: 'ERROR',
            message: 'Network error dispatching order to Fyers.',
          },
          ...prev,
        ]);
      }
    };

    const quoteAgeSec =
      typeof liveFeed.quoteAgeSec === 'number'
        ? liveFeed.quoteAgeSec
        : liveFeed.quoteTimestampMs
        ? Math.max(0, Math.round((Date.now() - liveFeed.quoteTimestampMs) / 1000))
        : null;
    const isFeedStale =
      Boolean(liveError) ||
      Boolean(liveFeed.isStale) ||
      (marketState.status === 'LIVE' && quoteAgeSec !== null && quoteAgeSec > 45);
    const isLiveArmed =
      fyersStatus.connected &&
      fyersPrefs.autoOrderEnabled &&
      marketState.status === 'LIVE' &&
      !isFeedStale;
    const shouldWarnStale =
      fyersStatus.connected &&
      fyersPrefs.autoOrderEnabled &&
      marketState.status === 'LIVE' &&
      isFeedStale;

    // 1) Check new Entry
    const ap = snapshot.activePosition;
    if (ap && (maxT === 0 || ap.tradeId <= maxT)) {
      const entryKey = `entry:${today}:${ap.tradeId}:${ap.symbol}:${ap.entryTime}`;
      if (!fyersPushedRef.current.keys.has(entryKey)) {
        fyersPushedRef.current.keys.add(entryKey);
        persistPushed();
        if (isLiveArmed) {
          void pushOrder({
            clientOrderKey: entryKey,
            action: 'BUY',
            symbol: ap.symbol,
            qty: ap.lots * ap.lotSize,
            limitPrice: ap.entryPrice,
            entryRefKey: entryKey,
          });
        } else if (shouldWarnStale) {
          const timeStr = new Date().toLocaleTimeString('en-IN', {
            hour12: false,
            timeZone: 'Asia/Kolkata',
          });
          setFyersOrderLog((prev) => [
            {
              id: entryKey,
              timeStr,
              action: 'SKIPPED',
              symbol: ap.symbol,
              qty: ap.lots * ap.lotSize,
              status: 'SKIPPED',
              message: `Blocked BUY — live price feed is stale (${quoteAgeSec ?? '?'}s old > 45s limit).`,
            },
            ...prev,
          ]);
        }
      }
    }

    // 2) Check new Exits (partial T1, T2, SL, TSL, RB Break, Liquidity Sweep Flip, EOD)
    for (const t of snapshot.closedTrades) {
      if (maxT > 0 && t.tradeId > maxT) continue;
      const exitKey = `exit:${today}:${t.tradeId}:${t.symbol}:${t.exitTime}:${t.qty}`;
      if (!fyersPushedRef.current.keys.has(exitKey)) {
        fyersPushedRef.current.keys.add(exitKey);
        persistPushed();
        if (isLiveArmed) {
          const entryRefKey = `entry:${today}:${t.tradeId}:${t.symbol}:${t.entryTime}`;
          if (fyersPushedRef.current.placedEntries.has(entryRefKey)) {
            void pushOrder({
              clientOrderKey: exitKey,
              action: 'SELL',
              symbol: t.symbol,
              qty: t.qty,
              limitPrice: t.exitPrice,
            });
          } else {
            const timeStr = new Date().toLocaleTimeString('en-IN', {
              hour12: false,
              timeZone: 'Asia/Kolkata',
            });
            setFyersOrderLog((prev) => [
              {
                id: exitKey,
                timeStr,
                action: 'SKIPPED',
                symbol: t.symbol,
                qty: t.qty,
                status: 'SKIPPED',
                message: 'Skipped exit — opening BUY was not placed by auto-order.',
              },
              ...prev,
            ]);
          }
        } else if (shouldWarnStale) {
          const timeStr = new Date().toLocaleTimeString('en-IN', {
            hour12: false,
            timeZone: 'Asia/Kolkata',
          });
          setFyersOrderLog((prev) => [
            {
              id: exitKey,
              timeStr,
              action: 'SKIPPED',
              symbol: t.symbol,
              qty: t.qty,
              status: 'SKIPPED',
              message: `Blocked SELL — live price feed is stale (${quoteAgeSec ?? '?'}s old > 45s limit).`,
            },
            ...prev,
          ]);
        }
      }
    }
  }, [
    isUsingLiveBars,
    liveFeed,
    liveError,
    snapshot.activePosition,
    snapshot.closedTrades,
    params.maxTradesPerDay,
    fyersStatus.connected,
    fyersPrefs.autoOrderEnabled,
    fyersPrefs.productType,
    fyersPrefs.orderType,
    marketState.status,
  ]);

  useEffect(() => {
    if (!isPlaying) return;
    if (stepIndex >= maxSteps) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setStepIndex((prev) => {
        if (prev >= maxSteps) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 650);
    return () => window.clearInterval(timer);
  }, [isPlaying, stepIndex, maxSteps]);

  const handleDownloadPython = () => {
    const blob = new Blob([scannerSource], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nifty_916_scanner.py';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleReset = () => {
    setIsPlaying(false);
    playedReplayAlertsRef.current.clear();
    setStepIndex(1);
  };

  const handleTogglePlay = () => {
    if (stepIndex >= maxSteps) {
      playedReplayAlertsRef.current.clear();
      setStepIndex(1);
      setIsPlaying(true);
    } else {
      setIsPlaying((p) => !p);
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvError(null);
    try {
      const text = await file.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 3) {
        throw new Error('CSV must include a header row and at least 2 candle rows.');
      }
      const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
      const tIdx = headers.findIndex((h) => h === 'time' || h === 'timestamp' || h === 'time_str');
      const oIdx = headers.indexOf('open');
      const hIdx = headers.indexOf('high');
      const lIdx = headers.indexOf('low');
      const cIdx = headers.indexOf('close');
      const vIdx = headers.indexOf('volume');

      if (tIdx === -1 || oIdx === -1 || hIdx === -1 || lIdx === -1 || cIdx === -1) {
        throw new Error('CSV requires timestamp/time, open, high, low, close columns.');
      }

      const parsed: Array<[string, number, number, number, number, number]> = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((s) => s.trim());
        const rawT = cols[tIdx];
        const hhmmMatch = rawT.match(/(\d{2}:\d{2})/);
        const tStr = hhmmMatch ? hhmmMatch[1] : rawT.slice(0, 5);
        const o = Number(cols[oIdx]);
        const h = Number(cols[hIdx]);
        const l = Number(cols[lIdx]);
        const c = Number(cols[cIdx]);
        const v = vIdx !== -1 ? Number(cols[vIdx]) || 100000 : 100000;
        if (!Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) {
          continue;
        }
        parsed.push([tStr, o, h, l, c, v]);
      }

      if (parsed.length < 2) {
        throw new Error('No valid OHLC rows found in uploaded CSV.');
      }

      setIsPlaying(false);
      setCustomBars(parsed);
      setCustomCsvName(file.name);
      setStepIndex(parsed.length);
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'Unable to parse CSV file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const clearCustomCsv = () => {
    setIsPlaying(false);
    playedReplayAlertsRef.current.clear();
    setCustomBars(undefined);
    setCustomCsvName(null);
    setCsvError(null);
    setStepIndex(TOTAL_SESSION_BARS);
  };

  const handleResetLiveJournal = () => {
    if (!liveFeed) return;
    const dateKey = liveFeed.todayDateIst;
    setLockedLiveStrikesByDate((prev) => {
      const next = { ...prev };
      delete next[dateKey];
      try {
        window.localStorage.setItem('nifty916-locked-strikes-v2', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
    setFrozenLiveTradesByDate((prev) => {
      const next = { ...prev };
      delete next[dateKey];
      try {
        window.localStorage.setItem('nifty916-frozen-trades-v3', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const frozenEntryForToday =
    isUsingLiveBars && liveFeed ? frozenLiveTradesByDate[liveFeed.todayDateIst] : undefined;
  const displayedClosedTrades =
    isUsingLiveBars && liveFeed
      ? frozenEntryForToday && frozenEntryForToday.configKey === liveConfigKey
        ? frozenEntryForToday.trades
        : snapshot.closedTrades
      : snapshot.closedTrades;
  const displayedRealizedPnl =
    Math.round(displayedClosedTrades.reduce((acc, t) => acc + t.pnlInr, 0) * 100) / 100;
  const netPnl = displayedRealizedPnl + snapshot.totalUnrealizedPnl;
  const aboveCloud = snapshot.spotClose >= Math.max(snapshot.sma30, snapshot.sma31);
  const isDark = theme === 'dark';
  const secsToNextCandle = 60 - marketState.istClock.second;

  const totalQty = params.lots * params.lotSize;
  const refPremium = snapshot.activePosition
    ? snapshot.activePosition.entryPrice
    : snapshot.ceLiveLtp && snapshot.peLiveLtp
    ? Math.round(((snapshot.ceLiveLtp + snapshot.peLiveLtp) / 2) * 100) / 100
    : 40;
  const capitalRequired = Math.round(refPremium * totalQty);
  const maxSlRiskInr = params.maxRiskPts * totalQty;
  const t1Lots = params.lots > 1 ? Math.max(1, params.lots - 1) : params.lots;
  const t2Lots = params.lots - t1Lots;
  const fullTargetInr =
    params.maxRiskPts * 2 * t1Lots * params.lotSize +
    params.maxRiskPts * 3 * t2Lots * params.lotSize;
  const flipLots = params.enable2xFlip ? params.lots * 2 : params.lots;
  const marginBufferInr = Math.round(refPremium * flipLots * params.lotSize * 1.25);

  const slRiskPct = capitalRequired > 0 ? -(maxSlRiskInr / capitalRequired) * 100 : 0;
  const t1LevelPct = refPremium > 0 ? ((params.maxRiskPts * 2) / refPremium) * 100 : 0;
  const t2LevelPct = refPremium > 0 ? ((params.maxRiskPts * 3) / refPremium) * 100 : 0;
  const blendedTargetPct = capitalRequired > 0 ? (fullTargetInr / capitalRequired) * 100 : 0;

  const uniqueClosedCount = new Set(
    displayedClosedTrades.map((t) => `${t.tradeId}-${t.entryTime}-${t.side}`)
  ).size;
  const closedCostSum = displayedClosedTrades.reduce((acc, t) => acc + t.entryPrice * t.qty, 0);
  const avgClosedCapital = uniqueClosedCount > 0 ? closedCostSum / uniqueClosedCount : 0;
  const sessionCapitalBasis =
    avgClosedCapital > 0
      ? Math.round(avgClosedCapital)
      : snapshot.activePosition
      ? Math.round(snapshot.activePosition.entryPrice * totalQty)
      : capitalRequired;
  const sessionPnlPct = sessionCapitalBasis > 0 ? (netPnl / sessionCapitalBasis) * 100 : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0b0f17] dark:text-slate-100 flex flex-col transition-colors">
      {/* Top Bar Contract: Compact single-row header on all screen sizes (<= 56px) */}
      <header className="border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-[#0b0f17]/95 backdrop-blur sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-12 sm:h-14 flex items-center justify-between gap-3 md:gap-8">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#terminal"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('terminal');
            }}
            className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 font-display whitespace-nowrap shrink-0"
          >
            Nifty 9:16<span className="hidden sm:inline"> Scanner</span>
          </a>

          {/* Zone 2 (Desktop): Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 overflow-x-auto text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('terminal')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'terminal'
                  ? 'border-amber-500 text-slate-900 dark:border-amber-400 dark:text-slate-100'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Terminal
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('journal')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'journal'
                  ? 'border-amber-500 text-slate-900 dark:border-amber-400 dark:text-slate-100'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Trade Journal
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('backtest')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'backtest'
                  ? 'border-amber-500 text-slate-900 dark:border-amber-400 dark:text-slate-100'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              1-Yr Backtest
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'guide'
                  ? 'border-amber-500 text-slate-900 dark:border-amber-400 dark:text-slate-100'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Strategy &amp; Capital
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('python')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'python'
                  ? 'border-amber-500 text-slate-900 dark:border-amber-400 dark:text-slate-100'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Python Source
            </button>
          </nav>

          {/* Zone 3: Minimal mobile-friendly Fyers Connect button & Python Download */}
          <div className="shrink-0 flex items-center gap-1.5 sm:gap-2">
            <FyersConnectButton
              status={fyersStatus}
              connecting={fyersConnecting}
              onConnect={() => void handleFyersConnect()}
              onFocusPanel={handleFocusFyersPanel}
            />
            <button
              type="button"
              onClick={handleDownloadPython}
              aria-label="Download Python scanner script"
              title="Download Python scanner script"
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 min-h-[34px] sm:min-h-0"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Download Python</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 pt-3 sm:pt-5 pb-24 md:pb-6 space-y-3.5 sm:space-y-5">
        {/* Session Mode (Market Live vs Market Closed), Current Week Expiry & Theme Bar */}
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg px-3 sm:px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 sm:gap-4">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-4">
            {/* Market Live vs Market Closed Tab Switch */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 rounded-md w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setMarketTab('live')}
                className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  marketTab === 'live'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100 dark:shadow-none'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {marketState.status === 'LIVE' ? 'Market Live' : 'Live Market Feed'}
              </button>
              <button
                type="button"
                onClick={() => setMarketTab('closed_replay')}
                className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  marketTab === 'closed_replay'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100 dark:shadow-none'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Trial Replay
              </button>
            </div>

            {/* Real-time IST Clock & NSE Status (unboxed text with typographic separators) */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span
                className={`font-semibold ${
                  marketState.status === 'LIVE'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : marketState.status === 'PRE_OPEN'
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {marketState.label}
              </span>
              <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {marketState.istClock.dateStr} {marketState.istClock.timeStr} IST
              </span>
              <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-600 dark:text-slate-400">{marketState.countdownText}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 sm:gap-4">
            {/* Current Week Expiry Display + Holiday Override */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-400">
                Expiry: <strong className="text-slate-900 dark:text-slate-100">{expiryInfo.formattedDate}</strong>
              </span>
              <input
                type="text"
                value={params.expiryPrefix}
                onChange={(e) => {
                  expiryManuallyEditedRef.current = true;
                  setParams((p) => ({
                    ...p,
                    expiryPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 14) || expiryInfo.prefix,
                  }));
                }}
                aria-label="Current week Nifty expiry prefix"
                className="w-28 min-h-[38px] sm:min-h-0 px-2 py-1 rounded bg-slate-50 dark:bg-[#0b0f17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono text-base sm:text-xs focus:outline-none focus:border-amber-500"
              />
            </div>

            {/* Light / Dark Theme Toggle */}
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#0b0f17] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-700" />}
              <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
            </button>
          </div>
        </section>

        {/* Main-Screen Fyers Play/Pause Auto-Order & Order Sync Details */}
        <FyersSyncPanel
          status={fyersStatus}
          onStatusChange={setFyersStatus}
          prefs={fyersPrefs}
          onPrefsChange={setFyersPrefs}
          orderLog={fyersOrderLog}
          marketIsLive={marketState.status === 'LIVE'}
          feedSource={liveFeed?.optionChainSource ?? liveFeed?.spotDataSource}
          feedAgeSec={liveFeed?.quoteAgeSec ?? null}
          feedIsStale={Boolean(
            liveError ||
              liveFeed?.isStale ||
              (marketState.status === 'LIVE' &&
                typeof liveFeed?.quoteAgeSec === 'number' &&
                liveFeed.quoteAgeSec > 45)
          )}
          authError={fyersAuthError}
          onClearAuthError={() => setFyersAuthError(null)}
          onRetryConnect={() => void handleFyersConnect()}
          connecting={fyersConnecting}
        />

        {/* When Live Market tab is selected while NSE has no intraday bars yet (weekend / pre-open) */}
        {marketTab === 'live' && marketState.status !== 'LIVE' && !hasLiveTodayBars && (
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
                {marketState.detail}
                {isUsingLastSessionPreview && lastSessionPreview
                  ? ` · Showing Last Real Session (${lastSessionPreview.dateStr})`
                  : ''}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {isUsingLastSessionPreview && lastSessionPreview ? (
                  <>
                    Loaded real NSE 1-minute candles &amp; real NSE F&amp;O option strikes for{' '}
                    <strong className="font-mono text-slate-900 dark:text-slate-100">
                      {lastSessionPreview.dateStr} ({lastSessionPreview.expiryPrefix})
                    </strong>
                    . Verify directly in your broker terminal. Live scanning auto-resumes Monday 09:15 IST.
                  </>
                ) : (
                  <>
                    Active weekly contract prefix is locked to <code className="font-mono text-amber-700 dark:text-amber-300">{params.expiryPrefix}</code> ({expiryInfo.formattedDate}). Live NSE Nifty 50 1-minute scanning starts automatically during 09:15–15:30 IST Monday–Friday; use Market Closed · Trial Replay to test the scanner anytime.
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMarketTab('closed_replay')}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              Open Trial Replay
            </button>
          </section>
        )}

        {/* Live Scanner Heartbeat & Pipeline Panel (shown when Live NSE session bars are active) */}
        {marketTab === 'live' && (marketState.status === 'LIVE' || hasLiveTodayBars) && (
          <section className="bg-white dark:bg-[#111827] border border-emerald-300 dark:border-emerald-700/60 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400 font-display uppercase tracking-wide">
                    {marketState.status !== 'LIVE'
                      ? 'NSE Session Loaded · Live Option Feed'
                      : liveScanActive
                      ? 'Scanner Running · Live NSE 1m + Options'
                      : 'Live Scanner Paused'}
                  </span>
                  <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    Scan #{scanCount}
                  </span>
                  <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {liveFeed ? `Updated ${liveFeed.fetchedAtIst} IST` : 'Connecting to NSE feed...'}
                  </span>
                  <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-medium text-amber-700 dark:text-amber-300">
                    Next 1m bar close in {String(secsToNextCandle).padStart(2, '0')}s
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {liveError ? (
                    <span className="text-rose-600 dark:text-rose-400">{liveError}</span>
                  ) : liveFeed ? (
                    <>
                      Source: <strong className="text-slate-800 dark:text-slate-200">{liveFeed.source}</strong> ·{' '}
                      Closed bars evaluated: <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{liveFeed.closedBars.length}</strong>{' '}
                      (Last closed: <strong className="font-mono tabular-nums">{liveFeed.lastClosedBarTime ?? 'Waiting 09:15'} IST</strong>)
                      {liveFeed.runningBar && (
                        <>
                          {' '}· Forming <span className="font-mono tabular-nums">{liveFeed.runningBar.timeStr}</span> bar at{' '}
                          <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {liveFeed.runningBar.close.toFixed(2)}
                          </span>{' '}
                          (waits for close)
                        </>
                      )}
                    </>
                  ) : (
                    'Fetching today’s live 1-minute Nifty 50 candles and prior-day SMA-30/31 warm-up bars...'
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setLiveScanActive((v) => !v)}
                  className={`flex-1 sm:flex-initial min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    liveScanActive
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'bg-slate-200 text-slate-800 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {liveScanActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{liveScanActive ? 'Pause Scan' : 'Resume Scan'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void fetchLiveMarket()}
                  disabled={liveLoading}
                  className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${liveLoading ? 'animate-spin' : ''}`} />
                  <span>{liveLoading ? 'Scanning...' : 'Scan Now'}</span>
                </button>
              </div>
            </div>

            {/* 4-Step Live Strategy Progress Checklist */}
            <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 text-[11px] sm:text-xs">
              <div className="text-slate-700 dark:text-slate-300">
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">1. 09:15:</span>{' '}
                {snapshot.sessionCandles.length >= 1 ? 'Ignored ✓' : 'Waiting close'}
              </div>
              <div className="text-slate-700 dark:text-slate-300">
                <span className={snapshot.redBar5m ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-300 font-semibold'}>
                  2. 5m RB:
                </span>{' '}
                {snapshot.redBar5m
                  ? `Locked ${snapshot.redBar5m.barTime} ✓`
                  : snapshot.redBar1m
                  ? `1m ${snapshot.redBar1m.barTime} · Wait 5m`
                  : 'Scanning 09:20+'}
              </div>
              <div className="text-slate-700 dark:text-slate-300 truncate">
                <span className={snapshot.selectedStrikes ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-500 font-semibold'}>
                  3.{' '}
                  {snapshot.optionChainSource === 'FYERS_LIVE'
                    ? 'Fyers:'
                    : snapshot.optionChainSource === 'NSE_LIVE'
                    ? `NSE (${snapshot.impliedIvUsed.toFixed(1)}%):`
                    : `Est (${snapshot.indiaVixUsed.toFixed(1)}%):`}
                </span>{' '}
                {snapshot.selectedStrikes
                  ? `${snapshot.selectedStrikes.ceStrike}/${snapshot.selectedStrikes.peStrike} ✓`
                  : 'Pending'}
              </div>
              <div className="text-slate-700 dark:text-slate-300">
                <span className="text-sky-700 dark:text-sky-400 font-semibold">4. Signal:</span>{' '}
                {snapshot.activePosition
                  ? `Active ${snapshot.activePosition.side}`
                  : snapshot.redBar5m
                  ? 'Watching 5m RB...'
                  : 'Standby'}
              </div>
            </div>
          </section>
        )}

        {/* Simulation Playback & Strategy Parameters Toolbar */}
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg px-3 sm:px-4 py-3 space-y-3">
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 sm:gap-4">
            {/* Playback Controls (shown in Trial Replay or when Live feed hasn't loaded; shows live summary when live) */}
            {isUsingLiveBars || isUsingLastSessionPreview ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {isUsingLiveBars
                    ? `Live Session (${liveFeed?.todayDateIst})`
                    : `Last Real Session (${lastSessionPreview?.dateStr})`}
                </span>
                <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  Up to {snapshot.currentTimeStr} IST ({snapshot.sessionCandles.length} bars)
                </span>
              </div>
            ) : (
            <div className="space-y-2 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  title="Auto-stream closed 1-minute candles from 09:15 to 09:45 IST"
                  className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white transition-colors whitespace-nowrap shrink-0"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPlaying ? 'Pause' : stepIndex >= maxSteps ? 'Replay Session' : 'Stream 1m'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setStepIndex((s) => Math.min(maxSteps, s + 1));
                  }}
                  disabled={stepIndex >= maxSteps}
                  title="Advance simulation by exactly one closed 1-minute candle"
                  className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>Step +1m</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setStepIndex(maxSteps);
                  }}
                  disabled={stepIndex >= maxSteps}
                  title="Fast-forward the entire morning session to 09:45 IST"
                  className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>Run to 09:45</span>
                </button>

                <button
                  type="button"
                  onClick={handleReset}
                  className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>

              <div className="flex items-center gap-2.5 w-full sm:w-auto sm:ml-2 sm:pl-3 sm:border-l border-slate-200 dark:border-slate-800 pt-1 sm:pt-0">
                <input
                  type="range"
                  min={1}
                  max={maxSteps}
                  value={stepIndex}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setStepIndex(Number(e.target.value));
                  }}
                  aria-label="Simulation candle time scrubber"
                  className="flex-1 sm:w-36 accent-amber-500 cursor-pointer h-6"
                />
                <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  {snapshot.currentTimeStr} IST ({stepIndex}/{maxSteps})
                </span>
              </div>
            </div>
            )}

            {/* Mobile Toggle for Strategy Parameters & Audio (keeps charts above fold on phones) */}
            <button
              type="button"
              onClick={() => setShowMobileControls((v) => !v)}
              className="md:hidden w-full min-h-[44px] px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] flex items-center justify-between gap-2 text-xs font-medium text-slate-800 dark:text-slate-200"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <SlidersHorizontal className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="truncate">
                  Settings: {params.lots} lots · SL {params.maxRiskPts}pt · {(params.maxTradesPerDay ?? 2) === 0 ? 'Unlim' : `${params.maxTradesPerDay ?? 2}/day`} · {soundEnabled ? 'Sound ON' : 'Muted'}
                </span>
              </span>
              {showMobileControls ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
            </button>

            {/* Strategy Parameters & CSV Loader */}
            <div className={`${showMobileControls ? 'grid' : 'hidden'} md:flex grid-cols-2 sm:flex-wrap items-center gap-2.5 sm:gap-3 text-xs`}>
              <label className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 text-slate-600 dark:text-slate-400">
                <span>Lots</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={lotsDraft}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^0-9]/g, '');
                    setLotsDraft(raw);
                    const val = Number(raw);
                    if (Number.isFinite(val) && val >= 1 && val <= 50) {
                      setParams((p) => ({ ...p, lots: val }));
                    }
                  }}
                  onBlur={() => setLotsDraft(String(params.lots))}
                  className="w-full sm:w-14 min-h-[42px] sm:min-h-0 px-2.5 sm:px-2 py-1.5 sm:py-1 rounded bg-slate-50 dark:bg-[#0b0f17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono tabular-nums text-base sm:text-xs focus:outline-none focus:border-amber-500"
                />
              </label>

              <label className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 text-slate-600 dark:text-slate-400">
                <span>Lot Size</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={lotSizeDraft}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^0-9]/g, '');
                    setLotSizeDraft(raw);
                    const val = Number(raw);
                    if (Number.isFinite(val) && val >= 1 && val <= 500) {
                      lotSizeManuallyEditedRef.current = true;
                      try {
                        window.localStorage.setItem('nifty916-lot-size-v1', String(val));
                      } catch {
                        // ignore storage errors
                      }
                      setParams((p) => ({ ...p, lotSize: val }));
                    }
                  }}
                  onBlur={() => setLotSizeDraft(String(params.lotSize))}
                  className="w-full sm:w-16 min-h-[42px] sm:min-h-0 px-2.5 sm:px-2 py-1.5 sm:py-1 rounded bg-slate-50 dark:bg-[#0b0f17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono tabular-nums text-base sm:text-xs focus:outline-none focus:border-amber-500"
                />
              </label>

              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 text-slate-600 dark:text-slate-400">
                <span>SL Risk (pts)</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Decrease Stop-Loss points"
                    onClick={() =>
                      setParams((p) => ({
                        ...p,
                        maxRiskPts: Math.max(1, Math.round((p.maxRiskPts - 1) * 10) / 10),
                      }))
                    }
                    className="min-h-[42px] sm:min-h-0 px-2.5 sm:px-2 py-1.5 sm:py-1 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-mono text-xs hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    -
                  </button>
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Stop-Loss risk points"
                    value={slDraft}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^0-9.]/g, '');
                      setSlDraft(raw);
                      const val = Number(raw);
                      if (Number.isFinite(val) && val >= 1 && val <= 100) {
                        setParams((p) => ({ ...p, maxRiskPts: val }));
                      }
                    }}
                    onBlur={() => setSlDraft(String(params.maxRiskPts))}
                    className="w-full sm:w-14 min-h-[42px] sm:min-h-0 px-2 py-1.5 sm:py-1 text-center rounded bg-slate-50 dark:bg-[#0b0f17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono tabular-nums text-base sm:text-xs focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    aria-label="Increase Stop-Loss points"
                    onClick={() =>
                      setParams((p) => ({
                        ...p,
                        maxRiskPts: Math.min(100, Math.round((p.maxRiskPts + 1) * 10) / 10),
                      }))
                    }
                    className="min-h-[42px] sm:min-h-0 px-2.5 sm:px-2 py-1.5 sm:py-1 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-mono text-xs hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    +
                  </button>
                </div>
              </div>

              <label className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 text-slate-600 dark:text-slate-400">
                <span>Max Trades</span>
                <select
                  value={params.maxTradesPerDay ?? 2}
                  onChange={(e) => {
                    const nextMax = Number(e.target.value);
                    setParams((p) => ({ ...p, maxTradesPerDay: nextMax }));
                    if (isUsingLiveBars) handleResetLiveJournal();
                  }}
                  aria-label="Maximum trades per day"
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-2.5 sm:px-2 py-1.5 sm:py-1 rounded bg-slate-50 dark:bg-[#0b0f17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono text-base sm:text-xs focus:outline-none focus:border-amber-500"
                >
                  <option value={1}>1 / day</option>
                  <option value={2}>2 / day</option>
                  <option value={3}>3 / day</option>
                  <option value={0}>Unlimited</option>
                </select>
              </label>

              <button
                type="button"
                onClick={() => setParams((p) => ({ ...p, enable2xFlip: !p.enable2xFlip }))}
                className={`min-h-[42px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  params.enable2xFlip
                    ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-500/15 dark:border-amber-400/50 dark:text-amber-300'
                    : 'bg-slate-100 border-slate-300 text-slate-700 hover:text-slate-900 dark:bg-[#0b0f17] dark:border-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                2x Flip: {params.enable2xFlip ? 'ON' : 'OFF'}
              </button>

              <button
                type="button"
                onClick={() =>
                  setParams((p) => ({ ...p, enableLastLotTsl: !(p.enableLastLotTsl !== false) }))
                }
                title="Trail last 1 lot past 1:3 Target using Profit-Lock TSL instead of exiting at 1:3"
                className={`min-h-[42px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  params.enableLastLotTsl !== false
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300'
                    : 'bg-slate-100 border-slate-300 text-slate-700 hover:text-slate-900 dark:bg-[#0b0f17] dark:border-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Last-Lot TSL: {params.enableLastLotTsl !== false ? 'ON' : 'OFF'}
              </button>

              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                className={`min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  soundEnabled
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300'
                    : 'bg-slate-100 border-slate-300 text-slate-600 hover:text-slate-900 dark:bg-[#0b0f17] dark:border-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>Sound: {soundEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() => setVoiceEnabled((v) => !v)}
                className={`min-h-[42px] sm:min-h-0 px-2.5 py-2 sm:py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  voiceEnabled && soundEnabled
                    ? 'bg-sky-50 border-sky-300 text-sky-800 dark:bg-sky-500/15 dark:border-sky-500/40 dark:text-sky-300'
                    : 'bg-slate-100 border-slate-300 text-slate-600 hover:text-slate-900 dark:bg-[#0b0f17] dark:border-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Voice: {voiceEnabled ? 'ON' : 'OFF'}
              </button>

              <button
                type="button"
                onClick={() => playCue('CE_ENTRY', voiceEnabled, 'CE Buy entry triggered')}
                className="min-h-[42px] sm:min-h-0 px-2.5 py-2 sm:py-1.5 rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 text-xs whitespace-nowrap shrink-0"
              >
                Test Entry
              </button>

              <button
                type="button"
                onClick={() =>
                  playCue('SWEEP', voiceEnabled, 'Liquidity sweep reversal alert. Flip to CE')
                }
                className="min-h-[42px] sm:min-h-0 px-2.5 py-2 sm:py-1.5 rounded-md border border-slate-300 text-amber-700 hover:bg-slate-100 dark:border-slate-700 dark:text-amber-300 dark:hover:bg-slate-800 text-xs whitespace-nowrap shrink-0"
              >
                Test Sweep
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleCsvUpload}
                className="hidden"
              />
              {customCsvName ? (
                <button
                  type="button"
                  onClick={clearCustomCsv}
                  className="col-span-2 min-h-[42px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 text-xs whitespace-nowrap shrink-0"
                >
                  Using {customCsvName} · Reset Dataset
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="col-span-2 min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 text-xs whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Load 1m CSV</span>
                </button>
              )}
            </div>
          </div>

          {csvError && (
            <p className="text-xs text-rose-600 dark:text-rose-400 mt-2">{csvError}</p>
          )}
        </section>

        {/* Top 4-Column Summary Metrics Row (2x2 compact on mobile, 4-col on desktop) */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {/* KPI 1: Nifty Spot & SMA Cloud */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-3 sm:p-4">
            <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
              <span className="truncate">{isUsingLiveBars ? 'Nifty Live Spot' : 'Nifty 50 Spot'}</span>
              <span className="shrink-0">
                {isUsingLiveBars && liveFeed
                  ? `${liveFeed.lastTickIst}`
                  : `${snapshot.currentTimeStr}`}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-1">
              <span className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {snapshot.spotClose.toFixed(2)}
              </span>
              <span
                className={`text-[11px] sm:text-xs font-medium ${
                  aboveCloud ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {aboveCloud ? 'Above SMA' : 'Below SMA'}
              </span>
            </div>
            <div className="mt-1.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
              SMA30 {snapshot.sma30.toFixed(0)} · 31 {snapshot.sma31.toFixed(0)}
            </div>
          </div>

          {/* KPI 4 placed 2nd on mobile / 4th on desktop? Keep visual desktop order, clean 2x2 on mobile */}
          {/* KPI 2: 5-Min First Red Bar (Primary Entry/Exit) & 1-Min Confirmation */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-3 sm:p-4">
            <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
              <span className="truncate">5m Red Bar (Entry/Exit)</span>
              <span className="shrink-0">{snapshot.redBar5m ? `${snapshot.redBar5m.barTime}` : 'Scanning'}</span>
            </div>
            {snapshot.redBar5m ? (
              <>
                <div className="mt-1 text-xs sm:text-sm font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-300 leading-snug">
                  H {snapshot.redBar5m.high.toFixed(0)} · M {snapshot.redBar5m.mid.toFixed(0)} · L{' '}
                  {snapshot.redBar5m.low.toFixed(0)}
                </div>
                <div className="mt-1.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                  {snapshot.redBar1m
                    ? `1m Confirm (${snapshot.redBar1m.barTime}): H ${snapshot.redBar1m.high.toFixed(0)} · M ${snapshot.redBar1m.mid.toFixed(0)} · L ${snapshot.redBar1m.low.toFixed(0)}`
                    : '1m Confirm: Pending'}
                </div>
              </>
            ) : (
              <>
                <div className="mt-1 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300">
                  Wait 5m Close &lt; Open
                </div>
                <div className="mt-1.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-500 truncate">
                  {snapshot.redBar1m
                    ? `1m Confirm (${snapshot.redBar1m.barTime}): H ${snapshot.redBar1m.high.toFixed(0)} · L ${snapshot.redBar1m.low.toFixed(0)}`
                    : '09:15 excluded (scan 09:20+)'}
                </div>
              </>
            )}
          </div>

          {/* KPI 3: ₹30–₹50 Entry-Time Strikes */}
          <div className="col-span-2 sm:col-span-1 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
              <span className="truncate">
                {params.customCeStrike || params.customPeStrike
                  ? 'Pinned Strikes'
                  : snapshot.realFnoOptionData
                  ? '₹30–₹50 Strikes (Real NSE)'
                  : !isUsingLiveBars && !isUsingLastSessionPreview
                  ? 'Demo Strikes (BS Est.)'
                  : `₹30–₹50 Strikes (${params.expiryPrefix})`}
              </span>
              <span
                className={`truncate font-medium ${
                  snapshot.realFnoOptionData
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : snapshot.optionChainSource === 'ESTIMATED_BS'
                    ? 'text-amber-600 dark:text-amber-400'
                    : ''
                }`}
              >
                {snapshot.realFnoOptionData
                  ? 'Real F&O 1m'
                  : snapshot.optionChainSource === 'FYERS_LIVE'
                  ? 'Fyers Live'
                  : snapshot.optionChainSource === 'NSE_LIVE'
                  ? `NSE · IV ${snapshot.impliedIvUsed.toFixed(1)}%`
                  : `BS Est. (VIX ${snapshot.indiaVixUsed.toFixed(1)}%)`}
              </span>
            </div>
            {snapshot.selectedStrikes ? (
              <div className="mt-1.5 space-y-1.5 tabular-nums text-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="text-emerald-700 dark:text-emerald-400 font-semibold truncate"
                      title={snapshot.selectedStrikes.ceSymbol}
                    >
                      {formatBrokerStrikeLabel(snapshot.selectedStrikes.ceSymbol)}
                    </span>
                    <CopySymbolButton text={snapshot.selectedStrikes.ceSymbol} compact />
                  </div>
                  <div className="flex items-baseline gap-1.5 shrink-0 font-mono">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      @{snapshot.selectedStrikes.lockedAtTime} ₹{snapshot.selectedStrikes.ceEntryScanLtp.toFixed(1)}
                    </span>
                    <span className="text-slate-900 dark:text-slate-100 font-semibold">
                      Now ₹{(snapshot.ceLiveLtp ?? snapshot.selectedStrikes.ceEntryScanLtp).toFixed(1)}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="text-rose-700 dark:text-rose-400 font-semibold truncate"
                      title={snapshot.selectedStrikes.peSymbol}
                    >
                      {formatBrokerStrikeLabel(snapshot.selectedStrikes.peSymbol)}
                    </span>
                    <CopySymbolButton text={snapshot.selectedStrikes.peSymbol} compact />
                  </div>
                  <div className="flex items-baseline gap-1.5 shrink-0 font-mono">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      @{snapshot.selectedStrikes.lockedAtTime} ₹{snapshot.selectedStrikes.peEntryScanLtp.toFixed(1)}
                    </span>
                    <span className="text-slate-900 dark:text-slate-100 font-semibold">
                      Now ₹{(snapshot.peLiveLtp ?? snapshot.selectedStrikes.peEntryScanLtp).toFixed(1)}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                Locks CE &amp; PE strikes once First Red Bar forms.
              </div>
            )}
          </div>

          {/* KPI 4: Session P&L & % of Capital */}
          <div className="col-span-2 sm:col-span-1 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-3 sm:p-4">
            <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
              <span>{isUsingLiveBars ? 'NSE Live Net P&L' : 'Session Net P&L'}</span>
              <span>
                {params.lots} lots × {params.lotSize} qty
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2 font-mono tabular-nums">
                <span
                  className={`text-lg sm:text-xl font-bold ${
                    netPnl >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {netPnl >= 0 ? '+' : ''}₹
                  {netPnl.toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
                <span
                  className={`text-xs sm:text-sm font-bold ${
                    sessionPnlPct >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  ({sessionPnlPct >= 0 ? '+' : ''}
                  {sessionPnlPct.toFixed(1)}% cap)
                </span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {displayedClosedTrades.length} fills
              </span>
            </div>
            <div className="mt-1.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
              {snapshot.activePosition
                ? `Open: ${snapshot.activePosition.symbol} (${snapshot.activePosition.remainingLots} lots @ ₹${snapshot.activePosition.entryPrice.toFixed(1)})`
                : `Trade Cap: ₹${sessionCapitalBasis.toLocaleString('en-IN')}`}
            </div>
          </div>
        </section>

        {/* Tab View Switcher */}
        {activeTab === 'terminal' && (
          <div className="space-y-4 sm:space-y-5">
            {/* Synchronized Terminal Capital, SL % & Target % Strip */}
            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg px-3.5 sm:px-4 py-3 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 text-xs">
              <div>
                <span className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
                  Entry Capital ({params.lots} lots)
                </span>
                <p className="mt-0.5 text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  ₹{capitalRequired.toLocaleString('en-IN')}
                  <span className="block sm:inline sm:ml-1.5 text-[11px] font-normal text-slate-500 dark:text-slate-400">
                    (100% @ ₹{refPremium.toFixed(1)})
                  </span>
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
                    Stop-Loss ({params.maxRiskPts} pts)
                  </span>
                  <div className="flex items-center gap-1">
                    {[10, 15, 20, 25].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setParams((p) => ({ ...p, maxRiskPts: preset }))}
                        className={`px-1.5 py-0.5 text-[10px] font-mono rounded border transition-colors ${
                          params.maxRiskPts === preset
                            ? 'bg-rose-100 border-rose-300 text-rose-800 dark:bg-rose-500/20 dark:border-rose-500/40 dark:text-rose-300 font-semibold'
                            : 'bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900 dark:bg-[#0b0f17] dark:border-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-sm font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                  -₹{maxSlRiskInr.toLocaleString('en-IN')}{' '}
                  <span className="text-xs font-semibold">({slRiskPct.toFixed(1)}%)</span>
                </p>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Edit SL pts:</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Edit Stop-Loss points"
                    value={slDraft}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^0-9.]/g, '');
                      setSlDraft(raw);
                      const val = Number(raw);
                      if (Number.isFinite(val) && val >= 1 && val <= 100) {
                        setParams((p) => ({ ...p, maxRiskPts: val }));
                      }
                    }}
                    onBlur={() => setSlDraft(String(params.maxRiskPts))}
                    className="w-16 min-h-[34px] sm:min-h-0 px-2 py-0.5 rounded bg-slate-50 dark:bg-[#0b0f17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono tabular-nums text-base sm:text-xs focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
              <div>
                <span className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
                  Targets T1 (1:2) + T2 (1:3)
                </span>
                <p className="mt-0.5 text-sm font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  +₹{fullTargetInr.toLocaleString('en-IN')}{' '}
                  <span className="text-xs font-semibold">(+{blendedTargetPct.toFixed(1)}%)</span>
                  <span className="block sm:inline sm:ml-1.5 text-[11px] font-normal text-slate-500 dark:text-slate-400">
                    (T1 +{t1LevelPct.toFixed(0)}% · T2 +{t2LevelPct.toFixed(0)}%)
                  </span>
                </p>
              </div>
              <div>
                <span className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
                  Capital Buffer ({params.enable2xFlip ? '2x Flip ON' : 'Std'})
                </span>
                <p className="mt-0.5 text-sm font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">
                  ₹{marginBufferInr.toLocaleString('en-IN')}
                  <button
                    type="button"
                    onClick={() => setActiveTab('guide')}
                    className="block sm:inline sm:ml-2 mt-0.5 sm:mt-0 text-[11px] font-sans font-medium underline text-sky-600 dark:text-sky-400 hover:text-sky-500"
                  >
                    Capital Planner →
                  </button>
                </p>
              </div>
            </section>

            {/* Pre-Trade Momentum Meter: ATR (14), ADX (14) & Choppiness (14) */}
            <MomentumPanel
              momentum={snapshot.momentum}
              activeTimeframe={chartTimeframe}
              onTimeframeChange={setChartTimeframe}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
              {/* Left / Primary Anchor: Spot Chart */}
              <div className="lg:col-span-8 flex flex-col gap-4 sm:gap-5">
                <SpotChart
                  candles1m={snapshot.sessionCandles}
                  candles5m={snapshot.fiveMinCandles}
                  redBar1m={snapshot.redBar1m}
                  redBar5m={snapshot.redBar5m}
                  alerts={snapshot.alerts}
                  timeframe={chartTimeframe}
                  onTimeframeChange={setChartTimeframe}
                  isDark={isDark}
                  runningBar={isUsingLiveBars ? liveFeed?.runningBar ?? null : null}
                />

                {/* High-Contrast Active Leg Card with P&L % and Target % */}
                {snapshot.activePosition && (() => {
                  const ap = snapshot.activePosition;
                  const entryBase = ap.entryPrice || 1;
                  const activeCap = Math.round(ap.entryPrice * ap.remainingLots * ap.lotSize);
                  const livePct = ((ap.currentLtp - ap.entryPrice) / entryBase) * 100;
                  const slPct = ((ap.stopLoss - ap.entryPrice) / entryBase) * 100;
                  const r1Price = ap.entryPrice + ap.riskPts;
                  const r1Pct = ((r1Price - ap.entryPrice) / entryBase) * 100;
                  const t1Pct = ((ap.target1 - ap.entryPrice) / entryBase) * 100;
                  const t2Pct = ((ap.target2 - ap.entryPrice) / entryBase) * 100;

                  return (
                    <div className="bg-slate-900 text-slate-100 dark:bg-[#192338] border-2 border-amber-500 dark:border-amber-400/80 rounded-lg p-3.5 sm:p-4 shadow-md space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
                        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                          <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-400 text-slate-950">
                            Active Leg · {ap.side}
                          </span>
                          <span
                            className={`text-sm font-bold ${
                              ap.side === 'CE' ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {formatBrokerStrikeLabel(ap.symbol)}
                          </span>
                          <span className="text-[11px] font-mono text-slate-400">
                            ({ap.symbol})
                          </span>
                          <CopySymbolButton text={ap.symbol} compact darkSurface />
                          <span className="text-[11px] sm:text-xs font-mono text-slate-300">
                            {ap.remainingLots} lots ({ap.remainingLots * ap.lotSize} qty) · In {ap.entryTime}
                          </span>
                        </div>

                        <div className="flex items-baseline gap-2 font-mono tabular-nums">
                          <span className="text-xs text-slate-300 font-sans">Open P&amp;L:</span>
                          <span
                            className={`text-base font-bold ${
                              ap.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {ap.unrealizedPnl >= 0 ? '+' : ''}₹
                            {ap.unrealizedPnl.toLocaleString('en-IN', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}{' '}
                            <span className="text-xs font-semibold">
                              ({livePct >= 0 ? '+' : ''}{livePct.toFixed(1)}%)
                            </span>
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-2.5 text-xs font-mono tabular-nums">
                        <div className="rounded-md bg-slate-800/90 dark:bg-[#0e1524] border border-slate-700/80 px-2.5 sm:px-3 py-2">
                          <div className="text-[11px] font-sans text-slate-400">Entry Price</div>
                          <div className="text-sm font-semibold text-amber-300 mt-0.5">
                            ₹{ap.entryPrice.toFixed(2)}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Cap ₹{activeCap.toLocaleString('en-IN')}
                          </div>
                        </div>

                        <div className="rounded-md bg-slate-800/90 dark:bg-[#0e1524] border border-slate-700/80 px-2.5 sm:px-3 py-2">
                          <div className="text-[11px] font-sans text-slate-400">Live LTP</div>
                          <div className="text-sm font-semibold text-white mt-0.5">
                            ₹{ap.currentLtp.toFixed(2)}
                          </div>
                          <div className={`text-[10px] font-semibold mt-0.5 ${livePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {livePct >= 0 ? '+' : ''}{livePct.toFixed(1)}% now
                          </div>
                        </div>

                        <div className="rounded-md bg-slate-800/90 dark:bg-[#0e1524] border border-slate-700/80 px-2.5 sm:px-3 py-2">
                          <div className="flex items-center justify-between gap-1 text-[11px] font-sans text-slate-400">
                            <span className="truncate">
                              {ap.tslActive
                                ? `TSL (Peak ₹${ap.peakLtp.toFixed(0)})`
                                : ap.t1Booked
                                ? 'Cost SL (Safe)'
                                : 'Stop-Loss (Edit ₹)'}
                            </span>
                            {!ap.t1Booked &&
                              !ap.tslActive &&
                              params.customSlByTrade?.[`${ap.tradeId}-${ap.entryTime}`] !== undefined && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setParams((p) => {
                                      const next = { ...(p.customSlByTrade ?? {}) };
                                      delete next[`${ap.tradeId}-${ap.entryTime}`];
                                      return { ...p, customSlByTrade: next };
                                    })
                                  }
                                  className="text-[10px] underline text-amber-300 hover:text-amber-200 shrink-0"
                                >
                                  Auto
                                </button>
                              )}
                          </div>
                          {!ap.t1Booked && !ap.tslActive ? (
                            <div className="mt-1 flex items-center gap-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                aria-label="Edit active trade stop-loss price"
                                value={activeSlDraft}
                                onChange={(e) => {
                                  const raw = e.target.value.replace(/[^0-9.]/g, '');
                                  setActiveSlDraft(raw);
                                  const val = Number(raw);
                                  if (Number.isFinite(val) && val >= 0.5 && val < ap.entryPrice) {
                                    setParams((p) => ({
                                      ...p,
                                      customSlByTrade: {
                                        ...(p.customSlByTrade ?? {}),
                                        [`${ap.tradeId}-${ap.entryTime}`]: Math.round(val * 100) / 100,
                                      },
                                    }));
                                  }
                                }}
                                onBlur={() => setActiveSlDraft(ap.stopLoss.toFixed(2))}
                                className="w-20 min-h-[30px] sm:min-h-0 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-600 text-rose-300 font-semibold text-base sm:text-xs font-mono tabular-nums focus:outline-none focus:border-amber-400"
                              />
                            </div>
                          ) : (
                            <div
                              className={`text-sm font-semibold mt-0.5 ${
                                ap.tslActive ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              ₹{ap.stopLoss.toFixed(2)}
                            </div>
                          )}
                          <div className={`text-[10px] font-semibold mt-0.5 ${slPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {slPct >= 0 ? '+' : ''}{slPct.toFixed(1)}% {slPct >= 0 ? 'locked' : 'risk'}
                          </div>
                        </div>

                        <div className="rounded-md bg-slate-800/90 dark:bg-[#0e1524] border border-slate-700/80 px-2.5 sm:px-3 py-2">
                          <div className="text-[11px] font-sans text-slate-400">1:1 Level (Info)</div>
                          <div className="text-sm font-semibold text-violet-300 mt-0.5">
                            ₹{r1Price.toFixed(2)}
                          </div>
                          <div className="text-[10px] font-semibold text-violet-300 mt-0.5">
                            +{r1Pct.toFixed(1)}% gain
                          </div>
                        </div>

                        <div className="rounded-md bg-slate-800/90 dark:bg-[#0e1524] border border-slate-700/80 px-2.5 sm:px-3 py-2">
                          <div className="text-[11px] font-sans text-slate-400">Target 1 (1:2)</div>
                          <div className="text-sm font-semibold text-sky-400 mt-0.5">
                            ₹{ap.target1.toFixed(2)}
                          </div>
                          <div className="text-[10px] font-semibold text-sky-400 mt-0.5">
                            +{t1Pct.toFixed(1)}% gain
                          </div>
                        </div>

                        <div className="rounded-md bg-slate-800/90 dark:bg-[#0e1524] border border-slate-700/80 px-2.5 sm:px-3 py-2">
                          <div className="text-[11px] font-sans text-slate-400">
                            {params.enableLastLotTsl !== false ? 'Trail Start (1:3)' : 'Target 2 (1:3)'}
                          </div>
                          <div className="text-sm font-semibold text-emerald-400 mt-0.5">
                            ₹{ap.target2.toFixed(2)}
                          </div>
                          <div className="text-[10px] font-semibold text-emerald-400 mt-0.5">
                            +{t2Pct.toFixed(1)}% gain
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Dedicated Options Premium Candlestick Charts (CE & PE with 1m/5m · Red Bar on Spot only) */}
                <OptionChart
                  selectedStrikes={snapshot.selectedStrikes}
                  ceCandles={snapshot.ceCandles}
                  peCandles={snapshot.peCandles}
                  ceFiveMinCandles={snapshot.ceFiveMinCandles}
                  peFiveMinCandles={snapshot.peFiveMinCandles}
                  ceRunningBar={snapshot.ceRunningBar}
                  peRunningBar={snapshot.peRunningBar}
                  ceLiveLtp={snapshot.ceLiveLtp}
                  peLiveLtp={snapshot.peLiveLtp}
                  activePosition={snapshot.activePosition}
                  closedTrades={displayedClosedTrades}
                  alerts={snapshot.alerts}
                  isDark={isDark}
                  realFnoOptionData={Boolean(snapshot.realFnoOptionData)}
                />
              </div>

              {/* Right Column: Live AlertManager Feed */}
              <aside className="lg:col-span-4 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg flex flex-col overflow-hidden max-h-[460px] lg:max-h-[760px]">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display truncate">
                      Scanner Alert Feed
                    </h2>
                    {!isUsingLiveBars && !isUsingLastSessionPreview && (
                      <p className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                        Demo Trial Replay (BS Estimate — Not Broker Match)
                      </p>
                    )}
                    {isUsingLastSessionPreview && lastSessionPreview && (
                      <p className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                        {lastSessionPreview.dateStr} ·{' '}
                        {snapshot.realFnoOptionData ? 'Real NSE F&O 1m' : 'BS Estimate'}
                      </p>
                    )}
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {snapshot.alerts.length} events
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800/70">
                  {snapshot.alerts.map((alert) => {
                    const titleColor =
                      alert.category === 'SWEEP'
                        ? 'text-amber-700 dark:text-amber-300'
                        : alert.category === 'SIGNAL'
                        ? alert.symbol?.endsWith('CE')
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                        : alert.category === 'TARGET'
                        ? 'text-sky-700 dark:text-sky-400'
                        : alert.category === 'LOCK'
                        ? 'text-amber-800 dark:text-amber-200'
                        : alert.category === 'EXIT'
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-slate-800 dark:text-slate-200';

                    return (
                      <div key={alert.id} className="p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className={`font-semibold ${titleColor}`}>{alert.title}</span>
                          <span className="font-mono tabular-nums text-slate-500 shrink-0">
                            {alert.timeStr} IST
                          </span>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-line">
                          {alert.detail}
                        </p>

                        {alert.symbol && (
                          <div className="space-y-1 pt-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                                  {formatBrokerStrikeLabel(alert.symbol)}
                                </span>
                                <span className="ml-1.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                  {alert.symbol}
                                </span>
                              </div>
                              <CopySymbolButton text={alert.symbol} label="Copy" compact />
                            </div>
                            {alert.secondarySymbol && (
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                                    {formatBrokerStrikeLabel(alert.secondarySymbol)}
                                  </span>
                                  <span className="ml-1.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                    {alert.secondarySymbol}
                                  </span>
                                </div>
                                <CopySymbolButton text={alert.secondarySymbol} label="Copy" compact />
                              </div>
                            )}
                          </div>
                        )}

                        {alert.entryPrice !== undefined && alert.entryPrice > 0 && (() => {
                          const e = alert.entryPrice;
                          const slP = alert.stopLoss !== undefined ? ((alert.stopLoss - e) / e) * 100 : null;
                          const t1P = alert.target1 !== undefined ? ((alert.target1 - e) / e) * 100 : null;
                          const t2P = alert.target2 !== undefined ? ((alert.target2 - e) / e) * 100 : null;
                          return (
                            <div className="pt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              <span>Entry: ₹{e.toFixed(2)}</span>
                              <span className="text-rose-600 dark:text-rose-400">
                                SL: ₹{alert.stopLoss?.toFixed(2)} {slP !== null ? `(${slP >= 0 ? '+' : ''}${slP.toFixed(0)}%)` : ''}
                              </span>
                              <span className="text-sky-600 dark:text-sky-400">
                                T1: ₹{alert.target1?.toFixed(2)} {t1P !== null ? `(+${t1P.toFixed(0)}%)` : ''}
                              </span>
                              <span className="text-emerald-600 dark:text-emerald-400">
                                T2: ₹{alert.target2?.toFixed(2)} {t2P !== null ? `(+${t2P.toFixed(0)}%)` : ''}
                              </span>
                              <span className="col-span-2 text-slate-500 dark:text-slate-400">
                                Size: {alert.lots} lots ({alert.qty} qty) · Cap ₹{Math.round(e * (alert.qty ?? 0)).toLocaleString('en-IN')}
                              </span>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              </aside>
            </div>

            {/* Compact Trade Journal Preview on Terminal */}
            <TradeJournalPanel
              trades={displayedClosedTrades}
              totalRealizedPnl={displayedRealizedPnl}
              lotSize={params.lotSize}
              isLiveMode={isUsingLiveBars}
              onResetLiveJournal={isUsingLiveBars ? handleResetLiveJournal : undefined}
            />
          </div>
        )}

        {activeTab === 'journal' && (
          <TradeJournalPanel
            trades={displayedClosedTrades}
            totalRealizedPnl={displayedRealizedPnl}
            lotSize={params.lotSize}
            isLiveMode={isUsingLiveBars}
            onResetLiveJournal={isUsingLiveBars ? handleResetLiveJournal : undefined}
          />
        )}

        {activeTab === 'backtest' && <BacktestPanel params={params} isDark={isDark} />}

        {activeTab === 'guide' && (
          <StrategyGuidePanel
            params={params}
            onUpdateMaxRiskPts={(pts) => setParams((p) => ({ ...p, maxRiskPts: pts }))}
          />
        )}

        {activeTab === 'python' && <PythonSourcePanel />}
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (< md) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0b0f17]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800/80 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-14 items-center">
          {(
            [
              { id: 'terminal', label: 'Terminal', Icon: Activity },
              { id: 'journal', label: 'Journal', Icon: BookOpen },
              { id: 'backtest', label: 'Backtest', Icon: BarChart3 },
              { id: 'guide', label: 'Capital', Icon: Wallet },
              { id: 'python', label: 'Python', Icon: Code2 },
            ] as const
          ).map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`min-h-[44px] h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'text-amber-600 dark:text-amber-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
