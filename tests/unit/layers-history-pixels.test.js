import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampLayerPosition,
  denormalizePoint,
  moveLayerNormalized,
  normalizePoint,
  nudgeLayerNormalized,
  pointerToNormalized,
  pointInRect,
  boundsToRect,
} from '../../js/utils/layers.js';
import { createHistory } from '../../js/utils/history.js';
import { applyChromaComposite, applyDeepFry } from '../../js/tools/shared/pixel-ops.js';

test('layer coordinates convert between pixels and normalized units and clamp cleanly', () => {
  assert.deepEqual(normalizePoint(270, 540, 1080, 1080), { x: 0.25, y: 0.5 });
  assert.deepEqual(normalizePoint(-50, 2000, 1000, 1000), { x: 0, y: 1 });
  assert.deepEqual(normalizePoint(10, 20, 0, 100), { x: 0, y: 0 });
  assert.deepEqual(normalizePoint(NaN, 20, 100, 100), { x: 0, y: 0.2 });
  const pixels = denormalizePoint({ x: 0.25, y: 0.5 }, 1080, 1350);
  assert.deepEqual(pixels, { x: 270, y: 675 });
  const roundTrip = normalizePoint(pixels.x, pixels.y, 1080, 1350);
  assert.deepEqual(roundTrip, { x: 0.25, y: 0.5 });
  const rect = { left: 100, top: 50, width: 200, height: 400 };
  assert.deepEqual(pointerToNormalized(200, 250, rect), { x: 0.5, y: 0.5 });
  assert.deepEqual(pointerToNormalized(0, 0, rect), { x: 0, y: 0 });
  assert.deepEqual(pointerToNormalized(0, 0, rect, { clampToCanvas: false }), { x: -0.5, y: -0.125 });
});

test('moving and nudging layers stays inside the safe canvas margin', () => {
  const layer = { id: 'a', x: 0.5, y: 0.5 };
  const moved = moveLayerNormalized(layer, 0.2, -0.1);
  assert.deepEqual({ x: moved.x, y: moved.y }, { x: 0.7, y: 0.4 });
  assert.equal(layer.x, 0.5, 'input layer is not mutated');
  const clamped = moveLayerNormalized(layer, 5, -5);
  assert.deepEqual({ x: clamped.x, y: clamped.y }, { x: 0.98, y: 0.02 });
  assert.deepEqual(clampLayerPosition({ x: 0, y: 1 }, 0.1), { x: 0.1, y: 0.9 });
  assert.deepEqual(nudgeLayerNormalized(layer, 'ArrowLeft'), { ...layer, x: 0.48 });
  assert.deepEqual(nudgeLayerNormalized(layer, 'ArrowUp', 0.05), { ...layer, y: 0.45 });
  assert.equal(nudgeLayerNormalized(layer, 'Enter'), layer);

  const bounds = { cx: 0.5, cy: 0.5, width: 0.2, height: 0.1 };
  const rect = boundsToRect(bounds);
  assert.equal(pointInRect(0.5, 0.5, rect), true);
  assert.equal(pointInRect(0.61, 0.5, rect), false);
  assert.equal(pointInRect(0.59, 0.54, rect), true);
});

test('undo/redo stack commits changes, clears redo on a new edit, and keeps a bounded history', () => {
  const history = createHistory({ text: 'A', layers: [] }, 3);
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
  assert.equal(history.undo(), null);
  assert.equal(history.redo(), null);

  history.commit({ text: 'B', layers: [] });
  history.commit({ text: 'C', layers: [] });
  assert.equal(history.current.text, 'C');
  assert.equal(history.canUndo, true);
  assert.equal(history.undo().text, 'B');
  assert.equal(history.redo().text, 'C');
  assert.equal(history.redo(), null);
  assert.equal(history.undo().text, 'B');
  assert.equal(history.undo().text, 'A');
  assert.equal(history.undo(), null);
  assert.equal(history.redo().text, 'B');
  assert.equal(history.redo().text, 'C');

  history.commit({ text: 'D', layers: [] });
  assert.equal(history.current.text, 'D');
  history.undo();
  history.commit({ text: 'E', layers: [] });
  assert.equal(history.current.text, 'E');
  assert.equal(history.canRedo, false, 'a new edit clears redo');
  assert.equal(history.redo(), null);
  assert.equal(history.undo().text, 'C');
  assert.equal(history.undo().text, 'B');
  assert.equal(history.undo().text, 'A');
  assert.equal(history.undo(), null, 'history length is limited to 3 snapshots');
  assert.equal(history.canUndo, false);
});

