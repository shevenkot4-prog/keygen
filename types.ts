
export interface ConfirmOptions {
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    neutralText?: string; // NEW: Added support for a third option (e.g. Euro)
    onConfirm: () => void;
    onCancel?: () => void;
    onNeutral?: () => void; // NEW: Handler for the third option
}

export type ViewName = 'dashboard' | 'pos' | 'inventory' | 'catalog' | 'reports' | 'history' | 'audit' | 'settings' | 'contacts' | 'expenses' | 'movements' | 'team' | 'assistant' | 'receivables' | 'purchases' | 'accounting' | 'payroll' | 'owner' | 'help' | 'waiter' | 'keygen';

export type ProductType = 'SIMPLE' | 'COMPOSITE';

export type LicensePlan = 'DEMO' | 'SILVER' | 'GOLD' | 'DIAMOND';

export interface TerminalConfig {
    enabled: boolean;
    type: 'SERIAL' | 'IP';
    address: string; // COM port or IP
    port?: number;
    protocol: 'ISO8583' | 'SIMPLE_SERIAL' | 'LOCAL_PROVIDER';
}

export interface Product {
    id: number;
    sku: string;
    additionalSkus?: string[];
    name: string;
    description?: string;
    type?: ProductType; 
    composition?: ProductComposition[]; 
    price: number;
    lastPrice?: number;
    priceWholesale: number;
    wholesaleMinCount?: number;
    cost: number;
    averageCost?: number;
    stock: number;
    minStock?: number;
    maxStock?: number;
    department: string;
    iva: boolean;
    isOffer: boolean;
    isWeighable?: boolean; 
    image?: string;
    supplierId?: number;
    packageSize?: number;
    markup1?: number;
    markup2?: number;
    markup3?: number;
    wholesaleDiscount?: number;
    dietaryTags?: ('VEGAN' | 'GLUTEN_FREE' | 'SUGAR_FREE' | 'SPICY')[];
    popularityScore?: number; 
    isNew?: boolean;
    updatedAt?: string;
}

export interface ProductComposition {
    childId: number;
    childName: string;
    quantity: number;
}

export interface CartItem extends Product {
    quantity: number;
    appliedPrice?: number;
}

export interface User {
    id: number;
    username: string;
    fullName: string;
    roleName: string;
    roleId: number;
    pin: string;
    active: boolean;
    commissionRate?: number;
    baseSalary?: number;
    docId?: string;
    ssn?: string;
    position?: string;
    seniorityDate?: string;
    bankAccount?: string;
    biometricEnabled?: boolean;
    biometricCredentialId?: string;
    workShiftId?: number;
    commissionRuleId?: number;
    phone?: string;
}

export interface Role {
    id: number;
    name: string;
    isSystem: boolean;
    permissions: Permission[];
}

export type Permission = 
    | 'POS_ACCESS' | 'POS_CHARGE' | 'POS_DISCOUNT' | 'POS_CHANGE_PRICE' | 'POS_VOID_TICKET' | 'POS_MANUAL_ITEM' | 'POS_CLOSE_SHIFT'
    | 'INVENTORY_VIEW' | 'INVENTORY_MANAGE' | 'INVENTORY_COSTS' | 'INVENTORY_ADJUST' | 'INVENTORY_DELETE' | 'MOVEMENTS_MANAGE'
    | 'CONTACTS_VIEW' | 'CONTACTS_MANAGE'
    | 'EXPENSES_MANAGE'
    | 'TEAM_MANAGE'
    | 'CATALOG_VIEW'
    | 'REPORTS_VIEW'
    | 'HISTORY_VIEW'
    | 'SETTINGS_MANAGE' | 'SECURITY_MANAGE'
    | 'SETTINGS_GENERAL_VIEW' | 'SETTINGS_DEVICES_MANAGE' | 'SETTINGS_FISCAL_MANAGE' | 'SETTINGS_LOYALTY_MANAGE' | 'SETTINGS_LICENSE_VIEW' | 'SETTINGS_USERS_MANAGE' | 'SETTINGS_ROLES_MANAGE' | 'SETTINGS_DATA_MANAGE' | 'SETTINGS_CLOUD_MANAGE'
    | 'AI_ASSISTANT' | 'AI_ASSISTANT_USE'
    | 'CREDITS_MANAGE'
    | 'ACCOUNTING_VIEW'
    | 'PAYROLL_VIEW'
    | 'PURCHASING_MANAGE'
    | 'DASHBOARD_VIEW' | 'DASHBOARD_ANALYTICS_VIEW' | 'DASHBOARD_ALERTS_VIEW' | 'DASHBOARD_BALANCE_VIEW' | 'DASHBOARD_CONVERTER_USE'
    | 'SHORTCUT_ZEN' | 'SHORTCUT_TRAINING' | 'SHORTCUT_CALC' | 'SHORTCUT_PANIC' | 'SHORTCUT_PETTY_CASH' | 'SHORTCUT_X_REPORT' | 'SHORTCUT_BACKUP';

