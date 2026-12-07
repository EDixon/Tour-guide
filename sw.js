// Offline cache: everything the app needs is cached on first visit; afterwards it runs with no signal.
const VERSION = 'tg-v34';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'planner.js', 'directions.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/maskable-512.png', 'tours/index.json', 'tours/wrest-park.json', 'tours/wrest-park.map.json', 'tours/wrest-park.photos.json',
  'tours/karnak.json', 'tours/karnak.map.json', 'tours/karnak.photos.json', 'tours/frederiksborg.json', 'tours/frederiksborg.map.json',
  'tours/frederiksborg.photos.json', 'tours/copenhagen.json', 'tours/copenhagen.map.json', 'tours/copenhagen.landmarks.json', 'tours/frederiksborg.landmarks.json', 'assistant/llm.js', 'assistant/prompt.js',
  'assistant/maths.js', 'assistant/retrieve.js', 'assistant/knowledge.js', 'knowledge/wrest-park/notes.md', 'knowledge/wrest-park/dates.json',
  'knowledge/reference/rulers/notes.md', 'knowledge/reference/rulers/dates.json', 'knowledge/reference/habsburgs/notes.md',
  'knowledge/reference/habsburgs/dates.json', 'knowledge/reference/garden-styles/notes.md', 'knowledge/reference/garden-styles/dates.json',
  'knowledge/reference/farm-machinery/notes.md', 'knowledge/reference/farm-machinery/dates.json', 'knowledge/karnak/notes.md',
  'knowledge/karnak/dates.json', 'knowledge/frederiksborg/notes.md', 'knowledge/frederiksborg/dates.json', 'knowledge/copenhagen/notes.md',
  'knowledge/copenhagen/dates.json', 'knowledge/reference/oldenburgs/notes.md', 'knowledge/reference/oldenburgs/dates.json',
  'knowledge/reference/nordic-wars/notes.md', 'knowledge/reference/nordic-wars/dates.json', 'knowledge/reference/northern-renaissance/notes.md',
  'knowledge/reference/northern-renaissance/dates.json', 'knowledge/reference/early-astronomy/notes.md',
  'knowledge/reference/early-astronomy/dates.json', 'knowledge/reference/egyptian-temples/notes.md',
  'knowledge/reference/egyptian-temples/dates.json', 'knowledge/reference/egyptian-gods/notes.md', 'knowledge/reference/egyptian-gods/dates.json',
  'knowledge/reference/denmark-history/notes.md', 'knowledge/reference/denmark-history/dates.json', 'knowledge/reference/denmark-history/timeline.json', 'knowledge/reference/world-context/notes.md', 'knowledge/reference/world-context/dates.json', 'knowledge/reference/world-context/timeline.json', 'knowledge/reference/britain-history/notes.md', 'knowledge/reference/britain-history/dates.json', 'knowledge/reference/britain-history/timeline.json', 'knowledge/reference/egypt-history/notes.md', 'knowledge/reference/egypt-history/dates.json', 'knowledge/reference/egypt-history/timeline.json',
  'knowledge/reference/ancient-building/notes.md', 'knowledge/reference/ancient-building/dates.json',
];
// Photos: fetched best-effort after the essentials, so one slow or missing image can never stop the app installing.
const IMAGES = [
  'tours/frederiksborg/img/audience-chamber.jpg', 'tours/frederiksborg/img/bath-house.jpg', 'tours/frederiksborg/img/bohr-arms.jpg',
  'tours/frederiksborg/img/bridge-lion.jpg', 'tours/frederiksborg/img/cascade-axis.jpg', 'tours/frederiksborg/img/chancellery-building.jpg',
  'tours/frederiksborg/img/chapel-nave.jpg', 'tours/frederiksborg/img/compenius-bellows.jpg', 'tours/frederiksborg/img/compenius-organ-case.jpg',
  'tours/frederiksborg/img/compenius-pipes.jpg', 'tours/frederiksborg/img/courtyard-gargoyle.jpg', 'tours/frederiksborg/img/diana-statue.jpg',
  'tours/frederiksborg/img/frederick-ii-knieper.jpg', 'tours/frederiksborg/img/frederik-vii-statue-close.jpg',
  'tours/frederiksborg/img/garden-top-winter.jpg', 'tours/frederiksborg/img/gate-tower-spire.jpg',
  'tours/frederiksborg/img/great-hall-card-tapestry.jpg', 'tours/frederiksborg/img/great-hall-ceiling.jpg',
  'tours/frederiksborg/img/great-hall-whole.jpg', 'tours/frederiksborg/img/hansen-riddersalen.jpg',
  'tours/frederiksborg/img/herluf-trolles-tower.jpg', 'tours/frederiksborg/img/inner-courtyard.jpg', 'tours/frederiksborg/img/knobbly-limes.jpg',
  'tours/frederiksborg/img/kroyer-men-of-industry.jpg', 'tours/frederiksborg/img/lake-first-island.jpg',
  'tours/frederiksborg/img/lake-towers-close.jpg', 'tours/frederiksborg/img/neptune-fountain.jpg', 'tours/frederiksborg/img/north-front.jpg',
  'tours/frederiksborg/img/outer-island-gateway.jpg', 'tours/frederiksborg/img/parterre-scrolls.jpg', 'tours/frederiksborg/img/rose-stucco-deer.jpg',
  'tours/frederiksborg/img/sphaera-whole.jpg', 'tours/frederiksborg/img/stag-chandelier.jpg', 'tours/frederiksborg/img/staldgade-street.jpg',
  'tours/frederiksborg/img/torvet-gulls.jpg', 'tours/frederiksborg/img/torvet-statue-lake.jpg', 'tours/frederiksborg/img/vigdis-arms.jpg',
  'tours/karnak/img/akhmenu-column.jpg', 'tours/karnak/img/akhmenu-front.jpg', 'tours/karnak/img/akhmenu-saint-column.jpg',
  'tours/karnak/img/bab-el-amara.jpg', 'tours/karnak/img/botanical-garden-reliefs.jpg', 'tours/karnak/img/brick-ramp-kids.jpg',
  'tours/karnak/img/brick-ramp-look.jpg', 'tours/karnak/img/brick-ramp.jpg', 'tours/karnak/img/bubastite-portal.jpg',
  'tours/karnak/img/bubastite-relief-wall.jpg', 'tours/karnak/img/cachette-court.jpg', 'tours/karnak/img/colossus-princess.jpg',
  'tours/karnak/img/court-rams.jpg', 'tours/karnak/img/eighth-pylon.jpg', 'tours/karnak/img/first-pylon-facade.jpg',
  'tours/karnak/img/hall-central-aisle.jpg', 'tours/karnak/img/hall-clerestory-grille.jpg', 'tours/karnak/img/hall-column-drums.jpg',
  'tours/karnak/img/hall-papyrus-capital.jpg', 'tours/karnak/img/hall-window-toddler.jpg', 'tours/karnak/img/hatshepsut-obelisk-standing.jpg',
  'tours/karnak/img/hatshepsut-obelisk-walls.jpg', 'tours/karnak/img/hatshepsut-pyramidion-relief.jpg', 'tours/karnak/img/hearing-ear-columns.jpg',
  'tours/karnak/img/heh-figure-white-chapel.jpg', 'tours/karnak/img/heraldic-lotus-pillar.jpg', 'tours/karnak/img/khonsu-baboon.jpg',
  'tours/karnak/img/khonsu-court.jpg', 'tours/karnak/img/khonsu-hall-roof.jpg', 'tours/karnak/img/lake-from-southeast.jpg',
  'tours/karnak/img/lake-palms.jpg', 'tours/karnak/img/middle-kingdom-court-slabs.jpg', 'tours/karnak/img/mk-court-obelisk.jpg',
  'tours/karnak/img/nectanebo-east-gate.jpg', 'tours/karnak/img/north-wall-horses.jpg', 'tours/karnak/img/north-wall-view.jpg',
  'tours/karnak/img/obelisk-top-and-scarab.jpg', 'tours/karnak/img/opet-temple.jpg', 'tours/karnak/img/ptah-gates.jpg',
  'tours/karnak/img/ptah-sekhmet.jpg', 'tours/karnak/img/pylon-flagstaff-slots.jpg', 'tours/karnak/img/pylon-square-holes.jpg',
  'tours/karnak/img/quay-landing-stage.jpg', 'tours/karnak/img/ram-avenue-view.jpg', 'tours/karnak/img/ram-chin-statuette-kids.jpg',
  'tours/karnak/img/ram-chin-statuette.jpg', 'tours/karnak/img/ramesses-iii-court.jpg', 'tours/karnak/img/ramesses-iii-entrance.jpg',
  'tours/karnak/img/red-chapel-view.jpg', 'tours/karnak/img/sacred-lake-pool.jpg', 'tours/karnak/img/sanctuary-doorway.jpg',
  'tours/karnak/img/sanctuary-interior.jpg', 'tours/karnak/img/scarab-and-plinth.jpg', 'tours/karnak/img/scarab-closeup.jpg',
  'tours/karnak/img/second-pylon-colossus-view.jpg', 'tours/karnak/img/sety-chariot-relief.jpg', 'tours/karnak/img/sety-ii-obelisk-kids.jpg',
  'tours/karnak/img/sety-ii-obelisk.jpg', 'tours/karnak/img/sety-ii-shrine-front.jpg', 'tours/karnak/img/shoshenq-smiting.jpg',
  'tours/karnak/img/southern-pylons-line.jpg', 'tours/karnak/img/taharqa-column.jpg', 'tours/karnak/img/thutmose-i-obelisk-standing.jpg',
  'tours/karnak/img/thutmose-smiting.jpg', 'tours/karnak/img/white-chapel-view.jpg', 'tours/wrest-park/img/aeneas-anchises-group.jpg',
  'tours/wrest-park/img/ancient-altars.jpg', 'tours/wrest-park/img/atlas-statue.jpg', 'tours/wrest-park/img/bath-house-ruin.jpg',
  'tours/wrest-park/img/bath-house-thatch.jpg', 'tours/wrest-park/img/bowling-front.jpg', 'tours/wrest-park/img/bowling-urns.jpg',
  'tours/wrest-park/img/brown-column-photo.jpg', 'tours/wrest-park/img/ceres-statue.jpg', 'tours/wrest-park/img/chinese-bridge.jpg',
  'tours/wrest-park/img/chinese-temple-roof.jpg', 'tours/wrest-park/img/chinese-temple.jpg', 'tours/wrest-park/img/conservatory-palms.jpg',
  'tours/wrest-park/img/diana-greyhound.jpg', 'tours/wrest-park/img/east-half-house.jpg', 'tours/wrest-park/img/fountain-ladies.jpg',
  'tours/wrest-park/img/italian-garden-beds.jpg', 'tours/wrest-park/img/jemima-statue.jpg', 'tours/wrest-park/img/leg-of-mutton-lake.jpg',
  'tours/wrest-park/img/long-water-pavilion.jpg', 'tours/wrest-park/img/meleager-atalanta-group.jpg', 'tours/wrest-park/img/mercury-cupid.jpg',
  'tours/wrest-park/img/mermaid-basin-statue.jpg', 'tours/wrest-park/img/mithraic-altar.jpg', 'tours/wrest-park/img/oldpark-bulrushes.jpg',
  'tours/wrest-park/img/oldpark-geese.jpg', 'tours/wrest-park/img/oldpark-water.jpg', 'tours/wrest-park/img/orangery-cherubs.jpg',
  'tours/wrest-park/img/orangery-fireplace.jpg', 'tours/wrest-park/img/orangery-front.jpg', 'tours/wrest-park/img/parterre-axis-view.jpg',
  'tours/wrest-park/img/pavilion-dome-inside.jpg', 'tours/wrest-park/img/pavilion-long-water.jpg', 'tours/wrest-park/img/pavilion-round-windows.jpg',
  'tours/wrest-park/img/pavilion-shell.jpg', 'tours/wrest-park/img/petit-trianon-log-house.jpg', 'tours/wrest-park/img/round-pond-fountain.jpg',
  'tours/wrest-park/img/silsoe-institute-view.jpg', 'tours/wrest-park/img/sundial-axis-view.jpg', 'tours/wrest-park/img/sundial-girl-bird.jpg',
  'tours/wrest-park/img/sundial-gnomon-arms.jpg', 'tours/wrest-park/img/sundial-statues-ring.jpg', 'tours/wrest-park/img/venus-adonis-group.jpg',
  'tours/wrest-park/img/west-half-house.jpg',
];
self.addEventListener('install', (e) => {
  // cache: 'reload' bypasses the browser's HTTP cache so an update never caches stale files.
  e.waitUntil(caches.open(VERSION).then(async c => {
    await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
    // Images one at a time, three in flight, ignoring failures.
    const queue = IMAGES.slice();
    await Promise.all([0, 1, 2].map(async () => { for (let f; (f = queue.shift());) { try { await c.add(new Request(f, { cache: 'reload' })); } catch (err) { /* best effort */ } } }));
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network-first for app shell and tour index so updates and new tours show immediately when online;
// cache-first (with background refresh) for heavy map/photo/knowledge data; full offline fallback for both.
const FRESH_RE = /\/($|index\.html|app\.js|planner\.js|style\.css|tours\/index\.json)$/;
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    if (FRESH_RE.test(url.pathname)) {
      try {
        const fresh = await fetch(e.request, { cache: 'no-cache' });
        if (fresh.ok) cache.put(e.request, fresh.clone());
        return fresh;
      } catch {
        return (await cache.match(e.request, { ignoreSearch: true })) || new Response('Offline and not cached', { status: 503 });
      }
    }
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; }).catch(() => null);
    return hit || (await net) || new Response('Offline and not cached', { status: 503 });
  }));
});
