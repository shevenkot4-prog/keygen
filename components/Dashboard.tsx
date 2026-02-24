
import React, { useState, useMemo, useEffect, useRef } from 'react';
import type { ViewName, Product, Transaction, User, PaymentType, Expense, Permission, LicensePlan } from '../types';
import { useStore } from '../store';
import { motion, AnimatePresence } from 'framer-motion';
import { LicenseService } from '../services/LicenseService';

interface DashboardProps {
    exchangeRate: number;
    products: Product[];
    transactions: Transaction[];
    onChangeView: (view: ViewName) => void;
    currentUser?: User | null;
    onEditRate?: () => void;
}

// Helper para colores de gráficas
const CHART_COLORS = [
    '#6366f1', // Indigo
    '#10b981', // Emerald
    '#f59e0b', // Amber
    '#ef4444', // Red
    '#8b5cf6', // Violet
    '#3b82f6', // Blue
    '#ec4899', // Pink
    '#14b8a6', // Teal
];

const PieChart: React.FC<{ data: { label: string; value: number; color: string }[] }> = ({ data }) => {
    const total = data.reduce((acc, item) => acc + item.value, 0);
    
    if (total === 0) {
        return (
            <div className="w-28 h-28 rounded-full bg-slate-50 dark:bg-slate-700 flex items-center justify-center border-4 border-slate-100 dark:border-slate-600">
                <span className="text-[9px] text-gray-400">Sin Datos</span>
            </div>
        );
    }

    let currentAngle = 0;
    const gradientParts = data.map(item => {
        const percentage = (item.value / total) * 100;
        const endAngle = currentAngle + percentage;
        const str = `${item.color} ${currentAngle}% ${endAngle}%`;
        currentAngle = endAngle;
        return str;
    });

    return (
        <div className="relative flex items-center justify-center">
            <div 
                className="w-28 h-28 rounded-full shadow-inner"
                style={{ background: `conic-gradient(${gradientParts.join(', ')})` }}
            ></div>
            <div className="absolute w-20 h-20 bg-white dark:bg-slate-800 rounded-full flex items-center justify-center shadow-sm">
                <div className="text-center">
                    <span className="text-[10px] text-gray-400 block font-bold">TOTAL</span>
                    <span className="text-[9px] font-black text-gray-600 dark:text-gray-300">100%</span>
                </div>
            </div>
        </div>
    );
};

interface ShortcutConfig {
    id: string;
    label: string;
    icon: string;
    color: string;
    bg: string;
    permission?: Permission;
    view?: ViewName; // Added to link to specific view for license check
    isActive?: boolean;
    action?: () => void;
}

