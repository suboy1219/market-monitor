import { stockSession, StockQuote } from '@market-monitor/core';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const sinaStockCode = (symbol: string) => `gb_${symbol.replace('-', '$').toLowerCase()}`;

// Sina's extended print has its own New York timestamp (minute precision).
// The full Beijing timestamp supplies only the year, never the quote time.
function printTime(value: string, envelope: string): number {
  const match = /^(\w{3}) (\d{2}) (\d{2}):(\d{2})(AM|PM) (EST|EDT)$/.exec(value);
  if (!match || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(envelope)) throw Error('Missing extended source time');
  const month = months.indexOf(match[1]) + 1, hour = Number(match[3]);
  if (!month || hour < 1 || hour > 12 || Number(match[4]) > 59) throw Error('Invalid extended source time');
  const envelopeTs = Date.parse(`${envelope.replace(' ', 'T')}+08:00`);
  if (!Number.isFinite(envelopeTs) || new Date(envelopeTs + 8 * 3600000).toISOString().slice(0, 19) !== envelope.replace(' ', 'T')) throw Error('Invalid source date');
  const year = Number(envelope.slice(0, 4)), offset = match[6] === 'EDT' ? '-04:00' : '-05:00';
  const format = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  for (const candidate of [year + 1, year, year - 1]) {
    const local = `${candidate}-${String(month).padStart(2, '0')}-${match[2]}T${String(hour % 12 + (match[5] === 'PM' ? 12 : 0)).padStart(2, '0')}:${match[4]}`;
    const ts = Date.parse(`${local}:00${offset}`);
    if (!Number.isFinite(ts) || ts > envelopeTs + 60000 || envelopeTs - ts > 7 * 86400000) continue;
    const parts = format.formatToParts(ts), part = (type: string) => parts.find(p => p.type === type)?.value;
    if (`${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}` === local) return ts;
  }
  throw Error('Invalid extended source time');
}

// Verified gb_tsla response 2026-12-07: [21] extended price, [24] extended
// print time, [25] regular print time, [1] regular close. Do not trust [3]
// as a print time or use this untyped feed to establish an equity's identity.
export function parseSinaExtendedStocks(text: string, regularQuotes: readonly StockQuote[], now = Date.now()): StockQuote[] {
  const result: StockQuote[] = [];
  for (const quote of regularQuotes) {
    if (quote.market !== 'US' || quote.quoteSession && quote.quoteSession !== 'regular') continue;
    const prefix = `var hq_str_${sinaStockCode(quote.symbol)}="`, start = text.indexOf(prefix);
    if (start < 0) continue;
    const end = text.indexOf('"', start + prefix.length);
    if (end < 0) continue;
    const fields = text.slice(start + prefix.length, end).split(',');
    const last = Number(fields[21]), close = Number(fields[1]);
    if (!fields[21] || !Number.isFinite(last) || last <= 0 || !Number.isFinite(close) || close <= 0 || Math.abs(close - quote.last) > 0.011) continue;
    try {
      const ts = printTime(fields[24] || '', fields[3] || ''), regularTs = printTime(fields[25] || '', fields[3] || '');
      const phase = stockSession('US', ts).phase;
      if (ts <= quote.ts || ts <= regularTs || ts > now + 60000 || Math.abs(regularTs - quote.ts) > 5 * 60000 || !['pre', 'post'].includes(phase)) continue;
      result.push({ ...quote, last, change: last - close, changePct: (last / close - 1) * 100, ts,
        quoteSession: phase as 'pre' | 'post', source: `Sina ${quote.symbol} · ${phase === 'pre' ? '盘前' : '盘后'} · USD · 源时间 America/New_York（分钟）` });
    } catch { /* Missing/invalid print times cannot refresh an old close. */ }
  }
  return result;
}
