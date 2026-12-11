# Helios workspace study

[Open the prototype](https://dev.heliosweb.io/concepts/workspace/studio/) · [Inventory of the two original interfaces](./interface-audit.md) · [Design notebook](./design-notebook.md) · [Adding a panel or method](./extensions.md)

The prototype is a design reference for a future Helios UI. Each panel, table, switch, palette and canvas tool is drawn by the prototype. The graph, its data, layout calculations and figure exports use Helios. Mapping, scene styling and some editing gestures demonstrate choices and relationships. Their prototype values can be saved even when they have no effect on the renderer.

## Working in a document

Library in the navigation opens a drawer with saved workspaces and two starter networks, Karate club and Les Misérables. Each row shows a network glyph and graph counts. Its menu can rename, duplicate or download the document. In Workspace → Overview, edit the workspace and network names independently and see the graph type, counts and mean degree. Import and History handle files and recovery. Save displays a check after the write completes. A recovery draft has its own status until you explicitly save.

Panels open at their last anchor. Switching tabs preserves placement. A pin keeps a panel open while browsing other tools. Drag the title to lift a panel. Edge markers show the available docks. Pushing the panel past an edge of the window offers that dock. The docks above and below take a firmer push. A highlighted seam shows where it will enter an existing stack. Escape returns it to its starting position. Drag the inner edge of either side dock to resize all its panels together. Arrow keys move the focused divider, and Shift adjusts it one pixel at a time. At the top and bottom, panels share the available row. Drag or click either end of a row to choose which dock takes precedence when they meet. The bottom row extends beneath a short side stack until their panels meet. The panel placement menu exposes the same options by keyboard. Wide settings panels arrange related sections in columns, and tables use the full width. Studio saves row heights and corner choices with the workspace. Short palettes give the area after their last control back to the graph. The graph tools form an L at the upper right of the visible canvas. Selection and editing tools extend left from the Helios Web mark. Fit, layout and zoom run down from it. The Helios Web mark opens links to the website, app and documentation. Selecting graph elements adds an Inspector shortcut below the editing tools.

**Arrange** offers three explicit starting layouts. Explore opens the workspace overview. Reset arrangement restores the default dock positions and widths. Inspect data pairs a table with the element inspector. Design a figure pairs mapping with export. Undo arrangement restores the previous positions. On a phone the navigation strip and one focused sheet take their place. Arrange remains at the end of the phone navigation strip. Drag the grip above a sheet, or its title row, to set how much of the graph is visible. The sheet follows the drag and keeps the released height. Its height button cycles collapsed, fitted and tall.

## From a question to a control

| Question | First view | When more detail is needed |
| --- | --- | --- |
| What data do I have? | Data shows graph counts and opens node or edge tables. Scroll continuously through either table. Visible rows are recycled. Choose an attribute to inspect its type, dimensions and sample values. | Reveal internal attributes, filter a table, inspect selected records or send a compatible attribute to Mapping. |
| What is this node or edge? | Select it on the graph or double-click its table row. Inspector shows Attribute, Type and Value. | Enable **Editable network** in Data → Network to change an attribute across the selection. Mixed values are marked. Selection also owns matching, saved sets, neighbors and hover or selection emphasis. |
| How do I narrow the graph? | Filters pairs the field and comparison with the rule it creates. | Filter scope and minimum component size stay beside the rules. Detach Filters to keep it open while inspecting. |
| What does a measure tell me? | Choose a measure or a community algorithm. Calculate shows its distribution, dimension profile or community sizes beside the results. | The method supplies its parameters and its own result display. Saved output attributes can be inspected or mapped. |
| How does data change the picture? | Mapping displays sources, channels and the connections between them. Click an attribute or visual to inspect it below the board. Connect their ports by dragging or activating each port in turn, or choose a source in the editor. | Cables hang under gravity while dragging and settle after release. Grab the connector or strand to reassign it. Hovering over a port leaves the connected cables in place. The editor shows the applicable palette, numeric scale, categories, defaults, transforms, bounds and overrides. Geometry and label settings stay beside the channels they affect. |
| Where are the nodes? | Layout pairs its algorithm and principal forces with a temperature history, pause and reheat. A static graph has a one-click route to a force layout. Camera contains framing and zoom. | Solver tuning changes with the algorithm. Tracking, animation and 3D orbit stay with Camera. |
| How should the graph be drawn? | Scene groups background, dimension, blending, directional light and ambient occlusion. Mapping owns density alongside its comparison controls. | Material, sampling, adaptive edge timing, log ratio support, label budgets and legend placement each have local disclosures. |
| How do I take this elsewhere? | Export presents file type, size, preview and download. Network and Workspace offer their respective file formats. | SVG exposes vector or hybrid content. Layers, transparency and resolution have separate disclosures. |

Shading, ambient occlusion, camera, filters and legends can detach independently. Closing a detached section returns the same controls to its owner. A portable workspace includes graph data, visualization state, prototype settings and the panel arrangement. Studio documents have their own file format.

## Design references

The local Workbench provided the two-column mapping board, data sheets, workspace library and handoff from a calculation to a mapping. Compare its implementation in `network-workbench/concepts/workspace.js`, `cords.js` and `range-editor.js` with the current Helios feature inventory above.

- Cytoscape distinguishes a visual property's data mapping from its default value. Studio shows both in the selected channel's editor. [Cytoscape Styles](https://manual.cytoscape.org/en/stable/Styles.html)
- Blender uses sockets to make input and output relationships visible. Studio adds a two-click route for keyboard and touch. [Blender socket editing](https://docs.blender.org/manual/en/5.0/interface/controls/nodes/editing.html)
- Figma scopes variables to compatible properties. Studio indicates which channels accept a selected attribute. [Applying variables](https://help.figma.com/hc/en-us/articles/15343107263511-Apply-variables-to-designs)
- Carbon ties actions to the current selection and uses consistent row sizing. Studio uses this in tables and the selection inspector. [Carbon data tables](https://carbondesignsystem.com/components/data-table/usage/)
- GNOME's spatial stability guidance and VS Code's movable views informed dock placement. Secondary settings follow the guidance on disclosing complex content. [GNOME principles](https://developer.gnome.org/hig/principles.html) · [VS Code custom layout](https://code.visualstudio.com/docs/configure/custom-layout) · [Accordion guidance](https://www.nngroup.com/articles/accordions-complex-content/)

For this revision, Apple’s guidance informed the 44-pixel touch targets on the graph tools. Ableton’s instrument controls informed the pairing of a live readout with direct adjustment. [Apple button guidance](https://developer.apple.com/design/human-interface-guidelines/buttons) · [Ableton device controls](https://www.ableton.com/en/manual/working-with-instruments-and-effects/)

Two reviews with Fable 5.2 informed the cable socket cues and the docking preview. The dragged panel stays opaque, the receiving panel dims, and one label marks the insertion point.

Fable 5.2 reviewed the full workspace and a two-panel capture. Its feedback led to the named document switcher, selection shortcut and consistent field markers. A remaining design question is how fit-to-view should treat an irregular area occupied by palettes. The current camera frames the full canvas, so a docked palette can cover a node.
