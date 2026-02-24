
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useStore } from '../store';
import type { ViewName, Product, Permission, LicensePlan } from '../types';
import { LicenseService } from '../services/LicenseService';

interface QuickActionsOverlayProps {
    onChangeView: (view: ViewName) => void;
}

interface SpotlightItem {
    type: 'NAV' | 'ACTION' | 'PRODUCT' | 'CUSTOMER' | 'TRANSACTION';
    label: string;
    detail?: string;
    icon: string;
    permission?: Permission;
    view?: ViewName;
    action?: () => void;
    original?: any;
}

const QuickActionsOverlay: React.FC<QuickActionsOverlayProps> = ({ onChangeView }) => {
    const { 
        products, customers, users, transactions,
        showToast, playSound, vibrate,
        isZenMode, setZenMode,
        isTrainingMode, setTrainingMode,
        showGlobalCalculator, toggleGlobalCalculator,
        setCurrentUser, checkPermission,
        companySettings, licenseStatus
    } = useStore();

    const [showSpotlight, setShowSpotlight] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [calcExpression, setCalcExpression] = useState('');
    
    const spotlightInputRef = useRef<HTMLInputElement>(null);

    // Calculate effective plan
    const activePlan: LicensePlan = companySettings?.licensePlan || 'DEMO';
    const effectivePlan = licenseStatus === 'ACTIVE' ? activePlan : 'DEMO';

    // --- GLOBAL HOTKEYS ---
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Spotlight: Ctrl + K or Cmd + K
            if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
                e.preventDefault();
                setShowSpotlight(prev => !prev);
            }
            // Calculator: Alt + C
            if (e.altKey && e.key === 'c') {
                e.preventDefault();
                if (checkPermission('SHORTCUT_CALC')) toggleGlobalCalculator();
            }
            // Panic Button: F9
            if (e.key === 'F9') {
                e.preventDefault();
                if (checkPermission('SHORTCUT_PANIC')) handlePanic();
            }
            // Close overlays with Escape
            if (e.key === 'Escape') {
                setShowSpotlight(false);
                if (showGlobalCalculator) toggleGlobalCalculator();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [showGlobalCalculator, checkPermission]);

    // Focus spotlight input when opened
    useEffect(() => {
        if (showSpotlight) {
            setTimeout(() => spotlightInputRef.current?.focus(), 100);
        }
    }, [showSpotlight]);

    // --- PANIC ACTION ---
    const handlePanic = () => {
        vibrate(200);
        playSound('ERROR');
        // Force logout immediate
        setCurrentUser(null);
        // Clear critical UI states
        setShowSpotlight(false);
        setZenMode(false);
        if (showGlobalCalculator) toggleGlobalCalculator();
    };

    // --- SPOTLIGHT LOGIC ---
    const filteredResults = React.useMemo(() => {
        if (!searchTerm) return [];
        const lower = searchTerm.toLowerCase();
        
        const results: SpotlightItem[] = [];

        // Actions
        results.push({ type: 'ACTION', label: 'Alternar Modo Zen', action: () => setZenMode(!isZenMode), icon: 'self_improvement', permission: 'SHORTCUT_ZEN' });
        results.push({ type: 'ACTION', label: 'Modo Entrenamiento', action: () => setTrainingMode(!isTrainingMode), icon: 'school', permission: 'SHORTCUT_TRAINING' });
        results.push({ type: 'ACTION', label: 'Calculadora Flotante', action: () => { toggleGlobalCalculator(); setShowSpotlight(false); }, icon: 'calculate', permission: 'SHORTCUT_CALC' });
        results.push({ type: 'ACTION', label: 'Botón de Pánico', action: handlePanic, icon: 'warning', permission: 'SHORTCUT_PANIC' });

        // Views
        results.push({ type: 'NAV', label: 'Ir a Inventario', view: 'inventory', icon: 'inventory_2', permission: 'INVENTORY_VIEW' });
        results.push({ type: 'NAV', label: 'Ir a Caja', view: 'pos', icon: 'point_of_sale', permission: 'POS_ACCESS' });
        results.push({ type: 'NAV', label: 'Ir a Reportes', view: 'reports', icon: 'bar_chart', permission: 'REPORTS_VIEW' });
        results.push({ type: 'NAV', label: 'Ir a Historial', view: 'history', icon: 'history', permission: 'HISTORY_VIEW' });
        results.push({ type: 'NAV', label: 'Ir a Gastos', view: 'expenses', icon: 'receipt_long', permission: 'EXPENSES_MANAGE' });

        // Products (limit 3)
        const prodMatches = products.filter(p => p.name.toLowerCase().includes(lower) || p.sku.toLowerCase().includes(lower)).slice(0, 3);
        prodMatches.forEach(p => results.push({ type: 'PRODUCT', label: p.name, detail: `${p.sku} - Stock: ${p.stock}`, icon: 'inventory', original: p, permission: 'INVENTORY_VIEW' }));

        // Customers (limit 2)
        const custMatches = customers.filter(c => c.name.toLowerCase().includes(lower)).slice(0, 2);
        custMatches.forEach(c => results.push({ type: 'CUSTOMER', label: c.name, detail: c.docId, icon: 'person', permission: 'CONTACTS_VIEW' }));

        // Transactions / Invoices (limit 3)
        const txMatches = transactions.filter(t => 
            t.correlative.toLowerCase().includes(lower) || 
            (t.customer?.name || '').toLowerCase().includes(lower)
        ).slice(0, 3);
        
        txMatches.forEach(t => results.push({ 
            type: 'TRANSACTION', 
            label: `Factura #${t.correlative}`, 
            detail: `${t.customer?.name || 'Cliente General'} • ${new Date(t.date).toLocaleDateString()}`, 
            icon: 'receipt', 
            original: t,
            permission: 'HISTORY_VIEW'
        }));

        // Filtrar por búsqueda de texto Y permisos Y licencia
        return results.filter(item => {
            const matchesText = item.label.toLowerCase().includes(lower);
            const hasPermission = !item.permission || checkPermission(item.permission);
            
            // Check License Plan for Views
            let hasLicense = true;
            if (item.view) {
                hasLicense = LicenseService.canAccessModule(item.view, effectivePlan);
            }
            // Check implicit license for items (e.g. Products require inventory view)
            if (item.type === 'PRODUCT' && !LicenseService.canAccessModule('inventory', effectivePlan)) hasLicense = false;
            if (item.type === 'CUSTOMER' && !LicenseService.canAccessModule('contacts', effectivePlan)) hasLicense = false;
            if (item.type === 'TRANSACTION' && !LicenseService.canAccessModule('history', effectivePlan)) hasLicense = false;

            return matchesText && hasPermission && hasLicense;
        });
    }, [searchTerm, products, customers, transactions, isZenMode, isTrainingMode, checkPermission, effectivePlan]);

    const handleSelectResult = (item: SpotlightItem) => {
        playSound('CLICK');
        if (item.type === 'NAV' && item.view) onChangeView(item.view);
        else if (item.type === 'ACTION' && item.action) item.action();
        else if (item.type === 'PRODUCT') {
            onChangeView('inventory');
        } else if (item.type === 'CUSTOMER') {
            onChangeView('contacts');
        } else if (item.type === 'TRANSACTION') {
            onChangeView('history');
        }
        setShowSpotlight(false);
        setSearchTerm('');
    };

    // --- CALCULATOR LOGIC ---
    const handleCalcInput = (char: string) => {
        if (char === 'C') setCalcExpression('');
        else if (char === '=') {
            try {
                // eslint-disable-next-line
                setCalcExpression(eval(calcExpression).toString());
            } catch {
                setCalcExpression('Error');
            }
        } else {
            setCalcExpression(prev => prev + char);
        }
        playSound('CLICK');
    };

    return (
        <>
            {/* SPOTLIGHT OVERLAY */}
            <AnimatePresence>
                {showSpotlight && (
                    <motion.div 
                        initial={{ opacity: 0 }} 
                        animate={{ opacity: 1 }} 
                        exit={{ opacity: 0 }} 
                        className="fixed inset-0 z-[1000] bg-black/40 backdrop-blur-sm flex items-start justify-center pt-[15vh]"
                        onClick={() => setShowSpotlight(false)}
                    >
                        <motion.div 
                            initial={{ scale: 0.95, y: -20 }} 
                            animate={{ scale: 1, y: 0 }} 
                            exit={{ scale: 0.95, y: -20 }} 
                            onClick={(e) => e.stopPropagation()}
                            className="bg-white dark:bg-slate-900 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col mx-4"
                        >
                            <div className="p-4 flex items-center gap-3 border-b border-gray-100 dark:border-slate-800">
                                <span className="material-icons text-gray-400">search</span>
                                <input 
                                    ref={spotlightInputRef}
                                    value={searchTerm}
                                    onChange={e => setSearchTerm(e.target.value)}
                                    placeholder="Buscar producto, cliente, factura..."
                                    className="flex-1 bg-transparent text-lg font-medium outline-none dark:text-white"
                                    autoFocus
                                />
                                <div className="text-[10px] font-bold bg-gray-100 dark:bg-slate-800 px-2 py-1 rounded text-gray-500">ESC</div>
                            </div>
                            
                            <div className="max-h-[60vh] overflow-y-auto custom-scrollbar p-2">
                                {filteredResults.length === 0 ? (
                                    <p className="text-center text-gray-400 py-8 text-sm">
                                        {searchTerm ? 'No se encontraron resultados permitidos' : 'Escribe para buscar...'}
                                    </p>
                                ) : (
                                    filteredResults.map((item, idx) => (
                                        <button 
                                            key={idx}
                                            onClick={() => handleSelectResult(item)}
                                            className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors text-left group"
                                        >
                                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                                                item.type === 'ACTION' ? 'bg-purple-100 text-purple-600' : 
                                                item.type === 'NAV' ? 'bg-indigo-100 text-indigo-600' : 
                                                item.type === 'TRANSACTION' ? 'bg-emerald-100 text-emerald-600' :
                                                item.type === 'CUSTOMER' ? 'bg-blue-100 text-blue-600' :
                                                'bg-gray-100 text-gray-600'
                                            }`}>
                                                <span className="material-icons text-sm">{item.icon}</span>
                                            </div>
                                            <div className="flex-1">
                                                <p className="text-sm font-bold text-gray-800 dark:text-white">{item.label}</p>
                                                {item.detail && <p className="text-[10px] text-gray-500">{item.detail}</p>}
                                            </div>
                                            <span className="material-icons text-gray-300 text-sm opacity-0 group-hover:opacity-100">subdirectory_arrow_left</span>
                                        </button>
                                    ))
                                )}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* FLOATING CALCULATOR */}
            <AnimatePresence>
                {showGlobalCalculator && (
                    <motion.div 
                        initial={{ opacity: 0, scale: 0.8, y: 50 }} 
                        animate={{ opacity: 1, scale: 1, y: 0 }} 
                        exit={{ opacity: 0, scale: 0.8, y: 50 }} 
                        className="fixed bottom-24 right-4 z-[900] bg-slate-900 rounded-3xl p-4 shadow-2xl w-64 border border-slate-700"
                    >
                        <div className="flex justify-between items-center mb-3">
                            <span className="text-xs font-bold text-slate-400 uppercase">Calc</span>
                            <button onClick={toggleGlobalCalculator} className="text-slate-500 hover:text-white"><span className="material-icons text-sm">close</span></button>
                        </div>
                        <div className="bg-slate-800 p-3 rounded-xl mb-3 text-right">
                            <span className="text-xl font-mono text-white truncate block h-8">{calcExpression || '0'}</span>
                        </div>
                        <div className="grid grid-cols-4 gap-2">
                            {['7','8','9','/','4','5','6','*','1','2','3','-','C','0','=','+'].map(char => (
                                <button 
                                    key={char} 
                                    onClick={() => handleCalcInput(char)}
                                    className={`h-10 rounded-lg font-bold text-sm transition-all active:scale-95 ${['C','='].includes(char) ? 'bg-indigo-600 text-white' : ['/','*','-','+'].includes(char) ? 'bg-slate-700 text-indigo-400' : 'bg-slate-800 text-white hover:bg-slate-700'}`}
                                >
                                    {char}
                                </button>
                            ))}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* PANIC BUTTON (Hidden Trigger Area - Top Right Corner Long Press) */}
            {checkPermission('SHORTCUT_PANIC') && (
                <div 
                    className="fixed top-0 right-0 w-8 h-8 z-[2000] cursor-pointer opacity-0 hover:opacity-10" 
                    title="Pánico (F9)" 
                    onDoubleClick={handlePanic}
                ></div>
            )}
        </>
    );
};

export default QuickActionsOverlay;
