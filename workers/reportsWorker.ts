
import { calculateReportData } from '../utils/reportHelpers';

self.onmessage = (e: MessageEvent) => {
    try {
        const result = calculateReportData(e.data);
        self.postMessage(result);
    } catch (error) {
        console.error("Worker error:", error);
        self.postMessage({ error: 'Calculation failed' });
    }
};
