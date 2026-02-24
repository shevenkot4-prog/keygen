
import React, { useState, useEffect } from 'react';
import type { ViewName, Product, Transaction, CompanySettings, User, AuditLog, Permission, LicensePlan } from '../types';
import { useStore } from '../store';
import { motion } from 'framer-motion';
import ErrorBoundary from './ErrorBoundary';
import { LicenseService } from '../services/LicenseService';

import Dashboard from './Dashboard';
import InventoryModule from './InventoryModule';
import POSModule from './POSModule';
import CatalogModule from './CatalogModule';
import ReportsModule from './ReportsModule';
import SettingsModule from './SettingsModule';
import HistoryModule from './HistoryModule';
import ContactsModule from './ContactsModule';
import ExpensesModule from './ExpensesModule';
import SmartAssistant from './SmartAssistant'; 
import StockMovementsModule from './StockMovementsModule';
import StaffModule from './StaffModule';
import ReceivablesModule from './ReceivablesModule';
import SupervisorModal from './SupervisorModal';
import AccountingModule from './AccountingModule';
import PayrollModule from './PayrollModule';
import PurchasesModule from './PurchasesModule';
import OwnerDashboard from './OwnerDashboard';
import HelpModule from './HelpModule'; 
import WaiterModule from './WaiterModule';
import LicenseGenerator from './LicenseGenerator';

