// Builds one self-contained HTML file per tool into dist/, plus the start page. No dependencies.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const read = (...path) => readFileSync(join(ROOT, ...path), 'utf8');
const readJson = (...path) => JSON.parse(read(...path));

// Joins ES modules into one script: dependencies first, import lines and `export` keywords removed.
// Restrictions: named imports only, one statement per line, top-level names unique across all modules.
export function bundle(entry) {
  const done = new Set();
  const parts = [];
  const visit = (file) => {
    if (done.has(file)) return;
    done.add(file);
    const code = readFileSync(file, 'utf8').replace(/^import \{[^}]*\} from '([^']+)';\n/gm, (_, path) => { visit(resolve(dirname(file), path)); return ''; });
    if (/^(import|export (default|\{|\*))/m.test(code)) throw Error(`${file}: unsupported import or export`);
    parts.push(`// ---- ${relative(ROOT, file).replaceAll('\\', '/')} ----\n${code.replace(/^export /gm, '').trim()}`);
  };
  visit(resolve(ROOT, entry));
  const script = parts.join('\n\n');
  const names = [...script.matchAll(/^(?:async )?(?:function|const|let|class) ([\w$]+)/gm)].map((m) => m[1]);
  const twice = names.filter((n, i) => names.indexOf(n) !== i);
  if (twice.length) throw Error(`top-level names used twice: ${twice.join(', ')}`);
  return script;
}

// Texts of one page: { language: { key: text } }
function texts(page) {
  const files = readdirSync(join(ROOT, 'src/i18n')).filter((f) => f.endsWith('.json'));
  return Object.fromEntries(files.map((f) => {
    const all = readJson('src/i18n', f);
    return [f.slice(0, -5), { ...all.common, ...all[page] }];
  }));
}

// The icon is part of the page, so that a saved copy keeps it.
const icon = (...path) => `data:image/svg+xml,${encodeURIComponent(read(...path).replace(/\n/g, ''))}`;
export const buildStartPage = () => read('src/index.html').replace('{{icon}}', icon('src/icon.svg'));

const pick = (names, indices) => Object.fromEntries(Object.entries(names).map(([code, list]) => [code, indices.map((i) => list[i])]));
function pageData(page) {
  const { areas, names: areaNames } = readJson('data/areas.json');
  const { places, names: placeNames, continents } = readJson('data/places.json');
  const { points, labels } = readJson('data/savepoints.json');
  const kept = places.map((p, i) => i).filter((i) => places[i].notOn !== page);
  const data = {
    places: kept.map((i) => places[i]),
    placeNames: { full: pick(placeNames.full, kept), short: pick(placeNames.short, kept) },
    continents,
    areaNames,
    labels,
  };
  if (page === 'dogmap') return { ...data, areas };
  if (page === 'monsters') return { ...data, areas, ...readJson('data/monsters.json') };
  return { ...data, savePoints: points, outlines: areas.map((a) => a.path) };
}

// `page` is one of the tools, each page links to the other ones.
export const PAGES = ['dogmap', 'savepoints', 'monsters'];
export function buildPage(page) {
  const { title, description, subtitle, output } = readJson('src', page, 'page.json');
  const others = PAGES.filter((p) => p !== page).map((p) => readJson('src', p, 'page.json'));
  const data = JSON.stringify({ I18N: texts(page), DATA: pageData(page) }).replaceAll('</', '<\\/');
  const slots = {
    title,
    description,
    others: others.map((o) => `<a href="https://escquire.github.io/vesperia-map-tools/${o.output}" target="_blank" rel="noopener">${o.title}</a>`).join(' · '),
    icon: icon('src', page, 'icon.svg'),
    subtitle: subtitle ? `<span data-text="${subtitle}"></span> · ` : '',
    styles: `${read('src/shared/base.css')}\n${read('src', page, 'style.css')}`.trim(),
    layers: read('src', page, 'layers.html').trimEnd(),
    legend: read('src', page, 'legend.html').trimEnd(),
    data,
    script: bundle(`src/${page}/app.js`).replaceAll('</script', '<\\/script'),
  };
  const html = read('src/shared/shell.html').replace(/\{\{(\w+)\}\}/g, (_, name) => slots[name]);
  return { output, html };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync(join(ROOT, 'dist'), { recursive: true });
  writeFileSync(join(ROOT, 'dist/index.html'), buildStartPage());
  for (const page of PAGES) {
    const { output, html } = buildPage(page);
    writeFileSync(join(ROOT, 'dist', output), html);
    console.log(`dist/${output}  ${Math.round(html.length / 1024)} KB`);
  }
}
