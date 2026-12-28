import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { CreditCard, Download, Plus, Calendar, User as UserIcon, Loader2, CheckCircle2, FileText, Printer, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, TrendingUp, AlertCircle, Link2Off, X, FileDown, DollarSign, Trash2, Search, GraduationCap, Award, Clock, ShieldCheck, ArrowUpDown, ArrowUp, ArrowDown, Receipt, RotateCcw, AlertTriangle, Save, FileSpreadsheet, Pencil, Copy } from 'lucide-react';
import { financialService } from '../services/financialService';
import { financialConfigService } from '../services/financialConfigService';
import { treasuryService } from '../services/treasuryService';
import { fetchAll, saveData, deleteData, fetchQuery, fetchById } from '../lib/database';
import { Student, Contribution, Class, FinancialSettings } from '../types';
import { formatCurrency, cn, safeFormat, parseSafeDate, parseSafeDateOrNull, formatLocalYYYYMMDD, maskDate, formatDateForDisplay, parseDateToDB, DATE_INPUT_MIN, DATE_INPUT_MAX, isValidDateString, sanitizeDateInput, matchesStudentSearch, calculateStudentSearchRank, normalizeClass, detectCourseFromClass, isInstitutionPhoneWhatsapp, isStudentActive, isStudentInClass, getInactiveStudentTag, formatStudentDisplayName, formatRegistrationNumber, registrationNumbersMatch } from '../lib/utils';
import { drawPdfWhatsAppIcon } from '../lib/pdfReportHelper';
import { FooterWhatsAppIcon } from '../components/print/StandardPrintLayout';
import { PageHeader } from '../components/PageHeader';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format, startOfMonth, endOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useUnits } from '../contexts/UnitContext';
import { isItemInUnit, getItemUnitId } from '../lib/unitService';
import { UnitConflictBanner } from '../components/UnitConflictBanner';
import { PinInput } from '../components/PinInput';
import { isPeriodOverdue, getStudentContributionPlan, formatContributionMonth, isFirstYearOrStarting } from '../lib/contributionRules';
import { isContributionWaived, getExpectedMonthsForStudentUnified } from '../lib/studentFinancialStatus';
import { resolveAcademicSettingsForUnit } from '../lib/academicUtils';
import { SYS_BTN } from '../lib/buttonStyles';
import { ReceiptA4Preview, ReceiptDocumentSheet } from '../components/ReceiptDocumentSheet';
import { StatementA4Preview, StatementDocumentSheet } from '../components/StatementDocumentSheet';
import { classifyReceiptItems, downloadContributionReceiptPdf, resolveReceiptDioceseLine } from '../lib/receiptPdf';

const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

