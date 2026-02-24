
import React, { useState, useRef } from 'react';
import { useStore } from '../store';
import { ExpenseSchema } from '../schemas';
import type { User } from '../types';
import { motion, AnimatePresence } from 'framer-motion';
import { compressImage } from '../utils/imageUtils';

interface ExpensesModuleProps {
    currentUser?: User | null;
    showToast: (msg: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
}

const QUICK_ACTIONS = [
    { label: 'Luz', icon: 'lightbulb', cat: 'Servicios', text: 'Servicio Eléctrico' },
    { label: 'Agua', icon: 'water_drop', cat: 'Servicios', text: 'Servicio de Agua' },
    { label: 'Internet', icon: 'wifi', cat: 'Servicios', text: 'Pago Internet' },
    { label: 'Alquiler', icon: 'store', cat: 'Servicios', text: 'Alquiler Local' },
    { label: 'Insumos', icon: 'inventory_2', cat: 'Inventario', text: 'Compra Insumos' },
    { label: 'Limpieza', icon: 'cleaning_services', cat: 'Mantenimiento', text: 'Artículos Limpieza' },
    { label: 'Nómina', icon: 'groups', cat: 'Nómina', text: 'Pago Personal' },
    { label: 'Gasolina', icon: 'local_gas_station', cat: 'General', text: 'Combustible / Transporte' },
];

const ExpensesModule: React.FC<ExpensesModuleProps> = ({ currentUser, showToast }) => {
    const { expenses, addExpense, deleteExpense, playSound } = useStore();
    const [desc, setDesc] = useState('');
    const [amount, setAmount] = useState('');
    const [category, setCategory] = useState('General');
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [viewImage, setViewImage] = useState<string | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);

