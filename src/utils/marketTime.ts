export type MarketStatusKind = 'LIVE' | 'PRE_OPEN' | 'CLOSED';

export interface IstClockInfo {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  weekday: number; // 0=Sun..6=Sat
  hour: number;
  minute: number;
  second: number;
  timeStr: string;
  dateStr: string;
}

export interface NseMarketState {
  status: MarketStatusKind;
  label: string;
  detail: string;
  countdownText: string;
  istClock: IstClockInfo;
}

export interface NiftyExpiryInfo {
  prefix: string;
  formattedDate: string;
  isMonthly: boolean;
}

const MONTH_ABBR = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
];

const MONTH_DISPLAY = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const WEEKLY_MONTH_CODE = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'O', 'N', 'D'];

export function getIstNow(now: Date = new Date()): IstClockInfo {
  // Compute exact UTC+05:30 components independent of local browser timezone
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
  const ist = new Date(utcMs + 330 * 60_000);

  const year = ist.getFullYear();
  const month = ist.getMonth() + 1;
  const day = ist.getDate();
  const weekday = ist.getDay();
  const hour = ist.getHours();
  const minute = ist.getMinutes();
  const second = ist.getSeconds();

  const pad = (n: number) => String(n).padStart(2, '0');
  const timeStr = `${pad(hour)}:${pad(minute)}:${pad(second)}`;
  const dateStr = `${pad(day)} ${MONTH_DISPLAY[month - 1]} ${year}`;

  return { year, month, day, weekday, hour, minute, second, timeStr, dateStr };
}

