// Dog Map Viewer: which field areas belong to Repede, which to Little Wolf, and which are still unmarked.
import { $, el, h, joined } from '../shared/dom.js';
import { formatPercent, lang, tr } from '../shared/i18n.js';
import { drawFog, fixedSize, LabelPlacer, onMap, placePosition, placeOfMap, PLACES, rememberedCheckbox, setView, textWidth, toMap, tunnel, unitsPerPixel, updateContinents, updateLayers } from '../shared/map-view.js';
import { current, draw, englishName, hiddenBox, locationName, named, progressBar, saveDetails, start, tab } from '../shared/app-shell.js';
import { cellsOf, isExplored } from '../shared/explored.js';
import { DATA } from '../shared/page-data.js';

const REPEDE = 1;
const STATES = ['unmarked', 'repede', 'wolf'];
const CHIPS = ['open', '', 'bad'];
const TOTAL = DATA.areas.length;
// The scenes of the quest, in the order of `dogScenes` in the save. `goal` is the share of areas that has to be marked,
// `label` the string ID of a more exact name.
const SCENES = [
  { place: 'capua-torim', goal: 0, start: true },
  { place: 'zaphias', label: 70468, goal: 0 },
  { place: null, goal: 0.5 },
  { place: 'dahngrest', goal: 0.5 },
  { place: 'aurnion', goal: 0.85 },
  { place: 'zaphias', label: 70468, goal: 0.95 },
];

const AREAS = DATA.areas; // sorted like the Field list in the game; `index` is the position in the save
const areaName = (a, code) => named(DATA.areaNames, a.menu - 1, code);
const areaEnglish = (a) => englishName(DATA.areaNames, a.menu - 1);
const byIndex = Object.fromEntries(AREAS.map((a) => [a.index, a]));
const shapes = {};
for (const a of AREAS) $('areas').append(shapes[a.index] = el('path', { d: a.path, class: 'area', 'fill-rule': 'evenodd', 'data-area': a.index }));

let selected = 0;
const missingAreas = () => (current ? AREAS.filter((a) => current.areas[a.index] !== REPEDE) : []);
const showsAll = () => $('show-undiscovered').checked;
// No spoilers: areas under the fog get no outline and no name unless they are wanted.
const cellsByIndex = Object.fromEntries(AREAS.map((a) => [a.index, cellsOf(a.path)]));
const isSpoiler = (a) => current?.areas[a.index] !== REPEDE && !isExplored(cellsByIndex[a.index], current);
const isNamed = (a) => showsAll() || !isSpoiler(a);
// A scene that was missed does not matter any more once a later one has been seen.
const nextScene = () => (current ? SCENES[current.dogScenes.lastIndexOf(true) + 1] : null);
const isDiscovered = (place) => !!current && current.discovered.has(place.id);

// On the field: the party's own coordinates. In a town or dungeon: that place. Otherwise: where the ship or Ba'ul is parked.
function partyPosition(save) {
  const map = save.map.toLowerCase();
  const field = save.position && toMap(save.position);
  if (/^(fld|field)/.test(map) && onMap(field)) return { at: field };
  const place = placeOfMap(map);
  const at = place && placePosition(place, save);
  if (at) return { at };
  const ship = save.ship && toMap(save.ship);
  return onMap(ship) ? { at: ship, approximate: true } : null;
}

function drawAreas() {
  const onlyMissing = $('only-missing').checked;
  for (const a of AREAS) {
    const state = current?.areas[a.index];
    const colored = current && !(onlyMissing && state === REPEDE);
    shapes[a.index].setAttribute('class', colored ? `area ${STATES[state]}` : 'area');
    shapes[a.index].style.display = isNamed(a) ? '' : 'none';
  }
}

