import { parkingBadge } from './parking-view.js';
import { winterBadge } from './winter.js';
import { musicBadge } from './music.js';
import { instrument } from './instruments.js';
import { balloonBadge } from './balloons.js';
import { digBadge } from './dig.js';
import { harborBadge } from './harbor-view.js';
import { meadowBadge } from './meadow.js';
import { tree } from './seasonal-trees.js';
import { terrainBadge } from './terrain.js';
import { railBadge } from './rail-view.js';
import { waterBadge } from './water-tools.js';
import { alpine, helicopter, gondola, hiker } from './alpine-models.js';
import { fenceModel } from './fences.js';
import { nightMarket, lightPost, garland } from './night-market.js';
import { animalTraits } from './animal-traits.js';
import { woodland } from './woodland.js';
import { construction } from './construction.js';
import { site, supplies } from './build-site.js';
import { builder } from './builders.js';
import { bank } from './bank.js';
import { GETAWAY } from './getaway.js';
import { getawayCar } from './chase-view.js';
import { specialCar } from './road-crew.js';
import { specialStop, specialDepot } from './road-stops.js';
import { park } from './park.js';
import { ride } from './fairground.js';
import { stall } from './stalls.js';
import { serviceCar } from './service-cars.js';
import { depot, stop } from './depots.js';
import { services, firstServiceCar, isBuilder, buildJob } from './services.js';
import { airfield, aircraft, airport } from './aviation.js';
// Toy scale, Y up. The door of a building and the nose of a car point along +Z.
// Model instances share immutable geometry and paint so they can be batched.
import { cityCar } from './city-cars.js';
import { neighbourhood } from './neighbourhood.js';
import { animal } from './animals.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const cream = 0xfff3d9,
  glass = 0x285374,
  sky = 0x71c8de,
  slate = 0x334363;
const wood = 0x955032,
  bark = 0x743f32,
  coral = 0xf24b36,
  gold = 0xffbe24;
const sides = [-1, 1];
const materials = new Map(),
  geometries = new Map();

function geometry(key, factory) {
  if (!geometries.has(key)) geometries.set(key, factory());
  return geometries.get(key);
}

function part(parent, color, shape, x, y, z, w = 1, h = 1, d = 1) {
  if (!materials.has(color)) materials.set(color, new THREE.MeshLambertMaterial({ color }));
  const mesh = new THREE.Mesh(shape, materials.get(color));
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  parent.add(mesh);
  return mesh;
}

function box(g, c, x, y, z, w, h, d, radius = 0) {
  if (!radius)
    return part(
      g,
      c,
      geometry('cube', () => new THREE.BoxGeometry()),
      x,
      y,
      z,
      w,
      h,
      d,
    );
  const shape = geometry([w, h, d, radius].join('/'), () => new RoundedBoxGeometry(w, h, d, 1, radius));
  return part(g, c, shape, x, y, z);
}

function round(g, c, x, y, z, radius, height, top = 1, count = 12) {
  const shape = geometry('round' + top + '/' + count, () => new THREE.CylinderGeometry(top, 1, 1, count));
  return part(g, c, shape, x, y, z, radius, height, radius);
}

function leaves(g, c, x, y, z, w, h, d, detail = 0) {
  const shape = geometry('leaves' + detail, () => new THREE.IcosahedronGeometry(0.5, detail));
  return part(g, c, shape, x, y, z, w, h, d);
}

function group(parent, x, y, z) {
  const child = new THREE.Group();
  child.position.set(x, y, z);
  parent.add(child);
  return child;
}

// Triangle infill below a pitched roof. The profile runs along Z.
function roof(g, wall, tiles, trim, width, eave, rise, depth, z) {
  const shape = geometry('gable', () => {
    const section = new THREE.Shape();
    section.moveTo(-0.5, 0);
    section.lineTo(0.5, 0);
    section.lineTo(0, 1);
    section.closePath();
    return new THREE.ExtrudeGeometry(section, { depth: 1, bevelEnabled: false });
  });
  part(g, wall, shape, 0, eave - 0.01, z - depth / 2, width, rise, depth);
  const pitch = Math.atan2(rise, width / 2);
  const length = Math.hypot(width / 2, rise) + 0.21;
  for (const side of sides) {
    const slope = group(g, (side * width) / 4, eave + rise / 2, z);
    slope.rotation.z = -side * pitch;
    box(slope, trim, side * 0.048, 0, 0, length - 0.096, 0.085, depth + 0.25);
    box(slope, tiles, 0, 0.065, 0, length + 0.02, 0.112, depth + 0.2, 0.026);
  }
  box(g, tiles, 0, eave + rise + 0.108, z, 0.16, 0.094, depth + 0.22, 0.038);
}

