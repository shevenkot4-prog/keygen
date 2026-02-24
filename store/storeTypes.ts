import type { 
    User, Product, Transaction, CompanySettings, ToastNotification, ConfirmOptions, PromptOptions, 
    Role, Permission, AuditLog, AuditType, Expense, Customer, Supplier, ParkedOrder, StockMovement,
    TimeEntry, WorkShift, CommissionRule, EmployeeTask, PayrollPeriod, Payslip, 
    PurchaseOrder, AccountingAccount, JournalEntry, FixedAsset, TaxRetention, AccountReceivable,
    ChatMessage, WebOrder
} from '../types';

export interface AuthSlice {
    currentUser: User | null;
    users: User[];
    roles: Role[];
    setCurrentUser: (user: User | null) => void;
    addUser: (user: User) => Promise<void>;
    updateUser: (user: User) => Promise<void>;
    deleteUser: (id: number) => Promise<void>;
    addRole: (role: Role) => Promise<void>;
    updateRole: (role: Role) => Promise<void>;
    deleteRole: (id: number) => Promise<void>;
    checkPermission: (permission: Permission) => boolean;
}

export interface InventorySlice {
    products: Product[];
    stockMovements: StockMovement[];
    addProduct: (product: Product) => Promise<void>;
    updateProduct: (product: Product) => Promise<void>;
    deleteProduct: (id: number) => Promise<void>;
    addStockMovement: (movement: StockMovement) => Promise<void>;
    loadStockMovements: () => Promise<void>;
    clearProductsAndStock: () => Promise<void>;
}

export interface PosSlice {
    transactions: Transaction[];
    activeCartId: string;
    parkedOrders: Record<string, ParkedOrder>;
    cashDrawer: { isOpen: boolean; shiftId: string; startTime: string; baseAmountBs: number; baseAmountUsd: number } | null;
    addToCart: (product: Product, quantity?: number) => void;
    switchCart: (id: string) => void;
    updateCartQuantity: (itemId: number, delta: number) => void;
    removeItemFromCart: (itemId: number) => void;
    clearCart: () => void;
    setCustomerForActiveCart: (customer: Customer) => void;
    parkCurrentOrder: (id: string) => void;
    deleteParkedOrder: (id: string) => void;
    addTransaction: (tx: Transaction) => Promise<void>;
    voidTransaction: (id: string, reason: string, user: string) => Promise<void>;
    incrementCorrelative: (type: 'FACTURA' | 'NOTA_ENTREGA') => Promise<void>;
    openShift: (bs: number, usd: number) => Promise<void>;
    closeShift: () => Promise<void>;
    loadTransactionsByRange: (start?: string, end?: string) => Promise<void>;
    clearTransactions: () => Promise<void>;
}

export interface CrmSlice {
    customers: Customer[];
    suppliers: Supplier[];
    addCustomer: (c: Customer) => Promise<void>;
    updateCustomer: (c: Customer) => Promise<void>;
    deleteCustomer: (id: number) => Promise<void>;
    addSupplier: (s: Supplier) => Promise<void>;
    deleteSupplier: (id: number) => Promise<void>;
    payCustomerDebt: (customerId: number, amount: number, method: string, ref: string) => Promise<void>;
}

export interface FinanceSlice {
    expenses: Expense[];
    accounts: AccountingAccount[];
    journalEntries: JournalEntry[];
    fixedAssets: FixedAsset[];
    receivables: AccountReceivable[];
    purchaseOrders: PurchaseOrder[];
    timeEntries: TimeEntry[];
    workShifts: WorkShift[];
    employeeTasks: EmployeeTask[];
    commissionRules: CommissionRule[];
    payrollPeriods: PayrollPeriod[];
    currentPayslips: Payslip[];
    
    addExpense: (ex: Expense) => Promise<void>;
    deleteExpense: (id: number) => Promise<void>;
    addPurchaseOrder: (po: PurchaseOrder) => Promise<void>;
    
    // Accounting
    loadAccounting: () => Promise<void>;
    addAccount: (acc: AccountingAccount) => Promise<void>;
    updateAccount: (acc: AccountingAccount) => Promise<void>;
    deleteAccount: (id: number) => Promise<void>;
    addJournalEntry: (entry: JournalEntry) => Promise<void>;
    updateJournalEntry: (entry: JournalEntry) => Promise<void>;
    addFixedAsset: (asset: FixedAsset) => Promise<void>;
    updateFixedAsset: (asset: FixedAsset) => Promise<void>;
    depreciateAsset: (asset: FixedAsset, amount: number, date: string) => Promise<void>;
    addTaxRetention: (ret: TaxRetention) => Promise<TaxRetention>;
    loadAccounts: () => Promise<void>;

