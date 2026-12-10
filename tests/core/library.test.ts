import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { filterDevices, groupByBrand, validateDevice, type DeviceEntry } from '../../src/core/library/types';
import { readKicadPcb } from '../../src/core/formats/kicad/kicadPcbReader';

const catalog = JSON.parse(readFileSync('content/library/catalog.json', 'utf8')) as { devices: DeviceEntry[] };

describe('built-in device catalog', () => {
  it('every entry is valid', () => {
    for (const d of catalog.devices) expect(validateDevice(d), d.id).toEqual([]);
  });

  it('ids are unique', () => {
    const ids = catalog.devices.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every bundled board exists, states its licence and origin, has a licence file beside it, and parses', () => {
    let n = 0;
    for (const d of catalog.devices)
      for (const b of d.boards) {
        if (b.source.kind !== 'bundled') continue;
        const path = `content/boards/${b.source.path}`;
        expect(existsSync(path), path).toBe(true);
        expect(b.source.licence).toBeTruthy();
        expect(b.source.origin).toMatch(/^https:\/\//);
        const dir = path.slice(0, path.lastIndexOf('/'));
        expect(existsSync(`${dir}/README.md`)).toBe(true);
        const doc = readKicadPcb(readFileSync(path, 'utf8'), { sourceName: path });
        expect(doc.pads.length).toBeGreaterThan(0);
        n++;
      }
    expect(n).toBe(4);
  });

  it('commercial phones carry no board data and are marked unverified catalog entries', () => {
    const commercial = catalog.devices.filter((d) => !d.boards.some((b) => b.source.kind === 'bundled'));
    expect(commercial.length).toBeGreaterThan(0);
    for (const d of commercial) {
      expect(d.boards).toEqual([]);
      expect(d.status).toBe('unverified');
    }
  });
});

describe('validation catches bad records', () => {
  it('missing brand, unknown status, bundled board without licence', () => {
    const errs = validateDevice({
      id: 'x', domain: 'mobile', brand: '', model: 'M', status: 'trusted',
      boards: [{ id: 'b', name: 'B', status: 'imported', source: { kind: 'bundled', path: 'p' } }],
    });
    expect(errs.join('|')).toMatch(/missing brand/);
    expect(errs.join('|')).toMatch(/unknown status/);
    expect(errs.join('|')).toMatch(/licence and origin/);
  });
  it('rejects non-objects', () => expect(validateDevice(null)).toEqual(['not an object']));
});

describe('search and grouping', () => {
  const ds = catalog.devices;
  it('finds by brand and model words in any order', () => {
    expect(filterDevices(ds, 'a54 samsung').map((d) => d.model)).toEqual(['Galaxy A54 5G']);
  });
  it('finds a device by one of its board names', () => {
    expect(filterDevices(ds, 'keypad').map((d) => d.id)).toEqual(['zerophone-delta']);
  });
  it('groups by brand in alphabetical order with natural model order', () => {
    const g = groupByBrand(ds);
    expect(g.map((x) => x.brand)).toEqual([...g.map((x) => x.brand)].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })));
    const apple = g.find((x) => x.brand === 'Apple')!;
    expect(apple.devices.map((d) => d.model)).toEqual(['iPhone 12', 'iPhone 13', 'iPhone 14', 'iPhone 15']);
  });
});

describe('device titles', () => {
  it('joins brand, model and variant', async () => {
    const { deviceTitle } = await import('../../src/core/library/types');
    expect(deviceTitle({ brand: 'Samsung', model: 'Galaxy A14' })).toBe('Samsung Galaxy A14');
    expect(deviceTitle({ brand: 'ZeroPhone', model: 'ZeroPhone', variant: 'Delta' })).toBe('ZeroPhone Delta');
  });
});
