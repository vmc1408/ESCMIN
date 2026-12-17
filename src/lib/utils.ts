import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

import { format } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

export const DATE_INPUT_MIN = '1900-01-01';
export const DATE_INPUT_MAX = '2100-12-31';
export const HISTORICAL_DATE_INPUT_MIN = '1500-01-01';

/**
 * Validates that a date string (YYYY-MM-DD or DD/MM/YYYY, with optional ISO T suffix)
 * represents a real calendar date with a 4-digit year within allowed bounds.
 */
export function isValidDateString(
  dateStr: string | null | undefined,
  options?: { minYear?: number; maxYear?: number }
): boolean {
  if (!dateStr || typeof dateStr !== 'string') return false;
  const trimmed = dateStr.trim();
  if (!trimmed) return false;

  const minYear = options?.minYear ?? 1900;
  const maxYear = options?.maxYear ?? 2100;

  let clean = trimmed;
  if (trimmed.includes('T')) {
    const isoPrefixMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})T/);
    if (!isoPrefixMatch) return false;
    clean = isoPrefixMatch[1];
  }

  let year: number;
  let month: number;
  let day: number;

  const ymdMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymdMatch) {
    year = parseInt(ymdMatch[1], 10);
    month = parseInt(ymdMatch[2], 10);
    day = parseInt(ymdMatch[3], 10);
  } else {
    const dmyMatch = clean.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!dmyMatch) return false;
    day = parseInt(dmyMatch[1], 10);
    month = parseInt(dmyMatch[2], 10);
    year = parseInt(dmyMatch[3], 10);
  }

  if (year < minYear || year > maxYear) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;

  const d = new Date(year, month - 1, day);
  return (
    !isNaN(d.getTime()) &&
    d.getFullYear() === year &&
    d.getMonth() === month - 1 &&
    d.getDate() === day
  );
}

/**
 * Prevents HTML5 <input type="date"> from storing >4-digit years (e.g. 275760)
 * while still allowing incremental 4-digit year typing (e.g. "0002" -> "2026").
 */
export function sanitizeDateInput(value: string, prevValue: string = ''): string {
  if (!value) return '';
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d+)-(\d{2})-(\d{2})$/);
  if (match && match[1].length > 4) {
    if (prevValue && /^\d{4}-\d{2}-\d{2}$/.test(prevValue)) {
      return prevValue;
    }
    return `${match[1].slice(0, 4)}-${match[2]}-${match[3]}`;
  }
  return value;
}

export function formatDate(date: string | Date | null | undefined) {
  if (!date) return '---';
  if (typeof date === 'string') {
    const trimmed = date.trim();
    if (/^\d{5,}-/.test(trimmed)) return '---';
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      const year = parseInt(match[1], 10);
      const month = parseInt(match[2], 10);
      const day = parseInt(match[3], 10);
      if (year < 1500 || year > 2100) return '---';
      const d = new Date(year, month - 1, day);
      if (!isNaN(d.getTime()) && d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day) {
        return new Intl.DateTimeFormat('pt-BR').format(d);
      }
      return '---';
    }
  }
  const d = new Date(date);
  if (isNaN(d.getTime()) || d.getFullYear() < 1500 || d.getFullYear() > 2100) return '---';
  return new Intl.DateTimeFormat('pt-BR').format(d);
}

export function safeFormat(date: string | Date | null | undefined, formatStr: string, fallback: string = '---') {
  if (!date) return fallback;
  if (typeof date === 'string') {
    const trimmed = date.trim();
    if (/^\d{5,}-/.test(trimmed)) return fallback;
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      const year = parseInt(match[1], 10);
      const month = parseInt(match[2], 10);
      const day = parseInt(match[3], 10);
      if (year < 1500 || year > 2100) return fallback;
      const d = new Date(year, month - 1, day);
      if (!isNaN(d.getTime()) && d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day) {
        try {
          return format(d, formatStr);
        } catch (e) {
          return fallback;
        }
      }
      return fallback;
    }
  }
  const d = new Date(date);
  if (isNaN(d.getTime()) || d.getFullYear() < 1500 || d.getFullYear() > 2100) return fallback;
  try {
    return format(d, formatStr);
  } catch (e) {
    return fallback;
  }
}

