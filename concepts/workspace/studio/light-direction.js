import { orbitGlobe } from './orbit-globe.js';
import { el } from './catalog.js';

const DIAGONAL = [1, 1, 1].map((n) => n / Math.sqrt(3));
const EPSILON = 1e-6;
let sequence = 0;
const round = (n) => Number(n.toFixed(3));
const degrees = (radians) => (radians * 180) / Math.PI;

function svg(tag, attributes = {}) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}
function unit(vector, fallback) {
  const length = Math.hypot(...vector);
  return vector.length === 3 && Number.isFinite(length) && length > EPSILON
    ? vector.map((n) => n / length)
    : fallback.slice();
}

// Orthographic projection of a cylinder foot, shaft, and cone. Each ring is
// perpendicular to the ray. Its foot is the source; the cone points at the node.
function makeArrow() {
  const group = svg('g', { class: 'light-arrow' });
  const sides = 16;
  const circle = Array.from({ length: sides }, (_, i) => {
    const a = (2 * Math.PI * i) / sides;
    return [Math.cos(a), Math.sin(a)];
  });
  const sections = [
    [0, 3.5, 5, 5],
    [3.5, 26, 2.1, 2.1],
    [26, 40, 6.4, 0],
  ];
  const pieces = sections.map(([start, end, r0, r1]) => {
    const body = svg('g');
    const faces = circle.map(() => svg('polygon'));
    const cap = svg('ellipse', { class: 'light-arrow-cap' });
    body.append(...faces, cap);
    return { body, faces, cap, start, end, r0, r1 };
  });
  function render(sourceX, sourceY, sourceZ) {
    // Helios stores surface-to-source L. Incoming light travels along -L.
    const x = -sourceX,
      y = -sourceY,
      z = -sourceZ;
    const sourceScreenX = round(50 + 40 * sourceX);
    const sourceScreenY = round(50 - 40 * sourceY);
    const planar = Math.hypot(x, y);
    const angle = Math.atan2(-y, x);
    group.setAttribute(
      'transform',
      `translate(${sourceScreenX} ${sourceScreenY}) rotate(${round(degrees(angle))})`,
    );
    const front = z >= 0;
    // Draw adjacent closed solids from back to front. At the poles their projected
    // footprints overlap, but the cone remains in front of the shaft when z > 0.
    const order = front ? pieces : [...pieces].reverse();
    if (group.firstChild !== order[0].body) group.replaceChildren(...order.map((p) => p.body));
    for (const { faces, cap, start, end, r0, r1 } of pieces) {
      function vertex(t, r, [c, s]) {
        return round(t * planar + r * z * c) + ',' + round(r * s);
      }
      for (let i = 0; i < sides; i++) {
        const a = circle[i],
          b = circle[(i + 1) % sides];
        const mid = ((i + 0.5) * 2 * Math.PI) / sides;
        const c = Math.cos(mid),
          s = Math.sin(mid),
          slope = (r0 - r1) / (end - start);
        const depth = -c * planar + slope * z;
        const facet = faces[i];
        facet.style.display = depth < 0 ? 'none' : '';
        if (depth < 0) continue;
        const radial = c * z + slope * planar;
        const nx = radial * Math.cos(angle) - s * Math.sin(angle);
        const ny = radial * Math.sin(angle) + s * Math.cos(angle);
        const shade = Math.max(0, (-0.45 * nx - 0.55 * ny + 0.7 * depth) / Math.hypot(1, slope));
        facet.setAttribute(
          'fill',
          `rgb(${round(110 + 140 * shade)} ${round(108 + 120 * shade)} ${round(89 + 100 * shade)})`,
        );
        facet.setAttribute(
          'points',
          [vertex(start, r0, a), vertex(start, r0, b), vertex(end, r1, b), vertex(end, r1, a)].join(' '),
        );
      }
      const r = front ? r1 : r0;
      cap.setAttribute('cx', round((front ? end : start) * planar));
      cap.setAttribute('rx', round(Math.abs(z) * r));
      cap.setAttribute('ry', r);
    }
  }
  return { group, render };
}

