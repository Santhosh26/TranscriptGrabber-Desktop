import { Tray, Menu, nativeImage, BrowserWindow, clipboard, app } from 'electron';
import { extractVideoId } from './services/youtube';
import { getHistory } from './services/storage';

let tray: Tray | null = null;

export function createTray(getMainWindow: () => BrowserWindow | null): void {
  // Create a 16x16 tray icon from a data URL (orange play button)
  const icon = nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAA' +
    'mklEQVQ4T2NkoBAwUqifAacBf/79+8/AwMDIQIoBDAwM/xkZGf8zMDD8J9YAJkZGRkYm' +
    'JiYGJmIsYPj//z/D////GRgYGRmJMoCBgYHh/////xn+//9PlAuYmJgYmJiYiA8DRkZG' +
    'BkZGRgYmYgxgYmJiYGJiYmBkYmIk2gUMDIwMjIyMDEQ7gYGBgYGRkZGBKBcQkwYA2jUk' +
    'ESfLJDwAAAAASUVORK5CYII='
  ).resize({ width: 16, height: 16 });

  tray = new Tray(icon);
  tray.setToolTip('TranscriptGrabber');

  tray.on('click', () => {
    const win = getMainWindow();
    if (win) {
      if (win.isVisible()) {
        win.focus();
      } else {
        win.show();
      }
    }
  });

  updateTrayMenu(getMainWindow);
}

export function updateTrayMenu(getMainWindow: () => BrowserWindow | null): void {
  if (!tray) return;

  let recentItems: Electron.MenuItemConstructorOptions[] = [];
  try {
    const history = getHistory(5);
    if (history.length > 0) {
      recentItems = [
        { type: 'separator' },
        { label: 'Recent', enabled: false },
        ...history.map(entry => ({
          label: entry.videoTitle || entry.videoId,
          click: () => {
            const win = getMainWindow();
            if (win) {
              win.show();
              win.focus();
              win.webContents.send('load-video', entry.videoId, entry.languageCode);
            }
          },
        })),
      ];
    }
  } catch {
    // History not available yet
  }

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Open TranscriptGrabber',
      click: () => {
        const win = getMainWindow();
        if (win) {
          win.show();
          win.focus();
        }
      },
    },
    {
      label: 'Paste URL & Grab',
      click: () => {
        const clipText = clipboard.readText();
        const videoId = extractVideoId(clipText);
        if (videoId) {
          const win = getMainWindow();
          if (win) {
            win.show();
            win.focus();
            win.webContents.send('paste-and-grab', clipText);
          }
        }
      },
    },
    ...recentItems,
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
}

export function destroyTray(): void {
  tray?.destroy();
  tray = null;
}
