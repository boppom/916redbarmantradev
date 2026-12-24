"""
================================================================================
NIFTY 50 — "9:16 RED BAR MANTRA" ALGORITHMIC OPTIONS SCANNER
================================================================================
Author      : Senior Quantitative Python Developer (NSE Index Derivatives)
Description : Production-ready, modular scanner implementing the 9:16 Red Bar
              Mantra options-buying system with decoupled DataProvider adapters.
Modes       : 1) TrialDataProvider  -> Realistic 09:15-09:45 IST simulation +
                                       optional CSV / yfinance loader.
              2) FyersDataProvider  -> Ready-to-wire Fyers API v3 REST +
                                       FyersDataSocket WebSocket adapter.
================================================================================
"""

from __future__ import annotations

import csv
import logging
import math
import os
import platform
import subprocess
import sys
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import requests

# Optional Fyers API v3 import (required only when switching to LIVE mode)
try:
    from fyers_apiv3 import fyersModel
    from fyers_apiv3.FyersWebsocket import data_ws
except ImportError:
    fyersModel = None
    data_ws = None


# ------------------------------------------------------------------------------
# LOGGING CONFIGURATION
# ------------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("Nifty916Scanner")


# ------------------------------------------------------------------------------
# NSE IST MARKET CLOCK & CURRENT WEEK EXPIRY HELPERS
# ------------------------------------------------------------------------------
IST_TZ = ZoneInfo("Asia/Kolkata")


def get_current_week_nifty_expiry() -> str:
    """
    Compute current week's NSE Nifty 50 Tuesday expiry prefix in IST.
    - Weekly Tuesday: NIFTY<YY><M><DD> (e.g. NIFTY26D15)
    - Monthly last Tuesday: NIFTY<YY><MMM> (e.g. NIFTY26DEC)
    """
    now_ist = datetime.now(IST_TZ)
    days_to_tue = (1 - now_ist.weekday() + 7) % 7  # Python weekday: Mon=0, Tue=1
    if days_to_tue == 0 and (now_ist.hour > 15 or (now_ist.hour == 15 and now_ist.minute > 30)):
        days_to_tue = 7
    exp_dt = now_ist + timedelta(days=days_to_tue)
    is_monthly = (exp_dt + timedelta(days=7)).month != exp_dt.month

    yy = exp_dt.strftime("%y")
    if is_monthly:
        return f"NIFTY{yy}{exp_dt.strftime('%b').upper()}"
    month_codes = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "O", "N", "D"]
    return f"NIFTY{yy}{month_codes[exp_dt.month - 1]}{exp_dt.strftime('%d')}"


def is_nse_market_live() -> bool:
    """Return True if NSE Cash/F&O is currently open (Mon–Fri, 09:15–15:30 IST)."""
    now_ist = datetime.now(IST_TZ)
    if now_ist.weekday() >= 5:
        return False
    mins = now_ist.hour * 60 + now_ist.minute
    return (9 * 60 + 15) <= mins <= (15 * 60 + 30)


# ------------------------------------------------------------------------------
# DATA MODELS & CONFIGURATION
# ------------------------------------------------------------------------------
@dataclass
class StrategyConfig:
    spot_symbol: str = "NSE:NIFTY50-INDEX"
    expiry_prefix: str = field(default_factory=get_current_week_nifty_expiry)
    lot_size: int = 65                       # Default Nifty 50 lot size (configurable)
    lots: int = 3                            # Default 3 lots for partial profit booking
    target_premium: float = 40.0             # Midpoint of ₹30–₹50 band
    min_premium: float = 30.0                # Strictly above ₹30
    max_premium: float = 50.0                # Strictly below ₹50
    max_risk_pts: float = 15.0               # Max SL risk points on option premium (15–20 pts)
    enable_2x_flip: bool = False             # Double lots on Liquidity Sweep reversal flip
    enable_last_lot_tsl: bool = True         # Trail last 1 lot past 1:3 RR with Profit-Lock TSL
    journal_csv_path: str = "trial_trades.csv"
    telegram_bot_token: str = ""             # Optional Telegram Bot Token
    telegram_chat_id: str = ""               # Optional Telegram Chat ID
    enable_sound_alert: bool = True          # Terminal bell / OS desktop notification


@dataclass
class RedBarReference:
    timeframe: str
    bar_time: str
    open: float
    high: float
    low: float
    close: float
    mid: float


@dataclass
class SelectedStrikes:
    ce_symbol: str
    ce_strike: int
    ce_entry_scan_ltp: float
    pe_symbol: str
    pe_strike: int
    pe_entry_scan_ltp: float
    locked_at_time: str


@dataclass
class ActivePosition:
    trade_id: int
    side: str                   # "CE" or "PE"
    symbol: str
    entry_time: str
    entry_price: float
    stop_loss: float
    target_1: float             # 1:2 RR
    target_2: float             # 1:3 RR
    lots: int
    lot_size: int
    remaining_lots: int
    reason: str
    t1_booked: bool = False
    tsl_active: bool = False
    peak_ltp: float = 0.0
    risk_pts: float = 15.0
    realized_pnl: float = 0.0
    is_open: bool = True


# ------------------------------------------------------------------------------
# 1. ABSTRACT DATA PROVIDER INTERFACE
# ------------------------------------------------------------------------------
class DataProvider(ABC):
    """
    Decoupled Market Data Abstraction Layer.
    Strategy916Scanner relies exclusively on this interface so TrialDataProvider
    can be swapped with FyersDataProvider without altering strategy logic.
    """

    @abstractmethod
    def get_spot_candles(self, symbol: str, timeframe: str = "1") -> pd.DataFrame:
        """
        Return OHLCV DataFrame sorted ascending by timestamp with columns:
        ['timestamp', 'time_str', 'open', 'high', 'low', 'close', 'volume', 'is_closed']
        """
        raise NotImplementedError

    @abstractmethod
    def get_option_chain(self, symbol: str) -> pd.DataFrame:
        """
        Return current weekly expiry Nifty option chain DataFrame with columns:
        ['symbol', 'strike', 'option_type', 'ltp', 'delta']
        """
        raise NotImplementedError

    @abstractmethod
    def get_option_ltp(self, strike_symbol: str) -> float:
        """Return latest Last Traded Price (LTP) for a specific option contract."""
        raise NotImplementedError


