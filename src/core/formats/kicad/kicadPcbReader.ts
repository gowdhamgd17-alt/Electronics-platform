/**
 * Reader for KiCad PCB files (`.kicad_pcb`), KiCad 4 to 10.
 * KiCad 4 and 5 ("legacy") call footprints `module` and store arcs by centre
 * and angle; KiCad 6+ use `footprint` and three-point arcs. Both are read.
 *
 * KiCad's file format is openly documented
 * (https://dev-docs.kicad.org/en/file-formats/sexpr-pcb/), which is why it is
 * our first supported format: we can read it accurately and legally.
 *
 * What we read: footprints (components), pads and their nets, tracks, vias,
 * and the board outline. Nets come straight from the file; nothing is
 * guessed. Anything we skip is listed in `warnings`.
 */
import {
  parseSExpr,
  child,
  children,
  head,
  isList,
  num,
  str,
  type SList,
} from '../../sexpr/parser';
import {
  emptyBounds,
  extendBounds,
  boundsValid,
  type BoardDocument,
  type BoardSide,
  type Component,
  type Net,
  type OutlineSegment,
  type Pad,
  type PadKind,
  type PadShape,
  type Point,
  type Track,
  type Via,
} from '../../model/board';
import { localToBoard, rectCorners } from '../../geometry/transform';

/** First file version written by KiCad 6.0 (footprints instead of modules). */
export const KICAD6_VERSION = 20211014;
/** KiCad 4.0 wrote "(version 4)"; older files are not supported. */
export const MIN_SUPPORTED_VERSION = 4;

export class BoardFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BoardFileError';
  }
}

export interface ReadOptions {
  /** Shown as the data source, normally the file name. */
  sourceName: string;
  /** Injected for deterministic tests. */
  now?: () => Date;
}

const PAD_SHAPES: ReadonlySet<string> = new Set(['circle', 'rect', 'roundrect', 'oval', 'trapezoid', 'custom']);
const PAD_KINDS: ReadonlySet<string> = new Set(['smd', 'thru_hole', 'np_thru_hole', 'connect']);

