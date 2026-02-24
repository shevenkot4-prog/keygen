import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';

interface CameraScannerProps {
    onScan: (decodedText: string) => void;
    onClose: () => void;
}

const CameraScanner: React.FC<CameraScannerProps> = ({ onScan, onClose }) => {
    const [error, setError] = useState<string>('');
    const scannerRef = useRef<Html5Qrcode | null>(null);
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        const scannerId = "reader";

        const initScanner = async () => {
            try {
                // Pre-check permission
                await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
                
                if (!isMountedRef.current) return;

                const html5QrCode = new Html5Qrcode(scannerId);
                scannerRef.current = html5QrCode;

                const config = { fps: 10, qrbox: { width: 250, height: 250 } };
                
                await html5QrCode.start(
                    { facingMode: "environment" }, 
                    config,
                    (decodedText) => {
                        if (isMountedRef.current) {
                            // Valid scan
                            onScan(decodedText);
                            // We do NOT stop here manually to allow parent to unmount
                        }
                    },
                    (err) => { 
                        // Ignore frequent scan errors while looking for code, but log for debug
                        // console.debug("Scanning...", err);
                    }
                );
            } catch (err) {
                if (isMountedRef.current) {
                    setError("No se pudo acceder a la cámara. Verifique permisos.");
                    console.error("Camera init error:", err);
                }
            }
        };

        const timer = setTimeout(() => {
            initScanner();
        }, 100);

        return () => {
            isMountedRef.current = false;
            clearTimeout(timer);
            
            const scanner = scannerRef.current;
            if (scanner) {
                if (scanner.isScanning) {
                    scanner.stop()
                        .then(() => {
                            try {
                                scanner.clear();
                            } catch (e) {
                                console.warn("Failed to clear", e);
                            }
                        })
                        .catch(err => {
                            console.warn("Scanner stop error:", err);
                        });
                } else {
                    try {
                        scanner.clear();
                    } catch (e) {
                        console.warn("Scanner clear error:", e);
                    }
                }
            }
        };
    }, [onScan]);

    return (
        <div className="fixed inset-0 z-[2000] bg-black/90 flex flex-col items-center justify-center p-4">
            <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl overflow-hidden shadow-2xl relative">
                <div className="p-4 flex justify-between items-center border-b border-gray-100 dark:border-slate-800">
                    <h3 className="font-bold text-gray-800 dark:text-white flex items-center gap-2">
                        <span className="material-icons text-indigo-600 animate-pulse">qr_code_scanner</span>
                        Escaneando...
                    </h3>
                    <button onClick={onClose} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center text-gray-500">
                        <span className="material-icons text-sm">close</span>
                    </button>
                </div>
                
                <div className="relative bg-black h-80 flex items-center justify-center overflow-hidden">
                    <div id="reader" className="w-full h-full"></div>
                    <div className="absolute inset-0 border-2 border-indigo-500/50 pointer-events-none flex items-center justify-center">
                        <div className="w-64 h-40 border-2 border-red-500/50 rounded-lg shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]"></div>
                    </div>
                </div>

                <div className="p-4 text-center">
                    {error ? (
                        <p className="text-red-500 text-xs font-bold">{error}</p>
                    ) : (
                        <p className="text-gray-500 text-xs">Apunta la cámara al código de barras.</p>
                    )}
                    <button onClick={onClose} className="mt-4 text-indigo-600 text-xs font-bold">Cancelar</button>
                </div>
            </div>
        </div>
    );
};

export default CameraScanner;