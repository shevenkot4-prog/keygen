
import { Product, Transaction, ApiConfig, SyncQueueItem, SyncOperationType } from '../types';
import { db } from '../db';

interface SyncResult {
    success: boolean;
    queueProcessed: number;
    ordersDownloaded: number;
    message: string;
    newTransactions?: Transaction[];
}

export const CloudSyncService = {
    /**
     * Obtains the stored JWT token.
     */
    getToken: () => localStorage.getItem('nexus_server_token'),

    /**
     * Registers an operation in the local sync queue.
     */
    addToQueue: async (type: SyncOperationType, payload: any) => {
        try {
            if (!db.syncQueue) return;

            await db.syncQueue.add({
                type,
                payload,
                createdAt: new Date().toISOString(),
                retryCount: 0,
                status: 'PENDING'
            });
        } catch (e) {
            console.error("Failed to add to sync queue", e);
        }
    },

    /**
     * Authenticates with the central server and stores the token.
     */
    login: async (config: ApiConfig, pin: string): Promise<boolean> => {
        if (!config.baseUrl) return false;
        try {
            const response = await fetch(`${config.baseUrl}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: 'admin', pin })
            });

            if (!response.ok) return false;
            const data = await response.json();
            if (data.token) {
                localStorage.setItem('nexus_server_token', data.token);
                return true;
            }
            return false;
        } catch (e) {
            return false;
        }
    },

    /**
     * Processes pending items in the queue FIFO.
     */
    processQueue: async (config: ApiConfig): Promise<number> => {
        if (!config.enabled || !config.baseUrl) return 0;
        const token = CloudSyncService.getToken();
        if (!token) return 0;

        const pendingItems = await db.syncQueue
            .where('status').equals('PENDING')
            .sortBy('createdAt');

        if (pendingItems.length === 0) return 0;

        let processedCount = 0;
        const deviceId = localStorage.getItem('nexus_device_id') || 'Unknown';

        for (const item of pendingItems) {
            try {
                await db.syncQueue.update(item.id!, { status: 'PROCESSING' });

                const response = await fetch(`${config.baseUrl}/api/sync/event`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`,
                        'x-device-id': deviceId
                    },
                    body: JSON.stringify({
                        type: item.type,
                        payload: item.payload,
                        timestamp: item.createdAt
                    })
                });

                if (response.ok) {
                    await db.syncQueue.delete(item.id!);
                    processedCount++;
                } else if (response.status === 403 || response.status === 401) {
                    console.warn("[Sync] Auth Error. Requires re-login.");
                    await db.syncQueue.update(item.id!, { status: 'PENDING' });
                    break; 
                } else {
                    const retry = item.retryCount + 1;
                    await db.syncQueue.update(item.id!, { 
                        status: retry > 10 ? 'FAILED' : 'PENDING', 
                        retryCount: retry 
                    });
                    break; 
                }
            } catch (e) {
                await db.syncQueue.update(item.id!, { status: 'PENDING' });
                break;
            }
        }
        return processedCount;
    },

    /**
     * Pulls inventory updates from the cloud.
     */
    pullInventory: async (config: ApiConfig, localProducts: Product[]): Promise<boolean> => {
        const token = CloudSyncService.getToken();
        if (!config.enabled || !config.baseUrl || !token) return false;

        try {
            const response = await fetch(`${config.baseUrl}/api/sync/products/pull`, {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (!response.ok) return false;
            const data = await response.json();
            // serverProducts is any[] to handle server property mismatch (snake_case from server vs camelCase in interface)
            const serverProducts: any[] = data.products || [];

            let updates = 0;
            await (db as any).transaction('rw', db.products, async () => {
                for (const sProd of serverProducts) {
                    const local = localProducts.find(p => p.id === sProd.id);
                    // Map server snake_case updated_at to local updatedAt if necessary
                    const serverUpdatedAt = sProd.updatedAt || sProd.updated_at;
                    if (!local || new Date(serverUpdatedAt || 0).getTime() > new Date(local.updatedAt || 0).getTime()) {
                        await db.products.put({ ...local, ...sProd, updatedAt: serverUpdatedAt });
                        updates++;
                    }
                }
            });
            return updates > 0;
        } catch (e) {
            return false;
        }
    },

    /**
     * Pulls pending orders.
     */
    pullOrders: async (config: ApiConfig): Promise<Transaction[]> => {
        const token = CloudSyncService.getToken();
        if (!config.enabled || !config.baseUrl || !token) return [];

        try {
            const response = await fetch(`${config.baseUrl}/api/sync/orders`, {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) return [];
            const data = await response.json();
            return data.orders || [];
        } catch (e) {
            return [];
        }
    },

    /**
     * Orchestrates the sync process.
     */
    sync: async (config: ApiConfig, products: Product[]): Promise<SyncResult> => {
        if (!config.enabled || !config.baseUrl) {
             return { success: false, queueProcessed: 0, ordersDownloaded: 0, message: 'Sync deshabilitado' };
        }

        try {
            const processed = await CloudSyncService.processQueue(config);
            await CloudSyncService.pullInventory(config, products);
            const newOrders = await CloudSyncService.pullOrders(config);
            
            return {
                success: true,
                queueProcessed: processed,
                ordersDownloaded: newOrders.length,
                newTransactions: newOrders,
                message: "Sincronización completada"
            };
        } catch (e: any) {
            return { success: false, queueProcessed: 0, ordersDownloaded: 0, message: e.message };
        }
    }
};
