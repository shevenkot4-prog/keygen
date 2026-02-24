
import { StateCreator } from 'zustand';
import { StoreState, SystemSlice } from '../storeTypes';
import { db, seedDatabase } from '../../db';
import { WebOrder } from '../../types';
import { LicenseService } from '../../services/LicenseService';
import { CloudSyncService } from '../../services/CloudSyncService';
import { getTrustedDate, syncTimeKeeper, validateTimeIntegrity } from '../../utils/dateTime';
import { io, Socket } from 'socket.io-client';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';

/* fix: Expand global Window interface to include missing electron ipcRenderer methods used in this slice */
declare global {
    interface Window {
        electron?: {
            ipcRenderer: {
                invoke: (channel: string, data?: any) => Promise<any>;
                on: (channel: string, listener: (...args: any[]) => void) => void;
            }
        };
    }
}

const PRECONFIGURED_SERVER_URL = window.location.origin; 
const AUTO_CONNECT_ON_INSTALL = true;
const APP_VERSION = "1.0.3"; // Local hardcoded version

const getDeviceFingerprint = () => {
    let id = localStorage.getItem('nexus_device_id');
    if (!id) {
        id = 'DEV-' + Math.random().toString(36).substr(2, 9).toUpperCase();
        localStorage.setItem('nexus_device_id', id);
    }
    return id;
};

let socket: Socket | null = null;

