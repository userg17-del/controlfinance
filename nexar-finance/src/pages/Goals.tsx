import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Target, Plus, Trash2, TrendingUp, Eye, EyeOff } from 'lucide-react';
import { collection, query, onSnapshot, doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { cn } from '../lib/utils';

export default function Goals() {
  const { showValues, setShowValues } = useAuth();
  const [goals, setGoals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  // Form state
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('');
  const [deadline, setDeadline] = useState('');

  useEffect(() => {
    if (!auth.currentUser) return;

    const uid = auth.currentUser.uid;

    const unsub = onSnapshot(query(collection(db, 'users', uid, 'boxes')), (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setGoals(data.filter((b: any) => b.target_amount > 0));
      setLoading(false);
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/boxes`));

    return () => unsub();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;

    try {
      const uid = auth.currentUser.uid;
      const goalId = crypto.randomUUID();
      const goalRef = doc(db, 'users', uid, 'boxes', goalId);

      await setDoc(goalRef, {
        name,
        target_amount: parseFloat(targetAmount),
        current_amount: parseFloat(currentAmount) || 0,
        color: '#10b981',
        deadline: deadline || null,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp()
      });

      setShowAdd(false);
      setName('');
      setTargetAmount('');
      setCurrentAmount('');
      setDeadline('');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${auth.currentUser.uid}/boxes`);
    }
  };

  const handleDeleteGoal = async (id: string) => {
    if (!auth.currentUser) return;
    if (!confirm('Tem certeza que deseja excluir esta meta?')) return;

    try {
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'boxes', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${auth.currentUser.uid}/boxes/${id}`);
    }
  };

  const formatCurrency = (value: number) => 
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);

  if (loading) return <div className="animate-pulse text-zinc-400">Carregando...</div>;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Metas Financeiras</h1>
          <p className="text-zinc-400 text-sm mt-1">Acompanhe seus objetivos</p>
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
            Nova Meta
          </button>
        </div>
      </div>

      {showAdd && (
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <h2 className="text-lg font-medium text-white mb-4">Cadastrar Nova Meta</h2>
          <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Nome da Meta</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Viagem para Europa"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Valor Alvo</label>
              <input
                type="number"
                step="0.01"
                required
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                placeholder="Ex: 15000"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Valor Atual (Opcional)</label>
              <input
                type="number"
                step="0.01"
                value={currentAmount}
                onChange={(e) => setCurrentAmount(e.target.value)}
                placeholder="Ex: 1000"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Prazo (Opcional)</label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              />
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
                Salvar Meta
              </button>
            </div>
          </form>
        </div>
      )}

      {goals.length === 0 ? (
        <div className="bg-[#111111] border border-zinc-800/80 p-12 rounded-2xl text-center">
          <Target className="w-12 h-12 text-zinc-600 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-white mb-2">Nenhuma meta definida</h3>
          <p className="text-zinc-400 mb-6">Defina metas financeiras para alcançar seus sonhos mais rápido.</p>
          <button
            onClick={() => setShowAdd(true)}
            className="text-emerald-500 hover:text-emerald-400 font-medium"
          >
            Criar primeira meta
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {goals.map(goal => {
            const progress = Math.min(100, Math.round(((goal.current_amount || 0) / goal.target_amount) * 100));
            const remaining = Math.max(0, goal.target_amount - (goal.current_amount || 0));
            
            return (
              <div key={goal.id} className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl hover:border-zinc-700 transition-colors group">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="bg-emerald-500/20 p-3 rounded-xl">
                      <Target className="w-6 h-6 text-emerald-500" />
                    </div>
                    <div>
                      <h3 className="font-bold text-white">{goal.name}</h3>
                      <p className="text-xs text-zinc-400">Progresso: {progress}%</p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDeleteGoal(goal.id)}
                    className="p-2 text-zinc-500 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
                
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-zinc-400">Acumulado</span>
                      <span className="text-white font-medium">{showValues ? formatCurrency(goal.current_amount || 0) : 'R$ •••••'}</span>
                    </div>
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-zinc-400">Objetivo</span>
                      <span className="text-zinc-300">{showValues ? formatCurrency(goal.target_amount) : '•••••'}</span>
                    </div>
                    {showValues && remaining > 0 && (
                      <div className="flex justify-between text-xs mt-1">
                        <span className="text-zinc-500 italic">Faltam {formatCurrency(remaining)}</span>
                      </div>
                    )}
                  </div>
                  
                  <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
