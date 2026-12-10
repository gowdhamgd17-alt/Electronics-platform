/**
 * Viewport maths: converts between board millimetres and screen pixels.
 * Kept separate from drawing so it can be unit-tested.
 */
import type { Bounds, Point } from '../../../core';

export interface Viewport {
  /** Pixels per millimetre. */
  scale: number;
  /** Screen position (CSS px) of board coordinate (0, 0). */
  offsetX: number;
  offsetY: number;
}

export const MIN_SCALE = 0.2;
export const MAX_SCALE = 2000;

export function toScreen(v: Viewport, p: Point): Point {
  return { x: p.x * v.scale + v.offsetX, y: p.y * v.scale + v.offsetY };
}

export function toBoard(v: Viewport, p: Point): Point {
  return { x: (p.x - v.offsetX) / v.scale, y: (p.y - v.offsetY) / v.scale };
}

/** Viewport that shows `b` centred in a `w`×`h` area with a margin. */
export function fitBounds(b: Bounds, w: number, h: number, marginPx = 32): Viewport {
  const bw = Math.max(b.maxX - b.minX, 0.001);
  const bh = Math.max(b.maxY - b.minY, 0.001);
  const scale = clamp(Math.min((w - marginPx * 2) / bw, (h - marginPx * 2) / bh), MIN_SCALE, MAX_SCALE);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return { scale, offsetX: w / 2 - cx * scale, offsetY: h / 2 - cy * scale };
}

/** Zoom by `factor` keeping the board point under `screenPt` fixed. */
export function zoomAt(v: Viewport, screenPt: Point, factor: number): Viewport {
  const scale = clamp(v.scale * factor, MIN_SCALE, MAX_SCALE);
  const k = scale / v.scale;
  return {
    scale,
    offsetX: screenPt.x - (screenPt.x - v.offsetX) * k,
    offsetY: screenPt.y - (screenPt.y - v.offsetY) * k,
  };
}

export function pan(v: Viewport, dx: number, dy: number): Viewport {
  return { ...v, offsetX: v.offsetX + dx, offsetY: v.offsetY + dy };
}

/** Board-space rectangle currently visible. */
export function visibleBounds(v: Viewport, w: number, h: number): Bounds {
  const a = toBoard(v, { x: 0, y: 0 });
  const b = toBoard(v, { x: w, y: h });
  return { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y };
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}
