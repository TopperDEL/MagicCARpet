import * as T from 'three';

const sides = [-1, 1], ink = 0x141727, rubber = 0x1e2338, chrome = 0xd9e8ed,
  plum = 0x6825be, lilac = 0x9c5dfb, gold = 0xffc328, red = 0xf03936, cream = 0xfff9e9;

function driver(g, { group, leaves, box, round }) {
  // A low open cockpit leaves the mask visible from above.
  const skin = 0xffbb87;
  round(g, cream, 0, 0.382, 0, 0.126, 0.156, 0.84);
  round(g, 0x273049, 0, 0.395, 0, 0.119, 0.037);
  const head = group(g, 0, 0.552, 0.022);
  head.rotation.set(-0.45, 0.12, -0.09);
  leaves(head, skin, 0, 0, 0, 0.351, 0.319, 0.319, 1);
  leaves(head, red, 0, 0.124, -0.021, 0.346, 0.195, 0.339, 1);
  round(head, 0xd42837, 0, 0.092, -0.013, 0.188, 0.061, 0.967, 16);
  box(head, ink, 0, 0.016, 0.126, 0.345, 0.111, 0.083, 0.038);
  for (const s of sides) {
    leaves(head, skin, 0.166 * s, -0.018, 0, 0.073, 0.093, 0.05);
    leaves(head, cream, 0.074 * s, 0.014, 0.166, 0.083, 0.073, 0.026, 1);
    leaves(head, ink, 0.074 * s - 0.014, 0.006, 0.178, 0.033, 0.047, 0.017, 1);
    leaves(g, cream, 0.126 * s, 0.391, 0.076, 0.088, 0.093, 0.192);
    leaves(g, ink, 0.12 * s, 0.404, 0.156, 0.096, 0.098, 0.111, 1);
  }
  leaves(head, 0xff9261, 0, -0.043, 0.164, 0.08, 0.06, 0.057, 1);
  box(head, cream, 0.018, -0.084, 0.13, 0.084, 0.029, 0.027, 0.012).rotation.z = 0.16;
}

// A two-tone roadster. Both the bulging loot and the wheels fit inside
// the same swept rectangle as a regular car, with the nose along +Z.
export function getawayCar(g, parts, occupied = true) {
  const { group, leaves, box, round } = parts;
  box(g, rubber, 0, 0.117, 0, 0.443, 0.105, 0.993, 0.04);
  box(g, plum, 0, 0.218, 0, 0.549, 0.237, 1.097, 0.075);
  const seat = 0x382050;
  box(g, seat, 0, 0.317, 0, 0.445, 0.054, 0.447, 0.024);
  box(g, seat, 0, 0.391, -0.164, 0.318, 0.196, 0.085, 0.038).rotation.x = -0.18;
  round(g, ink, 0, 0.391, 0.183, 0.132, 0.025).rotation.x = -0.75;
  box(g, lilac, 0, 0.317, 0.349, 0.385, 0.098, 0.329, 0.049);
  box(g, ink, 0, 0.219, 0.547, 0.185, 0.099, 0.032, 0.015);
  for (const s of sides) {
    box(g, chrome, 0, 0.135, s * 0.54, 0.43, 0.052, 0.05, 0.024);
    box(g, red, s * 0.176, 0.231, -0.546, 0.125, 0.057, 0.041, 0.019);
    box(g, gold, s * 0.047, 0.367, 0.359, 0.054, 0.012, 0.252);
    box(g, gold, s * 0.273, 0.242, 0, 0.015, 0.041, 0.51).rotation.x = 0.11;
    round(g, chrome, s * 0.173, 0.249, 0.539, 0.073, 0.042).rotation.x = Math.PI / 2;
    round(g, 0xfff2a4, s * 0.173, 0.249, 0.56, 0.059, 0.014).rotation.x = Math.PI / 2;
    for (const axle of sides) {
      const z = axle * 0.336;
      box(g, plum, s * 0.204, 0.245, z, 0.169, 0.175, 0.359, 0.082);
      round(g, rubber, s * 0.252, 0.117, z, 0.117, 0.081).rotation.z = Math.PI / 2;
      round(g, gold, s * 0.292, 0.117, z, 0.064, 0.014).rotation.z = Math.PI / 2;
    }
    if (!occupied) continue;
    const bag = group(g, s * 0.118, 0.435, -0.368);
    bag.rotation.z = -s * 0.185;
    leaves(bag, 0xdf9c50, 0, 0, 0, 0.268, 0.283, 0.298, 1);
    round(bag, 0x8c4429, 0, 0.106, 0, 0.083, 0.035);
    round(bag, 0xfac274, 0, 0.145, 0, 0.062, 0.057, 1.76, 8);
    for (let i = -1; i <= 1; i++)
      round(bag, gold, i * 0.046, 0.18, i * 0.023, 0.051, 0.024).rotation.x = i * 0.55 + 0.68;
    round(bag, gold, 0, -0.018, -0.14, 0.069, 0.021).rotation.x = Math.PI / 2;
  }
  if (occupied) driver(g, parts);
}

export function chaseLights(world) {
  // The town has at most 32 vehicles. Share two batches across every
  // responding patrol, with no point lights or extra shadow passes.
  const light = new T.MeshBasicMaterial({ color: 0x7beeff, transparent: true, toneMapped: false });
  const glow = new T.MeshBasicMaterial({
    color: 0x006aff, transparent: true, depthWrite: false, toneMapped: false,
  });
  const lens = new T.InstancedMesh(new T.BoxGeometry(0.151, 0.081, 0.118), light, 32);
  // Nested translucent shells soften the blue falloff from every angle
  // (including directly above) without camera-facing sprites.
  const layers = 8, shrink = new T.Vector3().setScalar(0.89);
  const halo = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), glow, 32 * layers);
  lens.renderOrder = 2;
  lens.name = 'patrol-lights';
  halo.name = 'patrol-glow';
  for (const mesh of [lens, halo]) {
    mesh.visible = mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    world.add(mesh);
  }
  const carPose = new T.Object3D(), flash = new T.Matrix4(), size = new T.Vector3();
  function show(cars, time, liftedCar) {
    const beat = time * 5, side = Math.floor(beat) % 2 ? 1 : -1;
    const pulse = Math.sin((beat % 1) * Math.PI);
    glow.opacity = 0.028 + 0.057 * pulse;
    size.set(0.163, 0.116, 0.155).multiplyScalar(1 + 0.83 * pulse);
    let count = 0;
    for (const car of cars) {
      if (car.variant !== 12 || !car.chasing || car.hidden || car.id === liftedCar) continue;
      carPose.position.set(car.x, 0.014 + (car.height ?? 0), car.z);
      carPose.rotation.set(car.pitch ?? 0, car.yaw, 0, 'YXZ');
      carPose.updateMatrix();
      // Match the police lightbar in service-cars.js, including ramp pitch.
      flash.makeTranslation(side * 0.139, 0.664, 0.217).premultiply(carPose.matrix);
      lens.setMatrixAt(count, flash);
      for (let i = 0; i < layers; i++)
        halo.setMatrixAt(count * layers + i, flash.scale(i ? shrink : size));
      count++;
    }
    lens.count = count;
    halo.count = count * layers;
    lens.visible = halo.visible = count > 0;
    if (count) lens.instanceMatrix.needsUpdate = halo.instanceMatrix.needsUpdate = true;
  }
  return { show, materials: [light, glow] };
}
