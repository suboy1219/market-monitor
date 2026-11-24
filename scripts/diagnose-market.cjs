const fs = require('node:fs/promises');
const path = require('node:path');
const { INDEX_CATALOG, isStale, parseSnapshot, parseStockSnapshot, stockIdentity } = require('../packages/core/dist');
const { fetchProvider } = require('../services/market-api/dist/providers');
const { fetchStockProvider } = require('../services/market-api/dist/stocks');

const STOCKS = ['AAPL', 'MSFT', 'NVDA', '0700.HK', '9988.HK'];

async function diagnoseMarket({
  indices = () => fetchProvider({ MARKET_PROVIDER: 'development' }),
  stocks = symbols => fetchStockProvider(symbols, { MARKET_PROVIDER: 'development' }),
} = {}) {
  const startedAt = Date.now();
  let indexResult, stockResult;
  try { indexResult = await indices(); }
  catch { indexResult = { quotes: [], errors: ['指数行情源请求失败'] }; }
  // Keep this after index collection to avoid adding concurrent Yahoo fallback traffic.
  try { stockResult = await stocks(STOCKS); }
  catch { stockResult = { quotes: [], errors: ['个股行情源请求失败'] }; }
  if (indexResult.demo || stockResult.demo) throw new Error('真实行情诊断不接受演示数据');
  const now = Date.now();
  const indexQuotes = parseSnapshot({ ok: true, ...indexResult }, now).quotes;
  const stockQuotes = parseStockSnapshot({ ok: true, ...stockResult }, STOCKS, now).quotes;
  const row = (key, name, quote, everySec = 60) => ({
    key, name, status: !quote ? 'missing' : isStale(quote, now, everySec) ? 'stale' : 'fresh',
    last: quote?.last ?? null, change: quote?.change ?? null, changePct: quote?.changePct ?? null,
    source: quote?.source ?? null, sourceTime: quote ? new Date(quote.ts).toISOString() : null,
    ageSeconds: quote ? Math.max(0, Math.floor((now - quote.ts) / 1000)) : null,
  });
  const indexRows = INDEX_CATALOG.map(def => ({
    ...row(def.key, def.name, indexQuotes.find(q => q.key === def.key), indexResult.everySec),
    kind: def.kind, valueUnit: def.valueUnit, changeUnit: def.changeUnit,
  }));
  const stockRows = STOCKS.map(symbol => ({
    ...row(stockIdentity(symbol).key, symbol, stockQuotes.find(q => q.symbol === symbol), stockResult.everySec),
    market: stockIdentity(symbol).market, valueUnit: stockIdentity(symbol).currency, changeUnit: 'percent',
  }));
  const summary = rows => ({
    expected: rows.length, available: rows.filter(r => r.status !== 'missing').length,
    missing: rows.filter(r => r.status === 'missing').map(r => r.key),
    stale: rows.filter(r => r.status === 'stale').map(r => r.key),
  });
  return {
    schemaVersion: 1, provider: 'development', checkedAt: new Date(now).toISOString(), durationMs: now - startedAt,
    summary: { indices: summary(indexRows), stocks: summary(stockRows) },
    indices: indexRows, stocks: stockRows,
    sourceIssues: { indices: indexResult.errors || [], stocks: stockResult.errors || [] },
  };
}

module.exports = { diagnoseMarket };

if (require.main === module) {
  (async () => {
    const report = await diagnoseMarket();
    const file = path.resolve(__dirname, '../output/market-diagnostics.json');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(report, null, 2) + '\n', 'utf8');
    console.log(`真实行情诊断 · ${new Date(report.checkedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })}（北京时间）`);
    const statuses = { fresh: '近期报价', stale: '旧报价', missing: '缺失' };
    console.table([...report.indices, ...report.stocks].map(r => ({
      标的: r.name, 状态: statuses[r.status], 数值: r.last ?? '—',
      源时间: r.sourceTime ? new Date(r.sourceTime).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) : '—',
      来源: r.source ?? '—',
    })));
    console.log('源请求问题：', report.sourceIssues);
    console.log('旧报价按源时间判断；休市行情和日度指标也可能标为旧，不等同于请求失败。');
    console.log(`报告：${file}`);
    if (report.summary.indices.missing.length || report.summary.stocks.missing.length) process.exitCode = 1;
  })().catch(() => { console.error('行情诊断失败，请检查构建产物和数据源配置。'); process.exitCode = 1; });
}
