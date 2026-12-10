import { HeliosUI } from '/docs/assets/vendor/helios/helios-web.es.js';
import { createGraph, emptyGraph } from './graph.js';
import { catalog, icon, el, button, fold } from './catalog.js';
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
  desc.append(el('strong', text), el('small', sub));
  b.append(icon(key), desc, el('span', '›'));
  return b;
}
function actions(...buttons) {
  const line = el('div', null, 'actions');
  line.append(...buttons);
  return line;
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
function arrangeSnapshot() {
  return {
    focus: focusKey,
    nav: !document.body.classList.contains('nav-off'),
    panels: [
      ...document.querySelectorAll(
        '#left>.module,#right>.module,#floats>.module',
      ),
    ].map((e) => {
      const p = panels.get(e.dataset.key);
      return {
        key: p.key,
        tab: p.tab,
        dock: p.dock,
        pinned: p.pinned,
        x: e.offsetLeft,
        y: e.offsetTop,
        width: p.width,
      };
    }),
  };
}
function restore(a) {
  if (!a?.panels) return;
  for (const p of [...panels.values()]) hide(p.key);
  document.body.classList.toggle('nav-off', a.nav === false);
  for (const item of a.panels) {
    if (!catalog[item.key]) continue;
    const p = openPanel(item.key, item.tab);
    p.pinned = item.pinned === true;
    p.width = Math.max(240, Math.min(650, item.width || 332));
    place(p, item.dock || 'right', item.x, item.y);
  }
  focus(a.focus || 'workspace');
}
function focus(key) {
  focusKey = key;
  for (const [id, b] of nav) b.setAttribute('aria-current', String(id === key));
  for (const p of panels.values())
    p.box.classList.toggle('focus', p.key === key);
}
function hide(key) {
  const p = panels.get(key);
  if (!p) return;
  native.leave(key, p.tab);
  p.box.remove();
  panels.delete(key);
}
function place(p, dock, x, y) {
  p.dock = ['left', 'right', 'float'].includes(dock) ? dock : 'right';
  p.box.classList.toggle('floating', p.dock === 'float');
  const host = $(p.dock === 'float' ? 'floats' : p.dock);
  host.append(p.box);
  p.box.style.width =
    innerWidth < 801 && p.dock !== 'float' ? '100%' : p.width + 'px';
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
function placement(p) {
  const body = dialog(catalog[p.key].name);
  for (const [dest, name] of [
    ['left', 'Attach left'],
    ['right', 'Attach right'],
    ['float', 'Float on canvas'],
  ])
    body.append(
      row(name, p.dock === dest ? 'Current' : '', () => {
        place(p, dest);
        p.pinned = true;
        close();
        scheduleDraft();
      }),
    );
  body.append(
    row(p.pinned ? 'Unpin panel' : 'Keep panel open', '', () => {
      p.pinned = !p.pinned;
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
      const left = $('canvas-area').getBoundingClientRect().left;
      if (ev.clientX < left + 45) place(p, 'left');
      else if (ev.clientX > innerWidth - 45) place(p, 'right');
      p.pinned = true;
      scheduleDraft();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  };
}
function openPanel(key, tab) {
  const spec = catalog[key];
  let p = panels.get(key);
  if (!p) {
    const box = el('section', null, 'module'),
      header = el('div', null, 'module-head'),
      tabs = el('div', null, 'tabs'),
      content = el('div', null, 'module-content'),
      body = el('div', null, 'toolbody helios-ui');
    p = { key, box, tabs, body, width: 332, pinned: false, tab: null };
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
    header.append(icon(key), el('h1', spec.name), menu, x);
    dragging(p, header);
    box.append(header, tabs, content);
    place(p, 'right');
    for (const [id, label] of Object.entries(spec.tabs)) {
      const b = button(
        label,
        () => {
          paint(p, id);
          scheduleDraft();
        },
        '',
      );
      b.setAttribute('role', 'tab');
      b.dataset.tab = id;
      tabs.append(b);
    }
  }
  paint(
    p,
    Object.hasOwn(spec.tabs, tab) ? tab : p.tab || Object.keys(spec.tabs)[0],
  );
  return p;
}
function show(key, tab) {
  document.body.classList.remove('mobile-nav');
  const p = panels.get(key);
  if (!p)
    for (const other of [...panels.values()])
      if (!other.pinned && other.dock === 'right') hide(other.key);
  openPanel(key, tab);
  focus(key);
  scheduleDraft();
}
function paint(p, tab) {
  if (p.tab) native.leave(p.key, p.tab);
  p.body.onSelection = null;
  p.tab = tab;
  for (const b of p.tabs.children)
    b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  p.body.replaceChildren();
  const { key, body } = p;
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
  body.append(...native.view(key, tab));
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
    body.append(
      el('small', doc?.draft ? 'Local draft' : 'On this device', 'eyebrow'),
      el('h2', name, 'doc-title'),
    );
    const nums = el('div', null, 'numbers');
    for (const [n, l] of [
      [h.network.nodeCount, 'Nodes'],
      [h.network.edgeCount, 'Edges'],
    ]) {
      const part = el('div');
      part.append(el('b', n.toLocaleString()), el('small', l));
      nums.append(part);
    }
    body.append(nums);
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
      body.append(line);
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
        'Calculate or inspect results',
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
  let group = '';
  for (const [key, meta] of Object.entries(catalog)) {
    if (meta.group !== group) {
      group = meta.group;
      $('nav').append(el('div', group, 'navgroup'));
    }
    const b = button('', () => show(key), '');
    b.append(icon(key), el('span', meta.name));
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
      $('docname').textContent = name;
      document.title = name + ' · Helios Studio';
    },
  });
  const firstVisit = !localStorage.getItem('helios-studio.active.v1');
  stats();
  show('workspace', 'contents');
  if (firstVisit) await h.frameNetwork({ animate: false, paddingPx: 55 });
  await library.init();
  stats();
  repaintDoc();
  $('document').onclick = () => show('workspace', 'documents');
  $('save').onclick = workspaceAction(() => library.save(), 'Saved workspace');
  $('fold').onclick = () => {
    document.body.classList.add('nav-off');
    document.body.classList.remove('mobile-nav');
    scheduleDraft();
  };
  $('reopen').onclick = () => {
    document.body.classList.remove('nav-off');
    document.body.classList.toggle('mobile-nav');
  };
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
