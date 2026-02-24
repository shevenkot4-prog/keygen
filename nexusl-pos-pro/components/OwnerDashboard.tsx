
import React, { useMemo } from 'react';
import { useStore } from '../store';
import { motion } from 'framer-motion';
import { jsPDF } from 'jspdf';

const OwnerDashboard: React.FC = () => {
    const { 
        transactions, 
        expenses, 
        exchangeRate, 
        companySettings, 
        loadTransactionsByRange, 
        showToast,
        playSound
    } = useStore();

    // Asegurar carga de datos al montar (aunque App.tsx ya carga, esto asegura frescura al entrar al módulo)
    React.useEffect(() => {
        loadTransactionsByRange();
    }, []);

    const metrics = useMemo(() => {
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        
        // Filtros Hoy
        const todaysTxs = transactions.filter(t => 
            t.status === 'COMPLETED' && new Date(t.date) >= startOfToday
        );
        
        const todaysExpenses = expenses.filter(e => 
            new Date(e.date) >= startOfToday
        );

        // 1. Ventas Totales (Convertidas a USD para estandarizar la vista del dueño)
        let totalSalesUsd = 0;
        let totalCOGSUsd = 0;
        let cashInHandUsd = 0; // Efectivo (Divisas + Bs convertidos)

        todaysTxs.forEach(t => {
            const rate = t.exchangeRateSnapshot || exchangeRate || 1;
            
            // Ventas
            totalSalesUsd += (t.total / rate);

            // Costos
            t.items.forEach(item => {
                totalCOGSUsd += (item.cost * item.quantity);
            });

            // Caja (Solo Efectivo Real en Mano)
            t.payments.forEach(p => {
                if (p.type === 'EFECTIVO_USD' || p.type === 'EFECTIVO_BS') {
                    // El monto en payments siempre se guarda en Bs en la DB (según POSModule),
                    // así que dividimos por la tasa de ese momento.
                    // Si payments guarda en moneda original, ajustar aquí. 
                    // Revisando POSModule: `amountInBs = isForeignPayment ? val * rate : val`. 
                    // Confirmado: DB tiene Bs.
                    cashInHandUsd += (p.amount / rate);
                }
            });
        });

        // Gastos (Asumimos gastos en USD si description contiene $, sino convertimos)
        // Por simplicidad del modelo actual, convertimos todo a USD con tasa actual
        const totalExpensesUsd = todaysExpenses.reduce((acc, e) => acc + e.amount, 0) / exchangeRate;

        // 2. Ganancia Neta
        const netProfitUsd = totalSalesUsd - totalCOGSUsd - totalExpensesUsd;
        
        // Margen
        const margin = totalSalesUsd > 0 ? (netProfitUsd / totalSalesUsd) * 100 : 0;

        return {
            sales: totalSalesUsd,
            profit: netProfitUsd,
            cash: cashInHandUsd,
            expenses: totalExpensesUsd,
            margin,
            txCount: todaysTxs.length,
            recentTxs: todaysTxs.slice(-5).reverse() // Últimas 5
        };
    }, [transactions, expenses, exchangeRate]);

    const formatUsd = (val: number) => `$ ${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    
    // Función rápida para compartir reporte (simulado con PDF)
    const shareReport = () => {
        const doc = new jsPDF();
        doc.setFontSize(18);
        doc.text(`Reporte Ejecutivo - ${new Date().toLocaleDateString()}`, 10, 20);
        doc.setFontSize(12);
        doc.text(`Ventas: ${formatUsd(metrics.sales)}`, 10, 40);
        doc.text(`Ganancia: ${formatUsd(metrics.profit)}`, 10, 50);
        doc.text(`Caja Efectivo: ${formatUsd(metrics.cash)}`, 10, 60);
        doc.save("Reporte_Owner.pdf");
        showToast("Reporte generado", "SUCCESS");
        playSound('SUCCESS');
    };

    return (
        <div className="h-full w-full bg-slate-950 text-white overflow-y-auto custom-scrollbar relative flex flex-col font-sans">
            {/* Background Atmosphere */}
            <div className="absolute top-0 left-0 right-0 h-[400px] bg-gradient-to-b from-indigo-900/40 to-transparent pointer-events-none"></div>
            
            {/* Header */}
            <div className="px-6 pt-8 pb-4 z-10 flex justify-between items-center">
                <div>
                    <p className="text-xs font-bold text-indigo-400 uppercase tracking-widest mb-1">
                        {companySettings?.name || 'MI NEGOCIO'}
                    </p>
                    <h1 className="text-3xl font-black tracking-tight text-white">
                        Hola, Dueño
                    </h1>
                </div>
                <div className="w-12 h-12 rounded-full bg-white/10 backdrop-blur-md flex items-center justify-center border border-white/10 shadow-lg">
                    <span className="material-icons text-indigo-300">security</span>
                </div>
            </div>

            {/* MAIN CARD: PROFIT */}
            <div className="px-6 mb-6 z-10">
                <motion.div 
                    initial={{ scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    className="bg-gradient-to-br from-emerald-900 to-slate-900 rounded-[2.5rem] p-8 relative overflow-hidden border border-emerald-500/30 shadow-2xl shadow-emerald-900/20"
                >
                    <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/20 rounded-full blur-3xl -mr-10 -mt-10"></div>
                    
                    <p className="text-emerald-100/70 text-xs font-bold uppercase tracking-widest mb-2">Ganancia Neta (Hoy)</p>
                    <h2 className="text-5xl font-black text-white tracking-tighter mb-4">
                        {formatUsd(metrics.profit)}
                    </h2>
                    
                    <div className="flex items-center gap-4">
                        <div className="bg-emerald-500/20 px-3 py-1 rounded-full border border-emerald-500/30 flex items-center gap-1">
                            <span className="material-icons text-emerald-400 text-xs">trending_up</span>
                            <span className="text-xs font-bold text-emerald-300">{metrics.margin.toFixed(1)}% Margen</span>
                        </div>
                        <span className="text-[10px] text-white/40 font-mono">
                            Gastos: {formatUsd(metrics.expenses)}
                        </span>
                    </div>
                </motion.div>
            </div>

            {/* GRID METRICS */}
            <div className="px-6 grid grid-cols-2 gap-4 mb-8 z-10">
                {/* Sales Card */}
                <motion.div 
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.1 }}
                    className="bg-slate-900/50 backdrop-blur-md p-5 rounded-3xl border border-white/5"
                >
                    <div className="w-10 h-10 rounded-full bg-blue-500/20 flex items-center justify-center mb-3">
                        <span className="material-icons text-blue-400">storefront</span>
                    </div>
                    <p className="text-white/50 text-[10px] font-bold uppercase mb-1">Ventas Hoy</p>
                    <p className="text-xl font-black text-white">{formatUsd(metrics.sales)}</p>
                    <p className="text-[10px] text-blue-400 mt-1">{metrics.txCount} Ops.</p>
                </motion.div>

                {/* Cash Card */}
                <motion.div 
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.2 }}
                    className="bg-slate-900/50 backdrop-blur-md p-5 rounded-3xl border border-white/5"
                >
                    <div className="w-10 h-10 rounded-full bg-amber-500/20 flex items-center justify-center mb-3">
                        <span className="material-icons text-amber-400">payments</span>
                    </div>
                    <p className="text-white/50 text-[10px] font-bold uppercase mb-1">Efectivo en Caja</p>
                    <p className="text-xl font-black text-white">{formatUsd(metrics.cash)}</p>
                    <p className="text-[10px] text-amber-400 mt-1">Disponible</p>
                </motion.div>
            </div>

            {/* RECENT ACTIVITY (Compact) */}
            <div className="px-6 flex-1 z-10 pb-24">
                <h3 className="text-sm font-bold text-white/40 uppercase tracking-widest mb-4">Actividad Reciente</h3>
                <div className="space-y-3">
                    {metrics.recentTxs.length === 0 ? (
                        <p className="text-white/20 text-xs text-center py-8">Sin movimientos hoy</p>
                    ) : (
                        metrics.recentTxs.map((tx, i) => (
                            <motion.div 
                                key={tx.id}
                                initial={{ x: -20, opacity: 0 }}
                                animate={{ x: 0, opacity: 1 }}
                                transition={{ delay: 0.1 * i }}
                                className="flex justify-between items-center p-4 bg-white/5 rounded-2xl border border-white/5"
                            >
                                <div className="flex items-center gap-3">
                                    <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
                                    <div>
                                        <p className="text-sm font-bold text-white">Venta #{tx.correlative.slice(-4)}</p>
                                        <p className="text-[10px] text-white/40">{new Date(tx.date).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</p>
                                    </div>
                                </div>
                                <span className="font-mono font-bold text-emerald-400">
                                    {formatUsd(tx.total / (tx.exchangeRateSnapshot || 1))}
                                </span>
                            </motion.div>
                        ))
                    )}
                </div>
            </div>

            {/* FLOATING ACTION BUTTON */}
            <div className="fixed bottom-24 right-6 z-50">
                <button 
                    onClick={shareReport}
                    className="w-14 h-14 bg-indigo-600 rounded-full flex items-center justify-center shadow-lg shadow-indigo-900/50 hover:scale-105 active:scale-95 transition-all text-white"
                >
                    <span className="material-icons">ios_share</span>
                </button>
            </div>
        </div>
    );
};

export default OwnerDashboard;
