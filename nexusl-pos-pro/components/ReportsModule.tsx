
import React, { useState, useEffect } from 'react';
import type { Transaction, Product, PaymentType } from '../types';
import { useStore } from '../store';
import { jsPDF } from 'jspdf';
import { motion } from 'framer-motion';
import { calculateReportData } from '../utils/reportHelpers';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';

interface ReportsModuleProps {
    currencyMode?: 'VES' | 'USD';
    exchangeRate?: number;
    transactions: Transaction[];
    products: Product[];
}

type DateRange = 'TODAY' | 'WEEK' | 'MONTH' | 'YEAR';
type ReportTab = 'DASHBOARD' | 'SHIFTS' | 'SALES' | 'PROFITABILITY' | 'DEPARTMENTS' | 'SUPPLIERS' | 'SELLERS' | 'ZONES' | 'CLIENTS' | 'INVENTORY' | 'LOW_ROTATION' | 'NEWS';

// Added shiftsReport to default data structure
const defaultData = {
    totalSalesBs: 0,
    previousSalesBs: 0,
    growthPercent: 0,
    projectedSalesBs: 0,
    profitBs: 0,
    avgTicketBs: 0,
    transactions: 0,
    chartLabels: [] as string[],
    currentPoints: [] as number[],
    previousPoints: [] as number[],
    topProducts: [] as any[],
    topClients: [] as any[],
    allClients: [] as any[],
    lowRotationProducts: [] as any[],
    profitabilityList: [] as any[],
    departmentsReport: [] as any[],
    suppliersReport: [] as any[],
    sellersReport: [] as any[],
    zonesReport: [] as any[],
    paymentMethods: [] as any[],
    newProducts: [] as any[],
    newCustomers: [] as any[],
    currentTxs: [] as Transaction[],
    shiftsReport: [] as { id: string, start: string, end: string, count: number, total: number, sellers: string }[],
    inventoryStats: { totalCostBs: 0, totalRetailBs: 0 }
};

