
import { StateCreator } from 'zustand';
import { StoreState, InventorySlice } from '../storeTypes';
import { db } from '../../db';
import { CloudSyncService } from '../../services/CloudSyncService';

export const createInventorySlice: StateCreator<StoreState, [], [], InventorySlice> = (set, get) => ({
    products: [],
    stockMovements: [],

    addProduct: async (product) => {
        const id = await db.products.add(product);
        get().logAudit(
            'Producto Creado',
            `Producto: ${product.name} [SKU: ${product.sku}] - Stock Inicial: ${product.stock}`,
            'CREATE',
            product.id.toString()
        );
        set(state => ({ products: [...state.products, { ...product, id: Number(id) }] }));
        
        // Sync Immediate
        await CloudSyncService.addToQueue('PRODUCT_UPDATE', product);
        get().startCloudSync();
    },
    updateProduct: async (product) => {
        const prev = get().products.find(p => p.id === product.id);
        await db.products.update(product.id, product);
        
        get().logAudit(
            'Producto Modificado',
            `Producto: ${product.name} [SKU: ${product.sku}]. Precio anterior: $${prev?.price} -> Nuevo: $${product.price}`,
            'UPDATE',
            product.id.toString()
        );

        set(state => ({ products: state.products.map(p => p.id === product.id ? product : p) }));
        
        // Sync Immediate
        await CloudSyncService.addToQueue('PRODUCT_UPDATE', product);
        get().startCloudSync();
    },
    deleteProduct: async (id) => {
        const product = get().products.find(p => p.id === id);
        await db.products.delete(id);
        get().logAudit(
            'Producto Eliminado',
            `Se eliminó permanentemente el producto: ${product?.name || id}`,
            'DELETE'
        );
        set(state => ({ products: state.products.filter(p => p.id !== id) }));
        // Note: Deletions currently don't have a specific SyncType in the backend definition provided,
        // but could be added as PRODUCT_UPDATE with active:false in the future.
    },
    addStockMovement: async (mov) => {
        const id = await db.movements.add(mov);
        get().logAudit(
            'Ajuste de Stock',
            `${mov.type}: ${mov.concept} - ${mov.totalItems} unidades afectadas.`,
            'INVENTORY_UPDATE'
        );
        // Update stock for each item
        for (const item of mov.items) {
            const product = get().products.find(p => p.id === item.productId);
            if (product) {
                const newStock = mov.type === 'CARGO' ? product.stock + item.quantity : product.stock - item.quantity;
                await db.products.update(product.id, { stock: newStock });
            }
        }
        set(state => ({ 
            stockMovements: [...state.stockMovements, { ...mov, id: Number(id) }],
            products: state.products.map(p => {
                const item = mov.items.find(i => i.productId === p.id);
                if (item) {
                    const newStock = mov.type === 'CARGO' ? p.stock + item.quantity : p.stock - item.quantity;
                    return { ...p, stock: newStock };
                }
                return p;
            })
        }));
        
        // Sync Stock Movement
        await CloudSyncService.addToQueue('STOCK_MOVEMENT', mov);
        get().startCloudSync();
    },
    loadStockMovements: async () => {
        const movements = await db.movements.orderBy('date').reverse().limit(100).toArray();
        set({ stockMovements: movements });
    },
    clearProductsAndStock: async () => {
        await db.products.clear();
        await db.transactions.clear();
        get().logAudit('Reset de Fábrica', 'Se eliminó TODA la base de datos de productos y ventas.', 'SYSTEM');
        set({ products: [], transactions: [] });
    },
});
