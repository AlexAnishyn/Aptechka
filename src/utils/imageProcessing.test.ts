import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLaplacianVariance, selectTopSharpFrames } from './imageProcessing';

test('computeLaplacianVariance scores sharp edge patterns much higher than flat blurry buffers', () => {
  const w = 10;
  const h = 10;
  const flat = new Uint8ClampedArray(w * h).fill(128);
  const sharp = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      sharp[y * w + x] = (x + y) % 2 === 0 ? 255 : 0;
    }
  }

  const flatScore = computeLaplacianVariance(flat, w, h);
  const sharpScore = computeLaplacianVariance(sharp, w, h);
  assert.equal(flatScore, 0);
  assert.ok(sharpScore > 1000, `Expected high sharpness variance, got ${sharpScore}`);
});

test('selectTopSharpFrames picks the sharpest frame per time bucket across a rotation video', () => {
  const frames = [
    { id: 'f1', data: 'a', sharpness: 12, timestampMs: 100 },
    { id: 'f2', data: 'b', sharpness: 88, timestampMs: 300 },
    { id: 'f3', data: 'c', sharpness: 15, timestampMs: 500 },
    { id: 'f4', data: 'd', sharpness: 95, timestampMs: 700 },
    { id: 'f5', data: 'e', sharpness: 40, timestampMs: 900 },
    { id: 'f6', data: 'f', sharpness: 72, timestampMs: 1100 },
  ];
  const selected = selectTopSharpFrames(frames, 3);
  assert.equal(selected.length, 3);
  assert.deepEqual(
    selected.map((s) => s.id),
    ['f4', 'f2', 'f6'],
  );
});
