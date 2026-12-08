// Монголбанкны ханш (USD, CNY, RUB) + Татварын ерөнхий газрын (mta.gov.mn) мэдээ, татварын календарь → feed.json
// GitHub Actions дээр 30 мин тутам ажиллана. Түлхүүр/нууц үг шаардахгүй. Эх сурвалж түр унавал хуучин утга хэвээр үлдэнэ.
import { writeFileSync, readFileSync } from 'node:fs';
const UA = { 'User-Agent': 'Mozilla/5.0 (team-links feed bot)', Accept: 'application/json, text/plain, */*' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, opt = {}) {
  let err;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { ...opt, headers: { ...UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(25000) });
      if (!r.ok) throw new Error(r.status + ' ' + url);
      return await r.json();
    } catch (e) { err = e; await sleep(3000 * (i + 1)); }
  }
  throw err;
}
let old = {}; try { old = JSON.parse(readFileSync('feed.json', 'utf8')); } catch {}
const out = { src: { rates: 'mongolbank.mn', news: 'mta.gov.mn' } };
const ubDate = (d = new Date()) => new Date(d.getTime() + 8 * 3600e3).toISOString().slice(0, 10);
const num = s => +String(s || '').replace(/,/g, '');

// 1) Монголбанкны албан ханш
try {
  const end = ubDate(), start = ubDate(new Date(Date.now() - 12 * 86400e3));
  const j = await get(`https://www.mongolbank.mn/mn/currency-rates/data?startDate=${start}&endDate=${end}`, {
    method: 'POST', headers: { 'X-Requested-With': 'XMLHttpRequest', Origin: 'https://www.mongolbank.mn', Referer: 'https://www.mongolbank.mn/mn/currency-rates' }
  });
  const rows = (j.data || []).filter(x => x.RATE_DATE && num(x.USD)).sort((a, b) => a.RATE_DATE.localeCompare(b.RATE_DATE));
  const last = rows.at(-1), prev = rows.filter(x => x.RATE_DATE < last.RATE_DATE).reverse().find(x => x.USD !== last.USD || x.CNY !== last.CNY) || rows.at(-2);
  const pick = x => x && ({ USD: num(x.USD), CNY: num(x.CNY), RUB: num(x.RUB) });
  out.rates = { date: last.RATE_DATE, ...pick(last), prev: pick(prev) };
} catch (e) { console.log('::warning::Монголбанк: ' + e.message); out.rates = old.rates; }

// 2) ТЕГ-ын сүүлийн мэдээ
try {
  const j = await get('https://mta.gov.mn/api/article?type=ARTICLES&pageSize=8&deleted=false');
  out.news = (j.data?.list || []).filter(x => x.id && x.title).slice(0, 8)
    .map(x => ({ t: String(x.title).replace(/\s+/g, ' ').trim().slice(0, 180), d: String(x.date || x.createdDate || '').slice(0, 10), id: x.id }));
} catch (e) { console.log('::warning::mta мэдээ: ' + e.message); out.news = old.news; }

// 3) Татварын календарь (сайтад хуучин оных байдаг тул сар бүрийн хамгийн сүүлийн жилийнхийг жил бүр давтагдана гэж үзнэ)
try {
  const j = await get('https://mta.gov.mn/api/article?pageSize=999&deleted=false&currentPage=1&type=EVENTS&subType=DISCUSSION');
  const ev = (j.data?.list || []).filter(x => x.title && x.startTime && x.endTime).map(x => ({ t: String(x.title).replace(/\s+/g, ' ').trim().slice(0, 140), s: x.startTime.slice(0, 10), e: x.endTime.slice(0, 10) }))
    .filter(x => (new Date(x.e) - new Date(x.s)) / 86400e3 <= 45);
  const maxY = {}; ev.forEach(x => { const m = x.e.slice(5, 7); maxY[m] = Math.max(maxY[m] || 0, +x.e.slice(0, 4)); });
  const seen = new Set();
  out.cal = ev.filter(x => +x.e.slice(0, 4) === maxY[x.e.slice(5, 7)]).map(x => ({ t: x.t, s: x.s.slice(5), e: x.e.slice(5) }))
    .filter(x => { const k = x.t + x.e; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => a.e.localeCompare(b.e));
} catch (e) { console.log('::warning::mta календарь: ' + e.message); out.cal = old.cal; }

if (!out.rates && !out.news && !out.cal) { console.log('::warning::Ямар ч эх сурвалж татагдсангүй'); process.exit(0); }
const strip = o => JSON.stringify({ ...o, fetched: undefined });
if (strip(out) === strip(old)) { console.log('Өөрчлөлтгүй'); process.exit(0); }
out.fetched = new Date().toISOString();
writeFileSync('feed.json', JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out).slice(0, 800));
