const Database = require('better-sqlite3');
const path = require('path');

// La base de datos se creará como un archivo 'nexus.db' en esta carpeta
const dbPath = path.join(__dirname, 'nexus.db');

const db = new Database(dbPath, { 
    // verbose: console.log // Descomentar para ver las consultas SQL en consola
});

// Optimización para concurrencia (WAL mode permite leer/escribir simultáneamente)
db.pragma('journal_mode = WAL');

module.exports = db;