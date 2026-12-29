import { h } from './dom.js';
import { I18N } from './page-data.js';

export const LANGS = {
  en: ['English', 'en-GB'],
  de: ['Deutsch', 'de-DE'],
  fr: ['Français', 'fr-FR'],
  it: ['Italiano', 'it-IT'],
  es: ['Español (España)', 'es-ES'],
  'es-419': ['Español (Latinoamérica)', 'es-419'],
  'pt-BR': ['Português (Brasil)', 'pt-BR'],
  ru: ['Русский', 'ru-RU'],
  ja: ['日本語', 'ja-JP'],
  ko: ['한국어', 'ko-KR'],
  'zh-TW': ['繁體中文', 'zh-TW'],
};
export let lang = 'en';
export const setLang = (code) => { lang = code; };

// tr('of', { n: 70, m: 75 }) -> "70 of 75". Unknown keys come back unchanged.
export const tr = (key, values = {}) => {
  let s = I18N[lang][key] ?? I18N.en[key] ?? key;
  for (const name in values) s = s.replace(`{${name}}`, () => values[name]);
  return s;
};
// Like tr, but returns nodes with the values set as <code>.
export const trCode = (key, values) => tr(key).split(/(\{\w\})/).map((s) => (/^\{\w\}$/.test(s) ? h('code', {}, values[s[1]]) : s));

export const formatDate = (seconds) => new Date(seconds * 1000).toLocaleString(LANGS[lang][1], { dateStyle: 'medium', timeStyle: 'short' });
export const formatPercent = (x) => x.toLocaleString(LANGS[lang][1], { style: 'percent', maximumFractionDigits: 1 });

export const remember = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage may be blocked */ } };
export const recall = (key) => { try { return localStorage.getItem(key); } catch { return null; } };

export function preferredLanguage() {
  const saved = recall('vesperia-language');
  if (LANGS[saved]) return saved;
  for (const wanted of navigator.languages || []) {
    const full = wanted.toLowerCase();
    const base = full.split('-')[0];
    if (base === 'es') return full === 'es' || full === 'es-es' ? 'es' : 'es-419';
    if (base === 'pt') return 'pt-BR';
    if (base === 'zh') return 'zh-TW';
    if (LANGS[base]) return base;
  }
  return 'en';
}
