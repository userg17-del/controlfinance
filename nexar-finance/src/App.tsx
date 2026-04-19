/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import { AuthProvider } from './context/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Transactions from './pages/Transactions';
import Accounts from './pages/Accounts';
import CreditCards from './pages/CreditCards';
import Boxes from './pages/Boxes';
import BillsToPay from './pages/BillsToPay';
import Receivables from './pages/Receivables';
import Goals from './pages/Goals';
import Achievements from './pages/Achievements';
import Reports from './pages/Reports';
import Profile from './pages/Profile';
import Settings from './pages/Settings';
import Admin from './pages/Admin';
import Budgets from './pages/Budgets';
import Categories from './pages/Categories';
import CDISimulator from './pages/CDISimulator';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          
          <Route path="/" element={<Layout />}>
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="transactions" element={<Transactions />} />
            <Route path="accounts" element={<Accounts />} />
            <Route path="credit-cards" element={<CreditCards />} />
            <Route path="boxes" element={<Boxes />} />
            <Route path="bills-to-pay" element={<BillsToPay />} />
            <Route path="receivables" element={<Receivables />} />
            <Route path="goals" element={<Goals />} />
            <Route path="achievements" element={<Achievements />} />
            <Route path="budgets" element={<Budgets />} />
            <Route path="categories" element={<Categories />} />
            <Route path="simulator" element={<CDISimulator />} />
            <Route path="reports" element={<Reports />} />
            <Route path="profile" element={<Profile />} />
            <Route path="settings" element={<Settings />} />
            <Route path="admin" element={<Admin />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
