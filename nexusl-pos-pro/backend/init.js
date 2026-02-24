
const db = require('./db');
const bcrypt = require('bcryptjs');

console.log("🛠️ Inicializando Base de Datos SQLite Progresiva...");

// 1. Tabla Productos (Autoritativa)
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
`);

// 2. Tabla Ventas (Orders)
db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    date DATETIME,
    total REAL,
    customer_name TEXT,
    items JSON, 
    status TEXT,
    sync_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// 3. Tabla Usuarios Servidor (Auth)
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    pin_hash TEXT,
    role TEXT,
    active INTEGER DEFAULT 1
  );
`);

// 4. Tabla de Auditoría de Conflictos
db.exec(`
  CREATE TABLE IF NOT EXISTS conflict_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type TEXT,
    item_id TEXT,
    message TEXT,
    device_info TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Crear usuario administrador inicial si no existe (PIN: 1234)
const admin = db.prepare('SELECT * FROM users WHERE username = ?').get('admin');
if (!admin) {
    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync('1234', salt);
    db.prepare('INSERT INTO users (username, pin_hash, role) VALUES (?, ?, ?)').run('admin', hash, 'Administrador');
    console.log("👤 Usuario 'admin' creado por defecto (PIN: 1234)");
}

console.log("✅ Base de Datos lista para producción.");