test('createHistory ignores identical snapshots and returns copies', () => {
  const history = createHistory({ count: 1 }, 10);
  assert.equal(history.commit({ count: 1 }), false);
  assert.equal(history.canUndo, false);
  assert.equal(history.commit({ count: 2 }), true);
  const undone = history.undo();
  undone.count = 99;
  assert.equal(history.current.count, 1, 'mutating a result does not change the stack');
  history.redo();
  assert.equal(history.current.count, 2);
  assert.equal(history.reset({ count: 5 }), true);
  assert.equal(history.current.count, 5);
  assert.equal(history.canUndo, false);
});

test('deep fry is deterministic for a seed, bounded, and leaves alpha alone', () => {
  const base = new Uint8ClampedArray([
    10, 20, 30, 255,
    200, 100, 50, 255,
    120, 130, 140, 0,
  ]);
  const untouched = applyDeepFry(new Uint8ClampedArray(base), 3, 1, { intensity: 0 });
  assert.deepEqual([...untouched], [...base]);
  const first = applyDeepFry(new Uint8ClampedArray(base), 3, 1, { intensity: 8, seed: 42 });
  const second = applyDeepFry(new Uint8ClampedArray(base), 3, 1, { intensity: 8, seed: 42 });
  const other = applyDeepFry(new Uint8ClampedArray(base), 3, 1, { intensity: 8, seed: 43 });
  assert.deepEqual([...first], [...second]);
  assert.notDeepEqual([...first], [...other]);
  assert.equal(first[3], 255);
  assert.equal(first[7], 255);
  assert.deepEqual([...first.slice(8, 12)], [120, 130, 140, 0], 'transparent pixels stay transparent');
  const max = applyDeepFry(new Uint8ClampedArray(base), 3, 1, { intensity: 1000, seed: 1 });
  const ten = applyDeepFry(new Uint8ClampedArray(base), 3, 1, { intensity: 10, seed: 1 });
  assert.deepEqual([...max], [...ten]);
});

test('chroma composite replaces key green with the background and keeps foreground colors', () => {
  // 4 pixels: pure key, foreground red, nearly key green, white.
  const fg = new Uint8ClampedArray([
    0, 177, 64, 255,
    220, 30, 30, 255,
    10, 170, 70, 255,
    255, 255, 255, 255,
  ]);
  const bg = new Uint8ClampedArray([
    10, 20, 30, 255,
    10, 20, 30, 255,
    10, 20, 30, 255,
    10, 20, 30, 255,
  ]);
  applyChromaComposite(fg, bg, 4, 1, { keyColor: '#00b140', tolerance: 0.34, softness: 0.1, spill: 0.6 });
  assert.deepEqual([...fg.slice(0, 4)], [10, 20, 30, 255], 'pure key pixel becomes background');
  assert.deepEqual([...fg.slice(4, 8)], [220, 30, 30, 255], 'foreground red stays red');
  assert.ok(fg[8] < 100, 'near-key pixel blends toward background');
  assert.equal(fg[11], 255);
  assert.deepEqual([...fg.slice(12, 16)], [255, 255, 255, 255], 'white stays white');
  // Without a background buffer the key becomes transparent.
  const solo = new Uint8ClampedArray([0, 177, 64, 255]);
  applyChromaComposite(solo, null, 1, 1, { keyColor: '#00b140' });
  assert.equal(solo[3], 0);
});
