
import React, { useState, useRef, useMemo, useEffect } from 'react';
import type { CompanySettings, User, Role, Permission, FiscalConfig, LoyaltyTier, ViewName } from '../types';
import { motion, AnimatePresence } from 'framer-motion';
import { useStore } from '../store';
import { FiscalPrinterService } from '../utils/fiscalPrinterService';
import CameraScanner from './CameraScanner';

// STATIC CONSTANTS DEFINED OUTSIDE COMPONENT TO PREVENT RE-CREATION
const PERMISSIONS_LIST: { id: Permission; label: string; group: string }[] = [
    { id: 'DASHBOARD_VIEW', label: 'Acceso al Dashboard', group: 'Inicio' },
    { id: 'DASHBOARD_ANALYTICS_VIEW', label: 'Ver Métricas Dueño', group: 'Inicio' },
    { id: 'DASHBOARD_ALERTS_VIEW', label: 'Ver Alertas Stock', group: 'Inicio' },
    { id: 'DASHBOARD_BALANCE_VIEW', label: 'Ver Balance Financiero', group: 'Inicio' },
    { id: 'DASHBOARD_CONVERTER_USE', label: 'Usar Conversor Divisas', group: 'Inicio' },
    { id: 'POS_ACCESS', label: 'Acceso a Caja', group: 'Ventas' },
    { id: 'POS_CHARGE', label: 'Procesar Cobros', group: 'Ventas' },
    { id: 'POS_DISCOUNT', label: 'Aplicar Descuentos', group: 'Ventas' },
    { id: 'POS_CHANGE_PRICE', label: 'Cambiar Precios en Caja', group: 'Ventas' },
    { id: 'POS_VOID_TICKET', label: 'Anular/Borrar Items', group: 'Ventas' },
    { id: 'POS_MANUAL_ITEM', label: 'Agregar Item Manual', group: 'Ventas' },
    { id: 'POS_CLOSE_SHIFT', label: 'Cerrar Turno (Caja)', group: 'Ventas' },
    { id: 'INVENTORY_VIEW', label: 'Ver Inventario', group: 'Inventario' },
    { id: 'INVENTORY_MANAGE', label: 'Crear/Editar Productos', group: 'Inventario' },
    { id: 'INVENTORY_COSTS', label: 'Ver Costos de Productos', group: 'Inventario' },
    { id: 'INVENTORY_ADJUST', label: 'Ajuste Rápido Stock', group: 'Inventario' },
    { id: 'INVENTORY_DELETE', label: 'Eliminar Productos', group: 'Inventario' },
    { id: 'MOVEMENTS_MANAGE', label: 'Cargos/Descargos Stock', group: 'Inventario' },
    { id: 'PURCHASING_MANAGE', label: 'Gestión de Compras', group: 'Inventario' },
    { id: 'CATALOG_VIEW', label: 'Ver Catálogo', group: 'Inventario' },
    { id: 'EXPENSES_MANAGE', label: 'Gestionar Gastos', group: 'Finanzas' },
    { id: 'CREDITS_MANAGE', label: 'Gestión Cuentas x Cobrar', group: 'Finanzas' },
    { id: 'ACCOUNTING_VIEW', label: 'Módulo Contabilidad', group: 'Finanzas' },
    { id: 'SETTINGS_MANAGE', label: 'Acceso General a Ajustes', group: 'Configuración' },
    { id: 'SETTINGS_GENERAL_VIEW', label: 'Datos de Empresa', group: 'Configuración' },
    { id: 'SETTINGS_DEVICES_MANAGE', label: 'Config. Equipos/Impresoras', group: 'Configuración' },
    { id: 'SETTINGS_FISCAL_MANAGE', label: 'Config. Fiscal', group: 'Configuración' },
    { id: 'SETTINGS_LOYALTY_MANAGE', label: 'Config. Fidelidad/Puntos', group: 'Configuración' },
    { id: 'SETTINGS_LICENSE_VIEW', label: 'Ver/Gestionar Licencia', group: 'Configuración' },
    { id: 'SETTINGS_USERS_MANAGE', label: 'Gestionar Usuarios', group: 'Configuración' },
    { id: 'SETTINGS_ROLES_MANAGE', label: 'Gestionar Roles', group: 'Configuración' },
    { id: 'SETTINGS_DATA_MANAGE', label: 'Respaldo/Restauración Datos', group: 'Configuración' },
    { id: 'SETTINGS_CLOUD_MANAGE', label: 'Config. Nube/Sync', group: 'Configuración' },
    { id: 'SECURITY_MANAGE', label: 'Permiso de Supervisor (PIN)', group: 'Admin' },
    { id: 'REPORTS_VIEW', label: 'Ver Reportes', group: 'Admin' },
    { id: 'HISTORY_VIEW', label: 'Ver Historial/Auditoría', group: 'Admin' },
    { id: 'CONTACTS_MANAGE', label: 'Gestionar Clientes/Prov.', group: 'Admin' },
    { id: 'TEAM_MANAGE', label: 'Gestión de Personal', group: 'Admin' },
    { id: 'PAYROLL_VIEW', label: 'Ver Nómina', group: 'Admin' },
    { id: 'AI_ASSISTANT_USE', label: 'Usar Asistente IA', group: 'Admin' },
    { id: 'SHORTCUT_ZEN', label: 'Activar Modo Zen', group: 'Herramientas' },
    { id: 'SHORTCUT_TRAINING', label: 'Modo Entrenamiento', group: 'Herramientas' },
    { id: 'SHORTCUT_CALC', label: 'Calculadora Flotante', group: 'Herramientas' },
    { id: 'SHORTCUT_PANIC', label: 'Botón de Pánico', group: 'Herramientas' },
    { id: 'SHORTCUT_PETTY_CASH', label: 'Registro Gasto Rápido', group: 'Herramientas' },
    { id: 'SHORTCUT_X_REPORT', label: 'Generar Cierre X', group: 'Herramientas' },
    { id: 'SHORTCUT_BACKUP', label: 'Crear Respaldos', group: 'Herramientas' },
];

