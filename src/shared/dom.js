export const $ = (id) => document.getElementById(id);

// el(...) creates SVG elements with attributes, h(...) HTML elements with properties.
export const el = (tag, attributes = {}, ...children) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const name in attributes) e.setAttribute(name, attributes[name]);
  e.append(...children);
  return e;
};
export const h = (tag, properties = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), properties);
  e.append(...children);
  return e;
};
export const joined = (...parts) => parts.filter(Boolean).join(' · ');
