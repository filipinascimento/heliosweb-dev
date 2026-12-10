import { button, el } from './catalog.js';
import { workspaceExamples } from './workspace-examples.js';

const ns = 'http://www.w3.org/2000/svg';
// Small topology glyphs stay legible in a document row and don't require a second renderer.
const glyphs = {
  topics: {
    c: '#72b6d9',
    nodes: [
      [5, 13],
      [13, 5],
      [16, 16],
      [10, 27],
      [23, 24],
      [28, 7],
      [35, 17],
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 2],
      [2, 3],
      [3, 4],
      [2, 4],
      [2, 5],
      [4, 6],
      [5, 6],
    ],
  },
  club: {
    c: '#b69ade',
    nodes: [
      [4, 12],
      [11, 7],
      [11, 22],
      [18, 16],
      [24, 9],
      [31, 16],
      [26, 24],
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 2],
      [1, 3],
      [2, 3],
      [3, 4],
      [3, 5],
      [4, 5],
      [5, 6],
      [4, 6],
    ],
  },
  cast: {
    c: '#deab74',
    nodes: [
      [4, 20],
      [10, 8],
      [14, 27],
      [20, 16],
      [26, 5],
      [33, 11],
      [32, 24],
    ],
    edges: [
      [0, 3],
      [1, 3],
      [2, 3],
      [3, 4],
      [3, 5],
      [3, 6],
      [4, 5],
      [5, 6],
    ],
  },
  network: {
    c: '#77bba7',
    nodes: [
      [4, 15],
      [13, 6],
      [17, 19],
      [26, 27],
      [31, 9],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [0, 2],
      [2, 3],
      [2, 4],
      [3, 4],
    ],
  },
};
export function workspaceGlyph(kind) {
  const { c, nodes, edges } = glyphs[kind] || glyphs.network;
  const svg = document.createElementNS(ns, 'svg');
  svg.classList.add('work-glyph');
  svg.setAttribute('viewBox', '0 0 40 32');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.setProperty('--document-color', c);
  const element = (tag, attrs) => {
    const item = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, value);
    svg.append(item);
  };
  for (const [a, b] of edges)
    element('line', { x1: nodes[a][0], y1: nodes[a][1], x2: nodes[b][0], y2: nodes[b][1] });
  for (const [x, y] of nodes) element('circle', { cx: x, cy: y, r: 2.2 });
  return svg;
}
export function homeView({ body, library, onOpen, onExample, onNew, onImport, onManage }) {
  const head = el('div', null, 'home-actions');
  head.append(
    button('New workspace…', onNew, 'home-primary'),
    button('Open file…', onImport, 'home-secondary'),
  );
  body.append(head);
  const local = el('section', null, 'workspace-list'),
    examples = el('section', null, 'workspace-list');
  body.append(local, examples);
  function workspaceRow(item, active, open, manage) {
    const box = el('div', null, 'workspace-row'),
      link = button('', open, 'workspace-open');
    const labels = el('span', null, 'workspace-title');
    const counts = item.draft || item.saved || item;
    labels.append(
      el('strong', item.name),
      el(
        'small',
        counts.nodes.toLocaleString() + ' nodes · ' + counts.edges.toLocaleString() + ' edges',
      ),
    );
    link.append(workspaceGlyph(item.icon), labels);
    link.title = 'Open ' + item.name;
    link.setAttribute('aria-label', 'Open ' + item.name);
    if (active) {
      link.setAttribute('aria-current', 'true');
      link.append(el('span', 'Current', 'workspace-current'));
    }
    box.append(link);
    if (manage) {
      const menu = button('⋯', manage, 'workspace-menu');
      menu.title = 'Manage ' + item.name;
      menu.setAttribute('aria-label', menu.title);
      box.append(menu);
    }
    return box;
  }
  if (!library) return;
  // A render before the document is adopted gets replaced on completion of init().
  library.list().then((docs) => {
    if (!local.isConnected) return;
    const active = library.current()?.id;
    local.append(el('h3', 'On this device', 'group-label'));
    docs.sort((a, b) =>
      a.id === active
        ? -1
        : b.id === active
          ? 1
          : (b.draft || b.saved).modified - (a.draft || a.saved).modified,
    );
    for (const item of docs)
      local.append(
        workspaceRow(
          item,
          item.id === active,
          () => onOpen(item),
          () => onManage(item),
        ),
      );
    const available = workspaceExamples.filter((s) => !docs.some((d) => d.id === s.id));
    if (available.length) examples.append(el('h3', 'Examples', 'group-label'));
    for (const sample of available)
      examples.append(workspaceRow(sample, false, () => onExample(sample)));
  });
}
