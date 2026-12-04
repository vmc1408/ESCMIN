import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { 
  BarChart3, 
  Printer, 
  FileDown, 
  RefreshCw, 
  Search, 
  TrendingUp, 
  Users, 
  GraduationCap, 
  CreditCard,
  Calendar,
  Filter,
  Download,
  X,
  CheckCircle2,
  AlertCircle,
  FileText,
  PieChart as PieChartIcon,
  Activity,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  Layers,
  Target,
  Clock,
  Briefcase,
  BookOpen,
  DollarSign,
  UserCheck,
  Building2,
  Award,
  BarChart,
  LayoutDashboard,
  CalendarDays,
  ShieldCheck,
  UserMinus,
  Sparkles,
  ChevronDown,
  School,
  Info,
  Trash2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown
} from 'lucide-react';
import { 
  BarChart as ReBarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell,
  PieChart,
  Pie,
  LineChart,
  Line,
  AreaChart,
  Area,
  Legend,
  TooltipProps
} from 'recharts';
import { formatCurrency, cn, DATE_INPUT_MIN, DATE_INPUT_MAX, isValidDateString, sanitizeDateInput, formatSubjectDisplayName, filterStudentsForClass, isStudentActive, isStudentInClass, formatRegistrationNumber, normalizeClass, normalizeSubject, getClassSubjects, matchesStudentSearch, isInstitutionPhoneWhatsapp, mergeClassStudentsWithHistory, getInactiveStudentTag, formatStudentDisplayName } from '../lib/utils';
import { PageHeader } from '../components/PageHeader';
import { fetchAll, fetchQuery, fetchById, saveData, deleteData } from '../lib/database';
import { drawPdfWhatsAppIcon } from '../lib/pdfReportHelper';
import { financialService } from '../services/financialService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format, subMonths, startOfMonth, endOfMonth, isWithinInterval, parseISO, isSameMonth, startOfYear } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Student, Class, PixTransaction, Teacher, Subject, AcademicParameters } from '../types';
import { useSearchParams } from 'react-router-dom';
import { useUnits } from '../contexts/UnitContext';
import { isItemInUnit, getItemUnitId, isTeacherAssignedToUnit } from '../lib/unitService';
import { UnitConflictBanner } from '../components/UnitConflictBanner';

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

const getCertificateTitle = (type: string) => {
  if (type === 'participação') return 'CERTIFICADO DE CONCLUSÃO DE CURSO';
  if (type === 'honra') return 'DIPLOMA';
  return 'CERTIFICADO DE CONCLUSÃO';
};