export function readKicadPcb(text: string, options: ReadOptions): BoardDocument {
  let root: SList;
  try {
    root = parseSExpr(text);
  } catch (e) {
    throw new BoardFileError(`This file could not be read as a KiCad board: ${(e as Error).message}`);
  }
  if (head(root) !== 'kicad_pcb') {
    throw new BoardFileError('This is not a KiCad PCB file (it does not start with "kicad_pcb").');
  }

  const versionNode = child(root, 'version');
  const version = num(versionNode?.items[1]);
  if (version === undefined) throw new BoardFileError('The file has no format version, so it cannot be read safely.');
  if (version < MIN_SUPPORTED_VERSION) {
    throw new BoardFileError(
      `This board was saved by a very old KiCad version (format ${version}). Open and re-save it in a newer KiCad, then try again.`,
    );
  }
  const legacy = version < KICAD6_VERSION;

  const warnings: string[] = [];
  const generator = str(child(root, 'generator')?.items[1]);
  const titleBlock = child(root, 'title_block');
  const title = str(titleBlock && child(titleBlock, 'title')?.items[1]) || options.sourceName;

  // ---- layers ----
  const copperLayers: string[] = [];
  const layersNode = child(root, 'layers');
  if (layersNode) {
    for (const l of layersNode.items) {
      if (!isList(l)) continue;
      const name = str(l.items[1]);
      const type = str(l.items[2]);
      if (name && name.endsWith('.Cu') && type !== 'user') copperLayers.push(name);
    }
  }

  // ---- nets ----
  // KiCad <= 9 lists nets at the top level as (net <number> "<name>") and pads
  // refer to (net <number> "<name>"). KiCad 10 drops the numbers and pads say
  // (net "<name>"). In both cases the name is the stable identity.
  // Tracks and vias in the older format carry only the number: (net 3).
  const netsByName = new Map<string, Net>();
  const netNameByNumber = new Map<number, string>();
  for (const n of children(root, 'net')) {
    const number = num(n.items[1]);
    const name = str(n.items[2]);
    if (number !== undefined && name !== undefined) netNameByNumber.set(number, name);
  }
  const netFromNode = (n: SList | undefined): Net | undefined => {
    if (!n) return undefined;
    const first = n.items[1];
    let name: string | undefined;
    if (typeof first === 'number') {
      name = netNameByNumber.get(first) ?? str(n.items[2]);
      if (name === undefined) {
        warnings.push(`Net number ${first} is used but never defined in the file; that item is shown as unconnected.`);
        return undefined;
      }
    } else {
      name = str(first);
    }
    if (name === undefined || name === '') return undefined; // "" = not connected
    let net = netsByName.get(name);
    if (!net) {
      net = { id: name, name, padIds: [] };
      netsByName.set(name, net);
    }
    return net;
  };
  for (const n of children(root, 'net')) netFromNode(n);

  // ---- footprints and pads ----
  const components: Component[] = [];
  const pads: Pad[] = [];
  const boardBounds = emptyBounds();
  let unnamed = 0;

  for (const fp of [...children(root, 'footprint'), ...children(root, 'module')]) {
    const footprintName = str(fp.items[1]) ?? '';
    const side: BoardSide = str(child(fp, 'layer')?.items[1]) === 'B.Cu' ? 'bottom' : 'top';
    const at = child(fp, 'at');
    const origin: Point = { x: num(at?.items[1]) ?? 0, y: num(at?.items[2]) ?? 0 };
    const fpRot = num(at?.items[3]) ?? 0;

    // KiCad 8+: (property "Reference" "U1"); KiCad 6-7: (fp_text reference "U1")
    const prop = (key: string): string | undefined => {
      for (const p of children(fp, 'property')) if (str(p.items[1]) === key) return str(p.items[2]);
      for (const t of children(fp, 'fp_text')) if (str(t.items[1]) === key.toLowerCase()) return str(t.items[2]);
      return undefined;
    };
    const reference = prop('Reference') || `?${++unnamed}`;
    const componentId = `c${components.length}`;
    const component: Component = {
      id: componentId,
      reference,
      value: prop('Value') ?? '',
      footprint: footprintName,
      description: str(child(fp, 'descr')?.items[1]),
      side,
      position: origin,
      rotation: fpRot,
      padIds: [],
      bounds: emptyBounds(),
    };

    const seenNumbers = new Map<string, number>();
    for (const p of children(fp, 'pad')) {
      const number = str(p.items[1]) ?? '';
      const kindRaw = str(p.items[2]) ?? '';
      const shapeRaw = str(p.items[3]) ?? '';
      const kind: PadKind = PAD_KINDS.has(kindRaw) ? (kindRaw as PadKind) : 'smd';
      const shape: PadShape = PAD_SHAPES.has(shapeRaw) ? (shapeRaw as PadShape) : 'custom';
      if (!PAD_KINDS.has(kindRaw)) warnings.push(`${reference} pad ${number}: unknown pad type "${kindRaw}", treated as surface-mount.`);

      const pAt = child(p, 'at');
      const local: Point = { x: num(pAt?.items[1]) ?? 0, y: num(pAt?.items[2]) ?? 0 };
      // The pad angle in the file is absolute (it already includes the
      // footprint rotation); when it is missing the pad is at 0°.
      const padRot = num(pAt?.items[3]) ?? 0;
      const position = localToBoard(local, origin, fpRot);
      const size = child(p, 'size');
      const width = num(size?.items[1]) ?? 0;
      const height = num(size?.items[2]) ?? width;

      const drillNode = child(p, 'drill');
      let drill: number | undefined;
      if (drillNode) {
        const d = drillNode.items.slice(1).filter((x): x is number => typeof x === 'number');
        drill = d.length ? Math.min(...d) : undefined;
      }

      const layerNames = (child(p, 'layers')?.items.slice(1) ?? []).map((x) => str(x) ?? '');
      const sides = new Set<BoardSide>();
      for (const ln of layerNames) {
        if (ln === '*.Cu' || ln === 'F&B.Cu') {
          sides.add('top');
          sides.add('bottom');
        } else if (ln === 'F.Cu') sides.add('top');
        else if (ln === 'B.Cu') sides.add('bottom');
      }
      if (sides.size === 0) sides.add(side);

      const dup = seenNumbers.get(number) ?? 0;
      seenNumbers.set(number, dup + 1);
      const padId = `${componentId}:${number}${dup ? `#${dup}` : ''}`;
      const net = netFromNode(child(p, 'net'));

      const pad: Pad = {
        id: padId,
        componentId,
        number,
        position,
        rotation: padRot,
        width,
        height,
        shape,
        kind,
        sides: [...sides],
        drill,
        netId: net?.id,
        pinType: str(child(p, 'pintype')?.items[1]),
        pinFunction: str(child(p, 'pinfunction')?.items[1]),
      };
      pads.push(pad);
      component.padIds.push(padId);
      net?.padIds.push(padId);
      for (const c of rectCorners(position, width, height, padRot)) {
        extendBounds(component.bounds, c.x, c.y);
        extendBounds(boardBounds, c.x, c.y);
      }
    }
    if (!boundsValid(component.bounds)) {
      // footprints without pads (logos, mounting marks): give them a small box
      extendBounds(component.bounds, origin.x, origin.y, 0.5);
    }
    components.push(component);
  }

  // ---- tracks and vias ----
  const netIdOf = (node: SList): string | undefined => netFromNode(child(node, 'net'))?.id;
  const pointOf = (node: SList | undefined): Point => ({ x: num(node?.items[1]) ?? 0, y: num(node?.items[2]) ?? 0 });

  const tracks: Track[] = [];
  for (const s of children(root, 'segment')) {
    tracks.push({
      start: pointOf(child(s, 'start')),
      end: pointOf(child(s, 'end')),
      width: num(child(s, 'width')?.items[1]) ?? 0.2,
      layer: str(child(s, 'layer')?.items[1]) ?? '',
      netId: netIdOf(s),
    });
  }
  for (const a of children(root, 'arc')) {
    // curved track: drawn as two straight pieces through its midpoint (display only)
    const start = pointOf(child(a, 'start'));
    const mid = pointOf(child(a, 'mid'));
    const end = pointOf(child(a, 'end'));
    const width = num(child(a, 'width')?.items[1]) ?? 0.2;
    const layer = str(child(a, 'layer')?.items[1]) ?? '';
    const netId = netIdOf(a);
    tracks.push({ start, end: mid, width, layer, netId }, { start: mid, end, width, layer, netId });
  }
  for (const t of tracks) {
    extendBounds(boardBounds, t.start.x, t.start.y);
    extendBounds(boardBounds, t.end.x, t.end.y);
  }

  const vias: Via[] = children(root, 'via').map((v) => ({
    position: pointOf(child(v, 'at')),
    diameter: num(child(v, 'size')?.items[1]) ?? 0.6,
    drill: num(child(v, 'drill')?.items[1]) ?? 0.3,
    netId: netIdOf(v),
  }));

  // ---- board outline (Edge.Cuts) ----
  const outline: OutlineSegment[] = [];
  const skippedOutline = new Set<string>();
  for (const g of root.items) {
    if (!isList(g)) continue;
    const kind = head(g);
    if (!kind?.startsWith('gr_')) continue;
    if (str(child(g, 'layer')?.items[1]) !== 'Edge.Cuts') continue;
    if (kind === 'gr_line') {
      outline.push({ start: pointOf(child(g, 'start')), end: pointOf(child(g, 'end')) });
    } else if (kind === 'gr_rect') {
      const s = pointOf(child(g, 'start'));
      const e = pointOf(child(g, 'end'));
      const c = [s, { x: e.x, y: s.y }, e, { x: s.x, y: e.y }];
      for (let i = 0; i < 4; i++) outline.push({ start: c[i], end: c[(i + 1) % 4] });
    } else if (kind === 'gr_arc' && legacy) {
      // legacy: (start = centre) (end = arc start point) (angle = sweep in degrees)
      const c = pointOf(child(g, 'start'));
      const s = pointOf(child(g, 'end'));
      const sweep = ((num(child(g, 'angle')?.items[1]) ?? 0) * Math.PI) / 180;
      const rot = (a: number): Point => ({
        x: c.x + (s.x - c.x) * Math.cos(a) - (s.y - c.y) * Math.sin(a),
        y: c.y + (s.x - c.x) * Math.sin(a) + (s.y - c.y) * Math.cos(a),
      });
      outline.push(...arcSegments(s, rot(sweep / 2), rot(sweep)));
    } else if (kind === 'gr_arc') {
      const s = pointOf(child(g, 'start'));
      const m = pointOf(child(g, 'mid'));
      const e = pointOf(child(g, 'end'));
      outline.push(...arcSegments(s, m, e));
    } else if (kind === 'gr_circle') {
      const c = pointOf(child(g, 'center'));
      const e = pointOf(child(g, 'end'));
      const r = Math.hypot(e.x - c.x, e.y - c.y);
      const n = 48;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2;
        const a1 = ((i + 1) / n) * Math.PI * 2;
        outline.push({
          start: { x: c.x + r * Math.cos(a0), y: c.y + r * Math.sin(a0) },
          end: { x: c.x + r * Math.cos(a1), y: c.y + r * Math.sin(a1) },
        });
      }
    } else if (kind === 'gr_poly') {
      const pts = child(g, 'pts');
      const xy = pts ? children(pts, 'xy').map(pointOf) : [];
      for (let i = 0; i < xy.length; i++) outline.push({ start: xy[i], end: xy[(i + 1) % xy.length] });
    } else {
      skippedOutline.add(kind);
    }
  }
  for (const k of skippedOutline) warnings.push(`Board outline element "${k}" is not displayed yet.`);
  for (const s of outline) {
    extendBounds(boardBounds, s.start.x, s.start.y);
    extendBounds(boardBounds, s.end.x, s.end.y);
  }

  const zones = children(root, 'zone').length;
  if (zones > 0) warnings.push(`${zones} copper zone(s) (filled areas) are not displayed yet. Their nets are still listed.`);

  if (!boundsValid(boardBounds)) extendBounds(boardBounds, 0, 0, 10);

  return {
    title,
    provenance: {
      source: options.sourceName,
      format: 'kicad_pcb',
      formatVersion: String(version),
      generator,
      status: 'imported',
      importedAt: (options.now?.() ?? new Date()).toISOString(),
    },
    copperLayers,
    components,
    pads,
    nets: [...netsByName.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    tracks,
    vias,
    outline,
    bounds: boardBounds,
    warnings,
  };
}

