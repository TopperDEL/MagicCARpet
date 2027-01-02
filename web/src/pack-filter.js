import { packs } from './packs.js';
import { packGuide } from './pack-guide.js';
import { depotForCar } from './services.js';
import { GETAWAY } from './getaway.js';

// Use the tab ids, not labels or the position of a button. Stadtdienst and
// Musikstraße each own two tabs. Water is part of the base game.
export const packIds = Object.keys(packGuide);
export const groups = Object.fromEntries(Object.entries(packs).map(([tool, tabs]) =>
  [tool, [...new Set(tabs.map(tab => tab.id).filter(id => packIds.includes(id)))]]));
const owners = new Map();
for (const tab of Object.values(packs).flat()) {
  for (const [type, variant] of tab.toys) owners.set(type + '/' + variant, tab.id);
}

export function packOf({ type = 'car', variant = 0 }) {
  // Drawing tools and legacy switches no longer occupy model tabs.
  if (type === 'rail') return 'railway';
  if (type === 'water') return 'water';
  // Both runway sizes are drawn with a single tool. Service vehicles
  // (including legacy variants) belong to their station's pack.
  if (type === 'airfield') return 'aviation';
  if (type === 'car') {
    if (variant === GETAWAY) return 'city-services';
    const depot = depotForCar(variant);
    if (depot != null) return owners.get('depot/' + depot);
  }
  return owners.get(type + '/' + variant);
}

const layers = {
  railway: ['rails'], harbor: ['ferries', 'freighters'], 'farm-animals': ['fences'],
  'mountain-rescue': ['terrain'], 'music-road': ['notes'],
};

// Only project the visible layers for rendering and simulation. The editor,
// undo stack, and every save retain the complete city. Keep item references
// so a delivery can still advance the original construction site.
export function visibleTown(town, disabled) {
  if (!disabled.length) return town;
  const keep = item => !disabled.includes(packOf(item));
  const result = { ...town, items: town.items.filter(keep), cars: town.cars.filter(keep) };
  for (const id of disabled) for (const key of layers[id] ?? []) delete result[key];
  return result;
}

// Switching a decoration or depot should not teleport the rest of the
// traffic. Rebuild routes only when the road network itself gained/lost a
// ferry or garage, or a returning car cannot spawn in the current traffic.
export function syncPackTraffic(traffic, before, after) {
  const garage = item => item.type === 'parking' && item.variant === 0;
  if ((before.ferries?.length ?? 0) !== (after.ferries?.length ?? 0) ||
      before.items.some(garage) !== after.items.some(garage)) return false;
  for (const car of before.cars) if (!after.cars.includes(car)) traffic.remove(car.id);
  for (const car of after.cars) if (!before.cars.includes(car) && !traffic.add(car)) return false;
  return true;
}
