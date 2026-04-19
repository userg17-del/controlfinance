import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Tags, Plus, Trash2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { collection, query, onSnapshot, doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { cn } from '../lib/utils';

export default function Budgets() {
  const { showValues, setShowValues } = useAuth();
  const [budgets, setBudgets] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newBudget, setNewBudget] = useState({
    category_id: '',
    amount: '',
    period: 'monthly'
  });

  useEffect(() => {
    if (!auth.currentUser) return;

    const uid = auth.currentUser.uid;

    const unsubscribers = [
      onSnapshot(query(collection(db, 'users', uid, 'budgets')), (snap) => {
        setBudgets(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        setIsLoading(false);
      }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/budgets`)),
      
      onSnapshot(query(collection(db, 'users', uid, 'categories')), (snap) => {
        setCategories(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/categories`))
    ];

    return () => unsubscribers.forEach(unsub => unsub());
  }, []);

  const handleAddBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;

    try {
      const uid = auth.currentUser.uid;
      const budgetId = crypto.randomUUID();
      const budgetRef = doc(db, 'users', uid, 'budgets', budgetId);
      
      const selectedCategory = categories.find(c => c.id === newBudget.category_id);

      await setDoc(budgetRef, {
        ...newBudget,
        category_name: selectedCategory?.name || '',
        amount: parseFloat(newBudget.amount),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp()
      });

      setShowAddModal(false);
      setNewBudget({ category_id: '', amount: '', period: 'monthly' });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${auth.currentUser.uid}/budgets`);
    }
  };

  const handleDeleteBudget = async (id: string) => {
    if (!auth.currentUser) return;
    if (!confirm('Tem certeza que deseja excluir este orçamento?')) return;

    try {
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'budgets', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${auth.currentUser.uid}/budgets/${id}`);
    }
  };

  const formatCurrency = (value: number) => 
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);

  if (isLoading) return <div className="p-8 text-zinc-400">Carregando...</div>;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Orçamentos</h1>
          <p className="text-zinc-400 text-sm">Defina limites de gastos por categoria.</p>
        </div>
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setShowValues(!showValues)}
            className="text-zinc-400 hover:text-white transition-colors"
          >
            {showValues ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
          <button 
            onClick={() => setShowAddModal(true)}
            className="bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2 rounded-xl flex items-center gap-2 transition-colors"
          >
            <Plus className="w-5 h-5" />
            Novo Orçamento
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {budgets.length === 0 ? (
          <div className="col-span-full bg-[#111111] border border-zinc-800/80 p-12 rounded-2xl text-center">
            <Tags className="w-12 h-12 text-zinc-700 mx-auto mb-4" />
            <p className="text-zinc-500">Nenhum orçamento definido ainda.</p>
          </div>
        ) : (
          budgets.map((budget) => (
            <div key={budget.id} className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-white">{budget.category_name}</h3>
                <button 
                  onClick={() => handleDeleteBudget(budget.id)}
                  className="text-zinc-500 hover:text-red-500 transition-colors"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-1">
                <p className="text-sm text-zinc-400">Limite Mensal</p>
                <p className="text-2xl font-bold text-emerald-500">{showValues ? formatCurrency(budget.amount) : 'R$ •••••'}</p>
              </div>
              <div className="pt-4 border-t border-zinc-800/50 flex items-center gap-2 text-xs text-zinc-500">
                <AlertCircle className="w-4 h-4" />
                <span>Você receberá alertas ao atingir 80% deste valor.</span>
              </div>
            </div>
          ))
        )}
      </div>

      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#111111] border border-zinc-800 w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-white mb-6">Novo Orçamento</h2>
            <form onSubmit={handleAddBudget} className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-zinc-400">Categoria</label>
                <select 
                  required
                  value={newBudget.category_id}
                  onChange={e => setNewBudget({ ...newBudget, category_id: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="">Selecione uma categoria</option>
                  {categories.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-zinc-400">Valor Limite</label>
                <input 
                  type="number" 
                  step="0.01"
                  required
                  value={newBudget.amount}
                  onChange={e => setNewBudget({ ...newBudget, amount: e.target.value })}
                  placeholder="0,00"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex gap-3 pt-4">
                <button 
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-zinc-800 text-zinc-400 hover:bg-zinc-800 transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2.5 rounded-xl font-medium transition-colors"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
