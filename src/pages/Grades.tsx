import React, { useState, useEffect } from 'react';
import { 
  Check,
  Save,
  Loader2,
  AlertTriangle,
  RefreshCw,
  Printer,
  Eraser,
  Trash2
} from 'lucide-react';
import { Student, Class, Subject, AcademicParameters, Assessment, Teacher } from '../types';
import { cn, formatSubjectDisplayName, formatRegistrationNumber, normalizeClass, normalizeSubject, getClassSubjects, doesSubjectYearMatchClass, isSubjectActive, mergeClassStudentsWithHistory, isStudentActive, getInactiveStudentTag, formatStudentDisplayName } from '../lib/utils';
import { PageHeader } from '../components/PageHeader';
import { fetchAll, deleteData, fetchQuery, saveBatch } from '../lib/database';
import { useAuth } from '../contexts/AuthContext';
import { useUnits } from '../contexts/UnitContext';
import { getItemUnitId } from '../lib/unitService';
import { getTeacherScope } from '../lib/teacherScope';
import { TeacherScopeBanner } from '../components/TeacherScopeBanner';
import { financialService } from '../services/financialService';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';

const formatDateBR = (dateStr?: string): string => {
  if (!dateStr) return '---';
  const clean = String(dateStr).split('T')[0].trim();
  const parts = clean.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  const parsed = new Date(dateStr);
  return Number.isNaN(parsed.getTime()) ? '---' : parsed.toLocaleDateString('pt-BR');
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
  const [students, setStudents] = useState<Student[]>([]);
  const [grades, setGrades] = useState<Record<string, GradeRecord>>({});
  const [dbGrades, setDbGrades] = useState<any[]>([]);
  const [institution, setInstitution] = useState<any>(null);
  const [academicParams, setAcademicParams] = useState<AcademicParameters>({
    approval_grade: 5.0,
    recovery_grade: 5.0,
    failure_grade: 4.9,
    absence_limit_percentage: 40,
    updated_at: ''
  });
  
  const [selectedClass, setSelectedClass] = useState<string>('');
  const [selectedSubject, setSelectedSubject] = useState<string>('');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  const [loadedContextKey, setLoadedContextKey] = useState<string>('');
  const [clearAllConfirm, setClearAllConfirm] = useState(false);
  const pendingRedirectPeriodRef = React.useRef<string | null>(null);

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
    const list = scopedClassSubjectAssessments.map(a => ({
      id: a.id,
      title: a.title,
      label: `${a.period || 'Avaliação'} · ${a.title} (${formatDateBR(a.date)} · Peso ${a.weight})`
    }));
    return [
      ...list,
      { id: 'Resultado Final', title: 'Resultado Final', label: 'Resultado Final (Consolidado)' }
    ];
  }, [scopedClassSubjectAssessments, selectedClass, selectedSubject]);

  const activeAssessment = React.useMemo(() => {
    if (!selectedPeriod || selectedPeriod === 'Resultado Final') return null;
    return scopedClassSubjectAssessments.find(a => a.id === selectedPeriod) || null;
  }, [scopedClassSubjectAssessments, selectedPeriod]);
  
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
    const [params, classesData, subjectsData, instSettings, teachersData] = await Promise.all([
      fetchAll('academic_parameters', '*', ''),
      fetchAll('classes', '*', 'name'),
      fetchAll('subjects', 'id,name,code,year,semester,status,program_content,teacher_id'),
      financialService.getInstitutionSettings(),
      fetchAll('teachers', '*', 'name')
    ]);

    if (params && params.length > 0) {
      setAcademicParams(params[0] as AcademicParameters);
    }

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
    setSelectedClass(newClassId);
    setSelectedSubject('');
    setSelectedPeriod('');
    setAssessments([]);
    setStudents([]);
    setDbGrades([]);
    setGrades({});
    setLoadedContextKey('');
  };

  const handleSubjectChange = (newSubjectId: string) => {
    pendingRedirectPeriodRef.current = null;
    setSelectedSubject(newSubjectId);
    setSelectedPeriod('');
    setAssessments([]);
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
      const [allStudents, allEnrollments, gradesList, assessmentsList] = await Promise.all([
        fetchAll('students').catch(() => []),
        fetchAll('enrollments').catch(() => []),
        fetchQuery('grades', [
          { field: 'class_id', operator: '==', value: selectedClass },
          { field: 'subject_id', operator: '==', value: selectedSubject }
        ]),
        fetchQuery('assessments', [
          { field: 'class_id', operator: '==', value: selectedClass },
          { field: 'subject_id', operator: '==', value: selectedSubject }
        ])
      ]);

      const gradeHistoryIds = new Set<string>();
      (gradesList || []).forEach((g: any) => {
        if (g?.student_id && g.value !== null && g.value !== undefined && g.value !== '') {
          gradeHistoryIds.add(String(g.student_id));
        }
      });
      const classStudents = mergeClassStudentsWithHistory(allStudents || [], selectedClass, allEnrollments || [], gradeHistoryIds);
      setStudents(classStudents);
      setAssessments(assessmentsList as Assessment[] || []);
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
    if (!selectedClass || !selectedSubject || !activeAssessment) {
      setNotification({
        type: 'err',
        message: selectedPeriod === 'Resultado Final'
          ? 'O Resultado Final é calculado automaticamente. Selecione uma avaliação cadastrada para lançar notas.'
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
      const minApp = academicParams.approval_grade || 5.0;
      const minRec = academicParams.recovery_grade !== undefined && academicParams.recovery_grade !== null
        ? academicParams.recovery_grade
        : 4.0;
      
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
      
      // Filter calendar events for THIS class and unit specifically
      const currentClassObj = classes.find(c => c.id === selectedClass);
      const currentClassUnit = (currentClassObj?.unit_id || (currentClassObj as any)?.polo || 'matriz').toLowerCase();
      const classSpecificEvents = (calendarEvents || []).filter(e => {
        if (e.class_id) return e.class_id === selectedClass;
        const evUnit = (e.unit_id || 'matriz').toLowerCase();
        return evUnit === 'all' || evUnit === 'todas' || evUnit === currentClassUnit;
      });
      const totalSchoolDays = (classSpecificEvents.length || 0); // Total intended class days
      
      // Total effective days (Total - Excused)
      // Note: If a day is excused, it's not a class day anymore.
      const totalEffectiveDays = totalSchoolDays; 
      
      const numAssessments = assessmentsList?.length || 0;
      
      const assessmentTitles = (assessmentsList || []).map(a => a.title);
      const assessmentIds = (assessmentsList || []).map(a => a.id);
      
      students.forEach(student => {
        // Filter grades specifically for assessments (title or ID matching)
        const studentGrades = (allGrades || []).filter(g => 
          g.student_id === student.id && 
          (assessmentTitles.includes(g.period) || assessmentIds.includes(g.period)) &&
          g.value !== null && g.value !== undefined && g.value !== ''
        );
        
        // Final Grade Calculation: Average of registered assessments
        let avg: number | null = null;
        let hasGrades = false;
        
        if (numAssessments > 0 && studentGrades.length > 0) {
          hasGrades = true;
          const sum = studentGrades.reduce((acc, curr) => {
            const v = typeof curr.value === 'string' ? parseFloat(curr.value.replace(',', '.')) : curr.value;
            return acc + (v || 0);
          }, 0);
          avg = sum / numAssessments;
        }

        // Attendance Calculation: Present days based on school days
        const absences = (attendances || []).filter(a => a.student_id === student.id && a.status === 'F').length;
        const presences = (attendances || []).filter(a => a.student_id === student.id && a.status === 'P').length;
        const presencePercentage = totalEffectiveDays > 0 ? (presences / totalEffectiveDays) * 100 : 0;
        const maxAbsencesAllowed = Math.floor(totalEffectiveDays * ((academicParams.absence_limit_percentage || 25) / 100));
        const isAttendanceApproved = absences <= maxAbsencesAllowed;
        
        // Status Determination
        let status: GradeRecord['status'] = 'Pendente';
        
        // Only determine final status if ALL assessments are launched and there's at least one assessment
        const hasAssessments = numAssessments > 0;
        const allGradesLaunched = hasAssessments && studentGrades.length === numAssessments;

        if (allGradesLaunched && avg !== null) {
          const minApp = academicParams.approval_grade || 5.0;
          const minRec = academicParams.recovery_grade !== undefined && academicParams.recovery_grade !== null
            ? academicParams.recovery_grade
            : 4.0;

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

  const handleFinalPrint = () => {
    // We can reuse the existing handlePrint as it already uses current grades map
    handlePrint();
  };

  const handlePrint = () => {
    const className = classes.find(c => c.id === selectedClass)?.name || '';
    const subjectName = subjects.find(s => s.id === selectedSubject)?.name || '';

    const html = `
      <html>
        <head>
          <title>Relatório de Notas - ${className}</title>
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;900&family=JetBrains+Mono:wght@400;500;600&display=swap');
            
            @page {
              size: A4 portrait;
              margin: 15mm 15mm 20mm 15mm;
            }
            
            body {
              font-family: 'Inter', sans-serif;
              color: #0f172a;
              background-color: #ffffff;
              margin: 0;
              padding: 0;
              font-size: 11px;
              line-height: 1.4;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            
            /* Logo & Diocese Header */
            .header-container {
              display: flex;
              align-items: center;
              gap: 20px;
              border-bottom: 2px solid #0f172a;
              padding-bottom: 12px;
              margin-bottom: 20px;
            }
            
            .logo-box {
              width: 75px;
              height: 75px;
              display: flex;
              align-items: center;
              justify-content: center;
              flex-shrink: 0;
            }
            
            .logo-img {
              max-height: 75px;
              max-width: 75px;
              object-fit: contain;
            }
            
            .logo-placeholder {
              width: 70px;
              height: 70px;
              border: 1px dashed #cbd5e1;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              font-size: 8px;
              color: #94a3b8;
              font-weight: bold;
            }
            
            .header-info {
              flex-grow: 1;
            }
            
            .header-diocese {
              font-size: 10px;
              font-weight: 700;
              letter-spacing: 2px;
              color: #475569;
              text-transform: uppercase;
              margin: 0 0 2px 0;
            }
            
            .header-title {
              font-size: 18px;
              font-weight: 900;
              color: #0f172a;
              text-transform: uppercase;
              margin: 0 0 2px 0;
              letter-spacing: -0.5px;
            }
            
            .header-subtitle {
              font-size: 11px;
              font-weight: 600;
              color: #64748b;
              text-transform: uppercase;
              margin: 0;
            }
            
            /* Document Title */
            .doc-title-container {
              text-align: center;
              margin-bottom: 18px;
            }
            
            .doc-title {
              display: inline-block;
              font-size: 14px;
              font-weight: 800;
              text-transform: uppercase;
              letter-spacing: 1.5px;
              border-bottom: 2px solid #0f172a;
              padding-bottom: 4px;
              margin: 0;
            }
            
            /* Metadata Grid Row */
            .metadata-grid {
              display: grid;
              grid-template-columns: repeat(4, 1fr);
              gap: 12px;
              border: 1px solid #cbd5e1;
              background-color: #f8fafc;
              padding: 10px 14px;
              margin-bottom: 20px;
            }
            
            .metadata-item {
              display: flex;
              flex-direction: column;
            }
            
            .metadata-label {
              font-size: 8px;
              font-weight: 800;
              text-transform: uppercase;
              color: #64748b;
              letter-spacing: 0.5px;
              margin-bottom: 2px;
            }
            
            .metadata-value {
              font-size: 10px;
              font-weight: 700;
              color: #0f172a;
              text-transform: uppercase;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }
            
            /* Main Table */
            table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 30px;
            }
            
            th {
              background-color: #f1f5f9;
              border: 1px solid #cbd5e1;
              color: #334155;
              font-size: 9px;
              font-weight: 800;
              text-transform: uppercase;
              letter-spacing: 0.5px;
              padding: 8px 10px;
              text-align: left;
            }
            
            td {
              border: 1px solid #cbd5e1;
              padding: 7px 10px;
              font-size: 10.5px;
              color: #1e293b;
            }
            
            .col-number {
              width: 35px;
              text-align: center;
              color: #64748b;
              font-weight: 600;
            }
            
            .col-name {
              font-weight: 700;
              color: #0f172a;
              text-transform: uppercase;
            }
            
            .col-ra {
              width: 110px;
              font-family: 'JetBrains Mono', monospace;
              font-size: 9.5px;
              color: #475569;
            }
            
            .col-grade {
              width: 75px;
              text-align: center;
              font-family: 'JetBrains Mono', monospace;
              font-weight: 800;
              font-size: 11px;
            }
            
            .col-status {
              width: 100px;
              text-align: center;
            }
            
            .col-obs {
              font-size: 9.5px;
              color: #475569;
            }
            
            /* Status Badges */
            .status-badge {
              display: inline-block;
              width: 80px;
              padding: 2.5px 0;
              font-size: 8.5px;
              font-weight: 800;
              text-transform: uppercase;
              text-align: center;
              border-radius: 0px;
              letter-spacing: 0.5px;
            }
            
            .status-aprovado {
              background-color: #d1fae5;
              color: #065f46;
              border: 1px solid #a7f3d0;
            }
            
            .status-recuperacao {
              background-color: #fef3c7;
              color: #92400e;
              border: 1px solid #fde68a;
            }
            
            .status-reprovado {
              background-color: #fee2e2;
              color: #991b1b;
              border: 1px solid #fca5a5;
            }
            
            .status-pendente {
              background-color: #f1f5f9;
              color: #475569;
              border: 1px solid #e2e8f0;
            }
            
            /* Signatures Footer */
            .signatures-container {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 50px;
              margin-top: 40px;
              page-break-inside: avoid;
            }
            
            .signature-block {
              display: flex;
              flex-direction: column;
              align-items: center;
              text-align: center;
            }
            
            .signature-line {
              width: 85%;
              border-top: 1px solid #0f172a;
              margin-bottom: 6px;
            }
            
            .signature-role {
              font-size: 8.5px;
              font-weight: 700;
              text-transform: uppercase;
              color: #64748b;
              letter-spacing: 0.5px;
            }
            
            .signature-name {
              font-size: 10px;
              font-weight: 700;
              color: #0f172a;
            }
            
            /* Footer page tracking */
            .document-footer {
              position: fixed;
              bottom: 10px;
              left: 15mm;
              right: 15mm;
              display: flex;
              justify-content: space-between;
              font-size: 8px;
              color: #94a3b8;
              font-weight: 600;
              text-transform: uppercase;
              border-top: 1px solid #e2e8f0;
              padding-top: 6px;
            }
          </style>
        </head>
        <body>
          <div class="header-container">
            <div class="logo-box">
              ${institution?.logo_url 
                ? `<img class="logo-img" src="${institution.logo_url}" referrerPolicy="no-referrer" alt="Logo" />`
                : `<div class="logo-placeholder"><span>SEM</span><span>LOGO</span></div>`
              }
            </div>
            <div class="header-info">
              <p class="header-diocese">${institution?.city 
                ? `DIOCESE DE ${institution.city.toUpperCase()}` 
                : 'DIOCESE DE GUARULHOS'
              }</p>
              <h1 class="header-title">${institution?.name || 'ESCOLA DIOCESANA DE MINISTÉRIOS'}</h1>
              <p class="header-subtitle">${institution?.subtitle || 'PASTORAL E REGISTRO ACADÊMICO'}</p>
            </div>
          </div>
          
          <div class="doc-title-container">
            <h2 class="doc-title">Relatório de Desempenho Escolar</h2>
          </div>
          
          <div class="metadata-grid">
            <div class="metadata-item">
              <span class="metadata-label">Turma</span>
              <span class="metadata-value" title="${className}">${className}</span>
            </div>
            <div class="metadata-item">
              <span class="metadata-label">Disciplina</span>
              <span class="metadata-value" title="${subjectName}">${subjectName}</span>
            </div>
            <div class="metadata-item">
              <span class="metadata-label">Período/Avaliação</span>
              <span class="metadata-value" title="${selectedPeriod}">${selectedPeriod}</span>
            </div>
            <div class="metadata-item">
              <span class="metadata-label">Data de Emissão</span>
              <span class="metadata-value">${new Date().toLocaleDateString('pt-BR')}</span>
            </div>
          </div>
          
          <table>
            <thead>
              <tr>
                <th class="col-number">Nº</th>
                <th>Nome do Aluno</th>
                <th style="width: 110px">RA</th>
                <th style="width: 75px; text-align: center;">Nota</th>
                <th style="width: 100px; text-align: center;">Situação</th>
                <th>Observações</th>
              </tr>
            </thead>
            <tbody>
              ${students.map((student, idx) => {
                const gradeInfo = grades[student.id];
                const gradeValue = gradeInfo?.value !== undefined && gradeInfo?.value !== null && gradeInfo?.value !== ''
                  ? gradeInfo.value
                  : '---';
                
                let statusClass = 'status-pendente';
                let statusLabel = 'Pendente';
                
                if (gradeInfo?.status) {
                  statusLabel = gradeInfo.status;
                  const statusLower = gradeInfo.status.toLowerCase();
                  if (statusLower === 'aprovado') statusClass = 'status-aprovado';
                  else if (statusLower === 'recuperação') statusClass = 'status-recuperacao';
                  else if (statusLower === 'reprovado') statusClass = 'status-reprovado';
                }
                
                return `
                  <tr>
                    <td class="col-number">${idx + 1}</td>
                    <td class="col-name">${formatStudentDisplayName(student)}</td>
                    <td class="col-ra font-mono" style="font-weight: bold; font-family: monospace;">${formatRegistrationNumber(student.registration_number)}</td>
                    <td class="col-grade" style="text-align: center;">${gradeValue}</td>
                    <td class="col-status">
                      <span class="status-badge ${statusClass}">
                        ${statusLabel}
                      </span>
                    </td>
                    <td class="col-obs">${gradeInfo?.observations || ''}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
          
          <div class="document-footer">
            <span></span>
            <span>Emitido em ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR')}</span>
          </div>
        </body>
      </html>
    `;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          window.print();
        } finally {
          setTimeout(() => {
            if (document.body.contains(iframe)) {
              document.body.removeChild(iframe);
            }
          }, 2000);
        }
      }, 350);
    } else {
      window.print();
    }
  };

  const handleClearAll = () => {
    if (!activeAssessment) return;
    setClearAllConfirm(true);
  };

  const confirmClearAll = () => {
    if (!activeAssessment) {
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
    if (!activeAssessment) return;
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
        {canShowGradingWorkspace && hasAssessmentsForSubject && students.length > 0 && selectedPeriod && (
          <div className="flex flex-wrap items-center gap-2">
            {selectedPeriod === 'Resultado Final' ? (
              <>
                <button 
                  type="button"
                  onClick={calculateFinalResults}
                  title="Calcular e consolidar as médias finais desta turma e disciplina"
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-600 text-white rounded-lg text-xs font-semibold hover:bg-amber-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw size={14} />
                  Calcular Médias
                </button>
                <button 
                  type="button"
                  onClick={handleFinalPrint}
                  title="Imprimir pauta consolidada com o resultado final dos alunos"
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 text-white rounded-lg text-xs font-semibold hover:bg-slate-900 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Printer size={14} />
                  Imprimir
                </button>
              </>
            ) : activeAssessment ? (
              <>
                <button 
                  type="button"
                  onClick={handleClearAll}
                  title="Limpar todas as notas digitadas na tela atual"
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-white text-red-600 border border-slate-200 rounded-lg text-xs font-semibold hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Eraser size={14} />
                  Limpar Tudo
                </button>
                <button 
                  type="button"
                  onClick={handlePrint}
                  title="Imprimir pauta de notas da avaliação selecionada"
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-white text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Printer size={14} />
                  Imprimir
                </button>
                <button 
                  type="button"
                  disabled={saving}
                  onClick={saveGrades}
                  title="Gravar todas as notas lançadas nesta avaliação"
                  className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Salvar Notas
                </button>
              </>
            ) : null}
          </div>
        )}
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
                  className="flex-1 py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmClearAll}
                  className="flex-1 py-2 px-3 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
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
              onChange={e => setSelectedPeriod(e.target.value)}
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
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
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
                  <span>
                    <strong className="font-semibold text-slate-800">{activeAssessment.title}</strong>
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                    <span>{formatDateBR(activeAssessment.date)}</span>
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                    <span>Peso {activeAssessment.weight}</span>
                  </span>
                ) : null}
              </div>
              <div className="text-[11px] text-slate-400">
                Média mínima {(academicParams.approval_grade || 5.0).toFixed(2).replace('.', ',')}
                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                Frequência mínima {100 - (academicParams.absence_limit_percentage || 40)}%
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
                          title={!activeAssessment ? 'Selecione uma avaliação para editar notas' : `Digitar nota de ${student.name}`}
                          value={grades[student.id]?.value ?? ''}
                          readOnly={!activeAssessment}
                          onChange={e => handleGradeChange(student.id, e.target.value)}
                          onBlur={() => {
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
                            !activeAssessment && "bg-slate-100 text-slate-500 cursor-not-allowed"
                          )}
                        />
                        {grades[student.id]?.value && activeAssessment && (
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
    </div>
  );
}
