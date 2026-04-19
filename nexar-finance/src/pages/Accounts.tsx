import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Plus, Wallet, CreditCard as CreditCardIcon, Eye, EyeOff, Receipt, Trash2, Edit2, Box } from 'lucide-react';
import { collection, query, onSnapshot, doc, setDoc, deleteDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { cn } from '../lib/utils';

export default function Accounts() {
  const { showValues, setShowValues } = useAuth();
  const [accounts, setAccounts] = useState<any[]>([]);
  const [boxes, setBoxes] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [showBoxForm, setShowBoxForm] = useState(false);
  const [editingAccount, setEditingAccount] = useState<any>(null);

  // Form state
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [type, setType] = useState('checking'); // checking, credit, savings, vr
  const [balance, setBalance] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [closingDay, setClosingDay] = useState('1');
  const [dueDay, setDueDay] = useState('5');
  const [color, setColor] = useState('#1e40af'); // Default blue
  const [cardStyle, setCardStyle] = useState('nubank');
  const [isSaving, setIsSaving] = useState(false);

  // Box form state
  const [boxName, setBoxName] = useState('');
  const [boxTarget, setBoxTarget] = useState('');
  const [boxCurrent, setBoxCurrent] = useState('');
  const [boxColor, setBoxColor] = useState('#6d28d9');
  const [boxAccountId, setBoxAccountId] = useState('');
  const [showDeposit, setShowDeposit] = useState<string | null>(null);
  const [depositAmount, setDepositAmount] = useState('');

  useEffect(() => {
    if (!auth.currentUser) return;

    const accountsQuery = query(collection(db, 'users', auth.currentUser.uid, 'accounts'));
    const unsubscribeAccounts = onSnapshot(accountsQuery, (snapshot) => {
      const accountsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setAccounts(accountsData);
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${auth.currentUser?.uid}/accounts`));

    const boxesQuery = query(collection(db, 'users', auth.currentUser.uid, 'boxes'));
    const unsubscribeBoxes = onSnapshot(boxesQuery, (snapshot) => {
      const boxesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setBoxes(boxesData);
    }, (err) => handleFirestoreError(err, OperationType.LIST, `users/${auth.currentUser?.uid}/boxes`));

    return () => {
      unsubscribeAccounts();
      unsubscribeBoxes();
    };
  }, []);

  const handleEdit = (acc: any) => {
    setEditingAccount(acc);
    setName(acc.name);
    setInstitution(acc.institution || '');
    setType(acc.type);
    setBalance(acc.balance.toString());
    setCreditLimit(acc.credit_limit?.toString() || '');
    setClosingDay(acc.closing_day?.toString() || '1');
    setDueDay(acc.due_day?.toString() || '5');
    setColor(acc.color || '#1e40af');
    setCardStyle(acc.card_style || 'nubank');
    setShowForm(true);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || !auth.currentUser) return;
    
    setIsSaving(true);
    try {
      const accountId = editingAccount ? editingAccount.id : crypto.randomUUID();
      const accountRef = doc(db, 'users', auth.currentUser.uid, 'accounts', accountId);

      const accountData = {
        name,
        institution,
        type,
        balance: Number(balance) || 0,
        credit_limit: Number(creditLimit) || 0,
        closing_day: Number(closingDay) || 1,
        due_day: Number(dueDay) || 5,
        color,
        card_style: cardStyle,
        card_color: color,
        is_vr: type === 'vr',
        updated_at: serverTimestamp(),
        ...(editingAccount ? {} : { created_at: serverTimestamp() })
      };

      await setDoc(accountRef, accountData, { merge: true });
      resetForm();
    } catch (error: any) {
      handleFirestoreError(error, editingAccount ? OperationType.UPDATE : OperationType.CREATE, `users/${auth.currentUser.uid}/accounts`);
    } finally {
      setIsSaving(false);
    }
  };

  const resetForm = () => {
    setShowForm(false);
    setEditingAccount(null);
    setName('');
    setInstitution('');
    setBalance('');
    setCreditLimit('');
    setClosingDay('1');
    setDueDay('5');
    setColor('#1e40af');
    setCardStyle('nubank');
  };

  const handleAddBox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;
    
    const selectedAccount = accounts.find(a => a.id === boxAccountId);
    const finalColor = selectedAccount ? selectedAccount.color : boxColor;

    try {
      const boxId = crypto.randomUUID();
      const boxRef = doc(db, 'users', auth.currentUser.uid, 'boxes', boxId);
      
      await setDoc(boxRef, {
        name: boxName,
        target_amount: Number(boxTarget) || 0,
        current_amount: Number(boxCurrent) || 0,
        color: finalColor,
        account_id: boxAccountId,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp()
      });

      setShowBoxForm(false);
      setBoxName('');
      setBoxTarget('');
      setBoxCurrent('');
      setBoxAccountId('');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${auth.currentUser.uid}/boxes`);
    }
  };

  const handleDeleteBox = async (id: string) => {
    if (!auth.currentUser) return;
    try {
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'boxes', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${auth.currentUser.uid}/boxes/${id}`);
    }
  };

  const handleDeposit = async (e: React.FormEvent, boxId: string) => {
    e.preventDefault();
    if (!auth.currentUser) return;

    const amount = parseFloat(depositAmount);
    if (isNaN(amount)) return;

    try {
      await runTransaction(db, async (transaction) => {
        const boxRef = doc(db, 'users', auth.currentUser!.uid, 'boxes', boxId);
        const boxSnap = await transaction.get(boxRef);
        if (!boxSnap.exists()) throw new Error('Caixinha não encontrada');

        const boxData = boxSnap.data();
        const accountId = boxData.account_id;
        
        const accountRef = doc(db, 'users', auth.currentUser!.uid, 'accounts', accountId);
        const accountSnap = await transaction.get(accountRef);
        if (!accountSnap.exists()) throw new Error('Conta não encontrada');

        const accountData = accountSnap.data();

        // Update box
        transaction.update(boxRef, {
          current_amount: boxData.current_amount + amount,
          updated_at: serverTimestamp()
        });

        // Update account balance (deposit into box reduces account balance, rescue increases it)
        transaction.update(accountRef, {
          balance: accountData.balance - amount,
          updated_at: serverTimestamp()
        });
      });

      setShowDeposit(null);
      setDepositAmount('');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${auth.currentUser.uid}/boxes/${boxId}`);
    }
  };

  const handleDelete = async (id: string) => {
    if (!auth.currentUser) return;
    if (!confirm('Tem certeza que deseja excluir esta conta?')) return;

    try {
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'accounts', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${auth.currentUser.uid}/accounts/${id}`);
    }
  };

  const formatCurrency = (value: number | undefined | null) => 
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

  const cardStyles = [
    { id: 'nubank', name: 'Nubank', defaultColor: '#8A05BE' },
    { id: 'inter', name: 'Banco Inter', defaultColor: '#FF7A00' },
    { id: 'c6', name: 'C6 Bank', defaultColor: '#242424' },
    { id: 'mercadopago', name: 'Mercado Pago', defaultColor: '#009EE3' },
    { id: 'caixa', name: 'Caixa', defaultColor: '#005ca9' },
    { id: 'bb', name: 'Banco do Brasil', defaultColor: '#fcf000' },
    { id: 'bradesco', name: 'Bradesco', defaultColor: '#cc092f' },
    { id: 'santander', name: 'Santander', defaultColor: '#ec0000' },
    { id: 'itau', name: 'Itaú', defaultColor: '#ec7000' },
    { id: 'visa', name: 'Visa Genérico', defaultColor: '#1A1F71' },
    { id: 'mastercard', name: 'Mastercard Genérico', defaultColor: '#EB001B' },
  ];

  const colors = [
    '#1e40af', // Blue
    '#111827', // Black
    '#047857', // Emerald
    '#be123c', // Rose
    '#6d28d9', // Purple
    '#b45309', // Amber
    '#0369a1', // Sky
    '#15803d', // Green
    '#a21caf', // Pink
    '#c2410c', // Orange
    '#4b5563', // Gray
    '#065f46', // Dark Green
  ];

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Minhas Contas e Cartões</h1>
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setShowValues(!showValues)}
            className="text-zinc-400 hover:text-white transition-colors"
          >
            {showValues ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
          <button
            onClick={() => { resetForm(); setShowForm(true); }}
            className="bg-emerald-600 text-white px-4 py-2 rounded-xl hover:bg-emerald-700 flex items-center gap-2 font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nova Conta
          </button>
        </div>
      </div>

      {showForm && (
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl animate-in fade-in slide-in-from-top-4">
          <h2 className="text-lg font-medium text-white mb-4">
            {editingAccount ? 'Editar Conta/Cartão' : 'Adicionar Nova Conta/Cartão'}
          </h2>
          <form onSubmit={handleAdd} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Nome (Ex: Cartão Black, Conta Corrente)</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500/50"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Instituição (Ex: Nubank, BRB)</label>
                <input
                  type="text"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500/50"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Tipo</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  disabled={!!editingAccount}
                  className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500/50 disabled:opacity-50"
                >
                  <option value="checking">Conta Corrente</option>
                  <option value="credit">Cartão de Crédito</option>
                  <option value="savings">Poupança / Investimento</option>
                  <option value="vr">Vale Refeição / Alimentação</option>
                </select>
              </div>
              
              {type === 'credit' ? (
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Limite Total (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                    className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500/50"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Saldo Atual (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={balance}
                    onChange={(e) => setBalance(e.target.value)}
                    className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500/50"
                  />
                </div>
              )}

              {type === 'credit' && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-zinc-400 mb-1">Melhor dia de compra</label>
                    <input
                      type="number"
                      min="1" max="31"
                      value={closingDay}
                      onChange={(e) => setClosingDay(e.target.value)}
                      className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500/50"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-zinc-400 mb-1">Dia de vencimento</label>
                    <input
                      type="number"
                      min="1" max="31"
                      value={dueDay}
                      onChange={(e) => setDueDay(e.target.value)}
                      className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500/50"
                    />
                  </div>
                </>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-2">Estilo do Cartão</label>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
                {cardStyles.map(style => (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => {
                      setCardStyle(style.id);
                      setColor(style.defaultColor);
                      if (!institution || cardStyles.some(s => s.name === institution)) {
                        setInstitution(style.name);
                      }
                    }}
                    className={cn(
                      "px-4 py-2 rounded-xl text-sm font-medium transition-all border",
                      cardStyle === style.id 
                        ? "bg-zinc-800 text-white border-emerald-500/50" 
                        : "bg-[#0a0a0a] text-zinc-400 border-zinc-800 hover:border-zinc-700"
                    )}
                  >
                    {style.name}
                  </button>
                ))}
              </div>
              
              <label className="block text-sm font-medium text-zinc-400 mb-2">Cor Personalizada</label>
              <div className="flex gap-3">
                {colors.map(c => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={cn(
                      "w-8 h-8 rounded-full border-2 transition-all",
                      color === c ? "border-white scale-110" : "border-transparent hover:scale-105"
                    )}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>

            <div className="mt-6 mb-6">
              <label className="block text-sm font-medium text-zinc-400 mb-2">Pré-visualização do Cartão</label>
              <div 
                className="w-full max-w-sm h-48 rounded-2xl p-6 flex flex-col justify-between relative overflow-hidden shadow-xl transition-all duration-300"
                style={{ backgroundColor: color }}
              >
                {/* Card Pattern Overlay */}
                <div className="absolute inset-0 opacity-10 bg-[radial-gradient(circle_at_50%_50%,_rgba(255,255,255,0.2)_1px,_transparent_1px)] bg-[length:20px_20px]"></div>
                
                <div className="relative z-10 flex justify-between items-start">
                  <div className="text-white/80 font-medium tracking-wider uppercase text-sm">
                    {institution || 'Instituição'}
                  </div>
                  <div className="w-12 h-8 bg-white/20 rounded-md flex items-center justify-center">
                    <div className="w-8 h-5 border border-white/40 rounded-sm"></div>
                  </div>
                </div>
                
                <div className="relative z-10">
                  <div className="text-white/60 text-xs mb-1 uppercase tracking-wider">
                    {type === 'credit' ? 'Limite Disponível' : 'Saldo Atual'}
                  </div>
                  <div className="text-2xl font-bold text-white">
                    {formatCurrency(Number(type === 'credit' ? creditLimit : balance) || 0)}
                  </div>
                </div>
                
                <div className="relative z-10 flex justify-between items-end">
                  <div className="text-white font-medium tracking-widest">
                    {name || 'Nome do Cartão'}
                  </div>
                  <div className="flex gap-1">
                    <div className="w-6 h-6 rounded-full bg-white/30"></div>
                    <div className="w-6 h-6 rounded-full bg-white/30 -ml-3"></div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4">
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2 text-zinc-400 hover:text-white font-medium transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className={cn(
                  "bg-emerald-600 text-white px-6 py-2 rounded-xl hover:bg-emerald-700 font-medium transition-colors",
                  isSaving && "opacity-50 cursor-not-allowed"
                )}
              >
                {isSaving ? 'Salvando...' : (editingAccount ? 'Atualizar' : 'Salvar')}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {accounts.map(acc => {
          const isCredit = acc.type === 'credit';
          const usedLimit = isCredit ? (acc.balance > 0 ? acc.balance : 0) : 0;
          const availableLimit = isCredit ? acc.credit_limit - usedLimit : 0;
          const percentageUsed = isCredit ? Math.min(100, Math.max(0, (usedLimit / acc.credit_limit) * 100)) : 0;

          return (
            <div 
              key={acc.id} 
              className="w-full h-48 rounded-2xl p-6 flex flex-col justify-between relative overflow-hidden shadow-xl transition-all duration-300 group"
              style={{ backgroundColor: acc.card_color || acc.color || '#1e40af' }}
            >
              {/* Card Pattern Overlay */}
              <div className="absolute inset-0 opacity-10 bg-[radial-gradient(circle_at_50%_50%,_rgba(255,255,255,0.2)_1px,_transparent_1px)] bg-[length:20px_20px]"></div>
              
              <div className="relative z-10 flex justify-between items-start">
                <div className="text-white/80 font-medium tracking-wider uppercase text-sm">
                  {acc.institution || 'Instituição'}
                </div>
                <div className="flex gap-2">
                  <button onClick={() => handleEdit(acc)} className="text-white/60 hover:text-white transition-colors p-1 bg-black/20 rounded-md backdrop-blur-sm opacity-0 group-hover:opacity-100">
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleDelete(acc.id)} className="text-white/60 hover:text-red-400 transition-colors p-1 bg-black/20 rounded-md backdrop-blur-sm opacity-0 group-hover:opacity-100">
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <div className="w-12 h-8 bg-white/20 rounded-md flex items-center justify-center ml-2">
                    <div className="w-8 h-5 border border-white/40 rounded-sm"></div>
                  </div>
                </div>
              </div>
              
              <div className="relative z-10">
                <div className="text-white/60 text-xs mb-1 uppercase tracking-wider">
                  {isCredit ? 'Limite Disponível' : 'Saldo Atual'}
                </div>
                <div className="text-2xl font-bold text-white">
                  {showValues ? formatCurrency(Number(isCredit ? availableLimit : acc.balance) || 0) : 'R$ •••••'}
                </div>
                {isCredit && (
                  <div className="mt-2 space-y-1">
                    <div className="flex justify-between text-xs text-white/60">
                      <span>Usado: {showValues ? formatCurrency(usedLimit) : '•••••'}</span>
                      <span>{Math.round(percentageUsed)}%</span>
                    </div>
                    <div className="h-1 w-full bg-white/20 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-white rounded-full transition-all duration-500"
                        style={{ width: `${percentageUsed}%` }}
                      ></div>
                    </div>
                  </div>
                )}
              </div>
              
              <div className="relative z-10 flex justify-between items-end">
                <div className="text-white font-medium tracking-widest">
                  {acc.name || 'Nome do Cartão'}
                </div>
                <div className="flex gap-1">
                  <div className="w-6 h-6 rounded-full bg-white/30"></div>
                  <div className="w-6 h-6 rounded-full bg-white/30 -ml-3"></div>
                </div>
              </div>
            </div>
          );
        })}

        {accounts.length === 0 && !showForm && (
          <div className="col-span-full py-12 text-center border-2 border-dashed border-zinc-800 rounded-2xl">
            <Wallet className="w-12 h-12 text-zinc-600 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-white mb-2">Nenhuma conta encontrada</h3>
            <p className="text-zinc-500 mb-6">Adicione sua primeira conta ou cartão para começar.</p>
            <button
              onClick={() => setShowForm(true)}
              className="bg-emerald-600 text-white px-6 py-2 rounded-xl hover:bg-emerald-700 font-medium transition-colors inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Adicionar Conta
            </button>
          </div>
        )}
      </div>

      {/* Caixinhas Section */}
      <div className="pt-12 border-t border-zinc-800/50">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <Box className="w-6 h-6 text-purple-500" />
            <h2 className="text-xl font-bold text-white">Caixinhas (Objetivos)</h2>
          </div>
          <button
            onClick={() => setShowBoxForm(!showBoxForm)}
            className="bg-purple-600 text-white px-4 py-2 rounded-xl hover:bg-purple-700 flex items-center gap-2 font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nova Caixinha
          </button>
        </div>

        {showBoxForm && (
          <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl mb-8 animate-in fade-in slide-in-from-top-4">
            <h3 className="text-lg font-medium text-white mb-4">Criar Nova Caixinha</h3>
            <form onSubmit={handleAddBox} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Nome do Objetivo</label>
                  <input
                    type="text"
                    required
                    value={boxName}
                    onChange={(e) => setBoxName(e.target.value)}
                    className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-purple-500/50"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Conta Vinculada</label>
                  <select
                    required
                    value={boxAccountId}
                    onChange={(e) => {
                      const accId = e.target.value;
                      setBoxAccountId(accId);
                      const acc = accounts.find(a => a.id === accId);
                      if (acc) setBoxColor(acc.color);
                    }}
                    className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-purple-500/50"
                  >
                    <option value="">Selecione uma conta</option>
                    {accounts.filter(a => a.type !== 'credit').map(acc => (
                      <option key={acc.id} value={acc.id}>{acc.name} ({showValues ? formatCurrency(acc.balance) : 'R$ •••••'})</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Meta (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={boxTarget}
                    onChange={(e) => setBoxTarget(e.target.value)}
                    className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-purple-500/50"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Saldo Inicial (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={boxCurrent}
                    onChange={(e) => setBoxCurrent(e.target.value)}
                    className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-purple-500/50"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowBoxForm(false)}
                  className="px-4 py-2 text-zinc-400 hover:text-white font-medium transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-purple-600 text-white px-6 py-2 rounded-xl hover:bg-purple-700 font-medium transition-colors"
                >
                  Criar Caixinha
                </button>
              </div>
            </form>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {boxes.map(box => {
            const percentage = Math.min(100, (box.current_amount / box.target_amount) * 100);
            const linkedAccount = accounts.find(a => a.id === box.account_id);
            const boxColorHex = box.color || '#8b5cf6'; // Default purple if none
            
            return (
              <div key={box.id} className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl flex flex-col group">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div 
                      className="w-8 h-8 rounded-lg flex items-center justify-center"
                      style={{ backgroundColor: `${boxColorHex}20`, color: boxColorHex }}
                    >
                      <Box className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-medium text-white">{box.name}</h3>
                      {linkedAccount && (
                        <p className="text-xs text-zinc-500">Vinculada: {linkedAccount.name}</p>
                      )}
                    </div>
                  </div>
                  <button onClick={() => handleDeleteBox(box.id)} className="text-zinc-500 hover:text-red-500 transition-colors p-1">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-xs text-zinc-500 mb-1">
                      <span>Progresso</span>
                      <span>{Math.round(percentage)}%</span>
                    </div>
                    <div className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden">
                      <div 
                        className="h-full rounded-full" 
                        style={{ width: `${percentage}%`, backgroundColor: boxColorHex }}
                      />
                    </div>
                  </div>

                  <div className="flex justify-between items-end">
                    <div>
                      <p className="text-zinc-500 text-[10px] uppercase tracking-wider">Guardado</p>
                      <p className="text-lg font-bold text-white">{showValues ? formatCurrency(box.current_amount) : 'R$ •••••'}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-zinc-500 text-[10px] uppercase tracking-wider">Meta</p>
                      <p className="text-sm font-medium text-zinc-300">{showValues ? formatCurrency(box.target_amount) : '•••••'}</p>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-zinc-800/50 flex gap-2">
                    <button
                      onClick={() => setShowDeposit(showDeposit === box.id ? null : box.id)}
                      className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-white py-2 rounded-xl text-sm font-medium transition-colors"
                    >
                      Guardar / Resgatar
                    </button>
                  </div>

                  {showDeposit === box.id && (
                    <form onSubmit={(e) => handleDeposit(e, box.id)} className="pt-2 flex gap-2">
                      <input
                        type="number"
                        step="0.01"
                        required
                        placeholder="Valor (use - para resgatar)"
                        value={depositAmount}
                        onChange={(e) => setDepositAmount(e.target.value)}
                        className="flex-1 bg-[#0a0a0a] border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none"
                        style={{ borderColor: depositAmount ? boxColorHex : undefined }}
                      />
                      <button
                        type="submit"
                        className="text-white px-4 py-2 rounded-xl text-sm font-medium transition-colors"
                        style={{ backgroundColor: boxColorHex }}
                      >
                        Confirmar
                      </button>
                    </form>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
