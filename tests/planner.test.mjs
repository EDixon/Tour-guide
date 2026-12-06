// Run with: node tests/planner.test.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { buildModel, plan, defaultSettings, legs, BREAK_ID, stopCurve, setHere, HERE_ID, setExit, EXIT_ID, pauseEnergy, cafeStops, nearestCafes, pramless, planDay, retimeDay } from '../planner.js';

const tour = JSON.parse(readFileSync(new URL('../tours/wrest-park.json', import.meta.url)));
const model = buildModel(tour);
const base = defaultSettings(tour);
const S = (over = {}) => ({ ...base, ...over, weights: { ...base.weights, ...(over.weights || {}) } });
const NOW = 11 * 3600; // 11:00 in seconds
const mk = (mins, extra = {}) => ({ from: 'vc', deadlineS: NOW + mins * 60, E0: 1, drainMult: 1, visited: {}, skipped: {}, pinned: {}, ...extra });

let passed = 0;
function test(name, fn) {
  const t = Date.now();
  try { fn(); passed++; console.log(`ok   ${name} (${Date.now() - t} ms)`); }
  catch (e) { console.log(`FAIL ${name}\n     ${e.message}`); process.exitCode = 1; }
}
const fmt = s => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`;
function show(p) {
  return p.steps.map(s => s.type === 'break' ? `[café ${fmt(s.arrive)}]` : `${s.id}(${s.bullets.length}/${s.total})${s.leg.scenic ? '~' : ''}`).join(' → ') + ` → exit ${fmt(p.finish)}`;
}

test('quietBefore pulls a crowded stop earlier', () => {
  const k = JSON.parse(readFileSync(new URL('../tours/karnak.json', import.meta.url)));
  const at = (t) => { const m = buildModel(t); const p = plan(m, { from: t.start, deadlineS: 8.5 * 3600 + 180 * 60, E0: 1, visited: {}, skipped: {}, pinned: {} }, defaultSettings(t), 8.5 * 3600); return p.steps.find(s => s.id === 'hypostyle')?.arrive ?? Infinity; };
  const plain = structuredClone(k); for (const s of plain.stops) delete s.quietBefore;
  const withQ = at(k), without = at(plain);
  assert.ok(withQ <= 9.5 * 3600, `hall reached at ${fmt(withQ)}, expected before 09:30`);
  assert.ok(withQ <= without, `quietBefore should not make the hall later (${fmt(withQ)} vs ${fmt(without)})`);
});

test('tour file integrity', () => {
  const ids = new Set(tour.stops.map(s => s.id));
  for (const s of tour.stops) {
    assert.ok(Array.isArray(s.pos) && s.pos.length === 2, `${s.id} pos`);
    assert.ok(tour.eras.some(e => e.id === s.era), `${s.id} era ${s.era}`);
    const bids = new Set();
    for (const b of s.bullets) {
      assert.ok(!bids.has(b.id), `${s.id} duplicate bullet ${b.id}`); bids.add(b.id);
      assert.ok(b.imp >= 1 && b.imp <= 5, `${s.id}.${b.id} imp`);
      for (const t of Object.keys(b.tags)) assert.ok(tour.topics[t], `${s.id}.${b.id} unknown topic ${t}`);
      if (b.needs != null) assert.ok(s.bullets.findIndex(x => x.id === b.needs) < s.bullets.indexOf(b), `${s.id}.${b.id} needs a later bullet`);
      for (const src of b.src || []) assert.ok(tour.sources[String(src)], `${s.id}.${b.id} unknown source ${src}`);
    }
  }
  for (const e of tour.events) if (e.stop) assert.ok(ids.has(e.stop), `event stop ${e.stop}`);
});

test('every stop reachable from the visitor centre', () => {
  const leg = legs(model, base);
  for (const s of tour.stops) {
    const L = leg('vc', s.id);
    assert.ok(L.fast.path && L.fast.path.length >= 1, `no path to ${s.id}`);
    assert.ok(L.fast.time < 25 * 60, `${s.id} is ${Math.round(L.fast.time / 60)} min away`);
  }
  const p = leg('vc', 'pavilion');
  console.log(`     vc→pavilion fast ${Math.round(p.fast.time / 60)} min; scenic ${p.scenic ? Math.round(p.scenic.time / 60) + ' min' : 'n/a'}`);
});

test('3-hour visit: feasible, must-sees in, finishes in time', () => {
  const p = plan(model, mk(180), S(), NOW);
  console.log('     ' + show(p));
  assert.ok(p.feasible);
  assert.ok(p.route.includes('pavilion') && p.route.includes('terrace'));
  assert.ok(p.finish <= NOW + 180 * 60);
});

test('75-minute visit: fewer stops, still feasible', () => {
  const long = plan(model, mk(180), S(), NOW);
  const p = plan(model, mk(75), S(), NOW);
  console.log('     ' + show(p));
  assert.ok(p.feasible);
  assert.ok(p.route.length < long.route.length);
  assert.ok(p.finish <= NOW + 75 * 60);
});

test('bullet order kept and prerequisites respected', () => {
  const p = plan(model, mk(120), S(), NOW);
  for (const st of p.steps.filter(s => s.type === 'stop')) {
    const stop = tour.stops.find(s => s.id === st.id);
    const idx = st.bullets.map(id => stop.bullets.findIndex(b => b.id === id));
    assert.deepEqual(idx, [...idx].sort((a, b) => a - b), `${st.id} out of order`);
    assert.equal(st.bullets[0], stop.bullets[0].id, `${st.id} lead missing`);
    for (const id of st.bullets) {
      const b = stop.bullets.find(x => x.id === id);
      if (b.needs != null) assert.ok(st.bullets.includes(b.needs), `${st.id}.${id} shown without ${b.needs}`);
    }
  }
});

test('interests change what is read', () => {
  const tech = plan(model, mk(120), S(), NOW);
  const deco = plan(model, mk(120), S({ weights: { interiors: 1, engineering: 0.1, physics: 0.1, space: 0.1, computing: 0.1 } }), NOW);
  console.log('     tech: ' + show(tech));
  console.log('     deco: ' + show(deco));
  assert.notDeepEqual(tech.route, deco.route);
});

test('low energy over a long visit triggers a café break', () => {
  const p = plan(model, mk(200, { E0: 0.45 }), S(), NOW);
  console.log('     ' + show(p));
  assert.ok(p.route.includes(BREAK_ID));
});

test('fresh family on a short visit gets no break', () => {
  const p = plan(model, mk(60), S(), NOW);
  assert.ok(!p.route.includes(BREAK_ID));
});

test('a bored family finishes earlier', () => {
  const keen = plan(model, mk(180), S({ siteInterest: 0.8 }), NOW);
  const bored = plan(model, mk(180, { E0: 0.5, drainMult: 1.6 }), S({ siteInterest: 0.25 }), NOW);
  console.log(`     keen finish ${fmt(keen.finish)}, bored finish ${fmt(bored.finish)}`);
  assert.ok(bored.finish < keen.finish);
});

test('boredom trims facts, not stops, and brings the café forward', () => {
  const keen = plan(model, mk(150), S(), NOW);
  const bored = plan(model, mk(150, { E0: 0.9, drainMult: 1.3, depthMult: 1.5 }), S(), NOW);
  const depth = p => { const st = p.steps.filter(s => s.type === 'stop'); return st.reduce((n, s) => n + s.bullets.length, 0) / st.length; };
  const stops = p => p.route.filter(x => x !== BREAK_ID).length;
  console.log(`     keen: ${stops(keen)} stops, ${depth(keen).toFixed(1)} facts/stop; bored: ${stops(bored)} stops, ${depth(bored).toFixed(1)} facts/stop`);
  console.log('     bored: ' + show(bored));
  assert.ok(depth(bored) < depth(keen));
  assert.ok(stops(bored) >= stops(keen) - 1, 'bored should not cut stops');
  // twice bored, mid-visit, with a long time left: a café break should appear
  const tired = plan(model, mk(180, { E0: 0.7, drainMult: 1.7, depthMult: 2.25 }), S(), NOW);
  console.log('     twice bored: ' + show(tired));
  assert.ok(tired.route.includes(BREAK_ID));
});

test('default detail: a few facts per stop, chosen by interest', () => {
  const p = plan(model, mk(150), S(), NOW);
  const st = p.steps.filter(s => s.type === 'stop');
  const avg = st.reduce((n, s) => n + s.bullets.length, 0) / st.length;
  console.log(`     ${st.length} stops, ${avg.toFixed(1)} facts per stop on average (light)`);
  const full = plan(model, mk(150), S({ detail: 'full' }), NOW);
  const fst = full.steps.filter(s => s.type === 'stop');
  console.log(`     full detail: ${fst.length} stops, ${(fst.reduce((n, s) => n + s.bullets.length, 0) / fst.length).toFixed(1)} facts per stop`);
  assert.ok(avg <= 3.5 && avg >= 1.5);
  assert.ok(Math.abs(st.length - fst.length) <= 4, 'detail should change depth more than breadth');
});

test('intro is only planned when forced, and always first', () => {
  const p = plan(model, mk(120), S(), NOW);
  assert.ok(!p.route.includes('intro'));
  const q = plan(model, mk(120, { forceFirst: 'intro' }), S(), NOW);
  assert.equal(q.route[0], 'intro');
  console.log(`     intro shows ${q.steps[0].bullets.length}/${q.steps[0].total} points`);
});

test('re-route from an arbitrary point', () => {
  setHere(model, [52.0022, -0.4100]); // in the woods east of the Long Water
  const p = plan(model, mk(90, { from: HERE_ID }), S(), NOW);
  console.log('     from the woods: ' + show(p));
  assert.ok(p.feasible && p.steps.length > 0);
  assert.ok(p.steps[0].leg.path[0] === HERE_ID);
  setHere(model, null);
});

test('low-interest topics are read last', () => {
  const p = plan(model, mk(240), S(), NOW);
  const st = p.steps.find(s => s.id === 'countess');
  console.log(`     countess's room (interiors) in a long plan: ${st ? st.bullets.length + '/' + st.total : 'not visited'}`);
  const q = plan(model, mk(240), S({ weights: { interiors: 0.9 } }), NOW);
  const sq = q.steps.find(s => s.id === 'countess');
  assert.ok((sq?.bullets.length ?? 0) >= (st?.bullets.length ?? 0));
});

