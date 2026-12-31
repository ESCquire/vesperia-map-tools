// Everything around the map that both pages share: loading saves, switching between them, tabs and language.
import { $, h, joined } from './dom.js';
import { formatDate, lang, LANGS, preferredLanguage, remember, setLang, tr, trCode } from './i18n.js';
import { drawContinents, importArtwork, initMap, onRedraw, placeOfMap, PLACES, refreshArtworkStatus } from './map-view.js';
import { DATA } from './page-data.js';
import { parseSave } from './save-parser.js';

export let saves = [];
export let current = null;
export let tab = 'missing';
let page;

// Names from the game in the current language, falling back to English.
export const named = (names, index, code = lang) => names[code][index] || names.en[index];
// The English name as a second line, unless it would only repeat the first one.
export const englishName = (names, index) => (lang === 'en' || named(names, index) === names.en[index] ? '' : names.en[index]);

// The name shown in the save menu. The save holds a string ID: 70xxx is the text for a single map, 330xxx a place or
// field area with 8 IDs each. Only the texts that are needed are included, the current map serves as fallback.
export function locationName(save) {
  const id = +save.location;
  const { ids, aliases, names } = DATA.labels;
  const label = ids.indexOf(aliases[id] ?? id);
  if (label >= 0) return named(names, label);
  const group = (n) => Math.floor(n / 8);
  const area = group(id) - group(330384); // the first field area
  if (area >= 0 && area < DATA.areaNames.en.length) return named(DATA.areaNames, area);
  const place = PLACES.find((p) => group(p.nameId) === group(id)) ?? placeOfMap(save.map);
  return place ? named(DATA.placeNames.full, place.index) : '';
}

export const saveLabel = (save) => (save.slot ? tr('save', { n: save.slot }) : save.file);
export function saveDetails(save) {
  const hours = Math.floor(save.seconds / 3600);
  const minutes = String(Math.floor(save.seconds / 60) % 60).padStart(2, '0');
  return h('div', { className: 'dim' },
    joined(saveLabel(save), formatDate(save.time), `${hours}:${minutes} h`, tr('level', { n: save.level })), h('br'), locationName(save));
}
export const progressBar = (...parts) => h('div', { id: 'bar' }, ...parts.map(([share, color]) => h('i', { style: `width:${share * 100}%;background:var(--${color})` })));

// Tells how much the list leaves out to avoid spoilers, with a button to show it.
export function hiddenBox(count, text, details) {
  $('hidden').hidden = !count;
  if (!count) return;
  const shown = $('show-undiscovered').checked;
  const button = h('button', { onclick: () => $('show-undiscovered').click() }, tr(shown ? 'hide' : 'show'));
  $('hidden').replaceChildren(h('div', {}, h('b', {}, shown ? tr('shownToo') : text), ...(details && !shown ? [h('small', { className: 'missable' }, details)] : [])), button);
}

function fillSaveList() {
  $('saves').replaceChildren(...saves.map((s, i) => h('option', { value: i }, joined(saveLabel(s), formatDate(s.time), page.summary(s)))));
}
export function show(index) {
  current = saves[index];
  $('saves').value = index;
  $('prev').disabled = index <= 0;
  $('next').disabled = index >= saves.length - 1;
  draw();
}
export async function load(files) {
  const good = [];
  const bad = [];
  for (const file of files) {
    try {
      const save = parseSave(await file.arrayBuffer());
      const match = file.name.match(/TLSaveData\d+_(\d+)/i);
      good.push({ ...save, file: file.name, slot: match ? +match[1] + 1 : 0 });
    } catch (e) {
      bad.push(`${file.name}: ${tr(e.message)}`);
    }
  }
  $('msg').textContent = !bad.length ? '' : bad.length > 4 ? [tr('skipN', { n: bad.length }), ...bad.slice(0, 3)].join('\n') : [tr('skip'), ...bad].join('\n');
  if (!good.length) return;
  saves = good.sort((a, b) => a.time - b.time);
  page.deselect();
  fillSaveList();
  show(saves.length - 1);
}

export function draw() {
  $('tip').style.display = 'none';
  $('hint').style.display = current ? 'none' : '';
  $('drop').classList.toggle('compact', !!current);
  $('pick').style.display = saves.length > 1 ? 'flex' : 'none';
  $('tabs').style.display = current ? 'flex' : 'none';
  $('info').replaceChildren();
  $('hidden').hidden = true;
  $('list').replaceChildren();
  $('empty').hidden = !!current || $('show-undiscovered').checked;
  page.drawMap();
  if (current) page.drawPanel();
}
export function setTab(name) {
  tab = name;
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.tab === name);
  draw();
}

export function setLanguage(code, keep) {
  setLang(code);
  if (keep) remember('vesperia-language', code);
  document.documentElement.lang = code;
  $('lang').value = code;
  for (const e of document.querySelectorAll('[data-text]')) e.textContent = tr(e.dataset.text);
  for (const e of document.querySelectorAll('[data-label]')) e.setAttribute('aria-label', tr(e.dataset.label));
  $('naming').replaceChildren(...trCode('naming', { a: 'TLSaveData0_00' }));
  $('maphint').replaceChildren(...trCode('arthint', { f: 'Data64\\UI.svo' }));
  $('msg').textContent = '';
  drawContinents();
  refreshArtworkStatus();
  if (saves.length) { fillSaveList(); $('saves').value = saves.indexOf(current); }
  draw();
}

/* page: { summary(save), drawMap(), drawPanel(), deselect(), tooltip(target), click(target) } */
export function start(pageHooks) {
  page = pageHooks;
  $('file').onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) load(files); };
  addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('over'); });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('over'); });
  addEventListener('drop', (e) => {
    e.preventDefault();
    document.body.classList.remove('over');
    const files = [...e.dataTransfer.files];
    const isArchive = (f) => /\.svo$/i.test(f.name);
    const archive = files.find(isArchive);
    const rest = files.filter((f) => !isArchive(f));
    if (archive) importArtwork(archive);
    if (rest.length) load(rest);
  });
  $('saves').onchange = (e) => show(+e.target.value);
  $('prev').onclick = () => show(saves.indexOf(current) - 1);
  $('next').onclick = () => show(saves.indexOf(current) + 1);
  for (const b of $('tabs').children) b.onclick = () => setTab(b.dataset.tab);

  $('lang').append(...Object.keys(LANGS).map((code) => h('option', { value: code, lang: code }, LANGS[code][0])));
  $('lang').onchange = (e) => setLanguage(e.target.value, true);
  onRedraw(page.drawMap);
  initMap({ tooltip: page.tooltip, click: page.click, reset: page.deselect });
  setLanguage(preferredLanguage());
}
