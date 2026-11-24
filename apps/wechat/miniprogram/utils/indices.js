const core = require('../shared/index.js');

// WeChat has its own display catalog. Other clients keep the complete shared catalog.
const supported = new Set(['vix', 'cnnfg', 'ndx', 'gold', 'dxy', 'oil', 'ust30', 'hkdcny', 'hsi', 'hstech', 'hscei', 'sp500', 'dji', 'ixic']);
const INDEX_CATALOG = core.INDEX_CATALOG.filter(item => supported.has(item.key));

function normalizeIndexWatchlist(value) {
  return core.normalizeIndexWatchlist(value).filter(item => supported.has(item.key));
}
function normalizeEnabled(value) {
  return core.normalizeEnabled(value).filter(key => supported.has(key));
}
function parseSnapshot(raw) {
  const snapshot = core.parseSnapshot(raw);
  return { ...snapshot, quotes: snapshot.quotes.filter(quote => supported.has(quote.key)) };
}
async function fetchIndexSnapshot(baseUrl, transport) {
  const snapshot = await core.fetchIndexSnapshot(baseUrl, transport);
  const quotes = snapshot.quotes.filter(quote => supported.has(quote.key));
  if (!quotes.length) throw new Error('行情服务暂未返回有效报价');
  return { ...snapshot, quotes };
}
function saveIndexTarget(value, originalKey, key, alias) {
  if (!supported.has(key) || (originalKey !== null && !supported.has(originalKey))) throw new Error('请从微信支持的行情目录选择标的');
  return core.saveIndexTarget(normalizeIndexWatchlist(value), originalKey, key, alias);
}

module.exports = {
  INDEX_CATALOG, normalizeIndexWatchlist, normalizeEnabled, parseSnapshot, fetchIndexSnapshot, saveIndexTarget,
  validateApiUrl: core.validateApiUrl, mergeQuotes: core.mergeQuotes,
  buildManagedIndexRows(quotes, enabled, list, everySec) {
    return core.buildManagedIndexRows(quotes, normalizeEnabled(enabled), normalizeIndexWatchlist(list), everySec);
  },
};
