// Turn-by-turn directions for a planned leg: "In 100 m, turn left onto Gothersgade, after the Netto."
// Pure functions (no DOM), so they are tested in Node. The path is the planner's list of node ids; the
// landmarks are named things from OpenStreetMap (shops, cafés, hotels...) and the tour's own stops.
import { haversine, bearing } from './planner.js';

const R = Math.PI / 180;
const norm = (d) => ((d + 540) % 360) - 180; // to -180..180
// Local flat metres around a point, good enough over a few hundred metres.
const flat = (p, o) => [(p[1] - o[1]) * Math.cos(o[0] * R) * 111320, (p[0] - o[0]) * 110574];

const LOOKS = 25;          // metres either side of a node used to judge a turn
const MIN_TURN = 32;       // degrees
const MERGE = 30;          // turns closer than this (metres) are one manoeuvre
const LM_RANGE = 35;       // a landmark this close to the turn can be named
const plainName = (n) => n && !/^(Path past|Path by|To |Entrance to|Out of)/.test(n) ? n : '';

function turnWord(delta) {
  const a = Math.abs(delta), side = delta < 0 ? 'left' : 'right';
  if (a < 60) return { dir: `slight-${side}`, word: `bear ${side}` };
  if (a < 135) return { dir: side, word: `turn ${side}` };
  return { dir: `sharp-${side}`, word: `turn sharp ${side}` };
}

export function pathInfo(model, path) {
  const pos = path.map(id => model.nodes.get(id).pos);
  const cum = [0];
  const edges = [];
  for (let i = 1; i < path.length; i++) {
    const e = model.adj.get(path[i - 1])?.find(x => x.to === path[i])?.e || null;
    edges.push(e);
    cum.push(cum[i - 1] + (e?.ride ? 0 : haversine(pos[i - 1], pos[i])));
  }
  return { pos, cum, edges };
}

// Point `m` metres from node i along the path, going forward (sign +1) or back (sign -1), stopping at rides.
function lookPoint(info, i, sign, m) {
  let j = i;
  for (;;) {
    const k = j + sign;
    if (k < 0 || k >= info.pos.length) return info.pos[j];
    const e = info.edges[sign > 0 ? j : k];
    if (e?.ride) return info.pos[j];
    j = k;
    if (Math.abs(info.cum[j] - info.cum[i]) >= m) return info.pos[j];
  }
}

function landmarkNear(at, inBearing, landmarks) {
  let best = null;
  for (const l of landmarks) {
    if (!l.name || l.name.length > 28 || /postboks|\d{3,}/i.test(l.name)) continue; // too long or odd to say aloud
    const d = haversine(at, l.pos);
    if (d > LM_RANGE) continue;
    // Shops and sights read best; between two, take the closer.
    const rank = d - (l.type === 'sight' ? 14 : l.chain ? 12 : l.type === 'shop' ? 4 : 0);
    if (!best || rank < best.rank) best = { l, d, rank };
  }
  if (!best) return null;
  const [dx, dy] = flat(best.l.pos, at);
  const u = [Math.sin(inBearing * R), Math.cos(inBearing * R)];   // the way we were walking
  const along = dx * u[0] + dy * u[1];                             // + ahead of the turn, - behind it
  const cross = dx * u[1] - dy * u[0];                             // + on our right
  return { name: best.l.name, type: best.l.type, rel: along > 8 ? 'before' : along < -8 ? 'after' : 'at', side: cross > 0 ? 'right' : 'left', dist: Math.round(best.d) };
}

