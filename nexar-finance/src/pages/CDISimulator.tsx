import { useState } from 'react';
import { Calculator, Eye, EyeOff } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useAuth } from '../context/AuthContext';

export default function CDISimulator() {
  const { showValues, setShowValues } = useAuth();
  const [initialAmount, setInitialAmount] = useState(1000);
  const [monthlyContribution, setMonthlyContribution] = useState(500);
  const [months, setMonths] = useState(12);
  const [cdiRate, setCdiRate] = useState(100); // 100% CDI
  const [selicRate, setSelicRate] = useState(10.5); // Current Selic approx

  // Calculate projection
  const monthlyRate = ((selicRate * (cdiRate / 100)) / 100) / 12;
  
  const data = [];
  let currentTotal = initialAmount;
  let totalInvested = initialAmount;

  for (let i = 0; i <= months; i++) {
    if (i > 0) {
      currentTotal = currentTotal * (1 + monthlyRate) + monthlyContribution;
      totalInvested += monthlyContribution;
    }
    data.push({
      month: i,
      total: Math.round(currentTotal),
      invested: Math.round(totalInvested)
    });
  }

  const formatCurrency = (value: number) => {
    if (!showValues) return 'R$ •••••';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-500">
            <Calculator className="w-5 h-5" />
          </div>
          <h1 className="text-2xl font-bold text-white">Simulador de Rendimentos (CDI)</h1>
        </div>
        <button 
          onClick={() => setShowValues(!showValues)}
          className="text-zinc-400 hover:text-white transition-colors"
        >
          {showValues ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl space-y-6">
          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-2">Valor Inicial (R$)</label>
            <input
              type="number"
              value={initialAmount}
              onChange={(e) => setInitialAmount(Number(e.target.value))}
              className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500/50"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-2">Aporte Mensal (R$)</label>
            <input
              type="number"
              value={monthlyContribution}
              onChange={(e) => setMonthlyContribution(Number(e.target.value))}
              className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500/50"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-2">Tempo (Meses)</label>
            <input
              type="number"
              value={months}
              onChange={(e) => setMonths(Number(e.target.value))}
              className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500/50"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-2">% do CDI</label>
            <input
              type="number"
              value={cdiRate}
              onChange={(e) => setCdiRate(Number(e.target.value))}
              className="w-full bg-[#0a0a0a] border border-zinc-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-emerald-500/50"
            />
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
              <p className="text-sm text-zinc-400 mb-1">Valor Total Final</p>
              <p className="text-2xl font-bold text-emerald-500">{formatCurrency(data[data.length - 1].total)}</p>
            </div>
            <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
              <p className="text-sm text-zinc-400 mb-1">Total Investido</p>
              <p className="text-2xl font-bold text-white">{formatCurrency(data[data.length - 1].invested)}</p>
            </div>
            <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
              <p className="text-sm text-zinc-400 mb-1">Rendimento Bruto</p>
              <p className="text-2xl font-bold text-blue-500">
                {formatCurrency(data[data.length - 1].total - data[data.length - 1].invested)}
              </p>
            </div>
          </div>

          <div className="bg-[#111111] border border-zinc-800/80 p-6 rounded-2xl">
            <h3 className="text-sm font-medium text-white mb-6">Evolução do Patrimônio</h3>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                <LineChart data={data} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="month" stroke="#71717a" fontSize={12} tickFormatter={(v) => `${v}m`} />
                  <YAxis stroke="#71717a" fontSize={12} tickFormatter={(v) => `R$ ${v}`} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px' }}
                    formatter={(value: number, name: string) => [formatCurrency(value), name === 'total' ? 'Total' : 'Investido']}
                    labelFormatter={(label) => `Mês ${label}`}
                  />
                  <Line type="monotone" dataKey="total" stroke="#10b981" strokeWidth={3} dot={false} />
                  <Line type="monotone" dataKey="invested" stroke="#3f3f46" strokeWidth={2} dot={false} strokeDasharray="5 5" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
