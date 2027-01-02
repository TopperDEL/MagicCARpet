import { needView } from './need-view.js';
import { parkingView } from './parking-view.js';
import { winterView } from './winter.js';
import { musicView } from './music.js';
import { balloonView } from './balloons.js';
import { digView } from './dig.js';
import { harborView } from './harbor-view.js';
import { fleet } from './freight.js';
import { railView } from './rail-view.js';
import { waterView } from './water-view.js';
import { eveningLight } from './evening.js';
import { buildJob } from './services.js';
import { resourcePile } from './build-site.js';
import { skyTraffic } from './sky.js';
import { snowfall } from './snowfall.js';
import { seasonalTrees } from './seasonal-trees.js';
import { meadowView } from './meadow.js';
import { seasonAt } from './seasons.js';
import { streetWeather } from './street-weather.js';
import { runwayLength } from './runway.js';
import { animalView } from './animal-view.js';
import { chaseLights, getawayCar } from './chase-view.js';
import { thiefView } from './thief-view.js';
import { Wildlife, isAnimal } from './wildlife.js';
import { celebrations } from './celebrations.js';
import { fenceModel } from './fences.js';
import { signalDisplay } from './signals.js';
import { groundStreets, structureJoins } from './road-joins.js';
import { structureModel, structureGrade, rampPosition, RAMP_LENGTH } from './structures.js';
import * as T from 'three';
import { metres, sizeOf } from './scale.js';
import { makeModel, makeGarland, parts } from './models.js';
import { alpineLife } from './alpine.js';
import { terrainView, heightAt } from './terrain.js';
import { garlands } from './garlands.js';
import { LANE_WIDTH as lane, distance, profile, roadWidth } from './map.js';

// All static toy parts share a single draw call. Bake transforms, normals and
// paint instead of keeping a mesh and a scene graph node for every window.
const paint = new T.MeshLambertMaterial({ vertexColors: true });
export function batch(root) {
  root.updateMatrixWorld(true);
  let count = 0;
  root.traverse((o) => {
    if (o.isMesh) count += o.geometry.index?.count ?? o.geometry.attributes.position.count;
  });
  const pos = new Float32Array(count * 3),
    color = new Float32Array(count * 3),
    normal = new Float32Array(count * 3);
  const v = new T.Vector3(),
    matrix = new T.Matrix3();
  let at = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const { index, attributes } = o.geometry;
    matrix.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < (index?.count ?? attributes.position.count); i++) {
      const n = index ? index.getX(i) : i;
      v.fromBufferAttribute(attributes.position, n).applyMatrix4(o.matrixWorld).toArray(pos, at);
      v.fromBufferAttribute(attributes.normal, n).applyNormalMatrix(matrix).toArray(normal, at);
      o.material.color.toArray(color, at);
      at += 3;
    }
  });
  const geometry = new T.BufferGeometry();
  for (const [key, data] of Object.entries({ position: pos, normal, color }))
    geometry.setAttribute(key, new T.BufferAttribute(data, 3));
  const result = new T.Mesh(geometry, paint);
  result.castShadow = result.receiveShadow = true;
  return result;
}

function stroke(c, points, width, color, dash = []) {
  c.beginPath();
  for (const p of points) c.lineTo(p.x, p.z);
  const ends = [points[0], points.at(-1)];
  const square = ends[0].ramp || ends[1].ramp;
  c.lineJoin = 'round';
  c.lineCap = square ? 'butt' : 'round';
  c.strokeStyle = color;
  c.lineWidth = width;
  // Fit whole dashes into a connection so the seam cannot leave a
  // sliver of paint over the ramp. Other streets keep their usual phase.
  const length = dash.length && square ? line(points).total : 0;
  if (length) {
    const pitch = length / Math.max(1, Math.round(length / (dash[0] + dash[1])));
    c.setLineDash([pitch * 0.54, pitch * 0.46]);
    c.lineDashOffset = -pitch * 0.23;
  } else c.setLineDash(dash);
  c.stroke();
  if (length) c.lineDashOffset = 0;
  // Canvas has only one cap setting for both ends. Restore the ordinary
  // end separately, without painting a disc over the descending ramp.
  if (!square || dash.length) return;
  for (const p of ends) if (!p.ramp) {
    c.beginPath();
    c.arc(p.x, p.z, width / 2, 0, 2 * Math.PI);
    c.fillStyle = color;
    c.fill();
  }
}

