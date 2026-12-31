import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  GraduationCap, 
  Plus, 
  Search, 
  Edit2, 
  Trash2, 
  Save, 
  X, 
  CheckCircle2, 
  AlertCircle, 
  Users, 
  Clock, 
  Calendar,
  Layers,
  RotateCcw,
  LayoutGrid,
  List as ListIcon,
  CheckCircle,
  Archive,
  PowerOff,
  Power,
  ExternalLink,
  BookOpen,
  Printer,
  ArrowUpDown,
  SortAsc,
  Download,
  Filter,
  Building2,
  ShieldAlert,
  ShieldCheck,
  Lock
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { StandardReportHeader, StandardReportFooter } from '../components/print/StandardPrintLayout';
import { Course, Class, Student, Enrollment, InstitutionSettings } from '../types';
import { fetchAll, saveData, deleteData, getInstitutionSettings } from '../lib/database';
import { academicSecurityService, CourseSafetyCheckResult } from '../services/academicSecurityService';
import { useAuth } from '../contexts/AuthContext';
import { useUnits } from '../contexts/UnitContext';
import { isItemInUnit, getItemUnitId, getUnitName } from '../lib/unitService';
import { UnitConflictBanner } from '../components/UnitConflictBanner';
import { cn, detectCourseFromClass, matchesStudentSearch, matchesSearchText, calculateStudentSearchRank, getTodayLocalYYYYMMDD, normalizeSubject } from '../lib/utils';
import { SYS_BTN } from '../lib/buttonStyles';
import { CourseDetailModal } from '../components/courses/CourseDetailModal';

const WEEK_DAYS = [
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
  'Domingo'
];

