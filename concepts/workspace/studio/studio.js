import { measureDockSlots } from './dock-slots.js';
import { desktopLayout } from './workspace-layout.js';
import { mountAdaptiveTabs } from './adaptive-tabs.js';
import {homeView,workspaceGlyph} from './home-view.js';
import {loadExample} from './workspace-examples.js';
import { createGraph } from './graph.js';
import { registerBuiltinPanels } from './builtin-panels.js';
import { cancelAnalysis } from './analysis-view.js';
import { getPanel, listPanels, onPanelRegistration } from './panel-registry.js';
import { icon, tabIcon, el, button, fold } from './catalog.js';
import { createControls } from './controls.js';
import { diagnosticsView } from './view-views.js';
import { enablePanelDragging } from './panel-drag.js';
import { enableFloatResizing } from './float-resize.js';
import { mountDockResizers, horizontalDock, dockLimits } from './dock-resize.js';
import { mountPhoneSheet } from './phone-sheet.js';
import { mountInnerScrollHints, mountScrollHints } from './scroll-hints.js';
import { createRowEnds } from './row-ends.js';
import { setupPanelSurface } from './panel-surface.js';
import { mountCanvasTools } from './canvas-tools.js';
import { mountDataTable } from './data-table.js';
import { tables, generator } from './import.js';
import { createLibrary } from './workspaces.js';
import { workspaceOverview } from './workspace-overview.js';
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
registerBuiltinPanels({ workspaceView, table, exportView });
const sectionOf = id => {
  const definition = getPanel(id);
  return definition?.owner ? definition : undefined;
};
const panelIcon = id => {
  const owner = sectionOf(id)?.owner || id;
  return icon(owner,getPanel(owner)?.iconPath);
};
const panelSurface = setupPanelSurface($('studio'));
const phoneSheet = mountPhoneSheet($('studio'));
// The navigation scrolls as a whole rail on a desktop and as a strip of tools on a phone.
// The rail itself scrolls, so its hints lie in a layer over the workspace.
const railHintLayer = el('div', null, 'rail-hints');
$('studio').append(railHintLayer);
const railHints = [
  mountScrollHints($('library'), { host: railHintLayer, axes: ['y'] }),
  mountScrollHints($('nav'), {
    host: railHintLayer,
    axes: ['x'],
    content: () => [...$('nav').querySelectorAll('button')],
  }),
];
// A column of stacked panels scrolls as one, so its hints sit over the column.
const columnHintLayer = el('div', null, 'column-hints');
$('studio').append(columnHintLayer);
const columnHints = ['left', 'right'].map((side) =>
  mountScrollHints($(side), { host: columnHintLayer, axes: ['y'] }),
);
function refreshColumnHints() {
  for (const hints of columnHints) hints.refresh();
}
const placements = new Map();
const rowEnds = createRowEnds($('studio'), scheduleDraft);
const rowHeights = {};
function setRowHeight(side, value) {
  rowHeights[side] = Number.isFinite(value) ? Math.max(96, Math.round(value)) : undefined;
  const property = '--' + side + '-height';
  if (rowHeights[side] == null) $('studio').style.removeProperty(property);
  else $('studio').style.setProperty(property, rowHeights[side] + 'px');
}
// A workspace can be opened and saved before its host loads an optional panel.
const awaitingRegistration = new Map();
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
let revision = 0, dirty = false;
function saveIndicator(state) {
  const save = $('save');
  save.dataset.state = state;
  const labels = {saved:'Saved',dirty:'Unsaved',draft:'Draft',saving:'Saving…',error:'Retry save'};
  $('save-label').textContent = labels[state];
  const stamp = library?.current()?.saved?.modified;
  save.title = {
    saved: stamp ? 'Workspace saved at ' + new Date(stamp).toLocaleTimeString() : 'Workspace saved',
    dirty:'Unsaved changes · Save workspace',
    draft:'Local recovery draft kept · Save workspace',
    saving:'Saving workspace…',error:'Save failed · Retry',
  }[state];
  save.querySelector('path').setAttribute('d',state === 'saved' ? 'M3 12l6 6L21 5' :
    'M5 3h12l3 3v15H4V3z M8 3v6h8V3 M8 20v-7h8v7');
}
function queueDraft() {
  if (localStorage.getItem('helios-studio.autodraft') === 'off') return;
  clearTimeout(draftTimer);
  const before = revision;
  draftTimer = setTimeout(() => {
    if (transition || !dirty || revision !== before) return;
    run(async () => {
      await library.draft();
      if (dirty && revision === before) saveIndicator('draft');
    })();
  },1500);
}
function scheduleDraft() {
  if (!ready || transition) return;
  dirty = true;
  revision++;
  saveIndicator('dirty');
  queueDraft();
}
async function saveCurrent() {
  const before = revision, id = library.current().id;
  clearTimeout(draftTimer);
  saveIndicator('saving');
  try {
    await library.save();
  } catch (error) {
    saveIndicator('error');
    throw error;
  }
  if (id !== library.current().id) return;
  if (before === revision) {dirty = false; saveIndicator('saved');}
  notice('Saved workspace');
}
function adopted(record) {
  revision++;
  dirty = !!record.draft;
  saveIndicator(dirty ? 'draft' : 'saved');
  previousArrangement = null;
}
function panelState(p) {
  return {
    key: p.key, tab: p.tab, dock: p.dock, pinned: p.pinned, width: p.width,
    x: p.x, y: p.y, height: p.height,
  };
}
function arrangeSnapshot() {
  return {
    focus: focusKey,
    navExpanded: document.body.classList.contains('nav-expanded'),
    settings: controls.snapshot(),
    rowHeights: {...rowHeights},
    rowEnds: rowEnds.snapshot(),
    placements: [...placements.values()],
    panels: [...document.querySelectorAll('.dock > .module, #floats > .module')]
      .map((box) => panelState(panels.get(box.dataset.key))).concat([...awaitingRegistration.values()]),
  };
}
function restore(a) {
  if (!Array.isArray(a?.panels)) return;
  for (const p of [...panels.values()]) hide(p.key);
  placements.clear();
  setRowHeight('bottom',a.rowHeights?.bottom ?? a.bottomHeight);
  setRowHeight('top',a.rowHeights?.top);
  rowEnds.restore(a.rowEnds);
  awaitingRegistration.clear();
  controls.restore(a.settings);
  h.editing(controls.get('inspector.edit',false));
  setNavExpanded(a.navExpanded === true);
  for (const item of [...(a.placements || []), ...a.panels]) {
    if (typeof item?.key === 'string') placements.set(item.key, item);
  }
  for (const item of a.panels) {
    if (getPanel(item?.key)) openPanel(item.key, item.tab);
    else if (typeof item?.key === 'string') awaitingRegistration.set(item.key,item);
  }
  for (const key of panels.keys()) if (sectionOf(key)) refreshOwner(key);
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
  p.lifetime?.abort();
  placements.set(key, panelState(p));
  p.releaseTabs?.();
  for (const hints of p.hints) hints.release();
  p.box.remove();
  panels.delete(key);
  refreshColumnHints();
  if (sectionOf(key)) refreshOwner(key);
}
function setPinned(p, value) {
  p.pinned = value;
  p.pin.setAttribute('aria-pressed', String(value));
  p.pin.title = value ? 'Unpin panel' : 'Keep panel open';
}
function place(p, dock, x, y) {
  p.dock = ['left', 'right', 'top', 'bottom', 'float'].includes(dock) ? dock : 'right';
  p.box.classList.toggle('floating', p.dock === 'float');
  p.box.dataset.dock = p.dock;
  const host = $(p.dock === 'float' ? 'floats' : p.dock);
  const neighbor = [...host.children].find(box => box !== p.box);
  if (neighbor && ['left', 'right'].includes(p.dock)) p.width = panels.get(neighbor.dataset.key).width;
  host.append(p.box);
  p.box.style.width = p.width + 'px';
  p.x = x;
  p.y = y;
  if (p.dock === 'float') fitFloat(p);
  else {
    for (const property of ['left', 'top', '--float-top', '--float-height']) p.box.style.removeProperty(property);
    p.box.removeAttribute('data-sized');
  }
  refreshColumnHints();
}
// A floating panel keeps at least this much of itself inside the window.
const floatMinHeight = 160;
// Show a floating panel at its chosen position, or as near to it as the window allows. The
// position itself is kept, so the panel returns there when the window grows again.
function fitFloat(p) {
  const left = Math.max(0, Math.min(innerWidth - Math.min(p.width, innerWidth), p.x ?? innerWidth * 0.3));
  const top = Math.max(0, Math.min(innerHeight - floatMinHeight - 8, p.y ?? 80));
  p.box.style.left = left + 'px';
  p.box.style.top = top + 'px';
  // The style sheet ends the panel above the bottom edge, where its content scrolls.
  p.box.style.setProperty('--float-top', top + 'px');
  // A height chosen with the corner grip. Without one the panel is as tall as its content.
  p.box.toggleAttribute('data-sized', p.height > 0);
  if (p.height > 0) p.box.style.setProperty('--float-height', p.height + 'px');
  else p.box.style.removeProperty('--float-height');
}
addEventListener('resize', () => {
  for (const p of panels.values()) if (p.dock === 'float') fitFloat(p);
});
function refreshOwner(key) {
  const part = sectionOf(key);
  const owner = panels.get(part.owner);
  if (owner?.tab === part.tab) paint(owner, owner.tab);
}
function detach(key) {
  const part = sectionOf(key);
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
function resizeDock(p, size) {
  if (horizontalDock(p.dock)) {
    setRowHeight(p.dock,size);
    return;
  }
  const group = p.dock === 'float' ? [p] : [...panels.values()].filter(other => other.dock === p.dock);
  for (const member of group) {
    member.width = Math.max(240, Math.min(650, Math.round(size)));
    member.box.style.width = member.width + 'px';
  }
}
function placement(p) {
  const body = dialog(getPanel(p.key).name);
  const destinations = el('div',null,'dock-choices');
  body.append(destinations);
  for (const [dest, name] of [
    ['left', 'Attach left'],
    ['right', 'Attach right'],
    ['top', 'Attach above graph'],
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
  const rowDock = horizontalDock(p.dock);
  [size.min,size.max] = dockLimits($('studio'),p.dock);
  size.value = rowDock ? $(p.dock).offsetHeight : p.width;
  size.setAttribute('aria-label', rowDock ? 'Dock height' : p.dock==='float' ? 'Panel width' : 'Dock width');
  size.oninput = () => {
    resizeDock(p,Number(size.value));
    scheduleDraft();
  };
  body.append(heading(rowDock ? 'Height' : 'Width'), size);
  if (['top','bottom'].includes(p.dock)) body.append(...rowEnds.options(p.dock));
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
  if (sectionOf(p.key)) {
    const {owner, tab} = sectionOf(p.key);
    body.append(row('Return to ' + getPanel(owner).name, '', () => {
      close(); hide(p.key); show(owner, tab);
    }));
  } else {
    const parts = Object.keys(getPanel(p.key).sections || {});
    if (parts.length) body.append(heading('Open as separate panel'));
    for (const id of parts) body.append(row(getPanel(id).name, panels.has(id) ? 'Open' : '↗', () => {
      close(); detach(id);
    }));
  }
}
function openPanel(key, tab) {
  const spec = getPanel(key);
  let p = panels.get(key);
  if (!p) {
    const box = el('section', null, 'module'),
      header = el('div', null, 'module-head'),
      tabs = el('div', null, 'tabs'),
      content = el('div', null, 'module-content'),
      body = el('studio-columns', null, 'toolbody');
    const saved = placements.get(key);
    p = { key, box, tabs, body, width: Math.max(240, Math.min(650, saved?.width || spec.width || 322)), height: saved?.height > 0 ? saved.height : null, pinned: false, tab: null };
    const pin = button('', () => { setPinned(p, !p.pinned); scheduleDraft(); }, 'pin');
    pin.append(icon('pin'));
    pin.setAttribute('aria-label', 'Keep ' + spec.name + ' open');
    p.pin = pin;
    setPinned(p, saved?.pinned === true);
    panels.set(key, p);
    box.dataset.key = key;
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', spec.name);
    content.id = 'studio-content-' + key;
    if (Object.keys(spec.tabs).length > 1) content.setAttribute('role','tabpanel');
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
    const sizeSheet = button('', () => phoneSheet.cycle(), 'sheet-size');
    sizeSheet.append(icon('sheet-height'));
    sizeSheet.title = 'Change sheet height · ' + phoneSheet.size();
    sizeSheet.setAttribute('aria-label', sizeSheet.title);
    // On a phone the title row resizes the sheet, as the grip above it does.
    header.addEventListener('pointerdown', event => {
      if (!event.target.closest('button, .tabs')) phoneSheet.drag(event);
    });
    const identity = el('div', null, 'panel-identity');
    const title = el('h1', spec.name);
    title.title = spec.name;
    title.setAttribute('aria-label', spec.name);
    identity.append(panelIcon(key), title);
    const actions = el('div', null, 'panel-actions');
    actions.append(sizeSheet, pin, menu, x);
    header.append(identity, tabs, actions);
    enablePanelDragging(p,header,{ place, focus, rowBounds:rowEnds.bounds, commit:moved => {setPinned(moved,true); scheduleDraft();} });
    identity.title = header.title;
    header.removeAttribute('title');
    box.append(header, content);
    enableFloatResizing(p, {
      limits: (frame) => ({
        width: [240, Math.min(650, innerWidth - frame.left)],
        height: [floatMinHeight, innerHeight - frame.top - 8],
      }),
      apply: (sized) => { sized.box.style.width = sized.width + 'px'; fitFloat(sized); },
      commit: scheduleDraft,
    });
    tabs.hidden = Object.keys(spec.tabs).length < 2;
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
      const glyph = tabIcon(id,spec.tabIcons?.[id]);
      if (glyph) {
        b.setAttribute('aria-label',label);
        b.replaceChildren(glyph,el('span',label));
        b.classList.add('illustrated-tab');
      }
      b.setAttribute('role', 'tab');
      b.id = 'studio-tab-' + key + '-' + id;
      b.setAttribute('aria-controls', content.id);
      b.dataset.tab = id;
      tabs.append(b);
    }
    p.releaseTabs = mountAdaptiveTabs(tabs);
    p.hints = [
      mountScrollHints(content, { host: box }),
      mountScrollHints(tabs, { host: box, axes: ['x'] }),
      mountInnerScrollHints(content),
    ];
  }
  const remembered = tab || p.tab || placements.get(key)?.tab;
  const resolved = spec.resolveTab ? spec.resolveTab(remembered,controls) : remembered;
  const target = Object.hasOwn(spec.tabs,resolved) ? resolved : Object.keys(spec.tabs)[0];
  if (target !== p.tab || (tab && resolved !== tab)) paint(p,target);
  return p;
}
function show(key, tab) {
  if(library?.empty() && key!=='workspace'){key='workspace';tab='contents';}
  if (phoneSheet.size() === 'peek') phoneSheet.set('half');
  const p = panels.get(key);
  if (!p)
    for (const other of [...panels.values()])
      if (!other.pinned) hide(other.key);
  const visible = openPanel(key, tab);
  focus(key);
  reveal(visible.box);
  scheduleDraft();
}
// Bring a panel into view. In a column that scrolls as one, a panel that is partly out of
// view starts at the top of the column.
function reveal(box) {
  const column = box.parentElement;
  const frame = box.getBoundingClientRect();
  const view = column.getBoundingClientRect();
  const cut =
    column.scrollHeight > column.clientHeight + 1 &&
    (frame.top < view.top - 1 || frame.bottom > view.bottom + 1);
  if (cut) box.scrollIntoView({ block: 'start', inline: 'nearest' });
  else box.querySelector('.module-head').scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function paint(p, tab) {
  p.lifetime?.abort();
  p.lifetime = new AbortController();
  p.body.onSelection = null;
  p.tab = tab;
  p.box.dataset.tab = tab;
  for (const b of p.tabs.children) {
    const selected = b.dataset.tab === tab;
    b.setAttribute('aria-selected', String(selected));
    b.tabIndex = selected ? 0 : -1;
    if (selected && !p.tabs.hidden) p.body.parentElement.setAttribute('aria-labelledby', b.id);
  }
  p.body.replaceChildren();
  const { key, body } = p;
  const context = { body, tab, ui:controls, helios:h, signal:p.lifetime.signal };
  const section = sectionOf(key);
  if (section) {
    if (!controls.parts.has(key)) {
      // Restore a detached section even when its owner is closed in this workspace.
      const scratch = new AbortController();
      try {
        getPanel(section.owner).render({...context,body:el('div'),tab:section.tab,signal:scratch.signal});
      } finally { scratch.abort(); }
    }
    const part = controls.parts.get(key);
    if (part) body.append(part);
    return;
  }
  getPanel(key).render(context);
  for (const child of [...body.children]) {
    const part = child.dataset.section;
    if (part && panels.has(part) && sectionOf(part)?.owner === key) {
      child.replaceWith(row(getPanel(part).name,'Show panel ↗',() => {
        focus(part);
        panels.get(part).pin.focus();
      }));
      panels.get(part).body.append(child);
    }
  }
}

function openNetwork() {
  const input = el('input');
  input.type = 'file';
  input.accept = '.xnet,.zxnet,.bxnet,.gml,.gt,.gt.zst';
  input.onchange = workspaceAction(async () => {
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
    await saveCurrent();close();
  },'Saved workspace')));
  input.select();
}
function renderHome(body,fromDrawer=false){
  const leave=()=>{if(fromDrawer)$('workspace-drawer').hidePopover();};
  homeView({body,library,
    onOpen:item=>workspaceAction(async()=>{leave();await library.open(item.id);})(),
    onExample:sample=>workspaceAction(async()=>{leave();await library.openExample(sample,loadExample);})(),
    onManage:item=>{leave();manageDocument(item);},onNew:()=>{leave();newDialog();},onImport:()=>{leave();pickWorkspace();}});
}
window.addEventListener('studio:storage-upgrade-blocked',()=>{
  $('notice').hidden=false;
  $('notice').textContent='Close other Helios Studio tabs to update the workspace library.';
});
function configureWorkspaceDrawer() {
  const trigger = $('document'), drawer = $('workspace-drawer');
  trigger.popoverTargetElement = drawer;
  const drawerHints = mountScrollHints($('workspace-list'), { host: drawer, axes: ['y'] });
  drawer.addEventListener('toggle', () => drawerHints.refresh());
  const position = () => {
    const rect = trigger.getBoundingClientRect();
    if (!desktopLayout.matches) {
      drawer.style.left = '6px';
      drawer.style.top = 'auto';
      drawer.style.bottom = (innerHeight - rect.top + 5) + 'px';
    } else {
      drawer.style.left = (rect.right + 7) + 'px';
      drawer.style.top = Math.max(5,rect.top) + 'px';
      drawer.style.bottom = 'auto';
    }
  };
  drawer.addEventListener('beforetoggle', event => {
    const open = event.newState === 'open';
    trigger.setAttribute('aria-expanded',String(open));
    if (!open) return;
    position();
    $('workspace-list').replaceChildren();
    renderHome($('workspace-list'),true);
  });
  $('close-workspaces').onclick = () => drawer.hidePopover();
  window.addEventListener('resize', () => { if (drawer.matches(':popover-open')) position(); });
}
let previousArrangement;
function arrangementsMenu() {
  const body = dialog('Arrange workspace');
  body.append(panelSurface.control());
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
  body.append(row('Reset arrangement','Restore the default panel positions and widths',() => {
    previousArrangement = arrangeSnapshot();
    restore({settings:controls.snapshot(),focus:'workspace',panels:[{key:'workspace',tab:'contents',dock:'right'}]});
    close();scheduleDraft();
  }));
  if (previousArrangement) body.append(row('Undo arrangement','',() => {
    const before = previousArrangement;
    previousArrangement = null;
    restore({...before,settings:controls.snapshot()});close();scheduleDraft();
  }));
}
function workspaceView(body, tab, signal) {
  const doc = library?.current();
  if (tab === 'debug') {
    body.append(...diagnosticsView(controls,h));
    return;
  }
  if (tab === 'contents' || tab === 'documents') {
    if (doc) workspaceOverview(body,{
      doc, network:library.empty() ? null : h.network,
      rename:name => library.rename(name), changed:scheduleDraft,
      notice, arrangements:arrangementsMenu, recovery:recoveryToggle, signal,
    });
  } else if (tab === 'import') {
    const sections = el('studio-columns', null, 'dock-sections');
    sections.append(
      controls.group('Network file',button('Open a network…', openNetwork),
        el('p', 'XNet, BXNet, ZXNet, GML or GT.', 'meta')),
      controls.group('Workspace file',button('Open a workspace…', pickWorkspace)),
      controls.group('Create',actions(
        button('Import node & edge tables…',openTableImport),
        button('Generate network…',openGenerator),
        button('New network…',newDialog),
      )),
    );
    body.append(sections);
  } else {
    body.append(heading('Saved revisions'));
    if (doc) {
      body.append(
        row(
          'Last explicit save',
          new Date(doc.saved.modified).toLocaleTimeString(),
          workspaceAction(async()=>{await library.revert(); adopted(library.current());}, 'Restored last save'),
        ),
      );
      if (doc.previous)
        body.append(
          row(
            'Previous save',
            new Date(doc.previous.modified).toLocaleTimeString(),
            workspaceAction(
              async()=>{await library.previous(); adopted(library.current());},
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
    if(!library?.empty())body.append(fold('Diagnostics', ...diagnosticsView(controls,h)));
  }
}
function recoveryToggle() {
  const check = el('input');
  check.type = 'checkbox';
  check.checked = localStorage.getItem('helios-studio.autodraft') !== 'off';
  check.onchange = () => {
    localStorage.setItem('helios-studio.autodraft',check.checked?'on':'off');
    clearTimeout(draftTimer);
    if (check.checked && dirty) queueDraft();
  };
  const label = el('label',null,'workspace-recovery');
  label.append(check,document.createTextNode('Keep a local recovery draft'));
  return label;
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
function table(body, tab, signal) {
  mountDataTable(body,tab,h,{signal,inspect:()=>show('explore','inspect'),inspectField});
}
function renderNavigation() {
  const active = document.activeElement?.dataset.panel;
  const groups = new Map();
  // Keep Home first even when a host registers an extension before Studio starts.
  for (const definition of [getPanel('workspace'), ...listPanels().filter(panel => panel.id !== 'workspace')]) {
    if (!groups.has(definition.group)) groups.set(definition.group,[]);
    groups.get(definition.group).push(definition);
  }
  const items = document.createDocumentFragment();
  for (const definitions of groups.values()) {
    if (items.childElementCount) items.append(el('hr',null,'navgroup'));
    for (const {id,name,shortName,openTab} of definitions) {
      let b = nav.get(id);
      if (!b) {
        b = button('',() => show(id,openTab),'');
        b.dataset.panel = id;
        b.title = name;
        b.setAttribute('aria-label',name);
        b.append(panelIcon(id),el('span',shortName,'nav-short'),el('span',name,'nav-long'));
        nav.set(id,b);
      }
      b.disabled = Boolean(library?.empty() && id!=='workspace');
      items.append(b);
    }
  }
  $('panel-links').replaceChildren(items);
  for (const hints of railHints) hints.refresh();
  focus(focusKey);
  if (active) nav.get(active)?.focus();
}

async function start() {
  h = await createGraph();
  controls = createControls({show:(key,tab) => {
    const existing = panels.get(key);
    const refresh = existing && existing.tab === tab;
    show(key,tab);
    if (refresh) paint(existing,tab);
  },detach,openNetwork,onChange:scheduleDraft});
  controls.inspectField = inspectField;
  controls.changed = scheduleDraft;
  editTools = mountCanvasTools(h,show);
  // The dimension changes from the canvas toolbar, the scene panel and the camera view. Its
  // saved setting and its switch follow the view.
  h.on('mode:changed', event =>
    controls.follow('scene.dim', h.mode().toUpperCase(), event.detail?.previousMode?.toUpperCase()));
  h.on('editing:changed', () => editTools(h.editing()));
  editTools(h.editing());
  const desktop = desktopLayout;
  const memberOf = side => [...panels.values()].find(p => p.dock===side);
  const grips = mountDockResizers($('studio'), {
    requestedSize: side => horizontalDock(side) ? rowHeights[side] : memberOf(side)?.width,
    resize: (side,size) => { const p=memberOf(side); if(p) resizeDock(p,size); },
    commit: scheduleDraft,
  });
  const updateInsets = () => {
    measureDockSlots($('studio'), desktop.matches);
    if (desktop.matches) rowEnds.updateOverlap();
    const gap = 8;
    const extent = id => desktop.matches ? $(id).getBoundingClientRect().width : 0;
    const right = extent('right'), left = extent('left');
    $('studio').style.setProperty('--left-width', left + 'px');
    $('studio').style.setProperty('--right-width', right + 'px');
    const canvas = $('canvas-area');
    canvas.style.setProperty('--tool-left', left + 'px');
    canvas.style.setProperty('--tool-right', right + 'px');
    grips.update();
    const frame = canvas.getBoundingClientRect();
    const surface = $('graph').getBoundingClientRect();
    canvas.style.setProperty('--tool-frame-height', frame.height + 'px');
    h.overlayInsets({
      top:8 + frame.top - surface.top,
      left:left + frame.left - surface.left,
      right:right + surface.right - frame.right + canvas.querySelector('.canvas-tool-corner').offsetWidth + gap,
      bottom:surface.bottom - frame.bottom,
    });
  };
  // A side measurement can resize both rows. Update after the observer pass.
  let dockFrame = 0;
  function scheduleInsets() {
    if (dockFrame) return;
    dockFrame = requestAnimationFrame(() => { dockFrame = 0; updateInsets(); });
  }
  const dockObserver = new ResizeObserver(scheduleInsets);
  for (const id of ['left', 'right', 'top', 'bottom', 'canvas-area', 'library']) dockObserver.observe($(id));
  const membership = new MutationObserver(scheduleInsets);
  for (const id of ['left', 'right', 'top', 'bottom']) membership.observe($(id), {childList:true});
  desktop.addEventListener('change', scheduleInsets);
  renderNavigation();
  onPanelRegistration(() => {
    for (const [key,item] of awaitingRegistration) {
      if (!getPanel(key)) continue;
      awaitingRegistration.delete(key);
      openPanel(key,item.tab);
      if (sectionOf(key)) refreshOwner(key);
    }
    renderNavigation();
    if (!focusKey && panels.size) focus([...panels.keys()].at(-1));
  });
  const welcome=el('section',null,'workspace-empty');
  welcome.append(el('h2','Add a network'),
    button('Open network…',openNetwork,'home-primary'),
    button('Import tables…',openTableImport,'home-secondary'),
    button('Generate…',openGenerator,'home-secondary'));
  $('canvas-area').append(welcome);
  library = createLibrary({
    h, onAdopt:adopted, isDirty:()=>dirty,
    arrangement: arrangeSnapshot,
    arrange: restore,
    showEmpty:empty => {
      $('studio').toggleAttribute('data-empty',empty);
      $('graph').inert=empty;
      $('arrangements').disabled=empty;
      $('save-network').disabled=empty;
      for(const [key,b] of nav)if(key!=='workspace')b.disabled=empty;
      if (empty) {
        cancelAnalysis(h.network);
        h.stopLayout();
      }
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
  else if (getPanel(tool)) show(tool, route.get('tab'));
  stats();
  repaintDoc();
  configureWorkspaceDrawer();
  $('arrangements').onclick = arrangementsMenu;
  $('save').onclick = run(saveCurrent);
  $('open-network').onclick = openNetwork;
  $('save-network').onclick = () => show('output','network');
  $('fold').onclick = () => {
    setNavExpanded(!document.body.classList.contains('nav-expanded'));
    scheduleDraft();
  };
  $('reopen').onclick = () => document.body.classList.toggle('mobile-nav');
  h.behavior.selection.on('change', (e) => {
    const reason = e.detail?.reason;
    // The selection behavior also reports every network attribute write, including renderer bookkeeping.
    if (['node-selection','edge-selection','node-selection-set','edge-selection-set','clear',
        'selector-rules','restore-attribute','options','binding'].includes(reason)) {
      scheduleDraft();
      stats();
      panels.get('data')?.body.onSelection?.();
      editTools?.(h.editing());
      const explore = panels.get('explore');
      if (explore && ['inspect','select'].includes(explore.tab)) paint(explore, explore.tab);

    }
  });
  let networkListeners;
  const observeNetwork = () => {
    networkListeners?.abort();
    networkListeners = new AbortController();
    const options = {signal:networkListeners.signal};
    h.network.on('topology:changed',scheduleDraft,options);
    h.network.on('attribute:changed',event => {
      if (!String(event.detail?.name || '').startsWith('_helios_')) scheduleDraft();
    },options);
  };
  observeNetwork();
  h.on('network:replaced', () => {
    observeNetwork();
    controls.parts.clear();
    stats();
    for (const p of panels.values()) paint(p, p.tab);
    scheduleDraft();
  });
  h.on('camera:move', event => {
    if (['user','interaction','ui'].includes(event.detail?.origin)) scheduleDraft();
  });
  document.addEventListener('click', event => {
    if (event.target.closest('.simulation-controls button,.start-force,.canvas-tool-column button:not([aria-haspopup])')) scheduleDraft();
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
