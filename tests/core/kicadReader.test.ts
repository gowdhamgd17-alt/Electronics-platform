/**
 * Engineering-accuracy tests for the KiCad reader, run against a real board:
 * KiCad's "pic_programmer" demo (CC BY-SA 4.0, see fixtures README), saved
 * by two KiCad versions whose file formats differ.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readKicadPcb, BoardFileError } from '../../src/core/formats/kicad/kicadPcbReader';
import { openBoardFile } from '../../src/core/formats/registry';
import { BoardIndex } from '../../src/core/analysis/boardIndex';
import { pointInRotatedRect } from '../../src/core/geometry/transform';
import type { BoardDocument } from '../../src/core/model/board';

const fixture = (name: string) => readFileSync(`tests/fixtures/kicad-demos/${name}`, 'utf8');
const now = () => new Date('2026-01-01T00:00:00Z');
const v8 = readKicadPcb(fixture('pic_programmer_kicad8.kicad_pcb'), { sourceName: 'v8', now });
const v10 = readKicadPcb(fixture('pic_programmer_kicad10.kicad_pcb'), { sourceName: 'v10', now });

/** "U2:7" -> net name, built only from the model. */
function pinNetMap(b: BoardDocument): Map<string, string> {
  const refOf = new Map(b.components.map((c) => [c.id, c.reference]));
  const m = new Map<string, string>();
  for (const p of b.pads) {
    const padKey = p.id.slice(p.id.indexOf(':') + 1); // "1" or "1#1" for duplicates
    m.set(`${refOf.get(p.componentId)}:${padKey}`, p.netId ?? '');
  }
  return m;
}

