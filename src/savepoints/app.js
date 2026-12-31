// Save Point Viewer: which of the save points counted by the "Back Up Plan" achievement have been used.
import { $, el, h, joined } from '../shared/dom.js';
import { formatPercent, tr } from '../shared/i18n.js';
import { drawFog, fixedSize, LabelPlacer, placePosition, PLACES, rememberedCheckbox, setView, tunnel, unitsPerPixel, updateContinents, updateLayers } from '../shared/map-view.js';
import { current, draw, englishName, hiddenBox, named, progressBar, saveDetails, setTab, start, tab } from '../shared/app-shell.js';
import { cellsOf, isExplored } from '../shared/explored.js';
import { DATA } from '../shared/page-data.js';

const POINTS = DATA.savePoints; // in story order; `index` is the position in the save
const TOTAL = POINTS.length;
const NECROPOLIS = 'necropolis';
const placeByKey = Object.fromEntries(PLACES.map((p) => [p.key, p]));
const outlines = DATA.outlines.map((path) => ({ cells: cellsOf(path), shape: el('path', { d: path, class: 'area', 'fill-rule': 'evenodd' }) }));
$('areas').append(...outlines.map((o) => o.shape));

let selected = null; // a save point
const isUsed = (point) => !!current?.savePoints[point.index];
const missingPoints = () => (current ? POINTS.filter((p) => !isUsed(p)) : []);
const positionOf = (key) => placePosition(placeByKey[key], current);
const isOnMap = (point) => point.places.some(positionOf);
const isDiscovered = (place) => !!current?.discovered.has(place.id);
// No spoilers: undiscovered places and their save points stay hidden unless they are wanted.
const showsAll = () => $('show-undiscovered').checked;
const isShown = (place) => isDiscovered(place) || showsAll();
// The other save points are on the Fiertia. The game never marks it as discovered, but it takes you to the ghost ship.
const AFTER_FIERTIA = placeByKey['ghost-ship'];
const isSpoiler = (point) => !isUsed(point) && !(point.places.length ? point.places.map((key) => placeByKey[key]) : [AFTER_FIERTIA]).some(isDiscovered);
const isNamed = (point) => showsAll() || !isSpoiler(point);
const pointsAt = (key) => POINTS.filter((p) => p.places.includes(key));

const title = (point) => named(DATA.labels.names, point.label);
function details(point) {
  if (!point.detail) return '';
  const [key, n] = point.detail.split(':');
  return tr(key, { n, k: key === 'altar' ? named(DATA.placeNames.full, placeByKey[point.places[0]].index) : '' });
}

function drawMap() {
  $('overlay').replaceChildren();
  drawFog(current);
  updateContinents(current, showsAll());
  for (const { cells, shape } of outlines) shape.style.display = showsAll() || isExplored(cells, current) ? '' : 'none';
  updateLayers((location) => current?.discovered.has(location) || showsAll());
  const labels = new LabelPlacer();
  const zoom = 1 / unitsPerPixel();
  const markers = PLACES
    .map((place) => {
      const points = pointsAt(place.key);
      const missing = current ? points.filter((p) => !isUsed(p)).length : 0;
      return { place, at: points.length && isShown(place) ? positionOf(place.key) : null, missing, radius: missing ? 11 : 6 };
    })
    .filter((m) => m.at)
    .sort((a, b) => b.missing - a.missing); // incomplete places get the better label positions
  for (const { place, at, radius } of markers) {
    labels.block(at, radius, radius);
    if (place.second) labels.block(place.second, 6, 6);
  }
  const drawn = markers.flatMap(({ place, at, missing, radius }) => {
    const name = named(DATA.placeNames.short, place.index);
    const label = missing || zoom > 0.9 ? labels.place(at, name, true, radius + 4) : null;
    const marker = (p, r, ...text) => el('g', { class: `marker${missing ? ' open' : ''}${isDiscovered(place) ? '' : ' undiscovered'}${current ? '' : ' neutral'}`, transform: fixedSize(p), 'data-place': place.key },
      ...(selected?.places.includes(place.key) ? [el('circle', { class: 'ring', r: r + 5 })] : []),
      el('circle', { class: 'dot', r }), ...text);
    const main = marker(at, radius,
      ...(missing ? [el('text', { class: 'count', y: 4.3 }, missing)] : []),
      ...(label ? [el('text', label, name)] : []));
    return place.second ? [main, marker(place.second, 6), tunnel(place)] : [main]; // the number is only shown once
  });
  $('overlay').append(...drawn.reverse());
}

