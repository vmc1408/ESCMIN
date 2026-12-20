import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Search,
  GraduationCap,
  User as UserIcon,
  ChevronDown,
  ChevronUp,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Printer,
  FileText,
  FileDown,
  X,
  Clock,
  Award,
  CreditCard,
  DollarSign,
  Link2Off,
  Eye,
  EyeOff,
  AlertCircle
} from 'lucide-react';
import { Class, Contribution, Student } from '../types';
import {
  cn,
  formatCurrency,
  formatDateForDisplay,
  formatRegistrationNumber,
  formatStudentDisplayName,
  getInactiveStudentTag,
  isStudentActive,
  isStudentInClass,
  matchesStudentSearch,
  parseSafeDateOrNull,
  safeFormat
} from '../lib/utils';
import { isItemInUnit, getItemUnitId } from '../lib/unitService';
import { isContributionWaived } from '../lib/studentFinancialStatus';
import { ReceiptA4Preview, ReceiptDocumentSheet } from './ReceiptDocumentSheet';
import { downloadContributionReceiptPdf } from '../lib/receiptPdf';
import { SYS_BTN } from '../lib/buttonStyles';

const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

type ConferencePeriodType = 'mensal' | 'semestral' | 'anual' | 'intervalo';

interface PaymentConferenceTabProps {
  classes: Class[];
  scopedClasses: Class[];
  scopedStudents: Student[];
  contributions: Contribution[];
  enrollments: any[];
  institution: any;
  selectedUnitId: string | null | undefined;
  activeUnits: any[];
  availableYears: number[];
  onOpenStudentInContributions: (studentId: string, year?: number) => void;
}

type EnrichedContribution = Contribution & { student?: Student };

