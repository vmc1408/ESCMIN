import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_MODAL_Z_INDEX,
  MAX_REGULAR_MODAL_Z_INDEX,
  MODAL_INTERACTIVE_TARGET_SELECTOR,
  SYSTEM_PRIORITY_Z_THRESHOLD,
  computeClampedModalOffset,
  computeElevatedModalZIndex
} from '../src/lib/modalPositioning.ts';

describe('modalPositioning', () => {
  it('elevates low modal z-indexes above navigation chrome', () => {
    assert.equal(computeElevatedModalZIndex(0, []), BASE_MODAL_Z_INDEX);
    assert.equal(computeElevatedModalZIndex(40, []), BASE_MODAL_Z_INDEX);
    assert.equal(computeElevatedModalZIndex(50, []), BASE_MODAL_Z_INDEX);
    assert.equal(computeElevatedModalZIndex(110, []), BASE_MODAL_Z_INDEX);
  });

  it('stacks nested modals above active regular modals while ignoring system overlays', () => {
    assert.equal(computeElevatedModalZIndex(50, [200]), 201);
    assert.equal(computeElevatedModalZIndex(50, [200, 250]), 251);
    assert.equal(computeElevatedModalZIndex(300, [200, 250]), 300);
    assert.equal(computeElevatedModalZIndex(50, [200, 9999]), 201);
    assert.equal(computeElevatedModalZIndex(50, [MAX_REGULAR_MODAL_Z_INDEX]), MAX_REGULAR_MODAL_Z_INDEX);
  });

  it('preserves system-priority overlay z-indexes untouched', () => {
    assert.equal(computeElevatedModalZIndex(SYSTEM_PRIORITY_Z_THRESHOLD, [200]), SYSTEM_PRIORITY_Z_THRESHOLD);
    assert.equal(computeElevatedModalZIndex(9998, [200, 300]), 9998);
    assert.equal(computeElevatedModalZIndex(9999, [200, 300]), 9999);
  });

  it('allows free dragging inside safe viewport bounds', () => {
    const offset = computeClampedModalOffset({
      panelRect: { left: 300, top: 120, width: 640, height: 500 },
      startOffsetX: 0,
      startOffsetY: 0,
      deltaX: 120,
      deltaY: -60,
      viewportWidth: 1280,
      viewportHeight: 800
    });

    assert.deepEqual(offset, { x: 120, y: -60 });
  });

  it('clamps modal position so top header bar never leaves reachable viewport bounds', () => {
    const clampedTopLeft = computeClampedModalOffset({
      panelRect: { left: 200, top: 100, width: 600, height: 480 },
      startOffsetX: 0,
      startOffsetY: 0,
      deltaX: -1200,
      deltaY: -600,
      viewportWidth: 1280,
      viewportHeight: 800
    });

    // minVisibleHorizontal = 100 -> minLeft = 100 - 600 = -500 -> deltaX = -700
    // minTop = 8 -> deltaY = 8 - 100 = -92
    assert.deepEqual(clampedTopLeft, { x: -700, y: -92 });

    const clampedBottomRight = computeClampedModalOffset({
      panelRect: { left: 200, top: 100, width: 600, height: 480 },
      startOffsetX: 0,
      startOffsetY: 0,
      deltaX: 2000,
      deltaY: 2000,
      viewportWidth: 1280,
      viewportHeight: 800
    });

    // maxLeft = 1280 - 100 = 1180 -> deltaX = 980
    // maxTop = 800 - 56 = 744 -> deltaY = 644
    assert.deepEqual(clampedBottomRight, { x: 980, y: 644 });
  });

  it('re-clamps existing offset when viewport shrinks on resize', () => {
    const reclamped = computeClampedModalOffset({
      panelRect: { left: 950, top: 760, width: 500, height: 400 },
      startOffsetX: 400,
      startOffsetY: 500,
      deltaX: 0,
      deltaY: 0,
      viewportWidth: 1000,
      viewportHeight: 700
    });

    // maxLeft = 1000 - 100 = 900 -> clampedDeltaX = -50 -> x = 350
    // maxTop = 700 - 56 = 644 -> clampedDeltaY = -116 -> y = 384
    assert.deepEqual(reclamped, { x: 350, y: 384 });
  });

  it('keeps interactive control selector guarding buttons, inputs, selects, and opt-outs', () => {
    for (const token of ['button', 'input', 'select', 'textarea', 'label', '[data-no-drag]']) {
      assert.ok(
        MODAL_INTERACTIVE_TARGET_SELECTOR.includes(token),
        `Expected selector to include ${token}`
      );
    }
  });
});
