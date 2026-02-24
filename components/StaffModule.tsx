import React, { useEffect, useState } from 'react';
import type { User, WorkShift, CommissionRule, EmployeeTask } from '../types';
import { useStore } from '../store';
import { motion, AnimatePresence } from 'framer-motion';

interface StaffModuleProps {
    currentUser?: User | null;
    users: User[];
    showToast: (msg: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
}

type Tab = 'STAFF' | 'SHIFTS' | 'TASKS' | 'COMMISSIONS';

const StaffModule: React.FC<StaffModuleProps> = ({ currentUser, users, showToast }) => {
    const { 
        clockIn, clockOut, loadTimeEntries, timeEntries, 
        workShifts, loadWorkShifts, addWorkShift, deleteWorkShift,
        commissionRules, loadCommissionRules, addCommissionRule, deleteCommissionRule,
        employeeTasks = [], loadEmployeeTasks, addEmployeeTask, updateEmployeeTask, deleteEmployeeTask,
        updateUser
    } = useStore();
    
    const [activeTab, setActiveTab] = useState<Tab>('STAFF');
    
    // --- SHIFT STATE ---
    const [shiftForm, setShiftForm] = useState<Partial<WorkShift>>({ daysOfWeek: [1,2,3,4,5], gracePeriodMinutes: 15 });
    const [isEditingShift, setIsEditingShift] = useState(false);

    // --- COMMISSION RULE STATE ---
    const [ruleForm, setRuleForm] = useState<Partial<CommissionRule>>({ tiers: [] });
    const [isEditingRule, setIsEditingRule] = useState(false);
    const [tempTier, setTempTier] = useState({ min: '', rate: '' });

    // --- TASK STATE ---
    const [taskForm, setTaskForm] = useState<Partial<EmployeeTask>>({});
    const [isEditingTask, setIsEditingTask] = useState(false);

    // --- USER EDIT STATE ---
    const [editingUser, setEditingUser] = useState<User | null>(null);

    useEffect(() => { 
        loadTimeEntries();
        loadWorkShifts();
        loadCommissionRules();
        loadEmployeeTasks();
    }, []);

    // --- CLOCKING ---
    const handleClock = async (user: User) => {
        const active = timeEntries.find(e => e.userId === user.id && e.status === 'OPEN');
        if (active) {
            await clockOut(user);
            showToast(`Salida registrada: ${user.username}`, 'INFO');
        } else {
            await clockIn(user);
            setTimeout(() => {
               showToast(`Entrada registrada: ${user.username}`, 'SUCCESS'); 
            }, 100);
        }
    };

    // --- SHIFT HANDLERS ---
    const handleSaveShift = async () => {
        if (!shiftForm.name || !shiftForm.startTime || !shiftForm.endTime) {
            showToast("Complete los campos obligatorios", "ERROR"); return;
        }
        await addWorkShift({
            id: shiftForm.id || Date.now(),
            name: shiftForm.name,
            startTime: shiftForm.startTime,
            endTime: shiftForm.endTime,
            daysOfWeek: shiftForm.daysOfWeek || [],
            gracePeriodMinutes: shiftForm.gracePeriodMinutes || 15
        });
        setIsEditingShift(false); setShiftForm({ daysOfWeek: [1,2,3,4,5], gracePeriodMinutes: 15 });
        showToast("Turno guardado", "SUCCESS");
    };

    // --- RULE HANDLERS ---
    const addTier = () => {
        const min = parseFloat(tempTier.min);
        const rate = parseFloat(tempTier.rate);
        if (isNaN(min) || isNaN(rate)) return;
        setRuleForm(prev => ({
            ...prev,
            tiers: [...(prev.tiers || []), { minAmount: min, percentage: rate }].sort((a,b) => a.minAmount - b.minAmount)
        }));
        setTempTier({ min: '', rate: '' });
    };

    const handleSaveRule = async () => {
        if (!ruleForm.name) return showToast("Nombre requerido", "ERROR");
        await addCommissionRule({
            id: ruleForm.id || Date.now(),
            name: ruleForm.name,
            tiers: ruleForm.tiers || []
        });
        setIsEditingRule(false); setRuleForm({ tiers: [] });
        showToast("Regla guardada", "SUCCESS");
    };

    // --- TASK HANDLERS ---
    const handleSaveTask = async () => {
        if (!taskForm.title || !taskForm.assignedToUserId) return showToast("Faltan datos", "ERROR");
        await addEmployeeTask({
            id: taskForm.id || Date.now(),
            title: taskForm.title,
            description: taskForm.description || '',
            assignedToUserId: taskForm.assignedToUserId,
            createdByUserId: currentUser?.id || 0,
            dueDate: taskForm.dueDate,
            status: taskForm.status || 'PENDING'
        });
        setIsEditingTask(false); setTaskForm({});
        showToast("Tarea asignada", "SUCCESS");
    };

    const toggleTaskStatus = async (task: EmployeeTask) => {
        await updateEmployeeTask({ 
            ...task, 
            status: task.status === 'PENDING' ? 'DONE' : 'PENDING',
            completedAt: task.status === 'PENDING' ? new Date().toISOString() : undefined
        });
    };

    // --- USER ASSIGNMENT ---
    const handleSaveUserAssignment = async () => {
        if (editingUser) {
            await updateUser(editingUser);
            setEditingUser(null);
            showToast("Asignaciones actualizadas", "SUCCESS");
        }
    };

    // Calculate Commission Example
    const calculateCommissionExample = (ruleId?: number) => {
        if (!ruleId) return null;
        const rule = commissionRules.find(r => r.id === ruleId);
        if (!rule || !rule.tiers.length) return null;
        return rule.tiers.map(t => `$${t.minAmount}+ -> ${t.percentage}%`).join(', ');
    };

    return (
        <div className="h-full flex flex-col bg-gray-50 dark:bg-slate-900 pb-20 overflow-hidden">
            <div className="px-4 pt-4 pb-2 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md sticky top-0 z-10">
                <h2 className="text-2xl font-bold text-gray-800 dark:text-white">Gestión de Personal</h2>
                <div className="flex bg-gray-100 dark:bg-slate-800 p-1 rounded-xl mb-2 mt-4 overflow-x-auto no-scrollbar gap-1">
                    {[
                        {id: 'STAFF', label: 'PERSONAL', icon: 'groups'},
                        {id: 'SHIFTS', label: 'TURNOS', icon: 'schedule'},
                        {id: 'TASKS', label: 'TAREAS', icon: 'task_alt'},
                        {id: 'COMMISSIONS', label: 'COMISIONES', icon: 'percent'},
                    ].map(tab => (
                        <button 
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id as any)} 
                            className={`flex-1 py-2 px-3 text-[10px] font-bold rounded-lg transition-all flex items-center justify-center gap-2 whitespace-nowrap ${activeTab === tab.id ? 'bg-indigo-600 text-white shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                        >
                            <span className="material-icons text-sm">{tab.icon}</span>
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 custom-scrollbar py-4">
                
                {/* --- STAFF TAB --- */}
                {activeTab === 'STAFF' && (
                    <>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-6">
                            {users.map(user => {
                                const isActive = timeEntries.some(e => e.userId === user.id && e.status === 'OPEN');
                                const shiftName = workShifts.find(s => s.id === user.workShiftId)?.name || 'Sin Turno';
                                return (
                                    <div key={user.id} className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm relative">
                                        <div className="flex justify-between items-start mb-2">
                                            <div>
                                                <p className="font-bold text-gray-800 dark:text-white">{user.fullName}</p>
                                                <p className="text-[10px] text-gray-400">{user.roleName}</p>
                                            </div>
                                            <button onClick={() => setEditingUser(user)} className="text-indigo-500 hover:bg-indigo-50 rounded p-1"><span className="material-icons text-sm">edit</span></button>
                                        </div>
                                        
                                        <div className="flex justify-between items-center mt-3 pt-3 border-t border-gray-100 dark:border-slate-700">
                                            <span className="text-[10px] font-bold text-slate-500">{shiftName}</span>
                                            <button 
                                                onClick={() => handleClock(user)}
                                                className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase transition-colors ${isActive ? 'bg-emerald-100 text-emerald-600' : 'bg-gray-100 text-gray-500'}`}
                                            >
                                                {isActive ? 'EN TURNO' : 'ENTRADA'}
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <h3 className="font-bold text-gray-500 text-xs uppercase mb-3 ml-1">Bitácora de Asistencia</h3>
                        <div className="space-y-2 pb-4">
                            {timeEntries.map(e => (
                                <div key={e.id} className="bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-100 dark:border-slate-700 flex justify-between items-center">
                                    <div>
                                        <p className="font-bold text-sm text-gray-800 dark:text-white">{e.userName}</p>
                                        <div className="flex items-center gap-2">
                                            <p className="text-[10px] text-gray-400">{new Date(e.checkIn).toLocaleString()}</p>
                                            {e.isLate && <span className="text-[9px] bg-red-100 text-red-600 px-1.5 rounded font-bold">TARDE</span>}
                                        </div>
                                    </div>
                                    <span className={`text-[10px] font-black px-2 py-1 rounded ${e.status === 'OPEN' ? 'bg-emerald-100 text-emerald-600' : 'bg-gray-100 text-gray-500'}`}>
                                        {e.status === 'OPEN' ? 'ACTIVO' : 'CERRADO'}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </>
                )}

                {/* --- SHIFTS TAB --- */}
                {activeTab === 'SHIFTS' && (
                    <div className="space-y-4">
                        <div className="flex justify-end">
                            <button onClick={() => { setShiftForm({ daysOfWeek: [1,2,3,4,5], gracePeriodMinutes: 15 }); setIsEditingShift(true); }} className="bg-indigo-600 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 shadow-lg"><span className="material-icons text-sm">add</span> Nuevo Turno</button>
                        </div>
                        {workShifts.map(shift => (
                            <div key={shift.id} className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm flex justify-between items-center">
                                <div>
                                    <h4 className="font-bold text-gray-800 dark:text-white">{shift.name}</h4>
                                    <p className="text-xs text-indigo-600 font-bold">{shift.startTime} - {shift.endTime}</p>
                                    <p className="text-[10px] text-gray-400 mt-1">Gracia: {shift.gracePeriodMinutes} min</p>
                                </div>
                                <button onClick={() => deleteWorkShift(shift.id)} className="w-8 h-8 rounded-full bg-red-50 text-red-500 flex items-center justify-center"><span className="material-icons text-sm">delete</span></button>
                            </div>
                        ))}
                    </div>
                )}

                {/* --- COMMISSIONS TAB --- */}
                {activeTab === 'COMMISSIONS' && (
                    <div className="space-y-4">
                        <div className="bg-indigo-50 p-4 rounded-xl text-xs text-indigo-800 mb-4 border border-indigo-100">
                            Configura reglas escalonadas. Ej: <b>Si vende &gt; 1000, gana 5%. Si &lt; 1000, gana 2%.</b>
                        </div>
                        <div className="flex justify-end">
                            <button onClick={() => { setRuleForm({ tiers: [] }); setIsEditingRule(true); }} className="bg-indigo-600 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 shadow-lg"><span className="material-icons text-sm">add</span> Nueva Regla</button>
                        </div>
                        {commissionRules.map(rule => (
                            <div key={rule.id} className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm">
                                <div className="flex justify-between items-start mb-2">
                                    <h4 className="font-bold text-gray-800 dark:text-white">{rule.name}</h4>
                                    <button onClick={() => deleteCommissionRule(rule.id)} className="text-red-400"><span className="material-icons text-sm">delete</span></button>
                                </div>
                                <div className="space-y-1">
                                    {rule.tiers.map((tier, i) => (
                                        <div key={i} className="flex justify-between text-xs bg-gray-50 dark:bg-slate-900 p-2 rounded-lg">
                                            <span>Ventas &gt; ${tier.minAmount}</span>
                                            <span className="font-bold text-emerald-600">{tier.percentage}%</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* --- TASKS TAB --- */}
                {activeTab === 'TASKS' && (
                    <div className="space-y-4">
                        <div className="flex justify-end">
                            <button onClick={() => { setTaskForm({}); setIsEditingTask(true); }} className="bg-indigo-600 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 shadow-lg"><span className="material-icons text-sm">assignment_add</span> Asignar Tarea</button>
                        </div>
                        <div className="grid grid-cols-1 gap-3">
                            {[...(employeeTasks || [])].sort((a,b) => (a.status === 'DONE' ? 1 : -1)).map(task => {
                                const assignee = users.find(u => u.id === task.assignedToUserId)?.fullName.split(' ')[0] || 'Desconocido';
                                return (
                                    <div key={task.id} className={`p-4 rounded-2xl border shadow-sm transition-all ${task.status === 'DONE' ? 'bg-gray-50 border-gray-100 opacity-60' : 'bg-white border-gray-200 dark:bg-slate-800 dark:border-slate-700'}`}>
                                        <div className="flex justify-between items-start">
                                            <div className="flex items-start gap-3">
                                                <button onClick={() => toggleTaskStatus(task)} className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${task.status === 'DONE' ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-gray-300'}`}>
                                                    {task.status === 'DONE' && <span className="material-icons text-xs">check</span>}
                                                </button>
                                                <div>
                                                    <h4 className={`font-bold text-sm ${task.status === 'DONE' ? 'line-through text-gray-400' : 'text-gray-800 dark:text-white'}`}>{task.title}</h4>
                                                    <p className="text-[10px] text-gray-500 mt-1">{task.description}</p>
                                                    <div className="flex gap-2 mt-2">
                                                        <span className="bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded text-[9px] font-bold uppercase">{assignee}</span>
                                                        {task.dueDate && <span className="text-[9px] text-red-400 border border-red-100 px-2 py-0.5 rounded">Vence: {task.dueDate}</span>}
                                                    </div>
                                                </div>
                                            </div>
                                            <button onClick={() => deleteEmployeeTask(task.id)} className="text-gray-300 hover:text-red-400"><span className="material-icons text-sm">close</span></button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>

            {/* MODALS (Shift, Commission, Task, Assignment) */}
            <AnimatePresence>
                {isEditingShift && (
                    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
                        <div className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6">
                            <h3 className="font-bold text-lg mb-4 dark:text-white">Configurar Turno</h3>
                            <div className="space-y-3">
                                <input value={shiftForm.name || ''} onChange={e => setShiftForm({...shiftForm, name: e.target.value})} placeholder="Nombre (Ej: Mañana)" className="w-full bg-gray-50 p-3 rounded-xl text-sm" />
                                <div className="grid grid-cols-2 gap-2">
                                    <input type="time" value={shiftForm.startTime || ''} onChange={e => setShiftForm({...shiftForm, startTime: e.target.value})} className="bg-gray-50 p-3 rounded-xl text-sm" />
                                    <input type="time" value={shiftForm.endTime || ''} onChange={e => setShiftForm({...shiftForm, endTime: e.target.value})} className="bg-gray-50 p-3 rounded-xl text-sm" />
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 p-3 rounded-xl">
                                    <span className="text-xs font-bold text-gray-500">Min. Gracia</span>
                                    <input type="number" value={shiftForm.gracePeriodMinutes} onChange={e => setShiftForm({...shiftForm, gracePeriodMinutes: parseInt(e.target.value)})} className="w-16 text-center bg-white rounded-lg p-1 text-sm font-bold" />
                                </div>
                                <button onClick={handleSaveShift} className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold text-xs uppercase">Guardar Turno</button>
                                <button onClick={() => setIsEditingShift(false)} className="w-full text-gray-400 py-2 text-xs uppercase font-bold">Cancelar</button>
                            </div>
                        </div>
                    </div>
                )}
            </AnimatePresence>
            <AnimatePresence>
                {isEditingRule && (
                    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
                        <div className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6">
                            <h3 className="font-bold text-lg mb-4 dark:text-white">Regla de Comisión</h3>
                            <div className="space-y-4">
                                <input value={ruleForm.name || ''} onChange={e => setRuleForm({...ruleForm, name: e.target.value})} placeholder="Nombre Regla" className="w-full bg-gray-50 p-3 rounded-xl text-sm" />
                                <div className="bg-gray-50 p-3 rounded-xl">
                                    <p className="text-[10px] font-bold text-gray-400 uppercase mb-2">Agregar Escalón</p>
                                    <div className="flex gap-2 mb-2">
                                        <input type="number" placeholder="Venta Min $" value={tempTier.min} onChange={e => setTempTier({...tempTier, min: e.target.value})} className="w-full p-2 rounded-lg text-sm" />
                                        <input type="number" placeholder="% Com" value={tempTier.rate} onChange={e => setTempTier({...tempTier, rate: e.target.value})} className="w-20 p-2 rounded-lg text-sm" />
                                        <button onClick={addTier} className="bg-indigo-600 text-white w-10 rounded-lg flex items-center justify-center"><span className="material-icons text-sm">add</span></button>
                                    </div>
                                    <div className="space-y-1">
                                        {ruleForm.tiers?.map((t, i) => (
                                            <div key={i} className="flex justify-between text-xs bg-white p-2 rounded border border-gray-200">
                                                <span>&gt; ${t.minAmount}</span>
                                                <span className="font-bold">{t.percentage}%</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <button onClick={handleSaveRule} className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold text-xs uppercase">Guardar Regla</button>
                                <button onClick={() => setIsEditingRule(false)} className="w-full text-gray-400 py-2 text-xs uppercase font-bold">Cancelar</button>
                            </div>
                        </div>
                    </div>
                )}
            </AnimatePresence>
            <AnimatePresence>
                {isEditingTask && (
                    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
                        <div className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6">
                            <h3 className="font-bold text-lg mb-4 dark:text-white">Nueva Tarea</h3>
                            <div className="space-y-3">
                                <input value={taskForm.title || ''} onChange={e => setTaskForm({...taskForm, title: e.target.value})} placeholder="Título Tarea" className="w-full bg-gray-50 p-3 rounded-xl text-sm" />
                                <input value={taskForm.description || ''} onChange={e => setTaskForm({...taskForm, description: e.target.value})} placeholder="Descripción" className="w-full bg-gray-50 p-3 rounded-xl text-sm" />
                                <select value={taskForm.assignedToUserId || ''} onChange={e => setTaskForm({...taskForm, assignedToUserId: Number(e.target.value)})} className="w-full bg-gray-50 p-3 rounded-xl text-sm outline-none">
                                    <option value="">-- Asignar a --</option>
                                    {users.map(u => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                                </select>
                                <input type="date" value={taskForm.dueDate || ''} onChange={e => setTaskForm({...taskForm, dueDate: e.target.value})} className="w-full bg-gray-50 p-3 rounded-xl text-sm" />
                                <button onClick={handleSaveTask} className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold text-xs uppercase">Asignar</button>
                                <button onClick={() => setIsEditingTask(false)} className="w-full text-gray-400 py-2 text-xs uppercase font-bold">Cancelar</button>
                            </div>
                        </div>
                    </div>
                )}
            </AnimatePresence>
            <AnimatePresence>
                {editingUser && (
                    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
                        <div className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6">
                            <h3 className="font-bold text-lg mb-4 dark:text-white">{editingUser.fullName}</h3>
                            <div className="space-y-4">
                                <div>
                                    <label className="text-[10px] font-bold text-gray-400 uppercase ml-1">Turno de Trabajo</label>
                                    <select 
                                        value={editingUser.workShiftId || ''} 
                                        onChange={e => setEditingUser({...editingUser, workShiftId: Number(e.target.value)})}
                                        className="w-full bg-gray-50 p-3 rounded-xl text-sm outline-none"
                                    >
                                        <option value="">Sin Turno Fijo</option>
                                        {workShifts.map(s => <option key={s.id} value={s.id}>{s.name} ({s.startTime}-{s.endTime})</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-[10px] font-bold text-gray-400 uppercase ml-1">Regla de Comisión</label>
                                    <select 
                                        value={editingUser.commissionRuleId || ''} 
                                        onChange={e => setEditingUser({...editingUser, commissionRuleId: Number(e.target.value)})}
                                        className="w-full bg-gray-50 p-3 rounded-xl text-sm outline-none"
                                    >
                                        <option value="">Comisión Fija (Usar % anterior)</option>
                                        {commissionRules.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                                    </select>
                                    <p className="text-[10px] text-indigo-500 mt-1 pl-1">
                                        {calculateCommissionExample(editingUser.commissionRuleId)}
                                    </p>
                                </div>
                                <button onClick={handleSaveUserAssignment} className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold text-xs uppercase">Guardar Cambios</button>
                                <button onClick={() => setEditingUser(null)} className="w-full text-gray-400 py-2 text-xs uppercase font-bold">Cancelar</button>
                            </div>
                        </div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default StaffModule;
