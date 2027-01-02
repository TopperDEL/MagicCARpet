const sides = [-1, 1], cream = 0xfff4da, stone = 0xe7d2ab, gold = 0xffbd25, brass = 0xd8871b,
  navy = 0x203754, sky = 0x63c7dd, slate = 0x507495, steel = 0xaccadb, teal = 0x138b8d;

// A large tilted gold coin reads from the front and from the tabletop view.
function emblem(g, { group, round, box }) {
  const coin = group(g, 0, 1.75, 0.796);
  coin.rotation.x = -0.55;
  for (const [paint, z, radius, depth] of [
    [brass, 0, 0.358, 0.118], [0xffdf55, 0.06, 0.351, 0.033], [gold, 0.078, 0.293, 0.019],
  ]) round(coin, paint, 0, 0, z, radius, depth, 1, 24).rotation.x = Math.PI / 2;
  // The five tips meet a raised pentagon without overlapping faces.
  const star = 0xffef86;
  round(coin, star, 0, 0, 0.097, 0.091, 0.04, 1, 5).rotation.set(-Math.PI / 2, Math.PI / 5, 0);
  for (let i = 0; i < 5; i++) {
    const point = group(coin, 0, 0, 0.095);
    point.rotation.z = i * 2 * Math.PI / 5;
    const tip = round(point, star, 0, 0.126, 0, 0.061, 0.035, 1, 3);
    tip.rotation.x = -Math.PI / 2;
    tip.scale.z = 0.108;
  }
  for (const s of sides)
    box(coin, cream, -0.224, 0.221, 0.102, 0.024, 0.154, 0.026).rotation.z = s * Math.PI / 4;
}

function vault(g, { box, round }) {
  box(g, cream, 0, 0.618, 0.606, 0.802, 0.978, 0.114, 0.048);
  box(g, navy, 0, 0.595, 0.649, 0.712, 0.914, 0.082, 0.041);
  for (const [paint, z, radius] of [
    [steel, 0.696, 0.331], [slate, 0.734, 0.272], [navy, 0.77, 0.198], [steel, 0.805, 0.151],
  ]) round(g, paint, 0, 0.596, z, radius, 0.052, 1, 20).rotation.x = Math.PI / 2;
  for (let i = 0; i < 3; i++)
    box(g, gold, 0, 0.596, 0.845, 0.441, 0.034, 0.034).rotation.z = i * Math.PI / 3;
  round(g, brass, 0, 0.596, 0.868, 0.072, 0.047).rotation.x = Math.PI / 2;
  for (const s of sides) box(g, steel, -0.322, 0.596 + s * 0.218, 0.703, 0.106, 0.117, 0.089, 0.024);
}

export function bank(g, variant, kit) {
  const { box, round, group } = kit;
  box(g, slate, 0, 0.043, 0, 1.873, 0.086, 1.64, 0.041);
  box(g, stone, 0, 0.114, 0, 1.838, 0.078, 1.606);
  box(g, cream, 0, 0.655, -0.062, 1.76, 1.072, 1.31);
  box(g, cream, 0, 0.033, 0.956, 1.015, 0.066, 0.346, 0.03);
  box(g, stone, 0, 0.098, 0.876, 0.882, 0.073, 0.294, 0.027);
  vault(g, kit);
  for (const s of sides) {
    box(g, navy, s * 0.635, 0.645, 0.589, 0.437, 0.909, 0.08);
    box(g, sky, s * 0.635, 0.645, 0.63, 0.288, 0.761, 0.023).userData.window = true;
    for (const x of [0.488, 0.796]) {
      round(g, cream, s * x, 0.652, 0.738, 0.088, 0.869, 0.87, 10);
      for (const y of [0.19, 1.102]) {
        box(g, stone, s * x, y, 0.738, 0.217, 0.103, 0.219, 0.023);
        round(g, gold, s * x, y < 0.5 ? 0.26 : 1.029, 0.738, 0.102, 0.04, 1, 10);
      }
    }
    const flank = group(g, s * 0.871, 0.664, -0.061);
    flank.rotation.y = s * Math.PI / 2;
    for (const x of [-0.367, 0, 0.367]) {
      box(flank, navy, x, 0, 0, 0.298, 0.697, 0.075, 0.033);
      box(flank, sky, x, 0, 0.037, 0.218, 0.582, 0.028).userData.window = true;
      box(flank, cream, x, 0.118, 0.059, 0.241, 0.04, 0.031);
      box(flank, stone, x, -0.35, 0.044, 0.33, 0.062, 0.152);
    }
  }
  // A pair of lit windows and a secure service door at the back.
  for (const s of sides) {
    box(g, navy, s * 0.531, 0.67, -0.721, 0.365, 0.59, 0.046, 0.02);
    box(g, sky, s * 0.531, 0.67, -0.742, 0.292, 0.525, 0.024).userData.window = true;
    box(g, cream, s * 0.531, 0.67, -0.762, 0.032, 0.531, 0.024);
    box(g, stone, s * 0.531, 0.367, -0.754, 0.43, 0.065, 0.149);
  }
  box(g, navy, 0, 0.528, -0.729, 0.506, 0.792, 0.071);
  box(g, teal, 0, 0.502, -0.766, 0.421, 0.728, 0.032);
  box(g, brass, 0.128, 0.515, -0.793, 0.082, 0.031, 0.046);
  box(g, slate, 0, 0.048, -0.873, 0.605, 0.096, 0.213, 0.032);
  // Triangular pediment with a copper-green pitched roof.
  box(g, navy, 0, 1.214, 0.017, 1.902, 0.165, 1.618);
  box(g, gold, 0, 1.289, 0.017, 1.913, 0.042, 1.629);
  const gable = round(g, cream, 0, 1.447, 0.005, 1.056, 1.54, 1, 3);
  gable.rotation.x = -Math.PI / 2;
  gable.scale.z = 0.316;
  for (const s of sides) {
    const slope = group(g, s * 0.472, 1.535, 0);
    slope.rotation.z = -s * 0.466;
    box(slope, teal, 0, 0, 0, 1.09, 0.103, 1.596, 0.038);
    for (const x of [-0.348, 0, 0.348]) box(slope, 0x24ada3, x, 0.054, 0, 0.038, 0.044, 1.571);
  }
  box(g, navy, 0, 1.782, 0, 0.12, 0.109, 1.617, 0.039);
  emblem(g, kit);
}
