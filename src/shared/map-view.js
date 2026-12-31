// The zoomable world map: SVG with viewBox 0 0 1000 800, north up. World coordinates are 100000 x 80000 units.
import { $, el } from './dom.js';
import { isExplored } from './explored.js';
import { recall, remember, tr } from './i18n.js';
import { decodeMapLayers, LAYERS, mapStore, readArchive, readMapTextures } from './map-texture.js';
import { decodePortraits } from './portraits.js';
import { DATA } from './page-data.js';

export const toMap = ([x, z]) => [(x + 50000) / 100, (40000 - z) / 100];
export const onMap = (p) => p && p[0] > 0 && p[0] < 1000 && p[1] > 0 && p[1] < 800;

export const PLACES = DATA.places.map((place, index) => ({ ...place, index }));
// Some places move. `moving` is either the field of the save that holds the position, or a list of positions that
// depend on the progress of the story.
export function placePosition(place, save) {
  if (place.x != null) return [place.x, place.y];
  if (!save) return null;
  if (Array.isArray(place.moving)) {
    const stop = place.moving.find((s) => save.story >= s.from && save.story <= s.until);
    return stop ? [stop.x, stop.y] : null;
  }
  const p = save[place.moving]?.some(Boolean) && toMap(save[place.moving]); // 0, 0: not set yet
  return onMap(p) ? p : null;
}

// Dashed line between the two entrances of a place whose entrances are far apart (`second`).
export const tunnel = ({ x, y, second }) => el('path', { d: `M${x} ${y}L${second}`, class: 'tunnel' });

export const placeOfMap = (map) => PLACES.find((p) => p.maps.some((prefix) => map.toLowerCase().startsWith(prefix)));

// ---- view: zoom and pan ----
export let view = [0, 0, 1000, 800];
let redraw = () => {};
export const onRedraw = (callback) => { redraw = callback; };

export function setView([x, y, width]) {
  const w = Math.min(1000, Math.max(60, width));
  const hgt = w * 0.8;
  view = [Math.min(1000 - w, Math.max(0, x)), Math.min(800 - hgt, Math.max(0, y)), w, hgt];
  $('svg').setAttribute('viewBox', view.join(' '));
  redraw();
}
// Map units per screen pixel; markers and labels are scaled with it to keep a constant size.
export function unitsPerPixel() {
  const r = $('svg').getBoundingClientRect();
  return 1 / Math.min(r.width / view[2], r.height / view[3]) || 1;
}
export const fixedSize = ([x, y]) => `translate(${x} ${y}) scale(${unitsPerPixel()})`;

function zoomBy(factor, cx = view[0] + view[2] / 2, cy = view[1] + view[3] / 2) {
  const w = Math.min(1000, Math.max(60, view[2] * factor));
  const r = w / view[2];
  setView([cx - (cx - view[0]) * r, cy - (cy - view[1]) * r, w]);
}

