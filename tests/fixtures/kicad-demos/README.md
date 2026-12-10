# Test fixtures: KiCad demo board

| File | Source | Licence |
|---|---|---|
| `pic_programmer_kicad8.kicad_pcb` | KiCad project, tag `8.0.0`, `demos/pic_programmer/pic_programmer.kicad_pcb` (https://gitlab.com/kicad/code/kicad) | CC BY-SA 4.0 |
| `pic_programmer_kicad10.kicad_pcb` | KiCad project, `master` branch (KiCad 10 format), same path, downloaded 2026-12-10 | CC BY-SA 4.0 |

KiCad's `LICENSE.README` states: "Licensed under CC BY-SA 4.0: All the demo files provided in demos/*".
Attribution: the KiCad Developers. These files are unmodified. They are used only as test data and
are not shipped with the application.

Data status: **Imported** (test fixture). This board is not a mobile phone. It is used because it is
real, legally usable, and saved in two different KiCad file-format versions, which lets the tests
confirm both formats give identical connectivity.

Known difference between the two files: the KiCad 10 library renamed connector J1's two
unconnected shield pads from `0` to `SH`.
