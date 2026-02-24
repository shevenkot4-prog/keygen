import React, { useEffect, useState } from 'react';
import { useStore } from './store';
import LoginScreen from './components/LoginScreen';
import Dock from './components/Dock';
import ModuleView from './components/ModuleView';
import QuickActionsOverlay from './components/QuickActionsOverlay';
import ConfirmationModal from './components/ConfirmationModal';
import CatalogModule from './components/CatalogModule'; 
import SplashScreen from './components/SplashScreen';
import ErrorBoundary from './components/ErrorBoundary'; // Import ErrorBoundary
import type { ViewName, CompanySettings } from './types';
import { AnimatePresence, motion } from 'framer-motion';
import { App as CapacitorApp } from '@capacitor/app'; 
import { StatusBar, Style } from '@capacitor/status-bar';

const MotionDiv = motion.div as any;

const ToastContainer = ({ toasts }: { toasts: any[] }) => (
    <div className="fixed top-safe-offset right-4 z-[9999] flex flex-col gap-2 pointer-events-none mt-12">
        <AnimatePresence>
            {toasts.map(t => (
                <MotionDiv 
                    key={t.id}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 20 }}
                    className={`p-4 rounded-xl shadow-xl flex items-center gap-3 min-w-[280px] pointer-events-auto ${t.type === 'ERROR' ? 'bg-red-500 text-white' : t.type === 'SUCCESS' ? 'bg-emerald-500 text-white' : 'bg-slate-800 text-white'}`}
                >
                    <span className="material-icons text-sm">{t.type === 'ERROR' ? 'error' : t.type === 'SUCCESS' ? 'check_circle' : 'info'}</span>
                    <span className="text-xs font-bold">{t.message}</span>
                </MotionDiv>
            ))}
        </AnimatePresence>
    </div>
);

interface BrandHeaderProps {
    settings: CompanySettings;
    onLogout: () => void;
    onToggleTheme: () => void;
    isDarkMode: boolean;
    exchangeRate: number;
    onEditRate: () => void;
    currentView: ViewName;
    onBack: () => void;
    onPrintConfig: () => void;
}

const BrandHeader: React.FC<BrandHeaderProps> = ({ settings, onLogout, onToggleTheme, isDarkMode, exchangeRate, onEditRate, currentView, onBack, onPrintConfig }) => (
    <div className="flex items-center justify-between px-4 pb-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-gray-100 dark:border-slate-800 sticky top-0 z-[60] flex-shrink-0 shadow-sm">
        <div className="flex items-center gap-3 w-1/3">
            {currentView !== 'dashboard' ? (
                <button 
                    onClick={onBack}
                    className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 text-slate-700 dark:white flex items-center justify-center shadow-sm border border-gray-200 dark:border-slate-700 active:scale-90 transition-all"
                >
                    <span className="material-icons">arrow_back</span>
                </button>
            ) : (
                <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white overflow-hidden shadow-sm flex-shrink-0 border border-white/10">
                    {settings.logo ? <img src={settings.logo} className="w-full h-full object-cover" alt="Logo" /> : <span className="material-icons text-lg">store</span>}
                </div>
            )}
            <div className="flex flex-col justify-center min-w-0">
                <h1 className="text-xs font-black text-gray-800 dark:text-white uppercase leading-none tracking-tight truncate">
                    {currentView !== 'dashboard' ? <span className="text-indigo-600 dark:text-indigo-400">{currentView.toUpperCase()}</span> : settings.name || 'NEXUS POS'}
                </h1>
            </div>
        </div>
        <div className="flex justify-center w-1/3">
            <button onClick={onEditRate} className="flex flex-col items-center justify-center bg-gray-100 dark:bg-slate-800 px-4 py-1 rounded-full border border-gray-200 dark:border-slate-700 shadow-sm active:scale-95 transition-all group">
                <span className="text-[8px] font-bold text-gray-400 uppercase tracking-widest leading-none mb-0.5 flex items-center gap-1">
                    Tasa BCV <span className="material-icons text-[8px] text-gray-300 group-hover:text-indigo-500 group-hover:animate-spin">sync</span>
                </span>
                <span className="text-xs font-black text-indigo-600 dark:text-indigo-400 leading-none">Bs. {exchangeRate.toFixed(2)}</span>
            </button>
        </div>
        <div className="flex items-center gap-2 w-1/3 justify-end">
            <button onClick={onToggleTheme} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-gray-300 flex items-center justify-center transition-colors"><span className="material-icons text-sm">{isDarkMode ? 'light_mode' : 'dark_mode'}</span></button>
            <button onClick={onLogout} className="w-8 h-8 rounded-full bg-red-50 dark:bg-red-900/30 text-red-500 flex items-center justify-center hover:bg-red-100 transition-colors"><span className="material-icons text-sm">power_settings_new</span></button>
        </div>
    </div>
);

