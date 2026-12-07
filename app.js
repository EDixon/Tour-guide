import * as P from './planner.js';
import * as D from './directions.js';
import { llm, cloud, DEFAULT_CLOUD_MODEL } from './assistant/llm.js';
import { createSession } from './assistant/prompt.js';
import { loadKnowledge, knowledgeFiles } from './assistant/knowledge.js';

// ---------------------------------------------------------------- state
const LS = 'tourguide:v1';
let tour = null, model = null, state = null, plan = null;
let siteIndex = null; // tours/index.json
let tab = 'now', heading = null, wakeLock = null, mapView = null, reviewMode = false;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const now = () => Date.now() + (state?.clockOffset || 0);

function freshState(t) {
  const d = P.defaultSettings(t);
  return {
    v: 1, tourId: t.id, phase: 'setup',
    deadline: null, target: null, purpose: null, at: null, from: t.start,
    leftAt: null, arrivedAt: null, breakEnds: null, breakKind: null,
    visited: {}, skipped: {}, pinned: {},
    shown: [], extra: [],
    energy: { E: 1, at: Date.now(), drainMult: 1 }, depthMult: 1, herePos: null,
    destination: null, paused: null,
    prefs: {
      weights: d.weights, siteInterest: d.siteInterest, chrono: false, volatility: 'normal',
      speed: d.speed, talkFactor: d.talkFactor, allowBreaks: true, recordTrack: true, useGps: true, detail: d.detail,
    },
    clockOffset: 0, track: [], gps: null, log: [],
  };
}
function save() { try { localStorage.setItem(LS + ':' + tour.id, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ } }
function load(id) { try { return JSON.parse(localStorage.getItem(LS + ':' + id)); } catch (e) { return null; } }

function settings() {
  const d = P.defaultSettings(tour);
  const p = state.prefs;
  return { ...d, weights: { ...d.weights, ...p.weights }, siteInterest: p.siteInterest, chrono: p.chrono, volatility: p.volatility, speed: p.speed, talkFactor: p.talkFactor, allowBreaks: p.allowBreaks, detail: p.detail || d.detail, avoidSteps: !!p.avoidSteps, transit: p.transit !== false, routeBias: p.routeBias ?? d.routeBias, ...(dayPlanToday() ? { breakMinutes: state.dayPlan.lunchMin, breakAt: state.dayPlan.lunchAt } : {}) };
}
const energyNow = () => (state.phase === 'paused' && state.paused ? state.paused.energy : P.energyAt(state.energy, now(), settings()));
function setEnergy(E, drainMult = state.energy.drainMult) { state.energy = { E: clamp(E, P.ENERGY_MIN, 1), at: now(), drainMult: clamp(drainMult, 0.5, 3) }; }
const stop = (id) => model.stopsById.get(id);
const nodePos = (id) => model.nodes.get(id)?.pos;
const era = (id) => tour.eras.find(e => e.id === id);
const breakCfg = () => {
  const c = tour.breaks?.cafe || { minutes: 20, at: tour.exit, restore: 1, label: 'Café' };
  return dayPlanToday() ? { ...c, minutes: state.dayPlan.lunchMin, at: state.dayPlan.lunchAt || c.at } : c;
};
// A day planned ahead (📅 on the setup screen) is used when its date is today.
const ymd = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dayPlanToday = () => !!(state?.dayPlan && state.dayPlan.date === ymd(now()));
const logEv = (type, data = {}) => { state.log.push({ t: now(), type, ...data }); if (state.log.length > 400) state.log.shift(); };

// End destination helpers: tours default to `tour.exit`, or a custom preset / map pin / coordinates.
function syncExitNode() {
  const d = state?.destination;
  if (d?.mode === 'custom' && Array.isArray(d.pos)) P.setExit(model, d.pos, d.label || 'Destination');
  else P.setExit(model, null);
}
function activeExitId() {
  const d = state?.destination;
  if (d?.mode === 'custom' && Array.isArray(d.pos) && model.nodes.has(P.EXIT_ID)) return P.EXIT_ID;
  if (d?.mode === 'stop' && d.id && model.nodes.has(d.id)) return d.id;
  return tour.exit;
}
function activeExitLabel() {
  const d = state?.destination;
  if (d?.label) return d.label;
  const preset = tour.destinations?.find(x => x.id === activeExitId());
  if (preset?.label) return preset.label;
  const s = stop(activeExitId());
  return s?.short || s?.name || tour.exitLabel || 'the car';
}
// Start points: the tour's presets (`tour.starts`), or its single start; 'gps' starts from where the phone is.
function startPresets() {
  return tour.starts?.length ? tour.starts : [{ id: tour.start, label: stop(tour.start)?.name || 'Tour start' }];
}
function activeStartId() {
  const c = state?.startChoice;
  if (c === 'gps') return 'gps';
  return startPresets().some(p => p.id === c) && model.nodes.has(c) ? c : startPresets()[0].id;
}
function activeStartLabel() {
  const id = activeStartId();
  if (id === 'gps') return 'where you are now';
  const p = startPresets().find(x => x.id === id);
  return p?.label || stop(id)?.name || 'start';
}
const hasCustomFinish = () => !!(state?.destination || tour?.exitLabel || tour?.destinations?.length);
const exitDeadlineLabel = () => hasCustomFinish() ? `Finish at ${activeExitLabel()} by` : 'Back at the car by';
const exitShortLabel = () => hasCustomFinish() ? `${activeExitLabel()} by` : 'car by';
const exitHeadingLabel = () => hasCustomFinish() ? `Head to ${activeExitLabel()}` : 'Head back to the car';
const exitPlanLabel = () => hasCustomFinish() ? `Finish at ${activeExitLabel()}` : 'Back at the car';

// ---------------------------------------------------------------- formatting
const fmtClock = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function fmtDur(sec) {
  sec = Math.max(0, Math.round(sec));
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}
const fmtDist = (m) => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
function chip(eraId, label) {
  const e = era(eraId);
  return `<span class="chip" style="background:${e?.colour || '#666'}">${esc(label || e?.name || '')}</span>`;
}
function stopDate(s) { return s.dateLabel || (s.date ? String(s.date) : ''); }

// ---------------------------------------------------------------- planning
// The route only changes when `optimise` is true (the family asked: Replan, a new finish time, skipping,
// settings and so on). Every other call keeps the saved order and just refreshes the times, so the
// plan does not drift between restarts or as the clock moves.
function replan({ keepTarget = true, quiet = false, optimise = false } = {}) {
  const prev = plan;
  const st = settings();
  let nowS = now() / 1000, from = state.from, E0 = energyNow(), onBreak = false, forceFirst = null;
  if (state.phase === 'stop') { from = state.at; forceFirst = state.at; }
  else if (state.phase === 'break') {
    from = state.at; onBreak = true;
    nowS = Math.max(nowS, state.breakEnds / 1000);
    E0 = state.breakKind === 'cafe' ? Math.max(E0, breakCfg().restore ?? 1) : clamp(E0 + 0.08, 0, 1);
  } else if (state.phase === 'walking' && (state.purpose === 'cafe' || state.purpose === 'loo')) {
    const L = P.legs(model, st)(state.from, state.target);
    from = state.target; onBreak = true;
    const mins = state.purpose === 'cafe' ? breakCfg().minutes : (tour.breaks?.loo?.minutes ?? 6);
    nowS += L.fast.time + mins * 60;
    E0 = state.purpose === 'cafe' ? 1 : clamp(E0 + 0.08, 0, 1);
  } else if (state.phase === 'walking' && keepTarget && state.purpose === 'stop' && state.target) {
    forceFirst = state.target;
  }
  const seeds = prev ? [prev.route] : [];
  const fixedRoute = !optimise && Array.isArray(state.route) && state.route.length ? state.route.filter(id => id === P.BREAK_ID || !state.visited[id] || id === forceFirst) : null;
  plan = P.plan(model, {
    from, exit: activeExitId(), deadlineS: state.deadline / 1000, E0, drainMult: state.energy.drainMult, depthMult: state.depthMult || 1,
    visited: state.visited, skipped: state.skipped, pinned: state.pinned, forceFirst, onBreak,
  }, st, nowS, { seeds, fixedRoute });
  state.route = plan.route.slice();
  if (state.phase === 'walking' && !forceFirst && state.purpose !== 'cafe' && state.purpose !== 'loo') setTargetFromPlan();
  if (!quiet && prev) diffToast(prev, plan);
  save();
}

function setTargetFromPlan() {
  const first = plan.steps[0];
  if (!first) { state.target = activeExitId(); state.purpose = 'exit'; return; }
  if (first.type === 'break') { state.target = first.node; state.purpose = 'cafe'; return; }
  state.target = first.id; state.purpose = 'stop';
}

function diffToast(a, b) {
  const sa = new Set(a.route), sb = new Set(b.route);
  const dropped = [...sa].filter(id => id !== P.BREAK_ID && !sb.has(id) && !state.visited[id] && id !== state.at);
  const added = [...sb].filter(id => id !== P.BREAK_ID && !sa.has(id));
  const msgs = [];
  if (dropped.length) msgs.push(`dropping ${dropped.map(id => stop(id).name).join(', ')}`);
  if (added.length) msgs.push(`adding ${added.map(id => stop(id).name).join(', ')}`);
  if (!sa.has(P.BREAK_ID) && sb.has(P.BREAK_ID)) msgs.push('a café break now looks worthwhile');
  if (sa.has(P.BREAK_ID) && !sb.has(P.BREAK_ID)) msgs.push('no café break needed');
  if (msgs.length) toast('Plan updated: ' + msgs.join('; ') + '.');
}

// ---------------------------------------------------------------- actions
function startTour(deadlineMs) {
  state.deadline = deadlineMs;
  state.from = activeStartId() === 'gps' ? tour.start : activeStartId();
  if (activeStartId() === 'gps') {
    const g = gpsFresh();
    if (g) { state.herePos = [g.lat, g.lon]; P.setHere(model, state.herePos); state.from = P.HERE_ID; }
    else toast(`No GPS fix yet, so starting from ${startPresets()[0].label}. Use Replan from here once the phone has a fix.`);
  }
  state.leftAt = now();
  state.paused = null;
  syncExitNode();
  setEnergy(1, 1); state.depthMult = 1;
  const usePlan = dayPlanToday() && Array.isArray(state.dayPlan.route);
  if (usePlan) state.route = state.dayPlan.route.slice();
  logEv('start', { deadline: deadlineMs, exit: activeExitId(), dayPlan: usePlan });
  const intro = tour.introStop && !state.visited[tour.introStop] && stop(tour.introStop);
  if (intro) {
    // Always open with the story in brief on the first session; its points are trimmed like any other stop's.
    state.phase = 'stop'; state.at = intro.id; state.arrivedAt = now();
    replan({ quiet: true, optimise: !usePlan });
    const step = plan.steps.find(s => s.type === 'stop' && s.id === intro.id);
    state.shown = step ? step.bullets : [intro.bullets[0].id]; state.extra = [];
  } else {
    state.phase = 'walking';
    replan({ keepTarget: false, quiet: true, optimise: !usePlan });
  }
  requestWake();
  startGps();
  render();
}

function pauseTour() {
  if (state.phase === 'setup' || state.phase === 'paused' || state.phase === 'done') return;
  const frozen = P.pauseEnergy(state.energy, now(), settings());
  state.energy = frozen;
  state.paused = {
    at: now(), energy: frozen.E,
    prevPhase: state.phase, prevAt: state.at, prevTarget: state.target, prevPurpose: state.purpose,
  };
  state.phase = 'paused';
  wakeLock?.release?.().catch(() => {}); wakeLock = null;
  logEv('pause', { energy: frozen.E });
  save();
  toast('Tour paused. Visited stops and energy are saved.');
  render();
}

function openResumeSheet() {
  const pausedMins = state.paused ? Math.max(0, Math.round((now() - state.paused.at) / 60000)) : 0;
  const g = gpsFresh();
  const dlDefault = state.deadline && state.deadline > now() + 20 * 60e3 ? new Date(state.deadline) : defaultDeadline();
  const startOpts = [
    ...(g ? [['gps', 'Current GPS position']] : []),
    ['keep', `Where we paused (${model.nodes.get(state.paused?.prevAt || state.from)?.name || 'current spot'})`],
    ['start', `${stop(tour.start)?.name || 'Tour start'}`],
    ['map', 'Pick start on map'],
  ];
  openSheet(`<h2>▶ Resume tour</h2>
    <p class="small muted">${Object.keys(state.visited).length} stops already visited and kept checked off.${pausedMins >= 1 ? ` Paused ${pausedMins < 60 ? pausedMins + ' min' : Math.round(pausedMins / 60) + ' h'} ago.` : ''}</p>
    <div class="field"><label for="res-from">Starting from</label>
      <select id="res-from">${startOpts.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></div>
    <div class="field"><label for="res-dl">${esc(exitDeadlineLabel())}</label>
      <input type="time" id="res-dl" value="${timeInputValue(dlDefault)}"></div>
    <div class="field"><label>Finish destination</label>
      <div class="dest-row"><span class="dest-val">${esc(activeExitLabel())}</span><button class="btn ghost" data-do="dest-open" data-back="resume">Change…</button></div></div>
    <div class="field switch"><label for="res-fresh">Fresh legs (reset energy to 100%)</label><input type="checkbox" id="res-fresh" ${pausedMins >= 30 ? 'checked' : ''}></div>
    <button class="btn block" data-do="resume-go">Resume tour</button>
    <button class="btn ghost block" style="margin-top:10px" data-do="close">Cancel</button>`);
}

function resumeTour() {
  const sheet = $('#sheet-body');
  const fromChoice = $('#res-from', sheet)?.value || 'keep';
  const dlVal = $('#res-dl', sheet)?.value;
  const fresh = $('#res-fresh', sheet)?.checked;
  if (dlVal) state.deadline = timeFromInput(dlVal);
  const frozenE = state.paused?.energy ?? energyNow();
  state.energy = { E: fresh ? 1 : frozenE, at: now(), drainMult: fresh ? 1 : (state.energy.drainMult || 1) };
  if (fresh) state.depthMult = 1;
  const prev = state.paused;
  state.paused = null;
  syncExitNode();
  closeSheet();
  if (fromChoice === 'gps' && gpsFresh()) {
    const g = gpsFresh();
    state.herePos = [g.lat, g.lon]; P.setHere(model, state.herePos);
    state.from = P.HERE_ID; state.at = null; state.phase = 'walking'; state.purpose = null; state.leftAt = now();
    replan({ keepTarget: false, quiet: true });
  } else if (fromChoice === 'start') {
    state.from = tour.start; state.at = null; state.phase = 'walking'; state.purpose = null; state.leftAt = now();
    replan({ keepTarget: false, quiet: true });
  } else if (fromChoice === 'map') {
    state.at = null; state.phase = 'walking'; state.purpose = null; state.leftAt = now();
    mapPick = 'here'; tab = 'map'; save(); render();
    toast('Tap the map where you are starting from.');
    return;
  } else if (prev?.prevPhase === 'stop' && prev.prevAt && !state.visited[prev.prevAt]) {
    state.phase = 'stop'; state.at = prev.prevAt; state.arrivedAt = now();
    replan({ quiet: true });
  } else {
    state.phase = 'walking'; state.at = null; state.purpose = null; state.leftAt = now();
    replan({ keepTarget: false, quiet: true });
  }
  logEv('resume', { from: state.from, exit: activeExitId(), fresh });
  requestWake(); startGps(); save(); tab = 'now'; render();
  toast('Back on tour.');
}

function toggleVisited(id) {
  const s = stop(id); if (!s) return;
  if (state.visited[id]) {
    delete state.visited[id];
    logEv('unvisit', { id });
    toast(`Removed ${s.name} from visited stops.`);
  } else {
    state.visited[id] = { arrived: now(), left: now(), shown: [], extra: [], manual: true };
    delete state.skipped[id];
    if (state.phase === 'stop' && state.at === id) {
      state.from = state.at; state.at = null; state.phase = 'walking'; state.shown = []; state.extra = []; state.purpose = null;
    }
    logEv('visit-manual', { id });
    toast(`Marked ${s.name} as visited.`);
  }
  if (state.phase !== 'setup' && state.phase !== 'paused') {
    replan({ keepTarget: state.phase === 'walking' && state.purpose === 'stop' && state.target !== id, quiet: true });
  }
  save(); stopSheet(id); render();
}

function setDestination(dest, { quiet = false } = {}) {
  state.destination = dest;
  syncExitNode();
  logEv('destination', { dest });
  if (state.purpose === 'exit') state.target = activeExitId();
  if (state.phase !== 'setup' && state.phase !== 'paused' && state.phase !== 'done') {
    replan({ keepTarget: state.phase === 'walking' && state.purpose === 'stop', quiet: true, optimise: true });
  }
  save();
  if (!quiet) toast(`Finish destination set to ${activeExitLabel()}.`);
  render();
}

function parseCoords(raw) {
  const m = String(raw || '').trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return [lat, lon];
}

function openStartSheet() {
  const cur = activeStartId();
  const rows = [...startPresets(), { id: 'gps', label: '📍 Where I am now', note: 'Uses the phone’s GPS when you press Start.' }].map(p => {
    const active = cur === p.id;
    return `<li><button class="site-row${active ? ' current' : ''}" data-do="start-pick" data-id="${esc(p.id)}">
      <span class="site-name">${esc(p.label || stop(p.id)?.name || p.id)}</span>
      <span class="small muted">${active ? 'Current start' : esc(p.note || '')}</span></button></li>`;
  }).join('');
  openSheet(`<h2>Start from</h2>
    <p class="small muted">Where the walk begins. The first leg is planned from here.</p>
    <ul class="site-list">${rows}</ul>
    <button class="btn ghost block" style="margin-top:10px" data-do="close">Cancel</button>`);
}

// ---- Plan a day ahead: start and finish times, lunch time and length, on a chosen date.
function openDaySheet() {
  const dp = state.dayPlan;
  const tomorrow = new Date(now() + 86400e3);
  const date = dp?.date || ymd(tomorrow.getTime());
  const hhmm = (ms, dflt) => ms ? timeInputValue(new Date(ms)) : dflt;
  const lunchOK = !!(tour.breaks?.cafe || P.cafeStops(model).length);
  const cafeName = stop(tour.breaks?.cafe?.at)?.name || tour.breaks?.cafe?.label || 'the café';
  openSheet(`<h2>📅 Plan a day ahead</h2>
    <p class="small muted">Works out the whole day from the times you expect, with energy fresh at the start and restored by lunch. Nothing changes on the day until you start.</p>
    ${tour.hours?.note ? `<p class="note small">${esc(tour.hours.note)}</p>` : ''}
    <div class="field"><label for="dp-date">Date</label><input type="date" id="dp-date" value="${esc(date)}"></div>
    <div class="btn-row">
      <div class="field"><label for="dp-start">Start</label><input type="time" id="dp-start" value="${hhmm(dp?.startMs, tour.hours?.open || '10:00')}"></div>
      <div class="field"><label for="dp-end">Finish by</label><input type="time" id="dp-end" value="${hhmm(dp?.endMs, tour.hours?.close || '16:00')}"></div>
    </div>
    <div class="field"><label>From ${esc(activeStartId() === 'gps' ? (startPresets()[0].label + ' (GPS on the day)') : activeStartLabel())} to ${esc(activeExitLabel())}</label>
      <div class="btn-row"><button class="btn ghost" data-do="start-open" data-back="day">Change start…</button><button class="btn ghost" data-do="dest-open" data-back="day">Change finish…</button></div></div>
    ${lunchOK ? `<div class="field switch"><label for="dp-lunch-on">Lunch at ${esc(cafeName)}</label><input type="checkbox" id="dp-lunch-on" ${dp?.lunchMin === 0 ? '' : 'checked'}></div>
    <div class="btn-row">
      <div class="field"><label for="dp-lunch">Lunch at</label><input type="time" id="dp-lunch" value="${hhmm(dp?.lunchMs, '12:30')}"></div>
      <div class="field"><label for="dp-lunch-min">Minutes</label><input type="number" id="dp-lunch-min" min="10" max="120" step="5" value="${dp?.lunchMin || tour.breaks?.cafe?.minutes || 40}"></div>
    </div>` : ''}
    <button class="btn block" data-do="day-make">Make the plan</button>
    <div id="dp-out"></div>
    <button class="btn ghost block" style="margin-top:10px" data-do="close">Close</button>`);
}
function dayInputs() {
  const sh = $('#sheet-body');
  const val = (sel) => $(sel, sh)?.value || '';
  const date = val('#dp-date');
  const at = (hm) => { const [y, mo, d] = date.split('-').map(Number), [h, m] = hm.split(':').map(Number); return new Date(y, mo - 1, d, h, m, 0, 0).getTime(); };
  if (!date || !val('#dp-start') || !val('#dp-end')) return { err: 'Enter a date, a start time and a finish time.' };
  const startMs = at(val('#dp-start')), endMs = at(val('#dp-end'));
  if (endMs <= startMs + 30 * 60e3) return { err: 'The finish time needs to be at least half an hour after the start.' };
  const lunchOn = !!$('#dp-lunch-on', sh)?.checked;
  const lunchMs = lunchOn && val('#dp-lunch') ? at(val('#dp-lunch')) : null;
  const lunchMin = lunchOn ? Math.max(10, Math.min(120, +val('#dp-lunch-min') || 40)) : 0;
  if (lunchMs && (lunchMs <= startMs || lunchMs + lunchMin * 60e3 >= endMs)) return { err: 'Lunch needs to fall between the start and the finish.' };
  return { date, startMs, endMs, lunchMs, lunchMin };
}
function dayParams(inp) {
  const lunchAt = tour.breaks?.cafe?.at || P.cafeStops(model)[0]?.id || null;
  const from = activeStartId() === 'gps' ? startPresets()[0].id : activeStartId();
  return { from, exit: activeExitId(), startS: inp.startMs / 1000, endS: inp.endMs / 1000, lunchS: inp.lunchMs ? inp.lunchMs / 1000 : null, lunchMin: inp.lunchMin, lunchAt: inp.lunchMs ? lunchAt : null, visited: state.visited, skipped: state.skipped, pinned: state.pinned };
}
const daySettings = () => ({ ...settings(), breakMinutes: dayDraft?.lunchMin || undefined, breakAt: dayDraft?.params.lunchAt || undefined });
function makeDayPlan(inp) {
  syncExitNode();
  const params = dayParams(inp);
  const st = { ...settings(), breakMinutes: inp.lunchMin || undefined, breakAt: params.lunchAt || undefined };
  const day = P.planDay(model, st, params);
  return { ...inp, from: params.from, lunchAt: day.lunch ? params.lunchAt : null, params, day, edited: false };
}
// Hand edits keep the order you set and only work out the new times.
function dayApply(route) {
  const r = dayDraft;
  r.day = P.retimeDay(model, daySettings(), r.params, route);
  r.edited = true;
  const out = $('#dp-out'); if (out) out.innerHTML = dayPlanHtml(r);
}
function dayInsertBest(route, id) {
  let best = null;
  for (let p = 0; p <= route.length; p++) {
    const cand = [...route.slice(0, p), id, ...route.slice(p)];
    const d = P.retimeDay(model, daySettings(), dayDraft.params, cand);
    const last = d.afternoon || d.morning;
    const over = Math.max(0, last.finish - dayDraft.params.endS) + (d.lunch && dayDraft.params.lunchS ? Math.max(0, d.morning.finish - dayDraft.params.lunchS) : 0);
    if (!best || over < best.over - 1 || (Math.abs(over - best.over) <= 1 && last.finish < best.fin)) best = { cand, over, fin: last.finish };
  }
  return best.cand;
}
// What the day looks like on a map: base map, each walk (morning one colour, afternoon another), numbered stops.
function dayMapHtml(r) {
  const route = r.day.route;
  const seq = [r.from, ...route.map(id => (id === P.BREAK_ID ? r.lunchAt : id)), r.params.exit];
  const leg = P.legs(model, daySettings());
  const seg = [], pts = [];
  let afternoon = false;
  const cut = route.indexOf(P.BREAK_ID);
  for (let i = 1; i < seq.length; i++) {
    if (seq[i - 1] === seq[i]) continue;
    const path = leg(seq[i - 1], seq[i]).fast.path.filter(id => nodePos(id));
    const xy = path.map(id => proj(nodePos(id)));
    pts.push(...xy);
    afternoon = cut >= 0 && i - 1 > cut;
    seg.push(`<polyline points="${xy.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${afternoon ? '#c26a1b' : '#1a73e8'}" stroke-width="4" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>`);
  }
  if (!pts.length) return '';
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const pad = 70, x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
  const w = Math.max(x1 - x0, 200), h = Math.max(y1 - y0, 160);
  const k = w / 360;
  let n = 0;
  const marks = [[r.from, 'S'], ...route.map(id => [id === P.BREAK_ID ? r.lunchAt : id, id === P.BREAK_ID ? '🍽' : String(++n)]), [r.params.exit, '🏁']];
  const dots = marks.map(([id, label]) => { const [x, y] = proj(nodePos(id)); const emoji = label.length > 1 || label === 'S';
    return `<g><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(emoji ? 11 : 9) * k}" fill="${label === 'S' || label === '🏁' ? '#1d2320' : '#fff'}" stroke="#1d2320" stroke-width="${1.5 * k}"/><text x="${x.toFixed(1)}" y="${(y + 3.6 * k).toFixed(1)}" text-anchor="middle" font-size="${(emoji ? 10 : 10.5) * k}" font-weight="700" fill="${label === 'S' || label === '🏁' ? '#fff' : '#1d2320'}">${label}</text></g>`; }).join('');
  dayMapFit = { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h };
  if (!dayMapView) dayMapView = { ...dayMapFit };
  const vb = `${dayMapView.x} ${dayMapView.y} ${dayMapView.w} ${dayMapView.h}`;
  const base = osmLayer ? `<g class="${k > 1.0 ? 'zfar' : ''}">${osmBase()}</g>` : '';
  return `<div class="daymap${dayMapBig ? ' big' : ''}"><div class="dm-ctl"><button data-dm="in">＋</button><button data-dm="out">－</button><button data-dm="fit">⤢</button><button data-dm="big">${dayMapBig ? '▭' : '⛶'}</button></div><svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" class="${k > 1.0 ? 'zfar' : ''}">${base}${seg.join('')}${dots}</svg>
    <div class="small muted">Blue: before lunch. Orange: after lunch. Numbers match the list.</div></div>`;
}
function dayPlanHtml(r) {
  const { day } = r;
  const route = day.route;
  const closeOf = (id) => { const s = stop(id); const c = s?.closes || (s?.building && tour.hours?.close); if (!c) return null; const [h, m] = c.split(':').map(Number); const d = new Date(r.startMs); d.setHours(h, m, 0, 0); return d.getTime() / 1000; };
  const warns = [];
  const rows = [`<li><span class="t">${fmtClock(r.startMs)}</span><span><span class="n">Leave ${esc(stop(r.from)?.name || 'the start')}</span></span><span></span></li>`];
  let prev = r.from, n = 0;
  const ctl = (id, i) => `<span class="day-ctl"><button data-do="day-up" data-id="${esc(id)}" aria-label="Move earlier"${i === 0 ? ' disabled' : ''}>↑</button><button data-do="day-down" data-id="${esc(id)}" aria-label="Move later"${i === route.length - 1 ? ' disabled' : ''}>↓</button>${id === P.BREAK_ID ? '' : `<button data-do="day-drop" data-id="${esc(id)}" aria-label="Remove">✕</button>`}</span>`;
  const stepAt = new Map();
  for (const p of [day.morning, day.afternoon]) if (p) for (const s of p.steps) if (s.type === 'stop') stepAt.set(s.id, s);
  route.forEach((id, i) => {
    if (id === P.BREAK_ID) {
      const pn = pramNote(prev, day.lunch.node);
      if (pn) rows.push(`<li class="pram-row"><span class="t"></span><span class="small">${esc(pn)}</span><span></span></li>`);
      rows.push(`<li class="break"><span class="t">${fmtClock(day.lunch.arrive * 1000)}</span><span><span class="n">🍽 Lunch at ${esc(stop(day.lunch.node)?.name || 'the café')}</span><div class="meta">until ${fmtClock(day.lunch.leave * 1000)}${r.params.lunchS && day.lunch.arrive > r.params.lunchS + 300 ? ` · ${Math.round((day.lunch.arrive - r.params.lunchS) / 60)} min later than planned` : ''}</div></span>${ctl(id, i)}</li>`);
      prev = day.lunch.node; return;
    }
    const s = stepAt.get(id); if (!s) return;
    const pn = pramNote(prev, id);
    if (pn) rows.push(`<li class="pram-row"><span class="t"></span><span class="small">${esc(pn)}</span><span></span></li>`);
    const c = closeOf(id);
    const late = c && s.arrive > c;
    if (late) warns.push(`${stop(id).short || stop(id).name} is reached at ${fmtClock(s.arrive * 1000)}, after it closes (${fmtClock(c * 1000)})`);
    rows.push(`<li><span class="t">${fmtClock(s.arrive * 1000)}</span><span><span class="n"><b class="dn">${++n}</b> ${esc(stop(id).name)}</span><div class="meta">${s.bullets.length}/${s.total} points · ${Math.max(1, Math.round(s.leg.time / 60))} min ${legWord(s.leg)}${late ? ' · ⚠ closed' : ''}</div></span>${ctl(id, i)}</li>`);
    prev = id;
  });
  const last = day.afternoon || day.morning;
  const pn = pramNote(prev, null);
  if (pn) rows.push(`<li class="pram-row"><span class="t"></span><span class="small">${esc(pn)}</span><span></span></li>`);
  const spare = Math.round((r.endMs / 1000 - last.finish) / 60);
  rows.push(`<li><span class="t">${fmtClock(last.finish * 1000)}</span><span><span class="n">🏁 ${esc(activeExitLabel())}</span><div class="meta">${spare >= 0 ? `${spare} min to spare before ${fmtClock(r.endMs)}` : `<b>${-spare} min after your ${fmtClock(r.endMs)} finish</b>`}</div></span><span></span></li>`);
  if (spare < 0) warns.unshift(`The day finishes ${-spare} min after your finish time: remove a stop or move one earlier`);
  const inRoute = new Set(route);
  const left = tour.stops.filter(s => s.kind === 'sight' && !inRoute.has(s.id) && !state.visited[s.id] && s.id !== tour.introStop && !(state.prefs.avoidSteps && P.needsSteps(model, s) && !P.pramPark(model, s)));
  const nStops = route.filter(id => id !== P.BREAK_ID).length;
  const dayName = new Date(r.startMs).toLocaleDateString('en-GB', { weekday: 'long' });
  return `<h3>${esc(new Date(r.startMs).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))}: ${nStops} stops</h3>
    ${dayMapHtml(r)}
    ${warns.length ? `<div class="note" style="border-left-color:var(--warn)">${warns.map(esc).join('<br>')}</div>` : ''}
    <ul class="plan-list day-list">${rows.join('')}</ul>
    <p class="small muted"><b>3/7 points</b> means three of the seven facts about that stop are planned to be read in the time available; the headline fact always comes first. Use ↑ ↓ to reorder (times update), ✕ to drop a stop.</p>
    ${left.length ? `<details class="day-left"><summary>Left out: ${left.length} stop${left.length === 1 ? '' : 's'} (tap to add one back)</summary>${left.map(s => `<div class="day-add"><span>${esc(s.short || s.name)}</span><button class="btn ghost" data-do="day-add" data-id="${esc(s.id)}">＋ Add</button></div>`).join('')}</details>` : ''}
    <p class="small muted">Times assume your current settings (walking speed${state.prefs.avoidSteps ? ', pushchair mode' : ''}, interests, detail). Garden and museum closing times are checked.</p>
    <button class="btn block" data-do="day-use">Use this plan on ${esc(dayName)}</button>
    ${r.edited ? '<button class="btn ghost block" style="margin-top:8px" data-do="day-make">Start again: let the planner choose</button>' : ''}
    ${state.dayPlan ? '<button class="btn ghost block" style="margin-top:8px" data-do="day-forget">Forget the saved plan</button>' : ''}`;
}
let dayDraft = null, startReturnTo = null;
let dayMapView = null, dayMapFit = null, dayMapKey = '', dayMapBig = false;
// Zoom, pan and enlarge for the day-plan map (buttons and one-finger drag; the zoom keeps the numbers readable).
function bindDayMap(root) {
  const redraw = () => { const m = $('.daymap svg', root); if (m && dayMapView) { m.setAttribute('viewBox', `${dayMapView.x} ${dayMapView.y} ${dayMapView.w} ${dayMapView.h}`); } };
  const zoom = (f) => { const v = dayMapView, cx = v.x + v.w / 2, cy = v.y + v.h / 2, w = Math.max(60, Math.min(dayMapFit.w * 2, v.w * f)), h = w * v.h / v.w; dayMapView = { x: cx - w / 2, y: cy - h / 2, w, h }; redraw(); };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dm]'); if (!b || !dayMapView) return;
    const a = b.dataset.dm;
    if (a === 'in') zoom(0.6); else if (a === 'out') zoom(1 / 0.6); else if (a === 'fit') { dayMapView = { ...dayMapFit }; redraw(); }
    else if (a === 'big') { dayMapBig = !dayMapBig; $('.daymap', root)?.classList.toggle('big', dayMapBig); b.textContent = dayMapBig ? '▭' : '⛶'; }
  });
  let drag = null;
  root.addEventListener('pointerdown', (e) => { if (!e.target.closest('.daymap svg') || !dayMapView) return; drag = { x: e.clientX, y: e.clientY, v: { ...dayMapView } }; e.target.closest('.daymap svg').setPointerCapture?.(e.pointerId); });
  root.addEventListener('pointermove', (e) => {
    if (!drag) return; const svg = $('.daymap svg', root), r = svg.getBoundingClientRect();
    dayMapView = { ...drag.v, x: drag.v.x - (e.clientX - drag.x) / r.width * drag.v.w, y: drag.v.y - (e.clientY - drag.y) / r.height * drag.v.h }; redraw();
  });
  const end = () => { drag = null; };
  root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
}

