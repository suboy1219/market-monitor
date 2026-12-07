// Scheduled market phases, not a live exchange status or a quote session.
// Calendars checked 2026-12-07. Unknown years deliberately return unknown.
// https://www.nyse.com/trade/hours-calendars
// https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-46
// https://www.hkex.com.hk/Services/Trading-hours-and-Severe-Weather-Arrangements/Trading-Hours/Securities-Market?sc_lang=en
// HKEX circulars CT/075/25 (2026) and CT/077/26 (2027).
export type StockSession = 'pre' | 'regular' | 'post' | 'overnight' | 'break' | 'auction' | 'closed' | 'unknown';
interface Calendar { holidays: readonly string[]; halfDays: readonly string[] }
const calendars: Record<string, Calendar> = {
  'US:2026': {
    holidays: ['01-01', '01-19', '02-16', '04-03', '05-25', '06-19', '07-03', '09-07', '11-26', '12-25'],
    halfDays: ['11-27', '12-24'],
  },
  'US:2027': {
    holidays: ['01-01', '01-18', '02-15', '03-26', '05-31', '06-18', '07-05', '09-06', '11-25', '12-24'],
    halfDays: ['11-26'],
  },
  'US:2028': {
    holidays: ['01-17', '02-21', '04-14', '05-29', '06-19', '07-04', '09-04', '11-23', '12-25'],
    halfDays: ['07-03', '11-24'],
  },
  'HK:2026': {
    holidays: ['01-01', '02-17', '02-18', '02-19', '04-03', '04-06', '04-07', '05-01', '05-25', '06-19', '07-01', '10-01', '10-19', '12-25'],
    halfDays: ['02-16', '12-24', '12-31'],
  },
  'HK:2027': {
    holidays: ['01-01', '02-08', '02-09', '03-26', '03-29', '04-05', '05-13', '06-09', '07-01', '09-16', '10-01', '10-08', '12-27'],
    halfDays: ['02-05', '12-24', '12-31'],
  },
};
const labels: Record<StockSession, string> = {
  pre: '盘前', regular: '盘中', post: '盘后', overnight: '夜盘', break: '午休', auction: '收市竞价', closed: '休市', unknown: '时段待确认',
};
// Initialize only when used: clients without Intl can still import other core APIs.
const clocks: Partial<Record<'US' | 'HK', Intl.DateTimeFormat>> = {};
function tradingDay(market: 'US' | 'HK', date: string): boolean | undefined {
  const calendar = calendars[`${market}:${date.slice(0, 4)}`];
  if (!calendar) return undefined;
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return weekday !== 0 && weekday !== 6 && !calendar.holidays.includes(date.slice(5));
}
export function stockSession(market: 'US' | 'HK', now = Date.now()): { phase: StockSession; label: string } {
  const result = (phase: StockSession) => ({ phase, label: labels[phase] });
  if (!Number.isFinite(now)) return result('unknown');
  let parts: Intl.DateTimeFormatPart[];
  try {
    const clock = clocks[market] ||= new Intl.DateTimeFormat('en-US', { timeZone: market === 'US' ? 'America/New_York' : 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    parts = clock.formatToParts(now);
  } catch { return result('unknown'); }
  const part = (type: string) => parts.find(p => p.type === type)?.value || '';
  const date = `${part('year')}-${part('month')}-${part('day')}`;
  const minute = Number(part('hour')) * 60 + Number(part('minute'));
  const day = tradingDay(market, date);
  if (day === undefined) return result('unknown');
  if (market === 'US' && now >= Date.parse('2026-12-07T02:00:00Z')) {
    // 21:00 belongs to the next calendar day's session, never the next
    // available trading day: Friday/Saturday and holiday eves stay closed.
    if (minute >= 21 * 60) {
      const next = new Date(Date.parse(`${date}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
      const nextDay = tradingDay(market, next);
      return result(nextDay === undefined ? 'unknown' : nextDay ? 'overnight' : 'closed');
    }
    if (minute < 4 * 60) return result(day ? 'overnight' : 'closed');
  }
  if (!day) return result('closed');
  const half = calendars[`${market}:${date.slice(0, 4)}`].halfDays.includes(date.slice(5));
  if (market === 'US') {
    const close = (half ? 13 : 16) * 60;
    // The 2027 Christmas observed holiday also shortens the previous late session.
    const lateClose = half || date === '2027-12-23' ? 17 * 60 : 20 * 60;
    if (minute < 4 * 60 || minute >= lateClose) return result('closed');
    if (minute < 9 * 60 + 30) return result('pre');
    return result(minute < close ? 'regular' : 'post');
  }
  const close = (half ? 12 : 16) * 60;
  if (minute < 9 * 60 || minute >= close + 10) return result('closed');
  if (minute < 9 * 60 + 30) return result('pre');
  if (minute >= close) return result('auction');
  if (minute >= 12 * 60 && minute < 13 * 60) return result('break');
  return result('regular');
}
