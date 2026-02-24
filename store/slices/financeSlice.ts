
import { StateCreator } from 'zustand';
import { StoreState, FinanceSlice } from '../storeTypes';
import { db } from '../../db';
import { TimeEntry, Payslip, JournalEntry, FixedAsset } from '../../types';
import { CloudSyncService } from '../../services/CloudSyncService';

export const createFinanceSlice: StateCreator<StoreState, [], [], FinanceSlice> = (set, get) => ({
    expenses: [],
    accounts: [],
    journalEntries: [],
    fixedAssets: [],
    receivables: [],
    purchaseOrders: [],
    timeEntries: [],
    workShifts: [],
    employeeTasks: [],
    commissionRules: [],
    payrollPeriods: [],
    currentPayslips: [],

    addExpense: async (ex) => { 
        const id = await db.expenses.add(ex);
        set(state => ({ expenses: [...state.expenses, { ...ex, id: Number(id) }] }));
        
        // Sync
        await CloudSyncService.addToQueue('EXPENSE_UPDATE', ex);
        get().startCloudSync();
    },
    deleteExpense: async (id) => { 
        await db.expenses.delete(id);
        set(state => ({ expenses: state.expenses.filter(e => e.id !== id) }));
    },
    addPurchaseOrder: async (po) => {
        await db.purchaseOrders.add(po);
        for (const item of po.items) {
            // Fetch fresh from DB to ensure accuracy
            const product = await db.products.get(item.id);
            if (product) {
                // Ignore negative stock for WAC calculation to avoid skewed costs
                const currentStock = Math.max(0, product.stock);
                const totalQty = currentStock + item.quantity;
                
                const newAvgCost = totalQty > 0 
                    ? ((currentStock * product.cost) + (item.quantity * item.cost)) / totalQty 
                    : item.cost;
                
                // Actual stock update includes the physical addition, even if it was negative before
                await db.products.update(product.id, { stock: product.stock + item.quantity, cost: newAvgCost });
            }
        }
        const updatedProducts = await db.products.toArray();
        set(state => ({ 
            purchaseOrders: [...state.purchaseOrders, po],
            products: updatedProducts
        }));
        
        // Sync
        await CloudSyncService.addToQueue('PURCHASE_ORDER', po);
        get().startCloudSync();
    },

    // Accounting
    loadAccounting: async () => {
        const accounts = await db.accounts.toArray();
        const journal = await db.journal.toArray();
        const assets = await db.fixedAssets.toArray();
        set({ accounts, journalEntries: journal, fixedAssets: assets });
    },
    addAccount: async (acc) => { 
        await db.accounts.add(acc); 
        get().loadAccounting(); 
        
        // Sync
        await CloudSyncService.addToQueue('ACCOUNT_UPDATE', acc);
        get().startCloudSync();
    },
    updateAccount: async (acc) => { 
        await db.accounts.update(acc.id, acc); 
        get().loadAccounting(); 
        
        // Sync
        await CloudSyncService.addToQueue('ACCOUNT_UPDATE', acc);
        get().startCloudSync();
    },
    deleteAccount: async (id) => { await db.accounts.delete(id); get().loadAccounting(); },
    addJournalEntry: async (entry) => { 
        await db.journal.add(entry); 
        get().loadAccounting();
        
        // Sync
        await CloudSyncService.addToQueue('JOURNAL_ENTRY', entry);
        get().startCloudSync();
    },
    updateJournalEntry: async (entry) => { await db.journal.update(entry.id, entry); get().loadAccounting(); },
    addFixedAsset: async (asset) => { await db.fixedAssets.add(asset); get().loadAccounting(); },
    updateFixedAsset: async (asset) => { await db.fixedAssets.update(asset.id, asset); get().loadAccounting(); },
    depreciateAsset: async (asset, amount, date) => {
        const entry: JournalEntry = {
            id: Date.now(),
            date,
            concept: `Depreciación ${asset.name}`,
            type: 'DIARIO',
            total: amount,
            user: 'Sistema',
            details: [
                { accountId: asset.expenseAccountId, accountCode: '6...', accountName: 'Gasto Depreciación', debit: amount, credit: 0, description: '' },
                { accountId: asset.depreciationAccountId, accountCode: '1...', accountName: 'Depreciación Acumulada', debit: 0, credit: amount, description: '' }
            ],
            correlative: ''
        };
        await get().addJournalEntry(entry);
        await get().updateFixedAsset({ 
            ...asset, 
            accumulatedDepreciation: asset.accumulatedDepreciation + amount,
            currentValue: asset.currentValue - amount 
        });
    },
    addTaxRetention: async (ret) => {
        const correlative = `${new Date().getFullYear()}${new Date().getMonth()+1}000${Date.now().toString().slice(-4)}`;
        const fullRet = { ...ret, id: Date.now(), correlative };
        await db.retentions.add(fullRet);
        return fullRet;
    },
    loadAccounts: async () => {
        const receivables = await db.receivables.toArray();
        set({ receivables });
    },

    // HR
    clockIn: async (user) => {
        const entry: TimeEntry = { id: Date.now(), userId: user.id, userName: user.username, checkIn: new Date().toISOString(), status: 'OPEN', isLate: false };
        await db.timeEntries.add(entry);
        set(state => ({ timeEntries: [entry, ...state.timeEntries] }));
    },
    clockOut: async (user) => {
        const entry = get().timeEntries.find(e => e.userId === user.id && e.status === 'OPEN');
        if (entry) {
            await db.timeEntries.update(entry.id, { checkOut: new Date().toISOString(), status: 'CLOSED' });
            set(state => ({ timeEntries: state.timeEntries.map(e => e.id === entry.id ? { ...e, status: 'CLOSED', checkOut: new Date().toISOString() } : e) }));
        }
    },
    loadTimeEntries: async () => {
        const entries = await db.timeEntries.orderBy('checkIn').reverse().limit(100).toArray();
        set({ timeEntries: entries });
    },
    loadWorkShifts: async () => {
        const shifts = await db.workShifts.toArray();
        set({ workShifts: shifts });
    },
    addWorkShift: async (shift) => { await db.workShifts.put(shift); get().loadWorkShifts(); },
    deleteWorkShift: async (id) => { await db.workShifts.delete(id); get().loadWorkShifts(); },
    loadCommissionRules: async () => {
        const rules = await db.commissionRules.toArray();
        set({ commissionRules: rules });
    },
    addCommissionRule: async (rule) => { await db.commissionRules.put(rule); get().loadCommissionRules(); },
    deleteCommissionRule: async (id) => { await db.commissionRules.delete(id); get().loadCommissionRules(); },
    loadEmployeeTasks: async () => {
        const tasks = await db.employeeTasks.toArray();
        set({ employeeTasks: tasks });
    },
    addEmployeeTask: async (task) => { await db.employeeTasks.add(task); get().loadEmployeeTasks(); },
    updateEmployeeTask: async (task) => { await db.employeeTasks.update(task.id, task); get().loadEmployeeTasks(); },
    deleteEmployeeTask: async (id) => { await db.employeeTasks.delete(id); get().loadEmployeeTasks(); },

    // Payroll
    loadPayroll: async () => {
        const periods = await db.payrollPeriods.orderBy('startDate').reverse().toArray();
        set({ payrollPeriods: periods });
    },
    createPayrollPeriod: async (period) => {
        const id = await db.payrollPeriods.add(period);
        const users = get().users.filter(u => u.active);
        const payslips: Payslip[] = users.map(u => ({
            id: Date.now() + u.id,
            periodId: Number(id),
            userId: u.id,
            employeeName: u.fullName,
            employeeDocId: u.docId || '',
            employeeSSN: u.ssn || '',
            employeePosition: u.roleName,
            employeeSeniority: u.seniorityDate || new Date().toISOString(),
            employeeBankAccount: u.bankAccount || '',
            baseSalary: u.baseSalary || 0,
            overtimeAmount: 0,
            commissions: 0,
            bonuses: 0,
            foodAllowance: 0,
            otherAccruals: 0,
            ssContribution: 0,
            unemploymentContribution: 0,
            housingContribution: 0,
            taxRetention: 0,
            advances: 0,
            otherDeductions: 0,
            totalAccrued: u.baseSalary || 0,
            totalDeducted: 0,
            netPay: u.baseSalary || 0,
            status: 'PENDING',
            exchangeRateSnapshot: get().exchangeRate
        }));
        await db.payslips.bulkAdd(payslips);
        get().loadPayroll();
    },
    loadPayslips: async (periodId) => {
        const payslips = await db.payslips.where('periodId').equals(periodId).toArray();
        set({ currentPayslips: payslips });
    },
    updatePayslip: async (payslip) => {
        await db.payslips.update(payslip.id, payslip);
        get().loadPayslips(payslip.periodId);
    },
    deletePayrollPeriod: async (id) => {
        await db.payrollPeriods.delete(id);
        await db.payslips.where('periodId').equals(id).delete();
        get().loadPayroll();
    },
    payPayslip: async (payslip) => {
        await db.payslips.update(payslip.id, { status: 'PAID' });
        await get().addExpense({
            id: Date.now(),
            description: `Nómina: ${payslip.employeeName}`,
            amount: payslip.netPay / (payslip.exchangeRateSnapshot || 1),
            category: 'Nómina',
            date: new Date().toISOString(),
            user: 'Sistema'
        });
        get().loadPayslips(payslip.periodId);
    },
    recalculatePayslipCommission: async (payslip, startDate, endDate) => {
        const { commissionRules } = get();
        const user = await db.users.get(payslip.userId);
        if (!user) return 0;
        const start = new Date(startDate); start.setHours(0,0,0,0);
        const end = new Date(endDate); end.setHours(23,59,59,999);
        const txs = await db.transactions.where('date').between(start.toISOString(), end.toISOString(), true, true).filter(t => t.sellerId === user.id && t.status === 'COMPLETED').toArray();
        let totalSalesUsd = 0; let totalSalesBs = 0;
        txs.forEach(t => { const rate = t.exchangeRateSnapshot || 1; totalSalesUsd += t.total / rate; totalSalesBs += t.total; });
        let appliedRate = user.commissionRate || 0;
        if (user.commissionRuleId) {
            const rule = commissionRules.find(r => r.id === user.commissionRuleId);
            if (rule && rule.tiers.length > 0) {
                const sortedTiers = [...rule.tiers].sort((a,b) => b.minAmount - a.minAmount);
                const tier = sortedTiers.find(t => totalSalesUsd >= t.minAmount);
                if (tier) appliedRate = tier.percentage; else appliedRate = 0;
            }
        }
        return parseFloat((totalSalesBs * (appliedRate / 100)).toFixed(2));
    },
});
