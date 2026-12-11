import React, { useState, useMemo, useRef, useEffect } from 'react';
import { format } from 'date-fns';
import { Timestamp } from 'firebase/firestore';
import { 
  ClipboardCheck, 
  Calendar, 
  Filter, 
  Search, 
  Printer, 
  Check, 
  X, 
  Plus, 
  DollarSign, 
  User, 
  ChevronDown, 
  Download, 
  Sparkles, 
  Layers, 
  Tag, 
  CheckCircle2, 
  AlertCircle,
  CreditCard,
  Edit3,
  HelpCircle,
  Trash2
} from 'lucide-react';
import { useStudents } from '../../application/hooks/useStudents';
import { useCheckIn } from '../../application/hooks/useCheckIn';
import { usePayments } from '../../application/hooks/usePayments';
import { useBelts } from '../../application/hooks/useBelts';
import { useAttendanceCategories, INITIAL_ATTENDANCE_CATEGORIES } from '../../application/hooks/useAttendanceCategories';
import { useAuth } from '../../contexts/AuthContext';
import { Student } from '../../core/entities/Student';
import { OfflineStorageService } from '../../services/offlineStorageService';
import { OfflineStatusBanner } from '../ui/OfflineStatusBanner';
import { cn } from '../../utils/formatters';
import toast from 'react-hot-toast';

const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const MONTH_SHORT = [
  'JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'
];

const DEFAULT_CATEGORIES = [
  'Alunos Kids / Sub - Faixa Branca à Verde & Preta',
  'Infantil / Kids',
  'Juvenil',
  'Adulto & Máster',
  'Feminino',
  'Competição'
];

