import { useEffect, useState, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { FileText, Download, PieChart as PieChartIcon, BarChart as BarChartIcon, TrendingUp, Eye, EyeOff } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend } from 'recharts';
import { collection, query, onSnapshot, orderBy, limit } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { cn } from '../lib/utils';

const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

export default function Reports() {
  const { showValues, setShowValues } = useAuth();
  const [accounts, setAccounts] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!auth.currentUser) return;

    const uid = auth.currentUser.uid;

    const unsubscribers = [
      onSnapshot(query(collection(db, 'users', uid, 'accounts')), (snap) => {
        setAccounts(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/accounts`)),
      onSnapshot(query(collection(db, 'users', uid, 'transactions'), orderBy('date', 'desc'), limit(500)), (snap) => {
        setTransactions(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/transactions`))
    ];

    setIsLoading(false);
    return () => unsubscribers.forEach(unsub => unsub());
  }, []);

  const stats = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const monthTransactions = transactions.filter(t => {
      const d = new Date(t.date);
      return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    });

    const incomesMonth = monthTransactions.filter(t => t.type === 'income');
    const expensesMonth = monthTransactions.filter(t => t.type === 'expense');

    const totalIncomes = incomesMonth.reduce((acc, t) => acc + t.amount, 0);
    const totalExpenses = expensesMonth.reduce((acc, t) => acc + t.amount, 0);

    const operationalBalance = accounts.filter(a => a.type !== 'credit' && a.type !== 'vr' && !a.is_vr).reduce((acc, a) => acc + a.balance, 0);

    const savingsRate = totalIncomes > 0 ? Math.round(((totalIncomes - totalExpenses) / totalIncomes) * 100) : 0;

    // Expenses by Category
    const categoryMap: Record<string, number> = {};
    expensesMonth.forEach(t => {
      const catName = t.category_name || 'Sem Categoria';
      categoryMap[catName] = (categoryMap[catName] || 0) + t.amount;
    });
    const expensesByCategory = Object.entries(categoryMap)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    // Cash flow (last 6 months)
    const cashFlow6Months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const m = d.getMonth();
      const y = d.getFullYear();
      
      const mTrans = transactions.filter(t => {
        const td = new Date(t.date);
        return td.getMonth() === m && td.getFullYear() === y;
      });
      
      const mInc = mTrans.filter(t => t.type === 'income').reduce((acc, t) => acc + t.amount, 0);
      const mExp = mTrans.filter(t => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0);
      
      cashFlow6Months.push({
        name: d.toLocaleDateString('pt-BR', { month: 'short' }),
        amount: mInc - mExp
      });
    }

    return {
      operationalBalance,
      expensesMonth: { amount: totalExpenses },
      savingsRate,
      expensesByCategory,
      cashFlow6Months
    };
  }, [accounts, transactions]);

  const formatCurrency = (value: number) => {
    if (!showValues) return 'R$ •••••';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  if (isLoading) return <div className="p-8 text-zinc-400">Gerando relatórios...</div>;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Relatórios Financeiros</h1>
          <p className="text-zinc-400 text-sm">Análise detalhada da sua saúde financeira.</p>
        </div>
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setShowValues(!showValues)}
            className="text-zinc-400 hover:text-white transition-colors"
          >
            {showValues ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
          <button className="bg-zinc-800 hover:bg-zinc-700 text-white px-4 py-2 rounded-xl flex items-center gap-2 transition-colors">
            <Download className="w-5 h-5" />
            Exportar PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gastos por Categoria (Pizza) */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <h3 className="text-sm font-medium text-white mb-6 flex items-center gap-2">
            <PieChartIcon className="w-5 h-5 text-emerald-500" />
            Distribuição de Gastos
          </h3>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <PieChart>
                <Pie
                  data={stats.expensesByCategory}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={100}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {stats.expensesByCategory.map((_: any, index: number) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', color: '#fff' }}
                  formatter={(value: number) => [formatCurrency(value), 'Valor']}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-4">
            {stats.expensesByCategory.map((cat: any, idx: number) => (
              <div key={idx} className="flex items-center gap-2 text-xs text-zinc-400">
                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                <span>{cat.name}: {formatCurrency(cat.value)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Comparativo Mensal */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <h3 className="text-sm font-medium text-white mb-6 flex items-center gap-2">
            <BarChartIcon className="w-5 h-5 text-blue-500" />
            Receitas vs Despesas
          </h3>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <BarChart data={stats.cashFlow6Months}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="name" stroke="#71717a" fontSize={12} />
                <YAxis stroke="#71717a" fontSize={12} tickFormatter={(value) => `R$ ${value}`} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', color: '#fff' }}
                  formatter={(value: number) => [formatCurrency(value), 'Valor']}
                />
                <Legend />
                <Bar dataKey="amount" name="Resultado Líquido" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
        <h3 className="text-sm font-medium text-white mb-6 flex items-center gap-2">
          <TrendingUp className="w-5 h-5 text-purple-500" />
          Resumo de Desempenho
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-1">
            <p className="text-xs text-zinc-500 uppercase font-bold tracking-wider">Média de Gastos</p>
            <p className="text-2xl font-bold text-white">{formatCurrency(stats.expensesMonth.amount)}</p>
            <p className="text-xs text-emerald-500">Dentro do esperado</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-zinc-500 uppercase font-bold tracking-wider">Taxa de Poupança</p>
            <p className="text-2xl font-bold text-white">{stats.savingsRate}%</p>
            <p className="text-xs text-blue-500">Meta: 20%</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-zinc-500 uppercase font-bold tracking-wider">Projeção Anual</p>
            <p className="text-2xl font-bold text-white">{formatCurrency(stats.operationalBalance * 1.05)}</p>
            <p className="text-xs text-zinc-500">Estimativa conservadora</p>
          </div>
        </div>
      </div>
    </div>
  );
}
