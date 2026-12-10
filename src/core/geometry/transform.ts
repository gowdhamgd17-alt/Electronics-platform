import type { Point } from '../model/board';

/**
 * Rotate a point given in a footprint's local frame and move it to board
 * space. Board space is Y-down, and a positive angle turns the part
 * counter-clockwise as seen on screen (KiCad's convention).
 *
 * Example: a pad at local (1, 0) on a part rotated 90° ends up directly
 * above the part origin, at (0, -1) relative to it.
 */
export function localToBoard(local: Point, origin: Point, rotationDeg: number): Point {
  if (rotationDeg === 0) return { x: origin.x + local.x, y: origin.y + local.y };
  const r = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return {
    x: origin.x + local.x * c + local.y * s,
    y: origin.y - local.x * s + local.y * c,
  };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Corners of a rotated rectangle centred on `centre`. */
export function rectCorners(centre: Point, w: number, h: number, rotationDeg: number): Point[] {
  const hw = w / 2;
  const hh = h / 2;
  return [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ].map((p) => localToBoard(p, centre, rotationDeg));
}

/** True if `p` lies inside a rotated rectangle. */
export function pointInRotatedRect(p: Point, centre: Point, w: number, h: number, rotationDeg: number): boolean {
  // move p into the rectangle's own frame (inverse rotation)
  const dx = p.x - centre.x;
  const dy = p.y - centre.y;
  const r = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return Math.abs(lx) <= w / 2 && Math.abs(ly) <= h / 2;
}
