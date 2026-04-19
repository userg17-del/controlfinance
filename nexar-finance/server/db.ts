import Database from 'better-sqlite3';
import path from 'path';

const db = new Database(path.join(process.cwd(), 'finance.db'));
db.pragma('foreign_keys = ON');

// Initialize tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    institution TEXT,
    balance REAL DEFAULT 0,
    type TEXT,
    cdi_rate REAL DEFAULT 0,
    is_vr INTEGER DEFAULT 0,
    color TEXT DEFAULT '#1e293b',
    icon TEXT DEFAULT 'Wallet',
    credit_limit REAL DEFAULT 0,
    closing_day INTEGER DEFAULT 1,
    due_day INTEGER DEFAULT 5,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);

try {
  db.exec(`ALTER TABLE accounts ADD COLUMN color TEXT DEFAULT '#1e293b'`);
} catch (e) {}
try {
  db.exec(`ALTER TABLE accounts ADD COLUMN icon TEXT DEFAULT 'Wallet'`);
} catch (e) {}
try {
  db.exec(`ALTER TABLE accounts ADD COLUMN credit_limit REAL DEFAULT 0`);
} catch (e) {}
try {
  db.exec(`ALTER TABLE accounts ADD COLUMN closing_day INTEGER DEFAULT 1`);
} catch (e) {}
try {
  db.exec(`ALTER TABLE accounts ADD COLUMN due_day INTEGER DEFAULT 5`);
} catch (e) {}
try {
  db.exec(`ALTER TABLE boxes ADD COLUMN color TEXT DEFAULT '#3b82f6'`);
} catch (e) {}
try {
  db.exec(`ALTER TABLE boxes ADD COLUMN target_amount REAL DEFAULT 0`);
} catch (e) {}
try {
  db.exec(`ALTER TABLE receivables ADD COLUMN category_id TEXT REFERENCES categories(id)`);
} catch (e) {}
try {
  db.exec(`ALTER TABLE receivables ADD COLUMN account_id TEXT REFERENCES accounts(id)`);
} catch (e) {}
try {
  db.exec(`ALTER TABLE achievements ADD COLUMN name TEXT`);
  db.exec(`ALTER TABLE achievements ADD COLUMN description TEXT`);
  db.exec(`ALTER TABLE achievements ADD COLUMN icon TEXT`);
  db.exec(`ALTER TABLE achievements ADD COLUMN points INTEGER DEFAULT 10`);
} catch (e) {}

try {
  db.exec(`ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'user'`);
} catch (e) {}
try {
  db.exec(`ALTER TABLE users ADD COLUMN avatar TEXT`);
} catch (e) {}

try {
  db.exec(`ALTER TABLE accounts ADD COLUMN card_style TEXT DEFAULT 'nubank'`);
} catch (e) {}
try {
  db.exec(`ALTER TABLE accounts ADD COLUMN card_color TEXT DEFAULT '#8A05BE'`);
} catch (e) {}
try {
  db.exec(`ALTER TABLE bills_to_pay ADD COLUMN is_variable INTEGER DEFAULT 0`);
} catch (e) {}

db.exec(`
  CREATE TABLE IF NOT EXISTS boxes (
    id TEXT PRIMARY KEY,
    account_id TEXT,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    balance REAL DEFAULT 0,
    target_amount REAL DEFAULT 0,
    color TEXT DEFAULT '#3b82f6',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS bills_to_pay (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    account_id TEXT,
    category_id TEXT,
    name TEXT NOT NULL,
    amount REAL NOT NULL,
    due_date DATETIME NOT NULL,
    is_recurrent INTEGER DEFAULT 0,
    frequency TEXT DEFAULT 'once', -- monthly, yearly, once
    status TEXT DEFAULT 'pending', -- pending, paid
    payment_date DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE SET NULL,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS budgets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    category_id TEXT NOT NULL,
    amount REAL NOT NULL,
    period TEXT DEFAULT 'monthly',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (category_id) REFERENCES categories(id)
  );

  CREATE TABLE IF NOT EXISTS subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    amount REAL NOT NULL,
    frequency TEXT DEFAULT 'monthly',
    next_billing_date DATETIME,
    category_id TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (category_id) REFERENCES categories(id)
  );

  CREATE TABLE IF NOT EXISTS user_preferences (
    user_id TEXT PRIMARY KEY,
    theme TEXT DEFAULT 'dark',
    primary_color TEXT DEFAULT '#10b981',
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS payment_methods (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    account_id TEXT NOT NULL,
    box_id TEXT,
    category_id TEXT,
    type TEXT NOT NULL,
    amount REAL NOT NULL,
    description TEXT,
    date DATETIME NOT NULL,
    payment_method TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
    FOREIGN KEY (box_id) REFERENCES boxes(id) ON DELETE SET NULL,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS goals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    target_amount REAL NOT NULL,
    current_amount REAL DEFAULT 0,
    deadline DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS credit_card_invoices (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    account_id TEXT NOT NULL,
    month INTEGER NOT NULL,
    year INTEGER NOT NULL,
    status TEXT DEFAULT 'open', -- open, closed, paid
    total_amount REAL DEFAULT 0,
    due_date DATETIME NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (account_id) REFERENCES accounts(id)
  );

  CREATE TABLE IF NOT EXISTS credit_card_purchases (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    account_id TEXT NOT NULL,
    invoice_id TEXT NOT NULL,
    category_id TEXT,
    description TEXT NOT NULL,
    amount REAL NOT NULL,
    date DATETIME NOT NULL,
    installment_number INTEGER DEFAULT 1,
    total_installments INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (account_id) REFERENCES accounts(id),
    FOREIGN KEY (invoice_id) REFERENCES credit_card_invoices(id),
    FOREIGN KEY (category_id) REFERENCES categories(id)
  );

  CREATE TABLE IF NOT EXISTS fixed_expenses (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    account_id TEXT,
    category_id TEXT,
    name TEXT NOT NULL,
    amount REAL NOT NULL,
    due_day INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (account_id) REFERENCES accounts(id),
    FOREIGN KEY (category_id) REFERENCES categories(id)
  );

  CREATE TABLE IF NOT EXISTS future_expenses (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    account_id TEXT,
    category_id TEXT,
    name TEXT NOT NULL,
    amount REAL NOT NULL,
    date DATETIME NOT NULL,
    status TEXT DEFAULT 'pending', -- pending, paid
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (account_id) REFERENCES accounts(id),
    FOREIGN KEY (category_id) REFERENCES categories(id)
  );

  CREATE TABLE IF NOT EXISTS receivables (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    amount REAL NOT NULL,
    expected_date DATETIME NOT NULL,
    description TEXT,
    category_id TEXT,
    account_id TEXT,
    status TEXT DEFAULT 'pending', -- pending, received
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS achievements (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    name TEXT,
    description TEXT,
    icon TEXT,
    points INTEGER DEFAULT 10,
    unlocked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT DEFAULT 'info', -- info, warning, success, error
    read BOOLEAN DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);

export default db;
