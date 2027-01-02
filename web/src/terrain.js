import * as T from 'three';
import { clamp, distance, radius, roadWidth } from './map.js';
import { runwayGap } from './runway.js';
import { garlands } from './garlands.js';
import { postRadius } from './fences.js';
import { WATER_BANK, waterGap } from './water.js';
import { RAIL_WIDTH, railSegments } from './rail.js';

export const BRUSH_RADIUS = 4.2, MAX_HEIGHT = 6;
const increment = 1.5, maxHills = 128;
const valid = p => [p?.x, p?.z].every(n => Number.isFinite(n) && Math.abs(n) < 1e6);
const validRadius = r => Number.isFinite(r) && r >= 0.4 && r <= 24;
const alpine = o => o.type === 'alpine' && o.variant >= 1 && o.variant <= 3;

const buildings = new Set(['house', 'shop', 'bank', 'barn', 'neighbourhood', 'depot', 'windmill', 'stall']);
const foundation = o => alpine(o) || buildings.has(o.type) || (o.type === 'rail' && (o.variant === 2 || o.variant === 5));

export function validTerrain(town) {
  if (!town) return false;
  const hills = town.terrain;
  if (hills === undefined) return true;
  if (!Array.isArray(hills) || hills.length > maxHills) return false;
  for (const h of hills)
    if (!valid(h) || !validRadius(h.r) || !Number.isFinite(h.h) || h.h <= 0 || h.h > MAX_HEIGHT) return false;
  return true;
}

function ease(t) {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}

// The highest brush impression wins. Grazing a point many times in one
// stroke must not produce a spike or depend on the headset frame rate.
function natural(hills, p) {
  let height = 0;
  for (const hill of hills) {
    if (hill.h <= height) continue;
    const d2 = (p.x - hill.x) ** 2 + (p.z - hill.z) ** 2;
    if (d2 >= hill.r ** 2) continue;
    const t = (1 - Math.sqrt(d2) / hill.r) / 0.763;
    height = Math.max(height, hill.h * ease(t));
  }
  return height;
}

// Flatten just the patch under a building, peak or cable tower. The same sampler
// drives the mesh and gondola clearance. Never modify the saved brushwork.
function level(hills, p, items) {
  const h = natural(hills, p);
  if (!h) return 0;
  let amount = 0, plane = h;
  for (const item of items) {
    if (!foundation(item)) continue;
    const d2 = (item.x - p.x) ** 2 + (item.z - p.z) ** 2, reach = radius(item) + 0.64;
    if (d2 >= reach ** 2) continue;
    const blend = ease((reach - Math.sqrt(d2)) / 0.56);
    if (blend > amount) {
      amount = blend;
      plane = natural(hills, item);
      if (blend === 1) return plane;
    }
  }
  return h + (plane - h) * amount;
}

export function heightAt(town, p) {
  if (!town.terrain?.length) return 0;
  return level(town.terrain, p, town.items ?? []);
}

export function hitTerrain(town, p) {
  let nearest = 1, index = -1;
  town.terrain?.forEach((hill, i) => {
    const d = distance(p, hill) / hill.r;
    if (d <= nearest) { nearest = d; index = i; }
  });
  return index;
}

function gap(p, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, x = p.x - a.x, z = p.z - a.z;
  const t = clamp((x * dx + z * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - dx * t, z - dz * t);
}

function blocks(hill, item) {
  if (alpine(item)) return false;
  if (item.type === 'airfield') return runwayGap(item, hill) < hill.r;
  return distance(item, hill) < radius(item) + hill.r;
}

export function terrainBlocks(town, item) {
  return town.terrain?.some(hill => blocks(hill, item)) ?? false;
}

function conflict(town, hills) {
  if (!hills?.length) return '';
  const nodes = new Map((town.nodes ?? []).map(n => [n.id, n]));
  const rails = railSegments(town), strings = garlands(town.items ?? []);
  for (const h of hills) {
    const near = (a, b, margin) => a && b && gap(h, a, b) < h.r + margin;
    if (town.items?.some(o => blocks(h, o))) return 'Halte Bauplätze und Flugbahnen frei.';
    if (town.edges?.some(e => near(nodes.get(e.a), nodes.get(e.b), roadWidth(e) / 2)))
      return 'Lass Platz zwischen Straße und Berghang.';
    if (rails.some(r => near(r.a, r.b, RAIL_WIDTH / 2))) return 'Halte die Gleise frei.';
    if (town.water?.some(shape => waterGap(shape, h) < h.r + WATER_BANK)) return 'Halte das Ufer frei.';
    if (town.fences?.some(f => near(f, f.end, postRadius))) return 'Lass etwas Abstand zum Zaun.';
    for (const [a, b] of strings.values())
      if (near(a, b, 0.14)) return 'Die Lichterkette braucht Platz.';
    for (const f of town.ferries ?? []) {
      if (!Array.isArray(f?.points)) continue;
      if (near(nodes.get(f.a), f.points[0], 0.68) || near(nodes.get(f.b), f.points.at(-1), 0.68))
        return 'Lass die Fähranleger frei.';
    }
  }
  return '';
}

export function terrainConflict(town) {
  return !!conflict(town, town.terrain);
}

// Resample by arc length. Holding still is one tap, dragging back over
// the same hill only changes it once per stroke.
function brushPath(points, r) {
  const path = [points[0]], spacing = 0.41 * r;
  let needed = spacing;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], length = distance(a, b);
    if (!length) continue;
    while (needed <= length) {
      const t = needed / length;
      path.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      if (path.length > maxHills * 2) return [];
      needed += spacing;
    }
    needed -= length;
  }
  const end = points.at(-1);
  if (distance(path.at(-1), end) > 0.55 * spacing) path.push(end);
  return path;
}

