
import React from 'react';
import { motion } from 'framer-motion';
import { jsPDF } from 'jspdf';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';

interface PdfActionModalProps {
    doc: jsPDF;
    filename: string;
    onClose: () => void;
}

const PdfActionModal: React.FC<PdfActionModalProps> = ({ doc, filename, onClose }) => {
    
    const handleDownload = async () => {
        if (Capacitor.isNativePlatform()) {
            try {
                // Get base64 string without data URI prefix for Capacitor Filesystem
                const base64 = doc.output('datauristring').split(',')[1];
                
                await Filesystem.writeFile({
                    path: filename,
                    data: base64,
                    directory: Directory.Documents,
                    // Note: 'data' is base64, so we don't set encoding to UTF8, it treats it as binary by default if valid base64
                });
                alert(`Archivo guardado en Documentos/${filename}`);
            } catch (e) {
                console.error("Save PDF Error", e);
                alert("Error al guardar PDF en el dispositivo");
            }
        } else {
            // Browser / Electron (handled by main.js interception)
            doc.save(filename);
        }
        onClose();
    };

    const handlePrint = () => {
        // Configurar el PDF para que intente abrir el diálogo de impresión al abrirse
        doc.autoPrint();
        
        // Generar URL del Blob
        const pdfBlobUrl = doc.output('bloburl');
        
        // Abrir en una nueva pestaña. Esto evita el SecurityError al no intentar
        // acceder a las propiedades del window del frame desde el padre.
        const printWindow = window.open(pdfBlobUrl, '_blank');
        
        if (printWindow) {
            printWindow.focus();
            // No intentamos llamar a printWindow.print() aquí para evitar el mismo error.
            // doc.autoPrint() se encargará en navegadores compatibles, 
            // o el usuario usará el botón de imprimir del visor nativo.
        } else {
            // Fallback si el bloqueador de popups está activo
            handleDownload();
        }
        
        onClose();
    };

    return (
        <div className="fixed inset-0 z-[600] bg-black/50 backdrop-blur-md flex items-center justify-center p-6">
            <motion.div 
                initial={{ scale: 0.9, opacity: 0, y: 20 }} 
                animate={{ scale: 1, opacity: 1, y: 0 }} 
                className="bg-white dark:bg-slate-900 w-full max-w-xs rounded-[2.5rem] p-6 shadow-2xl text-center border border-white/10"
            >
                <div className="w-16 h-16 bg-indigo-50 dark:bg-indigo-900/30 rounded-full flex items-center justify-center mx-auto mb-4 text-indigo-600 dark:text-indigo-400">
                    <span className="material-icons text-3xl">picture_as_pdf</span>
                </div>
                <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-2 uppercase tracking-tight">PDF Generado</h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mb-6">¿Qué deseas hacer con el archivo?</p>
                
                <div className="space-y-3">
                    <button 
                        onClick={handleDownload} 
                        className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold text-xs uppercase flex items-center justify-center gap-2 shadow-lg shadow-indigo-200/50 active:scale-95 transition-all"
                    >
                        <span className="material-icons text-sm">download</span> Guardar
                    </button>
                    
                    <button 
                        onClick={handlePrint} 
                        className="w-full py-4 bg-emerald-600 text-white rounded-2xl font-bold text-xs uppercase flex items-center justify-center gap-2 shadow-lg shadow-emerald-200/50 active:scale-95 transition-all"
                    >
                        <span className="material-icons text-sm">print</span> Imprimir / Compartir
                    </button>
                    
                    <button 
                        onClick={onClose} 
                        className="w-full py-3 text-gray-400 dark:text-gray-500 font-bold uppercase text-[10px] tracking-widest hover:text-gray-600 transition-colors"
                    >
                        Cancelar
                    </button>
                </div>
            </motion.div>
        </div>
    );
};

export default PdfActionModal;
