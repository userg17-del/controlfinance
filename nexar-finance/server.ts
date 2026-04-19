import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import db from './server/db';
import multer from 'multer';
import { parse as parseCsv } from 'csv-parse/sync';
import { parse as parseOfx } from 'ofx-js';
import fs from 'fs';
import crypto from 'crypto';
import * as adminModule from 'firebase-admin';
const admin = (adminModule as any).default || adminModule;
import firebaseConfig from './firebase-applet-config.json';

// Initialize Firebase Admin
if (!admin.apps.length) {
  admin.initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

const db_admin = admin.firestore(admin.app(), firebaseConfig.firestoreDatabaseId);
const auth_admin = admin.auth();

const upload = multer({ dest: 'uploads/' });

const app = express();
const PORT = 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret_for_dev';

app.use(express.json());

// Auth Middleware
const authenticateToken = async (req: any, res: any, next: any) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (token == null) return res.status(401).json({ error: 'Token missing' });

  try {
    // Try Firebase Auth first
    const decodedToken = await auth_admin.verifyIdToken(token);
    req.user = {
      id: decodedToken.uid,
      email: decodedToken.email,
      firebase: true
    };
    next();
  } catch (err) {
    // Fallback to JWT for legacy sessions
    jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
      if (err) return res.status(403).json({ error: 'Invalid token' });
      
      // Verify user still exists in database
      const userExists = db.prepare('SELECT id FROM users WHERE id = ?').get(user.id);
      if (!userExists) {
        return res.status(401).json({ error: 'User no longer exists. Please register again.' });
      }

      req.user = user;
      next();
    });
  }
};

const isAdmin = async (req: any, res: any, next: any) => {
  if (!req.user) return res.status(401).json({ error: 'Não autenticado' });

  if (req.user.firebase) {
    try {
      // Fallback for hardcoded admin email
      if (req.user.email === 'alexandreb.oliveiravet@gmail.com') {
        return next();
      }

      const userDoc = await db_admin.collection('users').doc(req.user.id).get();
      const userData = userDoc.data();
      if (userData?.role === 'admin') {
        next();
      } else {
        res.status(403).json({ error: 'Acesso negado: Administrador necessário' });
      }
    } catch (err) {
      res.status(500).json({ error: 'Erro ao verificar permissões' });
    }
  } else {
    if (req.user.role === 'admin') {
      next();
    } else {
      res.status(403).json({ error: 'Acesso negado: Administrador necessário' });
    }
  }
};

// Helper function to check and generate notifications
function checkNotifications(userId: string) {
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  
  const notify = (title: string, message: string, type: string) => {
    // Check if a similar notification was already created today
    const exists = db.prepare(`
      SELECT id FROM notifications 
      WHERE user_id = ? AND title = ? AND date(created_at) = date('now')
    `).get(userId, title);
    
    if (!exists) {
      const id = crypto.randomUUID();
      db.prepare('INSERT INTO notifications (id, user_id, title, message, type) VALUES (?, ?, ?, ?, ?)')
        .run(id, userId, title, message, type);
    }
  };

  // 1. Bills due today or tomorrow
  const bills = db.prepare(`
    SELECT * FROM bills_to_pay 
    WHERE user_id = ? AND status = 'pending'
  `).all(userId) as any[];
  
  bills.forEach(bill => {
    const dueDate = new Date(bill.due_date);
    const diffTime = dueDate.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays === 0) {
      notify('Conta Vence Hoje', `Sua conta "${bill.name}" vence hoje.`, 'warning');
    } else if (diffDays === 1) {
      notify('Conta Vence Amanhã', `Sua conta "${bill.name}" vence amanhã.`, 'info');
    } else if (diffDays < 0) {
      notify('Conta Atrasada', `Sua conta "${bill.name}" está atrasada.`, 'error');
    }
  });

  // 2. Credit Card Limit Near
  const cards = db.prepare(`
    SELECT * FROM accounts WHERE user_id = ? AND type = 'credit'
  `).all(userId) as any[];
  
  cards.forEach(card => {
    if (card.credit_limit > 0) {
      const usage = card.balance / card.credit_limit;
      if (usage >= 0.9) {
        notify('Limite do Cartão Próximo', `O cartão "${card.name}" está com 90% ou mais do limite utilizado.`, 'warning');
      }
    }
  });
  
  // 3. Goal Reached
  const boxes = db.prepare(`
    SELECT * FROM boxes WHERE user_id = ? AND target_amount > 0
  `).all(userId) as any[];
  
  boxes.forEach(box => {
    if (box.balance >= box.target_amount) {
      notify('Meta Atingida!', `Parabéns! Você atingiu a meta da caixinha "${box.name}".`, 'success');
    }
  });
}

// Helper function to check and unlock achievements
function checkAchievements(userId: string) {
  const now = new Date();
  const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  
  // Get all current achievements for the user
  const currentAchievements = db.prepare('SELECT type FROM achievements WHERE user_id = ?').all(userId) as any[];
  const unlockedTypes = new Set(currentAchievements.map(a => a.type));

  const unlock = (type: string, name: string, description: string, icon: string, points: number) => {
    if (!unlockedTypes.has(type)) {
      const id = crypto.randomUUID();
      db.prepare('INSERT INTO achievements (id, user_id, type, name, description, icon, points) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, userId, type, name, description, icon, points);
      unlockedTypes.add(type);
    }
  };

  // 1. "Primeiro Mês no Azul" - Positive balance this month
  const incomeThisMonth = (db.prepare(`
    SELECT SUM(amount) as total FROM transactions 
    WHERE user_id = ? AND type = 'income' AND date >= ?
  `).get(userId, firstDayOfMonth) as any)?.total || 0;
  
  const expenseThisMonth = (db.prepare(`
    SELECT SUM(amount) as total FROM transactions 
    WHERE user_id = ? AND type = 'expense' AND date >= ?
  `).get(userId, firstDayOfMonth) as any)?.total || 0;

  if (incomeThisMonth > 0 && incomeThisMonth > expenseThisMonth) {
    unlock('first_month_blue', 'Primeiro Mês no Azul', 'Terminou o mês com saldo positivo.', 'star', 50);
  }

  // 2. "Investidor Iniciante" - Created at least one box with balance > 0
  const boxesWithBalance = (db.prepare(`
    SELECT COUNT(*) as count FROM boxes WHERE user_id = ? AND balance > 0
  `).get(userId) as any)?.count || 0;

  if (boxesWithBalance > 0) {
    unlock('beginner_investor', 'Investidor Iniciante', 'Guardou dinheiro em uma caixinha pela primeira vez.', 'target', 30);
  }

  // 3. "Mestre da Economia" - Saved more than 20% of income this month
  if (incomeThisMonth > 0 && (incomeThisMonth - expenseThisMonth) >= (incomeThisMonth * 0.2)) {
    unlock('economy_master', 'Mestre da Economia', 'Economizou mais de 20% da sua renda no mês.', 'crown', 100);
  }
  
  // 4. "Organizado" - Created at least 5 categories
  const categoriesCount = (db.prepare(`
    SELECT COUNT(*) as count FROM categories WHERE user_id = ?
  `).get(userId) as any)?.count || 0;
  
  if (categoriesCount >= 5) {
    unlock('organized', 'Organizado', 'Criou 5 ou mais categorias personalizadas.', 'shield', 20);
  }
}

// --- API ROUTES ---

// Auth
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const hashedPassword = await bcrypt.hash(password, 10);
    const id = crypto.randomUUID();

    const dbTransaction = db.transaction(() => {
      const role = email === 'alexandreb.oliveiravet@gmail.com' ? 'admin' : 'user';
      const stmt = db.prepare('INSERT INTO users (id, name, email, password, role) VALUES (?, ?, ?, ?, ?)');
      stmt.run(id, name, email, hashedPassword, role);

      // Seed default categories
      const catStmt = db.prepare('INSERT INTO categories (id, user_id, name, type) VALUES (?, ?, ?, ?)');
      const defaultCategories = [
        { name: 'Alimentação', type: 'expense' },
        { name: 'Mercado', type: 'expense' },
        { name: 'Combustível', type: 'expense' },
        { name: 'Transporte', type: 'expense' },
        { name: 'Moradia', type: 'expense' },
        { name: 'Aluguel', type: 'expense' },
        { name: 'Energia', type: 'expense' },
        { name: 'Água', type: 'expense' },
        { name: 'Internet', type: 'expense' },
        { name: 'Telefone', type: 'expense' },
        { name: 'Saúde', type: 'expense' },
        { name: 'Educação', type: 'expense' },
        { name: 'Estudos', type: 'expense' },
        { name: 'Lazer', type: 'expense' },
        { name: 'Compras', type: 'expense' },
        { name: 'Impostos', type: 'expense' },
        { name: 'Salário', type: 'income' },
        { name: 'Freelance', type: 'income' },
        { name: 'Investimentos', type: 'income' },
        { name: 'Vendas', type: 'income' },
        { name: 'Outras receitas', type: 'income' }
      ];
      for (const cat of defaultCategories) {
        catStmt.run(crypto.randomUUID(), id, cat.name, cat.type);
      }

      // Initialize user preferences
      const prefStmt = db.prepare('INSERT INTO user_preferences (user_id, theme, primary_color) VALUES (?, ?, ?)');
      prefStmt.run(id, 'dark', '#10b981');

      // Seed default payment methods
      const pmStmt = db.prepare('INSERT INTO payment_methods (id, user_id, name) VALUES (?, ?, ?)');
      const defaultPMs = ['Crédito', 'Débito', 'Pix', 'Dinheiro', 'VR'];
      for (const pm of defaultPMs) {
        pmStmt.run(crypto.randomUUID(), id, pm);
      }
    });

    dbTransaction();

    const token = jwt.sign({ id, email }, JWT_SECRET, { expiresIn: '7d' });
    const role = email === 'alexandreb.oliveiravet@gmail.com' ? 'admin' : 'user';
    res.json({ token, user: { id, name, email, role, avatar: null, theme: 'dark', primary_color: '#10b981' } });
  } catch (error: any) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(400).json({ error: 'Email already exists' });
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const stmt = db.prepare(`
      SELECT u.*, p.theme, p.primary_color 
      FROM users u 
      LEFT JOIN user_preferences p ON u.id = p.user_id 
      WHERE u.email = ?
    `);
    const user = stmt.get(email) as any;

    if (!user) return res.status(400).json({ error: 'User not found' });

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) return res.status(400).json({ error: 'Invalid password' });

    // Auto-promote specific email to admin if not already
    if (user.email === 'alexandreb.oliveiravet@gmail.com' && user.role !== 'admin') {
      db.prepare('UPDATE users SET role = ? WHERE id = ?').run('admin', user.id);
      user.role = 'admin';
    }

    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ 
      token, 
      user: { 
        id: user.id, 
        name: user.name, 
        email: user.email, 
        role: user.role, 
        avatar: user.avatar, 
        theme: user.theme, 
        primary_color: user.primary_color 
      } 
    });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/auth/me', authenticateToken, (req: any, res) => {
  const stmt = db.prepare(`
    SELECT u.id, u.name, u.email, u.role, u.avatar, p.theme, p.primary_color 
    FROM users u 
    LEFT JOIN user_preferences p ON u.id = p.user_id 
    WHERE u.id = ?
  `);
  const user = stmt.get(req.user.id);
  res.json({ user });
});

