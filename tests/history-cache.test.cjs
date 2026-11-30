const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const esbuild=require('esbuild');
const moduleForTest={exports:{}};
vm.runInNewContext(esbuild.buildSync({entryPoints:['apps/android/src/historyCache.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text,{module:moduleForTest,exports:moduleForTest.exports});
const {readHistoryCache,writeHistoryCache}=moduleForTest.exports;
const request={kind:'stock',id:'AAPL',range:'6mo'},source='native:public-https:v1';
const date=new Date(Date.now()-86400000).toISOString().slice(0,10),ts=Date.parse(`${date}T00:00Z`);
const snapshot={...request,schemaVersion:1,points:[{date,ts,close:355.58,change:1}],source:'Tencent fixture',demo:false,errors:[]};
function store(){const data=new Map();return {data,getItem:async key=>data.get(key)??null,setItem:async(key,value)=>{data.set(key,value);},multiRemove:async keys=>{for(const key of keys)data.delete(key);}};}

test('history survives a new reader and retains prices, source dates and source identity',async()=>{
  const storage=store();await writeHistoryCache(storage,source,request,snapshot);
  const restored=await readHistoryCache(storage,source,request);
  assert.equal(restored.points[0].ts,ts);assert.equal(restored.points[0].close,355.58);
  assert.equal(await readHistoryCache(storage,'other source',request),null);
  assert.equal(await readHistoryCache(storage,source,{...request,id:'MSFT'}),null);
  assert.equal(await readHistoryCache(storage,source,{...request,range:'1mo'}),null);
});

test('empty and corrupt history cannot erase previously saved records',async()=>{
  const storage=store();await writeHistoryCache(storage,source,request,snapshot);
  await writeHistoryCache(storage,source,request,{...snapshot,points:[]});
  assert.equal((await readHistoryCache(storage,source,request)).points.length,1);
  const key=[...storage.data.keys()].find(key=>key.startsWith('market-monitor:history:v1:'));
  storage.data.set(key,'{broken');assert.equal(await readHistoryCache(storage,source,request),null);
});

test('history cache bounds disk entries and evicts only its own keys, preserving user preferences',async()=>{
  const storage=store();storage.data.set('market-monitor:preferences:v1','keep');
  for(let i=0;i<50;i++){const target={...request,id:`STK${i}`};await writeHistoryCache(storage,source,target,{...snapshot,...target});}
  assert.equal([...storage.data.keys()].filter(key=>key.startsWith('market-monitor:history:v1:')).length,48);
  assert.equal(storage.data.get('market-monitor:preferences:v1'),'keep');
  assert.equal(await readHistoryCache(storage,source,{...request,id:'STK0'}),null);
  assert.ok(await readHistoryCache(storage,source,{...request,id:'STK49'}));
});