function computeDateRange(period: ConferencePeriodType, month: number, semester: 1 | 2, year: number) {
  if (period === 'mensal') {
    const lastDay = new Date(year, month, 0).getDate();
    return {
      start: `${year}-${String(month).padStart(2, '0')}-01`,
      end: `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
    };
  }
  if (period === 'semestral') {
    return semester === 1
      ? { start: `${year}-01-01`, end: `${year}-06-30` }
      : { start: `${year}-07-01`, end: `${year}-12-31` };
  }
  return { start: `${year}-01-01`, end: `${year}-12-31` };
}

function toYMD(value?: string | null): string {
  if (!value) return '';
  const raw = String(value).trim();
  const direct = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (direct) return direct[1];
  const parsed = parseSafeDateOrNull(raw);
  if (!parsed) return '';
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function renderMethodBadge(methodStr?: string, isWaived?: boolean, pixId?: string) {
  if (isWaived || methodStr === 'Abono') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[9.5px] font-black uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200">
        <Award size={10} className="text-amber-600" />
        <span>Abono</span>
      </span>
    );
  }
  const raw = (methodStr || '').trim().toLowerCase();
  if (pixId || raw === 'pix') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[9.5px] font-black uppercase tracking-wider bg-sky-50 text-sky-700 border border-sky-200">
        <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
        <span>{pixId ? 'PIX (Importado)' : 'PIX'}</span>
      </span>
    );
  }
  if (raw.includes('crédito') || raw.includes('credito')) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[9.5px] font-black uppercase tracking-wider bg-purple-50 text-purple-700 border border-purple-200">
        <CreditCard size={10} className="text-purple-600" />
        <span>Cartão Crédito</span>
      </span>
    );
  }
  if (raw.includes('débito') || raw.includes('debito')) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[9.5px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200">
        <CreditCard size={10} className="text-indigo-600" />
        <span>Cartão Débito</span>
      </span>
    );
  }
  if (raw.includes('cartão') || raw.includes('cartao')) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[9.5px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200">
        <CreditCard size={10} className="text-indigo-600" />
        <span>Cartão</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[9.5px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200">
      <DollarSign size={10} className="text-emerald-600" />
      <span>Dinheiro</span>
    </span>
  );
}

export function PaymentConferenceTab({
  classes,
  scopedClasses,
  scopedStudents,
  contributions,
  enrollments,
  institution,
  selectedUnitId,
  activeUnits,
  availableYears,
  onOpenStudentInContributions
}: PaymentConferenceTabProps) {
  const now = new Date();
  const [target, setTarget] = useState<'class' | 'student'>('class');
  const [selectedClassId, setSelectedClassId] = useState<string>('all');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [studentQuery, setStudentQuery] = useState('');

  const [dateBasis, setDateBasis] = useState<'payment' | 'created'>('payment');
  const [periodType, setPeriodType] = useState<ConferencePeriodType>('mensal');
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [selectedSemester, setSelectedSemester] = useState<1 | 2>(now.getMonth() + 1 <= 6 ? 1 : 2);
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [customStart, setCustomStart] = useState<string>(() => computeDateRange('mensal', now.getMonth() + 1, 1, now.getFullYear()).start);
  const [customEnd, setCustomEnd] = useState<string>(() => computeDateRange('mensal', now.getMonth() + 1, 1, now.getFullYear()).end);

  const [hideStudentName, setHideStudentName] = useState(false);
  const [sortField, setSortField] = useState<'date' | 'name' | 'amount'>('date');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [expandedStudents, setExpandedStudents] = useState<string[]>([]);
  const [selectedForPrint, setSelectedForPrint] = useState<EnrichedContribution[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  // Recibos (Pré-visualização A4 + Impressão via Portal)
  const [receiptPreviewData, setReceiptPreviewData] = useState<EnrichedContribution[] | null>(null);
  const [receiptCopies, setReceiptCopies] = useState<1 | 2>(2);
  const [receiptPrintJob, setReceiptPrintJob] = useState<{ items: EnrichedContribution[]; copies: 1 | 2 } | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (!receiptPrintJob) return;
    document.documentElement.classList.add('printing-receipt-portal');
    document.body.classList.add('printing-receipt-portal');

    let cancelled = false;
    let printTimer: number | undefined;
    const rafId = window.requestAnimationFrame(() => {
      printTimer = window.setTimeout(() => {
        if (!cancelled) window.print();
      }, 120);
    });

    const handleAfterPrint = () => {
      document.documentElement.classList.remove('printing-receipt-portal');
      document.body.classList.remove('printing-receipt-portal');
      if (!cancelled) setReceiptPrintJob(null);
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

  const effectiveRange = useMemo(() => {
    if (periodType === 'intervalo') {
      return { start: customStart, end: customEnd };
    }
    return computeDateRange(periodType, selectedMonth, selectedSemester, selectedYear);
  }, [periodType, selectedMonth, selectedSemester, selectedYear, customStart, customEnd]);

  const resolveStudentClass = useCallback(
    (student: Student | undefined | null): Class | undefined => {
      if (!student) return undefined;
      if (student.class_id) {
        const direct = classes.find(c => String(c.id).trim() === String(student.class_id).trim());
        if (direct) return direct;
      }
      const enr = enrollments.find((e: any) => String(e.student_id) === String(student.id));
      if (enr?.class_id) {
        return classes.find(c => String(c.id).trim() === String(enr.class_id).trim());
      }
      return undefined;
    },
    [classes, enrollments]
  );

  const studentSuggestions = useMemo(() => {
    const q = studentQuery.trim();
    if (!q || selectedStudent) return [];
    return scopedStudents
      .filter(s => matchesStudentSearch(s, q))
      .sort((a, b) => {
        const activeDiff = (isStudentActive(a) ? 0 : 1) - (isStudentActive(b) ? 0 : 1);
        if (activeDiff !== 0) return activeDiff;
        return (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' });
      })
      .slice(0, 8);
  }, [scopedStudents, studentQuery, selectedStudent]);

  const studentsById = useMemo(() => {
    const map = new Map<string, Student>();
    scopedStudents.forEach(s => map.set(String(s.id), s));
    return map;
  }, [scopedStudents]);

  const isTargetReady = useMemo(() => {
    if (target === 'class') return Boolean(selectedClassId);
    return Boolean(selectedStudent || studentQuery.trim());
  }, [target, selectedClassId, selectedStudent, studentQuery]);

  const filteredEntries = useMemo<EnrichedContribution[]>(() => {
    if (!isTargetReady) return [];
    const { start, end } = effectiveRange;

    const list: EnrichedContribution[] = [];
    for (const c of contributions) {
      const dateStr = toYMD(dateBasis === 'payment' ? c.payment_date : (c.created_at || c.payment_date));
      if (!dateStr) continue;
      if (start && dateStr < start) continue;
      if (end && dateStr > end) continue;

      const mappedStudent = studentsById.get(String(c.student_id));
      const fallbackStudent: Student | undefined = mappedStudent || (
        (c as any).student?.name
          ? ({
              id: c.student_id,
              name: (c as any).student.name,
              registration_number: (c as any).student.registration_number || '---',
              status: 'Inativo'
            } as Student)
          : undefined
      );

      // Escopo de unidade
      if (selectedUnitId && selectedUnitId !== 'all') {
        const sClass = resolveStudentClass(fallbackStudent);
        const itemUnit = (c as any).unit_id || (fallbackStudent ? getItemUnitId(fallbackStudent) : undefined) || (sClass ? getItemUnitId(sClass) : 'matriz');
        if (!isItemInUnit(itemUnit, selectedUnitId, activeUnits)) continue;
      }

      if (target === 'class' && selectedClassId !== 'all') {
        const inClass =
          fallbackStudent?.class_id === selectedClassId ||
          (c as any).class_id === selectedClassId ||
          (fallbackStudent ? isStudentInClass(fallbackStudent, selectedClassId, enrollments) : false) ||
          resolveStudentClass(fallbackStudent)?.id === selectedClassId;
        if (!inClass) continue;
      }

      if (target === 'student') {
        if (selectedStudent) {
          if (String(c.student_id) !== String(selectedStudent.id)) continue;
        } else if (studentQuery.trim()) {
          if (!fallbackStudent || !matchesStudentSearch(fallbackStudent, studentQuery.trim())) continue;
        }
      }

      list.push({
        ...c,
        student: fallbackStudent || ({
          id: c.student_id,
          name: 'Contribuinte Histórico',
          registration_number: '---',
          status: 'Inativo'
        } as Student)
      });
    }
    return list;
  }, [
    isTargetReady,
    effectiveRange,
    contributions,
    dateBasis,
    studentsById,
    selectedUnitId,
    activeUnits,
    target,
    selectedClassId,
    selectedStudent,
    studentQuery,
    enrollments,
    resolveStudentClass
  ]);

  const totalReceived = useMemo(
    () => filteredEntries.reduce((sum, c) => sum + (isContributionWaived(c) ? 0 : Number(c.amount || 0)), 0),
    [filteredEntries]
  );

  const groupedList = useMemo(() => {
    const grouped = filteredEntries.reduce((acc, curr) => {
      const sid = String(curr.student_id);
      if (!acc[sid]) {
        acc[sid] = {
          studentId: sid,
          student: curr.student,
          contributions: [] as EnrichedContribution[],
          total: 0,
          latestDate: ''
        };
      }
      acc[sid].contributions.push(curr);
      acc[sid].total += isContributionWaived(curr) ? 0 : Number(curr.amount || 0);
      const payDate = curr.payment_date || curr.created_at || '';
      if (!acc[sid].latestDate || payDate > acc[sid].latestDate) {
        acc[sid].latestDate = payDate;
      }
      return acc;
    }, {} as Record<string, { studentId: string; student?: Student; contributions: EnrichedContribution[]; total: number; latestDate: string }>);

    const list = Object.values(grouped);
    list.forEach(group => {
      group.contributions.sort((a, b) => {
        const da = parseSafeDateOrNull(a.payment_date)?.getTime() ?? 0;
        const db = parseSafeDateOrNull(b.payment_date)?.getTime() ?? 0;
        if (da !== db) return sortDirection === 'asc' ? da - db : db - da;
        const yDiff = (Number(a.reference_year) || 0) - (Number(b.reference_year) || 0);
        if (yDiff !== 0) return yDiff;
        return (Number(a.reference_month) || 0) - (Number(b.reference_month) || 0);
      });
    });

    list.sort((a, b) => {
      if (sortField === 'name') {
        const cmp = (a.student?.name || '').localeCompare(b.student?.name || '', 'pt-BR', { sensitivity: 'base' });
        return sortDirection === 'asc' ? cmp : -cmp;
      }
      if (sortField === 'amount') {
        const diff = a.total - b.total;
        return sortDirection === 'asc' ? diff : -diff;
      }
      const da = parseSafeDateOrNull(a.latestDate)?.getTime() ?? 0;
      const db = parseSafeDateOrNull(b.latestDate)?.getTime() ?? 0;
      const diff = da - db;
      if (diff !== 0) return sortDirection === 'asc' ? diff : -diff;
      return (a.student?.name || '').localeCompare(b.student?.name || '', 'pt-BR', { sensitivity: 'base' });
    });

    return list;
  }, [filteredEntries, sortField, sortDirection]);

  const handleSort = (field: 'date' | 'name' | 'amount') => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'name' ? 'asc' : 'desc');
    }
  };

  const toggleExpand = (studentId: string) => {
    setExpandedStudents(prev => (prev.includes(studentId) ? prev.filter(id => id !== studentId) : [...prev, studentId]));
  };

  const toggleItemSelection = (item: EnrichedContribution) => {
    setSelectedForPrint(prev => {
      const exists = prev.some(x => x.id === item.id);
      if (exists) return prev.filter(x => x.id !== item.id);
      if (prev.length > 0 && String(prev[0].student_id) !== String(item.student_id)) {
        setNotice('Selecione recibos de um mesmo aluno por vez para emissão conjunta.');
        return prev;
      }
      if (prev.length >= 6) {
        setNotice('Limite máximo de 6 itens por recibo atingido.');
        return prev;
      }
      return [...prev, item];
    });
  };

  const openReceiptPreview = (items: EnrichedContribution[]) => {
    const sorted = [...items].sort((a, b) => {
      if (Number(a.reference_year) !== Number(b.reference_year)) {
        return Number(a.reference_year) - Number(b.reference_year);
      }
      return Number(a.reference_month) - Number(b.reference_month);
    });
    setReceiptCopies(2);
    setReceiptPreviewData(sorted);
  };

  const periodDescription = useMemo(() => {
    if (periodType === 'mensal') return `${MONTHS[selectedMonth - 1]} / ${selectedYear}`;
    if (periodType === 'semestral') return `${selectedSemester}º Semestre de ${selectedYear} (${selectedSemester === 1 ? 'Jan a Jun' : 'Jul a Dez'})`;
    if (periodType === 'anual') return `Ano de ${selectedYear}`;
    return `${formatDateForDisplay(effectiveRange.start)} a ${formatDateForDisplay(effectiveRange.end)}`;
  }, [periodType, selectedMonth, selectedSemester, selectedYear, effectiveRange]);

  const handleClear = () => {
    const d = new Date();
    setTarget('class');
    setSelectedClassId('all');
    setSelectedStudent(null);
    setStudentQuery('');
    setDateBasis('payment');
    setPeriodType('mensal');
    setSelectedMonth(d.getMonth() + 1);
    setSelectedSemester(d.getMonth() + 1 <= 6 ? 1 : 2);
    setSelectedYear(d.getFullYear());
    setSelectedForPrint([]);
    setExpandedStudents([]);
    setHideStudentName(false);
  };

  const yearOptions = useMemo(() => {
    const set = new Set<number>(availableYears);
    const cy = new Date().getFullYear();
    set.add(cy);
    set.add(cy - 1);
    return Array.from(set).sort((a, b) => b - a);
  }, [availableYears]);

  return (
    <div className="space-y-3.5">
      {/* Aviso contextual */}
      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold flex items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} className="text-amber-600 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="text-amber-700 hover:text-amber-950 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Filtros da Conferência de Pagamentos Realizados */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Alvo */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Alvo:</span>
            <div className="inline-flex p-0.5 bg-slate-100 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setTarget('class');
                  setSelectedStudent(null);
                  setStudentQuery('');
                  setSelectedForPrint([]);
                }}
                className={cn(
                  'px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5',
                  target === 'class' ? 'bg-[#00174b] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                )}
              >
                <GraduationCap size={13} />
                <span>Por Turma</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTarget('student');
                  setSelectedForPrint([]);
                }}
                className={cn(
                  'px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5',
                  target === 'student' ? 'bg-[#00174b] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                )}
              >
                <UserIcon size={13} />
                <span>Por Aluno</span>
              </button>
            </div>

            {target === 'class' ? (
              <select
                value={selectedClassId}
                onChange={(e) => {
                  setSelectedClassId(e.target.value);
                  setSelectedForPrint([]);
                }}
                title="Selecionar turma ou Todas as Turmas"
                className="h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 cursor-pointer min-w-[220px]"
              >
                <option value="all">Todas as Turmas ({scopedClasses.length})</option>
                {scopedClasses.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.code ? `[${c.code}] ` : ''}{c.name}{(c.status === 'Inativo' || c.status === 'Encerrada') ? ' [INATIVA]' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <div className="relative min-w-[240px]">
                {selectedStudent ? (
                  <div className="h-9 px-3 bg-blue-50 border border-blue-200 rounded-xl flex items-center gap-2 text-xs">
                    <UserIcon size={13} className="text-blue-700 shrink-0" />
                    <span className="font-bold text-blue-950 truncate max-w-[180px]">{selectedStudent.name}</span>
                    <span className="text-[10px] font-mono text-blue-700">{formatRegistrationNumber(selectedStudent.registration_number)}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedStudent(null);
                        setStudentQuery('');
                        setSelectedForPrint([]);
                      }}
                      className="ml-auto text-blue-600 hover:text-red-600 cursor-pointer"
                      title="Trocar aluno"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <>
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={studentQuery}
                      onChange={(e) => setStudentQuery(e.target.value)}
                      placeholder="Nome ou matrícula do aluno..."
                      className="w-full h-9 pl-8 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    {studentSuggestions.length > 0 && (
                      <div className="absolute left-0 top-full mt-1 w-full max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl z-40 p-1 space-y-0.5">
                        {studentSuggestions.map(s => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setSelectedStudent(s);
                              setStudentQuery(s.name || '');
                              setSelectedForPrint([]);
                            }}
                            className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-blue-50 text-xs flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-slate-800 truncate">
                                {s.name}
                                {!isStudentActive(s) && (
                                  <span className="ml-1.5 text-[9px] font-black text-amber-800 bg-amber-50 border border-amber-200 px-1 py-0.5 rounded uppercase">
                                    {getInactiveStudentTag(s) || 'INATIVO'}
                                  </span>
                                )}
                              </p>
                              <p className="text-[10px] font-mono text-slate-400">{formatRegistrationNumber(s.registration_number)}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Ações à direita */}
          <div className="flex items-center gap-2">
            {target === 'class' && (
              <button
                type="button"
                onClick={() => setHideStudentName(prev => !prev)}
                className={cn(
                  'h-8 px-2.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5',
                  hideStudentName
                    ? 'bg-[#00174b] text-white border-[#00174b]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                )}
                title={hideStudentName ? 'Exibir nomes dos contribuintes' : 'Ocultar nomes dos contribuintes'}
              >
                {hideStudentName ? <EyeOff size={13} /> : <Eye size={13} />}
                <span>Ocultar Nome</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleClear}
              className="h-8 px-2.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-red-700 hover:bg-red-50 border border-slate-200 transition-colors cursor-pointer flex items-center gap-1"
              title="Limpar filtros"
            >
              <X size={13} />
              <span>Limpar</span>
            </button>
          </div>
        </div>

        {/* Linha 2: Base de Data + Período */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Filtrar por:</span>
            <div className="inline-flex p-0.5 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setDateBasis('payment')}
                className={cn(
                  'px-2.5 py-1 text-[11px] font-bold rounded-md cursor-pointer transition-all',
                  dateBasis === 'payment' ? 'bg-white text-[#00174b] shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                )}
              >
                Data de Pagamento
              </button>
              <button
                type="button"
                onClick={() => setDateBasis('created')}
                className={cn(
                  'px-2.5 py-1 text-[11px] font-bold rounded-md cursor-pointer transition-all',
                  dateBasis === 'created' ? 'bg-white text-[#00174b] shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                )}
              >
                Data de Registro
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex p-0.5 bg-slate-100 rounded-lg border border-slate-200">
              {([
                { id: 'mensal', label: 'Mensal' },
                { id: 'semestral', label: 'Semestral' },
                { id: 'anual', label: 'Anual' },
                { id: 'intervalo', label: 'Datas' }
              ] as const).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    if (opt.id === 'intervalo') {
                      setCustomStart(effectiveRange.start);
                      setCustomEnd(effectiveRange.end);
                    }
                    setPeriodType(opt.id);
                    setSelectedForPrint([]);
                  }}
                  className={cn(
                    'px-2.5 py-1 text-[11px] font-bold rounded-md cursor-pointer transition-all',
                    periodType === opt.id ? 'bg-[#00174b] text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {periodType === 'mensal' && (
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className="bg-transparent text-xs font-bold text-slate-800 cursor-pointer focus:outline-none"
                >
                  {MONTHS.map((m, i) => (
                    <option key={m} value={i + 1}>{m}</option>
                  ))}
                </select>
                <span className="text-slate-300">/</span>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="bg-transparent text-xs font-bold text-slate-800 cursor-pointer focus:outline-none"
                >
                  {yearOptions.map(y => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
            )}

            {periodType === 'semestral' && (
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                <select
                  value={selectedSemester}
                  onChange={(e) => setSelectedSemester(Number(e.target.value) as 1 | 2)}
                  className="bg-transparent text-xs font-bold text-slate-800 cursor-pointer focus:outline-none"
                >
                  <option value={1}>1º Semestre (Jan a Jun)</option>
                  <option value={2}>2º Semestre (Jul a Dez)</option>
                </select>
                <span className="text-slate-300">/</span>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="bg-transparent text-xs font-bold text-slate-800 cursor-pointer focus:outline-none"
                >
                  {yearOptions.map(y => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
            )}

            {periodType === 'anual' && (
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="bg-transparent text-xs font-bold text-slate-800 cursor-pointer focus:outline-none"
                >
                  {yearOptions.map(y => (
                    <option key={y} value={y}>{y} (Ano Completo)</option>
                  ))}
                </select>
              </div>
            )}

            {periodType === 'intervalo' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="h-8 px-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
                />
                <span className="text-[11px] font-bold text-slate-400">até</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="h-8 px-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Cabeçalho de Resumo & Reimpressão em Lote */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-black text-[#00174b] flex items-center gap-2">
              <FileText size={16} className="text-blue-700" />
              <span>Pagamentos Realizados (Conferência)</span>
            </h3>
            <p className="text-[11px] text-slate-500 font-medium">
              Filtrado por <strong>{dateBasis === 'payment' ? 'Data de Pagamento' : 'Data de Registro'}</strong>: {periodDescription} ({formatDateForDisplay(effectiveRange.start)} a {formatDateForDisplay(effectiveRange.end)})
              {target === 'class' && (
                <> • {selectedClassId === 'all' ? 'Todas as Turmas' : (classes.find(c => c.id === selectedClassId)?.name || 'Turma')}</>
              )}
              <span className="text-slate-400"> — competências anteriores pagas neste intervalo aparecem normalmente.</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-100 flex items-center gap-4">
              <div className="text-center">
                <p className="text-[9px] font-black text-emerald-700 uppercase tracking-widest leading-none mb-0.5">Recebido</p>
                <p className="text-sm font-black text-[#00174b] tabular-nums">{formatCurrency(totalReceived)}</p>
              </div>
              <div className="w-px h-6 bg-emerald-200" />
              <div className="text-center">
                <p className="text-[9px] font-black text-emerald-700 uppercase tracking-widest leading-none mb-0.5">Registros</p>
                <p className="text-sm font-black text-[#00174b] tabular-nums">{filteredEntries.length}</p>
              </div>
            </div>

            {selectedForPrint.length > 0 && (
              <button
                type="button"
                onClick={() => openReceiptPreview(selectedForPrint)}
                className={cn('h-9 px-3.5 rounded-xl font-black text-[11px] uppercase tracking-wider flex items-center gap-1.5', SYS_BTN.printPrimary)}
                title="Visualizar e imprimir recibos selecionados"
              >
                <Printer size={14} />
                <span>Recibo ({selectedForPrint.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Tabela Agrupada por Contribuinte */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="bg-[#00174b] text-white text-[10.5px] font-bold uppercase tracking-wider">
                <th className="px-4 py-2.5 w-16" />
                <th
                  onClick={() => handleSort('name')}
                  className="px-4 py-2.5 cursor-pointer hover:bg-blue-950 transition-colors select-none"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Contribuinte / Matrícula</span>
                    {sortField === 'name' ? (
                      sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />
                    ) : (
                      <ArrowUpDown size={12} className="opacity-50" />
                    )}
                  </div>
                </th>
                <th className="px-4 py-2.5">Competências Pagas</th>
                <th className="px-4 py-2.5">Método</th>
                <th
                  onClick={() => handleSort('date')}
                  className="px-4 py-2.5 cursor-pointer hover:bg-blue-950 transition-colors select-none"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Data Pagto</span>
                    {sortField === 'date' ? (
                      sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />
                    ) : (
                      <ArrowUpDown size={12} className="opacity-50" />
                    )}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('amount')}
                  className="px-4 py-2.5 text-right cursor-pointer hover:bg-blue-950 transition-colors select-none"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>Valor Total</span>
                    {sortField === 'amount' ? (
                      sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />
                    ) : (
                      <ArrowUpDown size={12} className="opacity-50" />
                    )}
                  </div>
                </th>
                <th className="px-4 py-2.5 text-right w-28 print:hidden">Ações</th>
              </tr>
            </thead>
            <tbody className="text-xs">
              {groupedList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center text-slate-400">
                    <div className="flex flex-col items-center gap-2">
                      <AlertCircle size={28} className="opacity-30" />
                      <p className="text-xs font-bold text-slate-600">
                        {!isTargetReady
                          ? 'Digite o nome ou matrícula de um aluno acima.'
                          : 'Nenhum pagamento encontrado para os filtros selecionados.'}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Ajuste o intervalo de datas, a turma ou a base de filtro (Data de Pagamento / Registro).
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                groupedList.map(group => {
                  const isExpanded = expandedStudents.includes(group.studentId);
                  const allGroupChecked =
                    group.contributions.length > 0 &&
                    group.contributions.every(c => selectedForPrint.some(s => s.id === c.id));
                  const monthsText = [...group.contributions]
                    .sort((a, b) => {
                      const yDiff = (Number(a.reference_year) || 0) - (Number(b.reference_year) || 0);
                      if (yDiff !== 0) return yDiff;
                      return (Number(a.reference_month) || 0) - (Number(b.reference_month) || 0);
                    })
                    .map(c => (Number(c.reference_month) === 0 ? 'Matrícula' : MONTHS[Number(c.reference_month) - 1]?.substring(0, 3)))
                    .join(', ');

                  const uniqueMethodTypes = Array.from(
                    new Set(
                      group.contributions.map(c => {
                        if (isContributionWaived(c)) return 'abono';
                        if (c.pix_id || (c.payment_method || '').toLowerCase() === 'pix') return c.pix_id ? 'pix_import' : 'pix';
                        const raw = (c.payment_method || '').toLowerCase();
                        if (raw.includes('crédito') || raw.includes('credito')) return 'credit';
                        if (raw.includes('débito') || raw.includes('debito')) return 'debit';
                        if (raw.includes('cartão') || raw.includes('cartao')) return 'card';
                        return 'cash';
                      })
                    )
                  );

                  return (
                    <React.Fragment key={group.studentId}>
                      <tr
                        onClick={(e) => {
                          if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('input')) return;
                          toggleExpand(group.studentId);
                        }}
                        className={cn(
                          'border-b border-slate-100 hover:bg-blue-50/40 transition-colors cursor-pointer group',
                          isExpanded && 'bg-slate-50/80'
                        )}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={allGroupChecked}
                              title="Selecionar recibos deste aluno (até 6 itens)"
                              onChange={(e) => {
                                if (e.target.checked) {
                                  const limited = group.contributions.slice(0, 6);
                                  if (group.contributions.length > 6) {
                                    setNotice('Apenas 6 itens permitidos por recibo. Os 6 primeiros foram selecionados.');
                                  }
                                  setSelectedForPrint(limited);
                                } else {
                                  const ids = new Set(group.contributions.map(c => c.id));
                                  setSelectedForPrint(prev => prev.filter(x => !ids.has(x.id)));
                                }
                              }}
                              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-700 cursor-pointer"
                            />
                            <span className="p-1 rounded-md bg-slate-100 text-slate-500">
                              {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900 leading-snug">
                            {hideStudentName
                              ? 'REGISTRO RESERVADO'
                              : (group.student ? formatStudentDisplayName(group.student, true) : 'Contribuinte Histórico')}
                          </p>
                          <p className="text-[10px] font-mono text-slate-400">
                            {formatRegistrationNumber(group.student?.registration_number, 'S/ MATRÍCULA')}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-block px-2 py-0.5 bg-blue-50 text-blue-800 rounded text-[10px] font-black uppercase border border-blue-100">
                            {group.contributions.length} {group.contributions.length === 1 ? 'lançamento' : 'lançamentos'}
                          </span>
                          <p className="text-[10.5px] text-slate-500 font-semibold mt-0.5">{monthsText}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {uniqueMethodTypes.map(mt => (
                              <React.Fragment key={mt}>
                                {mt === 'abono' && renderMethodBadge('Abono', true)}
                                {mt === 'pix_import' && renderMethodBadge('PIX', false, 'imp')}
                                {mt === 'pix' && renderMethodBadge('PIX', false)}
                                {mt === 'credit' && renderMethodBadge('Cartão de Crédito', false)}
                                {mt === 'debit' && renderMethodBadge('Cartão de Débito', false)}
                                {mt === 'card' && renderMethodBadge('Cartão', false)}
                                {mt === 'cash' && renderMethodBadge('Dinheiro', false)}
                              </React.Fragment>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-slate-700 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Calendar size={12} className="text-slate-400" />
                            <span>{safeFormat(group.latestDate, 'dd/MM/yyyy')}</span>
                            {group.contributions.length > 1 && (
                              <span className="text-[9px] text-slate-400 bg-slate-100 px-1 rounded">
                                +{group.contributions.length - 1}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-black text-[#00174b] tabular-nums">
                          {formatCurrency(group.total)}
                        </td>
                        <td className="px-4 py-3 text-right print:hidden">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenStudentInContributions(group.studentId, Number(group.contributions[0]?.reference_year) || selectedYear)}
                              className="p-1.5 rounded-lg text-blue-700 hover:bg-blue-100 transition-colors cursor-pointer"
                              title="Abrir ficha de lançamentos do aluno em Contribuições"
                            >
                              <FileText size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => openReceiptPreview(group.contributions.slice(0, 6))}
                              className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer"
                              title="Visualizar e imprimir recibo(s)"
                            >
                              <Printer size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && group.contributions.map(c => (
                        <tr key={c.id} className="bg-slate-50/60 border-b border-slate-100/80 hover:bg-slate-100/60">
                          <td className="px-4 py-2 pl-9">
                            <input
                              type="checkbox"
                              checked={selectedForPrint.some(x => x.id === c.id)}
                              onChange={() => toggleItemSelection(c)}
                              title="Selecionar este lançamento para recibo"
                              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-700 cursor-pointer"
                            />
                          </td>
                          <td className="px-4 py-2 font-semibold text-slate-700">
                            {Number(c.reference_month) === 0
                              ? `Taxa de Matrícula / ${c.reference_year}`
                              : `Mensalidade de ${MONTHS[Number(c.reference_month) - 1]}/${c.reference_year}`}
                          </td>
                          <td className="px-4 py-2">
                            <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono font-bold text-slate-600">
                              {Number(c.reference_month) === 0
                                ? `Mês 0/${c.reference_year}`
                                : `Mês ${String(c.reference_month).padStart(2, '0')}/${c.reference_year}`}
                            </span>
                          </td>
                          <td className="px-4 py-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {renderMethodBadge(c.payment_method, isContributionWaived(c), c.pix_id)}
                              {c.pix_id && (
                                <span title="Registro conciliado com Pix">
                                  <Link2Off size={11} className="text-blue-500" />
                                </span>
                              )}
                              {c.observations && (
                                <span className="text-[10px] text-slate-400 italic truncate max-w-[160px]" title={c.observations}>
                                  {c.observations}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2 font-mono text-[11px] font-bold text-slate-600 whitespace-nowrap">
                            <div className="flex items-center gap-1">
                              <Clock size={11} className="text-slate-400" />
                              <span>{safeFormat(c.payment_date, 'dd/MM/yyyy')}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2 text-right font-mono font-bold text-slate-800 tabular-nums">
                            {isContributionWaived(c) ? 'R$ 0,00' : formatCurrency(c.amount)}
                          </td>
                          <td className="px-4 py-2 text-right print:hidden">
                            <button
                              type="button"
                              onClick={() => openReceiptPreview([c])}
                              className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer"
                              title="Visualizar e imprimir este recibo"
                            >
                              <Printer size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de Pré-visualização de Recibo A4 */}
      {receiptPreviewData && (() => {
        const previewStudent = receiptPreviewData[0]?.student;
        if (!previewStudent) return null;
        const previewClass = resolveStudentClass(previewStudent);
        return (
          <div className="fixed inset-0 z-[220] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
            <div className="bg-white w-full max-w-4xl max-h-[92vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-black text-[#00174b] uppercase tracking-wide">Pré-visualização do Recibo</h4>
                  <p className="text-[11px] text-slate-500">
                    {formatStudentDisplayName(previewStudent, true)} • {receiptPreviewData.length} {receiptPreviewData.length === 1 ? 'item' : 'itens'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="inline-flex p-0.5 bg-slate-100 rounded-lg border border-slate-200 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setReceiptCopies(1)}
                      className={cn('px-2.5 py-1 rounded-md cursor-pointer', receiptCopies === 1 ? 'bg-white text-[#00174b] shadow-2xs' : 'text-slate-500')}
                    >
                      1 Via
                    </button>
                    <button
                      type="button"
                      onClick={() => setReceiptCopies(2)}
                      className={cn('px-2.5 py-1 rounded-md cursor-pointer', receiptCopies === 2 ? 'bg-white text-[#00174b] shadow-2xs' : 'text-slate-500')}
                    >
                      2 Vias
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReceiptPreviewData(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100/70">
                <ReceiptA4Preview
                  student={previewStudent}
                  studentClass={previewClass}
                  institution={institution}
                  items={receiptPreviewData}
                  copies={receiptCopies}
                />
              </div>

              <div className="p-4 bg-white border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setReceiptPreviewData(null)}
                  className={cn('px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider', SYS_BTN.cancel)}
                >
                  Fechar
                </button>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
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

      {/* Portal Exclusivo de Impressão A4 Nativa */}
      {receiptPrintJob && (() => {
        const printStudent = receiptPrintJob.items[0]?.student;
        if (!printStudent) return null;
        const printClass = resolveStudentClass(printStudent);
        return createPortal(
          <div
            id="printable-receipt-portal"
            className="hidden print:flex flex-col bg-white text-black font-sans box-border"
          >
            <style dangerouslySetInnerHTML={{
              __html: `
                @media print {
                  @page {
                    size: A4 portrait;
                    margin: 0;
                  }
                }
              `
            }} />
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
    </div>
  );
}
