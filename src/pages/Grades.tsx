import React, { useState, useEffect } from 'react';
import { 
  Check,
  Save,
  Loader2,
  AlertTriangle,
  RefreshCw,
  Printer,
  Eraser,
  Trash2,
  Lock
} from 'lucide-react';
import { Student, Class, Subject, AcademicParameters, Assessment, Teacher } from '../types';
import { cn, formatSubjectDisplayName, formatRegistrationNumber, normalizeClass, normalizeSubject, getClassSubjects, getSubjectClassDetails, doesSubjectYearMatchClass, isSubjectActive, mergeClassStudentsWithHistory, isStudentActive, getInactiveStudentTag, parseSafeDateOrNull } from '../lib/utils';
import { getClassSchoolDays, getScheduledDaysByMonth, getSubjectTotalClassDays, calculateAttendanceMetrics, resolveAcademicSettingsForUnit } from '../lib/academicUtils';
import {
  ASSESSMENT_CLOSURE_TITLE,
  AssessmentClosureMeta,
  parseAssessmentClosureMap
} from '../lib/assessmentStatus';
import { SYS_BTN } from '../lib/buttonStyles';
import { PageHeader } from '../components/PageHeader';
import { fetchAll, deleteData, fetchQuery, saveBatch } from '../lib/database';
import { useAuth } from '../contexts/AuthContext';
import { useUnits } from '../contexts/UnitContext';
import { getItemUnitId } from '../lib/unitService';
import { getTeacherScope } from '../lib/teacherScope';
import { TeacherScopeBanner } from '../components/TeacherScopeBanner';
import { financialService } from '../services/financialService';
import { AssessmentGradeSheetModal } from '../components/print/AssessmentGradeSheetModal';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';

const formatDateBR = (dateStr?: string): string => {
  if (!dateStr) return '---';
  const clean = String(dateStr).split('T')[0].trim();
  const parts = clean.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  const parsed = parseSafeDateOrNull(dateStr);
  return !parsed ? '---' : parsed.toLocaleDateString('pt-BR');
};

interface GradeRecord {
  id: string;
  student_id: string;
  class_id: string;
  subject_id: string;
  period: string;
  value: number | string;
  status: 'Aprovado' | 'Reprovado' | 'Recuperação' | 'Pendente';
  observations?: string;
}