export function formatLocalYYYYMMDD(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayLocalYYYYMMDD(): string {
  return formatLocalYYYYMMDD(new Date());
}

export function parseSafeDateOrNull(dateValue: any): Date | null {
  if (!dateValue) return null;

  if (dateValue instanceof Date) {
    if (isNaN(dateValue.getTime()) || dateValue.getFullYear() < 1500 || dateValue.getFullYear() > 2100) {
      return null;
    }
    return dateValue;
  }

  const dateStr = String(dateValue).trim();
  if (!dateStr) return null;

  // Reject >4-digit years explicitly
  if (/^\d{5,}-/.test(dateStr)) {
    return null;
  }

  // Try YYYY-MM-DD pure date first to avoid UTC shifts
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const day = parseInt(match[3], 10);
    if (year >= 1500 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const d = new Date(year, month - 1, day);
      if (!isNaN(d.getTime()) && d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day) {
        return d;
      }
    }
    return null;
  }

  // Try DD/MM/YYYY
  if (dateStr.includes('/')) {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const yearRaw = parts[2].trim();
      if (yearRaw.length === 2 || yearRaw.length === 4) {
        const year = yearRaw.length === 2 ? 2000 + parseInt(yearRaw, 10) : parseInt(yearRaw, 10);
        if (year >= 1500 && year <= 2100) {
          const d = new Date(year, month, day, 12, 0, 0);
          if (!isNaN(d.getTime()) && d.getFullYear() === year && d.getMonth() === month && d.getDate() === day) {
            return d;
          }
        }
      }
    }
    return null;
  }

  // Try ISO string or standard Date format with strict year bounds
  const d = new Date(dateStr);
  if (!isNaN(d.getTime()) && d.getFullYear() >= 1500 && d.getFullYear() <= 2100) return d;

  // Excel numeric date
  const num = Number(dateValue);
  if (!isNaN(num) && num > 30000 && num < 110000) {
    const utcDate = new Date(Math.round((num - 25569) * 86400 * 1000));
    if (!isNaN(utcDate.getTime())) {
      const y = utcDate.getUTCFullYear();
      const m = utcDate.getUTCMonth();
      const d = utcDate.getUTCDate();
      if (y >= 1500 && y <= 2100) {
        return new Date(y, m, d, 12, 0, 0);
      }
    }
  }

  return null;
}

export function parseSafeDate(dateValue: any): Date {
  return parseSafeDateOrNull(dateValue) || new Date();
}

export function maskCEP(value: string) {
  return value
    .replace(/\D/g, '')
    .replace(/^(\d{5})(\d)/, '$1-$2')
    .substring(0, 9);
}

export function maskPhone(value: string) {
  const digits = value.replace(/\D/g, '').substring(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.substring(0, 2)}) ${digits.substring(2)}`;
  if (digits.length <= 10) {
    return `(${digits.substring(0, 2)}) ${digits.substring(2, 6)}-${digits.substring(6)}`;
  }
  return `(${digits.substring(0, 2)}) ${digits.substring(2, 7)}-${digits.substring(7, 11)}`;
}

export function maskCNPJ(value: string) {
  const digits = value.replace(/\D/g, '').substring(0, 14);
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.substring(0, 2)}.${digits.substring(2)}`;
  if (digits.length <= 8) return `${digits.substring(0, 2)}.${digits.substring(2, 5)}.${digits.substring(5)}`;
  if (digits.length <= 12) return `${digits.substring(0, 2)}.${digits.substring(2, 5)}.${digits.substring(5, 8)}/${digits.substring(8)}`;
  return `${digits.substring(0, 2)}.${digits.substring(2, 5)}.${digits.substring(5, 8)}/${digits.substring(8, 12)}-${digits.substring(12, 14)}`;
}

