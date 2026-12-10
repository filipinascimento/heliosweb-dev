import HeliosNetwork from '/docs/assets/vendor/helios/helios-network.js';
import { Helios } from '/docs/assets/vendor/helios/helios-web.es.js';
import { sampleNetwork as sample } from '../panels/topics.js';
export const emptyGraph = (directed) => HeliosNetwork.create({ directed });
export async function createGraph() {
  const { groups: fields, nodes, edges } = sample;
  const network = await HeliosNetwork.create({
    directed: false,
    initialNodes: nodes.length,
    initialEdges: edges.length,
  });
  network.networkAttribute('title','Research topics',{type:'string'});
  const ids = new Map(nodes.map((n, i) => [n.id, i]));
  network.addEdges(
    Uint32Array.from(
      edges.flatMap((e) => [ids.get(e.source), ids.get(e.target)]),
    ),
  );
  network.nodeAttribute(
    'Field',
    nodes.map((n) => fields[n.group].name),
    { type: 'string' },
  );
  network.categorizeNodeAttribute('Field', { sortOrder: 'alphabetical' });
  network.nodeAttribute(
    'Topic',
    nodes.map((n) => n.name),
    { type: 'string' },
  );
  network.nodeAttribute(
    'Degree',
    nodes.map((n) => n.degree),
  );
  network.edgeAttribute(
    'Weight',
    edges.map((e) => e.weight),
  );
  network.nodeAttribute(
    '_helios_visuals_position',
    nodes.map((n) => [n.x - 420, 250 - n.y, 0]),
    { type: 'float', dimension: 3 },
  );
  const h = new Helios(network, {
    container: document.querySelector('#graph'),
    mode: '2d',
    renderer: new URLSearchParams(location.search).get('renderer') || undefined,
    ui: false,
    session: false,
    quickControls: false,
    layout: { type: 'static' },
    camera: { autoFitCoverage: 1, autoFitPaddingRatio: 0.08 },
  });
  await h.ready;
  h.behavior.interface.update({
    fullscreenBreakpoint: 0,
    compactBreakpoint: 0,
  });
  h.background('#101319');
  const palette = ['#78afff', '#bb9af7', '#ffaf64', '#69cdb6', '#ef8fa7'];
  fields.forEach((field, i) => (field.color = palette[i]));
  const entries = network.getNodeAttributeCategoryDictionary('Field').entries;
  h.behavior.mappers.setChannelConfig('node', 'color', {
    type: 'categorical',
    attributes: 'Field',
    domain: entries.map((e) => e.id),
    range: entries.map(
      (e) => palette[fields.findIndex((g) => g.name === e.label)],
    ),
    meta: { categorical: { preferScheme: false, sortOrder: 'alphabetical' } },
  });

  h.nodeMapper.channel('size').from('Degree').linear([1, 18], [4, 13]).done();
  h.edgeMapper
    .channel('width')
    .from('Weight')
    .linear([1, 8], [0.7, 1.7])
    .done();
  h.nodeSizeBase(0).nodeSizeScale(1).edgeWidthBase(0).edgeWidthScale(1);
  h.labels({
    mode: 'auto',
    source: 'Topic',
    fallbackSources: [],
    maxVisible: 5,
    minScreenRadiusPx: 0,
  });
  h.legends({ showNodeColor: true, showNodeSize: false, showEdgeWidth: false });
  return h;
}
