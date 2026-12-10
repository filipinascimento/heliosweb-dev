import {homeView,workspaceGlyph} from './home-view.js';
import {loadExample} from './workspace-examples.js';
import { createGraph } from './graph.js';
import { catalog, sections, icon, el, button, fold } from './catalog.js';
import { createControls } from './controls.js';
import { styleView, sceneView } from './style-views.js';
import { exploreView, dataView, analyzeView } from './network-views.js';
import { motionView, figureView, diagnosticsView } from './view-views.js';
import { enablePanelDragging, addWidthHandle } from './panel-drag.js';
import { mountCanvasTools } from './canvas-tools.js';
import { markField } from './fields.js';
import { tables, generator } from './import.js';
import { createLibrary } from './workspaces.js';
const $ = (id) => document.getElementById(id);
let h,
  controls,
  editTools,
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
  if(library?.empty()){
    $('counts').textContent='0 nodes · 0 edges';
    $('selection-count').textContent='0 selected';return;
  }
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
    settings: controls.snapshot(),
    placements: [...placements.values()],
    panels: [...document.querySelectorAll('.dock > .module, #floats > .module')]
      .map((box) => panelState(panels.get(box.dataset.key))),
  };
}
function restore(a) {
  if (!Array.isArray(a?.panels)) return;
  for (const p of [...panels.values()]) hide(p.key);
  placements.clear();
  controls.restore(a.settings);
  editTools?.(controls.get('inspector.edit',false));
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
  const neighbor = [...host.children].find(box => box !== p.box);
  if (neighbor && p.dock !== 'float') p.width = panels.get(neighbor.dataset.key).width;
  host.append(p.box);
  p.box.style.width = p.width + 'px';
  p.resizeHandle.setAttribute('aria-valuenow',p.width);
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
function resizeDock(p, width) {
  const group = p.dock === 'float' ? [p] : [...panels.values()].filter(other => other.dock === p.dock);
  for (const member of group) {
    member.width = Math.max(240, Math.min(650, Math.round(width)));
    member.box.style.width = member.width + 'px';
    member.resizeHandle.setAttribute('aria-valuenow', member.width);
  }
}
function placement(p) {
  const body = dialog(specs[p.key].name);
  const destinations = el('div',null,'dock-choices');
  body.append(destinations);
  for (const [dest, name] of [
    ['left', 'Attach left'],
    ['right', 'Attach right'],
    ['bottom', 'Attach below graph'],
    ['float', 'Float on canvas'],
  ]) {
    const option = button(name, () => {
      place(p, dest);
      setPinned(p, true);
      close();
      scheduleDraft();
    },'dock-choice');
    option.dataset.side = dest;
    option.setAttribute('aria-pressed',String(p.dock === dest));
    const diagram = el('span',null,'dock-diagram');
    diagram.setAttribute('aria-hidden','true');
    option.prepend(diagram);
    destinations.append(option);
  }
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
  size.max = 650;
  size.value = p.width;
  size.setAttribute('aria-label', 'Panel width');
  size.oninput = () => {
    resizeDock(p,Number(size.value));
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
    const parts = Object.keys(sections).filter(id => sections[id].owner === p.key);
    if (parts.length) body.append(heading('Open as separate panel'));
    for (const id of parts) body.append(row(sections[id].name, panels.has(id) ? 'Open' : '↗', () => {
      close(); detach(id);
    }));
  }
}
function openPanel(key, tab) {
  const spec = specs[key];
  let p = panels.get(key);
  if (!p) {
    const box = el('section', null, 'module'),
      header = el('div', null, 'module-head'),
      tabs = el('div', null, 'tabs'),
      content = el('div', null, 'module-content'),
      body = el('div', null, 'toolbody');
    const saved = placements.get(key);
    p = { key, box, tabs, body, width: Math.max(240, Math.min(650, saved?.width || (key === 'style' || key === 'data' ? 390 : 322))), pinned: false, tab: null };
    const pin = button('', () => { setPinned(p, !p.pinned); scheduleDraft(); }, 'pin');
    pin.append(icon('pin'));
    pin.setAttribute('aria-label', 'Keep ' + spec.name + ' open');
    p.pin = pin;
    setPinned(p, saved?.pinned === true);
    panels.set(key, p);
    box.dataset.key = key;
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', spec.name);
    content.append(body);
    box.addEventListener('focusin',() => focus(key));
    box.addEventListener('pointerdown',() => focus(key));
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
    const sheetSizes = ['peek','half','tall'];
    function setSheetSize(size) {
      document.body.dataset.sheet = size;
      sizeSheet.title = 'Change sheet height · ' + size;
      sizeSheet.setAttribute('aria-label',sizeSheet.title);
    }
    const sizeSheet = button('↕', () => {
      const current = sheetSizes.indexOf(document.body.dataset.sheet || 'half');
      setSheetSize(sheetSizes[(current+1)%sheetSizes.length]);
    }, 'sheet-size');
    header.addEventListener('pointerdown', event => {
      if (!matchMedia('(max-width:800px)').matches || !event.isPrimary || event.button!==0 || event.target.closest('button')) return;
      header.setPointerCapture(event.pointerId);
      const finish = end => {
        if (end.pointerId !== event.pointerId) return;
        header.removeEventListener('pointerup',finish);
        header.removeEventListener('pointercancel',finish);
        if (end.type !== 'pointerup') return;
        const dy = end.clientY-event.clientY;
        if (Math.abs(dy)<26 || Math.abs(dy)<Math.abs(end.clientX-event.clientX)) return;
        const current = sheetSizes.indexOf(document.body.dataset.sheet || 'half');
        setSheetSize(sheetSizes[Math.max(0,Math.min(2,current-Math.sign(dy)))]);
      };
      header.addEventListener('pointerup',finish);
      header.addEventListener('pointercancel',finish);
    });
    sizeSheet.title = 'Change sheet height';
    sizeSheet.setAttribute('aria-label', 'Change sheet height');
    header.append(icon(sections[key]?.owner || key), el('h1', spec.name), sizeSheet, pin, menu, x);
    enablePanelDragging(p,header,{ place, focus, commit:moved => {setPinned(moved,true); scheduleDraft();} });
    box.append(header, tabs, content);
    p.resizeHandle = addWidthHandle(p,resizeDock,scheduleDraft);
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
  const target = key === 'workspace' && remembered === 'debug' ? 'history' : Object.hasOwn(spec.tabs, remembered) ? remembered : Object.keys(spec.tabs)[0];
  if (target !== p.tab) paint(p, target);
  return p;
}
function show(key, tab) {
  if(library?.empty() && key!=='workspace'){key='workspace';tab='contents';}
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
  p.body.onSelection = null;
  p.tab = tab;
  p.box.dataset.tab = tab;
  for (const b of p.tabs.children)
    b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  p.body.replaceChildren();
  const { key, body } = p;
  if (sections[key]) {
    if (!controls.parts.has(key)) view(sections[key].owner, sections[key].tab);
    body.append(controls.parts.get(key));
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
  const views = view(key, tab);
  for (const view of views) {
    const part = view.dataset.section;
    if (part && panels.has(part)) {
      body.append(row(sections[part].name, 'Show panel ↗', () => {
        focus(part);
        panels.get(part).pin.focus();
      }));
    } else body.append(view);
  }

}

function view(key, tab) {
  if (key === 'output') return figureView(controls,h);
  const views = { style: styleView, scene: sceneView, explore: exploreView, data: dataView, analyze: analyzeView, motion: motionView };
  return views[key](tab, controls, h);
}

function openNetwork() {
  const input = el('input');
  input.type = 'file';
  input.accept = '.xnet,.zxnet,.bxnet,.gml,.gt,.gt.zst';
  input.onchange = run(async () => {
    const file = input.files[0];
    if (!file) return;
    const suffix = file.name.toLowerCase().replace(/\.zst$/, '').split('.').pop();
    await library.loadFile(file,suffix);
    show('data','nodes');
    notice('Opened ' + file.name);
  });
  input.click();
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
function inspectField(scope,name) {
  controls.set('data.fields.active',scope + '.' + name);
  controls.set('data.fields.scope','All');
  show('data','fields');
  // An inspector can send the user to an already open attribute table.
  paint(panels.get('data'),'fields');
}

function manageDocument(item) {
  const area=dialog('Manage workspace'), input=el('input',null,'field');
  input.setAttribute('aria-label','Workspace name');input.value=item.name;
  area.append(heading('Name'),input,actions(
    button('Rename',workspaceAction(async()=>{await library.rename(input.value,item.id);close();},'Renamed workspace')),
    button('Duplicate',workspaceAction(async()=>{await library.duplicate(item.id);close();show('workspace','contents');},'Duplicated workspace')),
    button('Download',run(async()=>{close();dl(await library.pack(item.id),item.name+'.helios-workspace');}))));
  if(item.id===library.current().id)area.append(button('Save workspace',workspaceAction(async()=>{
    await library.save();close();
  },'Saved workspace')));
  input.select();
}
function renderHome(body,fromDialog=false){
  const leave=()=>{if(fromDialog)close();};
  homeView({body,library,
    onOpen:item=>workspaceAction(async()=>{leave();await library.open(item.id);})(),
    onExample:sample=>workspaceAction(async()=>{leave();await library.openExample(sample,loadExample);})(),
    onManage:manageDocument,onNew:newDialog,onImport:()=>{leave();pickWorkspace();}});
}
window.addEventListener('studio:storage-upgrade-blocked',()=>{
  $('notice').hidden=false;
  $('notice').textContent='Close other Helios Studio tabs to update the workspace library.';
});
function workspaceMenu(){renderHome(dialog('Workspaces'),true);}
let previousArrangement;
function arrangementsMenu() {
  const body = dialog('Arrange workspace');
  const presets = [
    ['Explore','Workspace contents',[['workspace','contents','right']]],
    ['Inspect data','Table and inspector',[['data','nodes','bottom'],['explore','inspect','right']]],
    ['Design a figure','Mapping and figure preview',[['style','nodes','left'],['output','figure','right']]],
  ];
  for (const [name,caption,items] of presets) body.append(row(name,caption,() => {
    previousArrangement = arrangeSnapshot();
    restore({...previousArrangement, placements:previousArrangement.placements,
      focus:items.at(-1)[0], panels:items.map(([key,tab,dock]) => ({key,tab,dock,pinned:items.length > 1,
        width:key === 'data' && dock === 'bottom' ? 560 : key === 'style' ? 390 : 322}))});
    close();scheduleDraft();
  }));
  if (previousArrangement) body.append(row('Undo arrangement','',() => {
    const before = previousArrangement;
    previousArrangement = null;
    restore({...before,settings:controls.snapshot()});close();scheduleDraft();
  }));
}
function workspaceView(body, tab) {
  const doc = library?.current();
  if (tab === 'debug') {
    body.append(...diagnosticsView(controls,h));
    return;
  }
  if (tab === 'contents' || tab === 'documents') {
    renderHome(body);
  } else if (tab === 'import') {
    body.append(
      actions(
        button('Import node & edge tables…', () =>
          openTableImport(),
        ),
        button('Generate network…', () =>
          openGenerator(),
        ),
      ),
      heading('Network file'),
      button('Open a network…', openNetwork),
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
    if(!library?.empty())body.append(fold('Diagnostics', ...diagnosticsView(controls,h)));
  }
}
function newDialog() {
  const body = dialog('New workspace'),
    name = el('input', null, 'field');
  name.value = 'Untitled workspace';
  name.setAttribute('aria-label', 'New workspace name');
  body.append(name,actions(button('Create workspace',workspaceAction(async()=>{
    await library.newDocument(name.value);close();show('workspace','contents');
  },'Created workspace'))));
  name.select();
}

function openTableImport() {
  tables(dialog('Import tables'),createFromGraph,library.empty()?'Import network':'Import as new workspace');
}
function openGenerator() {
  generator(dialog('Generate network'),createFromGraph,library.empty()?'Generate network':'Create workspace');
}
async function createFromGraph(name, graph) {
  transition = true;
  clearTimeout(draftTimer);

  try {
    await library.addGraph(name,graph);
    close();
    show('workspace', 'contents');
    stats();
    notice('Opened ' + library.current().name);
  } finally {
    transition = false;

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
      {
        const th = el('th');
        if (keys.includes(key)) th.append(markField(button(key, () => inspectField(scope,key), 'field-link'),key));
        else th.textContent = key;
        head.append(th);
      }
    const rows = t.createTBody();
    for (const item of items) {
      const r = rows.insertRow();
      r.dataset.id = item.id;
      const pick = event => {
        const toggle = event.metaKey || event.ctrlKey;
        const mode = toggle && selected().has(item.id) ? 'remove' :
          event.shiftKey || toggle ? 'add' : 'replace';
        h.behavior.selection[nodes ? 'selectNodes' : 'selectEdges']([item.id], {mode});
      };
      r.classList.toggle('selected', selected().has(item.id));
      // Keep the row mounted between clicks so all engines produce the double click.
      r.ondblclick = () => show('explore','inspect');
      r.onclick = event => { if (!event.target.closest('button')) pick(event); };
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
      button('Inspect selection', () => show('explore', 'inspect')),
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
  controls = createControls({show:(key,tab) => {
    const existing = panels.get(key);
    const refresh = existing && existing.tab === tab;
    show(key,tab);
    if (refresh) paint(existing,tab);
  },detach,openNetwork,onChange:() => {editTools?.(controls.get('inspector.edit',false)); scheduleDraft();}});
  controls.inspectField = inspectField;
  for (const [id, part] of Object.entries(sections)) {
    specs[id] = { name: part.name, tabs: { controls: 'Controls' } };
  }
  editTools = mountCanvasTools(h,show);
  const desktop = matchMedia('(min-width:801px)');
  const updateInsets = () => {
    const gap = 8;
    const extent = (id, dimension) => {
      const element = $(id);
      return desktop.matches && element.childElementCount ? element.getBoundingClientRect()[dimension] + gap : 0;
    };
    const bottom = extent('bottom', 'height');
    $('studio').style.setProperty('--bottom-space', bottom + 'px');
    const right = extent('right','width');
    const left = extent('left','width');
    const canvas = $('canvas-area');
    canvas.style.setProperty('--tool-left', left + 'px');
    canvas.style.setProperty('--tool-right', right + 'px');
    canvas.style.setProperty('--switch-width', $('document').offsetWidth + 'px');
    h.overlayInsets({ top:40, left, right:right + canvas.querySelector('.canvas-tool-corner').offsetWidth + gap, bottom });
  };
  const dockObserver = new ResizeObserver(updateInsets);
  for (const id of ['left', 'right', 'bottom', 'document']) dockObserver.observe($(id));
  desktop.addEventListener('change', updateInsets);
  let group = '';
  for (const [key, meta] of Object.entries(catalog)) {
    if (meta.group !== group) {
      group = meta.group;
      if (nav.size) $('nav').append(el('hr', null, 'navgroup'));
    }
    const b = button('', () => show(key,key === 'workspace' ? 'contents' : undefined), '');
    const shortName = {workspace:'Home', data:'Data', explore:'Inspector', analyze:'Analyze', style:'Mapping', motion:'Layout', scene:'Scene', output:'Export'}[key];
    b.title = meta.name;
    b.setAttribute('aria-label', meta.name);
    b.append(icon(key), el('span', shortName, 'nav-short'), el('span', meta.name, 'nav-long'));
    nav.set(key, b);
    $('nav').append(b);
  }
  const welcome=el('section',null,'workspace-empty');
  welcome.append(el('h2','Add a network'),
    button('Open network…',openNetwork,'home-primary'),
    button('Import tables…',openTableImport,'home-secondary'),
    button('Generate…',openGenerator,'home-secondary'));
  $('canvas-area').append(welcome);
  library = createLibrary({
    h,
    arrangement: arrangeSnapshot,
    arrange: restore,
    showEmpty:empty => {
      $('studio').toggleAttribute('data-empty',empty);
      $('graph').inert=empty;
      $('arrangements').disabled=empty;
      for(const [key,b] of nav)if(key!=='workspace')b.disabled=empty;
      if(empty)h.stopLayout();
    },
    installGraph: async graph => {
      await h.replaceNetwork(graph, {
        keepCamera: false,
      });
      if (graph) {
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
    onName: (name,kind) => {
      const chip=$('document');chip.firstElementChild.replaceWith(workspaceGlyph(kind));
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
  if (tool === 'home') show('workspace',route.get('tab'));
  else if (Object.hasOwn(specs, tool)) show(tool, route.get('tab'));
  stats();
  repaintDoc();
  $('document').onclick = workspaceMenu;
  $('arrangements').onclick = arrangementsMenu;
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
      editTools?.(controls.get('inspector.edit',false));
      const explore = panels.get('explore');
      if (explore && ['inspect','select'].includes(explore.tab)) paint(explore, explore.tab);

    }
  });
  h.on('network:replaced', () => {
    controls.parts.clear();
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
