import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, demo, distance, nearest, onRoad, point, radius } from '../src/map.js';
import { showcase } from '../src/showcase.js';
import { alpineTown } from '../src/alpine-town.js';
import { harborTown } from '../src/harbor-town.js';
import { winterTown } from '../src/winter-town.js';
import { Burglary } from '../src/burglar.js';
import { entrance, footways, isHome, thiefPath, thiefPathValid } from '../src/thief-path.js';

function townWith(...items) {
  return { ...blank(), items };
}

const house = { type: 'house', variant: 0, x: 0, z: 0 };

const shop = { type: 'shop', variant: 0, x: 0, z: 14, yaw: Math.PI };
const bank = { type: 'bank', x: 0, z: 7 };

test('a burglar needs a home and a different house or business, never a random open spot', () => {
  for (const items of [
    [], [house], [house, bank], [shop, bank, { ...shop, x: 6 }],
    [shop, { type: 'neighbourhood', variant: 0, x: 0, z: 0 }],
  ]) assert.equal(thiefPath(townWith(...items)), null);
  const town = townWith(house, shop);
  const a = thiefPath(town, () => 0), b = thiefPath(town, () => 0.9);
  assert.equal(a.home, house);
  assert.equal(a.target, shop);
  assert.deepEqual(a.points.slice(0, 2), entrance(house));
  assert.deepEqual(a.points.slice(-2).reverse(), entrance(shop));
  assert.notDeepEqual(a.points, b.points);
  assert.ok(a.points.some(p => p.hide));
  assert.ok(thiefPathValid(town, a) && thiefPathValid(town, b));
  const other = { ...house, x: -8 };
  assert.equal(thiefPath(townWith(house, other), () => 0).target, other);
});

test('the approach passes real cover and lines up with both rotated, off-centre doors', () => {
  for (const cover of [bank, { ...bank, type: 'tree' }]) {
    const path = thiefPath(townWith(house, cover, shop), () => 0);
    assert.ok(path.points.some(p => p.hide && distance(cover, p) < radius(cover) + 0.35));
  }
  const villa = { type: 'neighbourhood', variant: 4, x: -5, z: 0, yaw: Math.PI / 2 };
  const bookshop = { type: 'neighbourhood', variant: 2, x: 3, z: 2, yaw: -Math.PI / 2 };
  const { points } = thiefPath(townWith(villa, bookshop), () => 0);
  assert.ok(distance(points[0], point(-5, 0.701)) < 1e-6);
  assert.ok(distance(points[1], point(-3.4, 0.701)) < 1e-6);
  assert.ok(distance(points.at(-2), point(1.4, 2.684)) < 1e-6);
  assert.ok(distance(points.at(-1), point(3, 2.684)) < 1e-6);
});

test('all sample towns have reversible door-to-door runs with no stops in a traffic lane', () => {
  let seed = 134;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const inBounds = p => Math.abs(p.x) < 17.2 && Math.abs(p.z) < 13.7;
  for (const town of [demo(), showcase(), alpineTown(), harborTown(), winterTown()]) {
    const original = structuredClone(town), homes = new Set(), { clear } = footways(town);
    for (let i = 0; i < 12; i++) {
      const route = thiefPath(town, random, inBounds);
      assert.ok(thiefPathValid(town, route));
      const { points, home, target } = route;
      homes.add(home);
      assert.ok(isHome(home) && home !== target);
      assert.ok(points.length >= 4 && points.every(inBounds));
      for (let j = 1; j < points.length - 1; j++) {
        if (points[j].hide) assert.ok(!onRoad(nearest(town, points[j])));
        if (j > 1) assert.ok(clear(points[j], points[j - 1]));
      }
    }
    assert.ok(homes.size > 1);
    assert.deepEqual(town, original);
  }
});