// ---- labels ----
const ruler = document.createElement('canvas').getContext('2d');
export function textWidth(text, bold) {
  ruler.font = `${bold ? '600 13' : '12'}px "Segoe UI",system-ui,sans-serif`;
  return ruler.measureText(text).width;
}
// Places labels next to markers without overlaps; everything is measured in screen pixels.
export class LabelPlacer {
  constructor() {
    this.boxes = [];
    this.zoom = 1 / unitsPerPixel();
  }
  screen([x, y]) {
    return [(x - view[0]) * this.zoom, (y - view[1]) * this.zoom];
  }
  block(point, left, top, right = left, bottom = top) {
    const [x, y] = this.screen(point);
    this.boxes.push([x - left, y - top, x + right, y + bottom]);
  }
  // Tries right, left, below, above. Returns SVG text attributes or null if there is no room.
  place(point, text, bold, gap) {
    const [x, y] = this.screen(point);
    const w = textWidth(text, bold);
    const options = [
      [gap, 4, 'start', x + gap, y - 8],
      [-gap, 4, 'end', x - gap - w, y - 8],
      [0, gap + 12, 'middle', x - w / 2, y + gap],
      [0, -gap, 'middle', x - w / 2, y - gap - 13],
    ];
    for (const [dx, dy, anchor, left, top] of options) {
      const box = [left - 2, top, left + w + 2, top + 16];
      if (box[0] < 0 || box[2] > view[2] * this.zoom) continue;
      if (this.boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      this.boxes.push(box);
      return { x: dx, y: dy, 'text-anchor': anchor };
    }
    return null;
  }
}

// ---- artwork ----
let hasArtwork = false;
let artworkStatus = '';
export let portraits = ''; // address of the image with all monster portraits
export function refreshArtworkStatus(key = artworkStatus) {
  artworkStatus = key;
  $('mapstate').textContent = key ? tr(key) : '';
}
function setArtwork(images, status = '') {
  for (const e of $('artwork').children) URL.revokeObjectURL(e.getAttribute('href'));
  $('artwork').replaceChildren();
  hasArtwork = !!images;
  URL.revokeObjectURL(portraits);
  portraits = images?.portraits ? URL.createObjectURL(images.portraits) : '';
  document.body.classList.toggle('portraits', !!portraits);
  document.body.style.setProperty('--portraits', portraits ? `url("${portraits}")` : 'none');
  if (images) {
    LAYERS.forEach(([name, , x, y, size], index) => {
      if (!images[name]) return;
      $('artwork').append(el('image', {
        'data-layer': index, href: URL.createObjectURL(images[name]), preserveAspectRatio: 'none',
        x: x / 2.048, y: y / 2.56, width: size / 2.048, height: size / 2.56,
      }));
    });
  }
  $('continents').style.display = images ? 'none' : '';
  $('mapdel').hidden = !images;
  // a map stored before there was a Monster Book Viewer has no portraits yet
  const complete = images && (portraits || !DATA.monsters);
  $('maphint').style.display = $('mapbtn').style.display = complete ? 'none' : '';
  refreshArtworkStatus(images && !complete ? 'mapOnly' : status);
  redraw();
}
// Islands that appear during the story are only shown once `isVisible(location ID)` agrees.
export function updateLayers(isVisible) {
  for (const e of $('artwork').children) {
    const location = LAYERS[e.dataset.layer][5];
    e.style.display = !location || isVisible(location) ? '' : 'none';
  }
}
export async function importArtwork(file) {
  $('msg').textContent = '';
  refreshArtworkStatus('reading');
  try {
    const files = await readArchive(file, ['WORLDMAP.TXV', 'ICONMONS.TXV']);
    const images = await decodeMapLayers(readMapTextures(files['WORLDMAP.TXV']));
    const monsters = await decodePortraits(files['ICONMONS.TXV']);
    if (monsters) images.portraits = monsters;
    let status = 'stored';
    try { await mapStore('readwrite', (s) => s.put(images, 'layers')); } catch { status = 'session'; }
    setArtwork(images, status);
  } catch (e) {
    refreshArtworkStatus(hasArtwork ? 'loaded' : '');
    $('msg').textContent = `${file.name}: ${tr(e.message)}`;
  }
}

export function drawContinents() {
  $('continents').replaceChildren(...DATA.continents.map(({ x, y, name }) => el('text', { x, y, 'font-size': 20 }, tr(name).toLocaleUpperCase())));
}

// Covers the parts of the map that are not explored yet, without a save all of it.
export function drawFog(save) {
  // cells are drawn slightly larger so that neighbours merge and the blur does not eat them
  const cell = (i) => `M${(i % 32) * 31.25 - 3},${(i >> 5) * 25 - 3}h37.25v31h-37.25z`;
  $('fog').setAttribute('d', $('show-fog').checked ? (save?.fog ?? [...Array(1024).keys()]).map(cell).join('') : '');
}

// Names of continents that are still completely covered would give them away.
export function updateContinents(save, showAll) {
  [...$('continents').children].forEach((label, k) => {
    const { x, y } = DATA.continents[k];
    const near = (i) => Math.abs(((i % 32) + 0.5) * 31.25 - x) < 90 && Math.abs(((i >> 5) + 0.5) * 25 - y) < 70;
    const cells = [...Array(1024).keys()].filter(near);
    label.style.display = showAll || isExplored(cells, save) ? '' : 'none';
  });
}

// ---- input ----
// tooltip(target) returns [title, details, more elements] or null; click(target) is called for clicks that are no drags.
export function initMap({ tooltip, click, reset }) {
  const svg = $('svg');
  const toUser = (e) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    return [p.x, p.y];
  };
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 0.85 : 1 / 0.85, ...toUser(e));
  }, { passive: false });

  let drag = null;
  svg.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, view: [...view], moved: false, target: e.target }; });
  addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) { drag.moved = true; svg.classList.add('drag'); }
      if (drag.moved) { const k = unitsPerPixel(); setView([drag.view[0] - dx * k, drag.view[1] - dy * k, drag.view[2]]); }
    }
    const inside = e.target?.closest?.('#svg') && !drag?.moved;
    showTooltip(inside ? tooltip(e.target) : null, e);
  });
  addEventListener('pointerup', () => {
    if (drag && !drag.moved) click(drag.target);
    drag = null;
    svg.classList.remove('drag');
  });
  addEventListener('pointercancel', () => { drag = null; });
  addEventListener('resize', () => redraw());

  $('zi').onclick = () => zoomBy(0.7);
  $('zo').onclick = () => zoomBy(1 / 0.7);
  $('zr').onclick = () => { reset(); setView([0, 0, 1000]); };

  $('mapfile').onchange = (e) => {
    const file = e.target.files[0];
    if (file) importArtwork(file).finally(() => { e.target.value = ''; });
  };
  $('mapdel').onclick = async () => {
    setArtwork(null);
    try { await mapStore('readwrite', (s) => s.delete('layers')); } catch { /* nothing stored */ }
  };
  setArtwork(null);
  mapStore('readonly', (s) => s.get('layers')).then((images) => { if (images && !hasArtwork) setArtwork(images, 'loaded'); }).catch(() => {});
}
function showTooltip(content, e) {
  const tip = $('tip');
  if (!content) { tip.style.display = 'none'; return; }
  const [title, details, ...more] = content;
  const small = document.createElement('small');
  small.textContent = details;
  tip.replaceChildren(title, ...(details ? [document.createElement('br'), small] : []), ...more);
  tip.style.display = 'block';
  const r = $('map').getBoundingClientRect();
  tip.style.left = `${Math.min(e.clientX - r.left + 14, r.width - tip.offsetWidth - 8)}px`;
  tip.style.top = `${Math.min(e.clientY - r.top + 14, r.height - tip.offsetHeight - 8)}px`;
}
// A checkbox in the legend that survives reloads.
export function rememberedCheckbox(id, key, onChange) {
  if (key && recall(key) != null) $(id).checked = recall(key) !== '0';
  $(id).onchange = () => { if (key) remember(key, $(id).checked ? 1 : 0); onChange(); };
}
