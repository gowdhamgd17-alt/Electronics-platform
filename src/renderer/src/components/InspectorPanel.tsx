/**
 * Right panel: details of whatever is selected (pin, part or net), always
 * showing where the data came from and its status.
 */
import type { Component, DataStatus, NetSummary, Pad } from '../../../core';
import type { ViewerAction, ViewerState } from '../state/viewerStore';

interface Props {
  state: ViewerState;
  dispatch: (a: ViewerAction) => void;
}

const STATUS_LABEL: Record<DataStatus, string> = {
  imported: 'Imported',
  verified: 'Verified',
  'user-created': 'User-created',
  inferred: 'Inferred',
  unverified: 'Unverified',
};

const mm = (n: number) => `${n.toFixed(3)} mm`;

export function InspectorPanel({ state, dispatch }: Props) {
  const { board, index, selection } = state;

  if (!board || !index) {
    return (
      <aside className="panel panel-right" aria-label="Inspector">
        <div className="panel-header">Inspector</div>
        <div className="empty-note">Details of the selected pin, part or net appear here.</div>
      </aside>
    );
  }

  const selectNet = (netId: string) => dispatch({ type: 'select', selection: { kind: 'net', netId }, focus: true });
  const selectPad = (padId: string) => dispatch({ type: 'select', selection: { kind: 'pad', padId } });
  const selectComp = (componentId: string) =>
    dispatch({ type: 'select', selection: { kind: 'component', componentId }, focus: true });

  let body: React.ReactNode;

  if (!selection) {
    body = (
      <div className="section">
        <h3>Board</h3>
        <div className="big-id" style={{ fontSize: 15, fontFamily: 'var(--font-ui)' }}>{board.title}</div>
        <dl className="kv">
          <dt>Parts</dt><dd className="mono">{board.components.length}</dd>
          <dt>Pins</dt><dd className="mono">{board.pads.length}</dd>
          <dt>Nets</dt><dd className="mono">{board.nets.length}</dd>
          <dt>Copper</dt><dd className="mono">{board.copperLayers.join(', ')}</dd>
        </dl>
        <p className="muted" style={{ marginTop: 12, lineHeight: 1.5 }}>Click a pin on the board to see everything it connects to.</p>
      </div>
    );
  } else if (selection.kind === 'pad') {
    const pad = index.padsById.get(selection.padId);
    const comp = pad && index.componentsById.get(pad.componentId);
    body = pad && comp ? <PadDetails pad={pad} comp={comp} /> : null;
  } else if (selection.kind === 'component') {
    const comp = index.componentsById.get(selection.componentId);
    body = comp ? <ComponentDetails comp={comp} pads={index.padsOf(comp.id)} /> : null;
  } else {
    body = null;
  }

  function PadDetails({ pad, comp }: { pad: Pad; comp: Component }) {
    const net = pad.netId ? index!.netSummary(pad.netId) : undefined;
    return (
      <>
        <div className="section">
          <h3>Pin</h3>
          <div className="big-id">{comp.reference}.{pad.number}</div>
          <dl className="kv">
            <dt>Part</dt>
            <dd><button className="net-link" style={{ color: 'var(--accent)' }} onClick={() => selectComp(comp.id)}>{comp.reference}</button> <span className="muted">{comp.value}</span></dd>
            {pad.pinFunction && (<><dt>Function</dt><dd className="mono">{pad.pinFunction}</dd></>)}
            {pad.pinType && (<><dt>Pin type</dt><dd>{pad.pinType}</dd></>)}
            <dt>Net</dt>
            <dd>{net ? <button className="net-link" onClick={() => selectNet(net.net.id)}>{net.net.name}</button> : <span className="muted">Not connected</span>}</dd>
            <dt>Pad</dt><dd>{pad.kind.replace('_', ' ')} · {pad.shape}</dd>
            <dt>Size</dt><dd className="mono">{pad.width} × {pad.height} mm</dd>
            {pad.drill !== undefined && (<><dt>Drill</dt><dd className="mono">{pad.drill} mm</dd></>)}
            <dt>Position</dt><dd className="mono">{mm(pad.position.x)}, {mm(pad.position.y)}</dd>
            <dt>Side</dt><dd>{pad.sides.join(' + ')}</dd>
          </dl>
        </div>
        {net && <NetConnections summary={net} currentPadId={pad.id} />}
      </>
    );
  }

  function ComponentDetails({ comp, pads }: { comp: Component; pads: Pad[] }) {
    return (
      <>
        <div className="section">
          <h3>Part</h3>
          <div className="big-id">{comp.reference}</div>
          <dl className="kv">
            <dt>Value</dt><dd>{comp.value || <span className="muted">—</span>}</dd>
            <dt>Footprint</dt><dd className="mono" style={{ fontSize: 11 }}>{comp.footprint}</dd>
            {comp.description && (<><dt>Description</dt><dd className="muted" style={{ fontSize: 11 }}>{comp.description}</dd></>)}
            <dt>Side</dt><dd>{comp.side}</dd>
            <dt>Rotation</dt><dd className="mono">{comp.rotation}°</dd>
            <dt>Pins</dt><dd className="mono">{pads.length}</dd>
          </dl>
        </div>
        <div className="section">
          <h3>Pins and nets</h3>
          <table className="pin-table">
            <thead><tr><th>Pin</th><th>Net</th></tr></thead>
            <tbody>
              {pads.map((p) => (
                <tr key={p.id} className="clickable" onClick={() => selectPad(p.id)}>
                  <td>{p.number}{p.pinFunction ? <span className="muted"> {p.pinFunction}</span> : null}</td>
                  <td style={{ color: p.netId ? 'var(--highlight-net)' : 'var(--text-3)' }}>
                    {p.netId ? index!.netsById.get(p.netId)?.name : 'not connected'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  function NetConnections({ summary, currentPadId }: { summary: NetSummary; currentPadId?: string }) {
    return (
      <div className="section">
        <h3>
          Connected on {summary.net.name} <span className="mono">({summary.pads.length} pins, {summary.components.length} parts)</span>
        </h3>
        <table className="pin-table">
          <thead><tr><th>Part</th><th>Pin</th><th>Value</th></tr></thead>
          <tbody>
            {summary.pads
              .map((p) => ({ p, c: index!.componentsById.get(p.componentId)! }))
              .sort((a, b) => a.c.reference.localeCompare(b.c.reference, undefined, { numeric: true }) || a.p.number.localeCompare(b.p.number, undefined, { numeric: true }))
              .map(({ p, c }) => (
                <tr key={p.id} className="clickable" aria-selected={p.id === currentPadId} onClick={() => selectPad(p.id)}>
                  <td>{c.reference}</td>
                  <td>{p.number}</td>
                  <td className="muted" style={{ fontFamily: 'var(--font-ui)' }}>{c.value}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (selection?.kind === 'net') {
    const s = index.netSummary(selection.netId);
    body = s ? (
      <>
        <div className="section">
          <h3>Net</h3>
          <div className="big-id" style={{ color: 'var(--highlight-net)' }}>{s.net.name}</div>
        </div>
        <NetConnections summary={s} />
      </>
    ) : null;
  }

  return (
    <aside className="panel panel-right" aria-label="Inspector">
      <div className="panel-header">Inspector</div>
      <div className="inspector">
        {body}
        <div className="section">
          <h3>Data source</h3>
          <dl className="kv">
            <dt>Status</dt>
            <dd><span className={`chip ${board.provenance.status}`}>{STATUS_LABEL[board.provenance.status]}</span></dd>
            <dt>File</dt><dd className="mono" style={{ fontSize: 11 }}>{board.provenance.source}</dd>
            <dt>Format</dt><dd className="mono" style={{ fontSize: 11 }}>{board.provenance.format} v{board.provenance.formatVersion}</dd>
            {board.provenance.generator && (<><dt>Written by</dt><dd>{board.provenance.generator}</dd></>)}
            {board.provenance.licence && (<><dt>Licence</dt><dd>{board.provenance.licence}</dd></>)}
            {board.provenance.attribution && (<><dt>Design by</dt><dd>{board.provenance.attribution}</dd></>)}
            {board.provenance.origin && (<><dt>Published at</dt><dd className="mono" style={{ fontSize: 11 }}>{board.provenance.origin}</dd></>)}
          </dl>
          <p className="muted" style={{ fontSize: 11, lineHeight: 1.5, margin: '8px 0 0' }}>
            Connections are read directly from this file. They have not been independently verified.
          </p>
        </div>
        {board.warnings.length > 0 && (
          <div className="section">
            <h3>Not shown yet</h3>
            <ul className="warn-list">{board.warnings.slice(0, 20).map((w, i) => <li key={i}>{w}</li>)}</ul>
          </div>
        )}
      </div>
    </aside>
  );
}