export function maskDate(value: string) {
  const digits = value.replace(/\D/g, '').substring(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.substring(0, 2)}/${digits.substring(2)}`;
  return `${digits.substring(0, 2)}/${digits.substring(2, 4)}/${digits.substring(4)}`;
}

export function isValidCPF(cpf: string | null | undefined): boolean {
  if (!cpf) return true; // Optional if empty
  const clean = cpf.replace(/\D/g, '');
  if (!clean) return true;
  if (clean.length !== 11) return false;
  // Sequence of repeated identical digits (e.g. 111.111.111-11)
  if (/^(\d)\1{10}$/.test(clean)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(clean.charAt(i), 10) * (10 - i);
  }
  let rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(clean.charAt(9), 10)) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(clean.charAt(i), 10) * (11 - i);
  }
  rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(clean.charAt(10), 10)) return false;

  return true;
}

export function formatDateForDisplay(dateStr: string | undefined | null): string {
  if (!dateStr) return '';
  
  // Handle ISO string by taking only the date part
  const pureDate = dateStr.includes('T') ? dateStr.split('T')[0].trim() : dateStr.trim();
  
  if (pureDate.includes('/')) {
    const parts = pureDate.split('/');
    if (parts.length === 3 && parts[0].length <= 2) return pureDate;
    return pureDate;
  }
  
  const parts = pureDate.split('-');
  if (parts.length === 3) {
    const [year, month, day] = parts;
    if (year.length === 4) {
      const yrNum = parseInt(year, 10);
      if (yrNum >= 1500 && yrNum <= 2100) {
        return `${day}/${month}/${year}`;
      }
      return '';
    }
    if (day.length === 4) return `${year}/${month}/${day}`;
  }
  return pureDate;
}

export function calculateAge(birthDate: string | Date | null | undefined): number | null {
  if (!birthDate) return null;
  let year: number, month: number, day: number;

  if (typeof birthDate === 'string') {
    const clean = birthDate.trim().split('T')[0];
    if (clean.includes('-')) {
      const parts = clean.split('-');
      if (parts.length >= 3) {
        year = parseInt(parts[0], 10);
        month = parseInt(parts[1], 10) - 1;
        day = parseInt(parts[2], 10);
      } else {
        return null;
      }
    } else if (clean.includes('/')) {
      const parts = clean.split('/');
      if (parts.length >= 3) {
        day = parseInt(parts[0], 10);
        month = parseInt(parts[1], 10) - 1;
        year = parseInt(parts[2], 10);
      } else {
        return null;
      }
    } else {
      const d = new Date(clean);
      if (isNaN(d.getTime())) return null;
      year = d.getFullYear();
      month = d.getMonth();
      day = d.getDate();
    }
  } else if (birthDate instanceof Date) {
    if (isNaN(birthDate.getTime())) return null;
    year = birthDate.getFullYear();
    month = birthDate.getMonth();
    day = birthDate.getDate();
  } else {
    return null;
  }

  if (isNaN(year) || isNaN(month) || isNaN(day) || year < 1900 || year > 2100) return null;

  const checkDate = new Date(year, month, day);
  if (checkDate.getFullYear() !== year || checkDate.getMonth() !== month || checkDate.getDate() !== day) {
    return null;
  }

  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth();
  const currentDay = today.getDate();

  let age = currentYear - year;
  if (currentMonth < month || (currentMonth === month && currentDay < day)) {
    age--;
  }

  return age >= 0 && age <= 130 ? age : null;
}

export function formatAge(birthDate: string | Date | null | undefined, fallback: string = '---'): string {
  const age = calculateAge(birthDate);
  if (age === null) return fallback;
  return `${age} ${age === 1 ? 'ano' : 'anos'}`;
}

export function isBirthdayToday(birthDate: string | Date | null | undefined): boolean {
  if (!birthDate) return false;
  let month: number, day: number;
  if (typeof birthDate === 'string') {
    const clean = birthDate.trim().split('T')[0];
    if (clean.includes('-')) {
      const parts = clean.split('-');
      if (parts.length >= 3) {
        month = parseInt(parts[1], 10) - 1;
        day = parseInt(parts[2], 10);
      } else {
        return false;
      }
    } else if (clean.includes('/')) {
      const parts = clean.split('/');
      if (parts.length >= 3) {
        month = parseInt(parts[1], 10) - 1;
        day = parseInt(parts[0], 10);
      } else {
        return false;
      }
    } else {
      const d = new Date(clean);
      if (isNaN(d.getTime())) return false;
      month = d.getMonth();
      day = d.getDate();
    }
  } else if (birthDate instanceof Date) {
    if (isNaN(birthDate.getTime())) return false;
    month = birthDate.getMonth();
    day = birthDate.getDate();
  } else {
    return false;
  }

  if (isNaN(month) || isNaN(day)) return false;
  const today = new Date();
  return today.getMonth() === month && today.getDate() === day;
}

export function parseDateToDB(
  dateStr: string | undefined | null,
  options?: { minYear?: number; maxYear?: number }
): string | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  // Strip ISO timestamp only if prefix is a valid 4-digit year date
  let clean = trimmed;
  if (trimmed.includes('T')) {
    const isoPrefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})T/);
    if (!isoPrefix) return null;
    clean = isoPrefix[1];
  }

  // Case 1: YYYY-MM-DD
  if (clean.includes('-') && !clean.includes('/')) {
    const parts = clean.split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      const normalized = `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
      return isValidDateString(normalized, options) ? normalized : null;
    }
    return null;
  }

  // Case 2: DD/MM/YYYY
  if (clean.includes('/')) {
    const parts = clean.split('/');
    if (parts.length === 3) {
      const [day, month, year] = parts.map(p => p.trim());
      if (day.length >= 1 && day.length <= 2 && month.length >= 1 && month.length <= 2 && year.length === 4) {
        const normalized = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
        return isValidDateString(normalized, options) ? normalized : null;
      }
    }
    return null;
  }

  // Case 3: Pure 8-digit DDMMYYYY
  const digits = clean.replace(/\D/g, '');
  if (digits.length === 8 && digits === clean) {
    const day = digits.substring(0, 2);
    const month = digits.substring(2, 4);
    const year = digits.substring(4, 8);
    const normalized = `${year}-${month}-${day}`;
    return isValidDateString(normalized, options) ? normalized : null;
  }

  return null;
}

