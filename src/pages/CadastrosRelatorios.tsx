import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { 
  FileText, 
  Printer, 
  Download, 
  Users, 
  GraduationCap, 
  BookOpen, 
  Layers, 
  ArrowDownAZ,
  ArrowDown01,
  School,
  AlertCircle,
  X,
  History
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { fetchAll, getInstitutionSettings } from '../lib/database';
import { DEFAULT_LOGO } from '../lib/default-logo';
import { drawStandardReportHeader, drawStandardReportFooter } from '../lib/pdfReportHelper';
import { FooterWhatsAppIcon } from '../components/print/StandardPrintLayout';
import { cn, detectSubjectSemester, isInstitutionPhoneWhatsapp } from '../lib/utils';
import { SYS_BTN } from '../lib/buttonStyles';
import { PageHeader } from '../components/PageHeader';
import { Student, Teacher, Course, Class, Subject, Enrollment } from '../types';
import { useUnits } from '../contexts/UnitContext';
import { getItemUnitId, isItemInUnit, isTeacherAssignedToUnit } from '../lib/unitService';
import { normalizeClassStatus } from '../lib/classFiltering';
import { buildDerivedAcademicHistory, DerivedClassHistoryEntry } from '../lib/academicHistory';

type ReportTab = 'alunos' | 'professores' | 'cursos' | 'turmas' | 'disciplinas' | 'historico';
type ReportStatusFilter = 'Todos' | 'Ativo' | 'Inativo' | 'Encerrada';
type StudentSortBy = 'alphabetical' | 'numeric';

interface StudentRowItem {
  type: 'header' | 'student';
  turmaName?: string;
  count?: number;
  student?: Student;
  rowNumber?: number;
}

function formatDisplayPhone(phone?: string) {
  if (!phone) return '---';
  const clean = phone.replace(/\D/g, '');
  if (clean.length === 11) {
    return `(${clean.slice(0, 2)}) ${clean.slice(2, 7)}-${clean.slice(7)}`;
  }
  if (clean.length === 10) {
    return `(${clean.slice(0, 2)}) ${clean.slice(2, 6)}-${clean.slice(6)}`;
  }
  if (clean.length === 12 && clean.startsWith('0')) {
    const d = clean.slice(1);
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }
  return phone;
}

// Standard Institutional Header (Identical on EVERY page)
function StandardReportHeader({
  inst,
  title,
  filterText
}: {
  inst: any;
  title: string;
  filterText: string;
}) {
  return (
    <div className="shrink-0">
      {/* Institutional Top: Logo + Diocese + Escola + Subtítulo */}
      <div className="flex items-center gap-4 mb-2 pb-2 border-b-2 border-slate-900">
        <div className="flex-shrink-0 w-20 h-20 max-h-20 max-w-20 flex items-center justify-center">
          <img
            src={inst?.logo_url || DEFAULT_LOGO}
            className="w-full h-full object-contain max-h-20 max-w-20"
            referrerPolicy="no-referrer"
            alt="Brasão Diocesano"
          />
        </div>
        <div className="flex-1 flex flex-col justify-center">
          <p className="text-[8.5pt] font-extrabold tracking-[0.2em] text-slate-600 uppercase leading-none mb-1">
            {inst?.city_uf ? `DIOCESE DE ${inst.city_uf.split('/')[0].toUpperCase()}` : (inst?.diocese_name || 'DIOCESE DE GUARULHOS')}
          </p>
          <h1 className="text-[14.5pt] font-black uppercase tracking-tight text-slate-950 leading-tight">
            {inst?.name || 'ESCOLA DIOCESANA DE MINISTÉRIOS'}
          </h1>
          <p className="text-[9pt] font-bold text-slate-600 tracking-wider uppercase mt-1">
            {inst?.subtitle || 'PE. JOSÉ FERNANDO DE BRITO'}
          </p>
        </div>
      </div>

      {/* Centered Document Title with standard underline */}
      <div className="text-center mt-3 mb-2">
        <h2 className="text-[12pt] font-black uppercase tracking-[0.25em] text-slate-900 border-b-2 border-slate-900 pb-1 px-8 inline-block">
          {title}
        </h2>
      </div>

      {/* Context Metadata Line */}
      <div className="flex justify-between items-center text-[7pt] font-bold text-slate-600 mb-2 uppercase">
        <span className="truncate max-w-[70%]">{filterText}</span>
        <span className="shrink-0">EMISSÃO: {new Date().toLocaleDateString('pt-BR')}</span>
      </div>
    </div>
  );
}

// Standard Institutional Footer (Identical on EVERY page, with exact typography and casing from Configurações / Geral)
function StandardReportFooter({
  inst,
  pageNumber,
  totalPages
}: {
  inst: any;
  pageNumber: number;
  totalPages: number;
}) {
  const address = inst?.address || 'Av. Venus, 195 - Itapegica';
  const cep = inst?.cep || '07044-170';
  const cityUf = inst?.city_uf || 'Guarulhos/SP';
  const phone = inst?.phone || '(11) 2421-2935';
  const secretary = inst?.secretary || 'quarta a sexta-feira das 14h às 18h';
  const email = (inst?.email || 'email@email.com.br').toLowerCase();
  const hasWhatsapp = isInstitutionPhoneWhatsapp(inst);

  return (
    <div className="mt-auto pt-2 shrink-0">
      <div className="border-t-2 border-slate-900 pt-2 pb-0 flex justify-between items-start text-slate-900 text-[7pt]">
        {/* Coluna Esquerda: Endereço, CEP / Cidade e Telefone (grafia e estilo idênticos ao cadastro em Configurações) */}
        <div className="flex-1 space-y-0.5 font-bold">
          <p className="leading-tight">
            {address}
          </p>
          <p className="leading-tight">
            CEP: {cep} - {cityUf}
          </p>
          <p className="leading-tight pt-0.5 inline-flex items-center gap-1">
            <span>Telefone: {phone}</span>
            {hasWhatsapp && <FooterWhatsAppIcon className="w-[10px] h-[10px]" />}
          </p>
        </div>

        {/* Coluna Direita: Atendimento Secretaria, Horários e E-mail / Página */}
        <div className="text-right max-w-[380px] leading-tight text-slate-900 font-bold text-[7pt] space-y-0.5 pr-1">
          <p className="uppercase underline underline-offset-2 mb-0.5">Atendimento Secretaria:</p>
          <p className="whitespace-pre-line text-[7pt] leading-tight font-bold">{secretary}</p>
          <p className="text-[7pt] pt-0.5 font-bold">
            {email}  •  Página {pageNumber} de {totalPages}
          </p>
        </div>
      </div>
    </div>
  );
}

export function CadastrosRelatorios() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { selectedUnitId, activeUnits, getUnitName } = useUnits();

  // Helper to parse values from URL searchParams (returns null when no tab is pre-selected)
  const parseTab = (params: URLSearchParams): ReportTab | null => {
    const t = params.get('tab');
    if (t === 'alunos' || t === 'professores' || t === 'cursos' || t === 'turmas' || t === 'disciplinas' || t === 'historico') {
      return t;
    }
    return null;
  };

  const parseStatus = (params: URLSearchParams): ReportStatusFilter => {
    const s = params.get('status')?.toLowerCase();
    if (s === 'todos') return 'Todos';
    if (s === 'inativo') return 'Inativo';
    if (s === 'encerrada' || s === 'concluída' || s === 'concluida') return 'Encerrada';
    if (s === 'ativo') return 'Ativo';
    return 'Ativo';
  };

  const parseSemester = (params: URLSearchParams): string => {
    const sem = params.get('semester') || params.get('semestre');
    if (!sem) return 'all';
    if (sem === '1' || sem.includes('1')) return '1';
    if (sem === '2' || sem.includes('2')) return '2';
    return 'all';
  };

  const parseClassId = (params: URLSearchParams): string => {
    return params.get('class_id') || params.get('turma') || 'all';
  };

  const parseYear = (params: URLSearchParams): string => {
    return params.get('year') || params.get('ano') || 'all';
  };

  const parseSubjectId = (params: URLSearchParams): string => {
    return params.get('subject_id') || params.get('disciplina') || 'all';
  };

  const parseCourseId = (params: URLSearchParams): string => {
    return params.get('course_id') || params.get('curso') || 'all';
  };

  const parseStudentSort = (params: URLSearchParams): StudentSortBy => {
    const s = params.get('sort');
    if (s === 'numeric') return 'numeric';
    return 'alphabetical';
  };

  const parseSortByTurma = (params: URLSearchParams): boolean => {
    const g = params.get('group_by_turma');
    if (g === 'false') return false;
    return true;
  };

  // State initialized directly from searchParams
  const [activeTab, setActiveTab] = useState<ReportTab | null>(() => parseTab(searchParams));
  const [statusFilter, setStatusFilter] = useState<ReportStatusFilter>(() => parseStatus(searchParams));
  const [selectedClassId, setSelectedClassId] = useState<string>(() => parseClassId(searchParams));
  const [selectedCourseId, setSelectedCourseId] = useState<string>(() => parseCourseId(searchParams));
  const [selectedSemester, setSelectedSemester] = useState<string>(() => parseSemester(searchParams));
  const [selectedYear, setSelectedYear] = useState<string>(() => parseYear(searchParams));
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(() => parseSubjectId(searchParams));
  const [studentSortBy, setStudentSortBy] = useState<StudentSortBy>(() => parseStudentSort(searchParams));
  const [sortByTurma, setSortByTurma] = useState<boolean>(() => parseSortByTurma(searchParams));

  // Data states
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [attendances, setAttendances] = useState<any[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('all');
  const [inst, setInst] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(() => setNotification(null), 5000);
    return () => clearTimeout(timer);
  }, [notification]);

  // Sync state whenever searchParams changes (e.g. navigation from other modules)
  useEffect(() => {
    const newTab = parseTab(searchParams);
    setActiveTab(newTab);

    if (searchParams.has('status')) {
      setStatusFilter(parseStatus(searchParams));
    }
    if (searchParams.has('semester') || searchParams.has('semestre')) {
      setSelectedSemester(parseSemester(searchParams));
    }
    if (searchParams.has('class_id') || searchParams.has('turma')) {
      setSelectedClassId(parseClassId(searchParams));
    }
    if (searchParams.has('year') || searchParams.has('ano')) {
      setSelectedYear(parseYear(searchParams));
    }
    if (searchParams.has('subject_id') || searchParams.has('disciplina')) {
      setSelectedSubjectId(parseSubjectId(searchParams));
    }
    if (searchParams.has('course_id') || searchParams.has('curso')) {
      setSelectedCourseId(parseCourseId(searchParams));
    }
    if (searchParams.has('sort')) {
      setStudentSortBy(parseStudentSort(searchParams));
    }
    if (searchParams.has('group_by_turma')) {
      setSortByTurma(parseSortByTurma(searchParams));
    }
  }, [searchParams]);

  // Load database entities & institution configuration
  useEffect(() => {
    async function loadAllData() {
      setLoading(true);
      try {
        const [
          studentsData,
          teachersData,
          coursesData,
          classesData,
          subjectsData,
          enrollmentsData,
          instData,
          assessmentsData,
          gradesData,
          attendancesData,
          calendarEventsData
        ] = await Promise.all([
          fetchAll('students', '*', 'name', true),
          fetchAll('teachers', '*', 'name', true),
          fetchAll('courses', '*', 'name', true),
          fetchAll('classes', '*', 'name', true),
          fetchAll('subjects', '*', 'name', true),
          fetchAll('enrollments').catch(() => []),
          getInstitutionSettings().catch(() => null),
          fetchAll('assessments').catch(() => []),
          fetchAll('grades').catch(() => []),
          fetchAll('attendances').catch(() => []),
          fetchAll('calendar_events').catch(() => [])
        ]);

        setStudents(studentsData || []);
        setTeachers(teachersData || []);
        setCourses(coursesData || []);
        setClasses(classesData || []);
        setSubjects(subjectsData || []);
        setEnrollments(enrollmentsData || []);
        setAssessments(assessmentsData || []);
        setGrades(gradesData || []);
        setAttendances(attendancesData || []);
        setCalendarEvents(calendarEventsData || []);
        if (instData) {
          setInst(instData);
        }
      } catch (err) {
        console.error('Erro ao carregar dados para relatórios cadastrais:', err);
      } finally {
        setLoading(false);
      }
    }
    loadAllData();

    // Sincroniza em tempo real caso as configurações da instituição sejam editadas em Configurações > Geral
    const handleInstUpdate = async () => {
      try {
        const updated = await getInstitutionSettings();
        if (updated) setInst(updated);
      } catch (e) {}
    };
    window.addEventListener('institution-updated', handleInstUpdate);
    return () => {
      window.removeEventListener('institution-updated', handleInstUpdate);
    };
  }, []);

  // Sync tab with URL
  const handleTabChange = (tab: ReportTab) => {
    setActiveTab(tab);
    // Reset specific filters for the new tab, preserving current status
    setSelectedClassId('all');
    setSelectedCourseId('all');
    setSelectedSemester('all');
    setSelectedYear('all');
    setSelectedSubjectId('all');
    setSearchParams({ tab, status: statusFilter });
  };

  const handleStatusFilterChange = (st: ReportStatusFilter) => {
    setStatusFilter(st);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('status', st);
      return next;
    }, { replace: true });
  };

  const handleClassFilterChange = (val: string) => {
    setSelectedClassId(val);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (val === 'all') next.delete('class_id');
      else next.set('class_id', val);
      return next;
    }, { replace: true });
  };

  const handleYearFilterChange = (val: string) => {
    setSelectedYear(val);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (val === 'all') next.delete('year');
      else next.set('year', val);
      return next;
    }, { replace: true });
  };

  const handleSemesterFilterChange = (val: string) => {
    setSelectedSemester(val);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (val === 'all') next.delete('semester');
      else next.set('semester', val);
      return next;
    }, { replace: true });
  };

  const handleSubjectFilterChange = (val: string) => {
    setSelectedSubjectId(val);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (val === 'all') next.delete('subject_id');
      else next.set('subject_id', val);
      return next;
    }, { replace: true });
  };

  const handleCourseFilterChange = (val: string) => {
    setSelectedCourseId(val);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (val === 'all') next.delete('course_id');
      else next.set('course_id', val);
      return next;
    }, { replace: true });
  };

  const handleStudentSortChange = (sort: StudentSortBy) => {
    setStudentSortBy(sort);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (sort === 'alphabetical') next.delete('sort');
      else next.set('sort', sort);
      return next;
    }, { replace: true });
  };

  const handleSortByTurmaChange = () => {
    const nextVal = !sortByTurma;
    setSortByTurma(nextVal);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (nextVal) next.delete('group_by_turma');
      else next.set('group_by_turma', 'false');
      return next;
    }, { replace: true });
  };

  // Helper: Case-insensitive robust status matching
  const matchesStatus = (itemStatus?: string, filter?: string) => {
    if (!filter || filter === 'Todos') return true;
    if (filter === 'Encerrada') {
      return normalizeClassStatus(itemStatus) === 'Encerrada';
    }
    const s = (itemStatus || 'Ativo').trim().toLowerCase();
    return s === filter.trim().toLowerCase();
  };

  // Helper: Resolve effective class ID for student (from direct class_id or active enrollment)
  const getStudentEffectiveClassId = (s: Student): string => {
    if (s.class_id && classes.some(c => c.id === s.class_id)) {
      return s.class_id;
    }
    const enr = enrollments.find(e => 
      e.student_id === s.id && 
      (e.status || 'Ativo').toLowerCase() === 'ativo' && 
      classes.some(c => c.id === e.class_id)
    );
    return enr?.class_id || s.class_id || '';
  };

  // Unit-scoped base datasets (enforces active/restricted polo across all tabs, counters, dropdowns and PDFs)
  const unitClasses = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return classes;
    return classes.filter(c => isItemInUnit(getItemUnitId(c), selectedUnitId, activeUnits));
  }, [classes, selectedUnitId, activeUnits]);

  const unitStudents = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return students;
    return students.filter(s => {
      const directUnit = getItemUnitId(s);
      if (directUnit) return isItemInUnit(directUnit, selectedUnitId, activeUnits);
      const effClassId = getStudentEffectiveClassId(s);
      const effClass = classes.find(c => c.id === effClassId);
      return isItemInUnit(effClass ? getItemUnitId(effClass) : undefined, selectedUnitId, activeUnits);
    });
  }, [students, classes, enrollments, selectedUnitId, activeUnits]);

  const unitTeachers = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return teachers;
    return teachers.filter(t => isTeacherAssignedToUnit(t, selectedUnitId, activeUnits, classes));
  }, [teachers, classes, selectedUnitId, activeUnits]);

  const unitCourses = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return courses;
    return courses.filter(c => {
      const cUnit = getItemUnitId(c);
      if (cUnit === 'all' || cUnit === 'todas') return true;
      if (cUnit && isItemInUnit(cUnit, selectedUnitId, activeUnits)) return true;
      const hasClassInUnit = unitClasses.some(cls =>
        (cls.course && c.name && cls.course.trim().toLowerCase() === c.name.trim().toLowerCase()) ||
        (cls as any).course_id === c.id
      );
      if (hasClassInUnit) return true;
      if (!cUnit) return isItemInUnit('matriz', selectedUnitId, activeUnits);
      return false;
    });
  }, [courses, unitClasses, selectedUnitId, activeUnits]);

  const unitSubjects = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return subjects;
    return subjects.filter(s => {
      const sUnit = getItemUnitId(s) || 'matriz';
      return sUnit === 'all' || sUnit === 'todas' || isItemInUnit(sUnit, selectedUnitId, activeUnits);
    });
  }, [subjects, selectedUnitId, activeUnits]);

  // Reset selected class/course filter if active unit changes and the selection is outside unit scope
  useEffect(() => {
    if (selectedClassId !== 'all' && !unitClasses.some(c => c.id === selectedClassId)) {
      setSelectedClassId('all');
    }
    if (selectedCourseId !== 'all' && !unitCourses.some(c => c.id === selectedCourseId)) {
      setSelectedCourseId('all');
    }
  }, [selectedUnitId, unitClasses, unitCourses, selectedClassId, selectedCourseId]);

  // Filtered Alunos: Responde com rigor aos filtros de Unidade, Status, Turma e Ano
  const filteredStudents = useMemo(() => {
    return unitStudents.filter(s => {
      if (!matchesStatus(s.status, statusFilter)) return false;
      
      const effClassId = getStudentEffectiveClassId(s);
      if (selectedClassId !== 'all' && effClassId !== selectedClassId) return false;
      
      if (selectedYear !== 'all') {
        const cls = unitClasses.find(c => c.id === effClassId);
        const matchClassYear = cls?.year === selectedYear;
        const matchRegYear = s.registration_number?.endsWith(`/${selectedYear}`);
        if (!matchClassYear && !matchRegYear) return false;
      }
      return true;
    });
  }, [unitStudents, statusFilter, selectedClassId, selectedYear, unitClasses, enrollments]);

  // Sorted Alunos (Ordem Alfabética ou Numérica por Matrícula)
  const sortedStudents = useMemo(() => {
    const list = [...filteredStudents];
    if (studentSortBy === 'numeric') {
      return list.sort((a, b) => {
        const regA = (a.registration_number || '').trim();
        const regB = (b.registration_number || '').trim();
        return regA.localeCompare(regB, undefined, { numeric: true, sensitivity: 'base' });
      });
    } else {
      return list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
    }
  }, [filteredStudents, studentSortBy]);

  // Generate unified list of rows for Alunos: separated by Turma or continuous
  const studentItems = useMemo<StudentRowItem[]>(() => {
    let seq = 1;
    if (sortByTurma && selectedClassId === 'all') {
      const items: StudentRowItem[] = [];
      
      // Order classes by name
      const sortedClasses = [...unitClasses].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
      
      sortedClasses.forEach(cls => {
        const clsStudents = sortedStudents.filter(s => getStudentEffectiveClassId(s) === cls.id);
        if (clsStudents.length > 0) {
          items.push({
            type: 'header',
            turmaName: cls.name,
            count: clsStudents.length
          });
          clsStudents.forEach(s => {
            items.push({ type: 'student', student: s, rowNumber: seq++ });
          });
        }
      });

      const unallocated = sortedStudents.filter(s => {
        const effId = getStudentEffectiveClassId(s);
        return !effId || !unitClasses.some(c => c.id === effId);
      });
      if (unallocated.length > 0) {
        items.push({
          type: 'header',
          turmaName: 'ALUNOS NÃO ALOCADOS EM TURMA',
          count: unallocated.length
        });
        unallocated.forEach(s => {
          items.push({ type: 'student', student: s, rowNumber: seq++ });
        });
      }

      return items;
    } else {
      return sortedStudents.map(s => ({ type: 'student', student: s, rowNumber: seq++ }));
    }
  }, [sortByTurma, selectedClassId, unitClasses, sortedStudents, enrollments]);

  // Calibrate exact rows per sheet to fill the A4 page without large empty gaps
  const ROWS_PER_PAGE = 37;

  // Chunk studentItems into standardized A4 sheets
  const studentSheets = useMemo(() => {
    if (studentItems.length === 0) {
      return [{
        sheetIndex: 1,
        totalSheets: 1,
        items: [] as StudentRowItem[]
      }];
    }

    const totalSheets = Math.ceil(studentItems.length / ROWS_PER_PAGE);
    const sheets = [];

    for (let i = 0; i < totalSheets; i++) {
      sheets.push({
        sheetIndex: i + 1,
        totalSheets,
        items: studentItems.slice(i * ROWS_PER_PAGE, (i + 1) * ROWS_PER_PAGE)
      });
    }

    return sheets;
  }, [studentItems]);

  // Filtered Professores: Responde com rigor aos filtros de Unidade, Status, Disciplina e Semestre
  const filteredTeachers = useMemo(() => {
    return unitTeachers.filter(t => {
      if (!matchesStatus(t.status, statusFilter)) return false;
      if (selectedSubjectId !== 'all' && !t.subject_ids?.includes(selectedSubjectId)) return false;
      if (selectedSemester !== 'all') {
        const teacherSubjects = unitSubjects.filter(s => t.subject_ids?.includes(s.id));
        const matchesSem = teacherSubjects.some(s => detectSubjectSemester(s).includes(selectedSemester));
        if (!matchesSem) return false;
      }
      return true;
    });
  }, [unitTeachers, statusFilter, selectedSubjectId, selectedSemester, unitSubjects]);

  // Professores sheets
  const teacherSheets = useMemo(() => {
    if (filteredTeachers.length === 0) return [{ sheetIndex: 1, totalSheets: 1, items: [] as Teacher[] }];
    const totalSheets = Math.ceil(filteredTeachers.length / ROWS_PER_PAGE);
    const sheets = [];
    for (let i = 0; i < totalSheets; i++) {
      sheets.push({
        sheetIndex: i + 1,
        totalSheets,
        items: filteredTeachers.slice(i * ROWS_PER_PAGE, (i + 1) * ROWS_PER_PAGE)
      });
    }
    return sheets;
  }, [filteredTeachers]);

  // Filtered Cursos: Responde com rigor aos filtros de Unidade e Status
  const filteredCourses = useMemo(() => {
    return unitCourses.filter(c => {
      if (!matchesStatus(c.status, statusFilter)) return false;
      return true;
    });
  }, [unitCourses, statusFilter]);

  // Cursos sheets
  const courseSheets = useMemo(() => {
    if (filteredCourses.length === 0) return [{ sheetIndex: 1, totalSheets: 1, items: [] as Course[] }];
    const totalSheets = Math.ceil(filteredCourses.length / ROWS_PER_PAGE);
    const sheets = [];
    for (let i = 0; i < totalSheets; i++) {
      sheets.push({
        sheetIndex: i + 1,
        totalSheets,
        items: filteredCourses.slice(i * ROWS_PER_PAGE, (i + 1) * ROWS_PER_PAGE)
      });
    }
    return sheets;
  }, [filteredCourses]);

  // Filtered Turmas: Responde com rigor aos filtros de Unidade, Status, Ano Letivo e Curso
  const filteredClasses = useMemo(() => {
    return unitClasses.filter(cls => {
      if (!matchesStatus(cls.status, statusFilter)) return false;
      if (selectedYear !== 'all' && cls.year !== selectedYear) return false;
      if (selectedCourseId !== 'all') {
        const targetCourse = unitCourses.find(c => c.id === selectedCourseId);
        const matchesCourse = cls.course === targetCourse?.name || (cls as any).course_id === selectedCourseId;
        if (!matchesCourse) return false;
      }
      return true;
    });
  }, [unitClasses, statusFilter, selectedYear, selectedCourseId, unitCourses]);

  // Turmas sheets
  const classSheets = useMemo(() => {
    if (filteredClasses.length === 0) return [{ sheetIndex: 1, totalSheets: 1, items: [] as Class[] }];
    const totalSheets = Math.ceil(filteredClasses.length / ROWS_PER_PAGE);
    const sheets = [];
    for (let i = 0; i < totalSheets; i++) {
      sheets.push({
        sheetIndex: i + 1,
        totalSheets,
        items: filteredClasses.slice(i * ROWS_PER_PAGE, (i + 1) * ROWS_PER_PAGE)
      });
    }
    return sheets;
  }, [filteredClasses]);

  // Filtered Disciplinas: Responde com rigor aos filtros de Unidade, Status, Semestre e Ano
  const filteredSubjects = useMemo(() => {
    return unitSubjects.filter(s => {
      if (!matchesStatus(s.status, statusFilter)) return false;
      if (selectedSemester !== 'all') {
        const sem = detectSubjectSemester(s);
        if (!sem.includes(selectedSemester)) return false;
      }
      if (selectedYear !== 'all' && s.year !== selectedYear) return false;
      return true;
    });
  }, [unitSubjects, statusFilter, selectedSemester, selectedYear]);

  // Disciplinas sheets
  const subjectSheets = useMemo(() => {
    if (filteredSubjects.length === 0) return [{ sheetIndex: 1, totalSheets: 1, items: [] as Subject[] }];
    const totalSheets = Math.ceil(filteredSubjects.length / ROWS_PER_PAGE);
    const sheets = [];
    for (let i = 0; i < totalSheets; i++) {
      sheets.push({
        sheetIndex: i + 1,
        totalSheets,
        items: filteredSubjects.slice(i * ROWS_PER_PAGE, (i + 1) * ROWS_PER_PAGE)
      });
    }
    return sheets;
  }, [filteredSubjects]);

  // Histórico Acadêmico Consolidado (snapshots imutáveis + registros derivados)
  const derivedHistory = useMemo(() => {
    return buildDerivedAcademicHistory({
      classes: unitClasses,
      subjects: unitSubjects,
      teachers: unitTeachers,
      enrollments,
      assessments,
      grades,
      attendances,
      calendarEvents
    });
  }, [unitClasses, unitSubjects, unitTeachers, enrollments, assessments, grades, attendances, calendarEvents]);

  const filteredHistoryEntries = useMemo(() => {
    return derivedHistory.entries.filter((entry) => {
      if (statusFilter !== 'Todos' && !matchesStatus(entry.status, statusFilter)) return false;
      if (selectedYear !== 'all' && entry.academicYear !== selectedYear) return false;
      if (selectedClassId !== 'all' && entry.classId !== selectedClassId) return false;
      if (selectedCourseId !== 'all') {
        const targetCourse = unitCourses.find(c => c.id === selectedCourseId);
        if (targetCourse && (entry.courseName || '').trim().toLowerCase() !== (targetCourse.name || '').trim().toLowerCase()) {
          return false;
        }
      }
      if (selectedTeacherId !== 'all') {
        const hasTeacher = entry.slots.some(sl => String(sl.teacher_id || '') === String(selectedTeacherId));
        if (!hasTeacher) return false;
      }
      return true;
    });
  }, [derivedHistory.entries, statusFilter, selectedYear, selectedClassId, selectedCourseId, selectedTeacherId, unitCourses]);

  const historySheets = useMemo(() => {
    const PER_SHEET = 14;
    if (filteredHistoryEntries.length === 0) {
      return [{ sheetIndex: 1, totalSheets: 1, items: [] as DerivedClassHistoryEntry[] }];
    }
    const totalSheets = Math.ceil(filteredHistoryEntries.length / PER_SHEET);
    const sheets = [];
    for (let i = 0; i < totalSheets; i++) {
      sheets.push({
        sheetIndex: i + 1,
        totalSheets,
        items: filteredHistoryEntries.slice(i * PER_SHEET, (i + 1) * PER_SHEET)
      });
    }
    return sheets;
  }, [filteredHistoryEntries]);

  // Report Title and Metadata
  const reportConfig = useMemo(() => {
    if (!activeTab) return null;
    const unitPart = selectedUnitId && selectedUnitId !== 'all' ? `POLO: ${getUnitName(selectedUnitId).toUpperCase()}  •  ` : '';
    switch (activeTab) {
      case 'alunos': {
        const orderLabel = studentSortBy === 'numeric' ? 'NUMÉRICA (MATRÍCULA)' : 'ALFABÉTICA (A-Z)';
        const turmaLabel = sortByTurma ? 'SEPARADO POR TURMA' : 'LISTAGEM GERAL';
        const yearPart = selectedYear !== 'all' ? `  •  ANO: ${selectedYear}` : '';
        return {
          title: 'RELAÇÃO GERAL DE ALUNOS',
          totalLabel: 'Total de Alunos',
          count: filteredStudents.length,
          filterText: `${unitPart}STATUS: ${statusFilter.toUpperCase()}  •  TURMA: ${selectedClassId === 'all' ? 'TODAS' : (unitClasses.find(c => c.id === selectedClassId)?.name?.toUpperCase() || 'ESPECÍFICA')}${yearPart}  •  ORDEM: ${orderLabel}  •  ${turmaLabel}`
        };
      }
      case 'professores': {
        const semPart = selectedSemester !== 'all' ? `  •  SEMESTRE: ${selectedSemester}º SEM` : '';
        return {
          title: 'RELAÇÃO DE CORPO DOCENTE',
          totalLabel: 'Total de Professores',
          count: filteredTeachers.length,
          filterText: `${unitPart}STATUS: ${statusFilter.toUpperCase()}  •  DISCIPLINA: ${selectedSubjectId === 'all' ? 'TODAS' : (unitSubjects.find(s => s.id === selectedSubjectId)?.name?.toUpperCase() || 'ESPECÍFICA')}${semPart}`
        };
      }
      case 'cursos':
        return {
          title: 'RELAÇÃO DE CURSOS',
          totalLabel: 'Total de Cursos',
          count: filteredCourses.length,
          filterText: `${unitPart}STATUS: ${statusFilter.toUpperCase()}`
        };
      case 'turmas': {
        const coursePart = selectedCourseId !== 'all' ? `  •  CURSO: ${(unitCourses.find(c => c.id === selectedCourseId)?.name || 'ESPECÍFICO').toUpperCase()}` : '';
        return {
          title: 'RELAÇÃO DE TURMAS',
          totalLabel: 'Total de Turmas',
          count: filteredClasses.length,
          filterText: `${unitPart}STATUS: ${statusFilter.toUpperCase()}  •  ANO LETIVO: ${selectedYear === 'all' ? 'TODOS' : selectedYear}${coursePart}`
        };
      }
      case 'disciplinas': {
        const yearPart = selectedYear !== 'all' ? `  •  ANO: ${selectedYear}` : '';
        return {
          title: 'RELAÇÃO DE DISCIPLINAS',
          totalLabel: 'Total de Disciplinas',
          count: filteredSubjects.length,
          filterText: `${unitPart}STATUS: ${statusFilter.toUpperCase()}  •  SEMESTRE: ${selectedSemester === 'all' ? 'TODOS' : `${selectedSemester}º SEMESTRE`}${yearPart}`
        };
      }
      case 'historico': {
        const coursePart = selectedCourseId !== 'all' ? `  •  CURSO: ${(unitCourses.find(c => c.id === selectedCourseId)?.name || 'ESPECÍFICO').toUpperCase()}` : '';
        const teacherPart = selectedTeacherId !== 'all' ? `  •  DOCENTE: ${(unitTeachers.find(t => t.id === selectedTeacherId)?.name || 'ESPECÍFICO').toUpperCase()}` : '';
        return {
          title: 'HISTÓRICO ACADÊMICO CONSOLIDADO',
          totalLabel: 'Total de Registros',
          count: filteredHistoryEntries.length,
          filterText: `${unitPart}ANO: ${selectedYear === 'all' ? 'TODOS' : selectedYear}${coursePart}${teacherPart}`
        };
      }
    }
  }, [activeTab, selectedUnitId, getUnitName, statusFilter, selectedClassId, selectedSubjectId, selectedYear, selectedSemester, selectedCourseId, selectedTeacherId, studentSortBy, sortByTurma, filteredStudents.length, filteredTeachers.length, filteredCourses.length, filteredClasses.length, filteredSubjects.length, filteredHistoryEntries.length, unitClasses, unitSubjects, unitCourses, unitTeachers]);

  // Action: Print native HTML (window.print())
  const handlePrintHTML = () => {
    if (!activeTab) return;
    window.print();
  };

  // Action: Export PDF via jsPDF with AutoTable and Aspect-Ratio Corrected Header
  const handleExportPDF = () => {
    if (!activeTab || !reportConfig) return;
    try {
      const doc = new jsPDF();
      const margin = 15;

      if (activeTab === 'alunos') {
        const startY = drawStandardReportHeader(doc, inst, reportConfig.title, reportConfig.filterText, margin);
        const body: any[] = [];
        let seq = 1;

        if (sortByTurma && selectedClassId === 'all') {
          // Grouped by class with section banners
          const sortedClasses = [...unitClasses].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
          sortedClasses.forEach(cls => {
            const clsStudents = sortedStudents.filter(s => getStudentEffectiveClassId(s) === cls.id);
            if (clsStudents.length > 0) {
              body.push([{
                content: `TURMA: ${cls.name.toUpperCase()} (${clsStudents.length} ALUNOS)`,
                colSpan: 6,
                styles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold', fontSize: 7.5 }
              }]);
              clsStudents.forEach(s => {
                body.push([
                  seq++,
                  s.registration_number || '---',
                  s.name.toUpperCase(),
                  cls.name.toUpperCase(),
                  formatDisplayPhone(s.phone_mobile || s.phone_residential),
                  s.status || 'Ativo'
                ]);
              });
            }
          });

          const unallocated = sortedStudents.filter(s => {
            const effId = getStudentEffectiveClassId(s);
            return !effId || !unitClasses.some(c => c.id === effId);
          });
          if (unallocated.length > 0) {
            body.push([{
              content: `ALUNOS NÃO ALOCADOS EM TURMA (${unallocated.length} ALUNOS)`,
              colSpan: 6,
              styles: { fillColor: [100, 116, 139], textColor: 255, fontStyle: 'bold', fontSize: 7.5 }
            }]);
            unallocated.forEach(s => {
              body.push([
                seq++,
                s.registration_number || '---',
                s.name.toUpperCase(),
                'NÃO ALOCADO',
                formatDisplayPhone(s.phone_mobile || s.phone_residential),
                s.status || 'Ativo'
              ]);
            });
          }
        } else {
          // Continuous single list
          sortedStudents.forEach(s => {
            const effId = getStudentEffectiveClassId(s);
            const cls = classes.find(c => c.id === effId);
            body.push([
              seq++,
              s.registration_number || '---',
              s.name.toUpperCase(),
              cls?.name?.toUpperCase() || 'NÃO ALOCADO',
              formatDisplayPhone(s.phone_mobile || s.phone_residential),
              s.status || 'Ativo'
            ]);
          });
        }

        autoTable(doc, {
          startY,
          head: [['Nº', 'MATRÍCULA', 'NOME DO ALUNO', 'TURMA', 'CONTATO', 'STATUS']],
          body,
          headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8, fontStyle: 'bold' },
          styles: { fontSize: 7, cellPadding: 2.2, font: 'helvetica' },
          columnStyles: {
            0: { cellWidth: 9, halign: 'center' },
            1: { cellWidth: 25 },
            2: { cellWidth: 64 },
            3: { cellWidth: 42 },
            4: { cellWidth: 25 },
            5: { cellWidth: 15, halign: 'center' }
          },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin, bottom: 25 }
        });
      } else {
        // Other tabs
        const startY = drawStandardReportHeader(doc, inst, reportConfig.title, reportConfig.filterText, margin);
        let head: string[][] = [];
        let body: any[][] = [];
        let columnStyles: any = {};

        if (activeTab === 'professores') {
          head = [['Nº', 'CÓD.', 'NOME DO PROFESSOR', 'E-MAIL', 'DISCIPLINAS', 'STATUS']];
          body = filteredTeachers.map((t, idx) => {
            const tSubList = subjects.filter(s => t.subject_ids?.includes(s.id));
            const subNames = tSubList.map(s => s.name).join(', ') || '---';
            return [
              idx + 1,
              t.code,
              t.name.toUpperCase(),
              t.email || '---',
              subNames,
              t.status || 'Ativo'
            ];
          });
          columnStyles = {
            0: { cellWidth: 9, halign: 'center' },
            1: { cellWidth: 15 },
            2: { cellWidth: 56 },
            3: { cellWidth: 43 },
            4: { cellWidth: 42 },
            5: { cellWidth: 15, halign: 'center' }
          };
        } else if (activeTab === 'cursos') {
          head = [['Nº', 'CÓD.', 'NOME DO CURSO', 'DURAÇÃO', 'STATUS']];
          body = filteredCourses.map((c, idx) => [
            idx + 1,
            c.code,
            c.name.toUpperCase(),
            c.duration_total || '---',
            c.status || 'Ativo'
          ]);
          columnStyles = {
            0: { cellWidth: 9, halign: 'center' },
            1: { cellWidth: 19 },
            2: { cellWidth: 94 },
            3: { cellWidth: 38 },
            4: { cellWidth: 20, halign: 'center' }
          };
        } else if (activeTab === 'turmas') {
          head = [['Nº', 'CÓD.', 'NOME DA TURMA', 'ANO', 'PERÍODO', 'DIAS', 'STATUS']];
          body = filteredClasses.map((c, idx) => [
            idx + 1,
            c.code,
            c.name.toUpperCase(),
            c.year || '---',
            c.period || '---',
            (c.days_of_week || []).join(', ') || '---',
            c.status || 'Ativo'
          ]);
          columnStyles = {
            0: { cellWidth: 9, halign: 'center' },
            1: { cellWidth: 18 },
            2: { cellWidth: 65 },
            3: { cellWidth: 18 },
            4: { cellWidth: 25 },
            5: { cellWidth: 30 },
            6: { cellWidth: 15, halign: 'center' }
          };
        } else if (activeTab === 'disciplinas') {
          head = [['Nº', 'CÓD.', 'NOME DA DISCIPLINA', 'ANO', 'SEM.', 'PROFESSOR', 'STATUS']];
          body = filteredSubjects.map((s, idx) => {
            const teacher = teachers.find(t => t.subject_ids?.includes(s.id));
            return [
              idx + 1,
              s.code || '---',
              s.name.toUpperCase(),
              s.year ? `${s.year}º Ano` : '---',
              s.semester || '1º Sem.',
              teacher?.name?.toUpperCase() || 'A DEFINIR',
              s.status || 'Ativo'
            ];
          });
          columnStyles = {
            0: { cellWidth: 9, halign: 'center' },
            1: { cellWidth: 17 },
            2: { cellWidth: 60 },
            3: { cellWidth: 19 },
            4: { cellWidth: 20 },
            5: { cellWidth: 40 },
            6: { cellWidth: 15, halign: 'center' }
          };
        } else if (activeTab === 'historico') {
          head = [['ANO', 'TURMA / CURSO', 'DISCIPLINAS E PROFESSORES', 'ALUNOS', 'AVAL./CHAM.', 'STATUS / ORIGEM']];
          body = filteredHistoryEntries.map((entry) => {
            const slotsText = entry.slots.length > 0
              ? entry.slots.map(sl => `${sl.subject_name}${sl.teacher_name ? ` (Prof. ${sl.teacher_name})` : ''}`).join('\n')
              : 'Sem grade registrada';
            return [
              entry.academicYear,
              `${entry.className}${entry.courseName ? `\n${entry.courseName}` : ''}`,
              slotsText,
              entry.studentsCount,
              `${entry.assessmentsCount} / ${entry.attendancesCount}`,
              `${entry.status}\n${entry.hasFrozenSnapshot ? 'Snapshot' : 'Derivado'}`
            ];
          });
          columnStyles = {
            0: { cellWidth: 14, halign: 'center' },
            1: { cellWidth: 38 },
            2: { cellWidth: 74 },
            3: { cellWidth: 14, halign: 'center' },
            4: { cellWidth: 18, halign: 'center' },
            5: { cellWidth: 22, halign: 'center' }
          };
        }

        autoTable(doc, {
          startY,
          head,
          body,
          headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8, fontStyle: 'bold' },
          styles: { fontSize: 7, cellPadding: 2.2, font: 'helvetica' },
          columnStyles,
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin, bottom: 25 }
        });
      }

      drawStandardReportFooter(doc, inst, margin);
      doc.save(`${reportConfig.title.replace(/\s+/g, '_')}_${new Date().getFullYear()}.pdf`);
    } catch (err) {
      console.error('Erro ao gerar PDF:', err);
      setNotification({ type: 'error', message: 'Erro ao exportar arquivo PDF. Tente a opção Imprimir Listagem.' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Actions Bar (Hidden in Print) */}
      <PageHeader
        title="Relatórios e Listagens de Cadastros"
        description="Impressão padronizada em papel A4 e exportação em alta resolução de todo o corpo acadêmico."
        icon={FileText}
      >
        {activeTab && (
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrintHTML}
              title="Imprimir a listagem atual em papel A4"
              className={cn(SYS_BTN.printPrimary, "px-4 py-2 rounded-lg font-bold text-xs uppercase tracking-wider flex items-center gap-2")}
            >
              <Printer size={15} />
              <span>Imprimir Listagem</span>
            </button>
            <button
              onClick={handleExportPDF}
              title="Gerar e baixar o relatório atual em formato PDF"
              className={cn(SYS_BTN.doc, "px-4 py-2 rounded-lg font-bold text-xs uppercase tracking-wider flex items-center gap-2")}
            >
              <Download size={15} />
              <span>Baixar PDF</span>
            </button>
          </div>
        )}
      </PageHeader>

      {/* Tabs Navigation (Hidden in Print) */}
      <div className="print:hidden flex items-center gap-1.5 p-1.5 bg-slate-200/70 rounded-xl overflow-x-auto">
        <button
          onClick={() => handleTabChange('alunos')}
          title="Gerar relatório e listagem cadastral de Alunos"
          className={cn(
            "px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer",
            activeTab === 'alunos'
              ? "bg-white text-slate-900 shadow-xs border border-slate-200/80"
              : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
          )}
        >
          <Users size={15} />
          <span>Alunos</span>
          <span className="px-1.5 py-0.2 bg-slate-100 text-slate-700 text-[10px] rounded-md font-mono">
            {unitStudents.length}
          </span>
        </button>

        <button
          onClick={() => handleTabChange('professores')}
          title="Gerar relatório e listagem do corpo docente"
          className={cn(
            "px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer",
            activeTab === 'professores'
              ? "bg-white text-slate-900 shadow-xs border border-slate-200/80"
              : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
          )}
        >
          <GraduationCap size={15} />
          <span>Professores</span>
          <span className="px-1.5 py-0.2 bg-slate-100 text-slate-700 text-[10px] rounded-md font-mono">
            {unitTeachers.length}
          </span>
        </button>

        <button
          onClick={() => handleTabChange('cursos')}
          title="Gerar relatório e listagem dos cursos cadastrados"
          className={cn(
            "px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer",
            activeTab === 'cursos'
              ? "bg-white text-slate-900 shadow-xs border border-slate-200/80"
              : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
          )}
        >
          <Layers size={15} />
          <span>Cursos</span>
          <span className="px-1.5 py-0.2 bg-slate-100 text-slate-700 text-[10px] rounded-md font-mono">
            {unitCourses.length}
          </span>
        </button>

        <button
          onClick={() => handleTabChange('turmas')}
          title="Gerar relatório e listagem das turmas acadêmicas"
          className={cn(
            "px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer",
            activeTab === 'turmas'
              ? "bg-white text-slate-900 shadow-xs border border-slate-200/80"
              : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
          )}
        >
          <School size={15} />
          <span>Turmas</span>
          <span className="px-1.5 py-0.2 bg-slate-100 text-slate-700 text-[10px] rounded-md font-mono">
            {unitClasses.length}
          </span>
        </button>

        <button
          onClick={() => handleTabChange('disciplinas')}
          title="Gerar relatório e listagem das disciplinas e cargas"
          className={cn(
            "px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer",
            activeTab === 'disciplinas'
              ? "bg-white text-slate-900 shadow-xs border border-slate-200/80"
              : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
          )}
        >
          <BookOpen size={15} />
          <span>Disciplinas</span>
          <span className="px-1.5 py-0.2 bg-slate-100 text-slate-700 text-[10px] rounded-md font-mono">
            {unitSubjects.length}
          </span>
        </button>

        <button
          onClick={() => handleTabChange('historico')}
          title="Consultar histórico consolidado por ano, curso, turma e professor"
          className={cn(
            "px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer",
            activeTab === 'historico'
              ? "bg-white text-slate-900 shadow-xs border border-slate-200/80"
              : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
          )}
        >
          <History size={15} />
          <span>Histórico Acadêmico</span>
          <span className="px-1.5 py-0.2 bg-slate-100 text-slate-700 text-[10px] rounded-md font-mono">
            {derivedHistory.entries.length}
          </span>
        </button>
      </div>

      {/* Empty clean state when no category has been selected */}
      {!activeTab && (
        <div className="print:hidden bg-white rounded-2xl border-2 border-dashed border-slate-200 p-10 sm:p-14 text-center flex flex-col items-center justify-center gap-3 shadow-2xs">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center">
            <FileText size={24} />
          </div>
          <div className="space-y-1 max-w-md">
            <h2 className="text-base font-bold text-slate-800">Selecione um relatório acima</h2>
            <p className="text-xs text-slate-500">
              Escolha entre Alunos, Professores, Cursos, Turmas, Disciplinas ou Histórico Acadêmico para visualizar os filtros e gerar a listagem em formato A4.
            </p>
          </div>
        </div>
      )}

      {/* Filter Controls Bar (Hidden in Print) */}
      {activeTab && reportConfig && (
      <div className="print:hidden bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3.5">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3 flex-wrap">
          {/* Status Buttons */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            <span className="text-[10px] font-bold text-slate-400 uppercase px-2">Status:</span>
            {((activeTab === 'turmas' || statusFilter === 'Encerrada')
              ? (['Todos', 'Ativo', 'Encerrada', 'Inativo'] as const)
              : (['Todos', 'Ativo', 'Inativo'] as const)
            ).map(st => (
              <button
                key={st}
                onClick={() => handleStatusFilterChange(st)}
                title={`Filtrar listagem por situação: ${st}`}
                className={cn(
                  "px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer",
                  statusFilter === st
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                {st}
              </button>
            ))}
          </div>

          {/* Alunos Specific Controls: Turma, Ano, Ordenação & Campo Chave Ordenar por Turma */}
          {activeTab === 'alunos' && (
            <>
              {/* Turma filter dropdown */}
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Turma:</span>
                <select
                  value={selectedClassId}
                  onChange={e => handleClassFilterChange(e.target.value)}
                  title="Filtrar alunos por turma específica"
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:ring-1 focus:ring-slate-400"
                >
                  <option value="all">Todas as Turmas</option>
                  {unitClasses.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              {/* Ano filter dropdown */}
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Ano:</span>
                <select
                  value={selectedYear}
                  onChange={e => handleYearFilterChange(e.target.value)}
                  title="Filtrar alunos pelo ano letivo da turma"
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:ring-1 focus:ring-slate-400"
                >
                  <option value="all">Todos os Anos</option>
                  {Array.from(new Set(unitClasses.map(c => c.year).filter(Boolean))).sort().map(yr => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
              </div>

              {/* Ordenação (Alfabética ou Numérica) */}
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase px-2">Ordem:</span>
                <button
                  type="button"
                  onClick={() => handleStudentSortChange('alphabetical')}
                  className={cn(
                    "px-2.5 py-1.5 text-xs font-bold rounded-md transition-all flex items-center gap-1.5 cursor-pointer",
                    studentSortBy === 'alphabetical'
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                  title="Ordenar por Nome em Ordem Alfabética (A-Z)"
                >
                  <ArrowDownAZ size={13} />
                  <span>Alfabética</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStudentSortChange('numeric')}
                  className={cn(
                    "px-2.5 py-1.5 text-xs font-bold rounded-md transition-all flex items-center gap-1.5 cursor-pointer",
                    studentSortBy === 'numeric'
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                  title="Ordenar por Número de Matrícula / Registro Crescente"
                >
                  <ArrowDown01 size={13} />
                  <span>Numérica</span>
                </button>
              </div>

              {/* Campo Chave: Ordenar por Turma (SIM / NÃO) */}
              {selectedClassId === 'all' && (
                <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-lg shrink-0">
                  <span className="text-[10px] font-bold text-slate-500 uppercase px-1.5 flex items-center gap-1">
                    <School size={12} className="text-slate-600" />
                    Ordenar por Turma:
                  </span>
                  <button
                    type="button"
                    onClick={handleSortByTurmaChange}
                    className={cn(
                      "px-3 py-1.5 text-xs font-bold rounded-md transition-all flex items-center gap-2 cursor-pointer shadow-xs",
                      sortByTurma
                        ? "bg-slate-900 text-white"
                        : "bg-white text-slate-600 hover:text-slate-900 border border-slate-200"
                    )}
                    title="Ativar/Desativar agrupamento e ordenação por Turma"
                  >
                    <span className={cn(
                      "w-2 h-2 rounded-full",
                      sortByTurma ? "bg-emerald-400" : "bg-slate-300"
                    )} />
                    <span>{sortByTurma ? "SIM (Separado por Turma)" : "NÃO (Lista Geral)"}</span>
                  </button>
                </div>
              )}
            </>
          )}

          {activeTab === 'professores' && (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Disciplina:</span>
                <select
                  value={selectedSubjectId}
                  onChange={e => handleSubjectFilterChange(e.target.value)}
                  title="Filtrar professores habilitados por disciplina"
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:ring-1 focus:ring-slate-400"
                >
                  <option value="all">Todas as Disciplinas</option>
                  {unitSubjects.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Semestre:</span>
                <select
                  value={selectedSemester}
                  onChange={e => handleSemesterFilterChange(e.target.value)}
                  title="Filtrar professores pelo semestre das disciplinas"
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:ring-1 focus:ring-slate-400"
                >
                  <option value="all">Todos os Semestres</option>
                  <option value="1">1º Semestre</option>
                  <option value="2">2º Semestre</option>
                </select>
              </div>
            </div>
          )}

          {activeTab === 'turmas' && (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Ano Letivo:</span>
                <select
                  value={selectedYear}
                  onChange={e => handleYearFilterChange(e.target.value)}
                  title="Filtrar turmas pelo ano letivo"
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:ring-1 focus:ring-slate-400"
                >
                  <option value="all">Todos os Anos</option>
                  {Array.from(new Set(unitClasses.map(c => c.year).filter(Boolean))).sort().map(yr => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Curso:</span>
                <select
                  value={selectedCourseId}
                  onChange={e => handleCourseFilterChange(e.target.value)}
                  title="Filtrar turmas pelo curso vinculado"
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:ring-1 focus:ring-slate-400"
                >
                  <option value="all">Todos os Cursos</option>
                  {unitCourses.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {activeTab === 'disciplinas' && (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Semestre:</span>
                <select
                  value={selectedSemester}
                  onChange={e => handleSemesterFilterChange(e.target.value)}
                  title="Filtrar disciplinas pelo semestre letivo"
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:ring-1 focus:ring-slate-400"
                >
                  <option value="all">Todos os Semestres</option>
                  <option value="1">1º Semestre</option>
                  <option value="2">2º Semestre</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Ano:</span>
                <select
                  value={selectedYear}
                  onChange={e => handleYearFilterChange(e.target.value)}
                  title="Filtrar disciplinas pelo ano curricular"
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:ring-1 focus:ring-slate-400"
                >
                  <option value="all">Todos os Anos</option>
                  {Array.from(new Set(unitSubjects.map(s => s.year).filter(Boolean))).sort().map(yr => (
                    <option key={yr} value={yr}>{yr}º Ano</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {activeTab === 'historico' && (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Ano:</span>
                <select
                  value={selectedYear}
                  onChange={e => handleYearFilterChange(e.target.value)}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:ring-1 focus:ring-slate-400"
                >
                  <option value="all">Todos os Anos</option>
                  {derivedHistory.years.map(yr => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Curso:</span>
                <select
                  value={selectedCourseId}
                  onChange={e => setSelectedCourseId(e.target.value)}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:ring-1 focus:ring-slate-400"
                >
                  <option value="all">Todos os Cursos</option>
                  {unitCourses.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Turma:</span>
                <select
                  value={selectedClassId}
                  onChange={e => setSelectedClassId(e.target.value)}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:ring-1 focus:ring-slate-400"
                >
                  <option value="all">Todas as Turmas</option>
                  {unitClasses.map(cl => (
                    <option key={cl.id} value={cl.id}>{cl.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Professor:</span>
                <select
                  value={selectedTeacherId}
                  onChange={e => setSelectedTeacherId(e.target.value)}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:ring-1 focus:ring-slate-400"
                >
                  <option value="all">Todos os Professores</option>
                  {unitTeachers.map(t => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Counter & Active Configurations Badge */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-slate-500 pt-2 border-t border-slate-100">
          <span className="font-medium">{reportConfig.filterText}</span>
          <span className="font-semibold text-slate-700">
            {reportConfig.totalLabel}: <strong className="text-slate-950 font-black">{reportConfig.count}</strong> registros encontrados
            {activeTab === 'alunos' && ` • ${studentSheets.length} folha(s) padronizada(s)`}
          </span>
        </div>
      </div>
      )}

      {/* A4 PRINTABLE DOCUMENT CONTAINER */}
      {activeTab && reportConfig && (
      <div id="printable-cadastral-report" className="flex flex-col items-center gap-6 print:gap-0 print:block">
        {activeTab === 'alunos' && (
          studentSheets.map((sheet) => (
            <div key={`student-sheet-${sheet.sheetIndex}`} className="w-full flex flex-col items-center">
              {/* Screen page indicator badge (Hidden in print) */}
              <div className="print:hidden w-full max-w-[210mm] flex justify-between items-center text-[10px] text-slate-400 font-bold uppercase tracking-widest px-2 mb-1.5">
                <span>Folha {sheet.sheetIndex} de {sheet.totalSheets}</span>
                <span>{sheet.items.length} linhas nesta folha</span>
              </div>

              {/* Physical A4 Sheet (Standardized bounds, padding, header, rows and footer) */}
              <div className="w-full max-w-[210mm] h-[297mm] min-h-[297mm] max-h-[297mm] bg-white p-[12mm_15mm_10mm_15mm] border border-slate-200 shadow-md flex flex-col justify-between text-slate-950 font-sans leading-tight relative box-border printable-report-sheet print:shadow-none print:border-none print:m-0 overflow-hidden">
                {/* Standard Full Header on EVERY page */}
                <StandardReportHeader
                  inst={inst}
                  title={reportConfig.title}
                  filterText={reportConfig.filterText}
                />

                {/* DATA TABLE (Fills the available vertical height down to footer) */}
                <div className="flex-1 overflow-hidden border border-slate-300 rounded-xs mb-2">
                  <table className="w-full text-left border-collapse text-[7.5pt]">
                    <thead>
                      <tr className="bg-slate-900 text-white font-bold uppercase text-[7pt]">
                        <th className="py-1 px-1.5 w-[5%] text-center">Nº</th>
                        <th className="py-1 px-2 w-[15%]">Matrícula</th>
                        <th className="py-1 px-2 w-[35%]">Nome do Aluno</th>
                        <th className="py-1 px-2 w-[23%]">Turma</th>
                        <th className="py-1 px-2 w-[14%]">Contato</th>
                        <th className="py-1 px-2 w-[8%] text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sheet.items.length > 0 ? (
                        sheet.items.map((item, idx) => {
                          if (item.type === 'header') {
                            return (
                              <tr key={`header-${idx}`} className="bg-slate-800 text-white font-bold">
                                <td colSpan={6} className="py-1 px-2.5 text-[7pt] uppercase tracking-wider">
                                  TURMA: {item.turmaName} • {item.count} ALUNOS
                                </td>
                              </tr>
                            );
                          }
                          const s = item.student!;
                          const effId = getStudentEffectiveClassId(s);
                          const cls = classes.find(c => c.id === effId);
                          return (
                            <tr key={s.id || idx} className={idx % 2 === 1 ? "bg-slate-50/70" : "bg-white"}>
                              <td className="py-1 px-1.5 text-center font-mono font-bold text-slate-600 text-[6.5pt]">
                                {item.rowNumber}
                              </td>
                              <td className="py-1 px-2 font-mono font-bold text-slate-950 text-[7pt]">
                                {s.registration_number || '---'}
                              </td>
                              <td className="py-1 px-2 font-bold uppercase text-slate-950 text-[7pt] truncate max-w-[210px]">
                                {s.name}
                              </td>
                              <td className="py-1 px-2 uppercase text-slate-800 text-[6.5pt] truncate max-w-[140px]">
                                {cls?.name || 'NÃO ALOCADO'}
                              </td>
                              <td className="py-1 px-2 text-slate-700 text-[6.5pt] whitespace-nowrap">
                                {formatDisplayPhone(s.phone_mobile || s.phone_residential)}
                              </td>
                              <td className="py-1 px-2 text-center font-bold text-slate-900 text-[6.5pt]">
                                {s.status || 'Ativo'}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-400 italic">
                            Nenhum aluno encontrado com os filtros selecionados.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Standard Full Footer on EVERY page with dynamic page numbers */}
                <StandardReportFooter
                  inst={inst}
                  pageNumber={sheet.sheetIndex}
                  totalPages={sheet.totalSheets}
                />
              </div>
            </div>
          ))
        )}

        {/* Professores Sheets */}
        {activeTab === 'professores' && (
          teacherSheets.map(sheet => (
            <div key={`teacher-sheet-${sheet.sheetIndex}`} className="w-full flex flex-col items-center">
              <div className="print:hidden w-full max-w-[210mm] flex justify-between items-center text-[10px] text-slate-400 font-bold uppercase tracking-widest px-2 mb-1.5">
                <span>Folha {sheet.sheetIndex} de {sheet.totalSheets}</span>
                <span>{sheet.items.length} professores</span>
              </div>
              <div className="w-full max-w-[210mm] h-[297mm] min-h-[297mm] max-h-[297mm] bg-white p-[12mm_15mm_10mm_15mm] border border-slate-200 shadow-md flex flex-col justify-between text-slate-950 font-sans leading-tight relative box-border printable-report-sheet print:shadow-none print:border-none print:m-0 overflow-hidden">
                <StandardReportHeader
                  inst={inst}
                  title={reportConfig.title}
                  filterText={reportConfig.filterText}
                />
                <div className="flex-1 overflow-hidden border border-slate-300 rounded-xs mb-2">
                  <table className="w-full text-left border-collapse text-[7.5pt]">
                    <thead>
                      <tr className="bg-slate-900 text-white font-bold uppercase text-[7pt]">
                        <th className="py-1 px-1.5 w-[5%] text-center">Nº</th>
                        <th className="py-1 px-2 w-[9%]">Cód.</th>
                        <th className="py-1 px-2 w-[34%]">Nome do Professor</th>
                        <th className="py-1 px-2 w-[23%]">E-mail</th>
                        <th className="py-1 px-2 w-[21%]">Disciplinas</th>
                        <th className="py-1 px-2 w-[8%] text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sheet.items.length > 0 ? (
                        sheet.items.map((t, idx) => {
                          const tSubList = subjects.filter(s => t.subject_ids?.includes(s.id));
                          const rowNumber = (sheet.sheetIndex - 1) * ROWS_PER_PAGE + idx + 1;
                          return (
                            <tr key={t.id || idx} className={idx % 2 === 1 ? "bg-slate-50/70" : "bg-white"}>
                              <td className="py-1 px-1.5 text-center font-mono font-bold text-slate-600 text-[6.5pt]">{rowNumber}</td>
                              <td className="py-1 px-2 font-mono font-bold text-slate-950 text-[7pt]">{t.code}</td>
                              <td className="py-1 px-2 font-bold uppercase text-slate-950 text-[7pt]">{t.name}</td>
                              <td className="py-1 px-2 lowercase text-slate-700 text-[6.5pt]">{t.email || '---'}</td>
                              <td className="py-1 px-2 uppercase text-slate-800 text-[6.5pt]">
                                {tSubList.map(s => s.name).join(', ') || '---'}
                              </td>
                              <td className="py-1 px-2 text-center font-bold text-slate-900 text-[6.5pt]">{t.status || 'Ativo'}</td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-400 italic">
                            Nenhum professor encontrado com os filtros selecionados.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <StandardReportFooter
                  inst={inst}
                  pageNumber={sheet.sheetIndex}
                  totalPages={sheet.totalSheets}
                />
              </div>
            </div>
          ))
        )}

        {/* Cursos Sheets */}
        {activeTab === 'cursos' && (
          courseSheets.map(sheet => (
            <div key={`course-sheet-${sheet.sheetIndex}`} className="w-full flex flex-col items-center">
              <div className="print:hidden w-full max-w-[210mm] flex justify-between items-center text-[10px] text-slate-400 font-bold uppercase tracking-widest px-2 mb-1.5">
                <span>Folha {sheet.sheetIndex} de {sheet.totalSheets}</span>
                <span>{sheet.items.length} cursos</span>
              </div>
              <div className="w-full max-w-[210mm] h-[297mm] min-h-[297mm] max-h-[297mm] bg-white p-[12mm_15mm_10mm_15mm] border border-slate-200 shadow-md flex flex-col justify-between text-slate-950 font-sans leading-tight relative box-border printable-report-sheet print:shadow-none print:border-none print:m-0 overflow-hidden">
                <StandardReportHeader
                  inst={inst}
                  title={reportConfig.title}
                  filterText={reportConfig.filterText}
                />
                <div className="flex-1 overflow-hidden border border-slate-300 rounded-xs mb-2">
                  <table className="w-full text-left border-collapse text-[7.5pt]">
                    <thead>
                      <tr className="bg-slate-900 text-white font-bold uppercase text-[7pt]">
                        <th className="py-1 px-1.5 w-[5%] text-center">Nº</th>
                        <th className="py-1 px-2 w-[14%]">Cód.</th>
                        <th className="py-1 px-2 w-[51%]">Nome do Curso</th>
                        <th className="py-1 px-2 w-[20%]">Duração</th>
                        <th className="py-1 px-2 w-[10%] text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sheet.items.length > 0 ? (
                        sheet.items.map((c, idx) => {
                          const rowNumber = (sheet.sheetIndex - 1) * ROWS_PER_PAGE + idx + 1;
                          return (
                            <tr key={c.id || idx} className={idx % 2 === 1 ? "bg-slate-50/70" : "bg-white"}>
                              <td className="py-1 px-1.5 text-center font-mono font-bold text-slate-600 text-[6.5pt]">{rowNumber}</td>
                              <td className="py-1 px-2 font-mono font-bold text-slate-950 text-[7pt]">{c.code}</td>
                              <td className="py-1 px-2 font-bold uppercase text-slate-950 text-[7pt]">{c.name}</td>
                              <td className="py-1 px-2 text-slate-700 text-[6.5pt]">{c.duration_total || '---'}</td>
                              <td className="py-1 px-2 text-center font-bold text-slate-900 text-[6.5pt]">{c.status || 'Ativo'}</td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-400 italic">
                            Nenhum curso encontrado com os filtros selecionados.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <StandardReportFooter
                  inst={inst}
                  pageNumber={sheet.sheetIndex}
                  totalPages={sheet.totalSheets}
                />
              </div>
            </div>
          ))
        )}

        {/* Turmas Sheets */}
        {activeTab === 'turmas' && (
          classSheets.map(sheet => (
            <div key={`class-sheet-${sheet.sheetIndex}`} className="w-full flex flex-col items-center">
              <div className="print:hidden w-full max-w-[210mm] flex justify-between items-center text-[10px] text-slate-400 font-bold uppercase tracking-widest px-2 mb-1.5">
                <span>Folha {sheet.sheetIndex} de {sheet.totalSheets}</span>
                <span>{sheet.items.length} turmas</span>
              </div>
              <div className="w-full max-w-[210mm] h-[297mm] min-h-[297mm] max-h-[297mm] bg-white p-[12mm_15mm_10mm_15mm] border border-slate-200 shadow-md flex flex-col justify-between text-slate-950 font-sans leading-tight relative box-border printable-report-sheet print:shadow-none print:border-none print:m-0 overflow-hidden">
                <StandardReportHeader
                  inst={inst}
                  title={reportConfig.title}
                  filterText={reportConfig.filterText}
                />
                <div className="flex-1 overflow-hidden border border-slate-300 rounded-xs mb-2">
                  <table className="w-full text-left border-collapse text-[7.5pt]">
                    <thead>
                      <tr className="bg-slate-900 text-white font-bold uppercase text-[7pt]">
                        <th className="py-1 px-1.5 w-[5%] text-center">Nº</th>
                        <th className="py-1 px-2 w-[11%]">Cód.</th>
                        <th className="py-1 px-2 w-[39%]">Nome da Turma</th>
                        <th className="py-1 px-2 w-[11%]">Ano</th>
                        <th className="py-1 px-2 w-[14%]">Período</th>
                        <th className="py-1 px-2 w-[12%]">Dias</th>
                        <th className="py-1 px-2 w-[8%] text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sheet.items.length > 0 ? (
                        sheet.items.map((c, idx) => {
                          const rowNumber = (sheet.sheetIndex - 1) * ROWS_PER_PAGE + idx + 1;
                          return (
                            <tr key={c.id || idx} className={idx % 2 === 1 ? "bg-slate-50/70" : "bg-white"}>
                              <td className="py-1 px-1.5 text-center font-mono font-bold text-slate-600 text-[6.5pt]">{rowNumber}</td>
                              <td className="py-1 px-2 font-mono font-bold text-slate-950 text-[7pt]">{c.code}</td>
                              <td className="py-1 px-2 font-bold uppercase text-slate-950 text-[7pt]">{c.name}</td>
                              <td className="py-1 px-2 text-slate-700 text-[6.5pt]">{c.year || '---'}</td>
                              <td className="py-1 px-2 text-slate-700 text-[6.5pt]">{c.period || '---'}</td>
                              <td className="py-1 px-2 text-slate-700 text-[6.5pt]">{(c.days_of_week || []).join(', ') || '---'}</td>
                              <td className="py-1 px-2 text-center font-bold text-slate-900 text-[6.5pt]">{c.status || 'Ativo'}</td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-400 italic">
                            Nenhuma turma encontrada com os filtros selecionados.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <StandardReportFooter
                  inst={inst}
                  pageNumber={sheet.sheetIndex}
                  totalPages={sheet.totalSheets}
                />
              </div>
            </div>
          ))
        )}

        {/* Disciplinas Sheets */}
        {activeTab === 'disciplinas' && (
          subjectSheets.map(sheet => (
            <div key={`subject-sheet-${sheet.sheetIndex}`} className="w-full flex flex-col items-center">
              <div className="print:hidden w-full max-w-[210mm] flex justify-between items-center text-[10px] text-slate-400 font-bold uppercase tracking-widest px-2 mb-1.5">
                <span>Folha {sheet.sheetIndex} de {sheet.totalSheets}</span>
                <span>{sheet.items.length} disciplinas</span>
              </div>
              <div className="w-full max-w-[210mm] h-[297mm] min-h-[297mm] max-h-[297mm] bg-white p-[12mm_15mm_10mm_15mm] border border-slate-200 shadow-md flex flex-col justify-between text-slate-950 font-sans leading-tight relative box-border printable-report-sheet print:shadow-none print:border-none print:m-0 overflow-hidden">
                <StandardReportHeader
                  inst={inst}
                  title={reportConfig.title}
                  filterText={reportConfig.filterText}
                />
                <div className="flex-1 overflow-hidden border border-slate-300 rounded-xs mb-2">
                  <table className="w-full text-left border-collapse text-[7.5pt]">
                    <thead>
                      <tr className="bg-slate-900 text-white font-bold uppercase text-[7pt]">
                        <th className="py-1 px-1.5 w-[5%] text-center">Nº</th>
                        <th className="py-1 px-2 w-[9%]">Cód.</th>
                        <th className="py-1 px-2 w-[35%]">Nome da Disciplina</th>
                        <th className="py-1 px-2 w-[11%]">Ano</th>
                        <th className="py-1 px-2 w-[12%]">Semestre</th>
                        <th className="py-1 px-2 w-[20%]">Professor</th>
                        <th className="py-1 px-2 w-[8%] text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sheet.items.length > 0 ? (
                        sheet.items.map((s, idx) => {
                          const teacher = teachers.find(t => t.subject_ids?.includes(s.id));
                          const rowNumber = (sheet.sheetIndex - 1) * ROWS_PER_PAGE + idx + 1;
                          return (
                            <tr key={s.id || idx} className={idx % 2 === 1 ? "bg-slate-50/70" : "bg-white"}>
                              <td className="py-1 px-1.5 text-center font-mono font-bold text-slate-600 text-[6.5pt]">{rowNumber}</td>
                              <td className="py-1 px-2 font-mono font-bold text-slate-950 text-[7pt]">{s.code || '---'}</td>
                              <td className="py-1 px-2 font-bold uppercase text-slate-950 text-[7pt]">{s.name}</td>
                              <td className="py-1 px-2 text-slate-700 text-[6.5pt]">{s.year ? `${s.year}º Ano` : '---'}</td>
                              <td className="py-1 px-2 text-slate-700 text-[6.5pt]">{s.semester || '1º Sem.'}</td>
                              <td className="py-1 px-2 uppercase text-slate-800 text-[6.5pt]">
                                {teacher?.name || 'A DEFINIR'}
                              </td>
                              <td className="py-1 px-2 text-center font-bold text-slate-900 text-[6.5pt]">{s.status || 'Ativo'}</td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-400 italic">
                            Nenhuma disciplina encontrada com os filtros selecionados.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <StandardReportFooter
                  inst={inst}
                  pageNumber={sheet.sheetIndex}
                  totalPages={sheet.totalSheets}
                />
              </div>
            </div>
          ))
        )}

        {/* Histórico Acadêmico Consolidado Sheets */}
        {activeTab === 'historico' && (
          historySheets.map(sheet => (
            <div key={`history-sheet-${sheet.sheetIndex}`} className="w-full flex flex-col items-center">
              <div className="print:hidden w-full max-w-[210mm] flex justify-between items-center text-[10px] text-slate-400 font-bold uppercase tracking-widest px-2 mb-1.5">
                <span>Folha {sheet.sheetIndex} de {sheet.totalSheets}</span>
                <span>{sheet.items.length} registros históricos</span>
              </div>
              <div className="w-full max-w-[210mm] h-[297mm] min-h-[297mm] max-h-[297mm] bg-white p-[12mm_15mm_10mm_15mm] border border-slate-200 shadow-md flex flex-col justify-between text-slate-950 font-sans leading-tight relative box-border printable-report-sheet print:shadow-none print:border-none print:m-0 overflow-hidden">
                <StandardReportHeader
                  inst={inst}
                  title={reportConfig.title}
                  filterText={reportConfig.filterText}
                />
                <div className="flex-1 overflow-hidden border border-slate-300 rounded-xs mb-2">
                  <table className="w-full text-left border-collapse text-[7pt]">
                    <thead>
                      <tr className="bg-slate-900 text-white font-bold uppercase text-[6.5pt]">
                        <th className="py-1 px-1.5 w-[7%] text-center">Ano</th>
                        <th className="py-1 px-2 w-[23%]">Turma / Curso</th>
                        <th className="py-1 px-2 w-[40%]">Disciplinas &amp; Professores</th>
                        <th className="py-1 px-1.5 w-[8%] text-center">Alunos</th>
                        <th className="py-1 px-1.5 w-[10%] text-center">Aval./Cham.</th>
                        <th className="py-1 px-1.5 w-[12%] text-center">Status / Origem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sheet.items.length > 0 ? (
                        sheet.items.map((entry, idx) => (
                          <tr key={entry.key || idx} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                            <td className="py-1.5 px-1.5 text-center font-mono font-bold text-slate-900 tabular-nums align-top">
                              {entry.academicYear}
                            </td>
                            <td className="py-1.5 px-2 align-top">
                              <div className="font-bold uppercase text-slate-950">{entry.className}</div>
                              <div className="text-[6pt] text-slate-600 mt-0.5">
                                {entry.courseName || 'Sem curso'}{entry.yearLabel ? ` · ${entry.yearLabel}` : ''}
                              </div>
                            </td>
                            <td className="py-1.5 px-2 align-top">
                              {entry.slots.length > 0 ? (
                                <div className="space-y-0.5">
                                  {entry.slots.map((sl, sIdx) => (
                                    <div key={`${entry.key}-sl-${sIdx}`} className="text-[6.2pt] leading-snug text-slate-800">
                                      <span className="font-bold">{sl.subject_name}</span>
                                      {sl.teacher_name ? <span className="text-slate-600"> — Prof. {sl.teacher_name}</span> : null}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-[6.2pt] italic text-slate-400">Sem disciplinas vinculadas</span>
                              )}
                            </td>
                            <td className="py-1.5 px-1.5 text-center font-mono font-bold text-slate-900 tabular-nums align-top">
                              {entry.studentsCount}
                            </td>
                            <td className="py-1.5 px-1.5 text-center font-mono text-slate-700 tabular-nums align-top">
                              {entry.assessmentsCount} / {entry.attendancesCount}
                            </td>
                            <td className="py-1.5 px-1.5 text-center align-top">
                              <div className="font-bold text-slate-900 text-[6.2pt]">{entry.status}</div>
                              <div className={entry.hasFrozenSnapshot ? 'text-[5.8pt] font-semibold text-blue-700' : 'text-[5.8pt] text-slate-500'}>
                                {entry.hasFrozenSnapshot ? 'Snapshot' : 'Derivado'}
                              </div>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-400 italic">
                            Nenhum registro histórico encontrado com os filtros selecionados.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <StandardReportFooter
                  inst={inst}
                  pageNumber={sheet.sheetIndex}
                  totalPages={sheet.totalSheets}
                />
              </div>
            </div>
          ))
        )}
      </div>
      )}

      {notification && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 px-6 py-4 rounded-lg shadow-2xl flex items-center gap-3 z-[10000] bg-red-600 text-white print:hidden">
          <AlertCircle size={20} />
          <span className="font-bold text-sm tracking-wide">{notification.message}</span>
          <button
            type="button"
            onClick={() => setNotification(null)}
            className="ml-2 p-1 hover:bg-white/15 rounded"
            aria-label="Fechar"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