function hedge(g, x, z) {
  leaves(g, 0x258f50, x, 0.18, z, 0.46, 0.42, 0.47);
  leaves(g, 0x76bd35, x + 0.08, 0.24, z - 0.17, 0.41, 0.47, 0.42);
}

function windowPane(g, x, y, z, w, h) {
  box(g, cream, x, y, z, w + 0.08, h + 0.08, 0.053);
  box(g, glass, x, y, z + 0.029, w, h, 0.03).userData.window = true;
  box(g, sky, x, y + h * 0.09, z + 0.039, w - 0.045, h * 0.7, 0.023);
  box(g, cream, x, y, z + 0.051, 0.029, h, 0.025);
  box(g, cream, x, y - h / 2 - 0.031, z + 0.046, w + 0.118, 0.068, 0.121);
}

function cottage(g, variant) {
  const [tile, paint, door] = [
    [coral, 0xffdda0, 0x167b85],
    [0x3281cc, 0xffecd1, 0xf26231],
    [0xf69920, 0xfff0cc, 0x167e68],
    [0x14867b, 0xffd59c, 0xd84029],
  ][variant % 4];
  box(g, 0xa2d464, 0, 0.038, 0, 2.54, 0.076, 2.24, 0.038);
  box(g, 0xe7be88, 0, 0.115, -0.29, 1.72, 0.12, 1.33);
  box(g, paint, 0, 0.585, -0.29, 1.66, 0.9, 1.28);
  roof(g, paint, tile, cream, 1.66, 1.035, 0.61, 1.28, -0.29);
  box(g, 0xbd5e40, 0.52, 1.465, -0.67, 0.231, 0.7, 0.23);
  box(g, 0x8c4234, 0.52, 1.816, -0.67, 0.31, 0.092, 0.296);
  round(g, cream, 0, 1.294, 0.36, 0.144, 0.05).rotation.x = Math.PI / 2;
  round(g, glass, 0, 1.294, 0.395, 0.095, 0.03).rotation.x = Math.PI / 2;
  box(g, cream, 0, 0.495, 0.371, 0.44, 0.75, 0.081);
  box(g, door, 0, 0.473, 0.414, 0.349, 0.674, 0.056);
  box(g, glass, 0, 0.669, 0.447, 0.212, 0.149, 0.017).userData.window = true;
  box(g, gold, 0.098, 0.453, 0.455, 0.047, 0.047, 0.046);
  box(g, cream, 0, 0.138, 0.498, 0.532, 0.129, 0.253);
  for (let i = 0; i < 2; i++) box(g, 0xf4deaf, 0, 0.09, 0.76 + 0.235 * i, 0.443, 0.036, 0.189);
  for (const side of sides) {
    windowPane(g, side * 0.546, 0.61, 0.361, 0.294, 0.34);
    const flank = group(g, side * 0.83, 0.61, -0.25);
    flank.rotation.y = (side * Math.PI) / 2;
    windowPane(flank, 0, 0, 0, 0.43, 0.36);
    hedge(g, 0.72 * side, 0.696);
    hedge(g, 1.01 * side, -0.39);
    box(g, cream, side * 0.804, 0.232, 0.964, 0.8, 0.077, 0.042);
    for (let i = 0; i < 5; i++) {
      box(g, cream, side * (0.413 + i * 0.191), 0.239, 0.993, 0.082, 0.334, 0.064);
    }
  }
}

function barn(g) {
  const red = 0xd83931;
  box(g, 0xd7b56a, 0, 0.038, 0, 2.54, 0.076, 2.24, 0.038);
  box(g, red, 0, 0.566, -0.16, 1.83, 1, 1.5);
  roof(g, red, slate, cream, 1.83, 1.066, 0.69, 1.5, -0.16);
  box(g, cream, 0, 0.53, 0.612, 1.025, 0.932, 0.06);
  box(g, 0xb12424, 0, 0.503, 0.647, 0.893, 0.847, 0.04);
  box(g, cream, 0, 0.496, 0.692, 0.044, 0.837, 0.042);
  for (const side of sides) {
    box(g, cream, 0, 0.498, 0.688, 1.173, 0.058, 0.047).rotation.z = side * 0.746;
    for (const end of sides) box(g, cream, side * 0.9, 0.566, end * 0.711 - 0.16, 0.101, 1, 0.104);
    const flank = group(g, side * 0.92, 0.57, -0.17);
    flank.rotation.y = (side * Math.PI) / 2;
    windowPane(flank, 0, 0, 0, 0.48, 0.34);
    box(g, gold, side * 0.849, 0.247, 0.825, 0.38, 0.32, 0.4, 0.036);
    box(g, wood, side * 0.849, 0.247, 0.825, 0.046, 0.34, 0.411);
  }
  windowPane(g, 0, 1.29, 0.6, 0.3, 0.237);
}

