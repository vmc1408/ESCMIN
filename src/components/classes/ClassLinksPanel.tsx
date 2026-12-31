import React, { useMemo } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  FileSpreadsheet,
  History,
  UserCheck,
  Users
} from 'lucide-react';
import {
  CLASS_SLOT_OPTIONS,
  normalizeSubjectSemesterLabel
} from '../../lib/subjectNormalization';
import {
  extractAcademicYear,
  parseHistoryEvents
} from '../../lib/academicHistory';

export interface ClassLinksPanelProps {
  tab: 'schedule' | 'history';
  classItem: any;
  subjects: any[];
  teachers: Array<{ id: string; name: string }>;
  assessments: any[];
  grades: any[];
  attendances: any[];
  calendarEvents: any[];
  studentsCount: number;
  onNavigateModule: (path: string, state?: any) => void;
  onOpenStudents: () => void;
}

export const ClassLinksPanel: React.FC<ClassLinksPanelProps> = ({
  tab,
  classItem,
  subjects,
  teachers,
  assessments,
  grades,
  attendances,
  calendarEvents,
  studentsCount,
  onNavigateModule,
  onOpenStudents
}) => {
  const cid = String(classItem.id);

  const slots = useMemo(() => {
    const list: Array<{
      slotKey: string;
      slotLabel: string;
      subject: any | null;
      teacherName: string;
      assessmentsCount: number;
      gradesCount: number;
      attendancesCount: number;
    }> = [];
    const seen = new Set<string>();

    for (const opt of CLASS_SLOT_OPTIONS) {
      const sid = classItem?.[opt.field];
      if (!sid) continue;
      const sidStr = String(sid);
      seen.add(sidStr);
      const subj = subjects.find(s => String(s.id) === sidStr) || null;
      const teacher = subj?.teacher_id ? teachers.find(t => String(t.id) === String(subj.teacher_id)) : null;
      list.push({
        slotKey: opt.key,
        slotLabel: opt.slotLabel,
        subject: subj,
        teacherName: teacher?.name || '',
        assessmentsCount: assessments.filter(a => String(a.class_id) === cid && String(a.subject_id) === sidStr).length,
        gradesCount: grades.filter(g => String(g.class_id) === cid && String(g.subject_id) === sidStr).length,
        attendancesCount: attendances.filter(a => String(a.class_id) === cid && String(a.subject_id) === sidStr).length
      });
    }

    if (Array.isArray(classItem?.subject_ids)) {
      for (const rawId of classItem.subject_ids) {
        if (!rawId) continue;
        const sidStr = String(rawId);
        if (seen.has(sidStr)) continue;
        seen.add(sidStr);
        const subj = subjects.find(s => String(s.id) === sidStr) || null;
        const teacher = subj?.teacher_id ? teachers.find(t => String(t.id) === String(subj.teacher_id)) : null;
        list.push({
          slotKey: 'list',
          slotLabel: subj?.semester ? normalizeSubjectSemesterLabel(subj.semester) : 'Grade geral',
          subject: subj,
          teacherName: teacher?.name || '',
          assessmentsCount: assessments.filter(a => String(a.class_id) === cid && String(a.subject_id) === sidStr).length,
          gradesCount: grades.filter(g => String(g.class_id) === cid && String(g.subject_id) === sidStr).length,
          attendancesCount: attendances.filter(a => String(a.class_id) === cid && String(a.subject_id) === sidStr).length
        });
      }
    }

    return list;
  }, [classItem, cid, subjects, teachers, assessments, grades, attendances]);

  const history = useMemo(() => {
    const parsed = parseHistoryEvents(calendarEvents);
    return {
      snapshots: parsed.classSnapshots.filter(s => String(s.class_id) === cid),
      teacherChanges: parsed.teacherChanges.filter(ch => {
        if (String(ch.class_id || '') === cid) return true;
        return slots.some(sl => sl.subject && String(sl.subject.id) === String(ch.subject_id));
      })
    };
  }, [calendarEvents, cid, slots]);

  if (tab === 'schedule') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Grade &amp; Professores</h4>
            <p className="text-xs text-slate-500 tabular-nums">
              {slots.length === 0
                ? 'Nenhuma disciplina alocada nesta turma ainda.'
                : `${slots.length} ${slots.length === 1 ? 'disciplina alocada' : 'disciplinas alocadas'} com respectivos professores titulares.`}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold text-indigo-700">
            <button type="button" onClick={() => onNavigateModule('/subjects')} className="inline-flex items-center gap-1 hover:text-indigo-900 cursor-pointer">
              Disciplinas <ArrowUpRight size={13} />
            </button>
            <button type="button" onClick={() => onNavigateModule('/teachers')} className="inline-flex items-center gap-1 hover:text-indigo-900 cursor-pointer">
              Professores <ArrowUpRight size={13} />
            </button>
          </div>
        </div>

        {slots.length > 0 ? (
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
            {slots.map(sl => (
              <div
                key={`${sl.slotKey}-${sl.subject?.id || sl.slotLabel}`}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="text-[11px] font-semibold text-indigo-700 tabular-nums">{sl.slotLabel}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {sl.subject?.name || 'Disciplina não localizada'}
                    </p>
                    {sl.subject?.code && (
                      <span className="text-[11px] text-slate-400 tabular-nums">{sl.subject.code}</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                    <UserCheck size={12} className="text-slate-400 shrink-0" />
                    {sl.teacherName ? (
                      <button
                        type="button"
                        onClick={() => sl.subject?.teacher_id && onNavigateModule('/teachers', { teacherId: sl.subject.teacher_id })}
                        className="hover:text-indigo-700 hover:underline cursor-pointer"
                      >
                        {sl.teacherName}
                      </button>
                    ) : (
                      <span className="italic text-slate-400">Sem professor titular definido</span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 tabular-nums shrink-0">
                  <span>{sl.assessmentsCount} aval. · {sl.attendancesCount} chamadas</span>
                  {sl.subject && (
                    <button
                      type="button"
                      onClick={() => {
                        sessionStorage.setItem('grades_redirect', JSON.stringify({ classId: cid, subjectId: sl.subject.id }));
                        onNavigateModule('/grades');
                      }}
                      className="font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                    >
                      Notas
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="border border-dashed border-slate-200 rounded-xl py-10 px-4 text-center space-y-1">
            <BookOpen size={20} className="mx-auto text-slate-300" />
            <p className="text-xs font-semibold text-slate-600">Nenhuma disciplina vinculada a esta turma.</p>
            <p className="text-[11px] text-slate-400">
              Clique em Editar para definir os horários e disciplinas do 1º e 2º semestre.
            </p>
          </div>
        )}
      </div>
    );
  }

  // History & Academic tab
  const classAssessmentsCount = assessments.filter(a => String(a.class_id) === cid).length;
  const classGradesCount = grades.filter(g => String(g.class_id) === cid).length;
  const classAttendancesCount = attendances.filter(a => String(a.class_id) === cid).length;
  const academicYear = extractAcademicYear(classItem);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900">Histórico &amp; Acadêmico ({academicYear})</h4>
          <p className="text-xs text-slate-500">
            Resumo real da turma e registros congelados de grade e docentes.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenStudents}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
        >
          <Users size={13} />
          Ver {studentsCount} alunos
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-slate-50/70 border border-slate-200 rounded-xl px-4 py-3">
          <p className="text-[11px] font-semibold text-slate-500">Alunos</p>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{studentsCount}</p>
        </div>
        <div className="bg-slate-50/70 border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Avaliações</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{classAssessmentsCount}</p>
          </div>
          <FileSpreadsheet size={16} className="text-slate-400" />
        </div>
        <div className="bg-slate-50/70 border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Notas</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{classGradesCount}</p>
          </div>
          <ClipboardCheck size={16} className="text-slate-400" />
        </div>
        <div className="bg-slate-50/70 border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Chamadas</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{classAttendancesCount}</p>
          </div>
          <CalendarDays size={16} className="text-slate-400" />
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-[11px] font-semibold text-slate-500">Registros históricos congelados desta turma</p>
        {history.snapshots.length > 0 ? (
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
            {history.snapshots.map((snap, idx) => (
              <div key={snap.id || idx} className="px-4 py-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 tabular-nums">
                    Ano {snap.academic_year} · {snap.reason === 'closure' ? 'Encerramento da turma' : 'Atualização de grade'}
                  </span>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {snap.recorded_at ? new Date(snap.recorded_at).toLocaleDateString('pt-BR') : ''}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {snap.course_name || '—'} · {snap.status} · {snap.students_count} alunos no momento do registro
                </p>
                {snap.slots?.length > 0 && (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[11px] text-slate-600">
                    {snap.slots.map((sl, si) => (
                      <span key={`${sl.slot_key}-${si}`}>
                        <strong className="text-slate-800">{sl.slot_label}:</strong> {sl.subject_name}
                        {sl.teacher_name ? ` (${sl.teacher_name})` : ''}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="border border-dashed border-slate-200 rounded-xl py-8 px-4 text-center space-y-1">
            <History size={20} className="mx-auto text-slate-300" />
            <p className="text-xs font-semibold text-slate-600">Nenhum registro congelado ainda.</p>
            <p className="text-[11px] text-slate-400">
              Ao salvar alterações de grade ou encerrar a turma, o sistema grava automaticamente uma cópia fiel das disciplinas e professores deste ano.
            </p>
          </div>
        )}
      </div>

      {history.teacherChanges.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <p className="text-[11px] font-semibold text-slate-500">Trocas de professor registradas nas disciplinas desta turma</p>
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
            {history.teacherChanges.slice(0, 8).map((ch, idx) => (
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