function drawPanel() {
  const missing = missingPoints();
  const used = TOTAL - missing.length;
  const spoilers = missing.filter(isSpoiler);
  const missable = spoilers.filter((p) => p.missable).length;
  $('info').append(
    h('div', { className: 'big' }, tr('of', { n: used, m: TOTAL })),
    h('div', {}, tr('own', { p: formatPercent(used / TOTAL) })),
    progressBar([used / TOTAL, 'good'], [(missing.length - spoilers.length) / TOTAL, 'open'], [spoilers.length / TOTAL, 'unknown']),
    h('div', {}, missing.length ? tr('left', { n: missing.length, m: missing.filter((p) => p.missable).length }) : tr('complete')),
    saveDetails(current));
  $('tabs').children[0].textContent = `${tr('missing')} (${missing.length})`;

  const rows = tab === 'missing' ? missing : POINTS;
  hiddenBox(spoilers.length, tr('hiddenN', { n: spoilers.length }), missable && tr('hiddenMiss', { m: missable }));
  for (const point of rows.filter(isNamed)) {
    const small = h('small', {}, joined(details(point), englishName(DATA.labels.names, point.label)));
    if (point.missable) small.append(' ', h('span', { className: 'missable' }, tr('missable')));
    const button = h('button', { onclick: () => select(point, true) },
      h('span', { className: 'number' }, isOnMap(point) ? '' : '–'),
      h('span', {}, title(point), small),
      h('span', { className: `chip ${isUsed(point) ? '' : 'open'}` }, tr(isUsed(point) ? 'used' : 'unused')));
    if (!isOnMap(point)) button.title = tr('nomap');
    button.dataset.index = point.index;
    $('list').append(h('li', {}, button));
  }
  if (tab === 'missing' && !missing.length) $('list').append(h('li', { className: 'note' }, tr('none')));
  $('list').append(h('li', { className: 'note' }, tr('about')));
  select(selected, false);
}

function select(point, zoom) {
  selected = point;
  const spots = point ? point.places.filter((key) => isShown(placeByKey[key])).map(positionOf).filter(Boolean) : [];
  if (zoom && spots.length === 1) setView([spots[0][0] - 130, spots[0][1] - 104, 260]);
  else if (zoom && spots.length) setView([0, 0, 1000]);
  drawMap();
  for (const b of document.querySelectorAll('#list button')) {
    const on = !!point && +b.dataset.index === point.index;
    b.classList.toggle('on', on);
    if (on && !zoom) b.scrollIntoView({ block: 'nearest' });
  }
}

function tooltip(target) {
  const key = target.closest('[data-place]')?.dataset.place;
  if (!key) return null;
  const name = named(DATA.placeNames.full, placeByKey[key].index);
  const missing = pointsAt(key).filter((p) => !isUsed(p));
  const describe = (p) => (key === NECROPOLIS ? [title(p), details(p)].filter(Boolean).join(', ') : details(p) || title(p));
  if (!current) return [name, joined(...pointsAt(key).slice(0, 6).map(describe))];
  const text = missing.length ? `${tr('unused')}: ${joined(...missing.slice(0, 6).map(describe))}${missing.length > 6 ? ' …' : ''}` : tr('full');
  return [name, joined(!isDiscovered(placeByKey[key]) && tr('notyet'), text)];
}

function click(target) {
  if (!current) return;
  const key = target.closest('[data-place]')?.dataset.place;
  const points = key ? pointsAt(key) : [];
  const point = points.find((p) => !isUsed(p)) ?? points[0] ?? null;
  if (point && tab === 'missing' && isUsed(point)) setTab('all');
  select(point, false);
}

rememberedCheckbox('show-fog', null, drawMap);
rememberedCheckbox('show-undiscovered', null, () => {
  if (selected && !isNamed(selected)) selected = null;
  draw();
});
start({
  summary: (save) => `${save.savePoints.filter(Boolean).length}/${TOTAL}`,
  drawMap,
  drawPanel,
  tooltip,
  click,
  deselect: () => select(null),
});
