# Electronics Platform (working name)

Desktop application for the Universal Electronics Engineering Platform.
Release 1 focus: helping repair technicians inspect boards, find parts and trace nets.

## What works today (v0.1.0)

- Open a KiCad board file (`.kicad_pcb`, KiCad 6 and newer) via the menu, toolbar, Ctrl+O or drag-and-drop.
- See the board: outline, top and bottom copper tracks, vias, pads and part labels.
- Pan (drag), zoom at the cursor (scroll wheel), fit (F), show or hide top and bottom sides (T and B).
- Click a pin to select it. Its whole net is highlighted, and the inspector lists every connected pin and part.
- Click a part to see its pins and the net of each pin.
- Search parts by reference, value or footprint, and nets by name (Ctrl+F, Enter jumps to the first match).
- Data source panel: every board shows its file, format version and data status (**Imported**, never "Verified").
- Clear, plain-English errors for damaged, truncated, unsupported or KiCad 5 files.

- Device library: browse devices by brand, open a device's boards, add your own devices.
- For any device: import a board file, or add a board photo and label its parts (marked User-created).
- Bundled example: ZeroPhone (open-hardware phone, 4 boards, GPL-3.0, see `content/boards/zerophone-delta/`).
- Reads KiCad 4 to 10 board files.

Not yet: copper zones (filled areas) are not drawn (their nets are still listed), no schematic view,
no proprietary boardview formats, no database or accounts.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` | Run the desktop app with live reload |
| `npm run build` | Build the desktop app into `out/` |
| `npm test` | Unit and engineering-accuracy tests (Vitest) |
| `npm run test:e2e` | Opens real boards in Chrome and checks the viewer end to end |
| `npm run typecheck` | TypeScript type check |
| `npm run web:dev` | Run the interface in a browser (no Electron), for UI work |
| `npm run web:build` | Build the browser version into `dist-web/` |

## Structure

```
src/core/        Engine: pure TypeScript, no UI. Board model, file readers, analysis, device library model.
content/         Bundled catalog (library/catalog.json) and openly licensed boards (boards/).
src/main/        Electron main process: window, menu, safe file access.
src/preload/     The only bridge between the interface and the OS (two functions).
src/renderer/    React interface: shell, panels, board canvas, design tokens.
tests/core/      Unit and engineering-accuracy tests.
tests/e2e/       End-to-end viewer checks in a real browser.
tests/fixtures/  Real, openly licensed board files (see their README for licences).
docs/            Architecture, roadmap, test cases and change log.
```

Proprietary. All rights reserved.
