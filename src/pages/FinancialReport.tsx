import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  DollarSign, 
  Printer, 
  Download, 
  Filter, 
  Calendar, 
  GraduationCap, 
  Users, 
  User, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  Search, 
  RefreshCw, 
  ChevronRight, 
  ChevronLeft,
  Zap,
  FileText,
  Building2,
  TrendingUp,
  TrendingDown,
  Percent,
  Check,
  X,
  CreditCard,
  Layers,
  ArrowUpDown,
  ChevronDown,
  SlidersHorizontal,
  BarChart3,
  PieChart,
  ShieldCheck,
  Eye,
  EyeOff,
  Sparkles
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { PaymentConferenceTab } from '../components/PaymentConferenceTab';
import { fetchAll, getInstitutionSettings } from '../lib/database';
import { financialService } from '../services/financialService';
import { financialConfigService } from '../services/financialConfigService';
import { Student, Class, Contribution, FinancialSettings } from '../types';
import { useUnits } from '../contexts/UnitContext';
import { useAuth } from '../contexts/AuthContext';
import { isItemInUnit, getItemUnitId } from '../lib/unitService';
import { formatCurrency, cn, parseSafeDate, parseSafeDateOrNull, matchesStudentSearch, formatDateForDisplay, normalizeClass, detectCourseFromClass, isStudentActive, isStudentInClass, filterStudentsForClass, formatRegistrationNumber, mergeClassStudentsWithHistory, getInactiveStudentTag, formatStudentDisplayName } from '../lib/utils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { formatContributionMonth, isFirstYearOrStarting } from '../lib/contributionRules';
import {
  isContributionWaived,
  getExpectedMonthsForStudentUnified,
  resolveStudentMonthlyFee,
  isPeriodOverdue as isMonthOverdue,
  isPeriodCurrent as isMonthCurrent,
  isPeriodFuture as isMonthFuture
} from '../lib/studentFinancialStatus';
import { resolveAcademicSettingsForUnit } from '../lib/academicUtils';
import { SYS_BTN } from '../lib/buttonStyles';

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const MONTH_SHORT = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
];

type PeriodType = 'mensal' | 'intervalo' | 'trimestral' | 'semestral' | 'anual';
type FinancialStatusFilter = 'all' | 'paid' | 'partial' | 'pending';

