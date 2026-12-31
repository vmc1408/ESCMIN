import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  FileSpreadsheet,
  History,
  Search,
  UserCheck,
  Users
} from 'lucide-react';
import { cn, normalizeSearchString } from '../../lib/utils';
import { getTeacherHistorySummary } from '../../lib/academicHistory';
import {
  extractTeacherSubjectIds,
  normalizeSubjectSemesterLabel,
  normalizeSubjectYearLabel
} from '../../lib/subjectNormalization';

export interface TeacherLinksPanelProps {
  tab: 'subjects' | 'classes' | 'history';
  teacher: any;
  subjects: any[];
  classes: any[];
  teachers: any[];
  assessments: any[];
  grades: any[];
  attendances: any[];
  calendarEvents: any[];
  canEdit: boolean;
  busyAction?: boolean;
  onToggleSubjectQualification: (subject: any, shouldQualify: boolean) => Promise<void>;
  onNavigateModule: (path: string, state?: any) => void;
}

export const TeacherLinksPanel: React.FC<TeacherLinksPanelProps> = ({
  tab,
  teacher,
  subjects,
  classes,
  teachers,
  assessments,
  grades,
  attendances,
  calendarEvents,
  canEdit,
  busyAction = false,
  onToggleSubjectQualification,
  onNavigateModule
}) => {
  const [subjectSearch, setSubjectSearch] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('all');

  const qualifiedIds = useMemo(
    () => extractTeacherSubjectIds(teacher),
    [teacher]
  );

  const historyData = useMemo(
    () =>
      getTeacherHistorySummary({
        teacherId: teacher.id,
        classes,
        subjects,
        teachers,
        assessments,
        grades,
        attendances,
        calendarEvents
      }),
    [teacher.id, classes, subjects, teachers, assessments, grades, attendances, calendarEvents]
  );

  const availableYears = useMemo(
    () =>
      Array.from(new Set(historyData.classRecords.map(r => r.academicYear).filter(Boolean))).sort((a, b) =>
        b.localeCompare(a)
      ),
    [historyData.classRecords]
  );

  const filteredSubjects = useMemo(() => {
    const q = normalizeSearchString(subjectSearch.trim());
    return subjects
      .map(s => {
        const isPrimary = String(s.teacher_id || '') === String(teacher.id);
        const isQualified = qualifiedIds.includes(String(s.id));
        return { subject: s, isPrimary, isQualified };
      })
      .filter(({ subject, isPrimary, isQualified }) => {
        if (subject.status === 'Inativo' && !isPrimary && !isQualified) return false;
        if (!q) return true;
        return normalizeSearchString([subject.name, subject.code, subject.year, subject.semester].filter(Boolean).join(' ')).includes(q);
      })
      .sort((a, b) => {
        if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
        if (a.isQualified !== b.isQualified) return a.isQualified ? -1 : 1;
        return String(a.subject.name || '').localeCompare(String(b.subject.name || ''), 'pt-BR');
      });
  }, [subjects, teacher.id, qualifiedIds, subjectSearch]);

  if (tab === 'subjects') {
    const primaryCount = subjects.filter(s => String(s.teacher_id || '') === String(teacher.id)).length;
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Disciplinas Vinculadas</h4>
            <p className="text-xs text-slate-500 tabular-nums">
              {primaryCount} como titular
              <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
              {qualifiedIds.length} {qualifiedIds.length === 1 ? 'habilitada' : 'habilitadas'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateModule('/subjects')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
          >
            Abrir Disciplinas <ArrowUpRight size={14} />
          </button>
        </div>

        <div className="relative max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={subjectSearch}
            onChange={e => setSubjectSearch(e.target.value)}
            placeholder="Buscar disciplina por nome ou código..."
            aria-label="Buscar disciplina"
            className="w-full h-9 pl-8 pr-3 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 outline-none focus:border-indigo-500"
          />
        </div>

        <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
          {filteredSubjects.length > 0 ? (
            filteredSubjects.map(({ subject, isPrimary, isQualified }) => (
              <div
                key={subject.id}
                className={cn(
                  "px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5",
                  isPrimary ? "bg-indigo-50/40" : "bg-white hover:bg-slate-50/60"
                )}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="text-[11px] font-medium text-slate-400 tabular-nums">{subject.code}</span>
                    <p className="text-sm font-semibold text-slate-900 truncate">{subject.name}</p>
                    {isPrimary && (
                      <span className="text-[11px] font-semibold text-indigo-700 inline-flex items-center gap-1">
                        <UserCheck size={12} /> Titular
                      </span>
                    )}
                    {!isPrimary && isQualified && (
                      <span className="text-[11px] font-semibold text-emerald-700">Habilitado</span>
                    )}
                    {subject.status === 'Inativo' && (
                      <span className="text-[11px] font-medium text-slate-400">· Inativa</span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    {[
                      subject.year ? normalizeSubjectYearLabel(subject.year) : '',
                      subject.semester ? normalizeSubjectSemesterLabel(subject.semester) : ''
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Sem ano/semestre padrão'}
                  </p>
                </div>

                {canEdit && (
                  <div className="shrink-0">
                    {isPrimary ? (
                      <span className="text-[11px] font-medium text-slate-400">
                        Titularidade definida em Disciplinas
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => onToggleSubjectQualification(subject, !isQualified)}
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
              <BookOpen size={20} className="mx-auto text-slate-300 mb-2" />
              Nenhuma disciplina encontrada.
            </div>
          )}
        </div>
        <p className="text-[11px] text-slate-400">
          Alterações aqui sincronizam automaticamente com a aba Professores no módulo de Disciplinas.
        </p>
      </div>
    );
  }

  if (tab === 'classes') {
    const activeRecords = historyData.classRecords.filter(r => r.status === 'Ativo' || !r.status);
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Turmas &amp; Horários Ativos</h4>
            <p className="text-xs text-slate-500 tabular-nums">
              {activeRecords.length === 0
                ? 'Este professor ainda não possui turmas ativas vinculadas às suas disciplinas.'
                : `${activeRecords.length} ${activeRecords.length === 1 ? 'alocação ativa' : 'alocações ativas'} encontradas.`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateModule('/classes')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
          >
            Abrir Turmas <ArrowUpRight size={14} />
          </button>
        </div>

        {activeRecords.length > 0 ? (
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
            {activeRecords.map(rec => (
              <div
                key={`${rec.classId}-${rec.subjectId}`}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {rec.className}
                    {rec.courseName && (
                      <span className="ml-2 text-xs font-normal text-slate-500">{rec.courseName}</span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                    {rec.subjectName} · {rec.slotLabel} ·{' '}
                    <span className={rec.role === 'Titular' ? 'text-indigo-700 font-semibold' : 'text-emerald-700 font-medium'}>
                      {rec.role}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 tabular-nums shrink-0">
                  <span>{rec.assessmentsCount} aval. · {rec.attendancesCount} chamadas</span>
                  <button
                    type="button"
                    onClick={() => onNavigateModule('/attendance', { classId: rec.classId })}
                    className="font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                  >
                    Chamada
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="border border-dashed border-slate-200 rounded-xl py-10 px-4 text-center space-y-1">
            <Users size={20} className="mx-auto text-slate-300" />
            <p className="text-xs font-semibold text-slate-600">Nenhuma turma ativa alocada no momento.</p>
            <p className="text-[11px] text-slate-400">
              Vincule disciplinas a este professor na aba Disciplinas e aloque-as nas turmas correspondentes.
            </p>
          </div>
        )}
      </div>
    );
  }

  // History & Academic tab
  const filteredHistory = yearFilter === 'all'
    ? historyData.classRecords
    : historyData.classRecords.filter(r => r.academicYear === yearFilter);

  const totalAssessments = filteredHistory.reduce((acc, r) => acc + r.assessmentsCount, 0);
  const totalGrades = filteredHistory.reduce((acc, r) => acc + r.gradesCount, 0);
  const totalAttendances = filteredHistory.reduce((acc, r) => acc + r.attendancesCount, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900">Histórico &amp; Acadêmico</h4>
          <p className="text-xs text-slate-500">
            Turmas, disciplinas e registros vinculados ao professor por ano letivo.
          </p>
        </div>
        {availableYears.length > 0 && (
          <select
            value={yearFilter}
            onChange={e => setYearFilter(e.target.value)}
            aria-label="Filtrar histórico por ano"
            className="h-8 px-2.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500 cursor-pointer"
          >
            <option value="all">Todos os anos</option>
            {availableYears.map(yr => (
              <option key={yr} value={yr}>{yr}</option>
            ))}
          </select>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-slate-50/70 border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Avaliações</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{totalAssessments}</p>
          </div>
          <FileSpreadsheet size={18} className="text-slate-400" />
        </div>
        <div className="bg-slate-50/70 border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Notas lançadas</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{totalGrades}</p>
          </div>
          <ClipboardCheck size={18} className="text-slate-400" />
        </div>
        <div className="bg-slate-50/70 border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Registros de chamada</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{totalAttendances}</p>
          </div>
          <CalendarDays size={18} className="text-slate-400" />
        </div>
      </div>

      {filteredHistory.length > 0 ? (
        <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
          {filteredHistory.map(rec => (
            <div
              key={`${rec.academicYear}-${rec.classId}-${rec.subjectId}`}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate tabular-nums">
                  <span className="text-indigo-700 mr-2">{rec.academicYear}</span>
                  {rec.className}
                  {rec.status && rec.status !== 'Ativo' && (
                    <span className="ml-1.5 text-[11px] font-normal text-slate-400">· {rec.status}</span>
                  )}
                  {rec.isFrozen && (
                    <span className="ml-1.5 text-[11px] font-medium text-emerald-700">· Registro congelado</span>
                  )}
                </p>
                <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                  {rec.subjectName} · {rec.slotLabel} · {rec.role}
                </p>
              </div>
              <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                {rec.assessmentsCount} aval. · {rec.gradesCount} notas · {rec.attendancesCount} chamadas
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="border border-dashed border-slate-200 rounded-xl py-8 px-4 text-center space-y-1">
          <History size={20} className="mx-auto text-slate-300" />
          <p className="text-xs font-semibold text-slate-600">Sem histórico registrado para este período.</p>
        </div>
      )}

      {historyData.changesForTeacher.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <p className="text-[11px] font-semibold text-slate-500">Alterações de titularidade registradas</p>
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
            {historyData.changesForTeacher.slice(0, 8).map((ch, idx) => (
              <div key={ch.id || idx} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-700">
                  <strong>{ch.subject_name}</strong> ({ch.academic_year}): {ch.previous_teacher_name} → {ch.next_teacher_name}
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {ch.recorded_at ? new Date(ch.recorded_at).toLocaleDateString('pt-BR') : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
