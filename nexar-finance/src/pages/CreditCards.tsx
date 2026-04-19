import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { CreditCard, Plus, Calendar, DollarSign, AlertCircle, FileText, CheckCircle, Trash2, Eye, EyeOff } from 'lucide-react';
import { collection, query, onSnapshot, doc, setDoc, deleteDoc, serverTimestamp, runTransaction, where, orderBy } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { cn } from '../lib/utils';

export default function CreditCards() {
  const { showValues, setShowValues } = useAuth();
  const [cards, setCards] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddPurchase, setShowAddPurchase] = useState(false);
  const [showInvoicesModal, setShowInvoicesModal] = useState(false);
  const [selectedCard, setSelectedCard] = useState<any>(null);
  const [paymentAccountId, setPaymentAccountId] = useState('');

  // Form state
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [installments, setInstallments] = useState('1');

  useEffect(() => {
    if (!auth.currentUser) return;

    const uid = auth.currentUser.uid;

    const unsubscribers = [
      onSnapshot(query(collection(db, 'users', uid, 'accounts'), where('type', '==', 'credit')), (snap) => {
        setCards(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        setLoading(false);
      }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/accounts`)),

      onSnapshot(query(collection(db, 'users', uid, 'credit_card_purchases'), orderBy('date', 'desc')), (snap) => {
        setPurchases(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/credit_card_purchases`)),

      onSnapshot(query(collection(db, 'users', uid, 'categories'), where('type', '==', 'expense')), (snap) => {
        setCategories(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/categories`))
    ];

    return () => unsubscribers.forEach(unsub => unsub());
  }, []);

  const handleAddPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;

    try {
      const uid = auth.currentUser.uid;
      const purchaseId = crypto.randomUUID();
      const purchaseRef = doc(db, 'users', uid, 'credit_card_purchases', purchaseId);

      const selectedCategory = categories.find(c => c.id === categoryId);
      const selectedCard = cards.find(c => c.id === accountId);

      await setDoc(purchaseRef, {
        account_id: accountId,
        account_name: selectedCard?.name || '',
        category_id: categoryId,
        category_name: selectedCategory?.name || '',
        amount: parseFloat(amount),
        description,
        date,
        installments: parseInt(installments),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp()
      });

      setShowAddPurchase(false);
      setAmount('');
      setDescription('');
      setInstallments('1');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${auth.currentUser.uid}/credit_card_purchases`);
    }
  };

  const invoices = useMemo(() => {
    if (!selectedCard) return [];
    
    // Group purchases by month/year based on card closing day
    const invoiceMap: Record<string, any> = {};
    
    purchases.filter(p => p.account_id === selectedCard.id).forEach(p => {
      const pDate = new Date(p.date);
      const installmentsCount = p.installments || 1;
      const amountPerInstallment = p.amount / installmentsCount;

      for (let i = 0; i < installmentsCount; i++) {
        const installmentDate = new Date(pDate);
        installmentDate.setMonth(installmentDate.getMonth() + i);
        
        // Adjust month based on closing day
        if (installmentDate.getDate() > selectedCard.closing_day) {
          installmentDate.setMonth(installmentDate.getMonth() + 1);
        }

        const month = installmentDate.getMonth() + 1;
        const year = installmentDate.getFullYear();
        const key = `${year}-${month}`;

        if (!invoiceMap[key]) {
          const dueDate = new Date(year, month - 1, selectedCard.due_day);
          invoiceMap[key] = {
            id: key,
            month,
            year,
            due_date: dueDate.toISOString(),
            total_amount: 0,
            status: 'open' // Simplified for now
          };
        }
        invoiceMap[key].total_amount += amountPerInstallment;
      }
    });

    return Object.values(invoiceMap).sort((a, b) => b.id.localeCompare(a.id));
  }, [selectedCard, purchases]);

  const openInvoicesModal = (card: any) => {
    setSelectedCard(card);
    setShowInvoicesModal(true);
  };

  const payInvoice = async (invoiceId: string) => {
    if (!paymentAccountId) {
      alert('Selecione uma conta para o pagamento.');
      return;
    }
    if (!auth.currentUser) return;

    try {
      const uid = auth.currentUser.uid;
      const invoice = invoices.find(i => i.id === invoiceId);
      if (!invoice) return;

      const accountRef = doc(db, 'users', uid, 'accounts', paymentAccountId);
      
      await runTransaction(db, async (transaction) => {
        const accountDoc = await transaction.get(accountRef);
        if (!accountDoc.exists()) throw new Error('Conta não encontrada.');

        const accountData = accountDoc.data();
        transaction.update(accountRef, {
          balance: accountData.balance - invoice.total_amount,
          updated_at: serverTimestamp()
        });

        // Create a transaction record for the payment
        const transId = crypto.randomUUID();
        const transRef = doc(db, 'users', uid, 'transactions', transId);
        transaction.set(transRef, {
          type: 'expense',
          amount: invoice.total_amount,
          description: `Pagamento Fatura: ${selectedCard.name} (${invoice.month}/${invoice.year})`,
          category_id: 'invoice_payment', // Special category
          category_name: 'Pagamento de Fatura',
          account_id: paymentAccountId,
          account_name: cards.find(a => a.id === paymentAccountId)?.name || '',
          date: new Date().toISOString(),
          created_at: serverTimestamp()
        });
      });

      alert('Fatura paga com sucesso!');
      setShowInvoicesModal(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${auth.currentUser.uid}/accounts/${paymentAccountId}`);
    }
  };

  const handleDeletePurchase = async (id: string) => {
    if (!auth.currentUser) return;
    if (!window.confirm('Tem certeza que deseja excluir esta compra? Isso excluirá todas as parcelas associadas.')) return;
    
    try {
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'credit_card_purchases', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${auth.currentUser.uid}/credit_card_purchases/${id}`);
    }
  };

  const formatCurrency = (value: number | undefined | null) => 
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

  if (loading) return <div className="animate-pulse text-zinc-400">Carregando...</div>;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Cartões de Crédito</h1>
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setShowValues(!showValues)}
            className="text-zinc-400 hover:text-white transition-colors"
          >
            {showValues ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
          <button
            onClick={() => setShowAddPurchase(true)}
            className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2 rounded-xl transition-colors font-medium"
          >
            <Plus className="w-5 h-5" />
            Nova Compra
          </button>
        </div>
      </div>

      {showAddPurchase && (
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <h2 className="text-lg font-medium text-white mb-4">Lançar Compra no Cartão</h2>
          <form onSubmit={handleAddPurchase} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Cartão</label>
              <select
                required
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">Selecione um cartão</option>
                {cards.map(card => (
                  <option key={card.id} value={card.id}>{card.name} ({card.institution})</option>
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
                {categories.map(cat => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Valor</label>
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
              <label className="block text-sm font-medium text-zinc-400 mb-1">Parcelas</label>
              <input
                type="number"
                min="1"
                max="48"
                required
                value={installments}
                onChange={(e) => setInstallments(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="md:col-span-2 flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setShowAddPurchase(false)}
                className="px-4 py-2 text-zinc-400 hover:text-white transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="bg-emerald-500 hover:bg-emerald-600 text-white px-6 py-2 rounded-xl transition-colors font-medium"
              >
                Salvar Compra
              </button>
            </div>
          </form>
        </div>
      )}

      {cards.length === 0 ? (
        <div className="bg-[#111111] border border-zinc-800/80 p-12 rounded-2xl text-center">
          <CreditCard className="w-12 h-12 text-zinc-600 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-white mb-2">Nenhum cartão encontrado</h3>
          <p className="text-zinc-400 mb-6">Você ainda não cadastrou nenhum cartão de crédito.</p>
          <a href="/accounts" className="text-emerald-500 hover:text-emerald-400 font-medium">
            Ir para Contas e adicionar um cartão
          </a>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {cards.map(card => {
            // Calculate total spent on this card from purchases
            const cardPurchases = purchases.filter(p => p.account_id === card.id);
            const totalSpent = cardPurchases.reduce((acc, p) => acc + p.amount, 0);
            const availableLimit = Math.max(0, (card.credit_limit || 0) - totalSpent);
            const limitUsedPercent = card.credit_limit ? Math.min(100, (totalSpent / card.credit_limit) * 100) : 0;

            return (
              <div key={card.id} className="bg-[#111111] border border-zinc-800/80 rounded-2xl overflow-hidden flex flex-col">
                <div className="p-6" style={{ backgroundColor: card.color || '#1e293b' }}>
                  <div className="flex justify-between items-start mb-8">
                    <div>
                      <h3 className="text-lg font-bold text-white">{card.name}</h3>
                      <p className="text-white/70 text-sm">{card.institution}</p>
                    </div>
                    <CreditCard className="w-6 h-6 text-white/50" />
                  </div>
                  
                  <div className="space-y-1">
                    <p className="text-white/70 text-xs uppercase tracking-wider">Fatura Atual</p>
                    <p className="text-2xl font-bold text-white">{showValues ? formatCurrency(totalSpent) : 'R$ •••••'}</p>
                  </div>
                </div>
                
                <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-zinc-400">Limite Disponível</span>
                      <span className="text-emerald-500 font-medium">{showValues ? formatCurrency(availableLimit) : '•••••'}</span>
                    </div>
                    <div className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden">
                      <div 
                        className={cn(
                          "h-full rounded-full",
                          limitUsedPercent > 90 ? "bg-red-500" : limitUsedPercent > 75 ? "bg-amber-500" : "bg-emerald-500"
                        )}
                        style={{ width: `${limitUsedPercent}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-xs mt-2 text-zinc-500">
                      <span>R$ 0</span>
                      <span>{showValues ? formatCurrency(card.credit_limit || 0) : '•••••'}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 pt-4 border-t border-zinc-800/80">
                    <div>
                      <p className="text-xs text-zinc-500 mb-1">Fechamento</p>
                      <p className="text-sm font-medium text-white">Dia {card.closing_day}</p>
                    </div>
                    <div>
                      <p className="text-xs text-zinc-500 mb-1">Vencimento</p>
                      <p className="text-sm font-medium text-white">Dia {card.due_day}</p>
                    </div>
                  </div>
                  <button 
                    onClick={() => openInvoicesModal(card)}
                    className="w-full mt-4 bg-zinc-800 hover:bg-zinc-700 text-white py-2 rounded-xl flex items-center justify-center gap-2 transition-colors text-sm font-medium"
                  >
                    <FileText className="w-4 h-4" />
                    Ver Faturas
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showInvoicesModal && selectedCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#111111] border border-zinc-800 w-full max-w-2xl rounded-2xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <FileText className="w-6 h-6 text-emerald-500" />
                Faturas - {selectedCard.name}
              </h2>
              <button onClick={() => setShowInvoicesModal(false)} className="text-zinc-400 hover:text-white">
                ✕
              </button>
            </div>

            {invoices.length === 0 ? (
              <p className="text-zinc-400 text-center py-8">Nenhuma fatura encontrada para este cartão.</p>
            ) : (
              <div className="space-y-4">
                {invoices.map(invoice => (
                  <div key={invoice.id} className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-4">
                    <div className="flex justify-between items-center mb-4">
                      <div>
                        <h3 className="text-lg font-medium text-white">
                          Fatura {invoice.month.toString().padStart(2, '0')}/{invoice.year}
                        </h3>
                        <p className="text-sm text-zinc-400">Vencimento: {new Date(invoice.due_date).toLocaleDateString('pt-BR')}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xl font-bold text-white">{showValues ? formatCurrency(invoice.total_amount) : 'R$ •••••'}</p>
                        <span className={cn(
                          "text-xs px-2 py-1 rounded-full font-medium",
                          invoice.status === 'paid' ? "bg-emerald-500/10 text-emerald-500" : "bg-amber-500/10 text-amber-500"
                        )}>
                          {invoice.status === 'paid' ? 'Paga' : 'Aberta'}
                        </span>
                      </div>
                    </div>

                    {invoice.status !== 'paid' && (
                      <div className="mt-4 pt-4 border-t border-zinc-800 flex items-end gap-4">
                        <div className="flex-1">
                          <label className="block text-xs font-medium text-zinc-400 mb-1">Conta para pagamento</label>
                          <select
                            value={paymentAccountId}
                            onChange={(e) => setPaymentAccountId(e.target.value)}
                            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                          >
                            <option value="">Selecione uma conta</option>
                            {cards.map(acc => (
                              <option key={acc.id} value={acc.id}>{acc.name}</option>
                            ))}
                          </select>
                        </div>
                        <button
                          onClick={() => payInvoice(invoice.id)}
                          disabled={!paymentAccountId}
                          className="bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
                        >
                          <CheckCircle className="w-4 h-4" />
                          Pagar Fatura
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {purchases.length > 0 && (
        <div className="bg-[#111111] border border-zinc-800/80 rounded-2xl overflow-hidden">
          <div className="p-6 border-b border-zinc-800/80">
            <h3 className="text-lg font-medium text-white">Últimas Compras</h3>
          </div>
          <div className="divide-y divide-zinc-800/80">
            {purchases.map(purchase => (
              <div key={purchase.id} className="p-4 flex items-center justify-between hover:bg-zinc-900/50 transition-colors">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center">
                    <CreditCard className="w-5 h-5 text-zinc-400" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-white">{purchase.description}</p>
                    <p className="text-xs text-zinc-500">{purchase.account_name} • {new Date(purchase.date).toLocaleDateString('pt-BR')}</p>
                  </div>
                </div>
                <div className="text-right flex items-center gap-4">
                  <div>
                    <p className="text-sm font-medium text-red-500">-{showValues ? formatCurrency(purchase.amount) : 'R$ •••••'}</p>
                    {purchase.installments > 1 && (
                      <p className="text-xs text-zinc-500">{purchase.installments}x de {showValues ? formatCurrency(purchase.amount / purchase.installments) : 'R$ •••••'}</p>
                    )}
                  </div>
                  <button 
                    onClick={() => handleDeletePurchase(purchase.id)}
                    className="p-2 text-zinc-500 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