function makeGlobe(axis) {
  const globe = el('button', null, 'light-globe');
  globe.type = 'button';
  globe.setAttribute('aria-label', axis ? 'Set orbit axis' : 'Set light source direction');
  globe.title =
    (axis
      ? 'Drag either end of the orbit axis. The marked end is positive. '
      : 'Drag to place the light on the facing hemisphere. The arrow points from the source toward the node. ') +
    '+X is right, +Y is up, +Z is toward you. Arrow keys adjust X/Y, Page Up/Down adjusts Z. Hold Shift for fine adjustment. Space flips depth. Home resets.';
  const diagram = svg('svg', { viewBox: '0 0 100 100', 'aria-hidden': true });
  globe.append(diagram);
  if (axis) return { globe, render: orbitGlobe(diagram, svg) };
  const id = 'studio-light-' + ++sequence;
  const defs = svg('defs');
  // Use a hemisphere as the height map for diffuse lighting. Sampling angles
  // evenly gives the steep silhouette more stops than the shallow center.
  const height = svg('radialGradient', { id: id + '-height' });
  for (let i = 0; i <= 48; i++) {
    const angle = Math.PI * i / 96;
    height.append(svg('stop', { offset: Math.sin(angle), 'stop-opacity': Math.cos(angle) }));
  }
  const filter = svg('filter', {
    id, filterUnits: 'userSpaceOnUse', x: 5, y: 5, width: 90, height: 90,
    'color-interpolation-filters': 'sRGB',
  });
  const diffuse = svg('feDiffuseLighting', { in: 'SourceAlpha', surfaceScale: 42 });
  const light = svg('feDistantLight');
  diffuse.append(light);
  // Soften quantization in the height map before tinting the light. The
  // arrow, reference grid and rim stay sharp above this surface.
  filter.append(diffuse, svg('feGaussianBlur', { stdDeviation: 1.4 }),
    svg('feColorMatrix', { type: 'luminanceToAlpha', result: 'intensity' }),
    svg('feFlood', { 'flood-color': '#f5dfb0', 'flood-opacity': 0.6 }),
    svg('feComposite', { in2: 'intensity', operator: 'in' }));
  const sphere = { cx: 50, cy: 50, r: 42 };
  const clip = svg('clipPath', { id: id + '-clip' });
  clip.append(svg('circle', sphere));
  defs.append(height, filter, clip);
  const shell = svg('circle', { ...sphere, class: 'light-shell' });
  const illuminated = svg('g', { 'clip-path': 'url(#' + id + '-clip)' });
  illuminated.append(svg('circle', { ...sphere, fill: 'url(#' + id + '-height)', filter: 'url(#' + id + ')' }));
  const grid = svg('g', { class: 'light-meridians' });
  grid.append(
    svg('ellipse', { cx: 50, cy: 50, rx: 41, ry: 11 }),
    svg('ellipse', { cx: 50, cy: 50, rx: 14, ry: 41 }),
  );
  const arrow = makeArrow();
  const rim = svg('circle', { cx: 50, cy: 50, r: 42, class: 'light-rim' });
  function render(vector) {
    const [x, y, z] = vector;
    const angle = degrees(Math.atan2(-y, x));
    globe.dataset.back = String(z < 0);
    light.setAttribute('azimuth', round(angle));
    light.setAttribute('elevation', round(degrees(Math.atan2(z, Math.hypot(x, y)))));
    const back = z < 0;
    if (shell.previousSibling !== (back ? arrow.group : defs)) {
      diagram.replaceChildren(
        defs,
        ...(back ? [arrow.group, shell, illuminated, grid] : [shell, illuminated, grid, arrow.group]),
        rim,
      );
    }
    arrow.render(x, y, z);
  }
  return { globe, render };
}

