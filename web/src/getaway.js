import { LANE_WIDTH, profile } from './map.js';

// Runtime-only vehicle. Slots 26–29 belong to the music cars.
export const GETAWAY = 30;

// Prefer sharp turns, but leave a way back to the hideout.
export function escapeTurn(road, draw, reachable) {
  const options = reachable ? road.next.filter(r => reachable.has(r)) : road.next;
  const through = options.filter(r => r.next.length);
  const exits = through.length ? through : options.length ? options : road.next;
  const bends = exits.filter(r => road.dx * r.dx + road.dz * r.dz < 0.75);
  if (bends.length && draw < 0.8) return bends[Math.floor(draw * bends.length / 0.8)];
  const choice = bends.length ? (draw - 0.8) / 0.2 : draw;
  return exits[Math.floor(choice * exits.length)];
}

const along = (p, q, road) => (q.x - p.x) * road.dx + (q.z - p.z) * road.dz;
const across = (p, q, road) => (q.z - p.z) * road.dx - (q.x - p.x) * road.dz;

// Splice a real, arc-length sampled lane change into the uncommitted
// straight. Keep all junction decisions, stop lines and grades downstream.
function changeLane(driver, offset, length, leaders) {
  const { path } = driver, p = driver.occupied[1], r = p.road;
  const tail = path.samples.slice(1);
  path.samples = [{ x: p.x, z: p.z, dx: r.dx, dz: r.dz, road: r, s: path.at }];
  const ramp = Math.min(length / 2, 1.7);
  const count = Math.ceil(length * 6);
  for (let i = 1; i <= count; i++) {
    const x = length * i / count;
    const t = Math.min(1, x / ramp, (length - x) / ramp);
    const y = offset * t * t * (3 - 2 * t);
    const slope = offset * 6 * t * (1 - t) / ramp * (x > length / 2 ? -1 : 1);
    const k = Math.hypot(1, slope);
    path.append({
      x: p.x + x * r.dx - y * r.dz,
      z: p.z + x * r.dz + y * r.dx,
    }, (r.dx - slope * r.dz) / k, (r.dz + slope * r.dx) / k, r);
  }
  const merge = path.samples.at(-1), end = merge.s, extra = end - path.at - length;
  path.limit += extra;
  for (const sample of tail) {
    sample.s += extra;
    path.samples.push(sample);
  }
  for (const signal of path.signals) {
    signal.s += extra;
    signal.mark += extra;
  }
  driver.pass = { end, leaders, lane: r, merge };
  for (const car of leaders) car.yieldTo = driver;
}

// Leave a gap for the returning vehicle, even if a slow truck accelerates
// during the pass. A deleted or relocated overtaker immediately frees it.
export function yieldSpeed(driver) {
  const pass = driver.yieldTo.pass;
  if (!pass?.leaders.includes(driver)) {
    driver.yieldTo = null;
    return Infinity;
  }
  const left = along(driver.pose, pass.merge, pass.lane) - 3.3;
  return Math.min(1.05, Math.max(0, 3 * left));
}

// Both a getaway and a responding patrol may pull out. Check the entire
// pass including the return gap and the distance oncoming traffic can
// cover. Single-lane two-way streets can briefly lend the opposing lane.
export function manoeuvre(driver, traffic) {
  const { path } = driver, p = driver.occupied[1], r = p.road;
  if ((path.getaway && path.route?.edge === p.edge) || p.uTurn || r.edge.structure || r.port != null || r.departure != null ||
      !path.samples[1] || path.samples[1].road !== r ||
      Math.abs(across(r.start, p, r)) > 1e-5 || p.dx * r.dx + p.dz * r.dz < 0.99999) return;
  const room = Math.min(path.samples[1].s - path.at - 0.2, r.length - along(r.start, p, r) - r.to.clearance);
  if (room < 3 || (driver.checkAt ?? 0) > traffic.ticks) return;
  driver.checkAt = traffic.ticks + 5;
  const nearby = [];
  let ahead = Infinity;
  for (const other of traffic.drivers) {
    if (other === driver || other.pose.ferry != null || other.pose.parking != null) continue;
    const q = other.occupied[1], x = along(p, q, r), y = across(p, q, r);
    if (x < -6 || x > 32 || Math.abs(y) > 2 || Math.abs(q.grade?.height ?? 0) >= 1) continue;
    nearby.push({ other, x, y });
    if (x > 0 && Math.abs(y) < 0.5) ahead = Math.min(x, ahead);
  }
  const passing = ahead <= 4.2;
  if (passing && (ahead < 2.3 || room < ahead + 3.65)) return;
  if (!passing && (!path.getaway || path.route)) return;
  // Break up consecutive feints with unequal stretches of straight driving.
  const length = passing ? Math.min(room, ahead + 4.65) : Math.min(room, 4.2 + 0.75 * Math.sin(path.at));
  if (traffic.rail.crossings.some(c => Math.abs(across(p, c, r)) < c.half + 1 &&
      along(p, c, r) > -2.5 && along(p, c, r) < length + 2.5)) return;

  const choices = [];
  if (r.lane > 0) choices.push(-LANE_WIDTH);
  if (r.lane + 1 < r.count) choices.push(LANE_WIDTH);
  if (!choices.length && profile(r.edge).direction === 'both') choices.push(-LANE_WIDTH);
  if (choices.length === 2 && Math.sin(path.at) > 0) choices.reverse();
  for (const offset of choices) {
    const leaders = [];
    const conflict = nearby.some(({ other, x, y }) => {
      if (Math.abs(y) >= 0.65 && Math.abs(y - offset) >= 0.72 && !other.pass) return false;
      const q = other.occupied[1], alignment = q.dx * r.dx + q.dz * r.dz;
      if (alignment < 0.9 || other.pass) {
        const approach = Math.max(0, -alignment) * other.cruise * (0.6 + length / 3.8);
        return x > -1.65 && x < length + 3.2 + approach;
      }
      // A faster suspect pulling away past the same obstacle leaves
      // room for the patrol to follow as soon as the first pass ends.
      if (passing && driver.pose.chasing && other.path.getaway && other.speed > 3 &&
          x > ahead + 1.6 && Math.abs(y) < 0.1) return false;
      if (x < -2.1 || x > length + 1.8 || (x < -1.35 && Math.abs(y) < 0.1)) return false;
      if (passing && x >= 2.3 && x < length - 3.35 && Math.abs(y) < 0.1 &&
          !other.pose.chasing && !other.path.getaway && !other.yieldTo) {
        leaders.push(other);
        return false;
      }
      return true;
    });
    if (!conflict && (!passing || leaders.length)) {
      changeLane(driver, offset, length, leaders);
      return;
    }
  }
  // Even with no space for a lane change, dart around within the lane.
  if (!passing && ahead > length + 2 && !nearby.some(({ x }) => x > -2 && x < length + 6)) {
    driver.swing = -(driver.swing || 1);
    changeLane(driver, 0.24 * driver.swing, length, []);
  }
}
