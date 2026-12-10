/**
 * Format-independent board model.
 *
 * Every format reader (KiCad today; ODB++, IPC-2581 and others later)
 * converts its file into this model. Viewers, search and analysis only ever
 * see this model, so adding a new format never changes the workbench.
 *
 * Units: millimetres. Coordinates: board space, X to the right, Y downwards
 * (the same convention as KiCad and most PCB tools).
 */

/**
 * How trustworthy a record is. Required on every technical record
 * (project rule: never present inferred or unverified data as fact).
 */
export type DataStatus = 'imported' | 'verified' | 'user-created' | 'inferred' | 'unverified';

export interface Provenance {
  /** Where the data came from, e.g. the file name the user opened. */
  source: string;
  /** Machine id of the reader, e.g. `kicad_pcb`. */
  format: string;
  /** Format version as written in the file, e.g. `20240108`. */
  formatVersion: string;
  /** Tool that wrote the file, if stated. */
  generator?: string;
  status: DataStatus;
  importedAt: string;
  /** Licence of the data, when known (e.g. "GPL-3.0" for an open-hardware design). */
  licence?: string;
  /** Where the original design was published. */
  origin?: string;
  attribution?: string;
}

export type BoardSide = 'top' | 'bottom';

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export type PadShape = 'circle' | 'rect' | 'roundrect' | 'oval' | 'trapezoid' | 'custom';
export type PadKind = 'smd' | 'thru_hole' | 'np_thru_hole' | 'connect';

export interface Pad {
  /** Unique within the board: `${componentRef}:${number}` plus an index if duplicated. */
  id: string;
  componentId: string;
  /** Pad/pin number as printed in the footprint, e.g. "1", "A5". */
  number: string;
  /** Absolute centre on the board. */
  position: Point;
  /** Absolute rotation in degrees (counter-clockwise as seen from the top). */
  rotation: number;
  width: number;
  height: number;
  shape: PadShape;
  kind: PadKind;
  /** Copper sides this pad exists on. Through-hole pads are on both. */
  sides: BoardSide[];
  drill?: number;
  /** Net id, or undefined when the file says this pad is unconnected. */
  netId?: string;
  /** Electrical pin type if the file provides it (e.g. "passive", "power_in"). */
  pinType?: string;
  /** Pin function/name if the file provides it (e.g. "VDD"). */
  pinFunction?: string;
}

export interface Component {
  id: string;
  /** Reference designator, e.g. "U2", "C14". */
  reference: string;
  /** Value field, e.g. "220uF", "PIC16F84". */
  value: string;
  /** Library footprint name, e.g. "Package_DIP:DIP-14_W7.62mm". */
  footprint: string;
  description?: string;
  side: BoardSide;
  position: Point;
  rotation: number;
  padIds: string[];
  /** Box around the pads, used for selection and drawing. */
  bounds: Bounds;
}

export interface Net {
  id: string;
  /** Name from the file, e.g. "GND", "VCC", "Net-(D1-K)". */
  name: string;
  padIds: string[];
}

export interface Track {
  start: Point;
  end: Point;
  width: number;
  layer: string;
  netId?: string;
}

export interface Via {
  position: Point;
  diameter: number;
  drill: number;
  netId?: string;
}

export interface OutlineSegment {
  start: Point;
  end: Point;
}

export interface BoardDocument {
  title: string;
  provenance: Provenance;
  copperLayers: string[];
  components: Component[];
  pads: Pad[];
  nets: Net[];
  tracks: Track[];
  vias: Via[];
  /** Board edge (Edge.Cuts), approximated as straight segments. */
  outline: OutlineSegment[];
  bounds: Bounds;
  /** Things the reader skipped or could not interpret. Shown to the user, never hidden. */
  warnings: string[];
}

export function emptyBounds(): Bounds {
  return { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
}

export function extendBounds(b: Bounds, x: number, y: number, pad = 0): void {
  if (x - pad < b.minX) b.minX = x - pad;
  if (y - pad < b.minY) b.minY = y - pad;
  if (x + pad > b.maxX) b.maxX = x + pad;
  if (y + pad > b.maxY) b.maxY = y + pad;
}

export function boundsValid(b: Bounds): boolean {
  return Number.isFinite(b.minX) && Number.isFinite(b.maxX);
}
