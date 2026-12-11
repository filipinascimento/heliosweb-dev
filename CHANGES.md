# Development preview changes

## Studio workspace prototype

The canvas toolbar names the dimension of the view. The first button of its view arm reads 2D or 3D. Pressing it opens the two choices beside the arm, and choosing one switches the view. The Dimension switch of the Scene & effects panel stays: the button and the switch follow each other, and the dimension is kept with the workspace. A setting that changes away from its control is reported with `controls.follow(key, value, previous)`, which updates the saved value and the control on screen.

In the Layout panel, the state of a running layout and its temperature use the two columns of a setting row. Running, Idle or Paused and the name Temperature stand with the labels. The pause and reheat buttons start where the controls start. The temperature trace spans the width of a slider and its reading stands under the number fields. Before, the state and the name sat at the left edge of the panel and the trace kept a width of 140 px, so the two lines came apart from the settings in a wide panel.

A table fills the height its panel has, so only the table scrolls. A floating panel that is made shorter takes the height from its table, and a taller one gives it to the table. Every region that scrolls inside a panel shows the same arrows as the panel: a table, a list of attributes or visuals, a palette list. The arrow up of a table lies under its column headings. The list of workspaces scrolls under its heading and shows the arrow too. Dialogs do not have arrows yet.

A setting that differs from its default carries a small filled circle after its label, in the space before the control, as in the Helios Web app. A label keeps its lines when the circle appears. Pressing the circle restores the default. The default of a setting is the value it was first shown with in the workspace. This is a first version: number, colour and text fields, menus, switches and choice strips have marks. Ranges with two ends, the mapper and whole sections do not yet. The marks are meant to hold keyframes later.

In the mapper a connector has no colour until it is connected. A connection gives its line and both of its connectors one colour, and each line has its own. An attribute that feeds several visuals shows the colours of all its lines. Attribute connectors used to carry a colour of their own and visual connectors a coloured ring, connected or not.

The scroll tracks of the mapper's two lists sit in the cable gutter between them, as in the Network Workbench. The connectors are inset from the tracks, so a scroll thumb no longer covers them.

Camera is a view of the Scene & effects panel. The Layout & camera panel is now Layout.

A floating panel has a grip in its lower right corner. Dragging it sets the panel's width and height: a shorter panel scrolls its content, and a taller one stops above the bottom edge of the window. Pressing the grip twice returns the height to what the content needs. The size is kept with the workspace.

A panel docked at a side takes the height it needs, and the column scrolls as one, as the docks of the Helios Web app do. Panels used to share the column in proportion to their content, so switching a tab resized them and each one scrolled on its own. Scroll hints sit over the column, and choosing a panel in the navigation brings it into view.

A floating panel stays inside the window. It ends 8 px above the bottom edge and scrolls its content there, where it used to run off the window. When the window shrinks, or the panel is dropped with only its header in view, it moves so that at least 160 px of it stays visible. A narrower window moves it left. Its chosen position is kept, so it returns when the window grows again.

The navigation has scroll hints. In a short window the rail shows a chevron on its bottom edge when tools are hidden below, and one on its top edge after scrolling. On a phone the strip of tools shows them at its left and right ends. Pressing a hint pages through the navigation.

Docking a dragged panel takes a push against the frame, wherever the header was grabbed. Once its left or right edge is pushed 12 px past the frame, that dock is offered. Before, the pointer itself had to come within 80 px of the window edge, long after the panel had stopped against it. The docks above and below take a firmer push of 24 px past where the panel stops, or the pointer reaching the window edge. Before, they were offered as soon as the pointer came within 48 px of the top or 58 px of the bottom, before the panel touched the edge. A panel can float flush with any edge.

Touch layouts are more compact. Buttons, tabs, rows and sliders are 36 px tall and text fields 34 px, where they were 44 and 40. The bottom navigation is 46 px. Both control sizes are set once in `instruments.css`, as `--touch-target` and `--touch-field`. The page also sets `text-size-adjust: 100%`, so iOS Safari keeps the authored text sizes in landscape.

On a phone, drag the grip above the focused sheet to resize it. The sheet follows the finger and keeps the height where it is released. Releasing near the bottom collapses it to its title, and the top is the tall preset. The grip reaches above the sheet edge, and the title row drags the same way. The height button draws its own arrow and cycles collapsed, fitted and tall. Tall now enlarges short panels too, and a dragged height gives a data table the added rows.

A panel that hides content beyond an edge shows a chevron on that edge. Pressing it scrolls most of a page. The cue appears on panel contents, on tab strips that scroll sideways and on each column of a wide dock. The phone canvas toolbar is smaller, and it uses the blurred panel material when Blur panel backgrounds is on.

Selection and Filters now show their range controls when opened with a numeric attribute such as node Degree or edge Weight.

When a horizontal dock has corner priority, resizing the window also resizes the adjacent side panels. Their headers and tabs stay visible while the controls scroll inside.

The workspace library opens from the navigation. The overview includes names and graph statistics, and the Save button shows the document’s status. Arrange can reset and undo the panel layout.

Node and edge tables recycle rows on a continuous scrollbar. Mapping rows open editors and ports connect attributes to visuals. Scene exposes shading and ambient occlusion switches, an arrow for light direction, and larger slider targets.

Bottom-docked panels share a resizable row beneath the canvas. Docked panels meet at square seams. Panel blur is a startup preference in Arrange. Narrow panel tabs switch to labeled icons on hover or focus. Scene uses one 2D/3D switch, and Studio displays readable attribute types across Data, Inspector and Mapping.

Top and bottom docks can share a row horizontally. Drag either end across a side dock to change which panel occupies the corner. Each occupied dock has one shared resize handle. Wide settings panels group related controls into columns, and phone layouts use one focused sheet. The network summary keeps node and edge counts together. The Light from control places the base on the illuminated side and points the arrow inward. Its normalized X/Y/Z values locate the source in camera space.

In Camera, a shaded globe shows the orbit axis passing through the graph center. A faceted arrowhead marks the positive end, and a recessed cap marks the opposite end. Drag either end or enter its direction in XYZ or azimuth and elevation. Turning the camera updates the display while preserving the chosen world axis. The lighting control offers the same coordinate choices. Phones keep the active panel beside the graph in landscape and below it in portrait.

Data → Network now holds the Editable network switch. It controls the canvas editing tools and selected attributes in Inspector. The Light from globe uses continuous diffuse shading as the source moves around its surface.

Open network and Save network are available in the navigation rail. Search and Selected rows share a compact toolbar above each data table. Column headings stay in place while the table recycles rows, including when jumping to the end of a large network.

Docked panels share their title row with tabs wherever space permits. Section headings and expandable options have distinct treatments. Title drags suppress text selection. Changing a tab keeps neighbouring panel headers anchored. The graph extends beneath partial docks and glass menus, and scrolling stays inside the active panel or list.

In wide top and bottom docks, each settings column scrolls independently. A thin divider marks the boundary between columns.

The bottom row extends under short side stacks. Its end handles set priority when panels meet. Side panels resize to their active tabs and scroll when the stack fills the window. Side panels, floating windows and phone sheets show tabs below the title. Wide horizontal docks can put tabs beside the full title.