    // HR
    clockIn: (user: User) => Promise<void>;
    clockOut: (user: User) => Promise<void>;
    loadTimeEntries: () => Promise<void>;
    loadWorkShifts: () => Promise<void>;
    addWorkShift: (shift: WorkShift) => Promise<void>;
    deleteWorkShift: (id: number) => Promise<void>;
    loadCommissionRules: () => Promise<void>;
    addCommissionRule: (rule: CommissionRule) => Promise<void>;
    deleteCommissionRule: (id: number) => Promise<void>;
    loadEmployeeTasks: () => Promise<void>;
    addEmployeeTask: (task: EmployeeTask) => Promise<void>;
    updateEmployeeTask: (task: EmployeeTask) => Promise<void>;
    deleteEmployeeTask: (id: number) => Promise<void>;
    
    // Payroll
    loadPayroll: () => Promise<void>;
    createPayrollPeriod: (period: PayrollPeriod) => Promise<void>;
    loadPayslips: (periodId: number) => Promise<void>;
    updatePayslip: (payslip: Payslip) => Promise<void>;
    deletePayrollPeriod: (id: number) => Promise<void>;
    payPayslip: (payslip: Payslip) => Promise<void>;
    recalculatePayslipCommission: (payslip: Payslip, start: string, end: string) => Promise<number>;
}

export interface SystemSlice {
    isLoading: boolean;
    toasts: ToastNotification[];
    confirmModal: ConfirmOptions | null;
    promptModal: PromptOptions | null;
    isDockHidden: boolean;
    showGlobalCalculator: boolean;
    isZenMode: boolean;
    isTrainingMode: boolean;
    
    companySettings: CompanySettings | null;
    exchangeRate: number;
    rateCurrency: 'USD' | 'EUR';
    currencyMode: 'VES' | 'USD';
    deviceFingerprint: string;
    licenseStatus: 'ACTIVE' | 'TRIAL' | 'EXPIRED';
    licenseToken: string | null; 
    daysRemaining: number;
    generatedLicenseKey: string;
    
    timeOffset: number; 
    
    customBackHandler: (() => boolean) | null;
    setCustomBackHandler: (handler: (() => boolean) | null) => void;

    remoteOrders: WebOrder[];
    isKioskMode: boolean;
    kioskAccessibilityMode: boolean;
    kioskLanguage: 'ES' | 'EN';
    assistantPrompt: string;
    chatMessages: ChatMessage[];
    dashboardMetrics: {
        todaySales: number;
        todayCount: number;
        trend: 'UP' | 'DOWN' | 'FLAT';
        percentage: number;
    };

    auditLogs: AuditLog[];
    logAudit: (title: string, details: string, type: AuditType, referenceId?: string) => Promise<void>;

    initialize: () => Promise<void>;
    showToast: (message: string, type?: 'SUCCESS' | 'ERROR' | 'INFO') => void;
    closeConfirm: () => void;
    closePrompt: () => void;
    setExchangeRate: (rate: number) => void;
    setCurrencyMode: (mode: 'VES' | 'USD') => void;
    toggleDarkMode: () => void;
    vibrate: (ms: number) => void;
    playSound: (type: string) => void;
    requestNotificationPermission: () => Promise<boolean>;
    
    updateSettings: (settings: CompanySettings) => Promise<void>;
    verifyCompanyRegistration: (id: string) => Promise<boolean>;
    registerNewCompany: (data: any) => Promise<boolean>;
    activateLicense: (key: string) => Promise<boolean>;
    createBackup: (password: string) => Promise<void>;
    restoreBackup: (file: File, pass: string) => Promise<boolean>;
    clearGeneratedLicense: () => void;
    
    toggleGlobalCalculator: () => void;
    setZenMode: (enabled: boolean) => void;
    setTrainingMode: (enabled: boolean) => void;
    refreshDashboard: () => Promise<void>;
    
    setKioskMode: (enabled: boolean) => void;
    setKioskAccessibility: (enabled: boolean) => void;
    setKioskLanguage: (lang: 'ES' | 'EN') => void;
    setAssistantPrompt: (prompt: string) => void;
    addChatMessage: (msg: ChatMessage) => void;
    setDockHidden: (hidden: boolean) => void;
    
    generateEcommerceSite: () => Promise<string>;
    startCloudSync: () => Promise<void>;
    loadRemoteOrders: () => Promise<void>;
    placeRemoteOrder: (order: Partial<WebOrder>) => Promise<void>;
    importRemoteOrder: (order: WebOrder) => Promise<void>;
    deleteRemoteOrder: (id: string) => Promise<void>;
    fetchExchangeRate: (currency?: 'USD' | 'EUR') => Promise<void>;
    syncTimeWithServer: () => Promise<void>;
    checkForUpdates: () => Promise<void>;
}

export type StoreState = AuthSlice & InventorySlice & PosSlice & CrmSlice & FinanceSlice & SystemSlice;