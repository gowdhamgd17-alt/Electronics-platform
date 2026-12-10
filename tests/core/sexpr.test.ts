import { describe, expect, it } from 'vitest';
import { parseSExpr, SExprParseError, child, isList } from '../../src/core/sexpr/parser';

describe('S-expression parser', () => {
  it('parses nested lists, numbers and strings', () => {
    const r = parseSExpr('(pad "1" smd rect (at 1.5 -2 90) (net 3 "GND"))');
    expect(r.items[0]).toBe('pad');
    expect(r.items[1]).toBe('1');
    expect(r.items[2]).toBe('smd');
    const at = child(r, 'at')!;
    expect(at.items).toEqual(['at', 1.5, -2, 90]);
    expect(child(r, 'net')!.items).toEqual(['net', 3, 'GND']);
  });

  it('keeps quoted numbers as strings (pad "1" is a name, not a number)', () => {
    const r = parseSExpr('(pad "01")');
    expect(r.items[1]).toBe('01');
  });

  it('handles escaped quotes and brackets inside strings', () => {
    const r = parseSExpr('(t "a \\"quoted\\" (thing)")');
    expect(r.items[1]).toBe('a "quoted" (thing)');
  });

  it('parses scientific notation and leading-dot numbers', () => {
    const r = parseSExpr('(n 1e-3 .5 -0.25)');
    expect(r.items.slice(1)).toEqual([0.001, 0.5, -0.25]);
  });

  it('treats tokens that only look partly numeric as text', () => {
    const r = parseSExpr('(layer F.Cu 3V3 1.2.3)');
    expect(r.items.slice(1)).toEqual(['F.Cu', '3V3', '1.2.3']);
  });

  it('reports truncated files with the line where the open list started', () => {
    expect(() => parseSExpr('(a\n (b 1)\n (c')).toThrow(SExprParseError);
    try {
      parseSExpr('(a\n (b 1)\n (c');
    } catch (e) {
      expect((e as SExprParseError).line).toBe(3);
      expect((e as Error).message).toMatch(/truncated/);
    }
  });

  it('rejects unmatched closing brackets', () => {
    expect(() => parseSExpr('(a))')).toThrow(/Unmatched/);
  });

  it('rejects unterminated strings', () => {
    expect(() => parseSExpr('(a "oops)')).toThrow(/Unterminated/);
  });

  it('rejects empty and non-list input', () => {
    expect(() => parseSExpr('')).toThrow(/does not contain/);
    expect(() => parseSExpr('hello')).toThrow(/outside of a list/);
  });

  it('rejects a second top-level document', () => {
    expect(() => parseSExpr('(a) (b)')).toThrow(/after the end/);
  });

  it('isList distinguishes lists from atoms', () => {
    const r = parseSExpr('(a (b) c)');
    expect(isList(r.items[1])).toBe(true);
    expect(isList(r.items[2])).toBe(false);
  });
});
