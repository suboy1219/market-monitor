const { test } = require('node:test');
const assert = require('node:assert/strict');
const { historyStart } = require('../packages/core/dist');
const { parseSinaFutureHistory, parseTencentHistory, parseVixHistory, parseTreasuryHistory, parseSinaForexHistory, parseCoinLoreHistory, fetchStablecoinHistory } = require('../packages/public-market/dist/historySources');
const now = Date.parse('2026-11-26T12:00:00Z'), DAY = 86400000;
const request = { kind: 'index', id: 'ndx', range: '6mo' };

test('SPCX history uses verified unadjusted Tencent equity bars with Yahoo blocked', async () => {
  const { fetchPublicHistory } = require('../packages/public-market/dist');
  const { spcx } = require('./fixtures/stock-feeds.cjs');
  const code = 'usSPCX.OQ', info = spcx.split('"')[1].split('~'), requests = [];
  const target = { kind: 'stock', id: 'SPCX', range: '1mo' };
  const raw = { code: 0, data: { [code]: { qt: { [code]: info }, day: [
    ['2026-11-30', '138', '137.92'], ['2026-12-01', '139.20', '137.5'], ['2026-12-02', '999', '999'],
  ] } } };
  const history = await fetchPublicHistory(target, {
    getJson: async url => { requests.push(url); assert.match(url, /gtimg\.cn\/.*param=usSPCX\.OQ,day,,,400$/); return raw; },
    getText: async url => { assert.equal(url, 'https://qt.gtimg.cn/q=usSPCX'); return spcx; },
  }, Date.parse('2026-12-02T12:00:00Z'));
  assert.equal(requests.length, 1); assert.equal(history.demo, false);
  assert.deepEqual(history.points.map(point => [point.date, point.close]), [['2026-11-30', 137.92], ['2026-12-01', 137.5]]);
  assert.match(history.source, /SPCX\.OQ.*未复权/);
  info[2] = 'SPCE.OQ'; assert.throws(() => parseTencentHistory(target, raw), /identity/);
  info[2] = 'SPCX.OQ'; info[35] = 'HKD'; assert.throws(() => parseTencentHistory(target, raw), /currency/);
});

test('Sina history preserves NQ futures identity and discards a changing current daily bar', () => {
  const raw = ['2026-11-24', '2026-11-25', '2026-11-26'].map((date,i) => ({ date, close: String(20000+i*100) }));
  const result = parseSinaFutureHistory(request, raw, now);
  assert.equal(result.points.length, 2); assert.equal(result.points.at(-1).close, 20100);
  assert.equal(result.points[0].ts, Date.parse('2026-11-24T00:00Z')); assert.match(result.source, /NQ 连续期货/);
  assert.throws(() => parseSinaFutureHistory({ ...request, id:'sp500' }, raw, now), /identity/);
  assert.equal(result.demo, false);
});

test('new stock histories discover NYSE and HK identities and reject unknown or fund types', async () => {
  const { fetchPublicHistory } = require('../packages/public-market/dist');
  const { tencentStock } = require('./fixtures/stock-feeds.cjs');
  for (const [symbol, code, patch] of [['UBER', 'usUBER.N', { 2: 'UBER.N' }], ['UUUU', 'usUUUU.AM', { 2: 'UUUU.AM' }], ['9999.HK', 'hk09999', {}]]) {
    const text = tencentStock(symbol, patch), info = text.split('"')[1].split('~'), requests = [];
    const target = { kind: 'stock', id: symbol, range: '1mo' };
    const raw = { code: 0, data: { [code]: { qt: { [code]: info }, day: [['2026-11-25', '90', '91']] } } };
    const result = await fetchPublicHistory(target, {
      getText: async url => { requests.push(url); return text; },
      getJson: async url => { requests.push(url); assert.ok(url.includes(`param=${code},day,,,400`)); return raw; },
    }, now);
    assert.equal(requests.length, 2); assert.equal(result.id, symbol); assert.equal(result.points[0].close, 91);
    for (const type of ['', 'GP-ETF', 'GP-FUND']) {
      info[symbol.endsWith('.HK') ? 63 : 56] = type;
      assert.throws(() => parseTencentHistory(target, raw, now), /equity type/);
    }
  }
});

