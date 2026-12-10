import { el } from './catalog.js';

// Store the unit vector in the same format as existing workspace documents.
export function lightDirection(ui) {
  const control = el('div', null, 'light-direction');
  const sphere = el('div', null, 'light-globe');
  sphere.setAttribute('aria-hidden', 'true');
  sphere.title = 'Drag to aim the light';
  const knobs = el('div', null, 'light-axes');
  const vector = String(ui.get('scene.direction', '0.58,0.58,0.58')).split(',').map(Number);
  const [x, y, z] =
    vector.every(Number.isFinite) && Math.hypot(...vector) > 0 && vector.length === 3
      ? vector
      : [1, 1, 1];
  function axis(name, min, max, initial) {
    const label = el('label'),
      track = el('input'),
      value = el('output');
    track.type = 'range';
    track.min = min;
    track.max = max;
    track.value = Math.round(initial);
    track.setAttribute('aria-label', 'Light ' + name.toLowerCase());
    track.oninput = () => update(true);
    label.append(el('span', name), value, track);
    knobs.append(label);
    return { track, value };
  }
  const turn = 180 / Math.PI;
  const azimuth = axis('Azimuth', -180, 180, Math.atan2(x, z) * turn);
  const elevation = axis('Elevation', -90, 90, Math.atan2(y, Math.hypot(x, z)) * turn);
  function update(store) {
    const a = azimuth.track.valueAsNumber / turn,
      b = elevation.track.valueAsNumber / turn;
    const v = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
    sphere.style.setProperty('--lamp-x', 50 + v[0] * 44 + '%');
    sphere.style.setProperty('--lamp-y', 50 - v[1] * 44 + '%');
    sphere.style.setProperty('--lamp-bright', String((v[2] + 1) * 0.36 + 0.25));
    for (const axis of [azimuth, elevation]) {
      axis.value.value = axis.track.value + '°';
      axis.track.setAttribute('aria-valuetext', axis.value.value);
    }
    if (store) ui.set('scene.direction', v.map((n) => Number(n.toFixed(4))).join(', '));
  }
  function aim(event) {
    const box = sphere.getBoundingClientRect();
    let x = (2 * (event.clientX - box.left)) / box.width - 1,
      y = 1 - (2 * (event.clientY - box.top)) / box.height;
    const r = Math.max(1, Math.hypot(x, y));
    x /= r;
    y /= r;
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    azimuth.track.value = Math.round(Math.atan2(x, z) * turn);
    elevation.track.value = Math.round(Math.asin(y) * turn);
    update(true);
  }
  sphere.onpointerdown = (e) => {
    if (e.button === 0 && e.isPrimary) {
      sphere.setPointerCapture(e.pointerId);
      aim(e);
    }
  };
  sphere.onpointermove = (e) => {
    if (sphere.hasPointerCapture(e.pointerId)) aim(e);
  };
  control.append(sphere, knobs);
  update(false);
  return ui.row('Light direction', control);
}
