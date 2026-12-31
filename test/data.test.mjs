import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildPage, buildStartPage, PAGES } from '../build.mjs';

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

test('every place has a position or a rule how it moves', () => {
  const onMap = ({ x, y }) => x > 0 && x < 1000 && y > 0 && y < 800;
  for (const place of json('data/places.json').places) {
    if (place.second) assert.ok(onMap({ x: place.second[0], y: place.second[1] }), place.key);
    if (!place.moving) assert.ok(onMap(place), place.key);
    else if (typeof place.moving === 'string') assert.ok(['myorzo', 'ghostShip'].includes(place.moving), place.key);
    else {
      place.moving.forEach((stop, i, all) => {
        assert.ok(onMap(stop) && stop.from <= stop.until, place.key);
        if (i) assert.ok(all[i - 1].until < stop.from, `${place.key}: overlapping story ranges`);
      });
    }
  }
});

test('no map belongs to two places', () => {
  const prefixes = json('data/places.json').places.flatMap((p) => p.maps);
  for (const a of prefixes) assert.equal(prefixes.filter((b) => b.startsWith(a)).length, 1, a);
});

test('only names that are needed are included', () => {
  // The repository should not turn into a copy of the game's texts, see NOTICE.md. Monsters and items have their own test.
  const { points, labels } = json('data/savepoints.json');
  assert.deepEqual(sorted([...new Set(points.map((p) => p.label))]), range(labels.ids.length));
  for (const target of Object.values(labels.aliases)) assert.ok(labels.ids.includes(target));
  const lists = [json('data/areas.json').names, json('data/places.json').names.full, json('data/places.json').names.short, labels.names];
  assert.ok(lists.reduce((sum, names) => sum + names.en.length, 0) < 250);
  assert.ok(lists.every((names) => Object.values(names).flat().every((name) => name.length < 80)));
});

test('the Monster Book has 481 entries at known locations, 11 of them Giganto Monsters', () => {
  const { monsters, names, sites, siteNames } = json('data/monsters.json');
  const { places } = json('data/places.json');
  const known = new Set([...places.map((p) => p.id), ...json('data/areas.json').areas.map((a) => a.index + 41), ...sites.map((s) => s.id)]);
  assert.equal(new Set(monsters.map((m) => m.id)).size, 481);
  assert.equal(monsters.filter((m) => m.giganto).length, 11);
  for (const m of monsters) {
    for (const at of [m.at, ...(m.also ?? [])]) assert.ok(known.has(at), `unknown location ${at}`);
    assert.ok(!m.also?.includes(m.at));
    if (m.weather === 'sun') assert.ok(!m.from);
    if (m.weather) assert.ok(json('src/i18n/en.json').monsters[m.weather], m.weather);
    assert.ok(m.id > 0 && m.id < 576 && m.icon > 0 && m.icon < 372 && m.level > 0, `monster ${m.id}`);
  }
  // no part of the world map is without monsters
  for (const a of json('data/areas.json').areas) assert.ok(monsters.some((m) => [m.at, ...(m.also ?? [])].includes(a.index + 41)), `area ${a.index}`);
  const { items, itemNames } = json('data/monsters.json');
  const used = new Set(monsters.flatMap((m) => [...(m.drops ?? []), ...(m.steal ? [m.steal] : []), ...(m.secret ? [m.secret] : [])]).map(([item, chance]) => { assert.ok(chance > 0 && chance <= 100); return item; }));
  assert.deepEqual(sorted([...used]), range(items.length)); // only items that are needed
  for (const code of LANGUAGES) assert.equal(itemNames[code].length, items.length, code);
  for (const m of monsters) assert.equal(!!m.fatal, !!m.drops?.some((d) => d[2]), `monster ${m.id}`);
  assert.ok(itemNames.en.every((name) => name && name.length < 80));
  for (const site of sites) assert.ok(site.places.length && site.places.every((key) => places.some((p) => p.key === key)));
  for (const code of LANGUAGES) {
    assert.equal(names[code].length, 481, code);
    assert.ok(names.en.every((name) => name && name.length < 80));
    assert.equal(siteNames[code].filter(Boolean).length, sites.length, code);
  }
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

function assertOnlyOwnIcon(html) {
  assert.match(html, /<link rel="icon" href="data:image\/svg\+xml,[^"]+">/);
  assert.doesNotMatch(html.replace(/<link rel="icon" href="data:image\/svg\+xml,[^"]+">/, ''), /data:image|<link|<script[^>]+src=/);
}

test('the start page has an icon and loads nothing', () => {
  assertOnlyOwnIcon(buildStartPage());
  assert.doesNotMatch(buildStartPage(), /\{\{\w+\}\}/);
});

test('the pages are self-contained and ship no artwork', () => {
  for (const page of PAGES) {
    const { html } = buildPage(page);
    assert.doesNotMatch(html, /\{\{\w+\}\}/);
    assert.match(html, /Content-Security-Policy" content="default-src 'none'/); // no connections to any server
    assert.match(html, /not affiliated with or endorsed by Bandai Namco/);
    assertOnlyOwnIcon(html);
    // the only addresses are the links in the footer, nothing is loaded from them
    const links = /<a href="https:\/\/(github\.com\/ESCquire|escquire\.github\.io)\/vesperia-map-tools[^"]*" target="_blank" rel="noopener">/g;
    assert.equal(html.match(links).length, PAGES.length);
    assert.doesNotMatch(html.replace(links, ''), /https?:\/\/(?!www\.w3\.org)/);
  }
});
