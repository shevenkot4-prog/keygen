
import React, { useState, useMemo, useEffect, useRef } from 'react';
import type { Product, Transaction, CompanySettings, User, PaymentType, ParkedOrder, ViewName, PaymentDetail, Customer } from '../types';
import { useStore } from '../store';
import { motion, AnimatePresence } from 'framer-motion';
import CameraScanner from './CameraScanner';
import { CheckoutSchema } from '../schemas';
import { jsPDF } from 'jspdf';
import SupervisorModal from './SupervisorModal';
import PdfActionModal from './PdfActionModal';

interface POSModuleProps {
    currencyMode?: 'VES' | 'USD';
    exchangeRate?: number;
    products: Product[];
    showToast: (msg: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
    companySettings?: CompanySettings;
    currentUser?: User | null;
    onChangeView?: (view: ViewName) => void;
}

type POSStep = 'OPEN_DRAWER' | 'CATALOG' | 'CART' | 'PAYMENT' | 'SUCCESS' | 'CLOSE_SHIFT' | 'SHIFT_HISTORY';

const PAYMENT_TYPES_LIST: PaymentType[] = [
    'EFECTIVO_BS', 'EFECTIVO_USD', 'PAGO_MOVIL', 'PUNTO_VENTA', 'BIOPAGO', 'ZELLE', 'GIFT_CARD', 'CREDITO'
];

// Helper para detectar métodos en divisa
const isForeignPayment = (method: string) => {
    return ['EFECTIVO_USD', 'ZELLE', 'PAYPAL', 'BINANCE', 'USDT'].includes(method);
};

// --- SISTEMA DE NIVELES (TIERS) ---
const LOYALTY_TIERS = [
    { name: 'DIAMANTE', min: 1001, discount: 20, color: 'bg-cyan-500', text: 'text-white', icon: 'diamond' },
    { name: 'ORO', min: 601, discount: 10, color: 'bg-yellow-400', text: 'text-yellow-900', icon: 'hotel_class' },
    { name: 'PLATA', min: 301, discount: 5, color: 'bg-slate-300', text: 'text-slate-800', icon: 'stars' },
    { name: 'BRONCE', min: 0, discount: 0, color: 'bg-orange-300', text: 'text-orange-900', icon: 'military_tech' }
];

const getLoyaltyTier = (totalSpentUSD: number) => {
    return LOYALTY_TIERS.find(t => totalSpentUSD >= t.min) || LOYALTY_TIERS[LOYALTY_TIERS.length - 1];
};

const POSModule: React.FC<POSModuleProps> = ({ 
    exchangeRate = 1,
    products,
    showToast,
    currentUser,
    companySettings,
    onChangeView
}) => {
    const { 
        activeCartId, parkedOrders, users, customers, switchCart,
        addToCart, updateCartQuantity, clearCart, setCustomerForActiveCart,
        addTransaction, playSound, vibrate, checkPermission, voidTransaction,
        incrementCorrelative, cashDrawer, openShift, closeShift, currencyMode, setCurrencyMode, 
        transactions: allTransactions,
        parkCurrentOrder, deleteParkedOrder // Added for Park Logic
    } = useStore();

    // Fix: Guarantee fallback for activeOrder to prevent crashes reading .customer
    const activeOrder = parkedOrders[activeCartId] || { 
        id: 'DEFAULT', 
        name: 'Venta', 
        items: [], 
        updatedAt: Date.now(), 
        customer: null 
    } as ParkedOrder;
    
    const cart = activeOrder?.items || [];

    // Fix: Added optional chaining to cashDrawer access to prevent null reference error
    const [step, setStep] = useState<POSStep>(cashDrawer?.isOpen ? 'CATALOG' : 'OPEN_DRAWER');
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('Todos');
    const [showOffersOnly, setShowOffersOnly] = useState(false); // Estado para filtro de ofertas
    const [showCamera, setShowCamera] = useState(false);
    const [showMenu, setShowMenu] = useState(false);
    const [docType, setDocType] = useState<'FACTURA' | 'NOTA_ENTREGA'>('FACTURA');
    const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
    
    // Auth Modal
    const [showAuthModal, setShowAuthModal] = useState(false);

    // Parked Orders Modal (List)
    const [showParkedListModal, setShowParkedListModal] = useState(false);
    
    // Park Input Modal (Create)
    const [showParkInputModal, setShowParkInputModal] = useState(false);
    const [parkReference, setParkReference] = useState('');

    // Delete Confirmation State
    const [orderToDelete, setOrderToDelete] = useState<string | null>(null);

    // PDF Choice State
    const [pdfReady, setPdfReady] = useState<{ doc: jsPDF, filename: string } | null>(null);

    // Customer Selector State
    const [showCustomerModal, setShowCustomerModal] = useState(false);
    const [showLoyaltyInfo, setShowLoyaltyInfo] = useState(false); // Estado para modal de niveles
    const [customerSearch, setCustomerSearch] = useState('');

    // Open Shift State
    const [baseBs, setBaseBs] = useState('');
    const [baseUsd, setBaseUsd] = useState('');

    // Payment State
    const [currentPayments, setCurrentPayments] = useState<PaymentDetail[]>([]);
    const [paymentMethod, setPaymentMethod] = useState<PaymentType>('PUNTO_VENTA');
    const [amountInput, setAmountInput] = useState<string>('');
    const [referenceInput, setReferenceInput] = useState<string>('');
    
    // Close Shift State (Blind Count)
    const [countedAmounts, setCountedAmounts] = useState<Partial<Record<PaymentType, string>>>({});
    const [closeReason, setCloseReason] = useState(''); 

    const canCloseShift = checkPermission('POS_CLOSE_SHIFT');

    // Categorias
    const categories = ['Todos', ...Array.from(new Set(products.map(p => p.department))).filter(Boolean).sort()];

    // Filtered Customers
    const filteredCustomers = useMemo(() => {
        if (!customerSearch) return customers.slice(0, 10);
        return customers.filter(c => c.name.toLowerCase().includes(customerSearch.toLowerCase()) || c.docId.includes(customerSearch)).slice(0, 10);
    }, [customers, customerSearch]);

    // Count parked orders (excluding active/default if empty, logic varies based on requirement)
    // We count all keys that start with 'PARKED-'
    const parkedCount = useMemo(() => Object.keys(parkedOrders).filter(k => k.startsWith('PARKED-')).length, [parkedOrders]);

    // --- TECLAS RÁPIDAS (TOP VENTAS) ---
    const topProducts = useMemo(() => {
        if (!allTransactions || allTransactions.length === 0) return [];
        const salesCount: Record<number, number> = {};
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - 30); // Últimos 30 días

        allTransactions.forEach(tx => {
            if (tx.status === 'COMPLETED' && new Date(tx.date) >= cutoffDate) {
                tx.items.forEach(item => { salesCount[item.id] = (salesCount[item.id] || 0) + item.quantity; });
            }
        });
        return Object.entries(salesCount)
            .sort(([, a], [, b]) => b - a)
            .slice(0, 6)
            .map(([id]) => products.find(p => p.id === Number(id)))
            .filter(Boolean) as Product[];
    }, [allTransactions, products]);

    const filteredProducts = products.filter(p => {
        const lowerSearch = searchTerm.toLowerCase();
        const matchesSearch = p.name.toLowerCase().includes(lowerSearch) || p.sku.toLowerCase().includes(lowerSearch) || p.additionalSkus?.some(sku => sku.toLowerCase().includes(lowerSearch));
        const matchesCat = selectedCategory === 'Todos' || p.department === selectedCategory;
        const matchesOffer = showOffersOnly ? p.isOffer : true; // Filtro de ofertas
        return matchesSearch && matchesCat && matchesOffer;
    });

    const totals = useMemo(() => {
        // Use appliedPrice (calculated in store) or fallback to price
        const rawTotalBs = cart.reduce((acc, item) => acc + ((item.appliedPrice ?? item.price) * exchangeRate * item.quantity), 0);
        
        // Loyalty Logic
        let discountPercent = 0;
        let discountAmountBs = 0; let activeTier = LOYALTY_TIERS[3]; // Default Bronce

        if (activeOrder?.customer) {
            // Calculate Total Spent in USD (Approx based on current rate for simplicity)
            const spentUSD = (activeOrder.customer.totalSpent || 0) / exchangeRate;
            activeTier = getLoyaltyTier(spentUSD);
            discountPercent = activeTier.discount;
            discountAmountBs = rawTotalBs * (discountPercent / 100);
        }

        const totalBs = rawTotalBs - discountAmountBs;
        const taxRate = (companySettings?.ivaRate || 16) / 100;
        
        // Recalculate Subtotal based on discounted total
        const subtotalBs = cart.reduce((acc, item) => {
            let itemPriceBs = (item.appliedPrice ?? item.price) * exchangeRate * item.quantity;
            return acc + (item.iva ? (itemPriceBs * (1 - discountPercent/100)) / (1 + taxRate) : (itemPriceBs * (1 - discountPercent/100)));
        }, 0);

        const taxBs = totalBs - subtotalBs;

        return { subtotalBs, taxBs, totalBs, discountAmountBs, discountPercent, activeTier };
    }, [cart, companySettings?.ivaRate, exchangeRate, activeOrder?.customer]);

