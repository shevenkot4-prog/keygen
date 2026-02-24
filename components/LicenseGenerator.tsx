
import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LicenseService } from '../services/LicenseService';
import type { LicensePlan } from '../types';

interface LicenseGeneratorProps {
    onBack: () => void;
}

const LicenseGenerator: React.FC<LicenseGeneratorProps> = ({ onBack }) => {
    const [accessPin, setAccessPin] = useState('');
    const [isAuthorized, setIsAuthorized] = useState(false);
    
    // Generator State
    const [clientId, setClientId] = useState(''); // RIF
    const [deviceId, setDeviceId] = useState(''); // Fingerprint
    const [duration, setDuration] = useState(30); 
    const [plan, setPlan] = useState<LicensePlan>('SILVER');
    const [generatedKey, setGeneratedKey] = useState('');
    const [error, setError] = useState('');

    const handleAuthorize = (e: React.FormEvent) => {
        e.preventDefault();
        // Hardcoded Master PIN for the developer/owner
        if (accessPin === '9999') {
            setIsAuthorized(true);
            setError('');
        } else {
            setError('Acceso Denegado');
            setAccessPin('');
        }
    };

    const handleGenerate = () => {
        if (!clientId) {
            setError('Ingrese el RIF del Cliente');
            return;
        }
        if (!deviceId) {
            setError('Ingrese el ID del Dispositivo (Fingerprint)');
            return;
        }
        
        try {
            const key = LicenseService.generateLicenseKey(clientId, deviceId, duration, plan);
            setGeneratedKey(key);
            setError('');
        } catch (e) {
            setError('Error generando licencia');
        }
    };

    const copyToClipboard = () => {
        navigator.clipboard.writeText(generatedKey);
        alert("Licencia copiada al portapapeles");
    };

    if (!isAuthorized) {
        return (
            <div className="h-full flex items-center justify-center bg-slate-950 text-white p-4">
                <div className="w-full max-w-xs bg-slate-900 p-8 rounded-3xl border border-slate-800 shadow-2xl text-center">
                    <div className="w-16 h-16 bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
                        <span className="material-icons text-red-500 text-3xl">admin_panel_settings</span>
                    </div>
                    <h2 className="text-xl font-black uppercase mb-2">Nexus Admin</h2>
                    <p className="text-sm text-slate-500 mb-6">Acceso restringido al generador de llaves.</p>
                    
                    <form onSubmit={handleAuthorize} className="space-y-4">
                        <input 
                            type="password" 
                            value={accessPin}
                            onChange={e => setAccessPin(e.target.value)}
                            placeholder="PIN Maestro"
                            className="w-full bg-slate-950 border border-slate-800 p-3 rounded-xl text-center font-bold tracking-widest text-white outline-none focus:border-red-500 transition-colors"
                            autoFocus
                        />
                        {error && <p className="text-xs text-red-500 font-bold">{error}</p>}
                        <button type="submit" className="w-full bg-red-600 hover:bg-red-700 text-white py-3 rounded-xl font-bold uppercase text-xs tracking-widest transition-all">
                            Desbloquear
                        </button>
                    </form>
                    <button onClick={onBack} className="mt-6 text-slate-600 text-xs font-bold uppercase hover:text-white">Volver</button>
                </div>
            </div>
        );
    }

    return (
        <div className="h-full bg-slate-950 text-white flex flex-col items-center justify-center p-4 relative overflow-hidden">
            {/* Matrix Background Effect */}
            <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')] opacity-10 pointer-events-none"></div>
            <div className="absolute inset-0 bg-gradient-to-br from-indigo-900/20 via-slate-950 to-black pointer-events-none"></div>

            <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="w-full max-w-md bg-slate-900/80 backdrop-blur-xl p-8 rounded-[2.5rem] border border-slate-800 shadow-2xl relative z-10 max-h-[90vh] overflow-y-auto custom-scrollbar"
            >
                <div className="flex justify-between items-start mb-6">
                    <div>
                        <h2 className="text-2xl font-black uppercase tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-cyan-400">KeyGen Pro</h2>
                        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Single-Device Lock</p>
                    </div>
                    <button onClick={onBack} className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center hover:bg-slate-700 transition-colors">
                        <span className="material-icons text-slate-400">close</span>
                    </button>
                </div>

                <div className="space-y-5">
                    <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1 mb-2 block">RIF / ID Cliente</label>
                        <div className="relative">
                            <span className="material-icons absolute left-4 top-3.5 text-slate-600">badge</span>
                            <input 
                                value={clientId}
                                onChange={e => setClientId(e.target.value)}
                                placeholder="Ej: J-12345678-0"
                                className="w-full bg-slate-950 border border-slate-800 p-4 pl-12 rounded-2xl font-mono text-sm text-white outline-none focus:border-cyan-500 transition-colors"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1 mb-2 block">ID Dispositivo (Obligatorio)</label>
                        <div className="relative">
                            <span className="material-icons absolute left-4 top-3.5 text-slate-600">fingerprint</span>
                            <input 
                                value={deviceId}
                                onChange={e => setDeviceId(e.target.value)}
                                placeholder="Pegar ID del dispositivo..."
                                className="w-full bg-slate-950 border border-slate-800 p-4 pl-12 rounded-2xl font-mono text-sm text-cyan-400 outline-none focus:border-cyan-500 transition-colors"
                            />
                        </div>
                        <p className="text-[9px] text-slate-600 mt-1 pl-2">La licencia solo funcionará en este equipo.</p>
                    </div>

                    <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1 mb-2 block">Nivel de Plan</label>
                        <div className="grid grid-cols-3 gap-2">
                            {[
                                { id: 'SILVER', label: 'PLATA' },
                                { id: 'GOLD', label: 'ORO' },
                                { id: 'DIAMOND', label: 'DIAMANTE' }
                            ].map(p => (
                                <button
                                    key={p.id}
                                    onClick={() => setPlan(p.id as LicensePlan)}
                                    className={`py-3 rounded-xl text-[10px] font-black uppercase transition-all ${plan === p.id ? 'bg-indigo-600 text-white border-2 border-indigo-400' : 'bg-slate-800 text-slate-500 border-2 border-transparent'}`}
                                >
                                    {p.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1 mb-2 block">Vigencia</label>
                        <div className="grid grid-cols-3 gap-2">
                            {[
                                { label: '1 Mes', val: 30 },
                                { label: '3 Meses', val: 90 },
                                { label: '6 Meses', val: 180 },
                                { label: '1 Año', val: 365 },
                                { label: 'Vitalicio', val: 36500 }
                            ].map(opt => (
                                <button 
                                    key={opt.val}
                                    onClick={() => setDuration(opt.val)}
                                    className={`py-2 rounded-xl text-[10px] font-bold uppercase transition-all ${duration === opt.val ? 'bg-cyan-900/30 text-cyan-400 border border-cyan-500/50' : 'bg-slate-800 text-slate-500 border border-transparent'}`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <button 
                        onClick={handleGenerate}
                        className="w-full bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white py-4 rounded-2xl font-black uppercase tracking-widest shadow-lg shadow-cyan-900/20 active:scale-95 transition-all"
                    >
                        Generar Licencia Vinculada
                    </button>

                    {error && <p className="text-center text-xs font-bold text-red-500">{error}</p>}

                    <AnimatePresence>
                        {generatedKey && (
                            <motion.div 
                                initial={{ opacity: 0, y: 20 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="bg-black/50 p-4 rounded-2xl border border-dashed border-slate-700 text-center"
                            >
                                <p className="text-[10px] text-slate-500 font-bold uppercase mb-2">Clave {plan} ({duration} días)</p>
                                <code className="block text-xs text-emerald-400 font-mono break-all mb-4 bg-slate-950 p-3 rounded-xl border border-slate-800">
                                    {generatedKey}
                                </code>
                                <button 
                                    onClick={copyToClipboard}
                                    className="flex items-center justify-center gap-2 w-full py-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-xs font-bold uppercase text-white transition-colors"
                                >
                                    <span className="material-icons text-sm">content_copy</span> Copiar
                                </button>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </motion.div>
        </div>
    );
};

export default LicenseGenerator;
