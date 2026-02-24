import type { Transaction, Product, User, Customer, Supplier } from '../types';

export const normalizeZoneName = (name: string) => {
    if (!name) return 'Sin Zona';
    let norm = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    norm = norm.replace(/^(el |la |los |las |urb\.? |urbanizacion |sector |barrio |calle |av\.? |avenida )/g, "");
    return norm.trim();
};

export const capitalize = (s: string) => s.replace(/\b\w/g, l => l.toUpperCase());

export const calculateReportData = (data: {
    range: string, 
    transactions?: Transaction[], 
    products?: Product[], 
    exchangeRate: number, 
    customers?: Customer[], 
    users?: User[], 
    suppliers?: Supplier[]
}) => {
    const { 
        range, 
        transactions = [], 
        products = [], 
        exchangeRate = 1, 
        customers = [], 
        users = [], 
        suppliers = [] 
    } = data;
    
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    let currentStart = todayStart;
    let previousStart = new Date(todayStart);
    let previousEnd = new Date(todayStart);
    
    let labels: string[] = [];
    let currentPoints: number[] = [];
    let previousPoints: number[] = [];
    let projectionFactor = 1;

    if (range === 'TODAY') {
        previousStart.setDate(todayStart.getDate() - 1); 
        previousEnd = todayStart;
        
        const hours = Array.from({length: 15}, (_, i) => i + 7); 
        labels = hours.map(h => `${h}:00`);
        currentPoints = new Array(15).fill(0);
        previousPoints = new Array(15).fill(0);

        const currentHour = now.getHours();
        const elapsedHours = Math.max(1, currentHour - 7);
        projectionFactor = elapsedHours > 0 ? (15 / elapsedHours) : 1;

    } else if (range === 'WEEK') {
        currentStart = new Date(todayStart);
        currentStart.setDate(todayStart.getDate() - 6); 
        
        previousStart = new Date(currentStart);
        previousStart.setDate(currentStart.getDate() - 7); 
        previousEnd = currentStart;

        const days = ['Dom','Lun','Mar','Mie','Jue','Vie','Sab'];
        labels = [];
        for(let i=0; i<7; i++) {
            const d = new Date(currentStart);
            d.setDate(d.getDate() + i);
            labels.push(days[d.getDay()]);
        }
        currentPoints = new Array(7).fill(0);
        previousPoints = new Array(7).fill(0);
        
        projectionFactor = 7 / (now.getDay() === 0 ? 7 : now.getDay());

    } else if (range === 'MONTH') {
        currentStart = new Date(now.getFullYear(), now.getMonth(), 1);
        previousStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        previousEnd = currentStart;

        labels = ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4', 'Sem 5'];
        currentPoints = new Array(5).fill(0);
        previousPoints = new Array(5).fill(0);

        const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        projectionFactor = daysInMonth / now.getDate();
    } else {
        currentStart = new Date(now.getFullYear(), 0, 1);
        previousStart = new Date(now.getFullYear() - 1, 0, 1);
        previousEnd = currentStart;
        
        labels = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
        currentPoints = new Array(12).fill(0);
        previousPoints = new Array(12).fill(0);
        projectionFactor = 12 / (now.getMonth() + 1);
    }

    const currentTxs: Transaction[] = [];
    const previousTxs: Transaction[] = [];

    (transactions || []).forEach((t: Transaction) => {
        if (t.status !== 'COMPLETED') return;
        const tDate = new Date(t.date);
        
        if (tDate >= currentStart && tDate <= now) {
            currentTxs.push(t);
            
            if (range === 'TODAY') {
                const h = tDate.getHours();
                if (h >= 7 && h <= 21) currentPoints[h - 7] += t.total;
            } else if (range === 'WEEK') {
                const diffTime = Math.abs(tDate.getTime() - currentStart.getTime());
                const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24)); 
                if(diffDays < 7 && diffDays >= 0) currentPoints[diffDays] += t.total;
            } else if (range === 'MONTH') {
                const d = tDate.getDate();
                const weekIdx = Math.floor((d - 1) / 7);
                if(currentPoints[weekIdx] !== undefined) currentPoints[weekIdx] += t.total;
            } else {
                currentPoints[tDate.getMonth()] += t.total;
            }

        } else if (tDate >= previousStart && tDate < previousEnd) {
            previousTxs.push(t);

            if (range === 'TODAY') {
                const h = tDate.getHours();
                if (h >= 7 && h <= 21) previousPoints[h - 7] += t.total;
            } else if (range === 'WEEK') {
                const diffTime = Math.abs(tDate.getTime() - previousStart.getTime());
                const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
                if(diffDays < 7 && diffDays >= 0) previousPoints[diffDays] += t.total;
            } else if (range === 'MONTH') {
                const d = tDate.getDate();
                const weekIdx = Math.floor((d - 1) / 7);
                if(previousPoints[weekIdx] !== undefined) previousPoints[weekIdx] += t.total;
            } else {
                previousPoints[tDate.getMonth()] += t.total;
            }
        }
    });

    const totalSalesBs = currentTxs.reduce((acc, t) => acc + t.total, 0);
    const previousSalesBs = previousTxs.reduce((acc, t) => acc + t.total, 0);
    
    const safeProjectionFactor = Math.min(projectionFactor, range === 'YEAR' ? 12 : 4); 
    const projectedSalesBs = totalSalesBs > 0 ? totalSalesBs * safeProjectionFactor : 0;

    let growthPercent = 0;
    if (previousSalesBs > 0) {
        growthPercent = ((totalSalesBs - previousSalesBs) / previousSalesBs) * 100;
    } else if (totalSalesBs > 0) {
        growthPercent = 100;
    }

    const productSalesCount: Record<string, {name: string, qty: number, total: number, cost: number}> = {};
    const clientStats: Record<string, any> = {};
    const paymentStats: Record<string, number> = {};
    let totalPayments = 0;
    let totalCostBs = 0;

    const salesByDept: Record<string, number> = {};
    const salesBySupplier: Record<string, number> = {};
    const salesByZoneMap: Record<string, number> = {};
    const salesBySeller: Record<string, number> = {};
    
    // SHIFT ANALYSIS MAP
    const shiftsMap: Record<string, { id: string, start: string, end: string, count: number, total: number, sellers: Set<string> }> = {};

    const soldProductIds = new Set<number>();
    
    currentTxs.forEach(t => {
        const txRate = t.exchangeRateSnapshot || 1;
        
        // --- SHIFT GROUPING ---
        const sid = t.shiftId || 'NO_TURNO';
        if (!shiftsMap[sid]) {
            shiftsMap[sid] = { id: sid, start: t.date, end: t.date, count: 0, total: 0, sellers: new Set() };
        }
        shiftsMap[sid].count += 1;
        shiftsMap[sid].total += t.total;
        shiftsMap[sid].sellers.add(users.find((u: User) => u.id === t.sellerId)?.username || 'Sistema');
        // Update start/end times
        if (new Date(t.date) < new Date(shiftsMap[sid].start)) shiftsMap[sid].start = t.date;
        if (new Date(t.date) > new Date(shiftsMap[sid].end)) shiftsMap[sid].end = t.date;
        // ----------------------

        t.payments.forEach(p => {
            const amt = (p.type.includes('USD') || p.type === 'ZELLE') ? p.amount * txRate : p.amount;
            paymentStats[p.type] = (paymentStats[p.type] || 0) + amt;
            totalPayments += amt;
        });

        const cid = t.customer ? t.customer.id : 'Gen';
        if(!clientStats[cid]) {
            clientStats[cid] = { 
                name: t.customer?.name || 'General', 
                docId: t.customer?.docId || '',
                total: 0, 
                count: 0,
                last: new Date(t.date).toLocaleDateString()
            };
        }
        clientStats[cid].total += t.total;
        clientStats[cid].count += 1;

        const sellerName = users.find((u: User) => u.id === t.sellerId)?.username || 'Sistema';
        salesBySeller[sellerName] = (salesBySeller[sellerName] || 0) + t.total;

        const realCustomer = customers.find((c: Customer) => c.id === t.customer?.id);
        const rawZone = realCustomer?.zone || t.customer?.zone || 'Sin Zona';
        
        const normalizedZone = normalizeZoneName(rawZone);
        salesByZoneMap[normalizedZone] = (salesByZoneMap[normalizedZone] || 0) + t.total;

        t.items.forEach(item => {
            soldProductIds.add(item.id);
            const itemTotalBs = (item.appliedPrice || item.price * txRate) * item.quantity;
            const itemCostBs = (item.cost * txRate * item.quantity);
            
            totalCostBs += itemCostBs;
            
            if(!productSalesCount[item.id]) productSalesCount[item.id] = { name: item.name, qty: 0, total: 0, cost: 0 };
            productSalesCount[item.id].qty += item.quantity;
            productSalesCount[item.id].total += itemTotalBs;
            productSalesCount[item.id].cost += itemCostBs;

            const p = products.find((prod: Product) => prod.id === item.id);
            if(p) {
                salesByDept[p.department] = (salesByDept[p.department] || 0) + itemTotalBs;
                const supName = suppliers.find((s: Supplier) => s.id === p.supplierId)?.name || 'Sin Proveedor';
                salesBySupplier[supName] = (salesBySupplier[supName] || 0) + itemTotalBs;
            }
        });
    });

    const lowRotationProducts = (products || [])
        .filter((p: Product) => p.stock > 0 && !soldProductIds.has(p.id))
        .sort((a: Product, b: Product) => (b.cost * b.stock) - (a.cost * a.stock))
        .slice(0, 50);

    const profitabilityList = Object.values(productSalesCount).map(p => ({
        name: p.name,
        qty: p.qty,
        total: p.total,
        profit: p.total - p.cost,
        margin: p.total > 0 ? ((p.total - p.cost) / p.total) * 100 : 0
    })).sort((a, b) => b.profit - a.profit);

    const topProducts = Object.values(productSalesCount).sort((a,b) => b.qty - a.qty).slice(0, 5);
    const topClients = Object.values(clientStats).sort((a: any,b: any) => b.total - a.total).slice(0, 5);
    const allClients = Object.values(clientStats).sort((a: any,b: any) => b.total - a.total); 

    const departmentsReport = Object.entries(salesByDept).map(([name, amount]) => ({name, amount})).sort((a,b) => b.amount - a.amount);
    const suppliersReport = Object.entries(salesBySupplier).map(([name, amount]) => ({name, amount})).sort((a,b) => b.amount - a.amount);
    const sellersReport = Object.entries(salesBySeller).map(([name, amount]) => ({name, amount})).sort((a,b) => b.amount - a.amount);
    
    const zonesReport = Object.entries(salesByZoneMap)
        .map(([key, amount]) => ({name: capitalize(key), amount}))
        .sort((a,b) => b.amount - a.amount);
    
    const paymentMethods = Object.entries(paymentStats).map(([name, amount]) => ({
        name: name.replace('_', ' '), 
        percentage: totalPayments > 0 ? Math.round((amount/totalPayments)*100) : 0,
        color: name.includes('USD') ? 'bg-emerald-500' : 'bg-indigo-500'
    })).sort((a,b) => b.percentage - a.percentage);

    const inventoryTotalCost = (products || []).reduce((acc: number, p: Product) => acc + (p.cost * exchangeRate * p.stock), 0);
    const inventoryTotalRetail = (products || []).reduce((acc: number, p: Product) => acc + (p.price * exchangeRate * p.stock), 0);

    const newProducts = (products || []).filter((p: Product) => p.id >= currentStart.getTime());
    const newCustomers = (customers || []).filter((c: Customer) => c.id >= currentStart.getTime());

    const shiftsReport = Object.values(shiftsMap).map(s => ({
        id: s.id,
        start: s.start,
        end: s.end,
        count: s.count,
        total: s.total,
        sellers: Array.from(s.sellers).join(', ')
    })).sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());

    return {
        totalSalesBs,
        previousSalesBs,
        growthPercent,
        projectedSalesBs,
        profitBs: totalSalesBs - totalCostBs,
        avgTicketBs: currentTxs.length > 0 ? totalSalesBs / currentTxs.length : 0,
        transactions: currentTxs.length,
        chartLabels: labels,
        currentPoints,
        previousPoints,
        topProducts,
        topClients,
        allClients,
        lowRotationProducts,
        profitabilityList,
        departmentsReport,
        suppliersReport,
        sellersReport,
        zonesReport,
        paymentMethods,
        newProducts,
        newCustomers,
        currentTxs,
        shiftsReport, 
        inventoryStats: {
            totalCostBs: inventoryTotalCost,
            totalRetailBs: inventoryTotalRetail
        }
    };
};