test('scenic legs depend on the views weighting', () => {
  const lovers = plan(model, mk(150), S({ weights: { views: 1 }, scenicRate: 0.6 }), NOW);
  const none = plan(model, mk(150), S({ weights: { views: 0 } }), NOW);
  const n1 = lovers.steps.filter(s => s.leg.scenic).length + (lovers.back.leg?.scenic ? 1 : 0);
  const n0 = none.steps.filter(s => s.leg.scenic).length + (none.back.leg?.scenic ? 1 : 0);
  console.log(`     scenic legs: views=1 → ${n1}, views=0 → ${n0}`);
  assert.equal(n0, 0);
  assert.ok(n1 > 0);
});

test('sight value: wow follows the looks weighting, popular adds to it', () => {
  const s = { ...tour.stops.find(x => x.id === 'chinese'), popular: 0 }; // compare against no popularity at all
  const plain = stopCurve(s, { ...base.weights }, base).sight;
  const keen = stopCurve(s, { ...base.weights, looks: 1 }, base).sight;
  const cool = stopCurve(s, { ...base.weights, looks: 0 }, base).sight;
  assert.ok(keen > plain && plain > cool && cool > 0);
  const fav = stopCurve({ ...s, popular: 5 }, { ...base.weights }, base).sight;
  const favOff = stopCurve({ ...s, popular: 5 }, { ...base.weights, popular: 0 }, base).sight;
  assert.ok(fav > plain && favOff > plain && favOff < fav);
});