const GROUPED_PERMISSIONS = PERMISSIONS_LIST.reduce((acc, p) => {
    if (!acc[p.group]) acc[p.group] = [];
    acc[p.group].push(p);
    return acc;
}, {} as Record<string, typeof PERMISSIONS_LIST>);

const TABS = [
    { id: 'GENERAL', icon: 'store', label: 'Empresa', permission: 'SETTINGS_GENERAL_VIEW' },
    { id: 'DEVICES', icon: 'print', label: 'Equipos', permission: 'SETTINGS_DEVICES_MANAGE' },
    { id: 'FISCAL', icon: 'receipt_long', label: 'Fiscal', permission: 'SETTINGS_FISCAL_MANAGE' },
    { id: 'CLOUD', icon: 'cloud_sync', label: 'Nube', permission: 'SETTINGS_CLOUD_MANAGE' },
    { id: 'LOYALTY', icon: 'stars', label: 'Fidelidad', permission: 'SETTINGS_LOYALTY_MANAGE' },
    { id: 'LICENSE', icon: 'verified', label: 'Licencia', permission: 'SETTINGS_LICENSE_VIEW' },
    { id: 'USERS', icon: 'group', label: 'Usuarios', permission: 'SETTINGS_USERS_MANAGE' },
    { id: 'ROLES', icon: 'security', label: 'Roles', permission: 'SETTINGS_ROLES_MANAGE' },
    { id: 'DATA', icon: 'database', label: 'Datos', permission: 'SETTINGS_DATA_MANAGE' },
    { id: 'UPDATES', icon: 'system_update', label: 'Software', permission: 'SETTINGS_MANAGE' },
] as const;

