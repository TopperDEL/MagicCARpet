import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, Object3D, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { parts } from '../src/models.js';
import { bank } from '../src/bank.js';
import { chaseLights, getawayCar } from '../src/chase-view.js';

test('the open getaway car, driver and bags fit the standard vehicle footprint', () => {
  const car = new Group();
  getawayCar(car, parts);
  const { geometry } = batch(car);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  assert.ok(min.x >= -0.3 && max.x <= 0.3);
  assert.ok(min.z >= -0.569 && max.z <= 0.569);
  assert.ok(Math.abs(min.y) < 1e-6 && max.y > 0.6 && max.y < 0.85);
  for (const attr of Object.values(geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
});

test('pursuing buses alternate blue flashes on the roof even on ramps, at rest and when lifted', () => {
  const world = new Group(), lights = chaseLights(world);
  const lens = world.getObjectByName('patrol-lights'), glow = world.getObjectByName('patrol-glow');
  for (const mesh of [lens, glow]) {
    assert.ok(lights.materials.includes(mesh.material));
    assert.ok(!mesh.visible);
  }
  const car = { id: -1, variant: 12, chasing: true, x: -3, z: 8, yaw: 1.32, pitch: -0.28, height: 0.51 };
  const cars = [car, { ...car, id: -2, hidden: true }, { ...car, id: -3, chasing: false },
    { ...car, id: -4, variant: 11 }];
  const root = new Object3D();
  root.position.set(car.x, car.height + 0.014, car.z);
  root.rotation.set(car.pitch, car.yaw, 0, 'YXZ');
  root.updateMatrix();
  const flash = new Matrix4();
  for (const [time, side] of [[0.1, -1], [0.1, -1], [0.3, 1]]) {
    lights.show(cars, time);
    assert.ok(lens.visible && glow.visible);
    assert.equal(lens.count, 1);
    const expected = new Vector3(0.139 * side, 0.664, 0.217).applyMatrix4(root.matrix);
    for (const mesh of [lens, glow]) {
      mesh.getMatrixAt(0, flash);
      assert.ok(expected.distanceTo(new Vector3().setFromMatrixPosition(flash)) < 1e-6);
    }
  }
  lights.show(cars, 0.5, car.id);
  assert.ok(!lens.visible && !glow.visible);
  car.chasing = false;
  lights.show(cars, 0.6);
  assert.equal(lens.count + glow.count, 0);
});

test('the bank, vault and raised coin fit a normal plot and keep the windows lit', () => {
  const g = new Group();
  bank(g, 0, parts);
  const { geometry } = batch(g);
  geometry.computeBoundingBox();
  assert.ok(Math.abs(geometry.boundingBox.min.y) < 1e-6);
  assert.ok(geometry.boundingBox.max.y <= 2.1);
  const vertices = geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) assert.ok(Math.hypot(vertices.getX(i), vertices.getZ(i)) <= 1.28);
  let windows = 0;
  g.traverse(o => { if (o.userData.window) windows++; });
  assert.ok(windows > 0);
});
