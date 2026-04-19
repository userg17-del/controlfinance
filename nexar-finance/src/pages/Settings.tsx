import { Bell, Moon, Sun, Monitor, Globe, Shield, Check, Palette } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useState } from 'react';

const COLORS = [
  { name: 'Esmeralda', hex: '#10b981' },
  { name: 'Azul', hex: '#3b82f6' },
  { name: 'Violeta', hex: '#8b5cf6' },
  { name: 'Rosa', hex: '#ec4899' },
  { name: 'Âmbar', hex: '#f59e0b' },
  { name: 'Vermelho', hex: '#ef4444' },
];

export default function Settings() {
  const { user, updateUser, token } = useAuth();
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);

  const handleThemeChange = async (theme: string) => {
    if (user?.theme === theme) return;
    await savePreferences(theme, user?.primary_color || '#10b981');
  };

  const handleColorChange = async (color: string) => {
    if (user?.primary_color === color) return;
    await savePreferences(user?.theme || 'dark', color);
  };

  const savePreferences = async (theme: string, primary_color: string) => {
    setIsSaving(true);
    setMessage(null);
    try {
      await updateUser({ theme, primary_color });
      setMessage({ type: 'success', text: 'Preferências salvas com sucesso!' });
      setTimeout(() => setMessage(null), 3000);
    } catch (error) {
      setMessage({ type: 'error', text: 'Ocorreu um erro ao salvar as preferências.' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold text-white">Configurações e Personalização</h1>
      
      {message && (
        <div className={`p-4 rounded-xl border ${message.type === 'success' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-500' : 'bg-red-500/10 border-red-500/20 text-red-500'}`}>
          {message.text}
        </div>
      )}

      <div className="bg-[#111111] border border-zinc-800/80 rounded-2xl overflow-hidden">
        <div className="p-6 space-y-8">
          
          {/* Theme Settings */}
          <section>
            <h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Monitor className="w-4 h-4" />
              Aparência
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <button 
                onClick={() => handleThemeChange('dark')}
                disabled={isSaving}
                className={`flex flex-col items-center justify-center gap-3 p-4 rounded-xl border-2 transition-colors ${user?.theme !== 'light' ? 'border-emerald-500 bg-zinc-900/50 text-white' : 'border-zinc-800/80 bg-zinc-900/50 text-zinc-400 hover:text-white hover:border-zinc-700'}`}
              >
                <Moon className="w-6 h-6" />
                <span className="font-medium">Modo Escuro</span>
              </button>
              <button 
                onClick={() => handleThemeChange('light')}
                disabled={isSaving}
                className={`flex flex-col items-center justify-center gap-3 p-4 rounded-xl border-2 transition-colors ${user?.theme === 'light' ? 'border-emerald-500 bg-zinc-900/50 text-white' : 'border-zinc-800/80 bg-zinc-900/50 text-zinc-400 hover:text-white hover:border-zinc-700'}`}
              >
                <Sun className="w-6 h-6" />
                <span className="font-medium">Modo Claro</span>
              </button>
            </div>
          </section>

          {/* Color Settings */}
          <section>
            <h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Palette className="w-4 h-4" />
              Cor de Destaque
            </h3>
            <div className="flex flex-wrap gap-4">
              {COLORS.map((color) => (
                <button
                  key={color.hex}
                  onClick={() => handleColorChange(color.hex)}
                  disabled={isSaving}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-transform hover:scale-110 ${user?.primary_color === color.hex ? 'ring-2 ring-offset-2 ring-offset-[#111111] ring-white' : ''}`}
                  style={{ backgroundColor: color.hex }}
                  title={color.name}
                >
                  {user?.primary_color === color.hex && <Check className="w-6 h-6 text-white" />}
                </button>
              ))}
            </div>
          </section>

          {/* Notifications */}
          <section>
            <h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Bell className="w-4 h-4" />
              Notificações
            </h3>
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                <div>
                  <p className="text-white font-medium">Lembretes de Vencimento</p>
                  <p className="text-sm text-zinc-500">Receba alertas sobre contas a pagar</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" defaultChecked />
                  <div className="w-11 h-6 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>
              <div className="flex items-center justify-between bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                <div>
                  <p className="text-white font-medium">Resumo Semanal</p>
                  <p className="text-sm text-zinc-500">Receba um e-mail com o resumo da semana</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" />
                  <div className="w-11 h-6 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>
            </div>
          </section>

          {/* Preferences */}
          <section>
            <h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Globe className="w-4 h-4" />
              Preferências Regionais
            </h3>
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Moeda Principal</label>
                  <select className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500">
                    <option value="BRL">Real (BRL)</option>
                    <option value="USD">Dólar (USD)</option>
                    <option value="EUR">Euro (EUR)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Fuso Horário</label>
                  <select className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500">
                    <option value="America/Sao_Paulo">Brasília (GMT-3)</option>
                    <option value="America/Manaus">Manaus (GMT-4)</option>
                  </select>
                </div>
              </div>
            </div>
          </section>

          {/* Privacy */}
          <section>
            <h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Shield className="w-4 h-4" />
              Privacidade
            </h3>
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                <div>
                  <p className="text-white font-medium">Modo Privacidade Padrão</p>
                  <p className="text-sm text-zinc-500">Ocultar valores ao abrir o aplicativo</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" />
                  <div className="w-11 h-6 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>
            </div>
          </section>

        </div>
      </div>
    </div>
  );
}