export function detectCourseFromClass(cls: any, availableCourses?: Array<{ code?: string; name: string }>): string {
  if (!cls) return '';

  // 1. Direct course field if present
  const directCourse = String(cls.course || '').trim();
  if (directCourse) {
    if (availableCourses && availableCourses.length > 0) {
      const match = availableCourses.find(c => 
        c.name.toLowerCase() === directCourse.toLowerCase() || 
        (c.code && c.code.toLowerCase() === directCourse.toLowerCase())
      );
      if (match) return match.name;
    }
    const dcLower = directCourse.toLowerCase();
    if (dcLower.includes('doutrina') || /\bdsi\b/i.test(dcLower)) return 'Doutrina Social da Igreja';
    if (dcLower.includes('negros') || dcLower.includes('santos') || /\bhsn\b/i.test(dcLower)) return 'História dos Santos Negros';
    if (dcLower.includes('teologia') || /\bteo\b/i.test(dcLower)) return 'Teologia';
    if (dcLower.includes('latim') || /\blat\b/i.test(dcLower)) return 'Latim';
    if (dcLower.includes('outros')) return 'Outros';
    return directCourse;
  }

  // 2. Observations metadata inspection
  if (cls.observations) {
    const match = String(cls.observations).match(/\[METADATA:(\{[\s\S]*?\})\]/);
    if (match && match[1]) {
      try {
        const meta = JSON.parse(match[1]);
        if (meta.course) {
          const courseStr = String(meta.course).trim();
          if (availableCourses && availableCourses.length > 0) {
            const matched = availableCourses.find(c => 
              c.name.toLowerCase() === courseStr.toLowerCase() || 
              (c.code && c.code.toLowerCase() === courseStr.toLowerCase())
            );
            if (matched) return matched.name;
          }
          const mcLower = courseStr.toLowerCase();
          if (mcLower.includes('doutrina') || /\bdsi\b/i.test(mcLower)) return 'Doutrina Social da Igreja';
          if (mcLower.includes('negros') || mcLower.includes('santos') || /\bhsn\b/i.test(mcLower)) return 'História dos Santos Negros';
          if (mcLower.includes('teologia') || /\bteo\b/i.test(mcLower)) return 'Teologia';
          if (mcLower.includes('latim') || /\blat\b/i.test(mcLower)) return 'Latim';
          if (mcLower.includes('outros')) return 'Outros';
          return courseStr;
        }
      } catch (e) {}
    }
  }

  // 3. Dynamic course match against available courses if provided
  const str = `${cls.name || ''} ${cls.code || ''}`.toLowerCase();
  if (availableCourses && availableCourses.length > 0) {
    for (const c of availableCourses) {
      if (c.name && str.includes(c.name.toLowerCase())) return c.name;
      if (c.code) {
        const codeRegex = new RegExp(`\\b${c.code.toLowerCase()}\\b`, 'i');
        if (codeRegex.test(str)) return c.name;
      }
    }
  }

  // 4. Fallback standard heuristic matching
  if (
    str.includes('doutrina social') || 
    str.includes('doutrina') || 
    str.includes('dsi') || 
    str.includes('dout.') ||
    /\bdsi\b/i.test(str)
  ) {
    return 'Doutrina Social da Igreja';
  }

  if (
    str.includes('santos negros') || 
    str.includes('história dos santos') || 
    str.includes('negros') || 
    str.includes('hsn') ||
    /\bhsn\b/i.test(str)
  ) {
    return 'História dos Santos Negros';
  }

  if (
    str.includes('teologia') || 
    str.includes('teo-') || 
    str.includes('teo 20') || 
    str.includes('teo-2') ||
    /\bteo\b/i.test(str)
  ) {
    return 'Teologia';
  }

  if (
    str.includes('latim') || 
    str.includes('lat-') || 
    str.includes('lat 20') || 
    str.includes('lat-2') ||
    /\blat\b/i.test(str)
  ) {
    return 'Latim';
  }

  return '';
}

import { getSubjectClassDetails } from './classSubjectUtils';
export * from './classSubjectUtils';

/**
 * Detects whether a subject belongs to the 1st or 2nd semester (or Anual)
 * based on its properties, metadata, class bindings (1º vs 2º semestre slots) or sequence.
 */
export function detectSubjectSemester(subject: any, classItem?: any): string {
  if (!subject) return '';
  const details = getSubjectClassDetails(subject, classItem);
  return details.semester || '';
}

/**
 * Returns formatted subject name with semester tag, e.g.:
 * "ESCATOLOGIA (1º SEMESTRE)" or "ESCATOLOGIA - 1º SEMESTRE"
 */
export function formatSubjectDisplayName(subject: any, classItem?: any, uppercase: boolean = false): string {
  if (!subject) return '';
  const baseName = uppercase ? (subject.name || '').toUpperCase() : (subject.name || '');
  const sem = detectSubjectSemester(subject, classItem);
  if (!sem) return baseName;
  const semLabel = uppercase ? sem.toUpperCase() : sem;
  return `${baseName} (${semLabel})`;
}

/**
 * Checks if a student is considered active.
 * Only students with status 'Ativo', 'Matriculado', 'Cursando', 'Regular' or unspecified are treated as active.
 * Inactive, Former (ex-aluno), Concluído, Suspenso, Trancado, Cancelado, Evadido, Desistente, Arquivado are treated as inactive.
 */
export function isStudentActive(student: any): boolean {
  if (!student) return false;
  
  // Explicit former student or inactive flags
  if (student.is_former_student === true || String(student.is_former_student).toLowerCase() === 'true') {
    return false;
  }
  if (student.active === false || student.is_active === false) {
    return false;
  }
  
  if (!student.status) return true;
  const st = String(student.status).trim().toLowerCase();
  
  if (
    st === 'inativo' || 
    st === 'concluído' || 
    st === 'concluido' || 
    st === 'suspenso' || 
    st === 'trancado' || 
    st === 'cancelado' || 
    st === 'evadido' || 
    st === 'desistente' || 
    st === 'arquivado' ||
    st === 'egresso' ||
    st === 'ex-aluno' ||
    st === 'transferido'
  ) {
    return false;
  }
  
  return st === 'ativo' || st === 'matriculado' || st === 'cursando' || st === 'regular';
}

/**
 * Checks if an enrollment record is active.
 */
export function isEnrollmentActive(enrollment: any): boolean {
  if (!enrollment) return false;
  if (enrollment.active === false || enrollment.is_active === false) return false;
  if (!enrollment.status) return true;
  const st = String(enrollment.status).trim().toLowerCase();
  if (
    st === 'inativo' || 
    st === 'cancelado' || 
    st === 'trancado' || 
    st === 'evadido' ||
    st === 'desistente' ||
    st === 'arquivado' ||
    st === 'concluído' ||
    st === 'concluido' ||
    st === 'suspenso' ||
    st === 'transferido'
  ) {
    return false;
  }
  return st === 'ativo' || st === 'matriculado' || st === 'cursando' || st === 'regular';
}

