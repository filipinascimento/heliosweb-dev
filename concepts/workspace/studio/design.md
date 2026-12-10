# Helios workspace studio

[Open the full mockup](https://dev.heliosweb.io/concepts/workspace/studio/) · [Interface audit](./interface-audit.md)

The first screen is a named document. Its Contents tab shows the graph, element counts, current color mapping, selection and filters. Each entry opens the tool that owns it. The left navigator stays stable while the user selects things on the canvas. It can collapse to a single Helios mark. The active tool uses one side dock; a second tool stays open if the user pins it or moves it to the other side. Panel titles drag and their placement menus also work by keyboard.

## Where controls live

| Module | Common decisions | Details near the decision |
| --- | --- | --- |
| Workspace | See contents, create, open, name, duplicate or download a document | Local history, recovery drafts, previous save, persistence diagnostics |
| Network data | Open a graph, browse node and edge rows, inspect attributes | Sheet-local search and selection scope; a row selects its graph element |
| Inspect & select | Inspect a pick, edit attributes, build or recall a selection, filter the graph | Source and target interaction, selectors, hover and selection styling, dimming, filter scope and component size |
| Analyze | Choose a measure, run it, use the resulting attribute | Degree, strength, clustering, eigenvector and betweenness share a tab. Communities and dimensionality have their own tabs. Output names, weights, convergence and scheduling remain with each algorithm. |
| Appearance | Node, edge or label channel; density; legend visibility | Attribute, mapper type, ranges, missing values and endpoint choices stay with their channel. Edges also owns geometry, arrowheads and adaptive rendering. Labels combines source, typography and mapped styles. Each channel opens its actual editor. |
| Layout & camera | Choose the layout, set positions or change framing | Force parameters, scheduling, convergence, orbit, fitting and animation stay inside the corresponding tab |
| Scene & effects | Dimension, background, compositing and lighting | Shading, ambient occlusion, blend settings, semantic zoom and supersampling |
| Export | Choose a figure, network file or portable workspace | Figure-specific dimensions, vector/hybrid content, overlays, transparency and supersampling |

A named workspace carries graph data and attributes in BXNet, the native visualization snapshot and panel placement. Explicit saves and recovery drafts have independent slots in IndexedDB. Duplicate and portable import produce a new document ID. The file format is specific to this study. The workbench's historical archive format and existing Helios sessions need import adapters before adoption.

The mockup uses real Helios controls. It reorganizes their contents as a design experiment outside the library. For the production API, extract view factories for the sections now built inside individual panels. Give each view mount, activate, deactivate and dispose hooks; keep state in the Helios behaviors. Hosts could mount a single view (such as edge geometry), compose tabs, or use the entire workspace. The inspector needs visibility notifications for graph picking. Figure preview needs activation and deactivation. Those lifecycles matter even for a panel moved between docks.

## Workbench ideas carried over

The document library, linked data sheets, paired table import, seeded generation, a saved arrangement and metric-to-mapping navigation appear in the mockup. The table reader is paged; it exposes selection and attribute values. Workbench's two-axis virtual grid, inline cell editing, per-operation undo journal, source attachments, legend brushing and independent paired endpoint rules remain production integration work. Native graph attributes are editable in Inspector. Current Helios graph metrics retain their native scope. Running on a filtered subgraph would require passing that scope into each computation.

## Design review

Fable 5.2 reviewed the feature inventory after we inspected the running apps and source. Its recommendation changed the opening view from a color mapper to the contents of a named workspace. We kept a direct Legends tab because one legend setting can affect several channels. The distinction between saved visual state and device-specific rendering preferences still needs a production policy.

A review path: open **Workspace → Import**, create a workspace from the paired sample tables, find **Station** in **Network data → Nodes**, select its row, and inspect it. In **Analyze → Communities**, run Leiden and follow its output into **Appearance → Nodes**. Pin that panel to the left. Open **Export → Figure** on the right. Save, duplicate or download the workspace and reopen it.
