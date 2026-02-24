
const STORAGE_KEY_LAST_TIME = 'nexus_secure_last_known_ts';
const STORAGE_KEY_OFFSET = 'nexus_secure_time_offset';

/**
 * TimeKeeper: Sistema de alta seguridad para gestión del tiempo.
 * Previene:
 * 1. Cambios de hora del sistema mientras la app corre (usando performance.now).
 * 2. Retroceso de reloj al reiniciar (usando localStorage persistente).
 */
class TimeKeeper {
    private static instance: TimeKeeper;
    private serverOffset: number = 0;
    private bootTime: number;
    private performanceStart: number;

    private constructor() {
        // Inicializamos basándonos en datos guardados si existen
        const savedOffset = localStorage.getItem(STORAGE_KEY_OFFSET);
        this.serverOffset = savedOffset ? parseInt(savedOffset, 10) : 0;
        
        // Puntos de anclaje para reloj monótono
        this.bootTime = Date.now();
        this.performanceStart = performance.now();
    }

    public static getInstance(): TimeKeeper {
        if (!TimeKeeper.instance) {
            TimeKeeper.instance = new TimeKeeper();
        }
        return TimeKeeper.instance;
    }

    /**
     * Sincroniza con el servidor y guarda el offset de forma persistente.
     * @param serverTimestamp Tiempo UTC recibido del servidor
     */
    public sync(serverTimestamp: number) {
        const deviceTime = Date.now();
        // Calculamos la diferencia real
        this.serverOffset = serverTimestamp - deviceTime;
        
        // Reiniciamos los anclajes para alinearlos con la nueva verdad
        this.bootTime = deviceTime;
        this.performanceStart = performance.now();

        // Persistimos el offset para futuros arranques offline
        localStorage.setItem(STORAGE_KEY_OFFSET, this.serverOffset.toString());
        
        // Guardamos inmediatamente el tiempo actual como "seguro"
        this.updateLastKnownTime();
    }

    /**
     * Obtiene la fecha actual más confiable posible.
     * Usa performance.now() para calcular el delta desde el inicio, 
     * lo cual es inmune a cambios de hora del sistema operativo durante la sesión.
     */
    public getNow(): Date {
        const elapsedSinceBoot = performance.now() - this.performanceStart;
        const trustedTimeMs = this.bootTime + elapsedSinceBoot + this.serverOffset;
        
        // Actualizamos el rastro de auditoría periódicamente
        // No lo hacemos en cada llamada para rendimiento, pero sí en operaciones críticas
        return new Date(trustedTimeMs);
    }

    /**
     * Verifica si el usuario retrasó el reloj del dispositivo (Ataque de "Viaje en el Tiempo").
     * @returns { isValid: boolean, diff: number }
     */
    public validateIntegrity(): { isValid: boolean; message?: string } {
        const currentTrusted = this.getNow().getTime();
        const lastKnownStr = localStorage.getItem(STORAGE_KEY_LAST_TIME);
        
        if (lastKnownStr) {
            const lastKnown = parseInt(lastKnownStr, 10);
            
            // Tolerancia de 5 minutos por reinicios lentos o relojes desajustados levemente
            // Si el tiempo actual es SIGNIFICATIVAMENTE menor al último guardado, es fraude.
            if (currentTrusted < (lastKnown - 300000)) { 
                return { 
                    isValid: false, 
                    message: `Error de Cronología: El reloj del sistema ha sido retrasado. Último registro: ${new Date(lastKnown).toLocaleString()}, Tiempo actual detectado: ${new Date(currentTrusted).toLocaleString()}` 
                };
            }
        }

        // Si pasa la validación, actualizamos el último conocido
        this.updateLastKnownTime();
        return { isValid: true };
    }

    public updateLastKnownTime() {
        const now = this.getNow().getTime();
        const lastKnownStr = localStorage.getItem(STORAGE_KEY_LAST_TIME);
        const lastKnown = lastKnownStr ? parseInt(lastKnownStr, 10) : 0;

        // Solo actualizamos si el nuevo tiempo es mayor (el tiempo solo avanza hacia adelante)
        if (now > lastKnown) {
            localStorage.setItem(STORAGE_KEY_LAST_TIME, now.toString());
        }
    }
    
    public getOffset(): number {
        return this.serverOffset;
    }
}

export const timeKeeper = TimeKeeper.getInstance();

/**
 * Returns the current trusted date/time.
 */
export const getTrustedDate = (): Date => {
    // Verificación pasiva de integridad en cada llamada crítica
    timeKeeper.updateLastKnownTime();
    return timeKeeper.getNow();
};

/**
 * Returns the current trusted timestamp in ISO format.
 */
export const getTrustedISO = (): string => {
    return getTrustedDate().toISOString();
};

export const syncTimeKeeper = (serverTs: number) => {
    timeKeeper.sync(serverTs);
};

export const validateTimeIntegrity = () => {
    return timeKeeper.validateIntegrity();
};
