// Set before mounting App. The host also uses this identity for quote caches.
export let MARKET_DATA_SOURCE = '';
export function setSource(source: string) { MARKET_DATA_SOURCE = source; }
