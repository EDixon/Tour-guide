// Builds the prompt for one question: a fresh, short prompt each time (rules, where the family is, the
// facts the app works out, the best-matching notes, the question), rather than one ever-growing chat.
import { calculatedFacts, mentions, expand } from './maths.js';
import { rank } from './retrieve.js';

export const rules = (site) => `You are a friendly guide for a family visiting ${site}. Answer the QUESTION in under 80 words of plain British English prose (no lists).
- Answer the question itself first, in a sentence or two. Then, only if the NOTES have a detail that adds to the answer, give it. Don't pad: no "It is interesting to know", no restating where we are.
- WHERE WE ARE says where the family is standing. "This", "here" or "it" usually means that place.
- For any date, number of years, age, ruler, or who made or designed something, use the FACTS. They are exact. Never calculate anything yourself. Only give dates that help the answer.
- Write years and numbers as digits, for example 1716.
- For anything else about ${site}, use the NOTES. Read the question carefully: "first", "last", "who owned" and "who built" are different questions.
- NEAREST, when given, lists the nearest toilets, café and other facilities from where the family is. Use it for practical questions.
- If the FACTS and NOTES don't answer it, say you don't know. You may add one sentence of general background if it helps.`;
export const RULES = rules('this site');

// Questions about dates, order, ages or rulers get the full date facts; others get only who-made-it and life spans.
const OWNERSHIP_QUESTION = /\b(own|owned|owner|owners|ownership|family|families|inherit|inherited|heir|heirs|sold|bought|sale|lived here|lived in)\b/i;
// "What was happening in the world (or in Denmark) when it was built?": add the wider events of those years.
const CONTEXT_QUESTION = /\b(happening|happened|going on|meanwhile|at the time|at that time|in the world|in europe|elsewhere|in the country|context|wider|national)\b/i;
const DATE_QUESTION = /\b(when|what year|which year|years?|before|after|during|how long|how old|age|aged|century|centuries|ago|older|oldest|newer|first|last|reign|reigned|king|queen|monarch|throne|dates?|period|same time)\b/i;

// Write dates out in full for the model: "1834–39" -> "1834–1839", "c.1835" -> "about 1835".
export function plainDates(text) {
  return text
    .replace(/\bc\.\s?(\d{3,4})/g, 'about $1')
    .replace(/\b(1\d|20)(\d\d)\s?[–-]\s?(\d\d)\b(?![\d.,]\d)/g, (m, cc, yy, zz) => (+zz > +yy ? `${cc}${yy}–${cc}${zz}` : m));
}

// Where the family is: a tour stop, the dated things there, and the text about it: the knowledge
// section most about this place, or the tour's own points where the knowledge base doesn't cover it yet.
// The nearest facility of each type (toilet, café, baby change...) from a stop, by straight-line distance.
const FACILITY_WORDS = { toilet: 'toilets', cafe: 'café', babychange: 'baby change', play: 'play area', shop: 'shop', parking: 'car park', entrance: 'entrance' };
export function nearestFacilities(tour, stop) {
  if (!stop?.pos) return [];
  const d = (a, b) => { const k = Math.PI / 180, x = (b[1] - a[1]) * k * Math.cos((a[0] + b[0]) / 2 * k), y = (b[0] - a[0]) * k; return 6371000 * Math.hypot(x, y); };
  const best = {};
  for (const s of tour.stops) for (const f of s.facilities || []) {
    if (!s.pos) continue;
    const m = d(stop.pos, s.pos);
    if (!best[f] || m < best[f].m) best[f] = { m, s };
  }
  return Object.entries(best).map(([f, { m, s }]) => `${FACILITY_WORDS[f] || f}: ${s.name}, about ${Math.max(10, Math.round(m / 10) * 10)} metres away in a straight line`);
}
const PRACTICAL_QUESTION = /\b(toilets?|loos?|wc|lavatory|bathroom|nappy|nappies|baby change|changing|caf[eé]s?|coffee|tea|eat|food|lunch|snack|drinks?|water|thirsty|hungry|shop|gift|car park|parking|exit|way out|entrance)\b/i;

