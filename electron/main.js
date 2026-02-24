
import { app, BrowserWindow, screen, ipcMain, dialog } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { autoUpdater } = require('electron-updater');
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Log update progress (useful for debugging)
autoUpdater.logger = console;
autoUpdater.autoDownload = false;

let mainWindow;

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;

  mainWindow = new BrowserWindow({
    width: width,
    height: height,
    minWidth: 1024,
    minHeight: 768,
    backgroundColor: '#0f172a',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false 
    },
    autoHideMenuBar: true,
    title: "NEXUSL POS",
  });

  mainWindow.maximize();
  const isDev = process.env.NODE_ENV === 'development' || process.argv.includes('--dev');
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Check for updates once window is ready
  if (!isDev) {
      autoUpdater.checkForUpdatesAndNotify();
  }
}

app.whenReady().then(createWindow);

// --- AUTO UPDATER EVENTS ---
autoUpdater.on('update-available', (info) => {
    mainWindow.webContents.send('update-available', info);
});

autoUpdater.on('download-progress', (progressObj) => {
    mainWindow.webContents.send('update-download-progress', progressObj.percent);
});

autoUpdater.on('update-downloaded', (info) => {
    mainWindow.webContents.send('update-ready');
});

ipcMain.handle('start-download-update', () => {
    autoUpdater.downloadUpdate();
});

ipcMain.handle('install-update', () => {
    autoUpdater.quitAndInstall();
});

// --- HARDWARE INTEGRATION (Existing logic preserved) ---
let SerialPort;
let net;
const openPorts = new Map(); 

try {
    SerialPort = require('serialport').SerialPort;
    net = require('net');
} catch (e) {
    console.warn("Hardware libraries (serialport/net) not found. Running in Mock mode.");
}

async function getOrOpenPort(path, baudRate = 9600) {
    if (!SerialPort) return null;
    if (openPorts.has(path)) return openPorts.get(path);

    return new Promise((resolve) => {
        const port = new SerialPort({ path, baudRate, autoOpen: false });
        port.open((err) => {
            if (err) {
                console.error(`Failed to open port ${path}:`, err.message);
                resolve(null);
            } else {
                openPorts.set(path, port);
                resolve(port);
            }
        });
    });
}

// --- IPC HANDLERS FOR HARDWARE ---
ipcMain.handle('terminal-transaction', async (event, { config, amount, reference }) => {
    if (!net || !config.enabled) {
        return new Promise(resolve => {
            setTimeout(() => {
                const success = Math.random() > 0.1;
                resolve({ 
                    success, 
                    reference: success ? `TRX-${Math.floor(Math.random() * 1000000)}` : null,
                    error: success ? null : "Transacción declinada por el banco"
                });
            }, 3000);
        });
    }

    if (config.type === 'IP') {
        return new Promise(resolve => {
            const client = new net.Socket();
            let responseReceived = false;
            client.connect(config.port || 1000, config.address, () => {
                const payload = JSON.stringify({ action: 'SALE', amount, ref: reference });
                client.write(payload);
            });
            client.on('data', (data) => {
                responseReceived = true;
                const result = JSON.parse(data.toString());
                client.destroy();
                resolve({ success: result.status === 'APPROVED', reference: result.bank_ref, error: result.message });
            });
            client.on('error', (err) => { if (!responseReceived) resolve({ success: false, error: `Error: ${err.message}` }); });
            setTimeout(() => { if (!responseReceived) { client.destroy(); resolve({ success: false, error: "Timeout" }); } }, 60000);
        });
    }
    return { success: false, error: "Configuración no soportada" };
});

ipcMain.handle('printer-escpos-command', async (event, { portPath, commandType }) => {
    const port = await getOrOpenPort(portPath);
    const COMMANDS = { 'OPEN_DRAWER': [0x1B, 0x70, 0x00, 0x19, 0xFA], 'FULL_CUT': [0x1D, 0x56, 0x00], 'PARTIAL_CUT': [0x1D, 0x56, 0x01] };
    const bytes = COMMANDS[commandType];
    if (!bytes || !port) return { success: !!bytes, mock: !port };
    return new Promise(resolve => { port.write(Buffer.from(bytes), (err) => resolve({ success: !err, error: err?.message })); });
});

ipcMain.handle('scale-get-weight', async (event, { portPath, baudRate }) => {
    const port = await getOrOpenPort(portPath, baudRate || 9600);
    if (!port) return { success: true, weight: parseFloat((Math.random() * 2).toFixed(3)), mock: true };
    return new Promise(resolve => {
        port.write('W\r', () => {
            const onData = (data) => {
                const match = data.toString().match(/[-+]?[0-9]*\.?[0-9]+/);
                if (match) { port.removeListener('data', onData); resolve({ success: true, weight: parseFloat(match[0]) }); }
            };
            port.once('data', onData);
            setTimeout(() => { port.removeListener('data', onData); resolve({ success: false, error: 'Timeout' }); }, 2000);
        });
    });
});

ipcMain.handle('fiscal-print', async (event, payload) => ({ success: true }));
