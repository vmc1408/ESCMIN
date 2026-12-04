import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { 
  User, 
  Search, 
  Printer, 
  Plus, 
  Trash2, 
  BookOpen, 
  GraduationCap, 
  Phone, 
  Mail, 
  MapPin, 
  CheckCircle2, 
  AlertCircle, 
  ShieldAlert,
  Loader2,
  Calendar,
  Layers,
  Award
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn, formatDateForDisplay, DATE_INPUT_MIN, DATE_INPUT_MAX, isValidDateString, sanitizeDateInput, formatCurrency, detectCourseFromClass, formatRegistrationNumber, normalizeClass, normalizeSubject, getClassSubjects, matchesStudentSearch, calculateStudentSearchRank, matchesSearchText, calculateAge, isInstitutionPhoneWhatsapp } from '../lib/utils';
import { SYS_BTN } from '../lib/buttonStyles';
import { FooterWhatsAppIcon } from '../components/print/StandardPrintLayout';
import { PageHeader } from '../components/PageHeader';
import { fetchAll, saveData, deleteData, fetchQuery } from '../lib/database';
import { getClassSchoolDays, getScheduledDaysByMonth, getSubjectTotalClassDays, calculateAttendanceMetrics, resolveAcademicSettingsForUnit } from '../lib/academicUtils';
import { Student, Class, Subject, Assessment, Grade, Certificate, FinancialSettings } from '../types';
import { useUnits } from '../contexts/UnitContext';
import { isItemInUnit, getItemUnitId } from '../lib/unitService';
import { UnitConflictBanner } from '../components/UnitConflictBanner';
import { financialService } from '../services/financialService';
import { financialConfigService } from '../services/financialConfigService';
import { getStudentContributionPlan, formatContributionMonth, isPeriodOverdue } from '../lib/contributionRules';

const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const formatLongDate = (dateString: string) => {
  if (!dateString) return '';
  const dateStr = dateString.split('T')[0];
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const year = parts[0];
    const monthIndex = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    const months = [
      'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
    ];
    return `${day < 10 ? '0' + day : day} de ${months[monthIndex]} de ${year}`;
  }
  
  try {
    const date = new Date(dateString);
    return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  } catch (e) {
    return dateString;
  }
};

const getCertificateBorderClassName = (type: string) => {
  if (type === 'participação') {
    return "border-[5px] border-black p-8 flex-[1_1_0%] flex flex-col justify-between h-full box-border relative";
  }
  if (type === 'honra') {
    return "border-[8px] border-black p-8 flex-[1_1_0%] flex flex-col justify-between h-full box-border relative";
  }
  return "border-[6px] border-double border-black p-8 flex-[1_1_0%] flex flex-col justify-between h-full box-border relative";
};

const renderCertificateDecorations = (type: string) => {
  if (type === 'participação') {
    return (
      <>
        <div className="absolute inset-1.5 border border-black/50 pointer-events-none" />
        <div className="absolute inset-3 border border-black/20 pointer-events-none" />
        <div className="absolute top-4 left-4 w-8 h-8 border-t-[2px] border-l-[2px] border-black pointer-events-none" />
        <div className="absolute top-4 right-4 w-8 h-8 border-t-[2px] border-r-[2px] border-black pointer-events-none" />
        <div className="absolute bottom-4 left-4 w-8 h-8 border-b-[2px] border-l-[2px] border-black pointer-events-none" />
        <div className="absolute bottom-4 right-4 w-8 h-8 border-b-[2px] border-r-[2px] border-black pointer-events-none" />
        <div className="absolute top-5 left-5 w-3 h-3 border-t border-l border-black/60 pointer-events-none" />
        <div className="absolute top-5 right-5 w-3 h-3 border-t border-r border-black/60 pointer-events-none" />
        <div className="absolute bottom-5 left-5 w-3 h-3 border-b border-l border-black/60 pointer-events-none" />
        <div className="absolute bottom-5 right-5 w-3 h-3 border-b border-r border-black/60 pointer-events-none" />
      </>
    );
  }
  if (type === 'honra') {
    return (
      <>
        <div className="absolute inset-1 border-[2px] border-white pointer-events-none" />
        <div className="absolute inset-1.5 border border-black pointer-events-none" />
        <div className="absolute inset-3.5 border border-black/30 pointer-events-none" />
        <div className="absolute top-4 left-4 w-2.5 h-2.5 bg-black pointer-events-none rotate-45" />
        <div className="absolute top-4 right-4 w-2.5 h-2.5 bg-black pointer-events-none rotate-45" />
        <div className="absolute bottom-4 left-4 w-2.5 h-2.5 bg-black pointer-events-none rotate-45" />
        <div className="absolute bottom-4 right-4 w-2.5 h-2.5 bg-black pointer-events-none rotate-45" />
      </>
    );
  }
  return (
    <>
      <div className="absolute inset-1 border border-black/30 pointer-events-none" />
      <div className="absolute inset-2.5 border border-black/10 pointer-events-none" />
      <div className="absolute top-3 left-3 w-5 h-[1px] bg-black/80 pointer-events-none" />
      <div className="absolute top-3 left-3 w-[1px] h-5 bg-black/80 pointer-events-none" />
      <div className="absolute top-3 right-3 w-5 h-[1px] bg-black/80 pointer-events-none" />
      <div className="absolute top-3 right-3 w-[1px] h-5 bg-black/80 pointer-events-none" />
      <div className="absolute bottom-3 left-3 w-5 h-[1px] bg-black/80 pointer-events-none" />
      <div className="absolute bottom-3 left-3 w-[1px] h-5 bg-black/80 pointer-events-none" />
      <div className="absolute bottom-3 right-3 w-5 h-[1px] bg-black/80 pointer-events-none" />
      <div className="absolute bottom-3 right-3 w-[1px] h-5 bg-black/80 pointer-events-none" />
    </>
  );
};