const App: React.FC = () => {
  const { 
    currentUser, initialize, isLoading, toasts, showToast, setCurrentUser, confirmModal, promptModal, closeConfirm, closePrompt, exchangeRate, setExchangeRate, companySettings, products, transactions, users, auditLogs, isDockHidden, toggleDarkMode, vibrate, playSound, startCloudSync, placeRemoteOrder, fetchExchangeRate, requestNotificationPermission, isZenMode, isTrainingMode
  } = useStore();

  const [currentView, setCurrentView] = useState<ViewName>('dashboard');
  const [isPublicMode, setIsPublicMode] = useState(false);
  
  // Splash Screen State
  const [showSplash, setShowSplash] = useState(true);

  // Apply Dark Mode Effect & Native Status Bar Sync
  useEffect(() => {
    const isDark = !!companySettings?.darkMode;
    
    // 1. Web Theme
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }

    // 2. Native Android Status Bar Sync
    const syncNativeStatusBar = async () => {
        try {
            await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
            // Colors match index.html body bg: #0f172a (slate-900) for dark, #f8fafc (gray-50) for light
            await StatusBar.setBackgroundColor({ color: isDark ? '#0f172a' : '#f9fafb' }); 
        } catch (e) {
            // Ignore errors in non-native environments
        }
    };
    syncNativeStatusBar();

  }, [companySettings?.darkMode]);

  // --- ANDROID BACK BUTTON HANDLING ---
  useEffect(() => {
    const handleBackButton = async () => {
        // 0. Check custom handler (e.g. from POS)
        const { customBackHandler } = useStore.getState();
        if (customBackHandler) {
            const handled = customBackHandler();
            if (handled) return;
        }

        // 1. If modals are open, close them first
        if (confirmModal || promptModal) {
            closeConfirm();
            closePrompt();
            return;
        }

        // 2. If viewing a module, go back to dashboard
        if (currentView !== 'dashboard' && currentUser) {
            setCurrentView('dashboard');
            return;
        }

        // 3. If on dashboard or login, exit app (or minize)
        CapacitorApp.exitApp();
    };

    const listener = CapacitorApp.addListener('backButton', handleBackButton);

    return () => {
        listener.then(handler => handler.remove());
    };
  }, [currentView, confirmModal, promptModal, currentUser]);

  useEffect(() => {
    // Duration set to exactly 2000ms (2 seconds) for a snappy native feel
    const splashTimer = setTimeout(() => {
        setShowSplash(false);
    }, 2000);

    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'catalog' || params.get('view') === 'shop') {
        setIsPublicMode(true);
    }
    
    initialize().then(() => {
        const state = useStore.getState();
        if (state.companySettings?.apiConfig?.enabled) {
            state.startCloudSync();
        }
        if (typeof requestNotificationPermission === 'function') {
            requestNotificationPermission();
        }
    });

    return () => clearTimeout(splashTimer);
  }, []);

  const handleLogin = (user: any) => setCurrentUser(user);
  const handleLogout = () => { setCurrentUser(null); setCurrentView('dashboard'); };
  const handleBackToDashboard = () => setCurrentView('dashboard');

  // SHOW SPLASH SCREEN
  if (showSplash || (isLoading && !currentUser)) {
      return <SplashScreen logo={companySettings?.logo} companyName={companySettings?.name} />;
  }

  // MODO PÚBLICO
  if (isPublicMode) {
      const handlePublicOrder = async (orderData: any) => {
          await placeRemoteOrder({
              customerName: orderData.customerName || 'Cliente Web',
              customerPhone: orderData.customerPhone || 'N/A',
              items: orderData.items,
              total: orderData.total,
              notes: orderData.notes
          });
          showToast("¡Pedido Enviado! Te contactaremos pronto.", "SUCCESS");
      };

      return (
          <div className="h-screen w-full bg-white overflow-hidden">
              <CatalogModule 
                products={products} 
                companyName={companySettings?.name} 
                exchangeRate={exchangeRate} 
                showToast={showToast}
              />
              <div className="fixed bottom-4 right-4 z-50">
                  <button onClick={() => {
                      const name = prompt("Tu Nombre:");
                      if(name) handlePublicOrder({ customerName: name, total: 0, items: [] }); 
                  }} className="bg-emerald-600 text-white px-6 py-3 rounded-full shadow-lg font-bold">
                      Confirmar Pedido (Demo)
                  </button>
              </div>
              <ToastContainer toasts={toasts} />
          </div>
      );
  }

  // LOGIN SCREEN
  if (!currentUser) {
    return (
        <ErrorBoundary viewName="Login">
            <LoginScreen onLogin={handleLogin} users={users} showToast={showToast} />
            <ToastContainer toasts={toasts} />
        </ErrorBoundary>
    );
  }

  // MAIN APP
  return (
    <div className="h-screen w-full bg-slate-50 dark:bg-slate-955 overflow-hidden flex flex-col font-sans text-slate-900 dark:text-slate-100">
      <QuickActionsOverlay onChangeView={setCurrentView} />
      <ConfirmationModal confirmOptions={confirmModal} promptOptions={promptModal} onClose={() => { closeConfirm(); closePrompt(); }} />
      <ToastContainer toasts={toasts} />

      {/* TRAINING MODE BANNER */}
      <AnimatePresence>
          {isTrainingMode && (
              <motion.div 
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="bg-amber-500 text-white py-1 px-4 text-[10px] font-black uppercase tracking-[0.2em] text-center z-[100] shadow-md flex items-center justify-center gap-2"
              >
                  <span className="material-icons text-xs animate-pulse">school</span>
                  MODO ENTRENAMIENTO ACTIVO - LAS VENTAS NO SON REALES
                  <span className="material-icons text-xs animate-pulse">school</span>
              </motion.div>
          )}
      </AnimatePresence>

      {!isZenMode && currentView !== 'catalog' && (
          <BrandHeader 
            settings={companySettings!} 
            onLogout={handleLogout} 
            onToggleTheme={toggleDarkMode} 
            isDarkMode={!!companySettings?.darkMode} 
            exchangeRate={exchangeRate} 
            onEditRate={() => fetchExchangeRate()} // Connected sync action
            currentView={currentView} 
            onBack={handleBackToDashboard} 
            onPrintConfig={() => {}} 
          />
      )}

      <div className={`flex-1 overflow-hidden relative z-0 flex flex-col ${!isDockHidden && !isZenMode ? 'pb-32' : 'pb-0'}`}> 
        {/* WATERMARK FOR TRAINING MODE */}
        {isTrainingMode && (
            <div className="absolute inset-0 pointer-events-none z-[-1] flex items-center justify-center overflow-hidden opacity-[0.03] select-none">
                <p className="text-[20vw] font-black uppercase -rotate-45 whitespace-nowrap">PRUEBA</p>
            </div>
        )}
        
        <ModuleView viewName={currentView} onChangeView={setCurrentView} currentUser={currentUser} products={products} transactions={transactions} companySettings={companySettings!} users={users} auditLogs={auditLogs} exchangeRate={exchangeRate} showToast={showToast} />
      </div>

      {!isDockHidden && !isZenMode && <Dock currentView={currentView} onChangeView={setCurrentView} />}
    </div>
  );
};

export default App;