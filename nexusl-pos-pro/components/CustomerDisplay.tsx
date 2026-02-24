import React, { useEffect, useState, useRef } from 'react';
import type { CartItem } from '../types';
import { motion, AnimatePresence } from 'framer-motion';

// Definición de mensaje de sincronización
interface SyncMessage {
    type: 'CART_UPDATE';
    items: CartItem[];
    totals: {
        totalBs: number;
        subtotalBs: number;
        taxBs: number;
        discountAmountBs: number;
        itemsCount: number;
    };
    customerName?: string;
    currencyMode: 'VES' | 'USD';
    exchangeRate: number;
}

const CustomerDisplay: React.FC = () => {
    const [cart, setCart] = useState<CartItem[]>([]);
    const [totals, setTotals] = useState<SyncMessage['totals']>({ totalBs: 0, subtotalBs: 0, taxBs: 0, discountAmountBs: 0, itemsCount: 0 });
    const [companyName, setCompanyName] = useState('NEXUS POS');
    const [customerName, setCustomerName] = useState<string | undefined>(undefined);
    const [exchangeRate, setExchangeRate] = useState(1);
    const [currencyMode, setCurrencyMode] = useState<'VES'|'USD'>('VES');
    
    const listEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        // Cargar nombre de empresa de localStorage si es posible, ya que esta ventana está aislada
        const savedSettings = localStorage.getItem('nexus_settings_cache');
        if (savedSettings) {
            try {
                const parsed = JSON.parse(savedSettings);
                if (parsed.name) setCompanyName(parsed.name);
            } catch (e) {
                console.warn("Error parsing local settings for customer display:", e);
            }
        }

        const channel = new BroadcastChannel('nexus-customer-display');
        let isMounted = true;
        
        channel.onmessage = (event) => {
            if (!isMounted) return;
            if (event.data && event.data.type === 'CART_UPDATE') {
                const msg = event.data as SyncMessage;
                setCart(msg.items);
                setTotals(msg.totals);
                setCustomerName(msg.customerName);
                if (msg.exchangeRate) setExchangeRate(msg.exchangeRate);
                if (msg.currencyMode) setCurrencyMode(msg.currencyMode);
            }
        };

        return () => {
            isMounted = false;
            channel.close();
        };
    }, []);

    // Auto-scroll al fondo de la lista cuando se agregan items
    useEffect(() => {
        if (listEndRef.current) {
            listEndRef.current.scrollIntoView({ behavior: 'smooth' });
        }
    }, [cart]);

    const formatMoney = (amount: number, isMain: boolean = true) => {
        // Si la moneda principal del POS es USD, mostramos USD grande.
        // Si es VES, mostramos Bs grande.
        if (currencyMode === 'USD' && isMain) {
            return `$ ${(amount / exchangeRate).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
        }
        if (currencyMode === 'USD' && !isMain) {
             return `Bs. ${amount.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;
        }
        
        // Si es VES principal
        if (isMain) return `Bs. ${amount.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;
        return `$ ${(amount / exchangeRate).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
    };

    if (cart.length === 0) {
        return (
            <div className="h-screen w-full bg-slate-900 flex flex-col items-center justify-center relative overflow-hidden">
                {/* Background Animation */}
                <div className="absolute inset-0 z-0">
                    <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-indigo-600/20 rounded-full blur-[120px] animate-pulse"></div>
                    <div className="absolute bottom-[-10%] right-[-10%] w-[60%] h-[60%] bg-purple-600/10 rounded-full blur-[150px]"></div>
                </div>

                <div className="z-10 text-center space-y-6">
                    <div className="w-40 h-40 bg-white/10 backdrop-blur-md rounded-full flex items-center justify-center mx-auto border-4 border-white/5 shadow-2xl animate-bounce-gentle">
                        <span className="material-icons text-7xl text-white">storefront</span>
                    </div>
                    <h1 className="text-5xl font-black text-white tracking-tight uppercase">{companyName}</h1>
                    <p className="text-xl text-slate-300 font-medium tracking-widest uppercase">¡Bienvenido!</p>
                    <p className="text-sm text-slate-500 mt-8">Esperando nueva compra...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="h-screen w-full flex bg-gray-50 overflow-hidden font-sans">
            {/* LEFT SIDE: ITEM LIST */}
            <div className="w-[60%] flex flex-col border-r border-gray-200 bg-white relative z-10">
                <div className="p-6 border-b border-gray-100 flex justify-between items-end bg-white/95 backdrop-blur z-20 sticky top-0">
                    <div>
                        <h2 className="text-3xl font-black text-slate-800 uppercase tracking-tight">Tu Compra</h2>
                        <p className="text-sm text-gray-400 font-bold uppercase mt-1">{totals.itemsCount} Artículos</p>
                    </div>
                    {customerName && (
                        <div className="text-right">
                            <p className="text-[10px] text-gray-400 uppercase font-bold">Cliente</p>
                            <p className="text-lg font-bold text-indigo-600 truncate max-w-[200px]">{customerName}</p>
                        </div>
                    )}
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar">
                    <AnimatePresence initial={false}>
                        {cart.map((item) => (
                            <motion.div 
                                key={item.id}
                                initial={{ opacity: 0, x: -20 }}
                                animate={{ opacity: 1, x: 0 }}
                                className="flex items-center gap-6 p-4 rounded-3xl border border-gray-100 shadow-sm bg-white"
                            >
                                <div className="w-20 h-20 rounded-2xl bg-gray-100 flex items-center justify-center overflow-hidden flex-shrink-0">
                                    {item.image ? (
                                        <img src={item.image} className="w-full h-full object-cover" alt="" />
                                    ) : (
                                        <span className="material-icons text-3xl text-gray-300">shopping_bag</span>
                                    )}
                                </div>
                                <div className="flex-1">
                                    <h3 className="text-xl font-bold text-slate-800 leading-tight mb-1">{item.name}</h3>
                                    <p className="text-sm text-gray-400 font-medium">
                                        {item.quantity} x {formatMoney((item.appliedPrice || item.price) * exchangeRate)}
                                    </p>
                                </div>
                                <div className="text-right">
                                    <p className="text-2xl font-black text-slate-800">
                                        {formatMoney((item.appliedPrice || item.price) * exchangeRate * item.quantity)}
                                    </p>
                                </div>
                            </motion.div>
                        ))}
                    </AnimatePresence>
                    <div ref={listEndRef} className="h-4" />
                </div>
            </div>

            {/* RIGHT SIDE: TOTAL & QR */}
            <div className="w-[40%] bg-slate-900 text-white flex flex-col relative overflow-hidden">
                {/* Background Decor */}
                <div className="absolute top-[-10%] right-[-20%] w-[80%] h-[50%] bg-indigo-600/30 rounded-full blur-[100px]"></div>
                
                <div className="flex-1 flex flex-col justify-center items-center p-8 relative z-10">
                    <div className="w-full max-w-sm bg-white p-6 rounded-[2.5rem] shadow-2xl mb-10 text-center">
                        <img 
                            src={`https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=PAY:${totals.totalBs}:REF:NEXUSPOS`} 
                            className="w-full h-auto rounded-xl mix-blend-multiply opacity-90"
                            alt="QR Pago"
                        />
                        <p className="text-slate-800 font-bold uppercase tracking-widest mt-4 text-sm flex items-center justify-center gap-2">
                            <span className="material-icons text-indigo-600">qr_code_scanner</span> Escanea para Pagar
                        </p>
                    </div>

                    <div className="w-full max-w-sm space-y-4">
                        <div className="flex justify-between items-center text-slate-400 font-medium text-lg border-b border-slate-700 pb-2">
                            <span>Subtotal</span>
                            <span>{formatMoney(totals.subtotalBs)}</span>
                        </div>
                        {totals.discountAmountBs > 0 && (
                            <div className="flex justify-between items-center text-emerald-400 font-bold text-lg border-b border-slate-700 pb-2">
                                <span>Descuento</span>
                                <span>-{formatMoney(totals.discountAmountBs)}</span>
                            </div>
                        )}
                        <div className="flex justify-between items-center text-slate-400 font-medium text-lg">
                            <span>Impuestos</span>
                            <span>{formatMoney(totals.taxBs)}</span>
                        </div>
                        
                        <div className="pt-6">
                            <p className="text-center text-slate-400 text-sm font-bold uppercase tracking-widest mb-1">Total a Pagar</p>
                            <h2 className="text-6xl font-black text-center text-white tracking-tight leading-none mb-2">
                                {formatMoney(totals.totalBs)}
                            </h2>
                            <p className="text-center text-indigo-400 font-bold text-2xl opacity-80">
                                {formatMoney(totals.totalBs, false)}
                            </p>
                        </div>
                    </div>
                </div>

                <div className="p-4 text-center text-slate-600 text-xs font-bold uppercase tracking-widest relative z-10">
                    Gracias por su compra
                </div>
            </div>
        </div>
    );
};

export default CustomerDisplay;