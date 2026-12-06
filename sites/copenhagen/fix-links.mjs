// Post-processing after tools/osm-network.mjs: the old hand-drawn links between building stops and
// far-off places (a 487 m straight line from City Hall to Vor Frue Kirke, for example) are replaced by
// short links from each building stop to the nearest street nodes. Run: node sites/copenhagen/fix-links.mjs
import fs from 'node:fs';
const f = new URL('../../tours/copenhagen.json', import.meta.url).pathname;
const t = JSON.parse(fs.readFileSync(f, 'utf8'));
const hv = (a, b) => Math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 62800);
const pos = (id) => (t.waypoints.find(w => w.id === id) || t.stops.find(s => s.id === id))?.pos;
const isStop = (id) => t.stops.some(s => s.id === id);
let removed = 0;
t.paths = t.paths.filter(e => {
  if (e[5]?.ride || String(e[0]).startsWith('st-') || String(e[1]).startsWith('st-')) return true;
  const stopEnd = isStop(e[0]) || isStop(e[1]);
  if (stopEnd && hv(pos(e[0]), pos(e[1])) > 70) { removed++; return false; }
  return true;
});
const street = t.waypoints.filter(w => /^w\d+$/.test(w.id));
const has = (id) => t.paths.filter(e => (e[0] === id || e[1] === id) && !e[5]?.ride && !String(e[0]).startsWith('st-') && !String(e[1]).startsWith('st-')).length;
let added = 0;
for (const s of t.stops) {
  if (s.kind === 'intro') continue;
  const need = s.building ? 2 : 1;
  const near = street.map(n => ({ n, d: hv(s.pos, n.pos) })).sort((a, b) => a.d - b.d).slice(0, need * 3);
  const mine = t.paths.filter(e => (e[0] === s.id || e[1] === s.id) && hv(pos(e[0]), pos(e[1])) <= 70 && !e[5]?.ride);
  const have = mine.filter(e => street.some(n => n.id === e[0] || n.id === e[1])).length;
  for (const { n, d } of near) {
    if (have + added >= need * 99) break;
    if (s.building && d > 150) break;
    if (!s.building && have > 0) break;
    if (t.paths.some(e => (e[0] === s.id && e[1] === n.id) || (e[1] === s.id && e[0] === n.id))) continue;
    t.paths.push([s.id, n.id, 0.3, s.building ? `Entrance to ${s.name}` : '']);
    added++;
    if (s.building && t.paths.filter(e => e[0] === s.id || e[1] === s.id).filter(e => street.some(w => w.id === e[0] || w.id === e[1])).length >= 2) break;
    if (!s.building) break;
  }
}
console.log('removed long stop links:', removed, 'added street links:', added);
fs.writeFileSync(f, JSON.stringify(t, null, 1) + '\n');
