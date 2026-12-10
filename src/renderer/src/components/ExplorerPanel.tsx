/** Left panel: device library, plus searchable parts and nets of the open board. */
import { forwardRef, useMemo, useState, type ReactNode } from 'react';
import type { ViewerAction, ViewerState } from '../state/viewerStore';

export type ExplorerTab = 'devices' | 'parts' | 'nets';

interface Props {
  state: ViewerState;
  dispatch: (a: ViewerAction) => void;
  tab: ExplorerTab;
  onTab(t: ExplorerTab): void;
  /** Parts and nets only make sense while a board is shown. */
  boardOpen: boolean;
  devices: ReactNode;
}
const ROW_LIMIT = 500;

export const ExplorerPanel = forwardRef<HTMLInputElement, Props>(function ExplorerPanel(
  { state, dispatch, tab: requestedTab, onTab: setTab, boardOpen, devices },
  searchRef,
) {
  const [query, setQuery] = useState('');
  const tab: ExplorerTab = boardOpen ? requestedTab : 'devices';
  const { board: openBoard, index, selection } = state;
  const board = boardOpen ? openBoard : null;

  const parts = useMemo(() => {
    if (!board || !index) return [];
    if (query.trim()) return index.search(query, ROW_LIMIT).components;
    return [...board.components].sort((a, b) => a.reference.localeCompare(b.reference, undefined, { numeric: true }));
  }, [board, index, query]);

  const nets = useMemo(() => {
    if (!board || !index) return [];
    if (query.trim()) return index.search(query, ROW_LIMIT).nets;
    return board.nets;
  }, [board, index, query]);

  const selectedComponentId =
    selection?.kind === 'component'
      ? selection.componentId
      : selection?.kind === 'pad'
        ? index?.padsById.get(selection.padId)?.componentId
        : undefined;

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (tab === 'parts' && parts[0]) dispatch({ type: 'select', selection: { kind: 'component', componentId: parts[0].id }, focus: true });
      if (tab === 'nets' && nets[0]) dispatch({ type: 'select', selection: { kind: 'net', netId: nets[0].id }, focus: true });
    }
    if (e.key === 'Escape') setQuery('');
  };

  return (
    <aside className="panel panel-left" aria-label="Explorer">
      <div className="panel-header">Explorer</div>
      <div className="tabs" role="tablist">
        <button className="tab" role="tab" aria-selected={tab === 'devices'} onClick={() => setTab('devices')}>
          Devices
        </button>
        <button className="tab" role="tab" aria-selected={tab === 'parts'} onClick={() => setTab('parts')} disabled={!board}>
          Parts <span className="muted mono">{board ? parts.length : ''}</span>
        </button>
        <button className="tab" role="tab" aria-selected={tab === 'nets'} onClick={() => setTab('nets')} disabled={!board}>
          Nets <span className="muted mono">{board ? nets.length : ''}</span>
        </button>
      </div>
      {tab === 'devices' ? devices : (<>
      <input
        ref={searchRef}
        className="search"
        placeholder="Find part, value or net…  (Ctrl+F)"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKeyDown}
        disabled={!board}
        aria-label="Search parts and nets"
        spellCheck={false}
      />
      <div className="list" role="listbox" aria-label={tab === 'parts' ? 'Parts' : 'Nets'}>
        {!board && <div className="empty-note">Open a board to see its parts and nets.</div>}
        {board && tab === 'parts' && parts.length === 0 && <div className="empty-note">No parts match “{query}”.</div>}
        {board && tab === 'nets' && nets.length === 0 && <div className="empty-note">No nets match “{query}”.</div>}
        {board &&
          tab === 'parts' &&
          parts.map((c) => (
            <button
              key={c.id}
              className="row"
              role="option"
              aria-selected={c.id === selectedComponentId}
              onClick={() => dispatch({ type: 'select', selection: { kind: 'component', componentId: c.id }, focus: true })}
              title={`${c.reference}  ${c.value}  ${c.footprint}`}
            >
              <span className="ref">{c.reference}</span>
              <span className="sub">
                {c.value}
                {c.side === 'bottom' ? ' · bottom' : ''}
              </span>
            </button>
          ))}
        {board &&
          tab === 'nets' &&
          nets.map((n) => (
            <button
              key={n.id}
              className="row net"
              role="option"
              aria-selected={state.highlightNetId === n.id}
              onClick={() => dispatch({ type: 'select', selection: { kind: 'net', netId: n.id }, focus: true })}
              title={n.name}
            >
              <span className="ref">{n.name}</span>
              <span className="sub mono">{n.padIds.length}</span>
            </button>
          ))}
      </div>
      </>)}
    </aside>
  );
});
