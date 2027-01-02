import { animalTraits } from './animal-traits.js';
import { ferryHousePosition, ferryRoutes, terminal } from './ferry.js';
import { postRadius, segmentGap } from './fences.js';
import { distance, project, radius, roadWidth } from './map.js';
import { RAIL_WIDTH, railSegments } from './rail.js';
import { runwayRoadOverlap } from './runway.js';
import { WATER_BANK, waterCrosses } from './water.js';

const body = 0.23;
const buildings = new Set(['house', 'shop', 'neighbourhood']);
const cover = new Set([...buildings, 'bank', 'tree', 'barn', 'windmill', 'depot', 'park', 'stall', 'woodland']);
const gap = (p, a, b) => distance(p, project(p, a, b));
const offset = (p, yaw, d, side = 0) => ({
  x: p.x + d * Math.sin(yaw) + side * Math.cos(yaw),
  z: p.z + d * Math.cos(yaw) - side * Math.sin(yaw),
  hide: false,
});

// A thief can cross a street but should never wait in a traffic lane.
// Test the entire swept segment, including after an edit or a skipped frame.
export function footways(town) {
  const nodes = new Map(town.nodes.map(n => [n.id, n]));
  const roads = [], barriers = [];
  for (const edge of town.edges) {
    const strip = { a: nodes.get(edge.a), b: nodes.get(edge.b), half: roadWidth(edge) / 2 };
    (edge.structure ? barriers : roads).push(strip);
  }
  for (const f of town.fences ?? []) barriers.push({ a: f, b: f.end, half: postRadius });
  for (const { a, b } of railSegments(town)) barriers.push({ a, b, half: RAIL_WIDTH / 2 });
  const props = town.items.filter(o => !animalTraits(o.type, o.variant));
  for (const f of ferryRoutes(town)) {
    for (const [a, b] of [[f.from, f.points[0]], [f.to, f.points.at(-1)]]) {
      barriers.push({ a, b, half: 0.68 });
      const port = terminal(town, a);
      props.push({ ...ferryHousePosition(a, b, port?.half, port?.next), type: 'stop' });
    }
  }
  const circles = props.filter(o => o.type !== 'airfield').map(o => ({ o, r: radius(o) + body }));
  const strips = props.filter(o => o.type === 'airfield');
  function clear(a, b, entering) {
    const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x), minZ = Math.min(a.z, b.z), maxZ = Math.max(a.z, b.z);
    for (const { o, r } of circles) {
      if (o === entering || o.x < minX - r || o.x > maxX + r || o.z < minZ - r || o.z > maxZ + r) continue;
      if (gap(o, a, b) < r) return false;
    }
    if (strips.some(o => o !== entering && runwayRoadOverlap(o, a, b, body))) return false;
    if (town.terrain?.some(h => gap(h, a, b) < h.r + body)) return false;
    for (const strip of barriers) {
      const margin = strip.half + body;
      if (maxX + margin < Math.min(strip.a.x, strip.b.x) || minX - margin > Math.max(strip.a.x, strip.b.x) ||
          maxZ + margin < Math.min(strip.a.z, strip.b.z) || minZ - margin > Math.max(strip.a.z, strip.b.z)) continue;
      if (segmentGap(a, b, strip.a, strip.b) < margin) return false;
    }
    return !waterCrosses(town, a, b, body + WATER_BANK);
  }
  const verge = p => !roads.some(r => gap(p, r.a, r.b) < r.half + body);
  return { clear, verge, props };
}

export function isHome(item) {
  return item.type === 'house' || (item.type === 'neighbourhood' && (item.variant === 3 || item.variant === 4));
}

// All front doors face local +Z. The cinema, bookshop and villa have
// off-centre entrances. Continue just inside the wall before disappearing.
export function entrance(target) {
  const side = target.type === 'neighbourhood' ? [0, 0.25, 0.684, 0, -0.701][target.variant] ?? 0 : 0;
  const yaw = target.yaw ?? 0;
  return [offset(target, yaw, 0, side), offset(target, yaw, 1.6, side)];
}

