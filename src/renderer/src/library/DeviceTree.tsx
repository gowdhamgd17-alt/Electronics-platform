/** Devices tab: brand > device > boards, with search and "Add device". */
import { useMemo, useState } from 'react';
import { filterDevices, groupByBrand, type DeviceEntry } from '../../../core/library/types';
import type { Library } from './useLibrary';

export interface NavTarget {
  deviceId: string;
  boardId?: string;
}

interface Props {
  library: Library;
  current: NavTarget | null;
  onOpenDevice(deviceId: string): void;
  onOpenBoard(deviceId: string, boardId: string): void;
}

export function DeviceTree({ library, current, onOpenDevice, onOpenBoard }: Props) {
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const groups = useMemo(() => groupByBrand(filterDevices(library.devices, query)), [library.devices, query]);
  const total = library.devices.length;

  const toggle = (brand: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      if (n.has(brand)) n.delete(brand);
      else n.add(brand);
      return n;
    });

  return (
    <>
      <div style={{ display: 'flex', gap: 6, margin: 8 }}>
        <input
          className="search"
          style={{ margin: 0, flex: 1 }}
          placeholder="Find device or board…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setQuery('');
            if (e.key === 'Enter' && groups[0]) onOpenDevice(groups[0].devices[0].id);
          }}
          aria-label="Search devices"
          spellCheck={false}
          data-testid="device-search"
        />
        <button className="btn" style={{ border: "1px solid var(--border-strong)", whiteSpace: "nowrap" }} onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
          + Add
        </button>
      </div>
      {adding && <AddDeviceForm library={library} onDone={(d) => { setAdding(false); if (d) onOpenDevice(d.id); }} />}
      <div className="list" role="tree" aria-label="Devices">
        {!library.ready && <div className="empty-note">Loading library…</div>}
        {library.ready && groups.length === 0 && (
          <div className="empty-note">{query ? `No devices match “${query}”.` : 'No devices yet.'}</div>
        )}
        {groups.map((g) => (
          <div key={g.brand} role="group">
            <button className="tree-brand" onClick={() => toggle(g.brand)} aria-expanded={!collapsed.has(g.brand)}>
              <span className="caret">{collapsed.has(g.brand) ? '▸' : '▾'}</span>
              {g.brand}
              <span className="count mono">{g.devices.length}</span>
            </button>
            {!collapsed.has(g.brand) &&
              g.devices.map((d) => (
                <DeviceRow key={d.id} d={d} current={current} onOpenDevice={onOpenDevice} onOpenBoard={onOpenBoard} />
              ))}
          </div>
        ))}
      </div>
      <div className="tree-foot">{total} devices · boards only from your files or open designs</div>
    </>
  );
}

function DeviceRow({ d, current, onOpenDevice, onOpenBoard }: { d: DeviceEntry } & Omit<Props, 'library'>) {
  const isCurrent = current?.deviceId === d.id;
  const n = d.boards.length;
  return (
    <>
      <button
        className="tree-device"
        role="treeitem"
        aria-selected={isCurrent && !current?.boardId}
        onClick={() => onOpenDevice(d.id)}
        title={[d.model, d.variant].filter(Boolean).join(' ')}
      >
        <span className="name">{[d.model, d.variant].filter(Boolean).join(' ')}</span>
        <span className={`badge ${n ? 'has' : 'none'}`}>{n ? `${n} board${n > 1 ? 's' : ''}` : 'No board'}</span>
      </button>
      {(isCurrent || n > 0) &&
        d.boards.map((b) => (
          <button
            key={b.id}
            className="tree-board"
            role="treeitem"
            aria-selected={current?.boardId === b.id}
            onClick={() => onOpenBoard(d.id, b.id)}
          >
            <span className="kind">{b.source.kind === 'photo' ? 'Photo' : 'PCB'}</span>
            <span className="name">{b.name}</span>
          </button>
        ))}
    </>
  );
}

function AddDeviceForm({ library, onDone }: { library: Library; onDone(d: DeviceEntry | null): void }) {
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [variant, setVariant] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(await library.addDevice({ brand, model, variant }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="add-form" onSubmit={submit} aria-label="Add device">
      <label>Brand<input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="e.g. Samsung" autoFocus required maxLength={60} /></label>
      <label>Model<input value={model} onChange={(e) => setModel(e.target.value)} placeholder="e.g. Galaxy A15" required maxLength={80} /></label>
      <label>Variant <span className="muted">(optional)</span><input value={variant} onChange={(e) => setVariant(e.target.value)} placeholder="e.g. SM-A155F" maxLength={60} /></label>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="btn primary" type="submit" disabled={busy}>Add device</button>
        <button className="btn" type="button" onClick={() => onDone(null)}>Cancel</button>
      </div>
    </form>
  );
}