export function getNseMarketState(now: Date = new Date()): NseMarketState {
  const ist = getIstNow(now);
  const minsOfDay = ist.hour * 60 + ist.minute;
  const isWeekday = ist.weekday >= 1 && ist.weekday <= 5;

  const openMins = 9 * 60 + 15; // 09:15
  const preOpenMins = 9 * 60; // 09:00
  const closeMins = 15 * 60 + 30; // 15:30

  const formatDuration = (totalMins: number) => {
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  if (isWeekday && minsOfDay >= openMins && minsOfDay <= closeMins) {
    const left = closeMins - minsOfDay;
    return {
      status: 'LIVE',
      label: 'Market Live',
      detail: 'NSE F&O Trading Session Active (09:15–15:30 IST)',
      countdownText: `Closes in ${formatDuration(left)}`,
      istClock: ist,
    };
  }

  if (isWeekday && minsOfDay >= preOpenMins && minsOfDay < openMins) {
    const left = openMins - minsOfDay;
    return {
      status: 'PRE_OPEN',
      label: 'Pre-Open',
      detail: 'NSE Pre-Open Session · Market opens at 09:15 IST',
      countdownText: `Opens in ${formatDuration(left)}`,
      istClock: ist,
    };
  }

  // Market Closed: compute next weekday 09:15 IST
  let daysUntilNext = 0;
  if (!isWeekday || minsOfDay > closeMins) {
    if (ist.weekday === 5 && minsOfDay > closeMins) {
      daysUntilNext = 3; // Fri after close -> Mon
    } else if (ist.weekday === 6) {
      daysUntilNext = 2; // Sat -> Mon
    } else if (ist.weekday === 0) {
      daysUntilNext = 1; // Sun -> Mon
    } else {
      daysUntilNext = 1; // Mon-Thu after close -> next day
    }
  }

  const minsUntilOpen = daysUntilNext * 24 * 60 + (openMins - minsOfDay);
  const nextDayLabel =
    daysUntilNext === 0
      ? 'Today 09:15 IST'
      : daysUntilNext === 1
      ? 'Tomorrow 09:15 IST'
      : 'Mon 09:15 IST';

  return {
    status: 'CLOSED',
    label: 'Market Closed',
    detail: `NSE Cash & F&O Closed · Next Open ${nextDayLabel}`,
    countdownText: `Opens in ${formatDuration(Math.max(1, minsUntilOpen))}`,
    istClock: ist,
  };
}

/**
 * Computes the current week's NSE Nifty 50 expiry prefix (Tuesday expiry cycle).
 * - Weekly Tuesday format: NIFTY<YY><M><DD> (e.g., NIFTY26D15 for 15 Dec 2026)
 * - Monthly last-Tuesday format: NIFTY<YY><MMM> (e.g., NIFTY26DEC for 29 Dec 2026)
 */
export function getCurrentWeekNiftyExpiry(now: Date = new Date()): NiftyExpiryInfo {
  const ist = getIstNow(now);
  const minsOfDay = ist.hour * 60 + ist.minute;

  // Tuesday = 2
  let daysToTue = (2 - ist.weekday + 7) % 7;
  // If today is Tuesday after 15:30 IST market close, roll forward to next Tuesday
  if (daysToTue === 0 && minsOfDay > 15 * 60 + 30) {
    daysToTue = 7;
  }

  const expiryUtc = new Date(Date.UTC(ist.year, ist.month - 1, ist.day + daysToTue));
  const expYear = expiryUtc.getUTCFullYear();
  const expMonth = expiryUtc.getUTCMonth(); // 0-11
  const expDay = expiryUtc.getUTCDate();

  // Check if adding 7 days moves into the next month -> Monthly Expiry
  const nextWeek = new Date(Date.UTC(expYear, expMonth, expDay + 7));
  const isMonthly = nextWeek.getUTCMonth() !== expMonth;

  const yy = String(expYear).slice(-2);
  const dd = String(expDay).padStart(2, '0');

  const prefix = isMonthly
    ? `NIFTY${yy}${MONTH_ABBR[expMonth]}`
    : `NIFTY${yy}${WEEKLY_MONTH_CODE[expMonth]}${dd}`;

  const formattedDate = `${dd} ${MONTH_DISPLAY[expMonth]} ${expYear} (Tue)`;
  return { prefix, formattedDate, isMonthly };
}

const WEEKLY_CODE_TO_MONTH_IDX: Record<string, number> = {
  '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '6': 5,
  '7': 6, '8': 7, '9': 8, O: 9, N: 10, D: 11,
};

function getLastTuesdayDayOfMonth(year: number, monthIdx: number): number {
  const lastDay = new Date(Date.UTC(year, monthIdx + 1, 0));
  const wd = lastDay.getUTCDay();
  const diff = (wd - 2 + 7) % 7; // Tuesday = 2
  return lastDay.getUTCDate() - diff;
}

/**
 * Converts an NSE/Kite contract symbol into a broker-terminal readable label.
 * Examples:
 * - "NIFTY26D2225950CE" -> "NIFTY 22 Dec 25950 CE"
 * - "NIFTY26DEC25950PE" -> "NIFTY 29 Dec 25950 PE"
 * - "NIFTY2610625500CE" -> "NIFTY 06 Jan 25500 CE"
 */
export function formatBrokerStrikeLabel(symbol: string): string {
  if (!symbol) return '';
  const weekly = symbol.match(/^([A-Z]+?)(\d{2})([1-9OND])(\d{2})(\d+)(CE|PE)$/);
  if (weekly) {
    const [, root, , mCode, dd, strike, side] = weekly;
    const mIdx = WEEKLY_CODE_TO_MONTH_IDX[mCode];
    if (mIdx !== undefined) {
      return `${root} ${dd} ${MONTH_DISPLAY[mIdx]} ${strike} ${side}`;
    }
  }
  const monthly = symbol.match(/^([A-Z]+?)(\d{2})([A-Z]{3})(\d+)(CE|PE)$/);
  if (monthly) {
    const [, root, yy, mAbbr, strike, side] = monthly;
    const mIdx = MONTH_ABBR.indexOf(mAbbr);
    if (mIdx !== -1) {
      const fullYear = 2000 + Number(yy);
      const dd = String(getLastTuesdayDayOfMonth(fullYear, mIdx)).padStart(2, '0');
      return `${root} ${dd} ${MONTH_DISPLAY[mIdx]} ${strike} ${side}`;
    }
    return `${root} ${mAbbr} ${strike} ${side}`;
  }
  return symbol;
}

