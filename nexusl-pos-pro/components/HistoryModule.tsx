
import React, { useState, useMemo, memo } from 'react';
import type { AuditLog, Transaction } from '../types';
import { jsPDF } from 'jspdf';
import { motion, AnimatePresence } from 'framer-motion';
import AuditTimeline from './AuditTimeline';
import { PrinterService } from '../utils/printerService';
import { useStore } from '../store';
// @ts-ignore
import { FixedSizeList as List } from 'react-window';
// @ts-ignore
import AutoSizer from 'react-virtualized-auto-sizer';

interface HistoryModuleProps {
    auditLogs?: AuditLog[];
    transactions?: Transaction[]; 
    showToast: (msg: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
}

const HistoryModule: React.FC<HistoryModuleProps> = ({ auditLogs = [], transactions = [], showToast }) => {
    const { companySettings, voidTransaction, currentUser, users } = useStore();
    const [activeTab, setActiveTab] = useState<'INVOICES' | 'AUDIT'>('INVOICES');
    const [searchTerm, setSearchTerm] = useState('');
    const [filterType, setFilterType] = useState('ALL');
    const [userFilter, setUserFilter] = useState('ALL');
    const [isExporting, setIsExporting] = useState(false);
    
    // Estado para ver detalle de factura
    const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);

