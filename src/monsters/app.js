// Monster Book Viewer: which monsters still have to be examined for the "Monster Nerd" achievement, and where they live.
import { $, el, h, joined } from '../shared/dom.js';
import { formatPercent, tr } from '../shared/i18n.js';
import { drawFog, fixedSize, LabelPlacer, placePosition, PLACES, portraits, rememberedCheckbox, setView, tunnel, unitsPerPixel, updateContinents, updateLayers } from '../shared/map-view.js';
import { current, draw, englishName, hiddenBox, named, progressBar, saveDetails, setTab, start, tab } from '../shared/app-shell.js';
import { cellsOf, isExplored } from '../shared/explored.js';
import { PORTRAIT_SIZE, portraitAt, SHEET_SIZE } from '../shared/portraits.js';
import { isMissable, isSecret, statusOf } from './status.js';
import { DATA } from '../shared/page-data.js';

const CHIPS = { scanned: '', seen: 'open', unseen: 'unseen', missed: 'bad', maybe: 'bad' };
const NAM_COBANDA = 9; // location ID
const WEATHER = { sun: '☀', rain: '☂', snow: '❄', wind: '≋', night: '☾', clouds: '☁' };
const glyph = (weather) => `${WEATHER[weather]}\ufe0e`; // as text, not as a colored emoji
const FIRST_AREA = 41; // location ID minus this is the index of a field area

// ---- where monsters live: spots on the map are places or field areas ----
const AREA_SPOTS = DATA.areas.map((area) => ({ key: `area-${area.index}`, area, cells: cellsOf(area.path), shape: el('path', { d: area.path, class: 'area', 'fill-rule': 'evenodd', 'data-spot': `area-${area.index}` }) }));
const PLACE_SPOTS = PLACES.map((place) => ({ key: place.key, place }));
$('areas').append(...AREA_SPOTS.map((s) => s.shape));
// One location of the book: usually one spot, but the Sunken Grotto can be entered from four.
function locationOf(id) {
  const site = DATA.sites.findIndex((s) => s.id === id);
  if (site >= 0) return { id, site, spots: PLACE_SPOTS.filter((s) => DATA.sites[site].places.includes(s.key)) };
  const spot = PLACE_SPOTS.find((s) => s.place.id === id) ?? AREA_SPOTS.find((s) => s.area.index === id - FIRST_AREA);
  return { id, spots: [spot] };
}
const locations = new Map([...new Set(DATA.monsters.flatMap((m) => [m.at, ...(m.also ?? [])]))].map((id) => [id, locationOf(id)]));
const orderOf = ({ spots: [{ place, area }] }) => (place ? place.index : PLACES.length + area.menu);
const ALL = DATA.monsters
  .map((monster, index) => {
    const homes = [monster.at, ...(monster.also ?? [])].map((id) => locations.get(id)); // the first one is named in the book
    return { ...monster, index, homes, spots: [...new Set(homes.flatMap((l) => l.spots))] };
  })
  .sort((a, b) => orderOf(a.homes[0]) - orderOf(b.homes[0]) || a.level - b.level);
const SPOTS = [...PLACE_SPOTS, ...AREA_SPOTS].map((spot) => Object.assign(spot, { monsters: ALL.filter((m) => m.spots.includes(spot)) }));
const spotByKey = Object.fromEntries(SPOTS.map((s) => [s.key, s]));

// Some fights have several entries with the same name at the same place, each one has to be examined: "Zagi (1)", "Zagi (2)".
const twins = (m) => DATA.monsters.map((other, index) => ({ other, index })).filter(({ other, index }) => other.at === m.at && DATA.names.en[index] === DATA.names.en[m.index]);
for (const m of ALL) {
  const all = twins(m);
  m.number = all.length > 1 ? ` (${all.findIndex(({ index }) => index === m.index) + 1})` : '';
}
const monsterName = (m) => named(DATA.names, m.index) + m.number;

