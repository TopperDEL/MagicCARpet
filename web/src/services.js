import { seasonAt, SUMMER_TIME } from './seasons.js';
import { sizeOf } from './scale.js';
import { heightAt } from './terrain.js';
import { Neighbourhood, successDuration } from './needs.js';
import { distance, nearest, radius, roadWidth } from './map.js';
import { accumulate, streetEvents, StreetTracks } from './street-events.js';

import { Crime } from './crime.js';
import { CargoDeliveries } from './cargo-deliveries.js';
import { buildHeight } from './build-site.js';
import { CARGO_REACH } from './logistics.js';
import { ServiceFleet, buildJob, firstServiceCar, isBuilder, services } from './service-fleet.js';
export { buildJob, firstServiceCar, isBuilder, services, stationFor, depotForCar, isServiceCar } from './service-fleet.js';

const onLane = car => !car.hidden && car.ferry == null && car.parking == null;
function serves(variant, job) {
  return job === buildJob ? isBuilder(variant) : variant === firstServiceCar + job;
}

// A stop works in either direction. On a multi-lane road watch a narrow
// cross-section at the closest point, not the entire area around the toy.
export function access(town, item) {
  const { at, d, edge, a, b } = nearest(town, item, true);
  if (!edge) return null;
  const half = roadWidth(edge) / 2;
  if (d > half + radius(item.type) + 1.8) return null;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const x = (b.x - a.x) / length, z = (b.z - a.z) / length;
  const near = (car) => {
    if (!onLane(car) || Math.abs(car.height ?? 0) > 0.15) return false;
    const dx = car.x - at.x, dz = car.z - at.z;
    return Math.abs(dx * x + dz * z) < 0.85 && Math.abs(dx * z - dz * x) <= half;
  };
  near.at = at;
  near.edge = edge;
  return near;
}

// Requests live only in the running simulation. The only permanent change
// is a delivered floor on a construction site.
export class Services {
  constructor({ saveConstruction = () => {}, roadCrew = true, spontaneous = true, random = Math.random } = {}) {
    this.roadCrew = roadCrew;
    this.spontaneous = spontaneous;
    this.random = random;
    this.saveConstruction = saveConstruction;
    this.setPackFilter();
    this.clear();
  }

  // Apply on the next sync, including after loading a city.
  setPackFilter(enabled = () => true) {
    this.seasonsEnabled = enabled('winter');
    this.available = services.map((_, variant) => {
      if (variant === buildJob) return enabled('construction');
      if (variant >= 9) return enabled('ice-cream');
      if (variant >= 6) return enabled('road-crew');
      return enabled('city-services');
    });
  }

  // Only the calendar pauses when the pack is off. Construction, breakdowns
  // and trips to the depot still run on the full simulation clock.
  seasonTime(elapsed = this.elapsed) {
    return this.seasonsEnabled ? elapsed - this.summerSeconds : SUMMER_TIME;
  }

  clear() {
    if (this.crime?.scene) this.crime.stop();
    this.crime = new Crime(this.random);
    this.cancelTrips();
    this.elapsed = this.summerSeconds = this.retry = 0;
    this.streetEvents = [];
    this.tracks = new StreetTracks();
    this.stops = new Map();
    this.depots = [];
    this.fleet = new ServiceFleet();
    this.cargo = this.layout = null;
    this.sites = new Map();
    this.buildAfter = new Map();
    this.returns = new Map();
    this.neighbourhood = new Neighbourhood(this.random);
    this.completed = 0;
  }

  cancelTrips() {
    if (!this.traffic) return;
    for (const job of this.stops.values()) {
      if (job.driver != null) this.traffic.target(job.driver, null);
      job.driver = null;
    }
    for (const id of this.returns.keys()) this.traffic.target(id, null);
    this.traffic = null;
  }