// Party, ship, places and the numbers of missing areas. Earlier items get the better label positions.
function drawMarkers() {
  const overlay = $('overlay');
  const places = $('places');
  overlay.replaceChildren();
  places.replaceChildren();
  const labels = new LabelPlacer();
  const zoom = 1 / unitsPerPixel();
  const missing = missingAreas().filter(isNamed);
  const target = nextScene()?.place;
  for (const a of missing) labels.block(a.center, 11, 11);

  if (current) {
    const party = partyPosition(current);
    if (party) {
      labels.block(party.at, 10, 28, 10, 0);
      labels.block(party.at, -12, 26, 14 + textWidth(tr('party'), true), -10);
      overlay.append(el('g', { class: 'party', transform: fixedSize(party.at), 'data-party': party.approximate ? 'approximate' : 'exact' },
        el('path', { d: 'M0 0C-3-8-10-11-10-18A10 10 0 0 1 10-18C10-11 3-8 0 0Z' }), el('circle', { cx: 0, cy: -18, r: 4 }), el('text', { x: 13, y: -14 }, tr('party'))));
    }
    const ship = current.ship && toMap(current.ship);
    if (onMap(ship)) {
      labels.block(ship, 7, 7);
      const label = labels.place(ship, tr('ship'), false, 10);
      overlay.append(el('g', { class: 'ship', transform: fixedSize(ship) }, el('path', { d: 'M0-8L7 6L0 2L-7 6Z' }), ...(label ? [el('text', label, tr('ship'))] : [])));
    }
  }

  if ($('show-places').checked) {
    const visible = PLACES
      .map((place) => ({ place, at: placePosition(place, current), town: place.kind === 'town' }))
      .filter(({ place, at, town }) => at && (town || zoom > 0.6) && (isDiscovered(place) || showsAll() || place.key === target));
    for (const { place, at, town } of visible) {
      for (const p of place.second ? [at, place.second] : [at]) labels.block(p, town ? 4 : 3, town ? 4 : 3);
      if (place.second) places.append(tunnel(place));
    }
    for (const { place, at, town } of visible) {
      const name = named(DATA.placeNames.short, place.index);
      const label = zoom > (town ? 0.45 : 1.5) ? labels.place(at, name, town, 8) : null;
      const marker = (p, ...text) => el('g', { transform: fixedSize(p), 'data-place': place.index, class: `${place.kind}${isDiscovered(place) ? '' : ' undiscovered'}` },
        el('circle', { r: 9, fill: 'transparent' }), el('circle', { class: 'dot', r: town ? 4.5 : 3.5 }), ...text);
      places.append(marker(at, ...(place.key === target ? [el('circle', { class: 'target', r: 10 })] : []), ...(label ? [el('text', label, name)] : [])));
      if (place.second) places.append(marker(place.second));
    }
  }
  missing.forEach((a, i) => overlay.append(el('g', { class: 'pin', transform: fixedSize(a.center) },
    el('circle', { r: 11 }), el('text', { y: 4.5 }, tab === 'missing' ? i + 1 : a.menu))));
}

function drawMap() {
  drawFog(current);
  updateContinents(current, showsAll());
  drawAreas();
  updateLayers((location) => current?.discovered.has(location) || showsAll());
  drawMarkers();
}

// Where the quest goes on, without telling what happens there.
function questBox(marked) {
  const scene = nextScene();
  if (!scene) return h('div', { id: 'quest' }, h('b', {}, tr('done')));
  const needed = Math.max(0, Math.ceil(TOTAL * scene.goal) - marked);
  const hint = scene.start ? tr('start') : needed ? tr('need', { p: formatPercent(scene.goal), n: needed }) : tr('ready');
  const place = PLACES.find((p) => p.key === scene.place);
  const label = DATA.labels.ids.indexOf(scene.label);
  const name = !place ? tr('world') : label >= 0 ? named(DATA.labels.names, label) : named(DATA.placeNames.short, place.index);
  const content = [h('small', {}, tr('next')), h('b', {}, name), h('span', {}, hint)];
  if (!place) return h('div', { id: 'quest' }, ...content);
  return h('button', { id: 'quest', onclick: () => setView([place.x - 130, place.y - 104, 260]) }, ...content);
}