test('visitor favourites are planned more when the popular weighting is up', () => {
  const t2 = structuredClone(tour);
  const favs = ['chinese', 'atlas', 'dairy'];
  for (const s of t2.stops) delete s.popular; // only the chosen favourites are popular
  for (const id of favs) Object.assign(t2.stops.find(s => s.id === id), { popular: 5, mustSee: false }); // must-sees are planned anyway
  const m2 = buildModel(t2);
  // Summed over short and medium visits: in a long plan most stops fit anyway, so the weighting only shows when time is tight.
  const count = (w) => [45, 75, 90, 120].reduce((n, mins) => n + plan(m2, mk(mins), S({ weights: { popular: w } }), NOW).route.filter(id => favs.includes(id)).length, 0);
  const on = count(1), off = count(0);
  console.log(`     favourites in 45-, 75-, 90- and 120-minute plans: popular=1 → ${on}, popular=0 → ${off}`);
  assert.ok(on > off);
});

test('pushchair mode: stepped paths and stepped stops are avoided', () => {
  const t2 = structuredClone(tour);
  // an outdoor sight whose every path link has steps
  const leaf = t2.stops.find(s => s.id === 'bathhouse');
  for (const link of t2.paths.filter(p => p[0] === leaf.id || p[1] === leaf.id)) {
    while (link.length < 5) link.push(link.length === 2 ? 0.3 : link.length === 3 ? '' : null);
    link[5] = { steps: true };
  }
  const other = t2.stops.find(s => s.kind === 'sight' && s.id !== leaf.id && !s.building && s.mustSee);
  other.steps = true;
  const m2 = buildModel(t2);
  const pinned = { [leaf.id]: true };
  const normal = plan(m2, mk(240, { pinned }), S(), NOW);
  assert.ok(normal.route.includes(leaf.id), `${leaf.id} planned normally`);
  const pram = plan(m2, mk(240, { pinned }), S({ avoidSteps: true }), NOW);
  assert.ok(!pram.route.includes(leaf.id), `${leaf.id} avoided in pushchair mode`);
  assert.ok(!pram.route.includes(other.id), `${other.id} (needs steps) avoided`);
  const why = Object.fromEntries(pram.dropped.map(d => [d.id, d.reason]));
  assert.equal(why[leaf.id], 'No step-free way there');
  assert.equal(why[other.id], 'Needs steps (avoiding steps)');
  for (const st of pram.steps) for (let i = 1; i < (st.leg.path || []).length; i++) {
    const a = st.leg.path[i - 1], b = st.leg.path[i];
    assert.ok(!m2.edges.some(e => e.steps && ((e.a === a && e.b === b) || (e.a === b && e.b === a))), 'no stepped link used');
  }
  console.log(`     pushchair mode: ${leaf.id} (stepped path) and ${other.id} (stepped stop) left out`);
});