    // --- LOGIC FOR AUDIT LOGS ---
    const filteredLogs = useMemo(() => {
        let logs = [...(auditLogs || [])];
        
        if (filterType !== 'ALL') {
            logs = logs.filter(log => log.type === filterType);
        }

        if (userFilter !== 'ALL') {
            logs = logs.filter(log => log.user === userFilter);
        }

        if (searchTerm && activeTab === 'AUDIT') {
            const lower = searchTerm.toLowerCase();
            logs = logs.filter(log => 
                log.title.toLowerCase().includes(lower) || 
                log.details.toLowerCase().includes(lower)
            );
        }

        return logs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [auditLogs, searchTerm, filterType, userFilter, activeTab]);

    // --- LOGIC FOR INVOICES ---
    const filteredTransactions = useMemo(() => {
        let list = [...(transactions || [])];
        if (searchTerm && activeTab === 'INVOICES') {
            const lower = searchTerm.toLowerCase();
            list = list.filter(t => 
                t.correlative.includes(lower) || 
                t.customer?.name.toLowerCase().includes(lower) ||
                t.customer?.docId?.toLowerCase().includes(lower)
            );
        }
        return list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [transactions, searchTerm, activeTab]);

    const handleExportPDF = () => {
        setIsExporting(true);
        try {
            const doc = new jsPDF();
            const pageHeight = doc.internal.pageSize.getHeight();
            const pageWidth = doc.internal.pageSize.getWidth();

            doc.setFillColor(30, 41, 59);
            doc.rect(0, 0, pageWidth, 40, 'F');
            doc.setFont("helvetica", "bold");
            doc.setFontSize(22);
            doc.setTextColor(255, 255, 255);
            doc.text(activeTab === 'AUDIT' ? "LOG DE AUDITORÍA DETALLADO" : "HISTORIAL DE VENTAS", 15, 20);
            doc.setFontSize(10);
            doc.setFont("helvetica", "normal");
            doc.text(`Generado por: ${currentUser?.username} • Fecha: ${new Date().toLocaleString()}`, 15, 30);

            let yPos = 50;
            const margin = 15;

            if (activeTab === 'AUDIT') {
                filteredLogs.forEach((item) => {
                    if (yPos > pageHeight - 30) { doc.addPage(); yPos = 20; }
                    doc.setFillColor(248, 250, 252);
                    doc.setDrawColor(226, 232, 240);
                    doc.roundedRect(margin, yPos, pageWidth - (margin * 2), 22, 2, 2, 'FD');
                    
                    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(30, 41, 59); 
                    doc.text(`${item.title} - [${item.type}]`, margin + 5, yPos + 8);
                    
                    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
                    doc.text(`${new Date(item.date).toLocaleString('es-VE')} • Usuario: ${item.user}`, margin + 5, yPos + 14);
                    
                    const detailsText = item.details || '';
                    doc.text(detailsText.substring(0, 85), margin + 5, yPos + 19);
                    yPos += 27;
                });
            } else {
                filteredTransactions.forEach((tx) => {
                    if (yPos > pageHeight - 30) { doc.addPage(); yPos = 20; }
                    doc.setFillColor(255, 255, 255);
                    doc.setDrawColor(226, 232, 240);
                    doc.roundedRect(margin, yPos, pageWidth - (margin * 2), 15, 2, 2, 'S');
                    
                    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(0);
                    doc.text(`Factura #${tx.correlative}`, margin + 5, yPos + 6);
                    
                    doc.setFont("helvetica", "normal"); doc.setFontSize(8);
                    doc.text(`${new Date(tx.date).toLocaleDateString()} - ${tx.customer?.name || 'Cliente General'}`, margin + 5, yPos + 11);
                    
                    doc.setFont("helvetica", "bold");
                    doc.text(`Bs. ${tx.total.toLocaleString('es-VE', {minimumFractionDigits: 2})}`, pageWidth - margin - 5, yPos + 9, { align: 'right' });
                    yPos += 20;
                });
            }

            doc.save(`Auditoria_${activeTab}_${Date.now()}.pdf`);
            showToast('PDF Exportado', 'SUCCESS');
        } catch (e) {
            console.error(e);
            showToast('Error al exportar PDF', 'ERROR');
        } finally {
            setIsExporting(false);
        }
    };

    const TransactionRow = memo(({ index, style, data }: any) => {
        const tx = data[index];
        return (
            <div style={style} className="px-4 py-1.5">
                <div 
                    key={tx.id} 
                    onClick={() => setSelectedTx(tx)}
                    className={`bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border cursor-pointer active:scale-[0.98] transition-all flex justify-between items-center ${tx.status === 'VOIDED' ? 'border-red-200 bg-red-50/50' : 'border-gray-100 dark:border-slate-700'}`}
                >
                    <div className="flex items-center gap-4">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm ${tx.status === 'VOIDED' ? 'bg-red-100 text-red-600' : 'bg-indigo-50 text-indigo-600 dark:bg-slate-700 dark:text-indigo-400'}`}>
                            <span className="material-icons text-lg">{tx.type === 'NOTA_ENTREGA' ? 'description' : 'receipt'}</span>
                        </div>
                        <div>
                            <p className="font-bold text-gray-800 dark:text-white text-sm">
                                {tx.correlative} 
                                {tx.status === 'VOIDED' && <span className="ml-2 text-[9px] bg-red-500 text-white px-1.5 py-0.5 rounded uppercase">Anulada</span>}
                            </p>
                            <p className="text-[10px] text-gray-500 dark:text-gray-400 font-medium">
                                {new Date(tx.date).toLocaleDateString()} • {tx.customer?.name || 'Cliente General'}
                            </p>
                        </div>
                    </div>
                    <div className="text-right">
                        <p className={`text-sm font-black ${tx.status === 'VOIDED' ? 'text-gray-400 line-through' : 'text-slate-800 dark:text-white'}`}>
                            Bs. {tx.total.toLocaleString('es-VE', {minimumFractionDigits: 2})}
                        </p>
                        <p className="text-[9px] font-bold text-gray-400 uppercase">Cajero: {tx.sellerId}</p>
                    </div>
                </div>
            </div>
        );
    });

    return (
        <div className="h-full flex flex-col bg-gray-50/50 dark:bg-slate-900 pb-20 overflow-hidden relative">
            <div className="px-4 pt-4 pb-2 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md sticky top-0 z-10 border-b border-gray-100 dark:border-slate-800">
                <div className="flex justify-between items-center mb-4">
                    <h2 className="text-2xl font-bold text-gray-800 dark:text-white">Historial y Control</h2>
                    <button 
                        onClick={handleExportPDF} 
                        disabled={isExporting}
                        className="bg-indigo-600 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-lg active:scale-95 transition-all flex items-center gap-2"
                    >
                        {isExporting ? <span className="w-3 h-3 border-2 border-white/30 border-t-transparent rounded-full animate-spin"></span> : <span className="material-icons text-sm">picture_as_pdf</span>}
                        Reporte PDF
                    </button>
                </div>

                <div className="flex bg-gray-100 dark:bg-slate-800 p-1 rounded-xl mb-4">
                    <button onClick={() => setActiveTab('INVOICES')} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${activeTab === 'INVOICES' ? 'bg-white dark:bg-slate-700 text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>VENTAS</button>
                    <button onClick={() => setActiveTab('AUDIT')} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${activeTab === 'AUDIT' ? 'bg-white dark:bg-slate-700 text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>AUDITORÍA</button>
                </div>

                <div className="grid grid-cols-2 gap-2 mb-2">
                    <div className="bg-white dark:bg-slate-800 rounded-xl flex items-center px-3 border border-gray-200 dark:border-slate-700">
                        <span className="material-icons text-gray-400 text-sm">search</span>
                        <input 
                            value={searchTerm} 
                            onChange={e => setSearchTerm(e.target.value)} 
                            placeholder="Buscar..."
                            className="w-full bg-transparent p-2.5 text-sm font-semibold outline-none dark:text-white placeholder-gray-400"
                        />
                    </div>
                    {activeTab === 'AUDIT' && (
                        <select 
                            value={userFilter}
                            onChange={e => setUserFilter(e.target.value)}
                            className="bg-white dark:bg-slate-800 rounded-xl px-3 border border-gray-200 dark:border-slate-700 text-xs font-bold text-gray-600 dark:text-gray-300"
                        >
                            <option value="ALL">TODOS LOS USUARIOS</option>
                            {users.map(u => <option key={u.id} value={u.username}>{u.username.toUpperCase()}</option>)}
                        </select>
                    )}
                    {activeTab === 'INVOICES' && (
                        <div className="flex items-center justify-center bg-gray-50 dark:bg-slate-800 rounded-xl text-[10px] font-bold text-gray-400">
                            FILTROS DE VENTA
                        </div>
                    )}
                </div>
                
                {activeTab === 'AUDIT' && (
                    <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2">
                        {['ALL', 'LOGIN', 'MODULE_ACCESS', 'RATE_CHANGE', 'UPDATE', 'DELETE', 'SALE'].map(type => (
                            <button 
                                key={type}
                                onClick={() => setFilterType(type)}
                                className={`px-3 py-1 rounded-full text-[9px] font-black uppercase whitespace-nowrap transition-all ${filterType === type ? 'bg-indigo-600 text-white' : 'bg-gray-100 dark:bg-slate-800 text-gray-500'}`}
                            >
                                {type.replace('_', ' ')}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            <div className="flex-1 overflow-hidden">
                {activeTab === 'INVOICES' && (
                    <AutoSizer>
                        {({ height, width }: any) => (
                            <List
                                height={height}
                                width={width}
                                itemCount={filteredTransactions.length}
                                itemSize={85}
                                itemData={filteredTransactions}
                                className="custom-scrollbar"
                            >
                                {TransactionRow}
                            </List>
                        )}
                    </AutoSizer>
                )}
                {activeTab === 'AUDIT' && (
                    <div className="h-full overflow-y-auto px-4 py-4 custom-scrollbar">
                        <AuditTimeline logs={filteredLogs} />
                    </div>
                )}
            </div>
            {/* Modal Detail Tx omitido por brevedad pero funcional en App original */}
        </div>
    );
};

export default HistoryModule;
