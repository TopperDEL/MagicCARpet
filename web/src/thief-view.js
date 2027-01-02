import * as T from 'three';

const ink = 0x141727, navy = 0x273049, white = 0xfff9e9, red = 0xf03936, gold = 0xffc328;
const blue = 0x156adc, skin = 0xffbb87, leather = 0x874325, canvas = 0xdf9c50;
const sides = [-1, 1];

// Match the eight-point badge on the police station.
function badge(g, box, x, y, z, size) {
  box(g, gold, x, y, z, size, size, 0.01);
  box(g, gold, x, y, z + 0.002, size, size, 0.01).rotation.z = Math.PI / 4;
  box(g, blue, x, y, z + 0.008, size * 0.44, size * 0.44, 0.008, 0.003);
}

function face(g, { box, leaves, round }, officer) {
  leaves(g, skin, 0, 0, 0, 0.412, 0.37, 0.383, 2);
  if (officer) {
    leaves(g, 0x673c33, 0, 0.003, -0.07, 0.414, 0.323, 0.29, 1);
    round(g, navy, 0, 0.12, 0, 0.205, 0.084, 1.06, 18);
    round(g, blue, 0, 0.19, 0.015, 0.238, 0.082, 0.95, 18);
    leaves(g, ink, 0, 0.091, 0.145, 0.383, 0.045, 0.219, 1);
    round(g, navy, 0, 0.231, 0.015, 0.043, 0.018);
    badge(g, box, 0, 0.174, 0.249, 0.071);
  } else {
    round(g, ink, 0, 0.019, 0, 0.207, 0.064, 1, 18).scale.z = 0.195;
    leaves(g, red, -0.02, 0.128, -0.012, 0.444, 0.257, 0.414, 2);
    leaves(g, 0xd42837, -0.023, 0.248, -0.018, 0.085, 0.047, 0.089, 1);
    round(g, 0xd42837, 0, 0.112, 0, 0.229, 0.073, 0.976, 20).scale.z = 0.218;
    box(g, white, -0.119, 0.111, 0.188, 0.041, 0.045, 0.01).rotation.y = -0.576;
  }
  for (const s of sides) {
    leaves(g, skin, s * 0.197, -0.034, 0, 0.083, 0.111, 0.079, 1);
    const x = s * 0.079;
    // The mask wraps around the cheeks, with a raised rim around each eye.
    if (!officer) leaves(g, ink, x, 0.014, 0.155, 0.235, 0.171, 0.099, 2).rotation.z = s * 0.174;
    const z = officer ? 0.169 : 0.198;
    leaves(g, white, x, 0.013, z, 0.107, 0.113, 0.046, 1);
    leaves(g, ink, x * 0.91, 0.015, z + 0.018, 0.065, 0.076, 0.039, 1);
    leaves(g, 0xffffff, x * 0.91 - 0.011, 0.031, z + 0.035, 0.021, 0.023, 0.013);
  }
  leaves(g, 0xf68963, 0, -0.046, 0.19, 0.085, 0.068, 0.076, 1);
  // A crooked little grin.
  box(g, leather, 0.012, -0.1, 0.157, 0.076, 0.017, 0.013, 0.006).rotation.z = 0.06;
  box(g, leather, 0.057, -0.09, 0.155, 0.034, 0.015, 0.013, 0.006).rotation.z = 0.83;
}

function jacket(g, { box, round, leaves }, officer) {
  leaves(g, navy, 0, 0.032, 0, 0.285, 0.162, 0.217, 1);
  for (let i = 0; i < 5; i++)
    round(g, officer ? blue : i % 2 ? navy : white, 0, 0.106 + 0.04 * i, 0, 0.144 - i * 0.004,
      0.04, 0.975).scale.z = 0.108;
  round(g, ink, 0, 0.074, 0, 0.15, 0.041).scale.z = 0.117;
  box(g, gold, 0, 0.074, 0.119, 0.058, 0.036, 0.018, 0.007);
  if (officer) {
    badge(g, box, -0.068, 0.216, 0.098, 0.041);
    box(g, navy, 0, 0.206, 0.111, 0.033, 0.124, 0.016);
    box(g, 0xd7e936, 0, 0.193, -0.105, 0.203, 0.036, 0.037);
  } else {
    box(g, leather, 0, 0.18, 0.109, 0.037, 0.271, 0.019, 0.008).rotation.z = -0.675;
    box(g, leather, 0.091, 0.256, 0, 0.042, 0.044, 0.231, 0.016);
  }
}