export function Courses() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAdmin, isSecretary, isDirector, canDelete } = useAuth();
  const canEdit = isAdmin || isDirector || isSecretary;
  const { activeUnits, hasMultipleUnits, selectedUnitId: globalUnitId, isRestricted, canSwitchUnit } = useUnits();

  const [courses, setCourses] = useState<Course[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<Array<{ id: string; name: string }>>([]);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [attendances, setAttendances] = useState<any[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);
  const [institution, setInstitution] = useState<InstitutionSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todos' | 'Ativo' | 'Inativo'>('Todos');
  const [selectedUnitFilter, setSelectedUnitFilter] = useState<string>('Todos');
  const [detailModalState, setDetailModalState] = useState<{ course: Course; tab?: 'summary' | 'classes' | 'subjects' | 'students' } | null>(null);
  const [viewingStudentsCourse, setViewingStudentsCourse] = useState<Course | null>(null);
  const [studentSearchTerm, setStudentSearchTerm] = useState('');
  const [studentSortMode, setStudentSortMode] = useState<'class' | 'name' | 'registration'>('class');
  const [studentClassFilter, setStudentClassFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>(() => {
    try {
      const saved = localStorage.getItem('courses_view_mode');
      if (saved === 'grid' || saved === 'table') return saved;
    } catch (e) {}
    return 'table'; // Padrão: listagem
  });

  const handleSetViewMode = (mode: 'grid' | 'table') => {
    setViewMode(mode);
    try {
      localStorage.setItem('courses_view_mode', mode);
    } catch (e) {}
  };

  // Form State
  const [showModal, setShowModal] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [formData, setFormData] = useState<Partial<Course>>({
    code: '',
    name: '',
    description: '',
    duration_total: '',
    meetings_per_week: 0,
    meeting_days: [],
    status: 'Ativo',
    unit_id: globalUnitId && globalUnitId !== 'all' ? globalUnitId : 'all'
  });

  const [isSaving, setIsSaving] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [courseSecurityModal, setCourseSecurityModal] = useState<{ course: Course; safety: CourseSafetyCheckResult } | null>(null);
  const [isProcessingSecurityAction, setIsProcessingSecurityAction] = useState(false);

  const prevUnitIdRef = React.useRef<string>(globalUnitId);

  useEffect(() => {
    if (prevUnitIdRef.current === globalUnitId) return;
    prevUnitIdRef.current = globalUnitId;
    if (!globalUnitId || globalUnitId === 'all') return;

    if (showModal && editingCourse) {
      const courseUnit = getItemUnitId(editingCourse) || 'all';
      const isShared = courseUnit === 'all' || courseUnit === 'todas';
      if (!isShared && !isItemInUnit(courseUnit, globalUnitId, activeUnits)) {
        setShowModal(false);
        setEditingCourse(null);
      }
    } else if (showModal && !editingCourse) {
      setFormData(prev => ({ ...prev, unit_id: globalUnitId }));
    }
  }, [globalUnitId, showModal, editingCourse, activeUnits]);

  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(
      () => setNotification(null),
      notification.type === 'error' ? 5000 : 4000
    );
    return () => clearTimeout(timer);
  }, [notification]);

  const showNotification = useCallback((type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        coursesData,
        classesData,
        studentsData,
        enrollmentsData,
        instData,
        subjectsData,
        teachersData,
        assessmentsData,
        attendancesData,
        calendarEventsData
      ] = await Promise.all([
        fetchAll('courses'),
        fetchAll('classes'),
        fetchAll('students'),
        fetchAll('enrollments').catch(() => []),
        getInstitutionSettings().catch(() => null),
        fetchAll('subjects', '*', 'name', true).catch(() => []),
        fetchAll('teachers', 'id, name', 'name', true).catch(() => []),
        fetchAll('assessments').catch(() => []),
        fetchAll('attendances').catch(() => []),
        fetchAll('calendar_events').catch(() => [])
      ]);

      setCourses(coursesData || []);
      setClasses(classesData || []);
      setStudents(studentsData || []);
      setEnrollments(enrollmentsData || []);
      setInstitution(instData || null);
      setSubjects((subjectsData || []).map((s: any) => normalizeSubject(s)));
      setTeachers(teachersData || []);
      setAssessments(assessmentsData || []);
      setAttendances(attendancesData || []);
      setCalendarEvents(calendarEventsData || []);
    } catch (err: any) {
      console.error('Erro ao carregar cursos:', err);
      showNotification('error', 'Erro ao carregar catálogo de cursos.');
    } finally {
      setLoading(false);
    }
  }, [showNotification]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Scoped classes and students strictly matching user's selected unit
  const scopedClasses = useMemo(() => {
    if (!globalUnitId || globalUnitId === 'all') return classes;
    return classes.filter(c => isItemInUnit(getItemUnitId(c), globalUnitId, activeUnits));
  }, [classes, globalUnitId, activeUnits]);

  const scopedStudents = useMemo(() => {
    if (!globalUnitId || globalUnitId === 'all') return students;
    return students.filter(s => isItemInUnit(getItemUnitId(s), globalUnitId, activeUnits));
  }, [students, globalUnitId, activeUnits]);

  // Check if a course belongs to or is offered in the active unit
  const isCourseInActiveUnit = useCallback((c: Course) => {
    const courseUnitId = getItemUnitId(c);
    // Cursos globais institucionais pertencem a todas as unidades
    if (courseUnitId === 'all' || courseUnitId === 'todas' || courseUnitId === 'global') {
      return true;
    }
    if (!globalUnitId || globalUnitId === 'all') {
      return true;
    }
    // Se possui unit_id específico e bate com a unidade ativa
    if (courseUnitId && isItemInUnit(courseUnitId, globalUnitId, activeUnits)) {
      return true;
    }
    // Se o curso possui turmas cadastradas nesta unidade ativa
    const hasClassesInActiveUnit = scopedClasses.some(cls => {
      const detected = detectCourseFromClass(cls, courses);
      return (
        (cls.course && cls.course.trim().toLowerCase() === c.name.trim().toLowerCase()) ||
        detected.toLowerCase() === c.name.toLowerCase()
      );
    });
    if (hasClassesInActiveUnit) {
      return true;
    }
    // Cursos legados sem unit_id pertencem à matriz por padrão
    if (!courseUnitId) {
      return isItemInUnit('matriz', globalUnitId, activeUnits);
    }
    return false;
  }, [globalUnitId, activeUnits, scopedClasses, courses]);

  // Reabre a lista de alunos do curso ao retornar da ficha do aluno (respeitando unidade ativa)
  useEffect(() => {
    const courseId = (location.state as any)?.courseId;
    if (courseId && courses.length > 0) {
      const c = courses.find(item => item.id === courseId);
      if (c && isCourseInActiveUnit(c)) {
        setDetailModalState({ course: c, tab: 'summary' });
      } else if (c) {
        showNotification('error', 'Acesso restrito: este curso pertence a outro polo/unidade.');
      }
      window.history.replaceState({}, document.title);
    }
  }, [location.state, courses, isCourseInActiveUnit, showNotification]);

  // Check if the current user has permission to edit or delete this specific course
  const canManipulateCourse = useCallback((c: Course) => {
    if (!canEdit) return false;
    // Administrador ou usuário com permissão de alternar polos pode gerenciar qualquer curso
    if (canSwitchUnit) return true;

    // Usuário restrito ao polo logado:
    const courseUnitId = getItemUnitId(c);
    // Cursos globais ou da Matriz não podem ser alterados por usuários restritos a polos filiais
    if (!courseUnitId || courseUnitId === 'all' || courseUnitId === 'matriz') {
      return globalUnitId === 'matriz';
    }
    // Só pode gerenciar se o curso for especificamente do seu polo
    return isItemInUnit(courseUnitId, globalUnitId, activeUnits);
  }, [canEdit, canSwitchUnit, globalUnitId, activeUnits]);

  // Statistics calculation - Scoped to the active unit
  const { courseStats, courseStudentsMap, totalActiveInCourses, unassignedActiveStudents } = useMemo(() => {
    const map = new Map<string, { classesCount: number; activeStudentsCount: number; totalStudentsCount: number }>();
    const studentsMap = new Map<string, Array<{
      student: Student;
      linkType: 'primary' | 'parallel' | 'direct';
      className: string;
      allClassNames: string[];
    }>>();

    courses.forEach(c => {
      map.set(c.id, { classesCount: 0, activeStudentsCount: 0, totalStudentsCount: 0 });
      studentsMap.set(c.id, []);
    });

    const validClassIds = new Set(scopedClasses.map(c => c.id));
    const classesMap = new Map<string, Class>(scopedClasses.map(c => [c.id, c]));

    // Match classes with courses
    const classToCourseMap = new Map<string, string>(); // classId -> courseId

    scopedClasses.forEach(cls => {
      const detectedName = detectCourseFromClass(cls, courses);
      const matchedCourse = courses.find(c => 
        c.name.trim().toLowerCase() === detectedName.trim().toLowerCase() ||
        (c.code && c.code.trim().toLowerCase() === (cls.code || '').trim().toLowerCase()) ||
        c.name.toLowerCase().includes(detectedName.toLowerCase()) ||
        detectedName.toLowerCase().includes(c.name.toLowerCase())
      );

      if (matchedCourse) {
        classToCourseMap.set(cls.id, matchedCourse.id);
        const stats = map.get(matchedCourse.id);
        if (stats) {
          stats.classesCount += 1;
        }
      }
    });

    let assignedActiveCount = 0;
    let unassignedActiveCount = 0;

    // Match students with courses (via direct class, enrolled classes, or fallback to student.course if unallocated)
    scopedStudents.forEach(st => {
      const studentClassNames: string[] = [];
      const studentActiveClassObjects: Class[] = [];
      const seenClassIds = new Set<string>();

      // 1. Check primary class
      if (st.class_id && validClassIds.has(st.class_id)) {
        const cls = classesMap.get(st.class_id);
        if (cls) {
          studentActiveClassObjects.push(cls);
          seenClassIds.add(cls.id);
          studentClassNames.push(cls.name);
        }
      }

      // 2. Check enrolled classes
      const studentEnrs = enrollments.filter(e => e.student_id === st.id && (e.status || 'Ativo') === 'Ativo');
      studentEnrs.forEach(enr => {
        if (enr.class_id && validClassIds.has(enr.class_id) && !seenClassIds.has(enr.class_id)) {
          const enrClass = classesMap.get(enr.class_id);
          if (enrClass) {
            studentActiveClassObjects.push(enrClass);
            seenClassIds.add(enrClass.id);
            if (!studentClassNames.includes(enrClass.name)) {
              studentClassNames.push(enrClass.name);
            }
          }
        }
      });

      // Map active classes of this student to courses
      const classCoursePairs: Array<{ classObj: Class; courseId: string; isPrimaryClass: boolean }> = [];
      const distinctCourseIdsForStudent = new Set<string>();

      studentActiveClassObjects.forEach(cls => {
        let cid = classToCourseMap.get(cls.id);
        if (!cid) {
          const detected = detectCourseFromClass(cls, courses);
          const match = courses.find(c => 
            c.name.trim().toLowerCase() === detected.trim().toLowerCase() ||
            (c.code && c.code.trim().toLowerCase() === (cls.code || '').trim().toLowerCase())
          );
          if (match) cid = match.id;
        }
        if (cid) {
          classCoursePairs.push({
            classObj: cls,
            courseId: cid,
            isPrimaryClass: st.class_id ? cls.id === st.class_id : false
          });
          distinctCourseIdsForStudent.add(cid);
        }
      });

      const matchedCourseEntries = new Map<string, { linkType: 'primary' | 'parallel' | 'direct'; className: string }>();

      if (classCoursePairs.length > 0) {
        distinctCourseIdsForStudent.forEach(courseId => {
          const pairsForThisCourse = classCoursePairs.filter(p => p.courseId === courseId);
          const primaryPair = pairsForThisCourse.find(p => p.isPrimaryClass) || pairsForThisCourse[0];
          
          let linkType: 'primary' | 'parallel' | 'direct' = 'primary';
          if (distinctCourseIdsForStudent.size > 1) {
            // Student is enrolled in multiple DIFFERENT courses simultaneously
            if (pairsForThisCourse.some(p => p.isPrimaryClass)) {
              linkType = 'primary';
            } else {
              linkType = 'parallel';
            }
          } else {
            // Student is taking only 1 course formativo -> always primary/regular class
            linkType = 'primary';
          }

          matchedCourseEntries.set(courseId, {
            linkType,
            className: primaryPair.classObj.name
          });
        });
      } else if (st.course) {
        // Fallback to student.course text if student is unallocated
        const cleanCourse = st.course.trim().toLowerCase();
        const directMatch = courses.find(c => 
          c.name.trim().toLowerCase() === cleanCourse ||
          (c.code && c.code.trim().toLowerCase() === cleanCourse)
        );
        if (directMatch) {
          matchedCourseEntries.set(directMatch.id, { 
            linkType: 'direct', 
            className: st.course || 'Sem Turma (Vínculo por Cadastro)' 
          });
        }
      }

      if (matchedCourseEntries.size > 0) {
        matchedCourseEntries.forEach((info, cId) => {
          if (map.has(cId)) {
            const stats = map.get(cId)!;
            stats.totalStudentsCount += 1;
            if (st.status === 'Ativo') {
              stats.activeStudentsCount += 1;
            }
          }
          if (studentsMap.has(cId)) {
            studentsMap.get(cId)!.push({
              student: st,
              linkType: info.linkType,
              className: info.className,
              allClassNames: studentClassNames
            });
          }
        });
        if (st.status === 'Ativo') {
          assignedActiveCount += 1;
        }
      } else {
        if (st.status === 'Ativo') {
          unassignedActiveCount += 1;
        }
      }
    });

    // Sort students alphabetically inside each course
    studentsMap.forEach((list) => {
      list.sort((a, b) => (a.student.name || '').localeCompare(b.student.name || ''));
    });

    return { 
      courseStats: map, 
      courseStudentsMap: studentsMap,
      totalActiveInCourses: assignedActiveCount, 
      unassignedActiveStudents: unassignedActiveCount 
    };
  }, [courses, scopedClasses, scopedStudents, enrollments]);

  // Filter and logically group active vs inactive, strictly adhering to unit scope
  const { activeCourses, inactiveCourses, coursesInActiveUnitCount } = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    
    const filtered = courses.filter(c => {
      const matchesSearch = 
        (c.name || '').toLowerCase().includes(term) ||
        (c.code || '').toLowerCase().includes(term) ||
        (c.description || '').toLowerCase().includes(term);

      const courseStatus = c.status || 'Ativo';
      const matchesStatus = statusFilter === 'Todos' || courseStatus.toLowerCase() === statusFilter.toLowerCase();

      const matchesUnit = (() => {
        if (globalUnitId && globalUnitId !== 'all') {
          return isCourseInActiveUnit(c);
        }
        if (selectedUnitFilter !== 'Todos') {
          const cUnit = getItemUnitId(c);
          if (cUnit === 'all') return true;
          return isItemInUnit(cUnit, selectedUnitFilter, activeUnits);
        }
        return true;
      })();

      return matchesSearch && matchesStatus && matchesUnit;
    });

    const inUnitCount = courses.filter(c => isCourseInActiveUnit(c)).length;

    return {
      activeCourses: filtered.filter(c => !c.status || c.status === 'Ativo' || String(c.status).toLowerCase() === 'ativo'),
      inactiveCourses: filtered.filter(c => c.status === 'Inativo' || String(c.status).toLowerCase() === 'inativo'),
      coursesInActiveUnitCount: inUnitCount
    };
  }, [courses, searchTerm, statusFilter, globalUnitId, selectedUnitFilter, isCourseInActiveUnit, activeUnits]);

  const totalFiltered = activeCourses.length + inactiveCourses.length;

  const currentCourseClasses = useMemo(() => {
    if (!viewingStudentsCourse) return [];
    const list = courseStudentsMap.get(viewingStudentsCourse.id) || [];
    const classNamesSet = new Set<string>();
    list.forEach(item => {
      if (item.className) classNamesSet.add(item.className);
    });
    return Array.from(classNamesSet).sort((a, b) => a.localeCompare(b));
  }, [viewingStudentsCourse, courseStudentsMap]);

  const handleExportCSV = (course: Course) => {
    const list = courseStudentsMap.get(course.id) || [];
    if (list.length === 0) {
      showNotification('error', 'Nenhum aluno encontrado para exportar.');
      return;
    }

    const headers = ['#', 'Nome do Aluno', 'Matrícula (RA)', 'Turma', 'Tipo de Vínculo', 'Situação'];
    const rows = list.map((item, idx) => [
      (idx + 1).toString(),
      `"${(item.student.name || '').replace(/"/g, '""')}"`,
      `"${item.student.registration_number || ''}"`,
      `"${(item.className || '').replace(/"/g, '""')}"`,
      `"${item.linkType === 'parallel' ? 'Matrícula em Paralelo' : item.linkType === 'direct' ? 'Vínculo por Cadastro' : 'Turma Principal'}"`,
      `"${item.student.status || 'Ativo'}"`
    ]);

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(r => r.join(';'))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Alunos_${(course.code || course.name || 'Curso').replace(/[^a-zA-Z0-9]/g, '_')}_${getTodayLocalYYYYMMDD()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showNotification('success', `Relação de ${list.length} alunos exportada com sucesso!`);
  };

  const handlePrintRoster = () => {
    try {
      window.print();
    } catch (e) {
      console.error('Print failed:', e);
    }
  };

  const handleOpenCreate = () => {
    setEditingCourse(null);
    setFormData({
      code: '',
      name: '',
      description: '',
      duration_total: '',
      meetings_per_week: 0,
      meeting_days: [],
      status: 'Ativo',
      unit_id: globalUnitId && globalUnitId !== 'all' ? globalUnitId : (activeUnits[0]?.id || 'matriz')
    });
    setShowModal(true);
  };

  const handleOpenEdit = (course: Course) => {
    if (!canManipulateCourse(course)) {
      showNotification('error', 'Permissão negada: Este curso é institucional ou pertence a outra unidade e não pode ser editado neste polo.');
      return;
    }
    setEditingCourse(course);
    const isInactive = course.status === 'Inativo';
    
    // Extract numerical duration (1 to 4) if available
    let initialDuration = '';
    if (!isInactive) {
      if (course.duration_total && course.duration_total.trim() !== '' && course.duration_total.trim() !== '—') {
        const match = course.duration_total.match(/^[1-4]$/) || course.duration_total.match(/^([1-4])\s*ano/i);
        if (match) {
          initialDuration = match[1] || match[0];
        }
      } else if (course.duration_years && [1, 2, 3, 4].includes(course.duration_years)) {
        initialDuration = String(course.duration_years);
      }
    } else {
      // Inativo: only keep if explicitly defined as 1-4
      if (course.duration_total && course.duration_total.trim() !== '' && course.duration_total.trim() !== '—') {
        const match = course.duration_total.match(/^[1-4]$/) || course.duration_total.match(/^([1-4])\s*ano/i);
        if (match) {
          initialDuration = match[1] || match[0];
        }
      }
    }

    const initialMeetings = course.meetings_per_week !== undefined
      ? course.meetings_per_week
      : (isInactive ? 0 : 0);

    const initialDays = course.meeting_days && course.meeting_days.length > 0
      ? [...course.meeting_days]
      : [];

    setFormData({
      code: course.code || '',
      name: course.name || '',
      description: course.description || '',
      duration_total: initialDuration,
      meetings_per_week: initialMeetings,
      meeting_days: initialDays,
      status: course.status || 'Ativo',
      unit_id: course.unit_id || (globalUnitId && globalUnitId !== 'all' ? globalUnitId : 'all')
    });
    setShowModal(true);
  };

  const handleToggleStatus = async (course: Course) => {
    if (!canManipulateCourse(course)) {
      showNotification('error', 'Permissão negada: Este curso pertence à Matriz ou a outro polo e não pode ter seu status alterado neste polo.');
      return;
    }
    const newStatus = course.status === 'Ativo' ? 'Inativo' : 'Ativo';
    try {
      const updatedPayload: Course = {
        ...course,
        status: newStatus,
        duration_total: newStatus === 'Inativo' ? '' : (course.duration_total || ''),
        duration_years: newStatus === 'Inativo' ? undefined : course.duration_years,
        meetings_per_week: newStatus === 'Inativo' ? 0 : (course.meetings_per_week || 0),
        meeting_days: newStatus === 'Inativo' ? [] : (course.meeting_days || []),
        unit_id: course.unit_id || (globalUnitId && globalUnitId !== 'all' ? globalUnitId : 'matriz'),
        updated_at: new Date().toISOString()
      };
      // Immediately reflect in state
      setCourses(prev => prev.map(c => c.id === course.id ? updatedPayload : c));
      await saveData('courses', course.id, updatedPayload);
      showNotification('success', `Curso alterado para "${newStatus}" com sucesso.`);
      await loadData();
    } catch (err: any) {
      console.error('Erro ao alterar status:', err);
      showNotification('error', 'Falha ao alterar status do curso.');
    }
  };

  // Auto-generate code when typing name if creating new
  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    const updates: Partial<Course> = { name: val };
    
    if (!editingCourse && (!formData.code || formData.code.trim() === '')) {
      const STOP_WORDS = new Set(['de', 'da', 'do', 'dos', 'das', 'e', 'para', 'em']);
      const words = val.trim().split(/\s+/).filter(w => !STOP_WORDS.has(w.toLowerCase()));
      if (words.length >= 3) {
        updates.code = words.slice(0, 3).map(w => w[0]).join('').toUpperCase();
      } else if (words.length > 0 && words[0].length >= 3) {
        updates.code = words[0].slice(0, 3).toUpperCase();
      }
    }
    
    setFormData(prev => ({ ...prev, ...updates }));
  };

  const handleMeetingsCountChange = (count: number) => {
    const safeCount = Math.max(0, Math.min(7, count));
    if (safeCount === 0) {
      setFormData(prev => ({
        ...prev,
        meetings_per_week: 0,
        meeting_days: []
      }));
      return;
    }
    const currentDays = [...(formData.meeting_days || [])];
    const defaultSeq = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
    
    const newDays = currentDays.slice(0, safeCount);
    while (newDays.length < safeCount) {
      const nextUnused = defaultSeq.find(d => !newDays.includes(d)) || defaultSeq[newDays.length % defaultSeq.length];
      newDays.push(nextUnused);
    }

    setFormData(prev => ({
      ...prev,
      meetings_per_week: safeCount,
      meeting_days: newDays
    }));
  };

  const handleSlotDayChange = (slotIndex: number, dayValue: string) => {
    setFormData(prev => {
      const count = prev.meetings_per_week || 1;
      const currentDays = [...(prev.meeting_days || [])];
      while (currentDays.length < count) {
        currentDays.push('');
      }
      currentDays[slotIndex] = dayValue;
      return {
        ...prev,
        meeting_days: currentDays
      };
    });
  };

  const isDurationValid = (rawDuration?: string, isActive = true) => {
    const trimmed = (rawDuration || '').trim();
    if (!trimmed) {
      return !isActive; // Empty is valid only if course is inactive
    }
    return ['1', '2', '3', '4'].includes(trimmed);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name?.trim() || !formData.code?.trim()) {
      showNotification('error', 'Nome e Sigla / Código do curso são obrigatórios.');
      return;
    }

    if (editingCourse && !canManipulateCourse(editingCourse)) {
      showNotification('error', 'Permissão negada: Este curso pertence à Matriz ou a outra unidade e não pode ser modificado por este polo.');
      return;
    }

    const cleanCode = formData.code.trim().toUpperCase();
    const cleanName = formData.name.trim();
    const isActive = formData.status === 'Ativo';
    const rawDuration = (formData.duration_total || '').trim();

    // Validar Duração (deve ser número de 1 a 4)
    if (isActive) {
      if (!rawDuration) {
        showNotification('error', 'A duração é obrigatória para cursos ativos (informe um número de 1 a 4 anos).');
        return;
      }
      if (!['1', '2', '3', '4'].includes(rawDuration)) {
        showNotification('error', 'Duração inválida! Digite apenas um número de 1 a 4 (anos).');
        return;
      }
      const meetingsCount = Number(formData.meetings_per_week) || 0;
      if (meetingsCount <= 0) {
        showNotification('error', 'Informe a quantidade de encontros semanais para cursos ativos.');
        return;
      }
      const selectedDays = (formData.meeting_days || []).slice(0, meetingsCount);
      const hasEmptyDay = selectedDays.length < meetingsCount || selectedDays.some(d => !d || !d.trim());
      if (hasEmptyDay) {
        showNotification('error', 'Informe o dia da semana para todos os encontros do curso ativo.');
        return;
      }
    } else {
      // Inactive course: duration is optional, but if filled, must be 1 to 4
      if (rawDuration && !['1', '2', '3', '4'].includes(rawDuration)) {
        showNotification('error', 'Duração inválida! Digite apenas um número de 1 a 4 (anos) ou deixe em branco.');
        return;
      }
    }

    // Check code duplication
    const duplicate = courses.find(c => 
      c.code.toUpperCase() === cleanCode && 
      (!editingCourse || c.id !== editingCourse.id)
    );

    if (duplicate) {
      showNotification('error', `O código "${cleanCode}" já está sendo utilizado pelo curso "${duplicate.name}".`);
      return;
    }

    setIsSaving(true);
    try {
      const id = editingCourse?.id || `course-${cleanCode.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now().toString().slice(-4)}`;
      const meetingsCount = Number(formData.meetings_per_week) || 0;
      
      const durationNum = ['1', '2', '3', '4'].includes(rawDuration)
        ? parseInt(rawDuration, 10)
        : undefined;

      const formattedDuration = durationNum 
        ? `${durationNum} ${durationNum === 1 ? 'ano' : 'anos'}` 
        : '';

      const cleanMeetingDays = meetingsCount > 0 
        ? (formData.meeting_days || []).slice(0, meetingsCount).filter(Boolean)
        : [];
      
      if (editingCourse && !canManipulateCourse(editingCourse)) {
        showNotification('error', 'Permissão negada: Este curso pertence à Matriz ou a outra unidade e não pode ser alterado por este polo.');
        setIsSaving(false);
        return;
      }

      const targetUnitId = (!canSwitchUnit && isRestricted && globalUnitId && globalUnitId !== 'all')
        ? globalUnitId
        : (formData.unit_id || (globalUnitId && globalUnitId !== 'all' ? globalUnitId : 'all'));

      const payload: Course = {
        id,
        code: cleanCode,
        name: cleanName,
        description: formData.description?.trim() || '',
        duration_years: durationNum,
        duration_total: formattedDuration,
        meetings_per_week: meetingsCount,
        meeting_days: cleanMeetingDays,
        status: formData.status || 'Ativo',
        unit_id: targetUnitId,
        updated_at: new Date().toISOString(),
        created_at: editingCourse?.created_at || new Date().toISOString()
      };

      // Atualiza estado imediatamente para garantir atualização instantânea na tela de gestão
      setCourses(prev => {
        const idx = prev.findIndex(c => c.id === id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = payload;
          return updated;
        }
        return [payload, ...prev];
      });

      await saveData('courses', id, payload);
      showNotification('success', editingCourse ? 'Curso salvo com sucesso!' : 'Novo curso salvo com sucesso!');
      setShowModal(false);
      await loadData();
    } catch (err: any) {
      console.error('Erro ao salvar curso:', err);
      showNotification('error', 'Falha ao salvar curso: ' + (err.message || 'Erro desconhecido.'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleRequestDelete = (course: Course) => {
    if (!canDelete) {
      showNotification('error', 'Ação não permitida: O perfil de Assistente é vedado de excluir registros definitivamente. Utilize a opção de Inativar.');
      return;
    }
    if (!canManipulateCourse(course)) {
      showNotification('error', 'Permissão negada: Este curso pertence à Matriz ou a outra unidade e não pode ser excluído por este polo.');
      return;
    }

    const safety = academicSecurityService.evaluateCourseDeletionSafety(course, {
      courses,
      classes,
      students,
      enrollments
    });

    setCourseSecurityModal({ course, safety });
  };

  const handleInactivateFromModal = async (course: Course) => {
    setIsProcessingSecurityAction(true);
    try {
      await handleToggleStatus(course);
      setCourseSecurityModal(null);
      showNotification('success', `Curso "${course.name}" inativado com sucesso. O histórico acadêmico e as turmas foram preservados.`);
    } catch (err: any) {
      showNotification('error', 'Erro ao inativar curso: ' + (err.message || 'Erro desconhecido.'));
    } finally {
      setIsProcessingSecurityAction(false);
    }
  };

  const handleDelete = async (courseId: string) => {
    if (!canDelete) {
      showNotification('error', 'Ação não permitida: O perfil de Assistente é vedado de excluir registros definitivamente. Utilize a opção de Inativar.');
      setCourseSecurityModal(null);
      return;
    }
    const courseToDelete = courses.find(c => c.id === courseId);
    if (courseToDelete && !canManipulateCourse(courseToDelete)) {
      showNotification('error', 'Permissão negada: Este curso pertence à Matriz ou a outra unidade e não pode ser excluído por este polo.');
      setCourseSecurityModal(null);
      return;
    }

    setIsProcessingSecurityAction(true);
    try {
      // Dupla checagem rigorosa em tempo real contra o Supabase
      const liveSafety = await academicSecurityService.checkCourseDeletionSafetyLive(courseId);
      if (!liveSafety.canDelete) {
        if (courseToDelete) {
          setCourseSecurityModal({ course: courseToDelete, safety: liveSafety });
        }
        showNotification('error', liveSafety.message);
        return;
      }

      await deleteData('courses', courseId);
      showNotification('success', 'Curso removido do catálogo com sucesso.');
      setCourseSecurityModal(null);
      await loadData();
    } catch (err: any) {
      console.error('Erro ao excluir curso:', err);
      showNotification('error', 'Falha ao excluir curso: ' + (err.message || 'Erro desconhecido.'));
    } finally {
      setIsProcessingSecurityAction(false);
    }
  };

  const renderCourseCard = (course: Course) => {
    const stats = courseStats.get(course.id) || { classesCount: 0, activeStudentsCount: 0, totalStudentsCount: 0 };
    const isDeleting = deleteConfirmId === course.id;
    const isInactive = course.status === 'Inativo';
    const canManipulate = canManipulateCourse(course);
    const hasValidDuration = course.duration_total && course.duration_total.trim() !== '' && course.duration_total.trim() !== '—';
    const durationNum = !isInactive ? (course.duration_years && [1, 2, 3, 4].includes(course.duration_years) ? course.duration_years : undefined) : undefined;
    const durationDisplay = hasValidDuration 
      ? course.duration_total 
      : (durationNum ? `${durationNum} ${durationNum === 1 ? 'ano' : 'anos'}` : '—');
    const meetingDaysText = course.meeting_days && course.meeting_days.length > 0 
      ? course.meeting_days.filter(Boolean).join(', ') 
      : '—';
    const meetingsCount = course.meetings_per_week !== undefined ? course.meetings_per_week : (course.meeting_days?.length || 0);

    return (
      <div 
        key={course.id}
        id={`course-card-${course.id}`}
        className={cn(
          "bg-white border transition-all shadow-sm flex flex-col justify-between relative group",
          isInactive 
            ? "border-slate-200 bg-slate-50/60 opacity-85 hover:opacity-100" 
            : "border-slate-200 hover:border-slate-400"
        )}
      >
        <div className="p-5 space-y-4">
          {/* Card Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className={cn(
                "w-10 h-10 border flex items-center justify-center font-black text-xs uppercase shrink-0",
                isInactive 
                  ? "bg-slate-100 border-slate-200 text-slate-500" 
                  : "bg-slate-900 border-slate-900 text-white"
              )}>
                {course.code || 'CRS'}
              </div>
              <div className="min-w-0">
                <h3 className={cn(
                  "text-sm font-bold leading-tight truncate",
                  isInactive ? "text-slate-700" : "text-slate-900"
                )}>
                  {course.name}
                </h3>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    Código: {course.code}
                  </span>
                  <span className="text-[10px] text-slate-300">•</span>
                  <span className={cn(
                    "text-[10px] font-bold px-1.5 py-0.2 rounded-xs border",
                    !course.unit_id || course.unit_id === 'all'
                      ? "bg-slate-100 text-slate-600 border-slate-200"
                      : "bg-blue-50 text-blue-700 border-blue-200"
                  )}>
                    {!course.unit_id || course.unit_id === 'all'
                      ? '🌐 Geral'
                      : `🏢 ${getUnitName(activeUnits, course.unit_id)}`}
                  </span>
                </div>
              </div>
            </div>

            <button
              onClick={() => canManipulate && handleToggleStatus(course)}
              disabled={!canManipulate}
              title={canManipulate ? "Clique para alternar o status" : "Status gerenciado pela Matriz"}
              className={cn(
                "text-[9px] font-black uppercase px-2 py-0.5 border tracking-wider transition-all shrink-0",
                course.status === 'Ativo' 
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100" 
                  : "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100",
                !canManipulate && "opacity-75 cursor-not-allowed"
              )}
            >
              {course.status}
            </button>
          </div>

          {/* Description */}
          <p className="text-xs text-slate-600 line-clamp-2 min-h-[32px] leading-relaxed">
            {course.description || 'Nenhuma descrição complementar informada para este curso.'}
          </p>

          {/* Technical Specs Badge Grid - Duração, Encontros e Dias da Semana */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
            <div className="bg-slate-50 border border-slate-100 p-2.5">
              <span className="text-[9px] font-bold text-slate-400 uppercase block">Duração Total</span>
              <span className="text-xs font-black text-slate-800 flex items-center gap-1 mt-0.5">
                <Clock className="w-3 h-3 text-slate-500" />
                {durationDisplay}
              </span>
            </div>
            <div className="bg-slate-50 border border-slate-100 p-2.5">
              <span className="text-[9px] font-bold text-slate-400 uppercase block">Encontros Semanais</span>
              <span className="text-xs font-black text-slate-800 flex items-center gap-1 mt-0.5">
                <Calendar className="w-3 h-3 text-slate-500" />
                {meetingsCount > 0 ? `${meetingsCount} ${meetingsCount === 1 ? 'encontro/sem.' : 'encontros/sem.'}` : '—'}
              </span>
            </div>
          </div>

          {/* Dia(s) da Semana */}
          <div className="bg-slate-50/80 border border-slate-100 px-3 py-2 text-[11px] flex items-center justify-between">
            <span className="font-bold text-slate-500 text-[10px] uppercase">Dia(s) da Semana:</span>
            <span className="font-bold text-slate-900 truncate max-w-[180px]" title={meetingDaysText}>
              {meetingDaysText}
            </span>
          </div>

          {/* Related Data Counter */}
          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
            <button
              type="button"
              onClick={() => setDetailModalState({ course, tab: 'classes' })}
              className="flex items-center gap-1.5 hover:text-blue-700 hover:underline transition-colors cursor-pointer tabular-nums"
              title="Ver turmas e disciplinas deste curso"
            >
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <span><strong>{stats.classesCount}</strong> turma(s)</span>
            </button>
            <button
              onClick={() => setViewingStudentsCourse(course)}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 font-semibold transition-all rounded-lg hover:border-slate-300 group cursor-pointer tabular-nums"
              title="Clique para ver os alunos deste curso"
            >
              <Users className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-800" />
              <span><strong>{stats.activeStudentsCount}</strong> aluno(s)</span>
            </button>
          </div>
        </div>

        {/* Card Footer Actions */}
        {canEdit && (
          <div className="border-t border-slate-100 bg-slate-50/70 p-3 flex items-center justify-between gap-2">
            {!canManipulate ? (
              <div className="flex items-center justify-between w-full text-[11px] text-slate-500 font-medium">
                <span className="flex items-center gap-1">
                  <Lock className="w-3 h-3 text-slate-400" />
                  Matriz Institucional
                </span>
                <button
                  onClick={() => setViewingStudentsCourse(course)}
                  title="Visualizar lista de alunos deste curso"
                  className="text-xs text-slate-700 font-bold hover:underline"
                >
                  Ver Alunos
                </button>
              </div>
            ) : (
              <>
                <button
                  onClick={() => handleToggleStatus(course)}
                  className={cn(
                    "flex items-center gap-1 text-[11px] font-semibold transition-colors px-2 py-1 border",
                    isInactive 
                      ? "text-emerald-700 hover:bg-emerald-50 border-emerald-200 bg-white" 
                      : "text-slate-600 hover:bg-slate-100 border-slate-200 bg-white"
                  )}
                  title={isInactive ? "Reativar curso" : "Inativar curso"}
                >
                  {isInactive ? <Power className="w-3 h-3 text-emerald-600" /> : <PowerOff className="w-3 h-3 text-slate-400" />}
                  <span>{isInactive ? 'Reativar' : 'Inativar'}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    id={`edit-course-btn-${course.id}`}
                    onClick={() => handleOpenEdit(course)}
                    title={`Editar dados do curso ${course.name}`}
                    className={cn("flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold", SYS_BTN.editSoft)}
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  {canDelete && (
                    <button
                      id={`delete-course-btn-${course.id}`}
                      onClick={() => handleRequestDelete(course)}
                      className={cn("p-1.5 rounded-lg", SYS_BTN.delete)}
                      title="Excluir curso"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderCourseTable = (list: Course[], title: string, badgeColor: string) => {
    return (
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden mb-6">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className={cn("w-2.5 h-2.5 rounded-full", badgeColor)} />
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              {title} ({list.length})
            </h3>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/50 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4">Nome do Curso</th>
                <th className="py-3 px-4">Unidade / Polo</th>
                <th className="py-3 px-4">Duração Total</th>
                <th className="py-3 px-4">Encontros Semanais</th>
                <th className="py-3 px-4">Dia(s) da Semana</th>
                <th className="py-3 px-4 text-center">Turmas</th>
                <th className="py-3 px-4 text-center">Alunos Ativos</th>
                <th className="py-3 px-4 text-center">Status</th>
                {canEdit && <th className="py-3 px-4 text-right">Ações</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {list.map(course => {
                const stats = courseStats.get(course.id) || { classesCount: 0, activeStudentsCount: 0, totalStudentsCount: 0 };
                const isDeleting = deleteConfirmId === course.id;
                const isInactive = course.status === 'Inativo';
                const canManipulate = canManipulateCourse(course);
                const hasValidDuration = course.duration_total && course.duration_total.trim() !== '' && course.duration_total.trim() !== '—';
                const durationNum = !isInactive ? (course.duration_years && [1, 2, 3, 4].includes(course.duration_years) ? course.duration_years : undefined) : undefined;
                const durationDisplay = hasValidDuration 
                  ? course.duration_total 
                  : (durationNum ? `${durationNum} ${durationNum === 1 ? 'ano' : 'anos'}` : '—');
                const meetingDaysText = course.meeting_days && course.meeting_days.length > 0 
                  ? course.meeting_days.filter(Boolean).join(', ') 
                  : '—';
                const meetingsCount = course.meetings_per_week !== undefined ? course.meetings_per_week : (course.meeting_days?.length || 0);

                return (
                  <tr 
                    key={course.id} 
                    className={cn(
                      "hover:bg-slate-50/80 transition-colors",
                      isInactive && "bg-slate-50/40 text-slate-600"
                    )}
                  >
                    <td className="py-3.5 px-4 font-black uppercase text-slate-900">
                      <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 text-[11px]">
                        {course.code}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => setDetailModalState({ course, tab: 'summary' })}
                        className="font-semibold text-slate-900 hover:text-blue-700 hover:underline text-left cursor-pointer"
                        title="Abrir detalhes, turmas e disciplinas do curso"
                      >
                        {course.name}
                      </button>
                      {course.description && (
                        <div className="text-[11px] text-slate-500 line-clamp-1 max-w-md mt-0.5">
                          {course.description}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={cn(
                        "inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-bold border rounded-md",
                        !course.unit_id || course.unit_id === 'all'
                          ? "bg-slate-100 text-slate-600 border-slate-200"
                          : "bg-blue-50 text-blue-700 border-blue-200"
                      )}>
                        <Building2 className="w-3 h-3 shrink-0" />
                        {!course.unit_id || course.unit_id === 'all'
                          ? 'Geral / Todas'
                          : getUnitName(activeUnits, course.unit_id)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-bold tabular-nums">
                      {durationDisplay}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-medium tabular-nums">
                      {meetingsCount > 0 ? `${meetingsCount} ${meetingsCount === 1 ? 'encontro/sem.' : 'encontros/sem.'}` : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-medium">
                      <span className="inline-flex items-center px-2 py-0.5 bg-slate-50 border border-slate-200/80 rounded-md text-[11px] font-medium text-slate-700">
                        {meetingDaysText}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => setDetailModalState({ course, tab: 'classes' })}
                        className="inline-flex items-center gap-1 font-semibold text-slate-800 hover:text-blue-700 hover:underline cursor-pointer tabular-nums"
                        title="Ver turmas por ano"
                      >
                        <Layers className="w-3 h-3 text-slate-400" />
                        {stats.classesCount}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        onClick={() => setViewingStudentsCourse(course)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 hover:border-slate-300 font-bold text-slate-800 transition-all rounded-xs cursor-pointer group shadow-2xs"
                        title="Clique para inspecionar a lista de alunos deste curso"
                      >
                        <Users className="w-3 h-3 text-slate-400 group-hover:text-slate-800" />
                        <span>{stats.activeStudentsCount}</span>
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        onClick={() => canManipulate && handleToggleStatus(course)}
                        disabled={!canManipulate}
                        title={canManipulate ? "Clique para alternar o status" : "Status gerenciado pela Matriz"}
                        className={cn(
                          "text-[9px] font-black uppercase px-2 py-0.5 border tracking-wider",
                          course.status === 'Ativo' 
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100" 
                            : "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100",
                          !canManipulate && "opacity-75 cursor-not-allowed"
                        )}
                      >
                        {course.status}
                      </button>
                    </td>
                    {canEdit && (
                      <td className="py-3.5 px-4 text-right">
                        {!canManipulate ? (
                          <div className="flex items-center justify-end gap-1 text-[10px] text-slate-400 font-medium">
                            <Lock className="w-3 h-3" />
                            <span>Matriz</span>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleOpenEdit(course)}
                              className={cn("p-1.5 rounded-lg", SYS_BTN.editSoft)}
                              title="Editar curso"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            {canDelete && (
                              <button
                                onClick={() => handleRequestDelete(course)}
                                className={cn("p-1.5 rounded-lg", SYS_BTN.delete)}
                                title="Excluir curso"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div id="courses-page-container" className="w-full space-y-3 sm:space-y-3.5 pb-6">
      {/* Toast Notification */}
      {notification && (
        <div 
          id="courses-notification-toast"
          className={cn(
            "fixed top-5 right-5 z-[99999] p-4 shadow-2xl flex items-center gap-3 text-sm font-bold border transition-all animate-in slide-in-from-top-2",
            notification.type === 'success' 
              ? "bg-emerald-600 text-white border-emerald-700 shadow-emerald-950/30" 
              : "bg-rose-600 text-white border-rose-700 shadow-rose-950/30"
          )}
        >
          {notification.type === 'success' ? <CheckCircle2 className="w-5 h-5 text-white" /> : <AlertCircle className="w-5 h-5 text-white" />}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Header */}
      <PageHeader 
        title="Gestão de Cursos"
        description="Catálogo acadêmico oficial de cursos, matrizes de formação e carga horária"
        icon={GraduationCap}
        badge="Catálogo Acadêmico"
      >
        <div className="flex items-center gap-2">
          <button
            id="refresh-courses-btn"
            onClick={loadData}
            disabled={loading}
            className={cn("p-2 rounded-lg", SYS_BTN.doc)}
            title="Recarregar catálogo"
          >
            <RotateCcw className={cn("w-4 h-4", loading && "animate-spin text-slate-400")} />
          </button>
          <button
            onClick={() => {
              const params = new URLSearchParams();
              params.set('tab', 'cursos');
              if (statusFilter && statusFilter !== 'Todos') {
                params.set('status', statusFilter);
              } else if (statusFilter === 'Todos') {
                params.set('status', 'Todos');
              }
              navigate(`/cadastros-relatorios?${params.toString()}`);
            }}
            className={cn("flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold uppercase tracking-wider", SYS_BTN.doc)}
            title="Imprimir Listagem Geral de Cursos com os filtros atuais"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            Listagem
          </button>
          {canEdit && (
            <button
              id="create-course-btn"
              onClick={handleOpenCreate}
              title="Cadastrar um novo curso acadêmico no catálogo"
              className={cn("flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider", SYS_BTN.new)}
            >
              <Plus className="w-4 h-4" />
              Novo Curso
            </button>
          )}
        </div>
      </PageHeader>

      {/* Stats Cards Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Cursos Cadastrados</span>
            <GraduationCap className="w-4 h-4 text-slate-500" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2">{coursesInActiveUnitCount}</p>
          <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-1">
            <span className="text-emerald-700 font-bold">{activeCourses.length} ativos</span>
            <span>•</span>
            <span className="text-slate-500">{inactiveCourses.length} inativos</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              {globalUnitId && globalUnitId !== 'all' ? 'Turmas no Polo' : 'Total de Turmas'}
            </span>
            <Layers className="w-4 h-4 text-slate-500" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2">{scopedClasses.length}</p>
          <p className="text-[11px] text-slate-500 mt-1">
            {globalUnitId && globalUnitId !== 'all' ? 'Vinculadas a esta unidade' : 'Distribuídas nos cursos'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              {globalUnitId && globalUnitId !== 'all' ? 'Alunos no Polo' : 'Alunos Ativos'}
            </span>
            <Users className="w-4 h-4 text-slate-500" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2">
            {scopedStudents.filter(s => s.status === 'Ativo').length}
          </p>
          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-slate-500 mt-1">
            <span className="font-semibold text-emerald-700">{totalActiveInCourses} em cursos</span>
            {unassignedActiveStudents > 0 && (
              <>
                <span>•</span>
                <span className="text-amber-700 font-medium">{unassignedActiveStudents} sem turma</span>
              </>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Encontros Semanais</span>
            <Calendar className="w-4 h-4 text-slate-500" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2">
            {courses.length > 0 
              ? (courses.reduce((acc, curr) => acc + (curr.meetings_per_week || curr.meeting_days?.length || 1), 0) / courses.length).toFixed(1).replace('.0', '')
              : 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Média por curso formativo
          </p>
        </div>
      </div>

      {/* Search, Filter & Layout View Toolbar */}
      <div className="bg-white border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            id="course-search-input"
            type="text"
            placeholder="Buscar por nome, sigla ou descrição..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            title="Buscar cursos por nome, sigla ou descrição"
            className="w-full pl-9 pr-4 py-2 border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-slate-800 transition-colors"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              title="Limpar pesquisa de cursos"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-end">
          {/* Unit Filter (shown when viewing all units or when user can switch) */}
          {(!globalUnitId || globalUnitId === 'all') && hasMultipleUnits && (
            <div className="flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                id="course-unit-filter-select"
                value={selectedUnitFilter}
                onChange={(e) => setSelectedUnitFilter(e.target.value)}
                title="Filtrar cursos por unidade ou polo"
                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-none focus:border-slate-800"
              >
                <option value="Todos">Todas as Unidades</option>
                {activeUnits.map(unit => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Status Filter Tabs */}
          <div className="flex items-center bg-slate-100 p-0.5 border border-slate-200">
            {(['Todos', 'Ativo', 'Inativo'] as const).map(st => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                title={`Filtrar cursos por situação: ${st}`}
                className={cn(
                  "px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors",
                  statusFilter === st 
                    ? "bg-white text-slate-900 shadow-2xs font-black" 
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                {st}
              </button>
            ))}
          </div>

          {/* View Mode Switcher: Grid vs Table */}
          <div className="flex items-center border border-slate-200 bg-white p-0.5">
            <button
              id="courses-view-table-btn"
              onClick={() => handleSetViewMode('table')}
              className={cn(
                "p-1.5 transition-colors",
                viewMode === 'table' 
                  ? "bg-slate-900 text-white" 
                  : "text-slate-500 hover:text-slate-900 hover:bg-slate-50"
              )}
              title="Visualização em Listagem (Padrão)"
            >
              <ListIcon className="w-4 h-4" />
            </button>
            <button
              id="courses-view-grid-btn"
              onClick={() => handleSetViewMode('grid')}
              className={cn(
                "p-1.5 transition-colors",
                viewMode === 'grid' 
                  ? "bg-slate-900 text-white" 
                  : "text-slate-500 hover:text-slate-900 hover:bg-slate-50"
              )}
              title="Visualização em Blocos"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Content Rendering based on viewMode and Status Sections */}
      {totalFiltered === 0 && !loading ? (
        <div className="py-16 text-center bg-white border border-slate-200 p-8 shadow-sm">
          <GraduationCap className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider">Nenhum curso encontrado</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {searchTerm 
              ? 'Nenhum registro corresponde aos termos pesquisados. Tente ajustar os filtros.' 
              : 'O catálogo de cursos está vazio. Clique em "Novo Curso" para iniciar o cadastro.'}
          </p>
          {canEdit && !searchTerm && (
            <button
              onClick={handleOpenCreate}
              title="Iniciar cadastro do primeiro curso no catálogo"
              className="mt-4 px-4 py-2 bg-slate-900 text-white text-xs font-bold uppercase tracking-wider hover:bg-slate-800 shadow-sm"
            >
              Cadastrar Primeiro Curso
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="space-y-8">
          {/* SECTION: CURSOS ATIVOS */}
          {activeCourses.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  <h2 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                    Cursos Ativos ({activeCourses.length})
                  </h2>
                </div>
                <span className="text-[11px] text-slate-500">
                  Disponíveis para matrículas e novas turmas
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {activeCourses.map(renderCourseCard)}
              </div>
            </div>
          )}

          {/* SECTION: CURSOS INATIVOS */}
          {inactiveCourses.length > 0 && (
            <div className="space-y-4 pt-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <Archive className="w-4 h-4 text-amber-600" />
                  <h2 className="text-xs font-black text-slate-700 uppercase tracking-wider">
                    Cursos Inativos / Arquivados ({inactiveCourses.length})
                  </h2>
                </div>
                <span className="text-[11px] text-slate-500">
                  Ocultos para novas turmas, mantidos para histórico
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {inactiveCourses.map(renderCourseCard)}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Table for Active Courses */}
          {activeCourses.length > 0 && renderCourseTable(activeCourses, 'Cursos Ativos', 'bg-emerald-500')}

          {/* Table for Inactive Courses */}
          {inactiveCourses.length > 0 && renderCourseTable(inactiveCourses, 'Cursos Inativos / Arquivados', 'bg-amber-500')}
        </div>
      )}

      {/* Modal de Criação / Edição */}
      {showModal && (
        <div id="course-form-modal" className="fixed inset-0 z-[200] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-white">
              <div className="flex items-center gap-2.5">
                <GraduationCap className="w-5 h-5 text-slate-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  {editingCourse ? 'Editar Curso' : 'Novo Curso'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1 transition-colors cursor-pointer"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {/* Inline Modal Error Banner if any */}
              {notification && notification.type === 'error' && (
                <div className="p-3 bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{notification.message}</span>
                </div>
              )}

              {/* Nome e Sigla */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Nome do Curso <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="course-name-input"
                    type="text"
                    required
                    placeholder="Ex: Teologia, Doutrina Social..."
                    value={formData.name || ''}
                    onChange={handleNameChange}
                    title="Nome oficial do curso"
                    className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Sigla / Código <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="course-code-input"
                    type="text"
                    required
                    maxLength={6}
                    placeholder="Ex: TEO"
                    value={formData.code || ''}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                    title="Sigla ou código abreviado do curso (até 6 caracteres)"
                    className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900 uppercase focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </div>

              {/* Descrição */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">
                  Descrição
                </label>
                <input
                  id="course-description-input"
                  type="text"
                  placeholder="—"
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  title="Descrição complementar ou ementa resumida do curso"
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              {/* Duração, Quantidade de Encontros e Status */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wide block">
                  Duração e Encontros
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Duração Total */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-700 block">
                        Duração (anos) {formData.status === 'Ativo' && <span className="text-rose-500">*</span>}
                      </label>
                      {formData.duration_total && ['1', '2', '3', '4'].includes(formData.duration_total.trim()) && (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 border border-emerald-200">
                          {formData.duration_total.trim()} {formData.duration_total.trim() === '1' ? 'ano' : 'anos'}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="course-duration-total-input"
                        type="text"
                        placeholder="—"
                        value={formData.duration_total || ''}
                        onChange={(e) => setFormData({ ...formData, duration_total: e.target.value })}
                        title="Tempo total de duração do curso em anos (1 a 4)"
                        className={cn(
                          "w-full px-3 py-2 pr-7 border text-xs font-medium focus:outline-none focus:ring-1",
                          !isDurationValid(formData.duration_total, formData.status === 'Ativo')
                            ? "border-rose-500 bg-rose-50/20 text-rose-900 focus:border-rose-600 focus:ring-rose-600"
                            : "border-slate-300 text-slate-900 focus:border-slate-800 focus:ring-slate-800"
                        )}
                      />
                      {formData.duration_total && (
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, duration_total: '' })}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer"
                          title="Limpar"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {!isDurationValid(formData.duration_total, formData.status === 'Ativo') && (
                      <p className="text-[10px] font-bold text-rose-600 flex items-center gap-1 mt-0.5">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        {formData.status === 'Ativo' && !(formData.duration_total || '').trim() 
                          ? 'Duração obrigatória (digite de 1 a 4).' 
                          : 'Valor inválido. Digite um número de 1 a 4.'}
                      </p>
                    )}
                  </div>

                  {/* Encontros Semanais */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Encontros / Semana {formData.status === 'Ativo' && <span className="text-rose-500">*</span>}
                    </label>
                    <select
                      id="course-meetings-count-select"
                      value={formData.meetings_per_week !== undefined ? formData.meetings_per_week : 0}
                      onChange={(e) => handleMeetingsCountChange(parseInt(e.target.value, 10))}
                      title="Quantidade de encontros presenciais por semana"
                      className="w-full px-3 py-2 border border-slate-300 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800"
                    >
                      <option value={0}>—</option>
                      <option value={1}>1 dia por semana</option>
                      <option value={2}>2 dias por semana</option>
                      <option value={3}>3 dias por semana</option>
                      <option value={4}>4 dias por semana</option>
                      <option value={5}>5 dias por semana</option>
                    </select>
                  </div>

                  {/* Chave Seletora de Status (Ativo / Inativo) */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Status
                    </label>
                    <button
                      id="course-status-toggle"
                      type="button"
                      onClick={() => {
                        const newStatus = formData.status === 'Ativo' ? 'Inativo' : 'Ativo';
                        setFormData(prev => ({
                          ...prev,
                          status: newStatus,
                          ...(newStatus === 'Inativo' ? {
                            duration_total: '',
                            meetings_per_week: 0,
                            meeting_days: []
                          } : {})
                        }));
                      }}
                      title="Alternar situação do curso entre Ativo e Inativo"
                      className={cn(
                        "w-full h-[38px] px-3 border flex items-center justify-between transition-colors cursor-pointer text-xs font-semibold",
                        formData.status === 'Ativo'
                          ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                          : "bg-slate-50 border-slate-300 text-slate-600"
                      )}
                    >
                      <span>{formData.status === 'Ativo' ? 'Ativo' : 'Inativo'}</span>
                      <span className={cn(
                        "w-4 h-4 rounded-full flex items-center justify-center text-[10px] text-white font-bold",
                        formData.status === 'Ativo' ? "bg-emerald-600" : "bg-slate-400"
                      )}>
                        {formData.status === 'Ativo' ? '✓' : '✕'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Vinculação dos Dias da Semana conforme a quantidade */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <label className="text-xs font-semibold text-slate-700 block">
                  Dia(s) da Semana {(formData.meetings_per_week || 0) > 1 ? 'de cada encontro' : 'do encontro'} {formData.status === 'Ativo' && <span className="text-rose-500">*</span>}:
                </label>

                {(formData.meetings_per_week || 0) > 0 ? (
                  <div className={cn(
                    "grid gap-2.5",
                    formData.meetings_per_week === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"
                  )}>
                    {Array.from({ length: formData.meetings_per_week || 1 }).map((_, slotIndex) => {
                      const selectedDay = (formData.meeting_days || [])[slotIndex] || '';
                      return (
                        <div key={slotIndex} className="flex items-center gap-2">
                          {(formData.meetings_per_week || 1) > 1 && (
                            <span className="text-xs text-slate-500 font-medium whitespace-nowrap min-w-[75px]">
                              {slotIndex + 1}º Encontro:
                            </span>
                          )}
                          <select
                            value={selectedDay}
                            onChange={(e) => handleSlotDayChange(slotIndex, e.target.value)}
                            title={`Selecionar dia da semana do ${slotIndex + 1}º encontro`}
                            className="w-full px-3 py-2 border border-slate-300 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800"
                          >
                            <option value="">—</option>
                            {WEEK_DAYS.map(day => (
                              <option key={day} value={day}>
                                {day}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 font-medium py-1">
                    —
                  </p>
                )}
              </div>

              {/* Polo / Unidade vinculada */}
              <div className="space-y-1 pt-2 border-t border-slate-100">
                <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-500" />
                    Unidade / Polo Responsável
                  </span>
                  {isRestricted && (
                    <span className="text-[10px] text-slate-400 font-normal">Fixo no seu polo</span>
                  )}
                </label>
                {canSwitchUnit ? (
                  <select
                    id="course-unit-select"
                    value={formData.unit_id || 'all'}
                    onChange={(e) => setFormData(prev => ({ ...prev, unit_id: e.target.value }))}
                    title="Definir a unidade ou polo responsável pelo curso"
                    className="w-full px-3 py-2 border border-slate-300 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800"
                  >
                    <option value="all">🌐 Ambos / Todas as Unidades (Geral)</option>
                    {activeUnits.map(unit => (
                      <option key={unit.id} value={unit.id}>
                        🏢 {unit.name} ({unit.code})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="w-full px-3 py-2 border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-between">
                    <span>🏢 {getUnitName(activeUnits, globalUnitId || 'matriz')}</span>
                    <span className="text-[10px] text-slate-400">Polo atual</span>
                  </div>
                )}
              </div>

              {/* Ações */}
              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  disabled={isSaving}
                  title="Cancelar e fechar janela"
                  className={cn("px-4 py-2 rounded-lg text-xs font-semibold", SYS_BTN.cancel)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  title="Salvar cadastro do curso"
                  className={cn("flex items-center gap-1.5 px-5 py-2 rounded-lg text-xs font-bold", SYS_BTN.save)}
                >
                  <Save className="w-3.5 h-3.5" />
                  {isSaving ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Detalhes Interligados do Curso */}
      {detailModalState && (
        <CourseDetailModal
          course={detailModalState.course}
          initialTab={detailModalState.tab}
          classes={scopedClasses}
          allCourses={courses}
          subjects={subjects}
          teachers={teachers}
          assessments={assessments}
          attendances={attendances}
          calendarEvents={calendarEvents}
          activeUnits={activeUnits}
          activeStudentsCount={courseStats.get(detailModalState.course.id)?.activeStudentsCount || 0}
          totalStudentsCount={courseStats.get(detailModalState.course.id)?.totalStudentsCount || 0}
          canManipulate={canManipulateCourse(detailModalState.course)}
          onClose={() => setDetailModalState(null)}
          onEdit={(c) => handleOpenEdit(c)}
          onOpenStudents={(c) => setViewingStudentsCourse(c)}
          onNavigateModule={(path, state) => navigate(path, state ? { state } : undefined)}
        />
      )}

      {/* Modal de Inspeção de Alunos do Curso */}
      {viewingStudentsCourse && (
        <div id="course-students-modal" className="fixed inset-0 z-[200] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 print:hidden">
          <div className="bg-white border border-slate-200 shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col animate-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex flex-wrap items-center justify-between p-4 sm:p-5 border-b border-slate-200 bg-slate-50 gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-slate-900 text-white flex items-center justify-center font-bold shrink-0">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 uppercase tracking-wide">
                      {viewingStudentsCourse.name}
                    </h3>
                    <span className="px-2 py-0.5 bg-slate-200 text-slate-800 text-[10px] font-black uppercase">
                      {viewingStudentsCourse.code}
                    </span>
                    <span className="px-2 py-0.5 bg-blue-100 text-blue-800 text-[10px] font-bold border border-blue-200">
                      {globalUnitId && globalUnitId !== 'all'
                        ? `Polo: ${getUnitName(activeUnits, globalUnitId)}`
                        : 'Todas as Unidades'}
                    </span>
                  </div>
                  <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                    Lista nominal de alunos matriculados neste curso formativo no polo ativo
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintRoster}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 hover:border-slate-400 text-slate-800 text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  title="Imprimir listagem completa dos alunos matriculados"
                >
                  <Printer className="w-4 h-4 text-slate-600" />
                  <span>Imprimir Listagem</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleExportCSV(viewingStudentsCourse)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 hover:border-slate-400 text-slate-800 text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  title="Exportar listagem em formato CSV / Excel"
                >
                  <Download className="w-4 h-4 text-slate-600" />
                  <span>Exportar CSV</span>
                </button>

                <button
                  onClick={() => {
                    setViewingStudentsCourse(null);
                    setStudentSearchTerm('');
                    setStudentClassFilter('all');
                  }}
                  className="text-slate-400 hover:text-slate-700 p-1.5 transition-colors cursor-pointer"
                  title="Fechar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Search, Filter & Order Bar */}
            <div className="p-3 sm:p-4 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              {/* Search input */}
              <div className="relative flex-1 min-w-[240px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar por nome, matrícula ou turma..."
                  value={studentSearchTerm}
                  onChange={(e) => setStudentSearchTerm(e.target.value)}
                  title="Buscar alunos matriculados por nome, matrícula ou turma"
                  className="w-full pl-9 pr-8 py-1.5 border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-slate-900"
                />
                {studentSearchTerm && (
                  <button
                    onClick={() => setStudentSearchTerm('')}
                    title="Limpar busca de alunos"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Class Filter Dropdown */}
              {currentCourseClasses.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  <select
                    value={studentClassFilter}
                    onChange={(e) => setStudentClassFilter(e.target.value)}
                    title="Filtrar alunos por turma específica"
                    className="py-1.5 px-2.5 border border-slate-200 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-slate-900 cursor-pointer"
                  >
                    <option value="all">Todas as Turmas</option>
                    {currentCourseClasses.map(clsName => (
                      <option key={clsName} value={clsName}>
                        Turma: {clsName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Sorting / Grouping selector */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setStudentSortMode('class')}
                  className={cn(
                    "flex items-center gap-1 px-2.5 py-1 text-xs font-bold transition-all cursor-pointer",
                    studentSortMode === 'class'
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                  )}
                  title="Agrupar os alunos por turma"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Agrupar por Turma</span>
                </button>

                <button
                  type="button"
                  onClick={() => setStudentSortMode('name')}
                  className={cn(
                    "flex items-center gap-1 px-2.5 py-1 text-xs font-bold transition-all cursor-pointer",
                    studentSortMode === 'name'
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                  )}
                  title="Listar em ordem alfabética de A a Z"
                >
                  <SortAsc className="w-3.5 h-3.5" />
                  <span>Ordem Alfabética (A-Z)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setStudentSortMode('registration')}
                  className={cn(
                    "flex items-center gap-1 px-2.5 py-1 text-xs font-bold transition-all cursor-pointer",
                    studentSortMode === 'registration'
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                  )}
                  title="Ordenar por número de Matrícula (RA)"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  <span>Por Matrícula</span>
                </button>
              </div>
            </div>

            {/* Students List Body */}
            <div className="overflow-y-auto flex-1 p-0">
              {(() => {
                const list = courseStudentsMap.get(viewingStudentsCourse.id) || [];
                const term = studentSearchTerm.trim();
                
                // Filter by search term and class filter
                const filtered = list.filter(item => {
                  if (studentClassFilter !== 'all' && item.className !== studentClassFilter) {
                    return false;
                  }
                  if (!term) return true;
                  return (
                    matchesStudentSearch(item.student, term) ||
                    matchesSearchText(item.className, term)
                  );
                }).sort((a, b) => {
                  if (term) {
                    const rankA = calculateStudentSearchRank(a.student, term);
                    const rankB = calculateStudentSearchRank(b.student, term);
                    if (rankA !== rankB) return rankA - rankB;
                  }
                  return (a.student.name || '').localeCompare(b.student.name || '', 'pt-BR', { sensitivity: 'base' });
                });

                if (filtered.length === 0) {
                  return (
                    <div className="p-12 text-center text-slate-500 space-y-2">
                      <Users className="w-8 h-8 text-slate-300 mx-auto" />
                      <p className="text-xs font-semibold">Nenhum aluno encontrado para os critérios pesquisados.</p>
                      {(studentSearchTerm || studentClassFilter !== 'all') && (
                        <button
                          onClick={() => {
                            setStudentSearchTerm('');
                            setStudentClassFilter('all');
                          }}
                          title="Limpar filtros de busca e exibir todos os alunos do curso"
                          className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
                        >
                          Limpar Filtros
                        </button>
                      )}
                    </div>
                  );
                }

                // If grouping by class
                if (studentSortMode === 'class') {
                  // Group items by className
                  const groupedMap = new Map<string, typeof filtered>();
                  filtered.forEach(item => {
                    const groupKey = item.className || 'Sem Turma Alocada';
                    if (!groupedMap.has(groupKey)) {
                      groupedMap.set(groupKey, []);
                    }
                    groupedMap.get(groupKey)!.push(item);
                  });

                  // Sort each group alphabetically by student name
                  groupedMap.forEach(groupList => {
                    groupList.sort((a, b) => (a.student.name || '').localeCompare(b.student.name || ''));
                  });

                  // Sort group keys
                  const sortedGroups = Array.from(groupedMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));

                  return (
                    <div className="divide-y-2 divide-slate-200">
                      {sortedGroups.map(([groupName, groupStudents]) => (
                        <div key={groupName} className="bg-white">
                          {/* Group Header Banner */}
                          <div className="sticky top-0 z-10 px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Layers className="w-4 h-4 text-slate-600" />
                              <span className="font-black text-xs text-slate-900 uppercase tracking-wide">
                                Turma: {groupName}
                              </span>
                            </div>
                            <span className="px-2.5 py-0.5 bg-slate-900 text-white text-[10px] font-bold">
                              {groupStudents.length} aluno(s)
                            </span>
                          </div>

                          {/* Table inside group */}
                          <table className="w-full text-left border-collapse text-xs">
                            <thead className="bg-slate-50/70 border-b border-slate-100 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                              <tr>
                                <th className="py-2 px-4 w-12 text-center">#</th>
                                <th className="py-2 px-4">Estudante</th>
                                <th className="py-2 px-4">Matrícula (RA)</th>
                                <th className="py-2 px-4">Tipo de Vínculo</th>
                                <th className="py-2 px-4 text-center">Situação</th>
                                <th className="py-2 px-4 text-right">Ações</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {groupStudents.map((item, idx) => {
                                const isParallel = item.linkType === 'parallel';
                                const isDirect = item.linkType === 'direct';

                                return (
                                  <tr key={`${item.student.id}-${idx}`} className="hover:bg-slate-50/80 transition-colors">
                                    <td className="py-2.5 px-4 text-center font-black text-slate-400 text-[11px]">
                                      {idx + 1}
                                    </td>
                                    <td className="py-2.5 px-4">
                                      <div className="font-bold text-slate-900">{item.student.name}</div>
                                      {item.allClassNames.length > 1 && (
                                        <div className="text-[10px] text-indigo-600 font-semibold mt-0.5 flex items-center gap-1">
                                          <span>✦ Cursando {item.allClassNames.length} turmas em paralelo</span>
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-4 font-mono font-bold text-slate-700">
                                      {item.student.registration_number || '—'}
                                    </td>
                                    <td className="py-2.5 px-4">
                                      {isParallel ? (
                                        <span className="inline-flex items-center px-2 py-0.5 bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold">
                                          Matrícula em Paralelo (2º Curso)
                                        </span>
                                      ) : isDirect ? (
                                        <span className="inline-flex items-center px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                          Vínculo por Cadastro
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center px-2 py-0.5 bg-slate-100 text-slate-800 border border-slate-200 text-[10px] font-bold">
                                          Turma Principal
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-4 text-center">
                                      <span className={cn(
                                        "px-2 py-0.5 text-[9px] font-black uppercase tracking-wider border",
                                        item.student.status === 'Ativo' 
                                          ? "bg-emerald-50 text-emerald-700 border-emerald-200" 
                                          : "bg-rose-50 text-rose-700 border-rose-200"
                                      )}>
                                        {item.student.status || 'Ativo'}
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-4 text-right">
                                      <button
                                        onClick={() => {
                                          const courseId = viewingStudentsCourse?.id;
                                          const courseName = viewingStudentsCourse?.name;
                                          setViewingStudentsCourse(null);
                                          navigate('/students', {
                                            state: {
                                              studentId: item.student.id,
                                              returnTo: {
                                                path: '/courses',
                                                courseId,
                                                sourceTitle: courseName ? `Curso ${courseName}` : 'Cursos'
                                              }
                                            }
                                          });
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 hover:text-slate-900 text-[11px] font-bold transition-all shadow-2xs cursor-pointer"
                                        title="Abrir ficha do aluno"
                                      >
                                        <span>Ver Ficha</span>
                                        <ExternalLink className="w-3 h-3 text-slate-400" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ))}
                    </div>
                  );
                }

                // If Flat list (Alphabetical or Registration)
                const sortedList = [...filtered];
                if (studentSortMode === 'name') {
                  sortedList.sort((a, b) => (a.student.name || '').localeCompare(b.student.name || ''));
                } else if (studentSortMode === 'registration') {
                  sortedList.sort((a, b) => (a.student.registration_number || '').localeCompare(b.student.registration_number || ''));
                }

                return (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                      <tr className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        <th className="py-2.5 px-4 w-12 text-center">#</th>
                        <th className="py-2.5 px-4">Estudante</th>
                        <th className="py-2.5 px-4">Matrícula (RA)</th>
                        <th className="py-2.5 px-4">Turma Vinculada</th>
                        <th className="py-2.5 px-4">Tipo de Vínculo</th>
                        <th className="py-2.5 px-4 text-center">Situação</th>
                        <th className="py-2.5 px-4 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sortedList.map((item, idx) => {
                        const isParallel = item.linkType === 'parallel';
                        const isDirect = item.linkType === 'direct';

                        return (
                          <tr key={`${item.student.id}-${idx}`} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-2.5 px-4 text-center font-black text-slate-400 text-[11px]">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-4">
                              <div className="font-bold text-slate-900">{item.student.name}</div>
                              {item.allClassNames.length > 1 && (
                                <div className="text-[10px] text-indigo-600 font-semibold mt-0.5 flex items-center gap-1">
                                  <span>✦ Cursando {item.allClassNames.length} turmas em paralelo</span>
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-4 font-mono font-bold text-slate-700">
                              {item.student.registration_number || '—'}
                            </td>
                            <td className="py-2.5 px-4 text-slate-800 font-medium">
                              <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 text-[11px] font-semibold">
                                {item.className}
                              </span>
                            </td>
                            <td className="py-2.5 px-4">
                              {isParallel ? (
                                <span className="inline-flex items-center px-2 py-0.5 bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold">
                                  Matrícula em Paralelo (2º Curso)
                                </span>
                              ) : isDirect ? (
                                <span className="inline-flex items-center px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                  Vínculo por Cadastro
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 bg-slate-100 text-slate-800 border border-slate-200 text-[10px] font-bold">
                                  Turma Principal
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-center">
                              <span className={cn(
                                "px-2 py-0.5 text-[9px] font-black uppercase tracking-wider border",
                                item.student.status === 'Ativo' 
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200" 
                                  : "bg-rose-50 text-rose-700 border-rose-200"
                              )}>
                                {item.student.status || 'Ativo'}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                onClick={() => {
                                  const courseId = viewingStudentsCourse?.id;
                                  const courseName = viewingStudentsCourse?.name;
                                  setViewingStudentsCourse(null);
                                  navigate('/students', {
                                    state: {
                                      studentId: item.student.id,
                                      returnTo: {
                                        path: '/courses',
                                        courseId,
                                        sourceTitle: courseName ? `Curso ${courseName}` : 'Cursos'
                                      }
                                    }
                                  });
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 hover:text-slate-900 text-[11px] font-bold transition-all shadow-2xs cursor-pointer"
                                title="Abrir ficha do aluno"
                              >
                                <span>Ver Ficha</span>
                                <ExternalLink className="w-3 h-3 text-slate-400" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                );
              })()}
            </div>

            {/* Modal Footer */}
            <div className="p-3 sm:p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
              <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                <span>Total de <strong>{(courseStudentsMap.get(viewingStudentsCourse.id) || []).length} aluno(s)</strong> vinculados ao curso.</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setViewingStudentsCourse(null);
                  setStudentSearchTerm('');
                  setStudentClassFilter('all');
                }}
                title="Fechar lista de alunos do curso"
                className="px-5 py-2 bg-slate-900 text-white hover:bg-slate-800 text-xs font-bold uppercase tracking-wider transition-colors shadow-sm cursor-pointer"
              >
                Fechar Lista
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Relatório Oficial para Impressão (Visível exclusivamente durante o Print) */}
      {viewingStudentsCourse && (
        <div id="printable-course-roster" className="hidden print:block font-sans text-black bg-white w-full">
          <style>{`
            @media print {
              @page {
                size: A4 portrait;
                margin: 10mm 12mm;
              }
              #printable-course-roster .course-print-shell {
                width: 100% !important;
                border: none !important;
                border-collapse: collapse !important;
              }
              #printable-course-roster .course-print-shell > thead {
                display: table-header-group !important;
              }
              #printable-course-roster .course-print-shell > tfoot {
                display: table-footer-group !important;
              }
              #printable-course-roster .course-print-shell > thead > tr > td,
              #printable-course-roster .course-print-shell > tbody > tr > td,
              #printable-course-roster .course-print-shell > tfoot > tr > td {
                border: none !important;
                padding: 0 !important;
                background: transparent !important;
              }
              #printable-course-roster tr.course-shell-row {
                break-inside: auto !important;
                page-break-inside: auto !important;
              }
            }
          `}</style>

          <table className="course-print-shell w-full border-collapse">
            <thead className="print:table-header-group">
              <tr className="course-shell-row">
                <td>
                  <StandardReportHeader
                    inst={institution}
                    title="RELAÇÃO DE ALUNOS POR CURSO"
                    filterText={`${viewingStudentsCourse.name} (${viewingStudentsCourse.code}) · ${(courseStudentsMap.get(viewingStudentsCourse.id) || []).length} alunos`}
                  />
                </td>
              </tr>
            </thead>
            <tfoot className="print:table-footer-group printable-footer-group">
              <tr className="course-shell-row">
                <td className="printable-footer-spacer p-0 border-none" aria-hidden="true">
                  <div className="h-[18mm]" aria-hidden="true" />
                </td>
              </tr>
            </tfoot>
            <tbody>
              <tr className="course-shell-row">
                <td>
                  <div className="mb-2.5 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[7.5pt] text-slate-700">
                    <span><strong>Duração:</strong> {viewingStudentsCourse.duration_total || (viewingStudentsCourse.duration_years ? `${viewingStudentsCourse.duration_years} ano(s)` : '1 ano')}</span>
                    <span><strong>Encontros:</strong> {viewingStudentsCourse.meeting_days && viewingStudentsCourse.meeting_days.length > 0 ? viewingStudentsCourse.meeting_days.join(', ') : 'A definir'} ({viewingStudentsCourse.meetings_per_week || viewingStudentsCourse.meeting_days?.length || 1}x/sem)</span>
                    <span><strong>Status:</strong> {viewingStudentsCourse.status}</span>
                  </div>

                  <table className="w-full text-left border-collapse text-[8pt] border border-slate-400">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-400 font-bold uppercase text-[7pt]">
                        <th className="p-1.5 border-r border-slate-400 w-8 text-center">#</th>
                        <th className="p-1.5 border-r border-slate-400 w-24">Matrícula (RA)</th>
                        <th className="p-1.5 border-r border-slate-400">Nome Completo do Estudante</th>
                        <th className="p-1.5 border-r border-slate-400 w-32">Turma</th>
                        <th className="p-1.5 border-r border-slate-400 w-20 text-center">Situação</th>
                        <th className="p-1.5 w-36 text-center">Assinatura / Visto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const list = [...(courseStudentsMap.get(viewingStudentsCourse.id) || [])];
                        list.sort((a, b) => {
                          const classCompare = (a.className || '').localeCompare(b.className || '');
                          if (classCompare !== 0) return classCompare;
                          return (a.student.name || '').localeCompare(b.student.name || '');
                        });

                        return list.map((item, idx) => (
                          <tr key={`${item.student.id}-print-${idx}`} className="border-b border-slate-300">
                            <td className="p-1.5 border-r border-slate-300 text-center font-bold text-slate-600">
                              {idx + 1}
                            </td>
                            <td className="p-1.5 border-r border-slate-300 font-mono font-bold">
                              {item.student.registration_number || '—'}
                            </td>
                            <td className="p-1.5 border-r border-slate-300 font-bold">
                              {item.student.name}
                              {item.linkType === 'parallel' && (
                                <span className="text-[7pt] font-normal text-slate-500 ml-1">(2º Curso)</span>
                              )}
                            </td>
                            <td className="p-1.5 border-r border-slate-300">
                              {item.className}
                            </td>
                            <td className="p-1.5 border-r border-slate-300 text-center uppercase font-bold text-[7pt]">
                              {item.student.status || 'Ativo'}
                            </td>
                            <td className="p-1.5 border-slate-300" />
                          </tr>
                        ));
                      })()}
                    </tbody>
                  </table>

                  <div className="mt-8 flex justify-end text-[8pt] text-slate-700 break-inside-avoid">
                    <div className="text-center">
                      <div className="w-60 border-b border-black mb-1" />
                      <p className="font-bold text-slate-800">Secretaria Acadêmica / Direção</p>
                    </div>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>

          <div className="printable-fixed-footer">
            <StandardReportFooter inst={institution} hidePagination />
          </div>
        </div>
      )}

      {/* Modal de Validação de Segurança Acadêmica para Exclusão de Curso */}
      {courseSecurityModal && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-lg shadow-2xl p-6 sm:p-8 max-w-lg w-full space-y-5 animate-in zoom-in-95 duration-200 border border-slate-300 max-h-[90vh] overflow-y-auto">
            {!courseSecurityModal.safety.canDelete ? (
              <>
                <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-lg flex items-center justify-center mx-auto border border-rose-200">
                  <ShieldAlert size={28} />
                </div>
                <div className="text-center space-y-2">
                  <span className="inline-block px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest bg-rose-100 text-rose-800 border border-rose-200">
                    Bloqueio de Segurança Acadêmica
                  </span>
                  <h3 className="text-lg font-bold text-slate-900 uppercase tracking-tight">
                    Exclusão Não Permitida
                  </h3>
                  <p className="text-xs text-slate-600 font-medium leading-relaxed">
                    {courseSecurityModal.safety.message || (
                      <>
                        O curso <strong className="text-slate-900">"{courseSecurityModal.course.name}"</strong> possui vínculos ou histórico de turmas protegidos.
                      </>
                    )}
                  </p>
                </div>

                {courseSecurityModal.safety.activeClasses.length > 0 ? (
                  <div className="bg-slate-50 border border-slate-200 p-3 space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Turmas Ativas / Frequentes Detectadas ({courseSecurityModal.safety.activeClasses.length}):
                    </p>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {courseSecurityModal.safety.activeClasses.map((cls) => (
                        <div key={cls.id} className="p-2.5 bg-white border border-slate-200 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 truncate">{cls.name}</p>
                            <p className="text-[10px] text-slate-500">
                              {cls.code ? `Cód: ${cls.code} • ` : ''}{cls.year || 'Ano Regular'} • {cls.semester || 'Semestre Único'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold uppercase tracking-wider">
                              Ativa
                            </span>
                            <span className="px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-bold">
                              {cls.activeStudentsCount} Alunos
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : courseSecurityModal.safety.reasons.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 p-3 space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Motivos / Histórico Protegido:
                    </p>
                    <ul className="space-y-1 text-xs text-slate-700 list-disc list-inside">
                      {courseSecurityModal.safety.reasons.map((r, rIdx) => (
                        <li key={rIdx} className="font-medium">{r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-800 leading-snug">
                  <strong>Diretriz de Integridade:</strong> A exclusão física de um curso com turmas ativas ou encerradas causaria perda de histórico escolar e orfandade de cadastros. Utilize <strong>Inativar Curso</strong> para mantê-lo fora de novas matrículas sem apagar os registros anteriores.
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => handleInactivateFromModal(courseSecurityModal.course)}
                    disabled={isProcessingSecurityAction}
                    title="Inativar este curso mantendo o histórico de turmas e alunos intacto"
                    className="flex-1 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs uppercase tracking-wider transition-colors shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>{isProcessingSecurityAction ? 'Processando...' : 'Inativar Curso (Recomendado)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCourseSecurityModal(null);
                      navigate('/classes');
                    }}
                    title="Abrir tela de Turmas para gerenciar as turmas vinculadas"
                    className={cn("px-4 py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider", SYS_BTN.doc)}
                  >
                    Ver Turmas
                  </button>
                  <button
                    type="button"
                    onClick={() => setCourseSecurityModal(null)}
                    title="Fechar aviso de segurança"
                    className={cn("px-4 py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider", SYS_BTN.cancel)}
                  >
                    Fechar
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="w-14 h-14 bg-emerald-50 text-emerald-600 rounded-lg flex items-center justify-center mx-auto border border-emerald-200">
                  <ShieldCheck size={28} />
                </div>
                <div className="text-center space-y-2">
                  <span className="inline-block px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest bg-emerald-100 text-emerald-800 border border-emerald-200">
                    Segurança Aprovada
                  </span>
                  <h3 className="text-lg font-bold text-slate-900 uppercase tracking-tight">
                    Confirmar Exclusão do Curso?
                  </h3>
                  <p className="text-xs text-slate-600 font-medium leading-relaxed">
                    Nenhuma turma ativa ou frequente está vinculada ao curso <strong className="text-slate-900">"{courseSecurityModal.course.name}"</strong>.
                  </p>
                </div>

                <div className="bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-xs text-slate-700">
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-semibold">Curso:</span>
                    <span className="font-bold text-slate-900">{courseSecurityModal.course.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-semibold">Código:</span>
                    <span className="font-mono font-bold text-slate-800">{courseSecurityModal.course.code || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-semibold">Turmas Inativas/Encerradas:</span>
                    <span className="font-bold">{courseSecurityModal.safety.inactiveClassesCount}</span>
                  </div>
                </div>

                <p className="text-[11px] text-rose-700 bg-rose-50 p-2.5 border border-rose-200 text-left font-medium leading-snug">
                  <strong>Atenção:</strong> A exclusão definitiva removerá este curso do catálogo acadêmico institucional. Esta ação é irreversível.
                </p>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setCourseSecurityModal(null)}
                    disabled={isProcessingSecurityAction}
                    title="Cancelar e manter o curso no catálogo"
                    className={cn("flex-1 px-4 py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider", SYS_BTN.cancel)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(courseSecurityModal.course.id)}
                    disabled={isProcessingSecurityAction}
                    title="Confirmar exclusão definitiva do curso"
                    className={cn("flex-1 px-4 py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider", SYS_BTN.deleteConfirm)}
                  >
                    {isProcessingSecurityAction ? 'Excluindo...' : 'Confirmar Exclusão'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
