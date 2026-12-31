// End-to-end test in a headless Edge or Chrome: npm run test:browser
// One page only: node test/browser.mjs monsterbook
// Optional: VESPERIA_DIR (game folder) also tests the import of the real UI.svo.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './browser-driver.mjs';
import { fakeSave } from './fake-save.mjs';

const folder = mkdtempSync(join(tmpdir(), 'vesperia-saves-'));
const put = (name, data) => { const path = join(folder, name); writeFileSync(path, data); return path; };
const everyArea = (state) => Object.fromEntries([...Array(75).keys()].map((i) => [i + 1, state]));
const MONSTERS = JSON.parse(readFileSync(new URL('../data/monsters.json', import.meta.url), 'utf8')).monsters.map((m) => m.id);
const files = [
  put('TLSaveData0_00', fakeSave({ time: 1700000000, unexplored: [0, 1, 2] })),
  put('TLSaveData0_11', fakeSave({ time: 1700003600, areas: { ...everyArea(1), 10: 0, 20: 0, 30: 2 }, savePoints: [...Array(50).keys()], discovered: [1, 3, 8], scanned: MONSTERS.slice(0, 200), seen: MONSTERS.slice(0, 240) })),
  put('notes.txt', 'not a save'),
];
const wrongArchive = put('OTHER.svo', 'nonsense');
const archive = process.env.VESPERIA_DIR && join(process.env.VESPERIA_DIR, 'Data64', 'UI.svo');

const text = (id) => `$('${id}').innerText.replace(/\\s+/g, ' ').trim()`;
const problems = `[...(document.body.innerText.match(/undefined|\\{\\w\\}|\\be[A-Z]\\w+\\b/g) ?? []),
  ...[...document.querySelectorAll('aside *')].filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && !/INPUT|SELECT/.test(e.tagName)).map((e) => 'overflow: ' + (e.id || e.tagName))]`;

