import { face, run } from './burglar.js';
import { Dispatch, travelDistance } from './dispatch.js';
import { GETAWAY } from './getaway.js';
import { distance, nearest, roadWidth } from './map.js';
import { entrance, footways, isHome } from './thief-path.js';

const building = item => ['bank', 'shop', 'house', 'neighbourhood'].includes(item.type);

// Keep both runs on the ground, through the actual door. The bank also
// has a service door at the back, so it works on either side of the road.
function doorstep(town, item, clear) {
  let [inside, front] = entrance(item);
  const near = nearest(town, inside, true);
  if (!near.edge || near.edge.structure || near.d > roadWidth(near.edge) / 2 + 3.2) return;
  if (item.type === 'bank' && distance(front, near.at) >= near.d)
    [inside, front] = entrance({ ...item, yaw: (item.yaw ?? 0) + Math.PI });
  if (distance(front, near.at) < near.d && clear(inside, front, item) && clear(front, near.at))
    return { item, inside, front, near };
}

function accessible(door, car, clear) {
  return distance(door.front, car) < distance(door.inside, car) && clear(door.front, car);
}

// A chase needs a real way out. Ignore mandatory garage/ferry transfers,
// which would carry the car away before the robber could get out.
export function spawnGetaway(town, traffic, id, random) {
  if (traffic.cars.length >= 32 || !traffic.roads?.length) return;
  const { clear } = footways(town);
  const doors = town.items.filter(building).map(item => doorstep(town, item, clear)).filter(Boolean);
  if (!doors.length) return;
  doors.push(...doors.splice(0, Math.floor(random() * doors.length)));
  const rank = d => d.item.type === 'bank' ? 0 : isHome(d.item) ? 2 : 1;
  doors.sort((a, b) => rank(a) - rank(b));
  const dispatch = traffic.shuttles.ships.length || traffic.garages.lots.length
    ? new Dispatch(traffic.dispatch.graph, traffic.roads, [], []) : traffic.dispatch;
  for (const origin of doors.slice(0, 10)) {
    const { near, inside } = origin;
    if (!traffic.add({ id, variant: GETAWAY, ...near.at }, { item: inside, near })) continue;
    const driver = traffic.drivers.at(-1), { path, spawn } = driver;
    if (accessible(origin, driver.pose, clear)) {
      // Prefer a home over another shop. If there is only one building,
      // allow a round trip but never a dead end behind the departure point.
      const options = doors.filter(d => d !== origin).reverse().slice(0, 10);
      for (const hideout of [...options, origin]) {
        const plan = dispatch.plan(hideout.near.at);
        if (!plan) continue;
        if (!plan.steps.has(spawn)) {
          const direct = travelDistance(path, plan);
          if (!Number.isFinite(direct) || direct <= 3) continue;
        }
        const exits = new Set(plan.steps.keys());
        for (const r of traffic.roads) if (r.edge === plan.edge) exits.add(r);
        path.getaway.exits = exits;
        // Reconsider the junction preview already sampled during placement.
        path.setRoute(plan);
        path.setRoute(null);
        return { driver, origin, hideout, plan, clear };
      }
    }
    traffic.remove(id);
  }
}

export class Robbery {
  constructor(town, traffic, spawn, random) {
    Object.assign(this, spawn);
    this.town = town;
    this.car = this.driver.pose;
    this.traffic = traffic;
    this.bank = this.origin.item.type === 'bank' ? this.origin.item : null;
    this.time = 0;
    this.limit = 14 + random() * 6;
    this.retry = 0;
    this.car.scale = 0;
    this.onFoot(this.origin, false);
  }

  valid(town) {
    this.town = town;
    this.clear = footways(town).clear;
    for (const door of [this.hideout, this.runPath && !this.exiting && this.origin]) {
      if (!door) continue;
      const item = town.items.find(o => o.type === door.item.type && o.variant === door.item.variant &&
        o.yaw === door.item.yaw && !distance(o, door.item));
      if (!item || !this.clear(door.inside, door.front, item) || !this.clear(door.front, door.near.at)) return false;
      door.item = item;
    }
    return !this.runPath || accessible(this.exiting ? this.hideout : this.origin, this.car, this.clear);
  }

  onFoot({ inside, front }, exiting) {
    this.exiting = exiting;
    const start = exiting ? this.car : inside, end = exiting ? inside : this.car;
    this.runPath = [front, end];
    this.thief = { x: start.x, z: start.z, yaw: Math.atan2(front.x - start.x, front.z - start.z),
      time: 0, distance: 0, scale: 0, full: true, phase: 'back', moving: true };
    this.traffic.hold(this.car.id, 0.25);
  }

  sprint(dt) {
    this.traffic.hold(this.car.id, 0.25);
    const t = this.thief, to = this.runPath[0];
    t.time += dt;
    face(t, to, dt);
    const arrived = run(t, to, 2.45 * dt);
    t.scale = Math.min(1, t.distance * 2.5, distance(t, this.runPath.at(-1)) * 2.5);
    if (!arrived) return;
    this.runPath.shift();
    if (this.runPath.length) return;
    this.runPath = null;
    if (this.exiting) {
      t.phase = 'inside';
      t.moving = false;
      return 'escape';
    }
    this.thief = null;
  }

  step(dt) {
    this.time += dt;
    const { car, driver, plan, hideout } = this;
    car.scale = Math.min(1, this.time * 4);
    if (this.thief) return this.sprint(dt);
    // Keep making wild turns until it is time to head home. On a
    // one-way street the first chance to get out may be the only one.
    const p = driver.occupied[1];
    if (this.time < this.limit && plan.steps.has(p.road) && !car.atExit) return;
    driver.path.setRoute(plan);
    if (car.hidden || p.grade || car.parking != null || car.ferry != null) return;
    // Finish a pass instead of parking in the oncoming lane.
    const stranded = car.atExit || this.time >= 55;
    if (driver.pass && !stranded) return;
    const { at, a, b } = hideout.near;
    const along = ((car.x - at.x) * (b.x - a.x) + (car.z - at.z) * (b.z - a.z)) / distance(a, b);
    if (Math.abs(along) < 0.8 && distance(car, at) < roadWidth(plan.edge) / 2 + 0.8 &&
        accessible(hideout, car, this.clear)) return this.onFoot(hideout, true);
    // Even in a traffic jam the thieves need a real door to duck into.
    // After a long wait take the nearest unobstructed way out on foot.
    if (!stranded || this.time < this.retry) return;
    this.retry = this.time + 1;
    const nearby = this.town.items.filter(building)
      .sort((a, b) => distance(a, car) - distance(b, car));
    for (const item of nearby) {
      const door = doorstep(this.town, item, this.clear);
      if (!door || !accessible(door, car, this.clear)) continue;
      this.hideout = door;
      return this.onFoot(door, true);
    }
  }
}
