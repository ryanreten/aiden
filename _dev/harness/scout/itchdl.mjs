// Free / name-your-own-price itch.io download WITHOUT login (the "No thanks, just take me to the downloads" flow).
// usage: node itchdl.mjs <game-url> <upload-name-substring> <outfile> [maxBytes]
import fs from 'node:fs';
const [,, GAME, NAME, OUT, MAXB] = process.argv;
const MAX = Number(MAXB || 157286400);
const jar = new Map();
const UA = 'Mozilla/5.0';
function cookieHeader() { return [...jar].map(([k, v]) => k + '=' + v).join('; '); }
function storeCookies(res) {
  const sc = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const c of sc) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
}
async function get(url, opts = {}) {
  const res = await fetch(url, { redirect: 'follow', ...opts, headers: { 'User-Agent': UA, Cookie: cookieHeader(), ...(opts.headers || {}) } });
  storeCookies(res);
  return res;
}
function csrf(html) {
  let m = html.match(/name="csrf_token" value="([^"]*)"/) || html.match(/value="([^"]*)" name="csrf_token"/);
  return m && m[1];
}
const page = await (await get(GAME)).text();
const tok = csrf(page);
const r1 = await get(GAME + '/download_url', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'csrf_token=' + encodeURIComponent(tok) });
const j1 = await r1.json();
console.log('download page url ok:', !!j1.url);
const dl = await (await get(j1.url)).text();
const tok2 = csrf(dl);
// each upload block
let uploadId = null;
for (const m of dl.matchAll(/data-upload_id="(\d+)"[\s\S]*?title="([^"]*)"/g)) { if (m[2].includes(NAME)) { uploadId = m[1]; break; } }
console.log('upload id', uploadId);
if (!uploadId) process.exit(2);
const key = decodeURIComponent(j1.url.split('/download/')[1]);
const fileUrl = GAME + '/file/' + uploadId + '?source=game_download';
const r2 = await get(fileUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'csrf_token=' + encodeURIComponent(tok2) });
const j2 = await r2.json();
console.log(JSON.stringify(j2).slice(0,300)); const u = new URL(j2.url);
console.log('final host', u.protocol + '//' + u.host);
if (u.protocol !== 'https:') throw new Error('not https');
const fr = await fetch(j2.url, { headers: { 'User-Agent': UA } });
const len = Number(fr.headers.get('content-length') || 0);
console.log('content-length', len);
if (len > MAX) throw new Error('over cap');
const buf = Buffer.from(await fr.arrayBuffer());
if (buf.length > MAX) throw new Error('over cap');
fs.writeFileSync(OUT, buf);
console.log('wrote', OUT, buf.length, 'bytes; magic', buf.subarray(0, 4).toString('hex'));
