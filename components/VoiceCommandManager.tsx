
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useStore } from '../store';
import type { ViewName } from '../types';

interface VoiceCommandManagerProps {
    onChangeView: (view: ViewName) => void;
    currentView: ViewName;
}

// Extender Window para soporte de SpeechRecognition
declare global {
    interface Window {
        SpeechRecognition: any;
        webkitSpeechRecognition: any;
    }
}

// Mapa de comandos expandido para cubrir más variantes naturales
const COMMAND_MAP: Record<string, ViewName> = {
    'inicio': 'dashboard',
    'resumen': 'dashboard',
    'principal': 'dashboard',
    'home': 'dashboard',
    
    'caja': 'pos',
    'facturacion': 'pos',
    'facturación': 'pos',
    'vender': 'pos',
    'venta': 'pos',
    'cobrar': 'pos',
    
    'inventario': 'inventory',
    'existencia': 'inventory',
    'productos': 'inventory',
    'stock': 'inventory',
    'almacen': 'inventory',
    'almacén': 'inventory',
    
    'catalogo': 'catalog',
    'catálogo': 'catalog',
    'lista de precios': 'catalog',
    
    'reportes': 'reports',
    'estadisticas': 'reports',
    'estadísticas': 'reports',
    'graficas': 'reports',
    'ganancias': 'reports',
    
    'ajustes': 'settings',
    'configuracion': 'settings',
    'configuración': 'settings',
    
    'historial': 'history',
    'movimientos': 'history',
    'auditoria': 'history',
    'transacciones': 'history',
    
    'clientes': 'contacts',
    'contactos': 'contacts',
    'proveedores': 'contacts',
    
    'gastos': 'expenses',
    'compras': 'expenses',
    'pagos': 'expenses',
    
    'asistente': 'assistant',
    'inteligencia': 'assistant',
    'ayuda': 'assistant',
    'nexus': 'assistant', // Si solo dice Nexus, va al asistente
    
    'equipo': 'team',
    'empleados': 'team',
    'personal': 'team',
    'rrhh': 'team',
    
    'traslados': 'movements',
    'recepcion': 'movements',
    
    'creditos': 'receivables',
    'deudas': 'receivables',
    'cobranza': 'receivables',
    'cuentas por cobrar': 'receivables'
};

