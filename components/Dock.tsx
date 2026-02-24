
import React, { useState } from 'react';
import type { ViewName, ModuleConfig, LicensePlan } from '../types';
import { useStore } from '../store';
import { motion, AnimatePresence } from 'framer-motion';
import { LicenseService } from '../services/LicenseService';

const CORE_MODULES: ModuleConfig[] = [
  { id: 'dashboard', label: 'Inicio', icon: 'grid_view', requiredPermission: 'DASHBOARD_VIEW' },
  { id: 'pos', label: 'Caja', icon: 'point_of_sale', requiredPermission: 'POS_ACCESS' },
  { id: 'inventory', label: 'Stock', icon: 'inventory_2', requiredPermission: 'INVENTORY_VIEW' },
  { id: 'catalog', label: 'Catálogo', icon: 'menu_book', requiredPermission: 'CATALOG_VIEW' },
];

const SECONDARY_MODULES: ModuleConfig[] = [
  { id: 'waiter', label: 'Comandera', icon: 'restaurant_menu', requiredPermission: 'POS_ACCESS' },
  { id: 'owner', label: 'Modo Dueño', icon: 'admin_panel_settings', requiredPermission: 'DASHBOARD_ANALYTICS_VIEW' },
  { id: 'receivables', label: 'Créditos', icon: 'account_balance_wallet', requiredPermission: 'CONTACTS_MANAGE' },
  { id: 'movements', label: 'Movim.', icon: 'local_shipping', requiredPermission: 'MOVEMENTS_MANAGE' },
  { id: 'purchases', label: 'Compras', icon: 'shopping_bag', requiredPermission: 'PURCHASING_MANAGE' },
  { id: 'accounting', label: 'Contab.', icon: 'account_balance', requiredPermission: 'ACCOUNTING_VIEW' },
  { id: 'payroll', label: 'Nómina', icon: 'groups_3', requiredPermission: 'PAYROLL_VIEW' },
  { id: 'contacts', label: 'Clientes', icon: 'groups', requiredPermission: 'CONTACTS_VIEW' },
  { id: 'expenses', label: 'Gastos', icon: 'receipt_long', requiredPermission: 'EXPENSES_MANAGE' },
  { id: 'team', label: 'Equipo', icon: 'badge', requiredPermission: 'TEAM_MANAGE' },
  { id: 'reports', label: 'Reportes', icon: 'bar_chart', requiredPermission: 'REPORTS_VIEW' },
  { id: 'assistant', label: 'Asistente IA', icon: 'auto_awesome', requiredPermission: 'REPORTS_VIEW' },
  { id: 'history', label: 'Auditoría', icon: 'history', requiredPermission: 'HISTORY_VIEW' },
  { id: 'settings', label: 'Ajustes', icon: 'settings', requiredPermission: 'SETTINGS_MANAGE' },
  { id: 'help', label: 'Ayuda', icon: 'help_outline' }, 
];

interface DockProps {
  currentView: ViewName;
  onChangeView: (view: ViewName) => void;
}

