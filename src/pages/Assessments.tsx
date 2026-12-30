import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { 
  Trash2, 
  Edit3,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  Printer,
  Lock,
  Unlock,
  Eye,
  Search,
  X
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { fetchAll, fetchQuery, saveData as saveRecord, deleteData as deleteRecord } from '../lib/database';
import { AcademicParameters, Assessment, Class, Subject, Teacher } from '../types';
import { cn, formatSubjectDisplayName, normalizeClass, normalizeSubject, getClassSubjects, getSubjectClassDetails, doesSubjectYearMatchClass, isSubjectActive, mergeClassStudentsWithHistory, normalizeSearchString, DATE_INPUT_MIN, DATE_INPUT_MAX, isValidDateString, sanitizeDateInput, parseSafeDateOrNull } from '../lib/utils';
import { SYS_BTN } from '../lib/buttonStyles';
import { getAvailablePeriodsForSubject } from '../lib/academicUtils';
import {
  ASSESSMENT_CLOSURE_TITLE,
  AssessmentClosureMeta,
  AssessmentLifecycleInfo,
  formatElapsedDaysLabel,
  getAssessmentClosureId,
  getAssessmentLifecycle,
  parseAssessmentClosureMap
} from '../lib/assessmentStatus';
import { useAuth } from '../contexts/AuthContext';
import { useUnits } from '../contexts/UnitContext';
import { getTeacherScope } from '../lib/teacherScope';
import { TeacherScopeBanner } from '../components/TeacherScopeBanner';
import { financialService } from '../services/financialService';
import { AssessmentGradeSheetModal } from '../components/print/AssessmentGradeSheetModal';

const getEmptyFormData = (): Partial<Assessment> => ({
  title: '',
  date: '',
  weight: undefined,
  class_id: '',
  subject_id: '',
  period: '',
  description: ''
});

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

export const Assessments: React.FC = () => {
  const { user, profile, canDelete, isSecretary } = useAuth();
  const { selectedUnitId, units, isItemInActiveUnit, filterByActiveUnit } = useUnits();
  const navigate = useNavigate();

  // State Management
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [closureMap, setClosureMap] = useState<Map<string, AssessmentClosureMeta>>(() => new Map());
  const [classes, setClasses] = useState<Class[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [institution, setInstitution] = useState<any>(null);
  const [academicParams, setAcademicParams] = useState<Partial<AcademicParameters> | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingClosure, setUpdatingClosure] = useState(false);
  const [activeTab, setActiveTab] = useState<'consult' | 'register'>('consult');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed' | 'closed'>('all');
  const [groupBy, setGroupBy] = useState<'subject' | 'class' | 'semester' | 'teacher'>('subject');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterClassId, setFilterClassId] = useState('');
  const [filterSubjectId, setFilterSubjectId] = useState('');
  const [filterSemester, setFilterSemester] = useState('');
  const [filterTeacherKey, setFilterTeacherKey] = useState('');
  const [groupToggleOverrides, setGroupToggleOverrides] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  
  // Dialog / Warning states instead of native browser prompts
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [closureConfirm, setClosureConfirm] = useState<{
    mode: 'close' | 'reopen';
    assessment: Assessment;
    registeredCount: number;
    totalCount: number;
  } | null>(null);
  const [printSheetModal, setPrintSheetModal] = useState<{ open: boolean; assessment: Assessment | null }>({
    open: false,
    assessment: null
  });
  const [notification, setNotification] = useState<{ type: 'success' | 'error', message: string } | null>(null);

  const [formData, setFormData] = useState<Partial<Assessment>>(getEmptyFormData);

  // Academic Year Pagination
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);

  useEffect(() => {
    setGroupToggleOverrides({});
    setFilterClassId('');
    setFilterSubjectId('');
    setFilterSemester('');
    setFilterTeacherKey('');
  }, [selectedYear]);

  // Auto-dismiss notification
  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  useEffect(() => {
    loadData();
  }, []);

  // Open clean registration tab when navigated from Grades shortcut
  useEffect(() => {
    const redirectStr = sessionStorage.getItem('assessments_redirect');
    if (redirectStr && classes.length > 0 && subjects.length > 0) {
      sessionStorage.removeItem('assessments_redirect');
      setEditingId(null);
      setFormData(getEmptyFormData());
      setActiveTab('register');
    }
  }, [classes, subjects]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [assessData, classesData, subjectsData, studentsData, enrollmentsData, gradesData, teachersData, instData, paramsData, closureEventsData] = await Promise.all([
        fetchAll('assessments'),
        fetchAll('classes', '*', 'name'),
        fetchAll('subjects', 'id,name,code,year,semester,status,program_content,teacher_id'),
        fetchAll('students'),
        fetchAll('enrollments').catch(() => []),
        fetchAll('grades'),
        fetchAll('teachers', '*', 'name'),
        financialService.getInstitutionSettings().catch(() => null),
        fetchAll('academic_parameters', '*', '').catch(() => []),
        fetchQuery('calendar_events', [
          { field: 'title', operator: '==', value: ASSESSMENT_CLOSURE_TITLE }
        ]).catch(() => [])
      ]);

      const normalizedSubjects = (subjectsData || []).map((s: any) => normalizeSubject(s));
      const normalizedClasses = (classesData || []).map((cls: any) => normalizeClass(cls, normalizedSubjects));

      const sortedClasses = (normalizedClasses || []).sort((a: any, b: any) => {
        const activeA = !a.status || a.status === 'Ativo';
        const activeB = !b.status || b.status === 'Ativo';
        if (activeA !== activeB) return activeA ? -1 : 1;
        const extract = (s: string) => {
          const match = s.match(/\d+/);
          const yr = match ? parseInt(match[0]) : 0;
          const name = s.replace(/\d{4}/, '').trim().toLowerCase();
          return { yr, name };
        };
        const infoA = extract(a.name || '');
        const infoB = extract(b.name || '');
        if (infoA.name !== infoB.name) return infoA.name.localeCompare(infoB.name);
        return infoB.yr - infoA.yr;
      });

      setAssessments(assessData as Assessment[] || []);
      setClosureMap(parseAssessmentClosureMap(closureEventsData || []));
      setClasses(sortedClasses as Class[] || []);
      setSubjects(normalizedSubjects as Subject[] || []);
      setStudents(studentsData || []);
      setEnrollments(enrollmentsData || []);
      setGrades(gradesData || []);
      setTeachers(teachersData || []);
      setInstitution(instData || null);
      setAcademicParams(paramsData && paramsData.length > 0 ? (paramsData[0] as AcademicParameters) : null);
    } catch (error: any) {
      console.error('Erro ao carregar dados:', error);
      const errorMsg = error.message || '';
      if (errorMsg.includes('42P01') || errorMsg.includes('does not exist')) {
        setNotification({
          type: 'error',
          message: 'A tabela de Avaliações ainda não existe no seu banco de dados. Execute o Checkup de Schema em Configurações.'
        });
      } else {
        setNotification({
          type: 'error',
          message: 'Erro ao carregar avaliações do diário de notas.'
        });
      }
    } finally {
      setLoading(false);
    }
  };

  // Opens a completely clean registration form (no preloading)
  const handleOpenNewForm = () => {
    setEditingId(null);
    setFormData(getEmptyFormData());
    setActiveTab('register');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !formData.class_id ||
      !formData.subject_id ||
      !formData.period ||
      !formData.date ||
      !formData.weight ||
      Number(formData.weight) <= 0 ||
      !formData.title?.trim()
    ) {
      setNotification({
        type: 'error',
        message: 'Por favor, preencha todos os campos obrigatórios (*).'
      });
      return;
    }

    if (!isValidDateString(formData.date)) {
      setNotification({
        type: 'error',
        message: 'Data da realização inválida. Informe uma data real com ano entre 1900 e 2100.'
      });
      return;
    }

    if (teacherScope.isTeacherRole && !teacherScope.allowedSubjectIds.has(formData.subject_id)) {
      setNotification({
        type: 'error',
        message: 'Você não tem permissão para cadastrar ou editar avaliações para esta disciplina.'
      });
      return;
    }

    // Verificar duplicidade de avaliação por turma, matéria e período
    const duplicate = assessments.find(a => 
      a.class_id === formData.class_id &&
      a.subject_id === formData.subject_id &&
      a.period === formData.period &&
      a.id !== editingId
    );

    if (duplicate) {
      setNotification({
        type: 'error',
        message: `Já existe uma avaliação cadastrada neste período (${formData.period}) para esta disciplina nesta turma.`
      });
      return;
    }

    setSaving(true);
    try {
      const targetClass = classes.find(c => c.id === formData.class_id);
      const effectiveUnitId = (formData as any).unit_id || targetClass?.unit_id || (selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz');

      const dataToSave = {
        ...formData,
        title: formData.title.trim(),
        weight: Number(formData.weight),
        unit_id: effectiveUnitId,
        user_id: formData.user_id || user?.uid || null,
        created_at: formData.created_at || new Date().toISOString()
      };
      await saveRecord('assessments', editingId || undefined, dataToSave as any);
      
      const savedYearMatch = /^(\d{4})/.exec(String(formData.date || ''));
      if (savedYearMatch) {
        const parsedYear = Number(savedYearMatch[1]);
        if (parsedYear >= 2000 && parsedYear <= 2100) {
          setSelectedYear(parsedYear);
        }
      }

      setEditingId(null);
      setFormData(getEmptyFormData());
      setNotification({
        type: 'success',
        message: editingId ? 'Avaliação atualizada com sucesso!' : 'Nova avaliação cadastrada com sucesso!'
      });
      setActiveTab('consult');
      loadData();
    } catch (error: any) {
      console.error('Erro ao salvar avaliação:', error);
      setNotification({
        type: 'error',
        message: 'Falha ao salvar os dados da avaliação. Tente novamente mais tarde.'
      });
    } finally {
      setSaving(false);
    }
  };

  const isAssessmentClosedByData = (assessment: Assessment) => {
    const parentClass = classes.find(c => c.id === assessment.class_id);
    return (
      parentClass?.status === 'Encerrada' ||
      assessment.status === 'Encerrada' ||
      closureMap.has(assessment.id)
    );
  };

  const handleEdit = (assessment: Assessment) => {
    if (isAssessmentClosedByData(assessment)) {
      setNotification({
        type: 'error',
        message: 'Esta avaliação está encerrada e não pode ser editada. Reabra-a primeiro caso precise realizar alterações.'
      });
      return;
    }
    setFormData({
      ...assessment,
      date: assessment.date ? assessment.date.split('T')[0] : '',
      description: assessment.description || ''
    });
    setEditingId(assessment.id);
    setActiveTab('register');
  };

  const triggerDeleteConfirm = (id: string) => {
    const target = assessments.find(a => a.id === id);
    if (target && isAssessmentClosedByData(target)) {
      setNotification({
        type: 'error',
        message: 'Avaliações encerradas não podem ser excluídas para preservar o histórico acadêmico.'
      });
      return;
    }
    setDeleteConfirmId(id);
  };

  const handleDelete = async () => {
    if (!deleteConfirmId) return;
    if (!canDelete) {
      setNotification({
        type: 'error',
        message: 'Ação não permitida: O perfil de Assistente é vedado de excluir registros.'
      });
      setDeleteConfirmId(null);
      return;
    }
    const targetId = deleteConfirmId;
    setDeleteConfirmId(null);

    try {
      const assessmentToDelete = assessments.find(a => a.id === targetId);
      if (!assessmentToDelete) return;
      if (isAssessmentClosedByData(assessmentToDelete)) {
        setNotification({
          type: 'error',
          message: 'Avaliações encerradas não podem ser excluídas.'
        });
        return;
      }

      // 1. Delete the assessment itself
      await deleteRecord('assessments', targetId);

      // Clean up any closure metadata record if present
      if (closureMap.has(targetId)) {
        await deleteRecord('calendar_events', getAssessmentClosureId(targetId)).catch(() => {});
      }
      
      // 2. Delete related grades (linked safely by class, subject and period mismatch)
      const relatedGrades = await fetchQuery('grades', [
        { field: 'class_id', operator: '==', value: assessmentToDelete.class_id },
        { field: 'subject_id', operator: '==', value: assessmentToDelete.subject_id },
        { field: 'period', operator: '==', value: assessmentToDelete.id }
      ]);

      // Backwards compatible delete
      const oldRelatedGrades = await fetchQuery('grades', [
        { field: 'class_id', operator: '==', value: assessmentToDelete.class_id },
        { field: 'subject_id', operator: '==', value: assessmentToDelete.subject_id },
        { field: 'period', operator: '==', value: assessmentToDelete.title }
      ]);

      const allOldGrades = [...(relatedGrades || []), ...(oldRelatedGrades || [])];
      if (allOldGrades.length > 0) {
        await Promise.all(allOldGrades.map(g => deleteRecord('grades', g.id)));
      }

      setNotification({
        type: 'success',
        message: 'Avaliação e todas as notas associadas foram excluídas com sucesso.'
      });
      loadData();
    } catch (error) {
      console.error('Erro ao excluir:', error);
      setNotification({
        type: 'error',
        message: 'Erro ao excluir a avaliação e suas notas.'
      });
    }
  };

  const handleConfirmClosure = async () => {
    if (!closureConfirm) return;
    if (!isSecretary) {
      setClosureConfirm(null);
      setNotification({
        type: 'error',
        message: 'Apenas Secretaria, Direção ou Administração podem encerrar ou reabrir avaliações.'
      });
      return;
    }

    const { mode, assessment } = closureConfirm;
    const parentClass = classes.find(c => c.id === assessment.class_id);

    if (mode === 'reopen' && parentClass?.status === 'Encerrada') {
      setClosureConfirm(null);
      setNotification({
        type: 'error',
        message: 'Esta turma está encerrada. Para editar esta avaliação, reabra primeiro a turma.'
      });
      return;
    }

    setUpdatingClosure(true);
    try {
      const closureId = getAssessmentClosureId(assessment.id);
      const effectiveUnitId =
        (assessment as any).unit_id ||
        parentClass?.unit_id ||
        (selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz');

      if (mode === 'close') {
        const closedAt = new Date().toISOString();
        const closedBy = profile?.full_name || profile?.email || 'Secretaria';
        await saveRecord('calendar_events', closureId, {
          id: closureId,
          title: ASSESSMENT_CLOSURE_TITLE,
          description: JSON.stringify({
            assessment_id: assessment.id,
            closed_by: closedBy,
            closed_by_id: user?.uid || null,
            closed_at: closedAt
          }),
          class_id: assessment.class_id,
          subject_id: assessment.subject_id,
          start_date: assessment.date ? String(assessment.date).split('T')[0] : closedAt.split('T')[0],
          end_date: assessment.date ? String(assessment.date).split('T')[0] : closedAt.split('T')[0],
          type: 'event',
          unit_id: effectiveUnitId,
          user_id: user?.uid || null,
          created_at: closedAt
        });

        setClosureMap(prev => {
          const next = new Map(prev);
          next.set(assessment.id, { closed_at: closedAt, closed_by: closedBy, closed_by_id: user?.uid || undefined });
          return next;
        });

        setNotification({
          type: 'success',
          message: 'Avaliação encerrada com sucesso. O histórico foi preservado em modo somente leitura.'
        });
      } else {
        await deleteRecord('calendar_events', closureId);
        setClosureMap(prev => {
          const next = new Map(prev);
          next.delete(assessment.id);
          return next;
        });

        setNotification({
          type: 'success',
          message: 'Avaliação reaberta com sucesso. Edição e lançamento de notas liberados novamente.'
        });
      }

      setClosureConfirm(null);
    } catch (error) {
      console.error('Erro ao atualizar status da avaliação:', error);
      setNotification({
        type: 'error',
        message: mode === 'close' ? 'Não foi possível encerrar esta avaliação.' : 'Não foi possível reabrir esta avaliação.'
      });
    } finally {
      setUpdatingClosure(false);
    }
  };

  const handleGoToGrades = (assessment: Assessment, readOnly = false) => {
    // Stores parameters securely inside sessionStorage and performs the transition
    sessionStorage.setItem('grades_redirect', JSON.stringify({
      classId: assessment.class_id,
      subjectId: assessment.subject_id,
      periodId: assessment.id,
      readOnly
    }));
    navigate('/grades');
  };

  // Escopo de acesso para perfil de professor com prioridade para as regras da unidade ativa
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

  // Disciplinas disponíveis para o formulário de cadastro/edição
  const availableSubjectsForForm = React.useMemo(() => {
    const cls = formData.class_id ? classes.find(c => c.id === formData.class_id) : null;
    const base = cls ? getClassSubjects(cls, subjects) : subjects.filter(isSubjectActive);

    if (teacherScope.isTeacherRole && cls) {
      const teacherAllowed = subjects.filter(s => teacherScope.allowedSubjectIds.has(s.id));
      
      const teacherSubsForThisClass = teacherAllowed.filter(s => {
        if (base.find(cs => cs.id === s.id)) return true;
        if (base.length === 0 && isSubjectActive(s) && doesSubjectYearMatchClass(s.year, cls)) return true;
        return false;
      });

      const combined = [...base];
      teacherSubsForThisClass.forEach(ts => {
        if (!combined.find(c => c.id === ts.id)) combined.push(ts);
      });

      return combined.filter(s => teacherScope.allowedSubjectIds.has(s.id));
    }

    if (teacherScope.isTeacherRole) {
      return base.filter(s => teacherScope.allowedSubjectIds.has(s.id));
    }
    return base;
  }, [formData.class_id, classes, subjects, teacherScope]);

  const getClassName = (id: string) => classes.find(c => c.id === id)?.name || 'N/A';
  const getSubjectName = (subjectId: string, classId?: string) => {
    const sub = subjects.find(s => s.id === subjectId);
    if (!sub) return 'N/A';
    const cls = classId ? classes.find(c => c.id === classId) : undefined;
    return formatSubjectDisplayName(sub, cls);
  };

  const getAssessmentYear = React.useCallback((a: Assessment): number => {
    const dateYearMatch = /^(\d{4})/.exec(String(a.date || '').trim());
    if (dateYearMatch) {
      const yr = Number(dateYearMatch[1]);
      if (yr >= 2000 && yr <= 2100) return yr;
    }
    const cls = classes.find(c => c.id === a.class_id);
    if (cls) {
      const clsYearRaw = (cls as any).academic_year || (cls as any).start_year || cls.year || cls.name?.match(/\b(20\d{2})\b/)?.[1] || cls.start_date?.slice(0, 4);
      const clsYr = Number(clsYearRaw);
      if (clsYr >= 2000 && clsYr <= 2100) return clsYr;
    }
    const createdMatch = /^(\d{4})/.exec(String(a.created_at || '').trim());
    if (createdMatch) {
      const yr = Number(createdMatch[1]);
      if (yr >= 2000 && yr <= 2100) return yr;
    }
    return currentYear;
  }, [classes, currentYear]);

  // All assessments allowed for active unit & user role
  const scopedAssessments = React.useMemo(() => {
    return assessments.filter(a => {
      if (teacherScope.isTeacherRole && !teacherScope.allowedSubjectIds.has(a.subject_id)) {
        return false;
      }
      if (selectedUnitId && selectedUnitId !== 'all') {
        const cls = classes.find(c => c.id === a.class_id);
        const itemUnit = (a as any).unit_id || cls?.unit_id || (cls as any)?.polo || 'matriz';
        if (!isItemInActiveUnit(itemUnit)) {
          return false;
        }
      }
      return true;
    });
  }, [assessments, teacherScope, selectedUnitId, classes, isItemInActiveUnit]);

  // Distinct years available for pagination
  const availableYears = React.useMemo(() => {
    const yearsSet = new Set<number>([currentYear, selectedYear]);
    scopedAssessments.forEach(a => yearsSet.add(getAssessmentYear(a)));
    availableClasses.forEach(c => {
      const y = Number((c as any).academic_year || (c as any).start_year || c.year || c.name?.match(/\b(20\d{2})\b/)?.[1]);
      if (y >= 2000 && y <= 2100) yearsSet.add(y);
    });
    const minY = Math.min(...Array.from(yearsSet), currentYear - 2);
    const maxY = Math.max(...Array.from(yearsSet), currentYear);
    const fullList: number[] = [];
    for (let y = maxY; y >= minY; y--) {
      fullList.push(y);
    }
    return fullList;
  }, [scopedAssessments, availableClasses, currentYear, selectedYear, getAssessmentYear]);

  // Assessments filtered strictly by selected academic year
  const yearAssessments = React.useMemo(() => {
    return scopedAssessments
      .filter(a => getAssessmentYear(a) === selectedYear)
      .sort((a, b) => {
        const clsCmp = getClassName(a.class_id).localeCompare(getClassName(b.class_id));
        if (clsCmp !== 0) return clsCmp;
        const subCmp = getSubjectName(a.subject_id, a.class_id).localeCompare(getSubjectName(b.subject_id, b.class_id));
        if (subCmp !== 0) return subCmp;
        const perCmp = String(a.period || '').localeCompare(String(b.period || ''));
        if (perCmp !== 0) return perCmp;
        return String(b.date || '').localeCompare(String(a.date || ''));
      });
  }, [scopedAssessments, selectedYear, getAssessmentYear, classes, subjects]);

  const assessmentEntries = React.useMemo(() => {
    return yearAssessments.map((a) => {
      const registeredGradesForAssessment = grades.filter(g =>
        g.class_id === a.class_id &&
        g.subject_id === a.subject_id &&
        (g.period === a.id || g.period === a.title) &&
        g.value !== null && g.value !== undefined && g.value !== ''
      );
      const historyIds = new Set<string>(registeredGradesForAssessment.map(g => String(g.student_id)).filter(Boolean));
      const classStudents = mergeClassStudentsWithHistory(students, a.class_id, enrollments, historyIds);
      const parentClass = classes.find(c => c.id === a.class_id) || null;
      const subjectObj = subjects.find(s => s.id === a.subject_id) || null;
      const semesterDetails = subjectObj
        ? getSubjectClassDetails(subjectObj, parentClass)
        : { semester: 'Anual', semesterNumber: 3, sortOrder: 250 };
      const teacherObj = subjectObj
        ? teachers.find(
            t =>
              t.id === subjectObj.teacher_id ||
              (Array.isArray(t.subject_ids) && t.subject_ids.includes(subjectObj.id))
          ) || null
        : null;
      const lifecycle: AssessmentLifecycleInfo = getAssessmentLifecycle({
        assessment: a,
        parentClass,
        closureMeta: closureMap.get(a.id) || null,
        registeredGradesCount: registeredGradesForAssessment.length,
        totalStudentsCount: classStudents.length
      });

      return {
        assessment: a,
        lifecycle,
        hasGrades: registeredGradesForAssessment.length > 0,
        className: parentClass?.name || 'Turma não informada',
        subjectBaseName: subjectObj?.name || 'Disciplina não informada',
        subjectDisplayName: subjectObj ? formatSubjectDisplayName(subjectObj, parentClass || undefined) : 'Disciplina não informada',
        semesterLabel: semesterDetails.semester || 'Anual',
        semesterNumber: semesterDetails.semesterNumber || 3,
        teacherKey: teacherObj?.id || '__sem_professor__',
        teacherName: teacherObj?.name || 'Sem professor definido',
        hasTeacher: Boolean(teacherObj)
      };
    });
  }, [yearAssessments, grades, students, enrollments, classes, subjects, teachers, closureMap]);

  // Available options for cascading filters (scoped strictly to current year's assessments)
  const filterOptions = React.useMemo(() => {
    const classMap = new Map<string, string>();
    const subjectMap = new Map<string, string>();
    const semesterMap = new Map<string, number>();
    const teacherMap = new Map<string, string>();

    assessmentEntries.forEach(entry => {
      classMap.set(entry.assessment.class_id, entry.className);
      subjectMap.set(entry.assessment.subject_id, entry.subjectBaseName);
      semesterMap.set(entry.semesterLabel, entry.semesterNumber);
      teacherMap.set(entry.teacherKey, entry.teacherName);
    });

    return {
      classes: Array.from(classMap.entries())
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
      subjects: Array.from(subjectMap.entries())
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
      semesters: Array.from(semesterMap.entries())
        .map(([label, order]) => ({ label, order }))
        .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, 'pt-BR')),
      teachers: Array.from(teacherMap.entries())
        .map(([key, name]) => ({ key, name }))
        .sort((a, b) => {
          if (a.key === '__sem_professor__') return 1;
          if (b.key === '__sem_professor__') return -1;
          return a.name.localeCompare(b.name, 'pt-BR');
        })
    };
  }, [assessmentEntries]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || filterClassId || filterSubjectId || filterSemester || filterTeacherKey
  );

  const handleClearFilters = () => {
    setSearchQuery('');
    setFilterClassId('');
    setFilterSubjectId('');
    setFilterSemester('');
    setFilterTeacherKey('');
  };

  // Filtered by search + Turma / Disciplina / Semestre / Professor (before lifecycle counts)
  const dimensionFilteredEntries = React.useMemo(() => {
    const q = normalizeSearchString(searchQuery.trim());
    return assessmentEntries.filter(entry => {
      if (filterClassId && entry.assessment.class_id !== filterClassId) return false;
      if (filterSubjectId && entry.assessment.subject_id !== filterSubjectId) return false;
      if (filterSemester && entry.semesterLabel !== filterSemester) return false;
      if (filterTeacherKey && entry.teacherKey !== filterTeacherKey) return false;
      if (q) {
        const haystack = normalizeSearchString([
          entry.assessment.title,
          entry.assessment.description,
          entry.assessment.period,
          entry.className,
          entry.subjectBaseName,
          entry.semesterLabel,
          entry.teacherName
        ].filter(Boolean).join(' '));
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [assessmentEntries, searchQuery, filterClassId, filterSubjectId, filterSemester, filterTeacherKey]);

  const statusCounts = React.useMemo(() => {
    let active = 0;
    let completed = 0;
    let closed = 0;
    dimensionFilteredEntries.forEach(({ lifecycle }) => {
      if (lifecycle.state === 'encerrada') closed++;
      else if (lifecycle.state === 'concluida') completed++;
      else active++;
    });
    return {
      all: dimensionFilteredEntries.length,
      active,
      completed,
      closed
    };
  }, [dimensionFilteredEntries]);

  const visibleEntries = React.useMemo(() => {
    const filtered = dimensionFilteredEntries.filter(({ lifecycle }) => {
      if (statusFilter === 'active') return lifecycle.state === 'agendada' || lifecycle.state === 'pendente';
      if (statusFilter === 'completed') return lifecycle.state === 'concluida';
      if (statusFilter === 'closed') return lifecycle.state === 'encerrada';
      return true;
    });

    if (statusFilter === 'all') {
      return [...filtered].sort((x, y) => {
        const closedX = x.lifecycle.state === 'encerrada' ? 1 : 0;
        const closedY = y.lifecycle.state === 'encerrada' ? 1 : 0;
        return closedX - closedY;
      });
    }
    return filtered;
  }, [dimensionFilteredEntries, statusFilter]);

  const groupedSections = React.useMemo(() => {
    const groupsMap = new Map<string, {
      key: string;
      title: string;
      sortOrder: number;
      entries: typeof visibleEntries;
      classNames: Set<string>;
      subjectNames: Set<string>;
      semesters: Map<string, number>;
      teacherNames: Set<string>;
    }>();

    visibleEntries.forEach(entry => {
      let rawId = '';
      let title = '';
      let sortOrder = 0;

      if (groupBy === 'subject') {
        rawId = entry.assessment.subject_id || entry.subjectBaseName;
        title = entry.subjectBaseName;
      } else if (groupBy === 'class') {
        rawId = entry.assessment.class_id || entry.className;
        title = entry.className;
      } else if (groupBy === 'semester') {
        rawId = entry.semesterLabel;
        title = entry.semesterLabel;
        sortOrder = entry.semesterNumber;
      } else {
        rawId = entry.teacherKey;
        title = entry.teacherName;
        sortOrder = entry.teacherKey === '__sem_professor__' ? 999 : 0;
      }

      const key = `${groupBy}::${rawId}`;
      let group = groupsMap.get(key);
      if (!group) {
        group = {
          key,
          title,
          sortOrder,
          entries: [],
          classNames: new Set(),
          subjectNames: new Set(),
          semesters: new Map(),
          teacherNames: new Set()
        };
        groupsMap.set(key, group);
      }

      group.entries.push(entry);
      group.classNames.add(entry.className);
      group.subjectNames.add(entry.subjectBaseName);
      group.semesters.set(entry.semesterLabel, entry.semesterNumber);
      if (entry.hasTeacher) {
        group.teacherNames.add(entry.teacherName);
      }
    });

    const summarizeSet = (set: Set<string>, singular: string, plural: string) => {
      if (set.size === 0) return '';
      if (set.size === 1) return Array.from(set)[0];
      return `${set.size} ${plural}`;
    };

    const result = Array.from(groupsMap.values()).map(g => {
      const sortedEntries = [...g.entries].sort((x, y) => {
        const closedX = x.lifecycle.state === 'encerrada' ? 1 : 0;
        const closedY = y.lifecycle.state === 'encerrada' ? 1 : 0;
        if (closedX !== closedY) return closedX - closedY;
        const clsCmp = x.className.localeCompare(y.className, 'pt-BR');
        if (clsCmp !== 0) return clsCmp;
        const subCmp = x.subjectBaseName.localeCompare(y.subjectBaseName, 'pt-BR');
        if (subCmp !== 0) return subCmp;
        const perCmp = String(x.assessment.period || '').localeCompare(String(y.assessment.period || ''), 'pt-BR');
        if (perCmp !== 0) return perCmp;
        return String(y.assessment.date || '').localeCompare(String(x.assessment.date || ''));
      });

      const semesterSummary = Array.from(g.semesters.entries())
        .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0], 'pt-BR'))
        .map(([label]) => label)
        .join(', ');

      const metaParts: string[] = [];
      if (groupBy === 'subject') {
        metaParts.push(summarizeSet(g.classNames, 'turma', 'turmas'));
        if (semesterSummary) metaParts.push(semesterSummary);
        metaParts.push(g.teacherNames.size > 0 ? summarizeSet(g.teacherNames, 'professor', 'professores') : 'Sem professor definido');
      } else if (groupBy === 'class') {
        metaParts.push(summarizeSet(g.subjectNames, 'disciplina', 'disciplinas'));
        if (semesterSummary) metaParts.push(semesterSummary);
        if (g.teacherNames.size > 0) metaParts.push(summarizeSet(g.teacherNames, 'professor', 'professores'));
      } else if (groupBy === 'semester') {
        metaParts.push(summarizeSet(g.classNames, 'turma', 'turmas'));
        metaParts.push(summarizeSet(g.subjectNames, 'disciplina', 'disciplinas'));
        if (g.teacherNames.size > 0) metaParts.push(summarizeSet(g.teacherNames, 'professor', 'professores'));
      } else {
        metaParts.push(summarizeSet(g.subjectNames, 'disciplina', 'disciplinas'));
        metaParts.push(summarizeSet(g.classNames, 'turma', 'turmas'));
        if (semesterSummary) metaParts.push(semesterSummary);
      }

      let pendingCount = 0;
      let completeCount = 0;
      let closedCount = 0;
      let totalGrades = 0;
      let totalStudents = 0;

      sortedEntries.forEach(({ lifecycle }) => {
        if (lifecycle.state === 'pendente') pendingCount++;
        else if (lifecycle.state === 'concluida') completeCount++;
        else if (lifecycle.state === 'encerrada') closedCount++;
        totalGrades += lifecycle.registeredGradesCount;
        totalStudents += lifecycle.totalStudentsCount;
      });

      return {
        key: g.key,
        title: g.title,
        sortOrder: g.sortOrder,
        metaParts: metaParts.filter(Boolean),
        entries: sortedEntries,
        pendingCount,
        completeCount,
        closedCount,
        allClosed: sortedEntries.length > 0 && closedCount === sortedEntries.length,
        totalGrades,
        totalStudents
      };
    });

    return result.sort((a, b) => {
      if (statusFilter !== 'closed' && a.allClosed !== b.allClosed) {
        return a.allClosed ? 1 : -1;
      }
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return a.title.localeCompare(b.title, 'pt-BR');
    });
  }, [visibleEntries, groupBy, statusFilter]);

  const isGroupExpanded = React.useCallback((group: { key: string; allClosed: boolean }) => {
    if (Object.prototype.hasOwnProperty.call(groupToggleOverrides, group.key)) {
      return groupToggleOverrides[group.key];
    }
    if (statusFilter === 'closed' || hasActiveFilters) return true;
    const hasOpenGroup = groupedSections.some(g => !g.allClosed);
    if (group.allClosed && hasOpenGroup) return false;
    return true;
  }, [groupToggleOverrides, statusFilter, hasActiveFilters, groupedSections]);

  const areAllGroupsExpanded = groupedSections.length > 0 && groupedSections.every(g => isGroupExpanded(g));

  const toggleGroup = (key: string, currentExpanded: boolean) => {
    setGroupToggleOverrides(prev => ({
      ...prev,
      [key]: !currentExpanded
    }));
  };

  const handleToggleAllGroups = () => {
    const nextExpanded = !areAllGroupsExpanded;
    const nextMap: Record<string, boolean> = {};
    groupedSections.forEach(g => {
      nextMap[g.key] = nextExpanded;
    });
    setGroupToggleOverrides(nextMap);
  };

  const deleteTargetEntry = deleteConfirmId
    ? assessmentEntries.find(e => e.assessment.id === deleteConfirmId) || null
    : null;

  // Semantic text color for period kicker (clean typography without pill clutter)
  const getPeriodTextClass = (period: string) => {
    switch(period) {
      case '1º Bimestre': 
      case '1ª Avaliação':
        return 'text-indigo-700';
      case '2º Bimestre': 
      case '2ª Avaliação':
        return 'text-emerald-700';
      case '3º Bimestre': 
      case '3ª Avaliação':
        return 'text-amber-700';
      case '4º Bimestre': 
      case '4ª Avaliação':
        return 'text-rose-700';
      default: 
        return 'text-slate-500';
    }
  };

  return (
    <div className="w-full space-y-3 sm:space-y-3.5">
      {/* Notifications Banner */}
      <AnimatePresence>
        {notification && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className={`w-full max-w-sm bg-white rounded-2xl shadow-xl border p-6 flex flex-col items-center text-center space-y-4 ${
                notification.type === 'success' ? 'border-emerald-100' : 'border-red-100'
              }`}
            >
              <div className={`w-12 h-12 rounded-full flex items-center justify-center shadow-xs ${
                notification.type === 'success' ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-500'
              }`}>
                {notification.type === 'success' ? <CheckCircle2 size={24} /> : <AlertCircle size={24} />}
              </div>
              
              <div className="space-y-1.5">
                <h4 className="text-sm font-bold text-slate-900">
                  {notification.type === 'success' ? 'Sucesso!' : 'Atenção / Aviso'}
                </h4>
                <p className="text-xs text-slate-500 leading-relaxed font-semibold">
                  {notification.message}
                </p>
              </div>

              <button 
                onClick={() => setNotification(null)}
                title="Fechar aviso"
                className={`w-full py-2 rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer ${
                  notification.type === 'success' 
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700' 
                    : 'bg-red-600 text-white hover:bg-red-700'
                }`}
              >
                Entendido
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Clean Minimal Header Panel */}
      <PageHeader title="Avaliações">
        <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
          <button
            type="button"
            onClick={() => {
              setActiveTab('consult');
              setEditingId(null);
            }}
            title="Consultar avaliações cadastradas por ano letivo"
            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'consult'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Consultar & Histórico
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('register');
              setEditingId(null);
              setFormData(getEmptyFormData());
            }}
            title="Abrir formulário limpo para cadastrar nova avaliação"
            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'register'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {editingId ? 'Editar Avaliação' : 'Registrar Nova'}
          </button>
        </div>
      </PageHeader>

      {/* Teacher Scope Notification / Indicator & Unit Conflict Alert */}
      <TeacherScopeBanner scope={teacherScope} availableClassesCount={availableClasses.length} className="mb-4" />

      {activeTab === 'consult' && (
        <>
          {/* Lightweight Inline Year Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-1">
            <p className="text-xs font-medium text-slate-500 tabular-nums">
              <span className="font-semibold text-slate-800">{selectedYear}</span>
              <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
              <span>
                {yearAssessments.length} {yearAssessments.length === 1 ? 'avaliação registrada' : 'avaliações registradas'}
              </span>
            </p>

            {/* Actions & Compact Year Pagination */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setPrintSheetModal({ open: true, assessment: null })}
                title="Gerar relatório ou impresso para apontamento de notas por turma e disciplina"
                className={cn(SYS_BTN.doc, "h-9 px-4 text-xs font-semibold")}
              >
                <Printer size={15} />
                Impresso de Pauta
              </button>

              <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setSelectedYear(prev => prev - 1)}
                  title={`Carregar avaliações de ${selectedYear - 1}`}
                  aria-label="Ano anterior"
                  className="p-1.5 rounded-md text-slate-500 hover:text-indigo-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <ChevronLeft size={15} />
                </button>

                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  title="Selecionar ano letivo"
                  className="px-2.5 py-1 bg-transparent text-xs font-semibold text-slate-800 tabular-nums outline-none cursor-pointer"
                >
                  {availableYears.map(yr => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setSelectedYear(prev => prev + 1)}
                  disabled={selectedYear >= currentYear + 1}
                  title={`Carregar avaliações de ${selectedYear + 1}`}
                  aria-label="Próximo ano"
                  className="p-1.5 rounded-md text-slate-500 hover:text-indigo-700 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </div>

          {/* Segmented Lifecycle Filter, Grouping & Cascading Filter Panel */}
          {!loading && yearAssessments.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="inline-flex flex-wrap bg-slate-100 p-1 rounded-lg border border-slate-200">
                  {([
                    { key: 'all', label: 'Todas', count: statusCounts.all },
                    { key: 'active', label: 'Em andamento', count: statusCounts.active },
                    { key: 'completed', label: 'Concluídas', count: statusCounts.completed },
                    { key: 'closed', label: 'Encerradas', count: statusCounts.closed }
                  ] as const).map(tab => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setStatusFilter(tab.key);
                        setGroupToggleOverrides({});
                      }}
                      className={cn(
                        "px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap tabular-nums",
                        statusFilter === tab.key
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      )}
                    >
                      {tab.label}
                      <span className={cn(
                        "ml-1.5 text-[11px] font-medium",
                        statusFilter === tab.key ? "text-indigo-600" : "text-slate-400"
                      )}>
                        {tab.count}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
                    Agrupar por
                  </span>
                  <div className="inline-flex flex-wrap bg-slate-100 p-1 rounded-lg border border-slate-200">
                    {([
                      { key: 'subject', label: 'Disciplina' },
                      { key: 'class', label: 'Turma' },
                      { key: 'semester', label: 'Semestre' },
                      { key: 'teacher', label: 'Professor' }
                    ] as const).map(opt => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setGroupBy(opt.key);
                          setGroupToggleOverrides({});
                        }}
                        className={cn(
                          "px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap",
                          groupBy === opt.key
                            ? "bg-white text-indigo-700 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {groupedSections.length > 1 && (
                    <button
                      type="button"
                      onClick={handleToggleAllGroups}
                      className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-700 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {areAllGroupsExpanded ? 'Recolher tudo' : 'Expandir tudo'}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-3 border-t border-slate-100">
                <div className="relative sm:col-span-2 lg:col-span-4">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Buscar por título, disciplina, turma ou professor..."
                    aria-label="Buscar avaliações"
                    className="w-full h-9 pl-8 pr-8 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      title="Limpar busca"
                      aria-label="Limpar busca"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <select
                  value={filterClassId}
                  onChange={e => setFilterClassId(e.target.value)}
                  aria-label="Filtrar por turma"
                  className="lg:col-span-2 h-9 px-2.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none transition-colors cursor-pointer"
                >
                  <option value="">Todas as turmas</option>
                  {filterOptions.classes.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>

                <select
                  value={filterSubjectId}
                  onChange={e => setFilterSubjectId(e.target.value)}
                  aria-label="Filtrar por disciplina"
                  className="lg:col-span-2 h-9 px-2.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none transition-colors cursor-pointer"
                >
                  <option value="">Todas as disciplinas</option>
                  {filterOptions.subjects.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>

                <select
                  value={filterSemester}
                  onChange={e => setFilterSemester(e.target.value)}
                  aria-label="Filtrar por semestre"
                  className="lg:col-span-2 h-9 px-2.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none transition-colors cursor-pointer"
                >
                  <option value="">Todos os semestres</option>
                  {filterOptions.semesters.map(sem => (
                    <option key={sem.label} value={sem.label}>{sem.label}</option>
                  ))}
                </select>

                <select
                  value={filterTeacherKey}
                  onChange={e => setFilterTeacherKey(e.target.value)}
                  aria-label="Filtrar por professor"
                  className="lg:col-span-2 h-9 px-2.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none transition-colors cursor-pointer"
                >
                  <option value="">Todos os professores</option>
                  {filterOptions.teachers.map(t => (
                    <option key={t.key} value={t.key}>{t.name}</option>
                  ))}
                </select>
              </div>

              {(hasActiveFilters || statusFilter !== 'all') && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums pt-0.5">
                  <span>
                    Exibindo <strong className="text-slate-800">{visibleEntries.length}</strong> de {yearAssessments.length}{' '}
                    {yearAssessments.length === 1 ? 'avaliação' : 'avaliações'} em{' '}
                    <strong className="text-slate-800">{groupedSections.length}</strong>{' '}
                    {groupedSections.length === 1 ? 'grupo' : 'grupos'}
                  </span>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Main Grouped View */}
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3">
              <div className="w-8 h-8 border-2 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
              <p className="text-xs font-medium text-slate-400">Carregando avaliações...</p>
            </div>
          ) : groupedSections.length > 0 ? (
            <div className="space-y-4">
              {groupedSections.map(group => {
                const expanded = isGroupExpanded(group);
                return (
                  <section key={group.key} className="space-y-3">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.key, expanded)}
                      aria-expanded={expanded}
                      className={cn(
                        "w-full text-left px-4 py-3 rounded-xl border transition-colors flex flex-wrap items-center justify-between gap-2 cursor-pointer",
                        group.allClosed
                          ? "bg-slate-50/90 border-slate-200/80 hover:border-slate-300"
                          : "bg-white border-slate-200 hover:border-slate-300"
                      )}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="mt-0.5 text-slate-400 shrink-0">
                          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <h3 className={cn(
                              "text-sm font-bold leading-snug",
                              group.allClosed ? "text-slate-600" : "text-slate-900"
                            )}>
                              {group.title}
                            </h3>
                            <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                              {group.entries.length} {group.entries.length === 1 ? 'avaliação' : 'avaliações'}
                            </span>
                          </div>
                          {group.metaParts.length > 0 && (
                            <p className="text-xs text-slate-500 mt-0.5 truncate">
                              {group.metaParts.join(' · ')}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] tabular-nums pl-6 sm:pl-0">
                        {group.pendingCount > 0 && (
                          <span className="font-semibold text-amber-700">
                            {group.pendingCount} {group.pendingCount === 1 ? 'pendente' : 'pendentes'}
                          </span>
                        )}
                        {group.completeCount > 0 && (
                          <span className="font-semibold text-emerald-700">
                            {group.completeCount} {group.completeCount === 1 ? 'concluída' : 'concluídas'}
                          </span>
                        )}
                        {group.closedCount > 0 && (
                          <span className="inline-flex items-center gap-1 font-medium text-slate-500">
                            <Lock size={11} className="shrink-0" />
                            {group.closedCount} {group.closedCount === 1 ? 'encerrada' : 'encerradas'}
                          </span>
                        )}
                        {group.totalStudents > 0 && (
                          <span className="text-slate-400">
                            {group.totalGrades}/{group.totalStudents} notas
                          </span>
                        )}
                      </div>
                    </button>

                    {expanded && (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        <AnimatePresence>
                          {group.entries.map((entry, aIdx) => {
                            const { assessment: a, lifecycle, hasGrades } = entry;
                            const isClosed = lifecycle.state === 'encerrada';
                            const isPending = lifecycle.state === 'pendente';
                            const isComplete = lifecycle.state === 'concluida';

                            const cardSurfaceClass = isClosed
                              ? 'bg-slate-50/90 border-slate-200/80'
                              : isPending
                                ? 'bg-white border-amber-200/90 hover:border-amber-300'
                                : isComplete
                                  ? 'bg-white border-emerald-200/80 hover:border-emerald-300'
                                  : 'bg-white border-slate-200 hover:border-slate-300';

                            const progressBarClass = isClosed
                              ? 'bg-slate-400'
                              : isComplete
                                ? 'bg-emerald-600'
                                : isPending
                                  ? 'bg-amber-500'
                                  : hasGrades
                                    ? 'bg-indigo-600'
                                    : 'bg-slate-400';

                            const progressTextClass = isClosed
                              ? 'text-slate-500'
                              : isComplete
                                ? 'text-emerald-700'
                                : isPending
                                  ? 'text-amber-700'
                                  : hasGrades
                                    ? 'text-indigo-700'
                                    : 'text-slate-500';

                            const statusLabel = isClosed
                              ? (lifecycle.isClassClosed ? 'Turma encerrada' : 'Encerrada')
                              : isComplete
                                ? 'Concluída'
                                : isPending
                                  ? 'Pendente de notas'
                                  : 'Agendada';

                            const statusTextClass = isClosed
                              ? 'text-slate-500'
                              : isComplete
                                ? 'text-emerald-700'
                                : isPending
                                  ? 'text-amber-700'
                                  : 'text-slate-400';

                            return (
                              <motion.div 
                                layout
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: 6 }}
                                transition={{ duration: 0.14 }}
                                key={`ass-card-${a.id || aIdx}-${aIdx}`}
                                className={cn(
                                  "flex flex-col justify-between rounded-xl border transition-colors overflow-hidden",
                                  cardSurfaceClass
                                )}
                              >
                                <div className="p-5 space-y-3">
                                  {/* Quiet kicker + unboxed state + action icons */}
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                                      <span className={cn("font-semibold", isClosed ? "text-slate-400" : getPeriodTextClass(a.period))}>
                                        {a.period}
                                      </span>
                                      <span className="text-slate-300" aria-hidden="true">·</span>
                                      <span className={cn("inline-flex items-center gap-1 font-semibold", statusTextClass)}>
                                        {isClosed && <Lock size={11} className="shrink-0" />}
                                        {statusLabel}
                                      </span>
                                    </div>
                                    
                                    <div className="flex items-center gap-1 shrink-0">
                                      {isSecretary && !isClosed && (
                                        <button
                                          type="button"
                                          onClick={() => setClosureConfirm({
                                            mode: 'close',
                                            assessment: a,
                                            registeredCount: lifecycle.registeredGradesCount,
                                            totalCount: lifecycle.totalStudentsCount
                                          })}
                                          title="Encerrar avaliação e preservar histórico"
                                          className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 border border-transparent hover:border-slate-200 transition-colors cursor-pointer"
                                        >
                                          <Lock size={14} />
                                        </button>
                                      )}
                                      {isSecretary && isClosed && lifecycle.isManuallyClosed && !lifecycle.isClassClosed && (
                                        <button
                                          type="button"
                                          onClick={() => setClosureConfirm({
                                            mode: 'reopen',
                                            assessment: a,
                                            registeredCount: lifecycle.registeredGradesCount,
                                            totalCount: lifecycle.totalStudentsCount
                                          })}
                                          title="Reabrir avaliação para edição e lançamento de notas"
                                          className="p-1.5 rounded-md text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 border border-transparent hover:border-indigo-200 transition-colors cursor-pointer"
                                        >
                                          <Unlock size={14} />
                                        </button>
                                      )}
                                      <button 
                                        type="button"
                                        disabled={isClosed}
                                        onClick={() => handleEdit(a)} 
                                        title={isClosed ? "Avaliação encerrada (reabra para editar)" : "Editar avaliação"}
                                        className={cn(
                                          SYS_BTN.editSoft,
                                          "p-1.5 rounded-md",
                                          isClosed && "opacity-35 cursor-not-allowed hover:bg-transparent hover:text-current"
                                        )}
                                      >
                                        <Edit3 size={14} />
                                      </button>
                                      {canDelete && (
                                        <button 
                                          type="button"
                                          disabled={isClosed}
                                          onClick={() => triggerDeleteConfirm(a.id)} 
                                          title={isClosed ? "Avaliações encerradas não podem ser excluídas" : "Excluir avaliação"}
                                          className={cn(
                                            SYS_BTN.delete,
                                            "p-1.5 rounded-md",
                                            isClosed && "opacity-35 cursor-not-allowed hover:bg-transparent hover:text-current"
                                          )}
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  
                                  {/* Title + optional description */}
                                  <div>
                                    <h3 className={cn(
                                      "text-sm font-bold leading-snug line-clamp-1",
                                      isClosed ? "text-slate-600" : "text-slate-900"
                                    )}>
                                      {a.title}
                                    </h3>
                                    {a.description && (
                                      <p className={cn(
                                        "text-xs mt-1 line-clamp-2 leading-relaxed",
                                        isClosed ? "text-slate-400" : "text-slate-500"
                                      )}>
                                        {a.description}
                                      </p>
                                    )}
                                  </div>

                                  {/* Unboxed clean metadata */}
                                  <div className={cn(
                                    "pt-2.5 border-t space-y-1 text-xs",
                                    isClosed ? "border-slate-200/70 text-slate-400" : "border-slate-100 text-slate-600"
                                  )}>
                                    <p className={cn("font-medium truncate", isClosed ? "text-slate-500" : "text-slate-700")}>
                                      {entry.className}
                                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                                      <span className={cn("font-normal", isClosed ? "text-slate-400" : "text-slate-500")}>
                                        {entry.subjectDisplayName}
                                      </span>
                                    </p>
                                    <p className={cn("text-[11px] truncate", isClosed ? "text-slate-400" : "text-slate-500")}>
                                      {entry.teacherName}
                                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                                      <span className="tabular-nums">{formatDateBR(a.date)}</span>
                                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                                      <span className={cn("font-semibold tabular-nums", isClosed ? "text-slate-500" : "text-slate-700")}>
                                        Peso {a.weight}
                                      </span>
                                    </p>
                                    {isPending && (
                                      <p className="text-[11px] font-medium text-amber-700 tabular-nums pt-0.5">
                                        {formatElapsedDaysLabel(lifecycle.daysElapsed)}
                                      </p>
                                    )}
                                    {isClosed && lifecycle.closedAt && (
                                      <p className="text-[11px] text-slate-400 tabular-nums pt-0.5 truncate">
                                        Encerrada em {formatDateBR(lifecycle.closedAt)}
                                        {lifecycle.closedBy ? ` · ${lifecycle.closedBy}` : ''}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                {/* Footer: completion bar & direct action */}
                                <div className={cn(
                                  "px-5 py-3.5 border-t space-y-2.5",
                                  isClosed ? "bg-slate-100/70 border-slate-200/70" : "bg-slate-50/60 border-slate-100"
                                )}>
                                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                                    <span className={isClosed ? "text-slate-400" : "text-slate-500"}>Notas lançadas</span>
                                    <span className={cn("font-semibold", progressTextClass)}>
                                      {isComplete 
                                        ? 'Completo (100%)' 
                                        : `${lifecycle.registeredGradesCount}/${lifecycle.totalStudentsCount} (${lifecycle.launchPercentage}%)`
                                      }
                                    </span>
                                  </div>

                                  <div className="w-full bg-slate-200/80 rounded-full h-1.5 overflow-hidden">
                                    <motion.div 
                                      initial={{ width: 0 }}
                                      animate={{ width: `${lifecycle.launchPercentage}%` }}
                                      transition={{ duration: 0.4, ease: 'easeOut' }}
                                      className={cn("h-full rounded-full", progressBarClass)}
                                    />
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setPrintSheetModal({ open: true, assessment: a })}
                                      title="Gerar impresso ou PDF para apontamento de notas desta avaliação"
                                      className={cn(SYS_BTN.doc, "h-9 px-3.5 text-xs font-semibold shrink-0")}
                                    >
                                      <Printer size={14} />
                                      Impresso
                                    </button>
                                    {isClosed ? (
                                      <button
                                        type="button"
                                        onClick={() => handleGoToGrades(a, true)}
                                        title="Consultar notas desta avaliação encerrada (somente leitura)"
                                        className="flex-1 h-9 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                      >
                                        <Eye size={14} />
                                        Consultar
                                      </button>
                                    ) : (
                                      <button 
                                        type="button"
                                        onClick={() => handleGoToGrades(a, false)}
                                        title={isComplete ? "Abrir diário para revisar notas" : "Abrir diário para lançar notas"}
                                        className={isComplete
                                          ? cn(SYS_BTN.doc, "flex-1 h-9 px-3.5 text-xs font-semibold")
                                          : cn(SYS_BTN.save, "flex-1 h-9 px-3.5 text-xs font-semibold")
                                        }
                                      >
                                        {isComplete ? 'Revisar Notas' : 'Lançar Notas'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </motion.div>
                            );
                          })}
                        </AnimatePresence>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          ) : yearAssessments.length > 0 ? (
            <div className="py-14 text-center bg-white rounded-xl border border-dashed border-slate-200 max-w-md mx-auto flex flex-col items-center justify-center p-6 space-y-3">
              <p className="text-sm font-medium text-slate-600">
                Nenhuma avaliação encontrada com os filtros atuais em <span className="font-semibold text-slate-800 tabular-nums">{selectedYear}</span>.
              </p>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  handleClearFilters();
                }}
                className={cn(SYS_BTN.doc, "h-9 px-4 text-xs font-semibold")}
              >
                Ver todas as avaliações
              </button>
            </div>
          ) : (
            <div className="py-16 text-center bg-white rounded-xl border border-dashed border-slate-200 max-w-md mx-auto flex flex-col items-center justify-center p-6 space-y-3">
              <p className="text-sm font-medium text-slate-600">
                Nenhuma avaliação registrada em <span className="font-semibold text-slate-800 tabular-nums">{selectedYear}</span>.
              </p>
              <button 
                type="button"
                onClick={handleOpenNewForm}
                title="Cadastrar uma nova atividade avaliativa"
                className={cn(SYS_BTN.new, "h-9 px-4 text-xs font-semibold")}
              >
                Nova Avaliação
              </button>
            </div>
          )}
        </>
      )}

      {/* Inline Form Container for Register / Edit Tab */}
      <AnimatePresence mode="wait">
        {activeTab === 'register' && (
          <motion.div 
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-2"
          >
            {/* Form Section */}
            <div className="bg-white rounded-xl overflow-hidden shadow-xs border border-slate-200 col-span-1 lg:col-span-7">
              {/* Clean Form Header */}
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-800">
                  {editingId ? 'Editar Avaliação' : 'Nova Avaliação'}
                </h2>
                <button 
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setFormData(getEmptyFormData());
                    setActiveTab('consult');
                  }}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md transition-colors cursor-pointer"
                  title="Voltar para Consulta"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSave} className="p-6 space-y-4 text-left">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Class Field */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700 pl-0.5 font-bold">Turma *</label>
                    <select 
                      required
                      value={formData.class_id || ''}
                      onChange={e => setFormData({...formData, class_id: e.target.value, subject_id: '', period: ''})}
                      title="Selecionar a turma para esta avaliação"
                      className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-sm text-slate-700 font-medium focus:ring-2 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all outline-none"
                    >
                      <option value="">Selecione a turma...</option>
                      {availableClasses.map((c, idx) => <option key={`ass-mdl-cls-${c.id || idx}-${idx}`} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>

                  {/* Subject Field */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700 pl-0.5 font-bold">Disciplina *</label>
                    <select 
                      required
                      value={formData.subject_id || ''}
                      disabled={!formData.class_id}
                      onChange={e => {
                        const newSubId = e.target.value;
                        const selClass = classes.find(c => c.id === formData.class_id);
                        const selSub = subjects.find(s => s.id === newSubId);
                        const periods = getAvailablePeriodsForSubject(selSub, selClass);
                        setFormData({
                          ...formData, 
                          subject_id: newSubId,
                          period: formData.period && periods.some(p => p.name === formData.period) ? formData.period : ''
                        });
                      }}
                      title="Selecionar a disciplina vinculada à avaliação"
                      className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-sm text-slate-700 font-medium focus:ring-2 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <option value="">Selecione...</option>
                      {availableSubjectsForForm.map((s, idx) => {
                        const selectedClass = classes.find(c => c.id === formData.class_id);
                        return (
                          <option key={`ass-mdl-sub-${s.id || idx}-${idx}`} value={s.id}>
                            {formatSubjectDisplayName(s, selectedClass)}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {/* Period Field */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700 pl-0.5">Período / Avaliação *</label>
                    <select 
                      required
                      value={formData.period || ''}
                      onChange={e => setFormData({...formData, period: e.target.value})}
                      title="Selecionar a etapa ou avaliação correspondente"
                      className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-sm text-slate-700 font-medium focus:ring-2 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all outline-none"
                    >
                      <option value="">Selecione...</option>
                      {(() => {
                        const formClass = classes.find(c => c.id === formData.class_id);
                        const formSub = subjects.find(s => s.id === formData.subject_id);
                        const available = getAvailablePeriodsForSubject(formSub, formClass);
                        if (available.length > 0) {
                          return available.map((p) => (
                            <option key={p.id} value={p.name}>{p.name}</option>
                          ));
                        }
                        return (
                          <>
                            <option value="1ª Avaliação">1ª Avaliação</option>
                            <option value="2ª Avaliação">2ª Avaliação</option>
                            <option value="3ª Avaliação">3ª Avaliação</option>
                            <option value="4ª Avaliação">4ª Avaliação</option>
                          </>
                        );
                      })()}
                    </select>
                  </div>

                  {/* Date Picker */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-700 pl-0.5">Data da Realização *</label>
                      {formData.date && !isValidDateString(formData.date) && (
                        <span className="text-[10px] font-bold text-rose-600">Data inválida (1900–2100)</span>
                      )}
                    </div>
                    <input 
                      type="date"
                      required
                      min={DATE_INPUT_MIN}
                      max={DATE_INPUT_MAX}
                      value={formData.date || ''}
                      onChange={e => setFormData({...formData, date: sanitizeDateInput(e.target.value, formData.date)})}
                      title="Data prevista ou realizada da avaliação"
                      className={cn(
                        "w-full px-3 py-2 border rounded-lg text-sm text-slate-700 font-medium focus:ring-2 transition-all outline-none",
                        formData.date && !isValidDateString(formData.date)
                          ? "bg-rose-50/40 border-rose-500 focus:ring-rose-500/10 focus:border-rose-600"
                          : "bg-slate-50 focus:bg-white border-slate-200 focus:ring-indigo-500/10 focus:border-indigo-500"
                      )}
                    />
                  </div>

                  {/* Weight Field */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700 pl-0.5">Valor Máximo (Peso) *</label>
                    <input 
                      type="number"
                      step="0.1"
                      min="0.1"
                      required
                      value={formData.weight ?? ''}
                      onChange={e => setFormData({...formData, weight: e.target.value === '' ? undefined : parseFloat(e.target.value)})}
                      placeholder="Ex: 10"
                      title="Nota máxima ou peso atribuído à avaliação"
                      className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-sm text-slate-700 font-bold focus:ring-2 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all outline-none"
                    />
                  </div>

                  {/* Description Field */}
                  <div className="col-span-1 md:col-span-2 space-y-1">
                    <label className="text-xs font-bold text-slate-700 pl-0.5">Descrição / Conteúdo Programático</label>
                    <textarea 
                      value={formData.description || ''}
                      onChange={e => setFormData({...formData, description: e.target.value})}
                      placeholder="Ex: Trabalho individual sobre Doutrina Social da Igreja Capítulos 1 e 2"
                      title="Descrição detalhada ou conteúdo programático cobrado na avaliação"
                      rows={3}
                      className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-sm text-slate-700 font-medium focus:ring-2 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all outline-none resize-none"
                    />
                  </div>

                  {/* Title field (last option) */}
                  <div className="col-span-1 md:col-span-2 space-y-1">
                    <label className="text-xs font-bold text-slate-700 pl-0.5">Título da Avaliação *</label>
                    <input 
                      type="text"
                      required
                      value={formData.title || ''}
                      onChange={e => setFormData({...formData, title: e.target.value})}
                      placeholder="Ex: Prova Escrita, Seminário, Redação de Exercícios"
                      title="Título identificador da atividade avaliativa"
                      className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-sm text-slate-700 font-semibold focus:ring-2 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all outline-none"
                    />
                  </div>
                </div>

                {/* Form Buttons */}
                <div className="flex gap-3 pt-4 border-t border-slate-100">
                  <button 
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setFormData(getEmptyFormData());
                      setActiveTab('consult');
                    }}
                    title="Cancelar e retornar à consulta de avaliações"
                    className={cn(SYS_BTN.cancel, "flex-1 h-10 px-4 text-xs font-semibold")}
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit"
                    disabled={saving}
                    title={editingId ? "Salvar alterações nesta avaliação" : "Cadastrar nova avaliação e gerar pauta"}
                    className={cn(SYS_BTN.save, "flex-1 h-10 px-4 text-xs font-semibold")}
                  >
                    {saving && <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin shrink-0" />}
                    {editingId ? 'Salvar Alterações' : 'Criar Avaliação'}
                  </button>
                </div>
              </form>
            </div>

            {/* Clean Preview Section */}
            <div className="col-span-1 lg:col-span-5 space-y-2.5 lg:sticky lg:top-6">
              <p className="text-xs font-medium text-slate-400 pl-1">Prévia do registro</p>

              <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl overflow-hidden text-left">
                <div className="p-5 space-y-3">
                  <span className={`inline-block text-xs font-semibold ${getPeriodTextClass(formData.period || '')}`}>
                    {formData.period || 'Período'}
                  </span>
                  
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 leading-snug truncate">
                      {formData.title || 'Título da Avaliação'}
                    </h3>
                    {formData.description && (
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                        {formData.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 space-y-1 text-xs text-slate-600">
                    <p className="font-medium text-slate-700 truncate">
                      {formData.class_id ? getClassName(formData.class_id) : 'Turma não selecionada'}
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                      <span className="text-slate-500 font-normal">
                        {formData.subject_id ? getSubjectName(formData.subject_id, formData.class_id) : 'Disciplina'}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {formatDateBR(formData.date)}
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                      <span className="font-semibold text-slate-700">
                        {formData.weight ? `Peso ${formData.weight}` : 'Peso ---'}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="px-5 py-3.5 bg-slate-50/60 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-slate-400">Notas lançadas</span>
                    <span className="text-slate-400 font-semibold">0/0 (0%)</span>
                  </div>
                  <div className="w-full bg-slate-200/80 rounded-full h-1.5 overflow-hidden">
                    <div className="h-full rounded-full bg-slate-300 w-0" />
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CUSTOM DIALOG: Deletion Confirmation */}
      <AnimatePresence>
        {deleteConfirmId && canDelete && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-[200] flex items-center justify-center p-4">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white w-full max-w-md rounded-xl p-6 shadow-xl border border-slate-200 text-center space-y-4"
            >
              <div className="w-14 h-14 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto border border-red-100">
                <Trash2 size={24} />
              </div>

              <div className="space-y-2">
                <h3 className="text-lg font-bold text-slate-800">Deseja realmente excluir esta avaliação?</h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Atenção: Ao excluir esta avaliação, <span className="text-red-600 font-bold">todas as notas já lançadas para os alunos nesta atividade</span> no diário também serão permanentemente removidas!
                </p>
                {deleteTargetEntry && deleteTargetEntry.lifecycle.registeredGradesCount > 0 && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-left leading-relaxed">
                    Existem <strong className="tabular-nums">{deleteTargetEntry.lifecycle.registeredGradesCount}</strong> nota(s) lançada(s) nesta avaliação. Se desejar apenas retirá-la de uso sem perder o histórico, prefira a opção <strong>Encerrar</strong>.
                  </p>
                )}
              </div>

              <div className="flex gap-3 pt-2">
                <button 
                  type="button"
                  onClick={() => setDeleteConfirmId(null)}
                  title="Cancelar e manter avaliação cadastrada"
                  className={cn(SYS_BTN.cancel, "flex-1 h-9 px-4 text-xs font-semibold")}
                >
                  Cancelar, Manter
                </button>
                <button 
                  type="button"
                  onClick={handleDelete}
                  title="Confirmar exclusão definitiva da avaliação e suas notas"
                  className={cn(SYS_BTN.deleteConfirm, "flex-1 h-9 px-4 text-xs font-semibold")}
                >
                  Sim, Excluir Tudo
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CUSTOM DIALOG: Encerrar / Reabrir Avaliação */}
      <AnimatePresence>
        {closureConfirm && isSecretary && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-[200] flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white w-full max-w-md rounded-xl p-6 shadow-xl border border-slate-200 text-center space-y-4"
            >
              <div className={cn(
                "w-12 h-12 rounded-full flex items-center justify-center mx-auto border",
                closureConfirm.mode === 'close'
                  ? "bg-slate-100 text-slate-700 border-slate-200"
                  : "bg-indigo-50 text-indigo-700 border-indigo-100"
              )}>
                {closureConfirm.mode === 'close' ? <Lock size={22} /> : <Unlock size={22} />}
              </div>

              <div className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">
                  {closureConfirm.mode === 'close' ? 'Encerrar esta avaliação?' : 'Reabrir esta avaliação?'}
                </h3>
                <p className="text-xs font-semibold text-slate-700 truncate">
                  {closureConfirm.assessment.title}
                </p>
                {closureConfirm.mode === 'close' ? (
                  <>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Ao encerrar, a avaliação passa para histórico em modo somente leitura: edição, lançamento de notas e exclusão ficam bloqueados, mas a consulta e o impresso continuam disponíveis.
                    </p>
                    {closureConfirm.totalCount > 0 && closureConfirm.registeredCount < closureConfirm.totalCount && (
                      <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-left leading-relaxed tabular-nums">
                        Atenção: apenas <strong>{closureConfirm.registeredCount}/{closureConfirm.totalCount}</strong> notas foram lançadas até o momento. Você poderá reabri-la posteriormente, se necessário.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Ao reabrir, a avaliação volta a ficar ativa para edição, lançamento ou correção de notas.
                  </p>
                )}
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  disabled={updatingClosure}
                  onClick={() => setClosureConfirm(null)}
                  className={cn(SYS_BTN.cancel, "flex-1 h-9 px-4 text-xs font-semibold")}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={updatingClosure}
                  onClick={handleConfirmClosure}
                  className={closureConfirm.mode === 'close'
                    ? "flex-1 h-9 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    : cn(SYS_BTN.save, "flex-1 h-9 px-4 text-xs font-semibold")
                  }
                >
                  {updatingClosure && <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                  {closureConfirm.mode === 'close' ? 'Confirmar Encerramento' : 'Confirmar Reabertura'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Printable Grade Recording Sheet Modal */}
      <AssessmentGradeSheetModal
        isOpen={printSheetModal.open}
        onClose={() => setPrintSheetModal({ open: false, assessment: null })}
        initialAssessment={printSheetModal.assessment}
        selectedYear={selectedYear}
        assessments={scopedAssessments}
        classes={availableClasses}
        subjects={subjects}
        teachers={teachers}
        students={students}
        enrollments={enrollments}
        grades={grades}
        institution={institution}
        academicParams={academicParams}
        units={units}
        teacherScope={teacherScope}
      />
    </div>
  );
};