let selected = null; // a monster
let focus = null; // a spot, the list then only shows its monsters
const showsAll = () => $('show-undiscovered').checked;
const isWanted = (m) => (!$('only-giganto').checked || !!m.giganto) && (!$('weather').value || m.weather === $('weather').value);
const isKnownSpot = (spot) => (spot.area ? isExplored(spot.cells, current) : !!current?.discovered.has(spot.place.id));
const isKnown = ({ id, site, spots }) => (site == null ? isKnownSpot(spots[0]) : !!current?.discovered.has(id));
const status = (m) => statusOf(m, current);
const isSpoiler = (m) => isSecret(m, current, m.homes.some(isKnown));
const isNamed = (m) => showsAll() || !isSpoiler(m);
const isMissing = (m) => status(m) !== 'scanned';
const isLost = (m) => ['missed', 'maybe'].includes(status(m));
const openAt = (spot) => (current ? spot.monsters.filter((m) => isWanted(m) && isMissing(m) && !isLost(m) && isNamed(m)) : []);
const lostAt = (spot) => (current ? spot.monsters.filter((m) => isWanted(m) && isLost(m) && isNamed(m)) : []);
// what the missing monsters of a spot need, in a fixed order
const weatherAt = (spot) => Object.keys(WEATHER).filter((w) => openAt(spot).some((m) => m.weather === w));
const positionOf = (spot) => (spot.area ? spot.area.center : placePosition(spot.place, current));

const spotName = (spot, names = DATA.placeNames.short) => (spot.area ? named(DATA.areaNames, spot.area.menu - 1) : named(names, spot.place.index));
const locationTitle = ({ site, spots }) => (site == null ? spotName(spots[0]) : named(DATA.siteNames, site));
// "Swendle Island +2": one location that may be named, and how many more there are
function homeText(m) {
  const shown = showsAll() ? m.homes : m.homes.filter(isKnown);
  return shown.length ? `${locationTitle(shown[0])}${shown.length > 1 ? ` +${shown.length - 1}` : ''}` : '';
}
const portrait = (m) => {
  const [x, y] = portraitAt(m.icon);
  const e = h('span', { className: `portrait${current && !current.seen.has(m.id) && isMissing(m) ? ' unseen' : ''}` });
  e.style.setProperty('--x', x);
  e.style.setProperty('--y', y);
  return e;
};

// The selected monster above the spots where it lives
function pinned(at, monster, SIZE) {
  const [x, y] = portraitAt(monster.icon);
  return el('g', { class: 'pinned', transform: fixedSize(at) },
    el('path', { d: 'M-8-20L8-20L0-10Z' }),
    el('rect', { x: -SIZE / 2 - 2, y: -SIZE - 22, width: SIZE + 4, height: SIZE + 4, rx: 7 }),
    el('svg', { x: -SIZE / 2, y: -SIZE - 20, width: SIZE, height: SIZE, viewBox: `${x} ${y} ${PORTRAIT_SIZE} ${PORTRAIT_SIZE}` },
      el('image', { href: portraits, width: SHEET_SIZE, height: SHEET_SIZE })));
}

function drawMap() {
  for (const o of $('weather').options) o.textContent = o.value ? `${glyph(o.value)} ${tr(o.value)}` : tr('anyWeather');
  $('overlay').replaceChildren();
  drawFog(current);
  updateContinents(current, showsAll());
  updateLayers((location) => current?.discovered.has(location) || showsAll());
  const labels = new LabelPlacer();
  const zoom = 1 / unitsPerPixel();
  const isShown = (spot) => isKnownSpot(spot) || showsAll();
  for (const spot of AREA_SPOTS) {
    spot.shape.style.display = isShown(spot) ? '' : 'none';
    const state = !current ? '' : openAt(spot).length ? ' open' : lostAt(spot).length ? ' lost' : spot.monsters.some(isWanted) ? ' done' : '';
    spot.shape.setAttribute('class', `area${state}${spot === focus || selected?.spots.includes(spot) ? ' focus' : ''}`);
  }
  const markers = SPOTS
    .map((spot) => ({ spot, at: spot.monsters.some(isWanted) && isShown(spot) ? positionOf(spot) : null, open: openAt(spot).length }))
    .filter((m) => m.at && (m.spot.place || m.open)) // areas without anything to do need no marker
    .map((m) => ({ ...m, radius: m.open ? (m.spot.place ? 12 : 9) : 6 }))
    .sort((a, b) => !!b.spot.place - !!a.spot.place || b.open - a.open); // earlier ones get the better label positions
  for (const { spot, at, radius } of markers) {
    labels.block(at, radius, radius);
    if (spot.place?.second) labels.block(spot.place.second, 6, 6);
  }
  const drawn = markers.flatMap(({ spot, at, open, radius }) => {
    const { place } = spot;
    const name = spotName(spot);
    const label = zoom > (place ? (open ? 0 : 0.9) : 1.8) ? labels.place(at, name, true, radius + 4) : null;
    const marked = spot === focus || selected?.spots.includes(spot);
    const marker = (p, r, ...text) => el('g', { class: `marker${open ? ' open' : lostAt(spot).length ? ' lost' : ''}${isKnownSpot(spot) ? '' : ' undiscovered'}${current ? '' : ' neutral'}`, transform: fixedSize(p), [place ? 'data-place' : 'data-spot']: spot.key },
      ...(marked ? [el('circle', { class: 'ring', r: r + 5 })] : []),
      el('circle', { class: 'dot', r }), ...text);
    const main = marker(at, radius,
      ...(open ? [el('text', { class: 'count', y: 4 }, open)] : []),
      ...weatherAt(spot).map((w, i) => el('g', { class: `sky ${w}`, transform: `translate(${radius - 1 + i * 13} ${-radius - 1})` }, el('circle', { r: 7 }), el('text', { y: 3.5 }, glyph(w)))),
      ...(label ? [el('text', label, name)] : []));
    return place?.second ? [main, marker(place.second, 6), tunnel(place)] : [main]; // the number is only shown once
  });
  $('overlay').append(...drawn.reverse());
  if (selected && portraits) {
    const spots = selected.spots.filter(isShown).map(positionOf).filter(Boolean);
    $('overlay').append(...spots.map((at) => pinned(at, selected, spots.length > 3 ? 32 : 52)));
  }
}

