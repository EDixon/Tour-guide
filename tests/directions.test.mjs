// Run with: node tests/directions.test.mjs
import assert from 'node:assert/strict';
import { buildModel } from '../planner.js';
import { turnSteps, progressAlong, nextStep, sayStep } from '../directions.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok   ' + name); };
const o = [55.6700, 12.5700];
const dN = (m) => m / 110574, dE = (m) => m / (111320 * Math.cos(o[0] * Math.PI / 180));
const at = (east, north) => [o[0] + dN(north), o[1] + dE(east)];
// A walks north 200 m up Storegade, turns left (west) for 150 m along Lillegade, then right (north) to B.
const tour = {
  stops: [{ id: 'a', name: 'A', pos: at(0, 0) }, { id: 'b', name: 'B', pos: at(-150, 320) }],
  waypoints: [{ id: 'w1', name: 'x', pos: at(0, 100) }, { id: 'w2', name: 'x', pos: at(0, 200) }, { id: 'w3', name: 'x', pos: at(-75, 200) },
    { id: 'w4', name: 'x', pos: at(-150, 200) }, { id: 'w5', name: 'x', pos: at(-150, 260) }],
  paths: [['a', 'w1', 0.3, 'Storegade'], ['w1', 'w2', 0.3, 'Storegade'], ['w2', 'w3', 0.3, 'Lillegade'], ['w3', 'w4', 0.3, 'Lillegade'], ['w4', 'w5', 0.3, 'Torvevej'], ['w5', 'b', 0.3, 'Torvevej']],
  start: 'a',
};
const model = buildModel(tour);
const path = ['a', 'w1', 'w2', 'w3', 'w4', 'w5', 'b'];
const netto = { name: 'Netto', pos: at(15, 215), type: 'shop' };   // just past the first corner, on the right-hand side of the old road

test('left then right turns are found, named, and ordered', () => {
  const s = turnSteps(model, path, []);
  const turns = s.filter(x => x.kind === 'turn');
  assert.equal(turns.length, 2);
  assert.equal(turns[0].dir, 'left'); assert.equal(turns[0].street, 'Lillegade'); assert.ok(Math.abs(turns[0].dist - 200) < 5);
  assert.equal(turns[1].dir, 'right'); assert.equal(turns[1].street, 'Torvevej');
  assert.equal(s[0].kind, 'start'); assert.equal(s.at(-1).kind, 'arrive');
});
test('a straight path has no turns', () => {
  const s = turnSteps(model, ['a', 'w1', 'w2'], []);
  assert.deepEqual(s.map(x => x.kind), ['start', 'arrive']);
});
test('a landmark at the corner is named, before or after', () => {
  const t = turnSteps(model, path, [netto]).find(x => x.kind === 'turn');
  assert.ok(t.landmark && t.landmark.name === 'Netto');
  const text = sayStep(t);
  assert.match(text, /Turn left onto Lillegade, (by|just before|just after) the Netto/);
  const before = turnSteps(model, path, [{ name: 'Bank', pos: at(0, 215), type: 'shop' }]).find(x => x.kind === 'turn');
  assert.equal(before.landmark.rel, 'before');   // 15 m beyond the corner in the walking direction: the turn comes before it
  const after = turnSteps(model, path, [{ name: 'Kiosk', pos: at(0, 180), type: 'shop' }]).find(x => x.kind === 'turn');
  assert.equal(after.landmark.rel, 'after');
});
test('a far landmark is ignored', () => {
  const t = turnSteps(model, path, [{ name: 'Far', pos: at(0, 400), type: 'shop' }]).find(x => x.kind === 'turn');
  assert.equal(t.landmark, null);
});
test('progress and the next instruction', () => {
  const steps = turnSteps(model, path, [netto]);
  const p = progressAlong(model, path, at(2, 100));
  assert.ok(Math.abs(p.along - 100) < 3 && p.off < 5);
  const n = nextStep(steps, p.along, 'B');
  assert.match(n.text, /^In 100 m: turn left onto Lillegade/);
  assert.equal(n.icon, '⬅️');
  const near = nextStep(steps, 195, 'B');
  assert.match(near.text, /now$/);
  const last = nextStep(steps, 465, 'B');
  assert.match(last.text, /Arrive at B/);
});
test('a bend in the same street is not said; a real turn to stay on it is', () => {
  assert.equal(sayStep({ kind: 'turn', word: 'turn right', street: 'Storegade', from: 'Storegade' }), 'Turn right to stay on Storegade');
  assert.equal(sayStep({ kind: 'turn', word: 'turn left', street: 'Lillegade', from: 'Storegade' }), 'Turn left onto Lillegade');
});
console.log(`\n${passed} passed`);
