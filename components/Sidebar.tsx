
import React from 'react';
import type { ViewName, ModuleConfig, LicensePlan } from '../types';
import { useStore } from '../store';
import { LicenseService } from '../services/LicenseService';

const CORE_MODULES: ModuleConfig[] = [
  { id: 'dashboard', label: 'Inicio', icon: 'grid_view', requiredPermission: 'DASHBOARD_VIEW' },
  { id: 'pos', label: 'Caja', icon: 'point_of_sale', requiredPermission: 'POS_ACCESS' },
  { id: 'inventory', label: 'Inventario', icon: 'inventory_2', requiredPermission: 'INVENTORY_VIEW' },
  { id: 'catalog', label: 'Catálogo', icon: 'menu_book', requiredPermission: 'CATALOG_VIEW' },
  { id: 'contacts', label: 'Clientes', icon: 'groups', requiredPermission: 'CONTACTS_VIEW' },
  { id: 'reports', label: 'Reportes', icon: 'bar_chart', requiredPermission: 'REPORTS_VIEW' },
  { id: 'expenses', label: 'Gastos', icon: 'receipt_long', requiredPermission: 'EXPENSES_MANAGE' },
  { id: 'history', label: 'Historial', icon: 'history', requiredPermission: 'HISTORY_VIEW' },
];

const SECONDARY_MODULES: ModuleConfig[] = [
  { id: 'waiter', label: 'Comandera', icon: 'restaurant_menu', requiredPermission: 'POS_ACCESS' },
  { id: 'receivables', label: 'Créditos', icon: 'account_balance_wallet', requiredPermission: 'CONTACTS_MANAGE' },
  { id: 'movements', label: 'Movimientos', icon: 'local_shipping', requiredPermission: 'MOVEMENTS_MANAGE' },
  { id: 'purchases', label: 'Compras', icon: 'shopping_bag', requiredPermission: 'PURCHASING_MANAGE' },
  { id: 'accounting', label: 'Contabilidad', icon: 'account_balance', requiredPermission: 'ACCOUNTING_VIEW' },
  { id: 'payroll', label: 'Nómina', icon: 'groups_3', requiredPermission: 'PAYROLL_VIEW' },
  { id: 'team', label: 'Equipo', icon: 'badge', requiredPermission: 'TEAM_MANAGE' },
  { id: 'assistant', label: 'Asistente IA', icon: 'auto_awesome', requiredPermission: 'REPORTS_VIEW' },
  { id: 'owner', label: 'Modo Dueño', icon: 'admin_panel_settings', requiredPermission: 'DASHBOARD_ANALYTICS_VIEW' },
  { id: 'settings', label: 'Ajustes', icon: 'settings', requiredPermission: 'SETTINGS_MANAGE' },
];

interface SidebarProps {
  currentView: ViewName;
  onChangeView: (view: ViewName) => void;
  isExpanded: boolean;
  onToggle: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ currentView, onChangeView, isExpanded, onToggle }) => {
  const { checkPermission, companySettings, licenseStatus, playSound } = useStore();

  const activePlan: LicensePlan = companySettings?.licensePlan || 'DEMO';
  const effectivePlan = licenseStatus === 'ACTIVE' ? activePlan : 'DEMO';

  const isAllowed = (m: ModuleConfig) => {
      const hasPerm = !m.requiredPermission || checkPermission(m.requiredPermission);
      const hasLicense = LicenseService.canAccessModule(m.id, effectivePlan);
      return hasPerm && hasLicense;
  };

  const handleNavigate = (view: ViewName) => {
      playSound('CLICK');
      onChangeView(view);
  };

  return (
    <div className={`hidden md:flex flex-col bg-white dark:bg-slate-900 border-r border-gray-100 dark:border-slate-800 transition-all duration-300 h-full z-20 ${isExpanded ? 'w-64' : 'w-20'}`}>
        
        {/* LOGO AREA */}
        <div className="h-16 flex items-center justify-center border-b border-gray-100 dark:border-slate-800 relative">
            <div className="flex items-center gap-3 overflow-hidden px-4 w-full">
                <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white flex-shrink-0">
                    <span className="material-icons text-lg">store</span>
                </div>
                {isExpanded && (
                    <span className="font-black text-lg text-slate-800 dark:text-white tracking-tight whitespace-nowrap">
                        NEXUS POS
                    </span>
                )}
            </div>
            <button 
                onClick={onToggle}
                className="absolute -right-3 top-6 w-6 h-6 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-full flex items-center justify-center text-gray-400 hover:text-indigo-600 shadow-sm z-30"
            >
                <span className="material-icons text-xs">{isExpanded ? 'chevron_left' : 'chevron_right'}</span>
            </button>
        </div>

        {/* MODULES LIST */}
        <div className="flex-1 overflow-y-auto custom-scrollbar py-4 px-3 space-y-6">
            
            {/* CORE */}
            <div className="space-y-1">
                {isExpanded && <p className="text-[10px] font-bold text-gray-400 uppercase px-3 mb-2">Principal</p>}
                {CORE_MODULES.filter(isAllowed).map(module => (
                    <SidebarItem 
                        key={module.id} 
                        module={module} 
                        isActive={currentView === module.id} 
                        isExpanded={isExpanded}
                        onClick={() => handleNavigate(module.id)} 
                    />
                ))}
            </div>

            {/* SECONDARY */}
            <div className="space-y-1">
                {isExpanded && <p className="text-[10px] font-bold text-gray-400 uppercase px-3 mb-2 pt-2 border-t border-gray-100 dark:border-slate-800">Gestión</p>}
                {SECONDARY_MODULES.filter(isAllowed).map(module => (
                    <SidebarItem 
                        key={module.id} 
                        module={module} 
                        isActive={currentView === module.id} 
                        isExpanded={isExpanded}
                        onClick={() => handleNavigate(module.id)} 
                    />
                ))}
            </div>
        </div>

        {/* FOOTER */}
        <div className="p-3 border-t border-gray-100 dark:border-slate-800">
            <button onClick={() => onChangeView('help')} className={`w-full flex items-center gap-3 p-3 rounded-xl transition-colors ${currentView === 'help' ? 'bg-indigo-50 dark:bg-slate-800 text-indigo-600' : 'text-gray-500 hover:bg-gray-50 dark:hover:bg-slate-800'}`}>
                <span className="material-icons text-xl">help_outline</span>
                {isExpanded && <span className="text-sm font-bold">Ayuda y Soporte</span>}
            </button>
        </div>
    </div>
  );
};

const SidebarItem: React.FC<{ module: ModuleConfig, isActive: boolean, isExpanded: boolean, onClick: () => void }> = ({ module, isActive, isExpanded, onClick }) => (
    <button
        onClick={onClick}
        className={`w-full flex items-center gap-3 p-3 rounded-xl transition-all group relative ${
            isActive 
            ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-200/50' 
            : 'text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-slate-800 hover:text-gray-900 dark:hover:text-white'
        }`}
        title={!isExpanded ? module.label : ''}
    >
        <span className={`material-icons text-xl ${isActive ? 'text-white' : 'group-hover:text-indigo-600 dark:group-hover:text-indigo-400'}`}>{module.icon}</span>
        {isExpanded && (
            <span className={`text-sm font-bold ${isActive ? 'text-white' : ''}`}>
                {module.label}
            </span>
        )}
        {!isExpanded && isActive && (
            <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-white/20 rounded-r-full"></div>
        )}
    </button>
);

export default Sidebar;