// Split at junctions, changes in road width, and changes of direction.
// A run always follows the permitted direction on one-way sections, even
// when drawn as many small edges with alternating endpoint order.
function streetRuns(g) {
  const nodes = new Map(g.nodes.map((n) => [n.id, { ...n, ways: [] }]));
  const edges = g.edges.map((edge) => {
    let a = nodes.get(edge.a),
      b = nodes.get(edge.b);
    const { lanes, direction } = profile(edge);
    if (direction === 'reverse') [a, b] = [b, a];
    const twoWay = direction === 'both';
    const way = { a, b, count: lanes * (twoWay ? 2 : 1), width: roadWidth(edge), twoWay };
    a.ways.push(way);
    b.ways.push(way);
    return way;
  });
  for (const n of nodes.values()) {
    const [u, v] = n.ways;
    n.through =
      n.ways.length === 2 &&
      u.count === v.count &&
      u.twoWay === v.twoWay &&
      (u.twoWay || (u.a === n) !== (v.a === n));
    n.clearance =
      n.ways.length < 2 || n.through ? 0 : Math.max(...n.ways.map((w) => (w.count * lane) / 2)) + 0.15;
  }
  const runs = [];
  function walk(start, edge) {
    if (edge.used) return;
    const points = [start],
      first = edge;
    let n = start;
    while (!edge.used) {
      edge.used = true;
      n = edge.a === n ? edge.b : edge.a;
      points.push(n);
      if (!n.through) break;
      edge = n.ways[0] === edge ? n.ways[1] : n.ways[0];
    }
    if (!first.twoWay && first.b === start) points.reverse();
    runs.push({ points, count: first.count, width: first.width, twoWay: first.twoWay });
  }
  for (const n of nodes.values()) if (!n.through) for (const edge of n.ways) walk(n, edge);
  for (const edge of edges) walk(edge.a, edge); // closed loops
  return runs;
}

// Distances along the whole bend keep dashes and arrows continuous across
// short freehand segments. Use a bounded miter to offset each lane separator.
function line(points) {
  const lengths = [0],
    angles = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    lengths.push(lengths[i - 1] + distance(a, b));
    angles.push(Math.atan2(b.z - a.z, b.x - a.x));
  }
  const loop = points[0] === points.at(-1);
  function at(s) {
    let i = 1;
    while (i < points.length - 1 && lengths[i] < s) i++;
    const a = points[i - 1],
      angle = angles[i - 1],
      d = s - lengths[i - 1];
    return { x: a.x + d * Math.cos(angle), z: a.z + d * Math.sin(angle), angle };
  }
  function offset(i, d) {
    const before = angles[i - 1] ?? (loop ? angles.at(-1) : angles[0]);
    const after = angles[i] ?? (loop ? angles[0] : angles.at(-1));
    const k = d / Math.max(1.48, 1 + Math.cos(after - before));
    return {
      x: points[i].x - k * (Math.sin(before) + Math.sin(after)),
      z: points[i].z + k * (Math.cos(before) + Math.cos(after)),
    };
  }
  return { at, offset, lengths, total: lengths.at(-1) };
}

function arrow(c, x, z, angle, count, size) {
  c.save();
  c.translate(x, z);
  c.rotate(angle);
  c.fillStyle = '#fffcde';
  for (let i = 0; i < count; i++) {
    const center = lane * (i - (count - 1) / 2);
    c.beginPath();
    c.moveTo(0.49 * size, center);
    c.lineTo(0.015 * size, center - 0.282 * size);
    c.lineTo(0.015 * size, center - 0.102 * size);
    c.lineTo(-0.45 * size, center - 0.102 * size);
    c.lineTo(-0.45 * size, center + 0.102 * size);
    c.lineTo(0.015 * size, center + 0.102 * size);
    c.lineTo(0.015 * size, center + 0.282 * size);
    c.closePath();
    c.fill();
  }
  c.restore();
}