test('raw stock history keeps currency, share-class identity and completed bars, never adjusted prices', () => {
  const target = { ...request, kind:'stock', id:'AAPL' }, code='usAAPL.OQ', info=[];
  info[2]='AAPL.OQ'; info[35]='USD'; info[56]='GP';
  const raw={ code:0, data:{[code]:{ qt:{[code]:info},day:[['2026-11-24','350','351'],['2026-11-25','354','355.58'],['2026-11-26','999','999']]}}};
  const result=parseTencentHistory(target,raw,now);
  assert.equal(result.points.at(-1).close,355.58); assert.equal(result.points.length,2); assert.match(result.source,/未复权/);
  info[35]='HKD'; assert.throws(()=>parseTencentHistory(target,raw,now),/currency/);info[35]='USD';
  info[2]='MSFT.OQ'; assert.throws(()=>parseTencentHistory(target,raw,now),/identity/);info[2]='AAPL.OQ';
  raw.data[code].qfqday=raw.data[code].day;delete raw.data[code].day;
  assert.throws(()=>parseTencentHistory(target,raw,now),/identity/);
});

test('Cboe histories retain recent records beyond the first 800 rows and convert TYX to percent yields', () => {
  const rows=Array.from({length:1000},(_,i)=>{const date=new Date(now-(1000-i)*DAY);return `${date.getUTCMonth()+1}/${date.getUTCDate()}/${date.getUTCFullYear()},10,20,5,18`;});
  const vix=parseVixHistory({...request,id:'vix'},'DATE,OPEN,HIGH,LOW,CLOSE\n'+rows.join('\n'),now);
  assert.equal(vix.points.at(-1).date,'2026-11-25'); assert.ok(vix.points.length>100);
  const yieldHistory=parseTreasuryHistory({...request,id:'ust30'},'DATE,TYX\n11/24/2026,52.92\n11/25/2026,52.35\n',now);
  assert.equal(yieldHistory.points.at(-1).close,5.235);assert.match(yieldHistory.source,/收益率 %/);
  assert.throws(()=>parseTreasuryHistory({...request,id:'gold'},'DATE,TYX\n',now),/identity/);
});

test('FX and BTC history retain own quote units and source dates without unfinished records', () => {
  const fx=parseSinaForexHistory({...request,id:'hkdcny'},'2026-11-24,0.8,0.7,0.9,0.85,|2026-11-25,0.85,0.8,0.9,0.86,|2026-11-26,9,9,9,9,',now);
  assert.equal(fx.points.at(-1).close,0.86); assert.match(fx.source,/离岸 CNH/);
  const stamp=Date.parse('2026-11-25T00:00Z')/1000, current=stamp+86400;
  const btc=parseCoinLoreHistory({...request,id:'btc'},{[stamp]:[stamp,60000,61000,59000,60500,1],[current]:[current,999,999,999,999,1]},now);
  assert.equal(btc.points.length,1);assert.equal(btc.points[0].close,60500);assert.equal(btc.points[0].ts,stamp*1000);
});

test('stablecoin archives load their own CNY values with bounded concurrency and reuse saved dates', async () => {
  const target={...request,id:'usdtrmb',range:'1mo'};
  let active=0, peak=0, calls=0;
  const transport={getText:async()=>'',getJson:async url=>{
    calls++;active++;peak=Math.max(peak,active);await new Promise(resolve=>setImmediate(resolve));active--;
    const date=url.match(/\d{4}-\d{2}-\d{2}/)[0];return {date,usdt:{cny:6.98},usdc:{cny:7.02},usd:{cny:9}};
  }};
  const first=await fetchStablecoinHistory(target,transport,now);
  assert.ok(first.points.every(p=>p.close===6.98));assert.match(first.source,/日度参考价（非实时）/);
  assert.equal(first.points[0].date,new Date(historyStart('1mo',now)).toISOString().slice(0,10));
  assert.ok(peak>1&&peak<=10);assert.equal(first.errors.length,0);
  calls=0;const again=await fetchStablecoinHistory(target,transport,now,{cached:first});
  assert.ok(calls<=3);assert.equal(again.points.at(-1).ts,first.points.at(-1).ts);
  const controller=new AbortController();controller.abort();
  const offline=await fetchStablecoinHistory(target,transport,now,{cached:first,signal:controller.signal});
  assert.deepEqual(offline.points,first.points);
  const usdc=await fetchStablecoinHistory({...target,id:'usdcrmb'},transport,now);
  assert.ok(usdc.points.every(p=>p.close===7.02));
});

test('missing stablecoin archive dates stay missing, and a gap is never labeled a daily change', async () => {
  const target={...request,id:'usdtrmb',range:'1mo'};
  const result=await fetchStablecoinHistory(target,{getText:async()=>'',getJson:async url=>{
    const date=url.match(/\d{4}-\d{2}-\d{2}/)[0];
    if(date==='2026-11-20')return {date:'2026-11-19',usdt:{cny:999}};
    return {date,usdt:{cny:6.98}};
  }},now);
  assert.equal(result.points.some(p=>p.date==='2026-11-20'),false);
  assert.equal(result.points.find(p=>p.date==='2026-11-21').change,null);
  assert.ok(result.errors.length>0);
});
