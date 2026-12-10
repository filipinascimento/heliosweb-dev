import { el, button } from './catalog.js';

const paths = {
  Pointer: 'M5 3l14 11-7-1-3 7z', 'Move nodes':'M4 9a3 3 0 1 0 6 0 3 3 0 0 0-6 0m6-3 5-2 5 6-4 8-8-3',
  Lasso: 'M6 16C0 10 5 3 13 4c12 0 10 14 0 14-8 0-6-6-3-4s1 6-3 7',
  Rectangle: 'M3 6h18v13H3z', 'Add node':'M4 9a5 5 0 1 0 10 0 5 5 0 0 0-10 0m11 8h7m-3.5-3.5v7',
  'Add edge':'M5 16 15 5m-11 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4m12-11a2 2 0 1 0 0-4 2 2 0 0 0 0 4m-1 10h7m-3.5-3.5v7',
  'Delete selection':'M5 6h14M8 6l1 14h6l1-14M10 3h4',
  'Fit network':'M3 9V4h5m8 0h5v5m0 7v5h-5M8 21H3v-5', 'Pause layout':'M8 5v14m8-14v14',
  'Run layout':'M7 4l13 8-13 8z', 'Zoom in':'M4 12h16m-8-8v16', 'Zoom out':'M4 12h16',
};
function glyph(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  const path = document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',paths[name]);
  if (name === 'Rectangle') path.setAttribute('stroke-dasharray','3 2');
  svg.append(path);
  return svg;
}
export function mountCanvasTools(h, show) {
  const root = el('div',null,'canvas-tools');
  root.setAttribute('role','toolbar');
  root.setAttribute('aria-label','Canvas tools');
  const edit = el('div',null,'canvas-tool-row'), camera = el('div',null,'canvas-tool-column');
  const actions = el('div',null,'canvas-tool-actions');
  const corner = el('a',null,'canvas-tool-corner');
  corner.href = 'https://heliosweb.io/';
  corner.target = '_blank';
  corner.rel = 'noopener';
  corner.title = 'Helios Web';
  const mark = el('img');
  mark.src = '/docs/assets/helios-mark.svg';
  mark.alt = 'Helios Web';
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
    fit.setAttribute('aria-pressed',String(h.cameraControls().autoFit));
    const name = h.scheduler.getLayoutState() === 'stopped' ? 'Run layout' : 'Pause layout';
    if (layout.title !== name) {
      layout.title=name; layout.setAttribute('aria-label',name); layout.replaceChildren(glyph(name));
    }
  };
  h.on('camera:change', sync);
  h.on('layout:state', sync);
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
