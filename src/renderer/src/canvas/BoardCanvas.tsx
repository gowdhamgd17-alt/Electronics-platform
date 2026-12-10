/**
 * Interactive board canvas: pan (drag), zoom (wheel, at the cursor),
 * click a pin to select it and highlight its net, click a part to select it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Point } from '../../../core';
import type { ViewerAction, ViewerState } from '../state/viewerStore';
import { fitBounds, pan, toBoard, zoomAt, type Viewport } from './viewport';
import { readPalette, renderBoard, type Palette } from './renderBoard';

interface Props {
  state: ViewerState;
  dispatch: (a: ViewerAction) => void;
  onCursor: (p: Point | null, hoverLabel: string | null) => void;
}

const DRAG_THRESHOLD_PX = 3;

export function BoardCanvas({ state, dispatch, onCursor }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<Viewport | null>(null);
  const [hoverPadId, setHoverPadId] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const paletteRef = useRef<Palette | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const frame = useRef(0);

  const { board, index } = state;

  // keep canvas sized to its container (CSS px), with crisp HiDPI pixels
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: Math.floor(width), h: Math.floor(height) });
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  // fit when a board loads, when the user asks, or on first size
  useEffect(() => {
    if (board && size.w > 0) setView(fitBounds(board.bounds, size.w, size.h));
  }, [board, state.fitSeq, size.w > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // zoom to something picked in a list
  useEffect(() => {
    if (!state.focus || size.w === 0) return;
    const b = state.focus.bounds;
    const pad = 4;
    setView(fitBounds({ minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad }, size.w, size.h, 48));
  }, [state.focus?.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  // draw (batched to one frame)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !board || !view || size.w === 0) return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== size.w * dpr || canvas.height !== size.h * dpr) {
        canvas.width = size.w * dpr;
        canvas.height = size.h * dpr;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      paletteRef.current ??= readPalette(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sel = state.selection;
      renderBoard(ctx, board, view, size.w, size.h, {
        visibleSides: state.visibleSides,
        highlightNetId: state.highlightNetId,
        selectedPadId: sel?.kind === 'pad' ? sel.padId : null,
        selectedComponentId:
          sel?.kind === 'component'
            ? sel.componentId
            : sel?.kind === 'pad'
              ? (index?.padsById.get(sel.padId)?.componentId ?? null)
              : null,
        hoverPadId,
      }, paletteRef.current);
    });
  }, [board, index, view, size, state.selection, state.highlightNetId, state.visibleSides, hoverPadId]);

  const localPoint = (e: { clientX: number; clientY: number }): Point => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onWheel = useCallback(
    (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => (v ? zoomAt(v, localPoint(e), Math.exp(-e.deltaY * 0.0015)) : v));
    },
    [],
  );
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => c.removeEventListener('wheel', onWheel);
  }, [onWheel]);

  const onPointerDown = (e: React.PointerEvent) => {
    canvasRef.current?.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      if (!d.moved) setPanning(true);
      d.moved = true;
      d.x = e.clientX;
      d.y = e.clientY;
      setView((v) => (v ? pan(v, dx, dy) : v));
      return;
    }
    if (!view || !index) return;
    const bp = toBoard(view, localPoint(e));
    const pad = index.padAt(bp, state.visibleSides);
    setHoverPadId(pad?.id ?? null);
    let label: string | null = null;
    if (pad) {
      const c = index.componentsById.get(pad.componentId);
      const net = pad.netId ? index.netsById.get(pad.netId)?.name : 'not connected';
      label = `${c?.reference ?? '?'} pin ${pad.number} · ${net}`;
    }
    onCursor(bp, label);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setPanning(false);
    if (!d || d.moved || !view || !index) return;
    const bp = toBoard(view, localPoint(e));
    const pad = index.padAt(bp, state.visibleSides);
    if (pad) return dispatch({ type: 'select', selection: { kind: 'pad', padId: pad.id } });
    const comp = index.componentAt(bp, state.visibleSides);
    if (comp) return dispatch({ type: 'select', selection: { kind: 'component', componentId: comp.id } });
    dispatch({ type: 'select', selection: null });
  };

  return (
    <canvas
      ref={canvasRef}
      className={panning ? 'panning' : undefined}
      tabIndex={0}
      aria-label="Board view. Drag to pan, scroll to zoom, click a pin to trace its net."
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => {
        setHoverPadId(null);
        onCursor(null, null);
      }}
      data-testid="board-canvas"
    />
  );
}