function drawPanel() {
  const wanted = ALL.filter(isWanted);
  const missing = wanted.filter(isMissing);
  const spoilers = missing.filter(isSpoiler);
  const lost = missing.filter(isLost);
  const seen = missing.filter((m) => status(m) === 'seen');
  const unseen = missing.length - seen.length - lost.length;
  const total = wanted.length;
  const done = total - missing.length;
  $('info').append(
    h('div', { className: 'big' }, tr('of', { n: done, m: total })),
    h('div', {}, tr('own', { p: formatPercent(done / total) })),
    progressBar([done / total, 'good'], [seen.length / total, 'open'], [unseen / total, 'unknown'], [lost.length / total, 'bad']),
    h('div', { id: 'counts' }, ...[['good', 'scanned', done], ['open', 'seen', seen.length], ['unknown', 'unseen', unseen], ['bad', 'missed', lost.length]].map(([color, key, n]) => h('span', {}, h('i', { style: `background:var(--${color})` }), `${tr(key)}: ${n}`))),
    ...(missing.length ? [] : [h('div', {}, tr('complete'))]),
    saveDetails(current));
  if (focus) $('info').append(h('div', { id: 'focus' }, h('b', {}, spotName(focus, DATA.placeNames.full)), h('button', { onclick: () => setFocus(null) }, tr('everywhere'))));
  $('tabs').children[0].textContent = `${tr('missing')} (${missing.length})`;
  $('tabs').children[1].textContent = tr('all').replace(ALL.length, total);
  const missable = spoilers.filter((m) => isMissable(m) && !isLost(m)).length;
  hiddenBox(spoilers.length, tr('hiddenN', { n: spoilers.length }), missable && tr('hiddenMiss', { m: missable }));

  const row = (m) => {
    const state = status(m);
    const small = h('small', {}, joined(englishName(DATA.names, m.index), homeText(m), tr('level', { n: m.level })));
    if (m.weather && isMissing(m)) small.append(' ', h('span', { className: 'weather' }, `${glyph(m.weather)} ${tr(m.weather)}`));
    if (isMissing(m) && !isLost(m) && !showsAll() && !m.homes.every(isKnown)) small.append(' ', h('span', {}, `(${tr('moreAreas')})`));
    const hint = state === 'maybe' ? 'maybe' : isMissable(m) && !['scanned', 'missed'].includes(state) ? 'missable' : '';
    if (hint) small.append(' ', h('span', { className: 'missable' }, tr(hint)));
    // the isle itself is a late discovery
    if (m.rematch && state === 'seen' && (current.discovered.has(NAM_COBANDA) || showsAll())) small.append(' ', h('span', { className: 'rematch' }, tr('rematch')));
    const button = h('button', { onclick: () => select(m, true) },
      portrait(m),
      h('span', {}, monsterName(m), small),
      h('span', { className: `chip ${CHIPS[state]}` }, tr(state === 'maybe' ? 'missed' : state)));
    button.dataset.index = m.index;
    $('list').append(h('li', {}, button));
  };
  const rows = (tab === 'missing' ? missing : wanted).filter((m) => isNamed(m) && (!focus || focus.monsters.includes(m)));
  if (tab === 'all') rows.forEach(row);
  else {
    // what can still be missed comes first, what is gone comes last
    const groupOf = (m) => (isLost(m) ? 'groupLost' : isMissable(m) ? 'groupNow' : status(m) === 'seen' ? 'groupSeen' : 'groupNew');
    for (const key of ['groupNow', 'groupSeen', 'groupNew', 'groupLost']) {
      const group = rows.filter((m) => groupOf(m) === key);
      if (key === 'groupNow') group.sort((a, b) => (a.until ?? Infinity) - (b.until ?? Infinity) || 0); // what is gone first
      if (!group.length) continue;
      $('list').append(h('li', { className: `group ${key}` }, `${tr(key)} (${group.length})`));
      if (key === 'groupLost') $('list').append(h('li', { className: 'note' }, tr('lostHelp')));
      group.forEach(row);
    }
  }
  if (tab === 'missing' && !rows.length && (focus || !missing.length)) $('list').append(h('li', { className: 'note' }, tr('none')));
  $('list').append(h('li', { className: 'note' }, tr('about')));
  select(selected, false);
}