let destReturnTo = null;
function openDestinationSheet(back = null) {
  destReturnTo = back;
  const presets = (tour.destinations && tour.destinations.length)
    ? tour.destinations
    : [{ id: tour.exit, label: stop(tour.exit)?.name || 'Default exit' }];
  const curId = state.destination?.mode === 'stop' ? state.destination.id : (!state.destination ? tour.exit : null);
  const customPos = state.destination?.mode === 'custom' ? state.destination.pos : null;
  const customVal = customPos ? `${customPos[0].toFixed(5)}, ${customPos[1].toFixed(5)}` : '';
  const customLbl = state.destination?.mode === 'custom' ? (state.destination.label || '') : '';
  const rows = presets.map(p => {
    const active = curId === p.id;
    const lbl = p.label || p.name || stop(p.id)?.name || p.id;
    return `<li><button class="site-row${active ? ' current' : ''}" data-do="dest-preset" data-id="${esc(p.id)}" data-label="${esc(lbl)}">
      <span class="site-name">${esc(lbl)}</span>
      <span class="small muted">${active ? 'Current finish destination' : (p.note || '')}</span></button></li>`;
  }).join('');
  openSheet(`<h2>🏁 Finish destination</h2>
    <p class="small muted">Choose where this walking session should end. The planner routes your last stop towards it.</p>
    <ul class="site-list">${rows}</ul>
    <button class="btn secondary block" style="margin-top:10px" data-do="dest-map">📍 Pick destination on map</button>
    <h3>Or enter coordinates</h3>
    <div class="field"><label for="dest-coords">Latitude, Longitude</label>
      <input type="text" id="dest-coords" placeholder="e.g. 55.6794, 12.5877" value="${esc(customVal)}">
      <div class="hint">Paste coordinates from Google Maps or Apple Maps.</div></div>
    <div class="field"><label for="dest-label">Name (optional)</label>
      <input type="text" id="dest-label" placeholder="e.g. Dinner, Metro, Hotel" value="${esc(customLbl)}"></div>
    <div id="dest-err" class="small" style="color:var(--warn);margin-bottom:8px"></div>
    <button class="btn block" data-do="dest-coords">Use these coordinates</button>
    <button class="btn ghost block" style="margin-top:10px" data-do="${back === 'resume' ? 'open-resume' : back === 'day' ? 'day-open' : 'close'}">${back ? 'Back' : 'Cancel'}</button>`);
}

function arrive() {
  const target = state.target, purpose = state.purpose;
  state.from = target; state.arrivedAt = now();
  logEv('arrive', { id: target, purpose });
  if (purpose === 'stop') {
    state.phase = 'stop'; state.at = target;
    replan({ quiet: true });
    const step = plan.steps.find(s => s.type === 'stop' && s.id === target);
    state.shown = step ? step.bullets : [stop(target).bullets[0]?.id].filter(x => x != null);
    state.extra = [];
  } else if (purpose === 'cafe' || purpose === 'loo') {
    state.phase = 'break'; state.at = target; state.breakKind = purpose;
    const mins = purpose === 'cafe' ? breakCfg().minutes : (tour.breaks?.loo?.minutes ?? 6);
    state.breakEnds = now() + mins * 60000;
    replan({ quiet: true });
  } else {
    state.phase = 'done'; state.at = target;
  }
  save(); render();
  $('#view').scrollTop = 0;
}

function finishStop() {
  if (state.phase !== 'stop') return;
  state.visited[state.at] = { arrived: state.arrivedAt, left: now(), shown: state.shown, extra: state.extra };
  logEv('leave', { id: state.at, shown: state.shown.length, extra: state.extra.length });
  state.from = state.at; state.at = null; state.phase = 'walking'; state.leftAt = now();
  state.shown = []; state.extra = []; state.purpose = null;
  replan({ keepTarget: false });
  render();
  $('#view').scrollTop = 0;
}

function endBreak() {
  const kind = state.breakKind;
  if (kind === 'cafe') { setEnergy(Math.max(energyNow(), breakCfg().restore ?? 1), Math.max(1, state.energy.drainMult * 0.8)); state.depthMult = Math.max(1, (state.depthMult || 1) * 0.7); }
  else setEnergy(energyNow() + 0.08);
  logEv('break-end', { kind });
  state.from = state.at; state.at = null; state.phase = 'walking'; state.leftAt = now();
  state.breakKind = null; state.breakEnds = null; state.purpose = null; state._breakNudged = false;
  replan({ keepTarget: false });
  render();
}

// We had a coffee or a rest without using the break screen: top up energy as the café break does,
// drop any planned café stop (it has happened), and carry on with the same route.
function breakTaken() {
  if (state.phase === 'break') return endBreak();
  setEnergy(Math.max(energyNow(), breakCfg().restore ?? 1), Math.max(1, state.energy.drainMult * 0.8));
  state.depthMult = Math.max(1, (state.depthMult || 1) * 0.7);
  logEv('break-taken', { at: state.at, phase: state.phase });
  if (Array.isArray(state.route)) state.route = state.route.filter(id => id !== P.BREAK_ID);
  if (state.phase === 'walking' && state.purpose === 'cafe') { state.purpose = null; replan({ keepTarget: false }); }
  else replan({ keepTarget: state.phase === 'walking' && state.purpose === 'stop' });
  toast('Break noted: energy topped up, same route.');
  tab = 'now'; render();
}
function skipTarget() {
  if (state.purpose !== 'stop') { state.purpose = null; replan({ keepTarget: false }); render(); return; }
  state.skipped[state.target] = true;
  logEv('skip', { id: state.target });
  replan({ keepTarget: false });
  render();
}

function goTo(id, purpose = 'stop') {
  if (state.phase === 'setup') return;
  if (state.phase === 'stop' && state.at !== id) finishStopSilently();
  if (state.phase === 'break') { state.from = state.at; state.at = null; state.breakKind = null; }
  if (state.skipped[id]) delete state.skipped[id];
  state.phase = 'walking'; state.target = id; state.purpose = purpose; state.leftAt = now();
  replan({ keepTarget: true, optimise: true });
  closeSheet(); tab = 'now'; render();
}
function finishStopSilently() {
  state.visited[state.at] = { arrived: state.arrivedAt, left: now(), shown: state.shown, extra: state.extra };
  state.from = state.at; state.at = null; state.shown = []; state.extra = [];
}

function nudgeWeights(id, delta) {
  const s = stop(id); if (!s) return;
  const tally = {};
  for (const b of s.bullets) for (const [t, v] of Object.entries(b.tags)) tally[t] = (tally[t] || 0) + v * b.imp;
  const top = Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]);
  for (const t of top) state.prefs.weights[t] = clamp((state.prefs.weights[t] ?? 0.5) + delta, 0, 1);
  // Loving a striking place says something about looks, not just its topics.
  if ((s.wow ?? 0) >= 4) state.prefs.weights.looks = clamp((state.prefs.weights.looks ?? P.SIGHT_WEIGHTS.looks) + delta, 0, 1);
}

