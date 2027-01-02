import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  Sparkles,
  X,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Lock,
  Loader2,
  Search,
  Users,
  AlertTriangle,
  BookOpen,
  ExternalLink
} from 'lucide-react';
import {
  cn,
  normalizeClass,
  normalizeSubject,
  detectCourseFromClass,
  matchesStudentSearch,
  formatRegistrationNumber,
  isSubjectActive,
  normalizeAcademicYearTag,
  getTodayLocalYYYYMMDD
} from '../lib/utils';
import { detectSubjectSemester } from '../lib/academicUtils';
import { fetchAll, saveData } from '../lib/database';
import { useUnits } from '../contexts/UnitContext';
import { getItemUnitId, isItemInUnit, getUnitName } from '../lib/unitService';
import {
  normalizeClassStatus,
  sanitizeClassPersistPayload
} from '../lib/classFiltering';
import { recordClassHistorySnapshot } from '../lib/academicHistory';

export interface HabilitationModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTargetYear?: string;
  initialPromoteClassId?: string | null;
  onUpdated?: (payload?: { createdClass?: any; closedClassId?: string; targetYear?: string }) => void;
  onOpenClass?: (cls: any, targetYear: string) => void;
  classes?: any[];
  courses?: any[];
  students?: any[];
  subjects?: any[];
  teachers?: any[];
}

type StatusScope = 'all' | 'active' | 'closed';
type ModalView = 'list' | 'promote';

interface StudentOption {
  id: string;
  name: string;
  registration_number?: string;
  unit_id?: string;
}

const isEnrollmentRowActive = (e: any): boolean => {
  const st = String(e?.status || 'Ativo').trim().toLowerCase();
  if (e?.inactivation_date || e?.exit_date) return false;
  return !st || st === 'ativo' || st === 'ativa' || st === 'matriculado';
};

const isStudentRowActive = (s: any): boolean => {
  const st = String(s?.status || 'Ativo').trim().toLowerCase();
  return !st || st === 'ativo' || st === 'ativa' || st === 'matriculado';
};

const computePromotedClassCode = (
  sourceCode: string,
  targetAcademicYear: string,
  sourceCourse?: string,
  sourceStartYear?: string | number
): string => {
  const targetYr2 = String(targetAcademicYear).slice(-2);

  if (sourceCode) {
    const cleanCode = sourceCode.trim().toUpperCase();
    const match = cleanCode.match(/^([A-Z]+)[-_]?(\d{2})(?:[/-]\d{2})?$/);
    if (match) {
      return `${match[1]}-${match[2]}/${targetYr2}`;
    }
    const matchGeneric = cleanCode.match(/^([A-Z0-9_-]+?)(?:[/-]\d{2})?$/);
    if (matchGeneric?.[1] && isNaN(Number(matchGeneric[1]))) {
      return `${matchGeneric[1]}/${targetYr2}`;
    }
  }

  let prefix = 'TUR';
  const cName = String(sourceCourse || '').toLowerCase();
  if (cName.includes('doutrina') && cName.includes('social')) prefix = 'DSI';
  else if (cName.includes('santos') && cName.includes('negros')) prefix = 'HSN';
  else if (cName.includes('latim')) prefix = 'LAT';
  else if (cName.includes('teologia')) prefix = 'TEO';
  else if (sourceCourse && sourceCourse.length >= 3) {
    prefix = sourceCourse.replace(/[^a-zA-Z]/g, '').substring(0, 3).toUpperCase() || 'TUR';
  }

  const startYr2 = sourceStartYear ? String(sourceStartYear).slice(-2) : targetYr2;
  return `${prefix}-${startYr2}/${targetYr2}`;
};

const computePromotedClassName = (sourceName: string, targetAcademicYear: string): string => {
  if (!sourceName) return '';
  let baseName = sourceName
    .replace(/\s*\([\dº°\s]*ano\)/i, '')
    .replace(/\s*\(curso\s*extra\)/i, '')
    .trim();

  baseName = baseName.replace(/\s*[-–—]\s*(20\d{2}|19\d{2})$/, '').trim();
  baseName = baseName.replace(/\/(20\d{2}|19\d{2})$/, '').trim();
  baseName = baseName.replace(/\/\d{2}$/, '').trim();

  const startYrMatch = baseName.match(/\b(20\d{2}|19\d{2})\b/);
  if (startYrMatch && targetAcademicYear) {
    const startYr = startYrMatch[1];
    const prefix = baseName.substring(0, baseName.indexOf(startYr) + startYr.length).trim();
    if (String(targetAcademicYear) !== startYr) {
      return `${prefix}/${targetAcademicYear}`.toUpperCase();
    }
    return prefix.toUpperCase();
  }

  return targetAcademicYear ? `${baseName}/${targetAcademicYear}`.toUpperCase() : baseName.toUpperCase();
};

const extractMetadata = (cls: any): Record<string, any> => {
  if (!cls?.observations) return {};
  const match = String(cls.observations).match(/\[METADATA:(\{[\s\S]*?\})\]/);
  if (!match?.[1]) return {};
  try {
    return JSON.parse(match[1]) || {};
  } catch {
    return {};
  }
};

const formatYearLevelLabel = (yearLevel?: string | null): string => {
  const y = String(yearLevel || '').trim();
  if (!y) return 'Série não definida';
  if (/^[1-9]$/.test(y)) return `${y}º Ano`;
  if (/^[1-9][º°]$/.test(y)) return `${y[0]}º Ano`;
  if (y.toLowerCase().includes('extra')) return 'Curso Extra';
  return y;
};

const getNextYearLevel = (yearLevel: string): string => {
  const y = String(yearLevel || '').trim();
  if (y === '1' || y.includes('1º') || y.includes('1°')) return '2º Ano';
  if (y === '2' || y.includes('2º') || y.includes('2°')) return '3º Ano';
  if (y === '3' || y.includes('3º') || y.includes('3°')) return '4º Ano';
  if (y.toLowerCase().includes('extra')) return 'Curso Extra';
  return formatYearLevelLabel(y) || '2º Ano';
};