test('forced next stop stays first; visited stops excluded', () => {
  const p = plan(model, mk(120, { from: 'terrace', visited: { terrace: {} }, forceFirst: 'bathhouse' }), S(), NOW);
  assert.equal(p.route[0], 'bathhouse');
  assert.ok(!p.route.includes('terrace'));
});

test('chronological mode starts earlier in time', () => {
  const p = plan(model, mk(180), S({ chrono: true }), NOW);
  console.log('     ' + show(p));
  const dates = p.steps.filter(s => s.type === 'stop').map(s => tour.stops.find(x => x.id === s.id).date);
  const inversions = dates.reduce((n, d, i) => n + dates.slice(0, i).filter(x => x > d + 10).length, 0);
  const q = plan(model, mk(180), S(), NOW);
  const d2 = q.steps.filter(s => s.type === 'stop').map(s => tour.stops.find(x => x.id === s.id).date);
  const inv2 = d2.reduce((n, d, i) => n + d2.slice(0, i).filter(x => x > d + 10).length, 0);
  console.log(`     date inversions: chrono ${inversions}, normal ${inv2}`);
  assert.ok(inversions <= inv2);
});

test('curves: lead first, groups non-increasing', () => {
  for (const s of tour.stops) {
    const c = stopCurve(s, base.weights, base);
    for (let i = 1; i < c.groups.length; i++) assert.ok(c.groups[i].r <= c.groups[i - 1].r + 1e-12);
  }
});

