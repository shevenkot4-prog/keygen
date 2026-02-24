
import React, { useState, useMemo, useEffect } from 'react';
import { useStore } from '../store';
import type { User, Customer, PaymentType } from '../types';
import { motion, AnimatePresence } from 'framer-motion';
import { db } from '../db';

interface ReceivablesModuleProps {
    currentUser?: User | null;
    showToast: (msg: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
}

const PAYMENT_METHODS: PaymentType[] = ['EFECTIVO_USD', 'EFECTIVO_BS', 'PAGO_MOVIL', 'PUNTO_VENTA', 'ZELLE'];

const ReceivablesModule: React.FC<ReceivablesModuleProps> = ({ currentUser, showToast }) => {
    // Importamos loadAccounts para refrescar la lista sin recargar la página
    const { customers, payCustomerDebt, exchangeRate, loadAccounts } = useStore();
    const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [showAll, setShowAll] = useState(false);
    const [isRecalculating, setIsRecalculating] = useState(false);
    
    // Payment Form State
    const [amount, setAmount] = useState('');
    const [method, setMethod] = useState<PaymentType>('PAGO_MOVIL');
    const [reference, setReference] = useState('');

    useEffect(() => {
        // Cargar clientes al montar
        loadAccounts(); 
    }, []);

    // Filter Debtors
    const displayedCustomers = useMemo(() => {
        let list = customers;
        
        // Filter by debt unless "Show All" is checked.
        if (!showAll) {
            list = list.filter(c => (c.currentDebt || 0) > 0.01);
        }

        // Search Filter
        if (searchTerm) {
            const lower = searchTerm.toLowerCase();
            list = list.filter(c => 
                c.name.toLowerCase().includes(lower) || 
                c.docId.includes(lower)
            );
        }

        // Sort: Debtors first, then alphabetical
        return list.sort((a, b) => (b.currentDebt || 0) - (a.currentDebt || 0));
    }, [customers, searchTerm, showAll]);

    const totalDebtUsd = useMemo(() => customers.reduce((acc, c) => acc + (c.currentDebt || 0), 0), [customers]);

    const handleRecalculateDebts = async () => {
        if (isRecalculating) return;
        setIsRecalculating(true);
        
        try {
            const customersMap = new Map<number, number>();

            // OPTIMIZACIÓN DE MEMORIA:
            // Usamos .each() en lugar de .toArray() para no cargar todas las ventas en RAM.
            // Esto evita que la aplicación se cierre inesperadamente.
            await db.transactions.each(tx => {
                if (tx.status !== 'COMPLETED' || !tx.customer || tx.customer.id === 0) return;
                
                const cid = tx.customer.id;
                let current = customersMap.get(cid) || 0;
                const rate = tx.exchangeRateSnapshot || 1;

                // Sumar deudas (Pagos marcados como CREDITO)
                if (tx.payments) {
                    tx.payments.forEach(p => {
                        if (p.type === 'CREDITO') {
                            // Convertir a USD base si es necesario
                            const amountUsd = p.amount / rate;
                            current += amountUsd;
                        }
                    });
                }

                // Restar Abonos (Transacciones tipo ABONO_CXC)
                if (tx.type === 'ABONO_CXC') {
                    const amountUsd = tx.total / rate;
                    current -= amountUsd;
                }

                customersMap.set(cid, current);
            });

            // Actualizar Clientes en DB
            // Primero, resetear deuda a 0 para todos los clientes para limpiar datos viejos
            await db.customers.toCollection().modify({ currentDebt: 0 });

            // Luego aplicar las deudas calculadas
            const updatePromises = Array.from(customersMap.entries()).map(([cid, debt]) => {
                const finalDebt = Math.max(0, parseFloat(debt.toFixed(2)));
                if (finalDebt > 0) {
                    return db.customers.update(cid, { currentDebt: finalDebt });
                }
                return Promise.resolve(0);
            });

            await Promise.all(updatePromises);
            
            // Recargar datos en la UI sin recargar la página completa
            await loadAccounts(); 
            
            showToast("Sincronización completada exitosamente", "SUCCESS");

        } catch (e) {
            console.error("Error recalculando:", e);
            showToast("Error en sincronización. Intente de nuevo.", "ERROR");
        } finally {
            setIsRecalculating(false);
        }
    };

    const handleOpenPayModal = (customer: Customer) => {
        setSelectedCustomer(customer);
        setAmount('');
        setReference('');
        setMethod('PAGO_MOVIL');
    };

    const handlePay = async () => {
        if (!selectedCustomer || !amount) return;
        const val = parseFloat(amount);
        
        if (isNaN(val) || val <= 0) {
            showToast('Monto inválido', 'ERROR');
            return;
        }

        // Allow slight tolerance for float comparison
        if (val > (selectedCustomer.currentDebt || 0) + 0.05) {
            showToast('El monto excede la deuda', 'ERROR');
            return;
        }
        
        await payCustomerDebt(selectedCustomer.id, val, method, reference || 'ABONO-CXC');
        
        setAmount('');
        setReference('');
        setSelectedCustomer(null);
        showToast(`Abono de $${val.toFixed(2)} registrado exitosamente`, 'SUCCESS');
        
        // Refrescar lista
        loadAccounts();
    };

    const formatMoney = (usd: number) => `$ ${usd.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
    const formatBs = (usd: number) => `Bs. ${(usd * exchangeRate).toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;

    return (
        <div className="h-full flex flex-col bg-gray-50/50 dark:bg-slate-900 pb-20 overflow-hidden relative">
            {/* Header Stats */}
            <div className="px-6 pt-6 pb-2">
                <div className="flex justify-between items-center mb-6">
                    <div>
                        <h2 className="text-2xl font-bold text-gray-800 dark:text-white">Cuentas por Cobrar</h2>
                        <div className="flex items-center gap-2 mt-1">
                            <p className="text-xs font-bold text-gray-400 uppercase tracking-wide">Gestión de Créditos</p>
                            <button 
                                onClick={handleRecalculateDebts} 
                                disabled={isRecalculating}
                                className={`text-[10px] px-3 py-1 rounded-full border flex items-center gap-2 transition-all ${isRecalculating ? 'bg-indigo-100 text-indigo-700 border-indigo-200' : 'bg-white text-indigo-600 border-indigo-100 hover:bg-indigo-50'}`}
                            >
                                <span className={`material-icons text-[12px] ${isRecalculating ? 'animate-spin' : ''}`}>sync</span>
                                {isRecalculating ? 'Analizando...' : 'Recalcular'}
                            </button>
                        </div>
                    </div>
                    <div className="text-right">
                        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Total Pendiente</p>
                        <h3 className="text-2xl font-black text-red-500">{formatMoney(totalDebtUsd)}</h3>
                        <p className="text-xs font-bold text-gray-500">{formatBs(totalDebtUsd)}</p>
                    </div>
                </div>

                {/* Search Bar & Toggle */}
                <div className="flex gap-2 mb-4">
                    <div className="bg-white dark:bg-slate-800 rounded-2xl flex-1 flex items-center px-4 py-1 shadow-sm border border-gray-200 dark:border-slate-700 focus-within:ring-2 ring-indigo-100 dark:ring-indigo-900/30 transition-all">
                        <span className="material-icons text-gray-400">search</span>
                        <input 
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            placeholder="Buscar cliente..."
                            className="w-full bg-transparent p-3 text-sm font-semibold outline-none dark:text-white placeholder-gray-400"
                        />
                        {searchTerm && (
                            <button onClick={() => setSearchTerm('')}>
                                <span className="material-icons text-gray-400 text-sm">close</span>
                            </button>
                        )}
                    </div>
                    <button 
                        onClick={() => setShowAll(!showAll)}
                        className={`px-4 rounded-2xl font-bold text-xs shadow-sm border transition-all ${showAll ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white dark:bg-slate-800 text-gray-500 border-gray-200 dark:border-slate-700'}`}
                    >
                        {showAll ? 'Todos' : 'Deudores'}
                    </button>
                </div>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto px-6 custom-scrollbar pb-6 space-y-3">
                {displayedCustomers.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-64 text-gray-400">
                        <span className="material-icons text-5xl mb-2 text-emerald-200">price_check</span>
                        <p className="font-bold">¡Excelente!</p>
                        <p className="text-xs">No se encontraron clientes con los filtros actuales.</p>
                        <button onClick={() => setShowAll(true)} className="mt-4 text-xs text-indigo-600 underline font-bold">Ver todos los clientes</button>
                    </div>
                ) : (
                    displayedCustomers.map(c => (
                        <motion.div 
                            layout
                            key={c.id} 
                            className="bg-white dark:bg-slate-800 p-5 rounded-3xl shadow-sm border border-gray-100 dark:border-slate-700 hover:shadow-md transition-all group"
                        >
                            <div className="flex justify-between items-start mb-3">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-full bg-indigo-50 dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold text-lg">
                                        {c.name.charAt(0)}
                                    </div>
                                    <div>
                                        <h4 className="font-bold text-gray-800 dark:text-white text-sm">{c.name}</h4>
                                        <p className="text-[10px] font-mono text-gray-500 bg-gray-100 dark:bg-slate-900 px-1.5 rounded w-fit">{c.docId}</p>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <p className={`text-lg font-black ${ (c.currentDebt || 0) > 0 ? 'text-red-500' : 'text-emerald-500' }`}>
                                        {formatMoney(c.currentDebt || 0)}
                                    </p>
                                    {(c.currentDebt || 0) > 0 && <p className="text-[10px] font-bold text-gray-400">{formatBs(c.currentDebt || 0)}</p>}
                                </div>
                            </div>

                            <div className="flex items-center gap-2 mb-4">
                                <div className="flex-1 h-2 bg-gray-100 dark:bg-slate-700 rounded-full overflow-hidden">
                                    <div 
                                        className={`h-full rounded-full ${ (c.currentDebt || 0) > 0 ? 'bg-red-500' : 'bg-emerald-500' }`}
                                        style={{ width: `${Math.min(100, ((c.currentDebt || 0) / (c.creditLimit || 1)) * 100)}%` }}
                                    ></div>
                                </div>
                                <span className="text-[9px] font-bold text-gray-400">{(c.creditLimit || 0) > 0 ? `${Math.round(((c.currentDebt || 0) / c.creditLimit!) * 100)}%` : 'N/A'}</span>
                            </div>

                            <div className="flex gap-3 border-t border-gray-50 dark:border-slate-700 pt-3">
                                <a 
                                    href={`https://wa.me/${c.phone?.replace(/\D/g,'')}`} 
                                    target="_blank" 
                                    rel="noreferrer"
                                    className="flex-1 py-2 rounded-xl bg-green-50 text-green-600 font-bold text-xs flex items-center justify-center gap-2 hover:bg-green-100 transition-colors"
                                >
                                    <span className="material-icons text-sm">whatsapp</span> Cobrar
                                </a>
                                <button 
                                    onClick={() => handleOpenPayModal(c)}
                                    disabled={!c.currentDebt || c.currentDebt <= 0}
                                    className={`flex-[2] py-2 rounded-xl font-bold text-xs shadow-lg flex items-center justify-center gap-2 transition-all ${ (!c.currentDebt || c.currentDebt <= 0) ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : 'bg-indigo-600 text-white shadow-indigo-200/50 hover:bg-indigo-700 active:scale-95' }`}
                                >
                                    <span className="material-icons text-sm">payments</span> Registrar Abono
                                </button>
                            </div>
                        </motion.div>
                    ))
                )}
            </div>

            {/* PAYMENT MODAL */}
            <AnimatePresence>
                {selectedCustomer && (
                    <div className="fixed inset-0 bg-black/60 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-sm">
                        <motion.div 
                            initial={{ y: '100%' }} 
                            animate={{ y: 0 }} 
                            exit={{ y: '100%' }} 
                            className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-t-[2rem] sm:rounded-[2.5rem] p-6 shadow-2xl relative"
                        >
                            <div className="w-12 h-1.5 bg-gray-200 dark:bg-slate-700 rounded-full mx-auto mb-6 sm:hidden"></div>
                            
                            <div className="text-center mb-6">
                                <h3 className="font-black text-xl text-slate-800 dark:text-white uppercase mb-1">Abonar a Deuda</h3>
                                <p className="text-sm font-medium text-gray-500">{selectedCustomer.name}</p>
                                <div className="mt-2 inline-block px-4 py-1 bg-red-50 dark:bg-red-900/20 text-red-600 rounded-full text-xs font-bold border border-red-100 dark:border-red-900/50">
                                    Debe: {formatMoney(selectedCustomer.currentDebt || 0)}
                                </div>
                            </div>

                            <div className="space-y-4">
                                <div className="bg-gray-50 dark:bg-slate-800 p-2 rounded-2xl border border-gray-100 dark:border-slate-700">
                                    <label className="text-[9px] font-bold text-gray-400 uppercase ml-2 mb-1 block">Monto a Abonar ($)</label>
                                    <input 
                                        type="number" 
                                        value={amount} 
                                        onChange={e => setAmount(e.target.value)} 
                                        placeholder="0.00" 
                                        className="w-full bg-transparent p-2 text-3xl font-black text-center text-slate-800 dark:text-white outline-none placeholder-gray-300"
                                        autoFocus
                                    />
                                    {amount && <p className="text-center text-xs font-bold text-indigo-600 pb-2">{formatBs(parseFloat(amount))}</p>}
                                </div>

                                <div>
                                    <label className="text-[10px] font-bold text-gray-400 uppercase ml-2 mb-1 block">Método de Pago</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        {PAYMENT_METHODS.map(m => (
                                            <button 
                                                key={m}
                                                onClick={() => setMethod(m)}
                                                className={`py-2 px-1 rounded-xl text-[10px] font-bold uppercase border-2 transition-all ${method === m ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-gray-100 dark:border-slate-700 text-gray-500 hover:border-gray-300'}`}
                                            >
                                                {m.replace('_', ' ')}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <label className="text-[10px] font-bold text-gray-400 uppercase ml-2 mb-1 block">Referencia (Opcional)</label>
                                    <input 
                                        value={reference} 
                                        onChange={e => setReference(e.target.value)} 
                                        placeholder="Nro. Recibo / Ref Bancaria" 
                                        className="w-full bg-gray-50 dark:bg-slate-800 border border-gray-100 dark:border-slate-700 p-3 rounded-xl text-sm font-semibold outline-none focus:border-indigo-500 transition-colors"
                                    />
                                </div>
                            </div>

                            <div className="flex gap-3 mt-8">
                                <button onClick={() => setSelectedCustomer(null)} className="flex-1 py-3 text-gray-400 font-bold uppercase text-xs hover:text-gray-600 transition-colors">Cancelar</button>
                                <button onClick={handlePay} className="flex-[2] py-4 bg-indigo-600 text-white rounded-2xl font-black uppercase text-xs shadow-lg shadow-indigo-200/50 active:scale-95 transition-all">
                                    Confirmar Abono
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default ReceivablesModule;
