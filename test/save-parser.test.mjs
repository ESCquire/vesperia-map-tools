import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseSave } from '../src/shared/save-parser.js';
import { fakeSave } from './fake-save.mjs';

test('reads areas, save points, discovered places and fog', () => {
  const save = parseSave(fakeSave({ areas: { 1: 1, 40: 2, 75: 1 }, savePoints: [0, 44, 88], discovered: [3, 126], unexplored: [0, 1023] }).buffer);
  assert.equal(save.areas.length, 76);
  assert.deepEqual([save.areas[1], save.areas[2], save.areas[40], save.areas[75]], [1, 0, 2, 1]);
  assert.equal(save.savePoints.length, 89);
  assert.deepEqual(save.savePoints.flatMap((used, i) => (used ? [i] : [])), [0, 44, 88]);
  assert.deepEqual([...save.discovered], [3, 126]);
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

test('ignores the flag in the high byte of an area', () => {
  assert.equal(parseSave(fakeSave({ areas: { 10: 0x100 } }).buffer).areas[10], 0);
});

test('rejects other files', () => {
  for (const size of [0, 10, 900000]) assert.throws(() => parseSave(new ArrayBuffer(size)), /eSave/);
  assert.throws(() => parseSave(fakeSave({ areas: { 5: 7 } }).buffer), /eFormat/);
});

const folder = process.env.VESPERIA_SAVES;
test('reads real saves', { skip: !folder && 'set VESPERIA_SAVES to a folder with save files' }, () => {
  const files = readdirSync(folder).filter((f) => /^TLSaveData\d+_\d+$/.test(f));
  assert.ok(files.length, 'no save files found');
  for (const file of files) {
    const data = readFileSync(join(folder, file));
    const save = parseSave(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
    assert.equal(save.areas[0], 0, file);
    assert.match(save.map, /^[a-z]/, file);
  }
});
