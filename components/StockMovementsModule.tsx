
import React, { useState, useEffect, useMemo } from 'react';
import type { Product, User, StockMovement, MovementType, StockMovementItem, CompanySettings } from '../types';
import { useStore } from '../store';
import { motion, AnimatePresence } from 'framer-motion';
import { jsPDF } from 'jspdf';
import SupervisorModal from './SupervisorModal';

interface StockMovementsModuleProps {
    products: Product[];
    currentUser?: User | null;
    companySettings: CompanySettings;
    showToast: (msg: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
}

type Tab = 'NEW' | 'HISTORY';

const StockMovementsModule: React.FC<StockMovementsModuleProps> = ({ products, currentUser, showToast, companySettings }) => {
    const { addStockMovement, loadStockMovements, stockMovements, playSound, vibrate, checkPermission } = useStore();
    const canManage = checkPermission('MOVEMENTS_MANAGE');

    const [activeTab, setActiveTab] = useState<Tab>('NEW');
    const [showAuthModal, setShowAuthModal] = useState(false);
    const [moveType, setMoveType] = useState<MovementType>('CARGO');
    const [concept, setConcept] = useState('');
    const [origin, setOrigin] = useState('');
    const [destination, setDestination] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const [cart, setCart] = useState<StockMovementItem[]>([]);
    const [selectedMovement, setSelectedMovement] = useState<StockMovement | null>(null);

    useEffect(() => {
        loadStockMovements();
    }, []);

    const filteredProducts = useMemo(() => {
        if (!searchTerm) return [];
        const lower = searchTerm.toLowerCase();
        return products.filter(p => 
            p.name.toLowerCase().includes(lower) || 
            p.sku.toLowerCase().includes(lower) ||
            p.additionalSkus?.some(s => s.toLowerCase().includes(lower))
        ).slice(0, 5); 
    }, [products, searchTerm]);

    const handleAddItem = (product: Product) => {
        const existing = cart.find(i => i.productId === product.id);
        if (existing) {
            setCart(cart.map(i => i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i));
        } else {
            setCart([...cart, {
                productId: product.id,
                sku: product.sku,
                name: product.name,
                quantity: 1,
                cost: product.cost,
                currentStock: product.stock
            }]);
        }
        setSearchTerm('');
        playSound('BEEP');
    };

    const updateQuantity = (productId: number, delta: number) => {
        setCart(prev => prev.map(i => {
            if (i.productId === productId) {
                const newQty = Math.max(1, i.quantity + delta);
                if ((moveType === 'DESCARGO' || moveType === 'TRASLADO') && newQty > i.currentStock) {
                    showToast(`Stock insuficiente (Disp: ${i.currentStock})`, 'ERROR');
                    return i;
                }
                return { ...i, quantity: newQty };
            }
            return i;
        }));
    };

    const removeItem = (productId: number) => {
        setCart(cart.filter(i => i.productId !== productId));
    };

    const handleProcessClick = () => {
        if (cart.length === 0) return showToast("Agregue productos al movimiento", "ERROR");
        if (!concept.trim()) return showToast("El concepto es obligatorio", "ERROR");
        if (moveType === 'TRASLADO' && (!origin || !destination)) return showToast("Indique origen y destino", "ERROR");

        if (!canManage) {
            setShowAuthModal(true);
        } else {
            handleSubmit();
        }
    };

    const handleSubmit = async () => {
        const totalValue = cart.reduce((acc, item) => acc + (item.cost * item.quantity), 0);
        const totalItems = cart.reduce((acc, item) => acc + item.quantity, 0);

        const movement: StockMovement = {
            id: 0,
            date: new Date().toISOString(),
            type: moveType,
            concept: concept,
            origin: moveType === 'TRASLADO' ? origin : undefined,
            destination: moveType === 'TRASLADO' ? destination : undefined,
            items: cart,
            totalItems,
            totalValue,
            user: currentUser?.username || 'Sistema'
        };

        await addStockMovement(movement);
        
        playSound('SUCCESS');
        showToast("Movimiento procesado correctamente", "SUCCESS");
        
        setCart([]);
        setConcept('');
        setOrigin('');
        setDestination('');
        setActiveTab('HISTORY');
        setShowAuthModal(false);
    };

    const printMovement = (mov: StockMovement) => {
        try {
            const doc = new jsPDF({
                orientation: 'portrait',
                unit: 'mm',
                format: [80, 200 + ((mov.items?.length || 0) * 10)]
            });

            let y = 10;
            const centerX = 40;

            doc.setFontSize(12);
            doc.setFont("helvetica", "bold");
            doc.text(companySettings.name.toUpperCase(), centerX, y, { align: 'center' });
            y += 5;
            
            doc.setFontSize(10);
            doc.text(`COMPROBANTE DE ${mov.type}`, centerX, y, { align: 'center' });
            y += 5;
            doc.setFontSize(8);
            doc.setFont("helvetica", "normal");
            doc.text(`Doc #: ${mov.id}`, centerX, y, { align: 'center' });
            y += 5;
            doc.text(`Fecha: ${new Date(mov.date).toLocaleString()}`, centerX, y, { align: 'center' });
            y += 5;
            doc.text(`Usuario: ${mov.user}`, centerX, y, { align: 'center' });
            y += 6;

            doc.line(5, y, 75, y);
            y += 4;

            doc.setFont("helvetica", "bold");
            doc.text(`Concepto: ${mov.concept}`, 5, y);
            y += 4;
            
            if (mov.type === 'TRASLADO') {
                doc.text(`De: ${mov.origin || 'N/A'}`, 5, y);
                y += 4;
                doc.text(`Para: ${mov.destination || 'N/A'}`, 5, y);
                y += 4;
            }

            doc.line(5, y, 75, y);
            y += 4;

            doc.text("ITEM", 5, y);
            doc.text("CANT", 75, y, { align: 'right' });
            y += 4;

            doc.setFont("helvetica", "normal");
            (mov.items || []).forEach(item => {
                const itemName = item.name || 'Item sin nombre';
                const name = itemName.length > 25 ? itemName.substring(0, 25) + '..' : itemName;
                doc.text(name, 5, y);
                doc.text(item.quantity.toString(), 75, y, { align: 'right' });
                y += 4;
                doc.setFontSize(7);
                doc.text(item.sku, 5, y);
                doc.setFontSize(8);
                y += 4;
            });

            doc.line(5, y, 75, y);
            y += 5;

            doc.setFont("helvetica", "bold");
            doc.text(`TOTAL ITEMS: ${mov.totalItems}`, 5, y);
            y += 5;
            
            doc.autoPrint();
            window.open(doc.output('bloburl'), '_blank');

        } catch (e) {
            console.error(e);
            showToast("Error al generar PDF", "ERROR");
        }
    };

    return (
        <div className="h-full flex flex-col bg-gray-50 dark:bg-slate-900 pb-20 overflow-hidden relative">
            {showAuthModal && (
                <SupervisorModal 
                    permission='MOVEMENTS_MANAGE' 
                    actionTitle='Movimiento de Stock'
                    onSuccess={handleSubmit}
                    onClose={() => setShowAuthModal(false)}
                />
            )}

            {/* HEADER */}
            <div className="px-4 pt-4 pb-2 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md sticky top-0 z-10 border-b border-gray-100 dark:border-slate-800">
                <div className="flex justify-between items-center mb-4">
                    <div>
                        <h2 className="text-2xl font-bold text-gray-800 dark:text-white">Movimientos</h2>
                        <p className="text-xs font-bold text-gray-400 uppercase tracking-wide">Cargos, Descargos y Traslados</p>
                    </div>
                </div>

                <div className="flex bg-gray-100 dark:bg-slate-800 p-1 rounded-xl mb-2">
                    <button onClick={() => setActiveTab('NEW')} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${activeTab === 'NEW' ? 'bg-white dark:bg-slate-700 text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>NUEVO</button>
                    <button onClick={() => setActiveTab('HISTORY')} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${activeTab === 'HISTORY' ? 'bg-white dark:bg-slate-700 text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>HISTORIAL</button>
                </div>
            </div>

            {/* CONTENT AREA */}
            <div className="flex-1 overflow-y-auto custom-scrollbar flex flex-col">
                
                {activeTab === 'NEW' ? (
                    <div className="flex-1 flex flex-col">
                        <div className="p-4 space-y-4">
                            {/* TYPE SELECTOR */}
                            <div className="grid grid-cols-3 gap-3">
                                <button onClick={() => setMoveType('CARGO')} className={`py-4 rounded-2xl border-2 font-black text-[10px] uppercase transition-all flex flex-col items-center gap-1 ${moveType === 'CARGO' ? 'bg-emerald-50 border-emerald-500 text-emerald-600' : 'bg-white dark:bg-slate-800 border-transparent text-gray-400'}`}>
                                    <span className="material-icons text-xl">add_circle</span> CARGO
                                </button>
                                <button onClick={() => setMoveType('DESCARGO')} className={`py-4 rounded-2xl border-2 font-black text-[10px] uppercase transition-all flex flex-col items-center gap-1 ${moveType === 'DESCARGO' ? 'bg-red-50 border-red-500 text-red-600' : 'bg-white dark:bg-slate-800 border-transparent text-gray-400'}`}>
                                    <span className="material-icons text-xl">remove_circle</span> DESCARGO
                                </button>
                                <button onClick={() => setMoveType('TRASLADO')} className={`py-4 rounded-2xl border-2 font-black text-[10px] uppercase transition-all flex flex-col items-center gap-1 ${moveType === 'TRASLADO' ? 'bg-blue-50 border-blue-500 text-blue-600' : 'bg-white dark:bg-slate-800 border-transparent text-gray-400'}`}>
                                    <span className="material-icons text-xl">local_shipping</span> TRASLADO
                                </button>
                            </div>

                            {/* INPUT FORM */}
                            <div className="bg-white dark:bg-slate-800 p-4 rounded-3xl shadow-sm space-y-4 border border-gray-100 dark:border-slate-700">
                                <div>
                                    <label className="text-[9px] font-bold text-gray-400 uppercase tracking-widest ml-1 mb-1 block">Concepto</label>
                                    <input value={concept} onChange={e => setConcept(e.target.value)} placeholder="Motivo del movimiento..." className="w-full bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:border-indigo-500 transition-colors" />
                                </div>
                                
                                {moveType === 'TRASLADO' && (
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="text-[9px] font-bold text-gray-400 uppercase tracking-widest ml-1 mb-1 block">Origen</label>
                                            <input value={origin} onChange={e => setOrigin(e.target.value)} placeholder="Desde..." className="w-full bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:border-indigo-500 transition-colors" />
                                        </div>
                                        <div>
                                            <label className="text-[9px] font-bold text-gray-400 uppercase tracking-widest ml-1 mb-1 block">Destino</label>
                                            <input value={destination} onChange={e => setDestination(e.target.value)} placeholder="Hacia..." className="w-full bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:border-indigo-500 transition-colors" />
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* PRODUCT SEARCH */}
                            <div className="relative z-20">
                                <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-gray-200 dark:border-slate-700 flex items-center px-4 py-1">
                                    <span className="material-icons text-gray-400">search</span>
                                    <input 
                                        value={searchTerm} 
                                        onChange={e => setSearchTerm(e.target.value)} 
                                        placeholder="Agregar producto (Nombre o SKU)..." 
                                        className="w-full bg-transparent p-3 text-sm font-bold outline-none" 
                                    />
                                    {searchTerm && <button onClick={() => setSearchTerm('')}><span className="material-icons text-gray-400 text-sm">close</span></button>}
                                </div>
                                {filteredProducts.length > 0 && (
                                    <div className="absolute top-full left-0 right-0 mt-2 bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-gray-100 dark:border-slate-700 overflow-hidden">
                                        {filteredProducts.map(p => (
                                            <div key={p.id} onClick={() => handleAddItem(p)} className="p-3 border-b border-gray-100 dark:border-slate-700 last:border-0 hover:bg-indigo-50 dark:hover:bg-slate-700 cursor-pointer flex justify-between items-center group">
                                                <div>
                                                    <p className="text-sm font-bold text-gray-800 dark:text-white group-hover:text-indigo-600">{p.name}</p>
                                                    <p className="text-[10px] text-gray-400 font-mono">{p.sku} • Stock: {p.stock}</p>
                                                </div>
                                                <span className="material-icons text-indigo-400 group-hover:text-indigo-600">add_circle_outline</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* CART LIST */}
                            <div className="space-y-3 pb-24">
                                {cart.length === 0 ? (
                                    <div className="text-center py-8 opacity-40">
                                        <span className="material-icons text-4xl text-gray-300">playlist_add</span>
                                        <p className="text-xs font-bold text-gray-400 mt-2">Lista vacía</p>
                                    </div>
                                ) : (
                                    cart.map((item, idx) => (
                                        <motion.div layout key={idx} className="bg-white dark:bg-slate-800 p-3 rounded-2xl border border-gray-100 dark:border-slate-700 flex items-center justify-between shadow-sm">
                                            <div className="flex-1 min-w-0 pr-4">
                                                <p className="text-sm font-bold text-gray-800 dark:text-white truncate">{item.name}</p>
                                                <p className="text-[10px] text-gray-400 font-mono">{item.sku}</p>
                                            </div>
                                            <div className="flex items-center gap-3 bg-gray-50 dark:bg-slate-900 p-1 rounded-xl">
                                                <button onClick={() => updateQuantity(item.productId, -1)} className="w-8 h-8 flex items-center justify-center bg-white dark:bg-slate-800 rounded-lg text-gray-500 shadow-sm active:scale-95 transition-transform"><span className="material-icons text-xs">remove</span></button>
                                                <span className="w-8 text-center text-sm font-black">{item.quantity}</span>
                                                <button onClick={() => updateQuantity(item.productId, 1)} className="w-8 h-8 flex items-center justify-center bg-white dark:bg-slate-800 rounded-lg text-indigo-600 shadow-sm active:scale-95 transition-transform"><span className="material-icons text-xs">add</span></button>
                                            </div>
                                            <button onClick={() => removeItem(item.productId)} className="w-8 h-8 flex items-center justify-center text-red-400 hover:text-red-500 ml-2"><span className="material-icons text-sm">delete</span></button>
                                        </motion.div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="p-4 space-y-3 pb-20">
                        {stockMovements.length === 0 ? (
                            <div className="text-center py-10 opacity-50">
                                <span className="material-icons text-4xl text-gray-300">history</span>
                                <p className="text-xs font-bold text-gray-400 mt-2">No hay movimientos registrados</p>
                            </div>
                        ) : (
                            stockMovements.map(mov => (
                                <div key={mov.id} onClick={() => setSelectedMovement(mov)} className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-gray-200 dark:border-slate-700 cursor-pointer active:scale-[0.98] transition-all">
                                    <div className="flex justify-between items-start mb-2">
                                        <div>
                                            <span className={`text-[10px] font-black px-2 py-1 rounded-lg uppercase tracking-wider ${mov.type === 'CARGO' ? 'bg-emerald-100 text-emerald-600' : mov.type === 'DESCARGO' ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'}`}>
                                                {mov.type}
                                            </span>
                                            <h4 className="font-bold text-sm text-gray-800 dark:text-white mt-2 line-clamp-1">{mov.concept}</h4>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-[10px] text-gray-400 font-bold bg-gray-100 dark:bg-slate-700 px-2 py-0.5 rounded">#{mov.id}</p>
                                            <p className="text-xs text-gray-500 mt-1">{new Date(mov.date).toLocaleDateString()}</p>
                                        </div>
                                    </div>
                                    <div className="flex justify-between items-center pt-3 border-t border-gray-100 dark:border-slate-700 mt-2">
                                        <p className="text-xs font-bold text-gray-600 dark:text-gray-300">{mov.totalItems} Items</p>
                                        <span className="material-icons text-gray-300 text-sm">chevron_right</span>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                )}
            </div>

            {/* FIXED BOTTOM ACTION BAR (NEW TAB ONLY) */}
            {activeTab === 'NEW' && (
                <div className="absolute bottom-20 left-0 right-0 p-4 bg-white/90 dark:bg-slate-900/90 backdrop-blur-lg border-t border-gray-200 dark:border-slate-800 z-30">
                    <div className="flex justify-between items-center mb-3 px-1">
                        <span className="text-xs font-bold text-gray-500 uppercase">Total Items</span>
                        <span className="text-xl font-black text-gray-800 dark:text-white">{cart.reduce((acc, i) => acc + i.quantity, 0)}</span>
                    </div>
                    <button 
                        onClick={handleProcessClick} 
                        disabled={cart.length === 0}
                        className={`w-full py-4 rounded-2xl font-black uppercase tracking-widest text-xs shadow-xl transition-all active:scale-95 flex items-center justify-center gap-2 ${cart.length > 0 ? 'bg-indigo-600 text-white shadow-indigo-200/50 hover:bg-indigo-700' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}`}
                    >
                        <span className="material-icons text-sm">save</span>
                        Procesar Movimiento
                    </button>
                </div>
            )}

            {/* DETAIL MODAL */}
            <AnimatePresence>
                {selectedMovement && (
                    <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm">
                        <motion.div initial={{ y: 50, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 50, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-md rounded-[2rem] p-6 shadow-2xl flex flex-col max-h-[85vh]">
                            <div className="flex justify-between items-start mb-6 border-b border-gray-100 dark:border-slate-800 pb-4">
                                <div>
                                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Documento #{selectedMovement.id}</p>
                                    <h3 className="text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight">{selectedMovement.type}</h3>
                                </div>
                                <button onClick={() => setSelectedMovement(null)} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center text-gray-500 hover:bg-gray-200">
                                    <span className="material-icons text-sm">close</span>
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto custom-scrollbar space-y-4 pr-1">
                                <div className="bg-gray-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-gray-100 dark:border-slate-700">
                                    <p className="text-[10px] font-black text-gray-400 uppercase mb-1">Concepto</p>
                                    <p className="text-sm font-bold text-gray-800 dark:text-white leading-relaxed">{selectedMovement.concept}</p>
                                    {selectedMovement.type === 'TRASLADO' && (
                                        <div className="mt-4 grid grid-cols-2 gap-4">
                                            <div>
                                                <p className="text-[9px] font-black text-gray-400 uppercase">Origen</p>
                                                <p className="text-xs font-bold text-gray-700 dark:text-gray-300">{selectedMovement.origin}</p>
                                            </div>
                                            <div>
                                                <p className="text-[9px] font-black text-gray-400 uppercase">Destino</p>
                                                <p className="text-xs font-bold text-gray-700 dark:text-gray-300">{selectedMovement.destination}</p>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                <div>
                                    <p className="text-[10px] font-black text-gray-400 uppercase mb-3 ml-1">Items ({selectedMovement.totalItems})</p>
                                    <div className="space-y-2">
                                        {(selectedMovement.items || []).map((item, i) => (
                                            <div key={i} className="flex justify-between items-center p-3 bg-white dark:bg-slate-800 border border-gray-100 dark:border-slate-700 rounded-xl">
                                                <div>
                                                    <p className="text-xs font-bold text-gray-800 dark:text-white line-clamp-1">{item.name}</p>
                                                    <p className="text-[10px] text-gray-400 font-mono">{item.sku}</p>
                                                </div>
                                                <span className="text-xs font-black bg-gray-100 dark:bg-slate-700 px-3 py-1 rounded-lg text-slate-700 dark:text-white">x{item.quantity}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div className="pt-4 border-t border-gray-100 dark:border-slate-800">
                                <button onClick={() => { printMovement(selectedMovement); }} className="w-full bg-slate-800 text-white py-3 rounded-xl font-bold uppercase text-xs shadow-lg flex items-center justify-center gap-2 hover:bg-slate-700">
                                    <span className="material-icons text-sm">print</span>
                                    Imprimir Comprobante
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default StockMovementsModule;
