// Orthographic SVG instrument for the signed camera orbit axis.
let sequence = 0;
const round = value => Number(value.toFixed(3));
const degrees = radians => radians * 180 / Math.PI;

// Fixed view of a reference sphere. Project the visible part of each spherical
// parallel and meridian once, including the tilt of the reference grid.
function orbitContours(svg, radius) {
  const grid = svg('g', { class: 'orbit-contours' });
  const tilt = 0.32,
    ct = Math.cos(tilt),
    st = Math.sin(tilt);
  function contour(at, start, end, steps) {
    const path = [];
    let previous;
    for (let i = 0; i <= steps; i++) {
      const [lat, lon] = at(start + ((end - start) * i) / steps);
      const x = Math.cos(lat) * Math.sin(lon),
        latY = Math.sin(lat),
        lonZ = Math.cos(lat) * Math.cos(lon);
      const y = ct * latY - st * lonZ,
        z = st * latY + ct * lonZ;
      const point = [50 + radius * x, 50 - radius * y, z];
      function add(command, p) {
        path.push(command + round(p[0]) + ' ' + round(p[1]));
      }
      if (previous && z >= 0 !== previous[2] >= 0) {
        const t = previous[2] / (previous[2] - z);
        add(
          z >= 0 ? 'M' : 'L',
          point.map((v, k) => previous[k] + t * (v - previous[k])),
        );
      }
      if (z >= 0) add(previous ? 'L' : 'M', point);
      previous = point;
    }
    grid.append(svg('path', { d: path.join(' ') }));
  }
  for (const lat of [-0.63, 0, 0.63]) contour((lon) => [lat, lon], -Math.PI, Math.PI, 84);
  for (const lon of [-1.18, -0.45, 0.28, 1.01]) contour((lat) => [lat, lon], -Math.PI / 2, Math.PI / 2, 42);
  return grid;
}

