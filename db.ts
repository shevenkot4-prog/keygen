
import Dexie, { Table } from 'dexie';
import type { 
    Product, Transaction, User, AuditLog, CompanySettings, Supplier, Customer, Expense, Role, 
    StockMovement, TimeEntry, KnowledgeEntry, CreationEntry, PurchaseOrder, AccountingAccount, 
    JournalEntry, PayrollPeriod, Payslip, AccountReceivable, AccountPayable, RegisteredCompany, 
    FixedAsset, TaxRetention, WorkShift, CommissionRule, EmployeeTask, SyncQueueItem,
    WebOrder
} from './types';

class NexusDB extends Dexie {
  products!: Table<Product>;
  transactions!: Table<Transaction>;
  users!: Table<User>;
  roles!: Table<Role>; 
  auditLogs!: Table<AuditLog>;
  settings!: Table<CompanySettings>;
  suppliers!: Table<Supplier>;
  receivables!: Table<AccountReceivable>;
  payables!: Table<AccountPayable>;
  customers!: Table<Customer>;
  expenses!: Table<Expense>;
  movements!: Table<StockMovement>;
  timeEntries!: Table<TimeEntry>;
  knowledge!: Table<KnowledgeEntry>;
  creations!: Table<CreationEntry>;
  purchaseOrders!: Table<PurchaseOrder>;
  accounts!: Table<AccountingAccount>;
  journal!: Table<JournalEntry>;
  payrollPeriods!: Table<PayrollPeriod>;
  payslips!: Table<Payslip>;
  registeredCompanies!: Table<RegisteredCompany>;
  fixedAssets!: Table<FixedAsset>;
  retentions!: Table<TaxRetention>;
  workShifts!: Table<WorkShift>;
  commissionRules!: Table<CommissionRule>;
  employeeTasks!: Table<EmployeeTask>;
  syncQueue!: Table<SyncQueueItem>;
  webOrders!: Table<WebOrder>;

  constructor() {
    super('NexusDB');
    (this as any).version(14).stores({
      products: '++id, sku, name, department, supplierId',
      transactions: 'id, date, status, customer.id, shiftId',
      users: '++id, username, roleId',
      roles: '++id, name',
      auditLogs: '++id, date, type, user',
      settings: '++id, companyId',
      suppliers: '++id, name, rif',
      receivables: '++id, customerId, status',
      payables: '++id, supplierId, status',
      customers: '++id, name, docId',
      expenses: '++id, date, category',
      movements: '++id, date, type',
      timeEntries: '++id, userId, status, checkIn',
      knowledge: '++id, category',
      creations: '++id, type, createdAt',
      purchaseOrders: '++id, date, supplierId, status',
      accounts: '++id, code, name',
      journal: '++id, date, type',
      payrollPeriods: '++id, startDate, status',
      payslips: '++id, periodId, userId',
      registeredCompanies: '++id, companyId',
      fixedAssets: '++id, name, status',
      retentions: '++id, period, correlative',
      workShifts: '++id, name',
      commissionRules: '++id, name',
      employeeTasks: '++id, assignedToUserId, status, dueDate',
      syncQueue: '++id, type, status, createdAt',
      webOrders: 'id, status, createdAt'
    });
  }
}

export const db = new NexusDB();

export const getTransactionsByDateRange = async (startDate: string, endDate: string): Promise<Transaction[]> => {
    return await db.transactions
        .where('date')
        .between(startDate, endDate, true, true)
        .toArray();
};

export const getDashboardStats = async () => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const yesterdayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toISOString();
    const yesterdayEnd = todayStart;

    let todaySales = 0;
    let todayCount = 0;
    let yesterdaySales = 0;

    await db.transactions.where('date').aboveOrEqual(todayStart).each(tx => {
        if (tx.status === 'COMPLETED') {
            todaySales += tx.total;
            todayCount++;
        }
    });

    await db.transactions.where('date').between(yesterdayStart, yesterdayEnd).each(tx => {
        if (tx.status === 'COMPLETED') {
            yesterdaySales += tx.total;
        }
    });

    return { todaySales, todayCount, yesterdaySales };
};

export const seedDatabase = async () => {
    try {
        await db.roles.bulkPut([
            { id: 1, name: 'Administrador', isSystem: true, permissions: [] },
            { id: 2, name: 'Cajero', isSystem: false, permissions: ['POS_ACCESS', 'POS_CHARGE', 'POS_CLOSE_SHIFT', 'SHORTCUT_ZEN', 'SHORTCUT_CALC', 'DASHBOARD_CONVERTER_USE'] },
            { id: 3, name: 'Inventario', isSystem: false, permissions: ['INVENTORY_VIEW', 'INVENTORY_MANAGE', 'MOVEMENTS_MANAGE', 'SHORTCUT_ZEN', 'SHORTCUT_CALC'] }
        ]);
        
        const adminExists = await db.users.where('username').equals('admin').first();
        if (!adminExists) {
            await db.users.add({
                username: 'admin',
                pin: '1234',
                fullName: 'Administrador Sistema',
                roleId: 1,
                roleName: 'Administrador',
                active: true
            } as User);
        }

        const settingsCount = await db.settings.count();
        if (settingsCount === 0) {
            await db.settings.add({
                companyId: 'DEFAULT',
                name: 'Mi Empresa C.A.',
                address: 'Ciudad, Pais',
                rif: 'J-00000000-0',
                ivaRate: 16,
                currencyMode: 'VES',
                printerType: 'SYSTEM'
            } as CompanySettings);
        }

        const companyCount = await db.registeredCompanies.count();
        if (companyCount === 0) {
            const currentSettings = await db.settings.orderBy('id').first();
            await db.registeredCompanies.add({
                companyId: currentSettings?.companyId || 'DEFAULT',
                name: currentSettings?.name || 'Mi Empresa C.A.',
                status: 'ACTIVE',
                licenseKey: 'TRIAL',
                maxUsers: 5
            });
        }

        const productCount = await db.products.count();
        if (productCount === 0) {
            await db.products.bulkAdd([
                {
                    id: 1,
                    sku: 'TEC-001',
                    name: 'Laptop Pro 15"',
                    description: 'Laptop de alto rendimiento.',
                    price: 1200,
                    priceWholesale: 1100,
                    wholesaleMinCount: 3,
                    cost: 950,
                    stock: 10,
                    minStock: 2,
                    maxStock: 20,
                    department: 'Tecnología',
                    iva: true,
                    isOffer: false,
                    image: 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=500&auto=format&fit=crop&q=60',
                    supplierId: 0,
                    markup1: 26.31
                }
            ]);
        }
    } catch (e) {
        console.error("Error during database seeding:", e);
    }
};
