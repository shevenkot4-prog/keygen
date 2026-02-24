
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const bodyParser = require('body-parser');
const os = require('os');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const db = require('./db');
require('./init'); 

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*", methods: ["GET", "POST"] } });

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'nexus_ultra_secure_secret_2024';

app.use(helmet());
app.use(cors());
app.use(bodyParser.json({ limit: '10mb' }));

function getLocalIP() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) return iface.address;
        }
    }
    return 'localhost';
}

// --- MIDDLEWARE DE AUTENTICACIÓN ---
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ error: 'Acceso denegado. Token no proporcionado.' });

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.status(403).json({ error: 'Token inválido o expirado.' });
        req.user = user;
        next();
    });
};

// --- RUTAS DE AUTENTICACIÓN ---

app.post('/api/auth/login', (req, res) => {
    const { username, pin } = req.body;
    
    try {
        const user = db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(username);
        
        if (!user || !bcrypt.compareSync(pin, user.pin_hash)) {
            return res.status(401).json({ error: 'Credenciales inválidas' });
        }

        const token = jwt.sign(
            { id: user.id, username: user.username, role: user.role },
            JWT_SECRET,
            { expiresIn: '24h' }
        );

        res.json({ success: true, token, user: { username: user.username, role: user.role } });
    } catch (err) {
        res.status(500).json({ error: 'Error de servidor' });
    }
});

// --- RUTAS DE SINCRONIZACIÓN PROTEGIDAS ---

app.get('/api/status', (req, res) => {
    res.json({ status: 'online', ip: getLocalIP(), version: '2.2.0' });
});

app.get('/api/sync/products/pull', authenticateToken, (req, res) => {
    try {
        const products = db.prepare('SELECT * FROM products').all();
        res.json({ products });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

/**
 * LÓGICA DE RESOLUCIÓN DE CONFLICTOS:
 * En lugar de sobreescribir el stock, el servidor procesa deltas (cambios).
 * Si dos cajas venden el mismo producto, el servidor resta ambas cantidades del total real.
 */
app.post('/api/sync/event', authenticateToken, (req, res) => {
    const { type, payload } = req.body;
    const deviceName = req.headers['x-device-id'] || 'Unknown Device';
    
    try {
        const transaction = db.transaction(() => {
            let changeOccurred = false;

            if (type === 'SALE') {
                // Registrar la orden
                const insertOrder = db.prepare(`
                    INSERT OR REPLACE INTO orders (id, date, total, customer_name, items, status)
                    VALUES (@id, @date, @total, @customerName, @items, @status)
                `);
                
                insertOrder.run({
                    id: payload.id,
                    date: payload.date,
                    total: payload.total,
                    customerName: payload.customer?.name || 'General',
                    items: JSON.stringify(payload.items),
                    status: payload.status
                });

                // Actualizar stock atómicamente por cada item
                const updateStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
                const getStock = db.prepare('SELECT stock, name FROM products WHERE id = ?');

                for (const item of payload.items) {
                    const current = getStock.get(item.id);
                    if (current) {
                        // Verificación de conflicto de sobreventa
                        if (current.stock < item.quantity) {
                            db.prepare('INSERT INTO conflict_logs (event_type, item_id, message, device_info) VALUES (?, ?, ?, ?)')
                              .run('OVERSOLD', String(item.id), `Stock insuficiente: solicitado ${item.quantity}, disponible ${current.stock}. Producto: ${current.name}`, deviceName);
                        }
                        updateStock.run(item.quantity, item.id);
                    }
                }
                changeOccurred = true;
            }

            if (type === 'PRODUCT_UPDATE') {
                const insert = db.prepare(`
                    INSERT OR REPLACE INTO products (id, sku, name, price, cost, stock, department, updated_at)
                    VALUES (@id, @sku, @name, @price, @cost, @stock, @department, CURRENT_TIMESTAMP)
                `);
                
                insert.run({
                    id: payload.id,
                    sku: payload.sku,
                    name: payload.name,
                    price: payload.price,
                    cost: payload.cost,
                    stock: payload.stock,
                    department: payload.department
                });
                changeOccurred = true;
            }

            return changeOccurred;
        });

        const success = transaction();
        if (success) io.emit('server:update', { type, timestamp: Date.now() });

        res.json({ success: true });
    } catch (err) {
        console.error(`[Sync Error]`, err);
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/sync/orders', authenticateToken, (req, res) => {
    try {
        const orders = db.prepare("SELECT * FROM orders ORDER BY date DESC LIMIT 100").all();
        const parsed = orders.map(o => ({ ...o, items: JSON.parse(o.items) }));
        res.json({ orders: parsed });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

server.listen(PORT, '0.0.0.0', () => {
    const ip = getLocalIP();
    console.log(`\n==================================================`);
    console.log(`🚀 NEXUS PRO SERVER (JWT + CONFLICT RESOLUTION)`);
    console.log(`--------------------------------------------------`);
    console.log(`📱 LAN Access:   http://${ip}:${PORT}`);
    console.log(`==================================================\n`);
});
