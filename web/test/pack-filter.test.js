import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, DirectionalLight } from 'three';
import { groups, packIds, packOf, syncPackTraffic, visibleTown } from '../src/pack-filter.js';
import { packs } from '../src/packs.js';
import { showcase } from '../src/showcase.js';
import { alpineTown } from '../src/alpine-town.js';
import { harborTown } from '../src/harbor-town.js';
import { winterTown } from '../src/winter-town.js';
import { addPath, blank, point } from '../src/map.js';
import { batch, landscape } from '../src/land.js';
import { parts } from '../src/models.js';
import { winterView } from '../src/winter.js';
import { Services, buildJob } from '../src/services.js';
import { Traffic } from '../src/traffic.js';

const towns = [showcase, alpineTown, harborTown, winterTown];

test('every selectable toy belongs to its tab, with one switch per expansion and stable save identities', () => {
  assert.deepEqual(groups, {
    car: ['city-cars', 'railway', 'parking', 'harbor', 'aviation'],
    service: ['city-services', 'ice-cream', 'road-crew', 'construction'],
    house: ['neighbourhood', 'park', 'night-market'],
    tree: ['farm-animals', 'woodland', 'mountain-rescue', 'winter'],
    play: ['fairground', 'dinosaurs', 'balloon-post', 'music-road'],
  });
  assert.deepEqual(packIds, Object.values(groups).flat());
  for (const { id, toys } of Object.values(packs).flat()) {
    for (const [type, variant, label] of toys) {
      assert.equal(packOf({ type, variant }), id, label);
      if (type === 'car') assert.equal(packOf({ variant }), id, label);
    }
  }
  assert.equal(packOf({ type: 'airfield', variant: 1 }), 'aviation');
  for (const variant of [3, 4]) assert.equal(packOf({ type: 'rail', variant }), 'railway');
  for (const variant of [0, 1]) assert.equal(packOf({ type: 'water', variant }), 'water');
  for (const [pack, variants] of [
    ['city-services', [2, 3, 11, 12, 13, 14, 15, 16, 30]],
    ['road-crew', [17, 18, 19]],
    ['ice-cream', [20, 21, 22]],
    ['construction', [23, 24, 25]],
  ]) {
    for (const variant of variants) assert.equal(packOf({ variant }), pack);
  }
});

test('solo mode retains base scenery, roads and water alongside only the selected toys and layers', () => {
  const layers = {
    rails: 'railway', fences: 'farm-animals', ferries: 'harbor', freighters: 'harbor',
    terrain: 'mountain-rescue', notes: 'music-road',
  };
  const seen = new Set(), exercised = new Set();
  for (const build of towns) {
    const town = build(), original = structuredClone(town);
    for (const id of packIds) {
      const view = visibleTown(town, packIds.filter(other => other !== id));
      for (const key of ['nodes', 'edges', 'water', 'size', 'serial']) assert.equal(view[key], town[key]);
      for (const [key, owner] of Object.entries(layers)) {
        if (town[key]?.length) exercised.add(key);
        assert.equal(view[key], owner === id ? town[key] : undefined, key);
      }
      for (const key of ['items', 'cars']) {
        for (const toy of town[key]) {
          const owner = packOf(toy);
          if (owner !== 'base') seen.add(owner);
          assert.equal(view[key].includes(toy), owner === 'base' || owner === id, id + ' / ' + owner);
        }
      }
    }
    assert.deepEqual(visibleTown(town, []), original);
    assert.deepEqual(town, original);
  }
  assert.deepEqual(seen, new Set(packIds));
  assert.deepEqual(exercised, new Set(Object.keys(layers)));
});

