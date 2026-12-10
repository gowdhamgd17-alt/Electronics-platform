/**
 * S-expression parser.
 *
 * KiCad (and several other EDA formats) store data as nested lists such as
 * `(pad "1" smd rect (at 0 0) (net "GND"))`. This module turns that text into
 * a tree of lists and atoms. It knows nothing about electronics; format
 * readers (for example `formats/kicad`) interpret the tree.
 */

export type SAtom = string | number;
export type SExpr = SAtom | SList;
export interface SList {
  readonly kind: 'list';
  readonly items: SExpr[];
  /** 1-based line number where the list opened, for error messages. */
  readonly line: number;
}

export class SExprParseError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(`${message} (line ${line})`);
    this.name = 'SExprParseError';
  }
}

const NUMBER_RE = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;

/** Parse one top-level S-expression. Throws SExprParseError on malformed input. */
export function parseSExpr(text: string): SList {
  let i = 0;
  let line = 1;
  const len = text.length;
  const stack: { items: SExpr[]; line: number }[] = [];
  let root: SList | null = null;

  while (i < len) {
    const ch = text.charCodeAt(i);

    // whitespace
    if (ch === 10) {
      line++;
      i++;
      continue;
    }
    if (ch === 32 || ch === 9 || ch === 13) {
      i++;
      continue;
    }

    if (ch === 40 /* ( */) {
      if (root !== null) throw new SExprParseError('Unexpected content after the end of the document', line);
      stack.push({ items: [], line });
      i++;
      continue;
    }

    if (ch === 41 /* ) */) {
      const top = stack.pop();
      if (!top) throw new SExprParseError('Unmatched closing bracket', line);
      const list: SList = { kind: 'list', items: top.items, line: top.line };
      if (stack.length === 0) root = list;
      else stack[stack.length - 1].items.push(list);
      i++;
      continue;
    }

    if (stack.length === 0) {
      throw new SExprParseError('Content found outside of a list', line);
    }
    const current = stack[stack.length - 1].items;

    if (ch === 34 /* " */) {
      // quoted string with backslash escapes
      i++;
      let out = '';
      let start = i;
      let closed = false;
      while (i < len) {
        const c = text.charCodeAt(i);
        if (c === 92 /* \ */) {
          out += text.slice(start, i);
          const next = text[i + 1];
          if (next === undefined) break;
          out += next === 'n' ? '\n' : next === 't' ? '\t' : next;
          i += 2;
          start = i;
          continue;
        }
        if (c === 34) {
          out += text.slice(start, i);
          i++;
          closed = true;
          break;
        }
        if (c === 10) line++;
        i++;
      }
      if (!closed) throw new SExprParseError('Unterminated quoted string', line);
      current.push(out);
      continue;
    }

    // bare atom
    const start = i;
    while (i < len) {
      const c = text.charCodeAt(i);
      if (c === 32 || c === 9 || c === 10 || c === 13 || c === 40 || c === 41 || c === 34) break;
      i++;
    }
    const token = text.slice(start, i);
    current.push(NUMBER_RE.test(token) ? Number(token) : token);
  }

  if (stack.length > 0) {
    throw new SExprParseError('The file ended before all brackets were closed (it may be truncated)', stack[stack.length - 1].line);
  }
  if (!root) throw new SExprParseError('The file does not contain any data', 1);
  return root;
}

// ---- small helpers used by format readers ----

export function isList(e: SExpr | undefined): e is SList {
  return typeof e === 'object' && e !== null && e.kind === 'list';
}

/** The first atom of a list, e.g. `pad` for `(pad "1" ...)`. */
export function head(e: SExpr | undefined): string | undefined {
  if (!isList(e)) return undefined;
  const h = e.items[0];
  return typeof h === 'string' ? h : undefined;
}

/** All direct child lists with the given head. */
export function children(list: SList, name: string): SList[] {
  const out: SList[] = [];
  for (const item of list.items) if (isList(item) && item.items[0] === name) out.push(item);
  return out;
}

/** First direct child list with the given head. */
export function child(list: SList, name: string): SList | undefined {
  for (const item of list.items) if (isList(item) && item.items[0] === name) return item;
  return undefined;
}

export function num(e: SExpr | undefined): number | undefined {
  return typeof e === 'number' ? e : undefined;
}

export function str(e: SExpr | undefined): string | undefined {
  if (typeof e === 'string') return e;
  if (typeof e === 'number') return String(e);
  return undefined;
}
