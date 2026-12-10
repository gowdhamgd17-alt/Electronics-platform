/**
 * Draws a board onto a 2D canvas. Pure function of (board, view, state):
 * no React, no globals. Everything drawn comes from the parsed file.
 *
 * Draw order: outline, bottom copper, top copper, vias, pads, labels,
 * then the highlighted net on top so it is never hidden.
 */
import type { BoardDocument, BoardSide, Bounds, Pad } from '../../../core';
import { visibleBounds, type Viewport } from './viewport';

export interface Palette {
  canvas: string;
  edge: string;
  copperTop: string;
  copperBottom: string;
  padTop: string;
  padBottom: string;
  padTht: string;
  via: string;
  label: string;
  highlight: string;
  selection: string;
}

export interface RenderState {
  visibleSides: ReadonlySet<BoardSide>;
  highlightNetId: string | null;
  selectedPadId: string | null;
  selectedComponentId: string | null;
  hoverPadId: string | null;
}

export function readPalette(el: Element): Palette {
  const s = getComputedStyle(el);
  const v = (name: string) => s.getPropertyValue(name).trim();
  return {
    canvas: v('--surface-canvas'),
    edge: v('--board-edge'),
    copperTop: v('--copper-top'),
    copperBottom: v('--copper-bottom'),
    padTop: v('--pad-top'),
    padBottom: v('--pad-bottom'),
    padTht: v('--pad-tht'),
    via: v('--via'),
    label: v('--silk'),
    highlight: v('--highlight-net'),
    selection: v('--accent'),
  };
}

const intersects = (a: Bounds, minX: number, minY: number, maxX: number, maxY: number) =>
  maxX >= a.minX && minX <= a.maxX && maxY >= a.minY && minY <= a.maxY;

