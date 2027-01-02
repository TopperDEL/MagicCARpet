import test from 'node:test';
import assert from 'node:assert/strict';
import { DirectionalLight, Group } from 'three';
import { blank, point, addPath, distance } from '../src/map.js';
import { Traffic } from '../src/traffic.js';
import { Services } from '../src/services.js';
import { landscape } from '../src/land.js';
import { GETAWAY, escapeTurn } from '../src/getaway.js';
import { canSee } from '../src/crime.js';
import { visibleTown } from '../src/pack-filter.js';

const house = { type: 'house', variant: 0, x: 5, z: 3.3, yaw: Math.PI };
const shop = { type: 'shop', variant: 0, x: 0, z: -3.2, yaw: 0 };
const bank = { type: 'bank', variant: 0, x: 2.7, z: -3.2, yaw: 0 };
function city(police = false) {
  const town = blank();
  addPath(town, [point(-14, 0), point(14, 0)]);
  if (police) town.items.push({ type: 'depot', variant: 1, id: town.serial++, x: -9, z: -2.95, yaw: 0 });
  town.items.push(bank, house, shop, { type: 'tree', variant: 0, x: -1.6, z: 2.6, yaw: 0 });
  return town;
}

function simulate(town, options = {}) {
  let seed = 56789;
  const services = new Services({ random: () => (seed = seed * 48271 % 2147483647) / 2147483647, ...options });
  const traffic = new Traffic(town, town.cars);
  services.sync(town, traffic);
  function run(seconds, until = () => false) {
    for (let i = 0; i < seconds * 60 && !until(); i++) {
      traffic.update(1 / 60);
      services.step(1 / 60, traffic);
    }
  }
  return { services, traffic, crime: services.crime, run };
}

test('the thief ducks into cover, enters a home, leaves with the loot and retraces the route to the start', () => {
  const town = { ...blank(), items: [house, shop] }, snapshot = structuredClone(town);
  const { services, traffic, crime, run } = simulate(town);
  run(19);
  assert.ok(!crime.scene);
  run(18, () => crime.scene);
  const { thief, route } = crime.scene;
  assert.ok(!thief.full && !thief.moving);
  assert.equal(route.home, house);
  assert.equal(distance(house, thief), 0);
  assert.equal(thief.scale, 0);
  run(15, () => thief.phase === 'hide');
  assert.equal(thief.phase, 'hide');
  assert.ok(route.points.some(p => p.hide && distance(p, thief) < 1e-6));
  const resting = { ...thief };
  services.step(0, traffic);
  services.sync(structuredClone(town), traffic);
  assert.deepEqual(crime.scene.thief, resting);
  run(18, () => thief.phase === 'inside');
  assert.equal(thief.phase, 'inside');
  assert.ok(!thief.full && distance(thief, shop) < 1e-6);
  run(2.5);
  assert.equal(thief.phase, 'inside');
  run(2, () => thief.phase === 'back');
  assert.ok(thief.full && thief.moving);
  run(20, () => crime.outcome);
  assert.equal(crime.outcome, 'escape');
  assert.ok(distance(house, thief) < 1e-6);
  run(0.1);
  assert.equal(thief.scale, 0);
  assert.deepEqual(traffic.cars, []);
  assert.deepEqual(town, snapshot);
});

test('the two incidents recur one at a time, require no placed getaway and leave the save untouched', () => {
  const town = city(), snapshot = structuredClone(town);
  const { crime, run, traffic } = simulate(town);
  for (const kind of ['foot', 'car', 'foot', 'car']) {
    run(83, () => crime.scene);
    const scene = crime.scene;
    assert.ok(scene);
    assert.equal(scene.car ? 'car' : 'foot', kind);
    if (scene.car) {
      assert.equal(scene.car.variant, GETAWAY);
      assert.equal(scene.bank, bank);
      assert.ok(scene.car.id < 0 && scene.thief.full);
      const at = point(scene.car.x, scene.car.z);
      run(0.35);
      assert.ok(scene.thief.distance > 0);
      assert.equal(distance(scene.car, at), 0);
      run(3);
      assert.ok(distance(scene.car, at) > 2 && !scene.thief);
    }
    assert.ok(!crime.patrol);
    run(45, () => !crime.scene);
    assert.ok(!crime.scene && crime.delay >= 48);
    assert.deepEqual(traffic.cars, []);
    run(46);
    assert.ok(!crime.scene);
  }
  assert.deepEqual(town, snapshot);
});

