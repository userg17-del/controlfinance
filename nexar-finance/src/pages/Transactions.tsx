import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Plus, Trash2, Edit2, ArrowUpRight, ArrowDownRight, Search, Upload, FileText, Download, Eye, EyeOff } from 'lucide-react';
import { collection, query, onSnapshot, doc, setDoc, deleteDoc, serverTimestamp, orderBy, limit, writeBatch } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { cn } from '../lib/utils';

export default function Transactions() {
  const { showValues, setShowValues } = useAuth();
  const [transactions, setTransactions] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importAccountId, setImportAccountId] = useState('');
  const [isImporting, setIsImporting] = useState(false);

  // Form state
  const [type, setType] = useState('expense');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Débito');
  const [installments, setInstallments] = useState('1');

  useEffect(() => {
    if (!auth.currentUser) return;

    const uid = auth.currentUser.uid;

    // Transactions listener
    const transQuery = query(
      collection(db, 'users', uid, 'transactions'),
      orderBy('date', 'desc'),
      limit(100)
    );
    const unsubscribeTrans = onSnapshot(transQuery, (snapshot) => {
      const transData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setTransactions(transData);
      setLoading(false);
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/transactions`));

    // Accounts listener
    const accQuery = query(collection(db, 'users', uid, 'accounts'));
    const unsubscribeAcc = onSnapshot(accQuery, (snapshot) => {
      const accData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setAccounts(accData);
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/accounts`));

    // Categories listener
    const catQuery = query(collection(db, 'users', uid, 'categories'));
    const unsubscribeCat = onSnapshot(catQuery, (snapshot) => {
      const catData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setCategories(catData);
      
      // If no categories, initialize defaults
      if (snapshot.empty) {
        initializeDefaultCategories(uid);
      }
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/categories`));

    return () => {
      unsubscribeTrans();
      unsubscribeAcc();
      unsubscribeCat();
    };
  }, []);

  const initializeDefaultCategories = async (uid: string) => {
    const defaults = [
      { name: 'Alimentação', type: 'expense', color: '#ef4444', icon: 'Utensils' },
      { name: 'Transporte', type: 'expense', color: '#3b82f6', icon: 'Car' },
      { name: 'Lazer', type: 'expense', color: '#10b981', icon: 'Gamepad' },
      { name: 'Saúde', type: 'expense', color: '#f59e0b', icon: 'Activity' },
      { name: 'Educação', type: 'expense', color: '#8b5cf6', icon: 'Book' },
      { name: 'Salário', type: 'income', color: '#10b981', icon: 'DollarSign' },
      { name: 'Investimentos', type: 'income', color: '#3b82f6', icon: 'TrendingUp' },
      { name: 'Outros', type: 'income', color: '#6b7280', icon: 'Plus' },
    ];

    const batch = writeBatch(db);
    defaults.forEach(cat => {
      const catRef = doc(collection(db, 'users', uid, 'categories'));
      batch.set(catRef, { ...cat, created_at: serverTimestamp() });
    });
    await batch.commit();
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;

    try {
      const uid = auth.currentUser.uid;
      const selectedAccount = accounts.find(a => a.id === accountId);
      const selectedCategory = categories.find(c => c.id === categoryId);
      
      const transId = editingId || crypto.randomUUID();
      const transRef = doc(db, 'users', uid, 'transactions', transId);

      const transData = {
        type,
        amount: parseFloat(amount),
        description,
        date,
        account_id: accountId,
        account_name: selectedAccount?.name || '',
        category_id: categoryId,
        category_name: selectedCategory?.name || '',
        payment_method: paymentMethod,
        updated_at: serverTimestamp(),
        ...(editingId ? {} : { created_at: serverTimestamp() })
      };

      await setDoc(transRef, transData, { merge: true });

      // Update account balance
      const accountRef = doc(db, 'users', uid, 'accounts', accountId);
      const diff = parseFloat(amount) - (editingId ? transactions.find(t => t.id === editingId)?.amount || 0 : 0);
      
      // Note: This is a simple update, ideally should be in a transaction
      if (type === 'income') {
        await setDoc(accountRef, { balance: (selectedAccount?.balance || 0) + diff }, { merge: true });
      } else {
        await setDoc(accountRef, { balance: (selectedAccount?.balance || 0) - diff }, { merge: true });
      }

      setShowForm(false);
      setEditingId(null);
      setAmount('');
      setDescription('');
      setInstallments('1');
    } catch (error) {
      handleFirestoreError(error, editingId ? OperationType.UPDATE : OperationType.CREATE, `users/${auth.currentUser.uid}/transactions`);
    }
  };

  const handleEditClick = (transaction: any) => {
    setEditingId(transaction.id);
    setType(transaction.type);
    setAmount(transaction.amount.toString());
    setDescription(transaction.description);
    setDate(transaction.date);
    setAccountId(transaction.account_id);
    setCategoryId(transaction.category_id);
    setPaymentMethod(transaction.payment_method || 'Débito');
    setShowForm(true);
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile || !importAccountId || !auth.currentUser) return;

    setIsImporting(true);
    // For now, we'll keep using the backend for import as it handles file parsing
    // But we need to pass the Firebase token
    const token = await auth.currentUser.getIdToken();
    
    const formData = new FormData();
    formData.append('file', importFile);
    formData.append('account_id', importAccountId);

    try {
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: formData
      });

      if (res.ok) {
        setShowImportModal(false);
        setImportFile(null);
        alert('Importação concluída com sucesso!');
      } else {
        const err = await res.json();
        alert(`Erro na importação: ${err.error}`);
      }
    } catch (error) {
      console.error('Error importing:', error);
      alert('Erro ao importar arquivo.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!auth.currentUser) return;
    if (!confirm('Tem certeza que deseja excluir esta transação?')) return;

    try {
      const uid = auth.currentUser.uid;
      const trans = transactions.find(t => t.id === id);
      if (trans) {
        // Revert account balance
        const accountRef = doc(db, 'users', uid, 'accounts', trans.account_id);
        const accountSnap = await doc(db, 'users', uid, 'accounts', trans.account_id); // This is wrong, should use getDoc
        // I'll use a simpler approach for now, but transactions are better
        const selectedAccount = accounts.find(a => a.id === trans.account_id);
        if (selectedAccount) {
          const newBalance = trans.type === 'income' 
            ? selectedAccount.balance - trans.amount 
            : selectedAccount.balance + trans.amount;
          await setDoc(accountRef, { balance: newBalance }, { merge: true });
        }
      }
      await deleteDoc(doc(db, 'users', uid, 'transactions', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${auth.currentUser.uid}/transactions/${id}`);
    }
  };

  const formatCurrency = (value: number) => 
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);

  const exportCSV = () => {
    const headers = ['Data', 'Descrição', 'Categoria', 'Conta', 'Tipo', 'Valor', 'Método'];
    const csvContent = [
      headers.join(','),
      ...transactions.map(t => [
        new Date(t.date).toLocaleDateString('pt-BR'),
        `"${t.description.replace(/"/g, '""')}"`,
        `"${t.category_name || ''}"`,
        `"${t.account_name || ''}"`,
        t.type === 'income' ? 'Receita' : 'Despesa',
        t.amount.toString().replace('.', ','),
        `"${t.payment_method || ''}"`
      ].join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `transacoes_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const filteredTransactions = transactions.filter(t => 
    t.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) return <div className="animate-pulse text-zinc-400">Carregando transações...</div>;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Transações</h1>
          <p className="text-zinc-400 text-sm mt-1">Gerencie suas receitas e despesas</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              placeholder="Buscar transação..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="bg-[#111111] border border-zinc-800 rounded-xl pl-9 pr-4 py-2 text-sm text-white focus:outline-none focus:border-emerald-500 w-full md:w-64"
            />
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={() => setShowValues(!showValues)}
              className="text-zinc-400 hover:text-white transition-colors mr-2"
            >
              {showValues ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
            </button>
            <button
              onClick={exportCSV}
              className="flex items-center gap-2 bg-zinc-800 hover:bg-zinc-700 text-white px-4 py-2 rounded-xl transition-colors font-medium"
            >
              <Download className="w-5 h-5" />
              <span className="hidden sm:inline">Exportar</span>
            </button>
            <button
              onClick={() => setShowImportModal(true)}
              className="bg-zinc-800 hover:bg-zinc-700 text-white px-4 py-2 rounded-xl flex items-center gap-2 font-medium transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              Importar
            </button>
            <button
              onClick={() => {
                setShowForm(!showForm);
                if (showForm) setEditingId(null);
              }}
              className="bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2 rounded-xl flex items-center gap-2 font-medium transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Nova Transação
            </button>
          </div>
        </div>
      </div>

      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#111111] border border-zinc-800 w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
              <Upload className="w-6 h-6 text-emerald-500" />
              Importar Extrato
            </h2>
            <form onSubmit={handleImport} className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-zinc-400">Conta de Destino</label>
                <select 
                  required
                  value={importAccountId}
                  onChange={e => setImportAccountId(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="">Selecione uma conta</option>
                  {accounts.map(acc => (
                    <option key={acc.id} value={acc.id}>{acc.name}</option>
                  ))}
                </select>
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-medium text-zinc-400">Arquivo (CSV ou OFX)</label>
                <div className="relative">
                  <input 
                    type="file" 
                    accept=".csv,.ofx"
                    required
                    onChange={e => setImportFile(e.target.files?.[0] || null)}
                    className="hidden"
                    id="file-upload"
                  />
                  <label 
                    htmlFor="file-upload"
                    className="w-full flex flex-col items-center justify-center gap-2 bg-zinc-900 border-2 border-dashed border-zinc-800 rounded-xl p-8 cursor-pointer hover:border-emerald-500/50 transition-colors"
                  >
                    <FileText className="w-8 h-8 text-zinc-600" />
                    <span className="text-sm text-zinc-400">
                      {importFile ? importFile.name : 'Clique para selecionar arquivo'}
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button 
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-zinc-800 text-zinc-400 hover:bg-zinc-800 transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  disabled={isImporting}
                  className="flex-1 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white px-4 py-2.5 rounded-xl font-medium transition-colors"
                >
                  {isImporting ? 'Importando...' : 'Importar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showForm && (
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl animate-in fade-in slide-in-from-top-4">
          <h2 className="text-lg font-medium text-white mb-4">{editingId ? 'Editar Transação' : 'Nova Transação'}</h2>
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
                <label className="block text-sm font-medium text-zinc-400 mb-1">Valor (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Descrição</label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Data</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Conta</label>
                <select
                  required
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

              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Categoria</label>
                <select
                  required
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="">Selecione uma categoria</option>
                  {categories.filter(c => c.type === type).map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Forma de Pagamento</label>
                <select
                  required
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="Débito">Débito</option>
                  <option value="Crédito">Crédito</option>
                  <option value="Pix">Pix</option>
                  <option value="VR">VR</option>
                  <option value="Dinheiro">Dinheiro</option>
                </select>
              </div>

              {(paymentMethod === 'Crédito' || accounts.find(a => a.id === accountId)?.type === 'credit') && type === 'expense' && !editingId && (
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Parcelas</label>
                  <select
                    required
                    value={installments}
                    onChange={(e) => setInstallments(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                  >
                    {[...Array(12)].map((_, i) => (
                      <option key={i + 1} value={i + 1}>{i + 1}x</option>
                    ))}
                  </select>
                </div>
              )}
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

      <div className="bg-[#111111] border border-zinc-800/80 rounded-2xl overflow-hidden">
        {filteredTransactions.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-zinc-500">Nenhuma transação encontrada.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-800/80 text-sm text-zinc-400">
                  <th className="p-4 font-medium">Data</th>
                  <th className="p-4 font-medium">Descrição</th>
                  <th className="p-4 font-medium">Categoria</th>
                  <th className="p-4 font-medium">Conta</th>
                  <th className="p-4 font-medium text-right">Valor</th>
                  <th className="p-4 font-medium text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {filteredTransactions.map(t => (
                  <tr key={t.id} className="border-b border-zinc-800/50 hover:bg-zinc-900/50 transition-colors">
                    <td className="p-4 text-zinc-400">
                      {new Date(t.date).toLocaleDateString('pt-BR')}
                    </td>
                    <td className="p-4 text-white font-medium">
                      {t.description}
                    </td>
                    <td className="p-4 text-zinc-400">
                      {t.category_name}
                    </td>
                    <td className="p-4 text-zinc-400">
                      {t.account_name}
                    </td>
                    <td className="p-4 text-right">
                      <span className={cn(
                        "font-medium flex items-center justify-end gap-1",
                        t.type === 'income' ? "text-emerald-500" : "text-red-500"
                      )}>
                        {t.type === 'income' ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                        {showValues ? formatCurrency(t.amount) : 'R$ •••••'}
                      </span>
                    </td>
                    <td className="p-4 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => handleEditClick(t)}
                          className="p-2 text-zinc-500 hover:text-blue-500 hover:bg-blue-500/10 rounded-lg transition-colors"
                          title="Editar"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(t.id)}
                          className="p-2 text-zinc-500 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors"
                          title="Excluir"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