function shop(g) {
  box(g, 0xddd4bd, 0, 0.047, 0, 2.79, 0.094, 2.24, 0.047);
  box(g, 0x47b7ae, 0, 0.704, -0.263, 2.35, 1.23, 1.48);
  box(g, cream, 0, 1.31, -0.263, 2.53, 0.165, 1.607, 0.043);
  box(g, 0x32857e, 0, 1.405, -0.263, 2.34, 0.051, 1.44);
  for (const s of sides) {
    windowPane(g, 0.714 * s, 0.57, 0.495, 0.656, 0.53);
    const flank = group(g, 1.18 * s, 0.63, -0.27);
    flank.rotation.y = (s * Math.PI) / 2;
    windowPane(flank, 0, 0, 0, 0.64, 0.5);
    hedge(g, s * 1.072, 0.862);
  }
  box(g, cream, 0, 0.539, 0.509, 0.543, 0.882, 0.092);
  box(g, glass, 0, 0.509, 0.56, 0.411, 0.818, 0.061).userData.window = true;
  box(g, sky, 0, 0.607, 0.602, 0.342, 0.532, 0.022);
  for (let i = -5; i <= 5; i++) {
    const stripe = i % 2 === 0 ? cream : coral;
    box(g, stripe, i * 0.22, 1.123, 0.713, 0.22, 0.083, 0.589).rotation.x = 0.375;
    box(g, stripe, i * 0.22, 0.973, 0.965, 0.22, 0.158, 0.081, 0.04);
  }
  // Life-size ice cream sign for the miniature ice cream parlour.
  const sign = group(g, 0, 1.638, 0.21);
  sign.rotation.z = -0.27;
  round(sign, 0xe79836, 0, -0.024, 0, 0.048, 0.535, 4.4, 8);
  leaves(sign, 0xff7396, 0, 0.302, 0, 0.529, 0.508, 0.529, 1);
  leaves(sign, coral, -0.07, 0.546, 0, 0.174, 0.174, 0.174);
}

function windmill(g) {
  round(g, 0xb08056, 0, 0.114, 0, 0.868, 0.228);
  round(g, 0xffdfa1, 0, 1.251, 0, 0.792, 2.185, 0.56);
  round(g, wood, 0, 2.267, 0, 0.6, 0.163);
  round(g, coral, 0, 2.701, 0, 0.694, 0.785, 0.082);
  round(g, gold, 0, 3.09, 0, 0.095, 0.178);
  box(g, bark, 0, 0.419, 0.737, 0.392, 0.73, 0.098);
  box(g, gold, 0.105, 0.389, 0.8, 0.048, 0.047, 0.048);
  for (let i = 0; i < 6; i++) {
    const face = group(g, 0, 1.319, 0);
    face.rotation.y = (i * Math.PI) / 3;
    const frame = group(face, 0, 0, 0.602);
    frame.rotation.x = -0.154;
    windowPane(frame, 0, 0, 0, 0.225, 0.29);
  }
  for (const side of sides) hedge(g, 0.71 * side, 0.6);
  const sails = group(g, 0, 2.044, 0.84);
  sails.name = 'sails';
  for (let i = 0; i < 4; i++) {
    const blade = group(sails, 0, 0, 0);
    blade.rotation.z = Math.PI / 4 + (i * Math.PI) / 2;
    box(blade, bark, 0, 0.588, 0, 0.082, 1.18, 0.069);
    box(blade, cream, 0.134, 0.781, 0.003, 0.233, 0.79, 0.046);
    box(blade, coral, 0.134, 1.094, 0.006, 0.237, 0.099, 0.051);
  }
  round(sails, bark, 0, 0, -0.123, 0.124, 0.581).rotation.x = Math.PI / 2;
  round(sails, gold, 0, 0, 0.147, 0.155, 0.122).rotation.x = Math.PI / 2;
}

