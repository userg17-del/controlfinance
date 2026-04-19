import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { 
  Calendar, 
  DollarSign, 
  Plus, 
  Trash2, 
  CheckCircle2, 
  Clock, 
  Repeat,
  AlertCircle,
  Eye,
  EyeOff
} from 'lucide-react';
import { collection, query, onSnapshot, doc, setDoc, deleteDoc, serverTimestamp, runTransaction } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { cn } from '../lib/utils';

export default function BillsToPay() {
  const { showValues, setShowValues } = useAuth();
  const [bills, setBills] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);

  // Form state
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(new Date().toISOString().split('T')[0]);
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [isRecurrent, setIsRecurrent] = useState(false);
  const [isVariable, setIsVariable] = useState(false);
  const [frequency, setFrequency] = useState('monthly');

  useEffect(() => {
    if (!auth.currentUser) return;

    const uid = auth.currentUser.uid;

    const unsubscribers = [
      onSnapshot(query(collection(db, 'users', uid, 'bills_to_pay')), (snap) => {
        setBills(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        setLoading(false);
      }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/bills_to_pay`)),

      onSnapshot(query(collection(db, 'users', uid, 'accounts')), (snap) => {
        setAccounts(snap.docs.map(d => ({ id: d.id, ...d.data() })).filter((a: any) => a.type !== 'credit'));
      }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/accounts`)),

      onSnapshot(query(collection(db, 'users', uid, 'categories')), (snap) => {
        setCategories(snap.docs.map(d => ({ id: d.id, ...d.data() })).filter((c: any) => c.type === 'expense'));
      }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/categories`))
    ];

    return () => unsubscribers.forEach(unsub => unsub());
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;

    try {
      const uid = auth.currentUser.uid;
      const billId = crypto.randomUUID();
      const billRef = doc(db, 'users', uid, 'bills_to_pay', billId);

      const selectedCategory = categories.find(c => c.id === categoryId);
      const selectedAccount = accounts.find(a => a.id === accountId);

      await setDoc(billRef, {
        name,
        amount: parseFloat(amount),
        due_date: dueDate,
        category_id: categoryId,
        category_name: selectedCategory?.name || '',
        account_id: accountId,
        account_name: selectedAccount?.name || '',
        is_recurrent: isRecurrent,
        is_variable: isVariable,
        frequency,
        status: 'pending',
        created_at: serverTimestamp(),
        updated_at: serverTimestamp()
      });

      setShowAddForm(false);
      setName('');
      setAmount('');
      setIsVariable(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${auth.currentUser.uid}/bills_to_pay`);
    }
  };

  const handlePay = async (id: string, isVariable: boolean, currentAmount: number) => {
    if (!auth.currentUser) return;

    let finalAmount = currentAmount;
    if (isVariable) {
      const amountStr = prompt(`Informe o valor exato do pagamento para esta conta variável (atual: ${formatCurrency(currentAmount)}):`, currentAmount.toString());
      if (amountStr === null) return;
      const parsedAmount = parseFloat(amountStr.replace(',', '.'));
      if (isNaN(parsedAmount) || parsedAmount <= 0) {
        alert('Valor inválido.');
        return;
      }
      finalAmount = parsedAmount;
    }

    try {
      const uid = auth.currentUser.uid;
      const bill = bills.find(b => b.id === id);
      if (!bill) return;

      const accountRef = doc(db, 'users', uid, 'accounts', bill.account_id);
      const billRef = doc(db, 'users', uid, 'bills_to_pay', id);

      await runTransaction(db, async (transaction) => {
        const accountDoc = await transaction.get(accountRef);
        if (!accountDoc.exists()) throw new Error('Conta não encontrada.');

        const accountData = accountDoc.data();
        transaction.update(accountRef, {
          balance: accountData.balance - finalAmount,
          updated_at: serverTimestamp()
        });

        transaction.update(billRef, {
          status: 'paid',
          payment_date: serverTimestamp(),
          paid_amount: finalAmount,
          updated_at: serverTimestamp()
        });

        // Create a transaction record
        const transId = crypto.randomUUID();
        const transRef = doc(db, 'users', uid, 'transactions', transId);
        transaction.set(transRef, {
          type: 'expense',
          amount: finalAmount,
          description: `Pagamento: ${bill.name}`,
          category_id: bill.category_id,
          category_name: bill.category_name,
          account_id: bill.account_id,
          account_name: bill.account_name,
          date: new Date().toISOString(),
          created_at: serverTimestamp()
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${auth.currentUser.uid}/bills_to_pay/${id}`);
    }
  };

  const handleDelete = async (id: string) => {
    if (!auth.currentUser) return;
    if (!confirm('Tem certeza que deseja excluir esta conta?')) return;

    try {
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'bills_to_pay', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${auth.currentUser.uid}/bills_to_pay/${id}`);
    }
  };

  const formatCurrency = (value: number) => {
    if (!showValues) return 'R$ •••••';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  if (loading) return <div className="animate-pulse text-zinc-400">Carregando...</div>;

  const pendingBills = bills.filter(b => b.status === 'pending');
  const paidBills = bills.filter(b => b.status === 'paid');

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Despesas Fixas e Futuras</h1>
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setShowValues(!showValues)}
            className="text-zinc-400 hover:text-white transition-colors"
          >
            {showValues ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
          <button
            onClick={() => setShowAddForm(!showAddForm)}
            className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2 rounded-xl transition-colors font-medium"
          >
            <Plus className="w-5 h-5" />
            Nova Conta
          </button>
        </div>
      </div>

      {showAddForm && (
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <h2 className="text-lg font-medium text-white mb-4">Cadastrar Nova Conta</h2>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-2">
              <label className="text-sm text-zinc-400">Nome da Conta</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                placeholder="Ex: Aluguel, Internet"
                required
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm text-zinc-400">Valor</label>
              <input
                type="number"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                placeholder="0,00"
                required
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm text-zinc-400">Vencimento</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                required
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm text-zinc-400">Categoria</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                required
              >
                <option value="">Selecionar Categoria</option>
                {categories.map(cat => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm text-zinc-400">Conta para Pagamento</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                required
              >
                <option value="">Selecionar Conta</option>
                {accounts.map(acc => (
                  <option key={acc.id} value={acc.id}>{acc.name} ({formatCurrency(acc.balance)})</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-4 pt-8">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRecurrent}
                  onChange={(e) => setIsRecurrent(e.target.checked)}
                  className="w-4 h-4 rounded border-zinc-800 bg-zinc-900 text-emerald-500 focus:ring-emerald-500"
                />
                <span className="text-sm text-zinc-300">Recorrente</span>
              </label>
              {isRecurrent && (
                <select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                  className="bg-[#0a0a0a] border border-zinc-800 rounded-lg px-2 py-1 text-sm text-white focus:outline-none"
                >
                  <option value="monthly">Mensal</option>
                  <option value="yearly">Anual</option>
                </select>
              )}
              <label className="flex items-center gap-2 cursor-pointer ml-4">
                <input
                  type="checkbox"
                  checked={isVariable}
                  onChange={(e) => setIsVariable(e.target.checked)}
                  className="w-4 h-4 rounded border-zinc-800 bg-zinc-900 text-emerald-500 focus:ring-emerald-500"
                />
                <span className="text-sm text-zinc-300">Valor Variável</span>
              </label>
            </div>
            <div className="md:col-span-2 lg:col-span-3 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 text-zinc-400 hover:text-white transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="bg-emerald-500 hover:bg-emerald-600 text-white px-6 py-2 rounded-xl transition-colors font-medium"
              >
                Salvar Conta
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pending Bills */}
        <div className="space-y-4">
          <h2 className="text-lg font-medium text-white flex items-center gap-2">
            <Clock className="w-5 h-5 text-amber-500" />
            Pendentes
          </h2>
          <div className="space-y-3">
            {pendingBills.length === 0 ? (
              <p className="text-zinc-500 text-sm italic">Nenhuma conta pendente.</p>
            ) : (
              pendingBills.map(bill => (
                <div key={bill.id} className="bg-[#111111] border border-zinc-800/50 p-4 rounded-2xl flex items-center justify-between group hover:border-zinc-700/50 transition-all">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-zinc-800/50 flex items-center justify-center text-zinc-400">
                      <Calendar className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-medium text-white">{bill.name}</h3>
                      <div className="flex items-center gap-3 text-xs text-zinc-500">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Vence em {new Date(bill.due_date).toLocaleDateString('pt-BR')}
                        </span>
                        {bill.is_recurrent && (
                          <span className="flex items-center gap-1 text-emerald-500/80">
                            <Repeat className="w-3 h-3" />
                            {bill.frequency === 'monthly' ? 'Mensal' : 'Anual'}
                          </span>
                        )}
                        {bill.is_variable ? (
                          <span className="flex items-center gap-1 text-amber-500/80">
                            <AlertCircle className="w-3 h-3" />
                            Variável
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-bold text-white">{formatCurrency(bill.amount)}</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handlePay(bill.id, bill.is_variable, bill.amount)}
                        className="p-2 text-emerald-500 hover:bg-emerald-500/10 rounded-lg transition-colors"
                        title="Marcar como pago"
                      >
                        <CheckCircle2 className="w-5 h-5" />
                      </button>
                      <button
                        onClick={() => handleDelete(bill.id)}
                        className="p-2 text-zinc-500 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Paid Bills */}
        <div className="space-y-4">
          <h2 className="text-lg font-medium text-white flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-500" />
            Pagas Recentemente
          </h2>
          <div className="space-y-3">
            {paidBills.length === 0 ? (
              <p className="text-zinc-500 text-sm italic">Nenhuma conta paga recentemente.</p>
            ) : (
              paidBills.slice(0, 10).map(bill => (
                <div key={bill.id} className="bg-[#111111]/50 border border-zinc-800/30 p-4 rounded-2xl flex items-center justify-between opacity-70">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/5 flex items-center justify-center text-emerald-500/50">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-medium text-zinc-300 line-through">{bill.name}</h3>
                      <p className="text-xs text-zinc-500">
                        Pago em {new Date(bill.payment_date).toLocaleDateString('pt-BR')}
                      </p>
                    </div>
                  </div>
                  <span className="font-medium text-zinc-400">{formatCurrency(bill.amount)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
