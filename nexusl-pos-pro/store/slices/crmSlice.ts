
import { StateCreator } from 'zustand';
import { StoreState, CrmSlice } from '../storeTypes';
import { db } from '../../db';
import { CloudSyncService } from '../../services/CloudSyncService';

export const createCrmSlice: StateCreator<StoreState, [], [], CrmSlice> = (set, get) => ({
    customers: [],
    suppliers: [],

    addCustomer: async (c) => { 
        const id = await db.customers.add(c);
        set(state => ({ customers: [...state.customers, { ...c, id: Number(id) }] }));
        
        // Sync
        await CloudSyncService.addToQueue('CUSTOMER_UPDATE', c);
        get().startCloudSync();
    },
    updateCustomer: async (c) => { 
        await db.customers.update(c.id, c);
        set(state => ({ customers: state.customers.map(cu => cu.id === c.id ? c : cu) }));
        
        // Sync
        await CloudSyncService.addToQueue('CUSTOMER_UPDATE', c);
        get().startCloudSync();
    },
    deleteCustomer: async (id) => { 
        await db.customers.delete(id);
        set(state => ({ customers: state.customers.filter(c => c.id !== id) }));
        // Could implement sync delete here
    },
    addSupplier: async (s) => { 
        const id = await db.suppliers.add(s);
        set(state => ({ suppliers: [...state.suppliers, { ...s, id: Number(id) }] }));
        
        // Sync
        await CloudSyncService.addToQueue('SUPPLIER_UPDATE', s);
        get().startCloudSync();
    },
    deleteSupplier: async (id) => { 
        await db.suppliers.delete(id);
        set(state => ({ suppliers: state.suppliers.filter(s => s.id !== id) }));
    },
    payCustomerDebt: async (customerId, amount, method, ref) => {
        const customer = await db.customers.get(customerId);
        if (customer) {
            const newDebt = Math.max(0, (customer.currentDebt || 0) - amount);
            await db.customers.update(customerId, { currentDebt: newDebt });
            
            // Sync Customer Update
            await CloudSyncService.addToQueue('CUSTOMER_UPDATE', { ...customer, currentDebt: newDebt });

            // Generate Payment Transaction
            const tx = {
                id: `PAY-${Date.now()}`,
                correlative: `CXC-${Date.now().toString().slice(-6)}`,
                date: new Date().toISOString(),
                customer,
                items: [{ id: 0, name: 'ABONO DEUDA', price: amount, quantity: 1, cost: 0, sku: 'CXC', stock: 9999, department: 'FINANZAS', iva: false, isOffer: false, priceWholesale: amount }],
                subtotal: amount, tax: 0, igtf: 0, discount: 0, total: amount,
                payments: [{ type: method, amount, reference: ref }],
                status: 'COMPLETED', type: 'FACTURA', exchangeRateSnapshot: get().exchangeRate,
                sellerId: get().currentUser?.id || 0, shiftId: get().cashDrawer?.shiftId || 'ADMIN'
            };
            
            await get().addTransaction(tx as any);
            const updatedCustomers = await db.customers.toArray();
            set({ customers: updatedCustomers });
            
            get().startCloudSync();
        }
    },
});