const renderCertificateInnerContent = (
  type: string,
  studentName: string,
  courseName: string,
  issuanceDate: string,
  institution: any
) => {
  const institutionName = institution?.name || 'Escola de Ministérios';
  const institutionLocation = institution?.city_uf || 'Guarulhos/SP';

  if (type === 'participação') {
    return (
      <>
        <div className="my-[1mm] space-y-[4mm] flex-1 flex flex-col justify-center text-center">
          <div className="flex items-center justify-center gap-6">
             <div className="h-[2px] w-14 bg-amber-400" />
             <h1 className="text-3xl font-extrabold italic text-black tracking-[0.16em] uppercase font-serif">
                CERTIFICADO DE PARTICIPAÇÃO
             </h1>
             <div className="h-[2px] w-14 bg-amber-400" />
          </div>

          <p className="text-base max-w-4xl mx-auto leading-relaxed font-sans text-slate-800 px-6 text-center">
             A <strong className="text-black font-extrabold">{institutionName}</strong> certifica que:
          </p>

          <div className="py-1.5 w-full flex justify-center">
             <h2 className="text-3xl font-extrabold uppercase tracking-widest text-[#00174b] font-serif inline-block px-12 bg-amber-50/10 text-center">
                {studentName}
             </h2>
          </div>

          <p className="text-base max-w-4xl mx-auto leading-relaxed font-sans text-slate-800 px-6 text-center">
             concluiu, com dedicação e aproveitamento satisfatório, o Curso de <strong className="text-black font-extrabold">{courseName}</strong>, cumprindo integralmente os requisitos acadêmicos estabelecidos.
          </p>

          <p className="text-sm max-w-4xl mx-auto leading-relaxed font-sans text-slate-700 px-6 text-center">
             Em reconhecimento ao empenho demonstrado na busca do conhecimento teológico e na formação cristã, conferimos o presente certificado para que conste e produza seus legítimos efeitos.
          </p>

          <p className="text-xs text-slate-900 font-bold uppercase tracking-[0.22em] mt-3 font-sans max-w-md mx-auto border-t border-slate-100 pt-2 text-center">
             {institutionLocation}, {formatLongDate(issuanceDate)}
          </p>
        </div>

        <div className="flex items-end justify-between px-12 mb-1.5 font-sans mt-3 w-full">
           <div className="flex flex-col items-center gap-1.5">
              <div className="w-48 border-b border-black/80" />
              <p className="text-xs font-bold text-slate-700 uppercase tracking-wider text-center">Diretor Geral Acadêmico</p>
           </div>
           <div className="flex flex-col items-center gap-1.5">
              <div className="w-48 border-b border-black/80" />
              <p className="text-xs font-bold text-slate-700 uppercase tracking-wider text-center">Secretário Acadêmico</p>
           </div>
           <div className="flex flex-col items-center gap-1.5">
              <div className="w-48 border-b border-black/80" />
              <p className="text-xs font-bold text-slate-700 uppercase tracking-wider text-center">Bispo Diocesano</p>
           </div>
        </div>
      </>
    );
  }

  if (type === 'honra') {
    return (
      <>
        <div className="my-[1mm] space-y-[4mm] flex-1 flex flex-col justify-center text-center">
          <div className="flex items-center justify-center gap-6">
             <div className="h-[2px] w-14 bg-amber-400" />
             <h1 className="text-3xl font-extrabold italic text-black tracking-[0.25em] uppercase font-serif">
                DIPLOMA
             </h1>
             <div className="h-[2px] w-14 bg-amber-400" />
          </div>

          <p className="text-base max-w-4xl mx-auto leading-relaxed font-sans text-slate-800 px-6 text-center">
             A <strong className="text-black font-extrabold">{institutionName}</strong>, no uso de suas atribuições e de acordo com a legislação e regulamentos vigentes, confere o presente diploma a:
          </p>

          <div className="py-1.5 w-full flex justify-center">
             <h2 className="text-3xl font-extrabold uppercase tracking-widest text-[#00174b] font-serif inline-block px-12 bg-amber-50/10 text-center">
                {studentName}
             </h2>
          </div>

          <p className="text-base max-w-4xl mx-auto leading-relaxed font-sans text-slate-800 px-6 text-center">
             por haver concluído com aproveitamento o curso de:
          </p>

          <div className="py-1 w-full flex justify-center">
             <h3 className="text-2xl font-extrabold uppercase tracking-wide text-[#00174b] font-sans text-center">
                {courseName}
             </h3>
          </div>

          <p className="text-base max-w-4xl mx-auto leading-relaxed font-sans text-slate-800 px-6 text-center">
             cumprindo todas as exigências acadêmicas previstas, fazendo jus ao presente Diploma de Conclusão de Curso.
          </p>

          <p className="text-sm max-w-4xl mx-auto leading-relaxed font-sans text-slate-600 px-6 text-center italic">
             Por ser expressão da verdade, expede-se o presente diploma para que produza seus efeitos legais e acadêmicos.
          </p>

          <p className="text-xs text-slate-900 font-bold uppercase tracking-[0.22em] mt-3 font-sans max-w-md mx-auto border-t border-slate-100 pt-2 text-center">
             {institutionLocation}, {formatLongDate(issuanceDate)}
          </p>
        </div>

        <div className="flex items-end justify-between px-12 mb-1.5 font-sans mt-3 w-full">
           <div className="flex flex-col items-center gap-1.5">
              <div className="w-48 border-b border-black/80" />
              <p className="text-xs font-bold text-slate-700 uppercase tracking-wider text-center">Diretor(a) / Reitor(a)</p>
           </div>
           <div className="flex flex-col items-center gap-1.5">
              <div className="w-48 border-b border-black/80" />
              <p className="text-xs font-bold text-slate-700 uppercase tracking-wider text-center">Secretário(a) Acadêmico(a)</p>
           </div>
           <div className="flex flex-col items-center gap-1.5">
              <div className="w-48 border-b border-black/80" />
              <p className="text-xs font-bold text-slate-700 uppercase tracking-wider text-center">Bispo Diocesano</p>
           </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="my-[1mm] space-y-[4mm] flex-1 flex flex-col justify-center text-center">
        <div className="flex items-center justify-center gap-6">
           <div className="h-[2px] w-14 bg-amber-400" />
           <h1 className="text-3xl font-extrabold italic text-black tracking-[0.2em] uppercase font-serif">
              CERTIFICADO DE CONCLUSÃO
           </h1>
           <div className="h-[2px] w-14 bg-amber-400" />
        </div>

        <p className="text-base max-w-4xl mx-auto leading-relaxed font-sans text-slate-800 px-6 text-center">
           A <strong className="text-black font-extrabold">{institutionName}</strong> certifica que o(a) estudante:
        </p>

        <div className="py-1.5 w-full flex justify-center">
           <h2 className="text-3xl font-extrabold uppercase tracking-widest text-[#00174b] font-serif inline-block px-12 bg-amber-50/10 text-center">
              {studentName}
           </h2>
        </div>

        <p className="text-base max-w-4xl mx-auto leading-relaxed font-sans text-slate-800 px-6 text-center">
           concluiu com êxito o Curso de <strong className="text-black font-extrabold">{courseName}</strong>, tendo cumprido satisfatoriamente todas as exigências acadêmicas e formativas previstas no programa de estudos.
        </p>

        <p className="text-sm max-w-4xl mx-auto leading-relaxed font-sans text-slate-700 px-6 text-center">
           Conferimos o presente Certificado de Conclusão para que produza os efeitos educacionais e institucionais cabíveis.
        </p>

        <p className="text-xs text-slate-900 font-bold uppercase tracking-[0.22em] mt-3 font-sans max-w-md mx-auto border-t border-slate-100 pt-2 text-center">
           {institutionLocation}, {formatLongDate(issuanceDate)}
        </p>
      </div>

      <div className="flex items-end justify-between px-12 mb-1.5 font-sans mt-3 w-full">
         <div className="flex flex-col items-center gap-1.5">
            <div className="w-48 border-b border-black/80" />
            <p className="text-xs font-bold text-slate-700 uppercase tracking-wider text-center">Diretor Acadêmico</p>
         </div>
         <div className="flex flex-col items-center gap-1.5">
            <div className="w-48 border-b border-black/80" />
            <p className="text-xs font-bold text-slate-700 uppercase tracking-wider text-center">Secretário Acadêmico</p>
         </div>
         <div className="flex flex-col items-center gap-1.5">
            <div className="w-48 border-b border-black/80" />
            <p className="text-xs font-bold text-slate-700 uppercase tracking-wider text-center">Bispo Diocesano</p>
         </div>
      </div>
    </>
  );
};

export function StudentFicha() {
  const location = useLocation();
  const { selectedUnitId, selectedUnit, activeUnits, getUnitName } = useUnits();
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [dbGrades, setDbGrades] = useState<Grade[]>([]);
  const [attendanceData, setAttendanceData] = useState<any[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [institution, setInstitution] = useState<any>(null);
  
  const [loading, setLoading] = useState(true);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [studentContributions, setStudentContributions] = useState<any[]>([]);
  const [academicSettingsList, setAcademicSettingsList] = useState<any[]>([]);
  const [financialSettings, setFinancialSettings] = useState<FinancialSettings | null>(null);

  useEffect(() => {
    financialConfigService.getSettings().then(setFinancialSettings).catch(() => {});
    const handleSettingsUpdated = (e: any) => {
      if (e.detail) {
        setFinancialSettings(e.detail);
      } else {
        financialConfigService.getSettings().then(setFinancialSettings).catch(() => {});
      }
    };
    window.addEventListener('financial_settings_updated', handleSettingsUpdated);
    return () => window.removeEventListener('financial_settings_updated', handleSettingsUpdated);
  }, []);

  // Fetch student contributions (all years) for alerts on change of selected student
  useEffect(() => {
    if (selectedStudentId) {
      fetchQuery('contributions', [
        { field: 'student_id', operator: '==', value: selectedStudentId }
      ])
      .then(data => {
        setStudentContributions(data || []);
      })
      .catch(err => {
        console.error("Error fetching contributions for ficha alert:", err);
      });
    } else {
      setStudentContributions([]);
    }
  }, [selectedStudentId]);
  
  // Academic Configs
  const [academicParams, setAcademicParams] = useState({
    approval_grade: 7.0,
    recovery_grade: 5.0,
    failure_grade: 4.9,
    absence_limit_percentage: 25
  });
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);
  const [academicSettings, setAcademicSettings] = useState<any>(null);

  // Certificate Issuance Modal State
  const [isIssuing, setIsIssuing] = useState(false);
  const [isSavingCert, setIsSavingCert] = useState(false);
  const [viewingCertificate, setViewingCertificate] = useState<Certificate | null>(null);
  const [certFormData, setCertFormData] = useState({
    type: 'conclusão' as Certificate['type'],
    issuance_date: new Date().toISOString().split('T')[0],
    course: ''
  });

  const [certScale, setCertScale] = useState(1);
  const certWrapperRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!viewingCertificate) return;
    const handleResize = () => {
      if (certWrapperRef.current) {
        const width = certWrapperRef.current.getBoundingClientRect().width;
        setCertScale(width / 990);
      }
    };
    handleResize();
    const observer = new ResizeObserver(() => {
      handleResize();
    });
    if (certWrapperRef.current) {
      observer.observe(certWrapperRef.current);
    }
    const timer = setTimeout(handleResize, 100);

    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [viewingCertificate]);

  const [notification, setNotification] = useState<{ type: 'success' | 'error', message: string } | null>(null);

  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(
      () => setNotification(null),
      notification.type === 'error' ? 5000 : 3500
    );
    return () => clearTimeout(timer);
  }, [notification]);

  const showToast = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
  };

  const fetchAcademicSettings = useCallback(async () => {
    let settingsList: any[] = [];
    try {
      const dbSettings = await fetchAll('academic_settings');
      if (dbSettings && dbSettings.length > 0) {
        settingsList = [...dbSettings];
      }
    } catch (err) {
      console.warn("Could not fetch academic_settings from db:", err);
    }

    try {
      // General settings
      const currentStored = localStorage.getItem('academic_settings_current');
      if (currentStored) {
        const parsed = JSON.parse(currentStored);
        if (!settingsList.some(s => s.id === 'current')) {
          settingsList.push({ id: 'current', ...parsed });
        } else {
          settingsList = settingsList.map(s => s.id === 'current' ? { ...parsed, ...s } : s);
        }
      }
      
      // Class-specific settings from localStorage
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('academic_settings_') && key !== 'academic_settings_current') {
          const classId = key.replace('academic_settings_', '');
          const val = localStorage.getItem(key);
          if (val) {
            const parsedClassSettings = JSON.parse(val);
            if (!settingsList.some(s => s.id === classId)) {
              settingsList.push({ id: classId, ...parsedClassSettings });
            } else {
              settingsList = settingsList.map(s => s.id === classId ? { ...parsedClassSettings, ...s } : s);
            }
          }
        }
      }
    } catch (err) {
      console.warn("Could not read academic_settings from localStorage:", err);
    }

    setAcademicSettingsList(settingsList);
    return settingsList.find(s => s.id === 'current') || (settingsList.length > 0 ? settingsList[0] : null);
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [studs, clss, subs, assms, grds, atts, certs, instSettings, academicParamsData, acadSettings, enrollmentsData, calendarData] = await Promise.all([
        fetchAll('students', '*', 'name'),
        fetchAll('classes', '*', 'name'),
        fetchAll('subjects', '*', 'name'),
        fetchAll('assessments'),
        fetchAll('grades'),
        fetchAll('attendances'),
        fetchAll('certificates', '*', 'created_at', true),
        financialService.getInstitutionSettings(),
        fetchAll('academic_parameters', '*', ''),
        fetchAcademicSettings(),
        fetchAll('enrollments').catch(() => []),
        fetchQuery('calendar_events', [{ field: 'type', operator: '==', value: 'class_day' }]).catch(() => [])
      ]);

      const validClassIds = new Set((clss || []).map((c: any) => c.id));
      const normalizedStudents = (studs || []).map((s: Student) => {
        const hasValidDirectClass = s.class_id && validClassIds.has(s.class_id);
        if (!hasValidDirectClass) {
          const activeEnr = (enrollmentsData || []).find((e: any) => 
            e.student_id === s.id && 
            (e.status || 'Ativo') === 'Ativo' && 
            e.class_id && 
            validClassIds.has(e.class_id)
          ) || (enrollmentsData || []).find((e: any) =>
            e.student_id === s.id &&
            e.class_id &&
            validClassIds.has(e.class_id)
          );
          return {
            ...s,
            class_id: activeEnr ? activeEnr.class_id : ''
          };
        }
        return s;
      });

      setStudents(normalizedStudents);
      const normalizedSubjects = (subs || []).map((s: Subject) => normalizeSubject(s));
      const normalizedClasses = (clss || []).map((cls: Class) => normalizeClass(cls, normalizedSubjects));

      setClasses(normalizedClasses);
      setSubjects(normalizedSubjects);
      setAssessments(assms || []);
      setDbGrades(grds || []);
      setAttendanceData(atts || []);
      setCertificates(certs || []);
      setEnrollments(enrollmentsData || []);
      setCalendarEvents(calendarData || []);
      setAcademicSettings(acadSettings || null);

      if (academicParamsData && academicParamsData.length > 0) {
        setAcademicParams(academicParamsData[0] as any);
      } else if (instSettings) {
        setAcademicParams({
          approval_grade: instSettings.approval_grade || 7.0,
          absence_limit_percentage: instSettings.absence_limit_percentage || 25,
          recovery_grade: 5.0,
          failure_grade: 4.9
        } as any);
      }
      if (instSettings) {
        setInstitution(instSettings);
      }
    } catch (e: any) {
      console.error("Error loading data in StudentFicha:", e);
      showToast('error', 'Erro ao carregar dados do aluno');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Class mapping for fast lookup of student turma
  const classMap = useMemo(() => {
    const map = new Map<string, Class>();
    classes.forEach(c => map.set(c.id, c));
    return map;
  }, [classes]);

  // Scoped students to active unit
  const scopedStudents = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return students;
    return students.filter(s => {
      const studentClass = classes.find(c => c.id === s.class_id);
      const studentUnit = getItemUnitId(s) || (studentClass ? getItemUnitId(studentClass) : 'matriz');
      return isItemInUnit(studentUnit, selectedUnitId, activeUnits);
    });
  }, [students, classes, selectedUnitId, activeUnits]);

  // Compute unpaid months alert using exact [enrollment_date .. inactivation_date] windows
  const unpaidMonthsAlert = useMemo(() => {
    const student = scopedStudents.find(s => s.id === selectedStudentId);
    if (!student) return null;

    const currentYear = new Date().getFullYear();

    const studentClass = classes.find(c => 
      c.id === student.class_id ||
      ((student as any).enrollments && (student as any).enrollments.some((e: any) => e.class_id === c.id)) ||
      ((student as any).course && c.course && c.course.trim().toLowerCase() === (student as any).course.trim().toLowerCase()) ||
      ((student as any).course && c.name && c.name.toLowerCase().includes((student as any).course.toLowerCase()))
    );

    const classSettings = academicSettingsList.find(s => s.id === student.class_id || s.id === `academic_settings_${student.class_id}`);
    const studentUnit = getItemUnitId(student) || (studentClass ? getItemUnitId(studentClass) : 'matriz');
    const { settings: unitSettings } = resolveAcademicSettingsForUnit(studentUnit, academicSettingsList);
    const activeSettings = classSettings || unitSettings;

    const yearsToCheck = new Set<number>([currentYear]);
    const stEnrs = enrollments.filter((e: any) => String(e.student_id) === String(student.id));
    stEnrs.forEach((e: any) => {
      if (e.inactivation_date) {
        const y = parseInt(String(e.inactivation_date).slice(0, 4), 10);
        if (y >= 2000 && y <= currentYear) yearsToCheck.add(y);
      }
      if (e.enrollment_date && e.inactivation_date) {
        const y = parseInt(String(e.enrollment_date).slice(0, 4), 10);
        if (y >= 2000 && y <= currentYear) yearsToCheck.add(y);
      }
    });
    if ((student as any).inactivation_date) {
      const y = parseInt(String((student as any).inactivation_date).slice(0, 4), 10);
      if (y >= 2000 && y <= currentYear) yearsToCheck.add(y);
    }

    const sortedYears = Array.from(yearsToCheck).sort((a, b) => b - a);
    const pendingLabels: string[] = [];
    const currentYearUnpaidMonths: number[] = [];
    let totalEstimated = 0;
    let baseFee = 0;

    for (const yr of sortedYears) {
      const yrContribs = studentContributions.filter(c => Number(c.reference_year) === yr);
      const paidMonths = yrContribs.map(c => Number(c.reference_month));
      const plan = getStudentContributionPlan(student, studentClass, yr, paidMonths, activeSettings, {
        enrollments,
        classes
      });

      const unpaidMonths = plan.expectedPeriods.filter(m => {
        if (paidMonths.includes(m)) return false;
        return isPeriodOverdue(m, yr, plan.meetingsStartMonth);
      });

      if (unpaidMonths.length > 0) {
        unpaidMonths.forEach(m => {
          const monthFee = financialConfigService.resolveFee({
            year: yr,
            month: m,
            classId: student.class_id || studentClass?.id,
            className: studentClass?.name,
            studentClass,
            student,
            subjectId: (student as any).subject_id || (student as any).enrollments?.[0]?.subject_id || studentClass?.subject_id,
            courseName: studentClass?.course || (student as any).course || (studentClass ? detectCourseFromClass(studentClass) : ''),
            period: (student as any).period || studentClass?.period
          }, financialSettings);
          if (!baseFee) baseFee = monthFee;
          totalEstimated += monthFee;
          if (yr === currentYear) currentYearUnpaidMonths.push(m);
          pendingLabels.push(sortedYears.length > 1 && yr !== currentYear
            ? `${formatContributionMonth(m)}/${yr}`
            : formatContributionMonth(m));
        });
      }
    }

    if (pendingLabels.length > 0) {
      return {
        months: currentYearUnpaidMonths,
        labels: pendingLabels,
        count: pendingLabels.length,
        studentFee: baseFee,
        totalEstimated
      };
    }

    return null;
  }, [selectedStudentId, studentContributions, scopedStudents, classes, academicSettingsList, enrollments, financialSettings]);

  // Handle auto-selection when coming from other screens (bloqueia aluno de outro polo)
  useEffect(() => {
    const passedStudentId = location.state?.studentId;
    if (passedStudentId && students.length > 0) {
      const targetStudent = scopedStudents.find(s => s.id === passedStudentId);
      if (targetStudent) {
        setSearchTerm(targetStudent.name || '');
        setSelectedStudentId(targetStudent.id);
      } else if (students.some(s => s.id === passedStudentId)) {
        setNotification({ type: 'error', message: 'Acesso restrito: este aluno pertence a outro polo/unidade.' });
      }
      try {
        window.history.replaceState({}, document.title);
      } catch (e) {
        console.warn("Could not clear router state", e);
      }
    }
  }, [location.state, students, scopedStudents]);

  // Sidebar list of students: searches across active unit students
  const filteredStudentsList = useMemo(() => {
    const term = searchTerm.trim();
    if (!term) return [];
    
    const filtered = scopedStudents.filter(s => {
      if (matchesStudentSearch(s, term)) return true;

      const clsName = s.class_id ? (classMap.get(s.class_id)?.name || '') : '';
      if (clsName && matchesSearchText(clsName, term)) return true;

      const status = s.status || 'Ativo';
      if (matchesSearchText(status, term)) return true;

      return false;
    });

    // Sort to bring most relevant search correspondence first
    return [...filtered].sort((a, b) => {
      const scoreA = calculateStudentSearchRank(a, term);
      const scoreB = calculateStudentSearchRank(b, term);

      if (scoreA !== scoreB) {
        return scoreA - scoreB;
      }

      // If scores are equal, sort alphabetically by name
      return (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' });
    });
  }, [scopedStudents, searchTerm, classMap]);



  useEffect(() => {
    if (selectedStudentId && students.length > 0 && !scopedStudents.some(s => s.id === selectedStudentId)) {
      setSelectedStudentId('');
      setSearchTerm('');
    }
  }, [selectedStudentId, students.length, scopedStudents]);

  const activeStudent = useMemo(() => {
    return scopedStudents.find(s => s.id === selectedStudentId);
  }, [scopedStudents, selectedStudentId]);

  // Calculate current active student metrics
  const activeStudentMetrics = useMemo(() => {
    if (!activeStudent) return null;

    const classId = activeStudent.class_id;
    const cls = classId ? classes.find(c => c.id === classId) : null;
    
    // Class school days according to official calendar & independent unit schedule
    const studentUnit = getItemUnitId(activeStudent) || (cls ? getItemUnitId(cls) : 'matriz');
    const { settings: unitResolvedSettings } = resolveAcademicSettingsForUnit(studentUnit, academicSettingsList);
    const classSettings = cls ? academicSettingsList.find(s => s && (s.id === cls.id || s.id === `academic_settings_${cls.id}`)) : null;
    const effectiveAcademicSettings = classSettings || unitResolvedSettings;
    const classSchoolDays = getClassSchoolDays(cls, calendarEvents, effectiveAcademicSettings, attendanceData);
    const scheduledDaysByMonth = getScheduledDaysByMonth(classSchoolDays);
    
    // Total scheduled days in this specific class
    const totalDays = classSchoolDays.length > 0 ? classSchoolDays.length : 33;

    // Filter subjects linked to coordinates
    let sIds: string[] = [];
    if (cls) {
      if (Array.isArray(cls.subject_ids)) {
        sIds = [...cls.subject_ids];
      } else if (typeof cls.subject_ids === 'string') {
        try {
          const parsed = JSON.parse(cls.subject_ids);
          sIds = Array.isArray(parsed) ? parsed : [parsed];
        } catch (_) {
          sIds = cls.subject_ids ? [cls.subject_ids] : [];
        }
      }
      const s1h1 = (cls as any).subject_id_sem1_h1;
      const s1h2 = (cls as any).subject_id_sem1_h2;
      const s2h1 = (cls as any).subject_id_sem2_h1;
      const s2h2 = (cls as any).subject_id_sem2_h2;
      [s1h1, s1h2, s2h1, s2h2].forEach(id => {
        if (id && !sIds.includes(id)) sIds.push(id);
      });
    }

    const classSubjects = subjects.filter(sub => {
      if (sIds.length > 0) return sIds.includes(sub.id);
      return assessments.some(a => a.class_id === classId && a.subject_id === sub.id);
    });

    // Helper to determine exact semester & slot order according to class curricular matrix
    const getSubjectClassInfo = (sub: Subject) => {
      if (cls) {
        const s1h1 = (cls as any).subject_id_sem1_h1;
        const s1h2 = (cls as any).subject_id_sem1_h2;
        const s2h1 = (cls as any).subject_id_sem2_h1;
        const s2h2 = (cls as any).subject_id_sem2_h2;

        if (s1h1 && sub.id === s1h1) {
          return { semester: '1º Semestre', slot: 1, slotLabel: '1º Horário (1º Semestre)' };
        }
        if (s1h2 && sub.id === s1h2) {
          return { semester: '1º Semestre', slot: 2, slotLabel: '2º Horário (1º Semestre)' };
        }
        if (s2h1 && sub.id === s2h1) {
          return { semester: '2º Semestre', slot: 3, slotLabel: '1º Horário (2º Semestre)' };
        }
        if (s2h2 && sub.id === s2h2) {
          return { semester: '2º Semestre', slot: 4, slotLabel: '2º Horário (2º Semestre)' };
        }

        // If not in the explicit 4 slots, check position in cls.subject_ids
        if (Array.isArray(cls.subject_ids)) {
          const idx = cls.subject_ids.indexOf(sub.id);
          if (idx !== -1) {
            const sem = (sub.semester || '').toString().toLowerCase();
            const name = (sub.name || '').toLowerCase();
            if (sem.includes('1') || name.includes('1º') || name.includes('1°') || name.includes('1 sem')) {
              return { semester: '1º Semestre', slot: 10 + idx, slotLabel: '1º Semestre' };
            }
            if (sem.includes('2') || name.includes('2º') || name.includes('2°') || name.includes('2 sem')) {
              return { semester: '2º Semestre', slot: 20 + idx, slotLabel: '2º Semestre' };
            }
            if ((cls.semester || '').includes('1')) {
              return { semester: '1º Semestre', slot: 10 + idx, slotLabel: '1º Semestre' };
            }
            if ((cls.semester || '').includes('2')) {
              return { semester: '2º Semestre', slot: 20 + idx, slotLabel: '2º Semestre' };
            }
            return { semester: '1º Semestre', slot: 10 + idx, slotLabel: '1º Semestre' };
          }
        }
      }

      // Default fallback when no class or outside class
      const name = (sub.name || '').toUpperCase();
      const sem = (sub.semester || '').toString().toUpperCase();
      if (sem === '1' || sem.includes('1') || name.includes('1º SEM') || name.includes('1° SEM') || name.includes('1 SEM') || name.includes('1º SEMESTRE')) {
        return { semester: '1º Semestre', slot: 100, slotLabel: '1º Semestre' };
      }
      if (sem === '2' || sem.includes('2') || name.includes('2º SEM') || name.includes('2° SEM') || name.includes('2 SEM') || name.includes('2º SEMESTRE')) {
        return { semester: '2º Semestre', slot: 200, slotLabel: '2º Semestre' };
      }
      return { semester: '1º Semestre', slot: 300, slotLabel: '1º Semestre' };
    };

    const getSubjectSemester = (sub: Subject) => {
      return getSubjectClassInfo(sub).semester;
    };

    // Attendance Calculations per semester
    const studentAllAttendances = attendanceData.filter(a => a.student_id === activeStudent.id && a.class_id === classId);
    
    // Group attendance by semester using date or subject
    const isAttSem1 = (a: any) => {
      if (a.subject_id) {
        const sub = subjects.find(s => s.id === a.subject_id);
        if (sub) {
          const sem = getSubjectSemester(sub);
          if (sem === '1º Semestre') return true;
          if (sem === '2º Semestre') return false;
        }
      }
      if (a.date) {
        const month = parseInt(a.date.split('-')[1] || a.date.split('/')[1] || '0', 10);
        if (month >= 1 && month <= 6) return true;
        if (month >= 7 && month <= 12) return false;
      }
      return true;
    };

    const sem1Atts = studentAllAttendances.filter(a => isAttSem1(a));
    const sem2Atts = studentAllAttendances.filter(a => !isAttSem1(a));

    const sem1DaysCount = [0, 1, 2, 3, 4, 5, 6].reduce((acc, m) => acc + (scheduledDaysByMonth[m] || 0), 0) || Math.round(totalDays / 2);
    const sem1Presences = sem1Atts.filter(a => a.status === 'P').length;
    const sem1Absences = sem1Atts.filter(a => a.status === 'F').length;
    const sem1Total = sem1Presences + sem1Absences;
    const sem1Pct = sem1DaysCount > 0 ? Math.round((sem1Presences / sem1DaysCount) * 100) : null;
    const sem1MaxAllowed = Math.floor(sem1DaysCount * ((academicParams.absence_limit_percentage || 25) / 100));
    const sem1Approved = sem1Absences <= sem1MaxAllowed;

    const sem2DaysCount = [7, 8, 9, 10, 11].reduce((acc, m) => acc + (scheduledDaysByMonth[m] || 0), 0) || Math.round(totalDays / 2);
    const sem2Presences = sem2Atts.filter(a => a.status === 'P').length;
    const sem2Absences = sem2Atts.filter(a => a.status === 'F').length;
    const sem2Total = sem2Presences + sem2Absences;
    const sem2Pct = sem2DaysCount > 0 ? Math.round((sem2Presences / sem2DaysCount) * 100) : null;
    const sem2MaxAllowed = Math.floor(sem2DaysCount * ((academicParams.absence_limit_percentage || 25) / 100));
    const sem2Approved = sem2Absences <= sem2MaxAllowed;

    const studentAbsences = studentAllAttendances.filter(a => a.status === 'F').length;
    const studentPresences = studentAllAttendances.filter(a => a.status === 'P').length;
    const registeredLessons = studentAbsences + studentPresences;

    const attMetrics = calculateAttendanceMetrics({
      presences: studentPresences,
      absences: studentAbsences,
      subjectTotalClassDays: totalDays,
      absenceLimitPercentage: academicParams.absence_limit_percentage || 25
    });

    const presencePercentage = attMetrics.presencePercentage ?? (registeredLessons > 0 ? 0 : 0);
    const isAttendanceApproved = attMetrics.isAttendanceApproved;

    // Grades and performance calculations
    const subjectRecords = classSubjects.map(sub => {
      const info = getSubjectClassInfo(sub);
      const semGroup = info.semester;
      const finalGradeRecord = dbGrades.find(g => 
        g.student_id === activeStudent.id && 
        g.class_id === classId && 
        g.subject_id === sub.id && 
        g.period === 'Resultado Final'
      );

      let gradeValue: number | null = null;
      if (finalGradeRecord && finalGradeRecord.value !== null && finalGradeRecord.value !== undefined && finalGradeRecord.value !== '') {
        gradeValue = typeof finalGradeRecord.value === 'string' 
          ? parseFloat(finalGradeRecord.value.replace(',', '.')) 
          : finalGradeRecord.value;
      } else {
        const subAssessments = assessments.filter(a => a.class_id === classId && a.subject_id === sub.id);
        const subAssessmentIds = subAssessments.map(a => a.id);
        const subAssessmentTitles = subAssessments.map(a => a.title);

        const studentSubGrades = dbGrades.filter(g => 
          g.student_id === activeStudent.id && 
          g.class_id === classId && 
          g.subject_id === sub.id && 
          (subAssessmentIds.includes(g.period) || subAssessmentTitles.includes(g.period)) &&
          g.value !== null && g.value !== undefined && g.value !== ''
        );

        if (subAssessments.length > 0 && studentSubGrades.length > 0) {
          const sum = studentSubGrades.reduce((acc, curr) => {
            const v = typeof curr.value === 'string' ? parseFloat(curr.value.replace(',', '.')) : curr.value;
            return acc + (v || 0);
          }, 0);
          gradeValue = sum / subAssessments.length;
        }
      }

      return {
        subject: sub,
        semester: semGroup,
        slot: info.slot,
        grade: gradeValue
      };
    });

    // Sort subject records strictly matching the class curricular matrix (1º Sem 1º Horário, 1º Sem 2º Horário, 2º Sem 1º Horário, 2º Sem 2º Horário)
    subjectRecords.sort((a, b) => {
      if (a.slot !== b.slot) return a.slot - b.slot;
      return (a.subject.name || '').localeCompare(b.subject.name || '', 'pt-BR');
    });

    const studentDocs = certificates.filter(c => c.student_id === activeStudent.id);

    const hasAnyGrade = subjectRecords.some(r => r.grade !== null);
    const hasAnyAttendance = registeredLessons > 0;

    let finalStatus = 'Em Curso';
    if (!hasAnyGrade && !hasAnyAttendance) {
      finalStatus = 'Sem Registros';
    } else if (!isAttendanceApproved) {
      finalStatus = 'Reprovado por Faltas';
    } else if (hasAnyGrade) {
      const allSubjectsHaveGrade = subjectRecords.length > 0 && subjectRecords.every(r => r.grade !== null);
      const failedGradesCount = subjectRecords.filter(rec => 
        rec.grade !== null && rec.grade < (academicParams.approval_grade || 7.0)
      ).length;

      if (failedGradesCount === 0 && allSubjectsHaveGrade && isAttendanceApproved) {
        finalStatus = 'Aprovado';
      } else if (failedGradesCount > 0) {
        finalStatus = failedGradesCount <= 2 ? 'Recuperação' : 'Reprovado';
      } else {
        finalStatus = 'Em Andamento';
      }
    }

    return {
      cls,
      absences: studentAbsences,
      presences: studentPresences,
      totalDays,
      presencePercentage,
      isAttendanceApproved,
      sem1: { presences: sem1Presences, absences: sem1Absences, total: sem1Total, pct: sem1Pct, isApproved: sem1Approved },
      sem2: { presences: sem2Presences, absences: sem2Absences, total: sem2Total, pct: sem2Pct, isApproved: sem2Approved },
      subjectRecords,
      studentDocs,
      finalStatus
    };
  }, [activeStudent, classes, subjects, assessments, dbGrades, attendanceData, certificates, academicParams, calendarEvents, academicSettingsList]);

  const handleIssueCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStudent || !activeStudentMetrics) return;

    if (!certFormData.issuance_date || !isValidDateString(certFormData.issuance_date)) {
      showToast('error', 'Data de emissão inválida. Informe uma data real com ano entre 1900 e 2100.');
      return;
    }

    // Enforce Approval status
    if (activeStudentMetrics.finalStatus !== 'Aprovado') {
      showToast('error', 'Emissão Bloqueada! Aluno está com o status de "' + activeStudentMetrics.finalStatus + '"');
      return;
    }

    // Enforce Diploma limits if type is 'honra'
    if (certFormData.type === 'honra') {
      let yearsCompleted = 0;
      if (activeStudent.start_date) {
        let startYearStr = '';
        if (activeStudent.start_date.includes('/')) {
          startYearStr = activeStudent.start_date.split('/').pop() || '';
        } else if (activeStudent.start_date.includes('-')) {
          startYearStr = activeStudent.start_date.split('-')[0] || '';
        }
        const startYear = parseInt(startYearStr, 10);
        const issuanceYear = new Date(certFormData.issuance_date).getFullYear();
        if (!isNaN(startYear) && !isNaN(issuanceYear)) {
          yearsCompleted = issuanceYear - startYear;
        }
      }

      const completedDisciplines = dbGrades.filter(g => 
        g.student_id === activeStudent.id && 
        g.period === 'Resultado Final' && 
        g.value !== null && g.value !== undefined && g.value !== '' &&
        (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) >= (academicParams.approval_grade || 7.0)
      ).length;

      const studentClass = classes.find(c => c.id === activeStudent.class_id);
      const isSpecialClass = studentClass?.is_special === true;
      const diplomaRequirementsMet = isSpecialClass 
        ? yearsCompleted >= 1 
        : (yearsCompleted >= 4 || completedDisciplines >= 16);

      if (!diplomaRequirementsMet) {
        const errorMsg = isSpecialClass
          ? `Emissão Bloqueada! Curso especial exige tempo mínimo de 1 ano letivo (Concluído: ${yearsCompleted}/1 ano).`
          : `Emissão Bloqueada! Requisitos faltantes: ${yearsCompleted}/4 anos ou ${completedDisciplines}/16 disciplinas aprovadas.`;
        showToast('error', errorMsg);
        return;
      }
    }

    setIsSavingCert(true);
    const verificationCode = `REG-${Math.floor(100000 + Math.random() * 900000)}`;

    const newCert: Omit<Certificate, 'id'> = {
      student_id: activeStudent.id,
      student_name: activeStudent.name,
      type: certFormData.type,
      course: certFormData.course || activeStudentMetrics.cls?.name || 'Curso Diaconal/Teologia',
      issuance_date: certFormData.issuance_date,
      verification_code: verificationCode,
      created_at: new Date().toISOString()
    };

    try {
      await saveData('certificates', undefined, newCert);
      showToast('success', 'Certificado emitido e registrado no histórico do aluno!');
      setIsIssuing(false);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast('error', 'Falha ao salvar certificado: ' + err.message);
    } finally {
      setIsSavingCert(false);
    }
  };

  const handleCreateNewCertClick = () => {
    if (!activeStudent || !activeStudentMetrics) return;
    setCertFormData({
      type: 'conclusão',
      issuance_date: new Date().toISOString().split('T')[0],
      course: activeStudentMetrics.cls?.name || ''
    });
    setIsIssuing(true);
  };

  const handleDeleteCertificate = async (id: string) => {
    if (!window.confirm("Deseja realmente excluir este certificado do histórico? Esta ação é irreversível.")) return;
    try {
      await deleteData('certificates', id);
      showToast('success', 'Certificado excluído com sucesso.');
      loadData();
    } catch (e: any) {
      showToast('error', 'Erro ao excluir certificado: ' + e.message);
    }
  };

  const triggerDossierPrint = () => {
    window.print();
  };

  return (
    <div id="student-ficha-module" className="w-full pb-8 font-sans text-slate-800">
      
      {/* Toast Notification */}
      <AnimatePresence>
        {notification && (
          <motion.div 
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className={cn(
              "fixed top-4 right-4 z-50 px-5 py-4 border shadow-xl flex items-center gap-3 font-semibold text-xs uppercase tracking-wide",
              notification.type === 'success' 
                ? "bg-slate-900 border-slate-950 text-white" 
                : "bg-red-900 border-red-950 text-white"
            )}
          >
            {notification.type === 'success' ? <CheckCircle2 size={16} className="text-emerald-400" /> : <AlertCircle size={16} className="text-amber-400" />}
            {notification.message}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Screen Title Block */}
      <PageHeader
        title="Controle e Histórico"
        description="Controle de frequência e aproveitamento acadêmico por disciplinas para registro institucional da escola."
        icon={User}
      >
        {activeStudent && (
          <button
            onClick={triggerDossierPrint}
            title="Imprimir ficha completa de controle e histórico do aluno"
            className={cn(SYS_BTN.printPrimary, "h-10 px-4 text-[10px] font-bold uppercase tracking-widest flex items-center gap-2 shrink-0 rounded-lg")}
          >
            <Printer size={14} /> Imprimir Documento
          </button>
        )}
      </PageHeader>

      {/* Unit Conflict Banner */}
      <div className="w-full print:hidden">
        <UnitConflictBanner
          moduleName="Ficha do Aluno"
          entityNameSingular="aluno"
          entityNamePlural="alunos"
          totalRecordsAllUnits={students.length}
          recordsInActiveUnit={scopedStudents.length}
          selectedItemUnit={activeStudent ? (getItemUnitId(activeStudent) || (classes.find(c => c.id === activeStudent.class_id)?.unit_id)) : undefined}
          selectedItemName={activeStudent?.name}
        />
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center p-24 gap-4 print:hidden">
          <Loader2 size={36} className="animate-spin text-slate-400" />
          <p className="text-xs uppercase font-extrabold tracking-widest text-slate-400 animate-pulse">Buscando Fichas...</p>
        </div>
      ) : (
        <div className="w-full py-2.5 sm:py-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 print:hidden">
          
          {/* LEFT PANEL: Student Lookup sidebar */}
          <div className={cn("lg:col-span-4 space-y-4", activeStudent ? "hidden lg:block" : "block")}>
            <div className="bg-white border border-slate-200 p-4 rounded-lg shadow-sm space-y-3">
              <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                <div>
                  <h3 className="text-[10px] font-extrabold text-slate-800 uppercase tracking-widest">
                    Consultar Aluno
                  </h3>
                  <p className="text-[9px] text-slate-400 font-semibold mt-0.5">
                    Busca geral no cadastro institucional
                  </p>
                </div>
                {searchTerm.trim() ? (
                  <span className="text-[9px] font-mono font-bold text-slate-600 bg-slate-100 px-2 py-0.5 border border-slate-200">
                    {filteredStudentsList.length} {filteredStudentsList.length === 1 ? 'aluno' : 'alunos'}
                  </span>
                ) : (
                  <span className="text-[9px] font-bold text-slate-400 bg-slate-50 px-2 py-0.5 border border-slate-200 uppercase tracking-wider">
                    Aguardando busca
                  </span>
                )}
              </div>

              {/* Search Field */}
              <div className="relative">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input 
                  type="text"
                  placeholder="Nome, Matrícula, CPF ou Turma..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  title="Pesquisar aluno por nome, matrícula, CPF ou turma"
                  className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:border-slate-800 focus:bg-white focus:ring-1 focus:ring-slate-800/10 placeholder-slate-400 uppercase"
                />
                {searchTerm && (
                  <button 
                    onClick={() => setSearchTerm('')} 
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 text-[11px] font-bold"
                    title="Limpar busca"
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* Students Selection List */}
              <div className="max-h-[560px] overflow-y-auto divide-y divide-slate-100 border border-slate-150 rounded-lg bg-white">
                {!searchTerm.trim() ? (
                  <div className="p-8 text-center space-y-2">
                    <div className="w-10 h-10 rounded-full bg-slate-50 border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
                      <Search size={16} />
                    </div>
                    <p className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Digite para consultar
                    </p>
                    <p className="text-[11px] text-slate-400 max-w-[220px] mx-auto leading-relaxed">
                      Informe o nome, matrícula, CPF ou turma no campo acima para listar os alunos.
                    </p>
                  </div>
                ) : filteredStudentsList.length === 0 ? (
                  <div className="p-8 text-center text-xs font-bold text-slate-400 uppercase tracking-widest leading-relaxed">
                    Nenhum aluno encontrado
                  </div>
                ) : (
                  filteredStudentsList.map((stu, sIdx) => {
                    const isSelected = stu.id === selectedStudentId;
                    const stuClass = stu.class_id ? classMap.get(stu.class_id) : null;
                    const stuStatus = stu.status || 'Ativo';

                    return (
                      <button
                        key={`ficha-stu-${stu.id || sIdx}-${sIdx}`}
                        onClick={() => setSelectedStudentId(stu.id)}
                        title={`Visualizar ficha, frequência e histórico de ${stu.name}`}
                        className={cn(
                          "w-full p-2.5 flex flex-col gap-1 transition-all text-left group border-l-2",
                          isSelected 
                            ? "bg-slate-900 text-white border-indigo-500 shadow-sm" 
                            : "hover:bg-slate-50 text-slate-700 border-transparent"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className={cn(
                            "text-xs font-black uppercase truncate tracking-tight",
                            isSelected ? "text-white" : "text-slate-850 group-hover:text-slate-950"
                          )}>
                            {stu.name}
                          </p>
                          <span className={cn(
                            "px-1.5 py-0.2 text-[7.5px] font-extrabold uppercase shrink-0 border",
                            isSelected
                              ? "bg-slate-800 text-slate-200 border-slate-700"
                              : (stuStatus as string) === 'Inativo' || (stuStatus as string) === 'Suspenso' || (stuStatus as string) === 'Desistente'
                                ? "bg-rose-50 text-rose-700 border-rose-200" 
                                : (stuStatus as string) === 'Concluído'
                                ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                : (stuStatus as string) === 'Trancado'
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          )}>
                            {stuStatus}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[9px] gap-2 pt-0.5">
                          <span className={cn(
                            "font-mono font-bold tracking-tight shrink-0",
                            isSelected ? "text-amber-300" : "text-slate-500"
                          )}>
                            RA: {formatRegistrationNumber(stu.registration_number, 'Sem RA')}
                          </span>
                          <span className={cn(
                            "font-semibold uppercase truncate text-right text-[8.5px]",
                            isSelected ? "text-slate-300" : stuClass ? "text-slate-500" : "text-slate-400 italic"
                          )}>
                            {stuClass ? stuClass.name : 'Sem Turma'}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* RIGHT PANEL: Student detailed Dossier */}
          <div className={cn("lg:col-span-8 space-y-6", !activeStudent ? "hidden lg:block" : "block")}>
            {!activeStudent ? (
              <div className="bg-white border border-slate-200 py-24 text-center space-y-4">
                <div className="w-16 h-16 bg-slate-50 text-slate-350 border border-slate-100 rounded-lg flex items-center justify-center mx-auto">
                  <User size={28} />
                </div>
                <div>
                  <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest">Selecione um Aluno</h4>
                  <p className="text-xs text-slate-400 max-w-xs mx-auto mt-1 leading-relaxed">
                    Pesquise e selecione um aluno no campo à esquerda para visualizar seu histórico, frequências e notas consolidadas.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-5">

                {/* Back button for mobile/tablet */}
                <button
                  onClick={() => setSelectedStudentId('')}
                  title="Voltar para a tela de pesquisa de alunos"
                  className={cn(SYS_BTN.cancel, "lg:hidden w-full py-2.5 font-bold text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 rounded-lg")}
                >
                  ← Voltar para a Consulta de Alunos
                </button>

                {/* Financial Alert for Unpaid Contributions - Compact & Minimalist */}
                {unpaidMonthsAlert && (
                  <div className="bg-amber-50 border border-amber-200 px-4 py-2.5 rounded-lg flex flex-wrap items-center justify-between gap-3 shadow-sm animate-in fade-in duration-200">
                    <div className="flex items-center gap-2 text-xs text-amber-900">
                      <AlertCircle className="text-amber-600 shrink-0" size={16} />
                      <span>
                        <strong>Aviso de Mensalidades:</strong> {unpaidMonthsAlert.count} obrigação(ões) pendente(s) ({unpaidMonthsAlert.labels.join(', ')}).
                      </span>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-amber-900 bg-amber-100/80 px-2 py-0.5 border border-amber-300">
                      Estimado: {formatCurrency(unpaidMonthsAlert.totalEstimated)}
                    </span>
                  </div>
                )}
                
                {/* 1. Personal & Contact Dossier - Clean & Minimalist */}
                <div className="bg-white border border-slate-200 p-5 rounded-lg space-y-4 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-3 gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 bg-slate-100 border border-slate-200 rounded-lg flex-shrink-0 flex items-center justify-center overflow-hidden">
                        {activeStudent.photo_url ? (
                          <img src={activeStudent.photo_url} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <User size={20} className="text-slate-400" />
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="text-sm font-black text-slate-900 uppercase tracking-tight">
                            {activeStudent.name}
                          </h2>
                          <span className={cn(
                            "px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider border",
                            (!activeStudent.status || activeStudent.status.toLowerCase() === 'ativo')
                              ? "bg-emerald-50 text-emerald-700 border-emerald-250"
                              : activeStudent.status === 'Concluído'
                                ? "bg-indigo-50 text-indigo-700 border-indigo-250"
                                : "bg-rose-50 text-rose-700 border-rose-250"
                          )}>
                            {activeStudent.status || 'Ativo'}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-slate-600 font-mono mt-0.5">
                          RA: {formatRegistrationNumber(activeStudent.registration_number, 'Não Informado')}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-auto">
                      <span className="text-[9px] font-bold text-slate-500 bg-slate-50 border border-slate-200 px-2 py-1 uppercase tracking-wider">
                        Ingresso: {activeStudent.start_date ? formatDateForDisplay(activeStudent.start_date) : 'N/D'}
                      </span>
                      <button
                        onClick={triggerDossierPrint}
                        title="Imprimir ficha e histórico acadêmico do aluno"
                        className={cn(SYS_BTN.printPrimary, "h-8 px-3 rounded text-[9px] font-bold uppercase tracking-widest flex items-center gap-1.5")}
                      >
                        <Printer size={12} /> Imprimir Ficha
                      </button>
                    </div>
                  </div>

                  {/* Indicação, Data e Motivo de Inativação (exibido apenas quando inativo) */}
                  {activeStudent.status && activeStudent.status.toLowerCase() !== 'ativo' && (() => {
                    const reasonText = activeStudent.inactivation_reason || activeStudent.observations?.match(/\[INATIVACAO_MOTIVO:([\s\S]*?)\]/)?.[1]?.trim() || '';
                    return (
                      <div className="bg-rose-50/70 border border-rose-200 rounded-lg p-3 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200/80 pb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="text-[9.5px] font-black uppercase tracking-wider text-rose-900">
                              Situação:
                            </span>
                            <span className="px-2 py-0.5 bg-rose-700 text-white rounded text-[9px] font-black uppercase tracking-wider">
                              INATIVO{activeStudent.status.toLowerCase() !== 'inativo' ? ` — ${activeStudent.status}` : ''}
                            </span>
                          </div>
                          <span className="text-[10px] font-bold text-rose-900">
                            Data de Inativação:{' '}
                            <span className="font-mono font-black">
                              {activeStudent.inactivation_date ? formatDateForDisplay(activeStudent.inactivation_date) : 'Não informada'}
                            </span>
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-800">
                          <span className="font-bold uppercase text-[9.5px] text-rose-900 mr-1.5">
                            Observação / Motivo:
                          </span>
                          <span className="font-medium">
                            {reasonText || 'Não informado'}
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Identification & Document Fields */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-2 bg-slate-50/50 p-3 border border-slate-100">
                      <h4 className="text-[9px] font-extrabold text-slate-500 uppercase tracking-widest border-b border-slate-200/60 pb-1 flex items-center gap-1.5">
                        <GraduationCap size={11} className="text-slate-500" /> Identificação e Vínculos
                      </h4>
                      <div className="space-y-1 text-[11px]">
                        <div className="flex justify-between">
                          <span className="text-slate-400 font-semibold uppercase text-[9.5px]">Turma Atual:</span>
                          <span className="font-bold text-slate-800 uppercase">{activeStudentMetrics?.cls?.name || 'Sem turma vinculada'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400 font-semibold uppercase text-[9.5px]">Curso:</span>
                          <span className="font-bold text-slate-800 uppercase">{activeStudent.course || 'Sem Curso Informado'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400 font-semibold uppercase text-[9.5px]">Data de Ingresso:</span>
                          <span className="font-semibold text-slate-750">{activeStudent.start_date ? formatDateForDisplay(activeStudent.start_date) : 'Não informado'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400 font-semibold uppercase text-[9.5px]">CPF:</span>
                          <span className="font-mono font-bold text-slate-800">{activeStudent.cpf || 'Não Informado'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400 font-semibold uppercase text-[9.5px]">RG:</span>
                          <span className="font-mono font-semibold text-slate-800">{activeStudent.rg || 'Não Informado'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400 font-semibold uppercase text-[9.5px]">Nascimento:</span>
                          <span className="font-semibold text-slate-750">
                            {activeStudent.birth_date ? (
                              <>
                                {formatDateForDisplay(activeStudent.birth_date)}
                                {calculateAge(activeStudent.birth_date) !== null && (
                                  <span className="text-slate-500 font-normal ml-1">
                                    ({calculateAge(activeStudent.birth_date)} {calculateAge(activeStudent.birth_date) === 1 ? 'ano' : 'anos'})
                                  </span>
                                )}
                              </>
                            ) : 'Não informado'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 bg-slate-50/50 p-3 border border-slate-100">
                      <h4 className="text-[9px] font-extrabold text-slate-500 uppercase tracking-widest border-b border-slate-200/60 pb-1 flex items-center gap-1.5">
                        <Mail size={11} className="text-slate-500" /> Contato e Localidade
                      </h4>
                      <div className="space-y-1 text-[11px]">
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-slate-400 font-semibold uppercase text-[9.5px] shrink-0">Email:</span>
                          <span className="font-semibold text-slate-800 text-right truncate max-w-[200px]" title={activeStudent.email}>{activeStudent.email || 'Não informado'}</span>
                        </div>
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-slate-400 font-semibold uppercase text-[9.5px] shrink-0">Celular:</span>
                          <span className="font-bold text-slate-800 font-mono text-right">{activeStudent.phone_mobile || 'Não informado'}</span>
                        </div>
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-slate-400 font-semibold uppercase text-[9.5px] shrink-0">Paróquia:</span>
                          <span className="font-bold text-slate-800 uppercase text-right truncate max-w-[200px]" title={activeStudent.parish}>{activeStudent.parish || 'Não informado'}</span>
                        </div>
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-slate-400 font-semibold uppercase text-[9.5px] shrink-0">Forania:</span>
                          <span className="font-bold text-indigo-900 uppercase text-right">{activeStudent.forania || 'Não informado'}</span>
                        </div>
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-slate-400 font-semibold uppercase text-[9.5px] shrink-0">Cidade / UF:</span>
                          <span className="font-semibold text-slate-800 uppercase text-right">{activeStudent.address_city || 'Não informado'} - {activeStudent.address_state || 'SP'}</span>
                        </div>
                        {activeStudent.address_street && (
                          <div className="flex justify-between items-center gap-2 pt-0.5 border-t border-slate-200/50">
                            <span className="text-slate-400 font-semibold uppercase text-[9px] shrink-0">Endereço:</span>
                            <span className="font-semibold text-slate-800 uppercase text-right text-[10px] truncate max-w-[200px]">{activeStudent.address_street}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Filiação section if mother or father is set */}
                  {(activeStudent.guardian_mother || activeStudent.guardian_father) && (
                    <div className="pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-xs">
                      {activeStudent.guardian_mother && (
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-slate-400 font-semibold uppercase text-[9.5px] shrink-0">Mãe:</span>
                          <span className="font-bold text-slate-800 uppercase text-right truncate max-w-[220px]" title={activeStudent.guardian_mother}>{activeStudent.guardian_mother}</span>
                        </div>
                      )}
                      {activeStudent.guardian_father && (
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-slate-400 font-semibold uppercase text-[9.5px] shrink-0">Pai:</span>
                          <span className="font-bold text-slate-800 uppercase text-right truncate max-w-[220px]" title={activeStudent.guardian_father}>{activeStudent.guardian_father}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Grid row: Attendance & Grades */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

                  {/* 2. Frequency Control card */}
                  <div className="bg-white border border-slate-200 p-4 rounded-lg shadow-sm space-y-3">
                    <h3 className="text-[10px] font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 border-b border-slate-100 pb-2">
                      Controle de Frequência
                    </h3>

                    <div className="grid grid-cols-2 gap-2.5 text-center">
                      <div className="bg-slate-50 p-2.5 border border-slate-100">
                        <p className="text-[8.5px] font-extrabold text-slate-400 uppercase tracking-wider">Faltas Registradas</p>
                        <p className="text-xl font-black font-mono text-rose-600 mt-0.5">{activeStudentMetrics?.absences}</p>
                      </div>
                      <div className="bg-slate-50 p-2.5 border border-slate-100">
                        <p className="text-[8.5px] font-extrabold text-slate-400 uppercase tracking-wider">Presenças</p>
                        <p className="text-xl font-black font-mono text-slate-700 mt-0.5">{activeStudentMetrics?.presences}</p>
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <div className="flex justify-between items-center text-[9.5px] uppercase tracking-wider font-extrabold">
                        <span className="text-slate-500">Taxa de Assiduidade</span>
                        <span className={cn(
                          "font-mono font-black text-sm",
                          activeStudentMetrics?.isAttendanceApproved 
                            ? "text-emerald-700" 
                            : "text-rose-600"
                        )}>
                          {activeStudentMetrics?.presences === 0 && activeStudentMetrics?.absences === 0
                            ? '-'
                            : `${Math.round(activeStudentMetrics?.presencePercentage ?? 0)}%`}
                        </span>
                      </div>
                      
                      <div className="w-full bg-slate-100 h-2 rounded-lg overflow-hidden border border-slate-200/50">
                        <div 
                          className={cn(
                            "h-full transition-all duration-500",
                            activeStudentMetrics?.isAttendanceApproved
                              ? "bg-emerald-600" 
                              : "bg-rose-600"
                          )} 
                          style={{ 
                            width: `${activeStudentMetrics?.presences === 0 && activeStudentMetrics?.absences === 0 
                              ? 0 
                              : (activeStudentMetrics?.presencePercentage ?? 0)}%` 
                          }}
                        />
                      </div>

                      <div className="flex items-center gap-1.5 pt-0.5 text-[8.5px] text-slate-450 uppercase tracking-wide">
                        <Calendar size={11} />
                        Limite Diocesano: máx {academicParams.absence_limit_percentage}% de faltas.
                      </div>
                    </div>
                  </div>

                  {/* 3. Grades and performance */}
                  <div className="bg-white border border-slate-200 p-4 rounded-lg shadow-sm space-y-3">
                    <h3 className="text-[10px] font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 border-b border-slate-100 pb-2">
                      Controle Acadêmico por Disciplinas
                    </h3>

                    <div className="divide-y divide-slate-100 max-h-[170px] overflow-y-auto pr-1">
                      {!activeStudentMetrics || activeStudentMetrics.subjectRecords.length === 0 ? (
                        <div className="py-8 text-center text-xs font-bold uppercase tracking-widest text-slate-400">
                          Nenhum registro de nota encontrado
                        </div>
                      ) : (
                        activeStudentMetrics.subjectRecords.map((rec, rIdx) => (
                          <div key={`ficha-sub-${rec.subject.id || rec.subject.code || rIdx}-${rIdx}`} className="py-2 flex items-center justify-between gap-3 text-xs">
                            <div className="flex items-center gap-1.5 truncate max-w-[180px] sm:max-w-[260px]">
                              <span className="text-[8.5px] font-extrabold uppercase px-1 py-0.5 bg-slate-100 text-slate-600 rounded shrink-0">
                                {rec.semester === '1º Semestre' ? '1º Sem' : rec.semester === '2º Semestre' ? '2º Sem' : 'Geral'}
                              </span>
                              <span className="font-bold text-slate-800 uppercase truncate text-[11px]" title={rec.subject.name}>
                                {rec.subject.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <span className={cn(
                                "font-mono font-black text-[10.5px] px-1.5 py-0.2 border",
                                rec.grade !== null 
                                  ? rec.grade >= academicParams.approval_grade
                                    ? "text-emerald-700 bg-emerald-50 border-emerald-250" 
                                    : rec.grade >= (academicParams.recovery_grade ?? 4.9)
                                      ? "text-amber-700 bg-amber-50 border-amber-200"
                                      : "text-rose-700 bg-rose-50 border-rose-200"
                                  : "text-slate-400 bg-slate-50 border-slate-150"
                              )}>
                                {rec.grade !== null ? rec.grade.toFixed(1).replace('.', ',') : 'N/D'}
                              </span>
                              <span className="text-[8px] font-bold text-slate-500 uppercase tracking-wider w-12 text-right">
                                {rec.grade !== null 
                                  ? rec.grade >= academicParams.approval_grade 
                                    ? 'Aprovado' 
                                    : rec.grade >= (academicParams.recovery_grade ?? 4.9)
                                      ? 'Em Rec.' 
                                      : 'Reprovado'
                                  : 'Pendente'}
                              </span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* 4. Historic & Issued Certificates block */}
                <div className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between">
                    <h3 className="text-[10px] font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2">
                      <Award size={12} className="text-indigo-600" /> Registro de Documentação e Diplomas
                    </h3>
                    
                    <button
                      onClick={handleCreateNewCertClick}
                      title="Emitir novo certificado ou diploma para este aluno"
                      className={cn(SYS_BTN.new, "px-2.5 py-1 rounded text-[8px] font-bold uppercase tracking-widest flex items-center gap-1")}
                    >
                      <Plus size={10} /> Novo Certificado
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {!activeStudentMetrics || activeStudentMetrics.studentDocs.length === 0 ? (
                      <div className="p-8 text-center text-xs font-bold uppercase tracking-widest text-slate-400">
                        Nenhum certificado emitido para este aluno.
                      </div>
                    ) : (
                      activeStudentMetrics.studentDocs.map((doc, dIdx) => (
                        <div key={`ficha-doc-${doc.id || dIdx}-${dIdx}`} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/50 transition-colors">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className={cn(
                                "px-1.5 py-0.2 text-[7.5px] font-extrabold uppercase tracking-wider border",
                                doc.type === 'conclusão' ? "bg-slate-50 text-slate-800 border-slate-200" :
                                doc.type === 'honra' ? "bg-amber-50 text-amber-800 border-amber-200" :
                                "bg-indigo-50 text-indigo-800 border-indigo-200"
                              )}>
                                {doc.type}
                              </span>
                              <span className="text-xs font-bold text-slate-800 uppercase">{doc.course}</span>
                            </div>
                            <p className="text-[9px] font-semibold text-slate-500 font-mono uppercase">
                              Cód: {doc.verification_code} | Data: {new Date(doc.issuance_date + 'T00:00:00').toLocaleDateString('pt-BR')}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <button 
                              onClick={() => setViewingCertificate(doc)}
                              title="Visualizar e imprimir certificado emitido"
                              className={cn(SYS_BTN.doc, "px-2.5 py-1 rounded font-bold text-[8.5px] uppercase tracking-widest flex items-center gap-1")}
                            >
                              <Printer size={10} /> Visualizar
                            </button>
                            <button 
                              onClick={() => handleDeleteCertificate(doc.id)}
                              className={cn(SYS_BTN.delete, "p-1 rounded flex items-center justify-center")}
                              title="Excluir"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

              </div>
            )}
          </div>

        </div>
      )}

      {/* ISSUING DIALOG */}
      {isIssuing && activeStudent && activeStudentMetrics && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm print:hidden">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-md bg-white border border-slate-200 p-6 shadow-2xl relative"
          >
            <div className="flex justify-between items-center border-b border-slate-100 pb-3 mb-4">
              <h3 className="text-xs font-black text-slate-850 uppercase tracking-widest">Emitir Novo Certificado</h3>
              <button onClick={() => setIsIssuing(false)} title="Fechar janela de emissão de certificado" className="text-slate-400 hover:text-slate-600 text-xs uppercase font-extrabold tracking-widest">Fechar</button>
            </div>

            <form onSubmit={handleIssueCertificate} className="space-y-4 text-xs font-semibold">
              <div className="bg-indigo-50 p-3 border border-indigo-100 text-indigo-950 leading-relaxed text-[11px] mb-2">
                Preparando emissor para: <strong>{activeStudent.name.toUpperCase()}</strong>. O registro gerará um código seguro de validação automática.
              </div>

              {/* Requirement indicators and validation feedback */}
              {(() => {
                const fStatus = activeStudentMetrics.finalStatus;

                let yearsCompleted = 0;
                if (activeStudent.start_date) {
                  let startYearStr = '';
                  if (activeStudent.start_date.includes('/')) {
                    startYearStr = activeStudent.start_date.split('/').pop() || '';
                  } else if (activeStudent.start_date.includes('-')) {
                    startYearStr = activeStudent.start_date.split('-')[0] || '';
                  }
                  const startYear = parseInt(startYearStr, 10);
                  const issuanceYear = new Date(certFormData.issuance_date).getFullYear();
                  if (!isNaN(startYear) && !isNaN(issuanceYear)) {
                    yearsCompleted = issuanceYear - startYear;
                  }
                }

                const completedDisciplines = dbGrades.filter(g => 
                  g.student_id === activeStudent.id && 
                  g.period === 'Resultado Final' && 
                  g.value !== null && g.value !== undefined && g.value !== '' &&
                  (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) >= (academicParams.approval_grade || 7.0)
                ).length;

                const studentClass = classes.find(c => c.id === activeStudent.class_id);
                const isSpecialClass = studentClass?.is_special === true;
                const diplomaRequirementsMet = isSpecialClass 
                  ? yearsCompleted >= 1 
                  : (yearsCompleted >= 4 || completedDisciplines >= 16);

                if (fStatus !== 'Aprovado') {
                  return (
                    <div className="bg-rose-50 border border-rose-300 p-4 rounded-lg space-y-1.5 text-rose-800 text-[10.5px] font-medium leading-normal">
                      <h5 className="font-bold text-rose-850 text-xs font-sans uppercase flex items-center gap-1">
                        <AlertCircle size={14} /> IMPEDIMENTO ACADÊMICO
                      </h5>
                      <p>Este estudante está com o status de <strong>"{fStatus}"</strong> no boletim final.</p>
                      <p className="font-bold">A emissão de qualquer certificado ou diploma exige que o estudante atinja status de "Aprovado" (média e presenças suficientes).</p>
                    </div>
                  );
                }

                if (certFormData.type === 'honra' && !diplomaRequirementsMet) {
                  return (
                    <div className="bg-amber-50 border border-amber-300 p-4 rounded-lg space-y-2 text-amber-800 text-[10.5px] font-medium leading-normal">
                      <h5 className="font-bold text-amber-855 text-xs font-sans uppercase flex items-center gap-1">
                        <AlertCircle size={14} /> CRITÉRIOS DE DIPLOMA PENDENTES
                      </h5>
                      {isSpecialClass ? (
                        <p>Para emitir o Diploma de Conclusão de uma Turma Especial, o estudante necessita cumprir o requisito de tempo de curso (mínimo de 1 ano letivo):</p>
                      ) : (
                        <p>Para emitir o Diploma de Conclusão, o estudante necessita cumprir as exigências (mínimo de 4 anos de duração do curso ou 16 disciplinas aprovadas):</p>
                      )}
                      <div className="grid grid-cols-2 gap-2 text-[10px] mt-1 font-sans">
                        <div className="bg-white/45 p-2 border border-amber-200 col-span-2">
                          <p className="font-bold uppercase text-[8px] text-amber-700">Tempo de Curso</p>
                          <span className="font-extrabold text-[11px]">{yearsCompleted} / {isSpecialClass ? 1 : 4} {isSpecialClass ? 'ano' : 'anos'}</span>
                        </div>
                        {!isSpecialClass && (
                          <div className="bg-white/45 p-2 border border-amber-200 col-span-2">
                            <p className="font-bold uppercase text-[8px] text-amber-700">Disciplinas Concluídas</p>
                            <span className="font-extrabold text-[11px]">{completedDisciplines} / 16</span>
                          </div>
                        )}
                      </div>
                      <p className="text-[10px] font-bold text-amber-700">O botão de registrar emissão está desativado.</p>
                    </div>
                  );
                }
                return null;
              })()}

              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Tipo do Documento</label>
                <select 
                  value={certFormData.type}
                  onChange={e => setCertFormData({...certFormData, type: e.target.value as any})}
                  title="Selecionar categoria do certificado ou diploma a emitir"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 text-xs font-bold focus:outline-none uppercase"
                >
                  <option value="conclusão">Certificado de Conclusão de Curso</option>
                  <option value="participação">Certificado de Participação</option>
                  <option value="honra">Honra ao Mérito / Diploma</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Identificação do Curso</label>
                <input 
                  type="text"
                  required
                  title="Informar nome por extenso do curso impresso no certificado"
                  placeholder="Nome por extenso do Curso"
                  value={certFormData.course}
                  onChange={e => setCertFormData({...certFormData, course: e.target.value})}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 text-xs font-bold focus:bg-white focus:outline-none uppercase"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Data de Emissão oficial</label>
                  {certFormData.issuance_date && !isValidDateString(certFormData.issuance_date) && (
                    <span className="text-[9px] font-bold text-rose-600">Data inválida (1900–2100)</span>
                  )}
                </div>
                <input 
                  type="date"
                  required
                  min={DATE_INPUT_MIN}
                  max={DATE_INPUT_MAX}
                  title="Selecionar data oficial de emissão do documento"
                  value={certFormData.issuance_date}
                  onChange={e => setCertFormData({...certFormData, issuance_date: sanitizeDateInput(e.target.value, certFormData.issuance_date)})}
                  className={cn(
                    "w-full px-3 py-2 border text-xs font-bold focus:bg-white focus:outline-none",
                    certFormData.issuance_date && !isValidDateString(certFormData.issuance_date)
                      ? "bg-rose-50/40 border-rose-500"
                      : "bg-slate-50 border-slate-200"
                  )}
                />
              </div>

              <div className="flex gap-2 pt-4 justify-end">
                <button 
                  type="button" 
                  onClick={() => setIsIssuing(false)} 
                  title="Cancelar emissão do documento"
                  className={cn(SYS_BTN.cancel, "px-4 py-2 font-bold uppercase tracking-wider text-[9px]")}
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  title="Confirmar e registrar emissão oficial do certificado" 
                  disabled={isSavingCert || (() => {
                    if (activeStudentMetrics.finalStatus !== 'Aprovado') return true;

                    if (certFormData.type === 'honra') {
                      let yearsCompleted = 0;
                      if (activeStudent.start_date) {
                        let startYearStr = '';
                        if (activeStudent.start_date.includes('/')) {
                          startYearStr = activeStudent.start_date.split('/').pop() || '';
                        } else if (activeStudent.start_date.includes('-')) {
                          startYearStr = activeStudent.start_date.split('-')[0] || '';
                        }
                        const startYear = parseInt(startYearStr, 10);
                        const issuanceYear = new Date(certFormData.issuance_date).getFullYear();
                        if (!isNaN(startYear) && !isNaN(issuanceYear)) {
                          yearsCompleted = issuanceYear - startYear;
                        }
                      }

                      const completedDisciplines = dbGrades.filter(g => 
                        g.student_id === activeStudent.id && 
                        g.period === 'Resultado Final' && 
                        g.value !== null && g.value !== undefined && g.value !== '' &&
                        (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) >= (academicParams.approval_grade || 7.0)
                      ).length;

                      const studentClass = classes.find(c => c.id === activeStudent.class_id);
                      const isSpecialClass = studentClass?.is_special === true;
                      if (isSpecialClass) {
                        return yearsCompleted < 1;
                      }
                      return yearsCompleted < 4 && completedDisciplines < 16;
                    }
                    return false;
                  })()}
                  className={cn(SYS_BTN.save, "px-5 py-2 font-bold uppercase tracking-wider text-[9px] font-sans")}
                >
                  {isSavingCert ? 'Salvando...' : 'Registrar Emissão'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* VIEW CERTIFICATE TO PRINT */}
      {viewingCertificate && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/65 flex flex-col items-center justify-start py-10 px-4 print:hidden">
          <div className="w-full max-w-4xl bg-white shadow-2xl relative border-8 border-slate-800/20 p-8 flex flex-col gap-6">
            
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h4 className="text-xs font-black uppercase tracking-widest text-slate-500 font-sans">
                Visualização de Documento Gerado
              </h4>
              <div className="flex gap-2">
                <button 
                  onClick={() => window.print()}
                  title="Imprimir ou gerar PDF do documento"
                  className={cn(SYS_BTN.printPrimary, "px-4 py-2 font-bold text-[9px] uppercase tracking-widest flex items-center gap-1")}
                >
                  <Printer size={12} /> Executar Impressão
                </button>
                <button 
                  onClick={() => setViewingCertificate(null)}
                  title="Fechar visualização do documento"
                  className={cn(SYS_BTN.cancel, "px-4 py-2 font-bold text-[9px] uppercase tracking-widest")}
                >
                  Fechar
                </button>
              </div>
            </div>

            {/* SCREEN VIEW REPRESENTATION OF THE PREMIUM CERTIFICATE */}
            <div 
              ref={certWrapperRef} 
              className="w-full bg-slate-100 overflow-hidden relative border border-slate-200"
              style={{ height: `${700 * certScale}px` }}
            >
              <div 
                className="absolute left-0 top-0 bg-white text-black font-serif flex flex-col justify-between p-[10mm] text-center box-border select-none pointer-events-none"
                style={{ 
                  width: '990px', 
                  height: '700px', 
                  transform: `scale(${certScale})`, 
                  transformOrigin: 'top left' 
                }}
              >
                 <div className={getCertificateBorderClassName(viewingCertificate.type)}>
                    {renderCertificateDecorations(viewingCertificate.type)}

                    <div className="flex items-center justify-center gap-6 mt-2 relative">
                       {institution?.logo_url && (
                          <img 
                             src={institution.logo_url} 
                             alt="Logo" 
                             className="h-24 w-24 object-contain" 
                             referrerPolicy="no-referrer" 
                          />
                       )}
                       <div className="text-left space-y-1">
                          <h2 className="text-2xl font-black uppercase tracking-[0.2em] text-black font-sans leading-tight">
                             {institution?.name || 'ESCOLA DIOCESANA DE MINISTÉRIOS'}
                          </h2>
                          <p className="text-xs font-sans font-bold uppercase text-amber-600 tracking-[0.15em] mt-1">
                             {institution?.subtitle || 'PASTORAL E REGISTRO ACADÊMICO'}
                          </p>
                       </div>
                    </div>

                    {renderCertificateInnerContent(
                       viewingCertificate.type,
                       viewingCertificate.student_name || activeStudent?.name || 'Estudante',
                       viewingCertificate.course || '',
                       viewingCertificate.issuance_date,
                       institution
                    )}
                 </div>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* PORTAL FOR PERFECT PHYSICAL OR PDF LANDSCAPE PRINTING */}
      {viewingCertificate && typeof document !== 'undefined' && createPortal(
         <div id="printable-certificate" className="hidden print:block absolute left-0 top-0 bg-white w-[297mm] h-[210mm] max-h-[210mm] max-w-[297mm] m-0 p-0 z-[99999] overflow-hidden box-border">
           <div
             className="certificate-sheet absolute left-0 top-0 bg-white text-black font-serif flex flex-col justify-between p-[10mm] text-center box-border"
             style={{
               width: '990px',
               height: '700px',
               transform: 'scale(1.1338)',
               transformOrigin: 'top left'
             }}
           >
             <div className={getCertificateBorderClassName(viewingCertificate.type)}>
                {renderCertificateDecorations(viewingCertificate.type)}
                <div className="flex items-center justify-center gap-6 mt-2">
                   {institution?.logo_url && (
                      <img 
                         src={institution.logo_url} 
                         alt="Logo" 
                         className="h-24 w-24 object-contain" 
                         referrerPolicy="no-referrer" 
                      />
                   )}
                   <div className="text-left space-y-1">
                      <h2 className="text-2xl font-black uppercase tracking-[0.2em] text-black font-sans leading-tight">
                         {institution?.name || 'ESCOLA DIOCESANA DE MINISTÉRIOS'}
                      </h2>
                      <p className="text-xs font-sans font-bold uppercase text-amber-600 tracking-[0.15em] mt-1">
                         {institution?.subtitle || 'PASTORAL E REGISTRO ACADÊMICO'}
                      </p>
                   </div>
                </div>

                {renderCertificateInnerContent(
                   viewingCertificate.type,
                   viewingCertificate.student_name || activeStudent?.name || 'Estudante',
                   viewingCertificate.course || '',
                   viewingCertificate.issuance_date,
                   institution
                )}
             </div>
           </div>
         </div>,
         document.body
      )}

      {/* DYNAMIC LANDSCAPE PRINT RULE INJECTION FOR CERTIFICATE */}
      {viewingCertificate && (
        <style dangerouslySetInnerHTML={{ __html: `
          @media print {
            @page {
              size: A4 landscape;
              margin: 0;
            }
            html, body {
              width: 297mm !important;
              min-width: 297mm !important;
              max-width: 297mm !important;
              height: 210mm !important;
              margin: 0 !important;
              padding: 0 !important;
              font-size: 16px !important;
              line-height: 1.5 !important;
              overflow: hidden !important;
              background-color: #ffffff !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }

            #root, .fixed, .backdrop-blur, [role="dialog"], .print-hidden, .no-print {
              display: none !important;
              visibility: hidden !important;
              height: 0 !important;
              width: 0 !important;
              margin: 0 !important;
              padding: 0 !important;
            }

            body {
              display: block !important;
              visibility: visible !important;
              background: white !important;
            }
            
            #printable-certificate {
               display: block !important;
               visibility: visible !important;
               width: 297mm !important;
               height: 210mm !important;
               max-width: 297mm !important;
               max-height: 210mm !important;
               box-sizing: border-box !important;
               margin: 0 !important;
               padding: 0 !important;
               background: white !important;
               z-index: 99999999 !important;
               page-break-inside: avoid !important;
               break-inside: avoid !important;
               overflow: hidden !important;
               position: absolute !important;
               left: 0 !important;
               top: 0 !important;
            }
            #printable-certificate * {
              visibility: visible !important;
            }
          }
        ` }} />
      )}

      {/* PRINT VERSION OF THE COMPLETED DOSSIER SHEET (HIDDEN ON SCREEN) */}
      {activeStudent && activeStudentMetrics && (
        <div 
          id="printable-student-dossier" 
          className="hidden print:flex flex-col justify-between text-slate-900 bg-white overflow-hidden font-sans leading-tight w-full h-[275mm] min-h-[275mm] max-h-[275mm] mx-auto p-0 box-border printable-single-page"
        >
          {/* TOP SECTION: Header + Cadastral + Frequency + Academic */}
          <div className="flex-1 flex flex-col justify-start">
            {/* HEADER SECTION */}
            <div className="flex items-center gap-4 mb-3 pb-2.5 border-b-2 border-slate-900">
              <div className="flex-shrink-0 w-16 h-16 max-h-[18mm] max-w-[18mm] flex items-center justify-center">
                {institution?.logo_url ? (
                  <img src={institution.logo_url} className="w-full h-full object-contain max-h-[18mm] max-w-[18mm]" referrerPolicy="no-referrer" alt="Logo" />
                ) : (
                  <div className="w-full h-full border border-slate-300 border-dashed flex flex-col items-center justify-center text-[7pt] text-slate-400 font-bold uppercase">
                    <span className="leading-none">SEM</span>
                    <span className="leading-none">LOGO</span>
                  </div>
                )}
              </div>
              <div className="flex-1 flex flex-col justify-center min-w-0">
                <p className="text-[9pt] font-extrabold tracking-[0.15em] text-slate-700 uppercase leading-none mb-1">
                  {institution?.city_uf ? `DIOCESE DE ${institution.city_uf.split('/')[0].toUpperCase()}` : 'DIOCESE DE GUARULHOS'}
                </p>
                <h1 className="text-[13pt] md:text-[14pt] font-black uppercase tracking-tight text-slate-950 leading-snug">
                  {institution?.name || 'Escola Diocesana de Ministério'}
                </h1>
                <p className="text-[8.5pt] font-bold text-slate-600 tracking-wide uppercase mt-0.5 leading-tight">
                  {institution?.subtitle || 'Pe. José Fernando de Brito'}
                </p>
              </div>
            </div>

            {/* DOCUMENT TITLE */}
            <div className="text-center my-3">
              <h2 className="text-[12.5pt] font-black uppercase tracking-[0.18em] text-slate-900 inline-block pb-1 border-b-2 border-slate-900">
                Controle e Histórico do Aluno
              </h2>
            </div>

            {/* RESUMO CADASTRAL DO ALUNO - DESIGN ELEGANTE SEM BORDAS PESADAS */}
            <div className="bg-slate-50/70 p-3.5 mb-5 rounded-lg border-t border-b border-slate-200 space-y-2 text-[9.5pt]">
              <div className="grid grid-cols-12 gap-x-4 gap-y-1 items-baseline">
                <div className="col-span-8 flex items-baseline gap-2">
                  <span className="text-[9pt] font-bold uppercase tracking-wider text-slate-500 min-w-[72px]">Aluno(a):</span>
                  <span className="font-extrabold text-[11pt] uppercase text-slate-900 tracking-tight">{activeStudent.name}</span>
                </div>
                <div className="col-span-4 flex items-baseline gap-2 justify-end">
                  <span className="text-[9pt] font-bold uppercase tracking-wider text-slate-500">RA:</span>
                  <span className="font-mono font-bold text-[10.5pt] text-slate-900">{formatRegistrationNumber(activeStudent.registration_number, 'Não Informado')}</span>
                </div>
              </div>

              <div className="grid grid-cols-12 gap-x-4 gap-y-1 items-baseline pt-1 border-t border-slate-200/60">
                <div className="col-span-12 flex items-baseline gap-2">
                  <span className="text-[9pt] font-bold uppercase tracking-wider text-slate-500 min-w-[72px]">Curso:</span>
                  <span className="font-bold text-[10pt] uppercase text-slate-900 flex-1">
                    {activeStudent.course || activeStudentMetrics?.cls?.course || detectCourseFromClass(activeStudentMetrics?.cls) || 'Teologia'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-12 gap-x-4 gap-y-1 items-baseline pt-1 border-t border-slate-200/60">
                <div className="col-span-8 flex items-baseline gap-2">
                  <span className="text-[9pt] font-bold uppercase tracking-wider text-slate-500 min-w-[72px]">Turma:</span>
                  <span className="font-semibold text-[9.5pt] uppercase text-slate-800 flex-1">
                    {activeStudentMetrics?.cls?.name || 'Não alocado em turma regular'}
                  </span>
                </div>
                <div className="col-span-4 flex items-baseline gap-2 justify-end">
                  <span className="text-[9pt] font-bold uppercase tracking-wider text-slate-500">Situação:</span>
                  <span className={cn(
                    "font-extrabold text-[9.5pt] uppercase tracking-wide",
                    activeStudent.status && activeStudent.status.toLowerCase() !== 'ativo'
                      ? "text-rose-800"
                      : "text-slate-900"
                  )}>
                    {activeStudent.status && activeStudent.status.toLowerCase() !== 'ativo'
                      ? (activeStudent.status.toLowerCase() === 'inativo'
                          ? 'INATIVO'
                          : `INATIVO (${activeStudent.status.toUpperCase()})`)
                      : (activeStudent.status || 'ATIVO')}
                  </span>
                </div>
              </div>

              {activeStudent.status && activeStudent.status.toLowerCase() !== 'ativo' && (() => {
                const printReasonText = activeStudent.inactivation_reason || activeStudent.observations?.match(/\[INATIVACAO_MOTIVO:([\s\S]*?)\]/)?.[1]?.trim() || '';
                return (
                  <div className="pt-1.5 mt-1 border-t border-rose-200 bg-rose-50/50 px-2.5 py-1.5 rounded space-y-0.5 text-[8.5pt]">
                    <div className="flex items-center justify-between gap-4">
                      <span className="font-black uppercase tracking-wider text-rose-900">
                        Registro de Inativação
                      </span>
                      <span className="font-bold text-slate-800">
                        Data de Inativação:{' '}
                        <span className="font-mono font-black">
                          {activeStudent.inactivation_date ? formatDateForDisplay(activeStudent.inactivation_date) : 'Não informada'}
                        </span>
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1.5 text-slate-900">
                      <span className="font-bold uppercase text-[8pt] text-slate-700 shrink-0">Motivo / Observação:</span>
                      <span className="font-semibold">{printReasonText || 'Não informado'}</span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* CONTROLE DE FREQUÊNCIA COM IDENTIFICAÇÃO POR SEMESTRE */}
            <div className="mb-5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1 mb-2.5">
                <h3 className="font-extrabold uppercase text-[10.5pt] tracking-wider text-slate-900">
                  Controle de Frequência
                </h3>
                <span className="text-[8.5pt] font-semibold text-slate-500 uppercase tracking-wide">
                  Limite de faltas: {academicParams.absence_limit_percentage || 25}%
                </span>
              </div>

              <table className="w-full text-left border-collapse text-[9pt]">
                <thead>
                  <tr className="bg-slate-100/80 uppercase text-[8pt] font-extrabold text-slate-700 border-b border-slate-300">
                    <th className="py-1.5 px-3">Período / Semestre</th>
                    <th className="py-1.5 px-3 text-center">Aulas Presenciais</th>
                    <th className="py-1.5 px-3 text-center">Faltas Registradas</th>
                    <th className="py-1.5 px-3 text-center">Assiduidade (%)</th>
                    <th className="py-1.5 px-3 text-right">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {/* 1º Semestre */}
                  <tr className="hover:bg-slate-50/50">
                    <td className="py-2 px-3 font-bold text-slate-800">
                      1º Semestre
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-semibold text-slate-700">
                      {activeStudentMetrics.sem1.presences}
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-semibold text-slate-700">
                      {activeStudentMetrics.sem1.absences}
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-bold text-slate-900">
                      {activeStudentMetrics.sem1.pct !== null ? `${activeStudentMetrics.sem1.pct}%` : '---'}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-[8.5pt] uppercase tracking-wide">
                      {activeStudentMetrics.sem1.total > 0
                        ? activeStudentMetrics.sem1.isApproved
                          ? <span className="text-slate-800">Regular</span>
                          : <span className="text-rose-700">Excesso Faltas</span>
                        : <span className="text-slate-400">---</span>}
                    </td>
                  </tr>

                  {/* 2º Semestre */}
                  <tr className="hover:bg-slate-50/50">
                    <td className="py-2 px-3 font-bold text-slate-800">
                      2º Semestre
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-semibold text-slate-700">
                      {activeStudentMetrics.sem2.presences}
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-semibold text-slate-700">
                      {activeStudentMetrics.sem2.absences}
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-bold text-slate-900">
                      {activeStudentMetrics.sem2.pct !== null ? `${activeStudentMetrics.sem2.pct}%` : '---'}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-[8.5pt] uppercase tracking-wide">
                      {activeStudentMetrics.sem2.total > 0
                        ? activeStudentMetrics.sem2.isApproved
                          ? <span className="text-slate-800">Regular</span>
                          : <span className="text-rose-700">Excesso Faltas</span>
                        : <span className="text-slate-400">---</span>}
                    </td>
                  </tr>

                  {/* Total Anual / Acumulado */}
                  <tr className="bg-slate-50 font-bold border-t border-slate-300">
                    <td className="py-2 px-3 uppercase text-[8.5pt] font-black text-slate-900">
                      Total Acumulado
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-black text-slate-900">
                      {activeStudentMetrics.presences}
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-black text-slate-900">
                      {activeStudentMetrics.absences}
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-black text-[9.5pt] text-slate-900">
                      {activeStudentMetrics.presences === 0 && activeStudentMetrics.absences === 0
                        ? '---'
                        : `${Math.round(activeStudentMetrics.presencePercentage ?? 0)}%`}
                    </td>
                    <td className="py-2 px-3 text-right font-black text-[8.5pt] uppercase tracking-wide">
                      {activeStudentMetrics.presences === 0 && activeStudentMetrics.absences === 0 ? (
                        <span className="text-slate-400 font-medium">---</span>
                      ) : activeStudentMetrics.isAttendanceApproved ? (
                        <span className="text-slate-900">Regular</span>
                      ) : (
                        <span className="text-rose-700">Excesso Faltas</span>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* CONTROLE ACADÊMICO POR DISCIPLINAS COM SEPARAÇÃO POR SEMESTRE */}
            <div className="mb-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1 mb-2.5">
                <h3 className="font-extrabold uppercase text-[10.5pt] tracking-wider text-slate-900">
                  Controle Acadêmico por Disciplinas
                </h3>
                <span className="text-[8.5pt] font-semibold text-slate-500 uppercase tracking-wide">
                  Média Mínima para Aprovação: {academicParams.approval_grade?.toFixed(1) || '7.0'}
                </span>
              </div>
              
              <table className="w-full text-left border-collapse text-[9pt]">
                <thead>
                  <tr className="bg-slate-100/80 uppercase text-[8pt] font-extrabold text-slate-700 border-b border-slate-300">
                    <th className="py-1.5 px-3 w-28">Período</th>
                    <th className="py-1.5 px-3 w-20">Código</th>
                    <th className="py-1.5 px-3">Disciplina</th>
                    <th className="py-1.5 px-3 text-center w-28">Nota Final</th>
                    <th className="py-1.5 px-3 text-right w-28">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeStudentMetrics.subjectRecords.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400 font-bold uppercase text-[9pt]">
                        Nenhuma disciplina ou aproveitamento lançado.
                      </td>
                    </tr>
                  ) : (
                    activeStudentMetrics.subjectRecords.map((rec, rIdx) => {
                      let situation = 'S/ Nota';
                      let situationClass = 'text-slate-400';
                      if (rec.grade !== null) {
                        if (rec.grade >= academicParams.approval_grade) {
                          situation = 'Aprovado';
                          situationClass = 'text-slate-900 font-black';
                        } else if (rec.grade >= (academicParams.recovery_grade ?? 4.9)) {
                          situation = 'Recuperação';
                          situationClass = 'text-amber-700 font-bold';
                        } else {
                          situation = 'Reprovado';
                          situationClass = 'text-rose-700 font-black';
                        }
                      }
                      return (
                        <tr key={`ficha-print-${rec.subject.id || rec.subject.code || rIdx}-${rIdx}`} className="hover:bg-slate-50/50">
                          <td className="py-2 px-3 font-semibold text-[8.5pt] text-slate-600 uppercase tracking-wide">
                            {rec.semester}
                          </td>
                          <td className="py-2 px-3 font-mono font-semibold text-slate-600 text-[8.5pt]">
                            {rec.subject.code || '---'}
                          </td>
                          <td className="py-2 px-3 font-bold text-slate-900 uppercase">
                            {rec.subject.name}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-center text-[9.5pt] text-slate-900">
                            {rec.grade !== null ? rec.grade.toFixed(1).replace('.', ',') : '---'}
                          </td>
                          <td className={`py-2 px-3 text-right uppercase text-[8.5pt] tracking-wider ${situationClass}`}>
                            {situation}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* STANDARD FOOTER POSITIONED AT THE BOTTOM OF THE PAGE */}
          <div className="pt-3 border-t border-slate-300 mt-auto text-[8pt] leading-tight text-slate-600 font-sans">
            <div className="grid grid-cols-12 gap-4 items-start text-left">
              <div className="col-span-7 space-y-0.5">
                <p className="font-extrabold uppercase tracking-wider text-slate-800">Endereço:</p>
                <p className="font-medium uppercase">{institution?.address || 'Avenida Vênus, 195 - Itapegica - Guarulhos-SP'}</p>
                <p className="font-medium inline-flex items-center gap-1">
                  <span>Telefone: {institution?.phone || '(11) 2421-2935'}</span>
                  {isInstitutionPhoneWhatsapp(institution) && <FooterWhatsAppIcon />}
                </p>
              </div>
              <div className="col-span-5 text-right space-y-0.5">
                <p className="font-extrabold uppercase tracking-wider text-slate-800">Atendimento Secretaria:</p>
                <p className="font-medium uppercase whitespace-pre-line">{institution?.secretary || 'De Quarta à Sexta-feira das 14h às 18h'}</p>
                <p className="font-medium lowercase">{institution?.email?.toLowerCase() || 'edm@diocesedeguarulhos.org.br'}</p>
              </div>
            </div>
          </div>
          
        </div>
      )}

    </div>
  );
}
