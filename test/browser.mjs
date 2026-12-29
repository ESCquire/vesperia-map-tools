// End-to-end test in a headless Edge or Chrome: npm run test:browser
// Optional: VESPERIA_DIR (game folder) also tests the import of the real UI.svo.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './browser-driver.mjs';
import { fakeSave } from './fake-save.mjs';

const folder = mkdtempSync(join(tmpdir(), 'vesperia-saves-'));
const put = (name, data) => { const path = join(folder, name); writeFileSync(path, data); return path; };
const everyArea = (state) => Object.fromEntries([...Array(75).keys()].map((i) => [i + 1, state]));
const files = [
  put('TLSaveData0_00', fakeSave({ time: 1700000000, unexplored: [0, 1, 2] })),
  put('TLSaveData0_11', fakeSave({ time: 1700003600, areas: { ...everyArea(1), 10: 0, 20: 0, 30: 2 }, savePoints: [...Array(50).keys()], discovered: [1, 3, 8] })),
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
  ]) {
    const page = await browser.openPage(file);
    await page.bringToFront();
    await page.evaluate("setLanguage('en')");

    await page.setFiles('#file', files);
    await page.waitFor('saves.length === 2');
    assert.match(await page.evaluate("$('msg').textContent"), /notes\.txt: not a save file/);
    assert.ok((await page.evaluate(text('info'))).startsWith(expected.big), await page.evaluate(text('info')));
    assert.match(await page.evaluate(text('info')), /Save 12 .* 2:05 h · Level 42/);
    assert.equal(await page.evaluate("document.querySelectorAll('#list button').length"), expected.rows);

    for (const code of await page.evaluate('Object.keys(LANGS)')) {
      await page.evaluate(`setLanguage('${code}'); setTab('all')`);
      assert.equal(await page.evaluate("document.querySelectorAll('#list button').length"), expected.all, code);
      assert.deepEqual(await page.evaluate(problems), [], `${file} ${code}`);
    }
    await page.evaluate("setLanguage('en', true); setTab('missing'); document.querySelector('#list button').click(); $('prev').click()");
    assert.match(await page.evaluate(text('info')), /Save 1 /);

    await page.setFiles('#mapfile', [wrongArchive]);
    await page.waitFor("$('msg').textContent.startsWith('OTHER.svo')");
    if (archive && existsSync(archive)) {
      // both pages share the stored map if the browser gives local files one common storage
      await page.setFiles('#mapfile', [archive]);
      await page.waitFor("/loaded/.test($('mapstate').textContent)");
      assert.equal(await page.evaluate("$('artwork').children.length"), 6);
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
