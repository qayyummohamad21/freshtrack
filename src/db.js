const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'freshtrack.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS households (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  invite_code TEXT UNIQUE NOT NULL,
  owner_id INTEGER,
  created_at TEXT DEFAULT (datetime('now', 'localtime'))
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free',
  plus_since TEXT,
  household_id INTEGER REFERENCES households(id),
  cal_goal INTEGER DEFAULT 2000,
  protein_goal INTEGER DEFAULT 60,
  carbs_goal INTEGER DEFAULT 250,
  fat_goal INTEGER DEFAULT 65,
  sugar_goal INTEGER DEFAULT 30,
  diet TEXT DEFAULT 'any',
  remind_days INTEGER DEFAULT 3,
  is_demo INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now', 'localtime'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id INTEGER NOT NULL REFERENCES households(id),
  added_by INTEGER REFERENCES users(id),
  name TEXT NOT NULL,
  catalog_key TEXT,
  category TEXT NOT NULL DEFAULT 'other',
  qty REAL NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'pcs',
  price REAL NOT NULL DEFAULT 0,
  storage TEXT NOT NULL DEFAULT 'fridge',
  purchase_date TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_items_household ON items(household_id);
CREATE TABLE IF NOT EXISTS item_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id INTEGER NOT NULL,
  user_id INTEGER,
  name TEXT NOT NULL,
  catalog_key TEXT,
  category TEXT,
  type TEXT NOT NULL CHECK (type IN ('used','wasted')),
  qty REAL NOT NULL,
  unit TEXT,
  value REAL NOT NULL DEFAULT 0,
  reason TEXT,
  date TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_household ON item_events(household_id, date);
CREATE TABLE IF NOT EXISTS notif_reads (
  user_id INTEGER NOT NULL,
  nkey TEXT NOT NULL,
  PRIMARY KEY (user_id, nkey)
);
CREATE TABLE IF NOT EXISTS meal_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  name TEXT NOT NULL,
  calories REAL DEFAULT 0, protein REAL DEFAULT 0, carbs REAL DEFAULT 0, fat REAL DEFAULT 0, sugar REAL DEFAULT 0,
  recipe_id TEXT,
  created_at TEXT DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_meals_user ON meal_logs(user_id, date);
CREATE TABLE IF NOT EXISTS meal_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  recipe_id TEXT NOT NULL,
  done INTEGER DEFAULT 0,
  UNIQUE(user_id, date, meal_type)
);
CREATE TABLE IF NOT EXISTS shopping (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  qty TEXT DEFAULT '',
  catalog_key TEXT,
  done INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now', 'localtime'))
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  card_last4 TEXT,
  status TEXT NOT NULL DEFAULT 'demo',
  created_at TEXT DEFAULT (datetime('now', 'localtime'))
);
`);

// ---- Smart QR containers ----
db.exec(`
CREATE TABLE IF NOT EXISTS containers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  household_id INTEGER REFERENCES households(id),
  name TEXT,
  size TEXT NOT NULL DEFAULT '1.0 L',
  location TEXT NOT NULL DEFAULT 'fridge',
  product TEXT,
  is_sample INTEGER DEFAULT 0,
  claimed_at TEXT,
  created_at TEXT DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_containers_household ON containers(household_id);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  household_id INTEGER NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  qty INTEGER NOT NULL,
  containers INTEGER NOT NULL,
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'demo',
  created_at TEXT DEFAULT (datetime('now', 'localtime'))
);
`);
// Add container columns to older databases
const hasCol = (table, col) => db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
if (!hasCol('items', 'container_id')) db.exec('ALTER TABLE items ADD COLUMN container_id INTEGER REFERENCES containers(id)');
if (!hasCol('item_events', 'container_id')) db.exec('ALTER TABLE item_events ADD COLUMN container_id INTEGER');
// One food item per container
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_items_container ON items(container_id) WHERE container_id IS NOT NULL');

// Run several statements atomically
function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

module.exports = { db, tx, DB_PATH };
