/**
 * The only bridge between the interface and the operating system.
 * Exposes exactly two capabilities, nothing else.
 */
import { contextBridge, ipcRenderer } from 'electron';

const api = {
  openBoardFile: () => ipcRenderer.invoke('board:open'),
  onMenu: (cb: (command: string) => void) => {
    const listener = (_e: unknown, command: string) => cb(command);
    ipcRenderer.on('menu', listener);
    return () => ipcRenderer.removeListener('menu', listener);
  },
};

contextBridge.exposeInMainWorld('platform', api);
