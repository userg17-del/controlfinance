import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Tags, Plus, Trash2, Edit2 } from 'lucide-react';
import { collection, query, onSnapshot, doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { cn } from '../lib/utils';

export default function Categories() {
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState('expense');

  useEffect(() => {
    if (!auth.currentUser) return;

    const uid = auth.currentUser.uid;
    const q = query(collection(db, 'users', uid, 'categories'));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setCategories(data);
      setLoading(false);
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/categories`));

    return () => unsubscribe();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;

    try {
      const uid = auth.currentUser.uid;
      const catRef = editingId 
        ? doc(db, 'users', uid, 'categories', editingId)
        : doc(collection(db, 'users', uid, 'categories'));

      await setDoc(catRef, {
        name,
        type,
        updated_at: serverTimestamp(),
        ...(!editingId && { created_at: serverTimestamp() })
      }, { merge: true });

      setShowForm(false);
      setEditingId(null);
      setName('');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${auth.currentUser.uid}/categories`);
    }
  };

  const handleDelete = async (id: string) => {
    if (!auth.currentUser) return;
    try {
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'categories', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${auth.currentUser.uid}/categories/${id}`);
    }
  };

  const handleEdit = (cat: any) => {
    setEditingId(cat.id);
    setName(cat.name);
    setType(cat.type);
    setShowForm(true);
  };

  if (loading) return <div className="animate-pulse text-zinc-400">Carregando categorias...</div>;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Categorias</h1>
          <p className="text-zinc-400 text-sm">Gerencie suas categorias de receitas e despesas.</p>
        </div>
        <button
          onClick={() => {
            setShowForm(!showForm);
            if (showForm) {
              setEditingId(null);
              setName('');
            }
          }}
          className="bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2 rounded-xl flex items-center gap-2 font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          Nova Categoria
        </button>
      </div>

      {showForm && (
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl animate-in fade-in slide-in-from-top-4">
          <h2 className="text-lg font-medium text-white mb-4">{editingId ? 'Editar Categoria' : 'Nova Categoria'}</h2>
          <form onSubmit={handleAdd} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Tipo</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setType('expense')}
                    className={cn(
                      "flex-1 py-2 rounded-xl border font-medium transition-colors",
                      type === 'expense' 
                        ? "bg-red-500/10 border-red-500/50 text-red-500" 
                        : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white"
                    )}
                  >
                    Despesa
                  </button>
                  <button
                    type="button"
                    onClick={() => setType('income')}
                    className={cn(
                      "flex-1 py-2 rounded-xl border font-medium transition-colors",
                      type === 'income' 
                        ? "bg-emerald-500/10 border-emerald-500/50 text-emerald-500" 
                        : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white"
                    )}
                  >
                    Receita
                  </button>
                </div>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Nome da Categoria</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                  placeholder="Ex: Alimentação"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-zinc-400 hover:text-white font-medium transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="bg-emerald-500 hover:bg-emerald-600 text-white px-6 py-2 rounded-xl font-medium transition-colors"
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#111111] border border-zinc-800/80 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-zinc-800/80 bg-zinc-900/50">
            <h3 className="font-medium text-white flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-red-500" />
              Despesas
            </h3>
          </div>
          <div className="divide-y divide-zinc-800/80">
            {categories.filter(c => c.type === 'expense').map(cat => (
              <div key={cat.id} className="p-4 flex items-center justify-between hover:bg-zinc-900/50 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-zinc-800 flex items-center justify-center">
                    <Tags className="w-4 h-4 text-zinc-400" />
                  </div>
                  <span className="text-zinc-200">{cat.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => handleEdit(cat)} className="p-2 text-zinc-400 hover:text-white transition-colors">
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleDelete(cat.id)} className="p-2 text-zinc-400 hover:text-red-500 transition-colors">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#111111] border border-zinc-800/80 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-zinc-800/80 bg-zinc-900/50">
            <h3 className="font-medium text-white flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500" />
              Receitas
            </h3>
          </div>
          <div className="divide-y divide-zinc-800/80">
            {categories.filter(c => c.type === 'income').map(cat => (
              <div key={cat.id} className="p-4 flex items-center justify-between hover:bg-zinc-900/50 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-zinc-800 flex items-center justify-center">
                    <Tags className="w-4 h-4 text-zinc-400" />
                  </div>
                  <span className="text-zinc-200">{cat.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => handleEdit(cat)} className="p-2 text-zinc-400 hover:text-white transition-colors">
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleDelete(cat.id)} className="p-2 text-zinc-400 hover:text-red-500 transition-colors">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
