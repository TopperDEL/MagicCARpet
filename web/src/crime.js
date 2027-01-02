import { distance, point, project, radius } from './map.js';
import { Burglary, face, run } from './burglar.js';
import { thiefPath } from './thief-path.js';
import { Robbery, spawnGetaway } from './robbery.js';

const screens = new Set(['house', 'shop', 'neighbourhood', 'bank', 'barn', 'windmill', 'depot', 'tree',
  'stall', 'ride', 'airport', 'parking', 'construction']);
const visible = actor => !actor.hidden && actor.ferry == null && actor.parking == null && actor.phase !== 'inside';

// A patrol sees ahead and out of both side windows. Nearby movement can
// also catch its attention in the mirrors. Buildings, trees and hills mask
// the view, as do tunnels and crossings on different levels.
export function canSee(town, patrol, target) {
  if (!visible(patrol) || !visible(target) || Math.abs((patrol.height ?? 0) - (target.height ?? 0)) > 0.6) return false;
  const d = distance(patrol, target);
  if (d > 7.5) return false;
  const ahead = (target.x - patrol.x) * Math.sin(patrol.yaw) + (target.z - patrol.z) * Math.cos(patrol.yaw);
  if (ahead < -2.35) return false;
  const blocked = (o, r) => distance(o, project(o, patrol, target)) < r;
  return !town.items.some(o => screens.has(o.type) && blocked(o, radius(o) * 0.79)) &&
    !town.terrain?.some(h => blocked(h, h.r));
}

// Scenes exist only while this town is running. One timer alternates the
// two stories, and one real police van can take a call away from dispatch.
export class Crime {
  constructor(random) {
    this.random = random;
    this.next = 'foot';
    this.delay = 20;
    this.initial = true;
    this.id = -1000000;
  }

  sync(town, traffic, enabled) {
    const scene = this.scene;
    if (scene && (!enabled || !scene.valid(town, this.walks) ||
        (scene.car && (traffic !== this.traffic || !traffic?.cars.includes(scene.car))))) this.stop();
    if (this.patrol && !traffic?.cars.includes(this.patrol)) {
      if (this.outcome) this.stop();
      else this.release();
    }
    this.town = town;
    this.traffic = traffic;
    this.enabled = enabled;
    this.scan = 0;
  }

  release() {
    if (!this.patrol) return;
    this.traffic.target(this.patrol.id, null);
    delete this.patrol.chasing;
    this.scene.release?.();
    this.patrol = null;
  }

  stop() {
    this.release();
    if (this.scene?.car) this.traffic.remove(this.scene.car.id);
    this.scene = this.walks = null;
    this.outcome = null;
    this.delay = 48 + this.random() * 34;
  }

  start() {
    for (const kind of [this.next, this.next === 'foot' ? 'car' : 'foot']) {
      if (kind === 'foot') {
        const route = thiefPath(this.town, this.random, this.inBounds);
        if (!route) continue;
        this.scene = new Burglary(this.town, route, this.random);
        this.next = 'car';
      } else {
        const spawn = spawnGetaway(this.town, this.traffic, this.id, this.random);
        if (!spawn) continue;
        this.id--;
        this.scene = new Robbery(this.town, this.traffic, spawn, this.random);
        this.next = 'foot';
      }
      this.scan = this.replan = 0;
      return;
    }
    this.delay = 8;
  }

  // Let a pursuit pre-empt a routine call. The unserved request stays in
  // the normal queue and can be picked up again or by another patrol.
  enlist(car, services) {
    this.patrol = car;
    this.traffic.target(car.id, null);
    services.returns.delete(car.id);
    for (const job of services.stops.values()) if (job.driver === car.id) job.driver = null;
    car.chasing = true;
    if (!this.scene.car) this.scene.thief.chased = true;
    this.lost = this.pursuing = this.replan = 0;
    this.lastRoad = null;
  }