test('a patrol cannot see through a building, tree, hill, tunnel or bridge or out of a garage', () => {
  const town = blank(), car = { x: 0, z: 0, yaw: 0 }, suspect = point(0, 6);
  assert.ok(canSee(town, car, suspect));
  assert.ok(!canSee(town, car, point(0, -6)));
  assert.ok(!canSee(town, car, point(0, 12)));
  for (const obstacle of ['house', 'tree', 'bank']) {
    town.items = [{ type: obstacle, x: 0, z: 3 }];
    assert.ok(!canSee(town, car, suspect));
  }
  town.items = [];
  assert.ok(!canSee({ ...town, terrain: [{ x: 0, z: 3, r: 1 }] }, car, suspect));
  for (const state of [{ height: 1.4 }, { hidden: true }, { parking: 0 }, { ferry: 0 }, { phase: 'inside' }])
    assert.ok(!canSee(town, car, { ...suspect, ...state }));
});

test('a real patrol steps out to catch the burglar, then catches the getaway with its lights flashing', t => {
  const context = new Proxy({}, { get: () => () => {} });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  t.after(() => delete globalThis.document);
  const town = city(true), { crime, run, services, traffic } = simulate(town);
  const world = new Group(), view = landscape(world, new DirectionalLight());
  view.rebuild(town, 0, 0, services);
  const visible = name => world.getObjectByName(name)?.visible;
  const van = traffic.cars.find(c => c.variant === 12);
  for (const kind of ['foot', 'car']) {
    run(90, () => crime.patrol);
    assert.equal(crime.patrol, van);
    assert.ok(van.chasing);
    assert.ok(!services.returns.has(van.id) && ![...services.stops.values()].some(job => job.driver === van.id));
    if (kind === 'foot') run(5, () => crime.scene.officer?.scale > 0);
    view.showTraffic(traffic);
    assert.ok(visible('patrol-lights'));
    if (kind === 'foot') {
      assert.ok(crime.scene.officer && visible('officer'));
      run(15, () => crime.scene.thief.phase === 'inside');
      view.showTraffic(traffic);
      assert.ok(!visible('thief'));
    } else {
      assert.ok(visible('car/' + GETAWAY));
      assert.ok(!visible('officer'));
    }
    run(32, () => crime.outcome);
    assert.equal(crime.outcome, 'caught');
    if (kind === 'foot') {
      assert.ok(crime.scene.thief.full);
      assert.ok(distance(crime.scene.thief, crime.scene.officer) > 0.45);
    }
    const arrested = crime.scene.prisoner ?? crime.scene.thief;
    run(15, () => !crime.scene);
    assert.ok(distance(arrested, van) < 0.1);
    view.showTraffic(traffic);
    assert.ok(!crime.scene && !van.chasing && !visible('patrol-lights'));
    assert.ok(!visible('thief') && !visible('officer') && !visible('car/' + GETAWAY));
    assert.deepEqual(traffic.cars, [van]);
  }
});

test('edits cancel invalid routes, disabling Stadtdienst clears chases and reloading drops transient cars', () => {
  const town = city(true), { crime, run, services, traffic } = simulate(town);
  run(45, () => crime.scene?.officer);
  assert.ok(crime.patrol);
  const van = crime.patrol;
  services.sync({ ...town, items: town.items.filter(o => o.type !== 'depot') }, traffic);
  assert.ok(!crime.patrol && !van.chasing && !crime.scene.officer);
  services.sync({ ...town, items: [bank] }, traffic);
  assert.ok(!crime.scene);
  services.sync(town, traffic);
  run(85, () => crime.scene?.car);
  assert.ok(crime.scene.car && crime.scene.thief);
  services.sync({ ...town, fences: [{ x: 1, z: -1.65, end: point(5, -1.65) }] }, traffic);
  assert.ok(!crime.scene && !traffic.cars.some(c => c.variant === GETAWAY));
  services.setPackFilter(id => id !== 'city-services');
  const disabled = visibleTown(town, ['city-services']);
  assert.ok(!disabled.items.some(o => o.type === 'bank'));
  services.sync(disabled, traffic);
  run(120);
  assert.ok(!crime.scene && !traffic.cars.length);
  services.setPackFilter();
  services.sync({ ...town, items: [bank] }, traffic);
  run(90, () => crime.scene);
  assert.ok(crime.scene?.car);
  services.clear();
  assert.ok(!traffic.cars.length);
});