/**
 * Checks if a student belongs to a specific class (either via student.class_id or via enrollments table).
 */
export function isStudentInClass(student: any, classId: string, enrollments?: any[]): boolean {
  if (!student || !classId) return false;
  
  const sId = String(student.id || '');
  const reg = student.registration_number ? String(student.registration_number) : '';

  // 1. Check in enrollments collection if available
  if (Array.isArray(enrollments) && enrollments.length > 0) {
    const explicitEnrollment = enrollments.find((e: any) => 
      e && e.class_id === classId && 
      (String(e.student_id) === sId || (reg && String(e.student_id) === reg))
    );
    if (explicitEnrollment) {
      return isEnrollmentActive(explicitEnrollment);
    }
  }
  
  // 2. Direct class_id on student record
  return student.class_id === classId;
}

/**
 * Filters and sorts students belonging to a class.
 * Accounts for direct class_id association AND enrollments table entries.
 * When onlyActive is true (default), strictly includes students who are active.
 */
export function filterStudentsForClass(
  students: any[], 
  classId: string, 
  enrollments?: any[], 
  onlyActive: boolean = true
): any[] {
  if (!Array.isArray(students) || !classId) return [];
  
  const hasEnrollments = Array.isArray(enrollments) && enrollments.length > 0;

  const getCanonicalKeys = (rawValue: string | number | null | undefined): string[] => {
    if (rawValue === null || rawValue === undefined) return [];
    const raw = String(rawValue).trim();
    if (!raw) return [];
    const keys = [raw];
    const norm = normalizeRegistrationNumber(raw).toLowerCase();
    if (norm && norm !== raw) keys.push(norm);
    const digits = norm.replace(/\D/g, '').replace(/^0+/, '');
    if (digits && digits.length >= 4) keys.push(`ra_digits:${digits}`);
    return keys;
  };

  const addKeys = (set: Set<string>, rawValue: string | number | null | undefined) => {
    for (const k of getCanonicalKeys(rawValue)) {
      set.add(k);
    }
  };

  const hasStudentKey = (set: Set<string>, student: any): boolean => {
    if (student?.id && set.has(String(student.id).trim())) return true;
    if (student?.registration_number) {
      for (const k of getCanonicalKeys(student.registration_number)) {
        if (set.has(k)) return true;
      }
    }
    return false;
  };
  
  // Set of student IDs (and normalized registration numbers) with active enrollment in this class
  const activeEnrolledStudentIds = new Set<string>();
  // Set of student IDs (and normalized registration numbers) with explicit inactive enrollment in this class
  const inactiveEnrolledStudentIds = new Set<string>();
  // Set of student IDs (and normalized registration numbers) with active enrollment in another class
  const otherClassActiveStudentIds = new Set<string>();

  if (hasEnrollments) {
    enrollments.forEach((e: any) => {
      if (!e) return;
      const sId = e.student_id ? String(e.student_id).trim() : '';
      if (!sId) return;

      if (e.class_id === classId) {
        if (isEnrollmentActive(e)) {
          addKeys(activeEnrolledStudentIds, sId);
        } else {
          addKeys(inactiveEnrolledStudentIds, sId);
        }
      } else if (isEnrollmentActive(e)) {
        addKeys(otherClassActiveStudentIds, sId);
      }
    });
  }

  const matchedStudents: any[] = [];
  const seenIds = new Set<string>();

  for (const s of students) {
    if (!s || !s.id) continue;
    if (seenIds.has(s.id)) continue;

    if (onlyActive && !isStudentActive(s)) {
      continue;
    }

    const hasActiveHere = hasStudentKey(activeEnrolledStudentIds, s);
    const hasInactiveHere = hasStudentKey(inactiveEnrolledStudentIds, s);
    const isDirectMatch = s.class_id === classId;

    let belongs = false;

    if (hasActiveHere) {
      belongs = true;
    } else if (hasInactiveHere) {
      belongs = !onlyActive;
    } else if (isDirectMatch) {
      if (onlyActive && hasStudentKey(otherClassActiveStudentIds, s)) {
        belongs = false;
      } else {
        belongs = true;
      }
    }

    if (belongs) {
      matchedStudents.push(s);
      seenIds.add(s.id);
    }
  }

  return matchedStudents.sort((a, b) => {
    const nameA = a.name || a.full_name || '';
    const nameB = b.name || b.full_name || '';
    return nameA.localeCompare(nameB, 'pt-BR', { sensitivity: 'base' });
  });
}

/**
 * Returns a standardized uppercase tag (e.g., "INATIVO", "DESISTENTE", "TRANCADO")
 * when a student is no longer active, or null for active students.
 */
export function getInactiveStudentTag(student: any): string | null {
  if (!student || isStudentActive(student)) return null;
  const raw = student.status ? String(student.status).trim() : '';
  if (!raw) return 'INATIVO';
  const low = raw.toLowerCase();
  if (low === 'inativo') return 'INATIVO';
  if (low === 'ex-aluno' || low === 'egresso' || low === 'concluído' || low === 'concluido') return 'CONCLUÍDO';
  return raw.toUpperCase();
}

