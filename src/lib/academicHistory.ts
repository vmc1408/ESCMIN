import { saveData } from './database';
import {
  CLASS_SLOT_OPTIONS,
  extractTeacherSubjectIds,
  findSubjectAllocationInClass,
  normalizeSubjectSemesterLabel,
  normalizeSubjectYearLabel
} from './subjectNormalization';

export const CLASS_HISTORY_PREFIX = 'SISTEMA_HISTORICO_TURMA';
export const TEACHER_HISTORY_PREFIX = 'SISTEMA_HISTORICO_DOCENTE';

export interface HistorySlotSnapshot {
  slot_key: string;
  slot_label: string;
  subject_id: string;
  subject_name: string;
  teacher_id: string;
  teacher_name: string;
}

export interface ClassHistorySnapshot {
  id?: string;
  kind: 'class_snapshot';
  academic_year: string;
  class_id: string;
  class_name: string;
  class_code?: string;
  course_name?: string;
  year_label?: string;
  semester?: string;
  status?: string;
  unit_id?: string;
  students_count: number;
  slots: HistorySlotSnapshot[];
  reason: 'closure' | 'schedule_update';
  recorded_at: string;
}

export interface TeacherChangeSnapshot {
  id?: string;
  kind: 'teacher_change';
  academic_year: string;
  subject_id: string;
  subject_name: string;
  class_id?: string;
  class_name?: string;
  previous_teacher_id: string;
  previous_teacher_name: string;
  next_teacher_id: string;
  next_teacher_name: string;
  recorded_at: string;
}

export interface DerivedClassHistoryEntry {
  key: string;
  academicYear: string;
  classId: string;
  className: string;
  classCode: string;
  courseName: string;
  yearLabel: string;
  status: string;
  unitId?: string;
  studentsCount: number;
  assessmentsCount: number;
  gradesCount: number;
  attendancesCount: number;
  slots: HistorySlotSnapshot[];
  hasFrozenSnapshot: boolean;
  snapshotDate?: string;
}