# ------------------------------------------------------------------------------
# 2. TRIAL / PAPER-TRADING DATA PROVIDER (09:15–09:45 IST + CSV / YFINANCE)
# ------------------------------------------------------------------------------
class TrialDataProvider(DataProvider):
    """
    Simulates live 1-minute NSE Nifty 50 spot ticks/candles starting at 09:15 IST
    (plus 35 prior-session warm-up candles so SMA-30 & SMA-31 are live at open)
    and models a realistic weekly Option Chain around Nifty spot.

    Also supports loading a custom historical 1-minute CSV file if provided.
    """

    def __init__(
        self,
        expiry_prefix: str = "NIFTY26DEC",
        csv_path: Optional[str] = None,
        use_yfinance: bool = False,
        india_vix: float = 13.5,
    ) -> None:
        self.expiry_prefix = expiry_prefix
        self.csv_path = csv_path
        self.use_yfinance = use_yfinance
        self.india_vix = india_vix

        self._full_1m_data: pd.DataFrame = self._load_or_build_dataset()
        self._cursor_idx: int = self._find_session_start_index()
        self._option_bars_history: Dict[str, List[Dict[str, float]]] = {}

    def _find_session_start_index(self) -> int:
        """Start streaming from the 09:15 IST bar (keeping prior bars as SMA warm-up)."""
        matches = self._full_1m_data.index[
            self._full_1m_data["time_str"] == "09:15"
        ].tolist()
        return matches[0] if matches else 0

    def has_next_candle(self) -> bool:
        return self._cursor_idx < len(self._full_1m_data)

    def advance_candle(self) -> Optional[pd.Series]:
        """Advance simulation clock by one closed 1-minute candle."""
        if not self.has_next_candle():
            return None
        row = self._full_1m_data.iloc[self._cursor_idx]
        self._update_option_history(row)
        self._cursor_idx += 1
        return row

    def _load_or_build_dataset(self) -> pd.DataFrame:
        if self.csv_path and os.path.exists(self.csv_path):
            df = pd.read_csv(self.csv_path)
            required = {"timestamp", "open", "high", "low", "close"}
            if not required.issubset(set(df.columns)):
                raise ValueError(f"CSV must contain columns: {required}")
            df["timestamp"] = pd.to_datetime(df["timestamp"])
            df["time_str"] = df["timestamp"].dt.strftime("%H:%M")
            df["volume"] = df.get("volume", 100000)
            df["is_closed"] = True
            return df.sort_values("timestamp").reset_index(drop=True)

        if self.use_yfinance:
            try:
                import yfinance as yf

                yf_df = yf.download("^NSEI", period="2d", interval="1m", progress=False)
                if not yf_df.empty:
                    yf_df = yf_df.reset_index()
                    col_time = "Datetime" if "Datetime" in yf_df.columns else "Date"
                    yf_df.rename(
                        columns={
                            col_time: "timestamp",
                            "Open": "open",
                            "High": "high",
                            "Low": "low",
                            "Close": "close",
                            "Volume": "volume",
                        },
                        inplace=True,
                    )
                    yf_df["timestamp"] = pd.to_datetime(yf_df["timestamp"])
                    yf_df["time_str"] = yf_df["timestamp"].dt.strftime("%H:%M")
                    yf_df["is_closed"] = True
                    return yf_df[
                        ["timestamp", "time_str", "open", "high", "low", "close", "volume", "is_closed"]
                    ].reset_index(drop=True)
            except Exception as exc:
                logger.warning(f"yfinance fallback failed ({exc}); using built-in dataset.")

        return self._build_builtin_simulation_dataset()

    @staticmethod
    def _build_builtin_simulation_dataset() -> pd.DataFrame:
        """
        Built-in realistic 1-minute Nifty 50 dataset:
          - 35 warm-up bars (Prev Day 14:55 to 15:29 IST) for SMA 30 & SMA 31
          - Today's live session (09:15 to 09:45 IST):
              * 09:15 -> Opening volatile red bar (MUST BE IGNORED)
              * 09:16 -> Green bar (keep scanning)
              * 09:17 -> FIRST RED BAR LOCKED (High: 25954, Low: 25916, Mid: 25935)
              * 09:18-09:20 -> Inside box consolidation
              * 09:21 -> Close 25908.5 < 25916 -> PE BUY SIGNAL
              * 09:22-09:24 -> Dip to 25902, 5-min First Red Bar forms (09:20-09:24)
              * 09:25 -> Sharp reversal close 25941.0 > 25935 (Mid) -> LIQUIDITY SWEEP REVERSAL!
              * 09:27 -> Breakout close 25962.0 > 25954 (High) -> CE BUY SIGNAL
              * 09:28-09:45 -> Strong trend continuation above SMA 30/31 hitting T1 & T2
        """
        rows = []

        # 35 prior-session warm-up candles around 25910–25930
        prev_base = datetime(2026, 12, 10, 14, 55)
        np.random.seed(916)
        price = 25905.0
        for i in range(35):
            ts = prev_base + timedelta(minutes=i)
            delta = float(np.round(np.sin(i * 0.35) * 3.5 + 0.45, 2))
            o = round(price, 2)
            c = round(price + delta, 2)
            h = round(max(o, c) + 4.5, 2)
            l = round(min(o, c) - 4.0, 2)
            rows.append((ts, ts.strftime("%H:%M"), o, h, l, c, 95000 + i * 400, True))
            price = c

        # Today's 09:15 to 09:45 IST (31 candles)
        session_bars = [
            ("09:15", 25920.0, 25965.0, 25895.0, 25910.0, 245000),  # Ignored 09:15 opening noise
            ("09:16", 25912.0, 25942.0, 25905.0, 25938.0, 182000),  # Green candle
            ("09:17", 25939.0, 25954.0, 25916.0, 25922.0, 174000),  # FIRST RED BAR (H:25954 L:25916 Mid:25935)
            ("09:18", 25922.5, 25936.0, 25917.5, 25929.0, 132000),  # Inside box
            ("09:19", 25929.0, 25944.0, 25921.0, 25932.0, 128000),  # Inside box
            ("09:20", 25932.0, 25948.0, 25920.0, 25924.0, 141000),  # Inside box (5m bar starts)
            ("09:21", 25923.5, 25926.0, 25905.0, 25908.5, 198000),  # BREAKDOWN < 25916 -> PE BUY
            ("09:22", 25908.5, 25914.0, 25899.0, 25904.0, 186000),  # Follow-through dip
            ("09:23", 25904.0, 25915.0, 25901.5, 25912.0, 165000),  # Absorption wick
            ("09:24", 25912.0, 25928.0, 25910.0, 25922.0, 158000),  # 5m 09:20-09:24 closes RED (H:25948 L:25899)
            ("09:25", 25922.5, 25944.0, 25921.0, 25941.0, 212000),  # LIQUIDITY SWEEP: Closes > Mid (25935)!
            ("09:26", 25941.0, 25953.0, 25936.0, 25951.5, 179000),  # Testing Red Bar High
            ("09:27", 25951.5, 25967.0, 25949.0, 25962.0, 226000),  # BREAKOUT > 25954 -> CE BUY
            ("09:28", 25962.0, 25974.0, 25957.0, 25970.5, 194000),  # Above SMA 30/31 cloud
            ("09:29", 25970.5, 25982.0, 25965.0, 25978.0, 181000),  # Momentum continuation
            ("09:30", 25978.0, 25989.0, 25972.0, 25984.5, 175000),
            ("09:31", 25984.5, 25995.0, 25979.0, 25991.0, 169000),
            ("09:32", 25991.0, 25998.0, 25983.0, 25986.0, 152000),  # Shallow pullback holding SMA
            ("09:33", 25986.0, 26002.0, 25984.5, 25999.0, 177000),
            ("09:34", 25999.0, 26014.0, 25996.0, 26010.5, 204000),
            ("09:35", 26010.5, 26022.0, 26005.0, 26018.0, 191000),  # T1 (1:2 RR) achieved on CE
            ("09:36", 26018.0, 26026.0, 26011.0, 26023.0, 168000),
            ("09:37", 26023.0, 26034.0, 26019.0, 26031.5, 184000),
            ("09:38", 26031.5, 26045.0, 26028.0, 26041.0, 210000),
            ("09:39", 26041.0, 26052.0, 26037.0, 26048.5, 198000),  # T2 (1:3 RR) achieved on CE
            ("09:40", 26048.5, 26056.0, 26041.0, 26044.0, 156000),
            ("09:41", 26044.0, 26051.0, 26038.0, 26047.0, 144000),
            ("09:42", 26047.0, 26055.0, 26042.0, 26052.0, 149000),
            ("09:43", 26052.0, 26059.0, 26046.0, 26055.5, 151000),
            ("09:44", 26055.5, 26063.0, 26049.0, 26058.0, 162000),
            ("09:45", 26058.0, 26065.0, 26051.0, 26060.5, 155000),
        ]

        today_base = datetime(2026, 12, 11, 9, 15)
        for idx, (t_str, o, h, l, c, vol) in enumerate(session_bars):
            ts = today_base + timedelta(minutes=idx)
            rows.append((ts, t_str, o, h, l, c, vol, True))

        return pd.DataFrame(
            rows,
            columns=["timestamp", "time_str", "open", "high", "low", "close", "volume", "is_closed"],
        )

    def get_spot_candles(self, symbol: str, timeframe: str = "1") -> pd.DataFrame:
        visible = self._full_1m_data.iloc[: self._cursor_idx].copy()
        if timeframe == "1":
            return visible
        if timeframe == "5":
            # Aggregate closed 1-minute candles into 5-minute OHLC bars
            if visible.empty:
                return visible
            df = visible.set_index("timestamp")
            agg = (
                df.resample("5min", label="left", closed="left")
                .agg(
                    {
                        "open": "first",
                        "high": "max",
                        "low": "min",
                        "close": "last",
                        "volume": "sum",
                        "is_closed": "count",
                    }
                )
                .dropna()
                .reset_index()
            )
            agg["time_str"] = agg["timestamp"].dt.strftime("%H:%M")
            agg["is_closed"] = agg["is_closed"] >= 5
            return agg[
                ["timestamp", "time_str", "open", "high", "low", "close", "volume", "is_closed"]
            ]
        raise ValueError(f"Unsupported timeframe: {timeframe}")

    @staticmethod
    def _remaining_trading_days_to_expiry(time_str: str = "09:30") -> float:
        now_ist = datetime.now(IST_TZ)
        wd = now_ist.weekday()  # Mon=0, Tue=1..Sun=6
        try:
            hh, mm = [int(x) for x in time_str.split(":")[:2]]
        except Exception:
            hh, mm = now_ist.hour, now_ist.minute
        mins_of_day = hh * 60 + mm
        market_open, market_close = 9 * 60 + 15, 15 * 60 + 30
        session_mins = float(market_close - market_open)

        days_to_tue = (1 - wd + 7) % 7
        if days_to_tue == 0 and mins_of_day >= market_close:
            days_to_tue = 7

        rem_days = 0.0
        if wd <= 4:
            if mins_of_day <= market_open:
                rem_days += 1.0
            elif mins_of_day < market_close:
                rem_days += (market_close - mins_of_day) / session_mins

        for offset in range(1, days_to_tue + 1):
            if (wd + offset) % 7 <= 4:
                rem_days += 1.0

        return max(0.025, round(rem_days, 3))

    @staticmethod
    def _bs_price_delta(
        spot: float,
        strike: int,
        opt_type: str,
        remaining_days: float,
        india_vix: float,
    ) -> Tuple[float, float]:
        t_years = max(0.025, remaining_days) / 252.0
        sqrt_t = math.sqrt(t_years)
        base_iv = max(0.05, min(0.80, india_vix / 100.0))
        rel_dist = abs(spot - strike) / max(1.0, spot)
        sigma = base_iv * (1.0 + min(0.22, rel_dist * 6.5))

        d1 = (math.log(spot / strike) + 0.5 * sigma * sigma * t_years) / (sigma * sqrt_t)
        d2 = d1 - sigma * sqrt_t
        cdf = lambda z: 0.5 * (1.0 + math.erf(z / math.sqrt(2.0)))

        if opt_type == "CE":
            price = spot * cdf(d1) - strike * cdf(d2)
            delta = cdf(d1)
        else:
            price = strike * cdf(-d2) - spot * cdf(-d1)
            delta = cdf(d1) - 1.0
        return round(float(max(0.5, price)), 2), round(float(delta), 2)

    def _synthetic_option_ltp(
        self, spot: float, strike: int, opt_type: str, time_str: str = "09:30"
    ) -> float:
        """
        DTE-aware Black-Scholes option pricing calibrated with India VIX
        and remaining trading hours until Tuesday 15:30 IST expiry.
        """
        dte_days = self._remaining_trading_days_to_expiry(time_str)
        price, _ = self._bs_price_delta(spot, strike, opt_type, dte_days, self.india_vix)
        return price

    def _update_option_history(self, spot_row: pd.Series) -> None:
        base_strike = int(round(spot_row["close"] / 50.0) * 50)
        t_str = str(spot_row["time_str"])
        for strike in range(base_strike - 400, base_strike + 450, 50):
            for opt_type in ("CE", "PE"):
                sym = f"{self.expiry_prefix}{strike}{opt_type}"
                o_ltp = self._synthetic_option_ltp(spot_row["open"], strike, opt_type, t_str)
                h_ltp = max(
                    self._synthetic_option_ltp(spot_row["high"], strike, opt_type, t_str),
                    self._synthetic_option_ltp(spot_row["low"], strike, opt_type, t_str),
                )
                l_ltp = min(
                    self._synthetic_option_ltp(spot_row["high"], strike, opt_type, t_str),
                    self._synthetic_option_ltp(spot_row["low"], strike, opt_type, t_str),
                )
                c_ltp = self._synthetic_option_ltp(spot_row["close"], strike, opt_type, t_str)
                self._option_bars_history.setdefault(sym, []).append(
                    {
                        "time_str": t_str,
                        "open": o_ltp,
                        "high": h_ltp,
                        "low": l_ltp,
                        "close": c_ltp,
                    }
                )

    def get_option_bar_low(self, strike_symbol: str) -> Optional[float]:
        bars = self._option_bars_history.get(strike_symbol, [])
        return bars[-1]["low"] if bars else None

    def get_option_bar_history(self, strike_symbol: str) -> List[Dict[str, object]]:
        return list(self._option_bars_history.get(strike_symbol, []))

    def get_option_chain(self, symbol: str) -> pd.DataFrame:
        candles = self.get_spot_candles(symbol, "1")
        if candles.empty:
            return pd.DataFrame(columns=["symbol", "strike", "option_type", "ltp", "delta"])
        spot = float(candles.iloc[-1]["close"])
        t_str = str(candles.iloc[-1]["time_str"])
        dte_days = self._remaining_trading_days_to_expiry(t_str)
        atm = int(round(spot / 50.0) * 50)
        chain_rows = []
        for strike in range(atm - 400, atm + 450, 50):
            for opt_type in ("CE", "PE"):
                sym = f"{self.expiry_prefix}{strike}{opt_type}"
                ltp, delta = self._bs_price_delta(spot, strike, opt_type, dte_days, self.india_vix)
                chain_rows.append(
                    {
                        "symbol": sym,
                        "strike": strike,
                        "option_type": opt_type,
                        "ltp": ltp,
                        "delta": delta,
                    }
                )
        return pd.DataFrame(chain_rows)

    def get_option_ltp(self, strike_symbol: str) -> float:
        candles = self.get_spot_candles("NSE:NIFTY50-INDEX", "1")
        if candles.empty:
            return 0.0
        spot = float(candles.iloc[-1]["close"])
        t_str = str(candles.iloc[-1]["time_str"])
        opt_type = "CE" if strike_symbol.endswith("CE") else "PE"
        digits = "".join(ch for ch in strike_symbol[len(self.expiry_prefix):] if ch.isdigit())
        strike = int(digits)
        return self._synthetic_option_ltp(spot, strike, opt_type, t_str)


