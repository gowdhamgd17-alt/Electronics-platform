/**
 * Engineering-accuracy tests on real phone boards in the older KiCad 4
 * format: the ZeroPhone (Delta) open-hardware phone, GPL-3.0
 * (see content/boards/zerophone-delta/README.md).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readKicadPcb } from '../../src/core/formats/kicad/kicadPcbReader';
import { pointInPadShape } from '../../src/core/geometry/transform';
import type { BoardSide } from '../../src/core/model/board';

const DIR = 'content/boards/zerophone-delta/';
const boards = {
  'main-back-board.kicad_pcb': { modules: 118, pads: 369 },
  'front-board.kicad_pcb': { modules: 97, pads: 356 },
  'keypad-board.kicad_pcb': { modules: 32, pads: 132 },
  'battery-18650-board.kicad_pcb': { modules: 5, pads: 19 },
};

describe('ZeroPhone boards (KiCad 4 format)', () => {
  for (const [file, expected] of Object.entries(boards)) {
    const raw = readFileSync(DIR + file, 'utf8');
    const doc = readKicadPcb(raw, { sourceName: file });

    it(`${file}: every module and pad is read`, () => {
      expect(doc.provenance.formatVersion).toBe('4');
      expect(doc.components.length).toBe((raw.match(/^\s*\(module /gm) ?? []).length);
      expect(doc.components.length).toBe(expected.modules);
      expect(doc.pads.length).toBe(expected.pads);
      expect(doc.pads.length).toBe((raw.match(/^\s*\(pad /gm) ?? []).length);
      expect(doc.tracks.length).toBe((raw.match(/^\s*\(segment /gm) ?? []).length);
    });

    it(`${file}: parts carry real reference designators from the file`, () => {
      const refs = doc.components.map((c) => c.reference);
      expect(refs.filter((r) => r.startsWith('?'))).toEqual([]);
    });

    it(`${file}: every copper track ending on a pad (same copper side, pad shape respected) is on that pad's net`, () => {
      let contacts = 0;
      for (const t of doc.tracks) {
        const side: BoardSide | null = t.layer === 'F.Cu' ? 'top' : t.layer === 'B.Cu' ? 'bottom' : null;
        if (!side) continue;
        for (const end of [t.start, t.end]) {
          const pad = doc.pads.find((p) => p.sides.includes(side) && pointInPadShape(end, p));
          if (!pad) continue;
          contacts++;
          expect(pad.netId, `${file} track end ${end.x},${end.y}`).toBe(t.netId);
        }
      }
      expect(contacts).toBeGreaterThan(expected.pads / 2);
    });
  }

  it('the main board has bottom-side parts and they are placed correctly (covered by the track test above)', () => {
    const doc = readKicadPcb(readFileSync(DIR + 'main-back-board.kicad_pcb', 'utf8'), { sourceName: 'x' });
    expect(doc.components.filter((c) => c.side === 'bottom').length).toBeGreaterThan(10);
    expect(doc.outline.length).toBeGreaterThan(4);
  });
});

describe('pad shape hit testing', () => {
  const oval = { position: { x: 0, y: 0 }, width: 2, height: 1.524, rotation: 0, shape: 'oval' };
  it('an oval pad excludes the corners of its bounding box', () => {
    // a real case from the ZeroPhone main board: a neighbouring track passes this corner
    expect(pointInPadShape({ x: -0.945, y: 0.72 }, oval)).toBe(false);
    expect(pointInPadShape({ x: -0.9, y: 0 }, oval)).toBe(true);
  });
  it('a circle pad uses its radius', () => {
    const c = { position: { x: 1, y: 1 }, width: 2, height: 2, rotation: 0, shape: 'circle' };
    expect(pointInPadShape({ x: 1.9, y: 1.9 }, c)).toBe(false);
    expect(pointInPadShape({ x: 1.6, y: 1.6 }, c)).toBe(true);
  });
  it('rotation is respected', () => {
    const r = { position: { x: 0, y: 0 }, width: 4, height: 1, rotation: 90, shape: 'rect' };
    expect(pointInPadShape({ x: 0, y: 1.8 }, r)).toBe(true);
    expect(pointInPadShape({ x: 1.8, y: 0 }, r)).toBe(false);
  });
});
