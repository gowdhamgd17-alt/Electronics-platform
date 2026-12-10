/**
 * Electron main process: owns the window, the native menu and file access.
 * The interface (renderer) never touches the file system directly; it asks
 * through the small, checked API in `preload`.
 */
import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';

const SUPPORTED = ['.kicad_pcb'];
const MAX_BYTES = 200 * 1024 * 1024;

export type OpenResult =
  | { ok: true; fileName: string; text: string }
  | { ok: false; cancelled: true }
  | { ok: false; cancelled: false; error: string };

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1280,
    minHeight: 720,
    backgroundColor: '#0f1115',
    title: 'Electronics Platform',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Links open in the system browser, never inside the app window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (process.env.ELECTRON_RENDERER_URL) void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
}

async function openBoardFile(): Promise<OpenResult> {
  if (!mainWindow) return { ok: false, cancelled: false, error: 'No window is open.' };
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Open board file',
    properties: ['openFile'],
    filters: [{ name: 'Board files', extensions: SUPPORTED.map((e) => e.slice(1)) }],
  });
  if (res.canceled || res.filePaths.length === 0) return { ok: false, cancelled: true };
  const path = res.filePaths[0];
  if (!SUPPORTED.includes(extname(path).toLowerCase())) {
    return { ok: false, cancelled: false, error: `Unsupported file type: ${extname(path) || '(none)'}` };
  }
  try {
    const info = await stat(path);
    if (info.size > MAX_BYTES) return { ok: false, cancelled: false, error: 'This file is larger than 200 MB.' };
    const text = await readFile(path, 'utf8');
    return { ok: true, fileName: basename(path), text };
  } catch (e) {
    return { ok: false, cancelled: false, error: `The file could not be read: ${(e as Error).message}` };
  }
}

function send(channel: string): void {
  mainWindow?.webContents.send('menu', channel);
}

function buildMenu(): void {
  const isMac = process.platform === 'darwin';
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Open Board…', accelerator: 'CmdOrCtrl+O', click: () => send('open') },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Fit Board', accelerator: 'F', registerAccelerator: false, click: () => send('fit') },
        { label: 'Show Top Side', accelerator: 'T', registerAccelerator: false, click: () => send('toggle-top') },
        { label: 'Show Bottom Side', accelerator: 'B', registerAccelerator: false, click: () => send('toggle-bottom') },
        { type: 'separator' },
        { label: 'Find Part or Net', accelerator: 'CmdOrCtrl+F', click: () => send('find') },
        { type: 'separator' },
        { role: 'toggleDevTools' },
        { role: 'togglefullscreen' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  ipcMain.handle('board:open', () => openBoardFile());
  buildMenu();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