function car(g, variant) {
  if (variant === GETAWAY) return getawayCar(g, parts);
  if (isBuilder(variant)) return builder(g, variant, parts);
  if (variant === 21 || variant === 22) variant = 20;
  if (services[variant - firstServiceCar]) {
    const build = variant >= 17 ? specialCar : serviceCar;
    return build(g, variant, parts);
  }
  if (variant >= 5 && variant <= 10) return cityCar(g, variant, parts);
  const band = variant >= 26 && variant <= 29;
  const v = band ? 0 : variant % 5,
    van = v === 2,
    sport = v === 1,
    police = v === 3;
  const body = band ? [0xde4267, 0x00bfa7, 0x725ae5, 0xf1751b][variant - 26] :
    [0xff332a, gold, 0x1c8bff, 0xfffaff, 0x14d5b5][v];
  const rubber = 0x17223a,
    silver = 0xc9dce6;
  box(g, rubber, 0, 0.112, 0, 0.43, 0.104, 0.98, 0.037);
  box(g, body, 0, 0.213, 0, 0.542, 0.247, 1.112, 0.073);
  const roofY = van ? 0.564 : sport ? 0.436 : 0.502;
  const cabinZ = van ? 0 : sport ? -0.074 : -0.062;
  const cabinLength = van ? 1.016 : sport ? 0.549 : 0.664;
  box(g, glass, 0, (roofY + 0.276) / 2, cabinZ, 0.474, roofY - 0.276, cabinLength, 0.056);
  box(g, van || v === 4 ? cream : body, 0, roofY, cabinZ, 0.471, 0.075, cabinLength - 0.097, 0.037);
  box(g, van ? cream : body, 0, 0.385, -0.125, 0.482, roofY - 0.282, 0.042);
  for (const s of sides) {
    for (const axle of sides) {
      round(g, rubber, s * 0.25, 0.115, axle * 0.341, 0.115, 0.085).rotation.z = Math.PI / 2;
      round(g, silver, s * 0.291, 0.115, axle * 0.341, 0.064, 0.019).rotation.z = Math.PI / 2;
    }
    box(g, 0xfff6bd, s * 0.157, 0.241, 0.547, 0.136, 0.075, 0.039, 0.017);
    box(g, 0xa9182d, s * 0.157, 0.233, -0.547, 0.135, 0.068, 0.039);
    box(g, silver, 0, 0.135, s * 0.546, 0.405, 0.057, 0.047, 0.021);
  }
  box(g, rubber, 0, 0.205, 0.551, 0.131, 0.068, 0.03);
  if (band) {
    instrument(g, variant - 26, parts);
  } else if (police) {
    box(g, 0x1856ce, 0, 0.258, 0, 0.549, 0.079, 0.93);
    box(g, slate, 0, 0.551, -0.059, 0.4, 0.041, 0.093);
    for (const s of sides) box(g, s < 0 ? coral : 0x108cff, s * 0.127, 0.595, -0.059, 0.144, 0.063, 0.095);
  } else if (van) {
    box(g, cream, 0, 0.312, 0, 0.534, 0.063, 1.102, 0.024);
    box(g, cream, 0, 0.429, 0.233, 0.485, 0.24, 0.051);
    box(g, body, 0, 0.613, -0.069, 0.26, 0.046, 0.546, 0.022);
  } else if (sport || v === 0) {
    const stripe = sport ? slate : cream;
    box(g, stripe, 0, roofY + 0.04, cabinZ, 0.094, 0.011, cabinLength - 0.143);
    box(g, stripe, 0, 0.337, 0.373, 0.093, 0.01, 0.254);
    if (sport) box(g, slate, 0, 0.364, -0.468, 0.56, 0.055, 0.106, 0.024);
  }
}

function feeder(g) {
  // A low timber trough with a mound of hay and three apples.
  for (const s of sides) {
    box(g, bark, s * 0.35, 0.105, 0, 0.105, 0.21, 0.55);
    box(g, wood, s * 0.491, 0.283, 0, 0.078, 0.32, 0.554);
    box(g, 0xc57942, 0, 0.29, s * 0.262, 1.07, 0.309, 0.075).rotation.x = s * 0.16;
    for (const x of [-0.4, 0.4]) leaves(g, gold, x, 0.344, s * 0.307, 0.069, 0.069, 0.048);
  }
  box(g, gold, 0, 0.387, 0, 0.923, 0.18, 0.454, 0.074);
  for (const x of [-0.292, 0, 0.292]) {
    const z = x ? 0.05 : -0.07;
    leaves(g, x ? coral : 0x8bc835, x, 0.517, z, 0.27, 0.25, 0.27, 1);
    leaves(g, 0x3f9644, x + 0.058, 0.65, z, 0.18, 0.076, 0.091).rotation.z = 0.49;
  }
}

