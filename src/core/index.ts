/**
 * Core engine: pure TypeScript with no dependency on Electron or React, so it
 * can be tested on its own and reused by a server or command-line tool later.
 */
export * from './model/board';
export * from './analysis/boardIndex';
export { readKicadPcb, BoardFileError, MIN_SUPPORTED_VERSION } from './formats/kicad/kicadPcbReader';
export { openBoardFile, SUPPORTED_EXTENSIONS, MAX_BOARD_FILE_BYTES } from './formats/registry';