export function FinancialReport() {
  const navigate = useNavigate();
  const location = useLocation();
  const { selectedUnitId, selectedUnit, activeUnits, getUnitName } = useUnits();
  const { profile } = useAuth();

  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [institution, setInstitution] = useState<any>(null);
  const [academicSettingsList, setAcademicSettingsList] = useState<any[]>([]);
  const [financialSettings, setFinancialSettings] = useState<FinancialSettings | null>(null);
  const [enrollments, setEnrollments] = useState<any[]>([]);

  // Filtros - Inicialmente limpos, sem dados pré-selecionados
  // 1º Filtro: Aluno ou Turma
  const [filterTarget, setFilterTarget] = useState<'class' | 'student'>('class');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [studentSearchQuery, setStudentSearchQuery] = useState<string>('');
  const [isStudentDropdownOpen, setIsStudentDropdownOpen] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    const handleAfterPrint = () => {
      setIsPrinting(false);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  // Alunos da Turma: Todos ou Selecionar
  const [studentSelectionMode, setStudentSelectionMode] = useState<'all' | 'select'>('all');
  const [selectedStudentIdsInClass, setSelectedStudentIdsInClass] = useState<string[]>([]);

  const [selectedYear, setSelectedYear] = useState<string>('');
  const [periodType, setPeriodType] = useState<PeriodType | ''>('');
  
  // Sub-períodos - Inicialmente limpos
  const [selectedMonth, setSelectedMonth] = useState<string>(''); // '1' a '12' (para mês único)
  const [startMonth, setStartMonth] = useState<string>('1'); // '1' a '12' (período de um mês)
  const [endMonth, setEndMonth] = useState<string>('12'); // '1' a '12' (a outro mês)
  const [selectedQuarter, setSelectedQuarter] = useState<string>(''); // '1' a '4'
  const [selectedSemester, setSelectedSemester] = useState<string>(''); // '1' ou '2'

  const [statusFilter, setStatusFilter] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [hideStudentName, setHideStudentName] = useState<boolean>(false);
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [activeView, setActiveView] = useState<'status' | 'payments'>('status');
  const [sortField, setSortField] = useState<'name' | 'matricula' | 'previsto' | 'efetuado' | 'pendente' | 'status'>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Suporta abertura pré-filtrada por atalho (?tab=payments ou ?status=pending&target=class&classId=all)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const paramTab = params.get('tab') || params.get('view');
    const paramTarget = params.get('target');
    const paramClassId = params.get('classId');
    const paramStatus = params.get('status');
    const paramYear = params.get('year');
    const paramPeriod = params.get('period');

    if (paramTab === 'payments' || paramTab === 'period') {
      setActiveView('payments');
      return;
    }
    if (paramTab === 'status' || paramStatus || paramClassId) {
      setActiveView('status');
    }

    if (paramTarget === 'class' || paramTarget === 'student') {
      setFilterTarget(paramTarget);
    }
    if (paramClassId) {
      setFilterTarget('class');
      setSelectedClassId(paramClassId);
      setStudentSelectionMode('all');
    }
    if (paramStatus === 'pending' || paramStatus === 'paid' || paramStatus === 'regular') {
      setStatusFilter(paramStatus);
    }
    if (paramYear && /^\d{4}$/.test(paramYear)) {
      setSelectedYear(paramYear);
    } else if (paramClassId === 'all' || paramStatus === 'pending') {
      setSelectedYear(String(new Date().getFullYear()));
    }
    if (
      paramPeriod === 'mensal' ||
      paramPeriod === 'intervalo' ||
      paramPeriod === 'trimestral' ||
      paramPeriod === 'semestral' ||
      paramPeriod === 'anual'
    ) {
      setPeriodType(paramPeriod);
    } else if (paramClassId === 'all' || paramStatus === 'pending') {
      setPeriodType('anual');
    }
  }, [location.search]);

  const handleToggleSort = (field: 'name' | 'matricula' | 'previsto' | 'efetuado' | 'pendente' | 'status') => {
    if (sortField === field) {
      setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder(field === 'name' || field === 'matricula' ? 'asc' : 'desc');
    }
  };

  // Anos de referência disponíveis baseados em turmas ou cadastros ativos
  const availableYears = useMemo(() => {
    const yrSet = new Set<number>();
    const currentYr = new Date().getFullYear();
    classes.forEach(c => {
      const yrMatch = String(c.start_year || c.academic_year || c.year || '').match(/\b(20\d{2})\b/);
      if (yrMatch) yrSet.add(parseInt(yrMatch[1], 10));
      if (c.code) {
        const cm = String(c.code).match(/-(\d{2})\b/);
        if (cm && cm[1]) yrSet.add(2000 + parseInt(cm[1], 10));
      }
    });
    contributions.forEach(cb => {
      const y = Number(cb.reference_year || (cb as any).year);
      if (y && y >= 2000 && y <= 2100) yrSet.add(y);
    });
    if (yrSet.size === 0) yrSet.add(currentYr);
    return Array.from(yrSet).sort((a, b) => b - a);
  }, [classes, contributions]);

  // Limpa todos os campos para estado inicial
  const handleClearFilters = useCallback(() => {
    setSelectedClassId('');
    setSelectedStudentId('');
    setStudentSearchQuery('');
    setIsStudentDropdownOpen(false);
    setSelectedYear('');
    setPeriodType('');
    setSelectedMonth('');
    setStartMonth('1');
    setEndMonth('12');
    setSelectedQuarter('');
    setSelectedSemester('');
    setStatusFilter('');
    setSearchTerm('');
    setHideStudentName(false);
    setStudentSelectionMode('all');
    setSelectedStudentIdsInClass([]);
  }, []);

  const handlePeriodTypeChange = useCallback((type: PeriodType) => {
    setPeriodType(type);
    if (type === 'mensal') {
      const now = new Date();
      setSelectedMonth(String(now.getMonth() + 1));
      setSelectedQuarter('');
      setSelectedSemester('');
    } else if (type === 'intervalo') {
      const now = new Date();
      setStartMonth('1');
      setEndMonth(String(now.getMonth() + 1));
      setSelectedMonth('');
      setSelectedQuarter('');
      setSelectedSemester('');
    } else if (type === 'trimestral') {
      const now = new Date();
      const currentQ = Math.floor(now.getMonth() / 3) + 1;
      setSelectedQuarter(String(currentQ));
      setSelectedMonth('');
      setSelectedSemester('');
    } else if (type === 'semestral') {
      const now = new Date();
      const currentS = now.getMonth() < 6 ? '1' : '2';
      setSelectedSemester(currentS);
      setSelectedMonth('');
      setSelectedQuarter('');
    } else if (type === 'anual') {
      setSelectedMonth('');
      setSelectedQuarter('');
      setSelectedSemester('');
    }
  }, []);

  // Navegação rápida de meses (Mês Anterior / Próximo Mês)
  const handlePrevMonth = useCallback(() => {
    const currentM = selectedMonth ? Number(selectedMonth) : new Date().getMonth() + 1;
    if (currentM > 1) {
      setSelectedMonth(String(currentM - 1));
    } else {
      const currentY = Number(selectedYear) || new Date().getFullYear();
      setSelectedYear(String(currentY - 1));
      setSelectedMonth('12');
    }
    if (periodType !== 'mensal') setPeriodType('mensal');
  }, [selectedMonth, selectedYear, periodType]);

  const handleNextMonth = useCallback(() => {
    const currentM = selectedMonth ? Number(selectedMonth) : new Date().getMonth() + 1;
    if (currentM < 12) {
      setSelectedMonth(String(currentM + 1));
    } else {
      const currentY = Number(selectedYear) || new Date().getFullYear();
      setSelectedYear(String(currentY + 1));
      setSelectedMonth('1');
    }
    if (periodType !== 'mensal') setPeriodType('mensal');
  }, [selectedMonth, selectedYear, periodType]);

  // Atalhos rápidos
  const handleSetCurrentMonth = useCallback(() => {
    const now = new Date();
    setSelectedYear(String(now.getFullYear()));
    setPeriodType('mensal');
    setSelectedMonth(String(now.getMonth() + 1));
    setSelectedQuarter('');
    setSelectedSemester('');
  }, []);

  const handleSetFullYear = useCallback(() => {
    const now = new Date();
    const yr = selectedYear || String(now.getFullYear());
    setSelectedYear(yr);
    setPeriodType('anual');
    setSelectedMonth('');
    setSelectedQuarter('');
    setSelectedSemester('');
  }, [selectedYear]);

  // Carregamento de dados
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [studentsData, classesData, contribsData, instData, acadData, finSettingsData, enrollmentsData] = await Promise.all([
        fetchAll('students'),
        fetchAll('classes'),
        financialService.getContributions(),
        getInstitutionSettings(),
        fetchAll('academic_settings'),
        financialConfigService.getSettings(),
        fetchAll('enrollments')
      ]);

      let loadedAcadSettings = acadData || [];
      if (!loadedAcadSettings || loadedAcadSettings.length === 0) {
        try {
          const currentStored = localStorage.getItem('academic_settings_current');
          if (currentStored) {
            loadedAcadSettings = [{ id: 'current', ...JSON.parse(currentStored) }];
          }
        } catch (e) {
          console.warn('Aviso ao carregar academic_settings do localStorage:', e);
        }
      }

      const normalizedClasses = (classesData || []).map((c: any) => normalizeClass(c));
      setStudents(studentsData || []);
      setClasses(normalizedClasses);
      setContributions(contribsData || []);
      setInstitution(instData || null);
      setAcademicSettingsList(loadedAcadSettings);
      setFinancialSettings(finSettingsData || null);
      setEnrollments(enrollmentsData || []);
    } catch (err) {
      console.error('Erro ao carregar dados do relatório financeiro:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const handleSettingsUpdated = (e: any) => {
      if (e.detail) {
        setFinancialSettings(e.detail);
      } else {
        financialConfigService.getSettings().then(setFinancialSettings);
      }
    };
    window.addEventListener('financial_settings_updated', handleSettingsUpdated);
    return () => window.removeEventListener('financial_settings_updated', handleSettingsUpdated);
  }, [loadData]);

  // Turmas filtradas pelo polo ativo
  const scopedClasses = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return classes;
    return classes.filter(c => isItemInUnit(getItemUnitId(c), selectedUnitId, activeUnits));
  }, [classes, selectedUnitId, activeUnits]);

  // Alunos filtrados pelo polo ativo
  const scopedStudents = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return students;
    return students.filter(s => {
      const studentClass = classes.find(c => c.id === s.class_id);
      const unit = getItemUnitId(s) || (studentClass ? getItemUnitId(studentClass) : 'matriz');
      return isItemInUnit(unit, selectedUnitId, activeUnits);
    });
  }, [students, classes, selectedUnitId, activeUnits]);

  // Aluno atualmente selecionado no filtro individual (restrito ao polo ativo)
  const selectedStudent = useMemo(() => {
    if (!selectedStudentId) return null;
    return scopedStudents.find(s => s.id === selectedStudentId) || null;
  }, [scopedStudents, selectedStudentId]);

  useEffect(() => {
    if (selectedStudentId && students.length > 0 && !scopedStudents.some(s => s.id === selectedStudentId)) {
      setSelectedStudentId('');
      setStudentSearchQuery('');
    }
  }, [selectedStudentId, students.length, scopedStudents]);

  // Lista de alunos correspondentes à busca de aluno no 1º filtro (apenas quando houver termo digitado)
  const searchedStudents = useMemo(() => {
    const query = studentSearchQuery.trim();
    if (!query) {
      return [];
    }
    const q = query.toLowerCase();
    const cleanDigits = q.replace(/\D/g, '');
    return scopedStudents
      .filter(s => {
        const name = (s.name || '').toLowerCase();
        const reg = (s.registration_number || '').toLowerCase();
        const cpf = (s.cpf || '').replace(/\D/g, '');
        return name.includes(q) || reg.includes(q) || (cleanDigits.length > 0 && cpf.includes(cleanDigits));
      })
      .sort((a, b) => {
        const activeDiff = (isStudentActive(a) ? 0 : 1) - (isStudentActive(b) ? 0 : 1);
        if (activeDiff !== 0) return activeDiff;
        return (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' });
      })
      .slice(0, 15);
  }, [scopedStudents, studentSearchQuery]);

  const handleSelectStudent = useCallback((s: Student) => {
    setSelectedStudentId(s.id);
    setStudentSearchQuery(s.name || '');
    setIsStudentDropdownOpen(false);

    // Se o ano ainda não estiver definido, infere pela turma do aluno ou usa o ano atual
    if (!selectedYear) {
      const stClass = classes.find(c => c.id === s.class_id);
      const inferredYear = stClass?.start_year || stClass?.academic_year || new Date().getFullYear();
      setSelectedYear(String(inferredYear));
    }
    // Se o tipo de período ainda não estiver definido, define como 'anual' para visualização completa
    if (!periodType) {
      setPeriodType('anual');
    }
  }, [selectedYear, periodType, classes]);

  // Valida se os parâmetros obrigatórios foram definidos pelo usuário
  const isFilterReady = useMemo(() => {
    if (filterTarget === 'class') {
      if (!selectedClassId) return false;
      if (selectedClassId !== 'all' && studentSelectionMode === 'select' && selectedStudentIdsInClass.length === 0) return false;
    }
    if (filterTarget === 'student' && !selectedStudentId) return false;
    if (!selectedYear) return false;
    if (!periodType) return false;
    if (periodType === 'mensal' && !selectedMonth) return false;
    if (periodType === 'intervalo' && (!startMonth || !endMonth)) return false;
    if (periodType === 'trimestral' && !selectedQuarter) return false;
    if (periodType === 'semestral' && !selectedSemester) return false;
    return true;
  }, [filterTarget, selectedClassId, studentSelectionMode, selectedStudentIdsInClass, selectedStudentId, selectedYear, periodType, selectedMonth, startMonth, endMonth, selectedQuarter, selectedSemester]);

  // Determina os meses que compõem o período selecionado
  const periodMonths = useMemo((): number[] => {
    if (!periodType) return [];
    switch (periodType) {
      case 'mensal':
        return selectedMonth ? [Number(selectedMonth)] : [];
      case 'intervalo': {
        const start = Math.min(Number(startMonth) || 1, Number(endMonth) || 12);
        const end = Math.max(Number(startMonth) || 1, Number(endMonth) || 12);
        const list: number[] = [];
        for (let m = start; m <= end; m++) {
          list.push(m);
        }
        return list;
      }
      case 'trimestral':
        if (!selectedQuarter) return [];
        const q = Number(selectedQuarter);
        if (q === 1) return [1, 2, 3];
        if (q === 2) return [4, 5, 6];
        if (q === 3) return [7, 8, 9];
        return [10, 11, 12];
      case 'semestral':
        if (!selectedSemester) return [];
        return Number(selectedSemester) === 1 ? [1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12];
      case 'anual':
        return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
      default:
        return [];
    }
  }, [periodType, selectedMonth, startMonth, endMonth, selectedQuarter, selectedSemester]);

  // Nome amigável do período
  const periodLabel = useMemo(() => {
    if (!periodType && !selectedYear) return 'Nenhum período selecionado';
    const yearStr = selectedYear ? String(selectedYear) : 'Ano pendente';
    switch (periodType) {
      case 'mensal':
        return selectedMonth ? `${MONTH_NAMES[Number(selectedMonth) - 1]} de ${yearStr}` : `Mês pendente (${yearStr})`;
      case 'intervalo': {
        const start = Math.min(Number(startMonth) || 1, Number(endMonth) || 12);
        const end = Math.max(Number(startMonth) || 1, Number(endMonth) || 12);
        const sName = MONTH_NAMES[start - 1] || `Mês ${start}`;
        const eName = MONTH_NAMES[end - 1] || `Mês ${end}`;
        return start === end
          ? `${sName} de ${yearStr}`
          : `${sName} a ${eName} de ${yearStr}`;
      }
      case 'trimestral':
        return selectedQuarter 
          ? `${selectedQuarter}º Trimestre de ${yearStr} (${MONTH_SHORT[(Number(selectedQuarter) - 1) * 3]} a ${MONTH_SHORT[Number(selectedQuarter) * 3 - 1]})`
          : `Trimestre pendente (${yearStr})`;
      case 'semestral':
        return selectedSemester 
          ? `${selectedSemester}º Semestre de ${yearStr} (${Number(selectedSemester) === 1 ? 'Jan a Jun' : 'Jul a Dez'})`
          : `Semestre pendente (${yearStr})`;
      case 'anual':
        return `Ano Letivo Completo de ${yearStr}`;
      default:
        return yearStr;
    }
  }, [periodType, selectedMonth, startMonth, endMonth, selectedQuarter, selectedSemester, selectedYear]);

  // Identifica se o período selecionado é o mês atual ou o ano completo para exibição do card 'A Vencer'
  const isCurrentMonthPeriod = useMemo(() => {
    const now = new Date();
    return (
      periodType === 'mensal' &&
      Number(selectedMonth) === (now.getMonth() + 1) &&
      Number(selectedYear) === now.getFullYear()
    );
  }, [periodType, selectedMonth, selectedYear]);

  const isAnnualPeriod = periodType === 'anual' || periodType === 'intervalo';
  const showAVencerCard = isCurrentMonthPeriod || isAnnualPeriod;

  // Identificadores institucionais oficiais para cabeçalhos e rodapés de relatórios
  const dioceseOfficialName = useMemo(() => {
    return institution?.city_uf 
      ? `DIOCESE DE ${institution.city_uf.split('/')[0].toUpperCase()}` 
      : (institution?.diocese?.toUpperCase() || 'DIOCESE DE GUARULHOS');
  }, [institution]);

  const schoolOfficialName = useMemo(() => {
    return (institution?.name || 'ESCOLA DIOCESANA DE MINISTÉRIOS').toUpperCase();
  }, [institution]);

  const emissionDateFormatted = useMemo(() => {
    return format(new Date(), "dd/MM/yyyy", { locale: ptBR });
  }, []);

// Helper único para descobrir os meses esperados academicamente para o aluno no ano
const getExpectedMonthsForStudent = useCallback((student: Student, year: number, paidMonths: number[] = []) => {
  return getExpectedMonthsForStudentUnified({
    student,
    year,
    paidMonths,
    classes,
    academicSettingsList,
    enrollments
  });
}, [academicSettingsList, classes, enrollments]);

// Helper único para descobrir o valor da contribuição mensal do aluno
const getStudentFee = useCallback((student: Student, month?: number) => {
  return resolveStudentMonthlyFee({
    student,
    year: Number(selectedYear) || new Date().getFullYear(),
    month,
    classes,
    financialSettings,
    contributions,
    scopedStudents
  });
}, [selectedYear, classes, financialSettings, contributions, scopedStudents]);

// Lista de todos os alunos pertencentes à turma selecionada (ou a todas as turmas da unidade)
const studentsInSelectedClass = useMemo(() => {
  if (!selectedClassId) return [];
  if (selectedClassId === 'all') {
    return [...scopedStudents].sort((a, b) => {
      const activeDiff = (isStudentActive(a) ? 0 : 1) - (isStudentActive(b) ? 0 : 1);
      if (activeDiff !== 0) return activeDiff;
      return (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' });
    });
  }
  const classContribStudentIds = new Set<string>(
    contributions
      .filter(c => {
        const st = scopedStudents.find(s => s.id === c.student_id);
        return st ? (isStudentInClass(st, selectedClassId, enrollments) || (c as any).class_id === selectedClassId) : false;
      })
      .map(c => String(c.student_id))
  );
  return mergeClassStudentsWithHistory(scopedStudents, selectedClassId, enrollments, classContribStudentIds);
}, [selectedClassId, scopedStudents, enrollments, contributions]);

// Processamento analítico por aluno
const reportData = useMemo(() => {
  if (!isFilterReady) {
    return [];
  }

  const yearNum = Number(selectedYear);

  // Filtragem de alunos por alvo (todas as turmas, turma específica ou aluno individual)
  const filteredStudents = filterTarget === 'student'
    ? (() => {
        if (!selectedStudentId) return [];
        const found = scopedStudents.find(s => s.id === selectedStudentId);
        return found ? [found] : [];
      })()
    : (() => {
        if (!selectedClassId) return [];
        let classStudents: Student[];
        if (selectedClassId === 'all') {
          const yearContribStudentIds = new Set<string>(
            contributions
              .filter(c => Number(c.reference_year || (c as any).year) === yearNum)
              .map(c => String(c.student_id))
          );
          classStudents = scopedStudents.filter(
            st => isStudentActive(st) || yearContribStudentIds.has(String(st.id))
          );
        } else {
          const yearContribStudentIds = new Set<string>(
            contributions
              .filter(c => {
                if (Number(c.reference_year || (c as any).year) !== yearNum) return false;
                const st = scopedStudents.find(s => s.id === c.student_id);
                return st ? (isStudentInClass(st, selectedClassId, enrollments) || (c as any).class_id === selectedClassId) : false;
              })
              .map(c => String(c.student_id))
          );
          classStudents = mergeClassStudentsWithHistory(scopedStudents, selectedClassId, enrollments, yearContribStudentIds);
          if (studentSelectionMode === 'select') {
            classStudents = classStudents.filter(student => selectedStudentIdsInClass.includes(student.id));
          }
        }
        if (searchTerm.trim()) {
          return classStudents.filter(student => matchesStudentSearch(student, searchTerm.trim()));
        }
        return classStudents;
      })();

  return filteredStudents.map(student => {
    const isActiveStudent = isStudentActive(student);
    const studentClass = classes.find(c => c.id === student.class_id) ||
      classes.find(c => enrollments.some(e => e.student_id === student.id && e.class_id === c.id)) ||
      (filterTarget === 'class' && selectedClassId && selectedClassId !== 'all' ? classes.find(c => c.id === selectedClassId) : undefined);
    // Contribuições deste aluno no ano selecionado
    const studentContribs = contributions.filter(
      c => c.student_id === student.id && Number(c.reference_year) === yearNum
    );

    const paidMonthsInYear = Array.from(new Set(studentContribs.map(c => Number(c.reference_month)))).sort((a, b) => a - b);
    // Calcula exatamente dentro da janela [data de matrícula .. data de inativação] do aluno no ano consultado
    const allExpectedInYear = getExpectedMonthsForStudent(student, yearNum, paidMonthsInYear);

    // Meses esperados que caem no período selecionado (se anual, 1º sem ou intervalo contendo jan, inclui taxa de matrícula se esperada/paga)
    const shouldIncludeMatricula = (periodType === 'anual' || (periodType === 'semestral' && selectedSemester === '1') || (periodType === 'intervalo' && periodMonths.includes(1))) && (allExpectedInYear.includes(0) || paidMonthsInYear.includes(0));
    const relevantPeriods = shouldIncludeMatricula ? [0, ...periodMonths] : periodMonths;

    const representativeMonth = periodType === 'mensal'
      ? periodMonths[0]
      : (relevantPeriods[relevantPeriods.length - 1] ?? 1);
    const fee = getStudentFee(student, representativeMonth);

    const expectedInPeriod = relevantPeriods.filter(m => allExpectedInYear.includes(m));

    // Contribuições correspondentes aos meses do período
    const contribsInPeriod = studentContribs.filter(c => relevantPeriods.includes(Number(c.reference_month)));

    // 1. Valor Previsto: soma mês a mês respeitando vigência de reajuste por competência
    const hasUnresolvedExpected = expectedInPeriod.some(m => !paidMonthsInYear.includes(m));
    const valorPrevisto = (isActiveStudent || hasUnresolvedExpected)
      ? expectedInPeriod.reduce((sum, m) => sum + getStudentFee(student, m), 0)
      : contribsInPeriod.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);

    // 2. Valor Efetuado: Total arrecadado no período
    const valorEfetuado = contribsInPeriod.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);

    // Mapeamento mês a mês dos pagamentos
    const paidByMonth = new Map<number, number>();
    contribsInPeriod.forEach(c => {
      const m = Number(c.reference_month);
      paidByMonth.set(m, (paidByMonth.get(m) || 0) + (Number(c.amount) || 0));
    });

    let overdueDebtTotal = 0;
    let overdueMonthsCount = 0;
    let futurePendingTotal = 0;

    const monthsStatus = relevantPeriods.map(m => {
      const monthFee = getStudentFee(student, m);
      const isExpected = allExpectedInYear.includes(m);
      const amountPaid = paidByMonth.get(m) || 0;
      const monthContribs = contribsInPeriod.filter(c => Number(c.reference_month) === m);
      const latestContrib = [...monthContribs].sort((a, b) => (parseSafeDateOrNull(b.payment_date)?.getTime() ?? 0) - (parseSafeDateOrNull(a.payment_date)?.getTime() ?? 0))[0];
      const isWaived = monthContribs.some(c => isContributionWaived(c));
      const isPaid = !isWaived && (amountPaid >= monthFee || (amountPaid > 0 && isExpected && amountPaid >= monthFee * 0.9));
      const isOverdue = isExpected && !isPaid && !isWaived && isMonthOverdue(m, yearNum);
      const isCurrent = isMonthCurrent(m, yearNum);
      const isFuture = isMonthFuture(m, yearNum);

      if (isOverdue) {
        overdueDebtTotal += Math.max(0, monthFee - amountPaid);
        overdueMonthsCount++;
      } else if (isExpected && !isPaid && !isWaived) {
        futurePendingTotal += Math.max(0, monthFee - amountPaid);
      }

      return {
        month: m,
        monthName: m === 0 ? 'Matrícula Inicial' : (MONTH_NAMES[m - 1] || `Mês ${m}`),
        monthShort: m === 0 ? 'Matr.' : (MONTH_SHORT[m - 1] || `M${m}`),
        isExpected,
        isPaid,
        isWaived,
        isOverdue,
        isCurrent,
        isFuture,
        amountPaid,
        fee: monthFee,
        paymentDate: latestContrib?.payment_date,
        paymentMethod: latestContrib?.payment_method,
        observations: latestContrib?.observations
      };
    });

    // 3. Saldo Pendente: Soma de tudo que JÁ ESTÁ VENCIDO
    // (O mês atual e meses futuros continuam como previsto, sem entrar no saldo vencido)
    const saldoPendente = overdueDebtTotal;

    // Situação do Aluno
    const paidCount = monthsStatus.filter(m => m.isPaid).length;
    const waivedCount = monthsStatus.filter(m => m.isWaived).length;
    const resolvedCount = paidCount + waivedCount;

    let status: 'paid' | 'regular' | 'pending' | 'exempt' = 'regular';
    if (valorPrevisto === 0 && valorEfetuado === 0 && waivedCount === 0) {
      status = 'exempt';
    } else if (overdueMonthsCount > 0) {
      status = 'pending'; // Inadimplente: possui parcelas vencidas
    } else if (resolvedCount >= expectedInPeriod.length && expectedInPeriod.length > 0) {
      status = 'paid'; // 100% quitado / regularizado
    } else {
      status = 'regular'; // Em dia (mês atual/futuro previsto a vencer)
    }

    const overdueMonthsNames = monthsStatus.filter(m => m.isOverdue).map(m => m.monthShort);
    const futureMonthsNames = monthsStatus.filter(m => !m.isPaid && !m.isWaived && !m.isOverdue && m.isExpected).map(m => m.monthShort);
    const paidMonthsNames = monthsStatus.filter(m => m.isPaid || m.isWaived).map(m => m.monthShort);

    let periodSummary = '';
    if (!isActiveStudent) {
      const tag = getInactiveStudentTag(student) || 'INATIVO';
      if (overdueMonthsCount > 0) {
        periodSummary = `${paidCount}/${expectedInPeriod.length} paga${paidCount === 1 ? '' : 's'} (${overdueMonthsCount} em atraso) • ${tag}`;
      } else if (paidCount === 0 && waivedCount === 0) {
        periodSummary = `Histórico (${tag}) • Sem lançamentos`;
      } else {
        periodSummary = `${paidCount} paga${paidCount === 1 ? '' : 's'}${waivedCount > 0 ? ` (${waivedCount} abonada${waivedCount > 1 ? 's' : ''})` : ''} • ${tag}`;
      }
    } else if (periodType === 'mensal') {
      const m = monthsStatus[0];
      if (!m) {
        periodSummary = '---';
      } else if (m.isWaived) {
        periodSummary = `${m.monthShort}: Abonado`;
      } else if (m.isPaid) {
        periodSummary = `${m.monthShort}: Pago`;
      } else if (m.isOverdue) {
        periodSummary = `${m.monthShort}: Vencido`;
      } else {
        periodSummary = `${m.monthShort}: A Vencer`;
      }
    } else {
      const totalExpected = expectedInPeriod.length;
      if (totalExpected === 0) {
        periodSummary = 'Sem parcelas';
      } else if (overdueMonthsNames.length > 0) {
        periodSummary = `${paidCount}/${totalExpected} pagas${waivedCount > 0 ? ` (${waivedCount} abonada${waivedCount > 1 ? 's' : ''})` : ''} (${overdueMonthsCount} em atraso)`;
      } else if (resolvedCount >= totalExpected) {
        periodSummary = waivedCount > 0
          ? `${paidCount}/${totalExpected} pagas (${waivedCount} abonada${waivedCount > 1 ? 's' : ''} • Quitado)`
          : `${paidCount}/${totalExpected} pagas (Quitado)`;
      } else {
        periodSummary = `${paidCount}/${totalExpected} pagas${waivedCount > 0 ? ` (${waivedCount} abonada${waivedCount > 1 ? 's' : ''})` : ''} (Em dia)`;
      }
    }

    return {
      student,
      studentClass,
      expectedMonthsCount: expectedInPeriod.length,
      paidMonthsCount: contribsInPeriod.length,
      overdueMonthsCount,
      overdueMonthsNames,
      futureMonthsNames,
      paidMonthsNames,
      periodSummary,
      fee,
      valorPrevisto,
      valorEfetuado,
      saldoPendente,
      futurePendingTotal,
      monthsStatus,
      status,
      contribsInPeriod
    };
  })
  .filter(item => {
    if (!statusFilter || statusFilter === 'all') return true;
    if (statusFilter === 'pending') return item.saldoPendente > 0;
    if (statusFilter === 'paid') return item.status === 'paid';
    if (statusFilter === 'regular') return item.status === 'regular' || item.status === 'paid';
    return item.status === statusFilter;
  })
  .sort((a, b) => {
    let diff = 0;
    if (sortField === 'name') {
      diff = (a.student.name || '').localeCompare(b.student.name || '');
    } else if (sortField === 'matricula') {
      diff = (a.student.registration_number || '').localeCompare(b.student.registration_number || '');
    } else if (sortField === 'previsto') {
      diff = a.valorPrevisto - b.valorPrevisto;
    } else if (sortField === 'efetuado') {
      diff = a.valorEfetuado - b.valorEfetuado;
    } else if (sortField === 'pendente') {
      diff = a.saldoPendente - b.saldoPendente;
    } else if (sortField === 'status') {
      diff = a.status.localeCompare(b.status);
    }
    return sortOrder === 'asc' ? diff : -diff;
  });
}, [
  isFilterReady,
  filterTarget,
  selectedStudentId,
  scopedStudents, 
  classes, 
  contributions, 
  selectedYear, 
  selectedClassId, 
  periodType,
  selectedSemester,
  periodMonths, 
  searchTerm, 
  statusFilter, 
  studentSelectionMode,
  selectedStudentIdsInClass,
  sortField,
  sortOrder,
  getExpectedMonthsForStudent,
  getStudentFee,
  enrollments
]);

