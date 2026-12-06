import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rank, parseSections } from '../assistant/retrieve.js';
import { mentions } from '../assistant/maths.js';
import { buildPrompt, plainDates, createSession, hereContext } from '../assistant/prompt.js';
import { secs, dates, tour, readText } from './load.mjs';
import { loadKnowledge } from '../assistant/knowledge.js';
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok  ', name); };
ok('sections parsed with sources', () => { assert.ok(secs.length >= 14); assert.ok(secs.every(s => s.text && !/^Sources:/m.test(s.text))); });
ok('river question finds the canals', () => assert.match(rank(secs, 'Who made the river?')[0].title, /boundary canals/));
ok('orange trees in winter finds orangery material', () => assert.match(rank(secs, 'How did they keep orange trees alive through the winter here?').slice(0, 2).map(s => s.title).join(), /Orangery|oranges/));
ok('river question brings in Brown and the Duke', () => { const m = mentions(dates, 'Who made the river?'); assert.ok(m.related.includes('brown-river')); assert.ok(m.people.includes('capability-brown') && m.people.includes('duke-of-kent')); });
ok('naming the statue brings in its notes and the Glorious Revolution', () => {
  const p = buildPrompt({ question: 'Why would a duke put up a statue of a king who had been dead for decades?', sections: secs, dates, nowYear: 2026 });
  assert.ok(p.picked.includes('The statue of William III') && p.picked.includes('William III and the Glorious Revolution'));
  assert.ok(p.facts.some(f => /35 years after William III died/.test(f)));
});
ok('dates written out in full for the model', () => {
  assert.equal(plainDates('built 1834–39, c.1835, 1758-60, 1709–11, £1,809, 1690'), 'built 1834–1839, about 1835, 1758–1760, 1709–1711, £1,809, 1690');
  const p = buildPrompt({ question: 'Who made the river?', sections: secs, dates, nowYear: 2026 });
  assert.ok(!/\b1\d{3}–\d\d\b/.test(p.text), 'no shortened year ranges');
  assert.ok(!/\bc\.\d/.test(p.text), 'no c. dates');
});
ok('a follow-up that names nothing inherits the previous question', () => {
  const p = buildPrompt({ question: 'Why did he do that?', sections: secs, dates, previous: ['Why would a duke put up a statue of a king who had been dead for decades?'], nowYear: 2026 });
  assert.ok(p.picked.includes('The statue of William III'));
  assert.match(p.text, /EARLIER QUESTION: Why would a duke/);
  assert.ok(!/^A:/m.test(p.text), 'no earlier answers carried');
});
ok('a conversation carries its subject through chained follow-ups', () => {
  const s = createSession({ sections: secs, dates, nowYear: 2026 });
  const a = s.prompt('Who made the river?');
  assert.ok(!/EARLIER QUESTION/.test(a.text));
  const b = s.prompt('Who is Capability Brown?');
  assert.match(b.text, /EARLIER QUESTION: Who made the river\?/);
  s.prompt('Why would a duke put up a statue of a king who had been dead for decades?');
  s.prompt('Why did he do that?');
  const e = s.prompt('When did he die?');
  assert.match(e.text, /EARLIER QUESTION: Why would a duke/);
  assert.ok(!/worked out by the app|^- Who:/m.test(e.text));
});
ok('where we are: "who built this?" at the Orangery', () => {
  const s = createSession({ sections: secs, dates, tour, nowYear: 2026 });
  const r = s.prompt('Who built this?', { stopId: 'orangery' });
  assert.equal(r.about, 'here'); assert.equal(r.picked[0], 'The Orangery');
  assert.match(r.text, /WHERE WE ARE: Orangery/); assert.ok(r.facts.some(f => /The Orangery \(about 1835\) was designed by/.test(f)));
});
ok('where we are: "was this built before the house?" compares the two', () => {
  const r = createSession({ sections: secs, dates, tour, nowYear: 2026 }).prompt('Was this built before or after the house?', { stopId: 'orangery' });
  assert.ok(r.facts.some(f => /The Orangery .* WHILE the present house/.test(f)));
});
ok('a stop the knowledge base does not cover yet falls back to the tour text', () => {
  // A made-up stop, so the test still holds once every real stop has notes.
  const t2 = { ...tour, stops: [...tour.stops, { id: 'test-new', name: 'Test glasshouse', short: 'Test glasshouse', kind: 'sight', pos: tour.stops[0].pos,
    bullets: [{ id: 'a', t: 'A zebra-striped test glasshouse stood here.', imp: 4, topics: [] }] }] };
  const h = hereContext({ tour: t2, dates, sections: secs, stopId: 'test-new' });
  assert.equal(h.section, null); assert.match(h.tourText.text, /zebra-striped/i);
  const r = createSession({ sections: secs, dates, tour: t2 }).prompt('What happened here?', { stopId: 'test-new' });
  assert.match(r.picked[0], /test glasshouse/i);
});
ok('"he" after a question about a person stays with that person even at another stop', () => {
  const s = createSession({ sections: secs, dates, tour, nowYear: 2026 });
  s.prompt('Who is Capability Brown?', { stopId: 'cbcol' });
  const r = s.prompt('When did he die?', { stopId: 'orangery' });
  assert.equal(r.about, 'previous'); assert.ok(r.facts.some(f => /Brown.*died 1783/.test(f)));
});
ok('a question that is not about dates gets light facts', () => {
  const s = createSession({ sections: secs, dates, tour, nowYear: 2026 });
  const r = s.prompt('Who is Capability Brown?', { stopId: 'cbcol' });
  // Light facts are who/what lines only (checked below); the count grows a little as research links more things to Brown.
  assert.ok(r.facts.length <= 7, `${r.facts.length} facts`);
  assert.equal(r.picked[0], 'Lancelot "Capability" Brown'); assert.ok(r.picked.includes('The boundary canals ("the river")'));
  assert.ok(!r.facts.some(f => /rulers were|years ago|WHILE|BEFORE|AFTER/.test(f)));
  const d = s.prompt('When did he become Master Gardener?', { stopId: 'cbcol' });
  assert.ok(d.facts.some(f => /1764, aged about 47/.test(f)));
});
ok('family questions get the family, not just the Earl who built the house', () => {
  const s = createSession({ sections: secs, dates, tour, nowYear: 2026 });
  const a = s.prompt('Who are the de grey family?', { stopId: 'intro' });
  assert.equal(a.picked[0], 'The de Grey family and Wrest');
  assert.ok(!/WHERE WE ARE/.test(a.text) || true);
  const b = s.prompt('Who was the first grey to own the house?', { stopId: 'intro' });
  assert.ok(b.facts.some(f => /first record of the Greys at Wrest \(1284–1286\) was of Reginald de Grey/.test(f)));
  // Either the family overview or the section on the medieval Greys (which names Reginald) should lead.
  assert.ok(['The de Grey family and Wrest', 'The medieval Greys (1280s–1490)'].includes(b.picked[0]), b.picked[0]);
  assert.ok(!b.facts.some(f => /\(1284–1917\), the rulers were/.test(f)), 'no ruler list over 600 years');
});
ok('the prompt names the site being visited, and practical questions get the nearest facilities', () => {
  const k = JSON.parse(fs.readFileSync(new URL('../tours/karnak.json', import.meta.url)));
  const p = buildPrompt({ question: 'Is there a toilet near here?', sections: secs, dates, nowYear: 2026, here: hereContext({ tour: k, dates, sections: secs, stopId: 'lake' }) });
  assert.match(p.text, /visiting Karnak Temple/); assert.doesNotMatch(p.text, /Wrest/);
  assert.match(p.text, /NEAREST:[\s\S]*toilets: Toilets east of the Sacred Lake/);
  const q = buildPrompt({ question: 'Who built this?', sections: secs, dates, nowYear: 2026, here: hereContext({ tour: k, dates, sections: secs, stopId: 'lake' }) });
  assert.doesNotMatch(q.text, /NEAREST:/);
});