function drawPanel() {
  const count = [0, 0, 0];
  for (const a of AREAS) count[current.areas[a.index]]++;
  const [unmarked, repede, wolf] = count;
  const spoilers = missingAreas().filter(isSpoiler);
  const hiddenIn = (state) => spoilers.filter((a) => current.areas[a.index] === state).length;
  const colon = lang === 'fr' ? '\u00a0: ' : ': ';
  $('info').append(
    h('div', { className: 'big' }, tr('of', { n: repede, m: TOTAL })),
    h('div', {}, tr('own', { p: formatPercent(repede / TOTAL) })),
    progressBar([repede / TOTAL, 'good'], [(wolf - hiddenIn(2)) / TOTAL, 'bad'], [(unmarked - hiddenIn(0)) / TOTAL, 'open'], [spoilers.length / TOTAL, 'unknown']));
  if (repede === TOTAL) $('info').append(h('div', {}, tr('complete')));
  else $('info').append(h('div', {}, joined(`${tr('unmarked')}${colon}${unmarked}`, `${tr('wolf')}${colon}${wolf}`)));
  $('info').append(questBox(repede));
  hiddenBox(spoilers.length, tr('hiddenN', { n: spoilers.length }));
  const explored = Math.floor((1024 - current.fog.length) / 1.024) / 1000;
  const details = saveDetails(current);
  details.append(h('br'), tr('found', { n: PLACES.filter(isDiscovered).length, m: PLACES.length }), h('br'), tr('explored', { p: formatPercent(explored) }));
  $('info').append(details);

  $('tabs').children[0].textContent = `${tr('missing')} (${unmarked + wolf})`;
  const rows = (tab === 'missing' ? missingAreas() : AREAS).filter(isNamed);
  rows.forEach((a, i) => {
    const state = current.areas[a.index];
    const inList = tr('no', { n: a.menu });
    const button = h('button', { title: inList, onclick: () => select(a.index, true) },
      h('span', { className: 'number' }, tab === 'missing' ? i + 1 : a.menu),
      h('span', {}, areaName(a), h('small', {}, joined(areaEnglish(a), tab === 'missing' && inList))),
      h('span', { className: `chip ${CHIPS[state]}` }, tr(STATES[state])));
    button.dataset.index = a.index;
    $('list').append(h('li', {}, button));
  });
  if (!rows.length && !spoilers.length) $('list').append(h('li', { className: 'note' }, tr('none')));
  select(selected, false);
}

function select(index, zoom) {
  selected = index;
  $('selection').setAttribute('d', index ? byIndex[index].path : '');
  if (index && zoom) {
    const box = shapes[index].getBBox();
    const width = Math.max(220, box.width * 2.6, box.height * 3.2);
    setView([box.x + box.width / 2 - width / 2, box.y + box.height / 2 - width * 0.4, width]);
  }
  for (const b of document.querySelectorAll('#list button')) {
    const on = +b.dataset.index === index;
    b.classList.toggle('on', on);
    if (on && !zoom) b.scrollIntoView({ block: 'nearest' });
  }
}

function tooltip(target) {
  const marker = target.closest('[data-place],[data-party]');
  if (marker?.dataset.party) return [`${tr('party')}: ${locationName(current)}`, marker.dataset.party === 'approximate' ? tr('approx') : ''];
  if (marker) {
    const place = PLACES[marker.dataset.place];
    const names = DATA.placeNames.full;
    return [named(names, place.index), joined(englishName(names, place.index), place.x == null && tr('atSave'), current && !isDiscovered(place) && tr('notyet'))];
  }
  const area = byIndex[target.dataset.area];
  return area ? [areaName(area), joined(areaEnglish(area), current && tr(STATES[current.areas[area.index]]))] : null;
}

rememberedCheckbox('show-places', 'vesperia-places', drawMarkers);
for (const id of ['show-fog', 'only-missing']) rememberedCheckbox(id, null, drawMap);
rememberedCheckbox('show-undiscovered', null, () => {
  if (selected && !isNamed(byIndex[selected])) select(0);
  draw();
});
start({
  summary: (save) => `${save.areas.filter((state, i) => i && state === REPEDE).length}/${TOTAL}`,
  drawMap,
  drawPanel,
  tooltip,
  deselect: () => select(0),
  click: (target) => { if (current && !target.closest('[data-place],[data-party]')) select(+target.dataset.area || 0, false); },
});
