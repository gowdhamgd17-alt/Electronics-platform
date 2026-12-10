/**
 * Device library model: Domain > Brand > Device (model) > Boards.
 *
 * A device can exist with no board at all ("catalog only"). Boards come from
 * three kinds of source, each with its own trust level:
 *  - bundled:  openly licensed board files shipped with the app (Imported)
 *  - file:     a board file the user imported (Imported, by that user)
 *  - photo:    a photo of a real board with labels the user placed (User-created)
 */
import type { DataStatus } from '../model/board';

export type Domain = 'mobile' | 'computer' | 'tv-display' | 'consumer' | 'industrial' | 'custom';

export const DOMAIN_LABEL: Record<Domain, string> = {
  mobile: 'Mobile',
  computer: 'Computer',
  'tv-display': 'TV and display',
  consumer: 'Consumer',
  industrial: 'Industrial',
  custom: 'Custom',
};

export interface BundledSource {
  kind: 'bundled';
  /** Path under /content/boards, e.g. "zerophone-delta/main-back-board.kicad_pcb". */
  path: string;
  licence: string;
  /** Where the original design was published. */
  origin: string;
  attribution: string;
}

export interface FileSource {
  kind: 'file';
  fileName: string;
  /** Key of the stored file text in local storage. */
  storageKey: string;
}

export interface PhotoSource {
  kind: 'photo';
  fileName: string;
  storageKey: string;
}

export type BoardSource = BundledSource | FileSource | PhotoSource;

export interface BoardEntry {
  id: string;
  /** e.g. "Main board", "Charging board". */
  name: string;
  revision?: string;
  status: DataStatus;
  source: BoardSource;
  addedAt: string;
}

export interface DeviceEntry {
  id: string;
  domain: Domain;
  brand: string;
  model: string;
  variant?: string;
  /** Trust in the catalog entry itself (name, brand), separate from any board. */
  status: DataStatus;
  note?: string;
  boards: BoardEntry[];
  /** True for entries shipped with the app (read-only); false for user-added. */
  builtIn: boolean;
}

/** One label placed on a board photo. Coordinates are 0..1 of the image size. */
export interface PhotoLabel {
  id: string;
  x: number;
  y: number;
  label: string;
  note: string;
  status: DataStatus;
  createdAt: string;
}

/** "Samsung Galaxy A14", or "ZeroPhone Delta" when the model already starts with the brand. */
export function deviceTitle(d: Pick<DeviceEntry, 'brand' | 'model' | 'variant'>): string {
  const brand = d.model.toLowerCase().startsWith(d.brand.toLowerCase()) ? '' : d.brand;
  return [brand, d.model, d.variant].filter(Boolean).join(' ');
}

const STATUSES: ReadonlySet<string> = new Set(['imported', 'verified', 'user-created', 'inferred', 'unverified']);
const DOMAINS: ReadonlySet<string> = new Set(Object.keys(DOMAIN_LABEL));

/**
 * Validate catalog data (bundled JSON or user records) before use, so a bad
 * record is reported instead of breaking the app. Returns problems found.
 */
export function validateDevice(d: unknown): string[] {
  const errs: string[] = [];
  const o = d as Partial<DeviceEntry> | null;
  if (!o || typeof o !== 'object') return ['not an object'];
  const where = `device "${o.id ?? '?'}"`;
  if (typeof o.id !== 'string' || !o.id) errs.push(`${where}: missing id`);
  if (typeof o.brand !== 'string' || !o.brand.trim()) errs.push(`${where}: missing brand`);
  if (typeof o.model !== 'string' || !o.model.trim()) errs.push(`${where}: missing model`);
  if (!o.domain || !DOMAINS.has(o.domain)) errs.push(`${where}: unknown domain "${o.domain}"`);
  if (!o.status || !STATUSES.has(o.status)) errs.push(`${where}: unknown status "${o.status}"`);
  if (!Array.isArray(o.boards)) errs.push(`${where}: boards must be a list`);
  else
    for (const b of o.boards) {
      if (!b || typeof b.id !== 'string' || typeof b.name !== 'string') errs.push(`${where}: board without id or name`);
      else if (!STATUSES.has(b.status)) errs.push(`${where}: board "${b.id}" has unknown status`);
      else if (!b.source || !['bundled', 'file', 'photo'].includes(b.source.kind)) errs.push(`${where}: board "${b.id}" has unknown source`);
      else if (b.source.kind === 'bundled' && (!b.source.licence || !b.source.origin))
        errs.push(`${where}: bundled board "${b.id}" must state its licence and origin`);
    }
  return errs;
}

/** Group devices by brand, brands and models sorted naturally. */
export function groupByBrand(devices: DeviceEntry[]): { brand: string; devices: DeviceEntry[] }[] {
  const map = new Map<string, DeviceEntry[]>();
  for (const d of devices) {
    const list = map.get(d.brand);
    if (list) list.push(d);
    else map.set(d.brand, [d]);
  }
  const cmp = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  return [...map.entries()]
    .sort(([a], [b]) => cmp(a, b))
    .map(([brand, list]) => ({ brand, devices: list.sort((a, b) => cmp(a.model + (a.variant ?? ''), b.model + (b.variant ?? ''))) }));
}

/** Case-insensitive match on brand, model, variant or board name. */
export function filterDevices(devices: DeviceEntry[], query: string): DeviceEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return devices;
  const words = q.split(/\s+/);
  return devices.filter((d) => {
    const hay = [d.brand, d.model, d.variant ?? '', ...d.boards.map((b) => b.name)].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
