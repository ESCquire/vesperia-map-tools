// Save Point Viewer: which of the save points counted by the "Back Up Plan" achievement have been used.
import { $, el, h, joined } from '../shared/dom.js';
import { formatPercent, tr } from '../shared/i18n.js';
import { fixedSize, LabelPlacer, placePosition, PLACES, setView, unitsPerPixel, updateLayers } from '../shared/map-view.js';
import { current, englishName, named, progressBar, saveDetails, setTab, start, tab } from '../shared/app-shell.js';
import { DATA } from '../shared/page-data.js';

const POINTS = DATA.savePoints; // in story order; `index` is the position in the save
const TOTAL = POINTS.length;
const NECROPOLIS = 'necropolis';
const placeByKey = Object.fromEntries(PLACES.map((p) => [p.key, p]));
for (const path of DATA.outlines) $('areas').append(el('path', { d: path, class: 'area', 'fill-rule': 'evenodd' }));

let selected = null; // a save point
const isUsed = (point) => !!current?.savePoints[point.index];
const missingPoints = () => (current ? POINTS.filter((p) => !isUsed(p)) : []);
const positionOf = (key) => placePosition(placeByKey[key], current);
const isOnMap = (point) => point.places.some(positionOf);
const pointsAt = (key) => POINTS.filter((p) => p.places.includes(key));

const title = (point) => named(DATA.labels.names, point.label);
function details(point) {
  if (!point.detail) return '';
  const [key, n] = point.detail.split(':');
  return tr(key, { n, k: key === 'altar' ? named(DATA.placeNames.full, placeByKey[point.places[0]].index) : '' });
}

function drawMap() {
  $('overlay').replaceChildren();
  updateLayers((location) => !current || current.discovered.has(location));
  if (!current) return;
  const labels = new LabelPlacer();
  const zoom = 1 / unitsPerPixel();
  const markers = PLACES
    .map((place) => {
      const points = pointsAt(place.key);
      const missing = points.filter((p) => !isUsed(p)).length;
      return { place, at: points.length ? positionOf(place.key) : null, missing, radius: missing ? 11 : 6 };
    })
    .filter((m) => m.at)
    .sort((a, b) => b.missing - a.missing); // incomplete places get the better label positions
  for (const m of markers) labels.block(m.at, m.radius, m.radius);
  const drawn = markers.map(({ place, at, missing, radius }) => {
    const name = named(DATA.placeNames.short, place.index);
    const label = missing || zoom > 0.9 ? labels.place(at, name, true, radius + 4) : null;
    return el('g', { class: `marker${missing ? ' open' : ''}`, transform: fixedSize(at), 'data-place': place.key },
      ...(selected?.places.includes(place.key) ? [el('circle', { class: 'ring', r: radius + 5 })] : []),
      el('circle', { class: 'dot', r: radius }),
      ...(missing ? [el('text', { class: 'count', y: 4.3 }, missing)] : []),
      ...(label ? [el('text', label, name)] : []));
  });
  $('overlay').append(...drawn.reverse());
}

function drawPanel() {
  const missing = missingPoints();
  const used = TOTAL - missing.length;
  $('info').append(
    h('div', { className: 'big' }, tr('of', { n: used, m: TOTAL })),
    h('div', {}, tr('own', { p: formatPercent(used / TOTAL) })),
    progressBar([used / TOTAL, 'good'], [missing.length / TOTAL, 'open']),
    h('div', {}, missing.length ? tr('left', { n: missing.length, m: missing.filter((p) => p.missable).length }) : tr('complete')),
    saveDetails(current));
  $('tabs').children[0].textContent = `${tr('missing')} (${missing.length})`;

  for (const point of tab === 'missing' ? missing : POINTS) {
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
  const spots = point ? point.places.map(positionOf).filter(Boolean) : [];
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
  const missing = pointsAt(key).filter((p) => !isUsed(p));
  const describe = (p) => (key === NECROPOLIS ? [title(p), details(p)].filter(Boolean).join(', ') : details(p) || title(p));
  const text = missing.length ? `${tr('unused')}: ${joined(...missing.slice(0, 6).map(describe))}${missing.length > 6 ? ' …' : ''}` : tr('full');
  return [named(DATA.placeNames.full, placeByKey[key].index), text];
}

function click(target) {
  if (!current) return;
  const key = target.closest('[data-place]')?.dataset.place;
  const points = key ? pointsAt(key) : [];
  const point = points.find((p) => !isUsed(p)) ?? points[0] ?? null;
  if (point && tab === 'missing' && isUsed(point)) setTab('all');
  select(point, false);
}

start({
  summary: (save) => `${save.savePoints.filter(Boolean).length}/${TOTAL}`,
  drawMap,
  drawPanel,
  tooltip,
  click,
  deselect: () => select(null),
});
