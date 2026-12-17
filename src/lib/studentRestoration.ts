import {
  getTodayLocalYYYYMMDD,
  isEnrollmentActive,
  isStudentActive,
  parseDateToDB,
  registrationNumbersMatch
} from './utils';

export type RestoreDateFilterMode = 'date' | 'all';

export interface RestorableStudentCandidate {
  student: any;
  inactivationDate: string; // YYYY-MM-DD or ''
  hasExplicitInactivationDate: boolean;
  linkType: 'direct' | 'enrollment' | 'both' | 'history';
  matchedEnrollments: any[];
}

export interface EnrollmentRestorationPlan {
  alreadyActiveInTarget: boolean;
  reactivateEnrollmentIds: string[];
  createEnrollment: boolean;
  enrollmentDateForNew: string;
}

/**
 * Normaliza qualquer string de data (YYYY-MM-DD, ISO timestamp ou DD/MM/YYYY)
 * para YYYY-MM-DD no calendário local quando aplicável.
 */
export function normalizeYYYYMMDD(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  if (!trimmed) return '';

  const isoPrefix = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoPrefix) {
    if (trimmed.includes('T') && (trimmed.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(trimmed))) {
      const parsed = new Date(trimmed);
      if (!isNaN(parsed.getTime())) {
        const y = parsed.getFullYear();
        const m = String(parsed.getMonth() + 1).padStart(2, '0');
        const d = String(parsed.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
    }
    return `${isoPrefix[1]}-${isoPrefix[2]}-${isoPrefix[3]}`;
  }

  const parsedDb = parseDateToDB(trimmed);
  if (parsedDb && /^\d{4}-\d{2}-\d{2}$/.test(parsedDb)) {
    return parsedDb;
  }

  return '';
}

export function extractInactivationDateFromObservations(observations?: string | null): string {
  if (!observations) return '';
  const str = String(observations);

  const directTag = str.match(/\[INATIVACAO_DATA:([^\]]+)\]/);
  if (directTag && directTag[1]) {
    const normalized = normalizeYYYYMMDD(directTag[1]);
    if (normalized) return normalized;
  }

  const match = str.match(/\[METADATA:(\{[\s\S]*?\})\]/);
  if (!match || !match[1]) return '';
  try {
    const meta = JSON.parse(match[1]);
    return normalizeYYYYMMDD(meta.inactivation_date || meta.exit_date);
  } catch {
    return '';
  }
}

export function stripInactivationObservations(observations?: string | null): string {
  if (!observations) return '';
  return String(observations)
    .replace(/\[INATIVACAO_DATA:[^\]]*\]/g, '')
    .replace(/\[INATIVACAO_MOTIVO:[\s\S]*?\]/g, '')
    .replace(/\[METADATA:(\{[\s\S]*?\})\]/g, (_full, jsonStr) => {
      try {
        const meta = JSON.parse(jsonStr);
        delete meta.inactivation_date;
        delete meta.exit_date;
        delete meta.inactivation_reason;
        return Object.keys(meta).length > 0 ? `[METADATA:${JSON.stringify(meta)}]` : '';
      } catch {
        return _full;
      }
    })
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function stampInactivationObservations(
  observations: string | undefined | null,
  dateYmd?: string | null,
  reason?: string | null
): string {
  const base = stripInactivationObservations(observations);
  const parts = base ? [base] : [];
  const normDate = normalizeYYYYMMDD(dateYmd);
  if (normDate) {
    parts.push(`[INATIVACAO_DATA:${normDate}]`);
  }
  const cleanReason = reason ? String(reason).replace(/[\[\]]/g, '').trim() : '';
  if (cleanReason) {
    parts.push(`[INATIVACAO_MOTIVO:${cleanReason}]`);
  }
  return parts.join(' ').trim();
}

/**
 * Extrai a data efetiva de inativação do aluno para uma turma.
 * Prioriza campos explícitos de inativação (aluno, matrícula, observações) antes de recorrer ao updated_at.
 */