const Dock: React.FC<DockProps> = ({ currentView, onChangeView }) => {
  const { checkPermission, playSound, vibrate, companySettings, licenseStatus } = useStore();
  const [isHubOpen, setIsHubOpen] = useState(false);

  // Determine Effective Plan
  const activePlan: LicensePlan = companySettings?.licensePlan || 'DEMO';
  const effectivePlan = licenseStatus === 'ACTIVE' ? activePlan : 'DEMO';

  const handleNavigate = (view: ViewName) => {
    vibrate(10);
    playSound('CLICK');
    onChangeView(view);
    setIsHubOpen(false);
  };

  const toggleHub = () => {
    vibrate(15);
    setIsHubOpen(!isHubOpen);
  };

  // Filter Modules by Plan
  const allowedCore = CORE_MODULES.filter(m => LicenseService.canAccessModule(m.id, effectivePlan));
  const allowedSecondary = SECONDARY_MODULES.filter(m => LicenseService.canAccessModule(m.id, effectivePlan));

  return (
    <div className="absolute bottom-0 left-0 right-0 z-[100] pointer-events-none pb-[env(safe-area-inset-bottom)]">
      
      {/* APP HUB OVERLAY (MODALES / OTROS MÓDULOS) */}
      <AnimatePresence>
        {isHubOpen && (
          <>
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsHubOpen(false)}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm pointer-events-auto"
            />
            
            {/* Hub Panel - Centered on desktop */}
            <div className="fixed inset-x-0 bottom-28 flex justify-center pointer-events-none mb-[env(safe-area-inset-bottom)]">
                <motion.div 
                  initial={{ y: '100%', opacity: 0, scale: 0.9 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ y: '100%', opacity: 0, scale: 0.9 }}
                  transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                  className="bg-white dark:bg-slate-900 rounded-[2.5rem] p-6 shadow-2xl pointer-events-auto border border-gray-100 dark:border-slate-800 w-full max-w-xl mx-4"
                >
                  <div className="flex flex-col items-center mb-6">
                    <div className="w-12 h-1.5 bg-gray-200 dark:bg-slate-700 rounded-full mb-4"></div>
                    <h3 className="text-xs font-black text-gray-400 dark:text-gray-500 uppercase tracking-[0.2em]">Todos los Módulos</h3>
                  </div>
                  
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-y-6 gap-x-2">
                    {allowedSecondary.filter(m => !m.requiredPermission || checkPermission(m.requiredPermission)).map((module) => {
                      const isActive = currentView === module.id;
                      const isAI = module.id === 'assistant';
                      const isOwner = module.id === 'owner';
                      const isWaiter = module.id === 'waiter';
                      const isHelp = module.id === 'help';
                      
                      return (
                        <button
                          key={module.id}
                          onClick={() => handleNavigate(module.id)}
                          className="flex flex-col items-center gap-2 group active:scale-90 transition-all"
                        >
                          <div className={`w-16 h-16 rounded-2xl flex items-center justify-center transition-colors ${
                            isActive 
                            ? 'bg-indigo-600 text-white shadow-lg' 
                            : isAI 
                              ? 'bg-purple-50 dark:bg-purple-900/30 text-purple-600' 
                              : isOwner
                                ? 'bg-slate-800 text-white border border-slate-700'
                                : isWaiter
                                  ? 'bg-orange-50 dark:bg-orange-900/30 text-orange-600'
                                  : isHelp 
                                    ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600'
                                    : 'bg-gray-50 dark:bg-slate-800 text-gray-400 group-hover:text-indigo-500'
                          }`}>
                            <span className="material-icons text-3xl">{module.icon}</span>
                          </div>
                          <span className={`text-[10px] font-bold text-center leading-tight uppercase tracking-tighter ${isActive ? 'text-indigo-600' : 'text-gray-500 dark:text-gray-400'}`}>
                            {module.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>

      {/* MAIN DOCK BAR */}
      <div className="px-4 pb-2">
        <div className="pointer-events-auto bg-white/95 dark:bg-slate-900/95 backdrop-blur-2xl border border-gray-100 dark:border-slate-800 rounded-[2.5rem] shadow-2xl flex justify-between items-center px-6 py-3 relative overflow-visible max-w-lg mx-auto gap-4">
          
          {/* Core Modules 1 & 2 */}
          {allowedCore.slice(0, 2).map((module) => (
            <DockButton 
              key={module.id} 
              module={module} 
              isActive={currentView === module.id} 
              onClick={() => handleNavigate(module.id)}
              checkPermission={checkPermission}
            />
          ))}

          {/* HUB TRIGGER BUTTON (CENTER POP-OUT) */}
          <div className="relative -top-8 w-20 h-0 flex items-center justify-center">
            <button
              onClick={toggleHub}
              className={`flex flex-col items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-full transition-all duration-300 relative ${
                isHubOpen 
                  ? 'bg-slate-800 text-white shadow-slate-500/40 rotate-45' 
                  : 'bg-indigo-600 text-white shadow-xl shadow-indigo-500/40 hover:scale-105 active:scale-95'
              } border-[4px] sm:border-[6px] border-gray-50 dark:border-slate-900 z-50`}
            >
              <span className="material-icons text-3xl sm:text-4xl">{isHubOpen ? 'close' : 'grid_view'}</span>
            </button>
          </div>

          {/* Core Modules 3 & 4 */}
          {allowedCore.slice(2, 4).map((module) => (
            <DockButton 
              key={module.id} 
              module={module} 
              isActive={currentView === module.id} 
              onClick={() => handleNavigate(module.id)}
              checkPermission={checkPermission}
            />
          ))}

        </div>
      </div>
    </div>
  );
};

// Reusable Button Component for the Dock
const DockButton: React.FC<{ 
  module: ModuleConfig, 
  isActive: boolean, 
  onClick: () => void,
  checkPermission: (p: any) => boolean 
}> = ({ module, isActive, onClick, checkPermission }) => {
  if (module.requiredPermission && !checkPermission(module.requiredPermission)) return null;

  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center justify-center w-12 h-12 sm:w-16 sm:h-16 rounded-2xl transition-all duration-300 relative group ${
        isActive 
          ? 'text-indigo-600 bg-indigo-50 dark:bg-indigo-900/20 transform -translate-y-2 shadow-sm' 
          : 'text-gray-400 hover:bg-gray-50 dark:hover:bg-slate-800 hover:text-gray-600 dark:hover:text-gray-300'
      }`}
    >
      <span className={`material-icons text-2xl sm:text-3xl mb-1 transition-transform duration-300 ${isActive ? 'scale-110' : 'group-hover:scale-110'}`}>{module.icon}</span>
      <span className="hidden sm:block text-[10px] font-bold tracking-tight leading-none uppercase">{module.label}</span>
    </button>
  );
};

export default Dock;