test('performance: worst-case plan under 1.5 s', () => {
  const t = Date.now();
  plan(model, mk(240, { E0: 0.6 }), S(), NOW);
  const ms = Date.now() - t;
  assert.ok(ms < 1500, `${ms} ms`);
});

// ---- City-tour extensions & Copenhagen (Winter) tests ----
const cphTour = JSON.parse(readFileSync(new URL('../tours/copenhagen.json', import.meta.url), 'utf8'));
const cphModel = buildModel(cphTour);
const cphBase = defaultSettings(cphTour);
const cphS = (o = {}) => ({ ...cphBase, ...o, weights: { ...cphBase.weights, ...(o.weights || {}) } });

test('Copenhagen winter tour: every sight reachable step-free from Radisson Blu', () => {
  const L = legs(cphModel, cphS({ avoidSteps: true }));
  for (const s of cphTour.stops) {
    if (s.id === cphTour.start) continue;
    const leg = L(cphTour.start, s.id).fast;
    assert.ok(Number.isFinite(leg.time) && leg.path.length > 1, `${s.id} not reachable step-free`);
  }
  const cafes = cafeStops(cphModel);
  assert.ok(cafes.length >= 8, `expected >=8 child-friendly cafes, got ${cafes.length}`);
});

test('dynamic exit: preset station and custom coordinates route cleanly to chosen finish', () => {
  const toNorreport = plan(cphModel, { from: 'radisson', exit: 'norreport', deadlineS: NOW + 150 * 60, E0: 1, visited: {}, skipped: {}, pinned: {} }, cphS(), NOW);
  assert.equal(toNorreport.back.leg.path.at(-1), 'norreport');
  assert.ok(toNorreport.feasible);
  assert.ok(toNorreport.finish <= NOW + 150 * 60);

  // Custom destination near Torvehallerne (55.6838, 12.5718)
  const mCustom = buildModel(cphTour);
  setExit(mCustom, [55.6838, 12.5718], 'Torvehallerne');
  const toCustom = plan(mCustom, { from: 'nyhavn', exit: EXIT_ID, deadlineS: NOW + 90 * 60, E0: 1, visited: {}, skipped: {}, pinned: {} }, cphS(), NOW);
  assert.equal(toCustom.back.leg.path.at(-1), EXIT_ID);
  assert.ok(toCustom.feasible);
  assert.ok(toCustom.finish <= NOW + 90 * 60);
});

test('multi-cafe selection: nearestCafes ranks closest refuge first and planner picks lowest-detour cafe', () => {
  const nearMermaid = nearestCafes(cphModel, 'mermaid', cphS());
  assert.ok(nearMermaid.length >= 8);
  assert.ok(['osterport-cafe', 'format-cafe'].includes(nearMermaid[0].stop.id), `expected northern cafe near Mermaid, got ${nearMermaid[0].stop.id}`);
  for (let i = 1; i < nearMermaid.length; i++) assert.ok(nearMermaid[i].time >= nearMermaid[i - 1].time);

  const nearStr = nearestCafes(cphModel, 'rundetaarn', cphS());
  assert.ok(['hovedbib-cafe', 'arket-cafe'].includes(nearStr[0].stop.id), `expected central cafe near Round Tower, got ${nearStr[0].stop.id}`);

  const tired = plan(cphModel, { from: 'kastellet', exit: 'kongens-nytorv', deadlineS: NOW + 240 * 60, E0: 0.35, drainMult: 1.4, visited: {}, skipped: {}, pinned: {} }, cphS(), NOW);
  const brk = tired.steps.find(s => s.type === 'break');
  assert.ok(brk, 'expected a warm-up cafe break when starting tired');
  assert.notEqual(brk.node, 'blox-cafe', 'planner should pick a closer cafe than the far-away default');
});