export function extractStudentInactivationDate(
  student: any,
  classEnrollments: any[] = []
): { date: string; isExplicit: boolean } {
  const fromStudent = normalizeYYYYMMDD(student?.inactivation_date);
  if (fromStudent) {
    return { date: fromStudent, isExplicit: true };
  }

  const closedEnrollments = [...(classEnrollments || [])]
    .filter(e => e && !isEnrollmentActive(e))
    .sort((a, b) =>
      String(b.inactivation_date || b.exit_date || b.updated_at || b.created_at || '').localeCompare(
        String(a.inactivation_date || a.exit_date || a.updated_at || a.created_at || '')
      )
    );

  for (const enr of closedEnrollments) {
    const fromEnr = normalizeYYYYMMDD(enr.inactivation_date || enr.exit_date);
    if (fromEnr) {
      return { date: fromEnr, isExplicit: true };
    }
  }

  const fromObs = extractInactivationDateFromObservations(student?.observations);
  if (fromObs) {
    return { date: fromObs, isExplicit: true };
  }

  const fromUpdated = normalizeYYYYMMDD(student?.updated_at);
  if (fromUpdated) {
    return { date: fromUpdated, isExplicit: false };
  }

  for (const enr of closedEnrollments) {
    const fromEnrUpdated = normalizeYYYYMMDD(enr.updated_at);
    if (fromEnrUpdated) {
      return { date: fromEnrUpdated, isExplicit: false };
    }
  }

  return { date: '', isExplicit: false };
}

export function doesStudentMatchEnrollment(student: any, enrollment: any): boolean {
  if (!student || !enrollment || !enrollment.student_id) return false;
  const enrStudentId = String(enrollment.student_id).trim();
  if (student.id && String(student.id).trim() === enrStudentId) return true;
  if (student.registration_number && registrationNumbersMatch(enrStudentId, String(student.registration_number))) {
    return true;
  }
  return false;
}

function studentMatchesDirectClass(student: any, classId: string): boolean {
  if (!student || !classId) return false;
  if (student.class_id === classId || student.current_class_id === classId) {
    return true;
  }
  if (Array.isArray(student.class_ids) && student.class_ids.includes(classId)) {
    return true;
  }
  return false;
}

/**
 * Avalia se um aluno corresponde ao filtro de turma selecionado na tela de Alunos,
 * considerando matrículas inativas/encerradas quando filtrando Inativos ou Todos.
 */
export function doesStudentMatchClassFilter(params: {
  student: any;
  classId: string;
  enrollments?: any[];
  statusFilter?: 'Ativo' | 'Inativo' | 'Todos';
}): boolean {
  const { student, classId, enrollments = [], statusFilter = 'Todos' } = params;
  if (!student) return false;
  if (!classId) return true;

  const studentEnrs = (enrollments || []).filter(e => doesStudentMatchEnrollment(student, e));
  const enrsInTarget = studentEnrs.filter(e => e.class_id === classId);
  const hasActiveHere = enrsInTarget.some(e => isEnrollmentActive(e));
  const hasInactiveHere = enrsInTarget.some(e => !isEnrollmentActive(e));
  const hasActiveOther = studentEnrs.some(e => e.class_id !== classId && isEnrollmentActive(e));
  const isDirectMatch = studentMatchesDirectClass(student, classId);

  if (statusFilter === 'Ativo') {
    if (hasActiveHere) return true;
    if (hasInactiveHere) return false;
    return isDirectMatch && !hasActiveOther;
  }

  return isDirectMatch || enrsInTarget.length > 0;
}

/**
 * Localiza alunos vinculados à turma (diretamente, por matrícula — incluindo RA normalizado — ou histórico)
 * que estão inativos ou possuem matrícula inativa nessa turma, permitindo filtrar por data de inativação.
 */