test('an escape stays on foot until the thief is back inside the original house', () => {
  const town = townWith(house, shop, bank), route = thiefPath(town, () => 0);
  const scene = new Burglary(town, route, () => 0), t = scene.thief;
  const van = { x: -4, z: 1, yaw: 0 };
  assert.ok(!t.scale && !distance(t, house) && !scene.dismount(van));
  let outcome;
  for (let i = 0; i < 2400 && !outcome; i++) {
    const prev = { ...t };
    outcome = scene.step(1 / 60);
    assert.ok(distance(t, prev) <= 2.45 / 60 + 1e-6);
    if (!t.scale) assert.ok(distance(t, house) < 1e-6);
    if (t.phase === 'inside') assert.ok(distance(t, shop) < 1e-6);
    if (t.full && scene.index === 1) assert.ok(!scene.dismount(van));
  }
  assert.equal(outcome, 'escape');
  assert.ok(t.full && !t.scale && distance(t, house) < 1e-6);
});

test('a dismounted officer remembers the clear route from the van around corners', () => {
  const town = townWith(house, shop, bank), route = thiefPath(town, () => 0);
  const scene = new Burglary(town, route, () => 0), van = { x: -4, z: 1, yaw: 0 };
  let caught = false;
  for (let i = 0; i < 1200 && !caught; i++) {
    scene.step(1 / 60);
    if (!scene.officer && scene.thief.z > 2) {
      scene.thief.chased = true;
      assert.ok(scene.dismount(van));
    }
    if (scene.officer) caught = scene.follow(1 / 60);
  }
  assert.ok(caught && scene.thief.full);
  const back = [scene.officer, ...scene.breadcrumbs.slice().reverse()];
  assert.equal(distance(back.at(-1), van), 0);
  assert.ok(back.some(p => p.hide));
  for (let i = 1; i < back.length; i++) assert.ok(scene.clear(back[i], back[i - 1]));
  const walks = [{ actor: scene.officer, path: back.slice(1) }, { actor: scene.thief, path: back }];
  assert.ok(scene.valid(structuredClone(town), walks));
  town.fences = [{ x: -8, z: 1.5, end: point(8, 1.5) }];
  assert.equal(scene.valid(town, walks), false);
});

test('a tour skips routes when either door is beyond the edge of the board', () => {
  const town = townWith(house, shop);
  const xr = thiefPath(town, () => 0);
  for (const blocked of [...xr.points.slice(0, 2), ...xr.points.slice(-2)])
    assert.equal(thiefPath(town, () => 0, p => distance(p, blocked) > 0.01), null);
});

test('walking checks the entire segment against obstacles but allows crossing a normal street', () => {
  const a = point(-6, 0), b = point(6, 0);
  const town = { ...blank(), nodes: [{ id: 1, x: 0, z: -8 }, { id: 2, x: 0, z: 8 }], edges: [{ a: 1, b: 2 }] };
  const { clear } = footways(town);
  assert.ok(clear(a, b) && clear(b, a));
  const points = [point(0, -6), point(0, 6)];
  for (const obstacles of [
    { items: [house] }, { items: [{ type: 'airfield', yaw: 0, x: 0, z: 0 }] },
    { terrain: [{ x: 0, z: 0, r: 1 }] },
    { fences: [{ ...points[0], end: points[1] }] },
    { edges: [{ a: 1, b: 2, structure: 'bridge' }] },
    { rails: [{ points }] }, { water: [{ kind: 'river', points }] },
    { water: [{ kind: 'lake', points: [...points, point(1, 0)] }] },
  ]) assert.equal(footways({ ...town, ...obstacles }).clear(a, b), false);
});

test('a clone keeps the trip, but moving or removing either door or blocking the way cancels it', () => {
  const town = townWith(house, shop), route = thiefPath(town, () => 0);
  for (const index of [0, 1]) {
    const copy = structuredClone(town);
    copy.items.push({ type: 'tree', x: 50, z: 50 });
    assert.ok(thiefPathValid(copy, route));
    copy.items[index].yaw = Math.PI / 2;
    assert.equal(thiefPathValid(copy, route), false);
    copy.items.splice(index, 1);
    assert.equal(thiefPathValid(copy, route), false);
  }
  for (const z of [0.7, 7, 13.3]) {
    town.fences = [{ x: -10, z, end: point(10, z) }];
    assert.equal(thiefPathValid(town, route), false);
    assert.equal(thiefPath(town, () => 0), null);
  }
});
