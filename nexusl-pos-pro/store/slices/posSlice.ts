
import { StateCreator } from 'zustand';
import { StoreState, PosSlice } from '../storeTypes';
import { db } from '../../db';
import { CloudSyncService } from '../../services/CloudSyncService';
import { Transaction } from '../../types';

export const createPosSlice: StateCreator<StoreState, [], [], PosSlice> = (set, get) => ({
    transactions: [],
    activeCartId: 'DEFAULT',
    parkedOrders: {},
    cashDrawer: null,

    addToCart: (product, quantity = 1) => {
        set(state => {
            const safeParkedOrders = state.parkedOrders || {};
            const order = safeParkedOrders[state.activeCartId] || { id: state.activeCartId, name: 'Venta', items: [], updatedAt: Date.now(), customer: null };
            const existingItem = order.items.find(i => i.id === product.id);
            let newItems;
            
            if (existingItem) {
                newItems = order.items.map(i => i.id === product.id ? { ...i, quantity: i.quantity + quantity } : i);
            } else {
                newItems = [...order.items, { ...product, quantity }];
            }
            
            return {
                parkedOrders: {
                    ...safeParkedOrders,
                    [state.activeCartId]: { ...order, items: newItems, updatedAt: Date.now() }
                }
            };
        });
    },
    switchCart: (id) => set({ activeCartId: id }),
    updateCartQuantity: (itemId, delta) => {
        set(state => {
            const safeParkedOrders = state.parkedOrders || {};
            const order = safeParkedOrders[state.activeCartId];
            if (!order) return state;
            const newItems = order.items.map(i => {
                if (i.id === itemId) return { ...i, quantity: Math.max(1, i.quantity + delta) };
                return i;
            });
            return { parkedOrders: { ...safeParkedOrders, [state.activeCartId]: { ...order, items: newItems } } };
        });
    },
    removeItemFromCart: (itemId) => {
        set(state => {
            const safeParkedOrders = state.parkedOrders || {};
            const order = safeParkedOrders[state.activeCartId];
            if (!order) return state;
            return { parkedOrders: { ...safeParkedOrders, [state.activeCartId]: { ...order, items: order.items.filter(i => i.id !== itemId) } } };
        });
    },
    clearCart: () => {
        set(state => {
            const safeParkedOrders = state.parkedOrders || {};
            return {
                parkedOrders: {
                    ...safeParkedOrders,
                    [state.activeCartId]: { ...safeParkedOrders[state.activeCartId], items: [], customer: null }
                }
            };
        });
    },
    setCustomerForActiveCart: (customer) => {
        set(state => {
            const safeParkedOrders = state.parkedOrders || {};
            const order = safeParkedOrders[state.activeCartId] || { id: state.activeCartId, name: 'Venta', items: [], updatedAt: Date.now(), customer: null };
            return { parkedOrders: { ...safeParkedOrders, [state.activeCartId]: { ...order, customer } } };
        });
    },
    parkCurrentOrder: (name) => {
        const { activeCartId, parkedOrders, clearCart } = get();
        const safeParkedOrders = parkedOrders || {};
        const currentOrder = safeParkedOrders[activeCartId];
        
        if (!currentOrder || currentOrder.items.length === 0) return;

        const parkId = `PARKED-${Date.now()}`;
        
        // SAFE OBJECT KEYS CHECK
        const existingCount = safeParkedOrders ? Object.keys(safeParkedOrders).length : 0;

        set(state => ({
            parkedOrders: {
                ...state.parkedOrders,
                [parkId]: {
                    ...currentOrder,
                    id: parkId,
                    name: name || `Mesa ${existingCount + 1}`,
                    updatedAt: Date.now()
                }
            }
        }));
        clearCart();
    },
    deleteParkedOrder: (id) => {
        set(state => {
            const newParked = { ...(state.parkedOrders || {}) };
            delete newParked[id];
            
            // Si eliminamos la orden que está actualmente cargada, volvemos al carrito DEFAULT
            const newActiveCartId = state.activeCartId === id ? 'DEFAULT' : state.activeCartId;
            
            return {
                parkedOrders: newParked,
                activeCartId: newActiveCartId
            };
        });
    },
    addTransaction: async (tx) => {
        await db.transactions.add(tx);
        
        // Update Stock
        for (const item of tx.items) {
            const currentProduct = await db.products.get(item.id);
            if (currentProduct) {
                await db.products.update(item.id, { stock: currentProduct.stock - item.quantity });
            }
        }

        const settings = get().companySettings;
        const txRate = tx.exchangeRateSnapshot || 1;

        // Process Payments / Debt / Loyalty
        if (tx.customer && tx.customer.id > 0) {
            const currentCustomer = await db.customers.get(tx.customer.id);
            if (currentCustomer) {
                
                // 1. Loyalty Points
                const pointsRate = settings?.loyaltyPointsRate && settings.loyaltyPointsRate > 0 ? settings.loyaltyPointsRate : 10;
                const pointsEarned = Math.floor(tx.total / pointsRate);
                
                // 2. Handle Credit (Register Debt)
                let debtIncreaseUsd = 0;
                tx.payments.forEach(p => {
                    if (p.type === 'CREDITO') {
                        // The payment amount is in Bs (local currency) in the DB
                        // We convert it to base currency (USD) for debt tracking to avoid devaluation
                        debtIncreaseUsd += (p.amount / txRate);
                    }
                });

                await db.customers.update(currentCustomer.id, { 
                    totalSpent: (currentCustomer.totalSpent || 0) + (tx.total / txRate),
                    loyaltyPoints: (currentCustomer.loyaltyPoints || 0) + pointsEarned,
                    currentDebt: (currentCustomer.currentDebt || 0) + debtIncreaseUsd
                });
            }
        }
        
        // Refresh local state after DB operations
        set(state => ({ 
            transactions: [tx, ...(state.transactions || [])],
            products: state.products.map(p => {
                const item = tx.items.find(i => i.id === p.id);
                return item ? { ...p, stock: p.stock - item.quantity } : p;
            }),
            customers: tx.customer ? state.customers.map(c => {
                if (c.id === tx.customer!.id) {
                    const pointsRate = settings?.loyaltyPointsRate && settings.loyaltyPointsRate > 0 ? settings.loyaltyPointsRate : 10;
                    const pointsEarned = Math.floor(tx.total / pointsRate);
                    let debtIncreaseUsd = 0;
                    tx.payments.forEach(p => {
                        if (p.type === 'CREDITO') debtIncreaseUsd += (p.amount / txRate);
                    });
                    return {
                        ...c,
                        totalSpent: (c.totalSpent || 0) + (tx.total / txRate),
                        loyaltyPoints: (c.loyaltyPoints || 0) + pointsEarned,
                        currentDebt: (c.currentDebt || 0) + debtIncreaseUsd
                    };
                }
                return c;
            }) : state.customers
        }));
        
        // Sync Immediate
        await CloudSyncService.addToQueue('SALE', tx);
        get().startCloudSync();
    },
    voidTransaction: async (id, reason, user) => {
        const tx = get().transactions.find(t => t.id === id);
        if (!tx) return;
        
        await db.transactions.update(id, { status: 'VOIDED', voidReason: reason, voidedBy: user, voidedAt: new Date().toISOString() });
        
        // Return Stock
        for (const item of tx.items) {
            const currentProduct = await db.products.get(item.id);
            if (currentProduct) {
                await db.products.update(item.id, { stock: currentProduct.stock + item.quantity });
            }
        }

        // Revert Debt if Credit Sale
        if (tx.customer && tx.customer.id > 0) {
            const customer = await db.customers.get(tx.customer.id);
            if (customer) {
                const txRate = tx.exchangeRateSnapshot || 1;
                let debtDecreaseUsd = 0;
                
                tx.payments.forEach(p => {
                    if (p.type === 'CREDITO') {
                        debtDecreaseUsd += (p.amount / txRate);
                    }
                });

                if (debtDecreaseUsd > 0) {
                    const newDebt = Math.max(0, (customer.currentDebt || 0) - debtDecreaseUsd);
                    await db.customers.update(customer.id, { currentDebt: newDebt });
                }
            }
        }
        
        set(state => ({
            transactions: (state.transactions || []).map(t => t.id === id ? { ...t, status: 'VOIDED' } as Transaction : t),
            products: state.products.map(p => {
                const item = tx.items.find(i => i.id === p.id);
                return item ? { ...p, stock: p.stock + item.quantity } : p;
            }),
            customers: tx.customer ? state.customers.map(c => {
                if (c.id === tx.customer!.id) {
                    const txRate = tx.exchangeRateSnapshot || 1;
                    let debtDecreaseUsd = 0;
                    tx.payments.forEach(p => {
                        if (p.type === 'CREDITO') debtDecreaseUsd += (p.amount / txRate);
                    });
                    return {
                        ...c,
                        currentDebt: Math.max(0, (c.currentDebt || 0) - debtDecreaseUsd)
                    };
                }
                return c;
            }) : state.customers
        }));
        
        // Sync Immediate
        await CloudSyncService.addToQueue('VOID_SALE', { id, reason });
        get().startCloudSync();
    },
    incrementCorrelative: async (type) => {
        const settings = get().companySettings;
        if (!settings || !settings.id) return;
        const update = type === 'FACTURA' 
            ? { nextInvoiceNumber: (settings.nextInvoiceNumber || 1) + 1 }
            : { nextDeliveryNoteNumber: (settings.nextDeliveryNoteNumber || 1) + 1 };
        await db.settings.update(settings.id, update);
        set({ companySettings: { ...settings, ...update } });
    },
    openShift: async (bs, usd) => {
        set({ cashDrawer: { isOpen: true, shiftId: `SHIFT-${Date.now()}`, startTime: new Date().toISOString(), baseAmountBs: bs, baseAmountUsd: usd } });
    },
    closeShift: async () => {
        const drawer = get().cashDrawer;
        set({ cashDrawer: null });
        
        if (drawer) {
            // Sync Close Event
            const closeEvent = {
                shiftId: drawer.shiftId,
                endTime: new Date().toISOString(),
                closedBy: get().currentUser?.username || 'Sistema'
            };
            await CloudSyncService.addToQueue('SHIFT_CLOSE', closeEvent);
            get().startCloudSync();
        }
    },
    loadTransactionsByRange: async (start, end) => {
        let txs;
        if (start && end) {
            txs = await db.transactions.where('date').between(start, end).reverse().toArray();
        } else {
            txs = await db.transactions.orderBy('date').reverse().limit(500).toArray();
        }
        set({ transactions: txs });
    },
    clearTransactions: async () => {
        await db.transactions.clear();
        set({ transactions: [] });
    },
});
