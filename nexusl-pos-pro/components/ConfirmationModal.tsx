
import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { ConfirmOptions, PromptOptions } from '../types';

interface GlobalModalProps {
    confirmOptions: ConfirmOptions | null;
    promptOptions: PromptOptions | null;
    onClose: () => void;
}

const ConfirmationModal: React.FC<GlobalModalProps> = ({ confirmOptions, promptOptions, onClose }) => {
    
    if (confirmOptions) {
        return (
            <AnimatePresence>
                <div className="fixed inset-0 z-[9999] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
                    <motion.div 
                        initial={{ scale: 0.9, opacity: 0 }} 
                        animate={{ scale: 1, opacity: 1 }} 
                        exit={{ scale: 0.9, opacity: 0 }}
                        className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl border border-gray-100 dark:border-slate-700 relative"
                    >
                        <button 
                            onClick={onClose} 
                            className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 dark:hover:text-white transition-colors"
                        >
                            <span className="material-icons text-sm">close</span>
                        </button>

                        <h3 className="text-lg font-black text-slate-800 dark:text-white mb-2 uppercase tracking-tight pr-6">{confirmOptions.title}</h3>
                        <p className="text-sm text-gray-600 dark:text-gray-300 mb-6 leading-relaxed">
                            {confirmOptions.message}
                        </p>
                        
                        <div className="flex flex-col gap-3">
                            <div className="flex gap-3">
                                {confirmOptions.neutralText && (
                                    <button 
                                        onClick={() => {
                                            if (confirmOptions.onNeutral) confirmOptions.onNeutral();
                                            onClose();
                                        }}
                                        className="flex-1 py-3 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-300 rounded-xl font-bold uppercase text-xs hover:bg-blue-100 transition-colors"
                                    >
                                        {confirmOptions.neutralText}
                                    </button>
                                )}
                                <button 
                                    onClick={() => {
                                        confirmOptions.onConfirm();
                                        onClose();
                                    }}
                                    className="flex-[2] py-3 bg-indigo-600 text-white rounded-xl font-bold uppercase text-xs shadow-lg active:scale-95 transition-all"
                                >
                                    {confirmOptions.confirmText || 'Confirmar'}
                                </button>
                            </div>
                            <button 
                                onClick={() => {
                                    if (confirmOptions.onCancel) confirmOptions.onCancel();
                                    onClose();
                                }}
                                className="w-full py-3 text-gray-400 font-bold uppercase text-xs hover:text-gray-600 dark:hover:text-gray-200 rounded-xl transition-colors"
                            >
                                {confirmOptions.cancelText || 'Cancelar'}
                            </button>
                        </div>
                    </motion.div>
                </div>
            </AnimatePresence>
        );
    }

    if (promptOptions) {
        return (
            <AnimatePresence>
                <div className="fixed inset-0 z-[9999] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
                    <motion.div 
                        initial={{ scale: 0.9, opacity: 0 }} 
                        animate={{ scale: 1, opacity: 1 }} 
                        exit={{ scale: 0.9, opacity: 0 }}
                        className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl border border-gray-100 dark:border-slate-700 relative"
                    >
                        <h3 className="text-lg font-black text-slate-800 dark:text-white mb-2 uppercase tracking-tight">{promptOptions.title}</h3>
                        <p className="text-sm text-gray-600 dark:text-gray-300 mb-6">{promptOptions.message}</p>
                        
                        <form onSubmit={(e) => {
                            e.preventDefault();
                            const val = (e.currentTarget.elements[0] as HTMLInputElement).value;
                            promptOptions.onConfirm(val);
                        }}>
                            <input 
                                autoFocus
                                defaultValue={promptOptions.defaultValue}
                                className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-bold text-sm outline-none focus:ring-2 focus:ring-indigo-100 dark:text-white mb-4"
                            />
                            <div className="flex gap-3">
                                <button type="button" onClick={onClose} className="flex-1 py-3 text-gray-400 font-bold uppercase text-xs hover:text-gray-600 rounded-xl transition-colors">Cancelar</button>
                                <button type="submit" className="flex-[2] py-3 bg-indigo-600 text-white rounded-xl font-bold uppercase text-xs shadow-lg active:scale-95 transition-all">Aceptar</button>
                            </div>
                        </form>
                    </motion.div>
                </div>
            </AnimatePresence>
        ); 
    }

    return null;
};

export default ConfirmationModal;
