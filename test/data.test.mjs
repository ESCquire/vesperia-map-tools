import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildPage } from '../build.mjs';

const json = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const LANGUAGES = readdirSync(new URL('../src/i18n', import.meta.url)).map((f) => f.slice(0, -5)).sort();
const range = (n, from = 0) => [...Array(n).keys()].map((i) => i + from);
const sorted = (list) => [...list].sort((a, b) => a - b);

test('there are 75 areas with unique positions in the save and in the Field list', () => {
  const { areas, names } = json('data/areas.json');
  assert.deepEqual(sorted(areas.map((a) => a.index)), range(75, 1));
  assert.deepEqual(areas.map((a) => a.menu), range(75, 1));
  assert.ok(areas.every((a) => /^M.*Z$/.test(a.path)));
  for (const code of LANGUAGES) assert.equal(names[code].filter(Boolean).length, 75, code);
});

test('area outlines have no spikes', () => {
  const { areas } = json('data/areas.json');
  for (const area of areas) {
    for (const loop of area.path.split('M').slice(1)) {
      const points = loop.replace('Z', '').split('L').map((p) => p.split(',').map(Number));
      points.forEach((q, i) => {
        const p = points.at(i - 1);
        const r = points[(i + 1) % points.length];
        const [ux, uy, vx, vy] = [p[0] - q[0], p[1] - q[1], r[0] - q[0], r[1] - q[1]];
        const angle = Math.acos((ux * vx + uy * vy) / Math.hypot(ux, uy) / Math.hypot(vx, vy));
        assert.ok(angle > 0.1, `area ${area.index} has a spike at ${q}`);
      });
    }
  }
});

test('there are 89 save points, 21 of them missable, all at known places', () => {
  const { points, labels } = json('data/savepoints.json');
  const { places } = json('data/places.json');
  const keys = new Set(places.map((p) => p.key));
  assert.deepEqual(sorted(points.map((p) => p.index)), range(89));
  assert.equal(points.filter((p) => p.missable).length, 21);
  for (const p of points) {
    assert.ok(p.places.every((k) => keys.has(k)), `unknown place at ${p.index}`);
    assert.ok(labels.names.en[p.label], `no label at ${p.index}`);
    if (p.detail) assert.ok(json('src/i18n/en.json').savepoints[p.detail.split(':')[0]], `unknown detail ${p.detail}`);
  }
});

test('only names that are needed are included', () => {
  // The repository should not turn into a copy of the game's texts, see NOTICE.md.
  const { points, labels } = json('data/savepoints.json');
  assert.deepEqual(sorted([...new Set(points.map((p) => p.label))]), range(labels.ids.length));
  for (const target of Object.values(labels.aliases)) assert.ok(labels.ids.includes(target));
  const lists = [json('data/areas.json').names, json('data/places.json').names.full, json('data/places.json').names.short, labels.names];
  assert.ok(lists.reduce((sum, names) => sum + names.en.length, 0) < 250);
  assert.ok(lists.every((names) => Object.values(names).flat().every((name) => name.length < 80)));
});

test('all languages have the same texts and placeholders', () => {
  const english = json('src/i18n/en.json');
  const placeholders = (s) => (s.match(/\{\w\}/g) ?? []).sort().join();
  assert.equal(LANGUAGES.length, 11);
  for (const code of LANGUAGES) {
    const texts = json(`src/i18n/${code}.json`);
    for (const part of Object.keys(english)) {
      assert.deepEqual(Object.keys(texts[part]).sort(), Object.keys(english[part]).sort(), `${code}.${part}`);
      for (const key of Object.keys(english[part])) assert.equal(placeholders(texts[part][key]), placeholders(english[part][key]), `${code}.${part}.${key}`);
    }
  }
});

test('the pages are self-contained and ship no artwork', () => {
  for (const page of ['dogmap', 'savepoints']) {
    const { html } = buildPage(page);
    assert.doesNotMatch(html, /\{\{\w+\}\}/);
    assert.match(html, /Content-Security-Policy" content="default-src 'none'/); // no connections to any server
    assert.match(html, /not affiliated with or endorsed by Bandai Namco/);
    assert.doesNotMatch(html, /data:image|<link|<script[^>]+src=/);
    assert.doesNotMatch(html, /https?:\/\/(?!www\.w3\.org)/);
  }
});
