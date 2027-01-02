// Service Worker: hält die Dateien der App für den Start ohne Netz bereit.
// Erst Netz, dann Speicher: mit Netz kommt immer der neueste Stand.
// Daten aus Supabase werden hier nicht gespeichert (das macht js/db.js).
const SPEICHER = 'homezation-1';
// Neue Dateien der App hier eintragen
const DATEIEN = [
  './', 'index.html', 'style.css', 'config.js', 'manifest.webmanifest',
  'js/app.js', 'js/auth.js', 'js/db.js', 'js/ui.js', 'js/mengen.js', 'js/zutaten.js', 'js/version.js',
  'js/views/einkauf.js', 'js/views/vorrat.js', 'js/views/rezepte.js', 'js/views/plan.js',
  'js/views/einstellungen.js', 'js/views/rezeptform.js', 'js/views/kochmodus.js', 'js/views/tage.js',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
const CDN = 'https://cdn.jsdelivr.net';
const BIBLIOTHEK = CDN + '/npm/@supabase/supabase-js@2/+esm';
const GEDULD = 3000; // ms, dann hilft bei schwachem Netz der Speicher

// Die Bibliothek lädt weitere Module nach; alle müssen mit in den Speicher
async function holeModul(speicher, url, gesehen = new Set()) {
  if (gesehen.has(url)) return;
  gesehen.add(url);
  const antwort = await fetch(url);
  if (!antwort.ok) throw new Error(url);
  const text = await antwort.clone().text();
  await speicher.put(url, antwort);
  const importe = [...text.matchAll(/(?:from|import)\s*["'](\/npm\/[^"']+)["']/g)];
  await Promise.all(importe.map((m) => holeModul(speicher, CDN + m[1], gesehen)));
}

self.addEventListener('install', (ereignis) => ereignis.waitUntil((async () => {
  const speicher = await caches.open(SPEICHER);
  await speicher.addAll(DATEIEN.map((d) => new Request(d, { cache: 'reload' })));
  await holeModul(speicher, BIBLIOTHEK);
  await self.skipWaiting();
})()));

self.addEventListener('activate', (ereignis) => ereignis.waitUntil((async () => {
  for (const name of await caches.keys()) {
    if (name.startsWith('homezation-') && name !== SPEICHER) await caches.delete(name);
  }
  await self.clients.claim();
})()));

async function antworte(ereignis) {
  const { request } = ereignis;
  const eigen = new URL(request.url).origin === location.origin;
  const speicher = await caches.open(SPEICHER);
  const alt = await speicher.match(request, { ignoreSearch: eigen });
  const neu = fetch(request.url, eigen ? { cache: 'no-cache' } : {}).then(async (antwort) => {
    if (antwort.ok) await speicher.put(request, antwort.clone());
    return antwort;
  });
  if (!alt) return neu;
  ereignis.waitUntil(neu.catch(() => {}));
  const spaet = new Promise((fertig) => setTimeout(() => fertig(alt), GEDULD));
  return Promise.race([neu.then((a) => (a.ok ? a : alt), () => alt), spaet]);
}

self.addEventListener('fetch', (ereignis) => {
  const url = new URL(ereignis.request.url);
  if (ereignis.request.method !== 'GET' || (url.origin !== location.origin && url.origin !== CDN)) return;
  ereignis.respondWith(antworte(ereignis));
});