export function Grades() {
  const navigate = useNavigate();
  const { userAuth, profile } = useAuth();
  const { selectedUnitId, units, filterByActiveUnit, getUnitName } = useUnits();
  const [classes, setClasses] = useState<Class[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [closureMap, setClosureMap] = useState<Map<string, AssessmentClosureMeta>>(() => new Map());
  const [forcedReadOnlyPeriodId, setForcedReadOnlyPeriodId] = useState<string | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [grades, setGrades] = useState<Record<string, GradeRecord>>({});
  const [dbGrades, setDbGrades] = useState<any[]>([]);
  const [institution, setInstitution] = useState<any>(null);
  const [academicParams, setAcademicParams] = useState<AcademicParameters>({
    approval_grade: 7.0,
    recovery_grade: 5.0,
    failure_grade: 4.9,
    absence_limit_percentage: 25,
    updated_at: ''
  });
  const [academicSettingsList, setAcademicSettingsList] = useState<any[]>([]);
  
  const [selectedClass, setSelectedClass] = useState<string>('');
  const [selectedSubject, setSelectedSubject] = useState<string>('');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  const [loadedContextKey, setLoadedContextKey] = useState<string>('');
  const [clearAllConfirm, setClearAllConfirm] = useState(false);
  const [allStudentsCache, setAllStudentsCache] = useState<Student[]>([]);
  const [allEnrollmentsCache, setAllEnrollmentsCache] = useState<any[]>([]);
  const [allAssessmentsCache, setAllAssessmentsCache] = useState<Assessment[]>([]);
  const [allGradesCache, setAllGradesCache] = useState<any[]>([]);
  const [printSheetModal, setPrintSheetModal] = useState<{
    open: boolean;
    assessment: Assessment | null;
    sheetMode: 'single' | 'consolidated';
    fillMode: 'blank' | 'filled';
  }>({
    open: false,
    assessment: null,
    sheetMode: 'single',
    fillMode: 'blank'
  });
  const pendingRedirectPeriodRef = React.useRef<string | null>(null);

  const selectedClassObj = React.useMemo(
    () => classes.find(c => c.id === selectedClass) || null,
    [classes, selectedClass]
  );
  const isSelectedClassClosed = selectedClassObj?.status === 'Encerrada';

  // Strictly only assessments linked to the currently selected Class + Subject
  const scopedClassSubjectAssessments = React.useMemo(() => {
    if (!selectedClass || !selectedSubject) return [];
    return assessments
      .filter(a => a.class_id === selectedClass && a.subject_id === selectedSubject)
      .sort((a, b) => {
        const timeA = a.date ? new Date(String(a.date).split('T')[0] + 'T12:00:00').getTime() : 0;
        const timeB = b.date ? new Date(String(b.date).split('T')[0] + 'T12:00:00').getTime() : 0;
        if (timeA !== timeB) return timeA - timeB;
        return (a.title || '').localeCompare(b.title || '');
      });
  }, [assessments, selectedClass, selectedSubject]);

  // Only include Resultado Final as a read-only consolidated view AFTER at least 1 assessment exists
  const availablePeriods = React.useMemo(() => {
    if (!selectedClass || !selectedSubject || scopedClassSubjectAssessments.length === 0) {
      return [];
    }
    const list = scopedClassSubjectAssessments.map(a => {
      const closedTag = isSelectedClassClosed
        ? ' · Turma encerrada'
        : (a.status === 'Encerrada' || closureMap.has(a.id))
          ? ' · Encerrada'
          : '';
      return {
        id: a.id,
        title: a.title,
        label: `${a.period || 'Avaliação'} · ${a.title} (${formatDateBR(a.date)} · Peso ${a.weight})${closedTag}`
      };
    });
    return [
      ...list,
      { id: 'Resultado Final', title: 'Resultado Final', label: 'Resultado Final (Consolidado)' }
    ];
  }, [scopedClassSubjectAssessments, selectedClass, selectedSubject, closureMap, isSelectedClassClosed]);

  const activeAssessment = React.useMemo(() => {
    if (!selectedPeriod || selectedPeriod === 'Resultado Final') return null;
    return scopedClassSubjectAssessments.find(a => a.id === selectedPeriod) || null;
  }, [scopedClassSubjectAssessments, selectedPeriod]);

  const activeAssessmentClosureMeta = React.useMemo(() => {
    if (!activeAssessment) return null;
    return closureMap.get(activeAssessment.id) || null;
  }, [activeAssessment, closureMap]);

  const isAssessmentReadOnly = React.useMemo(() => {
    if (!activeAssessment) return true;
    return Boolean(
      isSelectedClassClosed ||
      activeAssessment.status === 'Encerrada' ||
      closureMap.has(activeAssessment.id) ||
      (forcedReadOnlyPeriodId && forcedReadOnlyPeriodId === activeAssessment.id)
    );
  }, [activeAssessment, isSelectedClassClosed, closureMap, forcedReadOnlyPeriodId]);
  
  const [loading, setLoading] = useState(false);
  const [loadingAssessments, setLoadingAssessments] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'err', message: string } | null>(null);

  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(
      () => setNotification(null),
      notification.type === 'err' ? 5000 : 3500
    );
    return () => clearTimeout(timer);
  }, [notification]);

  const fetchData = React.useCallback(async () => {
    const [params, classesData, subjectsData, instSettings, teachersData, academicSettingsData] = await Promise.all([
      fetchAll('academic_parameters', '*', ''),
      fetchAll('classes', '*', 'name'),
      fetchAll('subjects', 'id,name,code,year,semester,status,program_content,teacher_id'),
      financialService.getInstitutionSettings(),
      fetchAll('teachers', '*', 'name'),
      fetchAll('academic_settings', '*', '').catch(() => [])
    ]);

    if (params && params.length > 0) {
      setAcademicParams(params[0] as AcademicParameters);
    } else if (instSettings) {
      setAcademicParams({
        approval_grade: instSettings.approval_grade || 7.0,
        recovery_grade: 5.0,
        failure_grade: 4.9,
        absence_limit_percentage: instSettings.absence_limit_percentage || 25,
        updated_at: ''
      });
    }
    setAcademicSettingsList(academicSettingsData || []);

    if (instSettings) {
      setInstitution(instSettings);
    }

    const normalizedSubjects = (subjectsData || []).map((s: any) => normalizeSubject(s));
    const normalizedClasses = (classesData || []).map((cls: any) => normalizeClass(cls, normalizedSubjects));

    const sortedClasses = (normalizedClasses || []).sort((a: any, b: any) => {
      const activeA = !a.status || a.status === 'Ativo';
      const activeB = !b.status || b.status === 'Ativo';
      if (activeA !== activeB) return activeA ? -1 : 1;
      const extract = (s: string) => {
        const match = s.match(/\d+/);
        const yrStr = match ? match[0] : '0';
        let yr = parseInt(yrStr);
        if (yrStr.length === 2) yr += 2000;
        const name = s.replace(/\d+/, '').trim().toLowerCase();
        return { yr, name };
      };
      const infoA = extract(a.name || '');
      const infoB = extract(b.name || '');
      if (infoA.name !== infoB.name) return infoA.name.localeCompare(infoB.name);
      return infoB.yr - infoA.yr;
    });

    setClasses(sortedClasses);
    setSubjects(normalizedSubjects);
    setTeachers(teachersData || []);
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Handle redirect from Assessments page to automatically filter Class, Subject, and Assessment
  useEffect(() => {
    const redirectDataStr = sessionStorage.getItem('grades_redirect');
    if (redirectDataStr) {
      try {
        const data = JSON.parse(redirectDataStr);
        if (data.periodId) pendingRedirectPeriodRef.current = data.periodId;
        setForcedReadOnlyPeriodId(data.readOnly && data.periodId ? String(data.periodId) : null);
        if (data.classId) setSelectedClass(data.classId);
        if (data.subjectId) setSelectedSubject(data.subjectId);
        if (data.periodId) setSelectedPeriod(data.periodId);
        sessionStorage.removeItem('grades_redirect');
      } catch (e) {
        console.error('Error parsing grades redirect session cache:', e);
      }
    }
  }, [classes, subjects]);

  const handleClassChange = (newClassId: string) => {
    pendingRedirectPeriodRef.current = null;
    setForcedReadOnlyPeriodId(null);
    setSelectedClass(newClassId);
    setSelectedSubject('');
    setSelectedPeriod('');
    setAssessments([]);
    setClosureMap(new Map());
    setStudents([]);
    setDbGrades([]);
    setGrades({});
    setLoadedContextKey('');
  };

  const handleSubjectChange = (newSubjectId: string) => {
    pendingRedirectPeriodRef.current = null;
    setForcedReadOnlyPeriodId(null);
    setSelectedSubject(newSubjectId);
    setSelectedPeriod('');
    setAssessments([]);
    setClosureMap(new Map());
    setStudents([]);
    setDbGrades([]);
    setGrades({});
    setLoadedContextKey('');
  };

  const fetchStudentsAndGrades = React.useCallback(async () => {
    if (!selectedClass || !selectedSubject) {
      setStudents([]);
      setAssessments([]);
      setDbGrades([]);
      setGrades({});
      setSelectedPeriod('');
      setLoadedContextKey('');
      return;
    }
    
    const contextKey = `${selectedClass}__${selectedSubject}`;
    setLoading(true);
    setLoadingAssessments(true);
    try {
      const [allStudents, allEnrollments, gradesList, assessmentsList, closureEventsData] = await Promise.all([
        fetchAll('students').catch(() => []),
        fetchAll('enrollments').catch(() => []),
        fetchQuery('grades', [
          { field: 'class_id', operator: '==', value: selectedClass },
          { field: 'subject_id', operator: '==', value: selectedSubject }
        ]),
        fetchQuery('assessments', [
          { field: 'class_id', operator: '==', value: selectedClass },
          { field: 'subject_id', operator: '==', value: selectedSubject }
        ]),
        fetchQuery('calendar_events', [
          { field: 'title', operator: '==', value: ASSESSMENT_CLOSURE_TITLE }
        ]).catch(() => [])
      ]);

      const gradeHistoryIds = new Set<string>();
      (gradesList || []).forEach((g: any) => {
        if (g?.student_id && g.value !== null && g.value !== undefined && g.value !== '') {
          gradeHistoryIds.add(String(g.student_id));
        }
      });
      const classStudents = mergeClassStudentsWithHistory(allStudents || [], selectedClass, allEnrollments || [], gradeHistoryIds);
      setAllStudentsCache(allStudents || []);
      setAllEnrollmentsCache(allEnrollments || []);
      setStudents(classStudents);
      setAssessments(assessmentsList as Assessment[] || []);
      setClosureMap(parseAssessmentClosureMap(closureEventsData || []));
      setDbGrades(gradesList || []);
      setLoadedContextKey(contextKey);
    } catch (error: any) {
      console.error("Error fetching data:", error);
      const errorMsg = error.message || '';
      if (errorMsg.includes('42P01') || errorMsg.includes('does not exist')) {
        setNotification({ 
          type: 'err', 
          message: 'A tabela de Notas não existe. Use o Checkup de Schema em Configurações para criá-la.' 
        });
      }
    } finally {
      setLoading(false);
      setLoadingAssessments(false);
    }
  }, [selectedClass, selectedSubject]);

  // Escopo de acesso para perfil de professor
  const teacherScope = React.useMemo(() => {
    return getTeacherScope(profile, teachers, subjects, classes, assessments, selectedUnitId, units);
  }, [profile, teachers, subjects, classes, assessments, selectedUnitId, units]);

  // Turmas permitidas para o usuário atual
  const availableClasses = React.useMemo(() => {
    if (teacherScope.isTeacherRole) {
      return classes.filter(c => teacherScope.allowedClassIds.has(c.id));
    }
    if (selectedUnitId && selectedUnitId !== 'all' && selectedUnitId.toLowerCase() !== 'todas') {
      return filterByActiveUnit(classes, c => c.unit_id || (c as any).polo);
    }
    return classes;
  }, [classes, teacherScope, selectedUnitId, filterByActiveUnit]);

  // Se o professor tiver apenas 1 turma disponível, pré-seleciona automaticamente
  useEffect(() => {
    if (teacherScope.isTeacherRole && availableClasses.length === 1 && !selectedClass) {
      setSelectedClass(availableClasses[0].id);
    }
  }, [teacherScope.isTeacherRole, availableClasses, selectedClass]);

  // Se a turma selecionada não for mais permitida, limpa a seleção e os alunos para evitar vazamento
  useEffect(() => {
    if (selectedClass && !availableClasses.some(c => c.id === selectedClass)) {
      handleClassChange('');
    }
  }, [availableClasses, selectedClass]);

  useEffect(() => {
    fetchStudentsAndGrades();
  }, [fetchStudentsAndGrades]);

  // Sync selectedPeriod strictly after assessments for the current (Class, Subject) pair have finished loading
  useEffect(() => {
    if (!selectedClass || !selectedSubject) return;
    if (loadingAssessments || loadedContextKey !== `${selectedClass}__${selectedSubject}`) return;

    if (availablePeriods.length === 0) {
      if (selectedPeriod !== '') setSelectedPeriod('');
      return;
    }

    const pendingId = pendingRedirectPeriodRef.current;
    if (pendingId && availablePeriods.some(p => p.id === pendingId)) {
      pendingRedirectPeriodRef.current = null;
      if (selectedPeriod !== pendingId) setSelectedPeriod(pendingId);
      return;
    }
    pendingRedirectPeriodRef.current = null;

    const exists = availablePeriods.some(p => p.id === selectedPeriod);
    if (!selectedPeriod || !exists) {
      setSelectedPeriod(availablePeriods[0].id);
    }
  }, [availablePeriods, selectedPeriod, loadingAssessments, selectedClass, selectedSubject, loadedContextKey]);

  // Handle client-side mapping of loaded grades into local active edit state
  useEffect(() => {
    if (!selectedPeriod) {
      setGrades({});
      return;
    }

    const currentAssessment = assessments.find(a => a.id === selectedPeriod);
    const periodGrades = dbGrades.filter(g => {
      if (selectedPeriod === 'Resultado Final') {
        return g.period === 'Resultado Final';
      }
      // Support matching by ID (current perfect design) or title (for backwards compatibility)
      return g.period === selectedPeriod || (currentAssessment && g.period === currentAssessment.title);
    });

    const gradesMap: Record<string, GradeRecord> = {};
    periodGrades.forEach(data => {
      const record = { ...data } as GradeRecord;
      if (record.value !== undefined && record.value !== null) {
        const num = typeof record.value === 'number'
          ? record.value
          : parseFloat(record.value.toString().replace(',', '.'));
        if (!isNaN(num)) {
          if (Number.isInteger(num) || num % 1 === 0) {
            record.value = num.toString();
          } else {
            const fixed = Number(num.toFixed(2));
            if (Number.isInteger(fixed)) {
              record.value = fixed.toString();
            } else {
              record.value = fixed.toString().replace('.', ',');
            }
          }
        }
      }
      gradesMap[data.student_id] = record;
    });

    setGrades(gradesMap);
  }, [selectedPeriod, dbGrades, students, assessments]);

  const filteredSubjects = React.useMemo(() => {
    if (!selectedClass) return [];
    const cls = classes.find(c => c.id === selectedClass);
    if (!cls) return [];
    const subs = getClassSubjects(cls, subjects, assessments, dbGrades);
    
    // Se for perfil de professor, garante que todas as disciplinas atribuídas a ele na escala sejam mostradas se pertencerem ao mesmo "Ano/Série" da turma
    if (teacherScope.isTeacherRole) {
      const teacherAllowed = subjects.filter(s => teacherScope.allowedSubjectIds.has(s.id));
      
      const teacherSubsForThisClass = teacherAllowed.filter(s => {
        if (subs.find(cs => cs.id === s.id)) return true;
        if (subs.length === 0 && isSubjectActive(s) && doesSubjectYearMatchClass(s.year, cls)) return true;
        return false;
      });

      const combined = [...subs];
      teacherSubsForThisClass.forEach(ts => {
        if (!combined.find(c => c.id === ts.id)) combined.push(ts);
      });

      return combined.filter(s => teacherScope.allowedSubjectIds.has(s.id));
    }

    return subs;
  }, [selectedClass, classes, subjects, assessments, dbGrades, teacherScope]);

  // Se o professor tiver apenas 1 disciplina disponível para a turma, pré-seleciona automaticamente
  useEffect(() => {
    if (teacherScope.isTeacherRole && selectedClass && filteredSubjects.length === 1 && !selectedSubject) {
      setSelectedSubject(filteredSubjects[0].id);
    }
  }, [teacherScope.isTeacherRole, selectedClass, filteredSubjects, selectedSubject]);

  // Se a disciplina selecionada não for mais permitida, reseta
  useEffect(() => {
    if (selectedClass && selectedSubject) {
      const isAllowed = filteredSubjects.some(s => s.id === selectedSubject);
      if (!isAllowed) {
        handleSubjectChange('');
      }
    }
  }, [filteredSubjects, selectedClass, selectedSubject]);

  const handleGradeChange = (studentId: string, value: string) => {
    if (!selectedClass || !selectedSubject || !activeAssessment || isAssessmentReadOnly) {
      setNotification({
        type: 'err',
        message: selectedPeriod === 'Resultado Final'
          ? 'O Resultado Final é calculado automaticamente. Selecione uma avaliação cadastrada para lançar notas.'
          : isAssessmentReadOnly && activeAssessment
            ? 'Esta avaliação está encerrada e disponível apenas para consulta.'
            : 'Selecione uma turma, uma disciplina e uma avaliação cadastrada antes de atribuir notas.'
      });
      return;
    }

    // Basic validation: allow numbers, comma and dot
    if (value !== '' && !/^[0-9,.]*$/.test(value)) return;

    // Limit to two decimal places (after comma or dot)
    if (value !== '') {
      const parts = value.split(/[,.]/);
      if (parts.length > 2) return; // more than one decimal separator
      if (parts.length === 2 && parts[1].length > 2) return; // more than two decimal places
    }

    // Strict validation: values must be between 0 and 10 inclusive
    if (value !== '') {
      const rawValue = value.replace(',', '.');
      const numValue = parseFloat(rawValue);

      if (!isNaN(numValue)) {
        if (numValue < 0 || numValue > 10) {
          return;
        }
      } else {
        // Allow temporary prefix characters if they are '.' or ','
        if (value !== '.' && value !== ',') {
          return;
        }
      }
    }

    const rawValue = value.replace(',', '.');
    const numValue = parseFloat(rawValue);
    
    // Calculate status only if it's a valid number
    let status: GradeRecord['status'] = 'Pendente';
    if (value !== '' && !isNaN(numValue)) {
      const minApp = academicParams.approval_grade || 7.0;
      const minRec = academicParams.recovery_grade !== undefined && academicParams.recovery_grade !== null
        ? academicParams.recovery_grade
        : 5.0;
      
      if (numValue >= minApp) {
        status = 'Aprovado';
      } else if (numValue >= minRec) {
        status = 'Recuperação';
      } else {
        status = 'Reprovado';
      }
    }

    setGrades(prev => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        student_id: studentId,
        class_id: selectedClass,
        subject_id: selectedSubject,
        period: activeAssessment.id,
        value: value,
        status: status
      }
    }));
  };

  const calculateFinalResults = async () => {
    if (selectedPeriod !== 'Resultado Final' || scopedClassSubjectAssessments.length === 0) return;
    setLoading(true);
    try {
      // 1. Fetch all academic components necessary for calculation
      const [allGrades, assessmentsList, attendances, calendarEvents] = await Promise.all([
        fetchQuery('grades', [
          { field: 'class_id', operator: '==', value: selectedClass },
          { field: 'subject_id', operator: '==', value: selectedSubject }
        ]),
        fetchQuery('assessments', [
          { field: 'class_id', operator: '==', value: selectedClass },
          { field: 'subject_id', operator: '==', value: selectedSubject }
        ]),
        fetchQuery('attendances', [
          { field: 'class_id', operator: '==', value: selectedClass },
          { field: 'subject_id', operator: '==', value: selectedSubject }
        ]),
        fetchQuery('calendar_events', [
          { field: 'type', operator: '==', value: 'class_day' }
        ])
      ]);
      
      const newGradesMap = { ...grades };
      
      // Filter calendar events for THIS class and unit using weekday & semester schedule
      const currentClassObj = classes.find(c => c.id === selectedClass);
      const currentSubjectObj = subjects.find(s => s.id === selectedSubject);
      const targetUnit = currentClassObj ? getItemUnitId(currentClassObj) : (selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz');
      const { settings: resolvedAcademicSettings } = resolveAcademicSettingsForUnit(targetUnit, academicSettingsList);

      const classSchoolDays = currentClassObj
        ? getClassSchoolDays(currentClassObj, calendarEvents || [], resolvedAcademicSettings, attendances || [])
        : [];
      const scheduledDaysByMonth = getScheduledDaysByMonth(classSchoolDays);
      const subjectDetails = currentSubjectObj
        ? getSubjectClassDetails(currentSubjectObj, currentClassObj)
        : { semester: 'Geral' as const };
      const subSemester: '1º Semestre' | '2º Semestre' | 'Geral' =
        subjectDetails.semester === '1º Semestre' ? '1º Semestre' :
        subjectDetails.semester === '2º Semestre' ? '2º Semestre' : 'Geral';

      const markedSubjectDatesCount = new Set((attendances || []).map((a: any) => a.date).filter(Boolean)).size;
      const fallbackTotalClassDays = classSchoolDays.length > 0
        ? classSchoolDays.length
        : (markedSubjectDatesCount > 0 ? markedSubjectDatesCount : 33);
      const totalEffectiveDays = getSubjectTotalClassDays(subSemester, scheduledDaysByMonth, fallbackTotalClassDays);

      const orderedAssessments = assessmentsList || [];
      const numAssessments = orderedAssessments.length;
      const totalWeight = orderedAssessments.reduce((acc, a) => acc + (Number(a.weight) > 0 ? Number(a.weight) : 1), 0);
      const absenceLimit = academicParams.absence_limit_percentage || 25;
      const minApp = academicParams.approval_grade || 7.0;
      const minRec = academicParams.recovery_grade !== undefined && academicParams.recovery_grade !== null
        ? academicParams.recovery_grade
        : 5.0;

      students.forEach(student => {
        const studentAllGrades = (allGrades || []).filter(g =>
          g.student_id === student.id &&
          g.value !== null && g.value !== undefined && g.value !== ''
        );

        // Deduplicate per assessment (ID takes precedence over legacy Title)
        let weightedSum = 0;
        let launchedCount = 0;
        orderedAssessments.forEach(a => {
          const matchById = studentAllGrades.find(g => g.period === a.id);
          const matchByTitle = !matchById ? studentAllGrades.find(g => g.period === a.title) : undefined;
          const rec = matchById || matchByTitle;
          if (rec) {
            const v = typeof rec.value === 'string' ? parseFloat(rec.value.replace(',', '.')) : Number(rec.value);
            if (!isNaN(v)) {
              const weight = Number(a.weight) > 0 ? Number(a.weight) : 1;
              weightedSum += v * weight;
              launchedCount++;
            }
          }
        });

        const avg: number | null = numAssessments > 0 && launchedCount > 0 && totalWeight > 0
          ? weightedSum / totalWeight
          : null;

        // Attendance Calculation aligned with Bulletin
        const absences = (attendances || []).filter(a => a.student_id === student.id && a.status === 'F').length;
        const presences = (attendances || []).filter(a => a.student_id === student.id && a.status === 'P').length;
        const attMetrics = calculateAttendanceMetrics({
          presences,
          absences,
          subjectTotalClassDays: totalEffectiveDays,
          absenceLimitPercentage: absenceLimit
        });
        const presencePercentage = attMetrics.presencePercentage;
        const isAttendanceApproved = attMetrics.isAttendanceApproved;

        // Status Determination
        let status: GradeRecord['status'] = 'Pendente';
        const allGradesLaunched = numAssessments > 0 && launchedCount === numAssessments;

        if (allGradesLaunched && avg !== null) {
          if (!isAttendanceApproved) {
            status = 'Reprovado';
          } else if (avg >= minApp) {
            status = 'Aprovado';
          } else if (avg >= minRec) {
            status = 'Recuperação';
          } else {
            status = 'Reprovado';
          }
        }
        
        newGradesMap[student.id] = {
          ...newGradesMap[student.id],
          student_id: student.id,
          class_id: selectedClass,
          subject_id: selectedSubject,
          period: 'Resultado Final',
          value: avg !== null ? avg.toFixed(2).replace('.', ',') : '',
          status: status,
          observations: !isAttendanceApproved ? `Reprovado por Falta (${presencePercentage.toFixed(1)}% pres.)` : ''
        };
      });
      
      setGrades(newGradesMap);
      setNotification({ 
        type: 'success', 
        message: 'Médias e situações finais calculadas com sucesso!' 
      });
      setTimeout(() => setNotification(null), 5000);
    } catch (error) {
      console.error("Error calculating results:", error);
      setNotification({ type: 'err', message: 'Erro ao calcular resultados finais.' });
    } finally {
      setLoading(false);
    }
  };

  const saveGrades = async () => {
    if (!userAuth || !selectedClass || !selectedSubject) {
      setNotification({
        type: 'err',
        message: 'Selecione uma turma e uma disciplina antes de salvar notas.'
      });
      return;
    }

    if (!activeAssessment) {
      setNotification({
        type: 'err',
        message: 'Para salvar notas, é obrigatório vincular a uma avaliação ou trabalho cadastrado.'
      });
      return;
    }

    if (isAssessmentReadOnly) {
      setNotification({
        type: 'err',
        message: 'Esta avaliação está encerrada (somente leitura). Reabra-a em Avaliações para alterar notas.'
      });
      return;
    }

    const isSubjectAllowed = filteredSubjects.some(s => s.id === selectedSubject);
    if (!isSubjectAllowed) {
      setNotification({
        type: 'err',
        message: 'A disciplina selecionada não pertence a esta turma.'
      });
      return;
    }

    setSaving(true);
    try {
      const targetClass = classes.find(c => c.id === selectedClass);
      const effectiveUnitId = targetClass?.unit_id || (selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz');

      const recordsToSave: any[] = [];
      const recordsToToDelete: string[] = [];

      Object.values(grades).forEach(record => {
        let numericValue = typeof record.value === 'string' 
          ? (record.value.trim() === '' ? null : parseFloat(record.value.replace(',', '.')))
          : record.value;
        
        const docId = record.id || `${selectedClass}_${selectedSubject}_${activeAssessment.id}_${record.student_id}`;

        if (numericValue === null || Number.isNaN(numericValue)) {
          if (record.id) {
            recordsToToDelete.push(record.id);
          }
        } else {
          recordsToSave.push({
            ...record,
            id: docId,
            value: numericValue,
            class_id: selectedClass,
            subject_id: selectedSubject,
            period: activeAssessment.id,
            unit_id: effectiveUnitId,
            user_id: userAuth.uid,
            updated_at: new Date().toISOString()
          });
        }
      });

      // Execute saves
      if (recordsToSave.length > 0) {
        await saveBatch('grades', recordsToSave);
      }

      // Execute deletions
      if (recordsToToDelete.length > 0) {
        await Promise.all(recordsToToDelete.map(id => deleteData('grades', id)));
      }

      setNotification({ type: 'success', message: 'Notas salvas com sucesso!' });
      await fetchStudentsAndGrades();
    } catch (error: any) {
      console.error("Error saving grades:", error);
      setNotification({ 
        type: 'err', 
        message: 'Erro ao salvar notas: ' + (error.message || 'Verifique sua conexão.') 
      });
    } finally {
      setSaving(false);
    }
  };

  const openPrintModal = async (options?: {
    assessment?: Assessment | null;
    sheetMode?: 'single' | 'consolidated';
    fillMode?: 'blank' | 'filled';
  }) => {
    const hasEnteredGrades = Object.values(grades).some(
      g => g?.value !== undefined && g?.value !== null && String(g.value).trim() !== ''
    );
    const resolvedMode =
      options?.sheetMode || (selectedPeriod === 'Resultado Final' ? 'consolidated' : 'single');
    const resolvedFill =
      options?.fillMode || (hasEnteredGrades ? 'filled' : 'blank');

    // Ensure full lists are available so switching class/subject inside the modal works seamlessly
    try {
      const [fullStudents, fullEnrollments, fullAssessments, fullGrades] = await Promise.all([
        allStudentsCache.length > 0 ? Promise.resolve(allStudentsCache) : fetchAll('students').catch(() => []),
        allEnrollmentsCache.length > 0 ? Promise.resolve(allEnrollmentsCache) : fetchAll('enrollments').catch(() => []),
        fetchAll('assessments').catch(() => assessments),
        fetchAll('grades').catch(() => dbGrades)
      ]);
      setAllStudentsCache(fullStudents || []);
      setAllEnrollmentsCache(fullEnrollments || []);
      setAllAssessmentsCache((fullAssessments as Assessment[]) || []);
      setAllGradesCache(fullGrades || []);
    } catch {
      // Fallback safely to already-loaded context data
    }

    setPrintSheetModal({
      open: true,
      assessment: options?.assessment !== undefined ? options.assessment : activeAssessment,
      sheetMode: resolvedMode,
      fillMode: resolvedFill
    });
  };

  const handleFinalPrint = () => {
    openPrintModal({
      assessment: null,
      sheetMode: 'consolidated',
      fillMode: 'filled'
    });
  };

  const handlePrint = () => {
    openPrintModal({
      assessment: activeAssessment,
      sheetMode: 'single'
    });
  };

  const handleClearAll = () => {
    if (!activeAssessment || isAssessmentReadOnly) return;
    setClearAllConfirm(true);
  };

  const confirmClearAll = () => {
    if (!activeAssessment || isAssessmentReadOnly) {
      setClearAllConfirm(false);
      return;
    }
    const clearedGrades: Record<string, GradeRecord> = {};
    students.forEach(student => {
      clearedGrades[student.id] = {
        ...grades[student.id],
        student_id: student.id,
        class_id: selectedClass,
        subject_id: selectedSubject,
        period: activeAssessment.id,
        value: '',
        status: 'Pendente'
      };
    });
    setGrades(clearedGrades);
    setClearAllConfirm(false);
    setNotification({ type: 'success', message: 'Campos de notas limpos! Clique em "Salvar Notas" para confirmar a remoção.' });
  };

  const clearStudentGrade = (studentId: string) => {
    if (!activeAssessment || isAssessmentReadOnly) return;
    setGrades(prev => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        value: '',
        status: 'Pendente'
      }
    }));
  };

  const getStatusTextClass = (status: GradeRecord['status']) => {
    switch (status) {
      case 'Aprovado': return 'text-emerald-700';
      case 'Recuperação': return 'text-amber-700';
      case 'Reprovado': return 'text-red-700';
      default: return 'text-slate-400';
    }
  };

  const canShowGradingWorkspace = Boolean(
    selectedClass &&
    selectedSubject &&
    loadedContextKey === `${selectedClass}__${selectedSubject}`
  );
  const hasAssessmentsForSubject = scopedClassSubjectAssessments.length > 0;

  return (
    <div className="w-full space-y-3 sm:space-y-4">
      {/* Clean Minimal Header */}
      <PageHeader title="Apontamento de Notas">
        <div className="flex flex-wrap items-center gap-2">
          {!(canShowGradingWorkspace && hasAssessmentsForSubject && students.length > 0 && selectedPeriod) && (
            <button
              type="button"
              onClick={() => openPrintModal({ assessment: null, sheetMode: 'single', fillMode: 'blank' })}
              title="Gerar pauta em branco para lançamento escrito ou relatório de notas"
              className={cn(SYS_BTN.doc, "h-9 px-4 text-xs font-semibold")}
            >
              <Printer size={15} />
              Impresso / Pauta
            </button>
          )}

          {canShowGradingWorkspace && hasAssessmentsForSubject && students.length > 0 && selectedPeriod && (
            <>
              {selectedPeriod === 'Resultado Final' ? (
                <>
                  <button 
                    type="button"
                    onClick={calculateFinalResults}
                    title="Calcular e consolidar as médias finais desta turma e disciplina"
                    className="h-9 px-4 inline-flex items-center justify-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white border border-amber-700/80 shadow-xs rounded-lg text-xs font-semibold leading-none whitespace-nowrap transition-all cursor-pointer active:scale-[0.98]"
                  >
                    <RefreshCw size={15} />
                    Calcular Médias
                  </button>
                  <button 
                    type="button"
                    onClick={handleFinalPrint}
                    title="Gerar relatório consolidado para impressão (em branco ou com notas)"
                    className={cn(SYS_BTN.printPrimary, "h-9 px-4 text-xs font-semibold")}
                  >
                    <Printer size={15} />
                    Impresso / Relatório
                  </button>
                </>
              ) : activeAssessment ? (
                <>
                  {!isAssessmentReadOnly && (
                    <button 
                      type="button"
                      onClick={handleClearAll}
                      title="Limpar todas as notas digitadas na tela atual"
                      className={cn(SYS_BTN.delete, "h-9 px-4 text-xs font-semibold")}
                    >
                      <Eraser size={15} />
                      Limpar Tudo
                    </button>
                  )}
                  <button 
                    type="button"
                    onClick={handlePrint}
                    title="Gerar impresso da pauta (em branco para lançamento escrito ou com notas lançadas)"
                    className={cn(SYS_BTN.doc, "h-9 px-4 text-xs font-semibold")}
                  >
                    <Printer size={15} />
                    Impresso / Relatório
                  </button>
                  {!isAssessmentReadOnly && (
                    <button 
                      type="button"
                      disabled={saving}
                      onClick={saveGrades}
                      title="Gravar todas as notas lançadas nesta avaliação"
                      className={cn(SYS_BTN.save, "h-9 px-4 text-xs font-semibold")}
                    >
                      {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                      Salvar Notas
                    </button>
                  )}
                </>
              ) : null}
            </>
          )}
        </div>
      </PageHeader>

      <TeacherScopeBanner scope={teacherScope} availableClassesCount={availableClasses.length} className="mb-3" />

      {/* Notification Modal */}
      <AnimatePresence>
        {notification && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className={cn(
                "w-full max-w-sm bg-white rounded-2xl shadow-xl border p-6 flex flex-col items-center text-center space-y-4",
                notification.type === 'success' ? "border-emerald-100" : "border-red-100"
              )}
            >
              <div className={cn(
                "w-12 h-12 rounded-full flex items-center justify-center shadow-xs",
                notification.type === 'success' ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600"
              )}>
                {notification.type === 'success' ? <Check size={24} /> : <AlertTriangle size={24} />}
              </div>
              
              <div className="space-y-1.5">
                <h4 className="text-sm font-bold text-slate-900">
                  {notification.type === 'success' ? 'Sucesso' : 'Atenção'}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed font-medium">
                  {notification.message}
                </p>
              </div>

              <button 
                type="button"
                onClick={() => setNotification(null)}
                className={cn(
                  "w-full py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                  notification.type === 'success' 
                    ? "bg-emerald-600 text-white hover:bg-emerald-700" 
                    : "bg-red-600 text-white hover:bg-red-700"
                )}
              >
                Entendido
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Clear All Confirmation Modal */}
      <AnimatePresence>
        {clearAllConfirm && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm bg-white rounded-xl shadow-xl border border-slate-200 p-6 text-center space-y-4"
            >
              <div className="space-y-1.5">
                <h4 className="text-sm font-bold text-slate-900">Limpar notas desta pauta?</h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Todos os valores preenchidos para esta avaliação serão limpos na tela. Você poderá confirmar salvando em seguida.
                </p>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setClearAllConfirm(false)}
                  className={cn(SYS_BTN.cancel, "flex-1 h-9 px-4 text-xs font-semibold")}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmClearAll}
                  className={cn(SYS_BTN.deleteConfirm, "flex-1 h-9 px-4 text-xs font-semibold")}
                >
                  Limpar Tudo
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Clean Cascading Filter Bar */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">Turma</label>
            <select
              value={selectedClass}
              onChange={e => handleClassChange(e.target.value)}
              title="Selecionar a turma para apontamento de notas"
              className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none transition-colors cursor-pointer"
            >
              <option value="">
                {availableClasses.length === 0
                  ? (teacherScope.hasUnitConflict ? 'Nenhuma turma nesta unidade' : 'Nenhuma turma disponível')
                  : 'Selecione uma turma...'}
              </option>
              {availableClasses.map((c, idx) => {
                const clsUnitName = getUnitName(getItemUnitId(c));
                const statusTag = c.status && c.status !== 'Ativo' ? ` · ${String(c.status).toUpperCase()}` : '';
                return (
                  <option key={`grd-cls-${c.id}-${idx}`} value={c.id}>
                    {c.name} ({c.code}){clsUnitName && units.length > 1 ? ` · ${clsUnitName}` : ''}{statusTag}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">Disciplina</label>
            <select
              value={selectedSubject}
              disabled={!selectedClass}
              onChange={e => handleSubjectChange(e.target.value)}
              title="Selecionar a disciplina vinculada à turma"
              className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none transition-colors disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
            >
              <option value="">
                {!selectedClass
                  ? 'Selecione uma turma primeiro...'
                  : filteredSubjects.length === 0
                    ? 'Nenhuma disciplina vinculada à turma'
                    : 'Selecione uma disciplina...'}
              </option>
              {filteredSubjects.map((s, idx) => {
                const currentClassObj = classes.find(c => c.id === selectedClass);
                return (
                  <option key={`grd-sub-${s.id}-${idx}`} value={s.id}>
                    {formatSubjectDisplayName(s, currentClassObj)}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">Avaliação / Trabalho</label>
            <select
              value={selectedPeriod}
              disabled={!selectedClass || !selectedSubject || loadingAssessments || availablePeriods.length === 0}
              onChange={e => {
                setForcedReadOnlyPeriodId(null);
                setSelectedPeriod(e.target.value);
              }}
              title="Selecionar a avaliação cadastrada para lançar notas"
              className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none transition-colors disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
            >
              {!selectedClass || !selectedSubject ? (
                <option value="">Selecione turma e disciplina...</option>
              ) : loadingAssessments ? (
                <option value="">Carregando avaliações...</option>
              ) : availablePeriods.length === 0 ? (
                <option value="">Nenhuma avaliação cadastrada</option>
              ) : (
                availablePeriods.map((p, pIdx) => (
                  <option key={`grd-per-${p.id || pIdx}-${pIdx}`} value={p.id}>
                    {p.label}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {/* Main Workspace */}
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 border-2 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
            <p className="text-xs font-medium text-slate-400">Carregando pauta de notas...</p>
          </div>
        ) : !selectedClass || !selectedSubject ? (
          <div className="py-16 text-center">
            <p className="text-sm font-medium text-slate-500">
              Selecione a turma, a disciplina e uma avaliação cadastrada para lançar notas.
            </p>
          </div>
        ) : canShowGradingWorkspace && !hasAssessmentsForSubject ? (
          <div className="py-14 px-6 text-center bg-slate-50/70 rounded-xl border border-dashed border-slate-200 max-w-lg mx-auto space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              Nenhuma avaliação ou trabalho cadastrado para esta disciplina.
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Não é possível atribuir notas sem vínculo com uma avaliação registrada. Cadastre primeiro uma atividade avaliativa para liberar o lançamento.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  sessionStorage.setItem('assessments_redirect', JSON.stringify({ classId: selectedClass, subjectId: selectedSubject }));
                  navigate('/assessments');
                }}
                className={cn(SYS_BTN.new, "h-9 px-4 text-xs font-semibold mx-auto")}
              >
                Cadastrar Avaliação
              </button>
            </div>
          </div>
        ) : canShowGradingWorkspace && hasAssessmentsForSubject ? (
          <div className="space-y-3">
            {/* Compact contextual line */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500 tabular-nums border-b border-slate-100 pb-2.5">
              <div>
                {selectedPeriod === 'Resultado Final' ? (
                  <span>
                    <strong className="font-semibold text-slate-700">Resultado Final (somente leitura)</strong>
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                    <span>Para lançar ou editar notas, selecione uma avaliação específica acima.</span>
                  </span>
                ) : activeAssessment ? (
                  <span className="inline-flex flex-wrap items-center gap-y-0.5">
                    <strong className="font-semibold text-slate-800">{activeAssessment.title}</strong>
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                    <span>{formatDateBR(activeAssessment.date)}</span>
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                    <span>Peso {activeAssessment.weight}</span>
                    {isAssessmentReadOnly && (
                      <>
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                          <Lock size={11} className="shrink-0" />
                          {isSelectedClassClosed ? 'Turma encerrada (somente leitura)' : 'Avaliação encerrada (somente leitura)'}
                        </span>
                        {activeAssessmentClosureMeta?.closed_at && (
                          <span className="ml-1 text-slate-400">
                            em {formatDateBR(activeAssessmentClosureMeta.closed_at)}
                            {activeAssessmentClosureMeta.closed_by ? ` por ${activeAssessmentClosureMeta.closed_by}` : ''}
                          </span>
                        )}
                      </>
                    )}
                  </span>
                ) : null}
              </div>
              <div className="text-[11px] text-slate-400">
                Média mínima {(academicParams.approval_grade || 7.0).toFixed(2).replace('.', ',')}
                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                Frequência mínima {100 - (academicParams.absence_limit_percentage || 25)}%
              </div>
            </div>

            {/* Students Grade Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
              {students.length > 0 ? (
                students.map((student, idx) => (
                  <div
                    key={`grd-st-${student.id || idx}-${idx}`}
                    className={cn(
                      "flex flex-col sm:flex-row sm:items-center justify-between px-4 py-3 transition-colors hover:bg-slate-50/80 gap-3",
                      idx % 2 === 0 ? "bg-white" : "bg-slate-50/30"
                    )}
                  >
                    <div className="flex items-baseline gap-3 min-w-0">
                      <span className="text-xs font-medium text-slate-400 tabular-nums w-6 text-right shrink-0">
                        {idx + 1}.
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900 leading-tight truncate">
                            {student.name}
                          </p>
                          {!isStudentActive(student) && (
                            <span className="text-[10px] font-semibold text-amber-700">
                              · {getInactiveStudentTag(student)}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                          RA {formatRegistrationNumber(student.registration_number)}
                        </p>
                        {grades[student.id]?.observations && (
                          <p className="text-[11px] font-medium text-red-600 mt-0.5">
                            {grades[student.id].observations}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pl-9 sm:pl-0">
                      <div className="relative w-24">
                        <input
                          id={`grade-input-${idx}`}
                          type="text"
                          placeholder="0,00"
                          title={
                            !activeAssessment
                              ? 'Selecione uma avaliação para editar notas'
                              : isAssessmentReadOnly
                                ? 'Avaliação encerrada — consulta somente leitura'
                                : `Digitar nota de ${student.name}`
                          }
                          value={grades[student.id]?.value ?? ''}
                          readOnly={!activeAssessment || isAssessmentReadOnly}
                          onChange={e => handleGradeChange(student.id, e.target.value)}
                          onBlur={() => {
                            if (isAssessmentReadOnly) return;
                            const currentValue = grades[student.id]?.value ?? '';
                            if (currentValue !== '') {
                              const rawValue = currentValue.toString().replace(',', '.');
                              const numValue = parseFloat(rawValue);
                              if (!isNaN(numValue)) {
                                let formattedValue = '';
                                if (Number.isInteger(numValue) || numValue % 1 === 0) {
                                  formattedValue = numValue.toString();
                                } else {
                                  const fixedValue = Number(numValue.toFixed(2));
                                  formattedValue = Number.isInteger(fixedValue)
                                    ? fixedValue.toString()
                                    : fixedValue.toString().replace('.', ',');
                                }

                                setGrades(prev => ({
                                  ...prev,
                                  [student.id]: {
                                    ...prev[student.id],
                                    value: formattedValue
                                  }
                                }));
                              }
                            }
                          }}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const nextInput = document.getElementById(`grade-input-${idx + 1}`);
                              if (nextInput) {
                                nextInput.focus();
                                (nextInput as HTMLInputElement).select();
                              }
                            }
                          }}
                          className={cn(
                            "w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-center text-sm font-semibold text-slate-800 tabular-nums focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none transition-colors pr-7",
                            (!activeAssessment || isAssessmentReadOnly) && "bg-slate-100 text-slate-500 cursor-not-allowed pr-2.5"
                          )}
                        />
                        {grades[student.id]?.value && activeAssessment && !isAssessmentReadOnly && (
                          <button 
                            type="button"
                            onClick={() => clearStudentGrade(student.id)}
                            title={`Apagar nota lançada de ${student.name}`}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-300 hover:text-red-500 transition-colors cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>

                      <span className={cn(
                        "w-24 text-xs font-semibold text-right whitespace-nowrap",
                        grades[student.id] ? getStatusTextClass(grades[student.id].status) : "text-slate-400"
                      )}>
                        {grades[student.id]?.status || 'Pendente'}
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-12 text-center">
                  <p className="text-sm font-medium text-slate-500">Nenhum aluno encontrado nesta turma.</p>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* Unified Grade Recording Sheet / Report Modal */}
      <AssessmentGradeSheetModal
        isOpen={printSheetModal.open}
        onClose={() => setPrintSheetModal(prev => ({ ...prev, open: false }))}
        initialAssessment={printSheetModal.assessment}
        initialClassId={selectedClass}
        initialSubjectId={selectedSubject}
        initialSheetMode={printSheetModal.sheetMode}
        initialFillMode={printSheetModal.fillMode}
        selectedYear={new Date().getFullYear()}
        assessments={allAssessmentsCache.length > 0 ? allAssessmentsCache : assessments}
        classes={availableClasses}
        subjects={subjects}
        teachers={teachers}
        students={allStudentsCache.length > 0 ? allStudentsCache : students}
        enrollments={allEnrollmentsCache}
        grades={allGradesCache.length > 0 ? allGradesCache : dbGrades}
        institution={institution}
        academicParams={academicParams}
        units={units}
        teacherScope={teacherScope}
      />
    </div>
  );
}
