import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  Sparkles,
  X,
  CheckCircle2,
  Info,
  ArrowRight,
  Lock,
  Loader2,
  Filter
} from 'lucide-react';
import { cn, normalizeClass, normalizeSubject } from '../lib/utils';
import { fetchAll, saveData } from '../lib/database';
import { useUnits } from '../contexts/UnitContext';
import { getItemUnitId, isItemInUnit, getUnitName } from '../lib/unitService';
import {
  normalizeClassStatus,
  sanitizeClassPersistPayload
} from '../lib/classFiltering';
import { recordClassHistorySnapshot } from '../lib/academicHistory';

interface HabilitationModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTargetYear?: string;
  onUpdated?: () => void;
  onPromoteClass?: (cls: any, targetYear: string) => void;
  classes?: any[];
  students?: any[];
  subjects?: any[];
  teachers?: any[];
}

type StatusScope = 'all' | 'active' | 'closed';

export function HabilitationModal({
  isOpen,
  onClose,
  initialTargetYear = String(new Date().getFullYear() + 1),
  onUpdated,
  onPromoteClass,
  classes: propClasses,
  students: propStudents,
  subjects: propSubjects,
  teachers: propTeachers
}: HabilitationModalProps) {
  const { activeUnits, selectedUnitId: globalUnitId, hasMultipleUnits } = useUnits();
  const currentYearNum = new Date().getFullYear();
  const currentYearStr = String(currentYearNum);
  const [targetYear, setTargetYear] = useState<string>(initialTargetYear);
  const [statusScope, setStatusScope] = useState<StatusScope>('all');
  const [internalClasses, setInternalClasses] = useState<any[]>([]);
  const [internalStudents, setInternalStudents] = useState<any[]>([]);
  const [internalEnrollments, setInternalEnrollments] = useState<any[]>([]);
  const [internalSubjects, setInternalSubjects] = useState<any[]>([]);
  const [internalTeachers, setInternalTeachers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (initialTargetYear) {
      setTargetYear(initialTargetYear);
    }
  }, [initialTargetYear]);

  // Read-only fallback from legacy localStorage map so existing records remain visible
  const legacyHabilitatedMap = useMemo<Record<string, string[]>>(() => {
    try {
      const raw = localStorage.getItem('academic_habilitated_classes_v1');
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return {};
  }, [isOpen]);

  const loadMissingData = useCallback(async () => {
    setLoading(true);
    try {
      const [cls, stds, enrs, subs, tchs] = await Promise.all([
        propClasses ? Promise.resolve(propClasses) : fetchAll('classes'),
        propStudents ? Promise.resolve(propStudents) : fetchAll('students').catch(() => []),
        fetchAll('enrollments').catch(() => []),
        propSubjects ? Promise.resolve(propSubjects) : fetchAll('subjects').catch(() => []),
        propTeachers ? Promise.resolve(propTeachers) : fetchAll('teachers', 'id, name').catch(() => [])
      ]);
      if (!propClasses) setInternalClasses((cls || []).map((c: any) => normalizeClass(c)));
      if (!propStudents) setInternalStudents(stds || []);
      setInternalEnrollments(enrs || []);
      if (!propSubjects) setInternalSubjects((subs || []).map((s: any) => normalizeSubject(s)));
      if (!propTeachers) setInternalTeachers(tchs || []);
    } catch (err) {
      console.error('Erro ao carregar dados para habilitação e encerramento:', err);
    } finally {
      setLoading(false);
    }
  }, [propClasses, propStudents, propSubjects, propTeachers]);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    loadMissingData();
  }, [isOpen, loadMissingData]);

  const allClasses = useMemo(
    () => (propClasses ? propClasses.map((c: any) => normalizeClass(c)) : internalClasses),
    [propClasses, internalClasses]
  );
  const allStudents = propStudents || internalStudents;
  const allSubjects = useMemo(
    () => (propSubjects ? propSubjects.map((s: any) => normalizeSubject(s)) : internalSubjects),
    [propSubjects, internalSubjects]
  );
  const allTeachers = propTeachers || internalTeachers;

  const getClassStartYear = useCallback((c: any): number => {
    if (!c || c.unallocated) return currentYearNum;

    const extractYear = (val: any): number | null => {
      if (!val) return null;
      const str = String(val).trim();
      if (/^\d{4}$/.test(str)) {
        const num = Number(str);
        if (num >= 1990 && num <= 2100) return num;
      }
      const ddmmyyyy = str.match(/\b\d{1,2}\/\d{1,2}\/(\d{4})\b/);
      if (ddmmyyyy?.[1]) {
        const num = Number(ddmmyyyy[1]);
        if (num >= 1990 && num <= 2100) return num;
      }
      const yyyymmdd = str.match(/\b(\d{4})-\d{1,2}-\d{1,2}\b/);
      if (yyyymmdd?.[1]) {
        const num = Number(yyyymmdd[1]);
        if (num >= 1990 && num <= 2100) return num;
      }
      const genericYear = str.match(/\b(19\d{2}|20\d{2})\b/);
      if (genericYear?.[1]) {
        const num = Number(genericYear[1]);
        if (num >= 1990 && num <= 2100) return num;
      }
      return null;
    };

    return (
      extractYear(c.start_year) ||
      extractYear(c.academic_year) ||
      extractYear(c.name) ||
      extractYear(c.code) ||
      extractYear(c.start_date) ||
      extractYear(c.created_at) ||
      currentYearNum
    );
  }, [currentYearNum]);

  const extractImportedFromId = (cls: any): string | null => {
    if (!cls?.observations) return null;
    const match = String(cls.observations).match(/\[METADATA:(\{[\s\S]*?\})\]/);
    if (!match?.[1]) return null;
    try {
      const meta = JSON.parse(match[1]);
      return meta?.imported_from ? String(meta.imported_from) : null;
    } catch {
      return null;
    }
  };

  // Real DB lookup: which source class IDs already have a real promoted class in targetYear
  const promotedBySourceMap = useMemo(() => {
    const map = new Map<string, any>();
    const targetYrNum = parseInt(targetYear, 10);
    for (const c of allClasses) {
      const fromId = extractImportedFromId(c);
      if (!fromId) continue;
      const cStartYr = getClassStartYear(c);
      if (cStartYr === targetYrNum) {
        map.set(fromId, c);
      }
    }
    return map;
  }, [allClasses, targetYear, getClassStartYear]);

  const cohorts = useMemo(() => {
    const targetYrNum = parseInt(targetYear, 10);
    if (isNaN(targetYrNum)) return [];

    return allClasses
      .filter(c => {
        if (!c || c.unallocated) return false;
        const unitId = getItemUnitId(c);
        if (globalUnitId && globalUnitId !== 'all' && !isItemInUnit(unitId, globalUnitId, activeUnits)) {
          return false;
        }
        const status = normalizeClassStatus(c.status);
        if (status === 'Inativo') return false;
        if (statusScope === 'active' && status !== 'Ativo') return false;
        if (statusScope === 'closed' && status !== 'Encerrada') return false;

        const startYr = getClassStartYear(c);
        return startYr < targetYrNum || (status === 'Ativo' && startYr <= currentYearNum);
      })
      .map(c => {
        const status = normalizeClassStatus(c.status);
        const startYr = getClassStartYear(c);
        const yearLevel = String(c.year || '').trim();
        const isFourthYear = yearLevel.includes('4º') || yearLevel.includes('4°') || yearLevel.toLowerCase().includes('4 ano');
        const isExtraCourse = yearLevel.toLowerCase().includes('extra');
        const isTerminal = isFourthYear;

        let projectedLevel = '2º Ano';
        if (yearLevel.includes('1º')) projectedLevel = '2º Ano';
        else if (yearLevel.includes('2º')) projectedLevel = '3º Ano';
        else if (yearLevel.includes('3º')) projectedLevel = '4º Ano';
        else if (isExtraCourse) projectedLevel = 'Curso Extra';
        else {
          const diff = targetYrNum - startYr;
          projectedLevel =
            diff <= 0 ? '1º Ano' :
            diff === 1 ? '2º Ano' :
            diff === 2 ? '3º Ano' :
            diff === 3 ? '4º Ano' : 'Curso Extra';
        }

        const promotedClass = promotedBySourceMap.get(String(c.id)) || null;
        const isLegacyEnabled =
          (legacyHabilitatedMap[targetYear] || []).includes(c.id) ||
          Boolean(
            (c.observations && (c.observations.includes(`habilitada_${targetYrNum}`) || c.observations.includes(`enabled_for_${targetYrNum}`))) ||
            (Array.isArray(c.enabled_years) && c.enabled_years.includes(String(targetYrNum)))
          );

        const enrolledIds = new Set<string>();
        allStudents.forEach((s: any) => {
          if (s.class_id === c.id || s.current_class_id === c.id) {
            enrolledIds.add(String(s.id));
          }
        });
        internalEnrollments.forEach((e: any) => {
          if (e.class_id === c.id && e.student_id) {
            enrolledIds.add(String(e.student_id));
          }
        });

        return {
          ...c,
          normalizedStatus: status,
          startYr,
          isTerminal,
          projectedLevel,
          promotedClass,
          isAlreadyHabilitated: Boolean(promotedClass || isLegacyEnabled),
          studentsCount: enrolledIds.size
        };
      })
      .sort((a, b) => {
        if (b.startYr !== a.startYr) return b.startYr - a.startYr;
        if (a.normalizedStatus !== b.normalizedStatus) {
          return a.normalizedStatus === 'Ativo' ? -1 : 1;
        }
        return String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR');
      });
  }, [
    allClasses,
    allStudents,
    internalEnrollments,
    targetYear,
    statusScope,
    globalUnitId,
    activeUnits,
    getClassStartYear,
    promotedBySourceMap,
    legacyHabilitatedMap,
    currentYearNum
  ]);

  const handleCloseClass = async (cls: any) => {
    if (!cls?.id) return;
    setClosingId(String(cls.id));
    setFeedback(null);
    try {
      const existingObs = String(cls.observations || '').trim();
      const tag = cls.isTerminal
        ? '[Curso Concluído - Ciclo Acadêmico Finalizado no 4º Ano]'
        : `[Encerrada via Habilitação e Encerramento em ${currentYearStr}]`;
      const updatedClass = {
        ...cls,
        status: 'Encerrada' as const,
        observations: existingObs.includes('[Curso Concluído') || existingObs.includes('[Encerrada via Habilitação')
          ? existingObs
          : `${existingObs} ${tag}`.trim()
      };
      await saveData('classes', cls.id, sanitizeClassPersistPayload(updatedClass));

      // Record immutable history snapshot
      await recordClassHistorySnapshot({
        cls: updatedClass,
        subjects: allSubjects,
        teachers: allTeachers,
        studentsCount: cls.studentsCount || 0,
        reason: 'closure'
      }).catch(() => {});

      setInternalClasses(prev => prev.map(c => (c.id === cls.id ? { ...c, ...updatedClass } : c)));
      setFeedback({
        type: 'success',
        message: `Turma "${cls.name}" encerrada com sucesso e registrada no histórico acadêmico.`
      });
      onUpdated?.();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: `Erro ao encerrar turma: ${err?.message || 'falha inesperada'}`
      });
    } finally {
      setClosingId(null);
    }
  };

  if (!isOpen) return null;

  const alreadyCount = cohorts.filter(c => c.isAlreadyHabilitated).length;
  const closedCount = cohorts.filter(c => c.normalizedStatus === 'Encerrada').length;

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 z-[999]">
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        className="bg-white rounded-xl w-full max-w-3xl overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[88vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-start gap-3 bg-white">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900 tracking-tight">
                Habilitação e Encerramento de Turmas
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Ciclo vigente {currentYearStr} · Promova turmas ativas ou encerradas para {targetYear} ou finalize ciclos concluídos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Fechar janela"
            className="h-8 w-8 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {/* Controls Strip */}
        <div className="px-6 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label className="text-[11px] font-semibold text-slate-600">Ano destino:</label>
              <select
                value={targetYear}
                onChange={(e) => setTargetYear(e.target.value)}
                className="h-8 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
              >
                {[1, 2, 3, 4].map(offset => {
                  const yr = String(currentYearNum + offset);
                  return (
                    <option key={yr} value={yr}>
                      {offset === 1 ? `${yr} (Próximo ano)` : yr}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <Filter size={13} className="text-slate-400" />
              <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg text-[11px]">
                {([
                  { id: 'all' as const, label: 'Todas' },
                  { id: 'active' as const, label: 'Ativas' },
                  { id: 'closed' as const, label: 'Encerradas' }
                ]).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusScope(opt.id)}
                    className={cn(
                      'px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer',
                      statusScope === opt.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <span className="text-[11px] text-slate-500 tabular-nums">
            {cohorts.length} turma(s) · {alreadyCount} já em {targetYear} · {closedCount} encerrada(s)
          </span>
        </div>

        {/* Body */}
        <div className="px-6 py-4 overflow-y-auto flex-1 space-y-3 bg-white">
          <div className="p-3 bg-blue-50/60 border border-blue-100 rounded-lg flex items-start gap-2.5">
            <Info size={16} className="text-blue-700 shrink-0 mt-0.5" />
            <p className="text-xs text-blue-900 leading-relaxed">
              Turmas <strong>Ativas</strong> e <strong>Encerradas</strong> de anos anteriores aparecem aqui. Ao clicar em{' '}
              <strong>Habilitar para {targetYear}</strong>, o sistema abre o assistente para criar a nova turma real no banco de dados (preservando curso, unidade, histórico e alunos escolhidos).
            </p>
          </div>

          {feedback && (
            <div
              className={cn(
                'px-3.5 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2',
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              )}
            >
              <span>{feedback.message}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-current opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400">
              <Loader2 size={22} className="animate-spin" />
              <span className="text-xs">Carregando turmas e histórico...</span>
            </div>
          ) : cohorts.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Nenhuma turma encontrada para o filtro selecionado.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {cohorts.map(c => (
                <div
                  key={c.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                        {c.code || '—'}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {c.name}
                      </span>
                      <span
                        className={cn(
                          'text-[11px] font-semibold',
                          c.normalizedStatus === 'Ativo' ? 'text-emerald-700' : 'text-slate-500'
                        )}
                      >
                        · {c.normalizedStatus}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                      <span>Ano {c.startYr}</span>
                      <span aria-hidden="true">·</span>
                      <span>{c.year || 'Série não definida'}</span>
                      {c.course && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{c.course}</span>
                        </>
                      )}
                      {hasMultipleUnits && c.unit_id && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{getUnitName(activeUnits, c.unit_id)}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{c.studentsCount} aluno(s)</span>
                    </div>

                    {c.promotedClass ? (
                      <div className="text-[11px] font-medium text-emerald-700 flex items-center gap-1 pt-0.5">
                        <CheckCircle2 size={12} />
                        <span>
                          Já habilitada em {targetYear}: {c.promotedClass.name} ({c.promotedClass.year || c.projectedLevel})
                        </span>
                      </div>
                    ) : !c.isTerminal && c.isAlreadyHabilitated ? (
                      <div className="text-[11px] font-medium text-amber-700 pt-0.5">
                        Marcada anteriormente para {targetYear} (registro legado local) — use Habilitar para criar a turma oficial no banco.
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {c.normalizedStatus === 'Ativo' && (
                      <button
                        type="button"
                        disabled={closingId === String(c.id)}
                        onClick={() => handleCloseClass(c)}
                        className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                        title={
                          c.isTerminal
                            ? 'Encerrar turma do 4º ano como Curso Concluído e gravar histórico'
                            : 'Encerrar esta turma e preservar o snapshot no histórico acadêmico'
                        }
                      >
                        {closingId === String(c.id) ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Lock size={12} />
                        )}
                        <span>{c.isTerminal ? 'Encerrar (Concluído)' : 'Encerrar'}</span>
                      </button>
                    )}

                    {!c.isTerminal && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onPromoteClass) {
                            onPromoteClass(c, targetYear);
                          }
                        }}
                        className={cn(
                          'h-8 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer',
                          c.promotedClass
                            ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                        )}
                        title={`Abrir assistente para habilitar ${c.name} no ano letivo ${targetYear} (${c.projectedLevel})`}
                      >
                        <span>{c.promotedClass ? `Reabrir ${targetYear}` : `Habilitar p/ ${targetYear}`}</span>
                        <ArrowRight size={13} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500">
            Todas as alterações são gravadas centralmente no banco de dados com snapshot de histórico.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
          >
            Fechar
          </button>
        </div>
      </motion.div>
    </div>
  );
}
