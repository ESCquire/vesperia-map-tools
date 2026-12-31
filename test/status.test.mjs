import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { statusOf } from '../src/savepoints/status.js';
import { parseSave } from '../src/shared/save-parser.js';
import { fakeSave } from './fake-save.mjs';

const json = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const { points } = json('data/savepoints.json');
const ids = Object.fromEntries(json('data/places.json').places.map((p) => [p.key, p.id]));
const status = (index, options) => statusOf(points.find((p) => p.index === index), parseSave(fakeSave(options).buffer), (key) => ids[key]);
const known = (...keys) => keys.map((key) => ids[key]);

test('points of the castle come later and are gone after the return', () => {
  const discovered = known('zaphias');
  assert.equal(status(8, { discovered, story: 1050020 }), 'later');
  assert.equal(status(8, { discovered, story: 2490000 }), 'open');
  assert.equal(status(8, { discovered, story: 3000000 }), 'missed');
  assert.equal(status(8, { discovered, story: 3000000, savePoints: [8] }), 'used');
  assert.deepEqual([1000000, 1050020, 2490020, 3000000].map((story) => status(9, { discovered, story })), ['open', 'later', 'open', 'missed']);
});

test('Aurnion depends on whether it is finished', () => {
  const discovered = known('aurnion');
  const all = (options) => [21, 22, 23].map((index) => status(index, { discovered, ...options }));
  assert.deepEqual(all({ story: 3620010 }), ['open', 'later', 'later']);
  assert.deepEqual(all({ story: 3650050 }), ['missed', 'open', 'later']);
  assert.deepEqual(all({ story: 3650050, aurnionBuilt: true }), ['missed', 'missed', 'open']);
});

test('the lower strata of the Necropolis come after the final battle', () => {
  const discovered = known('necropolis');
  assert.deepEqual([68, 72, 73, 88].map((index) => status(index, { discovered, story: 3650050 })), ['open', 'open', 'later', 'later']);
  assert.equal(status(88, { discovered, savePoints: [73] }), 'open');
  assert.equal(status(73, { discovered, map: 'xtmd21' }), 'open');
});

test('without a limit in the game a later place makes it likely that a point is missed', () => {
  assert.equal(status(4, { discovered: known('dahngrest') }), 'later');
  assert.equal(status(4, { discovered: known('keiv-moc') }), 'open');
  assert.equal(status(4, { discovered: known('keiv-moc', 'ghasfarost') }), 'maybe');
  assert.equal(status(57, { discovered: known('capua-nor') }), 'later');
  assert.equal(status(57, { discovered: [...known('capua-nor'), 121] }), 'open');
});

test('only points that can be missed are ever reported as missed, and all of them are', () => {
  const end = { discovered: Object.values(ids).concat(120, 121, 122), story: 3650050, aurnionBuilt: true };
  for (const point of points) assert.equal(['missed', 'maybe'].includes(status(point.index, end)), point.missable, `save point ${point.index}`);
});
