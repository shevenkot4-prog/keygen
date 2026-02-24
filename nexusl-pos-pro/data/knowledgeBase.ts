
import type { KnowledgeEntry } from '../types';

export const OFFLINE_KNOWLEDGE_BASE: KnowledgeEntry[] = [
    // --- AYUDA DE LA APP ---
    {
        keywords: ['anular', 'borrar', 'eliminar', 'factura', 'venta', 'ticket', 'cancelar'],
        answer: "Para anular una venta:\n1. Ve al módulo 'Historial' o 'Auditoría'.\n2. Busca la transacción en la lista o usa el buscador.\n3. Toca la transacción para ver el detalle.\n4. Presiona el botón 'Anular Operación' (requiere PIN de supervisor).",
        category: 'APP_HELP'
    },
    {
        keywords: ['cierre', 'caja', 'turno', 'cerrar', 'arqueo', 'cuadre'],
        answer: "Para cerrar caja:\n1. Ve al módulo 'Caja'.\n2. Abre el menú (botón superior izquierdo).\n3. Selecciona 'Cerrar Turno'.\n4. Cuenta el dinero físico e ingrésalo en la columna 'Declarado'.\n5. Si hay diferencia justifícala y confirma.",
        category: 'APP_HELP'
    },
    {
        keywords: ['inventario', 'stock', 'producto', 'crear', 'nuevo', 'precio'],
        answer: "Gestión de Inventario:\n- Crear: Ve a Inventario > Botón '+' (azul).\n- Editar: Toca cualquier producto en la lista.\n- Precios: Al editar, puedes fijar el costo y el sistema calculará el precio final según tus márgenes de ganancia.",
        category: 'APP_HELP'
    },
    {
        keywords: ['tasa', 'dolar', 'bcv', 'cambio', 'moneda'],
        answer: "La tasa de cambio se gestiona en la barra superior (ícono de lápiz) o en Configuración.\n- Online: Puedes sincronizarla automáticamente con el BCV.\n- Offline: Debes ingresarla manualmente.",
        category: 'APP_HELP'
    },
    {
        keywords: ['imprimir', 'recibo', 'ticket', 'pdf'],
        answer: "Para imprimir:\n1. Al finalizar una venta, verás el botón 'Imprimir Recibo'.\n2. Desde el Historial, abre una transacción y selecciona 'Imprimir'.\nEsto generará un PDF que puedes enviar a una impresora térmica Bluetooth o compartir.",
        category: 'APP_HELP'
    },
    {
        keywords: ['usuario', 'empleado', 'vendedor', 'permiso', 'rol'],
        answer: "Gestión de Usuarios:\nVe a Configuración > Accesos.\n- Puedes crear usuarios y asignarles Roles (Cajero, Admin, etc.).\n- Los Roles definen qué botones puede tocar cada usuario.",
        category: 'APP_HELP'
    },
    {
        keywords: ['cliente', 'fidelidad', 'puntos', 'crm'],
        answer: "El módulo de Clientes (CRM) permite:\n- Registrar datos de contacto.\n- Ver historial de compras y deuda.\n- Sistema de Puntos: Se suman automáticamente según el total de la venta (configurable en Ajustes).",
        category: 'APP_HELP'
    },

    // --- CONCEPTOS DE NEGOCIO ---
    {
        keywords: ['margen', 'ganancia', 'rentabilidad', 'calculo'],
        answer: "El margen de ganancia se calcula sobre el costo.\nFórmula: Precio = Costo * (1 + %Margen).\nEjemplo: Si algo cuesta 10 y quieres ganar el 30%, el precio será 13.",
        category: 'BUSINESS'
    },
    {
        keywords: ['iva', 'impuesto', 'tributo'],
        answer: "El IVA (Impuesto al Valor Agregado) se configura en Ajustes > Empresa. Actualmente el estándar en Venezuela es 16%. El sistema lo desglosa automáticamente en las facturas si el producto tiene marcado 'Aplica IVA'.",
        category: 'BUSINESS'
    },
    {
        keywords: ['marketing', 'vender', 'mas', 'estrategia'],
        answer: "Tips rápidos de venta:\n1. Usa el reporte 'Huesos' para detectar productos estancados y ponlos en oferta.\n2. Registra a los clientes para enviarles promociones.\n3. Mantén el inventario actualizado para no perder ventas por falta de stock.",
        category: 'BUSINESS'
    },

    // --- RESOLUCIÓN DE PROBLEMAS ---
    {
        keywords: ['lento', 'internet', 'conexion', 'offline'],
        answer: "NEXUS POS es 'Offline-First'. Puedes seguir vendiendo sin internet. Los datos se guardan en tu dispositivo. Cuando recuperes conexión, ciertas funciones como el Asistente IA (Gemini) volverán a estar completas.",
        category: 'TROUBLESHOOTING'
    },
    {
        keywords: ['olvide', 'pin', 'clave', 'contraseña'],
        answer: "Si un usuario olvidó su PIN, un Administrador debe ir a Configuración > Accesos > Usuarios, seleccionar al usuario y escribir un nuevo PIN. Si el Admin olvidó su PIN, se requiere un reseteo de base de datos o contactar soporte técnico.",
        category: 'TROUBLESHOOTING'
    }
];

export const findBestOfflineMatch = (query: string, dynamicKnowledge: KnowledgeEntry[] = []): string | null => {
    const tokens = query.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/\s+/);
    
    // Merge static and dynamic knowledge
    const allEntries = [...OFFLINE_KNOWLEDGE_BASE, ...dynamicKnowledge];
    
    let bestMatch: KnowledgeEntry | null = null;
    let maxScore = 0;

    allEntries.forEach(entry => {
        let score = 0;
        entry.keywords.forEach(keyword => {
            // Coincidencia exacta o parcial fuerte
            if (tokens.includes(keyword.toLowerCase()) || tokens.some(t => t.includes(keyword.toLowerCase()) && t.length > 3)) {
                score += 1;
            }
        });

        if (score > maxScore) {
            maxScore = score;
            bestMatch = entry;
        }
    });

    // Umbral mínimo de coincidencia (1 palabra clave fuerte o 2 débiles)
    if (maxScore > 0 && bestMatch) {
        return (bestMatch as KnowledgeEntry).answer;
    }
    
    return null;
};
