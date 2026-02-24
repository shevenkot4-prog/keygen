
import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useStore } from '../store';
import type { Permission } from '../types';

interface SupervisorModalProps {
    permission: Permission;
    onSuccess: () => void;
    onClose: () => void;
    actionTitle?: string;
}

const SupervisorModal: React.FC<SupervisorModalProps> = ({ permission, onSuccess, onClose, actionTitle }) => {
    const { users, roles, vibrate, playSound } = useStore();
    const [pin, setPin] = useState('');
    const [error, setError] = useState('');

    const handleVerify = () => {
        const adminUser = users.find(u => u.pin === pin && u.active);
        
        if (!adminUser) {
            setError('PIN inválido');
            vibrate(50);
            playSound('ERROR');
            setPin('');
            return;
        }
        
        const role = roles.find(r => r.id === adminUser.roleId);
        
        if (role && (role.name === 'Administrador' || role.permissions.includes(permission))) {
            playSound('SUCCESS');
            onSuccess();
        } else {
            setError('Sin permisos suficientes');
            vibrate(50);
            playSound('ERROR');
            setPin('');
        }
    };

    const handleKeyPress = (num: string) => {
        if (pin.length < 4) {
            setPin(prev => prev + num);
            setError('');
        }
    };

    // --- KEYBOARD LISTENER FOR PIN ENTRY ---
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Numbers 0-9 (numpad and row)
            if (/^[0-9]$/.test(e.key)) {
                e.preventDefault();
                handleKeyPress(e.key);
            } 
            // Backspace to delete
            else if (e.key === 'Backspace') {
                e.preventDefault();
                setPin(prev => prev.slice(0, -1));
                setError('');
            }
            // Enter to submit
            else if (e.key === 'Enter') {
                e.preventDefault();
                if (pin.length === 4) {
                    handleVerify();
                }
            }
            // Escape to close
            else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [pin, handleVerify, onClose]);

    // Auto-submit when pin reaches 4 characters
    useEffect(() => {
        if (pin.length === 4) {
            // Delay slightly so the user sees the 4th dot
            const timer = setTimeout(handleVerify, 150);
            return () => clearTimeout(timer);
        }
    }, [pin]);

    return (
        <div className="fixed inset-0 z-[200] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
            <motion.div 
                initial={{ scale: 0.9, opacity: 0 }} 
                animate={{ scale: 1, opacity: 1 }} 
                className="bg-white dark:bg-slate-900 w-full max-w-xs rounded-[2rem] p-6 shadow-2xl border border-white/10"
            >
                <div className="flex justify-between items-center mb-6">
                    <div>
                        <h3 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight">Autorización</h3>
                        <p className="text-[10px] font-bold text-indigo-500 uppercase tracking-widest">{actionTitle || 'Acción Restringida'}</p>
                    </div>
                    <button onClick={onClose} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 text-gray-500 flex items-center justify-center">
                        <span className="material-icons text-sm">close</span>
                    </button>
                </div>

                <div className="bg-gray-100 dark:bg-slate-800 rounded-2xl p-4 mb-6 text-center h-16 flex items-center justify-center relative overflow-hidden">
                    {pin ? (
                        <div className="flex gap-3">
                            {[...Array(pin.length)].map((_, i) => (
                                <div key={i} className="w-3 h-3 bg-slate-800 dark:bg-white rounded-full"></div>
                            ))}
                        </div>
                    ) : (
                        <span className="text-xs text-gray-400 font-bold uppercase">Ingrese PIN de Supervisor</span>
                    )}
                    {error && (
                        <div className="absolute inset-0 bg-red-500 flex items-center justify-center text-white text-xs font-black uppercase animate-pulse">
                            {error}
                        </div>
                    )}
                </div>

                <div className="grid grid-cols-3 gap-3 mb-6">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => (
                        <button 
                            key={num} 
                            onClick={() => handleKeyPress(num.toString())}
                            className="h-14 rounded-2xl bg-gray-50 dark:bg-slate-800 text-xl font-bold text-slate-700 dark:text-white shadow-sm hover:bg-gray-100 active:scale-95 transition-all"
                        >
                            {num}
                        </button>
                    ))}
                    <button 
                        onClick={() => setPin(prev => prev.slice(0, -1))} 
                        className="h-14 rounded-2xl bg-red-50 dark:bg-red-900/20 text-red-500 shadow-sm flex items-center justify-center active:scale-95 transition-all"
                    >
                        <span className="material-icons">backspace</span>
                    </button>
                    <button 
                        onClick={() => handleKeyPress('0')}
                        className="h-14 rounded-2xl bg-gray-50 dark:bg-slate-800 text-xl font-bold text-slate-700 dark:text-white shadow-sm hover:bg-gray-100 active:scale-95 transition-all"
                    >
                        0
                    </button>
                    <button 
                        onClick={handleVerify} 
                        className="h-14 rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-500/30 flex items-center justify-center active:scale-95 transition-all"
                    >
                        <span className="material-icons">check</span>
                    </button>
                </div>
            </motion.div>
        </div>
    );
};

export default SupervisorModal;