// Totais e Indicadores Consolidados
const totals = useMemo(() => {
  const totalAlunos = reportData.length;
  const totalPrevisto = reportData.reduce((acc, curr) => acc + curr.valorPrevisto, 0);
  const totalEfetuado = reportData.reduce((acc, curr) => acc + curr.valorEfetuado, 0);
  const totalPendente = reportData.reduce((acc, curr) => acc + curr.saldoPendente, 0);
  const totalAVencer = Math.max(0, totalPrevisto - totalEfetuado - totalPendente);

  const adimplentesCount = reportData.filter(r => r.status === 'paid').length;
  const emDiaCount = reportData.filter(r => r.status === 'regular').length;
  const pendentesCount = reportData.filter(r => r.saldoPendente > 0).length;

  const taxaArrecadacao = totalPrevisto > 0 
    ? Math.min(100, Math.round((totalEfetuado / totalPrevisto) * 100)) 
    : 100;

  return {
    totalAlunos,
    totalPrevisto,
    totalEfetuado,
    totalPendente,
    totalAVencer,
    adimplentesCount,
    emDiaCount,
    pendentesCount,
    taxaArrecadacao
  };
}, [reportData]);

  const isSingleStudent = filterTarget === 'student' && reportData.length > 0;
  const studentItem = isSingleStudent ? reportData[0] : null;
  const studentClassCode = studentItem?.studentClass?.code || (studentItem?.studentClass?.name ? studentItem.studentClass.name.split(' - ')[0] : '---');

  // Construtor unificado do documento oficial em PDF (padrão institucional do sistema)
  const buildReportPDF = () => {
    const doc = new jsPDF('landscape');
    const pageWidth = doc.internal.pageSize.width;
    const pageHeight = doc.internal.pageSize.height;
    const margin = 14;
    const centerX = pageWidth / 2;

    // 1. Logotipo Institucional
    let textStartX = margin;
    let logoWidth = 0;
    if (institution?.logo_url) {
      try {
        doc.addImage(institution.logo_url, 'auto', margin, 10, 18, 18);
        logoWidth = 22;
      } catch (e) {
        console.error('Erro ao adicionar logo no PDF:', e);
      }
    }
    textStartX = margin + logoWidth;

    // 2. Textos do Cabeçalho à Esquerda
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    const dioceseHeader = institution?.city_uf ? `DIOCESE DE ${institution.city_uf.split('/')[0].toUpperCase()}` : (institution?.diocese?.toUpperCase() || 'DIOCESE DE GUARULHOS');
    doc.text(dioceseHeader, textStartX, 14);

    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 23, 75); // #00174b
    doc.text((institution?.name || 'ESCOLA DIOCESANA DE MINISTÉRIOS').toUpperCase(), textStartX, 20);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text((institution?.subtitle || 'Pe. José Fernando de Brito').toUpperCase(), textStartX, 25);

    // 3. Metadados de Emissão à Direita
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(`EMISSÃO: ${format(new Date(), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}`, pageWidth - margin, 16, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.text(`UNIDADE: ${(getUnitName(selectedUnitId) || 'TODAS AS UNIDADES').toUpperCase()}`, pageWidth - margin, 22, { align: 'right' });

    // 4. Linha Divisória em #00174b
    doc.setDrawColor(0, 23, 75);
    doc.setLineWidth(0.6);
    doc.line(margin, 31, pageWidth - margin, 31);

    // 5. Título Oficial Centralizado
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 23, 75);
    const titleText = isSingleStudent
      ? 'RELATÓRIO FINANCEIRO - EXTRATO INDIVIDUAL DO ALUNO'
      : 'RELATÓRIO FINANCEIRO - DEMONSTRATIVO DE CONTRIBUIÇÕES';
    doc.text(titleText, centerX, 37, { align: 'center' });

    // 6. Faixa de Parâmetros
    const selectedClassLabel = selectedClassId === 'all'
      ? 'Todas as Turmas'
      : (classes.find(c => c.id === selectedClassId)?.name || 'Turma Selecionada');
    const targetDesc = isSingleStudent
      ? `Aluno: ${selectedStudent ? formatStudentDisplayName(selectedStudent, true) : 'Aluno'} (Matrícula: ${formatRegistrationNumber(selectedStudent?.registration_number, '---')} • Cód. Turma: ${studentClassCode})`
      : `Turma: ${selectedClassLabel}`;
    const statusLabel = !statusFilter || statusFilter === 'all'
      ? 'Todos'
      : statusFilter === 'paid'
        ? 'Quitados'
        : statusFilter === 'regular'
          ? 'Em Dia'
          : 'Inadimplentes';
    const privacyNote = (!isSingleStudent && hideStudentName) ? '   •   Identificação Reservada (Nomes Ocultos)' : '';

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(70, 70, 70);
    doc.text(`${targetDesc}   •   Período: ${periodLabel}   •   Situação: ${statusLabel}${privacyNote}`, centerX, 42, { align: 'center' });

    // 7. Quadro de Totais Sintéticos
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, 45, pageWidth - (margin * 2), 6.5, 'FD');

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 23, 75);
    let totalsText = '';
    if (isSingleStudent && studentItem) {
      const paidCount = studentItem.monthsStatus.filter(m => m.isPaid).length;
      const waivedCount = studentItem.monthsStatus.filter(m => m.isWaived).length;
      const totalExpected = studentItem.monthsStatus.filter(m => m.isExpected).length;
      totalsText = `Parcelas: ${studentItem.monthsStatus.length}   •   Pagas: ${paidCount}${waivedCount > 0 ? `   •   Abonadas: ${waivedCount}` : ''}   •   Em Atraso: ${studentItem.overdueMonthsCount}   •   Previsto: ${formatCurrency(totals.totalPrevisto)}   •   Efetuado: ${formatCurrency(totals.totalEfetuado)}   •   Pendente Vencido: ${formatCurrency(totals.totalPendente)}   •   Arrecadação: ${totals.taxaArrecadacao}%`;
    } else {
      totalsText = `Alunos: ${totals.totalAlunos}   •   Previsto: ${formatCurrency(totals.totalPrevisto)}   •   Efetuado: ${formatCurrency(totals.totalEfetuado)}   •   Pendente Vencido: ${formatCurrency(totals.totalPendente)}   •   Taxa de Arrecadação: ${totals.taxaArrecadacao}%`;
    }
    doc.text(totalsText, centerX, 49.3, { align: 'center' });

    // 8. Tabela de Dados (Demonstrativo Mês a Mês para Aluno ou Lista Consolidada para Turma)
    let headCols: string[][];
    let tableBody: any[];
    let columnStyles: any;

    if (isSingleStudent && studentItem) {
      headCols = [['#', 'Parcela / Mês de Referência', 'Data de Pagamento / Detalhes', 'Previsto', 'Efetuado', 'Pendente (Vencido)']];
      
      tableBody = studentItem.monthsStatus.map((m, index) => {
        const refName = m.month === 0 ? 'Matrícula Inicial' : `${m.monthName} / ${selectedYear || new Date().getFullYear()}`;
        
        let situacaoText = '';
        if (m.isWaived) {
          const dateStr = m.paymentDate ? ` em ${formatDateForDisplay(m.paymentDate)}` : '';
          situacaoText = `Abonado${dateStr}`;
        } else if (m.isPaid) {
          const dateStr = m.paymentDate ? ` em ${formatDateForDisplay(m.paymentDate)}` : '';
          const methodStr = m.paymentMethod ? ` (${m.paymentMethod.toUpperCase()})` : '';
          situacaoText = `Pago${dateStr}${methodStr}`;
        } else if (m.isOverdue) {
          situacaoText = 'Inadimplente (Parcela Vencida)';
        } else if (m.isCurrent) {
          situacaoText = 'Mês Corrente (A Vencer)';
        } else if (m.isFuture) {
          situacaoText = 'A Vencer';
        } else {
          situacaoText = 'Não Previsto no Calendário';
        }

        const previstoVal = m.isExpected ? m.fee : 0;
        const efetuadoVal = m.amountPaid;
        const pendenteVal = (!m.isWaived && m.isOverdue) ? Math.max(0, m.fee - m.amountPaid) : 0;

        const situacaoColVal = m.isWaived 
          ? 'Isento (R$ 0,00)'
          : m.isPaid 
          ? 'Quitado (R$ 0,00)' 
          : m.isOverdue 
          ? formatCurrency(pendenteVal) 
          : !m.isExpected 
          ? '-' 
          : 'A Vencer';

        return [
          (index + 1).toString(),
          refName,
          situacaoText,
          formatCurrency(previstoVal),
          formatCurrency(efetuadoVal),
          situacaoColVal
        ];
      });

      const paidCount = studentItem.monthsStatus.filter(m => m.isPaid).length;
      const waivedCount = studentItem.monthsStatus.filter(m => m.isWaived).length;
      const totalExpected = studentItem.monthsStatus.filter(m => m.isExpected).length;

      tableBody.push([
        '',
        `TOTAL CONSOLIDADO DO ALUNO (${paidCount} de ${totalExpected} parcelas pagas${waivedCount > 0 ? ` • ${waivedCount} abonadas` : ''} • ${studentItem.overdueMonthsCount} em atraso • ${totals.taxaArrecadacao}% Arrecadado)`,
        '',
        formatCurrency(totals.totalPrevisto),
        formatCurrency(totals.totalEfetuado),
        formatCurrency(totals.totalPendente)
      ]);

      columnStyles = {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 78, halign: 'left' },
        2: { cellWidth: 85, halign: 'right', fontSize: 7.5 },
        3: { cellWidth: 31, halign: 'right', textColor: [180, 83, 9] },
        4: { cellWidth: 31, halign: 'right', textColor: [4, 120, 87] },
        5: { cellWidth: 32, halign: 'right', textColor: [185, 28, 28] }
      };
    } else {
      headCols = [['#', 'Aluno', 'Situação', 'Previsto', 'Efetuado', 'Pendente (Vencido)']];
      
      tableBody = reportData.map((item, index) => {
        const classCodeStr = item.studentClass?.code || (item.studentClass?.name ? item.studentClass.name.split(' - ')[0] : '---');
        const displayName = hideStudentName
          ? 'REGISTRO RESERVADO'
          : (formatStudentDisplayName(item.student, true) || '---');
        const alunoEIdentificacao = `${displayName}\nMatrícula: ${formatRegistrationNumber(item.student.registration_number, '---')} • Cód. Turma: ${classCodeStr}`;

        return [
          (index + 1).toString(),
          alunoEIdentificacao,
          item.periodSummary,
          formatCurrency(item.valorPrevisto),
          formatCurrency(item.valorEfetuado),
          formatCurrency(item.saldoPendente)
        ];
      });

      tableBody.push([
        '',
        `TOTAL CONSOLIDADO (${reportData.length} alunos • ${totals.taxaArrecadacao}% Arrecadado)`,
        '',
        formatCurrency(totals.totalPrevisto),
        formatCurrency(totals.totalEfetuado),
        formatCurrency(totals.totalPendente)
      ]);

      columnStyles = {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 100, halign: 'left' },
        2: { cellWidth: 63, halign: 'center', fontSize: 7.5 },
        3: { cellWidth: 31, halign: 'right', textColor: [180, 83, 9] },
        4: { cellWidth: 31, halign: 'right', textColor: [4, 120, 87] },
        5: { cellWidth: 32, halign: 'right', textColor: [185, 28, 28] }
      };
    }

    autoTable(doc, {
      startY: 54,
      margin: { top: 18, right: margin, bottom: 12, left: margin },
      head: headCols,
      body: tableBody,
      theme: 'striped',
      headStyles: {
        fillColor: [0, 23, 75],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
        halign: 'center'
      },
      columnStyles: columnStyles,
      styles: {
        fontSize: 8,
        cellPadding: 2.2,
        overflow: 'linebreak',
        font: 'helvetica'
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252]
      },
      didParseCell: (data) => {
        if (data.row.index === tableBody.length - 1) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fillColor = [241, 245, 249];
          if (data.column.index === 1) {
            data.cell.styles.halign = 'right';
          }
          if (data.column.index === 5) {
            data.cell.styles.textColor = [185, 28, 28];
          }
        } else if (isSingleStudent && data.section === 'body') {
          if (data.column.index === 5) {
            const raw = String(data.cell.raw || '');
            if (raw.includes('Quitado') || raw.includes('Isento')) {
              data.cell.styles.textColor = [4, 120, 87];
              data.cell.styles.fontStyle = 'normal';
            } else if (raw.includes('R$') && !raw.includes('0,00')) {
              data.cell.styles.textColor = [185, 28, 28];
              data.cell.styles.fontStyle = 'bold';
            } else {
              data.cell.styles.textColor = [100, 116, 139];
            }
          }
        }
      },
      didDrawPage: (data) => {
        // Cabeçalho institucional de continuidade a partir da página 2
        if (data.pageNumber > 1) {
          doc.setFontSize(8);
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(0, 23, 75);
          doc.text(
            `${(institution?.name || 'ESCOLA DIOCESANA DE MINISTÉRIOS').toUpperCase()} • RELATÓRIO FINANCEIRO (CONTINUAÇÃO)`,
            margin,
            11
          );

          doc.setFontSize(7.5);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(100, 116, 139);
          const targetContDesc = isSingleStudent
            ? `Aluno: ${selectedStudent ? formatStudentDisplayName(selectedStudent, true) : 'Aluno'} (Cód. Turma: ${studentClassCode})`
            : `Turma: ${selectedClassId === 'all' ? 'Todas as Turmas' : (classes.find(c => c.id === selectedClassId)?.name || 'Turma Selecionada')}`;
          doc.text(
            `${targetContDesc} • Período: ${periodLabel}`,
            pageWidth - margin,
            11,
            { align: 'right' }
          );

          doc.setDrawColor(203, 213, 225);
          doc.setLineWidth(0.4);
          doc.line(margin, 13.5, pageWidth - margin, 13.5);
        }
      }
    });

    // Rodapé Oficial e Paginação em Todas as Páginas
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.4);
      doc.line(margin, pageHeight - 10, pageWidth - margin, pageHeight - 10);

      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      
      const footerLeft = `SISTEMA ESCMIN • ${dioceseHeader} • ${(institution?.name || 'ESCOLA DIOCESANA DE MINISTÉRIOS').toUpperCase()} • Documento Administrativo Oficial`;
      const footerRight = `Página ${i} de ${totalPages}`;
      
      doc.text(footerLeft, margin, pageHeight - 6);
      doc.text(footerRight, pageWidth - margin, pageHeight - 6, { align: 'right' });
    }

    return doc;
  };

  // Disparo da impressão do relatório oficial
  const handlePrint = () => {
    if (!isFilterReady) return;
    try {
      setIsPrinting(true);
      setTimeout(() => {
        window.print();
      }, 100);
    } catch (err) {
      setIsPrinting(false);
      console.warn('Falha na impressão direta, exportando PDF:', err);
      handleExportPDF();
    }
  };

  // Geração de PDF Oficial para Download
  const handleExportPDF = () => {
    if (!isFilterReady) return;
    try {
      setIsExportingPDF(true);
      const doc = buildReportPDF();
      const yearFileStr = selectedYear || 'geral';
      const periodFileStr = periodType || 'periodo';
      doc.save(`relatorio-financeiro-${yearFileStr}-${periodFileStr}.pdf`);
    } catch (err) {
      console.error('Erro ao gerar PDF:', err);
    } finally {
      setIsExportingPDF(false);
    }
  };

