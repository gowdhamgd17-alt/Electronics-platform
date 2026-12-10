import { describe, expect, it } from 'vitest';
import { localToBoard, pointInRotatedRect } from '../../src/core/geometry/transform';

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 9);

describe('footprint to board transform (Y-down, counter-clockwise angles)', () => {
  it('translates without rotation', () => {
    const p = localToBoard({ x: 1, y: 2 }, { x: 10, y: 20 }, 0);
    expect(p).toEqual({ x: 11, y: 22 });
  });

  it('rotating 90° moves a pad on the right to above the origin', () => {
    const p = localToBoard({ x: 1, y: 0 }, { x: 0, y: 0 }, 90);
    close(p.x, 0);
    close(p.y, -1);
  });

  it('rotating 180° mirrors through the origin', () => {
    const p = localToBoard({ x: 2, y: 3 }, { x: 5, y: 5 }, 180);
    close(p.x, 3);
    close(p.y, 2);
  });

  it('rotating -90° equals rotating 270°', () => {
    const a = localToBoard({ x: 1.3, y: -0.7 }, { x: 0, y: 0 }, -90);
    const b = localToBoard({ x: 1.3, y: -0.7 }, { x: 0, y: 0 }, 270);
    close(a.x, b.x);
    close(a.y, b.y);
  });
});

describe('point in rotated rectangle', () => {
  it('detects inside and outside for an unrotated pad', () => {
    expect(pointInRotatedRect({ x: 0.9, y: 0.4 }, { x: 0, y: 0 }, 2, 1, 0)).toBe(true);
    expect(pointInRotatedRect({ x: 0.4, y: 0.9 }, { x: 0, y: 0 }, 2, 1, 0)).toBe(false);
  });

  it('a 2x1 pad rotated 90° becomes 1 wide and 2 tall', () => {
    expect(pointInRotatedRect({ x: 0.4, y: 0.9 }, { x: 0, y: 0 }, 2, 1, 90)).toBe(true);
    expect(pointInRotatedRect({ x: 0.9, y: 0.4 }, { x: 0, y: 0 }, 2, 1, 90)).toBe(false);
  });
});
