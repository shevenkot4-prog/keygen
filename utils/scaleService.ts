
/**
 * Service to interact with weight scales connected via Serial/USB
 */
export const ScaleService = {
    
    /**
     * Requests the current stable weight from the scale.
     * @param port The serial port (e.g., COM3, /dev/ttyUSB0)
     */
    async readWeight(port: string = 'COM3'): Promise<{ success: boolean; weight: number; error?: string }> {
        if (!window.electron) {
            // Mock for browser/mobile demo
            return new Promise(resolve => {
                setTimeout(() => resolve({ 
                    success: true, 
                    weight: parseFloat((Math.random() * 1.5).toFixed(3)) 
                }), 800);
            });
        }

        try {
            const result = await window.electron.ipcRenderer.invoke('scale-get-weight', { 
                portPath: port,
                baudRate: 9600 // Default common
            });
            return result;
        } catch (e: any) {
            return { success: false, weight: 0, error: e.message };
        }
    }
};
