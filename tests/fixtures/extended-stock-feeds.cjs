const { tencentStock } = require('./stock-feeds.cjs');
// Captured public Sina gb_tsla print 2026-12-07, with its own 08:04 EST time.
const sinaTsla = 'var hq_str_gb_tsla="特斯拉,410.6500,-3.32,2026-12-07 21:04:22,-14.1100,420.3050,424.5700,408.3500,498.8300,297.3800,31365754,34614645,1623200050524,1.00,410.650000,0.00,1.47,0.00,0.00,3952757946,61,376.8334,-8.23,-33.82,Dec 07 08:04AM EST,Dec 04 04:00PM EST,424.7600,4870206,1,2026,12942284950.1275,413.1800,361.6792,1974876647.5415,409.0000,410.6500,333426,1796633999";';
const tencentTsla = tencentStock('TSLA', { 3: '410.65', 4: '424.76', 30: '2026-12-04 16:00:01' });
const now = Date.parse('2026-12-07T21:05:00+08:00');
function yahooTsla(session = 'pre') {
  const seconds = time => Date.parse(time) / 1000;
  const day = '2026-12-07', post = session === 'post';
  const ts = seconds(`${day}T${post ? '17:04' : '08:04'}:00-05:00`);
  return { chart: { result: [{ meta: {
    symbol: 'TSLA', currency: 'USD', instrumentType: 'EQUITY', exchangeName: 'NMS', dataGranularity: '1m',
    regularMarketPrice: 410.65, chartPreviousClose: 424.76,
    regularMarketTime: seconds(`${post ? day : '2026-12-04'}T16:00:01-05:00`),
    currentTradingPeriod: {
      pre: { start: seconds(`${day}T04:00:00-05:00`), end: seconds(`${day}T09:30:00-05:00`) },
      regular: { start: seconds(`${day}T09:30:00-05:00`), end: seconds(`${day}T16:00:00-05:00`) },
      post: { start: seconds(`${day}T16:00:00-05:00`), end: seconds(`${day}T20:00:00-05:00`) },
    },
  }, timestamp: [ts - 60, ts, ts + 60], indicators: { quote: [{ close: [375, 376.8334, null] }] } }] } };
}
module.exports = { sinaTsla, tencentTsla, now, yahooTsla };
