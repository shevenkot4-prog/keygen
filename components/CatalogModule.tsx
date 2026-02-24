
import React, { useState, useMemo, useEffect, useRef } from 'react';
import type { Product, ViewName, Transaction, ParkedOrder, KioskConfig, Customer } from '../types';
import { motion, AnimatePresence } from 'framer-motion';
import { useStore } from '../store';
import SupervisorModal from './SupervisorModal';
import { jsPDF } from 'jspdf';

interface CatalogModuleProps {
    currencyMode?: 'VES' | 'USD';
    exchangeRate?: number;
    products: Product[];
    transactions?: Transaction[];
    companyName?: string;
    slogan?: string;
    logo?: string;
    addToCartGlobal?: (p: Product, quantity?: number) => void;
    onChangeView?: (view: ViewName) => void;
    showToast?: (msg: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
}

type SortConfig = 'name_asc' | 'name_desc' | 'price_asc' | 'price_desc' | 'stock_asc' | 'stock_desc';
type StockFilter = 'ALL' | 'AVAILABLE' | 'LOW' | 'OUT';

interface ExtendedKioskConfig extends KioskConfig {
    categoryImages?: Record<string, string>;
}

const getCategoryIcon = (category: string) => {
    const lower = category.toLowerCase();
    if (lower.includes('tecno') || lower.includes('electr')) return 'devices';
    if (lower.includes('ropa') || lower.includes('moda')) return 'checkroom';
    if (lower.includes('hogar') || lower.includes('mueble')) return 'chair';
    if (lower.includes('ferret') || lower.includes('herram')) return 'construction';
    if (lower.includes('salud') || lower.includes('farmac')) return 'local_pharmacy';
    if (lower.includes('deport') || lower.includes('gym')) return 'fitness_center';
    if (lower.includes('juguet') || lower.includes('niñ')) return 'smart_toy';
    if (lower.includes('alimento') || lower.includes('comida') || lower.includes('viveres')) return 'shopping_basket';
    if (lower.includes('pan') || lower.includes('pasteler')) return 'bakery_dining';
    if (lower.includes('bebida') || lower.includes('licor')) return 'local_bar';
    if (lower.includes('cafe') || lower.includes('café')) return 'coffee';
    return 'category'; 
};

const CatalogModule: React.FC<CatalogModuleProps> = ({ 
    currencyMode = 'VES', 
    exchangeRate = 1, 
    products, 
    companyName = 'NEXUS ERP',
    slogan,
    logo,
    onChangeView,
    showToast
}) => {
    const store = useStore();
    const { 
        isKioskMode, setKioskMode, clearCart, parkedOrders, 
        activeCartId, playSound, removeItemFromCart, companySettings, currentUser,
        kioskAccessibilityMode, setKioskAccessibility, kioskLanguage, setKioskLanguage,
        addTransaction, switchCart, placeRemoteOrder, customers, addCustomer
    } = store;

    const [searchTerm, setSearchTerm] = useState('');
    const [kioskView, setKioskView] = useState<'LANDING' | 'ATTRACT' | 'ORDERING'>('LANDING');
    const [isLocked, setIsLocked] = useState(false);
    const [filterCategory, setFilterCategory] = useState<string>('');
    const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
    const [quantity, setQuantity] = useState(1);
    
    // --- KIOSK STATE ---
    const [manualQty, setManualQty] = useState<string>('');
    const [showCartDrawer, setShowCartDrawer] = useState(false); 

    // Kiosk Specific State
    const [showExitAuth, setShowExitAuth] = useState(false);
    const [showUnlockAuth, setShowUnlockAuth] = useState(false);
    const [orderConfirmed, setOrderConfirmed] = useState(false);
    const [showPaymentModal, setShowPaymentModal] = useState(false);
    const [generatedOrderNumber, setGeneratedOrderNumber] = useState('');
    
    // Payment Flow States
    const [checkoutStep, setCheckoutStep] = useState<'REVIEW' | 'UPSELL' | 'TIP' | 'METHOD' | 'QR' | 'DEVICE' | 'FEEDBACK' | 'CUSTOMER_INFO'>('REVIEW');
    const [deviceStatus, setDeviceStatus] = useState<'IDLE' | 'CONNECTING' | 'CONNECTED' | 'PROCESSING' | 'SUCCESS' | 'ERROR'>('IDLE');
    const [selectedMethod, setSelectedMethod] = useState<string>('');
    const [tipPercentage, setTipPercentage] = useState<number>(0);
    const [customerFeedback, setCustomerFeedback] = useState<'HAPPY' | 'NEUTRAL' | 'SAD' | null>(null);
    
    // Quote / Order Modal State
    const [showQuoteModal, setShowQuoteModal] = useState(false);
    const [quoteName, setQuoteName] = useState('');
    const [quotePhone, setQuotePhone] = useState('');
    const [quoteDocId, setQuoteDocId] = useState(''); // New for registration
    const [quoteZone, setQuoteZone] = useState(''); // Added Zone state
    const [quoteNote, setQuoteNote] = useState('');
    const [isRegisteringClient, setIsRegisteringClient] = useState(false); // Toggle registration
    const [showSuggestions, setShowSuggestions] = useState(false);

    // Customer Info for Pending Orders (Kiosk)
    const [custName, setCustName] = useState('');
    const [custPhone, setCustPhone] = useState('');

    // Kiosk Configuration Modal
    const [showConfigModal, setShowConfigModal] = useState(false);

    // Advanced Filters State
    const [sortConfig, setSortConfig] = useState<SortConfig>('name_asc');
    const [priceRange, setPriceRange] = useState({ min: '', max: '' });
    const [stockFilter, setStockFilter] = useState<StockFilter>('ALL');
    const [showOffersOnly, setShowOffersOnly] = useState(false);
    
    const [dietFilter, setDietFilter] = useState<string[]>([]);

    // Inactivity Timer
    const inactivityTimeoutRef = useRef<any>(null);
    const attractTimeoutRef = useRef<any>(null);
    const [showTimeoutWarning, setShowTimeoutWarning] = useState(false);
    const [timeoutCountdown, setTimeoutCountdown] = useState(10);

    // --- ISOLATE CATALOG CART ---
    useEffect(() => {
        if (!isKioskMode) {
            switchCart('CATALOG_QUOTE');
        }
        return () => {
            if (!isKioskMode) {
                switchCart('DEFAULT');
            }
        };
    }, [isKioskMode]);

    // --- CUSTOMER SEARCH FILTER ---
    const filteredCustomers = useMemo(() => {
        if (!quoteName || quoteName.length < 2) return [];
        return customers.filter(c => c.name.toLowerCase().includes(quoteName.toLowerCase())).slice(0, 5);
    }, [quoteName, customers]);

    // --- DERIVED STATE ---
    const activeOrder = parkedOrders[activeCartId] || { 
        id: 'DEFAULT', 
        name: 'Venta', 
        items: [], 
        updatedAt: Date.now(), 
        customer: null 
    } as ParkedOrder;
    
    const kioskCartItems = activeOrder.items;
    
    const kioskCartSubtotal = useMemo(() => kioskCartItems.reduce((acc, item) => acc + (item.price * item.quantity), 0), [kioskCartItems]);
    const tipAmount = useMemo(() => (kioskCartSubtotal * tipPercentage) / 100, [kioskCartSubtotal, tipPercentage]);
    const kioskCartTotal = kioskCartSubtotal + tipAmount;

    // --- INACTIVITY TIMER LOGIC ---
    const resetInactivityTimer = () => {
        if (!isKioskMode || isLocked) return;
        
        setShowTimeoutWarning(false);
        setTimeoutCountdown(10);
        
        if (inactivityTimeoutRef.current) clearTimeout(inactivityTimeoutRef.current);
        if (attractTimeoutRef.current) clearTimeout(attractTimeoutRef.current);
        
        if (kioskView === 'LANDING') {
             attractTimeoutRef.current = setTimeout(() => {
                 setKioskView('ATTRACT');
             }, 30000); 
        } else if (kioskView === 'ATTRACT') {
            // Loop
        } else {
            inactivityTimeoutRef.current = setTimeout(() => {
                setShowTimeoutWarning(true);
            }, 60000); 
        }
    };

    useEffect(() => {
        let interval: any;
        if (showTimeoutWarning) {
            interval = setInterval(() => {
                setTimeoutCountdown(prev => {
                    if (prev <= 1) {
                        handleSessionReset();
                        return 10;
                    }
                    return prev - 1;
                });
            }, 1000);
        }
        return () => clearInterval(interval);
    }, [showTimeoutWarning]);

    const handleSessionReset = () => {
        clearCart();
        setKioskView('LANDING');
        setShowPaymentModal(false);
        setSelectedProduct(null);
        setFilterCategory('');
        setManualQty('');
        setShowTimeoutWarning(false);
        setTipPercentage(0);
        setDietFilter([]);
        setShowCartDrawer(false);
        setQuoteName('');
        setQuotePhone('');
        
        const newSessionId = `KIOSK-${Date.now()}`;
        switchCart(newSessionId);
    };

    useEffect(() => {
        if (isKioskMode) {
            window.addEventListener('click', resetInactivityTimer);
            window.addEventListener('touchstart', resetInactivityTimer);
            resetInactivityTimer();
        }
        return () => {
            window.removeEventListener('click', resetInactivityTimer);
            window.removeEventListener('touchstart', resetInactivityTimer);
            if (inactivityTimeoutRef.current) clearTimeout(inactivityTimeoutRef.current);
            if (attractTimeoutRef.current) clearTimeout(attractTimeoutRef.current);
        };
    }, [isKioskMode, kioskView, isLocked]);

    const formatPrice = (priceInUsd: number) => {
        if (currencyMode === 'USD') return `$ ${(priceInUsd.toFixed(2))}`;
        return `Bs. ${(priceInUsd * exchangeRate).toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;
    };

    const categories = useMemo(() => {
        const rawCats = Array.from(new Set(products.map(p => p.department))).sort();
        if (isKioskMode) return rawCats;
        return ['Todos', ...rawCats];
    }, [products, isKioskMode]);

    useMemo(() => {
        if (!isKioskMode && !filterCategory) {
            setFilterCategory('Todos');
        }
    }, [isKioskMode, categories]);

    const filteredProducts = useMemo(() => {
        let result = products.filter(p => {
            const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                                p.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                p.description?.toLowerCase().includes(searchTerm.toLowerCase());
            const matchesCategory = filterCategory === 'Todos' || filterCategory === '' || p.department === filterCategory;
            const min = parseFloat(priceRange.min) || 0;
            const max = parseFloat(priceRange.max) || Infinity;
            const matchesPrice = p.price >= min && p.price <= max;
            let matchesStock = true;
            if (stockFilter === 'AVAILABLE') matchesStock = p.stock > 0;
            else if (stockFilter === 'LOW') matchesStock = p.stock > 0 && p.stock <= (p.minStock || 5);
            else if (stockFilter === 'OUT') matchesStock = p.stock <= 0;
            const matchesOffer = showOffersOnly ? p.isOffer : true;
            
            let matchesDiet = true;
            if (dietFilter.length > 0) {
                const tags = p.dietaryTags || []; 
                matchesDiet = dietFilter.every(tag => tags.includes(tag as any));
            }

            return matchesSearch && matchesCategory && matchesPrice && matchesStock && matchesOffer && matchesDiet;
        });

        return result.sort((a, b) => {
            switch (sortConfig) {
                case 'name_asc': return a.name.localeCompare(b.name);
                case 'name_desc': return b.name.localeCompare(a.name);
                case 'price_asc': return a.price - b.price;
                case 'price_desc': return b.price - a.price;
                case 'stock_asc': return a.stock - b.stock;
                case 'stock_desc': return b.stock - a.stock;
                default: return 0;
            }
        });
    }, [products, filterCategory, searchTerm, sortConfig, priceRange, stockFilter, showOffersOnly, dietFilter]);

    // --- ACTIONS ---
    const openProductDetail = (product: Product) => {
        setSelectedProduct(product);
        setQuantity(1);
        setManualQty('');
    };

    const handleSell = (product: Product | null, qty: number = 1) => {
        if (!product) return;
        if (product.stock <= 0 && stockFilter !== 'ALL') {
            if (showToast) showToast("Producto agotado", "ERROR");
            return;
        }
        
        store.addToCart(product, qty);
        
        if (showToast) showToast(`Agregado: ${product.name}`, "SUCCESS");
        playSound('BEEP');
        
        if (selectedProduct?.id === product.id) {
            setSelectedProduct(null);
        }
    };

    const handleStartCheckout = () => {
        setShowCartDrawer(false);
        setShowPaymentModal(true);
        setCheckoutStep('REVIEW'); // Start with review
    };

    const finalizeOrder = () => {
        handleSessionReset();
    };

    // --- ADMIN QUOTE LOGIC ---
    const handleOpenQuoteModal = () => {
        if (activeOrder.items.length === 0) {
            if(showToast) showToast("El carrito está vacío", "ERROR");
            return;
        }
        setQuoteName('');
        setQuotePhone('');
        setQuoteDocId('');
        setQuoteZone(''); // Reset Zone
        setQuoteNote('');
        setIsRegisteringClient(false);
        setShowSuggestions(false);
        setShowQuoteModal(true);
    };

    const handleSelectCustomer = (customer: Customer) => {
        setQuoteName(customer.name);
        setQuotePhone(customer.phone || '');
        setQuoteDocId(customer.docId || '');
        // Optional: Pre-fill zone if customer already has one
        // setQuoteZone(customer.zone || ''); 
        setIsRegisteringClient(false);
        setShowSuggestions(false);
    };

    const handleGenerateQuotePDF = async () => {
        if (!quoteName) {
            if(showToast) showToast("Nombre del cliente requerido", "ERROR");
            return;
        }

        // 1. Generate PDF
        try {
            const doc = new jsPDF();
            const items = activeOrder.items || [];
            const totalUSD = items.reduce((sum, i) => sum + (i.price * i.quantity), 0);
            const totalBS = totalUSD * exchangeRate;
            
            // Header
            doc.setFillColor(30, 41, 59);
            doc.rect(0, 0, 210, 40, 'F');
            doc.setFontSize(22); doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold");
            doc.text(companyName || "COTIZACIÓN", 15, 20);
            doc.setFontSize(10); doc.setFont("helvetica", "normal");
            doc.text(`Fecha: ${new Date().toLocaleDateString()}`, 15, 28);
            doc.text(`RIF: ${companySettings?.rif || ''}`, 15, 33);

            doc.setFontSize(14); doc.text("COTIZACIÓN", 195, 20, {align: 'right'});
            
            // Client Info
            doc.setTextColor(0, 0, 0);
            doc.text(`Cliente: ${quoteName}`, 15, 50);
            if (quoteDocId) doc.text(`CI/RIF: ${quoteDocId}`, 15, 56);
            if (quotePhone) doc.text(`Teléfono: ${quotePhone}`, 15, 62);

            // Table Header
            let y = 75;
            doc.setFillColor(240, 240, 240);
            doc.rect(15, y, 180, 8, 'F');
            doc.setFont("helvetica", "bold"); doc.setFontSize(9);
            doc.text("Cant", 17, y+5);
            doc.text("Descripción", 35, y+5);
            doc.text("Precio Unit ($)", 140, y+5, {align: 'right'});
            doc.text("Total ($)", 190, y+5, {align: 'right'});
            y += 10;

            // Items
            doc.setFont("helvetica", "normal");
            items.forEach(item => {
                doc.text(item.quantity.toString(), 17, y);
                doc.text(item.name.substring(0, 45), 35, y);
                doc.text(item.price.toFixed(2), 140, y, {align: 'right'});
                doc.text((item.price * item.quantity).toFixed(2), 190, y, {align: 'right'});
                y += 7;
            });

            // Totals
            y += 5;
            doc.line(15, y, 195, y);
            y += 10;
            doc.setFont("helvetica", "bold");
            doc.text(`TOTAL USD: $${totalUSD.toFixed(2)}`, 190, y, {align: 'right'});
            y += 6;
            doc.text(`TOTAL BS: Bs. ${totalBS.toLocaleString('es-VE', {minimumFractionDigits: 2})}`, 190, y, {align: 'right'});
            
            y += 10;
            doc.setFontSize(8); doc.setTextColor(100, 100, 100);
            doc.text(`Tasa de Cambio: Bs. ${exchangeRate.toFixed(2)}`, 15, y);
            doc.text("Válido por 5 días. Precios sujetos a cambio sin previo aviso.", 15, y+5);

            doc.save(`Cotizacion_${quoteName.replace(/\s/g, '_')}.pdf`);
            
            // 2. Save as Pending Order marked as Quote
            await placeRemoteOrder({
                customerName: quoteName,
                customerPhone: quotePhone || '',
                items: items,
                total: totalBS,
                notes: `[COTIZACION] ${quoteNote || 'Generada desde Catálogo'}`
            });

            clearCart();
            setShowQuoteModal(false);
            if(showToast) showToast("Cotización guardada y descargada", "SUCCESS");
            playSound('SUCCESS');

        } catch (e) {
            console.error("Error generating quote", e);
            if(showToast) showToast("Error al generar PDF", "ERROR");
        }
    };

    const handleSubmitQuote = async () => {
        if (!quoteName) {
            if(showToast) showToast("Nombre del cliente requerido", "ERROR");
            return;
        }

        // Register new customer if flagged
        if (isRegisteringClient) {
            if (!quoteDocId) {
                if(showToast) showToast("La Cédula/RIF es obligatoria para registrar", "ERROR");
                return;
            }
            try {
                await addCustomer({
                    id: Date.now(),
                    name: quoteName,
                    docId: quoteDocId,
                    phone: quotePhone,
                    address: '',
                    zone: quoteZone, // Save Zone
                    totalSpent: 0,
                    currentDebt: 0
                });
                if(showToast) showToast("Cliente registrado automáticamente", "SUCCESS");
            } catch (e) {
                console.error("Error creating customer", e);
            }
        }

        const items = activeOrder.items || [];
        const totalAmount = items.reduce((sum, i) => sum + (i.price * i.quantity), 0);

        await placeRemoteOrder({
            customerName: quoteName,
            customerPhone: quotePhone || '',
            items: items,
            total: totalAmount * exchangeRate, 
            notes: quoteNote || 'Pedido desde Catálogo'
        });

        clearCart();
        setShowQuoteModal(false);
        if(showToast) showToast("Pedido enviado a Caja (Pendientes)", "SUCCESS");
        playSound('SUCCESS');
    };

    // --- KIOSK ORDER LOGIC ---
    const handleSendPendingOrder = async () => {
        if (!custName) {
            if(showToast) showToast("El nombre es obligatorio", "ERROR");
            return;
        }

        await placeRemoteOrder({
            customerName: custName,
            customerPhone: custPhone || 'N/A',
            items: kioskCartItems,
            total: kioskCartTotal * exchangeRate,
            notes: 'Pedido desde Kiosco/Catálogo'
        });

        // Set generated number for display
        setGeneratedOrderNumber(`ORD-${Date.now().toString().slice(-4)}`);
        setOrderConfirmed(true);
        setShowPaymentModal(false);
        
        setTimeout(() => {
            setOrderConfirmed(false);
            finalizeOrder();
        }, 5000);
    };

    const handlePlaceOrder = async (method: string) => {
        const orderNum = `K-${Math.floor(Math.random() * 900) + 100}`;
        setGeneratedOrderNumber(orderNum);

        // If paying at counter, we create a Pending Order (WebOrder) instead of parking
        if (method === 'COUNTER') {
            if (!custName) {
                setCheckoutStep('CUSTOMER_INFO');
                return;
            }
            await placeRemoteOrder({
                customerName: custName || 'Cliente Kiosco',
                customerPhone: custPhone,
                items: kioskCartItems,
                total: kioskCartTotal * exchangeRate,
                notes: `Pago en Mostrador - Ref: ${orderNum}`
            });
        } else {
            // Digital/Card payment is marked as completed
            const newTx: Transaction = {
                id: Date.now().toString(),
                correlative: orderNum,
                date: new Date().toISOString(),
                customer: null,
                items: kioskCartItems,
                subtotal: kioskCartSubtotal,
                tax: 0,
                igtf: 0,
                discount: 0,
                total: kioskCartTotal,
                payments: [{ type: method === 'QR' ? 'PAGO_MOVIL' : 'PUNTO_VENTA', amount: kioskCartTotal * exchangeRate }],
                status: 'COMPLETED',
                type: 'FACTURA',
                exchangeRateSnapshot: exchangeRate,
                sellerId: currentUser?.id || 0,
                shiftId: 'KIOSK',
                kioskFeedback: customerFeedback || undefined
            };
            await addTransaction(newTx);
        }
        
        setOrderConfirmed(true);
        setShowPaymentModal(false);
        
        // Show success screen for 5 seconds then reset
        setTimeout(() => {
            setOrderConfirmed(false);
            finalizeOrder();
        }, 5000);
    };

    const initiatePayment = (method: string) => {
        setSelectedMethod(method);
        
        if (method === 'COUNTER') {
            setCheckoutStep('CUSTOMER_INFO');
        } else if (method === 'QR') {
            setCheckoutStep('QR');
        } else {
            setCheckoutStep('DEVICE');
            setDeviceStatus('CONNECTING');
            setTimeout(() => setDeviceStatus('CONNECTED'), 1500);
            setTimeout(() => setDeviceStatus('PROCESSING'), 3000);
            setTimeout(() => {
                setDeviceStatus('SUCCESS');
                handlePlaceOrder(method);
            }, 5000);
        }
    };

    const ConfigModal = showConfigModal ? (
        <div className="fixed inset-0 z-[500] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 w-full max-w-2xl h-[80vh] rounded-3xl flex flex-col overflow-hidden shadow-2xl">
                <div className="p-4 border-b border-gray-100 dark:border-slate-800 flex justify-between items-center">
                    <h3 className="font-bold text-lg dark:text-white">Configuración Kiosco</h3>
                    <button onClick={() => setShowConfigModal(false)}><span className="material-icons">close</span></button>
                </div>
                <div className="flex-1 p-6 overflow-y-auto">
                    <p className="text-gray-500">Configuración de apariencia y productos...</p>
                </div>
            </div>
        </div>
    ) : null;

    // --- ADMIN / CATALOG MODE ---
    if (!isKioskMode) {
        return (
            <div className="h-full flex flex-col animate-fade-in-up relative bg-gray-50/50 dark:bg-slate-950">
                <div className="flex-1 overflow-y-auto custom-scrollbar pb-32">
                   {/* Header Section */}
                   <div className="bg-white dark:bg-slate-900 rounded-b-[3rem] shadow-sm mb-6 pt-8 pb-8 px-6 flex flex-col items-center text-center relative overflow-hidden">
                        <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-indigo-500 to-purple-600"></div>
                        <button onClick={() => onChangeView && onChangeView('dashboard')} className="absolute top-4 left-4 z-20 w-10 h-10 rounded-full bg-white/20 backdrop-blur-md border border-white/30 text-gray-700 dark:text-white flex items-center justify-center shadow-lg active:scale-90 transition-all hover:bg-white/40"><span className="material-icons">arrow_back</span></button>
                        
                        <div className="relative mb-4 group">
                            <div className="w-28 h-28 rounded-full bg-slate-800/10 dark:bg-white/5 backdrop-blur-md flex items-center justify-center mx-auto border-4 border-white dark:border-slate-700 shadow-xl overflow-hidden relative z-10 transition-transform duration-700 hover:scale-105">
                                {logo ? (
                                    <img src={logo} alt="Company Logo" className="w-full h-full object-cover" />
                                ) : (
                                    <span className="material-icons text-5xl text-indigo-300">storefront</span>
                                )}
                            </div>
                        </div>
                        
                        <h1 className="text-2xl font-black text-gray-800 dark:text-white uppercase tracking-tight mb-1">{companyName}</h1>
                        <div className="mt-6 flex gap-2 w-full max-w-md relative z-10"><div className="bg-gray-100 dark:bg-slate-800 rounded-2xl flex-1 flex items-center shadow-inner border border-gray-200 dark:border-slate-700"><span className="material-icons text-gray-400 ml-3">search</span><input className="w-full bg-transparent outline-none px-2 py-3 text-sm font-bold text-gray-700 dark:text-white placeholder-gray-400" placeholder="Buscar productos..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} /></div></div>
                        <div className="flex gap-2 mt-4"><button onClick={() => { setKioskMode(true); setKioskView('LANDING'); }} className="px-6 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold uppercase tracking-widest flex items-center gap-2 hover:bg-indigo-700 transition-all shadow-lg"><span className="material-icons text-sm">touch_app</span> Activar Autoservicio</button></div>
                   </div>
                   
                   {/* Product Grid */}
                   <div className="px-4 pb-6">
                        <div className="grid gap-4 grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4">
                            {filteredProducts.map(product => {
                                const retailUsd = product.price;
                                const retailBs = retailUsd * exchangeRate;
                                const isLowStock = product.stock > 0 && product.stock <= (product.minStock || 5);
                                const isOut = product.stock <= 0;
    
                                return (
                                    <div key={product.id} onClick={() => openProductDetail(product)} className="bg-white dark:bg-slate-900 rounded-[1.5rem] shadow-sm border border-gray-100 dark:border-slate-800 hover:shadow-xl transition-all flex flex-col relative overflow-hidden group cursor-pointer h-full">
                                        <div className="h-48 bg-white dark:bg-slate-800 relative p-4 flex items-center justify-center rounded-t-[1.5rem]">
                                            {product.image ? (
                                                <img src={product.image} className="w-full h-full object-contain hover:scale-105 transition-transform duration-500" alt={product.name} />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center text-gray-300 dark:text-gray-600"><span className="material-icons text-6xl opacity-50">{getCategoryIcon(product.department)}</span></div>
                                            )}
                                            <div className={`absolute top-2 right-2 px-2 py-1 rounded-lg text-[9px] font-black uppercase flex items-center gap-1 shadow-sm ${isOut ? 'bg-red-500 text-white' : isLowStock ? 'bg-orange-500 text-white' : 'bg-emerald-500 text-white'}`}>
                                                <span className="material-icons text-[10px]">{isOut ? 'block' : isLowStock ? 'warning' : 'check_circle'}</span>
                                                {isOut ? 'Agotado' : `Stock: ${product.stock}`}
                                            </div>
                                            
                                            {/* QUICK ADD BUTTON */}
                                            <button 
                                                onClick={(e) => { e.stopPropagation(); handleSell(product, 1); }} 
                                                className="absolute bottom-2 right-2 w-10 h-10 bg-indigo-600 text-white rounded-full flex items-center justify-center shadow-lg hover:scale-110 active:scale-95 transition-all z-20"
                                            >
                                                <span className="material-icons">add</span>
                                            </button>
                                        </div>
    
                                        <div className="p-4 flex-1 flex flex-col gap-3 bg-gray-50/50 dark:bg-slate-900 border-t border-gray-100 dark:border-slate-800">
                                            <h3 className="text-gray-800 dark:text-white font-black text-sm leading-tight uppercase tracking-tight line-clamp-2 h-9">{product.name}</h3>
                                            
                                            <div className="bg-white dark:bg-slate-800 rounded-xl p-2 border border-gray-100 dark:border-slate-700 shadow-sm">
                                                <div className="flex justify-between items-center mb-1">
                                                    <span className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Detal</span>
                                                    <div className="text-right">
                                                        <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 block leading-none">${retailUsd.toFixed(2)}</span>
                                                        <span className="text-[9px] font-bold text-gray-400">Bs. {retailBs.toLocaleString('es-VE', {minimumFractionDigits: 2})}</span>
                                                    </div>
                                                </div>
                                            </div>
    
                                            <div className="mt-auto flex justify-between items-center pt-1">
                                                <span className="text-[9px] font-mono text-gray-400 truncate max-w-[80px]" title={product.sku}>{product.sku}</span>
                                                <button className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase hover:underline">Ver Detalle</button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                   </div>
                </div>
                
                {/* Floating "Send to Quote" Button */}
                {activeOrder.items.length > 0 && (
                    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-2 pointer-events-none">
                        <motion.button 
                            initial={{ scale: 0 }}
                            animate={{ scale: 1 }}
                            onClick={handleOpenQuoteModal}
                            className="pointer-events-auto bg-indigo-600 text-white pl-6 pr-8 py-4 rounded-full shadow-2xl flex items-center gap-4 hover:bg-indigo-700 active:scale-95 transition-all group"
                        >
                            <div className="relative">
                                <span className="material-icons text-2xl">assignment_add</span>
                                <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] font-black w-5 h-5 flex items-center justify-center rounded-full border-2 border-indigo-600">
                                    {activeOrder.items.reduce((a, b) => a + b.quantity, 0)}
                                </span>
                            </div>
                            <div className="text-left leading-none">
                                <span className="block text-[10px] uppercase font-bold text-indigo-200 mb-0.5">Enviar a</span>
                                <span className="block text-sm font-black">Cotización / Pedido</span>
                            </div>
                        </motion.button>
                        
                        <motion.button
                            initial={{ scale: 0 }}
                            animate={{ scale: 1 }}
                            onClick={clearCart}
                            className="pointer-events-auto w-10 h-10 bg-red-500 text-white rounded-full shadow-lg flex items-center justify-center hover:bg-red-600 active:scale-95"
                            title="Limpiar Carrito"
                        >
                            <span className="material-icons text-sm">delete</span>
                        </motion.button>
                    </div>
                )}

                {/* Detail Modal */}
                <AnimatePresence>
                    {selectedProduct && (
                        <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
                            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden flex flex-col md:flex-row h-[80vh] md:h-auto">
                                {/* Left: Large Image */}
                                <div className="w-full md:w-1/2 bg-gray-100 dark:bg-slate-800 flex items-center justify-center relative p-8">
                                    {selectedProduct.image ? (
                                        <img src={selectedProduct.image} className="w-full h-full object-contain max-h-[400px]" alt={selectedProduct.name} />
                                    ) : (
                                        <span className="material-icons text-[120px] text-gray-300 dark:text-slate-600">{getCategoryIcon(selectedProduct.department)}</span>
                                    )}
                                    <button onClick={() => setSelectedProduct(null)} className="absolute top-4 left-4 md:hidden w-10 h-10 bg-black/20 rounded-full text-white flex items-center justify-center"><span className="material-icons">arrow_back</span></button>
                                </div>

                                {/* Right: Details */}
                                <div className="w-full md:w-1/2 flex flex-col h-full">
                                    <div className="p-6 flex-1 overflow-y-auto custom-scrollbar">
                                        <div className="flex justify-between items-start mb-4">
                                            <div>
                                                <span className="text-xs font-bold text-indigo-500 uppercase tracking-widest bg-indigo-50 dark:bg-indigo-900/30 px-2 py-1 rounded">{selectedProduct.department}</span>
                                                <h2 className="text-3xl font-black text-slate-800 dark:text-white mt-2 leading-tight">{selectedProduct.name}</h2>
                                                <p className="text-sm font-mono text-gray-400 mt-1">SKU: {selectedProduct.sku}</p>
                                            </div>
                                            <button onClick={() => setSelectedProduct(null)} className="hidden md:flex w-10 h-10 rounded-full bg-gray-100 dark:bg-slate-800 items-center justify-center text-gray-500 hover:bg-gray-200"><span className="material-icons">close</span></button>
                                        </div>

                                        <div className="bg-gray-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-gray-100 dark:border-slate-700 mb-6">
                                            <div className="flex justify-between items-end">
                                                <div>
                                                    <p className="text-xs text-gray-500 font-bold uppercase mb-1">Precio Unitario</p>
                                                    <p className="text-4xl font-black text-indigo-600 dark:text-indigo-400">${selectedProduct.price.toFixed(2)}</p>
                                                </div>
                                                <div className="text-right">
                                                    <p className="text-xs text-gray-500 font-bold uppercase mb-1">En Bolívares</p>
                                                    <p className="text-xl font-bold text-slate-700 dark:text-slate-300">Bs. {(selectedProduct.price * exchangeRate).toLocaleString('es-VE', {minimumFractionDigits: 2})}</p>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="prose dark:prose-invert">
                                            <h4 className="text-sm font-bold text-gray-400 uppercase tracking-widest mb-2">Descripción</h4>
                                            <p className="text-gray-600 dark:text-gray-300 text-sm leading-relaxed">
                                                {selectedProduct.description || 'Sin descripción detallada disponible para este producto.'}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="p-6 border-t border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900">
                                        <button 
                                            onClick={() => { handleSell(selectedProduct); setSelectedProduct(null); }} 
                                            className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase text-sm shadow-xl shadow-indigo-200/50 hover:bg-indigo-700 active:scale-95 transition-all flex items-center justify-center gap-3"
                                        >
                                            <span className="material-icons">add_shopping_cart</span>
                                            Agregar a Cotización
                                        </button>
                                    </div>
                                </div>
                            </motion.div>
                        </div>
                    )}
                </AnimatePresence>

                {/* QUOTE CONFIRMATION MODAL */}
                <AnimatePresence>
                    {showQuoteModal && (
                        <div className="fixed inset-0 z-[200] bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm">
                            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-3xl p-6 shadow-2xl overflow-hidden">
                                <h3 className="text-xl font-black text-slate-800 dark:text-white mb-4 uppercase">Confirmar Pedido</h3>
                                <div className="space-y-4">
                                    <div className="relative">
                                        <label className="text-[10px] font-bold text-gray-400 uppercase ml-1 block mb-1">Nombre Cliente</label>
                                        <input 
                                            value={quoteName} 
                                            onChange={e => {
                                                setQuoteName(e.target.value);
                                                setShowSuggestions(true);
                                                setIsRegisteringClient(false); // Reset register mode on type
                                            }}
                                            placeholder="Nombre del Cliente..." 
                                            className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl font-bold text-sm outline-none border border-transparent focus:border-indigo-500" 
                                            autoFocus
                                        />
                                        {/* Suggestions Dropdown */}
                                        {showSuggestions && filteredCustomers.length > 0 && (
                                            <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-slate-800 rounded-xl shadow-lg border border-gray-100 dark:border-slate-700 z-50 max-h-40 overflow-y-auto">
                                                {filteredCustomers.map(c => (
                                                    <button 
                                                        key={c.id} 
                                                        onClick={() => handleSelectCustomer(c)}
                                                        className="w-full text-left p-3 hover:bg-gray-50 dark:hover:bg-slate-700 text-sm font-bold flex justify-between items-center"
                                                    >
                                                        <span>{c.name}</span>
                                                        <span className="text-[10px] text-gray-400">{c.docId}</span>
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                        {/* Create New Client Option */}
                                        {showSuggestions && quoteName.length > 2 && filteredCustomers.length === 0 && (
                                            <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-slate-800 rounded-xl shadow-lg border border-gray-100 dark:border-slate-700 z-50 p-2">
                                                <button 
                                                    onClick={() => { setIsRegisteringClient(true); setShowSuggestions(false); }}
                                                    className="w-full bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 p-2 rounded-lg text-xs font-bold uppercase flex items-center justify-center gap-2"
                                                >
                                                    <span className="material-icons text-sm">person_add</span>
                                                    Registrar como Nuevo
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {/* Additional Registration Field */}
                                    <AnimatePresence>
                                        {isRegisteringClient && (
                                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} className="overflow-hidden">
                                                <div className="bg-indigo-50 dark:bg-indigo-900/10 p-3 rounded-xl border border-indigo-100 dark:border-indigo-900 mb-3">
                                                    <p className="text-[10px] font-black text-indigo-500 uppercase mb-2">Datos para Nuevo Cliente</p>
                                                    <div className="space-y-2">
                                                        <input 
                                                            value={quoteDocId} 
                                                            onChange={e => setQuoteDocId(e.target.value)} 
                                                            placeholder="Cédula / RIF (Requerido)" 
                                                            className="w-full bg-white dark:bg-slate-900 p-2 rounded-lg text-xs font-bold outline-none border border-indigo-200 dark:border-indigo-800" 
                                                        />
                                                        <input 
                                                            value={quoteZone} 
                                                            onChange={e => setQuoteZone(e.target.value)} 
                                                            placeholder="Zona (Opcional)" 
                                                            className="w-full bg-white dark:bg-slate-900 p-2 rounded-lg text-xs font-bold outline-none border border-indigo-200 dark:border-indigo-800" 
                                                        />
                                                    </div>
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>

                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400 uppercase ml-1 block mb-1">Teléfono (Opcional)</label>
                                        <input 
                                            value={quotePhone} 
                                            onChange={e => setQuotePhone(e.target.value)} 
                                            placeholder="Ej: 0414-1234567" 
                                            className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl font-bold text-sm outline-none border border-transparent focus:border-indigo-500" 
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400 uppercase ml-1 block mb-1">Nota</label>
                                        <input 
                                            value={quoteNote} 
                                            onChange={e => setQuoteNote(e.target.value)} 
                                            placeholder="Detalles adicionales..." 
                                            className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl font-bold text-sm outline-none border border-transparent focus:border-indigo-500" 
                                        />
                                    </div>
                                    
                                    <div className="bg-slate-50 dark:bg-slate-800 p-3 rounded-xl text-center border border-gray-100 dark:border-slate-700">
                                        <p className="text-xs text-gray-500 font-bold uppercase mb-1">Total Estimado</p>
                                        <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
                                            $ {activeOrder.items.reduce((sum, i) => sum + (i.price * i.quantity), 0).toFixed(2)}
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-2 gap-3 pt-2">
                                        <button 
                                            onClick={handleGenerateQuotePDF} 
                                            className="bg-white dark:bg-slate-800 text-indigo-600 border border-indigo-100 dark:border-slate-700 py-3 rounded-xl font-bold uppercase text-xs hover:bg-indigo-50 transition-all flex items-center justify-center gap-1"
                                        >
                                            <span className="material-icons text-sm">print</span> Factura en Espera
                                        </button>
                                        <button 
                                            onClick={handleSubmitQuote} 
                                            className="bg-indigo-600 text-white py-3 rounded-xl font-bold uppercase text-xs shadow-lg active:scale-95 transition-all flex items-center justify-center gap-1"
                                        >
                                            <span>Enviar Pedido</span>
                                            {isRegisteringClient && <span className="material-icons text-xs">person_add</span>}
                                        </button>
                                    </div>
                                    <button onClick={() => setShowQuoteModal(false)} className="w-full py-2 text-gray-400 font-bold uppercase text-xs hover:text-gray-600">Cancelar</button>
                                </div>
                            </motion.div>
                        </div>
                    )}
                </AnimatePresence>
            </div>
        );
    }

    // --- KIOSK / SELF-SERVICE MODE ---
    if (isKioskMode) {
        if (isLocked) {
            return (
                <div className="h-[100dvh] w-full bg-slate-950 flex flex-col items-center justify-center relative overflow-hidden select-none">
                    {showUnlockAuth && ( <SupervisorModal permission='SETTINGS_MANAGE' actionTitle='Habilitar Kiosco' onSuccess={() => { setIsLocked(false); setShowUnlockAuth(false); if(showToast) showToast("Servicio Habilitado", "SUCCESS"); }} onClose={() => setShowUnlockAuth(false)} /> )}
                    <div className="absolute inset-0 z-0 opacity-20 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-red-900 via-slate-900 to-black animate-pulse"></div>
                    <div className="z-10 flex flex-col items-center gap-8 p-8 text-center max-w-xl">
                        <div className="w-40 h-40 rounded-full border-4 border-red-500/30 flex items-center justify-center bg-red-900/10 shadow-[0_0_60px_rgba(239,68,68,0.2)] animate-bounce-gentle"><span className="material-icons text-7xl text-red-500">lock</span></div>
                        <div className="space-y-4"><h1 className="text-4xl md:text-6xl font-black text-white uppercase tracking-tight">Kiosco Cerrado</h1><p className="text-xl text-slate-400 font-medium">Esta terminal se encuentra fuera de servicio temporalmente.</p><p className="text-sm text-slate-500 font-bold uppercase tracking-widest mt-8">Por favor, diríjase a la caja principal.</p></div>
                        <button onClick={() => setShowUnlockAuth(true)} className="mt-12 px-8 py-3 rounded-full border border-slate-700 text-slate-500 text-xs font-bold uppercase hover:bg-slate-800 hover:text-white transition-all flex items-center gap-2"><span className="material-icons text-sm">admin_panel_settings</span> Habilitar Servicio</button>
                    </div>
                </div>
            );
        }

        const kConfig = (companySettings?.kioskConfig || {}) as ExtendedKioskConfig;
        const landingLogo = kConfig.landingLogo || logo;
        const landingSlogan = kConfig.landingSlogan || slogan || '¡La mejor experiencia!';
        const landingBg = kConfig.landingBackground || ''; 
        const landingVideo = kConfig.landingVideo || '';
        
        // SCREEN SAVER / ATTRACT LOOP
        if (kioskView === 'ATTRACT') {
            return (
                <div className="h-[100dvh] w-full bg-black relative overflow-hidden cursor-pointer" onClick={() => { setKioskView('LANDING'); playSound('CLICK'); }}>
                    {landingVideo ? (
                        <video src={landingVideo} autoPlay loop muted playsInline className="w-full h-full object-cover" />
                    ) : (
                        <div className="w-full h-full flex items-center justify-center bg-slate-900">
                            {landingBg ? <img src={landingBg} className="w-full h-full object-cover opacity-80" /> : <h1 className="text-6xl font-black text-white animate-pulse">TOCA PARA PEDIR</h1>}
                        </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40 flex flex-col items-center justify-end pb-24">
                        <motion.div animate={{ scale: [1, 1.1, 1] }} transition={{ repeat: Infinity, duration: 2 }} className="text-center">
                            <h1 className="text-5xl md:text-8xl font-black text-white uppercase drop-shadow-lg mb-4">{companyName}</h1>
                            <p className="text-2xl text-white/80 font-medium uppercase tracking-widest bg-black/30 px-6 py-2 rounded-full backdrop-blur-md">Toca la pantalla para ordenar</p>
                        </motion.div>
                    </div>
                </div>
            );
        }

        // LANDING PAGE
        if (kioskView === 'LANDING') {
            return (
                <div className="h-[100dvh] w-full bg-slate-900 relative overflow-hidden flex flex-col items-center justify-center font-sans cursor-pointer select-none" onClick={() => { setKioskView('ORDERING'); playSound('CLICK'); }}>
                    <div className="absolute inset-0 z-0">
                        {landingVideo ? <video src={landingVideo} autoPlay loop muted playsInline className="w-full h-full object-cover opacity-60" /> : landingBg ? <img src={landingBg} className="w-full h-full object-cover opacity-60" /> : <div className="w-full h-full bg-gradient-to-br from-indigo-900 to-slate-900"></div>}
                        <div className="absolute inset-0 bg-black/40"></div>
                    </div>
                    {showExitAuth && ( <SupervisorModal permission='SETTINGS_MANAGE' actionTitle='Salir Modo Kiosco' onSuccess={() => { setKioskMode(false); setShowExitAuth(false); }} onClose={() => setShowExitAuth(false)} /> )}
                    <button onClick={(e) => { e.stopPropagation(); setShowExitAuth(true); }} className="absolute top-4 left-4 z-50 bg-white/20 backdrop-blur-md w-12 h-12 rounded-full text-white/70 hover:text-white hover:bg-red-500/80 transition-all flex items-center justify-center shadow-lg"><span className="material-icons text-xl">power_settings_new</span></button>
                    {currentUser?.roleName === 'Administrador' && ( <button onClick={(e) => { e.stopPropagation(); setShowConfigModal(true); }} className="absolute top-4 right-4 z-50 bg-white/20 backdrop-blur-md w-12 h-12 rounded-full text-white hover:bg-white/30 transition-colors flex items-center justify-center shadow-lg"><span className="material-icons text-xl">settings</span></button> )}
                    <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.8 }} className="z-10 flex flex-col items-center text-center space-y-8 px-4">
                        <div className="w-64 h-64 bg-white/5 backdrop-blur-xl rounded-full shadow-[0_0_80px_rgba(99,102,241,0.3)] flex items-center justify-center p-4 border-4 border-white/20 relative overflow-hidden group">
                            <motion.div animate={{ rotate: 360 }} transition={{ duration: 30, repeat: Infinity, ease: "linear" }} className="absolute inset-0 border-[2px] border-dashed border-white/30 rounded-full" />
                            <div className="w-full h-full rounded-full overflow-hidden bg-white/10 flex items-center justify-center relative z-10">
                                {landingLogo ? (
                                    <img src={landingLogo} className="w-full h-full object-cover p-0" />
                                ) : (
                                    <span className="material-icons text-[100px] text-white">storefront</span>
                                )}
                            </div>
                        </div>

                        <div className="space-y-2 px-4 max-w-4xl">
                            <h1 className="text-4xl md:text-7xl font-black text-white uppercase tracking-tighter drop-shadow-md leading-tight">{companyName}</h1>
                            <p className="text-xl md:text-3xl text-indigo-100 font-medium tracking-widest uppercase drop-shadow-md">{landingSlogan}</p>
                        </div>
                        <motion.button animate={{ scale: [1, 1.05, 1] }} transition={{ repeat: Infinity, duration: 1.5 }} className="bg-white text-indigo-900 px-12 py-6 md:px-20 md:py-8 rounded-full font-black text-xl md:text-3xl shadow-[0_0_60px_rgba(255,255,255,0.4)] hover:bg-indigo-50 transition-all flex items-center gap-4 mt-8">
                            <span className="material-icons text-3xl md:text-5xl">touch_app</span> ORDENAR AQUÍ
                        </motion.button>
                    </motion.div>
                    
                    {ConfigModal}
                </div>
            );
        }

        // --- ORDERING VIEW ---
        return (
            <div className={`h-[100dvh] flex flex-col md:flex-row bg-gray-50 dark:bg-slate-900 overflow-hidden relative font-sans transition-all duration-500 ${kioskAccessibilityMode ? 'pt-[40vh]' : ''}`}>
                {showExitAuth && ( <SupervisorModal permission='SETTINGS_MANAGE' actionTitle='Salir Modo Kiosco' onSuccess={() => { setKioskMode(false); setShowExitAuth(false); }} onClose={() => setShowExitAuth(false)} /> )}
                {ConfigModal}
                
                {/* TIMEOUT WARNING */}
                <AnimatePresence>
                    {showTimeoutWarning && (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-[400] bg-black/80 flex flex-col items-center justify-center text-white backdrop-blur-md">
                            <h2 className="text-4xl font-black uppercase mb-4">¿Sigues ahí?</h2>
                            <div className="w-40 h-40 rounded-full border-8 border-white/20 flex items-center justify-center mb-8 relative">
                                <span className="text-6xl font-black">{timeoutCountdown}</span>
                                <svg className="absolute inset-0 w-full h-full -rotate-90">
                                    <circle cx="80" cy="80" r="70" stroke="white" strokeWidth="8" fill="none" strokeDasharray="440" strokeDashoffset={440 - (440 * timeoutCountdown) / 10} className="transition-all duration-1000 ease-linear" />
                                </svg>
                            </div>
                            <button onClick={() => { setShowTimeoutWarning(false); setTimeoutCountdown(10); resetInactivityTimer(); }} className="bg-indigo-600 px-10 py-4 rounded-full font-bold uppercase text-xl shadow-lg active:scale-95">Continuar Comprando</button>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* ORDER SUCCESS SCREEN */}
                <AnimatePresence>
                    {orderConfirmed && (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[300] bg-emerald-600 flex flex-col items-center justify-center text-white p-8 text-center">
                            <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', damping: 12 }}>
                                <div className="w-48 h-48 bg-white rounded-full flex items-center justify-center mb-8 shadow-2xl"><span className="material-icons text-9xl text-emerald-600">check_circle</span></div>
                            </motion.div>
                            <h2 className="text-6xl font-black uppercase tracking-tight mb-4">¡Orden Recibida!</h2>
                            <p className="text-3xl font-medium opacity-90 max-w-2xl mx-auto leading-relaxed">Tu pedido se ha enviado a caja.</p>
                            <div className="mt-8 bg-white/20 px-12 py-6 rounded-3xl backdrop-blur-md">
                                <p className="text-lg font-bold uppercase tracking-widest opacity-80 mb-2">Tu Número de Orden</p>
                                <p className="text-7xl font-black">{generatedOrderNumber}</p>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* --- MOBILE HEADER --- */}
                <div className="md:hidden bg-white dark:bg-slate-900 border-b border-gray-100 dark:border-slate-800 p-3 flex justify-between items-center shadow-sm z-30 shrink-0">
                    <button onClick={() => setShowExitAuth(true)} className="w-9 h-9 rounded-full bg-red-50 dark:bg-red-900/20 text-red-500 flex items-center justify-center">
                        <span className="material-icons text-sm">power_settings_new</span>
                    </button>
                    <div className="flex items-center gap-2">
                        {landingLogo ? <img src={landingLogo} className="w-8 h-8 object-contain" /> : <span className="material-icons text-indigo-600 text-xl">storefront</span>}
                        <h2 className="text-sm font-black text-slate-800 dark:text-white uppercase tracking-tight">{companyName}</h2>
                    </div>
                    {currentUser?.roleName === 'Administrador' ? (
                        <button onClick={() => setShowConfigModal(true)} className="w-9 h-9 rounded-full bg-gray-100 dark:bg-slate-800 text-gray-500 flex items-center justify-center">
                            <span className="material-icons text-sm">settings</span>
                        </button>
                    ) : <div className="w-9"></div>}
                </div>

                {/* --- LEFT: CATEGORIES --- */}
                <div className="md:w-1/5 md:min-w-[200px] md:max-w-[260px] bg-white dark:bg-slate-900 md:border-r border-b md:border-b-0 border-gray-100 dark:border-slate-800 flex flex-col z-20 shadow-md md:shadow-xl shrink-0">
                    <div className="hidden md:flex p-6 flex-col items-center border-b border-gray-100 dark:border-slate-800 text-center shrink-0">
                        <div className="w-20 h-20 bg-indigo-50 dark:bg-slate-800 rounded-full flex items-center justify-center mb-3 shadow-inner overflow-hidden border-2 border-white/20">
                            {landingLogo ? <img src={landingLogo} className="w-full h-full object-cover" /> : <span className="material-icons text-3xl text-indigo-500">storefront</span>}
                        </div>
                        <div className="flex gap-2 w-full mt-2 justify-center">
                            <button onClick={() => { clearCart(); setKioskView('LANDING'); }} className="px-4 py-2 rounded-xl bg-red-50 dark:bg-red-900/20 text-red-500 font-bold uppercase text-[10px] hover:bg-red-100 transition-colors">Cancelar</button>
                            <button onClick={() => setShowExitAuth(true)} className="w-8 h-8 rounded-xl bg-gray-100 dark:bg-slate-800 text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors flex items-center justify-center"><span className="material-icons text-sm">power_settings_new</span></button>
                        </div>
                    </div>
                    <div className="flex md:flex-col md:flex-1 p-2 md:p-3 space-x-3 md:space-x-0 md:space-y-3 w-full md:w-auto items-center md:items-stretch overflow-x-auto md:overflow-visible no-scrollbar">
                        <button onClick={() => { setFilterCategory(''); playSound('CLICK'); }} className={`flex-shrink-0 md:w-full p-3 rounded-2xl flex flex-col items-center justify-center transition-all gap-1 border-2 ${filterCategory === '' ? 'bg-slate-800 border-slate-800 text-white shadow-lg' : 'bg-gray-50 border-transparent text-gray-500 hover:bg-white'}`}>
                            <span className="material-icons text-2xl">apps</span>
                            <span className="text-[10px] font-black uppercase">Menú</span>
                        </button>
                        {categories.filter(c => c !== 'Todos').map(dept => {
                            const isActive = filterCategory === dept;
                            const customImg = (companySettings?.kioskConfig as ExtendedKioskConfig)?.categoryImages?.[dept];
                            return (
                                <button key={dept} onClick={() => { setFilterCategory(dept); playSound('CLICK'); }} className={`flex-shrink-0 md:w-full p-3 rounded-2xl flex flex-col items-center justify-center transition-all gap-1 border-2 relative overflow-hidden group ${isActive ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg' : 'bg-gray-50 border-transparent text-gray-500 hover:bg-white'}`}>
                                    {customImg ? ( <> <img src={customImg} className="absolute inset-0 w-full h-full object-cover opacity-60 group-hover:opacity-100 transition-opacity" /> <div className="absolute inset-0 bg-black/40 group-hover:bg-black/20 transition-colors"></div> <span className="relative z-10 text-[10px] font-black uppercase text-white text-shadow-sm">{dept}</span> </> ) : ( <> <span className="material-icons text-2xl">{getCategoryIcon(dept)}</span> <span className="text-[10px] font-black uppercase">{dept}</span> </> )}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* --- CENTER: PRODUCTS GRID --- */}
                <div className="flex-1 flex flex-col relative bg-gray-50 dark:bg-slate-950 overflow-hidden">
                    <div className="p-4 md:p-6 flex flex-col gap-4 bg-white/50 dark:bg-slate-900/50 backdrop-blur-sm sticky top-0 z-10">
                        <div className="flex justify-between items-center">
                            <div className="flex items-center gap-3">
                                {filterCategory !== '' && ( 
                                    <button onClick={() => setFilterCategory('')} className="flex items-center gap-2 bg-white dark:bg-slate-800 text-gray-600 dark:text-white px-4 py-2 rounded-full shadow-sm hover:bg-indigo-50 dark:hover:bg-slate-700 transition-all">
                                        <span className="material-icons text-sm">arrow_back</span>
                                        <span className="text-xs font-bold uppercase hidden sm:inline">Volver</span>
                                    </button> 
                                )}
                                <h2 className="text-2xl md:text-3xl font-black text-slate-800 dark:text-white uppercase tracking-tight">{filterCategory || '¿Qué deseas ordenar?'}</h2>
                            </div>
                            
                            <div className="flex gap-2">
                                <button onClick={() => setKioskLanguage(kioskLanguage === 'ES' ? 'EN' : 'ES')} className="w-10 h-10 rounded-full bg-white dark:bg-slate-800 shadow-sm flex items-center justify-center font-black text-xs border border-gray-100">{kioskLanguage}</button>
                                <button onClick={() => setKioskAccessibility(!kioskAccessibilityMode)} className={`w-10 h-10 rounded-full shadow-sm flex items-center justify-center transition-colors ${kioskAccessibilityMode ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 text-gray-600'}`}>
                                    <span className="material-icons text-lg">accessibility_new</span>
                                </button>
                            </div>
                        </div>

                        {/* DIETARY FILTERS */}
                        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                            {['VEGAN', 'GLUTEN_FREE', 'SPICY'].map(tag => (
                                <button 
                                    key={tag} 
                                    onClick={() => setDietFilter(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag])}
                                    className={`px-3 py-1.5 rounded-full text-[10px] font-bold uppercase border transition-all whitespace-nowrap ${dietFilter.includes(tag) ? 'bg-green-600 text-white border-green-600' : 'bg-white dark:bg-slate-800 text-gray-500 border-gray-200 dark:border-slate-700'}`}
                                >
                                    {tag === 'VEGAN' ? '🌱 Vegano' : tag === 'GLUTEN_FREE' ? '🌾 Sin Gluten' : '🌶️ Picante'}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 md:p-6 custom-scrollbar pb-32">
                        {filterCategory === '' ? (
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                {categories.filter(c => c !== 'Todos').map(dept => {
                                    const customImg = (companySettings?.kioskConfig as ExtendedKioskConfig)?.categoryImages?.[dept];
                                    return (
                                        <motion.button 
                                            key={dept} 
                                            whileTap={{ scale: 0.95 }} 
                                            onClick={() => { setFilterCategory(dept); playSound('CLICK'); }} 
                                            className="aspect-[3/4] bg-white dark:bg-slate-800 rounded-[2.5rem] shadow-lg border border-gray-100 flex flex-col items-center justify-center gap-4 group hover:shadow-xl transition-all relative overflow-hidden"
                                        >
                                            {customImg ? ( 
                                                <> 
                                                    <motion.img 
                                                        src={customImg} 
                                                        className="absolute inset-0 w-full h-full object-cover" 
                                                        whileHover={{ scale: 1.15 }}
                                                        transition={{ duration: 0.6, ease: "easeOut" }}
                                                    /> 
                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"></div> 
                                                    <span className="absolute bottom-6 text-center text-xl font-black text-white uppercase z-10 drop-shadow-md">{dept}</span> 
                                                </> 
                                            ) : ( 
                                                <> 
                                                    <div className="w-20 h-20 rounded-full bg-indigo-50 flex items-center justify-center text-indigo-500 group-hover:scale-110 transition-transform"><span className="material-icons text-4xl">{getCategoryIcon(dept)}</span></div> 
                                                    <span className="text-lg font-black text-slate-800 uppercase">{dept}</span> 
                                                </> 
                                            )}
                                        </motion.button>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                                {filteredProducts.map(product => (
                                    <motion.div 
                                        key={product.id} 
                                        layout
                                        initial={{ opacity: 0, y: 20 }} 
                                        animate={{ opacity: 1, y: 0 }}
                                        className="relative bg-white dark:bg-slate-900 rounded-[2.5rem] shadow-xl border border-gray-100 dark:border-slate-800 overflow-hidden group cursor-pointer"
                                        onClick={() => openProductDetail(product)}
                                    >
                                        <div className="aspect-[3/4] w-full relative overflow-hidden">
                                            {product.image ? (
                                                <motion.img
                                                    src={product.image}
                                                    className="w-full h-full object-cover"
                                                    whileHover={{ scale: 1.1 }}
                                                    transition={{ duration: 0.6, ease: "easeOut" }}
                                                />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center bg-gray-50 dark:bg-slate-800 text-gray-300">
                                                    <span className="material-icons text-6xl opacity-30">{getCategoryIcon(product.department)}</span>
                                                </div>
                                            )}
                                            
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-90" />

                                            <div className="absolute top-3 right-3 flex flex-col gap-1 items-end z-10">
                                                {product.isOffer && <span className="bg-yellow-400 text-black text-[8px] font-black px-2 py-1 rounded-full shadow-sm">OFERTA</span>}
                                            </div>

                                            <div className="absolute bottom-0 left-0 right-0 p-5 text-white z-20">
                                                <h3 className="text-lg font-black leading-tight mb-2 shadow-black/50 drop-shadow-md line-clamp-2">
                                                    {product.name}
                                                </h3>
                                                <div className="flex justify-between items-end">
                                                    <span className="text-2xl font-black text-emerald-400 drop-shadow-md">
                                                        {formatPrice(product.price)}
                                                    </span>
                                                    <motion.button
                                                        whileTap={{ scale: 0.9 }}
                                                        onClick={(e) => { e.stopPropagation(); handleSell(product, 1); }}
                                                        className="w-10 h-10 bg-white text-indigo-600 rounded-full flex items-center justify-center shadow-lg hover:scale-110 transition-transform"
                                                    >
                                                        <span className="material-icons font-bold">add</span>
                                                    </motion.button>
                                                </div>
                                            </div>
                                        </div>
                                    </motion.div>
                                ))}
                            </div>
                        )}
                    </div>
                    
                    {/* FLOATING CART BUTTON */}
                    {kioskCartItems.length > 0 && (
                        <div className="absolute bottom-6 left-0 right-0 flex justify-center z-40 px-4 pointer-events-none">
                            <motion.button 
                                initial={{ y: 50, opacity: 0 }}
                                animate={{ y: 0, opacity: 1 }}
                                onClick={() => setShowCartDrawer(true)}
                                className="pointer-events-auto bg-indigo-600 text-white pl-6 pr-8 py-4 rounded-full shadow-2xl flex items-center gap-4 hover:scale-105 active:scale-95 transition-all group"
                            >
                                <div className="relative">
                                    <span className="material-icons text-2xl group-hover:rotate-12 transition-transform">shopping_cart</span>
                                    <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] font-black w-5 h-5 flex items-center justify-center rounded-full border-2 border-indigo-600">
                                        {kioskCartItems.reduce((a, b) => a + b.quantity, 0)}
                                    </span>
                                </div>
                                <div className="text-left leading-none">
                                    <span className="block text-[10px] uppercase font-bold text-indigo-200 mb-0.5">Ver Orden</span>
                                    <span className="block text-xl font-black">{formatPrice(kioskCartTotal / exchangeRate)}</span>
                                </div>
                                <span className="material-icons bg-white/20 rounded-full p-1 text-sm">arrow_forward_ios</span>
                            </motion.button>
                        </div>
                    )}
                </div>

                {/* --- CART DRAWER --- */}
                <AnimatePresence>
                    {showCartDrawer && (
                        <>
                            <motion.div 
                                initial={{ opacity: 0 }} 
                                animate={{ opacity: 1 }} 
                                exit={{ opacity: 0 }} 
                                onClick={() => setShowCartDrawer(false)}
                                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40"
                            />
                            
                            <motion.div 
                                initial={{ x: '100%' }} 
                                animate={{ x: 0 }} 
                                exit={{ x: '100%' }} 
                                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                                className="fixed top-0 right-0 bottom-0 w-full max-w-[380px] bg-white dark:bg-slate-900 border-l border-gray-100 dark:border-slate-800 flex flex-col z-50 shadow-2xl"
                            >
                                <div className="p-5 border-b border-gray-100 dark:border-slate-800 flex justify-between items-center bg-gray-50/80 dark:bg-slate-900">
                                    <h3 className="font-black text-lg text-slate-800 dark:text-white uppercase tracking-tight flex items-center gap-2">
                                        <span className="material-icons text-indigo-600">shopping_cart</span>
                                        Tu Pedido
                                    </h3>
                                    <button onClick={() => setShowCartDrawer(false)} className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 shadow-sm flex items-center justify-center text-gray-500 hover:text-red-500 transition-colors">
                                        <span className="material-icons">close</span>
                                    </button>
                                </div>
                                
                                <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3">
                                    {kioskCartItems.length === 0 ? (
                                        <div className="flex flex-col items-center justify-center h-full opacity-40 text-center space-y-4">
                                            <div className="w-20 h-20 bg-gray-100 dark:bg-slate-800 rounded-full flex items-center justify-center"><span className="material-icons text-4xl text-gray-400">shopping_bag</span></div>
                                            <p className="font-bold text-gray-500">Tu carrito está vacío</p>
                                            <button onClick={() => setShowCartDrawer(false)} className="px-6 py-2 rounded-xl bg-indigo-50 text-indigo-600 font-bold text-xs uppercase">Explorar Menú</button>
                                        </div>
                                    ) : (
                                        <AnimatePresence initial={false}>
                                            {kioskCartItems.map(item => (
                                                <motion.div 
                                                    layout
                                                    key={item.id} 
                                                    initial={{ opacity: 0, x: 20 }}
                                                    animate={{ opacity: 1, x: 0 }}
                                                    exit={{ opacity: 0, x: -20 }}
                                                    className="flex gap-3 p-3 bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700 shadow-sm relative group"
                                                >
                                                    <div className="w-16 h-16 bg-gray-50 dark:bg-slate-700 rounded-xl flex items-center justify-center overflow-hidden shrink-0">
                                                        {item.image ? <img src={item.image} className="w-full h-full object-cover" /> : <span className="material-icons text-gray-300">image</span>}
                                                    </div>
                                                    <div className="flex-1 min-w-0 flex flex-col justify-center">
                                                        <h4 className="font-bold text-slate-800 dark:text-white text-sm leading-tight line-clamp-1">{item.name}</h4>
                                                        <p className="text-[10px] text-gray-400 mt-0.5">{item.quantity} x {formatPrice(item.price)}</p>
                                                        <p className="text-sm font-black text-indigo-600 dark:text-indigo-400 mt-1">{formatPrice(item.price * item.quantity)}</p>
                                                    </div>
                                                    <button onClick={() => { removeItemFromCart(item.id); playSound('CLICK'); }} className="absolute top-2 right-2 text-red-300 hover:text-red-500 transition-colors"><span className="material-icons text-sm">delete</span></button>
                                                </motion.div>
                                            ))}
                                        </AnimatePresence>
                                    )}
                                </div>

                                <div className="p-5 bg-white dark:bg-slate-900 border-t border-gray-100 dark:border-slate-800 shadow-[0_-10px_40px_rgba(0,0,0,0.05)]">
                                    <div className="flex justify-between items-end mb-4">
                                        <span className="text-xs font-bold text-gray-400 uppercase tracking-widest">Total a Pagar</span>
                                        <span className="text-3xl font-black text-slate-800 dark:text-white leading-none">{formatPrice(kioskCartTotal / exchangeRate)}</span>
                                    </div>
                                    <button 
                                        onClick={handleStartCheckout}
                                        disabled={kioskCartItems.length === 0}
                                        className="w-full bg-emerald-500 text-white py-4 rounded-2xl font-black uppercase text-sm shadow-xl shadow-emerald-200/50 active:scale-95 transition-all disabled:opacity-50 disabled:shadow-none flex items-center justify-center gap-3 hover:bg-emerald-600"
                                    >
                                        <span>Confirmar Pedido</span>
                                        <span className="material-icons text-lg">arrow_forward</span>
                                    </button>
                                </div>
                            </motion.div>
                        </>
                    )}
                </AnimatePresence>

                {/* CHECKOUT FLOW MODAL */}
                <AnimatePresence>
                    {showPaymentModal && (
                        <div className="fixed inset-0 z-[300] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
                            <motion.div initial={{ y: 50, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 50, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-lg rounded-[2.5rem] p-8 shadow-2xl flex flex-col text-center relative overflow-hidden max-h-[90vh] overflow-y-auto custom-scrollbar">
                                <button onClick={() => setShowPaymentModal(false)} className="absolute top-6 right-6 w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center text-gray-500 z-10"><span className="material-icons">close</span></button>
                                
                                {checkoutStep === 'REVIEW' && (
                                    <>
                                        <h2 className="text-2xl font-black text-slate-800 mb-1 uppercase tracking-tight">Revisa tu Pedido</h2>
                                        <p className="text-sm text-gray-500 mb-6">Confirma que todo esté correcto</p>
                                        
                                        <div className="bg-gray-50 dark:bg-slate-950 rounded-2xl p-4 mb-6 text-left max-h-64 overflow-y-auto custom-scrollbar border border-gray-100">
                                            {kioskCartItems.map(item => (
                                                <div key={item.id} className="flex justify-between py-2 border-b border-gray-200 dark:border-slate-800 last:border-0 text-sm">
                                                    <span className="font-bold text-slate-700 dark:text-white truncate pr-2">{item.quantity} x {item.name}</span>
                                                    <span className="font-mono text-slate-500">{formatPrice(item.price * item.quantity)}</span>
                                                </div>
                                            ))}
                                        </div>

                                        <div className="flex justify-between items-center mb-8 px-2">
                                            <span className="text-lg font-bold text-gray-500 uppercase">Total</span>
                                            <span className="text-3xl font-black text-indigo-600">{formatPrice(kioskCartTotal / exchangeRate)}</span>
                                        </div>

                                        <button onClick={() => setCheckoutStep('METHOD')} className="w-full bg-emerald-500 text-white py-4 rounded-2xl font-black uppercase text-lg shadow-xl shadow-emerald-200/50 active:scale-95 transition-all">
                                            Correcto, Pagar
                                        </button>
                                    </>
                                )}

                                {checkoutStep === 'METHOD' && (
                                    <>
                                        <h2 className="text-2xl font-black text-slate-800 mb-2 uppercase">Selecciona Método</h2>
                                        <p className="text-gray-500 mb-8">Total a Pagar: <strong className="text-indigo-600">{formatPrice(kioskCartTotal / exchangeRate)}</strong></p>
                                        
                                        <div className="space-y-3">
                                            <button onClick={() => initiatePayment('QR')} className="w-full p-5 rounded-2xl bg-indigo-50 border-2 border-indigo-100 hover:bg-indigo-100 transition-all flex items-center justify-between group active:scale-95">
                                                <div className="flex items-center gap-4">
                                                    <div className="w-12 h-12 bg-indigo-600 rounded-full flex items-center justify-center text-white shadow-lg"><span className="material-icons text-xl">qr_code_2</span></div>
                                                    <div className="text-left">
                                                        <span className="block font-black text-indigo-900 text-sm uppercase">Pago Móvil / Zelle</span>
                                                        <span className="block text-[10px] text-indigo-500 font-bold">Pago Digital Rápido</span>
                                                    </div>
                                                </div>
                                                <span className="material-icons text-indigo-300">chevron_right</span>
                                            </button>

                                            <button onClick={() => initiatePayment('PUNTO')} className="w-full p-5 rounded-2xl bg-blue-50 border-2 border-blue-100 hover:bg-blue-100 transition-all flex items-center justify-between group active:scale-95">
                                                <div className="flex items-center gap-4">
                                                    <div className="w-12 h-12 bg-blue-600 rounded-full flex items-center justify-center text-white shadow-lg"><span className="material-icons text-xl">credit_card</span></div>
                                                    <div className="text-left">
                                                        <span className="block font-black text-blue-900 text-sm uppercase">Punto de Venta</span>
                                                        <span className="block text-[10px] text-blue-500 font-bold">Tarjeta Débito / Crédito</span>
                                                    </div>
                                                </div>
                                                <span className="material-icons text-blue-300">chevron_right</span>
                                            </button>

                                            <div className="my-4 flex items-center gap-3">
                                                <div className="h-px bg-gray-200 flex-1"></div>
                                                <span className="text-xs font-bold text-gray-400 uppercase">O Pagar en Caja</span>
                                                <div className="h-px bg-gray-200 flex-1"></div>
                                            </div>

                                            <button onClick={() => initiatePayment('COUNTER')} className="w-full p-5 rounded-2xl bg-slate-100 border-2 border-slate-200 hover:bg-slate-200 transition-all flex items-center justify-between group active:scale-95">
                                                <div className="flex items-center gap-4">
                                                    <div className="w-12 h-12 bg-slate-600 rounded-full flex items-center justify-center text-white shadow-lg"><span className="material-icons text-xl">storefront</span></div>
                                                    <div className="text-left">
                                                        <span className="block font-black text-slate-800 text-sm uppercase">Pagar en Mostrador</span>
                                                        <span className="block text-[10px] text-slate-500 font-bold">Efectivo / Otros</span>
                                                    </div>
                                                </div>
                                                <span className="material-icons text-slate-400">chevron_right</span>
                                            </button>
                                        </div>
                                    </>
                                )}

                                {checkoutStep === 'CUSTOMER_INFO' && (
                                    <>
                                        <h2 className="text-2xl font-black text-slate-800 mb-2 uppercase">Datos de Contacto</h2>
                                        <p className="text-gray-500 mb-6">Para llamarte cuando esté listo tu pedido.</p>
                                        
                                        <div className="space-y-4 text-left">
                                            <div>
                                                <label className="text-xs font-bold text-gray-400 uppercase ml-2 mb-1 block">Tu Nombre</label>
                                                <input 
                                                    value={custName}
                                                    onChange={e => setCustName(e.target.value)}
                                                    className="w-full bg-gray-50 p-4 rounded-xl font-bold text-slate-700 outline-none border border-gray-200 focus:border-indigo-500 transition-colors"
                                                    placeholder="Ej: Juan Perez"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-xs font-bold text-gray-400 uppercase ml-2 mb-1 block">Teléfono (Opcional)</label>
                                                <input 
                                                    value={custPhone}
                                                    onChange={e => setCustPhone(e.target.value)}
                                                    className="w-full bg-gray-50 p-4 rounded-xl font-bold text-slate-700 outline-none border border-gray-200 focus:border-indigo-500 transition-colors"
                                                    placeholder="Ej: 0414-1234567"
                                                />
                                            </div>
                                        </div>

                                        <button 
                                            onClick={handleSendPendingOrder}
                                            disabled={!custName}
                                            className="w-full bg-slate-800 text-white py-4 rounded-2xl font-black uppercase text-lg shadow-xl mt-8 active:scale-95 transition-all disabled:opacity-50"
                                        >
                                            Enviar Pedido
                                        </button>
                                    </>
                                )}

                                {checkoutStep === 'QR' && (
                                    <div className="flex flex-col items-center">
                                        <h3 className="text-xl font-bold mb-4">Escanea para Pagar</h3>
                                        <div className="bg-white p-4 rounded-3xl shadow-lg border border-gray-100 mb-6">
                                            <img src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=PAY:${(kioskCartTotal/exchangeRate).toFixed(2)}:REF:KIOSK`} className="w-48 h-48 mix-blend-multiply opacity-90" />
                                        </div>
                                        <h3 className="text-3xl font-black text-slate-800 mb-8">{formatPrice(kioskCartTotal / exchangeRate)}</h3>
                                        <button onClick={() => handlePlaceOrder('QR')} className="w-full bg-emerald-600 text-white py-4 rounded-2xl font-black uppercase text-lg shadow-xl active:scale-95 transition-all">Ya realicé el pago</button>
                                        <button onClick={() => setCheckoutStep('METHOD')} className="mt-4 text-gray-400 text-xs font-bold uppercase">Volver</button>
                                    </div>
                                )}

                                {checkoutStep === 'DEVICE' && (
                                    <div className="flex flex-col items-center py-10">
                                        <div className="relative mb-8">
                                            <div className={`w-32 h-32 rounded-full flex items-center justify-center transition-colors duration-500 ${deviceStatus === 'ERROR' ? 'bg-red-100 text-red-500' : deviceStatus === 'SUCCESS' ? 'bg-emerald-100 text-emerald-500' : 'bg-indigo-50 text-indigo-500'}`}>
                                                <span className="material-icons text-6xl">
                                                    {selectedMethod === 'PUNTO' ? 'credit_card' : 'fingerprint'}
                                                </span>
                                            </div>
                                            {deviceStatus === 'CONNECTING' && <div className="absolute inset-0 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>}
                                            {deviceStatus === 'PROCESSING' && <div className="absolute inset-0 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>}
                                            {deviceStatus === 'CONNECTED' && <div className="absolute bottom-0 right-0 bg-emerald-500 text-white p-2 rounded-full shadow-lg"><span className="material-icons text-xl">check</span></div>}
                                        </div>
                                        
                                        <h3 className="text-2xl font-black uppercase mb-2 animate-pulse text-slate-800">
                                            {deviceStatus === 'CONNECTING' ? 'Buscando Dispositivo...' : 
                                             deviceStatus === 'CONNECTED' ? 'Dispositivo Conectado' : 
                                             deviceStatus === 'PROCESSING' ? 'Procesando Cobro...' : 
                                             deviceStatus === 'SUCCESS' ? '¡Pago Aprobado!' : 'Error de Conexión'}
                                        </h3>
                                        <p className="text-gray-500 text-sm font-medium">Por favor espere un momento</p>
                                    </div>
                                )}
                            </motion.div>
                        </div>
                    )}
                </AnimatePresence>
            </div>
        );
    }

    return null;
};

export default CatalogModule;
