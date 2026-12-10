/**
 * Access to the desktop shell. Inside Electron this uses the preload bridge;
 * in a plain browser (used for UI testing) it falls back to a file picker.
 */
export type OpenResult =
  | { ok: true; fileName: string; text: string }
  | { ok: false; cancelled: true }
  | { ok: false; cancelled: false; error: string };

interface PlatformBridge {
  openBoardFile(): Promise<OpenResult>;
  onMenu(cb: (command: string) => void): () => void;
}

declare global {
  interface Window {
    platform?: PlatformBridge;
  }
}

export const isDesktop = typeof window !== 'undefined' && !!window.platform;

export function openBoardFile(): Promise<OpenResult> {
  if (window.platform) return window.platform.openBoardFile();
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.kicad_pcb';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve({ ok: false, cancelled: true });
      resolve(await readBrowserFile(f));
    };
    input.click();
  });
}

export async function readBrowserFile(f: File): Promise<OpenResult> {
  try {
    return { ok: true, fileName: f.name, text: await f.text() };
  } catch (e) {
    return { ok: false, cancelled: false, error: (e as Error).message };
  }
}

export function onMenu(cb: (command: string) => void): () => void {
  return window.platform?.onMenu(cb) ?? (() => {});
}
