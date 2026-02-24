
import React, { useState, useMemo, useRef, useEffect, useDeferredValue } from 'react';
import type { Product, User, Transaction, Permission } from '../types';
import { useStore } from '../store';
import { motion, AnimatePresence } from 'framer-motion';
import { ProductSchema } from '../schemas';
import SupervisorModal from './SupervisorModal';
import BarcodeModal from './BarcodeModal';
import { read, utils, writeFile } from 'xlsx';

interface InventoryModuleProps {
    products: Product[];
    transactions?: Transaction[];
    currentUser?: User | null;
    showToast: (msg: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
}

const ITEMS_PER_PAGE = 20;

type SortOption = 'NAME_ASC' | 'NAME_DESC' | 'PRICE_ASC' | 'PRICE_DESC' | 'STOCK_ASC' | 'STOCK_DESC';
type StockStatusFilter = 'ALL' | 'LOW' | 'OUT' | 'DEAD';

const InventoryModule: React.FC<InventoryModuleProps> = ({ products, transactions = [], currentUser, showToast }) => {
    const { addProduct, updateProduct, deleteProduct, checkPermission, playSound, vibrate, exchangeRate, suppliers } = useStore();
    const canManage = checkPermission('INVENTORY_MANAGE');
    const canDelete = checkPermission('INVENTORY_DELETE');

    // --- ESTADOS DE FILTRADO AVANZADO ---
    const [searchTerm, setSearchTerm] = useState('');
    const deferredSearchTerm = useDeferredValue(searchTerm); // OPTIMIZATION: Non-blocking UI updates

    const [showFilterModal, setShowFilterModal] = useState(false);
    
    const [filterCategory, setFilterCategory] = useState('Todos');
    const [stockStatus, setStockStatus] = useState<StockStatusFilter>('ALL');
    const [priceRange, setPriceRange] = useState({ min: '', max: '' });
    const [sortOrder, setSortOrder] = useState<SortOption>('NAME_ASC');

    const [isEditing, setIsEditing] = useState(false);
    const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
    const [showAuthModal, setShowAuthModal] = useState(false); 
    const [authAction, setAuthAction] = useState<{ type: 'CREATE' | 'EDIT' | 'DELETE' | 'IMPORT' | 'EXPORT', payload?: any } | null>(null);
    
    // Estados para impresión y eliminación
    const [showBarcodeModal, setShowBarcodeModal] = useState(false);
    const [productsToPrint, setProductsToPrint] = useState<Product[]>([]);
    const [productToDelete, setProductToDelete] = useState<Product | null>(null);

    const [isSelectionMode, setIsSelectionMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

    const fileInputRef = useRef<HTMLInputElement>(null); // Para Importar Excel
    const imageInputRef = useRef<HTMLInputElement>(null); // Para Subir Imagen Producto
    const [isProcessingImg, setIsProcessingImg] = useState(false);

    const [visibleCount, setVisibleCount] = useState(ITEMS_PER_PAGE);
    const listContainerRef = useRef<HTMLDivElement>(null);

    // Estado local para la calculadora de bultos
    const [bundleInput, setBundleInput] = useState('');
    
    // Estado para alternar entre seleccionar departamento o crear uno nuevo
    const [isNewDepartment, setIsNewDepartment] = useState(false);

    // Estado para el input de SKU adicional
    const [additionalSkuInput, setAdditionalSkuInput] = useState('');

    const initialFormState: Product = {
        id: 0, sku: '', additionalSkus: [], name: '', description: '', 
        price: 0, priceWholesale: 0, wholesaleMinCount: 6, 
        cost: 0, markup1: 30, markup2: 0, markup3: 0, wholesaleDiscount: 10, 
        stock: 0, minStock: 5, maxStock: 100,
        department: 'General', iva: false, isOffer: false, image: '', supplierId: 0,
        packageSize: 0 // Unidades por bulto
    };

    const [formData, setFormData] = useState<Product>(initialFormState);

    // --- REFS FOR KEYBOARD NAVIGATION ---
    const skuRef = useRef<HTMLInputElement>(null);
    const nameRef = useRef<HTMLInputElement>(null);
    const costRef = useRef<HTMLInputElement>(null);
    const markupRef = useRef<HTMLInputElement>(null);
    const priceRef = useRef<HTMLInputElement>(null);
    const stockRef = useRef<HTMLInputElement>(null);
    const minStockRef = useRef<HTMLInputElement>(null);

    const handleEnterFocus = (e: React.KeyboardEvent, nextRef: React.RefObject<HTMLInputElement> | null) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            if (nextRef && nextRef.current) {
                nextRef.current.focus();
            } else {
                // If no next ref, assume end of form and close keyboard or do nothing
                (e.target as HTMLElement).blur();
            }
        }
    };

    // --- HELPER DATA ---
    const categories = useMemo(() => ['Todos', ...Array.from(new Set(products.map(p => p.department))).sort()], [products]);
    
    // Departamentos disponibles para el formulario (sin 'Todos')
    const availableDepartments = useMemo(() => {
        const depts = new Set(products.map(p => p.department));
        // Defaults por si la DB está vacía
        if (depts.size === 0) {
            depts.add('General');
            depts.add('Alimentos');
            depts.add('Bebidas');
            depts.add('Limpieza');
        }
        return Array.from(depts).sort();
    }, [products]);

