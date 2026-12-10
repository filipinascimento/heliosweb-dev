const paths = {
  panel: 'M3 4h18v16H3zM3 9h18',
  detach: 'M13 4h7v7 M20 4l-10 10 M9 5H4v15h15v-5',
  pin: 'M8 3h8l-1 6 3 4v2H6v-2l3-4z M12 15v6',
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
