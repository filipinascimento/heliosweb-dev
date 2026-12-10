// Result summaries retain bins, class counts or distance profiles, never per-node result vectors.
import { el } from './catalog.js';

const format = (value) =>
  Number.isFinite(value)
    ? Number(value.toPrecision(4)).toLocaleString(undefined, { maximumSignificantDigits: 4 })
    : '—';
function tick(value) {
  const a = Math.abs(value);
  return a && (a < 0.001 || a >= 10000)
    ? value.toExponential(1).replace('.0e', 'e')
    : String(Number(value.toPrecision(3)));
}
function labelWidth(text) {
  const canvas = document.createElement('canvas');
  const metrics = canvas.getContext('2d');
  metrics.font = '10px system-ui';
  return Math.ceil(metrics.measureText(text).width);
}
const ns = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, text) {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text != null) node.textContent = text;
  return node;
}
function chart(title) {
  const figure = el('figure', null, 'analysis-chart');
  const plot = svg('svg', { viewBox: '0 0 280 106', role: 'img', 'aria-label': title });
  figure.append(el('figcaption', title), plot);
  return { figure, plot };
}
function metrics(items) {
  const grid = el('dl', null, 'analysis-stats');
  for (const [name, value] of items) {
    const cell = el('div');
    cell.append(el('dt', name), el('dd', typeof value === 'number' ? format(value) : value));
    grid.append(cell);
  }
  return grid;
}
export function distribution(values) {
  let min = Infinity,
    max = -Infinity,
    sum = 0,
    count = 0;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    min = Math.min(min, value);
    max = Math.max(max, value);
    sum += value;
    count++;
  }
  if (!count) return { count: 0, bins: [] };
  const bins = new Array(min === max ? 1 : Math.min(16, Math.ceil(Math.sqrt(count)))).fill(0);
  for (const value of values)
    if (Number.isFinite(value)) {
      const index = min === max ? 0 : Math.floor(((value - min) / (max - min)) * bins.length);
      bins[Math.min(bins.length - 1, index)]++;
    }
  return { count, min, max, mean: sum / count, bins };
}
export function renderDistribution(result) {
  const { bins, count, min, max, mean } = result;
  if (!count) return [el('p', 'No finite values')];
  const { figure, plot } = chart('Node distribution');
  const width = 266 / bins.length,
    peak = Math.max(...bins);
  bins.forEach((n, index) => {
    const height = (70 * n) / peak;
    const bar = svg('rect', {
      x: 7 + index * width,
      y: 78 - height,
      width: Math.max(1, width - 2),
      height,
      class: 'analysis-bar',
    });
    const from = min + ((max - min) * index) / bins.length,
      to = min + ((max - min) * (index + 1)) / bins.length;
    bar.append(
      svg(
        'title',
        {},
        (from === to ? format(from) : format(from) + '–' + format(to)) + ' · ' + n + ' nodes',
      ),
    );
    plot.append(bar);
  });
  plot.append(svg('line', { x1: 6, x2: 274, y1: 79, y2: 79, class: 'analysis-axis' }));
  plot.append(
    svg(
      'text',
      { x: min === max ? 140 : 6, y: 98, 'text-anchor': min === max ? 'middle' : 'start' },
      tick(min),
    ),
  );
  if (min !== max) plot.append(svg('text', { x: 274, y: 98, 'text-anchor': 'end' }, tick(max)));
  return [
    figure,
    metrics([['Nodes', count], ['Mean', mean], ['Maximum', max], ...(result.extra || [])]),
  ];
}
export function summarizeDimension(result) {
  // Helios returns one observation per integer graph distance, starting with radius zero.
  const global = result.globalDimension,
    local = result.averageNodeDimension;
  let max = -Infinity;
  for (const value of global) if (Number.isFinite(value)) max = Math.max(max, value);
  return { global, local, max, nodes: result.selectedCount, level: result.maxLevel };
}
export function renderDimension(result) {
  const { figure, plot } = chart('Dimension by graph distance');
  let low = 0,
    high = 0;
  for (const series of [result.global, result.local])
    for (const value of series)
      if (Number.isFinite(value)) {
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
  const magnitude = Math.max(Math.abs(low), Math.abs(high));
  if (Math.abs(low) < magnitude * 1e-7) low = 0;
  if (Math.abs(high) < magnitude * 1e-7) high = 0;
  const left = 8 + Math.max(labelWidth(tick(low)), labelWidth(tick(high)));
  const x = (i) => left + ((266 - left) * i) / Math.max(1, result.level);
  const y = (value) => 77 - (68 * (value - low)) / (high - low || 1);
  for (const v of new Set([low, high])) {
    plot.append(svg('line', { x1: left, x2: 266, y1: y(v), y2: y(v), class: 'analysis-axis' }));
    plot.append(svg('text', { x: left - 4, y: y(v) + 3, 'text-anchor': 'end' }, tick(v)));
  }
  for (const [series, cls] of [
    [result.global, 'global'],
    [result.local, 'local'],
  ]) {
    let path = '',
      pen = false;
    for (let i = 0; i < series.length; i++) {
      if (!Number.isFinite(series[i])) {
        pen = false;
        continue;
      }
      path += (pen ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(series[i]).toFixed(2) + ' ';
      pen = true;
    }
    plot.append(svg('path', { d: path, class: 'analysis-line ' + cls }));
  }
  plot.append(
    svg('text', { x: left, y: 97 }, '0'),
    svg('text', { x: 150, y: 97, 'text-anchor': 'middle' }, 'Distance (hops)'),
    svg('text', { x: 266, y: 97, 'text-anchor': 'end' }, result.level),
  );
  const legend = el('div', null, 'analysis-chart-key');
  legend.append(el('span', 'Global', 'global'), el('span', 'Mean per node', 'local'));
  figure.append(legend);
  return [
    figure,
    metrics([
      ['Global maximum', result.max],
      ['Nodes', result.nodes],
    ]),
  ];
}
export function summarizeCommunities(net, name, result) {
  const counts = new Map();
  net.withBufferAccess(
    () => {
      const values = net.getNodeAttributeBuffer(name).view;
      for (const id of net.nodeIndices) counts.set(values[id], (counts.get(values[id]) || 0) + 1);
    },
    { nodeIndices: true },
  );
  // Keep only the six largest groups for display. A network may have one group per node.
  const top = [];
  for (const [id, size] of counts) {
    let i = top.findIndex((item) => size > item.size || (size === item.size && id < item.id));
    if (i === -1) i = top.length;
    if (i < 6) {
      top.splice(i, 0, { id, size });
      if (top.length > 6) top.pop();
    }
  }
  return { groups: result.communityCount, modularity: result.modularity, top };
}
export function renderCommunities(result) {
  const figure = el('figure', null, 'analysis-chart');
  figure.append(
    el('figcaption', result.groups > result.top.length ? 'Largest communities' : 'Community sizes'),
  );
  for (const { id, size } of result.top) {
    const row = el('div', null, 'analysis-community');
    const bar = el('i');
    bar.style.width = (100 * size) / result.top[0].size + '%';
    const track = el('span', null, 'analysis-community-track');
    track.append(bar);
    row.append(el('span', 'Group ' + id), track, el('strong', String(size)));
    figure.append(row);
  }
  return [
    metrics([
      ['Communities', result.groups],
      ['Modularity', result.modularity],
    ]),
    figure,
  ];
}
