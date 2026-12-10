/**
 * Picks the right reader for a file. New formats (ODB++, IPC-2581, others)
 * are added here without touching the viewer.
 */
import type { BoardDocument } from '../model/board';
import { BoardFileError, readKicadPcb } from './kicad/kicadPcbReader';

export const SUPPORTED_EXTENSIONS = ['kicad_pcb'] as const;

/** Safety limit. Large real boards are well under this; it stops runaway input. */
export const MAX_BOARD_FILE_BYTES = 200 * 1024 * 1024;

export function openBoardFile(fileName: string, text: string): BoardDocument {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (text.length > MAX_BOARD_FILE_BYTES) {
    throw new BoardFileError('This file is larger than 200 MB, which is above the current safety limit.');
  }
  switch (ext) {
    case 'kicad_pcb':
      return readKicadPcb(text, { sourceName: fileName });
    default:
      throw new BoardFileError(
        `".${ext}" files are not supported yet. Supported: ${SUPPORTED_EXTENSIONS.map((e) => '.' + e).join(', ')}.`,
      );
  }
}
