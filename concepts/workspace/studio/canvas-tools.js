import { el, button } from './catalog.js';

// The editing glyphs match the Helios Web canvas toolbar.
const icons = {
  'delete-selection': '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  lasso: '<path d="M8 16c-3-1-5-3-5-6 0-4 4-6 9-6s9 3 9 7-4 7-10 7c-3 0-5-1-5-3 0-1 1-2 2-2 3 0 3 4 2 6l-2 3"/>',
  rectangle: '<rect x="3.5" y="5" width="17" height="14" rx="1" stroke-dasharray="3 3"/>',
  'move-nodes': `<circle cx="6.75" cy="10" r="2.75" stroke="currentColor" stroke-width="1.6"/>
  <path stroke="none" fill="currentColor" d="
    M9.24 6.85 A1.25 1.25 0 0 1 8.26 4.55
    C10.56 3.57 15.3 2.4 16.8 4.4 L19.2 7.6
    C20.8 9.7 21.7 11.9 21.8 14.1 Q21.8 14.7 21.4 15.1
    L17.9 18.6 Q17.4 19.1 16.7 19
    C15.6 18.9 14.5 18.7 13.2 18.2 C11 17.3 8 16.9 5.17 15.99
    A1.35 1.35 0 0 1 5.81 13.37 C8.5 14 12 14.6 13.9 14.78
    Q15.3 14.9 15.45 13.85 C14.7 12.6 15 10.6 16.75 9.85
    L15.3 7.9 C14.3 6.5 12.9 5.5 11.4 6 Z"/>
  <path stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M22.6 16.3 18.9 20"/>`,
  pointer: '<path d="m5 3 14 10-7 1-3 7Z"/>',
};

function editIcon(kind, deleting = false) {
  const element = kind === 'node'
    ? '<circle cx="9" cy="9.5" r="5.75"/>'
    : '<path d="M7 13.5l5.5-6.2"/><circle cx="14" cy="5.5" r="2.5"/>' +
      '<circle cx="5.5" cy="15.3" r="2.5" fill="none"/>';
  // Both tools share a lower-right badge anchor, including during Shift-delete.
  const badge = deleting ? '<path d="M14.5 18h7"/>' : '<path d="M14.5 18h7M18 14.5v7"/>';
  return element + badge;
}

