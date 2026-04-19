import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { CalendarDays, Plus, Trash2, CheckCircle, Circle, Eye, EyeOff } from 'lucide-react';
import { collection, query, onSnapshot, doc, setDoc, deleteDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { cn } from '../lib/utils';

export default function FutureExpenses() {
  const { showValues, setShowValues } = useAuth();
  const [expenses, setExpenses] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  // Form state
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');

  useEffect(() => {
    if (!auth.currentUser) return;

    const uid = auth.currentUser.uid;

    const expensesQuery = query(collection(db, 'users', uid, 'future_expenses'));
    const unsubscribeExpenses = onSnapshot(expensesQuery, (snapshot) => {
      const expensesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setExpenses(expensesData);
      setLoading(false);
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/future_expenses`));

    const categoriesQuery = query(collection(db, 'users', uid, 'categories'));
    const unsubscribeCategories = onSnapshot(categoriesQuery, (snapshot) => {
      const categoriesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setCategories(categoriesData.filter((c: any) => c.type === 'expense'));
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/categories`));

    const accountsQuery = query(collection(db, 'users', uid, 'accounts'));
    const unsubscribeAccounts = onSnapshot(accountsQuery, (snapshot) => {
      const accountsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setAccounts(accountsData);
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/accounts`));

    return () => {
      unsubscribeExpenses();
      unsubscribeCategories();
      unsubscribeAccounts();
    };
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;

    try {
      const newExpenseRef = doc(collection(db, 'users', auth.currentUser.uid, 'future_expenses'));
      await setDoc(newExpenseRef, {
        name,
        amount: parseFloat(amount),
        date,
        category_id: categoryId,
        account_id: accountId,
        status: 'pending',
        created_at: serverTimestamp(),
        updated_at: serverTimestamp()
      });

      setShowAdd(false);
      setName('');
      setAmount('');
      setDate(new Date().toISOString().split('T')[0]);
      setCategoryId('');
      setAccountId('');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${auth.currentUser.uid}/future_expenses`);
    }
  };

  const handleToggleStatus = async (id: string, currentStatus: string) => {
    if (!auth.currentUser) return;
    try {
      const newStatus = currentStatus === 'paid' ? 'pending' : 'paid';
      await updateDoc(doc(db, 'users', auth.currentUser.uid, 'future_expenses', id), {
        status: newStatus,
        updated_at: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${auth.currentUser.uid}/future_expenses/${id}`);
    }
  };

  const handleDelete = async (id: string) => {
    if (!auth.currentUser) return;
    try {
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'future_expenses', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${auth.currentUser.uid}/future_expenses/${id}`);
    }
  };

  const formatCurrency = (value: number) => 
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);

  if (loading) return <div className="animate-pulse text-zinc-400">Carregando...</div>;

  const pendingExpenses = expenses.filter(e => e.status === 'pending');
  const totalPending = pendingExpenses.reduce((acc, exp) => acc + exp.amount, 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Despesas Futuras</h1>
          <p className="text-zinc-400 text-sm mt-1">Total Pendente: {showValues ? formatCurrency(totalPending) : 'R$ •••••'}</p>
        </div>
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setShowValues(!showValues)}
            className="text-zinc-400 hover:text-white transition-colors"
          >
            {showValues ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
          <button
            onClick={() => setShowAdd(true)}
            className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2 rounded-xl transition-colors font-medium"
          >
            <Plus className="w-5 h-5" />
            Nova Despesa
          </button>
        </div>
      </div>

      {showAdd && (
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <h2 className="text-lg font-medium text-white mb-4">Cadastrar Despesa Futura</h2>
          <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Nome</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: IPVA, Seguro do Carro"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Valor</label>
              <input
                type="number"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Ex: 1500"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Data de Vencimento</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Categoria</label>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">Selecione uma categoria</option>
                {categories.map(cat => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Conta de Pagamento (Opcional)</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">Selecione uma conta</option>
                {accounts.map(acc => (
                  <option key={acc.id} value={acc.id}>{acc.name}</option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2 flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-4 py-2 text-zinc-400 hover:text-white transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="bg-emerald-500 hover:bg-emerald-600 text-white px-6 py-2 rounded-xl transition-colors font-medium"
              >
                Salvar Despesa
              </button>
            </div>
          </form>
        </div>
      )}

      {expenses.length === 0 ? (
        <div className="bg-[#111111] border border-zinc-800/80 p-12 rounded-2xl text-center">
          <CalendarDays className="w-12 h-12 text-zinc-600 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-white mb-2">Nenhuma despesa futura</h3>
          <p className="text-zinc-400 mb-6">Cadastre despesas que vão ocorrer nos próximos meses para se planejar.</p>
          <button
            onClick={() => setShowAdd(true)}
            className="text-emerald-500 hover:text-emerald-400 font-medium"
          >
            Cadastrar primeira despesa
          </button>
        </div>
      ) : (
        <div className="bg-[#111111] border border-zinc-800/80 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-zinc-900/50 border-b border-zinc-800/80">
                  <th className="p-4 text-sm font-medium text-zinc-400 w-12">Status</th>
                  <th className="p-4 text-sm font-medium text-zinc-400">Nome</th>
                  <th className="p-4 text-sm font-medium text-zinc-400">Vencimento</th>
                  <th className="p-4 text-sm font-medium text-zinc-400">Categoria</th>
                  <th className="p-4 text-sm font-medium text-zinc-400">Valor</th>
                  <th className="p-4 text-sm font-medium text-zinc-400 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {expenses.map(expense => {
                  const category = categories.find(c => c.id === expense.category_id);
                  const isPaid = expense.status === 'paid';
                  const isOverdue = !isPaid && new Date(expense.date) < new Date();

                  return (
                    <tr key={expense.id} className={cn("hover:bg-zinc-900/30 transition-colors", isPaid && "opacity-50")}>
                      <td className="p-4">
                        <button 
                          onClick={() => handleToggleStatus(expense.id, expense.status)}
                          className="text-zinc-400 hover:text-emerald-500 transition-colors"
                        >
                          {isPaid ? (
                            <CheckCircle className="w-5 h-5 text-emerald-500" />
                          ) : (
                            <Circle className="w-5 h-5" />
                          )}
                        </button>
                      </td>
                      <td className={cn("p-4 font-medium", isPaid ? "text-zinc-500 line-through" : "text-white")}>
                        {expense.name}
                      </td>
                      <td className="p-4">
                        <span className={cn(
                          "text-sm",
                          isPaid ? "text-zinc-500" : isOverdue ? "text-red-500 font-medium" : "text-zinc-300"
                        )}>
                          {new Date(expense.date).toLocaleDateString('pt-BR')}
                        </span>
                      </td>
                      <td className="p-4 text-zinc-300">
                        <span className="bg-zinc-800 px-2 py-1 rounded text-xs">
                          {category ? category.name : 'Sem categoria'}
                        </span>
                      </td>
                      <td className={cn("p-4 font-medium", isPaid ? "text-zinc-500" : "text-red-500")}>
                        {showValues ? formatCurrency(expense.amount) : 'R$ •••••'}
                      </td>
                      <td className="p-4 text-right">
                        <button
                          onClick={() => handleDelete(expense.id)}
                          className="p-2 text-zinc-500 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors"
                          title="Excluir despesa"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