export function addTerrain(town, variant, points, r = BRUSH_RADIUS) {
  if (![0, 1].includes(variant) || !Array.isArray(points) || !points.length || !points.every(valid) || !validRadius(r))
    return 'Wähle eine Stelle auf der Spielfläche.';
  const path = brushPath(points, r);
  if (!path.length) return 'Ziehe einen kürzeren Bergrücken.';
  const old = town.terrain ?? [];
  if (variant === 1) {
    const next = [];
    let changed = false;
    for (const hill of old) {
      if (!path.some(p => distance(p, hill) <= Math.max(0.7 * r, hill.r))) {
        next.push(hill);
        continue;
      }
      changed = true;
      if (hill.h >= increment + 0.05) next.push({ ...hill, h: hill.h - increment });
    }
    if (!changed) return 'Zum Absenken über einen Berg streichen.';
    town.terrain = next;
    return '';
  }
  const next = old.slice();
  let changed = false;
  for (const { x, z } of path) {
    const near = next.findIndex(h => Math.hypot(x - h.x, z - h.z) < Math.min(r, h.r) * 0.275);
    if (near >= 0) {
      const hill = old[near];
      if (!hill || next[near] !== hill || hill.h >= MAX_HEIGHT) continue;
      next[near] = { ...hill, h: Math.min(MAX_HEIGHT, hill.h + increment) };
    } else {
      if (next.length >= maxHills) return '128 Bergpunkte erreicht. Senke zuerst einen Berg ab.';
      const stamp = { x, z, r, h: Math.min(MAX_HEIGHT, natural(old, { x, z }) + increment) };
      next.push(stamp);
    }
    changed = true;
  }
  if (!changed) return 'Hier ist die höchste Stufe erreicht.';
  town.terrain = next;
  return '';
}

// A newly placed rescue peak on bare ground gets a real mountain under
// it. Existing saves without terrain retain their original collision map.
export function addSummit(town, p) {
  if (!valid(p)) return 'Wähle einen Platz für den Gipfel.';
  if (heightAt(town, p) > 0) return '';
  if (town.terrain?.length >= maxHills) return 'Setze den Gipfel auf einen bestehenden Berg.';
  (town.terrain ??= []).push({ x: p.x, z: p.z, r: BRUSH_RADIUS, h: 3 });
  return '';
}

const tau = 2 * Math.PI;
const fract = x => x - Math.floor(x);
const noise = (x, z) => fract(Math.sin(12.9898 * x + 78.233 * z) * 43758.5453);

// Separate distant mountain ranges. Their cost depends on brush area,
// never on the size of the bounding rectangle of the player's room.
function ranges(hills) {
  const remaining = new Set(hills), groups = [];
  while (remaining.size) {
    const first = remaining.values().next().value, group = [first];
    remaining.delete(first);
    for (const a of group) for (const b of remaining) {
      if (distance(a, b) > a.r + b.r) continue;
      group.push(b);
      remaining.delete(b);
    }
    groups.push(group);
  }
  return groups;
}