const VoiceCommandManager: React.FC<VoiceCommandManagerProps> = ({ onChangeView, currentView }) => {
    const { playSound, vibrate, showToast, setAssistantPrompt, companySettings } = useStore(); 
    
    const [transcript, setTranscript] = useState('');
    const [showVisual, setShowVisual] = useState(false);
    
    const recognitionRef = useRef<any>(null);
    const silenceTimerRef = useRef<any>(null);
    const restartTimerRef = useRef<any>(null);
    const commandDebounceRef = useRef<any>(null); 
    const isManualStop = useRef(false);
    const isProcessingRef = useRef(false); // Ref instead of state to prevent closure staleness in callbacks

    // Verificar si el control por voz está habilitado en configuración
    const isVoiceEnabled = companySettings?.voiceEnabled !== false; 

    useEffect(() => {
        // Si está deshabilitado, limpiar y salir
        if (!isVoiceEnabled) {
            if (recognitionRef.current) {
                isManualStop.current = true;
                recognitionRef.current.stop();
                recognitionRef.current = null;
            }
            setShowVisual(false);
            return;
        }

        if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
            console.warn("Speech Recognition Not Supported");
            return;
        }

        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        const recognition = new SpeechRecognition();
        
        recognition.continuous = true; 
        recognition.interimResults = true;
        recognition.lang = 'es-ES';
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
            isManualStop.current = false;
        };

        recognition.onerror = (event: any) => {
            if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
                isManualStop.current = true;
                setShowVisual(false);
            }
        };

        recognition.onend = () => {
            if (!isManualStop.current && isVoiceEnabled) {
                if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
                restartTimerRef.current = setTimeout(() => {
                    try {
                        if (recognitionRef.current) recognition.start();
                    } catch (e) {
                        console.debug("Error restarting voice recognition:", e);
                    }
                }, 1000);
            }
        };

        recognition.onresult = (event: any) => {
            const currentResultIndex = event.resultIndex;
            const resultObj = event.results[currentResultIndex];
            
            if (!resultObj) return;

            const textObj = resultObj[0];
            const text = textObj.transcript.toLowerCase().trim();
            const confidence = textObj.confidence;
            const isFinal = resultObj.isFinal;
            
            if (text.length < 3) return; 
            if (isFinal && confidence < 0.6) return;

            if (!showVisual) {
                setShowVisual(true);
            }
            setTranscript(text);
            
            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
            silenceTimerRef.current = setTimeout(() => {
                setShowVisual(false);
                setTranscript('');
            }, 3000);

            if (isProcessingRef.current) return;

            if (commandDebounceRef.current) clearTimeout(commandDebounceRef.current);

            const tryExecute = () => {
                let matchedView: ViewName | null = null;
                let matchedKeyword = '';

                for (const [key, view] of Object.entries(COMMAND_MAP)) {
                    if (text.includes(key)) {
                        matchedView = view;
                        matchedKeyword = key;
                        break;
                    }
                }

                if (matchedView) {
                    const hasTrigger = ['nexus', 'ir', 'abrir', 'ver', 'mostrar', 'regresar', 'volver', 'a'].some(t => text.includes(t));
                    if (hasTrigger || text.split(' ').length <= 3) {
                        executeAction(() => {
                            onChangeView(matchedView!);
                            showToast(`Navegando a: ${matchedKeyword.toUpperCase()}`, 'INFO');
                        });
                        return;
                    }
                }

                if (text.includes('cerrar caja') || text.includes('cerrar turno')) {
                    executeAction(() => { onChangeView('pos'); showToast("Acción: Cerrar Turno", 'INFO'); });
                    return;
                }
                if (text.includes('nueva venta')) {
                    executeAction(() => { onChangeView('pos'); showToast("Acción: Nueva Venta", 'INFO'); });
                    return;
                }

                if (isFinal && (text.includes('nexus') || text.length > 15)) {
                    const cleanPrompt = text.replace('nexus', '').trim();
                    if (cleanPrompt.length > 5) {
                        isProcessingRef.current = true;
                        setTimeout(() => {
                            setAssistantPrompt(cleanPrompt);
                            onChangeView('assistant');
                            playSound('BEEP');
                            setTimeout(() => {
                                setShowVisual(false);
                                setTranscript('');
                                isProcessingRef.current = false;
                            }, 1000);
                        }, 500);
                    }
                }
            };

            if (isFinal) {
                tryExecute();
            } else {
                commandDebounceRef.current = setTimeout(tryExecute, 600);
            }
        };

        recognitionRef.current = recognition;

        const initVoice = async () => {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                stream.getTracks().forEach(track => track.stop());
                if (isVoiceEnabled) recognition.start();
            } catch (err) {
                console.warn("Microphone permission error:", err);
                isManualStop.current = true;
            }
        };

        initVoice();
        
        return () => {
            isManualStop.current = true;
            if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
            if (commandDebounceRef.current) clearTimeout(commandDebounceRef.current);
            if (recognitionRef.current) {
                recognitionRef.current.onend = null;
                recognitionRef.current.stop();
                recognitionRef.current = null;
            }
        };
    }, [isVoiceEnabled]); 

    const executeAction = (action: () => void) => {
        isProcessingRef.current = true;
        setTimeout(() => {
            action();
            playSound('SUCCESS');
            vibrate(50);
            
            setShowVisual(false);
            setTranscript('');
            isProcessingRef.current = false;
            
            if (recognitionRef.current) {
                try { 
                    recognitionRef.current.abort(); 
                } catch(e) {
                    console.debug("Failed to abort speech recognition:", e);
                }
            }
        }, 300);
    };

    if (!isVoiceEnabled) return null;

    return (
        <AnimatePresence>
            {showVisual && (
                <motion.div 
                    initial={{ opacity: 0, y: 100 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 100 }}
                    className="fixed bottom-0 left-0 right-0 z-[200] p-6 flex flex-col items-center justify-end pointer-events-none"
                >
                    <div className="absolute bottom-0 left-0 right-0 h-64 bg-gradient-to-t from-black/80 to-transparent pointer-events-none"></div>

                    <div className="relative z-10 flex flex-col items-center w-full max-w-md mx-auto mb-20 pointer-events-auto">
                        <motion.div 
                            initial={{ scale: 0.8, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            className="mb-6 bg-white/10 backdrop-blur-md border border-white/20 px-6 py-3 rounded-2xl shadow-xl"
                        >
                            <p className="text-white font-bold text-lg text-center capitalize">
                                {transcript || "Escuchando..."}
                            </p>
                        </motion.div>

                        <div className="relative w-24 h-24 flex items-center justify-center">
                            <span className="absolute inset-0 bg-indigo-500 rounded-full blur-xl animate-pulse opacity-50"></span>
                            <span className="absolute inset-2 bg-purple-500 rounded-full blur-lg animate-ping opacity-30"></span>
                            <div className="w-16 h-16 bg-gradient-to-tr from-indigo-500 to-purple-600 rounded-full flex items-center justify-center shadow-2xl relative z-10 border-2 border-white/30">
                                <span className="material-icons text-3xl text-white">mic</span>
                            </div>
                        </div>
                        
                        <p className="text-indigo-200 text-xs font-bold uppercase tracking-widest mt-4">Nexus AI</p>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default VoiceCommandManager;
