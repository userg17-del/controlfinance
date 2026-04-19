import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { CreditCard, Plus, Trash2 } from 'lucide-react';
import { collection, query, onSnapshot, doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';

export default function PaymentMethods() {
  const [methods, setMethods] = useState<any[]>([]);
  const [name, setName] = useState('');

  useEffect(() => {
    if (!auth.currentUser) return;

    const uid = auth.currentUser.uid;
    const methodsQuery = query(collection(db, 'users', uid, 'payment_methods'));
    
    const unsubscribe = onSnapshot(methodsQuery, (snapshot) => {
      const methodsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setMethods(methodsData);
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/payment_methods`));

    return () => unsubscribe();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !auth.currentUser) return;

    try {
      const newMethodRef = doc(collection(db, 'users', auth.currentUser.uid, 'payment_methods'));
      await setDoc(newMethodRef, {
        name,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp()
      });
      setName('');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${auth.currentUser.uid}/payment_methods`);
    }
  };

  const handleDelete = async (id: string) => {
    if (!auth.currentUser) return;
    try {
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'payment_methods', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${auth.currentUser.uid}/payment_methods/${id}`);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
        <h2 className="text-lg font-medium text-white mb-4 flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-emerald-500" />
          Nova Forma de Pagamento
        </h2>
        
        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-4">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex: Cartão de Crédito Nubank"
            className="flex-1 bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50"
          />
          <button
            type="submit"
            className="bg-emerald-600 text-white px-6 py-2 rounded-xl hover:bg-emerald-700 flex items-center justify-center gap-2 font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            Adicionar
          </button>
        </form>
      </div>

      <div className="bg-[#111111] border border-zinc-800/80 rounded-2xl overflow-hidden">
        <div className="p-6 border-b border-zinc-800/80">
          <h2 className="text-lg font-medium text-white">Formas de Pagamento Cadastradas</h2>
        </div>
        <div className="divide-y divide-zinc-800/80">
          {methods.map(method => (
            <div key={method.id} className="p-4 flex items-center justify-between hover:bg-zinc-900/50 transition-colors">
              <div className="flex items-center gap-3">
                <CreditCard className="w-4 h-4 text-zinc-400" />
                <span className="text-zinc-200">{method.name}</span>
              </div>
              <button 
                onClick={() => handleDelete(method.id)}
                className="text-zinc-500 hover:text-red-500 transition-colors p-2"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
          {methods.length === 0 && (
            <div className="p-8 text-center text-zinc-500">
              Nenhuma forma de pagamento cadastrada.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
