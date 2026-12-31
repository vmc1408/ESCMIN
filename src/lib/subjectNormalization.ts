import { sanitizeClassPersistPayload } from './classFiltering';

export const CANONICAL_SUBJECT_YEARS = ['1º Ano', '2º Ano', '3º Ano', '4º Ano', 'Curso Extra'] as const;
export const CANONICAL_SUBJECT_SEMESTERS = ['1º Sem.', '2º Sem.', 'Anual'] as const;

export type ClassSlotKey = 'sem1_h1' | 'sem1_h2' | 'sem2_h1' | 'sem2_h2';

export const CLASS_SLOT_OPTIONS: { key: ClassSlotKey; semesterNumber: 1 | 2; semesterLabel: '1º Sem.' | '2º Sem.'; slotLabel: string; field: string }[] = [
  { key: 'sem1_h1', semesterNumber: 1, semesterLabel: '1º Sem.', slotLabel: '1º Sem. · 1º Horário', field: 'subject_id_sem1_h1' },
  { key: 'sem1_h2', semesterNumber: 1, semesterLabel: '1º Sem.', slotLabel: '1º Sem. · 2º Horário', field: 'subject_id_sem1_h2' },
  { key: 'sem2_h1', semesterNumber: 2, semesterLabel: '2º Sem.', slotLabel: '2º Sem. · 1º Horário', field: 'subject_id_sem2_h1' },
  { key: 'sem2_h2', semesterNumber: 2, semesterLabel: '2º Sem.', slotLabel: '2º Sem. · 2º Horário', field: 'subject_id_sem2_h2' },
];

export const normalizeSubjectYearLabel = (raw?: string | number | null): string => {
  if (raw === undefined || raw === null) return '';
  const text = String(raw).trim();
  if (!text) return '';
  const lower = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/°/g, 'º')
    .trim();

  if (
    lower.includes('extra') ||
    lower.includes('5º') ||
    lower.includes('5 ano') ||
    lower.includes('5a') ||
    lower.includes('5th') ||
    lower === '5'
  ) {
    return 'Curso Extra';
  }
  if (/^1(º|o|a)?(\s*(ano|serie|periodo|modulo|th|st))?$/.test(lower) || lower.startsWith('1º ano') || lower.startsWith('1 ano')) {
    return '1º Ano';
  }
  if (/^2(º|o|a)?(\s*(ano|serie|periodo|modulo|th|nd))?$/.test(lower) || lower.startsWith('2º ano') || lower.startsWith('2 ano')) {
    return '2º Ano';
  }
  if (/^3(º|o|a)?(\s*(ano|serie|periodo|modulo|th|rd))?$/.test(lower) || lower.startsWith('3º ano') || lower.startsWith('3 ano')) {
    return '3º Ano';
  }
  if (/^4(º|o|a)?(\s*(ano|serie|periodo|modulo|th))?$/.test(lower) || lower.startsWith('4º ano') || lower.startsWith('4 ano')) {
    return '4º Ano';
  }

  return text;
};

export const normalizeSubjectSemesterLabel = (raw?: string | null): string => {
  if (raw === undefined || raw === null) return '';
  const text = String(raw).trim();
  if (!text) return '';
  const lower = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/°/g, 'º')
    .trim();

  if (lower.includes('anual') || lower.includes('geral') || lower.includes('ambos') || lower === 'ano todo') {
    return 'Anual';
  }
  if (lower === '1' || lower.startsWith('1º') || lower.startsWith('1o') || lower.startsWith('1 sem') || lower.includes('primeiro')) {
    return '1º Sem.';
  }
  if (lower === '2' || lower.startsWith('2º') || lower.startsWith('2o') || lower.startsWith('2 sem') || lower.includes('segundo')) {
    return '2º Sem.';
  }
  return text;
};

export const getCleanProgramContent = (raw?: string | null): string => {
  if (!raw) return '';
  return String(raw)
    .replace(/(?:\r?\n)?\[METADATA:\{[\s\S]*?\}\]/g, '')
    .replace(/(?:\r?\n)?\[UNIT_ID:[^\]]+\]/g, '')
    .replace(/\}\]\s*$/, '')
    .trim();
};

