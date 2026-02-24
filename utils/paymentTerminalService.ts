
import { TerminalConfig } from '../types';

export const PaymentTerminalService = {
    /**
     * Sends a charge request to the physical terminal.
     * @param amount The total in local currency (Bs)
     * @param config Terminal configuration from settings
     * @param reference Optional internal reference
     */
    async initiateCharge(amount: number, config: TerminalConfig, reference: string): Promise<{ success: boolean; bankReference?: string; error?: string }> {
        if (!window.electron) {
            // Simulated delay for non-electron environments (Web demo)
            return new Promise(resolve => {
                setTimeout(() => {
                    resolve({ 
                        success: true, 
                        bankReference: `SIM-${Math.floor(Math.random() * 1000000)}` 
                    });
                }, 3000);
            });
        }

        try {
            const result = await window.electron.ipcRenderer.invoke('terminal-transaction', {
                config,
                amount,
                reference
            });
            return {
                success: result.success,
                bankReference: result.reference,
                error: result.error
            };
        } catch (e: any) {
            return { success: false, error: e.message };
        }
    }
};
