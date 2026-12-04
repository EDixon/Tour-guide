// Offline cache: everything the app needs is cached on first visit; afterwards it runs with no signal.
const VERSION = 'tg-v20';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'planner.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png',
  'tours/index.json', 'tours/wrest-park.json', 'tours/wrest-park.map.json', 'tours/wrest-park.photos.json', 'tours/karnak.json', 'tours/karnak.map.json', 'tours/karnak.photos.json',
  'tours/frederiksborg.json', 'tours/frederiksborg.map.json',
  'tours/frederiksborg.photos.json', 'knowledge/frederiksborg/notes.md', 'knowledge/frederiksborg/dates.json',
  'tours/frederiksborg/img/audience-chamber.jpg', 'tours/frederiksborg/img/bath-house.jpg', 'tours/frederiksborg/img/bohr-arms.jpg', 'tours/frederiksborg/img/bridge-lion.jpg', 'tours/frederiksborg/img/cascade-axis.jpg', 'tours/frederiksborg/img/chancellery-building.jpg', 'tours/frederiksborg/img/chapel-nave.jpg', 'tours/frederiksborg/img/compenius-bellows.jpg', 'tours/frederiksborg/img/compenius-organ-case.jpg', 'tours/frederiksborg/img/compenius-pipes.jpg', 'tours/frederiksborg/img/courtyard-gargoyle.jpg', 'tours/frederiksborg/img/diana-statue.jpg', 'tours/frederiksborg/img/frederick-ii-knieper.jpg', 'tours/frederiksborg/img/frederik-vii-statue-close.jpg', 'tours/frederiksborg/img/garden-top-winter.jpg', 'tours/frederiksborg/img/gate-tower-spire.jpg', 'tours/frederiksborg/img/great-hall-card-tapestry.jpg', 'tours/frederiksborg/img/great-hall-ceiling.jpg', 'tours/frederiksborg/img/great-hall-whole.jpg', 'tours/frederiksborg/img/hansen-riddersalen.jpg', 'tours/frederiksborg/img/herluf-trolles-tower.jpg', 'tours/frederiksborg/img/inner-courtyard.jpg', 'tours/frederiksborg/img/knobbly-limes.jpg', 'tours/frederiksborg/img/kroyer-men-of-industry.jpg', 'tours/frederiksborg/img/lake-first-island.jpg', 'tours/frederiksborg/img/lake-towers-close.jpg', 'tours/frederiksborg/img/neptune-fountain.jpg', 'tours/frederiksborg/img/north-front.jpg', 'tours/frederiksborg/img/outer-island-gateway.jpg', 'tours/frederiksborg/img/parterre-scrolls.jpg', 'tours/frederiksborg/img/rose-stucco-deer.jpg', 'tours/frederiksborg/img/sphaera-whole.jpg', 'tours/frederiksborg/img/stag-chandelier.jpg', 'tours/frederiksborg/img/staldgade-street.jpg', 'tours/frederiksborg/img/torvet-gulls.jpg', 'tours/frederiksborg/img/torvet-statue-lake.jpg', 'tours/frederiksborg/img/vigdis-arms.jpg',
  'assistant/llm.js', 'assistant/prompt.js', 'assistant/maths.js', 'assistant/retrieve.js', 'assistant/knowledge.js',
  'knowledge/wrest-park/notes.md', 'knowledge/wrest-park/dates.json', 'knowledge/reference/rulers/notes.md', 'knowledge/reference/rulers/dates.json',
  'knowledge/reference/habsburgs/notes.md', 'knowledge/reference/habsburgs/dates.json',
  'knowledge/reference/garden-styles/notes.md', 'knowledge/reference/garden-styles/dates.json',
  'knowledge/reference/farm-machinery/notes.md', 'knowledge/reference/farm-machinery/dates.json',
  'knowledge/karnak/notes.md', 'knowledge/karnak/dates.json',
  'knowledge/reference/egyptian-temples/notes.md', 'knowledge/reference/egyptian-temples/dates.json',
  'knowledge/reference/egyptian-gods/notes.md', 'knowledge/reference/egyptian-gods/dates.json',
  'knowledge/reference/ancient-building/notes.md', 'knowledge/reference/ancient-building/dates.json',
];
self.addEventListener('install', (e) => {
  // cache: 'reload' bypasses the browser's HTTP cache so an update never caches stale files.
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Cache first (works offline); refresh the cache in the background when online.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; }).catch(() => null);
    return hit || (await net) || new Response('Offline and not cached', { status: 503 });
  }));
});
