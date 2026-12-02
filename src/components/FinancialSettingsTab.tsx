import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  DollarSign,
  Save,
  Plus,
  Trash2,
  Calendar,
  GraduationCap,
  School,
  BookOpen,
  Database,
  RefreshCw,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Info,
  CheckCircle2,
  ArrowUpRight,
  Clock
} from 'lucide-react';
import { financialConfigService, DEFAULT_FINANCIAL_SETTINGS } from '../services/financialConfigService';
import {
  FinancialSettings,
  Course,
  Class,
  Subject,
  FinancialCourseFee,
  FinancialClassFee,
  FinancialSubjectFee,
  FinancialYearFee
} from '../types';
import { fetchAll } from '../lib/database';
import { formatCurrency, cn, normalizeClass } from '../lib/utils';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

interface FinancialSettingsTabProps {
  onNotify?: (notification: { type: 'success' | 'error'; message: string }) => void;
  onOpenDatabaseTab?: (scriptKey?: string) => void;
}

const MONTHS_SHORT = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
];

const MONTHS_FULL = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const formatCompetence = (year?: number, month?: number): string => {
  if (!year) return 'Fixo';
  return `${String(month || 1).padStart(2, '0')}/${year}`;
};

const getRuleSortKey = (effYear?: number, effMonth?: number): number => {
  if (!effYear) return 0;
  return Number(effYear) * 100 + (Number(effMonth) || 1);
};

