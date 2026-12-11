import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { 
  Users, 
  CheckCircle2, 
  CreditCard, 
  AlertCircle, 
  ChevronRight, 
  Clock, 
  AlertTriangle,
  TrendingUp,
  BarChart3,
  ShoppingCart,
  Cake,
  MessageSquare,
  Send,
  Copy,
  Sparkles,
  X
} from 'lucide-react';
import { format, startOfWeek, endOfWeek, isWithinInterval, parseISO, setYear } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend,
  ResponsiveContainer,
  Cell
} from 'recharts';
import { useAuth } from '../../contexts/AuthContext';
import { useStudents } from '../../application/hooks/useStudents';
import { usePayments } from '../../application/hooks/usePayments';
import { useExpenses } from '../../application/hooks/useExpenses';
import { useClasses } from '../../application/hooks/useClasses';
import { useProducts } from '../../application/hooks/useProducts';
import { useCheckIn } from '../../application/hooks/useCheckIn';
import { useBelts } from '../../application/hooks/useBelts';
import { usePlans } from '../../application/hooks/usePlans';
import { StatCard } from '../ui/StatCard';
import { GraduationSuggestions } from './GraduationSuggestions';
import { formatCurrency, cn, normalizeBeltName, parseSafeDate, safeFormatDate } from '../../utils/formatters';

interface DashboardViewProps {
  onNavigate: (tab: string) => void;
}