interface SettingsModuleProps {
    settings: CompanySettings;
    updateSettings: (s: CompanySettings) => Promise<void>;
    currentUser?: User | null;
    users: User[];
    roles: Role[];
    addUser: (u: User) => Promise<void>;
    updateUser: (u: User) => Promise<void>;
    deleteUser: (id: number) => Promise<void>;
    addRole: (role: Role) => Promise<void>;
    updateRole: (role: Role) => Promise<void>;
    deleteRole: (id: number) => Promise<void>;
    clearTransactions: () => Promise<void>;
    clearProductsAndStock: () => Promise<void>;
    showToast: (msg: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
    onChangeView: (view: ViewName) => void;
}

const SettingsModule: React.FC<SettingsModuleProps> = ({
    settings, updateSettings, currentUser, users, roles,
    addUser, updateUser, deleteUser, addRole, updateRole, deleteRole,
    clearTransactions, clearProductsAndStock, showToast, onChangeView
}) => {
    const { 
        deviceFingerprint, daysRemaining, licenseStatus, activateLicense, startCloudSync, checkPermission,
        createBackup, restoreBackup, checkForUpdates, exchangeRate, rateCurrency, toggleDarkMode, companySettings
    } = useStore();
    
    const isDarkMode = !!companySettings?.darkMode;
    
    const visibleTabs = useMemo(() => {
        return TABS.filter(tab => checkPermission(tab.permission as Permission) || checkPermission('SETTINGS_MANAGE'));
    }, [checkPermission]);

    const [activeTab, setActiveTab] = useState<string>(visibleTabs.length > 0 ? visibleTabs[0].id : 'GENERAL');
    
    // fix: Use prop settings directly to avoid type mismatch with empty object fallback
    const [settingsForm, setSettingsForm] = useState<CompanySettings>(settings);
    const logoInputRef = useRef<HTMLInputElement>(null);
    const [isProcessingImg, setIsProcessingImg] = useState(false);
    const [licenseKeyInput, setLicenseKeyInput] = useState('');
    const [isValidatingLicense, setIsValidatingLicense] = useState(false);

    // OTA Update Status
    const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
    const [updateInfo, setUpdateInfo] = useState<any>(null);

    // Cloud Sync Form
    const [cloudForm, setCloudForm] = useState({
        enabled: settings?.apiConfig?.enabled || false,
        baseUrl: settings?.apiConfig?.baseUrl || 'http://192.168.1.15:3000',
        apiKey: settings?.apiConfig?.apiKey || 'nexus-app-key',
        autoSync: settings?.apiConfig?.autoSync || false
    });
    
    const [showServerScanner, setShowServerScanner] = useState(false);

    // Fiscal Form
    const [fiscalForm, setFiscalForm] = useState<FiscalConfig>(settings?.fiscalConfig || {
        enabled: false,
        brand: 'THE_FACTORY',
        port: 'COM1',
        baudRate: 9600
    });

    const [isEditingUser, setIsEditingUser] = useState(false);
    const [userForm, setUserForm] = useState<Partial<User>>({});

    const [isEditingRole, setIsEditingRole] = useState(false);
    const [roleForm, setRoleForm] = useState<Partial<Role>>({ permissions: [] });

    const [loyaltyForm, setLoyaltyForm] = useState<{ rate: number, tiers: LoyaltyTier[] }>({
        rate: settings?.loyaltyPointsRate || 10,
        tiers: settings?.loyaltyTiers || [
            { name: 'DIAMANTE', minAmount: 1001, discountPercentage: 20, color: 'bg-cyan-500' },
            { name: 'ORO', minAmount: 601, discountPercentage: 15, color: 'bg-yellow-400' },
            { name: 'PLATA', minAmount: 301, discountPercentage: 10, color: 'bg-slate-300' },
            { name: 'BRONCE', minAmount: 0, discountPercentage: 5, color: 'bg-orange-300' }
        ]
    });

    const updateTier = (index: number, field: keyof LoyaltyTier, value: any) => {
        const newTiers = [...loyaltyForm.tiers];
        newTiers[index] = { ...newTiers[index], [field]: value };
        setLoyaltyForm({ ...loyaltyForm, tiers: newTiers });
    };

    const backupInputRef = useRef<HTMLInputElement>(null);

    const processImage = (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.src = URL.createObjectURL(file);
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                const MAX_WIDTH = 500;
                const MAX_HEIGHT = 500;
                let width = img.width;
                let height = img.height;
                if (width > height) {
                    if (width > MAX_WIDTH) {
                        height *= MAX_WIDTH / width;
                        width = MAX_WIDTH;
                    }
                } else {
                    if (height > MAX_HEIGHT) {
                        width *= MAX_HEIGHT / height;
                        height = MAX_HEIGHT;
                    }
                }
                canvas.width = width;
                canvas.height = height;
                if (ctx) {
                    ctx.drawImage(img, 0, 0, width, height);
                    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
                    resolve(dataUrl);
                } else {
                    reject(new Error("Canvas context error"));
                }
            };
            img.onerror = (e) => reject(e);
        });
    };

    const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setIsProcessingImg(true);
            try {
                const resizedBase64 = await processImage(file);
                setSettingsForm(prev => ({ ...prev, logo: resizedBase64 }));
            } catch (error) {
                console.error("Error processing logo", error);
                showToast("Error al procesar la imagen", "ERROR");
            } finally {
                setIsProcessingImg(false);
            }
        }
    };

    const handleSaveGeneral = async () => {
        await updateSettings(settingsForm);
        showToast("Configuración guardada", "SUCCESS");
    };

    const handleSaveCloud = async () => {
        const newSettings = {
            ...settings,
            apiConfig: { ...cloudForm }
        };
        await updateSettings(newSettings);
        showToast("Configuración de nube guardada", "SUCCESS");
        if (cloudForm.enabled) startCloudSync();
    };

    const handleCheckUpdates = async () => {
        setIsCheckingUpdate(true);
        try {
            const res = await fetch('./version.json', { cache: 'no-store' });
            if (res.ok) {
                const info = await res.json();
                setUpdateInfo(info);
                if (info.version === "1.0.3") { // Local constant comparison
                   showToast("Software actualizado", "SUCCESS");
                }
            }
        } catch (e) {
            showToast("Error al verificar actualizaciones", "ERROR");
        } finally {
            setIsCheckingUpdate(false);
        }
    };

    const handleScanServer = (url: string) => {
        const parts = url.split('|');
        if (parts[0] === 'NEXUS-SERVER' && parts[1]) {
            setCloudForm(prev => ({
                ...prev,
                enabled: true,
                baseUrl: parts[1],
                apiKey: parts[2] || prev.apiKey
            }));
            setShowServerScanner(false);
            showToast("Servidor detectado y configurado", "SUCCESS");
        } else {
            showToast("Código QR de servidor inválido", "ERROR");
        }
    };

    const handleSaveFiscal = async () => {
        const newSettings = { ...settings, fiscalConfig: fiscalForm };
        await updateSettings(newSettings);
        showToast("Configuración fiscal guardada", "SUCCESS");
    };

    const handlePrintTestZ = async () => {
        const res = await FiscalPrinterService.printReportZ(settings);
        if (res.success) showToast("Reporte Z impreso", "SUCCESS");
        else showToast(`Error: ${res.message}`, "ERROR");
    };

    const handleActivate = async () => {
        if (!licenseKeyInput) return;
        setIsValidatingLicense(true);
        const success = await activateLicense(licenseKeyInput);
        setIsValidatingLicense(false);
        if (success) {
            setLicenseKeyInput('');
            showToast("Licencia activada correctamente", "SUCCESS");
        }
    };

    const handleSaveUser = async () => {
        if (!userForm.username || !userForm.roleId) return showToast("Faltan datos obligatorios", "ERROR");
        if (!userForm.id && !userForm.pin) return showToast("El PIN es obligatorio", "ERROR");
        
        try {
            if (userForm.id) {
                const existing = users.find(u => u.id === userForm.id);
                if (existing) {
                    await updateUser({ ...existing, ...userForm } as User);
                    showToast("Usuario actualizado", "SUCCESS");
                }
            } else {
                const role = roles.find(r => r.id === userForm.roleId);
                const newUser: User = {
                    id: Date.now(),
                    username: userForm.username,
                    fullName: userForm.fullName || userForm.username,
                    roleId: userForm.roleId,
                    roleName: role?.name || 'Usuario',
                    pin: userForm.pin!,
                    active: true,
                    phone: userForm.phone
                };
                await addUser(newUser);
                showToast("Usuario creado", "SUCCESS");
            }
            setIsEditingUser(false);
            setUserForm({});
        } catch (e) {
            showToast("Error al guardar usuario", "ERROR");
        }
    };

    const handleSaveRole = async () => {
        if (!roleForm.name) return showToast("Nombre del rol requerido", "ERROR");
        try {
            if (roleForm.id) {
                const existing = roles.find(r => r.id === roleForm.id);
                if (existing) await updateRole({ ...existing, ...roleForm } as Role);
            } else {
                await addRole({ id: Date.now(), name: roleForm.name, permissions: roleForm.permissions || [], isSystem: false });
            }
            setIsEditingRole(false);
            setRoleForm({ permissions: [] });
            showToast("Rol guardado", "SUCCESS");
        } catch (e) {
            showToast("Error al guardar rol", "ERROR");
        }
    };

    const togglePermission = (permId: Permission) => {
        const currentPerms = roleForm.permissions || [];
        if (currentPerms.includes(permId)) {
            setRoleForm({ ...roleForm, permissions: currentPerms.filter(p => p !== permId) });
        } else {
            setRoleForm({ ...roleForm, permissions: [...currentPerms, permId] });
        }
    };

    const handleSaveLoyalty = async () => {
        await updateSettings({
            ...settings,
            loyaltyPointsRate: loyaltyForm.rate,
            loyaltyTiers: loyaltyForm.tiers
        });
        showToast("Configuración de fidelidad guardada", "SUCCESS");
    };

    const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const pass = prompt("Contraseña del respaldo:");
            if (pass) {
                const success = await restoreBackup(file, pass);
                if (success) {
                    showToast("Base de datos restaurada. Reiniciando...", "SUCCESS");
                    setTimeout(() => window.location.reload(), 1500);
                } else {
                    showToast("Error al restaurar. Contraseña o archivo inválido.", "ERROR");
                }
            }
        }
        if (backupInputRef.current) backupInputRef.current.value = '';
    };

    const renderTabContent = () => {
        switch (activeTab) {
            case 'GENERAL': return (
                <div className="space-y-4 animate-fade-in">
                    <div className="flex flex-col items-center mb-6">
                        <div className="w-24 h-24 rounded-full bg-gray-100 dark:bg-slate-800 border-2 border-dashed border-gray-300 dark:border-slate-600 flex items-center justify-center cursor-pointer relative overflow-hidden group hover:border-indigo-500 transition-colors" onClick={() => logoInputRef.current?.click()}>
                            {settingsForm.logo ? <img src={settingsForm.logo} alt="Logo" className="w-full h-full object-cover" /> : <span className="material-icons text-gray-400 text-3xl">add_photo_alternate</span>}
                            <input type="file" ref={logoInputRef} className="hidden" accept="image/*" onChange={handleLogoUpload} />
                        </div>
                        <p className="text-xs text-gray-500 mt-2">Logo de la Empresa</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1"><label className="text-[10px] font-bold text-gray-400 uppercase ml-1">Nombre Comercial</label><input value={settingsForm.name} onChange={e => setSettingsForm({...settingsForm, name: e.target.value})} className="w-full bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-200 dark:border-slate-700 text-sm font-bold outline-none" /></div>
                        <div className="space-y-1"><label className="text-[10px] font-bold text-gray-400 uppercase ml-1">RIF</label><input value={settingsForm.rif} onChange={e => setSettingsForm({...settingsForm, rif: e.target.value})} className="w-full bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-200 dark:border-slate-700 text-sm font-bold outline-none" /></div>
                        <div className="space-y-1"><label className="text-[10px] font-bold text-gray-400 uppercase ml-1">Teléfono</label><input value={settingsForm.phone || ''} onChange={e => setSettingsForm({...settingsForm, phone: e.target.value})} className="w-full bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-200 dark:border-slate-700 text-sm font-bold outline-none" /></div>
                        <div className="space-y-1"><label className="text-[10px] font-bold text-gray-400 uppercase ml-1">IVA (%)</label><input type="number" value={settingsForm.ivaRate} onChange={e => setSettingsForm({...settingsForm, ivaRate: parseFloat(e.target.value)})} className="w-full bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-200 dark:border-slate-700 text-sm font-bold outline-none" /></div>
                    </div>
                    <div className="space-y-1"><label className="text-[10px] font-bold text-gray-400 uppercase ml-1">Dirección</label><textarea rows={2} value={settingsForm.address || ''} onChange={e => setSettingsForm({...settingsForm, address: e.target.value})} className="w-full bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-200 dark:border-slate-700 text-sm font-bold outline-none resize-none" /></div>
                    <div className="flex items-center gap-2 mt-2"><input type="checkbox" checked={settingsForm.darkMode || false} onChange={e => setSettingsForm({...settingsForm, darkMode: e.target.checked})} className="w-5 h-5 rounded text-indigo-600 focus:ring-indigo-500" /><span className="text-sm font-bold text-gray-700 dark:text-gray-300">Modo Oscuro</span></div>
                    <div className="pt-4"><button onClick={handleSaveGeneral} className="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold uppercase tracking-widest text-sm shadow-lg active:scale-95 transition-all hover:bg-indigo-700">Guardar Cambios</button></div>
                </div>
            );
            case 'UPDATES': return (
                <div className="space-y-6 animate-fade-in">
                    <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-gray-200 dark:border-slate-700">
                        <div className="flex items-center gap-4 mb-6">
                            <div className="w-16 h-16 bg-indigo-50 dark:bg-indigo-900/20 rounded-2xl flex items-center justify-center text-indigo-600">
                                <span className="material-icons text-3xl">system_update</span>
                            </div>
                            <div>
                                <h3 className="font-bold text-gray-800 dark:text-white">Actualización de Software</h3>
                                <p className="text-xs text-gray-500 uppercase font-black">Versión Actual: 1.0.3</p>
                            </div>
                        </div>
                        
                        <div className="space-y-4">
                            <button 
                                onClick={handleCheckUpdates}
                                disabled={isCheckingUpdate}
                                className="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2"
                            >
                                {isCheckingUpdate ? (
                                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                                ) : <span className="material-icons text-sm">sync</span>}
                                {isCheckingUpdate ? 'Buscando...' : 'Buscar Actualizaciones'}
                            </button>

                            {updateInfo && (
                                <div className="mt-4 p-4 bg-gray-50 dark:bg-slate-900 rounded-xl border border-gray-100 dark:border-slate-700">
                                    <div className="flex justify-between items-center mb-2">
                                        <span className="text-xs font-black text-indigo-600">v{updateInfo.version}</span>
                                        <span className="text-[10px] text-gray-400 font-bold uppercase">{updateInfo.releaseDate}</span>
                                    </div>
                                    <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed mb-3">
                                        {updateInfo.notes}
                                    </p>
                                    {updateInfo.version !== "1.0.3" && (
                                        <div className="p-3 bg-emerald-50 dark:bg-emerald-900/10 rounded-lg text-emerald-600 dark:text-emerald-400 text-xs font-bold border border-emerald-100 dark:border-emerald-900/50 flex items-center gap-2">
                                            <span className="material-icons text-sm">cloud_download</span>
                                            Descargando en segundo plano...
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            );
            case 'DEVICES': return (<div className="space-y-6 animate-fade-in"><div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-gray-200 dark:border-slate-700"><h3 className="font-bold text-gray-800 dark:text-white mb-4">Configuración de Impresora</h3><div className="space-y-4"><div><label className="text-[10px] font-bold text-gray-400 uppercase ml-1 block mb-2">Tipo de Impresora</label><select value={settingsForm.printerType || 'SYSTEM'} onChange={e => setSettingsForm({...settingsForm, printerType: e.target.value as any})} className="w-full bg-gray-50 dark:bg-slate-900 p-3 rounded-xl border border-gray-200 dark:border-slate-700 text-sm font-bold outline-none"><option value="SYSTEM">Predeterminada del Sistema</option><option value="BLUETOOTH">Bluetooth (Android)</option><option value="FISCAL">Fiscal (USB/Serial)</option></select></div></div></div><button onClick={handleSaveGeneral} className="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold uppercase tracking-widest text-sm shadow-lg active:scale-95 transition-all">Guardar Preferencias</button></div>);
            case 'FISCAL': return (<div className="space-y-6 animate-fade-in"><div className="bg-orange-50 dark:bg-orange-900/20 p-4 rounded-xl border border-orange-100 dark:border-orange-900/50 flex items-start gap-3"><span className="material-icons text-orange-500">warning</span><div><h4 className="text-sm font-bold text-orange-700 dark:text-orange-300">Modo Fiscal</h4><p className="text-xs text-orange-600 dark:text-orange-400/80">Requiere App de Escritorio y conexión física.</p></div></div><div className="space-y-4"><div className="flex items-center justify-between p-4 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700"><span className="font-bold text-gray-700 dark:text-white">Habilitar Impresión Fiscal</span><input type="checkbox" checked={fiscalForm.enabled} onChange={e => setFiscalForm({...fiscalForm, enabled: e.target.checked})} className="w-6 h-6 rounded text-indigo-600 focus:ring-indigo-500" /></div>{fiscalForm.enabled && (<div className="space-y-3 p-4 bg-gray-50 dark:bg-slate-800/50 rounded-xl"><div><label className="text-[10px] font-bold text-gray-400 uppercase ml-1">Marca</label><select value={fiscalForm.brand} onChange={e => setFiscalForm({...fiscalForm, brand: e.target.value as any})} className="w-full bg-white dark:bg-slate-900 p-3 rounded-xl text-sm font-bold"><option value="THE_FACTORY">The Factory HKA</option><option value="BEMATECH">Bematech</option><option value="PNP">PnP (Epson)</option></select></div><div className="grid grid-cols-2 gap-3"><div><label className="text-[10px] font-bold text-gray-400 uppercase ml-1">Puerto</label><input value={fiscalForm.port} onChange={e => setFiscalForm({...fiscalForm, port: e.target.value})} className="w-full bg-white dark:bg-slate-900 p-3 rounded-xl text-sm font-bold" /></div><div><label className="text-[10px] font-bold text-gray-400 uppercase ml-1">Baud Rate</label><select value={fiscalForm.baudRate} onChange={e => setFiscalForm({...fiscalForm, baudRate: parseInt(e.target.value)})} className="w-full bg-white dark:bg-slate-900 p-3 rounded-xl text-sm font-bold"><option value={9600}>9600</option><option value={115200}>115200</option></select></div></div></div>)}<div className="grid grid-cols-2 gap-3"><button onClick={handlePrintTestZ} disabled={!fiscalForm.enabled} className="py-3 bg-red-100 text-red-600 rounded-xl text-xs font-bold uppercase disabled:opacity-50">Reporte Z</button><button onClick={() => FiscalPrinterService.printReportX(settings)} disabled={!fiscalForm.enabled} className="py-3 bg-indigo-100 text-indigo-600 rounded-xl text-xs font-bold uppercase disabled:opacity-50">Reporte X</button></div><button onClick={handleSaveFiscal} className="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold uppercase tracking-widest text-sm shadow-lg active:scale-95 transition-all">Guardar Configuración</button></div></div>);
            case 'CLOUD': return (
                <div className="space-y-6 animate-fade-in">
                    <div className="bg-indigo-50 dark:bg-indigo-900/20 p-4 rounded-2xl border border-indigo-100 dark:border-indigo-900/50">
                        <h3 className="font-bold text-indigo-800 dark:text-indigo-200 mb-2 flex items-center gap-2">
                            <span className="material-icons">cloud_sync</span> Sincronización
                        </h3>
                        <p className="text-xs text-indigo-600 dark:text-indigo-300">Conecte este dispositivo al servidor central para sincronizar inventario y ventas.</p>
                        <button onClick={() => setShowServerScanner(true)} className="w-full mt-4 bg-indigo-600 text-white py-3 rounded-xl font-bold uppercase text-xs shadow-lg flex items-center justify-center gap-2 active:scale-95 transition-all">
                            Escanear Código Servidor
                        </button>
                    </div>
                    <div className="space-y-4">
                        <div className="flex items-center justify-between p-4 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700">
                            <span className="font-bold text-gray-700 dark:text-white">Habilitar Sync</span>
                            <input type="checkbox" checked={cloudForm.enabled} onChange={e => setCloudForm({...cloudForm, enabled: e.target.checked})} className="w-6 h-6 rounded text-indigo-600" />
                        </div>
                        {cloudForm.enabled && (
                            <div className="space-y-3">
                                <div><label className="text-[10px] font-bold text-gray-400 uppercase ml-1">URL</label><input value={cloudForm.baseUrl} onChange={e => setCloudForm({...cloudForm, baseUrl: e.target.value})} className="w-full bg-white dark:bg-slate-800 p-3 rounded-xl text-sm font-mono" /></div>
                                <div><label className="text-[10px] font-bold text-gray-400 uppercase ml-1">API Key</label><input type="password" value={cloudForm.apiKey} onChange={e => setCloudForm({...cloudForm, apiKey: e.target.value})} className="w-full bg-white dark:bg-slate-800 p-3 rounded-xl text-sm font-mono" /></div>
                                <div className="flex items-center gap-2 mt-2"><input type="checkbox" checked={cloudForm.autoSync} onChange={e => setCloudForm({...cloudForm, autoSync: e.target.checked})} /><span className="text-xs text-gray-600 dark:text-gray-300 font-bold">Auto-Sync</span></div>
                            </div>
                        )}
                        <div className="grid grid-cols-2 gap-3 pt-2">
                            <button onClick={() => startCloudSync()} disabled={!cloudForm.enabled} className="py-3 bg-white dark:bg-slate-800 text-indigo-600 border border-indigo-200 rounded-xl text-xs font-bold uppercase">Probar</button>
                            <button onClick={handleSaveCloud} className="py-3 bg-indigo-600 text-white rounded-xl text-xs font-bold uppercase shadow-lg">Guardar</button>
                        </div>
                    </div>
                </div>
            );
            case 'LICENSE': return (<div className="space-y-6 animate-fade-in"><div className={`p-6 rounded-3xl text-center relative overflow-hidden ${licenseStatus === 'ACTIVE' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-white'}`}><div className="relative z-10"><p className="text-xs font-bold uppercase tracking-widest opacity-80 mb-2">{licenseStatus === 'ACTIVE' ? 'Licencia Activa' : 'Modo Demostración'}</p><h3 className="text-3xl font-black mb-1">{settings.licensePlan || 'DEMO'}</h3><p className="text-sm font-medium opacity-90">{daysRemaining > 3650 ? 'Vitalicia' : `Vence en ${daysRemaining} días`}</p></div></div><div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-gray-100 dark:border-slate-700"><label className="text-[10px] font-bold text-gray-400 uppercase mb-2 block">ID Dispositivo</label><div className="flex gap-2 mb-6"><code className="flex-1 bg-gray-100 dark:bg-slate-900 p-3 rounded-xl font-mono text-xs text-gray-600 dark:text-gray-300 break-all">{deviceFingerprint}</code><button onClick={() => navigator.clipboard.writeText(deviceFingerprint)} className="px-4 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-xl font-bold text-xs">Copiar</button></div><label className="text-[10px] font-bold text-gray-400 uppercase mb-2 block">Activar</label><div className="flex gap-2"><input value={licenseKeyInput} onChange={e => setLicenseKeyInput(e.target.value)} placeholder="Pegar clave..." className="flex-1 bg-white dark:bg-slate-900 p-3 rounded-xl border-2 border-indigo-100 dark:border-indigo-900/50 text-sm font-bold outline-none" /><button onClick={handleActivate} disabled={!licenseKeyInput || isValidatingLicense} className="w-12 bg-indigo-600 text-white rounded-xl flex items-center justify-center shadow-lg disabled:opacity-50"><span className="material-icons">check</span></button></div></div></div>);
            case 'USERS': return (
                <div className="space-y-4 animate-fade-in">
                    <div className="flex justify-between items-center mb-4">
                        <h3 className="font-bold text-gray-800 dark:text-white">Gestión de Usuarios</h3>
                        <button onClick={() => { setUserForm({}); setIsEditingUser(true); }} className="bg-indigo-600 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-lg flex items-center gap-2 active:scale-95 transition-all">
                            <span className="material-icons text-sm">person_add</span> Nuevo
                        </button>
                    </div>
                    <div className="grid gap-3">
                        {users.map(u => (
                            <div key={u.id} className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-gray-200 dark:border-slate-700 flex justify-between items-center shadow-sm">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-slate-700 flex items-center justify-center font-bold text-slate-500">{u.username.charAt(0).toUpperCase()}</div>
                                    <div>
                                        <p className="font-bold text-sm text-gray-800 dark:text-white">{u.fullName}</p>
                                        <p className="text-[10px] text-gray-500">{u.roleName}</p>
                                    </div>
                                </div>
                                <div className="flex gap-2">
                                    <button onClick={() => { setUserForm(u); setIsEditingUser(true); }} className="p-2 text-indigo-500 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/40"><span className="material-icons text-sm">edit</span></button>
                                    <button onClick={() => { if(confirm('¿Eliminar usuario?')) deleteUser(u.id); }} className="p-2 text-red-500 bg-red-50 dark:bg-red-900/20 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/40"><span className="material-icons text-sm">delete</span></button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            );
            case 'ROLES': return (
                <div className="space-y-4 animate-fade-in">
                    <div className="flex justify-between items-center mb-4">
                        <h3 className="font-bold text-gray-800 dark:text-white">Roles y Permisos</h3>
                        <button onClick={() => { setRoleForm({ permissions: [] }); setIsEditingRole(true); }} className="bg-indigo-600 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-lg flex items-center gap-2 active:scale-95 transition-all">
                            <span className="material-icons text-sm">security</span> Nuevo Rol
                        </button>
                    </div>
                    <div className="space-y-3">
                        {roles.map(r => (
                            <div key={r.id} className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm">
                                <div className="flex justify-between items-start mb-2">
                                    <div>
                                        <h4 className="font-bold text-gray-800 dark:text-white">{r.name}</h4>
                                        <p className="text-[10px] text-gray-500">{r.isSystem ? 'Sistema (No editable)' : `${r.permissions.length} permisos`}</p>
                                    </div>
                                    {!r.isSystem && (
                                        <div className="flex gap-2">
                                            <button onClick={() => { setRoleForm(r); setIsEditingRole(true); }} className="text-indigo-500 hover:text-indigo-700"><span className="material-icons text-sm">edit</span></button>
                                            <button onClick={() => { if(confirm('¿Eliminar rol?')) deleteRole(r.id); }} className="text-red-500 hover:text-red-700"><span className="material-icons text-sm">delete</span></button>
                                        </div>
                                    )}
                                </div>
                                <div className="flex flex-wrap gap-1">
                                    {r.permissions.slice(0, 5).map(p => (
                                        <span key={p} className="text-[9px] bg-gray-100 dark:bg-slate-700 px-1.5 py-0.5 rounded text-gray-600 dark:text-gray-300">{p.split('_')[0]}</span>
                                    ))}
                                    {r.permissions.length > 5 && <span className="text-[9px] text-gray-400">+{r.permissions.length - 5} más</span>}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            );
            case 'LOYALTY': return (
                <div className="space-y-8 animate-fade-in pb-20">
                    <div className="bg-white dark:bg-slate-800 p-8 rounded-[2.5rem] border border-gray-100 dark:border-slate-700 shadow-sm">
                        <div className="flex items-center gap-4 mb-8">
                            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600">
                                <span className="material-icons text-2xl">stars</span>
                            </div>
                            <div>
                                <h3 className="text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight">Programa de Fidelidad</h3>
                                <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">Configure la generación de puntos y niveles.</p>
                            </div>
                        </div>

                        <div className="bg-gray-50 dark:bg-slate-900/50 p-6 rounded-[2rem] border border-gray-100 dark:border-slate-800">
                            <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-4">Generación de Puntos</h4>
                            <p className="text-[10px] font-bold text-gray-400 uppercase mb-4">Cantidad de unidades monetarias para ganar 1 punto.</p>
                            
                            <div className="flex items-center gap-4">
                                <span className="text-sm font-black text-slate-600 dark:text-gray-300 uppercase">Cada</span>
                                <input 
                                    type="number" 
                                    value={loyaltyForm.rate} 
                                    onChange={e => setLoyaltyForm({...loyaltyForm, rate: Number(e.target.value)})} 
                                    className="w-24 p-4 bg-white dark:bg-slate-800 rounded-2xl text-center font-black text-indigo-600 border border-indigo-100 dark:border-indigo-900/50 shadow-sm outline-none" 
                                />
                                <span className="text-sm font-black text-slate-600 dark:text-gray-300 uppercase">equivale a 1 Punto</span>
                            </div>
                        </div>
                    </div>

                    <div className="space-y-4">
                        <h4 className="text-xs font-black text-gray-400 uppercase tracking-widest px-4">Niveles (Tiers)</h4>
                        
                        <div className="space-y-12 pt-6">
                            {loyaltyForm.tiers.map((tier, idx) => (
                                <div key={idx} className="bg-white dark:bg-slate-800 p-8 rounded-[2.5rem] border border-gray-100 dark:border-slate-700 shadow-sm relative">
                                    <div className={`absolute -top-6 left-1/2 -translate-x-1/2 w-12 h-12 rounded-full ${tier.color || 'bg-indigo-500'} flex items-center justify-center text-white font-black text-xl shadow-lg border-4 border-white dark:border-slate-800`}>
                                        {tier.name.charAt(0)}
                                    </div>
                                    
                                    <div className="grid grid-cols-2 gap-6 mt-4">
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Nombre</label>
                                            <input 
                                                value={tier.name} 
                                                onChange={e => updateTier(idx, 'name', e.target.value)} 
                                                className="w-full bg-gray-50 dark:bg-slate-900 p-4 rounded-2xl text-sm font-black outline-none dark:text-white border border-gray-100 dark:border-slate-800 focus:border-indigo-500 transition-colors" 
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Mín. Compra ($)</label>
                                            <input 
                                                type="number" 
                                                value={tier.minAmount} 
                                                onChange={e => updateTier(idx, 'minAmount', parseFloat(e.target.value))} 
                                                className="w-full bg-gray-50 dark:bg-slate-900 p-4 rounded-2xl text-sm font-black outline-none dark:text-white border border-gray-100 dark:border-slate-800 focus:border-indigo-500 transition-colors" 
                                            />
                                        </div>
                                        <div className="col-span-2 space-y-2">
                                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Desc. (%)</label>
                                            <input 
                                                type="number" 
                                                value={tier.discountPercentage} 
                                                onChange={e => updateTier(idx, 'discountPercentage', parseFloat(e.target.value))} 
                                                className="w-full bg-gray-50 dark:bg-slate-900 p-4 rounded-2xl text-sm font-black outline-none dark:text-white border border-gray-100 dark:border-slate-800 focus:border-indigo-500 transition-colors" 
                                            />
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="fixed bottom-24 left-4 right-4 z-50 md:relative md:bottom-0 md:left-0 md:right-0">
                        <button onClick={handleSaveLoyalty} className="w-full bg-indigo-600 text-white py-5 rounded-[2rem] font-black uppercase tracking-widest text-sm shadow-2xl shadow-indigo-600/40 active:scale-95 transition-all hover:bg-indigo-700">
                            Guardar Cambios
                        </button>
                    </div>
                </div>
            );
            case 'DATA': return (
                <div className="space-y-6 animate-fade-in">
                    <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-gray-200 dark:border-slate-700">
                        <h3 className="font-bold text-gray-800 dark:text-white mb-4">Respaldo y Restauración</h3>
                        <div className="space-y-3">
                            <button onClick={() => createBackup(prompt('Contraseña:') || '')} className="w-full py-3 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 border border-indigo-100 dark:border-indigo-900 rounded-xl font-bold uppercase text-xs flex items-center justify-center gap-2">
                                <span className="material-icons text-sm">download</span> Descargar Respaldo
                            </button>
                            <button onClick={() => backupInputRef.current?.click()} className="w-full py-3 bg-gray-50 dark:bg-slate-700 text-gray-600 dark:text-white border border-gray-200 dark:border-slate-600 rounded-xl font-bold uppercase text-xs flex items-center justify-center gap-2">
                                <span className="material-icons text-sm">upload</span> Restaurar Datos
                            </button>
                            <input type="file" ref={backupInputRef} onChange={handleRestoreBackup} className="hidden" accept=".nexus" />
                        </div>
                    </div>
                    <div className="bg-red-50 dark:bg-red-900/20 p-6 rounded-2xl border border-red-100 dark:border-red-900/50">
                        <h3 className="font-bold text-red-800 dark:text-red-300 mb-2">Zona de Peligro</h3>
                        <p className="text-xs text-red-600 dark:text-red-400 mb-4">Acciones irreversibles. Proceda con precaución.</p>
                        <div className="grid grid-cols-2 gap-3">
                            <button onClick={() => { if(confirm('¿BORRAR TODAS LAS VENTAS?')) clearTransactions(); }} className="py-3 bg-white dark:bg-slate-900 text-red-600 border border-red-200 rounded-xl text-[10px] font-bold uppercase">Borrar Ventas</button>
                            <button onClick={() => { if(confirm('¿RESET DE FÁBRICA?')) clearProductsAndStock(); }} className="py-3 bg-red-600 text-white rounded-xl text-[10px] font-bold uppercase shadow-lg">Reset Fábrica</button>
                        </div>
                    </div>
                </div>
            );
            default: return null;
        }
    };

    return (
        <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-950 pb-20 overflow-hidden relative">
            {showServerScanner && <CameraScanner onScan={handleScanServer} onClose={() => setShowServerScanner(false)} />}
            
            {/* HEADER MATCHING DESIGN */}
            <div className="px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-4 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md sticky top-0 z-20 border-b border-gray-100 dark:border-slate-800 flex flex-col gap-6">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <button 
                            onClick={() => onChangeView('dashboard')} 
                            className="w-12 h-12 rounded-2xl bg-white dark:bg-slate-800 text-slate-700 dark:text-white flex items-center justify-center shadow-sm border border-gray-200 dark:border-slate-700 active:scale-90 transition-all"
                        >
                            <span className="material-icons">arrow_back</span>
                        </button>
                        <h2 className="text-xs font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest">Settings</h2>
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="bg-indigo-50 dark:bg-indigo-900/20 px-4 py-1.5 rounded-full border border-indigo-100 dark:border-indigo-900/50 flex flex-col items-center">
                            <span className="text-[8px] font-black text-indigo-400 uppercase tracking-widest leading-none mb-0.5">Tasa {rateCurrency}</span>
                            <span className="text-xs font-black text-indigo-600 dark:text-indigo-400 leading-none">Bs. {exchangeRate.toFixed(2)}</span>
                        </div>
                        <button onClick={toggleDarkMode} className="w-10 h-10 rounded-full bg-gray-50 dark:bg-slate-800 text-gray-400 flex items-center justify-center transition-colors">
                            <span className="material-icons text-sm">{isDarkMode ? 'light_mode' : 'dark_mode'}</span>
                        </button>
                        <button onClick={() => window.location.reload()} className="w-10 h-10 rounded-full bg-red-50 dark:bg-red-900/20 text-red-500 flex items-center justify-center transition-colors">
                            <span className="material-icons text-sm">power_settings_new</span>
                        </button>
                    </div>
                </div>

                <div className="px-2">
                    <h1 className="text-3xl font-black text-slate-800 dark:text-white tracking-tighter uppercase">Configuración</h1>
                </div>

                <div className="px-2">
                    <div className="bg-gray-100 dark:bg-slate-950 p-1.5 rounded-[1.5rem] flex gap-1 overflow-x-auto no-scrollbar">
                        {visibleTabs.map(tab => (
                            <button 
                                key={tab.id} 
                                onClick={() => setActiveTab(tab.id)} 
                                className={`flex-1 flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl transition-all whitespace-nowrap ${activeTab === tab.id ? 'bg-white dark:bg-slate-800 text-indigo-600 shadow-xl scale-[1.02]' : 'text-gray-400 hover:text-gray-600'}`}
                            >
                                <span className="material-icons text-sm">{tab.icon}</span>
                                <span className="text-[10px] font-black uppercase tracking-widest">{tab.label}</span>
                            </button>
                        ))}
                    </div>
                </div>
            </div>
            
            <div className="flex-1 overflow-y-auto px-6 py-8 custom-scrollbar">
                {renderTabContent()}
            </div>

            {/* User Edit Modal */}
            <AnimatePresence>
                {isEditingUser && (
                    <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm">
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl">
                            <h3 className="text-lg font-black text-slate-800 dark:text-white mb-4 uppercase">{userForm.id ? 'Editar Usuario' : 'Nuevo Usuario'}</h3>
                            <div className="space-y-3">
                                <input value={userForm.username || ''} onChange={e => setUserForm({...userForm, username: e.target.value})} placeholder="Usuario" className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl text-sm" />
                                <input value={userForm.fullName || ''} onChange={e => setUserForm({...userForm, fullName: e.target.value})} placeholder="Nombre Completo" className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl text-sm" />
                                <input type="password" value={userForm.pin || ''} onChange={e => setUserForm({...userForm, pin: e.target.value})} placeholder="PIN (4 dígitos)" maxLength={4} className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl text-sm font-mono tracking-widest text-center" />
                                <select value={userForm.roleId || ''} onChange={e => setUserForm({...userForm, roleId: Number(e.target.value)})} className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl text-sm outline-none">
                                    <option value="">Seleccionar Rol</option>
                                    {roles.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                                </select>
                                <button onClick={handleSaveUser} className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold uppercase text-xs shadow-lg mt-2">Guardar</button>
                                <button onClick={() => { setIsEditingUser(false); setUserForm({}); }} className="w-full text-gray-400 py-2 font-bold uppercase text-xs">Cancelar</button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Role Edit Modal */}
            <AnimatePresence>
                {isEditingRole && (
                    <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm">
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-md rounded-[2rem] p-6 shadow-2xl flex flex-col max-h-[90vh]">
                            <h3 className="text-lg font-black text-slate-800 dark:text-white mb-4 uppercase">{roleForm.id ? 'Editar Rol' : 'Nuevo Rol'}</h3>
                            <input value={roleForm.name || ''} onChange={e => setRoleForm({...roleForm, name: e.target.value})} placeholder="Nombre del Rol" className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl text-sm mb-4" />
                            
                            <div className="flex-1 overflow-y-auto custom-scrollbar space-y-4 pr-2">
                                {Object.entries(GROUPED_PERMISSIONS).map(([group, perms]) => (
                                    <div key={group}>
                                        <h4 className="text-xs font-black text-indigo-500 uppercase tracking-widest mb-2 sticky top-0 bg-white dark:bg-slate-900 py-1">{group}</h4>
                                        <div className="grid grid-cols-1 gap-2">
                                            {perms.map(p => (
                                                <label key={p.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-800 cursor-pointer">
                                                    <input 
                                                        type="checkbox" 
                                                        checked={roleForm.permissions?.includes(p.id)} 
                                                        onChange={() => togglePermission(p.id)}
                                                        className="w-5 h-5 rounded text-indigo-600 focus:ring-indigo-500" 
                                                    />
                                                    <span className="text-sm text-gray-700 dark:text-gray-300">{p.label}</span>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className="pt-4 mt-2 border-t border-gray-100 dark:border-slate-800">
                                <button onClick={handleSaveRole} className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold uppercase text-xs shadow-lg mb-2">Guardar Rol</button>
                                <button onClick={() => { setIsEditingRole(false); setRoleForm({ permissions: [] }); }} className="w-full text-gray-400 py-2 font-bold uppercase text-xs">Cancelar</button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default SettingsModule;
