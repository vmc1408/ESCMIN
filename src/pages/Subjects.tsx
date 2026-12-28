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
  ArrowLeft,
  Building2
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { cn, isInstitutionPhoneWhatsapp } from '../lib/utils';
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
  unitName,
  showUnit
}: { 
  subject: Subject, 
  isSelected: boolean, 
  onSelect: (s: Subject) => void,
  className?: string,
  teacherName?: string,
  qualifiedCount?: number,
  unitName?: string,
  showUnit?: boolean
}) => {
  return (
    <button
      onClick={() => onSelect(subject)}
      title={`Visualizar ou editar a disciplina ${subject.name}`}
      className={cn(
        "w-full flex items-center gap-3 p-3 rounded-lg transition-all text-left",
        isSelected 
          ? "bg-slate-50 border-slate-200" 
          : "hover:bg-slate-50 border-transparent",
        className
      )}
    >
      <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500 font-bold text-xs relative">
        {subject.code}
        <div className={cn(
          "absolute -top-1 -right-1 w-3 h-3 rounded-lg border-2 border-white",
          subject.status === 'Inativo' ? "bg-slate-300" : "bg-emerald-500"
        )} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-bold text-[#131b2e] truncate">{subject.name}</p>
          <span className={cn(
            "px-1.5 py-0.5 text-[8px] font-bold rounded uppercase",
            subject.status === 'Inativo' ? "bg-slate-100 text-slate-500" : "bg-green-100 text-green-700"
          )}>
            {subject.status || 'Ativo'}
          </span>
          {showUnit && unitName && (
            <span className="px-1.5 py-0.5 text-[8px] font-bold rounded uppercase bg-blue-50 text-blue-800 border border-blue-100/80">
              {unitName}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <p className="text-[10px] text-slate-500 truncate">
            {subject.year ? `${subject.year} • ` : ''}
            {subject.semester ? `${subject.semester} • ` : ''} 
            {teacherName 
              ? `Prof: ${teacherName}` 
              : (qualifiedCount && qualifiedCount > 0 
                  ? `${qualifiedCount} prof. habilitado${qualifiedCount > 1 ? 's' : ''}` 
                  : 'Sem Professor')}
          </p>
        </div>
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
  const [inst, setInst] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Ativo' | 'Inativo' | 'Todos' | ''>('Ativo');
  const [semesterFilter, setSemesterFilter] = useState<string>('Todos');
  const [sortBy, setSortBy] = useState<'name' | 'code' | 'year'>('year');
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [hoverShowList, setHoverShowList] = useState(false);
  const [formData, setFormData] = useState<Partial<Subject>>({});
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [toggleStatusConfirm, setToggleStatusConfirm] = useState<{
    message: string;
    isReactivate: boolean;
    newStatus: 'Ativo' | 'Inativo';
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
      const [subjectsData, teachersData, instData] = await Promise.all([
        fetchAll('subjects', '*', 'name', true),
        fetchAll('teachers', '*', 'name', true),
        fetchAll('institution_settings')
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
          const yrStr = String(normalized.year).toLowerCase();
          if (yrStr.includes('5º') || yrStr.includes('5°') || yrStr.includes('5 ano') || yrStr.includes('5ª') || yrStr.includes('5a') || yrStr.includes('5th')) {
            normalized.year = 'Curso Extra';
          }
        }
        return normalized;
      });

      const normalizedTeachers = (teachersData || []).map((t: Teacher) => {
        let normalized = { ...t };
        let sIds = normalized.subject_ids || [];
        
        if (typeof sIds === 'string' && (sIds as string).startsWith('{')) {
          sIds = (sIds as string).replace(/[{}]/g, '').split(',').filter(Boolean);
        }
        
        if ((!sIds || sIds.length === 0) && normalized.observations) {
          const match = normalized.observations.match(/\[SUBJECTS:(\[[\s\S]*?\])\]/);
          if (match && match[1]) {
            try { sIds = JSON.parse(match[1]); } catch (e) {}
          }
        }
        normalized.subject_ids = Array.isArray(sIds) ? sIds : [];
        return normalized;
      });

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

      setSubjects(uniqueSubjects);
      setTeachers(uniqueTeachers);
      if (instData && instData.length > 0) setInst(instData[0]);
    } catch (error) {
      console.error('Error fetching subjects:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  const getQualifiedTeachers = React.useCallback((subjectId?: string) => {
    if (!subjectId) return [];
    return teachers.filter(t => {
      let sIds = t.subject_ids || [];
      if (typeof sIds === 'string' && (sIds as string).startsWith('{')) {
        sIds = (sIds as string).replace(/[{}]/g, '').split(',').filter(Boolean);
      }
      if ((!sIds || sIds.length === 0) && t.observations) {
        const match = t.observations.match(/\[SUBJECTS:(\[[\s\S]*?\])\]/);
        if (match && match[1]) {
          try { sIds = JSON.parse(match[1]); } catch (e) {}
        }
      }
      return Array.isArray(sIds) && sIds.includes(subjectId);
    });
  }, [teachers]);

  const currentSubjectId = selectedSubject?.id || formData.id;
  const qualifiedTeachers = getQualifiedTeachers(currentSubjectId);
  const otherTeachers = teachers.filter(t => !qualifiedTeachers.some(qt => qt.id === t.id));

  useEffect(() => {
    fetchSubjects();
  }, [fetchSubjects]);

  const handleSelectSubject = React.useCallback((subject: Subject) => {
    setSelectedSubject(subject);
    setFormData(subject);
    setIsEditing(false);
    setHoverShowList(false);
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
  };

  const handleSave = async () => {
    if (selectedSubject && !canManipulateSubject(selectedSubject)) {
      setNotification({
        type: 'error',
        message: 'Você não tem permissão para alterar disciplinas de outra unidade.'
      });
      return;
    }

    try {
      setLoading(true);
      
      // PROACTIVE METADATA SYNC:
      // Always sync year, semester, teacher_id and unit_id into program_content metadata 
      // before saving. This ensures data persistence even if Supabase columns are missing.
      const syncData = { ...formData };
      const metadata: any = {};
      if (formData.year) metadata.year = formData.year;
      if (formData.semester) metadata.semester = formData.semester;
      if (formData.teacher_id) metadata.teacher_id = formData.teacher_id;
      if (formData.monthly_fee !== undefined && formData.monthly_fee !== null && String(formData.monthly_fee).trim() !== '') {
        metadata.monthly_fee = Number(formData.monthly_fee);
        syncData.monthly_fee = Number(formData.monthly_fee);
      }
      
      const subjectUnitId = (!canSwitchUnit && isRestricted && globalUnitId && globalUnitId !== 'all')
        ? globalUnitId
        : (formData.unit_id || (globalUnitId !== 'all' ? globalUnitId : 'matriz'));
      metadata.unit_id = subjectUnitId;
      syncData.unit_id = subjectUnitId;
      
      if (Object.keys(metadata).length > 0) {
        const metadataStr = `[METADATA:${JSON.stringify(metadata)}]`;
        // Clean up existing metadata and any orphaned closing brackets
        let cleanContent = (syncData.program_content || '')
          .replace(/\[METADATA:\{[\s\S]*?\}\]/g, '')
          .replace(/\}\]$/g, '') // Remove orphaned trailing bracket if any
          .trim();
        syncData.program_content = (cleanContent + (cleanContent ? '\n' : '') + metadataStr).trim();
      }

      await saveData('subjects', selectedSubject?.id, syncData);
      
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
        "print:hidden h-auto lg:h-[calc(100vh-4rem)] min-h-[calc(100vh-4rem)] lg:min-h-0 pt-2 relative flex flex-col lg:flex-row gap-2.5 sm:gap-3 w-full transition-all duration-300",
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
                ? "absolute right-0 top-0 bottom-0 h-full z-50 w-full sm:w-[432px] opacity-100 shadow-2xl border-l border-slate-200" 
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
        "bg-white rounded-lg shadow-sm border border-slate-200 flex flex-col overflow-hidden transition-all duration-300 min-w-0 h-full flex-1",
        actualListCollapsed ? "max-w-5xl mx-auto w-full" : "w-full"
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
            <div className="p-4 border-b border-slate-50 bg-slate-50/50">
              <button
                type="button"
                onClick={() => {
                  setSelectedSubject(null);
                  setIsEditing(false);
                }}
                title="Fechar ficha e retornar para a lista de disciplinas"
                className="lg:hidden mb-3 px-3.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-[10px] font-bold uppercase tracking-widest transition-all flex items-center gap-2 cursor-pointer shadow-xs"
              >
                <ArrowLeft size={14} />
                <span>Ver Lista Completa de Disciplinas</span>
              </button>
              <div className="max-w-4xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-lg bg-white shadow-sm flex items-center justify-center text-slate-800">
                  <BookOpen size={32} />
                </div>
                  <div>
                    <h3 className="text-xl font-bold text-[#131b2e]">
                      {isEditing ? (selectedSubject ? 'Editar Disciplina' : 'Nova Disciplina') : formData.name}
                    </h3>
                    <div className="flex items-center gap-2 text-xs text-slate-500 font-medium flex-wrap">
                      <span>Código: {formData.code}</span>
                      {formData.year && (
                        <>
                          <span className="w-1 h-1 rounded-full bg-slate-300" />
                          <span className="text-slate-900 font-bold">{formData.year}</span>
                        </>
                      )}
                      {formData.semester && (
                        <>
                          <span className="w-1 h-1 rounded-full bg-slate-300" />
                          <span className="text-slate-800 font-bold">{formData.semester}</span>
                        </>
                      )}
                      {formData.teacher_id && (
                        <>
                          <span className="w-1 h-1 rounded-full bg-slate-300" />
                          <span className="text-slate-600">Prof: {teachers.find(t => t.id === formData.teacher_id)?.name}</span>
                        </>
                      )}
                      {hasMultipleUnits && (
                        <>
                          <span className="w-1 h-1 rounded-full bg-slate-300" />
                          <span className="px-2 py-0.5 text-[9px] font-bold rounded bg-blue-50 text-blue-800 border border-blue-200 uppercase">
                            {formData.unit_id === 'all' ? 'Institucional' : getUnitName(formData.unit_id)}
                          </span>
                        </>
                      )}
                      <span className="w-1 h-1 rounded-full bg-slate-300" />
                      {formData.monthly_fee !== undefined && formData.monthly_fee !== null && Number(formData.monthly_fee) > 0 ? (
                        <span className="px-2 py-0.5 text-[9px] font-bold rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                          Contribuição: R$ {Number(formData.monthly_fee).toFixed(2)} (Específica)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-[9px] font-medium rounded bg-slate-100 text-slate-600 border border-slate-200" title="Caso não haja valor específico, o sistema aplica o valor padrão definido">
                          Contribuição: Valor Padrão Definido
                        </span>
                      )}
                    </div>
                  </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto md:justify-end">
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
                          className={cn("h-10 px-4 rounded-lg text-xs font-bold flex items-center justify-center gap-2 uppercase tracking-wide mr-auto", SYS_BTN.delete)}
                          title="Excluir Disciplina"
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
                            handleToggleSubjectStatus();
                          }}
                          className={cn(
                            "h-10 px-4 border rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm uppercase tracking-wide mr-auto",
                            formData.status === 'Inativo'
                              ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                              : "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                          )}
                          title={formData.status === 'Inativo' ? "Reativar Disciplina" : "Inativar Disciplina (Exclusão física vedada para Assistente)"}
                        >
                          <UserX size={16} />
                          <span>{formData.status === 'Inativo' ? "Reativar" : "Inativar"}</span>
                        </button>
                      )
                    )}
                    <button 
                      onClick={() => setIsEditing(false)}
                      title="Cancelar alterações nesta disciplina"
                      className={cn("h-10 px-4 rounded-lg text-xs font-bold flex items-center justify-center gap-2 uppercase tracking-wider", SYS_BTN.cancel)}
                    >
                      <X size={15} />
                      <span>Cancelar</span>
                    </button>
                    <button 
                      onClick={handleSave}
                      title="Salvar alterações cadastrais da disciplina"
                      className={cn("h-10 px-6 rounded-lg text-xs font-bold flex items-center justify-center gap-2 uppercase tracking-wider", SYS_BTN.save)}
                    >
                      <Save size={16} />
                      <span>Salvar Disciplina</span>
                    </button>
                  </>
                ) : (
                  selectedSubject && (
                    <div className="flex gap-2 items-center">
                      <button 
                        onClick={() => {
                          setSelectedSubject(null);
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
                        title="Imprimir Disciplina"
                        aria-label="Imprimir Disciplina"
                      >
                        <Printer size={16} />
                      </button>

                      {canManipulateSubject(selectedSubject) ? (
                        <button 
                          onClick={() => setIsEditing(true)}
                          className={cn("h-10 w-10 rounded-lg flex items-center justify-center", SYS_BTN.editSoft)}
                          title="Editar Disciplina"
                          aria-label="Editar Disciplina"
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

          <div className="flex-1 overflow-y-auto p-4">
              <div className="max-w-4xl mx-auto space-y-4">
                {/* Basic Info */}
                <section className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                    <Code size={14} />
                    Identificação
                  </h4>
                  <div className="grid grid-cols-12 gap-3">
                    <div className="col-span-12 sm:col-span-3 space-y-1">
                      <label className="text-xs font-bold text-slate-700">Código</label>
                      <input 
                        type="text"
                        disabled={!isEditing}
                        value={formData.code || ''}
                        onChange={(e) => setFormData({...formData, code: e.target.value})}
                        onKeyDown={handleKeyDown}
                        title="Código identificador da disciplina (ex: TEO101)"
                        className="w-full px-4 py-2 bg-slate-50 border-none rounded-lg text-sm focus:ring-2 focus:ring-slate-500/10 disabled:opacity-60"
                      />
                    </div>
                    <div className="col-span-12 sm:col-span-9 space-y-1">
                      <label className="text-xs font-bold text-slate-700">Nome da Disciplina</label>
                      <input 
                        type="text"
                        disabled={!isEditing}
                        value={formData.name || ''}
                        onChange={(e) => setFormData({...formData, name: e.target.value})}
                        onKeyDown={handleKeyDown}
                        title="Nome oficial da disciplina no currículo"
                        className="w-full px-4 py-2 bg-slate-50 border-none rounded-lg text-sm focus:ring-2 focus:ring-slate-500/10 disabled:opacity-60"
                      />
                    </div>
                    {hasMultipleUnits && (
                      <div className="col-span-12 sm:col-span-6 space-y-1">
                        <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                          <Building2 size={13} className="text-blue-900" />
                          Unidade / Polo
                        </label>
                        <select
                          disabled={!isEditing || (!canSwitchUnit && isRestricted)}
                          value={formData.unit_id || (globalUnitId !== 'all' ? globalUnitId : 'matriz')}
                          onChange={(e) => setFormData({ ...formData, unit_id: e.target.value })}
                          title="Selecionar unidade ou polo ao qual a disciplina pertence"
                          className="w-full px-4 py-2 bg-slate-50 border-none rounded-lg text-sm focus:ring-2 focus:ring-slate-500/10 disabled:opacity-60 font-medium"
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
                    <div className="col-span-12 grid grid-cols-12 gap-3 pt-2">
                      <div className="col-span-12 md:col-span-8 space-y-1">
                        <label className="text-xs font-bold text-slate-700">Ano</label>
                        <div className="flex bg-slate-50 p-1 rounded-lg gap-1 flex-wrap">
                          {['1º Ano', '2º Ano', '3º Ano', '4º Ano', 'Curso Extra'].map((year) => (
                            <button
                              key={year}
                              type="button"
                              disabled={!isEditing}
                              onClick={() => setFormData({...formData, year})}
                              title={`Vincular disciplina ao ${year}`}
                              className={cn(
                                "flex-1 min-w-[60px] py-2 text-[10px] font-bold rounded-lg transition-all",
                                formData.year === year 
                                  ? "bg-white text-slate-800 shadow-sm" 
                                  : "text-slate-500 hover:text-slate-700 disabled:opacity-50"
                              )}
                            >
                              {year}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="col-span-12 md:col-span-4 space-y-1">
                        <label className="text-xs font-bold text-slate-700">Semestre</label>
                        <div className="flex bg-slate-50 p-1 rounded-lg gap-1">
                          {['1º Sem.', '2º Sem.', 'Anual'].map((sem) => (
                            <button
                              key={sem}
                              type="button"
                              disabled={!isEditing}
                              onClick={() => setFormData({...formData, semester: sem})}
                              title={`Definir oferta da disciplina como ${sem}`}
                              className={cn(
                                "flex-1 py-2 text-[10px] font-bold rounded-lg transition-all",
                                formData.semester === sem 
                                  ? "bg-white text-slate-800 shadow-sm" 
                                  : "text-slate-500 hover:text-slate-700 disabled:opacity-50"
                              )}
                            >
                              {sem}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="col-span-12 md:col-span-8 space-y-1">
                      <label className="text-xs font-bold text-slate-700">Professor Responsável</label>
                      <select 
                        disabled={!isEditing}
                        value={formData.teacher_id || ''}
                        onChange={(e) => setFormData({...formData, teacher_id: e.target.value})}
                        onKeyDown={handleKeyDown}
                        title="Selecionar professor titular responsável pela disciplina"
                        className="w-full px-4 py-2 bg-slate-50 border-none rounded-lg text-sm focus:ring-2 focus:ring-slate-500/10 disabled:opacity-60"
                      >
                        <option value="">Selecione o professor responsável...</option>
                        {qualifiedTeachers.length > 0 ? (
                          <>
                            <optgroup label="⭐ Professores Habilitados (que escolheram esta disciplina)">
                              {qualifiedTeachers.map((teacher, idx) => (
                                <option key={`q-teach-${teacher.id}-${idx}`} value={teacher.id}>
                                  ✓ {teacher.name}
                                </option>
                              ))}
                            </optgroup>
                            {otherTeachers.length > 0 && (
                              <optgroup label="Outros Professores">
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
                      {currentSubjectId && qualifiedTeachers.length === 0 && (
                        <p className="text-[10px] text-amber-600 font-medium mt-1 flex items-center gap-1">
                          <AlertCircle size={12} className="shrink-0" />
                          Nenhum professor selecionou esta disciplina no seu cadastro.
                        </p>
                      )}
                    </div>
                    <div className="col-span-12 md:col-span-4 space-y-1">
                      <label className="text-xs font-bold text-slate-700">Situação</label>
                      <select 
                        disabled={!isEditing}
                        value={formData.status || 'Ativo'}
                        onChange={(e) => setFormData({...formData, status: e.target.value as any})}
                        onKeyDown={handleKeyDown}
                        title="Definir se a disciplina está ativa ou inativa"
                        className="w-full px-4 py-2 bg-slate-50 border-none rounded-lg text-sm focus:ring-2 focus:ring-slate-500/10 disabled:opacity-60"
                      >
                        <option value="Ativo">Ativo</option>
                        <option value="Inativo">Inativo</option>
                      </select>
                    </div>

                    <div className="col-span-12 md:col-span-6 space-y-1 pt-1">
                      <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                        <span>Valor Específico de Contribuição / Mensalidade (R$)</span>
                        <span className="text-[10px] text-slate-400 font-normal">Opcional</span>
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">R$</span>
                        <input 
                          type="number"
                          min="0"
                          step="5"
                          disabled={!isEditing}
                          placeholder="Deixe em branco para aplicar o valor padrão definido"
                          value={formData.monthly_fee !== undefined && formData.monthly_fee !== null ? formData.monthly_fee : ''}
                          onChange={(e) => setFormData({ ...formData, monthly_fee: e.target.value === '' ? undefined : Number(e.target.value) })}
                          title="Valor mensal específico opcional para esta disciplina"
                          className="w-full pl-8 pr-3 py-2 bg-slate-50 border-none rounded-lg text-sm focus:ring-2 focus:ring-slate-500/10 disabled:opacity-60 font-semibold"
                        />
                      </div>
                      <p className="text-[10px] text-slate-400">
                        Caso não haja valor específico para esta disciplina, o sistema aplicará automaticamente o <strong>valor padrão definido</strong>.
                      </p>
                    </div>
                  </div>
                </section>

                {/* Professores Habilitados no Cadastro */}
                <section className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                      <Users size={14} className="text-slate-500" />
                      Professores Habilitados para esta Disciplina
                    </h4>
                    <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 border border-slate-200">
                      {qualifiedTeachers.length} {qualifiedTeachers.length === 1 ? 'professor' : 'professores'}
                    </span>
                  </div>

                  {qualifiedTeachers.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                      {qualifiedTeachers.map((teacher, tIdx) => {
                        const isResponsable = formData.teacher_id === teacher.id;
                        return (
                          <div 
                            key={`qteach-${teacher.id || tIdx}-${tIdx}`}
                            className={cn(
                              "p-3 bg-slate-50 border transition-all flex items-center gap-3 relative group",
                              isResponsable 
                                ? "border-amber-400 bg-amber-50/40 ring-1 ring-amber-400/20" 
                                : "border-slate-200/80 hover:border-slate-300 hover:bg-slate-100/60"
                            )}
                          >
                            <div className="w-10 h-10 bg-white border border-slate-200 flex items-center justify-center font-bold text-xs text-slate-600 shrink-0 overflow-hidden relative">
                              {teacher.photo_url ? (
                                <img src={teacher.photo_url} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                              ) : (
                                <span className="uppercase">{teacher.name.substring(0, 2)}</span>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-bold text-slate-800 truncate">{teacher.name}</p>
                              <div className="flex items-center gap-1 mt-0.5">
                                {isResponsable ? (
                                  <span className="px-1.5 py-0.5 bg-amber-500 text-white text-[8px] font-bold uppercase tracking-wider">
                                    Professor Responsável
                                  </span>
                                ) : (
                                  <span className="text-[9px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 border border-emerald-100 uppercase tracking-tight">
                                    Habilitado
                                  </span>
                                )}
                              </div>
                            </div>
                            {isEditing && !isResponsable && (
                              <button
                                type="button"
                                onClick={() => setFormData({ ...formData, teacher_id: teacher.id })}
                                className="text-[9px] font-bold text-slate-700 hover:text-amber-700 bg-white hover:bg-amber-50 border border-slate-200 px-2 py-1 shadow-2xs transition-all uppercase shrink-0 cursor-pointer"
                                title="Definir como Responsável"
                              >
                                Tornar Resp.
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-4 bg-slate-50/80 border border-dashed border-slate-200 text-center space-y-1">
                      <p className="text-xs font-bold text-slate-600">Nenhum professor selecionou esta disciplina no seu cadastro.</p>
                      <p className="text-[10px] text-slate-400">
                        No menu Professores, ao cadastrar/editar cada professor, é possível selecionar as disciplinas que ele está apto a lecionar.
                      </p>
                    </div>
                  )}
                </section>

                {/* Content */}
                <section className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                    <FileText size={14} />
                    Conteúdo Programático
                  </h4>
                  <textarea 
                    disabled={!isEditing}
                    value={(formData.program_content || '')
                      .replace(/(?:\r?\n)?\[METADATA:\{[\s\S]*?\}\]/g, '')
                      .replace(/(?:\r?\n)?\[UNIT_ID:[^\]]+\]/g, '')
                      .replace(/\}\]\s*$/, '')}
                    onChange={(e) => setFormData({...formData, program_content: e.target.value})}
                    onKeyDown={handleKeyDown}
                    rows={12}
                    placeholder="Descreva aqui o conteúdo programático da disciplina..."
                    title="Ementa e conteúdo programático da disciplina"
                    className="w-full px-4 py-2 bg-slate-50 border-none rounded-lg text-sm focus:ring-2 focus:ring-slate-500/10 disabled:opacity-60 resize-none"
                  />
                </section>
              </div>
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
                    <p className="text-[9pt] font-black uppercase text-slate-950">{selectedSubject.year || '---'}</p>
                  </div>
                  <div className="border border-slate-200 p-1 bg-slate-50/70">
                    <p className="text-[6pt] font-extrabold uppercase text-slate-500">Semestre</p>
                    <p className="text-[9pt] font-black uppercase text-slate-950">{selectedSubject.semester || '---'}</p>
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
    </>
  );
}
