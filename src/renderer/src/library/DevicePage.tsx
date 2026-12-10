/**
 * Device page (centre area): what we know about a device, its boards, and
 * the two ways to add one: import a board file, or add a board photo.
 */
import { useRef, useState } from 'react';
import { deviceTitle, type BoardEntry, type DeviceEntry } from '../../../core/library/types';
import { openBoardFile as parseBoardFile } from '../../../core';
import { openBoardFile } from '../platform';
import { newId } from './storage';
import type { Library } from './useLibrary';
import { StatusChip } from './StatusChip';

const MAX_PHOTO_BYTES = 25 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface Props {
  device: DeviceEntry;
  library: Library;
  onOpenBoard(boardId: string, justAdded?: BoardEntry): void;
}

export function DevicePage({ device, library, onOpenBoard }: Props) {
  const [boardName, setBoardName] = useState('Main board');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  const run = async (label: string, fn: () => Promise<void>) => {
    setError(null);
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const importFile = () =>
    run('Importing board file…', async () => {
      const res = await openBoardFile();
      if (!res.ok) {
        if (!res.cancelled) throw new Error(res.error);
        return;
      }
      // parse first: never store a file we cannot read
      parseBoardFile(res.fileName, res.text);
      const entry = await library.addBoard(
        device.id,
        { name: boardName.trim() || 'Board', status: 'imported', source: { kind: 'file', fileName: res.fileName, storageKey: newId('file') } },
        res.text,
      );
      onOpenBoard(entry.id, entry);
    });

  const addPhoto = (file: File) =>
    run('Saving photo…', async () => {
      if (!PHOTO_TYPES.includes(file.type)) throw new Error('Please choose a JPEG, PNG or WebP photo.');
      if (file.size > MAX_PHOTO_BYTES) throw new Error('This photo is larger than 25 MB. Please use a smaller one.');
      const entry = await library.addBoard(
        device.id,
        { name: boardName.trim() || 'Board photo', status: 'user-created', source: { kind: 'photo', fileName: file.name, storageKey: newId('photo') } },
        file,
      );
      onOpenBoard(entry.id, entry);
    });

  const removable = (b: BoardEntry) => b.source.kind !== 'bundled';

  return (
    <div className="page" data-testid="device-page">
      <div className="page-inner">
        <div className="eyebrow">{device.brand}</div>
        <h1 className="page-title">{deviceTitle(device)}</h1>
        <div className="row-meta">
          <StatusChip status={device.status} />
          <span className="muted">{device.builtIn ? 'Built-in catalog entry' : 'Added by you'}</span>
        </div>
        {device.note && <p className="lead">{device.note}</p>}

        <h2 className="h2">Boards</h2>
        {device.boards.length === 0 ? (
          <div className="empty-card">
            <strong>No board for this device yet.</strong>
            <span>
              Board files for commercial phones are confidential to their makers, so none are included. Add one below from a file
              you have the rights to use, or photograph a real board and label its parts.
            </span>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr><th>Board</th><th>Type</th><th>Status</th><th>Source</th><th /></tr>
            </thead>
            <tbody>
              {device.boards.map((b) => (
                <tr key={b.id}>
                  <td>
                    <button className="link" onClick={() => onOpenBoard(b.id)}>{b.name}</button>
                    {b.revision && <span className="muted"> · rev {b.revision}</span>}
                  </td>
                  <td>{b.source.kind === 'photo' ? 'Photo map' : 'PCB file'}</td>
                  <td><StatusChip status={b.status} /></td>
                  <td className="muted small">
                    {b.source.kind === 'bundled' ? (
                      <>{b.source.attribution} · {b.source.licence}</>
                    ) : (
                      <>Your {b.source.kind === 'photo' ? 'photo' : 'file'}: {b.source.fileName}</>
                    )}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button className="btn" onClick={() => onOpenBoard(b.id)}>Open</button>
                    {removable(b) && (
                      <button className="btn" onClick={() => run('Removing…', () => library.removeBoard(device.id, b.id))} aria-label={`Remove ${b.name}`}>
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h2 className="h2">Add a board</h2>
        <div className="add-board">
          <label className="field">
            Board name
            <input value={boardName} onChange={(e) => setBoardName(e.target.value)} maxLength={60} placeholder="e.g. Main board, Charging board" />
          </label>
          <div className="choice-grid">
            <button className="choice" onClick={importFile} disabled={!!busy}>
              <strong>Import board file</strong>
              <span>KiCad .kicad_pcb. Gives full net tracing. Marked Imported.</span>
            </button>
            <button className="choice" onClick={() => photoInput.current?.click()} disabled={!!busy}>
              <strong>Add board photo</strong>
              <span>JPEG, PNG or WebP. Label parts by hand. Marked User-created.</span>
            </button>
          </div>
          <input
            ref={photoInput}
            type="file"
            accept={PHOTO_TYPES.join(',')}
            hidden
            data-testid="photo-input"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void addPhoto(f);
            }}
          />
          {busy && <div className="muted">{busy}</div>}
          {error && <div className="form-error" role="alert">{error}</div>}
        </div>

        {!device.builtIn && (
          <p className="small muted" style={{ marginTop: 32 }}>
            <button className="link danger" onClick={() => run('Removing…', () => library.removeDevice(device.id))}>Remove this device</button>{' '}
            and everything you added to it.
          </p>
        )}
      </div>
    </div>
  );
}
