
import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import bodyParser from 'body-parser';
import os from 'os';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import helmet from 'helmet';
import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*", methods: ["GET", "POST"] } });

const PORT = 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'nexus_ultra_secure_secret_2024';

// --- DATABASE SETUP ---
const dbPath = path.join(__dirname, 'nexus.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

// Initialize DB
db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    sku TEXT,
    name TEXT,
    price REAL,
    cost REAL,
    stock INTEGER,
    department TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    date DATETIME,
    total REAL,
    customer_name TEXT,
    items JSON, 
    status TEXT,
    sync_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    pin_hash TEXT,
    role TEXT,
    active INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS conflict_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type TEXT,
    item_id TEXT,
    message TEXT,
    device_info TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

const admin = db.prepare('SELECT * FROM users WHERE username = ?').get('admin');
if (!admin) {
    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync('1234', salt);
    db.prepare('INSERT INTO users (username, pin_hash, role) VALUES (?, ?, ?)').run('admin', hash, 'Administrador');
}

// --- MIDDLEWARE ---
app.use(helmet({
    contentSecurityPolicy: false, // Disable CSP for development with Vite
}));
app.use(cors());
app.use(bodyParser.json({ limit: '10mb' }));

function getLocalIP() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        const ifaceList = interfaces[name];
        if (ifaceList) {
            for (const iface of ifaceList) {
                if (iface.family === 'IPv4' && !iface.internal) return iface.address;
            }
        }
    }
    return 'localhost';
}

const authenticateToken = (req: any, res: any, next: any) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ error: 'Acceso denegado. Token no proporcionado.' });

    jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
        if (err) return res.status(403).json({ error: 'Token inválido o expirado.' });
        req.user = user;
        next();
    });
};

// --- API ROUTES ---
app.post('/api/auth/login', (req, res) => {
    const { username, pin } = req.body;
    try {
        const user: any = db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(username);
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

app.get('/api/status', (req, res) => {
    res.json({ status: 'online', ip: getLocalIP(), version: '2.2.0' });
});

app.get('/api/sync/products/pull', authenticateToken, (req, res) => {
    try {
        const products = db.prepare('SELECT * FROM products').all();
        res.json({ products });
    } catch (err: any) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/sync/event', authenticateToken, (req, res) => {
    const { type, payload } = req.body;
    const deviceName = req.headers['x-device-id'] || 'Unknown Device';
    
    try {
        const transaction = db.transaction(() => {
            let changeOccurred = false;

            if (type === 'SALE') {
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

                const updateStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
                const getStock = db.prepare('SELECT stock, name FROM products WHERE id = ?');

                for (const item of payload.items) {
                    const current: any = getStock.get(item.id);
                    if (current) {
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
    } catch (err: any) {
        console.error(`[Sync Error]`, err);
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/sync/orders', authenticateToken, (req, res) => {
    try {
        const orders: any[] = db.prepare("SELECT * FROM orders ORDER BY date DESC LIMIT 100").all();
        const parsed = orders.map(o => ({ ...o, items: JSON.parse(o.items) }));
        res.json({ orders: parsed });
    } catch (err: any) {
        res.status(500).json({ error: err.message });
    }
});

// --- VITE MIDDLEWARE ---
async function setupVite() {
    if (process.env.NODE_ENV !== 'production') {
        const vite = await createViteServer({
            server: { middlewareMode: true },
            appType: 'spa',
        });
        app.use(vite.middlewares);
    } else {
        app.use(express.static(path.join(__dirname, 'dist')));
        app.get('*', (req, res) => {
            res.sendFile(path.join(__dirname, 'dist', 'index.html'));
        });
    }

    server.listen(PORT, '0.0.0.0', () => {
        const ip = getLocalIP();
        console.log(`🚀 NEXUS PRO SERVER RUNNING`);
        console.log(`📱 LAN Access: http://${ip}:${PORT}`);
    });
}

setupVite();