// Render only the small number of analytically projected solids that can
// change when aiming. The glass, graticule and reusable SVG nodes stay in place.
export function orbitGlobe(diagram, svg) {
  const id = 'orbit-' + ++sequence;
  const defs = svg('defs');
  function gradient(label, type, geometry, stops) {
    const name = id + '-' + label;
    const gradient = svg(type, { id: name, ...geometry });
    for (const [offset, color, alpha = 1] of stops)
      gradient.append(svg('stop', { offset, 'stop-color': color, 'stop-opacity': alpha }));
    defs.append(gradient);
    return 'url(#' + name + ')';
  }
  const glassFill = gradient('glass', 'radialGradient', { cx: '.31', cy: '.24', r: '.8' }, [
    [0, '#8dabb8', 0.83],
    [0.27, '#526f80', 0.78],
    [0.6, '#293e50', 0.8],
    [0.87, '#112436', 0.89],
    [1, '#374a58', 0.86],
  ]);
  const edgeFill = gradient('rim', 'linearGradient', { x1: '.10', y1: '.12', x2: '.83', y2: '.94' }, [
    [0, '#c5d1ce'],
    [0.42, '#829ba2'],
    [0.8, '#263a48'],
    [1, '#68838c'],
  ]);
  const metal = gradient('metal', 'linearGradient', { x1: 0, y1: 0, x2: 0, y2: 1 }, [
    [0, '#283d46'],
    [0.18, '#7a9b9e'],
    [0.36, '#e1e9db'],
    [0.54, '#9ab2b1'],
    [0.82, '#527078'],
    [1, '#263f4f'],
  ]);
  const rimMetal = gradient('collar', 'linearGradient', { x1: 0, y1: 0, x2: 0, y2: 1 }, [
    [0, '#374852'],
    [0.21, '#8298a0'],
    [0.37, '#e1e6df'],
    [0.65, '#778d97'],
    [1, '#253743'],
  ]);
  const shell = svg('circle', { cx: 50, cy: 50, r: 33, fill: glassFill });
  const grid = orbitContours(svg, 33);
  const rim = svg('circle', { cx: 50, cy: 50, r: 33, fill: 'none', stroke: edgeFill, 'stroke-width': 0.9 });
  const interior = svg('path', { id: id + '-axle', fill: metal });
  const clip = svg('clipPath', { id: id + '-glass-clip' });
  clip.append(svg('circle', { cx: 50, cy: 50, r: 33 }));
  defs.append(clip);
  // Transmit some of the internal axle and far handle through the glass.
  // Using their live SVG geometry preserves their shading and silhouette.
  const transmitted = svg('g', { 'clip-path': 'url(#' + id + '-glass-clip)' });
  const farImage = svg('use', { opacity: 0.42 });
  transmitted.append(farImage, svg('use', { href: '#' + interior.id, opacity: 0.28 }));
  // An orthographic cylinder has an elliptical cross-section and a constant
  // silhouette width. Its end cap collapses to a straight edge at the equator.
  function cylinder(a, b, r, z) {
    const rx = round(Math.abs(z) * r),
      ar = `A${rx} ${r} 0 0 1 `;
    return `M${a} ${-r}H${b}${ar}${b} ${r}H${a}${ar}${a} ${-r}Z`;
  }
  const tipPalette = [
    [91, 97, 86],
    [153, 140, 100],
    [231, 206, 143],
  ];
  const sides = 6;
  const ring = Array.from({ length: sides }, (_, i) => {
    const a = (2 * Math.PI * (i + 0.25)) / sides;
    return [Math.cos(a), Math.sin(a)];
  });
  const ends = [1, -1].map((sign) => {
    const group = svg('g', { id: id + '-end-' + sign, class: 'orbit-axis-end', 'data-sign': sign });
    const sleeve = svg('path', { fill: metal });
    const collar = svg('path', { fill: rimMetal });
    const face = svg('ellipse', { fill: sign === 1 ? '#a1926b' : '#95a8aa' });
    group.append(sleeve, collar, face);
    const tip = svg('g', { class: 'orbit-tip' });
    const underside = svg('path', { fill: '#c4aa76', stroke: '#ebd59d', 'stroke-width': 0.6 });
    const tipFaces = ring.map(() => svg('polygon'));
    if (sign === 1) {
      tip.append(underside, ...tipFaces);
      group.append(tip);
    }
    const endCap = svg('g', { class: 'orbit-end-cap' });
    const socket = svg('ellipse', { fill: '#273e4b', stroke: '#d1d8cc', 'stroke-width': 0.7 });
    const slot = svg('line', { stroke: '#b6c5c8', 'stroke-width': 1, 'stroke-linecap': 'round' });
    if (sign === -1) {
      endCap.append(socket, slot);
      group.append(endCap);
    }
    return { sign, group, sleeve, collar, face, tip, underside, tipFaces, endCap, socket, slot };
  });
  return ([x, y, z]) => {
    const planar = Math.hypot(x, y),
      az = Math.atan2(-y, x);
    const transform = (angle) => `translate(50 50) rotate(${round(degrees(angle))})`;
    interior.setAttribute('transform', transform(az));
    interior.setAttribute('d', cylinder(round(-33 * planar), round(33 * planar), 2.75, z));
    for (const {
      sign,
      group,
      sleeve,
      collar,
      face,
      tip,
      underside,
      tipFaces,
      endCap,
      socket,
      slot,
    } of ends) {
      const depth = sign * z,
        angle = sign === 1 ? az : az + Math.PI;
      group.setAttribute('transform', transform(angle));
      group.dataset.back = String(sign === 1 ? z < 0 : z >= 0);
      const p = (t) => round(t * planar);
      sleeve.setAttribute('d', cylinder(p(31), p(38), 2.6, depth));
      const end = sign === 1 ? 38 : 44;
      const radius = sign === 1 ? 5.8 : 5.3;
      collar.setAttribute('d', cylinder(p(36), p(end), radius, depth));
      face.setAttribute('cx', p(depth >= 0 ? end : 36));
      face.setAttribute('rx', round(Math.abs(depth) * radius));
      face.setAttribute('ry', radius);
      if (sign < 0) {
        endCap.style.display = depth <= 0 ? 'none' : '';
        socket.setAttribute('cx', p(end));
        socket.setAttribute('rx', round(Math.abs(depth) * 3.7));
        socket.setAttribute('ry', 3.7);
        slot.setAttribute('x1', p(end) - round(1.4 * depth));
        slot.setAttribute('x2', p(end) + round(1.4 * depth));
        slot.setAttribute('y1', 1.55);
        slot.setAttribute('y2', -1.55);
        continue;
      }
      // A hexagonal arrowhead keeps its facets visible head-on and in profile.
      const slope = 7.6 / 11;
      const base = ([c, s]) => `${round(38 * planar + 7.6 * depth * c)},${round(7.6 * s)}`;
      underside.style.display = depth < 0 ? '' : 'none';
      if (depth < 0) {
        underside.setAttribute('d', 'M' + ring.map(base).join(' L') + 'Z');
        if (group.firstChild !== tip) group.prepend(tip);
      } else if (group.lastChild !== tip) group.append(tip);
      for (let i = 0; i < sides; i++) {
        const a = ring[i],
          b = ring[(i + 1) % sides];
        const c = (a[0] + b[0]) / 2,
          s = (a[1] + b[1]) / 2;
        const nz = -c * planar + slope * depth;
        const facet = tipFaces[i];
        facet.style.display = nz < 0 ? 'none' : '';
        if (nz < 0) continue;
        const radial = c * depth + slope * planar;
        const nx = radial * Math.cos(angle) - s * Math.sin(angle);
        const ny = radial * Math.sin(angle) + s * Math.cos(angle);
        const brightness = Math.max(
          0,
          Math.min(1, (-0.38 * nx - 0.64 * ny + 0.65 * nz) / Math.hypot(c, s, slope)),
        );
        const shades = brightness > 0.5 ? tipPalette.slice(1) : tipPalette.slice(0, 2);
        const f = brightness > 0.5 ? (brightness - 0.5) * 2 : brightness * 2;
        const color =
          'rgb(' + shades[0].map((v, k) => Math.round(v + f * (shades[1][k] - v))).join(' ') + ')';
        facet.setAttribute('fill', color);
        facet.setAttribute('stroke', color);
        facet.setAttribute('points', base(a) + ' ' + base(b) + ' ' + p(49) + ',0');
      }
    }
    const [near, far] = z >= 0 ? ends : [ends[1], ends[0]];
    if (diagram.lastChild !== near.group) {
      farImage.setAttribute('href', '#' + far.group.id);
      diagram.replaceChildren(defs, far.group, interior, shell, transmitted, grid, rim, near.group);
    }
  };
}