test('pauseEnergy freezes energy and resume keeps visited stops out of the route', () => {
  const t0 = 1_700_000_000_000;
  const snap = pauseEnergy({ E: 0.9, at: t0, drainMult: 1 }, t0 + 30 * 60_000, cphS());
  assert.ok(snap.E < 0.9 && snap.E > 0.25);
  assert.equal(snap.at, t0 + 30 * 60_000);

  const visited = { nyhavn: { t: 100 }, amalienborg: { t: 200 }, christiansborg: { t: 300 } };
  const resumed = plan(cphModel, { from: 'kongens-nytorv', exit: 'norreport', deadlineS: NOW + 120 * 60, E0: snap.E, visited, skipped: {}, pinned: {} }, cphS(), NOW);
  assert.ok(resumed.feasible);
  for (const id of Object.keys(visited)) assert.ok(!resumed.route.includes(id), `visited ${id} must stay excluded on resume`);
});


// ---- Public transport (ride links) ----
const rideTour = {
  stops: [
    { id: 'a', name: 'A', pos: [55.6700, 12.5700] },
    { id: 'b', name: 'B', pos: [55.6700, 12.6100] },       // about 2.5 km east of A
    { id: 'c', name: 'C', pos: [55.6710, 12.5715] },       // a short walk from A
  ],
  waypoints: [
    { id: 's1', name: 'Station One', pos: [55.6702, 12.5705] },
    { id: 's2', name: 'Station Two', pos: [55.6700, 12.6095] },
  ],
  paths: [
    ['a', 'c', 0.3, 'Short street'],
    ['a', 'b', 0.3, 'Long road'],
    ['a', 's1', 0.3, 'To the station'],
    ['s2', 'b', 0.3, 'From the station'],
    ['s1', 's2', 0, 'Metro M9 from Station One to Station Two', null, { ride: { seconds: 420, mode: 'metro', line: 'M9' } }],
  ],
};
const rideModel = buildModel(rideTour);
const rideBase = { speed: 0.85, avoidSteps: false, transit: true };

test('ride link: a long walk is replaced by walk, ride, walk when that is faster', () => {
  const L = legs(rideModel, rideBase)('a', 'b').fast;
  assert.deepEqual(L.path, ['a', 's1', 's2', 'b']);
  assert.ok(L.time < 1100, `${L.time}`);
});

test('ride link: turning transit off gives the walking route', () => {
  const L = legs(rideModel, { ...rideBase, transit: false })('a', 'b').fast;
  assert.deepEqual(L.path, ['a', 'b']);
  assert.ok(L.time > 2000, `${L.time}`);
});

test('ride link: a short hop never uses the ride', () => {
  const L = legs(rideModel, rideBase)('a', 'c').fast;
  assert.deepEqual(L.path, ['a', 'c']);
});

test('ride link: the ride time does not change with walking pace', () => {
  const slow = legs(rideModel, { ...rideBase, speed: 0.5 })('s1', 's2').fast.time;
  const fast = legs(rideModel, { ...rideBase, speed: 1.4 })('s1', 's2').fast.time;
  assert.equal(slow, 420);
  assert.equal(fast, 420);
});

test('ride link: a ride without a time is rejected', () => {
  assert.throws(() => buildModel({ ...rideTour, paths: [['s1', 's2', 0, 'Bad', null, { ride: { mode: 'metro' } }]] }), /needs a time/);
});

test('ride link: nearest cafes are walking only', () => {
  const cafeTour = { ...rideTour, stops: [...rideTour.stops.slice(0, 2), { ...rideTour.stops[2], facilities: ['cafe'] }, { id: 'far', name: 'Far cafe', pos: [55.6700, 12.6105], facilities: ['cafe'] }] };
  const near = nearestCafes(buildModel(cafeTour), 'a', rideBase);
  assert.equal(near[0].stop.id, 'c');
  const far = near.find(c => c.stop.id === 'far');
  assert.ok(far.time > 2000, 'a cafe 2.5 km away must be costed as a walk');
});

