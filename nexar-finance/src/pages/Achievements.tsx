import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Trophy, Star, Target, Zap, Shield, Crown, Medal, Wallet, PiggyBank, CreditCard, TrendingUp, CalendarCheck } from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { cn } from '../lib/utils';

const ICONS: Record<string, any> = {
  trophy: Trophy,
  star: Star,
  target: Target,
  zap: Zap,
  shield: Shield,
  crown: Crown,
  medal: Medal,
  wallet: Wallet,
  piggybank: PiggyBank,
  creditcard: CreditCard,
  trendingup: TrendingUp,
  calendar: CalendarCheck
};

interface Achievement {
  id: string;
  name: string;
  description: string;
  points: number;
  icon: string;
  unlocked: boolean;
  unlocked_at?: string;
}

const PREDEFINED_ACHIEVEMENTS = [
  { id: 'first_transaction', name: 'Primeiro Passo', description: 'Registre sua primeira transação no sistema.', points: 10, icon: 'zap' },
  { id: 'five_accounts', name: 'Diversificação', description: 'Crie 5 ou mais contas diferentes.', points: 20, icon: 'wallet' },
  { id: 'first_credit_card', name: 'Crédito na Praça', description: 'Adicione seu primeiro cartão de crédito.', points: 15, icon: 'creditcard' },
  { id: 'high_balance', name: 'Poupador', description: 'Acumule um saldo total positivo de R$ 10.000 ou mais.', points: 50, icon: 'piggybank' },
  { id: 'investment_account', name: 'Investidor', description: 'Crie sua primeira conta de investimentos.', points: 30, icon: 'trendingup' },
  { id: 'many_transactions', name: 'Movimentado', description: 'Registre 50 transações no total.', points: 40, icon: 'star' },
  { id: 'first_box', name: 'Planejador', description: 'Crie sua primeira caixinha de reserva.', points: 20, icon: 'target' },
  { id: 'fixed_expense', name: 'Controle Fixo', description: 'Cadastre sua primeira despesa fixa.', points: 15, icon: 'calendar' }
];

export default function Achievements() {
  const { user } = useAuth();
  const [achievements, setAchievements] = useState<Achievement[]>(PREDEFINED_ACHIEVEMENTS.map(a => ({ ...a, unlocked: false })));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (user) {
      checkAchievements();
    }
  }, [user]);

  const checkAchievements = async () => {
    if (!user) return;
    
    try {
      // Fetch user data to check achievements
      const transactionsSnap = await getDocs(collection(db, `users/${user.uid}/transactions`));
      const accountsSnap = await getDocs(collection(db, `users/${user.uid}/accounts`));
      const cardsSnap = await getDocs(collection(db, `users/${user.uid}/credit_cards`));
      const boxesSnap = await getDocs(collection(db, `users/${user.uid}/boxes`));
      const fixedExpensesSnap = await getDocs(collection(db, `users/${user.uid}/fixed_expenses`));

      const numTransactions = transactionsSnap.size;
      const numAccounts = accountsSnap.size;
      const numCards = cardsSnap.size;
      const numBoxes = boxesSnap.size;
      const numFixedExpenses = fixedExpensesSnap.size;
      
      let totalBalance = 0;
      let hasInvestment = false;
      
      accountsSnap.forEach(doc => {
        const data = doc.data();
        if (data.type !== 'vr' && !data.is_vr) {
          totalBalance += data.balance || 0;
        }
        if (data.type === 'investment') hasInvestment = true;
      });

      // Evaluate achievements
      const evaluated = PREDEFINED_ACHIEVEMENTS.map(ach => {
        let unlocked = false;
        
        switch (ach.id) {
          case 'first_transaction': unlocked = numTransactions >= 1; break;
          case 'many_transactions': unlocked = numTransactions >= 50; break;
          case 'five_accounts': unlocked = numAccounts >= 5; break;
          case 'first_credit_card': unlocked = numCards >= 1; break;
          case 'high_balance': unlocked = totalBalance >= 10000; break;
          case 'investment_account': unlocked = hasInvestment; break;
          case 'first_box': unlocked = numBoxes >= 1; break;
          case 'fixed_expense': unlocked = numFixedExpenses >= 1; break;
        }

        return {
          ...ach,
          unlocked,
          unlocked_at: unlocked ? new Date().toISOString() : undefined
        };
      });

      setAchievements(evaluated);
    } catch (error) {
      console.error('Error checking achievements:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div className="animate-pulse text-zinc-400">Carregando...</div>;

  const totalPoints = achievements.filter(a => a.unlocked).reduce((acc, curr) => acc + curr.points, 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Conquistas</h1>
          <p className="text-zinc-400 text-sm mt-1">Acompanhe sua evolução financeira</p>
        </div>
        <div className="bg-[#111111] border border-zinc-800/80 px-6 py-3 rounded-2xl flex items-center gap-3">
          <div className="bg-amber-500/20 p-2 rounded-xl">
            <Trophy className="w-6 h-6 text-amber-500" />
          </div>
          <div>
            <p className="text-xs text-zinc-400 font-medium">Pontuação Total</p>
            <p className="text-xl font-bold text-white">{totalPoints} pts</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {achievements.map(achievement => {
          const IconComponent = ICONS[achievement.icon] || Star;
          
          return (
            <div 
              key={achievement.id} 
              className={cn(
                "border p-6 rounded-2xl flex gap-4 items-start transition-all duration-300",
                achievement.unlocked 
                  ? "bg-[#111111] border-emerald-500/30 hover:border-emerald-500/60 shadow-[0_0_15px_rgba(16,185,129,0.1)]" 
                  : "bg-zinc-900/50 border-zinc-800/50 opacity-60 grayscale"
              )}
            >
              <div className={cn(
                "p-3 rounded-xl shrink-0",
                achievement.unlocked ? "bg-emerald-500/20" : "bg-zinc-800"
              )}>
                <IconComponent className={cn(
                  "w-8 h-8",
                  achievement.unlocked ? "text-emerald-500" : "text-zinc-500"
                )} />
              </div>
              <div>
                <h3 className={cn(
                  "font-bold",
                  achievement.unlocked ? "text-white" : "text-zinc-400"
                )}>{achievement.name}</h3>
                <p className="text-sm text-zinc-500 mt-1 mb-3 leading-relaxed">
                  {achievement.description}
                </p>
                <div className="flex items-center gap-3 text-xs">
                  <span className={cn(
                    "px-2 py-1 rounded font-medium",
                    achievement.unlocked ? "bg-emerald-500/20 text-emerald-400" : "bg-zinc-800 text-zinc-500"
                  )}>
                    +{achievement.points} pts
                  </span>
                  {achievement.unlocked && achievement.unlocked_at && (
                    <span className="text-emerald-500/70 font-medium">
                      Desbloqueado!
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
