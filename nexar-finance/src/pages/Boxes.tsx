import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Box, Plus, Target, TrendingUp, ArrowUpRight, ArrowDownRight, Trash2, Eye, EyeOff } from 'lucide-react';
import { collection, query, onSnapshot, doc, setDoc, deleteDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { cn } from '../lib/utils';

export default function Boxes() {
  const { showValues, setShowValues } = useAuth();
  const [boxes, setBoxes] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddBox, setShowAddBox] = useState(false);
  const [showDeposit, setShowDeposit] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [balance, setBalance] = useState('');
  const [color, setColor] = useState('#3b82f6');
  const [accountId, setAccountId] = useState('');
  const [depositAmount, setDepositAmount] = useState('');

  const colors = [
    '#3b82f6', '#10b981', '#f59e0b', '#ef4444', 
    '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'
  ];

  useEffect(() => {
    if (!auth.currentUser) return;

    const uid = auth.currentUser.uid;

    const boxesQuery = query(collection(db, 'users', uid, 'boxes'));
    const unsubscribeBoxes = onSnapshot(boxesQuery, (snapshot) => {
      const boxesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setBoxes(boxesData);
      setLoading(false);
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/boxes`));

    const accountsQuery = query(collection(db, 'users', uid, 'accounts'));
    const unsubscribeAccounts = onSnapshot(accountsQuery, (snapshot) => {
      const accountsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setAccounts(accountsData.filter((a: any) => a.type !== 'credit'));
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/accounts`));

    return () => {
      unsubscribeBoxes();
      unsubscribeAccounts();
    };
  }, []);

  const handleAddBox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;
    
    const selectedAccount = accounts.find(a => a.id === accountId);
    const finalColor = selectedAccount ? selectedAccount.color : color;

    try {
      const newBoxRef = doc(collection(db, 'users', auth.currentUser.uid, 'boxes'));
      await setDoc(newBoxRef, {
        name,
        target_amount: parseFloat(goal) || 0,
        current_amount: parseFloat(balance) || 0,
        color: finalColor,
        account_id: accountId,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp()
      });

      setShowAddBox(false);
      setName('');
      setGoal('');
      setBalance('');
      setAccountId('');
      setColor('#3b82f6');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${auth.currentUser.uid}/boxes`);
    }
  };

  const handleDeposit = async (e: React.FormEvent, boxId: string) => {
    e.preventDefault();
    if (!auth.currentUser) return;

    const box = boxes.find(b => b.id === boxId);
    if (!box) return;

    const amount = parseFloat(depositAmount);
    if (isNaN(amount) || amount <= 0) return;

    try {
      await runTransaction(db, async (transaction) => {
        const boxRef = doc(db, 'users', auth.currentUser!.uid, 'boxes', boxId);
        const accountRef = doc(db, 'users', auth.currentUser!.uid, 'accounts', box.account_id);

        const boxDoc = await transaction.get(boxRef);
        const accountDoc = await transaction.get(accountRef);

        if (!boxDoc.exists() || !accountDoc.exists()) {
          throw new Error("Caixinha ou conta não encontrada!");
        }

        const currentBoxAmount = boxDoc.data().current_amount || 0;
        const currentAccountBalance = accountDoc.data().balance || 0;

        if (currentAccountBalance < amount) {
          throw new Error("Saldo insuficiente na conta vinculada!");
        }

        transaction.update(boxRef, { current_amount: currentBoxAmount + amount, updated_at: serverTimestamp() });
        transaction.update(accountRef, { balance: currentAccountBalance - amount, updated_at: serverTimestamp() });
      });

      setShowDeposit(null);
      setDepositAmount('');
    } catch (error) {
      console.error('Error processing transaction:', error);
      alert(error instanceof Error ? error.message : 'Erro ao processar transação');
    }
  };

  const handleDelete = async (id: string) => {
    if (!auth.currentUser) return;
    try {
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'boxes', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${auth.currentUser.uid}/boxes/${id}`);
    }
  };

  const formatCurrency = (value: number | undefined | null) => 
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

  if (loading) return <div className="animate-pulse text-zinc-400">Carregando...</div>;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Caixinhas</h1>
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setShowValues(!showValues)}
            className="text-zinc-400 hover:text-white transition-colors"
          >
            {showValues ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
          <button
            onClick={() => setShowAddBox(true)}
            className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2 rounded-xl transition-colors font-medium"
          >
            <Plus className="w-5 h-5" />
            Nova Caixinha
          </button>
        </div>
      </div>

      {showAddBox && (
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <h2 className="text-lg font-medium text-white mb-4">Criar Nova Caixinha</h2>
          <form onSubmit={handleAddBox} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Nome do Objetivo</label>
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
              <label className="block text-sm font-medium text-zinc-400 mb-1">Meta (Opcional)</label>
              <input
                type="number"
                step="0.01"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Ex: 15000"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Saldo Inicial</label>
              <input
                type="number"
                step="0.01"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                placeholder="Ex: 1000"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Conta Vinculada</label>
              <select
                required
                value={accountId}
                onChange={(e) => {
                  const accId = e.target.value;
                  setAccountId(accId);
                  const acc = accounts.find(a => a.id === accId);
                  if (acc) setColor(acc.color);
                }}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">Selecione uma conta</option>
                {accounts.map(acc => (
                  <option key={acc.id} value={acc.id}>{acc.name} ({showValues ? formatCurrency(acc.balance) : 'R$ •••••'})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Cor</label>
              <div className="flex gap-2">
                {colors.map(c => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={cn(
                      "w-8 h-8 rounded-full transition-transform",
                      color === c ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-zinc-900" : "hover:scale-110"
                    )}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
            <div className="md:col-span-2 flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setShowAddBox(false)}
                className="px-4 py-2 text-zinc-400 hover:text-white transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="bg-emerald-500 hover:bg-emerald-600 text-white px-6 py-2 rounded-xl transition-colors font-medium"
              >
                Criar Caixinha
              </button>
            </div>
          </form>
        </div>
      )}

      {boxes.length === 0 ? (
        <div className="bg-[#111111] border border-zinc-800/80 p-12 rounded-2xl text-center">
          <Box className="w-12 h-12 text-zinc-600 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-white mb-2">Nenhuma caixinha encontrada</h3>
          <p className="text-zinc-400 mb-6">Crie caixinhas para organizar seus objetivos financeiros.</p>
          <button
            onClick={() => setShowAddBox(true)}
            className="text-emerald-500 hover:text-emerald-400 font-medium"
          >
            Criar minha primeira caixinha
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {boxes.map(box => {
            const progress = box.target_amount > 0 ? Math.min(100, (box.current_amount / box.target_amount) * 100) : 0;
            const linkedAccount = accounts.find(a => a.id === box.account_id);
            const boxColorHex = box.color || '#3b82f6';
            
            return (
              <div key={box.id} className="bg-[#111111] border border-zinc-800/80 rounded-2xl overflow-hidden flex flex-col">
                <div className="p-6 border-b border-zinc-800/80 flex justify-between items-start">
                  <div className="flex items-center gap-3">
                    <div 
                      className="w-10 h-10 rounded-xl flex items-center justify-center"
                      style={{ backgroundColor: `${boxColorHex}20`, color: boxColorHex }}
                    >
                      <Target className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-white">{box.name}</h3>
                      {linkedAccount ? (
                        <p className="text-zinc-500 text-sm">Vinculada: {linkedAccount.name}</p>
                      ) : (
                        <p className="text-zinc-500 text-sm">Rendimento: 100% do CDI</p>
                      )}
                    </div>
                  </div>
                  <button onClick={() => handleDelete(box.id)} className="text-zinc-500 hover:text-red-500 transition-colors p-1">
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
                
                <div className="p-6 flex-1 flex flex-col justify-between space-y-6">
                  <div>
                    <p className="text-zinc-400 text-sm mb-1">Saldo Atual</p>
                    <p className="text-3xl font-bold text-white">{showValues ? formatCurrency(box.current_amount) : 'R$ •••••'}</p>
                  </div>

                  {box.target_amount > 0 && (
                    <div>
                      <div className="flex justify-between text-sm mb-2">
                        <span className="text-zinc-400">Progresso</span>
                        <span className="text-white font-medium">{progress.toFixed(1)}%</span>
                      </div>
                      <div className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden">
                        <div 
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${progress}%`, backgroundColor: boxColorHex }}
                        />
                      </div>
                      <div className="flex justify-between text-xs mt-2 text-zinc-500">
                        <span>R$ 0</span>
                        <span>Meta: {showValues ? formatCurrency(box.target_amount) : '•••••'}</span>
                      </div>
                    </div>
                  )}

                  {showDeposit === box.id ? (
                    <form onSubmit={(e) => handleDeposit(e, box.id)} className="flex gap-2">
                      <input
                        type="number"
                        step="0.01"
                        required
                        value={depositAmount}
                        onChange={(e) => setDepositAmount(e.target.value)}
                        placeholder="Valor (use - para resgatar)"
                        className="flex-1 bg-[#0a0a0a] border border-zinc-800 rounded-xl px-3 py-2 text-white focus:outline-none text-sm"
                        style={{ borderColor: depositAmount ? boxColorHex : undefined }}
                      />
                      <button
                        type="submit"
                        className="text-white px-3 py-2 rounded-xl transition-colors text-sm font-medium"
                        style={{ backgroundColor: boxColorHex }}
                      >
                        Salvar
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDeposit(null)}
                        className="bg-zinc-800 hover:bg-zinc-700 text-white px-3 py-2 rounded-xl transition-colors text-sm"
                      >
                        X
                      </button>
                    </form>
                  ) : (
                    <div className="grid grid-cols-1 gap-2">
                      <button 
                        onClick={() => setShowDeposit(box.id)}
                        className="flex items-center justify-center gap-2 bg-zinc-800 hover:bg-zinc-700 text-white py-2 rounded-xl transition-colors text-sm font-medium"
                      >
                        Guardar / Resgatar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