test('a fixed route keeps its order and only refreshes the times', () => {
  const base = plan(model, mk(180), S(), NOW);
  const rev = [...base.route].reverse();
  const fixed = plan(model, mk(180), S(), NOW, { fixedRoute: rev });
  assert.deepEqual(fixed.route.filter(id => id !== BREAK_ID), rev.filter(id => id !== BREAK_ID));
  // later in the day the same fixed order comes back unchanged, only the times move
  const later = plan(model, mk(180), S(), NOW + 600, { fixedRoute: fixed.route });
  assert.deepEqual(later.route, fixed.route);
  assert.ok(later.steps[0].arrive >= fixed.steps[0].arrive);
});

test('pushchair mode groups the rooms without step-free access so the pushchair is parked once', () => {
  const f = JSON.parse(readFileSync(new URL('../tours/frederiksborg.json', import.meta.url)));
  const m = buildModel(f), st = { ...defaultSettings(f), avoidSteps: true };
  const p = plan(m, { from: f.start, deadlineS: 15 * 3600, E0: 1, drainMult: 1, visited: {}, skipped: {}, pinned: {} }, st, 10 * 3600);
  const flags = p.route.filter(id => id !== BREAK_ID).map(id => pramless(m, m.stopsById.get(id)));
  const runs = flags.filter((x, i) => x && !flags[i - 1]).length;
  assert.ok(flags.some(Boolean), 'parkable rooms should stay in the plan');
  assert.equal(runs, 1, `pram-less rooms should form one group: ${p.route.join(' > ')}`);
});

test('a stop is not planned after its closing time', () => {
  const f = JSON.parse(readFileSync(new URL('../tours/frederiksborg.json', import.meta.url)));
  const m = buildModel(f), st = defaultSettings(f);
  const p = plan(m, { from: f.start, deadlineS: 17 * 3600, E0: 1, drainMult: 1, visited: {}, skipped: {}, pinned: {} }, st, 14 * 3600);
  for (const s of p.steps) if (s.type === 'stop') {
    const c = f.stops.find(x => x.id === s.id).closes;
    if (c) { const [h, mm] = c.split(':').map(Number); assert.ok(s.arrive < h * 3600 + mm * 60, `${s.id} at ${fmt(s.arrive)} after closing ${c}`); }
  }
});

test('a day planned ahead stops for lunch at the lunch café and does not repeat stops', () => {
  const f = JSON.parse(readFileSync(new URL('../tours/frederiksborg.json', import.meta.url)));
  const m = buildModel(f), st = defaultSettings(f);
  const d = planDay(m, st, { from: 'station', exit: 'station', startS: 10 * 3600, endS: 16 * 3600, lunchS: 12.5 * 3600, lunchMin: 45, lunchAt: f.breaks.cafe.at });
  assert.ok(d.morning.finish <= 12.5 * 3600 + 1, `morning ends ${fmt(d.morning.finish)}`);
  assert.equal(d.lunch.leave - d.lunch.arrive, 45 * 60);
  assert.ok(d.afternoon.steps[0].legStart >= d.lunch.leave - 1);
  assert.ok(d.afternoon.finish <= 16 * 3600 + 1);
  const ids = d.route.filter(id => id !== BREAK_ID);
  assert.equal(new Set(ids).size, ids.length, 'no stop twice');
  assert.equal(d.route.filter(id => id === BREAK_ID).length, 1);
});

test('a hand-edited day keeps its order and only re-times; the same order reproduces the plan', () => {
  const f = JSON.parse(readFileSync(new URL('../tours/frederiksborg.json', import.meta.url)));
  const m = buildModel(f), st = defaultSettings(f);
  const day = { from: 'station', exit: 'station', startS: 10 * 3600, endS: 16 * 3600, lunchS: 12.5 * 3600, lunchMin: 40, lunchAt: f.breaks.cafe.at };
  const d = planDay(m, st, day);
  const same = retimeDay(m, st, day, d.route);
  assert.deepEqual(same.route, d.route);
  assert.ok(Math.abs(same.afternoon.finish - d.afternoon.finish) < 1);
  const shorter = retimeDay(m, st, day, d.route.filter((x, i) => i !== 2));
  assert.equal(shorter.route.length, d.route.length - 1);
  assert.ok(shorter.afternoon.finish < d.afternoon.finish + 1);
});

console.log(`\n${passed} passed`);
