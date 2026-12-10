// The guide's fixed-length, pinned chain, integrated at 120 Hz. Geometry is
// measured only when the board moves. Animation updates just the SVG paths.
export function createMappingCords(svg) {
  const segments = 14;
  const chains = new Map();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0,
    last = 0,
    accumulator = 0,
    remaining = 0;
  const svgElement = (tag) => document.createElementNS('http://www.w3.org/2000/svg', tag);

  function makeCurve(a, b, sag) {
    return Array.from({ length: segments + 1 }, (_, i) => {
      const t = i / segments,
        x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t + 4 * t * (1 - t) * sag;
      return { x, y, oldX: x, oldY: y };
    });
  }

  function relax({ points, length, gravity }) {
    for (let i = 1; i < segments; i++) {
      const p = points[i],
        vx = (p.x - p.oldX) * 0.97,
        vy = (p.y - p.oldY) * 0.97;
      p.oldX = p.x;
      p.oldY = p.y;
      p.x += vx;
      p.y += vy + (gravity * 1600) / (120 * 120);
    }
    for (let pass = 0; pass < 8; pass++) {
      for (let j = 0; j < segments; j++) {
        const i = pass % 2 ? segments - 1 - j : j,
          a = points[i],
          b = points[i + 1];
        const dx = b.x - a.x,
          dy = b.y - a.y,
          distance = Math.hypot(dx, dy) || 0.001;
        const factor = (1 - length / distance) * (i === 0 || i === segments - 1 ? 1 : 0.5);
        if (i > 0) {
          a.x += dx * factor;
          a.y += dy * factor;
        }
        if (i < segments - 1) {
          b.x -= dx * factor;
          b.y -= dy * factor;
        }
      }
    }
  }

  // Smooth the simulated vertices; keep the first and last points exactly at the sockets.
  function draw(chain) {
    const pts = chain.points,
      end = pts[segments];
    const xy = (x, y) => x.toFixed(2) + ' ' + y.toFixed(2);
    let path = 'M' + xy(pts[0].x, pts[0].y);
    for (let i = 1; i < segments; i++) {
      const a = pts[i],
        b = pts[i + 1];
      path +=
        ' Q' +
        xy(a.x, a.y) +
        ' ' +
        (i === segments - 1 ? xy(end.x, end.y) : xy((a.x + b.x) / 2, (a.y + b.y) / 2));
    }
    for (const element of chain.paths) element.setAttribute('d', path);
  }

  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = remaining = accumulator = 0;
  }

  function animate(now) {
    if (!chains.size || !chains.values().next().value.group.isConnected) {
      stop();
      return;
    }
    accumulator += Math.min((now - last) / 1000, 0.05);
    last = now;
    while (remaining && accumulator >= 1 / 120) {
      for (const chain of chains.values()) relax(chain);
      accumulator -= 1 / 120;
      remaining--;
    }
    for (const chain of chains.values()) draw(chain);
    frame = remaining ? requestAnimationFrame(animate) : 0;
  }

  function makeChain() {
    const group = svgElement('g');
    const paths = ['underlay', 'strand', 'hit'].map((role) => {
      const path = svgElement('path');
      path.setAttribute('class', 'cable-' + role);
      group.append(path);
      return path;
    });
    const tails = svgElement('path');
    tails.setAttribute('class', 'cable-continuation');
    const plug = svgElement('circle');
    plug.setAttribute('class', 'cable-plug');
    plug.setAttribute('r', '3.5');
    group.append(tails, plug);
    return { group, paths, tails, plug };
  }

  function tail(point) {
    if (!point.side) return '';
    const dy = point.side === 'above' ? 2.25 : -2.25;
    return 'M' + (point.x - 2.5) + ' ' + (point.y + dy) + ' l2.5 ' + -dy + ' l2.5 ' + dy;
  }

  function update(specs) {
    const kept = new Set();
    let changed = false;
    for (const spec of specs) {
      let chain = chains.get(spec.id);
      if (!chain) {
        chain = makeChain();
        chains.set(spec.id, chain);
      }
      kept.add(spec.id);
      if (chain.group.parentNode !== svg) svg.append(chain.group);
      chain.group.dataset.loose = String(!!spec.loose);
      chain.plug.style.display = spec.tip ? '' : 'none';
      if (spec.tip) {
        chain.plug.setAttribute('cx', spec.tip.x);
        chain.plug.setAttribute('cy', spec.tip.y);
      }
      chain.group.dataset.channel = spec.channel || '';
      chain.group.style.setProperty('--wire', spec.color);
      chain.paths[1].dataset.wire = spec.channel || 'preview';
      chain.group.dataset.sourceEdge = spec.a.side || '';
      chain.group.dataset.targetEdge = spec.b.side || '';
      const key = [spec.a.x, spec.a.y, spec.b.x, spec.b.y, spec.a.side, spec.b.side].join();
      if (chain.key === key) continue;
      chain.key = key;
      changed = true;
      chain.gravity = spec.a.side === 'below' && spec.b.side === 'below' ? -1 : 1;
      const sag = chain.gravity * Math.min(17, 5 + Math.abs(spec.b.x - spec.a.x) * 0.1 + spec.rank * 2);
      const initial = makeCurve(spec.a, spec.b, sag);
      chain.length =
        initial
          .slice(1)
          .reduce((sum, p, i) => sum + Math.hypot(p.x - initial[i].x, p.y - initial[i].y), 0) / segments;
      chain.rest = initial;
      if (!chain.points || motion.matches) chain.points = initial.map((p) => ({ ...p }));
      else {
        chain.points[0] = initial[0];
        chain.points[segments] = initial[segments];
      }
      chain.tails.setAttribute('d', tail(spec.a) + tail(spec.b));
      draw(chain);
    }
    for (const [id, chain] of chains)
      if (!kept.has(id)) {
        chain.group.remove();
        chains.delete(id);
      }
    if (!chains.size || motion.matches) {
      stop();
      return;
    }
    if (changed) {
      remaining = 180;
      if (!frame) {
        last = performance.now();
        accumulator = 0;
        frame = requestAnimationFrame(animate);
      }
    }
  }

  function reduceMotion() {
    if (!motion.matches) return;
    stop();
    for (const chain of chains.values()) {
      chain.points = chain.rest.map((p) => ({ ...p }));
      draw(chain);
    }
  }
  motion.addEventListener('change', reduceMotion);
  function retract(id, fromSource) {
    const chain = chains.get(id);
    if (!chain || motion.matches) return;
    chains.delete(id);
    const { group } = chain;
    const anchor = chain.points[fromSource ? 0 : segments];
    group.removeAttribute('data-loose');
    group.removeAttribute('data-channel');
    chain.paths[1].removeAttribute('data-wire');
    group.style.pointerEvents = 'none';
    group.style.transformOrigin = anchor.x + 'px ' + anchor.y + 'px';
    const animation = group.animate([{ transform: 'scale(1)' }, { transform: 'scale(0)' }], {
      duration: 145,
      easing: 'ease-out',
      fill: 'forwards',
    });
    animation.onfinish = animation.oncancel = () => group.remove();
    return group;
  }
  return {
    update,
    retract,
    dispose() {
      stop();
      motion.removeEventListener('change', reduceMotion);
      for (const chain of chains.values()) chain.group.remove();
      chains.clear();
    },
  };
}
