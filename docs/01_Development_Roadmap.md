# 01 Development Roadmap

Status key: Done · In progress · Next · Later. Decisions are tracked in the project's `03_Product_Decisions.md`.

## Release 1: Mobile repair technicians (approved D-001)

| # | Increment | Status |
|---|---|---|
| 1.1 | App foundation: Electron shell, secure file opening, design tokens | Done (v0.1.0) |
| 1.2 | Board engine: format-independent board model, KiCad reader, net index | Done (v0.1.0) |
| 1.3 | Board viewer: render, pan/zoom, click pin → highlight net, inspector, search | Done (v0.1.0) |
| 1.3b | Device library, device pages, import board per device, board photo maps | Done (v0.2.0) |
| 1.4 | Copper zones (filled areas) drawn; silkscreen and part outlines | Next |
| 1.5 | Bottom-side mirrored view; multi-document tabs | Next |
| 1.6 | Open standard manufacturing formats: IPC-2581 and ODB++ | Later |
| 1.7 | Common repair boardview formats, after a legal review of each format | Later (needs legal review) |
| 1.8 | Schematic viewer (PDF first), linked to the board by part reference | Later |
| 1.9 | Local project storage (SQLite): notes, repair cases, measurements, all with data status | Later |
| 1.10 | Component and IC database built from our own original data | Later |
| 1.11 | Accounts, licensing, installer, auto-update | Later |

## Content strategy (approved D-003)
Users open files they legally hold. We ship only openly licensed reference boards. A licensed library comes later.