export interface ApiConfig {
    enabled: boolean;
    baseUrl: string;
    apiKey?: string;
    autoSync: boolean;
    lastSync?: string;
}

export interface FiscalConfig {
    enabled: boolean;
    brand: 'THE_FACTORY' | 'BEMATECH' | 'PNP' | 'GENERIC';
    port: string; 
    baudRate: number; 
}

export interface LoyaltyTier {
    name: string;
    minAmount: number;
    discountPercentage: number;
    color?: string; 
}

export interface CompanySettings {
    id?: number;
    companyId: string;
    name: string;
    rif: string;
    address?: string;
    phone?: string;
    slogan?: string;
    logo?: string;
    welcomeMessage?: string;
    ivaRate: number;
    currencyMode: 'VES' | 'USD';
    printerType?: 'SYSTEM' | 'BLUETOOTH' | 'FISCAL';
    printerName?: string;
    fiscalConfig?: FiscalConfig;
    terminalConfig?: TerminalConfig; // NEW: Payment Terminal Config
    darkMode?: boolean;
    soundEnabled?: boolean;
    loyaltyEnabled?: boolean;
    loyaltyPointsRate?: number; 
    loyaltyTiers?: LoyaltyTier[]; 
    licenseKey?: string;
    licenseExpiry?: string;
    licenseType?: string;
    licensePlan?: LicensePlan; 
    licenseStatus?: 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'SUSPENDED';
    lastSyncDate?: string;
    cloudId?: string;
    apiConfig?: ApiConfig; 
    nextInvoiceNumber?: number;
    nextDeliveryNoteNumber?: number;
    voiceEnabled?: boolean;
    brandColor?: string;
    kioskConfig?: KioskConfig;
    ecommerceConfig?: {
        enabled: boolean;
        storeName?: string;
        storeColor?: string;
        contactPhone?: string;
        aboutText?: string;
    };
    lastCloudSync?: string;
}

export interface KioskConfig {
    landingLogo?: string;
    landingSlogan?: string;
    landingBackground?: string;
    landingVideo?: string;
    extras?: KioskExtra[];
    categoryImages?: Record<string, string>;
}

export interface KioskExtra {
    id: string;
    name: string;
    price: number;
    icon: string;
    appliesToAll?: boolean;
    applicableProductIds?: number[];
}

export type PaymentType = 'EFECTIVO_BS' | 'EFECTIVO_USD' | 'PAGO_MOVIL' | 'PUNTO_VENTA' | 'BIOPAGO' | 'ZELLE' | 'GIFT_CARD' | 'CREDITO' | 'TRANSFERENCIA' | 'PAYPAL' | 'BINANCE' | 'USDT' | 'WEB_PAYMENT';

export interface PaymentDetail {
    type: string; 
    amount: number;
    reference?: string;
}

export interface Transaction {
    id: string;
    correlative: string;
    date: string;
    customer: Customer | null;
    items: CartItem[];
    subtotal: number;
    tax: number;
    igtf: number;
    discount: number;
    total: number;
    payments: PaymentDetail[];
    status: 'COMPLETED' | 'VOIDED';
    type: 'FACTURA' | 'NOTA_ENTREGA' | 'PEDIDO_WEB' | 'ABONO_CXC';
    exchangeRateSnapshot: number;
    sellerId: number;
    shiftId: string;
    voidReason?: string;
    voidedBy?: string;
    voidedAt?: string;
    kioskFeedback?: 'HAPPY' | 'NEUTRAL' | 'SAD';
    webOrderId?: string;
    webCustomerInfo?: {
        name: string;
        phone: string;
    };
    notes?: string;
}

