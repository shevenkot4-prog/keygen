import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useStore } from '../store';

interface Suggestion {
    id: number;
    title: string;
    description: string;
    type: 'FEATURE' | 'BUG' | 'OTHER';
    date: string;
    status: 'PENDING' | 'REVIEWED' | 'DONE';
}

const SuggestionsModule: React.FC = () => {
    const { playSound, vibrate } = useStore();
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [type, setType] = useState<'FEATURE' | 'BUG' | 'OTHER'>('FEATURE');
    const [isSubmitting, setIsSubmitting] = useState(false);
    
    const [suggestions, setSuggestions] = useState<Suggestion[]>([]);

    useEffect(() => {
        const saved = localStorage.getItem('nexus_suggestions');
        if (saved) {
            try { 
                setSuggestions(JSON.parse(saved)); 
            } catch(e) {
                console.warn("Error parsing suggestions from storage:", e);
            }
        }
    }, []);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setIsSubmitting(true);
        vibrate(20);

        setTimeout(() => {
            const newSuggestion: Suggestion = {
                id: Date.now(),
                title,
                description,
                type,
                date: new Date().toLocaleDateString(),
                status: 'PENDING'
            };

            const updatedList = [newSuggestion, ...suggestions];
            setSuggestions(updatedList);
            localStorage.setItem('nexus_suggestions', JSON.stringify(updatedList));

            setTitle('');
            setDescription('');
            setType('FEATURE');
            setIsSubmitting(false);
            playSound('SUCCESS');
        }, 1000);
    };

    return (
        <div className="h-full flex flex-col px-4 pb-32 overflow-y-auto animate-fade-in custom-scrollbar bg-gray-50/50 dark:bg-slate-950">
            <div className="pt-4 mb-6 px-2">
                <h2 className="text-2xl font-bold text-gray-800 dark:text-white">Buzón</h2>
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wide mt-1">Reportes y Sugerencias</p>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-sm border border-gray-200 dark:border-slate-800 mb-8">
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="flex gap-2 p-1 bg-gray-50 dark:bg-slate-800 rounded-xl">
                        {(['FEATURE', 'BUG', 'OTHER'] as const).map(t => (
                            <button 
                                key={t} 
                                type="button" 
                                onClick={() => setType(t)}
                                className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase tracking-wide transition-all ${type === t ? 'bg-indigo-600 text-white shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                            >
                                {t === 'FEATURE' ? 'Idea' : t === 'BUG' ? 'Fallo' : 'Otro'}
                            </button>
                        ))}
                    </div>

                    <div className="space-y-1">
                        <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Asunto</label>
                        <input 
                            required
                            placeholder="Ej: Integración con WhatsApp"
                            value={title}
                            onChange={e => setTitle(e.target.value)}
                            className="w-full bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 p-4 rounded-xl font-semibold text-sm text-gray-800 dark:text-white outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 transition-all"
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Detalles</label>
                        <textarea 
                            required
                            rows={4}
                            placeholder="Explica tu sugerencia o error encontrado..."
                            value={description}
                            onChange={e => setDescription(e.target.value)}
                            className="w-full bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 p-4 rounded-xl font-semibold text-sm text-gray-800 dark:text-white outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 transition-all resize-none"
                        />
                    </div>

                    <button 
                        type="submit" 
                        disabled={isSubmitting || !title.trim()}
                        className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold uppercase tracking-widest text-xs shadow-lg hover:bg-indigo-700 active:scale-95 transition-all disabled:opacity-50"
                    >
                        {isSubmitting ? 'Enviando...' : 'Enviar Reporte'}
                    </button>
                </form>
            </div>

            <div className="space-y-3">
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-2 mb-2">Mis Reportes ({suggestions.length})</h3>
                <AnimatePresence>
                    {suggestions.map(item => (
                        <motion.div key={item.id} layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="bg-white dark:bg-slate-900 p-4 rounded-2xl shadow-sm border border-gray-200 dark:border-slate-700 flex items-center gap-4">
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${item.type === 'BUG' ? 'bg-red-100 text-red-600' : 'bg-indigo-100 text-indigo-600'}`}>
                                <span className="material-icons text-xl">{item.type === 'BUG' ? 'bug_report' : 'lightbulb'}</span>
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="flex justify-between items-center mb-1">
                                    <h4 className="font-bold text-gray-800 dark:text-white uppercase truncate text-xs">{item.title}</h4>
                                    <span className="text-[9px] font-bold bg-gray-100 dark:bg-slate-800 text-gray-400 px-2 py-0.5 rounded uppercase">{item.status}</span>
                                </div>
                                <p className="text-xs font-medium text-gray-400 line-clamp-1">{item.description}</p>
                            </div>
                        </motion.div>
                    ))}
                </AnimatePresence>
            </div>
        </div>
    );
};

export default SuggestionsModule;