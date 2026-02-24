
import React, { useState, useMemo } from 'react';
import { useStore } from '../store';
import type { Product, ViewName, ParkedOrder, CartItem } from '../types';
import { motion, AnimatePresence } from 'framer-motion';
import { PrinterService } from '../utils/printerService';

interface WaiterModuleProps {
    products: Product[];
    onChangeView: (view: ViewName) => void;
    showToast: (msg: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
}

const TABLES = Array.from({ length: 20 }, (_, i) => `Mesa ${i + 1}`);

const WaiterModule: React.FC<WaiterModuleProps> = ({ products, onChangeView, showToast }) => {
    const { parkedOrders, parkCurrentOrder, clearCart, activeCartId, switchCart, addToCart, removeItemFromCart, updateCartQuantity, playSound } = useStore();
    const [view, setView] = useState<'TABLES' | 'ORDER'>('TABLES');
    const [currentTable, setCurrentTable] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('Todos');

    // Get the current order based on the active cart ID (which should be the table ID)
    const currentOrder = parkedOrders[activeCartId] || { items: [] };
    const cart = currentOrder.items || [];

    const categories = useMemo(() => ['Todos', ...Array.from(new Set(products.map(p => p.department))).sort()], [products]);

    const filteredProducts = useMemo(() => {
        return products.filter(p => {
            const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) || p.sku.toLowerCase().includes(searchTerm.toLowerCase());
            const matchesCategory = selectedCategory === 'Todos' || p.department === selectedCategory;
            return matchesSearch && matchesCategory;
        });
    }, [products, searchTerm, selectedCategory]);

    const handleTableSelect = (tableId: string) => {
        // Switch context to this table
        switchCart(tableId);
        setCurrentTable(tableId);
        setView('ORDER');
        playSound('CLICK');
    };

    const handleSendToKitchen = async () => {
        if (cart.length === 0) {
            showToast("La orden está vacía", "ERROR");
            return;
        }
        
        // Save the order to parkedOrders (implicitly handled by store updates, but we ensure it's "parked")
        parkCurrentOrder(currentTable!);
        
        // Print Kitchen Ticket
        const orderData: ParkedOrder = {
            id: currentTable!,
            name: currentTable!,
            items: cart,
            updatedAt: Date.now(),
            customer: null
        };
        
        const printed = await PrinterService.printKitchenTicket(orderData);
        if (printed) {
            showToast("Enviado a Cocina", "SUCCESS");
            playSound('SUCCESS');
        } else {
            showToast("Orden guardada (Error de impresión)", "INFO");
        }
        
        setView('TABLES');
    };

    const handleChargeTable = () => {
        if (cart.length === 0) return;
        parkCurrentOrder(currentTable!);
        onChangeView('pos'); // Go to POS to pay
    };

    const getTableStatus = (tableId: string) => {
        const order = parkedOrders[tableId];
        if (order && order.items.length > 0) {
            const total = order.items.reduce((acc, item) => acc + (item.price * item.quantity), 0);
            return { status: 'BUSY', total, items: order.items.length };
        }
        return { status: 'FREE', total: 0, items: 0 };
    };

