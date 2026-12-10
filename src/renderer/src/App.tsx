/**
 * Application shell: toolbar, explorer (left), board canvas (centre),
 * inspector (right), status bar (bottom).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { openBoardFile as parseBoardFile, type Point } from '../../core';
import { useViewerStore } from './state/viewerStore';
import { BoardCanvas } from './canvas/BoardCanvas';
import { ExplorerPanel } from './components/ExplorerPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { isDesktop, onMenu, openBoardFile, readBrowserFile, type OpenResult } from './platform';

/** Openly licensed demo board (KiCad demos, CC BY-SA 4.0), loaded on demand in the browser version. */
const loadSample = async (): Promise<OpenResult> => {
  const mod = await import('../../../tests/fixtures/kicad-demos/pic_programmer_kicad10.kicad_pcb?raw');
  return { ok: true, fileName: 'sample_pic_programmer.kicad_pcb', text: mod.default };
};

export function App() {
  const [state, dispatch] = useViewerStore();
  const [cursor, setCursor] = useState<{ p: Point | null; label: string | null }>({ p: null, label: null });
  const [dragOver, setDragOver] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const load = useCallback(
    async (getFile: () => Promise<OpenResult>) => {
      const res = await getFile();
      if (!res.ok) {
        if (!res.cancelled) dispatch({ type: 'failed', error: res.error });
        return;
      }
      dispatch({ type: 'loading' });
      // let the loading overlay paint before parsing
      await new Promise((r) => setTimeout(r, 16));
      try {
        const t0 = performance.now();
        const board = parseBoardFile(res.fileName, res.text);
        console.info(`[board] parsed ${res.fileName} in ${(performance.now() - t0).toFixed(0)} ms`);
        dispatch({ type: 'loaded', board });
      } catch (e) {
        dispatch({ type: 'failed', error: (e as Error).message });
      }
    },
    [dispatch],
  );

  const open = useCallback(() => load(openBoardFile), [load]);

  const command = useCallback(
    (cmd: string) => {
      if (cmd === 'open') void open();
      else if (cmd === 'fit') dispatch({ type: 'fit' });
      else if (cmd === 'toggle-top') dispatch({ type: 'toggleSide', side: 'top' });
      else if (cmd === 'toggle-bottom') dispatch({ type: 'toggleSide', side: 'bottom' });
      else if (cmd === 'find') searchRef.current?.focus();
      else if (cmd === 'clear') dispatch({ type: 'select', selection: null });
    },
    [open, dispatch],
  );

  useEffect(() => onMenu(command), [command]);

  // single-key shortcuts (ignored while typing in a field)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.tagName === 'INPUT';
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
    if (f) void load(() => readBrowserFile(f));
  };

  const { board } = state;

  return (
    <div className="shell">
      <header className="toolbar" role="toolbar" aria-label="Main toolbar">
        <button className="btn" onClick={open} title="Open board (Ctrl+O)">Open board <kbd>Ctrl O</kbd></button>
        <div className="tb-sep" />
        <button className="btn" onClick={() => command('fit')} disabled={!board} title="Fit board (F)">Fit <kbd>F</kbd></button>
        <button className="btn" aria-pressed={state.visibleSides.has('top')} onClick={() => command('toggle-top')} disabled={!board} title="Show top side (T)">Top <kbd>T</kbd></button>
        <button className="btn" aria-pressed={state.visibleSides.has('bottom')} onClick={() => command('toggle-bottom')} disabled={!board} title="Show bottom side (B)">Bottom <kbd>B</kbd></button>
        <div className="spacer" />
        {board && <div className="doc-tab" title={board.provenance.source}><span>{board.provenance.source}</span></div>}
      </header>

      <ExplorerPanel ref={searchRef} state={state} dispatch={dispatch} />

      <main
        className="canvas-area"
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        {board ? (
          <>
            <BoardCanvas state={state} dispatch={dispatch} onCursor={(p, label) => setCursor({ p, label })} />
            <div className="legend" aria-hidden>
              <span><i style={{ background: 'var(--copper-top)' }} />Top copper</span>
              <span><i style={{ background: 'var(--copper-bottom)' }} />Bottom copper</span>
              <span><i style={{ background: 'var(--highlight-net)' }} />Selected net</span>
            </div>
          </>
        ) : (
          <div className={`welcome${dragOver ? ' drag' : ''}`}>
            <h1>Open a board to start</h1>
            <p>Open a board file you have the rights to use. Click any pin to see its net and every part it connects to.</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn primary" onClick={open}>Open board…</button>
              {!isDesktop && <button className="btn" style={{ border: '1px solid var(--border-strong)' }} onClick={() => void load(loadSample)}>Open sample board</button>}
            </div>
            {!isDesktop && <div className="formats">Sample: KiCad “PIC programmer” demo by the KiCad Developers, CC BY-SA 4.0</div>}
            <div className="formats">Supported now: KiCad .kicad_pcb (KiCad 6 and newer) · or drop a file here</div>
          </div>
        )}
        {state.loading && <div className="loading">Reading board…</div>}
        {state.error && (
          <div className="error-banner" role="alert">
            <span>{state.error}</span>
            <button onClick={() => dispatch({ type: 'dismissError' })} aria-label="Dismiss">×</button>
          </div>
        )}
      </main>

      <InspectorPanel state={state} dispatch={dispatch} />

      <footer className="statusbar">
        <span>{board ? `${board.components.length} parts · ${board.pads.length} pins · ${board.nets.length} nets` : 'No board open'}</span>
        {cursor.label && <span className="mono">{cursor.label}</span>}
        <span className="spacer" />
        {cursor.p && <span className="mono">X {cursor.p.x.toFixed(2)}  Y {cursor.p.y.toFixed(2)} mm</span>}
      </footer>
    </div>
  );
}
