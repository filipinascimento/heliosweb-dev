import { AttributeType } from '/docs/assets/vendor/helios/helios-network.js';
import {
  distribution,
  renderDistribution,
  summarizeDimension,
  renderDimension,
  summarizeCommunities,
  renderCommunities,
} from './analysis-results.js';

// A method supplies its own editable parameters, execution, and result presentation.
// run() returns compact report data only. Long runs check ctx.check() after yielding.
const registered = new Map();
const changes = new EventTarget();
export function onAnalysisMethodsChanged(listener, options) {
  changes.addEventListener('change', listener, options);
  return () => changes.removeEventListener('change', listener);
}
export function registerAnalysisMethod(method) {
  if (
    !method?.id ||
    !method.label ||
    !method.group ||
    !Array.isArray(method.parameters) ||
    typeof method.run !== 'function' ||
    typeof method.renderResult !== 'function'
  ) {
    throw new TypeError(
      'An analysis method needs an id, label, group, parameters, run and renderResult.',
    );
  }
  if (registered.has(method.id))
    throw new Error('Analysis method already registered: ' + method.id);
  registered.set(method.id, method);
  changes.dispatchEvent(new Event('change'));
  return () => {
    if (registered.get(method.id) !== method) return;
    registered.delete(method.id);
    changes.dispatchEvent(new Event('change'));
  };
}
export function analysisMethods() {
  return Array.from(registered.values());
}

const choice = (key, label, options, initial) => ({ key, label, options, initial, type: 'select' });
const number = (key, label, initial, min, step = 1, opts = {}) => ({
  key,
  label,
  initial,
  type: 'number',
  min,
  step,
  ...opts,
});
const checkbox = (key, label, initial) => ({ key, label, initial, type: 'toggle' });
const input = (key, label, initial) => ({ key, label, initial, type: 'text' });
const advanced = (...fields) => fields.map((f) => ({ ...f, advanced: true }));
const direction = choice(
  'direction',
  'Direction',
  [
    ['both', 'Both'],
    ['in', 'Incoming'],
    ['out', 'Outgoing'],
  ],
  'both',
);
const weight = choice(
  'weight',
  'Edge weight',
  ({ weights }) => [['', 'Unweighted'], ...weights],
  '',
);
const output = (name, label = 'Output attribute') => input('output', label, name);
const yieldMs = number('yieldMs', 'Yield (ms)', 0, 0);
const budget = (n) =>
  advanced(
    number('timeoutMs', 'Step timeout (ms)', 60, 0),
    number('chunkBudget', 'Work per step', n, 1),
    yieldMs,
  );
const config = (p) => ({
  direction: p.direction,
  edgeWeightAttribute: p.weight || null,
  outNodeAttribute: p.output || null,
});
const distributionMethod = (id, label, parameters, run) =>
  registerAnalysisMethod({
    id,
    label,
    parameters,
    run,
    group: 'Metrics',
    renderResult: renderDistribution,
  });
