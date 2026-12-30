import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Link2,
  Loader2,
  LogOut,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';

export interface FyersConnectionStatus {
  connected: boolean;
  configured: boolean;
  staticIpProxyConfigured: boolean;
  tokenSource: 'SESSION' | 'ENV' | null;
  profile: {
    fyId: string;
    name: string;
    emailMasked?: string;
  } | null;
}

export interface FyersOrderPreferences {
  autoOrderEnabled: boolean;
  productType: 'INTRADAY' | 'MARGIN';
  orderType: 2 | 1; // 2 = Market, 1 = Limit
}

export interface FyersOrderLogItem {
  id: string;
  timeStr: string;
  action: 'BUY' | 'SELL' | 'SKIPPED';
  symbol: string;
  qty: number;
  status: 'PLACED' | 'ERROR' | 'SKIPPED';
  orderId?: string;
  message: string;
}

interface FyersOrderRow {
  id?: string;
  symbol?: string;
  side?: number;
  qty?: number;
  status?: number;
  tradedPrice?: number;
  limitPrice?: number;
  orderDateTime?: string;
  message?: string;
}

const FYERS_STATUS_LABELS: Record<number, string> = {
  1: 'Canceled',
  2: 'Traded',
  3: 'N/A',
  4: 'Transit',
  5: 'Rejected',
  6: 'Pending',
  7: 'Expired',
};

interface FyersConnectButtonProps {
  status: FyersConnectionStatus;
  connecting: boolean;
  onConnect: () => void;
  onFocusPanel: () => void;
}

/**
 * Minimal mobile-optimized top-bar button strictly for connecting with Fyers.
 * Play/Pause and order sync details live inside FyersSyncPanel on the main screen.
 */
