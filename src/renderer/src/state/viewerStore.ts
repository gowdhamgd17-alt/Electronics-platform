/**
 * Viewer state: what board is open, what is selected, which sides are shown.
 * One reducer so every panel reads the same truth and changes are traceable.
 */
import { useReducer } from 'react';
import { BoardIndex, type BoardDocument, type BoardSide, type Bounds } from '../../../core';

export type Selection =
  | { kind: 'pad'; padId: string }
  | { kind: 'component'; componentId: string }
  | { kind: 'net'; netId: string }
  | null;

export interface ViewerState {
  board: BoardDocument | null;
  index: BoardIndex | null;
  selection: Selection;
  /** Net drawn highlighted on the canvas. Follows the selection. */
  highlightNetId: string | null;
  visibleSides: ReadonlySet<BoardSide>;
  /** Incrementing request for the canvas to zoom to a box. */
  focus: { bounds: Bounds; seq: number } | null;
  fitSeq: number;
  loading: boolean;
  error: string | null;
}

export type ViewerAction =
  | { type: 'loading' }
  | { type: 'loaded'; board: BoardDocument }
  | { type: 'failed'; error: string }
  | { type: 'dismissError' }
  | { type: 'select'; selection: Selection; focus?: boolean }
  | { type: 'toggleSide'; side: BoardSide }
  | { type: 'fit' };

export const initialState: ViewerState = {
  board: null,
  index: null,
  selection: null,
  highlightNetId: null,
  visibleSides: new Set<BoardSide>(['top', 'bottom']),
  focus: null,
  fitSeq: 0,
  loading: false,
  error: null,
};

function netOf(state: ViewerState, sel: Selection): string | null {
  if (!sel || !state.index) return null;
  if (sel.kind === 'net') return sel.netId;
  if (sel.kind === 'pad') return state.index.padsById.get(sel.padId)?.netId ?? null;
  return null;
}

function boundsOf(state: ViewerState, sel: Selection): Bounds | null {
  const idx = state.index;
  if (!sel || !idx) return null;
  if (sel.kind === 'component') return idx.componentsById.get(sel.componentId)?.bounds ?? null;
  if (sel.kind === 'pad') {
    const p = idx.padsById.get(sel.padId);
    if (!p) return null;
    const r = Math.max(p.width, p.height) * 4;
    return { minX: p.position.x - r, minY: p.position.y - r, maxX: p.position.x + r, maxY: p.position.y + r };
  }
  const s = idx.netSummary(sel.netId);
  if (!s || s.pads.length === 0) return null;
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of s.pads) {
    b.minX = Math.min(b.minX, p.position.x);
    b.minY = Math.min(b.minY, p.position.y);
    b.maxX = Math.max(b.maxX, p.position.x);
    b.maxY = Math.max(b.maxY, p.position.y);
  }
  return b;
}

export function viewerReducer(state: ViewerState, action: ViewerAction): ViewerState {
  switch (action.type) {
    case 'loading':
      return { ...state, loading: true, error: null };
    case 'loaded':
      return {
        ...initialState,
        board: action.board,
        index: new BoardIndex(action.board),
        fitSeq: state.fitSeq + 1,
      };
    case 'failed':
      return { ...state, loading: false, error: action.error };
    case 'dismissError':
      return { ...state, error: null };
    case 'select': {
      const next: ViewerState = { ...state, selection: action.selection, highlightNetId: netOf(state, action.selection) };
      if (action.focus) {
        const b = boundsOf(state, action.selection);
        if (b) next.focus = { bounds: b, seq: (state.focus?.seq ?? 0) + 1 };
      }
      return next;
    }
    case 'toggleSide': {
      const sides = new Set(state.visibleSides);
      if (sides.has(action.side)) sides.delete(action.side);
      else sides.add(action.side);
      if (sides.size === 0) return state; // never hide everything
      return { ...state, visibleSides: sides };
    }
    case 'fit':
      return { ...state, fitSeq: state.fitSeq + 1 };
  }
}

export function useViewerStore() {
  return useReducer(viewerReducer, initialState);
}