export function extractAcademicYear(cls: any): string {
  const candidates = [cls?.start_year, cls?.academic_year, cls?.name, cls?.year];
  for (const val of candidates) {
    if (!val) continue;
    const m = String(val).match(/\b(20\d{2})\b/);
    if (m) return m[1];
  }
  const created = String(cls?.created_at || '');
  const cm = created.match(/\b(20\d{2})\b/);
  return cm ? cm[1] : String(new Date().getFullYear());
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildClassSlotsSnapshot(
  cls: any,
  subjects: any[],
  teachers: any[]
): HistorySlotSnapshot[] {
  const out: HistorySlotSnapshot[] = [];
  const seen = new Set<string>();

  for (const opt of CLASS_SLOT_OPTIONS) {
    const sid = cls?.[opt.field];
    if (!sid) continue;
    const sidStr = String(sid);
    seen.add(sidStr);
    const subj = subjects.find(s => String(s.id) === sidStr);
    const teacherId = subj?.teacher_id ? String(subj.teacher_id) : '';
    const teacher = teacherId ? teachers.find(t => String(t.id) === teacherId) : null;
    out.push({
      slot_key: opt.key,
      slot_label: opt.slotLabel,
      subject_id: sidStr,
      subject_name: subj?.name || 'Disciplina não localizada',
      teacher_id: teacherId,
      teacher_name: teacher?.name || ''
    });
  }

  if (Array.isArray(cls?.subject_ids)) {
    for (const rawId of cls.subject_ids) {
      if (!rawId) continue;
      const sidStr = String(rawId);
      if (seen.has(sidStr)) continue;
      seen.add(sidStr);
      const subj = subjects.find(s => String(s.id) === sidStr);
      const teacherId = subj?.teacher_id ? String(subj.teacher_id) : '';
      const teacher = teacherId ? teachers.find(t => String(t.id) === teacherId) : null;
      out.push({
        slot_key: 'list',
        slot_label: subj?.semester ? normalizeSubjectSemesterLabel(subj.semester) : 'Grade geral',
        subject_id: sidStr,
        subject_name: subj?.name || 'Disciplina não localizada',
        teacher_id: teacherId,
        teacher_name: teacher?.name || ''
      });
    }
  }

  return out;
}

export async function recordClassHistorySnapshot(params: {
  cls: any;
  subjects: any[];
  teachers: any[];
  studentsCount?: number;
  reason: 'closure' | 'schedule_update';
}): Promise<void> {
  try {
    const { cls, subjects, teachers, studentsCount = 0, reason } = params;
    if (!cls?.id) return;
    const academicYear = extractAcademicYear(cls);
    const payload: ClassHistorySnapshot = {
      kind: 'class_snapshot',
      academic_year: academicYear,
      class_id: String(cls.id),
      class_name: String(cls.name || ''),
      class_code: String(cls.code || ''),
      course_name: String(cls.course || ''),
      year_label: cls.year ? normalizeSubjectYearLabel(cls.year) : '',
      semester: cls.semester ? normalizeSubjectSemesterLabel(cls.semester) : '',
      status: String(cls.status || 'Ativo'),
      unit_id: cls.unit_id || undefined,
      students_count: studentsCount,
      slots: buildClassSlotsSnapshot(cls, subjects, teachers),
      reason,
      recorded_at: new Date().toISOString()
    };

    const todayIso = getTodayIso();
    const eventPayload: any = {
      title: `${CLASS_HISTORY_PREFIX}:${cls.id}:${academicYear}`,
      start_date: todayIso,
      end_date: todayIso,
      type: 'event',
      description: JSON.stringify(payload),
      created_at: new Date().toISOString()
    };
    if (cls.id) eventPayload.class_id = cls.id;
    if (cls.unit_id) eventPayload.unit_id = cls.unit_id;

    await saveData('calendar_events', undefined, eventPayload);
  } catch (err) {
    console.warn('Não foi possível gravar snapshot histórico da turma:', err);
  }
}

export async function recordTeacherChangeSnapshot(params: {
  subject: any;
  previousTeacherId?: string;
  nextTeacherId?: string;
  teachers: any[];
  academicYear?: string;
  cls?: any;
}): Promise<void> {
  try {
    const { subject, previousTeacherId = '', nextTeacherId = '', teachers, academicYear, cls } = params;
    if (!subject?.id) return;
    if (String(previousTeacherId || '') === String(nextTeacherId || '')) return;

    const prevTeacher = previousTeacherId
      ? teachers.find(t => String(t.id) === String(previousTeacherId))
      : null;
    const nextTeacher = nextTeacherId
      ? teachers.find(t => String(t.id) === String(nextTeacherId))
      : null;
    const yr = academicYear || (cls ? extractAcademicYear(cls) : String(new Date().getFullYear()));

    const payload: TeacherChangeSnapshot = {
      kind: 'teacher_change',
      academic_year: yr,
      subject_id: String(subject.id),
      subject_name: String(subject.name || ''),
      class_id: cls?.id ? String(cls.id) : undefined,
      class_name: cls?.name ? String(cls.name) : undefined,
      previous_teacher_id: String(previousTeacherId || ''),
      previous_teacher_name: prevTeacher?.name || 'Sem titular',
      next_teacher_id: String(nextTeacherId || ''),
      next_teacher_name: nextTeacher?.name || 'Sem titular',
      recorded_at: new Date().toISOString()
    };

    const todayIso = getTodayIso();
    const eventPayload: any = {
      title: `${TEACHER_HISTORY_PREFIX}:${subject.id}:${yr}`,
      start_date: todayIso,
      end_date: todayIso,
      type: 'event',
      description: JSON.stringify(payload),
      created_at: new Date().toISOString()
    };
    if (subject.unit_id) eventPayload.unit_id = subject.unit_id;

    await saveData('calendar_events', undefined, eventPayload);
  } catch (err) {
    console.warn('Não foi possível gravar histórico de alteração docente:', err);
  }
}

export function isSystemHistoryEvent(ev: any): boolean {
  const title = String(ev?.title || '');
  return title.startsWith(CLASS_HISTORY_PREFIX) || title.startsWith(TEACHER_HISTORY_PREFIX);
}

export function parseHistoryEvents(calendarEvents: any[]): {
  classSnapshots: ClassHistorySnapshot[];
  teacherChanges: TeacherChangeSnapshot[];
} {
  const classSnapshots: ClassHistorySnapshot[] = [];
  const teacherChanges: TeacherChangeSnapshot[] = [];

  for (const ev of calendarEvents || []) {
    const title = String(ev?.title || '');
    if (title.startsWith(CLASS_HISTORY_PREFIX) && ev?.description) {
      try {
        const parsed = JSON.parse(String(ev.description));
        if (parsed?.kind === 'class_snapshot') {
          classSnapshots.push({ ...parsed, id: ev.id });
        }
      } catch {
        // ignore malformed event
      }
    } else if (title.startsWith(TEACHER_HISTORY_PREFIX) && ev?.description) {
      try {
        const parsed = JSON.parse(String(ev.description));
        if (parsed?.kind === 'teacher_change') {
          teacherChanges.push({ ...parsed, id: ev.id });
        }
      } catch {
        // ignore malformed event
      }
    }
  }

  classSnapshots.sort((a, b) => String(b.recorded_at || '').localeCompare(String(a.recorded_at || '')));
  teacherChanges.sort((a, b) => String(b.recorded_at || '').localeCompare(String(a.recorded_at || '')));

  return { classSnapshots, teacherChanges };
}

export function buildDerivedAcademicHistory(params: {
  classes: any[];
  subjects: any[];
  teachers: any[];
  enrollments?: any[];
  assessments?: any[];
  grades?: any[];
  attendances?: any[];
  calendarEvents?: any[];
}): {
  entries: DerivedClassHistoryEntry[];
  years: string[];
  classSnapshots: ClassHistorySnapshot[];
  teacherChanges: TeacherChangeSnapshot[];
} {
  const {
    classes = [],
    subjects = [],
    teachers = [],
    enrollments = [],
    assessments = [],
    grades = [],
    attendances = [],
    calendarEvents = []
  } = params;

  const { classSnapshots, teacherChanges } = parseHistoryEvents(calendarEvents);

  // Keep latest frozen snapshot per class_id + academic_year
  const latestSnapshotMap = new Map<string, ClassHistorySnapshot>();
  for (const snap of classSnapshots) {
    const key = `${snap.class_id}::${snap.academic_year}`;
    if (!latestSnapshotMap.has(key)) {
      latestSnapshotMap.set(key, snap);
    }
  }

  const enrollCountByClass = new Map<string, Set<string>>();
  for (const enr of enrollments) {
    if (!enr?.class_id || !enr?.student_id) continue;
    const cid = String(enr.class_id);
    if (!enrollCountByClass.has(cid)) enrollCountByClass.set(cid, new Set());
    enrollCountByClass.get(cid)!.add(String(enr.student_id));
  }

  const assessmentsByClass = new Map<string, number>();
  for (const a of assessments) {
    if (!a?.class_id) continue;
    const cid = String(a.class_id);
    assessmentsByClass.set(cid, (assessmentsByClass.get(cid) || 0) + 1);
  }

  const gradesByClass = new Map<string, number>();
  for (const g of grades) {
    if (!g?.class_id) continue;
    const cid = String(g.class_id);
    gradesByClass.set(cid, (gradesByClass.get(cid) || 0) + 1);
  }

  const attendancesByClass = new Map<string, number>();
  for (const att of attendances) {
    if (!att?.class_id) continue;
    const cid = String(att.class_id);
    attendancesByClass.set(cid, (attendancesByClass.get(cid) || 0) + 1);
  }

  const entryMap = new Map<string, DerivedClassHistoryEntry>();

  for (const cls of classes) {
    const cid = String(cls.id);
    const academicYear = extractAcademicYear(cls);
    const key = `${cid}::${academicYear}`;
    const snap = latestSnapshotMap.get(key);
    const liveSlots = buildClassSlotsSnapshot(cls, subjects, teachers);
    const slots = snap && Array.isArray(snap.slots) && snap.slots.length > 0 ? snap.slots : liveSlots;
    const liveStudents = enrollCountByClass.get(cid)?.size || 0;

    entryMap.set(key, {
      key,
      academicYear,
      classId: cid,
      className: String(snap?.class_name || cls.name || ''),
      classCode: String(snap?.class_code || cls.code || ''),
      courseName: String(snap?.course_name || cls.course || ''),
      yearLabel: snap?.year_label || (cls.year ? normalizeSubjectYearLabel(cls.year) : ''),
      status: String(cls.status || snap?.status || 'Ativo'),
      unitId: cls.unit_id || snap?.unit_id,
      studentsCount: Math.max(liveStudents, snap?.students_count || 0),
      assessmentsCount: assessmentsByClass.get(cid) || 0,
      gradesCount: gradesByClass.get(cid) || 0,
      attendancesCount: attendancesByClass.get(cid) || 0,
      slots,
      hasFrozenSnapshot: Boolean(snap),
      snapshotDate: snap?.recorded_at
    });
  }

  // Also include historical snapshots whose class may have been removed or archived
  for (const [key, snap] of latestSnapshotMap.entries()) {
    if (entryMap.has(key)) continue;
    entryMap.set(key, {
      key,
      academicYear: snap.academic_year,
      classId: snap.class_id,
      className: snap.class_name,
      classCode: snap.class_code || '',
      courseName: snap.course_name || '',
      yearLabel: snap.year_label || '',
      status: snap.status || 'Encerrada',
      unitId: snap.unit_id,
      studentsCount: snap.students_count || 0,
      assessmentsCount: assessmentsByClass.get(snap.class_id) || 0,
      gradesCount: gradesByClass.get(snap.class_id) || 0,
      attendancesCount: attendancesByClass.get(snap.class_id) || 0,
      slots: snap.slots || [],
      hasFrozenSnapshot: true,
      snapshotDate: snap.recorded_at
    });
  }

  const entries = Array.from(entryMap.values()).sort((a, b) => {
    const yr = b.academicYear.localeCompare(a.academicYear);
    if (yr !== 0) return yr;
    return a.className.localeCompare(b.className, 'pt-BR');
  });

  const years = Array.from(new Set(entries.map(e => e.academicYear).filter(Boolean))).sort((a, b) => b.localeCompare(a));

  return { entries, years, classSnapshots, teacherChanges };
}

export function getTeacherHistorySummary(params: {
  teacherId: string;
  classes: any[];
  subjects: any[];
  teachers: any[];
  assessments?: any[];
  grades?: any[];
  attendances?: any[];
  calendarEvents?: any[];
}) {
  const { teacherId, classes, subjects, teachers, assessments = [], grades = [], attendances = [], calendarEvents = [] } = params;
  const tid = String(teacherId);
  const teacher = teachers.find(t => String(t.id) === tid);
  const qualifiedSubjectIds = teacher ? extractTeacherSubjectIds(teacher) : [];
  const primarySubjectIds = subjects
    .filter(s => String(s.teacher_id || '') === tid)
    .map(s => String(s.id));

  const relatedSubjectIds = new Set<string>([...qualifiedSubjectIds, ...primarySubjectIds]);
  const { classSnapshots, teacherChanges } = parseHistoryEvents(calendarEvents);

  // Include classes where teacher is linked via snapshot slots OR via currently assigned primary/qualified subjects
  const classRecords: {
    classId: string;
    className: string;
    classCode: string;
    courseName: string;
    academicYear: string;
    status: string;
    subjectId: string;
    subjectName: string;
    slotLabel: string;
    role: 'Titular' | 'Habilitado' | 'Histórico';
    assessmentsCount: number;
    gradesCount: number;
    attendancesCount: number;
    isFrozen: boolean;
  }[] = [];

  const seenPair = new Set<string>();

  for (const snap of classSnapshots) {
    for (const slot of snap.slots || []) {
      if (String(slot.teacher_id) !== tid) continue;
      const pk = `${snap.class_id}::${slot.subject_id}`;
      if (seenPair.has(pk)) continue;
      seenPair.add(pk);
      classRecords.push({
        classId: snap.class_id,
        className: snap.class_name,
        classCode: snap.class_code || '',
        courseName: snap.course_name || '',
        academicYear: snap.academic_year,
        status: snap.status || 'Encerrada',
        subjectId: slot.subject_id,
        subjectName: slot.subject_name,
        slotLabel: slot.slot_label,
        role: 'Histórico',
        assessmentsCount: assessments.filter(a => String(a.class_id) === snap.class_id && String(a.subject_id) === slot.subject_id).length,
        gradesCount: grades.filter(g => String(g.class_id) === snap.class_id && String(g.subject_id) === slot.subject_id).length,
        attendancesCount: attendances.filter(a => String(a.class_id) === snap.class_id && String(a.subject_id) === slot.subject_id).length,
        isFrozen: true
      });
    }
  }

  for (const cls of classes) {
    for (const sid of relatedSubjectIds) {
      const alloc = findSubjectAllocationInClass(cls, sid);
      if (!alloc) continue;
      const pk = `${cls.id}::${sid}`;
      if (seenPair.has(pk)) continue;
      seenPair.add(pk);
      const subj = subjects.find(s => String(s.id) === sid);
      const isPrimary = primarySubjectIds.includes(sid);
      classRecords.push({
        classId: String(cls.id),
        className: String(cls.name || ''),
        classCode: String(cls.code || ''),
        courseName: String(cls.course || ''),
        academicYear: extractAcademicYear(cls),
        status: String(cls.status || 'Ativo'),
        subjectId: sid,
        subjectName: subj?.name || 'Disciplina',
        slotLabel: alloc.slotLabel,
        role: isPrimary ? 'Titular' : 'Habilitado',
        assessmentsCount: assessments.filter(a => String(a.class_id) === String(cls.id) && String(a.subject_id) === sid).length,
        gradesCount: grades.filter(g => String(g.class_id) === String(cls.id) && String(g.subject_id) === sid).length,
        attendancesCount: attendances.filter(a => String(a.class_id) === String(cls.id) && String(a.subject_id) === sid).length,
        isFrozen: false
      });
    }
  }

  classRecords.sort((a, b) => {
    const yr = b.academicYear.localeCompare(a.academicYear);
    if (yr !== 0) return yr;
    return a.className.localeCompare(b.className, 'pt-BR');
  });

  const changesForTeacher = teacherChanges.filter(
    ch => String(ch.previous_teacher_id) === tid || String(ch.next_teacher_id) === tid
  );

  return { classRecords, changesForTeacher, primarySubjectIds, qualifiedSubjectIds };
}