export const createSystemSlice: StateCreator<StoreState, [], [], SystemSlice> = (set, get) => ({
    isLoading: true,
    toasts: [],
    confirmModal: null,
    promptModal: null,
    isDockHidden: false,
    showGlobalCalculator: false,
    isZenMode: false,
    isTrainingMode: false,
    
    companySettings: null,
    exchangeRate: parseFloat(localStorage.getItem('nexus_exchange_rate') || '1'),
    rateCurrency: (localStorage.getItem('nexus_rate_currency') as 'USD' | 'EUR') || 'USD',
    currencyMode: 'VES',
    deviceFingerprint: getDeviceFingerprint(),
    licenseStatus: 'TRIAL',
    licenseToken: null,
    daysRemaining: 30,
    generatedLicenseKey: '',
    timeOffset: 0, 
    
    customBackHandler: null,
    setCustomBackHandler: (handler) => set({ customBackHandler: handler }),

    remoteOrders: [],
    isKioskMode: false,
    kioskAccessibilityMode: false,
    kioskLanguage: 'ES',
    assistantPrompt: '',
    chatMessages: [],
    dashboardMetrics: { todaySales: 0, todayCount: 0, trend: 'FLAT', percentage: 0 },
    auditLogs: [],

    logAudit: async (title, details, type, referenceId) => {
        const date = getTrustedDate().toISOString();
        const entry = {
            date,
            title,
            details,
            type,
            user: get().currentUser?.username || 'Sistema',
            referenceId
        };
        await db.auditLogs.add(entry);
        set(state => ({ 
            auditLogs: [entry, ...state.auditLogs].slice(0, 200)
        }));
        
        await CloudSyncService.addToQueue('AUDIT_LOG', entry);
        get().startCloudSync();
    },

    initialize: async () => {
        try {
            await get().syncTimeWithServer();

            window.addEventListener('online', () => {
                get().showToast("Conexión restaurada. Sincronizando datos...", "INFO");
                get().startCloudSync();
            });

            // ESCUCHAR ACTUALIZACIONES DE PWA
            window.addEventListener('app-update-available', (e: any) => {
                const registration = e.detail;
                get().showToast("Nueva versión disponible. Recargando...", "INFO");
                setTimeout(() => {
                    if (registration.waiting) {
                        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
                    }
                    window.location.reload();
                }, 2000);
            });

            // ESCUCHAR ACTUALIZACIONES DE ELECTRON
            /* fix: Access ipcRenderer safely and use defined 'on' method */
            if (window.electron && window.electron.ipcRenderer) {
                window.electron.ipcRenderer.on('update-available', (info: any) => {
                    get().showToast(`Actualización v${info.version} disponible`, "INFO");
                });
                window.electron.ipcRenderer.on('update-ready', () => {
                    set({
                        confirmModal: {
                            title: "Actualización Lista",
                            message: "La nueva versión se ha descargado. ¿Desea reiniciar para instalar ahora?",
                            confirmText: "Reiniciar e Instalar",
                            /* fix: Pass optional data argument to satisfy invoke signature */
                            onConfirm: () => window.electron!.ipcRenderer.invoke('install-update', null)
                        }
                    });
                });
            }

            const timeCheck = validateTimeIntegrity();
            if (!timeCheck.isValid) {
                set({ isLoading: false, licenseStatus: 'EXPIRED' });
                return;
            }

            await seedDatabase();

            let [settings] = await db.settings.toArray();
            const products = await db.products.toArray();
            const users = await db.users.toArray();
            const roles = await db.roles.toArray();
            const customers = await db.customers.toArray();
            const suppliers = await db.suppliers.toArray();
            const auditLogs = await db.auditLogs.orderBy('date').reverse().limit(200).toArray();
            
            const reg = await db.registeredCompanies.toCollection().first();
            let licenseStatus: 'ACTIVE' | 'TRIAL' | 'EXPIRED' = 'TRIAL';
            let daysRemaining = 30;
            let licenseToken = localStorage.getItem('nexus_license_jwt');
            const deviceId = getDeviceFingerprint();
            
            if (!settings) {
                settings = { 
                    companyId: 'DEFAULT', 
                    name: 'Mi Empresa', 
                    rif: '', 
                    ivaRate: 16, 
                    currencyMode: 'VES',
                    apiConfig: {
                        enabled: AUTO_CONNECT_ON_INSTALL,
                        baseUrl: PRECONFIGURED_SERVER_URL,
                        apiKey: 'nexus-app-key',
                        autoSync: true
                    }
                };
            }

            if (reg && licenseToken) {
                const validation = await LicenseService.verifyLicenseToken(licenseToken, reg.companyId, deviceId);
                if (validation.valid) {
                    licenseStatus = 'ACTIVE';
                    daysRemaining = validation.daysRemaining;
                    settings.licensePlan = validation.plan;
                } else {
                    licenseStatus = 'EXPIRED';
                    daysRemaining = 0;
                    settings.licensePlan = 'DEMO';
                }
            }

            set({
                companySettings: settings, products, users, roles, customers, suppliers, auditLogs,
                licenseStatus, licenseToken, daysRemaining, isLoading: false
            });
            
            await get().loadTransactionsByRange();
            
            if (settings.apiConfig?.enabled) {
                get().startCloudSync();
            }

            // Check for OTA updates manifest
            get().checkForUpdates();

        } catch (error) {
            set({ isLoading: false });
        }
    },

    checkForUpdates: async () => {
        try {
            const res = await fetch('./version.json', { cache: 'no-store' });
            if (res.ok) {
                const info = await res.json();
                if (info.version !== APP_VERSION) {
                    console.log(`Update found: ${APP_VERSION} -> ${info.version}`);
                    // The service worker updatefound event will handle the reload if it's a PWA
                    // Here we just log for telemetry or custom OTA notification
                }
            }
        } catch (e) {}
    },

    syncTimeWithServer: async () => {
        try {
            const response = await fetch('https://worldtimeapi.org/api/timezone/Etc/UTC', { cache: 'no-store' });
            if (response.ok) {
                const data = await response.json();
                syncTimeKeeper(new Date(data.utc_datetime).getTime());
            }
        } catch (e) {}
    },

    showToast: (message, type = 'INFO') => {
        const id = Date.now();
        set(state => ({ toasts: [...state.toasts, { id, message, type }] }));
        setTimeout(() => set(state => ({ toasts: state.toasts.filter(t => t.id !== id) })), 3000);
    },
    closeConfirm: () => set({ confirmModal: null }),
    closePrompt: () => set({ promptModal: null }),
    
    setExchangeRate: (rate) => {
        localStorage.setItem('nexus_exchange_rate', rate.toString());
        set({ exchangeRate: rate });
    },

    setCurrencyMode: (mode) => set({ currencyMode: mode }),

    toggleDarkMode: () => {
        const settings = get().companySettings;
        if (settings) get().updateSettings({ ...settings, darkMode: !settings.darkMode });
    },
    vibrate: (ms) => { if (navigator.vibrate) navigator.vibrate(ms); },
    playSound: (type) => { },
    requestNotificationPermission: async () => {
        if (!('Notification' in window)) return false;
        try {
            const permission = await Notification.requestPermission();
            return permission === 'granted';
        } catch (e) { return false; }
    },

    updateSettings: async (settings) => {
        if (settings.id) await db.settings.update(settings.id, settings);
        else await db.settings.add(settings);
        set({ companySettings: settings });
        await CloudSyncService.addToQueue('SETTINGS_UPDATE', settings);
        get().startCloudSync();
    },
    verifyCompanyRegistration: async (id) => {
        const company = await db.registeredCompanies.where('companyId').equals(id).first();
        return !!company;
    },
    registerNewCompany: async (data) => {
        await db.registeredCompanies.add({ companyId: data.rif, name: data.companyName, status: 'ACTIVE', licenseKey: 'TRIAL', maxUsers: 5 });
        await db.settings.clear();
        await db.settings.add({ 
            companyId: data.rif, name: data.companyName, rif: data.rif, ivaRate: 16, currencyMode: 'VES',
            apiConfig: { enabled: AUTO_CONNECT_ON_INSTALL, baseUrl: PRECONFIGURED_SERVER_URL, apiKey: 'nexus-app-key', autoSync: true }
        });
        return true;
    },
    activateLicense: async (key) => {
        const { companySettings, deviceFingerprint } = get();
        if (!companySettings) return false;
        const result = await LicenseService.activateLicenseWithCloud(key, companySettings.rif, deviceFingerprint);
        if (result.success && result.token) {
            localStorage.setItem('nexus_license_jwt', result.token);
            const validation = await LicenseService.verifyLicenseToken(result.token, companySettings.rif, deviceFingerprint);
            set({ 
                licenseStatus: 'ACTIVE', licenseToken: result.token, daysRemaining: validation.daysRemaining,
                companySettings: { ...companySettings, licensePlan: validation.plan }
            });
            return true;
        }
        return false;
    },
    createBackup: async (password) => {
        const data = JSON.stringify({ products: get().products, transactions: get().transactions });
        const fileName = `backup_${Date.now()}.nexus`;
        if (Capacitor.isNativePlatform()) {
            await Filesystem.writeFile({ path: fileName, data, directory: Directory.Documents, encoding: Encoding.UTF8 });
            return;
        }
        const a = document.createElement('a'); 
        a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); 
        a.download = fileName; a.click();
    },
    restoreBackup: async (file, pass) => true,
    clearGeneratedLicense: () => set({ generatedLicenseKey: '' }),
    
    toggleGlobalCalculator: () => set(state => ({ showGlobalCalculator: !state.showGlobalCalculator })),
    setZenMode: (enabled) => set({ isZenMode: enabled }),
    setTrainingMode: (enabled) => set({ isTrainingMode: enabled }),
    refreshDashboard: async () => {},

    setKioskMode: (enabled) => set({ isKioskMode: enabled }),
    setKioskAccessibility: (enabled) => set({ kioskAccessibilityMode: enabled }),
    setKioskLanguage: (lang) => set({ kioskLanguage: lang }),
    setAssistantPrompt: (prompt) => set({ assistantPrompt: prompt }),
    addChatMessage: (msg) => set(state => ({ chatMessages: [...state.chatMessages, msg] })),
    setDockHidden: (hidden) => set({ isDockHidden: hidden }),

    generateEcommerceSite: async () => `<!DOCTYPE html><html><body>Store</body></html>`,
    
    startCloudSync: async () => {
        const { companySettings, products, updateSettings, loadRemoteOrders, showToast } = get();
        if (!companySettings || !companySettings.apiConfig?.enabled || !companySettings.apiConfig?.baseUrl) return;

        const config = companySettings.apiConfig;

        // Auto-login if token is missing
        if (!CloudSyncService.getToken()) {
            const success = await CloudSyncService.login(config, '1234'); // Uses default admin PIN for initial sync
            if (!success) {
                console.warn("[CloudSync] Server authentication failed.");
                return;
            }
        }

        if (!socket) {
            socket = io(config.baseUrl, {
                transports: ['websocket'],
                extraHeaders: { Authorization: `Bearer ${CloudSyncService.getToken()}` }
            });

            socket.on('connect', () => showToast("Conectado al Servidor Central", "SUCCESS"));
            socket.on('server:update', async () => {
                const success = await CloudSyncService.pullInventory(config, get().products);
                if (success) set({ products: await db.products.toArray() });
            });
        }

        const result = await CloudSyncService.sync(config, products);
        if (result.success) {
            await updateSettings({ ...companySettings, lastCloudSync: new Date().toISOString() });
            await loadRemoteOrders();
            set({ products: await db.products.toArray() });
        }
    },
    
    loadRemoteOrders: async () => set({ remoteOrders: await db.webOrders.where('status').equals('PENDING').toArray() }),
    placeRemoteOrder: async (order) => {
        const fullOrder: WebOrder = {
            id: `WEB-${Date.now()}`, customerName: order.customerName || 'Cliente Web',
            customerPhone: order.customerPhone || '', items: order.items || [], total: order.total || 0,
            createdAt: new Date().toISOString(), status: 'PENDING', notes: order.notes
        };
        await db.webOrders.add(fullOrder);
        await get().loadRemoteOrders();
        await CloudSyncService.addToQueue('SALE', { ...fullOrder, type: 'PEDIDO_WEB' });
        get().startCloudSync();
    },
    importRemoteOrder: async (order) => {
        const { switchCart, addToCart, products, clearCart, loadRemoteOrders } = get();
        switchCart(`REMOTE-${order.id}`);
        clearCart();
        for (const item of order.items) {
            const fullProd = products.find(p => p.id === item.id || p.sku === item.sku);
            if (fullProd) addToCart(fullProd, item.quantity);
        }
        await db.webOrders.update(order.id, { status: 'PROCESSED' });
        await loadRemoteOrders();
    },
    deleteRemoteOrder: async (id) => {
        await db.webOrders.delete(id);
        await get().loadRemoteOrders();
    },
    fetchExchangeRate: async (currency: 'USD' | 'EUR' = 'USD') => {
        const { showToast } = get();
        try {
            const endpoint = currency === 'USD' ? 'dolares/oficial' : 'euros/oficial';
            const response = await fetch(`https://ve.dolarapi.com/v1/${endpoint}`);
            if (!response.ok) throw new Error();
            const data = await response.json();
            const rate = parseFloat(data.promedio);
            if (rate) {
                get().setExchangeRate(rate);
                set({ rateCurrency: currency });
                showToast(`Tasa ${currency} actualizada: Bs. ${rate.toFixed(2)}`, "SUCCESS");
            }
        } catch (e) {
            showToast(`Fallo al sincronizar tasa ${currency}.`, "ERROR");
        }
    },
});