return (
  <div id="financial-report-main-container" className="w-full space-y-3 sm:space-y-3.5 pb-6 print:space-y-3 print:m-0 print:p-0">
    {/* Regras Estritas de Impressão Multi-página, Margens A4 e Continuidade */}
    {isPrinting && activeView === 'status' && (
    <style>{`
      @media print {
        @page {
          size: A4 landscape;
          margin: 8mm 10mm 14mm 10mm !important;
          @bottom-left {
            content: "SISTEMA ESCMIN • ${dioceseOfficialName} • ${schoolOfficialName} • Documento Administrativo Oficial";
            font-size: 7.5pt;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            color: #64748b;
            border-top: 1px solid #cbd5e1;
            padding-top: 4px;
            vertical-align: top;
          }
          @bottom-right {
            content: "Página " counter(page) " de " counter(pages);
            font-size: 7.5pt;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            font-weight: 700;
            color: #00174b;
            border-top: 1px solid #cbd5e1;
            padding-top: 4px;
            vertical-align: top;
          }
        }

        html, body, #root, main, [class*="min-h-screen"], [class*="h-screen"] {
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
          color: #000000 !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          overflow: visible !important;
          height: auto !important;
          min-height: 0 !important;
          max-height: none !important;
          display: block !important;
          position: static !important;
        }

        #financial-report-main-container {
          padding: 0 !important;
          margin: 0 auto !important;
          width: 100% !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
          background: #ffffff !important;
          overflow: visible !important;
          display: block !important;
        }

        .print-avoid-break {
          break-inside: avoid !important;
          page-break-inside: avoid !important;
        }

        table {
          width: 100% !important;
          border-collapse: collapse !important;
          table-layout: auto !important;
          border: none !important;
        }

        thead {
          display: table-header-group !important;
          break-inside: avoid !important;
          page-break-inside: avoid !important;
        }

        thead tr th {
          background-color: #00174b !important;
          color: #ffffff !important;
          border: none !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }

        tbody {
          display: table-row-group !important;
        }

        tbody tr {
          break-inside: avoid !important;
          page-break-inside: avoid !important;
        }

        tbody tr td {
          border: none !important;
          border-bottom: 1px solid #e2e8f0 !important;
        }

        tbody tr:nth-child(even) td {
          background-color: #f8fafc !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }

        tfoot {
          display: none !important;
        }

        td, th {
          break-inside: avoid !important;
          page-break-inside: avoid !important;
        }

        .no-print, .print\\:hidden {
          display: none !important;
        }
      }
    `}</style>
    )}

    {/* PageHeader exclusivo na visualização em tela */}
    <PageHeader
      className="print:hidden"
      title="Relatório Financeiro"
      description="Acompanhamento consolidado e individual de contribuições por turma ou aluno."
      icon={DollarSign}
      badge={getUnitName(selectedUnitId) || 'Geral'}
    >
      <div className="flex items-center gap-2">
        <button
          onClick={loadData}
          disabled={loading}
          className={cn("flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold", SYS_BTN.doc)}
          title="Recarregar Dados Financeiros"
        >
          <RefreshCw size={14} className={cn(loading && "animate-spin text-slate-500")} />
          <span className="hidden sm:inline">Atualizar</span>
        </button>

        {activeView === 'status' && (
          <>
            <button
              onClick={handleExportPDF}
              disabled={!isFilterReady || isExportingPDF}
              className={cn("flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold", SYS_BTN.doc)}
              title={isFilterReady ? "Baixar em formato PDF Oficial" : "Selecione os parâmetros para baixar PDF"}
            >
              <Download size={15} className="text-blue-700" />
              <span className="hidden sm:inline">{isExportingPDF ? 'Gerando...' : 'Baixar PDF'}</span>
            </button>

            <button
              onClick={handlePrint}
              disabled={!isFilterReady}
              className={cn("flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold", SYS_BTN.printPrimary)}
              title={isFilterReady ? "Imprimir relatório formatado" : "Selecione os parâmetros para imprimir"}
            >
              <Printer size={15} />
              <span>Imprimir Relatório</span>
            </button>
          </>
        )}
      </div>
    </PageHeader>

    {/* Seletor de Visão do Relatório Financeiro (2 módulos claros) */}
    <div className="bg-white p-1.5 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center gap-1.5 print:hidden">
      <button
        type="button"
        onClick={() => setActiveView('status')}
        className={cn(
          "flex-1 min-w-0 sm:min-w-[220px] py-2 px-3 sm:px-3.5 rounded-xl text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer",
          activeView === 'status'
            ? "bg-[#00174b] text-white shadow-sm"
            : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
        )}
      >
        <BarChart3 size={15} />
        <span>Situação & Inadimplência</span>
      </button>
      <button
        type="button"
        onClick={() => setActiveView('payments')}
        className={cn(
          "flex-1 min-w-0 sm:min-w-[220px] py-2 px-3 sm:px-3.5 rounded-xl text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer",
          activeView === 'payments'
            ? "bg-[#00174b] text-white shadow-sm"
            : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
        )}
      >
        <FileText size={15} />
        <span>Pagamentos Realizados (Conferência)</span>
      </button>
    </div>

    {activeView === 'payments' ? (
      <PaymentConferenceTab
        classes={classes}
        scopedClasses={scopedClasses}
        scopedStudents={scopedStudents}
        contributions={contributions}
        enrollments={enrollments}
        institution={institution}
        selectedUnitId={selectedUnitId}
        activeUnits={activeUnits}
        availableYears={availableYears}
        onOpenStudentInContributions={(studentId, year) =>
          navigate('/contributions', {
            state: {
              studentId,
              year: year || new Date().getFullYear(),
              viewMode: 'individual'
            }
          })
        }
      />
    ) : (
      <>
    {/* Cabeçalho Oficial de Impressão (visível apenas na impressão) */}
    <div className="hidden print:block mb-2.5 border-b-2 border-slate-800 pb-2 print-avoid-break">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          {institution?.logo_url ? (
            <img 
              src={institution.logo_url} 
              alt="Logo" 
              className="w-14 h-14 max-h-14 object-contain shrink-0"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-14 h-14 border-2 border-slate-300 border-dashed flex flex-col items-center justify-center text-[8.5px] text-slate-400 font-bold uppercase shrink-0">
              <span className="leading-none">SEM</span>
              <span className="leading-none">LOGO</span>
            </div>
          )}
          <div className="flex flex-col justify-center">
            <p className="text-[9px] font-bold tracking-widest text-slate-500 uppercase leading-none mb-0.5">
              {institution?.city_uf ? `DIOCESE DE ${institution.city_uf.split('/')[0].toUpperCase()}` : (institution?.diocese?.toUpperCase() || 'DIOCESE DE GUARULHOS')}
            </p>
            <h1 className="text-[13px] font-extrabold uppercase tracking-tight text-slate-900 leading-tight">
              {institution?.name || 'ESCOLA DIOCESANA DE MINISTÉRIOS'}
            </h1>
            <p className="text-[9.5px] font-medium text-slate-600 uppercase mt-0.5 leading-tight">
              {institution?.subtitle || 'Pe. José Fernando de Brito'}
            </p>
            <h2 className="text-[11px] font-black text-[#00174b] uppercase tracking-wider mt-1">
              {isSingleStudent
                ? 'Relatório Financeiro - Extrato Individual do Aluno'
                : 'Relatório Financeiro - Demonstrativo de Contribuições'}
            </h2>
          </div>
        </div>
        <div className="text-right text-[9px] text-slate-600 shrink-0 leading-tight space-y-0.5">
          <p className="font-bold text-slate-900">Emissão: {format(new Date(), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}</p>
          <p>Unidade: {getUnitName(selectedUnitId) || 'Todas as Unidades'}</p>
        </div>
      </div>
      
      {/* Faixa de Parâmetros na Impressão */}
      <div className="mt-2 py-1 px-2.5 bg-slate-50 border border-slate-200 text-[9px] flex items-center justify-between font-medium text-slate-700">
        <div>
          <span className="font-bold">{isSingleStudent ? 'Aluno: ' : 'Turma: '}</span>
          <span className="font-semibold text-slate-900">
            {isSingleStudent && studentItem
              ? `${selectedStudent?.name || studentItem.student.name} (Matrícula: ${formatRegistrationNumber(selectedStudent?.registration_number || studentItem.student.registration_number, '---')} • Cód. Turma: ${studentClassCode})`
              : (selectedClassId === 'all' ? 'Todas as Turmas' : (classes.find(c => c.id === selectedClassId)?.name || 'Pendente'))}
          </span>
        </div>
        <div>
          <span className="font-bold">Período: </span>
          <span className="font-semibold text-slate-900">{periodLabel}</span>
        </div>
        <div>
          <span className="font-bold">Situação: </span>
          <span className="font-semibold text-slate-900">
            {!statusFilter || statusFilter === 'all'
              ? 'Todos'
              : statusFilter === 'paid'
                ? 'Quitados'
                : statusFilter === 'regular'
                  ? 'Em Dia'
                  : 'Inadimplentes'}
            {!isSingleStudent && hideStudentName ? ' • Nomes ocultos' : ''}
          </span>
        </div>
      </div>

      {/* Quadro de Totais Sintéticos na Impressão (idêntico ao PDF) */}
      <div className="mt-1.5 py-1 px-2.5 bg-slate-100/90 border border-slate-300 text-[9px] font-bold text-slate-800 flex items-center justify-between">
        {isSingleStudent && studentItem ? (
          <>
            <span>Parcelas: <strong className="text-slate-900">{studentItem.monthsStatus.length}</strong></span>
            <span className="text-slate-300">•</span>
            <span>Pagas: <strong className="text-emerald-800">{studentItem.monthsStatus.filter(m => m.isPaid).length}</strong></span>
            {studentItem.monthsStatus.filter(m => m.isWaived).length > 0 && (
              <>
                <span className="text-slate-300">•</span>
                <span>Abonadas: <strong className="text-blue-800">{studentItem.monthsStatus.filter(m => m.isWaived).length}</strong></span>
              </>
            )}
            <span className="text-slate-300">•</span>
            <span>Em Atraso: <strong className="text-red-700">{studentItem.overdueMonthsCount}</strong></span>
            <span className="text-slate-300">•</span>
            <span>Previsto: <strong className="text-amber-800">{formatCurrency(totals.totalPrevisto)}</strong></span>
            <span className="text-slate-300">•</span>
            <span>Efetuado: <strong className="text-emerald-800">{formatCurrency(totals.totalEfetuado)}</strong></span>
            <span className="text-slate-300">•</span>
            <span>Pendente Vencido: <strong className="text-red-700">{formatCurrency(totals.totalPendente)}</strong></span>
            <span className="text-slate-300">•</span>
            <span>Arrecadação: <strong className="text-blue-900">{totals.taxaArrecadacao}%</strong></span>
          </>
        ) : (
          <>
            <span>Alunos: <strong className="text-slate-900">{totals.totalAlunos}</strong></span>
            <span className="text-slate-300">•</span>
            <span>Previsto: <strong className="text-amber-800">{formatCurrency(totals.totalPrevisto)}</strong></span>
            <span className="text-slate-300">•</span>
            <span>Efetuado: <strong className="text-emerald-800">{formatCurrency(totals.totalEfetuado)}</strong></span>
            <span className="text-slate-300">•</span>
            <span>Pendente Vencido: <strong className="text-red-700">{formatCurrency(totals.totalPendente)}</strong></span>
            <span className="text-slate-300">•</span>
            <span>Arrecadação: <strong className="text-blue-900">{totals.taxaArrecadacao}%</strong></span>
          </>
        )}
      </div>
    </div>

    {/* Console Executivo de Filtros e Parâmetros (oculto na impressão) */}
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs print:hidden overflow-hidden divide-y divide-slate-100">
      {/* Barra de Modo & Atalhos Rápidos */}
      <div className="px-4 py-3 sm:px-5 sm:py-3 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        {/* Lado Esquerdo: Seletor de Modo Principal */}
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider hidden sm:inline">
            Consultar por:
          </span>
          <div className="inline-flex p-0.5 bg-slate-200/70 rounded-xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => {
                setFilterTarget('class');
                setSelectedStudentId('');
                setStudentSearchQuery('');
                setIsStudentDropdownOpen(false);
              }}
              title="Consultar e gerar prestação de contas por turma"
              className={cn(
                "px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5",
                filterTarget === 'class'
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-700 hover:text-slate-900 hover:bg-slate-100"
              )}
            >
              <Users size={14} />
              <span>Por Turma</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterTarget('student');
                setSelectedClassId('');
                setIsStudentDropdownOpen(false);
              }}
              title="Consultar e gerar extrato financeiro individual por aluno"
              className={cn(
                "px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5",
                filterTarget === 'student'
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-700 hover:text-slate-900 hover:bg-slate-100"
              )}
            >
              <User size={14} />
              <span>Por Aluno</span>
            </button>
          </div>
        </div>

        {/* Lado Direito: Atalhos Rápidos e Limpar */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-500 mr-1">
            <Zap size={13} className="text-amber-500" />
            <span className="text-[11px] font-medium text-slate-400">Atalhos:</span>
            <button
              type="button"
              onClick={handleSetCurrentMonth}
              title="Definir automaticamente o período para o mês atual"
              className="px-2 py-0.5 rounded-md hover:bg-slate-200/70 text-slate-700 font-semibold hover:text-blue-900 transition-colors cursor-pointer text-xs"
            >
              Mês Atual
            </button>
            <span className="text-slate-300">·</span>
            <button
              type="button"
              onClick={handleSetFullYear}
              title="Definir automaticamente o período para o ano completo (Jan a Dez)"
              className="px-2 py-0.5 rounded-md hover:bg-slate-200/70 text-slate-700 font-semibold hover:text-blue-900 transition-colors cursor-pointer text-xs"
            >
              Ano Completo
            </button>
          </div>

          {isFilterReady && (
            <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 text-blue-900 rounded-lg text-xs font-bold border border-blue-100">
              <Calendar size={12} className="text-blue-600" />
              <span>{periodLabel}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleClearFilters}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg border border-slate-200 hover:border-red-200 transition-colors cursor-pointer"
            title="Limpar todos os campos e seleções"
          >
            <X size={13} />
            <span>Limpar</span>
          </button>
        </div>
      </div>

      {/* Grid de Campos Principais: Distribuição Equilibrada e Proporcional */}
      <div className="p-4 sm:p-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 sm:gap-4 items-end">
          {/* Campo 1: Turma ou Aluno (5 colunas) */}
          <div className="md:col-span-5 space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                {filterTarget === 'class' ? <Users size={13} className="text-blue-700" /> : <User size={13} className="text-blue-700" />}
                <span>{filterTarget === 'class' ? 'Turma Cadastrada' : 'Aluno Cadastrado'}</span>
              </label>
              {filterTarget === 'class' && (
                <span className="text-[10px] text-slate-400 font-medium">
                  {scopedClasses.length} turmas disponíveis
                </span>
              )}
            </div>

            {filterTarget === 'class' ? (
              <div className="relative">
                <select
                  value={selectedClassId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedClassId(val);
                    setStudentSelectionMode('all');
                    setSelectedStudentIdsInClass([]);
                    if (val === 'all') {
                      if (!selectedYear) setSelectedYear(String(new Date().getFullYear()));
                      if (!periodType) setPeriodType('anual');
                    } else if (val && !selectedYear) {
                      const targetCls = classes.find(c => c.id === val);
                      if (targetCls?.start_year || targetCls?.academic_year) {
                        setSelectedYear(String(targetCls.start_year || targetCls.academic_year));
                      }
                    }
                  }}
                  title="Selecionar uma turma específica ou Todas as Turmas para emissão do relatório financeiro"
                  className="w-full h-10 px-3 bg-slate-50/50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs cursor-pointer transition-all"
                >
                  <option value="">Selecione uma turma para carregar os alunos...</option>
                  <option value="all">Todas as Turmas ({scopedClasses.length})</option>
                  {scopedClasses.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.code ? `[${c.code}] ` : ''}{c.name} {c.period ? `(${c.period})` : ''}{(c.status === 'Inativo' || c.status === 'Encerrada') ? ' [INATIVA]' : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="relative">
                {selectedStudent ? (
                  <div className="h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2 shadow-2xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-6 h-6 rounded-md bg-[#00174b] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                        {selectedStudent.name ? selectedStudent.name.charAt(0).toUpperCase() : 'A'}
                      </div>
                      <div className="min-w-0 flex items-center gap-2 truncate">
                        <span className="font-bold text-slate-900 text-xs truncate">
                          {selectedStudent.name}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 hidden sm:inline">
                          #{selectedStudent.registration_number || '---'}
                        </span>
                        {(() => {
                          const stClass = classes.find(c => c.id === selectedStudent.class_id);
                          return stClass ? (
                            <span className="text-[10px] font-semibold text-blue-800 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100 hidden md:inline truncate max-w-[160px]">
                              {stClass.name}
                            </span>
                          ) : null;
                        })()}
                        <span className={cn(
                          "text-[10px] px-1.5 py-0.5 rounded font-semibold hidden lg:inline",
                          isStudentActive(selectedStudent)
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800 border border-amber-200"
                        )}>
                          {selectedStudent.status || 'Ativo'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedStudentId('');
                        setStudentSearchQuery('');
                        setIsStudentDropdownOpen(false);
                      }}
                      className="text-[11px] font-bold text-blue-700 hover:text-blue-900 hover:underline shrink-0 cursor-pointer flex items-center gap-1"
                      title="Selecionar outro aluno"
                    >
                      <RefreshCw size={11} />
                      <span>Trocar</span>
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-3 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Buscar por nome, matrícula ou CPF..."
                      title="Digite o nome, matrícula ou CPF para localizar o aluno"
                      value={studentSearchQuery}
                      onFocus={() => {
                        if (studentSearchQuery.trim().length > 0) {
                          setIsStudentDropdownOpen(true);
                        }
                      }}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStudentSearchQuery(val);
                        setIsStudentDropdownOpen(val.trim().length > 0);
                      }}
                      className="w-full h-10 pl-9 pr-8 bg-slate-50/50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs transition-all"
                    />
                    {studentSearchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setStudentSearchQuery('');
                          setIsStudentDropdownOpen(false);
                        }}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                        title="Limpar busca"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                )}

                {/* Autocomplete Dropdown - Exibido somente quando o usuário digitar uma busca */}
                {!selectedStudent && isStudentDropdownOpen && studentSearchQuery.trim().length > 0 && (
                  <>
                    <div 
                      className="fixed inset-0 z-20" 
                      onClick={() => setIsStudentDropdownOpen(false)} 
                    />
                    <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl max-h-64 overflow-y-auto z-30 divide-y divide-slate-100">
                      {searchedStudents.length > 0 ? (
                        searchedStudents.map(st => {
                          const stClass = classes.find(c => c.id === st.class_id);
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => handleSelectStudent(st)}
                              title={`Selecionar ${st.name} para visualizar extrato`}
                              className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50/70 transition-colors flex items-center justify-between cursor-pointer group"
                            >
                              <div className="min-w-0 pr-2">
                                <p className="text-xs font-bold text-slate-900 group-hover:text-blue-900 truncate">
                                  {st.name}
                                </p>
                                <p className="text-[10px] text-slate-500 truncate mt-0.5">
                                  Matrícula: <span className="font-mono font-bold text-slate-700">{st.registration_number || '---'}</span>
                                  {stClass ? ` • Turma: ${stClass.name}` : ' • Sem Turma'}
                                  {st.cpf ? ` • CPF: ${st.cpf}` : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className={cn(
                                  "text-[9px] font-bold px-2 py-0.5 rounded-md",
                                  isStudentActive(st) ? "bg-emerald-50 text-emerald-700 border border-emerald-100" : "bg-amber-50 text-amber-800 border border-amber-200"
                                )}>
                                  {st.status || 'Ativo'}
                                </span>
                                {stClass?.code && (
                                  <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100">
                                    {stClass.code}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })
                      ) : (
                        <div className="p-4 text-center text-xs text-slate-500">
                          Nenhum aluno encontrado correspondente a &quot;<span className="font-bold text-slate-700">{studentSearchQuery}</span>&quot;
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Campo 2: Ano Letivo (2 colunas) */}
          <div className="md:col-span-2 space-y-1.5">
            <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1">
              <Calendar size={13} className="text-blue-700" />
              <span>Ano Letivo</span>
            </label>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              title="Selecionar o ano letivo de referência"
              className="w-full h-10 px-3 bg-slate-50/50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs cursor-pointer transition-all"
            >
              <option value="">Selecione o ano...</option>
              {availableYears.map(yr => (
                <option key={yr} value={String(yr)}>
                  Ano {yr}
                </option>
              ))}
            </select>
          </div>

          {/* Campo 3: Regime de Periodicidade (2 colunas) */}
          <div className="md:col-span-2 space-y-1.5">
            <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1">
              <Layers size={13} className="text-blue-700" />
              <span>Periodicidade</span>
            </label>
            <select
              value={periodType}
              onChange={(e) => handlePeriodTypeChange(e.target.value as PeriodType)}
              title="Selecionar a periodicidade da análise financeira"
              className="w-full h-10 px-3 bg-slate-50/50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs cursor-pointer transition-all"
            >
              <option value="">Selecione...</option>
              <option value="mensal">Mês</option>
              <option value="intervalo">Período (De um mês a outro)</option>
              <option value="anual">Ano Completo (Jan a Dez)</option>
              <option value="semestral">Semestral (6 Meses)</option>
              <option value="trimestral">Trimestral (3 Meses)</option>
            </select>
          </div>

          {/* Campo 4: Seletor Específico do Período (3 colunas) */}
          <div className="md:col-span-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1">
                <Clock size={13} className="text-blue-700" />
                <span>Período</span>
              </label>
              {periodType === 'mensal' && selectedMonth && (
                <span className="text-[10px] font-bold text-blue-900">
                  {MONTH_SHORT[Number(selectedMonth) - 1]} {selectedYear && `/${selectedYear}`}
                </span>
              )}
              {periodType === 'intervalo' && startMonth && endMonth && (
                <span className="text-[10px] font-bold text-blue-900">
                  {MONTH_SHORT[Number(startMonth) - 1]} a {MONTH_SHORT[Number(endMonth) - 1]}
                </span>
              )}
            </div>

            {periodType === '' && (
              <div className="w-full h-10 px-3 bg-slate-50 border border-dashed border-slate-200 rounded-xl text-xs text-slate-400 flex items-center justify-center italic">
                Defina a periodicidade...
              </div>
            )}

            {periodType === 'mensal' && (
              <div className="flex items-center">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="h-10 px-2 flex items-center justify-center text-slate-500 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-r-0 border-slate-200 rounded-l-xl transition-colors cursor-pointer shrink-0"
                  title="Mês anterior"
                >
                  <ChevronLeft size={16} />
                </button>
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  title="Selecionar o mês de referência"
                  className="w-full h-10 px-2.5 bg-slate-50/50 hover:bg-white focus:bg-white border-y border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs cursor-pointer transition-all"
                >
                  <option value="">Escolha o mês...</option>
                  {MONTH_NAMES.map((name, idx) => (
                    <option key={idx + 1} value={String(idx + 1)}>
                      {name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="h-10 px-2 flex items-center justify-center text-slate-500 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-l-0 border-slate-200 rounded-r-xl transition-colors cursor-pointer shrink-0"
                  title="Próximo mês"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}

            {periodType === 'intervalo' && (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-0.5">
                  <span className="text-[10px] font-bold text-slate-500 block">De:</span>
                  <select
                    value={startMonth}
                    onChange={(e) => setStartMonth(e.target.value)}
                    title="Selecionar mês inicial do intervalo"
                    className="w-full h-8 px-2 bg-slate-50/50 hover:bg-white focus:bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs cursor-pointer transition-all"
                  >
                    {MONTH_NAMES.map((name, idx) => (
                      <option key={idx + 1} value={String(idx + 1)}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-0.5">
                  <span className="text-[10px] font-bold text-slate-500 block">Até:</span>
                  <select
                    value={endMonth}
                    onChange={(e) => setEndMonth(e.target.value)}
                    title="Selecionar mês final do intervalo"
                    className="w-full h-8 px-2 bg-slate-50/50 hover:bg-white focus:bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs cursor-pointer transition-all"
                  >
                    {MONTH_NAMES.map((name, idx) => (
                      <option key={idx + 1} value={String(idx + 1)}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {periodType === 'trimestral' && (
              <select
                value={selectedQuarter}
                onChange={(e) => setSelectedQuarter(e.target.value)}
                title="Selecionar o trimestre de referência"
                className="w-full h-10 px-3 bg-slate-50/50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs cursor-pointer transition-all"
              >
                <option value="">Selecione o trimestre...</option>
                <option value="1">1º Trimestre (Jan - Mar)</option>
                <option value="2">2º Trimestre (Abr - Jun)</option>
                <option value="3">3º Trimestre (Jul - Set)</option>
                <option value="4">4º Trimestre (Out - Dez)</option>
              </select>
            )}

            {periodType === 'semestral' && (
              <select
                value={selectedSemester}
                onChange={(e) => setSelectedSemester(e.target.value)}
                title="Selecionar o semestre de referência"
                className="w-full h-10 px-3 bg-slate-50/50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs cursor-pointer transition-all"
              >
                <option value="">Selecione o semestre...</option>
                <option value="1">1º Semestre (Janeiro a Junho)</option>
                <option value="2">2º Semestre (Julho a Dezembro)</option>
              </select>
            )}

            {periodType === 'anual' && (
              <div className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 flex items-center justify-center">
                Exercício Integral (Jan a Dez)
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Barra Secundária: Quadro de Alunos, Quadro de Situação, Busca Rápida na Tabela e Modo de Exibição */}
      <div className="px-4 py-3 sm:px-5 bg-slate-50/80 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
          {/* Quadro Alunos (quando Por Turma específica) */}
          {filterTarget === 'class' && selectedClassId !== 'all' && (
            <div className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-xl border border-slate-200/90 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                <Users size={13} className="text-blue-700" />
                <span>Alunos:</span>
              </span>
              <div className="inline-flex p-0.5 bg-slate-100 rounded-lg border border-slate-200/70 gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setStudentSelectionMode('all');
                  }}
                  title="Incluir todos os alunos da turma no relatório"
                  className={cn(
                    "px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5",
                    studentSelectionMode === 'all'
                      ? "bg-[#00174b] text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                  )}
                >
                  <span>Todos</span>
                  {selectedClassId && (
                    <span className={cn(
                      "text-[10px] px-1.5 py-0.2 rounded-full font-bold",
                      studentSelectionMode === 'all' ? "bg-white/20 text-white" : "bg-slate-200 text-slate-600"
                    )}>
                      {studentsInSelectedClass.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStudentSelectionMode('select');
                    if (selectedStudentIdsInClass.length === 0 && studentsInSelectedClass.length > 0) {
                      setSelectedStudentIdsInClass(studentsInSelectedClass.map(s => s.id));
                    }
                  }}
                  title="Selecionar alunos específicos da turma para o relatório"
                  className={cn(
                    "px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5",
                    studentSelectionMode === 'select'
                      ? "bg-[#00174b] text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                  )}
                >
                  <span>Selecionar</span>
                  {studentSelectionMode === 'select' && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-white/20 text-white">
                      {selectedStudentIdsInClass.length}
                    </span>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Quadro Situação Formatado Corretamente */}
          <div className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-xl border border-slate-200/90 shadow-2xs">
            <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
              <SlidersHorizontal size={13} className="text-blue-700" />
              <span>Situação:</span>
            </span>
            <div className="inline-flex p-0.5 bg-slate-100 rounded-lg border border-slate-200/70 gap-0.5">
              {[
                { id: '', label: 'Todos' },
                { id: 'paid', label: 'Quitados', dot: 'bg-emerald-500' },
                { id: 'regular', label: 'Em Dia', dot: 'bg-amber-500' },
                { id: 'pending', label: 'Inadimplentes', dot: 'bg-red-500' }
              ].map(st => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  title={`Filtrar alunos por situação: ${st.label}`}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5",
                    statusFilter === st.id
                      ? "bg-[#00174b] text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                  )}
                >
                  {st.dot && (
                    <span className={cn(
                      "w-1.5 h-1.5 rounded-full shrink-0",
                      statusFilter === st.id ? "bg-white" : st.dot
                    )} />
                  )}
                  <span>{st.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Se turma: Busca rápida e privacidade de nomes */}
          {filterTarget === 'class' && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setHideStudentName(prev => !prev)}
                title={hideStudentName ? 'Exibir nomes completos dos alunos' : 'Ocultar nomes na tabela, impressão e PDF (exibe apenas matrícula)'}
                className={cn(
                  "h-8 px-2.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs",
                  hideStudentName
                    ? "bg-[#00174b] text-white border-[#00174b]"
                    : "bg-white text-slate-600 border-slate-200 hover:text-slate-900 hover:bg-slate-50"
                )}
              >
                {hideStudentName ? <EyeOff size={13} /> : <Eye size={13} />}
                <span>Ocultar Nome</span>
              </button>
              <div className="relative w-52">
                <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filtrar aluno na tabela..."
                  title="Filtrar alunos exibidos na tabela pelo nome ou matrícula"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full h-8 pl-8 pr-7 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    title="Limpar filtro de aluno"
                    className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Painel Expansível de Seleção de Alunos Específicos da Turma */}
      {filterTarget === 'class' && studentSelectionMode === 'select' && selectedClassId && selectedClassId !== 'all' && (
        <div className="px-4 py-3 sm:px-5 bg-blue-50/50 border-t border-blue-100/90 space-y-2.5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-blue-950">
                Alunos Selecionados para o Relatório:
              </span>
              <span className="text-[11px] font-bold text-blue-800 bg-blue-100 px-2 py-0.5 rounded-full border border-blue-200">
                {selectedStudentIdsInClass.length} de {studentsInSelectedClass.length} selecionados
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedStudentIdsInClass(studentsInSelectedClass.map(s => s.id))}
                title="Marcar todos os alunos da turma para o relatório"
                className="text-xs font-bold text-blue-700 hover:text-blue-900 bg-white px-2.5 py-1 rounded-lg border border-blue-200 hover:bg-blue-50 transition-colors cursor-pointer shadow-2xs"
              >
                Marcar Todos
              </button>
              <button
                type="button"
                onClick={() => setSelectedStudentIdsInClass([])}
                title="Desmarcar todos os alunos selecionados"
                className="text-xs font-bold text-slate-600 hover:text-red-700 bg-white px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-red-50 transition-colors cursor-pointer shadow-2xs"
              >
                Desmarcar Todos
              </button>
            </div>
          </div>

          {studentsInSelectedClass.length === 0 ? (
            <p className="text-xs text-slate-500 italic py-2">
              Nenhum aluno matriculado nesta turma.
            </p>
          ) : (
            <div className="max-h-48 overflow-y-auto bg-white rounded-xl border border-slate-200 p-2.5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 shadow-2xs">
              {studentsInSelectedClass.map(st => {
                const isChecked = selectedStudentIdsInClass.includes(st.id);
                return (
                  <label
                    key={st.id}
                    className={cn(
                      "flex items-center gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition-all select-none",
                      isChecked
                        ? "bg-blue-50/80 border-blue-300 text-blue-950 font-semibold shadow-2xs"
                        : "bg-white border-slate-200/70 text-slate-700 hover:bg-slate-50"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      title={`Incluir ou remover ${st.name} do relatório`}
                      onChange={() => {
                        if (isChecked) {
                          setSelectedStudentIdsInClass(prev => prev.filter(id => id !== st.id));
                        } else {
                          setSelectedStudentIdsInClass(prev => [...prev, st.id]);
                        }
                      }}
                      className="w-4 h-4 text-blue-800 rounded border-slate-300 focus:ring-blue-500 shrink-0 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{st.name}</p>
                      <p className="text-[10px] text-slate-400 font-mono truncate">
                        Matrícula: #{st.registration_number || '---'}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>

    {/* Estado Vazio Elegante e Proativo (Quando filtros ainda não foram preenchidos) */}
    {!isFilterReady ? (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center shadow-2xs space-y-6 print:hidden">
        <div className="w-16 h-16 bg-blue-50 text-blue-900 rounded-2xl flex items-center justify-center mx-auto border border-blue-100 shadow-2xs">
          <ShieldCheck size={32} />
        </div>

        <div className="max-w-md mx-auto space-y-1.5">
          <h3 className="text-base font-bold text-slate-900">
            Painel Financeiro Aguardando Parâmetros
          </h3>
          <p className="text-xs text-slate-500 leading-relaxed">
            Selecione uma <strong>Turma</strong> cadastrada ou busque um <strong>Aluno</strong> individual, junto com o ano e período de referência para gerar a prestação de contas.
          </p>
        </div>

        {/* 3 Cartões Proativos de Ação Rápida */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl mx-auto pt-2 text-left">
          <button
            type="button"
            onClick={() => {
              setFilterTarget('class');
              setSelectedClassId('');
              if (!selectedYear) {
                const nowYr = new Date().getFullYear();
                setSelectedYear(String(nowYr));
              }
              if (!periodType) {
                setPeriodType('anual');
              }
            }}
            title="Iniciar consulta selecionando uma turma cadastrada"
            className="p-4 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-all cursor-pointer group flex flex-col justify-between"
          >
            <div>
              <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-800 flex items-center justify-center mb-2.5">
                <Users size={16} />
              </div>
              <h4 className="text-xs font-bold text-slate-900 group-hover:text-blue-900">
                Consultar Turma
              </h4>
              <p className="text-[11px] text-slate-500 mt-1">
                Selecione uma turma específica para visualizar os alunos correspondentes.
              </p>
            </div>
            <span className="text-[11px] font-bold text-blue-700 mt-3 inline-flex items-center gap-1">
              Escolher Turma <ChevronRight size={13} />
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterTarget('student');
              setSelectedStudentId('');
              setStudentSearchQuery('');
              setIsStudentDropdownOpen(false);
              if (!selectedYear) setSelectedYear(String(new Date().getFullYear()));
              if (!periodType) setPeriodType('anual');
            }}
            title="Iniciar consulta buscando um aluno específico"
            className="p-4 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-all cursor-pointer group flex flex-col justify-between"
          >
            <div>
              <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-800 flex items-center justify-center mb-2.5">
                <User size={16} />
              </div>
              <h4 className="text-xs font-bold text-slate-900 group-hover:text-blue-900">
                Extrato por Aluno
              </h4>
              <p className="text-[11px] text-slate-500 mt-1">
                Localizar estudante por nome, matrícula ou CPF para extrato individual.
              </p>
            </div>
            <span className="text-[11px] font-bold text-indigo-700 mt-3 inline-flex items-center gap-1">
              Buscar Aluno <ChevronRight size={13} />
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              handleSetCurrentMonth();
            }}
            title="Aplicar rapidamente o filtro para o mês corrente"
            className="p-4 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-all cursor-pointer group flex flex-col justify-between"
          >
            <div>
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center mb-2.5">
                <Zap size={16} />
              </div>
              <h4 className="text-xs font-bold text-slate-900 group-hover:text-blue-900">
                Mês em Exercício
              </h4>
              <p className="text-[11px] text-slate-500 mt-1">
                Definir o período de referência para o mês corrente ({format(new Date(), 'MMMM/yyyy', { locale: ptBR })}).
              </p>
            </div>
            <span className="text-[11px] font-bold text-emerald-700 mt-3 inline-flex items-center gap-1">
              Mês Atual <ChevronRight size={13} />
            </span>
          </button>
        </div>
      </div>
    ) : (
      <>
        {/* NOVA FUNCIONALIDADE: Barra de Diagnóstico Visual da Arrecadação */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 space-y-3 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <BarChart3 size={15} className="text-blue-800" />
                <span>Diagnóstico Consolidado da Arrecadação</span>
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Referência: <strong className="text-slate-800">{periodLabel}</strong> ({totals.totalAlunos} alunos no escopo)
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="text-slate-500">
                Total Previsto: <strong className="text-slate-900 font-mono">{formatCurrency(totals.totalPrevisto)}</strong>
              </span>
            </div>
          </div>

          {/* Barra Multissegmentada com Proporções Exatas */}
          <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden flex shadow-inner">
            {/* Arrecadado / Efetuado (Verde) */}
            <div 
              className="bg-emerald-600 transition-all duration-500 relative group cursor-pointer"
              style={{ width: `${totals.totalPrevisto > 0 ? (totals.totalEfetuado / totals.totalPrevisto) * 100 : 0}%` }}
              title={`Arrecadado: ${formatCurrency(totals.totalEfetuado)} (${totals.taxaArrecadacao}%)`}
            />
            {/* A Vencer / Meses Futuros (Âmbar suave) */}
            <div 
              className="bg-amber-400 transition-all duration-500 relative group cursor-pointer"
              style={{ width: `${totals.totalPrevisto > 0 ? (totals.totalAVencer / totals.totalPrevisto) * 100 : 0}%` }}
              title={`A Vencer (Previsto): ${formatCurrency(totals.totalAVencer)}`}
            />
            {/* Inadimplente / Vencido (Vermelho) */}
            <div 
              className="bg-red-500 transition-all duration-500 relative group cursor-pointer"
              style={{ width: `${totals.totalPrevisto > 0 ? (totals.totalPendente / totals.totalPrevisto) * 100 : 0}%` }}
              title={`Inadimplente (Vencido): ${formatCurrency(totals.totalPendente)}`}
            />
          </div>

          {/* Legenda Informativa */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-0.5">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 shrink-0"></span>
                <span className="text-slate-600">Arrecadado:</span>
                <strong className="text-emerald-700 font-mono">{formatCurrency(totals.totalEfetuado)}</strong>
                <span className="text-[10px] text-emerald-800 bg-emerald-100 px-1 rounded font-bold font-mono">
                  {totals.taxaArrecadacao}%
                </span>
              </div>

              {totals.totalAVencer > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0"></span>
                  <span className="text-slate-600">A Vencer:</span>
                  <strong className="text-amber-800 font-mono">{formatCurrency(totals.totalAVencer)}</strong>
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0"></span>
                <span className="text-slate-600">Inadimplente:</span>
                <strong className="text-red-700 font-mono">{formatCurrency(totals.totalPendente)}</strong>
                <span className="text-[10px] text-slate-500">
                  ({totals.pendentesCount} {totals.pendentesCount === 1 ? 'aluno' : 'alunos'})
                </span>
              </div>
            </div>

            <div className="text-[11px] text-slate-400 hidden lg:block">
              * Mês corrente é classificado como previsto em conformidade com as regras financeiras
            </div>
          </div>
        </div>

        {/* Cards de Métricas e Indicadores Consolidados (exclusivos na tela, evitando duplicidade na impressão) */}
        <div className={cn(
          "grid gap-3.5 print:hidden",
          showAVencerCard 
            ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4" 
            : "grid-cols-1 sm:grid-cols-3"
        )}>
          {/* Card 1: Previsto */}
          <div className="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between print:p-3 print:rounded-lg print:border print:border-slate-300 print:shadow-none print-avoid-break">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0"></span>
                  Total Previsto
                </span>
                <span className="inline-flex items-center gap-1 mt-1 text-[11px] font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200 max-w-full truncate print:hidden" title={periodLabel}>
                  <Calendar size={11} className="text-slate-500 shrink-0" />
                  <span className="truncate">{periodLabel}</span>
                </span>
              </div>
              <div className="p-2 bg-amber-50 text-amber-700 rounded-xl shrink-0 border border-amber-100 print:hidden">
                <Calendar size={17} />
              </div>
            </div>
            <div className="mt-2.5">
              <span className="text-2xl font-black text-slate-900 tabular-nums print:text-xl">
                {formatCurrency(totals.totalPrevisto)}
              </span>
              <p className="text-[10px] text-slate-500 font-medium mt-1">
                Base calculada para {totals.totalAlunos} aluno(s)
              </p>
            </div>
          </div>

          {/* Card 2: Efetuado / Arrecadado */}
          <div className="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between print:p-3 print:rounded-lg print:border print:border-slate-300 print:shadow-none print-avoid-break">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                  Total Efetuado (Arrecadado)
                </span>
                <span className="inline-flex items-center gap-1 mt-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 max-w-full truncate print:hidden" title={periodLabel}>
                  <CheckCircle2 size={11} className="text-emerald-700 shrink-0" />
                  <span className="truncate">{totals.adimplentesCount} quitado(s)</span>
                </span>
              </div>
              <div className="p-2 bg-emerald-50 text-emerald-700 rounded-xl shrink-0 border border-emerald-100 print:hidden">
                <CheckCircle2 size={17} />
              </div>
            </div>
            <div className="mt-2.5">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-emerald-700 tabular-nums print:text-xl">
                  {formatCurrency(totals.totalEfetuado)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-600 font-medium mt-1">
                <span className="truncate">{totals.adimplentesCount} alunos em dia</span>
                <span className="font-bold text-emerald-700 whitespace-nowrap shrink-0">
                  {totals.taxaArrecadacao}% da meta
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Saldo Pendente (Vencido) */}
          <div className="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between print:p-3 print:rounded-lg print:border print:border-slate-300 print:shadow-none print-avoid-break">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-red-500 shrink-0"></span>
                  Saldo Inadimplente (Vencido)
                </span>
                <span className="inline-flex items-center gap-1 mt-1 text-[11px] font-bold text-red-800 bg-red-50 px-2 py-0.5 rounded-md border border-red-200 max-w-full truncate print:hidden" title={periodLabel}>
                  <AlertCircle size={11} className="text-red-700 shrink-0" />
                  <span className="truncate">{totals.pendentesCount} em atraso</span>
                </span>
              </div>
              <div className="p-2 bg-red-50 text-red-700 rounded-xl shrink-0 border border-red-100 print:hidden">
                <AlertCircle size={17} />
              </div>
            </div>
            <div className="mt-2.5">
              <span className="text-2xl font-black text-red-600 tabular-nums print:text-xl">
                {formatCurrency(totals.totalPendente)}
              </span>
              <p className="text-[10px] text-slate-500 font-medium mt-1">
                {totals.pendentesCount} aluno(s) com parcelas vencidas
              </p>
            </div>
          </div>

          {/* Card 4: A Vencer / Restante */}
          {showAVencerCard && (
            <div className="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between print:p-3 print:rounded-lg print:border print:border-slate-300 print:shadow-none print-avoid-break">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                    <Clock size={13} className="text-slate-500 shrink-0 print:hidden" />
                    A Vencer (Restante)
                  </span>
                  <span className="inline-flex items-center gap-1 mt-1 text-[11px] font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200 max-w-full truncate print:hidden" title={periodLabel}>
                    <Calendar size={11} className="text-slate-500 shrink-0" />
                    <span className="truncate">{isCurrentMonthPeriod ? 'Mês Atual' : 'Período Restante'}</span>
                  </span>
                </div>
                <div className="p-2 bg-slate-100 text-slate-700 rounded-xl shrink-0 print:hidden">
                  <Clock size={17} />
                </div>
              </div>
              <div className="mt-2.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-black text-slate-800 tabular-nums print:text-xl">
                    {formatCurrency(isCurrentMonthPeriod ? Math.max(0, totals.totalPrevisto - totals.totalEfetuado) : totals.totalAVencer)}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-700 print:hidden">
                    A Receber
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 font-medium mt-1">
                  {isCurrentMonthPeriod ? 'Saldo previsto para este mês' : 'Saldo programado para meses futuros'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* NOVA FUNCIONALIDADE: Dossiê Individual do Aluno (quando 'Por Aluno' e aluno selecionado) */}
        {filterTarget === 'student' && selectedStudent && reportData.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 space-y-4 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#00174b] text-white font-bold text-sm flex items-center justify-center shadow-xs">
                  {selectedStudent.name ? selectedStudent.name.charAt(0).toUpperCase() : 'A'}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <span>{formatStudentDisplayName(selectedStudent, true)}</span>
                    <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      Matrícula: {selectedStudent.registration_number || '---'}
                    </span>
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Turma: <strong className="text-slate-800">{classes.find(c => c.id === selectedStudent.class_id)?.name || 'Sem turma definida'}</strong>
                    {selectedStudent.cpf && ` • CPF: ${selectedStudent.cpf}`}
                    {selectedStudent.status && ` • Situação: ${selectedStudent.status}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">Contribuição Prevista (Mês):</span>
                <span className="font-bold text-slate-900 font-mono bg-slate-100 px-2 py-1 rounded">
                  {formatCurrency(reportData[0].fee)}
                </span>
              </div>
            </div>

            {/* Grade Detalhada Mês a Mês do Aluno */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Calendar size={14} className="text-blue-700" />
                  <span>Demonstrativo Mês a Mês ({periodLabel})</span>
                </span>
                <span className="text-[11px] text-slate-400">
                  {reportData[0].monthsStatus.length} parcelas analisadas
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                {reportData[0].monthsStatus.map((m) => (
                  <div 
                    key={m.month}
                    className={cn(
                      "p-3 rounded-xl border flex flex-col justify-between transition-all",
                      m.isPaid 
                        ? "bg-emerald-50/50 border-emerald-200" 
                        : m.isOverdue
                        ? "bg-red-50/50 border-red-200"
                        : m.isExpected
                        ? "bg-amber-50/30 border-amber-200/80"
                        : "bg-slate-50 border-slate-200 opacity-60"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">
                        {m.monthName}
                      </span>
                      {m.isPaid ? (
                        <CheckCircle2 size={14} className="text-emerald-600" />
                      ) : m.isOverdue ? (
                        <AlertCircle size={14} className="text-red-600" />
                      ) : (
                        <Clock size={14} className="text-amber-500" />
                      )}
                    </div>

                    <div className="mt-2.5 space-y-1">
                      <div className="text-[11px] text-slate-600 flex justify-between">
                        <span>Previsto:</span>
                        <span className="font-mono font-semibold">{formatCurrency(m.fee)}</span>
                      </div>
                      <div className="text-[11px] flex justify-between">
                        <span>Pago:</span>
                        <span className={cn("font-mono font-bold", m.isPaid ? "text-emerald-700" : "text-slate-400")}>
                          {formatCurrency(m.amountPaid)}
                        </span>
                      </div>

                      {m.isPaid && m.paymentDate && (
                        <div className="text-[10px] text-emerald-800 pt-1 border-t border-emerald-200/60 truncate">
                          Pago em {formatDateForDisplay(m.paymentDate)}
                        </div>
                      )}

                      {m.isOverdue && (
                        <div className="text-[10px] text-red-700 font-bold pt-1 border-t border-red-200/60">
                          Parcela Vencida
                        </div>
                      )}

                      {!m.isPaid && !m.isOverdue && m.isExpected && (
                        <div className="text-[10px] text-amber-700 font-medium pt-1 border-t border-amber-200/60">
                          {m.isCurrent ? 'Mês Corrente' : 'A Vencer'}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Tabela Analítica Oficial de Contribuições */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden print:border-none print:rounded-lg print:shadow-none print:overflow-visible">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between print:hidden">
            <div className="flex items-center gap-2">
              {filterTarget === 'student' ? (
                <User size={16} className="text-blue-900" />
              ) : (
                <Users size={16} className="text-blue-900" />
              )}
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                {filterTarget === 'student' && selectedStudent 
                  ? `Extrato Oficial do Aluno: ${selectedStudent.name}`
                  : `Tabela Analítica por Aluno (${reportData.length})`}
              </h4>
            </div>

            <div className="flex items-center gap-3 text-[11px] font-medium text-slate-500">
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-400"></span>Previsto</span>
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500"></span>Efetuado</span>
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-red-500"></span>Inadimplente (Vencido)</span>
            </div>
          </div>

          <div className="overflow-x-auto print:overflow-visible print:overflow-x-visible [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                {/* Linha de Títulos das Colunas - Padrão Navy Institucional #00174b idêntico ao modelo PDF */}
                {isSingleStudent && studentItem ? (
                  <tr className="bg-[#00174b] text-white print:bg-[#00174b] print:text-white text-[10px] sm:text-[11px] font-bold uppercase tracking-wider">
                    <th className="py-2.5 px-2 text-center w-12 text-white">
                      #
                    </th>
                    <th className="py-2.5 px-3 text-left text-white">
                      Parcela / Mês de Referência
                    </th>
                    <th className="py-2.5 px-3 text-right text-white">
                      Data de Pagamento / Detalhes
                    </th>
                    <th className="py-2.5 px-3 text-right text-white">
                      Previsto
                    </th>
                    <th className="py-2.5 px-3 text-right text-white">
                      Efetuado
                    </th>
                    <th className="py-2.5 px-3 text-right text-white">
                      Pendente (Vencido)
                    </th>
                  </tr>
                ) : (
                  <tr className="bg-[#00174b] text-white print:bg-[#00174b] print:text-white text-[10px] sm:text-[11px] font-bold uppercase tracking-wider">
                    <th className="py-2.5 px-2 text-center w-12 text-white">
                      #
                    </th>
                    
                    <th 
                      className="py-2.5 px-3 cursor-pointer hover:bg-blue-950 transition-colors select-none text-left text-white"
                      onClick={() => handleToggleSort('name')}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>Aluno</span>
                        <ArrowUpDown size={12} className={cn("text-slate-400 print:hidden", sortField === 'name' && "text-white font-bold")} />
                      </div>
                    </th>

                    <th 
                      className="py-2.5 px-3 text-center cursor-pointer hover:bg-blue-950 transition-colors select-none text-white"
                      onClick={() => handleToggleSort('status')}
                    >
                      <div className="inline-flex items-center gap-1 justify-center">
                        <span>Situação</span>
                        <ArrowUpDown size={12} className={cn("text-slate-400 print:hidden", sortField === 'status' && "text-white font-bold")} />
                      </div>
                    </th>

                    <th 
                      className="py-2.5 px-3 text-right cursor-pointer hover:bg-blue-950 transition-colors select-none text-white"
                      onClick={() => handleToggleSort('previsto')}
                    >
                      <div className="inline-flex items-center gap-1 justify-end text-white">
                        <span>Previsto</span>
                        <ArrowUpDown size={12} className={cn("text-slate-400 print:hidden", sortField === 'previsto' && "text-white font-bold")} />
                      </div>
                    </th>

                    <th 
                      className="py-2.5 px-3 text-right cursor-pointer hover:bg-blue-950 transition-colors select-none text-white"
                      onClick={() => handleToggleSort('efetuado')}
                    >
                      <div className="inline-flex items-center gap-1 justify-end text-white">
                        <span>Efetuado</span>
                        <ArrowUpDown size={12} className={cn("text-slate-400 print:hidden", sortField === 'efetuado' && "text-white font-bold")} />
                      </div>
                    </th>

                    <th 
                      className="py-2.5 px-3 text-right cursor-pointer hover:bg-blue-950 transition-colors select-none text-white"
                      onClick={() => handleToggleSort('pendente')}
                    >
                      <div className="inline-flex items-center gap-1 justify-end text-white">
                        <span>Pendente (Vencido)</span>
                        <ArrowUpDown size={12} className={cn("text-slate-400 print:hidden", sortField === 'pendente' && "text-white font-bold")} />
                      </div>
                    </th>

                    <th className="py-2.5 px-2 text-center w-24 text-white print:hidden">
                      Ação
                    </th>
                  </tr>
                )}
              </thead>
              <tbody className="text-xs">
                {isSingleStudent && studentItem ? (
                  studentItem.monthsStatus.length > 0 ? (
                    studentItem.monthsStatus.map((m, idx) => {
                      const refName = m.month === 0 ? 'Matrícula Inicial' : `${m.monthName} / ${selectedYear || new Date().getFullYear()}`;
                      const previstoVal = m.isExpected ? m.fee : 0;
                      const efetuadoVal = m.amountPaid;
                      const pendenteVal = m.isOverdue ? Math.max(0, m.fee - m.amountPaid) : 0;

                      return (
                        <tr 
                          key={m.month}
                          className="hover:bg-blue-50/40 transition-colors border-b border-slate-100 even:bg-slate-50/70 print:even:bg-[#f8fafc] print-avoid-break"
                        >
                          {/* Número sequencial */}
                          <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-700">
                            {idx + 1}
                          </td>

                          {/* Parcela / Mês de Referência */}
                          <td className="py-2.5 px-3 text-left">
                            <span className="font-bold text-slate-900 block text-xs">
                              {refName}
                            </span>
                          </td>

                          {/* Data de Pagamento / Detalhes */}
                          <td className="py-2.5 px-3 text-right text-[11px]">
                            {m.isWaived ? (
                              <span className="font-semibold text-blue-800">
                                Abonado{m.paymentDate ? ` em ${formatDateForDisplay(m.paymentDate)}` : ''}
                              </span>
                            ) : m.isPaid ? (
                              <span className="font-semibold text-emerald-800">
                                Pago{m.paymentDate ? ` em ${formatDateForDisplay(m.paymentDate)}` : ''}{m.paymentMethod ? ` (${m.paymentMethod.toUpperCase()})` : ''}
                              </span>
                            ) : m.isOverdue ? (
                              <span className="font-bold text-red-700">
                                Inadimplente (Parcela Vencida)
                              </span>
                            ) : m.isCurrent ? (
                              <span className="font-medium text-amber-700">
                                Mês Corrente (A Vencer)
                              </span>
                            ) : m.isFuture ? (
                              <span className="font-medium text-slate-600">
                                A Vencer
                              </span>
                            ) : (
                              <span className="text-slate-400">
                                Não Previsto no Calendário
                              </span>
                            )}
                          </td>

                          {/* Valor Previsto */}
                          <td className="py-2.5 px-3 text-right font-bold text-amber-700 tabular-nums text-xs">
                            {formatCurrency(previstoVal)}
                          </td>

                          {/* Valor Efetuado */}
                          <td className="py-2.5 px-3 text-right font-bold text-emerald-700 tabular-nums text-xs">
                            {formatCurrency(efetuadoVal)}
                          </td>

                          {/* Saldo Pendente (Vencido) */}
                          <td className="py-2.5 px-3 text-right font-bold tabular-nums text-xs">
                            {m.isWaived ? (
                              <span className="text-blue-800 font-semibold">Isento (R$ 0,00)</span>
                            ) : m.isPaid ? (
                              <span className="text-emerald-700 font-semibold">Quitado (R$ 0,00)</span>
                            ) : m.isOverdue ? (
                              <span className="text-red-700 font-bold">{formatCurrency(pendenteVal)}</span>
                            ) : !m.isExpected ? (
                              <span className="text-slate-400 font-normal">-</span>
                            ) : (
                              <span className="text-slate-600 font-medium">A Vencer</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <DollarSign size={32} className="text-slate-300" />
                          <p className="text-xs font-bold text-slate-700">Nenhuma parcela encontrada para o aluno no período.</p>
                        </div>
                      </td>
                    </tr>
                  )
                ) : (
                  reportData.length > 0 ? (
                    reportData.map((item, idx) => {
                      const classCodeStr = item.studentClass?.code || (item.studentClass?.name ? item.studentClass.name.split(' - ')[0] : '---');

                      return (
                        <tr 
                          key={item.student.id}
                          className="hover:bg-blue-50/40 transition-colors border-b border-slate-100 even:bg-slate-50/70 print:even:bg-[#f8fafc] print-avoid-break"
                        >
                          {/* Número sequencial */}
                          <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-700">
                            {idx + 1}
                          </td>

                          {/* Nome, Matrícula e Cód. Turma */}
                          <td className="py-2.5 px-3 text-left">
                            <div className="min-w-0">
                              <span className="font-bold text-slate-900 block truncate leading-tight text-xs">
                                {hideStudentName ? 'REGISTRO RESERVADO' : formatStudentDisplayName(item.student, true)}
                              </span>
                              <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                                Matrícula: {formatRegistrationNumber(item.student.registration_number, '---')} • Cód. Turma: {classCodeStr}
                              </div>
                            </div>
                          </td>

                          {/* Situação - Texto limpo idêntico ao modelo PDF */}
                          <td className="py-2.5 px-3 text-center text-[11px] text-slate-700 font-medium">
                            {item.periodSummary}
                          </td>

                          {/* Valor Previsto */}
                          <td className="py-2.5 px-3 text-right font-bold text-amber-700 tabular-nums text-xs">
                            {formatCurrency(item.valorPrevisto)}
                          </td>

                          {/* Valor Efetuado */}
                          <td className="py-2.5 px-3 text-right font-bold text-emerald-700 tabular-nums text-xs">
                            {formatCurrency(item.valorEfetuado)}
                          </td>

                          {/* Saldo Pendente (Vencido) */}
                          <td className="py-2.5 px-3 text-right font-bold tabular-nums text-xs text-red-700">
                            {formatCurrency(item.saldoPendente)}
                          </td>

                          {/* Atalho direto para baixa/regularização em Contribuições (somente em tela) */}
                          <td className="py-2.5 px-2 text-center print:hidden">
                            {item.saldoPendente > 0 ? (
                              <button
                                type="button"
                                onClick={() => navigate('/contributions', {
                                  state: {
                                    studentId: item.student.id,
                                    year: Number(selectedYear) || new Date().getFullYear(),
                                    viewMode: 'individual'
                                  }
                                })}
                                title={`Abrir lançamentos de ${item.student.name} para regularizar`}
                                className="px-2 py-1 bg-blue-50 hover:bg-[#00174b] hover:text-white text-blue-700 border border-blue-200 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer inline-flex items-center gap-1"
                              >
                                <span>Regularizar</span>
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-300">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <DollarSign size={32} className="text-slate-300" />
                          <p className="text-xs font-bold text-slate-700">Nenhum aluno encontrado para os filtros selecionados.</p>
                          <p className="text-[11px] text-slate-400">Experimente alterar a turma, o período ou limpar o termo de busca.</p>
                        </div>
                      </td>
                    </tr>
                  )
                )}

                {/* Linha Consolidada de Totais no Fim dos Dados */}
                {reportData.length > 0 && (
                  <tr className="bg-slate-100 font-bold border-t-2 border-b-2 border-slate-300 text-slate-900 text-xs print:bg-slate-100 print:border-slate-300 print-avoid-break">
                    <td colSpan={3} className="py-2.5 px-3 text-right uppercase tracking-wider text-[11px] font-bold text-slate-700">
                      {isSingleStudent && studentItem ? (
                        <>TOTAL CONSOLIDADO DO ALUNO ({studentItem.monthsStatus.filter(m => m.isPaid).length} de {studentItem.monthsStatus.filter(m => m.isExpected).length} parcelas pagas{studentItem.monthsStatus.filter(m => m.isWaived).length > 0 ? ` • ${studentItem.monthsStatus.filter(m => m.isWaived).length} abonadas` : ''} • {studentItem.overdueMonthsCount} em atraso • {totals.taxaArrecadacao}% Arrecadado):</>
                      ) : (
                        <>Total Consolidado ({reportData.length} alunos • {totals.taxaArrecadacao}% Arrecadado):</>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-black text-amber-700 tabular-nums">
                      {formatCurrency(totals.totalPrevisto)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-black text-emerald-700 tabular-nums">
                      {formatCurrency(totals.totalEfetuado)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-black text-red-700 tabular-nums">
                      {formatCurrency(totals.totalPendente)}
                    </td>
                    {!isSingleStudent && (
                      <td className="py-2.5 px-2 print:hidden" />
                    )}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Rodapé Oficial Informativo na Visualização em Tela */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 px-5 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 print:hidden">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-[#00174b]">SISTEMA ESCMIN</span>
            <span className="text-slate-300">•</span>
            <span className="font-semibold text-slate-700">{dioceseOfficialName} • {schoolOfficialName}</span>
            <span className="text-slate-300">•</span>
            <span className="text-slate-500">Documento Administrativo Oficial</span>
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] text-slate-600 flex-wrap">
            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-900 font-bold border border-blue-200">
              {reportData.length} {reportData.length === 1 ? 'registro' : 'registros'} listados
            </span>
          </div>
        </div>
      </>
    )}
      </>
    )}
  </div>
);
}