export function thiefPathValid(town, route, ways = footways(town)) {
  if (!route) return false;
  const { points } = route;
  const match = item => town.items.find(o => o.type === item.type && o.variant === item.variant && !distance(o, item));
  const home = match(route.home), target = match(route.target);
  if (!home || !target || home === target) return false;
  const matches = (item, i, j) => {
    const [inside, front] = entrance(item);
    return distance(points.at(i), inside) < 1e-6 && distance(points.at(j), front) < 1e-6;
  };
  if (!matches(home, 0, 1) || !matches(target, -1, -2)) return false;
  const { clear, verge } = ways;
  return points.every((p, i) => (!p.hide || verge(p)) &&
    (!i || clear(points[i - 1], p, i === 1 ? home : i === points.length - 1 ? target : null)));
}

// Look for a short path between the front gates. Try the shoulders of
// nearby cover first, then the open verge. A turn in a lane is never a stop.
function sneak(a, b, { props, clear, verge }, random, inBounds) {
  const yaw = Math.atan2(b.x - a.x, b.z - a.z);
  const sign = random() < 0.5 ? 1 : -1;
  const length = distance(a, b);
  const places = props.filter(o => cover.has(o.type) && gap(o, a, b) < 3.8)
    .sort((p, q) => gap(p, a, b) - gap(q, a, b)).slice(0, 6);
  const candidates = [];
  for (const o of places) {
    const r = radius(o) + body, angle = buildings.has(o.type) ? o.yaw ?? 0 : yaw;
    for (const side of [sign, -sign]) {
      candidates.push(offset(o, angle, 0, side * (r + 0.08)));
      for (const along of [-1, 1]) candidates.push(offset(o, angle, along * r * 1.1, side * r * 1.1));
    }
  }
  for (const sideGap of [1.4, 2.5, 3.5]) {
    const t = 0.43 + random() * 0.14;
    for (const side of [sign, -sign]) candidates.push(offset(a, yaw, length * t, side * sideGap));
  }

  // Bounded visibility search. Keep the queue small even in a dense city.
  const queue = [{ p: a, path: [], cost: 0, score: 0 }];
  const open = candidates.filter(p => inBounds(p) && distance(p, b) > 0.8 && clear(p, p));
  const via = p => distance(p, a) + distance(p, b);
  open.sort((p, q) => via(q) - via(p));
  let fallback = clear(a, b) ? [] : null;
  for (let i = 0; i < 10 && queue.length; i++) {
    queue.sort((l, r) => l.score - r.score);
    const { p, path, cost } = queue.shift();
    for (let j = open.length - 1; j >= 0; j--) {
      const q = open[j], leg = distance(p, q);
      if (leg < 0.8 || !clear(p, q)) continue;
      open.splice(j, 1);
      q.hide = verge(q);
      const next = [...path, q];
      if (clear(q, b)) {
        if (next.some(x => x.hide)) return next;
        fallback ??= next;
      }
      const score = cost + leg + distance(q, b) + (q.hide ? 0 : 1.1);
      queue.push({ p: q, path: next, cost: cost + leg, score });
    }
  }
  return fallback;
}

// The desktop tour has a physical board edge. XR cities grow freely.
export function thiefPath(town, random = Math.random, inBounds = () => true) {
  const homes = town.items.filter(isHome);
  const targets = town.items.filter(o => buildings.has(o.type));
  if (!homes.length || targets.length < 2) return null;
  const ways = footways(town);
  const door = o => {
    const pair = entrance(o);
    return pair.every(inBounds) && ways.clear(...pair, o) ? pair : null;
  };
  for (let i = 0; i < 4 && homes.length; i++) {
    const [home] = homes.splice(Math.floor(random() * homes.length), 1);
    const start = door(home);
    if (!start) continue;
    const nearby = targets.filter(o => o !== home && distance(home, o) < 20);
    for (let j = 0; j < 5 && nearby.length; j++) {
      const [target] = nearby.splice(Math.floor(random() * nearby.length), 1);
      const finish = door(target);
      if (!finish) continue;
      const path = sneak(start[1], finish[1], ways, random, inBounds);
      if (path) return { home, target, points: [...start, ...path, ...finish.reverse()] };
    }
  }
  return null;
}
