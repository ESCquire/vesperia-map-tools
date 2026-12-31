import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseSave } from '../src/shared/save-parser.js';
import { statusOf } from '../src/savepoints/status.js';
import { isGone, isSecret, statusOf as monsterStatus } from '../src/monsters/status.js';
import { decodeBc1, portraitAt } from '../src/shared/portraits.js';
import { cellsOf, isExplored } from '../src/shared/explored.js';
import { fakeSave } from './fake-save.mjs';

test('reads areas, save points, discovered places and fog', () => {
  const save = parseSave(fakeSave({ areas: { 1: 1, 40: 2, 75: 1 }, savePoints: [0, 44, 88], discovered: [3, 126], unexplored: [0, 1023] }).buffer);
  assert.equal(save.areas.length, 76);
  assert.deepEqual([save.areas[1], save.areas[2], save.areas[40], save.areas[75]], [1, 0, 2, 1]);
  assert.equal(save.savePoints.length, 89);
  assert.deepEqual(save.savePoints.flatMap((used, i) => (used ? [i] : [])), [0, 44, 88]);
  assert.deepEqual([...save.discovered], [3, 126]);
  assert.deepEqual([...parseSave(fakeSave({ owned: [777, 1923] }).buffer).owned], [777, 1923]);
  assert.deepEqual(save.fog, [0, 1023]);
});

test('reads the header and the current map', () => {
  const save = parseSave(fakeSave({ map: 'chei01' }).buffer);
  assert.equal(save.seconds, 2 * 3600 + 5 * 60);
  assert.equal(save.level, 42);
  assert.equal(save.location, '70176');
  assert.equal(save.map, 'chei01');
  assert.deepEqual(save.ship, [-6000, 25500]);
});

test('reads the story counter and the moving places', () => {
  const save = parseSave(fakeSave({ story: 3650050, ghostShip: [-7512, -2856], myorzo: [36860, 30110] }).buffer);
  assert.equal(save.story, 3650050);
  assert.deepEqual([save.ghostShip, save.myorzo], [[-7512, -2856], [36860, 30110]]);
});

test('reads the Monster Book and hides what would be a spoiler', () => {
  const save = parseSave(fakeSave({ scanned: [10, 547], seen: [10, 247, 547], story: 2000000 }).buffer);
  assert.deepEqual([[...save.scanned], [...save.seen]], [[10, 547], [10, 247, 547]]);
  assert.deepEqual([10, 247, 11].map((id) => monsterStatus({ id }, save)), ['scanned', 'seen', 'unseen']);
  assert.equal(isSecret({ id: 11 }, save, true), false);
  assert.equal(isSecret({ id: 11 }, save, false), true); // unknown location
  assert.equal(isSecret({ id: 247 }, save, false), false); // already met
  assert.equal(isSecret({ id: 11, story: true }, save, true), true);
  assert.equal(isSecret({ id: 11, story: true }, { ...save, story: 3000000 }, true), false);
  // only the story decides, not the level: a weak party can get far without many fights
  assert.deepEqual([2000000, 2000001].map((from) => isSecret({ id: 11, from }, save, true)), [false, true]);
  assert.equal(isSecret({ id: 11, level: 99 }, { ...save, level: 1 }, true), false);
});

test('tells which monsters are missed', () => {
  const save = parseSave(fakeSave({ scanned: [10], seen: [10, 11, 12], story: 2000000 }).buffer);
  const status = (monster) => monsterStatus(monster, save);
  assert.deepEqual([{ id: 10, until: 1999999 }, { id: 13, until: 1999999 }, { id: 13, until: 2000000 }].map(status), ['scanned', 'missed', 'unseen']);
  assert.deepEqual([{ id: 11, once: true }, { id: 13, once: true }].map(status), ['missed', 'unseen']); // met, but not examined
  assert.deepEqual([{ id: 11, chest: true }, { id: 12, rematch: true }].map(status), ['maybe', 'seen']);
  assert.deepEqual([{ id: 11, boss: true }, { id: 13, boss: true }, { id: 13, until: 1999999 }, { id: 11 }].map((m) => isGone(m, save)), [true, false, true, false]);
  // no single fight may be offered again, that would contradict each other
  assert.ok(json('data/monsters.json').monsters.every((m) => !(m.rematch && (m.once || m.until || m.chest))));
});