/** Approximate a three-point arc with short straight segments. */
function arcSegments(s: Point, m: Point, e: Point): OutlineSegment[] {
  const d = 2 * (s.x * (m.y - e.y) + m.x * (e.y - s.y) + e.x * (s.y - m.y));
  if (Math.abs(d) < 1e-9) return [{ start: s, end: e }];
  const ss = s.x * s.x + s.y * s.y;
  const mm = m.x * m.x + m.y * m.y;
  const ee = e.x * e.x + e.y * e.y;
  const cx = (ss * (m.y - e.y) + mm * (e.y - s.y) + ee * (s.y - m.y)) / d;
  const cy = (ss * (e.x - m.x) + mm * (s.x - e.x) + ee * (m.x - s.x)) / d;
  const r = Math.hypot(s.x - cx, s.y - cy);
  const a0 = Math.atan2(s.y - cy, s.x - cx);
  const am = Math.atan2(m.y - cy, m.x - cx);
  let a1 = Math.atan2(e.y - cy, e.x - cx);
  // choose the sweep direction that passes through the midpoint
  const norm = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const ccw = norm(am - a0) < norm(a1 - a0);
  let sweep = ccw ? norm(a1 - a0) : -norm(a0 - a1);
  if (sweep === 0) sweep = 2 * Math.PI;
  a1 = a0 + sweep;
  const n = Math.max(4, Math.ceil(Math.abs(sweep) / (Math.PI / 24)));
  const out: OutlineSegment[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = a0 + (sweep * i) / n;
    const t1 = a0 + (sweep * (i + 1)) / n;
    out.push({
      start: { x: cx + r * Math.cos(t0), y: cy + r * Math.sin(t0) },
      end: { x: cx + r * Math.cos(t1), y: cy + r * Math.sin(t1) },
    });
  }
  return out;
}