    const paidTotals = useMemo(() => {
        return currentPayments.reduce((acc, p) => acc + p.amount, 0);
    }, [currentPayments]);

    const remainingBalance = useMemo(() => {
        return Math.max(0, totals.totalBs - paidTotals);
    }, [totals.totalBs, paidTotals]);

    // Check if currently selected payment method is foreign currency
    const isCurrentMethodForeign = useMemo(() => isForeignPayment(paymentMethod), [paymentMethod]);

    useEffect(() => {
        if (step === 'PAYMENT') {
            // Auto-fill remaining amount converted to the correct currency
            const val = isCurrentMethodForeign ? remainingBalance / exchangeRate : remainingBalance;
            if (val > 0.01) setAmountInput(val.toFixed(2));
            else setAmountInput('');
        }
    }, [step, paymentMethod, remainingBalance, exchangeRate, isCurrentMethodForeign]);

    const formatValue = (valBs: number) => {
        if (currencyMode === 'USD') return `$ ${(valBs / exchangeRate).toFixed(2)}`;
        return `Bs. ${valBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;
    };

    const formatProductPrice = (priceUsd: number) => {
        if (currencyMode === 'USD') return `$ ${priceUsd.toFixed(2)}`;
        return `Bs. ${(priceUsd * exchangeRate).toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;
    };

    // --- PARK ORDER LOGIC ---
    const handleParkOrder = () => {
        if (cart.length === 0) {
            showToast("El carrito está vacío", "ERROR");
            return;
        }
        setParkReference(`Cliente ${new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}`);
        setShowParkInputModal(true);
    };

    const confirmParkOrder = () => {
        if (!parkReference.trim()) {
            showToast("Ingrese una referencia", "ERROR");
            return;
        }
        parkCurrentOrder(parkReference);
        showToast("Factura puesta en espera", "SUCCESS");
        playSound('SUCCESS');
        setShowParkInputModal(false);
        setStep('CATALOG');
    };

    const handleResumeOrder = (orderId: string) => {
        const orderToResume = parkedOrders[orderId];
        
        if (!orderToResume) {
            showToast("Error: Orden no encontrada", "ERROR");
            return;
        }

        // 1. Switch active cart back to DEFAULT
        switchCart('DEFAULT');
        
        // 2. Clear current default cart to avoid mixing
        clearCart();

        // 3. Move items from parked order to active session
        orderToResume.items.forEach(item => {
            addToCart(item, item.quantity);
        });

        // 4. Restore Customer if exists
        if (orderToResume.customer) {
            setCustomerForActiveCart(orderToResume.customer);
        }

        // 5. Delete the parked order from the queue
        deleteParkedOrder(orderId);

        // UI Updates
        setShowParkedListModal(false);
        setStep('CART');
        playSound('CLICK');
        showToast("Orden recuperada y activa", "INFO");
    };

    const handleDeleteClick = (orderId: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setOrderToDelete(orderId);
        vibrate(20);
    };

    const confirmDeleteOrder = () => {
        if (orderToDelete) {
            deleteParkedOrder(orderToDelete);
            setOrderToDelete(null);
            playSound('BEEP');
            showToast("Orden eliminada de la cola", "INFO");
        }
    };

    const handleProductClick = (product: Product) => {
        const currentItem = cart.find(item => item.id === product.id);
        const currentQty = currentItem ? currentItem.quantity : 0;
        
        if (product.stock <= 0) { showToast(`Producto Agotado`, 'ERROR'); vibrate(50); return; }
        if (currentQty + 1 > product.stock) { showToast(`Stock insuficiente. Disp: ${product.stock}`, 'ERROR'); vibrate(50); return; }
        
        // Stock Alert
        const remaining = product.stock - (currentQty + 1);
        if (remaining <= (product.minStock || 5)) { 
            showToast(`⚠️ Quedan ${remaining} unidades`, 'INFO'); 
        }

        // PRICE DROP ALERT (Alert on price lower than historical)
        if (product.lastPrice && product.price < product.lastPrice) {
             showToast(`🔻 Precio menor al histórico ($${product.lastPrice})`, 'INFO');
             vibrate(50);
        }
        
        addToCart(product);
        vibrate(10);
        playSound('BEEP');
    };

    const handleUpdateQuantity = (itemId: number, delta: number) => {
        if (delta > 0) {
            const item = cart.find(i => i.id === itemId);
            if (item) {
                const originalProduct = products.find(p => p.id === itemId);
                const maxStock = originalProduct ? originalProduct.stock : item.stock;
                if (item.quantity + delta > maxStock) { showToast(`Stock máximo alcanzado`, 'ERROR'); vibrate(50); return; }
            }
        }
        updateCartQuantity(itemId, delta);
    };
    
    const handleOpenShift = () => {
        if (!baseBs && !baseUsd) return showToast("Indique base de caja", "ERROR");
        openShift(parseFloat(baseBs) || 0, parseFloat(baseUsd) || 0);
        setStep('CATALOG');
        playSound('SUCCESS');
    };

    const handleAddPayment = () => {
        const val = parseFloat(amountInput);
        if (isNaN(val) || val <= 0) { showToast("Monto inválido", "ERROR"); return; }
        
        // Convert input to Bolivares based on method type
        const amountInBs = isCurrentMethodForeign ? val * exchangeRate : val;

        // VALIDACIÓN CRÉDITO
        if (paymentMethod === 'CREDITO') {
            if (!activeOrder?.customer) {
                showToast("Debe asignar un cliente para dar crédito", "ERROR");
                return;
            }
            // Check limits
            const currentDebt = activeOrder.customer.currentDebt || 0;
            const limit = activeOrder.customer.creditLimit || 0;
            
            if ((currentDebt + amountInBs) > limit) {
                showToast(`Excede límite de crédito (Disp: ${formatValue(Math.max(0, limit - currentDebt))})`, "ERROR");
                playSound('ERROR');
                return;
            }
        }
        
        if ((amountInBs + paidTotals) > (totals.totalBs + 1)) {
            const isCash = paymentMethod === 'EFECTIVO_BS' || paymentMethod === 'EFECTIVO_USD';
            if (!isCash) { showToast("El monto excede el total restante", "ERROR"); return; }
        }
        
        const newPayment: PaymentDetail = { type: paymentMethod, amount: amountInBs, reference: referenceInput || (paymentMethod.includes('EFECTIVO') ? 'EFECTIVO' : undefined) };
        setCurrentPayments([...currentPayments, newPayment]);
        setAmountInput('');
        setReferenceInput('');
        playSound('BEEP');
    };

    const handleRemovePayment = (index: number) => {
        const newPayments = [...currentPayments];
        newPayments.splice(index, 1);
        setCurrentPayments(newPayments);
    };

    const handleSelectCustomer = (c: Customer) => {
        setCustomerForActiveCart(c);
        setShowCustomerModal(false);
        playSound('CLICK');
        
        // --- ALERT: Check Debt ---
        if ((c.currentDebt || 0) > 0.01) {
            playSound('ERROR'); // Alerta sonora
            vibrate(100);
            showToast(`⚠️ Cliente con DEUDA: Bs. ${c.currentDebt!.toFixed(2)}`, "ERROR");
        }

        // Check tier and notify
        const spentUSD = (c.totalSpent || 0) / exchangeRate;
        const tier = getLoyaltyTier(spentUSD);
        if (tier.discount > 0) {
            showToast(`Cliente ${tier.name}: ${tier.discount}% de Descuento aplicado`, "SUCCESS");
        }
    };

    const processCheckout = async () => {
        const sellerId = currentUser?.id || 0;
        const validation = CheckoutSchema.safeParse({ cartItemCount: cart.length, sellerId: sellerId, payments: currentPayments, totalToCharge: totals.totalBs });
        if (!validation.success) {
            showToast(validation.error.issues[0].message, "ERROR"); playSound('ERROR'); vibrate(50); return;
        }
        
        // Fixed: Added missing 'igtf' property and safe shiftId access
        const newTransaction: Transaction = {
            id: Date.now().toString(),
            correlative: docType === 'FACTURA' ? String(companySettings?.nextInvoiceNumber || 1).padStart(6, '0') : String(companySettings?.nextDeliveryNoteNumber || 1).padStart(6, '0'),
            date: new Date().toISOString(),
            customer: activeOrder?.customer || null,
            items: [...cart],
            subtotal: totals.subtotalBs,
            tax: totals.taxBs,
            igtf: 0,
            discount: totals.discountAmountBs,
            total: totals.totalBs,
            payments: currentPayments,
            status: 'COMPLETED',
            type: docType,
            exchangeRateSnapshot: exchangeRate,
            sellerId: sellerId,
            shiftId: cashDrawer?.shiftId || 'NO_SHIFT'
        };
        await addTransaction(newTransaction);
        await incrementCorrelative(docType);
        setSelectedTx(newTransaction);
        setStep('SUCCESS');
        clearCart();
        setCurrentPayments([]);
        setAmountInput('');
        playSound('SUCCESS');
    };

    const sendWhatsAppReceipt = () => {
        if (!selectedTx) return;
        const phone = selectedTx.customer?.phone?.replace(/\D/g, '') || '';
        const itemsList = selectedTx.items.map(i => `${i.quantity} x ${i.name.substring(0, 20)}`).join('%0A');
        const text = `*RECIBO DE COMPRA* - ${companySettings?.name || 'NEXUS POS'}%0A%0A*Doc:* ${selectedTx.correlative}%0A*Fecha:* ${new Date(selectedTx.date).toLocaleDateString()}%0A%0A*ITEMS:*%0A${itemsList}%0A%0A*TOTAL: Bs. ${selectedTx.total.toLocaleString('es-VE', {minimumFractionDigits:2})}*`;
        
        const url = `https://wa.me/${phone}?text=${text}`;
        window.open(url, '_blank');
        showToast("Abriendo WhatsApp...", "INFO");
    };

    const handlePrintReceipt = () => {
        if(!selectedTx) return;
        const doc = generateReceiptDoc(selectedTx);
        setPdfReady({ doc, filename: `Recibo_${selectedTx.correlative}.pdf` });
    };

    const generateReceiptDoc = (tx: Transaction): jsPDF => {
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, 250 + (tx.items.length * 5)] });
        let y = 10;
        doc.setFont("courier", "bold"); doc.setFontSize(12);
        doc.text(companySettings?.name || "NEXUS POS", 40, y, {align:'center'}); y+=5;
        doc.setFontSize(8); doc.setFont("courier", "normal");
        doc.text(`RIF: ${companySettings?.rif || ""}`, 40, y, {align:'center'}); y+=5;
        doc.text(`Doc: ${tx.correlative}`, 40, y, {align:'center'}); y+=5;
        doc.text(new Date(tx.date).toLocaleString(), 40, y, {align:'center'}); y+=8;
        doc.text("--------------------------------", 40, y, {align:'center'}); y+=5;
        
        tx.items.forEach(item => {
            const itemPrice = item.appliedPrice || item.price;
            doc.text(`${item.quantity} x ${item.name.substring(0,18)}`, 5, y);
            doc.text((itemPrice * tx.exchangeRateSnapshot * item.quantity).toFixed(2), 75, y, {align:'right'});
            y+=5;
        });
        
        doc.text("--------------------------------", 40, y, {align:'center'}); y+=5;
        if(tx.discount > 0) {
            doc.text(`DESCUENTO:`, 5, y);
            doc.text(`-${tx.discount.toFixed(2)}`, 75, y, {align:'right'}); y+=5;
        }
        doc.setFont("courier", "bold"); doc.setFontSize(10);
        doc.text(`TOTAL: Bs. ${tx.total.toFixed(2)}`, 75, y, {align:'right'});
        y+=10;
        doc.setFontSize(8); doc.setFont("courier", "normal");
        doc.text("¡Gracias por su compra!", 40, y, {align:'center'});
        return doc;
    };

    const handleCloseShiftRequest = () => { if (!canCloseShift) setShowAuthModal(true); else setStep('CLOSE_SHIFT'); setShowMenu(false); };
    const handleAuthSuccess = () => { setShowAuthModal(false); setStep('CLOSE_SHIFT'); setShowMenu(false); };
    
    // --- BLIND CLOSE LOGIC ---
    const handleConfirmCloseShift = () => {
        if (!cashDrawer) return;
        try {
            // 1. Calcular Esperado
            const currentShiftTransactions = allTransactions.filter(t => t.shiftId === cashDrawer.shiftId && t.status === 'COMPLETED');
            const expectedTotals: Record<string, number> = {};
            
            // Inicializar
            PAYMENT_TYPES_LIST.forEach(pt => expectedTotals[pt] = 0);
            
            // Sumar ventas
            currentShiftTransactions.forEach(tx => {
                const rate = tx.exchangeRateSnapshot;
                tx.payments.forEach(p => {
                    let amount = p.amount;
                    // Normalizar a la moneda "nativa" del método (Ej: USD para EFECTIVO_USD)
                    if (isForeignPayment(p.type)) amount = p.amount / rate;
                    expectedTotals[p.type] = (expectedTotals[p.type] || 0) + amount;
                });
            });

            // 2. Generar Reporte PDF
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, 200] });
            let y = 10;
            
            doc.setFontSize(12); doc.setFont("helvetica", "bold");
            doc.text("CIERRE DE TURNO", 40, y, { align: 'center' }); y+=5;
            doc.setFontSize(8); doc.setFont("helvetica", "normal");
            doc.text(`ID: ${cashDrawer.shiftId}`, 40, y, { align: 'center' }); y+=5;
            doc.text(new Date().toLocaleString(), 40, y, { align: 'center' }); y+=5;
            doc.text(`Usuario: ${currentUser?.username}`, 40, y, { align: 'center' }); y+=10;

            doc.setFontSize(9); doc.setFont("helvetica", "bold");
            doc.text("METODO", 5, y); doc.text("SISTEMA", 45, y, { align: 'right' }); doc.text("REAL", 75, y, { align: 'right' }); 
            y+=5;
            doc.line(5, y-1, 75, y-1);

            doc.setFontSize(8); doc.setFont("helvetica", "normal");
            
            let totalDiff = 0;

            PAYMENT_TYPES_LIST.forEach(pt => {
                const declared = parseFloat(countedAmounts[pt] || '0');
                const system = expectedTotals[pt] || 0;
                const diff = declared - system;
                totalDiff += isForeignPayment(pt) ? diff * exchangeRate : diff;

                if (system > 0 || declared > 0) {
                    const symbol = isForeignPayment(pt) ? '$' : 'Bs';
                    doc.text(pt.replace('EFECTIVO_', '').substring(0,10), 5, y);
                    doc.text(`${symbol}${system.toFixed(2)}`, 45, y, { align: 'right' });
                    doc.text(`${symbol}${declared.toFixed(2)}`, 75, y, { align: 'right' });
                    y+=4;
                    if (Math.abs(diff) > 0.01) {
                        doc.setFont("helvetica", "italic");
                        doc.text(`Dif: ${symbol}${diff.toFixed(2)}`, 75, y, { align: 'right' });
                        doc.setFont("helvetica", "normal");
                        y+=4;
                    }
                }
            });

            y+=5;
            doc.line(5, y, 75, y); y+=5;
            doc.setFont("helvetica", "bold");
            if (Math.abs(totalDiff) < 1) {
                doc.text("CUADRE PERFECTO", 40, y, {align:'center'});
            } else {
                doc.text(`DIF. TOTAL (Bs): ${totalDiff.toFixed(2)}`, 40, y, {align:'center'});
            }
            
            if (closeReason) {
                y+=8;
                doc.setFont("helvetica", "normal");
                doc.text(`Nota: ${closeReason}`, 5, y, { maxWidth: 70 });
            }

            // En lugar de window.open directo, usamos el modal
            setPdfReady({ doc, filename: `Cierre_${cashDrawer.shiftId}.pdf` });

            // 3. Cerrar
            closeShift();
            setStep('OPEN_DRAWER');
            setCountedAmounts({});
            setCloseReason('');
            showToast("Turno cerrado y reporte generado", "SUCCESS");
            playSound('SUCCESS');

        } catch (e) {
            console.error(e);
            showToast("Error al cerrar turno", "ERROR");
        }
    };

    if (!cashDrawer?.isOpen && step !== 'OPEN_DRAWER') {
        setStep('OPEN_DRAWER');
    }

    return (
        <div className="h-full flex flex-col bg-gray-50 dark:bg-slate-900 overflow-hidden relative">
            {showAuthModal && ( <SupervisorModal permission='POS_CLOSE_SHIFT' onSuccess={handleAuthSuccess} onClose={() => setShowAuthModal(false)} /> )}

            <AnimatePresence>
                {pdfReady && (
                    <PdfActionModal 
                        doc={pdfReady.doc} 
                        filename={pdfReady.filename} 
                        onClose={() => setPdfReady(null)} 
                    />
                )}
            </AnimatePresence>

            {/* CUSTOMER SELECTOR MODAL */}
            <AnimatePresence>
                {showCustomerModal && (
                    <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm">
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-md rounded-[2rem] p-6 shadow-2xl flex flex-col max-h-[85vh]">
                            <div className="flex justify-between items-center mb-4">
                                <h3 className="text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight">Asignar Cliente</h3>
                                <div className="flex gap-2">
                                    <button 
                                        onClick={() => setShowLoyaltyInfo(true)}
                                        className="bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 active:scale-95 transition-all"
                                    >
                                        <span className="material-icons text-sm">stars</span>
                                        Ver Niveles
                                    </button>
                                    <button onClick={() => setShowCustomerModal(false)} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center"><span className="material-icons text-gray-500 text-sm">close</span></button>
                                </div>
                            </div>
                            
                            <div className="bg-gray-100 dark:bg-slate-800 p-3 rounded-2xl mb-4 flex items-center">
                                <span className="material-icons text-gray-400 mr-2">search</span>
                                <input value={customerSearch} onChange={e => setCustomerSearch(e.target.value)} placeholder="Buscar cliente..." className="bg-transparent w-full outline-none font-bold text-slate-700 dark:text-white" autoFocus />
                            </div>

                            <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 mb-4">
                                <button onClick={() => handleSelectCustomer({ id: 0, name: 'Cliente General', docId: '-', totalSpent: 0 } as Customer)} className="w-full text-left p-3 rounded-xl hover:bg-gray-50 dark:hover:bg-slate-800 border border-transparent hover:border-gray-200 dark:hover:border-slate-700 flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-full bg-gray-200 flex items-center justify-center"><span className="material-icons text-gray-500">person_off</span></div>
                                    <div><p className="font-bold text-sm text-slate-700 dark:text-white">Cliente General</p><p className="text-[10px] text-gray-400">Sin descuento</p></div>
                                </button>
                                {filteredCustomers.map(c => {
                                    const tier = getLoyaltyTier((c.totalSpent || 0) / exchangeRate);
                                    const hasDebt = (c.currentDebt || 0) > 0.01;
                                    return (
                                        <button key={c.id} onClick={() => handleSelectCustomer(c)} className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 transition-all ${hasDebt ? 'border-red-200 bg-red-50 hover:bg-red-100 dark:bg-red-900/10 dark:border-red-900' : 'border-gray-100 bg-white hover:bg-indigo-50 dark:bg-slate-800 dark:border-slate-800 dark:hover:bg-slate-700'}`}>
                                            <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white ${tier.color}`}>
                                                <span className="material-icons text-sm">{tier.icon}</span>
                                            </div>
                                            <div className="flex-1">
                                                <p className="font-bold text-sm text-slate-800 dark:text-white flex items-center gap-2">
                                                    {c.name}
                                                    {hasDebt && <span className="text-[10px] bg-red-500 text-white px-2 py-0.5 rounded-full animate-pulse">DEUDA</span>}
                                                </p>
                                                <p className="text-[10px] text-gray-400 font-mono">{c.docId}</p>
                                                {/* Credit Badge */}
                                                {(c.currentDebt || 0) > 0 && (
                                                    <div className="flex items-center gap-1 mt-1">
                                                        <span className="text-[9px] bg-slate-100 dark:bg-slate-700 px-1 rounded text-slate-500 font-bold">Límite: {formatValue(c.creditLimit!)}</span>
                                                        {(c.currentDebt || 0) > 0 && <span className="text-[9px] text-red-500 font-bold">Debe: {formatValue(c.currentDebt!)}</span>}
                                                    </div>
                                                )}
                                            </div>
                                            {tier.discount > 0 && <span className="text-[10px] font-black bg-emerald-100 text-emerald-600 px-2 py-1 rounded">-{tier.discount}%</span>}
                                        </button>
                                    );
                                })}
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* LOYALTY TIERS INFO MODAL */}
            <AnimatePresence>
                {showLoyaltyInfo && (
                    <div className="fixed inset-0 z-[120] bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm">
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl relative">
                            <div className="flex justify-between items-center mb-6">
                                <h3 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight">Niveles de Fidelidad</h3>
                                <button onClick={() => setShowLoyaltyInfo(false)} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 text-gray-500 flex items-center justify-center">
                                    <span className="material-icons text-sm">close</span>
                                </button>
                            </div>

                            <p className="text-xs text-gray-500 mb-4 text-center">Acumula compras para subir de nivel y obtener descuentos automáticos.</p>

                            <div className="space-y-3">
                                {/* Sort descending by requirement */}
                                {[...LOYALTY_TIERS].sort((a,b) => b.min - a.min).map((tier) => (
                                    <div key={tier.name} className="flex items-center p-3 rounded-xl border border-gray-100 dark:border-slate-800 bg-gray-50 dark:bg-slate-800/50">
                                        <div className={`w-12 h-12 rounded-full flex items-center justify-center text-white shadow-lg ${tier.color}`}>
                                            <span className="material-icons text-xl">{tier.icon}</span>
                                        </div>
                                        <div className="ml-4 flex-1">
                                            <h4 className="font-bold text-sm text-slate-800 dark:text-white uppercase">{tier.name}</h4>
                                            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">
                                                Compras &gt; ${tier.min}
                                            </p>
                                        </div>
                                        <div className="text-right">
                                            <span className="block text-xl font-black text-emerald-500">{tier.discount}%</span>
                                            <span className="text-[8px] font-bold text-gray-400 uppercase">Descuento</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            
                            <div className="mt-6 text-center">
                                <button onClick={() => setShowLoyaltyInfo(false)} className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-6 py-3 rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-slate-200 transition-colors">
                                    Entendido
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Header POS */}
            {step !== 'OPEN_DRAWER' && (
                <div className="flex justify-between items-center p-3 bg-white dark:bg-slate-800 shadow-sm z-20 flex-shrink-0">
                    <div className="flex items-center gap-2">
                        <button onClick={() => setShowMenu(!showMenu)} className="p-2 rounded-xl bg-gray-100 dark:bg-slate-700 hover:bg-gray-200 transition-colors">
                             <span className="material-icons text-gray-600 dark:text-white">menu</span>
                        </button>
                        
                        {/* PARKED ORDERS BUTTON */}
                        <button 
                            onClick={() => { setShowParkedListModal(true); setShowMenu(false); }}
                            className={`p-2 rounded-xl flex items-center gap-1 transition-all ${parkedCount > 0 ? 'bg-orange-100 dark:bg-orange-900/30 text-orange-600' : 'bg-gray-100 dark:bg-slate-700 text-gray-400'}`}
                        >
                            <span className="material-icons text-sm">pause_circle</span>
                            {parkedCount > 0 && <span className="text-xs font-bold">{parkedCount}</span>}
                        </button>

                        <div>
                            <h2 className="text-xl font-bold text-slate-800 dark:text-white leading-none tracking-tight">CAJA</h2>
                            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Turno #{cashDrawer?.shiftId?.slice(-4) || '----'}</p>
                        </div>
                    </div>
                    
                    {/* Menu Dropdown */}
                    <AnimatePresence>
                        {showMenu && (
                            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="absolute top-14 left-3 bg-white dark:bg-slate-800 shadow-xl rounded-2xl border border-gray-100 dark:border-slate-700 p-2 z-50 min-w-[200px]">
                                <button onClick={handleCloseShiftRequest} className="w-full text-left p-3 rounded-xl hover:bg-red-50 text-red-600 font-bold text-xs flex items-center gap-2">
                                    <span className="material-icons text-sm">lock</span> Cerrar Turno
                                </button>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    <div className="flex bg-gray-100 dark:bg-slate-700 p-1 rounded-lg">
                         <button onClick={() => setCurrencyMode('VES')} className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${currencyMode === 'VES' ? 'bg-white dark:bg-slate-600 shadow text-indigo-600 dark:text-white' : 'text-gray-400'}`}>Bs</button>
                         <button onClick={() => setCurrencyMode('USD')} className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${currencyMode === 'USD' ? 'bg-white dark:bg-slate-600 shadow text-green-600 dark:text-white' : 'text-gray-400'}`}>$</button>
                    </div>
                </div>
            )}

            {/* CATALOG STEP */}
            {step === 'CATALOG' && (
                <div className="flex-1 flex flex-col overflow-hidden relative">
                    <div className="p-3 bg-white dark:bg-slate-800 border-b border-gray-100 dark:border-slate-700 flex gap-2 flex-shrink-0">
                        <div className="flex-1 bg-gray-100 dark:bg-slate-900 rounded-xl flex items-center px-3">
                            <span className="material-icons text-gray-400">search</span>
                            <input 
                                className="w-full bg-transparent p-3 outline-none font-medium text-sm placeholder-gray-400" 
                                placeholder="Buscar producto..." 
                                value={searchTerm} 
                                onChange={e => setSearchTerm(e.target.value)} 
                                enterKeyHint="search"
                                onKeyDown={(e) => {
                                    if(e.key === 'Enter' && filteredProducts.length > 0) {
                                        e.preventDefault();
                                        handleProductClick(filteredProducts[0]);
                                        setSearchTerm(''); // Clear after adding
                                    }
                                }}
                            />
                        </div>
                        
                        {/* BOTÓN SOLO OFERTA (NUEVO) */}
                        <button 
                            onClick={() => setShowOffersOnly(!showOffersOnly)}
                            className={`w-12 rounded-xl flex items-center justify-center transition-colors ${showOffersOnly ? 'bg-yellow-100 text-yellow-600 shadow-md' : 'bg-gray-100 text-gray-400 hover:bg-gray-200'}`}
                            title="Solo Ofertas"
                        >
                            <span className="material-icons">local_offer</span>
                        </button>

                        <button onClick={() => setShowCamera(true)} className="w-12 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center hover:bg-indigo-100 transition-colors"><span className="material-icons">qr_code_scanner</span></button>
                    </div>
                    
                    <div className="flex-1 overflow-y-auto p-3 custom-scrollbar pb-36">
                        
                        {/* 🔥 HOT KEYS (TOP VENTAS) */}
                        {!searchTerm && topProducts.length > 0 && !showOffersOnly && (
                            <div className="mb-6">
                                <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3 flex items-center gap-1">
                                    <span className="material-icons text-sm text-orange-500">local_fire_department</span> Top Ventas
                                </h3>
                                <div className="grid grid-cols-3 gap-3">
                                    {topProducts.map((p, idx) => {
                                        const gradients = [
                                            'from-orange-400 to-red-500', 
                                            'from-purple-500 to-indigo-600', 
                                            'from-blue-400 to-cyan-500', 
                                            'from-emerald-400 to-green-600',
                                            'from-pink-500 to-rose-500',
                                            'from-amber-400 to-orange-500'
                                        ];
                                        const bgClass = gradients[idx % gradients.length];

                                        return (
                                            <button 
                                                key={p.id} 
                                                onClick={() => handleProductClick(p)} 
                                                className={`bg-gradient-to-br ${bgClass} p-3 rounded-2xl shadow-lg active:scale-95 transition-all text-white flex flex-col items-start justify-between min-h-[80px] relative overflow-hidden`}
                                            >
                                                <span className="relative z-10 font-bold text-xs text-left leading-tight line-clamp-2">{p.name}</span>
                                                <span className="relative z-10 text-[10px] font-medium opacity-90 mt-2 bg-black/20 px-2 py-0.5 rounded-lg backdrop-blur-sm">
                                                    {formatProductPrice(p.price)}
                                                </span>
                                                <div className="absolute -bottom-2 -right-2 w-10 h-10 bg-white/20 rounded-full blur-md"></div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                            {filteredProducts.map(p => (
                                <div key={p.id} onClick={() => handleProductClick(p)} className="bg-white dark:bg-slate-800 p-3 rounded-2xl border border-gray-100 dark:border-slate-700 shadow-sm active:scale-95 transition-all cursor-pointer relative overflow-hidden group hover:shadow-md">
                                     {p.stock <= 0 && <div className="absolute inset-0 bg-white/60 dark:bg-black/60 z-10 flex items-center justify-center"><span className="text-[10px] font-bold text-red-600 bg-red-100 px-2 py-1 rounded uppercase">AGOTADO</span></div>}
                                     {p.isOffer && (
                                         <div className="absolute top-2 right-2 z-10">
                                             <span className="text-[8px] font-bold bg-yellow-400 text-yellow-900 px-2 py-0.5 rounded-full shadow-sm">OFERTA</span>
                                         </div>
                                     )}
                                     <div className="h-28 bg-gray-50 dark:bg-slate-700 rounded-xl mb-3 overflow-hidden">
                                         {p.image ? <img src={p.image} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" /> : <div className="w-full h-full flex items-center justify-center text-gray-300"><span className="material-icons text-3xl">inventory_2</span></div>}
                                     </div>
                                     <h4 className="font-bold text-sm text-gray-800 dark:text-white leading-tight mb-1 truncate">{p.name}</h4>
                                     <div className="flex justify-between items-center mt-1">
                                         <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">{p.sku}</span>
                                         <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{formatProductPrice(p.price)}</span>
                                     </div>
                                </div>
                            ))}
                        </div>
                        {filteredProducts.length === 0 && (
                            <div className="text-center py-10 opacity-50">
                                <span className="material-icons text-4xl text-gray-300">search_off</span>
                                <p className="text-xs font-bold text-gray-400 mt-2">Sin productos encontrados</p>
                            </div>
                        )}
                    </div>

                    {/* Cart Preview Bar */}
                    {cart.length > 0 && (
                        <div onClick={() => setStep('CART')} className="absolute bottom-24 left-3 right-3 bg-slate-900 dark:bg-indigo-600 text-white p-4 rounded-2xl shadow-xl shadow-slate-900/20 flex justify-between items-center cursor-pointer active:scale-[0.98] transition-all z-20">
                             <div className="flex items-center gap-4">
                                 <div className="bg-white/20 w-10 h-10 rounded-full flex items-center justify-center font-bold">{cart.reduce((a,b)=>a+b.quantity,0)}</div>
                                 <div className="text-sm">
                                     <p className="font-bold">Ver Carrito</p>
                                     <p className="text-slate-300 text-xs font-medium">Total Estimado</p>
                                 </div>
                             </div>
                             <div className="flex items-center gap-3">
                                 <div className="text-xl font-bold tracking-tight">{formatValue(totals.totalBs)}</div>
                                 <span className="material-icons">chevron_right</span>
                             </div>
                        </div>
                    )}
                </div>
            )}

            {/* CART STEP */}
            {step === 'CART' && (
                <div className="flex-1 flex flex-col bg-white dark:bg-slate-900">
                    <div className="p-4 border-b border-gray-100 dark:border-slate-800 flex justify-between items-center flex-shrink-0">
                        <button onClick={() => setStep('CATALOG')} className="w-10 h-10 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center hover:bg-gray-200 transition-colors"><span className="material-icons text-gray-600 dark:text-white">arrow_back</span></button>
                        <h3 className="font-bold text-lg dark:text-white tracking-tight">Carrito</h3>
                        <button onClick={() => clearCart()} className="text-red-500 text-xs font-bold uppercase tracking-wide px-2 py-1 rounded hover:bg-red-50 transition-colors">VACIAR</button>
                    </div>

                    <div className="flex-1 overflow-y-auto custom-scrollbar">
                         {/* CUSTOMER SELECTOR IN CART */}
                         <div className="px-4 pt-4">
                             <button onClick={() => setShowCustomerModal(true)} className="w-full bg-indigo-50 dark:bg-slate-800 p-3 rounded-2xl flex items-center justify-between border border-indigo-100 dark:border-slate-700 active:scale-95 transition-all">
                                 <div className="flex items-center gap-3">
                                     {activeOrder?.customer ? (
                                         <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white ${totals.activeTier.color}`}>
                                             <span className="material-icons text-sm">{totals.activeTier.icon}</span>
                                         </div>
                                     ) : (
                                         <div className="w-10 h-10 rounded-full bg-white dark:bg-slate-700 flex items-center justify-center text-gray-400">
                                             <span className="material-icons">person_add</span>
                                         </div>
                                     )}
                                     <div className="text-left">
                                         <p className="font-bold text-sm text-slate-800 dark:text-white">{activeOrder?.customer?.name || 'Asignar Cliente'}</p>
                                         <p className="text-[10px] text-gray-500 font-bold uppercase">{activeOrder?.customer ? `Nivel ${totals.activeTier.name}` : 'Seleccionar para descuentos'}</p>
                                     </div>
                                 </div>
                                 <span className="material-icons text-indigo-400">chevron_right</span>
                             </button>
                             
                             {/* DEBT ALERT IN CART */}
                             {activeOrder?.customer && (activeOrder.customer.currentDebt || 0) > 0.01 && (
                                <motion.div 
                                    initial={{ opacity: 0, height: 0 }} 
                                    animate={{ opacity: 1, height: 'auto' }}
                                    className="mt-2 bg-red-100 dark:bg-red-900/30 border border-red-200 dark:border-red-900 rounded-xl p-3 flex items-center justify-between"
                                >
                                    <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
                                        <span className="material-icons animate-pulse">warning</span>
                                        <div>
                                            <p className="text-xs font-bold uppercase">Deuda Pendiente</p>
                                            <p className="text-sm font-black">{formatValue(activeOrder.customer.currentDebt || 0)}</p>
                                        </div>
                                    </div>
                                    {onChangeView && (
                                        <button 
                                            onClick={() => onChangeView('receivables')}
                                            className="bg-red-600 text-white px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase shadow-sm"
                                        >
                                            Ver
                                        </button>
                                    )}
                                </motion.div>
                             )}
                         </div>

                         <div className="p-4 space-y-3">
                            {cart.map(item => {
                                const isWholesale = item.appliedPrice && item.appliedPrice < item.price;
                                return (
                                    <div key={item.id} className={`flex gap-3 items-center p-3 rounded-2xl border transition-all ${isWholesale ? 'bg-orange-50 border-orange-100 dark:bg-slate-800 dark:border-slate-600' : 'bg-gray-50 dark:bg-slate-800 border-transparent hover:border-gray-200'}`}>
                                        <div className="w-14 h-14 bg-white dark:bg-slate-700 rounded-xl overflow-hidden flex-shrink-0 border border-gray-100 dark:border-slate-700">
                                            {item.image ? <img src={item.image} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center"><span className="material-icons text-gray-300">inventory_2</span></div>}
                                        </div>
                                        <div className="flex-1">
                                            <h4 className="font-bold text-sm text-gray-800 dark:text-white line-clamp-1">{item.name}</h4>
                                            <div className="flex items-center gap-2">
                                                <p className="text-xs text-indigo-600 font-bold mt-0.5">{formatProductPrice(item.appliedPrice || item.price)}</p>
                                                {isWholesale && (
                                                    <span className="text-[9px] font-black bg-orange-100 text-orange-600 px-1.5 py-0.5 rounded uppercase">Mayor</span>
                                                )}
                                                {/* VISUAL INDICATOR FOR LOWER PRICE */}
                                                {item.lastPrice && item.price < item.lastPrice && (
                                                    <span className="text-[9px] font-bold text-red-500 bg-red-50 px-1.5 py-0.5 rounded flex items-center gap-1">
                                                        <span className="material-icons text-[10px]">trending_down</span>
                                                        Bajó de ${item.lastPrice}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        
                                        <div className="flex items-center gap-1 bg-gray-50 dark:bg-slate-700 rounded-xl p-1 shadow-inner">
                                            <button onClick={() => handleUpdateQuantity(item.id, -1)} className="w-8 h-8 flex items-center justify-center text-gray-500 hover:bg-white dark:hover:bg-slate-600 rounded-lg transition-all active:scale-90"><span className="material-icons text-xs">remove</span></button>
                                            <input 
                                                type="number" 
                                                inputMode="numeric"
                                                min="1"
                                                value={item.quantity}
                                                onChange={(e) => {
                                                    const val = parseInt(e.target.value);
                                                    if (!isNaN(val) && val > 0) {
                                                        handleUpdateQuantity(item.id, val - item.quantity);
                                                    }
                                                }}
                                                onFocus={(e) => e.target.select()}
                                                className="w-12 text-center bg-transparent font-black text-sm outline-none dark:text-white p-0 appearance-none"
                                            />
                                            <button onClick={() => handleUpdateQuantity(item.id, 1)} className="w-8 h-8 flex items-center justify-center text-indigo-600 hover:bg-white dark:hover:bg-indigo-900/30 rounded-lg transition-all active:scale-90"><span className="material-icons text-xs">add</span></button>
                                        </div>
                                    </div>
                                );
                            })}
                         </div>

                         {/* SUMMARY */}
                         <div className="p-4 pb-36 space-y-3">
                            <div className="bg-gray-50 dark:bg-slate-950 p-5 rounded-3xl space-y-2 border border-gray-100 dark:border-slate-800">
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-500 font-medium">Subtotal</span>
                                    <span className="font-bold dark:text-white">{formatValue(totals.subtotalBs + totals.taxBs + totals.discountAmountBs)}</span>
                                </div>
                                {totals.discountAmountBs > 0 && (
                                    <div className="flex justify-between text-sm text-emerald-600">
                                        <span className="font-bold flex items-center gap-1">
                                            <span className="material-icons text-[10px]">stars</span>
                                            Desc. {totals.activeTier.name} ({totals.discountPercent}%)
                                        </span>
                                        <span className="font-bold">-{formatValue(totals.discountAmountBs)}</span>
                                    </div>
                                )}
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-500 font-medium">IVA ({(companySettings?.ivaRate || 16)}%)</span>
                                    <span className="font-bold dark:text-white">{formatValue(totals.taxBs)}</span>
                                </div>
                                <div className="flex justify-between text-xl font-bold text-indigo-600 border-t border-gray-200 dark:border-slate-800 pt-3 tracking-tight">
                                    <span>Total</span>
                                    <span>{formatValue(totals.totalBs)}</span>
                                </div>
                            </div>
                            
                            <div className="flex gap-2">
                                <button 
                                    onClick={handleParkOrder}
                                    className="flex-1 py-4 bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400 rounded-xl font-bold uppercase text-[10px] active:scale-95 transition-all flex flex-col items-center gap-1"
                                >
                                    <span className="material-icons text-lg">pause_circle</span>
                                    Poner en Espera
                                </button>
                                
                                <button 
                                    onClick={() => { 
                                        if (!activeOrder?.customer) {
                                            showToast("Debe asignar un cliente para continuar", "ERROR");
                                            vibrate(50);
                                            setShowCustomerModal(true);
                                            return;
                                        }
                                        setCurrentPayments([]); 
                                        setStep('PAYMENT'); 
                                    }} 
                                    className={`flex-[2] py-4 rounded-xl font-bold uppercase tracking-widest text-sm shadow-xl active:scale-95 transition-all ${!activeOrder?.customer ? 'bg-slate-700 text-white shadow-slate-500/30' : 'bg-indigo-600 text-white shadow-indigo-200/50'}`}
                                >
                                    {!activeOrder?.customer ? 'Asignar Cliente' : 'Procesar Pago'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* PAYMENT STEP */}
            {step === 'PAYMENT' && (
                <div className="flex-1 flex flex-col bg-white dark:bg-slate-900">
                    <div className="p-3 border-b border-gray-100 dark:border-slate-800 flex items-center gap-3 flex-shrink-0">
                         <button onClick={() => setStep('CART')} className="w-9 h-9 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center hover:bg-gray-200 transition-colors"><span className="material-icons text-gray-600 dark:text-white">arrow_back</span></button>
                         <h3 className="font-bold text-lg dark:text-white tracking-tight">Checkout</h3>
                    </div>
                    
                    <div className="flex-1 overflow-y-auto custom-scrollbar">
                        {/* 💰 Hybrid Payment Display */}
                        <div className="p-5 text-center bg-indigo-50 dark:bg-slate-800/50">
                            <p className="text-indigo-400 text-[10px] font-bold uppercase tracking-widest mb-1">Monto Restante</p>
                            <h2 className={`text-4xl font-black tracking-tight mb-2 ${remainingBalance > 0.01 ? 'text-indigo-900 dark:text-white' : 'text-emerald-500'}`}>
                                {remainingBalance > 0.01 ? `Bs. ${remainingBalance.toLocaleString('es-VE', {minimumFractionDigits: 2})}` : '¡Pagado!'}
                            </h2>
                            {remainingBalance > 0.01 && (
                                <div className="inline-block bg-white dark:bg-slate-700 px-4 py-1.5 rounded-full shadow-sm border border-indigo-100 dark:border-slate-600">
                                    <p className="text-indigo-600 dark:text-indigo-300 text-sm font-bold flex items-center gap-1">
                                        <span className="text-[10px] opacity-70 uppercase mr-1">Ref:</span> 
                                        $ {(remainingBalance / exchangeRate).toFixed(2)}
                                    </p>
                                </div>
                            )}
                        </div>

                        <div className="p-4 space-y-4 pb-36">
                            {/* Selector de Método de Pago */}
                            {remainingBalance > 0.01 && (
                                <div className="bg-gray-50 dark:bg-slate-950 p-4 rounded-2xl border border-gray-100 dark:border-slate-800">
                                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-2">Agregar Pago</label>
                                    <div className="grid grid-cols-3 gap-2 mb-4">
                                        {PAYMENT_TYPES_LIST.map(m => (
                                            <button key={m} onClick={() => setPaymentMethod(m)} className={`p-2 rounded-xl border text-[9px] font-bold uppercase tracking-wide transition-all truncate flex flex-col items-center gap-1 ${paymentMethod === m ? 'border-indigo-600 bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-300' : 'border-gray-200 text-gray-400 hover:border-gray-300 dark:border-slate-700'}`}>
                                                <span className="material-icons text-base">{m.includes('EFECTIVO') ? 'attach_money' : m === 'PUNTO_VENTA' ? 'credit_card' : m === 'CREDITO' ? 'assignment' : 'account_balance'}</span>
                                                {m.replace('_', ' ').replace('EFECTIVO', 'EFEC.')}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="grid grid-cols-2 gap-3 mb-3">
                                        <div className="relative">
                                            <span className={`absolute left-3 top-3 font-bold text-xs ${isCurrentMethodForeign ? 'text-emerald-500' : 'text-gray-400'}`}>
                                                {isCurrentMethodForeign ? '$' : 'Bs'}
                                            </span>
                                            <input 
                                                type="number" 
                                                value={amountInput} 
                                                onChange={e => setAmountInput(e.target.value)} 
                                                placeholder="Monto" 
                                                className={`w-full pl-7 p-3 bg-white dark:bg-slate-900 border rounded-xl font-bold outline-none transition-colors text-sm ${isCurrentMethodForeign ? 'border-emerald-200 text-emerald-600 focus:border-emerald-500' : 'border-gray-200 dark:border-slate-700 focus:border-indigo-500'}`} 
                                                enterKeyHint="next"
                                                onKeyDown={(e) => {
                                                    if(e.key === 'Enter') {
                                                        e.preventDefault();
                                                        // Auto focus reference input if needed, or submit if filled
                                                        const refInput = document.getElementById('pos-ref-input');
                                                        if(refInput) refInput.focus();
                                                    }
                                                }}
                                            />
                                        </div>
                                        <input 
                                            id="pos-ref-input"
                                            type="text" 
                                            value={referenceInput} 
                                            onChange={e => setReferenceInput(e.target.value)} 
                                            placeholder="Ref (Opcional)" 
                                            className="w-full p-3 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl font-bold outline-none focus:border-indigo-500 transition-colors text-sm" 
                                            enterKeyHint="done"
                                            onKeyDown={(e) => {
                                                if(e.key === 'Enter') {
                                                    e.preventDefault();
                                                    handleAddPayment();
                                                }
                                            }}
                                        />
                                    </div>
                                    <button onClick={handleAddPayment} disabled={!amountInput || parseFloat(amountInput) <= 0} className="w-full bg-indigo-100 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-300 py-3 rounded-xl font-bold uppercase text-xs hover:bg-indigo-200 transition-all disabled:opacity-50 flex items-center justify-center gap-2">
                                        <span className="material-icons text-sm">add_circle</span> Agregar Abono
                                    </button>
                                </div>
                            )}

                            {/* Lista de Pagos */}
                            <div>
                                <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2 ml-1">Pagos Registrados</h4>
                                {currentPayments.length === 0 ? <div className="text-center py-4 text-gray-400 text-xs italic border-2 border-dashed border-gray-100 rounded-xl">Sin pagos agregados</div> : (
                                    <div className="space-y-2">
                                        {currentPayments.map((p, idx) => (
                                            <div key={idx} className="flex justify-between items-center bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-100 dark:border-slate-700">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center"><span className="material-icons text-sm">check</span></div>
                                                    <div><p className="text-xs font-bold text-gray-800 dark:text-white uppercase">{p.type.replace('_', ' ')}</p>{p.reference && <p className="text-[9px] text-gray-400">Ref: {p.reference}</p>}</div>
                                                </div>
                                                <div className="flex items-center gap-3">
                                                    <div className="text-right">
                                                        {isForeignPayment(p.type) && (
                                                            <span className="block text-xs font-bold text-emerald-600 mb-0.5">
                                                                $ {(p.amount / exchangeRate).toFixed(2)}
                                                            </span>
                                                        )}
                                                        <span className="block font-bold text-sm text-slate-700 dark:text-white">Bs. {p.amount.toLocaleString('es-VE', {minimumFractionDigits: 2})}</span>
                                                    </div>
                                                    <button onClick={() => handleRemovePayment(idx)} className="text-red-400 hover:text-red-600"><span className="material-icons text-sm">delete</span></button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                            
                            <button onClick={processCheckout} disabled={remainingBalance > 0.01} className={`w-full py-3.5 rounded-xl font-bold uppercase tracking-widest text-xs shadow-xl transition-all mt-2 ${remainingBalance > 0.01 ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-emerald-600 text-white shadow-emerald-200/50 active:scale-95'}`}>
                                {remainingBalance > 0.01 ? `Falta por Pagar` : 'Confirmar Venta'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {step === 'OPEN_DRAWER' && ( <div className="flex-1 flex flex-col items-center justify-center p-6"><div className="bg-white dark:bg-slate-800 w-full max-w-sm p-8 rounded-[2rem] shadow-xl text-center"><h2 className="text-2xl font-bold mb-4 dark:text-white">Apertura</h2><input type="number" value={baseBs} onChange={e=>setBaseBs(e.target.value)} placeholder="Base Bs" className="w-full bg-gray-50 p-4 rounded-xl mb-4"/><input type="number" value={baseUsd} onChange={e=>setBaseUsd(e.target.value)} placeholder="Base $" className="w-full bg-gray-50 p-4 rounded-xl mb-4"/><button onClick={handleOpenShift} className="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold">Abrir</button></div></div> )}
            
            {step === 'SUCCESS' && selectedTx && ( 
                <div className="flex-1 flex flex-col items-center justify-center p-6 bg-emerald-50 dark:bg-slate-900">
                    <div className="bg-white dark:bg-slate-800 p-8 rounded-[2.5rem] shadow-2xl w-full max-w-sm text-center">
                        <div className="w-20 h-20 bg-emerald-100 dark:bg-emerald-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
                            <span className="material-icons text-4xl text-emerald-600 dark:text-emerald-400">check_circle</span>
                        </div>
                        <h2 className="text-2xl font-black text-slate-800 dark:text-white mb-2">¡Venta Exitosa!</h2>
                        <p className="text-slate-500 dark:text-slate-400 text-sm mb-6 font-medium">Factura #{selectedTx.correlative}</p>
                        
                        <div className="space-y-3">
                            <button onClick={sendWhatsAppReceipt} className="w-full bg-[#25D366] text-white py-3.5 rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg hover:brightness-105 transition-all">
                                <span className="material-icons text-lg">smartphone</span>
                                Enviar por WhatsApp
                            </button>
                            <button onClick={handlePrintReceipt} className="w-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-white py-3.5 rounded-xl font-bold flex items-center justify-center gap-2 transition-all">
                                <span className="material-icons text-lg">print</span>
                                Imprimir PDF
                            </button>
                            <button onClick={()=>{setStep('CATALOG');setSelectedTx(null);}} className="w-full text-indigo-600 dark:text-indigo-400 font-bold uppercase tracking-widest text-xs py-2 mt-2">
                                Nueva Venta
                            </button>
                        </div>
                    </div>
                </div> 
            )}

            {/* --- BLIND COUNT (ARQUEO A CIEGAS) UI - REDESIGNED --- */}
            {step === 'CLOSE_SHIFT' && (
                <div className="flex-1 flex flex-col bg-gray-50/50 dark:bg-slate-950 overflow-hidden">
                    <div className="p-4 bg-white dark:bg-slate-900 border-b border-gray-100 dark:border-slate-800 flex justify-between items-center shadow-sm shrink-0 z-10 sticky top-0">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 flex items-center justify-center">
                                <span className="material-icons">lock_clock</span>
                            </div>
                            <div>
                                <h3 className="font-black text-lg text-slate-800 dark:text-white leading-none">Cierre de Turno</h3>
                                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-1">Arqueo Ciego</p>
                            </div>
                        </div>
                        <button onClick={() => setStep('CATALOG')} className="w-10 h-10 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center hover:bg-gray-200 transition-colors">
                            <span className="material-icons text-gray-500">close</span>
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto px-4 py-6 custom-scrollbar">
                        <div className="max-w-5xl mx-auto space-y-6">
                            
                            <div className="bg-indigo-600 text-white p-6 rounded-[2rem] shadow-xl shadow-indigo-200/50 dark:shadow-none relative overflow-hidden">
                                <div className="relative z-10">
                                    <h4 className="text-xl font-black uppercase tracking-tight mb-2">Conteo de Caja</h4>
                                    <p className="text-indigo-100 text-sm font-medium opacity-90 max-w-md">
                                        Por seguridad, ingrese únicamente el dinero que ha contado físicamente en su gaveta. El sistema calculará automáticamente cualquier diferencia.
                                    </p>
                                </div>
                                <div className="absolute right-0 bottom-0 opacity-10">
                                    <span className="material-icons text-[150px]">calculate</span>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {PAYMENT_TYPES_LIST.map(pt => {
                                    const isForeign = isForeignPayment(pt);
                                    const icon = pt.includes('EFECTIVO') ? 'payments' : pt === 'PUNTO_VENTA' ? 'point_of_sale' : pt === 'ZELLE' ? 'qr_code_2' : 'credit_card';
                                    
                                    return (
                                        <div key={pt} className={`bg-white dark:bg-slate-900 p-5 rounded-[2rem] shadow-sm border-2 transition-all focus-within:ring-4 focus-within:border-indigo-500 ${isForeign ? 'border-emerald-100 dark:border-emerald-900/30' : 'border-gray-100 dark:border-slate-800'} relative group`}>
                                            <div className="flex justify-between items-start mb-4">
                                                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-sm ${isForeign ? 'bg-emerald-100 text-emerald-600' : 'bg-indigo-50 text-indigo-600'}`}>
                                                    <span className="material-icons text-2xl">{icon}</span>
                                                </div>
                                                <span className={`text-[10px] font-black px-2 py-1 rounded-lg uppercase tracking-wider ${isForeign ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-100 text-gray-500'}`}>
                                                    {isForeign ? 'Divisa ($)' : 'Local (Bs)'}
                                                </span>
                                            </div>
                                            
                                            <label className="text-xs font-bold text-gray-400 uppercase tracking-widest block mb-2">{pt.replace(/_/g, ' ')}</label>
                                            
                                            <div className="relative">
                                                <span className={`absolute left-0 top-1/2 -translate-y-1/2 text-lg font-bold ${isForeign ? 'text-emerald-500' : 'text-gray-400'}`}>
                                                    {isForeign ? '$' : 'Bs'}
                                                </span>
                                                <input 
                                                    type="number" 
                                                    inputMode="decimal"
                                                    placeholder="0.00" 
                                                    value={countedAmounts[pt] || ''}
                                                    onChange={e => setCountedAmounts({...countedAmounts, [pt]: e.target.value})}
                                                    className="w-full bg-transparent text-3xl font-black text-right outline-none text-slate-800 dark:text-white placeholder-gray-200 transition-all"
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] shadow-sm border border-gray-100 dark:border-slate-800">
                                <label className="flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">
                                    <span className="material-icons text-sm">edit_note</span> Observaciones del Cierre
                                </label>
                                <textarea 
                                    rows={3}
                                    value={closeReason}
                                    onChange={e => setCloseReason(e.target.value)}
                                    placeholder="Ingrese justificación de diferencias, billetes deteriorados, o notas para el supervisor..."
                                    className="w-full bg-gray-50 dark:bg-slate-950 border-none rounded-2xl p-4 text-sm font-medium text-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-indigo-100 transition-all resize-none placeholder-gray-400"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="p-4 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-t border-gray-100 dark:border-slate-800 shrink-0 z-20">
                        <div className="max-w-5xl mx-auto">
                            <button 
                                onClick={handleConfirmCloseShift}
                                className="w-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-4 rounded-2xl font-black uppercase tracking-widest text-sm shadow-xl hover:scale-[1.01] active:scale-[0.98] transition-all flex items-center justify-center gap-3"
                            >
                                <span className="material-icons">lock</span>
                                Finalizar Turno y Generar Reporte
                            </button>
                        </div>
                    </div>
                </div>
            )}
            
            {/* Fix: Removed non-existent property 'barcode2' from product search criteria in camera scan handler */}
            {showCamera && <CameraScanner onScan={(code) => { const prod = products.find(p => p.sku === code || p.additionalSkus?.includes(code)); if(prod) handleProductClick(prod); else showToast("No encontrado", "ERROR"); setShowCamera(false); }} onClose={() => setShowCamera(false)} />}

            {/* CREATE PARKED ORDER MODAL (NEW) */}
            <AnimatePresence>
                {showParkInputModal && (
                    <div className="fixed inset-0 z-[200] bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm">
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl overflow-hidden">
                            <h3 className="text-xl font-black text-slate-800 dark:text-white mb-4 uppercase">Poner en Espera</h3>
                            <div className="space-y-4">
                                <div>
                                    <label className="text-[10px] font-bold text-gray-400 uppercase ml-1 block mb-1">Referencia</label>
                                    <input 
                                        value={parkReference} 
                                        onChange={e => setParkReference(e.target.value)}
                                        placeholder="Ej: Mesa 5, Juan Pérez..." 
                                        className="w-full bg-gray-50 dark:bg-slate-800 p-4 rounded-xl font-bold text-sm outline-none border border-transparent focus:border-indigo-500 transition-all" 
                                        autoFocus
                                        enterKeyHint="done"
                                        onKeyDown={(e) => {
                                            if(e.key === 'Enter') {
                                                e.preventDefault();
                                                confirmParkOrder();
                                            }
                                        }}
                                    />
                                </div>
                                <div className="flex gap-2">
                                    <button onClick={() => setShowParkInputModal(false)} className="flex-1 py-3 text-gray-400 font-bold uppercase text-xs hover:bg-gray-100 dark:hover:bg-slate-800 rounded-xl transition-colors">Cancelar</button>
                                    <button onClick={confirmParkOrder} className="flex-[2] bg-orange-500 text-white py-3 rounded-xl font-bold uppercase text-xs shadow-lg active:scale-95 transition-all">Guardar</button>
                                </div>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* PARKED ORDERS LIST MODAL */}
            <AnimatePresence>
                {showParkedListModal && (
                    <div className="fixed inset-0 z-[200] bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm">
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-md rounded-[2rem] p-6 shadow-2xl flex flex-col max-h-[85vh]">
                            <div className="flex justify-between items-center mb-4">
                                <h3 className="text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight">Facturas en Espera</h3>
                                <button onClick={() => setShowParkedListModal(false)} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center text-gray-500 hover:bg-gray-200">
                                    <span className="material-icons text-sm">close</span>
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto custom-scrollbar space-y-3">
                                {(Object.values(parkedOrders) as ParkedOrder[]).filter(o => o.id.startsWith('PARKED-')).length === 0 ? (
                                    <div className="text-center py-10 text-gray-400">
                                        <span className="material-icons text-4xl mb-2 opacity-50">pause_circle_outline</span>
                                        <p className="text-xs font-bold">No hay facturas en espera</p>
                                    </div>
                                ) : (
                                    (Object.values(parkedOrders) as ParkedOrder[]).filter(o => o.id.startsWith('PARKED-')).map(order => {
                                        const total = order.items.reduce((acc, i) => acc + (i.price * i.quantity), 0);
                                        return (
                                            <div key={order.id} className="bg-gray-50 dark:bg-slate-800 p-4 rounded-2xl border border-gray-100 dark:border-slate-700 flex justify-between items-center group">
                                                <div onClick={() => handleResumeOrder(order.id)} className="flex-1 cursor-pointer">
                                                    <h4 className="font-bold text-gray-800 dark:text-white text-sm">{order.name}</h4>
                                                    <p className="text-[10px] text-gray-500 font-medium">
                                                        {new Date(order.updatedAt).toLocaleTimeString()} • {order.items.length} items
                                                    </p>
                                                    <p className="text-xs font-black text-indigo-600 dark:text-indigo-400 mt-1">
                                                        Total Estimado: ${total.toFixed(2)}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <button onClick={() => handleResumeOrder(order.id)} className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 flex items-center justify-center hover:bg-emerald-100 transition-colors" title="Retomar">
                                                        <span className="material-icons text-sm">play_arrow</span>
                                                    </button>
                                                    <button onClick={(e) => handleDeleteClick(order.id, e)} className="w-8 h-8 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-500 flex items-center justify-center hover:bg-red-100 transition-colors" title="Eliminar">
                                                        <span className="material-icons text-sm">delete</span>
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* DELETE PARKED ORDER CONFIRMATION MODAL */}
            <AnimatePresence>
                {orderToDelete && (
                    <div className="fixed inset-0 z-[250] bg-black/80 flex items-center justify-center p-6 backdrop-blur-sm">
                        <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }} className="bg-white dark:bg-slate-900 w-full max-w-xs rounded-3xl p-6 shadow-2xl text-center">
                            <div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-4 text-red-600">
                                <span className="material-icons text-3xl">delete_forever</span>
                            </div>
                            <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-2">¿Eliminar Factura?</h3>
                            <p className="text-sm text-gray-500 mb-6">
                                Esta acción no se puede deshacer. Se perderán los items guardados.
                            </p>
                            <div className="flex gap-3">
                                <button onClick={() => setOrderToDelete(null)} className="flex-1 py-3 bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300 rounded-xl font-bold text-xs uppercase hover:bg-gray-200">Cancelar</button>
                                <button onClick={confirmDeleteOrder} className="flex-1 py-3 bg-red-600 text-white rounded-xl font-bold text-xs uppercase shadow-lg shadow-red-200/50 hover:bg-red-700 active:scale-95 transition-all">Eliminar</button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default POSModule;
