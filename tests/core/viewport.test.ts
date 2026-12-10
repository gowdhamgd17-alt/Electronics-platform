import { describe, expect, it } from 'vitest';
import { fitBounds, pan, toBoard, toScreen, zoomAt, MAX_SCALE } from '../../src/renderer/src/canvas/viewport';

describe('viewport maths', () => {
  const v = { scale: 10, offsetX: 50, offsetY: 20 };

  it('board→screen→board round-trips exactly', () => {
    const p = { x: 12.345, y: -6.789 };
    const back = toBoard(v, toScreen(v, p));
    expect(back.x).toBeCloseTo(p.x, 9);
    expect(back.y).toBeCloseTo(p.y, 9);
  });

  it('zooming keeps the point under the cursor in place', () => {
    const cursor = { x: 300, y: 200 };
    const before = toBoard(v, cursor);
    const after = toBoard(zoomAt(v, cursor, 3.7), cursor);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });

  it('zoom is clamped', () => {
    expect(zoomAt(v, { x: 0, y: 0 }, 1e9).scale).toBe(MAX_SCALE);
  });

  it('fit centres the board and keeps it inside the margin', () => {
    const f = fitBounds({ minX: 100, minY: 50, maxX: 200, maxY: 100 }, 1000, 600, 20);
    const tl = toScreen(f, { x: 100, y: 50 });
    const br = toScreen(f, { x: 200, y: 100 });
    expect((tl.x + br.x) / 2).toBeCloseTo(500, 6);
    expect((tl.y + br.y) / 2).toBeCloseTo(300, 6);
    expect(tl.x).toBeGreaterThanOrEqual(20 - 1e-9);
    expect(br.x).toBeLessThanOrEqual(980 + 1e-9);
  });

  it('pan moves by screen pixels', () => {
    expect(pan(v, 5, -3)).toEqual({ scale: 10, offsetX: 55, offsetY: 17 });
  });
});
