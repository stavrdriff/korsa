// Повідомляє Bing (та інші пошуковики IndexNow) про нові й змінені сторінки — звідти їх бере ChatGPT і Copilot.
// Запускати ПІСЛЯ деплою: пошуковик перевіряє файл-ключ на живому сайті.
//   npm run indexnow                      — усі сторінки з карти сайту
//   npm run indexnow -- --since 2026-11-29 — лише ті, що змінились від цієї дати (lastmod у sitemap.xml)
//   npm run indexnow -- metalevi-rolety.html rolety.html — конкретні сторінки
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const SITE_URL = String(process.env.SITE_URL || 'https://korsadnipro.in.ua').replace(/\/$/, '');
const HOST = new URL(SITE_URL).host;

const keyFile = fs.readdirSync(PUBLIC_DIR).find((name) => /^[0-9a-f]{32}\.txt$/.test(name));
if (!keyFile) throw new Error('Немає файлу-ключа public/<32 hex>.txt');
const key = keyFile.slice(0, -4);
const keyLocation = `${SITE_URL}/${keyFile}`;

const args = process.argv.slice(2);
const sinceAt = args.indexOf('--since');
const since = sinceAt >= 0 ? args[sinceAt + 1] : '';
const pages = args.filter((arg, i) => !arg.startsWith('--') && !(sinceAt >= 0 && i === sinceAt + 1));

const sitemap = fs.readFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), 'utf8');
const entries = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)].map((m) => ({ url: m[1], lastmod: m[2] || '' }));

let urls;
if (pages.length) urls = pages.map((p) => (/^https?:\/\//.test(p) ? p : `${SITE_URL}/${p.replace(/^\/+/, '')}`));
else if (since) urls = entries.filter((e) => e.lastmod >= since).map((e) => e.url);
else urls = entries.map((e) => e.url);

if (!urls.length) {
  console.log('Немає сторінок для відправки.');
  process.exit(0);
}

// Пошуковик відхилить запит, якщо ключа ще немає на сайті — перевіряємо самі, щоб пояснити по-людськи
const live = await fetch(keyLocation).then(async (r) => (r.ok ? (await r.text()).trim() : ''), () => '');
if (live !== key) {
  console.error(`Файл-ключ ${keyLocation} ще не на сайті. Спершу задеплойте, потім запустіть знову.`);
  process.exit(1);
}

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key, keyLocation, urlList: urls }),
});
const answer = { 200: 'прийнято', 202: 'прийнято, ключ перевіряється', 400: 'помилка запиту', 403: 'ключ не підійшов', 422: 'адреси не з цього сайту', 429: 'забагато запитів, спробуйте пізніше' };
console.log(`IndexNow: ${res.status} ${answer[res.status] || await res.text()} — сторінок: ${urls.length}`);
if (res.status >= 300) process.exit(1);