export function hereContext({ tour, dates, sections, stopId }) {
  const stop = tour.stops.find(s => s.id === stopId);
  if (!stop) return null;
  const things = dates.things.filter(t => (t.stops || []).includes(stopId)).map(t => t.id);
  const best = sections
    .map(s => ({ s, n: (s.about || []).filter(id => things.includes(id)).length + (s.kind === 'site' ? 0.5 : 0) }))
    .filter(x => x.n >= 1).sort((a, b) => b.n - a.n)[0];
  const tourText = { title: `${stop.name}${stop.dateLabel ? ` (${stop.dateLabel})` : ''}`, text: [stop.look, ...(stop.bullets || []).map(b => b.t)].filter(Boolean).join(' ') };
  return { id: stopId, name: stop.name, site: tour.name, things, section: best ? best.s : null, tourText, nearest: nearestFacilities(tour, stop) };
}

const PERSON_PRONOUN = /\b(he|she|him|her|his|hers|they|them|their)\b/i;
const PLACE_WORD = /\b(this|it|here|these|this place|this building)\b/i;

// previous: earlier questions (createSession supplies the latest one that named something). Only questions
// are carried forward, never the model's answers, so a mistake in one answer can't feed the next.
// here: hereContext(...) for where the family is, or null.
export function buildPrompt({ question, sections, dates, nowYear = new Date().getFullYear(), topK = 3, previous = [], here = null, site = null }) {
  const siteName = site || here?.site || dates.site || 'this site';
  const last = previous[previous.length - 1];
  const asked = mentions(dates, question);
  const lastM0 = last ? mentions(dates, last) : null;
  const lastM = lastM0 && (lastM0.things.length || lastM0.named.length) ? lastM0 : null;
  const hereM = here && here.things.length ? expand(dates, { things: here.things }) : null;
  // What the question is about: what it names; otherwise "he/she" means the previous subject and
  // "this/here/it" (or nothing at all) means where we are.
  let m = asked, about = 'question';
  if (!asked.things.length && !asked.named.length) {
    if (lastM && PERSON_PRONOUN.test(question) && !PLACE_WORD.test(question)) { m = lastM; about = 'previous'; }
    else if (hereM) { m = hereM; about = 'here'; }
    else if (lastM) { m = lastM; about = 'previous'; }
  }
  // Notes: when the question names its own subject, the best match for it first, then where we are, then the rest;
  // otherwise where we are first.
  const boost = new Map();
  for (const id of hereM ? hereM.things : []) boost.set(id, 2);
  for (const id of [...m.related, ...m.people]) boost.set(id, Math.max(boost.get(id) || 0, 1));
  for (const id of m.named) boost.set(id, 3);
  for (const id of m.things) boost.set(id, 4);
  const query = about === 'previous' ? `${question} ${last}` : question;
  const hereNote = here ? (here.section || here.tourText) : null;
  const ranked = rank(sections, query, { boost }).filter(s => s.score > 0 && s.title !== hereNote?.title);
  const namesSomething = asked.things.length || asked.named.length;
  // If the section for where we are is also the best match for the question on its own (without the
  // boost for being here), it leads: "Who are the de Grey family?" at the introduction.
  const qBoost = new Map([...boost].filter(([id]) => !(hereM && hereM.things.includes(id)) || m.things.includes(id) || m.named.includes(id)));
  const hereIsBest = namesSomething && hereNote && rank(sections, query, { boost: qBoost })[0]?.title === hereNote.title;
  const order = namesSomething && ranked.length && !hereIsBest ? [ranked[0], hereNote, ...ranked.slice(1)] : [hereNote, ...ranked];
  // Two sections on the same subject (a site's note and a reference pack's, e.g. 'Lancelot "Capability" Brown' and
  // 'Lancelot "Capability" Brown (1716–1783)') would crowd out something else: keep the first of them.
  const norm = (t) => String(t || '').replace(/\([^)]*\)/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
  const seen = new Set();
  const picked = order.filter(Boolean).filter(x => { const k = norm(x.title); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, topK);
  // Facts: what the question is about, plus the things where we are (so "was this built before the house?" works).
  const uniq = (a) => [...new Set(a)];
  const facts = calculatedFacts(dates, {
    things: uniq([...m.things, ...(hereM ? hereM.things : [])]),
    related: m.related,
    people: uniq([...m.people, ...(hereM ? hereM.people : [])]),
    // "When did she die?" after a question about a building, or at one: summarise the people linked to it.
    named: about !== 'question' && !m.named.length && PERSON_PRONOUN.test(question) ? m.people : m.named,
    detail: DATE_QUESTION.test(question) ? 'full' : 'light',
    ownership: OWNERSHIP_QUESTION.test(question),
    nowYear,
  });
  // Wider events: the years come from a year in the question, else what it is about (or where we are).
  if (CONTEXT_QUESTION.test(question) && dates.context?.length) {
    const yq = question.match(/\b(1[0-9]{3}|20[0-2][0-9]|[1-9][0-9]{2})\b/);
    let from = null, to = null;
    if (yq) { from = to = +yq[1]; }
    else {
      const th = [...m.things, ...(hereM ? hereM.things : [])].map(id => dates.things.find(t => t.id === id)).find(t => t && t.from != null);
      if (th) { from = th.from; to = th.to ?? th.from; }
    }
    if (from != null) {
      const span = Math.max(15, Math.round((to - from) / 4));
      const near = dates.context.filter(e => (e.to ?? e.year) >= from - span && e.year <= to + span)
        .sort((a, b) => Math.abs(a.year - (from + to) / 2) - Math.abs(b.year - (from + to) / 2)).slice(0, 8)
        .sort((a, b) => a.year - b.year);
      const Yr = (y) => (y < 0 ? `${-y} BC` : String(y));
      // The question is about the wider picture: keep the main fact about the thing itself, then the events.
      if (near.length) facts.splice(yq ? 0 : 1);
      for (const e of near) facts.push(`Meanwhile (${e.region === 'World' ? 'in the world' : 'in ' + e.region}), ${e.to && e.to !== e.year ? `${Yr(e.year)}–${Yr(e.to)}` : Yr(e.year)}: ${e.label}.`);
    }
  }
  // The basics about the place we are standing at (what it is, when it was built, who for) come first, so a long
  // list of comparisons never buries them: the thing whose name best matches the stop's name leads.
  if (here && about === 'here') {
    const words = (t) => new Set(String(t).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2 && !['the', 'and', 'for', 'from'].includes(w)));
    const sw = [...words(here.name)];   // in the order the stop's name gives them: "The Rose ... and Gods Recreated" leads with the Rose
    const cand = dates.things.filter(t => (t.stops || []).includes(here.id))
      .map(t => { const tw = words(t.name), at = sw.map((w, i) => (tw.has(w) ? i : -1)).filter(i => i >= 0); return { t, n: at.length, first: at.length ? Math.min(...at) : 99 }; })
      .filter(x => x.n > 0).sort((x, y) => x.first - y.first || y.n - x.n)[0];
    if (cand && cand.n > 0) {
      const lead = (cand.t.name + ' (').toLowerCase(), i = facts.findIndex(f => f.toLowerCase().startsWith(lead));
      if (i > 0) facts.unshift(...facts.splice(i, 1));
    }
  }
  const nameOf = (id) => (dates.things.find(t => t.id === id) || dates.people.find(p => p.id === id))?.name;
  const where = here ? `WHERE WE ARE: ${here.name}\n\n` : '';
  const nearest = here && here.nearest?.length && PRACTICAL_QUESTION.test(question) ? `NEAREST:\n${here.nearest.map(n => '- ' + n).join('\n')}\n\n` : '';
  // Only what the earlier question itself named, not everything linked to it.
  const lastNamed = lastM ? [...lastM.things, ...lastM.named] : [];
  const prev = last ? `EARLIER QUESTION: ${last}` + (lastNamed.length ? ` (about ${lastNamed.map(nameOf).filter(Boolean).join('; ')})` : '') + '\n\n' : '';
  const text = `${rules(siteName)}\n\nQUESTION: ${question}\n\n${where}${nearest}${prev}` +
    `FACTS:\n${facts.length ? facts.map(f => '- ' + plainDates(f)).join('\n') : '- (none for this question)'}\n\n` +
    `NOTES:\n${picked.map(s => `## ${s.title}\n${plainDates(s.text)}`).join('\n\n')}\n\nQUESTION: ${question}`;
  return { text, picked: picked.map(s => s.title), facts, about };
}

// A conversation, exactly as the app runs it: each question gets a fresh prompt with where the family is now;
// the earlier question carried forward is the most recent one that named something, so chains like
// "Why did he do that?" then "When did he die?" keep their subject. Answers are never remembered.
export function createSession({ sections, dates, tour, nowYear }) {
  const asked = [];
  let subject = null;
  return {
    get asked() { return [...asked]; },
    get subject() { return subject; },
    prompt(question, { stopId = null } = {}) {
      const here = stopId && tour ? hereContext({ tour, dates, sections, stopId }) : null;
      const r = buildPrompt({ question, sections, dates, nowYear, here, site: tour?.name, previous: subject ? [subject] : [] });
      const m = mentions(dates, question);
      if (m.things.length || m.named.length) subject = question;
      asked.push(question);
      return r;
    },
    reset() { asked.length = 0; subject = null; },
  };
}