export function findRestorableClassStudents(params: {
  students: any[];
  classId: string;
  enrollments?: any[];
  attendances?: any[];
  grades?: any[];
  dateFilterMode?: RestoreDateFilterMode;
  targetDate?: string;
}): RestorableStudentCandidate[] {
  const {
    students,
    classId,
    enrollments = [],
    attendances = [],
    grades = [],
    dateFilterMode = 'date',
    targetDate = getTodayLocalYYYYMMDD()
  } = params;

  if (!Array.isArray(students) || !classId) return [];

  const normalizedTargetDate = normalizeYYYYMMDD(targetDate) || getTodayLocalYYYYMMDD();

  const classEnrollments = (enrollments || []).filter(e => e && e.class_id === classId && e.student_id);

  const historyStudentKeys = new Set<string>();
  const historyRegNumbers: string[] = [];
  for (const record of [...(attendances || []), ...(grades || [])]) {
    if (!record || record.class_id !== classId || !record.student_id) continue;
    const key = String(record.student_id).trim();
    if (key) {
      historyStudentKeys.add(key);
      if (key.includes('/')) historyRegNumbers.push(key);
    }
  }

  const results: RestorableStudentCandidate[] = [];
  const seenIds = new Set<string>();

  for (const student of students) {
    if (!student || !student.id) continue;
    const idStr = String(student.id);
    if (seenIds.has(idStr)) continue;

    const matchedEnrollments = classEnrollments.filter(e => doesStudentMatchEnrollment(student, e));
    const hasDirect = studentMatchesDirectClass(student, classId);
    const hasEnrollment = matchedEnrollments.length > 0;
    const hasHistory =
      historyStudentKeys.has(idStr) ||
      (student.registration_number &&
        (historyStudentKeys.has(String(student.registration_number).trim()) ||
          historyRegNumbers.some(reg => registrationNumbersMatch(reg, String(student.registration_number)))));

    if (!hasDirect && !hasEnrollment && !hasHistory) continue;

    const studentActive = isStudentActive(student);
    const hasActiveEnrollmentHere = matchedEnrollments.some(e => isEnrollmentActive(e));
    const hasInactiveEnrollmentHere = matchedEnrollments.some(e => !isEnrollmentActive(e));

    // Para vínculo apenas de histórico (chamada/nota sem enrollment/class_id), só considera se o aluno está inativo
    const isRestorable =
      hasDirect || hasEnrollment
        ? !studentActive || (!hasActiveEnrollmentHere && hasInactiveEnrollmentHere)
        : !studentActive;

    if (!isRestorable) continue;

    const { date: inactivationDate, isExplicit } = extractStudentInactivationDate(
      student,
      matchedEnrollments
    );

    if (dateFilterMode === 'date' && normalizedTargetDate) {
      if (inactivationDate !== normalizedTargetDate) {
        continue;
      }
    }

    const linkType: RestorableStudentCandidate['linkType'] =
      hasDirect && hasEnrollment
        ? 'both'
        : hasDirect
          ? 'direct'
          : hasEnrollment
            ? 'enrollment'
            : 'history';

    seenIds.add(idStr);
    results.push({
      student,
      inactivationDate,
      hasExplicitInactivationDate: isExplicit,
      linkType,
      matchedEnrollments
    });
  }

  return results.sort((a, b) => {
    const nameA = String(a.student.name || a.student.full_name || '');
    const nameB = String(b.student.name || b.student.full_name || '');
    return nameA.localeCompare(nameB, 'pt-BR', { sensitivity: 'base' });
  });
}

/**
 * Monta um payload limpo para reativar o aluno, removendo flags legadas (`is_former_student`, `active=false`),
 * limpando tags de inativação e garantindo vínculo válido em `class_id`.
 */