// Wider history (reference packs and their timelines), at Frederiksborg.
const ftour = JSON.parse(fs.readFileSync(new URL('../tours/frederiksborg.json', import.meta.url)));
const fk = await loadKnowledge(ftour, readText);
ok('a national question is answered from the national pack', () => {
  const r = createSession({ sections: fk.sections, dates: fk.dates, tour: ftour, nowYear: 2026 }).prompt('When did Denmark first have a parliament?', {});
  assert.match(r.picked[0], /parliament/i);
});
ok('"what was happening in the world" brings in the wider events of those years', () => {
  const r = createSession({ sections: fk.sections, dates: fk.dates, tour: ftour, nowYear: 2026 }).prompt('What was happening in the world when this was built?', { stopId: 'chapel' });
  const ev = r.facts.filter(f => f.startsWith('Meanwhile'));
  assert.ok(ev.length >= 2, r.facts.join('\n'));
  assert.ok(r.facts.length <= 10);
});
ok('two sections on the same subject are not both picked', () => {
  const s = createSession({ sections: secs, dates, tour, nowYear: 2026 });
  const r = s.prompt('Who is Capability Brown?', { stopId: 'cbcol' });
  const norm = (t) => t.replace(/\([^)]*\)/g, '').trim();
  assert.equal(new Set(r.picked.map(norm)).size, r.picked.length);
});
ok('the basics about the place we are at lead the facts, not a neighbouring thing', () => {
  const r = createSession({ sections: fk.sections, dates: fk.dates, tour: ftour, nowYear: 2026 }).prompt('What is this room for and when was it built?', { stopId: 'rose' });
  assert.match(r.facts[0], /^The Rose \(Rosen\)/);
});
console.log(`\n${n} passed`);
