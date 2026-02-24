
import React, { useState, useMemo } from 'react';
import type { User, Product, CartItem, Supplier, PurchaseOrder } from '../types';
import { useStore } from '../store';
import { motion, AnimatePresence } from 'framer-motion';
import { jsPDF } from 'jspdf';

interface PurchasesModuleProps {
    currentUser?: User | null;
    showToast: (msg: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
}

const PurchasesModule: React.FC<PurchasesModuleProps> = ({ currentUser, showToast }) => {
    const { 
        products, suppliers, purchaseOrders, exchangeRate,
        addPurchaseOrder, addProduct, checkPermission, playSound, vibrate 
    } = useStore();

    const [activeTab, setActiveTab] = useState<'NEW' | 'HISTORY'>('NEW');
    
    // Form State
    const [supplierId, setSupplierId] = useState<number | ''>('');
    const [invoiceNumber, setInvoiceNumber] = useState('');
    const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
    const [notes, setNotes] = useState('');
    const [items, setItems] = useState<CartItem[]>([]);
    
    // Currency State for this specific invoice
    const [invoiceCurrency, setInvoiceCurrency] = useState<'VES' | 'USD'>('VES');

    // Product Search State
    const [searchTerm, setSearchTerm] = useState('');
    const [showSearch, setShowSearch] = useState(false);

    // Create Product Modal State
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [newProd, setNewProd] = useState<Partial<Product>>({
        name: '', sku: '', cost: 0, price: 0, markup1: 30, department: 'General', iva: false, stock: 0
    });

    // Helpers
    const canManage = checkPermission('PURCHASING_MANAGE');

    const filteredProducts = useMemo(() => {
        if (!searchTerm) return [];
        const lower = searchTerm.toLowerCase();
        return products.filter(p => 
            p.name.toLowerCase().includes(lower) || 
            p.sku.toLowerCase().includes(lower)
        ).slice(0, 5);
    }, [products, searchTerm]);

    // --- CURRENCY TOGGLE LOGIC ---
    const toggleCurrency = (targetCurrency: 'VES' | 'USD') => {
        if (targetCurrency === invoiceCurrency) return;

        // Convert existing items in the list
        const convertedItems = items.map(item => {
            let newCost = item.cost;
            if (targetCurrency === 'VES') {
                // USD -> VES
                newCost = item.cost * exchangeRate;
            } else {
                // VES -> USD
                newCost = item.cost / exchangeRate;
            }
            return { ...item, cost: parseFloat(newCost.toFixed(2)) };
        });

        setItems(convertedItems);
        setInvoiceCurrency(targetCurrency);
        vibrate(10);
    };

    const handleAddItem = (product: Product) => {
        const existing = items.find(i => i.id === product.id);
        if (existing) {
            setItems(items.map(i => i.id === product.id ? { ...i, quantity: i.quantity + 1 } : i));
        } else {
            // Determine initial cost based on current invoice currency mode
            // Assuming product.cost in DB is ALWAYS stored in base currency (USD usually)
            let initialCost = product.cost;
            if (invoiceCurrency === 'VES') {
                initialCost = product.cost * exchangeRate;
            }

            setItems([...items, { 
                ...product, 
                quantity: 1, 
                cost: parseFloat(initialCost.toFixed(2)) 
            }]);
        }
        setSearchTerm('');
        setShowSearch(false);
        playSound('BEEP');
    };

    const updateItem = (id: number, field: 'quantity' | 'cost', value: number) => {
        setItems(items.map(i => {
            if (i.id === id) {
                return { ...i, [field]: value };
            }
            return i;
        }));
    };

    const removeItem = (id: number) => {
        setItems(items.filter(i => i.id !== id));
    };

    const totals = useMemo(() => {
        const totalCost = items.reduce((acc, i) => acc + (i.cost * i.quantity), 0);
        const totalItems = items.reduce((acc, i) => acc + i.quantity, 0);
        return { totalCost, totalItems };
    }, [items]);

    // --- NEW PRODUCT CALCULATION LOGIC ---
    const handleNewProdCalc = (field: 'cost' | 'price' | 'markup', value: number) => {
        let n = { ...newProd };
        
        // Evitar NaN
        const val = isNaN(value) ? 0 : value;

        if (field === 'cost') {
            n.cost = val;
            // Si cambio costo, recalculad precio manteniendo el margen
            n.price = parseFloat((val * (1 + (n.markup1 || 0) / 100)).toFixed(2));
        } else if (field === 'markup') {
            n.markup1 = val;
            // Si cambio margen, recalcula precio basado en costo
            n.price = parseFloat(((n.cost || 0) * (1 + val / 100)).toFixed(2));
        } else if (field === 'price') {
            n.price = val;
            // Si cambio precio, recalcula margen basado en costo
            if (n.cost && n.cost > 0) {
                n.markup1 = parseFloat((((val - n.cost) / n.cost) * 100).toFixed(2));
            }
        }
        setNewProd(n);
    };

    const handleQuickCreate = async () => {
        if (!newProd.name || !newProd.sku) {
            showToast("Nombre y SKU son obligatorios", "ERROR");
            return;
        }

        // Convert input cost to Base Currency (USD) for storage if input was in VES
        let costToStore = Number(newProd.cost) || 0;
        let priceToStore = Number(newProd.price) || 0;

        if (invoiceCurrency === 'VES') {
            costToStore = costToStore / exchangeRate;
            priceToStore = priceToStore / exchangeRate;
        }

        const productToSave: Product = {
            id: Date.now(),
            sku: newProd.sku,
            name: newProd.name,
            description: '',
            price: priceToStore,
            priceWholesale: priceToStore, // Default same as retail initially
            cost: costToStore,
            stock: 0, // Stock starts at 0, purchase will add to it
            minStock: 5,
            maxStock: 100,
            department: newProd.department || 'General',
            iva: newProd.iva || false,
            isOffer: false,
            supplierId: supplierId ? Number(supplierId) : 0,
            type: 'SIMPLE',
            markup1: newProd.markup1 || 30
        };

        await addProduct(productToSave);
        
        // Add directly to cart (using the displayed currency value)
        const displayCost = Number(newProd.cost) || 0;
        setItems([...items, { ...productToSave, quantity: 1, cost: displayCost }]);
        
        setShowCreateModal(false);
        setNewProd({ name: '', sku: '', cost: 0, price: 0, markup1: 30, department: 'General', iva: false, stock: 0 });
        playSound('SUCCESS');
        showToast("Producto creado y agregado", "SUCCESS");
    };

    const handleSubmit = async () => {
        if (!supplierId) return showToast("Seleccione un proveedor", "ERROR");
        if (!invoiceNumber) return showToast("Ingrese el número de factura", "ERROR");
        if (items.length === 0) return showToast("Agregue productos a la compra", "ERROR");

        const selectedSupplier = suppliers.find(s => s.id === Number(supplierId));

        // NORMALIZE TO BASE CURRENCY (USD) BEFORE SAVING TO STORE
        // Store logic expects base currency for stock averaging and expenses
        const normalizedItems = items.map(item => ({
            ...item,
            cost: invoiceCurrency === 'VES' ? item.cost / exchangeRate : item.cost
        }));

        const totalCostNormalized = normalizedItems.reduce((acc, i) => acc + (i.cost * i.quantity), 0);

        const purchase: PurchaseOrder = {
            id: 0, // Generated by DB
            date,
            supplierId: Number(supplierId),
            supplierName: selectedSupplier?.name || 'Desconocido',
            items: normalizedItems,
            totalCost: totalCostNormalized, // Saved in USD
            totalItems: totals.totalItems,
            status: 'RECEIVED',
            invoiceNumber,
            notes: `${notes} (Original: ${invoiceCurrency} ${totals.totalCost.toLocaleString('es-VE', {minimumFractionDigits: 2})})`,
            user: currentUser?.username || 'Sistema'
        };

        await addPurchaseOrder(purchase);
        showToast("Compra registrada y stock actualizado", "SUCCESS");
        playSound('SUCCESS');
        
        // Reset Form
        setSupplierId('');
        setInvoiceNumber('');
        setNotes('');
        setItems([]);
        setActiveTab('HISTORY');
    };

    const printPurchase = (po: PurchaseOrder) => {
        try {
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
            let y = 20;

            doc.setFontSize(16); doc.setFont("helvetica", "bold");
            doc.text("RECEPCIÓN DE MERCANCÍA", 10, y);
            y += 10;

            doc.setFontSize(10); doc.setFont("helvetica", "normal");
            doc.text(`Proveedor: ${po.supplierName}`, 10, y);
            doc.text(`Fecha: ${new Date(po.date).toLocaleDateString()}`, 140, y);
            y += 6;
            doc.text(`Factura Nº: ${po.invoiceNumber}`, 10, y);
            doc.text(`Usuario: ${po.user}`, 140, y);
            y += 10;

            // Table Header
            doc.setFillColor(240, 240, 240);
            doc.rect(10, y, 190, 8, 'F');
            doc.setFont("helvetica", "bold");
            doc.text("Producto", 12, y + 6);
            doc.text("Cant", 110, y + 6, { align: 'center' });
            doc.text("Costo Unit ($)", 140, y + 6, { align: 'right' });
            doc.text("Total ($)", 190, y + 6, { align: 'right' });
            y += 10;

            doc.setFont("helvetica", "normal");
            po.items.forEach(item => {
                doc.text(item.name.substring(0, 45), 12, y);
                doc.text(item.quantity.toString(), 110, y, { align: 'center' });
                doc.text(item.cost.toFixed(2), 140, y, { align: 'right' });
                doc.text((item.cost * item.quantity).toFixed(2), 190, y, { align: 'right' });
                y += 7;
            });

            y += 5;
            doc.setFont("helvetica", "bold");
            doc.text(`TOTAL COSTO: $${po.totalCost.toFixed(2)}`, 190, y, { align: 'right' });

            window.open(doc.output('bloburl'), '_blank');
        } catch (e) {
            console.error(e);
            showToast("Error al imprimir", "ERROR");
        }
    };

    return (
        <div className="h-full flex flex-col bg-gray-50 dark:bg-slate-900 pb-20 overflow-hidden relative">
            
            {/* HEADER */}
            <div className="px-4 pt-4 pb-2 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md sticky top-0 z-10 border-b border-gray-100 dark:border-slate-800">
                <div className="flex justify-between items-center mb-4">
                    <div>
                        <h2 className="text-2xl font-bold text-gray-800 dark:text-white">Compras</h2>
                        <p className="text-xs font-bold text-gray-400 uppercase tracking-wide">Recepción de Facturas</p>
                    </div>
                </div>
                <div className="flex bg-gray-100 dark:bg-slate-800 p-1 rounded-xl mb-2">
                    <button onClick={() => setActiveTab('NEW')} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${activeTab === 'NEW' ? 'bg-white dark:bg-slate-700 text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>NUEVA COMPRA</button>
                    <button onClick={() => setActiveTab('HISTORY')} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${activeTab === 'HISTORY' ? 'bg-white dark:bg-slate-700 text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>HISTORIAL</button>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 custom-scrollbar py-4">
                {activeTab === 'NEW' ? (
                    <div className="space-y-4">
                        {/* FORM HEADER */}
                        <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700 space-y-3">
                            <div className="flex justify-between items-center mb-2">
                                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Moneda Factura</span>
                                <div className="flex bg-gray-100 dark:bg-slate-900 rounded-lg p-1">
                                    <button 
                                        onClick={() => toggleCurrency('VES')}
                                        className={`px-3 py-1 text-[10px] font-bold rounded-md transition-all ${invoiceCurrency === 'VES' ? 'bg-indigo-600 text-white shadow' : 'text-gray-500'}`}
                                    >
                                        Bs
                                    </button>
                                    <button 
                                        onClick={() => toggleCurrency('USD')}
                                        className={`px-3 py-1 text-[10px] font-bold rounded-md transition-all ${invoiceCurrency === 'USD' ? 'bg-emerald-600 text-white shadow' : 'text-gray-500'}`}
                                    >
                                        USD
                                    </button>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Proveedor</label>
                                    <select 
                                        value={supplierId} 
                                        onChange={e => setSupplierId(Number(e.target.value))}
                                        className="w-full bg-gray-50 dark:bg-slate-900 p-3 rounded-xl text-sm font-bold border-none outline-none"
                                    >
                                        <option value="">-- Seleccionar --</option>
                                        {suppliers.map(s => <option key={s.id} value={s.id}>{s.name} ({s.rif})</option>)}
                                    </select>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Nro Factura</label>
                                        <input 
                                            value={invoiceNumber} 
                                            onChange={e => setInvoiceNumber(e.target.value)} 
                                            className="w-full bg-gray-50 dark:bg-slate-900 p-3 rounded-xl text-sm font-bold border-none outline-none" 
                                            placeholder="Ej: 000123"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Fecha</label>
                                        <input 
                                            type="date"
                                            value={date} 
                                            onChange={e => setDate(e.target.value)} 
                                            className="w-full bg-gray-50 dark:bg-slate-900 p-3 rounded-xl text-sm font-bold border-none outline-none" 
                                        />
                                    </div>
                                </div>
                            </div>
                            <input 
                                value={notes} 
                                onChange={e => setNotes(e.target.value)} 
                                placeholder="Notas adicionales..." 
                                className="w-full bg-gray-50 dark:bg-slate-900 p-2 rounded-xl text-xs outline-none" 
                            />
                        </div>

                        {/* PRODUCT ADDER */}
                        <div className="relative z-20">
                            <div className="bg-indigo-50 dark:bg-indigo-900/20 p-3 rounded-2xl border border-indigo-100 dark:border-indigo-800 flex gap-2 items-center">
                                <div className="flex-1 flex items-center gap-2 bg-white dark:bg-slate-900 p-2 rounded-xl">
                                    <span className="material-icons text-indigo-400">search</span>
                                    <input 
                                        value={searchTerm}
                                        onChange={e => { setSearchTerm(e.target.value); setShowSearch(true); }}
                                        placeholder="Buscar producto para agregar..."
                                        className="flex-1 bg-transparent text-sm font-bold outline-none"
                                    />
                                </div>
                                <button 
                                    onClick={() => {
                                        setNewProd(prev => ({...prev, sku: searchTerm || ''}));
                                        setShowCreateModal(true);
                                    }}
                                    className="w-10 h-10 bg-indigo-600 text-white rounded-xl flex items-center justify-center shadow-lg active:scale-95 transition-all"
                                    title="Crear Nuevo Producto"
                                >
                                    <span className="material-icons">add_box</span>
                                </button>

                                {showSearch && filteredProducts.length > 0 && (
                                    <div className="absolute top-full left-0 right-0 mt-2 bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-gray-100 dark:border-slate-700 overflow-hidden z-30">
                                        {filteredProducts.map(p => (
                                            <div 
                                                key={p.id} 
                                                onClick={() => handleAddItem(p)}
                                                className="p-3 border-b border-gray-50 dark:border-slate-700 last:border-0 hover:bg-gray-50 dark:hover:bg-slate-700 cursor-pointer flex justify-between items-center"
                                            >
                                                <div>
                                                    <p className="font-bold text-sm text-gray-800 dark:text-white">{p.name}</p>
                                                    <p className="text-[10px] text-gray-400">SKU: {p.sku}</p>
                                                </div>
                                                <span className="material-icons text-indigo-500">add_circle</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* ITEMS LIST */}
                        <div className="space-y-3 pb-24">
                            {items.map((item, idx) => (
                                <div key={idx} className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-gray-100 dark:border-slate-700 shadow-sm">
                                    <div className="flex justify-between items-start mb-2">
                                        <h4 className="font-bold text-gray-800 dark:text-white text-sm">{item.name}</h4>
                                        <button onClick={() => removeItem(item.id)} className="text-red-400 hover:text-red-600"><span className="material-icons text-sm">close</span></button>
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="text-[9px] text-gray-400 font-bold uppercase">Cantidad</label>
                                            <div className="flex items-center gap-2 bg-gray-50 dark:bg-slate-900 rounded-lg p-1">
                                                <button onClick={() => updateItem(item.id, 'quantity', Math.max(1, item.quantity - 1))} className="w-6 h-6 flex items-center justify-center bg-white dark:bg-slate-800 rounded shadow-sm text-gray-500"><span className="material-icons text-xs">remove</span></button>
                                                <input 
                                                    type="number" 
                                                    value={item.quantity} 
                                                    onChange={e => updateItem(item.id, 'quantity', parseFloat(e.target.value) || 0)}
                                                    className="w-full text-center bg-transparent font-bold text-sm outline-none" 
                                                />
                                                <button onClick={() => updateItem(item.id, 'quantity', item.quantity + 1)} className="w-6 h-6 flex items-center justify-center bg-white dark:bg-slate-800 rounded shadow-sm text-indigo-500"><span className="material-icons text-xs">add</span></button>
                                            </div>
                                        </div>
                                        <div>
                                            <label className="text-[9px] text-gray-400 font-bold uppercase">Costo Unit. ({invoiceCurrency})</label>
                                            <input 
                                                type="number" 
                                                value={item.cost} 
                                                onChange={e => updateItem(item.id, 'cost', parseFloat(e.target.value) || 0)}
                                                className="w-full bg-gray-50 dark:bg-slate-900 p-2 rounded-lg text-sm font-bold text-right outline-none focus:ring-1 focus:ring-indigo-500" 
                                            />
                                        </div>
                                    </div>
                                    <div className="mt-2 text-right">
                                        <span className="text-[10px] text-gray-400 font-bold uppercase mr-2">Subtotal</span>
                                        <span className="font-black text-gray-800 dark:text-white">{(item.cost * item.quantity).toFixed(2)}</span>
                                    </div>
                                </div>
                            ))}
                            {items.length === 0 && (
                                <div className="text-center py-10 opacity-50">
                                    <span className="material-icons text-4xl text-gray-300">shopping_cart</span>
                                    <p className="text-xs font-bold text-gray-400 mt-2">Agregue productos a la factura</p>
                                </div>
                            )}
                        </div>

                    </div>
                ) : (
                    <div className="space-y-3 pb-20">
                        {purchaseOrders.length === 0 ? (
                            <div className="text-center py-10 opacity-50"><p>No hay compras registradas</p></div>
                        ) : purchaseOrders.map(po => (
                            <div key={po.id} className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm">
                                <div className="flex justify-between items-start mb-2">
                                    <div>
                                        <h4 className="font-bold text-gray-800 dark:text-white">{po.supplierName}</h4>
                                        <p className="text-xs text-gray-500">Factura: {po.invoiceNumber} • {new Date(po.date).toLocaleDateString()}</p>
                                    </div>
                                    <div className="text-right">
                                        <p className="font-black text-lg text-indigo-600 dark:text-indigo-400">$ {po.totalCost.toLocaleString('es-VE', {minimumFractionDigits: 2})}</p>
                                        <p className="text-[9px] text-gray-400 font-bold uppercase">{po.totalItems} Items</p>
                                    </div>
                                </div>
                                <div className="pt-2 border-t border-gray-100 dark:border-slate-700 flex justify-end">
                                    <button onClick={() => printPurchase(po)} className="text-xs font-bold text-indigo-500 flex items-center gap-1 hover:underline">
                                        <span className="material-icons text-sm">print</span> Imprimir
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* QUICK CREATE PRODUCT MODAL */}
            <AnimatePresence>
                {showCreateModal && (
                    <div className="fixed inset-0 z-[200] bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm">
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl">
                            <div className="flex justify-between items-center mb-4">
                                <h3 className="text-lg font-black text-slate-800 dark:text-white uppercase">Nuevo Producto Rápido</h3>
                                <button onClick={() => setShowCreateModal(false)} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center text-gray-500"><span className="material-icons text-sm">close</span></button>
                            </div>
                            <div className="space-y-3">
                                <input value={newProd.name} onChange={e => setNewProd({...newProd, name: e.target.value})} placeholder="Nombre Producto" className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl text-sm font-bold outline-none" autoFocus />
                                <div className="grid grid-cols-2 gap-3">
                                    <input value={newProd.sku} onChange={e => setNewProd({...newProd, sku: e.target.value})} placeholder="SKU / Código" className="bg-gray-50 dark:bg-slate-800 p-3 rounded-xl text-sm font-bold outline-none" />
                                    <select value={newProd.department} onChange={e => setNewProd({...newProd, department: e.target.value})} className="bg-gray-50 dark:bg-slate-800 p-3 rounded-xl text-sm font-bold outline-none">
                                        <option>General</option>
                                        <option>Alimentos</option>
                                        <option>Bebidas</option>
                                        <option>Limpieza</option>
                                        <option>Otros</option>
                                    </select>
                                </div>
                                <div className="grid grid-cols-3 gap-2">
                                    <div>
                                        <label className="text-[9px] font-bold text-gray-400 uppercase ml-1">Costo</label>
                                        <input 
                                            type="number" 
                                            value={newProd.cost} 
                                            onChange={e => handleNewProdCalc('cost', parseFloat(e.target.value))} 
                                            className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl text-sm font-bold outline-none" 
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[9px] font-bold text-gray-400 uppercase ml-1">% Ganancia</label>
                                        <input 
                                            type="number" 
                                            value={newProd.markup1} 
                                            onChange={e => handleNewProdCalc('markup', parseFloat(e.target.value))} 
                                            className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl text-sm font-bold outline-none text-indigo-600" 
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[9px] font-bold text-gray-400 uppercase ml-1">Precio</label>
                                        <input 
                                            type="number" 
                                            value={newProd.price} 
                                            onChange={e => handleNewProdCalc('price', parseFloat(e.target.value))} 
                                            className="w-full bg-gray-50 dark:bg-slate-800 p-3 rounded-xl text-sm font-bold outline-none" 
                                        />
                                    </div>
                                </div>
                                <label className="flex items-center gap-2 bg-gray-50 dark:bg-slate-800 p-3 rounded-xl">
                                    <input type="checkbox" checked={newProd.iva} onChange={e => setNewProd({...newProd, iva: e.target.checked})} className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500" />
                                    <span className="text-sm font-bold text-gray-600 dark:text-gray-300">Aplica IVA</span>
                                </label>
                                
                                <button onClick={handleQuickCreate} className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold uppercase text-xs shadow-lg active:scale-95 transition-all mt-2">
                                    Guardar y Agregar
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* TOTALS FOOTER (NEW MODE) */}
            {activeTab === 'NEW' && (
                <div className="absolute bottom-0 left-0 right-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-4 border-t border-gray-200 dark:border-slate-800 z-30 shadow-[0_-10px_40px_-15px_rgba(0,0,0,0.1)]">
                    <div className="flex justify-between items-center mb-3">
                        <span className="text-xs font-bold text-gray-500 uppercase">{totals.totalItems} Productos</span>
                        <span className="text-xl font-black text-indigo-600 dark:text-white">{invoiceCurrency} {totals.totalCost.toLocaleString('es-VE', {minimumFractionDigits: 2})}</span>
                    </div>
                    <button 
                        onClick={handleSubmit}
                        disabled={items.length === 0}
                        className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all disabled:opacity-50"
                    >
                        Procesar Compra
                    </button>
                </div>
            )}
        </div>
    );
};

export default PurchasesModule;