    // --- PROCESAMIENTO DE IMAGEN ---
    const processImage = (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.src = URL.createObjectURL(file);
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                // Limit size to max 800x800 for product images
                const MAX_SIZE = 800; 
                let width = img.width;
                let height = img.height;

                if (width > height) {
                    if (width > MAX_SIZE) {
                        height *= MAX_SIZE / width;
                        width = MAX_SIZE;
                    }
                } else {
                    if (height > MAX_SIZE) {
                        width *= MAX_SIZE / height;
                        height = MAX_SIZE;
                    }
                }

                canvas.width = width;
                canvas.height = height;
                if (ctx) {
                    ctx.drawImage(img, 0, 0, width, height);
                    // Compress to JPEG 0.7 quality to save space
                    resolve(canvas.toDataURL('image/jpeg', 0.7));
                } else {
                    reject(new Error("Canvas context error"));
                }
            };
            img.onerror = reject;
        });
    };

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setIsProcessingImg(true);
            try {
                const base64 = await processImage(file);
                setFormData(prev => ({ ...prev, image: base64 }));
            } catch (error) {
                console.error(error);
                showToast("Error al procesar imagen", "ERROR");
            } finally {
                setIsProcessingImg(false);
            }
        }
    };

    // --- MANEJO DE SKUs ADICIONALES ---
    const handleAddAdditionalSku = () => {
        const newSku = additionalSkuInput.trim().toUpperCase();
        if (!newSku) return;

        if (newSku === formData.sku.toUpperCase()) {
            showToast("El SKU ya es el principal", "ERROR");
            return;
        }

        if (formData.additionalSkus?.includes(newSku)) {
            showToast("Este código ya está agregado", "INFO");
            return;
        }

        // Verificar si existe en otro producto (global check)
        const existsInOther = products.some(p => 
            p.id !== formData.id && (p.sku === newSku || p.additionalSkus?.includes(newSku))
        );

        if (existsInOther) {
            showToast("Código ya usado en otro producto", "ERROR");
            return;
        }

        setFormData(prev => ({
            ...prev,
            additionalSkus: [...(prev.additionalSkus || []), newSku]
        }));
        setAdditionalSkuInput('');
        playSound('BEEP');
    };

    const handleRemoveAdditionalSku = (skuToRemove: string) => {
        setFormData(prev => ({
            ...prev,
            additionalSkus: prev.additionalSkus?.filter(s => s !== skuToRemove)
        }));
    };

    const handleAdditionalSkuKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleAddAdditionalSku();
        }
    };

    // --- CALCULADORA DE PRECIOS ---
    const handlePriceCalculation = (field: 'COST' | 'MARKUP' | 'PRICE' | 'W_DISC' | 'W_PRICE', value: number) => {
        let { cost, markup1, price, wholesaleDiscount, priceWholesale } = formData;
        
        // Evitar NaN
        const val = isNaN(value) ? 0 : value;

        if (field === 'COST') {
            cost = val;
            price = cost * (1 + (markup1 || 0) / 100);
            priceWholesale = price * (1 - (wholesaleDiscount || 0) / 100);
        } 
        else if (field === 'MARKUP') {
            markup1 = val;
            price = cost * (1 + markup1 / 100);
            priceWholesale = price * (1 - (wholesaleDiscount || 0) / 100);
        } 
        else if (field === 'PRICE') {
            price = val;
            if (cost > 0) markup1 = ((price - cost) / cost) * 100;
            priceWholesale = price * (1 - (wholesaleDiscount || 0) / 100);
        }
        else if (field === 'W_DISC') {
            wholesaleDiscount = val;
            priceWholesale = price * (1 - wholesaleDiscount / 100);
        }
        else if (field === 'W_PRICE') {
            priceWholesale = val;
            if (price > 0) wholesaleDiscount = ((price - priceWholesale) / price) * 100;
        }

        setFormData(prev => ({
            ...prev,
            cost: parseFloat(cost.toFixed(2)),
            markup1: parseFloat((markup1 || 0).toFixed(2)),
            price: parseFloat(price.toFixed(2)),
            wholesaleDiscount: parseFloat((wholesaleDiscount || 0).toFixed(2)),
            priceWholesale: parseFloat(priceWholesale.toFixed(2))
        }));
    };

    // --- HANDLER PARA SUMAR BULTOS ---
    const handleAddBundles = () => {
        const bundles = parseFloat(bundleInput);
        const packageSize = formData.packageSize || 0;

        if (isNaN(bundles) || bundles <= 0) return;
        if (packageSize <= 0) {
            showToast('Configure primero las "Unidades por Bulto"', 'INFO');
            return;
        }

        const quantityToAdd = bundles * packageSize;
        setFormData(prev => ({ ...prev, stock: (prev.stock || 0) + quantityToAdd }));
        setBundleInput('');
        playSound('CLICK');
        showToast(`Se sumaron ${quantityToAdd} unidades al stock`, 'SUCCESS');
    };

    // --- LÓGICA DE FILTRADO UNIFICADA ---
    const filteredProducts = useMemo(() => {
        let result = products.filter(p => {
            // 1. Search Text (Using Deferred Value for Performance)
            // UPDATE: Check additional SKUs too
            const lowerSearch = deferredSearchTerm.toLowerCase();
            const matchesSearch = !lowerSearch || 
                p.name.toLowerCase().includes(lowerSearch) || 
                p.sku.toLowerCase().includes(lowerSearch) || 
                p.additionalSkus?.some(ask => ask.toLowerCase().includes(lowerSearch));
            
            // 2. Category/Department
            const matchesCategory = filterCategory === 'Todos' || p.department === filterCategory;
            
            // 3. Price Range
            const minP = parseFloat(priceRange.min) || 0;
            const maxP = parseFloat(priceRange.max) || Infinity;
            const matchesPrice = p.price >= minP && p.price <= maxP;

            return matchesSearch && matchesCategory && matchesPrice;
        });
        
        return result;
    }, [products, deferredSearchTerm, filterCategory, priceRange]);

    // Re-declare deadStockIds for use in final filtering and sorting
    const deadStockIds = useMemo(() => {
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - 30); 
        const soldProductIds = new Set<number>();
        transactions.forEach(tx => {
            if (tx.status === 'COMPLETED' && new Date(tx.date) >= cutoffDate) {
                tx.items.forEach(item => soldProductIds.add(item.id));
            }
        });
        return soldProductIds;
    }, [transactions]);

    const finalFilteredProducts = useMemo(() => {
        let result = filteredProducts.filter(p => {
             // 4. Stock Status (Dependent on deadStockIds)
            let matchesStock = true;
            if (stockStatus === 'LOW') matchesStock = p.stock > 0 && p.stock <= (p.minStock || 5);
            else if (stockStatus === 'OUT') matchesStock = p.stock <= 0;
            else if (stockStatus === 'DEAD') matchesStock = p.stock > 0 && !deadStockIds.has(p.id);
            return matchesStock;
        });

        // 5. Sorting
        return result.sort((a, b) => {
            switch (sortOrder) {
                case 'NAME_ASC': return a.name.localeCompare(b.name);
                case 'NAME_DESC': return b.name.localeCompare(a.name);
                case 'PRICE_ASC': return a.price - b.price;
                case 'PRICE_DESC': return b.price - a.price;
                case 'STOCK_ASC': return a.stock - b.stock;
                case 'STOCK_DESC': return a.stock - b.stock;
                default: return 0;
            }
        });
    }, [filteredProducts, stockStatus, sortOrder, deadStockIds]);

    const activeFiltersCount = useMemo(() => {
        let count = 0;
        if (filterCategory !== 'Todos') count++;
        if (stockStatus !== 'ALL') count++;
        if (priceRange.min || priceRange.max) count++;
        if (sortOrder !== 'NAME_ASC') count++;
        return count;
    }, [filterCategory, stockStatus, priceRange, sortOrder]);

    // --- IMPORTACIÓN EXCEL ---
    const handleImportClick = () => {
        if (!canManage) {
            setAuthAction({ type: 'IMPORT' });
            setShowAuthModal(true);
            return;
        }
        if (fileInputRef.current) fileInputRef.current.click();
    };

    // --- EXPORTACIÓN EXCEL ---
    const handleExportClick = () => {
        if (!canManage) {
            setAuthAction({ type: 'EXPORT' });
            setShowAuthModal(true);
            return;
        }
        exportToExcel();
    };

    const exportToExcel = () => {
        try {
            // Mapeo de datos para exportación limpia
            const dataToExport = finalFilteredProducts.map(p => {
                const sup = suppliers.find(s => s.id === p.supplierId);
                return {
                    SKU: p.sku,
                    Adicionales: p.additionalSkus?.join(', ') || '',
                    Nombre: p.name,
                    Descripcion: p.description,
                    Departamento: p.department,
                    Proveedor: sup ? sup.name : '',
                    Costo: p.cost,
                    Precio_Detal: p.price,
                    Stock: p.stock,
                    Minimo: p.minStock,
                    IVA: p.iva ? 'SI' : 'NO',
                    Oferta: p.isOffer ? 'SI' : 'NO',
                    Precio_Mayor: p.priceWholesale,
                    Min_Mayor: p.wholesaleMinCount,
                    Descuento_Mayor: p.wholesaleDiscount,
                    Imagen: p.image || '',
                    Unidades_Por_Bulto: p.packageSize || 0
                };
            });

            if (dataToExport.length === 0) {
                showToast("No hay productos para exportar", "INFO");
                return;
            }

            const ws = utils.json_to_sheet(dataToExport);
            const wb = utils.book_new();
            utils.book_append_sheet(wb, ws, "Inventario");
            
            // Auto-width cols (Basic heuristic)
            const wscols = [
                {wch: 15}, // SKU
                {wch: 20}, // Add SKU
                {wch: 40}, // Nombre
                {wch: 30}, // Desc
                {wch: 15}, // Dept
                {wch: 20}, // Proveedor
                {wch: 10}, // Costo
                {wch: 10}, // Precio
                {wch: 8},  // Stock
            ];
            ws['!cols'] = wscols;

            writeFile(wb, `Inventario_NEXUS_${new Date().toISOString().split('T')[0]}.xlsx`);
            showToast(`Exportados ${dataToExport.length} productos`, "SUCCESS");
            playSound('SUCCESS');
        } catch (error) {
            console.error(error);
            showToast("Error al exportar archivo", "ERROR");
        }
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        try {
            const data = await file.arrayBuffer();
            const workbook = read(data);
            const worksheet = workbook.Sheets[workbook.SheetNames[0]];
            const jsonData: any[] = utils.sheet_to_json(worksheet);

            if (jsonData.length === 0) {
                showToast("El archivo está vacío", "ERROR");
                return;
            }

            let successCount = 0;
            let errorCount = 0;

            for (const row of jsonData) {
                const sku = String(row.sku || row.SKU || row.codigo || row.Codigo || row.CODE || row.id || '').trim().toUpperCase();
                const name = String(row.name || row.NAME || row.nombre || row.Nombre || row.producto || row.PRODUCT || '').trim();
                
                if (!sku || !name) {
                    errorCount++;
                    continue;
                }

                const cost = parseFloat(row.cost || row.costo || row.Costo || '0') || 0;
                const price = parseFloat(row.price || row.precio || row.Precio || row.pvp || row.Precio_Detal || '0') || 0;
                const stock = parseFloat(row.stock || row.cantidad || row.existencia || row.Stock || '0') || 0;
                const minStock = parseFloat(row.minStock || row.minimo || row.Minimo || '5') || 5;
                const packageSize = parseFloat(row.packageSize || row.bulto || row.Unidades_Por_Bulto || '0') || 0;
                const department = String(row.department || row.departamento || row.categoria || row.Departamento || 'General').trim();
                
                // Procesar SKUs adicionales si vienen en una columna separada por comas
                let additionalSkus: string[] = [];
                const addSkuRaw = String(row.additionalSkus || row.Adicionales || row.codigos_extra || '').trim();
                if (addSkuRaw) {
                    additionalSkus = addSkuRaw.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
                }

                // Intentar encontrar proveedor por nombre
                const supName = String(row.proveedor || row.Proveedor || '').trim();
                let supplierId = 0;
                if(supName) {
                    const foundSup = suppliers.find(s => s.name.toLowerCase() === supName.toLowerCase());
                    if(foundSup) supplierId = foundSup.id;
                }

                // FIX: Case insensitive duplication check
                if (products.some(p => p.sku.toUpperCase() === sku)) {
                    errorCount++; 
                    continue; 
                }

                const newProduct: Product = {
                    id: Date.now() + Math.random(),
                    sku,
                    additionalSkus,
                    name,
                    description: String(row.description || row.descripcion || row.Descripcion || ''),
                    cost,
                    price,
                    stock,
                    minStock,
                    maxStock: 1000,
                    department: department || 'General',
                    iva: String(row.iva || row.impuesto || row.IVA || '').toLowerCase() === 'si' || String(row.iva || '').toLowerCase() === 'true',
                    isOffer: false,
                    priceWholesale: parseFloat(row.priceWholesale || row.mayor || row.Precio_Mayor || '0') || price,
                    wholesaleMinCount: parseFloat(row.wholesaleMin || row.Min_Mayor || '6'),
                    image: String(row.image || row.imagen || row.Imagen || ''),
                    markup1: cost > 0 ? ((price - cost)/cost)*100 : 30,
                    supplierId: supplierId,
                    packageSize: packageSize
                };

                await addProduct(newProduct);
                successCount++;
            }

            if (successCount > 0) {
                showToast(`Importados ${successCount} productos exitosamente`, "SUCCESS");
                playSound('SUCCESS');
            }
            if (errorCount > 0) {
                showToast(`${errorCount} filas ignoradas (Duplicados o datos inválidos)`, "INFO");
            }

        } catch (error) {
            console.error(error);
            showToast("Error al procesar el archivo Excel", "ERROR");
            playSound('ERROR');
        } finally {
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const resetFilters = () => {
        setFilterCategory('Todos');
        setStockStatus('ALL');
        setPriceRange({ min: '', max: '' });
        setSortOrder('NAME_ASC');
        setSearchTerm('');
        showToast("Filtros reiniciados", "INFO");
        playSound('CLICK');
    };

    const handleScroll = () => {
        if (listContainerRef.current) {
            const { scrollTop, scrollHeight, clientHeight } = listContainerRef.current;
            if (scrollTop + clientHeight >= scrollHeight - 100) {
                if (visibleCount < finalFilteredProducts.length) setVisibleCount(prev => prev + ITEMS_PER_PAGE);
            }
        }
    };

    const toggleSelection = (id: number) => {
        const newSet = new Set(selectedIds);
        if (newSet.has(id)) newSet.delete(id);
        else newSet.add(id);
        setSelectedIds(newSet);
        vibrate(5);
    };

    const handleEdit = (product: Product) => {
        if (isSelectionMode) { toggleSelection(product.id); return; }
        if (!canManage) { setAuthAction({ type: 'EDIT', payload: product }); setShowAuthModal(true); return; }
        setSelectedProduct(product);
        setFormData({ ...initialFormState, ...product });
        setBundleInput(''); // Reset calculator
        setAdditionalSkuInput('');
        setIsNewDepartment(false); // Reset department mode
        setIsEditing(true);
    };

    const handleCreateNew = () => {
        setFormData(initialFormState);
        setBundleInput('');
        setAdditionalSkuInput('');
        setIsNewDepartment(false);
        setSelectedProduct(null);
        setIsEditing(true);
    };

    const handleDeleteRequest = (product: Product, e: React.MouseEvent) => {
        e.stopPropagation();
        setProductToDelete(product);
        vibrate(20);
    };

    const confirmDelete = async () => {
        if (!productToDelete) return;
        if (!canDelete) {
            setAuthAction({ type: 'DELETE', payload: productToDelete });
            setShowAuthModal(true);
            setProductToDelete(null); 
            return;
        }
        await deleteProduct(productToDelete.id);
        showToast('Producto eliminado', 'INFO');
        setProductToDelete(null);
        playSound('BEEP');
    };

    const handlePrintSingle = (product: Product, e: React.MouseEvent) => {
        e.stopPropagation();
        setProductsToPrint([product]);
        setShowBarcodeModal(true);
    };

    const handlePrintSelected = () => {
        if (selectedIds.size === 0) { showToast("Seleccione productos", "INFO"); return; }
        setProductsToPrint(products.filter(p => selectedIds.has(p.id)));
        setShowBarcodeModal(true);
    };

    const handleAuthSuccess = () => {
        setShowAuthModal(false);
        if (authAction?.type === 'EDIT' && authAction.payload) {
            setSelectedProduct(authAction.payload);
            setFormData({ ...initialFormState, ...authAction.payload });
            setBundleInput('');
            setIsEditing(true);
        } else if (authAction?.type === 'DELETE' && authAction.payload) {
            deleteProduct(authAction.payload.id);
            showToast('Producto eliminado', 'INFO');
        } else if (authAction?.type === 'IMPORT') {
            if (fileInputRef.current) fileInputRef.current.click();
        } else if (authAction?.type === 'EXPORT') {
            exportToExcel();
        }
        setAuthAction(null);
    };

    const handleSaveProduct = async () => {
        const validation = ProductSchema.safeParse(formData);
        if (!validation.success) {
            showToast(validation.error.issues[0].message, 'ERROR');
            playSound('ERROR');
            return;
        }

        // VALIDACIÓN DE SKU DUPLICADO
        // Buscamos si existe algún producto con el mismo SKU pero diferente ID
        // También verificamos si el SKU principal existe en additionalSkus de otro
        const duplicateSku = products.some(p => 
            p.id !== formData.id && 
            (
                p.sku.toUpperCase() === formData.sku.toUpperCase() || 
                p.additionalSkus?.some(s => s.toUpperCase() === formData.sku.toUpperCase())
            )
        );
        
        if (duplicateSku) {
            showToast('El SKU principal ya está en uso', 'ERROR');
            playSound('ERROR');
            vibrate(50);
            return;
        }

        try {
            if (selectedProduct) {
                await updateProduct(formData);
                showToast('Producto actualizado', 'SUCCESS');
            } else {
                await addProduct({ ...formData, id: Date.now() });
                showToast('Producto creado', 'SUCCESS');
            }
            setIsEditing(false);
            playSound('SUCCESS');
        } catch (e) {
            showToast('Error al guardar', 'ERROR');
        }
    };

    return (
        <div className="h-full flex flex-col bg-gray-50/50 dark:bg-slate-900 pb-20 overflow-hidden relative">
            <input 
                type="file" 
                ref={fileInputRef} 
                className="hidden" 
                accept=".xlsx, .xls" 
                onChange={handleFileUpload}
            />

            {showAuthModal && (
                <SupervisorModal 
                    permission={authAction?.type === 'DELETE' ? 'INVENTORY_DELETE' : 'INVENTORY_MANAGE'}
                    actionTitle={authAction?.type === 'DELETE' ? 'Eliminar Producto' : authAction?.type === 'IMPORT' ? 'Importar Inventario' : authAction?.type === 'EXPORT' ? 'Exportar Inventario' : 'Gestión de Inventario'}
                    onSuccess={handleAuthSuccess}
                    onClose={() => setShowAuthModal(false)}
                />
            )}

            {/* BARCODE MODAL */}
            <AnimatePresence>
                {showBarcodeModal && (
                    <BarcodeModal products={productsToPrint} onClose={() => setShowBarcodeModal(false)} />
                )}
            </AnimatePresence>

            {/* DELETE MODAL */}
            <AnimatePresence>
                {productToDelete && (
                    <div className="fixed inset-0 z-[200] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
                        <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="bg-white dark:bg-slate-900 w-full max-w-xs rounded-3xl p-6 text-center shadow-2xl">
                            <div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-4 text-red-600">
                                <span className="material-icons text-3xl">delete_forever</span>
                            </div>
                            <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-2">¿Eliminar Producto?</h3>
                            <p className="text-sm text-gray-500 mb-6">
                                Eliminarás <span className="font-bold text-gray-800 dark:text-white">{productToDelete.name}</span>.
                                <br/>Esta acción no se puede deshacer.
                            </p>
                            <div className="flex gap-3">
                                <button onClick={() => setProductToDelete(null)} className="flex-1 py-3 bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300 rounded-xl font-bold text-xs uppercase hover:bg-gray-200">Cancelar</button>
                                <button onClick={confirmDelete} className="flex-1 py-3 bg-red-600 text-white rounded-xl font-bold text-xs uppercase shadow-lg shadow-red-200/50 hover:bg-red-700 active:scale-95 transition-all">Eliminar</button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Header Sticky */}
            <div className="px-4 pt-4 pb-2 space-y-4 shadow-sm z-10 bg-white/50 dark:bg-slate-900/50 backdrop-blur-md sticky top-0">
                <div className="flex justify-between items-center">
                    <div>
                        <h2 className="text-2xl font-bold text-gray-800 dark:text-white tracking-tight">Inventario</h2>
                        <p className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">Control Proactivo</p>
                    </div>
                    <div className="flex gap-2">
                        {isSelectionMode && (
                             <button 
                                onClick={handlePrintSelected}
                                className="bg-emerald-600 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-lg flex items-center gap-2 active:scale-95 transition-all"
                            >
                                <span className="material-icons text-sm">print</span> Imprimir ({selectedIds.size})
                            </button>
                        )}
                        <button 
                            onClick={handleExportClick}
                            className="bg-blue-600 text-white px-3 py-2 rounded-xl text-xs font-bold shadow-lg hover:bg-blue-700 active:scale-95 transition-all flex items-center gap-1"
                            title="Exportar Excel"
                        >
                            <span className="material-icons text-sm">download</span>
                            <span className="hidden sm:inline">Exportar</span>
                        </button>
                        <button 
                            onClick={handleImportClick}
                            className="bg-teal-600 text-white px-3 py-2 rounded-xl text-xs font-bold shadow-lg hover:bg-teal-700 active:scale-95 transition-all flex items-center gap-1"
                            title="Importar Excel"
                        >
                            <span className="material-icons text-sm">upload_file</span>
                            <span className="hidden sm:inline">Importar</span>
                        </button>
                        <button 
                            onClick={() => { setIsSelectionMode(!isSelectionMode); setSelectedIds(new Set()); }}
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-lg transition-all ${isSelectionMode ? 'bg-gray-800 text-white' : 'bg-white text-gray-600 dark:bg-slate-800 dark:text-white border border-gray-100 dark:border-slate-700'}`}
                        >
                            <span className="material-icons">{isSelectionMode ? 'close' : 'checklist'}</span>
                        </button>
                        
                        {/* FILTER BUTTON */}
                        <button 
                            onClick={() => setShowFilterModal(true)} 
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-lg transition-all relative ${activeFiltersCount > 0 ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-white border border-gray-100 dark:border-slate-700'}`}
                        >
                            <span className="material-icons">tune</span>
                            {activeFiltersCount > 0 && (
                                <div className="absolute top-1 right-1 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white dark:border-slate-800"></div>
                            )}
                        </button>

                        <button onClick={handleCreateNew} className="bg-indigo-600 text-white w-10 h-10 rounded-xl flex items-center justify-center shadow-lg hover:bg-indigo-700 active:scale-95 transition-all">
                            <span className="material-icons">add</span>
                        </button>
                    </div>
                </div>

                {/* Search */}
                <div className="space-y-3">
                    <div className="bg-white dark:bg-slate-800 rounded-2xl flex items-center px-4 border border-gray-200 dark:border-slate-700 shadow-sm transition-all focus-within:ring-2 ring-indigo-100">
                        <span className="material-icons text-gray-400">search</span>
                        <input 
                            className="w-full bg-transparent p-3 text-sm font-semibold outline-none dark:text-white placeholder-gray-400"
                            placeholder="Buscar producto (Nombre, SKU...)"
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                        />
                        {searchTerm && (
                            <button onClick={() => setSearchTerm('')} className="text-gray-400">
                                <span className="material-icons text-sm">close</span>
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* FILTER MODAL */}
            <AnimatePresence>
                {showFilterModal && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[150] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm">
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl flex flex-col max-h-[85vh]">
                            <div className="flex justify-between items-center mb-6">
                                <h3 className="text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight">Filtros</h3>
                                <button onClick={() => setShowFilterModal(false)} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center text-gray-500">
                                    <span className="material-icons text-sm">close</span>
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto custom-scrollbar space-y-6 px-1">
                                {/* SORT OPTIONS */}
                                <div>
                                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">Ordenar Por</h4>
                                    <div className="grid grid-cols-2 gap-2">
                                        {[
                                            { id: 'NAME_ASC', label: 'Nombre A-Z', icon: 'sort_by_alpha' },
                                            { id: 'NAME_DESC', label: 'Nombre Z-A', icon: 'sort_by_alpha' },
                                            { id: 'PRICE_ASC', label: 'Precio Menor', icon: 'arrow_downward' },
                                            { id: 'PRICE_DESC', label: 'Precio Mayor', icon: 'arrow_upward' },
                                            { id: 'STOCK_ASC', label: 'Stock Menor', icon: 'inventory' },
                                            { id: 'STOCK_DESC', label: 'Stock Mayor', icon: 'inventory' },
                                        ].map(opt => (
                                            <button 
                                                key={opt.id}
                                                onClick={() => setSortOrder(opt.id as SortOption)}
                                                className={`p-3 rounded-xl border flex items-center gap-2 transition-all ${sortOrder === opt.id ? 'bg-indigo-50 border-indigo-600 text-indigo-600' : 'bg-white dark:bg-slate-800 border-gray-100 dark:border-slate-700 text-gray-500'}`}
                                            >
                                                <span className="material-icons text-sm">{opt.icon}</span>
                                                <span className="text-[10px] font-bold uppercase">{opt.label}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* PRICE RANGE */}
                                <div>
                                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">Rango de Precio ($)</h4>
                                    <div className="flex gap-3">
                                        <div className="flex-1 bg-gray-50 dark:bg-slate-800 rounded-xl px-3 py-2 border border-gray-200 dark:border-slate-700">
                                            <label className="text-[9px] font-bold text-gray-400 block">Mínimo</label>
                                            <input 
                                                type="number" 
                                                inputMode="decimal"
                                                placeholder="0.00" 
                                                value={priceRange.min} 
                                                onChange={e => setPriceRange({...priceRange, min: e.target.value})}
                                                className="w-full bg-transparent text-sm font-bold text-slate-800 dark:text-white outline-none" 
                                            />
                                        </div>
                                        <div className="flex-1 bg-gray-50 dark:bg-slate-800 rounded-xl px-3 py-2 border border-gray-200 dark:border-slate-700">
                                            <label className="text-[9px] font-bold text-gray-400 block">Máximo</label>
                                            <input 
                                                type="number" 
                                                inputMode="decimal"
                                                placeholder="∞" 
                                                value={priceRange.max} 
                                                onChange={e => setPriceRange({...priceRange, max: e.target.value})}
                                                className="w-full bg-transparent text-sm font-bold text-slate-800 dark:text-white outline-none" 
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* STOCK FILTER */}
                                <div>
                                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">Disponibilidad</h4>
                                    <div className="flex flex-wrap gap-2">
                                        {[
                                            { id: 'ALL', label: 'Todos' },
                                            { id: 'LOW', label: 'Poco Stock' },
                                            { id: 'OUT', label: 'Agotado' },
                                            { id: 'DEAD', label: 'Sin Movimiento' },
                                        ].map(opt => (
                                            <button 
                                                key={opt.id}
                                                onClick={() => setStockStatus(opt.id as StockStatusFilter)}
                                                className={`px-3 py-2 rounded-lg text-xs font-bold transition-all ${stockStatus === opt.id ? 'bg-indigo-600 text-white' : 'bg-gray-100 dark:bg-slate-800 text-gray-500'}`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* DEPARTMENTS */}
                                <div>
                                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">Departamento</h4>
                                    <select 
                                        value={filterCategory} 
                                        onChange={e => setFilterCategory(e.target.value)}
                                        className="w-full bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl p-3 text-sm font-bold outline-none text-slate-700 dark:text-white"
                                    >
                                        {categories.map(cat => (
                                            <option key={cat} value={cat}>{cat}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="mt-6 flex gap-3 pt-4 border-t border-gray-100 dark:border-slate-800">
                                <button onClick={resetFilters} className="flex-1 py-3 text-gray-500 font-bold uppercase text-xs hover:bg-gray-100 rounded-xl transition-all">
                                    Limpiar
                                </button>
                                <button onClick={() => setShowFilterModal(false)} className="flex-[2] bg-indigo-600 text-white py-3 rounded-xl font-bold uppercase text-xs shadow-lg active:scale-95 transition-all">
                                    Aplicar
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <div ref={listContainerRef} onScroll={handleScroll} className="flex-1 overflow-y-auto px-4 custom-scrollbar">
                <div className="space-y-3 pt-4">
                    {finalFilteredProducts.slice(0, visibleCount).map(product => {
                        const isCritical = product.stock <= 0;
                        const isLow = product.stock > 0 && product.stock <= (product.minStock || 5);
                        const isSelected = selectedIds.has(product.id);
                        const hasAddSkus = product.additionalSkus && product.additionalSkus.length > 0;
                        
                        return (
                            <div 
                                key={product.id}
                                onClick={() => handleEdit(product)}
                                className={`bg-white dark:bg-slate-800 p-4 rounded-[1.8rem] shadow-sm border transition-all cursor-pointer group active:scale-[0.98] ${
                                    isSelected ? 'border-indigo-600 ring-2 ring-indigo-100 bg-indigo-50/20' :
                                    isCritical ? 'border-red-200 bg-red-50/30' : 
                                    isLow ? 'border-orange-200 bg-orange-50/30' : 'border-gray-100 dark:border-slate-700'
                                }`}
                            >
                                <div className="flex gap-4">
                                    <div className="w-16 h-16 rounded-2xl bg-gray-50 dark:bg-slate-700 flex-shrink-0 overflow-hidden border border-gray-100 dark:border-slate-600 relative">
                                        {isSelected && (
                                            <div className="absolute inset-0 bg-indigo-600/80 flex items-center justify-center z-10">
                                                <span className="material-icons text-white">check_circle</span>
                                            </div>
                                        )}
                                        {product.image ? (
                                            <img src={product.image} className="w-full h-full object-cover" />
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center text-gray-300">
                                                <span className="material-icons text-3xl">inventory_2</span>
                                            </div>
                                        )}
                                    </div>

                                    <div className="flex-1 min-w-0">
                                        <div className="flex justify-between items-start">
                                            <h4 className="font-bold text-sm text-gray-800 dark:text-white truncate pr-2 uppercase tracking-tight">{product.name}</h4>
                                            <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${
                                                isCritical ? 'bg-red-600 text-white' : 
                                                isLow ? 'bg-orange-500 text-white' : 'bg-emerald-500 text-white'
                                            }`}>
                                                {isCritical ? 'AGOTADO' : isLow ? 'RECOMPRA' : 'OK'}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap gap-1 mt-0.5">
                                            <span className="text-[10px] font-bold text-gray-400 uppercase">{product.sku}</span>
                                            {hasAddSkus && <span className="text-[9px] bg-indigo-50 dark:bg-slate-700 text-indigo-500 dark:text-indigo-300 px-1.5 rounded font-bold">+{product.additionalSkus?.length} SKUs</span>}
                                            <span className="text-[10px] font-bold text-gray-400 uppercase">• {product.department}</span>
                                        </div>
                                        
                                        <div className="flex items-center gap-4 mt-2">
                                            <div className="flex flex-col">
                                                <span className="text-[8px] font-bold text-gray-400 uppercase">Existencia</span>
                                                <span className={`text-sm font-black ${isCritical ? 'text-red-600' : isLow ? 'text-orange-500' : 'text-gray-800 dark:text-white'}`}>
                                                    {product.stock} <span className="text-[9px] font-medium opacity-60">un.</span>
                                                </span>
                                            </div>
                                            <div className="w-px h-6 bg-gray-100 dark:bg-slate-700"></div>
                                            <div className="flex flex-col">
                                                <span className="text-[8px] font-bold text-gray-400 uppercase">Precio</span>
                                                <span className="text-sm font-black text-indigo-600 dark:text-indigo-400">
                                                    $ {product.price.toFixed(2)}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Action Buttons Side */}
                                    <div className="flex flex-col gap-2 justify-center border-l border-gray-100 dark:border-slate-700 pl-3">
                                        <button 
                                            onClick={(e) => handlePrintSingle(product, e)} 
                                            className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center hover:bg-indigo-100 transition-colors"
                                            title="Imprimir Etiqueta"
                                        >
                                            <span className="material-icons text-sm">print</span>
                                        </button>
                                        <button 
                                            onClick={(e) => handleDeleteRequest(product, e)} 
                                            className="w-8 h-8 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-500 hover:bg-red-100 transition-colors flex items-center justify-center"
                                            title="Eliminar Producto"
                                        >
                                            <span className="material-icons text-sm">delete</span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* EDIT MODAL */}
            {isEditing && (
                <div className="fixed inset-0 z-[500] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-sm">
                    <motion.div 
                        initial={{ y: '100%' }} 
                        animate={{ y: 0 }} 
                        exit={{ y: '100%' }} 
                        transition={{ type: "spring", damping: 25, stiffness: 500 }}
                        className="bg-white dark:bg-slate-900 w-full max-w-lg max-h-[85vh] h-auto rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl flex flex-col overflow-hidden"
                    >
                        <div className="p-6 border-b border-gray-100 dark:border-slate-800 flex justify-between items-center shrink-0">
                            <h3 className="text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight">{selectedProduct ? 'Editar Producto' : 'Nuevo Producto'}</h3>
                            <button onClick={() => setIsEditing(false)} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 flex items-center justify-center text-gray-500"><span className="material-icons text-sm">close</span></button>
                        </div>
                        
                        <div className="flex-1 overflow-y-auto p-6 space-y-5 custom-scrollbar overscroll-contain pb-10">
                            <div className="space-y-4">
                                {/* Basic Info */}
                                <div className="grid grid-cols-3 gap-3">
                                    <div className="col-span-1">
                                        <div 
                                            className="aspect-square bg-gray-50 dark:bg-slate-800 rounded-xl border border-dashed border-gray-300 dark:border-slate-600 flex items-center justify-center overflow-hidden relative group cursor-pointer"
                                            onClick={() => imageInputRef.current?.click()}
                                        >
                                            {formData.image ? (
                                                <img src={formData.image} className="w-full h-full object-cover" />
                                            ) : (
                                                <span className="material-icons text-gray-300 text-3xl">add_photo_alternate</span>
                                            )}
                                            
                                            {/* Overlay for hover/processing */}
                                            <div className={`absolute inset-0 bg-black/40 flex items-center justify-center transition-opacity ${isProcessingImg ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                                                {isProcessingImg ? (
                                                    <span className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                                                ) : (
                                                    <span className="material-icons text-white">edit</span>
                                                )}
                                            </div>
                                            
                                            <input 
                                                type="file" 
                                                ref={imageInputRef}
                                                className="hidden" 
                                                accept="image/*"
                                                onChange={handleImageUpload}
                                            />
                                        </div>
                                        <p className="text-[9px] text-center text-gray-400 mt-1">Toca para subir imagen</p>
                                    </div>
                                    <div className="col-span-2 space-y-3">
                                        <input 
                                            ref={nameRef}
                                            value={formData.name} 
                                            onChange={e => setFormData({...formData, name: e.target.value})} 
                                            placeholder="Nombre del Producto" 
                                            className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-bold text-sm outline-none focus:ring-2 focus:ring-indigo-100" 
                                            enterKeyHint="next"
                                            onKeyDown={(e) => handleEnterFocus(e, skuRef)}
                                        />
                                        <div className="grid grid-cols-2 gap-2">
                                            <input 
                                                ref={skuRef}
                                                value={formData.sku} 
                                                onChange={e => setFormData({...formData, sku: e.target.value})} 
                                                placeholder="SKU Principal" 
                                                className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-bold text-xs outline-none" 
                                                enterKeyHint="next"
                                                onKeyDown={(e) => handleEnterFocus(e, costRef)}
                                            />
                                            
                                            {/* DYNAMIC DEPARTMENT SELECTOR */}
                                            <div className="flex gap-1 items-center bg-gray-50 dark:bg-slate-800 rounded-xl p-1">
                                                {isNewDepartment ? (
                                                    <input 
                                                        value={formData.department} 
                                                        onChange={e => setFormData({...formData, department: e.target.value})} 
                                                        placeholder="Nuevo Dept." 
                                                        className="w-full bg-transparent p-2 text-xs font-bold outline-none"
                                                        autoFocus
                                                    />
                                                ) : (
                                                    <select 
                                                        value={formData.department} 
                                                        onChange={e => setFormData({...formData, department: e.target.value})} 
                                                        className="w-full bg-transparent p-2 text-xs font-bold outline-none text-gray-600 dark:text-gray-300"
                                                    >
                                                        {availableDepartments.map(dept => (
                                                            <option key={dept} value={dept}>{dept}</option>
                                                        ))}
                                                    </select>
                                                )}
                                                <button 
                                                    onClick={() => {
                                                        if (isNewDepartment) {
                                                            setIsNewDepartment(false);
                                                            // Reset to first available if cleared
                                                            if (!formData.department) setFormData({...formData, department: availableDepartments[0] || 'General'});
                                                        } else {
                                                            setIsNewDepartment(true);
                                                            setFormData({...formData, department: ''});
                                                        }
                                                    }}
                                                    className="w-8 h-8 flex items-center justify-center bg-white dark:bg-slate-700 rounded-lg shadow-sm text-indigo-600 hover:text-indigo-800 transition-colors"
                                                    title={isNewDepartment ? "Seleccionar existente" : "Crear nuevo"}
                                                >
                                                    <span className="material-icons text-sm">{isNewDepartment ? 'list' : 'add'}</span>
                                                </button>
                                            </div>
                                        </div>
                                        
                                        <select
                                            value={formData.supplierId || ''}
                                            onChange={e => setFormData({...formData, supplierId: Number(e.target.value)})}
                                            className="w-full bg-gray-50 dark:bg-slate-800 border-none p-3 rounded-xl font-bold text-xs outline-none text-gray-600 dark:text-gray-300"
                                        >
                                            <option value="">-- Seleccionar Proveedor --</option>
                                            {suppliers.map(s => (
                                                <option key={s.id} value={s.id}>{s.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                {/* MULTI-SKU INPUT */}
                                <div className="bg-gray-50 dark:bg-slate-800 p-4 rounded-2xl border border-gray-100 dark:border-slate-700">
                                    <label className="text-[10px] font-bold text-gray-400 uppercase mb-2 block">Códigos de Barras Adicionales</label>
                                    <div className="flex gap-2 mb-2">
                                        <input 
                                            value={additionalSkuInput} 
                                            onChange={e => setAdditionalSkuInput(e.target.value)} 
                                            onKeyDown={handleAdditionalSkuKeyDown}
                                            placeholder="Escanear o escribir..." 
                                            className="flex-1 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-600 rounded-xl px-3 py-2 text-xs font-bold outline-none" 
                                        />
                                        <button 
                                            onClick={handleAddAdditionalSku}
                                            className="bg-indigo-600 text-white w-10 rounded-xl flex items-center justify-center shadow-md active:scale-95"
                                        >
                                            <span className="material-icons text-sm">add</span>
                                        </button>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {formData.additionalSkus && formData.additionalSkus.length > 0 ? (
                                            formData.additionalSkus.map((sku, index) => (
                                                <span key={index} className="inline-flex items-center gap-1 px-2 py-1 bg-white dark:bg-slate-700 border border-gray-200 dark:border-slate-600 rounded-lg text-[10px] font-bold text-gray-600 dark:text-gray-300">
                                                    {sku}
                                                    <button onClick={() => handleRemoveAdditionalSku(sku)} className="text-red-400 hover:text-red-600 flex items-center"><span className="material-icons text-[10px]">close</span></button>
                                                </span>
                                            ))
                                        ) : (
                                            <p className="text-[10px] text-gray-400 italic">Sin códigos extra asignados.</p>
                                        )}
                                    </div>
                                </div>

                                {/* Pricing Block - Grid Layout */}
                                <div className="bg-indigo-50 dark:bg-indigo-900/20 p-4 rounded-2xl border border-indigo-100 dark:border-indigo-900/50 space-y-3">
                                    <p className="text-[10px] font-black text-indigo-400 uppercase tracking-widest flex items-center gap-1">
                                        <span className="material-icons text-sm">calculate</span>
                                        Calculadora de Precios ($)
                                    </p>
                                    
                                    {/* Fila 1: Costo -> Margen -> Precio Final */}
                                    <div className="grid grid-cols-3 gap-3">
                                        <div className="space-y-1">
                                            <label className="text-[9px] text-gray-500 font-bold uppercase">Costo Base</label>
                                            <input 
                                                ref={costRef}
                                                type="number"
                                                inputMode="decimal"
                                                value={formData.cost || ''} 
                                                onChange={e => handlePriceCalculation('COST', parseFloat(e.target.value))} 
                                                className="w-full bg-white dark:bg-slate-900 p-2 rounded-lg text-sm font-black text-slate-700 dark:text-white outline-none border border-transparent focus:border-indigo-300 transition-colors" 
                                                placeholder="0.00"
                                                enterKeyHint="next"
                                                onKeyDown={(e) => handleEnterFocus(e, markupRef)}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-[9px] text-indigo-500 font-bold uppercase">% Ganancia</label>
                                            <div className="relative">
                                                <input 
                                                    ref={markupRef}
                                                    type="number"
                                                    inputMode="decimal"
                                                    value={formData.markup1 || ''} 
                                                    onChange={e => handlePriceCalculation('MARKUP', parseFloat(e.target.value))} 
                                                    className="w-full bg-white dark:bg-slate-900 p-2 rounded-lg text-sm font-black text-indigo-600 outline-none border border-transparent focus:border-indigo-300 transition-colors" 
                                                    placeholder="30"
                                                    enterKeyHint="next"
                                                    onKeyDown={(e) => handleEnterFocus(e, priceRef)}
                                                />
                                                <span className="absolute right-2 top-2 text-xs font-bold text-gray-400">%</span>
                                            </div>
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-[9px] text-gray-500 font-bold uppercase">Precio Detal</label>
                                            <input 
                                                ref={priceRef}
                                                type="number"
                                                inputMode="decimal"
                                                value={formData.price || ''} 
                                                onChange={e => handlePriceCalculation('PRICE', parseFloat(e.target.value))} 
                                                className="w-full bg-white dark:bg-slate-900 p-2 rounded-lg text-sm font-black text-slate-800 dark:text-white outline-none border-2 border-indigo-200 dark:border-indigo-800 focus:border-indigo-500 transition-colors" 
                                                placeholder="0.00"
                                                enterKeyHint="next"
                                                onKeyDown={(e) => handleEnterFocus(e, stockRef)}
                                            />
                                        </div>
                                    </div>

                                    <div className="h-px bg-indigo-200 dark:bg-indigo-800 w-full opacity-50"></div>

                                    {/* Fila 2: Configuración Mayorista */}
                                    <div className="grid grid-cols-3 gap-3">
                                        <div className="space-y-1">
                                            <label className="text-[9px] text-gray-500 font-bold uppercase">Mín. Mayor</label>
                                            <input 
                                                type="number"
                                                inputMode="numeric"
                                                value={formData.wholesaleMinCount || ''} 
                                                onChange={e => setFormData({...formData, wholesaleMinCount: parseFloat(e.target.value)})} 
                                                className="w-full bg-white dark:bg-slate-900 p-2 rounded-lg text-sm font-bold text-slate-600 dark:text-slate-300 outline-none" 
                                                placeholder="6"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-[9px] text-orange-500 font-bold uppercase">% Desc. Mayor</label>
                                            <div className="relative">
                                                <input 
                                                    type="number"
                                                    inputMode="decimal"
                                                    value={formData.wholesaleDiscount || ''} 
                                                    onChange={e => handlePriceCalculation('W_DISC', parseFloat(e.target.value))} 
                                                    className="w-full bg-white dark:bg-slate-900 p-2 rounded-lg text-sm font-black text-orange-500 outline-none" 
                                                    placeholder="10"
                                                />
                                                <span className="absolute right-2 top-2 text-xs font-bold text-gray-400">%</span>
                                            </div>
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-[9px] text-gray-500 font-bold uppercase">Precio Mayor</label>
                                            <input 
                                                type="number"
                                                inputMode="decimal"
                                                value={formData.priceWholesale || ''} 
                                                onChange={e => handlePriceCalculation('W_PRICE', parseFloat(e.target.value))} 
                                                className="w-full bg-white dark:bg-slate-900 p-2 rounded-lg text-sm font-black text-slate-800 dark:text-white outline-none border border-orange-200 dark:border-orange-900 focus:border-orange-500" 
                                                placeholder="0.00"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Stock & Bundle Management Block */}
                                <div className="bg-gray-50 dark:bg-slate-800 p-4 rounded-2xl border border-gray-100 dark:border-slate-700 space-y-4">
                                    <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 flex items-center gap-1">
                                        <span className="material-icons text-sm">inventory_2</span> Gestión de Inventario
                                    </h4>
                                    
                                    {/* Row 1: Stock Actual & Min */}
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="text-[9px] text-gray-400 font-bold block mb-1 uppercase">Stock Actual (Unidades)</label>
                                            <input 
                                                ref={stockRef}
                                                type="number"
                                                inputMode="numeric"
                                                value={formData.stock} 
                                                onChange={e => setFormData({...formData, stock: parseFloat(e.target.value)})} 
                                                className="w-full bg-white dark:bg-slate-900 p-3 rounded-xl text-xl font-black text-slate-800 dark:text-white outline-none border border-transparent focus:border-indigo-500 transition-colors" 
                                                enterKeyHint="next"
                                                onKeyDown={(e) => handleEnterFocus(e, minStockRef)}
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[9px] text-gray-400 font-bold block mb-1 uppercase">Stock Mínimo</label>
                                            <input 
                                                ref={minStockRef}
                                                type="number"
                                                inputMode="numeric"
                                                value={formData.minStock} 
                                                onChange={e => setFormData({...formData, minStock: parseFloat(e.target.value)})} 
                                                className="w-full bg-white dark:bg-slate-900 p-3 rounded-xl text-xl font-black text-orange-500 outline-none border border-transparent focus:border-orange-500 transition-colors" 
                                                enterKeyHint="done"
                                                onKeyDown={(e) => {
                                                    if(e.key === 'Enter') {
                                                        e.preventDefault();
                                                        (e.target as HTMLElement).blur();
                                                    }
                                                }}
                                            />
                                        </div>
                                    </div>

                                    <div className="h-px bg-gray-200 dark:bg-slate-700"></div>

                                    {/* Row 2: Bundle Config & Quick Add */}
                                    <div className="grid grid-cols-2 gap-4">
                                         <div>
                                            <label className="text-[9px] text-indigo-500 font-bold block mb-1 uppercase">Unidades por Bulto</label>
                                            <div className="relative">
                                                <input 
                                                    type="number"
                                                    inputMode="numeric"
                                                    value={formData.packageSize || ''} 
                                                    onChange={e => setFormData({...formData, packageSize: parseFloat(e.target.value)})} 
                                                    placeholder="Ej: 12"
                                                    className="w-full bg-white dark:bg-slate-900 p-2 pl-8 rounded-lg text-sm font-bold text-slate-700 dark:text-white outline-none border border-indigo-100 dark:border-indigo-900 focus:border-indigo-500 transition-colors" 
                                                />
                                                <span className="material-icons absolute left-2 top-2 text-indigo-300 text-sm">layers</span>
                                            </div>
                                        </div>
                                        
                                        <div>
                                            <label className="text-[9px] text-gray-400 font-bold block mb-1 uppercase">Sumar Bultos al Stock</label>
                                            <div className="flex gap-2">
                                                <input 
                                                    type="number"
                                                    inputMode="numeric"
                                                    value={bundleInput}
                                                    onChange={e => setBundleInput(e.target.value)}
                                                    placeholder="#"
                                                    className="w-full bg-white dark:bg-slate-900 p-2 rounded-lg text-sm font-bold outline-none border border-gray-200 dark:border-slate-700 focus:border-indigo-500"
                                                />
                                                <button 
                                                    onClick={handleAddBundles}
                                                    className="bg-indigo-600 text-white w-10 rounded-lg flex items-center justify-center shadow-lg active:scale-95 transition-transform"
                                                    title="Sumar al stock"
                                                >
                                                    <span className="material-icons text-sm">add</span>
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                    
                                    {/* Helper Text */}
                                    {(formData.packageSize || 0) > 0 && bundleInput && (
                                        <div className="text-center bg-indigo-50 dark:bg-indigo-900/30 p-2 rounded-lg">
                                            <p className="text-[10px] text-indigo-600 dark:text-indigo-300 font-bold">
                                                +{parseFloat(bundleInput) * (formData.packageSize || 0)} Unidades se añadirán al stock
                                            </p>
                                        </div>
                                    )}
                                </div>

                                {/* Toggles */}
                                <div className="flex gap-4">
                                    <label className="flex items-center gap-2 cursor-pointer bg-gray-50 dark:bg-slate-800 px-4 py-3 rounded-xl flex-1 border border-transparent hover:border-indigo-100 transition-colors">
                                        <input type="checkbox" checked={formData.iva} onChange={e => setFormData({...formData, iva: e.target.checked})} className="w-5 h-5 rounded text-indigo-600 focus:ring-indigo-500" />
                                        <span className="text-xs font-bold text-gray-600 dark:text-gray-300">Aplica IVA</span>
                                    </label>
                                    <label className="flex items-center gap-2 cursor-pointer bg-gray-50 dark:bg-slate-800 px-4 py-3 rounded-xl flex-1 border border-transparent hover:border-yellow-100 transition-colors">
                                        <input type="checkbox" checked={formData.isOffer} onChange={e => setFormData({...formData, isOffer: e.target.checked})} className="w-5 h-5 rounded text-yellow-500 focus:ring-yellow-500" />
                                        <span className="text-xs font-bold text-gray-600 dark:text-gray-300">En Oferta</span>
                                    </label>
                                </div>
                            </div>
                        </div>

                        <div className="p-4 border-t border-gray-100 dark:border-slate-800 flex gap-3 bg-white dark:bg-slate-900 shrink-0 pb-20 safe-pb sm:pb-4">
                            <button onClick={() => setIsEditing(false)} className="flex-1 py-3 text-gray-500 font-bold uppercase text-xs hover:bg-gray-100 rounded-xl transition-all">Cancelar</button>
                            <button onClick={handleSaveProduct} className="flex-[2] bg-indigo-600 text-white py-3 rounded-xl font-bold uppercase text-xs shadow-lg active:scale-95 transition-all">Guardar Producto</button>
                        </div>
                    </motion.div>
                </div>
            )}

            <style>{`
                .custom-scrollbar::-webkit-scrollbar { width: 4px; }
                .custom-scrollbar::-webkit-scrollbar-thumb { background: #e2e8f0; border-radius: 10px; }
                .no-scrollbar::-webkit-scrollbar { display: none; }
            `}</style>
        </div>
    );
};

export default InventoryModule;
