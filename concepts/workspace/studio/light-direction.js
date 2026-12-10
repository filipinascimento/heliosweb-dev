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
    const x = -sourceX, y = -sourceY, z = -sourceZ;
    const sourceScreenX = round(50 + 40 * sourceX);
    const sourceScreenY = round(50 - 40 * sourceY);
    const planar = Math.hypot(x, y);
    const angle = Math.atan2(-y, x);
    group.setAttribute('transform', `translate(${sourceScreenX} ${sourceScreenY}) rotate(${round(degrees(angle))})`);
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

function makeGlobe() {
  const globe = el('button', null, 'light-globe');
  globe.type = 'button';
  globe.setAttribute('aria-label', 'Set light source direction');
  globe.title =
    'Drag to place the light. The arrow points from the source toward the node. +X is right, +Y is up, +Z is toward you. Arrow keys adjust X/Y, Page Up/Down adjusts Z. Hold Shift for fine adjustment. Home resets.';
  const diagram = svg('svg', { viewBox: '0 0 100 100', 'aria-hidden': true });
  const id = 'studio-light-' + ++sequence;
  const defs = svg('defs');
  const glow = svg('radialGradient', { id, gradientUnits: 'userSpaceOnUse', r: 73 });
  for (const [at, opacity] of [
    [0, 0.63],
    [0.42, 0.34],
    [1, 0.03],
  ]) {
    glow.append(svg('stop', { offset: at, 'stop-color': '#ffeabc', 'stop-opacity': opacity }));
  }
  defs.append(glow);
  const shell = svg('circle', { cx: 50, cy: 50, r: 42, class: 'light-shell' });
  const illuminated = svg('path', { class: 'light-illumination', fill: 'url(#' + id + ')' });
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
    // The terminator is a projected great circle. Increasing z reveals more of
    // the illuminated hemisphere; a rear light illuminates only the facing limb.
    illuminated.setAttribute(
      'd',
      'M0 -42A42 42 0 0 1 0 42A' + round(42 * Math.abs(z)) + ' 42 0 0 ' + (z >= 0 ? 1 : 0) + ' 0 -42Z',
    );
    illuminated.setAttribute('transform', 'translate(50 50) rotate(' + round(angle) + ')');
    glow.setAttribute('cx', round(42 * Math.hypot(x, y)));
    glow.setAttribute('cy', '0');
    const back = z < 0;
    if (shell.previousSibling !== (back ? arrow.group : defs)) {
      diagram.replaceChildren(
        defs,
        ...(back ? [arrow.group, shell, illuminated, grid] : [shell, illuminated, grid, arrow.group]),
        rim,
      );
    }
    arrow.render(x, y, z);
    globe.setAttribute('aria-description', vector.map((v, i) => 'XYZ'[i] + ' ' + round(v)).join(', '));
  }
  globe.append(diagram);
  return { globe, render };
}

export function lightDirection(ui, initial = DIAGONAL, onChange) {
  const { globe, render: drawGlobe } = makeGlobe();
  const control = el('div', null, 'light-direction');
  const axes = el('div', null, 'light-components');
  const angles = el('div', null, 'light-angles');
  let vector = unit(
    String(ui.get('scene.direction', initial)).split(',').map(Number),
    unit(Array.from(initial), DIAGONAL),
  );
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
    ui.set('scene.direction', vector.join(', '));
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
    input.setAttribute('aria-label', 'Light ' + axis);
    const slider = track('Light ' + axis + ' slider', -1, 1, 0.01);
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
    const row = el('label'),
      value = el('output'),
      slider = track('Light ' + name.toLowerCase(), min, max, 1);
    slider.oninput = () => {
      const [a, e] = angular.map((part) => (part.slider.valueAsNumber * Math.PI) / 180);
      update([Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]);
    };
    slider.onchange = publish;
    row.append(el('span', name), value, slider);
    angles.append(row);
    return { value, slider };
  });
  function render() {
    const [x, y, z] = vector;
    drawGlobe(vector);
    for (let i = 0; i < 3; i++) {
      const a = vector[(i + 1) % 3],
        b = vector[(i + 2) % 3],
        l = Math.hypot(a, b);
      if (l > EPSILON) bearings[i] = [a / l, b / l];
      fields[i].value = String(round(vector[i]));
      setTrack(sliders[i], vector[i]);
    }
    const planar = Math.hypot(x, z),
      az = planar > EPSILON ? degrees(Math.atan2(x, z)) : angular[0].slider.valueAsNumber;
    const values = [az, degrees(Math.atan2(y, planar))];
    angular.forEach(({ value, slider }, i) => {
      setTrack(slider, Math.round(values[i]));
      value.value = slider.value + '°';
      slider.setAttribute('aria-valuetext', value.value);
    });
  }
  function aim(e, final) {
    const rect = globe.getBoundingClientRect(),
      size = Math.max(1, Math.min(rect.width, rect.height));
    const x = (2 * (e.clientX - (rect.left + rect.width / 2))) / size,
      y = (-2 * (e.clientY - (rect.top + rect.height / 2))) / size;
    const length = Math.max(1, Math.hypot(x, y));
    const px = x / length,
      py = y / length;
    update([px, py, Math.sqrt(Math.max(0, 1 - px * px - py * py))], final);
  }
  globe.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    globe.focus({ preventScroll: true });
    pointer = e.pointerId;
    globe.setPointerCapture(pointer);
    aim(e, false);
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
  render();
  control.append(globe, axes);
  const section = el('div', null, 'light-direction-field');
  const label = el('div', 'Light from');
  label.title = 'Light source direction relative to the camera';
  section.append(label, control, ui.more('Angles', angles));
  return section;
}