export function FinancialSettingsTab({ onNotify, onOpenDatabaseTab }: FinancialSettingsTabProps) {
  const currentSystemYear = new Date().getFullYear();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [courses, setCourses] = useState<Course[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [settings, setSettings] = useState<FinancialSettings>(DEFAULT_FINANCIAL_SETTINGS);

  // Navegador de Ano de Referência
  const [selectedYear, setSelectedYear] = useState<number>(currentSystemYear);
  // Novo reajuste no meio do ano selecionado
  const [newMidYearMonth, setNewMidYearMonth] = useState<number>(3);
  const [newMidYearAmount, setNewMidYearAmount] = useState<number>(120);

  // Estado para adicionar nova mensalidade específica (Turma, Disciplina ou Curso)
  const [showAddFeeModal, setShowAddFeeModal] = useState(false);
  const [feeTargetType, setFeeTargetType] = useState<'class' | 'subject' | 'course'>('class');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [newFeeAmount, setNewFeeAmount] = useState<number>(100);
  const [newFeeHasValidity, setNewFeeHasValidity] = useState<boolean>(false);
  const [newFeeEffMonth, setNewFeeEffMonth] = useState<number>(1);
  const [newFeeEffYear, setNewFeeEffYear] = useState<number>(currentSystemYear);

  // Carregar dados
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [financialData, coursesData, classesData, subjectsData] = await Promise.all([
        financialConfigService.getSettings(),
        fetchAll('courses').catch(() => []),
        fetchAll('classes').catch(() => []),
        fetchAll('subjects').catch(() => [])
      ]);

      const activeCourses: Course[] = (coursesData || []).filter((c: any) => c.status !== 'Inativo');
      const normalizedClasses: Class[] = (classesData || []).map((cls: any) => normalizeClass(cls));
      const activeSubjects: Subject[] = (subjectsData || []).filter((s: any) => s.status !== 'Inativo');
      setCourses(activeCourses);
      setClasses(normalizedClasses);
      setSubjects(activeSubjects);

      const existingCourseFees = (financialData.course_fees || []).filter(
        (cf: FinancialCourseFee) => cf && cf.course_name && Number(cf.amount) > 0
      );

      const existingClassFees = (financialData.class_fees || []).filter(
        (cf: FinancialClassFee) => cf && cf.class_name && Number(cf.amount) > 0
      );

      const existingSubjectFees = (financialData.subject_fees || []).filter(
        (sf: FinancialSubjectFee) => sf && sf.subject_name && Number(sf.amount) > 0
      );

      const normalizedYearFees: FinancialYearFee[] = (financialData.year_fees || [])
        .filter((yf: any) => yf && Number(yf.year) > 0 && Number(yf.amount) > 0)
        .map((yf: any) => ({
          year: Number(yf.year),
          month: Number(yf.month) || 1,
          amount: Number(yf.amount),
          description: yf.description
        }))
        .sort((a, b) => getRuleSortKey(a.year, a.month) - getRuleSortKey(b.year, b.month));

      setSettings({
        ...financialData,
        year_fees: normalizedYearFees,
        course_fees: existingCourseFees,
        class_fees: existingClassFees,
        subject_fees: existingSubjectFees
      });
    } catch (err: any) {
      console.error('Erro ao carregar configurações financeiras:', err);
      if (onNotify) {
        onNotify({ type: 'error', message: 'Erro ao carregar dados financeiros: ' + err.message });
      }
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Salvar configurações
  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      await financialConfigService.saveSettings(settings);
      if (onNotify) {
        onNotify({
          type: 'success',
          message: 'Configurações financeiras salvas com sucesso! Valores propagados em todo o sistema.'
        });
      }
    } catch (err: any) {
      console.error('Erro ao salvar configurações financeiras:', err);
      if (onNotify) {
        onNotify({ type: 'error', message: 'Erro ao salvar configurações financeiras: ' + err.message });
      }
    } finally {
      setSaving(false);
    }
  };

  // ==========================================
  // VIGÊNCIA GERAL E REAJUSTES POR COMPETÊNCIA
  // ==========================================

  // Regra específica exatamente em Janeiro (01) do ano selecionado
  const januaryYearConfig = useMemo(() => {
    return settings.year_fees.find(
      y => Number(y.year) === selectedYear && (Number(y.month) || 1) === 1
    );
  }, [settings.year_fees, selectedYear]);

  // Regra anterior mais recente vigente antes de 01/selectedYear (herança)
  const inheritedBeforeSelectedYear = useMemo(() => {
    const startOfYearKey = selectedYear * 100 + 1;
    const prior = settings.year_fees
      .filter(y => Number(y.amount) > 0 && getRuleSortKey(y.year, y.month || 1) < startOfYearKey)
      .sort((a, b) => getRuleSortKey(b.year, b.month || 1) - getRuleSortKey(a.year, a.month || 1));
    return prior[0] || null;
  }, [settings.year_fees, selectedYear]);

  // Valor efetivo em 01/selectedYear
  const januaryEffectiveAmount = januaryYearConfig
    ? Number(januaryYearConfig.amount)
    : inheritedBeforeSelectedYear
      ? Number(inheritedBeforeSelectedYear.amount)
      : (Number(settings.default_monthly_fee) || 100);

  // Reajustes no meio do ano selecionado (meses 02 a 12)
  const midYearAdjustments = useMemo(() => {
    return settings.year_fees
      .filter(y => Number(y.year) === selectedYear && (Number(y.month) || 1) >= 2)
      .sort((a, b) => (Number(a.month) || 1) - (Number(b.month) || 1));
  }, [settings.year_fees, selectedYear]);

  // Próximo mês disponível para sugerir no formulário de reajuste do ano
  useEffect(() => {
    const usedMonths = new Set(
      settings.year_fees
        .filter(y => Number(y.year) === selectedYear)
        .map(y => Number(y.month) || 1)
    );
    const nextSuggested = [3, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12].find(m => !usedMonths.has(m)) || 3;
    setNewMidYearMonth(nextSuggested);
    setNewMidYearAmount(januaryEffectiveAmount);
  }, [selectedYear, januaryEffectiveAmount, settings.year_fees]);

  // Linha do tempo consolidada dos 12 meses do ano selecionado (ex: Jan-Fev: R$ 100 | Mar-Dez: R$ 120)
  const yearSegmentsSummary = useMemo(() => {
    const segments: Array<{ startMonth: number; endMonth: number; amount: number }> = [];
    for (let m = 1; m <= 12; m++) {
      const amount = financialConfigService.resolveFee(
        { year: selectedYear, month: m },
        settings
      );
      const last = segments[segments.length - 1];
      if (last && last.amount === amount) {
        last.endMonth = m;
      } else {
        segments.push({ startMonth: m, endMonth: m, amount });
      }
    }
    return segments;
  }, [selectedYear, settings]);

  // Atualizar valor de abertura em 01/selectedYear
  const handleUpdateJanuaryYearAmount = (newAmount: number) => {
    const val = Math.max(0, newAmount);
    setSettings(prev => {
      const existingIndex = prev.year_fees.findIndex(
        y => Number(y.year) === selectedYear && (Number(y.month) || 1) === 1
      );
      const updatedFees = [...prev.year_fees];
      if (existingIndex >= 0) {
        updatedFees[existingIndex] = { ...updatedFees[existingIndex], year: selectedYear, month: 1, amount: val };
      } else {
        updatedFees.push({ year: selectedYear, month: 1, amount: val });
      }
      updatedFees.sort((a, b) => getRuleSortKey(a.year, a.month || 1) - getRuleSortKey(b.year, b.month || 1));
      return { ...prev, year_fees: updatedFees };
    });
  };

  // Remover definição específica de 01/selectedYear (volta a herdar vigência anterior / padrão)
  const handleResetJanuaryYearAmount = () => {
    setSettings(prev => ({
      ...prev,
      year_fees: prev.year_fees.filter(
        y => !(Number(y.year) === selectedYear && (Number(y.month) || 1) === 1)
      )
    }));
  };

  // Adicionar ou atualizar um reajuste em mês específico dentro de selectedYear
  const handleAddMidYearAdjustment = () => {
    const monthNum = Math.min(12, Math.max(2, Number(newMidYearMonth) || 2));
    const val = Math.max(0, Number(newMidYearAmount) || 0);
    if (val <= 0) {
      if (onNotify) {
        onNotify({ type: 'error', message: 'Informe um valor maior que zero para o reajuste.' });
      }
      return;
    }

    setSettings(prev => {
      const filtered = prev.year_fees.filter(
        y => !(Number(y.year) === selectedYear && (Number(y.month) || 1) === monthNum)
      );
      const updatedFees = [
        ...filtered,
        { year: selectedYear, month: monthNum, amount: val }
      ].sort((a, b) => getRuleSortKey(a.year, a.month || 1) - getRuleSortKey(b.year, b.month || 1));
      return { ...prev, year_fees: updatedFees };
    });

    if (onNotify) {
      onNotify({
        type: 'success',
        message: `Reajuste programado a partir de ${String(monthNum).padStart(2, '0')}/${selectedYear}: ${formatCurrency(val)}. Meses anteriores permanecem com o valor vigente anterior.`
      });
    }
  };

  const handleUpdateMidYearAmount = (monthNum: number, newAmount: number) => {
    const val = Math.max(0, newAmount);
    setSettings(prev => ({
      ...prev,
      year_fees: prev.year_fees.map(y =>
        Number(y.year) === selectedYear && (Number(y.month) || 1) === monthNum
          ? { ...y, amount: val }
          : y
      )
    }));
  };

  const handleRemoveYearFeeEntry = (yearNum: number, monthNum: number) => {
    setSettings(prev => ({
      ...prev,
      year_fees: prev.year_fees.filter(
        y => !(Number(y.year) === yearNum && (Number(y.month) || 1) === monthNum)
      )
    }));
  };

  // ==========================================
  // VALORES ESPECÍFICOS POR TURMA, DISCIPLINA OU CURSO (COM VIGÊNCIA OPCIONAL)
  // ==========================================

  const prevAmountFallback = () => settings.default_monthly_fee || 100;

  const handleOpenAddFeeModal = () => {
    if (classes.length > 0) {
      setFeeTargetType('class');
      setSelectedClassId(classes[0].id);
    } else if (subjects.length > 0) {
      setFeeTargetType('subject');
      setSelectedSubjectId(subjects[0].id);
    } else if (courses.length > 0) {
      setFeeTargetType('course');
      setSelectedCourseId(courses[0].id);
    } else {
      setFeeTargetType('class');
      setSelectedClassId('');
      setSelectedSubjectId('');
      setSelectedCourseId('');
    }
    setNewFeeAmount(januaryEffectiveAmount);
    setNewFeeHasValidity(false);
    setNewFeeEffMonth(1);
    setNewFeeEffYear(selectedYear);
    setShowAddFeeModal(true);
  };

  const handleAddFee = () => {
    const amountVal = Number(newFeeAmount) || prevAmountFallback();
    const effYear = newFeeHasValidity ? (Number(newFeeEffYear) || selectedYear) : undefined;
    const effMonth = newFeeHasValidity ? Math.min(12, Math.max(1, Number(newFeeEffMonth) || 1)) : undefined;
    const validityLabel = effYear ? ` a partir de ${formatCompetence(effYear, effMonth)}` : ' (valor fixo)';

    if (feeTargetType === 'class') {
      const classObj = classes.find(c => c.id === selectedClassId);
      if (!classObj && !selectedClassId) {
        if (onNotify) onNotify({ type: 'error', message: 'Selecione uma turma para atribuir a mensalidade.' });
        return;
      }

      const className = classObj ? classObj.name : 'Turma';
      const classId = classObj ? classObj.id : undefined;

      setSettings(prev => {
        const filtered = (prev.class_fees || []).filter(c => {
          const sameTarget = (classId && c.class_id === classId) || (!classId && c.class_name === className);
          const sameCompetence = (c.effective_year || undefined) === effYear && (c.effective_month || undefined) === effMonth;
          return !(sameTarget && sameCompetence);
        });
        const nextList: FinancialClassFee[] = [
          ...filtered,
          {
            class_id: classId,
            class_name: className,
            amount: amountVal,
            ...(effYear ? { effective_year: effYear, effective_month: effMonth } : {})
          }
        ].sort((a, b) => {
          const nameCmp = (a.class_name || '').localeCompare(b.class_name || '', 'pt-BR');
          if (nameCmp !== 0) return nameCmp;
          return getRuleSortKey(a.effective_year, a.effective_month) - getRuleSortKey(b.effective_year, b.effective_month);
        });

        return { ...prev, class_fees: nextList };
      });

      setShowAddFeeModal(false);
      if (onNotify) {
        onNotify({
          type: 'success',
          message: `Mensalidade de ${formatCurrency(amountVal)} atribuída à turma "${className}"${validityLabel}.`
        });
      }
    } else if (feeTargetType === 'subject') {
      const subObj = subjects.find(s => s.id === selectedSubjectId);
      if (!subObj && !selectedSubjectId) {
        if (onNotify) onNotify({ type: 'error', message: 'Selecione uma disciplina para atribuir a mensalidade.' });
        return;
      }

      const subjectName = subObj ? subObj.name : 'Disciplina';
      const subjectId = subObj ? subObj.id : undefined;

      setSettings(prev => {
        const filtered = (prev.subject_fees || []).filter(s => {
          const sameTarget = (subjectId && s.subject_id === subjectId) || (!subjectId && s.subject_name === subjectName);
          const sameCompetence = (s.effective_year || undefined) === effYear && (s.effective_month || undefined) === effMonth;
          return !(sameTarget && sameCompetence);
        });
        const nextList: FinancialSubjectFee[] = [
          ...filtered,
          {
            subject_id: subjectId,
            subject_name: subjectName,
            amount: amountVal,
            ...(effYear ? { effective_year: effYear, effective_month: effMonth } : {})
          }
        ].sort((a, b) => {
          const nameCmp = (a.subject_name || '').localeCompare(b.subject_name || '', 'pt-BR');
          if (nameCmp !== 0) return nameCmp;
          return getRuleSortKey(a.effective_year, a.effective_month) - getRuleSortKey(b.effective_year, b.effective_month);
        });

        return { ...prev, subject_fees: nextList };
      });

      setShowAddFeeModal(false);
      if (onNotify) {
        onNotify({
          type: 'success',
          message: `Mensalidade de ${formatCurrency(amountVal)} atribuída à disciplina "${subjectName}"${validityLabel}.`
        });
      }
    } else {
      const courseObj = courses.find(c => c.id === selectedCourseId);
      if (!courseObj && !selectedCourseId) {
        if (onNotify) onNotify({ type: 'error', message: 'Selecione um curso para atribuir a mensalidade.' });
        return;
      }

      const courseName = courseObj ? courseObj.name : 'Curso';
      const courseId = courseObj ? courseObj.id : undefined;

      setSettings(prev => {
        const filtered = (prev.course_fees || []).filter(c => {
          const sameTarget = (courseId && c.course_id === courseId) || (!courseId && c.course_name === courseName);
          const sameCompetence = (c.effective_year || undefined) === effYear && (c.effective_month || undefined) === effMonth;
          return !(sameTarget && sameCompetence);
        });
        const nextList: FinancialCourseFee[] = [
          ...filtered,
          {
            course_id: courseId,
            course_name: courseName,
            amount: amountVal,
            ...(effYear ? { effective_year: effYear, effective_month: effMonth } : {})
          }
        ].sort((a, b) => {
          const nameCmp = (a.course_name || '').localeCompare(b.course_name || '', 'pt-BR');
          if (nameCmp !== 0) return nameCmp;
          return getRuleSortKey(a.effective_year, a.effective_month) - getRuleSortKey(b.effective_year, b.effective_month);
        });

        return { ...prev, course_fees: nextList };
      });

      setShowAddFeeModal(false);
      if (onNotify) {
        onNotify({
          type: 'success',
          message: `Mensalidade de ${formatCurrency(amountVal)} atribuída ao curso "${courseName}"${validityLabel}.`
        });
      }
    }
  };

  // Atualizar valor/vigência de uma turma
  const handleUpdateClassFee = (index: number, patch: Partial<FinancialClassFee>) => {
    setSettings(prev => {
      const copy = [...(prev.class_fees || [])];
      copy[index] = { ...copy[index], ...patch };
      return { ...prev, class_fees: copy };
    });
  };

  const handleRemoveClassFee = (index: number) => {
    const removed = (settings.class_fees || [])[index];
    setSettings(prev => ({
      ...prev,
      class_fees: (prev.class_fees || []).filter((_, i) => i !== index)
    }));
    if (onNotify && removed?.class_name) {
      onNotify({
        type: 'success',
        message: `Regra da turma "${removed.class_name}" removida. Aplicará a regra vigente anterior ou padrão.`
      });
    }
  };

  // Atualizar valor/vigência de uma disciplina
  const handleUpdateSubjectFee = (index: number, patch: Partial<FinancialSubjectFee>) => {
    setSettings(prev => {
      const copy = [...(prev.subject_fees || [])];
      copy[index] = { ...copy[index], ...patch };
      return { ...prev, subject_fees: copy };
    });
  };

  const handleRemoveSubjectFee = (index: number) => {
    const removed = (settings.subject_fees || [])[index];
    setSettings(prev => ({
      ...prev,
      subject_fees: (prev.subject_fees || []).filter((_, i) => i !== index)
    }));
    if (onNotify && removed?.subject_name) {
      onNotify({
        type: 'success',
        message: `Regra da disciplina "${removed.subject_name}" removida. Aplicará a regra vigente anterior ou padrão.`
      });
    }
  };

  // Atualizar valor/vigência de um curso
  const handleUpdateCourseFee = (index: number, patch: Partial<FinancialCourseFee>) => {
    setSettings(prev => {
      const copy = [...prev.course_fees];
      copy[index] = { ...copy[index], ...patch };
      return { ...prev, course_fees: copy };
    });
  };

  const handleRemoveCourseFee = (index: number) => {
    const removed = settings.course_fees[index];
    setSettings(prev => ({
      ...prev,
      course_fees: prev.course_fees.filter((_, i) => i !== index)
    }));
    if (onNotify && removed?.course_name) {
      onNotify({
        type: 'success',
        message: `Regra do curso "${removed.course_name}" removida. Aplicará a regra vigente anterior ou padrão.`
      });
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
        <RefreshCw className="animate-spin text-emerald-600 mx-auto mb-3" size={28} />
        <p className="text-sm font-bold text-slate-700">Carregando parâmetros financeiros do sistema...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho do Módulo Financeiro */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100 shrink-0">
            <DollarSign size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-lg font-black text-slate-900 tracking-tight">
                Valores Padrão de Contribuição e Mensalidades
              </h3>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                Vigência por Competência
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl leading-relaxed">
              Defina os valores por <strong>Vigência (Mês/Ano)</strong> e atribua regras ou reajustes específicos por <strong>Turma, Disciplina ou Curso</strong>. Meses anteriores a um reajuste preservam automaticamente o valor vigente até aquela competência.
            </p>
          </div>
        </div>

        <button
          type="button"
          title="Salvar todas as definições e valores financeiros"
          onClick={() => handleSave()}
          disabled={saving}
          className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-black flex items-center gap-2 transition-all shadow-xs active:scale-95 text-xs uppercase tracking-wider shrink-0 cursor-pointer self-start sm:self-center"
        >
          {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
          <span>{saving ? 'Gravando...' : 'Salvar Alterações'}</span>
        </button>
      </div>

      {/* Banner Informativo de Propagação */}
      <div className="bg-emerald-50/70 border border-emerald-200/90 rounded-2xl p-4 text-xs text-emerald-950 flex items-start gap-3">
        <ShieldCheck size={18} className="text-emerald-700 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold text-emerald-900">
            Propagação Cronológica e Hierarquia de Valores
          </p>
          <p className="text-emerald-800/90 leading-relaxed">
            Cada parcela (ex.: <strong>02/2027</strong> vs <strong>03/2027</strong>) utiliza a regra mais recente vigente até aquele mês respeitando a prioridade: <strong>Turma &gt; Disciplina &gt; Curso &gt; Vigência Geral (Mês/Ano) &gt; Base Global</strong>. Reajustes futuros ou no meio do ano não alteram meses anteriores.
          </p>
        </div>
      </div>

      {/* Seção 1: Valor Base Global */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <DollarSign size={18} className="text-emerald-600" />
            <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
              1. Mensalidade Padrão Global (Base Institucional)
            </h4>
          </div>
          <span className="text-[11px] text-slate-400 font-medium">Fallback Institucional</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Valor Mensal Base (R$)
            </label>
            <div className="relative">
              <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">R$</span>
              <input
                type="number"
                min="0"
                step="5"
                title="Valor padrão global da mensalidade quando não houver vigência ou regra específica"
                value={settings.default_monthly_fee}
                onChange={(e) => setSettings(prev => ({ ...prev, default_monthly_fee: Number(e.target.value) || 0 }))}
                className="w-full h-10 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
            <p className="text-[10px] text-slate-400 mt-1">Aplicado quando não houver valor anterior vigente por competência ou regra específica.</p>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Dia de Vencimento Padrão
            </label>
            <div className="relative">
              <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">Dia</span>
              <input
                type="number"
                min="1"
                max="31"
                title="Dia do mês de vencimento padrão das contribuições"
                value={settings.due_day || 10}
                onChange={(e) => setSettings(prev => ({ ...prev, due_day: Number(e.target.value) || 10 }))}
                className="w-full h-10 pl-11 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
            <p className="text-[10px] text-slate-400 mt-1">Dia do mês para cálculo de parcelas a vencer.</p>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Multa / Juros Decorrentes (%)
            </label>
            <div className="relative">
              <span className="absolute right-3 top-2.5 text-xs font-bold text-slate-400">%</span>
              <input
                type="number"
                min="0"
                step="0.5"
                title="Percentual de multa ou juros exibido para atrasos"
                value={settings.late_fee_percentage || 0}
                onChange={(e) => setSettings(prev => ({ ...prev, late_fee_percentage: Number(e.target.value) || 0 }))}
                className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
            <p className="text-[10px] text-slate-400 mt-1">Informativo para emissão de carnês e recibos.</p>
          </div>
        </div>
      </div>

      {/* Seção 2: Vigência Geral por Competência (Mês/Ano) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Calendar size={18} className="text-amber-600" />
            <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
              2. Vigência Geral e Reajustes por Mês/Ano
            </h4>
          </div>
          <span className="text-[11px] text-slate-400 font-medium">
            Programe reajustes a partir de qualquer mês
          </span>
        </div>

        <p className="text-xs text-slate-500">
          Defina o valor inicial de cada ano ou programe um reajuste a partir de um mês específico (ex.: <strong>03/{selectedYear}</strong>). Meses anteriores mantêm automaticamente o valor vigente anterior até a data do reajuste.
        </p>

        {/* Card Central com Navegador de Ano + Vigência de Abertura + Reajustes no Ano */}
        <div className="bg-gradient-to-br from-amber-50/60 via-slate-50 to-white rounded-2xl border border-amber-200/80 p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-6">
            {/* Bloco de Navegação do Ano */}
            <div className="flex flex-col items-center sm:items-start gap-2">
              <span className="text-[10px] font-black text-amber-800 uppercase tracking-wider">
                Ano em Edição
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedYear(prev => prev - 1)}
                  className="w-10 h-10 rounded-xl bg-white hover:bg-amber-100/70 text-slate-700 hover:text-amber-900 border border-slate-200 hover:border-amber-300 flex items-center justify-center transition-all shadow-xs active:scale-95 cursor-pointer"
                  title="Ano Anterior"
                >
                  <ChevronLeft size={20} />
                </button>

                <input
                  type="number"
                  min="2000"
                  max="2099"
                  title="Digite o ano letivo de referência para configurar a mensalidade"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value) || currentSystemYear)}
                  className="w-28 h-10 text-center font-black text-xl text-slate-900 bg-white border border-amber-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 shadow-xs"
                />

                <button
                  type="button"
                  onClick={() => setSelectedYear(prev => prev + 1)}
                  className="w-10 h-10 rounded-xl bg-white hover:bg-amber-100/70 text-slate-700 hover:text-amber-900 border border-slate-200 hover:border-amber-300 flex items-center justify-center transition-all shadow-xs active:scale-95 cursor-pointer"
                  title="Próximo Ano"
                >
                  <ChevronRight size={20} />
                </button>

                {selectedYear !== currentSystemYear && (
                  <button
                    type="button"
                    onClick={() => setSelectedYear(currentSystemYear)}
                    className="px-2.5 py-2 text-[11px] font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-xl transition-all cursor-pointer shadow-2xs"
                    title="Ir para o ano atual"
                  >
                    Ano Atual ({currentSystemYear})
                  </button>
                )}
              </div>

              <div className="text-[11px] text-slate-500 mt-0.5">
                {januaryYearConfig ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                    <CheckCircle2 size={13} /> Valor inicial definido em 01/{selectedYear}
                  </span>
                ) : inheritedBeforeSelectedYear ? (
                  <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                    <Clock size={13} /> 01/{selectedYear} herdando vigência de {formatCompetence(inheritedBeforeSelectedYear.year, inheritedBeforeSelectedYear.month)} ({formatCurrency(inheritedBeforeSelectedYear.amount)})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                    <Info size={13} className="text-slate-400" /> Herdando padrão institucional ({formatCurrency(settings.default_monthly_fee)})
                  </span>
                )}
              </div>
            </div>

            {/* Valor em Janeiro / Abertura de selectedYear */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex-1 max-w-xl">
              <div className="flex-1 min-w-0">
                <label className="block text-[11px] font-black text-slate-700 uppercase tracking-wider mb-1">
                  Valor Base em Janeiro (01/{selectedYear})
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs font-bold text-amber-600">R$</span>
                  <input
                    type="number"
                    min="0"
                    step="5"
                    title={`Definir valor vigente a partir de Janeiro de ${selectedYear}`}
                    value={januaryEffectiveAmount}
                    onChange={(e) => handleUpdateJanuaryYearAmount(Number(e.target.value) || 0)}
                    className="w-full h-10 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-base font-black text-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 shadow-2xs"
                  />
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Aplica-se a partir de 01/{selectedYear} e à Taxa de Matrícula do ano até surgir um reajuste posterior.
                </span>
              </div>

              {januaryYearConfig && (
                <button
                  type="button"
                  onClick={handleResetJanuaryYearAmount}
                  className="px-3 py-2 text-[11px] font-bold text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-xl border border-slate-200 transition-colors flex items-center gap-1.5 self-end sm:self-center cursor-pointer shrink-0"
                  title={`Remover ajuste de 01/${selectedYear} (voltará a herdar vigência anterior)`}
                >
                  <RotateCcw size={13} />
                  <span>Redefinir</span>
                </button>
              )}
            </div>
          </div>

          {/* Sub-painel de Reajustes no meio do ano */}
          <div className="bg-white rounded-xl border border-amber-200/70 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h5 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Clock size={14} className="text-amber-600" />
                  <span>Reajustes Programados em {selectedYear}</span>
                </h5>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Exemplo: se o reajuste entrar em vigor em <strong>03/{selectedYear}</strong>, Janeiro e Fevereiro continuarão em {formatCurrency(januaryEffectiveAmount)}.
                </p>
              </div>
            </div>

            {/* Formulário rápido para inserir reajuste no meio do ano */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end bg-slate-50/80 p-3 rounded-xl border border-slate-200/80">
              <div className="sm:col-span-5">
                <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  A partir do Mês
                </label>
                <select
                  title="Selecione o mês em que o novo valor entra em vigor"
                  value={newMidYearMonth}
                  onChange={(e) => setNewMidYearMonth(Number(e.target.value) || 2)}
                  className="w-full h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:border-amber-500"
                >
                  {MONTHS_FULL.slice(1).map((mName, idx) => {
                    const monthVal = idx + 2;
                    return (
                      <option key={monthVal} value={monthVal}>
                        {String(monthVal).padStart(2, '0')} - {mName}/{selectedYear}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Novo Valor (R$)
                </label>
                <div className="relative">
                  <span className="absolute left-2.5 top-2 text-xs font-bold text-amber-600">R$</span>
                  <input
                    type="number"
                    min="0"
                    step="5"
                    title="Novo valor vigente a partir do mês selecionado"
                    value={newMidYearAmount}
                    onChange={(e) => setNewMidYearAmount(Number(e.target.value) || 0)}
                    className="w-full h-9 pl-8 pr-2.5 bg-white border border-slate-200 rounded-lg text-xs font-black text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="sm:col-span-3">
                <button
                  type="button"
                  onClick={handleAddMidYearAdjustment}
                  className="w-full h-9 px-3 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                >
                  <Plus size={14} />
                  <span>Aplicar Vigência</span>
                </button>
              </div>
            </div>

            {/* Lista dos reajustes em selectedYear */}
            {midYearAdjustments.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {midYearAdjustments.map((adj) => {
                  const mNum = Number(adj.month) || 2;
                  return (
                    <div
                      key={`${adj.year}-${mNum}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 bg-amber-50/70 border border-amber-200 rounded-xl"
                    >
                      <div className="min-w-0">
                        <span className="text-[11px] font-black text-amber-900 block">
                          A partir de {String(mNum).padStart(2, '0')}/{selectedYear}
                        </span>
                        <span className="text-[10px] text-amber-700 font-medium block">
                          {MONTHS_FULL[mNum - 1]} em diante
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="relative w-24">
                          <span className="absolute left-2 top-1.5 text-[11px] font-bold text-slate-400">R$</span>
                          <input
                            type="number"
                            min="0"
                            step="5"
                            value={adj.amount}
                            onChange={(e) => handleUpdateMidYearAmount(mNum, Number(e.target.value) || 0)}
                            className="w-full pl-7 pr-1.5 py-1 bg-white border border-amber-300 rounded-lg text-xs font-black text-right text-amber-900 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveYearFeeEntry(selectedYear, mNum)}
                          title={`Remover reajuste de ${String(mNum).padStart(2, '0')}/${selectedYear}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Resumo visual das faixas vigentes no ano */}
            <div className="pt-2 border-t border-slate-100 flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                Vigência em {selectedYear}:
              </span>
              {yearSegmentsSummary.map((seg, idx) => {
                const label =
                  seg.startMonth === seg.endMonth
                    ? `${MONTHS_SHORT[seg.startMonth - 1]}/${selectedYear}`
                    : `${MONTHS_SHORT[seg.startMonth - 1]}–${MONTHS_SHORT[seg.endMonth - 1]}/${selectedYear}`;
                return (
                  <span
                    key={`${seg.startMonth}-${seg.endMonth}`}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-[11px] font-bold border",
                      idx === 0
                        ? "bg-slate-100 text-slate-800 border-slate-200"
                        : "bg-emerald-50 text-emerald-800 border-emerald-200"
                    )}
                  >
                    {label}: {formatCurrency(seg.amount)}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Atalhos rápidos para todas as vigências gravadas na linha do tempo */}
          {settings.year_fees.length > 0 && (
            <div className="pt-2 border-t border-amber-200/50 flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Marcos de vigência gravados:
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {settings.year_fees.map(yf => {
                  const mNum = Number(yf.month) || 1;
                  const isCurrentYear = yf.year === selectedYear;
                  return (
                    <button
                      key={`${yf.year}-${mNum}`}
                      type="button"
                      title={`Selecionar o ano ${yf.year} para edição`}
                      onClick={() => setSelectedYear(yf.year)}
                      className={cn(
                        "px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs",
                        isCurrentYear
                          ? "bg-amber-600 text-white shadow-xs"
                          : "bg-white text-slate-700 hover:bg-amber-100/70 border border-slate-200"
                      )}
                    >
                      <span>{formatCompetence(yf.year, mNum)}:</span>
                      <span className={cn(isCurrentYear ? "text-amber-100" : "text-amber-700")}>
                        {formatCurrency(yf.amount)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Seção 3: Valores Específicos por Turma, Disciplina ou Curso */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <GraduationCap size={18} className="text-blue-600" />
            <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
              3. Mensalidades e Reajustes por Turma, Disciplina ou Curso
            </h4>
          </div>

          <button
            type="button"
            title="Adicionar valor ou reajuste diferenciado para turma, disciplina ou curso"
            onClick={handleOpenAddFeeModal}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-95"
          >
            <Plus size={14} />
            <span>Adicionar Novo Valor / Reajuste</span>
          </button>
        </div>

        <p className="text-xs text-slate-500">
          Atribua valores fixos ou com <strong>vigência a partir de Mês/Ano</strong> diretamente para uma <strong>Turma</strong>, <strong>Disciplina</strong> ou <strong>Curso</strong>. Você pode cadastrar mais de uma vigência para o mesmo item para refletir reajustes programados sem afetar os meses anteriores.
        </p>

        {/* Banner informativo da regra de valor padrão */}
        <div className="bg-blue-50/70 border border-blue-200/90 rounded-xl p-3.5 flex items-start gap-2.5">
          <Info size={16} className="text-blue-600 shrink-0 mt-0.5" />
          <p className="text-xs text-blue-900 leading-relaxed">
            <strong>Regra Fundamental do Sistema:</strong> Para cada competência (Mês/Ano), aplica-se a regra específica mais recente já vigente até aquele mês (<em>Turma &gt; Disciplina &gt; Curso</em>). Quando não houver regra específica ativa no mês consultado, o sistema aplica automaticamente a <strong>Vigência Geral</strong> ({selectedYear}: início em <strong>{formatCurrency(januaryEffectiveAmount)}</strong> / Base Global: <strong>{formatCurrency(settings.default_monthly_fee)}</strong>).
          </p>
        </div>

        {(!settings.class_fees || settings.class_fees.length === 0) &&
         (!settings.subject_fees || settings.subject_fees.length === 0) &&
         (!settings.course_fees || settings.course_fees.length === 0) ? (
          <div className="p-8 bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-center space-y-2">
            <GraduationCap size={28} className="mx-auto text-slate-300" />
            <p className="text-xs font-bold text-slate-600">
              Nenhuma turma, disciplina ou curso com valor de contribuição diferenciado
            </p>
            <p className="text-[11px] text-slate-400 max-w-md mx-auto">
              Todas as turmas e disciplinas estão utilizando a Vigência Geral ({selectedYear}: início em {formatCurrency(januaryEffectiveAmount)}). Clique em &quot;Adicionar Novo Valor / Reajuste&quot; para configurar exceções ou reajustes específicos.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Mensalidades específicas de Turmas */}
            {(settings.class_fees || []).map((cf, index) => (
              <div
                key={`class-${cf.class_id || cf.class_name}-${cf.effective_year || 'fixo'}-${cf.effective_month || 0}-${index}`}
                className="p-4 bg-emerald-50/50 hover:bg-emerald-50 rounded-xl border border-emerald-200/80 flex flex-col gap-3 transition-all shadow-xs"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 font-black text-xs flex items-center justify-center shrink-0">
                      <School size={18} />
                    </div>
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900 block truncate text-xs sm:text-sm" title={cf.class_name}>
                        {cf.class_name}
                      </span>
                      <span className="text-[10px] font-black text-emerald-700 block uppercase tracking-wide">
                        Turma • {cf.effective_year ? `Vigente a partir de ${formatCompetence(cf.effective_year, cf.effective_month)}` : 'Valor Fixo'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="relative w-28 shrink-0">
                      <span className="absolute left-2.5 top-1.5 text-xs text-slate-400 font-bold">R$</span>
                      <input
                        type="number"
                        min="0"
                        step="5"
                        title={`Ajustar valor da mensalidade para a turma ${cf.class_name}`}
                        value={cf.amount}
                        onChange={(e) => handleUpdateClassFee(index, { amount: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full pl-8 pr-2 py-1 text-right font-black text-emerald-800 bg-white border border-emerald-300 rounded-lg text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none transition-all shadow-2xs"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveClassFee(index)}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      title="Excluir esta regra da turma"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-emerald-200/60 flex-wrap text-[11px]">
                  <span className="font-bold text-emerald-800">Vigência:</span>
                  <select
                    title="Tipo de vigência desta regra"
                    value={cf.effective_year ? 'dated' : 'fixed'}
                    onChange={(e) => {
                      if (e.target.value === 'fixed') {
                        handleUpdateClassFee(index, { effective_year: undefined, effective_month: undefined });
                      } else {
                        handleUpdateClassFee(index, { effective_year: selectedYear, effective_month: 1 });
                      }
                    }}
                    className="h-7 px-2 bg-white border border-emerald-200 rounded-lg font-semibold text-slate-700 outline-none"
                  >
                    <option value="fixed">Fixo (qualquer mês)</option>
                    <option value="dated">A partir de Mês/Ano</option>
                  </select>

                  {cf.effective_year && (
                    <>
                      <select
                        title="Mês de início da vigência"
                        value={cf.effective_month || 1}
                        onChange={(e) => handleUpdateClassFee(index, { effective_month: Number(e.target.value) || 1 })}
                        className="h-7 px-2 bg-white border border-emerald-200 rounded-lg font-bold text-slate-800 outline-none"
                      >
                        {MONTHS_SHORT.map((mName, mIdx) => (
                          <option key={mIdx + 1} value={mIdx + 1}>
                            {String(mIdx + 1).padStart(2, '0')} - {mName}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="2000"
                        max="2099"
                        title="Ano de início da vigência"
                        value={cf.effective_year}
                        onChange={(e) => handleUpdateClassFee(index, { effective_year: Number(e.target.value) || selectedYear })}
                        className="w-16 h-7 px-2 text-center bg-white border border-emerald-200 rounded-lg font-bold text-slate-800 outline-none"
                      />
                    </>
                  )}
                </div>
              </div>
            ))}

            {/* Mensalidades específicas de Disciplinas */}
            {(settings.subject_fees || []).map((sf, index) => (
              <div
                key={`subject-${sf.subject_id || sf.subject_name}-${sf.effective_year || 'fixo'}-${sf.effective_month || 0}-${index}`}
                className="p-4 bg-purple-50/50 hover:bg-purple-50 rounded-xl border border-purple-200/80 flex flex-col gap-3 transition-all shadow-xs"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-800 font-black text-xs flex items-center justify-center shrink-0">
                      <BookOpen size={18} />
                    </div>
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900 block truncate text-xs sm:text-sm" title={sf.subject_name}>
                        {sf.subject_name}
                      </span>
                      <span className="text-[10px] font-black text-purple-700 block uppercase tracking-wide">
                        Disciplina • {sf.effective_year ? `Vigente a partir de ${formatCompetence(sf.effective_year, sf.effective_month)}` : 'Valor Fixo'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="relative w-28 shrink-0">
                      <span className="absolute left-2.5 top-1.5 text-xs text-slate-400 font-bold">R$</span>
                      <input
                        type="number"
                        min="0"
                        step="5"
                        title={`Ajustar valor da mensalidade para a disciplina ${sf.subject_name}`}
                        value={sf.amount}
                        onChange={(e) => handleUpdateSubjectFee(index, { amount: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full pl-8 pr-2 py-1 text-right font-black text-purple-800 bg-white border border-purple-300 rounded-lg text-sm focus:border-purple-500 focus:ring-1 focus:ring-purple-500 outline-none transition-all shadow-2xs"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveSubjectFee(index)}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      title="Excluir esta regra da disciplina"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-purple-200/60 flex-wrap text-[11px]">
                  <span className="font-bold text-purple-800">Vigência:</span>
                  <select
                    title="Tipo de vigência desta regra"
                    value={sf.effective_year ? 'dated' : 'fixed'}
                    onChange={(e) => {
                      if (e.target.value === 'fixed') {
                        handleUpdateSubjectFee(index, { effective_year: undefined, effective_month: undefined });
                      } else {
                        handleUpdateSubjectFee(index, { effective_year: selectedYear, effective_month: 1 });
                      }
                    }}
                    className="h-7 px-2 bg-white border border-purple-200 rounded-lg font-semibold text-slate-700 outline-none"
                  >
                    <option value="fixed">Fixo (qualquer mês)</option>
                    <option value="dated">A partir de Mês/Ano</option>
                  </select>

                  {sf.effective_year && (
                    <>
                      <select
                        title="Mês de início da vigência"
                        value={sf.effective_month || 1}
                        onChange={(e) => handleUpdateSubjectFee(index, { effective_month: Number(e.target.value) || 1 })}
                        className="h-7 px-2 bg-white border border-purple-200 rounded-lg font-bold text-slate-800 outline-none"
                      >
                        {MONTHS_SHORT.map((mName, mIdx) => (
                          <option key={mIdx + 1} value={mIdx + 1}>
                            {String(mIdx + 1).padStart(2, '0')} - {mName}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="2000"
                        max="2099"
                        title="Ano de início da vigência"
                        value={sf.effective_year}
                        onChange={(e) => handleUpdateSubjectFee(index, { effective_year: Number(e.target.value) || selectedYear })}
                        className="w-16 h-7 px-2 text-center bg-white border border-purple-200 rounded-lg font-bold text-slate-800 outline-none"
                      />
                    </>
                  )}
                </div>
              </div>
            ))}

            {/* Mensalidades específicas de Cursos */}
            {(settings.course_fees || []).map((cf, index) => (
              <div
                key={`course-${cf.course_id || cf.course_name}-${cf.effective_year || 'fixo'}-${cf.effective_month || 0}-${index}`}
                className="p-4 bg-slate-50 hover:bg-slate-100/60 rounded-xl border border-slate-200 flex flex-col gap-3 transition-all shadow-xs"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-800 font-black text-xs flex items-center justify-center shrink-0">
                      <GraduationCap size={18} />
                    </div>
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900 block truncate text-xs sm:text-sm" title={cf.course_name}>
                        {cf.course_name}
                      </span>
                      <span className="text-[10px] font-semibold text-blue-600 block uppercase tracking-wide">
                        Curso • {cf.effective_year ? `Vigente a partir de ${formatCompetence(cf.effective_year, cf.effective_month)}` : 'Valor Fixo'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="relative w-28 shrink-0">
                      <span className="absolute left-2.5 top-1.5 text-xs text-slate-400 font-bold">R$</span>
                      <input
                        type="number"
                        min="0"
                        step="5"
                        title={`Ajustar valor da mensalidade para o curso ${cf.course_name}`}
                        value={cf.amount}
                        onChange={(e) => handleUpdateCourseFee(index, { amount: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full pl-8 pr-2 py-1 text-right font-black text-blue-700 bg-white border border-slate-200 rounded-lg text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all shadow-2xs"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveCourseFee(index)}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      title="Excluir esta regra do curso"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-200/80 flex-wrap text-[11px]">
                  <span className="font-bold text-blue-800">Vigência:</span>
                  <select
                    title="Tipo de vigência desta regra"
                    value={cf.effective_year ? 'dated' : 'fixed'}
                    onChange={(e) => {
                      if (e.target.value === 'fixed') {
                        handleUpdateCourseFee(index, { effective_year: undefined, effective_month: undefined });
                      } else {
                        handleUpdateCourseFee(index, { effective_year: selectedYear, effective_month: 1 });
                      }
                    }}
                    className="h-7 px-2 bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 outline-none"
                  >
                    <option value="fixed">Fixo (qualquer mês)</option>
                    <option value="dated">A partir de Mês/Ano</option>
                  </select>

                  {cf.effective_year && (
                    <>
                      <select
                        title="Mês de início da vigência"
                        value={cf.effective_month || 1}
                        onChange={(e) => handleUpdateCourseFee(index, { effective_month: Number(e.target.value) || 1 })}
                        className="h-7 px-2 bg-white border border-slate-200 rounded-lg font-bold text-slate-800 outline-none"
                      >
                        {MONTHS_SHORT.map((mName, mIdx) => (
                          <option key={mIdx + 1} value={mIdx + 1}>
                            {String(mIdx + 1).padStart(2, '0')} - {mName}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="2000"
                        max="2099"
                        title="Ano de início da vigência"
                        value={cf.effective_year}
                        onChange={(e) => handleUpdateCourseFee(index, { effective_year: Number(e.target.value) || selectedYear })}
                        className="w-16 h-7 px-2 text-center bg-white border border-slate-200 rounded-lg font-bold text-slate-800 outline-none"
                      />
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal / Diálogo: Adicionar Novo Valor de Mensalidade por Turma, Disciplina ou Curso */}
      {showAddFeeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-xl p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                  <DollarSign size={16} />
                </div>
                <h4 className="text-sm font-black text-slate-900">
                  Nova Mensalidade / Reajuste Específico
                </h4>
              </div>
              <button
                type="button"
                title="Fechar janela de nova mensalidade"
                onClick={() => setShowAddFeeModal(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Escolha o alvo (<strong>Turma</strong>, <strong>Disciplina</strong> ou <strong>Curso</strong>) e defina se o valor é fixo ou entra em vigor a partir de uma competência (Mês/Ano).
            </p>

            {/* Alternador de Tipo: Turma, Disciplina ou Curso */}
            <div className="flex items-center p-1 bg-slate-100 rounded-xl gap-1">
              <button
                type="button"
                title="Definir valor específico para uma turma"
                onClick={() => {
                  setFeeTargetType('class');
                  if (!selectedClassId && classes.length > 0) setSelectedClassId(classes[0].id);
                }}
                className={cn(
                  "flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                  feeTargetType === 'class'
                    ? "bg-white text-emerald-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <School size={14} className={feeTargetType === 'class' ? "text-emerald-600" : ""} />
                <span>Por Turma</span>
              </button>

              <button
                type="button"
                title="Definir valor específico para uma disciplina"
                onClick={() => {
                  setFeeTargetType('subject');
                  if (!selectedSubjectId && subjects.length > 0) setSelectedSubjectId(subjects[0].id);
                }}
                className={cn(
                  "flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                  feeTargetType === 'subject'
                    ? "bg-white text-purple-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <BookOpen size={14} className={feeTargetType === 'subject' ? "text-purple-600" : ""} />
                <span>Por Disciplina</span>
              </button>

              <button
                type="button"
                title="Definir valor específico para um curso"
                onClick={() => {
                  setFeeTargetType('course');
                  if (!selectedCourseId && courses.length > 0) setSelectedCourseId(courses[0].id);
                }}
                className={cn(
                  "flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                  feeTargetType === 'course'
                    ? "bg-white text-blue-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <GraduationCap size={14} className={feeTargetType === 'course' ? "text-blue-600" : ""} />
                <span>Por Curso</span>
              </button>
            </div>

            <div className="space-y-3.5">
              {feeTargetType === 'class' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Turma Selecionada
                  </label>
                  {classes.length === 0 ? (
                    <p className="text-xs text-amber-600 font-medium">
                      Nenhuma turma cadastrada no sistema. Cadastre turmas na aba &quot;Turmas&quot; primeiro.
                    </p>
                  ) : (
                    <select
                      title="Selecione a turma para atribuir mensalidade diferenciada"
                      value={selectedClassId}
                      onChange={(e) => setSelectedClassId(e.target.value)}
                      className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    >
                      <option value="">Selecione uma turma...</option>
                      {classes.map(cls => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name} {cls.course ? `(${cls.course})` : ''} {cls.year ? `- ${cls.year}` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ) : feeTargetType === 'subject' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Disciplina Selecionada
                  </label>
                  {subjects.length === 0 ? (
                    <p className="text-xs text-amber-600 font-medium">
                      Nenhuma disciplina cadastrada no sistema. Cadastre disciplinas na aba &quot;Disciplinas&quot; primeiro.
                    </p>
                  ) : (
                    <select
                      title="Selecione a disciplina para atribuir mensalidade diferenciada"
                      value={selectedSubjectId}
                      onChange={(e) => setSelectedSubjectId(e.target.value)}
                      className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                    >
                      <option value="">Selecione uma disciplina...</option>
                      {subjects.map(sub => (
                        <option key={sub.id} value={sub.id}>
                          {sub.name} {sub.code ? `(${sub.code})` : ''} {sub.year ? `- ${sub.year}` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Curso Acadêmico
                  </label>
                  {courses.length === 0 ? (
                    <p className="text-xs text-amber-600 font-medium">
                      Nenhum curso cadastrado no sistema acadêmico. Cadastre os cursos na aba &quot;Cursos&quot; primeiro.
                    </p>
                  ) : (
                    <select
                      title="Selecione o curso para atribuir mensalidade diferenciada"
                      value={selectedCourseId}
                      onChange={(e) => setSelectedCourseId(e.target.value)}
                      className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <option value="">Selecione um curso...</option>
                      {courses.map(course => (
                        <option key={course.id} value={course.id}>
                          {course.name} {course.code ? `(${course.code})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* Vigência (Fixo ou A partir de Mês/Ano) */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                  Vigência da Regra
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewFeeHasValidity(false)}
                    className={cn(
                      "py-1.5 px-2.5 rounded-lg text-xs font-bold border transition-all cursor-pointer",
                      !newFeeHasValidity
                        ? "bg-white border-blue-500 text-blue-800 shadow-2xs"
                        : "bg-transparent border-slate-200 text-slate-500 hover:text-slate-800"
                    )}
                  >
                    Valor Fixo (Geral)
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewFeeHasValidity(true)}
                    className={cn(
                      "py-1.5 px-2.5 rounded-lg text-xs font-bold border transition-all cursor-pointer",
                      newFeeHasValidity
                        ? "bg-white border-blue-500 text-blue-800 shadow-2xs"
                        : "bg-transparent border-slate-200 text-slate-500 hover:text-slate-800"
                    )}
                  >
                    A partir de Mês/Ano
                  </button>
                </div>

                {newFeeHasValidity && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                        Mês de Início
                      </label>
                      <select
                        value={newFeeEffMonth}
                        onChange={(e) => setNewFeeEffMonth(Number(e.target.value) || 1)}
                        className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
                      >
                        {MONTHS_FULL.map((mName, mIdx) => (
                          <option key={mIdx + 1} value={mIdx + 1}>
                            {String(mIdx + 1).padStart(2, '0')} - {mName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                        Ano de Início
                      </label>
                      <input
                        type="number"
                        min="2000"
                        max="2099"
                        value={newFeeEffYear}
                        onChange={(e) => setNewFeeEffYear(Number(e.target.value) || selectedYear)}
                        className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800 text-center"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Valor da Mensalidade (R$)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">R$</span>
                  <input
                    type="number"
                    min="0"
                    step="5"
                    title="Informe o valor da mensalidade específica em reais"
                    value={newFeeAmount}
                    onChange={(e) => setNewFeeAmount(Number(e.target.value) || 0)}
                    placeholder="100.00"
                    className="w-full h-10 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                title="Cancelar e fechar janela"
                onClick={() => setShowAddFeeModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                title="Confirmar atribuição do valor específico selecionado"
                onClick={handleAddFee}
                disabled={feeTargetType === 'class' ? !selectedClassId : feeTargetType === 'subject' ? !selectedSubjectId : !selectedCourseId}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                Atribuir Mensalidade
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Informação sobre Scripts Centralizados */}
      <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-slate-600">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0 border border-indigo-100">
            <Database size={18} />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-800">
              Scripts SQL & DDL Centralizados
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Os scripts de banco de dados, migração da tabela <code className="text-indigo-600 font-mono font-semibold">financial_settings</code> e auditoria foram unificados na aba <strong>Base de Dados</strong>.
            </p>
          </div>
        </div>

        {onOpenDatabaseTab && (
          <button
            type="button"
            title="Abrir o script SQL financeiro na aba Base de Dados"
            onClick={() => onOpenDatabaseTab('financial')}
            className="px-4 py-2 bg-white hover:bg-slate-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition-all shadow-2xs shrink-0 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <span>Ver Script na Base de Dados</span>
            <ArrowUpRight size={14} />
          </button>
        )}
      </div>

      {/* Botão de Salvar Rodapé */}
      <div className="flex items-center justify-end gap-3 pt-2">
        <button
          type="button"
          title="Salvar e propagar configurações financeiras para todo o sistema"
          onClick={() => handleSave()}
          disabled={saving}
          className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-black flex items-center gap-2 transition-all shadow-md active:scale-95 text-xs uppercase tracking-wider cursor-pointer"
        >
          {saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
          <span>{saving ? 'Gravando Configurações...' : 'Salvar Configurações Financeiras'}</span>
        </button>
      </div>
    </div>
  );
}
