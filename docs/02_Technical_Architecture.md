# 02 Technical Architecture

Approved stack (D-004): **Electron + React + TypeScript**, Vite build (electron-vite), Canvas rendering,
SQLite planned for local data. Testing: Vitest (unit and accuracy), Playwright (end to end).

## Layers

```
┌──────────────────── Renderer (React) ────────────────────┐
│ App shell · Explorer · BoardCanvas · Inspector · Status  │
│ viewerStore (one reducer)       canvas/ (pure drawing)    │
└───────────────┬──────────────────────────────────────────┘
                │ uses
┌───────────────▼──────────── Core engine (pure TS) ────────┐
│ model/board.ts      format-independent board model        │
│ formats/registry    picks a reader by file type           │
│ formats/kicad       KiCad 6+ reader                        │
│ analysis/boardIndex net lookup, hit testing, search        │
│ sexpr/parser        generic S-expression parser            │
└───────────────────────────────────────────────────────────┘
┌──────────── Main process (Electron) ──────────┐  ┌ Preload ┐
│ window · native menu · file dialog + checks   │◄─┤ 2 calls │
└───────────────────────────────────────────────┘  └─────────┘
```

## Key rules
- **The core has no UI or Electron code.** It can be reused later by a server, a command-line import tool or a worker.
- **Every format converts into one board model.** Adding ODB++ or another format never changes the viewer.
- **Nothing is invented.** Nets come only from the file. Every board carries provenance and a data status (`imported` for files).
  Skipped content is listed as a warning and shown to the user.
- **Security:** context isolation on, Node disabled in the page, sandboxed preload exposing two functions,
  a Content Security Policy, file type and size (200 MB) checks, external links open in the system browser.

## Performance (measured, development machine)
| Board | Parse | Notes |
|---|---|---|
| pic_programmer (63 parts, 247 pins) | ~20 to 60 ms | well within target |

Not yet measured: large phone boards (2,000+ parts). Planned: parse in a background worker, move to WebGL if Canvas 2D
frame times exceed 16 ms on such boards.
