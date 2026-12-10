import { el } from './catalog.js';

function svg(tag, attributes) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

export function lightDirection(ui, initial = [1, 1, 1], onChange) {
  const control = el('div', null, 'light-direction');
  const globe = el('button', null, 'light-globe');
  globe.type = 'button';
  globe.title = 'Drag to aim. Use arrow keys to rotate. Press Space to flip front and back.';
  globe.setAttribute('aria-label', 'Aim light direction');
  const diagram = svg('svg', { viewBox: '0 0 100 100', 'aria-hidden': true });
  const shaft = svg('line', { x1: 50, y1: 50, class: 'light-ray' });
  const head = svg('path', { d: 'M 0 0 L -12 -6 L -9 0 L -12 6 Z', class: 'light-head' });
  diagram.append(
    svg('circle', { cx: 50, cy: 50, r: 42, class: 'globe-outline' }),
    svg('ellipse', { cx: 50, cy: 53, rx: 40, ry: 12, class: 'globe-grid' }),
    svg('ellipse', { cx: 50, cy: 50, rx: 14, ry: 41, class: 'globe-grid' }),
    shaft, head, svg('circle', { cx: 50, cy: 50, r: 3, class: 'light-origin' }),
  );
  globe.append(diagram);
  const angles = el('div', null, 'light-angles');
  function angle(name, min, max) {
    const label = el('label');
    const track = el('input', null, 'value-track');
    Object.assign(track, { type: 'range', min, max, step: '1' });
    track.setAttribute('aria-label', 'Light ' + name.toLowerCase());
    const value = el('output');
    track.oninput = () => {
      const a = +azimuth.track.value * Math.PI/180, e = +elevation.track.value * Math.PI/180;
      update([Math.sin(a)*Math.cos(e), Math.sin(e), Math.cos(a)*Math.cos(e)], true);
    };
    label.append(el('span', name), value, track);
    angles.append(label);
    return {track, value};
  }
  const azimuth = angle('Azimuth', -180, 180);
  const elevation = angle('Elevation', -90, 90);
  const axes = el('div', null, 'light-axes');
  const fields = ['X', 'Y', 'Z'].map((axis, index) => {
    const label = el('label');
    const input = el('input');
    Object.assign(input, { type: 'number', min: '-1', max: '1', step: '0.01', inputMode: 'decimal' });
    input.setAttribute('aria-label', 'Light ' + axis);
    input.onchange = () => {
      if (!Number.isFinite(input.valueAsNumber) || Math.abs(input.valueAsNumber) > 1) return render();
      const next = vector.slice();
      next[index] = input.valueAsNumber;
      update(next, true);
    };
    label.append(el('span', axis), input);
    axes.append(label);
    return input;
  });
  let vector = [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)];
  function render() {
    const [x, y, z] = vector, px = 50 + 38*x, py = 50 - 38*y;
    shaft.setAttribute('x2', px);
    shaft.setAttribute('y2', py);
    head.setAttribute('transform', 'translate(' + px + ' ' + py + ') rotate(' + Math.atan2(-y,x)*180/Math.PI + ')');
    head.style.display = Math.hypot(x, y) < 0.08 ? 'none' : '';
    globe.dataset.back = String(z < 0);
    const azimuthDegrees = Math.hypot(x,z) > 1e-7 ? Math.atan2(x,z)*180/Math.PI : Number(azimuth.track.value);
    for (const [axis, degrees] of [[azimuth,azimuthDegrees],[elevation,Math.atan2(y,Math.hypot(x,z))*180/Math.PI]]) {
      axis.track.value = Math.round(degrees);
      axis.value.value = axis.track.value + '°';
      axis.track.setAttribute('aria-valuetext', axis.value.value);
      axis.track.style.setProperty('--value-position', 100*(Number(axis.track.value)-Number(axis.track.min))/(Number(axis.track.max)-Number(axis.track.min)) + '%');
    }
    fields.forEach((input, i) => { input.value = String(Number(vector[i].toFixed(3))); });
  }
  function update(next, commit) {
    const length = Math.hypot(...next);
    if (next.length !== 3 || !Number.isFinite(length) || !length) return render();
    vector = next.map(value => value / length);
    render();
    if (commit) {
      ui.set('scene.direction', vector.join(', '));
      onChange?.(vector);
    }
  }
  function aim(event) {
    const box = globe.getBoundingClientRect();
    const x = (event.clientX - box.left - box.width/2)/(box.width*0.38);
    const y = -(event.clientY - box.top - box.height/2)/(box.height*0.38);
    const r = Math.max(1, Math.hypot(x, y));
    update([x/r, y/r, (vector[2] < 0 ? -1 : 1) * Math.sqrt(Math.max(0, 1-(x/r)**2-(y/r)**2))], true);
  }
  globe.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary) return;
    globe.setPointerCapture(event.pointerId);
    aim(event);
  };
  globe.onpointermove = event => { if (globe.hasPointerCapture(event.pointerId)) aim(event); };
  globe.onkeydown = event => {
    const [x, y, z] = vector;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      update([x,y,-z], true);
    } else if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) {
      event.preventDefault();
      const angle = (event.shiftKey ? 1 : 5) * Math.PI / 180 *
        (['ArrowLeft','ArrowDown'].includes(event.key) ? -1 : 1);
      const c = Math.cos(angle), s = Math.sin(angle);
      update(['ArrowLeft','ArrowRight'].includes(event.key)
        ? [c*x+s*z, y, -s*x+c*z] : [x, c*y+s*z, -s*y+c*z], true);
    }
  };
  update(String(ui.get('scene.direction', initial)).split(',').map(Number), false);
  control.append(globe, angles);
  const section = el('div', null, 'light-direction-field');
  section.append(el('div', 'Light direction'), control, ui.more('Direction coordinates', axes));
  return section;
}