function fairLight(g) {
  round(g, slate, 0, 0.072, 0, 0.315, 0.144, 0.84);
  round(g, coral, 0, 0.795, 0, 0.074, 1.418);
  for (const y of [0.2, 0.43, 0.66, 0.89, 1.12]) round(g, cream, 0, y, 0, 0.079, 0.107);
  for (const s of [-1, 0, 1]) {
    const x = s * 0.31, y = s ? 1.416 : 1.765;
    if (s) box(g, slate, x / 2, 1.158, 0, 0.41, 0.064, 0.064).rotation.z = s * 0.571;
    round(g, gold, x, y - 0.164, 0, 0.108, 0.101, 1.16);
    leaves(g, [0xff4b80, 0xffdc46, 0x17e1dc][s + 1], x, y, 0, 0.336, 0.389, 0.336, 1).userData.lit = true;
    round(g, gold, x, y + 0.179, 0, 0.073, 0.068, 0.6);
  }
}

export const parts = { box, round, group, leaves };
const makers = {
  parking: parkingBadge, winter: winterBadge, music: musicBadge,
  balloon: balloonBadge, dig: digBadge,
  meadow: meadowBadge, terrain: terrainBadge, harbor: harborBadge, rail: railBadge, water: waterBadge, alpine, house: cottage, shop, tree, barn, bank, windmill, car, neighbourhood, animal,
  aircraft, airport, airfield, ride, stall, fairLight, feeder, park, construction, nightMarket, lightPost, woodland,
  depot: (g, i) => (i === buildJob ? site : i < 6 ? depot : specialDepot)(g, i, parts),
  stop: (g, i) => (i === buildJob ? supplies : i < 6 ? stop : specialStop)(g, i, parts),
};

export function makeModel(type, variant = 0, season) {
  if (type === 'fence') return fenceModel({ x: -1, z: 0, end: { x: 1, z: 0 } });
  if (!Object.hasOwn(makers, type)) throw new RangeError('Unknown toy: ' + type);
  const model = new THREE.Group();
  makers[type](model, variant, parts, season);
  // Scale at the root so placement, picking and the live herd all match.
  model.scale.multiplyScalar(type === 'feeder' ? 0.7 : animalTraits(type, variant)?.size ?? 1);
  if (type === 'airfield') {
    const plane = group(model, 0, 0.06, 0);
    plane.name = 'plane';
    aircraft(plane, variant, parts);
  }
  return model;
}

export function makeGarland(length, rise = 0) {
  const model = new THREE.Group();
  garland(model, length, parts, rise);
  return model;
}

// Haul rope between the two tower heads. The shuttle shares this line.
export function makeCable(a, b) {
  const root = new THREE.Group();
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  root.position.set(a.x, 0, a.z);
  root.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
  box(root, slate, 0, 2.3, length / 2, 0.044, 0.044, length);
  return root;
}

function alpinePreview(variant) {
  const model = makeModel('alpine', variant);
  if (variant === 0) {
    const heli = helicopter(parts);
    heli.position.y = 0.1;
    model.add(heli);
  } else if (variant === 1) {
    const climber = hiker(parts);
    climber.position.y = 2.55;
    model.add(climber);
  } else if (variant === 3) {
    const second = makeModel('alpine', 3);
    second.position.x = 3.8;
    second.rotation.y = -Math.PI / 2;
    const cabin = gondola(parts);
    cabin.position.set(1.9, 2.3, 0);
    cabin.rotation.y = Math.PI / 2;
    const pair = new THREE.Group();
    model.rotation.y = Math.PI / 2;
    pair.add(model, second, makeCable(model.position, second.position), cabin);
    return pair;
  }
  return model;
}

export function previewModel(type, variant, season) {
  if (type === 'alpine') return alpinePreview(variant);
  if (type !== 'lightPost') return makeModel(type === 'airfield' ? 'aircraft' : type, variant, season);
  const model = makeGarland(4);
  const end = makeModel('lightPost');
  end.position.x = 4;
  model.add(makeModel('lightPost'), end);
  return model;
}