export const DashboardView = ({ onNavigate }: DashboardViewProps) => {
  const { isAdmin, permissions, gymInfo, user } = useAuth();
  const { belts } = useBelts();
  const { plans } = usePlans(true);
  const { students } = useStudents(true, isAdmin || permissions.students, (isAdmin || permissions.students) ? undefined : user?.email);
  const { payments } = usePayments(true, isAdmin || permissions.finance);
  const { expenses } = useExpenses(isAdmin || permissions.finance);
  const { classes } = useClasses(true);
  const { products } = useProducts(true);
  const { checkIns } = useCheckIn(true, isAdmin || permissions.students);
  const [stats, setStats] = useState({
    totalStudents: 0,
    activeStudents: 0,
    activeBJJ: 0,
    activeMuayThai: 0,
    monthlyRevenue: 0,
    monthlyExpenses: 0,
    pendingPayments: 0
  });
  const [weekBirthdays, setWeekBirthdays] = useState<any[]>([]);
  const [monthBirthdays, setMonthBirthdays] = useState<any[]>([]);
  const [birthdayScope, setBirthdayScope] = useState<'week' | 'month'>('week');
  const [lowStockProducts, setLowStockProducts] = useState<any[]>([]);
  const [presenceData, setPresenceData] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'overview' | 'analysis'>('overview');

  // WhatsApp Birthday Group Message Modal state
  const [isGroupWhatsAppModalOpen, setIsGroupWhatsAppModalOpen] = useState(false);
  const [customGroupMessage, setCustomGroupMessage] = useState('');

  const handleOpenGroupWhatsAppModal = (scope: 'week' | 'month' = birthdayScope) => {
    const list = scope === 'week' ? weekBirthdays : monthBirthdays;
    if (!list || list.length === 0) {
      toast.error(scope === 'week' ? 'Nenhum aniversariante registrado esta semana.' : 'Nenhum aniversariante registrado neste mês.');
      return;
    }

    const academyName = gymInfo?.name || 'Nossa Academia';
    const now = new Date();
    const currentMonthName = format(now, 'MMMM', { locale: ptBR });
    const capitalizedMonth = currentMonthName.charAt(0).toUpperCase() + currentMonthName.slice(1);

    let msg = scope === 'week'
      ? `🎉 *ANIVERSARIANTES DA SEMANA - ${academyName.toUpperCase()}* 🎉\n\n`
      : `🎉 *ANIVERSARIANTES DE ${capitalizedMonth.toUpperCase()} - ${academyName.toUpperCase()}* 🎉\n\n`;

    msg += `Desejamos um feliz aniversário aos nossos alunos e atletas que comemoram mais um ano de vida ${scope === 'week' ? 'esta semana' : `neste mês de ${capitalizedMonth}`}! 🥳🎂\n\n`;

    list.forEach((student: any) => {
      try {
        const bdayDate = parseISO(student.birthDate);
        const isToday = format(now, 'MM-dd') === format(bdayDate, 'MM-dd');
        const formattedDate = format(bdayDate, 'dd/MM');
        msg += `🎂 *${student.name}* — ${formattedDate}${isToday ? ' 🎉 *(HOJE!)*' : ''}\n`;
      } catch {
        msg += `🎂 *${student.name}*\n`;
      }
    });

    msg += `\nQue este novo ciclo traga muita saúde, força, alegria e muita evolução nos treinos!\n`;
    msg += `A família ${academyName} parabeniza a todos por mais essa conquista! 🥋🥊🏆\n\nOSS! 👊`;

    setCustomGroupMessage(msg);
    setIsGroupWhatsAppModalOpen(true);
  };

  const getIndividualWhatsAppUrl = (student: any) => {
    const phoneClean = student.phone ? student.phone.replace(/\D/g, '') : '';
    const academyName = gymInfo?.name || 'nossa academia';
    const firstName = student.name ? student.name.split(' ')[0] : 'Aluno';
    
    const text = `Olá ${firstName}! 🎂🎉\n\nToda a equipe da ${academyName} te deseja um feliz aniversário! Muita saúde, paz, conquistas e muita evolução nos treinos! OSS! 🥋🥊`;
    
    if (phoneClean) {
      return `https://api.whatsapp.com/send?phone=${phoneClean}&text=${encodeURIComponent(text)}`;
    } else {
      return `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    }
  };

  useEffect(() => {
    const now = new Date();
    const currentMonth = now.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    
    const revenue = payments
      .filter((p: any) => p.period === currentMonth)
      .reduce((acc: number, curr: any) => {
        const amount = Number(curr.amount);
        return acc + (isNaN(amount) ? 0 : amount);
      }, 0);

    const monthlyExpenses = (expenses || [])
      .filter((e: any) => {
        if (!e.date) return false;
        const eDate = e.date.toDate ? e.date.toDate() : new Date(e.date);
        return eDate.getMonth() === now.getMonth() && eDate.getFullYear() === now.getFullYear();
      })
      .reduce((acc: number, curr: any) => {
        const amount = Number(curr.amount);
        return acc + (isNaN(amount) ? 0 : amount);
      }, 0);
    
    const paidStudentIds = new Set(payments.filter((p: any) => p.period === currentMonth).map((p: any) => p.studentId));
    const nonArchivedStudents = students.filter((s: any) => s.status !== 'Archived');
    const activeStudents = nonArchivedStudents.filter((s: any) => s.status === 'Active');
    
    // Logic for pending considering special cases (Gympass, Totalpass, Projects)
    const pending = activeStudents.filter((s: any) => {
      // If already paid, not pending
      if (paidStudentIds.has(s.id)) return false;
      
      // Check if it's an administrative/special case
      const plan = (plans || []).find(p => p.id === s.planId);
      const planName = (plan?.name || "").toLowerCase();
      const isSpecialCase = 
        planName.includes('gympass') || 
        planName.includes('total pass') || 
        planName.includes('totalpass') || 
        planName.includes('projeto') ||
        !!s.gympassId;
        
      if (isSpecialCase) return false;
      
      return true;
    }).length;

    setStats({
      totalStudents: nonArchivedStudents.length,
      activeStudents: activeStudents.length,
      activeBJJ: activeStudents.filter(s => (s.modalities || ['Jiu-Jitsu']).includes('Jiu-Jitsu')).length,
      activeMuayThai: activeStudents.filter(s => (s.modalities || []).includes('Muay Thai')).length,
      monthlyRevenue: revenue,
      monthlyExpenses: monthlyExpenses,
      pendingPayments: pending
    });

    // Birthdays of the week and month
    const start = startOfWeek(now, { weekStartsOn: 0 });
    const end = endOfWeek(now, { weekStartsOn: 0 });
    const currentMonthNum = now.getMonth() + 1; // 1 to 12

    const validStudentsWithBday = nonArchivedStudents.filter((s: any) => !!s.birthDate);

    // 1. Birthdays of the week
    const weekBdays = validStudentsWithBday.filter((s: any) => {
      try {
        const birthDate = parseSafeDate(s.birthDate);
        if (!birthDate) return false;
        const thisYearBday = setYear(birthDate, now.getFullYear());
        const nextYearBday = setYear(birthDate, now.getFullYear() + 1);
        const lastYearBday = setYear(birthDate, now.getFullYear() - 1);

        return isWithinInterval(thisYearBday, { start, end }) ||
               isWithinInterval(nextYearBday, { start, end }) ||
               isWithinInterval(lastYearBday, { start, end });
      } catch (e) {
        return false;
      }
    }).sort((a, b) => {
      const partsA = typeof a.birthDate === 'string' ? a.birthDate.split('-') : [];
      const partsB = typeof b.birthDate === 'string' ? b.birthDate.split('-') : [];
      const dayA = parseInt(partsA[2] || '0', 10);
      const monthA = parseInt(partsA[1] || '0', 10);
      const dayB = parseInt(partsB[2] || '0', 10);
      const monthB = parseInt(partsB[1] || '0', 10);
      if (monthA !== monthB) return monthA - monthB;
      return dayA - dayB;
    });
    setWeekBirthdays(weekBdays);

    // 2. Birthdays of the entire month
    const monthBdays = validStudentsWithBday.filter((s: any) => {
      try {
        if (!s.birthDate) return false;
        const bDate = parseSafeDate(s.birthDate);
        if (bDate) {
          return (bDate.getMonth() + 1) === currentMonthNum;
        }
        if (typeof s.birthDate === 'string') {
          const parts = s.birthDate.split('-');
          const month = parseInt(parts[1] || '0', 10);
          return month === currentMonthNum;
        }
        return false;
      } catch (e) {
        return false;
      }
    }).sort((a, b) => {
      const partsA = typeof a.birthDate === 'string' ? a.birthDate.split('-') : [];
      const partsB = typeof b.birthDate === 'string' ? b.birthDate.split('-') : [];
      const dayA = parseInt(partsA[2] || '0', 10);
      const dayB = parseInt(partsB[2] || '0', 10);
      return dayA - dayB;
    });
    setMonthBirthdays(monthBdays);

    // Low stock
    const lowStock = (products || []).filter((p: any) => p.stock <= (p.minStock || 5));
    setLowStockProducts(lowStock);

    // Presence Data (Last 7 days)
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - i);
      return format(d, 'yyyy-MM-dd');
    }).reverse();

    const presence = last7Days.map(day => {
      const dayCheckins = checkIns.filter(c => {
        if (!c.time) return false;
        const cDate = parseSafeDate(c.time);
        if (!cDate) return false;
        try {
          return format(cDate, 'yyyy-MM-dd') === day;
        } catch {
          return false;
        }
      });

      const [y, m, dNum] = day.split('-').map(Number);
      const dayObj = new Date(y, m - 1, dNum);

      return {
        day: safeFormatDate(dayObj, format, 'EEE', { locale: ptBR }, day),
        bjj: dayCheckins.filter(c => c.modality === 'Jiu-Jitsu' || !c.modality).length,
        muayThai: dayCheckins.filter(c => c.modality === 'Muay Thai').length,
        count: dayCheckins.length
      };
    });
    setPresenceData(presence);

  }, [students, payments, expenses, products, checkIns]);

  const recentStudents = students.filter((s: any) => s.status !== 'Archived').slice(0, 5);
  const upcomingClasses = classes.slice(0, 5);

  return (
    <div className="space-y-8 animate-in fade-in transition-all duration-700">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1">
          <h1 className="text-3xl font-display font-medium text-zinc-900 dark:text-white tracking-tight">
            {gymInfo?.name || "Dashboard"}
          </h1>
          <p className="text-sm text-zinc-500 font-medium tracking-tight">
            {gymInfo ? `Resumo para a unidade ${gymInfo.name}.` : "Bem-vindo ao DojoSync. Aqui está o resumo da sua academia."}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={() => onNavigate('inventory')}
            className="flex items-center gap-2 px-6 py-2.5 bg-zinc-900 dark:bg-white text-white dark:text-black rounded-xl text-xs font-bold transition-all hover:bg-zinc-800 dark:hover:bg-zinc-100 shadow-md active:scale-95"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>Nova Venda</span>
          </button>
          
          <div className="flex bg-zinc-100 dark:bg-white/5 p-1 rounded-xl">
            <button 
              onClick={() => setActiveTab('overview')}
              className={cn(
                "px-5 py-1.5 rounded-lg text-xs font-bold transition-all",
                activeTab === 'overview' ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm" : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
              )}
            >
              Visão Geral
            </button>
            <button 
              onClick={() => setActiveTab('analysis')}
              className={cn(
                "px-5 py-1.5 rounded-lg text-xs font-bold transition-all",
                activeTab === 'analysis' ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm" : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
              )}
            >
              Análise
            </button>
          </div>
        </div>
      </header>

      {activeTab === 'overview' ? (
        <div className="grid grid-cols-12 gap-6">
          {/* Stats Row */}
          <div className="col-span-12 sm:col-span-6 lg:col-span-3">
            <StatCard title="Total de Alunos" value={stats.totalStudents} icon={Users} color="bg-zinc-900 text-white dark:bg-white dark:text-black" />
          </div>
          <div className="col-span-12 sm:col-span-6 lg:col-span-3">
            <StatCard title="Membros Ativos" value={stats.activeStudents} icon={CheckCircle2} color="bg-emerald-500 text-white" />
          </div>
          {(isAdmin || permissions.finance) && (
            <>
              <div className="col-span-12 sm:col-span-6 lg:col-span-3">
                <StatCard 
                  title="Lucro Mensal (DRE)" 
                  value={formatCurrency(stats.monthlyRevenue - stats.monthlyExpenses)} 
                  icon={CreditCard} 
                  color={stats.monthlyRevenue - stats.monthlyExpenses >= 0 ? "bg-zinc-900 text-white dark:bg-white dark:text-black" : "bg-rose-500 text-white"} 
                />
              </div>
              <div className="col-span-12 sm:col-span-6 lg:col-span-3">
                <StatCard title="Faturas Pendentes" value={stats.pendingPayments} icon={AlertCircle} color="bg-rose-500 text-white" />
              </div>
            </>
          )}

          {/* Main Bento Area */}
          <div className="col-span-12 lg:col-span-8 space-y-6">
            {/* Presence Chart - Recipe 1 Inspired */}
            <div className="premium-card p-6 overflow-hidden">
              <div className="flex items-center justify-between mb-8">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-zinc-50 dark:bg-white/5 rounded-lg">
                    <BarChart3 className="w-4 h-4 text-zinc-900 dark:text-white" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-zinc-900 dark:text-white tracking-tight">Frequência Ativa</h3>
                    <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-widest leading-none">Presenças nos últimos 7 dias</p>
                  </div>
                </div>
                {presenceData.some(d => d.count > 0) && (
                  <div className="flex items-center gap-2 px-2.5 py-1 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 rounded-full text-[10px] font-bold">
                    <TrendingUp className="w-3 h-3" />
                    +12.5% crescimento
                  </div>
                )}
              </div>
              
              {presenceData.some(d => d.count > 0) ? (
                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={presenceData} margin={{ top: 0, right: 0, left: -25, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#71717a" strokeOpacity={0.2} />
                      <XAxis 
                        dataKey="day" 
                        axisLine={false} 
                        tickLine={false} 
                        tick={{ fontSize: 10, fontWeight: 600, fill: '#a1a1aa' }}
                        dy={10}
                      />
                      <YAxis 
                        axisLine={false} 
                        tickLine={false} 
                        tick={{ fontSize: 10, fontWeight: 600, fill: '#a1a1aa' }}
                      />
                      <Tooltip 
                        cursor={{ fill: 'rgba(161, 161, 170, 0.08)' }}
                        contentStyle={{ 
                          borderRadius: '12px', 
                          border: '1px solid rgba(161, 161, 170, 0.2)', 
                          boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.3)',
                          backgroundColor: '#18181b',
                          color: '#f4f4f5',
                          padding: '12px'
                        }}
                        itemStyle={{ fontSize: '11px', fontWeight: 700, color: '#f4f4f5' }}
                        labelStyle={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', marginBottom: '8px', color: '#a1a1aa' }}
                      />
                      <Bar dataKey="bjj" stackId="a" fill="#3b82f6" radius={[0, 0, 0, 0]} name="BJJ" barSize={16} />
                      <Bar dataKey="muayThai" stackId="a" fill="#f43f5e" radius={[4, 4, 0, 0]} name="Muay Thai" barSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-[280px] flex flex-col items-center justify-center text-center p-6 bg-zinc-50/50 dark:bg-white/2 rounded-2xl border border-dashed border-zinc-200 dark:border-white/10">
                  <Clock className="w-10 h-10 text-zinc-200 dark:text-zinc-800 mb-3" />
                  <p className="text-xs text-zinc-400 italic">Nenhum check-in registrado nos últimos 7 dias.</p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="premium-card p-6">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white uppercase tracking-wider">Novos Alunos</h3>
                  <button onClick={() => onNavigate('students')} className="text-xs font-bold text-zinc-400 hover:text-zinc-900 transition-colors uppercase">Ver Todos</button>
                </div>
                <div className="space-y-4">
                  {recentStudents.length > 0 ? (
                    recentStudents.map(student => (
                      <div key={`recent-${student.id}`} className="flex items-center justify-between group cursor-pointer">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-white/5 flex items-center justify-center text-xs font-bold text-zinc-500 group-hover:bg-zinc-900 group-hover:text-white transition-all">
                            {student.name.charAt(0)}
                          </div>
                          <div>
                            <p className="text-sm font-bold text-zinc-900 dark:text-white">{student.name}</p>
                            <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-tight">{normalizeBeltName(student.belt)}</p>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-zinc-300 group-hover:text-zinc-900 group-hover:translate-x-1 transition-all" />
                      </div>
                    ))
                  ) : (
                    <p className="py-8 text-center text-zinc-400 text-xs italic">No members found.</p>
                  )}
                </div>
              </div>

              <div className="premium-card p-6">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white uppercase tracking-wider">Próximas Aulas</h3>
                  <button onClick={() => onNavigate('classes')} className="text-xs font-bold text-zinc-400 hover:text-zinc-900 transition-colors uppercase">Ver Agenda</button>
                </div>
                <div className="space-y-3">
                  {upcomingClasses.length > 0 ? (
                    upcomingClasses.map(cls => (
                      <div key={`dashboard-class-${cls.id}`} className="flex items-center p-3 bg-zinc-50 dark:bg-white/5 rounded-xl border border-zinc-100 dark:border-white/5 group hover:border-zinc-200 transition-all">
                        <div className="w-10 h-10 flex flex-col items-center justify-center bg-white dark:bg-zinc-900 rounded-lg shadow-sm border border-zinc-100 dark:border-white/10 group-hover:scale-105 transition-transform">
                          <Clock className="w-4 h-4 text-zinc-400" />
                        </div>
                        <div className="ml-3">
                          <h4 className="text-xs font-bold text-zinc-900 dark:text-white">{cls.name}</h4>
                          <p className="text-[10px] text-zinc-400 font-medium uppercase tracking-tighter">
                            {cls.dayOfWeek} • {typeof cls.startTime === 'string' ? cls.startTime : safeFormatDate(cls.startTime, format, 'HH:mm', undefined, '')}
                          </p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="py-8 text-center text-zinc-400 text-xs italic">No classes scheduled.</p>
                  )}
                </div>
              </div>
            </div>

            <GraduationSuggestions students={students} checkIns={checkIns} belts={belts} />
          </div>

          {/* Side Info Bento Area */}
          <div className="col-span-12 lg:col-span-4 space-y-6">
            {/* Birthdays Section */}
            <div className="premium-card p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-rose-50 dark:bg-rose-500/10 rounded-lg">
                    <Cake className="w-4 h-4 text-rose-500" />
                  </div>
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white uppercase tracking-wider">Aniversariantes</h3>
                </div>

                {((birthdayScope === 'week' ? weekBirthdays.length : monthBirthdays.length) > 0) && (
                  <button
                    onClick={() => handleOpenGroupWhatsAppModal(birthdayScope)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-sm transition-all hover:scale-[1.02] active:scale-95"
                    title={`Mandar felicitações dos aniversariantes da ${birthdayScope === 'week' ? 'semana' : 'mês'} para o grupo no WhatsApp`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Grupo WhatsApp</span>
                  </button>
                )}
              </div>

              {/* Sub-tabs: Semana vs Mês */}
              <div className="flex items-center gap-1.5 p-1 bg-zinc-100 dark:bg-white/5 rounded-xl mb-4">
                <button
                  type="button"
                  onClick={() => setBirthdayScope('week')}
                  className={cn(
                    "flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5",
                    birthdayScope === 'week'
                      ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs"
                      : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                  )}
                >
                  <span>Esta Semana</span>
                  <span className={cn(
                    "px-1.5 py-0.5 rounded-md text-[10px] font-black",
                    birthdayScope === 'week' ? "bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400" : "bg-zinc-200 dark:bg-white/10 text-zinc-600 dark:text-zinc-400"
                  )}>
                    {weekBirthdays.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setBirthdayScope('month')}
                  className={cn(
                    "flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5",
                    birthdayScope === 'month'
                      ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs"
                      : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                  )}
                >
                  <span className="capitalize">{format(new Date(), 'MMMM', { locale: ptBR })}</span>
                  <span className={cn(
                    "px-1.5 py-0.5 rounded-md text-[10px] font-black",
                    birthdayScope === 'month' ? "bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400" : "bg-zinc-200 dark:bg-white/10 text-zinc-600 dark:text-zinc-400"
                  )}>
                    {monthBirthdays.length}
                  </span>
                </button>
              </div>

              {/* Birthdays List */}
              <div className="space-y-3">
                {(() => {
                  const currentList = birthdayScope === 'week' ? weekBirthdays : monthBirthdays;
                  const now = new Date();
                  const weekStart = startOfWeek(now, { weekStartsOn: 0 });
                  const weekEnd = endOfWeek(now, { weekStartsOn: 0 });

                  if (currentList.length === 0) {
                    return (
                      <div className="text-center py-6 px-4 bg-zinc-50 dark:bg-zinc-800/40 rounded-2xl border border-dashed border-zinc-200 dark:border-white/10 space-y-1">
                        <Cake className="w-6 h-6 text-zinc-300 dark:text-zinc-600 mx-auto" />
                        <p className="text-xs font-medium text-zinc-400">
                          {birthdayScope === 'week' ? 'Nenhum aniversariante esta semana' : 'Nenhum aniversariante neste mês'}
                        </p>
                      </div>
                    );
                  }

                  return currentList.map(student => {
                    const bdayDate = parseSafeDate(student.birthDate);
                    const isToday = bdayDate ? safeFormatDate(now, format, 'MM-dd') === safeFormatDate(bdayDate, format, 'MM-dd') : false;
                    let isThisWeek = false;
                    if (bdayDate) {
                      try {
                        const thisYearBday = setYear(bdayDate, now.getFullYear());
                        isThisWeek = isWithinInterval(thisYearBday, { start: weekStart, end: weekEnd });
                      } catch (e) {
                        isThisWeek = false;
                      }
                    }

                    return (
                      <div key={`birthday-${student.id}`} className={cn(
                        "flex items-center gap-3 p-3 rounded-2xl border transition-all",
                        isToday 
                          ? "bg-rose-50/80 border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/30 shadow-sm" 
                          : isThisWeek && birthdayScope === 'month'
                            ? "bg-amber-50/50 border-amber-200/60 dark:bg-amber-500/5 dark:border-amber-500/20"
                            : "bg-white dark:bg-zinc-900 border-zinc-100 dark:border-white/5"
                      )}>
                        <div className={cn(
                          "w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-xs shrink-0",
                          isToday 
                            ? "bg-rose-500 text-white shadow-md shadow-rose-500/30" 
                            : isThisWeek && birthdayScope === 'month'
                              ? "bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300"
                              : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
                        )}>
                          {student.photoUrl ? (
                            <img src={student.photoUrl} alt={student.name} className="w-full h-full object-cover rounded-2xl" />
                          ) : (
                            student.name?.charAt(0) || '?'
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">{student.name}</p>
                            <p className="text-[10px] font-black text-zinc-400 uppercase shrink-0">
                              {bdayDate ? safeFormatDate(bdayDate, format, "dd/MM", undefined, '--/--') : '--/--'}
                            </p>
                          </div>
                          <p className={cn(
                            "text-[10px] font-bold uppercase tracking-tight",
                            isToday 
                              ? "text-rose-600 dark:text-rose-400" 
                              : isThisWeek
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-zinc-400"
                          )}>
                            {isToday ? "Aniversário Hoje! 🎉" : isThisWeek ? "Esta Semana 🔥" : "Neste Mês"}
                          </p>
                        </div>

                        {/* Individual WhatsApp Congratulation Button */}
                        <a
                          href={getIndividualWhatsAppUrl(student)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl transition-colors shrink-0"
                          title={`Enviar parabéns individual para ${student.name.split(' ')[0]} no WhatsApp`}
                        >
                          <MessageSquare className="w-4 h-4" />
                        </a>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            {/* Low Stock Alerts */}
            {(isAdmin || permissions.inventory) && (
              <div className="premium-card p-6">
                <div className="flex items-center gap-2 mb-6">
                  <div className="p-1.5 bg-amber-50 dark:bg-amber-500/10 rounded-lg">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  </div>
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white uppercase tracking-wider">Alertas de Estoque</h3>
                </div>
                <div className="space-y-3">
                  {lowStockProducts.length > 0 ? (
                    lowStockProducts.map(product => (
                      <div key={`lowstock-${product.id}`} className="flex items-center justify-between p-3 bg-amber-50/30 dark:bg-amber-500/5 rounded-xl border border-amber-100/50 dark:border-amber-500/10">
                        <div>
                          <p className="text-xs font-bold text-zinc-900 dark:text-white">{product.name}</p>
                          <p className="text-[9px] text-zinc-400 uppercase font-bold tracking-tight">{product.category}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-black text-amber-600">{product.stock}</p>
                          <p className="text-[9px] text-zinc-400 font-bold uppercase">Unid</p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-[10px] text-zinc-400 text-center py-4 italic uppercase tracking-widest">Estoque saudável</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-8 animate-in fade-in zoom-in duration-500">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <div className="premium-card p-6 flex items-center gap-4">
              <div className="w-12 h-12 bg-zinc-900 text-white dark:bg-white dark:text-black rounded-xl flex items-center justify-center font-bold text-sm">BJJ</div>
              <div>
                <p className="text-2xl font-display font-medium text-zinc-900 dark:text-white tracking-tight">{stats.activeBJJ}</p>
                <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Alunos Ativos Jiu-Jitsu</p>
              </div>
            </div>
            <div className="premium-card p-6 flex items-center gap-4">
              <div className="w-12 h-12 bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-xl flex items-center justify-center font-bold text-sm">MT</div>
              <div>
                <p className="text-2xl font-display font-medium text-zinc-900 dark:text-white tracking-tight">{stats.activeMuayThai}</p>
                <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Alunos Ativos Muay Thai</p>
              </div>
            </div>
          </div>

          <div className="premium-card p-8">
            <div className="flex items-center justify-between mb-10">
              <div>
                <h3 className="text-xl font-display font-medium text-zinc-900 dark:text-white tracking-tight">Análise de Check-ins</h3>
                <p className="text-xs text-zinc-500 font-medium">Distribuição por modalidade nos últimos 7 dias</p>
              </div>
              <div className="flex items-center gap-6">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-zinc-900 dark:bg-white" />
                  <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Jiu-Jitsu</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-zinc-400" />
                  <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Muay Thai</span>
                </div>
              </div>
            </div>
            
            {presenceData.some(d => d.count > 0) ? (
              <div className="h-[380px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={presenceData}>
                    <CartesianGrid strokeDasharray="5 5" vertical={false} stroke="#71717a" strokeOpacity={0.2} />
                    <XAxis 
                      dataKey="day" 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fontSize: 11, fontWeight: 600, fill: '#a1a1aa' }}
                      dy={10}
                    />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fontWeight: 600, fill: '#a1a1aa' }} />
                    <Tooltip 
                      cursor={{ fill: 'rgba(161, 161, 170, 0.08)' }}
                      contentStyle={{ 
                        borderRadius: '16px', 
                        border: '1px solid rgba(161, 161, 170, 0.2)', 
                        boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.3)',
                        backgroundColor: '#18181b',
                        color: '#f4f4f5'
                      }}
                      itemStyle={{ color: '#f4f4f5', fontWeight: 700 }}
                      labelStyle={{ fontWeight: 800, textTransform: 'uppercase', color: '#a1a1aa', marginBottom: '8px' }}
                    />
                    <Bar dataKey="bjj" stackId="a" fill="#3b82f6" radius={[0, 0, 0, 0]} name="BJJ" barSize={32} />
                    <Bar dataKey="muayThai" stackId="a" fill="#f43f5e" radius={[8, 8, 0, 0]} name="Muay Thai" barSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[300px] flex flex-col items-center justify-center text-center p-12 bg-zinc-50/50 dark:bg-white/2 rounded-3xl border border-dashed border-zinc-200 dark:border-white/10">
                <Clock className="w-12 h-12 text-zinc-200 dark:text-zinc-800 mb-4" />
                <p className="text-zinc-400 italic text-sm">Dados insuficientes para análise de check-ins.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Group WhatsApp Birthday Modal */}
      {isGroupWhatsAppModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 w-full max-w-lg rounded-3xl p-6 shadow-2xl border border-zinc-100 dark:border-white/10 space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-100 dark:border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-2xl flex items-center justify-center font-bold">
                  <Cake className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-zinc-900 dark:text-white tracking-tight">
                    Felicitações no Grupo da Academia
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 font-medium">
                    Envie uma mensagem pronta para o grupo no WhatsApp
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setIsGroupWhatsAppModalOpen(false)}
                className="p-2 hover:bg-zinc-100 dark:hover:bg-white/10 rounded-xl text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-wider text-zinc-400 block">
                Mensagem (Você pode personalizar o texto antes de enviar):
              </label>
              <textarea
                rows={8}
                value={customGroupMessage}
                onChange={(e) => setCustomGroupMessage(e.target.value)}
                className="w-full p-4 bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-white/10 rounded-2xl font-mono text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-emerald-500 resize-none leading-relaxed"
              />
            </div>

            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-800/40 rounded-2xl flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300 font-medium">
              <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Clique em <b>Abrir no WhatsApp</b> para selecionar o grupo da academia e enviar a mensagem!</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(customGroupMessage);
                  toast.success("Mensagem copiada para a área de transferência!");
                }}
                className="flex-1 py-3 px-4 bg-zinc-100 dark:bg-white/10 hover:bg-zinc-200 dark:hover:bg-white/20 text-zinc-700 dark:text-zinc-200 font-bold rounded-2xl text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <Copy className="w-4 h-4" />
                <span>Copiar Texto</span>
              </button>

              <a
                href={`https://api.whatsapp.com/send?text=${encodeURIComponent(customGroupMessage)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setIsGroupWhatsAppModalOpen(false)}
                className="flex-1 py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase italic tracking-wider rounded-2xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all"
              >
                <Send className="w-4 h-4" />
                <span>Abrir no WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
