import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Group, Matrix4, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { parts } from '../src/models.js';
import { thiefView } from '../src/thief-view.js';

const actor = { x: 2, y: 0.31, z: 3, yaw: Math.PI / 2, time: 0, distance: 0, moving: false, scale: 1 };

test('only the thief goes inside and the empty sack is replaced by a bulging bag on the way back', () => {
  const world = new Group(), view = thiefView(world, batch, parts);
  const thief = world.getObjectByName('thief'), officer = world.getObjectByName('officer');
  assert.ok(!thief.visible && !officer.visible);
  view.show({ ...actor, phase: 'out' });
  assert.ok(thief.visible && !officer.visible);
  assert.deepEqual(thief.position.toArray(), [2, 0.31, 3]);
  assert.equal(thief.rotation.y, Math.PI / 2);
  const empty = thief.getObjectByName('empty-sack'), full = thief.getObjectByName('full-sack');
  assert.ok(empty.visible && !full.visible);
  const depth = mesh => new Box3().setFromBufferAttribute(mesh.geometry.attributes.position).getSize(new Vector3()).z;
  assert.ok(depth(full) > 2 * depth(empty));
  view.show({ ...actor, phase: 'inside' }, actor);
  assert.ok(!thief.visible && officer.visible);
  assert.equal(officer.getObjectByName('full-sack'), undefined);
  view.show({ ...actor, phase: 'back', full: true }, actor);
  assert.ok(thief.visible && !empty.visible && full.visible);
  view.show(undefined, { ...actor, scale: 0 });
  assert.ok(!thief.visible && !officer.visible);
});

test('the thief peeks around cover, freezes on pause and raises both hands on capture', () => {
  const world = new Group(), view = thiefView(world, batch, parts);
  const hidden = { ...actor, phase: 'hide' };
  view.show(hidden);
  const head = world.getObjectByName('head'), arms = world.getObjectByName('arms');
  const before = head.rotation.y;
  view.show({ ...hidden, time: 0.5 });
  assert.notEqual(head.rotation.y, before);
  const glance = head.rotation.y;
  view.show({ ...hidden, time: 0.5 });
  assert.equal(head.rotation.y, glance);
  view.show({ ...actor, phase: 'caught' });
  for (const i of [0, 1]) {
    const matrix = new Matrix4();
    arms.getMatrixAt(i, matrix);
    const hand = new Vector3(0, -0.115, 0.134).applyMatrix4(matrix);
    assert.ok(hand.y > matrix.elements[13]);
  }
});

test('both runners keep a boot planted at each phase of a stride', () => {
  const world = new Group(), view = thiefView(world, batch, parts);
  for (let i = 0; i < 36; i++) {
    const runner = { ...actor, moving: true, time: i / 60, distance: i / 36 };
    view.show({ ...runner, phase: 'out' }, runner);
    for (const root of world.children) {
      const boots = root.getObjectByName('boots');
      const sole = new Box3().setFromBufferAttribute(boots.geometry.attributes.position);
      let bottom = Infinity;
      for (const j of [0, 1]) {
        const matrix = new Matrix4();
        boots.getMatrixAt(j, matrix);
        bottom = Math.min(bottom, sole.clone().applyMatrix4(matrix).min.y);
      }
      assert.ok(Math.abs(bottom) < 1e-6);
    }
  }
});