// Bored: fewer facts per stop from now on (not fewer stops), and energy runs down faster so a
// café break gets suggested sooner.
function bored() {
  setEnergy(energyNow() - 0.1, state.energy.drainMult * 1.3);
  state.depthMult = clamp((state.depthMult || 1) * 1.5, 0.4, 5);
  const here = state.at || (state.purpose === 'stop' ? state.target : null);
  logEv('bored', { at: here });
  if (state.phase === 'stop') {
    // Trim this stop hard (they want to move on now), then plan the rest with the new mood.
    const keep = state.depthMult;
    state.depthMult = keep * 3;
    replan({ quiet: true, optimise: true });
    const step = plan.steps.find(s => s.type === 'stop' && s.id === state.at);
    if (step) state.shown = state.shown.filter(id => step.bullets.includes(id));
    state.extra = [];
    state.depthMult = keep;
    replan({ quiet: true, optimise: true });
    toast('Got it. Trimmed this stop, fewer facts from now on, and a coffee break will come sooner.');
  } else {
    replan({ keepTarget: true, optimise: true });
    toast('Got it. Fewer facts per stop from now on, and a coffee break will come sooner.');
  }
  render();
}

function loving() {
  setEnergy(energyNow() + 0.1, state.energy.drainMult * 0.9);
  state.depthMult = clamp((state.depthMult || 1) * 0.7, 0.4, 5);
  state.prefs.siteInterest = clamp(state.prefs.siteInterest + 0.03, 0, 1);
  const here = state.at || (state.purpose === 'stop' ? state.target : null);
  if (here) nudgeWeights(here, 0.03);
  logEv('loving', { at: here });
  replan({ quiet: false, optimise: true });
  toast('Noted. A bit more depth from now on.');
  render();
}

// Re-route from an arbitrary spot (GPS fix or a tap on the map), or pick custom destination on map.
let mapPick = null; // null | 'here' | 'dest'
function rerouteFrom(pos, how) {
  if (state.phase === 'stop') finishStopSilently();
  if (state.phase === 'break') { state.from = state.at; state.at = null; state.breakKind = null; }
  state.herePos = pos;
  P.setHere(model, pos);
  state.from = P.HERE_ID; state.phase = 'walking'; state.purpose = null; state.leftAt = now();
  logEv('reroute', { pos, how });
  replan({ keepTarget: false, quiet: true, optimise: true });
  mapPick = null; tab = 'now';
  const t = state.target && stop(state.target);
  toast(`Re-routed from where you are.${t ? ' Next: ' + t.name + '.' : ''}`);
  render();
}
function offRoute() {
  const g = gpsFresh();
  if (g) return rerouteFrom([g.lat, g.lon], 'gps');
  mapPick = 'here'; tab = 'map'; render();
  toast('Tap the map where you are.');
}
function readHere(id) {
  if (state.phase === 'stop') finishStopSilently();
  if (state.skipped[id]) delete state.skipped[id];
  state.phase = 'walking'; state.target = id; state.purpose = 'stop';
  arrive();
}

function moreBullet() {
  const s = stop(state.at);
  const seen = new Set([...state.shown, ...state.extra]);
  const next = s.bullets.find(b => !seen.has(b.id) && (b.needs == null || seen.has(b.needs)));
  if (!next) return;
  state.extra.push(next.id);
  for (const [t, v] of Object.entries(next.tags)) state.prefs.weights[t] = clamp((state.prefs.weights[t] ?? 0.5) + 0.015 * v, 0, 1);
  setEnergy(energyNow() + 0.02);
  logEv('more', { id: state.at, b: next.id });
  save(); render();
}

function setDeadline(ms) {
  state.deadline = ms;
  logEv('deadline', { deadline: ms });
  replan({ keepTarget: false, optimise: true });
  render();
}

// ---------------------------------------------------------------- GPS, compass, wake lock
let gpsWatch = null;
function startGps() {
  if (gpsWatch != null || !('geolocation' in navigator)) return;
  gpsWatch = navigator.geolocation.watchPosition((p) => {
    const g = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
    state.gps = g;
    if (state.prefs.recordTrack && g.acc <= 50) {
      const last = state.track[state.track.length - 1];
      if (!last || P.haversine([last[0], last[1]], [g.lat, g.lon]) > 8 || g.t - last[2] > 60000) {
        state.track.push([+g.lat.toFixed(6), +g.lon.toFixed(6), g.t, Math.round(g.acc)]);
        if (state.track.length > 6000) state.track.shift();
      }
    }
    if (tab === 'now' && state.phase === 'walking') renderNowLight();
    if (tab === 'map') { followMapView(); renderMap(); }
  }, () => {}, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
function onOrientation(e) {
  if (e.absolute === false && e.webkitCompassHeading == null) return;
  const h = e.webkitCompassHeading ?? (e.alpha != null ? 360 - e.alpha : null);
  if (h == null) return;
  heading = h;
  rotateNavMap();
}
window.addEventListener('deviceorientationabsolute', onOrientation);
window.addEventListener('deviceorientation', (e) => { if (e.absolute || e.webkitCompassHeading != null) onOrientation(e); });
async function requestWake() {
  try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* not allowed */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state && state.phase !== 'setup' && state.phase !== 'done') requestWake(); });

function gpsFresh() {
  if (state.prefs.useGps === false) return null;
  const g = state.gps;
  return g && Date.now() - g.t < 30000 && g.acc <= 35 ? g : null;
}
function currentLeg() {
  if (state.phase !== 'walking' || !state.target) return null;
  if (state.purpose === 'stop' && plan?.steps[0]?.id === state.target) return plan.steps[0].leg;
  return P.legs(model, settings())(state.from, state.target).fast;
}
function alongPath(path, frac) {
  const pts = path.map(nodePos);
  const segs = []; let total = 0;
  for (let i = 1; i < pts.length; i++) { const d = P.haversine(pts[i - 1], pts[i]); segs.push(d); total += d; }
  let want = total * frac;
  for (let i = 0; i < segs.length; i++) {
    if (want <= segs[i] || i === segs.length - 1) {
      const f = segs[i] ? clamp(want / segs[i], 0, 1) : 1;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
    }
    want -= segs[i];
  }
  return pts[pts.length - 1];
}
function whereAmI() {
  const g = gpsFresh();
  if (g) return { pos: [g.lat, g.lon], kind: 'gps', acc: g.acc };
  if (state.phase === 'walking') {
    const leg = currentLeg();
    if (leg && leg.path && leg.time > 0) {
      const frac = clamp((now() - state.leftAt) / 1000 / leg.time, 0, 1);
      return { pos: alongPath(leg.path, frac), kind: 'est' };
    }
  }
  const id = state.at || state.from;
  return { pos: nodePos(id), kind: 'est' };
}

// ---------------------------------------------------------------- rendering: shell
function render() {
  if (!tour) return;
  $('#title').textContent = tour.name;
  renderStatus();
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  const v = $('#view');
  v.classList.toggle('map-mode', tab === 'map');
  const actionsOn = state.phase !== 'setup' && state.phase !== 'paused';
  $('#actions').style.display = actionsOn ? 'flex' : 'none';
  if (tab === 'now') { v.innerHTML = renderNow(); if (state.phase === 'walking') updateNavMap(); }
  else if (tab === 'map') {
    v.innerHTML = '<div class="map-wrap" id="mapwrap"></div>';
    // Walking: open on the current leg, once per leg, so panning in between isn't undone.
    const lk = state.phase === 'walking' ? `${state.target}|${state.leftAt}` : '';
    if (lk && lk !== mapLegKey) { mapLegKey = lk; mapView = legView() || mapView; mapFollow = true; }
    renderMap(true);
  }
  else if (tab === 'time') v.innerHTML = renderTimeline();
  else if (tab === 'plan') v.innerHTML = renderPlan();
  bindView();
}
function renderStatus() {
  const el = $('#status');
  if (state.phase === 'setup') { el.innerHTML = `<span>${esc(tour.subtitle || '')}</span>`; return; }
  if (state.phase === 'paused') {
    const nV = tour.stops.filter(s => s.kind === 'sight' && state.visited[s.id]).length;
    el.innerHTML = `
      <span class="pill">⏸ Paused · ${nV} visited</span>
      <span>${esc(activeExitLabel())}</span>
      <button class="pill pause-btn on" data-do="open-resume" style="margin-left:auto">▶ Resume</button>`;
    el.classList.remove('tight');
    return;
  }
  const left = (state.deadline - now()) / 1000;
  const E = energyNow();
  const exitTxt = hasCustomFinish()
    ? `${activeExitLabel().length > 13 ? activeExitLabel().slice(0, 12) + '…' : activeExitLabel()} ${fmtClock(state.deadline)}`
    : `${exitShortLabel()} ${fmtClock(state.deadline)}`;
  el.innerHTML = `
    <span class="pill">⏱ ${left > 0 ? fmtDur(left) + ' left' : 'past time!'}</span>
    <span>${esc(exitTxt)}</span>
    <span class="energy" title="Family energy (model)">⚡<span class="bar"><i style="width:${Math.round(E * 100)}%"></i></span></span>
    <button class="pill pram${state.prefs.avoidSteps ? ' on' : ''}" data-do="pram" aria-pressed="${!!state.prefs.avoidSteps}" title="Avoid steps (pushchair)">${state.prefs.avoidSteps ? '👶 no steps' : '👶'}</button>
    <button class="pill pause-btn" data-do="pause" title="Pause tour">⏸</button>`;
  el.classList.toggle('tight', !!state.prefs.avoidSteps || hasCustomFinish());
}

// Pushchair mode: a quick toggle for when the baby is asleep in the pram. The plan avoids stepped
// paths and stops that need steps until it's turned off again.
function togglePram() {
  state.prefs.avoidSteps = !state.prefs.avoidSteps;
  logEv('pram', { on: state.prefs.avoidSteps });
  if (state.phase !== 'setup' && state.phase !== 'paused') {
    const t = state.target && stop(state.target);
    const keep = state.phase === 'walking' && state.purpose === 'stop' && !(state.prefs.avoidSteps && t && P.needsSteps(model, t));
    replan({ keepTarget: keep, quiet: true, optimise: true });
  }
  save(); render();
  toast(state.prefs.avoidSteps ? 'Avoiding steps: the route is step-free from here.' : 'Steps are fine again: back to the usual route.');
}

// ---------------------------------------------------------------- Now tab
function renderNow() {
  switch (state.phase) {
    case 'setup': return renderSetup();
    case 'paused': return renderPaused();
    case 'walking': return renderWalking();
    case 'stop': return renderStop();
    case 'break': return renderBreak();
    case 'done': return renderDone();
  }
  return '';
}

