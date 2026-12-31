import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Search, 
  Edit2, 
  Trash2, 
  Save, 
  X,
  BookOpen,
  FileText,
  Loader2,
  Plus,
  Code,
  CheckCircle2,
  AlertCircle,
  Printer,
  Filter,
  Users,
  ArrowLeft
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { cn, isInstitutionPhoneWhatsapp, normalizeClass } from '../lib/utils';
import { detectSubjectSemester } from '../lib/academicUtils';
import { fetchAll, saveData, deleteData } from '../lib/database';
import { RotateCcw, FileText as FileIcon, UserX, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useUnits } from '../contexts/UnitContext';
import { useAuth } from '../contexts/AuthContext';
import { isItemInUnit, getItemUnitId } from '../lib/unitService';
import { DEFAULT_LOGO } from '../lib/default-logo';
import { drawStandardReportHeader, drawStandardReportFooter } from '../lib/pdfReportHelper';
import { FooterWhatsAppIcon } from '../components/print/StandardPrintLayout';
import { academicSecurityService, EntityHistorySafetyCheckResult } from '../services/academicSecurityService';
import { SYS_BTN } from '../lib/buttonStyles';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SubjectLinksPanel } from '../components/subjects/SubjectLinksPanel';
import { recordTeacherChangeSnapshot } from '../lib/academicHistory';
import {
  CANONICAL_SUBJECT_SEMESTERS,
  CANONICAL_SUBJECT_YEARS,
  ClassSlotKey,
  applySubjectToClassSlot,
  buildTeacherPersistPayload,
  extractTeacherSubjectIds,
  findSubjectAllocationInClass,
  getCleanProgramContent,
  hasSemesterMismatch,
  normalizeSubjectSemesterLabel,
  normalizeSubjectYearLabel
} from '../lib/subjectNormalization';

interface Subject {
  id: string;
  code: string;
  name: string;
  status: 'Ativo' | 'Inativo';
  year?: string;
  semester?: string;
  workload?: string | number;
  teacher_id?: string;
  program_content?: string;
  monthly_fee?: number;
  created_at: string;
  user_id: string;
  unit_id?: string;
}

interface Teacher {
  id: string;
  code?: string;
  name: string;
  subject_ids?: string[];
  status: string;
  observations?: string;
  photo_url?: string;
  email?: string;
  phone_mobile?: string;
}

// Memoized List Item to prevent lag
const SubjectItem = React.memo(({ 
  subject, 
  isSelected, 
  onSelect, 
  className,
  teacherName,
  qualifiedCount,
  linkedClassesCount,
  unitName,
  showUnit
}: { 
  subject: Subject, 
  isSelected: boolean, 
  onSelect: (s: Subject) => void,
  className?: string,
  teacherName?: string,
  qualifiedCount?: number,
  linkedClassesCount?: number,
  unitName?: string,
  showUnit?: boolean
}) => {
  const isInactive = subject.status === 'Inativo';
  const metaParts = [
    subject.year ? normalizeSubjectYearLabel(subject.year) : '',
    subject.semester ? normalizeSubjectSemesterLabel(subject.semester) : '',
    teacherName
      ? `Prof. ${teacherName}`
      : (qualifiedCount && qualifiedCount > 0 ? `${qualifiedCount} hab.` : 'Sem professor'),
    typeof linkedClassesCount === 'number' && linkedClassesCount > 0
      ? `${linkedClassesCount} ${linkedClassesCount === 1 ? 'turma' : 'turmas'}`
      : ''
  ].filter(Boolean);

  return (
    <button
      onClick={() => onSelect(subject)}
      title={`Visualizar ou editar a disciplina ${subject.name}`}
      className={cn(
        "w-full flex items-center gap-3 p-2.5 rounded-lg border transition-colors text-left cursor-pointer",
        isSelected 
          ? "bg-indigo-50/50 border-indigo-200" 
          : "bg-white hover:bg-slate-50 border-transparent",
        className
      )}
    >
      <div className={cn(
        "w-9 h-9 rounded-lg border flex items-center justify-center font-bold text-[11px] tabular-nums shrink-0 relative",
        isInactive
          ? "bg-slate-100 border-slate-200 text-slate-400"
          : isSelected
            ? "bg-white border-indigo-200 text-indigo-700"
            : "bg-slate-50 border-slate-200 text-slate-600"
      )}>
        {subject.code}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <p className={cn("text-sm font-semibold truncate", isInactive ? "text-slate-500" : "text-[#131b2e]")}>
            {subject.name}
          </p>
          {isInactive && (
            <span className="text-[10px] font-semibold text-slate-400 shrink-0">
              Inativa
            </span>
          )}
        </div>
        <p className="text-[11px] text-slate-500 truncate tabular-nums mt-0.5">
          {metaParts.join(' · ')}
          {showUnit && unitName ? ` · ${unitName}` : ''}
        </p>
      </div>
    </button>
  );
});