function markings(c, { points, count, twoWay }, small) {
  const { at, offset, lengths, total } = line(points);
  const a = points[0],
    b = points.at(-1);
  let start = a.clearance,
    end = total - b.clearance;
  function crossing(s) {
    const p = at(s);
    c.save();
    c.translate(p.x, p.z);
    c.rotate(p.angle);
    c.fillStyle = '#fff9ed';
    const bars = count * 4 - 1;
    for (let i = 0; i < bars; i++) c.fillRect(-0.185, (i - (bars - 1) / 2) * 0.21 - 0.058, 0.37, 0.116);
    c.restore();
  }
  if (end - start > 3.1) {
    if (a.ways.length > 2) {
      crossing(start + 0.29);
      start += 0.65;
    }
    if (b.ways.length > 2) {
      crossing(end - 0.29);
      end -= 0.65;
    }
  }
  // An isolated short one-way link still needs a cue even if the junctions
  // consume the whole length. Reserve the middle for a compact arrow.
  const ramp = a.ramp || b.ramp;
  if (!twoWay && !ramp && end - start < 1) {
    start = Math.min(start, total * 0.24);
    end = Math.max(end, total * 0.76);
  }
  if (end <= start || (ramp && end - start < 0.4)) return;
  for (let i = 1; i < count; i++) {
    const d = lane * (i - count / 2);
    const center = twoWay && d === 0;
    const path = [];
    function cut(s) {
      const p = at(s);
      return { x: p.x - d * Math.sin(p.angle), z: p.z + d * Math.cos(p.angle) };
    }
    path.push(start === 0 ? offset(0, d) : cut(start));
    for (let j = 1; j < points.length - 1; j++) {
      if (lengths[j] > start && lengths[j] < end) path.push(offset(j, d));
    }
    path.push(end === total ? offset(points.length - 1, d) : cut(end));
    if (a.ramp) path[0].ramp = true;
    if (b.ramp) path.at(-1).ramp = true;
    if (center && count > 2) stroke(c, path, 0.105, '#ffdc76');
    else if (small) stroke(c, path, center ? 0.12 : 0.1, '#fff9ec', [0.62, 0.54]);
    else stroke(c, path, center ? 0.081 : 0.064, '#fff9ec', [0.45, 0.44]);
  }
  if (!twoWay && (!ramp || end - start > 2.4)) {
    const length = end - start,
      n = Math.max(1, Math.round(length / 3.95));
    for (let i = 0; i < n; i++) {
      const s = start + ((i + 0.5) * length) / n;
      const p = at(s);
      // Average the local tangent across the arrow, not the whole road.
      const prev = at(Math.max(start, s - 0.34)),
        next = at(Math.min(end, s + 0.34));
      arrow(c, p.x, p.z, Math.atan2(next.z - prev.z, next.x - prev.x), count, Math.min(1, length * 0.88));
    }
  }
}

function drawStreets(c, g, runs) {
  // Very thin alternating borders cause subpixel stripes on the carpet.
  // Keep the outside width identical, merging the trim into one verge.
  const small = metres(g) <= 0.05;
  const compact = [
    [null, '#e5dac6'],
    [0.16, '#596472'],
  ];
  // Paint the entire network one layer at a time so intersecting streets
  // open into one another regardless of their individual lane counts.
  const detailed = [
    [null, '#726f65'],
    [0.44, '#e1d7c6'],
    [0.22, '#f4e7cf'],
    [0.12, '#525e6c'],
    [0.026, '#f7f3e5'],
    [-0.093, '#596472'],
  ];
  for (const [extra, color] of small ? compact : detailed) {
    for (const run of runs)
      stroke(c, run.points, extra === null ? run.width : run.count * lane + extra, color);
  }
  for (const run of runs) markings(c, run, small);
}

// Allocate texture space only to occupied tiles. Subdivide long segments
// for the bounds calculation so a diagonal doesn't fill its bounding box.
export function roadTiles(town) {
  const nodes = new Map(town.nodes.map((n) => [n.id, n]));
  const tiles = new Map();
  let size = 8;
  while (true) {
    tiles.clear();
    for (const edge of town.edges) {
      const a = nodes.get(edge.a),
        b = nodes.get(edge.b);
      const margin = roadWidth(edge) / 2 + 0.1;
      const steps = Math.max(1, Math.ceil((distance(a, b) * 2) / size));
      const dx = (b.x - a.x) / steps,
        dz = (b.z - a.z) / steps;
      for (let i = 0; i < steps; i++) {
        const x = a.x + dx * i,
          z = a.z + dz * i;
        const left = Math.floor((Math.min(x, x + dx) - margin) / size);
        const right = Math.floor((Math.max(x, x + dx) + margin) / size);
        const near = Math.floor((Math.min(z, z + dz) - margin) / size);
        const far = Math.floor((Math.max(z, z + dz) + margin) / size);
        for (let u = left; u <= right; u++) {
          for (let v = near; v <= far; v++) tiles.set(u + ',' + v, { x: u * size, z: v * size });
        }
        if (tiles.size > 256) break;
      }
      if (tiles.size > 256) break;
    }
    if (tiles.size <= 256) break;
    size *= 2;
  }
  const columns = Math.max(1, Math.ceil(Math.sqrt(tiles.size)));
  const rows = Math.max(1, Math.ceil(tiles.size / columns));
  // Align tile boundaries through the first mip levels. The gutter
  // contains real neighbouring paint for samples across a tile seam.
  const pitch = Math.min(1536, 32 * Math.floor(4096 / (32 * columns)));
  const gutter = pitch / 16;
  return { tiles: [...tiles.values()], columns, rows, pitch, gutter, size };
}

