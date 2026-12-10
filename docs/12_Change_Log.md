# 12 Change Log

## v0.2.0 (2026-12-10)
- New: Device library (Devices tab): brand, then device, then boards, with search and "Add device".
- New: Device page with honest board status, import a board file for any device, or add a board photo.
- New: Board photo maps: place and name labels on a board photo. Marked User-created and saved on this computer.
- New: Reads older KiCad 4 and 5 boards (`module` format, legacy arcs).
- New: Bundled open-hardware phone: ZeroPhone (Delta), 4 boards, GPL-3.0, with attribution and licence.
- New: Shape-aware pin clicking (round and oval pins no longer catch clicks at their corners).
- Fix: Content Security Policy now allows local photo previews (blob: images).
- Known gaps: copper zones not drawn; no mirrored bottom view; photo labels are positions only (no nets).

## v0.1.0 (2026-12-10)
- New: Electron + React + TypeScript application foundation.
- New: Board engine with KiCad 6 to 10 reader, net index, search and hit testing.
- New: Board viewer with pan, zoom, side toggles, pin-to-net highlighting, part and net inspector, data-source panel.
- New: 41 unit and accuracy tests, end-to-end viewer checks in Chrome.
- Known gaps: copper zones not drawn; no mirrored bottom view; only KiCad files supported.
