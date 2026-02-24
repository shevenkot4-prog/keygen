
import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI, Type, FunctionDeclaration } from '@google/genai';
import { motion, AnimatePresence } from 'framer-motion';
import type { Product, Transaction, User, ChatMessage } from '../types';
import { useStore } from '../store';
import { findBestOfflineMatch } from '../data/knowledgeBase';
import * as XLSX from 'xlsx';

interface SmartAssistantProps {
    products: Product[];
    transactions: Transaction[];
    currentUser?: User | null;
}

const SmartAssistant: React.FC<SmartAssistantProps> = ({ products, transactions, currentUser }) => {
    const store = useStore();
    const { 
        playSound, vibrate, 
        chatMessages, addChatMessage, 
        setDockHidden, assistantPrompt, setAssistantPrompt,
        showToast, addProduct, updateProduct
    } = store;

    const [input, setInput] = useState(assistantPrompt || '');
    const [status, setStatus] = useState<'IDLE' | 'THINKING' | 'EXECUTING' | 'OFFLINE'>('IDLE');
    const [activeTab, setActiveTab] = useState<'CHAT' | 'MEMORY'>('CHAT');
    
    const [showCamera, setShowCamera] = useState(false);
    const [attachment, setAttachment] = useState<{ type: 'image' | 'pdf' | 'excel', data: string, fileName?: string } | null>(null);
    
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const isMounted = useRef(true);

    useEffect(() => {
        isMounted.current = true;
        return () => { isMounted.current = false; };
    }, []);

    useEffect(() => { 
        if(assistantPrompt && isMounted.current) {
            setInput(assistantPrompt);
        }
    }, [assistantPrompt]);

    const scrollToBottom = () => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    useEffect(() => { if (activeTab === 'CHAT') setTimeout(scrollToBottom, 200); }, [chatMessages, activeTab]);

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const isPdf = file.type === 'application/pdf';
        const isExcel = file.name.endsWith('.xlsx') || file.name.endsWith('.xls') || file.type.includes('sheet');

        if (isExcel) {
            const reader = new FileReader();
            reader.onload = (ev) => {
                if (ev.target?.result && isMounted.current) {
                    const data = new Uint8Array(ev.target.result as ArrayBuffer);
                    const workbook = XLSX.read(data, { type: 'array' });
                    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
                    const json = XLSX.utils.sheet_to_json(firstSheet);
                    setAttachment({ type: 'excel', data: JSON.stringify(json), fileName: file.name });
                    showToast("Excel cargado correctamente", "SUCCESS");
                }
            };
            reader.readAsArrayBuffer(file);
        } else {
            const reader = new FileReader();
            reader.onload = (ev) => {
                if(ev.target?.result && isMounted.current) {
                    setAttachment({ type: isPdf ? 'pdf' : 'image', data: ev.target.result as string, fileName: file.name });
                    playSound('BEEP');
                }
            };
            reader.readAsDataURL(file);
        }
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    const processProductAction = async (draft: any) => {
        const sku = String(draft.sku || '').toUpperCase().trim();
        if (!sku) return { name: draft.name, action: 'ERROR' };

        const existing = products.find(p => p.sku.toUpperCase() === sku);

        if (existing) {
            const updated: Product = {
                ...existing,
                name: draft.name || existing.name,
                price: Number(draft.price) || existing.price,
                cost: Number(draft.cost) || existing.cost,
                updatedAt: new Date().toISOString()
            };
            await updateProduct(updated);
            return { name: updated.name, action: 'UPDATE' };
        } else {
            const newProd: Product = {
                id: Date.now() + Math.random(),
                name: draft.name || 'Producto Nuevo',
                sku: sku,
                price: Number(draft.price) || 0,
                cost: Number(draft.cost) || 0,
                stock: Number(draft.stock) || 0,
                department: draft.department || 'General',
                iva: false, isOffer: false, priceWholesale: Number(draft.price) || 0,
                updatedAt: new Date().toISOString()
            };
            await addProduct(newProd);
            return { name: newProd.name, action: 'CREATE' };
        }
    };

    const processInteraction = async (textInput: string) => {
        const userMsg = textInput.trim();
        if (!userMsg && !attachment) return;
        
        setInput('');
        setAssistantPrompt('');
        addChatMessage({ role: 'user', content: userMsg || (attachment?.type === 'excel' ? 'Procesa este Excel' : 'Analiza este archivo') });
        setStatus('THINKING');

        try {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const context = `Eres NEXUS. Extrae productos de archivos. 
            Prioriza el SKU para actualizar precios si ya existen. 
            Si el usuario dice 'actualiza' o 'guarda', usa la herramienta draftProducts.`;

            const parts: any[] = [];
            if (attachment) {
                if (attachment.type === 'excel') {
                    parts.push({ text: `Datos Excel: ${attachment.data}\nInstrucción: ${userMsg}` });
                } else {
                    const mime = attachment.type === 'pdf' ? 'application/pdf' : 'image/jpeg';
                    parts.push({ text: userMsg || "Extrae los productos." });
                    parts.push({ inlineData: { mimeType: mime, data: attachment.data.split(',')[1] } });
                }
                setAttachment(null);
            } else {
                parts.push({ text: userMsg });
            }

            const tool: FunctionDeclaration = {
                name: 'draftProducts',
                parameters: {
                    type: Type.OBJECT,
                    properties: {
                        products: {
                            type: Type.ARRAY,
                            items: {
                                type: Type.OBJECT,
                                properties: {
                                    name: { type: Type.STRING },
                                    sku: { type: Type.STRING },
                                    price: { type: Type.NUMBER },
                                    cost: { type: Type.NUMBER }
                                }
                            }
                        }
                    },
                    required: ['products']
                }
            };

            const response = await ai.models.generateContent({
                model: 'gemini-3-flash-preview', 
                contents: { parts },
                config: { systemInstruction: context, tools: [{ functionDeclarations: [tool] }] }
            });

            if (response.text) addChatMessage({ role: 'assistant', content: response.text });

            if (response.functionCalls) {
                for (const call of response.functionCalls) {
                    if (call.name === 'draftProducts' && call.args) {
                        const drafts = (call.args as any)['products'] as any[];
                        const results = [];
                        for (const d of drafts) {
                            const res = await processProductAction(d);
                            results.push(`${res.action === 'UPDATE' ? '🔄' : '✨'} ${res.name}`);
                        }
                        addChatMessage({ role: 'assistant', content: `Procesados:\n${results.join('\n')}` });
                        playSound('SUCCESS');
                    }
                }
            }
            setStatus('IDLE');
        } catch (e) {
            setStatus('IDLE');
            addChatMessage({ role: 'system', content: "Error procesando con IA.", isError: true });
        }
    };

    return (
        <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-950 overflow-hidden relative pb-24">
            <input type="file" ref={fileInputRef} className="hidden" accept=".xlsx,.xls,application/pdf,image/*" onChange={handleFileSelect} />
            <div className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-md p-3 border-b dark:border-slate-800">
                <div className="flex bg-gray-100 dark:bg-slate-800 p-1 rounded-xl">
                    <button onClick={() => setActiveTab('CHAT')} className={`flex-1 py-2 rounded-lg text-xs font-bold ${activeTab === 'CHAT' ? 'bg-indigo-600 text-white shadow' : 'text-gray-500'}`}>Chat</button>
                    <button onClick={() => setActiveTab('MEMORY')} className={`flex-1 py-2 rounded-lg text-xs font-bold ${activeTab === 'MEMORY' ? 'bg-indigo-600 text-white shadow' : 'text-gray-500'}`}>Memoria</button>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
                {chatMessages.map((m, i) => (
                    <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] p-3 rounded-2xl text-sm ${m.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 dark:text-white shadow-sm border dark:border-slate-800'}`}>
                            {m.content}
                        </div>
                    </div>
                ))}
                {status === 'THINKING' && <div className="text-xs text-gray-400 animate-pulse">Nexus está pensando...</div>}
                <div ref={messagesEndRef} />
            </div>

            <div className="absolute bottom-4 left-4 right-4 bg-white dark:bg-slate-900 p-2 rounded-[2rem] shadow-xl flex items-center gap-2 border dark:border-slate-800">
                <button onClick={() => fileInputRef.current?.click()} className="w-10 h-10 rounded-full flex items-center justify-center text-gray-400 hover:text-indigo-600"><span className="material-icons">attach_file</span></button>
                <input value={input} onChange={e => setInput(e.target.value)} onKeyPress={e => e.key === 'Enter' && processInteraction(input)} placeholder="Escribe a Nexus..." className="flex-1 bg-transparent px-2 outline-none text-sm dark:text-white" />
                <button onClick={() => processInteraction(input)} className="w-10 h-10 bg-indigo-600 text-white rounded-full flex items-center justify-center"><span className="material-icons">send</span></button>
            </div>
        </div>
    );
};

export default SmartAssistant;
