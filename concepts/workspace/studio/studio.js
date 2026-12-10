import { HeliosUI } from '/docs/assets/vendor/helios/helios-web.es.js';
import { createGraph, emptyGraph } from './graph.js';
import { catalog, sections, icon, el, button, fold } from './catalog.js';
import { nativeViews } from './native.js';
import { tables, generator } from './import.js';
import { createLibrary } from './workspaces.js';
const $ = (id) => document.getElementById(id);
let sheetTarget = null;
let h,
  native,
  library,
  focusKey = 'workspace',
  timer,
  draftTimer,
  transition = false,
  ready = false;
const specs = { ...catalog };
const placements = new Map();
const panels = new Map(),
  nav = new Map();
function notice(message) {
  clearTimeout(timer);
  $('notice').hidden = false;
  $('notice').textContent = message;
  timer = setTimeout(() => ($('notice').hidden = true), 3200);
}
function run(fn) {
  return async () => {
    try {
      await fn();
    } catch (e) {
      notice(e.message);
      console.error(e);
    }
  };
}
function dialog(name) {
  const d = $('dialog');
  d.querySelector('h2').textContent = name;
  const body = $('dialog-body');
  body.replaceChildren();
  if (!d.open) d.showModal();
  return body;
}
const close = () => $('dialog').close();
$('dismiss').onclick = close;
const heading = (text) => el('h3', text, 'section-title');
function dl(blob, name) {
  const a = el('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function row(text, info, click) {
  const b = button('', click, 'list-btn');
  b.append(el('strong', text), el('small', info));
  return b;
}
function linkTo(key, tab, text, sub) {
  const b = button('', () => show(key, tab), 'contents-link');
  const desc = el('div');
  desc.append(el('strong', text));
  if (sub) desc.append(el('small', sub));
  b.append(icon(key), desc, el('span', '›'));
  return b;
}
function actions(...buttons) {
  const line = el('div', null, 'actions');
  line.append(...buttons);
  return line;
}
function setNavExpanded(expand) {
  document.body.classList.toggle('nav-expanded', expand);
  const label = expand ? 'Collapse navigation' : 'Expand navigation';
  $('fold').textContent = expand ? '‹' : '›';
  $('fold').title = label;
  $('fold').setAttribute('aria-label', label);
  $('fold').setAttribute('aria-expanded', String(expand));
}
function stats() {
  const count = h.network;
  const sel = h.behavior.selection.state;
  $('counts').textContent =
    count.nodeCount.toLocaleString() +
    ' nodes · ' +
    count.edgeCount.toLocaleString() +
    ' edges';
  $('selection-count').textContent =
    sel.selectedNodes.size + sel.selectedEdges.size + ' selected';
}
function scheduleDraft() {
  if (
    !ready ||
    transition ||
    localStorage.getItem('helios-studio.autodraft') === 'off'
  )
    return;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    if (!transition) run(() => library.draft())();
  }, 1500);
}
function panelState(p) {
  return {
    key: p.key, tab: p.tab, dock: p.dock, pinned: p.pinned, width: p.width,
    x: p.x, y: p.y,
  };
}
function arrangeSnapshot() {
  return {
    focus: focusKey,
    navExpanded: document.body.classList.contains('nav-expanded'),
    placements: [...placements.values()],
    panels: [...document.querySelectorAll('.dock > .module, #floats > .module')]
      .map((box) => panelState(panels.get(box.dataset.key))),
  };
}
function restore(a) {
  if (!Array.isArray(a?.panels)) return;
  for (const p of [...panels.values()]) hide(p.key);
  placements.clear();
  setNavExpanded(a.navExpanded === true);
  for (const item of [...(a.placements || []), ...a.panels]) {
    if (Object.hasOwn(specs, item.key)) placements.set(item.key, item);
  }
  for (const item of a.panels) {
    if (Object.hasOwn(specs, item.key)) openPanel(item.key, item.tab);
  }
  for (const key of panels.keys()) if (sections[key]) refreshOwner(key);
  focus(panels.has(a.focus) ? a.focus : [...panels.keys()].at(-1));
}
function focus(key) {
  focusKey = key;
  for (const [id, b] of nav) {
    b.setAttribute('aria-current', String(id === key));
    b.classList.toggle('is-open', panels.has(id));
  }
  for (const p of panels.values())
    p.box.classList.toggle('focus', p.key === key);
  document.body.classList.toggle('has-tool', panels.size > 0);
}
function hide(key) {
  const p = panels.get(key);
  if (!p) return;
  placements.set(key, panelState(p));
  native.leave(key, p.tab);
  p.box.remove();
  panels.delete(key);
  if (sections[key]) refreshOwner(key);
}
function setPinned(p, value) {
  p.pinned = value;
  p.pin.setAttribute('aria-pressed', String(value));
  p.pin.title = value ? 'Unpin panel' : 'Keep panel open';
}
function place(p, dock, x, y) {
  p.dock = ['left', 'right', 'bottom', 'float'].includes(dock) ? dock : 'right';
  p.box.classList.toggle('floating', p.dock === 'float');
  p.box.dataset.dock = p.dock;
  const host = $(p.dock === 'float' ? 'floats' : p.dock);
  host.append(p.box);
  p.box.style.width = p.width + 'px';
  p.x = x;
  p.y = y;
  p.box.style.left =
    p.dock === 'float'
      ? Math.max(
          0,
          Math.min(
            innerWidth - Math.min(p.width, innerWidth),
            x ?? innerWidth * 0.3,
          ),
        ) + 'px'
      : '';
  p.box.style.top =
    p.dock === 'float'
      ? Math.max(0, Math.min(innerHeight - 80, y ?? 80)) + 'px'
      : '';
}
function refreshOwner(key) {
  const part = sections[key];
  const owner = panels.get(part.owner);
  if (owner?.tab === part.tab) paint(owner, owner.tab);
}
function detach(key) {
  const part = sections[key];
  const owner = panels.get(part.owner);
  const wasOpen = panels.has(key);
  const p = openPanel(key);
  if (!wasOpen && !placements.has(key)) {
    place(p, owner?.dock === 'left' ? 'right' : 'left');
  }
  setPinned(p, true);
  refreshOwner(key);
  focus(key);
  scheduleDraft();
}
function placement(p) {
  const body = dialog(specs[p.key].name);
  for (const [dest, name] of [
    ['left', 'Attach left'],
    ['right', 'Attach right'],
    ['bottom', 'Attach below graph'],
    ['float', 'Float on canvas'],
  ])
    body.append(
      row(name, p.dock === dest ? 'Current' : '', () => {
        place(p, dest);
        setPinned(p, true);
        close();
        scheduleDraft();
      }),
    );
  body.append(
    row(p.pinned ? 'Unpin panel' : 'Keep panel open', '', () => {
      setPinned(p, !p.pinned);
      close();
      scheduleDraft();
    }),
  );
  const size = el('input');
  size.type = 'range';
  size.min = 240;
  size.max = 600;
  size.value = p.width;
  size.setAttribute('aria-label', 'Panel width');
  size.oninput = () => {
    p.width = +size.value;
    p.box.style.width = p.width + 'px';
    scheduleDraft();
  };
  body.append(heading('Width'), size);
  const siblings = [...p.box.parentElement.children];
  if (p.dock !== 'float' && siblings.length > 1) {
    const order = (earlier) => {
      const neighbor = earlier ? p.box.previousElementSibling : p.box.nextElementSibling;
      if (neighbor) earlier ? neighbor.before(p.box) : neighbor.after(p.box);
      close();
      scheduleDraft();
    };
    const prev = button('Earlier', () => order(true));
    const next = button('Later', () => order(false));
    prev.disabled = !p.box.previousElementSibling;
    next.disabled = !p.box.nextElementSibling;
    body.append(heading('Stack order'), actions(prev, next));
  }
  if (sections[p.key]) {
    const {owner, tab} = sections[p.key];
    body.append(row('Return to ' + catalog[owner].name, '', () => {
      close(); hide(p.key); show(owner, tab);
    }));
  } else {
    const parts = [...native.parts.keys()].filter(id => sections[id].owner === p.key);
    if (parts.length) body.append(heading('Open as separate panel'));
    for (const id of parts) body.append(row(sections[id].name, panels.has(id) ? 'Open' : '↗', () => {
      close(); detach(id);
    }));
  }
}
function dragging(p, header) {
  header.onpointerdown = (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    const box = p.box.getBoundingClientRect(),
      dx = e.clientX - box.left,
      dy = e.clientY - box.top,
      org = [e.clientX, e.clientY];
    let moved = false;
    const move = (ev) => {
      if (!moved && Math.hypot(ev.clientX - org[0], ev.clientY - org[1]) < 6)
        return;
      moved = true;
      if (p.dock !== 'float')
        place(p, 'float', ev.clientX - dx, ev.clientY - dy);
      p.box.style.left =
        Math.max(0, Math.min(innerWidth - p.box.offsetWidth, ev.clientX - dx)) +
        'px';
      p.box.style.top =
        Math.max(0, Math.min(innerHeight - 50, ev.clientY - dy)) + 'px';
    };
    const end = (ev) => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      if (!moved) return;
      p.x = p.box.offsetLeft;
      p.y = p.box.offsetTop;
      const left = $('library').getBoundingClientRect().right;
      if (ev.clientY > innerHeight - 45) place(p, 'bottom');
      else if (ev.clientX < left + 45) place(p, 'left');
      else if (ev.clientX > innerWidth - 45) place(p, 'right');
      setPinned(p, true);
      scheduleDraft();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  };
}
function openPanel(key, tab) {
  const spec = specs[key];
  let p = panels.get(key);
  if (!p) {
    const box = el('section', null, 'module'),
      header = el('div', null, 'module-head'),
      tabs = el('div', null, 'tabs'),
      content = el('div', null, 'module-content'),
      body = el('div', null, 'toolbody helios-ui');
    const saved = placements.get(key);
    p = { key, box, tabs, body, width: Math.max(240, Math.min(650, saved?.width || 332)), pinned: false, tab: null };
    const pin = button('', () => { setPinned(p, !p.pinned); scheduleDraft(); }, 'pin');
    pin.append(icon('pin'));
    pin.setAttribute('aria-label', 'Keep ' + spec.name + ' open');
    p.pin = pin;
    setPinned(p, saved?.pinned === true);
    panels.set(key, p);
    box.dataset.key = key;
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', spec.name);
    body.dataset.theme = 'dark';
    content.append(body);
    const menu = button('⋯', () => placement(p), 'place');
    menu.setAttribute('aria-label', 'Arrange ' + spec.name);
    const x = button(
      '×',
      () => {
        hide(key);
        focus([...panels.keys()].at(-1));
        scheduleDraft();
      },
      '',
    );
    x.setAttribute('aria-label', 'Close ' + spec.name);
    const sizeSheet = button('↕', () => {
      const sizes = ['half', 'tall', 'peek'];
      const size = sizes[(sizes.indexOf(document.body.dataset.sheet || 'half') + 1) % sizes.length];
      document.body.dataset.sheet = size;
      sizeSheet.title = 'Sheet height · ' + size;
      sizeSheet.setAttribute('aria-label', 'Change sheet height · ' + size);
    }, 'sheet-size');
    sizeSheet.title = 'Change sheet height';
    sizeSheet.setAttribute('aria-label', 'Change sheet height');
    header.append(icon(sections[key]?.owner || key), el('h1', spec.name), sizeSheet, pin, menu, x);
    dragging(p, header);
    box.append(header, tabs, content);
    tabs.hidden = Boolean(sections[key]);
    place(p, saved?.dock || 'right', saved?.x, saved?.y);
    for (const [id, label] of Object.entries(spec.tabs)) {
      const b = button(
        label,
        () => {
          focus(p.key);
          if (p.tab !== id) paint(p, id);
          scheduleDraft();
        },
        '',
      );
      b.setAttribute('role', 'tab');
      b.dataset.tab = id;
      tabs.append(b);
    }
  }
  // Old Scene links and saved tabs now land on the grouped Scene surface.
  const remembered = tab || p.tab || placements.get(key)?.tab;
  const target = Object.hasOwn(spec.tabs, remembered) ? remembered : Object.keys(spec.tabs)[0];
  if (target !== p.tab || (sheetTarget && key === 'explore' && target === 'inspect')) paint(p, target);
  return p;
}
function show(key, tab) {
  if (document.body.dataset.sheet === 'peek') document.body.dataset.sheet = 'half';
  const p = panels.get(key);
  if (!p)
    for (const other of [...panels.values()])
      if (!other.pinned) hide(other.key);
  const visible = openPanel(key, tab);
  focus(key);
  visible.box.querySelector('.module-head').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  scheduleDraft();
}
function paint(p, tab) {
  if (p.tab) native.leave(p.key, p.tab);
  p.body.onSelection = null;
  p.tab = tab;
  p.box.dataset.tab = tab;
  for (const b of p.tabs.children)
    b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  p.body.replaceChildren();
  const { key, body } = p;
  if (sections[key]) {
    body.append(native.parts.get(key));
    return;
  }
  if (key === 'workspace') {
    workspaceView(body, tab);
    return;
  }
  if (key === 'data' && (tab === 'nodes' || tab === 'edges')) {
    table(body, tab);
    return;
  }
  if (key === 'output' && tab !== 'figure') {
    exportView(body, tab);
    return;
  }
  const views = native.view(key, tab);
  for (const view of views) {
    const part = view.dataset.section;
    if (part && panels.has(part)) {
      body.append(row(sections[part].name, 'Show panel ↗', () => {
        focus(part);
        panels.get(part).pin.focus();
      }));
    } else body.append(view);
  }
  if (
    key === 'explore' &&
    tab === 'inspect' &&
    sheetTarget &&
    sheetTarget.network === h.network
  ) {
    const { scope, id } = sheetTarget;
    const item = h.inspectElement(scope, id);
    sheetTarget = null;
    if (item) {
      const summary = el('div', null, 'sheet-inspect');
      summary.append(heading('Selected ' + scope + ' · ' + id));
      for (const field of item.attributes.filter(
        (f) => !f.name.startsWith('_'),
      )) {
        const line = el('div', null, 'summary-line');
        line.append(el('span', field.name), el('b', String(field.value ?? '')));
        summary.append(line);
      }
      body.prepend(summary);
      body.onSelection = () => {
        const ids = h.behavior.selection.state[scope === 'node' ? 'selectedNodes' : 'selectedEdges'];
        if (ids.size !== 1 || !ids.has(id)) summary.remove();
      };
    }
  }
  if (key === 'analyze')
    body.append(
      button('Map a result to node color', () => {
        show('style', 'nodes');
        native.editColor();
      }),
    );
}
function repaintDoc() {
  const p = panels.get('workspace');
  if (p) paint(p, p.tab);
}
function workspaceAction(fn, msg) {
  return run(async () => {
    clearTimeout(draftTimer);
    transition = true;
    try {
      await fn();
      stats();
      repaintDoc();
      if (msg) notice(msg);
    } finally {
      transition = false;
    }
  });
}
function workspaceView(body, tab) {
  const doc = library?.current();
  const name = doc?.name || 'Research topics';
  if (tab === 'debug') {
    body.append(native.debug);
    return;
  }
  if (tab === 'contents') {
    const docLine = el('div', null, 'doc-line');
    const docButton = button(name, () => show('workspace', 'documents'), 'doc-title');
    docButton.title = 'Manage workspaces';
    docLine.append(docButton, el('small', doc?.draft ? 'Local draft' : 'Local', 'hint'));
    const nums = el('div', null, 'numbers');
    for (const [n, tabName] of [[h.network.nodeCount, 'nodes'], [h.network.edgeCount, 'edges']]) {
      const count = button('', () => show('data', tabName), '');
      count.append(el('b', n.toLocaleString()), document.createTextNode(' ' + tabName));
      nums.append(count);
    }
    const identity = el('div', null, 'identity');
    identity.append(docLine, nums);
    body.append(identity);
    const field = h.behavior.mappers.getChannelConfig('node', 'color');
    const source =
      [field?.attributes].flat().filter(Boolean).join(', ') || 'Fixed value';
    body.append(
      linkTo(
        'data',
        'nodes',
        'Network data',
        h.network.directed ? 'Directed graph' : 'Undirected graph',
      ),
      linkTo('style', 'nodes', 'Node color', source),
    );
    if (
      Array.isArray(field?.range) &&
      field.range.every((v) => typeof v === 'string')
    ) {
      const line = el('div', null, 'colorline');
      for (const c of field.range.slice(0, 18)) {
        const i = el('i');
        i.style.background = c;
        line.append(i);
      }
      body.lastElementChild.append(line);
    }
    body.append(
      linkTo(
        'explore',
        'select',
        'Selection',
        $('selection-count').textContent,
      ),
      linkTo(
        'explore',
        'filter',
        'Graph filters',
        (h.behavior.filter?.filters()?.rules?.length || 0) + ' active rules',
      ),
      linkTo(
        'analyze',
        'metrics',
        'Network measures',
        '',
      ),
    );
  } else if (tab === 'documents') {
    body.append(heading('On this device'));
    const list = el('div');
    body.append(list);
    library?.list().then((docs) => {
      for (const item of docs)
        list.append(
          row(
            item.name,
            item.id === doc?.id ? 'Open' : item.saved.nodes + ' nodes',
            workspaceAction(() => library.open(item.id)),
          ),
        );
    });
    const nameField = el('input', null, 'field');
    nameField.value = name;
    nameField.setAttribute('aria-label', 'Workspace name');
    body.append(
      heading('Name'),
      nameField,
      actions(
        button(
          'Rename',
          workspaceAction(
            () => library.rename(nameField.value),
            'Renamed workspace',
          ),
        ),
        button(
          'Duplicate',
          workspaceAction(
            () => library.duplicate(),
            'Created independent copy',
          ),
        ),
        button('New…', newDialog),
        button('Save', workspaceAction(() => library.save(), 'Saved workspace')),
      ),
      heading('Portable workspace'),
      actions(
        button('Download', download),
        button('Open file…', pickWorkspace),
      ),
    );
  } else if (tab === 'import') {
    body.append(
      actions(
        button('Import node & edge tables…', () =>
          tables(dialog('Import tables'), createFromGraph),
        ),
        button('Generate network…', () =>
          generator(dialog('Generate network'), createFromGraph),
        ),
      ),
      heading('Network file'),
      button('Open a network…', () => show('data', 'network')),
      el('p', 'XNet, BXNet, ZXNet, GML or GT.', 'meta'),
      heading('Workspace file'),
      button('Open a workspace…', pickWorkspace),
      heading('Create'),
      button('New network…', newDialog),
    );
  } else {
    body.append(heading('Saved revisions'));
    if (doc) {
      body.append(
        row(
          'Last explicit save',
          new Date(doc.saved.modified).toLocaleTimeString(),
          workspaceAction(() => library.revert(), 'Restored last save'),
        ),
      );
      if (doc.previous)
        body.append(
          row(
            'Previous save',
            new Date(doc.previous.modified).toLocaleTimeString(),
            workspaceAction(
              () => library.previous(),
              'Restored previous revision',
            ),
          ),
        );
      if (doc.draft)
        body.append(
          el(
            'p',
            'Current draft · ' +
              new Date(doc.draft.modified).toLocaleTimeString(),
            'meta',
          ),
        );
    }
    const check = el('input');
    check.type = 'checkbox';
    check.checked = localStorage.getItem('helios-studio.autodraft') !== 'off';
    check.onchange = () => {
      localStorage.setItem(
        'helios-studio.autodraft',
        check.checked ? 'on' : 'off',
      );
      clearTimeout(draftTimer);
      if (check.checked) scheduleDraft();
    };
    const l = el('label');
    l.append(check, document.createTextNode(' Retain a local recovery draft'));
    body.append(fold('Recovery settings', l));
  }
}
function newDialog() {
  const body = dialog('New workspace'),
    name = el('input', null, 'field');
  name.value = 'Untitled workspace';
  name.setAttribute('aria-label', 'New workspace name');
  const direction = el('select', null, 'field');
  for (const label of ['Undirected', 'Directed'])
    direction.append(el('option', label));
  direction.setAttribute('aria-label', 'Network direction');
  body.append(
    name,
    direction,
    actions(
      button(
        'Create empty network',
        workspaceAction(async () => {
          newDirected = direction.value === 'Directed';
          await library.newDocument(name.value);
          close();
          show('workspace', 'contents');
        }, 'Created workspace'),
      ),
    ),
  );
  name.select();
}
let newDirected = false,
  pendingGraph = null;