/**
 * Formats student name for reports/historical views, appending "[INATIVO]" (or status tag)
 * when the student is deactivated/inactive.
 */
export function formatStudentDisplayName(student: any, uppercase: boolean = false): string {
  if (!student) return '';
  const rawName = student.name || student.full_name || '';
  const name = uppercase ? rawName.toUpperCase() : rawName;
  const tag = getInactiveStudentTag(student);
  return tag ? `${name} [${tag}]` : name;
}

/**
 * Merges currently active students in a class with any inactive/former students
 * who have recorded historical participation (e.g., attendance, grades) in historyStudentIds.
 * Blank/unmarked daily lists continue using filterStudentsForClass(..., true) only.
 */
export function mergeClassStudentsWithHistory(
  students: any[],
  classId: string,
  enrollments?: any[],
  historyStudentIds?: Set<string> | string[]
): any[] {
  if (!Array.isArray(students) || !classId) return [];

  const activeStudents = filterStudentsForClass(students, classId, enrollments, true);
  const historySet = Array.isArray(historyStudentIds)
    ? new Set(historyStudentIds.map(String))
    : (historyStudentIds instanceof Set ? historyStudentIds : new Set<string>());

  if (historySet.size === 0) {
    return activeStudents;
  }

  const seenIds = new Set<string>(activeStudents.map(s => String(s.id)));
  const merged = [...activeStudents];

  // 1. Check all historical students linked to the class (even with inactive enrollment)
  const allClassCandidates = filterStudentsForClass(students, classId, enrollments, false);
  for (const cand of allClassCandidates) {
    if (!cand || !cand.id) continue;
    const idStr = String(cand.id);
    if (!seenIds.has(idStr) && historySet.has(idStr)) {
      merged.push(cand);
      seenIds.add(idStr);
    }
  }

  // 2. Fallback direct ID lookup across all students (e.g. if student changed class_id or enrollment was altered)
  for (const s of students) {
    if (!s || !s.id) continue;
    const idStr = String(s.id);
    if (!seenIds.has(idStr) && historySet.has(idStr)) {
      merged.push(s);
      seenIds.add(idStr);
    }
  }

  return merged.sort((a, b) => {
    const nameA = a.name || a.full_name || '';
    const nameB = b.name || b.full_name || '';
    return nameA.localeCompare(nameB, 'pt-BR', { sensitivity: 'base' });
  });
}

/**
 * Normalizes a student registration number (Matrícula / RA) to the canonical format `000000/AAAA`
 * (6 zero-padded sequential digits + `/` + 4-digit year).
 * - Converts continuous 10-digit codes (`0025442026` -> `002544/2026`)
 * - Normalizes unpadded or spaced slashed codes (`2536/2026` or `2536 / 2026` -> `002536/2026`)
 * - Normalizes year-first 10-digit codes (`2026002536` -> `002536/2026`)
 * - Preserves non-standard/legacy text codes trimmed
 */
export function normalizeRegistrationNumber(reg: string | number | null | undefined): string {
  if (reg === null || reg === undefined) return '';
  const clean = String(reg).trim();
  if (!clean) return '';

  // Already has slash: e.g. "2530/2026", "002530/2026", "2530 / 2026"
  if (clean.includes('/')) {
    const parts = clean.split('/');
    if (parts.length === 2) {
      const numPart = parts[0].trim();
      const yearPart = parts[1].trim();
      if (/^\d+$/.test(numPart) && /^\d{4}$/.test(yearPart)) {
        return `${numPart.padStart(6, '0')}/${yearPart}`;
      }
      return `${numPart}/${yearPart}`;
    }
    return clean;
  }

  // Pure digits: 7 to 10 digits
  if (/^\d+$/.test(clean) && clean.length >= 7 && clean.length <= 10) {
    const last4 = clean.slice(-4);
    const last4Num = parseInt(last4, 10);
    if (last4Num >= 1970 && last4Num <= 2099) {
      const numPart = clean.slice(0, -4);
      return `${numPart.padStart(6, '0')}/${last4}`;
    }

    // Legacy year-first 10-digit format (e.g. "2026002536" -> "002536/2026")
    if (clean.length === 10 && /^(19|20)\d{2}/.test(clean)) {
      const yearPart = clean.substring(0, 4);
      const yearNum = parseInt(yearPart, 10);
      if (yearNum >= 1970 && yearNum <= 2099) {
        const seqPart = clean.substring(4);
        return `${seqPart.padStart(6, '0')}/${yearPart}`;
      }
    }
  }

  return clean;
}

/**
 * Extracts the 4-digit year from a student registration number (supports both `000000/AAAA` and legacy `000000AAAA`).
 */
export function getRegistrationYear(reg: string | number | null | undefined): string {
  const normalized = normalizeRegistrationNumber(reg);
  if (!normalized) return '';
  if (normalized.includes('/')) {
    const yearPart = normalized.split('/')[1]?.trim() || '';
    if (/^\d{4}$/.test(yearPart)) return yearPart;
  }
  if (/^\d{10}$/.test(normalized)) {
    return normalized.substring(6);
  }
  return '';
}

/**
 * Checks if two registration numbers refer to the same canonical RA (ignoring `/` and leading zeros).
 */
