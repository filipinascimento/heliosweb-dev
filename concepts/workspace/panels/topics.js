// A deterministic, illustrative topic network shared by the three concepts.
export const sampleNetwork = (() => {
  const groups = [
    {
      name: "Networks",
      color: "#5078dc",
      center: [236, 157],
      terms:
        "Network science|Graph theory|Community detection|Small worlds|Random graphs|Modularity|Centrality|Diffusion|Clustering|Percolation|Link prediction|Graph sampling|Connectivity|Multilayer graphs|Assortativity|Motifs|Degree sequence|Path length|Homophily|Graph matching|Backbones|Robustness|Edge density|Coauthorship|Bipartite graphs",
    },
    {
      name: "Learning",
      color: "#9b74d4",
      center: [586, 123],
      terms:
        "Machine learning|Representation learning|Embeddings|Optimization|Model selection|Loss functions|Transfer learning|Decision trees|Regression|Generalization|Cross validation|Attention|Bayesian learning|Neural networks|Classification|Kernel methods|Reinforcement|Gradient descent|Feature selection|Clustering loss|Pretraining|Prediction|Autoencoders|Graph learning",
    },
    {
      name: "Design",
      color: "#e09246",
      center: [434, 276],
      terms:
        "Visual analytics|Data visualization|Interaction|Perception|Visual encoding|Color theory|Visual search|Graph drawing|View coordination|Data interaction|Annotation|Explanation|User studies|Usability|Attention maps|Dashboard design|Typography|Cartography|Uncertainty|Spatial reasoning|Exploration|Design systems|Visual grammar",
    },
    {
      name: "Life science",
      color: "#3a9c92",
      center: [240, 386],
      terms:
        "Systems biology|Gene networks|Genomics|Metabolism|Protein folding|Cell signaling|Transcription|Evolution|Phenotyping|Proteomics|Ecology|Binding sites|Gene expression|Microbiology|DNA repair|Epigenetics|Metabolomics|Population dynamics|Enzymes|Immunology|Cell division|Protein networks|Biophysics",
    },
    {
      name: "Complexity",
      color: "#d77f96",
      center: [671, 361],
      terms:
        "Complex systems|Collective behavior|Emergence|Feedback|Adaptation|Resilience|Dynamics|Self organization|Phase change|Synchronization|Fractals|Criticality|Equilibrium|Entropy|Multiscale models|Agent models|Cooperation|Nonlinearity|Bifurcation|Attractors|Oscillations|Chaos|Scaling laws|Tipping points",
    },
  ];
  let seed = 718;
  function rand() {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const nodes = [],
    edges = [],
    linked = new Set();
  function link(source, target) {
    if (!source || !target || source === target) return;
    const key = [source.id, target.id].sort().join(":");
    if (linked.has(key)) return;
    linked.add(key);
    source.degree++;
    target.degree++;
    edges.push({
      id: "e" + (edges.length + 1),
      source: source.id,
      target: target.id,
      weight: 1 + Math.floor(rand() * 8),
      type:
        source.group === target.group
          ? groups[source.group].name
          : "Across fields",
    });
  }
  const clusters = groups.map((group, g) => {
    const cluster = group.terms.split("|").map((name, j) => {
      const angle = 2.39996 * j + g * 0.7 + (rand() - 0.5) * 0.76;
      const r = Math.sqrt(j / 24) * (1 + (rand() - 0.5) * 0.35);
      const node = {
        id: "n" + String(nodes.length + 1).padStart(3, "0"),
        name,
        group: g,
        j,
        degree: 0,
        x: group.center[0] + Math.cos(angle) * r * (g === 3 ? 115 : 138),
        y: group.center[1] + Math.sin(angle) * r * (g === 2 ? 84 : 102),
      };
      nodes.push(node);
      return node;
    });
    for (let j = 1; j < cluster.length; j++) {
      const nearest = cluster
        .slice(0, j)
        .sort(
          (a, b) =>
            (a.x - cluster[j].x) ** 2 +
            (a.y - cluster[j].y) ** 2 -
            ((b.x - cluster[j].x) ** 2 + (b.y - cluster[j].y) ** 2),
        );
      nearest.slice(0, j % 4 === 0 ? 3 : 2).forEach((n) => link(cluster[j], n));
      if (j % 3 === 0) link(cluster[j], cluster[0]);
      if (j % 5 === 0) link(cluster[j], cluster[1]);
    }
    return cluster;
  });
  [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 4],
    [2, 3],
    [2, 4],
    [3, 4],
  ].forEach(([a, b]) => {
    const pairs = clusters[a]
      .flatMap((n) =>
        clusters[b].map((m) => ({
          n,
          m,
          d: Math.hypot(n.x - m.x, n.y - m.y) * (1 + rand() * 0.48),
        })),
      )
      .sort((a, b) => a.d - b.d);
    pairs.slice(0, 4).forEach(({ n, m }) => link(n, m));
    link(clusters[a][0], clusters[b][0]);
  });
  return { groups, nodes, edges };
})();