export function Contributions() {
  const navigate = useNavigate();
  const location = useLocation();
  const initialStudentId = (location.state as any)?.studentId;
  const requestedYear = Number((location.state as any)?.year) || 0;
  const { selectedUnitId, selectedUnit, activeUnits, getUnitName, isRestricted, canSwitchUnit } = useUnits();
  
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [selectedYear, setSelectedYear] = useState(() => (requestedYear >= 2000 && requestedYear <= 2100 ? requestedYear : new Date().getFullYear()));
  const [contributions, setContributions] = useState<Contribution[]>([]);

  // Redireciona acessos legados de inadimplência e conferência ao Relatório Financeiro
  useEffect(() => {
    const reqMode = (location.state as any)?.viewMode || (location.state as any)?.tab;
    const reqYear = Number((location.state as any)?.year) || 0;
    if (reqMode === 'unpaid') {
      navigate('/financial-report?status=pending&target=class&classId=all', { replace: true });
      return;
    }
    if (reqMode === 'period') {
      navigate('/financial-report?tab=payments', { replace: true });
      return;
    }
    if (reqYear >= 2000 && reqYear <= 2100) {
      setSelectedYear(reqYear);
    }
  }, [location.state, navigate]);

  const [recentContributions, setRecentContributions] = useState<(Contribution & { student?: Student })[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [classes, setClasses] = useState<Class[]>([]);
  const [allEnrollments, setAllEnrollments] = useState<any[]>([]);

  // Helper com hierarquia estrita de resolução de turma para sincronização absoluta com o cadastro de alunos
  const resolveStudentClass = useCallback((student: Student | null | undefined): Class | undefined => {
    if (!student || !classes || classes.length === 0) return undefined;

    // 1. PRIORIDADE ABSOLUTA: student.class_id direto do cadastro do aluno
    if (student.class_id) {
      const targetId = String(student.class_id).trim();
      const directMatch = classes.find(c => String(c.id).trim() === targetId);
      if (directMatch) return directMatch;
    }

    // 2. SEGUNDA PRIORIDADE: Matrícula ativa do aluno na tabela de matrículas (enrollments)
    if (student.id && allEnrollments && allEnrollments.length > 0) {
      const activeEnrollment = allEnrollments.find(e => 
        String(e.student_id).trim() === String(student.id).trim() && 
        (e.status || 'Ativo') === 'Ativo' && 
        e.class_id
      );
      if (activeEnrollment) {
        const enrMatch = classes.find(c => String(c.id).trim() === String(activeEnrollment.class_id).trim());
        if (enrMatch) return enrMatch;
      }
    }

    // 3. TERCEIRA PRIORIDADE: Array de matrículas embutido no objeto do aluno (se presente)
    if (Array.isArray((student as any).enrollments) && (student as any).enrollments.length > 0) {
      for (const enr of (student as any).enrollments) {
        if (enr.class_id) {
          const m = classes.find(c => String(c.id).trim() === String(enr.class_id).trim());
          if (m) return m;
        }
      }
    }

    // 4. QUARTA PRIORIDADE: Nome da turma coincide exatamente com class_name (se presente)
    if ((student as any).class_name) {
      const targetName = String((student as any).class_name).trim().toLowerCase();
      const nameMatch = classes.find(c => c.name && c.name.trim().toLowerCase() === targetName);
      if (nameMatch) return nameMatch;
    }

    // 5. QUINTA PRIORIDADE: Busca por curso APENAS se houver correspondência inequívoca (uma única turma do curso)
    const rawCourse = (student as any).course ? String((student as any).course).trim().toLowerCase() : '';
    if (rawCourse && rawCourse !== 'sem curso informado' && rawCourse !== 'identificar curso...') {
      const courseClasses = classes.filter(c => 
        (c.course && c.course.trim().toLowerCase() === rawCourse) ||
        (c.name && c.name.trim().toLowerCase() === rawCourse)
      );
      if (courseClasses.length === 1) {
        return courseClasses[0];
      }
    }

    return undefined;
  }, [classes, allEnrollments]);

  // Lista dinâmica de exercícios (anos) abrangendo anos históricos, turmas e contribuições
  const availableExerciseYears = useMemo(() => {
    const currentYr = new Date().getFullYear();
    const yrSet = new Set<number>();
    for (let y = currentYr + 1; y >= Math.min(2020, currentYr - 6); y--) {
      yrSet.add(y);
    }
    classes.forEach(c => {
      const m = String(c.start_year || c.academic_year || c.year || '').match(/\b(20\d{2})\b/);
      if (m) yrSet.add(parseInt(m[1], 10));
    });
    contributions.forEach(c => {
      const y = Number(c.reference_year);
      if (y >= 2000 && y <= 2100) yrSet.add(y);
    });
    return Array.from(yrSet).sort((a, b) => b - a);
  }, [classes, contributions]);

  const isStudentInActiveUnit = useCallback((student: Student | null | undefined, extraClasses?: Class[]) => {
    if (!student) return false;
    if (!selectedUnitId || selectedUnitId === 'all') return true;
    const poolClasses = extraClasses && extraClasses.length > 0 ? extraClasses : classes;
    const studentClass = resolveStudentClass(student) || poolClasses.find(c => String(c.id).trim() === String(student.class_id || '').trim());
    const studentUnit = getItemUnitId(student) || (studentClass ? getItemUnitId(studentClass) : 'matriz');
    return isItemInUnit(studentUnit, selectedUnitId, activeUnits);
  }, [classes, resolveStudentClass, selectedUnitId, activeUnits]);
  const [institution, setInstitution] = useState<any>(null);
  const [notification, setNotification] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [deleteConfirmationFor, setDeleteConfirmationFor] = useState<Contribution | null>(null);
  const [unlinkConfirmationFor, setUnlinkConfirmationFor] = useState<Contribution | null>(null);
  const [receiptPreviewData, setReceiptPreviewData] = useState<Contribution[] | null>(null);
  const [receiptCopies, setReceiptCopies] = useState<1 | 2>(2);
  const [receiptPrintJob, setReceiptPrintJob] = useState<{ items: Contribution[]; copies: 1 | 2 } | null>(null);
  const [isPrintingStatement, setIsPrintingStatement] = useState(false);
  const [statementPrintJob, setStatementPrintJob] = useState(false);
  const [academicSettingsList, setAcademicSettingsList] = useState<any[]>([]);
  const [financialSettings, setFinancialSettings] = useState<FinancialSettings | null>(null);

  const resolveStudentFeeForPeriod = useCallback((
    student: Student,
    year: number,
    month?: number | null
  ) => {
    const sClass = resolveStudentClass(student);
    return financialConfigService.resolveFee({
      year,
      month,
      classId: student.class_id || sClass?.id,
      className: sClass?.name,
      studentClass: sClass,
      student,
      subjectId: (student as any).subject_id || (student as any).enrollments?.[0]?.subject_id || sClass?.subject_id,
      courseName: sClass?.course || (student as any).course || (sClass ? detectCourseFromClass(sClass) : ''),
      period: (student as any).period || sClass?.period
    }, financialSettings);
  }, [financialSettings, resolveStudentClass]);
  
  const { profile, canDelete } = useAuth();
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState('');
  // Helper único para calcular meses esperados do aluno no exercício (suporta prefixo academic_settings_)
  const getExpectedMonthsForStudent = useCallback((student: Student, year: number, paidMonths: number[] = []) => {
    return getExpectedMonthsForStudentUnified({
      student,
      year,
      paidMonths,
      classes,
      academicSettingsList,
      enrollments: allEnrollments
    });
  }, [classes, academicSettingsList, allEnrollments]);

  // Pool completo de alunos para busca histórica
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [allActiveStudents, setAllActiveStudents] = useState<Student[]>([]);

  // Estados para o Formulário e Painel Eclesial de Contribuição
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [searchModalQuery, setSearchModalQuery] = useState('');
  const [readingType, setReadingType] = useState<'ra' | 'name'>('ra');
  const [formRAInput, setFormRAInput] = useState('');
  const [formNameInput, setFormNameInput] = useState('');
  const [nameSuggestions, setNameSuggestions] = useState<Student[]>([]);
  const [isSuggestionsOpen, setIsSuggestionsOpen] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [selectedFormMonth, setSelectedFormMonth] = useState<number>(0);
  const [formMonthText, setFormMonthText] = useState<string>('');
  const [selectedFormYear, setSelectedFormYear] = useState<number>(() => new Date().getFullYear());
  const [selectedPaymentDate, setSelectedPaymentDate] = useState<string>('');
  const [formAmount, setFormAmount] = useState<string>('');
  const [isAmountManuallyEdited, setIsAmountManuallyEdited] = useState<boolean>(false);
  const [formMethod, setFormMethod] = useState<'' | 'Dinheiro' | 'PIX' | 'Cartão' | 'Cartão de Débito' | 'Cartão de Crédito' | 'Abono'>('');
  const [formObservations, setFormObservations] = useState<string>('');
  const [isFormUnlocked, setIsFormUnlocked] = useState<boolean>(false);
  const [isNewEntryMode, setIsNewEntryMode] = useState<boolean>(() => !initialStudentId);
  const isNewEntryModeRef = React.useRef<boolean>(!initialStudentId);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const [selectedHistoryIdsForReceipt, setSelectedHistoryIdsForReceipt] = useState<string[]>([]);
  const [editingContributionId, setEditingContributionId] = useState<string | null>(null);
  const [originalContributionData, setOriginalContributionData] = useState<Contribution | null>(null);
  const [lastSavedEntry, setLastSavedEntry] = useState<(Contribution & { student: Student }) | null>(null);

  // Em novo lançamento, recalcula automaticamente o valor sugerido quando Mês/Ano referente muda
  useEffect(() => {
    if (
      !selectedStudent ||
      !isFormUnlocked ||
      editingContributionId ||
      isAmountManuallyEdited ||
      formMethod === 'Abono'
    ) {
      return;
    }
    if (formMonthText.trim() === '' || selectedFormMonth < 0 || selectedFormMonth > 12) return;
    if (!selectedFormYear || selectedFormYear < 2000 || selectedFormYear > 2099) return;

    const fee = resolveStudentFeeForPeriod(selectedStudent, selectedFormYear, selectedFormMonth);
    setFormAmount(fee.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  }, [
    selectedStudent,
    isFormUnlocked,
    editingContributionId,
    isAmountManuallyEdited,
    formMethod,
    formMonthText,
    selectedFormMonth,
    selectedFormYear,
    resolveStudentFeeForPeriod
  ]);
  const [historySortBy, setHistorySortBy] = useState<'month' | 'date' | 'method' | 'amount'>('month');
  const [historySortDirection, setHistorySortDirection] = useState<'asc' | 'desc'>('asc');
  const raInputRef = React.useRef<HTMLInputElement>(null);
  const nameInputRef = React.useRef<HTMLInputElement>(null);
  const monthInputRef = React.useRef<HTMLInputElement>(null);
  const yearInputRef = React.useRef<HTMLInputElement>(null);
  const dateInputRef = React.useRef<HTMLInputElement>(null);
  const amountInputRef = React.useRef<HTMLInputElement>(null);
  const methodSelectRef = React.useRef<HTMLSelectElement>(null);
  const obsInputRef = React.useRef<HTMLInputElement>(null);
  const saveButtonRef = React.useRef<HTMLButtonElement>(null);
  const newButtonRef = React.useRef<HTMLButtonElement>(null);
  const manualDateRef = React.useRef<HTMLInputElement>(null);
  const manualObsRef = React.useRef<HTMLTextAreaElement>(null);
  const manualSaveBtnRef = React.useRef<HTMLButtonElement>(null);

  const focusField = useCallback((el: HTMLElement | null | undefined, shouldSelect = false) => {
    if (!el || (el as HTMLInputElement).disabled) return false;
    setTimeout(() => {
      try {
        el.focus();
        if (shouldSelect && typeof (el as HTMLInputElement).select === 'function') {
          const inputType = (el as HTMLInputElement).type;
          if (inputType !== 'date' && inputType !== 'number') {
            (el as HTMLInputElement).select();
          }
        }
      } catch {}
    }, 0);
    return true;
  }, []);

  // Helper para posicionar o cursor no campo ativo de busca do aluno (código ou nome)
  const focusStudentSearchField = useCallback(() => {
    setTimeout(() => {
      if (readingType === 'ra') {
        raInputRef.current?.focus();
        raInputRef.current?.select();
      } else {
        nameInputRef.current?.focus();
        nameInputRef.current?.select();
      }
    }, 60);
  }, [readingType]);

  // Estados para Registro Manual
  const [manualMonths, setManualMonths] = useState<number[]>([]);
  const [manualDate, setManualDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [manualAmount, setManualAmount] = useState('100,00');
  const [manualMethod, setManualMethod] = useState<'' | 'Dinheiro' | 'PIX' | 'Cartão' | 'Cartão de Crédito' | 'Cartão de Débito'>('');
  const [manualObservations, setManualObservations] = useState('');
  const [isSavingManual, setIsSavingManual] = useState(false);

  // Estados para Abono de Matrícula e Mensalidade
  const [abonoModal, setAbonoModal] = useState<{
    isOpen: boolean;
    periods: number[];
    reason: string;
    date: string;
    isSubmitting: boolean;
  } | null>(null);

  // Estados da Ficha Individual (Auditoria, Extrato e Seleção de Parcelas)
  const [individualSubTab, setIndividualSubTab] = useState<'statement' | 'pending' | 'balance'>('statement');
  const [selectedPendingMonths, setSelectedPendingMonths] = useState<number[]>([]);

  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(() => {
      setNotification(null);
    }, 3500);
    return () => clearTimeout(timer);
  }, [notification]);

  useEffect(() => {
    fetchInitialData();
    fetchRecentContributions();

    const handleSettingsUpdated = (e: any) => {
      if (e.detail) {
        setFinancialSettings(e.detail);
      } else {
        financialConfigService.getSettings().then(setFinancialSettings);
      }
    };
    window.addEventListener('financial_settings_updated', handleSettingsUpdated);
    return () => window.removeEventListener('financial_settings_updated', handleSettingsUpdated);
  }, []); // Only once on mount

  useEffect(() => {
    // Focus listener for automatic updates
    const handleFocus = () => {
      if (receiptPrintJob || statementPrintJob || isPrintingStatement) return;
      if (selectedStudent) {
        fetchContributions(selectedStudent.id, selectedYear);
      }
      fetchRecentContributions();
    };
    window.addEventListener('focus', handleFocus);
    
    return () => {
      window.removeEventListener('focus', handleFocus);
    };
  }, [selectedStudent, selectedYear, receiptPrintJob, statementPrintJob, isPrintingStatement]);

  useEffect(() => {
    if (!receiptPrintJob) return;

    document.documentElement.classList.add('printing-receipt-portal');
    document.body.classList.add('printing-receipt-portal');

    let cancelled = false;
    let printTimer: number | undefined;
    const rafId = window.requestAnimationFrame(() => {
      printTimer = window.setTimeout(() => {
        if (!cancelled) {
          window.print();
        }
      }, 120);
    });

    const handleAfterPrint = () => {
      document.documentElement.classList.remove('printing-receipt-portal');
      document.body.classList.remove('printing-receipt-portal');
      if (!cancelled) {
        setReceiptPrintJob(null);
      }
    };

    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (printTimer !== undefined) window.clearTimeout(printTimer);
      window.removeEventListener('afterprint', handleAfterPrint);
      document.documentElement.classList.remove('printing-receipt-portal');
      document.body.classList.remove('printing-receipt-portal');
    };
  }, [receiptPrintJob]);

  useEffect(() => {
    if (!statementPrintJob) return;

    document.documentElement.classList.add('printing-statement-portal');
    document.body.classList.add('printing-statement-portal');

    let cancelled = false;
    let printTimer: number | undefined;
    const rafId = window.requestAnimationFrame(() => {
      printTimer = window.setTimeout(() => {
        if (!cancelled) {
          window.print();
        }
      }, 120);
    });

    const handleAfterPrint = () => {
      document.documentElement.classList.remove('printing-statement-portal');
      document.body.classList.remove('printing-statement-portal');
      if (!cancelled) {
        setStatementPrintJob(false);
      }
    };

    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (printTimer !== undefined) window.clearTimeout(printTimer);
      window.removeEventListener('afterprint', handleAfterPrint);
      document.documentElement.classList.remove('printing-statement-portal');
      document.body.classList.remove('printing-statement-portal');
    };
  }, [statementPrintJob]);

  const triggerDirectPrint = (data: Contribution[]) => {
    const sortedData = [...data].sort((a, b) => {
      if (a.reference_year !== b.reference_year) {
        return a.reference_year - b.reference_year;
      }
      return a.reference_month - b.reference_month;
    });

    setReceiptCopies(2);
    setReceiptPreviewData(sortedData);
  };

  // Clear selected student and refresh recent contributions when active polo changes
  useEffect(() => {
    if (selectedStudent && selectedUnitId && selectedUnitId !== 'all' && classes.length > 0) {
      if (!isStudentInActiveUnit(selectedStudent)) {
        setSelectedStudent(null);
        setContributions([]);
        setFormRAInput('');
        setFormNameInput('');
      }
    }
    fetchRecentContributions();
  }, [selectedUnitId, classes.length]);

  const fetchRecentContributions = async (loadedClasses?: Class[]) => {
    const fifteenDaysAgo = new Date();
    fifteenDaysAgo.setDate(fifteenDaysAgo.getDate() - 15);
    const fifteenDaysAgoStr = formatLocalYYYYMMDD(fifteenDaysAgo);

    try {
      const data = await fetchQuery('contributions', [
        { field: 'payment_date', operator: '>=', value: fifteenDaysAgoStr + 'T00:00:00Z' }
      ], 'payment_date');

      const dataWithStudents = await Promise.all((data || []).map(async (c: any) => {
        let student = null;
        if (c.student_id) {
          student = await fetchById('students', c.student_id);
        }
        return { ...c, student };
      }));

      const scopedRecent = (!selectedUnitId || selectedUnitId === 'all')
        ? dataWithStudents
        : dataWithStudents.filter((c: any) => {
            const st = c.student;
            const poolClasses = loadedClasses && loadedClasses.length > 0 ? loadedClasses : classes;
            const matchedCls = st
              ? (resolveStudentClass(st) || poolClasses.find(cl => String(cl.id).trim() === String(st.class_id || '').trim()))
              : undefined;
            const itemUnit = c.unit_id || (st ? getItemUnitId(st) : undefined) || (matchedCls ? getItemUnitId(matchedCls) : 'matriz');
            return isItemInUnit(itemUnit, selectedUnitId, activeUnits);
          });

      setRecentContributions(scopedRecent as any);
    } catch (error) {
      console.error('Error fetching recent:', error);
    }
  };

  const fetchAcademicSettings = async () => {
    let settingsList: any[] = [];
    try {
      const dbSettings = await fetchAll('academic_settings');
      if (dbSettings && dbSettings.length > 0) {
        settingsList = [...dbSettings];
      }
    } catch (err) {
      console.warn("Could not fetch academic_settings from db:", err);
    }

    setAcademicSettingsList(settingsList);
  };

  const fetchInitialData = async () => {
    setLoading(true);
    try {
      const [rawClasses, instData, finData, rawStudents, _, rawEnrollments] = await Promise.all([
        fetchAll('classes').catch(() => []),
        financialService.getInstitutionSettings(),
        financialConfigService.getSettings(),
        fetchAll('students').catch(() => []),
        fetchAcademicSettings(),
        fetchAll('enrollments').catch(() => [])
      ]);

      const normalizedClasses = (rawClasses || []).map((cls: any) => normalizeClass(cls));
      setClasses(normalizedClasses);
      setAllEnrollments(rawEnrollments || []);
      setInstitution(instData || null);
      setFinancialSettings(finData || null);

      const allStudsSorted = ([...(rawStudents || [])] as Student[]).sort((a, b) => {
        const activeDiff = (isStudentActive(a) ? 0 : 1) - (isStudentActive(b) ? 0 : 1);
        if (activeDiff !== 0) return activeDiff;
        return (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' });
      });
      const activeStuds = allStudsSorted.filter(s => isStudentActive(s));
      allStudentsCacheRef.current = allStudsSorted;
      setAllStudents(allStudsSorted);
      setAllActiveStudents(activeStuds);
      fetchRecentContributions(normalizedClasses);

      if (initialStudentId) {
        const studentData = await fetchById('students', initialStudentId);
        
        if (studentData) {
          const typedStudent = studentData as Student;
          const matchedCls = normalizedClasses.find((c: any) => String(c.id).trim() === String(typedStudent.class_id || '').trim());
          const stUnit = getItemUnitId(typedStudent) || (matchedCls ? getItemUnitId(matchedCls) : 'matriz');
          if (selectedUnitId && selectedUnitId !== 'all' && !isItemInUnit(stUnit, selectedUnitId, activeUnits)) {
            setNotification({
              type: 'error',
              message: 'Acesso restrito: este aluno pertence a outro polo/unidade e não pode ser acessado.'
            });
            window.history.replaceState({}, document.title);
          } else {
            setSelectedStudent(typedStudent);
            setFormRAInput(formatRegistrationNumber(typedStudent.registration_number, ''));
            setFormNameInput(typedStudent.name || '');
            setStudents([typedStudent]);
            fetchContributions(typedStudent.id, selectedYear);
          }
        }
      }
    } catch (error) {
      console.error('Error fetching initial data:', error);
    } finally {
      setLoading(false);
    }
  };

  const allStudentsCacheRef = React.useRef<Student[] | null>(null);

  const handleSearchStudents = async (val: string) => {
    setSearchTerm(val);
    const trimmed = val.trim();
    if (trimmed.length < 2) {
      setStudents([]);
      return;
    }

    setIsSearching(true);
    try {
      if (!allStudentsCacheRef.current || allStudentsCacheRef.current.length === 0) {
        const all = await fetchAll('students');
        const allSorted = ([...(all || [])] as Student[]).sort((a, b) => {
          const activeDiff = (isStudentActive(a) ? 0 : 1) - (isStudentActive(b) ? 0 : 1);
          if (activeDiff !== 0) return activeDiff;
          return (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' });
        });
        allStudentsCacheRef.current = allSorted;
        setAllStudents(allSorted);
      }

      let pool = allStudentsCacheRef.current || [];
      if (selectedUnitId && selectedUnitId !== 'all') {
        pool = pool.filter(s => {
          const studentClass = resolveStudentClass(s);
          const studentUnit = getItemUnitId(s) || (studentClass ? getItemUnitId(studentClass) : 'matriz');
          return isItemInUnit(studentUnit, selectedUnitId, activeUnits);
        });
      }

      const matched = pool.filter(s => matchesStudentSearch(s, trimmed));
      const sorted = matched.sort((a, b) => {
        const rankA = calculateStudentSearchRank(a, trimmed);
        const rankB = calculateStudentSearchRank(b, trimmed);
        if (rankA !== rankB) return rankA - rankB;
        const activeDiff = (isStudentActive(a) ? 0 : 1) - (isStudentActive(b) ? 0 : 1);
        if (activeDiff !== 0) return activeDiff;
        return (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' });
      });
      setStudents(sorted);
    } catch (error) {
      console.error('Search error:', error);
    } finally {
      setIsSearching(false);
    }
  };

  const fetchContributions = async (studentId: string | undefined, year: number) => {
    if (!studentId) {
      setContributions([]);
      return;
    }
    try {
      const [dataNum, dataStr] = await Promise.all([
        fetchQuery('contributions', [
          { field: 'student_id', operator: '==', value: studentId },
          { field: 'reference_year', operator: '==', value: year }
        ], 'reference_month'),
        fetchQuery('contributions', [
          { field: 'student_id', operator: '==', value: studentId },
          { field: 'reference_year', operator: '==', value: String(year) }
        ], 'reference_month')
      ]);
      const combined = [...(dataNum || []), ...(dataStr || [])];
      const unique = Array.from(new Map(combined.map(c => [c.id, c])).values())
        .sort((a: any, b: any) => (Number(a.reference_month) || 0) - (Number(b.reference_month) || 0));
      setContributions(unique as Contribution[]);
      const validIds = new Set(unique.map((c: any) => c.id));
      setSelectedHistoryIdsForReceipt(prev => prev.filter(id => validIds.has(id)));
    } catch (error: any) {
      console.error('Error fetching contributions:', error.message);
    }
  };

  // Turma do aluno atualmente selecionado
  const selectedStudentClass = useMemo(() => resolveStudentClass(selectedStudent), [selectedStudent, resolveStudentClass]);

  const currentExpectedMonths = useMemo(() => {
    if (!selectedStudent) return [];
    const paidMonths = Array.from(new Set(contributions.map(c => Number(c.reference_month)))).sort((a, b) => a - b);
    return getExpectedMonthsForStudent(selectedStudent, selectedYear, paidMonths);
  }, [selectedStudent, selectedYear, contributions, academicSettingsList, allEnrollments, classes]);

  const studentPlan = useMemo(() => {
    if (!selectedStudent) return null;
    const studentClass = resolveStudentClass(selectedStudent);
    const classSettings = academicSettingsList.find(s => s.id === selectedStudent.class_id);
    const studentUnit = getItemUnitId(selectedStudent) || (studentClass ? getItemUnitId(studentClass) : 'matriz');
    const { settings: unitSettings } = resolveAcademicSettingsForUnit(studentUnit, academicSettingsList);
    const activeSettings = classSettings || unitSettings;
    const paidMonths = contributions.map(c => c.reference_month);
    return getStudentContributionPlan(selectedStudent, studentClass, selectedYear, paidMonths, activeSettings, {
      enrollments: allEnrollments,
      classes
    });
  }, [selectedStudent, selectedYear, contributions, academicSettingsList, classes, allEnrollments]);

  // Parcelas em aberto do aluno selecionado no ano corrente
  const individualUnpaidMonths = useMemo(() => {
    if (!selectedStudent) return [];
    const paidMonths = contributions.map(c => c.reference_month);
    return currentExpectedMonths
      .filter(m => m > 0 && !paidMonths.includes(m))
      .map(m => {
        const isOverdue = isPeriodOverdue(m, selectedYear);
        const isFacultative = Boolean(studentPlan?.isFirstYear && studentPlan.facultativeMonths.includes(m));
        const fee = resolveStudentFeeForPeriod(selectedStudent, selectedYear, m);
        return {
          month: m,
          monthName: MONTHS[m - 1],
          isOverdue,
          isFacultative,
          dueDate: `10/${String(m).padStart(2, '0')}/${selectedYear}`,
          amount: fee
        };
      });
  }, [selectedStudent, contributions, currentExpectedMonths, selectedYear, studentPlan, resolveStudentFeeForPeriod]);

  const togglePendingMonthSelection = (m: number) => {
    setSelectedPendingMonths(prev => 
      prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m].sort((a, b) => a - b)
    );
  };

  const handleBatchAddContributions = (monthsToPay: number[]) => {
    if (!selectedStudent || monthsToPay.length === 0) return;
    const limitedMonths = monthsToPay.slice(0, 6);
    setManualMonths(limitedMonths);
    const totalFee = limitedMonths.reduce((sum, m) => sum + resolveStudentFeeForPeriod(selectedStudent, selectedYear, m), 0);
    setManualAmount(totalFee.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    setManualMethod('');
    setManualDate(format(new Date(), 'yyyy-MM-dd'));
  };



  useEffect(() => {
    if (selectedStudent) {
      fetchContributions(selectedStudent.id, selectedYear);
    }
  }, [selectedYear, selectedStudent]);

  const handleSelectStudent = (student: Student) => {
    if (!isStudentInActiveUnit(student)) {
      setNotification({
        type: 'error',
        message: 'Acesso restrito: este aluno pertence a outro polo/unidade e não pode ser acessado.'
      });
      return;
    }
    setSelectedStudent(student);
    handleSelectStudentForForm(student);
  };

  useEffect(() => {
    if (selectedStudent) {
      setFormRAInput((prev) => prev || formatRegistrationNumber(selectedStudent.registration_number, ''));
      setFormNameInput((prev) => prev || selectedStudent.name || '');
    }
  }, [selectedStudent?.id]);

  const handleSelectStudentForForm = useCallback((student: Student, targetYear?: number, forceUnlock = false) => {
    if (!isStudentInActiveUnit(student)) {
      setNotification({
        type: 'error',
        message: 'Acesso restrito: este aluno pertence a outro polo/unidade e não pode ser acessado.'
      });
      return;
    }
    const refYear = targetYear ?? selectedYear;
    if (targetYear !== undefined && targetYear !== selectedYear) {
      setSelectedYear(targetYear);
    }
    const shouldUnlockForNew = forceUnlock || isNewEntryModeRef.current;
    isNewEntryModeRef.current = false;
    setIsNewEntryMode(false);

    setSelectedStudent(student);
    setLastSavedEntry(null);
    setIsSearchModalOpen(false);
    setSelectedHistoryId(null);
    setSelectedHistoryIdsForReceipt([]);
    setEditingContributionId(null);
    setOriginalContributionData(null);

    // Carrega dados básicos de identificação
    setFormRAInput(formatRegistrationNumber(student.registration_number, ''));
    setFormNameInput(student.name || '');
    setIsSuggestionsOpen(false);

    if (shouldUnlockForNew) {
      // Em modo de adição (+ Novo): após localizar o aluno, habilita o lançamento e foca Mês referente
      setIsFormUnlocked(true);
      setIsAmountManuallyEdited(false);
      const curMonth = new Date().getMonth() + 1;
      const resolvedFee = resolveStudentFeeForPeriod(student, refYear, curMonth);
      setSelectedFormMonth(curMonth);
      setFormMonthText(String(curMonth).padStart(2, '0'));
      setSelectedFormYear(refYear);
      setSelectedPaymentDate(format(new Date(), 'yyyy-MM-dd'));
      setFormAmount(resolvedFee.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
      setFormMethod('');
      setFormObservations('');

      fetchContributions(student.id, refYear);

      setTimeout(() => {
        monthInputRef.current?.focus();
        monthInputRef.current?.select();
      }, 60);
    } else {
      // Em modo consulta: mantém formulário bloqueado até clicar em Alterar
      setIsFormUnlocked(false);
      setFormMonthText('');
      setSelectedFormMonth(0);
      setSelectedFormYear(refYear);
      setSelectedPaymentDate('');
      setFormAmount('');
      setFormMethod('');
      setFormObservations('');

      fetchContributions(student.id, refYear);
    }
  }, [isStudentInActiveUnit, selectedYear, resolveStudentClass, financialSettings]);

  // Localiza aluno por RA (exato ou prefixo único antes da barra) sem abrir modal nem mover foco
  const findStudentByRACode = useCallback((raValue: string): Student | null => {
    const cleanRA = raValue.trim().toLowerCase();
    if (!cleanRA) return null;
    const baseStudents = allStudents.length > 0 ? allStudents : (allStudentsCacheRef.current || allActiveStudents);
    const scopedPool = (!selectedUnitId || selectedUnitId === 'all')
      ? baseStudents
      : baseStudents.filter(s => isStudentInActiveUnit(s));

    const exact = scopedPool.find(s =>
      registrationNumbersMatch(s.registration_number, raValue) ||
      (s.id && s.id.toLowerCase() === cleanRA)
    );
    if (exact) return exact;

    if (!raValue.includes('/')) {
      const typedDigits = raValue.replace(/\D/g, '').replace(/^0+/, '');
      if (typedDigits.length >= 2) {
        const prefixMatches = scopedPool.filter(s => {
          if (!s.registration_number) return false;
          const prefix = String(s.registration_number).split('/')[0];
          const prefixDigits = prefix.replace(/\D/g, '').replace(/^0+/, '');
          return Boolean(prefixDigits && prefixDigits === typedDigits);
        });
        if (prefixMatches.length === 1) {
          return prefixMatches[0];
        }
      }
    }

    return null;
  }, [allStudents, allActiveStudents, selectedUnitId, isStudentInActiveUnit]);

  // Busca rápida por RA ao pressionar Enter ou perder foco no input de RA
  const handleLookupByRA = (raValue: string) => {
    const cleanRA = raValue.trim().toLowerCase();
    if (!cleanRA) return;
    const baseStudents = allStudents.length > 0 ? allStudents : (allStudentsCacheRef.current || allActiveStudents);
    const scopedPool = (!selectedUnitId || selectedUnitId === 'all')
      ? baseStudents
      : baseStudents.filter(s => isStudentInActiveUnit(s));

    const found = findStudentByRACode(raValue) || scopedPool.find(s =>
      s.registration_number && matchesStudentSearch({ registration_number: s.registration_number }, raValue)
    );

    if (found) {
      handleSelectStudentForForm(found, undefined, true);
      return;
    }

    const outsideUnitMatch = baseStudents.find(s =>
      registrationNumbersMatch(s.registration_number, raValue) ||
      (s.registration_number && matchesStudentSearch({ registration_number: s.registration_number }, raValue)) ||
      (s.id && s.id.toLowerCase() === cleanRA)
    );
    if (outsideUnitMatch) {
      setNotification({
        type: 'error',
        message: 'Acesso restrito: este código de matrícula (RA) pertence a outro polo/unidade e não pode ser acessado.'
      });
      setFormRAInput('');
      setSelectedStudent(null);
      return;
    }

    setSearchModalQuery(cleanRA);
    setIsSearchModalOpen(true);
  };

  // Busca rápida por Nome do Aluno
  const handleLookupByName = (nameValue: string) => {
    const clean = nameValue.trim().toLowerCase();
    if (!clean) return;
    const baseStudents = allStudents.length > 0 ? allStudents : (allStudentsCacheRef.current || allActiveStudents);
    const pool = (!selectedUnitId || selectedUnitId === 'all')
      ? baseStudents
      : baseStudents.filter(student => isStudentInActiveUnit(student));
    const exact = pool.find(s => s.name.trim().toLowerCase() === clean);
    if (exact) {
      handleSelectStudentForForm(exact);
      return;
    }
    const matches = pool
      .filter(s => s.name.toLowerCase().includes(clean))
      .sort((a, b) => (isStudentActive(a) ? 0 : 1) - (isStudentActive(b) ? 0 : 1));
    if (matches.length === 1) {
      handleSelectStudentForForm(matches[0]);
    } else if (matches.length > 1) {
      setNameSuggestions(matches.slice(0, 8));
      setIsSuggestionsOpen(true);
    } else {
      const outsideUnitMatch = baseStudents.find(s => s.name.toLowerCase().includes(clean));
      if (outsideUnitMatch) {
        setNotification({
          type: 'error',
          message: 'Acesso restrito: aluno(s) encontrado(s) apenas em outro polo/unidade.'
        });
        setFormNameInput('');
        setSelectedStudent(null);
        return;
      }
      setSearchModalQuery(clean);
      setIsSearchModalOpen(true);
    }
  };

  const selectedStudentRef = React.useRef<Student | null>(null);
  selectedStudentRef.current = selectedStudent;

  useEffect(() => {
    if (!selectedStudentRef.current) {
      focusStudentSearchField();
    }
  }, [readingType, focusStudentSearchField]);

  // Helper de informações sobre a última contribuição registrada (apenas se aluno estiver identificado)
  const latestContributionInfo = useMemo(() => {
    if (!selectedStudent || !contributions || contributions.length === 0) return null;
    const sorted = [...contributions].sort((a, b) => {
      const da = a.payment_date || a.created_at || '';
      const db = b.payment_date || b.created_at || '';
      return db.localeCompare(da);
    });
    return sorted[0];
  }, [selectedStudent, contributions]);

  // Garante que se não houver aluno identificado, não existe histórico nem dados residuais
  useEffect(() => {
    if (!selectedStudent) {
      setContributions([]);
      setSelectedHistoryId(null);
      setSelectedHistoryIdsForReceipt([]);
      setEditingContributionId(null);
      setOriginalContributionData(null);
      setIsFormUnlocked(false);
      setFormMonthText('');
      setSelectedFormMonth(0);
      setSelectedPaymentDate('');
      setFormAmount('');
      setFormMethod('');
      setFormObservations('');
    }
  }, [selectedStudent]);

  // Indicador de situação do aluno no formulário (Aluno em dia / Possui pendência / Histórico Inativo)
  const studentStatusIndicator = useMemo(() => {
    if (!selectedStudent) return null;
    const paidMonths = contributions.map(c => Number(c.reference_month));
    const expected = getExpectedMonthsForStudent(selectedStudent, selectedFormYear, paidMonths);
    const unpaid = expected.filter(m => !paidMonths.includes(m));
    const overdue = unpaid.filter(m => isPeriodOverdue(m, selectedFormYear));

    if (!isStudentActive(selectedStudent)) {
      const tag = getInactiveStudentTag(selectedStudent) || 'INATIVO';
      if (overdue.length > 0) {
        return {
          label: `${tag} • ${overdue.length} ${overdue.length === 1 ? 'pendência no período' : 'pendências no período'}`,
          color: 'bg-rose-50 text-rose-700 border-rose-200'
        };
      }
      return {
        label: `${tag} • Consulta Histórica`,
        color: 'bg-amber-50 text-amber-800 border-amber-200'
      };
    }

    if (overdue.length > 0) {
      return {
        label: `Possui Pendência (${overdue.length} ${overdue.length === 1 ? 'mês' : 'meses'})`,
        color: 'bg-rose-50 text-rose-700 border-rose-200'
      };
    }
    if (unpaid.length > 0) {
      return {
        label: `A vencer (${unpaid.length} ${unpaid.length === 1 ? 'mês' : 'meses'})`,
        color: 'bg-blue-50 text-blue-700 border-blue-200'
      };
    }
    return {
      label: 'Aluno em dia',
      color: 'bg-emerald-50 text-emerald-800 border-emerald-300'
    };
  }, [selectedStudent, contributions, selectedFormYear, allEnrollments, classes]);

  // Lista de alunos filtrados para o Modal Eclesial "Localizar Aluno" (inclui inativos para consulta histórica)
  const modalFilteredStudents = useMemo(() => {
    const q = searchModalQuery.trim().toLowerCase();
    const baseStudents = allStudents.length > 0 ? allStudents : (allStudentsCacheRef.current || allActiveStudents);
    const pool = (!selectedUnitId || selectedUnitId === 'all')
      ? baseStudents
      : baseStudents.filter(student => {
          const studentClass = resolveStudentClass(student);
          const studentUnit = getItemUnitId(student) || (studentClass ? getItemUnitId(studentClass) : 'matriz');
          return isItemInUnit(studentUnit, selectedUnitId, activeUnits);
        });

    if (!q) return pool.slice(0, 60);
    return pool.filter(s => matchesStudentSearch(s, q)).slice(0, 60);
  }, [allStudents, allActiveStudents, searchModalQuery, selectedUnitId, activeUnits, resolveStudentClass]);

  // Formatação consistente do campo de valor monetário
  const handleAmountBlur = () => {
    let clean = formAmount.replace(/[^\d.,]/g, '');
    if (!clean) {
      setFormAmount('0,00');
      return;
    }
    let numStr = clean;
    if (numStr.includes(',')) {
      numStr = numStr.replace(/\./g, '').replace(',', '.');
    }
    const num = parseFloat(numStr);
    if (!isNaN(num)) {
      setFormAmount(num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    }
  };

  // Histórico ordenado: padrão por mês de referência (0 a 12), com reordenação por data ou tipo de recebimento
  // SE NÃO HÁ ALUNO IDENTIFICADO, NÃO PODE HAVER HISTÓRICO
  const sortedContributions = useMemo(() => {
    if (!selectedStudent) return [];
    const list = [...contributions];
    return list.sort((a, b) => {
      let comparison = 0;
      if (historySortBy === 'month') {
        if (a.reference_year !== b.reference_year) {
          comparison = a.reference_year - b.reference_year;
        } else {
          comparison = a.reference_month - b.reference_month;
        }
      } else if (historySortBy === 'date') {
        const dateA = a.payment_date || a.created_at || '';
        const dateB = b.payment_date || b.created_at || '';
        comparison = dateA.localeCompare(dateB);
      } else if (historySortBy === 'method') {
        const getMethodName = (c: Contribution) => {
          if (isContributionWaived(c) || c.payment_method === 'Abono') return 'Abono';
          if (c.pix_id) return 'PIX';
          return c.payment_method || 'Dinheiro';
        };
        comparison = getMethodName(a).localeCompare(getMethodName(b), 'pt-BR');
      } else if (historySortBy === 'amount') {
        const amtA = isContributionWaived(a) ? 0 : (a.amount || 0);
        const amtB = isContributionWaived(b) ? 0 : (b.amount || 0);
        comparison = amtA - amtB;
      }
      return historySortDirection === 'asc' ? comparison : -comparison;
    });
  }, [selectedStudent, contributions, historySortBy, historySortDirection]);

  const handleToggleSort = (col: 'month' | 'date' | 'method' | 'amount') => {
    if (historySortBy === col) {
      setHistorySortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setHistorySortBy(col);
      setHistorySortDirection(col === 'date' ? 'desc' : 'asc');
    }
  };

  // Seleciona item do histórico: exibe detalhes no formulário e só habilita edição se Alterar já estiver ativo
  const handleSelectHistoryItem = (c: Contribution) => {
    if (!selectedStudent) return;
    setSelectedHistoryId(c.id);

    if (isFormUnlocked) {
      setEditingContributionId(c.id);
      setOriginalContributionData(c);
    } else {
      setEditingContributionId(null);
      setOriginalContributionData(null);
    }

    setSelectedFormMonth(c.reference_month);
    setFormMonthText(c.reference_month === 0 ? '00' : String(c.reference_month).padStart(2, '0'));
    setSelectedFormYear(c.reference_year);

    if (c.payment_date) {
      try {
        setSelectedPaymentDate(format(parseSafeDate(c.payment_date), 'yyyy-MM-dd'));
      } catch {
        setSelectedPaymentDate(format(new Date(), 'yyyy-MM-dd'));
      }
    } else {
      setSelectedPaymentDate('');
    }

    const isWaived = isContributionWaived(c) || c.payment_method === 'Abono';
    if (isWaived) {
      setFormMethod('Abono');
      setFormAmount((c.amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    } else {
      const method = c.pix_id ? 'PIX' : ((c.payment_method as any) || '');
      setFormMethod(method);
      setFormAmount((c.amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    }

    setFormObservations(c.observations || '');
  };

  // Botão Alterar: habilita a edição (de registro selecionado do histórico ou novo lançamento para o aluno) e exibe Desfazer
  const handleEnableEdit = () => {
    if (!selectedStudent) return;
    setIsFormUnlocked(true);

    if (selectedHistoryId) {
      const selectedItem = contributions.find(c => c.id === selectedHistoryId);
      if (selectedItem) {
        setEditingContributionId(selectedItem.id);
        setOriginalContributionData(selectedItem);
        setSelectedFormMonth(selectedItem.reference_month);
        setFormMonthText(selectedItem.reference_month === 0 ? '00' : String(selectedItem.reference_month).padStart(2, '0'));
        setSelectedFormYear(selectedItem.reference_year);

        if (selectedItem.payment_date) {
          try {
            setSelectedPaymentDate(format(parseSafeDate(selectedItem.payment_date), 'yyyy-MM-dd'));
          } catch {
            setSelectedPaymentDate(format(new Date(), 'yyyy-MM-dd'));
          }
        } else {
          setSelectedPaymentDate(format(new Date(), 'yyyy-MM-dd'));
        }

        const isWaived = isContributionWaived(selectedItem) || selectedItem.payment_method === 'Abono';
        setFormMethod(isWaived ? 'Abono' : (selectedItem.pix_id ? 'PIX' : ((selectedItem.payment_method as any) || '')));
        setFormAmount((selectedItem.amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
        setFormObservations(selectedItem.observations || '');

        setTimeout(() => {
          monthInputRef.current?.focus();
          monthInputRef.current?.select();
        }, 60);
        return;
      }
    }

    setEditingContributionId(null);
    setOriginalContributionData(null);
    setIsAmountManuallyEdited(false);

    const refYear = selectedYear;
    const curMonth = new Date().getMonth() + 1;
    const resolvedFee = resolveStudentFeeForPeriod(selectedStudent, refYear, curMonth);

    setSelectedFormMonth(curMonth);
    setFormMonthText(String(curMonth).padStart(2, '0'));
    setSelectedFormYear(refYear);
    setSelectedPaymentDate(format(new Date(), 'yyyy-MM-dd'));
    setFormAmount(resolvedFee.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    setFormMethod('');
    setFormObservations('');

    setTimeout(() => {
      monthInputRef.current?.focus();
      monthInputRef.current?.select();
    }, 60);
  };

  // Salvar Lançamento no Form Eclesial (Criação de novo ou Alteração do registro existente)
  const handleSaveForm = async () => {
    if (!selectedStudent) {
      setNotification({ type: 'error', message: 'Selecione um aluno primeiro.' });
      setIsSearchModalOpen(true);
      return;
    }

    if (!isFormUnlocked) {
      setNotification({ type: 'info', message: 'Clique no botão Alterar para habilitar a edição.' });
      return;
    }

    if (!formMonthText.trim() || selectedFormMonth < 0 || selectedFormMonth > 12) {
      setNotification({ type: 'error', message: 'Informe um mês de referência válido (01 a 12).' });
      monthInputRef.current?.focus();
      return;
    }

    if (!selectedPaymentDate || !isValidDateString(selectedPaymentDate)) {
      setNotification({ type: 'error', message: 'Data do pagamento inválida. Informe uma data real com ano de 4 dígitos entre 1900 e 2100.' });
      dateInputRef.current?.focus();
      return;
    }

    let clean = formAmount.replace(/[^\d.,]/g, '');
    if (clean.includes(',')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    }
    const numAmount = parseFloat(clean);
    if (formMethod !== 'Abono' && (isNaN(numAmount) || numAmount <= 0)) {
      setNotification({ type: 'error', message: 'Por favor, insira um valor válido para a contribuição.' });
      amountInputRef.current?.focus();
      return;
    }

    if (!formMethod) {
      setNotification({ type: 'error', message: 'Selecione a forma de recebimento.' });
      methodSelectRef.current?.focus();
      return;
    }

    setIsSavingManual(true);
    try {
      const finalDate = `${formatLocalYYYYMMDD(parseSafeDate(selectedPaymentDate))}T12:00:00.000Z`;

      // Verificar se já existe contribuição registrada
      if (editingContributionId) {
        if (
          !originalContributionData ||
          selectedFormMonth !== originalContributionData.reference_month ||
          selectedFormYear !== originalContributionData.reference_year
        ) {
          const existing = await fetchQuery('contributions', [
            { field: 'student_id', operator: '==', value: selectedStudent.id },
            { field: 'reference_year', operator: '==', value: selectedFormYear },
            { field: 'reference_month', operator: '==', value: selectedFormMonth }
          ]);
          const conflict = (existing || []).filter((c: any) => c.id !== editingContributionId);
          if (conflict.length > 0) {
            setNotification({ 
              type: 'error', 
              message: `Já existe outro lançamento registrado para ${selectedFormMonth === 0 ? 'Taxa de Matrícula' : `${MONTHS[selectedFormMonth - 1]}/${selectedFormYear}`}.` 
            });
            setIsSavingManual(false);
            return;
          }
        }
      } else {
        const existing = await fetchQuery('contributions', [
          { field: 'student_id', operator: '==', value: selectedStudent.id },
          { field: 'reference_year', operator: '==', value: selectedFormYear },
          { field: 'reference_month', operator: '==', value: selectedFormMonth }
        ]);

        if (existing && existing.length > 0) {
          setNotification({ 
            type: 'error', 
            message: `Já existe lançamento registrado para ${selectedFormMonth === 0 ? 'Taxa de Matrícula' : `${MONTHS[selectedFormMonth - 1]}/${selectedFormYear}`}.` 
          });
          setIsSavingManual(false);
          return;
        }
      }

      const sClass = resolveStudentClass(selectedStudent);
      const studentUnitId = (selectedStudent as any).unit_id || sClass?.unit_id || (selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz');

      const isWaived = formMethod === 'Abono';
      const record = {
        student_id: selectedStudent.id,
        amount: isWaived ? 0 : numAmount,
        reference_month: selectedFormMonth,
        reference_year: selectedFormYear,
        payment_date: finalDate,
        payment_method: formMethod,
        is_waived: isWaived,
        status: isWaived ? 'abonado' : 'pago',
        observations: formObservations.trim() || (isWaived ? '[ABONO] Isenção Administrativa' : ''),
        unit_id: studentUnitId,
        created_at: editingContributionId && originalContributionData?.created_at ? originalContributionData.created_at : new Date().toISOString()
      };

      let savedEntry: Contribution & { student: Student };
      if (editingContributionId) {
        await saveData('contributions', editingContributionId, record);
        savedEntry = { id: editingContributionId, ...record, student: selectedStudent } as Contribution & { student: Student };
      } else {
        const finalId = await saveData('contributions', undefined, record);
        savedEntry = { id: finalId, ...record, student: selectedStudent } as Contribution & { student: Student };
        if (!isWaived) {
          void treasuryService.postContributionToTreasury({
            contribution: savedEntry as any,
            studentName: selectedStudent.name,
            registrationNumber: selectedStudent.registration_number,
            unitId: studentUnitId,
            userId: profile?.id
          });
        }
      }

      // Fluxo contínuo: mantém apenas o resumo do último lançamento confirmado e limpa o formulário voltando para Código (RA)
      setLastSavedEntry(savedEntry);
      setSelectedStudent(null);
      setContributions([]);
      setSelectedHistoryId(null);
      setSelectedHistoryIdsForReceipt([]);
      setEditingContributionId(null);
      setOriginalContributionData(null);
      setIsFormUnlocked(false);
      setIsAmountManuallyEdited(false);
      isNewEntryModeRef.current = true;
      setIsNewEntryMode(true);
      setFormRAInput('');
      setFormNameInput('');
      setNameSuggestions([]);
      setIsSuggestionsOpen(false);
      setFormMonthText('');
      setSelectedFormMonth(0);
      setSelectedPaymentDate('');
      setFormAmount('');
      setFormObservations('');
      setFormMethod('');
      setReadingType('ra');
      fetchRecentContributions();

      // Foca diretamente no campo Código (RA) vazio para lançamento contínuo
      setTimeout(() => {
        raInputRef.current?.focus();
      }, 60);
    } catch (error: any) {
      console.error('Erro ao salvar:', error);
      setNotification({ type: 'error', message: 'Erro ao salvar lançamento: ' + error.message });
    } finally {
      setIsSavingManual(false);
    }
  };

  const handleNewEntry = () => {
    setSelectedStudent(null);
    setIsFormUnlocked(false);
    setIsAmountManuallyEdited(false);
    isNewEntryModeRef.current = true;
    setIsNewEntryMode(true);
    setContributions([]);
    setSelectedHistoryId(null);
    setSelectedHistoryIdsForReceipt([]);
    setEditingContributionId(null);
    setOriginalContributionData(null);
    setHistorySortBy('month');
    setHistorySortDirection('asc');
    setFormRAInput('');
    setFormNameInput('');
    setNameSuggestions([]);
    setIsSuggestionsOpen(false);
    setFormObservations('');
    setFormMethod('');
    setFormAmount('');
    setSelectedFormMonth(0);
    setFormMonthText('');
    setSelectedPaymentDate('');
    
    // O cursor deve retornar para o campo cod/ nome do aluno para localizar o estudante do novo lançamento
    focusStudentSearchField();
  };

  // Botão Desfazer: cancela a edição em andamento e retorna ao modo somente consulta (com botão Alterar)
  const handleResetForm = () => {
    setIsFormUnlocked(false);
    setIsAmountManuallyEdited(false);
    isNewEntryModeRef.current = false;
    setIsNewEntryMode(false);
    setSelectedHistoryId(null);
    setEditingContributionId(null);
    setOriginalContributionData(null);
    setFormMonthText('');
    setSelectedFormMonth(0);
    setFormAmount('');
    setFormObservations('');
    setFormMethod('');
    setSelectedPaymentDate('');

    // O cursor deve retornar para o campo cod/ nome do aluno
    focusStudentSearchField();
  };

  const toggleHistoryReceiptSelection = (contributionId: string) => {
    setSelectedHistoryIdsForReceipt(prev =>
      prev.includes(contributionId)
        ? prev.filter(id => id !== contributionId)
        : [...prev, contributionId]
    );
  };

  const toggleAllHistoryReceiptSelection = (visibleContributions: Contribution[]) => {
    if (visibleContributions.length === 0) return;
    const allSelected = visibleContributions.every(c => selectedHistoryIdsForReceipt.includes(c.id));
    if (allSelected) {
      setSelectedHistoryIdsForReceipt([]);
    } else {
      setSelectedHistoryIdsForReceipt(visibleContributions.map(c => c.id));
    }
  };

  const handlePrintReceipt = () => {
    if (!selectedStudent || contributions.length === 0) return;

    if (selectedHistoryIdsForReceipt.length > 0) {
      const selectedItems = contributions.filter(c => selectedHistoryIdsForReceipt.includes(c.id));
      if (selectedItems.length === 1) {
        generateReceipt(selectedItems[0], 'print');
        return;
      }
      if (selectedItems.length > 1) {
        generateMultiReceipt(selectedItems, 'print');
        return;
      }
    }

    if (selectedHistoryId) {
      const contrib = contributions.find(c => c.id === selectedHistoryId);
      if (contrib) {
        generateReceipt(contrib, 'print');
        return;
      }
    }

    if (contributions.length === 1) {
      generateReceipt(contributions[0], 'print');
    } else {
      setNotification({
        type: 'info',
        message: 'Selecione os períodos desejados nas caixas de seleção do Histórico para emitir o recibo, ou clique em Extrato para visualizar todos os períodos.'
      });
    }
  };

  const handleDeleteSelected = () => {
    if (!selectedHistoryId) {
      setNotification({ type: 'error', message: 'Selecione um lançamento no histórico para excluir.' });
      return;
    }
    const contrib = contributions.find(c => c.id === selectedHistoryId);
    if (contrib) {
      setDeleteConfirmationFor(contrib);
      setEnteredPin('');
      setPinError('');
    }
  };

  const handleUnlinkPix = async () => {
    if (!unlinkConfirmationFor) return;
    const contrib = unlinkConfirmationFor;
    setUnlinkConfirmationFor(null);

    try {
      await saveData('contributions', contrib.id, { 
        pix_id: null,
        origin: null
      });

      setContributions(prev => prev.map(c => 
        c.id === contrib.id ? { ...c, pix_id: undefined, origin: undefined } : c
      ));
      
      setNotification({ type: 'success', message: 'Contribuição agora é um registro manual.' });
    } catch (error: any) {
      setNotification({ type: 'error', message: 'Erro ao desvincular: ' + error.message });
    }
  };

  const handleDeleteContribution = async () => {
    if (!deleteConfirmationFor) return;
    if (!canDelete) {
      setNotification({ type: 'error', message: 'Ação não permitida: O perfil de Assistente é vedado de excluir registros.' });
      setDeleteConfirmationFor(null);
      return;
    }

    if (!enteredPin) {
      setPinError('A chave de segurança (PIN) é obrigatória para excluir.');
      return;
    }

    setIsDeleting(deleteConfirmationFor.id);
    try {
      const normalizedPin = String(enteredPin || '').trim();
      let isPinValid = false;

      // 1. Verifica PIN pessoal do usuário logado (se ativo e autorizado a excluir)
      const isProfileActive = !profile?.status || !['inactive', 'inativo', 'blocked', 'bloqueado'].includes(String(profile.status).toLowerCase());
      if (profile?.pin && String(profile.pin).trim() === normalizedPin && isProfileActive && canDelete) {
        isPinValid = true;
      } else {
        // 2. Verifica PIN pessoal de algum Administrador ou Diretor ativo
        const allUsers = await fetchAll('users');
        if (allUsers && allUsers.length > 0) {
          isPinValid = allUsers.some((u: any) => {
            const isActiveUser = !u.status || !['inactive', 'inativo', 'blocked', 'bloqueado'].includes(String(u.status).toLowerCase());
            const isPriv = u.role === 'admin' || u.role === 'diretor';
            return isActiveUser && isPriv && u.pin && String(u.pin).trim() === normalizedPin;
          });
        }
      }

      if (!isPinValid) {
        setPinError('Chave de segurança (PIN) inválida.');
        setEnteredPin('');
        setIsDeleting(null);
        return;
      }

      const contrib = deleteConfirmationFor;
      setDeleteConfirmationFor(null);
      setEnteredPin('');
      setPinError('');

      await deleteData('contributions', contrib.id);

      setContributions(prev => prev.filter(c => c.id !== contrib.id));

      // Limpar completamente o formulário e desativar modo de alteração (não deixa preenchido com dados do registro excluído)
      setSelectedHistoryId(null);
      setEditingContributionId(null);
      setOriginalContributionData(null);
      setFormMonthText('');
      setSelectedFormMonth(0);
      setFormAmount('');
      setFormObservations('');
      setFormMethod('');
      setSelectedPaymentDate(format(new Date(), 'yyyy-MM-dd'));

      fetchRecentContributions();

      // O cursor deve retornar para o campo cod/ nome do aluno
      focusStudentSearchField();
    } catch (error: any) {
      console.error('Falha ao excluir:', error);
      setNotification({ type: 'error', message: 'Erro ao excluir: ' + error.message });
    } finally {
      setIsDeleting(null);
    }
  };

  const handleAddContribution = (periodNumber: number) => {
    if (!selectedStudent) return;
    setManualMonths([periodNumber]);
    const resolvedFee = resolveStudentFeeForPeriod(selectedStudent, selectedYear, periodNumber);
    setManualAmount(resolvedFee.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    setManualMethod('');
    setManualDate(format(new Date(), 'yyyy-MM-dd'));
  };

  const formatManualAmount = () => {
    let clean = manualAmount.replace(/[^\d.,]/g, '');
    if (!clean) return;
    
    // Normalize to number string
    let numStr = clean;
    if (numStr.includes(',')) {
      numStr = numStr.replace(/\./g, '').replace(',', '.');
    }
    
    const num = parseFloat(numStr);
    if (!isNaN(num)) {
      // Formata de volta para o padrão brasileiro para exibição
      setManualAmount(num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    }
  };

  const toggleManualMonth = (periodNumber: number) => {
    setManualMonths(prev => {
      let next: number[];
      if (prev.includes(periodNumber)) {
        next = prev.filter(m => m !== periodNumber);
      } else {
        if (prev.length >= 6) {
          setNotification({ type: 'error', message: '⚠️ LIMITE ATINGIDO: Selecione no máximo 6 períodos por lançamento para garantir o recibo em duas vias na página.' });
          return prev;
        }
        next = [...prev, periodNumber].sort((a, b) => a - b);
      }

      if (selectedStudent && next.length > 0) {
        const totalFee = next.reduce((sum, m) => sum + resolveStudentFeeForPeriod(selectedStudent, selectedYear, m), 0);
        setManualAmount(totalFee.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
      }

      return next;
    });
  };

  const saveManualContribution = async () => {
    if (!selectedStudent || manualMonths.length === 0) {
      setNotification({ type: 'error', message: 'Selecione pelo menos um mês ou período.' });
      return;
    }

    if (!manualDate || !isValidDateString(manualDate)) {
      setNotification({ type: 'error', message: 'Data do pagamento inválida. Informe uma data real com ano entre 1900 e 2100.' });
      manualDateRef.current?.focus();
      return;
    }

    // Limpeza rigorosa do valor monetário
    let clean = manualAmount.replace(/[^\d.,]/g, '');
    if (clean.includes(',')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    }
    
    const totalAmount = parseFloat(clean);
    if (isNaN(totalAmount) || totalAmount <= 0) {
      setNotification({ type: 'error', message: 'Insira um valor válido.' });
      return;
    }

    if (!manualMethod) {
      setNotification({ type: 'error', message: 'Selecione a forma de recebimento antes de registrar.' });
      return;
    }

    setIsSavingManual(true);
    try {
      const finalDate = `${formatLocalYYYYMMDD(parseSafeDate(manualDate))}T12:00:00.000Z`;

      // Check for existing contributions
      const existingContribs = await fetchQuery('contributions', [
        { field: 'student_id', operator: '==', value: selectedStudent.id },
        { field: 'reference_year', operator: '==', value: selectedYear },
        { field: 'reference_month', operator: 'in', value: manualMonths }
      ]);

      if (existingContribs && (existingContribs as any[]).length > 0) {
        const duplicateMonths = (existingContribs as any[]).map((c: any) => formatContributionMonth(c.reference_month)).join(', ');
        setNotification({ 
          type: 'error', 
          message: `Já existe contribuição para ${duplicateMonths}/${selectedYear}. Verifique.` 
        });
        setIsSavingManual(false);
        return;
      }
      
      const studentClass = resolveStudentClass(selectedStudent);
      const studentUnitId = (selectedStudent as any).unit_id || studentClass?.unit_id || (selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz');

      // Distribui o valor total proporcionalmente ao valor vigente de cada mês (preservando centavos exatos)
      const resolvedPerMonth = manualMonths.map(periodNum => ({
        periodNum,
        expectedFee: resolveStudentFeeForPeriod(selectedStudent, selectedYear, periodNum)
      }));
      const expectedSum = resolvedPerMonth.reduce((sum, item) => sum + item.expectedFee, 0);

      let allocatedSoFar = 0;
      const recordsToInsert = resolvedPerMonth.map((item, idx) => {
        let monthAmount: number;
        if (idx === resolvedPerMonth.length - 1) {
          monthAmount = Math.round((totalAmount - allocatedSoFar) * 100) / 100;
        } else if (expectedSum > 0) {
          monthAmount = Math.round((totalAmount * (item.expectedFee / expectedSum)) * 100) / 100;
        } else {
          monthAmount = Math.round((totalAmount / resolvedPerMonth.length) * 100) / 100;
        }
        allocatedSoFar = Math.round((allocatedSoFar + monthAmount) * 100) / 100;

        return {
          student_id: selectedStudent.id,
          amount: monthAmount,
          reference_month: item.periodNum,
          reference_year: selectedYear,
          payment_date: finalDate,
          payment_method: manualMethod,
          observations: manualObservations,
          unit_id: studentUnitId,
          created_at: new Date().toISOString()
        };
      });

      const savedDocs = await Promise.all(recordsToInsert.map(async (rec) => {
        const finalId = await saveData('contributions', undefined, rec);
        return { id: finalId, ...rec };
      }));

      for (const savedDoc of savedDocs) {
        void treasuryService.postContributionToTreasury({
          contribution: savedDoc as any,
          studentName: selectedStudent.name,
          registrationNumber: selectedStudent.registration_number,
          unitId: studentUnitId,
          userId: profile?.id
        });
      }

      setContributions(prev => [...prev, ...savedDocs as any]);
      setManualMonths([]);
      setManualObservations('');
      
      // Force refresh for recent list and any other lists
      fetchRecentContributions();
    } catch (error: any) {
      console.error('Erro detalhado:', error);
      setNotification({ type: 'error', message: 'Erro ao registrar: ' + error.message });
    } finally {
      setIsSavingManual(false);
    }
  };

  const handleOpenAbonoModal = (periods: number[]) => {
    if (!selectedStudent) {
      setNotification({ type: 'error', message: 'Selecione um aluno primeiro.' });
      return;
    }
    if (periods.length === 0) {
      setNotification({ type: 'error', message: 'Selecione pelo menos um mês ou a taxa de matrícula para abonar.' });
      return;
    }
    setAbonoModal({
      isOpen: true,
      periods,
      reason: '',
      date: format(new Date(), 'yyyy-MM-dd'),
      isSubmitting: false
    });
  };

  const confirmAbono = async () => {
    if (!selectedStudent || !abonoModal || abonoModal.periods.length === 0) return;
    if (!abonoModal.reason.trim()) {
      setNotification({ type: 'error', message: 'Por favor, informe uma breve justificativa para o abono.' });
      return;
    }
    if (!abonoModal.date || !isValidDateString(abonoModal.date)) {
      setNotification({ type: 'error', message: 'Data da concessão do abono inválida. Informe uma data real com ano entre 1900 e 2100.' });
      return;
    }

    setAbonoModal(prev => prev ? { ...prev, isSubmitting: true } : null);
    try {
      const finalDate = `${formatLocalYYYYMMDD(parseSafeDate(abonoModal.date || formatLocalYYYYMMDD(new Date())))}T12:00:00.000Z`;

      // Verificar duplicidades existentes
      const existingContribs = await fetchQuery('contributions', [
        { field: 'student_id', operator: '==', value: selectedStudent.id },
        { field: 'reference_year', operator: '==', value: selectedYear },
        { field: 'reference_month', operator: 'in', value: abonoModal.periods }
      ]);

      if (existingContribs && (existingContribs as any[]).length > 0) {
        const duplicateMonths = (existingContribs as any[]).map((c: any) => formatContributionMonth(c.reference_month)).join(', ');
        setNotification({ 
          type: 'error', 
          message: `Já existe lançamento para ${duplicateMonths}/${selectedYear}. Exclua o lançamento anterior antes de abonar.` 
        });
        setAbonoModal(prev => prev ? { ...prev, isSubmitting: false } : null);
        return;
      }

      const studentClass = resolveStudentClass(selectedStudent);
      const studentUnitId = (selectedStudent as any).unit_id || studentClass?.unit_id || (selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz');

      const recordsToInsert = abonoModal.periods.map(periodNum => ({
        student_id: selectedStudent.id,
        amount: 0,
        reference_month: periodNum,
        reference_year: selectedYear,
        payment_date: finalDate,
        payment_method: 'Abono',
        is_waived: true,
        status: 'abonado',
        waiver_reason: abonoModal.reason.trim(),
        observations: `[ABONO] ${abonoModal.reason.trim()}`,
        unit_id: studentUnitId,
        created_at: new Date().toISOString()
      }));

      const savedDocs = await Promise.all(recordsToInsert.map(async (rec) => {
        const finalId = await saveData('contributions', undefined, rec);
        return { id: finalId, ...rec };
      }));

      setContributions(prev => [...prev, ...savedDocs as any]);
      setManualMonths([]);
      setAbonoModal(null);
      fetchRecentContributions();
    } catch (error: any) {
      console.error('Erro ao abonar:', error);
      setNotification({ type: 'error', message: 'Erro ao registrar abono: ' + error.message });
      setAbonoModal(prev => prev ? { ...prev, isSubmitting: false } : null);
    }
  };

  const generateMultiReceipt = async (selectedContribs: Contribution[], action: 'save' | 'print' = 'save', copies: 1 | 2 = 2) => {
    const student = (selectedContribs[0] as any)?.student || selectedStudent;
    if (!student) return;

    if (action === 'save') {
      const studentClass = resolveStudentClass(student);
      downloadContributionReceiptPdf({
        student,
        studentClass,
        institution,
        items: selectedContribs,
        copies
      });
    } else {
      triggerDirectPrint(selectedContribs);
    }
  };

  const generateReceipt = async (contribution: Contribution, action: 'save' | 'print' = 'save', copies: 1 | 2 = 2) => {
    const student = (contribution as any)?.student || selectedStudent;
    if (!student) return;

    if (action === 'save') {
      const studentClass = resolveStudentClass(student);
      downloadContributionReceiptPdf({
        student,
        studentClass,
        institution,
        items: [contribution],
        copies
      });
    } else {
      triggerDirectPrint([contribution]);
    }
  };
  const generateStatement = async () => {
    if (!selectedStudent) return;
    
    try {
      const doc = new jsPDF();
      const pageWidth = doc.internal.pageSize.width;
      const margin = 15;
      const centerX = pageWidth / 2;
      let y = 15;

      // Professional Header
      let textStartX = margin;
      let logoWidth = 0;

      if (institution?.logo_url) {
        try { 
          doc.addImage(institution.logo_url, 'auto', margin, y, 22, 22); 
          logoWidth = 26;
        } catch (e) {}
      }
      
      textStartX = margin + logoWidth;

      doc.setTextColor(0, 0, 0);
      doc.setFontSize(9);
      doc.setFont('helvetica', 'bold');
      doc.text(resolveReceiptDioceseLine(institution), textStartX, y + 5);

      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text(institution?.name?.toUpperCase() || 'ESCOLA DIOCESANA DE MINISTÉRIOS', textStartX, y + 13);
      
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(80);
      doc.text(institution?.subtitle?.toUpperCase() || '', textStartX, y + 18);

      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.8);
      doc.line(margin, y + 25, pageWidth - margin, y + 25);

      y += 35;

      doc.setFontSize(14);
      doc.setTextColor(0);
      doc.setFont('helvetica', 'bold');
      doc.text('EXTRATO ANUAL DE CONTRIBUIÇÕES', centerX, y, { align: 'center' });
      
      // Info Box (Double Column)
      const boxY = y + 5;
      const boxHeight = 22;
      const boxWidth = pageWidth - margin * 2;
      
      doc.setFillColor(248, 250, 252); // slate-50
      doc.setDrawColor(226, 232, 240); // slate-200
      doc.setLineWidth(0.3);
      doc.rect(margin, boxY, boxWidth, boxHeight, 'FD');

      // Left Column: Dados do Aluno
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(148, 163, 184); // slate-400
      doc.text('DADOS DO ALUNO', margin + 4, boxY + 5);

      doc.setFontSize(9.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42); // slate-900
      doc.text(formatStudentDisplayName(selectedStudent, true).toUpperCase(), margin + 4, boxY + 10);

      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105); // slate-600
      doc.text(`Matrícula: ${formatRegistrationNumber(selectedStudent.registration_number, '---')}`, margin + 4, boxY + 15);
      
      const studentClass = resolveStudentClass(selectedStudent);
      doc.text(`Turma: ${studentClass?.name || '---'}`, margin + 4, boxY + 19);

      // Right Column: Período de Referência
      const rightColX = pageWidth - margin - 80;
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(148, 163, 184); // slate-400
      doc.text('PERÍODO DE REFERÊNCIA', rightColX, boxY + 5);

      doc.setFontSize(9.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42); // slate-900
      doc.text(`Janeiro a Dezembro de ${selectedYear}`, rightColX, boxY + 10);

      const unpaidExpected = currentExpectedMonths.filter(m => !contributions.some(c => Number(c.reference_month) === Number(m)));
      const situationText = !isStudentActive(selectedStudent)
        ? `Histórico (${getInactiveStudentTag(selectedStudent) || 'Inativo'})`
        : (unpaidExpected.length === 0 ? 'Regularizado' : 'Em Aberto');
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105); // slate-600
      doc.text(`Situação: ${situationText}`, rightColX, boxY + 15);

      const statementData: any[][] = [];

      // Matrícula (se devida ou registrada)
      if (currentExpectedMonths.includes(0) || contributions.some(c => c.reference_month === 0)) {
        const matContrib = contributions.find(c => c.reference_month === 0);
        const isExp = currentExpectedMonths.includes(0);
        const isWaived = isContributionWaived(matContrib);
        let status = 'DISPENSADO';
        if (matContrib) {
          status = isWaived ? 'ABONADA' : 'PAGO / LIQUIDADO';
        } else if (isExp) {
          status = 'PENDENTE';
        }
        statementData.push([
          'TAXA DE MATRÍCULA',
          matContrib ? (isWaived ? 'R$ 0,00' : formatCurrency(matContrib.amount)) : '---',
          matContrib ? safeFormat(matContrib.payment_date, 'dd/MM/yyyy') : '---',
          status
        ]);
      }

      MONTHS.forEach((month, idx) => {
        const monthNum = idx + 1;
        const contrib = contributions.find(c => c.reference_month === monthNum);
        const isExpected = currentExpectedMonths.includes(monthNum);
        const isWaived = isContributionWaived(contrib);
        
        let status = 'DISPENSADO';
        if (contrib) {
          status = isWaived ? 'ABONADO' : 'PAGO / LIQUIDADO';
        } else if (isExpected) {
          status = 'PENDENTE';
        }

        statementData.push([
          month.toUpperCase(),
          contrib ? (isWaived ? 'R$ 0,00' : formatCurrency(contrib.amount)) : '---',
          contrib ? safeFormat(contrib.payment_date, 'dd/MM/yyyy') : '---',
          status
        ]);
      });

      autoTable(doc, {
        startY: boxY + boxHeight + 8,
        head: [['MÊS DE REFERÊNCIA', 'VALOR RECEBIDO', 'DATA DO PAGAMENTO', 'STATUS']],
        body: statementData,
        theme: 'grid',
        headStyles: { fillColor: [0, 23, 75], fontSize: 8 },
        styles: { fontSize: 8, cellPadding: 2.5 },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'center' },
          3: { halign: 'center' }
        },
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 3) {
            const val = data.cell.text[0];
            if (val === 'PAGO / LIQUIDADO') {
              data.cell.styles.textColor = [16, 124, 65]; // Green
              data.cell.styles.fontStyle = 'bold';
            } else if (val === 'ABONADO' || val === 'ABONADA') {
              data.cell.styles.textColor = [0, 23, 75]; // Navy
              data.cell.styles.fontStyle = 'bold';
            } else if (val === 'PENDENTE') {
              data.cell.styles.textColor = [211, 47, 47]; // Red
              data.cell.styles.fontStyle = 'bold';
            } else if (val === 'DISPENSADO') {
              data.cell.styles.textColor = [120, 144, 156]; // Grey
              data.cell.styles.fontStyle = 'italic';
            }
          }
        }
      });

      const total = contributions.reduce((acc, c) => acc + (isContributionWaived(c) ? 0 : (c.amount || 0)), 0);
      let finalY = (doc as any).lastAutoTable.finalY + 10;
      
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0);
      doc.text(`TOTAL GERAL DO PERÍODO: ${formatCurrency(total)}`, pageWidth - margin, finalY, { align: 'right' });

      // Important notes / Footer
      if (institution?.address || institution?.secretary || institution?.phone || institution?.email) {
        finalY = doc.internal.pageSize.height - 30;
        doc.setLineWidth(0.2);
        doc.setDrawColor(200);
        doc.line(margin, finalY, pageWidth - margin, finalY);
        
        doc.setFontSize(7);
        doc.setTextColor(50);
        
        // Left Column: Address and Contact
        const leftLines = [
          institution?.address || '',
          institution?.cep || institution?.city_uf ? `CEP: ${institution.cep || ''}${institution.city_uf ? ' - ' + institution.city_uf : ''}` : '',
          institution?.phone ? `Telefone: ${institution.phone}` : ''
        ].filter(Boolean);
        
        doc.setFont('helvetica', 'normal');
        let currentLeftY = finalY + 5;
        leftLines.forEach(line => {
          doc.text(line, margin, currentLeftY);
          if (line.startsWith('Telefone:') && isInstitutionPhoneWhatsapp(institution)) {
            const phoneW = doc.getTextWidth(line);
            drawPdfWhatsAppIcon(doc, margin + phoneW + 1.4, currentLeftY, 2.5);
          }
          currentLeftY += 4;
        });

        // Right Column: Secretary Hour & Email
        if (institution?.secretary || institution?.email) {
          let currentRightY = finalY + 5;
          if (institution?.secretary) {
            doc.setFont('helvetica', 'bold');
            doc.text('ATENDIMENTO SECRETARIA:', pageWidth - margin, currentRightY, { align: 'right' });
            doc.setFont('helvetica', 'normal');
            currentRightY += 4;
            
            const secLines = doc.splitTextToSize(institution.secretary.toLowerCase(), 80);
            secLines.forEach((line: string) => {
              doc.text(line, pageWidth - margin, currentRightY, { align: 'right' });
              currentRightY += 4;
            });
          }
          if (institution?.email) {
            doc.setFont('helvetica', 'normal');
            doc.text(institution.email.toLowerCase(), pageWidth - margin, currentRightY, { align: 'right' });
          }
        }
      }

      // Rodapé com data de emissão (sem horário) e numeração de páginas
      const issueDateText = new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      }).format(new Date());
      const totalPages = (doc as any).internal.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(120, 120, 120);
        doc.text(`SISTEMA ESCMIN • Extrato de Contribuição`, margin, doc.internal.pageSize.height - 8);
        doc.text(`Emissão: ${issueDateText} • Página ${i} de ${totalPages}`, pageWidth - margin, doc.internal.pageSize.height - 8, { align: 'right' });
      }

      doc.save(`Extrato_${selectedStudent.name.replace(/\s+/g, '_')}_${selectedYear}.pdf`);
    } catch (error) {
      console.error('Error generating statement:', error);
      setNotification({ type: 'error', message: 'Erro ao gerar extrato anual.' });
      setTimeout(() => setNotification(null), 5000);
    }
  };

  const clearSelection = () => {
    setSelectedStudent(null);
    setIsFormUnlocked(false);
    isNewEntryModeRef.current = false;
    setIsNewEntryMode(false);
    setContributions([]);
    setSelectedHistoryId(null);
    setSelectedHistoryIdsForReceipt([]);
    setEditingContributionId(null);
    setOriginalContributionData(null);
    setLastSavedEntry(null);
    setFormMonthText('');
    setSelectedFormMonth(0);
    setSelectedPaymentDate('');
    setFormAmount('');
    setFormObservations('');
    setFormMethod('');
    setHistorySortBy('month');
    setHistorySortDirection('asc');
    setFormRAInput('');
    setFormNameInput('');
    setNameSuggestions([]);
    setIsSuggestionsOpen(false);
    setSearchTerm('');
    setStudents([]);
    const yr = new Date().getFullYear();
    setSelectedYear(yr);
    setSelectedFormYear(yr);
    focusStudentSearchField();
  };

  const filteredStudents = students;

  return (
    <>
      <div className="lg:h-[calc(100vh-4.75rem)] h-auto flex flex-col gap-2 sm:gap-2.5 print:hidden lg:overflow-hidden">
      <PageHeader
        title="Gestão de Contribuições"
        description="Lançamento e controle de contribuições de uso interno da tesouraria."
        icon={TrendingUp}
        badge="Tesouraria"
        className="!mb-0 mb-0"
      >
        <div className="flex items-center gap-2 px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs shadow-2xs">
          <Calendar size={14} className="text-[#007b8f]" />
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Exercício:</span>
          <select
            value={selectedYear}
            title="Selecionar ano de exercício financeiro"
            onChange={(e) => {
              const yr = parseInt(e.target.value);
              setSelectedYear(yr);
              setSelectedFormYear(yr);
              setSelectedHistoryId(null);
              setSelectedHistoryIdsForReceipt([]);
              if (selectedStudent) {
                fetchContributions(selectedStudent.id, yr);
              }
            }}
            className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-0.5 text-xs font-extrabold text-slate-800 cursor-pointer focus:ring-2 focus:ring-cyan-500/20"
          >
            {availableExerciseYears.map(y => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <span className="text-[10px] text-slate-400 font-mono hidden xl:inline">01/01/{selectedYear} a 31/12/{selectedYear}</span>
        </div>
      </PageHeader>

      {/* Unit Conflict Banner */}
      <UnitConflictBanner
        moduleName="Gestão de Contribuições"
        entityNameSingular="contribuinte"
        entityNamePlural="contribuintes"
        totalRecordsAllUnits={allStudentsCacheRef.current?.length || 0}
        recordsInActiveUnit={students.length}
        selectedItemUnit={selectedStudent ? (getItemUnitId(selectedStudent) || classes.find(c => c.id === selectedStudent.class_id)?.unit_id) : undefined}
        selectedItemName={selectedStudent?.name}
      />

      <div className="flex-1 flex flex-col lg:flex-row gap-4 lg:gap-2 lg:overflow-hidden overflow-visible">
        {/* Main Workspace */}
        <div className="flex-1 bg-white rounded-2xl shadow-sm border border-slate-100 flex flex-col overflow-hidden">
          <div className="flex-1 bg-white rounded-xl shadow-md border border-slate-300 flex flex-col overflow-hidden">
              {/* 1. Header Titlebar */}
              <div className="bg-slate-800 text-white px-4 py-2.5 flex items-center justify-between shrink-0 shadow-xs">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet size={18} className="text-blue-300" />
                  <span className="font-extrabold text-sm tracking-wide">
                    Lançamento de Contribuição
                  </span>
                  {selectedStudent && (
                    <span className="text-xs bg-white/15 text-slate-100 px-2.5 py-0.5 rounded-full font-medium">
                      {formatStudentDisplayName(selectedStudent, true)} ({formatRegistrationNumber(selectedStudent.registration_number)})
                    </span>
                  )}
                  {(isNewEntryMode || (isFormUnlocked && !editingContributionId)) && (
                    <span className="text-xs bg-blue-600 text-white px-2.5 py-0.5 rounded-full font-black flex items-center gap-1 shadow-xs">
                      + Novo Lançamento
                    </span>
                  )}
                  {isFormUnlocked && editingContributionId && (
                    <span className="text-xs bg-indigo-600 text-white px-2.5 py-0.5 rounded-full font-black flex items-center gap-1 shadow-xs animate-pulse">
                      ✏️ Alterando Lançamento
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsSearchModalOpen(true)}
                    className="p-1.5 hover:bg-white/20 rounded-md transition-colors text-white cursor-pointer"
                    title="Procurar Aluno"
                  >
                    <Search size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="p-1.5 hover:bg-white/20 rounded-md transition-colors text-white cursor-pointer"
                    title="Fechar / Limpar Seleção"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              {/* 2. Banner de Campos Obrigatórios (Amarelo Eclesial) */}
              <div className="bg-amber-50/90 border-b border-amber-200/90 px-4 py-1.5 text-xs text-amber-900 flex items-center gap-2 font-medium shrink-0">
                <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                <span>Campos com marcador amarelo são obrigatórios!</span>
              </div>

              {/* 3. Área Principal Dividida em Duas Colunas (Esquerda 60% Form, Direita 40% Histórico) */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col lg:flex-row gap-6">
                {/* COLUNA ESQUERDA: Formulário de Lançamento */}
                <div className="flex-1 lg:max-w-[62%] space-y-3.5">
                  {/* Tipo de leitura */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <label className="text-xs font-semibold text-slate-700 sm:w-36 text-right shrink-0">
                      Tipo de leitura:
                    </label>
                    <select
                      value={readingType}
                      title="Selecionar modo de identificação do aluno (RA ou Nome)"
                      onChange={(e) => {
                        const val = e.target.value as 'ra' | 'name';
                        setReadingType(val);
                        setIsSuggestionsOpen(false);
                        setTimeout(() => {
                          if (val === 'ra') {
                            raInputRef.current?.focus();
                            raInputRef.current?.select();
                          } else {
                            nameInputRef.current?.focus();
                            nameInputRef.current?.select();
                          }
                        }, 50);
                      }}
                      className="flex-1 max-w-sm h-8.5 px-3 bg-white border border-slate-300 rounded-md text-xs font-medium text-slate-800 focus:outline-none focus:border-cyan-600 focus:ring-1 focus:ring-cyan-600 cursor-pointer"
                    >
                      <option value="ra">Código de Matrícula (RA)</option>
                      <option value="name">Nome do Aluno</option>
                    </select>
                  </div>

                  {/* Campo de Busca que ACOMPANHA e se AJUSTA à seleção de Tipo de Leitura */}
                  {readingType === 'ra' ? (
                    <>
                      {/* CAMPO ATIVO: Código do Aluno (RA) */}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                        <label className="text-xs font-semibold text-slate-700 sm:w-36 text-right shrink-0 flex items-center justify-end gap-1">
                          <span>Código do Aluno (RA)</span>
                          <span className="inline-block w-2.5 h-2.5 bg-amber-400 rounded-xs" title="Campo obrigatório"></span>
                          <span>:</span>
                        </label>
                        <div className="flex items-center gap-2 flex-1 max-w-sm">
                          <div className="relative flex-1">
                            <input
                              ref={raInputRef}
                              type="text"
                              value={formRAInput}
                              title="Digite o número de matrícula (RA) e pressione Enter"
                              onChange={(e) => {
                                const val = e.target.value;
                                setFormRAInput(val);
                                if (!val.trim()) {
                                  setSelectedStudent(null);
                                  setFormNameInput('');
                                  setContributions([]);
                                  setSelectedHistoryId(null);
                                  setSelectedHistoryIdsForReceipt([]);
                                  setIsFormUnlocked(false);
                                  setEditingContributionId(null);
                                  setOriginalContributionData(null);
                                  return;
                                }
                                const matched = findStudentByRACode(val);
                                if (matched) {
                                  if (!selectedStudent || selectedStudent.id !== matched.id) {
                                    setSelectedStudent(matched);
                                    setFormNameInput(matched.name || '');
                                    setLastSavedEntry(null);
                                    setSelectedHistoryId(null);
                                    setSelectedHistoryIdsForReceipt([]);
                                    setIsFormUnlocked(false);
                                    setEditingContributionId(null);
                                    setOriginalContributionData(null);
                                  }
                                } else if (selectedStudent) {
                                  setSelectedStudent(null);
                                  setFormNameInput('');
                                  setContributions([]);
                                  setSelectedHistoryId(null);
                                  setSelectedHistoryIdsForReceipt([]);
                                  setIsFormUnlocked(false);
                                  setEditingContributionId(null);
                                  setOriginalContributionData(null);
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleLookupByRA(formRAInput);
                                }
                              }}
                              placeholder="Digite o RA e tecle Enter..."
                              className="w-full h-8.5 pl-3 pr-14 bg-white border border-slate-300 rounded-md text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-cyan-600 focus:ring-1 focus:ring-cyan-600"
                            />
                            <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                              {formRAInput && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormRAInput('');
                                    setFormNameInput('');
                                    setSelectedStudent(null);
                                    setContributions([]);
                                    raInputRef.current?.focus();
                                  }}
                                  className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                                  title="Limpar RA"
                                >
                                  <X size={13} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleLookupByRA(formRAInput)}
                                className="p-1 text-slate-600 hover:text-cyan-700 hover:bg-slate-100 rounded cursor-pointer"
                                title="Buscar por RA"
                              >
                                <Search size={13} />
                              </button>
                            </div>
                          </div>

                          {/* Status do Aluno */}
                          {studentStatusIndicator ? (
                            <span className={cn(
                              "px-2.5 py-1 rounded text-[11px] font-bold border shrink-0 flex items-center gap-1",
                              studentStatusIndicator.color
                            )}>
                              <span className="w-1.5 h-1.5 rounded-full bg-current"></span>
                              {studentStatusIndicator.label}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic shrink-0">
                              Aguardando RA...
                            </span>
                          )}
                        </div>
                      </div>

                      {/* CAMPO INFORMATIVO BLOQUEADO: Aluno (preenchido automaticamente pelo RA) */}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                        <label className="text-xs font-semibold text-slate-700 sm:w-36 text-right shrink-0 flex items-center justify-end gap-1">
                          <span>Aluno</span>
                          <span className="inline-block w-2.5 h-2.5 bg-amber-400 rounded-xs" title="Campo obrigatório"></span>
                          <span>:</span>
                        </label>
                        <input
                          type="text"
                          readOnly
                          disabled
                          tabIndex={-1}
                          value={selectedStudent?.name || ''}
                          placeholder="Preenchido automaticamente pelo RA..."
                          title="Nome do aluno identificado pelo RA"
                          className="flex-1 max-w-lg h-8.5 px-3 bg-slate-100/90 border border-slate-300 rounded-md text-xs font-bold text-slate-700 select-none cursor-default"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      {/* CAMPO ATIVO: Nome do Aluno */}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                        <label className="text-xs font-semibold text-slate-700 sm:w-36 text-right shrink-0 flex items-center justify-end gap-1">
                          <span>Nome do Aluno</span>
                          <span className="inline-block w-2.5 h-2.5 bg-amber-400 rounded-xs" title="Campo obrigatório"></span>
                          <span>:</span>
                        </label>
                        <div className="flex items-center gap-2 flex-1 max-w-lg">
                          <div className="relative flex-1">
                            <input
                              ref={nameInputRef}
                              type="text"
                              value={formNameInput}
                              title="Digite o nome do aluno para pesquisar"
                              onChange={(e) => {
                                const val = e.target.value;
                                setFormNameInput(val);
                                if (!val.trim()) {
                                  setNameSuggestions([]);
                                  setIsSuggestionsOpen(false);
                                  setSelectedStudent(null);
                                  return;
                                }
                                const clean = val.trim().toLowerCase();
                                const baseStudents = allStudents.length > 0 ? allStudents : (allStudentsCacheRef.current || allActiveStudents);
                                const pool = (!selectedUnitId || selectedUnitId === 'all')
                                  ? baseStudents
                                  : baseStudents.filter(student => {
                                      const studentClass = resolveStudentClass(student);
                                      const studentUnit = getItemUnitId(student) || (studentClass ? getItemUnitId(studentClass) : 'matriz');
                                      return isItemInUnit(studentUnit, selectedUnitId, activeUnits);
                                    });
                                const matches = pool
                                  .filter(s => matchesStudentSearch(s, clean))
                                  .sort((a, b) => (isStudentActive(a) ? 0 : 1) - (isStudentActive(b) ? 0 : 1))
                                  .slice(0, 8);
                                setNameSuggestions(matches);
                                setIsSuggestionsOpen(matches.length > 0);
                                setActiveSuggestionIndex(-1);
                              }}
                              onFocus={() => {
                                if (formNameInput.trim().length >= 1 && nameSuggestions.length > 0) {
                                  setIsSuggestionsOpen(true);
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'ArrowDown') {
                                  e.preventDefault();
                                  if (nameSuggestions.length > 0) {
                                    setIsSuggestionsOpen(true);
                                    setActiveSuggestionIndex(prev => (prev + 1) % nameSuggestions.length);
                                  }
                                } else if (e.key === 'ArrowUp') {
                                  e.preventDefault();
                                  if (nameSuggestions.length > 0) {
                                    setIsSuggestionsOpen(true);
                                    setActiveSuggestionIndex(prev => (prev - 1 + nameSuggestions.length) % nameSuggestions.length);
                                  }
                                } else if (e.key === 'Enter') {
                                  e.preventDefault();
                                  if (isSuggestionsOpen && activeSuggestionIndex >= 0 && nameSuggestions[activeSuggestionIndex]) {
                                    handleSelectStudentForForm(nameSuggestions[activeSuggestionIndex]);
                                  } else if (nameSuggestions.length === 1) {
                                    handleSelectStudentForForm(nameSuggestions[0]);
                                  } else if (nameSuggestions.length > 1) {
                                    handleSelectStudentForForm(nameSuggestions[0]);
                                  } else {
                                    handleLookupByName(formNameInput);
                                  }
                                } else if (e.key === 'Escape') {
                                  setIsSuggestionsOpen(false);
                                }
                              }}
                              placeholder="Digite o Nome do Aluno..."
                              className="w-full h-8.5 pl-3 pr-14 bg-white border border-slate-300 rounded-md text-xs font-bold text-slate-900 focus:outline-none focus:border-cyan-600 focus:ring-1 focus:ring-cyan-600"
                            />

                            {/* Dropdown de sugestões instantâneas */}
                            {isSuggestionsOpen && nameSuggestions.length > 0 && (
                              <div className="absolute left-0 top-full mt-1 w-full bg-white border border-slate-300 rounded-lg shadow-xl z-50 overflow-hidden divide-y divide-slate-100 max-h-60 overflow-y-auto">
                                {nameSuggestions.map((s, idx) => {
                                  const sClass = resolveStudentClass(s);
                                  const isHighlighted = idx === activeSuggestionIndex;
                                  return (
                                    <div
                                      key={s.id}
                                      onMouseDown={() => {
                                        handleSelectStudentForForm(s);
                                      }}
                                      className={cn(
                                        "p-2.5 cursor-pointer flex items-center justify-between text-xs transition-colors",
                                        isHighlighted ? "bg-cyan-100 text-cyan-950 font-bold" : "hover:bg-cyan-50 text-slate-800"
                                      )}
                                    >
                                      <div className="min-w-0 pr-2">
                                        <p className="font-bold truncate flex items-center gap-1.5">
                                          <span>{s.name}</span>
                                          {!isStudentActive(s) && (
                                            <span className="text-[9px] font-black text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded uppercase shrink-0">
                                              {getInactiveStudentTag(s) || 'INATIVO'}
                                            </span>
                                          )}
                                        </p>
                                        <p className="text-[10px] text-slate-500 font-mono">
                                          RA: {formatRegistrationNumber(s.registration_number, '---')} {sClass ? `• ${sClass.name}` : ''}
                                        </p>
                                      </div>
                                      <span className="text-[9.5px] font-bold text-cyan-700 bg-cyan-50 px-2 py-0.5 rounded border border-cyan-200 shrink-0">
                                        Selecionar
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                              {formNameInput && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormNameInput('');
                                    setFormRAInput('');
                                    setNameSuggestions([]);
                                    setIsSuggestionsOpen(false);
                                    setSelectedStudent(null);
                                    nameInputRef.current?.focus();
                                  }}
                                  className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                                  title="Limpar Nome"
                                >
                                  <X size={13} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleLookupByName(formNameInput)}
                                className="p-1 text-slate-600 hover:text-cyan-700 hover:bg-slate-100 rounded cursor-pointer"
                                title="Buscar Aluno"
                              >
                                <Search size={14} />
                              </button>
                            </div>
                          </div>

                          {/* Status do Aluno */}
                          {studentStatusIndicator ? (
                            <span className={cn(
                              "px-2.5 py-1 rounded text-[11px] font-bold border shrink-0 flex items-center gap-1",
                              studentStatusIndicator.color
                            )}>
                              <span className="w-1.5 h-1.5 rounded-full bg-current"></span>
                              {studentStatusIndicator.label}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic shrink-0">
                              Aguardando Nome...
                            </span>
                          )}
                        </div>
                      </div>

                      {/* CAMPO INFORMATIVO BLOQUEADO: Código de Matrícula (RA) */}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                        <label className="text-xs font-semibold text-slate-700 sm:w-36 text-right shrink-0">
                          Código do Aluno (RA):
                        </label>
                        <input
                          type="text"
                          readOnly
                          disabled
                          tabIndex={-1}
                          value={formatRegistrationNumber(selectedStudent?.registration_number, '')}
                          placeholder="Preenchido automaticamente pelo Nome..."
                          title="Código de matrícula (RA) do aluno selecionado"
                          className="flex-1 max-w-sm h-8.5 px-3 bg-slate-100/90 border border-slate-300 rounded-md text-xs font-mono font-bold text-slate-700 select-none cursor-default"
                        />
                      </div>
                    </>
                  )}

                  {/* Turma / Polo (Apenas Informativo) */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <label className="text-xs font-semibold text-slate-700 sm:w-36 text-right shrink-0">
                      Turma / Polo:
                    </label>
                    <input
                      type="text"
                      readOnly
                      disabled
                      tabIndex={-1}
                      value={
                        selectedStudent
                          ? `${selectedStudentClass ? (selectedStudentClass.code ? `${selectedStudentClass.code} - ${selectedStudentClass.name}` : selectedStudentClass.name) : ((selectedStudent as any).course || 'Sem Turma Registrada')}`
                          : 'Aguardando seleção do aluno...'
                      }
                      title="Turma ou polo vinculado ao aluno"
                      className="flex-1 max-w-lg h-8.5 px-3 bg-slate-100/90 border border-slate-300 rounded-md text-xs font-bold text-slate-600 select-none cursor-default"
                    />
                  </div>

                  {/* Mês referente (somente 01 a 12) & Ano referente */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <label className="text-xs font-semibold text-slate-700 sm:w-36 text-right shrink-0 flex items-center justify-end gap-1">
                      <span>Mês referente</span>
                      <span className="inline-block w-2.5 h-2.5 bg-amber-400 rounded-xs" title="Campo obrigatório"></span>
                      <span>:</span>
                    </label>
                    <div className="flex items-center gap-3 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <input
                          ref={monthInputRef}
                          type="text"
                          maxLength={2}
                          disabled={!selectedStudent || !isFormUnlocked}
                          value={formMonthText}
                          placeholder="01"
                          title="Digite o número do mês de referência (01 a 12)"
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, '').slice(0, 2);
                            setFormMonthText(val);
                            const num = parseInt(val, 10);
                            if (!isNaN(num) && num >= 1 && num <= 12) {
                              setSelectedFormMonth(num);
                            }
                          }}
                          onBlur={() => {
                            if (!formMonthText) {
                              setSelectedFormMonth(0);
                              return;
                            }
                            const num = parseInt(formMonthText, 10);
                            if (!isNaN(num) && num >= 1 && num <= 12) {
                              setSelectedFormMonth(num);
                              setFormMonthText(String(num).padStart(2, '0'));
                            } else {
                              setFormMonthText('');
                              setSelectedFormMonth(0);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              e.stopPropagation();
                              if (!isFormUnlocked) return;
                              const num = parseInt(formMonthText, 10);
                              if (formMonthText.trim() !== '' && !isNaN(num) && num >= 0 && num <= 12) {
                                setSelectedFormMonth(num);
                                setFormMonthText(String(num).padStart(2, '0'));
                                if ((!formAmount || (!editingContributionId && !isAmountManuallyEdited && formMethod !== 'Abono')) && selectedStudent) {
                                  const fee = resolveStudentFeeForPeriod(selectedStudent, selectedFormYear, num);
                                  if (fee > 0) {
                                    setFormAmount(fee.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
                                  }
                                }
                                focusField(yearInputRef.current);
                              } else {
                                setNotification({ type: 'error', message: 'Digite um mês válido entre 01 e 12 (ou 00 para matrícula).' });
                              }
                            }
                          }}
                          className="w-16 h-8.5 px-2 text-center bg-white border border-slate-300 rounded-md text-xs font-mono font-black text-slate-900 focus:outline-none focus:border-cyan-600 focus:ring-1 focus:ring-cyan-600 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                        />
                        <span className="text-[11px] font-bold text-cyan-800 bg-cyan-50 border border-cyan-200/80 px-2 py-1 rounded-md min-w-[75px] text-center">
                          {formMonthText && parseInt(formMonthText, 10) >= 1 && parseInt(formMonthText, 10) <= 12
                            ? MONTHS[parseInt(formMonthText, 10) - 1]
                            : formMonthText === '00'
                              ? 'Matrícula'
                              : '---'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                          <span>Ano referente</span>
                          <span className="inline-block w-2.5 h-2.5 bg-amber-400 rounded-xs" title="Campo obrigatório"></span>
                          <span>:</span>
                        </label>
                        <input
                          ref={yearInputRef}
                          type="number"
                          disabled={!selectedStudent || !isFormUnlocked}
                          value={selectedFormYear}
                          title="Informe o ano referente à contribuição"
                          onChange={(e) => setSelectedFormYear(parseInt(e.target.value) || selectedYear)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              e.stopPropagation();
                              if (!isFormUnlocked) return;
                              focusField(dateInputRef.current);
                            }
                          }}
                          className="w-20 h-8.5 px-2.5 text-center bg-white border border-slate-300 rounded-md text-xs font-mono font-bold text-slate-800 focus:outline-none focus:border-cyan-600 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Data do Pagamento */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <label className="text-xs font-semibold text-slate-700 sm:w-36 text-right shrink-0 flex items-center justify-end gap-1">
                      <span>Data do Pagamento</span>
                      <span className="inline-block w-2.5 h-2.5 bg-amber-400 rounded-xs" title="Campo obrigatório"></span>
                      <span>:</span>
                    </label>
                    <div className="flex items-center gap-2 flex-wrap">
                      <input
                        ref={dateInputRef}
                        type="date"
                        min={DATE_INPUT_MIN}
                        max={DATE_INPUT_MAX}
                        disabled={!selectedStudent || !isFormUnlocked}
                        value={selectedPaymentDate}
                        title="Selecione a data em que o pagamento foi realizado"
                        onChange={(e) => setSelectedPaymentDate(sanitizeDateInput(e.target.value, selectedPaymentDate))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            e.stopPropagation();
                            if (!isFormUnlocked) return;
                            if (amountInputRef.current && !amountInputRef.current.disabled) {
                              focusField(amountInputRef.current, true);
                            } else {
                              focusField(methodSelectRef.current);
                            }
                          }
                        }}
                        className={cn(
                          "h-8.5 px-3 bg-white border rounded-md text-xs font-bold text-slate-800 w-44 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed",
                          selectedPaymentDate && !isValidDateString(selectedPaymentDate)
                            ? "border-rose-500 bg-rose-50/40 text-rose-800 focus:border-rose-600"
                            : "border-slate-300 focus:border-cyan-600"
                        )}
                      />
                      {selectedPaymentDate && !isValidDateString(selectedPaymentDate) && (
                        <span className="text-[11px] font-bold text-rose-600">
                          Data inválida (ano 1900–2100)
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Valor & Quadro de Informações */}
                  <div className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
                    <label className="text-xs font-semibold text-slate-700 sm:w-36 text-right shrink-0 pt-2 flex items-center justify-end gap-1">
                      <span>Valor</span>
                      <span className="inline-block w-2.5 h-2.5 bg-amber-400 rounded-xs" title="Campo obrigatório"></span>
                      <span>:</span>
                    </label>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-start gap-3 flex-1 max-w-lg">
                      <div className="flex flex-col gap-1 w-44 shrink-0">
                        {/* Container do input com addon R$ separado sem risco de sobreposição */}
                        <div className={cn(
                          "flex h-8.5 rounded-md border overflow-hidden transition-all",
                          formMethod === 'Abono'
                            ? "bg-amber-50/70 border-amber-300"
                            : "bg-white border-slate-300 focus-within:border-cyan-600 focus-within:ring-1 focus-within:ring-cyan-600"
                        )}>
                          <span className={cn(
                            "inline-flex items-center justify-center px-2.5 text-xs font-bold border-r select-none shrink-0",
                            formMethod === 'Abono'
                              ? "bg-amber-100 text-amber-800 border-amber-300"
                              : "bg-slate-100 text-slate-600 border-slate-300"
                          )}>
                            R$
                          </span>
                          <input
                            ref={amountInputRef}
                            type="text"
                            disabled={!selectedStudent || !isFormUnlocked || formMethod === 'Abono'}
                            value={formAmount}
                            placeholder="0,00"
                            onChange={(e) => {
                              const val = e.target.value.replace(/[^\d.,]/g, '');
                              setIsAmountManuallyEdited(true);
                              setFormAmount(val);
                            }}
                            onBlur={handleAmountBlur}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                e.stopPropagation();
                                if (!isFormUnlocked) return;
                                handleAmountBlur();
                                focusField(methodSelectRef.current);
                              }
                            }}
                            className={cn(
                              "flex-1 h-full px-2.5 bg-transparent text-xs font-mono font-black focus:outline-none min-w-0",
                              formMethod === 'Abono'
                                ? "text-amber-900/70 line-through cursor-not-allowed"
                                : "text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                            )}
                            title={formMethod === 'Abono' ? "Valor preservado, mas desconsiderado no lançamento devido à opção Abono selecionada." : "Informar o valor em reais (R$) da contribuição"}
                          />
                        </div>
                        {formMethod === 'Abono' && (
                          <span className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded leading-tight text-center">
                            Abonado (R$ 0,00) • Desconsiderado
                          </span>
                        )}
                      </div>

                      {/* Quadro de Informações (Gray Callout Box) */}
                      <div className="flex-1 bg-slate-100/90 border border-slate-300/80 rounded-md p-2.5 text-[11px] text-slate-700">
                        <p className="font-bold text-slate-900 mb-0.5">Informações</p>
                        {selectedStudent && latestContributionInfo ? (
                          <p className="leading-relaxed">
                            O último lançamento é referente ao mês <strong>{formatContributionMonth(latestContributionInfo.reference_month)}/{latestContributionInfo.reference_year}</strong>, no valor de <strong>{formatCurrency(latestContributionInfo.amount)}</strong>. Lançamento realizado no dia <strong>{safeFormat(latestContributionInfo.payment_date, 'dd/MM/yyyy')}</strong>.
                          </p>
                        ) : !selectedStudent && lastSavedEntry ? (
                          <p className="leading-relaxed text-emerald-900">
                            Último lançamento salvo: <strong>{lastSavedEntry.student.name}</strong> (RA <strong>{formatRegistrationNumber(lastSavedEntry.student.registration_number)}</strong>) — <strong>{formatContributionMonth(lastSavedEntry.reference_month)}/{lastSavedEntry.reference_year}</strong>, valor <strong>{isContributionWaived(lastSavedEntry) ? 'R$ 0,00 (Abono)' : formatCurrency(lastSavedEntry.amount)}</strong> em <strong>{safeFormat(lastSavedEntry.payment_date, 'dd/MM/yyyy')}</strong>.
                          </p>
                        ) : (
                          <p className="text-slate-500 italic">
                            {selectedStudent
                              ? 'Nenhum lançamento anterior registrado para este aluno no exercício.'
                              : 'Aguardando identificação do aluno para exibir histórico e informações.'}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Forma de Recebimento */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <label className="text-xs font-semibold text-slate-700 sm:w-36 text-right shrink-0 flex items-center justify-end gap-1">
                      <span>Forma de recebimento</span>
                      <span className="inline-block w-2.5 h-2.5 bg-amber-400 rounded-xs" title="Campo obrigatório"></span>
                      <span>:</span>
                    </label>
                    <select
                      ref={methodSelectRef}
                      disabled={!selectedStudent || !isFormUnlocked}
                      value={formMethod}
                      required
                      title="Selecione a forma de recebimento"
                      onChange={(e) => {
                        const val = e.target.value as any;
                        setFormMethod(val);
                      }}
                      onKeyDown={(e) => {
                        if (!isFormUnlocked) return;
                        const shortcutMap: Record<string, 'Dinheiro' | 'PIX' | 'Cartão de Débito' | 'Cartão de Crédito' | 'Abono'> = {
                          '1': 'Dinheiro',
                          '2': 'PIX',
                          '3': 'Cartão de Débito',
                          '4': 'Cartão de Crédito',
                          '5': 'Abono'
                        };
                        if (shortcutMap[e.key]) {
                          e.preventDefault();
                          e.stopPropagation();
                          setFormMethod(shortcutMap[e.key]);
                          return;
                        }
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!formMethod) {
                            setNotification({ type: 'error', message: 'Selecione a forma de recebimento.' });
                            return;
                          }
                          focusField(obsInputRef.current, true);
                        }
                      }}
                      className={cn(
                        "flex-1 max-w-sm h-8.5 px-3 bg-white border rounded-md text-xs font-bold focus:outline-none disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors",
                        isFormUnlocked && !formMethod
                          ? "border-amber-400 bg-amber-50/40 text-slate-500 focus:border-amber-500 focus:ring-1 focus:ring-amber-400"
                          : "border-slate-300 text-slate-800 focus:border-cyan-600 focus:ring-1 focus:ring-cyan-600"
                      )}
                    >
                      <option value="">Selecione a forma de recebimento...</option>
                      <option value="Dinheiro">Dinheiro</option>
                      <option value="PIX">PIX</option>
                      <option value="Cartão de Débito">Cartão de Débito</option>
                      <option value="Cartão de Crédito">Cartão de Crédito</option>
                      <option value="Abono">Abono (Isenção Administrativa)</option>
                    </select>
                  </div>

                  {/* Observações */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <label className="text-xs font-semibold text-slate-700 sm:w-36 text-right shrink-0">
                      Observações:
                    </label>
                    <input
                      ref={obsInputRef}
                      type="text"
                      disabled={!selectedStudent || !isFormUnlocked}
                      value={formObservations}
                      title="Digite observações opcionais sobre o pagamento"
                      onChange={(e) => setFormObservations(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!isFormUnlocked) return;
                          focusField(saveButtonRef.current);
                        }
                      }}
                      placeholder="Descrição ou observação adicional (opcional)"
                      className="flex-1 max-w-lg h-8.5 px-3 bg-white border border-slate-300 rounded-md text-xs text-slate-800 focus:outline-none focus:border-cyan-600 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                {/* COLUNA DIREITA: Tabela de Histórico (Ledger) */}
                <div className="flex-1 lg:max-w-[38%] flex flex-col bg-slate-50/50 border border-slate-300 rounded-md overflow-hidden min-h-[300px]">
                  <div className="bg-slate-100 border-b border-slate-300 px-3 py-1.5 flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-bold text-slate-800">Histórico</span>
                      {selectedHistoryIdsForReceipt.length > 0 && (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">
                          <span>{selectedHistoryIdsForReceipt.length} selecionado(s)</span>
                          <button
                            type="button"
                            onClick={() => setSelectedHistoryIdsForReceipt([])}
                            className="text-blue-700 hover:text-blue-950 underline cursor-pointer"
                            title="Limpar seleção de períodos para recibo"
                          >
                            Limpar
                          </button>
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-bold text-slate-500 shrink-0">
                      {selectedStudent
                        ? `${sortedContributions.length} registro(s)`
                        : lastSavedEntry
                          ? 'Último lançamento'
                          : '0 registro(s)'}
                    </span>
                  </div>

                  <div className="flex-1 overflow-auto min-w-0">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-200/80 text-slate-700 text-[10px] font-bold uppercase sticky top-0 border-b border-slate-300 select-none z-10">
                        <tr>
                          <th className="py-2 px-2 text-center w-8" title="Selecionar períodos para emitir um recibo conjunto">
                            <input
                              type="checkbox"
                              checked={
                                sortedContributions.length > 0 &&
                                sortedContributions.every(c => selectedHistoryIdsForReceipt.includes(c.id))
                              }
                              disabled={!selectedStudent || sortedContributions.length === 0}
                              onChange={() => toggleAllHistoryReceiptSelection(sortedContributions)}
                              aria-label="Selecionar todos os períodos para recibo"
                              className="w-3.5 h-3.5 cursor-pointer align-middle"
                            />
                          </th>
                          <th
                            onClick={() => handleToggleSort('month')}
                            className="py-2 px-2 cursor-pointer hover:bg-slate-300/70 transition-colors"
                            title="Clique para ordenar por Mês de Referência"
                          >
                            <div className="flex items-center gap-1">
                              <span>Mês/ano</span>
                              {historySortBy === 'month' && (
                                <span className="text-cyan-700 font-extrabold">{historySortDirection === 'asc' ? '▲' : '▼'}</span>
                              )}
                            </div>
                          </th>
                          <th
                            onClick={() => handleToggleSort('amount')}
                            className="py-2 px-2 cursor-pointer hover:bg-slate-300/70 transition-colors"
                            title="Clique para ordenar por Valor"
                          >
                            <div className="flex items-center gap-1">
                              <span>Valor</span>
                              {historySortBy === 'amount' && (
                                <span className="text-cyan-700 font-extrabold">{historySortDirection === 'asc' ? '▲' : '▼'}</span>
                              )}
                            </div>
                          </th>
                          <th
                            onClick={() => handleToggleSort('date')}
                            className="py-2 px-2 cursor-pointer hover:bg-slate-300/70 transition-colors"
                            title="Clique para ordenar por Data de Pagamento"
                          >
                            <div className="flex items-center gap-1">
                              <span>Data</span>
                              {historySortBy === 'date' && (
                                <span className="text-cyan-700 font-extrabold">{historySortDirection === 'asc' ? '▲' : '▼'}</span>
                              )}
                            </div>
                          </th>
                          <th
                            onClick={() => handleToggleSort('method')}
                            className="py-2 px-2 cursor-pointer hover:bg-slate-300/70 transition-colors"
                            title="Clique para ordenar por Forma de Recebimento"
                          >
                            <div className="flex items-center gap-1">
                              <span>Recebimento</span>
                              {historySortBy === 'method' && (
                                <span className="text-cyan-700 font-extrabold">{historySortDirection === 'asc' ? '▲' : '▼'}</span>
                              )}
                            </div>
                          </th>
                          <th className="py-2 px-2 text-center">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {!selectedStudent ? (
                          lastSavedEntry ? (
                            (() => {
                              const isWaivedLast = isContributionWaived(lastSavedEntry);
                              return (
                                <tr className="bg-emerald-50/70 text-slate-800 border-l-4 border-l-emerald-500">
                                  <td className="py-2 px-2 text-center">
                                    <CheckCircle2 size={14} className="text-emerald-600 mx-auto" />
                                  </td>
                                  <td className="py-2 px-2">
                                    <div className="font-bold text-slate-900 leading-tight">
                                      {formatContributionMonth(lastSavedEntry.reference_month)}/{lastSavedEntry.reference_year}
                                    </div>
                                    <div className="text-[10px] text-slate-600 truncate max-w-[140px]" title={`${lastSavedEntry.student.name} (${formatRegistrationNumber(lastSavedEntry.student.registration_number)})`}>
                                      {formatRegistrationNumber(lastSavedEntry.student.registration_number)} • {lastSavedEntry.student.name}
                                    </div>
                                  </td>
                                  <td className="py-2 px-2 font-mono font-bold text-emerald-700">
                                    {isWaivedLast ? 'R$ 0,00' : formatCurrency(lastSavedEntry.amount)}
                                  </td>
                                  <td className="py-2 px-2 text-slate-600 font-mono text-[11px]">
                                    {safeFormat(lastSavedEntry.payment_date, 'dd/MM/yyyy')}
                                  </td>
                                  <td className="py-2 px-2">
                                    <span className={cn(
                                      "px-1.5 py-0.5 rounded text-[9.5px] font-bold border",
                                      isWaivedLast
                                        ? "bg-amber-50 text-amber-800 border-amber-200"
                                        : "bg-emerald-100/80 text-emerald-800 border-emerald-200"
                                    )}>
                                      {isWaivedLast ? 'Abono' : (lastSavedEntry.payment_method || '---')}
                                    </span>
                                  </td>
                                  <td className="py-2 px-2 text-center">
                                    <button
                                      type="button"
                                      onClick={() => generateReceipt(lastSavedEntry, 'print')}
                                      className="p-1 hover:bg-emerald-200/70 rounded text-emerald-700 cursor-pointer"
                                      title="Imprimir Recibo do último lançamento"
                                    >
                                      <Printer size={13} />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })()
                          ) : (
                            <tr>
                              <td colSpan={6} className="py-12 px-4 text-center">
                                <div className="flex flex-col items-center justify-center gap-1.5 text-slate-400">
                                  <UserIcon size={26} className="text-slate-300" />
                                  <span className="font-semibold text-slate-600 text-xs">Nenhum aluno identificado</span>
                                  <span className="text-[11px] text-slate-400 max-w-xs">
                                    Informe a matrícula (RA) ou busque pelo nome para carregar o histórico de contribuições.
                                  </span>
                                </div>
                              </td>
                            </tr>
                          )
                        ) : sortedContributions.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-xs text-slate-400 italic">
                              Nenhum lançamento registrado para {selectedStudent.name} em {selectedYear}.
                            </td>
                          </tr>
                        ) : (
                          sortedContributions.map((c) => {
                            const isSelected = selectedHistoryId === c.id;
                            const isCheckedForReceipt = selectedHistoryIdsForReceipt.includes(c.id);
                            const isEditing = isFormUnlocked && editingContributionId === c.id;
                            const isWaived = isContributionWaived(c);
                            return (
                              <tr
                                key={c.id}
                                onClick={() => handleSelectHistoryItem(c)}
                                className={cn(
                                  "cursor-pointer transition-colors",
                                  isEditing
                                    ? "bg-amber-100/70 text-amber-950 font-bold border-l-4 border-l-amber-500"
                                    : isCheckedForReceipt
                                      ? "bg-blue-50/75 text-slate-900 font-semibold"
                                      : isSelected
                                        ? "bg-cyan-50 text-cyan-900 font-semibold"
                                        : "hover:bg-slate-50 text-slate-700"
                                )}
                                title={isFormUnlocked ? "Clique para carregar e editar este lançamento no formulário" : "Clique para visualizar os detalhes ou marque a caixa ao lado para incluir no recibo"}
                              >
                                <td className="py-2 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="checkbox"
                                    checked={isCheckedForReceipt}
                                    onChange={() => toggleHistoryReceiptSelection(c.id)}
                                    aria-label={`Selecionar ${formatContributionMonth(c.reference_month)}/${c.reference_year} para recibo`}
                                    className="w-3.5 h-3.5 cursor-pointer align-middle"
                                  />
                                </td>
                                <td className="py-2 px-2 font-bold">
                                  <div className="flex items-center gap-1.5">
                                    <span>{formatContributionMonth(c.reference_month)}/{c.reference_year}</span>
                                    {isEditing && (
                                      <span className="text-[9px] bg-amber-400 text-amber-950 font-black px-1.5 py-0.2 rounded uppercase">
                                        Editando
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2 px-2 font-mono font-bold text-blue-700">
                                  {isWaived ? 'R$ 0,00' : formatCurrency(c.amount)}
                                </td>
                                <td className="py-2 px-2 text-slate-600 font-mono text-[11px]">
                                  {safeFormat(c.payment_date, 'dd/MM/yyyy')}
                                </td>
                                <td className="py-2 px-2">
                                  <span className={cn(
                                    "px-1.5 py-0.5 rounded text-[9.5px] font-bold border",
                                    isWaived
                                      ? "bg-amber-50 text-amber-800 border-amber-200"
                                      : "bg-slate-100 text-slate-700 border-slate-200"
                                  )}>
                                    {isWaived ? 'Abono' : (c.pix_id ? 'PIX' : (c.payment_method || 'Dinheiro'))}
                                  </span>
                                </td>
                                <td className="py-2 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    onClick={() => generateReceipt(c, 'print')}
                                    className="p-1 hover:bg-slate-200 rounded text-slate-600 hover:text-cyan-700 cursor-pointer"
                                    title="Imprimir Recibo deste período"
                                  >
                                    <Printer size={13} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="bg-slate-100 border-t border-slate-300 px-3 py-2 flex items-center justify-between text-xs font-bold text-slate-800 shrink-0">
                    <span>{selectedStudent ? 'Total Quitado:' : lastSavedEntry ? 'Valor do Último:' : 'Total Quitado:'}</span>
                    <span className="font-mono text-cyan-800 text-sm">
                      {formatCurrency(
                        selectedStudent
                          ? sortedContributions.reduce((acc, c) => acc + (c.amount || 0), 0)
                          : lastSavedEntry
                            ? (isContributionWaived(lastSavedEntry) ? 0 : (lastSavedEntry.amount || 0))
                            : 0
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4. Barra Inferior de Ações Padronizada */}
              <div className="bg-slate-100/90 border-t border-slate-300 px-4 py-2.5 flex items-center justify-center sm:justify-start gap-2 flex-wrap shrink-0">
                {/* + Novo */}
                <button
                  type="button"
                  ref={newButtonRef}
                  title="Iniciar novo lançamento de contribuição"
                  onClick={handleNewEntry}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleNewEntry();
                    }
                  }}
                  className={cn("h-9 px-4 rounded-lg text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5", SYS_BTN.new)}
                >
                  <Plus size={15} />
                  <span>Novo</span>
                </button>

                {/* Procurar */}
                <button
                  type="button"
                  title="Abrir janela de busca de alunos"
                  onClick={() => setIsSearchModalOpen(true)}
                  className={cn("h-9 px-4 rounded-lg text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5", SYS_BTN.search)}
                >
                  <Search size={15} />
                  <span>Procurar</span>
                </button>

                {/* Recibo */}
                <button
                  type="button"
                  onClick={handlePrintReceipt}
                  disabled={!selectedStudent || contributions.length === 0}
                  className={cn("h-9 px-4 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5", SYS_BTN.doc)}
                  title={
                    selectedHistoryIdsForReceipt.length > 0
                      ? `Emitir recibo dos ${selectedHistoryIdsForReceipt.length} período(s) selecionado(s)`
                      : 'Emitir Recibo (selecione os períodos desejados no Histórico)'
                  }
                >
                  <Printer size={15} />
                  <span>
                    {selectedHistoryIdsForReceipt.length > 0
                      ? `Recibo (${selectedHistoryIdsForReceipt.length})`
                      : 'Recibo'}
                  </span>
                </button>

                {/* Extrato */}
                <button
                  type="button"
                  onClick={() => setIsPrintingStatement(true)}
                  disabled={!selectedStudent}
                  className={cn("h-9 px-4 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5", SYS_BTN.doc)}
                  title="Visualizar, imprimir ou baixar Extrato Anual"
                >
                  <FileText size={15} />
                  <span>Extrato</span>
                </button>

                {/* Excluir */}
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  disabled={!selectedHistoryId}
                  className={cn("h-9 px-4 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5", SYS_BTN.delete)}
                  title="Excluir Lançamento Selecionado"
                >
                  <Trash2 size={15} />
                  <span>Excluir</span>
                </button>

                {/* Salvar */}
                <button
                  type="button"
                  ref={saveButtonRef}
                  title={editingContributionId ? 'Salvar alteração no lançamento' : 'Salvar novo lançamento de contribuição'}
                  onClick={handleSaveForm}
                  disabled={!selectedStudent || !isFormUnlocked || isSavingManual}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveForm();
                    }
                  }}
                  className={cn("h-9 px-5 rounded-lg text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5", SYS_BTN.save)}
                >
                  {isSavingManual ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Save size={15} />
                  )}
                  <span>{isFormUnlocked && editingContributionId ? 'Salvar Alteração' : 'Salvar'}</span>
                </button>

                {/* Alterar / Desfazer */}
                {!isFormUnlocked ? (
                  <button
                    type="button"
                    onClick={handleEnableEdit}
                    disabled={!selectedStudent}
                    className={cn("h-9 px-4 rounded-lg text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5", SYS_BTN.edit)}
                    title="Habilitar edição ou lançamento para o aluno selecionado"
                  >
                    <Pencil size={15} />
                    <span>Alterar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleResetForm}
                    disabled={!selectedStudent}
                    className={cn("h-9 px-4 rounded-lg text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5", SYS_BTN.cancel)}
                    title="Cancelar edição e voltar ao modo de consulta"
                  >
                    <RotateCcw size={15} />
                    <span>Desfazer</span>
                  </button>
                )}
              </div>
            </div>
        </div>

        {/* Modais de Confirmação Customizados */}
        {((deleteConfirmationFor && canDelete) || unlinkConfirmationFor) && (
          <div className="fixed inset-0 z-[210] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white w-full max-w-sm rounded-2xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200 p-8 space-y-6">
              <div className={cn(
                "w-16 h-16 rounded-2xl flex items-center justify-center mx-auto shadow-lg",
                deleteConfirmationFor ? "bg-red-50 text-red-600" : "bg-blue-50 text-blue-600"
              )}>
                {deleteConfirmationFor ? <Trash2 size={32} /> : <Link2Off size={32} />}
              </div>
              
              <div className="text-center space-y-2">
                <h3 className="text-xl font-black text-[#131b2e]">
                  {deleteConfirmationFor ? 'Excluir Lançamento?' : 'Tornar Manual?'}
                </h3>
                <p className="text-sm text-slate-500 font-medium leading-relaxed">
                  {deleteConfirmationFor 
                    ? `Deseja realmente excluir permanentemente o registro de ${formatCurrency(deleteConfirmationFor.amount)} referente a ${formatContributionMonth(deleteConfirmationFor.reference_month)}?`
                    : 'Isso removerá o vínculo com o Pix, tornando este recebimento um registro independente na ficha do aluno.'}
                </p>
              </div>

              {deleteConfirmationFor && (
                <div className="space-y-2">
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">
                    Chave de Segurança (PIN)
                  </label>
                  <PinInput
                    value={enteredPin}
                    onChange={(val) => {
                      setEnteredPin(val);
                      setPinError('');
                    }}
                    error={pinError}
                    onEnter={handleDeleteContribution}
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <button 
                  title="Cancelar operação"
                  onClick={() => { 
                    setDeleteConfirmationFor(null); 
                    setUnlinkConfirmationFor(null); 
                    setEnteredPin(''); 
                    setPinError(''); 
                  }}
                  className="py-4 bg-slate-50 text-slate-600 rounded-2xl font-black uppercase text-[10px] tracking-widest hover:bg-slate-100 transition-all"
                >
                  Cancelar
                </button>
                <button 
                  title={deleteConfirmationFor ? 'Confirmar exclusão definitiva do lançamento' : 'Confirmar desvinculação do Pix'}
                  onClick={deleteConfirmationFor ? handleDeleteContribution : handleUnlinkPix}
                  className={cn(
                    "py-4 text-white rounded-2xl font-black uppercase text-[10px] tracking-widest shadow-lg transition-all active:scale-95",
                    deleteConfirmationFor ? "bg-red-600 hover:bg-red-700 shadow-red-200" : "bg-blue-600 hover:bg-blue-700 shadow-blue-200"
                  )}
                >
                  {deleteConfirmationFor ? 'Confirmar Exclusão' : 'Confirmar'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Notificações flutuantes não-bloqueantes (Toast discreto) */}
        {notification && (
          <div className="fixed top-5 right-5 z-[9999] max-w-sm w-full animate-in slide-in-from-top-2 duration-150 pointer-events-auto">
            <div className={cn(
              "p-3.5 rounded-xl shadow-2xl flex items-center justify-between gap-3 border border-white/20 text-white",
              notification.type === 'success' ? "bg-emerald-600" : 
              notification.type === 'error' ? "bg-rose-600" : "bg-blue-600"
            )}>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
                  {notification.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold leading-snug">{notification.message}</p>
                </div>
              </div>
              <button 
                type="button"
                title="Fechar notificação"
                onClick={() => setNotification(null)} 
                className="p-1 hover:bg-white/20 rounded-md text-white/80 hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal de Registro Manual */}
      {manualMonths.length > 0 && (
        <div className="fixed inset-0 bg-[#00174b]/40 backdrop-blur-sm z-[200] flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-100 overflow-hidden animate-in fade-in zoom-in duration-200 flex flex-col my-auto max-h-[95vh]">
            <div className="p-4 sm:p-5 bg-slate-50 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-200 shrink-0">
                  <Plus size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-black text-[#00174b] leading-tight">Registrar Contribuição</h3>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">Lançamento na Ficha do Aluno • {selectedYear}</p>
                </div>
              </div>
              <button 
                onClick={() => setManualMonths([])}
                className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                title="Fechar"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              {/* Seleção de Meses - 6 colunas para caber em 2 linhas compactas */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Selecione os Períodos / Meses</label>
                  {manualMonths.length > 0 && (
                    <button 
                      onClick={() => setManualMonths([])}
                      title="Limpar seleção de meses"
                      className="text-[10px] font-black text-red-500 uppercase hover:underline"
                    >
                      Limpar Tudo
                    </button>
                  )}
                </div>

                {/* Opção Taxa de Matrícula (Período 0) */}
                <button
                  type="button"
                  title="Selecionar ou desmarcar taxa de matrícula"
                  onClick={() => toggleManualMonth(0)}
                  className={cn(
                    "w-full py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all border flex items-center justify-between shadow-sm",
                    manualMonths.includes(0)
                      ? "bg-emerald-600 border-emerald-600 text-white shadow-emerald-500/20"
                      : "bg-emerald-50/60 border-emerald-200/80 text-emerald-800 hover:bg-emerald-100/70"
                  )}
                >
                  <span className="flex items-center gap-2">
                    <GraduationCap size={16} />
                    Taxa de Matrícula (Período 0 - Início do Curso)
                  </span>
                  {manualMonths.includes(0) ? (
                    <span className="px-2 py-0.5 bg-white/20 rounded text-[9px] font-black uppercase">Selecionada ✓</span>
                  ) : (
                    <span className="text-[10px] font-bold opacity-75">Clique para selecionar</span>
                  )}
                </button>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 bg-slate-50 p-2 rounded-xl border border-slate-100">
                  {MONTHS.map((m, idx) => {
                    const monthNum = idx + 1;
                    const isSelected = manualMonths.includes(monthNum);
                    return (
                      <button
                        key={m}
                        type="button"
                        title={`Selecionar ou desmarcar mês de ${m}`}
                        onClick={() => toggleManualMonth(monthNum)}
                        className={cn(
                          "py-2 px-1 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all border",
                          isSelected 
                            ? "bg-blue-600 border-blue-600 text-white shadow-sm scale-[1.02]" 
                            : "bg-white border-slate-100 text-slate-600 hover:border-blue-200 hover:text-blue-600"
                        )}
                      >
                        {m.substring(0, 3)}
                      </button>
                    );
                  })}
                </div>
                {manualMonths.length > 0 && (
                  <div className="flex flex-wrap gap-1 px-1">
                    {manualMonths.map(pNum => (
                      <span key={pNum} className="px-2 py-0.5 bg-blue-50 text-blue-600 rounded-md text-[9px] font-black uppercase border border-blue-100">
                        {formatContributionMonth(pNum)}
                      </span>
                    ))}
                  </div>
                )}
                {manualMonths.length > 1 && (
                  <div className="bg-amber-50 px-3 py-2 rounded-lg border border-amber-100 flex items-center gap-2">
                    <AlertCircle size={14} className="text-amber-500 shrink-0" />
                    <p className="text-[11px] text-amber-800 font-bold leading-tight">O valor de R$ {manualAmount} será rateado proporcionalmente entre os {manualMonths.length} meses selecionados.</p>
                  </div>
                )}
              </div>

              {/* Grid Responsivo para Valores e Datas */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Valor Total */}
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Valor Total</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-base">R$</span>
                    <input 
                      type="text"
                      value={manualAmount}
                      title="Digite o valor total da contribuição"
                      onChange={(e) => setManualAmount(e.target.value)}
                      onBlur={formatManualAmount}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          formatManualAmount();
                          focusField(manualDateRef.current);
                        }
                      }}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-11 pr-4 text-xl font-black text-[#00174b] focus:bg-white focus:ring-2 focus:ring-blue-500 transition-all placeholder:text-slate-300"
                      placeholder="0,00"
                    />
                  </div>
                </div>

                {/* Data do Pagamento */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Data do Pagamento</label>
                    {manualDate && !isValidDateString(manualDate) && (
                      <span className="text-[10px] font-bold text-rose-600">Data inválida (1900–2100)</span>
                    )}
                  </div>
                  <input 
                    ref={manualDateRef}
                    type="date"
                    min={DATE_INPUT_MIN}
                    max={DATE_INPUT_MAX}
                    value={manualDate}
                    title="Selecione a data do pagamento"
                    onChange={(e) => setManualDate(sanitizeDateInput(e.target.value, manualDate))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        focusField(manualObsRef.current, true);
                      }
                    }}
                    className={cn(
                      "w-full border rounded-xl py-2.5 px-3.5 text-sm font-bold text-[#00174b] focus:bg-white focus:ring-2 transition-all h-[46px]",
                      manualDate && !isValidDateString(manualDate)
                        ? "bg-rose-50/40 border-rose-500 focus:ring-rose-500"
                        : "bg-slate-50 border-slate-200 focus:ring-blue-500"
                    )}
                  />
                </div>
              </div>

              {/* Forma de Recebimento */}
              <div
                className="space-y-1"
                onKeyDown={(e) => {
                  const map: Record<string, 'Dinheiro' | 'PIX' | 'Cartão de Débito' | 'Cartão de Crédito'> = {
                    '1': 'Dinheiro',
                    '2': 'PIX',
                    '3': 'Cartão de Débito',
                    '4': 'Cartão de Crédito'
                  };
                  if (map[e.key]) {
                    e.preventDefault();
                    setManualMethod(map[e.key]);
                  } else if (e.key === '5') {
                    e.preventDefault();
                    handleOpenAbonoModal(manualMonths);
                  }
                }}
              >
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 flex items-center gap-1">
                  <span>Forma de Recebimento</span>
                  <span className="inline-block w-2 h-2 bg-amber-400 rounded-xs" title="Campo obrigatório"></span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(['Dinheiro', 'PIX', 'Cartão de Débito', 'Cartão de Crédito'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      title={`Selecionar ${method} como forma de recebimento`}
                      onClick={() => setManualMethod(method)}
                      className={cn(
                        "py-2 px-1 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all border cursor-pointer text-center",
                        manualMethod === method 
                          ? "bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-100" 
                          : !manualMethod
                            ? "bg-amber-50/40 border-amber-300 text-slate-700 hover:border-blue-300 hover:text-blue-700"
                            : "bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-200 hover:text-blue-600"
                      )}
                    >
                      {method === 'Cartão de Crédito' ? 'Cartão Créd.' : method === 'Cartão de Débito' ? 'Cartão Déb.' : method}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleOpenAbonoModal(manualMonths)}
                    className="py-2 px-1 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 flex items-center justify-center gap-1 shadow-2xs cursor-pointer text-center"
                    title="Abonar períodos selecionados com justificativa"
                  >
                    <Award size={13} className="text-amber-600" />
                    Abono
                  </button>
                </div>
              </div>

              {/* Observações */}
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Observações</label>
                <textarea 
                  ref={manualObsRef}
                  value={manualObservations}
                  title="Digite observações adicionais sobre o pagamento"
                  onChange={(e) => setManualObservations(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      e.stopPropagation();
                      focusField(manualSaveBtnRef.current);
                    }
                  }}
                  placeholder="Informações adicionais sobre este pagamento..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-xs font-medium text-[#00174b] focus:bg-white focus:ring-2 focus:ring-blue-500 transition-all resize-none h-16"
                />
              </div>
              
              <div className="pt-2">
                <button 
                  ref={manualSaveBtnRef}
                  title="Confirmar e registrar pagamentos selecionados"
                  onClick={saveManualContribution}
                  disabled={isSavingManual || manualMonths.length === 0}
                  className="w-full bg-[#00174b] text-white py-3 rounded-xl font-black uppercase text-xs tracking-widest flex items-center justify-center gap-2.5 hover:bg-blue-900 transition-all shadow-lg shadow-blue-900/20 disabled:opacity-50 cursor-pointer"
                >
                  {isSavingManual ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Salvando Contribuições...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={18} />
                      Registrar {manualMonths.length > 1 ? `${manualMonths.length} Meses` : 'Pagamento'}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pequena Janela / Modal de Abono de Contribuição */}
      {abonoModal && abonoModal.isOpen && selectedStudent && (
        <div className="fixed inset-0 bg-[#00174b]/50 backdrop-blur-sm z-[210] flex items-center justify-center p-3 sm:p-4 overflow-y-auto print:hidden">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200 flex flex-col my-auto">
            {/* Header da Janela */}
            <div className="p-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#00174b] text-white flex items-center justify-center shadow-md shadow-blue-950/20 shrink-0">
                  <Award size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-black text-[#00174b] uppercase tracking-wide leading-tight">Abonar Contribuição</h3>
                  <p className="text-[10px] font-bold text-slate-500">Concessão de Isenção do Aluno • {selectedYear}</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setAbonoModal(null)}
                className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                title="Fechar"
              >
                <X size={18} />
              </button>
            </div>

            {/* Corpo da Janela */}
            <div className="p-4 sm:p-5 space-y-3.5">
              {/* Identificação do Aluno e Períodos */}
              <div className="bg-blue-50/70 p-3 rounded-xl border border-blue-100/90 space-y-1.5">
                <div className="flex justify-between items-center text-[10px]">
                  <span className="font-bold text-slate-500 uppercase tracking-wider">Aluno(a):</span>
                  <span className="font-mono text-slate-600 font-bold">Matrícula: {formatRegistrationNumber(selectedStudent.registration_number, '---')}</span>
                </div>
                <p className="text-xs font-black text-[#00174b] truncate">{selectedStudent.name}</p>
                <div className="pt-1 flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-bold text-slate-500">Período(s) a Abonar:</span>
                  {abonoModal.periods.map(p => (
                    <span key={p} className="px-2 py-0.5 bg-[#00174b] text-white rounded text-[9px] font-black uppercase">
                      {formatContributionMonth(p)}
                    </span>
                  ))}
                </div>
              </div>

              {/* Data da Concessão */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block">
                    Data da Concessão do Abono
                  </label>
                  {abonoModal.date && !isValidDateString(abonoModal.date) && (
                    <span className="text-[10px] font-bold text-rose-600">Data inválida (1900–2100)</span>
                  )}
                </div>
                <input 
                  type="date"
                  min={DATE_INPUT_MIN}
                  max={DATE_INPUT_MAX}
                  value={abonoModal.date}
                  title="Selecione a data da concessão do abono"
                  onChange={(e) => setAbonoModal(prev => prev ? { ...prev, date: sanitizeDateInput(e.target.value, prev.date) } : null)}
                  className={cn(
                    "w-full border rounded-xl py-2 px-3 text-xs font-bold text-[#00174b] focus:bg-white focus:ring-2 transition-all",
                    abonoModal.date && !isValidDateString(abonoModal.date)
                      ? "bg-rose-50/40 border-rose-500 focus:ring-rose-500"
                      : "bg-slate-50 border-slate-200 focus:ring-blue-500"
                  )}
                />
              </div>

              {/* Campo de Texto Limitado para Breve Justificativa */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-black text-slate-700 uppercase tracking-widest">
                    Breve Justificativa do Motivo do Abono *
                  </label>
                  <span className={cn(
                    "text-[10px] font-mono font-bold",
                    abonoModal.reason.length >= 230 ? "text-red-600" : "text-slate-400"
                  )}>
                    {abonoModal.reason.length} / 250
                  </span>
                </div>
                <textarea 
                  value={abonoModal.reason}
                  title="Digite a justificativa administrativa do abono"
                  onChange={(e) => setAbonoModal(prev => prev ? { ...prev, reason: e.target.value.slice(0, 250) } : null)}
                  maxLength={250}
                  rows={3}
                  placeholder="Informe o motivo do abono (ex: bolsa de estudos pastoral, dispensa pela coordenação)..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs font-medium text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500 transition-all resize-none leading-relaxed placeholder:text-slate-400"
                />
                <p className="text-[9.5px] text-slate-500 leading-snug italic bg-slate-50 p-2 rounded-lg border border-slate-200/70">
                  ℹ️ <strong>Auditoria Interna:</strong> Esta justificativa é registrada para controle administrativo interno. Não há opção de impressão da justificativa em recibos ou relatórios oficiais.
                </p>
              </div>
            </div>

            {/* Rodapé da Janela - Sem opção de impressão da justificativa */}
            <div className="p-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                title="Cancelar concessão de abono"
                onClick={() => setAbonoModal(null)}
                disabled={abonoModal.isSubmitting}
                className={cn("px-4 py-2 text-xs font-bold rounded-xl", SYS_BTN.cancel)}
              >
                Cancelar
              </button>
              <button
                type="button"
                title="Confirmar e gravar abono"
                onClick={confirmAbono}
                disabled={abonoModal.isSubmitting || !abonoModal.reason.trim()}
                className={cn("px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5", SYS_BTN.save)}
              >
                {abonoModal.isSubmitting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Gravando Abono...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} />
                    Confirmar Abono
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      </div>

      {/* Modal Unificado de Visualização e Emissão de Recibo (Alinhado ao Estilo do Sistema e Padrão A4) */}
      {receiptPreviewData && (() => {
        const previewStudent = (receiptPreviewData[0] as any)?.student || selectedStudent;
        if (!previewStudent) return null;
        const previewClass = resolveStudentClass(previewStudent);
        const receiptMeta = classifyReceiptItems(receiptPreviewData);

        return (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[200] flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200 print:hidden">
            <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col max-h-[96vh]">
              {/* Cabeçalho Limpo do Modal */}
              <div className="px-6 py-4 bg-white border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                    <Receipt size={20} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                        {receiptMeta.modalTitle}
                      </h3>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        {receiptMeta.badgeLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 font-medium truncate mt-0.5">
                      Visualização fiel à folha A4 para impressão ou exportação em PDF
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptPreviewData(null)}
                  title="Fechar visualização do recibo"
                  className="p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 rounded-xl transition-all cursor-pointer shrink-0"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Seleção de Vias (1 Via Meia Folha / 2 Vias Página Inteira) */}
              <div className="px-6 py-3 bg-slate-50/70 border-b border-slate-100 shrink-0">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setReceiptCopies(1)}
                    className={cn(
                      'flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer',
                      receiptCopies === 1
                        ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-500/20 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    )}
                  >
                    <div className={cn('p-2 rounded-lg shrink-0', receiptCopies === 1 ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500')}>
                      <FileText size={16} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        1 Via <span className="text-[9px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">Meia Página A4</span>
                      </p>
                      <p className="text-[10px] text-slate-500 font-medium">Via única na metade superior da folha A4.</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setReceiptCopies(2)}
                    className={cn(
                      'flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer',
                      receiptCopies === 2
                        ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-500/20 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    )}
                  >
                    <div className={cn('p-2 rounded-lg shrink-0', receiptCopies === 2 ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500')}>
                      <Copy size={16} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        2 Vias <span className="text-[9px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded">Página Inteira A4</span>
                      </p>
                      <p className="text-[10px] text-slate-500 font-medium">Via Escola e Via Aluno com linha de corte centralizada.</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Prévia 1:1 da Folha A4 */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100/70">
                <ReceiptA4Preview
                  student={previewStudent}
                  studentClass={previewClass}
                  institution={institution}
                  items={receiptPreviewData}
                  copies={receiptCopies}
                />
              </div>

              {/* Barra Inferior de Ações */}
              <div className="p-4 bg-white border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setReceiptPreviewData(null)}
                  title="Fechar visualização"
                  className={cn('px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider', SYS_BTN.cancel)}
                >
                  Fechar
                </button>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    title="Baixar recibo em formato PDF"
                    onClick={() =>
                      downloadContributionReceiptPdf({
                        student: previewStudent,
                        studentClass: previewClass,
                        institution,
                        items: receiptPreviewData,
                        copies: receiptCopies
                      })
                    }
                    className={cn('px-5 py-2.5 rounded-xl font-black uppercase tracking-wider flex items-center gap-2 text-xs', SYS_BTN.doc)}
                  >
                    <FileDown size={16} /> Baixar PDF
                  </button>
                  <button
                    type="button"
                    title="Imprimir recibo no padrão A4"
                    onClick={() =>
                      setReceiptPrintJob({
                        items: receiptPreviewData,
                        copies: receiptCopies
                      })
                    }
                    className={cn('px-6 py-2.5 rounded-xl font-black uppercase tracking-wider flex items-center gap-2 text-xs', SYS_BTN.printPrimary)}
                  >
                    <Printer size={16} /> Imprimir ({receiptCopies} {receiptCopies === 1 ? 'Via' : 'Vias'})
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Portal Exclusivo de Impressão A4 Nativa (#printable-receipt-portal) */}
      {receiptPrintJob && (() => {
        const printStudent = (receiptPrintJob.items[0] as any)?.student || selectedStudent;
        if (!printStudent) return null;
        const printClass = resolveStudentClass(printStudent);
        return createPortal(
          <div
            id="printable-receipt-portal"
            className="hidden print:flex flex-col bg-white text-black font-sans box-border"
          >
            <style dangerouslySetInnerHTML={{ __html: `
              @media print {
                @page {
                  size: A4 portrait;
                  margin: 0;
                }
              }
            ` }} />
            <ReceiptDocumentSheet
              student={printStudent}
              studentClass={printClass}
              institution={institution}
              items={receiptPrintJob.items}
              copies={receiptPrintJob.copies}
              forPrint
            />
          </div>,
          document.body
        );
      })()}

      {/* Modal de Pré-visualização de Extrato Anual (Alinhado ao Sistema) */}
      {isPrintingStatement && selectedStudent && (() => {
        const statementClass = resolveStudentClass(selectedStudent);
        const facultativeMonths = studentPlan?.isFirstYear ? studentPlan.facultativeMonths : [];
        return (
          <div className="fixed inset-0 z-[200] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5 animate-in fade-in duration-150 print:hidden">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[96vh] flex flex-col overflow-hidden">
              {/* Header do Modal */}
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0 bg-white">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center shrink-0">
                    <FileText size={20} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-black text-slate-900 uppercase tracking-tight">
                        Extrato Anual de Contribuições - {selectedYear}
                      </h3>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        Folha A4
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 font-medium truncate mt-0.5">
                      {formatRegistrationNumber(selectedStudent.registration_number, '---')} - {formatStudentDisplayName(selectedStudent, true)} • Visualização para impressão ou exportação em PDF
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPrintingStatement(false)}
                  title="Fechar visualização do extrato"
                  className="p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 rounded-xl transition-all cursor-pointer shrink-0"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Prévia 1:1 da Folha A4 */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100/70">
                <StatementA4Preview
                  student={selectedStudent}
                  studentClass={statementClass}
                  institution={institution}
                  year={selectedYear}
                  contributions={contributions}
                  expectedMonths={currentExpectedMonths}
                  facultativeMonths={facultativeMonths}
                />
              </div>

              {/* Barra Inferior de Ações */}
              <div className="p-4 bg-white border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsPrintingStatement(false)}
                  title="Fechar visualização"
                  className={cn('px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider', SYS_BTN.cancel)}
                >
                  Fechar
                </button>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    title="Baixar extrato anual em PDF"
                    onClick={generateStatement}
                    className={cn('px-5 py-2.5 rounded-xl font-black uppercase tracking-wider flex items-center gap-2 text-xs', SYS_BTN.doc)}
                  >
                    <FileDown size={16} /> Baixar PDF
                  </button>
                  <button
                    type="button"
                    title="Imprimir extrato anual no padrão A4"
                    onClick={() => setStatementPrintJob(true)}
                    className={cn('px-6 py-2.5 rounded-xl font-black uppercase tracking-wider flex items-center gap-2 text-xs', SYS_BTN.printPrimary)}
                  >
                    <Printer size={16} /> Imprimir Extrato
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Portal Exclusivo de Impressão A4 Nativa do Extrato (#printable-statement-portal) */}
      {statementPrintJob && selectedStudent && (() => {
        const statementClass = resolveStudentClass(selectedStudent);
        const facultativeMonths = studentPlan?.isFirstYear ? studentPlan.facultativeMonths : [];
        return createPortal(
          <div
            id="printable-statement-portal"
            className="hidden print:flex flex-col bg-white text-black font-sans box-border"
          >
            <style dangerouslySetInnerHTML={{ __html: `
              @media print {
                @page {
                  size: A4 portrait;
                  margin: 0;
                }
              }
            ` }} />
            <StatementDocumentSheet
              student={selectedStudent}
              studentClass={statementClass}
              institution={institution}
              year={selectedYear}
              contributions={contributions}
              expectedMonths={currentExpectedMonths}
              facultativeMonths={facultativeMonths}
              forPrint
            />
          </div>,
          document.body
        );
      })()}

      {/* Modal Localizar Aluno (Estilo Eclesial) */}
      {isSearchModalOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-300 w-full max-w-xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="bg-slate-800 text-white px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Search size={16} />
                <h3 className="font-extrabold text-sm tracking-wide">Localizar Aluno / Contribuinte</h3>
              </div>
              <button
                type="button"
                title="Fechar busca de alunos"
                onClick={() => setIsSearchModalOpen(false)}
                className="p-1 hover:bg-white/20 rounded text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 border-b border-slate-200 bg-slate-50">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  autoFocus
                  placeholder="Pesquise por Nome, Matrícula (RA) ou CPF..."
                  title="Pesquisar aluno por nome, matrícula ou CPF"
                  value={searchModalQuery}
                  onChange={(e) => setSearchModalQuery(e.target.value)}
                  className="w-full h-9 pl-9 pr-3 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 divide-y divide-slate-100 max-h-96">
              {modalFilteredStudents.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-xs">
                  Nenhum aluno encontrado para "{searchModalQuery}".
                </div>
              ) : (
                modalFilteredStudents.map(student => {
                  const sClass = resolveStudentClass(student);
                  return (
                    <button
                      key={student.id}
                      type="button"
                      title={`Selecionar ${student.name}`}
                      onClick={() => handleSelectStudentForForm(student)}
                      className="w-full text-left p-3 hover:bg-blue-50/70 rounded-lg transition-colors flex items-center justify-between group cursor-pointer"
                    >
                      <div className="min-w-0 pr-3">
                        <p className="font-bold text-xs text-slate-900 group-hover:text-blue-900 truncate flex items-center gap-1.5">
                          <span>{student.name}</span>
                          {!isStudentActive(student) && (
                            <span className="text-[9px] font-black text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded uppercase shrink-0">
                              {getInactiveStudentTag(student) || 'INATIVO'}
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span className="font-mono font-bold text-slate-600">RA: {formatRegistrationNumber(student.registration_number, '---')}</span>
                          <span>•</span>
                          <span className="truncate">{sClass?.name || (student as any).course || 'Sem Turma'}</span>
                        </p>
                      </div>
                      <span className="text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-1 rounded shrink-0">
                        Selecionar
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="bg-slate-100 px-4 py-2 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>{modalFilteredStudents.length} aluno(s) listado(s)</span>
              <button
                type="button"
                title="Fechar janela de busca"
                onClick={() => setIsSearchModalOpen(false)}
                className={cn("px-3 py-1 rounded text-xs font-bold", SYS_BTN.cancel)}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
