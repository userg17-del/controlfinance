import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { MessageSquare, X, Send, Bot, User, Loader2 } from 'lucide-react';
import { GoogleGenAI, Type, FunctionDeclaration } from '@google/genai';
import { collection, query, getDocs, doc, setDoc, serverTimestamp, runTransaction, writeBatch } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { cn } from '../lib/utils';

export default function AIAssistant() {
  const { token } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<{ role: 'user' | 'model', text: string }[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Data context
  const [accounts, setAccounts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [boxes, setBoxes] = useState<any[]>([]);

  useEffect(() => {
    if (isOpen) {
      fetchContextData();
    }
  }, [isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const fetchContextData = async () => {
    if (!auth.currentUser) return;
    const uid = auth.currentUser.uid;
    try {
      const [accSnap, catSnap, boxSnap] = await Promise.all([
        getDocs(query(collection(db, 'users', uid, 'accounts'))),
        getDocs(query(collection(db, 'users', uid, 'categories'))),
        getDocs(query(collection(db, 'users', uid, 'boxes')))
      ]);
      
      setAccounts(accSnap.docs.map(d => ({ id: d.id, ...d.data() })));
      setCategories(catSnap.docs.map(d => ({ id: d.id, ...d.data() })));
      setBoxes(boxSnap.docs.map(d => ({ id: d.id, ...d.data() })));
    } catch (error) {
      console.error('Error fetching context data:', error);
    }
  };

  const registerTransactionDeclaration: FunctionDeclaration = {
    name: 'registerTransaction',
    description: 'Registra uma nova transação financeira (despesa ou receita).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        amount: { type: Type.NUMBER, description: 'Valor da transação.' },
        type: { type: Type.STRING, description: 'Tipo da transação: "expense" (despesa) ou "income" (receita).' },
        description: { type: Type.STRING, description: 'Descrição da transação (ex: "Mercado", "Gasolina").' },
        category_name: { type: Type.STRING, description: 'Nome da categoria (ex: "Alimentação", "Transporte").' },
        account_name: { type: Type.STRING, description: 'Nome da conta utilizada (ex: "Nubank", "Itaú").' },
        date: { type: Type.STRING, description: 'Data da transação no formato YYYY-MM-DD.' }
      },
      required: ['amount', 'type', 'description', 'category_name', 'account_name', 'date']
    }
  };

  const querySpendingDeclaration: FunctionDeclaration = {
    name: 'querySpending',
    description: 'Consulta os gastos do usuário em um determinado mês e ano, opcionalmente filtrando por categoria ou conta.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category_name: { type: Type.STRING, description: 'Nome da categoria para filtrar (opcional).' },
        account_name: { type: Type.STRING, description: 'Nome da conta para filtrar (opcional).' },
        month: { type: Type.NUMBER, description: 'Mês da consulta (1 a 12).' },
        year: { type: Type.NUMBER, description: 'Ano da consulta (ex: 2026).' }
      },
      required: ['month', 'year']
    }
  };

  const transferBoxDeclaration: FunctionDeclaration = {
    name: 'transferBox',
    description: 'Transfere dinheiro entre uma conta e uma caixinha (depósito ou resgate).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        amount: { type: Type.NUMBER, description: 'Valor da transferência.' },
        type: { type: Type.STRING, description: 'Tipo: "deposit" (da conta para a caixinha) ou "withdraw" (da caixinha para a conta).' },
        account_name: { type: Type.STRING, description: 'Nome da conta (ex: "Mercado Pago", "Nubank").' },
        box_name: { type: Type.STRING, description: 'Nome da caixinha (ex: "Reserva", "Viagem").' }
      },
      required: ['amount', 'type', 'account_name', 'box_name']
    }
  };

  const handleTransferBox = async (args: any) => {
    const { amount, type, account_name, box_name } = args;
    if (!auth.currentUser) return 'Erro: Usuário não autenticado.';
    
    // Find IDs
    const normalize = (str: string) => str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const account = accounts.find(a => normalize(a.name) === normalize(account_name) || normalize(a.name).includes(normalize(account_name)) || normalize(account_name).includes(normalize(a.name)));
    const box = boxes.find(b => normalize(b.name) === normalize(box_name) || normalize(b.name).includes(normalize(box_name)) || normalize(box_name).includes(normalize(b.name)));

    if (!account) return `Erro: Conta "${account_name}" não encontrada.`;
    if (!box) return `Erro: Caixinha "${box_name}" não encontrada.`;

    const parsedAmount = typeof amount === 'string' ? parseFloat(amount.replace(',', '.')) : amount;
    const finalAmount = type === 'withdraw' ? -Math.abs(parsedAmount) : Math.abs(parsedAmount);

    try {
      const uid = auth.currentUser.uid;
      const boxRef = doc(db, 'users', uid, 'boxes', box.id);
      const accRef = doc(db, 'users', uid, 'accounts', account.id);

      await runTransaction(db, async (transaction) => {
        const boxDoc = await transaction.get(boxRef);
        const accDoc = await transaction.get(accRef);

        if (!boxDoc.exists()) throw new Error('Caixinha não encontrada');
        if (!accDoc.exists()) throw new Error('Conta não encontrada');

        const newBoxBalance = (boxDoc.data().current_amount || 0) + finalAmount;
        const newAccBalance = (accDoc.data().balance || 0) - finalAmount;

        transaction.update(boxRef, { current_amount: newBoxBalance });
        transaction.update(accRef, { balance: newAccBalance });
      });

      window.dispatchEvent(new Event('transaction_registered'));
      if (type === 'withdraw') {
        return `Resgate de R$ ${Math.abs(parsedAmount)} da caixinha ${box.name} para a conta ${account.name} realizado com sucesso!`;
      } else {
        return `Transferência de R$ ${Math.abs(parsedAmount)} da conta ${account.name} para a caixinha ${box.name} realizada com sucesso!`;
      }
    } catch (error: any) {
      return `Erro na operação: ${error.message}`;
    }
  };

  const transferAccountDeclaration: FunctionDeclaration = {
    name: 'transferAccount',
    description: 'Transfere dinheiro entre duas contas.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        amount: { type: Type.NUMBER, description: 'Valor da transferência.' },
        from_account_name: { type: Type.STRING, description: 'Nome da conta de origem (ex: "Mercado Pago").' },
        to_account_name: { type: Type.STRING, description: 'Nome da conta de destino (ex: "Nubank").' }
      },
      required: ['amount', 'from_account_name', 'to_account_name']
    }
  };

  const handleTransferAccount = async (args: any) => {
    const { amount, from_account_name, to_account_name } = args;
    if (!auth.currentUser) return 'Erro: Usuário não autenticado.';
    
    // Find IDs
    const normalize = (str: string) => str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const fromAccount = accounts.find(a => normalize(a.name) === normalize(from_account_name) || normalize(a.name).includes(normalize(from_account_name)) || normalize(from_account_name).includes(normalize(a.name)));
    const toAccount = accounts.find(a => normalize(a.name) === normalize(to_account_name) || normalize(a.name).includes(normalize(to_account_name)) || normalize(to_account_name).includes(normalize(a.name)));

    if (!fromAccount) return `Erro: Conta de origem "${from_account_name}" não encontrada.`;
    if (!toAccount) return `Erro: Conta de destino "${to_account_name}" não encontrada.`;

    const parsedAmount = typeof amount === 'string' ? parseFloat(amount.replace(',', '.')) : amount;

    try {
      const uid = auth.currentUser.uid;
      const fromAccRef = doc(db, 'users', uid, 'accounts', fromAccount.id);
      const toAccRef = doc(db, 'users', uid, 'accounts', toAccount.id);

      await runTransaction(db, async (transaction) => {
        const fromDoc = await transaction.get(fromAccRef);
        const toDoc = await transaction.get(toAccRef);

        if (!fromDoc.exists()) throw new Error('Conta de origem não encontrada');
        if (!toDoc.exists()) throw new Error('Conta de destino não encontrada');

        const newFromBalance = (fromDoc.data().balance || 0) - parsedAmount;
        const newToBalance = (toDoc.data().balance || 0) + parsedAmount;

        transaction.update(fromAccRef, { balance: newFromBalance });
        transaction.update(toAccRef, { balance: newToBalance });
      });

      window.dispatchEvent(new Event('transaction_registered'));
      return `Transferência de R$ ${parsedAmount} da conta ${fromAccount.name} para a conta ${toAccount.name} realizada com sucesso!`;
    } catch (error: any) {
      return `Erro na transferência: ${error.message}`;
    }
  };

  const handleRegisterTransaction = async (args: any) => {
    const { amount, type, description, category_name, account_name, date } = args;
    if (!auth.currentUser) return 'Erro: Usuário não autenticado.';
    
    // Find IDs
    const normalize = (str: string) => str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const category = categories.find(c => normalize(c.name) === normalize(category_name) || normalize(c.name).includes(normalize(category_name)) || normalize(category_name).includes(normalize(c.name)));
    const account = accounts.find(a => normalize(a.name) === normalize(account_name) || normalize(a.name).includes(normalize(account_name)) || normalize(account_name).includes(normalize(a.name)));

    if (!category) return `Erro: Categoria "${category_name}" não encontrada.`;
    if (!account) return `Erro: Conta "${account_name}" não encontrada.`;

    const parsedAmount = typeof amount === 'string' ? parseFloat(amount.replace(',', '.')) : amount;

    try {
      const uid = auth.currentUser.uid;
      const txRef = doc(collection(db, 'users', uid, 'transactions'));
      const accRef = doc(db, 'users', uid, 'accounts', account.id);

      await runTransaction(db, async (transaction) => {
        const accDoc = await transaction.get(accRef);
        if (!accDoc.exists()) throw new Error('Conta não encontrada');

        const currentBalance = accDoc.data().balance || 0;
        const newBalance = type === 'expense' ? currentBalance - parsedAmount : currentBalance + parsedAmount;

        transaction.update(accRef, { balance: newBalance });
        transaction.set(txRef, {
          amount: parsedAmount,
          type,
          description,
          category_id: category.id,
          category_name: category.name,
          account_id: account.id,
          account_name: account.name,
          box_id: null,
          date,
          payment_method: account.type === 'credit' ? 'credit' : 'debit',
          created_at: serverTimestamp()
        });
      });

      window.dispatchEvent(new Event('transaction_registered'));
      return 'Transação registrada com sucesso!';
    } catch (error: any) {
      return `Erro ao registrar transação: ${error.message}`;
    }
  };

  const handleQuerySpending = async (args: any) => {
    const { category_name, account_name, month, year } = args;
    if (!auth.currentUser) return 'Erro: Usuário não autenticado.';
    
    const parsedMonth = typeof month === 'string' ? parseInt(month, 10) : month;
    const parsedYear = typeof year === 'string' ? parseInt(year, 10) : year;

    try {
      const uid = auth.currentUser.uid;
      const txSnap = await getDocs(query(collection(db, 'users', uid, 'transactions')));
      const allTransactions = txSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      
      let filtered = allTransactions.filter((tx: any) => {
        const txDate = new Date(tx.date);
        return txDate.getMonth() + 1 === parsedMonth && txDate.getFullYear() === parsedYear && tx.type === 'expense';
      });

      const normalize = (str: string) => str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

      if (category_name) {
        const category = categories.find(c => normalize(c.name) === normalize(category_name) || normalize(c.name).includes(normalize(category_name)) || normalize(category_name).includes(normalize(c.name)));
        if (category) {
          filtered = filtered.filter((tx: any) => tx.category_id === category.id);
        } else {
          return `Categoria "${category_name}" não encontrada.`;
        }
      }

      if (account_name) {
        const account = accounts.find(a => normalize(a.name) === normalize(account_name) || normalize(a.name).includes(normalize(account_name)) || normalize(account_name).includes(normalize(a.name)));
        if (account) {
          filtered = filtered.filter((tx: any) => tx.account_id === account.id);
        } else {
          return `Conta "${account_name}" não encontrada.`;
        }
      }

      const total = filtered.reduce((sum: number, tx: any) => sum + tx.amount, 0);
      let context = 'no total';
      if (category_name && account_name) context = `na categoria ${category_name} usando a conta ${account_name}`;
      else if (category_name) context = `na categoria ${category_name}`;
      else if (account_name) context = `usando a conta ${account_name}`;

      return `O total gasto ${context} em ${parsedMonth}/${parsedYear} foi de R$ ${total.toFixed(2)}.`;
    } catch (error: any) {
      return `Erro ao consultar gastos: ${error.message}`;
    }
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', text: userMessage }]);
    setIsLoading(true);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      
      // Prepare context string
      const contextStr = `
Você é um assistente financeiro pessoal inteligente, proativo e muito prestativo.
O usuário tem as seguintes contas cadastradas: ${accounts.map(a => a.name).join(', ')}.
O usuário tem as seguintes categorias cadastradas: ${categories.map(c => c.name).join(', ')}.
O usuário tem as seguintes caixinhas cadastradas: ${boxes.map(b => b.name).join(', ')}.
Data atual: ${new Date().toISOString().split('T')[0]}.

Regras importantes:
1. Sempre que o usuário pedir para registrar um gasto, despesa, compra ou receita, use a ferramenta registerTransaction. Tente inferir a categoria e a conta se o usuário não disser, mas se tiver dúvida, pergunte.
2. Sempre que o usuário perguntar sobre gastos passados, relatórios ou totais, use a ferramenta querySpending.
3. Sempre que o usuário pedir para guardar dinheiro, resgatar da caixinha ou transferir para a caixinha, use a ferramenta transferBox.
4. Sempre que o usuário pedir para transferir dinheiro entre contas, use a ferramenta transferAccount.
5. Se o usuário mencionar uma categoria ou conta que não está na lista exata, tente encontrar a mais parecida ignorando acentos e maiúsculas/minúsculas.
6. Seja conciso, amigável e direto ao ponto.
      `;

      const history = messages.map(m => ({
        role: m.role,
        parts: [{ text: m.text }]
      }));

      const chat = ai.chats.create({
        model: 'gemini-3-flash-preview',
        history: history,
        config: {
          systemInstruction: contextStr,
          tools: [{ functionDeclarations: [registerTransactionDeclaration, querySpendingDeclaration, transferBoxDeclaration, transferAccountDeclaration] }]
        }
      });

      const response = await chat.sendMessage({ message: userMessage });

      let modelText = response.text || '';

      if (response.functionCalls && response.functionCalls.length > 0) {
        const call = response.functionCalls[0];
        let functionResult = '';
        
        if (call.name === 'registerTransaction') {
          functionResult = await handleRegisterTransaction(call.args);
        } else if (call.name === 'querySpending') {
          functionResult = await handleQuerySpending(call.args);
        } else if (call.name === 'transferBox') {
          functionResult = await handleTransferBox(call.args);
        } else if (call.name === 'transferAccount') {
          functionResult = await handleTransferAccount(call.args);
        }

        // Send the function result back to the model to get a final natural language response
        const functionResponsePart: any = {
          functionResponse: {
            name: call.name || '',
            response: { result: functionResult }
          }
        };
        if (call.id) {
          functionResponsePart.functionResponse.id = call.id;
        }
        
        const followupResponse = await chat.sendMessage({ 
          message: [functionResponsePart] 
        });
        
        modelText = followupResponse.text || functionResult;
      }

      setMessages(prev => [...prev, { role: 'model', text: modelText }]);
    } catch (error) {
      console.error('Error calling AI:', error);
      setMessages(prev => [...prev, { role: 'model', text: 'Desculpe, ocorreu um erro ao processar sua solicitação.' }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      {/* Floating Button */}
      <button
        onClick={() => setIsOpen(true)}
        className={cn(
          "fixed bottom-6 right-6 w-14 h-14 bg-emerald-500 hover:bg-emerald-600 text-white rounded-full shadow-lg flex items-center justify-center transition-all z-50",
          isOpen && "scale-0 opacity-0"
        )}
      >
        <MessageSquare className="w-6 h-6" />
      </button>

      {/* Chat Window */}
      <div
        className={cn(
          "fixed bottom-6 right-6 w-96 h-[500px] max-h-[80vh] bg-[#111111] border border-zinc-800 rounded-2xl shadow-2xl flex flex-col transition-all duration-300 z-50 origin-bottom-right",
          isOpen ? "scale-100 opacity-100" : "scale-0 opacity-0 pointer-events-none"
        )}
      >
        {/* Header */}
        <div className="p-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/50 rounded-t-2xl">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-emerald-500/20 text-emerald-500 rounded-full flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-white text-sm">Assistente Financeiro</h3>
              <p className="text-xs text-emerald-500">Online</p>
            </div>
          </div>
          <button
            onClick={() => setIsOpen(false)}
            className="text-zinc-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
          {messages.length === 0 && (
            <div className="text-center text-zinc-500 text-sm mt-8">
              <Bot className="w-12 h-12 mx-auto mb-3 opacity-20" />
              <p>Olá! Sou seu assistente financeiro.</p>
              <p>Como posso ajudar você hoje?</p>
            </div>
          )}
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={cn(
                "flex gap-3 max-w-[85%]",
                msg.role === 'user' ? "ml-auto flex-row-reverse" : ""
              )}
            >
              <div className={cn(
                "w-8 h-8 rounded-full flex items-center justify-center shrink-0",
                msg.role === 'user' ? "bg-zinc-800 text-zinc-400" : "bg-emerald-500/20 text-emerald-500"
              )}>
                {msg.role === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>
              <div className={cn(
                "p-3 rounded-2xl text-sm",
                msg.role === 'user' 
                  ? "bg-emerald-500 text-white rounded-tr-none" 
                  : "bg-zinc-800 text-zinc-200 rounded-tl-none"
              )}>
                {msg.text}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className="flex gap-3 max-w-[85%]">
              <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="p-3 rounded-2xl bg-zinc-800 text-zinc-400 rounded-tl-none flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">Pensando...</span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="p-4 border-t border-zinc-800 bg-zinc-900/50 rounded-b-2xl">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Digite sua mensagem..."
              className="flex-1 bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              className="bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 disabled:hover:bg-emerald-500 text-white w-10 h-10 rounded-xl flex items-center justify-center transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