export function registrationNumbersMatch(
  regA: string | number | null | undefined,
  regB: string | number | null | undefined
): boolean {
  const normA = normalizeRegistrationNumber(regA).toLowerCase();
  const normB = normalizeRegistrationNumber(regB).toLowerCase();
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const digitsA = normA.replace(/\D/g, '').replace(/^0+/, '');
  const digitsB = normB.replace(/\D/g, '').replace(/^0+/, '');
  return Boolean(digitsA && digitsB && digitsA === digitsB);
}

/**
 * Formats a student registration number (Matrícula / RA) for optimal visual presentation on screen and print.
 * Converts raw continuous 10-digit formats (e.g. '0020202017' -> '002020/2017')
 * and normalizes unpadded slashed codes (e.g. '2530/2026' -> '002530/2026').
 */
export function formatRegistrationNumber(reg: string | number | null | undefined, fallback: string = '---'): string {
  const normalized = normalizeRegistrationNumber(reg);
  return normalized || fallback;
}

/**
 * Normalizes a string for search matching by stripping diacritics/accents,
 * converting to lowercase, and trimming whitespace.
 * e.g., "João Müller" -> "joao muller", "Conceição" -> "conceicao"
 */
export function normalizeSearchString(str: string | null | undefined): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Checks whether a candidate text matches a search query, handling:
 * 1. Accented vs non-accented characters interchangeably ("João" <-> "joao", "José" <-> "jose")
 * 2. Case-insensitivity ("MARIA" <-> "maria")
 * 3. Multi-word search matching (e.g. "joao silva" matches "João Pedro da Silva")
 * 4. Extra whitespace tolerance
 */
export function matchesSearchText(
  target: string | null | undefined,
  query: string | null | undefined
): boolean {
  if (!query || !query.trim()) return true;
  if (!target) return false;

  const normTarget = normalizeSearchString(target);
  const normQuery = normalizeSearchString(query);

  if (!normQuery) return true;

  // Direct substring match first (fastest)
  if (normTarget.includes(normQuery)) return true;

  // Multi-word search: all query terms must appear in the target string
  const queryTokens = normQuery.split(/\s+/).filter(Boolean);
  if (queryTokens.length > 1) {
    return queryTokens.every(token => normTarget.includes(token));
  }

  return false;
}

/**
 * Specialized helper to check if a student matches a search term across:
 * - Full name (accent-insensitive, multi-word matching)
 * - Registration number (both raw continuous, canonical `000000/AAAA`, unpadded `2536/2026`, or digits-only)
 * - CPF (digits and formatted)
 * - Email (if provided)
 */
export function matchesStudentSearch(
  student: {
    name?: string | null;
    full_name?: string | null;
    registration_number?: string | number | null;
    code?: string | number | null;
    cpf?: string | null;
    email?: string | null;
  } | null | undefined,
  searchTerm: string | null | undefined
): boolean {
  if (!searchTerm || !searchTerm.trim()) return true;
  if (!student) return false;

  const rawTerm = searchTerm.trim();
  const normTerm = normalizeSearchString(rawTerm);
  if (!normTerm) return true;

  // 1. Match student name (accent and case insensitive, with multi-word support)
  const studentName = student.name || student.full_name || '';
  if (studentName && matchesSearchText(studentName, normTerm)) {
    return true;
  }

  // 2. Match registration number (raw, canonical 000000/AAAA, unpadded, or digits-only without '/')
  const regRaw = String(student.registration_number || student.code || '').trim();
  if (regRaw) {
    const normReg = normalizeSearchString(regRaw);
    if (normReg.includes(normTerm)) return true;

    const regFormatted = formatRegistrationNumber(regRaw, '');
    if (regFormatted) {
      const normFormatted = normalizeSearchString(regFormatted);
      if (normFormatted.includes(normTerm)) return true;

      const normTermCanonical = normalizeSearchString(normalizeRegistrationNumber(rawTerm));
      if (normTermCanonical && (normFormatted === normTermCanonical || normFormatted.includes(normTermCanonical))) {
        return true;
      }

      const regDigits = normFormatted.replace(/\D/g, '');
      const termDigits = rawTerm.replace(/\D/g, '');
      if (termDigits && !rawTerm.includes('/') && regDigits.includes(termDigits)) {
        return true;
      }

      if (normFormatted.includes('/')) {
        const [seqPart, yearPart] = normFormatted.split('/');
        const compactSlashed = `${seqPart.replace(/^0+/, '') || '0'}/${yearPart}`;
        if (compactSlashed.includes(normTerm)) return true;
      }
    }
  }

  // 3. Match CPF (by pure digits or masked string)
  if (student.cpf) {
    const rawCpf = String(student.cpf).replace(/\D/g, '');
    const cleanTermDigits = rawTerm.replace(/\D/g, '');
    if (cleanTermDigits && rawCpf.includes(cleanTermDigits)) {
      return true;
    }
    if (student.cpf.toLowerCase().includes(rawTerm.toLowerCase())) {
      return true;
    }
  }

  // 4. Match email
  if (student.email) {
    if (student.email.toLowerCase().includes(rawTerm.toLowerCase())) {
      return true;
    }
  }

  return false;
}

