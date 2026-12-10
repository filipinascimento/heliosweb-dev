// The graph reports enum codes in attribute metadata and lower-camel names in inspectElement().
import { AttributeType } from '/docs/assets/vendor/helios/helios-network.js';

const names = new Map(Object.entries(AttributeType).map(([name, code]) => [code, name]));
const captions = {
  UnsignedInteger: 'U. Integer',
  BigInteger: 'Big Integer',
  UnsignedBigInteger: 'U. Big Integer',
  MultiCategory: 'Multi Category',
  Javascript: 'JavaScript',
};

export function attributeTypeName(type) {
  return names.get(type) ?? 'Unknown';
}

export function attributeTypeLabel(type, dimension = 1) {
  const name =
    typeof type === 'string'
      ? type.charAt(0).toUpperCase() + type.slice(1)
      : attributeTypeName(type);
  const label = captions[name] ?? name;
  return dimension > 1 ? label + ' × ' + dimension : label;
}