    const handleImageCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setIsProcessing(true);
            try {
                // Compress receipt images to save space
                const compressed = await compressImage(file, 1024, 0.6);
                setImagePreview(compressed);
                playSound('BEEP');
            } catch (err) {
                showToast("Error al procesar imagen", "ERROR");
            } finally {
                setIsProcessing(false);
            }
        }
        if(fileInputRef.current) fileInputRef.current.value = '';
    };

    const handleAdd = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            const val = ExpenseSchema.parse({ description: desc, amount: parseFloat(amount), category });
            await addExpense({ 
                id: Date.now(), 
                ...val, 
                date: new Date().toISOString(), 
                user: currentUser?.username || 'Sistema',
                imageUrl: imagePreview || undefined
            });
            setDesc(''); setAmount(''); setImagePreview(null);
            showToast('Gasto registrado', 'SUCCESS');
            playSound('SUCCESS');
        } catch (e: any) {
            showToast('Datos inválidos', 'ERROR');
        }
    };

    const applyShortcut = (action: typeof QUICK_ACTIONS[0]) => {
        setCategory(action.cat);
        setDesc(action.text);
        playSound('CLICK');
    };

    return (
        <div className="h-full flex flex-col bg-gray-50 dark:bg-slate-900 pb-20 overflow-hidden relative">
            <div className="px-4 pt-4 pb-2">
                <h2 className="text-2xl font-bold text-gray-800 dark:text-white">Gastos</h2>
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wide">Registro de Salidas</p>
            </div>

            <div className="p-4 bg-white dark:bg-slate-800 mx-4 rounded-2xl shadow-sm border border-gray-200 dark:border-slate-700 mb-4">
                
                {/* Quick Actions Scroll */}
                <div className="mb-3">
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2 ml-1">Atajos Rápidos</p>
                    <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
                        {QUICK_ACTIONS.map((action, idx) => (
                            <button 
                                key={idx}
                                onClick={() => applyShortcut(action)}
                                className="flex items-center gap-1.5 bg-gray-50 dark:bg-slate-700/50 border border-gray-100 dark:border-slate-700 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap hover:bg-indigo-50 hover:border-indigo-100 hover:text-indigo-600 transition-all active:scale-95"
                            >
                                <span className="material-icons text-sm text-indigo-500 dark:text-indigo-400">{action.icon}</span>
                                <span className="text-slate-600 dark:text-slate-300">{action.label}</span>
                            </button>
                        ))}
                    </div>
                </div>

                <form onSubmit={handleAdd} className="space-y-3">
                    <div className="space-y-1">
                        <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Descripción</label>
                        <input 
                            value={desc} 
                            onChange={e => setDesc(e.target.value)} 
                            placeholder="Detalle exactamente qué se pagó..." 
                            className="w-full bg-gray-50 dark:bg-slate-900 p-3 rounded-xl text-sm font-bold outline-none border border-transparent focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-900 transition-all" 
                        />
                    </div>
                    
                    <div className="flex gap-2">
                        <div className="flex-1 space-y-1">
                            <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Monto ($)</label>
                            <input 
                                type="number" 
                                value={amount} 
                                onChange={e => setAmount(e.target.value)} 
                                placeholder="0.00" 
                                className="w-full bg-gray-50 dark:bg-slate-900 p-3 rounded-xl text-sm font-bold outline-none" 
                            />
                        </div>
                        <div className="flex-1 space-y-1">
                            <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Categoría</label>
                            <select value={category} onChange={e => setCategory(e.target.value)} className="w-full bg-gray-50 dark:bg-slate-900 p-3 rounded-xl text-sm font-bold outline-none">
                                <option>General</option>
                                <option>Nómina</option>
                                <option>Servicios</option>
                                <option>Mantenimiento</option>
                                <option>Inventario</option>
                            </select>
                        </div>
                    </div>
                    
                    <div className="flex gap-2 items-center pt-1">
                        <input type="file" accept="image/*" capture="environment" className="hidden" ref={fileInputRef} onChange={handleImageCapture} />
                        <button type="button" onClick={() => fileInputRef.current?.click()} className={`flex-1 py-3 rounded-xl font-bold text-xs uppercase border-2 border-dashed flex items-center justify-center gap-2 transition-all ${imagePreview ? 'border-emerald-500 text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20' : 'border-gray-200 dark:border-slate-600 text-gray-400 hover:bg-gray-50 dark:hover:bg-slate-700'}`}>
                            {isProcessing ? 'Procesando...' : <><span className="material-icons text-lg">{imagePreview ? 'check_circle' : 'add_a_photo'}</span> {imagePreview ? 'Foto Lista' : 'Comprobante'}</>}
                        </button>
                    </div>

                    <button type="submit" disabled={isProcessing} className="w-full bg-red-500 text-white py-3.5 rounded-xl font-bold text-xs uppercase shadow-lg shadow-red-500/30 hover:bg-red-600 active:scale-95 transition-all">Registrar Gasto</button>
                </form>
            </div>

            <div className="flex-1 overflow-y-auto px-4 custom-scrollbar space-y-3">
                {expenses.length === 0 ? (
                    <div className="text-center py-10 opacity-50">
                        <span className="material-icons text-4xl text-gray-300">receipt_long</span>
                        <p className="text-xs font-bold text-gray-400 mt-2">Sin gastos registrados</p>
                    </div>
                ) : (
                    expenses.slice().reverse().map(ex => (
                        <div key={ex.id} className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-gray-200 dark:border-slate-700 flex justify-between items-center">
                            <div className="flex items-center gap-3">
                                {ex.imageUrl ? (
                                    <div onClick={() => setViewImage(ex.imageUrl || null)} className="w-10 h-10 rounded-lg bg-gray-100 overflow-hidden cursor-pointer border border-gray-200">
                                        <img src={ex.imageUrl} className="w-full h-full object-cover" />
                                    </div>
                                ) : (
                                    <div className="w-10 h-10 rounded-lg bg-red-50 dark:bg-red-900/20 flex items-center justify-center text-red-400"><span className="material-icons">receipt</span></div>
                                )}
                                <div>
                                    <h4 className="font-bold text-gray-800 dark:text-white line-clamp-1 text-sm">{ex.description}</h4>
                                    <p className="text-[10px] text-gray-500 uppercase font-bold tracking-wide">{ex.category} • {new Date(ex.date).toLocaleDateString()}</p>
                                </div>
                            </div>
                            <div className="text-right">
                                <p className="font-black text-red-500 text-sm">-${ex.amount.toFixed(2)}</p>
                                <button onClick={() => deleteExpense(ex.id)} className="text-[10px] text-gray-400 underline hover:text-red-500">Eliminar</button>
                            </div>
                        </div>
                    ))
                )}
            </div>
            
            {/* Image Modal */}
            <AnimatePresence>
                {viewImage && (
                    <div className="fixed inset-0 z-[200] bg-black/90 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setViewImage(null)}>
                        <motion.img initial={{ scale: 0.8 }} animate={{ scale: 1 }} src={viewImage} className="max-w-full max-h-[85vh] rounded-xl shadow-2xl" />
                        <button className="absolute top-4 right-4 text-white"><span className="material-icons text-3xl">close</span></button>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default ExpensesModule;