    return (
        <div className="h-full flex flex-col bg-gray-50 dark:bg-slate-900 overflow-hidden relative">
            {/* Header */}
            <div className="bg-white dark:bg-slate-800 p-4 shadow-sm z-10 flex justify-between items-center border-b border-gray-100 dark:border-slate-700">
                {view === 'ORDER' ? (
                    <div className="flex items-center gap-3">
                        <button onClick={() => setView('TABLES')} className="w-10 h-10 rounded-xl bg-gray-100 dark:bg-slate-700 flex items-center justify-center text-gray-600 dark:text-white">
                            <span className="material-icons">arrow_back</span>
                        </button>
                        <div>
                            <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase">{currentTable}</h2>
                            <p className="text-xs text-gray-500">{cart.length} items agregados</p>
                        </div>
                    </div>
                ) : (
                    <div>
                        <h2 className="text-2xl font-black text-slate-800 dark:text-white">Mesas</h2>
                        <p className="text-xs text-gray-500 font-bold uppercase tracking-wide">Comandera Digital</p>
                    </div>
                )}
                
                <button onClick={() => onChangeView('dashboard')} className="w-10 h-10 rounded-full bg-indigo-50 dark:bg-slate-700 text-indigo-600 dark:text-white flex items-center justify-center">
                    <span className="material-icons">home</span>
                </button>
            </div>

            {/* CONTENT */}
            <div className="flex-1 overflow-hidden relative">
                <AnimatePresence mode='wait'>
                    {view === 'TABLES' ? (
                        <motion.div 
                            key="tables"
                            initial={{ opacity: 0, x: -20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -20 }}
                            className="h-full overflow-y-auto p-4 custom-scrollbar"
                        >
                            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
                                {TABLES.map(tableId => {
                                    const { status, total, items } = getTableStatus(tableId);
                                    return (
                                        <button 
                                            key={tableId}
                                            onClick={() => handleTableSelect(tableId)}
                                            className={`aspect-square rounded-3xl p-4 flex flex-col justify-between transition-all active:scale-95 shadow-sm border-2 ${status === 'BUSY' ? 'bg-red-50 border-red-200 dark:bg-red-900/20 dark:border-red-800' : 'bg-white border-gray-100 dark:bg-slate-800 dark:border-slate-700'}`}
                                        >
                                            <div className="flex justify-between items-start w-full">
                                                <span className={`text-lg font-black ${status === 'BUSY' ? 'text-red-500' : 'text-slate-700 dark:text-slate-300'}`}>{tableId.split(' ')[1]}</span>
                                                <span className={`material-icons ${status === 'BUSY' ? 'text-red-400' : 'text-gray-300'}`}>restaurant</span>
                                            </div>
                                            
                                            {status === 'BUSY' ? (
                                                <div className="text-left">
                                                    <p className="text-xs font-bold text-red-600">{items} Items</p>
                                                    <p className="text-sm font-black text-slate-800 dark:text-white">${total.toFixed(2)}</p>
                                                </div>
                                            ) : (
                                                <div className="text-left">
                                                    <p className="text-xs font-bold text-emerald-500 uppercase tracking-wider">Libre</p>
                                                </div>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </motion.div>
                    ) : (
                        <motion.div 
                            key="order"
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 20 }}
                            className="h-full flex flex-col md:flex-row overflow-hidden"
                        >
                            {/* LEFT: MENU */}
                            <div className="flex-1 flex flex-col bg-gray-50 dark:bg-slate-900 overflow-hidden">
                                {/* Categories */}
                                <div className="p-2 overflow-x-auto whitespace-nowrap bg-white dark:bg-slate-800 border-b border-gray-100 dark:border-slate-700 no-scrollbar">
                                    {categories.map(cat => (
                                        <button 
                                            key={cat} 
                                            onClick={() => setSelectedCategory(cat)}
                                            className={`px-4 py-2 rounded-xl text-xs font-bold uppercase mr-2 transition-colors ${selectedCategory === cat ? 'bg-slate-800 text-white' : 'bg-gray-100 dark:bg-slate-700 text-gray-500 dark:text-gray-300'}`}
                                        >
                                            {cat}
                                        </button>
                                    ))}
                                </div>
                                
                                {/* Product Grid */}
                                <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
                                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                                        {filteredProducts.map(p => (
                                            <div 
                                                key={p.id} 
                                                onClick={() => { addToCart(p); playSound('BEEP'); }}
                                                className="bg-white dark:bg-slate-800 p-3 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700 active:scale-95 transition-transform"
                                            >
                                                <div className="h-20 bg-gray-50 dark:bg-slate-700 rounded-xl mb-2 flex items-center justify-center overflow-hidden">
                                                    {p.image ? <img src={p.image} className="w-full h-full object-cover" /> : <span className="material-icons text-gray-300">image</span>}
                                                </div>
                                                <p className="font-bold text-xs text-slate-800 dark:text-white line-clamp-1">{p.name}</p>
                                                <p className="text-indigo-600 dark:text-indigo-400 font-black text-xs">${p.price.toFixed(2)}</p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* RIGHT: ORDER SUMMARY */}
                            <div className="w-full md:w-1/3 bg-white dark:bg-slate-800 border-l border-gray-100 dark:border-slate-700 flex flex-col z-20 shadow-xl">
                                <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
                                    {cart.length === 0 ? (
                                        <div className="text-center py-10 opacity-50">
                                            <span className="material-icons text-4xl text-gray-300">receipt_long</span>
                                            <p className="text-xs font-bold text-gray-400 mt-2">Mesa vacía</p>
                                        </div>
                                    ) : (
                                        cart.map(item => (
                                            <div key={item.id} className="flex justify-between items-center bg-gray-50 dark:bg-slate-900 p-2 rounded-xl">
                                                <div className="flex-1 min-w-0 pr-2">
                                                    <p className="text-xs font-bold text-slate-800 dark:text-white truncate">{item.name}</p>
                                                    <p className="text-[10px] text-gray-500">${item.price.toFixed(2)}</p>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <button onClick={() => updateCartQuantity(item.id, -1)} className="w-6 h-6 bg-white dark:bg-slate-700 rounded text-gray-500 flex items-center justify-center"><span className="material-icons text-xs">remove</span></button>
                                                    <span className="text-sm font-black w-4 text-center">{item.quantity}</span>
                                                    <button onClick={() => updateCartQuantity(item.id, 1)} className="w-6 h-6 bg-white dark:bg-slate-700 rounded text-indigo-600 flex items-center justify-center"><span className="material-icons text-xs">add</span></button>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                                
                                <div className="p-4 bg-gray-50 dark:bg-slate-900 border-t border-gray-100 dark:border-slate-700">
                                    <div className="flex justify-between items-center mb-3">
                                        <span className="text-xs font-bold text-gray-500 uppercase">Total Estimado</span>
                                        <span className="text-xl font-black text-slate-800 dark:text-white">
                                            ${cart.reduce((acc, item) => acc + (item.price * item.quantity), 0).toFixed(2)}
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <button 
                                            onClick={handleSendToKitchen}
                                            className="bg-slate-800 text-white py-3 rounded-xl font-bold uppercase text-[10px] flex items-center justify-center gap-1 active:scale-95 transition-transform"
                                        >
                                            <span className="material-icons text-sm">print</span> Cocina
                                        </button>
                                        <button 
                                            onClick={handleChargeTable}
                                            className="bg-indigo-600 text-white py-3 rounded-xl font-bold uppercase text-[10px] flex items-center justify-center gap-1 active:scale-95 transition-transform"
                                        >
                                            <span className="material-icons text-sm">payments</span> Cobrar
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
};

export default WaiterModule;