  pursue(dt, services) {
    const s = this.scene, target = s.car ?? s.thief;
    if (s.exiting || target.scale < 0.9) return;
    const traffic = this.traffic;
    this.scan -= dt;
    this.replan -= dt;
    if (this.patrol) {
      this.pursuing += dt;
      this.lost += dt;
    }
    if (this.scan <= 0 && !s.officer) {
      this.scan = 0.15;
      let cop = this.patrol;
      if (!cop) {
        for (const car of traffic.cars) {
          if (car.variant !== 12 || !services.fleet.home(car.id) || !canSee(this.town, car, target)) continue;
          if (s.car && !Number.isFinite(traffic.travelDistance(car.id, target))) continue;
          if (!cop || distance(car, target) < distance(cop, target)) cop = car;
        }
        if (cop) this.enlist(cop, services);
      }
      if (!cop) return;
      if (canSee(this.town, cop, target)) {
        this.lost = 0;
        const road = s.driver?.occupied[1].road;
        if (s.car && traffic.turnAfter(cop, target)) this.replan = 0;
        if (!s.car && distance(cop, target) < 5 && !traffic.drivers.find(d => d.pose === cop)?.pass && s.dismount(cop)) {
          traffic.target(cop.id, null);
        } else if (this.replan <= 0 || road !== this.lastRoad) {
          // Follow the visible turn straight away. On a wide junction
          // the closest road to an outside lane can be the wrong exit.
          this.lastRoad = road;
          this.replan = 0.45;
          traffic.target(cop.id, road ? point(road.from.x + road.dx * road.length / 2,
            road.from.z + road.dz * road.length / 2) : target);
        }
      } else if (this.lost > 5) this.release();
    }
    if (!this.patrol) return;
    if (s.officer) {
      traffic.hold(this.patrol.id, 0.15);
      return s.follow(dt);
    }
    if (s.car && distance(this.patrol, target) < 5.2 && canSee(this.town, this.patrol, target)) {
      const alignment = Math.cos(this.patrol.yaw - target.yaw);
      if (alignment < -0.85) traffic.turnAfter(this.patrol, target);
      // Passing on the opposite side of the road isn't a capture.
      return !s.thief && this.pursuing >= 5 && alignment > 0.55 && distance(this.patrol, target) < 1.65 &&
        !s.driver.pass && !traffic.drivers.find(d => d.pose === this.patrol)?.pass &&
        !target.height && !this.patrol.height;
    }
  }

  // Retrace the officer's steps to the parked van. An arrested driver
  // gets out of the stopped roadster and boards the same van.
  returnToVan() {
    const s = this.scene, caught = this.outcome === 'caught';
    this.walks = [];
    this.fade = 0.35;
    if (s.officer) {
      const path = s.breadcrumbs.slice().reverse();
      this.walks.push({ actor: s.officer, path, wait: caught ? 0.9 : 0 });
      if (caught) {
        const first = point(s.officer.x, s.officer.z);
        this.walks.push({ actor: s.thief, path: [first, ...path], wait: 0.9 });
      }
    } else if (caught) {
      const { x, z, yaw } = s.car;
      s.prisoner = { x, z, yaw: yaw + Math.PI, full: true, distance: 0, time: 0, scale: 0 };
      this.walks.push({ actor: s.prisoner, path: [this.patrol], wait: 0 });
    }
    for (const { actor } of this.walks) {
      actor.moving = false;
      if (actor !== s.officer) actor.phase = 'caught';
    }
  }

  finish(dt) {
    const { car } = this.scene;
    if (car) this.traffic.hold(car.id, 0.15);
    if (this.patrol && (this.outcome === 'caught' || this.scene.officer)) this.traffic.hold(this.patrol.id, 0.15);
    if (this.walks.length) {
      for (let i = this.walks.length - 1; i >= 0; i--) {
        const walk = this.walks[i], { actor, path } = walk;
        actor.time += dt;
        actor.scale = Math.min(1, actor.scale + dt * 5, distance(actor, this.patrol) * 2.5);
        if ((walk.wait -= dt) > 0) continue;
        face(actor, path[0], dt);
        if (run(actor, path[0], (car ? 1.05 : 2.1) * dt)) path.shift();
        if (path.length) continue;
        actor.scale = 0;
        this.walks.splice(i, 1);
      }
      return;
    }
    this.fade -= dt;
    if (car) car.scale = Math.max(0, this.fade / 0.35);
    if (this.fade <= 0) this.stop();
  }

  step(dt, services) {
    if (!this.enabled || !this.traffic || !(dt > 0)) return;
    if (!this.scene) {
      if ((this.delay -= dt) > 0) return;
      if (this.initial) {
        this.initial = false;
        this.delay = 16 * this.random();
        if (this.delay > 0) return;
      }
      this.start();
      return;
    }
    const s = this.scene;
    if (this.outcome) return this.finish(dt);
    this.outcome = s.step(dt);
    if (!this.outcome && this.pursue(dt, services)) this.outcome = 'caught';
    if (this.outcome) {
      this.returnToVan();
      this.finish(0);
    }
  }
}