const renderCertificateInnerContent = (
  type: string,
  studentName: string,
  courseName: string,
  issuanceDate: string,
  institution: any
) => {
  const institutionName = institution?.name || 'Escola Católica de Teologia';
  const institutionLocation = institution?.city_uf || 'Guarulhos/SP';

  if (type === 'participação') {
    // Modelo Solene para Formação Teológica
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
    // Modelo Tradicional de Diploma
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

  // Modelo CERTIFICADO DE CONCLUSÃO (Teológico Simples)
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

const getCertificateBorderClassName = (type: string) => {
  if (type === 'participação') {
    // Modelo Solene: elegant thin solid border in deep classical black
    return "border-[5px] border-black p-8 flex-[1_1_0%] flex flex-col justify-between h-full box-border relative";
  }
  if (type === 'honra') {
    // Modelo Tradicional de Diploma: premium distinct black border frame
    return "border-[8px] border-black p-8 flex-[1_1_0%] flex flex-col justify-between h-full box-border relative";
  }
  // Modelo Certificado de Conclusão: classic double border in black
  return "border-[6px] border-double border-black p-8 flex-[1_1_0%] flex flex-col justify-between h-full box-border relative";
};

const renderCertificateDecorations = (type: string) => {
  if (type === 'participação') {
    return (
      <>
        {/* Elegant thin inner black frame with nested fine lines */}
        <div className="absolute inset-1.5 border border-black/50 pointer-events-none" />
        <div className="absolute inset-3 border border-black/20 pointer-events-none" />
        {/* Artistic Corner Ornaments (L-shapes) */}
        <div className="absolute top-4 left-4 w-8 h-8 border-t-[2px] border-l-[2px] border-black pointer-events-none" />
        <div className="absolute top-4 right-4 w-8 h-8 border-t-[2px] border-r-[2px] border-black pointer-events-none" />
        <div className="absolute bottom-4 left-4 w-8 h-8 border-b-[2px] border-l-[2px] border-black pointer-events-none" />
        <div className="absolute bottom-4 right-4 w-8 h-8 border-b-[2px] border-r-[2px] border-black pointer-events-none" />
        {/* Subtle decorative inner corner brackets */}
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
        {/* Elite multi-layered academic diploma frame all in deep black */}
        <div className="absolute inset-1 border-[2px] border-white pointer-events-none" />
        <div className="absolute inset-1.5 border border-black pointer-events-none" />
        <div className="absolute inset-3.5 border border-black/30 pointer-events-none" />
        {/* Sophisticated black certificate corner stars/blocks */}
        <div className="absolute top-4 left-4 w-2.5 h-2.5 bg-black pointer-events-none rotate-45" />
        <div className="absolute top-4 right-4 w-2.5 h-2.5 bg-black pointer-events-none rotate-45" />
        <div className="absolute bottom-4 left-4 w-2.5 h-2.5 bg-black pointer-events-none rotate-45" />
        <div className="absolute bottom-4 right-4 w-2.5 h-2.5 bg-black pointer-events-none rotate-45" />
      </>
    );
  }
  // Modelo Certificado de Conclusão: classic black double line with elegant minimalist modern corners
  return (
    <>
      <div className="absolute inset-1 border border-black/30 pointer-events-none" />
      <div className="absolute inset-2.5 border border-black/10 pointer-events-none" />
      {/* Corner crosshairs for a perfect engineered blueprint layout */}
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

const getStudentName = (cert: any, studentsList: any[]) => {
  if (!cert) return '';
  if (cert.student_name && cert.student_name.trim()) return cert.student_name;
  const found = studentsList.find(s => s.id === cert.student_id);
  return found ? found.name : 'Estudante';
};

type ReportCategory = 'dashboard' | 'financial' | 'academic' | 'operational' | 'attendance';

export function Reports() {
  const [loading, setLoading] = useState(true);
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as ReportCategory | null;
  const initialCategory = (tabParam && ['dashboard', 'financial', 'academic', 'operational', 'attendance'].includes(tabParam))
    ? tabParam
    : 'dashboard';
  const [activeCategory, setActiveCategory] = useState<ReportCategory>(initialCategory);

  useEffect(() => {
    if (tabParam && ['dashboard', 'financial', 'academic', 'operational', 'attendance'].includes(tabParam)) {
      if (activeCategory !== tabParam) {
        setActiveCategory(tabParam);
      }
    }
  }, [tabParam, activeCategory]);

  const [institution, setInstitution] = useState<any>(null);
  const [academicParams, setAcademicParams] = useState<AcademicParameters>({
    approval_grade: 7.0,
    recovery_grade: 5.0,
    failure_grade: 4.9,
    absence_limit_percentage: 25,
    updated_at: ''
  });
  const [notification, setNotification] = useState<{ type: 'success' | 'error', message: string } | null>(null);

  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(
      () => setNotification(null),
      notification.type === 'error' ? 5000 : 3500
    );
    return () => clearTimeout(timer);
  }, [notification]);

  // Unit Context
  const { selectedUnitId, selectedUnit, activeUnits, getUnitName } = useUnits();

  // Data States
  const [students, setStudents] = useState<Student[]>([]);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [pixTransactions, setPixTransactions] = useState<PixTransaction[]>([]);
  const [revenueData, setRevenueData] = useState<any[]>([]);
  const [attendanceData, setAttendanceData] = useState<any[]>([]);
  const [totalClassDays, setTotalClassDays] = useState(0);

  // Scoped lists based on active unit
  const scopedClasses = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return classes;
    return classes.filter(c => isItemInUnit(getItemUnitId(c), selectedUnitId, activeUnits));
  }, [classes, selectedUnitId, activeUnits]);

  const scopedStudents = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return students;
    return students.filter(s => {
      const studentClass = classes.find(c => c.id === s.class_id);
      const studentUnit = getItemUnitId(s) || (studentClass ? getItemUnitId(studentClass) : 'matriz');
      return isItemInUnit(studentUnit, selectedUnitId, activeUnits);
    });
  }, [students, classes, selectedUnitId, activeUnits]);

  const scopedTeachers = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return teachers;
    return teachers.filter(t => isTeacherAssignedToUnit(t, selectedUnitId, activeUnits, classes));
  }, [teachers, selectedUnitId, activeUnits, classes]);

  const scopedPixTransactions = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return pixTransactions;
    const scopedStudentIds = new Set(scopedStudents.map(s => s.id));
    return pixTransactions.filter(p => {
      if (p.unit_id) {
        return isItemInUnit(p.unit_id, selectedUnitId, activeUnits);
      }
      if (p.matched_student_id) {
        return scopedStudentIds.has(p.matched_student_id);
      }
      return false;
    });
  }, [pixTransactions, scopedStudents, selectedUnitId, activeUnits]);

  // New states for Diário de Classe & Certificados
  const [selectedDiarioClass, setSelectedDiarioClass] = useState<string>('');
  const [diarioSearch, setDiarioSearch] = useState<string>('');
  const [diarioSort, setDiarioSort] = useState<{ key: string; subId?: string; direction: 'asc' | 'desc' } | null>({ key: 'student', direction: 'asc' });
  const [dbGrades, setDbGrades] = useState<any[]>([]);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [certificates, setCertificates] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('all');
  const [printList, setPrintList] = useState<any[] | null>(null);
  const [issuingStudent, setIssuingStudent] = useState<any | null>(null);

  useEffect(() => {
    if (printList && printList.length > 0) {
      const timer = setTimeout(() => {
        window.print();
        setPrintList(null);
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [printList]);
  const [viewingCertificate, setViewingCertificate] = useState<any | null>(null);
  const [printFormStudentId, setPrintFormStudentId] = useState<string>('single');
  const [printFormCourse, setPrintFormCourse] = useState<string>('');
  const [printFormType, setPrintFormType] = useState<'conclusão' | 'participação' | 'honra'>('conclusão');
  const [printFormDate, setPrintFormDate] = useState<string>('');

  useEffect(() => {
    if (viewingCertificate) {
      const activeClassObj = classes.find(c => c.id === selectedDiarioClass);
      setPrintFormStudentId('single');
      setPrintFormCourse(viewingCertificate.course || `${activeClassObj?.name || 'Curso Conciliar'}`);
      setPrintFormType(viewingCertificate.type || 'conclusão');
      setPrintFormDate(viewingCertificate.issuance_date || new Date().toISOString().split('T')[0]);
    }
  }, [viewingCertificate, selectedDiarioClass, classes]);

  const [isSubmittingCert, setIsSubmittingCert] = useState(false);
  const [certificateForm, setCertificateForm] = useState({
    course: '',
    type: 'conclusão' as 'conclusão' | 'participação' | 'honra',
    issuance_date: new Date().toISOString().split('T')[0]
  });

  // Filter States
  const [teacherStatusFilter, setTeacherStatusFilter] = useState<'Ativo' | 'Inativo' | 'Todos'>('Ativo');
  const [teacherSubjectFilter, setTeacherSubjectFilter] = useState<string>('all');
  const [teacherSortBy, setTeacherSortBy] = useState<'name' | 'code' | 'subject'>('name');
  const [classStatusFilter, setClassStatusFilter] = useState<'Ativo' | 'Inativo' | 'Todos'>('Ativo');
  const [subjectStatusFilter, setSubjectStatusFilter] = useState<'Ativo' | 'Inativo' | 'Todos'>('Ativo');
  const [subjectSemesterFilter, setSubjectSemesterFilter] = useState<string>('Todos');
  
  const [academicYearFilter, setAcademicYearFilter] = useState<string>('Todos');
  
  const [stats, setStats] = useState({
    totalStudents: 0,
    activeStudents: 0,
    inactiveStudents: 0,
    concludedStudents: 0,
    totalTeachers: 0,
    activeTeachers: 0,
    totalClasses: 0,
    totalPixAmount: 0,
    matchedPix: 0,
    revenueGrowth: 0,
    efficiency: 0,
    studentGrowth: 0,
    occupancyRate: 0,
    pixCount: 0
  });

  // Clear selectedDiarioClass if not present in scopedClasses
  useEffect(() => {
    if (selectedDiarioClass && scopedClasses.length > 0) {
      const exists = scopedClasses.some(c => c.id === selectedDiarioClass);
      if (!exists) {
        setSelectedDiarioClass('');
      }
    }
  }, [selectedUnitId, scopedClasses, selectedDiarioClass]);

  // Dynamically update stats based on scoped data
  useEffect(() => {
    const sData = scopedStudents;
    const pData = scopedPixTransactions;
    const cData = scopedClasses;
    const tData = scopedTeachers;

    const activeTotal = sData.filter(s => isStudentActive(s)).length;
    const totalAmount = pData.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
    const matchedCount = pData.filter(p => p.status === 'matched').length;

    const activeClasses = cData.filter(c => !c.status || c.status === 'Ativo' || String(c.status).toLowerCase() === 'ativo');
    const studentsInActiveClasses = sData.filter(s => 
      isStudentActive(s) && 
      activeClasses.some(ac => isStudentInClass(s, ac.id, enrollments))
    ).length;

    const occupancyRate = activeClasses.length > 0 ? Math.round((studentsInActiveClasses / (activeClasses.length * 30)) * 100) : 0;

    setStats(prev => ({
      ...prev,
      totalStudents: sData.length,
      activeStudents: activeTotal,
      inactiveStudents: sData.filter(s => !isStudentActive(s)).length,
      concludedStudents: sData.filter(s => String(s.status).toLowerCase().includes('conclu')).length,
      totalTeachers: tData.length,
      activeTeachers: tData.filter(t => t.status !== 'Inativo').length,
      totalClasses: activeClasses.length,
      totalPixAmount: totalAmount,
      matchedPix: matchedCount,
      occupancyRate: Math.min(occupancyRate, 100),
      pixCount: pData.length,
      efficiency: pData.length > 0 ? Math.round((matchedCount / pData.length) * 100) : 0
    }));
  }, [scopedStudents, scopedClasses, scopedTeachers, scopedPixTransactions]);

  useEffect(() => {
    fetchInitialData();
    fetchInstitution();
    fetchAcademicParams();
  }, []);

  const fetchAcademicParams = async () => {
    try {
      const data = await fetchAll('academic_parameters', '*', '');
      if (data && data.length > 0) {
        setAcademicParams(data[0] as AcademicParameters);
      }
    } catch (e) {
      console.error('Error fetching academic params:', e);
    }
  };

  const handleDeleteCertificate = async (certificateId: string, studentName: string) => {
    if (!window.confirm(`Deseja realmente desfazer/excluir o diploma gerado para ${studentName}?`)) {
      return;
    }
    try {
      await deleteData('certificates', certificateId);
      setNotification({
        type: 'success',
        message: `Diploma de ${studentName} foi desfeito com sucesso!`
      });
      // Reload certificates list
      const certs = await fetchAll('certificates');
      setCertificates(certs || []);
    } catch (error) {
      console.error('Error deleting certificate:', error);
      setNotification({
        type: 'error',
        message: 'Falha ao desfazer diploma.'
      });
    }
  };

  const diarioClassResults = useMemo(() => {
    if (!selectedDiarioClass) return [];
    const classObj = classes.find(c => c.id === selectedDiarioClass);
    
    // Normalize class subject_ids
    let sIds: string[] = [];
    if (classObj) {
      if (Array.isArray(classObj.subject_ids)) {
        sIds = classObj.subject_ids;
      } else if (typeof classObj.subject_ids === 'string') {
        try {
          const parsed = JSON.parse(classObj.subject_ids);
          sIds = Array.isArray(parsed) ? parsed : [parsed];
        } catch (e) {
          sIds = classObj.subject_ids ? [classObj.subject_ids] : [];
        }
      } else if ((classObj as any).subject_id) {
        sIds = [(classObj as any).subject_id];
      }
    }

    const classSubjects = getClassSubjects(classObj, subjects, assessments, dbGrades, attendanceData);

    const diarioHistoryIds = new Set<string>();
    attendanceData.forEach(a => {
      if (a.class_id === selectedDiarioClass && a.student_id && a.status) diarioHistoryIds.add(String(a.student_id));
    });
    dbGrades.forEach(g => {
      if (g.class_id === selectedDiarioClass && g.student_id && g.value !== null && g.value !== undefined && g.value !== '') {
        diarioHistoryIds.add(String(g.student_id));
      }
    });

    const enrolledStudents = mergeClassStudentsWithHistory(scopedStudents, selectedDiarioClass, enrollments, diarioHistoryIds);

    // Calculations per student
    return enrolledStudents
      .map(student => {
        // 1. Attendance percentage
        const totalDays = totalClassDays > 0 ? totalClassDays : 33; // 33 is standard school days
        const studentAbsences = attendanceData.filter(a => a.student_id === student.id && a.class_id === selectedDiarioClass && a.status === 'F').length;
        const studentPresences = attendanceData.filter(a => a.student_id === student.id && a.class_id === selectedDiarioClass && a.status === 'P').length;
        const presencePercentage = totalDays > 0 ? Math.max(0, Math.min(100, Math.round((studentPresences / totalDays) * 100))) : 0;
        const maxAbsencesAllowed = Math.floor(totalDays * ((academicParams.absence_limit_percentage || 25) / 100));
        const isAttendanceApproved = studentAbsences <= maxAbsencesAllowed;

        // 2. Grades per subject
        const subjectGradesArray = classSubjects.map(sub => {
          const finalGradeRecord = dbGrades.find(g => 
            g.student_id === student.id && 
            g.class_id === selectedDiarioClass && 
            g.subject_id === sub.id && 
            g.period === 'Resultado Final'
          );

          let gradeValue: number | null = null;
          let isCalculated = false;

          if (finalGradeRecord && finalGradeRecord.value !== null && finalGradeRecord.value !== undefined && finalGradeRecord.value !== '') {
            gradeValue = typeof finalGradeRecord.value === 'string' 
              ? parseFloat(finalGradeRecord.value.replace(',', '.')) 
              : finalGradeRecord.value;
          } else {
            // Compute average dynamically
            const subAssessments = assessments.filter(a => a.class_id === selectedDiarioClass && a.subject_id === sub.id);
            const subAssessmentIds = subAssessments.map(a => a.id);
            const subAssessmentTitles = subAssessments.map(a => a.title);

            const studentSubGrades = dbGrades.filter(g => 
              g.student_id === student.id && 
              g.class_id === selectedDiarioClass && 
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
              isCalculated = true;
            }
          }

          const minApp = academicParams.approval_grade || 7.0;
          const minRec = academicParams.recovery_grade !== undefined && academicParams.recovery_grade !== null
            ? academicParams.recovery_grade
            : 5.0;
          const isApproved = gradeValue !== null && gradeValue >= minApp;
          const isDirectFail = gradeValue !== null && gradeValue < minRec;

          return {
            subjectId: sub.id,
            subjectName: sub.name,
            grade: gradeValue,
            isCalculated,
            isApproved,
            isDirectFail
          };
        });

        // Determine Final Status
        let finalStatus: 'Aprovado' | 'Recuperação' | 'Reprovado' | 'Pendente' = 'Aprovado';
        const hasMissingGrades = subjectGradesArray.some(sg => sg.grade === null);
        const hasDirectFailSubject = subjectGradesArray.some(sg => sg.isDirectFail);
        const minApp = academicParams.approval_grade || 7.0;

        if (!isAttendanceApproved) {
          finalStatus = 'Reprovado';
        } else if (hasDirectFailSubject) {
          finalStatus = 'Reprovado';
        } else if (hasMissingGrades) {
          finalStatus = 'Pendente';
        } else {
          const failedCount = subjectGradesArray.filter(sg => sg.grade !== null && sg.grade < minApp).length;
          if (failedCount > 0) {
            finalStatus = failedCount <= 2 ? 'Recuperação' : 'Reprovado';
          }
        }

        // Check if certificate issued
        const studentCertificate = certificates.find(cert => 
          cert.student_id === student.id && 
          (cert.type === 'conclusão' || cert.course.includes(classObj?.name || ''))
        );

        return {
          student,
          absences: studentAbsences,
          presencePercentage,
          isAttendanceApproved,
          subjectGrades: subjectGradesArray,
          finalStatus,
          certificate: studentCertificate
        };
      });
  }, [selectedDiarioClass, classes, students, enrollments, totalClassDays, attendanceData, dbGrades, assessments, academicParams, certificates, subjects]);

  const handlePrintSelectedFromForm = () => {
    if (!viewingCertificate) return;
    if (!printFormDate || !isValidDateString(printFormDate)) {
      setNotification({
        type: 'error',
        message: 'Data do documento inválida. Informe uma data real com ano entre 1900 e 2100.'
      });
      return;
    }

    const classObj = classes.find(c => c.id === selectedDiarioClass);
    const approvedResults = diarioClassResults.filter(r => r.finalStatus === 'Aprovado');

    if (printFormStudentId === 'all') {
      if (approvedResults.length === 0) {
        setNotification({
          type: 'error',
          message: 'Nenhum estudante aprovado nesta turma para imprimir.'
        });
        return;
      }

      const tempCerts = approvedResults.map(res => {
        const existingCert = certificates.find(cert => 
          cert.student_id === res.student.id && 
          (cert.type === printFormType || cert.course.includes(classObj?.name || ''))
        );

        return {
          id: existingCert?.id || `temp-${res.student.id}`,
          student_id: res.student.id,
          student_name: res.student.name,
          type: printFormType,
          course: printFormCourse,
          issuance_date: printFormDate,
          verification_code: existingCert?.verification_code || `PREVIEW-${Math.random().toString(36).substring(2, 6).toUpperCase()}`
        };
      });

      setPrintList(tempCerts);
    } else {
      const studentId = printFormStudentId === 'single' ? viewingCertificate.student_id : printFormStudentId;
      const targetStudentRes = diarioClassResults.find(r => r.student.id === studentId);
      const studentName = targetStudentRes?.student.name || viewingCertificate.student_name;

      const certToPrint = {
        id: viewingCertificate.id || `temp-${studentId}`,
        student_id: studentId,
        student_name: studentName,
        type: printFormType,
        course: printFormCourse,
        issuance_date: printFormDate,
        verification_code: viewingCertificate.verification_code || `PREVIEW-${Math.random().toString(36).substring(2, 6).toUpperCase()}`
      };

      setPrintList([certToPrint]);
    }
  };

  const handlePrintPreviewFromForm = () => {
    if (!certificateForm.issuance_date || !isValidDateString(certificateForm.issuance_date)) {
      setNotification({
        type: 'error',
        message: 'Data do documento inválida. Informe uma data real com ano entre 1900 e 2100.'
      });
      return;
    }
    const classObj = classes.find(c => c.id === selectedDiarioClass);
    const approvedResults = diarioClassResults.filter(r => r.finalStatus === 'Aprovado');

    if (selectedStudentId === 'all') {
      if (approvedResults.length === 0) {
        setNotification({
          type: 'error',
          message: 'Nenhum estudante aprovado nesta turma para imprimir certificados.'
        });
        return;
      }

      const eligibleApprovedResults = [];
      for (const res of approvedResults) {
        if (certificateForm.type === 'honra') {
          let yearsCompleted = 0;
          const studentObj = res.student;
          if (studentObj.start_date) {
            let startYearStr = '';
            if (studentObj.start_date.includes('/')) {
              startYearStr = studentObj.start_date.split('/').pop() || '';
            } else if (studentObj.start_date.includes('-')) {
              startYearStr = studentObj.start_date.split('-')[0] || '';
            }
            const startYear = parseInt(startYearStr, 10);
            const issuanceYear = new Date(certificateForm.issuance_date).getFullYear();
            if (!isNaN(startYear) && !isNaN(issuanceYear)) {
              yearsCompleted = issuanceYear - startYear;
            }
          }

          const completedDisciplines = dbGrades.filter(g => 
            g.student_id === studentObj.id && 
            g.period === 'Resultado Final' && 
            g.value !== null && g.value !== undefined && g.value !== '' &&
            (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) >= (academicParams.approval_grade || 7.0)
          ).length;

          const studentClass = classes.find(c => c.id === studentObj.class_id);
          const isSpecialClass = studentClass?.is_special === true;
          const diplomaRequirementsMet = isSpecialClass 
            ? yearsCompleted >= 1 
            : (yearsCompleted >= 4 || completedDisciplines >= 16);

          if (diplomaRequirementsMet) {
            eligibleApprovedResults.push(res);
          }
        } else {
          eligibleApprovedResults.push(res);
        }
      }

      if (eligibleApprovedResults.length === 0) {
        setNotification({
          type: 'error',
          message: 'Nenhum estudante aprovado atende aos critérios do diploma nesta turma (mínimo 4 anos ou 16 disciplinas aprovadas).'
        });
        return;
      }

      const tempCerts = eligibleApprovedResults.map(res => {
        const existingCert = certificates.find(cert => 
          cert.student_id === res.student.id && 
          (cert.type === certificateForm.type || cert.course.includes(classObj?.name || ''))
        );

        return {
          id: existingCert?.id || `temp-${res.student.id}`,
          student_id: res.student.id,
          student_name: res.student.name,
          type: certificateForm.type,
          course: certificateForm.course,
          issuance_date: certificateForm.issuance_date,
          verification_code: existingCert?.verification_code || `PREVIEW-${Math.random().toString(36).substring(2, 6).toUpperCase()}`
        };
      });

      setPrintList(tempCerts);
    } else {
      const targetStudentRes = diarioClassResults.find(r => r.student.id === selectedStudentId);
      if (!targetStudentRes) {
        setNotification({
          type: 'error',
          message: 'Estudante selecionado não encontrado na lista.'
        });
        return;
      }

      if (targetStudentRes.finalStatus !== 'Aprovado') {
        setNotification({
          type: 'error',
          message: `Visualização bloqueada: Aluno está com o status de "${targetStudentRes.finalStatus}". Qualquer certificado ou diploma exige "Aprovado".`
        });
        return;
      }

      if (certificateForm.type === 'honra') {
        let yearsCompleted = 0;
        const studentObj = targetStudentRes.student;
        if (studentObj.start_date) {
          let startYearStr = '';
          if (studentObj.start_date.includes('/')) {
            startYearStr = studentObj.start_date.split('/').pop() || '';
          } else if (studentObj.start_date.includes('-')) {
            startYearStr = studentObj.start_date.split('-')[0] || '';
          }
          const startYear = parseInt(startYearStr, 10);
          const issuanceYear = new Date(certificateForm.issuance_date).getFullYear();
          if (!isNaN(startYear) && !isNaN(issuanceYear)) {
            yearsCompleted = issuanceYear - startYear;
          }
        }

        const completedDisciplines = dbGrades.filter(g => 
          g.student_id === studentObj.id && 
          g.period === 'Resultado Final' && 
          g.value !== null && g.value !== undefined && g.value !== '' &&
          (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) >= (academicParams.approval_grade || 7.0)
        ).length;

        const studentClass = classes.find(c => c.id === studentObj.class_id);
        const isSpecialClass = studentClass?.is_special === true;
        const diplomaRequirementsMet = isSpecialClass 
          ? yearsCompleted >= 1 
          : (yearsCompleted >= 4 || completedDisciplines >= 16);

        if (!diplomaRequirementsMet) {
          const requirementsMsg = isSpecialClass
            ? `O curso especial exige a conclusão de pelo menos 1 ano letivo (concluído: ${yearsCompleted}/1 ano).`
            : `Aluno possui ${yearsCompleted}/4 anos de curso e concluiu ${completedDisciplines}/16 disciplinas. O diploma exige 4 anos de curso OU 16 disciplinas cumpridas.`;
          setNotification({
            type: 'error',
            message: `Visualização de Diploma bloqueada! ${requirementsMsg}`
          });
          return;
        }
      }

      const existingCert = certificates.find(cert => 
        cert.student_id === targetStudentRes.student.id && 
        (cert.type === certificateForm.type || cert.course.includes(classObj?.name || ''))
      );

      const tempCert = {
        id: existingCert?.id || `temp-${targetStudentRes.student.id}`,
        student_id: targetStudentRes.student.id,
        student_name: targetStudentRes.student.name,
        type: certificateForm.type,
        course: certificateForm.course,
        issuance_date: certificateForm.issuance_date,
        verification_code: existingCert?.verification_code || `PREVIEW-${Math.random().toString(36).substring(2, 6).toUpperCase()}`
      };

      setPrintList([tempCert]);
    }
  };

  const handleIssueCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issuingStudent) return;
    if (!certificateForm.issuance_date || !isValidDateString(certificateForm.issuance_date)) {
      setNotification({
        type: 'error',
        message: 'Data do documento inválida. Informe uma data real com ano entre 1900 e 2100.'
      });
      return;
    }

    setIsSubmittingCert(true);
    try {
      const approvedResults = diarioClassResults.filter(r => r.finalStatus === 'Aprovado');

      if (selectedStudentId === 'all') {
        if (approvedResults.length === 0) {
          setNotification({
            type: 'error',
            message: 'Nenhum estudante aprovado nesta turma para emitir certificados.'
          });
          setIsSubmittingCert(false);
          return;
        }

        const eligibleApprovedResults = [];
        const excludedNames: string[] = [];

        for (const res of approvedResults) {
          if (certificateForm.type === 'honra') {
            let yearsCompleted = 0;
            const studentObj = res.student;
            if (studentObj.start_date) {
              let startYearStr = '';
              if (studentObj.start_date.includes('/')) {
                startYearStr = studentObj.start_date.split('/').pop() || '';
              } else if (studentObj.start_date.includes('-')) {
                startYearStr = studentObj.start_date.split('-')[0] || '';
              }
              const startYear = parseInt(startYearStr, 10);
              const issuanceYear = new Date(certificateForm.issuance_date).getFullYear();
              if (!isNaN(startYear) && !isNaN(issuanceYear)) {
                yearsCompleted = issuanceYear - startYear;
              }
            }

            const completedDisciplines = dbGrades.filter(g => 
              g.student_id === studentObj.id && 
              g.period === 'Resultado Final' && 
              g.value !== null && g.value !== undefined && g.value !== '' &&
              (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) >= (academicParams.approval_grade || 7.0)
            ).length;

            const studentClass = classes.find(c => c.id === studentObj.class_id);
            const isSpecialClass = studentClass?.is_special === true;
            const diplomaRequirementsMet = isSpecialClass 
              ? yearsCompleted >= 1 
              : (yearsCompleted >= 4 || completedDisciplines >= 16);

            if (diplomaRequirementsMet) {
              eligibleApprovedResults.push(res);
            } else {
              excludedNames.push(res.student.name);
            }
          } else {
            eligibleApprovedResults.push(res);
          }
        }

        if (eligibleApprovedResults.length === 0) {
          setNotification({
            type: 'error',
            message: 'Nenhum estudante aprovado atende aos critérios do diploma nesta turma (mínimo 4 anos ou 16 disciplinas aprovadas).'
          });
          setIsSubmittingCert(false);
          return;
        }

        const savedCerts = [];
        for (const res of eligibleApprovedResults) {
          const verificationCode = Math.random().toString(36).substring(2, 10).toUpperCase();
          const newDocId = crypto.randomUUID();

          const newCert = {
            id: newDocId,
            student_id: res.student.id,
            student_name: res.student.name,
            type: certificateForm.type,
            course: certificateForm.course,
            issuance_date: certificateForm.issuance_date,
            verification_code: verificationCode,
            user_id: 'default_manager',
            created_at: new Date().toISOString()
          };

          await saveData('certificates', newDocId, newCert);
          savedCerts.push(newCert);
        }

        const excludedMsg = excludedNames.length > 0 
          ? ` (${excludedNames.length} ignorados por requisitos pendentes de diploma)` 
          : '';

        setNotification({
          type: 'success',
          message: `${savedCerts.length} certificados registrados com sucesso!${excludedMsg}`
        });

        const certs = await fetchAll('certificates');
        setCertificates(certs || []);
        setIssuingStudent(null);
        setPrintList(savedCerts);
      } else {
        const targetStudentRes = diarioClassResults.find(r => r.student.id === selectedStudentId);
        if (!targetStudentRes) {
          throw new Error("Estudante selecionado não encontrado na lista.");
        }

        if (targetStudentRes.finalStatus !== 'Aprovado') {
          setNotification({
            type: 'error',
            message: `Emissão de certificado bloqueada: Aluno está com o status de "${targetStudentRes.finalStatus}".`
          });
          setIsSubmittingCert(false);
          return;
        }

        if (certificateForm.type === 'honra') {
          let yearsCompleted = 0;
          const studentObj = targetStudentRes.student;
          if (studentObj.start_date) {
            let startYearStr = '';
            if (studentObj.start_date.includes('/')) {
              startYearStr = studentObj.start_date.split('/').pop() || '';
            } else if (studentObj.start_date.includes('-')) {
              startYearStr = studentObj.start_date.split('-')[0] || '';
            }
            const startYear = parseInt(startYearStr, 10);
            const issuanceYear = new Date(certificateForm.issuance_date).getFullYear();
            if (!isNaN(startYear) && !isNaN(issuanceYear)) {
              yearsCompleted = issuanceYear - startYear;
            }
          }

          const completedDisciplines = dbGrades.filter(g => 
            g.student_id === studentObj.id && 
            g.period === 'Resultado Final' && 
            g.value !== null && g.value !== undefined && g.value !== '' &&
            (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) >= (academicParams.approval_grade || 7.0)
          ).length;

          const studentClass = classes.find(c => c.id === studentObj.class_id);
          const isSpecialClass = studentClass?.is_special === true;
          const diplomaRequirementsMet = isSpecialClass 
            ? yearsCompleted >= 1 
            : (yearsCompleted >= 4 || completedDisciplines >= 16);

          if (!diplomaRequirementsMet) {
            const requirementsMsg = isSpecialClass
              ? `O curso especial exige a conclusão de pelo menos 1 ano letivo (concluído: ${yearsCompleted}/1 ano).`
              : `O aluno possui atualmente ${yearsCompleted}/4 anos de curso e concluiu ${completedDisciplines}/16 disciplinas.`;
            setNotification({
              type: 'error',
              message: `Emissão de Diploma bloqueada! ${requirementsMsg}`
            });
            setIsSubmittingCert(false);
            return;
          }
        }

        const verificationCode = Math.random().toString(36).substring(2, 10).toUpperCase();
        const newDocId = crypto.randomUUID();

        const newCert = {
          id: newDocId,
          student_id: targetStudentRes.student.id,
          student_name: targetStudentRes.student.name,
          type: certificateForm.type,
          course: certificateForm.course,
          issuance_date: certificateForm.issuance_date,
          verification_code: verificationCode,
          user_id: 'default_manager',
          created_at: new Date().toISOString()
        };

        await saveData('certificates', newDocId, newCert);

        setNotification({
          type: 'success',
          message: `Certificado de ${certificateForm.type} registrado com sucesso para ${targetStudentRes.student.name}!`
        });

        const certs = await fetchAll('certificates');
        setCertificates(certs || []);
        setIssuingStudent(null);
        setViewingCertificate(newCert);
      }
    } catch (error) {
      console.error('Error saving diploma in Reports:', error);
      setNotification({
        type: 'error',
        message: 'Falha ao registrar certificado. Verifique sua conexão.'
      });
    } finally {
      setIsSubmittingCert(false);
    }
  };

  const fetchInstitution = async () => {
    try {
      const data = await financialService.getInstitutionSettings();
      if (data) {
        setInstitution(data);
      }
    } catch (e) {
      console.error('Error institution sync:', e);
    }
  };

  const fetchInitialData = async () => {
    setLoading(true);
    try {
      // 1. Fetch all data from Supabase via database utilities
      const [
        studentsData, 
        teachersData, 
        classesData, 
        subjectsData, 
        pixData, 
        attendancesData, 
        calendarData,
        gradesData,
        assessmentsData,
        certificatesData,
        enrollmentsData
      ] = await Promise.all([
        fetchAll('students'),
        fetchAll('teachers'),
        fetchAll('classes'),
        fetchAll('subjects'),
        financialService.getPixReconciliation(),
        fetchAll('attendances'),
        fetchQuery('calendar_events', [
          { field: 'type', operator: '==', value: 'class_day' }
        ]),
        fetchAll('grades'),
        fetchAll('assessments'),
        fetchAll('certificates'),
        fetchAll('enrollments').catch(() => [])
      ]);

      setDbGrades(gradesData || []);
      setAssessments(assessmentsData || []);
      setCertificates(certificatesData || []);

      const normalizedSubjects = (subjectsData || []).map((s: Subject) => normalizeSubject(s));

      const normalizedTeachers = (teachersData || []).map((t: Teacher) => {
        let normalized = { ...t };
        let sIds = normalized.subject_ids || [];
        
        if (typeof sIds === 'string' && (sIds as string).startsWith('{')) {
          sIds = (sIds as string).replace(/[{}]/g, '').split(',').filter(Boolean);
        }
        
        if ((!sIds || sIds.length === 0) && normalized.observations) {
          const match = normalized.observations.match(/\[SUBJECTS:(.+?)\]/);
          if (match && match[1]) {
            try { sIds = JSON.parse(match[1]); } catch (e) {}
          }
        }
        normalized.subject_ids = Array.isArray(sIds) ? sIds : [];
        return normalized;
      });

      const normalizedClasses = (classesData || []).map((cls: Class) => normalizeClass(cls, normalizedSubjects));

      const validClassIds = new Set((normalizedClasses || []).map((c: any) => c.id));
      const normalizedStudents = (studentsData || []).map((s: Student) => {
        const hasValidDirectClass = s.class_id && validClassIds.has(s.class_id);
        if (!hasValidDirectClass) {
          const activeEnr = (enrollmentsData || []).find((e: any) => 
            e.student_id === s.id && 
            (e.status || 'Ativo') === 'Ativo' && 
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
      setEnrollments(enrollmentsData || []);
      setTeachers(normalizedTeachers);
      setClasses(normalizedClasses);
      setSubjects(normalizedSubjects);
      setPixTransactions(pixData || []);
      setAttendanceData(attendancesData || []);
      setTotalClassDays(calendarData?.length || 0);

      // 3. Process Stats
      const sData = normalizedStudents;
      const pData = pixData || [];
      const cData = classesData || [];
      const tData = normalizedTeachers;
      const subData = normalizedSubjects;

      const activeTotal = sData.filter(s => s.status === 'Ativo' || !s.status).length;
      const totalAmount = pData.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
      const matchedCount = pData.filter(p => p.status === 'matched').length;

      // 3. Revenue Trend (Last 6 Months)
      const months = Array.from({ length: 6 }).map((_, i) => {
        const d = subMonths(new Date(), 5 - i);
        return {
          month: format(d, 'MMM', { locale: ptBR }),
          fullName: format(d, 'MMMM yyyy', { locale: ptBR }),
          amount: 0,
          date: d
        };
      });

      pData.forEach(p => {
        const pDate = parseISO(p.created_at || (p as any).date);
        months.forEach(m => {
          if (isWithinInterval(pDate, { start: startOfMonth(m.date), end: endOfMonth(m.date) })) {
            m.amount += Number(p.amount);
          }
        });
      });
      setRevenueData(months);

      // Growth Calculation
      const now = new Date();
      const lastMonth = subMonths(now, 1);
      const curMonthRev = months.find(m => isSameMonth(m.date, now))?.amount || 0;
      const prevMonthRev = months.find(m => isSameMonth(m.date, lastMonth))?.amount || 0;
      const growth = prevMonthRev > 0 ? ((curMonthRev - prevMonthRev) / prevMonthRev) * 100 : 0;

      // Real Student Growth
      const studentsNow = sData.filter(s => {
        const d = parseISO(s.created_at);
        return isSameMonth(d, now);
      }).length;
      const studentsPrev = sData.filter(s => {
        const d = parseISO(s.created_at);
        return isSameMonth(d, lastMonth);
      }).length;
      const studentGrowthRate = studentsPrev > 0 ? ((studentsNow - studentsPrev) / studentsPrev) * 100 : 0;

      const activeClasses = cData.filter(c => c.status === 'Ativo');
      const studentsInActiveClasses = sData.filter(s => 
        (s.status === 'Ativo' || !s.status) && 
        s.class_id && 
        activeClasses.some(ac => ac.id === s.class_id)
      ).length;

      const occupancyRate = activeClasses.length > 0 ? Math.round((studentsInActiveClasses / (activeClasses.length * 30)) * 100) : 0;

      setStats({
        totalStudents: sData.length,
        activeStudents: activeTotal,
        inactiveStudents: sData.filter(s => s.status === 'Inativo').length,
        concludedStudents: sData.filter(s => s.status === 'Concluído').length,
        totalTeachers: tData.length,
        activeTeachers: tData.filter(t => t.status !== 'Inativo').length,
        totalClasses: activeClasses.length,
        totalPixAmount: totalAmount,
        matchedPix: matchedCount,
        revenueGrowth: Number(growth.toFixed(1)),
        studentGrowth: Number(studentGrowthRate.toFixed(1)),
        occupancyRate: Math.min(occupancyRate, 100),
        pixCount: pData.length,
        efficiency: pData.length > 0 ? Math.round((matchedCount / pData.length) * 100) : 0
      });

    } catch (error) {
      console.error('Error fetching data:', error);
      setNotification({ type: 'error', message: 'Falha ao carregar dados dos relatórios.' });
    } finally {
      setLoading(false);
    }
  };

  // Filtered Data Memos for Reports
  const filteredTeachers = useMemo(() => {
    return scopedTeachers.filter(t => {
      const statusMatch = teacherStatusFilter === 'Todos' || (t as any).status === teacherStatusFilter || (teacherStatusFilter === 'Ativo' && !(t as any).status);
      const subjectMatch = teacherSubjectFilter === 'all' || (t.subject_ids || []).includes(teacherSubjectFilter);
      return statusMatch && subjectMatch;
    }).sort((a, b) => {
      if (teacherSortBy === 'code') return a.code.localeCompare(b.code);
      if (teacherSortBy === 'subject') {
        const subA = subjects.find(s => a.subject_ids?.includes(s.id))?.name || '';
        const subB = subjects.find(s => b.subject_ids?.includes(s.id))?.name || '';
        return subA.localeCompare(subB);
      }
      return a.name.localeCompare(b.name);
    });
  }, [scopedTeachers, teacherStatusFilter, teacherSubjectFilter, teacherSortBy, subjects]);

  const filteredSubjects = useMemo(() => {
    return subjects.filter(s => {
      const statusMatch = subjectStatusFilter === 'Todos' || (s.status || 'Ativo') === subjectStatusFilter;
      
      const sem = s.semester?.trim();
      const filterSem = subjectSemesterFilter.trim();

      const semesterMatch = subjectSemesterFilter === 'Todos' || 
        sem === filterSem ||
        (sem === '1º Semestre' && filterSem === '1º Sem.') ||
        (sem === '2º Semestre' && filterSem === '2º Sem.') ||
        (sem === '1º Sem.' && filterSem === '1º Semestre') ||
        (sem === '2º Sem.' && filterSem === '2º Semestre');
        
      return statusMatch && semesterMatch;
    });
  }, [subjects, subjectStatusFilter, subjectSemesterFilter]);

  const filteredClasses = useMemo(() => {
    const result = scopedClasses.filter(c => {
      const statusMatch = classStatusFilter === 'Todos' || (c.status || 'Ativo') === classStatusFilter;
      const yearMatch = academicYearFilter === 'Todos' || c.year === academicYearFilter;
      return statusMatch && yearMatch;
    });

    return [...result].sort((a, b) => {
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
  }, [scopedClasses, classStatusFilter, academicYearFilter]);

  const statusData = useMemo(() => [
    { name: 'Ativos', value: stats.activeStudents, color: '#10b981' },
    { name: 'Inativos', value: stats.inactiveStudents, color: '#f59e0b' },
    { name: 'Concluídos', value: stats.concludedStudents, color: '#3b82f6' }
  ], [stats]);

  const studentsByClass = useMemo(() => {
    const activeClasses = scopedClasses.filter(c => !c.status || c.status === 'Ativo' || String(c.status).toLowerCase() === 'ativo');
    const activeStudents = scopedStudents.filter(s => isStudentActive(s));
    
    const classStats = activeClasses.map(c => {
      const classActiveStudents = filterStudentsForClass(scopedStudents, c.id, enrollments, true);
      const count = classActiveStudents.length;
      return {
        id: c.id,
        code: c.code,
        name: c.name,
        period: c.period,
        count,
        percentage: stats.activeStudents > 0 ? Math.round((count / stats.activeStudents) * 100) : 0
      };
    });

    const activeClassIds = new Set(activeClasses.map(c => c.id));
    const unallocatedCount = activeStudents.filter(s => !s.class_id || !activeClassIds.has(s.class_id)).length;

    if (unallocatedCount > 0) {
      classStats.push({
        id: 'unallocated',
        code: 'S/T',
        name: 'Sem Turma / Não Alocado',
        period: '---' as any,
        count: unallocatedCount,
        percentage: stats.activeStudents > 0 ? Math.round((unallocatedCount / stats.activeStudents) * 100) : 0
      });
    }

    return [...classStats].sort((a, b) => {
      const isUnallocatedA = a.id === 'unallocated';
      const isUnallocatedB = b.id === 'unallocated';
      if (isUnallocatedA && !isUnallocatedB) return 1;
      if (!isUnallocatedA && isUnallocatedB) return -1;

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
  }, [scopedClasses, scopedStudents, enrollments, stats.activeStudents]);

  const recentPix = useMemo(() => {
    return scopedPixTransactions.map(p => ({
      ...p,
      student: scopedStudents.find(s => s.id === p.matched_student_id)
    })).slice(0, 15);
  }, [scopedPixTransactions, scopedStudents]);

  const generateReport = (type: ReportCategory, printOnly: boolean = false) => {
    try {
      const doc = new jsPDF();
      const pageWidth = doc.internal.pageSize.width;
      const pageHeight = doc.internal.pageSize.height;
      const margin = 14;
      const centerX = pageWidth / 2;
      let y = 14;

      // 1. Institutional Header
      let textStartX = margin;
      let logoWidth = 0;

      if (institution?.logo_url) {
        try { 
          doc.addImage(institution.logo_url, 'auto', margin, y, 20, 20); 
          logoWidth = 24;
        } catch (e) {
          // If logo fails, fallback smoothly
        }
      }
      
      textStartX = margin + logoWidth;

      doc.setTextColor(0, 23, 75);
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'bold');
      doc.text((institution?.diocese || 'DIOCESE DE GUARULHOS').toUpperCase(), textStartX, y + 4);

      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0, 23, 75);
      doc.text(institution?.name?.toUpperCase() || 'ESCMIN - GESTÃO ESCOLAR', textStartX, y + 11);
      
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text(institution?.subtitle?.toUpperCase() || 'SISTEMA DE GESTÃO ACADÊMICA E PASTORAL', textStartX, y + 16);

      // Top divider line
      doc.setDrawColor(0, 23, 75);
      doc.setLineWidth(0.6);
      doc.line(margin, y + 22, pageWidth - margin, y + 22);

      // Context Strip below Header Line (Unit & Emission Date)
      y += 27;
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(71, 85, 105);
      const activeUnitLabel = selectedUnitId && selectedUnitId !== 'all' 
        ? `POLO / UNIDADE: ${selectedUnit?.name?.toUpperCase() || 'UNIDADE ATIVA'}`
        : 'POLO / UNIDADE: TODAS AS UNIDADES (CONSOLIDADO GERAL)';
      doc.text(activeUnitLabel, margin, y);

      const emissionDateText = `EMISSÃO: ${format(new Date(), "dd/MM/yyyy 'às' HH:mm")}`;
      doc.setFont('helvetica', 'normal');
      doc.text(emissionDateText, pageWidth - margin, y, { align: 'right' });

      y += 8;

      // Document Title Box
      const titlesMap: Record<ReportCategory, { main: string; sub: string }> = {
        dashboard: {
          main: 'RELATÓRIO ESTRATÉGICO INSTITUCIONAL',
          sub: 'SUMÁRIO EXECUTIVO E INDICADORES CONSOLIDADOS DE DESEMPENHO'
        },
        financial: {
          main: 'RELATÓRIO FINANCEIRO DE CONTRIBUIÇÕES E CONCILIAÇÃO PIX',
          sub: 'AUDITORIA ANALÍTICA DE RECEBÍVEIS E TAXA DE CONCILIAÇÃO'
        },
        academic: {
          main: 'RELATÓRIO GERAL DE MATRÍCULAS E ALOCAÇÃO DE TURMAS',
          sub: 'MAPEAMENTO DE VAGAS, OCUPAÇÃO E RELAÇÃO NOMINAL DE ESTUDANTES'
        },
        attendance: {
          main: 'RELATÓRIO CONSOLIDADO DE FREQUÊNCIA E ASSIDUIDADE ESCOLAR',
          sub: 'ACOMPANHAMENTO DE DIAS LETIVOS, PRESENÇAS, FALTAS E ÍNDICES REGULAMENTARES'
        },
        operational: {
          main: 'RELATÓRIO DO CORPO DOCENTE E MATRIZ CURRICULAR',
          sub: 'ATRIBUIÇÃO DE AULAS, QUADRO DOCENTE E GRADE DE DISCIPLINAS'
        }
      };

      const currentReportMeta = titlesMap[type] || titlesMap.dashboard;

      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0, 23, 75);
      doc.text(currentReportMeta.main, centerX, y, { align: 'center' });

      y += 4.5;
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text(currentReportMeta.sub, centerX, y, { align: 'center' });

      y += 8;

      // CATEGORY-SPECIFIC DETAILED REPORT GENERATION

      // 1. DASHBOARD / ESTRATÉGICO
      if (type === 'dashboard') {
        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text('1. INDICADORES EXECUTIVOS CONSOLIDADOS (KPIS)', margin, y);

        const activeStudentPct = stats.totalStudents > 0 
          ? Math.round((stats.activeStudents / stats.totalStudents) * 100) 
          : 0;

        const matchedPixPct = stats.pixCount > 0 
          ? Math.round((stats.matchedPix / stats.pixCount) * 100) 
          : 0;

        const avgTicket = stats.pixCount > 0 ? stats.totalPixAmount / stats.pixCount : 0;
        const avgStudentsPerClass = stats.totalClasses > 0 ? Math.round(stats.activeStudents / stats.totalClasses) : 0;
        const studentTeacherRatio = stats.activeTeachers > 0 ? (stats.activeStudents / stats.activeTeachers).toFixed(1) : '0';

        autoTable(doc, {
          startY: y + 3,
          head: [['Dimensão de Gestão', 'Indicador Operacional', 'Valor / Métrica Apurada']],
          body: [
            ['Acadêmico', 'Total de Estudantes Cadastrados na Base', `${stats.totalStudents} alunos`],
            ['Acadêmico', 'Matrículas Ativas Vigentes', `${stats.activeStudents} alunos (${activeStudentPct}%)`],
            ['Acadêmico', 'Matrículas Inativas / Trancadas / Canceladas', `${stats.inactiveStudents} alunos`],
            ['Acadêmico', 'Estudantes com Conclusão Registrada', `${stats.concludedStudents} alunos`],
            ['Acadêmico', 'Turmas Ativas Ofertadas', `${stats.totalClasses} turmas`],
            ['Acadêmico', 'Taxa Geral de Ocupação', `${stats.occupancyRate}% da capacidade`],
            ['Financeiro', 'Arrecadação Total Pix (Acumulado)', formatCurrency(stats.totalPixAmount)],
            ['Financeiro', 'Volume de Lançamentos Pix Processados', `${stats.pixCount} transações`],
            ['Financeiro', 'Transações Conciliadas (Com Vínculo Aluno)', `${stats.matchedPix} (${matchedPixPct}%)`],
            ['Financeiro', 'Transações Pendentes de Conciliação', `${stats.pixCount - stats.matchedPix} transações`],
            ['Financeiro', 'Ticket Médio por Lançamento Pix', formatCurrency(avgTicket)],
            ['Operacional', 'Corpo Docente Ativo', `${stats.activeTeachers} de ${stats.totalTeachers} professores`],
            ['Operacional', 'Disciplinas Cadastradas na Matriz Curricular', `${subjects.length} disciplinas`],
            ['Operacional', 'Média de Estudantes por Turma Ativa', `${avgStudentsPerClass} alunos / turma`],
            ['Operacional', 'Relação Alunos Ativos por Docente Ativo', `${studentTeacherRatio} alunos / professor`]
          ],
          headStyles: { fillColor: [0, 23, 75], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
          styles: { fontSize: 7.5, cellPadding: 2, font: 'helvetica' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin },
          theme: 'grid'
        });

        y = (doc as any).lastAutoTable.finalY + 8;

        // Check page overflow
        if (y > pageHeight - 65) {
          doc.addPage();
          y = margin + 10;
        }

        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text('2. OCUPAÇÃO E DISTRIBUIÇÃO POR TURMA', margin, y);

        const classRows = studentsByClass.map(c => [
          c.code,
          c.name,
          c.period ? c.period.toUpperCase() : 'GERAL',
          c.count.toString(),
          `${c.percentage}%`
        ]);

        autoTable(doc, {
          startY: y + 3,
          head: [['Código', 'Turma / Unidade de Ensino', 'Período', 'Alunos Ativos', 'Representatividade %']],
          body: [
            ...classRows,
            ['TOTAL', `${studentsByClass.length} turmas listadas`, '---', stats.activeStudents.toString(), '100%']
          ],
          headStyles: { fillColor: [0, 23, 75], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
          styles: { fontSize: 7.5, cellPadding: 2, font: 'helvetica' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin },
          theme: 'grid'
        });

        y = (doc as any).lastAutoTable.finalY + 8;

        if (y > pageHeight - 65) {
          doc.addPage();
          y = margin + 10;
        }

        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text('3. AUDITORIA RECENTE DE CONTRIBUIÇÕES (PIX)', margin, y);

        const recentRows = recentPix.slice(0, 10).map((p, idx) => {
          let dateStr = '---';
          try {
            dateStr = format(parseISO(p.created_at || (p as any).date), 'dd/MM/yyyy HH:mm');
          } catch (e) {
            dateStr = (p as any).date || '---';
          }
          return [
            (idx + 1).toString(),
            dateStr,
            p.payer_name?.toUpperCase() || '---',
            (p as any).student?.name?.toUpperCase() || 'NÃO IDENTIFICADO',
            formatCurrency(p.amount),
            p.status === 'matched' ? 'CONCILIADO' : 'PENDENTE'
          ];
        });

        autoTable(doc, {
          startY: y + 3,
          head: [['#', 'Data/Hora', 'Pagador / Doador', 'Vínculo Aluno', 'Valor (R$)', 'Status']],
          body: recentRows.length > 0 ? recentRows : [['-', '-', 'Nenhuma contribuição registrada no escopo selecionado', '-', '-', '-']],
          headStyles: { fillColor: [0, 23, 75], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
          styles: { fontSize: 7.5, cellPadding: 2, font: 'helvetica' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin },
          theme: 'grid'
        });
      }

      // 2. FINANCIAL / FINANCEIRO
      if (type === 'financial') {
        const totalAmount = scopedPixTransactions.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
        const matchedTransactions = scopedPixTransactions.filter(p => p.status === 'matched');
        const pendingTransactions = scopedPixTransactions.filter(p => p.status !== 'matched');
        const matchedAmount = matchedTransactions.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
        const pendingAmount = pendingTransactions.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
        const efficiencyPct = scopedPixTransactions.length > 0 
          ? Math.round((matchedTransactions.length / scopedPixTransactions.length) * 100) 
          : 0;
        const avgTicket = scopedPixTransactions.length > 0 ? totalAmount / scopedPixTransactions.length : 0;

        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text('1. RESUMO EXECUTIVO DE ARRECADAÇÃO E CONCILIAÇÃO', margin, y);

        autoTable(doc, {
          startY: y + 3,
          head: [['Indicador Financeiro', 'Valor Consolidado', 'Detalhamento Operacional']],
          body: [
            ['Arrecadação Total Bruta (Pix)', formatCurrency(totalAmount), `100% da receita apurada no polo`],
            ['Total Conciliado com Alunos', formatCurrency(matchedAmount), `${matchedTransactions.length} transações identificadas (${efficiencyPct}%)`],
            ['Total Pendente de Conciliação', formatCurrency(pendingAmount), `${pendingTransactions.length} transações aguardando vínculo manual`],
            ['Taxa de Eficiência de Conciliação', `${efficiencyPct}%`, `Percentual de lançamentos vinculados com sucesso`],
            ['Volume Total de Transações Processadas', `${scopedPixTransactions.length} lançamentos`, `Histórico completo do período selecionado`],
            ['Ticket Médio por Lançamento', formatCurrency(avgTicket), `Média aritmética de contribuição por operação`]
          ],
          headStyles: { fillColor: [0, 23, 75], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
          styles: { fontSize: 7.5, cellPadding: 2, font: 'helvetica' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin },
          theme: 'grid'
        });

        y = (doc as any).lastAutoTable.finalY + 8;

        if (y > pageHeight - 65) {
          doc.addPage();
          y = margin + 10;
        }

        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text('2. RELATÓRIO ANALÍTICO DE LANÇAMENTOS PIX', margin, y);

        const transactionRows = scopedPixTransactions.map((p, idx) => {
          let dateStr = '---';
          try {
            dateStr = format(parseISO(p.created_at || (p as any).date), 'dd/MM/yyyy HH:mm');
          } catch (e) {
            dateStr = (p as any).date || '---';
          }
          const linkedStudent = scopedStudents.find(s => s.id === p.matched_student_id);
          const studentDisplay = linkedStudent
            ? formatStudentDisplayName(linkedStudent, true).toUpperCase()
            : ((p as any).student ? formatStudentDisplayName((p as any).student, true).toUpperCase() : 'NÃO IDENTIFICADO');

          return [
            (idx + 1).toString(),
            dateStr,
            p.payer_name?.toUpperCase() || 'PAGADOR NÃO INFORMADO',
            p.payer_document || '***.***.***-**',
            studentDisplay,
            formatCurrency(p.amount),
            p.status === 'matched' ? 'CONCILIADO' : 'PENDENTE'
          ];
        });

        autoTable(doc, {
          startY: y + 3,
          head: [['#', 'Data/Hora', 'Pagador / Doador', 'CPF/CNPJ', 'Aluno Vinculado', 'Valor (R$)', 'Status']],
          body: transactionRows.length > 0 ? [
            ...transactionRows,
            ['TOTAL', `${transactionRows.length} lançamentos`, '---', '---', '---', formatCurrency(totalAmount), `${matchedTransactions.length} conc. / ${pendingTransactions.length} pend.`]
          ] : [['-', '-', 'Nenhuma transação Pix encontrada para o escopo selecionado', '-', '-', '-', '-']],
          headStyles: { fillColor: [0, 23, 75], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
          styles: { fontSize: 7, cellPadding: 1.8, font: 'helvetica' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin },
          theme: 'grid'
        });
      }

      // 3. ACADEMIC / MATRÍCULAS
      if (type === 'academic') {
        const avgStudentsPerClass = filteredClasses.length > 0 
          ? Math.round(stats.activeStudents / filteredClasses.length) 
          : 0;

        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text('1. RESUMO GERAL DE MATRÍCULAS E TURMAS', margin, y);

        autoTable(doc, {
          startY: y + 3,
          head: [['Métrica Acadêmica', 'Quantidade Apurada', 'Descrição Operacional']],
          body: [
            ['Total de Estudantes Cadastrados no Escopo', `${scopedStudents.length} alunos`, 'Base total de registros de estudantes'],
            ['Matrículas Ativas Vigentes', `${stats.activeStudents} alunos`, 'Estudantes com matrícula regular e ativa'],
            ['Matrículas Inativas / Canceladas / Trancadas', `${stats.inactiveStudents} alunos`, 'Estudantes sem frequência ou trancados'],
            ['Estudantes com Conclusão Registrada', `${stats.concludedStudents} alunos`, 'Estudantes formados em cursos anteriores'],
            ['Total de Turmas Ofertadas no Filtro', `${filteredClasses.length} turmas`, 'Turmas ativas no ano letivo'],
            ['Média Geral de Estudantes por Turma', `${avgStudentsPerClass} alunos`, 'Distribuição média de alunos por sala']
          ],
          headStyles: { fillColor: [0, 23, 75], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
          styles: { fontSize: 7.5, cellPadding: 2, font: 'helvetica' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin },
          theme: 'grid'
        });

        y = (doc as any).lastAutoTable.finalY + 8;

        if (y > pageHeight - 65) {
          doc.addPage();
          y = margin + 10;
        }

        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text('2. RELAÇÃO NOMINAL DE ESTUDANTES POR TURMA', margin, y);

        const academicTableRows: any[] = [];
        let grandTotalListed = 0;

        filteredClasses.forEach((c) => {
          const classStudents = filterStudentsForClass(scopedStudents, c.id, enrollments, true);
          grandTotalListed += classStudents.length;

          if (classStudents.length === 0) {
            academicTableRows.push([
              c.name.toUpperCase(),
              c.code,
              '---',
              'Nenhum aluno ativo matriculado nesta turma',
              '---',
              'Vazia'
            ]);
          } else {
            classStudents.forEach((s, sIdx) => {
              academicTableRows.push([
                sIdx === 0 ? `${c.name.toUpperCase()}\n(${c.code} - ${c.period || 'Geral'})` : '',
                (sIdx + 1).toString(),
                formatRegistrationNumber(s.registration_number),
                s.name.toUpperCase(),
                (s as any).phone_mobile || (s as any).phone || (s as any).whatsapp || '---',
                s.status || 'Ativo'
              ]);
            });
          }
        });

        // Unallocated students
        const activeClassIds = new Set(filteredClasses.map(c => c.id));
        const unallocatedStudents = scopedStudents.filter(s => isStudentActive(s) && (!s.class_id || !activeClassIds.has(s.class_id)));
        if (unallocatedStudents.length > 0) {
          unallocatedStudents.forEach((s, sIdx) => {
            academicTableRows.push([
              sIdx === 0 ? `SEM TURMA VINCULADA\n(Não alocados: ${unallocatedStudents.length})` : '',
              (sIdx + 1).toString(),
              formatRegistrationNumber(s.registration_number),
              s.name.toUpperCase(),
              (s as any).phone_mobile || (s as any).phone || (s as any).whatsapp || '---',
              s.status || 'Ativo'
            ]);
          });
        }

        autoTable(doc, {
          startY: y + 3,
          head: [['Turma / Código', '#', 'Matrícula', 'Nome Completo do Estudante', 'Contato / Telefone', 'Situação']],
          body: academicTableRows.length > 0 ? academicTableRows : [['-', '-', '-', 'Nenhum estudante encontrado', '-', '-']],
          headStyles: { fillColor: [0, 23, 75], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
          styles: { fontSize: 7, cellPadding: 1.8, font: 'helvetica' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin },
          theme: 'grid'
        });
      }

      // 4. ATTENDANCE / FREQUÊNCIA
      if (type === 'attendance') {
        const totalDays = totalClassDays > 0 ? totalClassDays : 33;
        const maxAllowedAbsences = Math.floor(totalDays * ((academicParams.absence_limit_percentage || 25) / 100));
        const attendanceHistoryIds = new Set(
          attendanceData.filter(a => a.student_id && a.status).map(a => String(a.student_id))
        );
        const evaluatedStudents = scopedStudents.filter(
          s => isStudentActive(s) || attendanceHistoryIds.has(String(s.id))
        );

        let regularCount = 0;
        let riskCount = 0;
        let sumPresence = 0;

        const attendanceRows = evaluatedStudents.map((student, idx) => {
          const absences = attendanceData.filter(a => a.student_id === student.id && a.status === 'F').length;
          const presences = attendanceData.filter(a => a.student_id === student.id && a.status === 'P').length;
          const presencePct = totalDays > 0 ? Math.max(0, Math.min(100, Math.round((presences / totalDays) * 100))) : 0;
          sumPresence += presencePct;

          const isRisk = absences > maxAllowedAbsences;
          if (isRisk) {
            riskCount++;
          } else {
            regularCount++;
          }

          const studentClass = scopedClasses.find(c => c.id === student.class_id);

          return [
            (idx + 1).toString(),
            formatRegistrationNumber(student.registration_number),
            formatStudentDisplayName(student, true),
            studentClass?.name?.toUpperCase() || 'SEM TURMA',
            totalDays.toString(),
            presences.toString(),
            absences.toString(),
            `${presencePct}%`,
            isRisk ? 'RISCO REPROVAÇÃO' : 'REGULAR'
          ];
        });

        const avgPresenceGlobal = evaluatedStudents.length > 0 
          ? (sumPresence / evaluatedStudents.length).toFixed(1) 
          : '0.0';

        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text('1. PARÂMETROS E INDICADORES REGULAMENTARES DE FREQUÊNCIA', margin, y);

        autoTable(doc, {
          startY: y + 3,
          head: [['Parâmetro / Indicador Regulamentar', 'Valor Apurado', 'Norma / Descrição']],
          body: [
            ['Total de Dias Letivos Registrados no Calendário', `${totalDays} dias letivos`, 'Base oficial de apuração da carga horária'],
            ['Limite Máximo Regulamentar de Faltas Permitidas', `${academicParams.absence_limit_percentage || 25}% (Máx. ${maxAllowedAbsences} faltas)`, 'Conforme Regimento Escolar Institucional'],
            ['Total de Estudantes Avaliados no Período', `${evaluatedStudents.length} estudantes`, 'Apenas matrículas com status ativo'],
            ['Estudantes em Situação Regular de Assiduidade', `${regularCount} estudantes`, `${evaluatedStudents.length > 0 ? Math.round((regularCount / evaluatedStudents.length) * 100) : 0}% do corpo discente`],
            ['Estudantes em Situação de Risco de Reprovação por Faltas', `${riskCount} estudantes`, `${evaluatedStudents.length > 0 ? Math.round((riskCount / evaluatedStudents.length) * 100) : 0}% excederam o limite regulamentar`],
            ['Taxa Média Global de Assiduidade Institucional', `${avgPresenceGlobal}%`, 'Média percentual de presenças dos alunos']
          ],
          headStyles: { fillColor: [0, 23, 75], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
          styles: { fontSize: 7.5, cellPadding: 2, font: 'helvetica' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin },
          theme: 'grid'
        });

        y = (doc as any).lastAutoTable.finalY + 8;

        if (y > pageHeight - 65) {
          doc.addPage();
          y = margin + 10;
        }

        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text('2. MAPA CONSOLIDADO DE FREQUÊNCIA INDIVIDUAL', margin, y);

        autoTable(doc, {
          startY: y + 3,
          head: [['#', 'Matrícula', 'Estudante', 'Turma', 'Aulas', 'Pres.', 'Faltas', 'Freq. %', 'Situação']],
          body: attendanceRows.length > 0 ? attendanceRows : [['-', '-', 'Nenhum estudante avaliado no momento', '-', '-', '-', '-', '-', '-']],
          headStyles: { fillColor: [0, 23, 75], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
          styles: { fontSize: 7, cellPadding: 1.8, font: 'helvetica' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin },
          theme: 'grid'
        });
      }

      // 5. OPERATIONAL / PROFESSORES E GRADE
      if (type === 'operational') {
        const studentTeacherRatio = stats.activeTeachers > 0 
          ? (stats.activeStudents / stats.activeTeachers).toFixed(1) 
          : '0';

        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text('1. INDICADORES DO CORPO DOCENTE E GRADE DISCIPLINAR', margin, y);

        autoTable(doc, {
          startY: y + 3,
          head: [['Indicador Operacional', 'Valor Apurado', 'Observações']],
          body: [
            ['Total de Professores Cadastrados', `${scopedTeachers.length} professores`, 'Registros no cadastro geral de docentes'],
            ['Professores com Status Ativo', `${stats.activeTeachers} professores`, 'Docentes disponíveis para lecionar no período'],
            ['Professores com Status Inativo', `${scopedTeachers.length - stats.activeTeachers} professores`, 'Docentes afastados ou em licença'],
            ['Total de Disciplinas na Matriz Curricular', `${subjects.length} disciplinas`, 'Grade disciplinar da instituição'],
            ['Disciplinas com Docente Atribuído', `${subjects.filter(s => scopedTeachers.some(t => t.subject_ids?.includes(s.id))).length} disciplinas`, 'Disciplinas com professor titular vinculado'],
            ['Proporção Alunos Ativos por Docente Ativo', `${studentTeacherRatio} alunos / professor`, 'Média de atendimento por professor']
          ],
          headStyles: { fillColor: [0, 23, 75], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
          styles: { fontSize: 7.5, cellPadding: 2, font: 'helvetica' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin },
          theme: 'grid'
        });

        y = (doc as any).lastAutoTable.finalY + 8;

        if (y > pageHeight - 65) {
          doc.addPage();
          y = margin + 10;
        }

        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text('2. QUADRO NOMINAL DO CORPO DOCENTE', margin, y);

        const teacherRows = filteredTeachers.map((t, idx) => {
          const teacherSubjects = subjects
            .filter(s => t.subject_ids?.includes(s.id))
            .map(s => s.name)
            .join(', ');

          return [
            (idx + 1).toString(),
            t.code || '---',
            t.name.toUpperCase(),
            t.email || '---',
            t.phone || (t as any).whatsapp || '---',
            teacherSubjects || 'NENHUMA DISCIPLINA ATRIBUÍDA',
            (t as any).status || 'Ativo'
          ];
        });

        autoTable(doc, {
          startY: y + 3,
          head: [['#', 'Código', 'Nome do Professor', 'E-mail', 'Telefone', 'Disciplinas Atribuídas', 'Status']],
          body: teacherRows.length > 0 ? teacherRows : [['-', '-', 'Nenhum professor encontrado com os filtros atuais', '-', '-', '-', '-']],
          headStyles: { fillColor: [0, 23, 75], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
          styles: { fontSize: 7, cellPadding: 1.8, font: 'helvetica' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin },
          theme: 'grid'
        });

        y = (doc as any).lastAutoTable.finalY + 8;

        if (y > pageHeight - 65) {
          doc.addPage();
          y = margin + 10;
        }

        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text('3. MATRIZ CURRICULAR DE DISCIPLINAS', margin, y);

        const subjectRows = filteredSubjects.map((s, idx) => {
          const assignedTeachers = scopedTeachers
            .filter(t => t.subject_ids?.includes(s.id))
            .map(t => t.name)
            .join(', ');

          return [
            (idx + 1).toString(),
            s.code || '---',
            s.name.toUpperCase(),
            s.semester || 'GERAL',
            assignedTeachers || 'SEM PROFESSOR ATRIBUÍDO',
            s.status || 'Ativo'
          ];
        });

        autoTable(doc, {
          startY: y + 3,
          head: [['#', 'Código', 'Nome da Disciplina', 'Semestre / Turno', 'Docentes Responsáveis', 'Status']],
          body: subjectRows.length > 0 ? subjectRows : [['-', '-', 'Nenhuma disciplina encontrada', '-', '-', '-']],
          headStyles: { fillColor: [0, 23, 75], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
          styles: { fontSize: 7, cellPadding: 1.8, font: 'helvetica' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: margin, right: margin },
          theme: 'grid'
        });
      }

      // Institutional Notes / Observações
      if (institution?.receipt_message) {
        y = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 10 : y + 15;
        
        if (y > pageHeight - 50) {
          doc.addPage();
          y = margin + 10;
        }

        doc.setFontSize(8.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text('OBSERVAÇÕES E NOTAS INSTITUCIONAIS:', margin, y);
        
        doc.setFontSize(7.5);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(71, 85, 105);
        const splitObs = doc.splitTextToSize(institution.receipt_message, pageWidth - margin * 2);
        doc.text(splitObs, margin, y + 4.5);
      }

      // Final Signatures Section (Last Page)
      const lastTableY = (doc as any).lastAutoTable?.finalY || y;
      let signatureY = lastTableY + 24;

      if (signatureY > pageHeight - 40) {
        doc.addPage();
        signatureY = margin + 35;
      }

      doc.setDrawColor(0, 23, 75);
      doc.setLineWidth(0.4);
      doc.line(margin + 12, signatureY, margin + 78, signatureY);
      doc.line(pageWidth - margin - 78, signatureY, pageWidth - margin - 12, signatureY);

      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0, 23, 75);
      doc.text('DIRETORIA EXECUTIVA / COORDENAÇÃO', margin + 45, signatureY + 4, { align: 'center' });
      doc.text('SECRETARIA ACADÊMICA / REGISTRO', pageWidth - margin - 45, signatureY + 4, { align: 'center' });

      doc.setFontSize(6.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text('Assinatura e Carimbo Oficial', margin + 45, signatureY + 7.5, { align: 'center' });
      doc.text('Validação de Dados e Arquivo', pageWidth - margin - 45, signatureY + 7.5, { align: 'center' });

      // Institutional Multi-page Footer on all pages
      const pageCount = (doc as any).internal.getNumberOfPages();
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        
        const footerY = pageHeight - 16;
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.4);
        doc.line(margin, footerY, pageWidth - margin, footerY);

        doc.setFontSize(6.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(71, 85, 105);
        
        const addressLine = [
          institution?.address,
          institution?.cep ? `CEP: ${institution.cep}` : '',
          institution?.city_uf
        ].filter(Boolean).join(' • ');
        
        doc.text(addressLine.toUpperCase() || 'ESCMIN - GESTÃO ACADÊMICA E PASTORAL', margin, footerY + 4);

        if (institution?.phone || institution?.email) {
          doc.setFont('helvetica', 'normal');
          let curX = margin;
          const contactY = footerY + 7.5;

          if (institution?.phone) {
            const phoneText = `Tel: ${institution.phone}`;
            doc.text(phoneText, curX, contactY);
            curX += doc.getTextWidth(phoneText);

            if (isInstitutionPhoneWhatsapp(institution)) {
              drawPdfWhatsAppIcon(doc, curX + 1.2, contactY, 2.3);
              curX += 4.2;
            }
          }

          if (institution?.email) {
            const emailStr = institution.email.toLowerCase();
            const prefix = institution?.phone ? ' • ' : '';
            doc.text(`${prefix}${emailStr}`, curX, contactY);
          }
        }

        doc.setFontSize(6.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 23, 75);
        doc.text(`Página ${i} de ${pageCount} • Sistema ESCMIN`, pageWidth - margin, footerY + 5, { align: 'right' });
      }

      if (printOnly) {
        doc.autoPrint();
        const blob = doc.output('blob');
        const url = URL.createObjectURL(blob);
        const iframe = document.createElement('iframe');
        iframe.style.display = 'none';
        iframe.src = url;
        document.body.appendChild(iframe);
        iframe.onload = () => {
          setTimeout(() => {
            try {
              if (!iframe.contentWindow) {
                throw new Error("No contentWindow available");
              }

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
                setTimeout(cleanup, 15000);
              }
              try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
              } catch (e) {
                throw e;
              }

              setTimeout(cleanup, 30000);
            } catch (err) {
              console.warn("Iframe printing blocked by browser policy, downloading PDF:", err);
              doc.save(`Relatorio_${type}_${format(new Date(), 'yyyyMMdd_HHmm')}.pdf`);
              setNotification({ 
                type: 'success', 
                message: 'O relatório em PDF oficial foi gerado e baixado com sucesso.' 
              });
              try {
                if (document.body.contains(iframe)) {
                  document.body.removeChild(iframe);
                }
              } catch (e) {}
              URL.revokeObjectURL(url);
            }
          }, 300);
        };
      } else {
        doc.save(`Relatorio_${type}_${format(new Date(), 'yyyyMMdd_HHmm')}.pdf`);
      }
      setNotification({ type: 'success', message: printOnly ? 'Janela de impressão gerada com sucesso.' : 'Relatório PDF expedido com sucesso.' });
    } catch (e) {
      console.error('Error generating report PDF:', e);
      setNotification({ type: 'error', message: 'Erro ao processar o relatório PDF.' });
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Activity size={48} className="animate-spin text-[#00174b]" />
        <p className="font-black text-slate-400 uppercase tracking-widest text-[10px]">Processando Inteligência de Dados...</p>
      </div>
    );
  }

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="w-full space-y-3 sm:space-y-3.5 pb-6">
      {/* Notification */}
      {notification && (
        <div className={cn(
          "fixed top-6 right-6 z-[200] px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-top-4 print:hidden",
          notification.type === 'success' ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"
        )}>
          {notification.type === 'success' ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
          <p className="font-bold text-sm tracking-tight">{notification.message}</p>
          <button onClick={() => setNotification(null)} title="Fechar aviso" className="ml-2 opacity-70 hover:opacity-100">
            <X size={16} />
          </button>
        </div>
      )}

      {/* Modern Sticky Header */}
      <PageHeader
        title="Relatórios Estratégicos"
        description="Métricas de desempenho e estatísticas internas de uso exclusivo para controle da escola."
        icon={BarChart3}
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
            {(['dashboard', 'financial', 'academic', 'attendance', 'operational'] as ReportCategory[]).map((cat) => (
              <button
                key={cat}
                title={`Visualizar aba ${cat === 'dashboard' ? 'Estratégico' : cat === 'financial' ? 'Financeiro' : cat === 'academic' ? 'Matrículas' : cat === 'attendance' ? 'Frequência' : 'Professores'}`}
                onClick={() => {
                  setActiveCategory(cat);
                  setSearchParams({ tab: cat });
                }}
                className={cn(
                  "px-4 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all cursor-pointer",
                  activeCategory === cat 
                    ? "bg-white text-slate-900 border border-slate-200 shadow-sm" 
                    : "text-slate-500 hover:text-slate-700"
                )}
              >
                {cat === 'dashboard' ? 'Estratégico' : cat === 'financial' ? 'Financeiro' : cat === 'academic' ? 'Matrículas' : cat === 'attendance' ? 'Frequência' : 'Professores'}
              </button>
            ))}
          </div>
          <button 
            onClick={handlePrint}
            className="h-10 w-10 bg-white border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 transition-all flex items-center justify-center shadow-sm cursor-pointer"
            title="Imprimir Relatório"
          >
            <Printer size={16} />
          </button>
          <button 
            onClick={() => generateReport(activeCategory)}
            title="Exportar relatório desta aba em arquivo"
            className="h-10 px-5 bg-slate-900 text-white text-[11px] font-bold uppercase tracking-wider rounded-lg flex items-center gap-2 hover:opacity-95 transition-all shadow-sm cursor-pointer"
          >
            <FileDown size={14} />
            Exportar Relatório
          </button>
        </div>
      </PageHeader>

      <div className="w-full space-y-3 sm:space-y-3.5 print:hidden">
        {/* Unit Conflict Banner */}
        <UnitConflictBanner
          moduleName="Relatórios Estratégicos"
          entityNameSingular="registro"
          entityNamePlural="registros"
          totalRecordsAllUnits={students.length + classes.length + teachers.length}
          recordsInActiveUnit={scopedStudents.length + scopedClasses.length + scopedTeachers.length}
          selectedItemUnit={selectedDiarioClass ? getItemUnitId(classes.find(c => c.id === selectedDiarioClass)) : undefined}
          selectedItemName={selectedDiarioClass ? classes.find(c => c.id === selectedDiarioClass)?.name : undefined}
        />

        {activeCategory === 'dashboard' && (
          <>
        {/* KPI Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm relative group hover:shadow-xl transition-all duration-500">
            <div className="flex items-center justify-between mb-6">
              <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                <Users size={28} />
              </div>
              <div className={cn(
                "flex items-center gap-1 font-black text-[10px] px-2.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-600"
              )}>
                {stats.activeStudents} Ativos
              </div>
            </div>
            <p className="text-4xl font-black text-[#00174b] tracking-tighter mb-1">{stats.activeStudents}</p>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Gestão de Alunos Ativos</p>
          </div>

          <div className="bg-white p-8 rounded-2xl border border-slate-100 shadow-sm relative group hover:shadow-xl transition-all duration-500">
            <div className="flex items-center justify-between mb-6">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                <CreditCard size={28} />
              </div>
              <div className={cn(
                "flex items-center gap-1 font-black text-[10px] px-2.5 py-1.5 rounded-xl",
                stats.revenueGrowth >= 0 ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"
              )}>
                {stats.revenueGrowth >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                {Math.abs(stats.revenueGrowth)}%
              </div>
            </div>
            <p className="text-4xl font-black text-[#00174b] tracking-tighter mb-1">{formatCurrency(stats.totalPixAmount)}</p>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Receita Acumulada</p>
            <p className="mt-4 text-[10px] text-slate-500 font-bold flex items-center gap-2">
              <Target size={12} className="text-emerald-500" />
              Projeção de Arrecadação: {formatCurrency(stats.activeStudents * 100)}
            </p>
          </div>

          <div className="bg-white p-8 rounded-2xl border border-slate-100 shadow-sm relative group hover:shadow-xl transition-all duration-500">
            <div className="flex items-center justify-between mb-6">
              <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                <Layers size={28} />
              </div>
              <div className="bg-emerald-50 text-emerald-600 font-black text-[10px] px-2.5 py-1.5 rounded-xl uppercase">Ativas</div>
            </div>
            <p className="text-4xl font-black text-[#00174b] tracking-tighter mb-1">{stats.totalClasses}</p>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Turmas e Professores Ativos</p>
            <div className="mt-6 flex items-center gap-2">
              <div className="flex -space-x-2">
                {[1,2,3].map(i => <div key={i} className="w-6 h-6 rounded-full bg-slate-200 border-2 border-white"></div>)}
              </div>
              <span className="text-[10px] font-bold text-slate-400">Operação Acadêmica</span>
            </div>
          </div>

          <div className="bg-white p-8 rounded-2xl border border-slate-100 shadow-sm relative group hover:shadow-xl transition-all duration-500">
            <div className="flex items-center justify-between mb-6">
              <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                <Target size={28} />
              </div>
              <div className="bg-amber-50 text-amber-600 font-black text-[10px] px-2.5 py-1.5 rounded-xl uppercase">Eficiência</div>
            </div>
            <p className="text-4xl font-black text-[#00174b] tracking-tighter mb-1">{stats.occupancyRate}%</p>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Taxa de Ocupação</p>
            <p className="mt-4 text-[10px] text-slate-500 font-bold flex items-center gap-2">
              <Clock size={12} className="text-amber-500" />
              Última atualização: Agora
            </p>
          </div>
        </div>

        {/* Charts Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between mb-10 gap-4">
              <div>
                <h3 className="text-xl font-black text-[#00174b] tracking-tight">Análise de Fluxo Financeiro</h3>
                <p className="text-[10px] text-slate-400 font-black uppercase tracking-[0.2em]">Evolução Mensal de Arrecadação Pix</p>
              </div>
              <div className="flex items-center gap-6">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-blue-500 shadow-lg shadow-blue-500/50"></div>
                  <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Receita Bruta</span>
                </div>
              </div>
            </div>
            <div className="h-[350px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueData}>
                  <defs>
                    <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.15}/>
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis 
                    dataKey="month" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fontSize: 10, fontWeight: 800, fill: '#64748b' }}
                    dy={15}
                  />
                  <YAxis 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fontSize: 10, fontWeight: 800, fill: '#64748b' }}
                    tickFormatter={(value) => value >= 1000 ? `R$ ${(value/1000).toFixed(1)}k` : `R$ ${value}`}
                  />
                  <Tooltip 
                    contentStyle={{ borderRadius: '0px', border: 'none', boxShadow: '0 25px 50px -12px rgb(0 0 0 / 0.15)', padding: '15px' }}
                    itemStyle={{ fontSize: '12px', fontWeight: '900', color: '#00174b' }}
                    formatter={(value: any) => [formatCurrency(value), 'Arrecadação']}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="amount" 
                    stroke="#3b82f6" 
                    strokeWidth={5}
                    fillOpacity={1} 
                    fill="url(#colorRev)" 
                    animationDuration={2000}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex flex-col order-last md:order-none lg:order-last">
            <h3 className="text-xl font-black text-[#00174b] tracking-tight mb-2">Composição da Base</h3>
            <p className="text-[10px] text-slate-400 font-black uppercase tracking-[0.2em] mb-10">Distribuição por Status</p>
            
            <div className="flex-1 flex flex-col justify-center">
              <div className="h-[250px] w-full relative mb-10">
                <div className="absolute inset-0 z-0 flex flex-col items-center justify-center pointer-events-none select-none">
                  <span className="text-4xl font-black text-[#00174b] tracking-tighter">{stats.totalStudents}</span>
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Alunos</span>
                </div>
                <div className="relative z-10 w-full h-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusData}
                        cx="50%"
                        cy="50%"
                        innerRadius={75}
                        outerRadius={100}
                        paddingAngle={10}
                        dataKey="value"
                        stroke="none"
                      >
                        {statusData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip wrapperStyle={{ zIndex: 50, pointerEvents: 'none', outline: 'none' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {statusData.map((item, i) => (
                  <div key={i} className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                    <div className="flex items-center gap-2 mb-1">
                      <div className="w-2.5 h-2.5 rounded-full shadow-sm" style={{ backgroundColor: item.color }}></div>
                      <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider">{item.name}</span>
                    </div>
                    <span className="text-lg font-black text-[#00174b]">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* AI Insights Section */}
        <div className="bg-gradient-to-br from-[#00174b] to-[#002b8a] rounded-3xl p-6 text-white shadow-2xl shadow-blue-900/40 relative overflow-hidden group">
          <div className="relative z-10">
            <div className="flex items-center gap-4 mb-8">
              <div className="w-12 h-12 bg-white/10 backdrop-blur-md rounded-2xl flex items-center justify-center border border-white/10">
                <Target className="text-blue-400" size={24} />
              </div>
              <div>
                <h3 className="text-xl font-black tracking-tight">Insights Estratégicos</h3>
                <p className="text-blue-200/60 text-[10px] font-black uppercase tracking-[0.2em]">Análise Automatizada de Dados</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-4 p-6 bg-white/5 rounded-[2rem] border border-white/5 hover:bg-white/10 transition-all">
                <div className="flex items-center gap-3 text-emerald-400">
                  <TrendingUp size={20} />
                  <span className="text-xs font-black uppercase tracking-widest">Desempenho Financeiro</span>
                </div>
                <p className="text-sm text-blue-100/80 leading-relaxed">
                  A receita via Pix apresentou um crescimento de <span className="text-white font-black">{stats.revenueGrowth}%</span> este mês. 
                  A eficiência de conciliação está em <span className="text-white font-black">{stats.pixCount > 0 ? Math.round((stats.matchedPix / stats.pixCount) * 100) : 0}%</span>, 
                  reduzindo significativamente o trabalho manual da secretaria.
                </p>
              </div>

              <div className="space-y-4 p-6 bg-white/5 rounded-[2rem] border border-white/5 hover:bg-white/10 transition-all">
                <div className="flex items-center gap-3 text-blue-400">
                  <Users size={20} />
                  <span className="text-xs font-black uppercase tracking-widest">Retenção Acadêmica</span>
                </div>
                <p className="text-sm text-blue-100/80 leading-relaxed">
                  Com <span className="text-white font-black">{stats.activeStudents}</span> alunos ativos, a taxa de ocupação é de <span className="text-white font-black">{stats.occupancyRate}%</span>. 
                  O crescimento da base de alunos foi de <span className="text-white font-black">{stats.studentGrowth}%</span>, 
                  indicando uma tendência positiva de novas matrículas.
                </p>
              </div>

              <div className="space-y-4 p-6 bg-white/5 rounded-[2rem] border border-white/5 hover:bg-white/10 transition-all">
                <div className="flex items-center gap-3 text-purple-400">
                  <Activity size={20} />
                  <span className="text-xs font-black uppercase tracking-widest">Capacidade Operacional</span>
                </div>
                <p className="text-sm text-blue-100/80 leading-relaxed">
                  A média de <span className="text-white font-black">{stats.totalClasses > 0 ? Math.round(stats.totalStudents / stats.totalClasses) : 0}</span> alunos por turma 
                  está dentro do limite ideal de ensino. A proporção aluno/professor é de <span className="text-white font-black">{stats.totalTeachers > 0 ? (stats.totalStudents / stats.totalTeachers).toFixed(1) : '0'}</span>, 
                  garantindo atenção individualizada.
                </p>
              </div>
            </div>
          </div>
          
          {/* Decorative background elements */}
          <div className="absolute -right-20 -top-20 w-80 h-80 bg-blue-500/20 rounded-full blur-[100px] group-hover:bg-blue-500/30 transition-all duration-1000"></div>
          <div className="absolute -left-20 -bottom-20 w-80 h-80 bg-blue-500/20 rounded-full blur-[100px] group-hover:bg-blue-500/30 transition-all duration-1000"></div>
        </div>

        {/* Financial Audit */}
        <div className="bg-white rounded-[3rem] border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-10 py-8 border-b border-slate-50 flex items-center justify-between bg-slate-50/30">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-white shadow-md flex items-center justify-center text-emerald-600">
                  <CreditCard size={24} />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase tracking-[0.2em] text-[#00174b]">Auditoria Pix</h3>
                  <p className="text-[10px] font-bold text-slate-400">Conciliação de Recebíveis</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
                <span className="text-[10px] font-black text-emerald-600 uppercase tracking-widest">Live Feed</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50/50">
                    <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Data</th>
                    <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Pagador</th>
                    <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {recentPix.slice(0, 7).map((p, i) => (
                    <tr key={i} className="hover:bg-slate-50/50 transition-colors group">
                      <td className="px-6 py-4 text-xs font-bold text-slate-500">{p.date}</td>
                      <td className="px-6 py-4">
                        <p className="text-sm font-black text-[#00174b] uppercase truncate max-w-[200px]">{p.payer_name}</p>
                        <p className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                          <Users size={10} />
                          {p.student?.name || 'Não Identificado'}
                        </p>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <span className={cn(
                          "px-3 py-1.5 rounded-xl text-xs font-black",
                          p.status === 'matched' ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"
                        )}>
                          {formatCurrency(p.amount)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </>
        )}

        {activeCategory === 'academic' && (
          <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-700">
             <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm flex items-center justify-between">
                <div>
                   <h3 className="text-xl font-black text-[#00174b] tracking-tight">Mapa Mestre de Matrículas</h3>
                   <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-1">Listagem consolidada por unidade e turma</p>
                </div>
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2 bg-slate-50 p-1 rounded-2xl border border-slate-100">
                    <select
                      value={academicYearFilter}
                      onChange={(e) => setAcademicYearFilter(e.target.value)}
                      title="Filtrar turmas por ano acadêmico"
                      className="px-4 py-2 text-[10px] font-black uppercase tracking-widest bg-transparent border-none focus:ring-0 text-slate-500"
                    >
                      <option value="Todos">Todos os Anos</option>
                      <option value="1º Ano">1º Ano</option>
                      <option value="2º Ano">2º Ano</option>
                      <option value="3º Ano">3º Ano</option>
                      <option value="4º Ano">4º Ano</option>
                      <option value="Curso Extra">Curso Extra</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-3 bg-slate-50 p-1 rounded-2xl border border-slate-100">
                    {(['Ativo', 'Inativo', 'Todos'] as const).map((status) => (
                      <button
                        key={status}
                        title={`Filtrar turmas com status ${status}`}
                        onClick={() => setClassStatusFilter(status)}
                        className={cn(
                          "px-4 py-2 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all",
                          classStatusFilter === status 
                            ? "bg-white text-blue-600 shadow-sm border border-slate-100" 
                            : "text-slate-400 hover:text-slate-600"
                        )}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                  <div className="px-4 py-3 bg-blue-50 text-blue-700 text-[10px] font-black rounded-2xl border border-blue-100 whitespace-nowrap">
                    {filteredClasses.length} TURMAS
                  </div>
                </div>
             </div>

             <div className="bg-white rounded-[3rem] border border-slate-100 shadow-sm overflow-hidden p-6 space-y-8">
               {filteredClasses.map((c, cIdx) => (
                 <div key={`rep-c-${c.id || c.code || cIdx}-${cIdx}`} className="space-y-6">
                   <div className="flex items-center gap-4 border-l-4 border-blue-600 pl-6">
                      <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-black text-sm">{c.code}</div>
                      <div>
                        <h4 className="font-black text-[#00174b] uppercase tracking-tight">{c.name}</h4>
                        <p className="text-[10px] font-bold text-slate-400 uppercase">{c.period} • {filterStudentsForClass(scopedStudents, c.id, enrollments, true).length} ALUNOS ATIVOS</p>
                      </div>
                   </div>
                   <div className="flex flex-wrap gap-2">
                      {filterStudentsForClass(scopedStudents, c.id, enrollments, true).map((s, sIdx) => (
                        <div key={`rep-s-${s.id || sIdx}-${sIdx}`} className="px-4 py-2 bg-slate-50 rounded-xl border border-slate-100 text-[10px] font-black text-slate-500 uppercase">
                           {s.name}
                        </div>
                      ))}
                   </div>
                 </div>
               ))}
             </div>
          </div>
        )}

        {activeCategory === 'attendance' && (
          <div className="bg-white rounded-[3rem] border border-slate-100 shadow-sm overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-700">
             <div className="px-6 py-6 border-b border-slate-50 flex items-center justify-between">
                <div>
                   <h3 className="text-xl font-black text-[#00174b] tracking-tight">Monitoramento de Frequência Escolar</h3>
                   <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-1">Baseado em {totalClassDays} dias letivos cadastrados no calendário</p>
                </div>
                <div className="text-right">
                   <div className="px-2 py-1 bg-amber-50 border border-amber-100 rounded-xl">
                      <p className="text-[10px] font-black text-amber-600 uppercase tracking-widest">Limite Permitido</p>
                      <p className="text-sm font-black text-amber-700">{academicParams.absence_limit_percentage}% de faltas</p>
                   </div>
                </div>
             </div>
             <div className="overflow-x-auto">
               <table className="w-full text-left">
                  <thead className="bg-slate-50/80">
                    <tr>
                      <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Estudante</th>
                      <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Turma</th>
                      <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Faltas</th>
                      <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Freq. %</th>
                      <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(() => {
                      const attendanceHistoryIds = new Set(
                        attendanceData.filter(a => a.student_id && a.status).map(a => String(a.student_id))
                      );
                      return scopedStudents.filter(s => isStudentActive(s) || attendanceHistoryIds.has(String(s.id)));
                    })().map((student, i) => {
                      const studentAbsences = attendanceData.filter(a => a.student_id === student.id && (a.status === 'F')).length;
                      const studentPresences = attendanceData.filter(a => a.student_id === student.id && (a.status === 'P')).length;
                      const studentPresence = totalClassDays > 0 ? (studentPresences / totalClassDays) * 100 : 0;
                      const absencePercentage = totalClassDays > 0 ? (studentAbsences / totalClassDays) * 100 : 0;
                      const maxAllowed = Math.floor((totalClassDays || 33) * ((academicParams.absence_limit_percentage || 25) / 100));
                      const isOverLimit = studentAbsences > maxAllowed;
                      const studentClass = scopedClasses.find(c => c.id === student.class_id);
                      const inactiveTag = getInactiveStudentTag(student);

                      return (
                        <tr key={i} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-6 py-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-black text-[#00174b] uppercase">{student.name}</p>
                              {inactiveTag && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-bold uppercase tracking-wider">
                                  {inactiveTag}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] font-mono font-bold text-slate-700 mt-0.5">Matrícula: {formatRegistrationNumber(student.registration_number)}</p>
                          </td>
                          <td className="px-6 py-4 text-sm font-bold text-slate-500">
                             {studentClass?.name || 'Sem turma'}
                          </td>
                          <td className="px-6 py-4 text-center text-sm font-black text-[#00174b]">
                            {studentAbsences} / {totalClassDays}
                          </td>
                          <td className="px-6 py-4 text-center">
                             <div className="flex flex-col items-center gap-1">
                                <span className={cn(
                                  "text-sm font-black",
                                  isOverLimit ? "text-red-600" : "text-emerald-600"
                                )}>
                                  {studentPresence.toFixed(1)}%
                                </span>
                                <div className="w-20 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div 
                                    className={cn(
                                      "h-full rounded-full",
                                      isOverLimit ? "bg-red-500" : "bg-emerald-500"
                                    )} 
                                    style={{ width: `${studentPresence}%` }}
                                  />
                                </div>
                             </div>
                          </td>
                          <td className="px-10 py-6 text-right">
                             <span className={cn(
                               "px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest",
                               isOverLimit ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"
                             )}>
                               {isOverLimit ? 'Risco Reprovação' : 'Regular'}
                             </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
               </table>
             </div>
          </div>
        )}

        {activeCategory === 'financial' && (
          <div className="bg-white rounded-[3rem] border border-slate-100 shadow-sm overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-700">
             <div className="px-10 py-10 border-b border-slate-50 flex items-center justify-between">
               <div>
                  <h3 className="text-xl font-black text-[#00174b] tracking-tight">Relatório de Arrecadação Pix</h3>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-1">Conciliação financeira detalhada</p>
               </div>
               <div className="text-right">
                  <p className="text-2xl font-black text-emerald-600 tracking-tighter">{formatCurrency(stats.totalPixAmount)}</p>
                  <p className="text-[10px] font-black text-slate-400 uppercase">Total Auditado</p>
               </div>
             </div>
             <div className="overflow-x-auto">
               <table className="w-full text-left">
                  <thead className="bg-slate-50/80">
                    <tr>
                      <th className="px-10 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">Data</th>
                      <th className="px-10 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">Pagador</th>
                      <th className="px-10 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">Status</th>
                      <th className="px-10 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pixTransactions.map((p, i) => (
                      <tr key={i} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-10 py-6 text-sm font-bold text-slate-500">{p.date}</td>
                        <td className="px-10 py-6">
                           <p className="text-sm font-black text-[#00174b] uppercase">{p.payer_name}</p>
                           <p className="text-[10px] font-bold text-slate-400">CPF: {p.payer_document || '***.***.***-**'}</p>
                        </td>
                        <td className="px-10 py-6">
                           <span className={cn(
                             "px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest",
                             p.status === 'matched' ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
                           )}>
                             {p.status === 'matched' ? 'Conciliado' : 'Pendente'}
                           </span>
                        </td>
                        <td className="px-10 py-6 text-right text-sm font-black text-[#00174b]">
                           {formatCurrency(p.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
               </table>
             </div>
          </div>
        )}

        {activeCategory === 'operational' && (
          <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-700">
             {/* Dynamic Filter Section for Teachers */}
             <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm flex flex-col md:flex-row items-center gap-4">
                <div className="flex items-center gap-3 bg-slate-50 p-1 rounded-2xl border border-slate-100 w-full md:w-auto">
                  {(['Ativo', 'Inativo', 'Todos'] as const).map((status) => (
                    <button
                      key={status}
                      title={`Filtrar professores com status ${status}`}
                      onClick={() => setTeacherStatusFilter(status)}
                      className={cn(
                        "flex-1 md:flex-none px-4 py-2 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all",
                        teacherStatusFilter === status 
                          ? "bg-white text-indigo-600 shadow-sm border border-slate-100" 
                          : "text-slate-400 hover:text-slate-600"
                      )}
                    >
                      {status}
                    </button>
                  ))}
                </div>

                <div className="flex-1 w-full relative">
                  <BookOpen size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                  <select
                    value={teacherSubjectFilter}
                    onChange={(e) => setTeacherSubjectFilter(e.target.value)}
                    title="Filtrar professores por disciplina ministrada"
                    className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-[1.25rem] text-[11px] font-black uppercase tracking-widest text-slate-600 focus:ring-2 focus:ring-indigo-500/20 appearance-none"
                  >
                    <option value="all">Filtrar Disciplina</option>
                    {subjects.map((s, idx) => (
                      <option key={`rep-sub-${s.id}-${idx}`} value={s.id}>{formatSubjectDisplayName(s, undefined, true)}</option>
                    ))}
                  </select>
                </div>
                
                <div className="hidden md:block h-8 w-[1px] bg-slate-100"></div>

                <div className="flex-1 w-full relative">
                  <Filter size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                  <select
                    value={teacherSortBy}
                    onChange={(e) => setTeacherSortBy(e.target.value as any)}
                    title="Selecionar ordenação dos professores"
                    className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-[1.25rem] text-[11px] font-black uppercase tracking-widest text-slate-600 focus:ring-2 focus:ring-indigo-500/20 appearance-none"
                  >
                    <option value="name">Ordenar por Nome</option>
                    <option value="code">Ordenar por Código</option>
                    <option value="subject">Ordenar por Disciplina</option>
                  </select>
                </div>
                
                <div className="flex items-center gap-2">
                  <div className="px-4 py-3 bg-blue-50 text-blue-700 text-[10px] font-black rounded-2xl border border-blue-100 whitespace-nowrap">
                    {filteredTeachers.length} PROFESSORES
                  </div>
                  <div className="px-4 py-3 bg-amber-50 text-amber-700 text-[10px] font-black rounded-2xl border border-amber-100 whitespace-nowrap">
                    {filteredSubjects.length} DISCIPLINAS
                  </div>
                </div>
             </div>

             <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white rounded-[3rem] border border-slate-100 shadow-sm overflow-hidden">
                    <div className="p-6 border-b border-slate-50 flex items-center gap-4">
                       <Briefcase className="text-indigo-600" size={24} />
                       <h3 className="text-sm font-black uppercase tracking-widest text-[#00174b]">Quadro de Professores</h3>
                    </div>
                    <div className="p-6 space-y-3">
                       {filteredTeachers.map(t => {
                         const teacherSubjects = subjects
                           .filter(s => t.subject_ids?.includes(s.id))
                           .map(s => s.name)
                           .join(', ');

                         return (
                           <div key={t.id} className="p-5 bg-slate-50 border border-slate-100 rounded-3xl flex flex-col gap-4">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-4">
                                   <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center font-black text-indigo-600 text-xs">{t.code}</div>
                                   <div>
                                     <p className="text-sm font-black text-[#00174b] uppercase">{t.name}</p>
                                     <p className="text-[10px] font-bold text-slate-400">{t.email}</p>
                                   </div>
                                </div>
                                <span className={cn(
                                  "px-3 py-1 text-[9px] font-black rounded-lg uppercase tracking-widest",
                                  ((t as any).status === 'Inativo') ? "bg-slate-200 text-slate-500" : "bg-emerald-50 text-emerald-600"
                                )}>
                                  {(t as any).status || 'Ativo'}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1.5 pt-3 border-t border-slate-200/50">
                                 {subjects.filter(s => t.subject_ids?.includes(s.id)).map((s, sIdx) => (
                                   <span key={`rep-tsub-${s.id}-${sIdx}`} className="px-2 py-0.5 bg-white border border-slate-200 text-[8px] font-black text-indigo-500 uppercase rounded-md tracking-tighter">
                                     {s.name}
                                   </span>
                                 ))}
                                 {!t.subject_ids?.length && <span className="text-[9px] font-bold text-slate-300 uppercase">Sem disciplina vinculada</span>}
                              </div>
                           </div>
                         );
                       })}
                    </div>
                </div>

                <div className="bg-white rounded-[3rem] border border-slate-100 shadow-sm overflow-hidden">
                    <div className="p-6 border-b border-slate-50 flex items-center justify-between">
                       <div className="flex items-center gap-4">
                        <BookOpen className="text-amber-600" size={24} />
                        <h3 className="text-sm font-black uppercase tracking-widest text-[#00174b]">Matriz Curricular</h3>
                       </div>
                       <div className="flex items-center gap-3">
                          <div className="flex items-center gap-2 bg-slate-50 p-1 rounded-xl border border-slate-100">
                            <select
                              value={subjectSemesterFilter}
                              onChange={(e) => setSubjectSemesterFilter(e.target.value)}
                              title="Filtrar disciplinas por semestre"
                              className="px-3 py-1.5 text-[9px] font-black uppercase tracking-widest bg-transparent border-none focus:ring-0 text-slate-500"
                            >
                              <option value="Todos">Todos Semestres</option>
                              <option value="1º Sem.">1º Semestre</option>
                              <option value="2º Sem.">2º Semestre</option>
                            </select>
                          </div>
                          <div className="flex items-center gap-2 bg-slate-50 p-1 rounded-xl border border-slate-100">
                             {(['Ativo', 'Inativo', 'Todos'] as const).map((status) => (
                               <button
                              key={status}
                              title={`Filtrar disciplinas com status ${status}`}
                              onClick={() => setSubjectStatusFilter(status)}
                              className={cn(
                                "px-3 py-1.5 text-[9px] font-black uppercase tracking-widest rounded-lg transition-all",
                                subjectStatusFilter === status 
                                  ? "bg-white text-amber-600 shadow-sm border border-slate-100" 
                                  : "text-slate-400 hover:text-slate-600"
                              )}
                            >
                              {status}
                            </button>
                          ))}
                       </div>
                    </div>
                    </div>
                    <div className="p-6 space-y-3">
                       {filteredSubjects.map((s, sIdx) => (
                         <div key={`rep-s2-${s.id || s.code || sIdx}-${sIdx}`} className="p-5 bg-slate-50 border border-slate-100 rounded-3xl flex items-center justify-between">
                            <div className="flex items-center gap-4">
                               <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center font-black text-amber-600 text-xs">{s.code}</div>
                               <div>
                                 <p className="text-sm font-black text-[#00174b] uppercase">{s.name}</p>
                               </div>
                            </div>
                            <span className={cn(
                               "px-3 py-1 text-[9px] font-black rounded-lg uppercase tracking-widest",
                               s.status === 'Inativo' ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-600"
                            )}>
                               {s.status || 'Ativo'}
                            </span>
                         </div>
                       ))}
                    </div>
                </div>
             </div>
          </div>
        )}

        {false && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700 print:hidden">
             {/* Unified Style Header */}
             <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-slate-200 no-print">
                <div className="flex items-center gap-4">
                   <div className="w-12 h-12 p-2 bg-white rounded-lg border border-slate-200 no-print flex items-center justify-center group overflow-hidden relative">
                      {institution?.logo_url ? (
                         <img src={institution.logo_url} alt="Logo" className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-500 relative z-10" referrerPolicy="no-referrer" />
                      ) : (
                         <School size={20} className="text-slate-600 relative z-10" />
                      )}
                   </div>
                   <div>
                      <h2 className="text-xl font-bold text-slate-900 tracking-tight uppercase">
                         Diário de Classe Consolidado
                      </h2>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 mt-1">
                         <div className="flex items-center gap-1.5 font-sans">
                            <span className="w-1.5 h-1.5 bg-slate-400" />
                            <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest">{institution?.name || 'CENTRO DE ENSINO'}</p>
                         </div>
                         <div className="hidden sm:block w-1 h-1 bg-slate-300" />
                         <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-widest bg-slate-100/60 px-3 py-1 rounded-lg border border-slate-200/50">Boletim Escolar & Rendimento</p>
                      </div>
                   </div>
                </div>

                {selectedDiarioClass && (
                   <div className="flex flex-wrap items-center gap-4">
                      <div className="px-4 py-2 bg-slate-100/60 border border-slate-200 text-slate-700 rounded-lg text-[10px] font-semibold uppercase tracking-[0.12em] flex items-center gap-2.5 transition-all shadow-sm leading-none">
                         <span className="relative flex h-1.5 w-1.5">
                            <span className="relative inline-flex bg-slate-400 h-1.5 w-1.5"></span>
                         </span>
                         <span>{diarioClassResults.length} Alunos na Pauta</span>
                      </div>
                   </div>
                )}
             </div>

             {/* Main Content Card Frame */}
             <div className="bg-white rounded-lg border border-slate-200 shadow-sm text-slate-900 overflow-hidden">
                {/* Filter Bar */}
                <div className="p-4 md:p-5 border-b border-slate-200 bg-slate-50 sticky top-0 z-20 shadow-none">
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-2">
                         <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest ml-1">Turma</label>
                         <div className="relative group">
                            <div className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 bg-white rounded-lg flex items-center justify-center text-slate-400 border border-slate-205">
                               <School size={16} />
                            </div>
                            <select
                              value={selectedDiarioClass}
                              title="Selecionar turma para o diário integrado"
                              onChange={(e) => {
                                setSelectedDiarioClass(e.target.value);
                                setDiarioSearch('');
                              }}
                              className="w-full pl-13 pr-8 py-3 bg-white border border-slate-200 rounded-lg text-[12px] font-semibold text-slate-800 appearance-none transition-all outline-none"
                            >
                              <option value="">SELECIONAR TURMA...</option>
                              {[...scopedClasses]
                                .sort((a, b) => {
                                  const actA = !a.status || a.status === 'Ativo';
                                  const actB = !b.status || b.status === 'Ativo';
                                  if (actA !== actB) return actA ? -1 : 1;
                                  return (a.name || '').localeCompare(b.name || '', 'pt-BR');
                                })
                                .map((c, cIdx) => {
                                  const tag = c.status && c.status !== 'Ativo' ? ` [${String(c.status).toUpperCase()}]` : '';
                                  return (
                                    <option key={`rep-opt-c-${c.id || c.code || cIdx}-${cIdx}`} value={c.id}>{c.name}{tag}</option>
                                  );
                                })}
                            </select>
                            <ChevronDown className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 transition-colors pointer-events-none" size={16} />
                         </div>
                      </div>

                      {selectedDiarioClass && (
                         <div className="space-y-2">
                            <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest ml-1">Buscar Aluno</label>
                            <div className="relative group">
                               <div className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 bg-white rounded-lg flex items-center justify-center text-slate-400 border border-slate-205">
                                  <Search size={16} />
                               </div>
                               <input
                                 type="text"
                                 title="Pesquisar aluno por nome ou matrícula no diário"
                                 value={diarioSearch}
                                 onChange={(e) => setDiarioSearch(e.target.value)}
                                 placeholder="BUSCAR POR NOME OU RA..."
                                 className="w-full pl-13 pr-4 py-3 bg-white border border-slate-200 rounded-lg text-[12px] font-semibold text-slate-850 appearance-none outline-none transition-all placeholder:text-slate-400"
                               />
                            </div>
                         </div>
                      )}
                   </div>
                </div>

                {/* Display Body */}
                {!selectedDiarioClass ? (
                   <div className="p-8">
                      <div className="bg-slate-50 border border-slate-205 p-5 rounded-lg flex items-center gap-4 text-slate-700 shadow-sm transition-all duration-500">
                         <div className="w-10 h-10 bg-slate-100 rounded-lg flex items-center justify-center text-slate-500 flex-shrink-0 shadow-sm">
                            <Info size={18} />
                         </div>
                         <div>
                            <h4 className="text-[11px] font-bold text-slate-800 uppercase tracking-widest leading-normal">Nenhuma seleção ativa</h4>
                            <p className="text-[10px] text-slate-500 leading-relaxed font-semibold uppercase tracking-wider mt-0.5">Selecione uma turma ativa no filtro acima para visualizar o boletim integrado de notas, presença e emitir os certificados de conclusão de curso.</p>
                         </div>
                      </div>
                   </div>
                ) : (
                  (() => {
                    const classObj = classes.find(c => c.id === selectedDiarioClass);
                    const classSubjects = getClassSubjects(classObj, subjects, assessments, dbGrades, attendanceData);

                    // Calculations per student
                    const results = diarioClassResults;

                    // Filtering results for display
                    const term = diarioSearch.trim();
                    const filteredResults = term ? results.filter(r => 
                      matchesStudentSearch(r.student, term)
                    ) : results;

                    const handleDiarioSort = (key: string, subId?: string) => {
                      setDiarioSort(prev => {
                        if (prev && prev.key === key && prev.subId === subId) {
                          return { key, subId, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
                        }
                        return { key, subId, direction: 'asc' };
                      });
                    };

                    const renderSortIcon = (key: string, subId?: string) => {
                      if (!diarioSort || diarioSort.key !== key || (subId && diarioSort.subId !== subId)) {
                        return <ArrowUpDown size={10} className="text-slate-400 ml-1.5 opacity-55 inline-block" />;
                      }
                      return diarioSort.direction === 'asc' 
                        ? <ArrowUp size={10} className="text-blue-600 ml-1.5 font-bold inline-block" />
                        : <ArrowDown size={10} className="text-blue-600 ml-1.5 font-bold inline-block" />;
                    };

                    const sortedResults = [...filteredResults];
                    if (diarioSort) {
                      const { key, subId, direction } = diarioSort;
                      sortedResults.sort((a, b) => {
                        let valA: any = '';
                        let valB: any = '';

                        if (key === 'student') {
                          valA = a.student.name || '';
                          valB = b.student.name || '';
                        } else if (key === 'presence') {
                          valA = a.presencePercentage || 0;
                          valB = b.presencePercentage || 0;
                        } else if (key === 'status') {
                          valA = a.finalStatus || '';
                          valB = b.finalStatus || '';
                        } else if (key === 'subject' && subId) {
                          const gradeA = a.subjectGrades.find(sg => sg.subjectId === subId);
                          const gradeB = b.subjectGrades.find(sg => sg.subjectId === subId);
                          valA = gradeA && gradeA.grade !== null ? gradeA.grade : -1;
                          valB = gradeB && gradeB.grade !== null ? gradeB.grade : -1;
                        }

                        if (typeof valA === 'string' && typeof valB === 'string') {
                          return direction === 'asc'
                            ? valA.localeCompare(valB, 'pt-BR')
                            : valB.localeCompare(valA, 'pt-BR');
                        } else {
                          if (valA < valB) return direction === 'asc' ? -1 : 1;
                          if (valA > valB) return direction === 'asc' ? 1 : -1;
                          return 0;
                        }
                      });
                    }

                    // Summary stats calculation
                    const total = results.length;
                    const approved = results.filter(r => r.finalStatus === 'Aprovado').length;
                    const recuperation = results.filter(r => r.finalStatus === 'Recuperação').length;
                    const failed = results.filter(r => r.finalStatus === 'Reprovado').length;
                    const pending = results.filter(r => r.finalStatus === 'Pendente').length;

                    return (
                      <div className="p-6 space-y-6">
                        {/* Class Summary widgets */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                           <div className="bg-slate-50 border border-slate-200 p-5 rounded-lg shadow-none">
                             <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Alunos na Pauta</p>
                             <h4 className="text-2xl font-bold text-slate-800 mt-1">{total}</h4>
                           </div>
                           <div className="bg-emerald-50/50 border border-emerald-250 p-5 rounded-lg shadow-none border-l-4 border-l-emerald-600">
                             <p className="text-[10px] font-bold text-emerald-805 uppercase tracking-widest">Aprovados</p>
                             <h4 className="text-2xl font-bold text-emerald-600 mt-1">{approved}</h4>
                           </div>
                           <div className="bg-amber-50/50 border border-amber-250 p-5 rounded-lg shadow-none border-l-4 border-l-amber-600">
                             <p className="text-[10px] font-bold text-amber-805 uppercase tracking-widest">Em Recuperação</p>
                             <h4 className="text-2xl font-bold text-amber-500 mt-1">{recuperation}</h4>
                           </div>
                           <div className="bg-rose-50/50 border border-rose-250 p-5 rounded-lg shadow-none border-l-4 border-l-rose-600">
                             <p className="text-[10px] font-bold text-rose-805 uppercase tracking-widest">Reprovados</p>
                             <h4 className="text-2xl font-bold text-rose-500 mt-1">{failed + pending}</h4>
                           </div>
                        </div>

                        {/* Diário de Classe Table */}
                        <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden">
                           <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                              <h4 className="text-[10px] font-extrabold text-slate-800 uppercase tracking-widest">Quadro Geral de Rendimento e Presença</h4>
                              <span className="text-[9px] font-bold text-slate-600 bg-slate-200/60 px-3 py-1.5 rounded-lg border border-slate-300 uppercase tracking-widest">
                                {classSubjects.length} Disciplinas Ativas nesta Turma
                              </span>
                           </div>

                           {sortedResults.length === 0 ? (
                             <div className="py-12 text-center text-slate-400 font-bold text-xs uppercase tracking-widest">Nenhum aluno correspondente encontrado.</div>
                           ) : (
                             <div className="overflow-x-auto">
                               <table className="w-full text-left border-collapse">
                                  <thead>
                                     <tr className="bg-slate-50/50 border-b border-slate-200">
                                        <th className="px-6 py-4 text-[9px] font-bold text-slate-500 uppercase tracking-widest cursor-pointer hover:bg-slate-100 transition-colors select-none" onClick={() => handleDiarioSort('student')}><div className="flex items-center gap-1"><span>Aluno</span>{renderSortIcon('student')}</div></th>
                                        {classSubjects.map(sub => (
                                           <th
                                             key={sub.id}
                                             className="px-4 py-3 text-center cursor-pointer hover:bg-slate-100 transition-colors select-none min-w-[140px] max-w-[220px]"
                                             title={`${sub.code ? `${sub.code} - ` : ''}${sub.name}`}
                                             onClick={() => handleDiarioSort('subject', sub.id)}
                                           >
                                             <div className="flex flex-col items-center justify-center gap-0.5 leading-tight">
                                               {sub.code && (
                                                 <span className="text-[8.5px] font-mono font-bold text-slate-400 tracking-wider">
                                                   {sub.code}
                                                 </span>
                                               )}
                                               <div className="flex items-center justify-center gap-1">
                                                 <span className="text-[9.5px] font-bold text-slate-700 uppercase leading-snug line-clamp-2">
                                                   {sub.name}
                                                 </span>
                                                 {renderSortIcon('subject', sub.id)}
                                               </div>
                                             </div>
                                           </th>
                                         ))}
                                        <th className="px-6 py-4 text-[9px] font-bold text-slate-500 uppercase tracking-widest text-center cursor-pointer hover:bg-slate-100 transition-colors select-none" onClick={() => handleDiarioSort('presence')}><div className="flex items-center justify-center gap-1"><span>Presença</span>{renderSortIcon('presence')}</div></th>
                                        <th className="px-6 py-4 text-[9px] font-bold text-slate-500 uppercase tracking-widest text-center cursor-pointer hover:bg-slate-100 transition-colors select-none" onClick={() => handleDiarioSort('status')}><div className="flex items-center justify-center gap-1"><span>Status</span>{renderSortIcon('status')}</div></th>
                                     </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                     {sortedResults.map(res => {
                                       const minPresenceRequired = 100 - (academicParams.absence_limit_percentage || 25);
                                       
                                       return (
                                         <tr key={res.student.id} className="hover:bg-slate-50/40 transition-colors group">
                                            <td className="px-6 py-4">
                                               <div className="flex flex-wrap items-center gap-1.5">
                                                 <p className="text-xs font-bold text-slate-800 uppercase tracking-tight">{res.student.name}</p>
                                                 {!isStudentActive(res.student) && (
                                                   <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[8.5px] font-bold uppercase tracking-wider">
                                                     {getInactiveStudentTag(res.student)}
                                                   </span>
                                                 )}
                                               </div>
                                               <p className="text-[9.5px] font-mono font-bold text-slate-600 uppercase tracking-wide mt-0.5">Matrícula: {formatRegistrationNumber(res.student.registration_number)}</p>
                                            </td>
                                            {res.subjectGrades.map((sg, i) => (
                                              <td key={i} className="px-6 py-4 text-center">
                                                 {sg.grade !== null ? (
                                                   <span className={cn(
                                                     "px-2 py-1 text-xs font-bold font-mono inline-block min-w-10 text-center rounded-lg border shadow-sm",
                                                     sg.isApproved ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-rose-50 text-rose-700 border-rose-200"
                                                   )}>
                                                     {sg.grade.toFixed(1).replace('.', ',')}
                                                   </span>
                                                 ) : (
                                                   <span className="text-xs font-bold text-slate-350 uppercase">-</span>
                                                 )}
                                              </td>
                                            ))}
                                            <td className="px-6 py-4 text-center">
                                               <div className="inline-flex flex-col items-center">
                                                  <span className={cn(
                                                    "text-xs font-bold font-mono tracking-tight",
                                                    res.presencePercentage >= minPresenceRequired ? "text-slate-800" : "text-rose-600"
                                                  )}>
                                                    {Math.round(res.presencePercentage)}%
                                                  </span>
                                                  <span className="text-[8.5px] font-bold text-slate-400 uppercase tracking-wider">({res.absences} faltas)</span>
                                               </div>
                                            </td>
                                            <td className="px-6 py-4 text-center">
                                               <span className={cn(
                                                  "px-2.5 py-1 rounded-lg text-[9px] font-bold uppercase tracking-widest inline-block w-28 text-center border shadow-sm",
                                                  res.finalStatus === 'Aprovado' ? "bg-emerald-50 text-emerald-600 border-emerald-200" :
                                                  res.finalStatus === 'Recuperação' ? "bg-amber-50 text-amber-600 border-amber-200" :
                                                  res.finalStatus === 'Pendente' ? "bg-slate-50 text-slate-550 border-slate-200" :
                                                  "bg-rose-50 text-rose-600 border-rose-200"
                                               )}>
                                                  {res.finalStatus === 'Aprovado' ? 'Aprovado' :
                                                   res.finalStatus === 'Recuperação' ? 'Recuperação' :
                                                   res.finalStatus === 'Pendente' ? 'Pendente' : 'Reprovado'}
                                               </span>
                                            </td>
                                            <td className="px-6 py-4 text-right hidden">
                                               {res.certificate ? (
                                                 <div className="flex items-center justify-end gap-2">
                                                    <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 uppercase tracking-widest flex items-center gap-1 shadow-sm select-none">
                                                       <CheckCircle2 size={10} /> Emitido
                                                    </span>
                                                    <button
                                                      onClick={() => setViewingCertificate({ ...res.certificate, student_name: res.certificate.student_name || res.student.name })}
                                                      className="p-1.5 text-slate-600 bg-white border border-slate-200 hover:border-slate-400 rounded-lg transition-all cursor-pointer shadow-sm"
                                                      title="Reimprimir Diploma"
                                                    >
                                                       <Printer size={13} />
                                                    </button>
                                                     <button
                                                       onClick={() => handleDeleteCertificate(res.certificate.id, res.student.name)}
                                                       className="p-1.5 text-rose-600 bg-white border border-rose-200 hover:border-rose-450 hover:bg-rose-50 rounded-lg transition-all cursor-pointer shadow-sm ml-1"
                                                       title="Desfazer/Excluir Diploma"
                                                     >
                                                        <Trash2 size={13} />
                                                     </button>
                                                 </div>
                                               ) : (
                                                 <button
                                                   disabled={res.finalStatus !== 'Aprovado'}
                                                   title="Emitir certificado ou diploma para este aluno"
                                                   onClick={() => {
                                                     setCertificateForm({
                                                       course: `${classObj?.name || 'Curso Conciliar'}`,
                                                       type: 'conclusão',
                                                       issuance_date: new Date().toISOString().split('T')[0]
                                                     });
                                                     setSelectedStudentId(res.student.id); setIssuingStudent(res);
                                                   }}
                                                   className={cn(
                                                     "px-3 py-1.5 rounded-lg text-[9px] font-bold uppercase tracking-widest transition-all",
                                                     res.finalStatus === 'Aprovado' 
                                                       ? "bg-slate-800 text-white hover:bg-slate-900 border border-slate-800 cursor-pointer shadow-sm text-center relative tracking-widest active:scale-95" 
                                                       : "bg-slate-50 text-slate-300 border border-slate-200 cursor-not-allowed select-none"
                                                   )}
                                                 >
                                                   Emitir Doc
                                                 </button>
                                               )}
                                            </td>
                                         </tr>
                                       );
                                     })}
                                  </tbody>
                               </table>
                              </div>
                            )}
                        </div>
                      </div>
                     );
                  })()
                )}
             </div>
          </div>
        )}
      </div>

      {/* Interactive Modal: Issue Certificate (issuingStudent) */}
      {issuingStudent && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4 z-[9999] animate-in fade-in duration-300">
           <div className="bg-white rounded-lg shadow-2xl border border-slate-200 max-w-sm w-full p-6 space-y-5 animate-in zoom-in-95 duration-200 text-slate-850">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                 <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-700">
                       <Award size={16} />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-widest">Emitir Certificado</h4>
                    </div>
                 </div>
                 <button
                   onClick={() => setIssuingStudent(null)}
                   title="Fechar janela de emissão de certificado"
                   className="text-slate-400 hover:text-slate-600 transition-colors"
                 >
                   <X size={15} />
                 </button>
              </div>

              <form onSubmit={handleIssueCertificate} className="space-y-4">
                 <div>
                    <label className="text-[10px] text-slate-500 font-bold uppercase tracking-widest block mb-1.5">Estudante Destinatário</label>
                    <select
                       required
                       title="Selecione o aluno destinatário ou todos os aprovados"
                       className="w-full px-4 py-3 bg-white border border-slate-200 focus:border-slate-400 rounded-lg text-xs font-semibold text-slate-805 outline-none font-sans"
                       value={selectedStudentId}
                       onChange={(e) => setSelectedStudentId(e.target.value)}
                     >
                       <option value="all">Todos os Alunos Aprovados no Diário ({diarioClassResults.filter(r => r.finalStatus === 'Aprovado').length})</option>
                       {diarioClassResults.map(res => (
                         <option key={res.student.id} value={res.student.id}>{res.student.name} ({res.finalStatus === 'Aprovado' ? 'Aprovado' : 'Pend./Reprov.'})</option>
                       ))}
                     </select>
                 </div>

                 {/* Requirement indicators and validation feedback */}
                 {(() => {
                   if (selectedStudentId !== 'all') {
                     const currentRes = diarioClassResults.find(r => r.student.id === selectedStudentId);
                     if (!currentRes) return null;

                     const studentObj = currentRes.student;
                     const fStatus = currentRes.finalStatus;

                     let yearsCompleted = 0;
                     if (studentObj.start_date) {
                       let startYearStr = '';
                       if (studentObj.start_date.includes('/')) {
                         startYearStr = studentObj.start_date.split('/').pop() || '';
                       } else if (studentObj.start_date.includes('-')) {
                         startYearStr = studentObj.start_date.split('-')[0] || '';
                       }
                       const startYear = parseInt(startYearStr, 10);
                       const issuanceYear = new Date(certificateForm.issuance_date).getFullYear();
                       if (!isNaN(startYear) && !isNaN(issuanceYear)) {
                         yearsCompleted = issuanceYear - startYear;
                       }
                     }

                     const completedDisciplines = dbGrades.filter(g => 
                       g.student_id === studentObj.id && 
                       g.period === 'Resultado Final' && 
                       g.value !== null && g.value !== undefined && g.value !== '' &&
                       (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) >= (academicParams.approval_grade || 7.0)
                     ).length;

                     const studentClass = classes.find(c => c.id === studentObj.class_id);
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
                           <p className="font-bold">Qualquer emissão de certificado ou diploma exige que o estudante atinja status de "Aprovado" (média e presenças suficientes).</p>
                         </div>
                       );
                     }

                     if (certificateForm.type === 'honra' && !diplomaRequirementsMet) {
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
                           <p className="text-[10px] font-bold text-amber-700">Os botões de Imprimir e Registrar estão desativados.</p>
                         </div>
                       );
                     }
                   }
                   return null;
                 })()}

                 <div>
                    <label className="text-[10px] text-slate-500 font-bold uppercase tracking-widest block mb-1.5">Curso / Turma</label>
                    <input
                      type="text"
                      required
                      title="Informe o nome do curso ou turma para o certificado"
                      className="w-full px-4 py-3 bg-white border border-slate-200 focus:border-slate-400 rounded-lg text-xs font-semibold text-slate-800 transition-all outline-none"
                      value={certificateForm.course}
                      onChange={(e) => setCertificateForm({ ...certificateForm, course: e.target.value })}
                    />
                 </div>

                 <div className="grid grid-cols-2 gap-4">
                    <div>
                       <label className="text-[10px] text-slate-500 font-bold uppercase tracking-widest block mb-1.5">Tipo do Documento</label>
                       <select
                         required
                         title="Selecione o modelo de certificado ou diploma"
                         className="w-full px-4 py-3 bg-white border border-slate-200 focus:border-slate-400 rounded-lg text-xs font-semibold text-slate-800 outline-none"
                         value={certificateForm.type}
                         onChange={(e) => setCertificateForm({ ...certificateForm, type: e.target.value as 'conclusão' | 'participação' | 'honra' })}
                       >
                         <option value="conclusão">Certificado de Conclusão</option>
                         <option value="participação">Modelo Solene para Formação Teológica</option>
                         <option value="honra">Modelo Tradicional de Diploma</option>
                       </select>
                    </div>

                    <div>
                       <div className="flex items-center justify-between mb-1.5">
                         <label className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">Data do Documento</label>
                         {certificateForm.issuance_date && !isValidDateString(certificateForm.issuance_date) && (
                           <span className="text-[9px] font-bold text-rose-600">Inválida</span>
                         )}
                       </div>
                       <input
                         type="date"
                         required
                         min={DATE_INPUT_MIN}
                         max={DATE_INPUT_MAX}
                         title="Selecione a data de emissão do documento"
                         className={cn(
                           "w-full px-4 py-3 bg-white border rounded-lg text-xs font-semibold text-slate-805 outline-none",
                           certificateForm.issuance_date && !isValidDateString(certificateForm.issuance_date)
                             ? "border-rose-500 bg-rose-50/40 focus:border-rose-600"
                             : "border-slate-200 focus:border-slate-400"
                         )}
                         value={certificateForm.issuance_date}
                         onChange={(e) => setCertificateForm({ ...certificateForm, issuance_date: sanitizeDateInput(e.target.value, certificateForm.issuance_date) })}
                       />
                    </div>
                 </div>

                 <div className="flex gap-3 pt-3">
                    <button
                      type="button"
                      title="Fechar janela sem emitir"
                      onClick={() => setIssuingStudent(null)}
                      className="flex-1 py-2.5 bg-white border border-slate-200 hover:border-slate-400 text-slate-500 text-[9px] font-bold uppercase tracking-widest rounded-lg transition-all"
                    >
                      Fechar
                    </button>
                    <button
                      type="button"
                      title="Visualizar e imprimir certificado"
                      onClick={handlePrintPreviewFromForm}
                      disabled={(() => {
                        if (selectedStudentId === 'all') return false;
                        const currentRes = diarioClassResults.find(r => r.student.id === selectedStudentId);
                        if (!currentRes) return true;
                        if (currentRes.finalStatus !== 'Aprovado') return true;

                        if (certificateForm.type === 'honra') {
                          let yearsCompleted = 0;
                          const studentObj = currentRes.student;
                          if (studentObj.start_date) {
                            let startYearStr = '';
                            if (studentObj.start_date.includes('/')) {
                              startYearStr = studentObj.start_date.split('/').pop() || '';
                            } else if (studentObj.start_date.includes('-')) {
                              startYearStr = studentObj.start_date.split('-')[0] || '';
                            }
                            const startYear = parseInt(startYearStr, 10);
                            const issuanceYear = new Date(certificateForm.issuance_date).getFullYear();
                            if (!isNaN(startYear) && !isNaN(issuanceYear)) {
                              yearsCompleted = issuanceYear - startYear;
                            }
                          }

                          const completedDisciplines = dbGrades.filter(g => 
                            g.student_id === studentObj.id && 
                            g.period === 'Resultado Final' && 
                            g.value !== null && g.value !== undefined && g.value !== '' &&
                            (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) >= (academicParams.approval_grade || 7.0)
                          ).length;

                          const studentClass = classes.find(c => c.id === studentObj.class_id);
                          const isSpecialClass = studentClass?.is_special === true;
                          if (isSpecialClass) {
                            return yearsCompleted < 1;
                          }
                          return yearsCompleted < 4 && completedDisciplines < 16;
                        }
                        return false;
                      })()}
                      className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-900 border border-slate-800 text-white text-[9px] font-bold uppercase tracking-widest rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                       <Printer size={12} /> Imprimir
                    </button>
                    <button
                      type="submit"
                      title="Registrar emissão do documento no histórico"
                      disabled={isSubmittingCert || (() => {
                        if (selectedStudentId === 'all') return false;
                        const currentRes = diarioClassResults.find(r => r.student.id === selectedStudentId);
                        if (!currentRes) return true;
                        if (currentRes.finalStatus !== 'Aprovado') return true;

                        if (certificateForm.type === 'honra') {
                          let yearsCompleted = 0;
                          const studentObj = currentRes.student;
                          if (studentObj.start_date) {
                            let startYearStr = '';
                            if (studentObj.start_date.includes('/')) {
                              startYearStr = studentObj.start_date.split('/').pop() || '';
                            } else if (studentObj.start_date.includes('-')) {
                              startYearStr = studentObj.start_date.split('-')[0] || '';
                            }
                            const startYear = parseInt(startYearStr, 10);
                            const issuanceYear = new Date(certificateForm.issuance_date).getFullYear();
                            if (!isNaN(startYear) && !isNaN(issuanceYear)) {
                              yearsCompleted = issuanceYear - startYear;
                            }
                          }

                          const completedDisciplines = dbGrades.filter(g => 
                            g.student_id === studentObj.id && 
                            g.period === 'Resultado Final' && 
                            g.value !== null && g.value !== undefined && g.value !== '' &&
                            (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) >= (academicParams.approval_grade || 7.0)
                          ).length;

                          const studentClass = classes.find(c => c.id === studentObj.class_id);
                          const isSpecialClass = studentClass?.is_special === true;
                          if (isSpecialClass) {
                            return yearsCompleted < 1;
                          }
                          return yearsCompleted < 4 && completedDisciplines < 16;
                        }
                        return false;
                      })()}
                      className={cn(
                        "flex-1 py-2.5 bg-slate-800 hover:bg-slate-900 border border-slate-800 text-white text-[9px] font-bold uppercase tracking-widest rounded-lg transition-all shadow-md active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer",
                        isSubmittingCert && "opacity-50 cursor-not-allowed"
                      )}
                    >
                       {isSubmittingCert ? 'Registrando...' : 'Registrar'}
                    </button>
                 </div>
              </form>
           </div>
        </div>
      )}
      {viewingCertificate && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4 z-[9999] animate-in fade-in duration-300 print:hidden">
           <div className="bg-white rounded-lg shadow-2xl border border-slate-200 max-w-sm w-full p-6 space-y-5 animate-in zoom-in-95 duration-200 text-slate-850">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                 <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-705">
                       <Printer size={16} />
                    </div>
                    <div>
                       <h4 className="text-xs font-bold text-slate-800 uppercase tracking-widest leading-none">Opções de Impressão</h4>
                       <p className="text-[8px] text-slate-400 font-bold uppercase tracking-widest mt-1">Código de Registro: {viewingCertificate.verification_code || 'N/A'}</p>
                    </div>
                 </div>
                 <button
                   onClick={() => setViewingCertificate(null)}
                   title="Fechar opções de impressão"
                   className="text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                 >
                   <X size={15} />
                 </button>
              </div>

              <form 
                onSubmit={(e) => {
                  e.preventDefault();
                  handlePrintSelectedFromForm();
                }} 
                className="space-y-4"
              >
                 <div>
                    <label className="text-[10px] text-slate-500 font-bold uppercase tracking-widest block mb-1.5 font-sans">Estudante Destinatário</label>
                    <select
                       required
                       title="Selecione o aluno ou lote para impressão"
                       className="w-full px-4 py-3 bg-white border border-slate-200 focus:border-slate-400 rounded-lg text-xs font-semibold text-slate-805 outline-none font-sans"
                       value={printFormStudentId}
                       onChange={(e) => setPrintFormStudentId(e.target.value)}
                     >
                       <option value="single">{viewingCertificate.student_name} (Apenas {getStudentName(viewingCertificate, students).split(' ')[0]})</option>
                       <option value="all">Todos os Alunos Aprovados ({diarioClassResults.filter(r => r.finalStatus === 'Aprovado').length})</option>
                       {diarioClassResults.filter(r => r.finalStatus === 'Aprovado' && r.student.id !== viewingCertificate.student_id).map(res => (
                         <option key={res.student.id} value={res.student.id}>{res.student.name}</option>
                       ))}
                     </select>
                 </div>

                 <div>
                    <label className="text-[10px] text-slate-500 font-bold uppercase tracking-widest block mb-1.5 font-sans">Curso / Turma</label>
                    <input
                      type="text"
                      required
                      title="Editar nome do curso ou turma para impressão"
                      className="w-full px-4 py-3 bg-white border border-slate-200 focus:border-slate-400 rounded-lg text-xs font-semibold text-slate-800 transition-all outline-none font-sans"
                      value={printFormCourse}
                      onChange={(e) => setPrintFormCourse(e.target.value)}
                    />
                 </div>

                 <div className="grid grid-cols-2 gap-4">
                    <div>
                       <label className="text-[10px] text-slate-500 font-bold uppercase tracking-widest block mb-1.5 font-sans">Tipo do Documento</label>
                       <select
                         required
                         title="Selecione o modelo ou tipo de documento para impressão"
                         className="w-full px-4 py-3 bg-white border border-slate-200 focus:border-slate-400 rounded-lg text-xs font-semibold text-slate-800 outline-none font-sans"
                         value={printFormType}
                         onChange={(e) => setPrintFormType(e.target.value as 'conclusão' | 'participação' | 'honra')}
                       >
                         <option value="conclusão">Certificado de Conclusão</option>
                         <option value="participação">Modelo Solene para Formação Teológica</option>
                         <option value="honra">Modelo Tradicional de Diploma</option>
                       </select>
                    </div>

                    <div>
                       <div className="flex items-center justify-between mb-1.5">
                         <label className="text-[10px] text-slate-500 font-bold uppercase tracking-widest font-sans">Data do Documento</label>
                         {printFormDate && !isValidDateString(printFormDate) && (
                           <span className="text-[9px] font-bold text-rose-600 font-sans">Inválida</span>
                         )}
                       </div>
                       <input
                         type="date"
                         required
                         min={DATE_INPUT_MIN}
                         max={DATE_INPUT_MAX}
                         title="Definir a data que constará no documento impresso"
                         className={cn(
                           "w-full px-4 py-3 bg-white border rounded-lg text-xs font-semibold text-slate-805 outline-none font-sans",
                           printFormDate && !isValidDateString(printFormDate)
                             ? "border-rose-500 bg-rose-50/40 focus:border-rose-600"
                             : "border-slate-200 focus:border-slate-400"
                         )}
                         value={printFormDate}
                         onChange={(e) => setPrintFormDate(sanitizeDateInput(e.target.value, printFormDate))}
                       />
                    </div>
                 </div>

                 <div className="flex gap-3 pt-3">
                    <button
                      type="button"
                      title="Fechar janela de preparação de impressão"
                      onClick={() => setViewingCertificate(null)}
                      className="flex-1 py-2.5 bg-white border border-slate-200 hover:border-slate-400 text-slate-500 text-[9px] font-bold uppercase tracking-widest rounded-lg transition-all cursor-pointer"
                    >
                      Fechar
                    </button>
                    <button
                      type="submit"
                      title="Gerar visualização e imprimir o documento selecionado"
                      className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-900 border border-slate-800 text-white text-[9px] font-bold uppercase tracking-widest rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer shadow-sm active:scale-95"
                    >
                       <Printer size={12} /> Imprimir
                    </button>
                 </div>
              </form>
           </div>
        </div>
      )}
      {/* Dynamic landscape CSS layer injected on print when certificate is active */}
      {(viewingCertificate || (printList && printList.length > 0)) && (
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
              height: ${printList && printList.length > 0 ? 'auto' : '210mm'} !important;
              margin: 0 !important;
              padding: 0 !important;
              font-size: 16px !important;
              line-height: 1.5 !important;
              overflow: ${printList && printList.length > 0 ? 'visible' : 'hidden'} !important;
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

            #printable-certificate, .certificate-printable-item {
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
             }
            #printable-certificate {
               position: absolute !important;
               left: 0 !important;
               top: 0 !important;
             }
             .certificate-printable-item {
               position: relative !important;
               page-break-after: always !important;
               break-after: always !important;
             }
             .certificate-printable-item:last-child {
               page-break-after: auto !important;
               break-after: auto !important;
             }
            #printable-certificate *, .certificate-printable-item * {
              visibility: visible !important;
            }
          }
        `}} />
      )}

      {/* Printable Certificate List (A4 Landscape Frame) - Rendered via React Portal directly into body */}
      {printList && printList.length > 0 && typeof document !== 'undefined' && createPortal(
        <div id="printable-certificate-list" className="hidden print:block absolute left-0 top-0 w-[297mm] z-[99999] bg-white">
          {printList.map((certItem) => (
             <div 
               key={certItem.id || certItem.student_id} 
               className="certificate-printable-item relative w-[297mm] h-[210mm] max-h-[210mm] max-w-[297mm] m-0 p-0 overflow-hidden box-border bg-white"
             >
                <div
                  className="certificate-sheet absolute left-0 top-0 bg-white text-black font-serif flex flex-col justify-between p-[10mm] text-center box-border"
                  style={{
                    width: '990px',
                    height: '700px',
                    transform: 'scale(1.1338)',
                    transformOrigin: 'top left'
                  }}
                >
                  <div className={getCertificateBorderClassName(certItem.type)}>
                     {renderCertificateDecorations(certItem.type)}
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
                              {institution?.name || 'SISTEMA DE ENSINO'}
                           </h2>
                           <p className="text-xs font-sans font-bold uppercase text-amber-600 tracking-[0.15em] mt-1">
                              {institution?.subtitle || 'SECRETARIA ACADÊMICA & CADASTRO DE DIPLOMAS'}
                           </p>
                        </div>
                     </div>

                     {renderCertificateInnerContent(certItem.type, certItem.student_name || scopedStudents.find(s => s.id === certItem.student_id)?.name || 'Estudante Sem Nome', certItem.course, certItem.issuance_date, institution)}
                  </div>
                </div>
              </div>
           ))}</div>,
        document.body
      )}

      {/* Printable Certificate (A4 Landscape Frame) - Rendered via React Portal directly into body */}
      {viewingCertificate && (!printList || printList.length === 0) && typeof document !== 'undefined' && createPortal((() => {
        const studentId = printFormStudentId === 'single' ? viewingCertificate.student_id : printFormStudentId;
        const targetStudentRes = diarioClassResults.find(r => r.student.id === studentId);
        const studentName = targetStudentRes?.student.name || getStudentName(viewingCertificate, students);
        const activeType = printFormType || viewingCertificate.type;
        const activeCourse = printFormCourse !== undefined && printFormCourse !== '' ? printFormCourse : (viewingCertificate.course || '');
        const activeDate = printFormDate || viewingCertificate.issuance_date;

        return (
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
              <div className={getCertificateBorderClassName(activeType)}>
                 {renderCertificateDecorations(activeType)}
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
                          {institution?.name || 'SISTEMA DE ENSINO'}
                       </h2>
                       <p className="text-xs font-sans font-bold uppercase text-amber-600 tracking-[0.15em] mt-1">
                          {institution?.subtitle || 'SECRETARIA ACADÊMICA & CADASTRO DE DIPLOMAS'}
                       </p>
                    </div>
                 </div>

                 {renderCertificateInnerContent(activeType, studentName, activeCourse, activeDate, institution)}
              </div>
            </div>
          </div>
        );
      })(), document.body)}

      {/* Professional Print Layout (Dynamic by Category, Figma/Paper Style) */}
      <div id={viewingCertificate ? "non-printable-report" : "printable-report"} className={cn("hidden p-8 bg-white text-black font-sans print:p-0 print:m-0", viewingCertificate ? "print:hidden" : "print:block")}>
        {/* Institutional Header */}
        <div className="flex flex-col items-center text-center relative mb-6">
          {institution?.logo_url && (
            <div className="absolute left-0 top-0">
              <img src={institution.logo_url} className="w-20 h-20 rounded-lg object-contain" referrerPolicy="no-referrer" />
            </div>
          )}
          
          <div className="space-y-1">
            <p className="text-[11px] font-bold text-slate-600 tracking-wider uppercase">
              {institution?.diocese || 'Diocese de Guarulhos'}
            </p>
            <h1 className="text-2xl font-black text-[#00174b] uppercase tracking-tight leading-tight">
              {institution?.name || 'ESCMIN - GESTÃO ESCOLAR'}
            </h1>
            <p className="text-xs text-slate-500 font-semibold max-w-[650px] leading-relaxed mx-auto">
              {institution?.subtitle || 'Sistema Integrado de Gestão Acadêmica e Pastoral'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4 text-[10px] text-slate-600 font-bold uppercase tracking-wider pt-1">
              <span>UNIDADE: {selectedUnitId && selectedUnitId !== 'all' ? (selectedUnit?.name || 'Unidade Ativa') : 'Todas as Unidades (Geral)'}</span>
              {institution?.cnpj && <span>• CNPJ: {institution.cnpj}</span>}
              {institution?.phone && <span>• TEL: {institution.phone}</span>}
              {institution?.email && <span>• E-MAIL: {institution.email}</span>}
            </div>
          </div>
        </div>

        <div className="w-full h-[1.5px] bg-[#00174b] mb-6"></div>

        {/* Dynamic Title and Emission Time */}
        <div className="flex items-center justify-between mb-8 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-xl font-black uppercase tracking-tight text-[#00174b]">
              {activeCategory === 'dashboard' && 'Relatório Estratégico Institucional'}
              {activeCategory === 'financial' && 'Relatório Financeiro de Contribuições e Conciliação Pix'}
              {activeCategory === 'academic' && 'Relatório Geral de Matrículas e Alocação de Turmas'}
              {activeCategory === 'attendance' && 'Relatório Consolidado de Frequência e Assiduidade Escolar'}
              {activeCategory === 'operational' && 'Relatório do Corpo Docente e Matriz Curricular'}
            </h2>
            <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mt-0.5">
              {activeCategory === 'dashboard' && 'Sumário executivo e indicadores consolidados de desempenho institucional'}
              {activeCategory === 'financial' && 'Auditoria analítica de arrecadação, lançamentos Pix e taxa de conciliação'}
              {activeCategory === 'academic' && 'Mapeamento de vagas, ocupação de turmas e relação nominal de estudantes'}
              {activeCategory === 'attendance' && 'Acompanhamento oficial de dias letivos, presenças, faltas e situação regulamentar'}
              {activeCategory === 'operational' && 'Quadro de professores, atribuição disciplinar e grade curricular'}
            </p>
          </div>
          <div className="text-right">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Data de Emissão</span>
            <span className="text-xs font-black text-slate-700">{format(new Date(), "dd/MM/yyyy 'às' HH:mm")}</span>
          </div>
        </div>

        {/* 1. DASHBOARD VIEW IN PRINT */}
        {activeCategory === 'dashboard' && (
          <div className="space-y-8">
            <div className="grid grid-cols-3 gap-6">
              <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200">
                <h3 className="text-[10px] font-black uppercase text-slate-500 tracking-wider mb-3">Métricas Acadêmicas</h3>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between"><span className="text-slate-600">Total Cadastrados:</span> <span className="font-black">{stats.totalStudents}</span></div>
                  <div className="flex justify-between"><span className="text-slate-600">Matrículas Ativas:</span> <span className="font-black text-emerald-700">{stats.activeStudents}</span></div>
                  <div className="flex justify-between"><span className="text-slate-600">Inativos / Trancados:</span> <span className="font-black">{stats.inactiveStudents}</span></div>
                  <div className="flex justify-between"><span className="text-slate-600">Turmas Ofertadas:</span> <span className="font-black">{stats.totalClasses}</span></div>
                  <div className="flex justify-between border-t border-slate-200 pt-1.5"><span className="text-slate-600 font-bold">Taxa de Ocupação:</span> <span className="font-black text-blue-700">{stats.occupancyRate}%</span></div>
                </div>
              </div>

              <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200">
                <h3 className="text-[10px] font-black uppercase text-slate-500 tracking-wider mb-3">Métricas Financeiras</h3>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between"><span className="text-slate-600">Arrecadação Total:</span> <span className="font-black text-emerald-700">{formatCurrency(stats.totalPixAmount)}</span></div>
                  <div className="flex justify-between"><span className="text-slate-600">Total Transações:</span> <span className="font-black">{stats.pixCount}</span></div>
                  <div className="flex justify-between"><span className="text-slate-600">Conciliadas (Match):</span> <span className="font-black">{stats.matchedPix}</span></div>
                  <div className="flex justify-between"><span className="text-slate-600">Pendentes:</span> <span className="font-black">{stats.pixCount - stats.matchedPix}</span></div>
                  <div className="flex justify-between border-t border-slate-200 pt-1.5"><span className="text-slate-600 font-bold">Taxa de Conciliação:</span> <span className="font-black text-emerald-700">{stats.efficiency}%</span></div>
                </div>
              </div>

              <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200">
                <h3 className="text-[10px] font-black uppercase text-slate-500 tracking-wider mb-3">Métricas Operacionais</h3>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between"><span className="text-slate-600">Corpo Docente Ativo:</span> <span className="font-black">{stats.activeTeachers} de {stats.totalTeachers}</span></div>
                  <div className="flex justify-between"><span className="text-slate-600">Grade de Disciplinas:</span> <span className="font-black">{subjects.length} disciplinas</span></div>
                  <div className="flex justify-between"><span className="text-slate-600">Média Alunos / Turma:</span> <span className="font-black">{stats.totalClasses > 0 ? Math.round(stats.activeStudents / stats.totalClasses) : 0} alunos</span></div>
                  <div className="flex justify-between"><span className="text-slate-600">Relação Alunos / Docente:</span> <span className="font-black">{stats.activeTeachers > 0 ? (stats.activeStudents / stats.activeTeachers).toFixed(1) : '0'}</span></div>
                  <div className="flex justify-between border-t border-slate-200 pt-1.5"><span className="text-slate-600 font-bold">Ticket Médio Pix:</span> <span className="font-black text-[#00174b]">{formatCurrency(stats.pixCount > 0 ? stats.totalPixAmount / stats.pixCount : 0)}</span></div>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-black text-[#00174b] uppercase tracking-wider mb-3 pb-1 border-b border-slate-200">
                Detalhamento de Ocupação por Turma
              </h3>
              <table className="w-full text-xs border border-slate-200">
                <thead>
                  <tr className="bg-[#00174b] text-white">
                    <th className="p-2.5 text-left font-black uppercase">Código</th>
                    <th className="p-2.5 text-left font-black uppercase">Turma / Unidade</th>
                    <th className="p-2.5 text-left font-black uppercase">Período</th>
                    <th className="p-2.5 text-right font-black uppercase">Alunos Ativos</th>
                    <th className="p-2.5 text-right font-black uppercase">Representatividade %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {studentsByClass.map((c, i) => (
                    <tr key={i} className={i % 2 === 0 ? "bg-white" : "bg-slate-50/60"}>
                      <td className="p-2.5 font-bold text-slate-600">{c.code}</td>
                      <td className="p-2.5 font-black text-[#00174b]">{c.name}</td>
                      <td className="p-2.5 font-bold uppercase text-slate-500">{c.period || '---'}</td>
                      <td className="p-2.5 text-right font-black">{c.count}</td>
                      <td className="p-2.5 text-right font-bold text-blue-700">{c.percentage}%</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100 font-black">
                    <td colSpan={3} className="p-2.5 text-left uppercase text-slate-700">Total Geral de Alunos Alocados</td>
                    <td className="p-2.5 text-right text-[#00174b]">{stats.activeStudents}</td>
                    <td className="p-2.5 text-right text-blue-700">100%</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="text-sm font-black text-[#00174b] uppercase tracking-wider mb-3 pb-1 border-b border-slate-200">
                Últimas Contribuições Pix Registradas
              </h3>
              <table className="w-full text-xs border border-slate-200">
                <thead>
                  <tr className="bg-[#00174b] text-white">
                    <th className="p-2 text-left font-black uppercase">Data</th>
                    <th className="p-2 text-left font-black uppercase">Pagador / Doador</th>
                    <th className="p-2 text-left font-black uppercase">Aluno Vinculado</th>
                    <th className="p-2 text-right font-black uppercase">Valor (R$)</th>
                    <th className="p-2 text-center font-black uppercase">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {recentPix.slice(0, 8).map((p, i) => (
                    <tr key={i} className={i % 2 === 0 ? "bg-white" : "bg-slate-50/60"}>
                      <td className="p-2 font-medium text-slate-600">{p.date}</td>
                      <td className="p-2 font-bold text-slate-800 uppercase">{p.payer_name}</td>
                      <td className="p-2 text-slate-600 uppercase">{p.student?.name || 'Não identificado'}</td>
                      <td className="p-2 text-right font-black text-[#00174b]">{formatCurrency(p.amount)}</td>
                      <td className="p-2 text-center font-bold">
                        <span className={p.status === 'matched' ? "text-emerald-700" : "text-amber-700"}>
                          {p.status === 'matched' ? 'CONCILIADO' : 'PENDENTE'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 2. FINANCIAL VIEW IN PRINT */}
        {activeCategory === 'financial' && (
          <div className="space-y-6">
            <div className="grid grid-cols-4 gap-4">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Arrecadação Total</span>
                <span className="text-lg font-black text-emerald-700">{formatCurrency(stats.totalPixAmount)}</span>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Conciliado</span>
                <span className="text-lg font-black text-blue-700">
                  {formatCurrency(scopedPixTransactions.filter(p => p.status === 'matched').reduce((acc, c) => acc + (Number(c.amount) || 0), 0))}
                </span>
                <span className="text-[10px] text-slate-500 block">{stats.matchedPix} transações</span>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Pendente</span>
                <span className="text-lg font-black text-amber-700">
                  {formatCurrency(scopedPixTransactions.filter(p => p.status !== 'matched').reduce((acc, c) => acc + (Number(c.amount) || 0), 0))}
                </span>
                <span className="text-[10px] text-slate-500 block">{scopedPixTransactions.length - stats.matchedPix} transações</span>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Eficiência de Match</span>
                <span className="text-lg font-black text-emerald-700">{stats.efficiency}%</span>
                <span className="text-[10px] text-slate-500 block">{scopedPixTransactions.length} lançamentos</span>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-black text-[#00174b] uppercase tracking-wider mb-3 pb-1 border-b border-slate-200">
                Relação Analítica de Contribuições Pix ({scopedPixTransactions.length} Lançamentos)
              </h3>
              <table className="w-full text-xs border border-slate-200">
                <thead>
                  <tr className="bg-[#00174b] text-white">
                    <th className="p-2 text-left font-black uppercase">#</th>
                    <th className="p-2 text-left font-black uppercase">Data</th>
                    <th className="p-2 text-left font-black uppercase">Pagador / Doador</th>
                    <th className="p-2 text-left font-black uppercase">Documento</th>
                    <th className="p-2 text-left font-black uppercase">Aluno Vinculado</th>
                    <th className="p-2 text-right font-black uppercase">Valor (R$)</th>
                    <th className="p-2 text-center font-black uppercase">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {scopedPixTransactions.map((p, i) => {
                    const linkedStudent = scopedStudents.find(s => s.id === p.matched_student_id);
                    const studentDisplay = linkedStudent
                      ? formatStudentDisplayName(linkedStudent, true)
                      : ((p as any).student ? formatStudentDisplayName((p as any).student, true) : 'Não identificado');
                    return (
                      <tr key={i} className={i % 2 === 0 ? "bg-white" : "bg-slate-50/60"}>
                        <td className="p-2 text-slate-500 font-bold">{i + 1}</td>
                        <td className="p-2 text-slate-700">{p.date}</td>
                        <td className="p-2 font-bold text-slate-900 uppercase">{p.payer_name}</td>
                        <td className="p-2 text-slate-500 font-mono text-[10px]">{p.payer_document || '***.***.***-**'}</td>
                        <td className="p-2 text-slate-700 uppercase font-medium">{studentDisplay}</td>
                        <td className="p-2 text-right font-black text-[#00174b]">{formatCurrency(p.amount)}</td>
                        <td className="p-2 text-center font-bold">
                          <span className={p.status === 'matched' ? "text-emerald-700" : "text-amber-700"}>
                            {p.status === 'matched' ? 'CONCILIADO' : 'PENDENTE'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-100 font-black">
                    <td colSpan={5} className="p-2 text-left uppercase text-slate-700">Total Arrecadado no Período</td>
                    <td className="p-2 text-right text-emerald-800 font-black">{formatCurrency(stats.totalPixAmount)}</td>
                    <td className="p-2 text-center text-slate-600">{stats.matchedPix} Conc.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 3. ACADEMIC VIEW IN PRINT */}
        {activeCategory === 'academic' && (
          <div className="space-y-6">
            <div className="grid grid-cols-4 gap-4">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Estudantes</span>
                <span className="text-lg font-black text-[#00174b]">{scopedStudents.length}</span>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Matrículas Ativas</span>
                <span className="text-lg font-black text-emerald-700">{stats.activeStudents}</span>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Inativos / Trancados</span>
                <span className="text-lg font-black text-slate-600">{stats.inactiveStudents}</span>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Turmas Ofertadas</span>
                <span className="text-lg font-black text-blue-700">{filteredClasses.length}</span>
              </div>
            </div>

            <div className="space-y-6">
              {filteredClasses.map((c, cIdx) => {
                const isClsClosed = c.status && c.status !== 'Ativo';
                const classStudents = filterStudentsForClass(scopedStudents, c.id, enrollments, !isClsClosed);
                return (
                  <div key={cIdx} className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="bg-slate-100 px-4 py-2.5 flex items-center justify-between border-b border-slate-200">
                      <div>
                        <span className="font-black text-[#00174b] uppercase text-xs">{c.name}</span>
                        <span className="text-[10px] text-slate-500 font-bold ml-2">Código: {c.code} • Turno: {c.period || 'Geral'}{isClsClosed ? ` • [${String(c.status).toUpperCase()}]` : ''}</span>
                      </div>
                      <span className="text-xs font-black text-blue-800 bg-blue-50 px-2.5 py-0.5 rounded border border-blue-200">
                        {classStudents.length} Aluno(s) {isClsClosed ? 'Vinculado(s)' : 'Matriculado(s)'}
                      </span>
                    </div>

                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 text-[10px] uppercase border-b border-slate-200">
                          <th className="p-2 text-left font-bold w-12">#</th>
                          <th className="p-2 text-left font-bold w-36">Matrícula</th>
                          <th className="p-2 text-left font-bold">Nome do Aluno</th>
                          <th className="p-2 text-left font-bold w-40">Telefone / Contato</th>
                          <th className="p-2 text-right font-bold w-28">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {classStudents.length > 0 ? (
                          classStudents.map((s, sIdx) => (
                            <tr key={sIdx} className={sIdx % 2 === 0 ? "bg-white" : "bg-slate-50/50"}>
                              <td className="p-2 text-slate-400 font-bold">{sIdx + 1}</td>
                              <td className="p-2 font-mono font-bold text-slate-700 text-[11px]">{formatRegistrationNumber(s.registration_number)}</td>
                              <td className="p-2 font-bold text-slate-900 uppercase">{formatStudentDisplayName(s, true)}</td>
                              <td className="p-2 text-slate-600">{(s as any).phone_mobile || (s as any).phone || (s as any).whatsapp || '---'}</td>
                              <td className={cn("p-2 text-right font-bold uppercase text-[10px]", isStudentActive(s) ? "text-emerald-700" : "text-amber-700")}>{s.status || 'Ativo'}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="p-3 text-center text-slate-400 font-semibold italic">Nenhum aluno ativo matriculado nesta turma.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 4. ATTENDANCE VIEW IN PRINT */}
        {activeCategory === 'attendance' && (
          <div className="space-y-6">
            {(() => {
              const totalDays = totalClassDays > 0 ? totalClassDays : 33;
              const maxAllowedAbsences = Math.floor(totalDays * ((academicParams.absence_limit_percentage || 25) / 100));
              const attendanceHistoryIds = new Set(
                attendanceData.filter(a => a.student_id && a.status).map(a => String(a.student_id))
              );
              const activeStudentsList = scopedStudents.filter(
                s => isStudentActive(s) || attendanceHistoryIds.has(String(s.id))
              );
              let regCount = 0;
              let riskCount = 0;

              activeStudentsList.forEach(s => {
                const absences = attendanceData.filter(a => a.student_id === s.id && a.status === 'F').length;
                if (absences > maxAllowedAbsences) riskCount++;
                else regCount++;
              });

              return (
                <>
                  <div className="grid grid-cols-4 gap-4">
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">Dias Letivos</span>
                      <span className="text-lg font-black text-[#00174b]">{totalDays} dias</span>
                    </div>
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">Limite de Faltas</span>
                      <span className="text-lg font-black text-amber-700">{academicParams.absence_limit_percentage || 25}% (Máx. {maxAllowedAbsences})</span>
                    </div>
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">Alunos Regulares</span>
                      <span className="text-lg font-black text-emerald-700">{regCount} alunos</span>
                    </div>
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">Em Risco de Reprovação</span>
                      <span className="text-lg font-black text-rose-700">{riskCount} alunos</span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-black text-[#00174b] uppercase tracking-wider mb-3 pb-1 border-b border-slate-200">
                      Monitoramento Consolidado de Frequência Escolar ({activeStudentsList.length} Estudantes)
                    </h3>
                    <table className="w-full text-xs border border-slate-200">
                      <thead>
                        <tr className="bg-[#00174b] text-white">
                          <th className="p-2 text-left font-black uppercase w-12">#</th>
                          <th className="p-2 text-left font-black uppercase w-32">Matrícula</th>
                          <th className="p-2 text-left font-black uppercase">Estudante</th>
                          <th className="p-2 text-left font-black uppercase w-48">Turma</th>
                          <th className="p-2 text-center font-black uppercase w-20">Pres.</th>
                          <th className="p-2 text-center font-black uppercase w-20">Faltas</th>
                          <th className="p-2 text-center font-black uppercase w-24">Freq. %</th>
                          <th className="p-2 text-right font-black uppercase w-32">Situação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {activeStudentsList.map((student, i) => {
                          const absences = attendanceData.filter(a => a.student_id === student.id && a.status === 'F').length;
                          const presences = attendanceData.filter(a => a.student_id === student.id && a.status === 'P').length;
                          const presencePct = totalDays > 0 ? (presences / totalDays) * 100 : 0;
                          const isRisk = absences > maxAllowedAbsences;
                          const studentClass = scopedClasses.find(c => c.id === student.class_id);

                          return (
                            <tr key={i} className={i % 2 === 0 ? "bg-white" : "bg-slate-50/60"}>
                              <td className="p-2 text-slate-400 font-bold">{i + 1}</td>
                              <td className="p-2 font-mono font-bold text-slate-700">{formatRegistrationNumber(student.registration_number)}</td>
                              <td className="p-2 font-black text-[#00174b] uppercase">{formatStudentDisplayName(student, true)}</td>
                              <td className="p-2 text-slate-600 uppercase font-medium">{studentClass?.name || 'Sem turma'}</td>
                              <td className="p-2 text-center font-bold text-slate-700">{presences}</td>
                              <td className="p-2 text-center font-bold text-[#00174b]">{absences}</td>
                              <td className="p-2 text-center font-black">
                                <span className={isRisk ? "text-rose-600" : "text-emerald-700"}>
                                  {presencePct.toFixed(1)}%
                                </span>
                              </td>
                              <td className="p-2 text-right font-black text-[10px]">
                                <span className={isRisk ? "text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200" : "text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200"}>
                                  {isRisk ? 'RISCO REPROVAÇÃO' : 'REGULAR'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {/* 5. OPERATIONAL VIEW IN PRINT */}
        {activeCategory === 'operational' && (
          <div className="space-y-6">
            <div className="grid grid-cols-4 gap-4">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Docentes</span>
                <span className="text-lg font-black text-[#00174b]">{scopedTeachers.length}</span>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Docentes Ativos</span>
                <span className="text-lg font-black text-emerald-700">{stats.activeTeachers}</span>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Disciplinas</span>
                <span className="text-lg font-black text-blue-700">{subjects.length}</span>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Relação Aluno/Docente</span>
                <span className="text-lg font-black text-indigo-700">
                  {stats.activeTeachers > 0 ? (stats.activeStudents / stats.activeTeachers).toFixed(1) : '0'}
                </span>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-black text-[#00174b] uppercase tracking-wider mb-3 pb-1 border-b border-slate-200">
                Quadro de Professores ({filteredTeachers.length} Docentes Listados)
              </h3>
              <table className="w-full text-xs border border-slate-200">
                <thead>
                  <tr className="bg-[#00174b] text-white">
                    <th className="p-2 text-left font-black uppercase w-12">#</th>
                    <th className="p-2 text-left font-black uppercase w-24">Código</th>
                    <th className="p-2 text-left font-black uppercase">Nome do Professor</th>
                    <th className="p-2 text-left font-black uppercase">E-mail</th>
                    <th className="p-2 text-left font-black uppercase">Disciplinas Ministradas</th>
                    <th className="p-2 text-right font-black uppercase w-24">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredTeachers.map((t, i) => {
                    const teacherSubjects = subjects
                      .filter(s => t.subject_ids?.includes(s.id))
                      .map(s => s.name)
                      .join(', ');
                    return (
                      <tr key={i} className={i % 2 === 0 ? "bg-white" : "bg-slate-50/60"}>
                        <td className="p-2 text-slate-400 font-bold">{i + 1}</td>
                        <td className="p-2 font-mono font-bold text-slate-700">{t.code}</td>
                        <td className="p-2 font-bold text-slate-900 uppercase">{t.name}</td>
                        <td className="p-2 text-slate-600">{t.email || '---'}</td>
                        <td className="p-2 text-indigo-700 font-semibold">{teacherSubjects || 'Sem disciplina vinculada'}</td>
                        <td className="p-2 text-right font-bold uppercase text-[10px]">
                          <span className={(t as any).status === 'Inativo' ? "text-slate-500" : "text-emerald-700"}>
                            {(t as any).status || 'Ativo'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="text-sm font-black text-[#00174b] uppercase tracking-wider mb-3 pb-1 border-b border-slate-200">
                Matriz Curricular de Disciplinas ({filteredSubjects.length} Disciplinas)
              </h3>
              <table className="w-full text-xs border border-slate-200">
                <thead>
                  <tr className="bg-[#00174b] text-white">
                    <th className="p-2 text-left font-black uppercase w-12">#</th>
                    <th className="p-2 text-left font-black uppercase w-24">Código</th>
                    <th className="p-2 text-left font-black uppercase">Nome da Disciplina</th>
                    <th className="p-2 text-left font-black uppercase w-36">Semestre / Turno</th>
                    <th className="p-2 text-left font-black uppercase">Docentes Responsáveis</th>
                    <th className="p-2 text-right font-black uppercase w-24">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredSubjects.map((s, i) => {
                    const assignedTeachers = scopedTeachers
                      .filter(t => t.subject_ids?.includes(s.id))
                      .map(t => t.name)
                      .join(', ');
                    return (
                      <tr key={i} className={i % 2 === 0 ? "bg-white" : "bg-slate-50/60"}>
                        <td className="p-2 text-slate-400 font-bold">{i + 1}</td>
                        <td className="p-2 font-mono font-bold text-slate-700">{s.code}</td>
                        <td className="p-2 font-bold text-[#00174b] uppercase">{s.name}</td>
                        <td className="p-2 text-slate-600">{s.semester || 'Geral'}</td>
                        <td className="p-2 text-slate-700 font-medium">{assignedTeachers || 'Nenhum docente atribuído'}</td>
                        <td className="p-2 text-right font-bold text-emerald-700 uppercase text-[10px]">{s.status || 'Ativo'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Observations if available */}
        {institution?.receipt_message && (
          <div className="mt-8 p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <h4 className="text-[10px] font-black uppercase tracking-wider text-[#00174b] mb-1">Observações Institucionais:</h4>
            <p className="text-xs text-slate-600 leading-relaxed">{institution.receipt_message}</p>
          </div>
        )}

        {/* Official Signatures */}
        <div className="mt-16 flex justify-between px-16 font-sans">
          <div className="text-center border-t-2 border-[#00174b] pt-4 w-72">
            <p className="font-black uppercase text-xs text-[#00174b]">Diretoria Executiva</p>
            <p className="text-[9px] text-slate-500 font-bold mt-1 tracking-wider uppercase">Assinatura e Carimbo Oficial</p>
          </div>
          <div className="text-center border-t-2 border-[#00174b] pt-4 w-72">
            <p className="font-black uppercase text-xs text-[#00174b]">Secretaria Acadêmica</p>
            <p className="text-[9px] text-slate-500 font-bold mt-1 tracking-wider uppercase">Validação e Arquivo dos Dados</p>
          </div>
        </div>

        {/* Footer text */}
        <div className="mt-10 text-center text-[9px] text-slate-500 font-medium tracking-wider uppercase border-t border-slate-200 pt-4">
          {institution?.footer_text || 'Sistema de Gestão Acadêmica e Administrativa ESCMIN • Documento emitido eletronicamente'}
        </div>
      </div>
    </div>
  );
}
