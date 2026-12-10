# Helios panel studies

Open the same 119-topic, 340-edge workbench sample in [Shelf](https://dev.heliosweb.io/concepts/workspace/panels/#shelf), [Mapping bench](https://dev.heliosweb.io/concepts/workspace/panels/#wiring), or [Data ledger](https://dev.heliosweb.io/concepts/workspace/panels/#ledger). The [single-panel host](https://dev.heliosweb.io/concepts/workspace/panels/#embed) mounts just Mappers. Use the panel title to drag, its edge to resize, or its **⋯** menu to place it by keyboard. The workspace button at the foot of the canvas saves the panel arrangement on this device.

## What should open first?

Start with Shelf. Color a network by **Field**, then change it to **Degree**. The graph and legend explain the difference immediately. A user who needs a fixed domain, another palette or a threshold can open the full mapper in the same workspace. Selecting a node leaves that mapping editor open.

Mapping bench puts the relationship between attributes and visual channels on the left and the actual editor on the right. A wire answers “what drives this?” The editor answers “how?” The initial diagram shows three relationships so the text stays legible. In a production version, focus the diagram on one element type or selected channel and scroll its attribute list. A wire should open its channel editor directly.

Data ledger gives a node or edge row enough room to read. Try searching for **Protein folding** and clicking its row, then inspect the graph selection. Click a degree histogram bar to select all matching nodes. Searching rows is local to the sheet. Applying a graph filter is a separate operation with an explicit rendering or rendering-and-layout scope. The compact screen opens the sheet collapsed over the graph.

## Where each capability belongs

| A user wants to… | Surface and level of detail | Status in the study |
| --- | --- | --- |
| Open or save data, examine attributes, export a figure | Shelf file icon opens Data. Keep figure size, layers and real/hybrid SVG in its Figure tab. | Native Helios panel |
| Import and repair a file or generate a network | Data → Import preview. Show source/target columns, inferred types, duplicate IDs and missing endpoints before committing. Keep generators alongside import. | Column assignment is a sample preview in Panels. Repair, file parsing and generators are workbench integration work. |
| Color, size or shape nodes and decorate edges | Start with the compact mapping selector. Full Mappers retains categorical assignments, thresholds, ranges, transforms and palettes. The connections panel can float beside it. | Live native editor plus live summary of three channels |
| Style the source and target differently | Keep endpoint choices under the relevant edge channel. Native node passthrough has endpoint choices on supported channels. The workbench also models independent source/target rules. Preserve both rules and their domains in the document. | Existing native choices are live. The workbench split-rule editor still needs a channel-by-channel parity test. |
| Change labels, legends, density, blending, geometry or 3D effects | Place common toggles first in Scene. Keep label channels and density mappings in Mappers and legend placement in Legends. AO, routing and other rendering settings stay accessible in Scene. | Native Scene, Mappers and Legends |
| Move the layout or camera | Put start/pause, fit and zoom in the existing graph toolbar. Open Layout for static, force and embedding parameters. Open Camera for fit, follow, view and navigation settings. | Native Layout, Camera and quick controls |
| Select, inspect, edit or filter elements | Keep pointer, move, area selection and edit gestures on the graph. Enable editing in Inspector. Keep mixed values, editable attributes and selection styles accessible. Filters retain their own scope. | Native Inspector, Filter and Selection. The sample sheet follows selection and picks rows by ID. |
| Explore data in a table | Offer nodes, edges, search, sorting, selection-only view and attribute columns in an attachable sheet. A row selection should work in either direction with the graph. | Sample rows, search and linked selection work. The production version needs a virtual grid and live attribute reads. |
| Compute a metric, cluster a graph or compare a distribution | Choose an analysis and output attribute, then open the resulting attribute in Mappers. Keep algorithm parameters inside the operation. Distinguish graph measurements from renderer performance. | Selectable degree histogram and a settings mock for analysis. Bring workers, cancellation, weighted/directed parameters, centrality and community algorithms over from the workbench. |
| Check rendering performance or diagnose a scene | Keep Metrics and Debug in the panel catalog. An embedding host can omit both. | Native panels |
| Save a project and continue later | A named workspace owns a graph or data reference, attributes, mappings, filters, layout state, camera, valid selected IDs and panel arrangement. Put Open, Duplicate, Rename and Download in the workspace menu. Keep undo/redo on the document. | Open Workspace documents from the workspace button to try naming and duplicating a sample or choosing a recovered draft. Names last until reload. Arrangement persistence works separately. Full document persistence, legacy session migration, undo/redo and recovery are plan items. |

## How to keep the UI modular

The current app constructs its panels together in [docs/app/main.js](https://github.com/filipinascimento/helios-web/blob/489f14a4841191229a6ef8bfbdd88f26fd779dba/docs/app/main.js#L1007). In these studies each panel has a factory. The app chooses an arrangement. A host can choose just one factory today:

```js
// helios is the host's initialized Helios instance.
const ui = new HeliosUI({ helios, allowDrag: true });
const mapper = ui.createMappersPanel({ dock: 'right' });
```

Use the same mechanism for a custom view with `ui.createPanel({ id, title, content, dock })`. Let the host provide a panel, replace the view of a built-in control, choose the initial arrangement, or use the behaviors without any panel UI. Keep selection, mappings and filters on the graph. They have to agree when both the host and the panel change them. A panel can move independently of its behavior.

1. **Prove the first interaction.** With a first-time user, open a network, color by a category, change the size domain and inspect an outlier. With a returning user, try the same graph as a table, undock the mapper and return to a saved arrangement. Test keyboard placement and narrow screens too.
2. **Extract a panel catalog from the app.** Each entry declares an ID, label, factory, optional behavior dependencies and disposal hook. Split the Data/Scene factory. Park a panel to keep its unfinished edits. On actual disposal, release its listeners and resources. Cover repeated open, close and remount, two hosts on one page, and a host that mounts only its own panel.
3. **Add a versioned workspace document.** Keep device-local recovery drafts distinct from explicit saves. Read legacy sessions and offer to save recovered work as a named document. Preserve unsupported module state on round trip so a minimal embed can reopen a full workspace. Verify position, selection and mapping identity after reload, deletion and reimport. Store a view arrangement as a small document section. Dock sides, panel order, widths, free positions and collapse state already have serialization hooks. Top/bottom snap would need new docking support.
4. **Port workbench operations behind adapters.** Start with the linked, virtualized sheet and import preview. Read visible rows through Helios Network, subscribe to graph changes and test sparse IDs and topology edits. Then bring in endpoint mapping and analysis, including cancellation and undo. Each result should be usable immediately as an attribute in the existing Mappers panel. Keep this processing out of the render loop.

## Implementation evidence

The review used the running Helios dev app at revision `489f14a` and the **local working version** of the network workbench, including its current interface. Fable 5.2 reviewed screenshots of both and excerpts from their implementations. Its most useful objection was that a wire diagram alone cannot explain a mapper's transform or domain. The bench keeps both representations visible.

- Helios implements the panel factories in [HeliosUI.js](https://github.com/filipinascimento/helios-web/blob/489f14a4841191229a6ef8bfbdd88f26fd779dba/src/ui/HeliosUI.js), dock ordering in [PanelManager.js](https://github.com/filipinascimento/helios-web/blob/489f14a4841191229a6ef8bfbdd88f26fd779dba/src/ui/panels/PanelManager.js), and channel controls in [MappersPanel.js](https://github.com/filipinascimento/helios-web/blob/489f14a4841191229a6ef8bfbdd88f26fd779dba/src/ui/panels/MappersPanel.js).
- In the workbench checkout, the corresponding implementations are `concepts/panes.js`, `papers.js`, `grid.js`, `cords.js`, `range-editor.js`, `helios-edge-mapping.js`, `network-filter-panel.js`, `analysis.js`, `import.js` and `figure-export.js`. The illustrative topic data comes from `concepts/data.js`.
