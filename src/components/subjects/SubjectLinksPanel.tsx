import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  ClipboardCheck,
  FileSpreadsheet,
  Link2,
  Plus,
  Search,
  Unlink,
  UserCheck,
  Users
} from 'lucide-react';
import { cn, normalizeSearchString } from '../../lib/utils';
import {
  CLASS_SLOT_OPTIONS,
  ClassSlotKey,
  findSubjectAllocationInClass,
  hasSemesterMismatch,
  normalizeSubjectSemesterLabel
} from '../../lib/subjectNormalization';
import { SYS_BTN } from '../../lib/buttonStyles';

export interface SubjectLinksPanelProps {
  tab: 'classes' | 'teachers' | 'academic';
  subject: {
    id: string;
    name: string;
    code?: string;
    year?: string;
    semester?: string;
    teacher_id?: string;
    unit_id?: string;
  };
  classes: any[];
  subjects: any[];
  teachers: any[];
  assessments: any[];
  grades: any[];
  attendances: any[];
  canEdit: boolean;
  busyAction?: boolean;
  onAssignClassSlot: (cls: any, slotKey: ClassSlotKey) => Promise<void>;
  onUnlinkClass: (cls: any, linkedCounts: { assessments: number; grades: number; attendances: number }) => void;
  onToggleTeacherQualification: (teacher: any, shouldQualify: boolean) => Promise<void>;
  onSetPrimaryTeacher: (teacherId: string) => Promise<void>;
  onNavigateModule: (path: string, redirect?: { classId?: string; subjectId?: string; periodId?: string }) => void;
}

