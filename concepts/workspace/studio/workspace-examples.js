// Both fixtures are shared with the public Helios showcases and carry the NetworkX
// BSD license beside them. The karate club records are from W. Zachary (1977);
// the character co-appearance graph is from D. Knuth, The Stanford GraphBase.
import HeliosNetwork from '/docs/assets/vendor/helios/helios-network.js';

export const workspaceExamples = [
  {
    id: 'example:karate',
    icon: 'club',
    name: 'Karate club',
    nodes: 34,
    edges: 78,
    asset: 'karate-club.json',
  },
  {
    id: 'example:characters',
    icon: 'cast',
    name: 'Les Misérables',
    nodes: 77,
    edges: 254,
    asset: 'les-miserables.json',
  },
];

export async function loadExample(example) {
  const response = await fetch(new URL(example.asset, import.meta.url));
  if (!response.ok) throw Error('Could not open ' + example.name + ' (' + response.status + ')');
  const { nodes, edges } = await response.json();
  const network = await HeliosNetwork.create({
    directed: false,
    initialNodes: nodes.length,
    initialEdges: edges.length,
  });
  const degree = new Uint16Array(nodes.length);
  for (const [a, b] of edges) {
    degree[a]++;
    degree[b]++;
  }
  const club = example.icon === 'club',
    field = club ? 'Club' : 'Community';
  try {
    network.networkAttribute('title',example.name,{type:'string'});
    network.addEdges(edges);
    network.nodeAttribute(
      'Name',
      nodes.map((n, i) => (club ? 'Member ' + (i + 1) : n.name)),
      { type: 'string' },
    );
    network.nodeAttribute(
      field,
      nodes.map((n) => (club ? n.club : 'Group ' + (n.group + 1))),
      { type: 'string' },
    );
    network.categorizeNodeAttribute(field);
    network.nodeAttribute('Degree', degree);
    network.nodeAttribute(
      '_helios_visuals_position',
      nodes.map((n) => n.position),
      { type: 'float', dimension: 3 },
    );
    return {
      network,
      configure(h) {
        const colors = club
          ? ['#f3a26f', '#7bbce6']
          : [
              '#d18fb7',
              '#7bbce6',
              '#99c49d',
              '#e0b16d',
              '#ab98d8',
              '#76b6ac',
              '#df8b82',
              '#99aede',
              '#e4bf82',
              '#a9cba3',
              '#c69db4',
              '#72b3cb',
            ];
        const categories = network.getNodeAttributeCategoryDictionary(field).entries;
        h.behavior.mappers.setChannelConfig('node', 'color', {
          type: 'categorical',
          attributes: field,
          domain: categories.map((item) => item.id),
          range: categories.map((_, i) => colors[i % colors.length]),
        });
        h.nodeMapper
          .channel('size')
          .from('Degree')
          .linear([1, Math.max(...degree)], [5, 13])
          .done();
        h.edgeMapper.channel('width').constant(1).done();
        h.labels({ mode: 'selected-only', source: 'Name', fallbackSources: [] });
        h.legends({ showNodeColor: true, showEdgeWidth: false, showNodeSize: false });
        h.frameNetwork({ animate: false, paddingRatio: 0.1 });
      },
    };
  } catch (error) {
    network.dispose();
    throw error;
  }
}
