import { autoUpdater } from 'electron-updater';
import { BrowserWindow, Notification } from 'electron';

export function initAutoUpdater(): void {
  // Silent — don't prompt the user for every check
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', (info) => {
    console.log('Update available:', info.version);
    if (Notification.isSupported()) {
      new Notification({
        title: 'Update Available',
        body: `TranscriptGrabber v${info.version} is downloading...`,
      }).show();
    }
  });

  autoUpdater.on('update-downloaded', (info) => {
    console.log('Update downloaded:', info.version);
    if (Notification.isSupported()) {
      const notification = new Notification({
        title: 'Update Ready',
        body: `TranscriptGrabber v${info.version} will install on next restart. Click to restart now.`,
      });
      notification.on('click', () => {
        autoUpdater.quitAndInstall(false, true);
      });
      notification.show();
    }

    // Also notify the renderer so it can show an in-app banner
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      win.webContents.send('update-ready', info.version);
    }
  });

  autoUpdater.on('error', (err) => {
    // Silent — don't bother the user if update check fails (e.g. offline)
    console.log('Auto-update error:', err.message);
  });

  // Check for updates after a short delay (don't block startup)
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {});
  }, 5000);

  // Re-check every 4 hours for long-running sessions
  setInterval(() => {
    autoUpdater.checkForUpdates().catch(() => {});
  }, 4 * 60 * 60 * 1000);
}