test('switches remove and restore active models, traffic and jobs in the same scene without changing the city', t => {
  // Only street textures need a canvas. Exercise the actual scene graph and simulation.
  const context = new Proxy({}, { get: () => () => {} });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  t.after(() => delete globalThis.document);
  const world = new Group(), land = landscape(world, new DirectionalLight());
  const routes = new Services({ random: () => 0 });
  for (const [build, names] of [
    [showcase, ['aircraft', 'motor', 'seats', 'crane', 'animal/0', 'woodland/1']],
    [alpineTown, ['helicopter', 'hiker', 'gondola', 'cables', 'terrain', 'tracks', 'steam', 'diesel']],
    [harborTown, ['balloon-bee', 'dig-sites', 'dig/3', 'docks', 'ferry', 'freighter', 'crossing-lights']],
    [winterTown, ['decks', 'keyboard', 'bells', 'winter-sled', 'winter-tree']],
  ]) {
    const town = build(), saved = structuredClone(town);
    routes.clear();
    for (const disabled of [[], packIds, []]) {
      const view = visibleTown(town, disabled);
      routes.setPackFilter(id => !disabled.includes(id));
      land.rebuild(view);
      const traffic = new Traffic(view, view.cars);
      routes.sync(view, traffic);
      traffic.update(0.1);
      routes.step(0.1, traffic);
      land.step(0.1, routes.stops, routes.sites, traffic.time, routes.elapsed, routes);
      land.showTraffic(traffic);
      const active = new Set();
      world.traverseVisible(o => {
        if (!o.isInstancedMesh || o.count > 0) active.add(o.name);
      });
      for (const name of names) assert.equal(active.has(name), !disabled.length, name);
      const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
      land.materials.find(m => m.map?.isCanvasTexture).onBeforeCompile(shader);
      assert.equal(shader.uniforms.streetCover.value !== 0, !disabled.length, 'seasonal road paint');
      if (view.water?.length) assert.ok(active.has('water-surface'));
      if (disabled.length) {
        assert.equal(land.animals.size, 0);
        assert.equal(routes.stops.size, 0);
        assert.equal(traffic.rail.trains.length + traffic.ferries.length + traffic.parking.length, 0);
        assert.ok(traffic.cars.every(car => packOf(car) === 'base'));
      }
      assert.deepEqual(town, saved);
    }
  }
});

test('construction advances the original site only while active and leaves hidden toys in place', () => {
  const town = blank(), levels = [];
  addPath(town, [point(0, 0), point(18, 0)]);
  const site = { type: 'depot', variant: buildJob, id: town.serial++, x: 8, z: 2.8, supply: point(1, 2.6) };
  town.items.push({ type: 'ride', variant: 1, x: -3, z: 2 }, site);
  const initial = structuredClone(town);
  const routes = new Services({ saveConstruction: () => levels.push(site.level) });
  for (const [on, level] of [[false, 0], [true, 1], [false, 1]]) {
    const disabled = packIds.filter(id => !on || id !== 'construction');
    const view = visibleTown(town, disabled), traffic = new Traffic(view, view.cars);
    routes.setPackFilter(id => !disabled.includes(id));
    routes.sync(view, traffic);
    for (let i = 0; i < 50; i++) {
      traffic.update(0.1);
      routes.step(0.1, traffic);
    }
    assert.equal(site.level ?? 0, level);
    assert.equal(levels.length, level);
  }
  assert.deepEqual(levels, [1]);
  initial.items[1].level = 1;
  assert.deepEqual(visibleTown(town, []), initial);
});

test('switching winter on during a plough trip only awards future pickups', () => {
  const town = winterTown(), world = new Group();
  const view = winterView(world, batch, parts);
  const snow = new Map([['snow', { variant: 7, car: 11 }]]);
  view.sync(visibleTown(town, ['winter']));
  view.step(0.1, snow, 48);
  view.sync(visibleTown(town, []));
  const credits = world.getObjectByName('winter-credit');
  assert.equal(credits.count, 0);
  view.step(0.1, snow, 48.1);
  assert.equal(credits.count, 0);
  view.step(0.1, new Map(), 48.2);
  view.step(0.1, snow, 48.3);
  assert.equal(credits.count, 1);
});

test('other motorists keep moving from their current positions as packs change', () => {
  const town = blank();
  addPath(town, [point(0, 0), point(48, 0)]);
  const car = { id: town.serial++, variant: 0, x: 8, z: 0.42 };
  const taxi = { id: town.serial++, variant: 8, x: 36, z: 0.42 };
  town.cars.push(car, taxi);
  town.items.push({ type: 'depot', id: town.serial++, variant: 9, x: 21, z: 2.6 });
  const traffic = new Traffic(town, town.cars);
  const routes = new Services();
  routes.sync(town, traffic);
  assert.equal(traffic.cars.filter(c => c.variant === 20).length, 1);
  for (let i = 0; i < 10; i++) traffic.update(0.1);
  const first = traffic.cars[0], x = first.x;
  assert.notEqual(x, car.x);
  const base = visibleTown(town, packIds);
  assert.ok(syncPackTraffic(traffic, town, base));
  routes.setPackFilter(() => false);
  routes.sync(base, traffic);
  assert.deepEqual(traffic.cars, [first]);
  assert.ok(syncPackTraffic(traffic, base, town));
  routes.setPackFilter();
  routes.sync(town, traffic);
  assert.equal(traffic.cars[0], first);
  assert.equal(traffic.cars[0].x, x);
  assert.equal(traffic.cars.length, 3);
  assert.equal(traffic.cars[1].id, taxi.id);
  assert.equal(traffic.cars.filter(c => c.variant === 20).length, 1);
  assert.deepEqual(town.cars, [car, taxi]);
  const island = harborTown();
  assert.equal(syncPackTraffic(traffic, island, visibleTown(island, ['harbor'])), false);
});