function defaultDeadline() {
  if (dayPlanToday()) return new Date(state.dayPlan.endMs);
  const close = tour.hours?.close;
  let d = new Date(now() + 2 * 3600e3);
  if (close) {
    const [h, m] = close.split(':').map(Number);
    const c = new Date(now()); c.setHours(h, m, 0, 0);
    if (c.getTime() > now() + 30 * 60e3 && c < d) d = c;
  }
  d.setMinutes(Math.round(d.getMinutes() / 5) * 5, 0, 0);
  return d;
}
function timeInputValue(d) { return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
function timeFromInput(v) {
  const [h, m] = v.split(':').map(Number);
  const d = new Date(now()); d.setHours(h, m, 0, 0);
  if (d.getTime() < now() - 60e3) d.setDate(d.getDate() + 1);
  return d.getTime();
}

function renderSetup() {
  const p = state.prefs;
  const nStops = tour.stops.filter(s => s.kind !== 'facility').length;
  const nBul = tour.stops.reduce((n, s) => n + s.bullets.length, 0);
  const nVisited = tour.stops.filter(s => s.kind === 'sight' && state.visited[s.id]).length;
  const startName = activeStartLabel();
  const showDest = !!(tour.destinations?.length || tour.exitLabel || state.destination);
  return `
  <div class="card">
    <h1>${esc(tour.name)}</h1>
    <p class="muted">${esc(tour.subtitle || '')}. ${nStops} stops, ${nBul} points, re-planned live as the day changes.</p>
    ${tour.hours?.note ? `<p class="note">${esc(tour.hours.note)}</p>` : ''}
    ${nVisited ? `<div class="note">✓ ${nVisited} stop${nVisited === 1 ? '' : 's'} already marked visited — kept checked off when you start.</div>` : ''}
    <div class="field">
      <label for="dl">${esc(exitDeadlineLabel())}</label>
      <input type="time" id="dl" value="${timeInputValue(defaultDeadline())}">
    </div>
    <div class="field">
      <label>Start from</label>
      <div class="dest-row"><span class="dest-val">${esc(activeStartLabel()[0].toUpperCase() + activeStartLabel().slice(1))}</span><button class="btn ghost" data-do="start-open">Change…</button></div>
    </div>
    ${showDest ? `<div class="field">
      <label>Finish destination</label>
      <div class="dest-row"><span class="dest-val">${esc(activeExitLabel())}</span><button class="btn ghost" data-do="dest-open">Change…</button></div>
    </div>` : ''}
    <div class="field">
      <label for="si">How gripping is this place for us today?</label>
      <div class="slider-row"><input type="range" id="si" min="0" max="1" step="0.05" value="${p.siteInterest}"><output>${Math.round(p.siteInterest * 100)}</output></div>
      <div class="hint">Low = happy to skim and leave early. High = willing to linger and hear more.</div>
    </div>
    <div class="field switch"><label for="chrono">Follow the story in time order where it's not much further</label><input type="checkbox" id="chrono" ${p.chrono ? 'checked' : ''}></div>
    ${dayPlanToday() ? `<div class="note">📅 Using the day you planned: lunch at ${esc(stop(state.dayPlan.lunchAt)?.name || 'the café')} at about ${fmtClock(state.dayPlan.lunchMs)} for ${state.dayPlan.lunchMin} min. The order is kept until you use 🔄 Replan.</div>` : ''}
    <button class="btn secondary block" style="margin-bottom:10px" data-do="day-open">📅 Plan a day ahead${state.dayPlan && !dayPlanToday() ? ` (saved for ${esc(state.dayPlan.date)})` : ''}</button>
    <button class="btn block" id="go">Start ${activeStartId() === 'gps' ? 'from here' : `at ${esc(startName)}`}</button>
  </div>
  <div class="card small muted">
    Tip: try it at home first. Settings has a simulated clock (+5 / +15 min) so you can walk through a day on the sofa.
    Interests (engineering, space, Habsburgs, views…) are in Settings too.
  </div>`;
}

function renderPaused() {
  const nSights = tour.stops.filter(s => s.kind === 'sight').length;
  const nVisited = Object.keys(state.visited).filter(id => stop(id)?.kind === 'sight').length;
  return `
  <div class="card">
    <div class="small muted">Tour paused</div>
    <h1>Taking a break from ${esc(tour.name)}</h1>
    <p><b>${nVisited} of ${nSights}</b> sights visited so far. Your progress and energy (${Math.round(energyNow() * 100)}%) are saved until you’re ready to pick up again — later today or another day.</p>
    <p class="small muted">Current finish destination: <b>${esc(activeExitLabel())}</b></p>
    <button class="btn block" data-do="open-resume">▶ Resume tour</button>
    <div class="btn-row">
      <button class="btn secondary" data-do="dest-open">🏁 Destination</button>
      <button class="btn ghost" data-do="tab-plan">Visited list</button>
    </div>
  </div>`;
}

function upNext(skipFirst = true) {
  if (!plan) return '';
  const steps = plan.steps.slice(skipFirst ? 1 : 0, (skipFirst ? 1 : 0) + 4);
  if (!steps.length) return '';
  return `<div class="upnext">${steps.map(s => s.type === 'break'
    ? `<span class="chip outline">☕ ${esc(stop(s.node)?.short || 'café')}</span>`
    : `<span class="chip outline">${esc(stop(s.id).name)}</span>`).join('')}</div>`;
}

// "walk", or "with a metro ride" when the planned way includes a ride link.
function legWord(leg) {
  const rides = [];
  for (let i = 1; i < (leg?.path?.length || 0); i++) { const e = model.adj.get(leg.path[i - 1])?.find(x => x.to === leg.path[i])?.e; if (e?.ride) rides.push(e.ride.mode); }
  if (!rides.length) return 'walk';
  const kinds = [...new Set(rides)];
  return `with ${kinds.length > 1 ? 'a ride' : kinds[0] === 'metro' ? 'a metro ride' : kinds[0] === 'bus' ? 'a bus ride' : kinds[0] === 'ferry' ? 'a ferry ride' : 'a ride'}`;
}
const RIDE_ICON = { metro: '🚇', bus: '🚌', ferry: '⛴️', train: '🚆' };
function legDirections(leg) {
  if (!leg?.path || leg.path.length < 2) return '';
  const parts = [];
  for (let i = 1; i < leg.path.length; i++) {
    const a = leg.path[i - 1], b = leg.path[i];
    const e = model.adj.get(a).find(x => x.to === b)?.e;
    if (e && !e.ride && e.len < 5) continue; // zero-length hops (e.g. introduction → visitor centre)
    const name = e?.name || `To ${model.nodes.get(b).name}`;
    const secs = e?.ride ? e.ride.seconds : e ? (e.len * 1.15) / settings().speed : 0;
    if (e?.ride) { parts.push({ name, secs, scenic: 0, ride: e.ride }); continue; }
    const last = parts[parts.length - 1];
    if (last && last.name === name) last.secs += secs; else parts.push({ name, secs, scenic: e?.scenic ?? 0 });
  }
  return `<ol class="dirs">${parts.filter(p => p.name).map(p => `<li>${p.ride ? RIDE_ICON[p.ride.mode] || '🚆' : ''} ${esc(p.name)}${p.scenic >= 0.8 ? ' 🌿' : ''} <span class="small">(${Math.max(1, Math.round(p.secs / 60))} min)</span></li>`).join('')}</ol>`;
}

function navInfo() {
  const leg = currentLeg();
  const me = whereAmI();
  const tpos = nodePos(state.target);
  let aim = tpos;
  if (leg?.path?.length > 1) {
    const pts = leg.path.map(nodePos);
    let best = 0, bd = Infinity;
    pts.forEach((p, i) => { const d = P.haversine(me.pos, p); if (d < bd) { bd = d; best = i; } });
    aim = bd < 20 && best < pts.length - 1 ? pts[best + 1] : pts[Math.max(best, 1)];
    if (me.kind === 'est') aim = pts[Math.min(pts.length - 1, best + 1)];
  }
  const brg = P.bearing(me.pos, aim);
  const remaining = me.kind === 'gps' ? P.haversine(me.pos, tpos) * 1.15 : null;
  const legLeft = leg ? Math.max(0, leg.time - (now() - state.leftAt) / 1000) : 0;
  const near = me.kind === 'gps' && P.haversine(me.pos, tpos) < 25 && !stop(state.target)?.indoor;
  let other = null, off = false;
  if (me.kind === 'gps' && !near) {
    // Wandered up to a different stop?
    let bd = 25;
    for (const s of tour.stops) {
      if (s.kind !== 'sight' || s.indoor || s.id === state.target || state.visited[s.id]) continue;
      const d = P.haversine(me.pos, s.pos);
      if (d < bd) { bd = d; other = s; }
    }
    // Or just off the planned path?
    if (!other && leg?.path?.length) off = P.distanceToPath(model, me.pos, leg.path) > Math.max(60, me.acc + 25);
  }
  return { leg, me, brg, remaining, legLeft, near, other, off };
}
function bannerHtml(nav, s) {
  if (nav.near) return `<div class="banner"><span>You look to be at <b>${esc(s.name)}</b></span><button class="btn secondary" style="background:#fff" data-do="arrive">Start</button></div>`;
  if (nav.other) return `<div class="banner"><span>You're at <b>${esc(nav.other.name)}</b>. Read it now?</span><button class="btn secondary" style="background:#fff" data-do="here-stop" data-id="${nav.other.id}">Yes</button></div>`;
  if (nav.off) return `<div class="banner" style="background:var(--accent)"><span>Off the planned path?</span><button class="btn secondary" style="background:#fff" data-do="reroute-gps">Re-route</button></div>`;
  return '';
}

// Pushchair parking prompts (pushchair mode only): leave it before the first stop without step-free access, collect it after the last.
function pramNote(prevId, id) {
  if (!state.prefs.avoidSteps) return '';
  const a = prevId && prevId !== P.BREAK_ID ? stop(prevId) : null, b = id && id !== P.BREAK_ID ? stop(id) : null;
  const inB = b && P.pramless(model, b), inA = a && P.pramless(model, a);
  if (inB && !inA) return `🅿️ ${P.pramPark(model, b).park}`;
  if (!inB && inA) return `🅿️ ${P.pramPark(model, a).collect || 'Collect the pushchair.'}`;
  return '';
}
function renderWalking() {
  const tgt = state.target;
  if (!tgt) return `<div class="card">Working out the plan…</div>`;
  const purpose = state.purpose;
  const s = stop(tgt);
  const nav = navInfo();
  const title = purpose === 'cafe' ? `☕ ${s?.name || breakCfg().label || 'Café'}` : purpose === 'loo' ? `🚻 Loo: ${s?.name || 'Toilets'}` : purpose === 'exit' ? exitHeadingLabel() : s.name;
  const step0 = plan?.steps[0];
  const scenicNote = purpose === 'stop' && step0?.leg?.scenic ? '<div class="small scenic-tag">🌿 Taking the scenic way: worth the extra minutes today.</div>' : '';
  const indoor = s?.indoor ? `<div class="note">${esc(tour.buildings?.[s.building]?.note || 'Indoors: GPS won’t help here; tap “We’re here” when you arrive.')}</div>` : '';
  const cafeNote = purpose === 'cafe' && s?.note ? `<div class="note">ⓘ ${esc(s.note)}</div>` : '';
  const bullets = purpose === 'stop' && step0 ? `<div class="small muted">${step0.bullets.length} of ${step0.total} points planned here · arrive ~${fmtClock(step0.arrive * 1000)}</div>` : '';
  return `
  <div id="bannerslot">${bannerHtml(nav, s || { name: activeExitLabel() })}</div>
  <div class="card">
    <div class="small muted">${purpose === 'exit' ? 'Tour complete' : 'Next'}</div>
    <h1>${esc(title)}</h1>
    ${purpose === 'stop' ? `<div>${chip(s.era, stopDate(s))}${s.approx ? '<span class="chip outline">approx. position</span>' : ''}</div>` : ''}
    <div class="turn" id="turn">${turnHtml(nav)}</div>
    ${navMapHtml()}
    <div class="nav-info">
      <div class="dist" id="dist">${nav.remaining != null ? fmtDist(nav.remaining) : `~${fmtDur(nav.legLeft)}`}</div>
      <div class="muted" id="dirword">${dirWord(nav)}</div>
      <div class="small muted" id="gpsline">${nav.me.kind === 'gps' ? `GPS ±${Math.round(nav.me.acc)} m` : 'Position estimated from walking time'}</div>
    </div>
    ${scenicNote}
    ${legDirections(nav.leg)}
    ${(() => { const n = purpose === 'stop' || purpose === 'exit' || purpose === 'cafe' ? pramNote(state.from, tgt) : ''; return n ? `<div class="note pram-note">${esc(n)}</div>` : ''; })()}
    ${indoor}
    ${cafeNote}
    ${bullets}
    <div class="btn-row">
      <button class="btn" data-do="arrive">${purpose === 'exit' ? 'We’re there' : 'We’re here'}</button>
      ${purpose === 'stop' ? '<button class="btn ghost" data-do="skip">Skip it</button>' : ''}
      ${purpose === 'cafe' || purpose === 'loo' ? '<button class="btn ghost" data-do="cancel-detour">Cancel</button>' : ''}
    </div>
  </div>
  ${purpose === 'stop' ? `<div class="small muted">Coming up</div>${upNext()}` : ''}
  <button class="btn ghost block" style="margin-top:14px" data-do="offroute">📍 We're somewhere else: re-route</button>`;
}
// ---- The next instruction, in words: "In 100 m: turn left onto Gothersgade, just after the Netto".
let stepsFor = { key: '', steps: [] };
function legSteps(path) {
  const key = path.join() + '|' + landmarkList.length;
  if (stepsFor.key !== key) stepsFor = { key, steps: D.turnSteps(model, path, landmarkList) };
  return stepsFor.steps;
}
function turnHtml(nav) {
  const path = nav.leg?.path;
  if (!path || path.length < 2) return '';
  const steps = legSteps(path);
  const prog = D.progressAlong(model, path, nav.me.pos);
  const targetName = state.target ? (stop(state.target)?.short && !stop(state.target).short.includes('.') ? stop(state.target).short : stop(state.target)?.name) : '';
  if (prog.off > Math.max(70, (nav.me.acc || 0) + 40) && nav.me.kind === 'gps') {
    return `<div class="turn-icon">↩️</div><div><div class="turn-main">About ${Math.round(prog.off / 10) * 10} m off the route</div><div class="turn-then">Head back towards the dotted line, or tap Replan.</div></div>`;
  }
  const n = D.nextStep(steps, prog.along, targetName);
  if (!n) return '';
  const after = steps.find(x => x.dist > n.step.dist + 1 && x.kind !== 'start');
  const then = after && n.step.kind !== 'arrive' && after.dist - n.step.dist < 400 ? `<div class="turn-then">Then ${D.sayStep(after, targetName).replace(/^./, c => c.toLowerCase())} (${Math.round((after.dist - n.step.dist) / 10) * 10} m)</div>` : '';
  return `<div class="turn-icon">${n.icon}</div><div><div class="turn-main">${esc(n.text)}</div>${then}</div>`;
}
function updateTurn(nav) {
  const el = $('#turn'); if (!el) return;
  const h = turnHtml(nav);
  if (el.innerHTML !== h) el.innerHTML = h;
}

// ---- Live navigation map on the Now screen: a close-up of where we are, turning with the phone.
// Up is the way the phone faces (compass); without a compass, up is the way to the next point on the route.
const NM_MIN_METRES = 110; // narrowest the Now map gets, metres across
let nmUp = 0;
function dirWord(nav) { return `head ${P.compassWord(nav.brg)}${heading == null ? ' <span class="small">(no compass: map turns to face the route)</span>' : ''}`; }
function navMapHtml() {
  const base = osmLayer ? `<svg id="nm-base" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${osmBase()}</svg>` : '';
  return `<div class="navmap" id="navmap"><div class="nm-rot" id="nm-rot">${base}<svg id="nm-top" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg></div>
    <svg class="nm-me" viewBox="-20 -20 40 40"><path d="M0 -15 L11 13 L0 8 L-11 13 Z" fill="#1a73e8" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>
    <div class="nm-n" id="nm-n">N</div></div>`;
}
function rotateNavMap(brg) {
  const r = $('#nm-rot'); if (!r) return;
  if (brg != null) nmUp = brg;
  const up = heading ?? nmUp;
  r.style.transform = `rotate(${(-up).toFixed(0)}deg)`;
  const n = $('#nm-n');
  if (n) { const a = -up * Math.PI / 180; n.style.left = `${50 + 44 * Math.sin(a)}%`; n.style.top = `${50 - 44 * Math.cos(a)}%`; }
}
function updateNavMap(nav = navInfo()) {
  const el = $('#navmap'); if (!el) return;
  const W = el.clientWidth || 360, H = el.clientHeight || 320;
  // Zoom: show about a minute of walking ahead, or as far as the next turn if that is further (up to 250 m).
  // We sit low in the frame (65% down) so most of it is the way ahead. Wider only when we are off the route.
  let near = null;
  const path = nav.leg?.path;
  let aheadM = settings().speed * 60;
  if (path?.length > 1) {
    let bd = Infinity;
    path.forEach((id, i) => { const d = P.haversine(nav.me.pos, nodePos(id)); if (d < bd) { bd = d; near = { id, i, d }; } });
    const n = D.nextStep(legSteps(path), D.progressAlong(model, path, nav.me.pos).along);
    if (n) aheadM = Math.min(250, Math.max(aheadM, n.remaining + 15));
  }
  aheadM = Math.max(aheadM, 60);
  let across = Math.max(NM_MIN_METRES, W * (aheadM * 1.08) / (0.65 * H));
  if (near && near.d > 40) across = Math.min(5000, Math.max(across, near.d * 2.2 + 60));
  const k = across / W;
  const [mx, my] = proj(nav.me.pos);
  const w = 1.8 * W * k, h = 1.8 * H * k; // the rotating layer is 180% of the frame, with us 65% down, so corners stay filled
  const vbs = `${(mx - w / 2).toFixed(1)} ${(my - h / 2).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
  $('#nm-base')?.setAttribute('viewBox', vbs);
  const top = $('#nm-top'); if (!top) return;
  top.setAttribute('viewBox', vbs);
  const pt = (id) => proj(nodePos(id)).map(v => v.toFixed(1)).join(',');
  const parts = [];
  const route = (path, cur) => {
    if (!path || path.length < 2) return;
    const wd = (cur ? 6 : 3.5) * k, op = cur ? 1 : 0.55;
    let walk = [path[0]];
    const flush = () => { if (walk.length > 1) parts.push(`<polyline points="${walk.map(pt).join(' ')}" fill="none" stroke="var(--route)" stroke-width="${wd}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`); };
    for (let i = 1; i < path.length; i++) {
      const ride = model.adj.get(path[i - 1])?.find(x => x.to === path[i])?.e.ride;
      if (ride) { flush(); walk = [path[i]]; parts.push(`<polyline points="${pt(path[i - 1])} ${pt(path[i])}" fill="none" stroke="#2f5d9e" stroke-width="${wd}" stroke-dasharray="${8 * k},${6 * k}" opacity="${op}"/>`); } else walk.push(path[i]);
    }
    flush();
  };
  if (plan?.steps?.[1] && state.purpose === 'stop') route(plan.steps[1].leg.path, false);
  route(nav.leg?.path, true);
  if (near && near.d > 40) parts.push(`<line x1="${mx}" y1="${my}" x2="${proj(nodePos(near.id))[0]}" y2="${proj(nodePos(near.id))[1]}" stroke="#555" stroke-width="${3 * k}" stroke-dasharray="${4 * k},${5 * k}"/>`);
  for (const s of tour.stops) {
    if (s.kind === 'intro') continue;
    const [x, y] = proj(s.pos);
    if (Math.abs(x - mx) > w / 2 || Math.abs(y - my) > h / 2) continue;
    const tgt = s.id === state.target;
    const fac = s.kind === 'facility' ? facilityMark(s) : null;
    if (tgt) parts.push(`<circle class="pulse" cx="${x}" cy="${y}" r="${22 * k}" fill="var(--accent)" opacity="0.4"/>`);
    parts.push(`<circle cx="${x}" cy="${y}" r="${(tgt ? 11 : 6.5) * k}" fill="${tgt ? 'var(--accent)' : fac ? fac.fill : state.visited[s.id] ? '#8a8f8c' : 'var(--brand)'}" stroke="#fff" stroke-width="${2 * k}"/>`);
  }
  top.innerHTML = parts.join('');
  rotateNavMap(nav.brg);
}
function renderNowLight() {
  if (state.phase !== 'walking') return;
  const nav = navInfo();
  const d = $('#dist'); if (!d) return;
  d.textContent = nav.remaining != null ? fmtDist(nav.remaining) : `~${fmtDur(nav.legLeft)}`;
  updateNavMap(nav);
  updateTurn(nav);
  const w = $('#dirword'); if (w) w.innerHTML = dirWord(nav);
  const g = $('#gpsline'); if (g) g.textContent = nav.me.kind === 'gps' ? `GPS ±${Math.round(nav.me.acc)} m` : 'Position estimated from walking time';
  const slot = $('#bannerslot');
  if (slot) { const h = bannerHtml(nav, stop(state.target) || { name: activeExitLabel() }); if (slot.innerHTML !== h) slot.innerHTML = h; }
}

// ---------------------------------------------------------------- photos
// tours/<id>.photos.json maps photo ids to files and credits (tools/fetch-photos.mjs). Bullets,
// toddler tasks and a stop's "look" line can name a photo; it shows as a thumbnail, and tapping
// it opens it full size with the credit. All of a tour's photos are fetched once when online, so
// the service worker has them for offline use.
let photoCredits = {};
// Wider history for the timeline: knowledge/reference/<pack>/timeline.json for each pack the tour lists.
let contextEvents = [];
const REGION_FLAG = { Denmark: '🇩🇰', Britain: '🇬🇧', England: '🇬🇧', Egypt: '🇪🇬', World: '🌍' };
function loadContext() {
  contextEvents = [];
  const packs = tour.knowledge?.timeline || [], forTour = tour.id;
  Promise.all(packs.map(p => fetch(`knowledge/reference/${p}/timeline.json`).then(r => (r.ok ? r.json() : null)).catch(() => null)))
    .then(list => {
      if (tour.id !== forTour) return;
      contextEvents = list.filter(Boolean).flatMap(t => (t.events || []).map(e => ({ ...e, region: e.region || t.region || 'World', sources: t.sources || {} })))
        .sort((a, b) => a.year - b.year);
      if (tab === 'time') render();
    });
}
function loadPhotos() {
  if (!tour.photos) return;
  fetch(tour.photos).then(r => (r.ok ? r.json() : {})).then(c => {
    photoCredits = c || {};
    setTimeout(() => Object.values(photoCredits).forEach(p => fetch(p.file).catch(() => {})), 4000);
    render();
  }).catch(() => {});
}
function thumbHtml(pid) {
  const p = pid && photoCredits[pid];
  return p ? `<button class="thumb" data-photo="${esc(pid)}" aria-label="Show photo"><img src="${esc(p.file)}" alt="" loading="lazy"></button>` : '';
}
function openPhoto(pid) {
  const p = photoCredits[pid]; if (!p) return;
  const lic = p.licence ? (p.licenceUrl ? `<a href="${esc(p.licenceUrl)}" target="_blank" rel="noopener">${esc(p.licence)}</a>` : esc(p.licence)) : '';
  const via = p.page ? ` via <a href="${esc(p.page)}" target="_blank" rel="noopener">${/wikimedia/.test(p.page) ? 'Wikimedia Commons' : 'source'}</a>` : '';
  openSheet(`<img class="photo-full" src="${esc(p.file)}" alt="">
    <div class="small muted" style="margin-top:6px">Photo: ${esc(p.credit || 'unknown')}${lic ? `, ${lic}` : ''}${via}</div>
    <div class="btn-row"><button class="btn ghost" data-do="close">Close</button></div>`);
}
const kidText = (k) => (typeof k === 'string' ? k : k?.t || '');
const kidPhoto = (k) => (typeof k === 'string' ? null : k?.photo);

function bulletHtml(s, id, extra) {
  const b = s.bullets.find(x => x.id === id);
  if (!b) return '';
  const flag = reviewMode && (b.verify || (b.src || []).includes('gk')) ? `<span class="flag">${b.verify ? 'check' : 'general knowledge'}</span>` : '';
  const src = reviewMode ? `<span class="src">${(b.src || []).map(k => esc(tour.sources[k]?.[0] || k)).join(' · ')}</span>` : '';
  return `<li class="${extra ? 'extra' : ''}">${thumbHtml(b.photo)}${esc(b.t)}${flag}${src}</li>`;
}

function renderStop() {
  const s = stop(state.at);
  const shownSet = new Set([...state.shown, ...state.extra]);
  const ordered = s.bullets.filter(b => shownSet.has(b.id));
  const remaining = s.bullets.filter(b => !shownSet.has(b.id)).length;
  const nextStep = plan?.steps[1];
  const nextTxt = nextStep ? (nextStep.type === 'break' ? `☕ ${stop(nextStep.node)?.short || 'café break'}` : stop(nextStep.id).name) : (hasCustomFinish() ? activeExitLabel() : 'back to the car');
  const leaveBy = plan?.steps[0]?.leave ? fmtClock(plan.steps[0].leave * 1000) : null;
  return `
  <div class="card">
    <div>${chip(s.era, stopDate(s))}</div>
    <h1>${esc(s.name)}</h1>
    ${s.look ? `<p class="look">${thumbHtml(s.photo)}${esc(s.look)}</p>` : ''}
    ${s.note ? `<div class="note">ⓘ ${esc(s.note)}</div>` : ''}
    ${(s.kids || []).length ? `<div class="kid">${thumbHtml(kidPhoto(s.kids[0]))}<b>For the little one</b>${esc(kidText(s.kids[0]))}</div>` : ''}
    <ul class="bullets">${ordered.map(b => bulletHtml(s, b.id, state.extra.includes(b.id))).join('')}</ul>
    ${remaining ? `<button class="btn ghost block" style="margin-top:10px" data-do="more">More (${remaining} left)</button>` : ''}
    <button class="btn secondary block" style="margin-top:10px" data-do="ask">💬 Ask about this</button>
    <button class="btn block" style="margin-top:12px" data-do="done">Done: next is ${esc(nextTxt)}</button>
    ${leaveBy ? `<div class="small muted center" style="margin-top:8px">Plan has you moving on about ${leaveBy}</div>` : ''}
  </div>`;
}

function renderBreak() {
  const s = stop(state.at);
  const label = state.breakKind === 'cafe' ? (s?.name || breakCfg().label || 'Café break') : 'Loo stop';
  const nextStep = plan?.steps[0];
  return `
  <div class="card">
    <div class="small muted">${state.breakKind === 'cafe' ? 'Warm-up & coffee break' : esc(s?.name || '')}</div>
    <h1>${state.breakKind === 'cafe' ? '☕' : '🚻'} ${esc(label)}</h1>
    ${s?.note && state.breakKind === 'cafe' ? `<div class="note">ⓘ ${esc(s.note)}</div>` : ''}
    <p>Planned back on tour by <b>${fmtClock(state.breakEnds)}</b>. Take longer if you need to: the plan adapts when you tap the button.</p>
    ${s?.facilities?.includes('play') && state.breakKind === 'cafe' ? '<div class="kid"><b>For the little one</b>Play area time!</div>' : ''}
    <button class="btn block" data-do="endbreak">Back on tour</button>
    ${nextStep ? `<div class="small muted center" style="margin-top:8px">Then: ${esc(nextStep.type === 'break' ? (stop(nextStep.node)?.name || 'café') : stop(nextStep.id).name)}</div>` : ''}
  </div>`;
}

function renderDone() {
  const v = Object.entries(state.visited);
  const pts = v.reduce((n, [, x]) => n + (x.shown?.length || 0) + (x.extra?.length || 0), 0);
  const left = (state.deadline - now()) / 1000;
  return `
  <div class="card">
    <h1>That’s the tour</h1>
    <p>${v.length} stops and ${pts} points. ${left > 600 ? `You still have ${fmtDur(left)} if anyone fancies more.` : ''}</p>
    ${left > 600 ? '<button class="btn secondary block" data-do="resume">Carry on after all</button>' : ''}
  </div>`;
}

// ---------------------------------------------------------------- Plan tab
function renderPlan() {
  const visited = Object.keys(state.visited).map(id => `<li class="visited"><span class="t">${fmtClock(state.visited[id].arrived)}</span><span><span class="n">${esc(stop(id)?.name || id)}</span>${state.visited[id].manual ? '<div class="meta">Marked visited</div>' : ''}</span><button data-sheet="${id}">⋯</button></li>`);
  if (state.phase === 'setup' || !plan) {
    return `<div class="card">Start the tour to see the plan.</div>${visited.length ? `<h3>Already visited</h3><div class="card"><ul class="plan-list">${visited.join('')}</ul></div>` : ''}`;
  }
  const rows = [];
  if (state.phase === 'stop') rows.push(`<li><span class="t">now</span><span><span class="n">${esc(stop(state.at).name)}</span><div class="meta">you are here</div></span><span></span></li>`);
  plan.steps.forEach((s, i) => {
    if (state.phase === 'stop' && i === 0) return;
    if (s.type === 'break') {
      const cafeName = stop(s.node)?.name || breakCfg().label || 'Café break';
      rows.push(`<li class="break"><span class="t">${fmtClock(s.arrive * 1000)}</span><span><span class="n">☕ ${esc(cafeName)}</span><div class="meta">${Math.round((s.leave - s.arrive) / 60)} min · restores energy</div></span><span></span></li>`);
      return;
    }
    const st = stop(s.id);
    const prevId = i > 0 ? plan.steps[i - 1].id || plan.steps[i - 1].node : (state.phase === 'stop' ? state.at : state.from);
    const pn = pramNote(prevId, s.id);
    if (pn) rows.push(`<li class="pram-row"><span class="t"></span><span class="small">${esc(pn)}</span><span></span></li>`);
    rows.push(`<li><span class="t">${fmtClock(s.arrive * 1000)}</span><span><span class="n">${esc(st.name)}</span><div class="meta">${chip(st.era, stopDate(st))} ${s.bullets.length}/${s.total} points · ${Math.max(1, Math.round(s.leg.time / 60))} min ${legWord(s.leg)}${s.leg.scenic ? ' 🌿' : ''}${state.pinned[s.id] ?? st.mustSee ? ' · ★' : ''}</div></span><button data-sheet="${s.id}">⋯</button></li>`);
  });
  if (plan.back?.leg) rows.push(`<li><span class="t">${fmtClock(plan.finish * 1000)}</span><span><span class="n">${esc(exitPlanLabel())}</span><div class="meta">${Math.max(1, Math.round(plan.back.leg.time / 60))} min ${legWord(plan.back.leg)}${plan.back.leg.scenic ? ' 🌿' : ''}</div></span><button data-do="dest-open">🏁</button></li>`);
  const dropped = plan.dropped.map(d => `<li class="dropped"><span class="t">–</span><span><span class="n">${esc(stop(d.id).name)}</span><div class="meta">${esc(d.reason)}</div></span><button data-sheet="${d.id}">⋯</button></li>`);
  const skipped = Object.keys(state.skipped).map(id => `<li class="dropped"><span class="t">–</span><span><span class="n">${esc(stop(id).name)}</span><div class="meta">Skipped by you</div></span><button data-sheet="${id}">⋯</button></li>`);
  const slack = plan.slack;
  return `
  <div class="card">
    <div class="kv">
      <span class="muted">Plan finishes</span><span><b>${fmtClock(plan.finish * 1000)}</b> (${slack >= 60 ? fmtDur(slack) + ' spare' : slack < -60 ? 'over by ' + fmtDur(-slack) : 'right on time'})</span>
      <span class="muted">Destination</span><span>${esc(activeExitLabel())}</span>
      <span class="muted">Energy now</span><span>${Math.round(energyNow() * 100)}%${state.phase === 'paused' ? ' (paused)' : ''}</span>
      <span class="muted">Order</span><span>${state.prefs.chrono ? 'following the timeline where sensible' : 'shortest sensible route'}</span>
    </div>
    ${plan.slack > 15 * 60 ? '<p class="small muted">Finishing early on purpose: at your current interest and energy, the remaining stops aren’t worth the time. Tap “Loving it” or raise interest in Settings to stretch it.</p>' : ''}
    <ul class="plan-list">${rows.join('')}</ul>
    <p class="small muted">"3/7 points": three of the seven facts about that stop are planned in the time available. The headline fact always comes first, and more are added when there is time to spare.</p>
  </div>
  ${dropped.length + skipped.length ? `<h3>Left out</h3><div class="card"><ul class="plan-list">${dropped.join('')}${skipped.join('')}</ul></div>` : ''}
  ${visited.length ? `<h3>Done</h3><div class="card"><ul class="plan-list">${visited.join('')}</ul></div>` : ''}`;
}