export interface ParkedOrder {
    id: string;
    name: string;
    items: CartItem[];
    updatedAt: number;
    customer: Customer | null;
}

export interface Customer {
    id: number;
    name: string;
    docId: string;
    phone?: string;
    address?: string;
    email?: string;
    zone?: string;
    currentDebt?: number;
    creditLimit?: number;
    totalSpent?: number;
    loyaltyPoints?: number;
    bankName?: string;
    bankAccount?: string;
    bankPhone?: string;
    bankId?: string;
}

export interface Supplier {
    id: number;
    name: string;
    rif: string;
    contactPerson?: string;
    phone?: string;
    address?: string;
    bankName?: string;
    bankAccount?: string;
    bankPhone?: string;
    bankId?: string;
}

export interface Expense {
    id: number;
    description: string;
    amount: number;
    category: string;
    date: string;
    user: string;
    imageUrl?: string;
}

export type MovementType = 'CARGO' | 'DESCARGO' | 'TRASLADO';

export interface StockMovementItem {
    productId: number;
    sku: string;
    name: string;
    quantity: number;
    cost: number;
    currentStock: number;
}

export interface StockMovement {
    id: number;
    date: string;
    type: MovementType;
    concept: string;
    origin?: string;
    destination?: string;
    items: StockMovementItem[];
    totalItems: number;
    totalValue: number;
    user: string;
}

export type AuditType = 
    | 'SYSTEM' 
    | 'SALE' 
    | 'VOID_TRANSACTION' 
    | 'INVENTORY_UPDATE' 
    | 'CREATE' 
    | 'DELETE' 
    | 'UPDATE' 
    | 'LOGIN' 
    | 'LOGOUT' 
    | 'SYNC'
    | 'MODULE_ACCESS'
    | 'RATE_CHANGE'
    | 'SECURITY_AUTH'
    | 'SETTINGS_CHANGE';

export interface AuditLog {
    id?: number;
    date: string;
    title: string;
    details: string;
    type: AuditType;
    user: string;
    referenceId?: string;
}

export interface TimeEntry {
    id: number;
    userId: number;
    userName: string;
    checkIn: string;
    checkOut?: string;
    status: 'OPEN' | 'CLOSED';
    isLate: boolean;
}

export interface ChatMessage {
    role: 'user' | 'assistant' | 'system';
    content: string;
    isError?: boolean;
    isSystem?: boolean;
    imageUrl?: string;
    drafts?: any[];
}

export interface KnowledgeEntry {
    id?: number;
    keywords: string[];
    answer: string;
    category: string;
    embedding?: number[];
}

export interface PayrollPeriod {
    id: number;
    name: string;
    startDate: string;
    endDate: string;
    frequency: 'SEMANAL' | 'QUINCENAL' | 'MENSUAL';
    status: 'DRAFT' | 'CLOSED';
    totalAmount: number;
}

export interface Payslip {
    id: number;
    periodId: number;
    userId: number;
    employeeName: string;
    employeeDocId: string;
    employeeSSN: string;
    employeePosition: string;
    employeeSeniority: string;
    employeeBankAccount: string;
    baseSalary: number;
    overtimeAmount: number;
    commissions: number;
    bonuses: number;
    foodAllowance: number;
    otherAccruals: number;
    ssContribution: number;
    unemploymentContribution: number;
    housingContribution: number;
    taxRetention: number;
    advances: number;
    otherDeductions: number;
    totalAccrued: number;
    totalDeducted: number;
    netPay: number;
    status: 'PENDING' | 'PAID';
    baseCommonContingencies?: number;
    baseProfessionalContingencies?: number;
    baseTax?: number;
    transportAllowance?: number;
    exchangeRateSnapshot?: number;
}

export interface PurchaseOrder {
    id: number;
    date: string;
    supplierId: number;
    supplierName: string;
    items: CartItem[];
    totalCost: number;
    totalItems: number;
    status: 'RECEIVED';
    invoiceNumber: string;
    notes: string;
    user: string;
}

export interface AccountingAccount {
    id: number;
    code: string;
    name: string;
    type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
    balance: number;
    isGroup: boolean;
    parentCode?: string;
    niifConcept?: string;
    retentionType?: RetentionType;
    percentage?: number;
    minBase?: number;
    requiresThirdParty?: boolean;
}

export type RetentionType = 'NONE' | 'ISLR' | 'IVA';

