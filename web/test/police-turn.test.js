import test from 'node:test';
import assert from 'node:assert/strict';
import { addPath, blank, distance, point } from '../src/map.js';
import { Traffic } from '../src/traffic.js';
import { GETAWAY } from '../src/getaway.js';

function chase(town, patrol, target, others = []) {
  const traffic = new Traffic(town, [
    { ...patrol, id: -1, variant: 12 }, { ...target, id: -2, variant: GETAWAY }, ...others,
  ]);
  const [cop, car] = traffic.cars;
  cop.chasing = true;
  return { traffic, cop, car };
}

test('a patrol doubles back on the spot and takes the side street it just passed', () => {
  const town = blank();
  addPath(town, [point(-20, 0), point(20, 0)]);
  addPath(town, [point(0, 0), point(0, 15)]);
  const { traffic, cop, car } = chase(town, point(2, 0.42), point(-0.42, 2));
  assert.ok(traffic.turnAfter(cop, car));
  for (let frame = 0; frame < 100; frame++) {
    const before = { ...cop };
    traffic.update(1 / 60);
    assert.ok(distance(before, cop) < 0.12 && cop.x < 2.45);
    assert.ok(!traffic.turnAfter(cop, car));
  }
  assert.ok(cop.z > 3 && Math.abs(cop.x + 0.42) < 1e-6);
});

test('a car further along the road leaves room to turn, an approaching car in the sweep does not', () => {
  const town = blank();
  addPath(town, [point(-20, 0), point(20, 0)]);
  for (const [x, z, clear] of [[5, 0.42, true], [-3, 0.42, true], [3.2, -0.42, false], [2.4, 0.42, false]]) {
    const { traffic, cop, car } = chase(town, point(1, 0.42), point(-0.6, -0.42), [{ id: 4, variant: 0, x, z }]);
    assert.equal(traffic.cars.length, 3);
    assert.equal(traffic.turnAfter(cop, car), clear);
    if (!clear) continue;
    for (let i = 0; i < 50; i++) traffic.update(1 / 60);
    assert.ok(cop.x < 1 && Math.sin(cop.yaw) < -0.99);
  }
});

test('police wait for the getaway to pass and never reverse on one-way streets or level crossings', () => {
  const town = blank();
  addPath(town, [point(-20, 0), point(20, 0)]);
  for (const target of [point(3, -0.42), point(-1, 0.42)]) {
    const { traffic, cop, car } = chase(town, point(1, 0.42), target);
    assert.ok(!traffic.turnAfter(cop, car));
  }
  town.rails = [{ id: 5, points: [point(0, -10), point(0, 10)] }];
  const crossing = chase(town, point(1, 0.42), point(-1, -0.42));
  assert.equal(crossing.traffic.rail.crossings.length, 1);
  assert.ok(!crossing.traffic.turnAfter(crossing.cop, crossing.car));
  const oneWay = blank();
  addPath(oneWay, [point(-20, 0), point(20, 0)], { direction: 'forward' });
  addPath(oneWay, [point(0, 0), point(0, 15)]);
  const { traffic, cop, car } = chase(oneWay, point(2, 0), point(-0.42, 2));
  assert.ok(!traffic.turnAfter(cop, car));
});
