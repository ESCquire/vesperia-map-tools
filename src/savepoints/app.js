// Save Point Viewer: which of the save points counted by the "Back Up Plan" achievement have been used.
import { $, el, h, joined } from '../shared/dom.js';
import { formatPercent, tr } from '../shared/i18n.js';
import { drawFog, fixedSize, LabelPlacer, placePosition, PLACES, rememberedCheckbox, setView, tunnel, unitsPerPixel, updateContinents, updateLayers } from '../shared/map-view.js';
import { current, draw, englishName, hiddenBox, named, progressBar, saveDetails, setTab, start, tab } from '../shared/app-shell.js';
import { cellsOf, isExplored } from '../shared/explored.js';
import { statusOf } from './status.js';
import { DATA } from '../shared/page-data.js';

const POINTS = DATA.savePoints; // in story order; `index` is the position in the save
const TOTAL = POINTS.length;
const CHIPS = { used: '', open: 'open', later: 'open', missed: 'lost', maybe: 'lost' };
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
const status = (point) => statusOf(point, current, (key) => placeByKey[key].id);
const isLost = (point) => ['missed', 'maybe'].includes(status(point));
const isSpoiler = (point) => status(point) === 'later';
const isNamed = (point) => showsAll() || !isSpoiler(point);
const isWaiting = (point) => !isUsed(point) && !isLost(point) && isNamed(point);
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
      const missing = current ? points.filter(isWaiting).length : 0;
      const lost = !missing && !!current && points.some(isLost);
      return { place, at: points.length && isShown(place) ? positionOf(place.key) : null, missing, lost, radius: missing ? 11 : 6 };
    })
    .filter((m) => m.at)
    .sort((a, b) => b.missing - a.missing); // incomplete places get the better label positions
  for (const { place, at, radius } of markers) {
    labels.block(at, radius, radius);
    if (place.second) labels.block(place.second, 6, 6);
  }
  const drawn = markers.flatMap(({ place, at, missing, lost, radius }) => {
    const name = named(DATA.placeNames.short, place.index);
    const label = missing || zoom > 0.9 ? labels.place(at, name, true, radius + 4) : null;
    const marker = (p, r, ...text) => el('g', { class: `marker${missing ? ' open' : ''}${lost ? ' lost' : ''}${isDiscovered(place) ? '' : ' undiscovered'}${current ? '' : ' neutral'}`, transform: fixedSize(p), 'data-place': place.key },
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
  const lost = missing.filter(isLost);
  const open = missing.filter((p) => status(p) === 'open');
  const missable = spoilers.filter((p) => p.missable).length;
  $('info').append(
    h('div', { className: 'big' }, tr('of', { n: used, m: TOTAL })),
    h('div', {}, tr('own', { p: formatPercent(used / TOTAL) })),
    progressBar([used / TOTAL, 'good'], [open.length / TOTAL, 'open'], [lost.length / TOTAL, 'bad'], [spoilers.length / TOTAL, 'unknown']),
    h('div', {}, missing.length ? tr('left', { n: missing.length, m: missing.filter((p) => p.missable && !isLost(p)).length }) : tr('complete')),
    ...(lost.length ? [h('div', {}, tr('lostN', { n: lost.length }))] : []),
    saveDetails(current));
  $('tabs').children[0].textContent = `${tr('missing')} (${missing.length})`;

  const rows = tab === 'missing' ? missing : POINTS;
  hiddenBox(spoilers.length, tr('hiddenN', { n: spoilers.length }), missable && tr('hiddenMiss', { m: missable }));
  const row = (point) => {
    const state = status(point);
    const small = h('small', {}, joined(details(point), englishName(DATA.labels.names, point.label)));
    if (state === 'later' && point.cleared) small.append(' ', h('span', { className: 'missable' }, tr('afterFinal')));
    if (state === 'maybe') small.append(' ', h('span', { className: 'missable' }, tr('maybe')));
    else if (point.missable && state !== 'missed') small.append(' ', h('span', { className: 'missable' }, tr('missable')));
    const button = h('button', { onclick: () => select(point, true) },
      h('span', { className: 'number' }, isOnMap(point) ? '' : '–'),
      h('span', {}, title(point), small),
      h('span', { className: `chip ${CHIPS[state]}` }, tr({ used: 'used', missed: 'lost', maybe: 'lost' }[state] ?? 'unused')));
    if (!isOnMap(point)) button.title = tr('nomap');
    button.dataset.index = point.index;
    $('list').append(h('li', {}, button));
  };
  const shown = rows.filter(isNamed);
  if (tab === 'all') shown.forEach(row);
  else {
    // what can still be missed comes first, what is gone comes last
    const groups = [
      ['groupNow', shown.filter((p) => p.missable && status(p) === 'open')],
      ['groupOpen', shown.filter((p) => !p.missable && status(p) === 'open')],
      ['groupLater', shown.filter(isSpoiler)],
      ['groupLost', shown.filter(isLost)],
    ];
    for (const [key, points] of groups) {
      if (!points.length) continue;
      $('list').append(h('li', { className: `group ${key}` }, `${tr(key)} (${points.length})`));
      points.forEach(row);
    }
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
  const missing = current ? pointsAt(key).filter(isWaiting) : [];
  const lost = current ? pointsAt(key).filter(isLost) : [];
  const describe = (p) => (key === NECROPOLIS ? [title(p), details(p)].filter(Boolean).join(', ') : details(p) || title(p));
  if (!current) return [name, joined(...pointsAt(key).slice(0, 6).map(describe))];
  const text = missing.length ? `${tr('unused')}: ${joined(...missing.slice(0, 6).map(describe))}${missing.length > 6 ? ' …' : ''}` : tr('full');
  const gone = lost.length > 0 && `${tr('lost')}: ${joined(...lost.map(describe))}`;
  return [name, joined(!isDiscovered(placeByKey[key]) && tr('notyet'), (missing.length || !gone) && text, gone)];
}

function click(target) {
  if (!current) return;
  const key = target.closest('[data-place]')?.dataset.place;
  const points = key ? pointsAt(key).filter(isNamed) : [];
  const point = points.find(isWaiting) ?? points.find((p) => !isUsed(p)) ?? points[0] ?? null;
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