const parseCourseMaxYears = (course: any): number | null => {
  if (!course) return null;
  const num = Number(course.duration_years);
  if (!isNaN(num) && num >= 1 && num <= 10) return Math.floor(num);

  const total = String(course.duration_total || '').trim().toLowerCase();
  if (!total || total === '—') return null;

  const yearMatch = total.match(/^(\d+)\s*ano/) || total.match(/^([1-9])$/);
  if (yearMatch?.[1]) return Number(yearMatch[1]);

  const monthMatch = total.match(/(\d+)\s*m[êe]s/);
  if (monthMatch?.[1]) {
    const months = Number(monthMatch[1]);
    return months <= 12 ? 1 : Math.ceil(months / 12);
  }

  const semMatch = total.match(/(\d+)\s*semestre/);
  if (semMatch?.[1]) {
    return Math.max(1, Math.ceil(Number(semMatch[1]) / 2));
  }
  return null;
};

const parseYearLevelNumber = (yearLevel: string): number | null => {
  const y = String(yearLevel || '').trim().toLowerCase();
  if (!y || y.includes('extra')) return null;
  const match = y.match(/([1-9])\s*[º°]?\s*ano/) || y.match(/^([1-9])\s*[º°]?$/);
  return match?.[1] ? Number(match[1]) : null;
};

const findCourseForClass = (cls: any, coursesList: any[]): any | null => {
  if (!cls || !Array.isArray(coursesList) || coursesList.length === 0) return null;
  if (cls.course_id) {
    const byId = coursesList.find(co => String(co.id) === String(cls.course_id));
    if (byId) return byId;
  }
  const detectedName = String(cls.course || detectCourseFromClass(cls, coursesList) || '').trim().toLowerCase();
  if (!detectedName) return null;
  return (
    coursesList.find(co => {
      const coName = String(co.name || '').trim().toLowerCase();
      const coCode = String(co.code || '').trim().toLowerCase();
      return coName === detectedName || (coCode && coCode === detectedName);
    }) ||
    coursesList.find(co => {
      const coName = String(co.name || '').trim().toLowerCase();
      return coName && (coName.includes(detectedName) || detectedName.includes(coName));
    }) ||
    null
  );
};

const evaluateCourseDuration = (cls: any, coursesList: any[]) => {
  const yearLevel = String(cls?.year || '').trim();
  const isExtra = yearLevel.toLowerCase().includes('extra');
  const courseRecord = findCourseForClass(cls, coursesList);
  const parsedCourseMax = parseCourseMaxYears(courseRecord);
  const currentLevelNum = parseYearLevelNumber(yearLevel);

  // If course has explicit duration, strictly enforce it; otherwise fallback to 4 years (1 year for Curso Extra)
  const effectiveMaxYears = parsedCourseMax ?? (isExtra ? 1 : 4);
  const hasExplicitDuration = parsedCourseMax !== null;
  const durationLabel = courseRecord?.duration_total && String(courseRecord.duration_total).trim() && courseRecord.duration_total !== '—'
    ? String(courseRecord.duration_total).trim()
    : hasExplicitDuration
    ? `${parsedCourseMax} ${parsedCourseMax === 1 ? 'ano' : 'anos'}`
    : isExtra
    ? '1 ano (padrão extra)'
    : 'Não definida (limite padrão: 4 anos)';

  const isTerminal =
    isExtra
      ? true
      : currentLevelNum !== null
      ? currentLevelNum >= effectiveMaxYears
      : false;

  const terminalReason = isTerminal
    ? isExtra
      ? 'Curso Extra (duração de 1 ciclo) — não habilita novo ano.'
      : hasExplicitDuration
      ? `Ciclo completo (${durationLabel}) — a duração do curso não contempla novo ano.`
      : `Atingiu o limite padrão (${effectiveMaxYears}º Ano) — não habilita novo ano.`
    : '';

  return {
    courseRecord,
    courseDurationYears: effectiveMaxYears,
    hasExplicitDuration,
    durationLabel,
    currentLevelNum,
    isExtra,
    isTerminal,
    terminalReason
  };
};