function stopSheet(id) {
  const s = stop(id);
  const pinned = state.pinned[id] ?? s.mustSee;
  const isVisited = !!state.visited[id];
  const statusTxt = isVisited ? 'Visited' : state.skipped[id] ? 'Skipped' : plan?.route.includes(id) ? 'In the plan' : 'Not in the plan';
  openSheet(`
    <div>${chip(s.era, stopDate(s))}<span class="chip outline">${statusTxt}</span></div>
    <h2 style="margin-top:8px">${esc(s.name)}</h2>
    ${s.look ? `<p class="look">${thumbHtml(s.photo)}${esc(s.look)}</p>` : ''}
    ${s.note ? `<div class="note">ⓘ ${esc(s.note)}</div>` : ''}
    ${P.needsSteps(model, s) ? `<div class="note">Steps here${P.pramPark(model, s) ? `: no step-free access. ${esc(P.pramPark(model, s).note)}` : state.prefs.avoidSteps ? ': left out while avoiding steps (👶).' : '.'}</div>` : ''}
    <p class="small muted">${s.bullets.length} points · about ${Math.round((s.dwell + s.bullets.reduce((n, b) => n + P.bulletSeconds(b, settings()), 0)) / 60)} min for everything</p>
    ${state.phase !== 'setup' && state.phase !== 'paused' && !isVisited ? `<button class="btn block" data-do="goto" data-id="${id}">Go here next</button>` : ''}
    <div class="btn-row">
      <button class="btn secondary" data-do="pin" data-id="${id}">${pinned ? '★ Must-see (on)' : '☆ Make must-see'}</button>
      <button class="btn ghost" data-do="toggle-visit" data-id="${id}">${isVisited ? 'Undo visited' : '✓ Mark visited'}</button>
    </div>
    <div class="btn-row">
      ${state.skipped[id] ? `<button class="btn ghost" data-do="unskip" data-id="${id}">Un-skip</button>` : `<button class="btn ghost" data-do="skipid" data-id="${id}">Skip</button>`}
    </div>
    <details style="margin-top:12px"><summary>Preview the points</summary><ul class="bullets">${s.bullets.map(b => bulletHtml(s, b.id)).join('')}</ul></details>
    <button class="btn ghost block" style="margin-top:12px" data-do="close">Close</button>`);
}

// ---------------------------------------------------------------- Timeline tab
function renderTimeline() {
  const here = state.at || (state.purpose === 'stop' ? state.target : null);
  const hereEra = here ? stop(here).era : null;
  const order = new Map((plan?.route || []).filter(x => x !== P.BREAK_ID).map((id, i) => [id, i + 1]));
  const status = (id) => {
    if (id === state.at) return '<span class="tl-status" style="color:var(--accent)">● here now</span>';
    if (state.visited[id]) return '<span class="tl-status" style="color:var(--good)">✓ seen</span>';
    if (id === state.target && state.phase === 'walking') return '<span class="tl-status" style="color:var(--accent)">→ heading there</span>';
    if (order.has(id)) return `<span class="tl-status muted">#${order.get(id)} in plan</span>`;
    return '<span class="tl-status muted">not planned</span>';
  };
  // An event with `more` opens to explain itself (what happened, who was affected, what came
  // next); one linked to a stop opens that stop.
  const evHtml = (x) => {
    const cls = `tl-ev${x.stop && x.stop === here ? ' here' : ''}`;
    if (!x.more) {
      const row = `<span class="y">${x.year}</span><span>${esc(x.label)}</span>`;
      return x.stop ? `<div class="${cls} link" data-sheet="${x.stop}">${row}</div>` : `<div class="${cls}">${row}</div>`;
    }
    const srcs = (x.src || []).map(k => tour.sources[String(k)]).filter(Boolean)
      .map(([t, u]) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>` : esc(t)).join(' · ');
    const st = x.stop && stop(x.stop);
    const btns = (st ? `<button class="btn ghost" data-sheet="${x.stop}">📍 ${esc(st.short || st.name)}</button>` : '')
      + (llm.available() ? `<button class="btn ghost" data-do="ask" data-q="${esc(`Tell me more about this: ${x.label} (${x.year}).`)}">💬 Ask more</button>` : '');
    return `<details class="${cls} tl-more"><summary><span class="y">${x.year}</span><span>${esc(x.label)} <span class="tl-chev">▸</span></span></summary>
      <div class="tl-body"><p>${esc(x.more)}</p>${srcs ? `<div class="small muted">Source: ${srcs}</div>` : ''}${btns ? `<div class="btn-row">${btns}</div>` : ''}</div></details>`;
  };
  const yr = (y, to) => { const f = (v) => (v < 0 ? `${-v} BC` : String(v)); return to && to !== y ? `${f(y)}–${f(to)}` : f(y); };
  const ctxHtmlOne = (x) => {
    const srcs = (x.src || []).map(k => x.sources[k]).filter(Boolean)
      .map(([t, u]) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>` : esc(t)).join(' · ');
    const ask = llm.available() ? `<div class="btn-row"><button class="btn ghost" data-do="ask" data-q="${esc(`Tell me more about this: ${x.label} (${yr(x.year, x.to)}).`)}">💬 Ask more</button></div>` : '';
    return `<details class="tl-ev tl-more ctx"><summary><span class="y">${yr(x.year, x.to)}</span><span>${REGION_FLAG[x.region] || '🌍'} ${esc(x.label)} <span class="tl-chev">▸</span></span></summary>
      <div class="tl-body">${x.more ? `<p>${esc(x.more)}</p>` : ''}${srcs ? `<div class="small muted">Source: ${srcs}</div>` : ''}${ask}</div></details>`;
  };
  const html = tour.eras.map(e => {
    const evs = tour.events.filter(x => x.year >= e.from && x.year <= e.to);
    const stops = tour.stops.filter(s => s.era === e.id && s.kind === 'sight');
    const items = [
      ...evs.map(evHtml),
      ...stops.map(s => `<div class="tl-ev stop ${s.id === here ? 'here' : ''}" data-sheet="${s.id}"><span class="y">${s.date || ''}</span><span>📍 ${esc(s.name)} ${status(s.id)}</span></div>`),
    ];
    const ctx = state.prefs.context === false ? [] : contextEvents.filter(x => x.year >= e.from && x.year <= e.to);
    const regions = [...new Set(ctx.map(x => x.region))];
    const ctxHtml = ctx.length ? `<details class="tl-context"><summary>${regions.map(r => REGION_FLAG[r] || '🌍').join('')} Meanwhile${regions.length ? ' in ' + esc(regions.map(r => r === 'World' ? 'the world' : r).join(' and ')) : ''}: ${ctx.length} event${ctx.length === 1 ? '' : 's'} <span class="tl-chev">▸</span></summary>${ctx.map(ctxHtmlOne).join('')}</details>` : '';
    return `<section class="tl-era ${e.id === hereEra ? 'here' : ''}" style="border-color:${e.colour}">
      <h2>${esc(e.name)}</h2><div class="years">${e.from}–${e.to === 2026 ? 'today' : e.to}</div>
      <p>${esc(e.summary)}</p>${items.join('')}${ctxHtml}</section>`;
  }).join('');
  const intro = tour.introStop && stop(tour.introStop);
  const brief = intro ? `<div class="card"><details><summary><b>${esc(intro.name)}</b> <span class="small muted">(${intro.bullets.length} points)</span></summary><ul class="bullets" style="margin-top:8px">${intro.bullets.map(b => bulletHtml(intro, b.id)).join('')}</ul></details></div>` : '';
  return `${brief}<p class="small muted">How the place developed. 📍 = stops; tap one for details. Tap a line marked ▸ for more about it.${contextEvents.length ? ' Each period also lists what was happening in the country and the world at the time.' : ''}</p>${html}`;
}