test('the getaway swerves across an empty lane and actually passes a slower car', () => {
  for (const busy of [false, true]) {
    const town = blank();
    addPath(town, [point(-20, 0), point(20, 0)], { lanes: 2 });
    const cars = busy ? [{ id: 1, variant: 0, x: 1.25, z: 0.42 }] : [];
    const traffic = new Traffic(town, [...cars, { id: -10, variant: GETAWAY, x: 0, z: 0.42 }]);
    const robber = traffic.cars.at(-1);
    let far = 0;
    for (let i = 0; i < 240; i++) {
      const previous = { ...robber };
      traffic.update(1 / 60);
      assert.ok(distance(previous, robber) < 0.1);
      assert.ok(robber.z > 0.30 && robber.z < 1.27);
      far = Math.max(far, robber.z);
    }
    assert.ok(far > 1.12);
    if (busy) assert.ok(robber.x > traffic.cars[0].x + 1.2);
    assert.ok(robber.x > 5);
  }
});

test('biased turn selection keeps all exits possible in either input order', () => {
  const bend = { dx: 0, dz: 1, next: [{}] }, straight = { dx: 1, dz: 0, next: [{}] };
  for (const next of [[bend, straight], [straight, bend]]) {
    const road = { ...straight, next };
    const choices = Array.from({ length: 100 }, (_, i) => escapeTurn(road, i / 100));
    const turns = choices.filter(e => e === bend).length;
    assert.ok(turns >= 88 && turns <= 92);
  }
});

test('police can turn in behind a passing getaway even across a boulevard, without jumping', () => {
  for (const lanes of [1, 2, 3]) {
    const town = blank(), z = 0.84 * (lanes - 0.5);
    addPath(town, [point(-20, 0), point(20, 0)], { lanes });
    const traffic = new Traffic(town, [
      { id: -1, variant: 12, x: 1, z }, { id: -50, variant: GETAWAY, x: -0.5, z: -z },
    ]);
    const [cop, car] = traffic.cars;
    assert.ok(canSee(town, cop, car));
    const previous = { ...cop };
    assert.ok(traffic.turnAfter(cop, car));
    assert.deepEqual(cop, previous);
    for (let frame = 0; frame < 250; frame++) {
      const before = { ...cop };
      traffic.update(1 / 60);
      assert.ok(distance(cop, before) < 0.06);
    }
    assert.ok(Math.abs(cop.z + z) < 0.001 && Math.sin(cop.yaw) < -0.99);
  }
});

test('a one-way dead end with no reachable door skips the robbery, and full streets never add car 33', () => {
  const town = blank();
  addPath(town, [point(-6, 0), point(6, 0)], { direction: 'forward' });
  town.items.push(bank);
  const { crime, traffic, run } = simulate(town);
  run(90);
  assert.ok(!crime.scene);
  assert.equal(traffic.cars.length, 0);

  const full = blank();
  addPath(full, [point(-60, 0), point(60, 0)]);
  full.items.push(bank);
  for (let i = 0; i < 32; i++) full.cars.push({ id: full.serial++, variant: 0, x: i * 3 - 48, z: 0 });
  const busy = simulate(full);
  busy.run(45);
  assert.ok(!busy.crime.scene);
  assert.equal(busy.traffic.cars.length, 32);
  assert.ok(busy.traffic.cars.every(c => c.variant === 0));
});

test('in a real bank chase both cars pass the same civilian, then the driver boards the patrol', () => {
  const town = blank(), z = 2.44;
  addPath(town, [point(-18, 0), point(18, 0)]);
  town.items.push({ type: 'depot', variant: 1, id: town.serial++, x: -9, z, yaw: Math.PI },
    { ...bank, x: -5, z, yaw: Math.PI }, { ...house, x: 8, z: -z, yaw: 0 });
  town.cars.push({ id: town.serial++, variant: 0, x: -1, z: 0.42 });
  const { crime, traffic, run } = simulate(town, { random: () => 1 / 37 });
  crime.next = 'car';
  crime.initial = false;
  crime.delay = 0;
  run(0.1);
  const civilian = traffic.cars[0], van = traffic.cars[1], car = crime.scene.car;
  const passed = new Set();
  run(30, () => {
    for (const actor of [car, van]) {
      if (actor.x > civilian.x && actor.z < -0.3 && Math.sin(actor.yaw) > 0.98 && van.chasing)
        passed.add(actor);
    }
    return crime.outcome;
  });
  assert.deepEqual([...passed], [car, van]);
  assert.equal(crime.outcome, 'caught');
  const driver = crime.scene.prisoner;
  assert.equal(distance(driver, car), 0);
  run(4, () => !crime.scene);
  assert.ok(!crime.scene && !van.chasing);
  assert.ok(distance(driver, van) < 0.1);
});
