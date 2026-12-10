/**
 * Device library state: the built-in catalog merged with the user's own
 * devices and boards. User changes to a built-in device (e.g. importing a
 * board for "Samsung Galaxy A14") are stored as an overlay, never by editing
 * the shipped catalog.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import catalogJson from '../../../../content/library/catalog.json';
import { validateDevice, type BoardEntry, type DeviceEntry } from '../../../core/library/types';
import { createIndexedDbStorage, createMemoryStorage, newId, type LibraryStorage } from './storage';

const builtIn: DeviceEntry[] = [];
const catalogProblems: string[] = [];
for (const d of (catalogJson as { devices: unknown[] }).devices) {
  const errs = validateDevice(d);
  if (errs.length) catalogProblems.push(...errs);
  else builtIn.push(d as DeviceEntry);
}

/** Bundled board files, loaded only when opened. */
const bundledBoards = import.meta.glob('../../../../content/boards/**/*.kicad_pcb', { query: '?raw', import: 'default' });

export async function loadBundledBoard(path: string): Promise<string> {
  const key = `../../../../content/boards/${path}`;
  const loader = bundledBoards[key];
  if (!loader) throw new Error(`The bundled board "${path}" is missing from this build.`);
  return (await loader()) as string;
}

let storageSingleton: LibraryStorage | null = null;
export function getStorage(): LibraryStorage {
  if (!storageSingleton) {
    try {
      storageSingleton = typeof indexedDB !== 'undefined' ? createIndexedDbStorage() : createMemoryStorage();
    } catch {
      storageSingleton = createMemoryStorage();
    }
  }
  return storageSingleton;
}

export interface Library {
  devices: DeviceEntry[];
  ready: boolean;
  problems: string[];
  addDevice(input: { brand: string; model: string; variant?: string }): Promise<DeviceEntry>;
  addBoard(deviceId: string, board: Omit<BoardEntry, 'id' | 'addedAt'>, content: Blob | string): Promise<BoardEntry>;
  removeBoard(deviceId: string, boardId: string): Promise<void>;
  removeDevice(deviceId: string): Promise<void>;
}

export function useLibrary(): Library {
  const storage = getStorage();
  // user records: devices they created plus overlays (extra boards) on built-in devices
  const [userRecords, setUserRecords] = useState<DeviceEntry[]>([]);
  const [ready, setReady] = useState(false);
  const [problems, setProblems] = useState<string[]>(catalogProblems);

  useEffect(() => {
    storage
      .listDevices()
      .then((list) => {
        const ok: DeviceEntry[] = [];
        const bad: string[] = [];
        for (const d of list) {
          const errs = validateDevice(d);
          if (errs.length) bad.push(...errs);
          else ok.push(d);
        }
        setUserRecords(ok);
        if (bad.length) setProblems((p) => [...p, ...bad]);
      })
      .catch((e: Error) => setProblems((p) => [...p, `Saved devices could not be loaded: ${e.message}`]))
      .finally(() => setReady(true));
  }, [storage]);

  const devices = useMemo(() => {
    const byId = new Map(builtIn.map((d) => [d.id, { ...d, boards: [...d.boards] }]));
    for (const u of userRecords) {
      const base = byId.get(u.id);
      if (base) base.boards.push(...u.boards); // overlay on a built-in device
      else byId.set(u.id, u);
    }
    return [...byId.values()];
  }, [userRecords]);

  const saveRecord = useCallback(
    async (rec: DeviceEntry) => {
      await storage.putDevice(rec);
      setUserRecords((list) => [...list.filter((d) => d.id !== rec.id), rec]);
    },
    [storage],
  );

  const recordFor = useCallback(
    (deviceId: string): DeviceEntry | undefined => {
      const existing = userRecords.find((d) => d.id === deviceId);
      if (existing) return existing;
      const base = builtIn.find((d) => d.id === deviceId);
      // overlay record: same id and identity, only the user's boards
      return base ? { ...base, boards: [], builtIn: true } : undefined;
    },
    [userRecords],
  );

  return {
    devices,
    ready,
    problems,
    async addDevice({ brand, model, variant }) {
      const b = brand.trim();
      const m = model.trim();
      if (!b || !m) throw new Error('Brand and model are both required.');
      const dup = devices.find(
        (d) => d.brand.toLowerCase() === b.toLowerCase() && d.model.toLowerCase() === m.toLowerCase() && (d.variant ?? '').toLowerCase() === (variant ?? '').trim().toLowerCase(),
      );
      if (dup) throw new Error(`"${[b, m, variant].filter(Boolean).join(' ')}" is already in the library.`);
      const rec: DeviceEntry = {
        id: newId('dev'),
        domain: 'mobile',
        brand: b,
        model: m,
        variant: variant?.trim() || undefined,
        status: 'user-created',
        builtIn: false,
        boards: [],
      };
      await saveRecord(rec);
      return rec;
    },
    async addBoard(deviceId, board, content) {
      const rec = recordFor(deviceId);
      if (!rec) throw new Error('That device no longer exists.');
      if (board.source.kind === 'bundled') throw new Error('Bundled boards cannot be added at run time.');
      await storage.putBlob(board.source.storageKey, content);
      const entry: BoardEntry = { ...board, id: newId('board'), addedAt: new Date().toISOString() };
      await saveRecord({ ...rec, boards: [...rec.boards, entry] });
      return entry;
    },
    async removeBoard(deviceId, boardId) {
      const rec = userRecords.find((d) => d.id === deviceId);
      const board = rec?.boards.find((b) => b.id === boardId);
      if (!rec || !board) throw new Error('Only boards you added can be removed.');
      if (board.source.kind !== 'bundled') await storage.deleteBlob(board.source.storageKey);
      await saveRecord({ ...rec, boards: rec.boards.filter((b) => b.id !== boardId) });
    },
    async removeDevice(deviceId) {
      const rec = userRecords.find((d) => d.id === deviceId);
      if (!rec || rec.builtIn) throw new Error('Built-in devices cannot be removed.');
      for (const b of rec.boards) if (b.source.kind !== 'bundled') await storage.deleteBlob(b.source.storageKey);
      await storage.deleteDevice(deviceId);
      setUserRecords((list) => list.filter((d) => d.id !== deviceId));
    },
  };
}
