/**
 * Board photo map: a photo of a real board where users place labels on parts
 * (e.g. "PMIC", "Charging IC"). Labels are user knowledge, not electrical
 * data: they carry the User-created status and never create nets.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PhotoLabel } from '../../../core/library/types';
import { getStorage } from './useLibrary';
import { newId } from './storage';
import { StatusChip } from './StatusChip';

export function usePhotoLabels(storageKey: string | null) {
  const [labels, setLabels] = useState<PhotoLabel[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setLabels([]);
    if (!storageKey) return;
    getStorage()
      .getLabels(storageKey)
      .then(setLabels)
      .catch((e: Error) => setError(`Labels could not be loaded: ${e.message}`));
  }, [storageKey]);
  const save = useCallback(
    (next: PhotoLabel[]) => {
      setLabels(next);
      if (storageKey) getStorage().putLabels(storageKey, next).catch((e: Error) => setError(`Labels could not be saved: ${e.message}`));
    },
    [storageKey],
  );
  return { labels, save, error };
}

interface ViewProps {
  storageKey: string;
  labels: PhotoLabel[];
  selectedId: string | null;
  onSelect(id: string | null): void;
  onAdd(x: number, y: number): void;
}

export function PhotoMapView({ storageKey, labels, selectedId, onSelect, onAdd }: ViewProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [natural, setNatural] = useState({ w: 0, h: 0 });
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  useEffect(() => {
    let revoke: string | null = null;
    getStorage()
      .getBlob(storageKey)
      .then((b) => {
        if (!(b instanceof Blob)) throw new Error('The photo is missing from local storage.');
        revoke = URL.createObjectURL(b);
        setUrl(revoke);
      })
      .catch((e: Error) => setLoadError(e.message));
    return () => {
      if (revoke) URL.revokeObjectURL(revoke);
    };
  }, [storageKey]);

  const fit = useCallback(() => {
    const el = box.current;
    if (!el || !natural.w) return;
    const s = Math.min((el.clientWidth - 48) / natural.w, (el.clientHeight - 48) / natural.h);
    setView({ scale: s, x: (el.clientWidth - natural.w * s) / 2, y: (el.clientHeight - natural.h * s) / 2 });
  }, [natural]);
  useEffect(fit, [fit]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (e.key.toLowerCase() === 'l') setPlacing((p) => !p);
      if (e.key.toLowerCase() === 'f') fit();
      if (e.key === 'Escape') setPlacing(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fit]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      setView((v) => {
        const s = Math.min(40, Math.max(0.05, v.scale * Math.exp(-e.deltaY * 0.0015)));
        const k = s / v.scale;
        return { scale: s, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const toImage = (clientX: number, clientY: number) => {
    const r = box.current!.getBoundingClientRect();
    return { x: (clientX - r.left - view.x) / view.scale / natural.w, y: (clientY - r.top - view.y) / view.scale / natural.h };
  };

  if (loadError) return <div className="welcome"><p>{loadError}</p></div>;

  return (
    <div
      ref={box}
      className={`photo-map${placing ? ' placing' : ''}`}
      data-testid="photo-map"
      onPointerDown={(e) => {
        // let buttons and markers receive their own clicks (capturing would steal them)
        if ((e.target as HTMLElement).closest('button')) return;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < 3) return;
        d.moved = true;
        d.x = e.clientX;
        d.y = e.clientY;
        setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!d || d.moved || !natural.w) return;
        const p = toImage(e.clientX, e.clientY);
        if (placing && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) {
          onAdd(p.x, p.y);
          setPlacing(false);
        } else onSelect(null);
      }}
    >
      {url && (
        <div className="photo-layer" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
          <img
            src={url}
            alt="Board photo"
            draggable={false}
            onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          />
          {labels.map((l) => (
            <button
              key={l.id}
              className="pin-marker"
              aria-selected={l.id === selectedId}
              style={{ left: l.x * natural.w, top: l.y * natural.h, transform: `translate(-50%, -100%) scale(${1 / view.scale})` }}
              onClick={() => onSelect(l.id)}
              title={l.label}
            >
              {l.label || 'Untitled'}
            </button>
          ))}
        </div>
      )}
      <div className="photo-toolbar">
        <button className="btn" aria-pressed={placing} onClick={() => setPlacing((p) => !p)}>
          {placing ? 'Click the photo to place a label' : 'Add label'} <kbd>L</kbd>
        </button>
        <button className="btn" onClick={fit}>Fit <kbd>F</kbd></button>
      </div>
      <div className="photo-banner">Photo map: labels are placed by people and are not electrical data.</div>
    </div>
  );
}

interface PanelProps {
  title: string;
  fileName: string;
  labels: PhotoLabel[];
  selectedId: string | null;
  error: string | null;
  onSelect(id: string | null): void;
  onChange(next: PhotoLabel[]): void;
}

export function PhotoLabelsPanel({ title, fileName, labels, selectedId, error, onSelect, onChange }: PanelProps) {
  const sel = labels.find((l) => l.id === selectedId) ?? null;
  const update = (patch: Partial<PhotoLabel>) => sel && onChange(labels.map((l) => (l.id === sel.id ? { ...l, ...patch } : l)));
  return (
    <aside className="panel panel-right" aria-label="Photo labels">
      <div className="panel-header">Inspector</div>
      <div className="inspector">
        {sel && (
          <div className="section">
            <h3>Label</h3>
            <label className="field">
              Part or area
              <input value={sel.label} autoFocus onChange={(e) => update({ label: e.target.value.slice(0, 60) })} placeholder="e.g. PMIC, Charging IC, J3200" />
            </label>
            <label className="field">
              Note
              <textarea value={sel.note} rows={3} onChange={(e) => update({ note: e.target.value.slice(0, 1000) })} placeholder="What you checked or measured here" />
            </label>
            <div className="row-meta" style={{ justifyContent: 'space-between' }}>
              <StatusChip status={sel.status} />
              <button className="link danger" onClick={() => { onChange(labels.filter((l) => l.id !== sel.id)); onSelect(null); }}>Delete label</button>
            </div>
          </div>
        )}
        <div className="section">
          <h3>Labels <span className="mono">({labels.length})</span></h3>
          {labels.length === 0 && <p className="muted small">Press “Add label”, then click a part on the photo.</p>}
          {labels.map((l) => (
            <button key={l.id} className="row net" aria-selected={l.id === selectedId} onClick={() => onSelect(l.id)}>
              <span className="ref">{l.label || 'Untitled'}</span>
              <span className="sub">{l.note ? '•' : ''}</span>
            </button>
          ))}
          {error && <div className="form-error">{error}</div>}
        </div>
        <div className="section">
          <h3>Data source</h3>
          <dl className="kv">
            <dt>Status</dt><dd><StatusChip status="user-created" /></dd>
            <dt>Board</dt><dd>{title}</dd>
            <dt>Photo</dt><dd className="mono" style={{ fontSize: 11 }}>{fileName}</dd>
          </dl>
          <p className="muted small" style={{ marginTop: 8 }}>Stored on this computer only. Labels mark positions; they do not describe connections.</p>
        </div>
      </div>
    </aside>
  );
}

export function newLabel(x: number, y: number): PhotoLabel {
  return { id: newId('lbl'), x, y, label: '', note: '', status: 'user-created', createdAt: new Date().toISOString() };
}