# ------------------------------------------------------------------------------
# 3. FYERS API v3 DATA PROVIDER (SKELETON FOR LIVE DEPLOYMENT)
# ------------------------------------------------------------------------------
class FyersDataProvider(DataProvider):
    """
    Production skeleton for Fyers API v3 (REST + FyersDataSocket WebSocket).
    Fill in your `client_id` and `access_token` at the bottom of this script
    when switching from Trial Mode to Live NSE execution.
    """

    def __init__(self, client_id: str, access_token: str, expiry_prefix: str = "NIFTY26DEC") -> None:
        if fyersModel is None:
            raise ImportError(
                "fyers-apiv3 is not installed. Run `pip install fyers-apiv3` to enable Live Mode."
            )
        self.client_id = client_id
        self.access_token = access_token
        self.expiry_prefix = expiry_prefix

        # 1. Initialize Fyers REST Client
        self.fyers = fyersModel.FyersModel(
            client_id=self.client_id,
            token=self.access_token,
            is_async=False,
            log_path="",
        )
        self._live_ltp_cache: Dict[str, float] = {}
        self._ws_client = None

    def start_websocket(self, symbols: List[str]) -> None:
        """
        Connect to FyersDataSocket for zero-latency tick updates on Nifty Spot
        and the selected ~₹40 CE/PE contracts.
        """
        def on_message(message: dict) -> None:
            sym = message.get("symbol")
            ltp = message.get("ltp")
            if sym and ltp is not None:
                self._live_ltp_cache[sym] = float(ltp)

        def on_error(message: dict) -> None:
            logger.error(f"Fyers WebSocket error: {message}")

        def on_close(message: dict) -> None:
            logger.warning(f"Fyers WebSocket closed: {message}")

        def on_open() -> None:
            self._ws_client.subscribe(symbols=symbols, data_type="SymbolUpdate")
            self._ws_client.keep_running()

        self._ws_client = data_ws.FyersDataSocket(
            access_token=f"{self.client_id}:{self.access_token}",
            log_path="",
            litemode=False,
            write_to_file=False,
            reconnect=True,
            on_connect=on_open,
            on_close=on_close,
            on_error=on_error,
            on_message=on_message,
        )
        self._ws_client.connect()

    def get_spot_candles(self, symbol: str, timeframe: str = "1") -> pd.DataFrame:
        """
        Fetch intraday 1-min or 5-min closed candles via Fyers History API v3.
        Includes previous trading day so SMA-30 / SMA-31 warm up cleanly at 09:15.
        """
        now_dt = datetime.now()
        from_dt = (now_dt - timedelta(days=3)).strftime("%Y-%m-%d")
        to_dt = now_dt.strftime("%Y-%m-%d")

        payload = {
            "symbol": symbol,
            "resolution": timeframe,
            "date_format": "1",
            "range_from": from_dt,
            "range_to": to_dt,
            "cont_flag": "1",
        }
        resp = self.fyers.history(data=payload)
        if resp.get("s") != "ok":
            raise RuntimeError(f"Fyers history API error: {resp}")

        raw_candles = resp.get("candles", [])
        df = pd.DataFrame(
            raw_candles,
            columns=["epoch", "open", "high", "low", "close", "volume"],
        )
        df["timestamp"] = pd.to_datetime(df["epoch"], unit="s", utc=True).dt.tz_convert("Asia/Kolkata")
        df["time_str"] = df["timestamp"].dt.strftime("%H:%M")

        # Mark only completed candles as closed (strictly prevent running-bar signals)
        current_minute = pd.Timestamp.now(tz="Asia/Kolkata").floor("min")
        df["is_closed"] = df["timestamp"] < current_minute
        return df[["timestamp", "time_str", "open", "high", "low", "close", "volume", "is_closed"]]

    def get_option_chain(self, symbol: str) -> pd.DataFrame:
        """Fetch live Nifty weekly Option Chain via Fyers v3 optionchain endpoint."""
        resp = self.fyers.optionchain(data={"symbol": symbol, "strikecount": 12, "timestamp": ""})
        if resp.get("s") != "ok":
            raise RuntimeError(f"Fyers optionchain error: {resp}")

        rows = []
        for item in resp.get("data", {}).get("optionsChain", []):
            opt_type = item.get("option_type")
            if opt_type not in ("CE", "PE"):
                continue
            rows.append(
                {
                    "symbol": item.get("symbol"),
                    "strike": int(item.get("strike_price", 0)),
                    "option_type": opt_type,
                    "ltp": float(item.get("ltp", 0.0)),
                    "delta": float(item.get("delta", 0.0)),
                }
            )
        return pd.DataFrame(rows)

    def get_option_ltp(self, strike_symbol: str) -> float:
        """Return WebSocket cached LTP if subscribed, otherwise query Fyers quotes REST."""
        if strike_symbol in self._live_ltp_cache:
            return self._live_ltp_cache[strike_symbol]
        resp = self.fyers.quotes(data={"symbols": strike_symbol})
        if resp.get("s") == "ok" and resp.get("d"):
            return float(resp["d"][0]["v"]["lp"])
        raise RuntimeError(f"Unable to fetch LTP for {strike_symbol}: {resp}")