export function buildStudentReactivationPatch(params: {
  student: any;
  targetClassId: string;
  validClassIds?: Set<string>;
  hasActiveOtherClass?: boolean;
}): Record<string, any> {
  const { student, targetClassId, validClassIds, hasActiveOtherClass = false } = params;
  const currentClassValid = Boolean(
    student?.class_id && (!validClassIds || validClassIds.has(student.class_id))
  );
  const nextClassId =
    !student?.class_id || !currentClassValid || (!hasActiveOtherClass && student.class_id !== targetClassId)
      ? targetClassId
      : student.class_id;

  const cleanedObs = student?.observations !== undefined
    ? stripInactivationObservations(student.observations)
    : undefined;

  const patch: Record<string, any> = {
    status: 'Ativo',
    inactivation_date: null,
    inactivation_reason: null,
    class_id: nextClassId,
    ...(cleanedObs !== undefined ? { observations: cleanedObs } : {})
  };

  if (student && 'is_former_student' in student) {
    patch.is_former_student = false;
  }
  if (student && 'active' in student) {
    patch.active = true;
  }
  if (student && 'is_active' in student) {
    patch.is_active = true;
  }

  return patch;
}

/**
 * Planeja como reativar o vínculo de matrícula do aluno na turma ao restaurá-lo:
 * - Se já houver matrícula ativa na turma, não duplica.
 * - Se houver matrícula inativa cuja data de saída corresponde à data restaurada (ou sem data),
 *   reativa a própria linha mantendo a data original de matrícula (sem fragmentar o ano letivo).
 * - Se só houver matrícula fechada de um ciclo anterior diferente, preserva-a e abre uma nova ativa.
 */
export function buildEnrollmentRestorationPlan(params: {
  student: any;
  studentEnrollments: any[];
  targetClassId: string;
  restorationTargetDate?: string;
  todayDate?: string;
}): EnrollmentRestorationPlan {
  const {
    student,
    studentEnrollments = [],
    targetClassId,
    restorationTargetDate,
    todayDate = getTodayLocalYYYYMMDD()
  } = params;

  const targetEnrs = (studentEnrollments || []).filter(e => e && e.class_id === targetClassId);
  const alreadyActiveInTarget = targetEnrs.some(e => isEnrollmentActive(e));

  if (alreadyActiveInTarget) {
    return {
      alreadyActiveInTarget: true,
      reactivateEnrollmentIds: [],
      createEnrollment: false,
      enrollmentDateForNew: todayDate
    };
  }

  const normalizedRestoreDate = normalizeYYYYMMDD(restorationTargetDate || student?.inactivation_date);
  const sortedClosed = [...targetEnrs]
    .filter(e => !isEnrollmentActive(e))
    .sort((a, b) =>
      String(b.inactivation_date || b.enrollment_date || b.created_at || '').localeCompare(
        String(a.inactivation_date || a.enrollment_date || a.created_at || '')
      )
    );

  if (sortedClosed.length > 0) {
    const latestClosed = sortedClosed[0];
    const closedDate = normalizeYYYYMMDD(latestClosed.inactivation_date || latestClosed.exit_date);
    const closedStatus = String(latestClosed.status || '').trim().toLowerCase();
    const isConcludedStatus = [
      'concluído',
      'concluido',
      'concluída',
      'concluida',
      'encerrado',
      'encerrada'
    ].includes(closedStatus);
    const isSameCalendarYear = !closedDate || closedDate.substring(0, 4) === todayDate.substring(0, 4);
    const matchesSameCycleExit =
      !isConcludedStatus &&
      isSameCalendarYear &&
      (!closedDate ||
        !normalizedRestoreDate ||
        closedDate === normalizedRestoreDate ||
        closedDate === todayDate);

    if (matchesSameCycleExit && latestClosed.id) {
      return {
        alreadyActiveInTarget: false,
        reactivateEnrollmentIds: [latestClosed.id],
        createEnrollment: false,
        enrollmentDateForNew: normalizeYYYYMMDD(latestClosed.enrollment_date) || todayDate
      };
    }
  }

  const studentStart = normalizeYYYYMMDD(student?.start_date);
  return {
    alreadyActiveInTarget: false,
    reactivateEnrollmentIds: [],
    createEnrollment: true,
    enrollmentDateForNew: sortedClosed.length > 0 ? todayDate : (studentStart || todayDate)
  };
}
