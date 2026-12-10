/**
 * Application shell: toolbar, explorer (left: devices, parts, nets),
 * centre (device page, board canvas or photo map), inspector (right),
 * status bar (bottom).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { openBoardFile as parseBoardFile, type BoardDocument, type Point } from '../../core';
import { deviceTitle, type BoardEntry } from '../../core/library/types';
import { useViewerStore } from './state/viewerStore';
import { BoardCanvas } from './canvas/BoardCanvas';
import { ExplorerPanel, type ExplorerTab } from './components/ExplorerPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { onMenu, openBoardFile, readBrowserFile, type OpenResult } from './platform';
import { DeviceTree } from './library/DeviceTree';
import { DevicePage } from './library/DevicePage';
import { PhotoLabelsPanel, PhotoMapView, newLabel, usePhotoLabels } from './library/PhotoMap';
import { getStorage, loadBundledBoard, useLibrary } from './library/useLibrary';
import { StatusChip } from './library/StatusChip';

type Nav =
  | { kind: 'home' }
  | { kind: 'device'; deviceId: string }
  | { kind: 'board'; deviceId?: string; boardId?: string }
  | { kind: 'photo'; deviceId: string; boardId: string };

export function App() {
  const [state, dispatch] = useViewerStore();
  const library = useLibrary();
  const [nav, setNav] = useState<Nav>({ kind: 'home' });
  const [tab, setTab] = useState<ExplorerTab>('devices');
  const [cursor, setCursor] = useState<{ p: Point | null; label: string | null }>({ p: null, label: null });
  const [dragOver, setDragOver] = useState(false);
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const navDeviceId = nav.kind === 'home' ? undefined : nav.deviceId;
  const navBoardId = nav.kind === 'board' || nav.kind === 'photo' ? nav.boardId : undefined;
  const navDevice = navDeviceId ? library.devices.find((d) => d.id === navDeviceId) : undefined;
  const navBoard = navBoardId ? navDevice?.boards.find((b) => b.id === navBoardId) : undefined;
  const photoKey = nav.kind === 'photo' && navBoard?.source.kind === 'photo' ? navBoard.source.storageKey : null;
  const photo = usePhotoLabels(photoKey);

  // a device that was removed: go home
  useEffect(() => {
    if (library.ready && navDeviceId && !navDevice) setNav({ kind: 'home' });
  }, [library.ready, navDeviceId, navDevice]);

  const showBoard = useCallback(
    async (fileName: string, getText: () => Promise<string>, decorate?: (b: BoardDocument) => void, target?: Nav) => {
      dispatch({ type: 'loading' });
      await new Promise((r) => setTimeout(r, 16)); // let "Reading board…" paint
      try {
        const text = await getText();
        const t0 = performance.now();
        const board = parseBoardFile(fileName, text);
        console.info(`[board] parsed ${fileName} in ${(performance.now() - t0).toFixed(0)} ms`);
        decorate?.(board);
        dispatch({ type: 'loaded', board });
        setNav(target ?? { kind: 'board' });
      } catch (e) {
        dispatch({ type: 'failed', error: (e as Error).message });
      }
    },
    [dispatch],
  );

  const openFromResult = useCallback(
    async (getFile: () => Promise<OpenResult>) => {
      const res = await getFile();
      if (!res.ok) {
        if (!res.cancelled) dispatch({ type: 'failed', error: res.error });
        return;
      }
      await showBoard(res.fileName, async () => res.text);
    },
    [dispatch, showBoard],
  );

  const open = useCallback(() => openFromResult(openBoardFile), [openFromResult]);

  /**
   * Open a board of a device. `justAdded` is passed when the board was created
   * a moment ago and is not yet in `library.devices` (state updates are async).
   */
  const openLibraryBoard = useCallback(
    async (deviceId: string, boardId: string, justAdded?: BoardEntry) => {
      const device = library.devices.find((d) => d.id === deviceId);
      const board = justAdded?.id === boardId ? justAdded : device?.boards.find((b) => b.id === boardId);
      if (!device || !board) {
        dispatch({ type: 'failed', error: 'That board could not be found in the library.' });
        return;
      }
      if (board.source.kind === 'photo') {
        setSelectedLabel(null);
        setNav({ kind: 'photo', deviceId, boardId });
        return;
      }
      const src = board.source;
      const getText =
        src.kind === 'bundled'
          ? () => loadBundledBoard(src.path)
          : async () => {
              const v = await getStorage().getBlob(src.storageKey);
              if (typeof v !== 'string') throw new Error('This board file is missing from local storage.');
              return v;
            };
      const fileName = src.kind === 'bundled' ? src.path.split('/').pop()! : src.fileName;
      await showBoard(
        fileName,
        getText,
        (b) => {
          b.title = `${deviceTitle(device)} · ${board.name}`;
          b.provenance.status = board.status;
          if (src.kind === 'bundled') {
            b.provenance.licence = src.licence;
            b.provenance.origin = src.origin;
            b.provenance.attribution = src.attribution;
          }
        },
        { kind: 'board', deviceId, boardId },
      );
    },
    [library.devices, showBoard, dispatch],
  );

  const onBoardView = nav.kind === 'board' && !!state.board;

  const command = useCallback(
    (cmd: string) => {
      if (cmd === 'open') return void open();
      if (cmd === 'find') {
        if (onBoardView) {
          if (tab === 'devices') setTab('parts');
          setTimeout(() => searchRef.current?.focus(), 0);
        }
        return;
      }
      if (!onBoardView) return;
      if (cmd === 'fit') dispatch({ type: 'fit' });
      else if (cmd === 'toggle-top') dispatch({ type: 'toggleSide', side: 'top' });
      else if (cmd === 'toggle-bottom') dispatch({ type: 'toggleSide', side: 'bottom' });
      else if (cmd === 'clear') dispatch({ type: 'select', selection: null });
    },
    [open, dispatch, onBoardView, tab],
  );

  useEffect(() => onMenu(command), [command]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA';
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        return command('open');
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        return command('find');
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'f') command('fit');
      else if (k === 't') command('toggle-top');
      else if (k === 'b') command('toggle-bottom');
      else if (k === 'escape') command('clear');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [command]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f && f.name.toLowerCase().endsWith('.kicad_pcb')) void openFromResult(() => readBrowserFile(f));
  };

  const breadcrumb = useMemo(() => {
    const parts: string[] = [];
    if (navDevice) parts.push(deviceTitle(navDevice));
    if (navBoard) parts.push(navBoard.name);
    if (nav.kind === 'board' && !navDevice && state.board) parts.push(state.board.provenance.source);
    return parts.join('  ›  ');
  }, [nav.kind, navDevice, navBoard, state.board]);

  const { board } = state;

  let centre: React.ReactNode;
  if (nav.kind === 'device' && navDevice) {
    centre = <DevicePage device={navDevice} library={library} onOpenBoard={(boardId, added) => void openLibraryBoard(navDevice.id, boardId, added)} />;
  } else if (nav.kind === 'photo' && navBoard?.source.kind === 'photo') {
    centre = (
      <PhotoMapView
        key={navBoard.id}
        storageKey={navBoard.source.storageKey}
        labels={photo.labels}
        selectedId={selectedLabel}
        onSelect={setSelectedLabel}
        onAdd={(x, y) => {
          const l = newLabel(x, y);
          photo.save([...photo.labels, l]);
          setSelectedLabel(l.id);
        }}
      />
    );
  } else if (nav.kind === 'board' && board) {
    centre = (
      <>
        <BoardCanvas state={state} dispatch={dispatch} onCursor={(p, label) => setCursor({ p, label })} />
        <div className="legend" aria-hidden>
          <span><i style={{ background: 'var(--copper-top)' }} />Top copper</span>
          <span><i style={{ background: 'var(--copper-bottom)' }} />Bottom copper</span>
          <span><i style={{ background: 'var(--highlight-net)' }} />Selected net</span>
        </div>
      </>
    );
  } else {
    const example = library.devices.find((d) => d.boards.some((b) => b.source.kind === 'bundled'));
    centre = (
      <div className={`welcome${dragOver ? ' drag' : ''}`}>
        <h1>Choose a device</h1>
        <p>
          Pick a device in the library on the left to see its boards. A device with a board file opens to the board view, where you
          can click any pin to trace its net.
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          {example && (
            <button className="btn primary" onClick={() => setNav({ kind: 'device', deviceId: example.id })}>
              Open an example device
            </button>
          )}
          <button className="btn" style={{ border: '1px solid var(--border-strong)' }} onClick={open}>Open a board file…</button>
        </div>
        <div className="formats">Supported board files: KiCad .kicad_pcb (KiCad 4 to 10) · or drop a file here</div>
      </div>
    );
  }

  let right: React.ReactNode;
  if (nav.kind === 'photo' && navBoard?.source.kind === 'photo' && navDevice) {
    right = (
      <PhotoLabelsPanel
        title={`${deviceTitle(navDevice)} · ${navBoard.name}`}
        fileName={navBoard.source.fileName}
        labels={photo.labels}
        selectedId={selectedLabel}
        error={photo.error}
        onSelect={setSelectedLabel}
        onChange={photo.save}
      />
    );
  } else if (nav.kind === 'board') {
    right = <InspectorPanel state={state} dispatch={dispatch} />;
  } else {
    right = (
      <aside className="panel panel-right" aria-label="Inspector">
        <div className="panel-header">Inspector</div>
        {navDevice ? (
          <div className="section">
            <h3>Device</h3>
            <div className="big-id" style={{ fontSize: 15 }}>{deviceTitle(navDevice)}</div>
            <dl className="kv">
              <dt>Domain</dt><dd>Mobile</dd>
              <dt>Status</dt><dd><StatusChip status={navDevice.status} /></dd>
              <dt>Boards</dt><dd className="mono">{navDevice.boards.length}</dd>
            </dl>
          </div>
        ) : (
          <div className="empty-note">Select a device, then open one of its boards.</div>
        )}
        {library.problems.length > 0 && (
          <div className="section">
            <h3>Library problems</h3>
            <ul className="warn-list">{library.problems.slice(0, 10).map((p, i) => <li key={i}>{p}</li>)}</ul>
          </div>
        )}
      </aside>
    );
  }

  return (
    <div className="shell">
      <header className="toolbar" role="toolbar" aria-label="Main toolbar">
        <button className="btn" onClick={() => setNav({ kind: 'home' })} title="Library home">Library</button>
        <button className="btn" onClick={open} title="Open board file (Ctrl+O)">Open file <kbd>Ctrl O</kbd></button>
        <div className="tb-sep" />
        <button className="btn" onClick={() => command('fit')} disabled={!onBoardView} title="Fit board (F)">Fit <kbd>F</kbd></button>
        <button className="btn" aria-pressed={state.visibleSides.has('top')} onClick={() => command('toggle-top')} disabled={!onBoardView} title="Show top side (T)">Top <kbd>T</kbd></button>
        <button className="btn" aria-pressed={state.visibleSides.has('bottom')} onClick={() => command('toggle-bottom')} disabled={!onBoardView} title="Show bottom side (B)">Bottom <kbd>B</kbd></button>
        <div className="spacer" />
        {breadcrumb && <div className="doc-tab" title={breadcrumb} data-testid="breadcrumb"><span>{breadcrumb}</span></div>}
      </header>

      <ExplorerPanel
        ref={searchRef}
        state={state}
        dispatch={dispatch}
        tab={tab}
        onTab={setTab}
        boardOpen={onBoardView}
        devices={
          <DeviceTree
            library={library}
            current={navDevice ? { deviceId: navDevice.id, boardId: navBoard?.id } : null}
            onOpenDevice={(deviceId) => setNav({ kind: 'device', deviceId })}
            onOpenBoard={(deviceId, boardId) => void openLibraryBoard(deviceId, boardId)}
          />
        }
      />

      <main
        className="canvas-area"
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        {centre}
        {state.loading && <div className="loading">Reading board…</div>}
        {state.error && (
          <div className="error-banner" role="alert">
            <span>{state.error}</span>
            <button onClick={() => dispatch({ type: 'dismissError' })} aria-label="Dismiss">×</button>
          </div>
        )}
      </main>

      {right}

      <footer className="statusbar">
        <span>
          {onBoardView && board
            ? `${board.components.length} parts · ${board.pads.length} pins · ${board.nets.length} nets`
            : `${library.devices.length} devices in library`}
        </span>
        {onBoardView && cursor.label && <span className="mono">{cursor.label}</span>}
        <span className="spacer" />
        {onBoardView && cursor.p && <span className="mono">X {cursor.p.x.toFixed(2)}  Y {cursor.p.y.toFixed(2)} mm</span>}
      </footer>
    </div>
  );
}