# ------------------------------------------------------------------------------
# 4. ALERT MANAGER (CONSOLE + TELEGRAM WEBHOOK + SOUND/DESKTOP NOTIFY)
# ------------------------------------------------------------------------------
class AlertManager:
    """Delivers structured console alerts, optional Telegram Bot webhooks, and audio cues."""

    def __init__(self, config: StrategyConfig) -> None:
        self.config = config

    def _beep_and_notify(self, title: str, body: str, event_kind: str = "ENTRY") -> None:
        if not self.config.enable_sound_alert:
            return
        # Distinct terminal bell patterns: 1 beep = entry, 3 rapid = sweep, 2 = target/exit
        beeps = 3 if event_kind == "SWEEP" else (2 if event_kind in ("TARGET", "EXIT") else 1)
        for _ in range(beeps):
            print("\a", end="", flush=True)
            time.sleep(0.12)

        spoken_map = {
            "ENTRY": f"Trade entry alert. {title}",
            "SWEEP": f"Liquidity sweep reversal alert. {title}",
            "TARGET": f"Target achieved. {title}",
            "EXIT": f"Stop loss or exit alert. {title}",
        }
        spoken = spoken_map.get(event_kind, title)
        try:
            sys_os = platform.system()
            if sys_os == "Darwin":
                subprocess.run(
                    ["osascript", "-e", f'display notification "{body}" with title "{title}"'],
                    check=False,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                subprocess.Popen(["say", spoken], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            elif sys_os == "Linux":
                subprocess.run(
                    ["notify-send", title, body],
                    check=False,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                subprocess.Popen(["spd-say", spoken], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            elif sys_os == "Windows":
                import winsound  # type: ignore

                freq = 1100 if event_kind == "SWEEP" else (880 if event_kind == "ENTRY" else 660)
                for _ in range(beeps):
                    winsound.Beep(freq, 180)
        except Exception:
            pass

    def _send_telegram(self, message: str) -> None:
        if not self.config.telegram_bot_token or not self.config.telegram_chat_id:
            return
        url = f"https://api.telegram.org/bot{self.config.telegram_bot_token}/sendMessage"
        try:
            requests.post(
                url,
                json={"chat_id": self.config.telegram_chat_id, "text": message, "parse_mode": "Markdown"},
                timeout=4,
            )
        except requests.RequestException as exc:
            logger.warning(f"Telegram dispatch failed: {exc}")

    def emit_info(self, time_str: str, message: str) -> None:
        print(f"[{time_str} IST] {message}")
        if "TARGET" in message:
            self._beep_and_notify("Target Achieved", message, event_kind="TARGET")
        elif "Stop-Loss" in message or "EXIT" in message:
            self._beep_and_notify("Position Exit", message, event_kind="EXIT")

    def emit_red_bar_lock(self, ref: RedBarReference) -> None:
        banner = (
            f"\n{'=' * 72}\n"
            f"  [{ref.bar_time} IST] {ref.timeframe} FIRST RED BAR LOCKED\n"
            f"  High: {ref.high:.2f} | Mid: {ref.mid:.2f} | Low: {ref.low:.2f} | Close: {ref.close:.2f}\n"
            f"{'=' * 72}"
        )
        print(banner)
        self._send_telegram(banner)

    def emit_strike_selection(self, strikes: SelectedStrikes) -> None:
        msg = (
            f"[{strikes.locked_at_time} IST] ₹40 STRIKE SELECTION LOCKED\n"
            f"  CE Contract : {strikes.ce_symbol:<22} | LTP: ₹{strikes.ce_entry_scan_ltp:.2f}\n"
            f"  PE Contract : {strikes.pe_symbol:<22} | LTP: ₹{strikes.pe_entry_scan_ltp:.2f}"
        )
        print(msg)
        self._send_telegram(msg)

    def emit_trade_signal(
        self,
        alert_type: str,
        pos: ActivePosition,
        spot_close: float,
        sma_30: float,
        sma_31: float,
        red_5m: Optional[RedBarReference],
    ) -> None:
        qty = pos.lots * pos.lot_size
        five_m_note = (
            f"5m Red Bar [{red_5m.bar_time}] H:{red_5m.high:.2f} / L:{red_5m.low:.2f}"
            if red_5m
            else "5m Red Bar: Pending"
        )
        text = (
            f"\n{'*' * 72}\n"
            f"  {alert_type} @ {pos.entry_time} IST | Spot Close: {spot_close:.2f}\n"
            f"  Contract    : {pos.symbol} ({pos.lots} lots = {qty} qty)\n"
            f"  Entry Price : ₹{pos.entry_price:.2f}\n"
            f"  Stop-Loss   : ₹{pos.stop_loss:.2f} (Risk: ₹{pos.entry_price - pos.stop_loss:.2f}/pt)\n"
            f"  Target 1    : ₹{pos.target_1:.2f} (1:2 RR)\n"
            f"  Target 2    : ₹{pos.target_2:.2f} (1:3 RR)\n"
            f"  Trend Cloud : SMA-30 {sma_30:.2f} / SMA-31 {sma_31:.2f} | {five_m_note}\n"
            f"  Trigger     : {pos.reason}\n"
            f"{'*' * 72}"
        )
        print(text)
        kind = "SWEEP" if "SWEEP" in alert_type.upper() else "ENTRY"
        self._beep_and_notify(
            alert_type,
            f"{pos.symbol} @ ₹{pos.entry_price:.2f} | SL ₹{pos.stop_loss:.2f}",
            event_kind=kind,
        )
        self._send_telegram(text)


# ------------------------------------------------------------------------------
# 5. CORE STRATEGY ENGINE — 9:16 RED BAR MANTRA
# ------------------------------------------------------------------------------
class Strategy916Scanner:
    """
    Implements the complete 9:16 Red Bar Mantra Nifty 50 Options Buying System:
      - Strictly ignores 09:15:00 candle
      - Locks first 1-min Red Candle (Close < Open) from 09:16:00 onwards
      - Selects closest-to-₹40 CE & PE strikes within ₹25–₹50
      - Evaluates entries strictly on CLOSED 1-min candles
      - Detects Liquidity Sweep & Reversal Flips across Red Bar Mid
      - Tracks SMA-30 & SMA-31 trend-hold cloud and 5-min First Red Bar filter
      - Logs completed & partial trades to `trial_trades.csv`
    """

    def __init__(self, provider: DataProvider, config: StrategyConfig) -> None:
        self.provider = provider
        self.config = config
        self.alerts = AlertManager(config)

        self.red_bar_1m: Optional[RedBarReference] = None
        self.red_bar_5m: Optional[RedBarReference] = None
        self.selected_strikes: Optional[SelectedStrikes] = None

        self.broke_low_previously: bool = False
        self.broke_high_previously: bool = False
        self.sweep_alert_fired: bool = False
        self._pe_armed: bool = True
        self._ce_armed: bool = True
        self._pe_cloud_block_logged: bool = False
        self._ce_cloud_block_logged: bool = False
        self._pe_opt_wait_logged: bool = False
        self._ce_opt_wait_logged: bool = False
        self._pe_price_block_logged: bool = False
        self._ce_price_block_logged: bool = False

        self.active_position: Optional[ActivePosition] = None
        self.closed_trades: List[Dict[str, object]] = []
        self._trade_counter: int = 0
        self._last_processed_1m_time: Optional[str] = None
        self._last_evaluated_5m_bucket: Optional[str] = None
        self._ignored_0915_logged: bool = False

        self._init_journal_csv()

    def _init_journal_csv(self) -> None:
        headers = [
            "trade_id",
            "symbol",
            "side",
            "lots",
            "qty",
            "entry_time",
            "entry_price",
            "exit_time",
            "exit_price",
            "stop_loss",
            "target_1",
            "target_2",
            "pnl_points",
            "pnl_inr",
            "exit_reason",
        ]
        with open(self.config.journal_csv_path, mode="w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow(headers)

    def _log_trade_to_csv(
        self,
        pos: ActivePosition,
        exit_time: str,
        exit_price: float,
        lots_closed: int,
        exit_reason: str,
    ) -> None:
        qty = lots_closed * pos.lot_size
        pnl_pts = round(exit_price - pos.entry_price, 2)
        pnl_inr = round(pnl_pts * qty, 2)
        pos.realized_pnl += pnl_inr

        row = [
            pos.trade_id,
            pos.symbol,
            pos.side,
            lots_closed,
            qty,
            pos.entry_time,
            f"{pos.entry_price:.2f}",
            exit_time,
            f"{exit_price:.2f}",
            f"{pos.stop_loss:.2f}",
            f"{pos.target_1:.2f}",
            f"{pos.target_2:.2f}",
            f"{pnl_pts:.2f}",
            f"{pnl_inr:.2f}",
            exit_reason,
        ]
        with open(self.config.journal_csv_path, mode="a", newline="", encoding="utf-8") as f:
            csv.writer(f).writerow(row)
        self.closed_trades.append(dict(zip(
            ["trade_id", "symbol", "side", "lots", "qty", "entry_time", "entry_price",
             "exit_time", "exit_price", "pnl_points", "pnl_inr", "exit_reason"],
            [pos.trade_id, pos.symbol, pos.side, lots_closed, qty, pos.entry_time,
             pos.entry_price, exit_time, exit_price, pnl_pts, pnl_inr, exit_reason]
        )))

    def _select_40_rupee_strikes(self, lock_time: str) -> None:
        chain = self.provider.get_option_chain(self.config.spot_symbol)
        if chain.empty:
            logger.warning("Option chain empty; cannot select strikes.")
            return

        def pick_best(opt_type: str) -> Tuple[str, int, float]:
            sub = chain[
                (chain["option_type"] == opt_type)
                & (chain["ltp"] > self.config.min_premium)
                & (chain["ltp"] < self.config.max_premium)
            ].copy()
            if sub.empty:
                sub = chain[(chain["option_type"] == opt_type) & (chain["ltp"] > 0) & (chain["ltp"] < self.config.max_premium)].copy()
            if not sub.empty:
                best = sub.sort_values("ltp", ascending=False).iloc[0]
                return str(best["symbol"]), int(best["strike"]), float(best["ltp"])
            # Preview fallback only if no strike is below ₹50
            sub = chain[chain["option_type"] == opt_type].copy()
            best = sub.sort_values("ltp", ascending=True).iloc[0]
            return str(best["symbol"]), int(best["strike"]), float(best["ltp"])

        ce_sym, ce_strike, ce_ltp = pick_best("CE")
        pe_sym, pe_strike, pe_ltp = pick_best("PE")

        self.selected_strikes = SelectedStrikes(
            ce_symbol=ce_sym,
            ce_strike=ce_strike,
            ce_entry_scan_ltp=ce_ltp,
            pe_symbol=pe_sym,
            pe_strike=pe_strike,
            pe_entry_scan_ltp=pe_ltp,
            locked_at_time=lock_time,
        )
        self.alerts.emit_strike_selection(self.selected_strikes)

    def _ensure_entry_strike_30_50(self, side: str, time_str: str) -> Tuple[Optional[str], float]:
        """Re-check and lock a fresh >₹30 and <₹50 strike at entry time if current strike moved out of range."""
        if not self.selected_strikes:
            return None, 0.0
        cur_sym = self.selected_strikes.ce_symbol if side == "CE" else self.selected_strikes.pe_symbol
        cur_ltp = self.provider.get_option_ltp(cur_sym)
        if 30.0 < cur_ltp < 50.0:
            return cur_sym, cur_ltp

        chain = self.provider.get_option_chain(self.config.spot_symbol)
        if chain.empty:
            return None, cur_ltp

        sub = chain[
            (chain["option_type"] == side)
            & (chain["ltp"] > 30.0)
            & (chain["ltp"] < 50.0)
        ].copy()
        if sub.empty:
            return None, cur_ltp

        best = sub.sort_values("ltp", ascending=False).iloc[0]
        new_sym = str(best["symbol"])
        new_strike = int(best["strike"])
        new_ltp = float(best["ltp"])
        if side == "CE":
            self.selected_strikes.ce_symbol = new_sym
            self.selected_strikes.ce_strike = new_strike
            self.selected_strikes.ce_entry_scan_ltp = new_ltp
            self._ce_opt_wait_logged = False
        else:
            self.selected_strikes.pe_symbol = new_sym
            self.selected_strikes.pe_strike = new_strike
            self.selected_strikes.pe_entry_scan_ltp = new_ltp
            self._pe_opt_wait_logged = False
        self.selected_strikes.locked_at_time = time_str
        self.alerts.emit_info(
            time_str,
            f"ENTRY-TIME {side} STRIKE LOCKED (₹30–₹50): {new_sym} @ ₹{new_ltp:.2f} (replaced {cur_sym} @ ₹{cur_ltp:.2f}).",
        )
        return new_sym, new_ltp

    def _open_position(
        self,
        side: str,
        symbol: str,
        time_str: str,
        spot_close: float,
        sma_30: float,
        sma_31: float,
        reason: str,
        alert_type: str,
        lots_override: Optional[int] = None,
    ) -> None:
        entry_ltp = self.provider.get_option_ltp(symbol)
        if not (30.0 < entry_ltp < 50.0):
            self.alerts.emit_info(
                time_str,
                f"ENTRY BLOCKED (Option ₹{entry_ltp:.2f} outside ₹30–₹50): {symbol} must be strictly above ₹30 and below ₹50.",
            )
            return
        risk = self.config.max_risk_pts
        opt_low = (
            self.provider.get_option_bar_low(symbol)
            if isinstance(self.provider, TrialDataProvider)
            else None
        )
        if opt_low is not None and 12.0 <= (entry_ltp - opt_low) <= self.config.max_risk_pts:
            stop_loss = round(opt_low, 2)
            risk = round(entry_ltp - stop_loss, 2)
        else:
            stop_loss = round(max(1.0, entry_ltp - risk), 2)

        t1 = round(entry_ltp + risk * 2.0, 2)
        t2 = round(entry_ltp + risk * 3.0, 2)
        lots = lots_override if lots_override is not None else self.config.lots

        self._trade_counter += 1
        pos = ActivePosition(
            trade_id=self._trade_counter,
            side=side,
            symbol=symbol,
            entry_time=time_str,
            entry_price=entry_ltp,
            stop_loss=stop_loss,
            target_1=t1,
            target_2=t2,
            lots=lots,
            lot_size=self.config.lot_size,
            remaining_lots=lots,
            reason=reason,
            peak_ltp=entry_ltp,
            risk_pts=risk,
        )
        self.active_position = pos
        self.alerts.emit_trade_signal(alert_type, pos, spot_close, sma_30, sma_31, self.red_bar_5m)

    def _manage_active_position(self, time_str: str, spot_close: float, sma_30: float, sma_31: float) -> bool:
        pos = self.active_position
        if not pos or not pos.is_open:
            return False

        ltp = self.provider.get_option_ltp(pos.symbol)
        pos.peak_ltp = max(pos.peak_ltp, ltp)

        # Check Stop-Loss / Trailing Stop-Loss
        if ltp <= pos.stop_loss:
            exit_reason = (
                "Last-Lot Profit-Lock TSL Hit"
                if pos.tsl_active
                else ("Breakeven Cost SL Hit" if pos.t1_booked else "Stop-Loss Hit")
            )
            self._log_trade_to_csv(pos, time_str, pos.stop_loss, pos.remaining_lots, exit_reason)
            self.alerts.emit_info(time_str, f"EXIT {pos.symbol} ({pos.remaining_lots} lots) @ ₹{pos.stop_loss:.2f} [{exit_reason}]")
            pos.is_open = False
            pos.remaining_lots = 0
            self.active_position = None
            return True

        # Partial profit booking at Target 1 (1:2 RR)
        if not pos.t1_booked and ltp >= pos.target_1:
            book_lots = (
                max(1, pos.remaining_lots - 1)
                if pos.remaining_lots > 1
                else (0 if self.config.enable_last_lot_tsl else pos.remaining_lots)
            )
            if book_lots > 0:
                self._log_trade_to_csv(pos, time_str, pos.target_1, book_lots, "Target 1 (1:2 RR) Partial Book")
                pos.remaining_lots -= book_lots
            pos.t1_booked = True
            # Trail remaining lot SL to cost
            pos.stop_loss = pos.entry_price
            self.alerts.emit_info(
                time_str,
                f"TARGET 1 HIT (1:2 RR): Booked {book_lots} lots of {pos.symbol} @ ₹{pos.target_1:.2f} | "
                f"Trailing {pos.remaining_lots} lot(s) at Cost SL ₹{pos.stop_loss:.2f}",
            )
            if pos.remaining_lots == 0:
                pos.is_open = False
                self.active_position = None
                return True

        # Final Target 2 (1:3 RR) or Last-Lot Profit-Lock TSL
        if pos.remaining_lots > 0:
            if self.config.enable_last_lot_tsl:
                if not pos.tsl_active and ltp >= pos.target_2:
                    pos.tsl_active = True
                    tsl_gap = max(4.0, round(pos.risk_pts * 0.45, 2))
                    profit_floor = round(pos.entry_price + (pos.peak_ltp - pos.entry_price) * 0.72, 2)
                    pos.stop_loss = round(max(pos.stop_loss, pos.target_1, pos.peak_ltp - tsl_gap, profit_floor), 2)
                    self.alerts.emit_info(
                        time_str,
                        f"TARGET 2 (1:3 RR) REACHED — TSL ACTIVE: {pos.symbol} LTP ₹{ltp:.2f} | "
                        f"Trailing last {pos.remaining_lots} lot with Profit-Lock TSL at ₹{pos.stop_loss:.2f}",
                    )
                elif pos.tsl_active:
                    tsl_gap = max(4.0, round(pos.risk_pts * 0.45, 2))
                    profit_floor = round(pos.entry_price + (pos.peak_ltp - pos.entry_price) * 0.72, 2)
                    new_tsl = round(max(pos.stop_loss, pos.target_1, pos.peak_ltp - tsl_gap, profit_floor), 2)
                    if new_tsl > pos.stop_loss:
                        pos.stop_loss = new_tsl
            elif ltp >= pos.target_2:
                self._log_trade_to_csv(pos, time_str, pos.target_2, pos.remaining_lots, "Target 2 (1:3 RR) Full Exit")
                self.alerts.emit_info(
                    time_str,
                    f"TARGET 2 HIT (1:3 RR): Exited remaining {pos.remaining_lots} lot(s) of {pos.symbol} @ ₹{pos.target_2:.2f}",
                )
                pos.remaining_lots = 0
                pos.is_open = False
                self.active_position = None
                return True

        return False

    def _update_5m_red_bar(self) -> None:
        if self.red_bar_5m is not None:
            return
        df_5m = self.provider.get_spot_candles(self.config.spot_symbol, "5")
        if df_5m.empty:
            return
        # Strictly ignore 09:15–09:20 5-min bar; inspect closed bars >= 09:20
        candidates = df_5m[(df_5m["time_str"] >= "09:20") & (df_5m["is_closed"] == True)]
        for _, row in candidates.iterrows():
            if float(row["close"]) < float(row["open"]):
                self.red_bar_5m = RedBarReference(
                    timeframe="5-MIN",
                    bar_time=str(row["time_str"]),
                    open=float(row["open"]),
                    high=float(row["high"]),
                    low=float(row["low"]),
                    close=float(row["close"]),
                    mid=round((float(row["high"]) + float(row["low"])) / 2.0, 2),
                )
                self.alerts.emit_red_bar_lock(self.red_bar_5m)
                if self.selected_strikes is None:
                    self._select_40_rupee_strikes(str(row["time_str"]))
                break

    @staticmethod
    def _compute_momentum_metrics(df: pd.DataFrame, period: int = 14) -> Tuple[float, float, float, float, float]:
        """Compute Wilder ATR(period), ADX(period), +DI, -DI, and Choppiness Index(period)."""
        n = len(df)
        if n == 0:
            return 0.0, 0.0, 0.0, 0.0, 50.0
        highs = df["high"].astype(float).tolist()
        lows = df["low"].astype(float).tolist()
        closes = df["close"].astype(float).tolist()

        tr = [0.0] * n
        pdm = [0.0] * n
        mdm = [0.0] * n
        for i in range(n):
            if i == 0:
                tr[i] = max(0.0, highs[i] - lows[i])
                continue
            tr[i] = max(highs[i] - lows[i], abs(highs[i] - closes[i - 1]), abs(lows[i] - closes[i - 1]))
            up_move = highs[i] - highs[i - 1]
            dn_move = lows[i - 1] - lows[i]
            pdm[i] = up_move if (up_move > dn_move and up_move > 0) else 0.0
            mdm[i] = dn_move if (dn_move > up_move and dn_move > 0) else 0.0

        dx = [0.0] * n
        sm_tr = sm_p = sm_m = sm_adx = 0.0
        dx_seed_sum = 0.0
        dx_seed_cnt = 0
        atr_val = p_di = m_di = adx_val = 0.0
        for i in range(n):
            if i == 0:
                atr_val = tr[0]
            elif i < period:
                s_tr = sum(tr[1 : i + 1])
                s_p = sum(pdm[1 : i + 1])
                s_m = sum(mdm[1 : i + 1])
                atr_val = s_tr / i
                p_di = (100.0 * s_p / s_tr) if s_tr > 1e-9 else 0.0
                m_di = (100.0 * s_m / s_tr) if s_tr > 1e-9 else 0.0
                di_sum = p_di + m_di
                dx[i] = (100.0 * abs(p_di - m_di) / di_sum) if di_sum > 1e-9 else 0.0
            elif i == period:
                sm_tr = sum(tr[1 : period + 1])
                sm_p = sum(pdm[1 : period + 1])
                sm_m = sum(mdm[1 : period + 1])
                atr_val = sm_tr / period
                p_di = (100.0 * sm_p / sm_tr) if sm_tr > 1e-9 else 0.0
                m_di = (100.0 * sm_m / sm_tr) if sm_tr > 1e-9 else 0.0
                di_sum = p_di + m_di
                dx[i] = (100.0 * abs(p_di - m_di) / di_sum) if di_sum > 1e-9 else 0.0
            else:
                sm_tr = sm_tr - sm_tr / period + tr[i]
                sm_p = sm_p - sm_p / period + pdm[i]
                sm_m = sm_m - sm_m / period + mdm[i]
                atr_val = sm_tr / period
                p_di = (100.0 * sm_p / sm_tr) if sm_tr > 1e-9 else 0.0
                m_di = (100.0 * sm_m / sm_tr) if sm_tr > 1e-9 else 0.0
                di_sum = p_di + m_di
                dx[i] = (100.0 * abs(p_di - m_di) / di_sum) if di_sum > 1e-9 else 0.0

            if i < period:
                adx_val = (sum(dx[1 : i + 1]) / i) if i > 0 else 0.0
            else:
                dx_seed_cnt += 1
                if dx_seed_cnt < period:
                    dx_seed_sum += dx[i]
                    adx_val = dx_seed_sum / dx_seed_cnt
                elif dx_seed_cnt == period:
                    dx_seed_sum += dx[i]
                    sm_adx = dx_seed_sum / period
                    adx_val = sm_adx
                else:
                    sm_adx = (sm_adx * (period - 1) + dx[i]) / period
                    adx_val = sm_adx

        win = min(period, n)
        chop_val = 50.0
        if win >= 2:
            start = n - win
            sum_tr_w = sum(tr[start:n])
            rng = max(highs[start:n]) - min(lows[start:n])
            if rng > 1e-9 and sum_tr_w > 0:
                chop_val = max(0.0, min(100.0, 100.0 * math.log10(sum_tr_w / rng) / math.log10(win)))

        return round(atr_val, 2), round(adx_val, 2), round(p_di, 2), round(m_di, 2), round(chop_val, 2)

    def evaluate_latest_closed_candle(self) -> None:
        df_1m = self.provider.get_spot_candles(self.config.spot_symbol, "1")
        if df_1m.empty:
            return

        # Calculate 30 SMA and 31 SMA trend-hold cloud on 1-minute Spot chart
        df_1m["sma_30"] = df_1m["close"].rolling(window=30, min_periods=1).mean().round(2)
        df_1m["sma_31"] = df_1m["close"].rolling(window=31, min_periods=1).mean().round(2)

        # Evaluate ONLY closed candles (NEVER running/unclosed candle)
        closed_df = df_1m[df_1m["is_closed"] == True]
        if closed_df.empty:
            return

        latest = closed_df.iloc[-1]
        t_str = str(latest["time_str"])
        if t_str == self._last_processed_1m_time:
            return
        self._last_processed_1m_time = t_str

        # Filter to today's session (>= 09:15)
        if t_str < "09:15":
            return

        o = float(latest["open"])
        h = float(latest["high"])
        l = float(latest["low"])
        c = float(latest["close"])
        sma_30 = float(latest["sma_30"])
        sma_31 = float(latest["sma_31"])
        # Match SpotChart.tsx SMA 30/31 cloud color:
        # Green (Bullish): sma_30 >= sma_31 -> CE only (block PE)
        # Red (Bearish): sma_30 < sma_31 -> PE only (block CE)
        sma_bullish = sma_30 >= sma_31
        sma_bearish = sma_30 < sma_31

        mom_atr, mom_adx, mom_pdi, mom_mdi, mom_chop = self._compute_momentum_metrics(closed_df, period=14)
        mom_note = f"ATR:{mom_atr:.1f} ADX:{mom_adx:.1f}(+{mom_pdi:.0f}/-{mom_mdi:.0f}) CHOP:{mom_chop:.1f}"

        # Rule 1: Market Open Filter — strictly ignore 09:15:00 candle
        if t_str == "09:15":
            if not self._ignored_0915_logged:
                self.alerts.emit_info(
                    t_str,
                    f"MARKET OPEN FILTER: Ignoring 09:15 candle (O:{o:.2f} H:{h:.2f} L:{l:.2f} C:{c:.2f}).",
                )
                self._ignored_0915_logged = True
            return

        # Record 1-Min First Red Bar (09:16+) strictly for observation display (never locks strikes or triggers trades)
        if self.red_bar_1m is None and c < o:
            self.red_bar_1m = RedBarReference(
                timeframe="1-MIN (OBS)",
                bar_time=t_str,
                open=o,
                high=h,
                low=l,
                close=c,
                mid=round((h + l) / 2.0, 2),
            )
            self.alerts.emit_red_bar_lock(self.red_bar_1m)

        # ALL execution (1st 5m Red Bar lock, strike selection, SL/T1/T2/TSL, exits, sweeps & entries)
        # runs strictly on completed 5-minute candles only (1m is observation only).
        df_5m = self.provider.get_spot_candles(self.config.spot_symbol, "5")
        if df_5m.empty:
            return
        closed_5m = df_5m[(df_5m["time_str"] >= "09:20") & (df_5m["is_closed"] == True)]
        if closed_5m.empty:
            return
        latest_5m_bucket = str(closed_5m.iloc[-1]["time_str"])
        if latest_5m_bucket == self._last_evaluated_5m_bucket:
            return
        self._last_evaluated_5m_bucket = latest_5m_bucket

        # Lock 1st 5-Min Red Bar (post ignored 09:15-09:19 candle) & initial preview ₹30–₹50 strikes
        self._update_5m_red_bar()

        # Manage any open option position first (SL / Target 1 / Target 2 / TSL) on 5m close
        closed_this_bar = self._manage_active_position(t_str, c, sma_30, sma_31)

        # Wait for both selected strikes AND primary 5-Min First Red Bar (>= 09:20) before entries/exits/sweeps
        if self.selected_strikes is None or self.red_bar_5m is None:
            return

        def _confirm_1m(side: str, close_px: float) -> str:
            if self.red_bar_1m is None:
                return "1m RB: pending"
            if side == "CE":
                if close_px > self.red_bar_1m.high:
                    return f"1m RB Confirm ✓ (Close > 1m H {self.red_bar_1m.high:.2f})"
                if close_px > self.red_bar_1m.mid:
                    return f"1m RB Confirm (Close > 1m Mid {self.red_bar_1m.mid:.2f})"
                return f"1m RB Info (Close <= 1m Mid {self.red_bar_1m.mid:.2f})"
            if close_px < self.red_bar_1m.low:
                return f"1m RB Confirm ✓ (Close < 1m L {self.red_bar_1m.low:.2f})"
            if close_px < self.red_bar_1m.mid:
                return f"1m RB Confirm (Close < 1m Mid {self.red_bar_1m.mid:.2f})"
            return f"1m RB Info (Close >= 1m Mid {self.red_bar_1m.mid:.2f})"

        # Opposite 5-Min Red-Bar boundary invalidation on closed candle
        if self.active_position and self.active_position.side == "CE" and c < self.red_bar_5m.low:
            exit_ltp = self.provider.get_option_ltp(self.active_position.symbol)
            self._log_trade_to_csv(
                self.active_position,
                t_str,
                exit_ltp,
                self.active_position.remaining_lots,
                "Opposite 5m Red Bar Low Breakdown Exit",
            )
            self.alerts.emit_info(
                t_str,
                f"EXIT CE (Closed Below 5m RB Low {self.red_bar_5m.low:.2f}): {self.active_position.symbol} @ ₹{exit_ltp:.2f}",
            )
            self.active_position = None
            closed_this_bar = True
        elif self.active_position and self.active_position.side == "PE" and c > self.red_bar_5m.high:
            exit_ltp = self.provider.get_option_ltp(self.active_position.symbol)
            self._log_trade_to_csv(
                self.active_position,
                t_str,
                exit_ltp,
                self.active_position.remaining_lots,
                "Opposite 5m Red Bar High Breakout Exit",
            )
            self.alerts.emit_info(
                t_str,
                f"EXIT PE (Closed Above 5m RB High {self.red_bar_5m.high:.2f}): {self.active_position.symbol} @ ₹{exit_ltp:.2f}",
            )
            self.active_position = None
            closed_this_bar = True

        # Track whether Spot previously closed outside 5m Red Bar High or Low
        if c < self.red_bar_5m.low:
            self.broke_low_previously = True
        if c > self.red_bar_5m.high:
            self.broke_high_previously = True

        def _option_close_confirmed(symbol: str, mode: str) -> Tuple[bool, str]:
            if not isinstance(self.provider, TrialDataProvider):
                return True, "Option live feed active"
            hist = [b for b in self.provider.get_option_bar_history(symbol) if str(b["time_str"]) >= "09:15"]
            if not hist:
                return False, "No closed option bar yet"
            # Aggregate into completed 5-minute option candles (strictly 5m execution)
            buckets: Dict[str, List[Dict[str, object]]] = {}
            for b in hist:
                t = str(b["time_str"])
                hh, mm = int(t[:2]), int(t[3:5])
                bkey = f"{hh:02d}:{(mm // 5) * 5:02d}"
                buckets.setdefault(bkey, []).append(b)
            closed_keys = [bk for bk in sorted(buckets.keys()) if len(buckets[bk]) >= 5]
            if not closed_keys:
                return False, "No completed 5m option candle yet"
            last_5m_bars = buckets[closed_keys[-1]]
            opt_o = float(last_5m_bars[0]["open"])
            opt_c = float(last_5m_bars[-1]["close"])
            if opt_c <= opt_o:
                return False, f"5m Opt closed red (₹{opt_c:.2f} <= O ₹{opt_o:.2f})"
            opt_rb5: Optional[Tuple[float, float]] = None
            for bkey in closed_keys:
                if bkey < "09:20":
                    continue
                blist = buckets[bkey]
                if float(blist[-1]["close"]) < float(blist[0]["open"]):
                    hi = max(float(x["high"]) for x in blist)
                    lo = min(float(x["low"]) for x in blist)
                    opt_rb5 = (hi, round((hi + lo) / 2.0, 2))
                    break
            if opt_rb5 is None:
                return True, f"5m Opt closed green (₹{opt_c:.2f} > O ₹{opt_o:.2f})"
            ref_level = opt_rb5[0] if mode == "ENTRY" else opt_rb5[1]
            ref_label = "5m Opt RB High" if mode == "ENTRY" else "5m Opt RB Mid"
            if opt_c > ref_level:
                return True, f"5m Opt Close ₹{opt_c:.2f} > {ref_label} ₹{ref_level:.2f}"
            return False, f"5m Opt Close ₹{opt_c:.2f} <= {ref_label} ₹{ref_level:.2f}"

        # Rule 5: Liquidity Sweep & Reversal Flip Detection against 5m Red Bar Mid (+ entry-time ₹30–₹50 strike pick)
        if self.broke_low_previously and not self.sweep_alert_fired and c > self.red_bar_5m.mid:
            ce_sym, ce_ltp = self._ensure_entry_strike_30_50("CE", t_str) if sma_bullish else (None, 0.0)
            ce_sweep_ok, ce_sweep_note = _option_close_confirmed(ce_sym or self.selected_strikes.ce_symbol, "SWEEP")
            if (not sma_bullish) or (ce_sym is not None and ce_sweep_ok):
                self.sweep_alert_fired = True
                if self.active_position and self.active_position.side == "PE":
                    exit_ltp = self.provider.get_option_ltp(self.active_position.symbol)
                    self._log_trade_to_csv(
                        self.active_position,
                        t_str,
                        exit_ltp,
                        self.active_position.remaining_lots,
                        "5m Liquidity Sweep Reversal Exit",
                    )
                    self.alerts.emit_info(
                        t_str,
                        f"EXIT LOSING PE LEG: {self.active_position.symbol} @ ₹{exit_ltp:.2f} (Bullish 5m Sweep Flip)",
                    )
                    self.active_position = None

                if sma_bullish:
                    if not ce_sym:
                        self.alerts.emit_info(
                            t_str,
                            "CE FLIP BLOCKED: No CE strike currently priced strictly above ₹30 and below ₹50.",
                        )
                    else:
                        flip_lots = self.config.lots * 2 if self.config.enable_2x_flip else self.config.lots
                        self._ce_armed = False
                        self._ce_cloud_block_logged = False
                        self._ce_opt_wait_logged = False
                        self._ce_price_block_logged = False
                        self._open_position(
                            side="CE",
                            symbol=ce_sym,
                            time_str=t_str,
                            spot_close=c,
                            sma_30=sma_30,
                            sma_31=sma_31,
                            reason=f"Spot swept below 5m RB {self.red_bar_5m.low:.2f} then closed above 5m Mid {self.red_bar_5m.mid:.2f} | {ce_sweep_note} | Opt ₹{ce_ltp:.2f} (₹30–₹50) | {_confirm_1m('CE', c)} | {mom_note} (2xFlip={self.config.enable_2x_flip})",
                            alert_type="LIQUIDITY SWEEP REVERSAL ALERT (BULLISH CE FLIP)",
                            lots_override=flip_lots,
                        )
                else:
                    self.alerts.emit_info(
                        t_str,
                        f"CE FLIP BLOCKED (Bearish Red SMA 30/31): SMA-30 ({sma_30:.2f}) < SMA-31 ({sma_31:.2f}). No counter-trend CE entry.",
                    )
                return

        # Bearish sweep: previously broke 5m red_bar_high, now closes back strictly below 5m red_bar_mid
        if self.broke_high_previously and not self.sweep_alert_fired and c < self.red_bar_5m.mid:
            pe_sym, pe_ltp = self._ensure_entry_strike_30_50("PE", t_str) if sma_bearish else (None, 0.0)
            pe_sweep_ok, pe_sweep_note = _option_close_confirmed(pe_sym or self.selected_strikes.pe_symbol, "SWEEP")
            if (not sma_bearish) or (pe_sym is not None and pe_sweep_ok):
                self.sweep_alert_fired = True
                if self.active_position and self.active_position.side == "CE":
                    exit_ltp = self.provider.get_option_ltp(self.active_position.symbol)
                    self._log_trade_to_csv(
                        self.active_position,
                        t_str,
                        exit_ltp,
                        self.active_position.remaining_lots,
                        "5m Liquidity Sweep Reversal Exit",
                    )
                    self.alerts.emit_info(
                        t_str,
                        f"EXIT LOSING CE LEG: {self.active_position.symbol} @ ₹{exit_ltp:.2f} (Bearish 5m Sweep Flip)",
                    )
                    self.active_position = None

                if sma_bearish:
                    if not pe_sym:
                        self.alerts.emit_info(
                            t_str,
                            "PE FLIP BLOCKED: No PE strike currently priced strictly above ₹30 and below ₹50.",
                        )
                    else:
                        flip_lots = self.config.lots * 2 if self.config.enable_2x_flip else self.config.lots
                        self._pe_armed = False
                        self._pe_cloud_block_logged = False
                        self._pe_opt_wait_logged = False
                        self._pe_price_block_logged = False
                        self._open_position(
                            side="PE",
                            symbol=pe_sym,
                            time_str=t_str,
                            spot_close=c,
                            sma_30=sma_30,
                            sma_31=sma_31,
                            reason=f"Spot swept above 5m RB {self.red_bar_5m.high:.2f} then closed below 5m Mid {self.red_bar_5m.mid:.2f} | {pe_sweep_note} | Opt ₹{pe_ltp:.2f} (₹30–₹50) | {_confirm_1m('PE', c)} | {mom_note} (2xFlip={self.config.enable_2x_flip})",
                            alert_type="LIQUIDITY SWEEP REVERSAL ALERT (BEARISH PE FLIP)",
                            lots_override=flip_lots,
                        )
                else:
                    self.alerts.emit_info(
                        t_str,
                        f"PE FLIP BLOCKED (Bullish Green SMA 30/31): SMA-30 ({sma_30:.2f}) >= SMA-31 ({sma_31:.2f}). No counter-trend PE entry.",
                    )
                return

        # Re-arm PE/CE only if Spot closes back inside or across the 5m Red Bar boundary
        if c >= self.red_bar_5m.low:
            self._pe_armed = True
            self._pe_cloud_block_logged = False
            self._pe_opt_wait_logged = False
            self._pe_price_block_logged = False
        elif sma_bearish:
            self._pe_cloud_block_logged = False
        if c <= self.red_bar_5m.high:
            self._ce_armed = True
            self._ce_cloud_block_logged = False
            self._ce_opt_wait_logged = False
            self._ce_price_block_logged = False
        elif sma_bullish:
            self._ce_cloud_block_logged = False

        # Rule 4: Standard Closed-Candle Entry Signals (Spot 5m RB + SMA 30/31 -> Lock fresh ₹30–₹50 strike -> Option close confirmed -> Buy)
        if self.active_position is None and not closed_this_bar:
            if self._pe_armed and c < self.red_bar_5m.low:
                if not sma_bearish:
                    if not self._pe_cloud_block_logged:
                        self._pe_cloud_block_logged = True
                        self.alerts.emit_info(
                            t_str,
                            f"PE ENTRY BLOCKED (Bullish Green SMA 30/31): SMA-30 ({sma_30:.2f}) >= SMA-31 ({sma_31:.2f}). Waiting for cloud alignment.",
                        )
                else:
                    pe_sym, pe_ltp = self._ensure_entry_strike_30_50("PE", t_str)
                    if not pe_sym:
                        if not self._pe_price_block_logged:
                            self._pe_price_block_logged = True
                            self.alerts.emit_info(
                                t_str,
                                f"PE ENTRY WAITING: No PE strike priced strictly above ₹30 and below ₹50 (latest ₹{pe_ltp:.2f}).",
                            )
                    else:
                        self._pe_price_block_logged = False
                        pe_ok, pe_note = _option_close_confirmed(pe_sym, "ENTRY")
                        if not pe_ok:
                            if not self._pe_opt_wait_logged:
                                self._pe_opt_wait_logged = True
                                self.alerts.emit_info(
                                    t_str,
                                    f"PE WAITING (Option Close Required): {pe_note}.",
                                )
                        else:
                            self._pe_armed = False
                            self._pe_cloud_block_logged = False
                            self._pe_opt_wait_logged = False
                            self._pe_price_block_logged = False
                            self._open_position(
                                side="PE",
                                symbol=pe_sym,
                                time_str=t_str,
                                spot_close=c,
                                sma_30=sma_30,
                                sma_31=sma_31,
                                reason=f"Spot closed ({c:.2f}) strictly below 5m Red Bar Low ({self.red_bar_5m.low:.2f}) | {pe_note} | Opt ₹{pe_ltp:.2f} (₹30–₹50) | {_confirm_1m('PE', c)} | {mom_note}",
                                alert_type="PE BUY SIGNAL",
                            )
            elif self._ce_armed and c > self.red_bar_5m.high:
                if not sma_bullish:
                    if not self._ce_cloud_block_logged:
                        self._ce_cloud_block_logged = True
                        self.alerts.emit_info(
                            t_str,
                            f"CE ENTRY BLOCKED (Bearish Red SMA 30/31): SMA-30 ({sma_30:.2f}) < SMA-31 ({sma_31:.2f}). Waiting for cloud alignment.",
                        )
                else:
                    ce_sym, ce_ltp = self._ensure_entry_strike_30_50("CE", t_str)
                    if not ce_sym:
                        if not self._ce_price_block_logged:
                            self._ce_price_block_logged = True
                            self.alerts.emit_info(
                                t_str,
                                f"CE ENTRY WAITING: No CE strike priced strictly above ₹30 and below ₹50 (latest ₹{ce_ltp:.2f}).",
                            )
                    else:
                        self._ce_price_block_logged = False
                        ce_ok, ce_note = _option_close_confirmed(ce_sym, "ENTRY")
                        if not ce_ok:
                            if not self._ce_opt_wait_logged:
                                self._ce_opt_wait_logged = True
                                self.alerts.emit_info(
                                    t_str,
                                    f"CE WAITING (Option Close Required): {ce_note}.",
                                )
                        else:
                            self._ce_armed = False
                            self._ce_cloud_block_logged = False
                            self._ce_opt_wait_logged = False
                            self._ce_price_block_logged = False
                            self._open_position(
                                side="CE",
                                symbol=ce_sym,
                                time_str=t_str,
                                spot_close=c,
                                sma_30=sma_30,
                                sma_31=sma_31,
                                reason=f"Spot closed ({c:.2f}) strictly above 5m Red Bar High ({self.red_bar_5m.high:.2f}) | {ce_note} | Opt ₹{ce_ltp:.2f} (₹30–₹50) | {_confirm_1m('CE', c)} | {mom_note}",
                                alert_type="CE BUY SIGNAL",
                            )

    def close_end_of_session(self) -> None:
        if self.active_position and self.active_position.is_open:
            df_1m = self.provider.get_spot_candles(self.config.spot_symbol, "1")
            last_t = str(df_1m.iloc[-1]["time_str"])
            ltp = self.provider.get_option_ltp(self.active_position.symbol)
            self._log_trade_to_csv(
                self.active_position,
                last_t,
                ltp,
                self.active_position.remaining_lots,
                "End of Simulation Close",
            )
            self.alerts.emit_info(
                last_t,
                f"SESSION WRAP-UP: Closed {self.active_position.symbol} ({self.active_position.remaining_lots} lots) @ ₹{ltp:.2f}",
            )
            self.active_position = None


# ------------------------------------------------------------------------------
# 6. RUNNER & FYERS API v3 DROP-IN CONFIGURATION SECTION
# ------------------------------------------------------------------------------
def run_trial_simulation(config: StrategyConfig) -> None:
    print("\n" + "=" * 72)
    print("  NIFTY 50 — 9:16 RED BAR MANTRA SCANNER [TRIAL / PAPER-TRADING MODE]")
    print("=" * 72)

    provider = TrialDataProvider(expiry_prefix=config.expiry_prefix)
    scanner = Strategy916Scanner(provider=provider, config=config)

    while provider.has_next_candle():
        provider.advance_candle()
        scanner.evaluate_latest_closed_candle()

    scanner.close_end_of_session()

    # Summary & CSV Journal verification
    total_pnl = sum(float(t["pnl_inr"]) for t in scanner.closed_trades)
    print("\n" + "=" * 72)
    print(f"  TRIAL SIMULATION COMPLETE | Journal Saved: {config.journal_csv_path}")
    print(f"  Logged Executions: {len(scanner.closed_trades)} | Net Simulated P&L: ₹{total_pnl:,.2f}")
    print("=" * 72 + "\n")


def fetch_live_india_vix() -> float:
    """Fetch live India VIX (^INDIAVIX) from Yahoo Finance with 12.0% fallback."""
    try:
        resp = requests.get(
            "https://query1.finance.yahoo.com/v8/finance/chart/%5EINDIAVIX?interval=5m&range=1d",
            headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"},
            timeout=4,
        )
        if resp.ok:
            res = resp.json()["chart"]["result"][0]
            vix = res.get("meta", {}).get("regularMarketPrice")
            if vix and float(vix) > 0:
                return round(float(vix), 2)
    except Exception:
        pass
    return 12.0


def solve_live_nse_implied_iv(spot: float) -> Optional[float]:
    """Solve live ATM implied volatility directly from public real-time NSE Option Chain."""
    try:
        resp = requests.get(
            "https://groww.in/v1/api/option_chain_service/v1/option_chain/nifty",
            headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"},
            timeout=5,
        )
        if not resp.ok:
            return None
        chains = resp.json().get("optionChain", {}).get("optionChains", [])
        atm = int(round(spot / 50.0) * 50)
        atm_item = next(
            (x for x in chains if round(float(x.get("strikePrice", 0)) / 100.0) == atm),
            None,
        )
        if not atm_item:
            return None
        ce_ltp = float(atm_item.get("callOption", {}).get("ltp") or 0)
        pe_ltp = float(atm_item.get("putOption", {}).get("ltp") or 0)
        if ce_ltp <= 0 or pe_ltp <= 0:
            return None
        target_straddle = ce_ltp + pe_ltp
        rem_days = TrialDataProvider._remaining_trading_days_to_expiry(
            datetime.now(IST_TZ).strftime("%H:%M")
        )
        lo, hi = 4.0, 70.0
        for _ in range(30):
            mid = (lo + hi) / 2.0
            est = (
                TrialDataProvider._bs_price_delta(spot, atm, "CE", rem_days, mid)[0]
                + TrialDataProvider._bs_price_delta(spot, atm, "PE", rem_days, mid)[0]
            )
            if est < target_straddle:
                lo = mid
            else:
                hi = mid
        return round((lo + hi) / 2.0, 2)
    except Exception:
        return None


def fetch_live_yahoo_nifty_1m() -> Tuple[pd.DataFrame, float]:
    """
    Fetch real-time NSE Nifty 50 1-minute candles (^NSEI) in IST via Yahoo Finance.
    Strictly marks only closed minutes as `is_closed = True`.
    """
    url = "https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=1m&range=5d"
    resp = requests.get(
        url,
        headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"},
        timeout=7,
    )
    resp.raise_for_status()
    result = resp.json()["chart"]["result"][0]
    timestamps = result["timestamp"]
    quote = result["indicators"]["quote"][0]
    now_ist = datetime.now(IST_TZ)
    today_str = now_ist.strftime("%Y-%m-%d")
    now_hhmm = now_ist.strftime("%H:%M")

    rows = []
    for i, ts_sec in enumerate(timestamps):
        o = quote["open"][i]
        h = quote["high"][i]
        l = quote["low"][i]
        c = quote["close"][i]
        v = quote.get("volume", [100000] * len(timestamps))[i] or 100000
        if None in (o, h, l, c):
            continue
        dt_ist = datetime.fromtimestamp(ts_sec, IST_TZ)
        d_str = dt_ist.strftime("%Y-%m-%d")
        t_str = dt_ist.strftime("%H:%M")
        if d_str == today_str and (t_str < "09:15" or t_str > "15:29"):
            continue
        is_closed = (d_str < today_str) or (
            t_str < now_hhmm and dt_ist.second == 0
        ) or not is_nse_market_live()
        rows.append((dt_ist.replace(tzinfo=None), t_str, round(float(o), 2), round(float(h), 2), round(float(l), 2), round(float(c), 2), int(v), bool(is_closed)))

    df = pd.DataFrame(
        rows,
        columns=["timestamp", "time_str", "open", "high", "low", "close", "volume", "is_closed"],
    )
    spot_price = float(result.get("meta", {}).get("regularMarketPrice") or (df.iloc[-1]["close"] if not df.empty else 25900.0))
    return df, round(spot_price, 2)


def run_live_yahoo_scanner(config: StrategyConfig) -> None:
    """
    Live trading-day polling scanner using real NSE Nifty 50 (^NSEI) 1m candles
    and DTE + live implied-IV Black-Scholes option chain pricing, printing a heartbeat every 10s.
    """
    print("\n" + "=" * 72)
    print("  NIFTY 50 — 9:16 RED BAR MANTRA SCANNER [LIVE ^NSEI PAPER POLLING]")
    print("=" * 72)

    live_vix = fetch_live_india_vix()
    provider = TrialDataProvider(expiry_prefix=config.expiry_prefix, india_vix=live_vix)
    scanner = Strategy916Scanner(provider=provider, config=config)
    scan_num = 0

    while True:
        try:
            df_live, live_spot = fetch_live_yahoo_nifty_1m()
            provider.india_vix = solve_live_nse_implied_iv(live_spot) or fetch_live_india_vix()
            if not df_live.empty:
                provider._full_1m_data = df_live
                closed_only = df_live[df_live["is_closed"] == True]
                provider._cursor_idx = len(df_live)

                # Evaluate every unseen closed session candle sequentially
                today_closed = closed_only[closed_only["time_str"] >= "09:15"]
                for idx in range(len(today_closed)):
                    sub_pos = today_closed.index[idx] + 1
                    provider._cursor_idx = sub_pos
                    provider._update_option_history(df_live.iloc[sub_pos - 1])
                    scanner.evaluate_latest_closed_candle()

                scan_num += 1
                now_ist = datetime.now(IST_TZ)
                secs_left = 60 - now_ist.second
                last_closed = str(today_closed.iloc[-1]["time_str"]) if not today_closed.empty else "Pending"
                rb_status = (
                    f"RB Locked {scanner.red_bar_1m.bar_time} ({scanner.red_bar_1m.low:.1f}-{scanner.red_bar_1m.high:.1f})"
                    if scanner.red_bar_1m
                    else "Scanning 1m Red Bar"
                )
                print(
                    f"[HEARTBEAT {now_ist.strftime('%H:%M:%S')} IST | Scan #{scan_num}] "
                    f"Scanner RUNNING | Spot: {live_spot:.2f} | Last Closed: {last_closed} | "
                    f"{rb_status} | Next 1m close in {secs_left:02d}s"
                )
            time.sleep(10.0)
        except KeyboardInterrupt:
            scanner.close_end_of_session()
            logger.info("Live scanner stopped gracefully by user.")
            break
        except Exception as exc:
            logger.warning(f"Live poll error ({exc}); retrying in 10s...")
            time.sleep(10.0)


def run_live_fyers_scanner(config: StrategyConfig, client_id: str, access_token: str) -> None:
    """
    Live execution loop using FyersDataProvider.
    Polls closed 1-minute candles cleanly every 2 seconds after minute boundaries
    and logs a heartbeat every 15 seconds so you know the scanner is running.
    """
    provider = FyersDataProvider(
        client_id=client_id,
        access_token=access_token,
        expiry_prefix=config.expiry_prefix,
    )
    scanner = Strategy916Scanner(provider=provider, config=config)
    provider.start_websocket(symbols=[config.spot_symbol])

    logger.info("Fyers API v3 Live Scanner initialized. Waiting for 09:16 IST closed bars...")
    last_heartbeat = 0.0
    while True:
        try:
            scanner.evaluate_latest_closed_candle()
            now_ts = time.time()
            if now_ts - last_heartbeat >= 15.0:
                last_heartbeat = now_ts
                now_ist = datetime.now(IST_TZ)
                logger.info(
                    f"[HEARTBEAT {now_ist.strftime('%H:%M:%S')} IST] Fyers Scanner RUNNING | "
                    f"Last Processed Bar: {scanner._last_processed_1m_time or 'None'} | "
                    f"Next 1m close in {60 - now_ist.second:02d}s"
                )
            time.sleep(2.0)
        except KeyboardInterrupt:
            scanner.close_end_of_session()
            logger.info("Scanner stopped gracefully by user.")
            break


if __name__ == "__main__":
    # ==========================================================================
    # STEP-BY-STEP FYERS API v3 SWITCHOVER GUIDE
    # ==========================================================================
    # 1. Keep MODE = "TRIAL" for fast 09:15-09:45 offline simulation, OR pass
    #    --live (or set MODE = "LIVE_YAHOO") on a trading day for real-time 1m polling.
    # 2. When ready for live NSE trading with your Fyers account:
    #      a) Install Fyers SDK:  pip install fyers-apiv3 pandas numpy requests
    #      b) Paste your Fyers App ID into FYERS_CLIENT_ID (e.g., "XJ12345-100")
    #      c) Paste your daily OAuth token into FYERS_ACCESS_TOKEN
    #      d) Change MODE = "FYERS"
    # ==========================================================================
    MODE = "LIVE_YAHOO" if ("--live" in sys.argv or is_nse_market_live()) else "TRIAL"

    FYERS_CLIENT_ID = "PASTE_YOUR_FYERS_APP_ID_HERE"       # e.g. "ABCD12345-100"
    FYERS_ACCESS_TOKEN = "PASTE_YOUR_FYERS_ACCESS_TOKEN_HERE"

    current_expiry = get_current_week_nifty_expiry()
    market_state = "LIVE" if is_nse_market_live() else "CLOSED"
    logger.info(f"NSE Market Status: {market_state} | Mode: {MODE} | Active Expiry: {current_expiry}")

    strategy_cfg = StrategyConfig(
        spot_symbol="NSE:NIFTY50-INDEX",
        expiry_prefix=current_expiry,
        lot_size=65,
        lots=3,
        max_risk_pts=15.0,
        enable_2x_flip=False,             # Set True to double lots on Liquidity Sweep Reversal
        journal_csv_path="trial_trades.csv",
        telegram_bot_token="",            # Optional: paste BotFather token
        telegram_chat_id="",              # Optional: paste Telegram chat ID
        enable_sound_alert=False,
    )

    if MODE == "TRIAL":
        run_trial_simulation(strategy_cfg)
    elif MODE == "LIVE_YAHOO":
        run_live_yahoo_scanner(strategy_cfg)
    elif MODE == "FYERS":
        run_live_fyers_scanner(strategy_cfg, FYERS_CLIENT_ID, FYERS_ACCESS_TOKEN)
    else:
        raise ValueError(f"Unknown MODE: {MODE}")
