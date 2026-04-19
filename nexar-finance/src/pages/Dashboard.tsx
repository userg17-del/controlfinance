import { useEffect, useState, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { Wallet, TrendingUp, TrendingDown, DollarSign, Activity, Box, Building2, Utensils, CalendarDays, ArrowDownToLine, AlertTriangle, Clock, Tags, Eye, EyeOff } from 'lucide-react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { collection, query, onSnapshot, doc, setDoc, serverTimestamp, where, orderBy, limit } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { cn } from '../lib/utils';

export default function Dashboard() {
  const { user, showValues, setShowValues } = useAuth();
  const [accounts, setAccounts] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [boxes, setBoxes] = useState<any[]>([]);
  const [budgets, setBudgets] = useState<any[]>([]);
  const [bills, setBills] = useState<any[]>([]);
  const [receivables, setReceivables] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!auth.currentUser) return;

    const uid = auth.currentUser.uid;

    const unsubscribers = [
      onSnapshot(query(collection(db, 'users', uid, 'accounts')), (snap) => {
        setAccounts(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }),
      onSnapshot(query(collection(db, 'users', uid, 'transactions'), orderBy('date', 'desc'), limit(100)), (snap) => {
        setTransactions(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }),
      onSnapshot(query(collection(db, 'users', uid, 'boxes')), (snap) => {
        setBoxes(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }),
      onSnapshot(query(collection(db, 'users', uid, 'budgets')), (snap) => {
        setBudgets(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }),
      onSnapshot(query(collection(db, 'users', uid, 'bills_to_pay'), where('paid', '==', false)), (snap) => {
        setBills(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }),
      onSnapshot(query(collection(db, 'users', uid, 'receivables'), where('received', '==', false)), (snap) => {
        setReceivables(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      })
    ];

    setLoading(false);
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
    const boxesBalance = boxes.reduce((acc, b) => acc + b.current_amount, 0);
    const totalBalance = operationalBalance + boxesBalance;
    const vrBalance = accounts.filter(a => a.type === 'vr' || a.is_vr).reduce((acc, a) => acc + a.balance, 0);

    const expensesWithoutVR = expensesMonth
      .filter(t => {
        const acc = accounts.find(a => a.id === t.account_id);
        return acc?.type !== 'vr';
      })
      .reduce((acc, t) => acc + t.amount, 0);

    const savingsRate = totalIncomes > 0 ? Math.round(((totalIncomes - totalExpenses) / totalIncomes) * 100) : 0;

    // Health Score calculation (simplified)
    let healthScore = 50;
    if (savingsRate > 20) healthScore += 20;
    if (totalBalance > totalExpenses * 3) healthScore += 20;
    if (bills.length === 0) healthScore += 10;
    healthScore = Math.min(100, Math.max(0, healthScore));

    // Expenses by Category
    const categoryMap: Record<string, number> = {};
    expensesMonth.forEach(t => {
      categoryMap[t.category_name] = (categoryMap[t.category_name] || 0) + t.amount;
    });
    const expensesByCategory = Object.entries(categoryMap)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    // Balance by Institution
    const instMap: Record<string, number> = {};
    accounts.forEach(a => {
      if (a.type !== 'credit') {
        instMap[a.institution || 'Outros'] = (instMap[a.institution || 'Outros'] || 0) + a.balance;
      }
    });
    const balanceByInstitution = Object.entries(instMap)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    // Cash flow (simplified for now)
    const cashFlow6Months = [
      { name: 'Mês', amount: totalIncomes - totalExpenses }
    ];

    return {
      totalBalance,
      operationalBalance,
      vrBalance,
      boxesBalance,
      incomesMonth: { amount: totalIncomes, count: incomesMonth.length },
      expensesMonth: { amount: totalExpenses, count: expensesMonth.length },
      expensesWithoutVR,
      savingsRate,
      healthScore,
      expensesByCategory,
      balanceByInstitution,
      pendingBills: bills,
      pendingReceivables: receivables,
      budgets: budgets.map(b => {
        const spent = expensesMonth.filter(t => t.category_id === b.category_id).reduce((acc, t) => acc + t.amount, 0);
        return { ...b, spent, percentage: (spent / b.amount) * 100 };
      }),
      patrimonyEvolution: [{ name: 'Hoje', amount: totalBalance }],
      cashFlow6Months,
      accounts
    };
  }, [accounts, transactions, boxes, budgets, bills, receivables]);

  const handlePayBill = async (id: string) => {
    if (!auth.currentUser) return;
    try {
      const billRef = doc(db, 'users', auth.currentUser.uid, 'bills_to_pay', id);
      await setDoc(billRef, { paid: true, payment_date: serverTimestamp() }, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${auth.currentUser.uid}/bills_to_pay/${id}`);
    }
  };

  const handleReceive = async (id: string) => {
    if (!auth.currentUser) return;
    try {
      const accountId = accounts.find(a => a.type !== 'credit')?.id;
      if (!accountId) return alert('Nenhuma conta disponível para receber.');

      const recRef = doc(db, 'users', auth.currentUser.uid, 'receivables', id);
      await setDoc(recRef, { received: true, received_date: serverTimestamp(), account_id: accountId }, { merge: true });
      
      // Update account balance
      const rec = receivables.find(r => r.id === id);
      if (rec) {
        const accountRef = doc(db, 'users', auth.currentUser.uid, 'accounts', accountId);
        const account = accounts.find(a => a.id === accountId);
        await setDoc(accountRef, { balance: (account?.balance || 0) + rec.amount }, { merge: true });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${auth.currentUser.uid}/receivables/${id}`);
    }
  };

  if (loading) return <div className="animate-pulse flex space-x-4 p-8 text-zinc-500">Carregando...</div>;

  const formatCurrency = (value: number | undefined | null) => {
    if (!showValues) return 'R$ •••••';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
  };

  const firstName = user?.name?.split(' ')[0] || 'Usuário';

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <h1 className="text-2xl font-bold text-white">Olá, {firstName}</h1>
          <button 
            onClick={() => setShowValues(!showValues)}
            className="p-2 bg-[#111111] border border-zinc-800/80 rounded-xl text-zinc-400 hover:text-white transition-colors"
            title={showValues ? "Ocultar valores" : "Mostrar valores"}
          >
            {showValues ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
          </button>
        </div>
        <div className="flex items-center gap-2 bg-[#111111] border border-zinc-800/80 px-4 py-2 rounded-xl">
          <Activity className={cn("w-5 h-5", (stats.healthScore || 0) >= 70 ? "text-emerald-500" : (stats.healthScore || 0) >= 40 ? "text-amber-500" : "text-red-500")} />
          <span className="text-sm font-medium text-zinc-300">Saúde Financeira:</span>
          <span className={cn("text-lg font-bold", (stats.healthScore || 0) >= 70 ? "text-emerald-500" : (stats.healthScore || 0) >= 40 ? "text-amber-500" : "text-red-500")}>
            {stats.healthScore || 0}/100
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Saldo Total */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl flex flex-col justify-between relative group">
          <div className="flex items-center justify-between text-zinc-400 mb-2">
            <h3 className="text-sm font-medium">Saldo Total Geral</h3>
            <div className="flex items-center gap-2">
              <button onClick={() => setShowValues(!showValues)} className="opacity-0 group-hover:opacity-100 transition-opacity">
                {showValues ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
              <Wallet className="w-5 h-5 text-emerald-500" />
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold text-white mb-1">{formatCurrency(stats.totalBalance)}</p>
            <p className="text-xs text-zinc-500">Contas + Caixinhas</p>
          </div>
        </div>

        {/* Saldo Operacional */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl flex flex-col justify-between relative group">
          <div className="flex items-center justify-between text-zinc-400 mb-2">
            <h3 className="text-sm font-medium">Saldo Operacional</h3>
            <div className="flex items-center gap-2">
              <button onClick={() => setShowValues(!showValues)} className="opacity-0 group-hover:opacity-100 transition-opacity">
                {showValues ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
              <DollarSign className="w-5 h-5 text-blue-500" />
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold text-blue-500 mb-1">{formatCurrency(stats.operationalBalance)}</p>
            <p className="text-xs text-zinc-500">Disponível nas contas</p>
          </div>
        </div>

        {/* Saldo VR */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl flex flex-col justify-between relative group">
          <div className="flex items-center justify-between text-zinc-400 mb-2">
            <h3 className="text-sm font-medium">Saldo VR</h3>
            <div className="flex items-center gap-2">
              <button onClick={() => setShowValues(!showValues)} className="opacity-0 group-hover:opacity-100 transition-opacity">
                {showValues ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
              <Utensils className="w-5 h-5 text-orange-500" />
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold text-orange-500 mb-1">{formatCurrency(stats.vrBalance)}</p>
            <p className="text-xs text-zinc-500">Vale Refeição / Alimentação</p>
          </div>
        </div>

        {/* Caixinhas */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl flex flex-col justify-between relative group">
          <div className="flex items-center justify-between text-zinc-400 mb-2">
            <h3 className="text-sm font-medium">Total em Caixinhas</h3>
            <div className="flex items-center gap-2">
              <button onClick={() => setShowValues(!showValues)} className="opacity-0 group-hover:opacity-100 transition-opacity">
                {showValues ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
              <Box className="w-5 h-5 text-purple-500" />
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold text-purple-500 mb-1">{formatCurrency(stats.boxesBalance)}</p>
            <p className="text-xs text-zinc-500">Dinheiro guardado</p>
          </div>
        </div>
      </div>

      {stats.abnormalSpending && stats.abnormalSpending.length > 0 && (
        <div className="bg-red-500/10 border border-red-500/20 p-4 rounded-2xl flex items-start gap-4">
          <AlertTriangle className="w-6 h-6 text-red-500 shrink-0" />
          <div>
            <h4 className="text-red-500 font-bold text-sm">Alerta de Gastos Anormais</h4>
            <div className="mt-1 space-y-1">
              {stats.abnormalSpending.map((alert: any, idx: number) => (
                <p key={idx} className="text-xs text-red-400">
                  A categoria <span className="font-bold">{alert.category}</span> teve um aumento de <span className="font-bold">{alert.diff}%</span> em relação ao mês passado.
                </p>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Receitas */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between text-zinc-400 mb-2">
            <h3 className="text-sm font-medium">Receitas (Mês)</h3>
            <TrendingUp className="w-5 h-5 text-emerald-500" />
          </div>
          <div>
            <p className="text-2xl font-bold text-emerald-500 mb-1">{formatCurrency(stats.incomesMonth.amount)}</p>
            <p className="text-xs text-zinc-500">{stats.incomesMonth.count} transações</p>
          </div>
        </div>

        {/* Despesas */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between text-zinc-400 mb-2">
            <h3 className="text-sm font-medium">Despesas (Mês)</h3>
            <TrendingDown className="w-5 h-5 text-red-500" />
          </div>
          <div>
            <p className="text-2xl font-bold text-red-500 mb-1">{formatCurrency(stats.expensesMonth.amount)}</p>
          </div>
        </div>

        {/* Economia */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between text-zinc-400 mb-2">
            <h3 className="text-sm font-medium">Economia</h3>
            <DollarSign className="w-5 h-5 text-blue-500" />
          </div>
          <div>
            <p className="text-2xl font-bold text-blue-500 mb-1">{stats.savingsRate || 0}%</p>
            <p className="text-xs text-zinc-500">Taxa de poupança atual</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Orçamentos Widget */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-sm font-medium text-white flex items-center gap-2">
              <Tags className="w-5 h-5 text-purple-500" />
              Orçamentos do Mês
            </h3>
          </div>
          <div className="space-y-4">
            {(!stats.budgets || stats.budgets.length === 0) ? (
              <p className="text-zinc-500 text-sm italic">Nenhum orçamento definido.</p>
            ) : (
              stats.budgets.map((budget: any) => (
                <div key={budget.id} className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-400">{budget.category_name}</span>
                    <span className={cn("font-medium", budget.percentage > 100 ? "text-red-500" : "text-zinc-200")}>
                      {formatCurrency(budget.spent)} / {formatCurrency(budget.amount)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                    <div 
                      className={cn("h-full rounded-full transition-all duration-500", budget.percentage > 100 ? "bg-red-500" : budget.percentage > 80 ? "bg-amber-500" : "bg-emerald-500")}
                      style={{ width: `${Math.min(budget.percentage, 100)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Contas a Pagar Widget */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-sm font-medium text-white flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-amber-500" />
              Contas a Pagar
            </h3>
            <span className="text-xs text-zinc-500">{stats.pendingBills?.length || 0} pendentes</span>
          </div>
          <div className="space-y-3 max-h-80 overflow-y-auto custom-scrollbar pr-2">
            {(!stats.pendingBills || stats.pendingBills.length === 0) ? (
              <p className="text-zinc-500 text-sm italic">Nenhuma conta pendente.</p>
            ) : (
              stats.pendingBills.map((bill: any) => (
                <div key={bill.id} className="flex items-center justify-between p-3 rounded-xl bg-zinc-900/50 border border-zinc-800/50 group">
                  <div className="flex items-center gap-3">
                    <button 
                      onClick={() => handlePayBill(bill.id)}
                      className="w-5 h-5 rounded border border-zinc-700 flex items-center justify-center hover:border-emerald-500 transition-colors"
                    >
                      <div className="w-3 h-3 rounded-sm bg-emerald-500 opacity-0 group-hover:opacity-20 transition-opacity" />
                    </button>
                    <div>
                      <p className="text-sm font-medium text-white">{bill.name}</p>
                      <p className="text-xs text-zinc-500">Vence em {new Date(bill.due_date).toLocaleDateString('pt-BR')}</p>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-white">{formatCurrency(bill.amount)}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Valores a Receber Widget */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-sm font-medium text-white flex items-center gap-2">
              <ArrowDownToLine className="w-5 h-5 text-emerald-500" />
              Valores a Receber
            </h3>
            <span className="text-xs text-zinc-500">{stats.pendingReceivables?.length || 0} pendentes</span>
          </div>
          <div className="space-y-3 max-h-80 overflow-y-auto custom-scrollbar pr-2">
            {(!stats.pendingReceivables || stats.pendingReceivables.length === 0) ? (
              <p className="text-zinc-500 text-sm italic">Nenhum valor a receber.</p>
            ) : (
              stats.pendingReceivables.map((rec: any) => (
                <div key={rec.id} className="flex items-center justify-between p-3 rounded-xl bg-zinc-900/50 border border-zinc-800/50 group">
                  <div className="flex items-center gap-3">
                    <button 
                      onClick={() => handleReceive(rec.id)}
                      className="w-5 h-5 rounded border border-zinc-700 flex items-center justify-center hover:border-emerald-500 transition-colors"
                    >
                      <div className="w-3 h-3 rounded-sm bg-emerald-500 opacity-0 group-hover:opacity-20 transition-opacity" />
                    </button>
                    <div>
                      <p className="text-sm font-medium text-white">{rec.name}</p>
                      <p className="text-xs text-zinc-500">Previsto para {new Date(rec.expected_date).toLocaleDateString('pt-BR')}</p>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-emerald-500">{formatCurrency(rec.amount)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Evolução Patrimonial */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <h3 className="text-sm font-medium text-white mb-6">Evolução Patrimonial</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <LineChart data={stats.patrimonyEvolution} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} opacity={0.5} />
                <XAxis dataKey="name" stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `R$ ${value}`} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', color: '#fff' }}
                  formatter={(value: number) => [formatCurrency(value), 'Patrimônio']}
                />
                <Line type="monotone" dataKey="amount" stroke="#3b82f6" strokeWidth={3} dot={{ r: 4, fill: '#3b82f6', strokeWidth: 0 }} activeDot={{ r: 6, fill: '#60a5fa', strokeWidth: 0 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Fluxo de Caixa */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <h3 className="text-sm font-medium text-white mb-6">Receitas vs Despesas (6 meses)</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <BarChart data={stats.cashFlow6Months} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} opacity={0.5} />
                <XAxis dataKey="name" stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `R$ ${value}`} />
                <Tooltip 
                  cursor={{fill: '#27272a', opacity: 0.4}}
                  contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', color: '#fff' }}
                  formatter={(value: number) => [formatCurrency(value), 'Resultado']}
                />
                <Bar dataKey="amount" radius={[4, 4, 4, 4]} maxBarSize={40}>
                  {stats.cashFlow6Months.map((entry: any, index: number) => (
                    <Cell key={`cell-${index}`} fill={entry.amount >= 0 ? '#10b981' : '#ef4444'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Despesas por Categoria */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl flex flex-col">
          <h3 className="text-sm font-medium text-white mb-6">Gastos por Categoria</h3>
          <div className="flex-1 flex items-center justify-center">
            {stats.expensesByCategory.length === 0 ? (
              <p className="text-zinc-500 text-sm">Nenhuma despesa neste mês.</p>
            ) : (
              <div className="w-full space-y-4">
                {stats.expensesByCategory.map((cat: any, idx: number) => {
                  const percentage = Math.round((cat.value / stats.expensesMonth.amount) * 100);
                  return (
                    <div key={idx} className="space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-zinc-300">{cat.name}</span>
                        <span className="text-white font-medium">{formatCurrency(cat.value)}</span>
                      </div>
                      <div className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-emerald-500 rounded-full" 
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Saldo por Instituição */}
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl flex flex-col">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-sm font-medium text-white">Saldo por Instituição</h3>
            <Building2 className="w-5 h-5 text-zinc-500" />
          </div>
          <div className="flex-1 flex items-center justify-center">
            {stats.balanceByInstitution.length === 0 ? (
              <p className="text-zinc-500 text-sm">Nenhuma conta cadastrada.</p>
            ) : (
              <div className="w-full space-y-4">
                {stats.balanceByInstitution.map((inst: any, idx: number) => {
                  const percentage = Math.round((inst.value / (stats.operationalBalance || 1)) * 100);
                  return (
                    <div key={idx} className="space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-zinc-300">{inst.name}</span>
                        <span className="text-white font-medium">{formatCurrency(inst.value)}</span>
                      </div>
                      <div className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-blue-500 rounded-full" 
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