app.put('/api/auth/profile', authenticateToken, (req: any, res) => {
  try {
    const { name, avatar } = req.body;
    const stmt = db.prepare('UPDATE users SET name = ?, avatar = ? WHERE id = ?');
    stmt.run(name, avatar, req.user.id);
    
    // Fetch updated user to return full object
    const updatedUser = db.prepare(`
      SELECT u.id, u.name, u.email, u.role, u.avatar, p.theme, p.primary_color 
      FROM users u 
      LEFT JOIN user_preferences p ON u.id = p.user_id 
      WHERE u.id = ?
    `).get(req.user.id);
    
    res.json({ success: true, user: updatedUser });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.put('/api/auth/password', authenticateToken, async (req: any, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const stmt = db.prepare('SELECT password FROM users WHERE id = ?');
    const user = stmt.get(req.user.id) as any;

    const validPassword = await bcrypt.compare(currentPassword, user.password);
    if (!validPassword) return res.status(400).json({ error: 'Senha atual incorreta' });

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    const updateStmt = db.prepare('UPDATE users SET password = ? WHERE id = ?');
    updateStmt.run(hashedPassword, req.user.id);

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Dashboard Stats
app.get('/api/dashboard', authenticateToken, (req: any, res) => {
  try {
    const userId = req.user.id;
    
    // Check and unlock achievements
    try {
      checkAchievements(userId);
      checkNotifications(userId);
    } catch (e) {
      console.error('Error checking achievements/notifications:', e);
    }
    
    // Get all accounts
    const accountsStmt = db.prepare('SELECT * FROM accounts WHERE user_id = ?');
    const accounts = accountsStmt.all(userId) as any[];

    // Get all boxes
    const boxesStmt = db.prepare('SELECT * FROM boxes WHERE user_id = ?');
    const boxes = boxesStmt.all(userId) as any[];
    
    // Get all transactions
    const txStmt = db.prepare('SELECT * FROM transactions WHERE user_id = ?');
    const allTransactions = txStmt.all(userId) as any[];
    
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    
    let operationalBalance = 0;
    let vrBalance = 0;
    let boxesBalance = 0;
    let incomesMonth = { amount: 0, count: 0 };
    let expensesMonth = { amount: 0, count: 0 };
    let expensesWithoutVR = 0;
    
    const expensesByCategoryMap: Record<string, number> = {};
    const balanceByInstitutionMap: Record<string, number> = {};

    accounts.forEach(acc => {
      if (acc.is_vr || acc.type === 'vr') {
        vrBalance += acc.balance;
      } else if (acc.type !== 'credit') {
        operationalBalance += acc.balance;
        
        const inst = acc.institution || 'Outros';
        balanceByInstitutionMap[inst] = (balanceByInstitutionMap[inst] || 0) + acc.balance;
      }
    });

    boxes.forEach(box => {
      boxesBalance += box.balance;
    });

    const totalBalance = operationalBalance + boxesBalance;

    // Categories map for names
    const catStmt = db.prepare('SELECT * FROM categories WHERE user_id = ?');
    const categories = catStmt.all(userId) as any[];
    const catMap = categories.reduce((acc, cat) => ({ ...acc, [cat.id]: cat.name }), {});

    allTransactions.forEach(tx => {
      const txDate = new Date(tx.date);
      const isCurrentMonth = txDate.getMonth() === currentMonth && txDate.getFullYear() === currentYear;
      
      if (isCurrentMonth) {
        if (tx.type === 'expense') {
          // Exclude invoice payments to avoid duplication
          if (tx.description && tx.description.startsWith('Pagamento Fatura')) {
            return;
          }

          expensesMonth.amount += tx.amount;
          expensesMonth.count += 1;
          
          const acc = accounts.find(a => a.id === tx.account_id);
          if (!acc || (!acc.is_vr && acc.type !== 'vr')) {
            expensesWithoutVR += tx.amount;
          }

          const catName = catMap[tx.category_id] || 'Outros';
          expensesByCategoryMap[catName] = (expensesByCategoryMap[catName] || 0) + tx.amount;
        } else if (tx.type === 'income') {
          incomesMonth.amount += tx.amount;
          incomesMonth.count += 1;
        }
      }
    });

    const savingsRate = incomesMonth.amount > 0 
      ? Math.max(0, Math.round(((incomesMonth.amount - expensesMonth.amount) / incomesMonth.amount) * 100))
      : 0;

    // Calculate Health Score (0-100)
    // 50 points for positive cash flow, 30 points for savings rate > 20%, 20 points for having emergency fund (boxes)
    let healthScore = 0;
    if (incomesMonth.amount > expensesMonth.amount) healthScore += 50;
    else if (incomesMonth.amount > 0) healthScore += Math.max(0, 50 * (1 - (expensesMonth.amount / incomesMonth.amount)));
    
    if (savingsRate >= 20) healthScore += 30;
    else healthScore += (savingsRate / 20) * 30;

    if (boxesBalance > expensesMonth.amount * 3) healthScore += 20; // 3 months of expenses saved
    else if (expensesMonth.amount > 0) healthScore += Math.min(20, (boxesBalance / (expensesMonth.amount * 3)) * 20);
    
    healthScore = Math.round(healthScore);

    const expensesByCategory = Object.entries(expensesByCategoryMap).map(([name, value]) => ({ name, value }));
    const balanceByInstitution = Object.entries(balanceByInstitutionMap).map(([name, value]) => ({ name, value }));

    // Cash flow 6 months & Patrimony Evolution
    const cashFlow6Months = [];
    const patrimonyEvolution = [];
    let runningPatrimony = totalBalance; // Start from current and go backwards to calculate history

    // First calculate total historical net flow to find starting point 6 months ago
    let historicalNetFlow = 0;
    allTransactions.forEach(tx => {
      const txDate = new Date(tx.date);
      const isWithin6Months = txDate >= new Date(now.getFullYear(), now.getMonth() - 5, 1);
      if (isWithin6Months) {
        if (tx.type === 'income') historicalNetFlow += tx.amount;
        if (tx.type === 'expense') historicalNetFlow -= tx.amount;
      }
    });
    
    let currentHistoricalPatrimony = totalBalance - historicalNetFlow;

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthName = d.toLocaleString('default', { month: 'short' });
      
      let monthIncome = 0;
      let monthExpense = 0;
      
      allTransactions.forEach(tx => {
        const txDate = new Date(tx.date);
        if (txDate.getMonth() === d.getMonth() && txDate.getFullYear() === d.getFullYear()) {
          if (tx.type === 'income') monthIncome += tx.amount;
          if (tx.type === 'expense') monthExpense += tx.amount;
        }
      });
      
      currentHistoricalPatrimony += (monthIncome - monthExpense);
      
      cashFlow6Months.push({
        name: monthName,
        amount: monthIncome - monthExpense
      });

      patrimonyEvolution.push({
        name: monthName,
        amount: currentHistoricalPatrimony
      });
    }

    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    const pendingBillsStmt = db.prepare('SELECT * FROM bills_to_pay WHERE user_id = ? AND status = ? AND due_date <= ? ORDER BY due_date ASC');
    const pendingBills = pendingBillsStmt.all(userId, 'pending', endOfMonth.toISOString()) as any[];

    const pendingReceivablesStmt = db.prepare('SELECT * FROM receivables WHERE user_id = ? AND status = ? AND expected_date <= ? ORDER BY expected_date ASC');
    const pendingReceivables = pendingReceivablesStmt.all(userId, 'pending', endOfMonth.toISOString()) as any[];

    // Budgets
    const budgetsStmt = db.prepare('SELECT b.*, c.name as category_name FROM budgets b JOIN categories c ON b.category_id = c.id WHERE b.user_id = ?');
    const budgets = budgetsStmt.all(userId) as any[];
    const budgetsWithProgress = budgets.map(budget => {
      const spent = allTransactions
        .filter(tx => tx.category_id === budget.category_id && tx.type === 'expense' && new Date(tx.date).getMonth() === currentMonth && new Date(tx.date).getFullYear() === currentYear)
        .reduce((sum, tx) => sum + tx.amount, 0);
      return { ...budget, spent, percentage: budget.amount > 0 ? Math.round((spent / budget.amount) * 100) : 0 };
    });

    // Abnormal Spending Detection
    const lastMonth = currentMonth === 0 ? 11 : currentMonth - 1;
    const lastMonthYear = currentMonth === 0 ? currentYear - 1 : currentYear;
    const abnormalSpending = [];
    
    for (const catId in catMap) {
      const currentSpent = allTransactions
        .filter(tx => tx.category_id === catId && tx.type === 'expense' && new Date(tx.date).getMonth() === currentMonth && new Date(tx.date).getFullYear() === currentYear)
        .reduce((sum, tx) => sum + tx.amount, 0);
      
      const lastMonthSpent = allTransactions
        .filter(tx => tx.category_id === catId && tx.type === 'expense' && new Date(tx.date).getMonth() === lastMonth && new Date(tx.date).getFullYear() === lastMonthYear)
        .reduce((sum, tx) => sum + tx.amount, 0);
      
      if (lastMonthSpent > 0 && currentSpent > lastMonthSpent * 1.2) {
        const diff = ((currentSpent - lastMonthSpent) / lastMonthSpent) * 100;
        abnormalSpending.push({
          category: catMap[catId],
          diff: Math.round(diff),
          currentSpent,
          lastMonthSpent
        });
      }
    }

    // Balance Prediction
    const totalPendingBills = pendingBills.reduce((sum, b) => sum + b.amount, 0);
    const totalPendingReceivables = pendingReceivables.reduce((sum, r) => sum + r.amount, 0);
    
    // Future credit card invoices (not paid)
    const futureInvoicesStmt = db.prepare('SELECT SUM(total_amount) as total FROM credit_card_invoices WHERE user_id = ? AND status != ?');
    const futureInvoices = (futureInvoicesStmt.get(userId, 'paid') as any).total || 0;

    const predictedBalance7Days = operationalBalance + totalPendingReceivables - totalPendingBills - futureInvoices; // Simplified
    const predictedBalance30Days = predictedBalance7Days; // Simplified for now

    res.json({
      totalBalance: operationalBalance + boxesBalance,
      operationalBalance,
      vrBalance,
      boxesBalance,
      incomesMonth,
      expensesMonth,
      expensesWithoutVR,
      savingsRate,
      healthScore,
      cashFlow6Months,
      patrimonyEvolution,
      expensesByCategory,
      balanceByInstitution,
      accounts,
      boxes,
      pendingBills,
      pendingReceivables,
      budgets: budgetsWithProgress,
      abnormalSpending
    });
  } catch (error: any) {
    console.error('Dashboard Error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// Categories
app.get('/api/categories', authenticateToken, (req: any, res) => {
  const stmt = db.prepare('SELECT * FROM categories WHERE user_id = ?');
  const categories = stmt.all(req.user.id);
  res.json(categories);
});

app.post('/api/categories', authenticateToken, (req: any, res) => {
  const { name, type } = req.body;
  const id = crypto.randomUUID();
  const stmt = db.prepare('INSERT INTO categories (id, user_id, name, type) VALUES (?, ?, ?, ?)');
  stmt.run(id, req.user.id, name, type);
  res.json({ id, name, type });
});

app.delete('/api/categories/:id', authenticateToken, (req: any, res) => {
  const stmt = db.prepare('DELETE FROM categories WHERE id = ? AND user_id = ?');
  stmt.run(req.params.id, req.user.id);
  res.json({ success: true });
});

app.put('/api/categories/:id', authenticateToken, (req: any, res) => {
  const { name, type } = req.body;
  const stmt = db.prepare('UPDATE categories SET name = ?, type = ? WHERE id = ? AND user_id = ?');
  stmt.run(name, type, req.params.id, req.user.id);
  res.json({ success: true });
});

// Payment Methods
app.get('/api/payment-methods', authenticateToken, (req: any, res) => {
  const stmt = db.prepare('SELECT * FROM payment_methods WHERE user_id = ?');
  const methods = stmt.all(req.user.id);
  res.json(methods);
});

app.post('/api/payment-methods', authenticateToken, (req: any, res) => {
  const { name } = req.body;
  const id = crypto.randomUUID();
  const stmt = db.prepare('INSERT INTO payment_methods (id, user_id, name) VALUES (?, ?, ?)');
  stmt.run(id, req.user.id, name);
  res.json({ id, name });
});

app.delete('/api/payment-methods/:id', authenticateToken, (req: any, res) => {
  const stmt = db.prepare('DELETE FROM payment_methods WHERE id = ? AND user_id = ?');
  stmt.run(req.params.id, req.user.id);
  res.json({ success: true });
});

// Accounts
app.get('/api/accounts', authenticateToken, (req: any, res) => {
  const stmt = db.prepare('SELECT * FROM accounts WHERE user_id = ?');
  const accounts = stmt.all(req.user.id);
  res.json(accounts);
});

app.post('/api/accounts', authenticateToken, (req: any, res) => {
  try {
    const userId = req.user.id;
    console.log('Creating account for user:', userId);

    // Verify user exists
    const user = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
    if (!user) {
      console.error('User not found in database:', userId);
      return res.status(401).json({ error: 'User not found. Please log in again.' });
    }

    const { name, institution, balance, type, cdi_rate, is_vr, color, credit_limit, closing_day, due_day, card_style, card_color } = req.body;
    const id = crypto.randomUUID();
    const stmt = db.prepare('INSERT INTO accounts (id, user_id, name, institution, balance, type, cdi_rate, is_vr, color, credit_limit, closing_day, due_day, card_style, card_color) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    stmt.run(id, userId, name, institution, balance || 0, type, cdi_rate || 0, is_vr ? 1 : 0, color || '#1e293b', credit_limit || 0, closing_day || 1, due_day || 5, card_style || 'nubank', card_color || '#8A05BE');
    res.json({ id, name, institution, balance, type, cdi_rate, is_vr, color, credit_limit, closing_day, due_day, card_style, card_color });
  } catch (error: any) {
    console.error('Error creating account:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

app.put('/api/accounts/:id', authenticateToken, (req: any, res) => {
  try {
    const { name, institution, balance, type, cdi_rate, is_vr, color, credit_limit, closing_day, due_day, card_style, card_color } = req.body;
    const stmt = db.prepare('UPDATE accounts SET name = ?, institution = ?, balance = ?, type = ?, cdi_rate = ?, is_vr = ?, color = ?, credit_limit = ?, closing_day = ?, due_day = ?, card_style = ?, card_color = ? WHERE id = ? AND user_id = ?');
    stmt.run(name, institution, balance, type, cdi_rate, is_vr ? 1 : 0, color, credit_limit, closing_day, due_day, card_style, card_color, req.params.id, req.user.id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/accounts/:id', authenticateToken, (req: any, res) => {
  try {
    const accountId = req.params.id;
    const userId = req.user.id;

    // Check if account has transactions
    const txCount = (db.prepare('SELECT COUNT(*) as count FROM transactions WHERE account_id = ?').get(accountId) as any).count;
    
    if (txCount > 0) {
      db.prepare('DELETE FROM transactions WHERE account_id = ? AND user_id = ?').run(accountId, userId);
    }

    // Delete related credit card records
    db.prepare('DELETE FROM credit_card_purchases WHERE account_id = ? AND user_id = ?').run(accountId, userId);
    db.prepare('DELETE FROM credit_card_invoices WHERE account_id = ? AND user_id = ?').run(accountId, userId);
    
    // Delete related boxes
    db.prepare('DELETE FROM boxes WHERE account_id = ? AND user_id = ?').run(accountId, userId);

    const stmt = db.prepare('DELETE FROM accounts WHERE id = ? AND user_id = ?');
    stmt.run(accountId, userId);
    res.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting account:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

app.post('/api/accounts/transfer', authenticateToken, (req: any, res) => {
  try {
    const { from_account_id, to_account_id, amount } = req.body;
    const userId = req.user.id;

    if (!from_account_id || !to_account_id || !amount || amount <= 0) {
      return res.status(400).json({ error: 'Parâmetros inválidos para transferência.' });
    }

    if (from_account_id === to_account_id) {
      return res.status(400).json({ error: 'Conta de origem e destino não podem ser a mesma.' });
    }

    const dbTransaction = db.transaction(() => {
      const fromAccStmt = db.prepare('SELECT balance, type FROM accounts WHERE id = ? AND user_id = ?');
      const fromAccount = fromAccStmt.get(from_account_id, userId) as any;

      const toAccStmt = db.prepare('SELECT balance, type FROM accounts WHERE id = ? AND user_id = ?');
      const toAccount = toAccStmt.get(to_account_id, userId) as any;

      if (!fromAccount) throw new Error('Conta de origem não encontrada.');
      if (!toAccount) throw new Error('Conta de destino não encontrada.');

      if (fromAccount.balance < amount && fromAccount.type !== 'credit') {
        throw new Error('Saldo insuficiente na conta de origem.');
      }

      // Update from account
      let newFromBalance = fromAccount.balance;
      if (fromAccount.type === 'credit') newFromBalance += amount; // Credit card debt increases
      else newFromBalance -= amount;
      
      db.prepare('UPDATE accounts SET balance = ? WHERE id = ?').run(newFromBalance, from_account_id);

      // Update to account
      let newToBalance = toAccount.balance;
      if (toAccount.type === 'credit') newToBalance -= amount; // Paying off credit card debt
      else newToBalance += amount;

      db.prepare('UPDATE accounts SET balance = ? WHERE id = ?').run(newToBalance, to_account_id);
    });

    dbTransaction();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Credit Cards
app.get('/api/credit-cards/:id/invoices', authenticateToken, (req: any, res) => {
  try {
    const stmt = db.prepare('SELECT * FROM credit_card_invoices WHERE account_id = ? AND user_id = ? ORDER BY due_date DESC');
    const invoices = stmt.all(req.params.id, req.user.id);
    res.json(invoices);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/credit-cards/invoices/:id/pay', authenticateToken, (req: any, res) => {
  try {
    const { id } = req.params;
    const { payment_account_id } = req.body;
    
    const dbTransaction = db.transaction(() => {
      // Get invoice
      const invStmt = db.prepare('SELECT * FROM credit_card_invoices WHERE id = ? AND user_id = ?');
      const invoice = invStmt.get(id, req.user.id) as any;
      
      if (!invoice) throw new Error('Invoice not found');
      if (invoice.status === 'paid') throw new Error('Invoice already paid');
      
      // Update invoice status
      const updateInvStmt = db.prepare('UPDATE credit_card_invoices SET status = ? WHERE id = ?');
      updateInvStmt.run('paid', id);
      
      // Create a transaction for the payment
      const txId = crypto.randomUUID();
      const txStmt = db.prepare('INSERT INTO transactions (id, user_id, account_id, category_id, type, amount, description, date, payment_method) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      
      // Assuming we have a category for credit card payment or we just use null
      // We'll use a generic description
      const description = `Pagamento Fatura ${invoice.month}/${invoice.year}`;
      const date = new Date().toISOString().split('T')[0];
      
      txStmt.run(txId, req.user.id, payment_account_id, null, 'expense', invoice.total_amount, description, date, 'credit');
      
      // Update account balance
      const accStmt = db.prepare('SELECT balance FROM accounts WHERE id = ? AND user_id = ?');
      const account = accStmt.get(payment_account_id, req.user.id) as any;
      
      if (account) {
        const newBalance = account.balance - invoice.total_amount;
        const updateAccStmt = db.prepare('UPDATE accounts SET balance = ? WHERE id = ?');
        updateAccStmt.run(newBalance, payment_account_id);
      }
    });
    
    dbTransaction();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/credit-cards/purchases', authenticateToken, (req: any, res) => {
  try {
    const stmt = db.prepare(`
      SELECT p.*, a.name as account_name 
      FROM credit_card_purchases p
      JOIN accounts a ON p.account_id = a.id
      WHERE p.user_id = ? 
      ORDER BY p.date DESC LIMIT 100
    `);
    const purchases = stmt.all(req.user.id);
    res.json(purchases);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/credit-cards/purchases/:id', authenticateToken, (req: any, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    
    const purchase = db.prepare('SELECT * FROM credit_card_purchases WHERE id = ? AND user_id = ?').get(id, userId) as any;
    if (!purchase) {
      return res.status(404).json({ error: 'Purchase not found' });
    }

    const dbTransaction = db.transaction(() => {
      // Find all installments for this purchase
      const installments = db.prepare(`
        SELECT * FROM credit_card_purchases 
        WHERE user_id = ? AND account_id = ? AND description = ? AND date = ? AND total_installments = ?
      `).all(userId, purchase.account_id, purchase.description, purchase.date, purchase.total_installments) as any[];

      for (const inst of installments) {
        // Subtract from invoice
        db.prepare('UPDATE credit_card_invoices SET total_amount = total_amount - ? WHERE id = ?').run(inst.amount, inst.invoice_id);
        
        // Delete the installment
        db.prepare('DELETE FROM credit_card_purchases WHERE id = ?').run(inst.id);
      }
      
      // Clean up empty invoices
      db.prepare('DELETE FROM credit_card_invoices WHERE total_amount <= 0').run();
    });

    dbTransaction();
    res.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting purchase:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/credit-cards/purchases', authenticateToken, (req: any, res) => {
  try {
    const { account_id, category_id, amount, description, date, installments } = req.body;
    const totalInstallments = installments || 1;
    const installmentAmount = amount / totalInstallments;
    
    const dbTransaction = db.transaction(() => {
      // Get account details for closing_day and due_day
      const accStmt = db.prepare('SELECT closing_day, due_day FROM accounts WHERE id = ? AND user_id = ?');
      const account = accStmt.get(account_id, req.user.id) as any;
      
      if (!account) throw new Error('Account not found');
      
      const purchaseDate = new Date(date);
      let currentMonth = purchaseDate.getMonth() + 1; // 1-12
      let currentYear = purchaseDate.getFullYear();
      
      // If purchase is on or after closing day, it goes to the next month's invoice
      if (purchaseDate.getDate() >= account.closing_day) {
        currentMonth++;
        if (currentMonth > 12) {
          currentMonth = 1;
          currentYear++;
        }
      }
      
      for (let i = 1; i <= totalInstallments; i++) {
        // Find or create invoice
        const invStmt = db.prepare('SELECT id FROM credit_card_invoices WHERE account_id = ? AND month = ? AND year = ? AND user_id = ?');
        let invoice = invStmt.get(account_id, currentMonth, currentYear, req.user.id) as any;
        
        let invoiceId;
        if (invoice) {
          invoiceId = invoice.id;
          // Update invoice total
          const updateInvStmt = db.prepare('UPDATE credit_card_invoices SET total_amount = total_amount + ? WHERE id = ?');
          updateInvStmt.run(installmentAmount, invoiceId);
        } else {
          invoiceId = crypto.randomUUID();
          // Calculate due date
          let dueMonth = currentMonth;
          let dueYear = currentYear;
          // If due day is less than closing day, it means due date is in the next month
          if (account.due_day < account.closing_day) {
             dueMonth++;
             if (dueMonth > 12) {
               dueMonth = 1;
               dueYear++;
             }
          }
          const dueDate = new Date(dueYear, dueMonth - 1, account.due_day).toISOString();
          
          const createInvStmt = db.prepare('INSERT INTO credit_card_invoices (id, user_id, account_id, month, year, total_amount, due_date) VALUES (?, ?, ?, ?, ?, ?, ?)');
          createInvStmt.run(invoiceId, req.user.id, account_id, currentMonth, currentYear, installmentAmount, dueDate);
        }
        
        // Insert purchase
        const purchaseId = crypto.randomUUID();
        const insertPurStmt = db.prepare(`
          INSERT INTO credit_card_purchases 
          (id, user_id, account_id, invoice_id, category_id, description, amount, date, installment_number, total_installments) 
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        insertPurStmt.run(purchaseId, req.user.id, account_id, invoiceId, category_id, description, installmentAmount, date, i, totalInstallments);
        
        // Move to next month for next installment
        currentMonth++;
        if (currentMonth > 12) {
          currentMonth = 1;
          currentYear++;
        }
      }

      // Update account balance (used limit)
      const updateAccStmt = db.prepare('UPDATE accounts SET balance = balance + ? WHERE id = ?');
      updateAccStmt.run(amount, account_id);
    });
    
    dbTransaction();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Boxes
app.get('/api/boxes', authenticateToken, (req: any, res) => {
  try {
    const stmt = db.prepare('SELECT id, name, balance as current_amount, target_amount, color, account_id FROM boxes WHERE user_id = ?');
    const boxes = stmt.all(req.user.id);
    res.json(boxes);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/boxes', authenticateToken, (req: any, res) => {
  try {
    const { name, target_amount, current_amount, color, account_id } = req.body;
    const id = crypto.randomUUID();
    
    const dbTransaction = db.transaction(() => {
      const stmt = db.prepare('INSERT INTO boxes (id, user_id, name, target_amount, balance, color, account_id) VALUES (?, ?, ?, ?, ?, ?, ?)');
      stmt.run(id, req.user.id, name, target_amount || 0, current_amount || 0, color || '#3b82f6', account_id || null);
      
      if (account_id && current_amount > 0) {
        const accStmt = db.prepare('SELECT balance FROM accounts WHERE id = ? AND user_id = ?');
        const account = accStmt.get(account_id, req.user.id) as any;
        if (account) {
          if (current_amount > account.balance) {
            throw new Error('Saldo insuficiente na conta vinculada para este depósito inicial.');
          }
          const newAccBalance = account.balance - current_amount;
          const updateAccStmt = db.prepare('UPDATE accounts SET balance = ? WHERE id = ?');
          updateAccStmt.run(newAccBalance, account_id);
        }
      }
    });
    
    dbTransaction();
    res.json({ id, name, target_amount, current_amount, color, account_id });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/boxes/:id', authenticateToken, (req: any, res) => {
  try {
    const boxId = req.params.id;
    
    const dbTransaction = db.transaction(() => {
      const boxStmt = db.prepare('SELECT balance, account_id FROM boxes WHERE id = ? AND user_id = ?');
      const box = boxStmt.get(boxId, req.user.id) as any;
      
      if (box) {
        if (box.account_id && box.balance > 0) {
          const accStmt = db.prepare('SELECT balance FROM accounts WHERE id = ? AND user_id = ?');
          const account = accStmt.get(box.account_id, req.user.id) as any;
          if (account) {
            const newAccBalance = account.balance + box.balance;
            const updateAccStmt = db.prepare('UPDATE accounts SET balance = ? WHERE id = ?');
            updateAccStmt.run(newAccBalance, box.account_id);
          }
        }
        
        const stmt = db.prepare('DELETE FROM boxes WHERE id = ? AND user_id = ?');
        stmt.run(boxId, req.user.id);
      }
    });
    
    dbTransaction();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/boxes/:id', authenticateToken, (req: any, res) => {
  try {
    const { name, target_amount, color, account_id } = req.body;
    const stmt = db.prepare('UPDATE boxes SET name = ?, target_amount = ?, color = ?, account_id = ? WHERE id = ? AND user_id = ?');
    stmt.run(name, target_amount, color, account_id, req.params.id, req.user.id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/boxes/:id/deposit', authenticateToken, (req: any, res) => {
  try {
    const { amount, account_id } = req.body;
    const boxId = req.params.id;
    
    const dbTransaction = db.transaction(() => {
      const boxStmt = db.prepare('SELECT balance, account_id FROM boxes WHERE id = ? AND user_id = ?');
      const box = boxStmt.get(boxId, req.user.id) as any;
      
      if (box) {
        const newBalance = box.balance + amount;
        
        // Use provided account_id or the linked account
        const targetAccountId = account_id || box.account_id;
        
        // Update account balance if linked or provided
        if (targetAccountId) {
          const accStmt = db.prepare('SELECT balance FROM accounts WHERE id = ? AND user_id = ?');
          const account = accStmt.get(targetAccountId, req.user.id) as any;
          
          if (account) {
            if (amount > 0 && account.type !== 'credit' && amount > account.balance) {
              throw new Error('Saldo insuficiente na conta para este depósito.');
            }
            if (amount < 0 && Math.abs(amount) > box.balance) {
              throw new Error('Saldo insuficiente na caixinha para este resgate.');
            }

            let newAccBalance = account.balance;
            if (account.type === 'credit') {
              // For credit cards, transferring TO a box increases debt (balance)
              // Transferring FROM a box decreases debt (balance)
              newAccBalance = account.balance + amount;
            } else {
              // For normal accounts, transferring TO a box decreases balance
              // Transferring FROM a box increases balance
              newAccBalance = account.balance - amount;
            }

            const updateAccStmt = db.prepare('UPDATE accounts SET balance = ? WHERE id = ?');
            updateAccStmt.run(newAccBalance, targetAccountId);
          } else {
             throw new Error('Conta não encontrada.');
          }
        } else {
           if (amount < 0 && Math.abs(amount) > box.balance) {
              throw new Error('Saldo insuficiente na caixinha para este resgate.');
           }
        }

        // Update box balance
        const updateStmt = db.prepare('UPDATE boxes SET balance = ? WHERE id = ?');
        updateStmt.run(newBalance, boxId);
      }
    });
    
    dbTransaction();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Bills to Pay
app.get('/api/bills-to-pay', authenticateToken, (req: any, res) => {
  try {
    const stmt = db.prepare('SELECT * FROM bills_to_pay WHERE user_id = ? ORDER BY due_date ASC');
    const bills = stmt.all(req.user.id);
    res.json(bills);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/bills-to-pay', authenticateToken, (req: any, res) => {
  try {
    const { name, amount, due_date, category_id, account_id, is_recurrent, is_variable, frequency } = req.body;
    const id = crypto.randomUUID();
    const stmt = db.prepare('INSERT INTO bills_to_pay (id, user_id, name, amount, due_date, category_id, account_id, is_recurrent, is_variable, frequency, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    stmt.run(id, req.user.id, name, amount, due_date, category_id, account_id, is_recurrent ? 1 : 0, is_variable ? 1 : 0, frequency || 'once', 'pending');
    res.json({ id, name, amount, due_date, category_id, account_id, is_recurrent, is_variable, frequency });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/bills-to-pay/:id/pay', authenticateToken, (req: any, res) => {
  try {
    const { id } = req.params;
    const { account_id, payment_date, amount } = req.body;
    
    const dbTransaction = db.transaction(() => {
      const billStmt = db.prepare('SELECT * FROM bills_to_pay WHERE id = ? AND user_id = ?');
      const bill = billStmt.get(id, req.user.id) as any;
      
      if (!bill) throw new Error('Bill not found');
      if (bill.status === 'paid') throw new Error('Bill already paid');
      
      const finalAmount = amount !== undefined ? amount : bill.amount;

      // Update bill status and potentially amount if variable
      const updateBillStmt = db.prepare('UPDATE bills_to_pay SET status = ?, payment_date = ?, account_id = ?, amount = ? WHERE id = ?');
      updateBillStmt.run('paid', payment_date || new Date().toISOString(), account_id || bill.account_id, finalAmount, id);
      
      // Create transaction
      const txId = crypto.randomUUID();
      const txStmt = db.prepare('INSERT INTO transactions (id, user_id, account_id, category_id, type, amount, description, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      txStmt.run(txId, req.user.id, account_id || bill.account_id, bill.category_id, 'expense', finalAmount, bill.name, payment_date || new Date().toISOString());
      
      // Update account balance
      const accStmt = db.prepare('SELECT balance FROM accounts WHERE id = ? AND user_id = ?');
      const account = accStmt.get(account_id || bill.account_id, req.user.id) as any;
      
      if (account) {
        const newBalance = account.balance - finalAmount;
        const updateAccStmt = db.prepare('UPDATE accounts SET balance = ? WHERE id = ?');
        updateAccStmt.run(newBalance, account_id || bill.account_id);
      }

      // If recurrent, create next bill
      if (bill.is_recurrent) {
        const nextDueDate = new Date(bill.due_date);
        if (bill.frequency === 'monthly') {
          nextDueDate.setMonth(nextDueDate.getMonth() + 1);
        } else if (bill.frequency === 'yearly') {
          nextDueDate.setFullYear(nextDueDate.getFullYear() + 1);
        }
        
        const nextId = crypto.randomUUID();
        const nextStmt = db.prepare('INSERT INTO bills_to_pay (id, user_id, name, amount, due_date, category_id, account_id, is_recurrent, frequency, status, is_variable) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        nextStmt.run(nextId, req.user.id, bill.name, bill.amount, nextDueDate.toISOString(), bill.category_id, bill.account_id, 1, bill.frequency, 'pending', bill.is_variable);
      }
    });
    
    dbTransaction();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/bills-to-pay/:id', authenticateToken, (req: any, res) => {
  try {
    const stmt = db.prepare('DELETE FROM bills_to_pay WHERE id = ? AND user_id = ?');
    stmt.run(req.params.id, req.user.id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/bills-to-pay/:id', authenticateToken, (req: any, res) => {
  try {
    const { name, amount, due_date, category_id, account_id, is_recurrent, frequency, is_variable } = req.body;
    const stmt = db.prepare('UPDATE bills_to_pay SET name = ?, amount = ?, due_date = ?, category_id = ?, account_id = ?, is_recurrent = ?, frequency = ?, is_variable = ? WHERE id = ? AND user_id = ?');
    stmt.run(name, amount, due_date, category_id, account_id, is_recurrent ? 1 : 0, frequency, is_variable ? 1 : 0, req.params.id, req.user.id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Receivables
app.get('/api/receivables', authenticateToken, (req: any, res) => {
  try {
    const stmt = db.prepare('SELECT * FROM receivables WHERE user_id = ? ORDER BY expected_date ASC');
    const items = stmt.all(req.user.id);
    res.json(items);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/receivables', authenticateToken, (req: any, res) => {
  try {
    const { name, amount, expected_date, description, category_id, account_id } = req.body;
    const id = crypto.randomUUID();
    const stmt = db.prepare('INSERT INTO receivables (id, user_id, name, amount, expected_date, description, category_id, account_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    stmt.run(id, req.user.id, name, amount, expected_date, description, category_id, account_id, 'pending');
    res.json({ id, name, amount, expected_date, description, category_id, account_id });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/receivables/:id/receive', authenticateToken, (req: any, res) => {
  try {
    const { id } = req.params;
    const { account_id, date } = req.body;
    
    const dbTransaction = db.transaction(() => {
      const recStmt = db.prepare('SELECT * FROM receivables WHERE id = ? AND user_id = ?');
      const receivable = recStmt.get(id, req.user.id) as any;
      
      if (!receivable) throw new Error('Receivable not found');
      if (receivable.status === 'received') throw new Error('Already received');
      
      // Update status
      const updateStmt = db.prepare('UPDATE receivables SET status = ? WHERE id = ?');
      updateStmt.run('received', id);
      
      // Create transaction
      const txId = crypto.randomUUID();
      const txStmt = db.prepare('INSERT INTO transactions (id, user_id, account_id, category_id, type, amount, description, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      txStmt.run(txId, req.user.id, account_id, receivable.category_id, 'income', receivable.amount, receivable.name, date || new Date().toISOString());
      
      // Update account balance
      const accStmt = db.prepare('SELECT balance FROM accounts WHERE id = ? AND user_id = ?');
      const account = accStmt.get(account_id, req.user.id) as any;
      
      if (account) {
        const newBalance = account.balance + receivable.amount;
        const updateAccStmt = db.prepare('UPDATE accounts SET balance = ? WHERE id = ?');
        updateAccStmt.run(newBalance, account_id);
      }
    });
    
    dbTransaction();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/receivables/:id', authenticateToken, (req: any, res) => {
  try {
    const stmt = db.prepare('DELETE FROM receivables WHERE id = ? AND user_id = ?');
    stmt.run(req.params.id, req.user.id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/receivables/:id', authenticateToken, (req: any, res) => {
  try {
    const { name, amount, expected_date, description, category_id, account_id } = req.body;
    const stmt = db.prepare('UPDATE receivables SET name = ?, amount = ?, expected_date = ?, description = ?, category_id = ?, account_id = ? WHERE id = ? AND user_id = ?');
    stmt.run(name, amount, expected_date, description, category_id, account_id, req.params.id, req.user.id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// User Preferences
app.get('/api/user-preferences', authenticateToken, (req: any, res) => {
  try {
    const stmt = db.prepare('SELECT * FROM user_preferences WHERE user_id = ?');
    let prefs = stmt.get(req.user.id) as any;
    if (!prefs) {
      const id = crypto.randomUUID();
      const insertStmt = db.prepare('INSERT INTO user_preferences (user_id, theme, primary_color) VALUES (?, ?, ?)');
      insertStmt.run(req.user.id, 'dark', '#10b981');
      prefs = { user_id: req.user.id, theme: 'dark', primary_color: '#10b981' };
    }
    res.json(prefs);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/user-preferences', authenticateToken, (req: any, res) => {
  try {
    const { theme, primary_color } = req.body;
    const stmt = db.prepare('UPDATE user_preferences SET theme = ?, primary_color = ? WHERE user_id = ?');
    stmt.run(theme, primary_color, req.user.id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Notifications
app.get('/api/notifications', authenticateToken, (req: any, res) => {
  try {
    const stmt = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50');
    const items = stmt.all(req.user.id);
    res.json(items);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/notifications/:id/read', authenticateToken, (req: any, res) => {
  try {
    const { id } = req.params;
    const stmt = db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?');
    stmt.run(id, req.user.id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/notifications/read-all', authenticateToken, (req: any, res) => {
  try {
    const stmt = db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?');
    stmt.run(req.user.id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Achievements
app.get('/api/achievements', authenticateToken, (req: any, res) => {
  try {
    const stmt = db.prepare('SELECT * FROM achievements WHERE user_id = ? ORDER BY unlocked_at DESC');
    const items = stmt.all(req.user.id);
    res.json(items);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/achievements', authenticateToken, (req: any, res) => {
  try {
    const { type, name, description, icon, points } = req.body;
    const id = crypto.randomUUID();
    const stmt = db.prepare('INSERT INTO achievements (id, user_id, type, name, description, icon, points) VALUES (?, ?, ?, ?, ?, ?, ?)');
    stmt.run(id, req.user.id, type || 'custom', name, description, icon, points || 10);
    res.json({ id, type: type || 'custom', name, description, icon, points });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Transactions
app.get('/api/transactions', authenticateToken, (req: any, res) => {
  const stmt = db.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY date DESC LIMIT 50');
  const transactions = stmt.all(req.user.id);
  res.json(transactions);
});

app.post('/api/transactions', authenticateToken, (req: any, res) => {
  const { account_id, box_id, category_id, type, amount, description, date, payment_method } = req.body;
  const id = crypto.randomUUID();
  
  const dbTransaction = db.transaction(() => {
    // Insert transaction
    const stmt = db.prepare('INSERT INTO transactions (id, user_id, account_id, box_id, category_id, type, amount, description, date, payment_method) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    stmt.run(id, req.user.id, account_id, box_id, category_id, type, amount, description, date, payment_method);
    
    // Update account balance ONLY IF it's not a box transaction
    // If it's a box transaction, the money is already deducted from the account balance
    if (!box_id) {
      const accStmt = db.prepare('SELECT balance FROM accounts WHERE id = ? AND user_id = ?');
      const account = accStmt.get(account_id, req.user.id) as any;
      
      if (account) {
        let newBalance = account.balance;
        if (account.type === 'credit') {
          // For credit cards, expense increases debt (balance), income decreases it
          if (type === 'income') newBalance -= amount;
          else if (type === 'expense') newBalance += amount;
        } else {
          // For normal accounts, income increases balance, expense decreases it
          if (type === 'income') newBalance += amount;
          else if (type === 'expense') newBalance -= amount;
        }
        
        const updateAccStmt = db.prepare('UPDATE accounts SET balance = ? WHERE id = ?');
        updateAccStmt.run(newBalance, account_id);
      }
    }

    // Update box balance if applicable
    if (box_id) {
      const boxStmt = db.prepare('SELECT balance FROM boxes WHERE id = ? AND user_id = ?');
      const box = boxStmt.get(box_id, req.user.id) as any;
      if (box) {
        let newBoxBalance = box.balance;
        if (type === 'income') newBoxBalance += amount;
        else if (type === 'expense') newBoxBalance -= amount;
        
        const updateBoxStmt = db.prepare('UPDATE boxes SET balance = ? WHERE id = ?');
        updateBoxStmt.run(newBoxBalance, box_id);
      }
    }
  });
  
  try {
    dbTransaction();
    res.json({ id, success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to process transaction' });
  }
});

app.put('/api/transactions/:id', authenticateToken, (req: any, res) => {
  const { id } = req.params;
  const { account_id, box_id, category_id, type, amount, description, date, payment_method } = req.body;
  
  const dbTransaction = db.transaction(() => {
    // Get old transaction details
    const stmt = db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?');
    const oldTransaction = stmt.get(id, req.user.id) as any;
    
    if (!oldTransaction) throw new Error('Transaction not found');
    
    // Reverse old account balance update ONLY IF it wasn't a box transaction
    if (!oldTransaction.box_id) {
      const oldAccStmt = db.prepare('SELECT balance FROM accounts WHERE id = ? AND user_id = ?');
      const oldAccount = oldAccStmt.get(oldTransaction.account_id, req.user.id) as any;
      
      if (oldAccount) {
        let oldBalance = oldAccount.balance;
        if (oldTransaction.type === 'income') oldBalance -= oldTransaction.amount;
        else if (oldTransaction.type === 'expense') oldBalance += oldTransaction.amount;
        
        const updateOldAccStmt = db.prepare('UPDATE accounts SET balance = ? WHERE id = ?');
        updateOldAccStmt.run(oldBalance, oldTransaction.account_id);
      }
    } else {
      // Reverse old box balance update
      const oldBoxStmt = db.prepare('SELECT balance FROM boxes WHERE id = ? AND user_id = ?');
      const oldBox = oldBoxStmt.get(oldTransaction.box_id, req.user.id) as any;
      if (oldBox) {
        let oldBoxBalance = oldBox.balance;
        if (oldTransaction.type === 'income') oldBoxBalance -= oldTransaction.amount;
        else if (oldTransaction.type === 'expense') oldBoxBalance += oldTransaction.amount;
        
        const updateOldBoxStmt = db.prepare('UPDATE boxes SET balance = ? WHERE id = ?');
        updateOldBoxStmt.run(oldBoxBalance, oldTransaction.box_id);
      }
    }
    
    // Update transaction
    const updateStmt = db.prepare('UPDATE transactions SET account_id = ?, box_id = ?, category_id = ?, type = ?, amount = ?, description = ?, date = ?, payment_method = ? WHERE id = ? AND user_id = ?');
    updateStmt.run(account_id, box_id, category_id, type, amount, description, date, payment_method, id, req.user.id);
    
    // Apply new account balance update ONLY IF it's not a box transaction
    if (!box_id) {
      const newAccStmt = db.prepare('SELECT balance FROM accounts WHERE id = ? AND user_id = ?');
      const newAccount = newAccStmt.get(account_id, req.user.id) as any;
      
      if (newAccount) {
        let newBalance = newAccount.balance;
        if (type === 'income') newBalance += amount;
        else if (type === 'expense') newBalance -= amount;
        
        const updateNewAccStmt = db.prepare('UPDATE accounts SET balance = ? WHERE id = ?');
        updateNewAccStmt.run(newBalance, account_id);
      }
    } else {
      // Apply new box balance update
      const newBoxStmt = db.prepare('SELECT balance FROM boxes WHERE id = ? AND user_id = ?');
      const newBox = newBoxStmt.get(box_id, req.user.id) as any;
      if (newBox) {
        let newBoxBalance = newBox.balance;
        if (type === 'income') newBoxBalance += amount;
        else if (type === 'expense') newBoxBalance -= amount;
        
        const updateNewBoxStmt = db.prepare('UPDATE boxes SET balance = ? WHERE id = ?');
        updateNewBoxStmt.run(newBoxBalance, box_id);
      }
    }
  });
  
  try {
    dbTransaction();
    res.json({ success: true });
  } catch (error: any) {
    if (error.message === 'Transaction not found') {
      return res.status(404).json({ error: 'Transaction not found' });
    }
    res.status(500).json({ error: 'Failed to update transaction' });
  }
});

app.delete('/api/transactions/:id', authenticateToken, (req: any, res) => {
  const { id } = req.params;
  
  const dbTransaction = db.transaction(() => {
    // Get transaction details before deleting
    const stmt = db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?');
    const transaction = stmt.get(id, req.user.id) as any;
    
    if (!transaction) throw new Error('Transaction not found');
    
    // Delete transaction
    const delStmt = db.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?');
    delStmt.run(id, req.user.id);
    
    // Reverse account balance update ONLY IF it wasn't a box transaction
    if (!transaction.box_id) {
      const accStmt = db.prepare('SELECT balance FROM accounts WHERE id = ? AND user_id = ?');
      const account = accStmt.get(transaction.account_id, req.user.id) as any;
      
      if (account) {
        let newBalance = account.balance;
        if (transaction.type === 'income') newBalance -= transaction.amount;
        else if (transaction.type === 'expense') newBalance += transaction.amount;
        
        const updateAccStmt = db.prepare('UPDATE accounts SET balance = ? WHERE id = ?');
        updateAccStmt.run(newBalance, transaction.account_id);
      }
    } else {
      // Reverse box balance update
      const boxStmt = db.prepare('SELECT balance FROM boxes WHERE id = ? AND user_id = ?');
      const box = boxStmt.get(transaction.box_id, req.user.id) as any;
      if (box) {
        let newBoxBalance = box.balance;
        if (transaction.type === 'income') newBoxBalance -= transaction.amount;
        else if (transaction.type === 'expense') newBoxBalance += transaction.amount;
        
        const updateBoxStmt = db.prepare('UPDATE boxes SET balance = ? WHERE id = ?');
        updateBoxStmt.run(newBoxBalance, transaction.box_id);
      }
    }
  });
  
  try {
    dbTransaction();
    res.json({ success: true });
  } catch (error: any) {
    if (error.message === 'Transaction not found') {
      return res.status(404).json({ error: 'Transaction not found' });
    }
    res.status(500).json({ error: 'Failed to delete transaction' });
  }
});

// Budgets
app.get('/api/budgets', authenticateToken, (req: any, res) => {
  const stmt = db.prepare('SELECT b.*, c.name as category_name FROM budgets b JOIN categories c ON b.category_id = c.id WHERE b.user_id = ?');
  const budgets = stmt.all(req.user.id);
  res.json(budgets);
});

app.post('/api/budgets', authenticateToken, (req: any, res) => {
  const { category_id, amount, period } = req.body;
  const id = crypto.randomUUID();
  const stmt = db.prepare('INSERT INTO budgets (id, user_id, category_id, amount, period) VALUES (?, ?, ?, ?, ?)');
  stmt.run(id, req.user.id, category_id, amount, period || 'monthly');
  res.json({ id, category_id, amount, period });
});

app.delete('/api/budgets/:id', authenticateToken, (req: any, res) => {
  const stmt = db.prepare('DELETE FROM budgets WHERE id = ? AND user_id = ?');
  stmt.run(req.params.id, req.user.id);
  res.json({ success: true });
});

// Admin Endpoints
app.get('/api/admin/stats', authenticateToken, isAdmin, async (req: any, res) => {
  try {
    if (req.user.firebase) {
      const usersSnap = await db_admin.collection('users').get();
      
      // For transactions and accounts, we need to sum up across all users
      // collectionGroup is good for this
      const transactionsSnap = await db_admin.collectionGroup('transactions').get();
      const accountsSnap = await db_admin.collectionGroup('accounts').get();

      res.json({
        totalUsers: usersSnap.size,
        totalTransactions: transactionsSnap.size,
        totalAccounts: accountsSnap.size
      });
    } else {
      const totalUsers = (db.prepare('SELECT COUNT(*) as count FROM users').get() as any).count;
      const totalTransactions = (db.prepare('SELECT COUNT(*) as count FROM transactions').get() as any).count;
      const totalAccounts = (db.prepare('SELECT COUNT(*) as count FROM accounts').get() as any).count;
      res.json({ totalUsers, totalTransactions, totalAccounts });
    }
  } catch (error) {
    console.error('Admin stats error:', error);
    res.status(500).json({ error: 'Erro ao buscar estatísticas' });
  }
});

app.get('/api/admin/users', authenticateToken, isAdmin, async (req: any, res) => {
  try {
    if (req.user.firebase) {
      const usersSnap = await db_admin.collection('users').get();
      const users = usersSnap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      res.json(users);
    } else {
      const users = db.prepare('SELECT id, name, email, role, avatar, created_at FROM users').all();
      res.json(users);
    }
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar usuários' });
  }
});

app.put('/api/admin/users/:id', authenticateToken, isAdmin, async (req: any, res) => {
  try {
    const { id } = req.params;
    const { name, email, role } = req.body;
    
    if (req.user.firebase) {
      const updates: any = {};
      if (name) updates.name = name;
      if (role) updates.role = role;
      
      if (Object.keys(updates).length > 0) {
        await db_admin.collection('users').doc(id).update(updates);
      }
      
      if (email) {
        await auth_admin.updateUser(id, { email });
      }
      
      res.json({ success: true });
    } else {
      db.prepare('UPDATE users SET name = ?, email = ?, role = ? WHERE id = ?').run(name, email, role, id);
      res.json({ success: true });
    }
  } catch (error) {
    console.error('Admin update user error:', error);
    res.status(500).json({ error: 'Erro ao atualizar usuário' });
  }
});

app.put('/api/admin/users/:id/role', authenticateToken, isAdmin, async (req: any, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;
    if (req.user.firebase) {
      await db_admin.collection('users').doc(id).update({ role });
      res.json({ success: true });
    } else {
      db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
      res.json({ success: true });
    }
  } catch (error) {
    res.status(500).json({ error: 'Erro ao atualizar função do usuário' });
  }
});

app.put('/api/admin/users/:id/password', authenticateToken, isAdmin, async (req: any, res) => {
  try {
    const { id } = req.params;
    const { password } = req.body;
    if (req.user.firebase) {
      await auth_admin.updateUser(id, { password });
      res.json({ success: true });
    } else {
      const hashedPassword = await bcrypt.hash(password, 10);
      db.prepare('UPDATE users SET password = ? WHERE id = ?').run(hashedPassword, id);
      res.json({ success: true });
    }
  } catch (error) {
    res.status(500).json({ error: 'Erro ao redefinir senha do usuário' });
  }
});

app.delete('/api/admin/users/:id', authenticateToken, isAdmin, async (req: any, res) => {
  const targetId = req.params.id;
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'Você não pode excluir sua própria conta.' });
  }

  try {
    if (req.user.firebase) {
      await auth_admin.deleteUser(targetId);
      await db_admin.collection('users').doc(targetId).delete();
      res.json({ success: true });
    } else {
      db.transaction(() => {
        // Delete all related data
        const tables = [
          'user_preferences', 'categories', 'accounts', 'boxes', 'budgets', 
          'goals', 'achievements', 'transactions', 'payment_methods', 'bills_to_pay',
          'credit_card_purchases', 'credit_card_invoices', 'fixed_expenses', 'receivables',
          'future_expenses', 'notifications', 'subscriptions'
        ];
        
        for (const table of tables) {
          db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(targetId);
        }
        
        // Finally delete the user
        db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
      })();
      res.json({ success: true });
    }
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Import Statement
app.post('/api/import', authenticateToken, upload.single('file'), async (req: any, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const { account_id } = req.body;
    const fileContent = fs.readFileSync(req.file.path, 'utf8');
    let transactions: any[] = [];

    if (req.file.originalname.endsWith('.csv')) {
      const records = parseCsv(fileContent, { columns: true, skip_empty_lines: true });
      transactions = records.map((r: any) => ({
        date: r.date || r.Date || new Date().toISOString(),
        description: r.description || r.Description || 'Imported Transaction',
        amount: parseFloat(r.amount || r.Amount || 0),
        type: parseFloat(r.amount || r.Amount || 0) >= 0 ? 'income' : 'expense'
      }));
    } else if (req.file.originalname.endsWith('.ofx')) {
      const data = await parseOfx(fileContent);
      const stmtTrn = data.OFX.BANKMSGSRSV1.STMTTRNRS.STMTRS.BANKTRANLIST.STMTTRN;
      transactions = stmtTrn.map((t: any) => ({
        date: t.DTPOSTED.substring(0, 8), // YYYYMMDD
        description: t.MEMO || t.NAME,
        amount: parseFloat(t.TRNAMT),
        type: parseFloat(t.TRNAMT) >= 0 ? 'income' : 'expense'
      }));
    }

    const insertStmt = db.prepare('INSERT INTO transactions (id, user_id, account_id, category_id, amount, type, date, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    const catStmt = db.prepare('SELECT id FROM categories WHERE user_id = ? LIMIT 1');
    const defaultCat = (catStmt.get(req.user.id) as any)?.id;

    db.transaction(() => {
      let totalChange = 0;
      for (const tx of transactions) {
        insertStmt.run(
          crypto.randomUUID(),
          req.user.id,
          account_id,
          defaultCat,
          Math.abs(tx.amount),
          tx.type,
          tx.date,
          tx.description
        );
        
        if (tx.type === 'income') totalChange += Math.abs(tx.amount);
        else totalChange -= Math.abs(tx.amount);
      }
      
      // Update account balance
      const updateAccStmt = db.prepare('UPDATE accounts SET balance = balance + ? WHERE id = ? AND user_id = ?');
      updateAccStmt.run(totalChange, account_id, req.user.id);
    })();

    fs.unlinkSync(req.file.path);
    res.json({ success: true, count: transactions.length });
  } catch (error: any) {
    console.error('Import Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// --- VITE SETUP ---
import http from 'http';

async function startServer() {
  const server = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { 
        middlewareMode: true,
        hmr: { server }
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