function select(monster, zoom) {
  selected = monster;
  const spots = monster ? monster.spots.filter((s) => isKnownSpot(s) || showsAll()).map(positionOf).filter(Boolean) : [];
  if (zoom && spots.length) {
    // all of its spots with some room around them
    const [left, right] = [Math.min, Math.max].map((f) => f(...spots.map((p) => p[0])));
    const [top, bottom] = [Math.min, Math.max].map((f) => f(...spots.map((p) => p[1])));
    const width = Math.max(260, right - left + 180, (bottom - top + 160) / 0.8);
    setView([(left + right - width) / 2, (top + bottom - width * 0.8) / 2, width]);
  }
  drawMap();
  for (const b of document.querySelectorAll('#list button')) {
    const on = !!monster && +b.dataset.index === monster.index;
    b.classList.toggle('on', on);
    if (on && !zoom) b.scrollIntoView({ block: 'nearest' });
  }
}

function setFocus(spot) {
  if (spot === focus && !selected) return;
  focus = spot;
  selected = null;
  if (spot && tab === 'missing' && !openAt(spot).length) setTab('all');
  else draw();
  $('list').scrollTop = 0;
}

const spotAt = (target) => {
  const { place, spot } = target.closest('[data-place],[data-spot]')?.dataset ?? {};
  return spotByKey[place ?? spot];
};
function tooltip(target) {
  const spot = spotAt(target);
  if (!spot) return null;
  const MANY = 12;
  const open = openAt(spot);
  const list = current ? open : spot.monsters.filter(isWanted);
  const name = spotName(spot, DATA.placeNames.full);
  const names = `${list.slice(0, 6).map((m) => monsterName(m) + (m.weather ? ` (${tr(m.weather)})` : '')).join(', ')}${list.length > 6 ? ' …' : ''}`;
  const nothing = spot.monsters.some(isWanted) && !spot.monsters.some((m) => isWanted(m) && isMissing(m)) && tr('full');
  if (!current) return [name, names];
  const lost = lostAt(spot).length;
  return [name, joined(!isKnownSpot(spot) && tr('notyet'), list.length ? `${tr('missing')}: ${names}` : nothing, lost > 0 && `${tr('missed')}: ${lost}`), h('div', { className: 'portraits-row' }, ...list.slice(0, MANY).map(portrait))];
}

$('weather').append(...['', ...Object.keys(WEATHER)].map((value) => h('option', { value })));
rememberedCheckbox('show-fog', null, drawMap);
for (const id of ['only-giganto', 'weather', 'show-undiscovered']) {
  rememberedCheckbox(id, null, () => {
    if (selected && current && !(isWanted(selected) && isNamed(selected))) selected = null;
    if (focus && !isKnownSpot(focus) && !showsAll()) focus = null;
    draw();
  });
}
start({
  summary: (save) => `${ALL.filter((m) => save.scanned.has(m.id)).length}/${ALL.length}`,
  drawMap,
  drawPanel,
  tooltip,
  click: (target) => { if (current) setFocus(spotAt(target) ?? null); },
  deselect: () => { focus = null; select(null); if (current) draw(); },
});