function directionControl(ui, initial, key, axisMode, onChange) {
  const fieldName = axisMode ? 'Orbit axis' : 'Light';
  const { globe, render: drawGlobe } = makeGlobe(axisMode);
  const control = el('div', null, 'light-direction');
  const axes = el('div', null, 'light-components');
  const angles = el('div', null, 'light-angles');
  let vector = unit(Array.from(initial, Number), DIAGONAL);
  let axisSign = 1;
  let azimuth = 0;
  let elevation = 0;
  let published = vector,
    timer = null,
    last = -Infinity,
    pointer = null;
  // Keep the last transverse bearing at the poles, where atan2 is undefined.
  const bearings = Array.from({ length: 3 }, () => [Math.SQRT1_2, Math.SQRT1_2]);
  const sliders = [],
    fields = [];
  function publish() {
    clearTimeout(timer);
    timer = null;
    if (published.every((n, i) => n === vector[i])) return;
    published = vector;
    last = performance.now();
    if (!axisMode) ui.set(key, vector.join(', '));
    onChange?.(vector);
  }
  function update(next, final = false) {
    vector = unit(next, vector);
    render();
    const wait = 1000 / 30 - (performance.now() - last);
    if (final || wait <= 0) publish();
    else if (timer === null) timer = setTimeout(publish, wait);
  }
  function track(name, min, max, step) {
    const input = el('input', null, 'value-track');
    Object.assign(input, { type: 'range', min, max, step });
    input.setAttribute('aria-label', name);
    return input;
  }
  function setTrack(input, value) {
    input.value = String(value);
    input.style.setProperty(
      '--value-position',
      (100 * (input.valueAsNumber - Number(input.min))) / (Number(input.max) - Number(input.min)) + '%',
    );
  }
  function slide(i) {
    const v = sliders[i].valueAsNumber,
      remainder = Math.sqrt(Math.max(0, 1 - v * v));
    const next = vector.slice();
    next[i] = v;
    next[(i + 1) % 3] = remainder * bearings[i][0];
    next[(i + 2) % 3] = remainder * bearings[i][1];
    update(next);
  }
  for (const [i, axis] of [...'XYZ'].entries()) {
    const row = el('div', null, 'light-component');
    const input = el('input');
    Object.assign(input, { type: 'number', min: -1, max: 1, step: 0.01, inputMode: 'decimal' });
    input.setAttribute('aria-label', fieldName + ' ' + axis);
    const slider = track(fieldName + ' ' + axis + ' slider', -1, 1, 0.01);
    slider.oninput = () => slide(i);
    slider.onchange = publish;
    function commit() {
      if (!Number.isFinite(input.valueAsNumber) || Math.abs(input.valueAsNumber) > 1) return render();
      const next = vector.slice();
      next[i] = input.valueAsNumber;
      update(next, true);
    }
    input.onchange = commit;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        input.blur();
      }
    };
    row.title = ['+X is to the right', '+Y is up', '+Z is toward the viewer'][i];
    row.append(el('span', axis), slider, input);
    sliders.push(slider);
    fields.push(input);
    axes.append(row);
  }
  const angular = [
    ['Azimuth', -180, 180],
    ['Elevation', -90, 90],
  ].map(([name, min, max]) => {
    const row = el('div', null, 'light-angle');
    const field = el('input');
    Object.assign(field, { type: 'number', min, max, step: 'any', inputMode: 'decimal' });
    field.setAttribute('aria-label', fieldName + ' ' + name.toLowerCase() + ' in degrees');
    const slider = track(fieldName + ' ' + name.toLowerCase(), min, max, 1);
    function apply(value, final) {
      if (!Number.isFinite(value) || value < min || value > max) return render();
      if (name === 'Azimuth') azimuth = value;
      else elevation = value;
      const a = (azimuth * Math.PI) / 180,
        e = (elevation * Math.PI) / 180;
      const planar = Math.abs(elevation) === 90 ? 0 : Math.cos(e);
      update([Math.sin(a) * planar, Math.sin(e), Math.cos(a) * planar], final);
    }
    slider.oninput = () => apply(slider.valueAsNumber, false);
    slider.onchange = publish;
    field.onchange = () => apply(field.valueAsNumber, true);
    field.onkeydown = (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        field.blur();
      }
    };
    const short = name === 'Azimuth' ? 'Az°' : 'El°';
    row.title =
      name === 'Azimuth'
        ? 'Azimuth in degrees, measured from +Z toward +X'
        : 'Elevation in degrees, measured toward +Y';
    row.append(el('span', short), slider, field);
    angles.append(row);
    return { field, slider };
  });
  function render() {
    const [x, y, z] = vector;
    drawGlobe(vector);
    globe.dataset.back = String(z < 0);
    globe.setAttribute('aria-description', vector.map((v, i) => 'XYZ'[i] + ' ' + round(v)).join(', '));
    for (let i = 0; i < 3; i++) {
      const a = vector[(i + 1) % 3],
        b = vector[(i + 2) % 3],
        l = Math.hypot(a, b);
      if (l > EPSILON) bearings[i] = [a / l, b / l];
      fields[i].value = String(round(vector[i]));
      setTrack(sliders[i], vector[i]);
    }
    const planar = Math.hypot(x, z);
    // Azimuth is undefined at the poles. Keep the last bearing until the user
    // moves off the pole, even when they switch to XYZ and back.
    if (planar > EPSILON) azimuth = degrees(Math.atan2(x, z));
    elevation = degrees(Math.atan2(y, planar));
    angular.forEach(({ field, slider }, i) => {
      const degreesValue = i ? elevation : azimuth;
      field.value = String(round(degreesValue));
      setTrack(slider, degreesValue);
      slider.setAttribute('aria-valuetext', round(degreesValue) + '°');
    });
  }
  function aim(e, final, start = false) {
    const rect = globe.getBoundingClientRect(),
      size = Math.max(1, Math.min(rect.width, rect.height));
    const x = (2 * (e.clientX - (rect.left + rect.width / 2))) / size,
      y = (-2 * (e.clientY - (rect.top + rect.height / 2))) / size;
    const length = Math.max(1, Math.hypot(x, y));
    const px = x / length,
      py = y / length;
    if (start && axisMode) {
      const nearPositive = Math.hypot(px - vector[0], py - vector[1]);
      const nearNegative = Math.hypot(px + vector[0], py + vector[1]);
      axisSign = nearNegative < nearPositive ? -1 : 1;
    }
    update([axisSign * px, axisSign * py, axisSign * Math.sqrt(Math.max(0, 1 - px * px - py * py))], final);
  }
  globe.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    globe.focus({ preventScroll: true });
    pointer = e.pointerId;
    globe.setPointerCapture(pointer);
    aim(e, false, true);
  };
  globe.onpointermove = (e) => {
    if (pointer === e.pointerId) aim(e, false);
  };
  globe.onpointerup = (e) => {
    if (pointer !== e.pointerId) return;
    aim(e, true);
    pointer = null;
    globe.releasePointerCapture(e.pointerId);
  };
  globe.onpointercancel = globe.onlostpointercapture = (e) => {
    if (pointer !== e.pointerId) return;
    pointer = null;
    clearTimeout(timer);
    timer = null;
    vector = published;
    render();
  };
  globe.onkeydown = (e) => {
    const step = e.shiftKey ? 0.01 : 0.05,
      next = vector.slice();
    switch (e.key) {
      case 'ArrowLeft':
        next[0] -= step;
        break;
      case 'ArrowRight':
        next[0] += step;
        break;
      case 'ArrowUp':
        next[1] += step;
        break;
      case 'ArrowDown':
        next[1] -= step;
        break;
      case 'PageUp':
        next[2] += step;
        break;
      case 'PageDown':
        next[2] -= step;
        break;
      case 'Home':
        next.splice(0, 3, ...DIAGONAL);
        break;
      case ' ':
      case 'Enter':
        next[2] *= -1;
        break;
      default:
        return;
    }
    e.preventDefault();
    update(next, true);
  };
  const section = el('div', null, 'light-direction-field');
  section.dataset.mode = axisMode ? 'axis' : 'light';
  function showRepresentation(mode) {
    axes.hidden = mode !== 'xyz';
    angles.hidden = mode !== 'angles';
  }
  const choice = ui.segment(
    key + '.representation',
    [
      ['xyz', 'XYZ'],
      ['angles', 'Az·El'],
    ],
    'xyz',
    showRepresentation,
  );
  choice.setAttribute('aria-label', fieldName + ' coordinates');
  choice.children[0].title = 'Cartesian components (X, Y, Z)';
  choice.children[1].title = 'Azimuth and elevation in degrees';
  const label = el('div', axisMode ? 'Orbit axis' : 'Light from');
  label.title = axisMode
    ? 'Signed rotation axis relative to the camera'
    : 'Light source direction relative to the camera';
  const head = el('div', null, 'direction-head');
  head.append(label, choice);
  showRepresentation(choice.value);
  render();
  control.append(globe, axes, angles);
  section.append(head, control);
  section.setDirection = (v) => {
    if (pointer !== null) return;
    const next = unit(Array.from(v, Number), vector);
    if (next.every((n, i) => Math.abs(n - vector[i]) < 1e-12)) return;
    clearTimeout(timer);
    timer = null;
    published = vector = next;
    render();
  };
  return section;
}

/** Edits the view-space direction toward the source. The arrow depicts incoming light. */
export function lightDirection(ui, initial = DIAGONAL, onChange) {
  const saved = String(ui.get('scene.direction', initial)).split(',').map(Number);
  return directionControl(
    ui,
    unit(saved, unit(Array.from(initial), DIAGONAL)),
    'scene.direction',
    false,
    onChange,
  );
}

/**
 * Edits a signed axis expressed in the current camera basis. The caller owns the
 * world-space axis and can refresh the control with element.setDirection(viewAxis).
 * Only user edits call onChange. Choosing XYZ or angles changes the editor alone.
 */
export function orbitAxisDirection(ui, initial = [0, 1, 0], onChange) {
  return directionControl(ui, initial, 'camera.orbitAxis', true, onChange);
}