export function Subjects() {
  const navigate = useNavigate();
  const { activeUnits, hasMultipleUnits, selectedUnitId: globalUnitId, isRestricted, canSwitchUnit, getUnitName } = useUnits();
  const { canDelete } = useAuth();
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [attendances, setAttendances] = useState<any[]>([]);
  const [inst, setInst] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busyLinkAction, setBusyLinkAction] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Ativo' | 'Inativo' | 'Todos' | ''>('Ativo');
  const [semesterFilter, setSemesterFilter] = useState<string>('Todos');
  const [sortBy, setSortBy] = useState<'name' | 'code' | 'year'>('year');
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [detailTab, setDetailTab] = useState<'form' | 'classes' | 'teachers' | 'academic'>('form');
  const [isEditing, setIsEditing] = useState(false);
  const [hoverShowList, setHoverShowList] = useState(false);
  const [formData, setFormData] = useState<Partial<Subject>>({});
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [toggleStatusConfirm, setToggleStatusConfirm] = useState<{
    message: string;
    isReactivate: boolean;
    newStatus: 'Ativo' | 'Inativo';
  } | null>(null);
  const [impactConfirm, setImpactConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [subjectDeleteSafety, setSubjectDeleteSafety] = useState<EntityHistorySafetyCheckResult | null>(null);
  const [checkingSubjectSafety, setCheckingSubjectSafety] = useState(false);
  const [notification, setNotification] = useState<{type: 'success' | 'error', message: string} | null>(null);

  const canManipulateSubject = React.useCallback((subj: Subject | null) => {
    if (!subj) return true;
    if (canSwitchUnit) return true;
    const sUnit = subj.unit_id || 'matriz';
    if (sUnit === 'all' || sUnit === 'todas') return false;
    return isItemInUnit(sUnit, globalUnitId, activeUnits);
  }, [canSwitchUnit, globalUnitId, activeUnits]);

  const prevUnitIdRef = React.useRef<string>(globalUnitId);

  useEffect(() => {
    if (prevUnitIdRef.current === globalUnitId) return;
    prevUnitIdRef.current = globalUnitId;
    if (!globalUnitId || globalUnitId === 'all') return;

    if (selectedSubject) {
      const subjUnit = selectedSubject.unit_id || 'matriz';
      const isShared = subjUnit === 'all' || subjUnit === 'todas';
      if (!isShared && !isItemInUnit(subjUnit, globalUnitId, activeUnits)) {
        setSelectedSubject(null);
        setIsEditing(false);
        setShowDeleteConfirm(false);
        setToggleStatusConfirm(null);
        setFormData({});
      }
    } else if (isEditing) {
      setFormData(prev => ({ ...prev, unit_id: globalUnitId }));
    }
  }, [globalUnitId, selectedSubject, isEditing, activeUnits]);

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  const fetchSubjects = React.useCallback(async () => {
    setLoading(true);
    try {
      const [
        subjectsData,
        teachersData,
        instData,
        classesData,
        assessmentsData,
        gradesData,
        attendancesData
      ] = await Promise.all([
        fetchAll('subjects', '*', 'name', true),
        fetchAll('teachers', '*', 'name', true),
        fetchAll('institution_settings'),
        fetchAll('classes', '*', 'name', true).catch(() => []),
        fetchAll('assessments').catch(() => []),
        fetchAll('grades').catch(() => []),
        fetchAll('attendances').catch(() => [])
      ]);
      
      const normalizedSubjects = (subjectsData || []).map((s: Subject) => {
        let normalized = { ...s };
        if (normalized.program_content) {
          const match = normalized.program_content.match(/\[METADATA:(\{[\s\S]*?\})\]/);
          if (match && match[1]) {
            try {
              const meta = JSON.parse(match[1]);
              if (!normalized.semester && meta.semester) normalized.semester = meta.semester;
              if (!normalized.teacher_id && meta.teacher_id) normalized.teacher_id = meta.teacher_id;
              if (!normalized.year && meta.year) normalized.year = meta.year;
              if (meta.unit_id && (!normalized.unit_id || normalized.unit_id === 'matriz' || meta.unit_id !== 'matriz')) normalized.unit_id = meta.unit_id;
              if (meta.monthly_fee !== undefined && meta.monthly_fee !== null && Number(meta.monthly_fee) >= 0) {
                normalized.monthly_fee = Number(meta.monthly_fee);
              }
            } catch (e) {
              // ignore
            }
          }
        }
        if (normalized.year) {
          normalized.year = normalizeSubjectYearLabel(normalized.year);
        }
        if (normalized.semester) {
          normalized.semester = normalizeSubjectSemesterLabel(normalized.semester);
        }
        return normalized;
      });

      const normalizedTeachers = (teachersData || []).map((t: Teacher) => ({
        ...t,
        subject_ids: extractTeacherSubjectIds(t)
      }));

      // Deduplica disciplinas e professores por ID para garantir chaves únicas
      const seenSubIds = new Set<string>();
      const uniqueSubjects: Subject[] = [];
      for (const s of normalizedSubjects) {
        const idStr = String(s.id || s.code || '');
        if (idStr && !seenSubIds.has(idStr)) {
          seenSubIds.add(idStr);
          uniqueSubjects.push(s);
        } else if (!idStr) {
          uniqueSubjects.push(s);
        }
      }

      const seenTeachIds = new Set<string>();
      const uniqueTeachers: Teacher[] = [];
      for (const t of normalizedTeachers) {
        const idStr = String(t.id || '');
        if (idStr && !seenTeachIds.has(idStr)) {
          seenTeachIds.add(idStr);
          uniqueTeachers.push(t);
        } else if (!idStr) {
          uniqueTeachers.push(t);
        }
      }

      const normalizedClasses = (classesData || []).map((cls: any) => normalizeClass(cls, uniqueSubjects));

      setSubjects(uniqueSubjects);
      setTeachers(uniqueTeachers);
      setClasses(normalizedClasses);
      setAssessments(assessmentsData || []);
      setGrades(gradesData || []);
      setAttendances(attendancesData || []);
      if (instData && instData.length > 0) setInst(instData[0]);

      // Refresh selectedSubject snapshot with freshly normalized data
      setSelectedSubject(prev => {
        if (!prev) return prev;
        const fresh = uniqueSubjects.find(s => s.id === prev.id);
        return fresh || prev;
      });
    } catch (error) {
      console.error('Error fetching subjects:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  const getQualifiedTeachers = React.useCallback((subjectId?: string) => {
    if (!subjectId) return [];
    return teachers.filter(t => extractTeacherSubjectIds(t).includes(String(subjectId)));
  }, [teachers]);

  const linkedClassesCountBySubject = React.useMemo(() => {
    const map = new Map<string, number>();
    classes.forEach(cls => {
      const seenForClass = new Set<string>();
      const candidateIds = [
        cls.subject_id_sem1_h1,
        cls.subject_id_sem1_h2,
        cls.subject_id_sem2_h1,
        cls.subject_id_sem2_h2,
        cls.subject_id_sem1,
        cls.subject_id_sem2,
        ...(Array.isArray(cls.subject_ids) ? cls.subject_ids : [])
      ].filter(Boolean);
      candidateIds.forEach(id => {
        const key = String(id);
        if (!seenForClass.has(key)) {
          seenForClass.add(key);
          map.set(key, (map.get(key) || 0) + 1);
        }
      });
    });
    return map;
  }, [classes]);

  const currentSubjectId = selectedSubject?.id || formData.id;
  const qualifiedTeachers = getQualifiedTeachers(currentSubjectId);
  const otherTeachers = teachers.filter(t => !qualifiedTeachers.some(qt => qt.id === t.id));

  const currentLinkedClasses = React.useMemo(() => {
    if (!currentSubjectId) return [];
    const sid = String(currentSubjectId);
    const subjSem = selectedSubject?.semester || formData.semester;
    return classes
      .map(cls => {
        const allocation = findSubjectAllocationInClass(cls, sid);
        if (!allocation) return null;
        const cid = String(cls.id);
        return {
          cls,
          allocation,
          mismatch: hasSemesterMismatch(subjSem, allocation.semesterLabel),
          assessmentsCount: assessments.filter(a => String(a.subject_id) === sid && String(a.class_id) === cid).length,
          attendancesCount: attendances.filter(a => String(a.subject_id) === sid && String(a.class_id) === cid).length
        };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => {
        const actA = !a.cls.status || a.cls.status === 'Ativo' ? 0 : 1;
        const actB = !b.cls.status || b.cls.status === 'Ativo' ? 0 : 1;
        if (actA !== actB) return actA - actB;
        return String(a.cls.name || '').localeCompare(String(b.cls.name || ''), 'pt-BR');
      }) as {
      cls: any;
      allocation: NonNullable<ReturnType<typeof findSubjectAllocationInClass>>;
      mismatch: boolean;
      assessmentsCount: number;
      attendancesCount: number;
    }[];
  }, [currentSubjectId, classes, assessments, attendances, selectedSubject?.semester, formData.semester]);

  const currentSubjectStats = React.useMemo(() => {
    if (!currentSubjectId) {
      return { classesCount: 0, activeClassesCount: 0, assessmentsCount: 0, gradesCount: 0, attendancesCount: 0 };
    }
    const sid = String(currentSubjectId);
    return {
      classesCount: currentLinkedClasses.length,
      activeClassesCount: currentLinkedClasses.filter(item => !item.cls.status || item.cls.status === 'Ativo').length,
      assessmentsCount: assessments.filter(a => String(a.subject_id) === sid).length,
      gradesCount: grades.filter(g => String(g.subject_id) === sid).length,
      attendancesCount: attendances.filter(a => String(a.subject_id) === sid).length
    };
  }, [currentSubjectId, currentLinkedClasses, assessments, grades, attendances]);

  useEffect(() => {
    fetchSubjects();
  }, [fetchSubjects]);

  const handleSelectSubject = React.useCallback((subject: Subject) => {
    setSelectedSubject(subject);
    setFormData({
      ...subject,
      year: normalizeSubjectYearLabel(subject.year),
      semester: normalizeSubjectSemesterLabel(subject.semester)
    });
    setDetailTab('form');
    setIsEditing(false);
    setHoverShowList(false);
    document.querySelector('main')?.scrollTo({ top: 0, behavior: 'auto' });
  }, []);
  
  const generateSubjectListPDF = async () => {
    try {
      const doc = new jsPDF();
      const margin = 15;

      const filterLabels = [`STATUS: ${statusFilter.toUpperCase()}`];
      if (semesterFilter !== 'Todos') {
        filterLabels.push(`SEMESTRE: ${semesterFilter.toUpperCase()}`);
      } else {
        filterLabels.push('SEMESTRE: TODOS');
      }
      const filterSummary = filterLabels.join('  •  ');

      const startY = drawStandardReportHeader(
        doc,
        inst,
        'RELAÇÃO DE DISCIPLINAS',
        filterSummary,
        margin
      );

      const tableData = filteredSubjects.map(s => {
        const teacher = teachers.find(t => t.id === s.teacher_id);
        const qualCount = getQualifiedTeachers(s.id).length;
        const teacherText = teacher 
          ? teacher.name.toUpperCase() 
          : (qualCount > 0 ? `SEM RESP. (${qualCount} HAB.)` : 'SEM PROFESSOR');

        return [
          s.code,
          s.name.toUpperCase(),
          s.year || '---',
          s.semester || '---',
          teacherText,
          s.status || 'Ativo'
        ];
      });

      autoTable(doc, {
        startY,
        head: [['CÓD.', 'NOME DA DISCIPLINA', 'ANO', 'SEM.', 'PROFESSOR', 'STATUS']],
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
              console.warn("Could not add afterprint listener on Subjects iframe:", e);
              setTimeout(cleanup, 15000);
            }
            try {
              iframe.contentWindow.print();
            } catch (e) {
              console.warn("Print call failed on Subjects iframe, triggering fallback:", e);
              throw e;
            }

            // Long fallback to clean up iframe in case afterprint doesn't trigger
            setTimeout(cleanup, 300000);
          } catch (err) {
            console.warn("Iframe printing blocked, downloading PDF instead:", err);
            doc.save(`Lista_Disciplinas_${new Date().getFullYear()}.pdf`);
            setNotification({
              type: 'success',
              message: 'A impressão direta em iframe foi bloqueada pelo navegador. O arquivo PDF foi baixado para você imprimir manualmente.'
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
    } catch (error) {
      console.error('Error generating subject list PDF:', error);
      setNotification({ type: 'error', message: 'Erro ao gerar relatório de disciplinas.' });
    }
  };

  const handleNew = () => {
    setSelectedSubject(null);
    setDetailTab('form');
    
    // Suggest next numeric code
    const maxCode = subjects.reduce((max, s) => {
      const num = parseInt(s.code, 10);
      return !isNaN(num) ? Math.max(max, num) : max;
    }, 0);
    const nextCode = String(maxCode + 1).padStart(3, '0');

    setFormData({
      name: '',
      code: nextCode,
      status: 'Ativo',
      year: '',
      semester: '',
      teacher_id: '',
      monthly_fee: undefined,
      unit_id: globalUnitId !== 'all' ? globalUnitId : (activeUnits[0]?.id || 'matriz'),
    });
    setIsEditing(true);
    setHoverShowList(false);
    document.querySelector('main')?.scrollTo({ top: 0, behavior: 'auto' });
  };

  const ensureTeacherQualifiedForSubject = async (teacherId: string, subjectId: string) => {
    if (!teacherId || !subjectId) return;
    const teacherObj = teachers.find(t => String(t.id) === String(teacherId));
    if (!teacherObj) return;
    const existingIds = extractTeacherSubjectIds(teacherObj);
    if (existingIds.includes(String(subjectId))) return;
    const { updatedTeacher, persistPayload } = buildTeacherPersistPayload(teacherObj, [
      ...existingIds,
      String(subjectId)
    ]);
    await saveData('teachers', teacherObj.id, persistPayload);
    setTeachers(prev => prev.map(t => t.id === teacherObj.id ? updatedTeacher : t));
  };

  const executeSaveSubject = async () => {
    try {
      setLoading(true);
      
      const normalizedYear = normalizeSubjectYearLabel(formData.year);
      const normalizedSemester = normalizeSubjectSemesterLabel(formData.semester);
      const syncData: any = {
        ...formData,
        year: normalizedYear,
        semester: normalizedSemester
      };
      const metadata: any = {};
      if (normalizedYear) metadata.year = normalizedYear;
      if (normalizedSemester) metadata.semester = normalizedSemester;
      if (formData.teacher_id) metadata.teacher_id = formData.teacher_id;
      if (formData.monthly_fee !== undefined && formData.monthly_fee !== null && String(formData.monthly_fee).trim() !== '') {
        metadata.monthly_fee = Number(formData.monthly_fee);
        syncData.monthly_fee = Number(formData.monthly_fee);
      } else {
        syncData.monthly_fee = null;
      }
      
      const subjectUnitId = (!canSwitchUnit && isRestricted && globalUnitId && globalUnitId !== 'all')
        ? globalUnitId
        : (formData.unit_id || (globalUnitId !== 'all' ? globalUnitId : 'matriz'));
      metadata.unit_id = subjectUnitId;
      syncData.unit_id = subjectUnitId;
      
      const cleanContent = getCleanProgramContent(syncData.program_content);
      if (Object.keys(metadata).length > 0) {
        const metadataStr = `[METADATA:${JSON.stringify(metadata)}]`;
        syncData.program_content = (cleanContent + (cleanContent ? '\n' : '') + metadataStr).trim();
      } else {
        syncData.program_content = cleanContent;
      }

      const savedId = await saveData('subjects', selectedSubject?.id, syncData);
      const effectiveSubjectId = selectedSubject?.id || savedId;

      // Bidirectional sync: ensure primary teacher is also marked as qualified for this subject
      if (formData.teacher_id && effectiveSubjectId) {
        await ensureTeacherQualifiedForSubject(formData.teacher_id, effectiveSubjectId).catch(err => {
          console.warn('Não foi possível sincronizar habilitação do professor titular:', err);
        });
      }

      // Immutable history snapshot when titular teacher changes
      if (selectedSubject && (selectedSubject.teacher_id || '') !== (formData.teacher_id || '')) {
        recordTeacherChangeSnapshot({
          subject: { ...selectedSubject, ...syncData, id: effectiveSubjectId },
          previousTeacherId: selectedSubject.teacher_id || '',
          nextTeacherId: formData.teacher_id || '',
          teachers
        }).catch(() => {});
      }
      
      setFormData(prev => ({ ...prev, id: effectiveSubjectId, year: normalizedYear, semester: normalizedSemester, unit_id: subjectUnitId }));
      setNotification({
        type: 'success',
        message: selectedSubject ? 'Disciplina atualizada com sucesso!' : 'Nova disciplina criada com sucesso!'
      });
      
      setIsEditing(false);
      await fetchSubjects();
    } catch (err: any) {
      console.error('Error saving subject:', err);
      setNotification({
        type: 'error',
        message: 'Erro ao salvar disciplina: ' + err.message
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (selectedSubject && !canManipulateSubject(selectedSubject)) {
      setNotification({
        type: 'error',
        message: 'Você não tem permissão para alterar disciplinas de outra unidade.'
      });
      return;
    }

    if (!formData.name?.trim()) {
      setNotification({
        type: 'error',
        message: 'Informe o nome da disciplina antes de salvar.'
      });
      return;
    }

    // Impact warning when modifying critical fields of a subject linked to active classes or records
    if (selectedSubject) {
      const changes: string[] = [];
      const prevYear = normalizeSubjectYearLabel(selectedSubject.year);
      const nextYear = normalizeSubjectYearLabel(formData.year);
      const prevSem = normalizeSubjectSemesterLabel(selectedSubject.semester);
      const nextSem = normalizeSubjectSemesterLabel(formData.semester);
      if (prevYear !== nextYear) changes.push(`Ano (${prevYear || '---'} → ${nextYear || '---'})`);
      if (prevSem !== nextSem) changes.push(`Semestre (${prevSem || '---'} → ${nextSem || '---'})`);
      if ((selectedSubject.teacher_id || '') !== (formData.teacher_id || '')) changes.push('Professor titular');
      if (selectedSubject.status !== 'Inativo' && formData.status === 'Inativo') changes.push('Situação → Inativa');

      const hasImpactLinks =
        currentSubjectStats.activeClassesCount > 0 ||
        currentSubjectStats.assessmentsCount > 0 ||
        currentSubjectStats.attendancesCount > 0;

      if (changes.length > 0 && hasImpactLinks) {
        const parts: string[] = [];
        if (currentSubjectStats.activeClassesCount > 0) parts.push(`${currentSubjectStats.activeClassesCount} turma(s) ativa(s)`);
        if (currentSubjectStats.assessmentsCount > 0) parts.push(`${currentSubjectStats.assessmentsCount} avaliação(ões)`);
        if (currentSubjectStats.attendancesCount > 0) parts.push(`${currentSubjectStats.attendancesCount} chamada(s)`);

        setImpactConfirm({
          title: 'Confirmar alteração com vínculos ativos',
          message: `Você alterou ${changes.join(', ')}. Esta disciplina possui vínculo com ${parts.join(', ')}. O histórico existente será preservado. Deseja salvar as alterações?`,
          confirmLabel: 'Salvar alterações',
          onConfirm: async () => {
            setImpactConfirm(null);
            await executeSaveSubject();
          }
        });
        return;
      }
    }

    await executeSaveSubject();
  };

  // Cross-module actions inside Turmas & Professores tabs
  const handleAssignClassSlot = async (cls: any, slotKey: ClassSlotKey) => {
    if (!selectedSubject?.id) return;
    setBusyLinkAction(true);
    try {
      const { updatedClass, persistPayload } = applySubjectToClassSlot(cls, selectedSubject.id, slotKey);
      await saveData('classes', cls.id, persistPayload);
      setClasses(prev => prev.map(c => c.id === cls.id ? updatedClass : c));
      setNotification({
        type: 'success',
        message: `Disciplina vinculada em "${cls.name}" com sucesso.`
      });
    } catch (err: any) {
      console.error('Erro ao vincular turma:', err);
      setNotification({
        type: 'error',
        message: 'Não foi possível atualizar o vínculo com a turma.'
      });
    } finally {
      setBusyLinkAction(false);
    }
  };

  const handleUnlinkClass = (cls: any, linkedCounts: { assessments: number; grades: number; attendances: number }) => {
    if (!selectedSubject?.id) return;
    const performUnlink = async () => {
      setImpactConfirm(null);
      setBusyLinkAction(true);
      try {
        const { updatedClass, persistPayload } = applySubjectToClassSlot(cls, selectedSubject.id, null);
        await saveData('classes', cls.id, persistPayload);
        setClasses(prev => prev.map(c => c.id === cls.id ? updatedClass : c));
        setNotification({
          type: 'success',
          message: `Disciplina desvinculada de "${cls.name}".`
        });
      } catch (err: any) {
        console.error('Erro ao desvincular turma:', err);
        setNotification({
          type: 'error',
          message: 'Não foi possível desvincular a disciplina desta turma.'
        });
      } finally {
        setBusyLinkAction(false);
      }
    };

    const hasHistory = linkedCounts.assessments > 0 || linkedCounts.grades > 0 || linkedCounts.attendances > 0;
    setImpactConfirm({
      title: 'Desvincular disciplina da turma?',
      message: hasHistory
        ? `Atenção: existem ${linkedCounts.assessments} avaliação(ões), ${linkedCounts.grades} nota(s) e ${linkedCounts.attendances} chamada(s) registradas em "${cls.name}". Ao desvincular, os registros históricos não serão apagados, mas a disciplina sairá da grade horária da turma.`
        : `Deseja remover "${selectedSubject.name}" da grade horária de "${cls.name}"?`,
      confirmLabel: 'Confirmar desvinculação',
      onConfirm: performUnlink
    });
  };

  const handleToggleTeacherQualification = async (teacher: any, shouldQualify: boolean) => {
    if (!selectedSubject?.id) return;
    setBusyLinkAction(true);
    try {
      const currentIds = extractTeacherSubjectIds(teacher);
      const nextIds = shouldQualify
        ? Array.from(new Set([...currentIds, String(selectedSubject.id)]))
        : currentIds.filter(id => id !== String(selectedSubject.id));
      const { updatedTeacher, persistPayload } = buildTeacherPersistPayload(teacher, nextIds);
      await saveData('teachers', teacher.id, persistPayload);
      setTeachers(prev => prev.map(t => t.id === teacher.id ? updatedTeacher : t));
      setNotification({
        type: 'success',
        message: shouldQualify
          ? `${teacher.name} habilitado(a) para esta disciplina.`
          : `${teacher.name} removido(a) das habilitações desta disciplina.`
      });
    } catch (err: any) {
      console.error('Erro ao atualizar habilitação do professor:', err);
      setNotification({
        type: 'error',
        message: 'Não foi possível sincronizar a habilitação do professor.'
      });
    } finally {
      setBusyLinkAction(false);
    }
  };

  const handleSetPrimaryTeacher = async (teacherId: string) => {
    if (!selectedSubject?.id) return;
    setBusyLinkAction(true);
    try {
      const baseSubject = { ...selectedSubject, teacher_id: teacherId || '' };
      const metadata: any = {};
      const normYear = normalizeSubjectYearLabel(baseSubject.year);
      const normSem = normalizeSubjectSemesterLabel(baseSubject.semester);
      if (normYear) metadata.year = normYear;
      if (normSem) metadata.semester = normSem;
      if (teacherId) metadata.teacher_id = teacherId;
      if (baseSubject.monthly_fee !== undefined && baseSubject.monthly_fee !== null && Number(baseSubject.monthly_fee) >= 0) {
        metadata.monthly_fee = Number(baseSubject.monthly_fee);
      }
      metadata.unit_id = baseSubject.unit_id || 'matriz';
      const cleanContent = getCleanProgramContent(baseSubject.program_content);
      const nextProgramContent = `${cleanContent}${cleanContent ? '\n' : ''}[METADATA:${JSON.stringify(metadata)}]`.trim();

      await saveData('subjects', selectedSubject.id, {
        teacher_id: teacherId || null,
        program_content: nextProgramContent
      });

      if (teacherId) {
        await ensureTeacherQualifiedForSubject(teacherId, selectedSubject.id);
      }

      if ((selectedSubject.teacher_id || '') !== (teacherId || '')) {
        recordTeacherChangeSnapshot({
          subject: { ...selectedSubject, teacher_id: teacherId || '' },
          previousTeacherId: selectedSubject.teacher_id || '',
          nextTeacherId: teacherId || '',
          teachers
        }).catch(() => {});
      }

      const updatedSubj: Subject = {
        ...selectedSubject,
        teacher_id: teacherId || '',
        program_content: nextProgramContent
      };
      setSelectedSubject(updatedSubj);
      setFormData(prev => ({ ...prev, teacher_id: teacherId || '', program_content: nextProgramContent }));
      setSubjects(prev => prev.map(s => s.id === selectedSubject.id ? updatedSubj : s));
      setNotification({
        type: 'success',
        message: teacherId
          ? 'Professor titular definido e sincronizado nas habilitações.'
          : 'Titularidade removida desta disciplina.'
      });
    } catch (err: any) {
      console.error('Erro ao definir titular:', err);
      setNotification({
        type: 'error',
        message: 'Não foi possível atualizar o professor titular.'
      });
    } finally {
      setBusyLinkAction(false);
    }
  };

  const handleNavigateModule = (
    path: string,
    redirect?: { classId?: string; subjectId?: string; periodId?: string }
  ) => {
    if (path === '/grades' && redirect?.classId && redirect?.subjectId) {
      sessionStorage.setItem('grades_redirect', JSON.stringify(redirect));
    }
    navigate(path);
  };

  const handleToggleSubjectStatus = React.useCallback(async () => {
    if (!selectedSubject?.id) return;
    if (!canManipulateSubject(selectedSubject)) {
      setNotification({
        type: 'error',
        message: 'Você não tem permissão para alterar disciplinas de outra unidade.'
      });
      return;
    }
    const isCurrentlyInactive = formData.status === 'Inativo';
    const newStatus: 'Ativo' | 'Inativo' = isCurrentlyInactive ? 'Ativo' : 'Inativo';
    const confirmMsg = isCurrentlyInactive
      ? `Deseja reativar a disciplina "${selectedSubject.name}"?`
      : `Deseja inativar/desabilitar a disciplina "${selectedSubject.name}"? (O perfil de Assistente pode inativar ou desabilitar registros).`;

    setToggleStatusConfirm({
      message: confirmMsg,
      isReactivate: isCurrentlyInactive,
      newStatus
    });
  }, [selectedSubject, formData.status, canManipulateSubject]);

  const executeToggleSubjectStatus = React.useCallback(async () => {
    if (!selectedSubject?.id || !toggleStatusConfirm) return;
    const { isReactivate: isCurrentlyInactive, newStatus } = toggleStatusConfirm;
    setToggleStatusConfirm(null);

    try {
      setLoading(true);
      await saveData('subjects', selectedSubject.id, {
        status: newStatus
      });
      setFormData(prev => ({ ...prev, status: newStatus }));
      setSelectedSubject(prev => prev ? { ...prev, status: newStatus } : null);
      setNotification({
        type: 'success',
        message: isCurrentlyInactive ? 'Disciplina reativada com sucesso!' : 'Disciplina inativada com sucesso!'
      });
      fetchSubjects();
    } catch (error: any) {
      console.error('Erro ao alterar status da disciplina:', error);
      setNotification({
        type: 'error',
        message: 'Erro ao alterar status da disciplina: ' + error.message
      });
    } finally {
      setLoading(false);
    }
  }, [selectedSubject, toggleStatusConfirm, fetchSubjects]);

  const handleOpenDeleteConfirm = React.useCallback(async () => {
    if (!selectedSubject?.id) return;
    setSubjectDeleteSafety(null);
    setCheckingSubjectSafety(true);
    setShowDeleteConfirm(true);
    try {
      const safety = await academicSecurityService.checkSubjectDeletionSafetyLive(
        selectedSubject.id,
        selectedSubject.name
      );
      setSubjectDeleteSafety(safety);
    } catch (err) {
      console.warn('Erro ao validar histórico da disciplina:', err);
    } finally {
      setCheckingSubjectSafety(false);
    }
  }, [selectedSubject]);

  const handleInactivateSubjectFromModal = React.useCallback(async () => {
    if (!selectedSubject?.id) return;
    if (!canManipulateSubject(selectedSubject)) {
      setNotification({
        type: 'error',
        message: 'Você não tem permissão para alterar disciplinas de outra unidade.'
      });
      return;
    }
    try {
      setLoading(true);
      await saveData('subjects', selectedSubject.id, { status: 'Inativo' });
      setFormData(prev => ({ ...prev, status: 'Inativo' }));
      setSelectedSubject(prev => prev ? { ...prev, status: 'Inativo' } : null);
      setShowDeleteConfirm(false);
      setSubjectDeleteSafety(null);
      setNotification({
        type: 'success',
        message: `Disciplina "${selectedSubject.name}" inativada com sucesso! Histórico de aulas, notas e matrizes anteriores preservado.`
      });
      fetchSubjects();
    } catch (error: any) {
      console.error('Erro ao inativar disciplina:', error);
      setNotification({ type: 'error', message: 'Erro ao inativar disciplina: ' + error.message });
    } finally {
      setLoading(false);
    }
  }, [selectedSubject, canManipulateSubject, fetchSubjects]);

  const handleDelete = React.useCallback(async () => {
    if (!selectedSubject?.id) return;
    if (!canManipulateSubject(selectedSubject)) {
      setNotification({
        type: 'error',
        message: 'Você não tem permissão para excluir disciplinas de outra unidade.'
      });
      setShowDeleteConfirm(false);
      return;
    }
    if (!canDelete) {
      setNotification({
        type: 'error',
        message: 'Ação não permitida: O perfil de Assistente é vedado de excluir registros definitivamente. Utilize a opção de Inativar Disciplina.'
      });
      setShowDeleteConfirm(false);
      return;
    }

    try {
      setLoading(true);
      const liveSafety = await academicSecurityService.checkSubjectDeletionSafetyLive(
        selectedSubject.id,
        selectedSubject.name
      );
      if (!liveSafety.canDelete) {
        setSubjectDeleteSafety(liveSafety);
        setNotification({ type: 'error', message: liveSafety.message });
        return;
      }

      await deleteData('subjects', selectedSubject.id);
      
      setSelectedSubject(null);
      setFormData({});
      setIsEditing(false);
      setShowDeleteConfirm(false);
      setSubjectDeleteSafety(null);
      setNotification({ type: 'success', message: 'Disciplina removida com sucesso!' });
      fetchSubjects();
    } catch (error: any) {
      console.error('Error deleting subject:', error);
      setNotification({ type: 'error', message: error.message || 'Erro ao excluir disciplina.' });
      setShowDeleteConfirm(false);
    } finally {
      setLoading(false);
    }
  }, [selectedSubject, canDelete, fetchSubjects, canManipulateSubject]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      const target = e.target as HTMLElement;
      if (target.tagName === 'TEXTAREA') return;
      e.preventDefault();
      const container = target.closest('form') || target.closest('.overflow-y-auto') || document;
      const focusable = Array.from(
        container.querySelectorAll<HTMLElement>('input:not([type="hidden"]):not([disabled]), select:not([disabled])')
      ).filter(el => el.offsetParent !== null && !el.closest('[aria-hidden="true"]'));
      const currentIndex = focusable.indexOf(target);
      if (currentIndex >= 0 && currentIndex + 1 < focusable.length) {
        focusable[currentIndex + 1].focus();
      }
    }
  };

  const filteredSubjects = React.useMemo(() => {
    let result = subjects.filter(s => {
      const term = (searchTerm || '').trim().toLowerCase();
      const matchesSearch = !term ||
        (s.name || '').toLowerCase().includes(term) ||
        (s.code || '').toLowerCase().includes(term);
      
      const subjectStatus = s.status || 'Ativo';
      const matchesStatus = !statusFilter || statusFilter === 'Todos' || subjectStatus.toLowerCase() === statusFilter.toLowerCase();
      
      let matchesSemester = semesterFilter === 'Todos';
      if (!matchesSemester) {
        const detected = detectSubjectSemester(s);
        if (semesterFilter === '1º Sem.' && detected === '1º Semestre') matchesSemester = true;
        else if (semesterFilter === '2º Sem.' && detected === '2º Semestre') matchesSemester = true;
        else if (semesterFilter === 'Anual' && detected === 'Anual') matchesSemester = true;
        // Fallback for strict database matching if heuristics fail
        else if (s.semester === semesterFilter) matchesSemester = true;
      }

      let matchesUnit = true;
      if (globalUnitId && globalUnitId !== 'all') {
        const sUnit = s.unit_id || 'matriz';
        matchesUnit = sUnit === 'all' || sUnit === 'todas' || isItemInUnit(sUnit, globalUnitId, activeUnits);
      }
      
      return matchesSearch && matchesStatus && matchesSemester && matchesUnit;
    });

    return [...result].sort((a, b) => {
      if (sortBy === 'code') return a.code.localeCompare(b.code);
      if (sortBy === 'year') {
        const yearComp = (a.year || '').localeCompare(b.year || '');
        if (yearComp !== 0) return yearComp;
        return (a.semester || '').localeCompare(b.semester || '');
      }
      return a.name.localeCompare(b.name);
    });
  }, [subjects, searchTerm, statusFilter, semesterFilter, sortBy, globalUnitId, activeUnits]);

  const actualListCollapsed = selectedSubject !== null || isEditing;

  return (
    <>
      <div className={cn(
        "print:hidden h-auto lg:h-[calc(100vh-5.5rem)] lg:overflow-hidden pt-4 sm:pt-5 lg:pt-6 relative flex flex-col lg:flex-row gap-2.5 sm:gap-3 w-full transition-all duration-300",
        actualListCollapsed ? "justify-center" : "justify-start"
      )}>
      {/* Green Hover Sensor / Marker */}
      {actualListCollapsed && !hoverShowList && (
        <div 
          onMouseEnter={() => setHoverShowList(true)}
          onClick={() => setHoverShowList(true)}
          className="absolute right-0 top-1/4 h-1/2 w-3 bg-emerald-500 hover:bg-emerald-600 cursor-pointer rounded-l-md shadow-md transition-all duration-200 flex flex-col justify-center items-center group z-[45]"
          title="Aproxime o mouse para ver a Lista de Disciplinas"
        >
          {/* Subtle glowing accent */}
          <div className="w-1 h-8 bg-white/40 rounded-full animate-pulse my-1" />
          <div className="w-1 h-8 bg-white/40 rounded-full animate-pulse my-1" />
          
          {/* Hover instruction tooltip */}
          <div className="absolute right-4 bg-slate-900 border border-slate-800 text-emerald-400 font-bold text-[10px] uppercase tracking-wider py-1.5 px-3 rounded-lg shadow-xl opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap transition-all duration-300 translate-x-2 group-hover:translate-x-0">
            ➔ Lista de Disciplinas <span className="text-slate-300">(Passe o mouse)</span>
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
                ? "absolute right-0 top-4 sm:top-5 lg:top-6 bottom-0 z-50 w-full sm:w-[432px] opacity-100 shadow-2xl border-l border-slate-200" 
                : "w-0 opacity-0 border-0 pointer-events-none overflow-hidden hidden"
              )
            : "w-full lg:w-[380px] xl:w-[432px] opacity-100 h-full"
        )}
      >
        <div className="flex-[1] flex flex-col overflow-hidden w-full">
        <div className="p-4 border-b border-slate-50 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-[#131b2e]">Disciplinas</h2>
              {hasMultipleUnits && (
                <span className="text-[10px] font-bold text-blue-900">
                  {globalUnitId === 'all' ? 'Todas as Unidades' : getUnitName(globalUnitId)}
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <div className="px-2 py-1 bg-slate-50 text-slate-900 text-[10px] font-bold rounded-lg border border-slate-200 flex items-center">
                {filteredSubjects.length}
              </div>
              <button 
                onClick={() => {
                  const params = new URLSearchParams();
                  params.set('tab', 'disciplinas');
                  const effStatus = statusFilter || 'Ativo';
                  params.set('status', effStatus);
                  if (semesterFilter === '1º Sem.' || semesterFilter === '1') {
                    params.set('semester', '1');
                  } else if (semesterFilter === '2º Sem.' || semesterFilter === '2') {
                    params.set('semester', '2');
                  }
                  navigate(`/cadastros-relatorios?${params.toString()}`);
                }}
                className={cn("px-2.5 h-8 rounded-lg flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider", SYS_BTN.doc)}
                title="Abrir Relatório / Listagem Completa com os filtros atuais"
              >
                <Printer size={13} />
                <span>Listagem</span>
              </button>
              <button 
                onClick={handleNew}
                className={cn("px-3 h-8 rounded-lg flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider", SYS_BTN.new)}
                title="Nova Disciplina"
              >
                <Plus size={14} />
                <span>Novo</span>
              </button>
            </div>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              type="text"
              placeholder="Buscar disciplina..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              title="Pesquisar disciplina por nome ou código"
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border-none rounded-lg text-sm focus:ring-2 focus:ring-slate-500/10"
            />
          </div>
          <div className="flex flex-col gap-4">
            <div className="space-y-1">
              <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 ml-1">Período</label>
              <select
                value={semesterFilter}
                onChange={(e) => {
                  setSemesterFilter(e.target.value);
                  setStatusFilter('');
                  setSearchTerm('');
                }}
                title="Filtrar disciplinas por semestre ou período"
                className="w-full px-3 py-2 bg-slate-50 border-none rounded-lg text-[10px] font-bold uppercase tracking-widest text-slate-600 focus:ring-2 focus:ring-slate-500/10"
              >
                <option value="Todos">Todos Semestres</option>
                <option value="1º Sem.">1º Semestre</option>
                <option value="2º Sem.">2º Semestre</option>
                <option value="Anual">Anual / Geral</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 ml-1">Situação</label>
              <div className="flex bg-slate-50 p-1 rounded-lg border border-slate-100">
                {(['Ativo', 'Inativo', 'Todos'] as const).map((status) => (
                  <button
                    key={status}
                    onClick={() => setStatusFilter(statusFilter === status ? '' : status)}
                    title={`Filtrar disciplinas com situação: ${status}`}
                    className={cn(
                      "flex-1 py-1.5 text-[9px] font-bold uppercase rounded-lg transition-all",
                      statusFilter === status 
                        ? "bg-white text-slate-800 shadow-sm" 
                        : "text-slate-400 hover:text-slate-600"
                    )}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 ml-1">Ordenação</label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                title="Escolher critério de ordenação da lista de disciplinas"
                className="w-full px-3 py-2 bg-slate-50 border-none rounded-lg text-[10px] font-bold uppercase tracking-widest text-slate-600 focus:ring-2 focus:ring-slate-500/10"
              >
                <option value="year">Ordenar por Ano</option>
                <option value="name">Ordenar por Nome</option>
                <option value="code">Ordenar por Código</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {loading ? (
            <div className="flex items-center justify-center h-32">
              <Loader2 className="animate-spin text-slate-700" />
            </div>
          ) : filteredSubjects.map((subject, sIdx) => {
            const teacher = teachers.find(t => t.id === subject.teacher_id);
            const qualCount = getQualifiedTeachers(subject.id).length;
            return (
              <SubjectItem
                key={`sub-item-${subject.id || subject.code || sIdx}-${sIdx}`}
                subject={subject}
                isSelected={selectedSubject?.id === subject.id}
                onSelect={handleSelectSubject}
                teacherName={teacher?.name}
                qualifiedCount={qualCount}
                linkedClassesCount={linkedClassesCountBySubject.get(String(subject.id)) || 0}
                showUnit={hasMultipleUnits}
                unitName={subject.unit_id === 'all' ? 'Institucional' : getUnitName(subject.unit_id)}
              />
            );
          })}
        </div>
      </div>
    </div>

      {/* Main Content */}
      <div className={cn(
        "bg-white rounded-xl shadow-sm border border-slate-200 flex flex-col overflow-hidden transition-all duration-300 min-w-0",
        actualListCollapsed
          ? "max-w-4xl mx-auto w-full h-auto lg:max-h-full lg:self-start"
          : "w-full h-full flex-1"
      )}>
        {notification && (
          <div className={cn(
            "fixed top-6 right-6 z-[10000] px-6 py-4 rounded-lg shadow-2xl border text-sm font-bold flex items-center gap-3 animate-in fade-in slide-in-from-top-4",
            notification.type === 'success' ? "bg-emerald-50 border-emerald-100 text-emerald-600" : "bg-red-50 border-red-100 text-red-600"
          )}>
            <div className={cn(
              "w-8 h-8 rounded-lg flex items-center justify-center",
              notification.type === 'success' ? "bg-emerald-100" : "bg-red-100"
            )}>
              {notification.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
            </div>
            {notification.message}
          </div>
        )}

        {selectedSubject || isEditing ? (
          <>
            <div className="px-5 py-4 border-b border-slate-200 bg-white shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSelectedSubject(null);
                  setIsEditing(false);
                }}
                title="Fechar ficha e retornar para a lista de disciplinas"
                className="lg:hidden mb-3 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft size={14} />
                <span>Voltar à lista</span>
              </button>

              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0">
                    <BookOpen size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold text-[#131b2e] truncate leading-snug">
                      {isEditing ? (selectedSubject ? 'Editar Disciplina' : 'Nova Disciplina') : formData.name}
                    </h3>
                    <p className="text-xs text-slate-500 tabular-nums mt-0.5 truncate">
                      <span>Cód. {formData.code || '---'}</span>
                      {formData.year && (
                        <>
                          <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700">{normalizeSubjectYearLabel(formData.year)}</span>
                        </>
                      )}
                      {formData.semester && (
                        <>
                          <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700">{normalizeSubjectSemesterLabel(formData.semester)}</span>
                        </>
                      )}
                      {hasMultipleUnits && (
                        <>
                          <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                          <span>{formData.unit_id === 'all' ? 'Todas as Unidades' : getUnitName(formData.unit_id)}</span>
                        </>
                      )}
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                      <span className={cn("font-semibold", formData.status === 'Inativo' ? "text-slate-400" : "text-emerald-700")}>
                        {formData.status === 'Inativo' ? 'Inativa' : 'Ativa'}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isEditing ? (
                    <>
                      {selectedSubject && canManipulateSubject(selectedSubject) && (
                        canDelete ? (
                          <button 
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleOpenDeleteConfirm();
                            }}
                            className={cn("h-9 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5", SYS_BTN.delete)}
                            title="Excluir Disciplina"
                          >
                            <Trash2 size={14} />
                            <span>Excluir</span>
                          </button>
                        ) : (
                          <button 
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleToggleSubjectStatus();
                            }}
                            className={cn(
                              "h-9 px-3 border rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer",
                              formData.status === 'Inativo'
                                ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                                : "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                            )}
                            title={formData.status === 'Inativo' ? "Reativar Disciplina" : "Inativar Disciplina"}
                          >
                            <UserX size={14} />
                            <span>{formData.status === 'Inativo' ? "Reativar" : "Inativar"}</span>
                          </button>
                        )
                      )}
                      <button 
                        type="button"
                        onClick={() => {
                          if (selectedSubject) {
                            setFormData({
                              ...selectedSubject,
                              year: normalizeSubjectYearLabel(selectedSubject.year),
                              semester: normalizeSubjectSemesterLabel(selectedSubject.semester)
                            });
                          }
                          setIsEditing(false);
                        }}
                        className={cn("h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5", SYS_BTN.cancel)}
                      >
                        <X size={14} />
                        <span>Cancelar</span>
                      </button>
                      <button 
                        type="button"
                        onClick={handleSave}
                        className={cn("h-9 px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5", SYS_BTN.save)}
                      >
                        <Save size={14} />
                        <span>Salvar</span>
                      </button>
                    </>
                  ) : (
                    selectedSubject && (
                      <div className="flex gap-2 items-center">
                        <button 
                          type="button"
                          onClick={() => {
                            setSelectedSubject(null);
                            setIsEditing(false);
                          }}
                          className={cn("h-9 w-9 rounded-lg flex items-center justify-center", SYS_BTN.cancel)}
                          title="Fechar Ficha (Voltar à lista)"
                          aria-label="Fechar Ficha"
                        >
                          <ArrowLeft size={16} />
                        </button>
                        <button 
                          type="button"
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
                          className={cn("h-9 w-9 rounded-lg flex items-center justify-center", SYS_BTN.doc)}
                          title="Imprimir Ficha da Disciplina"
                          aria-label="Imprimir Disciplina"
                        >
                          <Printer size={15} />
                        </button>
                        {canManipulateSubject(selectedSubject) ? (
                          <button 
                            type="button"
                            onClick={() => {
                              setDetailTab('form');
                              setIsEditing(true);
                            }}
                            className={cn("h-9 px-3.5 rounded-lg flex items-center gap-1.5 text-xs font-semibold", SYS_BTN.editSoft)}
                            title="Editar Disciplina"
                          >
                            <Edit2 size={14} />
                            <span>Editar</span>
                          </button>
                        ) : (
                          <span className="text-[11px] font-semibold text-amber-800">
                            Somente leitura
                          </span>
                        )}
                      </div>
                    )
                  )}
                </div>
              </div>

              {/* Clean Underline Navigation Tabs */}
              {selectedSubject && !isEditing && (
                <div className="flex items-center gap-6 mt-3.5 -mb-4 overflow-x-auto">
                  {([
                    { key: 'form', label: 'Cadastro' },
                    { key: 'classes', label: 'Turmas & Horários', count: currentSubjectStats.classesCount },
                    { key: 'teachers', label: 'Professores', count: qualifiedTeachers.length },
                    { key: 'academic', label: 'Acadêmico', count: currentSubjectStats.assessmentsCount + currentSubjectStats.attendancesCount }
                  ] as const).map(t => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setDetailTab(t.key)}
                      className={cn(
                        "pb-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer tabular-nums",
                        detailTab === t.key
                          ? "border-indigo-600 text-indigo-700"
                          : "border-transparent text-slate-500 hover:text-slate-800"
                      )}
                    >
                      {t.label}
                      {'count' in t && (
                        <span className={cn(
                          "ml-1.5 text-[11px]",
                          detailTab === t.key ? "text-indigo-500" : "text-slate-400"
                        )}>
                          {t.count}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {detailTab !== 'form' && selectedSubject && !isEditing ? (
                <SubjectLinksPanel
                  tab={detailTab}
                  subject={{
                    id: selectedSubject.id,
                    name: selectedSubject.name,
                    code: selectedSubject.code,
                    year: normalizeSubjectYearLabel(selectedSubject.year),
                    semester: normalizeSubjectSemesterLabel(selectedSubject.semester),
                    teacher_id: selectedSubject.teacher_id,
                    unit_id: selectedSubject.unit_id
                  }}
                  classes={classes}
                  subjects={subjects}
                  teachers={teachers}
                  assessments={assessments}
                  grades={grades}
                  attendances={attendances}
                  canEdit={canManipulateSubject(selectedSubject)}
                  busyAction={busyLinkAction}
                  onAssignClassSlot={handleAssignClassSlot}
                  onUnlinkClass={handleUnlinkClass}
                  onToggleTeacherQualification={handleToggleTeacherQualification}
                  onSetPrimaryTeacher={handleSetPrimaryTeacher}
                  onNavigateModule={handleNavigateModule}
                />
              ) : !isEditing && selectedSubject ? (
                /* Clean typographic view mode (Ficha da Disciplina) — no disabled gray inputs */
                <div className="space-y-6">
                  <section className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4">
                    <div>
                      <p className="text-[11px] font-medium text-slate-400">Código</p>
                      <p className="text-sm font-semibold text-slate-900 tabular-nums mt-0.5">{formData.code || '—'}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-400">Ano Curricular</p>
                      <p className="text-sm font-semibold text-slate-900 mt-0.5">
                        {formData.year ? normalizeSubjectYearLabel(formData.year) : 'Não informado'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-400">Semestre Padrão</p>
                      <p className="text-sm font-semibold text-slate-900 mt-0.5">
                        {formData.semester ? normalizeSubjectSemesterLabel(formData.semester) : 'Não informado'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-400">Situação</p>
                      <p className={cn("text-sm font-semibold mt-0.5", formData.status === 'Inativo' ? "text-slate-500" : "text-emerald-700")}>
                        {formData.status === 'Inativo' ? 'Inativa' : 'Ativa'}
                      </p>
                    </div>

                    <div className="col-span-2">
                      <p className="text-[11px] font-medium text-slate-400">Professor Titular</p>
                      <p className="text-sm font-semibold text-slate-900 mt-0.5">
                        {teachers.find(t => t.id === formData.teacher_id)?.name || (
                          <span className="font-normal text-slate-400 italic">Sem professor titular definido</span>
                        )}
                      </p>
                    </div>

                    {hasMultipleUnits ? (
                      <>
                        <div>
                          <p className="text-[11px] font-medium text-slate-400">Unidade / Polo</p>
                          <p className="text-sm font-semibold text-slate-900 mt-0.5">
                            {formData.unit_id === 'all' ? 'Todas as Unidades' : getUnitName(formData.unit_id)}
                          </p>
                        </div>
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-medium text-slate-400">Professores Habilitados</p>
                            <button
                              type="button"
                              onClick={() => setDetailTab('teachers')}
                              className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                            >
                              Gerenciar
                            </button>
                          </div>
                          <p className="text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                            {qualifiedTeachers.length} {qualifiedTeachers.length === 1 ? 'professor' : 'professores'}
                          </p>
                        </div>
                      </>
                    ) : (
                      <div className="col-span-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] font-medium text-slate-400">Professores Habilitados</p>
                          <button
                            type="button"
                            onClick={() => setDetailTab('teachers')}
                            className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                          >
                            Gerenciar
                          </button>
                        </div>
                        <p className="text-sm font-medium text-slate-800 mt-0.5 truncate">
                          {qualifiedTeachers.length > 0
                            ? qualifiedTeachers.map(t => t.name).join(', ')
                            : <span className="font-normal text-slate-400 italic">Nenhum vinculado</span>}
                        </p>
                      </div>
                    )}
                  </section>

                  <section className="pt-5 border-t border-slate-100 space-y-1.5">
                    <p className="text-[11px] font-medium text-slate-400">Conteúdo Programático / Ementa</p>
                    {getCleanProgramContent(formData.program_content) ? (
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line max-w-3xl">
                        {getCleanProgramContent(formData.program_content)}
                      </p>
                    ) : (
                      <p className="text-sm text-slate-400 italic">
                        Nenhuma ementa cadastrada para esta disciplina.
                      </p>
                    )}
                  </section>

                  <section className="pt-5 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-medium text-slate-400">
                        Turmas Vinculadas ({currentLinkedClasses.length})
                      </p>
                      <button
                        type="button"
                        onClick={() => setDetailTab('classes')}
                        className="text-xs font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                      >
                        {currentLinkedClasses.length > 0 ? 'Gerenciar turmas' : 'Vincular turma'}
                      </button>
                    </div>
                    {currentLinkedClasses.length > 0 ? (
                      <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden">
                        {currentLinkedClasses.slice(0, 5).map(({ cls, allocation, mismatch, assessmentsCount, attendancesCount }) => (
                          <button
                            key={cls.id}
                            type="button"
                            onClick={() => setDetailTab('classes')}
                            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white hover:bg-slate-50 transition-colors text-left cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-800 truncate">
                                {cls.name}
                                {cls.status && cls.status !== 'Ativo' && (
                                  <span className="ml-1.5 text-[11px] font-normal text-slate-400">· {cls.status}</span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                                {allocation.slotLabel}
                                {mismatch && (
                                  <span className="text-amber-700 font-medium"> · Divergência de semestre</span>
                                )}
                              </p>
                            </div>
                            <span className="text-[11px] text-slate-400 tabular-nums shrink-0 whitespace-nowrap">
                              {assessmentsCount} aval. · {attendancesCount} chamadas
                            </span>
                          </button>
                        ))}
                        {currentLinkedClasses.length > 5 && (
                          <button
                            type="button"
                            onClick={() => setDetailTab('classes')}
                            className="w-full px-3.5 py-2 text-center text-xs font-semibold text-indigo-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Ver todas as {currentLinkedClasses.length} turmas
                          </button>
                        )}
                      </div>
                    ) : (
                      <p className="text-sm text-slate-400 italic">
                        Esta disciplina ainda não está alocada em nenhuma turma.
                      </p>
                    )}
                  </section>

                  <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 tabular-nums">
                    <span>
                      Registros acadêmicos:{' '}
                      <strong className="text-slate-700 font-semibold">{currentSubjectStats.assessmentsCount}</strong>{' '}
                      {currentSubjectStats.assessmentsCount === 1 ? 'avaliação' : 'avaliações'}
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                      <strong className="text-slate-700 font-semibold">{currentSubjectStats.gradesCount}</strong>{' '}
                      {currentSubjectStats.gradesCount === 1 ? 'nota' : 'notas'}
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                      <strong className="text-slate-700 font-semibold">{currentSubjectStats.attendancesCount}</strong>{' '}
                      {currentSubjectStats.attendancesCount === 1 ? 'chamada' : 'chamadas'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDetailTab('academic')}
                      className="font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                    >
                      Ver detalhes acadêmicos
                    </button>
                  </div>
                </div>
              ) : (
                /* Symmetric 12-column Edit / Create form */
                <div className="space-y-5">
                  <section className="grid grid-cols-1 sm:grid-cols-12 gap-x-4 gap-y-4">
                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700 leading-5">Código</label>
                      <input 
                        type="text"
                        value={formData.code || ''}
                        onChange={(e) => setFormData({...formData, code: e.target.value})}
                        onKeyDown={handleKeyDown}
                        title="Código identificador da disciplina (ex: 003)"
                        className="w-full h-9 px-3 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-900 tabular-nums focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none"
                      />
                    </div>

                    <div className="sm:col-span-7 space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700 leading-5">Nome da Disciplina</label>
                      <input 
                        type="text"
                        value={formData.name || ''}
                        onChange={(e) => setFormData({...formData, name: e.target.value})}
                        onKeyDown={handleKeyDown}
                        placeholder="Ex: Cristologia"
                        title="Nome oficial da disciplina no currículo"
                        className="w-full h-9 px-3 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-900 focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3 space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700 leading-5">Situação</label>
                      <select 
                        value={formData.status || 'Ativo'}
                        onChange={(e) => setFormData({...formData, status: e.target.value as any})}
                        onKeyDown={handleKeyDown}
                        title="Definir se a disciplina está ativa ou inativa"
                        className="w-full h-9 px-3 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-900 focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none cursor-pointer"
                      >
                        <option value="Ativo">Ativo</option>
                        <option value="Inativo">Inativo</option>
                      </select>
                    </div>

                    <div className="sm:col-span-7 space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700 leading-5">Ano Curricular</label>
                      <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 gap-0.5 h-9">
                        {CANONICAL_SUBJECT_YEARS.map((year) => {
                          const selected = normalizeSubjectYearLabel(formData.year) === year;
                          return (
                            <button
                              key={year}
                              type="button"
                              onClick={() => setFormData({...formData, year})}
                              title={`Vincular disciplina ao ${year}`}
                              className={cn(
                                "flex-1 px-2 text-xs font-semibold rounded-md transition-all whitespace-nowrap cursor-pointer",
                                selected
                                  ? "bg-white text-indigo-700 shadow-xs"
                                  : "text-slate-500 hover:text-slate-800"
                              )}
                            >
                              {year === 'Curso Extra' ? 'Extra' : year}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="sm:col-span-5 space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700 leading-5">Semestre Padrão</label>
                      <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 gap-0.5 h-9">
                        {CANONICAL_SUBJECT_SEMESTERS.map((sem) => {
                          const selected = normalizeSubjectSemesterLabel(formData.semester) === sem;
                          return (
                            <button
                              key={sem}
                              type="button"
                              onClick={() => setFormData({...formData, semester: sem})}
                              title={`Definir oferta padrão da disciplina como ${sem}`}
                              className={cn(
                                "flex-1 px-2 text-xs font-semibold rounded-md transition-all whitespace-nowrap cursor-pointer",
                                selected
                                  ? "bg-white text-indigo-700 shadow-xs"
                                  : "text-slate-500 hover:text-slate-800"
                              )}
                            >
                              {sem}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className={cn("space-y-1.5", hasMultipleUnits ? "sm:col-span-7" : "sm:col-span-12")}>
                      <label className="block text-xs font-semibold text-slate-700 leading-5">Professor Titular</label>
                      <select 
                        value={formData.teacher_id || ''}
                        onChange={(e) => setFormData({...formData, teacher_id: e.target.value})}
                        onKeyDown={handleKeyDown}
                        title="Selecionar professor titular responsável pela disciplina"
                        className="w-full h-9 px-3 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-900 focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none cursor-pointer"
                      >
                        <option value="">Sem professor titular definido</option>
                        {qualifiedTeachers.length > 0 ? (
                          <>
                            <optgroup label="Professores habilitados">
                              {qualifiedTeachers.map((teacher, idx) => (
                                <option key={`q-teach-${teacher.id}-${idx}`} value={teacher.id}>
                                  {teacher.name}
                                </option>
                              ))}
                            </optgroup>
                            {otherTeachers.length > 0 && (
                              <optgroup label="Outros professores">
                                {otherTeachers.map((teacher, idx) => (
                                  <option key={`o-teach-${teacher.id}-${idx}`} value={teacher.id}>
                                    {teacher.name}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </>
                        ) : (
                          teachers.map((teacher, idx) => (
                            <option key={`teach-${teacher.id}-${idx}`} value={teacher.id}>{teacher.name}</option>
                          ))
                        )}
                      </select>
                    </div>

                    {hasMultipleUnits && (
                      <div className="sm:col-span-5 space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700 leading-5">Unidade / Polo</label>
                        <select
                          disabled={!canSwitchUnit && isRestricted}
                          value={formData.unit_id || (globalUnitId !== 'all' ? globalUnitId : 'matriz')}
                          onChange={(e) => setFormData({ ...formData, unit_id: e.target.value })}
                          title="Selecionar unidade ou polo ao qual a disciplina pertence"
                          className="w-full h-9 px-3 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-900 focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none disabled:bg-slate-50 disabled:text-slate-500 cursor-pointer"
                        >
                          {canSwitchUnit && <option value="all">Todas as Unidades (Geral)</option>}
                          {activeUnits.map(u => (
                            <option key={u.id} value={u.id}>
                              {u.name} {u.is_main || u.id === 'matriz' ? '(Matriz)' : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </section>

                  <section className="space-y-1.5 pt-4 border-t border-slate-100">
                    <label className="block text-xs font-semibold text-slate-700 leading-5">
                      Conteúdo Programático / Ementa
                    </label>
                    <textarea 
                      value={getCleanProgramContent(formData.program_content)}
                      onChange={(e) => setFormData({...formData, program_content: e.target.value})}
                      onKeyDown={handleKeyDown}
                      rows={4}
                      placeholder="Descreva resumidamente a ementa e o conteúdo programático da disciplina..."
                      title="Ementa e conteúdo programático da disciplina"
                      className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 leading-relaxed focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none resize-y min-h-[104px]"
                    />
                  </section>

                  <p className="text-xs text-slate-400">
                    {selectedSubject
                      ? 'Ao salvar, o professor titular selecionado é habilitado automaticamente para esta disciplina.'
                      : 'Após salvar a disciplina, você poderá vincular turmas/horários, gerenciar professores habilitados e acompanhar registros acadêmicos pelas abas da ficha.'}
                  </p>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400 space-y-4">
            <div className="w-20 h-20 bg-slate-50 rounded-lg flex items-center justify-center">
              <BookOpen size={40} />
            </div>
            <p className="text-sm font-medium">Selecione uma disciplina para ver os detalhes</p>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal (Apenas para canDelete) */}
      {showDeleteConfirm && canDelete && selectedSubject && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-lg shadow-2xl p-6 sm:p-8 max-w-lg w-full space-y-5 animate-in zoom-in-95 duration-200 border border-slate-200 max-h-[90vh] overflow-y-auto">
            {checkingSubjectSafety ? (
              <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
                <Loader2 className="animate-spin text-slate-600" size={28} />
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Verificando vínculos e histórico da disciplina...
                </p>
              </div>
            ) : subjectDeleteSafety && !subjectDeleteSafety.canDelete ? (
              <>
                <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-lg flex items-center justify-center mx-auto border border-rose-200">
                  <ShieldAlert size={28} />
                </div>
                <div className="text-center space-y-2">
                  <span className="inline-block px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest bg-rose-100 text-rose-800 border border-rose-200">
                    Bloqueio de Segurança Acadêmica
                  </span>
                  <h3 className="text-lg font-bold text-[#131b2e] uppercase tracking-tight">Exclusão Não Permitida</h3>
                  <p className="text-xs text-slate-600 font-medium leading-relaxed">
                    {subjectDeleteSafety.message}
                  </p>
                </div>

                {subjectDeleteSafety.breakdown.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 p-3 space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Vínculos e Registros Históricos ({subjectDeleteSafety.totalLinkedRecords}):
                    </p>
                    <div className="space-y-1.5">
                      {subjectDeleteSafety.breakdown.map((item, bIdx) => (
                        <div key={bIdx} className="p-2 bg-white border border-slate-200 flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-700">{item.label}</span>
                          <span className="px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 font-mono font-bold text-[11px]">
                            {item.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-900 leading-snug">
                  <strong>Recomendação Institucional:</strong> Utilize <strong>Inativar Disciplina</strong> para retirá-la de novas ofertas mantendo boletins, históricos escolares, avaliações e chamadas anteriores intactos.
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  {formData.status !== 'Inativo' && (
                    <button
                      type="button"
                      onClick={handleInactivateSubjectFromModal}
                      disabled={loading}
                      title="Inativar disciplina preservando histórico de chamadas e notas"
                      className={cn(SYS_BTN.save, "flex-1 px-4 py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5")}
                    >
                      <UserX size={14} />
                      <span>{loading ? 'Processando...' : 'Inativar Disciplina (Recomendado)'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowDeleteConfirm(false);
                      setSubjectDeleteSafety(null);
                    }}
                    title="Fechar aviso de segurança"
                    className={cn(SYS_BTN.cancel, "px-4 py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider")}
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
                    Sem Vínculos Históricos
                  </span>
                  <h3 className="text-xl font-bold text-[#131b2e]">Excluir Disciplina?</h3>
                  <p className="text-sm text-slate-500 font-medium leading-relaxed">
                    Tem certeza que deseja excluir definitivamente a disciplina <span className="font-bold text-slate-900">{selectedSubject.name}</span>?
                    Nenhum registro de chamada, nota ou turma foi localizado. Esta ação não pode ser desfeita.
                  </p>
                </div>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowDeleteConfirm(false);
                      setSubjectDeleteSafety(null);
                    }}
                    title="Cancelar exclusão da disciplina"
                    className={cn("flex-1 px-4 py-3 rounded-lg font-bold text-sm", SYS_BTN.cancel)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={loading}
                    title="Confirmar exclusão definitiva da disciplina"
                    className={cn("flex-1 px-4 py-3 rounded-lg font-bold text-sm", SYS_BTN.deleteConfirm)}
                  >
                    {loading ? 'Excluindo...' : 'Sim, Excluir'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      </div>

      {/* Printable Subject Record */}
      {selectedSubject && (
        <div id="printable-subject-record" className="hidden print:flex flex-col justify-between text-slate-950 bg-white overflow-hidden font-sans leading-tight relative w-full h-[275mm] min-h-[275mm] max-h-[275mm] mx-auto p-0 box-border printable-single-page">
          {/* TOP SECTION: Header + Control Boxes + Subject Data + Content */}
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
                  Ficha da Disciplina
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
                    Código da Matéria
                  </p>
                  <p className="font-mono font-black text-[13.5pt] tracking-wider text-slate-950 text-center leading-none">
                    {selectedSubject.code}
                  </p>
                </div>
              </div>

              <div className="col-span-6 border border-slate-800 p-2 h-[3.2cm] flex flex-col justify-between bg-white">
                <p className="text-[8pt] font-black uppercase tracking-wider text-slate-800 border-b border-slate-200 pb-1">
                  Informações Acadêmicas:
                </p>
                <div className="grid grid-cols-2 gap-2 text-center my-auto py-1">
                  <div className="border border-slate-200 p-1 bg-slate-50/70">
                    <p className="text-[6pt] font-extrabold uppercase text-slate-500">Ano Curricular</p>
                    <p className="text-[9pt] font-black uppercase text-slate-950">{normalizeSubjectYearLabel(selectedSubject.year) || '---'}</p>
                  </div>
                  <div className="border border-slate-200 p-1 bg-slate-50/70">
                    <p className="text-[6pt] font-extrabold uppercase text-slate-500">Semestre</p>
                    <p className="text-[9pt] font-black uppercase text-slate-950">{normalizeSubjectSemesterLabel(selectedSubject.semester) || '---'}</p>
                  </div>
                </div>
                <div className="text-[7.5pt] font-semibold flex items-center justify-between border-t border-slate-200 pt-1 text-slate-800">
                  <span>Carga Horária: <strong className="uppercase font-bold text-slate-950">{selectedSubject.workload ? `${selectedSubject.workload}h` : '30h'}</strong></span>
                  <span>Situação: <strong className="uppercase font-bold text-slate-950">{selectedSubject.status || 'Ativo'}</strong></span>
                </div>
              </div>

              <div className="col-span-3 border border-slate-800 p-2 flex flex-col justify-between items-center bg-white h-[3.2cm]">
                <p className="text-[8pt] font-black uppercase tracking-wider text-slate-800 border-b border-slate-200 pb-1 w-full text-center">
                  Responsável
                </p>
                <div className="flex-1 flex flex-col justify-center items-center text-center px-1">
                  <p className="text-[8.5pt] font-bold uppercase leading-tight text-slate-900 line-clamp-2">
                    {teachers.find(t => t.id === selectedSubject.teacher_id)?.name || 'NÃO DEFINIDO'}
                  </p>
                  <p className="text-[6.5pt] font-extrabold uppercase text-slate-500 mt-1">Professor Titular</p>
                </div>
                <div className="text-[6.5pt] font-bold uppercase text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 w-full text-center">
                  {selectedSubject.status || 'Ativo'}
                </div>
              </div>
            </div>

            {/* DADOS DA DISCIPLINA */}
            <div className="space-y-3.5 mt-2 mb-6 text-[8.5pt]">
              <div className="flex items-baseline gap-2">
                <span className="font-bold uppercase w-[85px] shrink-0 text-[8pt] text-slate-800">Disciplina:</span>
                <span className="flex-1 border-b border-slate-700 font-black uppercase text-[9pt] text-slate-950 pl-2.5 pb-0.5 text-left leading-normal min-h-[1.3em]">
                  {selectedSubject.name || '\u00A0'}
                </span>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="font-bold uppercase w-[85px] shrink-0 text-[8pt] text-slate-800">Habilitados:</span>
                <span className="flex-1 border-b border-slate-700 font-bold uppercase text-[8.5pt] text-slate-950 pl-2.5 pb-0.5 text-left leading-normal min-h-[1.3em]">
                  {getQualifiedTeachers(selectedSubject.id).length > 0 
                    ? getQualifiedTeachers(selectedSubject.id).map(t => t.name).join(', ') 
                    : 'Nenhum outro professor habilitado no cadastro'}
                </span>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="font-bold uppercase w-[85px] shrink-0 text-[8pt] text-slate-800">Turmas:</span>
                <span className="flex-1 border-b border-slate-700 font-bold uppercase text-[8.5pt] text-slate-950 pl-2.5 pb-0.5 text-left leading-normal min-h-[1.3em]">
                  {(() => {
                    const linked = classes
                      .map(c => {
                        const alloc = findSubjectAllocationInClass(c, selectedSubject.id);
                        return alloc ? `${c.name} (${alloc.slotLabel})` : null;
                      })
                      .filter(Boolean);
                    return linked.length > 0 ? linked.join(' • ') : 'Nenhuma turma vinculada';
                  })()}
                </span>
              </div>
            </div>

            {/* CONTEÚDO PROGRAMÁTICO */}
            <div className="mt-6 mb-6 p-3.5 bg-slate-50/80 border border-slate-300 rounded-md space-y-2 flex-1 flex flex-col">
              <h4 className="text-[8pt] font-black uppercase text-center border-b border-slate-200 pb-1.5 tracking-wider text-slate-900">
                Conteúdo Programático e Ementa
              </h4>
              <div className="text-[8pt] leading-relaxed text-justify whitespace-pre-wrap text-slate-800 p-1 flex-1 min-h-[140px]">
                {(selectedSubject.program_content || '')
                  .replace(/\[METADATA:\{[\s\S]*?\}\]/g, '')
                  .replace(/\[UNIT_ID:[^\]]+\]/g, '')
                  .replace(/\s*\}\]\s*$/g, '')
                  .trim() || 'Nenhum conteúdo programático detalhado cadastrado.'}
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
      <ConfirmDialog
        isOpen={Boolean(toggleStatusConfirm)}
        title={toggleStatusConfirm?.isReactivate ? 'Reativar Disciplina' : 'Inativar Disciplina'}
        message={toggleStatusConfirm?.message || ''}
        confirmLabel={toggleStatusConfirm?.isReactivate ? 'Sim, Reativar' : 'Sim, Inativar'}
        variant={toggleStatusConfirm?.isReactivate ? 'info' : 'warning'}
        onConfirm={executeToggleSubjectStatus}
        onCancel={() => setToggleStatusConfirm(null)}
      />
      <ConfirmDialog
        isOpen={Boolean(impactConfirm)}
        title={impactConfirm?.title || 'Confirmar alteração'}
        message={impactConfirm?.message || ''}
        confirmLabel={impactConfirm?.confirmLabel || 'Confirmar'}
        variant="warning"
        onConfirm={() => {
          if (impactConfirm?.onConfirm) impactConfirm.onConfirm();
        }}
        onCancel={() => setImpactConfirm(null)}
      />
    </>
  );
}