describe('KiCad reader: counts match the raw file', () => {
  for (const [label, doc, file] of [
    ['KiCad 8 format', v8, 'pic_programmer_kicad8.kicad_pcb'],
    ['KiCad 10 format', v10, 'pic_programmer_kicad10.kicad_pcb'],
  ] as const) {
    it(`${label}: footprint, pad, track and via counts equal a plain-text count of the file`, () => {
      const raw = fixture(file);
      const count = (re: RegExp) => (raw.match(re) ?? []).length;
      expect(doc.components.length).toBe(count(/^\t\(footprint /gm));
      expect(doc.pads.length).toBe(count(/^\t\t\(pad /gm));
      expect(doc.tracks.length).toBe(count(/^\t\(segment/gm) + 2 * count(/^\t\(arc/gm));
      expect(doc.vias.length).toBe(count(/^\t\(via/gm));
      expect(doc.components.length).toBe(63);
      expect(doc.pads.length).toBe(247);
    });
  }

  it('records provenance and marks data as imported, never verified', () => {
    expect(v8.provenance).toMatchObject({ format: 'kicad_pcb', formatVersion: '20240108', status: 'imported', source: 'v8' });
    expect(v10.provenance.formatVersion).toBe('20260206');
    expect(v10.title).toBe('SERIAL PIC PROGRAMMER');
  });

  it('reports skipped content instead of hiding it', () => {
    expect(v8.warnings.some((w) => /zone/.test(w))).toBe(true);
  });
});

describe('KiCad reader: electrical connectivity', () => {
  it('both file versions produce the identical pin-to-net mapping (numbered nets vs named nets)', () => {
    const a = pinNetMap(v8);
    const b = pinNetMap(v10);
    expect(a.size).toBe(247);
    // Known real difference: the KiCad 10 library renamed connector J1's two
    // unconnected shield pads from "0" to "SH". Everything else must match.
    expect([a.get('J1:0'), a.get('J1:0#1'), b.get('J1:SH'), b.get('J1:SH#1')]).toEqual(['', '', '', '']);
    for (const k of ['J1:0', 'J1:0#1']) a.delete(k);
    for (const k of ['J1:SH', 'J1:SH#1']) b.delete(k);
    expect(a.size).toBe(245);
    expect([...a.entries()].sort()).toEqual([...b.entries()].sort());
    expect(v8.nets.map((n) => n.name)).toEqual(v10.nets.map((n) => n.name));
  });

  it('track and via nets resolve to real net names in the numbered format (no bare numbers)', () => {
    const names = new Set(v8.nets.map((n) => n.id));
    for (const t of v8.tracks) if (t.netId) expect(names.has(t.netId)).toBe(true);
    for (const v of v8.vias) if (v.netId) expect(names.has(v.netId)).toBe(true);
  });

  it('every pad listed in a net points back to that net', () => {
    for (const doc of [v8, v10]) {
      const byId = new Map(doc.pads.map((p) => [p.id, p]));
      let total = 0;
      for (const n of doc.nets) {
        for (const id of n.padIds) {
          expect(byId.get(id)?.netId).toBe(n.id);
          total++;
        }
      }
      expect(total).toBe(doc.pads.filter((p) => p.netId).length);
    }
  });

  it('pad positions are correct: every track ending on a pad is on the same net as that pad', () => {
    // If footprint rotation or placement were wrong, tracks would land on the
    // wrong pads (or none). This checks geometry against the file's own copper.
    for (const doc of [v8, v10]) {
      let onPad = 0;
      for (const t of doc.tracks) {
        for (const end of [t.start, t.end]) {
          const pad = doc.pads.find((p) => pointInRotatedRect(end, p.position, p.width, p.height, p.rotation));
          if (!pad) continue;
          onPad++;
          expect(pad.netId, `track end at ${end.x},${end.y}`).toBe(t.netId);
        }
      }
      expect(onPad).toBeGreaterThan(150);
    }
  });
});

describe('BoardIndex queries', () => {
  const idx = new BoardIndex(v10);

  it('finds a component by exact reference first', () => {
    const r = idx.search('u2');
    expect(r.components[0].reference).toBe('U2');
  });

  it('net summary lists each connected component once', () => {
    const gnd = idx.netSummary('GND')!;
    expect(gnd).toBeDefined();
    const refs = gnd.components.map((c) => c.reference);
    expect(new Set(refs).size).toBe(refs.length);
    expect(gnd.pads.length).toBe(v10.nets.find((n) => n.id === 'GND')!.padIds.length);
    expect(gnd.pads.length).toBeGreaterThan(5);
  });

  it('clicking the centre of a pad returns that pad', () => {
    const sides = new Set(['top', 'bottom'] as const);
    let checked = 0;
    for (const p of v10.pads) {
      const hit = idx.padAt(p.position, sides);
      expect(hit).toBeDefined();
      // overlapping pads are allowed to resolve to the smaller one, but it must contain the point
      expect(pointInRotatedRect(p.position, hit!.position, hit!.width, hit!.height, hit!.rotation)).toBe(true);
      checked++;
    }
    expect(checked).toBe(247);
  });

  it('clicking empty space returns nothing', () => {
    const b = v10.bounds;
    expect(idx.padAt({ x: b.minX - 50, y: b.minY - 50 }, new Set(['top', 'bottom']))).toBeUndefined();
  });

  it('hidden sides are not clickable', () => {
    const smdTop = v10.pads.find((p) => p.kind === 'smd' && p.sides.length === 1 && p.sides[0] === 'top');
    if (smdTop) expect(idx.padAt(smdTop.position, new Set(['bottom']))?.id).not.toBe(smdTop.id);
    const tht = v10.pads.find((p) => p.kind === 'thru_hole')!;
    expect(idx.padAt(tht.position, new Set(['bottom']))).toBeDefined();
  });
});

describe('error handling', () => {
  it('rejects non-KiCad content with a plain-English message', () => {
    expect(() => readKicadPcb('(not_a_board (version 1))', { sourceName: 'x' })).toThrow(/not a KiCad PCB file/);
  });

  it('rejects truncated files', () => {
    const text = fixture('pic_programmer_kicad10.kicad_pcb');
    expect(() => readKicadPcb(text.slice(0, text.length / 2), { sourceName: 'x' })).toThrow(BoardFileError);
  });

  it('rejects KiCad 5 boards and explains how to fix it', () => {
    expect(() => readKicadPcb('(kicad_pcb (version 20171130) (module "R" (layer F.Cu)))', { sourceName: 'x' })).toThrow(
      /KiCad 5 or older/,
    );
  });

  it('rejects files with no version', () => {
    expect(() => readKicadPcb('(kicad_pcb (general))', { sourceName: 'x' })).toThrow(/no format version/);
  });

  it('warns when a track uses an undefined net number', () => {
    const doc = readKicadPcb(
      '(kicad_pcb (version 20240108) (net 0 "") (segment (start 0 0) (end 1 1) (width 0.2) (layer "F.Cu") (net 9)))',
      { sourceName: 'x' },
    );
    expect(doc.tracks[0].netId).toBeUndefined();
    expect(doc.warnings.join(' ')).toMatch(/Net number 9/);
  });

  it('the file registry rejects unsupported formats by extension', () => {
    expect(() => openBoardFile('board.brd', '')).toThrow(/not supported yet/);
    expect(openBoardFile('X.KICAD_PCB', fixture('pic_programmer_kicad10.kicad_pcb')).components.length).toBe(63);
  });
});
