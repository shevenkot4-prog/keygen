
import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useStore } from '../store';
import type { LicensePlan } from '../types';

const HelpModule: React.FC = () => {
    const { licenseStatus, daysRemaining, deviceFingerprint, companySettings } = useStore();
    const [activeSection, setActiveSection] = React.useState<'MODES' | 'START' | 'POS' | 'INVENTORY' | 'ADMIN'>('MODES');

    const effectivePlan: LicensePlan = licenseStatus === 'ACTIVE' ? companySettings?.licensePlan || 'SILVER' : 'DEMO';
    
    const planDisplay = useMemo(() => {
        if (effectivePlan === 'SILVER') return 'PLATA';
        if (effectivePlan === 'GOLD') return 'ORO';
        if (effectivePlan === 'DIAMOND') return 'DIAMANTE';
        return 'DEMO';
    }, [effectivePlan]);

    const renderContent = () => {
        switch (activeSection) {
            case 'MODES':
                return (
                    <div className="space-y-6">
                        <div className="bg-indigo-50 dark:bg-indigo-900/20 p-6 rounded-3xl border border-indigo-100 dark:border-indigo-800">
                            <h3 className="text-xl font-black text-indigo-800 dark:text-indigo-300 uppercase mb-4">
                                Estado: {licenseStatus === 'ACTIVE' ? `PLAN ${planDisplay} 🌟` : 'MODO DEMO ⏳'}
                            </h3>
                            <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
                                NEXUS POS opera según el plan de licencia activado.
                            </p>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className={`p-4 rounded-2xl border-2 ${licenseStatus !== 'ACTIVE' ? 'bg-white dark:bg-slate-800 border-indigo-500 shadow-lg' : 'bg-gray-50 dark:bg-slate-900 border-transparent opacity-60'}`}>
                                    <h4 className="font-bold text-slate-800 dark:text-white mb-2">1. Modo Demo (Prueba)</h4>
                                    <ul className="text-xs space-y-2 text-gray-500 dark:text-gray-400 list-disc pl-4">
                                        <li>Duración limitada de 30 días.</li>
                                        <li>Marca de agua en pantalla.</li>
                                        <li>Límite de 50 transacciones.</li>
                                        <li>Ideal para capacitación y pruebas.</li>
                                    </ul>
                                    {licenseStatus !== 'ACTIVE' && (
                                        <p className="mt-3 text-xs font-black text-indigo-600">Tiempo restante: {daysRemaining} días</p>
                                    )}
                                </div>

                                <div className={`p-4 rounded-2xl border-2 ${licenseStatus === 'ACTIVE' ? 'bg-white dark:bg-slate-800 border-emerald-500 shadow-lg' : 'bg-gray-50 dark:bg-slate-900 border-transparent opacity-60'}`}>
                                    <h4 className="font-bold text-slate-800 dark:text-white mb-2">2. Modo Oficial (Pro)</h4>
                                    <ul className="text-xs space-y-2 text-gray-500 dark:text-gray-400 list-disc pl-4">
                                        <li>Uso ilimitado según Plan {planDisplay}.</li>
                                        <li>Sin marcas de agua.</li>
                                        <li>Soporte técnico prioritario.</li>
                                        <li>Acceso a módulos exclusivos del plan.</li>
                                    </ul>
                                    {licenseStatus === 'ACTIVE' && (
                                        <div className="mt-3 flex items-center gap-2 text-emerald-600">
                                            <span className="material-icons text-sm">verified</span>
                                            <span className="text-xs font-black">Licencia Activa ({planDisplay})</span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="mt-6 bg-white dark:bg-slate-800 p-4 rounded-xl">
                                <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">¿Cómo activar?</p>
                                <ol className="text-xs text-gray-600 dark:text-gray-300 list-decimal pl-4 space-y-1">
                                    <li>Vaya a <b>Ajustes</b> &gt; <b>Licencia</b>.</li>
                                    <li>Copie su ID de Dispositivo: <code className="bg-gray-100 dark:bg-slate-900 px-1 rounded font-mono">{deviceFingerprint}</code></li>
                                    <li>Envíelo a su proveedor para recibir su Clave de Activación.</li>
                                    <li>Pegue la clave en el campo correspondiente.</li>
                                </ol>
                            </div>
                        </div>
                    </div>
                );
            case 'START':
                return (
                    <div className="space-y-4">
                        <h3 className="text-lg font-bold text-slate-800 dark:text-white">Primeros Pasos</h3>
                        
                        <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-gray-100 dark:border-slate-700">
                            <h4 className="font-bold text-sm text-indigo-600 mb-2">1. Configuración Inicial</h4>
                            <p className="text-xs text-gray-500 mb-2">Antes de empezar a vender, asegúrese de configurar los datos de su empresa.</p>
                            <div className="text-xs bg-gray-50 dark:bg-slate-900 p-2 rounded text-gray-600 dark:text-gray-400">
                                Ruta: <span className="font-bold">Ajustes &gt; Empresa</span>. Ingrese Nombre, RIF y Dirección para que aparezcan en los recibos.
                            </div>
                        </div>

                        <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-gray-100 dark:border-slate-700">
                            <h4 className="font-bold text-sm text-indigo-600 mb-2">2. Crear Usuarios</h4>
                            <p className="text-xs text-gray-500 mb-2">Por seguridad, cada empleado debe tener su propio PIN.</p>
                            <div className="text-xs bg-gray-50 dark:bg-slate-900 p-2 rounded text-gray-600 dark:text-gray-400">
                                Ruta: <span className="font-bold">Ajustes &gt; Accesos</span>. Use el botón "+" para agregar cajeros o supervisores.
                            </div>
                        </div>

                        <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-gray-100 dark:border-slate-700">
                            <h4 className="font-bold text-sm text-indigo-600 mb-2">3. Tasa de Cambio</h4>
                            <p className="text-xs text-gray-500 mb-2">Si opera en multimoneda (Bs/USD), mantenga la tasa al día.</p>
                            <div className="text-xs bg-gray-50 dark:bg-slate-900 p-2 rounded text-gray-600 dark:text-gray-400">
                                Toque el indicador de <b>Tasa BCV</b> en la barra superior para actualizarla manual o automáticamente.
                            </div>
                        </div>
                    </div>
                );
            case 'POS':
                return (
                    <div className="space-y-4">
                        <h3 className="text-lg font-bold text-slate-800 dark:text-white">Punto de Venta (Caja)</h3>
                        
                        <div className="flex gap-4 items-start">
                            <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 font-bold">1</div>
                            <div>
                                <h4 className="font-bold text-sm dark:text-white">Apertura de Turno</h4>
                                <p className="text-xs text-gray-500">Al entrar al módulo de Caja, si el turno está cerrado, se le pedirá ingresar el "Fondo de Caja" (dinero inicial en efectivo).</p>
                            </div>
                        </div>

                        <div className="flex gap-4 items-start">
                            <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 font-bold">2</div>
                            <div>
                                <h4 className="font-bold text-sm dark:text-white">Agregar Productos</h4>
                                <p className="text-xs text-gray-500">Use el buscador, el lector de código de barras (botón cámara) o toque los productos en la cuadrícula.</p>
                            </div>
                        </div>

                        <div className="flex gap-4 items-start">
                            <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 font-bold">3</div>
                            <div>
                                <h4 className="font-bold text-sm dark:text-white">Procesar Pago</h4>
                                <p className="text-xs text-gray-500">Toque "Cobrar". Puede combinar métodos de pago (Ej: $10 en Efectivo y el resto en Punto de Venta). El sistema calcula el cambio automáticamente.</p>
                            </div>
                        </div>
                    </div>
                );
            case 'INVENTORY':
                return (
                    <div className="space-y-4">
                        <h3 className="text-lg font-bold text-slate-800 dark:text-white">Inventario</h3>
                        <p className="text-xs text-gray-500">Gestione sus productos, precios y existencias.</p>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-100 dark:border-slate-700">
                                <span className="material-icons text-emerald-500 mb-1">add_box</span>
                                <h4 className="font-bold text-xs dark:text-white">Crear</h4>
                                <p className="text-[10px] text-gray-400">Botón "+" azul. Defina costo, margen y precios.</p>
                            </div>
                            <div className="bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-100 dark:border-slate-700">
                                <span className="material-icons text-blue-500 mb-1">edit</span>
                                <h4 className="font-bold text-xs dark:text-white">Editar</h4>
                                <p className="text-[10px] text-gray-400">Toque cualquier producto para modificarlo.</p>
                            </div>
                            <div className="bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-100 dark:border-slate-700">
                                <span className="material-icons text-orange-500 mb-1">local_shipping</span>
                                <h4 className="font-bold text-xs dark:text-white">Movimientos</h4>
                                <p className="text-[10px] text-gray-400">Módulo "Movim." para cargos/descargos masivos.</p>
                            </div>
                            <div className="bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-100 dark:border-slate-700">
                                <span className="material-icons text-purple-500 mb-1">upload_file</span>
                                <h4 className="font-bold text-xs dark:text-white">Excel</h4>
                                <p className="text-[10px] text-gray-400">Importe su inventario desde un archivo .xlsx</p>
                            </div>
                        </div>
                    </div>
                );
            case 'ADMIN':
                return (
                    <div className="space-y-4">
                        <h3 className="text-lg font-bold text-slate-800 dark:text-white">Administración Avanzada</h3>
                        
                        <details className="bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-100 dark:border-slate-700">
                            <summary className="font-bold text-sm cursor-pointer dark:text-white">Reportes y Cierre</summary>
                            <p className="text-xs text-gray-500 mt-2 pl-4">
                                El módulo de Reportes le permite ver ventas diarias, mensuales y por vendedor. Puede exportar todo a PDF.
                            </p>
                        </details>

                        <details className="bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-100 dark:border-slate-700">
                            <summary className="font-bold text-sm cursor-pointer dark:text-white">Contabilidad</summary>
                            <p className="text-xs text-gray-500 mt-2 pl-4">
                                Genere asientos contables automáticos, gestione activos fijos y emita comprobantes de retención de IVA.
                            </p>
                        </details>

                        <details className="bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-100 dark:border-slate-700">
                            <summary className="font-bold text-sm cursor-pointer dark:text-white">Respaldos</summary>
                            <p className="text-xs text-gray-500 mt-2 pl-4">
                                Use la opción de "Respaldo" en el menú de acciones rápidas para descargar una copia de seguridad de su base de datos.
                            </p>
                        </details>
                    </div>
                );
        }
    };

    return (
        <div className="h-full flex flex-col bg-gray-50/50 dark:bg-slate-900 pb-20 overflow-hidden">
            <div className="px-4 pt-4 pb-2 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md sticky top-0 z-10 border-b border-gray-100">
                <h2 className="text-2xl font-bold text-gray-800 dark:text-white">Centro de Ayuda</h2>
                <div className="flex bg-white dark:bg-slate-800 p-1 rounded-xl shadow-sm border border-gray-200 overflow-x-auto no-scrollbar gap-1 mt-4">
                    {[
                        { id: 'MODES', label: 'Licencia', icon: 'verified' },
                        { id: 'START', label: 'Inicio', icon: 'start' },
                        { id: 'POS', label: 'Caja', icon: 'point_of_sale' },
                        { id: 'INVENTORY', label: 'Stock', icon: 'inventory_2' },
                        { id: 'ADMIN', label: 'Admin', icon: 'admin_panel_settings' },
                    ].map(tab => (
                        <button 
                            key={tab.id}
                            onClick={() => setActiveSection(tab.id as any)}
                            className={`flex-1 py-2 px-3 text-[10px] font-bold rounded-lg transition-all flex items-center justify-center gap-1 whitespace-nowrap ${activeSection === tab.id ? 'bg-indigo-600 text-white shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                        >
                            <span className="material-icons text-sm">{tab.icon}</span>
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-6 custom-scrollbar">
                <AnimatePresence mode="wait">
                    <motion.div
                        key={activeSection}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={{ duration: 0.2 }}
                    >
                        {renderContent()}
                    </motion.div>
                </AnimatePresence>
            </div>
        </div>
    );
};

export default HelpModule;