export function HabilitationModal({
  isOpen,
  onClose,
  initialTargetYear,
  initialPromoteClassId,
  onUpdated,
  onOpenClass,
  classes: propClasses,
  courses: propCourses,
  students: propStudents,
  subjects: propSubjects,
  teachers: propTeachers
}: HabilitationModalProps) {
  const { activeUnits, selectedUnitId: globalUnitId, hasMultipleUnits } = useUnits();
  const currentYearNum = new Date().getFullYear();
  const currentYearStr = String(currentYearNum);
  const defaultTargetYear = initialTargetYear || String(currentYearNum + 1);

  const [view, setView] = useState<ModalView>('list');
  const [targetYear, setTargetYear] = useState<string>(defaultTargetYear);
  const [statusScope, setStatusScope] = useState<StatusScope>('active');
  const [cohortYearFilter, setCohortYearFilter] = useState<string>('all');
  const [listSearch, setListSearch] = useState('');

  // Local reactive copies always kept in sync with DB + props so actions update immediately
  const [localClasses, setLocalClasses] = useState<any[]>([]);
  const [localCourses, setLocalCourses] = useState<any[]>([]);
  const [localStudents, setLocalStudents] = useState<any[]>([]);
  const [localEnrollments, setLocalEnrollments] = useState<any[]>([]);
  const [localSubjects, setLocalSubjects] = useState<any[]>([]);
  const [localTeachers, setLocalTeachers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Inline closure confirmation state (no accidental 1-click closures)
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);

  // Feedback banner
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    openClass?: any;
    openYear?: string;
  } | null>(null);

  // Promote view form state
  const [sourceClassId, setSourceClassId] = useState<string>('');
  const [promoteYear, setPromoteYear] = useState<string>(defaultTargetYear);
  const [promoteLevel, setPromoteLevel] = useState<string>('2º Ano');
  const [promoteName, setPromoteName] = useState<string>('');
  const [promoteCode, setPromoteCode] = useState<string>('');
  const [studentMode, setStudentMode] = useState<'all' | 'manual'>('all');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [closeSourceAfter, setCloseSourceAfter] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [progressText, setProgressText] = useState<string>('');

  const getClassStartYear = useCallback((c: any): number => {
    if (!c || c.unallocated) return currentYearNum;

    const parseYear = (val: any, preferLast = false): number | null => {
      if (!val) return null;
      const str = String(val).trim();
      if (/^\d{4}$/.test(str)) {
        const n = Number(str);
        return n >= 1990 && n <= 2100 ? n : null;
      }
      const ddmmyyyy = str.match(/\b\d{1,2}\/\d{1,2}\/(\d{4})\b/);
      if (ddmmyyyy?.[1]) return Number(ddmmyyyy[1]);
      const yyyymmdd = str.match(/\b(\d{4})-\d{1,2}-\d{1,2}\b/);
      if (yyyymmdd?.[1]) return Number(yyyymmdd[1]);
      const allYears = str.match(/\b(19\d{2}|20\d{2})\b/g);
      if (allYears && allYears.length > 0) {
        return Number(preferLast ? allYears[allYears.length - 1] : allYears[0]);
      }
      return null;
    };

    const meta = extractMetadata(c);
    return (
      parseYear(c.start_year) ||
      parseYear(c.academic_year) ||
      parseYear(meta.start_year) ||
      parseYear(meta.academic_year) ||
      parseYear(c.name, true) ||
      parseYear(c.code, true) ||
      parseYear(c.start_date) ||
      parseYear(c.created_at) ||
      currentYearNum
    );
  }, [currentYearNum]);

  // Distinguishes the cohort/entry year (e.g. TEOLOGIA 2023 / TEO-23 -> 2023)
  // from the active academic cycle year (e.g. 2026)
  const getClassCohortYear = useCallback((c: any): number => {
    if (!c || c.unallocated) return currentYearNum;

    const nameMatch = String(c.name || '').match(/\b(19\d{2}|20\d{2})\b/);
    if (nameMatch?.[1]) {
      const n = Number(nameMatch[1]);
      if (n >= 1990 && n <= 2100) return n;
    }

    const codeStr = String(c.code || '').trim().toUpperCase();
    const codeFullYr = codeStr.match(/\b(19\d{2}|20\d{2})\b/);
    if (codeFullYr?.[1]) {
      const n = Number(codeFullYr[1]);
      if (n >= 1990 && n <= 2100) return n;
    }
    const codeShortYr = codeStr.match(/[-_](\d{2})(?:[/-]\d{2})?$/);
    if (codeShortYr?.[1]) {
      const n = 2000 + Number(codeShortYr[1]);
      if (n >= 1990 && n <= 2100) return n;
    }

    return getClassStartYear(c);
  }, [currentYearNum, getClassStartYear]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cls, crs, stds, enrs, subs, tchs] = await Promise.all([
        fetchAll('classes').catch(() => propClasses || []),
        fetchAll('courses').catch(() => propCourses || []),
        fetchAll('students').catch(() => propStudents || []),
        fetchAll('enrollments').catch(() => []),
        propSubjects && propSubjects.length > 0 ? Promise.resolve(propSubjects) : fetchAll('subjects').catch(() => []),
        propTeachers && propTeachers.length > 0 ? Promise.resolve(propTeachers) : fetchAll('teachers', 'id, name').catch(() => [])
      ]);
      setLocalClasses((cls || []).map((c: any) => normalizeClass(c)));
      setLocalCourses(crs || []);
      setLocalStudents(stds || []);
      setLocalEnrollments(enrs || []);
      setLocalSubjects((subs || []).map((s: any) => normalizeSubject(s)));
      setLocalTeachers(tchs || []);
    } catch (err) {
      console.error('Erro ao carregar dados para habilitação e encerramento:', err);
    } finally {
      setLoading(false);
    }
  }, [propClasses, propCourses, propStudents, propSubjects, propTeachers]);

  // Seed instantly from props when opening, then fetch fresh DB snapshot
  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    setConfirmCloseId(null);
    setListSearch('');
    setStatusScope('active');
    setCohortYearFilter('all');
    setTargetYear(initialTargetYear || String(currentYearNum + 1));
    if (propClasses && propClasses.length > 0) {
      setLocalClasses(propClasses.map((c: any) => normalizeClass(c)));
    }
    if (propCourses && propCourses.length > 0) {
      setLocalCourses(propCourses);
    }
    if (propStudents && propStudents.length > 0) {
      setLocalStudents(propStudents);
    }
    if (propSubjects && propSubjects.length > 0) {
      setLocalSubjects(propSubjects.map((s: any) => normalizeSubject(s)));
    }
    if (propTeachers && propTeachers.length > 0) {
      setLocalTeachers(propTeachers);
    }
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const getStudentsForSourceClass = useCallback((cls: any): StudentOption[] => {
    if (!cls?.id) return [];
    const isClosed = normalizeClassStatus(cls.status) === 'Encerrada';
    const studentMap = new Map<string, StudentOption>();

    localStudents.forEach((s: any) => {
      const belongs = s.class_id === cls.id || s.current_class_id === cls.id;
      if (!belongs) return;
      if (!isClosed && !isStudentRowActive(s)) return;
      studentMap.set(String(s.id), {
        id: String(s.id),
        name: s.name || 'Aluno sem nome',
        registration_number: s.registration_number,
        unit_id: s.unit_id
      });
    });

    localEnrollments.forEach((e: any) => {
      if (e.class_id !== cls.id || !e.student_id) return;
      if (!isClosed && !isEnrollmentRowActive(e)) return;
      const sid = String(e.student_id);
      if (studentMap.has(sid)) return;
      const found = localStudents.find((s: any) => String(s.id) === sid);
      if (found) {
        if (!isClosed && !isStudentRowActive(found)) return;
        studentMap.set(sid, {
          id: sid,
          name: found.name || 'Aluno sem nome',
          registration_number: found.registration_number,
          unit_id: found.unit_id
        });
      } else {
        studentMap.set(sid, {
          id: sid,
          name: e.student_name || `Aluno ${sid.slice(0, 6)}`
        });
      }
    });

    return Array.from(studentMap.values()).sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR')
    );
  }, [localStudents, localEnrollments]);

  const openPromoteForClass = useCallback((cls: any, yr: string) => {
    if (!cls) return;
    const durationInfo = evaluateCourseDuration(cls, localCourses);
    if (durationInfo.isTerminal) {
      setFeedback({
        type: 'error',
        message: `Não é possível habilitar "${cls.name}": ${durationInfo.terminalReason}`
      });
      return;
    }

    const srcYr = getClassStartYear(cls);
    const desiredYear = yr || String(Math.max(srcYr + 1, currentYearNum + 1));
    const nextLevel = getNextYearLevel(cls.year);
    const courseName = cls.course || detectCourseFromClass(cls, localCourses) || '';
    const roster = getStudentsForSourceClass(cls);

    setSourceClassId(String(cls.id));
    setPromoteYear(desiredYear);
    setPromoteLevel(nextLevel);
    setPromoteName(computePromotedClassName(cls.name || '', desiredYear));
    setPromoteCode(computePromotedClassCode(cls.code || '', desiredYear, courseName, srcYr));
    setStudentMode('all');
    setSelectedStudentIds(roster.map(s => s.id));
    setStudentSearch('');
    setCloseSourceAfter(false);
    setFeedback(null);
    setConfirmCloseId(null);
    setView('promote');
  }, [localCourses, getClassStartYear, currentYearNum, getStudentsForSourceClass]);

  // Honor initialPromoteClassId when modal opens (e.g. from Security Modal "Transferir Alunos")
  useEffect(() => {
    if (!isOpen) return;
    if (initialPromoteClassId && localClasses.length > 0) {
      const targetCls = localClasses.find(c => String(c.id) === String(initialPromoteClassId));
      if (targetCls) {
        openPromoteForClass(targetCls, initialTargetYear || String(currentYearNum + 1));
        return;
      }
    }
    if (!initialPromoteClassId) {
      setView('list');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialPromoteClassId, localClasses.length > 0]);

  const promotedBySourceMap = useMemo(() => {
    const map = new Map<string, any>();
    const targetYrNum = parseInt(targetYear, 10);
    for (const c of localClasses) {
      const meta = extractMetadata(c);
      if (!meta.imported_from) continue;
      if (getClassStartYear(c) === targetYrNum) {
        map.set(String(meta.imported_from), c);
      }
    }
    return map;
  }, [localClasses, targetYear, getClassStartYear]);

  const sourceClass = useMemo(
    () => localClasses.find(c => String(c.id) === String(sourceClassId)) || null,
    [localClasses, sourceClassId]
  );

  const sourceRoster = useMemo(
    () => (sourceClass ? getStudentsForSourceClass(sourceClass) : []),
    [sourceClass, getStudentsForSourceClass]
  );

  const sourceDurationInfo = useMemo(
    () => (sourceClass ? evaluateCourseDuration(sourceClass, localCourses) : null),
    [sourceClass, localCourses]
  );

  const promoteLevelExceedsDuration = useMemo(() => {
    if (!sourceDurationInfo) return false;
    const targetNum = parseYearLevelNumber(promoteLevel);
    if (targetNum === null) return false;
    return targetNum > sourceDurationInfo.courseDurationYears;
  }, [sourceDurationInfo, promoteLevel]);

  const existingPromotionForPromoteYear = useMemo(() => {
    if (!sourceClass) return null;
    const yrNum = parseInt(promoteYear, 10);
    return (
      localClasses.find(c => {
        const meta = extractMetadata(c);
        return String(meta.imported_from) === String(sourceClass.id) && getClassStartYear(c) === yrNum;
      }) || null
    );
  }, [sourceClass, promoteYear, localClasses, getClassStartYear]);

  // Preview matching subjects for (course, promoteLevel)
  const matchedSubjectsPreview = useMemo(() => {
    if (!sourceClass) return { sem1: [] as any[], sem2: [] as any[], all: [] as any[] };
    const sourceCourse = sourceClass.course || detectCourseFromClass(sourceClass) || '';
    const normLevel = normalizeAcademicYearTag(promoteLevel);
    const courseLower = sourceCourse.trim().toLowerCase();

    const activeSubs = localSubjects.filter(s => isSubjectActive(s));
    const levelSubs = activeSubs.filter(s => normalizeAcademicYearTag(s.year) === normLevel);
    const byCourse = courseLower
      ? levelSubs.filter(s => {
          const sCourse = String(s.course || '').trim().toLowerCase();
          return !sCourse || sCourse === courseLower || sCourse.includes(courseLower) || courseLower.includes(sCourse);
        })
      : levelSubs;

    const finalSubs = byCourse.length > 0 ? byCourse : levelSubs;
    const sem1 = finalSubs.filter(s => detectSubjectSemester(s) === '1º Semestre');
    const sem2 = finalSubs.filter(s => detectSubjectSemester(s) === '2º Semestre');
    return { sem1, sem2, all: finalSubs };
  }, [sourceClass, promoteLevel, localSubjects]);

  const availableCohortYears = useMemo(() => {
    const years = new Set<number>();
    localClasses.forEach(c => {
      if (!c || c.unallocated) return;
      const unitId = getItemUnitId(c);
      if (globalUnitId && globalUnitId !== 'all' && !isItemInUnit(unitId, globalUnitId, activeUnits)) {
        return;
      }
      if (normalizeClassStatus(c.status) === 'Inativo') return;
      years.add(getClassCohortYear(c));
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [localClasses, globalUnitId, activeUnits, getClassCohortYear]);

  const cohorts = useMemo(() => {
    const targetYrNum = parseInt(targetYear, 10);
    if (isNaN(targetYrNum)) return [];
    const searchNorm = listSearch.trim().toLowerCase();

    return localClasses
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

        const cohortYr = getClassCohortYear(c);
        if (cohortYearFilter !== 'all' && String(cohortYr) !== cohortYearFilter) {
          return false;
        }

        if (searchNorm) {
          const matchText = `${c.code || ''} ${c.name || ''} ${c.course || ''} ${c.year || ''} ${cohortYr}`.toLowerCase();
          if (!matchText.includes(searchNorm)) return false;
        }

        const startYr = getClassStartYear(c);
        return startYr < targetYrNum || (status === 'Ativo' && startYr <= currentYearNum);
      })
      .map(c => {
        const status = normalizeClassStatus(c.status);
        const startYr = getClassStartYear(c);
        const cohortYr = getClassCohortYear(c);
        const yearLevel = String(c.year || '').trim();
        const durationInfo = evaluateCourseDuration(c, localCourses);
        const promotedClass = promotedBySourceMap.get(String(c.id)) || null;
        const studentsCount = getStudentsForSourceClass(c).length;
        const isResolvedForTarget = status === 'Encerrada' || Boolean(promotedClass);

        return {
          ...c,
          normalizedStatus: status,
          startYr,
          cohortYr,
          formattedLevel: formatYearLevelLabel(yearLevel),
          isTerminal: durationInfo.isTerminal,
          terminalReason: durationInfo.terminalReason,
          courseDurationLabel: durationInfo.durationLabel,
          courseDurationYears: durationInfo.courseDurationYears,
          hasExplicitDuration: durationInfo.hasExplicitDuration,
          projectedLevel: getNextYearLevel(yearLevel),
          promotedClass,
          isResolvedForTarget,
          studentsCount
        };
      })
      .sort((a, b) => {
        // 1. Action priority: Active & pending first, then Active already promoted, then Closed
        const priority = (item: any) =>
          item.normalizedStatus === 'Ativo' ? (item.promotedClass ? 1 : 0) : 2;
        const pDiff = priority(a) - priority(b);
        if (pDiff !== 0) return pDiff;

        // 2. Most recent cohort year first
        if (b.cohortYr !== a.cohortYr) return b.cohortYr - a.cohortYr;

        // 3. Alphabetical by class name
        return String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR');
      });
  }, [
    localClasses,
    localCourses,
    targetYear,
    statusScope,
    cohortYearFilter,
    listSearch,
    globalUnitId,
    activeUnits,
    getClassStartYear,
    getClassCohortYear,
    promotedBySourceMap,
    getStudentsForSourceClass,
    currentYearNum
  ]);

  const handleCloseClass = async (cls: any) => {
    if (!cls?.id) return;
    setClosingId(String(cls.id));
    setFeedback(null);
    try {
      const existingObs = String(cls.observations || '').trim();
      const tag = cls.isTerminal
        ? `[Curso Concluído - Ciclo Finalizado em ${cls.year || 'último ano'} (${cls.courseDurationLabel || 'duração atingida'})]`
        : `[Encerrada via Habilitação e Encerramento em ${currentYearStr}]`;
      const updatedClass = {
        ...cls,
        status: 'Encerrada' as const,
        observations:
          existingObs.includes('[Curso Concluído') || existingObs.includes('[Encerrada via Habilitação')
            ? existingObs
            : `${existingObs} ${tag}`.trim()
      };
      await saveData('classes', cls.id, sanitizeClassPersistPayload(updatedClass));

      await recordClassHistorySnapshot({
        cls: updatedClass,
        subjects: localSubjects,
        teachers: localTeachers,
        studentsCount: cls.studentsCount || 0,
        reason: 'closure'
      }).catch(() => {});

      setLocalClasses(prev => prev.map(c => (String(c.id) === String(cls.id) ? normalizeClass({ ...c, ...updatedClass }) : c)));
      setConfirmCloseId(null);
      setFeedback({
        type: 'success',
        message: cls.isTerminal
          ? `Turma "${cls.name}" encerrada como Curso Concluído e registrada no histórico.`
          : `Turma "${cls.name}" encerrada e salva no histórico acadêmico.`
      });
      onUpdated?.({ closedClassId: String(cls.id) });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: `Não foi possível encerrar a turma: ${err?.message || 'erro inesperado'}`
      });
    } finally {
      setClosingId(null);
    }
  };

  const handleExecutePromote = async () => {
    if (!sourceClass || !promoteName.trim()) {
      setFeedback({ type: 'error', message: 'Informe o nome da nova turma antes de confirmar.' });
      return;
    }
    if (sourceDurationInfo?.isTerminal) {
      setFeedback({
        type: 'error',
        message: sourceDurationInfo.terminalReason
      });
      return;
    }
    if (promoteLevelExceedsDuration && sourceDurationInfo) {
      setFeedback({
        type: 'error',
        message: `A série "${promoteLevel}" ultrapassa a duração máxima do curso (${sourceDurationInfo.durationLabel}).`
      });
      return;
    }
    if (existingPromotionForPromoteYear) {
      setFeedback({
        type: 'error',
        message: `Esta turma já foi habilitada para ${promoteYear} (${existingPromotionForPromoteYear.name}).`
      });
      return;
    }

    setIsSubmitting(true);
    setProgress(10);
    setProgressText('Criando nova turma no banco de dados...');
    setFeedback(null);

    try {
      const sourceCourse = sourceClass.course || detectCourseFromClass(sourceClass) || '';
      const targetUnitId =
        getItemUnitId(sourceClass) ||
        (globalUnitId && globalUnitId !== 'all' ? globalUnitId : activeUnits[0]?.id || 'matriz');

      const s1h1 = matchedSubjectsPreview.sem1[0]?.id || '';
      const s1h2 = matchedSubjectsPreview.sem1[1]?.id || '';
      const s2h1 = matchedSubjectsPreview.sem2[0]?.id || '';
      const s2h2 = matchedSubjectsPreview.sem2[1]?.id || '';
      const autoSubjectIds = [s1h1, s1h2, s2h1, s2h2].filter(Boolean);

      const newClassData: Record<string, any> = {
        name: promoteName.trim(),
        code: promoteCode.trim() || String(Date.now()).slice(-3),
        course: sourceCourse || undefined,
        unit_id: targetUnitId,
        year: promoteLevel,
        start_year: promoteYear,
        academic_year: promoteYear,
        days_of_week: sourceClass.days_of_week || [],
        room: sourceClass.room || '',
        status: 'Ativo',
        subject_id: s1h1 || s2h1 || undefined,
        subject_id_sem1: s1h1 || s1h2 || undefined,
        subject_id_sem2: s2h1 || s2h2 || undefined,
        subject_ids: autoSubjectIds,
        start_date: `${promoteYear}-02-01`,
        observations: `[UNIT_ID:${targetUnitId}]\n[METADATA:${JSON.stringify({
          course: sourceCourse || '',
          unit_id: targetUnitId,
          year: promoteLevel,
          start_year: promoteYear,
          academic_year: promoteYear,
          subject_id_sem1_h1: s1h1,
          subject_id_sem1_h2: s1h2,
          subject_id_sem2_h1: s2h1,
          subject_id_sem2_h2: s2h2,
          subject_id_sem1: s1h1 || s1h2,
          subject_id_sem2: s2h1 || s2h2,
          subject_ids: autoSubjectIds,
          imported_from: sourceClass.id
        })}] Turma habilitada a partir de ${sourceClass.name} (${sourceClass.year || 'Ano anterior'}) para ${promoteYear}`
      };

      const newClassId = await saveData('classes', undefined, sanitizeClassPersistPayload(newClassData));
      setProgress(35);

      const idsToEnroll = studentMode === 'all' ? sourceRoster.map(s => s.id) : selectedStudentIds;
      let enrolledCount = 0;

      for (let i = 0; i < idsToEnroll.length; i++) {
        const sid = idsToEnroll[i];
        const studentObj = sourceRoster.find(s => s.id === sid);
        const pct = Math.round(35 + ((i + 1) / Math.max(idsToEnroll.length, 1)) * 55);
        setProgress(pct);
        setProgressText(`Matriculando aluno ${i + 1} de ${idsToEnroll.length}: ${studentObj?.name || ''}`);

        await saveData('enrollments', undefined, {
          student_id: sid,
          class_id: newClassId,
          unit_id: studentObj?.unit_id || targetUnitId,
          academic_year: promoteYear,
          status: 'Ativo',
          enrollment_date: getTodayLocalYYYYMMDD(),
          created_at: new Date().toISOString()
        });

        // Update student's current class pointer only when promoting into the active calendar year
        if (promoteYear === currentYearStr) {
          await saveData('students', sid, { class_id: newClassId });
        }
        enrolledCount++;
      }

      const createdClass = normalizeClass({
        ...(newClassData as any),
        id: newClassId
      });

      await recordClassHistorySnapshot({
        cls: createdClass,
        subjects: localSubjects,
        teachers: localTeachers,
        studentsCount: enrolledCount,
        reason: 'schedule_update'
      }).catch(() => {});

      let closedSourceId: string | undefined;
      if (closeSourceAfter && normalizeClassStatus(sourceClass.status) !== 'Encerrada') {
        const existingObs = String(sourceClass.observations || '').trim();
        const closedTag = `[Encerrada ao habilitar para ${promoteYear}]`;
        const closedSource = {
          ...sourceClass,
          status: 'Encerrada' as const,
          observations: existingObs.includes(closedTag) ? existingObs : `${existingObs} ${closedTag}`.trim()
        };
        await saveData('classes', sourceClass.id, sanitizeClassPersistPayload(closedSource));
        await recordClassHistorySnapshot({
          cls: closedSource,
          subjects: localSubjects,
          teachers: localTeachers,
          studentsCount: sourceRoster.length,
          reason: 'closure'
        }).catch(() => {});
        closedSourceId = String(sourceClass.id);
      }

      setProgress(100);
      setProgressText('Concluído!');

      // Update local state immediately so the list reflects reality with zero lag
      setLocalClasses(prev => {
        const next = prev.map(c =>
          closedSourceId && String(c.id) === closedSourceId
            ? normalizeClass({ ...c, status: 'Encerrada' })
            : c
        );
        return [createdClass, ...next];
      });

      setTargetYear(promoteYear);
      setView('list');
      setFeedback({
        type: 'success',
        message: `Turma "${createdClass.name}" (${promoteLevel} · ${promoteYear}) criada com ${enrolledCount} aluno(s)${
          closedSourceId ? ` e "${sourceClass.name}" encerrada com histórico salvo.` : '.'
        }`,
        openClass: createdClass,
        openYear: promoteYear
      });

      onUpdated?.({
        createdClass,
        closedClassId: closedSourceId,
        targetYear: promoteYear
      });
    } catch (err: any) {
      console.error('Erro ao habilitar turma:', err);
      setFeedback({
        type: 'error',
        message: `Erro ao habilitar turma: ${err?.message || 'falha inesperada'}`
      });
    } finally {
      setIsSubmitting(false);
      setProgress(0);
      setProgressText('');
    }
  };

  if (!isOpen) return null;

  const yearOptions = Array.from(
    new Set([targetYear, promoteYear, ...[0, 1, 2, 3, 4].map(o => String(currentYearNum + o))])
  )
    .filter(Boolean)
    .sort((a, b) => Number(a) - Number(b));

  const promotedCount = cohorts.filter(c => Boolean(c.promotedClass)).length;
  const filteredRoster = sourceRoster.filter(
    s => !studentSearch.trim() || matchesStudentSearch(s, studentSearch.trim())
  );

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 z-[999]">
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        className="bg-white rounded-xl w-full max-w-3xl overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[88vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-start gap-3 bg-white shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            {view === 'promote' ? (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setView('list');
                  setFeedback(null);
                }}
                title="Voltar para a lista de turmas"
                className="w-9 h-9 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5 cursor-pointer transition-colors"
              >
                <ArrowLeft size={16} />
              </button>
            ) : (
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                <Sparkles size={17} />
              </div>
            )}
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900 tracking-tight">
                {view === 'promote' ? 'Confirmar Habilitação da Turma' : 'Habilitação e Encerramento de Turmas'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {view === 'promote' && sourceClass
                  ? `Origem: ${sourceClass.name} (${formatYearLevelLabel(sourceClass.year)} · ${normalizeClassStatus(sourceClass.status)})`
                  : `Ano vigente ${currentYearStr} · Pendentes no topo, ordenadas pelo ano da turma`}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            title="Fechar janela"
            className="h-8 w-8 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        {/* LIST VIEW */}
        {view === 'list' && (
          <>
            <div className="px-6 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5">
                  <label className="text-[11px] font-semibold text-slate-600">Ano destino:</label>
                  <select
                    value={targetYear}
                    onChange={(e) => {
                      setTargetYear(e.target.value);
                      setConfirmCloseId(null);
                    }}
                    className="h-8 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
                  >
                    {yearOptions.map(yr => (
                      <option key={yr} value={yr}>
                        {yr === String(currentYearNum + 1) ? `${yr} (Próximo)` : yr === currentYearStr ? `${yr} (Atual)` : yr}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg text-[11px]">
                  {([
                    { id: 'active' as const, label: 'Ativas' },
                    { id: 'closed' as const, label: 'Encerradas' },
                    { id: 'all' as const, label: 'Todas' }
                  ]).map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setStatusScope(opt.id);
                        setConfirmCloseId(null);
                      }}
                      className={cn(
                        'px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer',
                        statusScope === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {availableCohortYears.length > 1 && (
                  <select
                    value={cohortYearFilter}
                    onChange={(e) => setCohortYearFilter(e.target.value)}
                    title="Filtrar por ano da turma"
                    className="h-8 px-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-700 outline-none focus:border-blue-500 cursor-pointer"
                  >
                    <option value="all">Todos os anos</option>
                    {availableCohortYears.map(yr => (
                      <option key={yr} value={String(yr)}>
                        Turmas {yr}
                      </option>
                    ))}
                  </select>
                )}

                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={listSearch}
                    onChange={(e) => setListSearch(e.target.value)}
                    placeholder="Buscar turma..."
                    className="h-8 w-40 pl-7 pr-2.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <span className="text-[11px] text-slate-500 tabular-nums">
                {cohorts.length} turma(s) · {promotedCount} em {targetYear}
              </span>
            </div>

            <div className="px-6 py-4 overflow-y-auto flex-1 space-y-3 bg-white">
              {feedback && (
                <div
                  className={cn(
                    'px-3.5 py-2.5 rounded-lg border text-xs font-medium flex flex-wrap items-center justify-between gap-2',
                    feedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  )}
                >
                  <span>{feedback.message}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {feedback.openClass && onOpenClass && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenClass(feedback.openClass, feedback.openYear || targetYear);
                          onClose();
                        }}
                        className="h-7 px-2.5 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Ver turma</span>
                        <ExternalLink size={11} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setFeedback(null)}
                      className="text-current opacity-60 hover:opacity-100 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              )}

              {loading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400">
                  <Loader2 size={22} className="animate-spin" />
                  <span className="text-xs">Carregando turmas...</span>
                </div>
              ) : cohorts.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Nenhuma turma encontrada para o filtro selecionado.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {cohorts.map(c => {
                    const isConfirming = confirmCloseId === String(c.id);
                    const isBusyClosing = closingId === String(c.id);

                    return (
                      <div key={c.id} className="p-4 hover:bg-slate-50/70 transition-colors space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                                · {c.normalizedStatus === 'Ativo' ? 'Ativa' : 'Encerrada'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                              <span>
                                {c.cohortYr !== c.startYr
                                  ? `Ingresso ${c.cohortYr} · Ciclo ${c.startYr}`
                                  : `Ano ${c.cohortYr}`}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{c.formattedLevel}</span>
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
                              <span aria-hidden="true">·</span>
                              <span className={c.hasExplicitDuration ? 'text-slate-600 font-medium' : 'text-slate-400'}>
                                Duração: {c.courseDurationLabel}
                              </span>
                            </div>

                            {c.isTerminal && (
                              <div className="text-[11px] font-medium text-amber-700 flex items-center gap-1 pt-0.5">
                                <AlertTriangle size={12} className="shrink-0" />
                                <span>{c.terminalReason}</span>
                              </div>
                            )}

                            {c.promotedClass && (
                              <div className="text-[11px] font-medium text-emerald-700 flex items-center gap-1 pt-0.5">
                                <CheckCircle2 size={12} />
                                <span>
                                  Habilitada em {targetYear}: {c.promotedClass.name} ({c.promotedClass.year || c.projectedLevel})
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {c.normalizedStatus === 'Ativo' && !isConfirming && (
                              <button
                                type="button"
                                disabled={isBusyClosing}
                                onClick={() => setConfirmCloseId(String(c.id))}
                                className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                              >
                                <Lock size={12} />
                                <span>{c.isTerminal ? 'Encerrar (Concluído)' : 'Encerrar'}</span>
                              </button>
                            )}

                            {!c.isTerminal && c.promotedClass && onOpenClass && (
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenClass(c.promotedClass, targetYear);
                                  onClose();
                                }}
                                className="h-8 px-3 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <span>Ver turma {targetYear}</span>
                                <ExternalLink size={12} />
                              </button>
                            )}

                            {!c.isTerminal && !c.promotedClass && (
                              <button
                                type="button"
                                onClick={() => openPromoteForClass(c, targetYear)}
                                className="h-8 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <span>Habilitar p/ {targetYear}</span>
                                <ArrowRight size={13} />
                              </button>
                            )}
                          </div>
                        </div>

                        {isConfirming && (
                          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                            <span>
                              Confirmar encerramento de <strong>{c.name}</strong>?
                              {c.isTerminal
                                ? ' Ela será marcada como Curso Concluído com histórico salvo.'
                                : ' Ela continuará disponível aqui caso precise habilitá-la depois.'}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={isBusyClosing}
                                onClick={() => setConfirmCloseId(null)}
                                className="h-7 px-2.5 rounded-md border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 font-medium cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                disabled={isBusyClosing}
                                onClick={() => handleCloseClass(c)}
                                className="h-7 px-3 rounded-md bg-amber-700 hover:bg-amber-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                {isBusyClosing && <Loader2 size={12} className="animate-spin" />}
                                <span>Confirmar Encerramento</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
              <span className="text-[11px] text-slate-500">
                Tudo é salvo no banco de dados com registro automático no Histórico Acadêmico.
              </span>
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
              >
                Fechar
              </button>
            </div>
          </>
        )}

        {/* PROMOTE VIEW (inline inside the EXACT same modal — zero redirects!) */}
        {view === 'promote' && sourceClass && (
          <>
            <div className="px-6 py-4 overflow-y-auto flex-1 space-y-5 bg-white">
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
                  <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                    <X size={13} />
                  </button>
                </div>
              )}

              {existingPromotionForPromoteYear && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-2 text-xs text-amber-950">
                  <AlertTriangle size={15} className="text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Esta turma já possui uma habilitação registrada para <strong>{promoteYear}</strong>:{' '}
                    <strong>{existingPromotionForPromoteYear.name}</strong>. Escolha outro ano destino para evitar duplicidade.
                  </span>
                </div>
              )}

              {/* Destination Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-3 space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-700">Código</label>
                  <input
                    type="text"
                    value={promoteCode}
                    onChange={(e) => setPromoteCode(e.target.value.toUpperCase())}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono text-xs font-semibold text-slate-800 uppercase outline-none focus:border-blue-500"
                  />
                </div>
                <div className="sm:col-span-4 space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-700">Ano letivo destino *</label>
                  <select
                    value={promoteYear}
                    onChange={(e) => {
                      const yr = e.target.value;
                      setPromoteYear(yr);
                      setPromoteName(computePromotedClassName(sourceClass.name || '', yr));
                      setPromoteCode(
                        computePromotedClassCode(
                          sourceClass.code || '',
                          yr,
                          sourceClass.course || detectCourseFromClass(sourceClass),
                          getClassStartYear(sourceClass)
                        )
                      );
                    }}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
                  >
                    {yearOptions.map(yr => (
                      <option key={yr} value={yr}>
                        Ano {yr}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-5 space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-700">Série / Módulo *</label>
                  <select
                    value={promoteLevel}
                    onChange={(e) => setPromoteLevel(e.target.value)}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
                  >
                    {Array.from(
                      { length: sourceDurationInfo?.courseDurationYears || 4 },
                      (_, i) => `${i + 1}º Ano`
                    ).map(lvl => (
                      <option key={lvl} value={lvl}>{lvl}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-12 space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-slate-700">Nome da nova turma *</label>
                    <button
                      type="button"
                      onClick={() => {
                        setPromoteName(computePromotedClassName(sourceClass.name || '', promoteYear));
                        setPromoteCode(
                          computePromotedClassCode(
                            sourceClass.code || '',
                            promoteYear,
                            sourceClass.course || detectCourseFromClass(sourceClass),
                            getClassStartYear(sourceClass)
                          )
                        );
                      }}
                      className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                    >
                      Restaurar padrão
                    </button>
                  </div>
                  <input
                    type="text"
                    value={promoteName}
                    onChange={(e) => setPromoteName(e.target.value)}
                    placeholder="Ex: TEOLOGIA 2026/2027"
                    className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 uppercase outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Linked Subjects Preview */}
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-start gap-2.5">
                <BookOpen size={15} className="text-slate-600 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 space-y-0.5">
                  <div className="font-semibold text-slate-800">
                    Disciplinas vinculadas automaticamente ({promoteLevel})
                  </div>
                  {matchedSubjectsPreview.all.length === 0 ? (
                    <div className="text-slate-500">
                      Nenhuma disciplina ativa encontrada para {promoteLevel}; você poderá vinculá-las depois em Turmas.
                    </div>
                  ) : (
                    <div className="text-slate-600">
                      1º Sem.: {matchedSubjectsPreview.sem1.slice(0, 2).map(s => s.name).join(', ') || '—'} ·{' '}
                      2º Sem.: {matchedSubjectsPreview.sem2.slice(0, 2).map(s => s.name).join(', ') || '—'}
                    </div>
                  )}
                </div>
              </div>

              {/* Students selection — stable height, never jumps or auto-collapses */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Users size={14} className="text-slate-600" />
                    <span>Alunos da turma de origem ({sourceRoster.length})</span>
                  </div>
                  <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setStudentMode('all');
                        setSelectedStudentIds(sourceRoster.map(s => s.id));
                      }}
                      className={cn(
                        'px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors',
                        studentMode === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      Todos ({sourceRoster.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudentMode('manual')}
                      className={cn(
                        'px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors',
                        studentMode === 'manual' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      Escolher manualmente
                    </button>
                  </div>
                </div>

                {studentMode === 'manual' && (
                  <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                    <div className="p-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                      <div className="relative flex-1">
                        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={studentSearch}
                          onChange={(e) => setStudentSearch(e.target.value)}
                          placeholder="Buscar aluno..."
                          className="w-full h-7 pl-7 pr-2 bg-white border border-slate-300 rounded text-xs outline-none focus:border-blue-500"
                        />
                      </div>
                      <span className="text-[11px] font-medium text-slate-600 tabular-nums px-1">
                        {selectedStudentIds.length}/{sourceRoster.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedStudentIds(sourceRoster.map(s => s.id))}
                        className="h-7 px-2 rounded border border-slate-300 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedStudentIds([])}
                        className="h-7 px-2 rounded border border-slate-300 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Nenhum
                      </button>
                    </div>
                    <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                      {filteredRoster.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-400">
                          Nenhum aluno encontrado.
                        </div>
                      ) : (
                        filteredRoster.map(st => {
                          const checked = selectedStudentIds.includes(st.id);
                          return (
                            <label
                              key={st.id}
                              className={cn(
                                'flex items-center justify-between px-3 py-2 text-xs cursor-pointer transition-colors',
                                checked ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                              )}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedStudentIds(prev => Array.from(new Set([...prev, st.id])));
                                    } else {
                                      setSelectedStudentIds(prev => prev.filter(id => id !== st.id));
                                    }
                                  }}
                                  className="w-4 h-4 rounded cursor-pointer shrink-0"
                                />
                                <span className={cn('truncate', checked ? 'font-semibold text-slate-900' : 'text-slate-700')}>
                                  {st.name}
                                </span>
                              </div>
                              {st.registration_number && (
                                <span className="font-mono text-[10px] text-slate-400 shrink-0 ml-2">
                                  {formatRegistrationNumber(st.registration_number)}
                                </span>
                              )}
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Optional close source class */}
              {normalizeClassStatus(sourceClass.status) !== 'Encerrada' && (
                <label className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-200 bg-amber-50/60 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={closeSourceAfter}
                    onChange={(e) => setCloseSourceAfter(e.target.checked)}
                    className="w-4 h-4 rounded cursor-pointer mt-0.5 shrink-0"
                  />
                  <div className="text-xs">
                    <span className="font-semibold text-slate-900 block">
                      Encerrar a turma anterior após habilitar {promoteYear}
                    </span>
                    <span className="text-slate-600 block mt-0.5">
                      Se desmarcado, <strong>{sourceClass.name}</strong> continua ativa. Em ambos os casos o histórico é preservado.
                    </span>
                  </div>
                </label>
              )}

              {isSubmitting && (
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-blue-900">
                    <span className="flex items-center gap-1.5">
                      <Loader2 size={13} className="animate-spin" />
                      <span>{progressText || 'Processando...'}</span>
                    </span>
                    <span className="tabular-nums">{progress}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-blue-200 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-700 transition-all duration-300" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setView('list');
                  setFeedback(null);
                }}
                className="h-8 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <ArrowLeft size={13} />
                <span>Voltar</span>
              </button>
              <button
                type="button"
                disabled={
                  isSubmitting ||
                  !promoteName.trim() ||
                  Boolean(existingPromotionForPromoteYear) ||
                  Boolean(sourceDurationInfo?.isTerminal) ||
                  promoteLevelExceedsDuration
                }
                onClick={handleExecutePromote}
                className="h-8 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSubmitting ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                <span>{isSubmitting ? `Salvando (${progress}%)...` : `Confirmar Habilitação (${promoteYear})`}</span>
              </button>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
}
