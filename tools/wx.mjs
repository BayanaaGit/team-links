// weather.gov.mn-ээс Улаанбаатарын (станц 292) одоогийн болон урьдчилсан мэдээг татаж wx.json болгоно.
// Сайт өөр домэйноос уншихыг (CORS) хаадаг тул GitHub Actions дээр ажиллана. Түлхүүр/нууц үг шаардахгүй.
import { writeFileSync } from 'node:fs';
const SID = 292, BASE = 'https://weather.gov.mn/api/get/';
const H = { Origin: 'https://weather.gov.mn', Referer: 'https://weather.gov.mn/', 'User-Agent': 'Mozilla/5.0 (team-links weather bot)' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function post(p) {
  let err;
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(BASE + p, { method: 'POST', headers: H, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(p + ' ' + r.status); return await r.json(); }
    catch (e) { err = e; await sleep(3000 * (i + 1)); }
  }
  throw err;
}
const out = { src: 'weather.gov.mn', sid: SID, fetched: new Date().toISOString() };
// Үзэгдлийн код → нэр (XML-ээс)
const names = {};
try {
  const x = await (await fetch(BASE + 'forecasts', { headers: H })).text();
  for (const m of x.matchAll(/<phenoId(Day|Night)>(\d+)<\/phenoId\1>\s*<pheno\1>([^<]*)<\/pheno\1>/g)) names[m[2]] = m[3].trim();
} catch (e) { console.log('xml', e.message); }
const nm = id => names[id] || '';
try {
  const a = (await post('obs/aws')).aws.find(x => x.sid === SID);
  if (a && Number.isFinite(+a.ttt)) out.now = { t: +a.ttt, feel: Math.round(+a.ttt_feels), wind: a.wind_speed, at: a.ptu_date || a.access_date };
} catch (e) { console.log('aws', e.message); }
if (!out.now) try {
  const a = (await post('obs/data')).obs_data.find(x => x.sid === SID);
  if (a && Number.isFinite(+a.ttt)) out.now = { t: +a.ttt, feel: Math.round(+a.ttt_feels), wind: a.wind_speed, at: a.ptu_date || a.access_date };
} catch (e) { console.log('obs', e.message); }
try {
  const d = (await post('forecast/day')).fore_day.find(x => x.sid === SID);
  if (d) out.today = { day: d.tem_d, feel: d.tem_d_feel, ww: d.ww_d, txt: nm(d.ww_d), wind: d.wnd_d };
} catch (e) { console.log('day', e.message); }
try {
  const f = (await post('forecast/5day')).fore_5day.filter(x => x.sid === SID).sort((a, b) => a.fore_date.localeCompare(b.fore_date))[0];
  if (f) out.next = { date: f.fore_date, night: f.tem_n, day: f.tem_d, txtN: nm(f.ww_n), txtD: nm(f.ww_d) };
} catch (e) { console.log('5day', e.message); }
if (!out.now && !out.today) { console.log('::warning::weather.gov.mn-ээс мэдээ авч чадсангүй — хуучин wx.json хэвээр үлдэнэ'); process.exit(0); }
writeFileSync('wx.json', JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out));
