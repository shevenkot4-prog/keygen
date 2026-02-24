
import { Transaction, CompanySettings } from '../types';

declare global {
    interface Window {
        electron?: {
            ipcRenderer: {
                // fix: Match global Window ipcRenderer type definition with optional 'data' in 'invoke' and missing 'on' method
                invoke: (channel: string, data?: any) => Promise<any>;
                on: (channel: string, listener: (...args: any[]) => void) => void;
            }
        }
    }
}

/**
 * Service to handle Venezuelan Fiscal Printers.
 * Requires an Electron backend with 'serialport' library installed.
 */
export const FiscalPrinterService = {
    
    /**
     * Sends a transaction to the fiscal printer.
     */
    printInvoice: async (tx: Transaction, settings: CompanySettings): Promise<{ success: boolean; message: string }> => {
        if (!window.electron) {
            return { success: false, message: "Modo Fiscal requiere App de Escritorio (Electron)" };
        }

        const fiscalConfig = settings.fiscalConfig;
        if (!fiscalConfig || !fiscalConfig.enabled) {
            return { success: false, message: "Impresora fiscal no configurada" };
        }

        try {
            // Transform transaction to Fiscal Command Object
            const payload = {
                brand: fiscalConfig.brand,
                port: fiscalConfig.port,
                baudRate: fiscalConfig.baudRate,
                command: 'PRINT_INVOICE',
                data: {
                    customer: {
                        name: tx.customer?.name || 'CLIENTE GENERAL',
                        rif: tx.customer?.docId || 'J-00000000-0',
                        address: tx.customer?.address || 'CIUDAD'
                    },
                    items: tx.items.map(item => ({
                        description: item.name.substring(0, 30), // Max chars restriction common in printers
                        quantity: item.quantity,
                        price: item.price * (tx.exchangeRateSnapshot || 1), // Always in Bs
                        taxRate: item.iva ? settings.ivaRate : 0 // 16% or 0% (Exento)
                    })),
                    payment: tx.payments.map(p => ({
                        type: p.type, // Backend maps this to printer codes (e.g., 01 Efectivo)
                        amount: p.amount
                    }))
                }
            };

            // Send to Main Process
            const result = await window.electron.ipcRenderer.invoke('fiscal-print', payload);
            
            if (result.success) {
                return { success: true, message: "Factura Fiscal impresa correctamente" };
            } else {
                return { success: false, message: result.error || "Error de comunicación fiscal" };
            }

        } catch (error: any) {
            console.error("Fiscal Print Error", error);
            return { success: false, message: error.message || "Error desconocido" };
        }
    },

    /**
     * Prints X Report (Partial Cut)
     */
    printReportX: async (settings: CompanySettings): Promise<{ success: boolean; message: string }> => {
        if (!window.electron) return { success: false, message: "Requiere App de Escritorio" };
        
        try {
            const result = await window.electron.ipcRenderer.invoke('fiscal-command', {
                brand: settings.fiscalConfig?.brand,
                port: settings.fiscalConfig?.port,
                baudRate: settings.fiscalConfig?.baudRate,
                command: 'REPORT_X'
            });
            return result.success ? { success: true, message: "Reporte X impreso" } : { success: false, message: result.error };
        } catch (e: any) {
            return { success: false, message: e.message };
        }
    },

    /**
     * Prints Z Report (Daily Closure)
     */
    printReportZ: async (settings: CompanySettings): Promise<{ success: boolean; message: string }> => {
        if (!window.electron) return { success: false, message: "Requiere App de Escritorio" };

        try {
            const result = await window.electron.ipcRenderer.invoke('fiscal-command', {
                brand: settings.fiscalConfig?.brand,
                port: settings.fiscalConfig?.port,
                baudRate: settings.fiscalConfig?.baudRate,
                command: 'REPORT_Z'
            });
            return result.success ? { success: true, message: "Reporte Z impreso" } : { success: false, message: result.error };
        } catch (e: any) {
            return { success: false, message: e.message };
        }
    }
};
