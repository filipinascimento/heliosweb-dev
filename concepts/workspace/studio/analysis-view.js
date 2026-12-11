import { el } from './catalog.js';
import { analysisMethods, onAnalysisMethodsChanged } from './analysis-methods.js';

const networks = new WeakMap();
const recentViews = new WeakMap();
const visibleReports = new WeakMap();
function networkRuns(network) {
  let runs = networks.get(network);
  if (!runs) {
    runs = new Map();
    networks.set(network, runs);
  }
  return runs;
}
// Empty workspaces park the previous renderer instead of replacing its network.
export function cancelAnalysis(network) {
  for (const run of networks.get(network)?.values() || []) run.controller?.abort();
}
function fingerprint(net, p) {
  const version = net.getTopologyVersions();
  return [version.node, version.edge, p.weight ? net.getEdgeAttributeVersion(p.weight) : 0].join(
    '/',
  );
}
function methodEditor(method, ui, h, weights) {
  const net = h.network,
    prefix = 'analysis.' + method.id + '.';
  const runs = networkRuns(net);
  if (!runs.has(method.id)) runs.set(method.id, { reports: new Map() });
  const run = runs.get(method.id);
  const form = el('div', null, 'analysis-form');
  const fields = new Map(),
    primary = [],
    advanced = [];
  for (const param of method.parameters) {
    const { key, label, type, initial } = param;
    let control;
    if (type === 'select') {
      const options =
        typeof param.options === 'function'
          ? param.options({ weights, network: net })
          : param.options;
      control = ui.select(prefix + key, options, initial);
    } else if (type === 'number') control = ui.number(prefix + key, initial, param);
    else if (type === 'text') control = ui.text(prefix + key, initial);
    else if (type === 'toggle') control = ui.toggle(prefix + key, initial);
    else throw new Error('Unknown analysis parameter type: ' + type);
    const row = ui.row(label, control);
    fields.set(key, { control, row, param });
    (param.advanced ? advanced : primary).push(row);
  }
  const values = () =>
    Object.fromEntries(
      Array.from(fields, ([key, { control }]) => [
        key,
        control.type === 'checkbox'
          ? control.checked
          : control.type === 'number'
            ? control.valueAsNumber
            : control.value.trim(),
      ]),
    );
  function reconcile() {
    const p = values();
    for (const { param, control, row } of fields.values()) {
      row.hidden = !!param.when && !param.when(p);
      if (param.limit) {
        control.max = param.limit(p);
        if (control.valueAsNumber > Number(control.max)) {
          control.value = control.max;
          ui.set(prefix + param.key, control.valueAsNumber);
        }
      }
    }
    sync();
  }
  form.addEventListener('change', reconcile);
  form.addEventListener('input', (event) => {
    if (event.target.type === 'text') sync();
  });
  const feedback = el('output', null, 'analysis-feedback');
  feedback.setAttribute('aria-live', 'polite');
  const progress = el('progress');
  progress.max = 1;
  progress.setAttribute('aria-label', 'Analysis progress');
  const calculate = ui.action('Calculate', async () => {
    if (run.controller) {
      run.controller.abort();
      return;
    }
    const p = values();
    for (const { control, row } of fields.values()) {
      if (!row.hidden && !control.reportValidity()) return;
    }
    if (!net.nodeCount) {
      run.message = 'Add nodes before running an analysis.';
      sync();
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const before = fingerprint(net, p);
    const check = () => {
      if (signal.aborted || net !== h.network || fingerprint(net, p) !== before) {
        controller.abort();
        throw new DOMException('Analysis canceled', 'AbortError');
      }
    };
    const stop = () => controller.abort();
    const unbind = [h.on('network:replaced', stop), net.on('topology:changed', stop)];
    if (p.weight)
      unbind.push(
        net.on('attribute:changed', (event) => {
          if (event.detail?.scope === 'edge' && event.detail?.name === p.weight) stop();
        }),
      );
    run.controller = controller;
    run.message = 'Calculating…';
    run.fraction = null;
    run.report = null;
    const notify = () => {
      run.paint?.();
      recentViews.get(net)?.();
    };
    notify();
    const started = performance.now();
    const defer = () => new Promise((resolve) => setTimeout(resolve, p.yieldMs || 0));
    try {
      await defer();
      check();
      const result = await method.run(net, p, {
        signal,
        check,
        yield: defer,
        progress(current, total, unit) {
          if (signal.aborted) return;
          run.fraction = total > 0 ? Math.min(1, current / total) : null;
          run.message = unit
            ? Math.min(current, total) + ' / ' + total + ' ' + unit
            : 'Calculating…';
          notify();
        },
      });
      check();
      run.report = {
        method,
        result,
        params: p,
        stamp: before,
        outputVersion: p.output ? net.getNodeAttributeVersion(p.output) : null,
      };
      run.message = [
        p.output ? 'Wrote ' + p.output : '',
        Math.round(performance.now() - started) + ' ms',
      ]
        .filter(Boolean)
        .join(' · ');
      run.report.message = run.message;
      visibleReports.set(net, run.report);
      run.message = '';
      run.reports.set(p.output || '', run.report);
      if (p.output || p.saveLevels)
        ui.set('analysis.lastRun', { method: method.id, attribute: p.output, time: Date.now() });
      h.requestRender();
    } catch (error) {
      run.message = signal.aborted ? 'Canceled' : error.message;
    } finally {
      for (const off of unbind) if (typeof off === 'function') off();
      run.controller = null;
      notify();
    }
  });
  function sync() {
    feedback.textContent = run.message || '';
    const p = values();
    const destinations = [
      p.output,
      ...(p.saveLevels ? [p.levels || 'dimension_levels'] : []),
    ].filter(Boolean);
    const existing = destinations.filter((name) => net === h.network && net.hasNodeAttribute(name));
    const actionLabel = run.controller
      ? 'Cancel'
      : existing.length
        ? 'Replace ' + existing.join(', ')
        : 'Calculate';
    if (calculate.textContent !== actionLabel) calculate.textContent = actionLabel;
    calculate.title = existing.length
      ? 'Recalculate and overwrite ' + existing.join(', ')
      : 'Calculate';
    progress.hidden = !run.controller;
    if (run.fraction == null) progress.removeAttribute('value');
    else progress.value = run.fraction;
  }
  run.paint = () => {
    if (form.isConnected && h.network === net) sync();
  };
  form.append(...primary);
  if (advanced.length) form.append(ui.more('Calculation settings', ...advanced));
  const actions = el('div', null, 'actions');
  actions.append(calculate);
  form.append(actions, feedback, progress);
  reconcile();
  return form;
}
export function analysisView(ui, h, weights, { signal } = {}) {
  let methods = analysisMethods();
  const select = el('select');
  function fillMenu(preferred) {
    methods = analysisMethods();
    const groups = new Map();
    select.replaceChildren();
    for (const method of methods) {
      let group = groups.get(method.group);
      if (!group) {
        group = el('optgroup');
        group.label = method.group;
        groups.set(method.group, group);
        select.append(group);
      }
      group.append(new Option(method.label, method.id));
    }
    select.value = methods.some((m) => m.id === preferred) ? preferred : methods[0].id;
  }
  fillMenu(ui.get('analysis.metric', 'degree'));
  const net = h.network,
    runs = networkRuns(net);
  const body = el('div'),
    recent = el('div', null, 'analysis-recent');
  const chart = el('section', null, 'analysis-result');
  chart.setAttribute('aria-label', 'Analysis result');
  let renderedReport, renderedValidity;
  function drawResult() {
    const report = visibleReports.get(net);
    if (!report || net !== h.network) return;
    const { params, method } = report;
    const same = fingerprint(net, params) === report.stamp;
    const valid = () =>
      h.network === net &&
      fingerprint(net, params) === report.stamp &&
      net.hasNodeAttribute(params.output) &&
      net.getNodeAttributeVersion(params.output) === report.outputVersion;
    const current = same && (!params.output || valid());
    const validity = same && current ? 'current' : same ? 'attribute' : 'network';
    if (report === renderedReport && validity === renderedValidity) return;
    renderedReport = report;
    renderedValidity = validity;
    chart.dataset.method = method.id;
    chart.replaceChildren(
      el('h3', method.label, 'group-label'),
      ...method.renderResult(report.result),
    );
    const note =
      validity === 'current'
        ? report.message
        : validity === 'network'
          ? 'Network changed · recalculate'
          : 'Output attribute changed · recalculate';
    chart.append(el('small', note, 'analysis-feedback'));
    if (params.output) {
      const actions = el('div', null, 'actions');
      for (const channel of method.channels || ['color', 'size']) {
        const map = ui.action('Map to node ' + channel, () => {
          if (!valid()) {
            drawResult();
            return;
          }
          ui.set('style.nodes.' + channel + '.source', params.output);
          ui.set('style.nodes.channel', channel);
          ui.show('style', 'nodes');
        });
        map.disabled = !current;
        actions.append(map);
      }
      chart.append(actions);
    }
  }
  const recentButtons = new Map();
  function drawRecent() {
    drawResult();
    const active = new Set();
    for (const [id, run] of runs) {
      const method = methods.find((m) => m.id === id);
      if (!method) continue;
      function entry(key, label, status, open) {
        active.add(key);
        let button = recentButtons.get(key);
        if (!button) {
          button = ui.action(label, open);
          button.append(el('small', status));
          recent.append(button);
          recentButtons.set(key, button);
        } else {
          button.onclick = open;
          if (button.lastElementChild.textContent !== status)
            button.lastElementChild.textContent = status;
        }
        button.setAttribute('aria-label', 'Show ' + label + ' · ' + status);
      }
      if (run.controller && id !== select.value) {
        const status = run.fraction == null ? 'Running…' : Math.round(run.fraction * 100) + '%';
        entry(id, method.label, status, () => {
          select.value = id;
          select.onchange();
        });
      }
      for (const [output, report] of run.reports) {
        if (report === visibleReports.get(net)) continue;
        const label = output && output !== id ? method.label + ' · ' + output : method.label;
        entry(id + '\0' + output, label, 'Result', () => {
          visibleReports.set(net, report);
          if (!run.controller) {
            for (const [key, value] of Object.entries(report.params))
              ui.set('analysis.' + id + '.' + key, value);
            run.report = report;
            run.message = '';
          }
          select.value = id;
          select.onchange();
        });
      }
    }
    for (const [key, button] of recentButtons)
      if (!active.has(key)) {
        button.remove();
        recentButtons.delete(key);
      }
  }
  let mountedRun;
  function draw() {
    if (mountedRun) mountedRun.paint = null;
    body.replaceChildren(
      methodEditor(
        methods.find((m) => m.id === select.value),
        ui,
        h,
        weights,
      ),
    );
    mountedRun = runs.get(select.value);
    drawRecent();
  }
  const refreshRecent = () => {
    if (recent.isConnected) drawRecent();
  };
  recentViews.set(net, refreshRecent);
  const off = onAnalysisMethodsChanged(
    () => {
      const previous = select.value;
      fillMenu(previous);
      if (select.value !== previous) select.onchange();
      else drawRecent();
    },
    { signal },
  );
  // Results respond to the inputs of the visible method. Renderer-owned attribute writes can
  // be frequent, so discard unrelated notifications before doing any layout or WASM reads.
  const unTopology = net.on('topology:changed', drawResult);
  const unAttr = net.on('attribute:changed', (event) => {
    const p = visibleReports.get(net)?.params;
    if (!p) return;
    const { scope, name } = event.detail;
    if ((scope === 'edge' && name === p.weight) || (scope === 'node' && name === p.output))
      drawResult();
  });
  signal?.addEventListener(
    'abort',
    () => {
      off();
      unTopology();
      unAttr();
      if (mountedRun) mountedRun.paint = null;
      if (recentViews.get(net) === refreshRecent) recentViews.delete(net);
    },
    { once: true },
  );
  select.onchange = () => {
    ui.set('analysis.metric', select.value);
    draw();
  };
  draw();
  const configuration = el('div');
  configuration.append(ui.row('Method', select), body);
  const results = el('div', null, 'analysis-output');
  results.append(chart, recent);
  const sections = el('studio-columns', null, 'dock-sections');
  sections.append(configuration, results);
  return [sections];
}
