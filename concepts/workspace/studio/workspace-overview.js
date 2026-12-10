import { AttributeType } from '/docs/assets/vendor/helios/helios-network.js';
import { button, el } from './catalog.js';

function nameField(label, value, commit, notice) {
  const row = el('label', null, 'workspace-name');
  const input = el('input');
  input.type = 'text';
  input.value = value;
  input.required = true;
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') input.blur();
    if (event.key === 'Escape') { input.value = value; input.blur(); }
  });
  input.onchange = async () => {
    const next = input.value.trim();
    if (!next) { input.value = value; return; }
    try {
      await commit(next);
      value = next;
      input.value = next;
    } catch (error) {
      input.value = value;
      notice(error.message);
    }
  };
  row.append(el('span', label),input);
  return row;
}

export function workspaceOverview(body, {doc, network, rename, changed, notice, arrangements, recovery, signal}) {
  const namesGroup = el('div');
  body.append(namesGroup);
  namesGroup.append(nameField('Workspace name',doc.name,rename,notice));
  if (network) {
    const names = network.getNetworkAttributeNames();
    const textual = key => names.includes(key) && network.getNetworkAttributeInfo(key).type === AttributeType.String;
    const nameKey = ['title','name','_studio_network_name'].find(textual)
      || ['title','name','_studio_network_name'].find(key => !names.includes(key));
    if (nameKey) {
      const title = textual(nameKey) ? network.getNetworkStringAttribute(nameKey) : '';
      namesGroup.append(nameField('Network name',title || '',name => {
        network.networkAttribute(nameKey,name,{type:'string'});
        changed();
      },notice));
    }
    const measures = el('dl',null,'workspace-measures');
    const draw = () => {
      const {nodeCount:n, edgeCount:m, directed} = network;
      const pairs = [
        ['Nodes',n.toLocaleString()], ['Edges',m.toLocaleString()],
        ['Network type',directed?'Directed':'Undirected'],
        [directed?'Mean out-degree':'Mean degree',n ? ((directed?m:2*m)/n).toLocaleString(undefined,{maximumFractionDigits:2}) : '0'],
      ];
      measures.replaceChildren(...pairs.map(([label,value]) => {
        const cell = el('div');
        cell.append(el('dt',label),el('dd',value));
        return cell;
      }));
    };
    draw();
    network.on('topology:changed',draw,{signal});
    body.append(measures);
  } else body.append(el('p','No network loaded.','meta'));
  const actions = el('div');
  actions.append(recovery(),button('Arrange panels…',arrangements));
  body.append(actions);
}
