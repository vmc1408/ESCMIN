import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { 
  Search, 
  Edit2, 
  Trash2, 
  Save, 
  X,
  School,
  Users,
  Calendar,
  Clock,
  FileText,
  Loader2,
  Plus,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Printer,
  Filter,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  BookOpen,
  Edit,
  ArrowLeft,
  RefreshCw,
  ArrowRight,
  GraduationCap,
  Layers,
  SlidersHorizontal,
  Lock,
  Unlock,
  Eye,
  FileSpreadsheet,
  Hash,
  CheckSquare,
  Square,
  UserCheck,
  Building2,
  UserX,
  Sparkles,
  DoorClosed,
  CalendarCheck,
  DollarSign,
  ShieldAlert,
  ShieldCheck,
  Info
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { motion } from 'motion/react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { cn, maskDate, formatDateForDisplay, parseDateToDB, getTodayLocalYYYYMMDD, DATE_INPUT_MIN, DATE_INPUT_MAX, isValidDateString, sanitizeDateInput, detectCourseFromClass, matchesStudentSearch, calculateStudentSearchRank, normalizeClass, normalizeSubject, normalizeAcademicYearTag, doesSubjectYearMatchClass, isSubjectActive, filterStudentsForClass, isStudentActive, isEnrollmentActive, isInstitutionPhoneWhatsapp, formatRegistrationNumber } from '../lib/utils';
import { detectSubjectSemester, getClassStartDateFromSchedule, computeAvailableAcademicYears } from '../lib/academicUtils';
import { fetchAll, fetchQuery, saveData, deleteData } from '../lib/database';
import { supabase } from '../lib/supabase';
import { Course } from '../types';
import { academicSecurityService, ClassSafetyCheckResult } from '../services/academicSecurityService';
import { useUnits } from '../contexts/UnitContext';
import { isItemInUnit, getItemUnitId } from '../lib/unitService';
import { UnitConflictBanner } from '../components/UnitConflictBanner';
import { RotateCcw, FileText as FileIcon } from 'lucide-react';
import { drawStandardReportHeader, drawStandardReportFooter, drawPdfWhatsAppIcon } from '../lib/pdfReportHelper';
import { FooterWhatsAppIcon } from '../components/print/StandardPrintLayout';
import { DEFAULT_LOGO } from '../lib/default-logo';
import { SYS_BTN } from '../lib/buttonStyles';
import {
  normalizeClassStatus,
  matchesClassStatusFilter,
  resolveEffectiveClassAcademicYearFilter,
  sanitizeClassPersistPayload,
  isClassActiveInAcademicYearCycle
} from '../lib/classFiltering';
import {
  normalizeYYYYMMDD,
  findRestorableClassStudents,
  buildEnrollmentRestorationPlan,
  buildStudentReactivationPatch,
  doesStudentMatchEnrollment,
  RestoreDateFilterMode
} from '../lib/studentRestoration';

interface Class {
  id: string;
  code: string;
  name: string;
  course?: string;
  room?: string;
  status: 'Ativo' | 'Inativo' | 'Encerrada';
  days_of_week: string[];
  year?: string;
  start_year?: string;
  academic_year?: string;
  semester: string;
  subject_id?: string;
  subject_id_sem1?: string;
  subject_id_sem1_h1?: string;
  subject_id_sem1_h2?: string;
  subject_id_sem2?: string;
  subject_id_sem2_h1?: string;
  subject_id_sem2_h2?: string;
  subject_ids?: string[];
  start_date?: string;
  period?: 'Manhã' | 'Tarde' | 'Noite' | string;
  observations?: string;
  enabled_years?: string[];
  is_special?: boolean;
  unallocated?: boolean;
  unit_id?: string;
  monthly_fee?: number;
  created_at: string;
  user_id: string;
}

interface Subject {
  id: string;
  name: string;
  code: string;
  year?: string;
  semester?: string;
  status?: string;
  teacher_id?: string;
  program_content?: string;
}

const DAYS = [
  { label: 'Segunda', value: 'Segunda', dotColor: 'bg-blue-500' },
  { label: 'Terça', value: 'Terça', dotColor: 'bg-purple-500' },
  { label: 'Quarta', value: 'Quarta', dotColor: 'bg-emerald-500' },
  { label: 'Quinta', value: 'Quinta', dotColor: 'bg-amber-500' },
  { label: 'Sexta', value: 'Sexta', dotColor: 'bg-rose-500' },
  { label: 'Sábado', value: 'Sábado', dotColor: 'bg-indigo-500' },
  { label: 'Domingo', value: 'Domingo', dotColor: 'bg-cyan-500' },
];

const normalizeCourseDayToClassDay = (rawDay: string): string | null => {
  const cleaned = String(rawDay || '')
    .trim()
    .replace(/-feira$/i, '')
    .trim()
    .toLowerCase();
  if (!cleaned) return null;
  const matched = DAYS.find(d => d.value.toLowerCase() === cleaned);
  if (matched) return matched.value;
  // Fallback accent-insensitive match
  const deaccent = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const cleanedPlain = deaccent(cleaned);
  return DAYS.find(d => deaccent(d.value.toLowerCase()) === cleanedPlain)?.value || null;
};

const getNormalizedCourseDays = (course?: Course | null): string[] => {
  if (!course?.meeting_days || !Array.isArray(course.meeting_days)) return [];
  const normalizedSet = new Set<string>();
  course.meeting_days.forEach(d => {
    const mapped = normalizeCourseDayToClassDay(d);
    if (mapped) normalizedSet.add(mapped);
  });
  return DAYS.map(d => d.value).filter(day => normalizedSet.has(day));
};

const getCourseDurationYearsCount = (course?: Course | null): number | null => {
  if (!course) return null;
  if (typeof course.duration_years === 'number' && course.duration_years > 0) {
    return course.duration_years;
  }
  const raw = String(course.duration_total || '').trim();
  if (!raw || raw === '—') return null;
  const numOnly = raw.match(/^([1-9]\d*)$/);
  if (numOnly) return parseInt(numOnly[1], 10);
  const yearMatch = raw.match(/(\d+)\s*ano/i);
  if (yearMatch) return parseInt(yearMatch[1], 10);
  return null;
};

const formatCourseDuration = (course?: Course | null): string => {
  if (!course) return '';
  const raw = String(course.duration_total || '').trim();
  if (raw && raw !== '—') {
    if (/^[1-9]\d*$/.test(raw)) {
      const n = parseInt(raw, 10);
      return `${n} ${n === 1 ? 'Ano' : 'Anos'}`;
    }
    return raw;
  }
  if (typeof course.duration_years === 'number' && course.duration_years > 0) {
    return `${course.duration_years} ${course.duration_years === 1 ? 'Ano' : 'Anos'}`;
  }
  return '';
};

const findCourseByName = (courses: Course[], name?: string): Course | undefined => {
  const target = (name || '').trim().toLowerCase();
  if (!target) return undefined;
  return courses.find(c => (c.name || '').trim().toLowerCase() === target);
};

const formatToISODate = (dateStr: string | undefined): string => {
  if (!dateStr) return '';
  if (dateStr.includes('T')) return dateStr.split('T')[0];
  if (dateStr.includes('/')) {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      if (parts[2].length === 4) return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
  }
  return dateStr;
};

// Memoized List Item to prevent lag
const ClassItem = React.memo(({ 
  cls, 
  isSelected, 
  onSelect, 
  subjects,
  unitName,
  className 
}: { 
  cls: Class, 
  isSelected: boolean, 
  onSelect: (c: Class) => void,
  subjects: Subject[],
  unitName?: string,
  className?: string
}) => {
  const canonicalStatus = normalizeClassStatus(cls.status);
  const isInactive = canonicalStatus === 'Inativo';
  const isClosed = canonicalStatus === 'Encerrada';

  return (
    <button
      onClick={() => onSelect(cls)}
      title={`Selecionar ficha da turma ${cls.name}`}
      className={cn(
        "w-full flex items-center gap-4 p-4 rounded-lg transition-all text-left relative overflow-hidden group",
        isSelected 
          ? "bg-slate-800 text-white shadow-xl ring-1 ring-slate-400" 
          : "hover:bg-slate-50 text-slate-600 border border-transparent hover:border-slate-200",
        className
      )}
    >
      <div className={cn(
        "w-12 h-12 rounded-lg flex items-center justify-center font-bold text-xs relative flex-shrink-0 transition-transform group-hover:scale-110",
        isSelected ? "bg-white/20 text-white shadow-inner" : "bg-slate-100 text-slate-500 border border-slate-200"
      )}>
        {cls.code}
        <div className={cn(
          "absolute -top-1 -right-1 w-3 h-3 rounded-lg border-2",
          isSelected ? "border-slate-500 shadow-sm" : "border-white",
          isInactive ? "bg-amber-500" : isClosed ? "bg-slate-400" : "bg-emerald-500"
        )} title={isInactive ? "Turma Inativa (Planejamento)" : isClosed ? "Turma Encerrada" : "Turma Ativa"} />
      </div>
      <div className="flex-1 min-w-0 pr-4">
        <div className="flex items-center gap-2">
          <p className={cn(
            "text-sm font-bold truncate tracking-tight uppercase",
            isSelected ? "text-white" : "text-slate-900"
          )}>{cls.name}</p>
          {unitName && (
            <span className={cn(
              "px-1.5 py-0.5 text-[8px] font-bold uppercase rounded-lg leading-none tracking-normal border flex-shrink-0",
              isSelected 
                ? "bg-blue-500/30 text-blue-200 border-blue-400/40" 
                : "bg-blue-50 text-blue-800 border-blue-200"
            )}>
              {unitName}
            </span>
          )}
          {isInactive && (
            <span className={cn(
              "px-1.5 py-0.5 text-[8px] font-black uppercase rounded-lg leading-none tracking-normal border flex-shrink-0",
              isSelected 
                ? "bg-amber-500/30 text-amber-200 border-amber-400/40" 
                : "bg-amber-100 text-amber-900 border-amber-300"
            )}>
              Inativo
            </span>
          )}
          {isClosed && (
            <span className={cn(
              "px-1.5 py-0.5 text-[8px] font-black uppercase rounded-lg leading-none tracking-normal border flex-shrink-0",
              isSelected 
                ? "bg-slate-600/60 text-slate-200 border-slate-400/40" 
                : "bg-slate-200 text-slate-800 border-slate-300"
            )}>
              Encerrada
            </span>
          )}
          {(cls as any).is_special && (
            <span className={cn(
              "px-1.5 py-0.5 text-[8.5px] font-extrabold uppercase rounded-lg leading-none tracking-normal border flex-shrink-0",
              isSelected 
                ? "bg-amber-500/20 text-amber-200 border-amber-500/35" 
                : "bg-amber-50 text-amber-600 border-amber-200"
            )}>
              Especial
            </span>
          )}
        </div>
        <div className={cn(
          "flex flex-wrap items-center gap-x-2 gap-y-1 text-[9px] font-bold uppercase tracking-[0.15em] mt-1 pr-2",
          isSelected ? "text-slate-300" : "text-slate-400"
        )}>
          <span>{cls.year || '---'}</span>
          <span className={cn("w-1 h-1 rounded-full", isSelected ? "bg-slate-300" : "bg-slate-300")} />
          <span>{cls.semester || '---'}</span>
          <span className={cn("w-1 h-1 rounded-full", isSelected ? "bg-slate-300" : "bg-slate-300")} />
          <span className={cn(
            isInactive
              ? (isSelected ? "text-amber-300 font-bold" : "text-amber-700 font-bold")
              : isClosed
                ? (isSelected ? "text-slate-200 font-bold" : "text-slate-700 font-bold")
                : ""
          )}>
            {isInactive ? 'Inativo' : isClosed ? 'Encerrada' : 'Ativo'}
          </span>
        </div>
      </div>
      
      {isSelected && (
        <div className="absolute right-4 top-1/2 -translate-y-1/2 text-white/50 animate-in fade-in slide-in-from-right-4 duration-300">
          <ChevronRight size={20} />
        </div>
      )}
    </button>
  );
});

export function Classes() {
  const navigate = useNavigate();
  const location = useLocation();
  const { activeUnits, hasMultipleUnits, selectedUnitId: globalUnitId, isRestricted, canSwitchUnit, getUnitName } = useUnits();
  const { canDelete } = useAuth();
  const [classes, setClasses] = useState<Class[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [coursesList, setCoursesList] = useState<Course[]>([]);
  const [inst, setInst] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedUnitFilter, setSelectedUnitFilter] = useState<string>('Todos');

  const canManipulateClass = React.useCallback((cls: Class | null) => {
    if (!cls) return true;
    if (canSwitchUnit) return true;
    const cUnit = getItemUnitId(cls) || 'matriz';
    if (cUnit === 'all' || cUnit === 'todas') return false;
    return isItemInUnit(cUnit, globalUnitId, activeUnits);
  }, [canSwitchUnit, globalUnitId, activeUnits]);
  const [statusFilter, setStatusFilterState] = useState<'Ativo' | 'Inativo' | 'Encerrada' | 'Todos'>(() => {
    try {
      const saved = localStorage.getItem('classes_status_filter');
      if (saved === 'Ativo' || saved === 'Inativo' || saved === 'Encerrada' || saved === 'Todos') return saved;
    } catch (e) {}
    return 'Todos';
  });

  const setStatusFilter = React.useCallback((status: 'Ativo' | 'Inativo' | 'Encerrada' | 'Todos') => {
    setStatusFilterState(status);
    try {
      localStorage.setItem('classes_status_filter', status);
    } catch (e) {}
  }, []);

  const [sortBy, setSortBy] = useState<'name_year' | 'name' | 'code' | 'year'>('name_year');
  const [selectedClass, setSelectedClass] = useState<Class | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [hoverShowList, setHoverShowList] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [classSecurityModal, setClassSecurityModal] = useState<{ classItem: Class; safety: ClassSafetyCheckResult } | null>(null);
  const [isProcessingClassSecurityAction, setIsProcessingClassSecurityAction] = useState(false);
  const [notification, setNotification] = useState<{type: 'success' | 'error', message: string} | null>(null);
  const [showStudentsModal, setShowStudentsModal] = useState(false);
  const [modalStudents, setModalStudents] = useState<any[]>([]);
  const [loadingModalStudents, setLoadingModalStudents] = useState(false);
  const [modalSearchTerm, setModalSearchTerm] = useState('');
  const [includeEmissionDate, setIncludeEmissionDate] = useState(false);
  const [isCustomNameUnlocked, setIsCustomNameUnlocked] = useState(false);

  // Unallocated Students Management State
  const [allStudents, setAllStudents] = useState<any[]>([]);
  const [allEnrollments, setAllEnrollments] = useState<any[]>([]);
  const [showUnallocatedModal, setShowUnallocatedModal] = useState(false);
  const [targetClassForUnallocated, setTargetClassForUnallocated] = useState<string>('');
  const [unallocatedSearchTerm, setUnallocatedSearchTerm] = useState('');
  const [selectedUnallocatedStudentIds, setSelectedUnallocatedStudentIds] = useState<string[]>([]);
  const [isAllocatingStudents, setIsAllocatingStudents] = useState(false);

  // Batch Restoration of Inactive Class Students State
  const [showRestoreStudentsModal, setShowRestoreStudentsModal] = useState(false);
  const [restoreTargetClass, setRestoreTargetClass] = useState<Class | null>(null);
  const [restoreDateFilterMode, setRestoreDateFilterMode] = useState<RestoreDateFilterMode>('date');
  const [restoreFilterDate, setRestoreFilterDate] = useState<string>(() => getTodayLocalYYYYMMDD());
  const [restoreSearchTerm, setRestoreSearchTerm] = useState('');
  const [selectedRestoreStudentIds, setSelectedRestoreStudentIds] = useState<string[]>([]);
  const [isRestoringStudents, setIsRestoringStudents] = useState(false);
  const [isLoadingRestoreCandidates, setIsLoadingRestoreCandidates] = useState(false);
  const [restoreClassAttendances, setRestoreClassAttendances] = useState<any[]>([]);
  const [restoreClassGrades, setRestoreClassGrades] = useState<any[]>([]);
  const [reactivateClassOnRestore, setReactivateClassOnRestore] = useState(true);
  const [restoreAutoFallbackNotice, setRestoreAutoFallbackNotice] = useState('');
  const allStudentsRef = React.useRef<any[]>([]);
  const allEnrollmentsRef = React.useRef<any[]>([]);
  allStudentsRef.current = allStudents;
  allEnrollmentsRef.current = allEnrollments;
  const restoreRequestIdRef = React.useRef(0);
  const handledLocationNavRef = React.useRef<string | null>(null);
  const [formData, setFormData] = useState<Partial<Class>>({
    status: 'Ativo',
    days_of_week: [],
    year: '1º Ano',
    semester: '1º Semestre',
    start_date: '',
    unit_id: 'matriz'
  });

  const [acadSettings, setAcadSettings] = useState<any>(null);
  const [selectedYearFilter, setSelectedYearFilter] = useState<string>('Todos');
  const [selectedSemesterFilter, setSelectedSemesterFilter] = useState<string>('Todos');
  const [selectedAcademicYearFilter, setSelectedAcademicYearFilterState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('classes_academic_year_filter');
      if (saved) {
        return resolveEffectiveClassAcademicYearFilter(saved, statusFilter);
      }
    } catch (e) {}
    return resolveEffectiveClassAcademicYearFilter('ATUAL', statusFilter);
  });

  const setSelectedAcademicYearFilter = React.useCallback((val: string) => {
    setSelectedAcademicYearFilterState(val);
    try {
      localStorage.setItem('classes_academic_year_filter', val);
    } catch (e) {}
  }, []);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);

  const currentYearNum = React.useMemo(() => new Date().getFullYear(), []);
  const currentAcademicYear = React.useMemo(() => String(currentYearNum), [currentYearNum]);

  // Helper to extract exact academic start year for a class
  const getClassStartYear = React.useCallback((c: any): number => {
    if (!c || c.unallocated) return currentYearNum;

    const extractYear = (val: any): number | null => {
      if (!val) return null;
      const str = String(val).trim();
      if (/^\d{4}$/.test(str)) {
        const num = Number(str);
        if (num >= 1990 && num <= 2100) return num;
      }
      const ddmmyyyy = str.match(/\b\d{1,2}\/\d{1,2}\/(\d{4})\b/);
      if (ddmmyyyy && ddmmyyyy[1]) return Number(ddmmyyyy[1]);
      const yyyymmdd = str.match(/\b(\d{4})-\d{1,2}-\d{1,2}\b/);
      if (yyyymmdd && yyyymmdd[1]) return Number(yyyymmdd[1]);
      const anyYr = str.match(/\b(20\d{2}|19\d{2})\b/);
      if (anyYr && anyYr[1]) return Number(anyYr[1]);
      return null;
    };

    // 1. Primary source: start_year field (Campo 2 Ano Letivo in class form)
    const fromStart = extractYear(c.start_year || c.academic_year);
    if (fromStart) return fromStart;

    // 2. Secondary source: observations metadata
    if (c.observations) {
      const match = c.observations.match(/\[METADATA:(\{[\s\S]*?\})\]/);
      if (match && match[1]) {
        try {
          const meta = JSON.parse(match[1]);
          const fromMeta = extractYear(meta.start_year || meta.academic_year || meta.year);
          if (fromMeta) return fromMeta;
        } catch (e) {}
      }
    }

    // 3. Name or Code (e.g., "TEO-23", "TEO-24", "TEO-25", "TEO-26", "2026", "2025")
    const fromName = extractYear(c.name);
    if (fromName) return fromName;

    if (c.code) {
      const codeMatch = String(c.code).match(/-(\d{2})\b/);
      if (codeMatch && codeMatch[1]) {
        const yr2 = Number(codeMatch[1]);
        if (yr2 >= 0 && yr2 <= 99) return 2000 + yr2;
      }
      const fromCode = extractYear(c.code);
      if (fromCode) return fromCode;
    }

    // 4. Fallback: start_date or created_at
    const fromStartDate = extractYear(c.start_date);
    if (fromStartDate) return fromStartDate;

    const fromCreated = extractYear(c.created_at);
    if (fromCreated) return fromCreated;

    return currentYearNum;
  }, [currentYearNum]);

  const getClassAcademicYear = React.useCallback((c: any): string => {
    if (c.unallocated) return 'S/T';
    return String(getClassStartYear(c));
  }, [getClassStartYear]);

  // Persistent record of classes explicitly habilitated / promoted for future academic years (e.g. 2027)
  const [habilitatedMap, setHabilitatedMap] = useState<Record<string, string[]>>(() => {
    try {
      const raw = localStorage.getItem('academic_habilitated_classes_v1');
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return {};
  });

  useEffect(() => {
    const handleSync = () => {
      try {
        const raw = localStorage.getItem('academic_habilitated_classes_v1');
        if (raw) setHabilitatedMap(JSON.parse(raw));
      } catch (e) {}
    };
    window.addEventListener('storage', handleSync);
    window.addEventListener('focus', handleSync);
    return () => {
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('focus', handleSync);
    };
  }, []);

  // Helper to determine if a class belongs to the selected academic year cycle
  const isClassActiveInAcademicYear = React.useCallback((c: any, selectedYear: string): boolean => {
    return isClassActiveInAcademicYearCycle({
      cls: c,
      selectedYear,
      currentYearNum,
      startYear: getClassStartYear(c),
      habilitatedMap,
      requireActiveStatusInCurrentYear: false
    });
  }, [getClassStartYear, currentYearNum, habilitatedMap]);

  // Anos acadêmicos disponíveis calculados dinamicamente com base em dados ATIVOS.
  // Regra fundamental: se não tem nenhum curso, turma ou cadastro ativo para o ano, ele NÃO deve ser listado como opção.
  const availableAcademicYears = React.useMemo(() => {
    return computeAvailableAcademicYears({
      classes,
      courses: coursesList,
      students: allStudents,
      enrollments: allEnrollments,
      currentAcademicYear,
      isClassActiveInAcademicYear,
      getClassStartYear,
      habilitatedMap
    });
  }, [classes, coursesList, allStudents, allEnrollments, currentAcademicYear, isClassActiveInAcademicYear, getClassStartYear, habilitatedMap]);

  // Se o filtro estiver configurado para um ano sem curso, turma ou cadastro ativo,
  // ou ano inexistente nas opções válidas, reseta automaticamente para 'ATUAL'
  useEffect(() => {
    if (
      selectedAcademicYearFilter !== 'ATUAL' &&
      selectedAcademicYearFilter !== 'Todos' &&
      availableAcademicYears.length > 0 &&
      !availableAcademicYears.includes(selectedAcademicYearFilter)
    ) {
      setSelectedAcademicYearFilter('ATUAL');
    }
  }, [availableAcademicYears, selectedAcademicYearFilter, setSelectedAcademicYearFilter]);

  // Import / Promotion Modal State
  const [showImportModal, setShowImportModal] = useState(false);
  const [importSourceClassId, setImportSourceClassId] = useState('');
  const [importTargetAcademicYear, setImportTargetAcademicYear] = useState('2027');
  const [importTargetYear, setImportTargetYear] = useState('2º Ano');
  const [importNewName, setImportNewName] = useState('');
  const [importNewCode, setImportNewCode] = useState('');
  const [importSem1SubjectId, setImportSem1SubjectId] = useState('');
  const [importSem2SubjectId, setImportSem2SubjectId] = useState('');
  const [importMigrateStudents, setImportMigrateStudents] = useState(true);
  const [sourceStudentsCount, setSourceStudentsCount] = useState(0);
  const [sourceStudentsList, setSourceStudentsList] = useState<Array<{ id: string, name: string, registration_number?: string }>>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [studentSearchTerm, setStudentSearchTerm] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importProgressText, setImportProgressText] = useState('');
  const [selectedClassStudentCount, setSelectedClassStudentCount] = useState<number | null>(null);

  // Automatic semester determination consulting academic calendar dates
  const autoSemester = React.useMemo(() => {
    const now = new Date();
    let settings = acadSettings;
    if (!settings) {
      try {
        const stored = localStorage.getItem('academic_settings_current');
        if (stored) settings = JSON.parse(stored);
      } catch (e) {}
    }

    if (settings && settings.term2_start) {
      const t2Start = new Date(settings.term2_start + 'T00:00:00');
      const t2End = settings.term2_end ? new Date(settings.term2_end + 'T23:59:59') : null;
      if (now >= t2Start && (!t2End || now <= t2End)) {
        return '2º Semestre';
      }
      if (settings.term1_start) {
        const t1Start = new Date(settings.term1_start + 'T00:00:00');
        const t1End = settings.term1_end ? new Date(settings.term1_end + 'T23:59:59') : null;
        if (now >= t1Start && t1End && now <= t1End) {
          return '1º Semestre';
        }
      }
    }

    // Default calendar fallback: Jan-Jun = 1º Semestre, Jul-Dec = 2º Semestre
    return (now.getMonth() + 1) >= 7 ? '2º Semestre' : '1º Semestre';
  }, [acadSettings]);

  // Derived subject IDs for 1º and 2º semester (1º and 2º horario each, total 4 slots)
  const sem1H1SubjectId = React.useMemo(() => {
    if (formData.subject_id_sem1_h1 !== undefined && formData.subject_id_sem1_h1 !== null) {
      return formData.subject_id_sem1_h1;
    }
    if (formData.subject_id_sem1) return formData.subject_id_sem1;
    const currentIds = formData.subject_ids || [];
    const sem1Subs = currentIds.filter(id => {
      const s = subjects.find(sub => sub.id === id);
      return s ? detectSubjectSemester(s) === '1º Semestre' : false;
    });
    return sem1Subs[0] || currentIds[0] || '';
  }, [formData.subject_id_sem1_h1, formData.subject_id_sem1, formData.subject_ids, subjects]);

  const sem1H2SubjectId = React.useMemo(() => {
    if (formData.subject_id_sem1_h2 !== undefined && formData.subject_id_sem1_h2 !== null) {
      return formData.subject_id_sem1_h2;
    }
    const currentIds = formData.subject_ids || [];
    const sem1Subs = currentIds.filter(id => {
      const s = subjects.find(sub => sub.id === id);
      return s ? detectSubjectSemester(s) === '1º Semestre' : false;
    });
    if (sem1Subs.length > 1) {
      return sem1Subs.find(id => id !== sem1H1SubjectId) || '';
    }
    return '';
  }, [formData.subject_id_sem1_h2, formData.subject_ids, subjects, sem1H1SubjectId]);

  const sem2H1SubjectId = React.useMemo(() => {
    if (formData.subject_id_sem2_h1 !== undefined && formData.subject_id_sem2_h1 !== null) {
      return formData.subject_id_sem2_h1;
    }
    if (formData.subject_id_sem2) return formData.subject_id_sem2;
    const currentIds = formData.subject_ids || [];
    const sem2Subs = currentIds.filter(id => {
      const s = subjects.find(sub => sub.id === id);
      return s ? detectSubjectSemester(s) === '2º Semestre' : false;
    });
    return sem2Subs[0] || currentIds.find(id => id !== sem1H1SubjectId && id !== sem1H2SubjectId) || '';
  }, [formData.subject_id_sem2_h1, formData.subject_id_sem2, formData.subject_ids, subjects, sem1H1SubjectId, sem1H2SubjectId]);

  const sem2H2SubjectId = React.useMemo(() => {
    if (formData.subject_id_sem2_h2 !== undefined && formData.subject_id_sem2_h2 !== null) {
      return formData.subject_id_sem2_h2;
    }
    const currentIds = formData.subject_ids || [];
    const sem2Subs = currentIds.filter(id => {
      const s = subjects.find(sub => sub.id === id);
      return s ? detectSubjectSemester(s) === '2º Semestre' : false;
    });
    if (sem2Subs.length > 1) {
      return sem2Subs.find(id => id !== sem2H1SubjectId) || '';
    }
    return '';
  }, [formData.subject_id_sem2_h2, formData.subject_ids, subjects, sem2H1SubjectId]);

  const PREDEFINED_COURSES = React.useMemo(() => {
    const list = coursesList.filter(c => c.status === 'Ativo').map(c => c.name);
    if (list.length === 0) {
      return [
        'Teologia',
        'Latim',
        'Doutrina Social da Igreja',
        'História dos Santos Negros',
        'Outros'
      ];
    }
    if (!list.includes('Outros')) {
      list.push('Outros');
    }
    return list;
  }, [coursesList]);

  const selectedCourseObj = React.useMemo(() => {
    return findCourseByName(coursesList, formData.course);
  }, [coursesList, formData.course]);

  const selectedCourseNormalizedDays = React.useMemo(() => {
    return getNormalizedCourseDays(selectedCourseObj);
  }, [selectedCourseObj]);

  const selectedCourseDurationLabel = React.useMemo(() => {
    return formatCourseDuration(selectedCourseObj);
  }, [selectedCourseObj]);

  const selectedCourseDurationYears = React.useMemo(() => {
    return getCourseDurationYearsCount(selectedCourseObj);
  }, [selectedCourseObj]);

  const selectedClassCourseObj = React.useMemo(() => {
    if (!selectedClass) return undefined;
    const courseName = selectedClass.course || detectCourseFromClass(selectedClass);
    return findCourseByName(coursesList, courseName);
  }, [coursesList, selectedClass]);

  const isNameLocked = React.useMemo(() => {
    if (isCustomNameUnlocked) return false;
    const c = (formData.course || '').trim().toLowerCase();
    return !c.includes('outros');
  }, [formData.course, isCustomNameUnlocked]);

  const generateAutoClassName = React.useCallback((course: string, startYear: string | number, academicYear: string) => {
    if (!course || !startYear) return '';

    const yrStr = String(startYear).trim();
    if (!yrStr || yrStr.length < 2) return '';
    const yr2Digits = yrStr.slice(-2);
    const fullStartYear = yrStr.length === 4 ? parseInt(yrStr, 10) : 2000 + parseInt(yr2Digits, 10);

    const cleanCourse = course.trim().toUpperCase();
    if (!cleanCourse || cleanCourse === 'OUTROS') {
      return `TURMA ${fullStartYear}`;
    }

    // Regra: Uma nova turma terá sempre o Nome do Curso + Ano Letivo Original de Início, sem nenhum outro complemento
    return `${cleanCourse} ${fullStartYear}`;
  }, []);

  const courseSuggestions = React.useMemo(() => {
    const set = new Set<string>();
    PREDEFINED_COURSES.forEach(c => set.add(c.toUpperCase()));
    classes.forEach(c => {
      if (c.name) set.add(c.name.trim().toUpperCase());
    });
    return Array.from(set);
  }, [classes, PREDEFINED_COURSES]);

  const getSubjectsForCourseAndYear = React.useCallback((allSubjects: Subject[], courseName: string, yearStr: string) => {
    if (!yearStr) return [];
    const targetYearTag = normalizeAcademicYearTag(yearStr);
    const yearMatched = allSubjects.filter(s => {
      if (!isSubjectActive(s)) return false;
      const subYearTag = normalizeAcademicYearTag(s.year);
      if (targetYearTag === 'curso extra') return subYearTag === 'curso extra' || !subYearTag;
      return subYearTag === targetYearTag;
    });

    if (!courseName) return [];

    const lowerCourse = courseName.toLowerCase().trim();
    if (lowerCourse.includes('outros')) return yearMatched;

    const STOP_WORDS = new Set([
      'de', 'da', 'do', 'dos', 'das', 'na', 'no', 'nas', 'nos',
      'para', 'com', 'em', 'e', 'a', 'o', 'os', 'as', 'por'
    ]);

    return yearMatched.filter(s => {
      const sCourse = ((s as any).course || '').toLowerCase();
      const sName = (s.name || '').toLowerCase();
      const sProgram = (s.program_content || '').toLowerCase();

      if (sCourse && sCourse.includes(lowerCourse)) return true;

      if (lowerCourse.includes('teologia')) {
        if (sCourse && !sCourse.includes('teologia')) return false;
        const isLatim = sName.includes('latim');
        const isDsi = sName.includes('doutrina') || sName.includes('dsi');
        const isHsn = sName.includes('santos') || sName.includes('negros') || sName.includes('hsn');
        return !isLatim && !isDsi && !isHsn;
      }

      if (lowerCourse.includes('latim')) {
        return sName.includes('latim') || sProgram.includes('latim') || sCourse.includes('latim');
      }

      if (lowerCourse.includes('doutrina')) {
        return sName.includes('doutrina') || sName.includes('dsi') || sProgram.includes('doutrina') || sCourse.includes('doutrina');
      }

      if (lowerCourse.includes('santos') || lowerCourse.includes('negros')) {
        return sName.includes('santos') || sName.includes('negros') || sName.includes('hsn') || sProgram.includes('santos') || sCourse.includes('santos');
      }

      const firstWord = lowerCourse
        .split(/\s+/)
        .filter(w => !STOP_WORDS.has(w))[0];

      if (firstWord && firstWord.length >= 3) {
        return sName.includes(firstWord) || sProgram.includes(firstWord) || sCourse.includes(firstWord);
      }

      return false;
    });
  }, []);

  const autoFoundSubjects = React.useMemo(() => {
    if (!formData.year || !formData.course) return [];
    return getSubjectsForCourseAndYear(subjects, formData.course, formData.year);
  }, [subjects, formData.year, formData.course, getSubjectsForCourseAndYear]);

  const sem1AutoSubs = React.useMemo(() => {
    const s1h1 = subjects.find(s => s.id === sem1H1SubjectId);
    const s1h2 = subjects.find(s => s.id === sem1H2SubjectId);
    if (s1h1 || s1h2) return [s1h1, s1h2].filter(Boolean) as Subject[];
    return autoFoundSubjects.filter(s => detectSubjectSemester(s) === '1º Semestre');
  }, [subjects, sem1H1SubjectId, sem1H2SubjectId, autoFoundSubjects]);

  const sem2AutoSubs = React.useMemo(() => {
    const s2h1 = subjects.find(s => s.id === sem2H1SubjectId);
    const s2h2 = subjects.find(s => s.id === sem2H2SubjectId);
    if (s2h1 || s2h2) return [s2h1, s2h2].filter(Boolean) as Subject[];
    return autoFoundSubjects.filter(s => detectSubjectSemester(s) === '2º Semestre');
  }, [subjects, sem2H1SubjectId, sem2H2SubjectId, autoFoundSubjects]);

  const handleSelectCourseStartYearAndAcademicYear = React.useCallback((
    newCourse: string,
    newStartYear: string | number,
    newAcademicYear: string
  ) => {
    const matched = getSubjectsForCourseAndYear(subjects, newCourse, newAcademicYear);

    const sem1Subs = matched.filter(s => detectSubjectSemester(s) === '1º Semestre');
    const sem2Subs = matched.filter(s => detectSubjectSemester(s) === '2º Semestre');

    const s1h1 = sem1Subs[0]?.id || '';
    const s1h2 = sem1Subs[1]?.id || '';
    const s2h1 = sem2Subs[0]?.id || '';
    const s2h2 = sem2Subs[1]?.id || '';
    const cleanSubjectIds = Array.from(new Set([s1h1, s1h2, s2h1, s2h2])).filter(Boolean);

    const autoGeneratedName = generateAutoClassName(newCourse, newStartYear, newAcademicYear);

    setFormData(prev => {
      const cLower = (newCourse || '').toLowerCase();
      const yrStr = String(newStartYear || '').trim();
      const yr2 = yrStr.slice(-2);

      // Only generate autoCode if code is empty or 'AUTO'
      let autoCode = prev.code;
      if (!autoCode || autoCode === 'AUTO') {
        if (cLower.includes('teologia') && yr2) {
          autoCode = `TEO-${yr2}`;
        } else if (cLower.includes('doutrina') && yr2) {
          autoCode = `DSI-${yr2}`;
        } else if (cLower.includes('latim') && yr2) {
          autoCode = `LAT-${yr2}`;
        } else if (cLower.includes('santos') && yr2) {
          autoCode = `HSN-${yr2}`;
        }
      }

      const isCourseChanged = (newCourse || '').trim().toLowerCase() !== (prev.course || '').trim().toLowerCase();
      const matchedCourse = findCourseByName(coursesList, newCourse);
      const courseDefaultDays = getNormalizedCourseDays(matchedCourse);
      let nextDays = prev.days_of_week || [];
      if (isCourseChanged) {
        nextDays = courseDefaultDays;
      } else if (nextDays.length === 0 && courseDefaultDays.length > 0) {
        nextDays = courseDefaultDays;
      }

      // Keep user's entered name without auto-prefilling; user can use 'Sugerir Nome' button if desired
      const finalName = prev.name || '';

      return {
        ...prev,
        course: newCourse,
        start_year: String(newStartYear),
        year: newAcademicYear,
        name: finalName,
        code: prev.code || autoCode,
        days_of_week: nextDays,
        subject_id_sem1_h1: s1h1,
        subject_id_sem1_h2: s1h2,
        subject_id_sem2_h1: s2h1,
        subject_id_sem2_h2: s2h2,
        subject_id_sem1: s1h1 || s1h2 || '',
        subject_id_sem2: s2h1 || s2h2 || '',
        subject_ids: cleanSubjectIds
      };
    });
  }, [subjects, coursesList, generateAutoClassName, getSubjectsForCourseAndYear]);

  const handleSelectYear = React.useCallback((newYear: string) => {
    const currentCourse = formData.course || '';
    const currentStartYear = formData.start_year || new Date().getFullYear();
    handleSelectCourseStartYearAndAcademicYear(currentCourse, currentStartYear, newYear);
  }, [formData.course, formData.start_year, handleSelectCourseStartYearAndAcademicYear]);

  const handleSetSemesterSubject = (semesterNum: 1 | 2, slotNum: 1 | 2, subjectId: string) => {
    let s1h1 = semesterNum === 1 && slotNum === 1 ? subjectId : sem1H1SubjectId;
    let s1h2 = semesterNum === 1 && slotNum === 2 ? subjectId : sem1H2SubjectId;
    let s2h1 = semesterNum === 2 && slotNum === 1 ? subjectId : sem2H1SubjectId;
    let s2h2 = semesterNum === 2 && slotNum === 2 ? subjectId : sem2H2SubjectId;

    if (subjectId) {
      if (!(semesterNum === 1 && slotNum === 1) && s1h1 === subjectId) s1h1 = '';
      if (!(semesterNum === 1 && slotNum === 2) && s1h2 === subjectId) s1h2 = '';
      if (!(semesterNum === 2 && slotNum === 1) && s2h1 === subjectId) s2h1 = '';
      if (!(semesterNum === 2 && slotNum === 2) && s2h2 === subjectId) s2h2 = '';
    }

    const cleanSubjectIds = Array.from(new Set([s1h1, s1h2, s2h1, s2h2])).filter(Boolean);

    setFormData({
      ...formData,
      subject_id_sem1_h1: s1h1,
      subject_id_sem1_h2: s1h2,
      subject_id_sem2_h1: s2h1,
      subject_id_sem2_h2: s2h2,
      subject_id_sem1: s1h1 || s1h2 || '',
      subject_id_sem2: s2h1 || s2h2 || '',
      subject_ids: cleanSubjectIds
    });
  };

  const getSemOptions = (semesterNum: 1 | 2, currentSlotValue?: string) => {
    const targetYearTag = normalizeAcademicYearTag(formData.year);
    const isCursoExtraClass = targetYearTag === 'curso extra';
    return subjects.filter(s => {
      // Sempre manter a disciplina já vinculada neste horário visível no select
      if (currentSlotValue && s.id === currentSlotValue) return true;

      const subYearTag = normalizeAcademicYearTag(s.year);
      const matchesYear = isCursoExtraClass || !targetYearTag || !subYearTag || subYearTag === targetYearTag;

      const semType = detectSubjectSemester(s);
      let matchesSem = true;

      if (semType === '1º Semestre' && semesterNum === 2) matchesSem = false;
      if (semType === '2º Semestre' && semesterNum === 1) matchesSem = false;

      const isActiveOrSelected = isSubjectActive(s) || (formData.subject_ids || []).includes(s.id);
      return matchesYear && matchesSem && isActiveOrSelected;
    });
  };

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  const fetchClasses = React.useCallback(async () => {
    setLoading(true);
    try {
      const [classesData, subjectsData, instData, acadSettingsData, coursesData, studentsData, enrollmentsData] = await Promise.all([
        fetchAll('classes', '*', 'name', true),
        fetchAll('subjects', 'id, name, code, year, semester, status, program_content', 'name', true),
        fetchAll('institution_settings'),
        fetchAll('academic_settings').catch(() => []),
        fetchAll('courses').catch(() => []),
        fetchAll('students', '*', 'name', true).catch(() => []),
        fetchAll('enrollments').catch(() => [])
      ]);

      if (studentsData) setAllStudents(studentsData);
      if (enrollmentsData) setAllEnrollments(enrollmentsData);

      if (coursesData && coursesData.length > 0) {
        setCoursesList(coursesData);
      }

      if (acadSettingsData && acadSettingsData.length > 0) {
        const currentSettings = acadSettingsData.find((s: any) => s.id === 'current') || acadSettingsData[0];
        setAcadSettings(currentSettings);
      }
      
      const normalizedSubjects = (subjectsData || []).map((s: any) => normalizeSubject(s));

      const normalizedClasses = (classesData || []).map((cls: Class) => {
        let normalized = { ...cls };
        
        // Normalize subject_ids (could be array, JSON string, Postgres {a,b}, or single ID)
        let sIds: string[] = [];
        if (Array.isArray((normalized as any).subject_ids)) {
          sIds = (normalized as any).subject_ids;
        } else if (typeof (normalized as any).subject_ids === 'string') {
          const rawSids = String((normalized as any).subject_ids).trim();
          if (rawSids.startsWith('{')) {
            sIds = rawSids.replace(/[{}]/g, '').split(',').map(v => v.trim()).filter(Boolean);
          } else {
            try {
              const parsed = JSON.parse(rawSids);
              sIds = Array.isArray(parsed) ? parsed : [parsed];
            } catch (e) {
              sIds = rawSids ? [rawSids] : [];
            }
          }
        } else if ((normalized as any).subject_id) {
          sIds = [(normalized as any).subject_id];
        }

        let isSpecial = false;
        let metaSem1H1 = (normalized as any).subject_id_sem1_h1 || (normalized as any).subject_id_sem1 || '';
        let metaSem1H2 = (normalized as any).subject_id_sem1_h2 || '';
        let metaSem2H1 = (normalized as any).subject_id_sem2_h1 || (normalized as any).subject_id_sem2 || '';
        let metaSem2H2 = (normalized as any).subject_id_sem2_h2 || '';

        if (normalized.observations) {
          const match = normalized.observations.match(/\[METADATA:(\{[\s\S]*?\})\]/);
          if (match && match[1]) {
            try {
              const meta = JSON.parse(match[1]);
              if (!normalized.year) normalized.year = meta.year;
              if (!normalized.semester) normalized.semester = meta.semester || meta.semester_id;
              if (meta.course && !(normalized as any).course) {
                (normalized as any).course = meta.course;
              }
              if (meta.start_year && (!normalized.start_year || String(normalized.start_year).trim() === '')) {
                (normalized as any).start_year = String(meta.start_year).trim();
              }
              if (meta.unit_id && (!normalized.unit_id || normalized.unit_id === 'matriz' || meta.unit_id !== 'matriz')) {
                normalized.unit_id = meta.unit_id;
              }
              if (meta.subject_id_sem1_h1 !== undefined) metaSem1H1 = meta.subject_id_sem1_h1;
              if (meta.subject_id_sem1_h2 !== undefined) metaSem1H2 = meta.subject_id_sem1_h2;
              if (meta.subject_id_sem2_h1 !== undefined) metaSem2H1 = meta.subject_id_sem2_h1;
              if (meta.subject_id_sem2_h2 !== undefined) metaSem2H2 = meta.subject_id_sem2_h2;
              if (meta.subject_id_sem1 !== undefined && !metaSem1H1) metaSem1H1 = meta.subject_id_sem1;
              if (meta.subject_id_sem2 !== undefined && !metaSem2H1) metaSem2H1 = meta.subject_id_sem2;
              if (meta.subject_ids && Array.isArray(meta.subject_ids) && meta.subject_ids.length > 0) {
                sIds = meta.subject_ids;
              } else if (sIds.length === 0 && meta.subject_id) {
                sIds = [meta.subject_id];
              }
              isSpecial = !!meta.is_special;
              if (meta.monthly_fee !== undefined && meta.monthly_fee !== null && Number(meta.monthly_fee) >= 0) {
                (normalized as any).monthly_fee = Number(meta.monthly_fee);
              }
            } catch (e) {}
          }

          const unitTagMatch = normalized.observations.match(/\[UNIT_ID:([^\]]+)\]/);
          if (unitTagMatch && unitTagMatch[1]) {
            const tagVal = unitTagMatch[1].trim();
            if (tagVal && (!normalized.unit_id || normalized.unit_id === 'matriz' || tagVal !== 'matriz')) {
              normalized.unit_id = tagVal;
            }
          }
        }

        if (!(normalized as any).course) {
          (normalized as any).course = detectCourseFromClass(normalized);
        }

        // Infer sem1 and sem2 slots ONLY if class has no linked subjects at all and is a regular curriculum year
        const normYearTag = normalizeAcademicYearTag(normalized.year);
        if (!metaSem1H1 && !metaSem1H2 && !metaSem2H1 && !metaSem2H2 && sIds.length === 0 && normYearTag && normYearTag !== 'curso extra') {
          const courseMatched = (normalized as any).course
            ? getSubjectsForCourseAndYear(normalizedSubjects, (normalized as any).course, normalized.year || '')
            : [];
          const yearSubs = courseMatched.length > 0
            ? courseMatched
            : normalizedSubjects.filter(s => isSubjectActive(s) && doesSubjectYearMatchClass(s.year, normalized));
          const yearSem1 = yearSubs.filter(s => detectSubjectSemester(s) === '1º Semestre');
          const yearSem2 = yearSubs.filter(s => detectSubjectSemester(s) === '2º Semestre');

          if (!metaSem1H1 && yearSem1[0]) metaSem1H1 = yearSem1[0].id;
          if (!metaSem1H2 && yearSem1[1]) metaSem1H2 = yearSem1[1].id;
          if (!metaSem2H1 && yearSem2[0]) metaSem2H1 = yearSem2[0].id;
          if (!metaSem2H2 && yearSem2[1]) metaSem2H2 = yearSem2[1].id;
        }

        if ((!metaSem1H1 && !metaSem1H2 && !metaSem2H1 && !metaSem2H2) && sIds.length > 0) {
          const loadedSubs = sIds.map(sid => normalizedSubjects.find(s => s.id === sid)).filter(Boolean);
          const s1List = loadedSubs.filter(s => detectSubjectSemester(s) === '1º Semestre');
          const s2List = loadedSubs.filter(s => detectSubjectSemester(s) === '2º Semestre');

          if (!metaSem1H1 && s1List[0]) metaSem1H1 = s1List[0].id;
          if (!metaSem1H2 && s1List[1]) metaSem1H2 = s1List[1].id;
          if (!metaSem2H1 && s2List[0]) metaSem2H1 = s2List[0].id;
          if (!metaSem2H2 && s2List[1]) metaSem2H2 = s2List[1].id;

          if (!metaSem1H1 && !metaSem2H1) {
            metaSem1H1 = sIds[0] || '';
            metaSem1H2 = sIds[1] || '';
            metaSem2H1 = sIds[2] || '';
            metaSem2H2 = sIds[3] || '';
          }
        }

        const consolidatedSids = Array.from(new Set([metaSem1H1, metaSem1H2, metaSem2H1, metaSem2H2, ...sIds])).filter(Boolean);

        (normalized as any).subject_id_sem1_h1 = metaSem1H1;
        (normalized as any).subject_id_sem1_h2 = metaSem1H2;
        (normalized as any).subject_id_sem2_h1 = metaSem2H1;
        (normalized as any).subject_id_sem2_h2 = metaSem2H2;
        (normalized as any).subject_id_sem1 = metaSem1H1 || metaSem1H2;
        (normalized as any).subject_id_sem2 = metaSem2H1 || metaSem2H2;
        normalized.subject_ids = consolidatedSids;
        (normalized as any).is_special = isSpecial;

        // Automatic semester based on class subjects or calendar date if not manually set
        if (!normalized.semester) {
          const clsSubs = consolidatedSids.map(sid => normalizedSubjects.find(s => s.id === sid)).filter(Boolean);
          const hasSem1 = clsSubs.some(s => (s?.semester || '').includes('1'));
          const hasSem2 = clsSubs.some(s => (s?.semester || '').includes('2'));
          if (hasSem1 && hasSem2) {
            normalized.semester = 'Anual';
          } else if (hasSem1) {
            normalized.semester = '1º Semestre';
          } else if (hasSem2) {
            normalized.semester = '2º Semestre';
          } else {
            normalized.semester = 'Anual';
          }
        }

        // Regra Fundamental: Não existe 5º Ano. Se a turma atingir este patamar ou estiver cadastrada como 5º Ano, converte para Curso Extra.
        const yrStr = (normalized.year || '').toLowerCase();
        if (yrStr.includes('5º') || yrStr.includes('5°') || yrStr.includes('5 ano') || yrStr.includes('5ª') || yrStr.includes('5a') || yrStr.includes('5th')) {
          normalized.year = 'Curso Extra';
        }

        return normalized;
      });

      // Deduplica turmas e disciplinas por ID para garantir integridade de chaves
      const seenClassIds = new Set<string>();
      const uniqueClasses: Class[] = [];
      for (const cls of normalizedClasses) {
        const idStr = String(cls.id || cls.code || '');
        if (idStr && !seenClassIds.has(idStr)) {
          seenClassIds.add(idStr);
          uniqueClasses.push(cls);
        } else if (!idStr) {
          uniqueClasses.push(cls);
        }
      }

      const seenSubjectIds = new Set<string>();
      const uniqueSubjects: Subject[] = [];
      for (const s of normalizedSubjects) {
        const idStr = String(s.id || s.code || '');
        if (idStr && !seenSubjectIds.has(idStr)) {
          seenSubjectIds.add(idStr);
          uniqueSubjects.push(s);
        } else if (!idStr) {
          uniqueSubjects.push(s);
        }
      }

      setClasses(uniqueClasses);
      setSubjects(uniqueSubjects);
      if (instData && instData.length > 0) setInst(instData[0]);
    } catch (error) {
      console.error('Error fetching classes:', error);
    } finally {
      setLoading(false);
    }
  }, [getSubjectsForCourseAndYear]);

  useEffect(() => {
    fetchClasses();
  }, [fetchClasses]);

  useEffect(() => {
    if (!selectedClass) {
      setSelectedClassStudentCount(null);
      setModalStudents([]);
      return;
    }

    let isMounted = true;
    Promise.all([
      fetchAll('enrollments').catch(() => []),
      fetchAll('students').catch(() => [])
    ]).then(([enrollments, studentsData]) => {
      if (!isMounted) return;
      const matched = filterStudentsForClass(studentsData || [], selectedClass.id, enrollments || [], true);
      setModalStudents(matched);
      setSelectedClassStudentCount(matched.length);
    });

    return () => { isMounted = false; };
  }, [selectedClass]);

  const handleOpenStudentsModal = React.useCallback(async (targetClass?: Class) => {
    const clsToUse = targetClass || selectedClass;
    if (!clsToUse) return;
    
    setShowStudentsModal(true);
    setLoadingModalStudents(true);
    setModalSearchTerm('');

    try {
      const [enrollments, studentsData] = await Promise.all([
        fetchAll('enrollments').catch(() => []),
        fetchAll('students').catch(() => [])
      ]);

      const matched = filterStudentsForClass(studentsData || [], clsToUse.id, enrollments || [], true);

      setModalStudents(matched);
      setSelectedClassStudentCount(matched.length);
    } catch (err) {
      console.error('Erro ao carregar lista de alunos:', err);
    } finally {
      setLoadingModalStudents(false);
    }
  }, [selectedClass]);

  const todayLocalStr = getTodayLocalYYYYMMDD();

  const restorableAllForSelectedClass = React.useMemo(() => {
    const targetClsId = selectedClass?.id || '';
    if (!targetClsId) return [];
    return findRestorableClassStudents({
      students: allStudents,
      classId: targetClsId,
      enrollments: allEnrollments,
      dateFilterMode: 'all',
      targetDate: todayLocalStr
    });
  }, [allStudents, allEnrollments, selectedClass?.id, todayLocalStr]);

  const restorableTodayCountForSelectedClass = React.useMemo(() => {
    return restorableAllForSelectedClass.filter(c => c.inactivationDate === todayLocalStr).length;
  }, [restorableAllForSelectedClass, todayLocalStr]);

  const effectiveRestoreClassId = restoreTargetClass?.id || selectedClass?.id || '';

  const modalRestorableAll = React.useMemo(() => {
    if (!effectiveRestoreClassId) return [];
    return findRestorableClassStudents({
      students: allStudents,
      classId: effectiveRestoreClassId,
      enrollments: allEnrollments,
      attendances: restoreClassAttendances,
      grades: restoreClassGrades,
      dateFilterMode: 'all',
      targetDate: restoreFilterDate || todayLocalStr
    });
  }, [allStudents, allEnrollments, restoreClassAttendances, restoreClassGrades, effectiveRestoreClassId, restoreFilterDate, todayLocalStr]);

  const modalRestorableDateMatches = React.useMemo(() => {
    const targetD = normalizeYYYYMMDD(restoreFilterDate) || todayLocalStr;
    return modalRestorableAll.filter(c => c.inactivationDate === targetD);
  }, [modalRestorableAll, restoreFilterDate, todayLocalStr]);

  const filteredRestoreCandidates = React.useMemo(() => {
    const baseList = restoreDateFilterMode === 'date' ? modalRestorableDateMatches : modalRestorableAll;
    const term = restoreSearchTerm.trim();
    if (!term) return baseList;
    return baseList
      .filter(c => matchesStudentSearch(c.student, term))
      .sort((a, b) => {
        const rankA = calculateStudentSearchRank(a.student, term);
        const rankB = calculateStudentSearchRank(b.student, term);
        if (rankA !== rankB) return rankA - rankB;
        return String(a.student.name || '').localeCompare(String(b.student.name || ''), 'pt-BR', { sensitivity: 'base' });
      });
  }, [restoreDateFilterMode, modalRestorableDateMatches, modalRestorableAll, restoreSearchTerm]);

  const handleOpenRestoreStudentsModal = React.useCallback(async (targetClass?: Class) => {
    const clsToUse = targetClass || selectedClass;
    if (!clsToUse?.id) return;

    const reqId = ++restoreRequestIdRef.current;
    const todayStr = getTodayLocalYYYYMMDD();
    setRestoreTargetClass(clsToUse);
    setRestoreSearchTerm('');
    setRestoreFilterDate(todayStr);
    setRestoreAutoFallbackNotice('');
    setSelectedRestoreStudentIds([]);
    setReactivateClassOnRestore(normalizeClassStatus(clsToUse.status) !== 'Ativo');
    setRestoreClassAttendances([]);
    setRestoreClassGrades([]);
    setIsLoadingRestoreCandidates(true);
    setShowRestoreStudentsModal(true);

    try {
      const [freshEnrollments, freshStudents, classAttendances, classGrades] = await Promise.all([
        fetchAll('enrollments').catch(() => allEnrollmentsRef.current),
        fetchAll('students', '*', 'name', true).catch(() => allStudentsRef.current),
        fetchQuery('attendances', 'class_id', '==', clsToUse.id).catch(() => []),
        fetchQuery('grades', 'class_id', '==', clsToUse.id).catch(() => [])
      ]);

      if (reqId !== restoreRequestIdRef.current) return;

      const studentsToUse = Array.isArray(freshStudents) ? freshStudents : allStudentsRef.current;
      const enrollmentsToUse = Array.isArray(freshEnrollments) ? freshEnrollments : allEnrollmentsRef.current;
      const attToUse = Array.isArray(classAttendances) ? classAttendances : [];
      const gradesToUse = Array.isArray(classGrades) ? classGrades : [];

      if (Array.isArray(freshStudents)) setAllStudents(freshStudents);
      if (Array.isArray(freshEnrollments)) setAllEnrollments(freshEnrollments);
      setRestoreClassAttendances(attToUse);
      setRestoreClassGrades(gradesToUse);

      const allCandidates = findRestorableClassStudents({
        students: studentsToUse,
        classId: clsToUse.id,
        enrollments: enrollmentsToUse,
        attendances: attToUse,
        grades: gradesToUse,
        dateFilterMode: 'all',
        targetDate: todayStr
      });

      const todayCandidates = allCandidates.filter(c => c.inactivationDate === todayStr);

      if (todayCandidates.length > 0) {
        setRestoreDateFilterMode('date');
        setRestoreAutoFallbackNotice('');
        setSelectedRestoreStudentIds(todayCandidates.map(c => c.student.id));
      } else if (allCandidates.length > 0) {
        setRestoreDateFilterMode('all');
        setRestoreAutoFallbackNotice(
          `Nenhum aluno desta turma possui inativação registrada exatamente em ${formatDateForDisplay(todayStr)}. Exibindo todos os ${allCandidates.length} aluno(s) inativo(s) vinculados à turma.`
        );
        setSelectedRestoreStudentIds(allCandidates.map(c => c.student.id));
      } else {
        setRestoreDateFilterMode('all');
        setRestoreAutoFallbackNotice('');
        setSelectedRestoreStudentIds([]);
      }
    } catch (err) {
      console.error('Erro ao carregar alunos inativos para restauração:', err);
    } finally {
      if (reqId === restoreRequestIdRef.current) {
        setIsLoadingRestoreCandidates(false);
      }
    }
  }, [selectedClass]);

  const handleExecuteRestoreStudents = React.useCallback(async () => {
    const clsToUse = restoreTargetClass || selectedClass;
    if (!clsToUse?.id) return;

    const activeTabList = restoreDateFilterMode === 'date' ? modalRestorableDateMatches : modalRestorableAll;
    const visibleSet = new Set(activeTabList.map(c => c.student.id));
    const candidatesToRestore = modalRestorableAll.filter(
      c => visibleSet.has(c.student.id) && selectedRestoreStudentIds.includes(c.student.id)
    );

    if (candidatesToRestore.length === 0) return;

    setIsRestoringStudents(true);
    try {
      const todayStr = getTodayLocalYYYYMMDD();
      const targetDateForEnr = restoreDateFilterMode === 'date'
        ? (normalizeYYYYMMDD(restoreFilterDate) || todayStr)
        : undefined;
      const validClassIds = new Set(classes.map(c => c.id));

      for (const candidate of candidatesToRestore) {
        const st = candidate.student;
        const studentEnrs = allEnrollments.filter(e => doesStudentMatchEnrollment(st, e));

        const plan = buildEnrollmentRestorationPlan({
          student: st,
          studentEnrollments: studentEnrs,
          targetClassId: clsToUse.id,
          restorationTargetDate: candidate.inactivationDate || targetDateForEnr,
          todayDate: todayStr
        });

        for (const enrId of plan.reactivateEnrollmentIds) {
          const existingEnr = studentEnrs.find(e => e.id === enrId);
          if (existingEnr) {
            await saveData('enrollments', enrId, {
              status: 'Ativo',
              inactivation_date: null,
              ...('exit_date' in existingEnr ? { exit_date: null } : {}),
              ...('active' in existingEnr ? { active: true } : {}),
              ...('is_active' in existingEnr ? { is_active: true } : {})
            });
          }
        }

        if (plan.createEnrollment) {
          await saveData('enrollments', undefined, {
            student_id: st.id,
            class_id: clsToUse.id,
            unit_id: st.unit_id || clsToUse.unit_id || (globalUnitId && globalUnitId !== 'all' ? globalUnitId : 'matriz'),
            academic_year: currentAcademicYear,
            status: 'Ativo',
            enrollment_date: plan.enrollmentDateForNew,
            inactivation_date: null
          });
        }

        const hasActiveOtherClass = studentEnrs.some(
          e => e.class_id && e.class_id !== clsToUse.id && isEnrollmentActive(e)
        );
        const studentPatch = buildStudentReactivationPatch({
          student: st,
          targetClassId: clsToUse.id,
          validClassIds,
          hasActiveOtherClass
        });

        await saveData('students', st.id, studentPatch);
      }

      // Se a turma ainda estiver encerrada/inativa e a opção estiver marcada, reativa também a turma
      let reactivatedClassFlag = false;
      if (normalizeClassStatus(clsToUse.status) !== 'Ativo' && reactivateClassOnRestore) {
        const cleanedClassObs = String(clsToUse.observations || '')
          .replace(/\[Curso Concluído[^\]]*\]/g, '')
          .trim();
        const existingEndDate = (clsToUse as any).end_date;
        const parsedEndYear = existingEndDate ? parseInt(String(existingEndDate).substring(0, 4), 10) : NaN;
        const clearedEndDate = !isNaN(parsedEndYear) && parsedEndYear < currentYearNum ? null : existingEndDate;
        const updatedCls: any = {
          ...clsToUse,
          status: 'Ativo',
          observations: cleanedClassObs,
          ...(clearedEndDate !== existingEndDate ? { end_date: clearedEndDate } : {})
        };
        await saveData('classes', clsToUse.id, sanitizeClassPersistPayload(updatedCls));
        setClasses(prev => prev.map(c => c.id === clsToUse.id ? updatedCls : c));
        if (selectedClass?.id === clsToUse.id) {
          setSelectedClass(updatedCls);
          setFormData(prev => ({
            ...prev,
            status: 'Ativo',
            observations: cleanedClassObs,
            ...(clearedEndDate !== existingEndDate ? { end_date: clearedEndDate } : {})
          }));
        }
        reactivatedClassFlag = true;
      }

      const [freshEnrollments, freshStudents] = await Promise.all([
        fetchAll('enrollments').catch(() => []),
        fetchAll('students', '*', 'name', true).catch(() => [])
      ]);
      const finalStudents = Array.isArray(freshStudents) ? freshStudents : allStudents;
      const finalEnrollments = Array.isArray(freshEnrollments) ? freshEnrollments : allEnrollments;

      if (Array.isArray(freshStudents)) setAllStudents(freshStudents);
      if (Array.isArray(freshEnrollments)) setAllEnrollments(freshEnrollments);

      const activeMatched = filterStudentsForClass(
        finalStudents,
        clsToUse.id,
        finalEnrollments,
        true
      );
      setModalStudents(activeMatched);
      setSelectedClassStudentCount(activeMatched.length);

      setShowRestoreStudentsModal(false);
      setSelectedRestoreStudentIds([]);
      setRestoreAutoFallbackNotice('');
      setNotification({
        type: 'success',
        message: reactivatedClassFlag
          ? `${candidatesToRestore.length} aluno(s) restaurado(s) e turma "${clsToUse.name}" reativada com sucesso!`
          : `${candidatesToRestore.length} aluno(s) restaurado(s) para Ativo na turma "${clsToUse.name}" com sucesso!`
      });
    } catch (err: any) {
      console.error('Erro ao restaurar alunos da turma:', err);
      setNotification({
        type: 'error',
        message: 'Erro ao restaurar alunos: ' + (err?.message || 'Erro desconhecido')
      });
    } finally {
      setIsRestoringStudents(false);
    }
  }, [
    restoreTargetClass,
    selectedClass,
    restoreDateFilterMode,
    modalRestorableDateMatches,
    modalRestorableAll,
    selectedRestoreStudentIds,
    restoreFilterDate,
    allEnrollments,
    allStudents,
    classes,
    reactivateClassOnRestore,
    currentYearNum,
    globalUnitId,
    currentAcademicYear
  ]);

  const handleExportClassStudentListPDF = React.useCallback(() => {
    if (!selectedClass && !formData.name) return;
    const className = selectedClass?.name || formData.name || 'Turma';
    const classCode = selectedClass?.code || formData.code || '---';

    const doc = new jsPDF();
    const margin = 15;
    const pageWidth = doc.internal.pageSize.width;
    const pageHeight = doc.internal.pageSize.height;

    // 1. Institutional Header with prominent logo
    const logoToUse = inst?.logo_url || DEFAULT_LOGO;
    let textStartX = margin;
    if (logoToUse) {
      try {
        doc.addImage(logoToUse, 'auto', margin, 12, 20, 20);
        textStartX = margin + 24;
      } catch (e) {
        try {
          doc.addImage(logoToUse, 'PNG', margin, 12, 20, 20);
          textStartX = margin + 24;
        } catch (err2) {
          console.error('Error adding logo to PDF', err2);
        }
      }
    }

    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'bold');
    doc.text((inst?.city_uf ? `DIOCESE DE ${inst.city_uf.split('/')[0].toUpperCase()}` : (inst?.diocese_name || 'DIOCESE DE GUARULHOS')).toUpperCase(), textStartX, 17);

    doc.setFontSize(14.5);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.text((inst?.name || 'ESCOLA DIOCESANA DE MINISTÉRIOS').toUpperCase(), textStartX, 23.5);

    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'bold');
    doc.text((inst?.subtitle || 'PE. JOSÉ FERNANDO DE BRITO').toUpperCase(), textStartX, 29.5);

    // Header divider line (horizontal continuous stroke matching border-b-2 border-slate-900)
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.8);
    doc.line(margin, 34.5, pageWidth - margin, 34.5);

    // 2. Document Title & Metadata (Centered with standard underline)
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    const docTitle = 'LISTA DE ALUNOS MATRICULADOS';
    doc.text(docTitle, pageWidth / 2, 44, { align: 'center', charSpace: 1.0 });

    const titleWidth = doc.getTextWidth(docTitle);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.8);
    doc.line(pageWidth / 2 - (titleWidth / 2) - 10, 46.5, pageWidth / 2 + (titleWidth / 2) + 10, 46.5);

    // Metadata line
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'bold');
    doc.text(`TURMA: ${className.toUpperCase()} (${classCode})`, margin, 52.5);

    const rightMetaParts = [`TOTAL: ${modalStudents.length} ALUNO(S)`];
    if (includeEmissionDate) {
      rightMetaParts.push(`EMISSÃO: ${new Date().toLocaleDateString('pt-BR')}`);
    }
    doc.text(rightMetaParts.join('  •  '), pageWidth - margin, 52.5, { align: 'right' });

    // 3. Table of Students
    const tableRows = modalStudents.map((s, idx) => [
      idx + 1,
      (s.name || s.full_name || '---').toUpperCase(),
      formatRegistrationNumber(s.registration_number || s.code, '---'),
      s.cpf || '---',
      s.status || 'Ativo'
    ]);

    autoTable(doc, {
      startY: 56.5,
      head: [['#', 'NOME DO ALUNO', 'MATRÍCULA', 'CPF', 'STATUS']],
      body: tableRows,
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8 },
      styles: { fontSize: 8, cellPadding: 2.5, font: 'helvetica' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: margin, right: margin, bottom: 25 }
    });

    // 4. Standard Institutional Footer (2 Colunas, 3 Linhas - Padrão Exato de Formulários)
    const totalPages = (doc as any).internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      
      // Linha divisória horizontal contínua do rodapé (idêntica a border-t-2 border-slate-900)
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.8);
      doc.line(margin, pageHeight - 19, pageWidth - margin, pageHeight - 19);

      // Coluna da Esquerda (Dados Institucionais / Endereço) - Exatamente 3 linhas (Fonte 7pt, bold, #0f172a)
      doc.setFontSize(7);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      
      const addrLine1 = (inst?.address || 'AV. VENUS, 195 - ITAPEGICA - GUARULHOS/SP').toUpperCase();
      const addrLine2 = [
        inst?.cep ? `CEP: ${inst.cep}` : 'CEP: 07044-170',
        inst?.city_uf ? `- ${inst.city_uf}` : '- GUARULHOS/SP'
      ].filter(Boolean).join(' ').toUpperCase();
      const addrLine3 = `Telefone: ${inst?.phone || '(11) 2421-2935'}`;
      
      doc.text(addrLine1, margin, pageHeight - 14.5);
      doc.text(addrLine2, margin, pageHeight - 11);
      doc.text(addrLine3, margin, pageHeight - 7.5);
      if (isInstitutionPhoneWhatsapp(inst)) {
        const phoneW = doc.getTextWidth(addrLine3);
        drawPdfWhatsAppIcon(doc, margin + phoneW + 1.4, pageHeight - 7.5, 2.5);
      }

      // Coluna da Direita (Atendimento Secretaria & Paginação) - Exatamente 3 linhas (Fonte 7pt, bold, #0f172a)
      doc.setFontSize(7);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      
      doc.text('ATENDIMENTO SECRETARIA:', pageWidth - margin, pageHeight - 14.5, { align: 'right' });
      
      const secLine = inst?.secretary ? inst.secretary.replace(/\n/g, ' ') : 'quarta a sexta-feira das 14h as 18h';
      doc.text(secLine, pageWidth - margin, pageHeight - 11, { align: 'right' });
      
      const emailAndPage = [
        inst?.email ? inst.email.toLowerCase() : 'email@email.com.br',
        `Página ${i} de ${totalPages}`
      ].join('  •  ');
      doc.text(emailAndPage, pageWidth - margin, pageHeight - 7.5, { align: 'right' });
    }

    // 4. Direct Print Execution (No File Save Download)
    doc.autoPrint();
    const blob = doc.output('blob');
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.src = url;
    document.body.appendChild(iframe);

    iframe.onload = () => {
      setTimeout(() => {
        if (iframe.contentWindow) {
          const cleanup = () => {
            try {
              if (document.body.contains(iframe)) {
                document.body.removeChild(iframe);
              }
            } catch (e) {}
            URL.revokeObjectURL(url);
          };

          try {
            iframe.contentWindow.addEventListener('afterprint', cleanup);
          } catch (e) {}

          try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
            setTimeout(cleanup, 12000);
          } catch (e) {
            console.warn("Direct print failed on iframe, downloading PDF:", e);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Diario_Classe_${selectedClass?.code || 'Turma'}.pdf`;
            a.click();
            cleanup();
          }
        }
      }, 300);
    };
  }, [selectedClass, formData, modalStudents, inst, includeEmissionDate]);

  const handleSelectClass = React.useCallback((cls: Class) => {
    setSelectedClass(cls);
    const startYearFromDate = cls.start_date ? cls.start_date.substring(0, 4) : String(new Date().getFullYear());
    const detectedCourse = cls.course || detectCourseFromClass(cls) || (PREDEFINED_COURSES.find(c => (cls.name || '').toUpperCase().includes(c.toUpperCase())) || 'Teologia');
    
    setFormData({
      ...cls,
      monthly_fee: (cls as any).monthly_fee !== undefined ? (cls as any).monthly_fee : undefined,
      course: detectedCourse,
      start_year: (cls as any).start_year || startYearFromDate,
      start_date: cls.start_date ? formatDateForDisplay(cls.start_date) : '',
      subject_id_sem1_h1: (cls as any).subject_id_sem1_h1 || (cls as any).subject_id_sem1 || '',
      subject_id_sem1_h2: (cls as any).subject_id_sem1_h2 || '',
      subject_id_sem2_h1: (cls as any).subject_id_sem2_h1 || (cls as any).subject_id_sem2 || '',
      subject_id_sem2_h2: (cls as any).subject_id_sem2_h2 || '',
      subject_id_sem1: (cls as any).subject_id_sem1 || '',
      subject_id_sem2: (cls as any).subject_id_sem2 || '',
      subject_ids: cls.subject_ids || [],
      unit_id: cls.unit_id || 'matriz'
    });
    setIsEditing(false);
    setHoverShowList(false);
  }, [PREDEFINED_COURSES]);

  // Restaura a turma e reabre o modal de alunos ao retornar da ficha do aluno ou do Dashboard
  useEffect(() => {
    const state = location.state as any;
    if (!state) return;

    const navSignature = `${location.key || 'nav'}:${JSON.stringify(state)}`;
    if (handledLocationNavRef.current === navSignature) return;

    const classId = state.classId;
    const reopenModal = state.reopenModal;
    const openRestoreModal = state.openRestoreModal;
    const reopenUnallocatedModal = state.reopenUnallocatedModal;

    if (reopenUnallocatedModal) {
      handledLocationNavRef.current = navSignature;
      setShowUnallocatedModal(true);
      navigate(location.pathname, { replace: true, state: null });
      return;
    }

    if (classId && classes.length > 0) {
      handledLocationNavRef.current = navSignature;
      const targetCls = classes.find(c => c.id === classId);
      if (targetCls) {
        const clsUnit = getItemUnitId(targetCls);
        if (globalUnitId && globalUnitId !== 'all' && clsUnit !== 'all' && clsUnit !== 'todas' && !isItemInUnit(clsUnit, globalUnitId, activeUnits)) {
          setNotification({ type: 'error', message: 'Acesso restrito: esta turma pertence a outro polo/unidade.' });
          navigate(location.pathname, { replace: true, state: null });
          return;
        }
        handleSelectClass(targetCls);
        if (openRestoreModal) {
          handleOpenRestoreStudentsModal(targetCls);
        } else if (reopenModal) {
          handleOpenStudentsModal(targetCls);
        }
      }
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.key, location.pathname, location.state, classes, globalUnitId, activeUnits, navigate, handleSelectClass, handleOpenStudentsModal, handleOpenRestoreStudentsModal]);

  const generateClassListPDF = async () => {
    try {
      const doc = new jsPDF();
      const margin = 15;

      const filterSummary = `FILTRO: ${statusFilter.toUpperCase()}`;
      const startY = drawStandardReportHeader(
        doc,
        inst,
        'RELAÇÃO DE TURMAS',
        filterSummary,
        margin
      );

      const tableData = filteredClasses.map(c => {
        const courseMatch = findCourseByName(coursesList, c.course || detectCourseFromClass(c));
        return [
          c.code,
          c.name.toUpperCase(),
          c.year || '---',
          formatCourseDuration(courseMatch) || '---',
          (c.days_of_week || []).join(', '),
          c.status || 'Ativo'
        ];
      });

      autoTable(doc, {
        startY,
        head: [['CÓD.', 'NOME DA TURMA', 'ANO', 'DURAÇÃO', 'DIAS', 'STATUS']],
        body: tableData,
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8, fontStyle: 'bold' },
        styles: { fontSize: 7, cellPadding: 2.5, font: 'helvetica' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        margin: { left: margin, right: margin, bottom: 25 }
      });

      drawStandardReportFooter(doc, inst, margin);

      doc.autoPrint();
      const blob = doc.output('blob');
      const url = URL.createObjectURL(blob);
      const iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      iframe.src = url;
      document.body.appendChild(iframe);
      iframe.onload = () => {
        setTimeout(() => {
          if (iframe.contentWindow) {
            const cleanup = () => {
              try {
                if (document.body.contains(iframe)) {
                  document.body.removeChild(iframe);
                }
              } catch (e) {}
              URL.revokeObjectURL(url);
            };

            try {
              iframe.contentWindow.addEventListener('afterprint', cleanup);
            } catch (e) {
              console.warn("Could not add afterprint listener on Classes iframe:", e);
              setTimeout(cleanup, 15000);
            }
            try {
              iframe.contentWindow.print();
            } catch (e) {
              console.warn("Print call failed on Classes iframe, downloading PDF instead:", e);
              doc.save("Lista_Turmas.pdf");
              setNotification({
                type: 'success',
                message: 'A impressão direta em iframe foi bloqueada pelo navegador. O arquivo PDF foi baixado para você imprimir manualmente.'
              });
              cleanup();
            }

            // Long fallback to clean up iframe in case afterprint doesn't trigger
            setTimeout(cleanup, 300000);
          } else {
            try {
              if (document.body.contains(iframe)) {
                document.body.removeChild(iframe);
              }
            } catch (e) {}
            URL.revokeObjectURL(url);
          }
        }, 300);
      };
    } catch (error) {
      console.error('Error generating class list PDF:', error);
      setNotification({ type: 'error', message: 'Erro ao gerar relatório de turmas.' });
    }
  };

  const handleNew = () => {
    setSelectedClass(null);

    // Suggest next numeric code
    const maxCode = classes.reduce((max, c) => {
      const num = parseInt(c.code, 10);
      return !isNaN(num) ? Math.max(max, num) : max;
    }, 0);
    const nextCode = String(maxCode + 1).padStart(3, '0');

    setFormData({
      course: '',
      start_year: '',
      name: '',
      code: nextCode,
      status: 'Ativo',
      days_of_week: [],
      year: '',
      start_date: '',
      semester: '1º Semestre',
      subject_id_sem1_h1: '',
      subject_id_sem1_h2: '',
      subject_id_sem2_h1: '',
      subject_id_sem2_h2: '',
      subject_id_sem1: '',
      subject_id_sem2: '',
      subject_ids: [],
      is_special: false,
      monthly_fee: undefined,
      unit_id: globalUnitId !== 'all' ? globalUnitId : (activeUnits[0]?.id || 'matriz')
    });
    setIsEditing(true);
    setHoverShowList(false);
  };

  const toggleDay = (day: string) => {
    if (!isEditing) return;
    const current = formData.days_of_week || [];
    if (current.includes(day)) {
      setFormData({ ...formData, days_of_week: current.filter(d => d !== day) });
    } else {
      setFormData({ ...formData, days_of_week: [...current, day] });
    }
  };

  const handleSave = async () => {
    if (selectedClass && !canManipulateClass(selectedClass)) {
      setNotification({
        type: 'error',
        message: 'Você não tem permissão para alterar turmas de outra unidade.'
      });
      return;
    }

    // Validate Mandatory Fields 1, 2, and 3
    if (!formData.course) {
      setNotification({ type: 'error', message: 'Atenção: O Campo 1 (Curso Escolhido) é obrigatório!' });
      return;
    }

    const startYrNum = parseInt(String(formData.start_year || ''), 10);
    if (!formData.start_year || isNaN(startYrNum) || startYrNum < 1999 || startYrNum > 2100) {
      setNotification({ type: 'error', message: 'Atenção: O Campo 2 (Ano Letivo) é obrigatório e deve conter um ano válido entre 1999 e 2100!' });
      return;
    }

    if (!formData.year) {
      setNotification({ type: 'error', message: 'Atenção: O Campo 3 (Ano Acadêmico) é obrigatório!' });
      return;
    }

    // Regra: Não existe 5º ano, converter para Curso Extra
    let validatedAcademicYear = formData.year;
    if (validatedAcademicYear.includes('5º') || validatedAcademicYear.includes('5°') || validatedAcademicYear.includes('5 ano') || validatedAcademicYear.includes('5ª') || validatedAcademicYear.includes('5a')) {
      validatedAcademicYear = 'Curso Extra';
    }

    if (!formData.name) {
      setNotification({ type: 'error', message: 'Atenção: O Nome / Identificador da Turma é obrigatório!' });
      return;
    }

    if (formData.start_date && formData.start_date.trim() !== '' && !isValidDateString(formData.start_date)) {
      setNotification({ type: 'error', message: 'Atenção: A Data de Início informada é inválida! Utilize uma data real no formato DD/MM/AAAA com ano entre 1900 e 2100.' });
      return;
    }

    try {
      setLoading(true);
      
      const s1h1 = formData.subject_id_sem1_h1 !== undefined && formData.subject_id_sem1_h1 !== null ? formData.subject_id_sem1_h1 : sem1H1SubjectId;
      const s1h2 = formData.subject_id_sem1_h2 !== undefined && formData.subject_id_sem1_h2 !== null ? formData.subject_id_sem1_h2 : sem1H2SubjectId;
      const s2h1 = formData.subject_id_sem2_h1 !== undefined && formData.subject_id_sem2_h1 !== null ? formData.subject_id_sem2_h1 : sem2H1SubjectId;
      const s2h2 = formData.subject_id_sem2_h2 !== undefined && formData.subject_id_sem2_h2 !== null ? formData.subject_id_sem2_h2 : sem2H2SubjectId;

      const cleanSubjectIds = Array.from(new Set([s1h1, s1h2, s2h1, s2h2])).filter(Boolean);

      const syncData = {
        ...formData,
        year: validatedAcademicYear,
        start_date: parseDateToDB(formData.start_date),
        subject_id: s1h1 || s1h2 || s2h1 || s2h2 || null,
        subject_id_sem1: s1h1 || s1h2 || null,
        subject_id_sem2: s2h1 || s2h2 || null,
        subject_id_sem1_h1: s1h1 || null,
        subject_id_sem1_h2: s1h2 || null,
        subject_id_sem2_h1: s2h1 || null,
        subject_id_sem2_h2: s2h2 || null,
        subject_ids: cleanSubjectIds
      };

      // PROACTIVE METADATA SYNC:
      // Always sync year, semester, subject slots, subject_ids and is_special into observations metadata 
      // before saving. This ensures data persistence even if Supabase columns are missing.
      const targetUnitId = (!canSwitchUnit && isRestricted && globalUnitId && globalUnitId !== 'all')
        ? globalUnitId
        : (formData.unit_id || (globalUnitId !== 'all' ? globalUnitId : 'matriz'));
      const metadata: any = {};
      if (formData.course) metadata.course = formData.course;
      if (validatedAcademicYear) metadata.year = validatedAcademicYear;
      if (formData.start_year) metadata.start_year = formData.start_year;
      if (formData.semester) metadata.semester = formData.semester;
      metadata.subject_id_sem1_h1 = s1h1 || '';
      metadata.subject_id_sem1_h2 = s1h2 || '';
      metadata.subject_id_sem2_h1 = s2h1 || '';
      metadata.subject_id_sem2_h2 = s2h2 || '';
      metadata.subject_id_sem1 = s1h1 || s1h2 || '';
      metadata.subject_id_sem2 = s2h1 || s2h2 || '';
      metadata.subject_ids = cleanSubjectIds;
      if (formData.is_special !== undefined) metadata.is_special = formData.is_special;
      if (formData.monthly_fee !== undefined && formData.monthly_fee !== null && String(formData.monthly_fee).trim() !== '') {
        metadata.monthly_fee = Number(formData.monthly_fee);
      }
      metadata.unit_id = targetUnitId;
      
      const metadataStr = `[METADATA:${JSON.stringify(metadata)}]`;
      const unitTag = `[UNIT_ID:${targetUnitId}]`;

      // Clean up existing metadata, stale conclusion tag on reactivation, and any orphaned closing brackets
      const isActivating = normalizeClassStatus(syncData.status) === 'Ativo';
      let cleanObs = (syncData.observations || '')
        .replace(/\[METADATA:\{[\s\S]*?\}\]/g, '')
        .replace(/\[UNIT_ID:[^\]]+\]/g, '')
        .replace(/\[Curso Concluído[^\]]*\]/g, isActivating ? '' : '$&')
        .replace(/\}\]$/g, '') // Remove orphaned trailing bracket if any
        .trim();
      syncData.observations = [cleanObs, unitTag, metadataStr].filter(Boolean).join('\n').trim();
      syncData.unit_id = targetUnitId;
      if (isActivating && (syncData as any).end_date) {
        const parsedEndYear = parseInt(String((syncData as any).end_date).substring(0, 4), 10);
        if (!isNaN(parsedEndYear) && parsedEndYear < currentYearNum) {
          (syncData as any).end_date = null;
        }
      }

      // Sanitize root syncData: Only send valid table columns to avoid PGRST204 errors
      // Auxiliar and computed fields (is_special, start_year, subject_id_sem1_h1, etc.) are already in metadata
      const {
        is_special: _is_special,
        start_year: _start_year,
        subject_id_sem1_h1: _s1h1,
        subject_id_sem1_h2: _s1h2,
        subject_id_sem2_h1: _s2h1,
        subject_id_sem2_h2: _s2h2,
        course_id: _cid,
        monthly_fee: _monthly_fee,
        ...cleanPayload
      } = syncData as any;

      const savedId = await saveData('classes', selectedClass?.id, cleanPayload);
      
      // Se a turma for para ano futuro (ex: 2027), garante registro no mapa de anos habilitados
      if (startYrNum > parseInt(currentAcademicYear, 10)) {
        setHabilitatedMap(prev => {
          const yrKey = String(startYrNum);
          const currentList = prev[yrKey] || [];
          if (!currentList.includes(savedId)) {
            const updated = { ...prev, [yrKey]: [...currentList, savedId] };
            try {
              localStorage.setItem('academic_habilitated_classes_v1', JSON.stringify(updated));
            } catch (e) {}
            return updated;
          }
          return prev;
        });
      }

      setIsEditing(false);
      // Wait for refresh
      await fetchClasses();
      
      // Update local state with the saved data to ensure UI sync
      const updatedData = { 
        ...syncData, 
        id: savedId,
        subject_id_sem1_h1: s1h1,
        subject_id_sem1_h2: s1h2,
        subject_id_sem2_h1: s2h1,
        subject_id_sem2_h2: s2h2,
        subject_id_sem1: s1h1 || s1h2,
        subject_id_sem2: s2h1 || s2h2,
        subject_ids: cleanSubjectIds,
        start_date: syncData.start_date
      } as Class;
      setSelectedClass(updatedData);
      setFormData(updatedData);
      
      setNotification({ type: 'success', message: 'Turma salva com sucesso!' });
    } catch (error: any) {
      console.error('Error saving class:', error);
      setNotification({ type: 'error', message: 'Erro ao salvar turma: ' + error.message });
    } finally {
      setLoading(false);
    }
  };

  const handleToggleClassStatus = React.useCallback(async (classToToggle: Class, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!canManipulateClass(classToToggle)) {
      setNotification({
        type: 'error',
        message: 'Você não tem permissão para alterar o status de turmas de outra unidade.'
      });
      return;
    }
    const currentStatus = normalizeClassStatus(classToToggle.status);
    const newStatus: 'Ativo' | 'Inativo' = currentStatus === 'Ativo' ? 'Inativo' : 'Ativo';

    try {
      setLoading(true);
      const cleanedObservations = newStatus === 'Ativo'
        ? String(classToToggle.observations || '').replace(/\[Curso Concluído[^\]]*\]/g, '').trim()
        : classToToggle.observations;
      const existingEndDate = (classToToggle as any).end_date;
      const parsedEndYear = existingEndDate ? parseInt(String(existingEndDate).substring(0, 4), 10) : NaN;
      const clearedEndDate = newStatus === 'Ativo' && !isNaN(parsedEndYear) && parsedEndYear < currentYearNum
        ? null
        : existingEndDate;

      const updatedClass: any = {
        ...classToToggle,
        status: newStatus,
        observations: cleanedObservations,
        ...(clearedEndDate !== existingEndDate ? { end_date: clearedEndDate } : {})
      };
      await saveData('classes', classToToggle.id, sanitizeClassPersistPayload(updatedClass));

      setClasses(prev => prev.map(c => c.id === classToToggle.id ? updatedClass : c));

      if (selectedClass?.id === classToToggle.id) {
        setSelectedClass(updatedClass);
        setFormData(prev => ({
          ...prev,
          status: newStatus,
          observations: cleanedObservations,
          ...(clearedEndDate !== existingEndDate ? { end_date: clearedEndDate } : {})
        }));
      }

      setNotification({
        type: 'success',
        message: newStatus === 'Ativo'
          ? `Turma "${classToToggle.name}" ATIVADA com sucesso!`
          : `Turma "${classToToggle.name}" definida como INATIVA com sucesso.`
      });
    } catch (err: any) {
      console.error('Error toggling class status:', err);
      setNotification({
        type: 'error',
        message: 'Erro ao alterar status da turma: ' + (err?.message || 'Erro desconhecido')
      });
    } finally {
      setLoading(false);
    }
  }, [selectedClass, canManipulateClass, currentYearNum]);

  const handleRequestDeleteClass = React.useCallback((cls: Class) => {
    if (!cls?.id) return;
    if (!canManipulateClass(cls)) {
      setNotification({
        type: 'error',
        message: 'Você não tem permissão para excluir turmas de outra unidade.'
      });
      return;
    }
    if (!canDelete) {
      setNotification({
        type: 'error',
        message: 'Ação não permitida: O perfil de Assistente é vedado de excluir registros definitivamente. Utilize a opção de Inativar Turma.'
      });
      return;
    }

    // Avaliação de segurança imediata
    const safety = academicSecurityService.evaluateClassDeletionSafety(cls, {
      classes,
      students: allStudents,
      enrollments: allEnrollments
    });

    setClassSecurityModal({ classItem: cls, safety });
  }, [canManipulateClass, canDelete, classes, allStudents, allEnrollments]);

  const handleInactivateClassFromModal = React.useCallback(async (cls: Class) => {
    setIsProcessingClassSecurityAction(true);
    try {
      await handleToggleClassStatus(cls);
      setClassSecurityModal(null);
      setNotification({
        type: 'success',
        message: `Turma "${cls.name}" inativada com sucesso. Notas, frequências e histórico dos alunos foram preservados integralmente.`
      });
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: 'Erro ao inativar turma: ' + (err?.message || 'Erro desconhecido')
      });
    } finally {
      setIsProcessingClassSecurityAction(false);
    }
  }, [handleToggleClassStatus]);

  const handleDelete = React.useCallback(async () => {
    if (!selectedClass?.id) return;
    if (!canManipulateClass(selectedClass)) {
      setNotification({
        type: 'error',
        message: 'Você não tem permissão para excluir turmas de outra unidade.'
      });
      return;
    }
    if (!canDelete) {
      setNotification({
        type: 'error',
        message: 'Ação não permitida: O perfil de Assistente é vedado de excluir registros definitivamente. Utilize a opção de Inativar Turma.'
      });
      setClassSecurityModal(null);
      return;
    }

    setIsProcessingClassSecurityAction(true);
    try {
      setLoading(true);

      // Dupla checagem rigorosa em tempo real contra o Supabase
      const liveSafety = await academicSecurityService.checkClassDeletionSafetyLive(selectedClass.id);
      if (!liveSafety.canDelete) {
        setClassSecurityModal({ classItem: selectedClass, safety: liveSafety });
        setNotification({
          type: 'error',
          message: liveSafety.message
        });
        return;
      }

      const className = selectedClass.name;
      const classYear = selectedClass.year || '';
      const classAcademicYear = getClassStartYear(selectedClass);

      await deleteData('classes', selectedClass.id);
      
      setSelectedClass(null);
      setClassSecurityModal(null);
      setFormData({
        status: 'Ativo',
        days_of_week: []
      });
      setIsEditing(false);
      setNotification({
        type: 'success',
        message: `Turma "${className}" (${classYear} - Ano ${classAcademicYear}) excluída com sucesso! Os dados e turmas de outros anos/períodos foram preservados.`
      });
      await fetchClasses();
    } catch (error: any) {
      console.error('Error deleting class:', error);
      setNotification({
        type: 'error',
        message: 'Erro ao excluir turma: ' + (error?.message || 'Erro desconhecido')
      });
    } finally {
      setLoading(false);
      setIsProcessingClassSecurityAction(false);
    }
  }, [selectedClass, canManipulateClass, canDelete, getClassStartYear, fetchClasses]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const target = e.target as HTMLElement;
      const nextTabIndex = (target.tabIndex || 0) + 1;
      const nextElement = document.querySelector(`[tabIndex="${nextTabIndex}"]`) as HTMLElement;
      if (nextElement) {
        nextElement.focus();
      }
    }
  };

  const extractYearInfo = (name: string, yearAttr?: string) => {
    const match = name.match(/\d{4}/);
    const yr = match ? parseInt(match[0]) : (yearAttr ? parseInt(yearAttr) : 0);
    const baseName = name.replace(/\d{4}/, '').trim().toLowerCase();
    return { yr, baseName };
  };

  const computePromotedClassCode = (sourceCode: string, targetAcademicYear?: string, sourceCourse?: string, sourceStartYear?: string | number) => {
    const targetYr2 = targetAcademicYear ? String(targetAcademicYear).slice(-2) : '27';
    
    if (sourceCode) {
      const cleanCode = sourceCode.trim().toUpperCase();
      // Matches TEO-23, TEO-23/26, TEO-23/27, TEO23, etc.
      const match = cleanCode.match(/^([A-Z]+)[-_]?(\d{2})(?:[/-]\d{2})?$/);
      if (match) {
        const prefix = match[1];
        const startYr2 = match[2];
        return `${prefix}-${startYr2}/${targetYr2}`;
      }
      const matchGeneric = cleanCode.match(/^([A-Z0-9_-]+?)(?:[/-]\d{2})?$/);
      if (matchGeneric && matchGeneric[1] && isNaN(Number(matchGeneric[1]))) {
        return `${matchGeneric[1]}/${targetYr2}`;
      }
    }

    // Fallback based on course name
    let prefix = 'TEO';
    const cName = (sourceCourse || '').toLowerCase();
    if (cName.includes('doutrina') && cName.includes('social')) prefix = 'DSI';
    else if (cName.includes('santos') && cName.includes('negros')) prefix = 'HSN';
    else if (cName.includes('latim')) prefix = 'LAT';
    else if (cName.includes('teologia')) prefix = 'TEO';
    else if (sourceCourse && sourceCourse.length >= 3) prefix = sourceCourse.substring(0, 3).toUpperCase();

    const startYr2 = sourceStartYear ? String(sourceStartYear).slice(-2) : '23';
    return `${prefix}-${startYr2}/${targetYr2}`;
  };

  const computePromotedClassName = (sourceName: string, targetAcademicYear?: string) => {
    if (!sourceName) return '';
    let baseName = sourceName
      .replace(/\s*\([\dº\s]*ano\)/i, '')
      .replace(/\s*\(curso\s*extra\)/i, '')
      .trim();

    // Se já possuir sufixo de ano de progressão anterior como " - 2026", " - 2027", "/2026", "/2027", remove para atualizar com o novo formato
    baseName = baseName.replace(/\s*[-–—]\s*(20\d{2}|19\d{2})$/, '').trim();
    baseName = baseName.replace(/\/(20\d{2}|19\d{2})$/, '').trim();
    baseName = baseName.replace(/\/\d{2}$/, '').trim();

    // Se o nome base contiver um ano (ex: TEOLOGIA 2023), gera no formato padrão TEOLOGIA 2023/2027
    const startYrMatch = baseName.match(/\b(20\d{2}|19\d{2})\b/);
    if (startYrMatch && targetAcademicYear) {
      const startYr = startYrMatch[1];
      const prefix = baseName.substring(0, baseName.indexOf(startYr) + startYr.length).trim();
      if (String(targetAcademicYear) !== startYr) {
        return `${prefix}/${targetAcademicYear}`.toUpperCase();
      }
      return prefix.toUpperCase();
    }

    if (targetAcademicYear) {
      return `${baseName}/${targetAcademicYear}`.toUpperCase();
    }

    return baseName.toUpperCase();
  };

  const setupImportModalDefaults = async (sourceClass: Class, customCode?: string) => {
    let nextYr = '2º Ano';
    if (sourceClass.year === '1º Ano') nextYr = '2º Ano';
    else if (sourceClass.year === '2º Ano') nextYr = '3º Ano';
    else if (sourceClass.year === '3º Ano') nextYr = '4º Ano';
    else if (sourceClass.year === '4º Ano') nextYr = '4º Ano';
    else nextYr = sourceClass.year || '2º Ano';

    setImportTargetYear(nextYr);

    const srcYr = getClassStartYear(sourceClass);
    // Para turmas do 1º ao 3º ano, calcula o próximo ano letivo
    let gradeOffset = 1;
    if (sourceClass.year === '1º Ano') gradeOffset = 1;
    else if (sourceClass.year === '2º Ano') gradeOffset = 2;
    else if (sourceClass.year === '3º Ano') gradeOffset = 3;
    else if (sourceClass.year === '4º Ano') gradeOffset = 4;

    const projectedAcademicYear = String(srcYr ? srcYr + gradeOffset : new Date().getFullYear() + 1);
    setImportTargetAcademicYear(projectedAcademicYear);

    // Formato padrão definido: preserva o nome original da turma e adiciona /xxxx (ex: TEOLOGIA 2023/2027)
    setImportNewName(computePromotedClassName(sourceClass.name || '', projectedAcademicYear));
    const promotedCode = computePromotedClassCode(sourceClass.code || '', projectedAcademicYear, sourceClass.course || sourceClass.name, srcYr);
    setImportNewCode(customCode || promotedCode);

    setImportMigrateStudents(true);

    try {
      const [enrollments, studentsData] = await Promise.all([
        fetchAll('enrollments').catch(() => []),
        fetchAll('students').catch(() => [])
      ]);

      const sourceEnr = (enrollments || []).filter((e: any) => e.class_id === sourceClass.id && (e.status || 'Ativo') === 'Ativo');
      const directStudents = (studentsData || []).filter((s: any) => s.class_id === sourceClass.id && (s.status || 'Ativo') === 'Ativo');

      const studentMap = new Map<string, { id: string, name: string, registration_number?: string }>();
      
      directStudents.forEach((s: any) => {
        studentMap.set(s.id, {
          id: s.id,
          name: s.name,
          registration_number: s.registration_number
        });
      });

      sourceEnr.forEach((e: any) => {
        if (!studentMap.has(e.student_id)) {
          const found = (studentsData || []).find((s: any) => s.id === e.student_id);
          if (found) {
            studentMap.set(found.id, {
              id: found.id,
              name: found.name,
              registration_number: found.registration_number
            });
          } else {
            studentMap.set(e.student_id, {
              id: e.student_id,
              name: e.student_name || `Aluno ID: ${e.student_id}`
            });
          }
        }
      });

      const list = Array.from(studentMap.values()).sort((a, b) => a.name.localeCompare(b.name));
      setSourceStudentsList(list);
      setSourceStudentsCount(list.length);
      setSelectedStudentIds(list.map(s => s.id));
    } catch (err) {
      setSourceStudentsList([]);
      setSourceStudentsCount(0);
      setSelectedStudentIds([]);
    }
  };

  const handleConclude4thYearClass = async (targetClass: Class) => {
    if (!targetClass) return;
    try {
      setIsImporting(true);
      const concludedTag = '[Curso Concluído - Ciclo Acadêmico Finalizado no 4º Ano]';
      const existingObs = (targetClass.observations || '').trim();
      const updatedClass = {
        ...targetClass,
        status: 'Encerrada' as const,
        observations: existingObs.includes('[Curso Concluído')
          ? existingObs
          : `${existingObs} ${concludedTag}`.trim()
      };
      await saveData('classes', targetClass.id, sanitizeClassPersistPayload(updatedClass));
      setClasses(prev => prev.map(c => c.id === targetClass.id ? updatedClass : c));
      if (selectedClass?.id === targetClass.id) {
        setSelectedClass(prev => prev ? updatedClass : null);
        setFormData(prev => ({ ...prev, status: 'Encerrada' }));
      }
      setShowImportModal(false);
      setNotification({
        type: 'success',
        message: `🎓 Turma "${targetClass.name}" encerrada com sucesso como CURSO CONCLUÍDO!`
      });
    } catch (err: any) {
      console.error(err);
      setNotification({ type: 'error', message: 'Erro ao encerrar turma: ' + err.message });
    } finally {
      setIsImporting(false);
    }
  };

  const handleOpenImportModal = async () => {
    const maxCode = classes.reduce((max, c) => {
      const num = parseInt(c.code, 10);
      return !isNaN(num) ? Math.max(max, num) : max;
    }, 0);
    const nextCode = String(maxCode + 1).padStart(3, '0');

    const activeCls = classes.find(c => (c.status || 'Ativo') === 'Ativo') || classes[0];

    if (activeCls) {
      setImportSourceClassId(activeCls.id);
      await setupImportModalDefaults(activeCls, nextCode);
    } else {
      setImportSourceClassId('');
      setImportNewCode(nextCode);
      setImportNewName('');
      setImportTargetAcademicYear('2027');
      setImportTargetYear('2º Ano');
      setSourceStudentsCount(0);
      setSourceStudentsList([]);
      setSelectedStudentIds([]);
    }

    setShowImportModal(true);
  };

  const handleExecuteImport = async () => {
    if (!importSourceClassId || !importNewName) {
      setNotification({ type: 'error', message: 'Por favor, selecione a turma de origem e informe o nome da nova turma.' });
      return;
    }

    const sourceClass = classes.find(c => c.id === importSourceClassId);
    if (!sourceClass) return;

    try {
      setIsImporting(true);
      setImportProgress(10);
      setImportProgressText('Criando nova estrutura da turma no banco de dados...');

      // Automatically link all subjects belonging to target year (and course) for both 1st and 2nd semesters
      const sourceCourse = (sourceClass as any).course || detectCourseFromClass(sourceClass) || '';
      const courseSubs = sourceCourse ? getSubjectsForCourseAndYear(subjects, sourceCourse, importTargetYear) : [];
      const targetYearSubs = courseSubs.length > 0
        ? courseSubs
        : subjects.filter(s => isSubjectActive(s) && normalizeAcademicYearTag(s.year) === normalizeAcademicYearTag(importTargetYear));
      const sem1Subs = targetYearSubs.filter(s => detectSubjectSemester(s) === '1º Semestre');
      const sem2Subs = targetYearSubs.filter(s => detectSubjectSemester(s) === '2º Semestre');

      const s1h1 = sem1Subs[0]?.id || '';
      const s1h2 = sem1Subs[1]?.id || '';
      const s2h1 = sem2Subs[0]?.id || '';
      const s2h2 = sem2Subs[1]?.id || '';

      const autoSubjectIds = [s1h1, s1h2, s2h1, s2h2].filter(Boolean);

      const targetAcademicYr = importTargetAcademicYear || String(getClassStartYear(sourceClass) + 1);

      const newClassData: Partial<Class> = {
        name: importNewName,
        code: importNewCode || String(Date.now()).slice(-3),
        year: importTargetYear,
        start_year: targetAcademicYr,
        academic_year: targetAcademicYr,
        days_of_week: sourceClass.days_of_week || [],
        room: sourceClass.room || '',
        status: 'Ativo',
        subject_id: s1h1 || s2h1 || undefined,
        subject_id_sem1_h1: s1h1,
        subject_id_sem1_h2: s1h2,
        subject_id_sem2_h1: s2h1,
        subject_id_sem2_h2: s2h2,
        subject_id_sem1: s1h1 || s1h2 || undefined,
        subject_id_sem2: s2h1 || s2h2 || undefined,
        subject_ids: autoSubjectIds,
        start_date: `${targetAcademicYr}-02-01`,
        observations: `[METADATA:${JSON.stringify({
          year: importTargetYear,
          start_year: targetAcademicYr,
          academic_year: targetAcademicYr,
          subject_id_sem1_h1: s1h1,
          subject_id_sem1_h2: s1h2,
          subject_id_sem2_h1: s2h1,
          subject_id_sem2_h2: s2h2,
          subject_id_sem1: s1h1 || s1h2,
          subject_id_sem2: s2h1 || s2h2,
          subject_ids: autoSubjectIds,
          imported_from: sourceClass.id
        })}] Turma promovida/importada de ${sourceClass.name} (${sourceClass.year || 'Ano Anterior'}) para o Ano Letivo ${targetAcademicYr}`
      };

      const newClassId = await saveData('classes', undefined, newClassData);
      setImportProgress(30);
      setImportProgressText(`Turma criada com sucesso (ID: ${newClassId}). Preparando alunos...`);

      let migratedStudentsCount = 0;
      const createdEnrollmentIds: string[] = [];

      const studentIdsToMigrate = importMigrateStudents 
        ? sourceStudentsList.map(s => s.id)
        : selectedStudentIds;

      if (studentIdsToMigrate.length > 0) {
        const totalToMigrate = studentIdsToMigrate.length;

        for (let idx = 0; idx < totalToMigrate; idx++) {
          const studentId = studentIdsToMigrate[idx];
          const currentStudent = sourceStudentsList.find(s => s.id === studentId);
          const studentName = currentStudent?.name || `Aluno #${idx + 1}`;

          const pct = Math.round(30 + ((idx + 1) / totalToMigrate) * 60);
          setImportProgress(pct);
          setImportProgressText(`Matriculando aluno ${idx + 1} de ${totalToMigrate}: ${studentName}...`);

          // Add new enrollment record linking student to the new class in that academic year
          const enrId = await saveData('enrollments', undefined, {
            student_id: studentId,
            class_id: newClassId,
            unit_id: (currentStudent as any)?.unit_id || newClassData.unit_id || 'matriz',
            academic_year: targetAcademicYr,
            status: 'Ativo',
            enrollment_date: getTodayLocalYYYYMMDD(),
            created_at: new Date().toISOString()
          });
          if (enrId) createdEnrollmentIds.push(enrId);

          // Update current class_id ONLY if promoting for the current active calendar year
          if (targetAcademicYr === currentAcademicYear) {
            await saveData('students', studentId, { class_id: newClassId });
          }
          migratedStudentsCount++;

          // Small yield to let React render progress bar
          if (idx % 2 === 0) {
            await new Promise(r => setTimeout(r, 20));
          }
        }
      }

      // Record batch in import history so user can revert if desired
      try {
        const batchRecord = {
          id: `BATCH-CLASS-PROMOTION-${Date.now()}`,
          type: 'classes',
          filename: `Promoção: ${sourceClass.name} -> ${importNewName}`,
          record_count: 1,
          inserted_ids: [newClassId],
          created_at: new Date().toISOString(),
          status: 'completed',
          summary: `Turma "${importNewName}" criada a partir de ${sourceClass.name} com ${migratedStudentsCount} aluno(s). Turma de origem mantida intacta.`,
          details: {
            names: [importNewName],
            codes: [importNewCode || '---']
          }
        };
        const cached = localStorage.getItem('db_import_history');
        const list = cached ? JSON.parse(cached) : [];
        list.unshift(batchRecord);
        localStorage.setItem('db_import_history', JSON.stringify(list));
        saveData('import_history', batchRecord.id, batchRecord).catch(() => {});
      } catch (e) {}

      setImportProgress(100);
      setImportProgressText('Concluído com sucesso!');

      setShowImportModal(false);
      await fetchClasses();

      const createdClass = {
        ...newClassData,
        id: newClassId
      } as Class;

      setSelectedClass(createdClass);
      setFormData(createdClass);

      const srcYear = getClassStartYear(sourceClass);
      setNotification({
        type: 'success',
        message: `✅ Nova turma "${importNewName}" (${importTargetYear} - Ano Letivo ${targetAcademicYr}) criada com sucesso! ${migratedStudentsCount} aluno(s) matriculado(s). A turma de origem "${sourceClass.name}" (Ano Letivo ${srcYear}) foi 100% PRESERVADA e permanece ativa no seu ano letivo.`
      });

    } catch (error: any) {
      console.error('Error importing class:', error);
      setNotification({ type: 'error', message: 'Erro ao importar turma: ' + error.message });
    } finally {
      setIsImporting(false);
      setImportProgress(0);
      setImportProgressText('');
    }
  };

  const filteredClasses = React.useMemo(() => {
    const effectiveAcademicYear = resolveEffectiveClassAcademicYearFilter(
      selectedAcademicYearFilter,
      statusFilter
    );

    let result = classes.filter(c => {
      const term = (searchTerm || '').trim().toLowerCase();
      const matchesSearch = !term ||
        (c.name || '').toLowerCase().includes(term) ||
        (c.code || '').toLowerCase().includes(term);
      
      const matchesStatus = matchesClassStatusFilter(c.status, statusFilter);
      
      const matchesYear = selectedYearFilter === 'Todos' || (c.year || '') === selectedYearFilter;

      const matchesSemester = (() => {
        if (selectedSemesterFilter === 'Todos') return true;

        const semStr = (c.semester || '').toLowerCase();
        
        // If class is Anual / 1º e 2º / Ambos, it belongs to both semesters
        if (semStr.includes('anual') || semStr.includes('1º e 2º') || semStr.includes('ambos') || semStr.includes('1º/2º')) return true;

        const clsSubs = (c.subject_ids || []).map(sid => subjects.find(s => s.id === sid)).filter(Boolean);

        if (selectedSemesterFilter === '1º Semestre' || selectedSemesterFilter === '1º Sem') {
          if (semStr.includes('1')) return true;
          return clsSubs.some(s => (s?.semester || '').includes('1'));
        }

        if (selectedSemesterFilter === '2º Semestre' || selectedSemesterFilter === '2º Sem') {
          if (semStr.includes('2')) return true;
          return clsSubs.some(s => (s?.semester || '').includes('2'));
        }

        return true;
      })();

      const matchesAcademicYear = isClassActiveInAcademicYear(c, effectiveAcademicYear);

      const matchesUnit = (() => {
        const classUnitId = getItemUnitId(c);
        const isSharedAll = classUnitId === 'all' || classUnitId === 'todas';
        // Regra de autoridade: unidade ativa selecionada prevalece sobre filtros secundários
        if (globalUnitId && globalUnitId !== 'all') {
          return isSharedAll || isItemInUnit(classUnitId, globalUnitId, activeUnits);
        }
        if (selectedUnitFilter !== 'Todos') {
          return isSharedAll || isItemInUnit(classUnitId, selectedUnitFilter, activeUnits);
        }
        return true;
      })();

      return matchesSearch && matchesStatus && matchesYear && matchesSemester && matchesAcademicYear && matchesUnit;
    });

    return [...result].sort((a, b) => {
      if (sortBy === 'name_year') {
        const infoA = extractYearInfo(a.name, a.year);
        const infoB = extractYearInfo(b.name, b.year);
        if (infoA.baseName !== infoB.baseName) return infoA.baseName.localeCompare(infoB.baseName);
        return infoB.yr - infoA.yr; // Year Descending
      }
      if (sortBy === 'code') return a.code.localeCompare(b.code);
      if (sortBy === 'year') return (a.year || '').localeCompare(b.year || '');
      return a.name.localeCompare(b.name);
    });
  }, [classes, subjects, searchTerm, statusFilter, selectedYearFilter, selectedSemesterFilter, selectedAcademicYearFilter, selectedUnitFilter, globalUnitId, sortBy, isClassActiveInAcademicYear]);

  const classesInActiveUnitCount = React.useMemo(() => {
    if (!globalUnitId || globalUnitId === 'all') return classes.length;
    return classes.filter(c => isItemInUnit(getItemUnitId(c), globalUnitId, activeUnits)).length;
  }, [classes, globalUnitId, activeUnits]);

  const hasActiveFilters = searchTerm !== '' || selectedYearFilter !== 'Todos' || selectedSemesterFilter !== 'Todos' || statusFilter !== 'Todos' || selectedAcademicYearFilter !== 'ATUAL' || selectedUnitFilter !== 'Todos';

  const handleClearFilters = (includeAllAcademicYears = false) => {
    setSearchTerm('');
    setSelectedYearFilter('Todos');
    setSelectedSemesterFilter('Todos');
    setStatusFilter('Todos');
    setSelectedAcademicYearFilter(includeAllAcademicYears ? 'Todos' : 'ATUAL');
    setSelectedUnitFilter('Todos');
  };

  // Unallocated Students calculations - restrito aos alunos do polo ativo
  const unallocatedStudents = React.useMemo(() => {
    const activeClassIds = new Set(classes.filter(c => c.status === 'Ativo' || !c.status).map(c => c.id));
    return allStudents.filter(s => {
      if (s.status === 'Inativo') return false;
      if (globalUnitId && globalUnitId !== 'all') {
        const studentUnitId = getItemUnitId(s);
        if (!isItemInUnit(studentUnitId, globalUnitId, activeUnits)) return false;
      }
      const hasValidPrimary = s.class_id && activeClassIds.has(s.class_id);
      const hasValidMulti = allEnrollments.some(e => e.student_id === s.id && (e.status || 'Ativo') === 'Ativo' && activeClassIds.has(e.class_id));
      return !hasValidPrimary && !hasValidMulti;
    });
  }, [allStudents, allEnrollments, classes, globalUnitId, activeUnits]);

  const filteredUnallocatedStudents = React.useMemo(() => {
    const term = unallocatedSearchTerm.trim();
    if (!term) return unallocatedStudents;
    return unallocatedStudents
      .filter(s => matchesStudentSearch(s, term))
      .sort((a, b) => {
        const rankA = calculateStudentSearchRank(a, term);
        const rankB = calculateStudentSearchRank(b, term);
        if (rankA !== rankB) return rankA - rankB;
        return (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' });
      });
  }, [unallocatedStudents, unallocatedSearchTerm]);

  const handleBatchAllocateStudents = async () => {
    if (!targetClassForUnallocated || selectedUnallocatedStudentIds.length === 0) return;
    setIsAllocatingStudents(true);
    try {
      const targetClass = classes.find(c => c.id === targetClassForUnallocated);
      const detectedCourse = targetClass ? detectCourseFromClass(targetClass) : '';
      const now = getTodayLocalYYYYMMDD();
      const cronoStartDate = targetClass ? getClassStartDateFromSchedule(targetClass, acadSettings ? [acadSettings] : []) : '';
      const effectiveStartDate = cronoStartDate || targetClass?.start_date || now;

      for (const studentId of selectedUnallocatedStudentIds) {
        const student = allStudents.find(s => s.id === studentId);
        const studentCourse = detectedCourse || student?.course;

        // 1. Update student's primary class
        await saveData('students', studentId, {
          ...(student || {}),
          class_id: targetClassForUnallocated,
          ...(studentCourse ? { course: studentCourse } : {}),
          ...(effectiveStartDate ? { start_date: effectiveStartDate } : {})
        });

        // 2. Add enrollment record
        await saveData('enrollments', undefined, {
          student_id: studentId,
          class_id: targetClassForUnallocated,
          unit_id: (student as any)?.unit_id || targetClass?.unit_id || (globalUnitId && globalUnitId !== 'all' ? globalUnitId : 'matriz'),
          status: 'Ativo',
          enrollment_date: effectiveStartDate
        });
      }

      if (targetClass && cronoStartDate && targetClass.start_date !== cronoStartDate) {
        saveData('classes', targetClass.id, { ...targetClass, start_date: cronoStartDate })
          .then(() => {
            setClasses(prev => prev.map(c => c.id === targetClass.id ? { ...c, start_date: cronoStartDate } : c));
          })
          .catch(e => console.warn('Could not sync class start_date:', e));
      }

      setNotification({
        type: 'success',
        message: `${selectedUnallocatedStudentIds.length} aluno(s) vinculado(s) com sucesso à turma "${targetClass?.name || ''}"!`
      });

      setSelectedUnallocatedStudentIds([]);
      setShowUnallocatedModal(false);
      await fetchClasses();
    } catch (err: any) {
      console.error('Erro na alocação em lote:', err);
      setNotification({
        type: 'error',
        message: 'Erro ao alocar alunos: ' + (err.message || 'Erro desconhecido')
      });
    } finally {
      setIsAllocatingStudents(false);
    }
  };

  const actualListCollapsed = selectedClass !== null || isEditing;

  return (
    <>
      <div className={cn(
        "print:hidden h-auto lg:h-[calc(100vh-4.5rem)] min-h-[calc(100vh-4.5rem)] lg:min-h-0 relative flex flex-col lg:flex-row gap-2.5 sm:gap-3 w-full transition-all duration-300",
        actualListCollapsed ? "justify-center" : "justify-start"
      )}>
      {/* Green Hover Sensor / Marker */}
      {actualListCollapsed && !hoverShowList && (
        <div 
          onMouseEnter={() => setHoverShowList(true)}
          onClick={() => setHoverShowList(true)}
          className="absolute right-0 top-1/4 h-1/2 w-3 bg-emerald-500 hover:bg-emerald-600 cursor-pointer rounded-l-md shadow-md transition-all duration-200 flex flex-col justify-center items-center group z-[45]"
          title="Aproxime o mouse para ver a Lista de Turmas"
        >
          {/* Subtle glowing accent */}
          <div className="w-1 h-8 bg-white/40 rounded-full animate-pulse my-1" />
          <div className="w-1 h-8 bg-white/40 rounded-full animate-pulse my-1" />
          
          {/* Hover instruction tooltip */}
          <div className="absolute right-4 bg-slate-900 border border-slate-800 text-emerald-400 font-bold text-[10px] uppercase tracking-wider py-1.5 px-3 rounded-lg shadow-xl opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap transition-all duration-300 translate-x-2 group-hover:translate-x-0">
            ➔ Lista de Turmas <span className="text-slate-300">(Passe o mouse)</span>
          </div>
        </div>
      )}

      {/* Sidebar/Full List */}
      <div 
        onMouseLeave={() => {
          if (actualListCollapsed) {
            setHoverShowList(false);
          }
        }}
        className={cn(
          "bg-white rounded-lg shadow-sm flex flex-col order-last transition-all duration-300 ease-in-out border border-slate-200 overflow-hidden shrink-0",
          actualListCollapsed 
            ? (hoverShowList 
                ? "absolute right-0 top-0 bottom-0 h-full z-50 w-full sm:w-[432px] opacity-100 shadow-2xl border-l border-slate-200" 
                : "w-0 opacity-0 border-0 pointer-events-none overflow-hidden hidden"
              )
            : "w-full lg:w-[380px] xl:w-[420px] opacity-100 h-full"
        )}
      >
        <div className="flex-[1] flex flex-col overflow-hidden w-full bg-white">
          <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
                  <span>Turmas</span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-black border border-slate-200">
                    {filteredClasses.length}
                  </span>
                </h2>
                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.15em] mt-0.5">Catálogo e Gestão de Grupos</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button 
                  onClick={() => {
                    const params = new URLSearchParams();
                    params.set('tab', 'turmas');
                    if (statusFilter && statusFilter !== 'Todos') {
                      params.set('status', statusFilter);
                    } else if (statusFilter === 'Todos') {
                      params.set('status', 'Todos');
                    }
                    if (selectedYearFilter && selectedYearFilter !== 'Todos') {
                      params.set('year', selectedYearFilter);
                    }
                    navigate(`/cadastros-relatorios?${params.toString()}`);
                  }}
                  className={cn("px-2.5 h-8 rounded-lg flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider", SYS_BTN.doc)}
                  title="Imprimir Listagem de Turmas com os filtros atuais"
                >
                  <Printer size={13} />
                  <span className="hidden sm:inline">Listagem</span>
                </button>
                <button 
                  onClick={handleOpenImportModal}
                  className={cn("px-2.5 h-8 rounded-lg flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider", SYS_BTN.search)}
                  title="IMPORTAR / PROMOVER TURMA DE UM ANO A OUTRO"
                >
                  <RefreshCw size={13} />
                  <span className="hidden sm:inline">Importar</span>
                </button>
                <button 
                  onClick={handleNew}
                  className={cn("px-3 h-8 rounded-lg flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider", SYS_BTN.new)}
                  title="NOVA TURMA"
                >
                  <Plus size={14} />
                  <span>Nova</span>
                </button>
              </div>
            </div>
            
            <div className="space-y-2">
              {/* Unallocated Students Alert / Quick Allocation Button */}
              {unallocatedStudents.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTargetClassForUnallocated(selectedClass?.id || classes.find(c => c.status === 'Ativo' || !c.status)?.id || '');
                    setSelectedUnallocatedStudentIds([]);
                    setUnallocatedSearchTerm('');
                    setShowUnallocatedModal(true);
                  }}
                  title="Abrir assistente para vincular alunos sem turma a uma turma ativa"
                  className="w-full p-2.5 bg-amber-50 hover:bg-amber-100/90 border border-amber-300 text-amber-950 flex items-center justify-between text-left transition-all cursor-pointer shadow-2xs group"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle size={15} className="text-amber-600 shrink-0 group-hover:scale-110 transition-transform" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-black uppercase tracking-wider leading-tight text-amber-950">
                        {unallocatedStudents.length} Aluno(s) Sem Turma
                      </p>
                      <p className="text-[9px] text-amber-700 font-semibold truncate">
                        Clique para vincular a uma turma ativa
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-1 bg-amber-600 group-hover:bg-amber-700 text-white text-[9px] font-black uppercase tracking-wider shrink-0 transition-colors shadow-2xs">
                    Alocar
                  </span>
                </button>
              )}

              {/* Search Bar */}
              <div className="relative group">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-slate-800 transition-colors" size={14} />
                <input 
                  type="text"
                  placeholder="Buscar por nome ou código..."
                  title="Filtrar turmas por nome ou código"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-7 py-2 bg-slate-50 border border-slate-200 text-[11px] font-bold focus:ring-1 focus:ring-slate-500/10 focus:border-slate-400 outline-none transition-all placeholder:text-slate-400"
                />
                {searchTerm && (
                  <button 
                    type="button" 
                    onClick={() => setSearchTerm('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 rounded cursor-pointer"
                    title="Limpar busca"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Row 1: Ano Letivo (Base/Histórico) & Módulo / Série */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[9px] font-black text-slate-500 uppercase tracking-wider flex items-center justify-between">
                    <span>Ano Letivo:</span>
                    {selectedAcademicYearFilter !== 'ATUAL' && (
                      <span className="text-[8px] font-black text-blue-700 bg-blue-50 px-1 border border-blue-200 uppercase">Filtro</span>
                    )}
                  </label>
                  <select
                    value={selectedAcademicYearFilter}
                    onChange={(e) => setSelectedAcademicYearFilter(e.target.value)}
                    title="Filtrar turmas por ano letivo de referência"
                    className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-800 focus:ring-1 focus:ring-slate-500/10 focus:border-slate-400 outline-none transition-all cursor-pointer uppercase"
                  >
                    <option value="ATUAL">Ano Atual ({currentAcademicYear})</option>
                    <option value="Todos">Todos os Anos (Histórico)</option>
                    {availableAcademicYears.map(yr => (
                      <option key={yr} value={yr}>Ano {yr}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] font-black text-slate-500 uppercase tracking-wider">Módulo / Série:</label>
                  <select
                    value={selectedYearFilter}
                    onChange={(e) => setSelectedYearFilter(e.target.value)}
                    title="Filtrar turmas por módulo ou série acadêmica"
                    className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-800 focus:ring-1 focus:ring-slate-500/10 focus:border-slate-400 outline-none transition-all cursor-pointer"
                  >
                    <option value="Todos">Todos os Módulos</option>
                    {['1º Ano', '2º Ano', '3º Ano', '4º Ano', 'Curso Extra'].map((yr) => (
                      <option key={yr} value={yr}>{yr}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 2: Semestre */}
              <div className="space-y-1">
                <label className="text-[9px] font-black text-slate-500 uppercase tracking-wider">Semestre:</label>
                <select
                  value={selectedSemesterFilter}
                  onChange={(e) => setSelectedSemesterFilter(e.target.value)}
                  title="Filtrar turmas por semestre letivo"
                  className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-800 focus:ring-1 focus:ring-slate-500/10 focus:border-slate-400 outline-none transition-all cursor-pointer"
                >
                  <option value="Todos">Todos os Semestres</option>
                  <option value="1º Semestre">1º Semestre</option>
                  <option value="2º Semestre">2º Semestre</option>
                </select>
              </div>

              {/* Row 3: Status & Ordenação */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[9px] font-black text-slate-500 uppercase tracking-wider">Status:</label>
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      const nextStatus = e.target.value as 'Ativo' | 'Inativo' | 'Encerrada' | 'Todos';
                      setStatusFilter(nextStatus);
                      const nextAcademicYear = resolveEffectiveClassAcademicYearFilter(
                        selectedAcademicYearFilter,
                        nextStatus
                      );
                      if (nextAcademicYear !== selectedAcademicYearFilter) {
                        setSelectedAcademicYearFilter(nextAcademicYear);
                      }
                    }}
                    title="Filtrar turmas por status operacional"
                    className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-800 focus:ring-1 focus:ring-slate-500/10 focus:border-slate-400 outline-none transition-all cursor-pointer"
                  >
                    <option value="Todos">Todos os Status</option>
                    <option value="Ativo">Apenas Ativos</option>
                    <option value="Encerrada">Turmas Encerradas</option>
                    <option value="Inativo">Inativos</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] font-black text-slate-500 uppercase tracking-wider">Ordenar por:</label>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    title="Escolher critério de ordenação da lista de turmas"
                    className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-800 focus:ring-1 focus:ring-slate-500/10 focus:border-slate-400 outline-none cursor-pointer"
                  >
                    <option value="name_year">Nome e Ano (Recente)</option>
                    <option value="name">Nome (A-Z)</option>
                    <option value="code">Código</option>
                    <option value="year">Ano / Módulo</option>
                  </select>
                </div>
              </div>

              {/* Row 4: Unidade / Polo (visível quando há múltiplas unidades) */}
              {hasMultipleUnits && (
                <div className="space-y-1 pt-1">
                  <label className="text-[9px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1">
                    <Building2 size={11} className="text-blue-600" />
                    Unidade / Polo de Funcionamento:
                  </label>
                  <select
                    value={selectedUnitFilter}
                    onChange={(e) => setSelectedUnitFilter(e.target.value)}
                    title="Filtrar turmas por unidade ou polo educacional"
                    className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-800 focus:ring-1 focus:ring-slate-500/10 focus:border-slate-400 outline-none transition-all cursor-pointer"
                  >
                    <option value="Todos">Todas as Unidades (Geral)</option>
                    {activeUnits.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.name} {u.is_main || u.id === 'matriz' ? '(Matriz)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Active Filter Badges / Chips */}
              {hasActiveFilters && (
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                  {selectedUnitFilter !== 'Todos' && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-indigo-900 text-white text-[9px] font-extrabold uppercase">
                      Polo: {getUnitName(selectedUnitFilter)}
                      <button type="button" onClick={() => setSelectedUnitFilter('Todos')} title="Remover filtro de polo" className="hover:text-amber-300 cursor-pointer">
                        <X size={10} />
                      </button>
                    </span>
                  )}
                  {selectedAcademicYearFilter !== 'ATUAL' && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-blue-900 text-white text-[9px] font-extrabold uppercase">
                      Ano: {selectedAcademicYearFilter === 'Todos' ? 'Todos os Anos' : selectedAcademicYearFilter}
                      <button type="button" onClick={() => setSelectedAcademicYearFilter('ATUAL')} title="Restaurar filtro para ano letivo atual" className="hover:text-amber-300 cursor-pointer">
                        <X size={10} />
                      </button>
                    </span>
                  )}
                  {searchTerm && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-blue-100 text-blue-900 border border-blue-200 text-[9px] font-extrabold uppercase">
                      Busca: "{searchTerm}"
                      <button type="button" onClick={() => setSearchTerm('')} title="Limpar termo de busca" className="hover:text-rose-600 cursor-pointer">
                        <X size={10} />
                      </button>
                    </span>
                  )}
                  {selectedYearFilter !== 'Todos' && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-slate-800 text-white text-[9px] font-extrabold uppercase">
                      {selectedYearFilter}
                      <button type="button" onClick={() => setSelectedYearFilter('Todos')} title="Remover filtro de módulo/série" className="hover:text-amber-300 cursor-pointer">
                        <X size={10} />
                      </button>
                    </span>
                  )}
                  {selectedSemesterFilter !== 'Todos' && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-blue-800 text-white text-[9px] font-extrabold uppercase">
                      {selectedSemesterFilter}
                      <button type="button" onClick={() => setSelectedSemesterFilter('Todos')} title="Remover filtro de semestre" className="hover:text-amber-300 cursor-pointer">
                        <X size={10} />
                      </button>
                    </span>
                  )}
                  {statusFilter !== 'Todos' && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-emerald-100 text-emerald-900 border border-emerald-200 text-[9px] font-extrabold uppercase">
                      Status: {statusFilter}
                      <button type="button" onClick={() => setStatusFilter('Todos')} title="Remover filtro de status" className="hover:text-rose-600 cursor-pointer">
                        <X size={10} />
                      </button>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleClearFilters(false)}
                    title="Limpar todos os filtros aplicados"
                    className="text-[9px] font-bold uppercase tracking-wider text-rose-600 hover:text-rose-800 flex items-center gap-1 cursor-pointer ml-auto"
                  >
                    <RotateCcw size={10} />
                    <span>Limpar Tudo</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-slate-50/30">
            {loading ? (
              <div className="flex flex-col items-center justify-center h-48 space-y-3 opacity-50">
                <div className="w-8 h-8 border-3 border-slate-200 border-t-slate-800 rounded-full animate-spin" />
                <p className="text-[10px] font-bold uppercase tracking-widest">Sincronizando...</p>
              </div>
            ) : filteredClasses.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 px-4 text-center text-slate-400 gap-3">
                <Search size={32} className="text-slate-300" />
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Nenhuma turma encontrada com os filtros atuais</p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => handleClearFilters(true)}
                    title="Remover todos os filtros e exibir todas as turmas de todos os anos"
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    Exibir Todas as Turmas (Limpar Filtros)
                  </button>
                )}
              </div>
            ) : (
              filteredClasses.map((cls, clsIdx) => (
                <ClassItem
                  key={`cls-item-${cls.id || cls.code || clsIdx}-${clsIdx}`}
                  cls={cls}
                  subjects={subjects}
                  unitName={hasMultipleUnits ? getUnitName(cls.unit_id) : undefined}
                  isSelected={selectedClass?.id === cls.id}
                  onSelect={handleSelectClass}
                />
              ))
            )}
          </div>
        </div>
      </div>

      {/* Main Content Area (Class Details or Registration Form or Overview Dashboard) */}
      <div 
        className={cn(
          "bg-white rounded-lg shadow-sm border border-slate-200 flex flex-col overflow-hidden transition-all duration-300 min-w-0 h-full flex-1",
          actualListCollapsed ? "max-w-5xl mx-auto w-full" : "w-full"
        )}
      >
        {selectedClass || isEditing ? (
          <>
            <div className="px-8 py-6 border-b border-slate-100 bg-slate-50/20">
              <button
                type="button"
                onClick={() => {
                  setSelectedClass(null);
                  setIsEditing(false);
                }}
                title="Fechar ficha atual e voltar à lista completa de turmas"
                className="mb-4 px-3.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-[10px] font-bold uppercase tracking-widest transition-all flex items-center gap-2 cursor-pointer shadow-xs"
              >
                <ArrowLeft size={14} />
                <span>Ver Lista Completa de Turmas</span>
              </button>
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="flex items-center gap-5">
                <div className="w-14 h-14 rounded-lg bg-slate-800 text-white shadow-md flex items-center justify-center flex-shrink-0">
                  <School size={28} />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-slate-900 tracking-tight leading-none uppercase">
                    {isEditing ? (selectedClass ? 'Edição da Turma' : 'Cadastro de Nova Turma') : formData.name}
                  </h3>
                  <div className="flex items-center gap-2.5 mt-2.5">
                    <span className="px-2.5 py-0.5 bg-white border border-slate-200 rounded-lg text-[10px] font-bold text-slate-500 uppercase tracking-widest shadow-xs">
                      ID: {formData.code || '---'}
                    </span>
                    <div className={cn(
                      "flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[9px] font-bold uppercase tracking-widest border shadow-xs",
                      formData.status === 'Inativo' 
                        ? "bg-amber-50 text-amber-800 border-amber-300" 
                        : formData.status === 'Encerrada'
                          ? "bg-slate-100 text-slate-600 border-slate-300"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200"
                    )}>
                      <div className={cn(
                        "w-1.5 h-1.5 rounded-full", 
                        formData.status === 'Inativo' 
                          ? "bg-amber-500" 
                          : formData.status === 'Encerrada'
                            ? "bg-slate-400"
                            : "bg-emerald-500 animate-pulse"
                      )} />
                      {formData.status === 'Inativo' ? 'Inativo' : (formData.status || 'Ativo')}
                    </div>

                    {selectedClass && !isEditing && (
                      <button
                        type="button"
                        onClick={() => handleToggleClassStatus(selectedClass)}
                        className={cn(
                          "px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5",
                          (selectedClass.status || 'Ativo') === 'Ativo'
                            ? "bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 cursor-pointer"
                            : SYS_BTN.save
                        )}
                        title={(selectedClass.status || 'Ativo') === 'Ativo' ? "Clique para desativar esta turma" : "Clique para ativar esta turma"}
                      >
                        {(selectedClass.status || 'Ativo') === 'Ativo' ? (
                          <>
                            <Clock size={11} className="text-amber-700" />
                            <span>Desativar Turma</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 size={11} className="text-white" />
                            <span>Ativar Turma</span>
                          </>
                        )}
                      </button>
                    )}

                    {selectedClass && (
                      <button
                        type="button"
                        onClick={() => handleOpenStudentsModal()}
                        className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[9px] font-extrabold uppercase tracking-widest bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-300 transition-all cursor-pointer shadow-xs group whitespace-nowrap shrink-0"
                        title="Clique para ver a lista de alunos matriculados nesta turma"
                      >
                        <Users size={12} className="text-blue-700 group-hover:scale-110 transition-transform" />
                        <span className="tabular-nums">{selectedClassStudentCount !== null ? `${selectedClassStudentCount} Alunos Matriculados` : 'Carregando Alunos...'}</span>
                        <Eye size={12} className="text-blue-600 ml-1 group-hover:translate-x-0.5 transition-transform" />
                      </button>
                    )}

                    {selectedClass && (
                      <button
                        type="button"
                        onClick={() => handleOpenRestoreStudentsModal(selectedClass)}
                        className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[9px] font-extrabold uppercase tracking-wider bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 transition-all cursor-pointer shadow-xs whitespace-nowrap shrink-0 tabular-nums"
                        title="Localizar e restaurar alunos inativos vinculados a esta turma"
                      >
                        <RotateCcw size={12} className="text-emerald-700" />
                        <span>
                          {restorableTodayCountForSelectedClass > 0
                            ? `Restaurar Inativos (${restorableTodayCountForSelectedClass} Hoje)`
                            : restorableAllForSelectedClass.length > 0
                              ? `Restaurar Inativos (${restorableAllForSelectedClass.length})`
                              : 'Restaurar Inativos'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:justify-end">
                {isEditing ? (
                  <>
                    {selectedClass && canManipulateClass(selectedClass) && (
                      canDelete ? (
                        <button 
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleRequestDeleteClass(selectedClass);
                          }}
                          className={cn("h-10 px-4 rounded-lg text-xs font-bold flex items-center justify-center gap-2 uppercase tracking-wide mr-auto", SYS_BTN.delete)}
                          title="Excluir Turma"
                        >
                          <Trash2 size={16} />
                          <span>Excluir</span>
                        </button>
                      ) : (
                        <button 
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleToggleClassStatus(selectedClass, e);
                          }}
                          className={cn(
                            "h-10 px-4 border rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm uppercase tracking-wide mr-auto cursor-pointer",
                            formData.status === 'Inativo' || formData.status === 'Encerrada'
                              ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                              : "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                          )}
                          title={formData.status === 'Inativo' || formData.status === 'Encerrada' ? "Reativar Turma" : "Inativar Turma (Exclusão física vedada para Assistente)"}
                        >
                          <UserX size={16} />
                          <span>{formData.status === 'Inativo' || formData.status === 'Encerrada' ? "Reativar" : "Inativar"}</span>
                        </button>
                      )
                    )}
                    <button 
                      onClick={() => setIsEditing(false)}
                      title="Cancelar edição e descartar alterações"
                      className={cn("h-10 px-4 rounded-lg text-xs font-bold flex items-center justify-center gap-2 uppercase tracking-wider", SYS_BTN.cancel)}
                    >
                      <X size={15} />
                      <span>Cancelar</span>
                    </button>
                    <button 
                      onClick={handleSave}
                      title="Salvar alterações no cadastro da turma"
                      className={cn("h-10 px-6 rounded-lg text-xs font-bold flex items-center justify-center gap-2 uppercase tracking-wider", SYS_BTN.save)}
                    >
                      <Save size={16} />
                      <span>Salvar Cadastro</span>
                    </button>
                  </>
                ) : (
                  selectedClass && (
                    <div className="flex gap-2 items-center">
                      <button 
                        onClick={() => {
                          setSelectedClass(null);
                          setIsEditing(false);
                        }}
                        className={cn("h-10 w-10 rounded-lg flex items-center justify-center", SYS_BTN.cancel)}
                        title="Fechar Ficha (Voltar à lista)"
                        aria-label="Fechar Ficha"
                      >
                        <ArrowLeft size={18} />
                      </button>

                      <button 
                        onClick={() => {
                          try {
                            window.print();
                          } catch (err) {
                            console.error("Print failed:", err);
                            setNotification({
                              type: 'error',
                              message: 'A impressão direta é bloqueada pelo navegador dentro do painel de visualização. Por favor, abra o sistema em uma nova aba para imprimir.'
                            });
                          }
                        }}
                        className={cn("h-10 w-10 rounded-lg flex items-center justify-center", SYS_BTN.doc)}
                        title="Imprimir Ficha"
                        aria-label="Imprimir Ficha"
                      >
                        <Printer size={16} />
                      </button>

                      {canManipulateClass(selectedClass) ? (
                        <button 
                          onClick={() => setIsEditing(true)}
                          className={cn("h-10 w-10 rounded-lg flex items-center justify-center", SYS_BTN.editSoft)}
                          title="Editar Turma"
                          aria-label="Editar Turma"
                        >
                          <Edit2 size={16} />
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200">
                          Somente Leitura (Outra Unidade)
                        </span>
                      )}
                    </div>
                  )
                )}
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-10 bg-slate-50/10">
              <div className="max-w-4xl mx-auto space-y-12 pb-20">
                {/* Basic Info */}
                <section className="space-y-6">
                  <div className="flex items-center gap-4">
                     <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400">
                      <School size={20} />
                     </div>
                     <h4 className="text-sm font-bold text-slate-900 uppercase tracking-widest">
                        Informações Principais
                      </h4>
                      <div className="flex-1 h-px bg-slate-100" />
                  </div>
                  
                  <div className="grid grid-cols-12 gap-4 md:gap-8">
                    <div className="col-span-12 space-y-6">
                      {/* Step 1, Step 2 & Duração do Curso: Course, Start Year & Course Duration */}
                      <div className="bg-blue-50/30 p-5 border border-blue-100/80 space-y-4">
                        <div className="flex flex-wrap items-end gap-3 md:gap-5">
                          {/* Code / ID */}
                          <div className="w-full sm:w-[130px] space-y-1.5 shrink-0">
                            <div className="flex items-center justify-between ml-0.5">
                              <label className="text-[11px] font-extrabold text-blue-950 uppercase tracking-widest flex items-center gap-1">
                                <Hash size={12} className="text-blue-900" />
                                CÓD.
                              </label>
                              {isEditing && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const cLower = (formData.course || '').toLowerCase();
                                    const yrStr = String(formData.start_year || '').trim();
                                    const yr2 = yrStr.slice(-2);
                                    let auto = '';
                                    if (cLower.includes('teologia')) auto = `TEO-${yr2}`;
                                    else if (cLower.includes('doutrina')) auto = `DSI-${yr2}`;
                                    else if (cLower.includes('latim')) auto = `LAT-${yr2}`;
                                    else if (cLower.includes('santos')) auto = `HSN-${yr2}`;
                                    else auto = `TUR-${yr2}`;
                                    if (auto) setFormData({ ...formData, code: auto });
                                  }}
                                  className="text-[9px] font-bold text-blue-700 hover:text-blue-950 hover:underline cursor-pointer"
                                  title="Gerar código padrão baseado no curso e ano de início"
                                >
                                  🪄 Auto
                                </button>
                              )}
                            </div>
                            <input 
                              type="text"
                              disabled={!isEditing}
                              value={formData.code || ''}
                              onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                              placeholder="EX: TEO-23"
                              title="Código identificador único da turma"
                              className={cn(
                                "w-full px-3 py-2.5 border text-xs font-mono font-black text-center outline-none uppercase transition-all h-[42px]",
                                isEditing 
                                  ? "bg-white text-blue-950 border-blue-400 focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600" 
                                  : "bg-slate-100/90 border-slate-300 text-slate-600 cursor-not-allowed"
                              )}
                            />
                          </div>

                          {/* Step 1: Course */}
                          <div className="flex-1 min-w-[200px] max-w-sm space-y-1.5">
                            <div className="flex items-center justify-between ml-0.5">
                              <label className="text-[11px] font-extrabold text-blue-950 uppercase tracking-widest flex items-center gap-1.5">
                                <span className="w-5 h-5 bg-blue-900 text-white flex items-center justify-center text-[10px] font-black shrink-0">1</span>
                                Curso Escolhido <span className="text-rose-600 font-black">*</span>
                              </label>
                              <span className="text-[9px] font-extrabold text-blue-700 uppercase tracking-wider">
                                OBRIGATÓRIO
                              </span>
                            </div>
                            <select
                              disabled={!isEditing}
                              value={formData.course || ''}
                              onChange={(e) => handleSelectCourseStartYearAndAcademicYear(e.target.value, formData.start_year || '', formData.year || '')}
                              title="Selecionar o curso ao qual a turma pertence"
                              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 text-xs font-extrabold text-blue-950 focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none transition-all uppercase"
                            >
                              <option value="">-- SELECIONE O CURSO --</option>
                              {PREDEFINED_COURSES.map(courseName => (
                                <option key={courseName} value={courseName}>
                                  {courseName === 'Outros' ? 'OUTROS / PERSONALIZADO' : courseName.toUpperCase()}
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Step 2: Start Year / Reference Academic Year */}
                          <div className="w-full sm:w-[130px] space-y-1.5 shrink-0 relative">
                            <div className="flex items-center justify-between ml-0.5">
                              <label className="text-[11px] font-extrabold text-blue-950 uppercase tracking-widest flex items-center gap-1.5">
                                <span className="w-5 h-5 bg-blue-900 text-white flex items-center justify-center text-[10px] font-black shrink-0">2</span>
                                Ano Início <span className="text-rose-600 font-black">*</span>
                              </label>
                            </div>
                            <input
                              type="text"
                              disabled={!isEditing}
                              maxLength={4}
                              placeholder="EX: 2023"
                              title="Ano de início / referência do ciclo da turma (4 dígitos)"
                              value={formData.start_year || ''}
                              onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, '').slice(0, 4);
                                handleSelectCourseStartYearAndAcademicYear(formData.course || '', val, formData.year || '');
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const yrNum = parseInt(formData.start_year || '', 10);
                                  if (formData.start_year && (isNaN(yrNum) || yrNum < 1999 || yrNum > 2100)) {
                                    setNotification({ type: 'error', message: 'Ano inválido! O ano deve estar entre 1999 e 2100.' });
                                    return;
                                  }
                                  document.getElementById('class-status-select')?.focus();
                                }
                              }}
                              className={cn(
                                "w-full px-3.5 py-2.5 bg-white border text-xs font-black outline-none transition-all font-mono placeholder:text-slate-300 uppercase",
                                formData.start_year && formData.start_year.length === 4 && (parseInt(formData.start_year, 10) < 1999 || parseInt(formData.start_year, 10) > 2100)
                                  ? "border-rose-500 text-rose-700 focus:ring-4 focus:ring-rose-500/10"
                                  : "border-slate-300 text-blue-950 focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600"
                              )}
                            />
                            {formData.start_year && formData.start_year.length === 4 && (parseInt(formData.start_year, 10) < 1999 || parseInt(formData.start_year, 10) > 2100) && (
                              <div className="absolute top-full left-0 mt-1 whitespace-nowrap z-20 bg-rose-600 text-white border border-rose-700 px-2 py-1 shadow-md text-[9px] font-extrabold uppercase tracking-wider flex items-center gap-1">
                                <span>⚠️</span> Ano inválido! (1999-2100)
                              </div>
                            )}
                          </div>

                          {/* Duração do Curso (definida automaticamente pelo curso escolhido) */}
                          <div className="w-full sm:w-[175px] space-y-1.5 shrink-0">
                            <div className="flex items-center justify-between ml-0.5">
                              <label className="text-[11px] font-extrabold text-blue-950 uppercase tracking-widest flex items-center gap-1.5">
                                <Clock size={13} className="text-blue-900 shrink-0" />
                                Duração
                              </label>
                              <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">
                                DO CURSO
                              </span>
                            </div>
                            <div
                              title={selectedCourseObj ? 'Duração definida automaticamente no cadastro do curso' : 'Selecione um curso para visualizar a duração'}
                              className="w-full px-3.5 py-2.5 bg-slate-100/90 border border-slate-300 text-xs font-extrabold text-slate-800 uppercase h-[42px] flex items-center justify-between gap-2"
                            >
                              <span className="truncate">
                                {selectedCourseDurationLabel || (selectedCourseObj ? 'Não definida' : '---')}
                              </span>
                              {selectedCourseObj?.meetings_per_week ? (
                                <span className="text-[9px] font-bold text-blue-800 whitespace-nowrap">
                                  {selectedCourseObj.meetings_per_week}x/sem
                                </span>
                              ) : null}
                            </div>
                          </div>

                          {/* Status da Turma */}
                          <div className="w-full sm:w-[150px] space-y-1.5 shrink-0">
                            <div className="flex items-center justify-between ml-0.5">
                              <label className="text-[11px] font-extrabold text-blue-950 uppercase tracking-widest flex items-center gap-1.5">
                                <CheckCircle2 size={13} className="text-blue-900 shrink-0" />
                                Status da Turma
                              </label>
                            </div>
                            <select
                              id="class-status-select"
                              disabled={!isEditing}
                              value={formData.status || 'Ativo'}
                              onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                              title="Definir o status atual da turma"
                              className={cn(
                                "w-full px-3 py-2.5 bg-white border text-xs font-extrabold uppercase outline-none transition-all h-[42px]",
                                formData.status === 'Inativo' 
                                  ? "border-amber-400 text-amber-900 bg-amber-50/50" 
                                  : formData.status === 'Encerrada'
                                    ? "border-slate-400 text-slate-700 bg-slate-100"
                                    : "border-emerald-500 text-emerald-950 bg-emerald-50/30"
                              )}
                            >
                              <option value="Ativo">ATIVO (NORMAL)</option>
                              <option value="Inativo">INATIVO</option>
                              <option value="Encerrada">ENCERRADA</option>
                            </select>
                          </div>

                          {/* Polo / Filial de Funcionamento (Quando há múltiplas unidades) */}
                          {hasMultipleUnits && (
                            <div className="w-full sm:w-[170px] space-y-1.5 shrink-0">
                              <div className="flex items-center justify-between ml-0.5">
                                <label className="text-[11px] font-extrabold text-blue-950 uppercase tracking-widest flex items-center gap-1.5">
                                  <Building2 size={13} className="text-blue-900 shrink-0" />
                                  Polo / Unidade
                                </label>
                                <span className="text-[9px] font-bold text-blue-700 uppercase tracking-wider">
                                  FILIAL
                                </span>
                              </div>
                              <select
                                disabled={!isEditing || (!canSwitchUnit && isRestricted)}
                                value={formData.unit_id || 'matriz'}
                                onChange={(e) => setFormData({ ...formData, unit_id: e.target.value })}
                                title="Selecionar a unidade ou polo educacional desta turma"
                                className="w-full px-3 py-2.5 bg-white border border-slate-300 text-xs font-extrabold text-blue-950 focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none transition-all uppercase h-[42px] disabled:opacity-60"
                              >
                                {canSwitchUnit && <option value="all">🌐 Ambos / Todas as Unidades (Geral)</option>}
                                {activeUnits.map(u => (
                                  <option key={u.id} value={u.id}>
                                    {u.name} {u.is_main || u.id === 'matriz' ? '(Matriz)' : ''}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>

                        {/* Dias de Aula na Semana */}
                        <div className="w-full space-y-2 pt-3 border-t border-blue-100/60">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 ml-0.5">
                            <label className="text-[11px] font-extrabold text-blue-950 uppercase tracking-widest flex items-center gap-1.5">
                              <Calendar size={13} className="text-blue-900 shrink-0" />
                              Dias de Aula na Semana
                            </label>
                            <div className="flex items-center gap-2 flex-wrap">
                              {selectedCourseNormalizedDays.length > 0 && (() => {
                                const currentDays = formData.days_of_week || [];
                                const matchesCourse = currentDays.length === selectedCourseNormalizedDays.length &&
                                  selectedCourseNormalizedDays.every(d => currentDays.includes(d));
                                return matchesCourse ? (
                                  <span className="text-[9px] font-bold text-emerald-700 uppercase tracking-wider">
                                    Definido pelo curso
                                  </span>
                                ) : isEditing ? (
                                  <button
                                    type="button"
                                    onClick={() => setFormData({ ...formData, days_of_week: selectedCourseNormalizedDays })}
                                    className="text-[9px] font-bold text-blue-700 hover:text-blue-950 underline uppercase tracking-wider cursor-pointer"
                                  >
                                    Restaurar do curso ({selectedCourseNormalizedDays.join(', ')})
                                  </button>
                                ) : null;
                              })()}
                              <span className="text-[9px] font-bold text-blue-700 uppercase tracking-wider">
                                {formData.days_of_week && formData.days_of_week.length > 0 
                                  ? `${formData.days_of_week.length} DIA(S): ${formData.days_of_week.join(', ')}`
                                  : 'NENHUM DIA SELECIONADO'}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {DAYS.map((day) => {
                              const isSelected = formData.days_of_week?.includes(day.value);
                              return (
                                <button
                                  key={day.value}
                                  type="button"
                                  disabled={!isEditing}
                                  onClick={() => toggleDay(day.value)}
                                  title={`Alternar dia de aula: ${day.label}`}
                                  className={cn(
                                    "px-3 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all border flex items-center gap-1.5 cursor-pointer group",
                                    isSelected
                                      ? "bg-blue-900 border-blue-900 text-white shadow-xs"
                                      : "bg-white border-slate-300 text-slate-700 hover:border-slate-400 disabled:opacity-50"
                                  )}
                                >
                                  <div className={cn(
                                    "w-2.5 h-2.5 rounded-xs transition-all shrink-0",
                                    day.dotColor,
                                    isSelected ? "ring-2 ring-white/60 scale-110" : "opacity-75 group-hover:opacity-100"
                                  )} />
                                  {day.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Step 3: Academic Year */}
                        <div className="w-full space-y-2 pt-3 border-t border-blue-100/60">
                          <div className="flex items-center justify-between ml-0.5">
                            <label className="text-[11px] font-extrabold text-blue-950 uppercase tracking-widest flex items-center gap-2">
                              <span className="w-5 h-5 bg-blue-900 text-white flex items-center justify-center text-[10px] font-black shrink-0 shadow-xs">3</span>
                              Ano Acadêmico <span className="text-rose-600 font-black">*</span>
                            </label>
                            <div className="flex items-center gap-2 flex-wrap">
                              {selectedCourseDurationLabel && (
                                <span className="text-[9px] font-bold text-slate-600 uppercase tracking-wider">
                                  Duração do curso: {selectedCourseDurationLabel}
                                </span>
                              )}
                              <span className="text-[9px] font-extrabold text-blue-800 bg-blue-100/80 px-2 py-0.5 border border-blue-200 uppercase tracking-wider">
                                {formData.year ? `SELECIONADO: ${formData.year}` : 'CLIQUE EM UMA OPÇÃO ABAIXO'}
                              </span>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-slate-100/80 p-2 border border-slate-300/80">
                            {['1º Ano', '2º Ano', '3º Ano', '4º Ano', 'Curso Extra'].map((year) => {
                              const isSelected = formData.year === year;
                              const yearNumMatch = year.match(/^(\d)º Ano$/);
                              const isOutsideCourseDuration = Boolean(
                                yearNumMatch &&
                                selectedCourseDurationYears &&
                                parseInt(yearNumMatch[1], 10) > selectedCourseDurationYears
                              );
                              return (
                                <button
                                  key={year}
                                  type="button"
                                  disabled={!isEditing}
                                  onClick={() => handleSelectCourseStartYearAndAcademicYear(formData.course || '', formData.start_year || '', year)}
                                  title={
                                    isOutsideCourseDuration
                                      ? `${year} está acima da duração configurada para este curso (${selectedCourseDurationLabel})`
                                      : `Selecionar ano/módulo acadêmico: ${year}`
                                  }
                                  className={cn(
                                    "group relative flex items-center justify-center gap-2 py-3 px-3.5 text-xs font-black uppercase tracking-wider transition-all duration-150 border-2 cursor-pointer outline-none select-none active:scale-[0.98]",
                                    isSelected 
                                      ? "bg-gradient-to-r from-blue-900 via-blue-950 to-indigo-950 text-white border-blue-900 shadow-md ring-2 ring-blue-500/30 z-10" 
                                      : isOutsideCourseDuration
                                        ? "bg-slate-50 text-slate-400 border-slate-200 hover:border-blue-400 hover:text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
                                        : "bg-white text-slate-700 border-slate-300 hover:border-blue-500 hover:bg-blue-50/70 hover:text-blue-900 shadow-xs disabled:opacity-40 disabled:cursor-not-allowed"
                                  )}
                                >
                                  {isSelected ? (
                                    <CheckCircle2 size={15} className="text-amber-400 shrink-0 animate-in zoom-in-75 duration-150" />
                                  ) : (
                                    <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-300 group-hover:border-blue-500 group-hover:bg-blue-100/50 shrink-0 transition-colors" />
                                  )}
                                  <span className="truncate">{year}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Step 4, Sala, Data Início & Alunos Ativos in a harmonized, perfectly aligned 12-col grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5 items-start pt-3 border-t border-blue-100/60">
                          {/* Field 1: Nome / Identificador da Turma */}
                          <div className="sm:col-span-1 lg:col-span-3 space-y-1.5">
                            <div className="flex items-center justify-between ml-0.5 h-6">
                              <label className="text-[11px] font-extrabold text-blue-950 uppercase tracking-widest flex items-center gap-1.5">
                                <span className="w-5 h-5 bg-blue-900 text-white flex items-center justify-center text-[10px] font-black shrink-0 shadow-xs">4</span>
                                Nome da Turma
                                <span className="text-rose-600 font-black">*</span>
                              </label>
                              {isEditing && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const autoName = generateAutoClassName(formData.course || '', formData.start_year || '', formData.year || '');
                                    if (autoName) {
                                      setFormData({ ...formData, name: autoName });
                                      setNotification({ type: 'success', message: `Nome padrão aplicado: ${autoName}` });
                                    } else {
                                      setNotification({ type: 'error', message: 'Selecione o Curso e o Ano para sugerir o nome padrão.' });
                                    }
                                  }}
                                  className="text-[9px] font-extrabold px-2 py-0.5 uppercase tracking-wider text-blue-900 bg-blue-100 hover:bg-blue-200 border border-blue-300 flex items-center gap-1 cursor-pointer transition-all shadow-2xs shrink-0"
                                  title="Preencher com o nome padrão automático do curso e ano"
                                >
                                  <Sparkles size={11} className="text-blue-700" />
                                  <span>Sugerir Nome</span>
                                </button>
                              )}
                            </div>
                            <input 
                              type="text"
                              disabled={!isEditing}
                              placeholder="EX: TEOLOGIA 2027, LATIM 2026..."
                              title="Nome oficial ou identificador da turma"
                              value={formData.name || ''}
                              onChange={(e) => setFormData({...formData, name: e.target.value.toUpperCase()})}
                              onKeyDown={handleKeyDown}
                              className={cn(
                                "w-full px-3.5 py-2.5 border text-xs font-black outline-none transition-all uppercase placeholder:text-slate-300 h-[42px]",
                                isEditing
                                  ? "bg-white text-blue-950 border-blue-400 focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600"
                                  : "bg-slate-100/90 text-slate-600 border-slate-300 cursor-not-allowed"
                              )}
                              tabIndex={1}
                            />
                            <p className="text-[9px] font-medium text-slate-400 italic ml-0.5 leading-tight truncate">
                              {isEditing ? "Nome oficial ou código identificador" : "Identificador oficial da turma."}
                            </p>
                          </div>

                          {/* Field 2: Sala / Local das Aulas */}
                          <div className="sm:col-span-1 lg:col-span-2 space-y-1.5">
                            <div className="flex items-center justify-between ml-0.5 h-6">
                              <label className="text-[11px] font-extrabold text-blue-950 uppercase tracking-widest flex items-center gap-1.5">
                                <DoorClosed size={13} className="text-blue-900 shrink-0" />
                                Sala / Local
                              </label>
                              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                                Espaço
                              </span>
                            </div>
                            <input 
                              type="text"
                              list="class-rooms-list"
                              disabled={!isEditing}
                              placeholder="EX: SALA 01 / AUDITÓRIO"
                              title="Informar a sala ou local físico das aulas"
                              value={formData.room || ''}
                              onChange={(e) => setFormData({...formData, room: e.target.value})}
                              onKeyDown={handleKeyDown}
                              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 text-xs font-bold text-slate-700 focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none transition-all h-[42px] uppercase placeholder:text-slate-300"
                              tabIndex={2}
                            />
                            <datalist id="class-rooms-list">
                              <option value="Auditório Principal" />
                              <option value="Sala 01" />
                              <option value="Sala 02" />
                              <option value="Sala 03" />
                              <option value="Sala 04" />
                              <option value="Salão Paroquial" />
                              <option value="Laboratório" />
                              <option value="Online / Google Meet" />
                            </datalist>
                            <p className="text-[9px] font-medium text-slate-400 italic ml-0.5 leading-tight truncate">
                              Ambiente das aulas
                            </p>
                          </div>

                          {/* Field 3: Data de Início */}
                          <div className="sm:col-span-1 lg:col-span-2 space-y-1.5">
                            <div className="flex items-center justify-between ml-0.5 h-6">
                              <label className="text-[11px] font-extrabold text-blue-950 uppercase tracking-widest flex items-center gap-1.5">
                                <Calendar size={13} className="text-blue-900 shrink-0" />
                                Data Início
                              </label>
                              {formData && (() => {
                                const schedDate = getClassStartDateFromSchedule(formData, acadSettings ? [acadSettings] : []);
                                if (schedDate) {
                                  return (
                                    <button
                                      type="button"
                                      disabled={!isEditing}
                                      onClick={() => {
                                        if (isEditing) {
                                          setFormData(prev => ({ ...prev, start_date: formatDateForDisplay(schedDate) }));
                                          setNotification({ type: 'success', message: `Data do cronograma inserida: ${formatDateForDisplay(schedDate)}` });
                                        }
                                      }}
                                      className="text-[9px] font-extrabold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 px-1.5 py-0.5 uppercase tracking-wider transition-colors flex items-center gap-1 cursor-pointer shadow-2xs shrink-0"
                                      title="Clique para preencher com a data oficial do cronograma acadêmico"
                                    >
                                      <CalendarCheck size={10} className="text-emerald-700" />
                                      <span>Sugerir</span>
                                    </button>
                                  );
                                }
                                return (
                                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                                    Letivo
                                  </span>
                                );
                              })()}
                            </div>
                            <div className="relative flex items-center">
                              <input 
                                type="text"
                                disabled={!isEditing}
                                placeholder="DD/MM/AAAA"
                                title="Informar a data do primeiro dia letivo da turma"
                                maxLength={10}
                                value={formData.start_date || ''}
                                onChange={(e) => setFormData({...formData, start_date: maskDate(e.target.value)})}
                                onKeyDown={handleKeyDown}
                                className={cn(
                                  "w-full pl-3 pr-8 py-2 bg-white border text-xs font-bold text-slate-700 focus:ring-4 outline-none transition-all h-[42px] font-mono placeholder:text-slate-300",
                                  formData.start_date && formData.start_date.trim() !== '' && !isValidDateString(formData.start_date)
                                    ? "border-rose-500 bg-rose-50/40 focus:ring-rose-500/10 focus:border-rose-600"
                                    : "border-slate-300 focus:ring-blue-500/10 focus:border-blue-600"
                                )}
                                tabIndex={3}
                              />
                              <input
                                type="date"
                                min={DATE_INPUT_MIN}
                                max={DATE_INPUT_MAX}
                                disabled={!isEditing}
                                tabIndex={-1}
                                value={(() => {
                                  if (!formData.start_date) return '';
                                  return parseDateToDB(formData.start_date) || '';
                                })()}
                                onChange={(e) => {
                                  const cleaned = sanitizeDateInput(e.target.value);
                                  if (cleaned && isValidDateString(cleaned)) {
                                    const [y, m, d] = cleaned.split('-');
                                    setFormData({ ...formData, start_date: `${d}/${m}/${y}` });
                                  }
                                }}
                                className="absolute right-1 opacity-0 w-6 h-6 cursor-pointer z-10"
                                title="Escolher data no calendário"
                              />
                              <div className="absolute right-2.5 pointer-events-none text-slate-400">
                                <Calendar size={13} />
                              </div>
                            </div>
                            <p className={cn(
                              "text-[9px] font-medium italic ml-0.5 leading-tight truncate",
                              formData.start_date && formData.start_date.trim() !== '' && !isValidDateString(formData.start_date)
                                ? "text-rose-600 font-bold not-italic"
                                : "text-slate-400"
                            )}>
                              {formData.start_date && formData.start_date.trim() !== '' && !isValidDateString(formData.start_date)
                                ? 'Data inválida (use DD/MM/AAAA, ano 1900–2100)'
                                : 'Data do 1º dia letivo'}
                            </p>
                          </div>

                          {/* Field: Mensalidade Específica da Turma */}
                          <div className="sm:col-span-1 lg:col-span-2 space-y-1.5">
                            <div className="flex items-center justify-between ml-0.5 h-6">
                              <label className="text-[11px] font-extrabold text-blue-950 uppercase tracking-widest flex items-center gap-1.5">
                                <DollarSign size={13} className="text-emerald-700 shrink-0" />
                                Mensalidade
                              </label>
                              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                                (R$)
                              </span>
                            </div>
                            <div className="relative flex items-center">
                              <span className="absolute left-3 text-xs font-bold text-slate-400 pointer-events-none">R$</span>
                              <input 
                                type="number"
                                min="0"
                                step="5"
                                disabled={!isEditing}
                                placeholder="Padrão"
                                title="Valor específico da mensalidade desta turma (deixe vazio para usar o padrão)"
                                value={formData.monthly_fee !== undefined && formData.monthly_fee !== null ? formData.monthly_fee : ''}
                                onChange={(e) => setFormData({...formData, monthly_fee: e.target.value === '' ? undefined : Number(e.target.value)})}
                                onKeyDown={handleKeyDown}
                                className={cn(
                                  "w-full pl-9 pr-3 py-2 border text-xs font-bold outline-none transition-all h-[42px]",
                                  isEditing
                                    ? "bg-white text-emerald-950 border-slate-300 focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-600 font-black"
                                    : "bg-slate-100/90 text-slate-600 border-slate-300 cursor-not-allowed"
                                )}
                                tabIndex={4}
                              />
                            </div>
                            <p className="text-[9px] font-medium text-slate-400 italic ml-0.5 leading-tight truncate" title="Vazio para herdar do curso ou ano">
                              Vazio = herda do curso/ano
                            </p>
                          </div>

                          {/* Field 4: Alunos Ativos */}
                          <div className="sm:col-span-1 lg:col-span-3 space-y-1.5">
                            <div className="flex items-center justify-between ml-0.5 h-6">
                              <label className="text-[11px] font-extrabold text-blue-950 uppercase tracking-widest flex items-center gap-1.5">
                                <Users size={13} className="text-blue-900 shrink-0" />
                                Alunos Ativos
                              </label>
                              <span className="text-[9px] font-bold text-blue-700 uppercase tracking-wider">
                                Enturmação
                              </span>
                            </div>
                            {selectedClass ? (
                              <button
                                type="button"
                                onClick={() => handleOpenStudentsModal()}
                                className="w-full flex items-center justify-between px-3 bg-white hover:bg-blue-50/70 border border-slate-300 hover:border-blue-500 transition-all h-[42px] text-left cursor-pointer group shadow-2xs rounded-lg"
                                title="Clique para gerenciar ou visualizar os alunos matriculados nesta turma"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className="w-6 h-6 bg-blue-900 text-white flex items-center justify-center font-bold text-xs shrink-0 group-hover:bg-blue-950 transition-colors shadow-2xs">
                                    <Users size={12} />
                                  </div>
                                  <div className="min-w-0">
                                    <span className="text-xs font-black text-slate-900 uppercase block leading-none truncate">
                                      {selectedClassStudentCount !== null ? `${selectedClassStudentCount} Aluno(s)` : '0 Alunos'}
                                    </span>
                                    <span className="text-[8px] font-bold text-emerald-700 uppercase tracking-wider block mt-0.5">
                                      Matriculados
                                    </span>
                                  </div>
                                </div>
                                <span className="text-[9px] font-black text-blue-800 bg-blue-100 group-hover:bg-blue-900 group-hover:text-white px-2 py-1 uppercase tracking-wider transition-all border border-blue-200 shrink-0 flex items-center gap-1">
                                  <Eye size={10} />
                                  Ver
                                </span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setNotification({
                                    type: 'error',
                                    message: 'Salve a nova turma primeiro no botão "Salvar Cadastro" para poder matricular e gerenciar alunos.'
                                  });
                                }}
                                className="w-full flex items-center justify-between px-3 bg-slate-50 hover:bg-slate-100 border border-dashed border-slate-300 transition-all h-[42px] text-left cursor-pointer group shadow-2xs rounded-lg"
                                title="Disponível após salvar o cadastro da nova turma"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className="w-6 h-6 bg-slate-200 text-slate-500 flex items-center justify-center font-bold text-xs shrink-0">
                                    <Users size={12} />
                                  </div>
                                  <div className="min-w-0">
                                    <span className="text-xs font-bold text-slate-500 uppercase block leading-none truncate">
                                      0 Alunos
                                    </span>
                                    <span className="text-[8px] font-bold text-slate-400 uppercase tracking-wider block mt-0.5">
                                      Nova Turma
                                    </span>
                                  </div>
                                </div>
                                <span className="text-[8px] font-extrabold text-slate-500 bg-slate-200/80 px-1.5 py-0.5 uppercase tracking-wider shrink-0 border border-slate-300">
                                  Após Salvar
                                </span>
                              </button>
                            )}
                            <p className="text-[9px] font-medium text-slate-400 italic ml-0.5 leading-tight truncate">
                              {selectedClass ? "Visualizar lista de estudantes" : "Disponível após salvar cadastro"}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Matriz Curricular Ativa (2 Disciplinas por Semestre - 1º e 2º Horário) */}
                    <div className="col-span-12 space-y-5 pt-2">
                      <div className="flex items-baseline justify-between ml-1 pb-1 border-b border-slate-100">
                        <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
                          <BookOpen size={14} className="text-slate-400" />
                          Matriz Curricular Ativa
                        </label>
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                          Definição de Horários e Matérias
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        {/* 1º SEMESTRE */}
                        <div className="p-4 bg-blue-50/40 border border-blue-100/80 rounded-lg space-y-4">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-blue-800 bg-blue-100/90 px-2 py-0.5 uppercase tracking-wider border border-blue-200/60">
                              1º Semestre
                            </span>
                            <span className="text-[9px] font-bold text-blue-600/80 uppercase tracking-tight">
                              {[sem1H1SubjectId, sem1H2SubjectId].filter(Boolean).length} de 2 Definidas
                            </span>
                          </div>

                          {/* 1º Horário */}
                          <div className="space-y-1.5">
                            <label className="text-[10px] font-bold text-blue-900/70 uppercase tracking-wider flex items-center gap-1.5">
                              <Clock size={12} className="text-blue-500" />
                              1º Horário (1ª Matéria)
                            </label>
                            <div className="relative group">
                              <select 
                                disabled={!isEditing}
                                value={sem1H1SubjectId}
                                onChange={(e) => handleSetSemesterSubject(1, 1, e.target.value)}
                                title="Selecionar disciplina do 1º horário do 1º semestre"
                                className="w-full pl-4 pr-10 py-3 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:ring-4 focus:ring-blue-500/10 focus:border-blue-400 disabled:opacity-70 disabled:cursor-not-allowed outline-none transition-all shadow-xs appearance-none group-hover:border-slate-300"
                              >
                                <option value="">Selecionar 1º Horário (1º Semestre)...</option>
                                {getSemOptions(1, sem1H1SubjectId).map((subject, idx) => (
                                  <option 
                                    key={`s1h1-${subject.id}-${idx}`} 
                                    value={subject.id}
                                    disabled={[sem1H2SubjectId, sem2H1SubjectId, sem2H2SubjectId].includes(subject.id)}
                                  >
                                    [{subject.code}] {subject.name.toUpperCase()}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:rotate-180 transition-transform pointer-events-none" />
                            </div>
                          </div>

                          {/* 2º Horário */}
                          <div className="space-y-1.5">
                            <label className="text-[10px] font-bold text-blue-900/70 uppercase tracking-wider flex items-center gap-1.5">
                              <Clock size={12} className="text-blue-500" />
                              2º Horário (2ª Matéria)
                            </label>
                            <div className="relative group">
                              <select 
                                disabled={!isEditing}
                                value={sem1H2SubjectId}
                                onChange={(e) => handleSetSemesterSubject(1, 2, e.target.value)}
                                title="Selecionar disciplina do 2º horário do 1º semestre"
                                className="w-full pl-4 pr-10 py-3 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:ring-4 focus:ring-blue-500/10 focus:border-blue-400 disabled:opacity-70 disabled:cursor-not-allowed outline-none transition-all shadow-xs appearance-none group-hover:border-slate-300"
                              >
                                <option value="">Selecionar 2º Horário (1º Semestre)...</option>
                                {getSemOptions(1, sem1H2SubjectId).map((subject, idx) => (
                                  <option 
                                    key={`s1h2-${subject.id}-${idx}`} 
                                    value={subject.id}
                                    disabled={[sem1H1SubjectId, sem2H1SubjectId, sem2H2SubjectId].includes(subject.id)}
                                  >
                                    [{subject.code}] {subject.name.toUpperCase()}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:rotate-180 transition-transform pointer-events-none" />
                            </div>
                          </div>
                        </div>

                        {/* 2º SEMESTRE */}
                        <div className="p-4 bg-emerald-50/40 border border-emerald-100/80 rounded-lg space-y-4">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100/90 px-2 py-0.5 uppercase tracking-wider border border-emerald-200/60">
                              2º Semestre
                            </span>
                            <span className="text-[9px] font-bold text-emerald-600/80 uppercase tracking-tight">
                              {[sem2H1SubjectId, sem2H2SubjectId].filter(Boolean).length} de 2 Definidas
                            </span>
                          </div>

                          {/* 1º Horário */}
                          <div className="space-y-1.5">
                            <label className="text-[10px] font-bold text-emerald-900/70 uppercase tracking-wider flex items-center gap-1.5">
                              <Clock size={12} className="text-emerald-500" />
                              1º Horário (1ª Matéria)
                            </label>
                            <div className="relative group">
                              <select 
                                disabled={!isEditing}
                                value={sem2H1SubjectId}
                                onChange={(e) => handleSetSemesterSubject(2, 1, e.target.value)}
                                title="Selecionar disciplina do 1º horário do 2º semestre"
                                className="w-full pl-4 pr-10 py-3 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-400 disabled:opacity-70 disabled:cursor-not-allowed outline-none transition-all shadow-xs appearance-none group-hover:border-slate-300"
                              >
                                <option value="">Selecionar 1º Horário (2º Semestre)...</option>
                                {getSemOptions(2, sem2H1SubjectId).map((subject, idx) => (
                                  <option 
                                    key={`s2h1-${subject.id}-${idx}`} 
                                    value={subject.id}
                                    disabled={[sem1H1SubjectId, sem1H2SubjectId, sem2H2SubjectId].includes(subject.id)}
                                  >
                                    [{subject.code}] {subject.name.toUpperCase()}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:rotate-180 transition-transform pointer-events-none" />
                            </div>
                          </div>

                          {/* 2º Horário */}
                          <div className="space-y-1.5">
                            <label className="text-[10px] font-bold text-emerald-900/70 uppercase tracking-wider flex items-center gap-1.5">
                              <Clock size={12} className="text-emerald-500" />
                              2º Horário (2ª Matéria)
                            </label>
                            <div className="relative group">
                              <select 
                                disabled={!isEditing}
                                value={sem2H2SubjectId}
                                onChange={(e) => handleSetSemesterSubject(2, 2, e.target.value)}
                                title="Selecionar disciplina do 2º horário do 2º semestre"
                                className="w-full pl-4 pr-10 py-3 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-400 disabled:opacity-70 disabled:cursor-not-allowed outline-none transition-all shadow-xs appearance-none group-hover:border-slate-300"
                              >
                                <option value="">Selecionar 2º Horário (2º Semestre)...</option>
                                {getSemOptions(2, sem2H2SubjectId).map((subject, idx) => (
                                  <option 
                                    key={`s2h2-${subject.id}-${idx}`} 
                                    value={subject.id}
                                    disabled={[sem1H1SubjectId, sem1H2SubjectId, sem2H1SubjectId].includes(subject.id)}
                                  >
                                    [{subject.code}] {subject.name.toUpperCase()}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:rotate-180 transition-transform pointer-events-none" />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>



                    {/* Status da Turma: Ativo vs Inativo (Planejada) vs Encerrada */}
                    <div className="col-span-12 pt-2 space-y-2">
                      <div className="flex items-center justify-between ml-1 pb-1 border-b border-slate-100">
                        <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
                          <SlidersHorizontal size={14} className="text-slate-400" />
                          Status Operacional da Turma
                        </label>
                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                          Ativação Manual / Pré-Cadastro
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {/* Option 1: Ativo */}
                        <button
                          type="button"
                          disabled={!isEditing}
                          onClick={() => setFormData({ ...formData, status: 'Ativo' })}
                          title="Definir turma como Ativa (em funcionamento no período letivo)"
                          className={cn(
                            "p-3.5 border text-left flex items-start gap-3 transition-all outline-none select-none",
                            isEditing ? "cursor-pointer" : "cursor-default",
                            (formData.status || 'Ativo') === 'Ativo'
                              ? "bg-emerald-50/90 border-emerald-500 text-emerald-950 shadow-sm ring-1 ring-emerald-500/30"
                              : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                          )}
                        >
                          <div className={cn(
                            "w-4 h-4 rounded-full border-2 mt-0.5 flex items-center justify-center shrink-0",
                            (formData.status || 'Ativo') === 'Ativo'
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-slate-300 bg-white"
                          )}>
                            {(formData.status || 'Ativo') === 'Ativo' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-xs font-black uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
                              <span>Ativo</span>
                              <span className="text-[8px] font-black bg-emerald-200/80 text-emerald-950 px-1 py-0.2">Vigente</span>
                            </p>
                            <p className="text-[9.5px] text-slate-500 font-medium leading-tight">
                              Turma em funcionamento ativo no período letivo (aulas e diários liberados).
                            </p>
                          </div>
                        </button>

                        {/* Option 2: Inativo / Pré-cadastro */}
                        <button
                          type="button"
                          disabled={!isEditing}
                          onClick={() => setFormData({ ...formData, status: 'Inativo' })}
                          title="Definir turma como Inativa ou em planejamento"
                          className={cn(
                            "p-3.5 border text-left flex items-start gap-3 transition-all outline-none select-none",
                            isEditing ? "cursor-pointer" : "cursor-default",
                            formData.status === 'Inativo'
                              ? "bg-amber-50/90 border-amber-500 text-amber-950 shadow-sm ring-1 ring-amber-500/30"
                              : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                          )}
                        >
                          <div className={cn(
                            "w-4 h-4 rounded-full border-2 mt-0.5 flex items-center justify-center shrink-0",
                            formData.status === 'Inativo'
                              ? "border-amber-600 bg-amber-600 text-white"
                              : "border-slate-300 bg-white"
                          )}>
                            {formData.status === 'Inativo' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-xs font-black uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                              <span>Inativo</span>
                            </p>
                            <p className="text-[9.5px] text-slate-500 font-medium leading-tight">
                              Turma temporariamente inativa ou em planejamento para ciclo posterior.
                            </p>
                          </div>
                        </button>

                        {/* Option 3: Encerrada */}
                        <button
                          type="button"
                          disabled={!isEditing}
                          onClick={() => setFormData({ ...formData, status: 'Encerrada' })}
                          title="Definir turma como Encerrada (ciclo finalizado)"
                          className={cn(
                            "p-3.5 border text-left flex items-start gap-3 transition-all outline-none select-none",
                            isEditing ? "cursor-pointer" : "cursor-default",
                            formData.status === 'Encerrada'
                              ? "bg-slate-100 border-slate-500 text-slate-900 shadow-sm ring-1 ring-slate-400"
                              : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                          )}
                        >
                          <div className={cn(
                            "w-4 h-4 rounded-full border-2 mt-0.5 flex items-center justify-center shrink-0",
                            formData.status === 'Encerrada'
                              ? "border-slate-600 bg-slate-600 text-white"
                              : "border-slate-300 bg-white"
                          )}>
                            {formData.status === 'Encerrada' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-xs font-black uppercase tracking-wider text-slate-800">Encerrada</p>
                            <p className="text-[9.5px] text-slate-500 font-medium leading-tight">
                              Ciclo letivo finalizado e arquivado para registro histórico.
                            </p>
                          </div>
                        </button>
                      </div>
                    </div>

                    {/* Regime do Curso / Turma Especial Option */}
                    <div className="col-span-12 pt-2">
                      <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest ml-1 block mb-3">Características Acadêmicas</label>
                      <button
                        type="button"
                        disabled={!isEditing}
                        onClick={() => setFormData({ ...formData, is_special: !formData.is_special })}
                        title="Alternar regime de turma especial / curta duração"
                        className={cn(
                          "w-full p-4 border rounded-lg text-left flex items-start gap-4 transition-all shadow-sm outline-none",
                          formData.is_special
                            ? "bg-amber-50/50 border-amber-300 text-amber-900"
                            : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                        )}
                      >
                        <div className={cn(
                          "w-5 h-5 border mt-0.5 rounded-lg flex items-center justify-center flex-shrink-0 transition-all",
                          formData.is_special
                            ? "bg-amber-600 border-amber-600 text-white"
                            : "border-slate-300 bg-white"
                        )}>
                          {formData.is_special && <CheckCircle2 size={13} className="stroke-[3px]" />}
                        </div>
                        <div className="space-y-1">
                          <p className="text-xs font-bold uppercase tracking-wider text-slate-900">Turma Especial (Ex: Doutrina Social - Curta Duração)</p>
                          <p className="text-[10px] text-slate-500 font-semibold leading-normal">
                            Marque esta opção para cursos estruturados em curta duração (como 1 ou 2 anos). 
                            Isso autoriza a emissão excepcional de <strong>Diploma de Conclusão</strong> ao completar apenas <strong>1 ano letivo</strong> de curso, dispensando a exigência padrão de 4 anos aplicável a turmas regulares.
                          </p>
                        </div>
                      </button>
                    </div>

                  </div>
                </section>

                {/* Additional Info */}
                <section className="space-y-6">
                  <div className="flex items-center gap-4">
                     <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400">
                      <FileText size={20} />
                     </div>
                     <h4 className="text-sm font-bold text-slate-900 uppercase tracking-widest">
                        Observações Complementares
                      </h4>
                      <div className="flex-1 h-px bg-slate-100" />
                  </div>
                  <textarea 
                    disabled={!isEditing}
                    placeholder="Informações adicionais sobre a turma..."
                    title="Anotações e observações complementares sobre a turma"
                    value={(formData.observations || '')
                      .replace(/\[METADATA:\{[\s\S]*?\}\]/g, '')
                      .replace(/\s*\}\]\s*$/g, '')
                      .trim()}
                    onChange={(e) => setFormData({...formData, observations: e.target.value})}
                    onKeyDown={handleKeyDown}
                    rows={6}
                    className="w-full px-8 py-6 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-8 focus:ring-slate-500/5 focus:border-slate-400 disabled:bg-slate-100/50 outline-none transition-all resize-none shadow-sm placeholder:text-slate-300"
                    tabIndex={6}
                  />
                </section>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400 space-y-4 p-8">
            <div className="w-20 h-20 bg-slate-50 border border-slate-200/60 rounded-lg flex items-center justify-center text-slate-300">
              <School size={40} />
            </div>
            <div className="text-center space-y-1">
              <p className="text-sm font-bold text-slate-600 uppercase tracking-wider">Nenhuma Turma Selecionada</p>
              <p className="text-xs text-slate-400 font-medium max-w-sm">
                Selecione uma turma na lista ao lado para visualizar os detalhes, alunos matriculados, disciplinas e diário acadêmico.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Modal de Validação de Segurança Acadêmica para Exclusão de Turma */}
      {classSecurityModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-lg shadow-2xl p-6 sm:p-8 max-w-lg w-full space-y-5 animate-in zoom-in-95 duration-200 border border-slate-300 max-h-[90vh] overflow-y-auto">
            {!classSecurityModal.safety.canDelete ? (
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
                    {classSecurityModal.safety.message || (
                      <>
                        A turma <strong className="text-slate-900">"{classSecurityModal.classItem.name}"</strong> possui vínculos ou registros históricos protegidos.
                      </>
                    )}
                  </p>
                </div>

                {classSecurityModal.safety.activeStudentsCount > 0 ? (
                  <div className="bg-slate-50 border border-slate-200 p-3 space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Alunos Ativos Inscritos ({classSecurityModal.safety.activeStudentsCount}):
                    </p>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {classSecurityModal.safety.activeStudents.map((st) => (
                        <div key={st.id} className="p-2.5 bg-white border border-slate-200 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 truncate">{st.name}</p>
                            <p className="text-[10px] text-slate-500">
                              {st.registration_number ? `Matrícula: ${formatRegistrationNumber(st.registration_number)} • ` : ''}
                              {st.linkType === 'primary' ? 'Turma Principal' : 'Matrícula Concomitante'}
                            </p>
                          </div>
                          <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold uppercase tracking-wider shrink-0">
                            Ativo
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : classSecurityModal.safety.reasons.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 p-3 space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Motivos / Registros Históricos Protegidos:
                    </p>
                    <ul className="space-y-1 text-xs text-slate-700 list-disc list-inside">
                      {classSecurityModal.safety.reasons.map((r, rIdx) => (
                        <li key={rIdx} className="font-medium">{r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-800 leading-snug">
                  <strong>Diretriz de Segurança:</strong> Não é permitido excluir definitivamente turmas com estudantes vinculados ou histórico lançado (chamadas, avaliações, notas). Utilize <strong>Inativar Turma</strong> para encerrá-la preservando os dados históricos.
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => handleInactivateClassFromModal(classSecurityModal.classItem)}
                    disabled={isProcessingClassSecurityAction}
                    title="Inativar turma preservando todo o histórico de alunos e notas"
                    className={cn(SYS_BTN.save, "flex-1 px-4 py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5")}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>{isProcessingClassSecurityAction ? 'Processando...' : 'Inativar Turma (Recomendado)'}</span>
                  </button>
                  {classSecurityModal.safety.activeStudentsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const cls = classSecurityModal.classItem;
                        setClassSecurityModal(null);
                        setupImportModalDefaults(cls);
                        setShowImportModal(true);
                      }}
                      title="Transferir os alunos ativos desta turma para outra turma"
                      className={cn(SYS_BTN.doc, "px-4 py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider")}
                    >
                      Transferir Alunos
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setClassSecurityModal(null)}
                    title="Fechar aviso de segurança"
                    className="px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-600 rounded-lg font-bold text-xs uppercase tracking-wider transition-colors border border-slate-300 cursor-pointer"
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
                  <h3 className="text-lg font-bold text-[#131b2e] uppercase tracking-tight">
                    Confirmar Exclusão Definitiva?
                  </h3>
                  <p className="text-xs text-slate-600 font-medium leading-relaxed">
                    Nenhum aluno ativo está matriculado nesta turma. A exclusão definitiva pode ser executada com segurança:
                  </p>
                </div>

                <div className="bg-slate-50 border border-slate-200 p-3 text-left space-y-1.5 font-sans text-xs">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 font-semibold">Turma:</span>
                    <span className="font-bold text-slate-900">{classSecurityModal.classItem.name}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 font-semibold">Código:</span>
                    <span className="font-mono font-bold text-slate-800">{classSecurityModal.classItem.code}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 font-semibold">Ano Letivo / Módulo:</span>
                    <span className="font-bold text-blue-900">Ano {getClassStartYear(classSecurityModal.classItem)} ({classSecurityModal.classItem.year || '1º Ano'})</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 font-semibold">Alunos Ativos:</span>
                    <span className="font-bold text-emerald-600">0 Alunos (Seguro)</span>
                  </div>
                </div>

                <p className="text-[11px] text-amber-700 bg-amber-50 p-2 border border-amber-200 text-left font-medium leading-snug">
                  <strong>Atenção:</strong> Esta ação removerá definitivamente o registro desta turma. Alunos inativos ou de outras turmas não serão afetados.
                </p>

                <div className="flex gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setClassSecurityModal(null)}
                    disabled={isProcessingClassSecurityAction || loading}
                    title="Cancelar e manter a turma cadastrada"
                    className={cn("flex-1 px-4 py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider", SYS_BTN.cancel)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={isProcessingClassSecurityAction || loading}
                    title="Confirmar exclusão definitiva desta turma"
                    className={cn("flex-1 px-4 py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider", SYS_BTN.deleteConfirm)}
                  >
                    {isProcessingClassSecurityAction || loading ? 'Excluindo...' : 'Confirmar Exclusão'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Import / Transition Class Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className={cn(
            "bg-white rounded-lg shadow-2xl p-6 sm:p-8 w-full space-y-6 animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto border border-slate-300 transition-all duration-300",
            !importMigrateStudents ? "max-w-5xl" : "max-w-3xl"
          )}>
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-50 text-blue-800 flex items-center justify-center font-bold border border-blue-200">
                  <RefreshCw size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 uppercase tracking-tight">Importar / Promover Turma para Novo Ciclo</h3>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Trânsito seguro de alunos entre anos e períodos letivos</p>
                </div>
              </div>
              <button
                onClick={() => setShowImportModal(false)}
                title="Fechar modal de importação e promoção de turma"
                className="p-2 text-slate-400 hover:text-slate-800 transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Grid Layout: 2 Columns if list is active, 1 column if all migrated automatically */}
            <div className={cn("grid gap-6 text-xs items-start", !importMigrateStudents ? "grid-cols-1 lg:grid-cols-12" : "grid-cols-1")}>
              {/* Left Column: Form Settings */}
              <div className={cn("space-y-5", !importMigrateStudents ? "lg:col-span-6" : "")}>
                {/* Step 1: Select Source Class */}
                <div className="space-y-2 bg-slate-50 p-4 border border-slate-200">
                  <label className="block text-[10px] font-bold text-slate-700 uppercase tracking-wider">
                    1. Selecione a Turma de Origem *
                  </label>
                  <select
                    value={importSourceClassId}
                    onChange={(e) => {
                      const srcId = e.target.value;
                      setImportSourceClassId(srcId);
                      const srcCls = classes.find(c => c.id === srcId);
                      if (srcCls) setupImportModalDefaults(srcCls);
                    }}
                    title="Selecionar a turma de origem cujos alunos serão promovidos"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-bold text-slate-800 uppercase focus:ring-2 focus:ring-blue-500/20 outline-none cursor-pointer"
                  >
                    <option value="">-- SELECIONE A TURMA DE ORIGEM --</option>
                    {classes.map((c, cIdx) => (
                      <option key={`imp-c-${c.id || c.code || cIdx}-${cIdx}`} value={c.id}>
                        [{c.code}] {c.name} (Ano {getClassStartYear(c)} - {c.year || 'Sem Ano'})
                      </option>
                    ))}
                  </select>

                  {sourceStudentsCount > 0 && (
                    <p className="text-[10px] font-bold text-emerald-700 flex items-center gap-1.5 pt-1">
                      <Users size={13} />
                      <span>{sourceStudentsCount} aluno(s) ativo(s) detectado(s) nesta turma de origem.</span>
                    </p>
                  )}

                  {(() => {
                    const srcCls = classes.find(c => c.id === importSourceClassId);
                    if (srcCls && srcCls.year === '4º Ano') {
                      return (
                        <div className="bg-amber-50 border-2 border-amber-400 p-3.5 space-y-2 text-amber-950 mt-2">
                          <div className="flex items-center gap-2 font-black text-xs text-amber-900 uppercase tracking-wide">
                            <AlertTriangle size={16} className="text-amber-700 shrink-0" />
                            <span>Turma no 4º Ano — Ciclo Acadêmico Finalizado</span>
                          </div>
                          <p className="text-[11px] leading-relaxed text-amber-900 font-medium">
                            A turma de origem <strong>{srcCls.name}</strong> já está no <strong>4º Ano</strong> (ano letivo final do curso). No 4º ano a turma não progride para novos anos letivos; a turma deve ser encerrada com o status <strong>Curso Concluído</strong>.
                          </p>
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => handleConclude4thYearClass(srcCls)}
                              title="Marcar turma de 4º ano como encerrada (Curso Concluído)"
                              className="px-3.5 py-1.5 bg-amber-700 hover:bg-amber-800 text-white font-bold uppercase text-[10px] tracking-wider flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                            >
                              <CheckCircle2 size={13} />
                              <span>Encerrar Turma (Curso Concluído)</span>
                            </button>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  })()}
                </div>

                {/* Step 2: Configure Target Class */}
                <div className="space-y-4">
                  <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-100 pb-1">
                    2. Configuração da Nova Turma de Destino
                  </h4>

                  {/* 2. Destination Class Configuration */}
                  <div className="grid grid-cols-12 gap-3">
                    <div className="col-span-12 sm:col-span-3">
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                          Código
                        </label>
                        <span className="text-[7.5px] font-extrabold text-blue-700 bg-blue-50 px-1 py-0.2 uppercase border border-blue-100">
                          Sugestão
                        </span>
                      </div>
                      <input
                        type="text"
                        value={importNewCode}
                        onChange={(e) => setImportNewCode(e.target.value.toUpperCase())}
                        placeholder="Ex: TEO-23/27"
                        className="w-full px-2.5 py-2 bg-white border border-slate-300 font-mono font-bold text-slate-800 text-xs text-center uppercase focus:ring-2 focus:ring-blue-500/20 outline-none"
                        title="Código da turma (pode ser ajustado livremente)"
                      />
                    </div>

                    <div className="col-span-12 sm:col-span-4">
                      <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                        Ano Calendário *
                      </label>
                      <select
                        value={importTargetAcademicYear}
                        onChange={(e) => {
                          const newYr = e.target.value;
                          setImportTargetAcademicYear(newYr);
                          const srcCls = classes.find(c => c.id === importSourceClassId);
                          if (srcCls) {
                            setImportNewName(computePromotedClassName(srcCls.name || '', newYr));
                            setImportNewCode(computePromotedClassCode(srcCls.code || '', newYr, srcCls.course || srcCls.name, getClassStartYear(srcCls)));
                          }
                        }}
                        title="Selecionar o ano calendário da nova turma promovida"
                        className="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 font-bold text-slate-800 uppercase text-xs cursor-pointer"
                      >
                        {Array.from(new Set([
                          importTargetAcademicYear,
                          ...[3, 2, 1, 0, -1, -2].map(offset => String(currentYearNum + offset))
                        ].filter(Boolean))).sort((a, b) => Number(b) - Number(a)).map(yr => (
                          <option key={yr} value={yr}>Ano {yr}</option>
                        ))}
                      </select>
                    </div>

                    <div className="col-span-12 sm:col-span-5">
                      <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                        Módulo / Série *
                      </label>
                      <select
                        value={importTargetYear}
                        onChange={(e) => {
                          setImportTargetYear(e.target.value);
                        }}
                        title="Selecionar o módulo ou série da nova turma"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 font-bold text-slate-800 uppercase text-xs cursor-pointer"
                      >
                        <option value="1º Ano">1º Ano</option>
                        <option value="2º Ano">2º Ano</option>
                        <option value="3º Ano">3º Ano</option>
                        <option value="4º Ano">4º Ano</option>
                      </select>
                    </div>

                    <div className="col-span-12">
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                          Nome da Nova Turma *
                        </label>
                        {importSourceClassId && (
                          <button
                            type="button"
                            onClick={() => {
                              const srcCls = classes.find(c => c.id === importSourceClassId);
                              if (srcCls) {
                                setImportNewName(computePromotedClassName(srcCls.name || '', importTargetAcademicYear));
                                setImportNewCode(computePromotedClassCode(srcCls.code || '', importTargetAcademicYear, srcCls.course || srcCls.name, getClassStartYear(srcCls)));
                              }
                            }}
                            title="Restaurar sugestão automática de nome e código"
                            className="text-[9px] font-bold text-blue-700 hover:text-blue-900 underline uppercase"
                          >
                            Restaurar Padrão
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={importNewName}
                        onChange={(e) => setImportNewName(e.target.value)}
                        placeholder="Ex: TEOLOGIA 2023/2027"
                        title="Nome da nova turma de destino"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 font-bold text-slate-800 uppercase text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Step 3: Options */}
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    3. Opções de Importação e Promoção de Alunos
                  </h4>

                  <label className="flex items-start gap-2.5 cursor-pointer bg-slate-50 p-3 border border-slate-200 hover:bg-slate-100/80 transition-colors" title="Alternar entre promover todos os alunos ou selecionar manualmente">
                    <input
                      type="checkbox"
                      checked={importMigrateStudents}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setImportMigrateStudents(checked);
                        if (checked) {
                          setSelectedStudentIds(sourceStudentsList.map(s => s.id));
                        } else {
                          setSelectedStudentIds([]);
                        }
                      }}
                      title="Promover automaticamente todos os alunos ativos da turma de origem"
                      className="w-4 h-4 text-blue-800 rounded-lg focus:ring-0 cursor-pointer mt-0.5"
                    />
                    <div>
                      <span className="font-bold text-slate-800 text-xs block">
                        Matricular automaticamente TODOS os {sourceStudentsCount} aluno(s) ativos na nova turma
                      </span>
                      <span className="text-[10px] text-slate-500 font-medium block pt-0.5">
                        {importMigrateStudents 
                          ? 'Todos os alunos da turma de origem serão matriculados em bloco.'
                          : 'Desmarcado: selecione individualmente na listagem ao lado quais alunos deseja promover.'
                        }
                      </span>
                    </div>
                  </label>

                  {/* Preservation Guarantee Banner */}
                  <div className="bg-emerald-50/90 border border-emerald-300 p-3.5 space-y-1.5 text-emerald-950">
                    <div className="flex items-center gap-2 font-bold text-xs text-emerald-900">
                      <CheckCircle2 size={16} className="text-emerald-700 shrink-0" />
                      <span className="uppercase tracking-wide">Garantia de Preservação Integral da Turma de Origem</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-emerald-950 font-medium">
                      A turma de origem <strong>{classes.find(c => c.id === importSourceClassId)?.name || 'selecionada'}</strong> (Ano Letivo {classes.find(c => c.id === importSourceClassId) ? getClassStartYear(classes.find(c => c.id === importSourceClassId)) : '---'}) <strong>NÃO</strong> será modificada, nem encerrada e nem excluída. Ela permanecerá 100% ativa e intacta no seu ano letivo.
                    </p>
                    <div className="flex flex-wrap gap-3 pt-1 text-[10px] font-bold text-emerald-800 border-t border-emerald-200/80">
                      <span className="flex items-center gap-1">✓ Turma de Origem Intacta</span>
                      <span className="flex items-center gap-1">✓ Nova Turma Criada no Ano {importTargetAcademicYear}</span>
                      <span className="flex items-center gap-1">✓ Histórico Preservado</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Individual Student Selection Panel (Appears side-by-side when importMigrateStudents is FALSE) */}
              {!importMigrateStudents && (
                <div className="lg:col-span-6 border border-slate-300 bg-slate-50 p-4 space-y-3 flex flex-col h-full animate-in fade-in slide-in-from-right-4 duration-300">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                    <div className="flex items-center gap-2">
                      <Users size={16} className="text-blue-800" />
                      <div>
                        <span className="font-bold text-slate-800 text-xs uppercase tracking-tight block">
                          Seleção Individual de Alunos
                        </span>
                        <span className="text-[10px] text-slate-500 font-medium">
                          Marque os alunos que serão promovidos para a nova turma
                        </span>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 bg-blue-100 text-blue-900 font-mono font-extrabold text-[10px] border border-blue-200">
                      {selectedStudentIds.length} de {sourceStudentsList.length} selecionado(s)
                    </span>
                  </div>

                  {/* Search and Quick Action Buttons */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="relative flex-1">
                      <input
                        type="text"
                        value={studentSearchTerm}
                        onChange={(e) => setStudentSearchTerm(e.target.value)}
                        placeholder="Buscar por nome ou matrícula..."
                        title="Filtrar alunos da turma de origem por nome ou matrícula"
                        className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 text-xs text-slate-800 focus:outline-none focus:border-blue-500 font-medium"
                      />
                      <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedStudentIds(sourceStudentsList.map(s => s.id))}
                        title="Selecionar todos os alunos da turma de origem"
                        className="px-2.5 py-1 bg-white border border-slate-300 text-slate-700 text-[10px] font-bold hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedStudentIds([])}
                        title="Desmarcar todos os alunos selecionados"
                        className="px-2.5 py-1 bg-white border border-slate-300 text-slate-700 text-[10px] font-bold hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        Nenhum
                      </button>
                    </div>
                  </div>

                  {/* Scrollable Checkbox List of Students */}
                  <div className="flex-1 min-h-[280px] max-h-[420px] overflow-y-auto border border-slate-200 bg-white divide-y divide-slate-100">
                    {sourceStudentsList.length === 0 ? (
                      <div className="p-6 text-center text-slate-400 italic text-xs">
                        Nenhum aluno ativo cadastrado nesta turma de origem.
                      </div>
                    ) : (
                      sourceStudentsList
                        .filter(s => 
                          !studentSearchTerm.trim() || 
                          matchesStudentSearch(s, studentSearchTerm.trim())
                        )
                        .map((student, sIdx) => {
                          const isSelected = selectedStudentIds.includes(student.id);
                          return (
                            <label
                              key={`imp-st-${student.id || sIdx}-${sIdx}`}
                              title={`Marcar ou desmarcar ${student.name} para promoção`}
                              className={cn(
                                "flex items-center justify-between px-3 py-2 cursor-pointer transition-colors text-xs select-none",
                                isSelected ? "bg-blue-50/70 hover:bg-blue-100/60" : "hover:bg-slate-50 text-slate-600"
                              )}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  title={`Selecionar ${student.name}`}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      const newIds = Array.from(new Set([...selectedStudentIds, student.id]));
                                      setSelectedStudentIds(newIds);
                                      if (newIds.length === sourceStudentsList.length) {
                                        setImportMigrateStudents(true);
                                      }
                                    } else {
                                      setSelectedStudentIds(selectedStudentIds.filter(id => id !== student.id));
                                    }
                                  }}
                                  className="w-4 h-4 text-blue-800 rounded-lg focus:ring-0 cursor-pointer shrink-0"
                                />
                                <span className={cn("truncate font-medium", isSelected ? "font-bold text-slate-900" : "text-slate-700")}>
                                  {student.name}
                                </span>
                              </div>
                              {student.registration_number && (
                                <span className="font-mono text-[10px] text-slate-400 font-semibold shrink-0 ml-2 bg-slate-100 px-1.5 py-0.5 border border-slate-200">
                                  Matrícula: {formatRegistrationNumber(student.registration_number)}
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

            {/* Real-time Progress indicator when importing */}
            {isImporting && (
              <div className="bg-blue-50 border border-blue-200 p-4 space-y-2 animate-in fade-in duration-200">
                <div className="flex items-center justify-between text-xs font-black text-blue-950 uppercase tracking-wider">
                  <span className="flex items-center gap-1.5">
                    <Loader2 size={13} className="animate-spin text-blue-800" />
                    <span>{importProgressText || 'Processando importação...'}</span>
                  </span>
                  <span>{importProgress}%</span>
                </div>
                <div className="w-full h-2.5 bg-blue-200/60 overflow-hidden">
                  <div 
                    className="h-full bg-blue-900 transition-all duration-300 ease-out"
                    style={{ width: `${importProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => setShowImportModal(false)}
                title="Cancelar importação e fechar janela"
                className={cn("px-5 py-2.5 font-bold uppercase text-xs tracking-wider rounded-lg", SYS_BTN.cancel)}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleExecuteImport}
                disabled={isImporting || !importSourceClassId || !importNewName || classes.find(c => c.id === importSourceClassId)?.year === '4º Ano'}
                className={cn("px-6 py-2.5 font-bold uppercase text-xs tracking-wider flex items-center justify-center gap-2 rounded-lg", SYS_BTN.save)}
                title={classes.find(c => c.id === importSourceClassId)?.year === '4º Ano' ? 'Turmas no 4º ano já completaram o ciclo acadêmico e não progridem mais.' : 'Criar nova turma e promover os alunos selecionados'}
              >
                {isImporting ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Importando ({importProgress}%)...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw size={15} />
                    <span>Confirmar Importação</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Lista de Alunos Matriculados */}
      {showStudentsModal && (
        <div className="fixed inset-0 z-[200] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white border border-slate-300 shadow-2xl w-full max-w-3xl flex flex-col max-h-[90vh] overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-800 text-white flex items-center justify-center shrink-0">
                  <Users size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold uppercase tracking-wide flex items-center gap-2">
                    Alunos Matriculados
                    <span className="text-[10px] bg-blue-700 text-white px-2 py-0.5 rounded-lg font-black">
                      {modalStudents.length} ALUNO(S)
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-300 font-medium uppercase tracking-wider">
                    TURMA: {selectedClass?.name || formData.name || '---'} ({selectedClass?.code || formData.code || '---'})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowStudentsModal(false)}
                title="Fechar lista de alunos matriculados"
                className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Toolbar (Search & Export) */}
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
              <div className="relative flex-1 w-full">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="BUSCAR POR NOME, MATRÍCULA OU CPF..."
                  title="Filtrar alunos matriculados por nome, matrícula ou CPF"
                  value={modalSearchTerm}
                  onChange={(e) => setModalSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 bg-white border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 transition-all uppercase"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0">
                <label className="flex items-center gap-2 text-[11px] font-bold text-slate-700 bg-white border border-slate-300 px-3 py-2 cursor-pointer hover:bg-slate-100/80 transition-colors select-none shadow-2xs" title="Incluir data e hora de impressão na lista">
                  <input
                    type="checkbox"
                    checked={includeEmissionDate}
                    onChange={(e) => setIncludeEmissionDate(e.target.checked)}
                    title="Incluir data e hora de emissão na lista impressa"
                    className="w-3.5 h-3.5 text-blue-900 focus:ring-blue-500 rounded-lg border-slate-300 cursor-pointer"
                  />
                  <span>Data/Hora de Emissão</span>
                </label>
                <button
                  type="button"
                  onClick={handleExportClassStudentListPDF}
                  disabled={modalStudents.length === 0}
                  className={cn("flex-1 sm:flex-none px-4 py-2 rounded-lg text-[11px] font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5", SYS_BTN.printPrimary)}
                  title="Imprimir Lista de Alunos"
                >
                  <Printer size={14} />
                  <span>Imprimir</span>
                </button>
                {restorableAllForSelectedClass.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowStudentsModal(false);
                      handleOpenRestoreStudentsModal(selectedClass || undefined);
                    }}
                    className="flex-1 sm:flex-none px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-extrabold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs whitespace-nowrap shrink-0 tabular-nums"
                    title="Restaurar alunos inativos desta turma filtrando pela data de inativação"
                  >
                    <RotateCcw size={14} />
                    <span>
                      Restaurar Inativos ({restorableTodayCountForSelectedClass > 0 ? `${restorableTodayCountForSelectedClass} hoje` : restorableAllForSelectedClass.length})
                    </span>
                  </button>
                )}
                {unallocatedStudents.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTargetClassForUnallocated(selectedClass?.id || formData.id || '');
                      setSelectedUnallocatedStudentIds([]);
                      setUnallocatedSearchTerm('');
                      setShowUnallocatedModal(true);
                    }}
                    className="flex-1 sm:flex-none px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
                    title="Adicionar alunos sem turma diretamente a esta turma"
                  >
                    <Plus size={14} />
                    <span>Adicionar Sem Turma ({unallocatedStudents.length})</span>
                  </button>
                )}
              </div>
            </div>

            {/* Modal Student List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2 min-h-[250px] bg-slate-100/50">
              {loadingModalStudents ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-3">
                  <Loader2 size={32} className="animate-spin text-blue-900" />
                  <p className="text-xs font-bold uppercase tracking-wider">Carregando lista de alunos...</p>
                </div>
              ) : modalStudents.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-3 bg-white border border-dashed border-slate-300 p-8">
                  <Users size={36} className="text-slate-300" />
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">Nenhum aluno matriculado nesta turma</p>
                  <p className="text-[10px] text-slate-400 text-center max-w-md">
                    {restorableAllForSelectedClass.length > 0
                      ? `Foram encontrados ${restorableAllForSelectedClass.length} aluno(s) inativo(s) vinculados anteriormente a esta turma (${restorableTodayCountForSelectedClass} inativado(s) hoje).`
                      : 'Você pode matricular ou vincular alunos através do menu de Gestão de Alunos.'}
                  </p>
                  {restorableAllForSelectedClass.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowStudentsModal(false);
                        handleOpenRestoreStudentsModal(selectedClass || undefined);
                      }}
                      className="mt-1 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
                    >
                      <RotateCcw size={14} />
                      <span>
                        Restaurar Alunos Inativos ({restorableTodayCountForSelectedClass > 0 ? `${restorableTodayCountForSelectedClass} hoje` : restorableAllForSelectedClass.length})
                      </span>
                    </button>
                  )}
                </div>
              ) : (() => {
                const term = modalSearchTerm.trim();
                const filtered = modalStudents
                  .filter(s => !term || matchesStudentSearch(s, term))
                  .sort((a, b) => {
                    if (term) {
                      const rankA = calculateStudentSearchRank(a, term);
                      const rankB = calculateStudentSearchRank(b, term);
                      if (rankA !== rankB) return rankA - rankB;
                    }
                    const nameA = a.name || (a as any).full_name || '';
                    const nameB = b.name || (b as any).full_name || '';
                    return nameA.localeCompare(nameB, 'pt-BR', { sensitivity: 'base' });
                  });

                if (filtered.length === 0) {
                  return (
                    <div className="text-center py-12 text-slate-400 text-xs font-bold uppercase bg-white border border-slate-200">
                      Nenhum aluno encontrado para "{modalSearchTerm}"
                    </div>
                  );
                }

                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[10px] font-extrabold text-slate-500 uppercase tracking-wider px-2">
                      <span>Exibindo {filtered.length} de {modalStudents.length} aluno(s)</span>
                    </div>
                    <div className="bg-white border border-slate-200 divide-y divide-slate-100 shadow-2xs">
                      {filtered.map((s, idx) => (
                        <div
                          key={`cls-mdl-st-${s.id || s.registration_number || idx}-${idx}`}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 bg-blue-950 text-white font-extrabold text-xs flex items-center justify-center shrink-0 uppercase">
                              {(s.name || s.full_name || 'A').substring(0, 2)}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-black text-slate-900 uppercase tracking-wide truncate">
                                {s.name || s.full_name || 'Aluno sem nome'}
                              </p>
                              <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-500 font-semibold uppercase">
                                <span>MATRÍCULA: {formatRegistrationNumber(s.registration_number || s.code, '---')}</span>
                                {s.cpf && (
                                  <>
                                    <span>•</span>
                                    <span>CPF: {s.cpf}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                            <span className={cn(
                              "text-[9px] font-black px-2 py-0.5 uppercase tracking-wider border",
                              (s.status || 'Ativo') === 'Inativo'
                                ? "bg-red-50 text-red-700 border-red-200"
                                : "bg-emerald-50 text-emerald-800 border-emerald-200"
                            )}>
                              {s.status || 'Ativo'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setShowStudentsModal(false);
                                navigate('/students', {
                                  state: {
                                    studentId: s.id,
                                    returnTo: {
                                      path: '/classes',
                                      classId: (selectedClass || formData)?.id,
                                      reopenModal: true,
                                      sourceTitle: `Turma ${(selectedClass || formData)?.name || 'Turma'}`
                                    }
                                  }
                                });
                              }}
                              className="px-3 py-1.5 bg-blue-900 hover:bg-blue-950 text-white text-[10px] font-extrabold uppercase tracking-wider transition-all flex items-center gap-1 cursor-pointer"
                              title="Ver ficha completa do aluno"
                            >
                              <span>Ver Ficha</span>
                              <ArrowRight size={12} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-900 text-white flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowStudentsModal(false);
                  if (selectedClass) {
                    navigate('/students', { state: { classId: selectedClass.id } });
                  } else {
                    navigate('/students');
                  }
                }}
                title="Abrir o módulo completo de gestão de alunos"
                className="text-xs font-bold text-blue-300 hover:text-white uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>Ir para Gestão Geral de Alunos</span>
                <ArrowRight size={14} />
              </button>

              <button
                type="button"
                onClick={() => setShowStudentsModal(false)}
                title="Fechar lista de alunos matriculados"
                className="w-full sm:w-auto px-5 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Gestão e Alocação de Alunos Sem Turma */}
      {showUnallocatedModal && (
        <div className="fixed inset-0 z-[210] bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white border border-slate-300 shadow-2xl w-full max-w-4xl flex flex-col max-h-[92vh] overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-amber-600 text-white flex items-center justify-between border-b border-amber-700 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-amber-700 text-white flex items-center justify-center shrink-0 shadow-inner">
                  <AlertTriangle size={22} />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider flex items-center gap-2">
                    <span>Alunos Sem Turma Ativa</span>
                    <span className="text-[10px] bg-amber-800 text-amber-100 px-2 py-0.5 font-extrabold">
                      {unallocatedStudents.length} ALUNO(S) ENCONTRADO(S)
                    </span>
                  </h3>
                  <p className="text-[11px] text-amber-100 font-medium tracking-wide">
                    Selecione os alunos e a turma de destino para matriculá-los em lote ou individualmente.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowUnallocatedModal(false)}
                title="Fechar janela de alocação de alunos sem turma"
                className="p-1.5 text-amber-100 hover:text-white hover:bg-amber-700 transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Target Class Selection Bar */}
            <div className="p-4 bg-amber-50/80 border-b border-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shrink-0">
              <div className="flex-1 w-full space-y-1">
                <label className="text-[11px] font-black text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
                  <School size={14} className="text-amber-700" />
                  <span>Turma de Destino para Matrícula:</span>
                </label>
                <select
                  value={targetClassForUnallocated}
                  onChange={(e) => setTargetClassForUnallocated(e.target.value)}
                  title="Selecionar a turma ativa onde os alunos marcados serão matriculados"
                  className="w-full px-3 py-2 bg-white border-2 border-amber-300 text-xs font-bold text-slate-800 outline-none focus:border-amber-500 shadow-2xs"
                >
                  <option value="">-- Escolha uma turma ativa para receber os alunos --</option>
                  {classes.filter(c => c.status === 'Ativo' || !c.status).map(c => (
                    <option key={`dest-cls-${c.id}`} value={c.id}>
                      {c.name} {c.code ? `(${c.code})` : ''} | {c.year || '1º Ano'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Toolbar: Search & Select All */}
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
              <div className="relative flex-1 w-full">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="BUSCAR POR NOME, MATRÍCULA OU CPF..."
                  title="Filtrar alunos sem turma por nome, matrícula ou CPF"
                  value={unallocatedSearchTerm}
                  onChange={(e) => setUnallocatedSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 bg-white border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition-all uppercase"
                />
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto shrink-0 justify-between sm:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedUnallocatedStudentIds.length === filteredUnallocatedStudents.length) {
                      setSelectedUnallocatedStudentIds([]);
                    } else {
                      setSelectedUnallocatedStudentIds(filteredUnallocatedStudents.map(s => s.id));
                    }
                  }}
                  disabled={filteredUnallocatedStudents.length === 0}
                  title="Selecionar ou desmarcar todos os alunos sem turma filtrados"
                  className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-[11px] font-extrabold uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-2xs"
                >
                  {selectedUnallocatedStudentIds.length > 0 && selectedUnallocatedStudentIds.length === filteredUnallocatedStudents.length ? (
                    <CheckSquare size={14} className="text-amber-600" />
                  ) : (
                    <Square size={14} className="text-slate-400" />
                  )}
                  <span>
                    {selectedUnallocatedStudentIds.length === filteredUnallocatedStudents.length ? 'Desmarcar Todos' : 'Selecionar Todos'}
                  </span>
                </button>

                <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-3 py-2 border border-slate-200">
                  <strong className="text-amber-700">{selectedUnallocatedStudentIds.length}</strong> de {unallocatedStudents.length} selecionado(s)
                </span>
              </div>
            </div>

            {/* List of Unallocated Students */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2 min-h-[250px] bg-slate-100/50">
              {filteredUnallocatedStudents.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-2 bg-white border border-dashed border-slate-300 p-8">
                  <UserCheck size={36} className="text-emerald-500" />
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    {unallocatedStudents.length === 0 ? 'Nenhum aluno sem turma no momento!' : 'Nenhum aluno corresponde à busca'}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {unallocatedStudents.length === 0 
                      ? 'Todos os alunos cadastrados e ativos já estão vinculados a turmas ativas.' 
                      : 'Tente refinar ou limpar o termo digitado na barra de busca.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredUnallocatedStudents.map((s, idx) => {
                    const isSelected = selectedUnallocatedStudentIds.includes(s.id);
                    return (
                      <div
                        key={`unalloc-st-${s.id || idx}`}
                        onClick={() => {
                          if (isSelected) {
                            setSelectedUnallocatedStudentIds(selectedUnallocatedStudentIds.filter(id => id !== s.id));
                          } else {
                            setSelectedUnallocatedStudentIds([...selectedUnallocatedStudentIds, s.id]);
                          }
                        }}
                        className={cn(
                          "p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all cursor-pointer select-none",
                          isSelected
                            ? "bg-amber-50/90 border-amber-400 ring-1 ring-amber-400"
                            : "bg-white border-slate-200 hover:border-amber-300 hover:bg-amber-50/30"
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}} // Handled by parent container click
                            title={`Selecionar aluno ${s.name || ''}`}
                            className="w-4 h-4 text-amber-600 rounded-lg focus:ring-0 cursor-pointer shrink-0"
                          />
                          <div className="w-9 h-9 bg-slate-800 text-white font-black text-xs flex items-center justify-center shrink-0 uppercase border border-slate-700">
                            {s.name ? s.name.substring(0, 2) : 'AL'}
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-tight truncate flex items-center gap-2">
                              <span>{s.name || 'SEM NOME'}</span>
                              <span className="text-[9px] bg-amber-100 text-amber-900 font-extrabold px-1.5 py-0.2 border border-amber-300">
                                SEM TURMA
                              </span>
                            </h4>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-slate-500 font-medium">
                              {s.registration_number && (
                                <span>Matrícula: <strong className="text-slate-700">{formatRegistrationNumber(s.registration_number)}</strong></span>
                              )}
                              {s.cpf && (
                                <span>CPF: <strong className="text-slate-700">{s.cpf}</strong></span>
                              )}
                              {s.birth_date && (
                                <span>Nasc: {formatDateForDisplay(s.birth_date)}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowUnallocatedModal(false);
                              navigate('/students', {
                                state: {
                                  studentId: s.id,
                                  returnTo: {
                                    path: '/classes',
                                    reopenUnallocatedModal: true,
                                    sourceTitle: 'Alunos Sem Turma'
                                  }
                                }
                              });
                            }}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold uppercase tracking-wider transition-colors flex items-center gap-1 cursor-pointer border border-slate-200"
                            title="Ver ficha completa do aluno"
                          >
                            <span>Ficha</span>
                            <ArrowRight size={11} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-900 text-white flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowUnallocatedModal(false);
                  navigate('/students');
                }}
                title="Abrir o cadastro geral de alunos"
                className="text-xs font-bold text-amber-300 hover:text-white uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>Ir para a Página de Alunos</span>
                <ArrowRight size={14} />
              </button>

              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setShowUnallocatedModal(false)}
                  disabled={isAllocatingStudents}
                  title="Cancelar alocação e fechar janela"
                  className={cn("w-full sm:w-auto px-4 py-2.5 rounded-lg text-xs font-extrabold uppercase tracking-wider", SYS_BTN.cancel)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleBatchAllocateStudents}
                  disabled={!targetClassForUnallocated || selectedUnallocatedStudentIds.length === 0 || isAllocatingStudents}
                  title="Matricular todos os alunos selecionados na turma de destino escolhida"
                  className={cn("w-full sm:w-auto px-6 py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2", SYS_BTN.save)}
                >
                  {isAllocatingStudents ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Matriculando Alunos...</span>
                    </>
                  ) : (
                    <>
                      <Plus size={15} />
                      <span>
                        Matricular {selectedUnallocatedStudentIds.length} Aluno(s)
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Restauração em Lote de Alunos Inativos da Turma */}
      {showRestoreStudentsModal && (restoreTargetClass || selectedClass) && (() => {
        const clsForRestore = (restoreTargetClass || selectedClass)!;
        const isClsInactive = normalizeClassStatus(clsForRestore.status) !== 'Ativo';
        const formattedTargetDate = formatDateForDisplay(restoreFilterDate || todayLocalStr);
        const activeTabIds = new Set(
          (restoreDateFilterMode === 'date' ? modalRestorableDateMatches : modalRestorableAll).map(c => c.student.id)
        );
        const effectiveSelectedRestoreIds = selectedRestoreStudentIds.filter(id => activeTabIds.has(id));
        const allFilteredIds = filteredRestoreCandidates.map(c => c.student.id);
        const allVisibleSelected = allFilteredIds.length > 0 && allFilteredIds.every(id => effectiveSelectedRestoreIds.includes(id));

        const closeRestoreModalSafely = () => {
          if (isRestoringStudents) return;
          restoreRequestIdRef.current += 1;
          setIsLoadingRestoreCandidates(false);
          setShowRestoreStudentsModal(false);
        };

        const toggleRestoreStudentSelection = (studentId: string) => {
          setSelectedRestoreStudentIds(prev =>
            prev.includes(studentId)
              ? prev.filter(id => id !== studentId)
              : [...prev, studentId]
          );
        };

        return (
          <div className="fixed inset-0 z-[220] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-3xl flex flex-col max-h-[90vh] overflow-hidden">
              {/* Header */}
              <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-emerald-600/20 border border-emerald-500/30 text-emerald-300 flex items-center justify-center shrink-0">
                    <RotateCcw size={18} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold tracking-tight uppercase truncate">
                      Restaurar Alunos Inativos da Turma
                    </h3>
                    <p className="text-[11px] text-slate-300 truncate">
                      {clsForRestore.name} · Código {clsForRestore.code || '---'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeRestoreModalSafely}
                  disabled={isRestoringStudents}
                  title="Fechar janela de restauração de alunos"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Filter Controls: Date Mode vs All + Date Picker */}
              <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 self-start">
                  <button
                    type="button"
                    disabled={isLoadingRestoreCandidates}
                    onClick={() => {
                      setRestoreDateFilterMode('date');
                      setRestoreAutoFallbackNotice('');
                      const targetD = normalizeYYYYMMDD(restoreFilterDate) || todayLocalStr;
                      const matchedIds = modalRestorableAll
                        .filter(c => c.inactivationDate === targetD)
                        .map(c => c.student.id);
                      setSelectedRestoreStudentIds(matchedIds);
                    }}
                    className={cn(
                      "px-3 py-1.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap tabular-nums disabled:opacity-60",
                      restoreDateFilterMode === 'date'
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                    )}
                  >
                    Por Data ({isLoadingRestoreCandidates ? '...' : modalRestorableDateMatches.length})
                  </button>
                  <button
                    type="button"
                    disabled={isLoadingRestoreCandidates}
                    onClick={() => {
                      setRestoreDateFilterMode('all');
                      setSelectedRestoreStudentIds(modalRestorableAll.map(c => c.student.id));
                    }}
                    className={cn(
                      "px-3 py-1.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap tabular-nums disabled:opacity-60",
                      restoreDateFilterMode === 'all'
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                    )}
                  >
                    Todos os Inativos ({isLoadingRestoreCandidates ? '...' : modalRestorableAll.length})
                  </button>
                </div>

                {restoreDateFilterMode === 'date' && !isLoadingRestoreCandidates && (
                  <div className="flex items-center gap-2">
                    <label htmlFor="restore-inactivation-date" className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                      Inativados em:
                    </label>
                    <input
                      id="restore-inactivation-date"
                      type="date"
                      value={restoreFilterDate}
                      min={DATE_INPUT_MIN}
                      max={DATE_INPUT_MAX}
                      onChange={(e) => {
                        const nextDate = e.target.value;
                        setRestoreFilterDate(nextDate);
                        const norm = normalizeYYYYMMDD(nextDate);
                        if (norm) {
                          const matchedIds = modalRestorableAll
                            .filter(c => c.inactivationDate === norm)
                            .map(c => c.student.id);
                          setSelectedRestoreStudentIds(matchedIds);
                        } else {
                          setSelectedRestoreStudentIds([]);
                        }
                      }}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-emerald-600 tabular-nums"
                    />
                    {restoreFilterDate !== todayLocalStr && (
                      <button
                        type="button"
                        onClick={() => {
                          setRestoreFilterDate(todayLocalStr);
                          const matchedIds = modalRestorableAll
                            .filter(c => c.inactivationDate === todayLocalStr)
                            .map(c => c.student.id);
                          setSelectedRestoreStudentIds(matchedIds);
                        }}
                        className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-[11px] font-bold text-slate-700 cursor-pointer whitespace-nowrap"
                      >
                        Hoje
                      </button>
                    )}
                  </div>
                )}
              </div>

              {!isLoadingRestoreCandidates && restoreAutoFallbackNotice && restoreDateFilterMode === 'all' && (
                <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center gap-2 text-[11px] font-medium text-amber-900 shrink-0">
                  <Info size={14} className="text-amber-700 shrink-0" />
                  <span>{restoreAutoFallbackNotice}</span>
                </div>
              )}

              {/* Search & Batch Selection Bar */}
              <div className="px-6 py-3 bg-white border-b border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
                <div className="relative flex-1 w-full">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Buscar por nome, matrícula ou CPF..."
                    value={restoreSearchTerm}
                    onChange={(e) => setRestoreSearchTerm(e.target.value)}
                    disabled={isLoadingRestoreCandidates}
                    className="w-full pl-9 pr-4 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:bg-white focus:border-emerald-600 transition-colors"
                  />
                </div>

                <div className="flex items-center gap-2.5 w-full sm:w-auto justify-between sm:justify-end shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (allVisibleSelected) {
                        const visibleSet = new Set(allFilteredIds);
                        setSelectedRestoreStudentIds(prev => prev.filter(id => !visibleSet.has(id)));
                      } else {
                        setSelectedRestoreStudentIds(prev => Array.from(new Set([...prev, ...allFilteredIds])));
                      }
                    }}
                    disabled={isLoadingRestoreCandidates || filteredRestoreCandidates.length === 0}
                    className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-[11px] font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {allVisibleSelected ? (
                      <CheckSquare size={14} className="text-emerald-600" />
                    ) : (
                      <Square size={14} className="text-slate-400" />
                    )}
                    <span>{allVisibleSelected ? 'Desmarcar Todos' : 'Selecionar Todos'}</span>
                  </button>

                  <span className="text-[11px] font-semibold text-slate-500 tabular-nums whitespace-nowrap">
                    <strong className="text-emerald-700">{effectiveSelectedRestoreIds.length}</strong> de {filteredRestoreCandidates.length} selecionado(s)
                  </span>
                </div>
              </div>

              {/* Candidate List */}
              <div className="flex-1 overflow-y-auto p-6 space-y-2 min-h-[240px] bg-slate-50/60">
                {isLoadingRestoreCandidates ? (
                  <div className="flex flex-col items-center justify-center py-12 px-6 text-center bg-white border border-slate-200 rounded-lg gap-3">
                    <Loader2 size={28} className="animate-spin text-emerald-600" />
                    <p className="text-xs font-bold text-slate-700">
                      Carregando alunos inativos vinculados à turma...
                    </p>
                  </div>
                ) : filteredRestoreCandidates.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 px-6 text-center bg-white border border-dashed border-slate-200 rounded-lg gap-2.5">
                    <Users size={32} className="text-slate-300" />
                    <p className="text-xs font-bold text-slate-700">
                      {restoreDateFilterMode === 'date'
                        ? `Nenhum aluno desta turma foi inativado em ${formattedTargetDate || 'data selecionada'}.`
                        : 'Nenhum aluno inativo vinculado a esta turma.'}
                    </p>
                    {restoreDateFilterMode === 'date' && modalRestorableAll.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setRestoreDateFilterMode('all');
                          setSelectedRestoreStudentIds(modalRestorableAll.map(c => c.student.id));
                        }}
                        className="mt-1 px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold cursor-pointer transition-colors"
                      >
                        Exibir todos os {modalRestorableAll.length} inativo(s) da turma
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden">
                    {filteredRestoreCandidates.map((candidate, idx) => {
                      const st = candidate.student;
                      const isSelected = effectiveSelectedRestoreIds.includes(st.id);
                      const displayInactDate = candidate.inactivationDate
                        ? formatDateForDisplay(candidate.inactivationDate)
                        : 'Data não registrada';

                      return (
                        <div
                          key={`restore-st-${st.id || idx}`}
                          onClick={() => toggleRestoreStudentSelection(st.id)}
                          className={cn(
                            "px-4 py-3 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors",
                            isSelected ? "bg-emerald-50/70" : "hover:bg-slate-50"
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onClick={(e) => e.stopPropagation()}
                              onChange={() => toggleRestoreStudentSelection(st.id)}
                              title={`Selecionar ${st.name || 'aluno'} para restauração`}
                              className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-0 cursor-pointer shrink-0"
                            />
                            <div className="w-8 h-8 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-bold text-[11px] flex items-center justify-center shrink-0 uppercase">
                              {String(st.name || 'AL').substring(0, 2)}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 uppercase tracking-tight truncate">
                                {st.name || st.full_name || 'Sem Nome'}
                              </p>
                              <p className="text-[11px] text-slate-500 font-medium truncate tabular-nums">
                                Matrícula {formatRegistrationNumber(st.registration_number || st.code, '---')}
                                {' · '}
                                Inativado em {displayInactDate}
                                {!candidate.hasExplicitInactivationDate && candidate.inactivationDate ? ' (última atualização)' : ''}
                                {candidate.linkType === 'history' ? ' · Vínculo histórico' : ''}
                              </p>
                            </div>
                          </div>

                          <span className={cn(
                            "text-[10px] font-bold uppercase tracking-wider shrink-0",
                            isStudentActive(st) ? "text-amber-700" : "text-slate-500"
                          )}>
                            {isStudentActive(st) ? 'Matrícula inativa' : (st.status || 'Inativo')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-6 py-4 bg-white border-t border-slate-200 flex flex-col gap-3 shrink-0">
                {isClsInactive && (
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={reactivateClassOnRestore}
                      onChange={(e) => setReactivateClassOnRestore(e.target.checked)}
                      className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-0 cursor-pointer shrink-0"
                    />
                    <span>
                      Ativar também a turma <strong>{clsForRestore.name}</strong> ({clsForRestore.status} → Ativo) para exibir alunos no Dashboard
                    </span>
                  </label>
                )}

                <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                  <p className="text-[11px] text-slate-500 font-medium">
                    Os alunos marcados voltam para <strong>Ativo</strong> com matrícula reativada nesta turma.
                  </p>

                  <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end shrink-0">
                    <button
                      type="button"
                      onClick={closeRestoreModalSafely}
                      disabled={isRestoringStudents}
                      className={cn("px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap", SYS_BTN.cancel)}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleExecuteRestoreStudents}
                      disabled={isLoadingRestoreCandidates || effectiveSelectedRestoreIds.length === 0 || isRestoringStudents}
                      className={cn("px-5 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap tabular-nums", SYS_BTN.save)}
                    >
                      {isRestoringStudents ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Restaurando...</span>
                        </>
                      ) : (
                        <>
                          <RotateCcw size={14} />
                          <span>Restaurar {effectiveSelectedRestoreIds.length} Aluno(s)</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      </div>

      {/* Printable Class Record */}
      {selectedClass && (
        <div id="printable-class-record" className="hidden print:flex flex-col justify-between text-slate-950 bg-white overflow-hidden font-sans leading-tight relative w-full h-[275mm] min-h-[275mm] max-h-[275mm] mx-auto p-0 box-border printable-single-page">
          {/* TOP SECTION: Header + Control Boxes + Class Data + Curriculum */}
          <div className="flex-1 flex flex-col justify-start pr-1">
            {/* Institutional Header with prominent logo */}
            <div>
              <div className="flex items-center gap-4 mb-2 pb-2 border-b-2 border-slate-900">
                <div className="flex-shrink-0 w-20 h-20 max-h-20 max-w-20 flex items-center justify-center">
                  {inst?.logo_url ? (
                    <img
                      src={inst.logo_url}
                      className="w-full h-full object-contain max-h-20 max-w-20"
                      referrerPolicy="no-referrer"
                      alt="Logo da Instituição"
                    />
                  ) : (
                    <div className="w-full h-full border border-slate-300 border-dashed flex flex-col items-center justify-center text-[7pt] text-slate-400 font-bold uppercase">
                      <span>SEM</span>
                      <span>LOGO</span>
                    </div>
                  )}
                </div>
                <div className="flex-1 flex flex-col justify-center">
                  <p className="text-[8.5pt] font-extrabold tracking-[0.2em] text-slate-600 uppercase leading-none mb-1">
                    {inst?.city_uf ? `DIOCESE DE ${inst.city_uf.split('/')[0].toUpperCase()}` : 'DIOCESE DE GUARULHOS'}
                  </p>
                  <h1 className="text-[14.5pt] font-black uppercase tracking-tight text-slate-950 leading-tight">
                    {inst?.name || 'ESCOLA DIOCESANA DE MINISTÉRIOS'}
                  </h1>
                  <p className="text-[9pt] font-bold text-slate-600 tracking-wider uppercase mt-1">
                    {inst?.subtitle || 'PE. JOSÉ FERNANDO DE BRITO'}
                  </p>
                </div>
              </div>

              <div className="text-center mt-5 mb-5">
                <h2 className="text-[12pt] font-black uppercase tracking-[0.28em] text-slate-900 border-b-2 border-slate-900 pb-1 px-10 inline-block">
                  Ficha da Turma
                </h2>
              </div>
            </div>

            {/* TOP CONTROL BOXES */}
            <div className="grid grid-cols-12 gap-3.5 mt-2 mb-6">
              <div className="col-span-3 border border-slate-800 p-2 flex flex-col h-[3.2cm] justify-between bg-white">
                <p className="text-[8pt] font-black uppercase tracking-wider text-slate-800 border-b border-slate-200 pb-1">
                  Controle
                </p>
                <div className="flex-1 flex flex-col justify-center items-center px-1">
                  <p className="text-[7pt] font-extrabold uppercase tracking-widest text-slate-500 mb-1 text-center">
                    Código da Turma
                  </p>
                  <p className="font-mono font-black text-[13.5pt] tracking-wider text-slate-950 text-center leading-none">
                    {selectedClass.code}
                  </p>
                </div>
              </div>

              <div className="col-span-6 border border-slate-800 p-2 h-[3.2cm] flex flex-col justify-between bg-white">
                <p className="text-[8pt] font-black uppercase tracking-wider text-slate-800 border-b border-slate-200 pb-1">
                  Informações Acadêmicas:
                </p>
                <div className="grid grid-cols-3 gap-2 text-center my-auto py-1">
                  <div className="border border-slate-200 p-1 bg-slate-50/70">
                    <p className="text-[6pt] font-extrabold uppercase text-slate-500">Ano Letivo</p>
                    <p className="text-[9pt] font-black uppercase text-slate-950">{selectedClass.year || selectedClass.start_year || '---'}</p>
                  </div>
                  <div className="border border-slate-200 p-1 bg-slate-50/70">
                    <p className="text-[6pt] font-extrabold uppercase text-slate-500">Semestre</p>
                    <p className="text-[9pt] font-black uppercase text-slate-950">{selectedClass.semester || 'Anual'}</p>
                  </div>
                  <div className="border border-slate-200 p-1 bg-slate-50/70">
                    <p className="text-[6pt] font-extrabold uppercase text-slate-500">Duração</p>
                    <p className="text-[9pt] font-black uppercase text-slate-950">{formatCourseDuration(selectedClassCourseObj) || '---'}</p>
                  </div>
                </div>
                <div className="text-[7.5pt] font-semibold flex items-center justify-between border-t border-slate-200 pt-1 text-slate-800">
                  <span>Sala: <strong className="uppercase font-bold text-slate-950">{selectedClass.room || 'Principal'}</strong></span>
                  <span>Status: <strong className="uppercase font-bold text-slate-950">{selectedClass.status || 'Ativo'}</strong></span>
                </div>
              </div>

              <div className="col-span-3 border border-slate-800 p-2 flex flex-col justify-between items-center bg-white h-[3.2cm]">
                <p className="text-[8pt] font-black uppercase tracking-wider text-slate-800 border-b border-slate-200 pb-1 w-full text-center">
                  Matriculados
                </p>
                <div className="flex-1 flex flex-col justify-center items-center">
                  <p className="text-[20pt] font-black leading-none text-slate-950">
                    {modalStudents.length > 0 ? modalStudents.length : (selectedClassStudentCount !== null ? selectedClassStudentCount : '0')}
                  </p>
                  <p className="text-[7pt] font-extrabold uppercase tracking-wider text-slate-600 mt-1">Alunos Ativos</p>
                </div>
                <div className="text-[6.5pt] font-bold uppercase text-slate-500 text-center border-t border-slate-200 pt-1 w-full">Ano {selectedClass.year || ''}</div>
              </div>
            </div>

            {/* DADOS DA TURMA */}
            <div className="space-y-3.5 mt-2 mb-6 text-[8.5pt]">
              <div className="flex items-baseline gap-2">
                <span className="font-bold uppercase w-[85px] shrink-0 text-[8pt] text-slate-800">Turma:</span>
                <span className="flex-1 border-b border-slate-700 font-black uppercase text-[9pt] text-slate-950 pl-2.5 pb-0.5 text-left leading-normal min-h-[1.3em]">
                  {selectedClass.name || '\u00A0'}
                </span>
              </div>

              <div className="flex gap-4 items-baseline">
                <div className="flex-[3] flex items-baseline gap-2">
                  <span className="font-bold uppercase w-[85px] shrink-0 text-[8pt] text-slate-800">Curso Base:</span>
                  <span className="flex-1 border-b border-slate-700 font-bold uppercase text-[8.5pt] text-slate-950 pl-2.5 pb-0.5 text-left leading-normal min-h-[1.3em]">
                    {selectedClass.course || 'Teologia e Ministérios'}
                  </span>
                </div>
                <div className="flex-[2] flex items-baseline gap-2">
                  <span className="font-bold uppercase shrink-0 text-[8pt] text-slate-800">Início em:</span>
                  <span className="flex-1 border-b border-slate-700 font-bold text-[8.5pt] text-slate-950 pl-2.5 pb-0.5 text-left leading-normal min-h-[1.3em]">
                    {selectedClass.start_date ? formatDateForDisplay(selectedClass.start_date) : '\u00A0'}
                  </span>
                </div>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="font-bold uppercase w-[85px] shrink-0 text-[8pt] text-slate-800">Dias de Aula:</span>
                <span className="flex-1 border-b border-slate-700 font-bold uppercase text-[8.5pt] text-slate-950 pl-2.5 pb-0.5 text-left leading-normal min-h-[1.3em]">
                  {(selectedClass.days_of_week || []).join(', ') || 'Não especificado'}
                </span>
              </div>
            </div>

            {/* MATRIZ CURRICULAR */}
            <div className="mt-6 mb-6 p-3.5 bg-slate-50/80 border border-slate-300 rounded-md space-y-2">
              <h4 className="text-[8pt] font-black uppercase text-center border-b border-slate-200 pb-1.5 tracking-wider text-slate-900">
                Matriz Curricular Vinculada
              </h4>
              {(() => {
                const classSubs = (selectedClass.subject_ids || [])
                  .map(sid => subjects.find(s => s.id === sid))
                  .filter(Boolean) as Subject[];
                const printSem1 = classSubs.filter(s => (s.semester || '').includes('1'));
                const printSem2 = classSubs.filter(s => (s.semester || '').includes('2'));
                const printOther = classSubs.filter(s => !(s.semester || '').includes('1') && !(s.semester || '').includes('2'));

                if (classSubs.length === 0) {
                  return <p className="text-[7.5pt] text-slate-400 italic text-center py-2">Nenhuma disciplina vinculada a esta turma.</p>;
                }

                return (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-3 text-[8pt]">
                      {/* 1º Semestre */}
                      <div className="border border-slate-200 p-2.5 bg-white">
                        <p className="font-bold uppercase text-blue-900 border-b border-slate-200 pb-1 mb-1 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-blue-600 inline-block"></span>
                          1º Semestre
                        </p>
                        {printSem1.length > 0 ? (
                          <ul className="list-disc list-inside space-y-0.5 font-bold uppercase text-slate-900 text-[7.5pt]">
                            {printSem1.map((s, idx) => (
                              <li key={`psem1-${s.id || idx}-${idx}`}>{s.code ? `[${s.code}] ` : ''}{s.name}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-[7pt] text-slate-400 italic">Nenhuma disciplina vinculada.</p>
                        )}
                      </div>

                      {/* 2º Semestre */}
                      <div className="border border-slate-200 p-2.5 bg-white">
                        <p className="font-bold uppercase text-emerald-900 border-b border-slate-200 pb-1 mb-1 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block"></span>
                          2º Semestre
                        </p>
                        {printSem2.length > 0 ? (
                          <ul className="list-disc list-inside space-y-0.5 font-bold uppercase text-slate-900 text-[7.5pt]">
                            {printSem2.map((s, idx) => (
                              <li key={`psem2-${s.id || idx}-${idx}`}>{s.code ? `[${s.code}] ` : ''}{s.name}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-[7pt] text-slate-400 italic">Nenhuma disciplina vinculada.</p>
                        )}
                      </div>
                    </div>

                    {printOther.length > 0 && (
                      <div className="border border-slate-200 p-1.5 bg-white text-[7.5pt]">
                        <span className="font-bold uppercase text-slate-700 mr-1.5">Outras Disciplinas:</span>
                        <span className="font-medium uppercase text-slate-900">
                          {printOther.map(s => s.name).join(', ')}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* OBSERVAÇÕES */}
            <div className="mt-6 mb-6">
              <span className="text-[8pt] font-black uppercase text-slate-800">Observações da Turma:</span>
              <div className="text-[8pt] border border-slate-300 p-2.5 min-h-[60px] leading-relaxed whitespace-pre-wrap mt-1 bg-slate-50/40">
                {(() => {
                  const rawObs = selectedClass.observations || '';
                  const cleaned = rawObs
                    .replace(/\[METADATA:[\s\S]*?\]/gi, '')
                    .replace(/\{[\s\S]*?\}/g, '')
                    .replace(/is_special\s*:\s*(true|false)/gi, '')
                    .replace(/["']?is_special["']?\s*:\s*(true|false)/gi, '')
                    .replace(/is_special/gi, '')
                    .replace(/["'{}\[\]]/g, '')
                    .replace(/,+/g, '')
                    .replace(/\n\s*\n/g, '\n')
                    .trim();
                  return cleaned || 'Sem observações adicionais.';
                })()}
              </div>
            </div>
          </div>

          {/* BOTTOM SECTION: PINNED FOOTER */}
          <div className="mt-auto pt-2 shrink-0 pr-1">
            {/* DATE AND SIGNATURE */}
            <div className="mt-auto mb-6">
              <div className="flex justify-between items-end px-3 gap-8">
                <div className="flex flex-col pb-0.5">
                  <p className="text-[8.5pt] font-bold text-slate-900">
                    {inst?.city_uf ? inst.city_uf.split('/')[0] : 'Guarulhos'}, <span>
                      {new Date().toLocaleDateString('pt-BR')}
                    </span>
                  </p>
                </div>
                <div className="flex flex-col items-center">
                  <div className="w-[75mm] border-t-2 border-slate-900 mb-1.5"></div>
                  <p className="text-[7.5pt] font-black uppercase tracking-[0.2em] text-slate-900">
                    Coordenação Pedagógica / Direção
                  </p>
                </div>
              </div>
            </div>

            {/* RODAPÉ INSTITUCIONAL */}
            <div className="border-t-2 border-slate-900 pt-1.5 pb-0 flex justify-between items-start text-slate-900 uppercase tracking-tight text-[7pt]">
              <div className="flex-1 space-y-0.5">
                <p className="leading-snug font-bold">
                  {inst?.address}
                </p>
                {(inst?.cep || inst?.city_uf) && (
                  <p className="leading-snug text-[7pt] font-bold">
                    {inst?.cep ? `CEP: ${inst.cep}` : ''} {inst?.city_uf ? ` - ${inst.city_uf}` : ''}
                  </p>
                )}
                {inst?.phone && (
                  <p className="leading-snug font-bold text-[7pt] pt-0.5 inline-flex items-center gap-1">
                    <span className="normal-case">Telefone: {inst.phone}</span>
                    {isInstitutionPhoneWhatsapp(inst) && <FooterWhatsAppIcon className="w-[10px] h-[10px]" />}
                  </p>
                )}
              </div>
              <div className="text-right max-w-[380px] leading-tight text-slate-900 font-bold text-[7pt] space-y-0.5 pr-1">
                {inst?.secretary && (
                  <>
                    <p className="whitespace-pre-line uppercase underline underline-offset-2 mb-0.5">Atendimento Secretaria:</p>
                    <p className="whitespace-pre-line lowercase font-bold text-[7pt]">{inst.secretary}</p>
                  </>
                )}
                {inst?.email && (
                  <p className="lowercase font-bold text-[7pt] pt-0.5">
                    {inst.email.toLowerCase()}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {notification && (
        <div className={cn(
          "print:hidden fixed top-8 left-1/2 -translate-x-1/2 z-[10000] px-8 py-4 rounded-lg shadow-2xl animate-in fade-in slide-in-from-top-12 duration-500 flex items-center gap-4 border",
          notification.type === 'success' ? "bg-emerald-600 text-white border-emerald-500" : "bg-red-600 text-white border-red-500"
        )}>
          <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
            {notification.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          </div>
          <p className="text-xs font-bold uppercase tracking-[0.1em]">{notification.message}</p>
        </div>
      )}
    </>
  );
}
