// Add public transport to a tour from sites/<id>/transit.json: station waypoints, walking links to the
// street network, and a fixed-time "ride" link for every pair of stations on a line (and for changes between lines).
//
// Usage: node tools/add-transit.mjs <site-id> [--write]
// Run it after tools/osm-network.mjs --write, which replaces the paths (it is safe to run again: it first
// removes what it added before). Without --write it only prints a report.
//
// transit.json:
//   overhead     {waitSeconds, liftSeconds}: added to every ride (average wait; lifts down and up with a pushchair)
//   stations     [{id, name, pos}] new waypoints, or [{id, stop: true, short}] for a station that is already a stop
//   lines        [{name, label, mode, stations: [ids in order], perStopSeconds | hopSeconds: [...]}]
//   transfers    [{at: station id, seconds}] where the lines can be changed
//   walkLinks    {maxMetres, count, scenic}: each new station is linked to its nearest street nodes
// A ride takes `overhead + time on the train` (+ change time, wait and a second train for a change), not scaled by
// walking pace, and the app can switch rides off ("Use public transport").
import fs from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const id = process.argv[2];
const WRITE = process.argv.includes('--write');
if (!id) { console.error('Usage: node tools/add-transit.mjs <site-id> [--write]'); process.exit(2); }
const tourFile = root + `tours/${id}.json`;
const tour = JSON.parse(fs.readFileSync(tourFile, 'utf8'));
const cfg = JSON.parse(fs.readFileSync(root + `sites/${id}/transit.json`, 'utf8'));
const hv = (a, b) => { const R = 6371000, r = x => x * Math.PI / 180; const dl = r(b[0] - a[0]), dn = r(b[1] - a[1]); const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };

const newIds = new Set(cfg.stations.filter(s => !s.stop).map(s => s.id));
const stopIds = new Set(tour.stops.map(s => s.id));
for (const s of cfg.stations) if (s.stop && !stopIds.has(s.id)) { console.error(`station ${s.id} is marked as a stop but the tour has no such stop`); process.exit(1); }

// Start clean: remove earlier stations, their links and all rides.
tour.waypoints = tour.waypoints.filter(w => !newIds.has(w.id));
tour.paths = tour.paths.filter(e => !(e[5] && e[5].ride) && !newIds.has(e[0]) && !newIds.has(e[1]));
for (const s of cfg.stations) if (!s.stop) tour.waypoints.push({ id: s.id, name: s.name, pos: s.pos });

const posOf = (sid) => (tour.waypoints.find(w => w.id === sid) || tour.stops.find(s => s.id === sid)).pos;
const nameOf = (sid) => { const s = cfg.stations.find(x => x.id === sid); return s?.short || s?.name?.replace(/ metro$/, '') || (tour.stops.find(x => x.id === sid) || {}).name || sid; };

// Walking links from each new station to the nearest street nodes (waypoints made by osm-network.mjs, and outdoor stops).
const wl = cfg.walkLinks || { maxMetres: 500, count: 2, scenic: 0.2 };
const street = [...tour.waypoints.filter(w => !newIds.has(w.id)), ...tour.stops.filter(s => s.kind !== 'intro' && !s.building)];
let walks = 0;
for (const s of cfg.stations.filter(x => !x.stop)) {
  const near = street.map(n => ({ n, d: hv(s.pos, n.pos) })).sort((a, b) => a.d - b.d).filter(x => x.d < wl.maxMetres).slice(0, wl.count);
  if (!near.length) console.error(`WARNING: ${s.id} has no street node within ${wl.maxMetres} m: it cannot be reached on foot`);
  for (const { n } of near) { tour.paths.push([s.id, n.id, wl.scenic, `To ${s.name}`]); walks++; }
}

// Ride links.
const over = (cfg.overhead?.waitSeconds ?? 90) + (cfg.overhead?.liftSeconds ?? 150);
const wait = cfg.overhead?.waitSeconds ?? 90;
const hop = (line, i) => line.hopSeconds ? line.hopSeconds[i] : line.perStopSeconds;
const between = (line, a, b) => { const i = line.stations.indexOf(a), j = line.stations.indexOf(b); let t = 0; for (let k = Math.min(i, j); k < Math.max(i, j); k++) t += hop(line, k); return t; };
const mins = (sec) => Math.round(sec / 60);
let rides = 0;
const have = new Set();
const addRide = (a, b, seconds, line, text) => {
  const key = [a, b].sort().join('|');
  if (have.has(key)) return;
  have.add(key);
  const mode = cfg.lines.find(l => l.name === line.split('+')[0])?.mode || 'ride';
  tour.paths.push([a, b, 0, text, null, { ride: { seconds: Math.round(seconds), mode, line } }]);
  rides++;
};
for (const L of cfg.lines) {
  for (let i = 0; i < L.stations.length; i++) for (let j = i + 1; j < L.stations.length; j++) {
    const a = L.stations[i], b = L.stations[j], k = j - i, sec = over + between(L, a, b);
    addRide(a, b, sec, L.name, `${L.label} from ${nameOf(a)} to ${nameOf(b)} (${k} stop${k > 1 ? 's' : ''}, about ${mins(sec)} min with the wait and the lifts)`);
  }
}
// Changes: between two lines at a shared station, so a ride from A on one line to B on the other.
for (const T of cfg.transfers || []) {
  const lines = cfg.lines.filter(l => l.stations.includes(T.at));
  for (const X of lines) for (const Y of lines) {
    if (X === Y || cfg.lines.indexOf(X) > cfg.lines.indexOf(Y)) continue;
    for (const a of X.stations) for (const b of Y.stations) {
      if (a === T.at || b === T.at || X.stations.includes(b) && Y.stations.includes(a) && a === b) continue;
      if (X.stations.includes(b) || Y.stations.includes(a)) continue; // reachable on one line already
      const sec = over + between(X, a, T.at) + T.seconds + wait + between(Y, T.at, b);
      addRide(a, b, sec, `${X.name}+${Y.name}`, `${X.label} from ${nameOf(a)} to ${nameOf(T.at)}, change to ${Y.label} for ${nameOf(b)} (about ${mins(sec)} min with the waits, the change and the lifts)`);
    }
  }
}
console.log(`${cfg.stations.filter(s => !s.stop).length} new stations, ${walks} walking links, ${rides} ride links`);
if (WRITE) { fs.writeFileSync(tourFile, JSON.stringify(tour, null, 1) + '\n'); console.log(`wrote ${tourFile}`); }