// ---------------------------------------------------------------- Map tab
// The OpenStreetMap layer (tours/<id>.map.json, from tools/fetch-osm.mjs) is drawn once into its own
// SVG under the stops; panning and zooming only change its viewBox. Without it, the tour's
// schematic shapes are drawn instead.
let osmLayer = null, osmSvg = '';
const OSM_FILL = { site: 'var(--site)', field: 'var(--field)', park: 'var(--park)', lawn: 'var(--lawn)', garden: 'var(--garden)', playground: 'var(--garden)', wood: 'var(--wood)', parking: 'var(--parking)', water: 'var(--water)', building: 'var(--building)' };
let landmarkList = [];
// Named things along the way ("the Netto"): OpenStreetMap shops, cafés and so on, plus the tour's own sights.
function loadLandmarks() {
  const own = tour.stops.filter(s => s.kind === 'sight' && !s.indoor).map(s => ({ name: s.short && !s.short.includes('.') ? s.short : s.name, pos: s.pos, type: 'sight' }));
  landmarkList = own;
  if (!tour.map?.osm) return;
  fetch(tour.map.osm.replace('.map.json', '.landmarks.json')).then(r => r.ok ? r.json() : []).then(l => {
    if (Array.isArray(l)) {
      // A name that occurs more than once is a chain (Netto, 7-Eleven): the ones people recognise.
      const count = new Map(); for (const x of l) count.set(x[0], (count.get(x[0]) || 0) + 1);
      landmarkList = [...own, ...l.map(([name, la, lo, type]) => ({ name, pos: [la, lo], type, chain: count.get(name) > 1 }))];
    }
  }).catch(() => {});
}
function loadOsm() {
  loadLandmarks();
  if (!tour.map?.osm) return;
  fetch(tour.map.osm).then(r => r.ok ? r.json() : null).then(l => {
    if (!l?.features) return;
    osmLayer = l; osmSvg = '';
    if (tab === 'map') renderMap(true);
    else if (tab === 'now' && state?.phase === 'walking') render();
  }).catch(() => {});
}
function osmBase() {
  if (osmSvg) return osmSvg;
  const pt = (p) => proj(p).map(v => v.toFixed(1)).join(',');
  const ring = (r) => 'M' + r.map(pt).join('L') + 'Z';
  const line = (f, stroke, w, extra = '') => `<polyline points="${f.line.map(pt).join(' ')}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
  const NS = ' vector-effect="non-scaling-stroke"';
  const out = [];
  for (const f of osmLayer.features) {
    if (f.rings) {
      const fill = OSM_FILL[f.kind]; if (!fill) continue;
      const edge = f.kind === 'building' ? ` stroke="var(--building-edge)" stroke-width="0.8"${NS}`
        : f.kind === 'site' ? ` stroke="var(--site-edge)" stroke-width="1.5" stroke-dasharray="6 4"${NS}` : '';
      out.push(`<path d="${f.rings.map(ring).join('')}" fill="${fill}" fill-rule="evenodd"${edge}/>`);
    } else if (f.line) {
      if (f.kind === 'waterline') out.push(line(f, 'var(--water)', f.width || 3));
      else if (f.kind === 'road') {
        // Wider for main streets; service lanes only when zoomed in.
        const major = /^(primary|secondary|tertiary|trunk)/.test(f.hw || '');
        out.push(line(f, 'var(--road)', major ? 4.5 : f.hw === 'service' ? 1.6 : 3, NS + (f.hw === 'service' ? ' class="fine"' : '')));
      } else if (f.kind === 'path') {
        // Sidewalks, crossings and cycle lanes only when zoomed in, so the streets read clearly from afar.
        const fine = f.sub === 'sidewalk' || f.sub === 'crossing' || f.hw === 'cycleway' || f.hw === 'service';
        const wide = f.hw === 'pedestrian' ? 3 : 1.4;
        out.push(line(f, 'var(--path)', wide, NS + (fine ? ' class="fine"' : '') + (f.steps ? ' stroke-dasharray="2 2"' : '')));
      }
      else if (f.kind === 'wall') out.push(line(f, 'var(--wall)', 1.2, NS));
    }
  }
  return (osmSvg = out.join(''));
}
// Facility markers: car parks, hotels, stations, cafés and entrances get distinct symbols, else "i".
function facilityMark(s) {
  const f = s.facilities || [];
  if (f.includes('hotel')) return { glyph: 'H', fill: '#2f5d9e' };
  if (f.includes('station')) return { glyph: 'M', fill: '#2f5d9e' };
  if (f.includes('cafe')) return { glyph: '☕', fill: '#7c4d2b' };
  if (f.includes('parking')) return { glyph: 'P', fill: '#2f5d9e' };
  if (f.includes('entrance')) return { glyph: '⇥', fill: '#555' };
  return { glyph: 'i', fill: '#555' };
}
// Where to put a shape's name: its centre if that's inside it, otherwise (a U-shaped canal, say)
// the edge point nearest the centre, nudged inwards.
function labelPoint(ring) {
  const r = ring.map(proj);
  const c = r.reduce((a, p) => [a[0] + p[0] / r.length, a[1] + p[1] / r.length], [0, 0]);
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > c[1]) !== (r[j][1] > c[1]) && c[0] < (r[j][0] - r[i][0]) * (c[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  }
  if (inside) return c;
  let best = r[0], bd = Infinity;
  for (let i = 0; i < r.length - 1; i++) {
    const [a, b] = [r[i], r[i + 1]];
    const L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * (b[0] - a[0]) + (c[1] - a[1]) * (b[1] - a[1])) / L2));
    const q = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    const d = Math.hypot(q[0] - c[0], q[1] - c[1]);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}
const ringNear = (ring, pos, m) => ring.some(p => P.haversine(p, pos) < m);
// Names of water, woods and gardens, and a P on car parks; sized for the current zoom.
function osmLabels(k) {
  const out = [];
  for (const f of osmLayer.features) {
    if (!f.rings || !f.name) continue;
    const isP = f.kind === 'parking';
    if (isP && tour.stops.some(s => (s.facilities || []).includes('parking') && ringNear(f.rings[0], s.pos, 60))) continue;
    if (!isP && (k > 1.6 || !['water', 'wood', 'garden', 'lawn', 'playground'].includes(f.kind))) continue;
    const [x, y] = labelPoint(f.rings[0]);
    if (isP) out.push(`<g><rect x="${x - 8 * k}" y="${y - 8 * k}" width="${16 * k}" height="${16 * k}" rx="${3 * k}" fill="#2f5d9e"/><text x="${x}" y="${y + 4.5 * k}" font-size="${12 * k}" font-weight="700" fill="#fff" text-anchor="middle">P</text></g>`);
    else out.push(`<text class="lbl" x="${x}" y="${y}" font-size="${10.5 * k}" stroke-width="${3 * k}" text-anchor="middle" fill-opacity="0.75" font-style="italic">${esc(f.name)}</text>`);
  }
  return out.join('');
}
// Street names along their roads, upright and only where they fit, when zoomed in (k = metres per pixel).
let streetGeo = null;
function streetLabels(k, vb) {
  if (!osmLayer || k > 3.5) return '';
  if (!streetGeo) {
    streetGeo = [];
    for (const f of osmLayer.features) {
      if (!f.line || !f.name || (f.kind !== 'road' && f.kind !== 'path') || f.hw === 'service') continue;
      const pts = f.line.map(proj);
      let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (len < 25) continue;
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      streetGeo.push({ name: f.name, pts, len, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
    }
  }
  const fs = 10.5 * k, out = [], seen = new Set();
  const vis = streetGeo.filter(g => g.x1 > vb.x && g.x0 < vb.x + vb.w && g.y1 > vb.y && g.y0 < vb.y + vb.h && g.len > g.name.length * fs * 0.62).sort((a, b) => b.len - a.len);
  let n = 0;
  for (const g of vis) {
    if (n >= 70) break;
    const key = g.name + '|' + Math.round(g.pts[0][0] / (150 * k)) + '|' + Math.round(g.pts[0][1] / (150 * k));
    if (seen.has(key)) continue; seen.add(key);
    const cdx = g.pts[g.pts.length - 1][0] - g.pts[0][0], cdy = g.pts[g.pts.length - 1][1] - g.pts[0][1];
    const pts = (Math.abs(cdx) >= Math.abs(cdy) ? cdx < 0 : cdy > 0) ? [...g.pts].reverse() : g.pts; // keep the text upright
    const id = 'sl' + n++;
    out.push(`<path id="${id}" d="M${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L')}" fill="none"/><text class="lbl street" font-size="${fs}" stroke-width="${3 * k}" dy="${-1.5 * k}"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${esc(g.name)}</textPath></text>`);
  }
  return out.join('');
}
const LAT0 = () => tour.map?.centre?.[0] ?? model.nodes.get(tour.start).pos[0];
function proj(p) {
  const lat0 = LAT0(), lon0 = model.nodes.get(tour.start).pos[1];
  return [(p[1] - lon0) * Math.cos(lat0 * Math.PI / 180) * 111320, -(p[0] - lat0) * 110574];
}
function fitView() {
  const pts = [...model.nodes.values()].map(n => proj(n.pos));
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  pts.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
  const pad = 60;
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}
function renderMap(fresh = false) {
  const wrap = $('#mapwrap');
  if (!wrap) return;
  if (!mapView) mapView = fitView();
  const W = wrap.clientWidth || 360, H = wrap.clientHeight || 600;
  // keep aspect ratio of the screen
  const vb = { ...mapView };
  const ar = W / H;
  if (vb.w / vb.h > ar) { const nh = vb.w / ar; vb.y -= (nh - vb.h) / 2; vb.h = nh; } else { const nw = vb.h * ar; vb.x -= (nw - vb.w) / 2; vb.w = nw; }
  const k = vb.w / W; // metres per pixel
  const pt = (p) => proj(p).map(v => v.toFixed(1)).join(',');
  const parts = [];
  if (osmLayer) parts.push(osmLabels(k), streetLabels(k, vb));
  for (const f of osmLayer ? [] : tour.map?.features || []) {
    const fill = { wood: 'var(--wood)', garden: 'var(--garden)', lawn: 'var(--lawn)', building: 'var(--building)', water: 'var(--water)' }[f.kind];
    if (f.poly) parts.push(`<polygon points="${f.poly.map(pt).join(' ')}" fill="${fill}" stroke="${f.kind === 'building' ? '#8c7b5e' : 'none'}" stroke-width="${1.5 * k}"/>`);
    if (f.line) parts.push(`<polyline points="${f.line.map(pt).join(' ')}" fill="none" stroke="${fill}" stroke-width="${f.width || 10}" stroke-linecap="round" stroke-linejoin="round"/>`);
    if (f.circle) { const [cx, cy] = proj(f.circle); parts.push(`<circle cx="${cx}" cy="${cy}" r="${f.r}" fill="${fill}"/>`); }
    if (f.label && k < 2.2) {
      const c = f.poly ? f.poly.reduce((a, p) => [a[0] + p[0] / f.poly.length, a[1] + p[1] / f.poly.length], [0, 0]) : f.line[Math.floor(f.line.length / 2)];
      const [x, y] = proj(c);
      parts.push(`<text class="lbl" x="${x}" y="${y}" font-size="${11 * k}" stroke-width="${3 * k}" text-anchor="middle" fill-opacity="0.7" font-style="italic">${esc(f.label)}</text>`);
    }
  }
  // paths (the planner's network; with the OpenStreetMap layer the real paths show instead)
  for (const e of osmLayer ? [] : model.edges) {
    if (e.temp || (model.nodes.get(e.a).building && model.nodes.get(e.b).building)) continue;
    const col = e.scenic >= 0.8 ? '#5a9e7a' : '#b9ad92';
    parts.push(`<line x1="${proj(model.nodes.get(e.a).pos)[0]}" y1="${proj(model.nodes.get(e.a).pos)[1]}" x2="${proj(model.nodes.get(e.b).pos)[0]}" y2="${proj(model.nodes.get(e.b).pos)[1]}" stroke="${col}" stroke-width="${2 * k}" stroke-dasharray="${e.scenic >= 0.8 ? 'none' : `${4 * k},${3 * k}`}" opacity="0.9"/>`);
  }
  // planned route
  if (plan && state.phase !== 'setup') {
    const legsList = [];
    if (state.phase === 'walking' && (state.purpose === 'cafe' || state.purpose === 'loo' || state.purpose === 'exit')) legsList.push({ path: currentLeg()?.path, cur: true });
    plan.steps.forEach((s, i) => legsList.push({ path: s.leg.path, cur: i === 0 && state.phase === 'walking' }));
    if (plan.back?.leg) legsList.push({ path: plan.back.leg.path });
    for (const L of legsList) {
      if (!L.path || L.path.length < 2) continue;
      const w = (L.cur ? 5 : 3) * k;
      // Walking stretches in one line; rides (metro and so on) as a dashed blue line between the stations.
      let walk = [L.path[0]];
      const flush = () => { if (walk.length > 1) parts.push(`<polyline points="${walk.map(id => pt(nodePos(id))).join(' ')}" fill="none" stroke="var(--route)" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${L.cur ? 1 : 0.6}"/>`); };
      for (let i = 1; i < L.path.length; i++) {
        const ride = model.adj.get(L.path[i - 1])?.find(x => x.to === L.path[i])?.e.ride;
        if (ride) {
          flush(); walk = [L.path[i]];
          parts.push(`<polyline points="${pt(nodePos(L.path[i - 1]))} ${pt(nodePos(L.path[i]))}" fill="none" stroke="#2f5d9e" stroke-width="${w}" stroke-dasharray="${6 * k},${5 * k}" stroke-linecap="butt"/>`);
        } else walk.push(L.path[i]);
      }
      flush();
    }
  }
  // stops
  const order = new Map((plan?.route || []).filter(x => x !== P.BREAK_ID).map((id, i) => [id, i + 1]));
  const r = 11 * k;
  for (const s of tour.stops) {
    if (s.kind === 'intro') continue;
    const [x, y] = proj(s.pos);
    const visited = !!state.visited[s.id];
    const isTarget = state.phase === 'walking' && s.id === state.target;
    const isHere = s.id === state.at;
    const n = order.get(s.id);
    const fac = s.kind === 'facility' ? facilityMark(s) : null;
    const fill = fac ? fac.fill : visited ? '#8a8f8c' : (isTarget || isHere) ? 'var(--accent)' : n ? 'var(--brand)' : 'var(--card)';
    const stroke = n || visited || isTarget || isHere || s.kind === 'facility' ? '#fff' : '#8a8f8c';
    const small = s.indoor && k > 1.2;
    const rr = small ? r * 0.55 : r;
    if (isTarget || isHere) parts.push(`<circle class="pulse" cx="${x}" cy="${y}" r="${rr * 2}" fill="var(--accent)" opacity="0.4"/>`);
    parts.push(`<g data-sheet="${s.kind === 'facility' ? '' : s.id}"><circle cx="${x}" cy="${y}" r="${rr}" fill="${fill}" stroke="${stroke}" stroke-width="${2 * k}"/>`);
    if (!small) parts.push(`<text class="num" x="${x}" y="${y}" font-size="${10 * k}">${fac ? fac.glyph : visited ? '✓' : n ?? (s.photoSpot ? '📷' : '')}</text>`);
    const soon = n != null && n <= (state.phase === 'stop' ? 3 : 2);
    const showLbl = k < 0.95 ? (!small || k < 0.45) : (isTarget || isHere || soon || s.kind === "facility");
    if (showLbl) parts.push(`<text class="lbl" x="${x + rr + 3 * k}" y="${y + 4 * k}" font-size="${12 * k}" stroke-width="${3 * k}">${s.photoSpot ? '📷 ' : ''}${esc(k < 0.6 ? s.name : (s.short || s.name))}</text>`);
    parts.push('</g>');
  }
  // custom finish destination pin
  if (state.destination?.mode === 'custom' && Array.isArray(state.destination.pos)) {
    const [dx, dy] = proj(state.destination.pos);
    parts.push(`<g><circle cx="${dx}" cy="${dy}" r="${r}" fill="#1d2320" stroke="#fff" stroke-width="${2 * k}"/><text class="num" x="${dx}" y="${dy}" font-size="${10 * k}">🏁</text><text class="lbl" x="${dx + r + 3 * k}" y="${dy + 4 * k}" font-size="${12 * k}" stroke-width="${3 * k}">${esc(state.destination.label || 'Finish')}</text></g>`);
  }
  // me
  if (state.phase !== 'setup') {
    const me = whereAmI();
    const [mx, my] = proj(me.pos);
    if (me.kind === 'gps') parts.push(`<circle cx="${mx}" cy="${my}" r="${me.acc}" fill="#1a73e8" opacity="0.12"/><circle cx="${mx}" cy="${my}" r="${7 * k}" fill="#1a73e8" stroke="#fff" stroke-width="${2.5 * k}"/>`);
    else parts.push(`<circle cx="${mx}" cy="${my}" r="${7 * k}" fill="none" stroke="#1a73e8" stroke-width="${3 * k}" stroke-dasharray="${3 * k},${2 * k}"/>`);
  }
  const vbs = `${vb.x} ${vb.y} ${vb.w} ${vb.h}`;
  const svg = `<svg id="map" viewBox="${vbs}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
  const legend = osmLayer ? '● planned &nbsp;✓ seen &nbsp;<span style="color:var(--route)">━</span> route &nbsp;<span style="color:#1a73e8">◉</span> you'
    : '● planned &nbsp;✓ seen &nbsp;<span style="color:#5a9e7a">━</span> scenic &nbsp;<span style="color:#1a73e8">◉</span> you';
  const note = osmLayer ? `Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors. ${tour.map?.osmNote || ''}` : esc(tour.map?.note || '');
  const pickTxt = mapPick === 'dest' ? 'Tap the map where you want to finish' : 'Tap where you are to re-route';
  if (fresh || !$('#map')) {
    wrap.classList.toggle('has-osm', !!osmLayer);
    wrap.innerHTML = (osmLayer ? `<svg id="basemap" class="${k > 1.0 ? 'zfar' : ''}" viewBox="${vbs}" xmlns="http://www.w3.org/2000/svg">${osmBase()}</svg>` : '') + svg + `<div class="map-ctrl"><button data-map="in">＋</button><button data-map="out">－</button><button data-map="fit">⤢</button><button data-map="me">◎</button><button data-map="pick" title="We're here">📍</button></div>
      <div class="map-legend" id="pickhint" style="top:auto;bottom:44px;background:var(--accent);color:#fff;${mapPick ? '' : 'display:none'}">${pickTxt}</div>
      <div class="map-legend">${legend}</div>
      <div class="map-note">${note}</div>`;
    bindMap(wrap);
  } else {
    $('#map').outerHTML = svg;
    $('#basemap')?.setAttribute('viewBox', vbs);
    $('#basemap')?.classList.toggle('zfar', k > 1.0);
    const h = $('#pickhint'); if (h) { h.style.display = mapPick ? '' : 'none'; h.textContent = pickTxt; }
  }
}
// A view of the next few minutes of the current leg, from where we are now (and us), for walking.
const AHEAD_SECS = 300;
let mapFollow = false;
function legView() {
  const leg = state.phase === 'walking' ? currentLeg() : null;
  if (!leg?.path?.length) return null;
  const me = whereAmI().pos;
  let at = 0, bd = Infinity;
  leg.path.forEach((id, i) => { const d = P.haversine(me, nodePos(id)); if (d < bd) { bd = d; at = i; } });
  // If we are past the nearest node, start from the next one: nothing behind us is useful.
  if (at < leg.path.length - 1 && P.haversine(me, nodePos(leg.path[at + 1])) < P.haversine(nodePos(leg.path[at]), nodePos(leg.path[at + 1]))) at++;
  const pts = [proj(me)];
  let secs = 0;
  for (let i = Math.max(at, 0); i < leg.path.length && secs < AHEAD_SECS; i++) {
    pts.push(proj(nodePos(leg.path[i])));
    if (i + 1 >= leg.path.length) break;
    const e = model.adj.get(leg.path[i])?.find(x => x.to === leg.path[i + 1])?.e;
    if (e?.ride) break; // a ride is a jump across the city: stop at the station
    secs += e ? (e.len * 1.15) / settings().speed : 0;
    if (secs >= AHEAD_SECS) pts.push(proj(nodePos(leg.path[i + 1])));
  }
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const pad = 45, x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
  const w = Math.max(x1 - x0, 140), h = Math.max(y1 - y0, 140);
  return { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h };
}
// While following, keep the view on the next few minutes as we move.
function followMapView() {
  if (!mapFollow || tab !== 'map' || state.phase !== 'walking') return;
  const v = legView(); if (v) mapView = v;
}
let mapLegKey = '';
function viewBoxNow() {
  const v = $('#map')?.viewBox?.baseVal;
  return v ? { x: v.x, y: v.y, w: v.width, h: v.height } : mapView;
}
function bindMap(wrap) {
  const ptrs = new Map();
  let startView = null, startPts = null;
  // One gesture = from the first finger down to the last up. It is a tap only if it stayed put, was
  // short, and never had a second finger: otherwise a drag or pinch could select a stop on release.
  let g = { moved: 0, multi: false, t0: 0, origin: new Map() };
  const isTap = () => !g.multi && g.moved < 16 && performance.now() - g.t0 < 500;
  const toWorld = (cx, cy, v) => {
    const r = wrap.getBoundingClientRect();
    return [v.x + (cx - r.left) / r.width * v.w, v.y + (cy - r.top) / r.height * v.h];
  };
  let raf = 0;
  const redraw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderMap(); }); };
  wrap.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.map-ctrl')) return;
    if (ptrs.size === 0) g = { moved: 0, multi: false, t0: performance.now(), origin: new Map() };
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    g.origin.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size > 1) g.multi = true;
    startView = { ...mapView }; startPts = new Map(ptrs); mapFollow = false;
    wrap.setPointerCapture?.(e.pointerId);
  });
  wrap.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    const o = g.origin.get(e.pointerId); if (o) g.moved = Math.max(g.moved, Math.hypot(e.clientX - o[0], e.clientY - o[1]));
    const r = wrap.getBoundingClientRect();
    if (ptrs.size === 1 && startPts.size === 1) {
      const [sx, sy] = [...startPts.values()][0];
      mapView = { ...startView, x: startView.x - (e.clientX - sx) / r.width * startView.w, y: startView.y - (e.clientY - sy) / r.height * startView.h };
      redraw();
    } else if (ptrs.size === 2 && startPts.size === 2) {
      const [a0, b0] = [...startPts.values()], [a1, b1] = [...ptrs.values()];
      const d0 = Math.hypot(a0[0] - b0[0], a0[1] - b0[1]), d1 = Math.hypot(a1[0] - b1[0], a1[1] - b1[1]);
      const s = clamp(d0 / d1, 0.2, 5);
      const cx = (a0[0] + b0[0]) / 2, cy = (a0[1] + b0[1]) / 2;
      const [wx, wy] = toWorld(cx, cy, startView);
      mapView = { x: wx - (wx - startView.x) * s, y: wy - (wy - startView.y) * s, w: startView.w * s, h: startView.h * s };
      redraw();
    }
  });
  const up = (e) => {
    const was = ptrs.get(e.pointerId), st = startPts?.get(e.pointerId);
    ptrs.delete(e.pointerId);
    startView = { ...mapView }; startPts = new Map(ptrs);
    if (was && st && isTap() && mapPick) {
      const [wx, wy] = toWorld(e.clientX, e.clientY, viewBoxNow());
      const lat0 = LAT0(), lon0 = model.nodes.get(tour.start).pos[1];
      const pos = [lat0 - wy / 110574, lon0 + wx / (Math.cos(lat0 * Math.PI / 180) * 111320)];
      if (mapPick === 'dest') {
        mapPick = null;
        setDestination({ mode: 'custom', pos, label: 'Pinned destination' });
        tab = 'now'; render();
        if (destReturnTo === 'resume') openResumeSheet();
        destReturnTo = null;
      } else {
        rerouteFrom(pos, 'map');
      }
      return;
    }
    if (was && st && isTap()) {
      // Generous finger-sized hit area: anything within ~24 px of the tap counts. If several
      // stops are that close (e.g. rooms in the house), offer a short list to pick from.
      const vb = viewBoxNow();
      const r = wrap.getBoundingClientRect();
      const k = vb.w / r.width;
      const [wx, wy] = toWorld(e.clientX, e.clientY, vb);
      const hits = tour.stops.filter(s => s.kind === 'sight')
        .map(s => { const [x, y] = proj(s.pos); return { s, d: Math.hypot(x - wx, y - wy) / k }; })
        .filter(h => h.d < 24).sort((a, b) => a.d - b.d);
      if (hits.length === 1 || (hits.length > 1 && hits[1].d - hits[0].d > 14)) stopSheet(hits[0].s.id);
      else if (hits.length > 1) openSheet(`<h2>Which one?</h2>${hits.slice(0, 6).map(h => `<button class="btn secondary block" style="margin-top:10px" data-sheet="${h.s.id}">${esc(h.s.name)}</button>`).join('')}
        <button class="btn ghost block" style="margin-top:10px" data-do="close">Cancel</button>`);
    }
  };
  wrap.addEventListener('pointerup', up);
  wrap.addEventListener('pointercancel', up);
  wrap.addEventListener('wheel', (e) => {
    e.preventDefault(); mapFollow = false;
    const s = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    const [wx, wy] = toWorld(e.clientX, e.clientY, mapView);
    mapView = { x: wx - (wx - mapView.x) * s, y: wy - (wy - mapView.y) * s, w: mapView.w * s, h: mapView.h * s };
    redraw();
  }, { passive: false });
  wrap.querySelector('.map-ctrl').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const zoom = (s) => { mapFollow = false; const cx = mapView.x + mapView.w / 2, cy = mapView.y + mapView.h / 2; mapView = { x: cx - mapView.w * s / 2, y: cy - mapView.h * s / 2, w: mapView.w * s, h: mapView.h * s }; };
    if (b.dataset.map === 'in') zoom(0.7);
    if (b.dataset.map === 'out') zoom(1.4);
    if (b.dataset.map === 'fit') { mapView = fitView(); mapFollow = false; }
    if (b.dataset.map === 'pick') {
      if (state.phase === 'setup') return;
      mapPick = mapPick === 'here' ? null : 'here';
      renderMap();
      if (mapPick) toast('Tap the map where you are.');
      return;
    }
    if (b.dataset.map === 'me' && state.phase !== 'setup') { const lv = legView(); if (lv) { mapView = lv; mapFollow = true; } else { const [x, y] = proj(whereAmI().pos); mapView = { x: x - 150, y: y - 150, w: 300, h: 300 }; } }
    renderMap();
  });
}

// ---------------------------------------------------------------- Ask (offline assistant)
// The app builds each question's prompt (date facts worked out in code, the best-matching notes, where you
// are, the earlier question) and the Android app's on-phone model writes the answer.
const APP_URL = 'https://github.com/EDixon/Tour-guide/releases/tag/android-latest';
const ask = { session: null, loading: null, items: [], busy: null, key: 0 };
function ensureKnowledge() {
  if (ask.session) return Promise.resolve(ask.session);
  if (!ask.loading) {
    ask.loading = loadKnowledge(tour, async (p) => { const r = await fetch(p); return r.ok ? r.text() : null; })
      .then(k => (ask.session = createSession({ sections: k.sections, dates: k.dates, tour })))
      .catch(e => { ask.loading = null; throw e; });
  }
  return ask.loading;
}
// Where the family is, for "this" and "here": the stop you're at, or the nearest outdoor stop within 60 m by GPS,
// or the stop you've just left.
function whereForAsk() {
  if (state.phase === 'stop' && state.at && !['intro', 'facility'].includes(stop(state.at)?.kind)) return state.at;
  const g = gpsFresh();
  if (g) {
    let best = null, bd = Infinity;
    for (const st of tour.stops) {
      if (st.kind === 'facility' || st.kind === 'intro' || st.indoor) continue;
      const d = P.haversine([g.lat, g.lon], st.pos);
      if (d < bd) { bd = d; best = st.id; }
    }
    if (bd <= 60) return best;
  }
  if (state.phase === 'walking' && state.from && now() - state.leftAt < 120000 && stop(state.from)?.kind !== 'facility') return state.from;
  return null;
}
function fmtGB(b) { return `${(b / 1e9).toFixed(1)} GB`; }
function assistantStatusText(st = llm.status()) {
  const pr = st.progress || {};
  switch (st.state) {
    case 'unavailable': return 'Needs the Android app.';
    case 'none': return 'Model not on the phone yet.';
    case 'downloading': return pr.total > 0 ? `${pr.kind === 'import' ? 'Copying' : 'Downloading'} the model: ${Math.round(100 * pr.bytes / pr.total)}% of ${fmtGB(pr.total)}` : 'Starting download (Wi-Fi only)…';
    case 'ready': return 'Ready. It takes a few seconds to load the first time.';
    case 'loading': return 'Getting the assistant ready…';
    case 'loaded': return `Ready (${st.backend === 'GPU' ? 'using the graphics chip' : 'using the main processor'}).`;
    case 'error': return st.error || 'Something went wrong.';
  }
  return '';
}
function askItemHtml(it) {
  const a = it.a ? esc(it.a) : (it.state === 'thinking' ? '<span class="muted">Thinking…</span>' : '');
  return `<div class="ask-item" data-ask="${it.key}"><div class="ask-q">${esc(it.q)}</div><div class="ask-a">${a}</div><div class="small muted ask-meta">${esc(it.meta || '')}</div></div>`;
}
function updateAskItem(it) {
  const el = document.querySelector(`[data-ask="${it.key}"]`);
  if (el) { el.outerHTML = askItemHtml(it); scrollAskLog(); }
}
function scrollAskLog() { const b = $('#sheet-body'); if (b && $('#ask-log')) b.scrollTop = b.scrollHeight; }
function openAsk(prefill = '') {
  const where = whereForAsk();
  const st = llm.status();
  if (st.state === 'ready') llm.load();   // warm the model up while they type
  ensureKnowledge().catch(() => {});
  const setup = llm.available() && !st.model && st.state !== 'downloading';
  openSheet(`
    <h2>Ask</h2>
    <div class="small muted"><span id="ask-status">${esc(assistantStatusText(st))}</span>${where ? ` · at ${esc(stop(where).name)}` : ''}</div>
    <div id="ask-log" class="ask-log">${ask.items.map(askItemHtml).join('') || '<p class="small muted">Ask about what you’re looking at: who built it, when, why, who someone was. Dates are worked out by the app, so they’re exact; the rest comes from the guide’s notes.</p>'}</div>
    ${!llm.available() ? `<div class="note">The offline assistant runs on the phone in the Android app. <a href="${APP_URL}" target="_blank" rel="noopener">Get the app</a></div>` : ''}
    ${setup ? '<button class="btn secondary block" data-do="ask-setup">Set up the assistant</button>' : ''}
    <div class="ask-row"><input type="text" id="ask-q" placeholder="Ask a question…" enterkeyhint="send" autocomplete="off"><button class="btn" data-do="ask-send">Ask</button></div>
    <div class="btn-row"><button class="btn ghost" data-do="ask-new">New topic</button><button class="btn ghost" data-do="close">Close</button></div>`);
  const input = $('#ask-q');
  if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sendAsk(); } });
  if (input && prefill) { input.value = prefill; input.focus(); }
  scrollAskLog();
}
async function sendAsk() {
  const input = $('#ask-q');
  const q = input?.value.trim();
  if (!q) return;
  const st = llm.status();
  const useCloud = cloud.canUse();
  if (!useCloud && !llm.available()) return toast('The assistant needs the Android app.');
  if (!useCloud && !st.model) return toast('Set up the assistant first: Settings → Offline assistant.');
  if (ask.busy) llm.cancel(ask.busy);
  input.value = '';
  const it = { key: ++ask.key, q, a: '', state: 'thinking', meta: '' };
  ask.items.push(it);
  if (ask.items.length > 20) ask.items.shift();
  const log = $('#ask-log');
  if (log) { if (ask.items.length === 1) log.innerHTML = ''; log.insertAdjacentHTML('beforeend', askItemHtml(it)); scrollAskLog(); }
  let session;
  try { session = await ensureKnowledge(); } catch (e) { it.state = 'error'; it.meta = `Couldn’t load the notes: ${e.message}`; return updateAskItem(it); }
  const where = whereForAsk();
  const r = session.prompt(q, { stopId: where });
  logEv('ask', { q, stop: where, about: r.about });
  const t0 = performance.now();
  if (useCloud) {
    // Online first, only because a key is saved. Wider questions are allowed to go past the notes, but must say so.
    const extra = '\n\nONLINE MODE: Answer from the notes above first. If the question goes beyond them, you may add well-established background knowledge, but begin that part with "Beyond the guide\'s notes:". Keep it under 120 words.';
    it.meta = 'Asking online…'; updateAskItem(it);
    try {
      const res = await cloud.ask(r.text + extra, { maxTokens: 300 });
      it.a = res.text.replace(/\*\*/g, '').trim(); it.state = 'done';
      it.meta = `Online (Gemini), ${(res.totalMs / 1000).toFixed(1)} s. ${cloud.usedToday()} online today.`;
      updateAskItem(it); save(); return;
    } catch (e) {
      if (!llm.available() || !st.model) { it.state = 'error'; it.meta = `Online answer failed (${e.message}) and there is no model on the phone.`; updateAskItem(it); return; }
      it.meta = e.rateLimited ? `Gemini's limit reached (${e.message.includes('daily') ? 'daily' : 'try again in ' + Math.round(e.waitSeconds) + ' s'}), using the phone…` : 'Online failed, using the phone…'; updateAskItem(it);
    }
  }
  const tick = setInterval(() => { if (it.state === 'thinking') { it.meta = `Thinking… ${Math.round((performance.now() - t0) / 1000)} s`; updateAskItem(it); } }, 1000);
  const h = llm.ask(r.text, { maxTokens: 256, onToken: (text) => { it.a = text.replace(/\*\*/g, ''); it.state = 'streaming'; updateAskItem(it); } });
  ask.busy = h.id;
  try {
    const res = await h.done;
    it.a = res.text.replace(/\*\*/g, '').trim();
    it.state = 'done';
    it.meta = res.firstMs >= 0 ? `${(res.firstMs / 1000).toFixed(1)} s to start, ${(res.totalMs / 1000).toFixed(1)} s in all` : '';
  } catch (e) {
    it.state = 'error'; it.meta = e.message;
  } finally {
    clearInterval(tick);
    if (ask.busy === h.id) ask.busy = null;
    updateAskItem(it);
    save();
  }
}
function cloudSettingsHtml() {
  return `<h3 style="margin-top:16px">Online helper (optional)</h3>
    <div class="small muted">Uses Google Gemini only if you paste an API key here, and only when there is a signal. The key stays on this phone. Without a key, nothing is ever sent. If Google says a limit has been reached, the app stops asking for a while and answers on the phone.</div>
    <div class="field" style="margin-top:8px"><label>Gemini API key</label><input type="password" id="gm-key" placeholder="${cloud.hasKey() ? 'Saved on this phone (paste a new one to replace)' : 'Paste key'}" autocomplete="off"></div>
    <div class="field"><label>Model</label><input type="text" id="gm-model" value="${esc(cloud.model())}" placeholder="${esc(DEFAULT_CLOUD_MODEL)}"></div>
    <div class="btn-row"><button class="btn secondary" data-do="gm-save">Save</button>${cloud.hasKey() ? '<button class="btn ghost" data-do="gm-clear">Remove key</button>' : ''}</div>
    ${cloud.hasKey() ? `<div class="btn-row"><button class="btn ghost" data-do="gm-toggle">${cloud.enabled() ? 'Online helper is on. Turn off' : 'Online helper is off. Turn on'}</button></div><div class="small muted">${cloud.usedToday()} online answers today.${cloud.waitSeconds() ? ` Paused for ${Math.ceil(cloud.waitSeconds() / 60)} min after Google's limit.` : ''}</div>` : ''}`;
}
function assistantSettingsHtml() {
  return assistantLocalHtml() + cloudSettingsHtml();
}
function assistantLocalHtml() {
  if (!llm.available()) return `<p class="small muted">The offline assistant runs on the phone in the Android app. <a href="${APP_URL}" target="_blank" rel="noopener">Get the app</a></p>`;
  const st = llm.status();
  const busy = st.state === 'downloading';
  return `<div class="small" id="as-status">${esc(assistantStatusText(st))}</div>
    ${st.model ? `<div class="small muted">${esc(st.model)} · ${fmtGB(st.modelBytes || 0)} · app ${esc(st.appVersion || '')}</div>` : ''}
    ${!st.model && !busy ? `<div class="btn-row"><button class="btn" data-do="ask-download">Download (about 2.6 GB, Wi-Fi)</button></div>
      <div class="btn-row"><button class="btn ghost" data-do="ask-import">Import model file…</button></div>
      <div class="hint small muted">The model is Google’s Gemma 4 E2B. Download needs Wi-Fi; it carries on in the background and shows in the notifications.</div>` : ''}
    ${st.model ? `<div class="btn-row">${st.state !== 'loaded' ? '<button class="btn ghost" data-do="ask-load">Load now</button>' : ''}<button class="btn ghost" data-do="ask-delete">Delete model</button></div>` : ''}`;
}
llm.onStatus((st) => {
  const t = assistantStatusText(st);
  const a = $('#ask-status'); if (a) a.textContent = t;
  const block = $('#as-block'); if (block) block.innerHTML = assistantSettingsHtml();
});
// Lets the Android back button close a sheet before leaving the app.
window.TourApp = { back() { if (!$('#sheet').classList.contains('hidden')) { closeSheet(); return true; } return false; } };