// The manoeuvres along a leg, in order. `dist` is metres from the start of the path.
export function turnSteps(model, path, landmarks = []) {
  if (!path || path.length < 2) return [];
  const info = pathInfo(model, path);
  const steps = [];
  const firstWalk = info.edges.findIndex(e => !e?.ride);
  const startBrg = bearing(info.pos[0], lookPoint(info, 0, 1, LOOKS));
  if (firstWalk === 0) steps.push({ i: 0, dist: 0, kind: 'start', bearing: startBrg, street: plainName(info.edges[0]?.name) });
  const cand = [];
  for (let i = 1; i < path.length - 1; i++) {
    const inE = info.edges[i - 1], outE = info.edges[i];
    if (inE?.ride || outE?.ride) continue;
    const inB = bearing(lookPoint(info, i, -1, LOOKS), info.pos[i]);
    const outB = bearing(info.pos[i], lookPoint(info, i, 1, LOOKS));
    const delta = norm(outB - inB);
    const total = info.cum[path.length - 1];
    // Hooks right at the start or end are the stop's own link to the street, not a manoeuvre.
    if (info.cum[i] < 20 || total - info.cum[i] < 20) continue;
    if (Math.abs(delta) >= MIN_TURN) cand.push({ i, delta, inB, outB, dist: info.cum[i] });
    else if (plainName(inE.name) && plainName(outE.name) && inE.name !== outE.name) steps.push({ i, dist: info.cum[i], kind: 'continue', street: outE.name });
  }
  // One manoeuvre per cluster of nearby turning nodes: keep the sharpest.
  const picked = [];
  for (const c of cand) {
    const last = picked[picked.length - 1];
    if (last && c.dist - last.dist < MERGE) { if (Math.abs(c.delta) > Math.abs(last.delta)) picked[picked.length - 1] = c; }
    else picked.push(c);
  }
  for (const c of picked) {
    const outE = info.edges[c.i], inE = info.edges[c.i - 1];
    // Name the street we turn into; if it is unnamed use where we are going.
    const street = plainName(outE?.name);
    // A bend in the street we are already on is not a manoeuvre.
    if (street && street === plainName(inE?.name) && Math.abs(c.delta) < 60) continue;
    const lm = landmarkNear(info.pos[c.i], c.inB, landmarks);
    steps.push({ i: c.i, dist: c.dist, kind: 'turn', ...turnWord(c.delta), delta: Math.round(c.delta), street, from: plainName(inE?.name), landmark: lm });
  }
  // A change of street name with no turn is only worth saying if it is not next to a turn.
  for (let k = steps.length - 1; k >= 0; k--) {
    if (steps[k].kind !== 'continue') continue;
    if (steps.some(x => x !== steps[k] && x.kind !== 'continue' && Math.abs(x.dist - steps[k].dist) < 40)) steps.splice(k, 1);
  }
  // Rides: get on and off.
  for (let i = 1; i < path.length; i++) {
    const e = info.edges[i - 1];
    if (e?.ride) steps.push({ i: i - 1, dist: info.cum[i - 1], kind: 'ride', mode: e.ride.mode, line: e.ride.line, seconds: e.ride.seconds, from: model.nodes.get(path[i - 1]).name, to: model.nodes.get(path[i]).name });
  }
  steps.push({ i: path.length - 1, dist: info.cum[path.length - 1], kind: 'arrive' });
  return steps.sort((a, b) => a.dist - b.dist || a.i - b.i);
}

// Where we are along the path: metres from its start, and how far off it we are.
export function progressAlong(model, path, me) {
  const info = pathInfo(model, path);
  let best = { along: 0, off: Infinity };
  for (let i = 1; i < path.length; i++) {
    if (info.edges[i - 1]?.ride) continue;
    const a = flat(info.pos[i - 1], me), b = flat(info.pos[i], me);   // relative to me, so me is the origin
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / L2)) : 0;
    const off = Math.hypot(a[0] + t * dx, a[1] + t * dy);
    if (off < best.off) best = { along: info.cum[i - 1] + t * (info.cum[i] - info.cum[i - 1]), off };
  }
  return best;
}

const roundDist = (m) => m < 20 ? 'now' : m < 100 ? `${Math.round(m / 10) * 10} m` : m < 300 ? `${Math.round(m / 25) * 25} m` : `${Math.round(m / 50) * 50} m`;
export const iconFor = (s) => s.kind === 'arrive' ? '🏁' : s.kind === 'ride' ? (s.mode === 'metro' ? '🚇' : '🚌') : s.kind === 'start' || s.kind === 'continue' ? '⬆️'
  : { left: '⬅️', right: '➡️', 'slight-left': '↖️', 'slight-right': '↗️', 'sharp-left': '↩️', 'sharp-right': '↪️' }[s.dir] || '⬆️';

// "Turn left onto Gothersgade, after the Netto" (without the distance).
export function sayStep(s, targetName = '') {
  if (s.kind === 'arrive') return targetName ? `Arrive at ${targetName}` : 'You have arrived';
  if (s.kind === 'ride') return `Take the ${s.mode === 'metro' ? 'metro' : s.mode} from ${s.from} to ${s.to}`;
  if (s.kind === 'continue') return `Continue onto ${s.street}`;
  if (s.kind === 'start') return `Head ${compass(s.bearing)}${s.street ? ` on ${s.street}` : ''}`;
  const onto = s.street ? (s.street === s.from ? ` to stay on ${s.street}` : ` onto ${s.street}`) : '';
  const lm = s.landmark ? `, ${s.landmark.rel === 'at' ? 'by' : s.landmark.rel === 'before' ? 'just before' : 'just after'} the ${s.landmark.name}` : '';
  return `${s.word[0].toUpperCase()}${s.word.slice(1)}${onto}${lm}`;
}
function compass(b) { return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(((b % 360) + 360) % 360 / 45) % 8]; }

// The next manoeuvre ahead of `along`, and the line to show: { step, remaining, text, icon }.
export function nextStep(steps, along, targetName = '') {
  const s = steps.find(x => x.kind !== 'start' && x.dist > along - 8) || steps[steps.length - 1];
  if (!s) return null;
  const remaining = Math.max(0, s.dist - along);
  const say = sayStep(s, targetName);
  const text = remaining < 20 && s.kind !== 'arrive' ? `${say} now` : s.kind === 'arrive' && remaining < 20 ? say : `In ${roundDist(remaining)}: ${say[0].toLowerCase()}${say.slice(1)}`;
  return { step: s, remaining, text, icon: iconFor(s) };
}
