
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { jsPDF } from 'jspdf';
import JsBarcode from 'jsbarcode';
import type { Product } from '../types';
import { useStore } from '../store';

interface BarcodeModalProps {
    products: Product[];
    onClose: () => void;
}

type LabelType = 'CODEX_3' | 'SHELF_1';

const BarcodeModal: React.FC<BarcodeModalProps> = ({ products, onClose }) => {
    const { exchangeRate, companySettings, playSound, vibrate } = useStore();
    
    // Configuración de impresión
    const [labelType, setLabelType] = useState<LabelType>('CODEX_3');
    const [quantities, setQuantities] = useState<Record<number, number>>({});
    const [isPrinting, setIsPrinting] = useState(false);
    
    // Vista Previa
    const [previewIndex, setPreviewIndex] = useState(0);
    const [previewBarcodeUrl, setPreviewBarcodeUrl] = useState<string>('');
    const canvasRef = useRef<HTMLCanvasElement>(null);

    // Inicializar cantidades a 1 por defecto
    useEffect(() => {
        const initialQty: Record<number, number> = {};
        products.forEach(p => initialQty[p.id] = 1);
        setQuantities(initialQty);
    }, [products]);

    const activeProduct = products[previewIndex] || products[0];

    // Generador de Código de Barras para Vista Previa
    useEffect(() => {
        if (activeProduct && canvasRef.current) {
            try {
                JsBarcode(canvasRef.current, activeProduct.sku, {
                    format: "CODE128",
                    lineColor: "#000",
                    width: 2,
                    height: 50,
                    displayValue: true,
                    fontSize: 14,
                    margin: 0,
                    background: "#ffffff"
                });
                setPreviewBarcodeUrl(canvasRef.current.toDataURL());
            } catch (e) {
                console.warn("Barcode preview error", e);
            }
        }
    }, [activeProduct, labelType]);

    // Calcular total de etiquetas
    const totalLabels = Object.values(quantities).reduce((a: number, b: number) => a + b, 0);

    const handlePrint = async () => {
        if (totalLabels === 0) return;
        setIsPrinting(true);
        vibrate(20);
        
        try {
            const pageFormat: [number, number] = labelType === 'CODEX_3' ? [126, 25] : [80, 60];
            const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: pageFormat });

            // Construir cola de impresión plana basada en cantidades
            const printQueue: Product[] = [];
            products.forEach(p => {
                const qty = quantities[p.id] || 0;
                for (let i = 0; i < qty; i++) {
                    printQueue.push(p);
                }
            });

            if (labelType === 'CODEX_3') {
                // Lógica Etiqueta Pequeña (3 columnas)
                for (let i = 0; i < printQueue.length; i += 3) {
                    if (i > 0) doc.addPage();

                    for (let col = 0; col < 3; col++) {
                        const product = printQueue[i + col];
                        if (!product) break;

                        const colWidth = 42; 
                        const labelWidth = 38; 
                        const startX = (col * colWidth) + 2; 
                        const startY = 2;

                        // Nombre Producto
                        doc.setFontSize(7);
                        doc.setFont("helvetica", "bold");
                        const splitName = doc.splitTextToSize(product.name.toUpperCase(), labelWidth);
                        // Fix: Using String[] directly or joined string is supported by jspdf
                        doc.text(splitName.slice(0, 2), startX + (labelWidth / 2), startY + 3, { align: 'center' });

                        // Precio Pequeño
                        doc.setFontSize(6);
                        doc.text(`Ref: $${product.price.toFixed(2)}`, startX + (labelWidth / 2), startY + 22, { align: 'center' });

                        try {
                            const canvas = document.createElement('canvas');
                            JsBarcode(canvas, product.sku, { 
                                format: "CODE128", 
                                width: 1.5,
                                height: 30,
                                displayValue: true,
                                fontSize: 9,
                                margin: 0
                            });
                            const barcodeImg = canvas.toDataURL("image/png");
                            const barcodeY = splitName.length > 1 ? startY + 8 : startY + 6;
                            doc.addImage(barcodeImg, 'PNG', startX + 2, barcodeY, labelWidth - 4, 10);
                        } catch (e) {
                            doc.setFontSize(8);
                            doc.text(product.sku, startX + (labelWidth/2), startY + 15, { align: 'center' });
                        }
                    }
                }
            } else {
                // Lógica Hablador de Estante (1 por página)
                printQueue.forEach((product, idx) => {
                    if (idx > 0) doc.addPage();
                    const w = 80;
                    
                    // Marco
                    // Fix: Use 3-component RGB for setDrawColor to avoid ambiguity with string overloads
                    doc.setDrawColor(0, 0, 0);
                    doc.setLineWidth(0.5);
                    doc.rect(1, 1, w-2, 58);
                    
                    // Header Empresa
                    // Fix: Use 3-component RGB for setFillColor
                    doc.setFillColor(0, 0, 0);
                    doc.rect(1, 1, w-2, 10, 'F');
                    // Fix: Use 3-component RGB for setTextColor
                    doc.setTextColor(255, 255, 255);
                    doc.setFontSize(10);
                    doc.setFont("helvetica", "bold");
                    doc.text((companySettings?.name || 'PRECIO JUSTO').toUpperCase().substring(0, 30), w / 2, 7, { align: 'center' });
                    
                    // Nombre Producto
                    // Fix: Use 3-component RGB for setTextColor
                    doc.setTextColor(0, 0, 0);
                    doc.setFontSize(12);
                    doc.setFont("helvetica", "bold"); 
                    const splitTitle = doc.splitTextToSize(product.name.toUpperCase(), w - 6);
                    const nameY = splitTitle.length > 1 ? 18 : 20;
                    doc.text(splitTitle.slice(0, 2), w / 2, nameY, { align: 'center' });
                    
                    // Precio Principal (Grande)
                    const priceMain = (product.price * exchangeRate).toLocaleString('es-VE', { minimumFractionDigits: 2 });
                    doc.setFontSize(32);
                    doc.setFont("helvetica", "bold");
                    doc.text(`Bs. ${priceMain}`, w / 2, 38, { align: 'center' });
                    
                    // Precio Referencial (Pequeño)
                    doc.setFontSize(10);
                    doc.setFont("helvetica", "bold");
                    // Fix: Use 3-component RGB for setTextColor
                    doc.setTextColor(80, 80, 80);
                    doc.text(`REF: $${product.price.toFixed(2)}`, w / 2, 45, { align: 'center' });

                    // Footer (SKU o Mayor)
                    if (product.priceWholesale > 0 && product.priceWholesale < product.price) {
                        // Fix: Use 3-component RGB for setFillColor
                        doc.setFillColor(230, 230, 230);
                        doc.rect(2, 49, w-4, 9, 'F');
                        // Fix: Use 3-component RGB for setTextColor
                        doc.setTextColor(0, 0, 0);
                        doc.setFontSize(9);
                        doc.text(`MAYOR: $${product.priceWholesale.toFixed(2)} (Min ${product.wholesaleMinCount})`, w / 2, 55, { align: 'center' });
                    } else {
                        doc.setFontSize(8);
                        doc.setFont("helvetica", "normal");
                        doc.text(product.sku, w/2, 55, { align: 'center' });
                    }
                });
            }

            // Abrir PDF
            doc.autoPrint();
            const pdfBlobUrl = doc.output('bloburl');
            window.open(pdfBlobUrl, '_blank');
            playSound('SUCCESS');
            onClose();

        } catch (error) {
            console.error(error);
        } finally {
            setIsPrinting(false);
        }
    };

    const updateQty = (id: number, delta: number) => {
        setQuantities(prev => ({
            ...prev,
            [id]: Math.max(0, (prev[id] || 0) + delta)
        }));
    };

    if (!activeProduct) return null;

    return (
        <div className="fixed inset-0 z-[150] bg-slate-100 dark:bg-slate-950 flex flex-col animate-fade-in">
            {/* Hidden Canvas for generation */}
            <canvas ref={canvasRef} className="hidden" />

            {/* Header */}
            <div className="bg-white dark:bg-slate-900 px-4 py-3 md:px-6 md:py-4 shadow-sm border-b border-gray-200 dark:border-slate-800 flex justify-between items-center shrink-0">
                <div>
                    <h2 className="text-lg md:text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight">Estación de Impresión</h2>
                    <p className="text-[10px] md:text-xs text-slate-500 font-medium">Configura y genera etiquetas</p>
                </div>
                <button onClick={onClose} className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center hover:bg-gray-200 transition-colors">
                    <span className="material-icons text-slate-600 dark:text-slate-300 text-lg md:text-xl">close</span>
                </button>
            </div>

            <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
                {/* LEFT PANEL: PRODUCT LIST & CONTROLS */}
                <div className="w-full md:w-1/2 flex flex-col border-t md:border-t-0 md:border-r border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 order-2 md:order-1 flex-1 md:h-auto overflow-hidden">
                    {/* Format Selector */}
                    <div className="p-3 md:p-4 border-b border-gray-100 dark:border-slate-800 shrink-0">
                        <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2 block">Formato de Salida</label>
                        <div className="grid grid-cols-2 gap-2 md:gap-3">
                            <button 
                                onClick={() => setLabelType('CODEX_3')}
                                className={`p-2 md:p-3 rounded-xl border-2 flex items-center justify-center gap-2 transition-all ${labelType === 'CODEX_3' ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700' : 'border-gray-100 dark:border-slate-700 text-gray-400'}`}
                            >
                                <span className="material-icons text-lg md:text-xl">view_column</span>
                                <div className="text-left">
                                    <span className="block text-[10px] md:text-xs font-black uppercase">Etiqueta Código</span>
                                    <span className="block text-[8px] md:text-[9px] font-medium">3 col • Adhesivo</span>
                                </div>
                            </button>
                            <button 
                                onClick={() => setLabelType('SHELF_1')}
                                className={`p-2 md:p-3 rounded-xl border-2 flex items-center justify-center gap-2 transition-all ${labelType === 'SHELF_1' ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700' : 'border-gray-100 dark:border-slate-700 text-gray-400'}`}
                            >
                                <span className="material-icons text-lg md:text-xl">crop_landscape</span>
                                <div className="text-left">
                                    <span className="block text-[10px] md:text-xs font-black uppercase">Hablador Precio</span>
                                    <span className="block text-[8px] md:text-[9px] font-medium">Estante • Grande</span>
                                </div>
                            </button>
                        </div>
                    </div>

                    {/* Product List */}
                    <div className="flex-1 overflow-y-auto p-3 md:p-4 space-y-2 custom-scrollbar">
                        <div className="flex justify-between items-center mb-2 px-1">
                            <span className="text-[10px] md:text-xs font-bold text-gray-400 uppercase">Productos ({products.length})</span>
                            <span className="text-[10px] md:text-xs font-bold text-indigo-600 uppercase">Total: {totalLabels} etiquetas</span>
                        </div>
                        {products.map((p, idx) => {
                            const qty = quantities[p.id] || 0;
                            const isSelected = idx === previewIndex;
                            return (
                                <div 
                                    key={p.id}
                                    onClick={() => setPreviewIndex(idx)}
                                    className={`p-2 md:p-3 rounded-xl border transition-all cursor-pointer flex items-center gap-3 ${isSelected ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/10 ring-1 ring-indigo-500' : 'border-gray-100 dark:border-slate-800 hover:bg-gray-50 dark:hover:bg-slate-800'}`}
                                >
                                    <div className="w-8 h-8 md:w-10 md:h-10 rounded-lg bg-white dark:bg-slate-700 flex items-center justify-center text-gray-400 border border-gray-200 dark:border-slate-600 font-bold text-xs shrink-0">
                                        {idx + 1}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className={`text-xs md:text-sm font-bold truncate ${isSelected ? 'text-indigo-700 dark:text-white' : 'text-gray-700 dark:text-gray-300'}`}>{p.name}</p>
                                        <p className="text-[10px] text-gray-400 font-mono">{p.sku}</p>
                                    </div>
                                    
                                    {/* Quantity Controls */}
                                    <div className="flex items-center gap-2 bg-white dark:bg-slate-900 rounded-lg p-1 border border-gray-200 dark:border-slate-700 shadow-sm" onClick={e => e.stopPropagation()}>
                                        <button onClick={() => updateQty(p.id, -1)} className="w-6 h-6 flex items-center justify-center rounded hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-500"><span className="material-icons text-xs">remove</span></button>
                                        <span className="w-5 md:w-6 text-center text-xs md:text-sm font-black">{qty}</span>
                                        <button onClick={() => updateQty(p.id, 1)} className="w-6 h-6 flex items-center justify-center rounded hover:bg-gray-100 dark:hover:bg-slate-800 text-indigo-600"><span className="material-icons text-xs">add</span></button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* RIGHT PANEL: LIVE PREVIEW */}
                <div className="w-full md:w-1/2 bg-gray-100 dark:bg-slate-950 flex flex-col items-center justify-center p-4 md:p-8 relative overflow-hidden order-1 md:order-2 h-64 md:h-auto shrink-0 md:shrink">
                    {/* Background Grid */}
                    <div className="absolute inset-0 opacity-5 pointer-events-none" style={{ backgroundImage: 'radial-gradient(#6366f1 1px, transparent 1px)', backgroundSize: '20px 20px' }}></div>

                    <div className="relative z-10 text-center mb-3 md:mb-6">
                        <h3 className="text-xs md:text-sm font-bold text-gray-500 uppercase tracking-widest mb-1">Vista Previa</h3>
                        <p className="text-[10px] md:text-xs text-gray-400 line-clamp-1 px-4">{activeProduct.name}</p>
                    </div>

                    {/* PREVIEW CONTAINER */}
                    <motion.div 
                        key={`${labelType}-${activeProduct.id}`}
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ type: "spring", bounce: 0.5 }}
                        className="bg-white shadow-2xl rounded-lg overflow-hidden relative border border-gray-200 transform origin-center scale-95 md:scale-100"
                    >
                        {labelType === 'CODEX_3' ? (
                            // --- CODEX 3 PREVIEW (Small Label) ---
                            <div className="w-[200px] h-[100px] flex flex-col items-center justify-center p-2">
                                <p className="text-[9px] font-bold text-center leading-tight w-full mb-1 line-clamp-2 uppercase font-sans">
                                    {activeProduct.name}
                                </p>
                                {previewBarcodeUrl && (
                                    <img src={previewBarcodeUrl} alt="barcode" className="h-[45px] w-full object-contain mix-blend-multiply" />
                                )}
                                <p className="text-[10px] font-mono mt-1 text-center">{activeProduct.sku}</p>
                                <p className="text-[8px] font-bold mt-1 bg-black text-white px-1 rounded">Ref: ${activeProduct.price.toFixed(2)}</p>
                            </div>
                        ) : (
                            // --- SHELF TALKER PREVIEW (Size Adjusted: 200x150 ~= 80x60mm 4:3 Ratio) ---
                            <div className="w-[200px] h-[150px] flex flex-col relative bg-white shadow-sm border border-gray-100">
                                {/* Header */}
                                <div className="bg-black text-white py-1 text-center">
                                    <span className="text-[8px] font-bold uppercase tracking-widest block truncate px-2">{companySettings?.name || 'PRECIO JUSTO'}</span>
                                </div>
                                {/* Body */}
                                <div className="flex-1 p-2 flex flex-col items-center justify-center overflow-hidden">
                                    <h2 className="text-[10px] font-black text-center uppercase leading-tight mb-1 line-clamp-2 text-gray-900 w-full">
                                        {activeProduct.name}
                                    </h2>
                                    <div className="bg-yellow-400 text-black px-3 py-0.5 rounded-lg transform -rotate-1 shadow-sm mb-1">
                                        <span className="text-xl font-black tracking-tighter">
                                            Bs. {(activeProduct.price * exchangeRate).toLocaleString('es-VE', {minimumFractionDigits: 2})}
                                        </span>
                                    </div>
                                    <p className="text-[9px] font-bold text-gray-500 uppercase">
                                        REF: ${activeProduct.price.toFixed(2)}
                                    </p>
                                </div>
                                {/* Footer */}
                                <div className="bg-gray-50 py-1 px-2 flex justify-between items-center border-t border-gray-200">
                                    <span className="text-[7px] font-mono text-gray-400">{activeProduct.sku}</span>
                                    <span className="text-[7px] font-bold text-gray-400 uppercase truncate max-w-[80px]">
                                        {activeProduct.priceWholesale > 0 ? `MAYOR: $${activeProduct.priceWholesale}` : ''}
                                    </span>
                                </div>
                            </div>
                        )}
                    </motion.div>

                    <div className="mt-4 md:mt-8 text-center text-gray-400 text-[9px] md:text-[10px] font-mono">
                        Dimensiones aprox: {labelType === 'CODEX_3' ? '38mm x 25mm' : '80mm x 60mm'}
                    </div>
                </div>
            </div>

            {/* Footer Actions */}
            <div className="p-3 md:p-4 bg-white dark:bg-slate-900 border-t border-gray-200 dark:border-slate-800 flex justify-end gap-2 md:gap-3 shrink-0">
                <div className="mr-auto flex items-center gap-2 hidden sm:flex">
                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
                    <span className="text-xs font-bold text-gray-500 uppercase">Listo para imprimir</span>
                </div>
                <button onClick={onClose} className="flex-1 md:flex-none px-4 md:px-6 py-3 rounded-xl font-bold text-xs uppercase text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors bg-gray-50 dark:bg-slate-800 md:bg-transparent">
                    Cancelar
                </button>
                <button 
                    onClick={handlePrint}
                    disabled={isPrinting || totalLabels === 0}
                    className="flex-[2] md:flex-none px-6 md:px-8 py-3 rounded-xl bg-indigo-600 text-white font-bold text-xs uppercase shadow-lg shadow-indigo-200/50 hover:bg-indigo-700 active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {isPrinting ? (
                        <>
                            <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                            <span className="hidden sm:inline">Generando...</span>
                        </>
                    ) : (
                        <>
                            <span className="material-icons text-sm">print</span>
                            Imprimir <span className="hidden sm:inline">({totalLabels})</span>
                        </>
                    )}
                </button>
            </div>
        </div>
    );
};

export default BarcodeModal;