export const FyersConnectButton: React.FC<FyersConnectButtonProps> = ({
  status,
  connecting,
  onConnect,
  onFocusPanel,
}) => {
  const handleClick = () => {
    if (status.connected) {
      onFocusPanel();
    } else if (!connecting) {
      onConnect();
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={connecting}
      aria-label={
        status.connected
          ? `Fyers connected (${status.profile?.fyId || 'OK'}). Jump to order sync panel.`
          : connecting
          ? 'Connecting to Fyers'
          : 'Connect with Fyers'
      }
      className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 min-h-[34px] sm:min-h-0 disabled:opacity-70 ${
        status.connected
          ? 'bg-emerald-50 border-emerald-400 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:border-emerald-500/50 dark:text-emerald-300 dark:hover:bg-emerald-500/25'
          : 'bg-sky-600 border-sky-600 text-white hover:bg-sky-500 dark:bg-sky-600 dark:border-sky-500 dark:hover:bg-sky-500'
      }`}
    >
      {connecting ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
      ) : status.connected ? (
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
      ) : (
        <Link2 className="w-3.5 h-3.5 shrink-0" />
      )}
      <span className="sm:hidden">
        {connecting ? '...' : 'Fyers'}
      </span>
      <span className="hidden sm:inline">
        {connecting
          ? 'Connecting...'
          : status.connected
          ? status.profile?.fyId || 'Fyers Connected'
          : 'Connect Fyers'}
      </span>
    </button>
  );
};

interface FyersSyncPanelProps {
  status: FyersConnectionStatus;
  onStatusChange: (status: FyersConnectionStatus) => void;
  prefs: FyersOrderPreferences;
  onPrefsChange: (prefs: FyersOrderPreferences) => void;
  orderLog: FyersOrderLogItem[];
  marketIsLive: boolean;
  feedSource?: string;
  feedAgeSec?: number | null;
  feedIsStale?: boolean;
  authError: string | null;
  onClearAuthError: () => void;
  onRetryConnect: () => void;
  connecting: boolean;
}

/**
 * Main-screen Fyers execution panel: Play/Pause auto-order sync, order type controls,
 * TrueIP status, scanner dispatch log, and live Fyers terminal order book.
 */
export const FyersSyncPanel: React.FC<FyersSyncPanelProps> = ({
  status,
  onStatusChange,
  prefs,
  onPrefsChange,
  orderLog,
  marketIsLive,
  feedSource,
  feedAgeSec,
  feedIsStale,
  authError,
  onClearAuthError,
  onRetryConnect,
  connecting,
}) => {
  const [disconnecting, setDisconnecting] = useState(false);
  const [orderBook, setOrderBook] = useState<FyersOrderRow[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [showSetupInfo, setShowSetupInfo] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [lastSyncIst, setLastSyncIst] = useState<string | null>(null);

  const callbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '';

  const fetchOrderBook = useCallback(async () => {
    if (!status.connected) return;
    setLoadingOrders(true);
    setOrdersError(null);
    try {
      const resp = await fetch('/api/fyers/orders', { credentials: 'include' });
      const json = (await resp.json()) as {
        ok?: boolean;
        orders?: FyersOrderRow[];
        error?: string;
      };
      if (!resp.ok || !json.ok) {
        setOrdersError(json.error || 'Unable to load Fyers order book.');
        return;
      }
      setOrderBook(Array.isArray(json.orders) ? json.orders.slice(0, 20) : []);
      setLastSyncIst(
        new Date().toLocaleTimeString('en-IN', {
          hour12: false,
          timeZone: 'Asia/Kolkata',
        })
      );
    } catch {
      setOrdersError('Network error while reading Fyers orders.');
    } finally {
      setLoadingOrders(false);
    }
  }, [status.connected]);

  useEffect(() => {
    if (status.connected) {
      void fetchOrderBook();
    } else {
      setOrderBook([]);
      setOrdersError(null);
    }
  }, [status.connected, fetchOrderBook, orderLog.length]);

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      await fetch('/api/fyers/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      onPrefsChange({ ...prefs, autoOrderEnabled: false });
      onStatusChange({
        ...status,
        connected: false,
        tokenSource: null,
        profile: null,
      });
      setOrderBook([]);
    } catch {
      setOrdersError('Could not disconnect cleanly. Try again.');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleCopyCallback = async () => {
    try {
      await navigator.clipboard.writeText(callbackUrl);
      setCopiedCallback(true);
      window.setTimeout(() => setCopiedCallback(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  // Disconnected state: only show a compact banner if there is an auth error to act on
  if (!status.connected) {
    if (!authError) return null;
    return (
      <section
        id="fyers-sync-panel"
        className="bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-700/60 rounded-lg px-3.5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs"
      >
        <div className="flex items-start gap-2 text-rose-800 dark:text-rose-200 min-w-0">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <p className="font-medium break-words">{authError}</p>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-rose-700/90 dark:text-rose-300/90">
              <span className="font-mono break-all">Redirect: {callbackUrl}</span>
              <button
                type="button"
                onClick={handleCopyCallback}
                className="underline font-semibold shrink-0"
              >
                {copiedCallback ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={connecting}
            onClick={onRetryConnect}
            className="px-3 py-1.5 rounded-md bg-sky-600 text-white font-semibold hover:bg-sky-500 disabled:opacity-60 whitespace-nowrap"
          >
            {connecting ? 'Connecting...' : 'Retry Fyers'}
          </button>
          <button
            type="button"
            onClick={onClearAuthError}
            aria-label="Dismiss Fyers login message"
            className="p-1.5 rounded-md text-rose-700 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      id="fyers-sync-panel"
      className="bg-white dark:bg-[#111827] border border-emerald-300 dark:border-emerald-700/60 rounded-lg p-3 sm:p-4 space-y-3"
    >
      {/* Top Row: Connected Profile + Play/Pause Auto-Order + Disconnect */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400 font-display uppercase tracking-wide">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              Fyers Connected
            </span>
            <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
            <span className="font-mono text-slate-900 dark:text-slate-100 font-semibold">
              {status.profile?.fyId || 'FYERS'}
            </span>
            {status.profile?.name && status.profile.name !== status.profile.fyId && (
              <span className="text-slate-600 dark:text-slate-400 truncate">
                ({status.profile.name})
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
            <span>
              Auto-order:{' '}
              <strong
                className={
                  prefs.autoOrderEnabled
                    ? marketIsLive
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-300'
                    : 'text-slate-700 dark:text-slate-300'
                }
              >
                {prefs.autoOrderEnabled
                  ? marketIsLive
                    ? 'RUNNING (LIVE 5m triggers)'
                    : 'ARMED (waiting for 09:15–15:30 IST)'
                  : 'PAUSED (observe only)'}
              </strong>
            </span>
            <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
            <span>
              TrueIP:{' '}
              <strong
                className={
                  status.staticIpProxyConfigured
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-300'
                }
              >
                {status.staticIpProxyConfigured ? 'Active' : 'Direct IP'}
              </strong>
            </span>
            <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
            <span>
              Feed:{' '}
              <strong
                className={
                  feedIsStale
                    ? 'text-rose-700 dark:text-rose-400'
                    : feedSource === 'FYERS_LIVE'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-300'
                }
              >
                {feedIsStale
                  ? `STALE${typeof feedAgeSec === 'number' ? ` (${feedAgeSec}s)` : ''} · Blocked`
                  : `${feedSource || 'Waiting'}${typeof feedAgeSec === 'number' ? ` · ${feedAgeSec}s ago` : ''}`}
              </strong>
            </span>
          </div>
        </div>

        {/* Thumb-friendly Play / Pause + Disconnect */}
        <div className="flex items-center gap-2 w-full md:w-auto">
          <button
            type="button"
            onClick={() =>
              onPrefsChange({ ...prefs, autoOrderEnabled: !prefs.autoOrderEnabled })
            }
            className={`flex-1 md:flex-initial min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              prefs.autoOrderEnabled
                ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                : 'bg-emerald-600 text-white hover:bg-emerald-500'
            }`}
          >
            {prefs.autoOrderEnabled ? (
              <>
                <Pause className="w-4 h-4 fill-current shrink-0" />
                <span>Pause Orders</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>Play Auto-Order</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={disconnecting}
            onClick={handleDisconnect}
            className="min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 dark:hover:bg-rose-500/10 dark:hover:border-rose-500/40 dark:hover:text-rose-300 text-xs font-medium whitespace-nowrap disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>{disconnecting ? '...' : 'Disconnect'}</span>
          </button>
        </div>
      </div>

      {/* Order Settings Row (Compact 2-col on mobile) */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-4 pt-2 border-t border-slate-200/80 dark:border-slate-800/80 text-xs">
        <label className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 text-slate-600 dark:text-slate-400">
          <span>Product</span>
          <select
            value={prefs.productType}
            onChange={(e) =>
              onPrefsChange({
                ...prefs,
                productType: e.target.value === 'MARGIN' ? 'MARGIN' : 'INTRADAY',
              })
            }
            className="w-full sm:w-auto min-h-[38px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 rounded bg-slate-50 dark:bg-[#0b0f17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono text-xs"
          >
            <option value="INTRADAY">INTRADAY (MIS)</option>
            <option value="MARGIN">MARGIN (NRML)</option>
          </select>
        </label>

        <label className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 text-slate-600 dark:text-slate-400">
          <span>Order Type</span>
          <select
            value={prefs.orderType}
            onChange={(e) =>
              onPrefsChange({
                ...prefs,
                orderType: Number(e.target.value) === 1 ? 1 : 2,
              })
            }
            className="w-full sm:w-auto min-h-[38px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 rounded bg-slate-50 dark:bg-[#0b0f17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono text-xs"
          >
            <option value={2}>MARKET</option>
            <option value={1}>LIMIT (Trigger LTP)</option>
          </select>
        </label>

        <button
          type="button"
          onClick={() => setShowSetupInfo((v) => !v)}
          className="col-span-2 sm:col-span-1 sm:ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 justify-start sm:justify-end"
        >
          <span>Redirect URL &amp; TrueIP info</span>
          {showSetupInfo ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {showSetupInfo && (
        <div className="rounded-md bg-slate-50 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 px-3 py-2.5 text-[11px] space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Fyers Redirect URL
            </span>
            <button
              type="button"
              onClick={handleCopyCallback}
              className="text-sky-700 dark:text-sky-400 font-semibold hover:underline"
            >
              {copiedCallback ? 'Copied!' : 'Copy'}
            </button>
          </div>
          <div className="font-mono break-all text-slate-700 dark:text-slate-300">
            {callbackUrl}
          </div>
          <p className="text-slate-500 dark:text-slate-400">
            Set <code className="font-mono">FYERS_PROXY_URL</code> in server secrets to route
            orders via your TrueIP static IP proxy and whitelist that IP inside Fyers.
          </p>
        </div>
      )}

      {/* Order Sync Details Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
        {/* Left: Scanner Trigger Dispatch Log */}
        <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b0f17] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Scanner Order Dispatch ({orderLog.length})
            </h3>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              5m Live Only
            </span>
          </div>
          {orderLog.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 py-1">
              {prefs.autoOrderEnabled
                ? 'Listening for the next live 5-minute entry or matching exit signal.'
                : 'Press Play Auto-Order above to push live 5-minute entries & exits to Fyers.'}
            </p>
          ) : (
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {orderLog.slice(0, 15).map((item) => (
                <div
                  key={item.id}
                  className="text-[11px] border-b border-slate-200/70 dark:border-slate-800/80 pb-1.5 last:border-b-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                      <span
                        className={
                          item.status === 'PLACED'
                            ? 'text-emerald-700 dark:text-emerald-400 mr-1.5'
                            : item.status === 'SKIPPED'
                            ? 'text-amber-700 dark:text-amber-300 mr-1.5'
                            : 'text-rose-700 dark:text-rose-400 mr-1.5'
                        }
                      >
                        {item.action}
                      </span>
                      {item.symbol} × {item.qty}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 shrink-0">
                      {item.timeStr}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 truncate">
                    {item.orderId ? `ID ${item.orderId} · ` : ''}
                    {item.message}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Fyers Live Terminal Order Book */}
        <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b0f17] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Fyers Order Sync ({orderBook.length})
              {lastSyncIst && (
                <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-500">
                  {lastSyncIst}
                </span>
              )}
            </h3>
            <button
              type="button"
              disabled={loadingOrders}
              onClick={() => void fetchOrderBook()}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:underline disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loadingOrders ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          </div>
          {ordersError ? (
            <p className="text-[11px] text-rose-700 dark:text-rose-400 py-1">{ordersError}</p>
          ) : orderBook.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 py-1">
              {loadingOrders ? 'Syncing Fyers order book...' : 'No orders on Fyers terminal today.'}
            </p>
          ) : (
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {orderBook.map((o, i) => {
                const statusLabel = FYERS_STATUS_LABELS[o.status ?? 0] ?? 'Unknown';
                const statusColor =
                  o.status === 2
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : o.status === 5
                    ? 'text-rose-700 dark:text-rose-400'
                    : o.status === 1 || o.status === 7
                    ? 'text-slate-500 dark:text-slate-400'
                    : 'text-amber-700 dark:text-amber-300';
                const price = o.tradedPrice && o.tradedPrice > 0 ? o.tradedPrice : o.limitPrice;
                return (
                  <div
                    key={o.id ?? `${o.symbol}-${i}`}
                    className="text-[11px] border-b border-slate-200/70 dark:border-slate-800/80 pb-1.5 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-slate-900 dark:text-slate-100 truncate">
                        <span className="font-semibold mr-1">
                          {o.side === 1 ? 'BUY' : 'SELL'}
                        </span>
                        {(o.symbol ?? '').replace(/^NSE:/, '')} × {o.qty}
                      </span>
                      <span className={`font-semibold shrink-0 ${statusColor}`}>
                        {statusLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                      <span className="truncate">
                        {o.id ? `#${o.id}` : ''}
                        {price && price > 0 ? ` · ₹${Number(price).toFixed(2)}` : ''}
                        {o.message ? ` · ${o.message}` : ''}
                      </span>
                      {o.orderDateTime && <span className="font-mono shrink-0">{o.orderDateTime}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
