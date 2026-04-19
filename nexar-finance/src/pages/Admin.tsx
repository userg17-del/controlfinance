import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { ShieldAlert, Users, ReceiptText, Wallet, Trash2, Shield, Key, X } from 'lucide-react';
import { collection, getDocs, doc, deleteDoc, updateDoc, collectionGroup } from 'firebase/firestore';
import { db } from '../firebase';

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  avatar?: string;
}

export default function Admin() {
  const { token, user: currentUser } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', role: '' });

  const handleEditClick = (user: User) => {
    setEditingUser(user);
    setEditForm({ name: user.name, email: user.email, role: user.role });
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setIsSaving(true);
    try {
      await updateDoc(doc(db, 'users', editingUser.id), editForm);
      setUsers(users.map(u => u.id === editingUser.id ? { ...u, ...editForm } : u));
      setEditingUser(null);
    } catch (error) {
      console.error('Error updating user:', error);
      alert('Erro ao atualizar usuário');
    } finally {
      setIsSaving(false);
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const usersSnap = await getDocs(collection(db, 'users'));
        const transactionsSnap = await getDocs(collectionGroup(db, 'transactions'));
        const accountsSnap = await getDocs(collectionGroup(db, 'accounts'));

        const usersData = usersSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as User));
        
        let totalIncome = 0;
        let totalExpense = 0;
        transactionsSnap.forEach(doc => {
          const t = doc.data();
          if (t.type === 'income') totalIncome += t.amount;
          if (t.type === 'expense') totalExpense += t.amount;
        });

        let totalBalance = 0;
        accountsSnap.forEach(doc => {
          const data = doc.data();
          if (data.type !== 'vr' && !data.is_vr) {
            totalBalance += data.balance || 0;
          }
        });

        setStats({
          totalUsers: usersSnap.size,
          totalTransactions: transactionsSnap.size,
          totalIncome,
          totalExpense,
          totalBalance
        });
        setUsers(usersData);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setIsLoading(false);
      }
    };

    if (currentUser?.role === 'admin') {
      fetchData();
    } else {
      setError('Acesso negado: Administrador necessário');
      setIsLoading(false);
    }
  }, [currentUser]);

  const handleDeleteUser = async (id: string) => {
    if (!confirm('Tem certeza que deseja excluir este usuário? Os dados de autenticação não serão apagados, apenas o perfil.')) return;

    try {
      await deleteDoc(doc(db, 'users', id));
      setUsers(users.filter(u => u.id !== id));
      setStats((prev: any) => ({ ...prev, totalUsers: prev.totalUsers - 1 }));
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleToggleRole = async (user: User) => {
    const newRole = user.role === 'admin' ? 'user' : 'admin';
    if (!confirm(`Deseja alterar a função de ${user.name} para ${newRole === 'admin' ? 'Administrador' : 'Usuário'}?`)) return;

    try {
      await updateDoc(doc(db, 'users', user.id), { role: newRole });
      setUsers(users.map(u => u.id === user.id ? { ...u, role: newRole } : u));
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    alert('A alteração de senha de outros usuários não é suportada diretamente pelo cliente por motivos de segurança.');
    setIsPasswordModalOpen(false);
    setNewPassword('');
    setSelectedUser(null);
  };

  if (isLoading) return <div className="p-8 text-zinc-400">Carregando painel administrativo...</div>;
  if (error) return (
    <div className="max-w-md mx-auto mt-20 text-center space-y-4">
      <ShieldAlert className="w-16 h-16 text-red-500 mx-auto" />
      <h1 className="text-2xl font-bold text-white">Acesso Restrito</h1>
      <p className="text-zinc-400">{error}</p>
    </div>
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center gap-3">
        <ShieldAlert className="w-8 h-8 text-emerald-500" />
        <h1 className="text-2xl font-bold text-white">Painel Administrativo</h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <div className="flex items-center justify-between mb-4">
            <Users className="w-6 h-6 text-blue-500" />
            <span className="text-xs font-bold text-zinc-500 uppercase tracking-wider">Usuários</span>
          </div>
          <p className="text-4xl font-bold text-white">{stats.totalUsers}</p>
          <p className="text-sm text-zinc-500 mt-2">Total de contas criadas</p>
        </div>

        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <div className="flex items-center justify-between mb-4">
            <ReceiptText className="w-6 h-6 text-emerald-500" />
            <span className="text-xs font-bold text-zinc-500 uppercase tracking-wider">Transações</span>
          </div>
          <p className="text-4xl font-bold text-white">{stats.totalTransactions}</p>
          <p className="text-sm text-zinc-500 mt-2">Volume total de registros</p>
        </div>

        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
          <div className="flex items-center justify-between mb-4">
            <Wallet className="w-6 h-6 text-purple-500" />
            <span className="text-xs font-bold text-zinc-500 uppercase tracking-wider">Contas</span>
          </div>
          <p className="text-4xl font-bold text-white">{stats.totalAccounts}</p>
          <p className="text-sm text-zinc-500 mt-2">Bancárias e carteiras</p>
        </div>
      </div>

      <div className="bg-[#111111] border border-zinc-800/80 rounded-2xl overflow-hidden">
        <div className="p-6 border-b border-zinc-800/80">
          <h3 className="text-lg font-bold text-white">Gerenciamento de Usuários</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800/80 bg-zinc-900/50">
                <th className="p-4 text-sm font-medium text-zinc-400">Usuário</th>
                <th className="p-4 text-sm font-medium text-zinc-400">E-mail</th>
                <th className="p-4 text-sm font-medium text-zinc-400">Função</th>
                <th className="p-4 text-sm font-medium text-zinc-400 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id} className="border-b border-zinc-800/80 hover:bg-zinc-900/30">
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-bold text-white overflow-hidden">
                        {u.avatar ? (
                          <img src={u.avatar} alt={u.name} className="w-full h-full object-cover" />
                        ) : (
                          u.name.charAt(0).toUpperCase()
                        )}
                      </div>
                      <span className="text-white font-medium">{u.name}</span>
                    </div>
                  </td>
                  <td className="p-4 text-zinc-400">{u.email}</td>
                  <td className="p-4">
                    <button 
                      onClick={() => u.id !== currentUser?.id && handleToggleRole(u)}
                      disabled={u.id === currentUser?.id}
                      className={`px-2 py-1 rounded-full text-xs font-medium transition-colors ${u.role === 'admin' ? 'bg-purple-500/10 text-purple-500 hover:bg-purple-500/20' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'}`}
                    >
                      {u.role === 'admin' ? 'Administrador' : 'Usuário'}
                    </button>
                  </td>
                  <td className="p-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button 
                        onClick={() => handleEditClick(u)}
                        className="p-2 text-zinc-500 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors"
                        title="Editar Usuário"
                      >
                        <Shield className="w-5 h-5" />
                      </button>
                      <button 
                        onClick={() => { setSelectedUser(u); setIsPasswordModalOpen(true); }}
                        className="p-2 text-zinc-500 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors"
                        title="Redefinir Senha"
                      >
                        <Key className="w-5 h-5" />
                      </button>
                      {u.id !== currentUser?.id && (
                        <button 
                          onClick={() => handleDeleteUser(u.id)}
                          className="p-2 text-zinc-500 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors"
                          title="Excluir Usuário"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Password Reset Modal */}
      {isPasswordModalOpen && selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-[#111111] border border-zinc-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-6 border-b border-zinc-800 flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Redefinir Senha</h3>
              <button onClick={() => setIsPasswordModalOpen(false)} className="text-zinc-500 hover:text-white">
                <X className="w-6 h-6" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="p-6 space-y-4">
              <p className="text-sm text-zinc-400">
                Defina uma nova senha para o usuário <span className="text-white font-medium">{selectedUser.name}</span>.
              </p>
              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Nova Senha</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                  placeholder="Mínimo 6 caracteres"
                  required
                  autoFocus
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button 
                  type="button" 
                  onClick={() => setIsPasswordModalOpen(false)}
                  className="flex-1 px-4 py-2 rounded-xl border border-zinc-800 text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  disabled={isSaving || newPassword.length < 6}
                  className="flex-1 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSaving ? 'Salvando...' : 'Salvar Senha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-[#111111] border border-zinc-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-6 border-b border-zinc-800 flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Editar Usuário</h3>
              <button onClick={() => setEditingUser(null)} className="text-zinc-500 hover:text-white">
                <X className="w-6 h-6" />
              </button>
            </div>
            <form onSubmit={handleUpdateUser} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Nome</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">E-mail</label>
                <input
                  type="email"
                  required
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Função</label>
                <select
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="user">Usuário</option>
                  <option value="admin">Administrador</option>
                </select>
              </div>
              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="flex-1 px-4 py-2 rounded-xl border border-zinc-800 text-zinc-400 hover:bg-zinc-800 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white px-4 py-2 rounded-xl font-medium transition-colors"
                >
                  {isSaving ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