function redraw(roads, town, atlas) {
  const map = roads.material.map,
    canvas = map.image;
  const { tiles, columns, rows, pitch, gutter, size } = atlas;
  const w = columns * pitch,
    h = rows * pitch;
  if (canvas.width !== w || canvas.height !== h) {
    map.dispose();
    canvas.width = w;
    canvas.height = h;
  }
  const c = canvas.getContext('2d', { alpha: true });
  c.clearRect(0, 0, w, h);
  const density = (pitch - 2 * gutter) / size;
  const runs = streetRuns(town);
  const positions = [],
    uvs = [],
    indices = [];
  tiles.forEach(({ x, z }, i) => {
    const u = (i % columns) * pitch,
      v = Math.floor(i / columns) * pitch;
    c.save();
    c.beginPath();
    c.rect(u, v, pitch, pitch);
    c.clip();
    c.setTransform(density, 0, 0, density, u + gutter - x * density, v + gutter - z * density);
    drawStreets(c, town, runs);
    c.restore();
    for (const [a, b] of [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
    ]) {
      positions.push(x + a * size, 0, z + b * size);
      uvs.push((u + gutter + a * size * density) / w, 1 - (v + gutter + b * size * density) / h);
    }
    const n = i * 4;
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  });
  roads.geometry.dispose();
  roads.geometry = new T.BufferGeometry();
  roads.geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  roads.geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  roads.geometry.setIndex(indices);
  map.needsUpdate = true;
}

function filterRoadPaint(shader) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <map_fragment>',
    /* glsl */ `
    vec2 dx = dFdx(vMapUv);
    vec2 dy = dFdy(vMapUv);
    vec2 a = 0.375 * dx + 0.125 * dy;
    vec2 b = 0.375 * dy - 0.125 * dx;
    dx *= 0.55;
    dy *= 0.55;
    vec4 c0 = textureGrad(map, vMapUv + a, dx, dy);
    vec4 c1 = textureGrad(map, vMapUv - a, dx, dy);
    vec4 c2 = textureGrad(map, vMapUv + b, dx, dy);
    vec4 c3 = textureGrad(map, vMapUv - b, dx, dy);
    float coverage = c0.a + c1.a + c2.a + c3.a;
    vec3 paint = c0.rgb*c0.a + c1.rgb*c1.a + c2.rgb*c2.a + c3.rgb*c3.a;
    paint /= max(coverage, 0.00001);
    float asphalt = (1.0 - smoothstep(0.18, 0.43, paint.r)) * smoothstep(0.0, 0.04, paint.b - paint.r);
    diffuseColor *= vec4(settled(paint, asphalt), coverage * 0.25);
  `,
  );
}

