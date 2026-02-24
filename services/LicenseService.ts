
import type { LicensePlan, ViewName } from '../types';
import CryptoJS from 'crypto-js';

// SECRETO MAESTRO (En un entorno real esto iría en el backend, pero para esta versión local lo usamos para firmar/validar)
const MASTER_SECRET = "NEXUS_ULTRA_SECRET_KEY_2024_@ANDROID_PRO";

const MODULE_ACCESS: Record<LicensePlan, ViewName[]> = {
    DEMO: ['dashboard', 'pos', 'inventory', 'contacts', 'settings', 'catalog', 'help', 'assistant'], 
    SILVER: ['dashboard', 'pos', 'inventory', 'contacts', 'settings', 'catalog', 'help', 'history', 'reports', 'assistant'],
    GOLD: ['dashboard', 'pos', 'inventory', 'contacts', 'settings', 'catalog', 'help', 'history', 'reports', 'expenses', 'movements', 'receivables', 'team', 'waiter', 'assistant'],
    DIAMOND: ['dashboard', 'pos', 'inventory', 'contacts', 'settings', 'catalog', 'help', 'history', 'reports', 'expenses', 'movements', 'receivables', 'team', 'waiter', 'accounting', 'payroll', 'purchases', 'assistant', 'owner']
};

export const LicenseService = {
    /**
     * Genera una llave de licencia firmada criptográficamente.
     */
    generateLicenseKey: (rif: string, deviceId: string, durationDays: number = 365, plan: LicensePlan = 'SILVER'): string => {
        const expiryDate = new Date();
        expiryDate.setDate(expiryDate.getDate() + durationDays);
        const expiryHex = Math.floor(expiryDate.getTime() / 1000).toString(16);
        
        const planCode = plan === 'GOLD' ? 'GD' : plan === 'DIAMOND' ? 'DM' : 'SL';
        const rifBase64 = btoa(rif).replace(/=/g, '');
        
        // Creamos la firma basada en los datos y el secreto maestro
        const payload = `${rif}|${deviceId}|${planCode}|${expiryHex}`;
        const signature = CryptoJS.HmacSHA256(payload, MASTER_SECRET).toString(CryptoJS.enc.Base64url);
        
        // Formato: NEX-[RIF_B64]-[PLAN]-[FIRMA]-[EXP_HEX]
        return `NEX-${rifBase64}-${planCode}-${signature}-${expiryHex}`;
    },

    /**
     * Valida la llave de licencia.
     */
    validateLicenseKey: async (key: string, systemRif: string, currentDeviceId: string): Promise<{ valid: boolean; plan: LicensePlan; message?: string }> => {
        if (!key || !key.startsWith('NEX-')) {
            return { valid: false, plan: 'DEMO', message: "Formato inválido" };
        }

        const parts = key.split('-');
        if (parts.length !== 5) return { valid: false, plan: 'DEMO', message: "Estructura corrupta" };

        const [, rifBase64, planCode, signature, expiryHex] = parts;

        try {
            // 1. Reconstruir RIF
            let paddedBase64 = rifBase64;
            while (paddedBase64.length % 4) paddedBase64 += '=';
            const keyRif = atob(paddedBase64);

            // 2. Validar que la firma coincida
            const payload = `${keyRif}|${currentDeviceId}|${planCode}|${expiryHex}`;
            const expectedSignature = CryptoJS.HmacSHA256(payload, MASTER_SECRET).toString(CryptoJS.enc.Base64url);

            if (signature !== expectedSignature) {
                return { valid: false, plan: 'DEMO', message: "Licencia no válida para este dispositivo" };
            }

            // 3. Validar Expiración
            const exp = new Date(parseInt(expiryHex, 16) * 1000);
            if (new Date() > exp) {
                return { valid: false, plan: 'DEMO', message: "Licencia expirada" };
            }

            let plan: LicensePlan = 'SILVER';
            if (planCode === 'GD') plan = 'GOLD';
            if (planCode === 'DM') plan = 'DIAMOND';

            return { valid: true, plan };
        } catch (e) {
            return { valid: false, plan: 'DEMO', message: "Error de validación" };
        }
    },

    canAccessModule: (view: ViewName, plan: LicensePlan = 'DEMO'): boolean => {
        const allowedModules = MODULE_ACCESS[plan] || MODULE_ACCESS['DEMO'];
        return allowedModules.includes(view);
    },

    activateLicenseWithCloud: async (key: string, rif: string, deviceId: string): Promise<any> => {
        const validation = await LicenseService.validateLicenseKey(key, rif, deviceId);
        if (!validation.valid) return { success: false, message: validation.message };

        const parts = key.split('-');
        const expiryHex = parts[4];
        
        const payloadData = {
            rif, dev: deviceId, key, plan: validation.plan,
            exp: parseInt(expiryHex, 16)
        };
        const token = btoa(JSON.stringify(payloadData));

        return { success: true, token, plan: validation.plan };
    },

    verifyLicenseToken: async (token: string | null, currentRif: string, currentDeviceId: string): Promise<{ valid: boolean; daysRemaining: number; plan: LicensePlan }> => {
        if (!token) return { valid: false, daysRemaining: 0, plan: 'DEMO' };
        try {
            const data = JSON.parse(atob(token));
            const check = await LicenseService.validateLicenseKey(data.key, currentRif, currentDeviceId);
            if (!check.valid) return { valid: false, daysRemaining: 0, plan: 'DEMO' };

            const daysLeft = Math.ceil((data.exp - (Date.now() / 1000)) / 86400);
            return { valid: true, daysRemaining: daysLeft, plan: data.plan };
        } catch (e) {
            return { valid: false, daysRemaining: 0, plan: 'DEMO' };
        }
    }
};