const toolIcons = {
  Pointer:icons.pointer, 'Move nodes':icons['move-nodes'], Lasso:icons.lasso, Rectangle:icons.rectangle,
  'Add node':editIcon('node'), 'Add edge':editIcon('edge'), 'Delete selection':icons['delete-selection'],
  'Fit network':'<path d="M3 9V4h5m8 0h5v5m0 7v5h-5M8 21H3v-5"/>',
  'Pause layout':'<path d="M8 5v14m8-14v14" stroke-width="3"/>',
  'Run layout':'<path d="M7 4l13 8-13 8z"/>',
  'Zoom in':'<path d="M4 12h16m-8-8v16"/>', 'Zoom out':'<path d="M4 12h16"/>',
};
function glyph(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  svg.innerHTML = toolIcons[name];
  return svg;
}
export function mountCanvasTools(h, show) {
  const root = el('div',null,'canvas-tools');
  root.setAttribute('role','toolbar');
  root.setAttribute('aria-label','Canvas tools');
  const edit = el('div',null,'canvas-tool-row'), camera = el('div',null,'canvas-tool-column');
  const actions = el('div',null,'canvas-tool-actions');
  const corner = button('', null, 'canvas-tool-corner');
  corner.title = 'Helios Web menu';
  corner.setAttribute('aria-label','Helios Web menu');
  corner.setAttribute('aria-controls','helios-links');
  corner.setAttribute('aria-expanded','false');
  const links = el('nav',null,'helios-links');
  links.id = 'helios-links';
  links.setAttribute('aria-label','Helios Web links');
  links.popover = 'auto';
  for (const [label, href] of [
    ['Helios Web website','https://heliosweb.io/'],
    ['Open the app','https://heliosweb.io/app/'],
    ['Documentation','https://heliosweb.io/docs/'],
  ]) {
    const link = el('a',label);
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener';
    links.append(link);
  }
  corner.popoverTargetElement = links;
  links.addEventListener('beforetoggle', event => {
    const open = event.newState === 'open';
    corner.setAttribute('aria-expanded',String(open));
    if (open) {
      const rect = corner.getBoundingClientRect();
      links.style.right = (innerWidth - rect.right) + 'px';
      links.style.top = (rect.bottom + 4) + 'px';
    }
  });
  root.append(links);
  const mark = el('span',null,'mono-mark');
  corner.append(mark);
  actions.append(edit);
  root.append(actions,corner,camera);
  document.querySelector('#canvas-area').append(root);
  const add = (line, name, fn) => {
    const b = button('',fn,'canvas-tool');
    b.title = name;
    b.setAttribute('aria-label',name);
    b.append(glyph(name));
    line.append(b);
    return b;
  };
  const editActions = new Set(['Add node','Add edge','Delete selection']);
  for (const name of ['Delete selection','Add node','Add edge','Lasso','Rectangle','Move nodes','Pointer']) {
    const b = add(edit,name,() => {
      for (const other of edit.children) other.setAttribute('aria-pressed', String(other === b));
      if (name === 'Delete selection') { show('explore','inspect'); return; }
      h.behavior.selection.areaTool(['Lasso','Rectangle'].includes(name) ? name.toLowerCase() : 'off');
    });
    b.setAttribute('aria-pressed',String(name === 'Pointer'));
    b.hidden = editActions.has(name);
    if (b.hidden) b.dataset.edit = name;
  }
  // The dimension of the view. The button names the current one and opens the two choices
  // beside it.
  const dimension = button('',null,'canvas-tool dimension-tool');
  dimension.setAttribute('aria-haspopup','menu');
  dimension.setAttribute('aria-controls','dimension-menu');
  dimension.setAttribute('aria-expanded','false');
  const choices = el('div',null,'dimension-menu');
  choices.id = 'dimension-menu';
  choices.setAttribute('role','menu');
  choices.setAttribute('aria-label','Dimension');
  choices.popover = 'auto';
  dimension.popoverTargetElement = choices;
  let wanted = null, switching = false;
  // A switch moves the camera for a moment. A choice made meanwhile is applied after it.
  async function choose(mode) {
    choices.hidePopover();
    wanted = mode;
    sync();
    if (switching) return;
    switching = true;
    dimension.setAttribute('aria-busy','true');
    try {
      while (h.mode() !== wanted) await h.setMode(wanted);
    } finally {
      switching = false;
      wanted = null;
      dimension.removeAttribute('aria-busy');
      sync();
    }
  }
  for (const mode of ['2d','3d']) {
    const item = button(mode.toUpperCase(),() => choose(mode),'canvas-tool');
    item.setAttribute('role','menuitemradio');
    item.dataset.mode = mode;
    choices.append(item);
  }
  choices.addEventListener('beforetoggle', event => {
    const open = event.newState === 'open';
    dimension.setAttribute('aria-expanded',String(open));
    if (!open) return;
    // The choices lie beside the view arm, level with the button. Their frame is 3 px: a
    // border of 1 px and a padding of 2 px.
    const rect = dimension.getBoundingClientRect(), arm = camera.getBoundingClientRect();
    choices.style.right = (innerWidth - arm.left + 3) + 'px';
    choices.style.top = (rect.top - 3) + 'px';
  });
  choices.addEventListener('toggle', event => {
    if (event.newState === 'open') choices.querySelector('[aria-checked=true]').focus();
  });
  choices.addEventListener('keydown', event => {
    if (!event.key.startsWith('Arrow')) return;
    event.preventDefault();
    const other = [...choices.children].find(item => item !== document.activeElement);
    other.focus();
  });
  camera.append(dimension);
  root.append(choices);
  const fit = add(camera,'Fit network',() => {
    h.cameraControls({autoFit:true});
    h.requestFrameNetwork({animate:false});
  });
  const layout = add(camera,'Pause layout',() => {
    if (h.scheduler.getLayoutState() === 'stopped') h.startLayout();
    else h.stopLayout();
    sync();
  });
  function zoom(factor) {
    const pose = h.cameraPose();
    h.cameraControls({autoFit:false});
    h.setCameraPose(pose.mode === '3d' ? {distance:pose.distance/factor} :
      {zoom:pose.zoom*factor,pan2D: Array.from(pose.pan2D,n=>n*factor)}, {source:'ui'});
  }
  add(camera,'Zoom in',()=>zoom(1.25));
  add(camera,'Zoom out',()=>zoom(0.8));
  const sync = () => {
    const mode = wanted ?? h.mode(), shown = mode.toUpperCase();
    if (dimension.textContent !== shown) {
      dimension.textContent = shown;
      dimension.title = 'Dimension: ' + shown;
      dimension.setAttribute('aria-label',dimension.title);
      for (const item of choices.children) item.setAttribute('aria-checked',String(item.dataset.mode === mode));
    }
    fit.setAttribute('aria-pressed',String(h.cameraControls().autoFit));
    const name = h.scheduler.getLayoutState() === 'stopped' ? 'Run layout' : 'Pause layout';
    if (layout.title !== name) {
      layout.title=name; layout.setAttribute('aria-label',name); layout.replaceChildren(glyph(name));
    }
  };
  h.on('camera:change', sync);
  h.on('layout:state', sync);
  h.on('mode:changed', sync);
  sync();
  const inspect = button('',() => show('explore','inspect'),'selection-chip');
  inspect.hidden = true;
  actions.append(inspect);
  return enabled => {
    const state = h.behavior.selection.state;
    const count = state.selectedNodes.size + state.selectedEdges.size;
    inspect.hidden = !count;
    inspect.textContent = 'Inspect ' + count.toLocaleString();
    for (const b of edit.querySelectorAll('[data-edit]'))
      b.hidden = !enabled || (b.dataset.edit === 'Delete selection' &&
        !h.behavior.selection.state.selectedNodes.size && !h.behavior.selection.state.selectedEdges.size);
  };
}