function sack(g, { box, round, leaves }, full) {
  if (full) {
    leaves(g, canvas, 0, -0.005, -0.177, 0.439, 0.393, 0.39, 2);
    round(g, leather, 0, 0.158, -0.191, 0.134, 0.035, 0.9);
    round(g, canvas, 0, 0.193, -0.191, 0.106, 0.051, 1.3);
    for (const i of [-1, 0, 1]) {
      const coin = round(g, gold, i * 0.069, 0.234 - Math.abs(i) * 0.011, -0.181, 0.062, 0.034);
      coin.rotation.set(1.34, 0, i * 0.48);
    }
    box(g, 0xffdf77, 0, 0.231, -0.211, 0.043, 0.043, 0.012).rotation.z = Math.PI / 4;
    box(g, leather, 0, 0, -0.366, 0.101, 0.101, 0.016, 0.008).rotation.z = 0.34;
    for (const s of sides) box(g, white, 0, 0, -0.376, 0.017, 0.079, 0.009).rotation.z = s * 0.785;
  } else {
    // Folded cloth droops against the back until the bag fills up.
    leaves(g, canvas, 0, -0.115, -0.058, 0.228, 0.306, 0.105, 1).rotation.z = -0.18;
    leaves(g, canvas, -0.035, -0.192, -0.073, 0.249, 0.136, 0.117, 1).rotation.z = -0.22;
    round(g, leather, 0.022, -0.017, -0.052, 0.067, 0.029).scale.z = 0.049;
    round(g, canvas, 0.022, 0.015, -0.052, 0.057, 0.05, 1.5).scale.z = 0.053;
  }
}