export interface JournalEntryDetail {
    accountId: number;
    accountCode: string;
    accountName: string;
    debit: number;
    credit: number;
    description: string;
    thirdPartyId?: number;
    thirdPartyName?: string;
    isReconciled?: boolean;
}

export interface JournalEntry {
    id: number;
    date: string;
    concept: string;
    type: 'DIARIO' | 'INGRESO' | 'EGRESO' | 'NOTA';
    details: JournalEntryDetail[];
    total: number;
    user: string;
    correlative: string;
}

export interface FixedAsset {
    id: number;
    name: string;
    description: string;
    acquisitionDate: string;
    cost: number;
    residualValue: number;
    usefulLifeMonths: number;
    accumulatedDepreciation: number;
    currentValue: number;
    assetAccountId: number;
    depreciationAccountId: number;
    expenseAccountId: number;
    status: 'ACTIVE' | 'SOLD' | 'DISPOSED';
    serialNumber?: string;
    location?: string;
}

export interface RetentionInvoice {
    invoiceNumber: string;
    controlNumber: string;
    date: string;
    baseAmount: number;
    taxAmount: number;
    totalAmount: number;
    transactionType: string;
}

export interface TaxRetention {
    id: number;
    date: string;
    period: string;
    correlative: string;
    agentName: string;
    agentRif: string;
    subjectName: string;
    subjectRif: string;
    invoices: RetentionInvoice[];
    totalAmount: number;
    totalBaseAmount: number;
    totalTaxAmount: number;
    totalRetainedAmount: number;
    retentionPercentage: number;
    status: 'GENERATED';
}

export interface RegisteredCompany {
    id?: number;
    companyId: string;
    name: string;
    status: 'ACTIVE' | 'INACTIVE';
    licenseKey: string;
    maxUsers: number;
}

export interface WorkShift {
    id: number;
    name: string;
    startTime: string;
    endTime: string;
    daysOfWeek: number[];
    gracePeriodMinutes: number;
}

export interface CommissionRule {
    id: number;
    name: string;
    tiers: { minAmount: number; percentage: number; }[];
}

export interface EmployeeTask {
    id: number;
    title: string;
    description: string;
    assignedToUserId: number;
    createdByUserId: number;
    dueDate?: string;
    status: 'PENDING' | 'DONE';
    completedAt?: string;
}

export interface ToastNotification {
    id: number;
    message: string;
    type: 'SUCCESS' | 'ERROR' | 'INFO';
}

export interface ModuleConfig {
    id: ViewName;
    label: string;
    icon: string;
    requiredPermission?: Permission;
}

export interface ChartDataPoint {
    label: string;
    value: number;
    color: string;
}

export interface PromptOptions {
    title: string;
    message: string;
    defaultValue?: string;
    onConfirm: (value: string) => void;
    onCancel?: () => void;
}

export interface CreationEntry {
    id: number;
    type: string;
    createdAt: string;
    referenceId?: string; 
}

export interface AccountReceivable {
    id: number;
    customerId: number;
    balance: number;
    dueDate: string;
    status: 'PENDING' | 'PAID';
}

export interface AccountPayable {
    id: number;
    supplierId: number;
    status: 'PENDING' | 'PAID';
}

export type SyncOperationType = 
    | 'SALE' | 'VOID_SALE' 
    | 'PRODUCT_UPDATE' | 'STOCK_MOVEMENT' 
    | 'CUSTOMER_UPDATE' 
    | 'SUPPLIER_UPDATE'
    | 'USER_UPDATE'
    | 'ROLE_UPDATE'
    | 'SETTINGS_UPDATE'
    | 'EXPENSE_UPDATE'
    | 'SHIFT_CLOSE'
    | 'AUDIT_LOG'
    | 'PURCHASE_ORDER'
    | 'ACCOUNT_UPDATE'
    | 'JOURNAL_ENTRY';

export interface SyncQueueItem {
    id?: number;
    type: SyncOperationType;
    payload: any; 
    createdAt: string;
    retryCount: number;
    status: 'PENDING' | 'PROCESSING' | 'FAILED';
}

export interface WebOrder {
    id: string;
    customerName: string;
    customerPhone: string;
    items: any[];
    total: number;
    createdAt: string;
    status: 'PENDING' | 'PROCESSED' | 'CANCELLED';
    notes?: string;
}
