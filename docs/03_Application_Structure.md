# 03 Application Structure

| Path | Responsibility |
|---|---|
| `src/core/model/board.ts` | Board, Component, Pad, Net, Track, Via, Provenance, DataStatus types |
| `src/core/sexpr/parser.ts` | Generic S-expression parser with line-numbered errors |
| `src/core/formats/kicad/kicadPcbReader.ts` | KiCad 6 to 10 `.kicad_pcb` reader (numbered and named net formats) |
| `src/core/formats/registry.ts` | File type to reader, size limit |
| `src/core/geometry/transform.ts` | Footprint rotation and hit-test geometry |
| `src/core/analysis/boardIndex.ts` | Net summaries, pin and part hit testing (grid index), search |
| `src/main/index.ts` | Window, menu, file dialog |
| `src/preload/index.ts` | `openBoardFile()`, `onMenu()` bridge |
| `src/renderer/src/App.tsx` | Shell layout, shortcuts, drag-and-drop, loading and errors |
| `src/renderer/src/state/viewerStore.ts` | Viewer state reducer |
| `src/renderer/src/canvas/*` | Viewport maths, board drawing, canvas interaction |
| `src/renderer/src/components/*` | Explorer (left) and Inspector (right) panels |
| `src/renderer/src/styles/tokens.css` | Design tokens (draft, dark theme) |

## Conventions
TypeScript strict mode. Units are millimetres, Y points down. Angles are degrees, counter-clockwise on screen.
User-facing errors are plain English and say what to do next.