const Dashboard: React.FC<DashboardProps> = ({ 
    exchangeRate, 
    products, 
    transactions,
    onChangeView,
    currentUser,
    onEditRate
}) => {
    const { 
        playSound, vibrate, cashDrawer, expenses, loadTransactionsByRange, 
        users, checkPermission, companySettings, createBackup, showToast, 
        addExpense, toggleGlobalCalculator, setZenMode, isZenMode,
        dashboardMetrics, refreshDashboard, commissionRules, loadCommissionRules,
        setTrainingMode, isTrainingMode, daysRemaining, licenseStatus,
        deviceFingerprint
    } = useStore();
    
    const [usdAmount, setUsdAmount] = useState('');
    const [vesAmount, setVesAmount] = useState('');
    const [showBalanceModal, setShowBalanceModal] = useState(false);
    const [showAlertsModal, setShowAlertsModal] = useState(false);
    const [showConverterModal, setShowConverterModal] = useState(false);
    
    // Quick Backup State
    const [showBackupModal, setShowBackupModal] = useState(false);
    const [backupPassword, setBackupPassword] = useState('');
    const [isBackingUp, setIsBackingUp] = useState(false);
    
    // NEW: Quick Expense State
    const [showPettyCashModal, setShowPettyCashModal] = useState(false);
    const [pettyCashAmount, setPettyCashAmount] = useState('');
    const [pettyCashDesc, setPettyCashDesc] = useState('');
    const [pettyCashImage, setPettyCashImage] = useState<string | null>(null);
    const pettyCashInputRef = useRef<HTMLInputElement>(null);

    // NEW: X-Report State
    const [showXReportModal, setShowXReportModal] = useState(false);

    // Granular Permissions
    const canViewReports = checkPermission('DASHBOARD_ANALYTICS_VIEW'); // Specific for Dashboard Charts
    const canViewAlerts = checkPermission('DASHBOARD_ALERTS_VIEW');
    const canViewBalance = checkPermission('DASHBOARD_BALANCE_VIEW');

    // Calculate effective plan for display
    const activePlan: LicensePlan = companySettings?.licensePlan || 'DEMO';
    // Logic: If status is ACTIVE, respect the plan in settings (even if defaulting). 
    // If settings says DEMO but status is ACTIVE, something is weird, so we force check.
    const effectivePlan = licenseStatus === 'ACTIVE' ? activePlan : 'DEMO';
    
    const planDisplay = useMemo(() => {
        if (effectivePlan === 'SILVER') return 'PLATA';
        if (effectivePlan === 'GOLD') return 'ORO';
        if (effectivePlan === 'DIAMOND') return 'DIAMANTE';
        return 'DEMO';
    }, [effectivePlan]);

    // Calculate Expiration Date for display
    const expirationDate = useMemo(() => {
        const date = new Date();
        date.setDate(date.getDate() + daysRemaining);
        return date.toLocaleDateString('es-VE', { day: 'numeric', month: 'short', year: 'numeric' });
    }, [daysRemaining]);

    useEffect(() => {
        // Refresh lightweight metrics on mount
        refreshDashboard();
        loadCommissionRules(); // Ensure rules are loaded for calculation
    }, []);

    const navigate = (view: ViewName) => {
        vibrate(15);
        playSound('CLICK');
        onChangeView(view);
    };

    // Helper to copy device ID
    const copyDeviceId = () => {
        navigator.clipboard.writeText(deviceFingerprint);
        showToast(`ID copiado: ${deviceFingerprint.slice(0,8)}...`, "SUCCESS");
        vibrate(50);
    };

    // --- USER COMMISSION STATS (FIXED FOR RULES) ---
    const userCommissionStats = useMemo(() => {
        if (!currentUser) return { sales: 0, commission: 0, rate: 0 };
        
        // Calculate total sales for logged in user based on loaded transactions (Today's active set)
        const myTxs = transactions.filter(t => 
            t.sellerId === currentUser.id && 
            t.status === 'COMPLETED'
        );

        const myTotalSalesBs = myTxs.reduce((acc, t) => acc + t.total, 0);
        
        // Calculate sales in USD for Rule Checking
        const myTotalSalesUsd = myTxs.reduce((acc, t) => {
            const rate = t.exchangeRateSnapshot || 1;
            return acc + (t.total / rate);
        }, 0);

        let rate = currentUser.commissionRate || 0;

        // Check against rules
        if (currentUser.commissionRuleId) {
            const rule = commissionRules.find(r => r.id === currentUser.commissionRuleId);
            if (rule && rule.tiers.length > 0) {
                // Find highest tier applicable
                // Tiers: e.g. { minAmount: 100, percentage: 5 }
                const sortedTiers = [...rule.tiers].sort((a,b) => b.minAmount - a.minAmount);
                const tier = sortedTiers.find(t => myTotalSalesUsd >= t.minAmount);
                
                if (tier) {
                    rate = tier.percentage;
                } else {
                    rate = 0; // Below lowest tier
                }
            }
        }

        const myCommission = myTotalSalesBs * (rate / 100);

        return { sales: myTotalSalesBs, commission: myCommission, rate };
    }, [transactions, currentUser, commissionRules]);

    // --- INTELLIGENT ALERTS LOGIC (Dead Stock) ---
    const intelligentAlerts = useMemo(() => {
        // Low Stock & Out of Stock are derived from Products array which IS fully loaded (small enough)
        const lowStock = products.filter(p => p.stock > 0 && p.stock <= (p.minStock || 5));
        const outOfStock = products.filter(p => p.stock <= 0);

        // Dead Stock calculation ideally needs historical data not loaded in RAM. 
        // We skip complex Dead Stock calc here to save memory, or use a simplified version based on local state.
        // For full Dead Stock, user should go to Reports > Huesos.
        const deadStock: Product[] = []; 

        const totalAlerts = lowStock.length + outOfStock.length;

        return { deadStock, lowStock, outOfStock, totalAlerts };
    }, [products]);

    // --- FINANCIAL BALANCE LOGIC ---
    const financials = useMemo(() => {
        // Calculated only from loaded transactions (Current Shift/Day) to be lightweight
        let totalIncomeUsd = 0;
        let totalCOGSUsd = 0; 
        
        let totalBsFaceValue = 0;
        let totalBsCash = 0;
        let totalBsBank = 0;
        let totalUsdFaceValue = 0;

        transactions.forEach(t => {
            if (t.status === 'COMPLETED') {
                const txRate = t.exchangeRateSnapshot || 1;
                let txIncomeBs = 0;
                
                t.payments.forEach(p => {
                    txIncomeBs += p.amount;
                    
                    if (['EFECTIVO_USD', 'ZELLE', 'PAYPAL', 'BINANCE', 'USDT'].includes(p.type)) {
                        totalUsdFaceValue += (p.amount / txRate);
                    } else if (p.type === 'EFECTIVO_BS') {
                        totalBsFaceValue += p.amount;
                        totalBsCash += p.amount;
                    } else if (['PAGO_MOVIL', 'PUNTO_VENTA', 'BIOPAGO', 'TRANSFERENCIA'].includes(p.type)) {
                        totalBsFaceValue += p.amount;
                        totalBsBank += p.amount;
                    }
                });
                
                totalIncomeUsd += (txIncomeBs / txRate);

                t.items.forEach(item => {
                    totalCOGSUsd += (item.cost * item.quantity);
                });
            }
        });

        // Expenses from loaded set (usually all loaded, need to optimize expense loading too eventually)
        const totalExpensesBs = expenses.reduce((acc, e) => acc + e.amount, 0);
        const currentRate = exchangeRate || 1;
        const totalExpensesUsd = totalExpensesBs / currentRate;

        const netProfitUsd = totalIncomeUsd - totalCOGSUsd - totalExpensesUsd;
        const netProfitBs = netProfitUsd * currentRate;

        return { 
            netProfitUsd,
            netProfitBs,
            totalIncomeUsd,
            totalCOGSUsd,
            totalExpensesUsd,
            totalUsdFaceValue,
            totalBsFaceValue,
            totalBsCash,
            totalBsBank
        };
    }, [transactions, expenses, exchangeRate]);

    const formatBs = (amount: number) => `Bs. ${new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2 }).format(amount)}`;
    const formatUsd = (amount: number) => `$ ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2 }).format(amount)}`; 

    const handleUsdChange = (val: string) => {
        setUsdAmount(val);
        const rate = exchangeRate || 0;
        if (val && rate > 0) setVesAmount((parseFloat(val) * rate).toFixed(2));
        else setVesAmount('');
    };

    const handleVesChange = (val: string) => {
        setVesAmount(val);
        const rate = exchangeRate || 0;
        if (val && rate > 0) setUsdAmount((parseFloat(val) / rate).toFixed(2));
        else setUsdAmount('');
    };

    const handleCreateBackup = async () => {
        if (!backupPassword) {
            showToast("Ingrese una contraseña", "ERROR");
            return;
        }
        setIsBackingUp(true);
        try {
            await createBackup(backupPassword);
            setBackupPassword('');
            setShowBackupModal(false);
            playSound('SUCCESS');
        } catch (e) {
            showToast("Error al crear respaldo", "ERROR");
        } finally {
            setIsBackingUp(false);
        }
    };

    // --- QUICK EXPENSE LOGIC ---
    const handlePettyCashImage = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (ev) => {
                if(ev.target?.result) setPettyCashImage(ev.target.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleSavePettyCash = async () => {
        const val = parseFloat(pettyCashAmount);
        if (isNaN(val) || val <= 0) return showToast("Monto inválido", "ERROR");
        
        await addExpense({
            id: Date.now(),
            date: new Date().toISOString(),
            description: pettyCashDesc || "Gasto Menor (Caja Chica)",
            amount: val,
            category: "Caja Chica",
            user: currentUser?.username || 'Sistema',
            imageUrl: pettyCashImage || undefined
        });
        
        showToast("Gasto registrado", "SUCCESS");
        playSound('SUCCESS');
        setShowPettyCashModal(false);
        setPettyCashAmount('');
        setPettyCashDesc('');
        setPettyCashImage(null);
    };

    // --- X REPORT CALCULATION ---
    const xReportData = useMemo(() => {
        if (!cashDrawer || !cashDrawer.isOpen) return null;
        
        const currentShiftTxs = transactions.filter(t => t.shiftId === cashDrawer.shiftId && t.status === 'COMPLETED');
        const shiftStart = new Date(cashDrawer.startTime).getTime();
        const shiftExpenses = expenses.filter(e => new Date(e.date).getTime() >= shiftStart);
        
        let cashSalesBs = 0;
        let cashSalesUsd = 0;
        
        currentShiftTxs.forEach(tx => {
            const rate = tx.exchangeRateSnapshot;
            tx.payments.forEach(p => {
                if (p.type === 'EFECTIVO_BS') cashSalesBs += p.amount;
                if (p.type.includes('USD')) cashSalesUsd += (p.amount / rate); // Normalized to USD
            });
        });

        const totalExpensesBs = shiftExpenses.reduce((acc, e) => acc + e.amount, 0);
        
        return {
            baseBs: cashDrawer.baseAmountBs,
            baseUsd: cashDrawer.baseAmountUsd,
            salesBs: cashSalesBs,
            salesUsd: cashSalesUsd,
            expensesBs: totalExpensesBs,
            expectedBs: cashDrawer.baseAmountBs + cashSalesBs - totalExpensesBs,
            expectedUsd: cashDrawer.baseAmountUsd + cashSalesUsd
        };
    }, [cashDrawer, transactions, expenses]);


    const currentDate = new Date().toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long' });

    const renderTrendGraph = () => {
        return (
          <svg viewBox="0 0 100 40" className="w-full h-full opacity-30" preserveAspectRatio="none">
              <defs>
                  <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="white" stopOpacity="0.5" />
                      <stop offset="100%" stopColor="white" stopOpacity="0" />
                  </linearGradient>
              </defs>
              <path d="M0,40 L0,20 Q25,5 50,20 T100,10 L100,40 Z" fill="url(#chartFill)" />
              <path d="M0,20 Q25,5 50,20 T100,10" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" />
          </svg>
        );
    };

    // --- SHORTCUTS FILTERING BY PERMISSION AND LICENSE ---
    const allShortcuts: ShortcutConfig[] = [
        { id: 'pos', label: 'Caja', icon: 'point_of_sale', color: 'text-indigo-600', bg: 'bg-indigo-50', permission: 'POS_ACCESS', view: 'pos' },
        { id: 'petty_cash', label: 'Gasto', icon: 'local_atm', color: 'text-red-600', bg: 'bg-red-50', permission: 'SHORTCUT_PETTY_CASH', action: () => setShowPettyCashModal(true), view: 'expenses' },
        { id: 'x_report', label: 'Cierre X', icon: 'summarize', color: 'text-orange-600', bg: 'bg-orange-50', permission: 'SHORTCUT_X_REPORT', action: () => setShowXReportModal(true), view: 'reports' },
        { id: 'inventory', label: 'Stock', icon: 'inventory_2', color: 'text-emerald-600', bg: 'bg-emerald-50', permission: 'INVENTORY_VIEW', view: 'inventory' },
        { id: 'converter', label: 'Conv.', icon: 'calculate', color: 'text-pink-600', bg: 'bg-pink-50', permission: 'DASHBOARD_CONVERTER_USE', action: () => setShowConverterModal(true) },
        { id: 'history', label: 'Historial', icon: 'history', color: 'text-blue-600', bg: 'bg-blue-50', permission: 'HISTORY_VIEW', view: 'history' },
        { id: 'backup', label: 'Respaldo', icon: 'save', color: 'text-slate-600', bg: 'bg-slate-200', permission: 'SHORTCUT_BACKUP', action: () => setShowBackupModal(true) },
        { id: 'calc', label: 'Calc', icon: 'calculate', color: 'text-purple-600', bg: 'bg-purple-50', permission: 'SHORTCUT_CALC', action: () => toggleGlobalCalculator() },
        { id: 'zen', label: 'Zen', icon: 'fullscreen', color: 'text-teal-600', bg: 'bg-teal-50', permission: 'SHORTCUT_ZEN', isActive: isZenMode, action: () => setZenMode(!isZenMode) },
        { id: 'training', label: 'Entren.', icon: 'school', color: 'text-amber-600', bg: 'bg-amber-50', permission: 'SHORTCUT_TRAINING', isActive: isTrainingMode, action: () => setTrainingMode(!isTrainingMode) },
        { id: 'settings', label: 'Ajustes', icon: 'settings', color: 'text-slate-600', bg: 'bg-slate-100', permission: 'SETTINGS_MANAGE', view: 'settings' },
    ];

    const allowedShortcuts = useMemo(() => {
        return allShortcuts.filter(s => {
            // 1. Check User Permission
            const hasPerm = !s.permission || checkPermission(s.permission);
            // 2. Check License Plan (If the shortcut is linked to a module view)
            const hasLicense = s.view ? LicenseService.canAccessModule(s.view, effectivePlan) : true;
            
            return hasPerm && hasLicense;
        });
    }, [currentUser, checkPermission, isZenMode, isTrainingMode, effectivePlan]);

    const containerVariants = {
      hidden: { opacity: 0 },
      visible: {
        opacity: 1,
        transition: {
          staggerChildren: 0.1
        }
      }
    };

    const itemVariants = {
      hidden: { y: 20, opacity: 0 },
      visible: { y: 0, opacity: 1 }
    };

    return (
      <motion.div 
          variants={containerVariants}
          initial="hidden"
          animate="visible"
          className="h-full overflow-y-auto px-5 pt-6 pb-32 space-y-8 bg-slate-50 dark:bg-slate-955 custom-scrollbar relative"
      >
          {/* HEADER & WELCOME */}
          <motion.div variants={itemVariants} className="flex justify-between items-center">
              <div>
                  <p className="text-sm font-semibold text-slate-400 capitalize mb-1">{currentDate}</p>
                  <h2 className="text-2xl font-bold text-slate-800 dark:text-white tracking-tight">
                      Hola, <span className="text-indigo-600 dark:text-indigo-400">{currentUser?.fullName.split(' ')[0] || 'Usuario'}</span>
                  </h2>
              </div>
              
              <div className="flex items-center gap-2">
                  {/* Device ID Shortcut */}
                  <button 
                      onClick={copyDeviceId}
                      className="w-10 h-10 rounded-2xl bg-gray-100 dark:bg-slate-800 text-gray-400 flex items-center justify-center hover:bg-indigo-50 hover:text-indigo-600 active:scale-90 transition-all"
                      title="Copiar ID Dispositivo"
                  >
                      <span className="material-icons text-sm">fingerprint</span>
                  </button>

                  {canViewAlerts && (
                      <button 
                          onClick={() => setShowAlertsModal(true)}
                          className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-sm border transition-all relative active:scale-95 ${
                              intelligentAlerts.totalAlerts > 0 
                              ? 'bg-white dark:bg-slate-800 text-indigo-600 border-indigo-100 dark:border-indigo-900' 
                              : 'bg-white dark:bg-slate-800 text-gray-400 border-gray-100 dark:border-slate-700'
                          }`}
                      >
                          <span className="material-icons text-xl">notifications</span>
                          {intelligentAlerts.totalAlerts > 0 && (
                              <span className="absolute top-3 right-3 flex h-2.5 w-2.5">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500 border border-white dark:border-slate-800"></span>
                              </span>
                          )}
                      </button>
                  )}
                  {canViewBalance && (
                      <button 
                          onClick={() => setShowBalanceModal(true)}
                          className="h-12 px-5 rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-200/50 dark:shadow-none flex items-center gap-2.5 active:scale-95 transition-all hover:bg-indigo-700"
                      >
                          <div className="bg-white/20 w-6 h-6 rounded-full flex items-center justify-center">
                            <span className="material-icons text-xs">account_balance_wallet</span>
                          </div>
                          <span className="text-xs font-bold uppercase tracking-wide">Balance</span>
                      </button>
                  )}
              </div>
          </motion.div>

          {/* WELCOME MESSAGE BANNER */}
          {companySettings?.welcomeMessage && (
              <motion.div 
                  variants={itemVariants}
                  className="bg-gradient-to-r from-blue-500 to-indigo-600 rounded-2xl p-4 text-white shadow-lg shadow-indigo-200/50 dark:shadow-none relative overflow-hidden"
              >
                  <div className="absolute top-0 right-0 -mt-2 -mr-2 w-16 h-16 bg-white opacity-10 rounded-full blur-xl"></div>
                  <div className="flex items-start gap-3 relative z-10">
                      <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center flex-shrink-0 backdrop-blur-sm">
                          <span className="material-icons text-xl">campaign</span>
                      </div>
                      <div>
                          <h4 className="text-xs font-bold uppercase tracking-widest opacity-80 mb-1">Anuncio</h4>
                          <p className="text-sm font-medium leading-relaxed opacity-95">
                              {companySettings.welcomeMessage}
                          </p>
                      </div>
                  </div>
              </motion.div>
          )}

          {/* HERO CARD & COMMISSION CARD */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <motion.div 
                variants={itemVariants}
                className="relative w-full h-48 md:h-56 rounded-[2rem] overflow-hidden shadow-[0_20px_40px_-15px_rgba(79,70,229,0.3)] lg:col-span-2"
            >
                {/* Background Gradient */}
                <div className="absolute inset-0 bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600"></div>
                
                {/* Decorative Circles */}
                <div className="absolute -top-10 -right-10 w-40 h-40 bg-white opacity-10 rounded-full blur-2xl"></div>
                <div className="absolute bottom-0 left-10 w-32 h-32 bg-indigo-400 opacity-20 rounded-full blur-3xl"></div>

                <div className="relative h-full flex flex-col justify-between p-7 text-white z-10">
                    <div className="flex justify-between items-start">
                        <div>
                            <p className="text-indigo-100 text-xs font-bold uppercase tracking-widest mb-1 opacity-80">Ventas del Día (Tienda)</p>
                            <h3 className="text-3xl md:text-4xl font-bold tracking-tight flex items-baseline gap-1">
                                <span className="text-base md:text-xl opacity-70 font-semibold mr-1">Bs.</span>
                                {new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2 }).format(dashboardMetrics.todaySales)}
                            </h3>
                        </div>
                        <div className={`flex items-center gap-1 px-3 py-1 rounded-xl backdrop-blur-md bg-white/10 border border-white/10 ${dashboardMetrics.trend === 'UP' ? 'text-emerald-300' : dashboardMetrics.trend === 'DOWN' ? 'text-rose-300' : 'text-slate-300'}`}>
                            <span className="material-icons text-sm">
                                {dashboardMetrics.trend === 'UP' ? 'trending_up' : dashboardMetrics.trend === 'DOWN' ? 'trending_down' : 'remove'}
                            </span>
                            <span className="text-xs font-bold">{dashboardMetrics.percentage.toFixed(0)}%</span>
                        </div>
                    </div>

                    <div className="flex justify-between items-end">
                        <div className="flex flex-col">
                             <span className="text-2xl md:text-3xl font-bold opacity-95">{dashboardMetrics.todayCount}</span>
                             <span className="text-[10px] text-indigo-200 uppercase font-bold tracking-wide">Transacciones</span>
                        </div>
                        
                        {/* Graph Area */}
                        <div className="absolute bottom-0 right-0 w-2/3 h-24 pointer-events-none">
                            {renderTrendGraph()}
                        </div>
                    </div>
                </div>
            </motion.div>

            {/* COMMISSION CARD */}
            <motion.div variants={itemVariants} className="bg-white dark:bg-slate-800 rounded-[2rem] p-5 shadow-sm border border-gray-100 dark:border-slate-700/50 flex flex-row items-center justify-between">
                <div>
                    <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-3">Mi Rendimiento (Hoy)</h3>
                    <div className="space-y-4">
                        <div>
                            <p className="text-[10px] font-bold text-indigo-400 uppercase">Ventas Propias</p>
                            <h4 className="text-xl font-black text-slate-800 dark:text-white">{formatBs(userCommissionStats.sales)}</h4>
                        </div>
                        <div>
                            <div className="flex items-center gap-1">
                                <p className="text-[10px] font-bold text-emerald-500 uppercase">Comisión ({userCommissionStats.rate}%)</p>
                            </div>
                            <h4 className="text-2xl font-black text-emerald-600">{formatBs(userCommissionStats.commission)}</h4>
                        </div>
                    </div>
                </div>
                <div className="flex flex-col items-center justify-center scale-90">
                     <PieChart data={[
                         { label: 'Comisión', value: userCommissionStats.commission, color: '#10b981' }, 
                         { label: 'Restante', value: Math.max(0, userCommissionStats.sales - userCommissionStats.commission), color: '#f1f5f9' }
                     ]} />
                </div>
            </motion.div>
          </div>

          {/* SHORTCUTS STRIP */}
          <motion.div variants={itemVariants}>
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-3 px-1">Acciones Rápidas</h3>
              
              <div className="grid grid-cols-4 sm:grid-cols-4 md:grid-cols-8 gap-3 sm:gap-4">
                  {allowedShortcuts.map((item) => (
                      <button 
                          key={item.id}
                          onClick={() => {
                              if (item.action) {
                                  item.action();
                                  vibrate(10);
                                  playSound('CLICK');
                              } else {
                                  navigate(item.id as ViewName);
                              }
                          }}
                          className="flex flex-col items-center gap-2 group cursor-pointer active:scale-95 transition-transform"
                      >
                          <div className={`w-full aspect-square max-w-[64px] rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700 flex items-center justify-center transition-all ${item.isActive ? 'bg-indigo-600 border-indigo-600' : item.bg} dark:bg-slate-800 group-hover:shadow-md`}>
                              <span className={`material-icons text-2xl ${item.isActive ? 'text-white' : item.color} dark:text-white`}>{item.icon}</span>
                          </div>
                          <span className={`text-[9px] sm:text-[10px] font-bold ${item.isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'} text-center leading-tight truncate w-full`}>
                              {item.label}
                          </span>
                      </button>
                  ))}
              </div>
          </motion.div>

          {/* SUBTLE LICENSE INDICATOR */}
          <motion.div variants={itemVariants} className="text-center pb-6">
              <p className="text-[10px] font-bold text-gray-300 dark:text-gray-600 uppercase tracking-widest">
                  Plan {planDisplay} • Vence: {daysRemaining > 3650 ? 'Vitalicio' : expirationDate}
              </p>
          </motion.div>

          {/* BALANCE MODAL */}
          <AnimatePresence>
              {showBalanceModal && (
                  <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setShowBalanceModal(false)}>
                      <motion.div 
                          initial={{ scale: 0.9, opacity: 0 }} 
                          animate={{ scale: 1, opacity: 1 }} 
                          exit={{ scale: 0.9, opacity: 0 }}
                          className="bg-white dark:bg-slate-900 w-full max-w-md rounded-[2rem] p-6 shadow-2xl overflow-hidden"
                          onClick={e => e.stopPropagation()}
                      >
                          <div className="flex justify-between items-center mb-6">
                              <h3 className="text-xl font-black text-slate-800 dark:text-white">Balance del Día</h3>
                              <button onClick={() => setShowBalanceModal(false)} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center"><span className="material-icons text-gray-500 text-sm">close</span></button>
                          </div>

                          <div className="space-y-4">
                              <div className="p-4 bg-emerald-50 dark:bg-emerald-900/20 rounded-2xl border border-emerald-100 dark:border-emerald-900/50">
                                  <p className="text-xs font-bold text-emerald-600 uppercase">Ganancia Neta (Estimada)</p>
                                  <h2 className="text-3xl font-black text-emerald-700 dark:text-emerald-400">{formatBs(financials.netProfitBs)}</h2>
                                  <p className="text-sm font-medium text-emerald-600/70">{formatUsd(financials.netProfitUsd)}</p>
                              </div>

                              <div className="grid grid-cols-2 gap-3">
                                  <div className="p-3 bg-gray-50 dark:bg-slate-800 rounded-xl">
                                      <p className="text-[10px] font-bold text-gray-400 uppercase">Ventas Totales</p>
                                      <p className="text-lg font-bold text-slate-700 dark:text-white">{formatUsd(financials.totalIncomeUsd)}</p>
                                  </div>
                                  <div className="p-3 bg-gray-50 dark:bg-slate-800 rounded-xl">
                                      <p className="text-[10px] font-bold text-gray-400 uppercase">Costos (Cogs)</p>
                                      <p className="text-lg font-bold text-slate-700 dark:text-white">{formatUsd(financials.totalCOGSUsd)}</p>
                                  </div>
                                  <div className="p-3 bg-gray-50 dark:bg-slate-800 rounded-xl">
                                      <p className="text-[10px] font-bold text-gray-400 uppercase">Gastos Op.</p>
                                      <p className="text-lg font-bold text-red-500">{formatUsd(financials.totalExpensesUsd)}</p>
                                  </div>
                                  <div className="p-3 bg-gray-50 dark:bg-slate-800 rounded-xl">
                                      <p className="text-[10px] font-bold text-gray-400 uppercase">Margen</p>
                                      <p className="text-lg font-bold text-indigo-500">{financials.totalIncomeUsd > 0 ? ((financials.netProfitUsd / financials.totalIncomeUsd) * 100).toFixed(1) : 0}%</p>
                                  </div>
                              </div>

                              <div className="border-t border-gray-100 dark:border-slate-800 pt-4">
                                  <h4 className="text-xs font-bold text-gray-500 uppercase mb-3">Desglose de Caja</h4>
                                  <div className="space-y-2 text-sm">
                                      <div className="flex justify-between">
                                          <span className="text-gray-600 dark:text-gray-300">Efectivo Divisa ($)</span>
                                          <span className="font-bold text-slate-800 dark:text-white">{formatUsd(financials.totalUsdFaceValue)}</span>
                                      </div>
                                      <div className="flex justify-between">
                                          <span className="text-gray-600 dark:text-gray-300">Efectivo Bolívares</span>
                                          <span className="font-bold text-slate-800 dark:text-white">{formatBs(financials.totalBsCash)}</span>
                                      </div>
                                      <div className="flex justify-between">
                                          <span className="text-gray-600 dark:text-gray-300">Bancos / Puntos</span>
                                          <span className="font-bold text-slate-800 dark:text-white">{formatBs(financials.totalBsBank)}</span>
                                      </div>
                                  </div>
                              </div>
                          </div>
                      </motion.div>
                  </div>
              )}
          </AnimatePresence>

          {/* ALERTS MODAL */}
          <AnimatePresence>
              {showAlertsModal && (
                  <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setShowAlertsModal(false)}>
                      <motion.div 
                          initial={{ scale: 0.9, opacity: 0 }} 
                          animate={{ scale: 1, opacity: 1 }} 
                          exit={{ scale: 0.9, opacity: 0 }}
                          className="bg-white dark:bg-slate-900 w-full max-w-md max-h-[80vh] rounded-[2rem] p-6 shadow-2xl flex flex-col"
                          onClick={e => e.stopPropagation()}
                      >
                          <div className="flex justify-between items-center mb-4 shrink-0">
                              <h3 className="text-xl font-black text-slate-800 dark:text-white">Alertas de Stock</h3>
                              <button onClick={() => setShowAlertsModal(false)} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center"><span className="material-icons text-gray-500 text-sm">close</span></button>
                          </div>

                          <div className="flex-1 overflow-y-auto custom-scrollbar">
                              {intelligentAlerts.totalAlerts === 0 ? (
                                  <div className="flex flex-col items-center justify-center py-10 text-gray-400">
                                      <span className="material-icons text-4xl mb-2">check_circle</span>
                                      <p className="text-sm font-bold">Todo en orden</p>
                                  </div>
                              ) : (
                                  <div className="space-y-4">
                                      {intelligentAlerts.outOfStock.length > 0 && (
                                          <div>
                                              <h4 className="text-xs font-black text-red-500 uppercase tracking-widest mb-2 sticky top-0 bg-white dark:bg-slate-900 py-1">Agotados ({intelligentAlerts.outOfStock.length})</h4>
                                              <div className="space-y-2">
                                                  {intelligentAlerts.outOfStock.map(p => (
                                                      <div key={p.id} className="flex justify-between items-center p-3 bg-red-50 dark:bg-red-900/10 rounded-xl border border-red-100 dark:border-red-900/30">
                                                          <span className="text-sm font-bold text-red-700 dark:text-red-300 truncate max-w-[70%]">{p.name}</span>
                                                          <span className="text-xs font-black text-red-500">0 un.</span>
                                                      </div>
                                                  ))}
                                              </div>
                                          </div>
                                      )}

                                      {intelligentAlerts.lowStock.length > 0 && (
                                          <div>
                                              <h4 className="text-xs font-black text-orange-500 uppercase tracking-widest mb-2 sticky top-0 bg-white dark:bg-slate-900 py-1">Por Agotarse ({intelligentAlerts.lowStock.length})</h4>
                                              <div className="space-y-2">
                                                  {intelligentAlerts.lowStock.map(p => (
                                                      <div key={p.id} className="flex justify-between items-center p-3 bg-orange-50 dark:bg-orange-900/10 rounded-xl border border-orange-100 dark:border-orange-900/30">
                                                          <span className="text-sm font-bold text-orange-700 dark:text-orange-300 truncate max-w-[70%]">{p.name}</span>
                                                          <span className="text-xs font-black text-orange-500">{p.stock} un.</span>
                                                      </div>
                                                  ))}
                                              </div>
                                          </div>
                                      )}
                                  </div>
                              )}
                          </div>
                          
                          <div className="pt-4 mt-4 border-t border-gray-100 dark:border-slate-800 shrink-0">
                              <button onClick={() => { setShowAlertsModal(false); navigate('inventory'); }} className="w-full py-3 bg-indigo-600 text-white rounded-xl font-bold uppercase text-xs">Ir al Inventario</button>
                          </div>
                      </motion.div>
                  </div>
              )}
          </AnimatePresence>

          {/* BACKUP MODAL */}
          <AnimatePresence>
              {showBackupModal && (
                  <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setShowBackupModal(false)}>
                      <motion.div 
                          initial={{ scale: 0.9, opacity: 0 }} 
                          animate={{ scale: 1, opacity: 1 }} 
                          exit={{ scale: 0.9, opacity: 0 }}
                          className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl"
                          onClick={e => e.stopPropagation()}
                      >
                          <h3 className="text-lg font-black text-slate-800 dark:text-white uppercase mb-2">Copia de Seguridad</h3>
                          <p className="text-xs text-gray-500 mb-4">Cifraremos tus datos con la contraseña que elijas.</p>
                          
                          <div className="space-y-3">
                              <input 
                                  type="password" 
                                  value={backupPassword} 
                                  onChange={e => setBackupPassword(e.target.value)} 
                                  className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl border border-gray-100 dark:border-slate-700 outline-none text-sm font-bold"
                                  placeholder="Contraseña de cifrado"
                                  autoFocus
                              />
                              <button 
                                  onClick={handleCreateBackup} 
                                  disabled={isBackingUp}
                                  className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold uppercase text-xs shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2"
                              >
                                  {isBackingUp ? (
                                      <>
                                          <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                                          Procesando...
                                      </>
                                  ) : (
                                      <>
                                          <span className="material-icons text-sm">download</span>
                                          Descargar Respaldo
                                      </>
                                  )}
                              </button>
                          </div>
                      </motion.div>
                  </div>
              )}
          </AnimatePresence>

          {/* PETTY CASH MODAL */}
          <AnimatePresence>
              {showPettyCashModal && (
                  <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setShowPettyCashModal(false)}>
                      <motion.div 
                          initial={{ scale: 0.9, opacity: 0 }} 
                          animate={{ scale: 1, opacity: 1 }} 
                          exit={{ scale: 0.9, opacity: 0 }}
                          className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl"
                          onClick={e => e.stopPropagation()}
                      >
                          <div className="flex justify-between items-center mb-4">
                              <h3 className="text-lg font-black text-slate-800 dark:text-white uppercase">Gasto Rápido</h3>
                              <button onClick={() => setShowPettyCashModal(false)}><span className="material-icons text-gray-400">close</span></button>
                          </div>
                          
                          <div className="space-y-3">
                              <div className="bg-gray-50 dark:bg-slate-800 p-2 rounded-xl">
                                  <label className="text-[10px] font-bold text-gray-400 uppercase ml-2 mb-1 block">Monto ($)</label>
                                  <input 
                                      type="number" 
                                      value={pettyCashAmount} 
                                      onChange={e => setPettyCashAmount(e.target.value)} 
                                      className="w-full bg-transparent p-2 text-2xl font-black text-slate-800 dark:text-white outline-none"
                                      placeholder="0.00"
                                      autoFocus
                                  />
                              </div>
                              <input 
                                  value={pettyCashDesc} 
                                  onChange={e => setPettyCashDesc(e.target.value)} 
                                  className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl outline-none text-sm font-bold"
                                  placeholder="Descripción (Opcional)"
                              />
                              
                              <div 
                                  onClick={() => pettyCashInputRef.current?.click()}
                                  className={`w-full p-3 rounded-xl border-2 border-dashed flex items-center justify-center gap-2 cursor-pointer transition-all ${pettyCashImage ? 'border-emerald-500 bg-emerald-50 text-emerald-600' : 'border-gray-200 dark:border-slate-700 text-gray-400'}`}
                              >
                                  <span className="material-icons text-lg">{pettyCashImage ? 'check_circle' : 'add_a_photo'}</span>
                                  <span className="text-xs font-bold uppercase">{pettyCashImage ? 'Foto Lista' : 'Foto Comprobante'}</span>
                                  <input type="file" ref={pettyCashInputRef} onChange={handlePettyCashImage} accept="image/*" className="hidden" />
                              </div>

                              <button 
                                  onClick={handleSavePettyCash} 
                                  className="w-full bg-red-500 text-white py-3 rounded-xl font-bold uppercase text-xs shadow-lg active:scale-95 transition-all"
                              >
                                  Registrar Salida
                              </button>
                          </div>
                      </motion.div>
                  </div>
              )}
          </AnimatePresence>

          {/* X REPORT MODAL */}
          <AnimatePresence>
              {showXReportModal && (
                  <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setShowXReportModal(false)}>
                      <motion.div 
                          initial={{ scale: 0.9, opacity: 0 }} 
                          animate={{ scale: 1, opacity: 1 }} 
                          exit={{ scale: 0.9, opacity: 0 }}
                          className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl"
                          onClick={e => e.stopPropagation()}
                      >
                          <div className="flex justify-between items-center mb-6">
                              <h3 className="text-lg font-black text-slate-800 dark:text-white uppercase">Cierre X (Parcial)</h3>
                              <button onClick={() => setShowXReportModal(false)}><span className="material-icons text-gray-400">close</span></button>
                          </div>

                          {!xReportData ? (
                              <div className="text-center py-8 text-gray-400">
                                  <span className="material-icons text-4xl mb-2">lock</span>
                                  <p className="text-xs font-bold">Caja cerrada. Abra turno primero.</p>
                              </div>
                          ) : (
                              <div className="space-y-4">
                                  <div className="grid grid-cols-2 gap-3">
                                      <div className="bg-gray-50 dark:bg-slate-800 p-3 rounded-xl">
                                          <p className="text-[10px] font-bold text-gray-400 uppercase">Base Caja</p>
                                          <p className="font-bold text-slate-700 dark:text-white">{formatBs(xReportData.baseBs)}</p>
                                          <p className="font-bold text-slate-500 text-xs">{formatUsd(xReportData.baseUsd)}</p>
                                      </div>
                                      <div className="bg-emerald-50 dark:bg-emerald-900/20 p-3 rounded-xl">
                                          <p className="text-[10px] font-bold text-emerald-600 uppercase">Ventas Efec.</p>
                                          <p className="font-bold text-emerald-700 dark:text-emerald-400">{formatBs(xReportData.salesBs)}</p>
                                          <p className="font-bold text-emerald-600/70 text-xs">{formatUsd(xReportData.salesUsd)}</p>
                                      </div>
                                  </div>
                                  
                                  <div className="bg-red-50 dark:bg-red-900/20 p-3 rounded-xl flex justify-between items-center">
                                      <span className="text-xs font-bold text-red-500 uppercase">Gastos Turno</span>
                                      <span className="font-bold text-red-600">{formatBs(xReportData.expensesBs)}</span>
                                  </div>

                                  <div className="border-t border-gray-100 dark:border-slate-800 pt-4">
                                      <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest text-center mb-2">Dinero Esperado en Caja</p>
                                      <div className="bg-slate-800 text-white p-4 rounded-xl text-center">
                                          <p className="text-2xl font-black">{formatBs(xReportData.expectedBs)}</p>
                                          <p className="text-sm font-bold opacity-70">{formatUsd(xReportData.expectedUsd)}</p>
                                      </div>
                                  </div>
                              </div>
                          )}
                      </motion.div>
                  </div>
              )}
          </AnimatePresence>

          {/* CONVERTER MODAL */}
          <AnimatePresence>
              {showConverterModal && (
                  <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setShowConverterModal(false)}>
                      <motion.div 
                          initial={{ scale: 0.9, opacity: 0 }} 
                          animate={{ scale: 1, opacity: 1 }} 
                          exit={{ scale: 0.9, opacity: 0 }}
                          className="bg-white dark:bg-slate-900 w-full max-w-xs rounded-[2rem] p-6 shadow-2xl"
                          onClick={e => e.stopPropagation()}
                      >
                          <h3 className="text-lg font-black text-center text-slate-800 dark:text-white mb-6 uppercase">Conversor Rápido</h3>
                          <div className="space-y-4">
                              <div>
                                  <label className="text-[10px] font-bold text-gray-400 uppercase ml-1 block mb-1">Dólares ($)</label>
                                  <input type="number" value={usdAmount} onChange={e => handleUsdChange(e.target.value)} className="w-full bg-gray-100 dark:bg-slate-800 p-4 rounded-xl text-xl font-black text-emerald-600 outline-none" placeholder="0.00" autoFocus />
                              </div>
                              <div className="flex justify-center"><span className="material-icons text-gray-400">swap_vert</span></div>
                              <div>
                                  <label className="text-[10px] font-bold text-gray-400 uppercase ml-1 block mb-1">Bolívares (Bs)</label>
                                  <input type="number" value={vesAmount} onChange={e => handleVesChange(e.target.value)} className="w-full bg-gray-100 dark:bg-slate-800 p-4 rounded-xl text-xl font-black text-indigo-600 outline-none" placeholder="0.00" />
                              </div>
                          </div>
                          <p className="text-center text-xs text-gray-400 mt-6 font-medium">Tasa: {exchangeRate.toFixed(2)}</p>
                      </motion.div>
                  </div>
              )}
          </AnimatePresence>
      </motion.div>
    );
};

export default Dashboard;
