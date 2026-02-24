
import { CompanySettings, Transaction, ParkedOrder } from '../types';
import { jsPDF } from 'jspdf';
import { FiscalPrinterService } from './fiscalPrinterService';

declare global {
    interface Window {
        electron?: {
            ipcRenderer: {
                // fix: Expand ipcRenderer definition to include missing 'on' method and optional 'data' in 'invoke'
                invoke: (channel: string, data?: any) => Promise<any>;
                on: (channel: string, listener: (...args: any[]) => void) => void;
            }
        };
        Capacitor?: any;
    }
}

export const PrinterService = {
    
    async printTransaction(tx: Transaction, settings: CompanySettings): Promise<boolean> {
        // 0. FISCAL CHECK
        if (settings.fiscalConfig?.enabled) {
            await FiscalPrinterService.printInvoice(tx, settings);
            return true;
        }

        // 1. ELECTRON / NATIVE COMMANDS
        if (window.electron) {
            const port = settings.printerName || 'COM1'; // Default or from settings
            
            // Print PDF via browser normally
            this.printWebPDF(tx, settings);

            // Trigger Hardware Actions via ESC/POS
            const isCash = tx.payments.some(p => p.type.includes('EFECTIVO'));
            if (isCash) {
                await window.electron.ipcRenderer.invoke('printer-escpos-command', { 
                    portPath: port, 
                    commandType: 'OPEN_DRAWER' 
                });
            }

            await window.electron.ipcRenderer.invoke('printer-escpos-command', { 
                portPath: port, 
                commandType: 'PARTIAL_CUT' 
            });

            return true;
        }

        return this.printWebPDF(tx, settings);
    },

    /**
     * Just opens the drawer on command (e.g. "Abrir Cajón" button)
     */
    async openDrawer(settings: CompanySettings) {
        if (window.electron) {
            await window.electron.ipcRenderer.invoke('printer-escpos-command', { 
                portPath: settings.printerName || 'COM1', 
                commandType: 'OPEN_DRAWER' 
            });
        }
    },

    printWebPDF(tx: Transaction, settings: CompanySettings): boolean {
        try {
            const estimatedHeight = 160 + (tx.items.length * 10);
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, estimatedHeight] });
            let y = 5;
            const width = 80;
            const centerX = width / 2;
            const margin = 3;
            const rightX = width - margin;

            const drawLine = (yPos: number) => {
                doc.setLineWidth(0.1);
                (doc as any).setLineDash([1, 1], 0);
                doc.line(margin, yPos, rightX, yPos);
                (doc as any).setLineDash([], 0);
                return yPos + 4;
            };

            const centerText = (text: string, yPos: number, size = 9, isBold = false) => {
                doc.setFont("helvetica", isBold ? "bold" : "normal");
                doc.setFontSize(size);
                doc.text(text, centerX, yPos, { align: 'center' });
                return yPos + (size / 2) + 1;
            };

            const leftRightText = (left: string, right: string, yPos: number, size = 8, isBold = false) => {
                doc.setFont("helvetica", isBold ? "bold" : "normal");
                doc.setFontSize(size);
                doc.text(left, margin, yPos);
                doc.text(right, rightX, yPos, { align: 'right' });
                return yPos + 4;
            };

            if (settings.logo) {
                try {
                    doc.addImage(settings.logo, 'JPEG', centerX - 12.5, y, 25, 25);
                    y += 27;
                } catch (e) {}
            }

            y = centerText((settings.name || "NEXUS POS").toUpperCase(), y, 12, true);
            y = centerText(settings.address || "", y, 8);
            y = centerText(`RIF: ${settings.rif || ""}`, y, 8);
            y = drawLine(y + 2);
            
            y = leftRightText(`Factura: ${tx.correlative}`, `${new Date(tx.date).toLocaleDateString()}`, y, 9, true);
            y = drawLine(y);

            doc.setFontSize(7);
            doc.text("CANT  DESCRIPCION", margin, y);
            doc.text("TOTAL", rightX, y, {align: 'right'});
            y += 4;
            
            tx.items.forEach(item => {
                const itemTotal = (item.appliedPrice || item.price) * tx.exchangeRateSnapshot * item.quantity;
                const splitTitle = doc.splitTextToSize(item.name.toUpperCase(), 45);
                doc.text(item.quantity.toString(), margin, y);
                doc.text(splitTitle, margin + 8, y);
                doc.text(itemTotal.toFixed(2), rightX, y, {align: 'right'});
                y += (splitTitle.length * 4) + 1;
            });

            y = drawLine(y);
            doc.setFontSize(14); doc.setFont("helvetica", "bold");
            y = leftRightText("TOTAL:", `Bs. ${tx.total.toLocaleString('es-VE')}`, y, 14, true);
            
            y += 5;
            centerText(settings.slogan || "¡Gracias por su compra!", y, 9, true);

            doc.autoPrint();
            window.open(doc.output('bloburl'), '_blank');
            return true;
        } catch (e) {
            return false;
        }
    },

    async printKitchenTicket(order: ParkedOrder): Promise<boolean> {
        return true;
    }
};