distributionMethod('degree', 'Degree', [direction, output('degree')], (net, p) =>
  distribution(net.measureDegree(config(p)).values),
);
distributionMethod(
  'strength',
  'Strength',
  [
    weight,
    direction,
    choice(
      'measure',
      'Aggregate',
      [
        ['sum', 'Sum'],
        ['average', 'Average'],
        ['minimum', 'Minimum'],
        ['maximum', 'Maximum'],
      ],
      'sum',
    ),
    output('strength'),
  ],
  (net, p) => distribution(net.measureStrength({ ...config(p), measure: p.measure }).values),
);
distributionMethod(
  'clustering',
  'Local clustering',
  [
    choice(
      'variant',
      'Variant',
      [
        ['unweighted', 'Unweighted'],
        ['onnela', 'Onnela'],
        ['newman', 'Newman'],
      ],
      'unweighted',
    ),
    { ...weight, when: (p) => p.variant !== 'unweighted' },
    direction,
    output('clustering'),
  ],
  (net, p) => {
    if (p.variant !== 'unweighted' && !p.weight)
      throw new Error('Choose an edge weight for the weighted variant.');
    return distribution(
      net.measureLocalClusteringCoefficient({
        ...config(p),
        variant: p.variant,
        edgeWeightAttribute: p.variant === 'unweighted' ? null : p.weight,
      }).values,
    );
  },
);
distributionMethod(
  'eigenvector',
  'Eigenvector centrality',
  [
    weight,
    direction,
    output('eigenvector_centrality'),
    ...advanced(
      number('maxIterations', 'Maximum iterations', 256, 1),
      number('tolerance', 'Tolerance', 1e-6, 0, 1e-6),
      number('chunkIterations', 'Iterations per step', 16, 1),
      yieldMs,
    ),
  ],
  async (net, p, ctx) => {
    let result,
      completed = 0;
    while (completed < p.maxIterations) {
      ctx.check();
      result = net.measureEigenvectorCentrality({
        ...config(p),
        outNodeAttribute: null,
        maxIterations: Math.min(p.chunkIterations, p.maxIterations - completed),
        tolerance: p.tolerance,
        initialValues: result?.valuesByNode,
        executionMode: 'single-thread',
      });
      completed += Math.max(1, result.iterations);
      ctx.progress(completed, p.maxIterations, 'iterations');
      if (result.converged || completed >= p.maxIterations) break;
      await ctx.yield();
    }
    ctx.check();
    writeScores(net, p.output, result);
    return {
      ...distribution(result.values),
      extra: [
        ['Eigenvalue', result.eigenvalue],
        ['Iterations', completed],
        ['Converged', result.converged ? 'Yes' : 'No'],
      ],
    };
  },
);
distributionMethod(
  'betweenness',
  'Betweenness centrality',
  [
    weight,
    checkbox('normalize', 'Normalize', true),
    output('betweenness_centrality'),
    ...advanced(number('sourceChunk', 'Sources per step', 64, 1), yieldMs),
  ],
  async (net, p, ctx) => {
    let result,
      processed = 0;
    const total = net.nodeCount;
    while (processed < total) {
      ctx.check();
      // Only this chunk of active IDs crosses a yield. The network wrapper may allocate WASM memory.
      const sources = net.withBufferAccess(
        () => net.nodeIndices.slice(processed, processed + p.sourceChunk),
        { nodeIndices: true },
      );
      result = net.measureBetweennessCentrality({
        ...config(p),
        outNodeAttribute: null,
        sourceNodes: sources,
        normalize: p.normalize,
        accumulate: !!result,
        initialValues: result?.valuesByNode,
        executionMode: 'single-thread',
      });
      if (result.processedSources !== sources.length)
        throw new Error('Unable to process the requested sources. Check the edge weights.');
      processed += result.processedSources;
      ctx.progress(processed, total, 'sources');
      if (processed < total) await ctx.yield();
    }
    ctx.check();
    writeScores(net, p.output, result);
    return { ...distribution(result.values), extra: [['Sources', processed]] };
  },
);
// Iterative methods publish only their completed scores. Canceled jobs leave an existing attribute intact.
function writeScores(net, name, result) {
  if (!name) return;
  if (!net.hasNodeAttribute(name)) net.defineNodeAttribute(name, AttributeType.Float, 1);
  const info = net.getNodeAttributeInfo(name);
  if (info.type !== AttributeType.Float || info.dimension !== 1)
    throw new Error('Output attribute must be a scalar float.');
  net.withBufferAccess(() => {
    const { view, bumpVersion } = net.getNodeAttributeBuffer(name);
    view.set(result.valuesByNode);
    bumpVersion();
  });
}
const sessionOptions = (p, ctx) => ({
  signal: ctx.signal,
  yieldMs: p.yieldMs,
  stepOptions: { timeoutMs: p.timeoutMs, chunkBudget: p.chunkBudget },
  onProgress: (info) => {
    ctx.progress(info.progressCurrent, info.progressTotal);
  },
});
registerAnalysisMethod({
  id: 'dimension',
  label: 'Dimensionality',
  group: 'Metrics',
  parameters: [
    choice(
      'method',
      'Estimator',
      [
        ['leastsquares', 'Least squares'],
        ['central', 'Centered difference'],
        ['backward', 'Backward difference'],
        ['forward', 'Forward difference'],
      ],
      'leastsquares',
    ),
    number('maxLevel', 'Maximum distance', 12, 1),
    output('dimension_max'),
    ...advanced(
      number('order', 'Order', 2, 1, 1, {
        limit: (p) => (p.method === 'leastsquares' ? 32 : p.method === 'central' ? 4 : 6),
      }),
      checkbox('saveLevels', 'Save per-node profiles', false),
      { ...input('levels', 'Profile attribute', 'dimension_levels'), when: (p) => p.saveLevels },
      {
        ...choice(
          'encoding',
          'Profile encoding',
          [
            ['vector', 'Float vector'],
            ['string', 'JSON string'],
          ],
          'vector',
        ),
        when: (p) => p.saveLevels,
      },
      {
        ...number('precision', 'String precision', 6, 0, 1, { max: 12 }),
        when: (p) => p.saveLevels && p.encoding === 'string',
      },
    ),
    ...budget(200),
  ],
  async run(net, p, ctx) {
    const outputs = {
      outNodeMaxDimensionAttribute: p.output || null,
      outNodeDimensionLevelsAttribute: p.saveLevels ? p.levels || 'dimension_levels' : null,
      dimensionLevelsEncoding: p.encoding,
      dimensionLevelsStringPrecision: p.precision,
    };
    if (
      outputs.outNodeDimensionLevelsAttribute &&
      outputs.outNodeDimensionLevelsAttribute === p.output
    )
      throw new Error('Use separate attributes for the maximum and the distance profile.');
    const session = net.createDimensionSession({
      ...outputs,
      maxLevel: p.maxLevel,
      method: p.method,
      order: p.order,
      captureNodeDimensionProfiles: p.saveLevels,
    });
    try {
      await session.run(sessionOptions(p, ctx));
      ctx.check();
      return summarizeDimension(session.finalize(outputs));
    } finally {
      session.dispose();
    }
  },
  renderResult: renderDimension,
});
registerAnalysisMethod({
  id: 'community',
  label: 'Leiden',
  group: 'Communities',
  channels: ['color'],
  parameters: [
    number('resolution', 'Resolution', 1, 0, 0.1, { sliderMax: 4 }),
    weight,
    output('community'),
    ...advanced(
      number('seed', 'Seed', 1, 0),
      number('maxLevels', 'Maximum levels', 32, 1),
      number('maxPasses', 'Maximum passes', 8, 1),
    ),
    ...budget(20000),
  ],
  async run(net, p, ctx) {
    if (!p.output) throw new Error('Enter an output attribute for community membership.');
    const session = net.createLeidenSession({
      edgeWeightAttribute: p.weight || null,
      resolution: p.resolution,
      seed: p.seed,
      maxLevels: p.maxLevels,
      maxPasses: p.maxPasses,
      outNodeCommunityAttribute: p.output,
    });
    // runWorker also disposes its session.
    const result = await session.runWorker(sessionOptions(p, ctx));
    ctx.check();
    return summarizeCommunities(net, p.output, result);
  },
  renderResult: renderCommunities,
});
