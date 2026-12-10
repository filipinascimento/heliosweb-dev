// An assignment board pairs attribute outlets with visual channels. Both endpoints
// are buttons so the same edit works with a pointer, touchscreen or keyboard.
import { el, button } from './catalog.js';
import { fieldColor } from './fields.js';
export function mappingBoard({ channels, attributes, selected, sourceFor, choose, connect, canConnect }) {
  const section = el('section',null,'mapping-board');
  const search = el('input');
  search.type = 'search';
  search.placeholder = 'Find attribute';
  search.setAttribute('aria-label','Find mapping attribute');
  const grid = el('div',null,'mapping-grid');
  const outlets = el('div',null,'map-field-list'), inlets = el('div',null,'map-channel-list');
  const sourceCol = el('div'), channelCol = el('div');
  sourceCol.append(el('h3','Attributes','group-label'),outlets);
  channelCol.append(el('h3','Visual channels','group-label'),inlets);
  const wires = document.createElementNS('http://www.w3.org/2000/svg','svg');
  wires.classList.add('map-wires'); wires.setAttribute('aria-hidden','true');
  grid.append(wires,sourceCol,channelCol);
  section.append(search,grid);
  const outputs = new Map(), inputs = new Map();
  let armed = null;
  const preview = document.createElementNS(wires.namespaceURI, 'path');
  preview.classList.add('wire-preview');
  function trace(event) {
    const source = outputs.get(armed);
    if (!source || !event.clientX) return;
    const origin = source.lastChild.getBoundingClientRect(), rect = grid.getBoundingClientRect();
    const x1 = origin.left + origin.width / 2 - rect.left, y1 = origin.top + origin.height / 2 - rect.top;
    const x2 = event.clientX - rect.left, y2 = event.clientY - rect.top, mid = (x1 + x2) / 2;
    preview.setAttribute('stroke',fieldColor(armed));
    preview.setAttribute('d',`M${x1} ${y1} C${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`);
    wires.append(preview);
  }
  grid.addEventListener('pointermove',trace);
  grid.addEventListener('dragover',trace);
  grid.addEventListener('pointerleave',() => preview.remove());
  function arm(name) {
    armed = name;
    preview.remove();
    for (const [field,b] of outputs) b.setAttribute('aria-pressed',String(field === name));
    for (const [id,dest] of inputs) dest.disabled = name != null && !canConnect(id,name);
    grid.classList.toggle('connecting', name != null);
  }
  attributes.forEach((name) => {
    const b = button('',() => arm(armed === name ? null : name),'map-socket');
    b.title = 'Connect ' + name + ' to a visual channel';
    b.setAttribute('aria-label','Attribute '+name);
    b.setAttribute('aria-pressed','false');
    b.draggable = true;
    b.ondragstart = e => { arm(name); e.dataTransfer.setData('text/plain',name); };
    b.ondragend = () => arm(null);
    b.style.setProperty('--socket',fieldColor(name));
    b.append(el('span',name),el('i'));
    outputs.set(name,b);
    outlets.append(b);
  });
  for (const [id,name] of Object.entries(channels)) {
    const mapped = sourceFor(id);
    const commit = () => {
      const module = section.closest('.module');
      if (armed == null) choose(id); else connect(id,armed);
      module?.querySelector('.map-channel-list [aria-pressed=true]')?.focus({preventScroll:true});
    };
    const b = button('',commit,'map-socket');
    b.setAttribute('aria-label',name+' channel');
    b.setAttribute('aria-pressed',String(selected === id));
    b.title = name + (mapped ? ' ← '+mapped : ' · fixed value');
    b.ondragover = e => { if (armed != null) e.preventDefault(); };
    b.ondrop = e => { e.preventDefault(); if (outputs.has(armed)) connect(id,armed); };
    b.style.setProperty('--socket',outputs.get(mapped)?.style.getPropertyValue('--socket') || '#687475');
    b.append(el('i'),el('span',name));
    inlets.append(b); inputs.set(id,b);
  }
  const draw = () => {
    if (!grid.isConnected) return;
    const g = grid.getBoundingClientRect(), fragment = document.createDocumentFragment();
    const visible = outlets.getBoundingClientRect();
    for (const [id,dst] of inputs) {
      const source = outputs.get(sourceFor(id));
      if (!source || source.hidden) continue;
      const srcBox = source.lastChild.getBoundingClientRect(), dstBox = dst.firstChild.getBoundingClientRect();
      const x1=srcBox.left+srcBox.width/2-g.left, x2=dstBox.left+dstBox.width/2-g.left;
      const y1=Math.max(visible.top,Math.min(visible.bottom,srcBox.top+srcBox.height/2))-g.top;
      const y2=dstBox.top+dstBox.height/2-g.top, mid=(x1+x2)/2;
      const path = document.createElementNS(wires.namespaceURI,'path');
      path.setAttribute('d',`M${x1} ${y1} C${mid} ${y1},${mid} ${y2},${x2} ${y2}`);
      path.setAttribute('stroke',source.style.getPropertyValue('--socket'));
      if (selected === id) path.classList.add('chosen');
      fragment.append(path);
    }
    wires.replaceChildren(fragment);
  };
  search.oninput = () => {
    arm(null);
    for (const [name,b] of outputs) b.hidden = !name.toLowerCase().includes(search.value.toLowerCase());
    draw();
  };
  section.onkeydown = e => { if (e.key === 'Escape') arm(null); };
  outlets.onscroll = draw;
  // Scope the observer to the mounted board, including when its dock is resized.
  const host = document.createElement('studio-map-board');
  host.append(section);
  host.drawConnections = draw;
  return host;
}
if (!customElements.get('studio-map-board')) customElements.define('studio-map-board',class extends HTMLElement {
  connectedCallback() {
    this.observer = new ResizeObserver(() => this.drawConnections());
    this.observer.observe(this);
  }
  disconnectedCallback() { this.observer?.disconnect(); }
});
