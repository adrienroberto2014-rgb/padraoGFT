import React, { useState, useEffect, useMemo } from 'react';
import { 
  Plus, 
  Search, 
  X, 
  AlertCircle, 
  AlertTriangle,
  FileWarning,
  Filter,
  UserX,
  Edit2, 
  Trash2, 
  Archive, 
  RotateCcw, 
  RefreshCw,
  Award,
  History as HistoryIcon, 
  TrendingUp,
  Scan,
  CheckCircle2,
  MoreVertical,
  Phone,
  Mail,
  Calendar as CalendarIcon,
  MapPin,
  ChevronRight,
  History,
  MessageSquare,
  User,
  Users,
  DollarSign,
  CreditCard,
  ShoppingCart,
  Upload,
  Camera
} from 'lucide-react';
import { format, isBefore, differenceInMonths, endOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useAuth } from '../../contexts/AuthContext';
import { useStudents } from '../../application/hooks/useStudents';
import { useInstructors } from '../../application/hooks/useInstructors';
import { useClasses } from '../../application/hooks/useClasses';
import { usePlans } from '../../application/hooks/usePlans';
import { useInvoices } from '../../application/hooks/useInvoices';
import { usePayments } from '../../application/hooks/usePayments';
import { useInstallments } from '../../application/hooks/useInstallments';
import { useEvaluations } from '../../application/hooks/useEvaluations';
import { useGraduations } from '../../application/hooks/useGraduations';
import { useBelts } from '../../application/hooks/useBelts';
import { useAttendanceCategories } from '../../application/hooks/useAttendanceCategories';
import { useAuditLogs } from '../../application/hooks/useAuditLogs';
import { cn, formatCurrency, getBeltColor, normalizeBeltName } from '../../utils/formatters';
import { handleFirestoreError, OperationType } from '../../utils/errorHandlers';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'motion/react';
import { getFaceDescriptor, loadModels } from '../../services/faceRecognitionService';

// Simple mask function
const maskPhone = (value: string) => {
  return value
    .replace(/\D/g, '')
    .replace(/(\d{2})(\d)/, '($1) $2')
    .replace(/(\d{5})(\d)/, '$1-$2')
    .replace(/(-\d{4})\d+?$/, '$1');
};

const maskCPF = (value: string) => {
  return value
    .replace(/\D/g, '')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2')
    .slice(0, 14);
};

const maskCEP = (value: string) => {
  return value
    .replace(/\D/g, '')
    .replace(/(\d{5})(\d)/, '$1-$2')
    .replace(/(-\d{3})\d+?$/, '$1');
};

export interface MissingField {
  key: 'photo' | 'phone' | 'birthDate' | 'doc' | 'plan' | 'address' | 'email';
  label: string;
  shortLabel: string;
}

export const getStudentMissingFields = (student: any): MissingField[] => {
  if (!student) return [];
  const missing: MissingField[] = [];

  if (!student.facePhoto && !student.photoURL) {
    missing.push({ key: 'photo', label: 'Sem Foto de Rosto', shortLabel: 'Foto' });
  }

  if (!student.phone || !student.phone.trim()) {
    missing.push({ key: 'phone', label: 'Sem Telefone / WhatsApp', shortLabel: 'Telefone' });
  }

  if (!student.birthDate || !student.birthDate.trim()) {
    missing.push({ key: 'birthDate', label: 'Sem Data de Nascimento', shortLabel: 'Data Nasc.' });
  }

  if (!student.cpf && !student.rg) {
    missing.push({ key: 'doc', label: 'Sem CPF / RG', shortLabel: 'CPF/RG' });
  }

  if (!student.planId) {
    missing.push({ key: 'plan', label: 'Sem Plano Atribuído', shortLabel: 'Plano' });
  }

  if (!student.address && !student.cep) {
    missing.push({ key: 'address', label: 'Sem Endereço', shortLabel: 'Endereço' });
  }

  if (!student.email || !student.email.trim()) {
    missing.push({ key: 'email', label: 'Sem E-mail', shortLabel: 'E-mail' });
  }

  return missing;
};

