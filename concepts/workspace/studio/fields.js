const palette = ['#78b7df','#eba67d','#82c7aa','#b1a0d1','#df91a4','#cabf76','#85b9ae'];
export function fieldColor(name) {
  let hash = 0;
  for (const c of name) hash = (hash * 31 + c.codePointAt(0)) >>> 0;
  return palette[hash % palette.length];
}
export function markField(control, name) {
  control.classList.add('marked-field');
  control.style.setProperty('--field-color', fieldColor(name));
  return control;
}