/**
 * Calculates a search relevance rank for a student (lower number = higher relevance):
 * 1: Exact name match
 * 2: Name starts with search query
 * 3: A word in the name starts with search query (e.g. "Silva" -> "Pedro da Silva")
 * 4: Exact registration match
 * 5: Registration starts with query
 * 6: CPF starts with query digits
 * 7: Name contains query as substring
 * 8: Multi-token match across name
 * 9: Registration or CPF contains query
 * 10: Other
 */
export function calculateStudentSearchRank(
  student: {
    name?: string | null;
    full_name?: string | null;
    registration_number?: string | number | null;
    code?: string | number | null;
    cpf?: string | null;
  } | null | undefined,
  searchTerm: string | null | undefined
): number {
  if (!searchTerm || !searchTerm.trim() || !student) return 99;

  const normTerm = normalizeSearchString(searchTerm);
  if (!normTerm) return 99;

  const name = normalizeSearchString(student.name || student.full_name || '');
  const reg = normalizeSearchString(String(student.registration_number || student.code || ''));
  const regFormatted = normalizeSearchString(formatRegistrationNumber(student.registration_number || student.code, ''));
  const regFormattedDigits = regFormatted.replace(/\D/g, '');
  const normTermCanonical = normalizeSearchString(normalizeRegistrationNumber(searchTerm));
  const cpfDigits = String(student.cpf || '').replace(/\D/g, '');
  const termDigits = searchTerm.replace(/\D/g, '');

  // Exact name match
  if (name === normTerm) return 1;

  // Full name starts with search term
  if (name.startsWith(normTerm)) return 2;

  // A word inside name starts with search term (e.g. "Pedro Silva" -> typing "silva")
  const words = name.split(/\s+/).filter(Boolean);
  if (words.some(w => w.startsWith(normTerm))) return 3;

  // Registration number match (handles canonical 000000/AAAA, unpadded, or continuous 10 digits)
  if (
    reg === normTerm ||
    regFormatted === normTerm ||
    (normTermCanonical && regFormatted === normTermCanonical)
  ) {
    return 4;
  }
  if (
    reg.startsWith(normTerm) ||
    regFormatted.startsWith(normTerm) ||
    (termDigits && !searchTerm.includes('/') && regFormattedDigits.startsWith(termDigits))
  ) {
    return 5;
  }

  // CPF match
  if (termDigits && cpfDigits.startsWith(termDigits)) return 6;

  // Name contains search term anywhere
  if (name.includes(normTerm)) return 7;

  // Multi-term match
  const tokens = normTerm.split(/\s+/).filter(Boolean);
  if (tokens.length > 1 && tokens.every(t => name.includes(t))) return 8;

  // Registration or CPF contains search term
  if (
    reg.includes(normTerm) ||
    regFormatted.includes(normTerm) ||
    (termDigits && regFormattedDigits.includes(termDigits)) ||
    (termDigits && cpfDigits.includes(termDigits))
  ) {
    return 9;
  }

  return 10;
}

// Re-export centralized Subject & Class normalizers and helpers
export * from './classSubjectUtils';

// Convert monetary number to Portuguese words
export function numberToPortugueseWords(value: number): string {
  if (value === 0) return 'zero reais';
  
  const unidades = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
  const dezenas1 = ['dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const dezenas = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const centenas = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

  const numeroPorExtenso = (num: number): string => {
    if (num === 0) return '';
    if (num === 100) return 'cem';
    if (num < 10) return unidades[num];
    if (num < 20) return dezenas1[num - 10];
    if (num < 100) {
      const d = Math.floor(num / 10);
      const u = num % 10;
      return dezenas[d] + (u > 0 ? ' e ' + unidades[u] : '');
    }
    const c = Math.floor(num / 100);
    const resto = num % 100;
    return centenas[c] + (resto > 0 ? ' e ' + numeroPorExtenso(resto) : '');
  };

  const parteInteira = Math.floor(value);
  const parteDecimal = Math.round((value - parteInteira) * 100);

  const formatarMilhares = (num: number): string => {
    if (num === 0) return '';
    if (num < 1000) return numeroPorExtenso(num);
    const milhar = Math.floor(num / 1000);
    const resto = num % 1000;
    const milharTexto = milhar === 1 ? 'mil' : numeroPorExtenso(milhar) + ' mil';
    return milharTexto + (resto > 0 ? ' e ' + numeroPorExtenso(resto) : '');
  };

  let textoReais = '';
  if (parteInteira > 0) {
    if (parteInteira >= 1000) {
      textoReais = formatarMilhares(parteInteira);
    } else {
      textoReais = numeroPorExtenso(parteInteira);
    }
    textoReais += parteInteira === 1 ? ' real' : ' reais';
  }

  let textoCentavos = '';
  if (parteDecimal > 0) {
    textoCentavos = numeroPorExtenso(parteDecimal) + (parteDecimal === 1 ? ' centavo' : ' centavos');
  }

  if (textoReais && textoCentavos) {
    return `${textoReais} e ${textoCentavos}`;
  }
  return textoReais || textoCentavos || 'zero reais';
}

/**
 * Checks whether the institution's main phone number is marked as WhatsApp in Settings.
 */
export function isInstitutionPhoneWhatsapp(inst: any): boolean {
  if (!inst) return false;
  const val = inst.phone_is_whatsapp;
  if (val === true || val === 1) return true;
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'sim';
  }
  return false;
}

