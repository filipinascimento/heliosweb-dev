const paths = {
  nodes: 'M9 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0m12-6a3 3 0 1 0-6 0 3 3 0 0 0 6 0m-1 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0',
  edges: 'M6 17 17 6M7 19a2 2 0 1 0-4 0 2 2 0 0 0 4 0M21 5a2 2 0 1 0-4 0 2 2 0 0 0 4 0',
  labels: 'M3 6h12M9 6v13m5-6h7m-3.5 0v6',
  density: 'M3 16c0-4 3-5 5-8s5-5 8-4 6 6 5 10-5 7-10 7-8-1-8-5zm5-1c0-2 2-3 3-5s4-3 5-1 1 5-1 7-7 2-7-1z',
  legends: 'M3 5h3v3H3zM10 6.5h11M3 11h3v3H3zM10 12.5h11M3 17h3v3H3zM10 18.5h11',
  fields: 'M3 4h18v16H3zM3 9h18M8 9v11M14 9v11',
  contents:'M3 5h18v14H3zM3 10h18M9 10v9',
  import:'M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6',
  history:'M4 11a8 8 0 1 1 1 6M3 5v6h6m3-5v6l4 3',
  network:'M3 5c0-3 18-3 18 0s-18 3-18 0v13c0 4 18 4 18 0V5M3 11c0 4 18 4 18 0',
  inspect:'M15 9a6 6 0 1 1-12 0 6 6 0 1 1 12 0m-2 5 8 7',
  select:'M4 3l5 17 3-7 7-3z',
  filter:'M3 4h18l-7 9v7l-4-2v-5z',
  states:'M4 8h16m-7 8h7M4 16h3m4-8a2 2 0 1 0-4 0 2 2 0 0 0 4 0m2 8a2 2 0 1 0-4 0 2 2 0 0 0 4 0',
  layout:'M5 12a7 7 0 1 1 2 5M3 7v5h5',
  camera:'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 0-8 0 4 4 0 0 0 8 0',
  canvas:'M3 4h18v16H3zM6 16l5-5 3 3 2-2 3 4',
  advanced:'M3 7h8m4 0h6M3 17h2m4 0h12M11 4v6m-5 4v6',
  figure:'M3 3h18v18H3zM5 17l5-6 4 4 2-3 3 5',
  panel: 'M3 4h18v16H3zM3 9h18',
  detach: 'M13 4h7v7 M20 4l-10 10 M9 5H4v15h15v-5',
  pin: 'M8 3h8l-1 6 3 4v2H6v-2l3-4z M12 15v6',
  'sheet-height': 'M12 3v18M7.5 7.5 12 3l4.5 4.5M7.5 16.5 12 21l4.5-4.5',
  workspace: 'M3 11 12 3l9 8 M5 10v11h5v-7h4v7h5V10',
  data: 'M3 5c0-3 18-3 18 0s-18 3-18 0v13c0 4 18 4 18 0V5M3 11c0 4 18 4 18 0',
  explore: 'M4 4l4 16 3-7 7-3z M16 17l4 4',
  analyze: 'M3 20h18M6 17v-5M12 17V6M18 17v-8',
  style: 'M4 17h16M4 7h16M8 4v6M16 14v6',
  motion: 'M5 17c-3-8 5-16 11-11l3 3M19 4v5h-5M20 16c-2 6-11 7-14 2',
  scene: 'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
  output: 'M12 15V3m-4 4 4-4 4 4M4 13v7h16v-7',
};
export const icon = (k, customPath) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', customPath || paths[k] || paths.panel);
  svg.append(path);
  return svg;
};
export function tabIcon(id, customPath) {
  return customPath || Object.hasOwn(paths,id) ? icon(id,customPath) : null;
}
export function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
export function button(text, fn, cls = 'action') {
  const b = el('button', text, cls);
  b.type = 'button';
  b.onclick = fn;
  return b;
}
export function fold(label, ...children) {
  const d = el('details', null, 'fold');
  d.append(el('summary', label), ...children);
  return d;
}
