import test from 'node:test';
import assert from 'node:assert/strict';
import { addPath, blank, distance, point } from '../src/map.js';
import { GETAWAY } from '../src/getaway.js';
import { Traffic } from '../src/traffic.js';

function street(variant, { lanes = 1, direction = 'both', other = [], siren = true } = {}) {
  const town = blank(), z = direction === 'both' ? 0.42 : -0.42;
  addPath(town, [point(-15, 0), point(25, 0)], { lanes, direction });
  const traffic = new Traffic(town, [
    { id: 1, variant: 2, x: 3.2, z }, { id: -2, variant, x: 0, z }, ...other,
  ]);
  if (variant === 12 && siren) traffic.cars[1].chasing = true;
  return traffic;
}

for (const variant of [GETAWAY, 12]) {
  const actor = variant === GETAWAY ? 'getaway' : 'patrol with blue lights';
  test(actor + ' pulls out, passes the bus and merges back ahead without jumping', () => {
    for (const options of [{}, { lanes: 2 }, { lanes: 2, direction: 'forward' }]) {
      const t = street(variant, options);
      const [bus, fast] = t.cars;
      const start = fast.z;
      let passed = false, merged = false;
      for (let i = 0; i < 180; i++) {
        const previous = { ...fast };
        t.update(1 / 60);
        assert.ok(distance(fast, previous) < 0.1);
        assert.ok(distance(bus, fast) > 0.78);
        if (previous.x <= bus.x && fast.x > bus.x) {
          assert.ok(Math.abs(fast.z - start) > 0.8);
          passed = true;
        }
        if (passed && Math.abs(fast.z - start) < 0.001) {
          assert.ok(fast.x > bus.x + 1.2);
          merged = true;
          break;
        }
      }
      assert.ok(merged);
    }
  });

  test(actor + ' waits for oncoming vehicles to clear before using their lane', () => {
    const t = street(variant, { other: [{ id: 5, variant: 0, x: 6, z: -0.42 }] });
    const [bus, fast, oncoming] = t.cars;
    let passed = false;
    for (let i = 0; i < 300; i++) {
      t.update(1 / 60);
      if (oncoming.x >= fast.x) assert.equal(fast.z, 0.42);
      assert.ok(distance(oncoming, fast) > 0.78);
      if (fast.x > bus.x) passed = true;
    }
    assert.ok(passed);
  });
}

test('normal patrols queue with traffic, and removing an overtaker releases the slower car', () => {
  const t = street(12, { siren: false });
  const [bus, cop] = t.cars;
  for (let i = 0; i < 360; i++) {
    t.update(1 / 60);
    assert.ok(bus.x > cop.x && cop.z === 0.42);
  }
  const chase = street(GETAWAY);
  chase.update(0.25);
  assert.ok(chase.drivers[0].yieldTo);
  chase.remove(-2);
  for (let i = 0; i < 120; i++) chase.update(1 / 60);
  assert.ok(!chase.drivers[0].yieldTo && chase.drivers[0].speed > 1.2);
});

test('a detour on a one-way street adds its curve length to the final approach', () => {
  const t = street(GETAWAY, { lanes: 2, direction: 'forward' });
  const car = t.cars[1];
  for (let i = 0; i < 500 && !car.atExit; i++) {
    const before = { ...car };
    t.update(1 / 60);
    assert.ok(distance(car, before) < 0.1);
  }
  assert.ok(car.atExit && car.x === 25);
});