// ---------------------------------------------------------------- Settings & review
function seg(name, opts, cur) {
  return `<div class="seg" data-seg="${name}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
}
function openSettings() {
  const p = state.prefs;
  openSheet(`
    <h2>Settings</h2>
    ${state.phase !== 'setup' ? `<div class="field"><label for="s-dl">${esc(exitDeadlineLabel())}</label><input type="time" id="s-dl" value="${timeInputValue(new Date(state.deadline))}"></div>` : ''}
    <div class="field"><label>Finish destination</label>
      <div class="dest-row"><span class="dest-val">${esc(activeExitLabel())}</span><button class="btn ghost" data-do="dest-open">Change…</button></div></div>
    ${state.phase !== 'setup' && state.phase !== 'done' ? `<div class="btn-row" style="margin-top:0;margin-bottom:10px">${state.phase === 'paused' ? '<button class="btn secondary" data-do="open-resume">▶ Resume tour</button>' : '<button class="btn secondary" data-do="pause">⏸ Pause tour (save progress)</button>'}</div>` : ''}
    <div class="field"><label>Facts per stop</label>${seg('detail', [['light', 'Few'], ['normal', 'Some'], ['full', 'Lots']], p.detail || 'light')}
      <div class="hint">Which facts are chosen still follows your interests; “More” at a stop always shows the next one.</div></div>
    <div class="field switch"><label for="s-chrono">Follow the story in time order</label><input type="checkbox" id="s-chrono" ${p.chrono ? 'checked' : ''}></div>
    <div class="field switch"><label for="s-breaks">Suggest café breaks</label><input type="checkbox" id="s-breaks" ${p.allowBreaks ? 'checked' : ''}></div>
    <div class="field"><label>Walking pace</label>${seg('speed', [[0.7, 'Toddler'], [0.85, 'Family'], [1.1, 'Brisk']], p.speed)}</div>
    <div class="field"><label>Time per point</label>${seg('talk', [[1.1, 'Read only'], [1.5, 'Some chat'], [2.2, 'Lots of chat']], p.talkFactor)}</div>
    <div class="field"><label>Walking routes</label>${seg('route', [['0', 'Quickest'], ['0.5', 'Balanced'], ['1', 'Nicest']], String(p.routeBias ?? 0.5))}<div class="hint">Nicer routes favour pedestrian streets, parks, water and sights over busy roads.</div></div>
    <div class="field"><label>How likely are we to have to leave early?</label>${seg('vol', [['calm', 'Unlikely'], ['normal', 'Normal'], ['chaotic', 'Very']], p.volatility)}</div>
    <div class="btn-row"><button class="btn" data-do="apply">Apply</button></div>
    <h3>Interests</h3>
    <button class="btn secondary block" data-do="interests">Edit interests…</button>
    <button class="btn secondary block" data-do="sites" style="margin-top:8px">Change site…</button>
    <h3>Offline assistant</h3>
    <div id="as-block">${assistantSettingsHtml()}</div>
    <h3>Tools</h3>
    <div class="field switch"><label for="s-steps">Avoid steps (pushchair). Also the 👶 button at the top.</label><input type="checkbox" id="s-steps" ${p.avoidSteps ? 'checked' : ''}></div>
    ${model.edges.some(e => e.ride) ? `<div class="field switch"><label for="s-transit">Use public transport (metro, bus) when it beats walking</label><input type="checkbox" id="s-transit" ${p.transit !== false ? 'checked' : ''}></div>` : ''}
    <div class="field switch"><label for="s-gps">Use GPS (turn off for testing at home)</label><input type="checkbox" id="s-gps" ${p.useGps !== false ? 'checked' : ''}></div>
    <div class="field switch"><label for="s-track">Record GPS track (to correct paths later)</label><input type="checkbox" id="s-track" ${p.recordTrack ? 'checked' : ''}></div>
    <div class="btn-row"><button class="btn ghost" data-do="gpx">Export track (${state.track.length} pts)</button><button class="btn ghost" data-do="review">Review content</button></div>
    <div class="field"><label>Simulated clock ${state.clockOffset ? `(+${Math.round(state.clockOffset / 60000)} min)` : ''}</label>
      <div class="btn-row"><button class="btn ghost" data-do="clock5">+5 min</button><button class="btn ghost" data-do="clock15">+15 min</button><button class="btn ghost" data-do="clock0">Real time</button></div></div>
    <div class="btn-row"><button class="btn ghost" data-do="close">Close</button><button class="btn danger" data-do="reset">Reset tour</button></div>
    <p class="small muted" style="margin-top:14px">Content compiled from public sources (listings, English Heritage, Wikipedia and others). Check “Review content” for sources and items flagged to verify.</p>`);
}
function applySettings() {
  const p = state.prefs;
  const sheet = $('#sheet-body');
  p.chrono = $('#s-chrono', sheet).checked;
  p.allowBreaks = $('#s-breaks', sheet).checked;
  p.recordTrack = $('#s-track', sheet).checked;
  p.useGps = $('#s-gps', sheet).checked;
  p.avoidSteps = $('#s-steps', sheet).checked;
  { const tr = $('#s-transit', sheet); if (tr) p.transit = tr.checked; }
  const segv = (n) => sheet.querySelector(`[data-seg="${n}"] .on`)?.dataset.v;
  p.speed = +(segv('speed') ?? p.speed); p.talkFactor = +(segv('talk') ?? p.talkFactor); p.volatility = segv('vol') ?? p.volatility; if (segv('route') != null) p.routeBias = +segv('route');
  p.detail = segv('detail') ?? p.detail;
  const dl = $('#s-dl', sheet);
  if (dl && dl.value) state.deadline = timeFromInput(dl.value);
  if (state.phase !== 'setup') replan({ keepTarget: state.phase === 'walking', optimise: true });
  save(); closeSheet(); render();
}
// Interests live on their own screen with an explicit Save, so they can't be nudged by accident.
function openInterests() {
  const p = state.prefs;
  const slider = (k, label, hint = '') => {
    const v = p.weights[k] ?? P.SIGHT_WEIGHTS[k] ?? 0.5;
    return `
    <div class="field" style="margin:8px 0"><label for="w-${k}" style="font-weight:500">${esc(label)}</label>${hint ? `<div class="small muted">${esc(hint)}</div>` : ''}
    <div class="slider-row"><input type="range" min="0" max="1" step="0.05" id="w-${k}" data-w="${k}" value="${v}"><output>${Math.round(v * 100)}</output></div></div>`;
  };
  const sights = slider('looks', 'Visually impressive places', 'Worth seeing even without the story.')
    + slider('popular', 'Visitor favourites', 'Places other visitors single out in reviews and guides.');
  const weights = Object.entries(tour.topics).map(([k, label]) => slider(k, label)).join('');
  openSheet(`
    <h2>Interests</h2>
    <p class="small muted">These decide which stops and facts are chosen. The app nudges them a little when you tap More or Loving it.</p>
    <div class="field"><label>How gripping is this place today?</label>
      <div class="slider-row"><input type="range" id="s-si" min="0" max="1" step="0.05" value="${p.siteInterest}"><output>${Math.round(p.siteInterest * 100)}</output></div></div>
    <h3 style="margin:14px 0 2px">What to see</h3>
    ${sights}
    <h3 style="margin:14px 0 2px">Topics</h3>
    ${weights}
    <div class="btn-row"><button class="btn ghost" data-do="close">Cancel</button><button class="btn" data-do="save-interests">Save interests</button></div>`);
}
function saveInterests() {
  const p = state.prefs;
  const sheet = $('#sheet-body');
  sheet.querySelectorAll('[data-w]').forEach(i => { p.weights[i.dataset.w] = +i.value; });
  p.siteInterest = +$('#s-si', sheet).value;
  logEv('interests', { w: p.weights, si: p.siteInterest });
  if (state.phase !== 'setup') replan({ keepTarget: state.phase === 'walking', optimise: true });
  save(); closeSheet(); render();
  toast('Interests saved.');
}
function openReview() {
  reviewMode = true;
  const html = tour.stops.map(s => `
    <div class="review-stop"><h2>${esc(s.name)} ${chip(s.era, stopDate(s))}</h2>
    <ul class="bullets">${s.bullets.map(b => bulletHtml(s, b.id)).join('')}</ul></div>`).join('');
  const srcs = Object.entries(tour.sources).map(([k, [name, url]]) => `<li>[${esc(k)}] ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(name)}</a>` : esc(name)}</li>`).join('');
  openSheet(`<h2>Content review</h2>
    <p class="small muted">Items marked <span style="color:var(--warn)">check</span> or <span style="color:var(--warn)">general knowledge</span> aren’t from a Wrest-specific source. Review mode also shows sources on stop pages until you close this.</p>
    ${html}<h3>Sources</h3><ol class="small">${srcs}</ol>
    <button class="btn block" data-do="close-review">Close</button>`);
}
function exportGpx() {
  const pts = state.track.map(([la, lo, t]) => `<trkpt lat="${la}" lon="${lo}"><time>${new Date(t).toISOString()}</time></trkpt>`).join('');
  const gpx = `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Tour Guide" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${esc(tour.name)}</name><trkseg>${pts}</trkseg></trk></gpx>`;
  const name = `${tour.id}-${new Date().toISOString().slice(0, 10)}.gpx`;
  if (llm.available()) { toast(llm.saveText(name, 'application/gpx+xml', gpx) ? `Saved to Downloads: ${name}` : 'Couldn’t save the track.'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }));
  a.download = name;
  a.click();
}


// ---------------------------------------------------------------- venue facts (cafés and loos)
// A stop may carry `venue`: { hours: {mon:"10:00-17:00", ..., sun:"closed"}, hoursNote, closedDates:["2026-12-24"],
// rating: {score, count, source, asOf}, pram: "yes"|"no"|"unknown", pramNote, baby: "text", src: [keys] }.
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
function venueOpenNow(v, t = now()) {
  const d = new Date(t);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (!v?.hours && !v?.closedDates) return null;
  if (v.closedDates?.includes(iso)) return { open: false, text: 'Closed today' };
  const h = v.hours?.[DAY_KEYS[d.getDay()]];
  if (!h) return null;
  if (/^closed$/i.test(h)) return { open: false, text: 'Closed today' };
  const m = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/.exec(h);
  if (!m) return null;
  const mins = d.getHours() * 60 + d.getMinutes(), a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4];
  const fmt = (x) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
  if (mins >= a && mins < b) return { open: true, text: b - mins <= 30 ? `Open, closing at ${fmt(b)}` : `Open until ${fmt(b)}` };
  if (mins < a) return { open: false, text: `Opens at ${fmt(a)} today` };
  return { open: false, text: `Closed now (closed at ${fmt(b)})` };
}
function venueHtml(s) {
  const v = s.venue;
  if (!v) return '<div class="small muted venue">No opening hours or ratings recorded for this one.</div>';
  const o = venueOpenNow(v);
  const rows = [];
  rows.push(o ? `<span class="v-open ${o.open ? 'yes' : 'no'}">${o.open ? '●' : '○'} ${esc(o.text)}</span>` : `<span class="muted">Opening hours not recorded${v.hoursNote ? '' : ''}</span>`);
  if (v.hoursNote) rows.push(`<span class="muted">${esc(v.hoursNote)}</span>`);
  if (v.rating?.score != null) rows.push(`<span>★ ${esc(String(v.rating.score))}${v.rating.count ? ` from ${esc(String(v.rating.count))} ratings` : ''} <span class="muted">(${esc(v.rating.source || 'reviews')}${v.rating.asOf ? `, ${esc(v.rating.asOf)}` : ''})</span></span>`);
  const pram = { yes: 'Room for a pram', no: 'Tight for a pram', unknown: '' }[v.pram] ?? '';
  if (pram || v.pramNote) rows.push(`<span>🛒 ${esc([pram, v.pramNote].filter(Boolean).join(': '))}</span>`);
  if (v.baby) rows.push(`<span>👶 ${esc(v.baby)}</span>`);
  return `<div class="small venue">${rows.join('<br>')}</div>`;
}