test('decodes the texture with the portraits', () => {
  // red and blue, then one pixel each of: first color, second color, two thirds red, one third red
  const block = new DataView(new Uint8Array([0x00, 0xf8, 0x1f, 0x00, 0b11100100, 0, 0, 0]).buffer);
  const pixels = decodeBc1(block, 4, 4);
  assert.deepEqual([0, 4, 8, 12].map((i) => [...pixels.slice(i, i + 4)]), [[255, 0, 0, 255], [0, 0, 255, 255], [170, 0, 85, 255], [85, 0, 170, 255]]);
  assert.deepEqual([portraitAt(0), portraitAt(246)], [[4, 4], [604, 1204]]);
});

test('reads the scenes of the Dog Map quest', () => {
  for (const dogScenes of [[false, false, false, false, false, false], [true, true, false, true, false, false], [true, false, true, true, true, true]]) {
    assert.deepEqual(parseSave(fakeSave({ dogScenes }).buffer).dogScenes, dogScenes);
  }
});

test('ignores the flag in the high byte of an area', () => {
  assert.equal(parseSave(fakeSave({ areas: { 10: 0x100 } }).buffer).areas[10], 0);
});

test('there is no ship at the start of the game', () => {
  assert.equal(parseSave(fakeSave({ ship: [-400, -400] }).buffer).ship, null);
});

test('the explored grid has rows from the north and columns from the west', () => {
  // The cells of a real save at Deidon Hold, after walking there from Zaphias.
  const seen = [[12, 26], [13, 25], [13, 26], [14, 25], [14, 26], [15, 24], [15, 25], [16, 24], [16, 25]].map(([row, column]) => row * 32 + column);
  const { places } = JSON.parse(readFileSync(new URL('../data/places.json', import.meta.url), 'utf8'));
  const cellOf = (key) => { const { x, y } = places.find((p) => p.key === key); return Math.floor(y / 25) * 32 + Math.floor(x / 31.25); };
  assert.ok(seen.includes(cellOf('zaphias')) && seen.includes(cellOf('deidon-hold')));
  assert.ok(!seen.includes(cellOf('halure')) && !seen.includes(cellOf('capua-nor')));
});

test('an area is explored as soon as one of its cells is', () => {
  const cells = cellsOf('M0,0L70,0L70,50L0,50Z');
  assert.deepEqual(cells, [0, 1, 32, 33]);
  assert.deepEqual(cellsOf('M32,1L33,1L33,2Z'), [1]); // smaller than a cell
  assert.equal(isExplored(cells, { fog: [0, 1, 32] }), true);
  assert.equal(isExplored(cells, { fog: [0, 1, 32, 33] }), false);
});

test('rejects other files', () => {
  for (const size of [0, 10, 900000]) assert.throws(() => parseSave(new ArrayBuffer(size)), /eSave/);
  assert.throws(() => parseSave(fakeSave({ areas: { 5: 7 } }).buffer), /eFormat/);
});

const json = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const { points } = json('data/savepoints.json');
const ids = Object.fromEntries(json('data/places.json').places.map((p) => [p.key, p.id]));
const folder = process.env.VESPERIA_SAVES;
test('reads real saves', { skip: !folder && 'set VESPERIA_SAVES to a folder with save files' }, () => {
  const files = readdirSync(folder).filter((f) => /^TLSaveData\d+_\d+$/.test(f));
  assert.ok(files.length, 'no save files found');
  for (const file of files) {
    const data = readFileSync(join(folder, file));
    const save = parseSave(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
    assert.equal(save.areas[0], 0, file);
    assert.match(save.map, /^[a-z]/, file);
    assert.ok([...save.scanned].every((id) => save.seen.has(id)), `${file}: examined without having met it`);
    // nobody can have met a monster before it appears
    for (const m of json('data/monsters.json').monsters) if (m.from && save.seen.has(m.id)) assert.ok(save.story >= m.from, `${file}: monster ${m.id}`);
    assert.ok(save.level >= 1 && save.level <= 200, `${file}: level ${save.level}`);
    // whoever has used a point was there before it was gone, so nothing used may count as still to come
    for (const point of points) if (save.savePoints[point.index] && !point.closed) assert.notEqual(statusOf(point, { ...save, savePoints: [] }, (key) => ids[key]), 'later', `${file}: save point ${point.index}`);
  }
});
