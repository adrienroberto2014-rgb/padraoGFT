import React, { useState, useMemo, useRef, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { 
  UploadCloud, 
  FileSpreadsheet, 
  Search, 
  CheckCircle2, 
  AlertCircle, 
  UserCheck, 
  Download, 
  RefreshCw,
  Building2,
  Calendar,
  CalendarRange,
  Layers,
  ChevronDown,
  ChevronUp,
  X,
  Sparkles,
  Filter,
  ArrowUpDown,
  Clock,
  TrendingUp,
  Users,
  Database,
  Save,
  Trash2,
  Check,
  History,
  FileCheck,
  Settings2,
  SlidersHorizontal,
  Info,
  CheckCircle,
  AlertTriangle,
  HelpCircle,
  FileDown,
  CreditCard,
  Tag,
  FileText
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useStudents } from '../../application/hooks/useStudents';
import { useAuth } from '../../contexts/AuthContext';
import { Student } from '../../core/entities/Student';
import { SavedPartnerReport, PartnerAccessRecordItem } from '../../core/entities/PartnerAccessReport';
import { FirestorePartnerReportRepository } from '../../infrastructure/firebase/repositories/FirestorePartnerReportRepository';
import { cn } from '../../utils/formatters';
import toast from 'react-hot-toast';

export interface AccessRecord {
  id: string;
  rawDate: string;
  displayDate: string;
  isoDate: string; // YYYY-MM-DD
  dateObj: Date | null;
  studentName: string;
  userId?: string;
  planOrCategory?: string;
  platform: 'Gympass / Wellhub' | 'TotalPass' | 'Outro';
  status?: string;
  validationCode?: string;
  unitOrGym?: string;
  price?: number;
  reportId?: string;
}

export interface StudentAccessSummary {
  studentName: string;
  normalizedName: string;
  matchedStudent?: Student;
  // Totais no período e sistema selecionados
  periodAccesses: number;
  periodAccessesList: AccessRecord[];
  firstAccessInPeriod?: string;
  lastAccessInPeriod?: string;
  periodRepassTotal: number;
  // Totais gerais do lote/escopo atual
  totalFileAccesses: number;
  allAccessesList: AccessRecord[];
  platforms: string[];
}

interface ColumnMapping {
  name: number;
  date: number;
  time: number;
  userId: number;
  plan: number;
  price: number;
  status: number;
  validationCode: number;
  unit: number;
}

export const PartnerAccessReportsView = () => {
  const { user, isAdmin, permissions, tenantDb, tenantId } = useAuth();
  const { students } = useStudents(true, isAdmin || permissions.students);

  // Raw records currently active in view
  const [records, setRecords] = useState<AccessRecord[]>([]);
  const [fileName, setFileName] = useState<string>('');
  const [activeReportId, setActiveReportId] = useState<string | null>(null);

  // Workbook and raw data caching for re-mapping and multi-sheet
  const [cachedRawWorkbook, setCachedRawWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [availableSheets, setAvailableSheets] = useState<string[]>([]);
  const [activeSheetName, setActiveSheetName] = useState<string>('');
  const [detectedHeaders, setDetectedHeaders] = useState<string[]>([]);
  const [activeMapping, setActiveMapping] = useState<ColumnMapping>({
    name: -1,
    date: -1,
    time: -1,
    userId: -1,
    plan: -1,
    price: -1,
    status: -1,
    validationCode: -1,
    unit: -1
  });
  const [showMappingPanel, setShowMappingPanel] = useState(false);
  const [detectedPlatformName, setDetectedPlatformName] = useState<'Gympass / Wellhub' | 'TotalPass' | 'Misto'>('Gympass / Wellhub');
  const [ignoreCancelledCheckins, setIgnoreCancelledCheckins] = useState(true);

  // Plan Assignment (Allows user to inform which plan the spreadsheet is, e.g. TP1, TP2, Silver, Gold)
  const [informedPlan, setInformedPlan] = useState<string>('');
  const [informedUnitPrice, setInformedUnitPrice] = useState<string>('');
  const [planAssignmentMode, setPlanAssignmentMode] = useState<'override_all' | 'keep_sheet'>('override_all');
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [originalSheetRecords, setOriginalSheetRecords] = useState<AccessRecord[]>([]);

  // Firestore Saved Reports
  const [savedReports, setSavedReports] = useState<SavedPartnerReport[]>([]);
  const [isLoadingSavedReports, setIsLoadingSavedReports] = useState(true);
  const [dataSourceMode, setDataSourceMode] = useState<'current' | 'database_consolidated' | 'database_single'>('current');
  const [isSavingToDb, setIsSavingToDb] = useState(false);
  const [isDeletingReportId, setIsDeletingReportId] = useState<string | null>(null);
  const [showSavedReportsModal, setShowSavedReportsModal] = useState(false);
  const [saveNotes, setSaveNotes] = useState('');
  const [showSaveDialog, setShowSaveDialog] = useState(false);

  // SYSTEM FILTER (TotalPass vs Gympass vs Todos)
  const [selectedSystemFilter, setSelectedSystemFilter] = useState<'all' | 'gympass' | 'totalpass'>('all');

  // Date range filters
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [periodPreset, setPeriodPreset] = useState<'all' | 'this_month' | 'last_month' | 'last_30' | 'last_15' | 'custom'>('all');

  // Other filters
  const [statusFilter, setStatusFilter] = useState<'all' | 'matched' | 'unmatched'>('all');
  const [hideZeroAccesses, setHideZeroAccesses] = useState(true);
  const [sortBy, setSortBy] = useState<'accesses_desc' | 'accesses_asc' | 'name_asc' | 'repass_desc'>('accesses_desc');
  const [searchTerm, setSearchTerm] = useState('');
  
  // UI states
  const [expandedStudent, setExpandedStudent] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Normalize string for fuzzy matching (remove accents, lowercase, trim)
  const normalize = (str: string = '') => {
    return str
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, ' ');
  };

  // Subscribe to Saved Reports in Firestore
  useEffect(() => {
    if (!tenantDb || !tenantId) {
      setIsLoadingSavedReports(false);
      return;
    }

    try {
      const repo = new FirestorePartnerReportRepository(tenantDb, tenantId);
      const unsubscribe = repo.subscribe((reports) => {
        setSavedReports(reports);
        setIsLoadingSavedReports(false);
      });
      return () => unsubscribe();
    } catch (err) {
      console.error("Erro ao escutar relatórios salvos no Firestore:", err);
      setIsLoadingSavedReports(false);
    }
  }, [tenantDb, tenantId]);

  // Robust date parser for Gympass, TotalPass, and Excel variations
  const parseExcelDate = (raw: any, timeRaw?: any): { dateObj: Date | null; displayDate: string; isoDate: string } => {
    if (!raw && raw !== 0) {
      return { dateObj: null, displayDate: 'Data não informada', isoDate: '' };
    }

    let d: Date | null = null;
    let timeStr = typeof timeRaw === 'string' ? timeRaw.trim() : '';

    if (raw instanceof Date) {
      if (!isNaN(raw.getTime())) {
        // SheetJS date objects with cellDates: true can represent midnight in UTC
        // Use UTC values to prevent timezone shifts (e.g. GMT-3 falling to previous day)
        const utcHours = raw.getUTCHours();
        const utcMinutes = raw.getUTCMinutes();
        if (utcHours === 0 && utcMinutes === 0) {
          d = new Date(raw.getUTCFullYear(), raw.getUTCMonth(), raw.getUTCDate(), 12, 0, 0);
        } else {
          d = raw;
        }
      }
    } else if (typeof raw === 'number') {
      // Excel serial number
      if (raw > 20000 && raw < 80000) {
        // Excel serial date calculation
        const totalSeconds = Math.round((raw - 25569) * 86400);
        const tempUtc = new Date(totalSeconds * 1000);
        if (!isNaN(tempUtc.getTime())) {
          // Extract year, month, day in UTC to avoid local timezone offset shifts
          const year = tempUtc.getUTCFullYear();
          const month = tempUtc.getUTCMonth();
          const day = tempUtc.getUTCDate();
          const hours = tempUtc.getUTCHours();
          const minutes = tempUtc.getUTCMinutes();
          const seconds = tempUtc.getUTCSeconds();
          d = new Date(year, month, day, hours, minutes, seconds);
        }
      }
    } else if (typeof raw === 'string') {
      const s = raw.trim();

      // Brazilian format: DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY with optional HH:MM[:SS]
      const ddmmyyyyMatch = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})(?:[T\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
      if (ddmmyyyyMatch) {
        const day = parseInt(ddmmyyyyMatch[1], 10);
        const month = parseInt(ddmmyyyyMatch[2], 10) - 1;
        let year = parseInt(ddmmyyyyMatch[3], 10);
        if (year < 100) year += 2000;
        const hours = ddmmyyyyMatch[4] ? parseInt(ddmmyyyyMatch[4], 10) : 12;
        const minutes = ddmmyyyyMatch[5] ? parseInt(ddmmyyyyMatch[5], 10) : 0;
        const seconds = ddmmyyyyMatch[6] ? parseInt(ddmmyyyyMatch[6], 10) : 0;
        const candidate = new Date(year, month, day, hours, minutes, seconds);
        if (!isNaN(candidate.getTime())) {
          d = candidate;
        }
      } else {
        // ISO format: YYYY-MM-DD or YYYY/MM/DD with optional T or space and HH:MM[:SS]
        const isoMatch = s.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
        if (isoMatch) {
          const year = parseInt(isoMatch[1], 10);
          const month = parseInt(isoMatch[2], 10) - 1;
          const day = parseInt(isoMatch[3], 10);
          const hours = isoMatch[4] ? parseInt(isoMatch[4], 10) : 12;
          const minutes = isoMatch[5] ? parseInt(isoMatch[5], 10) : 0;
          const seconds = isoMatch[6] ? parseInt(isoMatch[6], 10) : 0;
          const candidate = new Date(year, month, day, hours, minutes, seconds);
          if (!isNaN(candidate.getTime())) {
            d = candidate;
          }
        } else {
          const candidate = new Date(s);
          if (!isNaN(candidate.getTime())) {
            d = candidate;
          }
        }
      }
    }

    if (d && !isNaN(d.getTime())) {
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      
      const isoDate = `${yyyy}-${mm}-${dd}`;
      const hasTime = (hh !== '00' || min !== '00') && !(hh === '12' && min === '00');
      const timeDisplay = timeStr ? ` ${timeStr}` : (hasTime ? ` ${hh}:${min}` : '');
      const displayDate = `${dd}/${mm}/${yyyy}${timeDisplay}`;

      return { dateObj: d, displayDate, isoDate };
    }

    return { 
      dateObj: null, 
      displayDate: String(raw || 'Data não informada'), 
      isoDate: '' 
    };
  };

  // Robust currency parser (supports R$ 18,50, 18.50, 1.250,50, 1,250.50)
  const parseCurrency = (pVal: any): number => {
    if (typeof pVal === 'number') return isNaN(pVal) ? 0 : pVal;
    if (!pVal) return 0;
    const str = String(pVal).trim();
    if (!str || str === '-' || str === 'R$ -') return 0;

    let clean = str.replace(/[R$\s]/g, '').trim();
    if (clean.includes(',') && clean.includes('.')) {
      if (clean.indexOf('.') < clean.indexOf(',')) {
        // Brazilian: 1.250,50 -> 1250.50
        clean = clean.replace(/\./g, '').replace(',', '.');
      } else {
        // American: 1,250.50 -> 1250.50
        clean = clean.replace(/,/g, '');
      }
    } else if (clean.includes(',')) {
      // Brazilian decimal: 18,50 -> 18.50
      clean = clean.replace(',', '.');
    }
    const parsed = parseFloat(clean);
    return isNaN(parsed) ? 0 : parsed;
  };

  // Automatic column mapping with multi-pass priority (eliminates ID vs Name conflicts)
  const autoDetectColumnIndices = (headers: string[]): ColumnMapping => {
    const colIndices: ColumnMapping = {
      name: -1,
      date: -1,
      time: -1,
      userId: -1,
      plan: -1,
      price: -1,
      status: -1,
      validationCode: -1,
      unit: -1
    };

    const normalizedHeaders = headers.map(h => normalize(h));

    // 1. NAME COLUMN (High-Priority Explicit Matches First)
    // Never match "ID do usuário", "Código do usuário", "Tipo de usuário", etc.
    const explicitNameKeywords = [
      'nome do usuario',
      'nome do membro',
      'nome do aluno',
      'nome completo',
      'nome do titular',
      'nome do colaborador',
      'nome do beneficiario',
      'nome do cliente',
      'nome do associado',
      'user name',
      'member name',
      'customer name',
      'nome',
      'aluno',
      'membro',
      'titular',
      'colaborador',
      'beneficiario'
    ];

    for (const kw of explicitNameKeywords) {
      const idx = normalizedHeaders.findIndex(h => h === kw);
      if (idx !== -1) {
        colIndices.name = idx;
        break;
      }
    }

    // Secondary name match if not found exactly
    if (colIndices.name === -1) {
      colIndices.name = normalizedHeaders.findIndex(h => {
        const isNotIdOrCode = !h.includes('id') && !h.includes('cod') && !h.includes('matricula') && !h.includes('cpf') && !h.includes('email');
        const isNotUnitOrCompany = !h.includes('academia') && !h.includes('unidade') && !h.includes('empresa') && !h.includes('plano');
        return isNotIdOrCode && isNotUnitOrCompany && (h.includes('nome') || h.includes('usuario') || h.includes('membro') || h.includes('aluno'));
      });
    }

    // 2. USER ID COLUMN
    const explicitUserIdKeywords = [
      'id do usuario',
      'gympass id',
      'id gympass',
      'wellhub id',
      'id wellhub',
      'id do membro',
      'codigo do usuario',
      'user id',
      'member id',
      'matricula',
      'cpf'
    ];
    for (const kw of explicitUserIdKeywords) {
      const idx = normalizedHeaders.findIndex(h => h === kw || h.includes(kw));
      if (idx !== -1 && idx !== colIndices.name) {
        colIndices.userId = idx;
        break;
      }
    }
    if (colIndices.userId === -1) {
      colIndices.userId = normalizedHeaders.findIndex((h, idx) => {
        if (idx === colIndices.name) return false;
        return (h.includes('id') || h.includes('matricula') || h.includes('cpf')) && !h.includes('check') && !h.includes('transacao') && !h.includes('evento');
      });
    }

    // 3. DATE COLUMN (Data do check-in / Data de validação)
    const explicitDateKeywords = [
      'data do check-in',
      'data do checkin',
      'data da validacao',
      'data de validacao',
      'data validacao',
      'data e hora da validacao',
      'data e hora do check-in',
      'data/hora do check-in',
      'data/hora da validacao',
      'data e hora',
      'data/hora',
      'data da utilizacao',
      'data de utilizacao',
      'data da visita',
      'data do acesso',
      'check-in date',
      'validation date',
      'data check-in',
      'data checkin',
      'check-in',
      'checkin',
      'data',
      'dia'
    ];
    for (const kw of explicitDateKeywords) {
      const idx = normalizedHeaders.findIndex(h => h === kw);
      if (idx !== -1) {
        colIndices.date = idx;
        break;
      }
    }
    if (colIndices.date === -1) {
      colIndices.date = normalizedHeaders.findIndex(h => {
        const isNotBirthOrRegister = !h.includes('nascimento') && !h.includes('cadastro') && !h.includes('emissao') && !h.includes('criacao');
        return isNotBirthOrRegister && (h.includes('data') || h.includes('dia') || h.includes('checkin') || h.includes('check-in') || h.includes('visita') || h.includes('acesso'));
      });
    }

    // 4. TIME COLUMN (Hora / Horário)
    colIndices.time = normalizedHeaders.findIndex((h, idx) => {
      if (idx === colIndices.date) return false;
      return h === 'hora' || h === 'horario' || h === 'hora do check-in' || h === 'horario do check-in' || h === 'hora da validacao' || h === 'time';
    });

    // 5. PRICE / REPASSE COLUMN (Valor Líquido / Repasse)
    const explicitPriceKeywords = [
      'valor liquido',
      'valor do repasse',
      'valor repasse',
      'repasse liquido',
      'repasse',
      'valor a receber',
      'remuneracao',
      'valor unitario',
      'valor check-in',
      'valor do check-in',
      'payout',
      'net amount',
      'valor',
      'preco'
    ];
    for (const kw of explicitPriceKeywords) {
      const idx = normalizedHeaders.findIndex(h => h === kw || h.includes(kw));
      if (idx !== -1 && !normalizedHeaders[idx].includes('total')) {
        colIndices.price = idx;
        break;
      }
    }

    // 6. PLAN / CATEGORY COLUMN
    const explicitPlanKeywords = [
      'plano',
      'plano do usuario',
      'plano gympass',
      'plano wellhub',
      'categoria do plano',
      'categoria',
      'tier',
      'tipo de plano',
      'produto',
      'pacote'
    ];
    for (const kw of explicitPlanKeywords) {
      const idx = normalizedHeaders.findIndex(h => h === kw || h.includes(kw));
      if (idx !== -1 && !normalizedHeaders[idx].includes('academia')) {
        colIndices.plan = idx;
        break;
      }
    }

    // 7. STATUS COLUMN
    colIndices.status = normalizedHeaders.findIndex(h => {
      return h === 'status' || h === 'status do check-in' || h === 'status da validacao' || h === 'situacao' || h === 'estado' || h.includes('status') || h.includes('situacao');
    });

    // 8. TOKEN / VALIDATION CODE
    colIndices.validationCode = normalizedHeaders.findIndex(h => {
      return h.includes('token') || h.includes('codigo de validacao') || h.includes('pin') || h.includes('voucher') || h.includes('autorizacao');
    });

    // 9. UNIT / ACADEMIA
    colIndices.unit = normalizedHeaders.findIndex(h => {
      return h.includes('unidade') || h.includes('academia') || h.includes('filial') || h.includes('estabelecimento');
    });

    // Fallback: If name still -1, pick column 0
    if (colIndices.name === -1 && headers.length > 0) {
      colIndices.name = 0;
    }

    return colIndices;
  };

  // Extract records from worksheet using specific mapping
  const parseRowsWithMapping = (
    rawRows: any[][],
    headerRowIdx: number,
    headers: string[],
    mapping: ColumnMapping,
    currentFileName: string,
    sheetName: string
  ): { records: AccessRecord[]; detectedPlatform: 'Gympass / Wellhub' | 'TotalPass' | 'Misto' } => {
    const dataRows = rawRows.slice(headerRowIdx + 1);
    const parsedRecords: AccessRecord[] = [];
    const lowerFileName = currentFileName.toLowerCase();
    const lowerSheetName = sheetName.toLowerCase();

    // Check content indicators for Gympass vs TotalPass
    let gympassVotes = 0;
    let totalpassVotes = 0;

    if (lowerFileName.includes('gympass') || lowerFileName.includes('wellhub')) gympassVotes += 10;
    if (lowerFileName.includes('totalpass') || lowerFileName.includes('total pass')) totalpassVotes += 10;
    if (lowerSheetName.includes('gympass') || lowerSheetName.includes('wellhub')) gympassVotes += 10;
    if (lowerSheetName.includes('totalpass')) totalpassVotes += 10;

    headers.forEach(h => {
      const norm = normalize(h);
      if (norm.includes('gympass') || norm.includes('wellhub')) gympassVotes += 5;
      if (norm.includes('totalpass')) totalpassVotes += 5;
    });

    dataRows.forEach((row, rowIdx) => {
      if (!row || row.length === 0) return;
      
      const rawName = mapping.name !== -1 ? String(row[mapping.name] || '').trim() : '';
      if (!rawName || rawName === '-' || rawName.length < 2) return;

      // Skip row if it looks like a secondary header or total row
      const normName = normalize(rawName);
      if (normName === 'total' || normName === 'subtotal' || normName.startsWith('total de') || normName === 'nome do usuario' || normName === 'nome') {
        return;
      }

      const rawDateVal = mapping.date !== -1 ? row[mapping.date] : null;
      const rawTimeVal = mapping.time !== -1 ? row[mapping.time] : null;
      const parsedDateResult = parseExcelDate(rawDateVal, rawTimeVal);

      const rawPlan = mapping.plan !== -1 ? String(row[mapping.plan] || '').trim() : '';
      const normPlan = normalize(rawPlan);

      // Check plan values to auto-detect platform
      if (normPlan.includes('starter') || normPlan.includes('basic') || normPlan.includes('silver') || normPlan.includes('gold') || normPlan.includes('platinum') || normPlan.includes('diamond') || normPlan.includes('black')) {
        gympassVotes += 1;
      } else if (normPlan.includes('tp1') || normPlan.includes('tp2') || normPlan.includes('tp3') || normPlan.includes('tp4') || normPlan.includes('tp5') || normPlan.includes('totalpass')) {
        totalpassVotes += 1;
      }

      const rawStatus = mapping.status !== -1 ? String(row[mapping.status] || '').trim() : '';
      const normStatus = normalize(rawStatus);

      // Status check (ignore cancelled check-ins if toggle is ON)
      const isCancelled = normStatus.includes('cancelad') || normStatus.includes('recusad') || normStatus.includes('rejeitad') || normStatus.includes('expirad') || normStatus.includes('nao compareceu');
      if (ignoreCancelledCheckins && isCancelled) {
        return;
      }

      const priceNum = mapping.price !== -1 ? parseCurrency(row[mapping.price]) : 0;
      const rawUserId = mapping.userId !== -1 ? String(row[mapping.userId] || '').trim() : '';

      parsedRecords.push({
        id: `rec-${rowIdx}-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        rawDate: String(rawDateVal || ''),
        displayDate: parsedDateResult.displayDate,
        isoDate: parsedDateResult.isoDate,
        dateObj: parsedDateResult.dateObj,
        studentName: rawName,
        userId: rawUserId || undefined,
        planOrCategory: rawPlan || undefined,
        platform: 'Gympass / Wellhub', // temporarily assigned, updated below based on votes
        status: rawStatus || (isCancelled ? 'Cancelado' : 'Validado'),
        validationCode: mapping.validationCode !== -1 ? String(row[mapping.validationCode] || '').trim() : undefined,
        unitOrGym: mapping.unit !== -1 ? String(row[mapping.unit] || '').trim() : undefined,
        price: priceNum || undefined
      });
    });

    let detectedPlatform: 'Gympass / Wellhub' | 'TotalPass' | 'Misto' = 'Gympass / Wellhub';
    if (totalpassVotes > gympassVotes && totalpassVotes > 0) {
      detectedPlatform = 'TotalPass';
    } else if (gympassVotes > totalpassVotes && gympassVotes > 0) {
      detectedPlatform = 'Gympass / Wellhub';
    } else if (gympassVotes > 0 && totalpassVotes > 0) {
      detectedPlatform = 'Misto';
    }

    // Apply platform to records
    parsedRecords.forEach(r => {
      const planNorm = normalize(r.planOrCategory || '');
      if (planNorm.includes('tp') || planNorm.includes('totalpass')) {
        r.platform = 'TotalPass';
      } else if (planNorm.includes('silver') || planNorm.includes('gold') || planNorm.includes('basic') || planNorm.includes('starter') || planNorm.includes('platinum')) {
        r.platform = 'Gympass / Wellhub';
      } else {
        r.platform = detectedPlatform === 'TotalPass' ? 'TotalPass' : 'Gympass / Wellhub';
      }
    });

    return { records: parsedRecords, detectedPlatform };
  };

  // Process entire workbook (finds best sheet, locates header row, detects mapping)
  const processUploadedWorkbook = (workbook: XLSX.WorkBook, uploadedFileName: string, preferredSheet?: string) => {
    setCachedRawWorkbook(workbook);
    setAvailableSheets(workbook.SheetNames);

    // Multi-sheet scan: Find sheet with the best data rows and headers
    let targetSheetName = preferredSheet || workbook.SheetNames[0];

    if (!preferredSheet && workbook.SheetNames.length > 1) {
      let maxScore = -1;
      for (const sName of workbook.SheetNames) {
        const s = workbook.Sheets[sName];
        if (!s) continue;
        const rows: any[][] = XLSX.utils.sheet_to_json(s, { defval: '', header: 1 });
        if (rows.length < 2) continue;

        let sheetScore = rows.length;
        const sNameNorm = normalize(sName);
        if (sNameNorm.includes('check') || sNameNorm.includes('valid') || sNameNorm.includes('acesso') || sNameNorm.includes('gympass') || sNameNorm.includes('wellhub')) {
          sheetScore += 500;
        }
        if (sheetScore > maxScore) {
          maxScore = sheetScore;
          targetSheetName = sName;
        }
      }
    }

    setActiveSheetName(targetSheetName);
    const sheet = workbook.Sheets[targetSheetName];
    if (!sheet) {
      toast.error(`Aba "${targetSheetName}" não encontrada no arquivo.`);
      setIsProcessing(false);
      return;
    }

    const rawRows: any[][] = XLSX.utils.sheet_to_json(sheet, { defval: '', header: 1 });
    if (!rawRows || rawRows.length < 2) {
      toast.error("A aba selecionada não possui dados suficientes.");
      setIsProcessing(false);
      return;
    }

    // Precise Header Row Detection (inspect up to row 30, skipping title banners)
    let headerRowIdx = 0;
    let bestMatchScore = 0;

    for (let r = 0; r < Math.min(rawRows.length, 30); r++) {
      const row = rawRows[r] || [];
      const nonEmptyCells = row.filter((c: any) => String(c || '').trim().length > 0);
      if (nonEmptyCells.length < 2) continue; // Skip title banner rows with only 1 text cell

      let score = 0;
      let hasNameHeader = false;
      let hasDateHeader = false;
      let hasPlanOrPrice = false;

      row.forEach((cell: any) => {
        const norm = normalize(String(cell || ''));
        if (!norm) return;

        if (
          norm === 'nome do usuario' || norm === 'nome do membro' || norm === 'nome do aluno' ||
          norm === 'nome' || norm === 'usuario' || norm === 'aluno' || norm === 'membro' ||
          norm === 'nome completo' || norm === 'user name' || norm === 'colaborador'
        ) {
          score += 10;
          hasNameHeader = true;
        } else if (norm.includes('nome') && !norm.includes('academia') && !norm.includes('empresa') && !norm.includes('unidade')) {
          score += 5;
          hasNameHeader = true;
        }

        if (
          norm.includes('check-in') || norm.includes('checkin') || norm.includes('validacao') ||
          norm.includes('data') || norm.includes('dia') || norm.includes('visita') || norm.includes('acesso')
        ) {
          score += 8;
          hasDateHeader = true;
        }

        if (
          norm.includes('plano') || norm.includes('tier') || norm.includes('categoria') ||
          norm.includes('valor') || norm.includes('repasse') || norm.includes('payout')
        ) {
          score += 5;
          hasPlanOrPrice = true;
        }

        if (norm.includes('gympass') || norm.includes('wellhub') || norm.includes('totalpass') || norm.includes('token') || norm.includes('status')) {
          score += 3;
        }
      });

      if (hasNameHeader && hasDateHeader) score += 20;
      if (hasPlanOrPrice) score += 10;

      if (score > bestMatchScore) {
        bestMatchScore = score;
        headerRowIdx = r;
      }
    }

    const headers: string[] = (rawRows[headerRowIdx] || []).map((h: any) => String(h || '').trim());
    setDetectedHeaders(headers);

    const mapping = autoDetectColumnIndices(headers);
    setActiveMapping(mapping);

    const { records: parsedRecords, detectedPlatform } = parseRowsWithMapping(
      rawRows,
      headerRowIdx,
      headers,
      mapping,
      uploadedFileName,
      targetSheetName
    );

    if (parsedRecords.length === 0) {
      toast.error("Nenhum registro de acesso pôde ser extraído da planilha. Verifique o mapeamento das colunas.");
      setShowMappingPanel(true);
      setIsProcessing(false);
      return;
    }

    setRecords(parsedRecords);
    setOriginalSheetRecords(parsedRecords);
    setFileName(uploadedFileName);
    setActiveReportId(null);
    setDataSourceMode('current');
    setDetectedPlatformName(detectedPlatform);

    // Auto-adjust system filter to match detected platform
    if (detectedPlatform === 'TotalPass') {
      setSelectedSystemFilter('totalpass');
      setInformedPlan('TP1');
    } else if (detectedPlatform === 'Gympass / Wellhub') {
      setSelectedSystemFilter('gympass');
      const samplePlan = parsedRecords.find(r => r.planOrCategory)?.planOrCategory;
      setInformedPlan(samplePlan || 'Silver');
    } else {
      setSelectedSystemFilter('all');
      setInformedPlan('');
    }

    // Auto-detect date boundaries
    const validIsoDates = parsedRecords
      .map(r => r.isoDate)
      .filter((iso): iso is string => Boolean(iso))
      .sort();

    if (validIsoDates.length > 0) {
      setStartDate(validIsoDates[0]);
      setEndDate(validIsoDates[validIsoDates.length - 1]);
      setPeriodPreset('all');
    }

    // Open Plan configuration dialog immediately so user can confirm which plan it is
    setShowPlanModal(true);

    toast.success(
      `Planilha do ${detectedPlatform} identificada! ${parsedRecords.length} acessos lidos.`,
      { duration: 4000 }
    );
  };

  // Apply plan to records (e.g. TP1, TP2, Silver, Gold, or keep original sheet plans)
  const handleApplyPlan = (
    newPlan: string, 
    unitPriceStr?: string, 
    mode: 'override_all' | 'keep_sheet' = 'override_all'
  ) => {
    const targetPlan = newPlan.trim();
    const cleanPrice = unitPriceStr ? parseFloat(unitPriceStr.replace(',', '.').replace(/[^0-9.]/g, '')) : NaN;

    if (mode === 'override_all') {
      if (!targetPlan) {
        toast.error("Por favor, selecione ou digite o nome do plano (ex: TP1, TP2, Silver, Gold).");
        return;
      }
      setInformedPlan(targetPlan);
      setPlanAssignmentMode('override_all');

      setRecords(prev => prev.map(rec => ({
        ...rec,
        planOrCategory: targetPlan,
        price: !isNaN(cleanPrice) && cleanPrice > 0 ? cleanPrice : rec.price
      })));

      toast.success(`Plano "${targetPlan}" aplicado a todos os ${records.length} acessos da planilha!`, {
        icon: '💳'
      });
    } else {
      setPlanAssignmentMode('keep_sheet');
      setInformedPlan('');
      if (originalSheetRecords.length > 0) {
        setRecords(originalSheetRecords.map(r => ({
          ...r,
          price: !isNaN(cleanPrice) && cleanPrice > 0 ? cleanPrice : r.price
        })));
      }
      toast.success("Mantidos os planos individuais identificados na planilha.");
    }

    setShowPlanModal(false);
  };

  // Re-run parsing if user changes sheet or column mapping
  const handleApplyCustomMapping = () => {
    if (!cachedRawWorkbook || !activeSheetName) return;
    const sheet = cachedRawWorkbook.Sheets[activeSheetName];
    if (!sheet) return;

    const rawRows: any[][] = XLSX.utils.sheet_to_json(sheet, { defval: '', header: 1 });
    let headerRowIdx = 0;
    for (let r = 0; r < Math.min(rawRows.length, 30); r++) {
      const row = rawRows[r] || [];
      const hasName = row.some((c: any) => normalize(String(c)).includes('nome') || normalize(String(c)).includes('usuario'));
      if (hasName) {
        headerRowIdx = r;
        break;
      }
    }

    const { records: parsedRecords, detectedPlatform } = parseRowsWithMapping(
      rawRows,
      headerRowIdx,
      detectedHeaders,
      activeMapping,
      fileName,
      activeSheetName
    );

    setRecords(parsedRecords);
    setDetectedPlatformName(detectedPlatform);
    setShowMappingPanel(false);
    toast.success(`Mapeamento reaplicado com sucesso! ${parsedRecords.length} acessos recalculados.`);
  };

  const handleSheetChange = (newSheetName: string) => {
    if (!cachedRawWorkbook) return;
    setIsProcessing(true);
    setTimeout(() => {
      processUploadedWorkbook(cachedRawWorkbook, fileName, newSheetName);
      setIsProcessing(false);
    }, 100);
  };

  // File upload handler (supports .xlsx, .xls, .csv with ArrayBuffer)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result as ArrayBuffer;
        // Using array buffer with cellDates preserves Unicode/Portuguese accents and dates cleanly
        const workbook = XLSX.read(buffer, { type: 'array', cellDates: true, codepage: 65001 });
        processUploadedWorkbook(workbook, file.name);
      } catch (err) {
        console.error("Erro ao ler arquivo:", err);
        toast.error("Erro ao ler o arquivo. Verifique se é um arquivo Excel (.xlsx, .xls) ou CSV válido.");
      } finally {
        setIsProcessing(false);
      }
    };

    reader.onerror = () => {
      toast.error("Erro na leitura do arquivo.");
      setIsProcessing(false);
    };

    reader.readAsArrayBuffer(file);
  };

  // Demo file generator for Gympass (realistic Wellhub Brazilian partner export)
  const handleLoadDemoGympass = () => {
    setIsProcessing(true);
    setTimeout(() => {
      const today = new Date();
      const currentYear = today.getFullYear();
      const currentMonth = today.getMonth();

      const sampleGympass = [
        { name: 'Lucas Gabriel Martins', plan: 'Silver+', price: 18.5, days: [2, 5, 8, 12, 16, 19, 23, 26], id: 'GP-901824' },
        { name: 'Rodrigo Alves Silva', plan: 'Gold', price: 24.0, days: [1, 4, 9, 11, 15, 21, 27], id: 'GP-442190' },
        { name: 'Felipe Henrique dos Santos', plan: 'Basic', price: 14.5, days: [2, 8, 15, 22, 29], id: 'GP-120938' },
        { name: 'Gustavo Henrique Pereira', plan: 'Platinum', price: 29.0, days: [3, 5, 10, 12, 17, 19, 24, 26], id: 'GP-772910' },
        { name: 'Thiago Barreto Mendes', plan: 'Silver', price: 16.5, days: [7, 14, 21, 28], id: 'GP-883921' },
        { name: 'Renato Silva Barbosa', plan: 'Gold', price: 24.0, days: [2, 9, 16, 23, 30], id: 'GP-349021' },
        { name: 'Carlos Eduardo Oliveira', plan: 'Starter', price: 12.0, days: [4, 11, 18, 25], id: 'GP-551029' },
        { name: 'Fernanda Lima Rocha', plan: 'Diamond', price: 34.0, days: [3, 6, 10, 13, 17, 20, 24, 27], id: 'GP-991820' }
      ];

      const demoRecords: AccessRecord[] = [];
      let counter = 1;

      sampleGympass.forEach(stu => {
        stu.days.forEach(day => {
          const d = new Date(currentYear, currentMonth, day, 9 + (day % 10), 15 * (day % 4), 0);
          const yyyy = d.getFullYear();
          const mm = String(d.getMonth() + 1).padStart(2, '0');
          const dd = String(d.getDate()).padStart(2, '0');
          const hh = String(d.getHours()).padStart(2, '0');
          const min = String(d.getMinutes()).padStart(2, '0');
          const iso = `${yyyy}-${mm}-${dd}`;
          const display = `${dd}/${mm}/${yyyy} ${hh}:${min}`;

          demoRecords.push({
            id: `gympass-${counter++}`,
            rawDate: display,
            displayDate: display,
            isoDate: iso,
            dateObj: d,
            studentName: stu.name,
            userId: stu.id,
            planOrCategory: stu.plan,
            platform: 'Gympass / Wellhub',
            status: 'Validado',
            validationCode: `GP${Math.floor(100000 + Math.random() * 900000)}`,
            unitOrGym: 'Unidade Principal',
            price: stu.price
          });
        });
      });

      setRecords(demoRecords);
      setFileName('Relatorio_Checkins_Gympass_Wellhub_Exemplo.xlsx');
      setActiveReportId(null);
      setDataSourceMode('current');
      setDetectedPlatformName('Gympass / Wellhub');
      setSelectedSystemFilter('gympass');

      const allIsos = demoRecords.map(r => r.isoDate).sort();
      setStartDate(allIsos[0]);
      setEndDate(allIsos[allIsos.length - 1]);
      setPeriodPreset('all');

      setIsProcessing(false);
      toast.success(`Exemplo de relatório oficial Gympass (Wellhub) carregado com ${demoRecords.length} acessos!`);
    }, 200);
  };

  // Demo file generator for TotalPass
  const handleLoadDemoTotalPass = () => {
    setIsProcessing(true);
    setTimeout(() => {
      const today = new Date();
      const currentYear = today.getFullYear();
      const currentMonth = today.getMonth();

      const sampleTotalPass = [
        { name: 'Mariana Souza Ribeiro', plan: 'TP2', price: 17.0, days: [3, 7, 10, 14, 18, 22, 25, 28], id: 'TP-229102' },
        { name: 'Camila Fernandes Costa', plan: 'TP1', price: 15.0, days: [6, 13, 20, 27], id: 'TP-110293' },
        { name: 'Beatriz Lima de Oliveira', plan: 'TP3', price: 21.0, days: [4, 11, 18, 25], id: 'TP-339201' },
        { name: 'Juliana Castro Nogueira', plan: 'TP2', price: 17.0, days: [8, 15, 22], id: 'TP-449102' },
        { name: 'Patricia Duarte Moreira', plan: 'TP1', price: 15.0, days: [5, 12, 19], id: 'TP-559102' },
        { name: 'Larissa Azevedo Ramos', plan: 'TP2', price: 17.0, days: [6, 13, 20], id: 'TP-669102' }
      ];

      const demoRecords: AccessRecord[] = [];
      let counter = 1;

      sampleTotalPass.forEach(stu => {
        stu.days.forEach(day => {
          const d = new Date(currentYear, currentMonth, day, 10 + (day % 8), 10 * (day % 5), 0);
          const yyyy = d.getFullYear();
          const mm = String(d.getMonth() + 1).padStart(2, '0');
          const dd = String(d.getDate()).padStart(2, '0');
          const hh = String(d.getHours()).padStart(2, '0');
          const min = String(d.getMinutes()).padStart(2, '0');
          const iso = `${yyyy}-${mm}-${dd}`;
          const display = `${dd}/${mm}/${yyyy} ${hh}:${min}`;

          demoRecords.push({
            id: `totalpass-${counter++}`,
            rawDate: display,
            displayDate: display,
            isoDate: iso,
            dateObj: d,
            studentName: stu.name,
            userId: stu.id,
            planOrCategory: stu.plan,
            platform: 'TotalPass',
            status: 'Validado',
            validationCode: `TP${Math.floor(100000 + Math.random() * 900000)}`,
            unitOrGym: 'Unidade Principal',
            price: stu.price
          });
        });
      });

      setRecords(demoRecords);
      setFileName('Relatorio_Checkins_TotalPass_Exemplo.xlsx');
      setActiveReportId(null);
      setDataSourceMode('current');
      setDetectedPlatformName('TotalPass');
      setSelectedSystemFilter('totalpass');

      const allIsos = demoRecords.map(r => r.isoDate).sort();
      setStartDate(allIsos[0]);
      setEndDate(allIsos[allIsos.length - 1]);
      setPeriodPreset('all');

      setIsProcessing(false);
      toast.success(`Exemplo de relatório oficial TotalPass carregado com ${demoRecords.length} acessos!`);
    }, 200);
  };

  // Download official templates (.xlsx) for Gympass and TotalPass
  const handleDownloadTemplate = (type: 'gympass' | 'totalpass') => {
    const workbook = XLSX.utils.book_new();

    if (type === 'gympass') {
      const templateData = [
        {
          'Data do check-in': '15/09/2024 14:30',
          'Nome do usuário': 'Lucas Gabriel Martins',
          'ID do usuário': 'GP-901824',
          'Plano': 'Silver+',
          'Valor líquido': 18.50,
          'Status': 'Validado',
          'Código de validação': 'GP892102'
        },
        {
          'Data do check-in': '16/09/2024 18:45',
          'Nome do usuário': 'Rodrigo Alves Silva',
          'ID do usuário': 'GP-442190',
          'Plano': 'Gold',
          'Valor líquido': 24.00,
          'Status': 'Validado',
          'Código de validação': 'GP192847'
        },
        {
          'Data do check-in': '17/09/2024 07:15',
          'Nome do usuário': 'Fernanda Lima Rocha',
          'ID do usuário': 'GP-991820',
          'Plano': 'Diamond',
          'Valor líquido': 34.00,
          'Status': 'Validado',
          'Código de validação': 'GP662819'
        }
      ];
      const worksheet = XLSX.utils.json_to_sheet(templateData);
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Check-ins');
      XLSX.writeFile(workbook, 'Modelo_Oficial_Gympass_Wellhub.xlsx');
      toast.success('Modelo oficial do Gympass (Wellhub) baixado com sucesso!');
    } else {
      const templateData = [
        {
          'Data': '15/09/2024 10:15',
          'Nome do Aluno': 'Mariana Souza Ribeiro',
          'Matrícula': 'TP-229102',
          'Plano': 'TP2',
          'Valor Repasse': 17.00,
          'Status': 'Validado',
          'Token': 'TP339102'
        },
        {
          'Data': '16/09/2024 19:20',
          'Nome do Aluno': 'Beatriz Lima de Oliveira',
          'Matrícula': 'TP-339201',
          'Plano': 'TP3',
          'Valor Repasse': 21.00,
          'Status': 'Validado',
          'Token': 'TP771928'
        }
      ];
      const worksheet = XLSX.utils.json_to_sheet(templateData);
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Acessos');
      XLSX.writeFile(workbook, 'Modelo_Oficial_TotalPass.xlsx');
      toast.success('Modelo oficial do TotalPass baixado com sucesso!');
    }
  };

  // SAVE / LANÇAR NO BANCO DE DADOS (Firestore)
  const handleSaveToDatabase = async () => {
    if (!records.length) {
      toast.error("Não há dados para salvar.");
      return;
    }

    if (!tenantDb || !tenantId) {
      toast.error("Banco de dados não conectado. Verifique suas permissões.");
      return;
    }

    setIsSavingToDb(true);
    try {
      const repo = new FirestorePartnerReportRepository(tenantDb, tenantId);

      const hasGympass = records.some(r => r.platform.includes('Gympass') || r.platform.includes('Wellhub'));
      const hasTotalpass = records.some(r => r.platform.includes('TotalPass'));
      let system: SavedPartnerReport['system'] = 'Misto';
      if (hasTotalpass && !hasGympass) system = 'TotalPass';
      else if (hasGympass && !hasTotalpass) system = 'Gympass / Wellhub';

      const allIsos = records.map(r => r.isoDate).filter(Boolean).sort();
      const batchStartDate = allIsos.length > 0 ? allIsos[0] : (startDate || '');
      const batchEndDate = allIsos.length > 0 ? allIsos[allIsos.length - 1] : (endDate || '');

      const uniqueStudentsCount = new Set(records.map(r => normalize(r.studentName))).size;
      const totalRepass = records.reduce((sum, r) => sum + (r.price || 0), 0);

      const cleanRecords: PartnerAccessRecordItem[] = records.map(r => ({
        id: r.id || crypto.randomUUID(),
        rawDate: r.rawDate || '',
        displayDate: r.displayDate || '',
        isoDate: r.isoDate || '',
        studentName: r.studentName || 'Não Identificado',
        userId: r.userId || '',
        planOrCategory: r.planOrCategory || '',
        platform: r.platform || system,
        status: r.status || '',
        validationCode: r.validationCode || '',
        unitOrGym: r.unitOrGym || '',
        price: typeof r.price === 'number' && !isNaN(r.price) ? r.price : 0
      }));

      const unitPriceVal = informedUnitPrice ? parseFloat(informedUnitPrice.replace(',', '.')) : undefined;

      const reportPayload: Omit<SavedPartnerReport, 'id'> = {
        fileName: fileName || `Lançamento_${system}_${new Date().toLocaleDateString('pt-BR')}`,
        system,
        startDate: batchStartDate,
        endDate: batchEndDate,
        totalAccesses: records.length,
        totalStudents: uniqueStudentsCount,
        totalRepass,
        uploadedAt: new Date().toISOString(),
        uploadedBy: user?.displayName || user?.email || 'Administrador',
        tenantId,
        records: cleanRecords
      };

      if (saveNotes && saveNotes.trim()) {
        reportPayload.notes = saveNotes.trim();
      }
      if (informedPlan && informedPlan.trim()) {
        reportPayload.batchPlan = informedPlan.trim();
      }
      if (unitPriceVal !== undefined && !isNaN(unitPriceVal)) {
        reportPayload.unitPrice = unitPriceVal;
      }

      const newId = await repo.addReport(reportPayload);

      setActiveReportId(newId);
      setShowSaveDialog(false);
      setSaveNotes('');
      toast.success("Dados de acessos lançados com sucesso no banco de dados!", {
        duration: 5000,
        icon: '💾'
      });
    } catch (err) {
      console.error("Erro ao salvar no banco de dados:", err);
      toast.error("Erro ao salvar no banco de dados. Tente novamente.");
    } finally {
      setIsSavingToDb(false);
    }
  };

  // LOAD SAVED REPORT FROM DATABASE
  const handleLoadSavedReport = (report: SavedPartnerReport) => {
    const loadedRecords: AccessRecord[] = (report.records || []).map(r => ({
      ...r,
      dateObj: r.isoDate ? new Date(r.isoDate) : null,
      reportId: report.id
    }));

    setRecords(loadedRecords);
    setFileName(report.fileName);
    setActiveReportId(report.id);
    setDataSourceMode('database_single');

    if (report.batchPlan) {
      setInformedPlan(report.batchPlan);
    } else {
      setInformedPlan('');
    }
    if (report.unitPrice) {
      setInformedUnitPrice(String(report.unitPrice));
    } else {
      setInformedUnitPrice('');
    }

    if (report.system === 'TotalPass') setSelectedSystemFilter('totalpass');
    else if (report.system === 'Gympass / Wellhub') setSelectedSystemFilter('gympass');
    else setSelectedSystemFilter('all');

    if (report.startDate && report.endDate) {
      setStartDate(report.startDate);
      setEndDate(report.endDate);
      setPeriodPreset('all');
    }

    setShowSavedReportsModal(false);
    toast.success(`Lote "${report.fileName}" carregado do banco de dados!`);
  };

  // LOAD ALL SAVED REPORTS (CONSOLIDATED DATABASE VIEW)
  const handleLoadAllSavedReports = () => {
    if (!savedReports.length) {
      toast.error("Nenhum relatório salvo no banco de dados.");
      return;
    }

    const consolidatedRecords: AccessRecord[] = [];
    savedReports.forEach(rep => {
      (rep.records || []).forEach(r => {
        consolidatedRecords.push({
          ...r,
          dateObj: r.isoDate ? new Date(r.isoDate) : null,
          reportId: rep.id
        });
      });
    });

    if (!consolidatedRecords.length) {
      toast.error("Os relatórios salvos não possuem registros de acessos.");
      return;
    }

    setRecords(consolidatedRecords);
    setFileName(`Consolidado Banco de Dados (${savedReports.length} Lotes)`);
    setActiveReportId(null);
    setDataSourceMode('database_consolidated');
    setSelectedSystemFilter('all');

    const validIsos = consolidatedRecords.map(r => r.isoDate).filter(Boolean).sort();
    if (validIsos.length > 0) {
      setStartDate(validIsos[0]);
      setEndDate(validIsos[validIsos.length - 1]);
      setPeriodPreset('all');
    }

    setShowSavedReportsModal(false);
    toast.success(`Consolidado de ${consolidatedRecords.length} acessos carregado do banco de dados!`);
  };

  // DELETE SAVED REPORT
  const handleDeleteSavedReport = async (reportId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!tenantDb || !tenantId) return;

    if (!window.confirm("Deseja realmente excluir este lançamento do banco de dados?")) {
      return;
    }

    setIsDeletingReportId(reportId);
    try {
      const repo = new FirestorePartnerReportRepository(tenantDb, tenantId);
      await repo.deleteReport(reportId);
      toast.success("Lançamento excluído com sucesso.");

      if (activeReportId === reportId) {
        setRecords([]);
        setFileName('');
        setActiveReportId(null);
        setDataSourceMode('current');
      }
    } catch (err) {
      console.error("Erro ao excluir relatório:", err);
      toast.error("Erro ao excluir do banco de dados.");
    } finally {
      setIsDeletingReportId(null);
    }
  };

  // Natural min and max dates in loaded records
  const fileDateRange = useMemo(() => {
    if (!records.length) return { min: '', max: '' };
    const validIsos = records.map(r => r.isoDate).filter(Boolean).sort();
    if (!validIsos.length) return { min: '', max: '' };
    return {
      min: validIsos[0],
      max: validIsos[validIsos.length - 1]
    };
  }, [records]);

  // Handle Quick Presets
  const applyPreset = (preset: 'all' | 'this_month' | 'last_month' | 'last_30' | 'last_15' | 'custom') => {
    setPeriodPreset(preset);
    const today = new Date();

    if (preset === 'all') {
      if (fileDateRange.min && fileDateRange.max) {
        setStartDate(fileDateRange.min);
        setEndDate(fileDateRange.max);
      }
      return;
    }

    if (preset === 'this_month') {
      const yyyy = today.getFullYear();
      const mm = String(today.getMonth() + 1).padStart(2, '0');
      const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
      setStartDate(`${yyyy}-${mm}-01`);
      setEndDate(`${yyyy}-${mm}-${String(lastDay).padStart(2, '0')}`);
      return;
    }

    if (preset === 'last_month') {
      const prevDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const yyyy = prevDate.getFullYear();
      const mm = String(prevDate.getMonth() + 1).padStart(2, '0');
      const lastDay = new Date(yyyy, prevDate.getMonth() + 1, 0).getDate();
      setStartDate(`${yyyy}-${mm}-01`);
      setEndDate(`${yyyy}-${mm}-${String(lastDay).padStart(2, '0')}`);
      return;
    }

    if (preset === 'last_30') {
      const past = new Date(today);
      past.setDate(today.getDate() - 30);
      setStartDate(past.toISOString().split('T')[0]);
      setEndDate(today.toISOString().split('T')[0]);
      return;
    }

    if (preset === 'last_15') {
      const past = new Date(today);
      past.setDate(today.getDate() - 15);
      setStartDate(past.toISOString().split('T')[0]);
      setEndDate(today.toISOString().split('T')[0]);
      return;
    }
  };

  // Filter records by the active SYSTEM FILTER first
  const systemFilteredRecords = useMemo(() => {
    if (selectedSystemFilter === 'all') return records;
    if (selectedSystemFilter === 'gympass') {
      return records.filter(r => r.platform.includes('Gympass') || r.platform.includes('Wellhub'));
    }
    if (selectedSystemFilter === 'totalpass') {
      return records.filter(r => r.platform.includes('TotalPass'));
    }
    return records;
  }, [records, selectedSystemFilter]);

  // Smart student matcher: cross-references Gympass student name with Academy database
  const findMatchingStudent = (rawStudentName: string, userId?: string): Student | undefined => {
    if (!students || students.length === 0) return undefined;
    const norm = normalize(rawStudentName);
    if (!norm) return undefined;

    // 1. Direct match by Matrícula / CPF if userId exists
    if (userId) {
      const normUserId = normalize(userId);
      const byId = students.find(s => {
        if (s.id && normalize(s.id) === normUserId) return true;
        if (s.cpf && normalize(s.cpf).replace(/\D/g, '') === normUserId.replace(/\D/g, '')) return true;
        return false;
      });
      if (byId) return byId;
    }

    // 2. Exact normalized name match
    const exact = students.find(s => normalize(s.name) === norm);
    if (exact) return exact;

    // 3. Handle inverted format: "Sobrenome, Nome" (common in some Gympass exports)
    if (rawStudentName.includes(',')) {
      const parts = rawStudentName.split(',').map(p => p.trim());
      if (parts.length === 2) {
        const inverted = normalize(`${parts[1]} ${parts[0]}`);
        const invMatch = students.find(s => normalize(s.name) === inverted);
        if (invMatch) return invMatch;
      }
    }

    // 4. First name + Last name match (e.g. "Lucas Martins" vs "Lucas Gabriel Martins")
    const normTokens = norm.split(' ').filter(w => w.length > 2);
    if (normTokens.length >= 2) {
      const firstToken = normTokens[0];
      const lastToken = normTokens[normTokens.length - 1];

      const byFirstLast = students.find(s => {
        const sTokens = normalize(s.name).split(' ').filter(w => w.length > 2);
        if (sTokens.length >= 2) {
          const sFirst = sTokens[0];
          const sLast = sTokens[sTokens.length - 1];
          return sFirst === firstToken && sLast === lastToken;
        }
        return false;
      });
      if (byFirstLast) return byFirstLast;
    }

    // 5. High-confidence containment (minimum 7 characters and at least 2 words)
    if (norm.length >= 7 && normTokens.length >= 2) {
      const partial = students.find(s => {
        const sNorm = normalize(s.name);
        return sNorm.includes(norm) || norm.includes(sNorm);
      });
      if (partial) return partial;
    }

    return undefined;
  };

  // Group records by student AND compute accesses inside selected period & system
  const aggregatedData = useMemo(() => {
    if (!systemFilteredRecords.length) return [];

    const map = new Map<string, StudentAccessSummary>();

    systemFilteredRecords.forEach(rec => {
      const normName = normalize(rec.studentName);
      if (!normName) return;

      if (!map.has(normName)) {
        const matched = findMatchingStudent(rec.studentName, rec.userId);

        map.set(normName, {
          studentName: rec.studentName,
          normalizedName: normName,
          matchedStudent: matched,
          periodAccesses: 0,
          periodAccessesList: [],
          firstAccessInPeriod: undefined,
          lastAccessInPeriod: undefined,
          periodRepassTotal: 0,
          totalFileAccesses: 0,
          allAccessesList: [],
          platforms: []
        });
      }

      const item = map.get(normName)!;
      item.totalFileAccesses += 1;
      item.allAccessesList.push(rec);

      if (!item.platforms.includes(rec.platform)) {
        item.platforms.push(rec.platform);
      }

      // Check if access date falls into selected period
      const matchesPeriod = (() => {
        if (!startDate && !endDate) return true;
        if (!rec.isoDate) return true;
        if (startDate && rec.isoDate < startDate) return false;
        if (endDate && rec.isoDate > endDate) return false;
        return true;
      })();

      if (matchesPeriod) {
        item.periodAccesses += 1;
        item.periodAccessesList.push(rec);

        if (rec.price) {
          item.periodRepassTotal += rec.price;
        }

        if (!item.firstAccessInPeriod) {
          item.firstAccessInPeriod = rec.displayDate;
        }
        item.lastAccessInPeriod = rec.displayDate;
      }
    });

    return Array.from(map.values());
  }, [systemFilteredRecords, students, startDate, endDate]);

  // Filter and sort the student access summary rows
  const filteredData = useMemo(() => {
    return aggregatedData
      .filter(item => {
        // Zero accesses filter inside period
        if (hideZeroAccesses && item.periodAccesses === 0) {
          return false;
        }

        // Matched student filter
        if (statusFilter === 'matched' && !item.matchedStudent) return false;
        if (statusFilter === 'unmatched' && item.matchedStudent) return false;

        // Search term
        if (searchTerm) {
          const term = normalize(searchTerm);
          const nameMatch = item.normalizedName.includes(term);
          const platformMatch = item.platforms.some(p => normalize(p).includes(term));
          const matchedStudentName = item.matchedStudent ? normalize(item.matchedStudent.name).includes(term) : false;
          return nameMatch || platformMatch || matchedStudentName;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'accesses_desc') return b.periodAccesses - a.periodAccesses || a.studentName.localeCompare(b.studentName);
        if (sortBy === 'accesses_asc') return a.periodAccesses - b.periodAccesses || a.studentName.localeCompare(b.studentName);
        if (sortBy === 'name_asc') return a.studentName.localeCompare(b.studentName);
        if (sortBy === 'repass_desc') return b.periodRepassTotal - a.periodRepassTotal;
        return 0;
      });
  }, [aggregatedData, hideZeroAccesses, statusFilter, searchTerm, sortBy]);

  // Overall statistics for the selected system and period
  const stats = useMemo(() => {
    const periodRecords = systemFilteredRecords.filter(r => {
      if (!startDate && !endDate) return true;
      if (!r.isoDate) return true;
      if (startDate && r.isoDate < startDate) return false;
      if (endDate && r.isoDate > endDate) return false;
      return true;
    });

    const studentsWithAccessInPeriod = aggregatedData.filter(i => i.periodAccesses > 0);
    const totalPeriodAccesses = periodRecords.length;
    const totalStudentsInPeriod = studentsWithAccessInPeriod.length;
    
    const matchedCount = studentsWithAccessInPeriod.filter(i => !!i.matchedStudent).length;
    const unmatchedCount = totalStudentsInPeriod - matchedCount;

    const gympassCount = periodRecords.filter(r => r.platform.includes('Gympass') || r.platform.includes('Wellhub')).length;
    const totalPassCount = periodRecords.filter(r => r.platform.includes('TotalPass')).length;

    const totalEstimatedRepass = periodRecords.reduce((acc, curr) => acc + (curr.price || 0), 0);
    const avgAccessesPerStudent = totalStudentsInPeriod > 0 ? (totalPeriodAccesses / totalStudentsInPeriod).toFixed(1) : '0';

    return {
      totalPeriodAccesses,
      totalStudentsInPeriod,
      totalFileStudents: aggregatedData.length,
      totalFileRecords: systemFilteredRecords.length,
      matchedCount,
      unmatchedCount,
      gympassCount,
      totalPassCount,
      totalEstimatedRepass,
      avgAccessesPerStudent
    };
  }, [systemFilteredRecords, aggregatedData, startDate, endDate]);

  // Format date string from YYYY-MM-DD to DD/MM/YYYY
  const formatDateBR = (iso: string) => {
    if (!iso) return '-';
    const parts = iso.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return iso;
  };

  // Export consolidated XLSX according to active system and period
  const exportConsolidated = () => {
    if (!filteredData.length) {
      toast.error("Não há dados filtrados para exportar.");
      return;
    }

    const periodStr = `${formatDateBR(startDate)} a ${formatDateBR(endDate)}`;
    const systemLabel = selectedSystemFilter === 'totalpass' ? 'TotalPass' : (selectedSystemFilter === 'gympass' ? 'Gympass' : 'Gympass_TotalPass');

    const exportRows = filteredData.map(item => ({
      'Aluno (Nome no Relatório)': item.studentName,
      'Plano Informado / Lote': item.allAccessesList[0]?.planOrCategory || informedPlan || '-',
      'Acessos no Período Selecionado': item.periodAccesses,
      'Total no Arquivo/Lote': item.totalFileAccesses,
      'Sistema(s)': item.platforms.join(', '),
      'Período Analisado': periodStr,
      'Primeiro Acesso no Período': item.firstAccessInPeriod || '-',
      'Último Acesso no Período': item.lastAccessInPeriod || '-',
      'Status no Sistema da Academia': item.matchedStudent ? 'Aluno Cadastrado' : 'Não Cadastrado',
      'Nome no Cadastro da Academia': item.matchedStudent?.name || '-',
      'Plano no Cadastro da Academia': item.matchedStudent?.planName || '-',
      'Situação da Matrícula': item.matchedStudent?.status || '-',
      'Repasse no Período (R$)': item.periodRepassTotal ? item.periodRepassTotal.toFixed(2) : '0.00'
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Acessos no Período');
    
    const fileSuffix = startDate && endDate ? `_${startDate}_a_${endDate}` : `_${new Date().toISOString().split('T')[0]}`;
    XLSX.writeFile(workbook, `Acessos_${systemLabel}${fileSuffix}.xlsx`);
    toast.success("Planilha de acessos do período exportada com sucesso!");
  };

  // Export PDF with worked/analyzed data and executive summary
  const exportPDF = () => {
    if (!filteredData.length) {
      toast.error("Não há dados filtrados para exportar.");
      return;
    }

    try {
      const doc = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4'
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      const periodStr = (startDate && endDate) 
        ? `${formatDateBR(startDate)} a ${formatDateBR(endDate)}` 
        : (startDate ? `A partir de ${formatDateBR(startDate)}` : (endDate ? `Até ${formatDateBR(endDate)}` : 'Período Completo / Todos'));
      
      const systemLabel = selectedSystemFilter === 'totalpass' 
        ? 'TotalPass' 
        : (selectedSystemFilter === 'gympass' ? 'Gympass (Wellhub)' : 'Todos (Gympass & TotalPass)');

      // 1. Header Banner / Box
      doc.setFillColor(24, 24, 27); // zinc-900
      doc.roundedRect(14, 10, pageWidth - 28, 26, 3, 3, 'F');

      // Accent gold strip on left
      doc.setFillColor(245, 158, 11); // amber-500
      doc.roundedRect(14, 10, 4, 26, 2, 2, 'F');

      // Header Texts
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(255, 255, 255);
      doc.text('GFTEAM LIMEIRA • RELATÓRIO DE CONCILIAÇÃO DE ACESSOS', 22, 18);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(212, 212, 216); // zinc-300
      doc.text(`Sistema: ${systemLabel}   |   Período: ${periodStr}   |   Plano do Lote: ${informedPlan || 'Planos Individuais'}`, 22, 25);

      doc.setFontSize(7.5);
      doc.setTextColor(161, 161, 170); // zinc-400
      doc.text(`Arquivo: ${fileName || 'Lançamento de Acessos'}   |   Emissão: ${new Date().toLocaleString('pt-BR')}   |   Operador: ${user?.displayName || user?.email || 'Administrador'}`, 22, 31);

      // 2. Summary KPI Metric Boxes (5 cards)
      const startYCards = 39;
      const cardHeight = 15;
      const numCards = 5;
      const totalWidth = pageWidth - 28;
      const gap = 3;
      const cardWidth = (totalWidth - (gap * (numCards - 1))) / numCards;

      const cardData = [
        { label: 'TOTAL ACESSOS PERÍODO', val: `${stats.totalPeriodAccesses}` },
        { label: 'ALUNOS COM ACESSO', val: `${stats.totalStudentsInPeriod}` },
        { 
          label: 'MATRICULADOS GFTEAM', 
          val: `${stats.matchedCount} (${stats.totalStudentsInPeriod > 0 ? Math.round((stats.matchedCount / stats.totalStudentsInPeriod) * 100) : 0}%)` 
        },
        { label: 'NÃO CADASTRADOS', val: `${stats.unmatchedCount}` },
        { 
          label: 'REPASSE ESTIMADO TOTAL', 
          val: `R$ ${stats.totalEstimatedRepass.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` 
        }
      ];

      cardData.forEach((c, idx) => {
        const x = 14 + idx * (cardWidth + gap);
        doc.setFillColor(244, 244, 245); // zinc-100
        doc.setDrawColor(228, 228, 231); // zinc-200
        doc.roundedRect(x, startYCards, cardWidth, cardHeight, 2, 2, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(113, 113, 122); // zinc-500
        doc.text(c.label, x + 3, startYCards + 5);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(24, 24, 27); // zinc-900
        doc.text(c.val, x + 3, startYCards + 11.5);
      });

      // 3. Table Rows
      const tableHead = [[
        '#',
        'Aluno (Nome no Relatório)',
        'Plano',
        'Acessos Período',
        'Total Lote',
        '1º Acesso',
        'Último Acesso',
        'Cruzamento Cadastro GFTeam',
        'Plano Academia',
        'Repasse Est.'
      ]];

      const tableBody = filteredData.map((item, index) => {
        const planText = item.allAccessesList[0]?.planOrCategory || informedPlan || '-';
        const statusText = item.matchedStudent 
          ? `[OK] ${item.matchedStudent.name} (${item.matchedStudent.status})` 
          : '[!] Não Cadastrado';
        const planGym = item.matchedStudent?.planName || '-';
        const repassText = item.periodRepassTotal 
          ? `R$ ${item.periodRepassTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` 
          : 'R$ 0,00';

        return [
          String(index + 1),
          item.studentName,
          planText,
          String(item.periodAccesses),
          String(item.totalFileAccesses),
          item.firstAccessInPeriod || '-',
          item.lastAccessInPeriod || '-',
          statusText,
          planGym,
          repassText
        ];
      });

      // Total row at bottom
      const totalRepassFormatted = `R$ ${stats.totalEstimatedRepass.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      const footRow = [[
        '',
        `TOTAL GERAL (${filteredData.length} alunos)`,
        '',
        String(stats.totalPeriodAccesses),
        String(stats.totalFileRecords),
        '',
        '',
        `${stats.matchedCount} matriculados / ${stats.unmatchedCount} não identificados`,
        '',
        totalRepassFormatted
      ]];

      autoTable(doc, {
        startY: startYCards + cardHeight + 4,
        head: tableHead,
        body: tableBody,
        foot: footRow,
        theme: 'striped',
        margin: { left: 14, right: 14, bottom: 12 },
        styles: {
          fontSize: 7.5,
          cellPadding: 1.8,
          valign: 'middle',
          textColor: [39, 39, 42],
          lineColor: [228, 228, 231],
          lineWidth: 0.1
        },
        headStyles: {
          fillColor: [39, 39, 42],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 7.5,
          halign: 'left'
        },
        footStyles: {
          fillColor: [244, 244, 245],
          textColor: [24, 24, 27],
          fontStyle: 'bold',
          fontSize: 7.5,
          lineColor: [212, 212, 216],
          lineWidth: 0.2
        },
        alternateRowStyles: {
          fillColor: [250, 250, 250]
        },
        columnStyles: {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 56, fontStyle: 'bold' },
          2: { cellWidth: 20 },
          3: { cellWidth: 22, halign: 'center', fontStyle: 'bold' },
          4: { cellWidth: 18, halign: 'center' },
          5: { cellWidth: 23, halign: 'center' },
          6: { cellWidth: 23, halign: 'center' },
          7: { cellWidth: 55 },
          8: { cellWidth: 22 },
          9: { cellWidth: 22, halign: 'right', fontStyle: 'bold' }
        },
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 7) {
            const cellVal = String(data.cell.raw);
            if (cellVal.includes('[!] Não Cadastrado')) {
              data.cell.styles.textColor = [225, 29, 72]; // rose-600
              data.cell.styles.fontStyle = 'bold';
            } else if (cellVal.includes('[OK]')) {
              data.cell.styles.textColor = [16, 149, 106]; // emerald-600
            }
          }
        }
      });

      // 4. Page numbering on all pages
      const totalPages = doc.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(150, 150, 150);
        doc.text(
          `GFTeam Limeira • Relatório de Conciliação de Acessos (${systemLabel}) • Emitido em ${new Date().toLocaleString('pt-BR')}`,
          14,
          pageHeight - 5
        );
        doc.text(
          `Página ${i} de ${totalPages}`,
          pageWidth - 14,
          pageHeight - 5,
          { align: 'right' }
        );
      }

      const fileSuffix = startDate && endDate ? `_${startDate}_a_${endDate}` : `_${new Date().toISOString().split('T')[0]}`;
      const safeFileName = `Relatorio_Acessos_${systemLabel.replace(/[^a-zA-Z0-9]/g, '_')}${fileSuffix}.pdf`;
      doc.save(safeFileName);
      toast.success("Relatório em PDF gerado e baixado com sucesso!", {
        icon: '📄'
      });
    } catch (error) {
      console.error("Erro ao gerar PDF:", error);
      toast.error("Erro ao gerar o arquivo PDF. Tente novamente.");
    }
  };

  const handleClear = () => {
    setRecords([]);
    setFileName('');
    setActiveReportId(null);
    setSearchTerm('');
    setStartDate('');
    setEndDate('');
    setPeriodPreset('all');
    setDataSourceMode('current');
    setCachedRawWorkbook(null);
    setAvailableSheets([]);
    setActiveSheetName('');
    setDetectedHeaders([]);
    setShowMappingPanel(false);
    setInformedPlan('');
    setInformedUnitPrice('');
    setOriginalSheetRecords([]);
    setShowPlanModal(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    toast.success("Visualização limpa.");
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 p-8 bg-gradient-to-r from-zinc-900 via-neutral-900 to-zinc-900 text-white rounded-[36px] shadow-2xl relative overflow-hidden border border-zinc-800">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-radial from-amber-500/10 via-transparent to-transparent pointer-events-none" />
        
        <div className="space-y-2 z-10 max-w-xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-full text-xs font-bold uppercase tracking-wider">
            <Building2 className="w-3.5 h-3.5" />
            Conciliação de Benefícios & Agregadores
          </div>
          <h2 className="text-3xl font-black italic tracking-tight font-display">
            Acessos Gympass & TotalPass
          </h2>
          <p className="text-zinc-400 text-sm leading-relaxed">
            Carregue sua planilha (.xlsx, .xls ou .csv) do <strong>Gympass (Wellhub)</strong> ou <strong>TotalPass</strong>. O sistema identifica automaticamente as colunas, cruza com os alunos matriculados, permite ajuste manual e grava os lançamentos no banco de dados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 z-10">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept=".xlsx, .xls, .csv"
            className="hidden"
          />

          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessing}
            className="px-6 py-3.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black rounded-2xl transition-all shadow-lg shadow-amber-500/20 flex items-center gap-2.5 active:scale-95 text-sm uppercase tracking-tight italic"
          >
            {isProcessing ? (
              <RefreshCw className="w-4 h-4 animate-spin text-zinc-950" />
            ) : (
              <UploadCloud className="w-4 h-4 text-zinc-950" />
            )}
            {records.length > 0 ? 'Substituir Planilha' : 'Carregar Planilha'}
          </button>

          {/* Inform Plan Button */}
          {records.length > 0 && (
            <button
              onClick={() => setShowPlanModal(true)}
              className={cn(
                "px-5 py-3.5 font-bold rounded-2xl transition-all border flex items-center gap-2 text-sm",
                informedPlan 
                  ? "bg-amber-500/15 text-amber-400 border-amber-500/40 hover:bg-amber-500/25"
                  : "bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200 border-zinc-700/80"
              )}
              title="Informar ou alterar plano desta planilha (ex: TP1, TP2, Silver, Gold)"
            >
              <CreditCard className="w-4 h-4 text-amber-400" />
              <span>{informedPlan ? `Plano: ${informedPlan}` : 'Informar Plano'}</span>
            </button>
          )}

          {/* Database History Button */}
          <button
            onClick={() => setShowSavedReportsModal(true)}
            className="px-5 py-3.5 bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200 font-bold rounded-2xl transition-all border border-zinc-700/80 flex items-center gap-2 text-sm relative"
            title="Ver lançamentos salvos no banco de dados"
          >
            <Database className="w-4 h-4 text-amber-400" />
            <span>Banco de Dados</span>
            {savedReports.length > 0 && (
              <span className="ml-1 px-2 py-0.5 bg-amber-500 text-zinc-950 text-xs font-black rounded-full">
                {savedReports.length}
              </span>
            )}
          </button>

          {/* Save to Database Button when spreadsheet is loaded and not yet in DB */}
          {records.length > 0 && (
            <button
              onClick={() => setShowSaveDialog(true)}
              disabled={isSavingToDb}
              className={cn(
                "px-5 py-3.5 font-bold rounded-2xl transition-all border flex items-center gap-2 text-sm",
                activeReportId 
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20"
                  : "bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black shadow-lg shadow-emerald-500/20"
              )}
              title="Salvar / Lançar este relatório no banco de dados"
            >
              {isSavingToDb ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : activeReportId ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Save className="w-4 h-4 text-zinc-950" />
              )}
              <span>{activeReportId ? 'Lançado no Banco' : 'Lançar no Banco'}</span>
            </button>
          )}

          {records.length === 0 && (
            <div className="flex items-center gap-2">
              <button
                onClick={handleLoadDemoGympass}
                disabled={isProcessing}
                className="px-4 py-3.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 font-bold rounded-2xl transition-all border border-rose-500/30 flex items-center gap-2 text-xs"
                title="Testar com dados reais do Gympass (Wellhub)"
              >
                <Sparkles className="w-3.5 h-3.5 text-rose-400" />
                Exemplo Gympass
              </button>
              <button
                onClick={handleLoadDemoTotalPass}
                disabled={isProcessing}
                className="px-4 py-3.5 bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 font-bold rounded-2xl transition-all border border-blue-500/30 flex items-center gap-2 text-xs"
                title="Testar com dados reais do TotalPass"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                Exemplo TotalPass
              </button>
            </div>
          )}

          {records.length > 0 && (
            <>
              <button
                onClick={exportConsolidated}
                className="px-5 py-3.5 bg-zinc-800 hover:bg-zinc-700 text-white font-bold rounded-2xl transition-all border border-zinc-700 flex items-center gap-2 text-sm"
                title="Exportar dados consolidados em Excel"
              >
                <Download className="w-4 h-4 text-emerald-400" />
                Exportar Excel
              </button>

              <button
                onClick={exportPDF}
                className="px-5 py-3.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-2xl transition-all shadow-lg shadow-rose-600/25 flex items-center gap-2 text-sm active:scale-95"
                title="Exportar dados trabalhados em relatório PDF com resumo executivo"
              >
                <FileText className="w-4 h-4 text-white" />
                Exportar PDF
              </button>

              <button
                onClick={handleClear}
                className="p-3.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 font-bold rounded-2xl transition-all border border-rose-500/20"
                title="Limpar relatório ativo"
              >
                <X className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* QUICK SYSTEM FILTER BAR */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5 mr-2">
            <Filter className="w-3.5 h-3.5 text-amber-500" />
            Filtrar Sistema:
          </span>

          <button
            onClick={() => setSelectedSystemFilter('all')}
            className={cn(
              "px-4 py-2 rounded-2xl text-xs font-black transition-all flex items-center gap-2 border",
              selectedSystemFilter === 'all'
                ? "bg-amber-500 text-zinc-950 border-amber-500 shadow-md shadow-amber-500/20"
                : "bg-zinc-50 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100"
            )}
          >
            <span>Todos os Sistemas</span>
            <span className={cn(
              "px-2 py-0.5 rounded-full text-[10px] font-bold",
              selectedSystemFilter === 'all' ? "bg-zinc-950/20 text-zinc-950" : "bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300"
            )}>
              {records.length}
            </span>
          </button>

          <button
            onClick={() => setSelectedSystemFilter('gympass')}
            className={cn(
              "px-4 py-2 rounded-2xl text-xs font-black transition-all flex items-center gap-2 border",
              selectedSystemFilter === 'gympass'
                ? "bg-rose-600 text-white border-rose-600 shadow-md shadow-rose-500/20"
                : "bg-rose-50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900/40 hover:bg-rose-100 dark:hover:bg-rose-950/40"
            )}
          >
            <div className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            <span>Gympass (Wellhub)</span>
            <span className={cn(
              "px-2 py-0.5 rounded-full text-[10px] font-bold",
              selectedSystemFilter === 'gympass' ? "bg-white/20 text-white" : "bg-rose-200/60 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300"
            )}>
              {records.filter(r => r.platform.includes('Gympass') || r.platform.includes('Wellhub')).length}
            </span>
          </button>

          <button
            onClick={() => setSelectedSystemFilter('totalpass')}
            className={cn(
              "px-4 py-2 rounded-2xl text-xs font-black transition-all flex items-center gap-2 border",
              selectedSystemFilter === 'totalpass'
                ? "bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/20"
                : "bg-blue-50 dark:bg-blue-950/20 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-900/40 hover:bg-blue-100 dark:hover:bg-blue-950/40"
            )}
          >
            <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
            <span>TotalPass</span>
            <span className={cn(
              "px-2 py-0.5 rounded-full text-[10px] font-bold",
              selectedSystemFilter === 'totalpass' ? "bg-white/20 text-white" : "bg-blue-200/60 dark:bg-blue-900/50 text-blue-800 dark:text-blue-300"
            )}>
              {records.filter(r => r.platform.includes('TotalPass')).length}
            </span>
          </button>
        </div>

        {/* Database Origin Badge & Column Adjuster Trigger */}
        <div className="flex items-center gap-3 text-xs">
          {records.length > 0 && detectedHeaders.length > 0 && (
            <button
              onClick={() => setShowMappingPanel(!showMappingPanel)}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all border",
                showMappingPanel 
                  ? "bg-amber-500 text-zinc-950 border-amber-500 shadow-sm"
                  : "bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200"
              )}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-500" />
              <span>Ajustar Colunas da Planilha</span>
            </button>
          )}

          <div className="flex items-center gap-2">
            <span className="text-zinc-400">Origem:</span>
            {dataSourceMode === 'database_consolidated' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 rounded-xl font-bold">
                <Database className="w-3.5 h-3.5" />
                Consolidado do Banco
              </span>
            ) : dataSourceMode === 'database_single' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-xl font-bold">
                <FileCheck className="w-3.5 h-3.5" />
                Lote Salvo no Banco
              </span>
            ) : records.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded-xl font-bold">
                <UploadCloud className="w-3.5 h-3.5" />
                Planilha Carregada
              </span>
            ) : (
              <span className="text-zinc-400 italic">Nenhum dado ativo</span>
            )}
          </div>
        </div>
      </div>

      {/* COLUMN MAPPING & DIAGNOSTIC PANEL (Solves custom or altered Gympass exports) */}
      {records.length > 0 && showMappingPanel && detectedHeaders.length > 0 && (
        <div className="bg-amber-50/50 dark:bg-zinc-900/90 border-2 border-amber-500/30 rounded-3xl p-6 shadow-xl space-y-6 animate-in slide-in-from-top-4 duration-300">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-amber-500/20">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-500 flex items-center justify-center">
                <Settings2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-black text-zinc-900 dark:text-white">
                  Mapeamento de Colunas da Planilha
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Verifique ou ajuste quais colunas do seu arquivo correspondem a cada dado de acesso.
                </p>
              </div>
            </div>

            {availableSheets.length > 1 && (
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-zinc-500">Aba da Planilha:</label>
                <select
                  value={activeSheetName}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  className="px-3 py-1.5 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-bold text-zinc-800 dark:text-zinc-200"
                >
                  {availableSheets.map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Name Column */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                Coluna do Aluno / Usuário:
              </label>
              <select
                value={activeMapping.name}
                onChange={(e) => setActiveMapping({ ...activeMapping, name: parseInt(e.target.value, 10) })}
                className="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-bold text-zinc-900 dark:text-zinc-100"
              >
                {detectedHeaders.map((h, idx) => (
                  <option key={idx} value={idx}>
                    Coluna {idx + 1}: {h || `(Vazia ${idx + 1})`}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-zinc-400">Identifica o nome de cada aluno.</p>
            </div>

            {/* Date Column */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-500" />
                Coluna da Data de Check-in:
              </label>
              <select
                value={activeMapping.date}
                onChange={(e) => setActiveMapping({ ...activeMapping, date: parseInt(e.target.value, 10) })}
                className="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-bold text-zinc-900 dark:text-zinc-100"
              >
                <option value={-1}>Não mapear / Ignorar</option>
                {detectedHeaders.map((h, idx) => (
                  <option key={idx} value={idx}>
                    Coluna {idx + 1}: {h || `(Vazia ${idx + 1})`}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-zinc-400">Data e hora do acesso/validação.</p>
            </div>

            {/* Price / Repasse */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Coluna de Valor / Repasse (R$):
              </label>
              <select
                value={activeMapping.price}
                onChange={(e) => setActiveMapping({ ...activeMapping, price: parseInt(e.target.value, 10) })}
                className="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-bold text-zinc-900 dark:text-zinc-100"
              >
                <option value={-1}>Não mapear / Ignorar</option>
                {detectedHeaders.map((h, idx) => (
                  <option key={idx} value={idx}>
                    Coluna {idx + 1}: {h || `(Vazia ${idx + 1})`}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-zinc-400">Valor líquido repassado à academia.</p>
            </div>

            {/* Plan / Category */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-purple-500" />
                Coluna do Plano / Categoria:
              </label>
              <select
                value={activeMapping.plan}
                onChange={(e) => setActiveMapping({ ...activeMapping, plan: parseInt(e.target.value, 10) })}
                className="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-bold text-zinc-900 dark:text-zinc-100"
              >
                <option value={-1}>Não mapear / Ignorar</option>
                {detectedHeaders.map((h, idx) => (
                  <option key={idx} value={idx}>
                    Coluna {idx + 1}: {h || `(Vazia ${idx + 1})`}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-zinc-400">Ex: Silver, Gold, TP1, Basic.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-amber-500/10">
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-zinc-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={ignoreCancelledCheckins}
                  onChange={(e) => setIgnoreCancelledCheckins(e.target.checked)}
                  className="rounded text-amber-500 focus:ring-amber-500 w-4 h-4"
                />
                <span>Ignorar check-ins cancelados ou rejeitados pelo Gympass</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowMappingPanel(false)}
                className="px-4 py-2 bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-bold text-xs rounded-xl"
              >
                Cancelar
              </button>
              <button
                onClick={handleApplyCustomMapping}
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs rounded-xl shadow-md transition-all"
              >
                Reaplicar Mapeamento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DIAGNOSTIC BANNER (Confirms Gympass vs TotalPass Identification & Informed Plan) */}
      {records.length > 0 && !showMappingPanel && (
        <div className="bg-gradient-to-r from-zinc-50 via-amber-50/20 to-zinc-50 dark:from-zinc-900 dark:via-zinc-900/80 dark:to-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
              <CheckCircle className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-black text-zinc-900 dark:text-white">
                  {detectedPlatformName === 'Gympass / Wellhub' ? 'Gympass (Wellhub) Identificado' : detectedPlatformName === 'TotalPass' ? 'TotalPass Identificado' : 'Relatório Misto Identificado'}
                </span>
                <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-md text-[10px] font-black uppercase">
                  Automático
                </span>
                {informedPlan ? (
                  <span className="px-2.5 py-0.5 bg-amber-500 text-zinc-950 rounded-lg text-xs font-black flex items-center gap-1 shadow-xs">
                    <CreditCard className="w-3.5 h-3.5" />
                    Plano Informado: {informedPlan}
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-lg text-xs font-bold flex items-center gap-1">
                    <Tag className="w-3 h-3 text-zinc-400" />
                    Planos Originais da Planilha
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                Arquivo: <strong>{fileName}</strong> • Aluno: <em>{detectedHeaders[activeMapping.name] || 'Coluna 1'}</em> • Data: <em>{detectedHeaders[activeMapping.date] || 'Data'}</em>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => setShowPlanModal(true)}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs rounded-xl shadow-xs flex items-center gap-1.5 transition-all"
              title="Definir de qual plano é esta planilha (ex: TP1, TP2, Silver, Gold)"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>{informedPlan ? `Alterar Plano (${informedPlan})` : 'Informar Plano do Lote'}</span>
            </button>

            <button
              onClick={() => setShowMappingPanel(true)}
              className="px-3.5 py-2 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-bold text-xs rounded-xl border border-zinc-200 dark:border-zinc-700 flex items-center gap-1.5 transition-colors"
            >
              <Settings2 className="w-3.5 h-3.5 text-zinc-400" />
              <span>Ajustar Colunas</span>
            </button>
          </div>
        </div>
      )}

      {/* When no file is uploaded yet */}
      {records.length === 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div 
            onClick={() => fileInputRef.current?.click()}
            className="md:col-span-2 border-2 border-dashed border-zinc-300 dark:border-zinc-800 hover:border-amber-500/50 bg-white dark:bg-zinc-900/50 rounded-[32px] p-12 text-center cursor-pointer transition-all hover:bg-zinc-50 dark:hover:bg-zinc-900 group"
          >
            <div className="w-20 h-20 rounded-3xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto mb-6 group-hover:scale-110 transition-transform">
              <FileSpreadsheet className="w-10 h-10" />
            </div>
            <h3 className="text-xl font-black text-zinc-900 dark:text-white mb-2">
              Clique aqui para selecionar seu arquivo de check-ins
            </h3>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto mb-6">
              Faça upload do relatório baixado do <strong>Gympass (Wellhub)</strong> ou <strong>TotalPass</strong> para somar os acessos de cada aluno e cruzar com o cadastro.
            </p>
            <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-4 py-2 rounded-xl border border-amber-200 dark:border-amber-900/50">
              Compatível com .xlsx, .xls e .csv (Portal Gympass & TotalPass)
            </div>
          </div>

          <div className="bg-zinc-50 dark:bg-zinc-900/40 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
                <Database className="w-6 h-6" />
              </div>
              <h4 className="text-base font-bold text-zinc-900 dark:text-white">
                Modelos Oficiais & Demonstrações:
              </h4>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Teste o leitor ou baixe as planilhas modelo do Gympass e TotalPass para comparar o formato:
              </p>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  onClick={() => handleDownloadTemplate('gympass')}
                  className="p-3 bg-rose-50 dark:bg-rose-950/20 hover:bg-rose-100 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900/30 rounded-2xl text-xs font-bold flex flex-col items-center justify-center gap-1 transition-colors"
                >
                  <FileDown className="w-4 h-4 text-rose-500" />
                  <span>Modelo Gympass</span>
                </button>
                <button
                  onClick={() => handleDownloadTemplate('totalpass')}
                  className="p-3 bg-blue-50 dark:bg-blue-950/20 hover:bg-blue-100 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-900/30 rounded-2xl text-xs font-bold flex flex-col items-center justify-center gap-1 transition-colors"
                >
                  <FileDown className="w-4 h-4 text-blue-500" />
                  <span>Modelo TotalPass</span>
                </button>
              </div>

              {savedReports.length > 0 && (
                <div className="p-3 bg-white dark:bg-zinc-800/80 rounded-2xl border border-zinc-200 dark:border-zinc-700/60 space-y-2 mt-4">
                  <div className="flex items-center justify-between text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    <span>Lançamentos salvos:</span>
                    <span className="px-2 py-0.5 bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-md">
                      {savedReports.length} lotes
                    </span>
                  </div>
                  <button
                    onClick={handleLoadAllSavedReports}
                    className="w-full py-2 px-3 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-xl transition-all"
                  >
                    Carregar Consolidado do Banco
                  </button>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex flex-col gap-2">
              <button
                onClick={handleLoadDemoGympass}
                className="w-full py-2.5 px-3 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Testar com Exemplo Gympass
              </button>
              <button
                onClick={handleLoadDemoTotalPass}
                className="w-full py-2.5 px-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Testar com Exemplo TotalPass
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content when file or database batch is loaded */}
      {records.length > 0 && (
        <>
          {/* Action notification banner if not saved */}
          {!activeReportId && dataSourceMode === 'current' && (
            <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-800 dark:text-amber-300">
              <div className="flex items-center gap-3">
                <Database className="w-5 h-5 text-amber-500 shrink-0" />
                <p className="text-xs font-bold">
                  Esta planilha ainda não foi gravada no banco de dados. Clique em <strong>"Lançar no Banco"</strong> para armazenar o histórico permanentemente.
                </p>
              </div>
              <button
                onClick={() => setShowSaveDialog(true)}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs rounded-xl shrink-0 transition-all shadow-xs"
              >
                Lançar no Banco Agora
              </button>
            </div>
          )}

          {/* PERIOD SELECTION CARD */}
          <div className="bg-white dark:bg-zinc-900 border-2 border-amber-500/30 dark:border-amber-500/20 rounded-[32px] p-6 lg:p-8 shadow-xl shadow-amber-500/5 relative overflow-hidden">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6 pb-6 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0 mt-1">
                  <CalendarRange className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-xl font-black text-zinc-900 dark:text-white">
                      Período de Apuração dos Acessos
                    </h3>
                    <span className="text-xs font-black uppercase tracking-wider px-2.5 py-0.5 bg-amber-500 text-zinc-950 rounded-full">
                      Filtro Ativo
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    Defina o período para somar os acessos de cada aluno. A contagem de treinos do sistema selecionado é recalculada instantaneamente.
                  </p>
                </div>
              </div>

              {/* Date Inputs */}
              <div className="flex flex-wrap items-center gap-3 bg-zinc-50 dark:bg-zinc-800/60 p-2.5 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80">
                <div className="flex items-center gap-2">
                  <label htmlFor="period-start-date" className="text-xs font-bold text-zinc-500 uppercase tracking-wider pl-2">
                    De:
                  </label>
                  <input
                    id="period-start-date"
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      setPeriodPreset('custom');
                    }}
                    className="px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-bold text-zinc-800 dark:text-zinc-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="period-end-date" className="text-xs font-bold text-zinc-500 uppercase tracking-wider">
                    Até:
                  </label>
                  <input
                    id="period-end-date"
                    type="date"
                    value={endDate}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      setPeriodPreset('custom');
                    }}
                    className="px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-bold text-zinc-800 dark:text-zinc-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                {(startDate || endDate) && (
                  <button
                    onClick={() => applyPreset('all')}
                    className="p-2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                    title="Redefinir para período total do arquivo"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Quick Preset Badges */}
            <div className="pt-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5 mr-2">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  Atalhos de Período:
                </span>

                <button
                  onClick={() => applyPreset('all')}
                  className={cn(
                    "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border",
                    periodPreset === 'all'
                      ? "bg-amber-500 text-zinc-950 border-amber-500 shadow-sm"
                      : "bg-zinc-100 dark:bg-zinc-800/60 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200"
                  )}
                >
                  Período Completo da Planilha
                </button>

                <button
                  onClick={() => applyPreset('this_month')}
                  className={cn(
                    "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border",
                    periodPreset === 'this_month'
                      ? "bg-amber-500 text-zinc-950 border-amber-500 shadow-sm"
                      : "bg-zinc-100 dark:bg-zinc-800/60 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200"
                  )}
                >
                  Mês Atual
                </button>

                <button
                  onClick={() => applyPreset('last_month')}
                  className={cn(
                    "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border",
                    periodPreset === 'last_month'
                      ? "bg-amber-500 text-zinc-950 border-amber-500 shadow-sm"
                      : "bg-zinc-100 dark:bg-zinc-800/60 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200"
                  )}
                >
                  Mês Anterior
                </button>

                <button
                  onClick={() => applyPreset('last_30')}
                  className={cn(
                    "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border",
                    periodPreset === 'last_30'
                      ? "bg-amber-500 text-zinc-950 border-amber-500 shadow-sm"
                      : "bg-zinc-100 dark:bg-zinc-800/60 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200"
                  )}
                >
                  Últimos 30 Dias
                </button>
              </div>

              {fileDateRange.min && fileDateRange.max && (
                <div className="text-xs text-zinc-400 font-medium">
                  Datas detectadas no arquivo: <strong className="text-zinc-700 dark:text-zinc-300">{formatDateBR(fileDateRange.min)}</strong> até <strong className="text-zinc-700 dark:text-zinc-300">{formatDateBR(fileDateRange.max)}</strong>
                </div>
              )}
            </div>
          </div>

          {/* STATS CARDS */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-zinc-400 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider">Acessos no Período</span>
                <CheckCircle2 className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-3xl font-black text-zinc-900 dark:text-white">
                {stats.totalPeriodAccesses}
              </div>
              <p className="text-[11px] text-zinc-400 mt-1">
                De um total de {stats.totalFileRecords} acessos no escopo
              </p>
            </div>

            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-zinc-400 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider">Alunos com Acesso</span>
                <Users className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-3xl font-black text-zinc-900 dark:text-white">
                {stats.totalStudentsInPeriod}
              </div>
              <p className="text-[11px] text-zinc-400 mt-1">
                Média de {stats.avgAccessesPerStudent} acessos por aluno no período
              </p>
            </div>

            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-zinc-400 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider">Cruzamento Alunos</span>
                <UserCheck className="w-4 h-4 text-blue-500" />
              </div>
              <div className="text-3xl font-black text-zinc-900 dark:text-white flex items-baseline gap-2">
                <span>{stats.matchedCount}</span>
                <span className="text-xs font-bold text-zinc-400">cadastrados</span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-1">
                {stats.unmatchedCount} novos / não encontrados na base
              </p>
            </div>

            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-zinc-400 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider">Repasse Estimado</span>
                <TrendingUp className="w-4 h-4 text-purple-500" />
              </div>
              <div className="text-3xl font-black text-emerald-600 dark:text-emerald-400">
                R$ {stats.totalEstimatedRepass.toFixed(2)}
              </div>
              <p className="text-[11px] text-zinc-400 mt-1">
                Soma dos valores informados no período
              </p>
            </div>
          </div>

          {/* TABLE CONTROLS & FILTERS */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              {/* Search Bar */}
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  placeholder="Buscar por nome do aluno ou plataforma..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-2xl text-xs font-medium focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                />
              </div>

              {/* Status & Options Filters */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Status Filter */}
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-2xl text-xs font-bold text-zinc-700 dark:text-zinc-300"
                >
                  <option value="all">Todos os Alunos</option>
                  <option value="matched">Apenas Cadastrados na Academia</option>
                  <option value="unmatched">Apenas Não Cadastrados / Novos</option>
                </select>

                {/* Sort Order */}
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-2xl text-xs font-bold text-zinc-700 dark:text-zinc-300"
                >
                  <option value="accesses_desc">Mais Acessos no Período</option>
                  <option value="accesses_asc">Menos Acessos no Período</option>
                  <option value="name_asc">Nome do Aluno (A-Z)</option>
                  <option value="repass_desc">Maior Repasse no Período</option>
                </select>

                {/* Hide zero accesses */}
                <label className="flex items-center gap-2 px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-2xl text-xs font-bold text-zinc-600 dark:text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hideZeroAccesses}
                    onChange={(e) => setHideZeroAccesses(e.target.checked)}
                    className="rounded text-amber-500 focus:ring-amber-500"
                  />
                  <span>Ocultar com 0 acessos no período</span>
                </label>
              </div>
            </div>

            {/* RESULTS COUNTER */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-zinc-500 border-t border-zinc-100 dark:border-zinc-800 pt-3">
              <div className="flex items-center gap-3 flex-wrap">
                <span>
                  Mostrando <strong>{filteredData.length}</strong> alunos com acessos apurados
                </span>
                <span className="hidden md:inline text-zinc-300 dark:text-zinc-700">•</span>
                <span className="hidden md:inline">
                  Período ativo: <strong>{startDate ? formatDateBR(startDate) : 'Início'}</strong> até <strong>{endDate ? formatDateBR(endDate) : 'Fim'}</strong>
                </span>
              </div>

              {/* Quick Export Actions */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={exportPDF}
                  className="px-3 py-1.5 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900/40 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs active:scale-95"
                  title="Exportar dados trabalhados em relatório PDF com resumo executivo"
                >
                  <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  Exportar PDF
                </button>
                <button
                  type="button"
                  onClick={exportConsolidated}
                  className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs active:scale-95"
                  title="Exportar dados filtrados em planilha Excel"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Exportar Excel
                </button>
              </div>
            </div>
          </div>

          {/* STUDENTS & ACCESSES LIST */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 text-[11px] font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    <th className="py-4 px-6">Aluno (Relatório)</th>
                    <th className="py-4 px-4 text-center">Acessos no Período</th>
                    <th className="py-4 px-4 text-center">Total no Lote</th>
                    <th className="py-4 px-4">Primeiro Acesso</th>
                    <th className="py-4 px-4">Último Acesso</th>
                    <th className="py-4 px-4">Repasse Período</th>
                    <th className="py-4 px-4">Cruzamento Academia</th>
                    <th className="py-4 px-6 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60 text-xs font-medium">
                  {filteredData.map((summary) => {
                    const isExpanded = expandedStudent === summary.normalizedName;
                    const hasAccessInPeriod = summary.periodAccesses > 0;

                    return (
                      <React.Fragment key={summary.normalizedName}>
                        <tr className={cn(
                          "hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors",
                          !hasAccessInPeriod && "opacity-60 bg-zinc-50/30"
                        )}>
                          {/* Student Name */}
                          <td className="py-4 px-6">
                            <div className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                              <span>{summary.studentName}</span>
                              {summary.platforms.map(p => (
                                <span
                                  key={p}
                                  className={cn(
                                    "px-2 py-0.5 rounded-md text-[10px] font-black",
                                    p.includes('TotalPass') 
                                      ? "bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                                      : "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                                  )}
                                >
                                  {p.includes('TotalPass') ? 'TotalPass' : 'Gympass'}
                                </span>
                              ))}
                            </div>
                            {summary.matchedStudent && (
                              <div className="text-[11px] text-zinc-400 mt-0.5 flex items-center gap-1.5">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                <span>Cadastrado como: {summary.matchedStudent.name}</span>
                              </div>
                            )}
                          </td>

                          {/* Period Accesses */}
                          <td className="py-4 px-4 text-center">
                            <div className={cn(
                              "inline-flex items-center justify-center min-w-[42px] px-2.5 py-1 rounded-xl font-black text-sm",
                              summary.periodAccesses > 0 
                                ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                                : "bg-zinc-100 dark:bg-zinc-800 text-zinc-400"
                            )}>
                              {summary.periodAccesses}
                            </div>
                          </td>

                          {/* Total File Accesses */}
                          <td className="py-4 px-4 text-center text-zinc-500 font-bold">
                            {summary.totalFileAccesses}
                          </td>

                          {/* First Access */}
                          <td className="py-4 px-4 text-zinc-500">
                            {summary.firstAccessInPeriod || '-'}
                          </td>

                          {/* Last Access */}
                          <td className="py-4 px-4 text-zinc-500">
                            {summary.lastAccessInPeriod || '-'}
                          </td>

                          {/* Repass Total in Period */}
                          <td className="py-4 px-4 font-bold text-zinc-900 dark:text-zinc-100">
                            {summary.periodRepassTotal > 0 ? (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                R$ {summary.periodRepassTotal.toFixed(2)}
                              </span>
                            ) : '-'}
                          </td>

                          {/* Match Status in Gym */}
                          <td className="py-4 px-4">
                            {summary.matchedStudent ? (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-xl font-bold text-[11px]">
                                <UserCheck className="w-3 h-3" />
                                <span>{summary.matchedStudent.planName || 'Aluno Ativo'}</span>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-zinc-100 dark:bg-zinc-800 text-zinc-500 rounded-xl font-bold text-[11px]">
                                <span>Não Cadastrado</span>
                              </div>
                            )}
                          </td>

                          {/* Action Expand */}
                          <td className="py-4 px-6 text-right">
                            <button
                              onClick={() => setExpandedStudent(isExpanded ? null : summary.normalizedName)}
                              className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-bold rounded-xl transition-all inline-flex items-center gap-1 text-[11px]"
                            >
                              <span>{isExpanded ? 'Ocultar' : 'Ver Detalhes'}</span>
                              {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>
                          </td>
                        </tr>

                        {/* EXPANDED DETAILS ACCORDION */}
                        {isExpanded && (
                          <tr className="bg-zinc-50/50 dark:bg-zinc-800/20 border-b border-zinc-200 dark:border-zinc-800">
                            <td colSpan={8} className="p-6">
                              <div className="space-y-4">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-zinc-200 dark:border-zinc-700/60">
                                  <div className="flex items-center gap-2">
                                    <h5 className="font-bold text-zinc-900 dark:text-white text-sm">
                                      Histórico de Check-ins de {summary.studentName}
                                    </h5>
                                    <span className="text-xs px-2 py-0.5 bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-md font-bold">
                                      {summary.periodAccessesList.length} no período
                                    </span>
                                  </div>

                                  {summary.matchedStudent && (
                                    <div className="text-xs text-zinc-500 flex items-center gap-2">
                                      <span>Matrícula/ID: <strong>{summary.matchedStudent.id}</strong></span>
                                      <span>•</span>
                                      <span>Plano: <strong>{summary.matchedStudent.planName}</strong></span>
                                      <span>•</span>
                                      <span>Situação: <strong>{summary.matchedStudent.status}</strong></span>
                                    </div>
                                  )}
                                </div>

                                {/* List of check-ins */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                  {summary.allAccessesList.map((acc, accIdx) => {
                                    const inCurrentPeriod = summary.periodAccessesList.some(p => p.id === acc.id);

                                    return (
                                      <div
                                        key={accIdx}
                                        className={cn(
                                          "p-3 rounded-2xl border text-xs space-y-1 transition-all",
                                          inCurrentPeriod
                                            ? "bg-white dark:bg-zinc-900 border-amber-500/30 shadow-xs"
                                            : "bg-zinc-100/60 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 opacity-60"
                                        )}
                                      >
                                        <div className="flex items-center justify-between">
                                          <span className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                                            <Calendar className="w-3.5 h-3.5 text-amber-500" />
                                            {acc.displayDate}
                                          </span>
                                          <span className={cn(
                                            "text-[10px] font-bold px-1.5 py-0.5 rounded-md",
                                            inCurrentPeriod 
                                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                              : "bg-zinc-200 dark:bg-zinc-700 text-zinc-500"
                                          )}>
                                            {inCurrentPeriod ? 'No Período' : 'Fora do Período'}
                                          </span>
                                        </div>

                                        <div className="flex items-center justify-between text-zinc-500 text-[11px] pt-1 border-t border-zinc-100 dark:border-zinc-800">
                                          <span>Plano: <strong>{acc.planOrCategory || '-'}</strong></span>
                                          {acc.price ? (
                                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                              R$ {acc.price.toFixed(2)}
                                            </span>
                                          ) : null}
                                        </div>

                                        {acc.validationCode && (
                                          <div className="text-[10px] text-zinc-400 font-mono">
                                            Token: {acc.validationCode}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}

                  {filteredData.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-zinc-400">
                        Nenhum aluno encontrado para os filtros selecionados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* SAVE REPORT DIALOG MODAL */}
      {showSaveDialog && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-6 max-w-lg w-full shadow-2xl space-y-5 animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-black text-zinc-900 dark:text-white">
                    Lançar Relatório no Banco de Dados
                  </h4>
                  <p className="text-xs text-zinc-500">
                    Grave todos os check-ins no banco de dados da academia
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowSaveDialog(false)}
                className="p-2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-zinc-50 dark:bg-zinc-800/50 p-4 rounded-2xl space-y-2 text-xs">
              <div className="flex justify-between text-zinc-600 dark:text-zinc-300">
                <span>Arquivo:</span>
                <strong className="text-zinc-900 dark:text-white">{fileName}</strong>
              </div>
              <div className="flex justify-between text-zinc-600 dark:text-zinc-300">
                <span>Total de Acessos a lançar:</span>
                <strong className="text-zinc-900 dark:text-white">{records.length} check-ins</strong>
              </div>
              <div className="flex justify-between text-zinc-600 dark:text-zinc-300">
                <span>Total de Alunos Únicos:</span>
                <strong className="text-zinc-900 dark:text-white">{stats.totalFileStudents} alunos</strong>
              </div>
              <div className="flex justify-between text-zinc-600 dark:text-zinc-300">
                <span>Período Apurado:</span>
                <strong className="text-zinc-900 dark:text-white">{formatDateBR(startDate)} a {formatDateBR(endDate)}</strong>
              </div>
              {informedPlan && (
                <div className="flex justify-between text-zinc-600 dark:text-zinc-300">
                  <span>Plano Informado:</span>
                  <strong className="text-amber-500 font-bold">{informedPlan}</strong>
                </div>
              )}
              <div className="flex justify-between text-zinc-600 dark:text-zinc-300">
                <span>Repasse Total Previsto:</span>
                <strong className="text-emerald-600 dark:text-emerald-400">R$ {stats.totalEstimatedRepass.toFixed(2)}</strong>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="save-batch-notes" className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                Observações deste Lançamento (Opcional):
              </label>
              <textarea
                id="save-batch-notes"
                value={saveNotes}
                onChange={(e) => setSaveNotes(e.target.value)}
                placeholder="Ex: Fechamento de Setembro/2024 conferido com repasse bancário..."
                rows={3}
                className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:outline-hidden focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3">
              <button
                onClick={() => setShowSaveDialog(false)}
                className="px-4 py-2.5 text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 font-bold text-xs"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveToDatabase}
                disabled={isSavingToDb}
                className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-emerald-500/20"
              >
                {isSavingToDb ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                Confirmar Lançamento no Banco
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SAVED REPORTS HISTORY MODAL */}
      {showSavedReportsModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-6 max-w-3xl w-full shadow-2xl space-y-6 max-h-[90vh] flex flex-col animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
                  <History className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-black text-zinc-900 dark:text-white">
                    Histórico de Lançamentos no Banco de Dados
                  </h4>
                  <p className="text-xs text-zinc-500">
                    Relatórios do Gympass e TotalPass gravados na academia
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowSavedReportsModal(false)}
                className="p-2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* List of saved reports */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {isLoadingSavedReports ? (
                <div className="py-12 text-center text-zinc-400 flex flex-col items-center gap-2">
                  <RefreshCw className="w-6 h-6 animate-spin text-amber-500" />
                  <span>Carregando dados do banco...</span>
                </div>
              ) : savedReports.length === 0 ? (
                <div className="py-12 text-center text-zinc-400">
                  Nenhum relatório foi lançado no banco de dados ainda.
                </div>
              ) : (
                savedReports.map(rep => {
                  const isActive = activeReportId === rep.id;

                  return (
                    <div
                      key={rep.id}
                      onClick={() => handleLoadSavedReport(rep)}
                      className={cn(
                        "p-4 rounded-2xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 group",
                        isActive
                          ? "bg-amber-500/10 border-amber-500/40 shadow-sm"
                          : "bg-zinc-50 dark:bg-zinc-800/40 hover:bg-zinc-100 dark:hover:bg-zinc-800 border-zinc-200 dark:border-zinc-700/80"
                      )}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h5 className="font-bold text-sm text-zinc-900 dark:text-white group-hover:text-amber-500 transition-colors">
                            {rep.fileName}
                          </h5>
                          <span className={cn(
                            "px-2 py-0.5 rounded-md text-[10px] font-black",
                            rep.system === 'TotalPass' 
                              ? "bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                              : rep.system === 'Gympass / Wellhub'
                              ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                              : "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300"
                          )}>
                            {rep.system}
                          </span>
                          {isActive && (
                            <span className="px-2 py-0.5 bg-emerald-500 text-zinc-950 rounded-md text-[10px] font-black">
                              Ativo na Tela
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
                          <span>Período: <strong>{formatDateBR(rep.startDate)} a {formatDateBR(rep.endDate)}</strong></span>
                          <span>•</span>
                          <span><strong>{rep.totalAccesses}</strong> check-ins</span>
                          <span>•</span>
                          <span><strong>{rep.totalStudents}</strong> alunos</span>
                          <span>•</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                            R$ {rep.totalRepass.toFixed(2)}
                          </span>
                        </div>

                        {rep.notes && (
                          <p className="text-[11px] text-zinc-400 italic">
                            "{rep.notes}"
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={(e) => handleDeleteSavedReport(rep.id, e)}
                          disabled={isDeletingReportId === rep.id}
                          className="p-2.5 text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-xl transition-all"
                          title="Excluir do banco de dados"
                        >
                          {isDeletingReportId === rep.id ? (
                            <RefreshCw className="w-4 h-4 animate-spin text-rose-500" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {savedReports.length > 0 && (
              <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                <span className="text-xs text-zinc-500">
                  Total de {savedReports.length} lote(s) salvos no banco
                </span>
                <button
                  onClick={handleLoadAllSavedReports}
                  className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs rounded-xl shadow-md transition-all flex items-center gap-2"
                >
                  <Database className="w-4 h-4" />
                  Carregar Todos os Lotes Consolidados
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* INFORM PLAN MODAL (User request: ao carregar a planilha permita que eu informe de qual plano é) */}
      {showPlanModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-6 sm:p-8 max-w-xl w-full shadow-2xl space-y-6 animate-in zoom-in-95">
            <div className="flex items-start justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
                  <CreditCard className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-lg font-black text-zinc-900 dark:text-white">
                    De qual plano é esta planilha?
                  </h4>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {detectedPlatformName === 'TotalPass' ? 'TotalPass' : detectedPlatformName === 'Gympass / Wellhub' ? 'Gympass (Wellhub)' : 'Plataforma parceira'}: selecione ou digite o plano correspondente.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowPlanModal(false)}
                className="p-2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Presets for TotalPass */}
            {detectedPlatformName === 'TotalPass' && (
              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center justify-between">
                  <span>Planos Rápidos TotalPass:</span>
                  <span className="text-[11px] text-zinc-400">Clique para selecionar</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {['TP1', 'TP2', 'TP3', 'TP4', 'TP5', 'TP Plus', 'TotalPass Go'].map(p => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setInformedPlan(p)}
                      className={cn(
                        "px-3.5 py-2 rounded-xl text-xs font-black transition-all border",
                        informedPlan === p
                          ? "bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/20 scale-105"
                          : "bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-900/50 hover:bg-blue-100"
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Presets for Gympass */}
            {detectedPlatformName === 'Gympass / Wellhub' && (
              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center justify-between">
                  <span>Planos Rápidos Gympass (Wellhub):</span>
                  <span className="text-[11px] text-zinc-400">Clique para selecionar</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {['Starter', 'Basic', 'Basic+', 'Silver', 'Silver+', 'Gold', 'Gold+', 'Platinum', 'Diamond'].map(p => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setInformedPlan(p)}
                      className={cn(
                        "px-3.5 py-2 rounded-xl text-xs font-black transition-all border",
                        informedPlan === p
                          ? "bg-rose-600 text-white border-rose-600 shadow-md shadow-rose-500/20 scale-105"
                          : "bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900/50 hover:bg-rose-100"
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Custom Input */}
            <div className="space-y-2">
              <label htmlFor="custom-informed-plan" className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                Nome do Plano Selecionado / Personalizado:
              </label>
              <div className="relative">
                <Tag className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  id="custom-informed-plan"
                  type="text"
                  value={informedPlan}
                  onChange={(e) => setInformedPlan(e.target.value)}
                  placeholder="Ex: TP1, TP2, TP3, Gold, Silver, Corporativo..."
                  className="w-full pl-10 pr-4 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-2xl text-xs font-bold text-zinc-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            {/* Optional Unit Price / Repasse */}
            <div className="space-y-2">
              <label htmlFor="informed-unit-price" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center justify-between">
                <span>Valor de Repasse por Check-in (R$) [Opcional]:</span>
                <span className="text-[11px] text-zinc-400">Preenche se a planilha estiver sem valores</span>
              </label>
              <input
                id="informed-unit-price"
                type="text"
                value={informedUnitPrice}
                onChange={(e) => setInformedUnitPrice(e.target.value)}
                placeholder="Ex: 17,00 ou 18,50"
                className="w-full px-4 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-2xl text-xs font-bold text-zinc-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {/* Application Mode Radios */}
            <div className="p-3.5 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80 space-y-2.5">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="radio"
                  name="planMode"
                  checked={planAssignmentMode === 'override_all'}
                  onChange={() => setPlanAssignmentMode('override_all')}
                  className="text-amber-500 focus:ring-amber-500"
                />
                <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  Aplicar este plano a todos os {records.length} acessos desta planilha
                </span>
              </label>

              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="radio"
                  name="planMode"
                  checked={planAssignmentMode === 'keep_sheet'}
                  onChange={() => setPlanAssignmentMode('keep_sheet')}
                  className="text-amber-500 focus:ring-amber-500"
                />
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Manter os planos individuais lidos na planilha (caso existam)
                </span>
              </label>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setShowPlanModal(false)}
                className="px-4 py-2.5 text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 font-bold text-xs"
              >
                Ignorar / Fechar
              </button>

              <button
                type="button"
                onClick={() => handleApplyPlan(informedPlan, informedUnitPrice, planAssignmentMode)}
                className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-amber-500/20 active:scale-95 transition-all"
              >
                <Check className="w-4 h-4" />
                Confirmar e Aplicar Plano
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
