/**
 * Fast lookups over a board: "which net is this pin on?", "what else is on
 * that net?", "find U2". The viewer and search use this instead of scanning
 * arrays each time, which matters on boards with thousands of parts.
 */
import type { BoardDocument, Component, Net, Pad, Point } from '../model/board';
import { pointInRotatedRect } from '../geometry/transform';

export interface NetSummary {
  net: Net;
  pads: Pad[];
  /** Components that have at least one pad on this net, each listed once. */
  components: Component[];
}

export class BoardIndex {
  readonly padsById = new Map<string, Pad>();
  readonly componentsById = new Map<string, Component>();
  readonly componentsByRef = new Map<string, Component[]>();
  readonly netsById = new Map<string, Net>();
  private readonly grid = new Map<string, Pad[]>();
  private readonly cell: number;

  constructor(readonly board: BoardDocument, cellSizeMm = 2) {
    this.cell = cellSizeMm;
    for (const c of board.components) {
      this.componentsById.set(c.id, c);
      const key = c.reference.toUpperCase();
      const list = this.componentsByRef.get(key);
      if (list) list.push(c);
      else this.componentsByRef.set(key, [c]);
    }
    for (const n of board.nets) this.netsById.set(n.id, n);
    for (const p of board.pads) {
      this.padsById.set(p.id, p);
      // put each pad in every grid cell its bounding circle touches
      const r = Math.hypot(p.width, p.height) / 2;
      const x0 = Math.floor((p.position.x - r) / this.cell);
      const x1 = Math.floor((p.position.x + r) / this.cell);
      const y0 = Math.floor((p.position.y - r) / this.cell);
      const y1 = Math.floor((p.position.y + r) / this.cell);
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const k = `${x},${y}`;
          const cellPads = this.grid.get(k);
          if (cellPads) cellPads.push(p);
          else this.grid.set(k, [p]);
        }
    }
  }

  netSummary(netId: string): NetSummary | undefined {
    const net = this.netsById.get(netId);
    if (!net) return undefined;
    const pads = net.padIds.map((id) => this.padsById.get(id)).filter((p): p is Pad => !!p);
    const seen = new Set<string>();
    const components: Component[] = [];
    for (const p of pads) {
      if (seen.has(p.componentId)) continue;
      seen.add(p.componentId);
      const c = this.componentsById.get(p.componentId);
      if (c) components.push(c);
    }
    components.sort((a, b) => a.reference.localeCompare(b.reference, undefined, { numeric: true }));
    return { net, pads, components };
  }

  padsOf(componentId: string): Pad[] {
    const c = this.componentsById.get(componentId);
    if (!c) return [];
    return c.padIds.map((id) => this.padsById.get(id)).filter((p): p is Pad => !!p);
  }

  /** Topmost pad under a board-space point, limited to visible sides. */
  padAt(pt: Point, visibleSides: ReadonlySet<'top' | 'bottom'>): Pad | undefined {
    const k = `${Math.floor(pt.x / this.cell)},${Math.floor(pt.y / this.cell)}`;
    const candidates = this.grid.get(k);
    if (!candidates) return undefined;
    let best: Pad | undefined;
    let bestArea = Infinity;
    for (const p of candidates) {
      if (!p.sides.some((s) => visibleSides.has(s))) continue;
      if (!pointInRotatedRect(pt, p.position, p.width, p.height, p.rotation)) continue;
      const area = p.width * p.height;
      if (area < bestArea) {
        best = p;
        bestArea = area;
      }
    }
    return best;
  }

  /** Smallest component whose box contains the point, limited to visible sides. */
  componentAt(pt: Point, visibleSides: ReadonlySet<'top' | 'bottom'>): Component | undefined {
    let best: Component | undefined;
    let bestArea = Infinity;
    for (const c of this.board.components) {
      if (!visibleSides.has(c.side)) continue;
      const b = c.bounds;
      if (pt.x < b.minX || pt.x > b.maxX || pt.y < b.minY || pt.y > b.maxY) continue;
      const area = (b.maxX - b.minX) * (b.maxY - b.minY);
      if (area < bestArea) {
        best = c;
        bestArea = area;
      }
    }
    return best;
  }

  /**
   * Search components by reference (exact match ranks first), value or
   * footprint, and nets by name. Case-insensitive.
   */
  search(query: string, limit = 50): { components: Component[]; nets: Net[] } {
    const q = query.trim().toUpperCase();
    if (!q) return { components: [], nets: [] };
    const exact = this.componentsByRef.get(q) ?? [];
    const rest: Component[] = [];
    for (const c of this.board.components) {
      if (exact.includes(c)) continue;
      if (
        c.reference.toUpperCase().includes(q) ||
        c.value.toUpperCase().includes(q) ||
        c.footprint.toUpperCase().includes(q)
      )
        rest.push(c);
    }
    rest.sort((a, b) => a.reference.localeCompare(b.reference, undefined, { numeric: true }));
    const nets = this.board.nets.filter((n) => n.name.toUpperCase().includes(q)).slice(0, limit);
    return { components: [...exact, ...rest].slice(0, limit), nets };
  }
}
