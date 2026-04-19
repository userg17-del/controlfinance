import { Outlet, Navigate, Link, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { 
  LayoutDashboard, 
  ReceiptText, 
  Wallet, 
  CreditCard,
  Box,
  Tags,
  CalendarClock,
  CalendarDays,
  ArrowDownToLine,
  Target, 
  Trophy,
  Bot, 
  FileText,
  User,
  Palette,
  ShieldAlert,
  LogOut,
  Menu,
  X,
  Search,
  Bell,
  LineChart
} from 'lucide-react';
import { useState } from 'react';
import { cn } from '../lib/utils';

import NotificationsDropdown from './NotificationsDropdown';
import AIAssistant from './AIAssistant';

const navigation = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Transações', href: '/transactions', icon: ReceiptText },
  { name: 'Contas', href: '/accounts', icon: Wallet },
  { name: 'Cartões de Crédito', href: '/credit-cards', icon: CreditCard },
  { name: 'Caixinhas', href: '/boxes', icon: Box },
  { name: 'Categorias', href: '/categories', icon: Tags },
  { name: 'Orçamentos', href: '/budgets', icon: Tags },
  { name: 'Despesas Fixas e Futuras', href: '/bills-to-pay', icon: CalendarClock },
  { name: 'Valores a Receber', href: '/receivables', icon: ArrowDownToLine },
  { name: 'Metas', href: '/goals', icon: Target },
  { name: 'Conquistas', href: '/achievements', icon: Trophy },
  { name: 'Simulador', href: '/simulator', icon: LineChart },
  { name: 'Relatórios', href: '/reports', icon: FileText },
  { name: 'Perfil', href: '/profile', icon: User },
  { name: 'Personalização', href: '/settings', icon: Palette },
  { name: 'Administração', href: '/admin', icon: ShieldAlert },
];

export default function Layout() {
  const { user, logout, isLoading } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (isLoading) return <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center"><div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div></div>;
  if (!user) return <Navigate to="/login" replace />;

  const filteredNavigation = navigation.filter(item => {
    if (item.name === 'Administração') {
      return user?.role === 'admin';
    }
    return true;
  });

  const currentRouteName = filteredNavigation.find(n => n.href === location.pathname)?.name || 'Dashboard';

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-zinc-100 flex font-sans">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 z-40 bg-black/80 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={cn(
        "fixed inset-y-0 left-0 z-50 w-64 bg-[#111111] border-r border-zinc-800/50 transform transition-transform duration-200 ease-in-out lg:translate-x-0 lg:static lg:flex-shrink-0 flex flex-col",
        sidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="h-20 flex items-center px-6 border-b border-zinc-800/50 justify-between lg:justify-start">
          <div className="flex items-center gap-3 text-white font-bold text-xl tracking-tight">
            <div className="w-8 h-8 rounded bg-emerald-500/10 flex items-center justify-center text-emerald-500 overflow-hidden">
              {/* 
                DICA: Para colocar sua logomarca, você pode:
                1. Substituir o arquivo 'public/logo.png' pela sua imagem
                2. Ou alterar o src abaixo para uma URL da sua imagem
              */}
              <img src="/logo.png" alt="N" className="w-full h-full object-contain" onError={(e) => {
                e.currentTarget.style.display = 'none';
                if (e.currentTarget.parentElement) {
                  e.currentTarget.parentElement.innerText = 'N';
                }
              }} />
            </div>
            <span>Nexar Finance</span>
          </div>
          <button className="lg:hidden text-zinc-400 hover:text-white" onClick={() => setSidebarOpen(false)}>
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-6 px-4 space-y-1.5 custom-scrollbar">
          {filteredNavigation.map((item) => {
            const isActive = location.pathname === item.href;
            return (
              <Link
                key={item.name}
                to={item.href}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  "flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200",
                  isActive 
                    ? "bg-emerald-500/10 text-emerald-500 shadow-[inset_2px_0_0_0_#10b981]" 
                    : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200"
                )}
              >
                <item.icon className="w-5 h-5" strokeWidth={isActive ? 2.5 : 2} />
                {item.name}
              </Link>
            );
          })}
        </div>

        <div className="p-4 border-t border-zinc-800/50">
          <button 
            onClick={logout}
            className="flex w-full items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200 transition-colors"
          >
            <LogOut className="w-5 h-5" />
            Sair
          </button>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#0a0a0a]">
        {/* Top Header */}
        <header className="h-20 border-b border-zinc-800/50 bg-[#0a0a0a] flex items-center justify-between px-4 sm:px-8">
          <div className="flex items-center gap-4">
            <button className="lg:hidden text-zinc-400 hover:text-white" onClick={() => setSidebarOpen(true)}>
              <Menu className="w-6 h-6" />
            </button>
            <h1 className="text-xl font-semibold text-white hidden sm:block">{currentRouteName}</h1>
          </div>

          <div className="flex items-center gap-6">
            <div className="relative hidden md:block">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input 
                type="text" 
                placeholder="Buscar..." 
                className="bg-[#111111] border border-zinc-800/80 rounded-full pl-10 pr-4 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/50 w-64 transition-all"
              />
            </div>
            
            <NotificationsDropdown />

            <Link to="/profile" className="w-9 h-9 rounded-full bg-gradient-to-tr from-emerald-500 to-emerald-700 flex items-center justify-center text-white font-bold shadow-lg cursor-pointer border border-emerald-400/20 overflow-hidden">
              {user?.avatar ? (
                <img src={user.avatar} alt={user?.name || 'User'} className="w-full h-full object-cover" />
              ) : (
                user?.name?.charAt(0).toUpperCase() || 'U'
              )}
            </Link>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-8">
          <Outlet />
        </main>
      </div>
      
      <AIAssistant />
    </div>
  );
}
