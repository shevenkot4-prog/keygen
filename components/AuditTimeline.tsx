
import React from 'react';
import type { AuditLog } from '../types';

interface AuditTimelineProps {
    logs: AuditLog[];
    targetId?: string; // Transaction ID or Product ID to filter specifically
}

const AuditTimeline: React.FC<AuditTimelineProps> = ({ logs = [], targetId }) => {
    const filteredLogs = targetId 
        ? (logs || []).filter(l => l.details.includes(targetId) || l.referenceId === targetId)
        : (logs || []);

    const sortedLogs = [...filteredLogs].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    if (sortedLogs.length === 0) {
        return <div className="text-center text-gray-400 text-xs py-10 flex flex-col items-center gap-2">
            <span className="material-icons text-4xl opacity-20">history_toggle_off</span>
            No hay historial de eventos registrado.
        </div>;
    }

    return (
        <div className="relative border-l-2 border-indigo-100 dark:border-indigo-900/50 ml-3 space-y-6 py-2">
            {sortedLogs.map((log, index) => {
                let icon = 'info';
                let colorClass = 'bg-gray-100 text-gray-500';
                
                if (log.type === 'SALE') { icon = 'shopping_cart'; colorClass = 'bg-emerald-100 text-emerald-600'; }
                else if (log.type === 'LOGIN') { icon = 'login'; colorClass = 'bg-blue-100 text-blue-600'; }
                else if (log.type === 'LOGOUT') { icon = 'logout'; colorClass = 'bg-slate-100 text-slate-600'; }
                else if (log.type === 'MODULE_ACCESS') { icon = 'visibility'; colorClass = 'bg-indigo-100 text-indigo-600'; }
                else if (log.type === 'RATE_CHANGE') { icon = 'currency_exchange'; colorClass = 'bg-amber-100 text-amber-600'; }
                else if (log.type === 'VOID_TRANSACTION') { icon = 'block'; colorClass = 'bg-red-100 text-red-600'; }
                else if (log.type === 'CREATE') { icon = 'add_circle'; colorClass = 'bg-emerald-100 text-emerald-600'; }
                else if (log.type === 'UPDATE') { icon = 'edit'; colorClass = 'bg-blue-100 text-blue-600'; }
                else if (log.type === 'DELETE') { icon = 'delete_forever'; colorClass = 'bg-red-100 text-red-600'; }
                else if (log.type === 'SECURITY_AUTH') { icon = 'admin_panel_settings'; colorClass = 'bg-purple-100 text-purple-600'; }

                const dateObj = new Date(log.date);
                const dateStr = dateObj.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });
                const timeStr = dateObj.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

                return (
                    <div key={log.id || index} className="relative pl-7 group">
                        <div className={`absolute -left-[9px] top-1 w-4 h-4 rounded-full border-2 border-white dark:border-slate-900 shadow-sm transition-transform group-hover:scale-125 ${colorClass.split(' ')[0]}`}></div>
                        
                        <div className="flex flex-col gap-1">
                            <div className="flex justify-between items-start">
                                <div className="flex items-center gap-2">
                                    <span className={`text-[9px] font-black px-2 py-0.5 rounded-lg uppercase tracking-wider shadow-sm ${colorClass}`}>
                                        <span className="material-icons text-[10px] mr-1 align-middle">{icon}</span>
                                        {log.type.replace('_', ' ')}
                                    </span>
                                    <span className="text-[10px] font-black text-slate-800 dark:text-white bg-slate-100 dark:bg-slate-800 px-2 rounded-md">
                                        @{log.user}
                                    </span>
                                </div>
                                <div className="text-right flex flex-col">
                                    <span className="text-[10px] font-black text-indigo-500">{timeStr}</span>
                                    <span className="text-[8px] text-gray-400 font-bold uppercase">{dateStr}</span>
                                </div>
                            </div>
                            
                            <h4 className="text-xs font-black text-gray-800 dark:text-white mt-1 uppercase tracking-tight">{log.title}</h4>
                            
                            <div className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed bg-white dark:bg-slate-800/40 p-3 rounded-2xl border border-gray-100 dark:border-slate-800 shadow-sm group-hover:border-indigo-200 transition-colors">
                                {log.details}
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    );
};

export default AuditTimeline;