// ---------------------------------------------------------------- sheets for live buttons
function looSheet() {
  const L = P.legs(model, settings());
  const from = state.at || state.from;
  const opts = tour.stops.filter(s => (s.facilities || []).includes('toilet')).map(s => ({ s, t: L(from, s.id).fast.time })).sort((a, b) => a.t - b.t);
  openSheet(`<h2>🚻 Nearest loos</h2>${opts.map(o => `<button class="btn secondary block" style="margin-top:10px" data-do="loo-go" data-id="${o.s.id}">${esc(o.s.name)} · ${Math.max(1, Math.round(o.t / 60))} min${(o.s.facilities || []).includes('babychange') ? ' · baby change' : ''}</button>`).join('')}
    <button class="btn ghost block" style="margin-top:10px" data-do="close">Cancel</button>`);
}
function coffeeSheet() {
  const from = state.at || state.from;
  // Open places first; one that is closed right now goes to the end of the list.
  const cafes = P.nearestCafes(model, from, settings()).map((c, i) => ({ c, i, closed: venueOpenNow(c.stop.venue)?.open === false }))
    .sort((x, y) => (x.closed - y.closed) || (x.i - y.i)).map(x => x.c);
  if (!cafes.length) {
    openSheet(`<h2>☕ ${esc(breakCfg().label || 'Café')}</h2><p class="muted">No step-free cafés available right now.</p><button class="btn ghost block" data-do="close">Close</button>`);
    return;
  }
  const best = cafes[0];
  const mins = Math.max(1, Math.round(best.time / 60));
  if (cafes.length === 1) {
    openSheet(`<h2>☕ ${esc(best.stop.name || breakCfg().label || 'Café')}</h2>
      ${venueHtml(best.stop)}
      ${best.stop.note ? `<div class="note">ⓘ ${esc(best.stop.note)}</div>` : ''}
      <p>${mins} min walk, planned ${breakCfg().minutes} min break. The rest of the plan re-fits around it.</p>
      <button class="btn block" data-do="coffee-go" data-id="${esc(best.stop.id)}">Head there now</button>
      <button class="btn ghost block" style="margin-top:10px" data-do="close">Cancel</button>`);
    return;
  }
  const others = cafes.slice(1, 6).map(c => {
    const cm = Math.max(1, Math.round(c.time / 60));
    return `<li><button class="site-row" data-do="coffee-go" data-id="${esc(c.stop.id)}">
      <span class="site-name">${esc(c.stop.name)} · ${cm} min</span>
      ${venueHtml(c.stop)}
      ${c.stop.note ? `<span class="small muted">${esc(c.stop.note)}</span>` : ''}</button></li>`;
  }).join('');
  openSheet(`<h2>☕ Nearest warm café</h2>
    <div class="cafe-pick">
      <div class="small muted">Closest child-friendly refuge (${mins} min walk)</div>
      <h3 style="margin:4px 0 6px;text-transform:none;letter-spacing:0;color:var(--ink)">${esc(best.stop.name)}</h3>
      ${venueHtml(best.stop)}
      ${best.stop.note ? `<p class="small muted" style="margin:6px 0 10px">${esc(best.stop.note)}</p>` : ''}
      <button class="btn block" data-do="coffee-go" data-id="${esc(best.stop.id)}">Head to nearest (${mins} min)</button>
    </div>
    ${others ? `<h3>Other nearby cafés</h3><ul class="cafe-list">${others}</ul>` : ''}
    <button class="btn ghost block" style="margin-top:10px" data-do="close">Cancel</button>`);
}
function replanSheet() {
  openSheet(`<h2>🔄 Replan</h2>
    <p class="small muted">The route stays as it is until you ask for a change here.</p>
    <button class="btn block" data-do="replan-here">Replan from where we are now</button>
    <button class="btn secondary block" style="margin-top:10px" data-do="break-taken">☕ We've just had a break (coffee or rest)</button>
    <button class="btn secondary block" style="margin-top:10px" data-do="replan-order">Re-optimise the order (keep my position)</button>
    <button class="btn ghost block" style="margin-top:10px" data-do="replan-time">Change finish time or destination…</button>
    <button class="btn ghost block" style="margin-top:10px" data-do="close">Cancel</button>`);
}
function leaveSheet() {
  const quick = [30, 60, 90, 120].map(m => `<button class="btn ghost" data-do="leave-in" data-min="${m}">in ${m < 60 ? m + ' min' : m / 60 + ' h'}</button>`).join('');
  openSheet(`<h2>🕒 ${esc(exitDeadlineLabel())}…</h2>
    <div class="field"><input type="time" id="lv" value="${timeInputValue(new Date(state.deadline))}"></div>
    <div class="btn-row" style="flex-wrap:wrap">${quick}</div>
    <div class="field" style="margin-top:16px"><label>Finish destination</label>
      <div class="dest-row"><span class="dest-val">${esc(activeExitLabel())}</span><button class="btn ghost" data-do="dest-open">Change…</button></div></div>
    <button class="btn block" style="margin-top:12px" data-do="leave-set">Set</button>
    <button class="btn ghost block" style="margin-top:10px" data-do="close">Cancel</button>`);
}

// ---------------------------------------------------------------- sheet & toast plumbing
function openSheet(html) { const b = $('#sheet-body'); b.innerHTML = html; b.scrollTop = 0; $('#sheet').classList.remove('hidden'); }
function closeSheet() { $('#sheet').classList.add('hidden'); $('#sheet-body').innerHTML = ''; }
let toastTimer = 0;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 4500);
}

// ---------------------------------------------------------------- events
function bindView() {
  const v = $('#view');
  const si = $('#si', v);
  if (si) si.oninput = () => { si.nextElementSibling.textContent = Math.round(si.value * 100); };
  const go = $('#go', v);
  if (go) go.onclick = () => {
    state.prefs.siteInterest = +$('#si', v).value;
    state.prefs.chrono = $('#chrono', v).checked;
    startTour(timeFromInput($('#dl', v).value));
  };
}

function handleDo(el) {
  const d = el.dataset.do, id = el.dataset.id;
  switch (d) {
    case 'arrive': return arrive();
    case 'skip': return skipTarget();
    case 'cancel-detour': state.purpose = null; replan({ keepTarget: false }); return render();
    case 'more': return moreBullet();
    case 'done': return finishStop();
    case 'endbreak': return endBreak();
    case 'resume': state.phase = 'walking'; state.from = state.at || tour.exit; state.leftAt = now(); replan({ keepTarget: false }); return render();
    case 'goto': return goTo(id);
    case 'pin': state.pinned[id] = !(state.pinned[id] ?? stop(id).mustSee); if (state.phase !== 'setup') replan({ keepTarget: state.phase === 'walking' && state.purpose === 'stop' && state.target !== id, optimise: true }); save(); stopSheet(id); return render();
    case 'skipid': state.skipped[id] = true; if (state.target === id && state.phase === 'walking') replan({ keepTarget: false, optimise: true }); else if (state.phase !== 'setup') replan({ optimise: true }); closeSheet(); return render();
    case 'unskip': delete state.skipped[id]; if (state.phase !== 'setup') replan({ optimise: true }); closeSheet(); return render();
    case 'close': return closeSheet();
    case 'ask': return openAsk(el.dataset.q || '');
    case 'pram': return togglePram();
    case 'sites': return openSites();
    case 'ask-send': return sendAsk();
    case 'ask-new': if (ask.session) ask.session.reset(); ask.items = []; return openAsk();
    case 'ask-setup': return openSettings();
    case 'gm-save': { const k = $('#gm-key')?.value.trim(); if (k) cloud.setKey(k); cloud.setModel($('#gm-model')?.value.trim() === DEFAULT_CLOUD_MODEL ? '' : $('#gm-model')?.value.trim()); toast('Saved on this phone.'); const bl = $('#as-block'); if (bl) bl.innerHTML = assistantSettingsHtml(); return; }
    case 'gm-clear': cloud.setKey(''); toast('Key removed.'); { const bl = $('#as-block'); if (bl) bl.innerHTML = assistantSettingsHtml(); } return;
    case 'gm-toggle': cloud.setEnabled(!cloud.enabled()); { const bl = $('#as-block'); if (bl) bl.innerHTML = assistantSettingsHtml(); } return;
    case 'ask-download': llm.download(); toast('Download started (Wi-Fi only). It carries on in the background.'); return;
    case 'ask-import': return llm.importModel();
    case 'ask-load': llm.load(); return;
    case 'ask-delete': if (confirm('Delete the assistant model from the phone? You can download it again later.')) llm.deleteModel(); return;
    case 'apply': return applySettings();
    case 'interests': return openInterests();
    case 'save-interests': return saveInterests();
    case 'offroute': return offRoute();
    case 'reroute-gps': { const g = gpsFresh(); return g ? rerouteFrom([g.lat, g.lon], 'gps-banner') : offRoute(); }
    case 'here-stop': return readHere(id);
    case 'reset': if (confirm('Reset this tour? Progress will be lost.')) { state = freshState(tour); plan = null; save(); closeSheet(); tab = 'now'; render(); } return;
    case 'gpx': return exportGpx();
    case 'review': return openReview();
    case 'close-review': reviewMode = false; closeSheet(); return render();
    case 'clock5': case 'clock15': state.clockOffset += (d === 'clock5' ? 5 : 15) * 60000; save(); renderStatus(); toast(`Clock is now ${fmtClock(now())}`); if (state.phase !== 'setup') { replan({ keepTarget: true, quiet: true, optimise: true }); } render(); return;
    case 'clock0': state.clockOffset = 0; save(); render(); return;
    case 'loo-go': closeSheet(); if (state.phase === 'stop') finishStopSilently(); if (state.phase === 'break') { state.from = state.at; state.at = null; } state.phase = 'walking'; state.target = id; state.purpose = 'loo'; state.leftAt = now(); replan({ keepTarget: true }); tab = 'now'; return render();
    case 'coffee-go': {
      closeSheet();
      const targetCafe = id || P.nearestCafes(model, state.at || state.from, settings())[0]?.stop.id || breakCfg().at;
      if (state.phase === 'stop') finishStopSilently();
      if (state.phase === 'break') { state.from = state.at; state.at = null; }
      state.phase = 'walking'; state.target = targetCafe; state.purpose = 'cafe'; state.leftAt = now();
      replan({ keepTarget: true }); tab = 'now'; return render();
    }
    case 'break-taken': closeSheet(); return breakTaken();
    case 'replan-here': closeSheet(); return offRoute();
    case 'replan-order': closeSheet(); if (state.phase === 'stop') { replan({ keepTarget: false, optimise: true }); } else replan({ keepTarget: state.phase === 'walking' && state.purpose === 'stop', optimise: true }); tab = 'now'; return render();
    case 'replan-time': closeSheet(); return leaveSheet();
    case 'leave-in': closeSheet(); return setDeadline(now() + (+el.dataset.min) * 60000);
    case 'leave-set': { const v = $('#lv').value; closeSheet(); if (v) setDeadline(timeFromInput(v)); return; }
    case 'pause': closeSheet(); return pauseTour();
    case 'open-resume': return openResumeSheet();
    case 'resume-go': return resumeTour();
    case 'tab-plan': tab = 'plan'; return render();
    case 'toggle-visit': return toggleVisited(id);
    case 'dest-open': return openDestinationSheet(el.dataset.back || null);
    case 'start-open': startReturnTo = el.dataset.back || null; return openStartSheet();
    case 'day-open': dayMapView = null; return openDaySheet();
    case 'day-make': {
      const inp = dayInputs(), out = $('#dp-out');
      if (inp.err) { out.innerHTML = `<p class="small" style="color:var(--warn)">${esc(inp.err)}</p>`; return; }
      out.innerHTML = '<p class="small muted">Working it out…</p>';
      setTimeout(() => { dayMapView = null; dayDraft = makeDayPlan(inp); out.innerHTML = dayPlanHtml(dayDraft); if (!out.dataset.dm) { bindDayMap(out); out.dataset.dm = '1'; } }, 30);
      return;
    }
    case 'day-use': {
      if (!dayDraft) return;
      const r = dayDraft;
      state.dayPlan = { date: r.date, startMs: r.startMs, endMs: r.endMs, lunchMs: r.day.lunch ? r.day.lunch.arrive * 1000 : null, lunchMin: r.day.lunch ? r.lunchMin : 0, lunchAt: r.lunchAt, route: r.day.route };
      save(); closeSheet(); render();
      toast(r.date === ymd(now()) ? 'Plan saved: press Start to follow it.' : `Plan saved for ${new Date(r.startMs).toLocaleDateString('en-GB', { weekday: 'long' })}. It is used when you start on that day.`);
      return;
    }
    case 'day-up': case 'day-down': {
      if (!dayDraft) return;
      const route = dayDraft.day.route.slice(), i = route.indexOf(id), j = d === 'day-up' ? i - 1 : i + 1;
      if (i < 0 || j < 0 || j >= route.length) return;
      [route[i], route[j]] = [route[j], route[i]];
      return dayApply(route);
    }
    case 'day-drop': { if (!dayDraft) return; return dayApply(dayDraft.day.route.filter(x => x !== id)); }
    case 'day-add': { if (!dayDraft) return; return dayApply(dayInsertBest(dayDraft.day.route, id)); }
    case 'day-forget': state.dayPlan = null; dayDraft = null; save(); closeSheet(); toast('Saved plan forgotten.'); return render();
    case 'start-pick': { state.startChoice = id; save(); closeSheet(); render(); const back = startReturnTo; startReturnTo = null; if (back === 'day') openDaySheet(); return; }
    case 'dest-preset': {
      const lbl = el.dataset.label || stop(id)?.name || 'Destination';
      const back = destReturnTo; destReturnTo = null;
      closeSheet();
      setDestination(id === tour.exit && !tour.destinations?.length ? null : { mode: 'stop', id, label: lbl });
      if (back === 'resume') openResumeSheet();
      if (back === 'day') openDaySheet();
      return;
    }
    case 'dest-map': {
      closeSheet();
      destReturnTo = null;
      mapPick = 'dest'; tab = 'map'; render();
      toast('Tap the map where you want to finish.');
      return;
    }
    case 'dest-coords': {
      const sheet = $('#sheet-body');
      const raw = $('#dest-coords', sheet)?.value || '';
      const pos = parseCoords(raw);
      const errEl = $('#dest-err', sheet);
      if (!pos) { if (errEl) errEl.textContent = 'Enter valid coordinates like 55.6794, 12.5877.'; return; }
      const dist = P.haversine(pos, nodePos(tour.start));
      if (dist > 50000) { if (errEl) errEl.textContent = `Those coordinates are ${Math.round(dist / 1000)} km from ${tour.name}. Check latitude and longitude order.`; return; }
      const lbl = ($('#dest-label', sheet)?.value || '').trim() || `Destination (${pos[0].toFixed(4)}, ${pos[1].toFixed(4)})`;
      const back = destReturnTo; destReturnTo = null;
      closeSheet();
      setDestination({ mode: 'custom', pos, label: lbl });
      if (back === 'resume') openResumeSheet();
      if (back === 'day') openDaySheet();
      return;
    }
  }
}

document.addEventListener('click', (e) => {
  const tabBtn = e.target.closest('#tabs button');
  if (tabBtn) { tab = tabBtn.dataset.tab; render(); return; }
  const act = e.target.closest('#actions button');
  if (act) {
    if (state.phase === 'setup') return;
    const a = act.dataset.act;
    if (a === 'bored') return bored();
    if (a === 'loving') return loving();
    if (a === 'loo') return looSheet();
    if (a === 'coffee') return coffeeSheet();
    if (a === 'leave') return replanSheet();
  }
  if (e.target.closest('#btn-settings')) return openSettings();
  if (e.target.closest('#title')) return openSites();
  const site = e.target.closest('[data-site]');
  if (site) return switchSite(site.dataset.site);
  if (e.target.closest('#btn-ask')) return openAsk();
  const segBtn = e.target.closest('.seg button');
  if (segBtn) { segBtn.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === segBtn)); return; }
  const doEl = e.target.closest('[data-do]');
  if (doEl) return handleDo(doEl);
  const ph = e.target.closest('[data-photo]');
  if (ph) return openPhoto(ph.dataset.photo);
  const sh = e.target.closest('[data-sheet]');
  if (sh && sh.dataset.sheet && !e.target.closest('#mapwrap')) return stopSheet(sh.dataset.sheet);
  if (e.target.id === 'sheet') closeSheet();
});
document.addEventListener('input', (e) => {
  if (e.target.matches('#sheet input[type=range]')) e.target.nextElementSibling.textContent = Math.round(e.target.value * 100);
});

// ---------------------------------------------------------------- tick
let lastReplan = 0;
setInterval(() => {
  if (!state || state.phase === 'setup' || state.phase === 'paused') return;
  renderStatus();
  if (tab === 'now' && state.phase === 'walking') renderNowLight();
  if (tab === 'map') { followMapView(); renderMap(); }
  // Refresh times only; the order never changes by itself. If we are now running short, say so once.
  if (state.phase === 'walking' && Date.now() - lastReplan > 120000) {
    lastReplan = Date.now();
    replan({ keepTarget: true, quiet: true });
    if (plan && !plan.feasible && state.purpose === 'stop' && !state._shortNudged) { state._shortNudged = true; toast('Running short of time. Tap Replan when you want the plan changed.'); }
    if (plan?.feasible) state._shortNudged = false;
  }
  if (state.phase === 'break' && now() > state.breakEnds && !state._breakNudged) { state._breakNudged = true; toast('Planned break time is up. Tap “Back on tour” when ready.'); }
}, 20000);

// ---------------------------------------------------------------- site picker
// Opened from the site name in the header (or Settings). Sites are listed nearest first when the
// phone knows where it is, otherwise by name. Each site keeps its own saved state, so switching
// and coming back resumes a visit in progress. Switching reloads the page with ?tour=<id>.
const distLabel = (m) => { const mi = m / 1609.344; return mi < 0.2 ? 'here' : mi < 10 ? `${mi.toFixed(1)} miles` : `${Math.round(mi)} miles`; };
function openSites(first = false) {
  if (!siteIndex) return;
  const draw = (pos, note, inline = false) => {
    const list = siteIndex.tours.map(t => ({ ...t, d: pos && t.pos ? P.haversine(pos, t.pos) : null }));
    list.sort((a, b) => (a.d != null && b.d != null ? a.d - b.d : a.name.localeCompare(b.name)));
    const rows = list.map(t => {
      const saved = t.id === tour.id ? state : load(t.id);
      const tags = [t.id === tour.id ? 'open now' : '', saved && saved.phase && saved.phase !== 'setup' ? 'visit in progress' : ''].filter(Boolean);
      return `<li><button class="site-row${t.id === tour.id ? ' current' : ''}" data-site="${esc(t.id)}">
        <span class="site-name">${esc(t.name)}</span>
        <span class="small muted">${esc(t.operator || '')}${t.d != null ? ` · ${distLabel(t.d)}` : ''}</span>
        <span class="small site-tags" data-cache="${esc(t.file)}">${tags.map(esc).join(' · ')}</span></button></li>`;
    }).join('');
    const html = `<p class="small muted">${note}</p><ul class="site-list">${rows}</ul>`;
    if (inline) return html;
    const body = $('#sheet-body .site-list-wrap');
    if (body) { body.innerHTML = html; markOffline(); }
  };
  // Which sites can open with no signal (their tour file is already stored on the phone)?
  const markOffline = () => {
    if (!('caches' in window)) return;
    document.querySelectorAll('#sheet-body [data-cache]').forEach(el => {
      caches.match(`tours/${el.dataset.cache}`).then(hit => {
        if (!hit && !el.closest('.current')) el.textContent = [el.textContent, 'needs signal the first time'].filter(Boolean).join(' · ');
      }).catch(() => {});
    });
  };
  const known = state.gps && Date.now() - state.gps.t < 30 * 60000 ? [state.gps.lat, state.gps.lon] : null;
  openSheet(`<h2>${first ? 'Choose a site' : 'Sites'}</h2>
    <div class="site-list-wrap">${draw(known, known ? 'Nearest first.' : 'Finding where you are…', true)}</div>
    <p class="small muted">Each site keeps its own plan: switching back carries on where you left off.</p>
    <div class="btn-row"><button class="btn ghost" data-do="close">Close</button></div>`);
  markOffline();
  if (!known && 'geolocation' in navigator) {
    navigator.geolocation.getCurrentPosition(
      (p) => draw([p.coords.latitude, p.coords.longitude], 'Nearest first.'),
      () => draw(null, 'Listed by name (location not available).'),
      { maximumAge: 10 * 60000, timeout: 8000 });
  } else if (!known) draw(null, 'Listed by name.');
}
function switchSite(id) {
  if (id === tour.id) return closeSheet();
  save();
  try { localStorage.setItem(LS + ':last', id); } catch (e) { /* storage blocked */ }
  location.href = `${location.pathname}?tour=${encodeURIComponent(id)}`;
}

// ---------------------------------------------------------------- boot
async function boot() {
  if ('serviceWorker' in navigator) {
    const hadCtrl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadCtrl) location.reload();
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
  }
  const idx = siteIndex = await (await fetch('tours/index.json', { cache: 'no-cache' }).catch(() => fetch('tours/index.json'))).json();
  const params = new URLSearchParams(location.search);
  const lastSite = localStorage.getItem(LS + ':last');
  const id = params.get('tour') || lastSite || idx.tours[0].id;
  const entry = idx.tours.find(t => t.id === id) || idx.tours[0];
  tour = await (await fetch(`tours/${entry.file}`)).json();
  model = P.buildModel(tour);
  loadOsm();
  loadPhotos();
  loadContext();
  localStorage.setItem(LS + ':last', tour.id);
  if (tour.knowledge) setTimeout(() => knowledgeFiles(tour).forEach(f => fetch(f).catch(() => {})), 3000);
  state = load(tour.id) || freshState(tour);
  state.prefs.weights = { ...P.defaultSettings(tour).weights, ...state.prefs.weights };
  if (state.depthMult == null) state.depthMult = 1;
  if (state.herePos) P.setHere(model, state.herePos);
  syncExitNode();
  if (state.phase !== 'setup' && state.phase !== 'paused') { replan({ keepTarget: true, quiet: true }); startGps(); requestWake(); }
  else if (state.phase === 'paused') { replan({ keepTarget: true, quiet: true }); }
  render();
  // First time on a phone with more than one site: ask which one, instead of opening the first listed.
  if (!params.get('tour') && !lastSite && idx.tours.length > 1) openSites(true);
}
boot().catch(err => { $('#view').innerHTML = `<div class="card">Couldn’t load the tour: ${esc(err.message)}</div>`; });

// expose for debugging in the console
window.__tour = { get state() { return state; }, get plan() { return plan; }, P };
