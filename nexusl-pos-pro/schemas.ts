
import { z } from 'zod';

export const LoginSchema = z.object({
    username: z.string().min(1, "Usuario requerido"),
    password: z.string().min(1, "PIN requerido")
});

export const ProductSchema = z.object({
    name: z.string().min(3, "El nombre debe tener al menos 3 caracteres"),
    sku: z.string().min(1, "El SKU es obligatorio"),
    price: z.number().min(0, "El precio no puede ser negativo"),
    cost: z.number().min(0, "El costo no puede ser negativo"),
    stock: z.number(),
    minStock: z.number(),
    department: z.string().min(1, "Departamento requerido"),
    iva: z.boolean(),
    isOffer: z.boolean(),
    isWeighable: z.boolean().optional(),
    markup1: z.number().optional(),
    markup2: z.number().optional(),
    markup3: z.number().optional(),
    wholesaleDiscount: z.number().optional(),
    wholesaleMinCount: z.number().optional(),
    priceWholesale: z.number().optional(),
    additionalSkus: z.array(z.string()).optional(),
    image: z.string().optional(),
    description: z.string().optional(),
    packageSize: z.number().optional(),
    type: z.enum(['SIMPLE', 'COMPOSITE']).optional(),
    composition: z.array(z.object({
        childId: z.number(),
        childName: z.string(),
        quantity: z.number().min(0.001)
    })).optional()
});

export const SupplierSchema = z.object({
    name: z.string().trim().min(3, "La razón social es obligatoria"),
    rif: z.string().trim().min(3, "El RIF es obligatorio"),
    contactPerson: z.string().optional(),
    phone: z.string().optional(),
    // Bank Details
    bankName: z.string().optional(),
    bankAccount: z.string().optional(),
    bankPhone: z.string().optional(),
    bankId: z.string().optional()
});

export const CustomerSchema = z.object({
    name: z.string().min(3, "Nombre requerido"),
    docId: z.string().min(3, "Documento ID requerido"),
    phone: z.string().optional(),
    address: z.string().optional(),
    email: z.string().email().optional().or(z.literal('')),
    zone: z.string().optional(),
    // Bank Details
    bankName: z.string().optional(),
    bankAccount: z.string().optional(),
    bankPhone: z.string().optional(),
    bankId: z.string().optional()
});

export const ExpenseSchema = z.object({
    description: z.string().min(3, "Descripción requerida"),
    amount: z.number().min(0.01, "Monto inválido"),
    category: z.string().min(1, "Categoría requerida")
});

export const CheckoutSchema = z.object({
    cartItemCount: z.number().min(1, "El carrito está vacío"),
    sellerId: z.number(),
    payments: z.array(z.object({
        type: z.string(),
        amount: z.number(),
        reference: z.string().optional()
    })).min(1, "Debe agregar al menos un pago"),
    totalToCharge: z.number()
}).refine(data => {
    const paid = data.payments.reduce((acc, p) => acc + p.amount, 0);
    return paid >= data.totalToCharge - 0.01;
}, {
    message: "El monto pagado no cubre el total",
    path: ["payments"]
});

export const UserSchema = z.object({
    username: z.string().min(3),
    fullName: z.string().min(3),
    pin: z.string().length(4),
    phone: z.string().optional(),
    roleId: z.number(),
    commissionRate: z.number().min(0).max(100).optional()
});

export const RoleSchema = z.object({
    name: z.string().min(3),
    permissions: z.array(z.string())
});