interface ModuleViewProps {
  viewName: ViewName;
  currencyMode?: 'VES' | 'USD';
  exchangeRate?: number;
  currentUser?: User | null;
  products: Product[];
  transactions: Transaction[];
  companySettings: CompanySettings;
  users: User[];
  auditLogs: AuditLog[];
  showToast: (msg: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
  onChangeView: (view: ViewName) => void;
  onEditRate?: () => void;
}

const REQUIRED_PERMISSIONS: Partial<Record<ViewName, Permission>> = {
    dashboard: 'DASHBOARD_VIEW',
    pos: 'POS_ACCESS',
    inventory: 'INVENTORY_VIEW',
    movements: 'MOVEMENTS_MANAGE',
    catalog: 'CATALOG_VIEW',
    reports: 'REPORTS_VIEW',
    history: 'HISTORY_VIEW',
    audit: 'HISTORY_VIEW',
    contacts: 'CONTACTS_VIEW',
    expenses: 'EXPENSES_MANAGE',
    settings: 'SETTINGS_MANAGE',
    assistant: 'AI_ASSISTANT_USE', 
    team: 'TEAM_MANAGE', 
    receivables: 'CREDITS_MANAGE',
    accounting: 'ACCOUNTING_VIEW',
    payroll: 'PAYROLL_VIEW',
    purchases: 'PURCHASING_MANAGE',
    owner: 'DASHBOARD_ANALYTICS_VIEW',
    waiter: 'POS_ACCESS',
    help: undefined,
    keygen: 'SETTINGS_MANAGE' 
};

const MODULE_LABELS: Partial<Record<ViewName, string>> = {
    dashboard: 'Inicio',
    pos: 'Caja Registradora',
    inventory: 'Inventario',
    catalog: 'Catálogo',
    reports: 'Reportes y Estadísticas',
    history: 'Historial / Auditoría',
    contacts: 'Contactos y CRM',
    expenses: 'Gastos',
    assistant: 'Asistente IA',
    movements: 'Movimientos de Stock',
    team: 'Equipo y Personal',
    receivables: 'Cuentas por Cobrar',
    accounting: 'Contabilidad',
    payroll: 'Nómina',
    purchases: 'Compras',
    owner: 'Modo Dueño',
    waiter: 'Comandera',
    help: 'Centro de Ayuda',
    keygen: 'Generador de Licencias'
};

const ModuleView: React.FC<ModuleViewProps> = ({ 
    viewName, 
    currencyMode = 'VES', 
    exchangeRate = 1,
    currentUser,
    products,
    transactions,
    companySettings,
    users,
    auditLogs,
    showToast,
    onChangeView,
    onEditRate
}) => {

  const store = useStore();
  const { checkPermission, logAudit, licenseStatus } = store;
  
  const [tempUnlockedViews, setTempUnlockedViews] = useState<ViewName[]>([]);
  const [showAuthModal, setShowAuthModal] = useState(false);

  // --- LICENSE PLAN CHECK ---
  const activePlan: LicensePlan = companySettings?.licensePlan || 'DEMO';
  // If license is expired, force demo mode access rules
  const effectivePlan = licenseStatus === 'ACTIVE' ? activePlan : 'DEMO';
  
  const isModuleAllowedInPlan = LicenseService.canAccessModule(viewName, effectivePlan);

  // EFECTO DE AUDITORÍA: Registrar entrada a módulos
  useEffect(() => {
    if (currentUser && viewName) {
        logAudit(
            'Acceso a Módulo',
            `El usuario ingresó al módulo: ${MODULE_LABELS[viewName] || viewName}`,
            'MODULE_ACCESS'
        );
    }
  }, [viewName, currentUser?.username]);

  // --- 1. BLOQUEO POR LICENCIA/PLAN ---
  if (!isModuleAllowedInPlan) {
      return (
          <div className="h-full w-full flex flex-col items-center justify-center bg-gray-50 dark:bg-slate-900 p-6 text-center animate-fade-in relative overflow-hidden">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-indigo-900/10 via-slate-900/5 to-transparent pointer-events-none"></div>
              
              <motion.div 
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="bg-white dark:bg-slate-800 p-8 rounded-[2.5rem] shadow-2xl w-full max-w-sm border border-indigo-100 dark:border-slate-700 relative z-10"
              >
                  <div className="w-24 h-24 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-full flex items-center justify-center mx-auto mb-6 shadow-lg shadow-indigo-500/30">
                      <span className="material-icons text-5xl text-white">workspace_premium</span>
                  </div>
                  
                  <h2 className="text-2xl font-black text-slate-800 dark:text-white mb-2 uppercase tracking-tight">Acceso Premium</h2>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mb-6 leading-relaxed">
                      El módulo <b>{MODULE_LABELS[viewName]}</b> no está disponible en su plan actual <span className="font-bold text-indigo-500">({effectivePlan})</span>.
                  </p>
                  
                  <div className="bg-gray-50 dark:bg-slate-900/50 p-4 rounded-xl mb-6 border border-dashed border-gray-200 dark:border-slate-700">
                      <p className="text-xs font-bold text-gray-600 dark:text-gray-300 uppercase mb-2">Requiere Plan:</p>
                      <div className="flex gap-2 justify-center">
                          <span className="bg-yellow-100 text-yellow-800 px-3 py-1 rounded-full text-[10px] font-black uppercase shadow-sm">Oro</span>
                          <span className="text-gray-400 text-xs flex items-center">o</span>
                          <span className="bg-cyan-100 text-cyan-800 px-3 py-1 rounded-full text-[10px] font-black uppercase shadow-sm">Diamante</span>
                      </div>
                  </div>

                  <div className="flex flex-col gap-3">
                      <button 
                        onClick={() => onChangeView('settings')}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3.5 rounded-xl font-bold text-xs uppercase tracking-widest shadow-lg shadow-indigo-200/50 active:scale-95 transition-all"
                      >
                          Actualizar Licencia
                      </button>
                      
                      <button 
                        onClick={() => onChangeView('dashboard')}
                        className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-xs font-bold uppercase tracking-widest py-2 transition-colors"
                      >
                          Volver al Inicio
                      </button>
                  </div>
              </motion.div>
          </div>
      );
  }

  // --- 2. BLOQUEO POR PERMISOS DE USUARIO ---
  const requiredPerm = REQUIRED_PERMISSIONS[viewName];
  const hasUserAccess = !requiredPerm || checkPermission(requiredPerm) || tempUnlockedViews.includes(viewName);

  const handleAuthSuccess = () => {
      setTempUnlockedViews(prev => [...prev, viewName]);
      setShowAuthModal(false);
      showToast("Acceso autorizado temporalmente", "SUCCESS");
      logAudit('Autorización de Seguridad', `Se autorizó acceso especial al módulo ${viewName}`, 'SECURITY_AUTH');
  };

  if (!hasUserAccess) {
      return (
          <div className="h-full w-full flex flex-col items-center justify-center bg-gray-50 dark:bg-slate-900 p-6 text-center animate-fade-in relative">
              {showAuthModal && (
                  <SupervisorModal 
                      permission={requiredPerm!} 
                      actionTitle={`Acceso a ${viewName.toUpperCase()}`}
                      onSuccess={handleAuthSuccess}
                      onClose={() => setShowAuthModal(false)}
                  />
              )}

              <motion.div 
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="bg-white dark:bg-slate-800 p-8 rounded-[2.5rem] shadow-xl w-full max-w-sm border border-gray-100 dark:border-slate-700"
              >
                  <div className="w-20 h-20 bg-red-50 dark:bg-red-900/20 rounded-full flex items-center justify-center mx-auto mb-6">
                      <span className="material-icons text-4xl text-red-500">lock_person</span>
                  </div>
                  <h2 className="text-xl font-bold text-gray-800 dark:text-white mb-2">Acceso Restringido</h2>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
                      Se requiere permiso <b>{requiredPerm}</b> para acceder al módulo <b>{viewName.toUpperCase()}</b>.
                  </p>
                  
                  <div className="flex flex-col gap-3">
                      <button 
                        onClick={() => setShowAuthModal(true)}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-xl font-bold text-xs uppercase tracking-widest shadow-lg shadow-indigo-200/50 active:scale-95 transition-all flex items-center justify-center gap-2"
                      >
                          <span className="material-icons text-sm">admin_panel_settings</span>
                          Autorizar con PIN
                      </button>
                      
                      {viewName !== 'dashboard' && (
                          <button 
                            onClick={() => onChangeView('dashboard')}
                            className="bg-white hover:bg-gray-50 dark:bg-slate-700 dark:hover:bg-slate-600 text-gray-500 dark:text-white px-6 py-3 rounded-xl font-bold text-xs uppercase tracking-widest transition-all"
                          >
                              Volver al Inicio
                          </button>
                      )}
                  </div>
              </motion.div>
          </div>
      );
  }
  
  const renderModule = () => {
      if (viewName === 'dashboard') return <Dashboard exchangeRate={exchangeRate} products={products} transactions={transactions} onChangeView={onChangeView} currentUser={currentUser} onEditRate={onEditRate} />;
      if (viewName === 'inventory') return <InventoryModule products={products} transactions={transactions} currentUser={currentUser} showToast={showToast} />;
      if (viewName === 'pos') return <POSModule exchangeRate={exchangeRate} products={products} showToast={showToast} currentUser={currentUser} companySettings={companySettings} onChangeView={onChangeView} />;
      if (viewName === 'catalog') return <CatalogModule currencyMode={currencyMode} exchangeRate={exchangeRate} products={products} transactions={transactions} companyName={companySettings?.name} slogan={companySettings?.slogan} logo={companySettings?.logo} onChangeView={onChangeView} showToast={showToast} addToCartGlobal={store.addToCart} />;
      if (viewName === 'reports') return <ReportsModule currencyMode={currencyMode} exchangeRate={exchangeRate} transactions={transactions} products={products} />;
      if (viewName === 'history' || viewName === 'audit') return <HistoryModule auditLogs={auditLogs} transactions={transactions} showToast={showToast} />;
      if (viewName === 'settings') return <SettingsModule settings={companySettings} updateSettings={store.updateSettings} currentUser={currentUser} users={users} roles={store.roles} addUser={store.addUser} updateUser={store.updateUser} deleteUser={store.deleteUser} addRole={store.addRole} updateRole={store.updateRole} deleteRole={store.deleteRole} clearTransactions={store.clearTransactions} clearProductsAndStock={store.clearProductsAndStock} showToast={showToast} onChangeView={onChangeView} />;
      if (viewName === 'contacts') return <ContactsModule currentUser={currentUser} showToast={showToast} />;
      if (viewName === 'expenses') return <ExpensesModule currentUser={currentUser} showToast={showToast} />;
      if (viewName === 'assistant') return <SmartAssistant products={products} transactions={transactions} currentUser={currentUser} />;
      if (viewName === 'movements') return <StockMovementsModule products={products} currentUser={currentUser} showToast={showToast} companySettings={companySettings} />;
      if (viewName === 'team') return <StaffModule currentUser={currentUser} users={users} showToast={showToast} />;
      if (viewName === 'receivables') return <ReceivablesModule currentUser={currentUser} showToast={showToast} />;
      if (viewName === 'accounting') return <AccountingModule currentUser={currentUser} showToast={showToast} />;
      if (viewName === 'payroll') return <PayrollModule currentUser={currentUser} users={users} showToast={showToast} />;
      if (viewName === 'purchases') return <PurchasesModule currentUser={currentUser} showToast={showToast} />;
      if (viewName === 'owner') return <OwnerDashboard />; 
      if (viewName === 'waiter') return <WaiterModule products={products} onChangeView={onChangeView} showToast={showToast} />;
      if (viewName === 'help') return <HelpModule />; 
      if (viewName === 'keygen') return <LicenseGenerator onBack={() => onChangeView('settings')} />;
      return null;
  };

  return (
    <div className="h-full w-full overflow-hidden">
        <ErrorBoundary viewName={viewName}>
            {renderModule()}
        </ErrorBoundary>
    </div>
  );
};

export default ModuleView;