export const StudentsView = () => {
  const { isAdmin, isReceptionist, user, permissions, gymInfo } = useAuth();
  const { belts } = useBelts();
  const { 
    students, 
    registerStudent, 
    updateStudent,
    graduateStudent,
    addEvaluation,
    deleteEvaluation,
    deleteStudent
  } = useStudents(true, isAdmin || permissions.students, (isAdmin || permissions.students) ? undefined : user?.email);

  const { instructors } = useInstructors(true);
  const { classes } = useClasses(true);
  const { plans } = usePlans(true);
  const { payments } = usePayments(true, isAdmin || permissions.finance);
  const { installments } = useInstallments(isAdmin || permissions.finance);
  const { invoices } = useInvoices(isAdmin || permissions.finance);
  const { evaluations } = useEvaluations(true, isAdmin || permissions.students);
  const { graduations } = useGraduations(true, isAdmin || permissions.students);
  const { categories: attendanceCategories } = useAttendanceCategories();
  const { logActivity } = useAuditLogs(isAdmin || permissions.students);
  const [searchTerm, setSearchTerm] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<any>(null);
  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [modalityFilter, setModalityFilter] = useState("Todas");
  const [missingInfoFilter, setMissingInfoFilter] = useState<'all' | 'incomplete' | 'no_photo' | 'no_phone' | 'no_birthdate' | 'no_doc' | 'no_plan' | 'no_address'>('all');
  const [activeSubTab, setActiveSubTab] = useState('info');
  const [isEvaluationModalOpen, setIsEvaluationModalOpen] = useState(false);
  const [isGraduationModalOpen, setIsGraduationModalOpen] = useState(false);
  const [graduationData, setGraduationData] = useState({
    belt: '',
    stripes: 0,
    notes: '',
    date: format(new Date(), 'yyyy-MM-dd')
  });
  const [evaluationNote, setEvaluationNote] = useState("");
  const [evaluationType, setEvaluationType] = useState('Technical');
  const [error, setError] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isFaceModalOpen, setIsFaceModalOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [docType, setDocType] = useState<'CPF' | 'RG'>('CPF');
  const videoRef = React.useRef<HTMLVideoElement>(null);
  
  const [formData, setFormData] = useState({
    name: '',
    cpf: '',
    rg: '',
    email: '',
    phone: '',
    messagePhone: '',
    birthDate: '',
    cep: '',
    address: '',
    number: '',
    occupation: '',
    education: '',
    belt: 'Branca',
    stripes: 0,
    status: 'Active',
    category: 'Adulto',
    disability: '',
    guardianName: '',
    guardianDoc: '',
    guardianEmail: '',
    guardianPhone: '',
    guardianOccupation: '',
    facialId: '',
    monthlyFee: 150,
    planId: '',
    gympassId: '',
    nextPaymentDate: format(new Date(), 'yyyy-MM-dd'),
    facePhoto: null as string | null,
    faceDescriptor: null as string | null,
    modalities: ['Jiu-Jitsu'] as string[],
    muayThaiGraduation: 'Branca'
  });

  const availableCategoryOptions = useMemo(() => {
    const list = ['Adulto', 'Juvenil', 'Infantil', 'Master'];
    attendanceCategories.forEach(c => {
      if (c.name && c.name.trim() && !list.includes(c.name.trim())) {
        list.push(c.name.trim());
      }
    });
    if (formData.category && formData.category.trim() && !list.includes(formData.category.trim())) {
      list.push(formData.category.trim());
    }
    return list;
  }, [attendanceCategories, formData.category]);

  const muayThaiGraduations = [
    'Branca', 'Branca Ponta Amarela', 'Amarela', 'Amarela Ponta Laranja',
    'Laranja', 'Laranja Ponta Verde', 'Verde', 'Verde Ponta Azul',
    'Azul', 'Azul Ponta Roxa', 'Roxa', 'Roxa Ponta Marrom',
    'Marrom', 'Marrom Ponta Preta', 'Preta'
  ];

  const handleCEPLookup = async (cep: string) => {
    const cleanCEP = cep.replace(/\D/g, '');
    if (cleanCEP.length !== 8) return;

    try {
      const response = await fetch(`https://viacep.com.br/ws/${cleanCEP}/json/`);
      const data = await response.json();
      
      if (!data.erro) {
        setFormData(prev => ({
          ...prev,
          address: `${data.logradouro}${data.bairro ? `, ${data.bairro}` : ''}${data.localidade ? ` - ${data.localidade}` : ''}${data.uf ? `/${data.uf}` : ''}`
        }));
        toast.success("Endereço preenchido automaticamente!");
      } else {
        toast.error("CEP não encontrado.");
      }
    } catch (error) {
      console.error("Erro ao buscar CEP:", error);
      toast.error("Erro ao buscar CEP.");
    }
  };

  const isMinor = useMemo(() => {
    if (!formData.birthDate) return false;
    const birth = new Date(formData.birthDate);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
      age--;
    }
    return age < 18;
  }, [formData.birthDate]);

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingStudent) {
        const { nextPaymentDate, ...rest } = formData;
        const newDueDate = nextPaymentDate ? new Date(nextPaymentDate) : new Date();
        const dataToSave = {
          ...rest,
          nextPaymentDate: newDueDate,
          facePhoto: formData.facePhoto || editingStudent?.facePhoto || null,
          faceDescriptor: formData.faceDescriptor || editingStudent?.faceDescriptor || null
        };
        await updateStudent(editingStudent.id, dataToSave as any);

        // Check if payment-related fields changed
        const prevDateStr = editingStudent.nextPaymentDate ? format(editingStudent.nextPaymentDate.toDate ? editingStudent.nextPaymentDate.toDate() : new Date(editingStudent.nextPaymentDate), 'dd/MM/yyyy') : 'Sem data';
        const newDateStr = nextPaymentDate ? format(newDueDate, 'dd/MM/yyyy') : 'Sem data';
        const dateChanged = prevDateStr !== newDateStr;
        const statusChanged = editingStudent.status !== formData.status;
        const feeChanged = Number(editingStudent.monthlyFee || 0) !== Number(formData.monthlyFee || 0);

        if (dateChanged || statusChanged || feeChanged) {
          const changeNotes = [
            dateChanged ? `Vencimento: ${prevDateStr} ➔ ${newDateStr}` : '',
            statusChanged ? `Status: ${editingStudent.status} ➔ ${formData.status}` : '',
            feeChanged ? `Mensalidade: R$ ${Number(editingStudent.monthlyFee || 0).toFixed(2)} ➔ R$ ${Number(formData.monthlyFee || 0).toFixed(2)}` : ''
          ].filter(Boolean).join(' | ');

          await logActivity({
            action: 'UPDATE_PAYMENT_STATUS',
            category: 'payment',
            studentId: editingStudent.id,
            studentName: editingStudent.name,
            description: `Alterou dados financeiros/status do aluno ${editingStudent.name}: ${changeNotes}`,
            details: {
              previousNextPaymentDate: prevDateStr,
              newNextPaymentDate: newDateStr,
              previousStatus: editingStudent.status,
              newStatus: formData.status,
              previousFee: editingStudent.monthlyFee,
              newFee: formData.monthlyFee
            }
          });
        }

        toast.success("Aluno atualizado!");
      } else {
        await registerStudent(formData);
        toast.success("Aluno cadastrado! Verifique as mensalidades.");
      }
      setIsModalOpen(false);
    } catch (error) {
      toast.error("Erro ao salvar aluno.");
    }
  };

  const studentGraduations = useMemo(() => {
    if (!selectedStudent) return [];
    return graduations.filter(g => g.studentId === selectedStudent.id);
  }, [graduations, selectedStudent]);

  const handleGraduation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent) return;
    
    try {
      await graduateStudent(selectedStudent.id, {
        belt: graduationData.belt,
        stripes: graduationData.stripes,
        notes: graduationData.notes,
        date: graduationData.date,
        instructorName: user?.displayName || 'Admin'
      });

      toast.success("Graduação registrada com sucesso!");
      setIsGraduationModalOpen(false);
      
      setSelectedStudent({
        ...selectedStudent,
        belt: graduationData.belt,
        stripes: graduationData.stripes
      });

    } catch (error) {
      toast.error("Erro ao registrar graduação.");
    }
  };

  const handleCaptureFace = async () => {
    try {
      setIsCapturing(true);
      await loadModels();
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { facingMode } 
      }).catch(async () => {
        return await navigator.mediaDevices.getUserMedia({ video: true });
      });
      
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (error: any) {
      console.error("Error starting camera:", error);
      if (error?.name === "NotAllowedError" || error?.message?.includes("Permission denied")) {
        toast.error("Acesso à câmera negado. Verifique as permissões do seu navegador.");
      } else {
        toast.error("Erro ao acessar a câmera. Verifique se ela está conectada.");
      }
      setIsCapturing(false);
    }
  };

  const takePhoto = async () => {
    if (!videoRef.current) return;
    
    const loadingToast = toast.loading("Analisando rosto...");
    try {
      const detection = await getFaceDescriptor(videoRef.current);
      if (detection) {
        const canvas = document.createElement('canvas');
        canvas.width = videoRef.current.videoWidth;
        canvas.height = videoRef.current.videoHeight;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(videoRef.current, 0, 0);
        const photoData = canvas.toDataURL('image/jpeg');
        
        setFormData({
          ...formData,
          facePhoto: photoData,
          faceDescriptor: JSON.stringify(Array.from(detection.descriptor))
        } as any);
        
        toast.success("Rosto capturado com sucesso!", { id: loadingToast });
        stopCamera();
      } else {
        toast.error("Rosto não detectado. Tente novamente.", { id: loadingToast });
      }
    } catch (error) {
      toast.error("Erro ao processar imagem.", { id: loadingToast });
    }
  };

  const stopCamera = () => {
    if (videoRef.current?.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
      videoRef.current.srcObject = null;
    }
    setIsCapturing(false);
  };

  const toggleCamera = async () => {
    const newMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(newMode);
    
    if (videoRef.current?.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
    }
    
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { facingMode: newMode } 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (error) {
      console.error("Error toggling camera:", error);
      toast.error("Erro ao alternar câmera.");
    }
  };

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error("Por favor, selecione um arquivo de imagem válido.");
      return;
    }

    const loadingToast = toast.loading("Processando foto do aluno...");

    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        const dataUrl = e.target?.result as string;
        if (!dataUrl) {
          toast.error("Erro ao ler arquivo de imagem.", { id: loadingToast });
          return;
        }

        const img = new Image();
        img.onload = async () => {
          const canvas = document.createElement('canvas');
          const maxDim = 800;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > maxDim) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            }
          } else {
            if (height > maxDim) {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
          }

          const resizedDataUrl = canvas.toDataURL('image/jpeg', 0.85);

          let descriptorStr: string | null = null;
          try {
            await loadModels();
            const detection = await getFaceDescriptor(canvas);
            if (detection) {
              descriptorStr = JSON.stringify(Array.from(detection.descriptor));
            }
          } catch (err) {
            console.warn("Extratoc biometria não identificou rosto com precisão no upload:", err);
          }

          setFormData(prev => ({
            ...prev,
            facePhoto: resizedDataUrl,
            faceDescriptor: descriptorStr || prev.faceDescriptor
          }));

          if (descriptorStr) {
            toast.success("Foto carregada e biometria facial reconhecida com sucesso!", { id: loadingToast });
          } else {
            toast.success("Foto do aluno enviada com sucesso!", { id: loadingToast });
          }
        };

        img.onerror = () => {
          toast.error("Erro ao processar imagem.", { id: loadingToast });
        };

        img.src = dataUrl;
      };

      reader.readAsDataURL(file);
    } catch (error) {
      console.error("Erro ao fazer upload da foto:", error);
      toast.error("Erro ao carregar a foto do aluno.", { id: loadingToast });
    } finally {
      if (event.target) event.target.value = '';
    }
  };

  const handleRequestPhotoViaWhatsApp = (student: any) => {
    if (!student?.phone) {
      toast.error("Aluno sem telefone cadastrado.");
      return;
    }

    const message = `Olá ${student.name}, tudo bem? Aqui é da ${gymInfo?.name || 'Academia'}. Estamos atualizando o cadastro dos nossos atletas. Poderia nos enviar uma foto sua de rosto bem nítida (selfie ou foto de frente) para anexarmos ao seu perfil no sistema? Oss!`;

    const encodedMessage = encodeURIComponent(message);
    const phone = student.phone.replace(/\D/g, "");
    window.open(`https://wa.me/55${phone}?text=${encodedMessage}`, "_blank");
  };

  const handleRequestPhotoFromForm = () => {
    if (!formData.phone) {
      toast.error("Informe o telefone do aluno primeiro para solicitar a foto via WhatsApp.");
      return;
    }
    const studentName = formData.name || 'Aluno';
    const message = `Olá ${studentName}, tudo bem? Aqui é da ${gymInfo?.name || 'Academia'}. Estamos atualizando o cadastro dos nossos atletas. Poderia nos enviar uma foto sua de rosto bem nítida (selfie ou foto de frente) para anexarmos ao seu perfil no sistema? Oss!`;
    const encodedMessage = encodeURIComponent(message);
    const phone = formData.phone.replace(/\D/g, "");
    window.open(`https://wa.me/55${phone}?text=${encodedMessage}`, "_blank");
  };

  const handleWhatsAppContact = (student: any) => {
    if (!student?.phone) {
      toast.error("Aluno sem telefone cadastrado.");
      return;
    }

    const overdueCount = getOverdueCount(student);
    const plan = plans.find(p => p.id === student.planId);
    const totalPrice = (plan?.price || 0) * overdueCount;
    let message = `Olá ${student.name}, tudo bem? Aqui é da ${gymInfo?.name || 'Academia'}. Oss!`;

    if (overdueCount > 0) {
      message = `Olá ${student.name}, tudo bem? Identificamos que sua mensalidade do plano ${plan?.name || ''} está em atraso (${overdueCount} ${overdueCount === 1 ? 'mês' : 'meses'}). O valor total pendente é de ${formatCurrency(totalPrice)}. Poderia verificar, por favor? Segue nossa chave PIX para pagamento: [SUA CHAVE PIX AQUI]. Oss!`;
    }

    const encodedMessage = encodeURIComponent(message);
    const phone = student.phone.replace(/\D/g, "");
    window.open(`https://wa.me/55${phone}?text=${encodedMessage}`, "_blank");
  };

  const activeStudentsList = useMemo(() => {
    return students.filter((s: any) => showArchived ? s.status === 'Archived' : s.status !== 'Archived');
  }, [students, showArchived]);

  const incompleteStats = useMemo(() => {
    let totalIncomplete = 0;
    let noPhoto = 0;
    let noPhone = 0;
    let noBirthdate = 0;
    let noDoc = 0;
    let noPlan = 0;
    let noAddress = 0;

    activeStudentsList.forEach((s: any) => {
      const missing = getStudentMissingFields(s);
      if (missing.length > 0) {
        totalIncomplete++;
        missing.forEach(m => {
          if (m.key === 'photo') noPhoto++;
          if (m.key === 'phone') noPhone++;
          if (m.key === 'birthDate') noBirthdate++;
          if (m.key === 'doc') noDoc++;
          if (m.key === 'plan') noPlan++;
          if (m.key === 'address') noAddress++;
        });
      }
    });

    return {
      totalIncomplete,
      noPhoto,
      noPhone,
      noBirthdate,
      noDoc,
      noPlan,
      noAddress
    };
  }, [activeStudentsList]);

  const filteredStudents = students.filter((s: any) => {
    const matchesSearch = (s.name || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
                         (s.email || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
                         (s.phone || "").includes(searchTerm);
    const matchesArchived = showArchived ? s.status === 'Archived' : s.status !== 'Archived';
    const matchesModality = modalityFilter === "Todas" || (s.modalities && s.modalities.includes(modalityFilter));

    const missingFields = getStudentMissingFields(s);
    let matchesMissing = true;

    if (missingInfoFilter === 'incomplete') {
      matchesMissing = missingFields.length > 0;
    } else if (missingInfoFilter === 'no_photo') {
      matchesMissing = missingFields.some(f => f.key === 'photo');
    } else if (missingInfoFilter === 'no_phone') {
      matchesMissing = missingFields.some(f => f.key === 'phone');
    } else if (missingInfoFilter === 'no_birthdate') {
      matchesMissing = missingFields.some(f => f.key === 'birthDate');
    } else if (missingInfoFilter === 'no_doc') {
      matchesMissing = missingFields.some(f => f.key === 'doc');
    } else if (missingInfoFilter === 'no_plan') {
      matchesMissing = missingFields.some(f => f.key === 'plan');
    } else if (missingInfoFilter === 'no_address') {
      matchesMissing = missingFields.some(f => f.key === 'address');
    }

    return matchesSearch && matchesArchived && matchesModality && matchesMissing;
  });

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent || !evaluationNote) return;

    try {
      await addEvaluation({
        studentId: selectedStudent.id,
        professorId: user?.uid || '',
        professorName: user?.displayName || 'Professor',
        note: evaluationNote,
        type: evaluationType,
        date: new Date()
      });
      toast.success("Avaliação salva com sucesso!");
      setEvaluationNote("");
      setIsEvaluationModalOpen(false);
    } catch (err) {
      toast.error("Erro ao salvar avaliação.");
    }
  };

  const studentEvaluations = useMemo(() => {
    if (!selectedStudent) return [];
    return evaluations.filter(e => e.studentId === selectedStudent.id);
  }, [selectedStudent, evaluations]);

  const getOverdueCount = (student: any) => {
    if (!student.nextPaymentDate) return 0;
    
    const plan = plans.find(p => p.id === student.planId);
    const planName = (plan?.name || "").toLowerCase();
    
    // Administrative cases/Gympass that shouldn't be overdue here
    const isSpecialCase = 
      planName.includes('gympass') || 
      planName.includes('total pass') || 
      planName.includes('totalpass') || 
      planName.includes('projeto') ||
      !!student.gympassId;

    if (isSpecialCase) return 0;

    const nextDate = student.nextPaymentDate.toDate ? student.nextPaymentDate.toDate() : new Date(student.nextPaymentDate);
    const now = new Date();
    
    if (isBefore(nextDate, now)) {
      return Math.max(1, differenceInMonths(now, nextDate) + 1);
    }
    return 0;
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in transition-all duration-500">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-2">
        <div className="space-y-1">
          <h1 className="text-3xl sm:text-4xl font-black text-black dark:text-white italic uppercase tracking-tighter">Alunos</h1>
          <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 font-medium">Gerencie o cadastro e a evolução dos seus atletas.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button 
            onClick={() => setShowArchived(!showArchived)}
            className={cn(
              "px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border",
              showArchived 
                ? "bg-rose-50 border-rose-200 text-rose-600 dark:bg-rose-950/30 dark:border-rose-900/40 dark:text-rose-400" 
                : "bg-white border-gray-100 dark:bg-white/5 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/10"
            )}
          >
            {showArchived ? 'Ver Ativos' : 'Arquivados'}
          </button>
          
          {isAdmin && (
            <button 
              onClick={() => { 
                setEditingStudent(null); 
                setDocType('CPF');
                setFormData({
                  name: '',
                  cpf: '',
                  rg: '',
                  email: '',
                  phone: '',
                  messagePhone: '',
                  birthDate: '',
                  cep: '',
                  address: '',
                  number: '',
                  occupation: '',
                  education: '',
                  belt: 'Branca',
                  stripes: 0,
                  status: 'Active',
                  category: 'Adulto',
                  guardianName: '',
                  guardianDoc: '',
                  guardianEmail: '',
                  guardianPhone: '',
                  guardianOccupation: '',
                  facialId: '',
                  monthlyFee: 150,
                  planId: '',
                  gympassId: '',
                  nextPaymentDate: format(new Date(), 'yyyy-MM-dd')
                } as any);
                setIsModalOpen(true); 
              }}
              className="flex-1 sm:flex-none flex items-center justify-center px-6 py-3 text-sm font-black text-white bg-black dark:bg-white dark:text-black rounded-xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all shadow-lg uppercase italic tracking-wider whitespace-nowrap"
            >
              <Plus className="w-4 h-4 mr-2" />
              Novo Aluno
            </button>
          )}
        </div>
      </header>

      <div className="p-6 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-white/5 shadow-sm rounded-[32px]">
        <div className="space-y-4 mb-8">
          <div className="flex flex-col lg:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute w-5 h-5 text-gray-400 left-4 top-1/2 -translate-y-1/2" />
              <input 
                type="text" 
                placeholder="Buscar por nome, email ou telefone..." 
                className="w-full pl-12 pr-4 py-4 bg-gray-50 dark:bg-white/5 border-none rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 transition-all outline-none"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap gap-2 shrink-0 items-center">
              {/* Modalidade Filter */}
              <div className="flex gap-1.5 bg-gray-50 dark:bg-white/5 p-1 rounded-2xl">
                {['Todas', 'Jiu-Jitsu', 'Muay Thai'].map((mod) => (
                  <button
                    key={mod}
                    onClick={() => setModalityFilter(mod)}
                    className={cn(
                      "px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all whitespace-nowrap",
                      modalityFilter === mod
                        ? "bg-black text-white dark:bg-white dark:text-black shadow-sm"
                        : "text-gray-500 hover:text-black dark:hover:text-white"
                    )}
                  >
                    {mod}
                  </button>
                ))}
              </div>

              {/* Main Cadastros Incompletos Toggle Button */}
              <button
                type="button"
                onClick={() => setMissingInfoFilter(prev => prev === 'all' ? 'incomplete' : 'all')}
                className={cn(
                  "px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 border shadow-sm",
                  missingInfoFilter !== 'all'
                    ? "bg-amber-500 text-white border-amber-600 shadow-amber-500/20"
                    : "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/40 hover:bg-amber-100"
                )}
              >
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 group-hover:scale-110 transition-transform" />
                <span>Cadastros Incompletos</span>
                {incompleteStats.totalIncomplete > 0 && (
                  <span className={cn(
                    "px-2 py-0.5 rounded-full text-[10px] font-black",
                    missingInfoFilter !== 'all'
                      ? "bg-white text-amber-900"
                      : "bg-amber-600 text-white"
                  )}>
                    {incompleteStats.totalIncomplete}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Sub-pills for specific missing fields when filtering incomplete registrations */}
          {missingInfoFilter !== 'all' && (
            <div className="p-4 bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-800/40 rounded-2xl space-y-3 animate-in slide-in-from-top-2 duration-300">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-amber-900 dark:text-amber-300 uppercase italic tracking-wider flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5" />
                  Filtrar Pendência Específica:
                </span>
                <button
                  onClick={() => setMissingInfoFilter('all')}
                  className="text-xs font-bold text-amber-700 hover:text-amber-900 dark:text-amber-400 underline"
                >
                  Exibir Todos os Alunos
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setMissingInfoFilter('incomplete')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-bold transition-all border",
                    missingInfoFilter === 'incomplete'
                      ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                      : "bg-white dark:bg-gray-800 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60 hover:bg-amber-100"
                  )}
                >
                  Todas Pendências ({incompleteStats.totalIncomplete})
                </button>

                <button
                  onClick={() => setMissingInfoFilter('no_photo')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5",
                    missingInfoFilter === 'no_photo'
                      ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                      : "bg-white dark:bg-gray-800 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60 hover:bg-amber-100"
                  )}
                >
                  <Camera className="w-3.5 h-3.5" />
                  Sem Foto ({incompleteStats.noPhoto})
                </button>

                <button
                  onClick={() => setMissingInfoFilter('no_phone')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5",
                    missingInfoFilter === 'no_phone'
                      ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                      : "bg-white dark:bg-gray-800 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60 hover:bg-amber-100"
                  )}
                >
                  <Phone className="w-3.5 h-3.5" />
                  Sem Telefone ({incompleteStats.noPhone})
                </button>

                <button
                  onClick={() => setMissingInfoFilter('no_birthdate')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5",
                    missingInfoFilter === 'no_birthdate'
                      ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                      : "bg-white dark:bg-gray-800 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60 hover:bg-amber-100"
                  )}
                >
                  <CalendarIcon className="w-3.5 h-3.5" />
                  Sem Data Nasc. ({incompleteStats.noBirthdate})
                </button>

                <button
                  onClick={() => setMissingInfoFilter('no_doc')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5",
                    missingInfoFilter === 'no_doc'
                      ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                      : "bg-white dark:bg-gray-800 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60 hover:bg-amber-100"
                  )}
                >
                  <FileWarning className="w-3.5 h-3.5" />
                  Sem CPF/RG ({incompleteStats.noDoc})
                </button>

                <button
                  onClick={() => setMissingInfoFilter('no_plan')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5",
                    missingInfoFilter === 'no_plan'
                      ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                      : "bg-white dark:bg-gray-800 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60 hover:bg-amber-100"
                  )}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Sem Plano ({incompleteStats.noPlan})
                </button>

                <button
                  onClick={() => setMissingInfoFilter('no_address')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5",
                    missingInfoFilter === 'no_address'
                      ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                      : "bg-white dark:bg-gray-800 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60 hover:bg-amber-100"
                  )}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Sem Endereço ({incompleteStats.noAddress})
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredStudents.length > 0 ? filteredStudents.map(student => {
            const missingFields = getStudentMissingFields(student);
            return (
            <div key={`student-${student.id}`} className="group p-6 bg-white dark:bg-gray-900 border border-gray-100 dark:border-white/5 rounded-[32px] hover:shadow-xl transition-all relative overflow-hidden flex flex-col justify-between">
              <div>
                <div className="absolute top-0 right-0 p-4 flex flex-col items-end gap-1">
                  <div className={cn(
                    "px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest",
                    student.status === 'Active' ? "bg-emerald-100 text-emerald-700" : 
                    student.status === 'Archived' ? "bg-rose-100 text-rose-700" : "bg-gray-200 text-gray-700"
                  )}>
                    {student.status === 'Active' ? 'Ativo' : student.status === 'Archived' ? 'Arquivado' : 'Inativo'}
                  </div>
                  {getOverdueCount(student) > 0 && (
                    <div className="px-3 py-1 bg-rose-600 text-white rounded-full text-[8px] font-black uppercase tracking-widest flex items-center justify-center gap-1 shadow-sm">
                      <AlertCircle className="w-2.5 h-2.5" />
                      {getOverdueCount(student)} atrasada{getOverdueCount(student) > 1 ? 's' : ''}
                    </div>
                  )}
                  {missingFields.length > 0 && (
                    <div className="px-2.5 py-1 bg-amber-500 text-white rounded-full text-[8px] font-black uppercase tracking-widest flex items-center justify-center gap-1 shadow-sm">
                      <AlertTriangle className="w-2.5 h-2.5" />
                      {missingFields.length} {missingFields.length === 1 ? 'pendência' : 'pendências'}
                    </div>
                  )}
                </div>
                
                <div className="flex items-center gap-4 mb-5 pr-20">
                  <div className="w-16 h-16 rounded-2xl bg-gray-100 dark:bg-white/10 flex items-center justify-center text-2xl font-black text-gray-500 overflow-hidden shadow-inner shrink-0 relative">
                    {student.facePhoto ? (
                      <img src={student.facePhoto} className="w-full h-full object-cover" alt="" />
                    ) : (
                      <span className="uppercase">{student.name.charAt(0)}</span>
                    )}
                    {!student.facePhoto && (
                      <span className="absolute bottom-0 inset-x-0 bg-amber-500 text-white text-[8px] font-black uppercase text-center py-0.5">Sem foto</span>
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-900 dark:text-white leading-tight">{student.name}</h3>
                    <div className="flex flex-col gap-1 mt-1">
                      {(student.modalities || ['Jiu-Jitsu']).includes('Jiu-Jitsu') && (
                        <div className="flex items-center gap-2">
                          <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: getBeltColor(student.belt, belts) }} />
                          <span className="text-[9px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">BJJ: {normalizeBeltName(student.belt)}</span>
                        </div>
                      )}
                      {(student.modalities || []).includes('Muay Thai') && (
                        <div className="flex items-center gap-2">
                          <div className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                          <span className="text-[9px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">MT: {student.muayThaiGraduation || 'Branca'}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 mb-4">
                  <div className="flex items-center justify-between text-gray-600 dark:text-gray-300">
                    <div className="flex items-center gap-2.5 text-xs font-semibold">
                      <Phone className="w-4 h-4 text-gray-400" />
                      <span className={cn(!student.phone && "text-amber-600 italic font-normal")}>{student.phone || 'Sem telefone'}</span>
                    </div>
                    {student.phone && (
                      <div className="flex items-center gap-1.5">
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            handleWhatsAppContact(student);
                          }}
                          className="p-1.5 bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300 rounded-lg hover:bg-emerald-100 transition-colors"
                          title="Mensagem no WhatsApp"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRequestPhotoViaWhatsApp(student);
                          }}
                          className="p-1.5 bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400 rounded-lg hover:bg-amber-100 transition-colors flex items-center gap-1 text-[10px] font-bold"
                          title="Pedir Foto do Aluno via WhatsApp"
                        >
                          <Camera className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 text-xs font-semibold text-gray-600 dark:text-gray-300">
                    <Mail className="w-4 h-4 text-gray-400 shrink-0" />
                    <span className={cn("truncate", !student.email && "text-amber-600 italic font-normal")}>{student.email || 'Sem e-mail'}</span>
                  </div>
                </div>

                {/* Missing Information Tag Box */}
                {missingFields.length > 0 && (
                  <div className="mb-4 p-3 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/40 rounded-2xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-amber-600" />
                        Cadastro Incompleto ({missingFields.length})
                      </span>
                      {(isAdmin || isReceptionist || permissions.students) && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingStudent(student);
                            setDocType(student.rg && !student.cpf ? 'RG' : 'CPF');
                            const studentData = { ...student };
                            if (student.nextPaymentDate?.seconds) {
                              studentData.nextPaymentDate = format(new Date(student.nextPaymentDate.seconds * 1000), 'yyyy-MM-dd');
                            } else if (student.nextPaymentDate instanceof Date) {
                              studentData.nextPaymentDate = format(student.nextPaymentDate, 'yyyy-MM-dd');
                            }
                            setFormData({
                              name: studentData.name || '',
                              cpf: studentData.cpf || '',
                              rg: studentData.rg || '',
                              email: studentData.email || '',
                              phone: studentData.phone || '',
                              messagePhone: studentData.messagePhone || '',
                              birthDate: studentData.birthDate || '',
                              cep: studentData.cep || '',
                              address: studentData.address || '',
                              number: studentData.number || '',
                              occupation: studentData.occupation || '',
                              education: studentData.education || '',
                              belt: studentData.belt || 'Branca',
                              stripes: studentData.stripes || 0,
                              status: studentData.status || 'Active',
                              category: studentData.category || 'Adulto',
                              guardianName: studentData.guardianName || '',
                              guardianDoc: studentData.guardianDoc || '',
                              guardianEmail: studentData.guardianEmail || '',
                              guardianPhone: studentData.guardianPhone || '',
                              guardianOccupation: studentData.guardianOccupation || '',
                              facialId: studentData.facialId || '',
                              monthlyFee: studentData.monthlyFee || 150,
                              planId: studentData.planId || '',
                              gympassId: studentData.gympassId || '',
                              nextPaymentDate: studentData.nextPaymentDate || format(new Date(), 'yyyy-MM-dd'),
                              facePhoto: studentData.facePhoto || null,
                              faceDescriptor: studentData.faceDescriptor || null,
                              modalities: studentData.modalities || ['Jiu-Jitsu']
                            } as any);
                            setIsModalOpen(true);
                          }}
                          className="text-[10px] font-bold text-amber-800 dark:text-amber-300 hover:underline bg-amber-100/80 dark:bg-amber-900/60 px-2 py-0.5 rounded-lg"
                        >
                          Completar Cadastro
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {missingFields.map(f => (
                        <span key={f.key} className="px-2 py-0.5 bg-white dark:bg-gray-800 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800/50 rounded-lg text-[9px] font-bold">
                          {f.label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-6 border-t border-gray-50 dark:border-white/5">
                <div className="flex flex-1 items-center gap-2 min-w-[200px]">
                  <button 
                    onClick={() => { setSelectedStudent(student); setActiveSubTab('info'); }}
                    className="flex-1 py-2 bg-black dark:bg-white dark:text-black text-white text-xs font-bold rounded-xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all text-center"
                  >
                    Detalhes
                  </button>
                  <button 
                    onClick={() => { setSelectedStudent(student); setActiveSubTab('financeiro'); }}
                    className="flex-1 py-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 text-xs font-bold rounded-xl hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-all flex items-center justify-center gap-2 border border-emerald-100/50 dark:border-emerald-800/30"
                  >
                    <DollarSign className="w-3 h-3" />
                    Histórico
                  </button>
                </div>
                {(isAdmin || isReceptionist || permissions.students) && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button 
                      onClick={() => { 
                        setEditingStudent(student); 
                        setDocType(student.rg && !student.cpf ? 'RG' : 'CPF');
                        const studentData = { ...student };
                        if (student.nextPaymentDate?.seconds) {
                          studentData.nextPaymentDate = format(new Date(student.nextPaymentDate.seconds * 1000), 'yyyy-MM-dd');
                        } else if (student.nextPaymentDate instanceof Date) {
                          studentData.nextPaymentDate = format(student.nextPaymentDate, 'yyyy-MM-dd');
                        }
                        setFormData({
                          ...studentData,
                          cpf: studentData.cpf || '',
                          rg: studentData.rg || '',
                        }); 
                        setIsModalOpen(true); 
                      }}
                      className="p-2 bg-gray-50 dark:bg-white/5 text-gray-400 hover:text-black dark:hover:text-white rounded-xl transition-colors"
                      title="Editar Aluno"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={async () => {
                        const newStatus = student.status === 'Archived' ? 'Active' : 'Archived';
                        await updateStudent(student.id, { status: newStatus } as any);
                        toast.success(newStatus === 'Archived' ? "Aluno arquivado" : "Aluno reativado");
                      }}
                      className="p-2 text-gray-400 hover:text-rose-500 transition-colors"
                      title={student.status === 'Archived' ? "Desarquivar Aluno" : "Arquivar Aluno"}
                    >
                      {student.status === 'Archived' ? <RotateCcw className="w-5 h-5" /> : <Archive className="w-5 h-5" />}
                    </button>
                    {student.status === 'Archived' && (
                      <button 
                        onClick={async () => {
                          if (confirm(`Tem certeza que deseja excluir permanentemente o cadastro de ${student.name}? Esta ação não pode ser desfeita.`)) {
                            try {
                              await deleteStudent(student.id);
                              toast.success("Cadastro do aluno excluído permanentemente.");
                            } catch (error) {
                              console.error("Erro ao excluir aluno:", error);
                              toast.error("Erro ao excluir cadastro do aluno.");
                            }
                          }
                        }}
                        className="p-2 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 rounded-xl transition-all flex items-center justify-center border border-rose-100 dark:border-rose-900/40"
                        title="Excluir Aluno"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ); }) : (
            <div className="col-span-full py-20 flex flex-col items-center justify-center text-center bg-white dark:bg-zinc-900 border border-dashed border-gray-200 dark:border-white/10 rounded-[40px]">
              <div className="p-6 bg-gray-50 dark:bg-white/5 rounded-full mb-4">
                {missingInfoFilter !== 'all' ? (
                  <CheckCircle2 className="w-12 h-12 text-emerald-500" />
                ) : (
                  <Users className="w-12 h-12 text-gray-300 dark:text-gray-600" />
                )}
              </div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">
                {missingInfoFilter !== 'all' ? 'Nenhum cadastro com esta pendência!' : 'Nenhum aluno encontrado'}
              </h3>
              <p className="text-sm text-gray-400 max-w-xs mt-2 italic">
                {missingInfoFilter !== 'all' 
                  ? 'Todos os alunos dessa categoria estão com esta informação devidamente cadastrada no sistema.'
                  : 'Não encontramos nenhum aluno para os filtros selecionados ou para o termo de busca.'}
              </p>
              {missingInfoFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setMissingInfoFilter('all')}
                  className="mt-4 px-4 py-2 bg-black text-white dark:bg-white dark:text-black font-bold text-xs rounded-xl hover:opacity-90 transition-opacity"
                >
                  Ver Todos os Alunos
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modal de Detalhes do Aluno */}
      <AnimatePresence>
        {selectedStudent && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSelectedStudent(null)} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
            <motion.div initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }} className="relative w-full max-w-3xl bg-white dark:bg-zinc-900 border border-transparent dark:border-white/10 rounded-[40px] shadow-2xl overflow-hidden">
              <div className="p-8 max-h-[90vh] overflow-y-auto custom-scrollbar">
                <div className="flex items-center justify-between mb-8">
                  <div className="flex items-center gap-4">
                    <div className="w-20 h-20 rounded-[28px] bg-gray-100 dark:bg-white/10 flex items-center justify-center text-3xl font-black text-gray-400 dark:text-gray-500 overflow-hidden shadow-inner">
                      {selectedStudent.facePhoto ? <img src={selectedStudent.facePhoto} className="w-full h-full object-cover" alt="" /> : selectedStudent.name.charAt(0)}
                    </div>
                    <div>
                      <h2 className="text-3xl font-black text-black dark:text-white italic uppercase tracking-tighter leading-tight">{selectedStudent.name}</h2>
                      <div className="flex flex-wrap gap-4 mt-2">
                        {(selectedStudent.modalities || ['Jiu-Jitsu']).includes('Jiu-Jitsu') && (
                          <div className="flex items-center gap-2">
                            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: getBeltColor(selectedStudent.belt, belts) }} />
                            <div className="flex flex-col">
                              <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-none">Jiu-Jitsu</span>
                              <span className="text-xs font-bold text-gray-900 dark:text-gray-100">{normalizeBeltName(selectedStudent.belt)} • {selectedStudent.stripes} Graus</span>
                            </div>
                          </div>
                        )}
                        {(selectedStudent.modalities || []).includes('Muay Thai') && (
                          <div className="flex items-center gap-2">
                            <div className="w-3 h-3 rounded-full bg-rose-500" />
                            <div className="flex flex-col">
                              <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-none">Muay Thai</span>
                              <span className="text-xs font-bold text-gray-900 dark:text-gray-100">{selectedStudent.muayThaiGraduation || 'Branca'}</span>
                            </div>
                          </div>
                        )}
                        {selectedStudent.phone && (
                          <button
                            type="button"
                            onClick={() => handleRequestPhotoViaWhatsApp(selectedStudent)}
                            className="px-3 py-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 rounded-xl text-[10px] font-bold flex items-center gap-1.5 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors border border-emerald-200/50 dark:border-emerald-800/40"
                            title="Pedir foto pelo WhatsApp"
                          >
                            <Camera className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            Pedir Foto via WhatsApp
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <button onClick={() => setSelectedStudent(null)} className="p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-full transition-colors text-gray-500 dark:text-gray-400">
                    <X className="w-6 h-6" />
                  </button>
                </div>

                <div className="flex gap-4 border-b border-gray-100 dark:border-white/10 pb-4 mb-6">
                  <button 
                    onClick={() => setActiveSubTab('info')}
                    className={cn(
                      "px-4 py-2 rounded-xl font-bold text-sm transition-all",
                      activeSubTab === 'info' ? "bg-black text-white dark:bg-white dark:text-black shadow-sm" : "text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5"
                    )}
                  >
                    Informações
                  </button>
                  <button 
                    onClick={() => setActiveSubTab('evaluations')}
                    className={cn(
                      "px-4 py-2 rounded-xl font-bold text-sm transition-all",
                      activeSubTab === 'evaluations' ? "bg-black text-white dark:bg-white dark:text-black shadow-sm" : "text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5"
                    )}
                  >
                    Avaliações Técnicas
                  </button>
                  <button 
                    onClick={() => setActiveSubTab('graduations')}
                    className={cn(
                      "px-4 py-2 rounded-xl font-bold text-sm transition-all",
                      activeSubTab === 'graduations' ? "bg-black text-white dark:bg-white dark:text-black shadow-sm" : "text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5"
                    )}
                  >
                    Graduações
                  </button>
                  <button 
                    onClick={() => setActiveSubTab('financeiro')}
                    className={cn(
                      "px-4 py-2 rounded-xl font-bold text-sm transition-all",
                      activeSubTab === 'financeiro' ? "bg-black text-white dark:bg-white dark:text-black shadow-sm" : "text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5"
                    )}
                  >
                    Financeiro
                  </button>
                </div>

                {activeSubTab === 'info' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-6">
                      <div>
                        <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Graduação Atual</h4>
                        <div className="p-6 bg-black rounded-3xl text-white flex items-center justify-between relative overflow-hidden group">
                          <div className="relative z-10">
                            <h5 className="text-2xl font-black italic uppercase tracking-tighter">{normalizeBeltName(selectedStudent.belt)}</h5>
                            <p className="text-gray-400 text-xs font-bold uppercase tracking-widest">{selectedStudent.stripes} Graus</p>
                          </div>
                          <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center border border-white/20 relative z-10 transition-transform group-hover:scale-110">
                            <Award className="w-6 h-6 text-white" />
                          </div>
                          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-32 h-32 bg-white/5 rounded-full blur-3xl" />
                        </div>
                      </div>

                      <div>
                        <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Dados de Contato e Documentos</h4>
                        <div className="space-y-3">
                          {selectedStudent.cpf && (
                            <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
                              <div className="w-8 h-8 rounded-lg bg-gray-100 dark:bg-white/10 flex items-center justify-center font-black text-[10px] text-gray-700 dark:text-gray-300">
                                CPF
                              </div>
                              <span>CPF: <strong className="text-gray-900 dark:text-white font-semibold">{selectedStudent.cpf}</strong></span>
                            </div>
                          )}
                          {selectedStudent.rg && (
                            <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
                              <div className="w-8 h-8 rounded-lg bg-gray-100 dark:bg-white/10 flex items-center justify-center font-black text-[10px] text-gray-700 dark:text-gray-300">
                                RG
                              </div>
                              <span>RG: <strong className="text-gray-900 dark:text-white font-semibold">{selectedStudent.rg}</strong></span>
                            </div>
                          )}
                          <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
                            <div className="w-8 h-8 rounded-lg bg-gray-50 dark:bg-white/5 flex items-center justify-center text-gray-400">
                              <Mail className="w-4 h-4" />
                            </div>
                            {selectedStudent.email || 'Não informado'}
                          </div>
                          <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
                            <div className="w-8 h-8 rounded-lg bg-gray-50 dark:bg-white/5 flex items-center justify-center text-gray-400">
                              <Phone className="w-4 h-4" />
                            </div>
                            {selectedStudent.phone || 'Não informado'}
                          </div>
                          {selectedStudent.messagePhone && (
                            <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
                              <div className="w-8 h-8 rounded-lg bg-gray-50 dark:bg-white/5 flex items-center justify-center text-gray-400">
                                <MessageSquare className="w-4 h-4" />
                              </div>
                              Recados: {selectedStudent.messagePhone}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Escolaridade</h4>
                          <p className="text-sm text-gray-700 dark:text-gray-200">{selectedStudent.education || 'Não informado'}</p>
                        </div>
                        {selectedStudent.occupation && (
                          <div>
                            <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Profissão</h4>
                            <p className="text-sm text-gray-700 dark:text-gray-200">{selectedStudent.occupation}</p>
                          </div>
                        )}
                      </div>

                      <div>
                        <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Endereço</h4>
                        <p className="text-sm text-gray-700 dark:text-gray-200">
                          {selectedStudent.address || 'Não informado'}
                          {selectedStudent.number ? `, ${selectedStudent.number}` : ''}
                          {selectedStudent.cep && ` - CEP: ${selectedStudent.cep}`}
                        </p>
                      </div>

                      {selectedStudent.guardianName && (
                        <div className="p-4 bg-blue-50 dark:bg-blue-950/30 rounded-2xl border border-blue-100 dark:border-blue-900/40">
                          <h4 className="text-[10px] font-bold text-blue-400 uppercase tracking-widest mb-2">Responsável</h4>
                          <div className="space-y-1">
                            <p className="text-sm font-bold text-blue-900 dark:text-blue-200">{selectedStudent.guardianName}</p>
                            <p className="text-xs text-blue-700 dark:text-blue-300">{selectedStudent.guardianPhone}</p>
                            {selectedStudent.guardianOccupation && (
                              <p className="text-[10px] text-blue-600 dark:text-blue-400 font-medium uppercase tracking-wider">Profissão: {selectedStudent.guardianOccupation}</p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-6">
                      <div>
                        <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Plano e Pagamento</h4>
                        <div className="p-4 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-100 dark:border-white/10">
                          <p className="text-sm font-bold text-gray-900 dark:text-white">{plans.find(p => p.id === selectedStudent.planId)?.name || 'Sem plano'}</p>
                          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                        Vencimento: {selectedStudent.nextPaymentDate ? (
                          selectedStudent.nextPaymentDate.seconds 
                            ? format(new Date(selectedStudent.nextPaymentDate.seconds * 1000), 'dd/MM/yyyy')
                            : (selectedStudent.nextPaymentDate instanceof Date 
                                ? format(selectedStudent.nextPaymentDate, 'dd/MM/yyyy')
                                : format(new Date(selectedStudent.nextPaymentDate), 'dd/MM/yyyy'))
                        ) : 'N/A'}
                      </p>
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <button 
                          onClick={() => { 
                            setSelectedStudent(null); 
                            setEditingStudent(selectedStudent); 
                            setDocType(selectedStudent.rg && !selectedStudent.cpf ? 'RG' : 'CPF');
                            const sData = { ...selectedStudent };
                            if (sData.nextPaymentDate?.seconds) {
                              sData.nextPaymentDate = format(new Date(sData.nextPaymentDate.seconds * 1000), 'yyyy-MM-dd');
                            } else if (sData.nextPaymentDate instanceof Date) {
                              sData.nextPaymentDate = format(sData.nextPaymentDate, 'yyyy-MM-dd');
                            }
                            setFormData({
                              ...sData,
                              cpf: sData.cpf || '',
                              rg: sData.rg || '',
                            }); 
                            setIsModalOpen(true); 
                          }}
                          className="flex-1 py-3 bg-black dark:bg-white dark:text-black text-white font-bold rounded-xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all text-sm flex items-center justify-center gap-2 shadow-sm"
                        >
                          <Edit2 className="w-4 h-4" />
                          Editar Cadastro
                        </button>
                      </div>
                    </div>
                  </div>
                ) : activeSubTab === 'evaluations' ? (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between">
                      <h4 className="text-lg font-bold text-gray-900 dark:text-white">Histórico de Avaliações</h4>
                      <button 
                        onClick={() => setIsEvaluationModalOpen(true)}
                        className="px-4 py-2 bg-black dark:bg-white dark:text-black text-white font-bold rounded-xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all text-xs flex items-center gap-2 shadow-sm"
                      >
                        <Plus className="w-4 h-4" />
                        Nova Observação
                      </button>
                    </div>

                    <div className="space-y-4 max-h-[400px] overflow-y-auto pr-2">
                      {studentEvaluations.length > 0 ? studentEvaluations.map(eval_ => (
                        <div key={`eval-${eval_.id}`} className="p-4 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-100 dark:border-white/10 relative group">
                          <div className="flex items-center justify-between mb-2">
                            <span className={cn(
                              "px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-widest",
                              eval_.type === 'Technical' ? "bg-blue-100 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300" : 
                              eval_.type === 'Behavioral' ? "bg-purple-100 dark:bg-purple-950/40 text-purple-600 dark:text-purple-300" : "bg-gray-200 dark:bg-zinc-800 text-gray-600 dark:text-gray-300"
                            )}>
                              {eval_.type}
                            </span>
                            <span className="text-[10px] text-gray-400 font-bold">
                              {eval_.date?.seconds ? format(new Date(eval_.date.seconds * 1000), 'dd/MM/yyyy HH:mm') : 
                               (eval_.date instanceof Date ? format(eval_.date, 'dd/MM/yyyy HH:mm') : 'N/A')}
                            </span>
                          </div>
                          <p className="text-sm text-gray-700 dark:text-gray-200 leading-relaxed">{eval_.note}</p>
                          <p className="mt-2 text-[10px] text-gray-400 font-bold italic">— Prof. {eval_.professorName}</p>
                          
                          {isAdmin && (
                            <button 
                              onClick={async () => {
                                if (confirm("Excluir esta observação?")) {
                                  await deleteEvaluation(eval_.id);
                                  toast.success("Observação excluída.");
                                }
                              }}
                              className="absolute top-4 right-4 p-1 text-gray-300 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )) : (
                        <div className="text-center py-12 bg-gray-50 dark:bg-white/5 rounded-[32px] border border-dashed border-gray-200 dark:border-white/10">
                          <MessageSquare className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
                          <p className="text-sm text-gray-400 italic">Nenhuma observação técnica registrada.</p>
                        </div>
                      )}
                    </div>
                  </div>
                ) : activeSubTab === 'graduations' ? (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between">
                      <h4 className="text-lg font-bold text-gray-900 dark:text-white">Linha do Tempo de Graduação</h4>
                      <button 
                        onClick={() => {
                          setGraduationData({
                            belt: selectedStudent.belt,
                            stripes: selectedStudent.stripes,
                            notes: '',
                            date: format(new Date(), 'yyyy-MM-dd')
                          });
                          setIsGraduationModalOpen(true);
                        }}
                        className="px-4 py-2 bg-black dark:bg-white dark:text-black text-white font-bold rounded-xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all text-xs flex items-center gap-2 shadow-sm"
                      >
                        <Award className="w-4 h-4" />
                        Nova Graduação
                      </button>
                    </div>

                    <div className="relative space-y-6 before:absolute before:inset-y-0 before:left-4 before:w-0.5 before:bg-gray-100 dark:before:bg-white/10 pb-4">
                      {studentGraduations.length > 0 ? studentGraduations.map((grad, idx) => (
                        <div key={`grad-${grad.id}`} className="relative pl-12 group">
                          <div className={cn(
                            "absolute left-2.5 top-1.5 w-3 h-3 rounded-full border-2 border-white dark:border-zinc-900 shadow-sm z-10 transition-transform group-hover:scale-125",
                            idx === 0 ? "bg-black dark:bg-white" : "bg-gray-300 dark:bg-zinc-700"
                          )} />
                          <div className="p-5 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-100 dark:border-white/10 space-y-2 transition-all group-hover:bg-white dark:group-hover:bg-zinc-800/80 group-hover:shadow-xl group-hover:shadow-black/5">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-black text-black dark:text-white uppercase italic tracking-tighter">{grad.belt}</span>
                                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">• {grad.stripes} Graus</span>
                              </div>
                              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">
                                {grad.date?.seconds ? format(new Date(grad.date.seconds * 1000), 'dd MMM yyyy', { locale: ptBR }) :
                                 (grad.date ? format(new Date(grad.date), 'dd MMM yyyy', { locale: ptBR }) : 'N/A')}
                              </span>
                            </div>
                            {grad.notes && <p className="text-xs text-gray-600 dark:text-gray-300 italic leading-relaxed">"{grad.notes}"</p>}
                            <p className="text-[9px] text-gray-400 font-bold uppercase tracking-tighter">— Prof. {grad.instructorName}</p>
                          </div>
                        </div>
                      )) : (
                        <div className="text-center py-12 bg-gray-50 dark:bg-white/5 rounded-[32px] border border-dashed border-gray-200 dark:border-white/10 ml-12">
                          <Award className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
                          <p className="text-sm text-gray-400 italic">Nenhum histórico de graduação registrado.</p>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="p-5 bg-emerald-100 dark:bg-emerald-950/40 rounded-[28px] border border-emerald-200 dark:border-emerald-800/30">
                        <p className="text-[10px] font-black text-emerald-800 dark:text-emerald-300 uppercase tracking-widest mb-1">Pagamentos Realizados</p>
                        <p className="text-2xl font-black text-emerald-900 dark:text-emerald-200 italic tracking-tighter">
                          {formatCurrency(payments.filter(p => p.studentId === selectedStudent.id && (p.status === 'Paid' || p.status === 'paid')).reduce((acc, curr) => acc + Number(curr.amount), 0))}
                        </p>
                      </div>
                      <div className="p-5 bg-rose-100 dark:bg-rose-950/40 rounded-[28px] border border-rose-200 dark:border-rose-800/30">
                        <p className="text-[10px] font-black text-rose-800 dark:text-rose-300 uppercase tracking-widest mb-1">Pendências/Atrasos</p>
                        <p className="text-2xl font-black text-rose-900 dark:text-rose-200 italic tracking-tighter">
                          {formatCurrency(
                            payments.filter(p => p.studentId === selectedStudent.id && (p.status === 'Pending' || p.status === 'pending')).reduce((acc, curr) => acc + Number(curr.amount), 0) +
                            installments.filter(i => i.studentId === selectedStudent.id && i.status === 'pending').reduce((acc, curr) => acc + Number(curr.amount), 0)
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <h4 className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-widest px-2">Histórico de Mensalidades</h4>
                      <div className="space-y-2 text-gray-700 dark:text-gray-200">
                        {payments.filter(p => p.studentId === selectedStudent.id).length > 0 ? (
                          payments
                            .filter(p => p.studentId === selectedStudent.id)
                            .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
                            .map(pay => (
                              <div key={`payment-${pay.id}`} className="flex items-center justify-between p-4 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-100 dark:border-white/10 font-medium">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-lg bg-white dark:bg-white/10 flex items-center justify-center text-gray-500 dark:text-gray-300 shadow-sm">
                                    <CreditCard className="w-4 h-4" />
                                  </div>
                                  <div>
                                    <p className="text-sm font-bold text-gray-900 dark:text-white">{pay.period}</p>
                                    <p className="text-[10px] text-gray-500 dark:text-gray-400 font-bold uppercase">{pay.planName || 'Plano Personalizado'} • {pay.method}</p>
                                  </div>
                                </div>
                                <div className="text-right">
                                  <p className="text-sm font-black text-gray-900 dark:text-white">{formatCurrency(pay.amount)}</p>
                                  <span className={cn(
                                    "text-[9px] font-black uppercase tracking-tighter px-2 py-0.5 rounded-full",
                                    (pay.status === 'Paid' || pay.status === 'paid') ? "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300" : "bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300"
                                  )}>
                                    {(pay.status === 'Paid' || pay.status === 'paid') ? 'Pago' : 'Pendente'}
                                  </span>
                                </div>
                              </div>
                            ))
                        ) : (
                          <p className="text-xs text-gray-400 italic text-center py-4">Nenhuma mensalidade registrada.</p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-4">
                      <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest px-2">Parcelas de Vendas (Estoque)</h4>
                      <div className="space-y-2">
                        {installments.filter(i => i.studentId === selectedStudent.id).length > 0 ? (
                          installments
                            .filter(i => i.studentId === selectedStudent.id)
                            .sort((a, b) => (a.dueDate?.seconds || 0) - (b.dueDate?.seconds || 0))
                            .map(inst => {
                              const isOverdue = inst.status === 'pending' && inst.dueDate?.seconds && new Date(inst.dueDate.seconds * 1000) < new Date();
                              return (
                                <div key={`installment-${inst.id}`} className="flex items-center justify-between p-4 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-100 dark:border-white/10">
                                  <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-lg bg-white dark:bg-white/10 flex items-center justify-center text-gray-400 dark:text-gray-300 shadow-sm">
                                      <ShoppingCart className="w-4 h-4" />
                                    </div>
                                    <div>
                                      <p className="text-sm font-bold text-gray-900 dark:text-white">{inst.productName}</p>
                                      <p className="text-[10px] text-gray-400 font-bold uppercase">
                                        Vencimento: {inst.dueDate?.seconds ? format(new Date(inst.dueDate.seconds * 1000), 'dd/MM/yyyy') : 'N/A'} • {inst.installmentNumber}/{inst.totalInstallments}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="text-right">
                                    <p className="text-sm font-black text-gray-900 dark:text-white">{formatCurrency(inst.amount)}</p>
                                    <span className={cn(
                                      "text-[9px] font-black uppercase tracking-tighter px-2 py-0.5 rounded-full",
                                      inst.status === 'paid' ? "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300" : 
                                      isOverdue ? "bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300" : "bg-amber-100 dark:bg-amber-950/40 text-amber-600 dark:text-amber-300"
                                    )}>
                                      {inst.status === 'paid' ? 'Pago' : isOverdue ? 'Atrasado' : 'Pendente'}
                                    </span>
                                  </div>
                                </div>
                              );
                            })
                        ) : (
                          <p className="text-xs text-gray-400 italic text-center py-4">Nenhuma parcela registrada.</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal de Graduação */}
      <AnimatePresence>
        {isGraduationModalOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsGraduationModalOpen(false)} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
            <motion.div initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }} className="relative w-full max-w-md bg-white dark:bg-zinc-900 border border-transparent dark:border-white/10 rounded-[40px] shadow-2xl overflow-hidden">
              <div className="p-8">
                <div className="flex items-center justify-between mb-8">
                  <div>
                    <h2 className="text-2xl font-black text-black dark:text-white italic uppercase tracking-tighter">Registrar Graduação</h2>
                    <p className="text-gray-500 dark:text-gray-400 font-medium">Atualize a faixa e o grau do aluno.</p>
                  </div>
                  <button onClick={() => setIsGraduationModalOpen(false)} className="p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-full transition-colors text-gray-500 dark:text-gray-400">
                    <X className="w-6 h-6" />
                  </button>
                </div>

                <form onSubmit={handleGraduation} className="space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-2">Nova Faixa</label>
                      <select 
                        required
                        className="w-full px-4 py-3 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-sm font-bold text-gray-900 dark:text-white"
                        value={graduationData.belt}
                        onChange={(e) => setGraduationData({ ...graduationData, belt: e.target.value })}
                      >
                        {belts
                          .filter((b: any) => {
                            if (!selectedStudent?.category) return true;
                            const cats: string[] = Array.isArray(b.categories) && b.categories.length > 0
                              ? b.categories
                              : (b.category ? b.category.split('/').map((c: string) => c.trim()).filter(Boolean) : []);
                            if (cats.length === 0) return true;
                            if (cats.some(c => ['todas', 'ambas', 'todas / ambas'].includes(c.toLowerCase()))) return true;
                            const catLower = (selectedStudent.category || '').toLowerCase();
                            if (cats.some(c => c.toLowerCase() === catLower)) return true;
                            if (catLower.includes('adulto') && cats.some(c => c.toLowerCase().includes('adulto'))) return true;
                            if ((catLower.includes('infantil') || catLower.includes('kids') || catLower.includes('teen')) && cats.some(c => ['kids', 'infantil', 'juvenil'].includes(c.toLowerCase()))) return true;
                            if (catLower.includes('juvenil') && cats.some(c => ['juvenil', 'adulto'].includes(c.toLowerCase()))) return true;
                            return false;
                          })
                          .map((b: any, index: number) => (
                            <option key={`grad-belt-${b.id}-${index}`} value={b.name} className="dark:bg-zinc-900">{normalizeBeltName(b.name)}</option>
                          ))
                        }
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-2">Graus (0-4)</label>
                      <input 
                        required
                        type="number"
                        min="0"
                        max="4"
                        className="w-full px-4 py-3 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-sm font-bold text-gray-900 dark:text-white"
                        value={graduationData.stripes}
                        onChange={(e) => setGraduationData({ ...graduationData, stripes: parseInt(e.target.value) })}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-2">Data da Promoção</label>
                    <input 
                      required
                      type="date"
                      className="w-full px-4 py-3 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-sm font-bold text-gray-900 dark:text-white"
                      value={graduationData.date}
                      onChange={(e) => setGraduationData({ ...graduationData, date: e.target.value })}
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-2">Observações / Notas</label>
                    <textarea 
                      className="w-full px-4 py-3 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-sm min-h-[100px] resize-none text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600"
                      placeholder="Ex: Ótima performance no exame..."
                      value={graduationData.notes}
                      onChange={(e) => setGraduationData({ ...graduationData, notes: e.target.value })}
                    ></textarea>
                  </div>

                  <button 
                    type="submit"
                    className="w-full py-4 bg-black dark:bg-white dark:text-black text-white font-bold rounded-2xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all shadow-lg active:scale-95"
                  >
                    Confirmar Promoção
                  </button>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal de Aluno */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-2xl bg-white dark:bg-zinc-900 border border-transparent dark:border-white/10 rounded-[40px] shadow-2xl overflow-hidden"
            >
              <div className="p-6 sm:p-8 max-h-[90vh] overflow-y-auto custom-scrollbar">
                <div className="flex items-center justify-between mb-8">
                  <div>
                    <h2 className="text-2xl sm:text-3xl font-black text-black dark:text-white italic uppercase tracking-tighter">
                      {editingStudent ? 'Editar Aluno' : 'Novo Aluno'}
                    </h2>
                    <p className="text-gray-500 dark:text-gray-400 font-medium">Preencha os dados do membro.</p>
                  </div>
                  <button onClick={() => setIsModalOpen(false)} className="p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-full transition-colors text-gray-500 dark:text-gray-400">
                    <X className="w-6 h-6" />
                  </button>
                </div>

                <form onSubmit={handleAddStudent} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Nome Completo</label>
                      <input 
                        type="text" 
                        required
                        placeholder="Ex: João da Silva"
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all font-semibold text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between ml-2">
                        <label className="text-xs font-black uppercase tracking-widest text-gray-400">
                          Documento ({docType})
                        </label>
                        <div className="flex items-center bg-gray-100 dark:bg-zinc-800 p-0.5 rounded-lg text-[10px] font-black uppercase">
                          <button
                            type="button"
                            onClick={() => {
                              setDocType('CPF');
                              if (formData.rg && !formData.cpf) {
                                setFormData(prev => ({ ...prev, cpf: maskCPF(prev.rg), rg: '' }));
                              }
                            }}
                            className={cn(
                              "px-2.5 py-1 rounded-md transition-all cursor-pointer",
                              docType === 'CPF'
                                ? "bg-black text-white shadow-sm dark:bg-white dark:text-black font-black"
                                : "text-gray-500 hover:text-black dark:text-gray-400 dark:hover:text-white"
                            )}
                          >
                            CPF
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDocType('RG');
                              if (formData.cpf && !formData.rg) {
                                setFormData(prev => ({ ...prev, rg: prev.cpf.replace(/\D/g, ''), cpf: '' }));
                              }
                            }}
                            className={cn(
                              "px-2.5 py-1 rounded-md transition-all cursor-pointer",
                              docType === 'RG'
                                ? "bg-black text-white shadow-sm dark:bg-white dark:text-black font-black"
                                : "text-gray-500 hover:text-black dark:text-gray-400 dark:hover:text-white"
                            )}
                          >
                            RG
                          </button>
                        </div>
                      </div>
                      <input 
                        type="text" 
                        placeholder={docType === 'CPF' ? "000.000.000-00" : "Digite o RG"}
                        maxLength={docType === 'CPF' ? 14 : 20}
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all font-semibold text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600"
                        value={docType === 'CPF' ? formData.cpf : formData.rg}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (docType === 'CPF') {
                            setFormData({ ...formData, cpf: maskCPF(val), rg: '' });
                          } else {
                            setFormData({ ...formData, rg: val, cpf: '' });
                          }
                        }}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Email (Opcional)</label>
                      <input 
                        type="email" 
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all font-semibold text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                       <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Gympass ID (Opcional)</label>
                       <input 
                        type="text" 
                        placeholder="Ex: 000123456"
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all font-semibold text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600"
                        value={formData.gympassId}
                        onChange={(e) => setFormData({ ...formData, gympassId: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Telefone</label>
                      <input 
                        type="text" 
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: maskPhone(e.target.value) })}
                      />
                    </div>
                    <div className="space-y-2">
                       <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Telefone de Recados</label>
                       <input 
                        type="text" 
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white"
                        value={formData.messagePhone}
                        onChange={(e) => setFormData({ ...formData, messagePhone: maskPhone(e.target.value) })}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">CEP</label>
                      <input 
                        type="text" 
                        placeholder="00000-000"
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600"
                        value={formData.cep}
                        onChange={(e) => {
                          const val = maskCEP(e.target.value);
                          setFormData({ ...formData, cep: val });
                          if (val.replace(/\D/g, '').length === 8) {
                            handleCEPLookup(val);
                          }
                        }}
                        onBlur={(e) => handleCEPLookup(e.target.value)}
                      />
                    </div>
                    <div className="md:col-span-1 space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Rua / Logradouro</label>
                      <input 
                        type="text" 
                        placeholder="Ex: Rua das Flores"
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600"
                        value={formData.address}
                        onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      />
                    </div>
                    <div className="md:col-span-1 space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Número</label>
                      <input 
                        type="text" 
                        placeholder="Ex: 123"
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600"
                        value={(formData as any).number || ''}
                        onChange={(e) => setFormData({ ...formData, number: e.target.value } as any)}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Escolaridade</label>
                      <select 
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all appearance-none font-semibold text-gray-900 dark:text-white"
                        value={formData.education}
                        onChange={(e) => setFormData({ ...formData, education: e.target.value })}
                      >
                        <option value="" className="dark:bg-zinc-900">Selecione</option>
                        <option value="Ensino Fundamental Incompleto" className="dark:bg-zinc-900">Ensino Fundamental Incompleto</option>
                        <option value="Ensino Fundamental Completo" className="dark:bg-zinc-900">Ensino Fundamental Completo</option>
                        <option value="Ensino Médio Incompleto" className="dark:bg-zinc-900">Ensino Médio Incompleto</option>
                        <option value="Ensino Médio Completo" className="dark:bg-zinc-900">Ensino Médio Completo</option>
                        <option value="Ensino Superior Incompleto" className="dark:bg-zinc-900">Ensino Superior Incompleto</option>
                        <option value="Ensino Superior Completo" className="dark:bg-zinc-900">Ensino Superior Completo</option>
                        <option value="Pós-graduação" className="dark:bg-zinc-900">Pós-graduação</option>
                      </select>
                    </div>
                    {!isMinor && (
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Profissão (Opcional)</label>
                        <input 
                          type="text" 
                          className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all font-semibold text-gray-900 dark:text-white"
                          value={formData.occupation}
                          onChange={(e) => setFormData({ ...formData, occupation: e.target.value })}
                        />
                      </div>
                    )}
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Categoria</label>
                      <select 
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all appearance-none font-semibold text-gray-900 dark:text-white"
                        value={formData.category}
                        onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      >
                        {availableCategoryOptions.map(cat => (
                          <option key={cat} value={cat} className="dark:bg-zinc-900">
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Data de Nascimento</label>
                      <input 
                        type="date" 
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all font-semibold text-gray-900 dark:text-white"
                        value={formData.birthDate}
                        onChange={(e) => {
                          const dateVal = e.target.value;
                          let autoCategory = formData.category;
                          if (dateVal) {
                            const birth = new Date(dateVal);
                            const today = new Date();
                            let age = today.getFullYear() - birth.getFullYear();
                            const m = today.getMonth() - birth.getMonth();
                            if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
                              age--;
                            }
                            if (age >= 18) {
                              autoCategory = 'Adulto';
                            } else if (age >= 16) {
                              autoCategory = 'Juvenil';
                            } else {
                              autoCategory = 'Infantil';
                            }
                          }
                          setFormData({ ...formData, birthDate: dateVal, category: autoCategory });
                        }}
                      />
                    </div>
                    <div className="md:col-span-2 space-y-4">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Modalidades Praticadas</label>
                      <div className="flex flex-wrap gap-3">
                        {['Jiu-Jitsu', 'Muay Thai'].map(mod => {
                          const isSelected = (formData.modalities || []).includes(mod);
                          return (
                            <button
                              key={mod}
                              type="button"
                              onClick={() => {
                                const current = formData.modalities || [];
                                const next = isSelected 
                                  ? current.filter(m => m !== mod)
                                  : [...current, mod];
                                if (next.length === 0) return; // Must have at least one
                                setFormData({ ...formData, modalities: next });
                              }}
                              className={cn(
                                "px-6 py-3 rounded-2xl text-sm font-bold transition-all border-2",
                                isSelected 
                                  ? "bg-black text-white border-black shadow-lg dark:bg-white dark:text-black dark:border-white" 
                                  : "bg-white dark:bg-white/5 text-gray-400 border-gray-100 dark:border-white/10 hover:border-gray-200 dark:hover:border-white/20"
                              )}
                            >
                              {mod}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {(formData.modalities || []).includes('Jiu-Jitsu') && (
                      <>
                        <div className="space-y-2">
                          <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Faixa Jiu-Jitsu</label>
                          <select 
                            className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all appearance-none text-gray-900 dark:text-white"
                            value={formData.belt}
                            onChange={(e) => setFormData({ ...formData, belt: e.target.value })}
                          >
                        {belts
                          .filter((b: any) => {
                            if (!formData.category) return true;
                            const cats: string[] = Array.isArray(b.categories) && b.categories.length > 0
                              ? b.categories
                              : (b.category ? b.category.split('/').map((c: string) => c.trim()).filter(Boolean) : []);
                            if (cats.length === 0) return true;
                            if (cats.some(c => ['todas', 'ambas', 'todas / ambas'].includes(c.toLowerCase()))) return true;
                            const catLower = (formData.category || '').toLowerCase();
                            if (cats.some(c => c.toLowerCase() === catLower)) return true;
                            if (catLower.includes('adulto') && cats.some(c => c.toLowerCase().includes('adulto'))) return true;
                            if ((catLower.includes('infantil') || catLower.includes('kids') || catLower.includes('teen')) && cats.some(c => ['kids', 'infantil', 'juvenil'].includes(c.toLowerCase()))) return true;
                            if (catLower.includes('juvenil') && cats.some(c => ['juvenil', 'adulto'].includes(c.toLowerCase()))) return true;
                            return false;
                          })
                          .map((b: any, index: number) => (
                            <option key={`form-belt-${b.id}-${index}`} value={b.name} className="dark:bg-zinc-900">{normalizeBeltName(b.name)}</option>
                          ))
                        }
                          </select>
                        </div>
                        <div className="space-y-2">
                          <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Graus (Jiu-Jitsu)</label>
                          <input 
                            type="number" 
                            min="0" max="4"
                            className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white"
                            value={formData.stripes}
                            onChange={(e) => setFormData({ ...formData, stripes: parseInt(e.target.value) })}
                          />
                        </div>
                      </>
                    )}

                    {(formData.modalities || []).includes('Muay Thai') && (
                      <div className="space-y-2 md:col-span-2">
                        <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Graduação Muay Thai (Kruang)</label>
                        <select 
                          className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all appearance-none text-gray-900 dark:text-white"
                          value={formData.muayThaiGraduation}
                          onChange={(e) => setFormData({ ...formData, muayThaiGraduation: e.target.value })}
                        >
                          {muayThaiGraduations.map(g => (
                            <option key={g} value={g} className="dark:bg-zinc-900">{g}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Plano</label>
                      <select 
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all appearance-none text-gray-900 dark:text-white"
                        value={formData.planId}
                        onChange={(e) => setFormData({ ...formData, planId: e.target.value })}
                      >
                        <option value="" className="dark:bg-zinc-900">Selecione um plano</option>
                        {plans.map(p => (
                          <option key={`plan-${p.id}`} value={p.id} className="dark:bg-zinc-900">{p.name} - {formatCurrency(p.price)}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Mensalidade (R$)</label>
                      <input 
                        type="number" 
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white"
                        value={formData.monthlyFee}
                        onChange={(e) => setFormData({ ...formData, monthlyFee: parseFloat(e.target.value) })}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Data do Próximo Vencimento</label>
                      <input 
                        type="date" 
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white"
                        value={formData.nextPaymentDate}
                        onChange={(e) => setFormData({ ...formData, nextPaymentDate: e.target.value })}
                      />
                    </div>

                    <div className="md:col-span-2 space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Possui alguma deficiência ou condição especial?</label>
                      <input 
                        type="text" 
                        placeholder="Ex: Autismo, TDAH, Condição física, etc. (Deixe em branco se não houver)"
                        className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600"
                        value={formData.disability}
                        onChange={(e) => setFormData({ ...formData, disability: e.target.value })}
                      />
                    </div>

                    {isMinor && (
                      <motion.div 
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-gray-100 dark:border-white/10"
                      >
                        <div className="md:col-span-2">
                          <h3 className="text-sm font-black text-black dark:text-white uppercase tracking-widest mb-2">Dados do Responsável</h3>
                          <p className="text-xs text-gray-400 font-medium">Obrigatório para alunos menores de 18 anos.</p>
                        </div>
                        <div className="space-y-2">
                          <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Nome do Responsável (Opcional)</label>
                          <input 
                            type="text" 
                            className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white"
                            value={formData.guardianName}
                            onChange={(e) => setFormData({ ...formData, guardianName: e.target.value })}
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Documento (CPF/RG) (Opcional)</label>
                          <input 
                            type="text" 
                            className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white"
                            value={formData.guardianDoc}
                            onChange={(e) => setFormData({ ...formData, guardianDoc: e.target.value })}
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Email do Responsável (Opcional)</label>
                          <input 
                            type="email" 
                            className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white"
                            value={formData.guardianEmail}
                            onChange={(e) => setFormData({ ...formData, guardianEmail: e.target.value })}
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Telefone do Responsável (Opcional)</label>
                          <input 
                            type="text" 
                            className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white"
                            value={formData.guardianPhone}
                            onChange={(e) => setFormData({ ...formData, guardianPhone: maskPhone(e.target.value) })}
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">Profissão do Responsável (Opcional)</label>
                          <input 
                            type="text" 
                            className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-white/20 outline-none transition-all text-gray-900 dark:text-white"
                            value={formData.guardianOccupation}
                            onChange={(e) => setFormData({ ...formData, guardianOccupation: e.target.value })}
                          />
                        </div>
                      </motion.div>
                    )}

                    <div className="md:col-span-2 space-y-4">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-2">
                          Foto do Aluno e Biometria Facial
                        </label>
                        {formData.phone && (
                          <button
                            type="button"
                            onClick={handleRequestPhotoFromForm}
                            className="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300 px-3 py-1.5 rounded-xl hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors border border-emerald-200/50 dark:border-emerald-800/40"
                            title="Enviar mensagem no WhatsApp do aluno pedindo uma foto de rosto"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Pedir Foto via WhatsApp
                          </button>
                        )}
                      </div>

                      <input 
                        type="file" 
                        ref={fileInputRef} 
                        onChange={handleFileUpload} 
                        accept="image/*" 
                        className="hidden" 
                      />

                      <div className="flex flex-col items-center justify-center gap-4 p-6 bg-gray-50 dark:bg-white/5 rounded-[32px] border-2 border-dashed border-gray-200 dark:border-white/10">
                        {isCapturing ? (
                          <div className="space-y-4 w-full flex flex-col items-center">
                            <video 
                              ref={videoRef} 
                              autoPlay 
                              muted 
                              className={cn(
                                "w-full max-w-sm rounded-2xl shadow-lg bg-black aspect-video object-cover transition-all",
                                facingMode === 'user' && "-scale-x-100"
                              )}
                            />
                            <div className="flex flex-wrap gap-2 justify-center">
                              <button 
                                type="button"
                                onClick={toggleCamera}
                                className="px-4 py-2 bg-blue-500 text-white font-bold rounded-xl hover:bg-blue-600 transition-all flex items-center gap-2 text-xs"
                                title="Inverter Câmera"
                              >
                                <RefreshCw className="w-4 h-4" />
                                Inverter
                              </button>
                              <button 
                                type="button"
                                onClick={takePhoto}
                                className="px-6 py-2 bg-emerald-500 text-white font-bold rounded-xl hover:bg-emerald-600 transition-all text-xs"
                              >
                                Capturar Rosto
                              </button>
                              <button 
                                type="button"
                                onClick={stopCamera}
                                className="px-6 py-2 bg-gray-200 dark:bg-zinc-800 text-gray-600 dark:text-gray-300 font-bold rounded-xl hover:bg-gray-300 dark:hover:bg-zinc-700 transition-all text-xs"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center gap-4 w-full">
                            {(formData as any).facePhoto ? (
                              <div className="flex flex-col items-center gap-3">
                                <div className="relative group">
                                  <img 
                                    src={(formData as any).facePhoto} 
                                    className="w-36 h-36 rounded-3xl object-cover shadow-lg border-2 border-gray-100 dark:border-white/10" 
                                    alt="Foto do Aluno" 
                                  />
                                </div>

                                <div className="flex flex-wrap items-center justify-center gap-2">
                                  <button 
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    className="px-4 py-2 bg-black text-white dark:bg-white dark:text-black font-bold text-xs rounded-xl hover:opacity-90 transition-colors flex items-center gap-1.5 shadow-sm"
                                  >
                                    <Upload className="w-3.5 h-3.5" />
                                    Trocar Foto (Upload)
                                  </button>
                                  <button 
                                    type="button"
                                    onClick={handleCaptureFace}
                                    className="px-4 py-2 bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-200 font-bold text-xs rounded-xl hover:bg-gray-200 dark:hover:bg-white/20 transition-colors flex items-center gap-1.5"
                                  >
                                    <Camera className="w-3.5 h-3.5" />
                                    Usar Câmera
                                  </button>
                                  <button 
                                    type="button"
                                    onClick={() => {
                                      setFormData(prev => ({ ...prev, facePhoto: null, faceDescriptor: null }));
                                      toast.success("Foto removida.");
                                    }}
                                    className="px-4 py-2 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-bold text-xs rounded-xl hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors flex items-center gap-1.5 border border-rose-200/50 dark:border-rose-800/40"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Remover
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-col items-center gap-3 py-2 w-full max-w-md">
                                <div className="w-14 h-14 rounded-3xl bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shadow-sm">
                                  <Upload className="w-7 h-7" />
                                </div>
                                <div className="text-center space-y-1">
                                  <h4 className="text-sm font-bold text-gray-900 dark:text-white">Adicionar Foto do Aluno</h4>
                                  <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                                    Faça o upload de uma foto da galeria/computador, tire uma foto pela webcam ou peça a foto ao aluno no WhatsApp.
                                  </p>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full pt-1">
                                  <button 
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    className="w-full py-3 px-4 bg-black text-white dark:bg-white dark:text-black font-black text-xs uppercase italic tracking-wider rounded-2xl hover:opacity-90 transition-all flex items-center justify-center gap-2 shadow-md"
                                  >
                                    <Upload className="w-4 h-4" />
                                    Upload de Foto
                                  </button>

                                  <button 
                                    type="button"
                                    onClick={handleCaptureFace}
                                    className="w-full py-3 px-4 bg-gray-100 dark:bg-white/10 text-gray-800 dark:text-gray-200 font-bold text-xs uppercase italic tracking-wider rounded-2xl hover:bg-gray-200 dark:hover:bg-white/20 transition-all flex items-center justify-center gap-2"
                                  >
                                    <Scan className="w-4 h-4" />
                                    Tirar na Câmera
                                  </button>
                                </div>

                                {formData.phone ? (
                                  <button
                                    type="button"
                                    onClick={handleRequestPhotoFromForm}
                                    className="w-full py-2.5 px-4 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 font-bold text-xs rounded-2xl hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-all flex items-center justify-center gap-2 border border-emerald-200/50 dark:border-emerald-800/40"
                                  >
                                    <MessageSquare className="w-4 h-4 text-emerald-600" />
                                    Pedir Foto ao Aluno via WhatsApp
                                  </button>
                                ) : (
                                  <p className="text-[10px] text-gray-400 font-semibold italic text-center">
                                    💡 Dica: Preencha o telefone do aluno para solicitar a foto diretamente pelo WhatsApp.
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="pt-6">
                    <button 
                      type="submit"
                      className="w-full py-5 bg-black text-white dark:bg-white dark:text-black font-black text-lg rounded-2xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all shadow-xl active:scale-95 uppercase italic tracking-tighter"
                    >
                      {editingStudent ? 'Salvar Alterações' : 'Cadastrar Aluno'}
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Modal de Nova Avaliação */}
      <AnimatePresence>
        {isEvaluationModalOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsEvaluationModalOpen(false)} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="relative w-full max-w-md bg-white dark:bg-zinc-900 border border-transparent dark:border-white/10 rounded-[40px] shadow-2xl overflow-hidden p-8">
              <h2 className="text-2xl font-black text-black dark:text-white italic uppercase tracking-tighter mb-6">Nova Observação</h2>
              <form onSubmit={handleSaveEvaluation} className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-400 ml-2">Tipo de Nota</label>
                  <select 
                    className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl outline-none appearance-none text-gray-900 dark:text-white"
                    value={evaluationType}
                    onChange={(e) => setEvaluationType(e.target.value)}
                  >
                    <option value="Technical" className="dark:bg-zinc-900">Técnica (Jiu-Jitsu)</option>
                    <option value="Behavioral" className="dark:bg-zinc-900">Comportamental</option>
                    <option value="General" className="dark:bg-zinc-900">Geral</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-400 ml-2">Observação</label>
                  <textarea 
                    required
                    rows={4}
                    placeholder="Descreva o desempenho ou comportamento do aluno..."
                    className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 rounded-2xl outline-none resize-none text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600"
                    value={evaluationNote}
                    onChange={(e) => setEvaluationNote(e.target.value)}
                  />
                </div>
                <button type="submit" className="w-full py-4 bg-black dark:bg-white dark:text-black text-white font-black rounded-2xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all uppercase italic">Salvar Observação</button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