function slopes(hills, sites) {
  const vertices = [], colors = [], color = new T.Color();
  function face(a, b, c) {
    if (a.y + b.y + c.y < 0.0001) return;
    const dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y;
    const ex = c.x - a.x, ez = c.z - a.z, ey = c.y - a.y;
    const up = dz * ex - dx * ez;
    if (up <= 1e-10) return;
    const steep = Math.hypot(dy * ez - dz * ey, dx * ey - dy * ex) / up;
    const variation = noise(a.x + c.z, b.z + c.x);
    const y = (a.y + b.y + c.y) / 3 + 0.39 * (variation - 0.5);
    const tint = y > 3.64 || (y > 2.67 && steep < 0.69) ? 0xa2ada7 :
      steep > 1.24 || y > 2.5 ? 0x8798b0 : steep > 0.93 ? 0xabafac :
      y > 1.62 ? 0x5ca27d : y > 0.6 ? 0x78b969 : 0x9aca63;
    color.setHex(tint).multiplyScalar(0.94 + variation * 0.12);
    for (const p of [a, b, c]) {
      vertices.push(p.x, p.y, p.z);
      colors.push(color.r, color.g, color.b);
    }
  }

  // Clip against the zero contour instead of rendering a square of flat
  // triangles around each hill. This leaves surrounding XR floor visible.
  function triangle(a, b, c) {
    if (a.edge <= 0 && b.edge <= 0 && c.edge <= 0) return;
    if (a.edge > 0 && b.edge > 0 && c.edge > 0) return face(a, b, c);
    const polygon = [];
    let last = c;
    for (const p of [a, b, c]) {
      if ((last.edge > 0) !== (p.edge > 0)) {
        const t = last.edge / (last.edge - p.edge);
        polygon.push({ x: last.x + t * (p.x - last.x), z: last.z + t * (p.z - last.z), y: 0 });
      }
      if (p.edge > 0) polygon.push(p);
      last = p;
    }
    face(polygon[0], polygon[1], polygon[2]);
    if (polygon.length === 4) face(polygon[0], polygon[2], polygon[3]);
  }

  for (const group of ranges(hills)) {
    const area = group.reduce((sum, h) => sum + Math.PI * h.r ** 2, 0);
    const budget = 16000 * group.length / hills.length;
    const cell = Math.max(Math.min(0.32, ...group.map(h => h.r / 7)), Math.sqrt(area / budget));
    const nodes = new Map(), done = new Set();
    function at(i, j) {
      const key = i + '/' + j;
      if (nodes.has(key)) return nodes.get(key);
      const x = (i + 0.29 * (noise(i, j) - 0.5)) * cell;
      const z = (j + 0.29 * (noise(j, i + 17) - 0.5)) * cell;
      const p = { x, z, edge: -Infinity };
      for (const hill of group) p.edge = Math.max(p.edge, hill.r - distance(p, hill));
      p.y = p.edge > 0 ? level(group, p, sites) : 0;
      nodes.set(key, p);
      return p;
    }
    for (const h of group) {
      for (let i = Math.floor((h.x - h.r) / cell) - 1; i <= (h.x + h.r) / cell + 1; i++) {
        for (let j = Math.floor((h.z - h.r) / cell) - 1; j <= (h.z + h.r) / cell + 1; j++) {
          const key = i + '/' + j;
          if (done.has(key)) continue;
          done.add(key);
          const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), d = at(i + 1, j);
          if ((i + j) % 2) { triangle(a, b, c); triangle(a, c, d); }
          else { triangle(a, b, d); triangle(b, c, d); }
        }
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function fir(g, { round }) {
  round(g, 0x764126, 0, 0.124, 0, 0.053, 0.295, 0.85, 6);
  round(g, 0x196553, 0, 0.402, 0, 0.264, 0.508, 0.088, 7);
  round(g, 0x238567, 0, 0.645, 0, 0.212, 0.476, 0.051, 7);
  round(g, 0x4ea96e, 0, 0.796, 0, 0.148, 0.346, 0.04, 7);
}

function details(hills, sites, kit) {
  const root = new T.Group(), placed = [], towers = new Map();
  for (const item of sites) {
    if (item.variant === 3) {
      if (!towers.has(item.pair)) towers.set(item.pair, []);
      towers.get(item.pair).push(item);
    }
    const y = natural(hills, item);
    // A stone skirt supports the outer edge even on a steep hillside.
    if (y > 0.01) kit.round(root, 0x8191a1, item.x, y * 0.5 - 0.002, item.z, radius(item) * 0.98, y - 0.004, 0.986, 14);
  }
  const cables = [...towers.values()].flatMap(posts => posts.slice(1).map((b, i) => [posts[i], b]));
  for (const hill of hills) {
    const seed = noise(hill.x, hill.z);
    const count = Math.min(20, Math.round(hill.r * 3.5));
    for (let i = 0; i < count && placed.length < 72; i++) {
      const a = tau * seed + 2.39996 * i, r = hill.r * (0.32 + 0.52 * fract(seed + i * 0.3812));
      const p = { x: hill.x + r * Math.sin(a), z: hill.z + r * Math.cos(a) };
      if (r + 0.36 > hill.r || placed.some(q => distance(p, q) < 0.91)) continue;
      if (sites.some(o => distance(o, p) < radius(o) + 0.56) ||
          cables.some(([a, b]) => gap(p, a, b) < 0.92)) continue;
      const y = natural(hills, p);
      if (y < 0.19) continue;
      const steep = Math.hypot(natural(hills, { x: p.x + 0.2, z: p.z }) - y,
        natural(hills, { x: p.x, z: p.z + 0.2 }) - y) > 0.226;
      const rootY = Math.max(y - 0.052, 0.194);
      const g = kit.group(root, p.x, rootY, p.z);
      g.scale.setScalar(0.63 + 0.56 * noise(p.z, p.x));
      g.rotation.y = a;
      if (i % 3 && !steep && y < 3.06) fir(g, kit);
      else {
        kit.leaves(g, 0x738399, 0, 0.054, 0, 0.526, 0.428, 0.49);
        kit.leaves(g, 0xa2adb7, 0.14, 0.168, 0.022, 0.302, 0.303, 0.261);
      }
      placed.push(p);
    }
  }
  return root;
}

export function terrainView(world, batch, parts, paint = new T.MeshLambertMaterial({ vertexColors: true })) {
  let key, ground, decoration;
  function sync(town) {
    const hills = town.terrain ?? [];
    const sites = hills.length ? (town.items ?? []).filter(foundation) : [];
    const signature = JSON.stringify([hills, sites]);
    if (key === signature) return;
    key = signature;
    for (const mesh of [ground, decoration]) {
      if (!mesh) continue;
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    ground = decoration = null;
    if (!hills.length) return;
    ground = new T.Mesh(slopes(hills, sites), paint);
    ground.castShadow = ground.receiveShadow = true;
    ground.name = 'terrain';
    world.add(ground);
    const root = details(hills, sites, parts);
    if (!root.children.length) return;
    decoration = batch(root);
    decoration.name = 'terrain-details';
    decoration.material = paint;
    world.add(decoration);
  }
  return { sync, materials: [paint] };
}

export function terrainBadge(g, variant, kit) {
  const { group, round, box } = kit;
  const up = !variant;
  round(g, 0x79c762, 0, 0.304, 0, 1.09, 0.608, 0.614, 9);
  round(g, 0x8293ae, 0, 0.846, 0, 0.698, 0.564, 0.49, 9);
  round(g, 0xb6aba0, 0, 1.26, 0, 0.412, 0.412, 0.28, 9);
  fir(group(g, -0.793, 0.246, 0.22), kit);
  const marker = group(g, 0.607, 1.351, 0.596);
  const color = up ? 0x14b287 : 0xf24b36;
  if (!up) marker.rotation.z = Math.PI;
  box(marker, color, 0, -0.164, 0, 0.273, 0.723, 0.243);
  round(marker, color, 0, 0.341, 0, 0.513, 0.555, 0.021, 4).rotation.y = Math.PI / 2;
}

// Reuse one buffer during a drag. Outline both the footprint and the
// resulting ridge. For lowering, keep the guide above the existing slope.
export function terrainGuide(world) {
  const material = new T.MeshBasicMaterial({
    transparent: true, opacity: 0.79, side: T.DoubleSide, depthWrite: false,
  });
  const geometry = new T.BufferGeometry();
  const vertices = new T.BufferAttribute(new Float32Array(12 * 3 * 24 * 6 * 3), 3);
  vertices.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position', vertices);
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'terrain-guide';
  mesh.visible = mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  world.add(mesh);

  function show(town, variant, points, r = BRUSH_RADIUS) {
    mesh.visible = false;
    if (!Array.isArray(points) || !points.length || !points.every(valid) || !validRadius(r)) return '';
    const draft = { ...town };
    const error = addTerrain(draft, variant, points, r);
    material.color.setHex(error ? 0xf3413b : variant ? 0xffae28 : 0x24e6a1);
    const path = brushPath(points, r);
    if (!path.length) path.push(points.at(-1));
    const hills = (variant ? town : draft).terrain ?? [];
    const sites = (town.items ?? []).filter(foundation);
    let count = 0;
    const steps = Math.min(12, path.length);
    for (let k = 0; k < steps; k++) {
      const p = path[Math.round(k * (path.length - 1) / Math.max(1, steps - 1))];
      const at = (i, radius) => {
        const a = i * tau / 24;
        const q = { x: p.x + radius * Math.sin(a), z: p.z + radius * Math.cos(a) };
        return [q.x, level(hills, q, sites) + 0.095, q.z];
      };
      for (const fraction of [1, 0.63, 0.265]) {
        const outer = fraction * r, inner = outer - Math.min(0.113, r * 0.05);
        let a = at(0, outer), b = at(0, inner);
        for (let j = 1; j <= 24; j++) {
          const c = at(j, outer), d = at(j, inner);
          for (const v of [a, b, d, d, c, a]) vertices.setXYZ(count++, ...v);
          a = c;
          b = d;
        }
      }
    }
    geometry.setDrawRange(0, count);
    vertices.clearUpdateRanges();
    vertices.addUpdateRange(0, count * 3);
    vertices.needsUpdate = true;
    mesh.visible = true;
    return error;
  }

  return { material, show, hide() { mesh.visible = false; } };
}