export function landscape(world, sun, carPaint = paint) {
  const map = new T.CanvasTexture(document.createElement('canvas'));
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  map.minFilter = T.LinearMipmapLinearFilter;
  const floor = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const roads = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.01,
      toneMapped: false,
    }),
  );
  // MSAA only smooths the boundary of the road plane. Integrate the paint
  // inside it over a rotated four-point grid in screen space, keeping the
  // mip derivatives for oblique views and averaging premultiplied colours.
  const weather = streetWeather(world, batch);
  roads.material.onBeforeCompile = function streetPaint(shader) {
    filterRoadPaint(shader);
    weather.shader(shader);
  };
  const shadows = new T.Mesh(
    floor,
    new T.ShadowMaterial({
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  shadows.receiveShadow = true;
  const sunlight = sun.position.clone().sub(sun.target.position).normalize();
  const defaultDirection = sunlight.clone();
  const normalBias = sun.shadow.normalBias;

  function setDirection(direction, weight) {
    const target = direction ?? defaultDirection;
    if (weight < 1 && sunlight.distanceToSquared(target) < 0.000025) return;
    sunlight.lerp(target, weight).normalize();
    const distance = sun.position.distanceTo(sun.target.position);
    sun.position.copy(sun.target.position).addScaledVector(sunlight, distance);
    sun.shadow.needsUpdate = true;
  }

  function resizeShadows() {
    // The light and target inherit the room transform, but Three's shadow
    // camera and its normal offset use metres. Recompute from local lengths
    // each time so repeated changes of scale do not accumulate drift.
    const radius = Math.hypot(shadows.scale.x / 2, shadows.scale.z / 2, 3.4);
    sun.target.position.copy(shadows.position);
    sun.position.copy(shadows.position).addScaledVector(sunlight, 2 * radius);
    const r = radius * world.scale.x;
    const { camera } = sun.shadow;
    Object.assign(camera, { left: -r, right: r, top: r, bottom: -r, near: r, far: 3 * r });
    camera.updateProjectionMatrix();
    sun.shadow.normalBias = normalBias * world.scale.x;
    sun.shadow.needsUpdate = true;
  }

  function fitShadows(town) {
    // Roads include every driveable point. Include freestanding toys too,
    // leaving room for the widest lane and the shadow of a windmill.
    const points = [...town.nodes, ...town.items];
    for (const o of town.items) if (o.supply && !(o.level >= 3)) points.push(o.supply);
    for (const { x, z, r } of town.terrain ?? [])
      points.push({ x: x - r, z: z - r }, { x: x + r, z: z + r });
    for (const fence of town.fences ?? []) points.push(fence, fence.end);
    for (const shape of town.water ?? []) points.push(...shape.points);
    for (const rail of town.rails ?? []) points.push(...rail.points, ...(rail.branch ?? []));
    shadows.visible = points.length > 0 || !!town.meadows?.length;
    if (!shadows.visible) points.push({ x: 0, z: 0 });
    // Cover the airborne part of both mirrored turns as well as the strip.
    for (const { type, x, z, yaw = 0 } of town.items) {
      if (type !== 'airfield') continue;
      for (const u of [0, 6.4]) {
        for (const v of [-13, 13]) {
          points.push({ x: x + u * Math.cos(yaw) + v * Math.sin(yaw),
            z: z - u * Math.sin(yaw) + v * Math.cos(yaw) });
        }
      }
    }
    const xs = points.map((p) => p.x),
      zs = points.map((p) => p.z);
    let x0 = Math.min(...xs), x1 = Math.max(...xs);
    let z0 = Math.min(...zs), z1 = Math.max(...zs);
    for (const { points, r } of town.meadows ?? []) for (const { x, z } of points) {
      x0 = Math.min(x0, x - r);
      x1 = Math.max(x1, x + r);
      z0 = Math.min(z0, z - r);
      z1 = Math.max(z1, z + r);
    }
    shadows.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    shadows.scale.set(x1 - x0 + 9, 1, z1 - z0 + 9);
    resizeShadows();
  }
  const selection = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshBasicMaterial({
      transparent: true,
      color: 0x00e4ed,
      opacity: 0.43,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  selection.visible = false;
  // Render the shadows over both the paint and the physical carpet, below
  // the transparent drawing guides. Neither surface writes to the depth buffer.
  roads.renderOrder = -3;
  selection.renderOrder = -2;
  shadows.renderOrder = -1;
  roads.visible = shadows.visible = false;
  world.add(roads, shadows, selection);

  const animated = new T.Group();
  world.add(animated);
  const fair = new T.Group(), rides = new Map();
  world.add(fair);
  let rideTime = 0;
  function rideParts(type, variant) {
    const key = type + '/' + variant;
    if (rides.has(key)) return rides.get(key);
    const base = makeModel(type, variant);
    const motor = base.getObjectByName(type === 'park' ? 'seats' : 'motor');
    base.remove(motor);
    const pivot = motor.position.clone();
    motor.position.set(0, 0, 0);
    const cabins = [];
    for (const child of [...motor.children]) {
      if (child.name !== 'gondola') continue;
      motor.remove(child);
      const pin = child.position.clone();
      child.position.set(0, 0, 0);
      const cabin = batch(child);
      cabin.position.copy(pin);
      cabins.push(cabin);
    }
    const rotor = batch(motor);
    rotor.name = type === 'construction' ? 'crane' : motor.name;
    rotor.position.copy(pivot);
    rotor.userData.variant = variant;
    for (const cabin of cabins) rotor.add(cabin);
    const parts = { base, rotor };
    rides.set(key, parts);
    return parts;
  }

  function spin(rotor) {
    const variant = rotor.userData.variant;
    if (rotor.name === 'crane') rotor.rotation.y = Math.sin(rideTime * 0.39) * 1.65;
    else if (rotor.name === 'seats') {
      rotor.rotation.x = 0.47 * Math.sin(rideTime * 2.45);
    } else if (variant === 0) {
      rotor.rotation.z = rideTime * 0.36;
      for (const cabin of rotor.children) cabin.rotation.z = -rotor.rotation.z;
    } else rotor.rotation.y = rideTime * (variant === 1 ? 0.68 : -1.12);
  }

  // One shared mesh per storey, with its local origin at floor level.
  const buildings = new T.Group(), supplies = new T.Group();
  world.add(buildings, supplies);
  let construction;
  function siteParts() {
    if (construction) return construction;
    const plot = makeModel('depot', buildJob);
    const levels = new T.Group();
    for (let i = 1; i <= 3; i++) {
      const part = plot.getObjectByName('level' + i);
      plot.remove(part);
      const origin = part.position.clone();
      part.position.set(0, 0, 0);
      const mesh = batch(part);
      mesh.name = part.name;
      mesh.position.copy(origin);
      levels.add(mesh);
    }
    const pile = batch(resourcePile(parts));
    pile.name = 'construction-supply';
    construction = { plot, levels, pile };
    return construction;
  }

  const flights = skyTraffic(world, batch);
  const snow = snowfall(world);
  const slopes = terrainView(world, batch, parts, snow.surface);
  const trees = seasonalTrees(world, batch, parts);
  const meadows = meadowView(world);
  let seasonClock = 0, session;
  function showSeason(elapsed) {
    seasonClock = elapsed;
    snow.step(elapsed);
    trees.step(elapsed);
    meadows.step(elapsed);
  }
  const mountain = alpineLife(world, batch, parts);
  const water = waterView(world, batch, parts);
  const balloons = balloonView(world, batch, parts);
  const excavations = digView(world, batch, parts);
  const garage = parkingView(world, batch, parts);
  const winter = winterView(world, batch, parts);
  const music = musicView(world, batch, parts);
  const harbor = harborView(world, batch, parts);
  let ships = () => [];
  const railway = railView(world, batch, parts);
  const wishes = needView(world, batch, parts);
  const signals = signalDisplay(world, batch);
  let groundTown;
  const cheers = celebrations(world, batch, parts);
  const people = thiefView(world, batch, parts), sirens = chaseLights(world);
  const wildlife = new Wildlife(), herd = animalView(world, batch, wildlife);
  function showAnimals(liftedId) {
    cheers.step(rideTime, wildlife, liftedId);
    herd.show(groundTown, liftedId);
  }

  let structures, joins;
  function rebuildStreets(town) {
    joins = structureJoins(town);
    const streets = groundStreets(town, joins);
    const atlas = roadTiles(town);
    weather.resize(atlas, sizeOf(town));
    hasRoads = streets.edges.length > 0;
    if (hasRoads) {
      redraw(roads, streets, joins.size ? roadTiles(streets) : atlas);
      weather.project(roads.geometry);
    } else map.dispose();
    if (structures) {
      world.remove(structures);
      structures.geometry.dispose();
      structures = null;
    }
    if (!joins.size) return;
    const nodes = new Map(town.nodes.map(n => [n.id, n]));
    const group = new T.Group();
    for (const [edge, join] of joins) {
      group.add(structureModel(edge, nodes.get(edge.a), nodes.get(edge.b), {
        join, capStart: !join.start.inset, capEnd: !join.end.inset,
      }));
    }
    structures = batch(group);
    structures.material = weather.decks;
    weather.project(structures.geometry);
    structures.name = 'structures';
    world.add(structures);
  }

  const mill = makeModel('windmill');
  const blades = mill.getObjectByName('sails');
  const pivot = blades.position.clone();
  mill.remove(blades);
  blades.position.set(0, 0, 0);
  const rotor = batch(blades);

  const lighting = eveningLight(world, sun, roads.material, batch);
  const { setEvening } = lighting;
  let staticMesh,
    streetKey,
    toyKey,
    hasRoads = false,
    roadsVisible = true;
  let network,
    selected = null,
    selectionKey;
  function highlight(edge) {
    selected = edge;
    const sections = edge ? (Array.isArray(edge) ? edge : [edge]) : [];
    const keyOf = (e) => (e.a < e.b ? e.a + '-' + e.b : e.b + '-' + e.a);
    const keys = new Set(sections.map(keyOf)),
      key = Array.from(keys).join('/');
    if (key !== selectionKey) {
      selectionKey = key;
      const edges = network?.edges.filter((e) => keys.has(keyOf(e))) ?? [];
      const vertices = [],
        indices = [];
      // A single ribbon follows the bend, with shared vertices between
      // segments. Changing selection never re-uploads the asphalt texture.
      if (edges.length) {
        for (const { points, width } of streetRuns({ nodes: network.nodes, edges: edges.filter(e => !e.structure) })) {
          const { offset } = line(points);
          for (let i = 0; i < points.length; i++) {
            const base = vertices.length / 3;
            const left = offset(i, -width / 2),
              right = offset(i, width / 2);
            vertices.push(left.x, 0.01, left.z, right.x, 0.01, right.z);
            if (i < points.length - 1) indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
          }
        }
        // Follow the deck and the two tunnel ramps. A flat selection
        // through a tunnel would paint over the crossing road instead.
        for (const edge of edges) {
          if (!edge.structure) continue;
          const a = network.nodes.find(n => n.id === edge.a), b = network.nodes.find(n => n.id === edge.b);
          const length = distance(a, b), dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
          const half = roadWidth(edge) / 2 - 0.13;
          const join = joins.get(edge);
          const first = join?.start.inset ? -1 : 0, last = join?.end.inset ? 34 : 33;
          for (let i = first; i <= last; i++) {
            const step = i < 17 ? i * RAMP_LENGTH / 16 : length - (33 - i) * RAMP_LENGTH / 16;
            const s = i < 0 ? 0 : i > 33 ? length : rampPosition(step, length, join);
            const x = a.x + dx * s, z = a.z + dz * s;
            const y = structureGrade(edge, length, s / length, join).height + 0.028;
            const base = vertices.length / 3;
            vertices.push(x + dz * half, y, z - dx * half, x - dz * half, y, z + dx * half);
            if (i < last && (i !== 16 || edge.structure === 'bridge'))
              indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
          }
        }
      }
      selection.geometry.dispose();
      selection.geometry = new T.BufferGeometry();
      selection.geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
      selection.geometry.setIndex(indices);
    }
    selection.visible = roadsVisible && selection.geometry.index.count > 0;
  }
  function setRoadsVisible(visible) {
    roadsVisible = visible;
    roads.visible = hasRoads && roadsVisible;
    highlight(selected);
  }

  function rebuild(town, seconds = 0, elapsed, routes = session) {
    session = routes;
    const seasonTime = routes?.seasonTime(elapsed) ?? elapsed ?? seasonClock;
    setEvening(town.evening);
    flights.sync(town.items);
    slopes.sync(town);
    mountain.sync(town);
    water.sync(town);
    railway.sync(town);
    ships = fleet(town);
    harbor.sync(town);
    garage.sync(town);
    winter.sync(town, seasonTime, routes ?? undefined);
    music.sync(town);
    balloons.sync(town);
    excavations.sync(town);
    wishes.step(0);
    signals.sync(town, seconds);
    // Older layouts and preview scenes can lack persistent animal IDs.
    const toys = town.items.map((item, i) => isAnimal(item) && item.id == null ? { ...item, id: -1 - i } : item);
    groundTown = town;
    wildlife.sync({ ...town, items: toys });
    cheers.sync(town, rideTime);
    // Don't upload a new road texture for a toy edit, or re-bake all the
    // houses and trees when only a road changes. Undo uses cloned snapshots.
    const key = JSON.stringify([town.size, town.nodes.map(n => [n.id, n.x, n.z]), town.edges]);
    if (key !== streetKey) {
      streetKey = key;
      network = town;
      selectionKey = undefined;
      rebuildStreets(town);
      setRoadsVisible(roadsVisible);
    }
    fitShadows(town);
    snow.sync(shadows, town.terrain);
    trees.sync(town);
    meadows.sync(town);
    // Also refresh while the simulation is paused or previewing a town.
    showSeason(seasonTime);
    weather.step(seasonClock, routes);
    const items = JSON.stringify([toys.filter(o => o.type !== 'tree'), town.fences, town.terrain]);
    if (items === toyKey) return showAnimals();
    toyKey = items;
    herd.rebuild();
    showAnimals();
    if (staticMesh) {
      world.remove(staticMesh);
      staticMesh.geometry.dispose();
      staticMesh = null;
    }
    animated.clear();
    buildings.clear();
    supplies.clear();
    fair.clear();
    const group = new T.Group();
    for (const fence of town.fences ?? []) group.add(fenceModel(fence, p => heightAt(town, p)));
    for (const item of town.items) {
      if (item.type === 'tree') continue;
      if (item.type === 'winter' || item.type === 'music' || item.type === 'balloon' || item.type === 'dig') continue;
      if (item.type === 'parking' && item.variant === 0) continue;
      if (isAnimal(item) || (item.type === 'harbor' && item.variant === 2)) continue;
      if (item.type === 'depot' && item.variant === buildJob) {
        const { plot, levels, pile } = siteParts();
        if (item.supply && !(item.level >= 3)) {
          const stock = pile.clone();
          stock.position.set(item.supply.x, heightAt(town, item.supply), item.supply.z);
          stock.userData.id = item.id;
          supplies.add(stock);
        }
        const base = plot.clone();
        base.position.set(item.x, heightAt(town, item), item.z);
        base.rotation.y = item.yaw ?? 0;
        group.add(base);
        const frame = levels.clone();
        frame.position.copy(base.position);
        frame.rotation.copy(base.rotation);
        frame.userData.id = item.id;
        frame.children.forEach((floor, i) => {
          floor.visible = i < (item.level ?? 0);
          floor.scale.y = floor.visible ? 1 : 0;
        });
        buildings.add(frame);
        continue;
      }
      if (item.type === 'ride' || (item.type === 'park' && item.variant === 4) ||
          (item.type === 'construction' && item.variant === 0)) {
        const { base, rotor } = rideParts(item.type, item.variant);
        const fixed = base.clone();
        fixed.position.set(item.x, heightAt(town, item), item.z);
        fixed.rotation.y = item.yaw ?? 0;
        group.add(fixed);
        const frame = new T.Group();
        frame.position.copy(fixed.position);
        frame.rotation.copy(fixed.rotation);
        const moving = rotor.clone();
        spin(moving);
        frame.add(moving);
        fair.add(frame);
        continue;
      }
      const isMill = item.type === 'windmill';
      const o = isMill ? mill.clone() : makeModel(item.type, item.variant);
      o.position.set(item.x, item.type === 'airfield' ? 0 : heightAt(town, item), item.z);
      o.rotation.y = item.yaw ?? 0;
      if (item.type === 'airfield') {
        o.remove(o.getObjectByName('plane'));
        o.scale.z = runwayLength(item) / 8;
      }
      if (isMill) {
        const sails = rotor.clone();
        sails.position.copy(pivot).applyQuaternion(o.quaternion).add(o.position);
        sails.rotation.order = 'YXZ';
        sails.rotation.y = o.rotation.y;
        animated.add(sails);
      }
      group.add(o);
    }
    for (const [a, b] of garlands(town.items).values()) {
      if (!b) continue;
      const length = distance(a, b);
      if (length < 0.01 || length > 80) continue;
      const y = heightAt(town, a), wire = makeGarland(length, heightAt(town, b) - y);
      wire.position.set(a.x, y, a.z);
      wire.rotation.y = Math.atan2(a.z - b.z, b.x - a.x);
      group.add(wire);
    }
    lighting.rebuild(group, town.items);
    if (!group.children.length) return;
    staticMesh = batch(group);
    staticMesh.material = snow.surface;
    world.add(staticMesh);
  }

  function step(dt, stops, sites, seconds, elapsed = seconds, routes) {
    for (const stock of supplies.children) {
      const site = sites?.get(stock.userData.id);
      if (site) stock.visible = !(site.level >= 3);
    }
    for (const frame of buildings.children) {
      const site = sites?.get(frame.userData.id);
      if (!site) continue;
      frame.children.forEach((floor, i) => {
        if (i < site.level && floor.scale.y < 1) {
          floor.scale.y = Math.min(1, floor.scale.y + 1.5 * dt);
          floor.visible = floor.scale.y > 0;
        }
      });
    }
    rideTime += dt;
    for (const frame of fair.children) spin(frame.children[0]);
    flights.step(dt);
    mountain.step(dt);
    water.step(dt);
    showSeason(routes?.seasonTime(elapsed) ?? elapsed ?? rideTime);
    winter.step(dt, stops, seasonClock, routes);
    balloons.step(dt);
    excavations.step(dt);
    weather.step(seasonClock, routes, stops);
    wishes.step(dt, stops);
    signals.step(seconds ?? rideTime);
    wildlife.step(dt);
    showAnimals();
    for (const sails of animated.children) sails.rotation.z -= dt * 0.53;
  }
  // The fleet can change mid-frame when a depot exit clears, a building
  // is finished or the season turns. Both XR and the tour share this view.
  const motorPool = new Map(), vehicles = new Map();
  let shownTraffic, revision, parkedGetaway;
  function showTraffic(traffic, play = () => {}, liftedCar) {
    if (shownTraffic !== traffic || revision !== traffic.revision) {
      shownTraffic = traffic;
      revision = traffic.revision;
      for (const [car, mesh] of vehicles) {
        if (traffic.cars.includes(car)) continue;
        world.remove(mesh);
        vehicles.delete(car);
      }
      for (const car of traffic.cars) {
        if (vehicles.has(car)) continue;
        if (!motorPool.has(car.variant)) {
          const model = batch(makeModel('car', car.variant));
          model.material = carPaint;
          model.name = 'car/' + car.variant;
          motorPool.set(car.variant, model);
        }
        const mesh = motorPool.get(car.variant).clone();
        vehicles.set(car, mesh);
        world.add(mesh);
      }
    }
    const scene = session?.crime?.traffic === traffic ? session.crime.scene : null;
    people.show(scene?.prisoner ?? scene?.thief, scene?.officer);
    sirens.show(traffic.cars, traffic.time, liftedCar);
    for (const [car, mesh] of vehicles) {
      if (car === scene?.car) {
        // The driver and loot travel with the runner until they get in.
        if (!parkedGetaway) {
          const empty = new T.Group();
          getawayCar(empty, parts, false);
          parkedGetaway = batch(empty).geometry;
        }
        mesh.geometry = scene.thief || scene.prisoner ? parkedGetaway : motorPool.get(car.variant).geometry;
      }
      mesh.scale.setScalar(car.scale ?? 1);
      mesh.visible = !car.hidden && car.id !== liftedCar;
      mesh.position.set(car.x, 0.014 + (car.height ?? 0), car.z);
      mesh.rotation.set(car.pitch ?? 0, car.yaw, 0, 'YXZ');
    }
    music.step(traffic.cars, traffic.time, play);
    garage.step(traffic.parking, traffic.time);
    railway.step(traffic.rail);
    harbor.step(traffic.ferries, ships(traffic.time), traffic.time);
  }
  const materials = [paint, herd.paint, roads.material, selection.material, shadows.material, weather.decks, ...wishes.materials,
    ...people.materials, ...sirens.materials, ...lighting.materials, ...signals.materials, ...water.materials, ...railway.materials, ...harbor.materials,
    ...balloons.materials, ...excavations.materials, ...garage.materials, ...winter.materials, ...music.materials,
    ...snow.materials, ...trees.materials, ...meadows.materials];
  return { rebuild, step, setEvening, setDirection, setRoadsVisible, highlight, resizeShadows, materials,
    get season() { return seasonAt(seasonClock); }, animals: wildlife.poses, showAnimals, showTraffic };
}
