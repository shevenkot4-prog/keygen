import React, { useState, useEffect, memo } from 'react';
import type { Customer, Supplier, User, PaymentType } from '../types';
import { useStore } from '../store';
import { motion, AnimatePresence } from 'framer-motion';
import { CustomerSchema, SupplierSchema } from '../schemas';
import SupervisorModal from './SupervisorModal';
// @ts-ignore
import { FixedSizeList as List } from 'react-window';
// @ts-ignore
import AutoSizer from 'react-virtualized-auto-sizer';

interface ContactsModuleProps {
    currentUser?: User | null;
    showToast: (msg: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
}

const PAYMENT_TYPES_LIST: PaymentType[] = ['EFECTIVO_BS', 'EFECTIVO_USD', 'PAGO_MOVIL', 'PUNTO_VENTA', 'ZELLE'];

const ContactsModule: React.FC<ContactsModuleProps> = ({ 
    currentUser,
    showToast
}) => {
    const { 
        customers, suppliers, receivables, 
        addCustomer, updateCustomer, addSupplier, deleteCustomer, deleteSupplier,
        payCustomerDebt, loadAccounts, playSound, vibrate, checkPermission, exchangeRate
    } = useStore();

    const canManage = checkPermission('CONTACTS_MANAGE');

    const [tab, setTab] = useState<'CUSTOMERS' | 'SUPPLIERS'>('CUSTOMERS');
    const [searchTerm, setSearchTerm] = useState('');
    const [showModal, setShowModal] = useState(false);
    
    // Payment Modal State
    const [showPaymentModal, setShowPaymentModal] = useState(false);
    const [paymentAmount, setPaymentAmount] = useState('');
    const [paymentMethod, setPaymentMethod] = useState<PaymentType>('PAGO_MOVIL');
    const [paymentRef, setPaymentRef] = useState('');
    
    // Auth Modal State
    const [showAuthModal, setShowAuthModal] = useState(false);
    const [pendingAction, setPendingAction] = useState<{ type: 'OPEN' | 'DELETE', item?: any, entityType?: 'CUSTOMER' | 'SUPPLIER' } | null>(null);
    
    // Custom Delete Confirmation State
    const [deleteConfirm, setDeleteConfirm] = useState<{ id: number, entityType: 'CUSTOMER' | 'SUPPLIER', name: string } | null>(null);

    // State for Detailed View
    const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
    // State for Viewing Bank Info
    const [viewBankInfo, setViewBankInfo] = useState<Supplier | Customer | null>(null);
    
    // NEW: Action Menu State (Bottom Sheet)
    const [actionMenu, setActionMenu] = useState<{ type: 'CUSTOMER' | 'SUPPLIER', item: any } | null>(null);

    // Forms
    const [custForm, setCustForm] = useState<Customer>({ 
        id: 0, name: '', docId: '', phone: '', address: '', email: '', zone: '',
        creditLimit: 0, currentDebt: 0,
        bankName: '', bankAccount: '', bankPhone: '', bankId: ''
    });
    const [suppForm, setSuppForm] = useState<Supplier>({ 
        id: 0, name: '', rif: '', contactPerson: '', phone: '',
        bankName: '', bankAccount: '', bankPhone: '', bankId: '' 
    });

    useEffect(() => {
        loadAccounts();
    }, []);

    const filteredCustomers = customers.filter(c => 
        c.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
        (c.zone && c.zone.toLowerCase().includes(searchTerm.toLowerCase()))
    );
    const filteredSuppliers = suppliers.filter(s => s.name.toLowerCase().includes(searchTerm.toLowerCase()));

    const getCustomerBalance = (id: number) => {
        const c = customers.find(x => x.id === id);
        return c?.currentDebt || 0;
    };

    const hasOverdueDebt = (id: number) => {
        const today = new Date().toISOString().split('T')[0];
        return receivables.some(r => r.customerId === id && r.balance > 0 && r.dueDate && r.dueDate < today);
    };

    const formatMoney = (amount: number) => {
        return `Bs. ${amount.toFixed(2)}`;
    };

    const formatUSD = (bsAmount: number) => {
        if(exchangeRate <= 0) return '$0.00';
        return `$ ${(bsAmount / exchangeRate).toFixed(2)}`;
    };

    const getCustomerTier = (points: number) => {
        if (points > 5000) return { name: 'DIAMANTE', color: 'bg-cyan-500', text: 'text-white' };
        if (points > 2000) return { name: 'PLATINO', color: 'bg-indigo-500', text: 'text-white' };
        if (points > 500) return { name: 'ORO', color: 'bg-yellow-400', text: 'text-yellow-900' };
        return { name: 'BRONCE', color: 'bg-orange-300', text: 'text-orange-900' };
    };

    const CustomerRow = memo(({ index, style, data }: any) => {
        const c = data[index];
        const balance = c.currentDebt || 0;
        const overdue = hasOverdueDebt(c.id);
        const tier = getCustomerTier(c.loyaltyPoints || 0);
        const hasBank = c.bankAccount || c.bankPhone || c.bankName;
        
        return (
            <div style={style} className="px-4 py-1.5">
                <div onClick={() => setSelectedCustomer(c)} className={`bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border ${overdue ? 'border-red-200 dark:border-red-900/50' : 'border-gray-200 dark:border-slate-700'} flex items-center gap-4 cursor-pointer hover:border-indigo-300 transition-all active:scale-[0.98]`}>
                    <div className="relative">
                        <div className="w-12 h-12 rounded-full bg-gray-100 dark:bg-slate-700 flex items-center justify-center text-gray-500 font-bold text-lg border border-gray-200 dark:border-slate-600">
                            {c.name.charAt(0)}
                        </div>
                        <div className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full ${tier.color} border-2 border-white dark:border-slate-800 flex items-center justify-center`}>
                            <span className="material-icons text-[10px] text-white">star</span>
                        </div>
                    </div>

                    <div className="flex-1 min-w-0">
                        <h4 className="font-bold text-sm text-gray-800 dark:text-white truncate flex items-center gap-2">
                            {c.name}
                            {overdue && <span className="material-icons text-red-500 text-[16px] animate-pulse" title="Pagos Vencidos">assignment_late</span>}
                        </h4>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <span className={`text-[9px] font-black px-1.5 rounded ${tier.color} ${tier.text} opacity-80`}>{tier.name}</span>
                            {c.zone && <span className="text-[9px] font-bold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300 px-1.5 rounded border border-indigo-100 dark:border-indigo-800">{c.zone}</span>}
                            <span className="text-xs text-gray-400 truncate">{c.phone}</span>
                        </div>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                        <div className={`text-sm font-bold ${balance > 0 ? (overdue ? 'text-red-600' : 'text-orange-500') : 'text-emerald-500'}`}>
                            {balance > 0 ? formatMoney(balance) : <span className="text-xs text-gray-400">Sin deuda</span>}
                        </div>
                        
                        <div className="flex gap-2">
                            {hasBank && (
                                <button 
                                    onClick={(e) => { e.stopPropagation(); setViewBankInfo(c); }}
                                    className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-900/20 text-blue-600 hover:bg-blue-100 flex items-center justify-center transition-colors"
                                    title="Ver Cuenta Bancaria"
                                >
                                    <span className="material-icons text-sm">account_balance_wallet</span>
                                </button>
                            )}
                            <button 
                                onClick={(e) => { e.stopPropagation(); setActionMenu({ type: 'CUSTOMER', item: c }); }}
                                className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-700 text-gray-500 hover:text-indigo-600 flex items-center justify-center transition-colors"
                            >
                                <span className="material-icons text-sm">more_vert</span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    });

    const SupplierRow = memo(({ index, style, data }: any) => {
        const s = data[index];
        return (
            <div style={style} className="px-4 py-1.5">
                <div 
                    onClick={() => setActionMenu({ type: 'SUPPLIER', item: s })} 
                    className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-gray-200 dark:border-slate-700 flex items-center gap-4 transition-all cursor-pointer active:scale-[0.98]"
                >
                    <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-lg border border-blue-100 dark:border-blue-900/50">
                        <span className="material-icons">inventory_2</span>
                    </div>
                    <div className="flex-1">
                        <h4 className="font-bold text-sm text-gray-800 dark:text-white">{s.name}</h4>
                        <p className="text-xs text-gray-400">{s.rif}</p>
                        <p className="text-[10px] text-gray-500 mt-1">{s.contactPerson} • {s.phone}</p>
                    </div>
                    
                    {(s.bankAccount || s.bankPhone || s.bankName) && (
                        <button 
                            onClick={(e) => { e.stopPropagation(); setViewBankInfo(s); }}
                            className="w-10 h-10 rounded-full bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 flex items-center justify-center transition-colors"
                            title="Ver Datos Bancarios"
                        >
                            <span className="material-icons text-xl">account_balance_wallet</span>
                        </button>
                    )}
                    <span className="material-icons text-gray-300">more_vert</span>
                </div>
            </div>
        );
    });

    const handleSaveCustomer = async () => {
        const validation = CustomerSchema.safeParse(custForm);
        
        if (!validation.success) {
            playSound('ERROR');
            vibrate(50);
            showToast(validation.error.issues[0].message, 'ERROR');
            return;
        }

        const validData = validation.data;
        const customerToSave = { ...custForm, ...validData };

        if (customerToSave.id) {
            await updateCustomer(customerToSave);
            if (selectedCustomer && selectedCustomer.id === customerToSave.id) {
                setSelectedCustomer(customerToSave);
            }
            showToast('Cliente actualizado', 'SUCCESS');
        } else {
            await addCustomer({ ...customerToSave, id: Date.now() });
            showToast('Cliente registrado', 'SUCCESS');
        }
        setShowModal(false);
        playSound('SUCCESS');
    };

    const handleSaveSupplier = async () => {
        const validation = SupplierSchema.safeParse(suppForm);

        if (!validation.success) {
            playSound('ERROR');
            vibrate(50);
            showToast(validation.error.issues[0].message, 'ERROR');
            return;
        }

        const validData = validation.data;
        await addSupplier({ ...suppForm, ...validData, id: Date.now() }); 
        showToast('Proveedor registrado', 'SUCCESS');
        setShowModal(false);
        playSound('SUCCESS');
    };

    const openModal = (item?: any, typeOverride?: 'CUSTOMER' | 'SUPPLIER') => {
        if (!canManage) {
            const t = typeOverride || (tab === 'CUSTOMERS' ? 'CUSTOMER' : 'SUPPLIER');
            setPendingAction({ type: 'OPEN', item, entityType: t });
            setShowAuthModal(true);
            return;
        }
        proceedOpenModal(item, typeOverride);
    };

    const proceedOpenModal = (item?: any, typeOverride?: 'CUSTOMER' | 'SUPPLIER') => {
        const targetType = typeOverride || (tab === 'CUSTOMERS' ? 'CUSTOMER' : 'SUPPLIER');
        
        if (targetType === 'CUSTOMER') {
            setCustForm(item || { 
                id: 0, name: '', docId: '', phone: '', address: '', email: '', zone: '',
                creditLimit: 0, currentDebt: 0,
                bankName: '', bankAccount: '', bankPhone: '', bankId: ''
            });
            if (tab !== 'CUSTOMERS') setTab('CUSTOMERS');
        } else {
            setSuppForm(item || { 
                id: 0, name: '', rif: '', contactPerson: '', phone: '',
                bankName: '', bankAccount: '', bankPhone: '', bankId: '' 
            });
            if (tab !== 'SUPPLIERS') setTab('SUPPLIERS');
        }
        setShowModal(true);
        setActionMenu(null);
    };

    const handleProcessPayment = async () => {
        if (!selectedCustomer) return;
        const amount = parseFloat(paymentAmount);
        
        if (isNaN(amount) || amount <= 0) {
            showToast("Monto inválido", "ERROR");
            return;
        }
        
        if (amount > (selectedCustomer.currentDebt || 0) + 0.1) {
             showToast("El monto excede la deuda actual", "ERROR");
             return;
        }

        await payCustomerDebt(selectedCustomer.id, amount, paymentMethod, paymentRef);
        
        showToast(`Pago de ${formatMoney(amount)} registrado`, "SUCCESS");
        playSound('SUCCESS');
        setShowPaymentModal(false);
        setPaymentAmount('');
        setPaymentRef('');
        
        const updated = customers.find(c => c.id === selectedCustomer.id);
        if(updated) setSelectedCustomer(updated);
    };

    const handleDelete = (id: number, entityType: 'CUSTOMER' | 'SUPPLIER', e?: React.MouseEvent, name?: string) => {
        if (e) e.stopPropagation();

        const itemName = name || (entityType === 'CUSTOMER' ? 'Cliente' : 'Proveedor');

        if (!canManage) {
            setPendingAction({ type: 'DELETE', item: { id, name: itemName }, entityType });
            setShowAuthModal(true);
            return;
        }
        
        setDeleteConfirm({ id, entityType, name: itemName });
    };

    const executeDelete = async () => {
        if (!deleteConfirm) return;
        
        const { id, entityType } = deleteConfirm;
        vibrate(20);
        
        try {
             if (entityType === 'CUSTOMER') {
                 await deleteCustomer(id);
                 showToast('Cliente eliminado', 'INFO');
                 if (selectedCustomer && selectedCustomer.id === id) {
                     setSelectedCustomer(null);
                 }
             } else {
                 await deleteSupplier(id);
                 showToast('Proveedor eliminado', 'INFO');
             }
             
             setShowModal(false);
             setActionMenu(null);
             setDeleteConfirm(null);
             playSound('BEEP');
        } catch (e) {
             console.error(e);
             showToast('Error al eliminar', 'ERROR');
        }
    };

    const handleAuthSuccess = () => {
        setShowAuthModal(false);
        if (pendingAction?.type === 'DELETE' && pendingAction.item?.id && pendingAction.entityType) {
             setDeleteConfirm({ 
                 id: pendingAction.item.id, 
                 entityType: pendingAction.entityType, 
                 name: pendingAction.item.name || 'Elemento' 
             });
        } else if (pendingAction?.type === 'OPEN') {
             proceedOpenModal(pendingAction?.item, pendingAction.entityType);
        }
        setPendingAction(null);
    };

    const copyToClipboard = (text: string) => {
        if (!text) return;
        navigator.clipboard.writeText(text);
        showToast("Copiado al portapapeles", "SUCCESS");
        vibrate(20);
    };

    const handleCopyPagoMovil = () => {
        if (!viewBankInfo) return;
        const id = viewBankInfo.bankId || (viewBankInfo as any).rif || (viewBankInfo as any).docId || 'N/A';
        const text = `PAGO MÓVIL\nBanco: ${viewBankInfo.bankName || 'N/A'}\nTeléfono: ${viewBankInfo.bankPhone || 'N/A'}\nCédula/RIF: ${id}`;
        copyToClipboard(text);
    };

    const handleCopyTransfer = () => {
        if (!viewBankInfo) return;
        const id = (viewBankInfo as any).rif || (viewBankInfo as any).docId || 'N/A';
        const text = `DATOS BANCARIOS\nTitular: ${viewBankInfo.name}\nCédula/RIF: ${id}\nBanco: ${viewBankInfo.bankName || 'N/A'}\nCuenta: ${viewBankInfo.bankAccount || 'N/A'}`;
        copyToClipboard(text);
    };

    return (
        <div className="h-full flex flex-col bg-gray-50/50 dark:bg-slate-900 pb-20">
            {showAuthModal && (
                <SupervisorModal 
                    permission='CONTACTS_MANAGE' 
                    actionTitle={pendingAction?.type === 'DELETE' ? 'Eliminar Contacto' : 'Gestionar Contacto'}
                    onSuccess={handleAuthSuccess}
                    onClose={() => { setShowAuthModal(false); setPendingAction(null); }}
                />
            )}

            <AnimatePresence>
                {deleteConfirm && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[250] bg-black/80 flex items-center justify-center p-6 backdrop-blur-sm">
                        <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }} className="bg-white dark:bg-slate-900 w-full max-w-xs rounded-3xl p-6 shadow-2xl text-center">
                            <div className="w-16 h-16 bg-red-50 dark:bg-red-900/20 rounded-full flex items-center justify-center mx-auto mb-4 text-red-500">
                                <span className="material-icons text-3xl">delete_forever</span>
                            </div>
                            <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-2">¿Eliminar {deleteConfirm.entityType === 'CUSTOMER' ? 'Cliente' : 'Proveedor'}?</h3>
                            <p className="text-sm text-gray-500 mb-6">
                                Estás a punto de eliminar a <br/><span className="font-bold text-gray-800 dark:text-white">{deleteConfirm.name}</span>.
                                <br/>Esta acción no se puede deshacer.
                            </p>
                            <div className="flex gap-3">
                                <button onClick={() => setDeleteConfirm(null)} className="flex-1 py-3 bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300 rounded-xl font-bold text-xs uppercase hover:bg-gray-200">Cancelar</button>
                                <button onClick={executeDelete} className="flex-1 py-3 bg-red-600 text-white rounded-xl font-bold text-xs uppercase shadow-lg shadow-red-200/50 hover:bg-red-700 active:scale-95 transition-all">Eliminar</button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <div className="px-4 pt-4 pb-4 space-y-4">
                <h2 className="text-2xl font-bold text-gray-800 dark:text-white tracking-tight">CRM & Contactos</h2>
                
                <div className="flex bg-white dark:bg-slate-800 p-1 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
                    <button onClick={() => { setTab('CUSTOMERS'); setSelectedCustomer(null); }} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${tab === 'CUSTOMERS' ? 'bg-indigo-600 text-white shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>CLIENTES</button>
                    <button onClick={() => { setTab('SUPPLIERS'); setSelectedCustomer(null); }} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${tab === 'SUPPLIERS' ? 'bg-indigo-600 text-white shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>PROVEEDORES</button>
                </div>

                <div className="flex gap-2">
                    <div className="flex-1 bg-white dark:bg-slate-800 rounded-xl flex items-center px-3 border border-gray-200 dark:border-slate-700">
                        <span className="material-icons text-gray-400">search</span>
                        <input 
                            className="w-full bg-transparent p-3 text-sm font-semibold outline-none dark:text-white placeholder-gray-400"
                            placeholder={tab === 'CUSTOMERS' ? "Buscar por nombre o zona..." : "Buscar proveedor..."}
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                        />
                    </div>
                    <button onClick={() => openModal()} className="w-12 bg-indigo-600 text-white rounded-xl flex items-center justify-center shadow-lg hover:bg-indigo-700 active:scale-95 transition-all">
                        <span className="material-icons">add</span>
                    </button>
                </div>
            </div>

            <div className="flex-1 overflow-hidden">
                {tab === 'CUSTOMERS' && (
                    <AutoSizer>
                        {({ height, width }: any) => (
                            <List
                                height={height}
                                width={width}
                                itemCount={filteredCustomers.length}
                                itemSize={90}
                                itemData={filteredCustomers}
                                className="custom-scrollbar"
                            >
                                {CustomerRow}
                            </List>
                        )}
                    </AutoSizer>
                )}

                {tab === 'SUPPLIERS' && (
                    <AutoSizer>
                        {({ height, width }: any) => (
                            <List
                                height={height}
                                width={width}
                                itemCount={filteredSuppliers.length}
                                itemSize={90}
                                itemData={filteredSuppliers}
                                className="custom-scrollbar"
                            >
                                {SupplierRow}
                            </List>
                        )}
                    </AutoSizer>
                )}
            </div>

            <AnimatePresence>
                {actionMenu && (
                    <div className="fixed inset-0 z-[100] bg-black/60 flex items-end justify-center backdrop-blur-sm" onClick={() => setActionMenu(null)}>
                        <motion.div 
                            initial={{ y: '100%' }} 
                            animate={{ y: 0 }} 
                            exit={{ y: '100%' }} 
                            className="bg-white dark:bg-slate-900 w-full max-w-md rounded-t-[2rem] p-6 shadow-2xl"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="flex flex-col items-center mb-6">
                                <div className="w-12 h-1.5 bg-gray-200 dark:bg-slate-700 rounded-full mb-4"></div>
                                <h3 className="text-lg font-bold text-slate-800 dark:text-white text-center px-4">{actionMenu.item.name}</h3>
                                <p className="text-xs text-gray-400 uppercase font-bold tracking-widest mt-1">Opciones</p>
                            </div>

                            <div className="space-y-3">
                                <button 
                                    onClick={() => openModal(actionMenu.item, actionMenu.type)}
                                    className="w-full bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-300 py-4 rounded-2xl font-bold uppercase tracking-widest text-xs flex items-center justify-center gap-3 active:scale-95 transition-all"
                                >
                                    <span className="material-icons text-lg">edit</span>
                                    Editar Información
                                </button>

                                {(actionMenu.item.bankAccount || actionMenu.item.bankPhone) && (
                                    <button 
                                        onClick={() => { setViewBankInfo(actionMenu.item); setActionMenu(null); }}
                                        className="w-full bg-gray-50 dark:bg-slate-800 text-gray-600 dark:text-gray-300 py-4 rounded-2xl font-bold uppercase tracking-widest text-xs flex items-center justify-center gap-3 active:scale-95 transition-all"
                                    >
                                        <span className="material-icons text-lg">account_balance_wallet</span>
                                        Datos Bancarios
                                    </button>
                                )}

                                <button 
                                    onClick={(e) => handleDelete(actionMenu.item.id, actionMenu.type, e, actionMenu.item.name)}
                                    className="w-full bg-red-50 dark:bg-red-900/20 text-red-500 py-4 rounded-2xl font-bold uppercase tracking-widest text-xs flex items-center justify-center gap-3 active:scale-95 transition-all"
                                >
                                    <span className="material-icons text-lg">delete</span>
                                    Eliminar
                                </button>
                            </div>

                            <button onClick={() => setActionMenu(null)} className="w-full mt-4 py-3 text-gray-400 font-bold uppercase text-xs">Cancelar</button>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {selectedCustomer && (
                    <div className="fixed inset-0 z-[60] bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-sm">
                        <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} className="bg-white dark:bg-slate-900 w-full max-w-md h-[85vh] sm:h-auto sm:rounded-[2rem] rounded-t-[2rem] shadow-2xl overflow-hidden flex flex-col">
                            <div className="p-6 bg-slate-900 text-white flex justify-between items-start relative overflow-hidden">
                                <div className="absolute -top-10 -right-10 w-32 h-32 bg-indigo-500 rounded-full blur-3xl opacity-50"></div>
                                <div className="relative z-10">
                                    <h3 className="text-xl font-bold">{selectedCustomer.name}</h3>
                                    <p className="text-xs text-slate-400 font-mono mt-1">{selectedCustomer.docId}</p>
                                    <div className="flex gap-2 mt-3">
                                        <button onClick={() => openModal(selectedCustomer, 'CUSTOMER')} className="bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all flex items-center gap-1">
                                            <span className="material-icons text-xs">edit</span> Editar
                                        </button>
                                        <button onClick={(e) => handleDelete(selectedCustomer.id, 'CUSTOMER', e, selectedCustomer.name)} className="bg-red-500/20 text-red-300 hover:bg-red-500/30 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                                            <span className="material-icons text-xs">delete</span> Eliminar
                                        </button>
                                    </div>
                                </div>
                                <button onClick={() => setSelectedCustomer(null)} className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20 relative z-10">
                                    <span className="material-icons text-sm">close</span>
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
                                <div className="bg-white dark:bg-slate-800 rounded-2xl p-4 shadow-sm border border-gray-200 dark:border-slate-700">
                                    <div className="flex justify-between items-center mb-2">
                                        <h4 className="text-xs font-bold text-gray-500 uppercase tracking-widest">Estado de Cuenta</h4>
                                        <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${selectedCustomer.currentDebt && selectedCustomer.currentDebt > 0 ? 'bg-red-100 text-red-600' : 'bg-emerald-100 text-emerald-600'}`}>
                                            {selectedCustomer.currentDebt && selectedCustomer.currentDebt > 0 ? 'CON DEUDA' : 'SOLVENTE'}
                                        </span>
                                    </div>
                                    
                                    <div className="flex justify-between items-end mb-1">
                                        <div>
                                            <p className="text-2xl font-black text-slate-800 dark:text-white">{formatMoney(selectedCustomer.currentDebt || 0)}</p>
                                            <p className="text-[10px] text-gray-400 font-bold">Ref: {formatUSD(selectedCustomer.currentDebt || 0)}</p>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-[10px] text-gray-400">Límite de Crédito</p>
                                            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">{formatMoney(selectedCustomer.creditLimit || 0)}</p>
                                        </div>
                                    </div>

                                    <div className="w-full h-2 bg-gray-100 dark:bg-slate-700 rounded-full overflow-hidden mt-2 mb-4">
                                        <div 
                                            className={`h-full rounded-full ${((selectedCustomer.currentDebt || 0) / (selectedCustomer.creditLimit || 1)) > 0.9 ? 'bg-red-500' : 'bg-indigo-500'}`}
                                            style={{ width: `${Math.min(100, ((selectedCustomer.currentDebt || 0) / (selectedCustomer.creditLimit || 1)) * 100)}%` }}
                                        ></div>
                                    </div>

                                    <button 
                                        onClick={() => setShowPaymentModal(true)}
                                        disabled={!selectedCustomer.currentDebt || selectedCustomer.currentDebt <= 0}
                                        className="w-full bg-indigo-600 disabled:bg-gray-200 disabled:text-gray-400 text-white py-3 rounded-xl font-bold uppercase tracking-widest text-xs flex items-center justify-center gap-2 active:scale-95 transition-all"
                                    >
                                        <span className="material-icons text-sm">payments</span>
                                        Registrar Abono
                                    </button>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div className="bg-indigo-50 dark:bg-indigo-900/20 p-4 rounded-2xl border border-indigo-100 dark:border-indigo-900/50">
                                        <p className="text-[10px] font-bold text-indigo-400 uppercase">Puntos Fidelidad</p>
                                        <p className="text-2xl font-black text-indigo-600 dark:text-indigo-300">{selectedCustomer.loyaltyPoints || 0}</p>
                                    </div>
                                    <div className="bg-emerald-50 dark:bg-emerald-900/20 p-4 rounded-2xl border border-emerald-100 dark:border-emerald-900/50">
                                        <p className="text-[10px] font-bold text-emerald-500 uppercase">Total Comprado</p>
                                        <p className="text-lg font-black text-emerald-700 dark:text-emerald-300">{formatMoney(selectedCustomer.totalSpent || 0)}</p>
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
                                        <span className="material-icons text-gray-400">place</span>
                                        <span className="font-bold">{selectedCustomer.zone || 'Sin Zona Asignada'}</span>
                                    </div>
                                    <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
                                        <span className="material-icons text-gray-400">phone</span>
                                        {selectedCustomer.phone || 'Sin teléfono'}
                                    </div>
                                    <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
                                        <span className="material-icons text-gray-400">email</span>
                                        {selectedCustomer.email || 'Sin correo'}
                                    </div>
                                    <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
                                        <span className="material-icons text-gray-400">location_on</span>
                                        {selectedCustomer.address || 'Sin dirección'}
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {showPaymentModal && selectedCustomer && (
                    <div className="fixed inset-0 z-[150] bg-black/70 flex items-center justify-center p-6 backdrop-blur-sm">
                        <motion.div 
                            initial={{ scale: 0.9, opacity: 0 }} 
                            animate={{ scale: 1, opacity: 1 }} 
                            exit={{ scale: 0.9, opacity: 0 }} 
                            className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl"
                        >
                            <div className="flex justify-between items-center mb-6">
                                <h3 className="text-xl font-bold text-gray-800 dark:text-white uppercase tracking-tight">Registrar Abono</h3>
                                <button onClick={() => setShowPaymentModal(false)} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center text-gray-500">
                                    <span className="material-icons text-sm">close</span>
                                </button>
                            </div>

                            <div className="bg-slate-50 dark:bg-slate-800 p-4 rounded-xl mb-4 text-center">
                                <p className="text-[10px] text-gray-400 font-bold uppercase">Deuda Actual</p>
                                <p className="text-2xl font-black text-red-500">{formatMoney(selectedCustomer.currentDebt || 0)}</p>
                            </div>

                            <div className="space-y-4">
                                <div>
                                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1 block mb-1">Monto a Pagar (Bs)</label>
                                    <input 
                                        type="number"
                                        value={paymentAmount} 
                                        onChange={e => setPaymentAmount(e.target.value)} 
                                        placeholder="0.00" 
                                        className="w-full bg-white dark:bg-slate-900 border-2 border-indigo-100 dark:border-indigo-900/50 rounded-xl px-4 py-3 text-lg font-bold outline-none focus:border-indigo-500 text-indigo-600 dark:text-indigo-400 transition-all" 
                                        autoFocus 
                                    />
                                </div>

                                <div>
                                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1 block mb-1">Método de Pago</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        {PAYMENT_TYPES_LIST.filter(p => p !== 'CREDITO' && p !== 'GIFT_CARD').map(method => (
                                            <button 
                                                key={method}
                                                onClick={() => setPaymentMethod(method)}
                                                className={`py-2 px-1 rounded-lg text-[9px] font-bold uppercase border transition-all ${paymentMethod === method ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white dark:bg-slate-800 text-gray-500 border-gray-200 dark:border-slate-700'}`}
                                            >
                                                {method.replace('_', ' ')}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1 block mb-1">Referencia</label>
                                    <input 
                                        value={paymentRef} 
                                        onChange={e => setPaymentRef(e.target.value)} 
                                        placeholder="# Referencia (Opcional)" 
                                        className="w-full bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-indigo-500" 
                                    />
                                </div>
                            </div>

                            <button 
                                onClick={handleProcessPayment} 
                                className="w-full bg-emerald-500 text-white py-4 rounded-xl font-bold uppercase tracking-widest text-sm shadow-lg shadow-emerald-200/50 active:scale-95 transition-all mt-6"
                            >
                                Confirmar Pago
                            </button>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {viewBankInfo && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-6 backdrop-blur-sm">
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl relative">
                            <button onClick={() => setViewBankInfo(null)} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
                                <span className="material-icons text-sm">close</span>
                            </button>
                            
                            <h3 className="text-lg font-bold text-center mb-6 text-gray-800 dark:text-white uppercase tracking-tight">Datos Bancarios</h3>
                            
                            <div className="text-center mb-6">
                                <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-2 text-slate-500 font-bold text-2xl border-2 border-white dark:border-slate-700 shadow-sm">
                                    {viewBankInfo.name.charAt(0)}
                                </div>
                                <h4 className="font-bold text-sm text-gray-800 dark:text-white">{viewBankInfo.name}</h4>
                            </div>

                            {(viewBankInfo.bankPhone || viewBankInfo.bankAccount) && (
                                <div className="flex gap-2 mb-4">
                                    {viewBankInfo.bankPhone && (
                                        <button 
                                            onClick={handleCopyPagoMovil}
                                            className="flex-1 bg-indigo-600 text-white py-2.5 rounded-xl font-bold uppercase text-[10px] shadow-lg shadow-indigo-200/50 active:scale-95 transition-all flex flex-col items-center gap-1"
                                        >
                                            <span className="material-icons text-lg">smartphone</span>
                                            Copiar Pago Móvil
                                        </button>
                                    )}
                                    {viewBankInfo.bankAccount && (
                                        <button 
                                            onClick={handleCopyTransfer}
                                            className="flex-1 bg-emerald-600 text-white py-2.5 rounded-xl font-bold uppercase text-[10px] shadow-lg shadow-emerald-200/50 active:scale-95 transition-all flex flex-col items-center gap-1"
                                        >
                                            <span className="material-icons text-lg">account_balance</span>
                                            Copiar Transferencia
                                        </button>
                                    )}
                                </div>
                            )}

                            <div className="space-y-3">
                                {((viewBankInfo as any).rif || (viewBankInfo as any).docId) && (
                                    <div 
                                        onClick={() => copyToClipboard((viewBankInfo as any).rif || (viewBankInfo as any).docId)}
                                        className="bg-white dark:bg-slate-800 p-3 rounded-2xl border border-gray-100 dark:border-slate-700 cursor-pointer active:scale-95 transition-all flex justify-between items-center shadow-sm hover:border-indigo-200 group"
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-full bg-orange-50 dark:bg-orange-900/20 text-orange-500 flex items-center justify-center">
                                                <span className="material-icons text-lg">badge</span>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Cédula / RIF</p>
                                                <p className="text-sm font-black text-slate-700 dark:text-white font-mono">
                                                    {(viewBankInfo as any).rif || (viewBankInfo as any).docId}
                                                </p>
                                            </div>
                                        </div>
                                        <span className="material-icons text-gray-300 text-sm group-hover:text-indigo-500">content_copy</span>
                                    </div>
                                )}

                                {viewBankInfo.bankName && (
                                    <div 
                                        onClick={() => copyToClipboard(viewBankInfo.bankName!)}
                                        className="bg-white dark:bg-slate-800 p-3 rounded-2xl border border-gray-100 dark:border-slate-700 cursor-pointer active:scale-95 transition-all flex justify-between items-center shadow-sm hover:border-indigo-200 group"
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-900/20 text-blue-500 flex items-center justify-center">
                                                <span className="material-icons text-lg">account_balance</span>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Banco</p>
                                                <p className="text-sm font-black text-slate-700 dark:text-white">
                                                    {viewBankInfo.bankName}
                                                </p>
                                            </div>
                                        </div>
                                        <span className="material-icons text-gray-300 text-sm group-hover:text-indigo-500">content_copy</span>
                                    </div>
                                )}

                                {viewBankInfo.bankPhone && (
                                    <div 
                                        onClick={() => copyToClipboard(`${viewBankInfo.bankPhone} ${viewBankInfo.bankId || ''}`)}
                                        className="bg-white dark:bg-slate-800 p-3 rounded-2xl border border-gray-100 dark:border-slate-700 cursor-pointer active:scale-95 transition-all flex justify-between items-center shadow-sm hover:border-indigo-200 group"
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-full bg-indigo-50 dark:bg-indigo-900/20 text-indigo-500 flex items-center justify-center">
                                                <span className="material-icons text-lg">smartphone</span>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Pago Móvil</p>
                                                <p className="text-sm font-black text-slate-700 dark:text-white">
                                                    {viewBankInfo.bankPhone}
                                                </p>
                                                {viewBankInfo.bankId && <p className="text-[10px] text-gray-500 font-bold">ID: {viewBankInfo.bankId}</p>}
                                            </div>
                                        </div>
                                        <span className="material-icons text-gray-300 text-sm group-hover:text-indigo-500">content_copy</span>
                                    </div>
                                )}

                                {viewBankInfo.bankAccount && (
                                    <div 
                                        onClick={() => copyToClipboard(viewBankInfo.bankAccount!)}
                                        className="bg-white dark:bg-slate-800 p-3 rounded-2xl border border-gray-100 dark:border-slate-700 cursor-pointer active:scale-95 transition-all flex justify-between items-center shadow-sm hover:border-indigo-200 group"
                                    >
                                        <div className="flex items-center gap-3 overflow-hidden">
                                            <div className="w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-900/20 text-emerald-500 flex items-center justify-center flex-shrink-0">
                                                <span className="material-icons text-lg">numbers</span>
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Nro Cuenta</p>
                                                <p className="text-xs font-black text-slate-700 dark:text-white font-mono break-all leading-tight">
                                                    {viewBankInfo.bankAccount}
                                                </p>
                                            </div>
                                        </div>
                                        <span className="material-icons text-gray-300 text-sm group-hover:text-indigo-500 flex-shrink-0 ml-2">content_copy</span>
                                    </div>
                                )}

                                {!viewBankInfo.bankAccount && !viewBankInfo.bankPhone && !viewBankInfo.bankName && (
                                    <p className="text-center text-gray-400 text-sm py-4">Sin datos bancarios registrados</p>
                                )}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {showModal && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm">
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl flex flex-col max-h-[90vh]">
                            <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-6">
                                {tab === 'CUSTOMERS' ? (custForm.id ? 'Editar Cliente' : 'Nuevo Cliente') : (suppForm.id ? 'Editar Proveedor' : 'Nuevo Proveedor')}
                            </h3>
                            
                            <div className="flex-1 overflow-y-auto custom-scrollbar space-y-4 pr-1">
                                {tab === 'CUSTOMERS' ? (
                                    <div className="space-y-3">
                                        <input value={custForm.name} onChange={e => setCustForm({...custForm, name: e.target.value})} placeholder="Nombre Completo" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                        <input value={custForm.docId} onChange={e => setCustForm({...custForm, docId: e.target.value})} placeholder="Cédula / RIF" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                        <div className="grid grid-cols-2 gap-3">
                                            <input value={custForm.zone || ''} onChange={e => setCustForm({...custForm, zone: e.target.value})} placeholder="Zona (Ej: Norte)" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                            <input value={custForm.phone} onChange={e => setCustForm({...custForm, phone: e.target.value})} placeholder="Teléfono" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                        </div>
                                        
                                        <div className="p-3 bg-indigo-50 dark:bg-indigo-900/20 rounded-xl border border-indigo-100 dark:border-indigo-900/50">
                                            <label className="text-[10px] font-bold text-indigo-500 uppercase tracking-widest block mb-1">Límite de Crédito (Bs)</label>
                                            <input 
                                                type="number"
                                                value={custForm.creditLimit || 0} 
                                                onChange={e => setCustForm({...custForm, creditLimit: parseFloat(e.target.value)})} 
                                                placeholder="0.00" 
                                                className="w-full bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 p-3 rounded-xl font-bold text-sm outline-none focus:border-indigo-500" 
                                            />
                                        </div>

                                        <input value={custForm.email} onChange={e => setCustForm({...custForm, email: e.target.value})} placeholder="Email (Opcional)" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                        <textarea value={custForm.address} onChange={e => setCustForm({...custForm, address: e.target.value})} placeholder="Dirección" rows={2} className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100 resize-none" />
                                        
                                        <div className="pt-2 border-t border-gray-100 dark:border-slate-800">
                                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-3">Datos Bancarios (Opcional)</p>
                                            <div className="space-y-3">
                                                <input value={custForm.bankName || ''} onChange={e => setCustForm({...custForm, bankName: e.target.value})} placeholder="Nombre del Banco" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                                
                                                <div className="grid grid-cols-2 gap-3">
                                                    <input value={custForm.bankPhone || ''} onChange={e => setCustForm({...custForm, bankPhone: e.target.value})} placeholder="Tlf Pago Móvil" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                                    <input value={custForm.bankId || ''} onChange={e => setCustForm({...custForm, bankId: e.target.value})} placeholder="CI/RIF Titular" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                                </div>
                                                
                                                <input value={custForm.bankAccount || ''} onChange={e => setCustForm({...custForm, bankAccount: e.target.value})} placeholder="Nro Cuenta (Transferencia)" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                            </div>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        <input value={suppForm.name} onChange={e => setSuppForm({...suppForm, name: e.target.value})} placeholder="Razón Social" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                        <div className="grid grid-cols-2 gap-3">
                                            <input value={suppForm.rif} onChange={e => setSuppForm({...suppForm, rif: e.target.value})} placeholder="RIF" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                            <input value={suppForm.phone} onChange={e => setSuppForm({...suppForm, phone: e.target.value})} placeholder="Teléfono" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                        </div>
                                        <input value={suppForm.contactPerson} onChange={e => setSuppForm({...suppForm, contactPerson: e.target.value})} placeholder="Persona Contacto" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                        
                                        <div className="pt-2 border-t border-gray-100 dark:border-slate-800">
                                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-3">Datos Bancarios</p>
                                            <div className="space-y-3">
                                                <input value={suppForm.bankName || ''} onChange={e => setSuppForm({...suppForm, bankName: e.target.value})} placeholder="Nombre del Banco" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                                
                                                <div className="grid grid-cols-2 gap-3">
                                                    <input value={suppForm.bankPhone || ''} onChange={e => setSuppForm({...suppForm, bankPhone: e.target.value})} placeholder="Tlf Pago Móvil" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                                    <input value={suppForm.bankId || ''} onChange={e => setSuppForm({...suppForm, bankId: e.target.value})} placeholder="CI/RIF Titular" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                                </div>
                                                
                                                <input value={suppForm.bankAccount || ''} onChange={e => setSuppForm({...suppForm, bankAccount: e.target.value})} placeholder="Nro Cuenta (Transferencia)" className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-semibold text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="flex gap-3 mt-6 pt-2 border-t border-gray-100 dark:border-slate-800">
                                {(tab === 'CUSTOMERS' ? custForm.id : suppForm.id) && (
                                    <button 
                                        onClick={(e) => handleDelete(tab === 'CUSTOMERS' ? custForm.id : suppForm.id, tab === 'CUSTOMERS' ? 'CUSTOMER' : 'SUPPLIER', e, tab === 'CUSTOMERS' ? custForm.name : suppForm.name)}
                                        className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-900/20 text-red-500 hover:bg-red-100 flex items-center justify-center transition-colors"
                                        title="Eliminar"
                                    >
                                        <span className="material-icons">delete</span>
                                    </button>
                                )}
                                <button onClick={() => setShowModal(false)} className="flex-1 py-3 text-gray-500 font-bold uppercase text-xs hover:bg-gray-100 rounded-xl transition-all">Cancelar</button>
                                <button onClick={tab === 'CUSTOMERS' ? handleSaveCustomer : handleSaveSupplier} className="flex-[2] bg-indigo-600 text-white py-3 rounded-xl font-bold uppercase text-xs shadow-lg active:scale-95 transition-all">Guardar</button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default ContactsModule;