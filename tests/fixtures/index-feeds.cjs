// Field layouts verified against public Tencent/Sina HTTPS responses.
const day = '2026-11-20', time = '16:08:32';
const chinaTs = Date.parse(`${day}T${time}+08:00`);
const bondTs = Date.parse('2026-11-20T00:08:12Z');
function tencentHK(code, price = '22219.65') {
  const fields = Array(34).fill('0');
  Object.assign(fields, { 0: '100', 1: 'name', 2: code, 3: price, 4: '22383.74', 30: `${day.replaceAll('-', '/')} ${time}` });
  return `v_hk${code}="${fields.join('~')}";`;
}
function sinaUS(code, price, previous) {
  const fields = Array(30).fill('0');
  Object.assign(fields, { 0: 'name', 1: price, 3: `${day} ${time}`, 26: previous });
  return `var hq_str_gb_${code}="${fields.join(',')}";`;
}
const tencent = ['HSI', 'HSTECH', 'HSCEI'].map(code => tencentHK(code)).join('\n');
const sina = [
  'var hq_str_hf_NQ="20000,0,0,0,0,0,16:08:32,19900,0,0,0,0,2026-11-20,name";',
  'var hq_str_hf_GC="2700,0,0,0,0,0,16:08:32,2600,0,0,0,0,2026-11-20,name";',
  'var hq_str_hf_CL="70,0,0,0,0,0,16:08:32,69,0,0,0,0,2026-11-20,name";',
  'var hq_str_DINIW="16:08:32,103,0,102,0,0,0,0,0,name,2026-11-20";',
  'var hq_str_fx_shkdcnh="16:08:32,0.91,0,0.90,0,0,0,0,0,name,0,0,0,0,0,0,,2026-11-20";',
  'var hq_str_b_VIX="VIX spot,28.28,1.91,7.24,,,2026-11-20,16:08:32,28.16,26.37,34.95,27.49,0";',
  `var hq_str_globalbd_us30yt="US30Y,5.251,5.25,5.251,5.251,5.251,0,0,0,0,0,${bondTs / 1000},2026-11-19,19:08:12,2056-11-15,5.375,2,101.867,US";`,
  sinaUS('$inx', '6000', '5900'), sinaUS('$dji', '44000', '43800'), sinaUS('ixic', '19500', '19600'),
].join('\n');
module.exports = { tencent, sina, tencentHK, sinaUS, chinaTs, bondTs };