  sync(town, traffic) {
    // A changed street can make a previously valid turn impossible. Match
    // requests to the new scenery, then plan again from the current poses.
    this.cancelTrips();
    this.retry = 0;
    const old = this.stops;
    this.stops = new Map();
    this.depots = [];
    this.sites = new Map();
    for (const item of town.items) {
      if (item.type !== 'depot' || !this.available[item.variant]) continue;
      const near = access(town, item);
      if (!near && item.variant !== buildJob) continue;
      const depot = { variant: item.variant, near, at: near?.at, item, y: heightAt(town, item) };
      if (item.variant === buildJob) {
        this.sites.set(item.id, item);
        if (item.supply && !(item.level >= 3)) {
          // A load already unloaded onto a truck survives unrelated edits.
          const job = old.get('build:' + item.id);
          const handoff = job?.handoff && !job.served && !distance(item.supply, job.site.supply) && !distance(item, job.site)
            ? job.handoff : null;
          depot.pickup = (handoff && this.pickup(town, handoff, depot, traffic)) ||
            this.pickup(town, item.supply, depot, traffic);
          if (job && depot.pickup?.item !== handoff) delete job.handoff;
        }
      }
      this.depots.push(depot);
    }
    this.cargo = this.available[buildJob] && this.depots.some(d => d.item.supply && !(d.item.level >= 3))
      ? new CargoDeliveries(town) : null;
    if (traffic) this.cargo?.step(traffic);
    this.layout = town;
    for (const id of this.buildAfter.keys()) if (!this.sites.has(id)) this.buildAfter.delete(id);
    this.syncFleet(traffic);
    this.crime.sync(town, traffic, this.spontaneous && this.available[1]);
    const cars = traffic?.cars ?? [];
    for (const [id, trip] of this.returns) {
      const depot = this.fleet.home(id);
      if (!depot || !cars.some(c => c.id === id)) this.returns.delete(id);
      else Object.assign(trip, { depot, replan: true });
    }
    this.tracks.size = sizeOf(town);
    if (!this.seasonsEnabled) this.tracks.update(SUMMER_TIME, []);
    this.streetEvents = this.roadCrew && this.available[6] ? streetEvents(town, this.seasonsEnabled) : [];
    for (const job of this.streetEvents) {
      const previous = old.get(job.id);
      job.cooldown = previous?.cooldown ?? 0;
      job.amount = previous?.amount ?? 0;
      if (previous?.next != null) job.next = previous.next;
      job.car = previous?.car ?? null;
      if (job.car != null && !cars.some(c => c.id === job.car && serves(c.variant, job.variant))) {
        job.car = null;
        job.cooldown = 5;
      }
      this.stops.set(job.id, job);
    }
    if (this.spontaneous) {
      this.neighbourhood.sync(town, this.streetEvents, this.available);
      for (const place of this.neighbourhood.places) {
        const job = old.get(place.id);
        if (job && this.available[job.variant]) this.stops.set(place.id, Object.assign(job, place));
      }
    }
    for (const depot of this.depots) {
      if (depot.variant !== buildJob) continue;
      const job = old.get('build:' + depot.item.id);
      if (job && (job.served || !(depot.item.level >= 3))) {
        Object.assign(job, { site: depot.item, x: depot.item.x, z: depot.item.z, near: depot.near,
          at: depot.at, y: depot.y + buildHeight(depot.item.level) });
        this.stops.set(job.id, job);
      }
    }
  }

  pickup(town, item, depot, traffic) {
    const near = depot.near && access(town, item);
    if (!near || distance(near.at, depot.at) < 2 || !traffic?.connects?.(near, depot.at)) return;
    return { item, near, at: near.at };
  }

  syncFleet(traffic) {
    this.fleet.sync(this.depots, seasonAt(this.seasonTime()), traffic, this.elapsed, this.buildAfter);
    // Retiring a seasonal vehicle releases both the outbound job and
    // any loads assigned to its return journey.
    for (const id of this.returns.keys()) if (!this.fleet.home(id)) this.returns.delete(id);
    for (const job of this.stops.values()) {
      if (job.driver != null && !this.fleet.home(job.driver)) job.driver = null;
    }
  }

  request(place, variant) {
    if (!this.available[variant]) return;
    const job = { ...place, variant, driver: null, need: true, age: 0, lifetime: place.site ? Infinity : 34, served: false, servedFor: 0 };
    this.stops.set(job.id, job);
    this.retry = 0;
    return job;
  }

  // At most one truck per request and one request per truck. Work always
  // takes precedence over an optional trip home.
  assign(job, traffic, busy) {
    let best = Infinity, driver;
    for (const car of traffic.cars) {
      if (car.chasing || busy.has(car.id) || !serves(car.variant, job.variant)) continue;
      const home = this.fleet.home(car.id);
      if (!home || (job.site && home.item !== job.site)) continue;
      const cost = job.near(car) ? 0 : traffic.travelDistance(car.id, job.at ?? job);
      if (cost < best) {
        best = cost;
        driver = car.id;
      }
    }
    if (driver == null || (best > 0 && !traffic.target(driver, job.at ?? job))) return;
    this.returns.delete(driver);
    busy.add(driver);
    job.driver = driver;
    if (job.need && !job.site) job.lifetime = 90;
  }

  returnHome(car, variant, traffic) {
    const depot = this.fleet.home(car.id);
    if (!depot || !traffic.target(car.id, depot.at)) return;
    this.returns.set(car.id, { depot, variant, until: this.elapsed + 75, departed: !depot.near(car) });
  }

  stepReturns(traffic) {
    for (const [id, trip] of this.returns) {
      const car = traffic.cars.find(c => c.id === id);
      const { depot } = trip;
      const arrived = car && trip.departed && depot.near(car);
      if (car && !arrived && this.elapsed < trip.until) {
        if (!depot.near(car)) trip.departed = true;
        if (!trip.replan || !onLane(car)) continue;
        trip.replan = false;
        if (traffic.target(id, depot.at)) continue;
      }
      this.returns.delete(id);
      traffic.target(id, null);
      if (!arrived) continue;
      traffic.hold(id, 0.7);
      if (depot.variant === 6) this.completed++;
    }
  }