const browser = await launch();
let failed = false;
try {
  for (const [file, expected] of [
    ['dist/dogmap-viewer.html', { big: '72 of 75', rows: 3, all: 75 }],
    ['dist/savepoint-viewer.html', { big: '50 of 89', rows: 39, all: 89 }],
    ['dist/monsterbook-viewer.html', { big: '200 of 481', rows: 281, all: 481 }],
  ].filter(([name]) => name.includes(process.argv[2] ?? ''))) {
    const page = await browser.openPage(file);
    await page.bringToFront();
    await page.evaluate("setLanguage('en')");

    // links to the project and to the other tools, in a new tab so that the loaded save is kept
    assert.deepEqual(await page.evaluate("[...document.querySelectorAll('footer a')].map((a) => [a.href, a.target])"), [
      ['https://github.com/ESCquire/vesperia-map-tools', '_blank'],
      ...['dogmap', 'savepoint', 'monsterbook'].filter((name) => !file.includes(name)).map((name) => [`https://escquire.github.io/vesperia-map-tools/${name}-viewer.html`, '_blank']),
    ]);

    // without a save nothing is given away, but the switches work
    const visible = "[[...$('areas').children, ...$('continents').children].filter((e) => e.style.display !== 'none').length, document.querySelectorAll('[data-place]').length, $('fog').getAttribute('d').split('M').length - 1, $('empty').hidden]";
    assert.deepEqual(await page.evaluate(visible), [0, 0, 1024, false]);
    await page.evaluate("$('show-undiscovered').click(); $('show-fog').click()");
    const [outlines, places, fog, noHint] = await page.evaluate(visible);
    assert.ok(outlines === 81 && places > 25 && fog === 0 && noHint, `${outlines} ${places} ${fog} ${noHint}`);
    await page.evaluate("$('show-undiscovered').click(); $('show-fog').click()");

    await page.setFiles('#file', files);
    await page.waitFor('saves.length === 2');
    assert.match(await page.evaluate("$('msg').textContent"), /notes\.txt: not a save file/);
    assert.ok((await page.evaluate(text('info'))).startsWith(expected.big), await page.evaluate(text('info')));
    assert.match(await page.evaluate(text('info')), /Save 12 .* 2:05 h · Level 42/);

    // undiscovered places are hidden by default, the fog is shown for the save that has unexplored parts
    const shown = "new Set([...document.querySelectorAll('[data-place]')].map((e) => e.dataset.place)).size";
    const discovered = await page.evaluate(shown);
    assert.ok(discovered <= 4, // three discovered ones and the next place of the quest
       `${discovered} places shown`);
    await page.evaluate("$('prev').click()");
    assert.ok(await page.evaluate("$('fog').getAttribute('d').length > 0"));
    await page.evaluate("$('show-fog').click()");
    assert.equal(await page.evaluate("$('fog').getAttribute('d')"), '');
    await page.evaluate("$('show-fog').click(); $('next').click()");

    // Weasand of Cados has two entrances, but only one name and number
    const cados = "[...document.querySelectorAll('[data-place]')].filter((e) => PLACES.find((p) => p.key === 'cados' && [p.key, String(p.index)].includes(e.dataset.place)))";
    if (file.includes('dogmap')) {
      const quest = "$('quest').innerText.replace(/\\s+/g, ' ')";
      const at = (scenes, marked) => `current.dogScenes = ${JSON.stringify(scenes)}; current.areas = [0, ...Array(75).keys()].map((i, k) => (k && i < ${marked} ? 1 : 0)); draw(); ${quest}`;
      assert.match(await page.evaluate(at([], 0)), /Capua Torim The quest starts here/);
      assert.match(await page.evaluate(at([true], 3)), /Zaphias.* Available now/);
      assert.match(await page.evaluate(at([true, true], 30)), /World map.* From 50%. Areas left: 8/);
      assert.match(await page.evaluate(at([true, false, true], 40)), /Dahngrest Available now/);
      assert.match(await page.evaluate(at([true, true, true, true], 60)), /Aurnion From 85%. Areas left: 4/);
      assert.match(await page.evaluate(at([true, true, true, true, true], 72)), /Zaphias.* Available now/);
      assert.match(await page.evaluate(at([true, true, true, true, true, true], 72)), /All Dog Map scenes are done/);
      // a map that is completely covered shows no area
      const names = await page.evaluate("current.fog = [...Array(1024).keys()]; current.areas = Array(76).fill(0); draw(); [document.querySelectorAll('#list button').length, $('hidden').innerText, [...$('areas').children].filter((e) => e.style.display !== 'none').length]");
      assert.equal(names[0], 0);
      assert.match(names[1], /75 more in unexplored areas/);
      assert.equal(names[2], 0);
      await page.setFiles('#file', files);
      await page.waitFor("current.fog.length === 0");
    }
    // without spoilers: save points at undiscovered places are only counted, not named
    const rows = "document.querySelectorAll('#list button').length";
    if (file.includes('savepoint')) {
      const named = await page.evaluate(rows);
      const hidden = +(await page.evaluate("$('hidden').textContent")).match(/\d+/)[0];
      assert.ok(hidden > 0);
      assert.equal(named + hidden, expected.rows);
      assert.doesNotMatch(await page.evaluate("$('list').textContent"), /Tarqaron|Necropolis/);
    }
    if (file.includes('monster')) {
      const named = await page.evaluate(rows);
      const hidden = +(await page.evaluate("$('hidden').textContent")).match(/\d+/)[0];
      assert.ok(hidden > 0 && named >= 40, `${named} ${hidden}`);
      assert.equal(named + hidden, expected.rows);
      assert.doesNotMatch(await page.evaluate("$('list').textContent"), /Tarqaron|Necropolis|Duke/);
      // what can be missed is announced while it is hidden, and comes first with a mark once it is shown
      assert.match(await page.evaluate("$('hidden').innerText"), /\d+ of them missable/);
      await page.evaluate("$('show-undiscovered').click()");
      assert.ok(await page.evaluate("document.querySelector('#list li').matches('.groupNow') && !!document.querySelector('#list button .missable')"));
      const limits = await page.evaluate("[...document.querySelectorAll('#list button')].slice(0, 10).map((b) => DATA.monsters[b.dataset.index].until)");
      assert.deepEqual(limits, [...limits].sort((a, b) => a - b));
      await page.evaluate("$('show-undiscovered').click()");
      // a spot on the map limits the list to its monsters, the filter to the Giganto Monsters
      await page.evaluate("setFocus(spotByKey['zaphias'])");
      assert.ok(await page.evaluate("[...document.querySelectorAll('#list small')].every((e) => /Zaphias/.test(e.textContent))"));
      // the first fight against Zagi has two entries, the ones for the second visit lie ahead
      await page.evaluate("current.seen.add(270).add(353); setTab('all')");
      const zaphias = await page.evaluate("$('list').innerText");
      assert.match(zaphias, /Zagi \(1\)[^]*Zagi \(2\)/);
      await page.evaluate("current.seen = new Set(); current.scanned = new Set(); setTab('missing')");
      assert.doesNotMatch(await page.evaluate("$('list').innerText"), /Aersick|Estellise|in rain|at night/); // the weather does not change yet
      await page.setFiles('#file', files);
      await page.waitFor("current.scanned.size === 200 && !focus");
      // from the third part of the story on, the weather changes and brings more monsters
      const sky = "ALL.filter((m) => m.from === 3000000 && !current.seen.has(m.id) && isNamed(m)).length";
      assert.equal(await page.evaluate(sky), 0);
      await page.evaluate("current.story = 3000000; draw()");
      assert.ok(await page.evaluate(sky) > 0);
      // a monster with several homes marks all of them and is listed at each; no area is without monsters
      const treant = await page.evaluate("(() => { const m = ALL.find((x) => DATA.names.en[x.index] === 'Treant'); select(m, true); const r = [m.spots.length, document.querySelectorAll('.area.focus').length, m.spots.every((s) => s.monsters.includes(m)), AREA_SPOTS.every((s) => s.monsters.length > 0)]; select(null); return r; })()");
      assert.deepEqual(treant, [9, 9, true, true]);
      // with only one of its areas explored, a monster is listed, but the rest is neither named nor counted
      const partly = await page.evaluate("(() => { const m = ALL.find((x) => DATA.names.en[x.index] === 'Treant'); current.scanned.delete(m.id); const fog = current.fog; current.fog = [...Array(1024).keys()].filter((i) => i !== spotByKey['area-28'].cells[0]); setTab('missing'); const row = document.querySelector(`#list button[data-index='${m.index}']`).innerText; const r = [row, /\\+\\d/.test(row)]; current.fog = fog; current.scanned.add(m.id); draw(); return r; })()");
      assert.match(partly[0], /more areas not discovered yet/);
      assert.equal(partly[1], false);
      assert.match(await page.evaluate("document.querySelector(`#list button[data-index='${ALL.find((x) => DATA.names.en[x.index] === 'Rosa Gigantia').index}']`).innerText"), /in wind/);
      // loot of the selected monster, and the search for an item from there
      await page.evaluate("select(ALL.find((m) => DATA.names.en[m.index] === 'Wolf'), true); setTab('all')");
      assert.match(await page.evaluate("$('loot').innerText.replace(/\\s+/g, ' ')"), /Drops ?\+10% ?Wolf Fang 25% never owned.*Steal ?Wolf Fang/);
      assert.equal(await page.evaluate("$('loot').querySelector('.fatal').title"), 'Green Fatal Strike');
      assert.equal(await page.evaluate("$('loot').querySelectorAll('.fatal').length"), 1); // the same for all drops
      const mixed = await page.evaluate("(() => { const m = ALL.find((x) => x.fatal && new Set(x.drops.map(bonusOf)).size > 1); const box = lootBox(m); return [box.querySelectorAll('b .fatal').length, box.querySelectorAll('button .fatal').length, m.drops.filter(bonusOf).length]; })()");
      assert.ok(mixed[0] === 0 && mixed[1] > 0 && mixed[1] === mixed[2], String(mixed));
      await page.evaluate("$('loot').querySelector('button').click()");
      const found = await page.evaluate("[$('search').value, [...document.querySelectorAll('#list .loot-hit')].map((e) => e.textContent), document.querySelectorAll('#list li > button').length, document.querySelectorAll('.marker.open').length]");
      assert.equal(found[0], 'Wolf Fang');
      assert.ok(found[1].length >= found[2] && found[1].every((t) => /^(Steal: )?Wolf Fang \d+%(\+\d+%)?$/.test(t)) && found[2] > 0 && found[3] > 0, String(found));
      assert.equal(await page.evaluate("document.querySelectorAll('.marker:not(.open)').length"), 0);
      assert.ok(await page.evaluate("document.documentElement.scrollHeight <= innerHeight")); // only the panel scrolls
      await page.evaluate("$('search').value = 'xyz'; $('search').oninput()");
      assert.match(await page.evaluate("$('list').innerText"), /No monster found/);
      assert.equal(await page.evaluate("getComputedStyle($('clear')).display !== 'none'"), true);
      await page.evaluate("$('clear').click()");
      assert.deepEqual(await page.evaluate("[$('search').value, hits, getComputedStyle($('clear')).display, document.activeElement.id]"), ['', null, 'none', 'search']);
      await page.evaluate("setTab('missing')");
      // the weather filter works on the list and the map
      await page.evaluate("$('weather').value = 'snow'; $('weather').onchange()");
      const snow = await page.evaluate("[$('info').querySelector('.big').textContent, document.querySelectorAll('.sky').length, [...document.querySelectorAll('.sky text')].every((e) => e.textContent.startsWith('❄')), document.querySelectorAll('#list button').length, document.querySelectorAll('#list .weather').length]");
      assert.match(snow[0], /of 7$/);
      assert.ok(snow[1] > 0 && snow[2] && snow[3] > 0 && snow[3] === snow[4], String(snow));
      await page.evaluate("$('weather').value = ''; $('weather').onchange()");
      await page.evaluate("current.story = 0; draw()");
      assert.equal(await page.evaluate(rows), named);
      await page.evaluate("$('only-giganto').click()");
      assert.match(await page.evaluate(text('info')), /of 11 /);
      await page.evaluate("$('only-giganto').click()");
    }
    await page.evaluate("$('show-undiscovered').click()");
    assert.equal(await page.evaluate(rows), expected.rows);
    assert.ok(await page.evaluate(shown) > 25);
    assert.equal(await page.evaluate(`${cados}.length`), 2);
    assert.ok(await page.evaluate(`${cados}.filter((e) => e.querySelector('text')).length`) <= 1);
    assert.equal(await page.evaluate("document.querySelectorAll('.tunnel').length"), 1);

    // the name gets most of the width of a row, with and without artwork
    const narrow = "[...document.querySelectorAll('#list li > button')].filter((b) => [...b.children].find((e) => e.querySelector('small')).clientWidth < b.clientWidth * 0.4 && b.clientWidth).length";
    for (const code of await page.evaluate('Object.keys(LANGS)')) {
      await page.evaluate(`setLanguage('${code}'); setTab('all')`);
      assert.equal(await page.evaluate(narrow), 0, `${file} ${code}: names are squeezed`);
      assert.equal(await page.evaluate("document.querySelectorAll('#list button').length"), expected.all, code);
      assert.deepEqual(await page.evaluate(problems), [], `${file} ${code}`);
    }
    await page.evaluate("setLanguage('en', true); setTab('missing'); document.querySelector('#list button').click(); $('prev').click()");
    assert.match(await page.evaluate(text('info')), /Save 1 /);

    await page.setFiles('#mapfile', [wrongArchive]);
    await page.waitFor("$('msg').textContent.startsWith('OTHER.svo')");
    if (archive && existsSync(archive)) {
      // all pages share the stored map if the browser gives local files one common storage
      await page.setFiles('#mapfile', [archive]);
      await page.waitFor("/loaded/.test($('mapstate').textContent)");
      assert.equal(await page.evaluate("$('artwork').children.length"), 6);
      assert.ok(await page.evaluate("portraits.startsWith('blob:')"));
      for (const code of await page.evaluate('Object.keys(LANGS)')) {
        await page.evaluate(`setLanguage('${code}')`);
        assert.deepEqual(await page.evaluate(problems), [], `${file} ${code} with artwork`);
        assert.equal(await page.evaluate(narrow), 0, `${file} ${code}: names are squeezed with artwork`);
      }
      await page.evaluate("setLanguage('en')");
      if (file.includes('monster')) {
        // a map stored by an older version comes without portraits: say so and offer the import again
        const state = "[$('mapbox').querySelector('b').textContent, $('mapstate').textContent, $('mapbtn').style.display]";
        assert.deepEqual((await page.evaluate(state)).filter((_, i) => i !== 1), ['Map and portraits', 'none']);
        await page.evaluate("mapStore('readwrite', (s) => s.put({ base: new Blob() }, 'layers'))");
        await page.reload();
        await page.waitFor("$('mapstate').textContent === 'map loaded, portraits missing' && $('mapbtn').style.display === ''");
        await page.setFiles('#mapfile', [archive]);
        await page.waitFor("portraits && /loaded/.test($('mapstate').textContent)");
      }
      await page.reload();
      await page.waitFor("$('mapstate').textContent === 'loaded'");
    }
    assert.deepEqual(page.errors, []);
    console.log(`ok  ${file}${archive ? ' (with UI.svo)' : ''}`);
  }
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  rmSync(folder, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
