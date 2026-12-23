// Run with: node --test 'tests/*.test.mjs'
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KIND, LAYER_COUNT, SHAPES, createStack, isInsideRing } from '../assets/js/shapes.js';
import { activeStep, readingProgress, scenePosition } from '../assets/js/timeline.js';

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

test('stacked texts are complete below the scene and fully visible', () => {
  assert.equal(readingProgress(0.97, 0.21, true), 0);
  assert.equal(readingProgress(0.6, 0.21, true), 1);
  // A tall text on a small phone completes once its last line is on screen.
  assert.ok(readingProgress(0.6, 0.47, true) < 1);
  assert.equal(readingProgress(0.45, 0.47, true), 1);
});

test('texts beside the scene keep their timing', () => {
  assert.equal(readingProgress(0.85, 0.3, false), 0);
  assert.equal(readingProgress(0.22, 0.3, false), 1);
});
