import { stockIdentity } from '@market-monitor/core';

const usSuffixes = ['.OQ', '.N', '.AM', '.A', '.P', '.K'];

export function tencentStockCode(symbol: string): string {
  return symbol.endsWith('.HK') ? `hk${symbol.slice(0, -3).padStart(5, '0')}` : `us${symbol.replace('-', '.')}`;
}

export function tencentStockFields(text: string, symbol: string): string[] | null {
  const prefix = `v_${tencentStockCode(symbol)}="`, start = text.indexOf(prefix);
  if (start < 0) return null;
  const end = text.indexOf('"', start + prefix.length);
  return end < 0 ? null : text.slice(start + prefix.length, end).split('~');
}

// Verified against Tencent equity, ETF and HK fund responses (2026-12-02).
// The type marker lives at different offsets in the US and HK layouts.
// Fail closed on absent/unknown types rather than relying on a symbol whitelist.
export function tencentEquityCode(symbol: string, fields: readonly unknown[]): string {
  const identity = stockIdentity(symbol), us = identity.market === 'US';
  const expected = us ? identity.symbol.replace('-', '.') : identity.symbol.slice(0, -3).padStart(5, '0');
  if (us ? !usSuffixes.some(suffix => fields[2] === expected + suffix) : fields[2] !== expected) throw new Error('Tencent equity identity mismatch');
  if (fields[us ? 35 : 75] !== identity.currency) throw new Error('Tencent equity currency mismatch');
  if (fields[us ? 56 : 63] !== 'GP') throw new Error('Not a supported Tencent equity type');
  return `${us ? 'us' : 'hk'}${fields[2]}`;
}

export function tencentHistoryCodes(symbol: string): string[] {
  const code = tencentStockCode(symbol);
  return symbol.endsWith('.HK') ? [code] : usSuffixes.map(suffix => code + suffix);
}
