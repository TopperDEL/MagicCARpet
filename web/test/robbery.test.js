import test from 'node:test';
import assert from 'node:assert/strict';
import { addPath, blank, distance, point } from '../src/map.js';
import { Robbery, spawnGetaway } from '../src/robbery.js';
import { Traffic } from '../src/traffic.js';

const bank = { type: 'bank', x: -9, z: -3, yaw: 0 };
const home = { type: 'house', x: 9, z: 3, yaw: Math.PI };
const random = () => 0.45;

function street(items, direction = 'both') {
  const town = blank();
  addPath(town, [point(-15, 0), point(15, 0)], { direction });
  town.items.push(...items);
  return town;
}

function play(town, stall = false) {
  const traffic = new Traffic(town);
  const spawn = spawnGetaway(town, traffic, -1, random);
  assert.ok(spawn);
  const scene = new Robbery(town, traffic, spawn, random);
  assert.equal(distance(scene.thief, scene.origin.inside), 0);
  assert.equal(scene.thief.scale, 0);
  assert.ok(scene.valid(structuredClone(town)));
  let result, drove = false, previous;
  for (let frame = 0; frame < 60 * 70 && !result; frame++) {
    if (stall && scene.car.x > -4) traffic.hold(-1, 0.5);
    traffic.update(1 / 60);
    result = scene.step(1 / 60);
    if (scene.thief) {
      if (previous) assert.ok(distance(previous, scene.thief) < 0.05);
      else if (scene.exiting) assert.equal(distance(scene.thief, scene.car), 0);
      previous = { ...scene.thief };
    } else {
      previous = null;
      drove = true;
    }
  }
  assert.ok(drove);
  assert.equal(result, 'escape');
  assert.equal(scene.thief.phase, 'inside');
  assert.equal(scene.thief.scale, 0);
  assert.ok(distance(scene.thief, scene.hideout.inside) < 1e-6);
  return scene;
}

test('a robber leaves a bank through its street-facing door and runs from the parked car into a home', () => {
  for (const yaw of [0, Math.PI]) {
    const scene = play(street([home, { ...bank, yaw }]));
    assert.equal(scene.origin.item.type, 'bank');
    assert.ok(scene.origin.front.z > bank.z);
    assert.equal(scene.hideout.item.type, 'house');
    assert.ok(distance(scene.car, scene.hideout.near.at) < 1.5);
    assert.ok(scene.time > 14);
  }
});

test('the getaway never spawns on an arbitrary street, at a blocked door or with no way back', () => {
  const blocked = street([bank]);
  blocked.fences = [{ x: -12, z: -1.6, end: point(-6, -1.6) }];
  for (const town of [street([]), blocked, street([bank], 'forward')]) {
    const traffic = new Traffic(town, [{ id: 1, variant: 12, x: 4, z: 0.42 }]);
    assert.ok(!spawnGetaway(town, traffic, -1, random));
    assert.deepEqual(traffic.cars.map(c => c.id), [1]);
  }
  const roundTrip = play(street([home]));
  assert.equal(roundTrip.hideout, roundTrip.origin);
});

test('on a one-way street robbers take the only chance to reach a door before the exit', () => {
  const scene = play(street([bank, home], 'forward'));
  assert.ok(scene.car.x < home.x + 1);
  assert.equal(scene.hideout.item.type, 'house');
  assert.ok(!scene.car.atExit);
  assert.ok(scene.time < scene.limit);
});

test('random turns cannot strand the getaway in a one-way spur and a traffic jam ends on foot', () => {
  const town = street([bank, home]);
  addPath(town, [point(0, -12), point(0, 12)], { direction: 'forward' });
  const scene = play(town);
  assert.equal(scene.hideout.item.type, 'house');
  assert.ok(!scene.car.atExit);
  const stalled = play(street([bank, home]), true);
  assert.ok(stalled.time > 55);
  assert.ok(stalled.car.x < 0);
});