export const ListaChamadaView: React.FC = () => {
  const { user, isAdmin, permissions } = useAuth();
  const { students, loading: loadingStudents, updateStudent } = useStudents(true, true);
  const { checkIns, saveCheckIn, deleteCheckIn } = useCheckIn(true, true);
  const { payments, processMensalidade, updatePayment, deletePayment } = usePayments(true, true);
  const { belts } = useBelts();
  const { categories: attendanceCategories, saveCategory, deleteCategory } = useAttendanceCategories();

  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedCategory, setSelectedCategory] = useState<string>('TODAS');
  const [selectedBelt, setSelectedBelt] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [printMode, setPrintMode] = useState<boolean>(false);
  const [groupByCategory, setGroupByCategory] = useState<boolean>(true);

  // Category management modal states
  const [isManageCategoriesOpen, setIsManageCategoriesOpen] = useState<boolean>(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState<string>('');
  const [newCategoryNameInput, setNewCategoryNameInput] = useState<string>('');

  // Quick payment modal state
  const [paymentModalStudent, setPaymentModalStudent] = useState<Student | null>(null);
  const [paymentModalMonthIndex, setPaymentModalMonthIndex] = useState<number | null>(null);
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>('Pix');
  const [paymentDate, setPaymentDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [editingPayment, setEditingPayment] = useState<any | null>(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState<boolean>(false);

  // Quick category assignment modal state
  const [categoryModalStudent, setCategoryModalStudent] = useState<Student | null>(null);
  const [customCategoryInput, setCustomCategoryInput] = useState<string>('');

  // Local student category override mapping (for instant reactive updates before/during persist)
  const [studentCategories, setStudentCategories] = useState<Record<string, string>>({});

  // Dual Scrollbar refs and scroll synchronization state
  const topScrollRef = useRef<HTMLDivElement>(null);
  const bottomScrollRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const [tableScrollWidth, setTableScrollWidth] = useState<number>(0);

  const handleTopScroll = () => {
    if (topScrollRef.current && bottomScrollRef.current) {
      if (Math.abs(bottomScrollRef.current.scrollLeft - topScrollRef.current.scrollLeft) > 1) {
        bottomScrollRef.current.scrollLeft = topScrollRef.current.scrollLeft;
      }
    }
  };

  const handleBottomScroll = () => {
    if (topScrollRef.current && bottomScrollRef.current) {
      if (Math.abs(topScrollRef.current.scrollLeft - bottomScrollRef.current.scrollLeft) > 1) {
        topScrollRef.current.scrollLeft = bottomScrollRef.current.scrollLeft;
      }
    }
  };

  // Sync and measure table width on render or resize
  useEffect(() => {
    const updateWidth = () => {
      if (tableRef.current) {
        setTableScrollWidth(tableRef.current.scrollWidth);
      }
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    if (tableRef.current) observer.observe(tableRef.current);
    if (bottomScrollRef.current) observer.observe(bottomScrollRef.current);

    return () => observer.disconnect();
  }, [students, selectedMonth, selectedYear, selectedCategory, selectedBelt, searchTerm, printMode]);

  // Get total days in selected month and year
  const daysInMonth = useMemo(() => {
    return new Date(selectedYear, selectedMonth + 1, 0).getDate();
  }, [selectedMonth, selectedYear]);

  // Array of day numbers 1..daysInMonth
  const daysArray = useMemo(() => {
    return Array.from({ length: daysInMonth }, (_, i) => i + 1);
  }, [daysInMonth]);

  // Available categories list
  const availableCategories = useMemo(() => {
    const list: string[] = [];
    attendanceCategories.forEach(c => {
      if (c.name && !list.includes(c.name)) list.push(c.name);
    });
    students.forEach(s => {
      const cat = studentCategories[s.id] || s.category;
      if (cat && cat.trim() && !list.includes(cat.trim())) {
        list.push(cat.trim());
      }
    });
    return list;
  }, [attendanceCategories, students, studentCategories]);

  // Map student attendance for the selected month and year
  // Key format: `${studentId}_${day}` -> checkIn object
  const attendanceMap = useMemo(() => {
    const map = new Map<string, any>();
    checkIns.forEach(c => {
      let cDate: Date | null = null;
      if (c.time?.toDate) {
        cDate = c.time.toDate();
      } else if (c.time?.seconds) {
        cDate = new Date(c.time.seconds * 1000);
      } else if (typeof c.time === 'string' || typeof c.time === 'number') {
        cDate = new Date(c.time);
      }

      if (cDate && cDate.getMonth() === selectedMonth && cDate.getFullYear() === selectedYear) {
        const day = cDate.getDate();
        map.set(`${c.studentId}_${day}`, c);
      }
    });
    return map;
  }, [checkIns, selectedMonth, selectedYear]);

  // Map payments for students across 12 months for the selected year
  // Key format: `${studentId}_${monthIndex}` -> Payment details object
  const paymentsMap = useMemo(() => {
    const map = new Map<string, { status: 'Paid' | 'Pending' | 'Gympass' | 'Totalpass'; dateStr?: string; method?: string; payment?: any }>();
    payments.forEach(p => {
      let pDate: Date | null = null;
      if (p.date?.toDate) pDate = p.date.toDate();
      else if (p.date?.seconds) pDate = new Date(p.date.seconds * 1000);
      else if (typeof p.date === 'string' || typeof p.date === 'number') pDate = new Date(p.date);

      if (pDate && !isNaN(pDate.getTime()) && pDate.getFullYear() === selectedYear) {
        const monthIndex = pDate.getMonth();
        const existing = map.get(`${p.studentId}_${monthIndex}`);
        
        const statusLower = (p.status || '').toLowerCase();
        const isPaidStatus = ['paid', 'pago', 'confirmado', 'concluido', 'concluído', 'ok', 'gympass', 'totalpass'].includes(statusLower);
        const isGP = p.method?.toLowerCase().includes('gympass') || p.notes?.toLowerCase().includes('gympass') || statusLower === 'gympass';
        const isTP = p.method?.toLowerCase().includes('totalpass') || p.notes?.toLowerCase().includes('totalpass') || statusLower === 'totalpass';

        if (!existing || isPaidStatus) {
          let dayFormatted = `${pDate.getDate().toString().padStart(2, '0')}/${(pDate.getMonth() + 1).toString().padStart(2, '0')}`;
          if (isGP) dayFormatted = 'GP';
          else if (isTP) dayFormatted = 'TP';

          map.set(`${p.studentId}_${monthIndex}`, {
            status: isPaidStatus ? (isGP ? 'Gympass' : isTP ? 'Totalpass' : 'Paid') : 'Pending',
            dateStr: dayFormatted,
            method: p.method,
            payment: p
          });
        }
      }
    });
    return map;
  }, [payments, selectedYear]);

  // Helper function to check if student is paid ("em dia") for a specific month
  const getStudentMonthPaymentStatus = (student: Student, mIdx: number) => {
    // 1. Check explicit payment record in paymentsMap
    const pData = paymentsMap.get(`${student.id}_${mIdx}`);
    if (pData && (pData.status === 'Paid' || pData.status === 'Gympass' || pData.status === 'Totalpass')) {
      return { isPaid: true, dateStr: pData.dateStr || 'OK', pData, payment: pData.payment };
    }

    // 2. Check special plans (Gympass, Total Pass, Projeto)
    const planName = ((student as any).planName || (student as any).plan || '').toLowerCase();
    const isSpecialCase = 
      planName.includes('gympass') || 
      planName.includes('total pass') || 
      planName.includes('totalpass') || 
      planName.includes('projeto') ||
      !!(student as any).gympassId;

    if (isSpecialCase) {
      const code = (planName.includes('totalpass') || planName.includes('total pass')) ? 'TP' : 'GP';
      return { isPaid: true, dateStr: code, pData: { status: code === 'TP' ? 'Totalpass' : 'Gympass', dateStr: code } };
    }

    // 3. Check student.lastPaymentDate
    let lastDate: Date | null = null;
    if (student.lastPaymentDate?.toDate) lastDate = student.lastPaymentDate.toDate();
    else if (student.lastPaymentDate?.seconds) lastDate = new Date(student.lastPaymentDate.seconds * 1000);
    else if (student.lastPaymentDate instanceof Date) lastDate = student.lastPaymentDate;
    else if (student.lastPaymentDate) lastDate = new Date(student.lastPaymentDate);

    if (lastDate && !isNaN(lastDate.getTime())) {
      if (lastDate.getFullYear() === selectedYear && lastDate.getMonth() === mIdx) {
        const dayFormatted = `${lastDate.getDate().toString().padStart(2, '0')}/${(lastDate.getMonth() + 1).toString().padStart(2, '0')}`;
        return { isPaid: true, dateStr: dayFormatted, pData: { status: 'Paid', dateStr: dayFormatted } };
      }
    }

    // 4. Check student.nextPaymentDate
    let nextDate: Date | null = null;
    if (student.nextPaymentDate?.toDate) nextDate = student.nextPaymentDate.toDate();
    else if (student.nextPaymentDate?.seconds) nextDate = new Date(student.nextPaymentDate.seconds * 1000);
    else if (student.nextPaymentDate instanceof Date) nextDate = student.nextPaymentDate;
    else if (student.nextPaymentDate) nextDate = new Date(student.nextPaymentDate);

    if (nextDate && !isNaN(nextDate.getTime())) {
      const nextYear = nextDate.getFullYear();
      const nextMonth = nextDate.getMonth();

      // If nextPaymentDate is in a month/year AFTER selectedYear/mIdx, this month was ALREADY paid!
      if (nextYear > selectedYear || (nextYear === selectedYear && nextMonth > mIdx)) {
        return { isPaid: true, dateStr: 'OK', pData: { status: 'Paid', dateStr: 'OK' } };
      }

      // If nextPaymentDate is in the SAME month and year as selectedYear/mIdx
      if (nextYear === selectedYear && nextMonth === mIdx) {
        const todayStartOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const nextDateStartOfDay = new Date(nextYear, nextMonth, nextDate.getDate());
        
        if (nextDateStartOfDay >= todayStartOfDay) {
          const dayFormatted = `${nextDate.getDate().toString().padStart(2, '0')}/${(nextDate.getMonth() + 1).toString().padStart(2, '0')}`;
          return { isPaid: true, dateStr: dayFormatted, pData: { status: 'Paid', dateStr: dayFormatted } };
        }
      }
    }

    // Default: Pending / Not paid
    return { isPaid: false, dateStr: pData?.dateStr || 'P', pData };
  };

  // Helper to determine category for a student
  const getStudentCategory = (student: Student): string => {
    if (studentCategories[student.id]) return studentCategories[student.id];

    // Configured categories list from attendanceCategories hook
    const configuredCats = attendanceCategories.map(c => c.name.trim()).filter(Boolean);

    if (student.category && student.category.trim()) {
      const studentCat = student.category.trim();

      // Direct match
      if (configuredCats.includes(studentCat)) return studentCat;

      // Case-insensitive match
      const ciMatch = configuredCats.find(c => c.toLowerCase() === studentCat.toLowerCase());
      if (ciMatch) return ciMatch;

      // Smart mapping for generic student categories ("Adulto", "Infantil", "Juvenil", "Kids", "Master")
      const normCat = studentCat.toLowerCase();
      const belt = (student.belt || student.beltName || '').toLowerCase();

      if (normCat === 'adulto' || normCat === 'master') {
        if (belt.includes('roxa') || belt.includes('marrom') || belt.includes('preta') || belt.includes('colorida')) {
          if (configuredCats.includes('Mistos Adultos - Faixa coloridas')) return 'Mistos Adultos - Faixa coloridas';
        }
        if (configuredCats.includes('Adultos - Faixa Branca e Azul')) return 'Adultos - Faixa Branca e Azul';
        if (configuredCats.includes('Mistos Adultos - Faixa coloridas')) return 'Mistos Adultos - Faixa coloridas';
        if (configuredCats.includes('Adulto')) return 'Adulto';
      } else if (normCat === 'infantil' || normCat === 'kids') {
        if (configuredCats.includes('Kids e Teem - Branca a Verde e Projeto')) return 'Kids e Teem - Branca a Verde e Projeto';
        if (configuredCats.includes('Infantil')) return 'Infantil';
        if (configuredCats.includes('Kids')) return 'Kids';
      } else if (normCat === 'juvenil') {
        if (configuredCats.includes('Kids e Teem - Branca a Verde e Projeto')) return 'Kids e Teem - Branca a Verde e Projeto';
        if (configuredCats.includes('Juvenil')) return 'Juvenil';
      }

      return studentCat;
    }

    // Smart fallback matching if category is completely empty on student
    const belt = (student.belt || student.beltName || '').toLowerCase();
    const plan = ((student as any).planName || (student as any).plan || '').toLowerCase();
    const role = ((student as any).role || '').toLowerCase();
    const name = (student.name || '').toLowerCase();

    if (role.includes('prof') || role.includes('instrutor') || name.includes('prof')) {
      if (configuredCats.includes('Professores')) return 'Professores';
    }

    const isKidsBelt = ['cinza', 'amarela', 'laranja', 'verde'].some(b => belt.includes(b));
    if (isKidsBelt || plan.includes('kids') || plan.includes('infantil') || plan.includes('projeto') || plan.includes('teen')) {
      if (configuredCats.includes('Kids e Teem - Branca a Verde e Projeto')) return 'Kids e Teem - Branca a Verde e Projeto';
      if (configuredCats.includes('Infantil')) return 'Infantil';
    }

    if (belt.includes('roxa') || belt.includes('marrom') || belt.includes('preta') || belt.includes('colorida')) {
      if (configuredCats.includes('Mistos Adultos - Faixa coloridas')) return 'Mistos Adultos - Faixa coloridas';
    }

    if (belt.includes('branca') || belt.includes('azul')) {
      if (configuredCats.includes('Adultos - Faixa Branca e Azul')) return 'Adultos - Faixa Branca e Azul';
    }

    return configuredCats[0] || 'Adulto';
  };

  // Filter students
  const filteredStudents = useMemo(() => {
    return students.filter(student => {
      const cat = getStudentCategory(student);

      // Category filter
      if (selectedCategory !== 'all' && selectedCategory !== 'TODAS') {
        if (cat !== selectedCategory) return false;
      }

      // Belt filter
      if (selectedBelt !== 'all') {
        const studentBelt = (student.belt || student.beltName || '').toLowerCase();
        if (!studentBelt.includes(selectedBelt.toLowerCase())) return false;
      }

      // Search term
      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        const matchesName = student.name.toLowerCase().includes(term);
        const matchesEmail = student.email?.toLowerCase().includes(term);
        if (!matchesName && !matchesEmail) return false;
      }

      return true;
    });
  }, [students, studentCategories, selectedCategory, selectedBelt, searchTerm, availableCategories]);

  // Group filtered students by Category
  const groupedStudents = useMemo(() => {
    const groups: Record<string, Student[]> = {};
    filteredStudents.forEach(s => {
      const cat = getStudentCategory(s);
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(s);
    });
    return groups;
  }, [filteredStudents, studentCategories, availableCategories]);

  // Handle toggling presence for a specific day
  const handleToggleAttendance = async (student: Student, day: number) => {
    const key = `${student.id}_${day}`;
    const existingCheckIn = attendanceMap.get(key);

    try {
      if (existingCheckIn) {
        // Delete presence
        await deleteCheckIn(existingCheckIn.id);
        toast.success(`Presença de ${student.name.split(' ')[0]} removida do dia ${day}.`);
      } else {
        // Register presence
        const targetDate = new Date(selectedYear, selectedMonth, day, 18, 0, 0);
        const isOfflineOrQuota = (typeof navigator !== 'undefined' && !navigator.onLine) || OfflineStorageService.isQuotaCoolingDown();
        if (isOfflineOrQuota) {
          OfflineStorageService.addPendingCheckIn(user?.tenantId || 'default_gym', {
            studentId: student.id,
            studentName: student.name,
            classId: 'manual_list',
            className: 'Lista de Chamada Manual',
            modality: 'Jiu-Jitsu',
            source: 'chamada'
          });
          toast.success(`Presença salva na fila offline: ${student.name.split(' ')[0]} (Dia ${day})!`, { icon: '📡' });
        } else {
          try {
            await saveCheckIn({
              studentId: student.id,
              studentName: student.name,
              classId: 'manual_list',
              className: 'Lista de Chamada Manual',
              time: targetDate,
              type: 'manual',
              modality: 'Jiu-Jitsu',
              source: 'chamada_manual'
            });
            toast.success(`Presença confirmada: ${student.name.split(' ')[0]} (Dia ${day})!`);
          } catch (netErr: any) {
            const errMsg = netErr?.message || String(netErr);
            if (errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('resource-exhausted')) {
              OfflineStorageService.setQuotaCooldown(10 * 60 * 1000);
            }
            OfflineStorageService.addPendingCheckIn(user?.tenantId || 'default_gym', {
              studentId: student.id,
              studentName: student.name,
              classId: 'manual_list',
              className: 'Lista de Chamada Manual',
              modality: 'Jiu-Jitsu',
              source: 'chamada'
            });
            toast.success(`Presença salva na fila offline: ${student.name.split(' ')[0]} (Dia ${day})!`, { icon: '📡' });
          }
        }
      }
    } catch (err) {
      console.error('Error toggling checkin:', err);
      toast.error('Erro ao registrar presença.');
    }
  };

  // Quick process payment or edit payment
  const handleSavePayment = async () => {
    if (!paymentModalStudent || paymentModalMonthIndex === null) return;
    setIsProcessingPayment(true);
    try {
      const amountNum = parseFloat(paymentAmount) || paymentModalStudent.monthlyFee || 150;
      
      let targetDate = new Date();
      if (paymentDate) {
        const [y, m, d] = paymentDate.split('-').map(Number);
        if (y && m && d) {
          targetDate = new Date(y, m - 1, d, 12, 0, 0);
        }
      } else {
        targetDate = new Date(selectedYear, paymentModalMonthIndex, 10);
      }
      
      if (editingPayment && editingPayment.id) {
        await updatePayment(editingPayment.id, {
          amount: amountNum,
          method: paymentMethod,
          date: Timestamp.fromDate(targetDate),
          status: 'Paid',
          notes: `Pagamento mensalidade ${MONTHS[paymentModalMonthIndex]}/${selectedYear} via Chamada`
        });
        toast.success(`Pagamento de ${MONTHS[paymentModalMonthIndex]} atualizado com sucesso!`);
      } else {
        await processMensalidade(
          {
            amount: amountNum,
            method: paymentMethod,
            date: Timestamp.fromDate(targetDate),
            type: 'Mensalidade',
            status: 'Paid',
            notes: `Pagamento mensalidade ${MONTHS[paymentModalMonthIndex]}/${selectedYear} via Chamada Manual`
          },
          paymentModalStudent,
          1
        );
        toast.success(`Mensalidade de ${MONTHS[paymentModalMonthIndex]} marcada como Paga para ${paymentModalStudent.name}!`);
      }

      setPaymentModalStudent(null);
      setPaymentModalMonthIndex(null);
      setEditingPayment(null);
    } catch (err) {
      console.error('Error saving payment:', err);
      toast.error('Erro ao salvar pagamento.');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const handleDeletePayment = async () => {
    if (!editingPayment || !editingPayment.id) return;
    if (!window.confirm(`Tem certeza que deseja excluir o pagamento de mensalidade de ${paymentModalStudent?.name || 'aluno'}? Ele será removido do Fluxo de Caixa.`)) {
      return;
    }
    setIsProcessingPayment(true);
    try {
      await deletePayment(editingPayment.id);
      toast.success("Pagamento excluído com sucesso e removido do Fluxo de Caixa!");
      setPaymentModalStudent(null);
      setPaymentModalMonthIndex(null);
      setEditingPayment(null);
    } catch (err) {
      console.error('Error deleting payment:', err);
      toast.error('Erro ao excluir pagamento.');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  // Assign Category to Student
  const handleSaveCategory = async (cat: string) => {
    if (!categoryModalStudent) return;
    const trimmed = cat.trim();
    if (!trimmed) return;

    setStudentCategories(prev => ({
      ...prev,
      [categoryModalStudent.id]: trimmed
    }));

    try {
      await updateStudent(categoryModalStudent.id, { category: trimmed });
      toast.success(`Categoria "${trimmed}" definida para ${categoryModalStudent.name}!`);
    } catch (err) {
      console.error('Error saving student category:', err);
      toast.error('Erro ao atualizar categoria do aluno.');
    } finally {
      setCategoryModalStudent(null);
      setCustomCategoryInput('');
    }
  };

  // Count total check-ins in selected month
  const totalMonthlyCheckIns = useMemo(() => {
    let count = 0;
    filteredStudents.forEach(s => {
      daysArray.forEach(d => {
        if (attendanceMap.has(`${s.id}_${d}`)) count++;
      });
    });
    return count;
  }, [filteredStudents, daysArray, attendanceMap]);

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 glass-surface p-6 rounded-3xl border border-gray-100 dark:border-white/5 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 bg-black dark:bg-white text-white dark:text-black rounded-2xl flex items-center justify-center shadow-lg shrink-0">
            <ClipboardCheck className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-black text-gray-900 dark:text-white uppercase italic tracking-tight">
                Lista de Chamada & Pagamentos
              </h1>
              <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 text-[10px] font-black uppercase tracking-widest rounded-full">
                Manual / Digital
              </span>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mt-0.5">
              Grade de frequência diária e controle anual de mensalidades, igual à folha física.
            </p>
          </div>
        </div>

        {/* Top Right Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setPrintMode(!printMode)}
            className={cn(
              "px-4 py-2.5 rounded-2xl font-bold text-xs flex items-center gap-2 transition-all shadow-sm",
              printMode 
                ? "bg-amber-500 text-black font-black uppercase italic tracking-tighter"
                : "bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-white/20"
            )}
          >
            <Printer className="w-4 h-4" />
            {printMode ? 'Voltar ao Modo Digital' : 'Visualizar Folha de Impressão'}
          </button>

          {printMode && (
            <button
              onClick={() => window.print()}
              className="px-5 py-2.5 bg-black text-white dark:bg-white dark:text-black rounded-2xl font-bold text-xs flex items-center gap-2 hover:opacity-90 transition-all shadow-md uppercase italic tracking-tighter"
            >
              <Download className="w-4 h-4" />
              Imprimir Folha (A4 / Papel)
            </button>
          )}
        </div>
      </div>

      {/* Offline Status Banner */}
      <OfflineStatusBanner />

      {/* Filters Bar */}
      <div className="glass-surface p-6 rounded-3xl border border-gray-100 dark:border-white/5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          
          {/* Month Selector */}
          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5 ml-1">
              Mês da Chamada
            </label>
            <div className="relative">
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-white/10 rounded-2xl text-xs font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-black dark:focus:ring-white appearance-none cursor-pointer"
              >
                {MONTHS.map((m, idx) => (
                  <option key={m} value={idx}>
                    MÊS: {m.toUpperCase()}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-gray-400 absolute right-3.5 top-3.5 pointer-events-none" />
            </div>
          </div>

          {/* Year Selector */}
          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5 ml-1">
              Ano do Exercício
            </label>
            <div className="relative">
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-white/10 rounded-2xl text-xs font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-black dark:focus:ring-white appearance-none cursor-pointer"
              >
                {[2024, 2025, 2026, 2027, 2028].map(yr => (
                  <option key={yr} value={yr}>
                    ANO: {yr}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-gray-400 absolute right-3.5 top-3.5 pointer-events-none" />
            </div>
          </div>

          {/* Category Filter */}
          <div>
            <div className="flex items-center justify-between mb-1.5 px-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                Categoria / Turma
              </label>
              <button
                type="button"
                onClick={() => setIsManageCategoriesOpen(true)}
                className="text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1"
                title="Gerenciar categorias"
              >
                <Edit3 className="w-3 h-3" />
                Editar Categorias
              </button>
            </div>
            <div className="relative">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-white/10 rounded-2xl text-xs font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-black dark:focus:ring-white appearance-none cursor-pointer truncate pr-8"
              >
                <option value="TODAS">--- Todas as Categorias ---</option>
                {availableCategories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-gray-400 absolute right-3.5 top-3.5 pointer-events-none" />
            </div>
          </div>

          {/* Search Box */}
          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5 ml-1">
              Buscar Aluno
            </label>
            <div className="relative">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Nome do aluno..."
                className="w-full pl-10 pr-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-white/10 rounded-2xl text-xs font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-black dark:focus:ring-white"
              />
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5" />
            </div>
          </div>

        </div>

        {/* Quick Stats Summary Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="p-3 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-100 dark:border-white/5">
            <span className="text-[9px] font-black uppercase tracking-wider text-gray-400 block">Total de Alunos</span>
            <span className="text-lg font-black text-gray-900 dark:text-white">{filteredStudents.length}</span>
          </div>
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-2xl border border-emerald-100 dark:border-emerald-800/30">
            <span className="text-[9px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block">Presenças no Mês</span>
            <span className="text-lg font-black text-emerald-700 dark:text-emerald-300">{totalMonthlyCheckIns}</span>
          </div>
          <div className="p-3 bg-blue-50 dark:bg-blue-950/40 rounded-2xl border border-blue-100 dark:border-blue-800/30">
            <span className="text-[9px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 block">Média por Aluno</span>
            <span className="text-lg font-black text-blue-700 dark:text-blue-300">
              {filteredStudents.length ? (totalMonthlyCheckIns / filteredStudents.length).toFixed(1) : 0}
            </span>
          </div>
          <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-2xl border border-amber-100 dark:border-amber-800/30">
            <span className="text-[9px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 block">Categorias Ativas</span>
            <span className="text-lg font-black text-amber-700 dark:text-amber-300">{Object.keys(groupedStudents).length}</span>
          </div>
        </div>
      </div>

      {/* Main Grid View */}
      {filteredStudents.length === 0 ? (
        <div className="glass-surface p-12 rounded-3xl border border-gray-100 dark:border-white/5 text-center space-y-4">
          <User className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto" />
          <h3 className="text-base font-bold text-gray-900 dark:text-white">Nenhum aluno encontrado para os filtros selecionados</h3>
          <p className="text-xs text-gray-500 max-w-md mx-auto">
            Tente selecionar outra categoria, alterar a busca por nome ou redefinir a faixa.
          </p>
        </div>
      ) : (
        <div className={cn(
          "bg-white dark:bg-gray-950 rounded-3xl border border-gray-200 dark:border-white/10 shadow-sm overflow-hidden",
          printMode && "border-2 border-black bg-white text-black text-xs font-mono p-4"
        )}>
          
          {/* Printable Sheet Header Header matching hand-written notebook */}
          {printMode && (
            <div className="mb-4 pb-4 border-b-2 border-black flex justify-between items-end">
              <div>
                <h2 className="text-xl font-bold uppercase tracking-tight text-black italic">
                  "{selectedCategory}"
                </h2>
                <div className="flex gap-6 text-sm font-bold mt-1">
                  <span>MÊS: <strong>{MONTHS[selectedMonth].toUpperCase()}</strong></span>
                  <span>ANO: <strong>{selectedYear}</strong></span>
                  <span>TOTAL ALUNOS: <strong>{filteredStudents.length}</strong></span>
                </div>
              </div>
              <div className="text-right text-[10px]">
                <p className="font-bold uppercase">GFTeam Limeira - Controle de Presença & Mensalidades</p>
                <p className="text-gray-600">Impresso em {new Date().toLocaleDateString('pt-BR')}</p>
              </div>
            </div>
          )}

          {/* Top Horizontal Scrollbar */}
          {!printMode && (
            <div className="bg-gray-900 border-b border-gray-800 p-2 px-4 flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-gray-300">
              <span className="flex items-center gap-1.5 text-amber-400">
                <ChevronDown className="w-3.5 h-3.5 -rotate-90 animate-pulse" />
                Rolagem Horizontal Superior (Deslize aqui para navegar pelos dias)
                <ChevronDown className="w-3.5 h-3.5 rotate-90 animate-pulse" />
              </span>
              <span className="hidden sm:inline text-gray-400">
                Barra Superior & Inferior Sincronizadas
              </span>
            </div>
          )}

          {!printMode && (
            <div 
              ref={topScrollRef}
              onScroll={handleTopScroll}
              className="overflow-x-auto overflow-y-hidden bg-gray-100 dark:bg-gray-900 border-b border-gray-200 dark:border-white/10 sticky top-0 z-30 py-1"
              style={{ scrollbarWidth: 'auto' }}
            >
              <div style={{ width: `${tableScrollWidth}px`, height: '10px' }} className="bg-transparent" />
            </div>
          )}

          {/* Interactive Table Container */}
          <div 
            ref={bottomScrollRef}
            onScroll={handleBottomScroll}
            className="overflow-x-auto relative"
          >
            <table ref={tableRef} className="w-full text-left border-collapse">
              {/* Header Rows */}
              <thead>
                <tr className="bg-gray-900 text-white dark:bg-gray-900/80 border-b border-gray-800 text-[11px] font-black uppercase tracking-wider">
                  {/* Fixed Student Name Header */}
                  <th className="p-3 sticky left-0 z-20 bg-gray-900 dark:bg-gray-900 min-w-[220px] shadow-r">
                    ALUNO
                  </th>

                  {/* Attendance Days 1..DaysInMonth */}
                  <th colSpan={daysInMonth} className="p-2 text-center bg-gray-800 dark:bg-gray-800 border-x border-gray-700">
                    PRESENÇAS — {MONTHS[selectedMonth].toUpperCase()} {selectedYear}
                  </th>

                  {/* Total Monthly Check-ins Header */}
                  <th className="p-2 text-center bg-gray-900 dark:bg-gray-900 border-r border-gray-700 min-w-[50px]" title="Total Presenças">
                    PRES.
                  </th>

                  {/* Payments Months Header */}
                  <th colSpan={12} className="p-2 text-center bg-emerald-950 text-emerald-300 border-l border-emerald-900">
                    PAGAMENTOS ({selectedYear})
                  </th>
                </tr>

                {/* Subheader Row with Day Numbers and Month Names */}
                <tr className="bg-gray-100 dark:bg-white/5 border-b border-gray-200 dark:border-white/10 text-[10px] font-bold text-gray-600 dark:text-gray-300">
                  <th className="p-2 sticky left-0 z-20 bg-gray-100 dark:bg-gray-900 border-r border-gray-200 dark:border-white/10 text-[9px] uppercase font-black text-gray-400">
                    Nome & Categoria
                  </th>

                  {/* Day numbers */}
                  {daysArray.map(day => {
                    const dateObj = new Date(selectedYear, selectedMonth, day);
                    const dayOfWeek = dateObj.getDay(); // 0 = Sun, 6 = Sat
                    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
                    const isToday = now.getDate() === day && now.getMonth() === selectedMonth && now.getFullYear() === selectedYear;

                    return (
                      <th 
                        key={day} 
                        className={cn(
                          "p-1 text-center min-w-[28px] border-r border-gray-200 dark:border-white/5",
                          isWeekend && "bg-gray-200/50 dark:bg-white/10 text-gray-500",
                          isToday && "bg-amber-300 dark:bg-amber-500 text-black font-black"
                        )}
                        title={`Dia ${day}/${selectedMonth + 1}`}
                      >
                        {day}
                      </th>
                    );
                  })}

                  {/* Total presences col */}
                  <th className="p-1 text-center font-black bg-gray-200/80 dark:bg-white/10 text-gray-900 dark:text-white border-r border-gray-300 dark:border-white/10">
                    TOT
                  </th>

                  {/* 12 Months JAN..DEZ */}
                  {MONTH_SHORT.map(mShort => (
                    <th key={mShort} className="p-1 text-center min-w-[36px] bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 font-black border-r border-emerald-100 dark:border-emerald-900/30">
                      {mShort}
                    </th>
                  ))}
                </tr>
              </thead>

              {/* Table Body */}
              <tbody className="divide-y divide-gray-100 dark:divide-white/5 text-xs">
                {(Object.entries(groupedStudents) as [string, Student[]][]).map(([catName, catStudents], catIdx) => (
                  <React.Fragment key={`cat-group-${catName}-${catIdx}`}>
                    {/* Category Divider Header Row */}
                    <tr className="bg-gray-100/80 dark:bg-white/10 font-black text-gray-900 dark:text-white">
                      <td colSpan={daysInMonth + 14} className="p-2.5 px-3 sticky left-0 z-10 bg-gray-100 dark:bg-gray-800 border-y border-gray-200 dark:border-white/10">
                        <div className="flex items-center gap-2">
                          <Tag className="w-3.5 h-3.5 text-amber-500" />
                          <span className="uppercase italic tracking-wider text-[11px]">{catName}</span>
                          <span className="ml-2 px-2 py-0.5 bg-black/10 dark:bg-white/10 rounded-full text-[9px] font-bold">
                            {catStudents.length} {catStudents.length === 1 ? 'aluno' : 'alunos'}
                          </span>
                        </div>
                      </td>
                    </tr>

                    {/* Student Rows */}
                    {catStudents.map((student, sIdx) => {
                      // Calculate total presences for this student in this month
                      let studentMonthlyPresences = 0;
                      daysArray.forEach(d => {
                        if (attendanceMap.has(`${student.id}_${d}`)) studentMonthlyPresences++;
                      });

                      return (
                        <tr 
                          key={`student-row-${catName}-${student.id || sIdx}-${sIdx}`} 
                          className="hover:bg-gray-50/80 dark:hover:bg-white/5 transition-colors group"
                        >
                          {/* Student Name Sticky Cell */}
                          <td className="p-2.5 sticky left-0 z-10 bg-white dark:bg-gray-950 group-hover:bg-gray-50 dark:group-hover:bg-gray-900 border-r border-gray-200 dark:border-white/10 shadow-sm">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-gray-900 dark:text-white truncate text-[11px] flex items-center gap-1.5">
                                  <span className="text-[10px] text-gray-400 font-mono w-4">{sIdx + 1}.</span>
                                  <span className="truncate" title={student.name}>{student.name}</span>
                                </div>
                                <div className="flex items-center gap-1 mt-0.5">
                                  {student.beltName && (
                                    <span className="px-1.5 py-0.2 bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-gray-300 text-[8px] font-bold rounded">
                                      {student.beltName}
                                    </span>
                                  )}
                                  <button
                                    onClick={() => setCategoryModalStudent(student)}
                                    className="text-[8px] text-amber-600 dark:text-amber-400 font-bold hover:underline flex items-center gap-0.5"
                                    title="Mudar Categoria"
                                  >
                                    <Edit3 className="w-2.5 h-2.5" />
                                    Cat
                                  </button>
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Days 1..DaysInMonth attendance cells */}
                          {daysArray.map(day => {
                            const checkInRecord = attendanceMap.get(`${student.id}_${day}`);
                            const isPresent = !!checkInRecord;
                            const dateObj = new Date(selectedYear, selectedMonth, day);
                            const isWeekend = dateObj.getDay() === 0 || dateObj.getDay() === 6;
                            const isToday = now.getDate() === day && now.getMonth() === selectedMonth && now.getFullYear() === selectedYear;

                            return (
                              <td
                                key={day}
                                onClick={() => !printMode && handleToggleAttendance(student, day)}
                                className={cn(
                                  "p-1 text-center font-bold text-[10px] border-r border-gray-100 dark:border-white/5 cursor-pointer transition-all select-none hover:bg-emerald-100/50 dark:hover:bg-emerald-900/30",
                                  isWeekend && "bg-gray-50/50 dark:bg-white/5",
                                  isToday && "ring-1 ring-amber-400/50",
                                  isPresent && "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-black"
                                )}
                                title={`Clique para alternar presença de ${student.name} no dia ${day}`}
                              >
                                {isPresent ? 'OK' : '—'}
                              </td>
                            );
                          })}

                          {/* Total Presences Column */}
                          <td className="p-1 text-center font-black bg-gray-100 dark:bg-white/10 text-gray-900 dark:text-white border-r border-gray-200 dark:border-white/10 text-xs">
                            {studentMonthlyPresences}
                          </td>

                          {/* Payments Columns JAN..DEZ */}
                          {Array.from({ length: 12 }, (_, mIdx) => {
                            const { isPaid, dateStr, payment: cellPayment } = getStudentMonthPaymentStatus(student, mIdx);

                            return (
                              <td
                                key={mIdx}
                                onClick={() => {
                                  if (!printMode) {
                                    setPaymentModalStudent(student);
                                    setPaymentModalMonthIndex(mIdx);

                                    // Check if there is an existing payment for this student and month
                                    const foundPayment = cellPayment || payments.find(p => {
                                      if (p.studentId !== student.id) return false;
                                      let d: Date | null = null;
                                      if (p.date?.toDate) d = p.date.toDate();
                                      else if (p.date?.seconds) d = new Date(p.date.seconds * 1000);
                                      else if (p.date) d = new Date(p.date);
                                      return d && !isNaN(d.getTime()) && d.getFullYear() === selectedYear && d.getMonth() === mIdx;
                                    });

                                    if (foundPayment) {
                                      setEditingPayment(foundPayment);
                                      setPaymentAmount(foundPayment.amount?.toString() || student.monthlyFee?.toString() || '150');
                                      setPaymentMethod(foundPayment.method || 'Pix');

                                      let pDate: Date | null = null;
                                      if (foundPayment.date?.toDate) pDate = foundPayment.date.toDate();
                                      else if (foundPayment.date?.seconds) pDate = new Date(foundPayment.date.seconds * 1000);
                                      else if (foundPayment.date) pDate = new Date(foundPayment.date);

                                      if (pDate && !isNaN(pDate.getTime())) {
                                        setPaymentDate(format(pDate, 'yyyy-MM-dd'));
                                      } else {
                                        setPaymentDate(format(new Date(), 'yyyy-MM-dd'));
                                      }
                                    } else {
                                      setEditingPayment(null);
                                      setPaymentAmount(student.monthlyFee?.toString() || '150');
                                      setPaymentMethod('Pix');
                                      
                                      const today = new Date();
                                      if (selectedYear === today.getFullYear() && mIdx === today.getMonth()) {
                                        setPaymentDate(format(today, 'yyyy-MM-dd'));
                                      } else {
                                        const defaultD = new Date(selectedYear, mIdx, Math.min(today.getDate(), 28));
                                        setPaymentDate(format(defaultD, 'yyyy-MM-dd'));
                                      }
                                    }
                                  }
                                }}
                                className={cn(
                                  "p-1 text-center border-r border-emerald-100/50 dark:border-emerald-950/50 font-bold text-[9px] cursor-pointer hover:scale-105 transition-all select-none",
                                  isPaid 
                                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                    : "text-gray-300 dark:text-gray-600 hover:bg-amber-50 hover:text-amber-700"
                                )}
                                title={`Clique para gerenciar mensalidade de ${MONTHS[mIdx]}/${selectedYear}`}
                              >
                                {isPaid ? (
                                  <span className={cn(
                                    "px-1 py-0.5 rounded font-black text-[8px]",
                                    "bg-emerald-200/60 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200"
                                  )}>
                                    {dateStr || 'OK'}
                                  </span>
                                ) : (
                                  <span className="text-gray-300 dark:text-gray-700 font-normal">P</span>
                                )}
                              </td>
                            );
                          })}

                        </tr>
                      );
                    })}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer Legend */}
          <div className="p-4 bg-gray-50 dark:bg-gray-900/50 border-t border-gray-100 dark:border-white/5 flex flex-wrap items-center justify-between gap-4 text-[10px] text-gray-500">
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-bold uppercase tracking-wider text-gray-400">Legenda:</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-emerald-500 rounded-sm"></span> Presença Marcada (OK)</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-amber-400 rounded-sm"></span> Dia Atual / P = Pendente</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-emerald-200 dark:bg-emerald-900 rounded-sm"></span> Mensalidade Paga (Data/GP/TP)</span>
            </div>
            <p className="italic">Dica: Clique sobre qualquer célula de dia para marcar/desmarcar presença, ou clique na coluna de mês para registrar pagamento.</p>
          </div>
        </div>
      )}

      {/* Payment Quick Modal */}
      {paymentModalStudent && paymentModalMonthIndex !== null && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white dark:bg-gray-900 w-full max-w-md rounded-3xl p-6 shadow-2xl border border-gray-100 dark:border-white/10 space-y-5">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className={cn(
                  "w-10 h-10 rounded-2xl flex items-center justify-center font-bold",
                  editingPayment ? "bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300" : "bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300"
                )}>
                  <DollarSign className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-gray-900 dark:text-white uppercase italic text-sm">
                    {editingPayment ? 'Editar Mensalidade' : 'Registrar Mensalidade'}
                  </h3>
                  <p className="text-xs text-gray-500 font-medium">
                    Mês de {MONTHS[paymentModalMonthIndex]} {selectedYear}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => { setPaymentModalStudent(null); setPaymentModalMonthIndex(null); setEditingPayment(null); }}
                className="p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-xl text-gray-400 hover:text-black dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <span className="text-[10px] font-black uppercase text-gray-400 block mb-1">Aluno</span>
                <p className="text-sm font-bold text-gray-900 dark:text-white bg-gray-50 dark:bg-white/5 p-3 rounded-2xl">
                  {paymentModalStudent.name}
                </p>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 block mb-1">Valor (R$)</label>
                <input 
                  type="number" 
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-white/10 rounded-2xl font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-black dark:focus:ring-white"
                  placeholder="150.00"
                />
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 block mb-1">Forma de Pagamento</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-white/10 rounded-2xl font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-black dark:focus:ring-white"
                >
                  <option value="Pix">Pix</option>
                  <option value="Dinheiro">Dinheiro</option>
                  <option value="Cartão de Crédito">Cartão de Crédito</option>
                  <option value="Cartão de Débito">Cartão de Débito</option>
                  <option value="Gympass">Gympass</option>
                  <option value="Totalpass">Totalpass</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 block mb-1">Data do Pagamento</label>
                <input 
                  type="date" 
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-white/10 rounded-2xl font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-black dark:focus:ring-white"
                />
              </div>

              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-800/40 rounded-2xl flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {editingPayment 
                    ? "As alterações serão sincronizadas no Fluxo de Caixa automaticamente." 
                    : "Lança automaticamente a receita no Fluxo de Caixa na data selecionada."}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <div className="flex gap-2">
                {editingPayment && (
                  <button
                    type="button"
                    disabled={isProcessingPayment}
                    onClick={handleDeletePayment}
                    className="px-4 py-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/40 text-rose-600 dark:text-rose-400 font-bold rounded-2xl text-xs hover:bg-rose-100 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                    title="Excluir este pagamento do sistema"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Excluir</span>
                  </button>
                )}
                
                <button
                  type="button"
                  onClick={() => { setPaymentModalStudent(null); setPaymentModalMonthIndex(null); setEditingPayment(null); }}
                  className="flex-1 py-3 bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-200 font-bold rounded-2xl text-xs hover:bg-gray-200 dark:hover:bg-white/20 transition-colors"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  disabled={isProcessingPayment}
                  onClick={handleSavePayment}
                  className="flex-1 py-3 bg-emerald-600 text-white font-black uppercase italic tracking-wider rounded-2xl text-xs hover:bg-emerald-700 shadow-lg transition-all disabled:opacity-50"
                >
                  {isProcessingPayment 
                    ? 'Processando...' 
                    : editingPayment ? 'Salvar Alterações' : 'Confirmar Pago'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Category Assignment Quick Modal */}
      {categoryModalStudent && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white dark:bg-gray-900 w-full max-w-md rounded-3xl p-6 shadow-2xl border border-gray-100 dark:border-white/10 space-y-5">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center font-bold">
                  <Tag className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-gray-900 dark:text-white uppercase italic text-sm">
                    Definir Categoria do Aluno
                  </h3>
                  <p className="text-xs text-gray-500 font-medium">
                    Separe os alunos na lista por categoria
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setCategoryModalStudent(null)}
                className="p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-xl text-gray-400 hover:text-black"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <span className="text-[10px] font-black uppercase text-gray-400 block mb-1">Aluno</span>
                <p className="text-sm font-bold text-gray-900 dark:text-white bg-gray-50 dark:bg-white/5 p-3 rounded-2xl">
                  {categoryModalStudent.name}
                </p>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 block mb-1">Escolher Categoria Existente</label>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {availableCategories.map(cat => (
                    <button
                      key={cat}
                      onClick={() => handleSaveCategory(cat)}
                      className="w-full text-left px-4 py-2.5 bg-gray-50 dark:bg-white/5 hover:bg-amber-50 hover:text-amber-800 dark:hover:bg-amber-950/40 rounded-xl text-xs font-bold transition-all flex items-center justify-between"
                    >
                      <span>{cat}</span>
                      <ChevronDown className="w-3.5 h-3.5 opacity-40 -rotate-90" />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 block mb-1">Ou Criar Nova Categoria</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customCategoryInput}
                    onChange={(e) => setCustomCategoryInput(e.target.value)}
                    placeholder="Ex: Competidores Sub-18"
                    className="flex-1 px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-white/10 rounded-2xl text-xs font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-black"
                  />
                  <button
                    onClick={async () => {
                      if (customCategoryInput.trim()) {
                        await saveCategory(null, customCategoryInput.trim());
                        handleSaveCategory(customCategoryInput.trim());
                      }
                    }}
                    className="px-4 py-2.5 bg-black text-white dark:bg-white dark:text-black rounded-2xl text-xs font-bold uppercase italic tracking-wider hover:opacity-90"
                  >
                    Salvar
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Category Management Modal */}
      {isManageCategoriesOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white dark:bg-gray-900 w-full max-w-lg rounded-3xl p-6 shadow-2xl border border-gray-100 dark:border-white/10 space-y-5">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400 rounded-2xl flex items-center justify-center font-bold">
                  <Tag className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-gray-900 dark:text-white uppercase italic text-sm">
                    Gerenciar Categorias da Chamada
                  </h3>
                  <p className="text-xs text-gray-500 font-medium">
                    Crie, edite ou remova as categorias de alunos
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setIsManageCategoriesOpen(false)}
                className="p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-xl text-gray-400 hover:text-black"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Create New Category Form */}
            <div>
              <label className="text-[10px] font-black uppercase text-gray-400 block mb-1">
                Adicionar Nova Categoria
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategoryNameInput}
                  onChange={(e) => setNewCategoryNameInput(e.target.value)}
                  placeholder="Ex: Competidores Sub-18"
                  className="flex-1 px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-white/10 rounded-2xl text-xs font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-black"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (newCategoryNameInput.trim()) {
                      await saveCategory(null, newCategoryNameInput.trim());
                      setNewCategoryNameInput('');
                    }
                  }}
                  className="px-4 py-2.5 bg-black text-white dark:bg-white dark:text-black rounded-2xl text-xs font-bold uppercase italic tracking-wider hover:opacity-90 flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Adicionar
                </button>
              </div>
            </div>

            {/* Existing Categories List */}
            <div>
              <label className="text-[10px] font-black uppercase text-gray-400 block mb-2">
                Categorias Ativas ({attendanceCategories.length})
              </label>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {attendanceCategories.map(cat => (
                  <div
                    key={cat.id}
                    className="p-3 bg-gray-50 dark:bg-white/5 border border-gray-100 dark:border-white/5 rounded-2xl flex items-center justify-between gap-3"
                  >
                    {editingCatId === cat.id ? (
                      <div className="flex items-center gap-2 flex-1">
                        <input
                          type="text"
                          value={editingCatName}
                          onChange={(e) => setEditingCatName(e.target.value)}
                          className="flex-1 px-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-white/20 rounded-xl text-xs font-bold text-gray-900 dark:text-white outline-none"
                        />
                        <button
                          onClick={async () => {
                            if (editingCatName.trim()) {
                              await saveCategory(cat.id, editingCatName.trim());
                              setEditingCatId(null);
                              setEditingCatName('');
                            }
                          }}
                          className="p-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700"
                          title="Salvar"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            setEditingCatId(null);
                            setEditingCatName('');
                          }}
                          className="p-1.5 bg-gray-200 dark:bg-white/10 text-gray-700 dark:text-gray-300 rounded-xl text-xs font-bold hover:bg-gray-300"
                          title="Cancelar"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-2">
                          <Tag className="w-3.5 h-3.5 text-amber-500" />
                          {cat.name}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => {
                              setEditingCatId(cat.id);
                              setEditingCatName(cat.name);
                            }}
                            className="p-1.5 hover:bg-gray-200 dark:hover:bg-white/10 rounded-xl text-gray-500 hover:text-black dark:hover:text-white transition-colors"
                            title="Editar Nome"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={async () => {
                              if (confirm(`Deseja realmente remover a categoria "${cat.name}"?`)) {
                                await deleteCategory(cat.id);
                              }
                            }}
                            className="p-1.5 hover:bg-red-100 dark:hover:bg-red-950/50 rounded-xl text-red-500 transition-colors"
                            title="Excluir Categoria"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setIsManageCategoriesOpen(false)}
                className="w-full py-3 bg-black text-white dark:bg-white dark:text-black font-black uppercase italic tracking-wider rounded-2xl text-xs hover:opacity-90"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
