// Run with: node --test 'tests/*.test.mjs'
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KIND, LAYER_COUNT, SHAPES, createStack, isInsideRing } from '../assets/js/shapes.js';
import { activeStep, letterWidths, scenePosition } from '../assets/js/timeline.js';

test('every shape delivers exactly the requested number of finite points', () => {
  for (const create of SHAPES) {
    const data = create(5000);
    assert.equal(data.length, 20000, create.name);
    assert.ok(data.every(Number.isFinite), create.name);
    assert.ok(data.some((value, i) => i > 19900 && value !== 0), `${create.name} is filled to the end`);
  }
});

test('shapes are deterministic', () => {
  for (const create of SHAPES) assert.deepEqual(create(500), create(500));
});

test('the stack contains all layers', () => {
  const codes = createStack(6000).filter((_, i) => i % 4 === 3);
  const layers = new Set([...codes].map((code) => Math.floor(code) - KIND.LAYER));
  assert.deepEqual([...layers].sort(), Array.from({ length: LAYER_COUNT }, (_, i) => i));
});

test('point in polygon', () => {
  const square = [[0, 0], [2, 0], [2, 2], [0, 2]];
  assert.equal(isInsideRing(1, 1, square), true);
  assert.equal(isInsideRing(3, 1, square), false);
});

test('scene position rests, morphs and stops at the last scene', () => {
  assert.equal(scenePosition([0, 1, 2]), 0);
  assert.equal(scenePosition([-1, 0, 1]), 1);
  assert.equal(scenePosition([-3, -2, -1]), 2);
  const halfway = scenePosition([-0.4, 0.625, 2]);
  assert.ok(Math.abs(halfway - 0.5) < 1e-9);
});

test('active step stays in range', () => {
  assert.equal(activeStep(-1, 6), 0);
  assert.equal(activeStep(0.5, 6), 3);
  assert.equal(activeStep(1, 6), 5);
});

test('letters near the focus are the widest and stay within the font axis', () => {
  const widths = letterWidths([0.1, 0.5, 0.9], 0.5, { base: 92, amplitude: 62, radius: 0.2, min: 62, max: 125 });
  assert.equal(Math.max(...widths), widths[1]);
  assert.ok(widths.every((width) => width >= 62 && width <= 125));
});
