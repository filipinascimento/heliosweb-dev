import { StudioColumns } from './column-layout.js';
import { orbitAxisDirection } from './light-direction.js';

// These views use graph behaviors for their data. All presentation belongs to Studio.
function textNode(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function numberControl(ui, key, initial, limits, commit) {
  const input = ui.number(key, initial, limits);
  input.addEventListener('change', event => {
    const field = event.target;
    if (field.value !== '' && field.validity?.valid !== false) commit(Number(field.value));
  });
  return input;
}

function layoutBinding(ui, layout, algorithm, binding) {
  const key = 'layout.' + algorithm + '.' + binding.key;
  const value = binding.get?.();
  const change = next => layout.parameter(binding.key, next);
  let control;
  switch (binding.type) {
    case 'boolean':
      control = ui.toggle(key, value === true, change);
      break;
    case 'select':
      control = ui.select(key, binding.options.map(o => [o.value, o.label]), value, change);
      break;
    case 'display':
      control = textNode('output', binding.format ? binding.format(value) : String(value ?? '—'));
      break;
    default:
      control = numberControl(ui, key, Number.isFinite(value) ? value : 0, {
        min: binding.inputMin ?? binding.min, max: binding.inputMax ?? binding.max, step: binding.step ?? 'any',
        sliderMin: binding.sliderMin ?? binding.min, sliderMax: binding.sliderMax ?? binding.max, scale: binding.scale,
      }, change);
  }
  return ui.row(binding.label || binding.key, control);
}

function simulationIcon(kind) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  const marks = {
    play: '<path d="M8 5.5v13l10-6.5z" fill="currentColor"/>',
    pause: '<g fill="currentColor"><rect x="7" y="5.5" width="4" height="13" rx=".75"/><rect x="13" y="5.5" width="4" height="13" rx=".75"/></g>',
    reheat: '<path d="M12 3c1 4 5.8 6.5 5.8 11.3a5.8 5.8 0 1 1-11.6 0c0-2.6 1.8-4.8 3.7-6.7-.2 2.8.5 3.7 1.7 4.2 1.4-2.6 1.4-5.7.4-8.8Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  };
  svg.innerHTML = marks[kind];
  return svg;
}

// Sampling is scoped to the mounted panel. Closing it stops the monitor without touching the layout.
class LayoutMonitor extends HTMLElement {
  configure(layout, descriptor, ui) {
    this.layout = layout;
    this.temperature = descriptor.bindings.find(binding => binding.key === 'alphaCurrent' && binding.type === 'display');
    this.samples = [];
    this.run = ui.action('Run layout', () => {
      if (layout.runState() === 'stopped') this.heat();
      else layout.stop('studio:layout');
      this.update(true);
    });
    this.reheat = ui.action('Reheat', () => { this.heat(); this.update(true); });
    this.reheat.replaceChildren(simulationIcon('reheat'));
    this.reheat.setAttribute('aria-label','Reheat layout');
    this.reheat.title = 'Reheat layout';
    this.reheat.classList.add('simulation-button');
    this.run.classList.add('simulation-button');
    this.state = textNode('span', '', 'simulation-state');
    // Both lines use the columns of a setting row: the state and the name stand with the
    // labels, the buttons and the reading with the controls.
    const buttons = document.createElement('div');
    buttons.className = 'simulation-buttons';
    buttons.append(this.run, this.reheat);
    const commands = document.createElement('div');
    commands.className = 'simulation-controls control-row';
    commands.append(this.state, buttons);
    this.append(commands);
    if (this.temperature) {
      const chart = document.createElementNS('http://www.w3.org/2000/svg','svg');
      chart.setAttribute('viewBox','0 0 120 24');
      chart.setAttribute('preserveAspectRatio','none');
      chart.setAttribute('role','img');
      chart.setAttribute('aria-label','Recent layout temperature');
      this.trace = document.createElementNS(chart.namespaceURI,'polyline');
      this.trace.setAttribute('vector-effect','non-scaling-stroke');
      this.dot = document.createElementNS(chart.namespaceURI,'circle');
      this.dot.setAttribute('r','1.7');
      chart.append(this.trace,this.dot);
      this.reading = textNode('output', '');
      const meter = document.createElement('div');
      meter.className = 'value-control';
      meter.append(chart, this.reading);
      const target = document.createElement('div');
      target.className = 'temperature-readout control-row';
      target.append(textNode('span','Temperature'), meter);
      this.append(target);
    }
    return this;
  }
  heat() {
    this.layout.reheat('studio:layout');
    if (this.layout.runState() === 'stopped') this.layout.start();
  }
  connectedCallback() {
    this.update(true);
    this.observer = new IntersectionObserver(([entry]) => {
      clearInterval(this.timer);
      if (entry.isIntersecting && this.isConnected) {
        this.timer = setInterval(() => { if (!document.hidden) this.update(false); }, 400);
      }
    });
    this.observer.observe(this);
  }
  disconnectedCallback() {
    this.observer.disconnect();
    clearInterval(this.timer);
  }
  update(force) {
    const state = this.layout.runState();
    this.dataset.state = state;
    this.state.textContent = state === 'stopped' ? 'Paused' : state === 'idle' ? 'Idle' : 'Running';
    const action = state === 'stopped' ? 'Run layout' : 'Pause layout';
    if (this.run.title !== action) {
      this.run.title = action;
      this.run.setAttribute('aria-label',action);
      this.run.replaceChildren(simulationIcon(state === 'stopped' ? 'play' : 'pause'));
    }
    if (!this.temperature) return;
    const now = performance.now();
    const history = this.temperature.history ?? {};
    if (!force && (state === 'stopped' || now - this.sampleAt < (history.sampleMs ?? 1000))) return;
    const value = Number(this.temperature.get());
    if (!Number.isFinite(value)) return;
    this.sampleAt = now;
    this.reading.value = this.temperature.format?.(value) ?? Number(value.toPrecision(3)).toString();
    const limit = Math.max(2, history.length ?? 20);
    this.samples.push(value);
    if (this.samples.length > limit) this.samples.shift();
    const resolve = item => typeof item === 'function' ? item() : item;
    const scaled = item => history.scale === 'log' ? Math.log10(Math.max(1e-6,item)) : item;
    const low = scaled(resolve(history.min) ?? Math.min(...this.samples));
    const high = scaled(resolve(history.max) ?? Math.max(...this.samples));
    const points = this.samples.map((sample, i) => {
      const x = this.samples.length === 1 ? 119 : 1 + i * 118 / (this.samples.length - 1);
      const y = 22 - Math.max(0,Math.min(1,(scaled(sample) - low) / Math.max(1e-6,high - low))) * 20;
      return [x.toFixed(2), y.toFixed(2)].join(',');
    });
    this.trace.setAttribute('points', points.join(' '));
    const [x,y] = points.at(-1).split(',');
    this.dot.setAttribute('cx',x);
    this.dot.setAttribute('cy',y);
  }
}
if (!customElements.get('studio-layout-monitor')) customElements.define('studio-layout-monitor', LayoutMonitor);

function layoutEditor(ui, h) {
  const layout = h.behavior.layout;
  const body = document.createElement('studio-columns');
  body.className = 'dock-sections';
  function render() {
    const descriptor = layout.descriptor();
    const pick = ui.select('layout.algorithm', layout.choices().map(c => [c.value, c.label]), descriptor.key, key => {
      layout.type(key);
      render();
    });
    const position = ui.select('layout.position', layout.positionAttributeChoices().map(c => [c.value, c.label]),
      layout.positionAttribute(), key => layout.applyPositionAttribute(key));
    const controls = [ui.row('Algorithm', pick), ui.row('Start positions', position)];
    if (descriptor.dynamic) {
      controls.push(document.createElement('studio-layout-monitor').configure(layout, descriptor, ui));
    } else {
      const startForce = ui.action('Run force layout', () => {
        ui.set('layout.algorithm','gpu-force');
        layout.type('gpu-force');
        layout.reheat('studio:layout');
        layout.start();
        render();
      });
      startForce.prepend(simulationIcon('play'));
      startForce.classList.add('start-force');
      controls.push(startForce);
    }
    const groups = new Map();
    for (const binding of descriptor.bindings) {
      if (binding.key === 'alphaCurrent' && binding.type === 'display') continue;
      const label = binding.label || binding.key;
      // Frequent visual decisions belong alongside the running simulation.
      let group = 'Solver & sampling';
      if (/^(Gravity|Repulsion|Attraction|Link distance|Output scale|Charge|Distance|Force strength|Strength|Jitter)$/i.test(label)) group = 'Forces';
      else if (/temp|alpha|velocity|decay|epochs|convergence/i.test(label)) group = 'Temperature & convergence';
      else if (/components|halo/i.test(label)) group = 'Disconnected components';
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(layoutBinding(ui, layout, descriptor.key, binding));
    }
    const sections = [ui.group('Position nodes', ...controls)];
    if (groups.has('Forces')) sections.push(ui.group('Forces', ...groups.get('Forces')));
    const advanced = document.createElement('div');
    for (const title of ['Temperature & convergence', 'Solver & sampling', 'Disconnected components']) {
      if (groups.has(title)) advanced.append(ui.more(title, ...groups.get(title)));
    }
    if (descriptor.dynamic) advanced.append(ui.more('While interacting',
      ui.row('Pause on input', ui.toggle('layout.pauseOnInput', layout.pauseOnInteraction(), on => layout.pauseOnInteraction(on)))));
    if (advanced.childElementCount) sections.push(advanced);
    body.replaceChildren(...sections);
  }
  render();
  return [body];
}

// The camera stores its orbit axis in world space. The pad uses right, up and
// toward the viewer, matching the camera renderer's right, up and -forward basis.
function orbitBasis(h) {
  const camera = h.renderer.camera;
  camera.updateBasis();
  return [camera.right, camera.up, camera.forward];
}
function viewAxis(h, world) {
  return orbitBasis(h).map((axis, i) =>
    (i === 2 ? -1 : 1) * (world[0]*axis[0] + world[1]*axis[1] + world[2]*axis[2]));
}
function worldAxis(h, view) {
  const [right, up, forward] = orbitBasis(h);
  return [0,1,2].map(i => view[0]*right[i] + view[1]*up[i] - view[2]*forward[i]);
}

class StudioCameraOptions extends StudioColumns {
  configure(ui, h) {
    this.ui = ui;
    this.helios = h;
    this.className = 'dock-sections';
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    const h = this.helios;
    this.render();
    // The panel can move between its owner and a detached dock without repainting.
    this.events = new AbortController();
    const options = {signal:this.events.signal};
    const showOrbitTarget = () => {
      if (location.hash !== '#orbit-axis') return;
      const orbit = this.querySelector('#orbit-axis');
      orbit.open = true;
      orbit.scrollIntoView({block:'nearest'});
    };
    window.addEventListener('hashchange',showOrbitTarget,options);
    if (!this.mounted) showOrbitTarget();
    this.mounted = true;
    h.on('mode:changed', () => this.render(), options);
    h.on('camera:control-change', () => this.syncControls(), options);
    h.on('camera:move', () => {
      if (this.timer != null) return;
      this.timer = setTimeout(() => {
        this.timer = null;
        this.syncPose();
      }, 100);
    }, options);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.events?.abort();
    clearTimeout(this.timer);
    this.timer = null;
  }
  render() {
    const h = this.helios, ui = this.ui, controls = h.cameraControls(), pose = h.cameraPose();
    const is3D = pose.mode === '3d';
    const open = new Set([...this.children].filter(el => el.open).map(el => el.querySelector('summary')?.textContent));
    const sync = [];
    const write = (prop, value) => h.cameraControls({[prop]:value}, {source:'ui', reason:'studio-camera'});
    const updateNumber = (input, value) => {
      if (input.valueAsNumber === value || input === document.activeElement) return;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    function cameraNumber(label, prop, limits) {
      const field = numberControl(ui, 'camera.' + prop, controls[prop], limits, value => write(prop,value));
      const row = ui.row(label,field);
      sync.push(current => updateNumber(field,current[prop]));
      return row;
    }
    function cameraToggle(label, prop) {
      const field = ui.toggle('camera.' + prop, controls[prop], value => write(prop,value));
      sync.push(current => { field.checked = current[prop] === true; });
      return ui.row(label,field);
    }
    const framing = document.createElement('div');
    const prop = is3D ? 'distance' : 'zoom';
    const distance = numberControl(ui, 'camera.'+prop, pose[prop],
      {min:0.001,sliderMin:is3D?1:0.05,sliderMax:is3D?10000:15,scale:'log',step:'any'},
      value => h.setCameraPose({[prop]:value},{source:'ui'}));
    framing.append(
      ui.row('Frame', ui.action('Fit network', () => h.requestFrameNetwork({resetOrientation:false}))),
      ui.row(is3D ? 'Distance' : 'Zoom',distance),
      cameraToggle('Keep graph in view','autoFit'));
    const transitions = ui.more('Framing & transitions',
      cameraNumber('Fit interval (ms)','autoFitIntervalMs',{min:100,max:5000,step:100}),
      cameraToggle('Animate moves','animation'),
      cameraNumber('Duration (ms)','animationDurationMs',{min:0,sliderMax:2000,step:10}));
    const orbit = ui.more('3D orbit');
    orbit.id = 'orbit-axis';
    let syncAxis;
    if (is3D) {
      let lastView = viewAxis(h,controls.orbitAxis);
      const widget = orbitAxisDirection(ui,lastView,next => {
        lastView = next.slice();
        write('orbitAxis',worldAxis(h,next));
        ui.changed?.();
      });
      syncAxis = current => {
        if (!orbit.open) return;
        const next = viewAxis(h,current.orbitAxis);
        if (next.every((v,i) => Math.abs(v-lastView[i]) < 1e-5)) return;
        lastView = next;
        widget.setDirection(next);
      };
      orbit.addEventListener('toggle',()=>syncAxis(h.cameraControls()));
      const direction = ui.select('camera.direction', [['1','Clockwise'],['-1','Counterclockwise']],
        String(controls.orbitDirection),value => write('orbitDirection',Number(value)));
      sync.push(current => { direction.value = String(current.orbitDirection); });
      orbit.append(
        cameraToggle('Orbit','orbit'),
        cameraNumber('Turns per second','orbitSpeed',{min:0,max:10,sliderMax:1,step:0.01}),
        ui.row('Direction',direction),widget);
    } else {
      const enter = ui.action('Switch to 3D', async () => {
        enter.disabled = true;
        try {
          await h.setMode('3d');
          ui.set('scene.dim','3D');
        } finally {
          enter.disabled = false;
        }
      });
      orbit.append(enter);
    }
    this.replaceChildren(framing,transitions,orbit);
    for (const fold of [transitions,orbit]) fold.open = open.has(fold.querySelector('summary').textContent);
    this.syncControls = () => {
      const current = h.cameraControls();
      for (const apply of sync) apply(current);
      syncAxis?.(current);
    };
    this.syncPose = () => {
      updateNumber(distance,h.cameraPose()[prop]);
      if (syncAxis && orbit.open) syncAxis(h.cameraControls());
    };
    this.syncControls();
    this.syncPose();
  }
}
if (!customElements.get('studio-camera-options')) customElements.define('studio-camera-options',StudioCameraOptions);

export function cameraView(ui,h) {
  if (ui.parts.has('camera')) return [ui.parts.get('camera')];
  const controls = document.createElement('studio-camera-options').configure(ui,h);
  return [ui.part('camera','Camera',controls)];
}

export function motionView(tab, ui, h) {
  return layoutEditor(ui, h);
}

export function diagnosticsView(ui, h) {
  const results = document.createElement('div');
  function refresh() {
    const stats = h.storage?.debugStats({ windowMs:300000, includeRecent:false, includeKeys:false, includeNetworkData:false }) ?? {};
    results.replaceChildren(...[['Tracked states','trackedStateCount'],['State changes','stateChangeCount'],
      ['UI changes','uiChangeCount'],['Persistence changes','persistenceChangeCount']].map(([name, key]) =>
        ui.row(name, textNode('output', String(stats[key] ?? 0)))),
      ui.row('Network status', textNode('output', stats.networkStatus ?? '—')),
      ui.row('Session', textNode('output', stats.sessionId ?? '—')));
  }
  refresh();
  return [ui.group('Last 5 minutes', results, ui.action('Refresh counts', refresh))];
}

export function figureView(ui, h) {
  const exporter = h.behavior.exporter;
  const base = exporter.getResolvedOptions();
  const defaults = {
    format:base.format, preset:base.preset, svgMode:base.svgMode, baseName:base.baseName ?? 'network',
    width:base.width, height:base.height, supersampling:base.supersampling,
    includeLabels:base.includeLabels, includeLegends:base.includeLegends, includeInterface:base.includeInterface,
    legendScale:base.legendScale, transparentBackground:base.transparentBackground, alphaMode:base.alphaMode,
  };
  const read = key => ui.get('figure.' + key, defaults[key]);
  const options = () => Object.fromEntries(Object.keys(defaults).map(key => [key, read(key)]));
  const preview = document.createElement('img');
  preview.alt = 'Export preview';
  preview.className = 'figure-preview-image';
  preview.style.cssText = 'display:block;max-width:100%;max-height:150px;margin:6px auto;object-fit:contain';
  const status = textNode('output', '', 'figure-size-status');
  const warning = textNode('span', '⚠');
  warning.setAttribute('role','img');
  const errors = textNode('output', '');
  errors.setAttribute('role', 'status');
  const download = ui.action('Export', async () => {
    download.disabled = true;
    try { await h.exportFigure(options()); }
    catch (error) { errors.textContent = error.message; }
    finally { download.disabled = false; }
  });

  let request = 0;
  const custom = document.createElement('div');
  const svgMode = ui.select('figure.svgMode', [
    ['auto','Auto'], ['vector','Vector'], ['hybrid','Hybrid'],
  ], defaults.svgMode, refresh);
  const hybridDescription = 'Image with vector overlays';
  svgMode.querySelector('option[value=hybrid]').title = hybridDescription;
  const svg = ui.row('SVG content', svgMode);
  const svgChoices = textNode('span', '', 'figure-svg-mode');
  svgChoices.append(svgMode, warning);
  svg.append(svgChoices);
  const alpha = document.createElement('div');
  custom.hidden = read('preset') !== 'custom';
  svg.hidden = read('format') !== 'svg';
  alpha.hidden = !read('transparentBackground');
  warning.hidden = true;
  async function refresh() {
    const id = ++request;
    const resolved = exporter.getResolvedOptions(options());
    custom.hidden = read('preset') !== 'custom';
    svg.hidden = read('format') !== 'svg';
    alpha.hidden = !read('transparentBackground');
    status.textContent = resolved.width + '×' + resolved.height;
    const message = (resolved.svgWarning ?? '').replace(hybridDescription, 'Hybrid');
    warning.hidden = !message || svg.hidden;
    warning.title = message;
    warning.setAttribute('aria-label', message);
    download.disabled = !resolved.fitsCapability;
    errors.textContent = resolved.fitsCapability ? '' : 'These dimensions exceed the renderer limit.';
    if (!resolved.fitsCapability) return;
    try {
      const blob = await h.exportFigurePreviewBlob(options(), {maxWidth:320,maxHeight:180});
      if (id !== request || !preview.isConnected) return;
      const reader = new FileReader();
      reader.onload = () => { if (id === request && preview.isConnected) preview.src = reader.result; };
      reader.readAsDataURL(blob);
    } catch (error) {
      if (id === request) errors.textContent = error.message;
    }
  }
  const select = (label, key, choices) => ui.row(label, ui.select('figure.' + key, choices, defaults[key], refresh));
  const toggle = (label, key) => ui.row(label, ui.toggle('figure.' + key, defaults[key], refresh));
  const number = (label, key, limits) => ui.row(label, numberControl(ui, 'figure.' + key, defaults[key], limits, refresh));
  custom.append(number('Width (px)', 'width', {min:1,step:1}), number('Height (px)', 'height', {min:1,step:1}));
  alpha.append(select('Alpha','alphaMode',[['straight','Straight'],['premultiplied','Premultiplied']]));
  const frame = ui.toggle('figure.showFrame', exporter.showFrame(), on => exporter.showFrame(on));
  const presets = exporter.getCapabilities().presets.map(p => [p.id,p.label]);
  const format = ui.segment('figure.format', [['png','PNG'],['svg','SVG']], defaults.format, refresh);
  const filename = ui.text('figure.baseName', defaults.baseName);
  const main = ui.group('Save figure', ui.row('File type', format), svg, select('Size', 'preset', presets), custom,
    ui.row('File name', filename));
  const result = textNode('div', '', 'figure-preview-column');
  result.append(preview, ui.row('Output', status), download, errors);
  const layers = ui.more('Layers & background', toggle('Labels','includeLabels'), toggle('Legends','includeLegends'),
    number('Legend scale','legendScale',{min:0.01,sliderMax:4,step:0.1}), toggle('Respect panel margins','includeInterface'),
    toggle('Transparent background','transparentBackground'), alpha);
  const quality = ui.more('Resolution & framing', select('Supersampling','supersampling',[[1,'1×'],[2,'2×'],[4,'4×']]),
    ui.row('Show crop on graph', frame));
  requestAnimationFrame(() => { if (preview.isConnected) refresh(); });
  const advanced = document.createElement('div');
  advanced.append(layers,quality);
  return [main,result,advanced];
}