async function createFromGraph(name, graph) {
  transition = true;
  clearTimeout(draftTimer);
  pendingGraph = graph;
  try {
    await library.newDocument(name);
    close();
    show('workspace', 'contents');
    stats();
    notice('Created ' + name);
  } finally {
    transition = false;
    pendingGraph = null;
  }
}
const download = run(async () => {
  dl(await library.pack(), library.current().name + '.helios-workspace');
  notice('Downloaded workspace');
});
function pickWorkspace() {
  const f = el('input');
  f.type = 'file';
  f.accept = '.helios-workspace';
  f.onchange = workspaceAction(async () => {
    if (f.files[0]) await library.unpack(f.files[0]);
  }, 'Opened workspace');
  f.click();
}
function exportView(body, tab) {
  if (tab === 'workspace') {
    body.append(
      heading('Portable document'),
      el('p', library.current()?.name || 'Workspace', 'doc-title'),
      el('p', 'Network, visual settings and panel arrangement.', 'meta'),
      button('Download workspace', download),
    );
    return;
  }
  const s = el('select', null, 'field');
  for (const fmt of ['bxnet', 'zxnet', 'xnet', 'gml', 'gt'])
    s.append(el('option', fmt));
  s.setAttribute('aria-label', 'Network format');
  body.append(
    heading('Network format'),
    s,
    actions(
      button(
        'Download network',
        run(async () =>
          dl(
            await h.saveNetwork(s.value, { output: 'blob' }),
            library.current().name + '.' + s.value,
          ),
        ),
      ),
    ),
  );
}
function table(body, tab) {
  const scope = tab === 'nodes' ? 'node' : 'edge',
    network = h.network,
    nodes = scope === 'node';
  const count = nodes ? network.nodeCount : network.edgeCount,
    search = el('input', null, 'field');
  const names = nodes
    ? network.getNodeAttributeNames()
    : network.getEdgeAttributeNames();
  const name = names.find((n) =>
    ['topic', 'name', 'label'].includes(n.toLowerCase()),
  );
  search.type = 'search';
  search.placeholder = name ? 'Find by ID or ' + name : 'Find by ID';
  search.setAttribute('aria-label', search.placeholder);
  const wrap = el('div', null, 'sheet-wrap'),
    feedback = el('small', null, 'meta'),
    only = el('input');
  only.type = 'checkbox';
  const onlyLabel = el('label');
  onlyLabel.append(only, document.createTextNode(' Selected rows'));
  let offset = 0,
    revision = 0,
    matches = null;
  const slice = (from, to) =>
    network.withBufferAccess(
      () =>
        Array.from(
          (nodes ? network.nodeIndices : network.edgeIndices).subarray(
            from,
            to,
          ),
        ),
      nodes ? { nodeIndices: true } : { edgeIndices: true },
    );
  const selected = () =>
    h.behavior.selection.state[nodes ? 'selectedNodes' : 'selectedEdges'];
  async function find() {
    const current = ++revision,
      term = search.value.trim().toLowerCase();
    offset = 0;
    if (!term && !only.checked) {
      matches = null;
      draw();
      return;
    }
    const result = [];
    for (let i = 0; i < count; i += 512) {
      if (
        current !== revision ||
        !body.contains(search) ||
        h.network !== network
      )
        return;
      for (const id of slice(i, i + 512)) {
        if (only.checked && !selected().has(id)) continue;
        if (!term || String(id) === term) {
          result.push(id);
          continue;
        }
        if (name) {
          const value = h
            .inspectElement(scope, id)
            ?.attributes.find((a) => a.name === name)?.value;
          if (
            String(value ?? '')
              .toLowerCase()
              .includes(term)
          )
            result.push(id);
        }
      }
      if (count > 512)
        await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    matches = result;
    draw();
  }
  function draw() {
    wrap.replaceChildren();
    const t = el('table', null, 'sheet-table'),
      head = t.createTHead().insertRow();
    const ids = matches
        ? matches.slice(offset, offset + 25)
        : slice(offset, offset + 25),
      items = ids.map((id) => h.inspectElement(scope, id));
    const keys = (items[0]?.attributes || [])
      .filter((a) => !a.name.startsWith('_'))
      .slice(0, 4)
      .map((a) => a.name);
    for (const key of ['ID', ...(nodes ? [] : ['From', 'To']), ...keys])
      head.append(el('th', key));
    const rows = t.createTBody();
    for (const item of items) {
      const r = rows.insertRow();
      r.dataset.id = item.id;
      const pick = () => {
        h.behavior.selection[nodes ? 'selectNodes' : 'selectEdges']([item.id]);
        draw();
      };
      r.classList.toggle('selected', selected().has(item.id));
      r.onclick = (event) => { if (!event.target.closest('button')) pick(); };
      r.insertCell().append(button(String(item.id), pick, ''));
      if (!nodes) {
        r.insertCell().textContent = item.source;
        r.insertCell().textContent = item.target;
      }
      for (const key of keys)
        r.insertCell().textContent =
          item.attributes.find((a) => a.name === key)?.value ?? '';
    }
    wrap.append(t);
    const total = matches ? matches.length : count;
    feedback.textContent = total
      ? offset + 1 + '–' + (offset + ids.length) + ' of ' + total
      : 'No rows';
    prev.disabled = offset === 0;
    next.disabled = offset + 25 >= total;
  }
  const prev = button('Previous', () => {
      offset -= 25;
      draw();
    }),
    next = button('Next', () => {
      offset += 25;
      draw();
    });
  only.onchange = search.oninput = find;
  body.append(
    search,
    onlyLabel,
    wrap,
    feedback,
    actions(
      prev,
      next,
      button('Inspect selection', () => {
        const selectedIds = selected();
        if (selectedIds.size === 1)
          sheetTarget = {
            scope,
            id: selectedIds.values().next().value,
            network,
          };
        show('explore', 'inspect');
      }),
    ),
  );
  draw();
  body.onSelection = () => {
    if (only.checked) find();
    else
      for (const r of wrap.querySelectorAll('tr[data-id]'))
        r.classList.toggle('selected', selected().has(+r.dataset.id));
  };
}
async function start() {
  h = await createGraph();
  const ui = new HeliosUI({ helios: h, allowDrag: true, theme: 'dark' });
  native = nativeViews(h, ui);
  for (const [id, node] of native.parts) {
    specs[id] = { name: sections[id].name, tabs: { controls: 'Controls' } };
    node.dataset.section = id;
    const head = node.querySelector('.effect-heading');
    if (head) {
      const separate = button('', () => detach(id), 'detach');
      separate.title = 'Open ' + sections[id].name + ' as a separate panel';
      separate.setAttribute('aria-label', separate.title);
      separate.append(icon('detach'));
      head.append(separate);
    }
  }
  const desktop = matchMedia('(min-width:801px)');
  const updateInsets = () => {
    const gap = 8;
    const extent = (id, dimension) => {
      const element = $(id);
      return desktop.matches && element.childElementCount ? element.getBoundingClientRect()[dimension] + gap : 0;
    };
    const bottom = extent('bottom', 'height');
    $('studio').style.setProperty('--bottom-space', bottom + 'px');
    h.overlayInsets({ left: extent('left', 'width'), right: extent('right', 'width'), bottom });
  };
  const dockObserver = new ResizeObserver(updateInsets);
  for (const id of ['left', 'right', 'bottom']) dockObserver.observe($(id));
  desktop.addEventListener('change', updateInsets);
  let group = '';
  for (const [key, meta] of Object.entries(catalog)) {
    if (meta.group !== group) {
      group = meta.group;
      if (nav.size) $('nav').append(el('hr', null, 'navgroup'));
    }
    const b = button('', () => show(key), '');
    const shortName = {workspace:'Home', data:'Data', explore:'Inspect', analyze:'Analyze', style:'Style', motion:'Layout', scene:'Scene', output:'Export'}[key];
    b.title = meta.name;
    b.setAttribute('aria-label', meta.name);
    b.append(icon(key), el('span', shortName, 'nav-short'), el('span', meta.name, 'nav-long'));
    nav.set(key, b);
    $('nav').append(b);
  }
  library = createLibrary({
    h,
    arrangement: arrangeSnapshot,
    arrange: restore,
    blank: async () => {
      await h.replaceNetwork(pendingGraph || (await emptyGraph(newDirected)), {
        keepCamera: false,
      });
      if (pendingGraph) {
        h.labels({ source: null });
        h.nodeMapper.channel('color').constant('#82c5cf').done();
        h.nodeMapper.channel('size').constant(8).done();
        h.edgeMapper.channel('width').constant(1).done();
        await h.frameNetwork({ animate: false, paddingPx: 40 });
      }
      restore({
        focus: 'workspace',
        panels: [{ key: 'workspace', tab: 'contents', dock: 'right' }],
      });
    },
    onName: (name) => {
      $('document').title = 'Workspaces · ' + name;
      $('document').setAttribute('aria-label', 'Manage workspaces · ' + name);
      $('docname').textContent = name;
      document.title = name + ' · Helios Studio';
    },
  });
  const firstVisit = !localStorage.getItem('helios-studio.active.v1');
  setNavExpanded(false);
  stats();
  show('workspace', 'contents');
  if (firstVisit) await h.frameNetwork({ animate: false, paddingPx: 55 });
  await library.init();
  const route = new URLSearchParams(location.search);
  const tool = route.get('tool');
  if (Object.hasOwn(specs, tool)) show(tool, route.get('tab'));
  stats();
  repaintDoc();
  $('document').onclick = () => show('workspace', 'documents');
  $('save').onclick = workspaceAction(() => library.save(), 'Saved workspace');
  $('fold').onclick = () => {
    setNavExpanded(!document.body.classList.contains('nav-expanded'));
    scheduleDraft();
  };
  $('reopen').onclick = () => document.body.classList.toggle('mobile-nav');
  h.behavior.selection.on('change', (e) => {
    if (!String(e.detail?.reason).includes('hover')) {
      stats();
      panels.get('data')?.body.onSelection?.();
      panels.get('explore')?.body.onSelection?.();
      if (panels.get('workspace')?.tab === 'contents') repaintDoc();
    }
  });
  h.on('network:replaced', () => {
    stats();
    for (const p of panels.values()) paint(p, p.tab);
    scheduleDraft();
  });
  for (const event of ['change', 'pointerup', 'keyup'])
    document.addEventListener(event, (e) => {
      if (!e.target.closest('#dialog')) scheduleDraft();
    });
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      $('save').click();
    }
  });
  $('notice').hidden = true;
  ready = true;
  document.body.dataset.ready = 'true';
  if (firstVisit) h.requestFrameNetwork({ animate: false, paddingPx: 55 });
}
start().catch((e) => {
  console.error(e);
  $('notice').textContent = e.message;
  document.body.dataset.error = e.message;
});