  serve(job, car, traffic) {
    if (job.driver != null) traffic.target(job.driver, null);
    job.driver = null;
    job.served = true;
    if (car) traffic.hold(car.id, 1.25);
    this.completed++;
    if (!job.site) return this.returnHome(car, job.variant, traffic);
    const site = job.site;
    site.level = (site.level ?? 0) + 1;
    const depot = this.depots.find(d => d.item === site);
    // A transfer supplies one truck. The next one must wait for another
    // train or ship, unlike a road leading straight to the stockpile.
    if (job.handoff) {
      depot.pickup = null;
      delete job.handoff;
    }
    this.buildAfter.set(site.id, this.elapsed + 6);
    this.fleet.wakeAt(this.elapsed + 1.25);
    job.y = heightAt(this.layout, site) + buildHeight(site.level);
    this.saveConstruction();
  }

  construction(traffic) {
    for (const depot of this.depots) {
      const { variant, item, near, at, y } = depot;
      if (variant !== buildJob || item.level >= 3 || this.buildAfter.get(item.id) > this.elapsed) continue;
      const id = 'build:' + item.id;
      if (!this.stops.has(id)) this.request({ ...item, id, near, at, site: item, y: y + buildHeight(item.level) }, buildJob);
    }
    if (!this.cargo) return;
    // A real unloading can finish one stage at one site, or hand the load
    // to a truck if the terminal is connected to the site by road.
    for (const { from, to } of this.cargo.step(traffic)) {
      for (const depot of this.depots) {
        const { item } = depot;
        if (!item.supply || distance(from, item.supply) > CARGO_REACH) continue;
        const job = this.stops.get('build:' + item.id);
        if (!job || job.served) continue;
        if (distance(to, item) <= CARGO_REACH) {
          this.serve(job, null, traffic);
        } else {
          if (depot.pickup) continue;
          depot.pickup = this.pickup(this.layout, to, depot, traffic);
          if (!depot.pickup) continue;
          job.handoff = to;
          this.syncFleet(traffic);
          this.retry = 0;
        }
        break;
      }
    }
  }

  step(dt, traffic) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    this.traffic = traffic;
    this.elapsed += dt;
    if (!this.seasonsEnabled) this.summerSeconds += dt;
    const seasonTime = this.seasonTime();
    if (this.fleet.due(traffic, seasonAt(seasonTime), this.elapsed)) this.syncFleet(traffic);
    if (this.seasonsEnabled) this.tracks.update(seasonTime, this.roadCrew && this.available[6] ? traffic.cars : []);
    this.crime.step(dt, this);
    this.stepReturns(traffic);
    const next = this.neighbourhood.step(dt, this.stops, traffic.cars, serves);
    if (next) this.request(next.place, next.variant);
    if (this.sites.size) this.construction(traffic);

    this.retry -= dt;
    const busy = this.retry <= 0 ? new Set(this.returns.keys()) : null;
    if (busy) for (const job of this.stops.values()) if (job.driver != null) busy.add(job.driver);
    for (const job of this.stops.values()) {
      if (job.need) {
        if (job.served) {
          if ((job.servedFor += dt) >= successDuration) this.stops.delete(job.id);
          continue;
        }
        job.age += dt;
        job.remaining = job.lifetime - job.age;
        if (job.remaining <= 0) {
          if (job.driver != null) traffic.target(job.driver, null);
          this.stops.delete(job.id);
          continue;
        }
        if (job.driver == null && busy) {
          for (const [id, trip] of this.returns) if (trip.depot.variant === job.variant) busy.delete(id);
          this.assign(job, traffic, busy);
        }
        const car = job.driver == null ? null : traffic.cars.find(c => c.id === job.driver);
        if (car && job.near(car)) this.serve(job, car, traffic);
        continue;
      }

      // Street maintenance can clear several stretches in a single sweep home.
      if (job.car != null) {
        if (!this.returns.has(job.car)) {
          job.car = null;
          job.cooldown = 5;
        }
        continue;
      }
      if (job.cooldown > 0) {
        job.cooldown -= dt;
        continue;
      }
      accumulate(job, dt, job.variant === 8 ? this.elapsed : seasonTime);
      if (!job.amount) {
        if (job.driver != null) traffic.target(job.driver, null);
        job.driver = null;
        continue;
      }
      if (job.driver == null && busy) this.assign(job, traffic, busy);
      const car = traffic.cars.find(c => this.fleet.home(c.id) && onLane(c) && serves(c.variant, job.variant) && job.near(c));
      if (!car) continue;
      if (job.driver != null) traffic.target(job.driver, null);
      job.driver = null;
      job.car = car.id;
      job.amount = 0;
      if (this.returns.has(car.id)) continue;
      // A closer job can lie on the planned route. Release the old
      // assignment before setting a new goal for this same vehicle.
      const other = this.streetEvents.find(j => j.driver === car.id);
      if (other) {
        other.driver = null;
        traffic.target(car.id, null);
      }
      if (job.variant === 8) traffic.hold(car.id, 1.25);
      this.returnHome(car, job.variant, traffic);
      if (!this.returns.has(car.id)) this.completed++;
    }
    if (this.retry <= 0) this.retry = 0.75;
  }
}