export const extractTeacherSubjectIds = (teacher: any): string[] => {
  if (!teacher) return [];
  let sIds: any = teacher.subject_ids || [];
  if (typeof sIds === 'string' && sIds.trim().startsWith('{')) {
    sIds = sIds.replace(/[{}]/g, '').split(',').map((s: string) => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
  } else if (typeof sIds === 'string' && sIds.trim().startsWith('[')) {
    try {
      sIds = JSON.parse(sIds);
    } catch {
      sIds = [];
    }
  }
  if ((!Array.isArray(sIds) || sIds.length === 0) && teacher.observations) {
    const match = String(teacher.observations).match(/\[SUBJECTS:(\[[\s\S]*?\])\]/);
    if (match && match[1]) {
      try {
        sIds = JSON.parse(match[1]);
      } catch {
        sIds = [];
      }
    }
  }
  return Array.isArray(sIds) ? Array.from(new Set(sIds.map(String).filter(Boolean))) : [];
};

export const buildTeacherPersistPayload = (
  teacher: any,
  nextSubjectIds: string[]
): { updatedTeacher: any; persistPayload: any } => {
  const uniqueIds = Array.from(new Set(nextSubjectIds.map(String).filter(Boolean)));
  const unitId = teacher.unit_id || 'matriz';

  let photoUrl = teacher.photo_url || '';
  if (!photoUrl && teacher.observations) {
    const pMatch = String(teacher.observations).match(/\[PHOTO_URL:([\s\S]*?)\]/);
    if (pMatch && pMatch[1]) photoUrl = pMatch[1];
  }

  const baseObs = String(teacher.observations || '')
    .replace(/\[SUBJECTS:(\[[\s\S]*?\])\]/g, '')
    .replace(/\[SUBJECTS:\[[\s\S]*?\]\]/g, '')
    .replace(/\[PHOTO_URL:[\s\S]*?\]/g, '')
    .replace(/\[UNIT_ID:[\s\S]*?\]/g, '')
    .replace(/\]\]$/g, '')
    .trim();

  const metaParts: string[] = [];
  if (uniqueIds.length > 0) metaParts.push(`[SUBJECTS:${JSON.stringify(uniqueIds)}]`);
  if (photoUrl) metaParts.push(`[PHOTO_URL:${photoUrl}]`);
  if (unitId) metaParts.push(`[UNIT_ID:${unitId}]`);

  const nextObs = [baseObs, ...metaParts].filter(Boolean).join('\n').trim();
  const updatedTeacher = {
    ...teacher,
    subject_ids: uniqueIds,
    observations: nextObs,
    unit_id: unitId
  };

  return {
    updatedTeacher,
    persistPayload: {
      subject_ids: uniqueIds,
      observations: nextObs,
      unit_id: unitId
    }
  };
};

export interface SubjectClassAllocation {
  slotKey: ClassSlotKey | 'list';
  semesterNumber: 1 | 2 | 3;
  semesterLabel: string;
  slotLabel: string;
}

export const findSubjectAllocationInClass = (
  cls: any,
  subjectId?: string
): SubjectClassAllocation | null => {
  if (!cls || !subjectId) return null;

  for (const opt of CLASS_SLOT_OPTIONS) {
    if (cls[opt.field] && String(cls[opt.field]) === String(subjectId)) {
      return {
        slotKey: opt.key,
        semesterNumber: opt.semesterNumber,
        semesterLabel: opt.semesterLabel,
        slotLabel: opt.slotLabel
      };
    }
  }

  if (cls.subject_id_sem1 && String(cls.subject_id_sem1) === String(subjectId)) {
    return { slotKey: 'sem1_h1', semesterNumber: 1, semesterLabel: '1º Sem.', slotLabel: '1º Sem. · 1º Horário' };
  }
  if (cls.subject_id_sem2 && String(cls.subject_id_sem2) === String(subjectId)) {
    return { slotKey: 'sem2_h1', semesterNumber: 2, semesterLabel: '2º Sem.', slotLabel: '2º Sem. · 1º Horário' };
  }

  if (Array.isArray(cls.subject_ids) && cls.subject_ids.map(String).includes(String(subjectId))) {
    return { slotKey: 'list', semesterNumber: 3, semesterLabel: 'Anual', slotLabel: 'Vinculada (sem horário fixo)' };
  }

  return null;
};