export const SubjectLinksPanel: React.FC<SubjectLinksPanelProps> = ({
  tab,
  subject,
  classes,
  subjects,
  teachers,
  assessments,
  grades,
  attendances,
  canEdit,
  busyAction = false,
  onAssignClassSlot,
  onUnlinkClass,
  onToggleTeacherQualification,
  onSetPrimaryTeacher,
  onNavigateModule
}) => {
  const defaultSlot: ClassSlotKey = useMemo(() => {
    const sem = normalizeSubjectSemesterLabel(subject.semester);
    return sem === '2º Sem.' ? 'sem2_h1' : 'sem1_h1';
  }, [subject.semester]);

  const [newClassId, setNewClassId] = useState('');
  const [newSlotKey, setNewSlotKey] = useState<ClassSlotKey>(defaultSlot);
  const [teacherSearch, setTeacherSearch] = useState('');

  // Keep default slot aligned when switching between subjects
  React.useEffect(() => {
    setNewSlotKey(defaultSlot);
    setNewClassId('');
    setTeacherSearch('');
  }, [subject.id, defaultSlot]);

  const subjectAssessments = useMemo(
    () => assessments.filter(a => String(a.subject_id) === String(subject.id)),
    [assessments, subject.id]
  );
  const subjectGrades = useMemo(
    () => grades.filter(g => String(g.subject_id) === String(subject.id)),
    [grades, subject.id]
  );
  const subjectAttendances = useMemo(
    () => attendances.filter(a => String(a.subject_id) === String(subject.id)),
    [attendances, subject.id]
  );

  const countsByClass = useMemo(() => {
    const map = new Map<string, { assessments: number; grades: number; attendances: number }>();
    const bump = (classId: string | undefined, key: 'assessments' | 'grades' | 'attendances') => {
      if (!classId) return;
      const k = String(classId);
      const curr = map.get(k) || { assessments: 0, grades: 0, attendances: 0 };
      curr[key] += 1;
      map.set(k, curr);
    };
    subjectAssessments.forEach(a => bump(a.class_id, 'assessments'));
    subjectGrades.forEach(g => bump(g.class_id, 'grades'));
    subjectAttendances.forEach(a => bump(a.class_id, 'attendances'));
    return map;
  }, [subjectAssessments, subjectGrades, subjectAttendances]);

  const linkedClasses = useMemo(() => {
    return classes
      .map(cls => {
        const allocation = findSubjectAllocationInClass(cls, subject.id);
        if (!allocation) return null;
        return {
          cls,
          allocation,
          mismatch: hasSemesterMismatch(subject.semester, allocation.semesterLabel),
          counts: countsByClass.get(String(cls.id)) || { assessments: 0, grades: 0, attendances: 0 }
        };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => {
        const activeA = !a.cls.status || a.cls.status === 'Ativo' ? 0 : 1;
        const activeB = !b.cls.status || b.cls.status === 'Ativo' ? 0 : 1;
        if (activeA !== activeB) return activeA - activeB;
        return String(a.cls.name || '').localeCompare(String(b.cls.name || ''), 'pt-BR');
      }) as {
      cls: any;
      allocation: NonNullable<ReturnType<typeof findSubjectAllocationInClass>>;
      mismatch: boolean;
      counts: { assessments: number; grades: number; attendances: number };
    }[];
  }, [classes, subject.id, subject.semester, countsByClass]);

  const availableUnlinkedClasses = useMemo(() => {
    const linkedIds = new Set(linkedClasses.map(item => String(item.cls.id)));
    return classes
      .filter(c => !linkedIds.has(String(c.id)) && (!c.status || c.status === 'Ativo'))
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
  }, [classes, linkedClasses]);

  const selectedTargetClass = useMemo(
    () => availableUnlinkedClasses.find(c => String(c.id) === String(newClassId)) || null,
    [availableUnlinkedClasses, newClassId]
  );

  const occupiedSubjectInSelectedSlot = useMemo(() => {
    if (!selectedTargetClass) return null;
    const slotOpt = CLASS_SLOT_OPTIONS.find(o => o.key === newSlotKey);
    if (!slotOpt) return null;
    const occupiedId = selectedTargetClass[slotOpt.field];
    if (!occupiedId || String(occupiedId) === String(subject.id)) return null;
    return subjects.find(s => String(s.id) === String(occupiedId)) || { name: 'outra disciplina' };
  }, [selectedTargetClass, newSlotKey, subject.id, subjects]);

  const academicByClass = useMemo(() => {
    const classIdSet = new Set<string>();
    linkedClasses.forEach(item => classIdSet.add(String(item.cls.id)));
    countsByClass.forEach((_, cid) => classIdSet.add(cid));

    return Array.from(classIdSet)
      .map(cid => {
        const cls = classes.find(c => String(c.id) === cid) || null;
        const counts = countsByClass.get(cid) || { assessments: 0, grades: 0, attendances: 0 };
        const allocation = cls ? findSubjectAllocationInClass(cls, subject.id) : null;
        return {
          classId: cid,
          className: cls?.name || 'Turma removida / histórica',
          classStatus: cls?.status || 'Ativo',
          slotLabel: allocation?.slotLabel || '',
          counts,
          hasRecords: counts.assessments > 0 || counts.grades > 0 || counts.attendances > 0
        };
      })
      .sort((a, b) => {
        if (a.hasRecords !== b.hasRecords) return a.hasRecords ? -1 : 1;
        return a.className.localeCompare(b.className, 'pt-BR');
      });
  }, [linkedClasses, countsByClass, classes, subject.id]);

  // Teachers filtering & sorting
  const sortedTeachers = useMemo(() => {
    const q = normalizeSearchString(teacherSearch.trim());
    return teachers
      .map(t => {
        const isPrimary = String(t.id) === String(subject.teacher_id || '');
        const isQualified = Array.isArray(t.subject_ids) && t.subject_ids.map(String).includes(String(subject.id));
        return { teacher: t, isPrimary, isQualified };
      })
      .filter(({ teacher }) => {
        if (!q) return true;
        return normalizeSearchString([teacher.name, teacher.email, teacher.code].filter(Boolean).join(' ')).includes(q);
      })
      .sort((a, b) => {
        if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
        if (a.isQualified !== b.isQualified) return a.isQualified ? -1 : 1;
        return String(a.teacher.name || '').localeCompare(String(b.teacher.name || ''), 'pt-BR');
      });
  }, [teachers, subject.teacher_id, subject.id, teacherSearch]);

  const primaryTeacher = teachers.find(t => String(t.id) === String(subject.teacher_id || '')) || null;
  const qualifiedCount = teachers.filter(
    t => Array.isArray(t.subject_ids) && t.subject_ids.map(String).includes(String(subject.id))
  ).length;

  if (tab === 'classes') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Turmas &amp; Horários</h4>
            <p className="text-xs text-slate-500">
              {linkedClasses.length === 0
                ? 'Esta disciplina ainda não está alocada em nenhuma turma.'
                : `${linkedClasses.length} ${linkedClasses.length === 1 ? 'turma vinculada' : 'turmas vinculadas'} a esta disciplina.`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateModule('/classes')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
          >
            Abrir Turmas
            <ArrowUpRight size={14} />
          </button>
        </div>

        {/* Linked classes list */}
        {linkedClasses.length > 0 && (
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
            {linkedClasses.map(({ cls, allocation, mismatch, counts }) => {
              const isInactive = cls.status && cls.status !== 'Ativo';
              return (
                <div
                  key={cls.id}
                  className={cn(
                    "px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3",
                    isInactive ? "bg-slate-50/80" : "bg-white"
                  )}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <p className={cn("text-sm font-semibold truncate", isInactive ? "text-slate-500" : "text-slate-900")}>
                        {cls.name}
                      </p>
                      <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                        {cls.code}
                      </span>
                      {isInactive && (
                        <span className="text-[11px] font-semibold text-slate-500">
                          · {cls.status}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {cls.year ? `${cls.year} · ` : ''}
                      {allocation.slotLabel}
                      {(counts.assessments > 0 || counts.attendances > 0) && (
                        <>
                          {' · '}
                          <span className="text-slate-600 font-medium">
                            {counts.assessments} aval. · {counts.attendances} chamadas
                          </span>
                        </>
                      )}
                    </p>
                    {mismatch && (
                      <p className="text-[11px] font-medium text-amber-700 flex items-center gap-1 pt-0.5">
                        <AlertTriangle size={12} className="shrink-0" />
                        Divergência: disciplina cadastrada como {normalizeSubjectSemesterLabel(subject.semester)}, mas alocada no {allocation.semesterLabel}.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canEdit && (
                      <select
                        disabled={busyAction}
                        value={allocation.slotKey === 'list' ? '' : allocation.slotKey}
                        onChange={(e) => {
                          const val = e.target.value as ClassSlotKey;
                          if (val) onAssignClassSlot(cls, val);
                        }}
                        aria-label={`Alterar horário em ${cls.name}`}
                        className="h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 cursor-pointer disabled:opacity-50"
                      >
                        {allocation.slotKey === 'list' && (
                          <option value="">Definir horário...</option>
                        )}
                        {CLASS_SLOT_OPTIONS.map(opt => (
                          <option key={opt.key} value={opt.key}>
                            {opt.slotLabel}
                          </option>
                        ))}
                      </select>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => onUnlinkClass(cls, counts)}
                        title="Desvincular disciplina desta turma"
                        className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-600 hover:text-rose-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Unlink size={13} />
                        Desvincular
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Quick Link Form */}
        {canEdit && (
          <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Link2 size={14} className="text-slate-500" />
              Vincular a uma turma ativa
            </div>

            {availableUnlinkedClasses.length > 0 ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <select
                    value={newClassId}
                    onChange={e => setNewClassId(e.target.value)}
                    disabled={busyAction}
                    aria-label="Selecionar turma"
                    className="sm:col-span-6 h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="">Selecione uma turma...</option>
                    {availableUnlinkedClasses.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code}){c.year ? ` · ${c.year}` : ''}
                      </option>
                    ))}
                  </select>

                  <select
                    value={newSlotKey}
                    onChange={e => setNewSlotKey(e.target.value as ClassSlotKey)}
                    disabled={busyAction}
                    aria-label="Selecionar semestre e horário"
                    className="sm:col-span-4 h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    {CLASS_SLOT_OPTIONS.map(opt => (
                      <option key={opt.key} value={opt.key}>
                        {opt.slotLabel}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={!newClassId || busyAction}
                    onClick={async () => {
                      if (!selectedTargetClass) return;
                      await onAssignClassSlot(selectedTargetClass, newSlotKey);
                      setNewClassId('');
                    }}
                    className={cn(SYS_BTN.save, "sm:col-span-2 h-9 px-3 text-xs font-semibold disabled:opacity-50")}
                  >
                    <Plus size={14} />
                    Vincular
                  </button>
                </div>

                {occupiedSubjectInSelectedSlot && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center gap-1.5">
                    <AlertTriangle size={13} className="shrink-0" />
                    Atenção: este horário já está ocupado por <strong>{occupiedSubjectInSelectedSlot.name}</strong>. Ao vincular, ela será substituída neste horário.
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-500">
                Todas as turmas ativas disponíveis já estão vinculadas a esta disciplina.
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  if (tab === 'teachers') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Professores &amp; Habilitação</h4>
            <p className="text-xs text-slate-500 tabular-nums">
              {primaryTeacher ? `Titular: ${primaryTeacher.name}` : 'Sem professor titular definido'}
              <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
              {qualifiedCount} {qualifiedCount === 1 ? 'professor habilitado' : 'professores habilitados'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateModule('/teachers')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
          >
            Abrir Professores
            <ArrowUpRight size={14} />
          </button>
        </div>

        <div className="relative max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={teacherSearch}
            onChange={e => setTeacherSearch(e.target.value)}
            placeholder="Buscar professor por nome ou e-mail..."
            aria-label="Buscar professor"
            className="w-full h-9 pl-8 pr-3 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs text-slate-800 outline-none focus:border-indigo-500"
          />
        </div>

        <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
          {sortedTeachers.length > 0 ? (
            sortedTeachers.map(({ teacher, isPrimary, isQualified }) => (
              <div
                key={teacher.id}
                className={cn(
                  "px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5",
                  isPrimary ? "bg-indigo-50/40" : "bg-white hover:bg-slate-50/60"
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[11px] font-bold text-slate-600 shrink-0 overflow-hidden">
                    {teacher.photo_url ? (
                      <img src={teacher.photo_url} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <span>{String(teacher.name || '?').slice(0, 2).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">{teacher.name}</p>
                      {isPrimary && (
                        <span className="text-[11px] font-semibold text-indigo-700 inline-flex items-center gap-1">
                          <UserCheck size={12} />
                          Titular
                        </span>
                      )}
                      {!isPrimary && isQualified && (
                        <span className="text-[11px] font-semibold text-emerald-700">
                          Habilitado
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      {teacher.email || teacher.phone_mobile || 'Sem contato cadastrado'}
                    </p>
                  </div>
                </div>

                {canEdit && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0 pl-11 sm:pl-0">
                    {!isPrimary && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => onSetPrimaryTeacher(teacher.id)}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-200 text-xs font-semibold text-slate-700 hover:text-indigo-700 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Tornar titular
                      </button>
                    )}
                    {isPrimary ? (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => onSetPrimaryTeacher('')}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Remover titularidade
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => onToggleTeacherQualification(teacher, !isQualified)}
                        className={cn(
                          "h-8 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50",
                          isQualified
                            ? "border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-600 hover:text-rose-700"
                            : "border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800"
                        )}
                      >
                        {isQualified ? 'Desabilitar' : 'Habilitar'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))
          ) : (
            <div className="py-10 text-center text-xs text-slate-500">
              Nenhum professor encontrado.
            </div>
          )}
        </div>
        <p className="text-[11px] text-slate-400">
          Qualquer alteração feita aqui sincroniza automaticamente as disciplinas habilitadas no cadastro do professor e reflete no acesso a Avaliações, Notas e Frequência.
        </p>
      </div>
    );
  }

  // Academic tab
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900">Vínculos Acadêmicos</h4>
          <p className="text-xs text-slate-500">
            Resumo real de registros ligados a esta disciplina nos demais módulos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
          <button
            type="button"
            onClick={() => onNavigateModule('/assessments')}
            className="inline-flex items-center gap-1 text-indigo-700 hover:text-indigo-900 cursor-pointer"
          >
            Avaliações <ArrowUpRight size={13} />
          </button>
          <button
            type="button"
            onClick={() => onNavigateModule('/grades')}
            className="inline-flex items-center gap-1 text-indigo-700 hover:text-indigo-900 cursor-pointer"
          >
            Notas <ArrowUpRight size={13} />
          </button>
          <button
            type="button"
            onClick={() => onNavigateModule('/attendance')}
            className="inline-flex items-center gap-1 text-indigo-700 hover:text-indigo-900 cursor-pointer"
          >
            Frequência <ArrowUpRight size={13} />
          </button>
        </div>
      </div>

      {/* Flat 3-column summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-slate-50/70 border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Avaliações</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{subjectAssessments.length}</p>
          </div>
          <FileSpreadsheet size={18} className="text-slate-400" />
        </div>
        <div className="bg-slate-50/70 border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Notas lançadas</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{subjectGrades.length}</p>
          </div>
          <ClipboardCheck size={18} className="text-slate-400" />
        </div>
        <div className="bg-slate-50/70 border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Registros de chamada</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{subjectAttendances.length}</p>
          </div>
          <CalendarDays size={18} className="text-slate-400" />
        </div>
      </div>

      {/* Breakdown by class */}
      {academicByClass.length > 0 ? (
        <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
          {academicByClass.map(row => (
            <div
              key={row.classId}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">
                  {row.className}
                  {row.classStatus !== 'Ativo' && (
                    <span className="ml-2 text-[11px] font-medium text-slate-400">· {row.classStatus}</span>
                  )}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {row.slotLabel ? `${row.slotLabel} · ` : ''}
                  {row.counts.assessments} aval. · {row.counts.grades} notas · {row.counts.attendances} chamadas
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onNavigateModule('/grades', {
                      classId: row.classId,
                      subjectId: subject.id
                    })
                  }
                  className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                >
                  Abrir Notas
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="border border-dashed border-slate-200 rounded-xl py-10 px-4 text-center space-y-1">
          <Users size={20} className="mx-auto text-slate-300" />
          <p className="text-xs font-semibold text-slate-600">Nenhum registro acadêmico vinculado ainda.</p>
          <p className="text-[11px] text-slate-400">
            Vincule esta disciplina a uma turma na aba Turmas &amp; Horários para iniciar avaliações, chamadas e lançamento de notas.
          </p>
        </div>
      )}
    </div>
  );
};