const ReportsModule: React.FC<ReportsModuleProps> = ({ 
    currencyMode = 'VES', 
    exchangeRate = 1,
    transactions,
    products
}) => {
    const { loadTransactionsByRange, isLoading: isStoreLoading, companySettings, suppliers, users, customers } = useStore();
    
    // PERSISTENCIA LOCAL: Recuperar estado inicial
    const [range, setRange] = useState<DateRange>(() => {
        return (localStorage.getItem('nexus_report_range') as DateRange) || 'WEEK';
    });
    const [activeTab, setActiveTab] = useState<ReportTab>(() => {
        return (localStorage.getItem('nexus_report_tab') as ReportTab) || 'DASHBOARD';
    });

    const [isExporting, setIsExporting] = useState(false);
    
    // Worker State
    const [reportData, setReportData] = useState<typeof defaultData>(defaultData);
    const [isCalculating, setIsCalculating] = useState(true);
    const [workerError, setWorkerError] = useState(false);

    // PERSISTENCIA LOCAL: Guardar cambios
    useEffect(() => {
        localStorage.setItem('nexus_report_range', range);
    }, [range]);

    useEffect(() => {
        localStorage.setItem('nexus_report_tab', activeTab);
    }, [activeTab]);

    useEffect(() => {
        // Load data from the beginning of the previous year to allow year-over-year comparison
        const now = new Date();
        const startOfPrevYear = new Date(now.getFullYear() - 1, 0, 1).toISOString();
        const end = new Date().toISOString();
        loadTransactionsByRange(startOfPrevYear, end);
    }, []);

    // HYBRID CALCULATION EFFECT (Worker -> Fallback to Main Thread)
    useEffect(() => {
        setIsCalculating(true);
        setWorkerError(false);
        
        let worker: Worker | null = null;
        let isMounted = true;

        const runCalculation = () => {
            try {
                // Try instantiating worker
                worker = new Worker(new URL('../workers/reportsWorker.ts', import.meta.url), { 
                    type: 'module' 
                });

                worker.onmessage = (e) => {
                    if (!isMounted) return;
                    if (e.data && !e.data.error) {
                        setReportData(e.data);
                        setIsCalculating(false);
                    } else {
                        console.warn("Worker reported error, falling back to main thread:", e.data?.error);
                        fallbackToMainThread();
                    }
                };

                worker.onerror = (err) => {
                    if (!isMounted) return;
                    console.warn("Worker error, falling back to main thread:", err);
                    fallbackToMainThread();
                };

                worker.postMessage({
                    range,
                    transactions,
                    products,
                    exchangeRate,
                    customers,
                    users,
                    suppliers
                });

            } catch (e) {
                console.warn("Failed to instantiate worker, falling back to main thread:", e);
                fallbackToMainThread();
            }
        };

        const fallbackToMainThread = () => {
            // Run calculation in a timeout to unblock UI briefly if possible
            setTimeout(() => {
                try {
                    const result = calculateReportData({
                        range,
                        transactions,
                        products,
                        exchangeRate,
                        customers,
                        users,
                        suppliers
                    });
                    if (isMounted) {
                        setReportData(result);
                        setIsCalculating(false);
                    }
                } catch (err) {
                    console.error("Main thread calculation failed:", err);
                    if (isMounted) {
                        setWorkerError(true);
                        setIsCalculating(false);
                    }
                }
            }, 50);
        };

        runCalculation();

        return () => {
            isMounted = false;
            if (worker) worker.terminate();
        };
    }, [range, transactions, products, exchangeRate, customers, users, suppliers]);

    const data = reportData;

    const formatCurrency = (amountBs: number) => {
        if (currencyMode === 'USD' && exchangeRate > 0) {
            return `$ ${(amountBs / exchangeRate).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        }
        return `Bs. ${amountBs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    };

    const renderDualLineChart = () => {
        const height = 150;
        const width = 500; 
        
        // Safety check for array existence
        const currentPts = data.currentPoints || [];
        const prevPts = data.previousPoints || [];

        const allPoints = [...currentPts, ...prevPts];
        const maxVal = Math.max(...allPoints, 10); 
        
        const createPath = (points: number[]) => {
            return points.map((val, i) => {
                const x = (i / (points.length - 1)) * width;
                const y = height - ((val / maxVal) * height * 0.8) - 10;
                return `${x},${y}`;
            }).join(' ');
        };

        const currentLine = createPath(currentPts);
        const previousLine = createPath(prevPts);

        const areaPath = currentLine ? `${currentLine} L${width},${height} L0,${height} Z` : '';

        return (
            <div className="relative w-full h-full">
                <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible" preserveAspectRatio="none">
                    <defs>
                        <linearGradient id="chartGradient" x1="0" x2="0" y1="0" y2="1">
                            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.4" />
                            <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
                        </linearGradient>
                        <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
                            <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#6366f1" floodOpacity="0.3" />
                        </filter>
                    </defs>
                    
                    {previousLine && (
                        <polyline 
                            fill="none" 
                            stroke="#cbd5e1" 
                            strokeWidth="2" 
                            strokeDasharray="5,5" 
                            points={previousLine} 
                            vectorEffect="non-scaling-stroke"
                        />
                    )}

                    {areaPath && (
                        <path d={`M0,${height} ${currentLine.split(' ')[0]} ${areaPath}`} fill="url(#chartGradient)" />
                    )}

                    {currentLine && (
                        <polyline 
                            fill="none" 
                            stroke="#6366f1" 
                            strokeWidth="3" 
                            points={currentLine} 
                            filter="url(#shadow)"
                            strokeLinecap="round" 
                            strokeLinejoin="round"
                            vectorEffect="non-scaling-stroke"
                        />
                    )}

                    {currentPts.map((val, i) => {
                        const x = (i / (currentPts.length - 1)) * width;
                        const y = height - ((val / maxVal) * height * 0.8) - 10;
                        return (
                            <circle key={i} cx={x} cy={y} r="3" fill="#fff" stroke="#6366f1" strokeWidth="2" />
                        );
                    })}
                </svg>
            </div>
        );
    };

    const generateGenericPDF = async (title: string, columns: string[], rows: (string | number)[][]) => {
        setIsExporting(true);
        try {
            const doc = new jsPDF();
            const pageHeight = doc.internal.pageSize.getHeight();
            const pageWidth = doc.internal.pageSize.getWidth();
            const companyName = companySettings?.name || 'NEXUS POS';

            doc.setFillColor(30, 41, 59);
            doc.rect(0, 0, pageWidth, 40, 'F');
            doc.setFont("helvetica", "bold");
            doc.setFontSize(20);
            doc.setTextColor(255, 255, 255);
            doc.text(companyName.toUpperCase(), 15, 20);
            doc.setFontSize(10);
            doc.setFont("helvetica", "normal");
            doc.text(title, 15, 28);
            doc.text(`Periodo: ${range} - Fecha: ${new Date().toLocaleDateString()}`, 15, 34);

            let yPos = 50;
            const margin = 15;
            const colWidth = (pageWidth - (margin * 2)) / columns.length;

            doc.setFillColor(241, 245, 249);
            doc.rect(margin, yPos, pageWidth - (margin * 2), 8, 'F');
            doc.setTextColor(71, 85, 105);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(9);
            
            columns.forEach((col, i) => {
                const align = i === columns.length - 1 ? 'right' : 'left';
                const x = align === 'right' ? pageWidth - margin - 2 : margin + 2 + (i * colWidth);
                doc.text(col, x, yPos + 5.5, { align });
            });
            yPos += 10;

            rows.forEach((row, index) => {
                if (yPos > pageHeight - 20) {
                    doc.addPage();
                    yPos = 20;
                }
                doc.setTextColor(30, 41, 59);
                doc.setFont("helvetica", "normal");
                doc.setFontSize(8);
                if (index % 2 !== 0) {
                    doc.setFillColor(248, 250, 252);
                    doc.rect(margin, yPos - 3, pageWidth - (margin * 2), 6, 'F');
                }
                row.forEach((cell, i) => {
                    const align = i === columns.length - 1 ? 'right' : 'left';
                    const x = align === 'right' ? pageWidth - margin - 2 : margin + 2 + (i * colWidth);
                    if (i === columns.length - 1) doc.setFont("helvetica", "bold");
                    else doc.setFont("helvetica", "normal");
                    doc.text(String(cell), x, yPos, { align });
                });
                yPos += 7;
            });

            const filename = `${title.replace(/\s/g, '_')}_${range}.pdf`;

            if (Capacitor.isNativePlatform()) {
                const base64 = doc.output('datauristring').split(',')[1];
                await Filesystem.writeFile({
                    path: filename,
                    data: base64,
                    directory: Directory.Documents,
                });
                alert(`Reporte guardado en Documentos/${filename}`);
            } else {
                doc.save(filename);
            }

        } catch (e) {
            console.error(e);
        } finally {
            setIsExporting(false);
        }
    };

    const renderGenericList = (title: string, items: { name: string, amount: number }[], icon: string) => (
        <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100">
            <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-gray-700 text-sm flex items-center gap-2">
                    <span className="material-icons text-indigo-500 text-base">{icon}</span>
                    {title}
                </h3>
                <button 
                    onClick={() => generateGenericPDF(title, ['NOMBRE', 'TOTAL VENTAS (Bs)'], items.map(i => [i.name, i.amount.toLocaleString('es-VE', {minimumFractionDigits: 2})]))}
                    disabled={isExporting}
                    className="text-xs text-indigo-600 font-bold hover:underline disabled:opacity-50"
                >
                    {isExporting ? 'Generando...' : 'Exportar PDF'}
                </button>
            </div>
            <div className="space-y-4">
                {items.length === 0 ? <p className="text-xs text-gray-400 text-center py-4">Sin datos registrados</p> : items.map((item, idx) => {
                    const percentage = data.totalSalesBs > 0 ? (item.amount / data.totalSalesBs) * 100 : 0;
                    return (
                        <div key={idx} className="group">
                            <div className="flex justify-between text-xs mb-1">
                                <span className="font-medium text-gray-600 truncate pr-2">{item.name}</span>
                                <span className="font-bold text-gray-800">{formatCurrency(item.amount)}</span>
                            </div>
                            <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
                                <div className="h-full rounded-full bg-indigo-500" style={{ width: `${percentage}%` }}></div>
                            </div>
                            <div className="text-[9px] text-gray-400 text-right mt-0.5">{percentage.toFixed(1)}%</div>
                        </div>
                    );
                })}
            </div>
        </div>
    );

    if (workerError) {
        return (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center text-gray-500">
                <span className="material-icons text-4xl mb-2 text-red-400">report_problem</span>
                <p>No se pudo calcular los reportes.</p>
                <p className="text-xs mt-2">Intente recargar la página o contacte soporte.</p>
            </div>
        );
    }

    return (
        <div className="h-full flex flex-col animate-fade-in-up pb-24 overflow-y-auto custom-scrollbar bg-gray-50/50 relative">
            {/* LOADING SPINNER FOR WORKER OR FETCH */}
            {(isStoreLoading || isCalculating) && (
                <div className="absolute top-0 left-0 right-0 z-50 flex justify-center py-2">
                    <span className="bg-indigo-600 text-white text-[10px] px-3 py-1 rounded-full shadow-lg flex items-center gap-2">
                        <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                        {isStoreLoading ? 'Cargando datos...' : 'Calculando estadísticas...'}
                    </span>
                </div>
            )}
            
            <div className="flex flex-col gap-4 mb-6 px-1 pt-4">
                <div className="flex justify-between items-center px-3">
                    <div>
                        <h2 className="text-xl font-bold text-gray-800">Reportes</h2>
                        <div className="text-xs text-gray-500 font-medium mt-1 flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                            Estadísticas en tiempo real
                        </div>
                    </div>
                    <div className="flex gap-2">
                        <select 
                            value={range} 
                            onChange={(e) => setRange(e.target.value as DateRange)}
                            className="bg-white border border-gray-200 text-gray-700 text-xs font-bold rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-100 shadow-sm"
                        >
                            <option value="TODAY">Hoy</option>
                            <option value="WEEK">Semana</option>
                            <option value="MONTH">Mes</option>
                            <option value="YEAR">Año</option>
                        </select>
                    </div>
                </div>

                <div className="flex p-1 bg-white rounded-xl border border-gray-100 shadow-sm overflow-x-auto no-scrollbar gap-1 mx-2">
                    {[
                        { id: 'DASHBOARD', label: 'RESUMEN', icon: 'dashboard' },
                        { id: 'SHIFTS', label: 'CIERRES', icon: 'lock_clock' },
                        { id: 'PROFITABILITY', label: 'RENTABILIDAD', icon: 'trending_up' },
                        { id: 'SALES', label: 'VENTAS', icon: 'receipt_long' },
                        { id: 'ZONES', label: 'ZONAS', icon: 'place' },
                        { id: 'DEPARTMENTS', label: 'DEPTS', icon: 'category' },
                        { id: 'SUPPLIERS', label: 'PROV', icon: 'local_shipping' },
                        { id: 'SELLERS', label: 'VEND', icon: 'badge' },
                        { id: 'CLIENTS', label: 'CLIENTES', icon: 'groups' },
                        { id: 'INVENTORY', label: 'STOCK', icon: 'inventory_2' },
                        { id: 'LOW_ROTATION', label: 'HUESOS', icon: 'trending_down' },
                    ].map((tab) => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id as ReportTab)}
                            className={`flex items-center gap-1 px-3 py-2 text-[10px] font-bold rounded-lg transition-all whitespace-nowrap ${
                                activeTab === tab.id 
                                ? 'bg-indigo-50 text-indigo-600 shadow-sm' 
                                : 'text-gray-400 hover:text-gray-600'
                            }`}
                        >
                            <span className="material-icons text-[14px]">{tab.icon}</span>
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* DASHBOARD TAB */}
            {activeTab === 'DASHBOARD' && (
                <div className="animate-fade-in space-y-6 px-4">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="bg-white rounded-3xl p-5 shadow-sm border border-gray-100 relative overflow-hidden group">
                            <div className="absolute top-0 right-0 w-16 h-16 bg-indigo-50 rounded-bl-full -mr-2 -mt-2 transition-transform group-hover:scale-110"></div>
                            <p className="text-gray-400 text-[10px] font-bold uppercase tracking-wider mb-1 relative z-10">Ventas {range === 'TODAY' ? 'Hoy' : range === 'WEEK' ? 'Semana' : 'Mes'}</p>
                            <h3 className="text-xl sm:text-2xl font-black text-gray-800 relative z-10">{formatCurrency(data.totalSalesBs)}</h3>
                            
                            <div className="flex items-center gap-2 mt-2 relative z-10">
                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center ${data.growthPercent >= 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'}`}>
                                    <span className="material-icons text-[12px] mr-0.5">{data.growthPercent >= 0 ? 'arrow_upward' : 'arrow_downward'}</span>
                                    {Math.abs(data.growthPercent).toFixed(1)}%
                                </span>
                                <span className="text-[9px] text-gray-400">vs anterior</span>
                            </div>
                        </div>

                        <div className="bg-gradient-to-br from-indigo-600 to-violet-700 rounded-3xl p-5 text-white shadow-lg shadow-indigo-200 relative overflow-hidden">
                            <div className="absolute -bottom-4 -right-4 w-24 h-24 bg-white opacity-10 rounded-full blur-xl"></div>
                            <div className="flex justify-between items-start">
                                <div>
                                    <p className="text-indigo-100 text-[10px] font-bold uppercase tracking-wider mb-1">Expectativa de Cierre</p>
                                    <h3 className="text-xl sm:text-2xl font-black">{formatCurrency(data.projectedSalesBs)}</h3>
                                </div>
                                <span className="material-icons text-white/30 text-2xl">trending_up</span>
                            </div>
                            <p className="text-[9px] text-indigo-200 mt-3 font-medium">
                                Proyección basada en el ritmo actual
                            </p>
                        </div>

                        <div className="bg-white border border-gray-100 rounded-3xl p-5 shadow-sm">
                            <p className="text-gray-400 text-[10px] font-bold uppercase mb-1">Ganancia Estimada</p>
                            <h3 className="text-xl font-bold text-gray-800">{formatCurrency(data.profitBs)}</h3>
                            <div className="w-full bg-gray-100 rounded-full h-1.5 mt-3 overflow-hidden">
                                <div className="bg-emerald-500 h-full rounded-full" style={{ width: data.totalSalesBs > 0 ? `${Math.min(100, (data.profitBs/data.totalSalesBs)*100)}%` : '0%' }}></div>
                            </div>
                            <p className="text-[9px] text-gray-400 mt-1 text-right">{data.totalSalesBs > 0 ? ((data.profitBs/data.totalSalesBs)*100).toFixed(1) : 0}% Margen</p>
                        </div>

                        <div className="bg-white border border-gray-100 rounded-3xl p-5 shadow-sm">
                             <p className="text-gray-400 text-[10px] font-bold uppercase mb-1">Ticket Promedio</p>
                             <h3 className="text-xl font-bold text-gray-800">{formatCurrency(data.avgTicketBs)}</h3>
                             <p className="text-[9px] text-gray-400 mt-1 flex items-center gap-1">
                                 <span className="material-icons text-[10px]">receipt</span>
                                 {data.transactions} Transacciones
                             </p>
                        </div>
                    </div>

                    <div className="bg-white rounded-[2rem] p-6 shadow-sm border border-gray-100">
                        <div className="flex justify-between items-center mb-6">
                            <div>
                                <h3 className="font-bold text-gray-800 text-sm">Rendimiento de Ventas</h3>
                                <p className="text-[10px] text-gray-400">Comparativa con periodo anterior</p>
                            </div>
                            <div className="flex gap-4">
                                <div className="flex items-center gap-1.5">
                                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-500"></span>
                                    <span className="text-[10px] font-bold text-gray-500 uppercase">Actual</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <span className="w-2.5 h-2.5 rounded-full border-2 border-slate-300 border-dashed bg-transparent"></span>
                                    <span className="text-[10px] font-bold text-gray-400 uppercase">Anterior</span>
                                </div>
                            </div>
                        </div>
                        
                        <div className="h-64 w-full">
                            {renderDualLineChart()}
                        </div>
                        
                        <div className="flex justify-between mt-4 px-2 border-t border-gray-50 pt-2">
                            {data.chartLabels.map((l, i) => (
                                <span key={i} className="text-[9px] text-gray-400 font-bold uppercase tracking-wider">{l}</span>
                            ))}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100">
                            <h3 className="font-bold text-gray-700 mb-4 text-sm">Métodos de Pago</h3>
                            <div className="space-y-4">
                                {data.paymentMethods.length === 0 ? <p className="text-xs text-gray-400 text-center py-4">Sin datos de pagos</p> : data.paymentMethods.map((method, idx) => (
                                    <div key={idx} className="group">
                                        <div className="flex justify-between text-xs mb-1">
                                            <span className="font-medium text-gray-600 group-hover:text-indigo-600 transition-colors">{method.name}</span>
                                            <span className="font-bold text-gray-800">{method.percentage}%</span>
                                        </div>
                                        <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
                                            <div className={`h-full rounded-full ${method.color}`} style={{ width: `${method.percentage}%` }}></div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100 flex flex-col">
                            <h3 className="font-bold text-gray-700 mb-4 text-sm">Top Productos</h3>
                            <div className="flex-1 overflow-auto no-scrollbar">
                                <table className="w-full text-left">
                                    <tbody className="text-xs">
                                        {data.topProducts.length === 0 ? <tr><td className="text-center text-gray-400 py-4">Sin ventas registradas</td></tr> : data.topProducts.map((prod, idx) => (
                                            <tr key={idx} className="border-b border-gray-50 last:border-0">
                                                <td className="py-3 pl-0">
                                                    <div className="flex items-center gap-3">
                                                        <div className={`w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-bold ${idx === 0 ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-600'}`}>
                                                            {idx + 1}
                                                        </div>
                                                        <span className="font-medium text-gray-700 line-clamp-1">{prod.name}</span>
                                                    </div>
                                                </td>
                                                <td className="py-3 text-right text-gray-500 font-medium">{prod.qty} un.</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* SHIFTS TAB (NEW) */}
            {activeTab === 'SHIFTS' && (
                <div className="animate-fade-in space-y-4 px-4">
                    <div className="bg-indigo-600 rounded-3xl p-6 text-white shadow-lg shadow-indigo-200/50 flex flex-col sm:flex-row justify-between items-center gap-4">
                        <div>
                            <p className="text-indigo-200 text-xs font-bold uppercase tracking-wider mb-1">Total Ventas Tienda</p>
                            <h3 className="text-3xl font-black">{formatCurrency(data.totalSalesBs)}</h3>
                            <p className="text-xs text-indigo-100 opacity-80 mt-1">{range === 'TODAY' ? 'En el día de hoy' : `En ${range.toLowerCase()}`}</p>
                        </div>
                        <div className="text-center sm:text-right">
                            <span className="block text-4xl font-black">{data.shiftsReport.length}</span>
                            <span className="text-xs font-bold text-indigo-200 uppercase">Cierres Realizados</span>
                        </div>
                    </div>

                    <div className="flex justify-end">
                        <button 
                            onClick={() => generateGenericPDF('Historial de Cierres', ['TURNO ID', 'FECHA INICIO', 'CAJEROS', 'OPS', 'TOTAL'], data.shiftsReport.map(s => [s.id.slice(-6), new Date(s.start).toLocaleString(), s.sellers, s.count, formatCurrency(s.total)]))}
                            disabled={isExporting}
                            className="bg-white text-indigo-600 border border-indigo-100 px-4 py-2 rounded-xl text-xs font-bold shadow hover:bg-indigo-50 transition-all flex items-center gap-2"
                        >
                            <span className="material-icons text-sm">picture_as_pdf</span> Exportar Lista
                        </button>
                    </div>

                    <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left">
                                <thead className="bg-gray-50 text-[10px] uppercase font-bold text-gray-400">
                                    <tr>
                                        <th className="p-4 rounded-tl-xl">ID Turno</th>
                                        <th className="p-4">Fecha / Hora</th>
                                        <th className="p-4">Cajero(s)</th>
                                        <th className="p-4 text-center">Transacc.</th>
                                        <th className="p-4 rounded-tr-xl text-right">Total Cierre</th>
                                    </tr>
                                </thead>
                                <tbody className="text-xs">
                                    {data.shiftsReport.length === 0 ? (
                                        <tr><td colSpan={5} className="text-center py-8 text-gray-400">Sin cierres de caja en este periodo</td></tr>
                                    ) : (
                                        data.shiftsReport.map((s, idx) => (
                                            <tr key={idx} className="border-b border-gray-50 last:border-0 hover:bg-gray-50 transition-colors">
                                                <td className="p-4 font-mono font-bold text-indigo-600">{s.id.includes('SHIFT') ? s.id.slice(-8) : s.id}</td>
                                                <td className="p-4 text-gray-600">
                                                    <div className="flex flex-col">
                                                        <span className="font-bold">{new Date(s.start).toLocaleDateString()}</span>
                                                        <span className="text-[10px] text-gray-400">{new Date(s.start).toLocaleTimeString()} - {new Date(s.end).toLocaleTimeString()}</span>
                                                    </div>
                                                </td>
                                                <td className="p-4 text-gray-600 max-w-[150px] truncate">{s.sellers}</td>
                                                <td className="p-4 text-center font-bold text-gray-700">{s.count}</td>
                                                <td className="p-4 text-right font-black text-gray-800">{formatCurrency(s.total)}</td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* PROFITABILITY TAB */}
            {activeTab === 'PROFITABILITY' && (
                <div className="animate-fade-in space-y-6 px-4">
                    <div className="bg-emerald-50 p-4 rounded-3xl border border-emerald-100 mb-4">
                        <div className="flex items-center gap-2 text-emerald-700 mb-1">
                            <span className="material-icons text-sm">monetization_on</span>
                            <h3 className="font-bold text-xs">Análisis de Rentabilidad</h3>
                        </div>
                        <p className="text-[10px] text-emerald-600">Descubre qué productos generan mayor ganancia neta, no solo volumen.</p>
                    </div>

                    <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100">
                        <table className="w-full text-left">
                            <thead className="text-[10px] uppercase font-bold text-gray-400">
                                <tr>
                                    <th className="pb-3">Producto</th>
                                    <th className="pb-3 text-right">Ventas</th>
                                    <th className="pb-3 text-right">Ganancia</th>
                                    <th className="pb-3 text-right">Margen</th>
                                </tr>
                            </thead>
                            <tbody className="text-xs">
                                {data.profitabilityList.length === 0 ? (
                                    <tr><td colSpan={4} className="text-center py-4 text-gray-400">Sin datos suficientes</td></tr>
                                ) : (
                                    data.profitabilityList.map((p, idx) => (
                                        <tr key={idx} className="border-b border-gray-50 last:border-0 hover:bg-gray-50 transition-colors">
                                            <td className="py-3 font-medium text-gray-700 max-w-[120px] truncate">{p.name}</td>
                                            <td className="py-3 text-right text-gray-500">{formatCurrency(p.total)}</td>
                                            <td className="py-3 text-right font-bold text-emerald-600">{formatCurrency(p.profit)}</td>
                                            <td className="py-3 text-right">
                                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${p.margin > 30 ? 'bg-emerald-100 text-emerald-700' : p.margin > 15 ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'}`}>
                                                    {p.margin.toFixed(1)}%
                                                </span>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* NEWS TAB */}
            {activeTab === 'NEWS' && (
                <div className="animate-fade-in space-y-6 px-4">
                    <div className="bg-purple-50 p-4 rounded-3xl border border-purple-100 mb-4">
                        <div className="flex items-center gap-2 text-purple-700 mb-1">
                            <span className="material-icons text-sm">new_releases</span>
                            <h3 className="font-bold text-xs">Registros Recientes</h3>
                        </div>
                        <p className="text-[10px] text-purple-600">Listado de altas nuevas en el periodo seleccionado ({range}).</p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100">
                            <div className="flex justify-between items-center mb-4">
                                <h3 className="font-bold text-gray-700 text-sm flex items-center gap-2">
                                    <span className="material-icons text-emerald-500 text-base">person_add</span>
                                    Clientes Nuevos ({data.newCustomers.length})
                                </h3>
                                <button 
                                    onClick={() => generateGenericPDF('Clientes Nuevos', ['NOMBRE', 'DOC', 'TELÉFONO'], data.newCustomers.map(c => [c.name, c.docId, c.phone || '-']))}
                                    className="text-xs text-indigo-600 font-bold hover:underline"
                                    disabled={data.newCustomers.length === 0}
                                >
                                    Ver PDF
                                </button>
                            </div>
                            <div className="space-y-3 max-h-60 overflow-y-auto custom-scrollbar">
                                {data.newCustomers.length === 0 ? <p className="text-xs text-gray-400 text-center">Sin clientes nuevos</p> : data.newCustomers.map(c => (
                                    <div key={c.id} className="flex justify-between items-center bg-gray-50 p-3 rounded-xl">
                                        <div>
                                            <p className="font-bold text-xs text-gray-700">{c.name}</p>
                                            <p className="text-[9px] text-gray-400">{c.docId}</p>
                                        </div>
                                        <span className="text-[9px] bg-white px-2 py-1 rounded border border-gray-200 text-gray-500">{new Date(c.id).toLocaleDateString()}</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100">
                            <div className="flex justify-between items-center mb-4">
                                <h3 className="font-bold text-gray-700 text-sm flex items-center gap-2">
                                    <span className="material-icons text-blue-500 text-base">add_box</span>
                                    Productos Nuevos ({data.newProducts.length})
                                </h3>
                                <button 
                                    onClick={() => generateGenericPDF('Productos Nuevos', ['NOMBRE', 'SKU', 'PRECIO'], data.newProducts.map(p => [p.name, p.sku, formatCurrency(p.price * exchangeRate)]))}
                                    className="text-xs text-indigo-600 font-bold hover:underline"
                                    disabled={data.newProducts.length === 0}
                                >
                                    Ver PDF
                                </button>
                            </div>
                            <div className="space-y-3 max-h-60 overflow-y-auto custom-scrollbar">
                                {data.newProducts.length === 0 ? <p className="text-xs text-gray-400 text-center">Sin productos nuevos</p> : data.newProducts.map(p => (
                                    <div key={p.id} className="flex justify-between items-center bg-gray-50 p-3 rounded-xl">
                                        <div>
                                            <p className="font-bold text-xs text-gray-700 line-clamp-1">{p.name}</p>
                                            <p className="text-[9px] text-gray-400">{p.sku} • {p.department}</p>
                                        </div>
                                        <div className="text-right">
                                            <p className="font-bold text-xs text-indigo-600">{formatCurrency(p.price * exchangeRate)}</p>
                                            <span className="text-[9px] text-gray-400">{new Date(p.id).toLocaleDateString()}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* DEPARTMENTS TAB */}
            {activeTab === 'DEPARTMENTS' && (
                <div className="animate-fade-in px-4">
                    {renderGenericList('Ventas por Departamento', data.departmentsReport, 'category')}
                </div>
            )}

            {/* SUPPLIERS TAB */}
            {activeTab === 'SUPPLIERS' && (
                <div className="animate-fade-in px-4">
                    <div className="bg-blue-50 p-4 rounded-3xl border border-blue-100 mb-4">
                        <div className="flex items-center gap-2 text-blue-700 mb-1">
                            <span className="material-icons text-sm">info</span>
                            <h3 className="font-bold text-xs">Ventas por Proveedor</h3>
                        </div>
                        <p className="text-[10px] text-blue-600">Representa el valor total vendido agrupado por el proveedor del producto.</p>
                    </div>
                    {renderGenericList('Rendimiento de Proveedores', data.suppliersReport, 'local_shipping')}
                </div>
            )}

            {/* ZONES TAB */}
            {activeTab === 'ZONES' && (
                <div className="animate-fade-in px-4">
                    <div className="bg-orange-50 p-4 rounded-3xl border border-orange-100 mb-4">
                        <div className="flex items-center gap-2 text-orange-700 mb-1">
                            <span className="material-icons text-sm">place</span>
                            <h3 className="font-bold text-xs">Ventas por Zona (Zonas Calientes)</h3>
                        </div>
                        <p className="text-[10px] text-orange-600">Identifica las zonas geográficas con mayor facturación.</p>
                        <p className="text-[9px] text-orange-500 mt-1">* Se agrupan variaciones de nombres (Ej: "El Recreo" = "Recreo")</p>
                    </div>
                    {renderGenericList('Ventas por Ubicación', data.zonesReport, 'map')}
                </div>
            )}

            {/* SELLERS TAB */}
            {activeTab === 'SELLERS' && (
                <div className="animate-fade-in px-4">
                    {renderGenericList('Rendimiento de Vendedores', data.sellersReport, 'badge')}
                </div>
            )}

            {/* SALES TAB */}
            {activeTab === 'SALES' && (
                <div className="animate-fade-in space-y-4 px-4">
                    <div className="flex justify-end">
                        <button 
                            onClick={() => generateGenericPDF('Reporte Detallado de Ventas', ['FECHA', 'DOC', 'CLIENTE', 'VENDEDOR', 'TOTAL'], data.currentTxs.map(t => [new Date(t.date).toLocaleDateString(), t.correlative, t.customer?.name || 'General', users.find(u=>u.id===t.sellerId)?.username || 'Sistema', formatCurrency(t.total)]))}
                            disabled={isExporting}
                            className="bg-indigo-600 text-white px-4 py-2 rounded-xl text-xs font-bold shadow hover:bg-indigo-700 transition-all flex items-center gap-2"
                        >
                            <span className="material-icons text-sm">picture_as_pdf</span> Exportar PDF
                        </button>
                    </div>
                    <div className="bg-white rounded-3xl p-4 shadow-sm border border-gray-100 overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left">
                                <thead className="bg-gray-50 text-[10px] uppercase font-bold text-gray-400">
                                    <tr>
                                        <th className="p-3 rounded-l-xl">Fecha</th>
                                        <th className="p-3">Doc</th>
                                        <th className="p-3">Cliente</th>
                                        <th className="p-3">Vendedor</th>
                                        <th className="p-3 rounded-r-xl text-right">Total</th>
                                    </tr>
                                </thead>
                                <tbody className="text-xs">
                                    {data.currentTxs.length === 0 ? (
                                        <tr><td colSpan={5} className="text-center py-6 text-gray-400">Sin ventas en este periodo</td></tr>
                                    ) : (
                                        data.currentTxs.map(t => (
                                            <tr key={t.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50 transition-colors">
                                                <td className="p-3 text-gray-500 whitespace-nowrap">{new Date(t.date).toLocaleString()}</td>
                                                <td className="p-3 font-bold text-gray-700">{t.correlative}</td>
                                                <td className="p-3 text-gray-600 max-w-[150px] truncate">{t.customer?.name || 'General'}</td>
                                                <td className="p-3 text-gray-500">{users.find(u=>u.id === t.sellerId)?.username || 'N/A'}</td>
                                                <td className="p-3 text-right font-bold text-indigo-600">{formatCurrency(t.total)}</td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* LOW ROTATION TAB */}
            {activeTab === 'LOW_ROTATION' && (
                <div className="animate-fade-in space-y-6 px-4">
                    <div className="bg-orange-50 p-4 rounded-3xl border border-orange-100">
                        <div className="flex items-center gap-2 text-orange-700 mb-1">
                            <span className="material-icons text-sm">warning</span>
                            <h3 className="font-bold text-xs">Productos "Huesos" (Sin ventas &gt; 30 días)</h3>
                        </div>
                        <p className="text-[10px] text-orange-600">Prioriza liquidar este inventario para recuperar capital.</p>
                    </div>
                    <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100">
                        <table className="w-full text-left">
                            <thead className="text-[10px] uppercase font-bold text-gray-400">
                                <tr>
                                    <th className="pb-3">Producto</th>
                                    <th className="pb-3">Stock</th>
                                    <th className="pb-3 text-right">Capital Estancado</th>
                                </tr>
                            </thead>
                            <tbody className="text-xs">
                                {data.lowRotationProducts.length === 0 ? <tr><td colSpan={3} className="text-center py-4 text-gray-400">Todo el inventario está rotando bien</td></tr> : data.lowRotationProducts.map((p, idx) => (
                                    <tr key={idx} className="border-b border-gray-50 last:border-0 hover:bg-gray-50 transition-colors">
                                        <td className="py-3 font-medium text-gray-700">{p.name}</td>
                                        <td className="py-3 text-gray-500">{p.stock} un.</td>
                                        <td className="py-3 text-right font-bold text-red-500">{formatCurrency(p.cost * p.stock)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* CLIENTS TAB */}
            {activeTab === 'CLIENTS' && (
                <div className="animate-fade-in px-4">
                    <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="font-bold text-gray-700 text-sm">Mejores Clientes</h3>
                            <button 
                                onClick={() => generateGenericPDF('Clientes', ['NOMBRE', 'DOC', 'TOTAL COMPRAS', 'TRANSACCIONES', 'ULTIMA'], data.allClients.map((c: any) => [c.name, c.docId, formatCurrency(c.total), c.count, c.last]))}
                                className="text-xs text-indigo-600 font-bold hover:underline"
                            >
                                Exportar Todo
                            </button>
                        </div>
                        <div className="space-y-3">
                            {data.topClients.map((c: any, idx: any) => (
                                <div key={idx} className="flex justify-between items-center border-b border-gray-50 pb-2 last:border-0">
                                    <div>
                                        <p className="text-xs font-bold text-gray-800">{c.name}</p>
                                        <p className="text-[10px] text-gray-400">{c.count} compras • Última: {c.last}</p>
                                    </div>
                                    <span className="text-xs font-black text-indigo-600">{formatCurrency(c.total)}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* INVENTORY TAB */}
            {activeTab === 'INVENTORY' && (
                <div className="animate-fade-in px-4 space-y-4">
                    <div className="bg-indigo-50 p-4 rounded-3xl border border-indigo-100">
                        <div className="flex justify-between items-center">
                            <div>
                                <p className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider mb-1">Valor Total Inventario (Costo)</p>
                                <h3 className="text-2xl font-black text-indigo-800">{formatCurrency(data.inventoryStats.totalCostBs)}</h3>
                            </div>
                            <div>
                                <p className="text-[10px] font-bold text-emerald-500 uppercase tracking-wider mb-1 text-right">Valor Total Venta (PVP)</p>
                                <h3 className="text-2xl font-black text-emerald-600 text-right">{formatCurrency(data.inventoryStats.totalRetailBs)}</h3>
                            </div>
                        </div>
                    </div>
                    <div className="text-center text-xs text-gray-400 mt-2">
                        * Calculado en base al stock actual y la tasa de cambio vigente.
                    </div>
                </div>
            )}
        </div>
    );
};

export default ReportsModule;
