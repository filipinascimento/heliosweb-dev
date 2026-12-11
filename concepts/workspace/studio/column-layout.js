import { mountScrollHints, scrollHintStyles } from './scroll-hints.js';
// Slots keep controls in their original DOM and preserve their event handlers,
// focus and custom-element lifetimes when a dock gains or loses a column.
const sheet = new CSSStyleSheet();
sheet.replaceSync(`
  :host { display:block; position:relative; --column-min:0px; }
  :host([hidden]) { display:none; }
  .measure { position:absolute; visibility:hidden; pointer-events:none; height:0; width:var(--column-min,0px); }
  .column { min-width:0; min-height:0; overflow:auto; overscroll-behavior:contain; scrollbar-width:thin;
    padding:0 7px; box-sizing:border-box; }
  .column:first-of-type { padding-inline-start:2px; }
  .column:last-of-type { padding-inline-end:2px; }
  .column + .column { border-inline-start:1px solid color-mix(in srgb,currentColor 16%,transparent); }
`);

export class StudioColumns extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({mode:'open', slotAssignment:'manual'});
    root.adoptedStyleSheets = [sheet, scrollHintStyles];
    this.measure = document.createElement('i');
    this.measure.className = 'measure';
    this.stacked = document.createElement('slot');
    root.append(this.measure, this.stacked);
    this.lanes = [];
  }
  connectedCallback() {
    // The probe changes width when the panel's container query changes, even
    // if the panel itself retains its width while moving from a side dock.
    const schedule = () => {
      if (this.frame == null) this.frame = requestAnimationFrame(() => {
        this.frame = null;
        this.fitColumns(false);
      });
    };
    this.sizes = new ResizeObserver(schedule);
    this.sizes.observe(this);
    this.sizes.observe(this.measure);
    this.items = new MutationObserver(() => this.fitColumns());
    this.items.observe(this,{childList:true});
    this.fitColumns();
  }
  disconnectedCallback() {
    this.sizes.disconnect();
    this.items.disconnect();
    cancelAnimationFrame(this.frame);
    this.frame = null;
  }
  fitColumns(itemsChanged = true) {
    const min = this.measure.offsetWidth;
    const count = min ? Math.min(this.childElementCount, Math.floor(this.clientWidth / min)) : 0;
    const lanes = count >= 2 ? count : 0;
    if (!itemsChanged && this.lanes.length === lanes) return;
    while (this.lanes.length > lanes) {
      const lane = this.lanes.pop();
      lane.hints.release();
      lane.remove();
    }
    while (this.lanes.length < lanes) {
      const lane = document.createElement('studio-scroll-column');
      lane.className = 'column';
      const slot = document.createElement('slot');
      lane.append(slot);
      this.shadowRoot.append(lane);
      // Each column scrolls on its own, so each one shows its own hints.
      lane.hints = mountScrollHints(lane, {
        host: this, container: this.shadowRoot, axes: ['y'], content: () => slot.assignedElements(),
      });
      this.lanes.push(lane);
    }
    this.toggleAttribute('data-columns', lanes > 0);
    if (!lanes) {
      this.stacked.assign(...this.childNodes);
      return;
    }
    this.stacked.assign();
    const groups = this.lanes.map(() => []);
    Array.from(this.children).forEach((item,index) => groups[index % lanes].push(item));
    this.lanes.forEach((lane,index) => {
      lane.firstChild.assign(...groups[index]);
      lane.hints.refresh();
    });
  }
}
customElements.define('studio-columns', StudioColumns);