export function renderBoard(
  ctx: CanvasRenderingContext2D,
  board: BoardDocument,
  view: Viewport,
  cssW: number,
  cssH: number,
  st: RenderState,
  pal: Palette,
): void {
  ctx.save();
  ctx.fillStyle = pal.canvas;
  ctx.fillRect(0, 0, cssW, cssH);
  ctx.setTransform(ctx.getTransform().translate(view.offsetX, view.offsetY).scale(view.scale, view.scale));

  const vis = visibleBounds(view, cssW, cssH);
  const px = 1 / view.scale; // one screen pixel in millimetres
  const dimOthers = st.highlightNetId !== null;
  const showTop = st.visibleSides.has('top');
  const showBottom = st.visibleSides.has('bottom');

  // outline
  ctx.strokeStyle = pal.edge;
  ctx.lineWidth = Math.max(px * 1.5, 0.1);
  ctx.beginPath();
  for (const s of board.outline) {
    ctx.moveTo(s.start.x, s.start.y);
    ctx.lineTo(s.end.x, s.end.y);
  }
  ctx.stroke();

  // tracks (bottom first, so top copper sits above)
  ctx.lineCap = 'round';
  const drawTracks = (layer: 'B.Cu' | 'F.Cu', colour: string, onlyNet: string | null) => {
    ctx.strokeStyle = colour;
    for (const t of board.tracks) {
      if (t.layer !== layer) continue;
      if (onlyNet !== null && t.netId !== onlyNet) continue;
      const minX = Math.min(t.start.x, t.end.x) - t.width;
      const maxX = Math.max(t.start.x, t.end.x) + t.width;
      const minY = Math.min(t.start.y, t.end.y) - t.width;
      const maxY = Math.max(t.start.y, t.end.y) + t.width;
      if (!intersects(vis, minX, minY, maxX, maxY)) continue;
      ctx.lineWidth = Math.max(t.width, px);
      ctx.beginPath();
      ctx.moveTo(t.start.x, t.start.y);
      ctx.lineTo(t.end.x, t.end.y);
      ctx.stroke();
    }
  };
  ctx.globalAlpha = dimOthers ? 0.25 : 0.9;
  if (showBottom) drawTracks('B.Cu', pal.copperBottom, null);
  if (showTop) drawTracks('F.Cu', pal.copperTop, null);

  // vias
  ctx.fillStyle = pal.via;
  for (const v of board.vias) {
    const r = v.diameter / 2;
    if (!intersects(vis, v.position.x - r, v.position.y - r, v.position.x + r, v.position.y + r)) continue;
    ctx.beginPath();
    ctx.arc(v.position.x, v.position.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // pads
  const padVisible = (p: Pad) => p.sides.some((s) => st.visibleSides.has(s));
  for (const p of board.pads) {
    if (!padVisible(p)) continue;
    const r = Math.max(p.width, p.height);
    if (!intersects(vis, p.position.x - r, p.position.y - r, p.position.x + r, p.position.y + r)) continue;
    ctx.fillStyle = p.kind === 'thru_hole' || p.kind === 'np_thru_hole' ? pal.padTht : p.sides[0] === 'bottom' ? pal.padBottom : pal.padTop;
    drawPadShape(ctx, p);
    ctx.fill();
    if (p.drill && p.drill * view.scale > 2) {
      ctx.fillStyle = pal.canvas;
      ctx.beginPath();
      ctx.arc(p.position.x, p.position.y, p.drill / 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // highlighted net on top
  if (st.highlightNetId) {
    ctx.globalAlpha = 1;
    if (showBottom) drawTracks('B.Cu', pal.highlight, st.highlightNetId);
    if (showTop) drawTracks('F.Cu', pal.highlight, st.highlightNetId);
    ctx.fillStyle = pal.highlight;
    for (const v of board.vias) {
      if (v.netId !== st.highlightNetId) continue;
      ctx.beginPath();
      ctx.arc(v.position.x, v.position.y, v.diameter / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const p of board.pads) {
      if (p.netId !== st.highlightNetId || !padVisible(p)) continue;
      drawPadShape(ctx, p);
      ctx.fill();
    }
  }

  // component outlines and labels
  const showLabels = view.scale > 6;
  ctx.lineWidth = px;
  ctx.font = `${Math.min(1.2, 11 * px)}px ${getComputedStyle(ctx.canvas).getPropertyValue('--font-mono') || 'monospace'}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const c of board.components) {
    if (!st.visibleSides.has(c.side)) continue;
    const b = c.bounds;
    if (!intersects(vis, b.minX, b.minY, b.maxX, b.maxY)) continue;
    const selected = c.id === st.selectedComponentId;
    if (selected) {
      ctx.strokeStyle = pal.selection;
      ctx.lineWidth = 2 * px;
      ctx.strokeRect(b.minX - 0.3, b.minY - 0.3, b.maxX - b.minX + 0.6, b.maxY - b.minY + 0.6);
      ctx.lineWidth = px;
    }
    if (showLabels) {
      ctx.fillStyle = selected ? pal.selection : pal.label;
      ctx.globalAlpha = dimOthers && !selected ? 0.35 : 0.85;
      ctx.fillText(c.reference, (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
      ctx.globalAlpha = 1;
    }
  }

  // hover and selected pad rings
  const ring = (padId: string | null, colour: string, width: number) => {
    if (!padId) return;
    const p = board.pads.find((x) => x.id === padId);
    if (!p) return;
    ctx.strokeStyle = colour;
    ctx.lineWidth = width * px;
    drawPadShape(ctx, p, 2 * px);
    ctx.stroke();
  };
  ring(st.hoverPadId, pal.label, 1);
  ring(st.selectedPadId, pal.selection, 2.5);

  ctx.restore();
}

function drawPadShape(ctx: CanvasRenderingContext2D, p: Pad, grow = 0): void {
  const w = p.width + grow * 2;
  const h = p.height + grow * 2;
  ctx.beginPath();
  if (p.shape === 'circle') {
    ctx.arc(p.position.x, p.position.y, w / 2, 0, Math.PI * 2);
    return;
  }
  ctx.save();
  ctx.translate(p.position.x, p.position.y);
  // board space is Y-down and KiCad angles are counter-clockwise on screen
  ctx.rotate((-p.rotation * Math.PI) / 180);
  if (p.shape === 'oval') {
    ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) / 2);
  } else if (p.shape === 'roundrect') {
    ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.25);
  } else {
    ctx.rect(-w / 2, -h / 2, w, h);
  }
  ctx.restore();
}
