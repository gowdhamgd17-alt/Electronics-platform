/**
 * Local storage for user data: devices the user added, board files they
 * imported, board photos and the labels placed on them.
 *
 * Uses IndexedDB, which works both in the desktop app (stored in the app's
 * profile folder) and in the browser version. This sits behind a small
 * interface so it can move to SQLite or a server later without UI changes.
 */
import type { DeviceEntry, PhotoLabel } from '../../../core/library/types';

const DB_NAME = 'electronics-platform';
const DB_VERSION = 1;
const DEVICES = 'devices';
const BLOBS = 'blobs';
const LABELS = 'photoLabels';

export interface LibraryStorage {
  listDevices(): Promise<DeviceEntry[]>;
  putDevice(d: DeviceEntry): Promise<void>;
  deleteDevice(id: string): Promise<void>;
  putBlob(key: string, value: Blob | string): Promise<void>;
  getBlob(key: string): Promise<Blob | string | undefined>;
  deleteBlob(key: string): Promise<void>;
  getLabels(boardKey: string): Promise<PhotoLabel[]>;
  putLabels(boardKey: string, labels: PhotoLabel[]): Promise<void>;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DEVICES)) db.createObjectStore(DEVICES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(BLOBS)) db.createObjectStore(BLOBS);
      if (!db.objectStoreNames.contains(LABELS)) db.createObjectStore(LABELS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Local storage could not be opened.'));
  });
}

function run<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error ?? new Error('Local storage operation failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('Local storage operation was cancelled (the disk may be full).'));
  });
}

export function createIndexedDbStorage(): LibraryStorage {
  let dbp: Promise<IDBDatabase> | null = null;
  const db = () => (dbp ??= open());
  return {
    async listDevices() {
      return (await run(await db(), DEVICES, 'readonly', (s) => s.getAll())) as DeviceEntry[];
    },
    async putDevice(d) {
      await run(await db(), DEVICES, 'readwrite', (s) => s.put(d));
    },
    async deleteDevice(id) {
      await run(await db(), DEVICES, 'readwrite', (s) => s.delete(id));
    },
    async putBlob(key, value) {
      await run(await db(), BLOBS, 'readwrite', (s) => s.put(value, key));
    },
    async getBlob(key) {
      return (await run(await db(), BLOBS, 'readonly', (s) => s.get(key))) as Blob | string | undefined;
    },
    async deleteBlob(key) {
      await run(await db(), BLOBS, 'readwrite', (s) => s.delete(key));
    },
    async getLabels(boardKey) {
      return ((await run(await db(), LABELS, 'readonly', (s) => s.get(boardKey))) as PhotoLabel[] | undefined) ?? [];
    },
    async putLabels(boardKey, labels) {
      await run(await db(), LABELS, 'readwrite', (s) => s.put(labels, boardKey));
    },
  };
}

/** Fallback when IndexedDB is unavailable (e.g. blocked by the browser): data lasts until the page closes. */
export function createMemoryStorage(): LibraryStorage {
  const devices = new Map<string, DeviceEntry>();
  const blobs = new Map<string, Blob | string>();
  const labels = new Map<string, PhotoLabel[]>();
  return {
    listDevices: async () => [...devices.values()],
    putDevice: async (d) => void devices.set(d.id, d),
    deleteDevice: async (id) => void devices.delete(id),
    putBlob: async (k, v) => void blobs.set(k, v),
    getBlob: async (k) => blobs.get(k),
    deleteBlob: async (k) => void blobs.delete(k),
    getLabels: async (k) => labels.get(k) ?? [],
    putLabels: async (k, l) => void labels.set(k, l),
  };
}

export function newId(prefix: string): string {
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  return `${prefix}-${rnd}`;
}