function figure(root, batch, parts, officer) {
  const { group, round, leaves, box } = parts;
  function bake(draw) {
    const g = new T.Group();
    draw(g, parts, officer);
    return batch(g);
  }
  // Both sides use one draw per moving part. The head turns independently
  // so a thief can look over a shoulder without changing course.
  function limbs(parent, draw, count = 2) {
    const { geometry, material } = bake(draw);
    const mesh = new T.InstancedMesh(geometry, material, count);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    parent.add(mesh);
    return mesh;
  }
  const body = group(root, 0, 0, 0), head = bake(face);
  head.name = 'head';
  head.position.set(0, 0.439, 0.012);
  body.add(head, bake(jacket));
  const bags = [];
  if (!officer) {
    for (const full of [false, true]) {
      const bag = bake(g => sack(g, parts, full));
      bag.name = full ? 'full-sack' : 'empty-sack';
      bag.position.set(0.054, 0.282, -0.102);
      body.add(bag);
      bags.push(bag);
    }
  }
  const sleeves = limbs(body, g => {
    leaves(g, officer ? blue : white, 0, -0.048, 0, 0.11, 0.181, 0.112, 1);
    round(g, officer ? 0xd7e936 : navy, 0, -0.056, 0, 0.056, 0.039);
    box(g, officer ? blue : navy, 0, -0.118, 0.043, 0.092, 0.096, 0.152, 0.041);
    leaves(g, officer ? skin : ink, 0, -0.115, 0.134, 0.113, 0.12, 0.119, 1);
    leaves(g, officer ? skin : ink, 0, -0.077, 0.108, 0.072, 0.078, 0.074);
  });
  const legs = limbs(root, g => leaves(g, navy, 0, -0.06, 0, 0.12, 0.198, 0.121, 1), 4);
  const boots = limbs(root, g => {
    box(g, ink, 0, 0, 0.046, 0.13, 0.095, 0.212, 0.045);
    box(g, 0x40344a, 0, -0.037, 0.046, 0.133, 0.034, 0.216, 0.015);
  });

  sleeves.name = 'arms';
  boots.name = 'boots';
  const part = new T.Object3D();
  function place(mesh, i, x, y, z, pitch, roll) {
    part.position.set(x, y, z);
    part.rotation.set(pitch, 0, roll);
    part.updateMatrix();
    mesh.setMatrixAt(i, part.matrix);
    if (i === mesh.count - 1) mesh.instanceMatrix.needsUpdate = true;
  }
  return actor => {
    const { phase, full, moving, chased, time: t = 0, distance = 0 } = actor;
    const caught = phase === 'caught', hiding = phase === 'hide';
    const sprint = officer || full || chased;
    const beat = distance * Math.PI * 2 / (sprint ? 0.63 : 0.48);
    const swing = moving ? Math.sin(beat) : 0;
    const bob = moving ? 0.027 * swing ** 2 : 0.006 * Math.sin(5.3 * t);
    const hip = (hiding ? 0.172 : sprint ? 0.233 : 0.21) + bob;
    body.position.set(hiding ? 0.057 * Math.sin(t * 3.2) : 0, hip, 0);
    body.rotation.set(moving ? (sprint ? 0.276 : 0.18) : 0.05, -0.18 * swing, 0.073 * swing);
    const peek = Math.tanh(2.4 * Math.sin(3.4 * t));
    const glance = chased ? -1.36 * Math.max(0, Math.sin(t * 2.92)) ** 6 : 0.16 * Math.sin(t * 3);
    head.rotation.set(-body.rotation.x - 0.31, hiding ? 0.91 * peek : glance, -0.09 * peek);
    for (let i = 0; i < bags.length; i++) {
      bags[i].visible = i === (full ? 1 : 0);
      bags[i].rotation.set(-0.15 + bob * 4, -0.13 * swing, -0.15 * swing);
    }
    for (let i = 0; i < 2; i++) {
      const s = sides[i];
      const lift = moving ? Math.max(0, -s * Math.cos(beat)) ** 2 : 0;
      const stride = s * swing * (sprint ? 0.132 : 0.098);
      // Solve a two-link leg from hip to ankle. The support foot stays on
      // the ground while the opposite knee lifts towards the chest.
      const tilt = 1.46 * stride + 0.17 * lift;
      const sole = 0.054 * Math.cos(tilt) + (tilt > 0 ? 0.154 : -0.062) * Math.sin(tilt);
      const rise = sole + lift * (sprint ? 0.087 : 0.054);
      const dy = hip - rise, reach = Math.hypot(dy, stride);
      const flex = Math.acos(Math.min(1, reach / 0.24));
      const angle = Math.atan2(stride, dy);
      place(legs, i, s * 0.079, hip, 0, angle - flex, 0);
      place(legs, i + 2, s * 0.079, rise, -stride, angle + flex - Math.PI, 0);
      place(boots, i, s * 0.079, rise, -stride, tilt, 0);
      place(sleeves, i, s * 0.148, 0.227, 0, caught ? -1.02 : hiding ? -0.91 : -s * swing * 0.88,
        s * (caught ? 2.12 : 0.25));
    }
  };
}

export function thiefView(world, batch, parts) {
  function person(officer) {
    const root = new T.Group();
    root.name = officer ? 'officer' : 'thief';
    root.visible = false;
    world.add(root);
    let pose;
    return actor => {
      root.visible = !!actor && actor.phase !== 'inside' && actor.scale !== 0;
      if (!root.visible) return;
      pose ??= figure(root, batch, parts, officer);
      root.position.set(actor.x, actor.y ?? 0, actor.z);
      root.rotation.y = actor.yaw ?? 0;
      root.scale.setScalar(actor.scale ?? 1);
      pose(actor);
    };
  }
  const suspect = person(false), officer = person(true);
  // Every mesh uses the existing batched paint registered for room depth.
  return {
    show(thief, cop) {
      suspect(thief);
      officer(cop);
    },
    materials: [],
  };
}
