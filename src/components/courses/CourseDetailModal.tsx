import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Edit2,
  GraduationCap,
  Layers,
  Lock,
  Users,
  X
} from 'lucide-react';
import { Course, Class } from '../../types';
import { cn, detectCourseFromClass } from '../../lib/utils';
import { extractAcademicYear, parseHistoryEvents } from '../../lib/academicHistory';
import { normalizeSubjectSemesterLabel } from '../../lib/subjectNormalization';
import { getUnitName } from '../../lib/unitService';

export interface CourseDetailModalProps {
  course: Course;
  classes: Class[];
  allCourses: Course[];
  subjects: any[];
  teachers: Array<{ id: string; name: string }>;
  assessments: any[];
  attendances: any[];
  calendarEvents: any[];
  activeUnits: any[];
  activeStudentsCount: number;
  totalStudentsCount: number;
  canManipulate: boolean;
  onClose: () => void;
  onEdit: (course: Course) => void;
  onOpenStudents: (course: Course) => void;
  onNavigateModule: (path: string, state?: any) => void;
  initialTab?: 'summary' | 'classes' | 'subjects' | 'students';
}

export const CourseDetailModal: React.FC<CourseDetailModalProps> = ({
  course,
  classes,
  allCourses,
  subjects,
  teachers,
  assessments,
  attendances,
  calendarEvents,
  activeUnits,
  activeStudentsCount,
  totalStudentsCount,
  canManipulate,
  onClose,
  onEdit,
  onOpenStudents,
  onNavigateModule,
  initialTab = 'summary'
}) => {
  const [tab, setTab] = useState<'summary' | 'classes' | 'subjects' | 'students'>(initialTab);

  const courseClasses = useMemo(() => {
    const cName = (course.name || '').trim().toLowerCase();
    return classes
      .filter((cls) => {
        const direct = (cls.course || '').trim().toLowerCase();
        if (direct && direct === cName) return true;
        const detected = (detectCourseFromClass(cls, allCourses) || '').trim().toLowerCase();
        return Boolean(detected && detected === cName);
      })
      .sort((a, b) => {
        const yrDiff = extractAcademicYear(b).localeCompare(extractAcademicYear(a), 'pt-BR', { numeric: true });
        if (yrDiff !== 0) return yrDiff;
        return (a.name || '').localeCompare(b.name || '', 'pt-BR');
      });
  }, [classes, course.name, allCourses]);

  const classesByYear = useMemo(() => {
    const map = new Map<string, Class[]>();
    for (const cls of courseClasses) {
      const yr = extractAcademicYear(cls);
      const list = map.get(yr) || [];
      list.push(cls);
      map.set(yr, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0], 'pt-BR', { numeric: true }));
  }, [courseClasses]);

  const courseClassIds = useMemo(() => new Set(courseClasses.map(c => String(c.id))), [courseClasses]);

  const linkedSubjects = useMemo(() => {
    const map = new Map<string, { subject: any; teacherName: string; classNames: string[]; years: Set<string> }>();
    for (const cls of courseClasses) {
      const yr = extractAcademicYear(cls);
      const sids = new Set<string>(
        [
          (cls as any).subject_id_sem1_h1,
          (cls as any).subject_id_sem1_h2,
          (cls as any).subject_id_sem2_h1,
          (cls as any).subject_id_sem2_h2,
          (cls as any).subject_id_sem1,
          (cls as any).subject_id_sem2,
          (cls as any).subject_id,
          ...(Array.isArray((cls as any).subject_ids) ? (cls as any).subject_ids : [])
        ]
          .filter(Boolean)
          .map(String)
      );

      for (const sid of sids) {
        const subj = subjects.find(s => String(s.id) === sid);
        if (!subj) continue;
        const entry = map.get(sid) || {
          subject: subj,
          teacherName: subj.teacher_id
            ? teachers.find(t => String(t.id) === String(subj.teacher_id))?.name || ''
            : '',
          classNames: [],
          years: new Set<string>()
        };
        if (cls.name && !entry.classNames.includes(cls.name)) {
          entry.classNames.push(cls.name);
        }
        entry.years.add(yr);
        map.set(sid, entry);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      String(a.subject.name || '').localeCompare(String(b.subject.name || ''), 'pt-BR')
    );
  }, [courseClasses, subjects, teachers]);

  const uniqueTeachersCount = useMemo(() => {
    const ids = new Set<string>();
    linkedSubjects.forEach(ls => {
      if (ls.subject.teacher_id) ids.add(String(ls.subject.teacher_id));
    });
    return ids.size;
  }, [linkedSubjects]);

  const historySnapshotsCount = useMemo(() => {
    const parsed = parseHistoryEvents(calendarEvents);
    return parsed.classSnapshots.filter(s => courseClassIds.has(String(s.class_id))).length;
  }, [calendarEvents, courseClassIds]);

  const totalAssessments = useMemo(
    () => assessments.filter(a => courseClassIds.has(String(a.class_id))).length,
    [assessments, courseClassIds]
  );

  const totalAttendances = useMemo(
    () => attendances.filter(a => courseClassIds.has(String(a.class_id))).length,
    [attendances, courseClassIds]
  );

  const durationDisplay = (() => {
    if (course.duration_total && course.duration_total.trim() !== '' && course.duration_total.trim() !== '—') {
      const t = course.duration_total.trim();
      return /^\d+$/.test(t) ? `${t} ${t === '1' ? 'ano' : 'anos'}` : t;
    }
    if (course.duration_years && [1, 2, 3, 4].includes(course.duration_years)) {
      return `${course.duration_years} ${course.duration_years === 1 ? 'ano' : 'anos'}`;
    }
    return '—';
  })();

  const meetingDaysText = course.meeting_days && course.meeting_days.length > 0
    ? course.meeting_days.filter(Boolean).join(', ')
    : '—';

  const unitLabel = !course.unit_id || course.unit_id === 'all'
    ? 'Todas as unidades (Geral)'
    : getUnitName(activeUnits, course.unit_id);

  return (
    <div
      className="fixed inset-0 z-[200] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 print:hidden"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0 mt-0.5">
                <GraduationCap size={19} />
              </div>
              <div className="min-w-0">
                <h3 className="text-lg font-semibold text-slate-900 tracking-tight truncate">
                  {course.name}
                </h3>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-xs text-slate-500">
                  <span className="font-mono tabular-nums font-medium text-slate-700">{course.code}</span>
                  <span aria-hidden="true">·</span>
                  <span>{durationDisplay}</span>
                  <span aria-hidden="true">·</span>
                  <span>{unitLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className={cn('font-medium', course.status === 'Ativo' ? 'text-emerald-700' : 'text-amber-700')}>
                    {course.status}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {canManipulate && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit(course);
                  }}
                  className="h-9 px-3.5 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100/70 text-blue-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Edit2 size={13} />
                  <span>Editar</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="h-9 w-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer"
                title="Fechar"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Underline tabs */}
          <div className="flex items-center gap-5 overflow-x-auto mt-4 -mb-4 pt-2 border-t border-slate-100">
            {([
              { id: 'summary' as const, label: 'Resumo' },
              { id: 'classes' as const, label: 'Turmas por Ano', count: courseClasses.length },
              { id: 'subjects' as const, label: 'Disciplinas & Professores', count: linkedSubjects.length },
              { id: 'students' as const, label: 'Alunos', count: activeStudentsCount }
            ]).map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn(
                    'pb-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer',
                    active
                      ? 'border-blue-600 text-blue-700 font-semibold'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  )}
                >
                  <span>{t.label}</span>
                  {t.count !== undefined && (
                    <span className={cn('tabular-nums text-[11px]', active ? 'text-blue-600' : 'text-slate-400')}>
                      {t.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 bg-white">
          {tab === 'summary' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50">
                  <div className="text-[11px] font-medium text-slate-500">Turmas registradas</div>
                  <div className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5">{courseClasses.length}</div>
                </div>
                <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50">
                  <div className="text-[11px] font-medium text-slate-500">Disciplinas vinculadas</div>
                  <div className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5">{linkedSubjects.length}</div>
                </div>
                <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50">
                  <div className="text-[11px] font-medium text-slate-500">Professores titulares</div>
                  <div className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5">{uniqueTeachersCount}</div>
                </div>
                <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50">
                  <div className="text-[11px] font-medium text-slate-500">Alunos ativos</div>
                  <div className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5">{activeStudentsCount}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4 pt-4 border-t border-slate-100">
                <div>
                  <div className="text-[11px] font-medium text-slate-500">Código / Sigla</div>
                  <div className="text-sm font-semibold font-mono text-slate-900 mt-0.5">{course.code}</div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-500">Duração total</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">{durationDisplay}</div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-500">Encontros semanais</div>
                  <div className="text-sm text-slate-900 mt-0.5 tabular-nums">
                    {course.meetings_per_week ? `${course.meetings_per_week}x por semana` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-500">Dias padrão</div>
                  <div className="text-sm text-slate-900 mt-0.5">{meetingDaysText}</div>
                </div>
              </div>

              {course.description && (
                <div className="pt-4 border-t border-slate-100 space-y-1">
                  <div className="text-[11px] font-medium text-slate-500">Descrição</div>
                  <p className="text-sm text-slate-700 leading-relaxed">{course.description}</p>
                </div>
              )}

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="tabular-nums">
                  Registros acadêmicos: <strong className="text-slate-700">{totalAssessments}</strong> aval. · <strong className="text-slate-700">{totalAttendances}</strong> chamadas · <strong className="text-slate-700">{historySnapshotsCount}</strong> snapshots de histórico
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <Lock size={12} className="text-slate-400" />
                  <span>Mensalidades definidas em Configurações › Geral › Financeiro</span>
                </span>
              </div>
            </div>
          )}

          {tab === 'classes' && (
            <div className="space-y-5">
              {classesByYear.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  Nenhuma turma vinculada a este curso ainda.
                </div>
              ) : (
                classesByYear.map(([year, list]) => (
                  <div key={year} className="space-y-2">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                      <span className="text-xs font-semibold text-slate-800 tabular-nums">Ano letivo {year}</span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {list.length} {list.length === 1 ? 'turma' : 'turmas'}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {list.map((cls) => (
                        <div key={cls.id} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2">
                              <span className="text-sm font-medium text-slate-900 truncate">{cls.name}</span>
                              {cls.code && (
                                <span className="text-[11px] font-mono text-slate-500">{cls.code}</span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 mt-0.5">
                              {cls.year && <span>{cls.year}</span>}
                              {cls.semester && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{cls.semester}</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className={cn(
                                'font-medium',
                                cls.status === 'Ativo'
                                  ? 'text-emerald-700'
                                  : cls.status === 'Inativo'
                                    ? 'text-amber-700'
                                    : 'text-slate-600'
                              )}>
                                {cls.status || 'Ativo'}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onNavigateModule('/classes', { classId: cls.id });
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap cursor-pointer"
                          >
                            <span>Abrir turma</span>
                            <ArrowUpRight size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'subjects' && (
            <div className="space-y-3">
              {linkedSubjects.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  Nenhuma disciplina vinculada às turmas deste curso até o momento.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border-t border-slate-100">
                  {linkedSubjects.map((item) => (
                    <div key={item.subject.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2">
                          <BookOpen size={14} className="text-slate-400 shrink-0" />
                          <span className="text-sm font-medium text-slate-900 truncate">{item.subject.name}</span>
                          {item.subject.code && (
                            <span className="text-[11px] font-mono text-slate-500">{item.subject.code}</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 mt-0.5 pl-5">
                          {item.subject.semester && <span>{normalizeSubjectSemesterLabel(item.subject.semester)}</span>}
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.teacherName ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onNavigateModule('/teachers', { teacherId: item.subject.teacher_id });
                                }}
                                className="text-slate-700 hover:text-blue-700 hover:underline cursor-pointer"
                              >
                                Prof. {item.teacherName}
                              </button>
                            ) : (
                              'Sem professor titular'
                            )}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {Array.from(item.years).sort((a, b) => b.localeCompare(a, 'pt-BR', { numeric: true })).join(', ')}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigateModule('/subjects', { subjectId: item.subject.id });
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap cursor-pointer shrink-0 pl-5 sm:pl-0"
                      >
                        <span>Ver disciplina</span>
                        <ArrowUpRight size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'students' && (
            <div className="py-6 flex flex-col items-center text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-500">
                <Users size={22} />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  {activeStudentsCount} aluno(s) ativo(s) neste curso
                </p>
                <p className="text-xs text-slate-500 max-w-md tabular-nums">
                  Total histórico considerando todas as matrículas na unidade ativa: {totalStudentsCount} registro(s).
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenStudents(course);
                  }}
                  className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Layers size={14} />
                  <span>Abrir listagem nominal, impressão e CSV</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