export const hasSemesterMismatch = (subjectSemester?: string, allocationSemester?: string): boolean => {
  const s = normalizeSubjectSemesterLabel(subjectSemester);
  const a = normalizeSubjectSemesterLabel(allocationSemester);
  if (!s || !a || s === 'Anual' || a === 'Anual') return false;
  return s !== a;
};

/**
 * Updates a class's semester slot allocation cleanly while preserving all existing metadata tags.
 */
export const applySubjectToClassSlot = (
  cls: any,
  subjectId: string,
  targetSlotKey: ClassSlotKey | null
): { updatedClass: any; persistPayload: Record<string, any> } => {
  let s1h1 = String(cls.subject_id_sem1_h1 || cls.subject_id_sem1 || '');
  let s1h2 = String(cls.subject_id_sem1_h2 || '');
  let s2h1 = String(cls.subject_id_sem2_h1 || cls.subject_id_sem2 || '');
  let s2h2 = String(cls.subject_id_sem2_h2 || '');

  // Remove subjectId from any previous slot first
  if (s1h1 === subjectId) s1h1 = '';
  if (s1h2 === subjectId) s1h2 = '';
  if (s2h1 === subjectId) s2h1 = '';
  if (s2h2 === subjectId) s2h2 = '';

  if (targetSlotKey === 'sem1_h1') s1h1 = subjectId;
  else if (targetSlotKey === 'sem1_h2') s1h2 = subjectId;
  else if (targetSlotKey === 'sem2_h1') s2h1 = subjectId;
  else if (targetSlotKey === 'sem2_h2') s2h2 = subjectId;

  const existingExtraIds = Array.isArray(cls.subject_ids)
    ? cls.subject_ids.map(String).filter((id: string) => id && id !== subjectId)
    : [];

  const cleanSubjectIds = Array.from(
    new Set([s1h1, s1h2, s2h1, s2h2, ...existingExtraIds].filter(Boolean))
  );

  // Preserve existing metadata dictionary cleanly
  let existingMeta: Record<string, any> = {};
  const rawObs = String(cls.observations || '');
  const metaMatch = rawObs.match(/\[METADATA:(\{[\s\S]*?\})\]/);
  if (metaMatch && metaMatch[1]) {
    try {
      existingMeta = JSON.parse(metaMatch[1]);
    } catch {
      existingMeta = {};
    }
  }

  const targetUnitId = cls.unit_id || existingMeta.unit_id || 'matriz';
  const nextMeta: Record<string, any> = {
    ...existingMeta,
    subject_id_sem1_h1: s1h1 || '',
    subject_id_sem1_h2: s1h2 || '',
    subject_id_sem2_h1: s2h1 || '',
    subject_id_sem2_h2: s2h2 || '',
    subject_id_sem1: s1h1 || s1h2 || '',
    subject_id_sem2: s2h1 || s2h2 || '',
    subject_ids: cleanSubjectIds,
    unit_id: targetUnitId
  };

  const cleanObs = rawObs
    .replace(/\[METADATA:\{[\s\S]*?\}\]/g, '')
    .replace(/\[UNIT_ID:[^\]]+\]/g, '')
    .replace(/\}\]$/g, '')
    .trim();

  const nextObs = [
    cleanObs,
    `[UNIT_ID:${targetUnitId}]`,
    `[METADATA:${JSON.stringify(nextMeta)}]`
  ]
    .filter(Boolean)
    .join('\n')
    .trim();

  const updatedClass = {
    ...cls,
    subject_id_sem1_h1: s1h1 || null,
    subject_id_sem1_h2: s1h2 || null,
    subject_id_sem2_h1: s2h1 || null,
    subject_id_sem2_h2: s2h2 || null,
    subject_id_sem1: s1h1 || s1h2 || null,
    subject_id_sem2: s2h1 || s2h2 || null,
    subject_ids: cleanSubjectIds,
    observations: nextObs,
    unit_id: targetUnitId
  };

  return {
    updatedClass,
    persistPayload: sanitizeClassPersistPayload({
      subject_id_sem1: updatedClass.subject_id_sem1,
      subject_id_sem2: updatedClass.subject_id_sem2,
      subject_ids: updatedClass.subject_ids,
      observations: updatedClass.observations,
      unit_id: updatedClass.unit_id
    })
  };
};
