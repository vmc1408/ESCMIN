import React, { useState, useEffect, useMemo } from 'react';
import { Printer, FileDown, X, FileSpreadsheet, ClipboardList, CheckSquare } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AcademicParameters, Assessment, Class, Subject, Teacher, Unit } from '../../types';
import {
  cn,
  formatSubjectDisplayName,
  formatRegistrationNumber,
  formatStudentDisplayName,
  filterStudentsForClass,
  mergeClassStudentsWithHistory,
  getClassSubjects,
  doesSubjectYearMatchClass,
  isSubjectActive,
  isInstitutionPhoneWhatsapp
} from '../../lib/utils';
import { SYS_BTN } from '../../lib/buttonStyles';
import { DEFAULT_LOGO } from '../../lib/default-logo';
import { StandardReportSheet } from './StandardPrintLayout';
import type { TeacherScope } from '../../lib/teacherScope';

export interface AssessmentGradeSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialAssessment?: Assessment | null;
  initialClassId?: string;
  initialSubjectId?: string;
  initialSheetMode?: 'single' | 'consolidated';
  initialFillMode?: 'blank' | 'filled';
  selectedYear: number;
  assessments: Assessment[];
  classes: Class[];
  subjects: Subject[];
  teachers: Teacher[];
  students: any[];
  enrollments: any[];
  grades: any[];
  institution: any;
  academicParams?: Partial<AcademicParameters> | null;
  units?: Unit[];
  teacherScope: TeacherScope;
}

type SheetMode = 'single' | 'consolidated';
type FillMode = 'blank' | 'filled';

// 18 linhas por folha garante altura confortável (~7,5 mm) para preenchimento manual à caneta sem estourar A4
const ROWS_PER_PAGE = 18;
const DEFAULT_CONSOLIDATED_BLANK_SLOTS = ['1ª Av.', '2ª Av.', '3ª Av.', '4ª Av.'];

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

const formatGradeValue = (val: any): string => {
  if (val === undefined || val === null || val === '') return '';
  const num = typeof val === 'number' ? val : parseFloat(String(val).replace(',', '.'));
  if (Number.isNaN(num)) return String(val).trim();
  if (Number.isInteger(num) || num % 1 === 0) return num.toString();
  const fixed = Number(num.toFixed(2));
  return Number.isInteger(fixed) ? fixed.toString() : fixed.toString().replace('.', ',');
};

const parseNumericGrade = (val: any): number | null => {
  if (val === undefined || val === null || val === '') return null;
  const num = typeof val === 'number' ? val : parseFloat(String(val).replace(',', '.'));
  return Number.isNaN(num) ? null : num;
};

const escapeHtml = (str: string): string =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const getAssessmentYearNumber = (a: Assessment, classes: Class[], fallbackYear: number): number => {
  const dateYearMatch = /^(\d{4})/.exec(String(a.date || '').trim());
  if (dateYearMatch) {
    const yr = Number(dateYearMatch[1]);
    if (yr >= 2000 && yr <= 2100) return yr;
  }
  const cls = classes.find(c => c.id === a.class_id);
  if (cls) {
    const clsYearRaw =
      (cls as any).academic_year ||
      (cls as any).start_year ||
      cls.year ||
      cls.name?.match(/\b(20\d{2})\b/)?.[1] ||
      cls.start_date?.slice(0, 4);
    const clsYr = Number(clsYearRaw);
    if (clsYr >= 2000 && clsYr <= 2100) return clsYr;
  }
  const createdMatch = /^(\d{4})/.exec(String(a.created_at || '').trim());
  if (createdMatch) {
    const yr = Number(createdMatch[1]);
    if (yr >= 2000 && yr <= 2100) return yr;
  }
  return fallbackYear;
};

const getCompactColumnLabel = (assessment: Assessment, index: number): string => {
  const p = String(assessment.period || '').trim();
  if (p) {
    const shortMatch = p.match(/^(\d+[ªº])\s*(Av\.|Avaliação|Bimestre|Semestre|Trimestre)?/i);
    if (shortMatch) {
      const suffix = shortMatch[2]?.toLowerCase().startsWith('bim')
        ? 'Bim.'
        : shortMatch[2]?.toLowerCase().startsWith('sem')
          ? 'Sem.'
          : shortMatch[2]?.toLowerCase().startsWith('tri')
            ? 'Tri.'
            : 'Av.';
      return `${shortMatch[1]} ${suffix}`;
    }
    if (p.length <= 12) return p;
    return `${p.slice(0, 10)}.`;
  }
  return `${index + 1}ª Av.`;
};

const resolveUnitName = (cls: Class | null, units?: Unit[]): string => {
  if (!cls) return '---';
  const rawUnit = (cls.unit_id || (cls as any).polo || '').trim();
  if (!rawUnit) return 'Matriz';
  if (units && units.length > 0) {
    const found = units.find(
      u => u.id === rawUnit || u.code?.toLowerCase() === rawUnit.toLowerCase() || u.name?.toLowerCase() === rawUnit.toLowerCase()
    );
    if (found) return found.name;
  }
  return rawUnit.toLowerCase() === 'matriz' ? 'Matriz' : rawUnit;
};

export const AssessmentGradeSheetModal: React.FC<AssessmentGradeSheetModalProps> = ({
  isOpen,
  onClose,
  initialAssessment,
  initialClassId,
  initialSubjectId,
  initialSheetMode,
  initialFillMode,
  selectedYear,
  assessments,
  classes,
  subjects,
  teachers,
  students,
  enrollments,
  grades,
  institution,
  academicParams,
  units,
  teacherScope
}) => {
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string>('');
  const [sheetMode, setSheetMode] = useState<SheetMode>('single');
  const [fillMode, setFillMode] = useState<FillMode>('blank');
  const [includeStatus, setIncludeStatus] = useState<boolean>(true);
  const [includeObservations, setIncludeObservations] = useState<boolean>(true);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const minApprovalGrade = academicParams?.approval_grade ?? 5.0;
  const minRecoveryGrade =
    academicParams?.recovery_grade !== undefined && academicParams?.recovery_grade !== null
      ? academicParams.recovery_grade
      : 4.0;
  const maxAbsencePct = academicParams?.absence_limit_percentage ?? 40;
  const minPresencePct = Math.max(0, 100 - maxAbsencePct);

  // Sync defaults whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setFeedbackMsg(null);

    if (initialAssessment) {
      setSelectedClassId(initialAssessment.class_id || '');
      setSelectedSubjectId(initialAssessment.subject_id || '');
      setSelectedAssessmentId(initialAssessment.id || '');
      setSheetMode(initialSheetMode || 'single');
      setFillMode(initialFillMode || 'blank');
    } else if (initialClassId) {
      setSelectedClassId(initialClassId);
      setSelectedSubjectId(initialSubjectId || '');
      setSelectedAssessmentId('');
      setSheetMode(initialSheetMode || 'single');
      setFillMode(initialFillMode || 'blank');
    } else {
      const firstClassId = classes[0]?.id || '';
      setSelectedClassId(prev => (prev && classes.some(c => c.id === prev) ? prev : firstClassId));
      setSheetMode(initialSheetMode || 'single');
      setFillMode(initialFillMode || 'blank');
    }
    setIncludeStatus(true);
    setIncludeObservations(true);
  }, [isOpen, initialAssessment, initialClassId, initialSubjectId, initialSheetMode, initialFillMode, classes]);

  const selectedClass = useMemo(
    () => classes.find(c => c.id === selectedClassId) || null,
    [classes, selectedClassId]
  );

  // Subjects available for the selected class respecting teacherScope
  const availableSubjects = useMemo(() => {
    const base = selectedClass ? getClassSubjects(selectedClass, subjects) : subjects.filter(isSubjectActive);

    if (teacherScope.isTeacherRole && selectedClass) {
      const teacherAllowed = subjects.filter(s => teacherScope.allowedSubjectIds.has(s.id));
      const teacherSubsForThisClass = teacherAllowed.filter(s => {
        if (base.find(cs => cs.id === s.id)) return true;
        if (base.length === 0 && isSubjectActive(s) && doesSubjectYearMatchClass(s.year, selectedClass)) return true;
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
  }, [selectedClass, subjects, teacherScope]);

  // Keep selectedSubjectId valid when class changes
  useEffect(() => {
    if (!isOpen) return;
    if (availableSubjects.length === 0) {
      setSelectedSubjectId('');
      return;
    }
    if (!selectedSubjectId || !availableSubjects.some(s => s.id === selectedSubjectId)) {
      setSelectedSubjectId(availableSubjects[0].id);
    }
  }, [isOpen, availableSubjects, selectedSubjectId]);

  const selectedSubject = useMemo(
    () => subjects.find(s => s.id === selectedSubjectId) || null,
    [subjects, selectedSubjectId]
  );

  // Assessments matching selected Class + Subject + Year (fallback to all matching Class + Subject)
  const classSubjectAssessments = useMemo(() => {
    if (!selectedClassId || !selectedSubjectId) return [];
    const matching = assessments.filter(
      a => a.class_id === selectedClassId && a.subject_id === selectedSubjectId
    );
    const inSelectedYear = matching.filter(
      a => getAssessmentYearNumber(a, classes, selectedYear) === selectedYear
    );
    const list = inSelectedYear.length > 0 ? inSelectedYear : matching;
    return [...list].sort((a, b) => {
      const perCmp = String(a.period || '').localeCompare(String(b.period || ''), 'pt-BR', { numeric: true });
      if (perCmp !== 0) return perCmp;
      return String(a.date || '').localeCompare(String(b.date || ''));
    });
  }, [assessments, selectedClassId, selectedSubjectId, classes, selectedYear]);

  // Keep selectedAssessmentId valid
  useEffect(() => {
    if (!isOpen) return;
    if (classSubjectAssessments.length === 0) {
      setSelectedAssessmentId('');
      return;
    }
    if (!selectedAssessmentId || !classSubjectAssessments.some(a => a.id === selectedAssessmentId)) {
      setSelectedAssessmentId(classSubjectAssessments[0].id);
    }
  }, [isOpen, classSubjectAssessments, selectedAssessmentId]);

  const activeAssessment = useMemo(
    () => classSubjectAssessments.find(a => a.id === selectedAssessmentId) || null,
    [classSubjectAssessments, selectedAssessmentId]
  );

  const teacherName = useMemo(() => {
    if (!selectedSubject) return 'Não definido';
    const teacherObj = teachers.find(
      t =>
        t.id === selectedSubject.teacher_id ||
        (Array.isArray(t.subject_ids) && t.subject_ids.includes(selectedSubject.id))
    );
    return teacherObj?.name || 'Não definido';
  }, [teachers, selectedSubject]);

  // Relevant assessments in the current view
  const targetAssessments = useMemo(() => {
    if (sheetMode === 'consolidated') return classSubjectAssessments;
    return activeAssessment ? [activeAssessment] : [];
  }, [sheetMode, classSubjectAssessments, activeAssessment]);

  // Map grades cleanly per student_id -> assessment_id -> grade object
  const gradeLookup = useMemo(() => {
    const map = new Map<string, Map<string, any>>();
    if (!selectedClassId || !selectedSubjectId || targetAssessments.length === 0) return map;

    grades.forEach(g => {
      if (g.class_id !== selectedClassId || g.subject_id !== selectedSubjectId) return;
      const matchedAssessment = targetAssessments.find(
        a => g.period === a.id || (a.title && g.period === a.title)
      );
      if (!matchedAssessment) return;
      const sid = String(g.student_id || '');
      if (!sid) return;
      if (!map.has(sid)) map.set(sid, new Map());
      map.get(sid)!.set(matchedAssessment.id, g);
    });

    return map;
  }, [grades, selectedClassId, selectedSubjectId, targetAssessments]);

  // Also lookup 'Resultado Final' if recorded
  const finalResultLookup = useMemo(() => {
    const map = new Map<string, any>();
    if (!selectedClassId || !selectedSubjectId) return map;
    grades.forEach(g => {
      if (g.class_id === selectedClassId && g.subject_id === selectedSubjectId && g.period === 'Resultado Final') {
        map.set(String(g.student_id), g);
      }
    });
    return map;
  }, [grades, selectedClassId, selectedSubjectId]);

  // Student roster: active students only for Blank mode; active + historically graded for Filled mode
  const sheetStudents = useMemo(() => {
    if (!selectedClassId) return [];
    if (fillMode === 'blank') {
      return filterStudentsForClass(students, selectedClassId, enrollments, true);
    }
    const historyIds = new Set<string>();
    gradeLookup.forEach((assessMap, sid) => {
      for (const g of assessMap.values()) {
        if (g?.value !== null && g?.value !== undefined && g?.value !== '') {
          historyIds.add(sid);
          break;
        }
      }
    });
    return mergeClassStudentsWithHistory(students, selectedClassId, enrollments, historyIds);
  }, [students, selectedClassId, enrollments, fillMode, gradeLookup]);

  const studentPages = useMemo(() => {
    if (sheetStudents.length === 0) return [[]];
    const pages: any[][] = [];
    for (let i = 0; i < sheetStudents.length; i += ROWS_PER_PAGE) {
      pages.push(sheetStudents.slice(i, i + ROWS_PER_PAGE));
    }
    return pages;
  }, [sheetStudents]);

  const resolveGradeStatus = (gradeRecord: any): string => {
    if (!gradeRecord) return 'Pendente';
    if (gradeRecord.status) return String(gradeRecord.status);
    const num = parseNumericGrade(gradeRecord.value);
    if (num === null) return 'Pendente';
    if (num >= minApprovalGrade) return 'Aprovado';
    if (num >= minRecoveryGrade) return 'Recuperação';
    return 'Reprovado';
  };

  const computeStudentAverageNum = (studentId: string): number | null => {
    const assessMap = gradeLookup.get(String(studentId));
    if (!assessMap || classSubjectAssessments.length === 0) return null;
    const values: number[] = [];
    classSubjectAssessments.forEach(a => {
      const g = assessMap.get(a.id);
      const num = parseNumericGrade(g?.value);
      if (num !== null) values.push(num);
    });
    if (values.length === 0) return null;
    // Matches Grades.tsx calculation: divides sum by total registered assessments when complete, or available values if partial
    const divisor =
      values.length === classSubjectAssessments.length ? classSubjectAssessments.length : values.length;
    return values.reduce((acc, v) => acc + v, 0) / divisor;
  };

  const computeConsolidatedStatus = (studentId: string): string => {
    const finalRec = finalResultLookup.get(String(studentId));
    if (finalRec?.status && finalRec.status !== 'Pendente') return String(finalRec.status);

    const assessMap = gradeLookup.get(String(studentId));
    if (!assessMap || classSubjectAssessments.length === 0) return 'Pendente';

    let launchedCount = 0;
    classSubjectAssessments.forEach(a => {
      const g = assessMap.get(a.id);
      if (parseNumericGrade(g?.value) !== null) launchedCount++;
    });

    if (launchedCount === 0) return 'Pendente';
    if (launchedCount < classSubjectAssessments.length) return 'Em Curso';

    const avg = computeStudentAverageNum(studentId);
    if (avg === null) return 'Pendente';
    if (avg >= minApprovalGrade) return 'Aprovado';
    if (avg >= minRecoveryGrade) return 'Recuperação';
    return 'Reprovado';
  };

  // Consolidated columns: real assessments when present, or 4 standard blank slots when none registered yet
  const consolidatedCols = useMemo(() => {
    if (classSubjectAssessments.length > 0) {
      return classSubjectAssessments.map((a, i) => ({
        id: a.id,
        label: getCompactColumnLabel(a, i),
        subLabel: `${formatDateBR(a.date)} · P:${a.weight ?? '-'}`,
        assessment: a as Assessment | null
      }));
    }
    return DEFAULT_CONSOLIDATED_BLANK_SLOTS.map((label, i) => ({
      id: `blank-slot-${i}`,
      label,
      subLabel: '___/___ · P:___',
      assessment: null as Assessment | null
    }));
  }, [classSubjectAssessments]);

  // Statistics for the summary strip (strictly consistent between preview, HTML print, and PDF)
  const reportStats = useMemo(() => {
    let launched = 0;
    let sum = 0;
    let approved = 0;
    let recovery = 0;
    let failed = 0;

    if (fillMode === 'filled') {
      sheetStudents.forEach(student => {
        if (sheetMode === 'single') {
          const rec = activeAssessment ? gradeLookup.get(String(student.id))?.get(activeAssessment.id) : undefined;
          const num = parseNumericGrade(rec?.value);
          if (num !== null) {
            launched++;
            sum += num;
            const st = resolveGradeStatus(rec).toLowerCase();
            if (st === 'aprovado') approved++;
            else if (st === 'recuperação') recovery++;
            else if (st === 'reprovado') failed++;
          }
        } else {
          const avg = computeStudentAverageNum(student.id);
          if (avg !== null) {
            launched++;
            sum += avg;
            const st = computeConsolidatedStatus(student.id).toLowerCase();
            if (st === 'aprovado') approved++;
            else if (st === 'recuperação') recovery++;
            else if (st === 'reprovado') failed++;
          }
        }
      });
    }

    const avgClass = launched > 0 ? formatGradeValue(sum / launched) : '---';
    return {
      totalStudents: sheetStudents.length,
      launched,
      avgClass,
      approved,
      recovery,
      failed
    };
  }, [fillMode, sheetStudents, sheetMode, activeAssessment, gradeLookup]);

  if (!isOpen) return null;

  const classCodePrefix = selectedClass?.code ? `${selectedClass.code} — ` : '';
  const classDisplay = selectedClass ? `${classCodePrefix}${selectedClass.name}` : 'Turma não selecionada';
  const courseDisplay = selectedClass?.course || 'Curso Regular';
  const unitDisplay = resolveUnitName(selectedClass, units);
  const scheduleDisplay = [
    selectedClass?.room ? `Sala ${selectedClass.room}` : '',
    selectedClass?.period || '',
    Array.isArray(selectedClass?.days_of_week) && selectedClass.days_of_week.length > 0
      ? selectedClass.days_of_week.join(', ')
      : ''
  ]
    .filter(Boolean)
    .join(' · ') || '---';

  const subjectDisplay = selectedSubject
    ? formatSubjectDisplayName(selectedSubject, selectedClass || undefined)
    : 'Disciplina não selecionada';

  const docTitle =
    sheetMode === 'consolidated'
      ? fillMode === 'blank'
        ? 'PAUTA DA DISCIPLINA PARA LANÇAMENTO DE NOTAS'
        : 'RELATÓRIO CONSOLIDADO DE NOTAS DA DISCIPLINA'
      : fillMode === 'blank'
        ? 'FICHA PARA LANÇAMENTO DE NOTAS POR ESCRITO'
        : 'RELATÓRIO DE NOTAS DA AVALIAÇÃO';

  const filterSummaryText =
    sheetMode === 'single'
      ? `${unitDisplay} • ${classDisplay} • ${subjectDisplay}${activeAssessment ? ` • ${activeAssessment.period}` : ''}`
      : `${unitDisplay} • ${classDisplay} • ${subjectDisplay} • ANO ${selectedYear}`;

  const scaleLabel = activeAssessment?.weight ? `0 a ${formatGradeValue(activeAssessment.weight)}` : '0 a 10';
  const criteriaSummaryText =
    fillMode === 'blank'
      ? `CRITÉRIOS: ESCALA ${scaleLabel}  •  MÍN. APROVAÇÃO: ${formatGradeValue(minApprovalGrade)}  •  RECUPERAÇÃO: ${formatGradeValue(minRecoveryGrade)}  •  FREQ. MÍN.: ${minPresencePct}%  •  PREENCHER À CANETA E ENTREGAR À SECRETARIA`
      : `RESUMO: ALUNOS ${reportStats.totalStudents}  •  LANÇADOS: ${reportStats.launched}/${reportStats.totalStudents}  •  MÉDIA DA TURMA: ${reportStats.avgClass}  •  APROV.: ${reportStats.approved}  •  REC.: ${reportStats.recovery}  •  REPROV.: ${reportStats.failed}`;

  const assessmentDisplay =
    sheetMode === 'single'
      ? activeAssessment?.title || '________________________________________'
      : `${classSubjectAssessments.length > 0 ? classSubjectAssessments.length : consolidatedCols.length} Avaliações (${selectedYear})`;

  const periodDisplay =
    sheetMode === 'single'
      ? activeAssessment?.period || '__________________'
      : `Ano Letivo ${selectedYear}`;

  const dateWeightDisplay =
    sheetMode === 'single'
      ? activeAssessment
        ? `${formatDateBR(activeAssessment.date)} · Valor Máx.: ${formatGradeValue(activeAssessment.weight) || '10'}`
        : '____/____/________ · Valor Máx.: _____'
      : `Mín. Aprov.: ${formatGradeValue(minApprovalGrade)} · Rec.: ${formatGradeValue(minRecoveryGrade)}`;

  const descriptionDisplay =
    sheetMode === 'single'
      ? activeAssessment?.description?.trim() ||
        (fillMode === 'blank'
          ? 'Modalidade: ( ) Prova   ( ) Trabalho   ( ) Seminário   ( ) Participação   —   Obs./Conteúdo: _________________________________________'
          : '')
      : '';

  const getStatusBadgeStyle = (status: string): string => {
    const low = status.toLowerCase();
    if (low === 'aprovado') return 'text-emerald-800 bg-emerald-50 border-emerald-200';
    if (low === 'recuperação') return 'text-amber-800 bg-amber-50 border-amber-200';
    if (low === 'reprovado') return 'text-rose-800 bg-rose-50 border-rose-200';
    return 'text-slate-600 bg-slate-100 border-slate-200';
  };

  const generatePdfBlobUrl = async (): Promise<string | null> => {
    try {
      const isLandscape = sheetMode === 'consolidated' && consolidatedCols.length >= 4;
      const doc = new jsPDF({
        orientation: isLandscape ? 'landscape' : 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pageWidth = doc.internal.pageSize.width;
      const pageHeight = doc.internal.pageSize.height;
      const margin = 12;

      let logoData: string | null = null;
      const logoSrc = institution?.logo || institution?.logo_url || DEFAULT_LOGO;
      if (logoSrc) {
        try {
          logoData = await new Promise<string>((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'Anonymous';
            img.onload = () => {
              const canvas = document.createElement('canvas');
              canvas.width = img.width || 120;
              canvas.height = img.height || 120;
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(img, 0, 0);
                resolve(canvas.toDataURL('image/png'));
              } else {
                reject(new Error('Canvas context error'));
              }
            };
            img.onerror = () => reject(new Error('Image load error'));
            img.src = logoSrc;
          });
        } catch {
          logoData = null;
        }
      }

      const dioceseLabel = institution?.city_uf
        ? `DIOCESE DE ${String(institution.city_uf).split('/')[0].toUpperCase()}`
        : (institution?.diocese_name || 'DIOCESE DE GUARULHOS');
      const schoolName = (institution?.name || 'ESCOLA DIOCESANA DE MINISTÉRIO').toUpperCase();
      const schoolSub = (institution?.subtitle || 'PE. JOSÉ FERNANDO DE BRITO').toUpperCase();

      const totalPages = studentPages.length;

      for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
        if (pageIdx > 0) doc.addPage();

        // Institutional header
        if (logoData) {
          doc.addImage(logoData, 'PNG', margin, margin, 16, 16);
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(80, 90, 105);
        doc.text(dioceseLabel, margin + 20, margin + 4.5);

        doc.setFontSize(13.5);
        doc.setTextColor(15, 23, 42);
        doc.text(schoolName, margin + 20, margin + 10);

        doc.setFontSize(8.5);
        doc.setTextColor(71, 85, 105);
        doc.text(schoolSub, margin + 20, margin + 14.8);

        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(0.5);
        doc.line(margin, margin + 18, pageWidth - margin, margin + 18);

        // Document title
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42);
        doc.text(docTitle, pageWidth / 2, margin + 24, { align: 'center' });

        // Context metadata box (3 structured rows identical in blank and filled)
        const boxY = margin + 27;
        const hasDescRow = Boolean(descriptionDisplay);
        const boxH = hasDescRow ? 24 : 19;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.25);
        doc.rect(margin, boxY, pageWidth - margin * 2, boxH, 'FD');

        const innerW = pageWidth - margin * 2 - 6;
        const c1 = margin + 3;
        const c2 = margin + 3 + innerW * 0.36;
        const c3 = margin + 3 + innerW * 0.70;

        // Row 1: Polo/Unidade, Curso, Sala/Horário
        doc.setFontSize(6.8);
        doc.setTextColor(100, 116, 139);
        doc.setFont('helvetica', 'bold');
        doc.text('UNIDADE / POLO:', c1, boxY + 4.2);
        doc.text('CURSO:', c2, boxY + 4.2);
        doc.text('SALA / TURNO:', c3, boxY + 4.2);

        doc.setFontSize(7.5);
        doc.setTextColor(15, 23, 42);
        doc.text(unitDisplay.toUpperCase().slice(0, 24), c1 + 23, boxY + 4.2);
        doc.text(courseDisplay.toUpperCase().slice(0, 28), c2 + 11, boxY + 4.2);
        doc.text(scheduleDisplay.toUpperCase().slice(0, 28), c3 + 20, boxY + 4.2);

        // Row 2: Turma, Disciplina, Professor(a)
        doc.setFontSize(6.8);
        doc.setTextColor(100, 116, 139);
        doc.text('TURMA:', c1, boxY + 10);
        doc.text('DISCIPLINA:', c2, boxY + 10);
        doc.text('PROFESSOR(A):', c3, boxY + 10);

        doc.setFontSize(7.5);
        doc.setTextColor(15, 23, 42);
        doc.text(classDisplay.toUpperCase().slice(0, 30), c1 + 11, boxY + 10);
        doc.text(subjectDisplay.toUpperCase().slice(0, 30), c2 + 16, boxY + 10);
        doc.text(teacherName.toUpperCase().slice(0, 24), c3 + 21, boxY + 10);

        // Row 3: Avaliação, Período, Data/Peso
        doc.setFontSize(6.8);
        doc.setTextColor(100, 116, 139);
        doc.text('AVALIAÇÃO:', c1, boxY + 15.8);
        doc.text('ETAPA:', c2, boxY + 15.8);
        doc.text('DATA / VALOR MÁX.:', c3, boxY + 15.8);

        doc.setFontSize(7.5);
        doc.setTextColor(15, 23, 42);
        doc.text(assessmentDisplay.toUpperCase().slice(0, 32), c1 + 17, boxY + 15.8);
        doc.text(periodDisplay.toUpperCase().slice(0, 26), c2 + 10, boxY + 15.8);
        doc.text(dateWeightDisplay.toUpperCase().slice(0, 34), c3 + 26, boxY + 15.8);

        if (hasDescRow) {
          doc.setFontSize(6.8);
          doc.setTextColor(100, 116, 139);
          doc.text('CONTEÚDO / ORIENTAÇÃO:', c1, boxY + 21.5);
          doc.setFontSize(7.2);
          doc.setTextColor(51, 65, 85);
          doc.text(descriptionDisplay.toUpperCase().slice(0, isLandscape ? 145 : 92), c1 + 35, boxY + 21.5);
        }

        const chunk = studentPages[pageIdx];
        const startNumber = pageIdx * ROWS_PER_PAGE;

        let head: any[] = [];
        let body: any[] = [];
        const columnStyles: any = {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 24, halign: 'center', fontStyle: 'bold' }
        };

        if (sheetMode === 'single') {
          head = [
            [
              { content: 'Nº', styles: { halign: 'center' } },
              { content: 'RA / MATRÍCULA', styles: { halign: 'center' } },
              { content: 'NOME COMPLETO DO(A) ALUNO(A)', styles: { halign: 'left' } },
              { content: 'NOTA', styles: { halign: 'center' } },
              ...(includeStatus ? [{ content: 'SITUAÇÃO', styles: { halign: 'center' } }] : []),
              ...(includeObservations ? [{ content: 'OBSERVAÇÕES', styles: { halign: 'left' } }] : [])
            ]
          ];

          body = chunk.map((student, idx) => {
            const assessMap = gradeLookup.get(String(student.id));
            const gradeRecord = activeAssessment ? assessMap?.get(activeAssessment.id) : undefined;
            const gradeText = fillMode === 'filled' ? formatGradeValue(gradeRecord?.value) : '';
            const statusText = fillMode === 'filled' ? resolveGradeStatus(gradeRecord).toUpperCase() : '';
            const obsText = fillMode === 'filled' ? (gradeRecord?.observations || '') : '';
            return [
              String(startNumber + idx + 1),
              formatRegistrationNumber(student.registration_number),
              formatStudentDisplayName(student, true),
              gradeText,
              ...(includeStatus ? [statusText] : []),
              ...(includeObservations ? [obsText] : [])
            ];
          });

          const tableAvail = pageWidth - margin * 2 - 8 - 24;
          const noteW = 18;
          const statusW = includeStatus ? 24 : 0;
          const obsW = includeObservations ? 36 : 0;
          const nameW = Math.max(60, tableAvail - noteW - statusW - obsW);

          columnStyles[2] = { cellWidth: nameW };
          columnStyles[3] = { cellWidth: noteW, halign: 'center', fontStyle: 'bold' };
          let nextIdx = 4;
          if (includeStatus) {
            columnStyles[nextIdx] = { cellWidth: statusW, halign: 'center', fontStyle: 'bold', fontSize: 7 };
            nextIdx++;
          }
          if (includeObservations) {
            columnStyles[nextIdx] = { cellWidth: obsW, fontSize: 7 };
          }
        } else {
          head = [
            [
              { content: 'Nº', styles: { halign: 'center' } },
              { content: 'RA / MATRÍCULA', styles: { halign: 'center' } },
              { content: 'NOME COMPLETO DO(A) ALUNO(A)', styles: { halign: 'left' } },
              ...consolidatedCols.map(col => ({
                content: `${col.label.toUpperCase()}\n${col.subLabel}`,
                styles: { halign: 'center', fontSize: 6.5 }
              })),
              { content: 'MÉDIA', styles: { halign: 'center' } },
              ...(includeStatus ? [{ content: 'SITUAÇÃO', styles: { halign: 'center' } }] : []),
              ...(includeObservations ? [{ content: 'OBS.', styles: { halign: 'left' } }] : [])
            ]
          ];

          body = chunk.map((student, idx) => {
            const assessMap = gradeLookup.get(String(student.id));
            const cols = consolidatedCols.map(c => {
              if (fillMode === 'blank' || !c.assessment) return '';
              const rec = assessMap?.get(c.assessment.id);
              return formatGradeValue(rec?.value);
            });
            const avgNum = fillMode === 'filled' ? computeStudentAverageNum(student.id) : null;
            const avgText = fillMode === 'filled' && avgNum !== null ? formatGradeValue(avgNum) : '';
            const statusText = fillMode === 'filled' ? computeConsolidatedStatus(student.id).toUpperCase() : '';
            return [
              String(startNumber + idx + 1),
              formatRegistrationNumber(student.registration_number),
              formatStudentDisplayName(student, true),
              ...cols,
              avgText,
              ...(includeStatus ? [statusText] : []),
              ...(includeObservations ? [''] : [])
            ];
          });

          const tableAvail = pageWidth - margin * 2 - 8 - 24;
          const gradeColW = Math.max(14, Math.min(19, (tableAvail * 0.36) / Math.max(1, consolidatedCols.length + 1)));
          const statusW = includeStatus ? 23 : 0;
          const obsW = includeObservations ? (isLandscape ? 38 : 22) : 0;
          const nameW = Math.max(50, tableAvail - gradeColW * (consolidatedCols.length + 1) - statusW - obsW);

          columnStyles[2] = { cellWidth: nameW };
          consolidatedCols.forEach((_, i) => {
            columnStyles[3 + i] = { cellWidth: gradeColW, halign: 'center', fontStyle: 'bold' };
          });
          let nextIdx = 3 + consolidatedCols.length;
          columnStyles[nextIdx] = { cellWidth: gradeColW, halign: 'center', fontStyle: 'bold' };
          nextIdx++;
          if (includeStatus) {
            columnStyles[nextIdx] = { cellWidth: statusW, halign: 'center', fontStyle: 'bold', fontSize: 6.8 };
            nextIdx++;
          }
          if (includeObservations) {
            columnStyles[nextIdx] = { cellWidth: obsW, fontSize: 6.8 };
          }
        }

        autoTable(doc, {
          startY: boxY + boxH + 3,
          head,
          body,
          theme: 'grid',
          margin: { left: margin, right: margin, bottom: 38 },
          headStyles: {
            fillColor: [241, 245, 249],
            textColor: [15, 23, 42],
            fontSize: 7.2,
            fontStyle: 'bold',
            lineWidth: 0.3,
            lineColor: [100, 116, 139],
            minCellHeight: 8.5,
            valign: 'middle'
          },
          styles: {
            fontSize: 7.8,
            textColor: [15, 23, 42],
            cellPadding: 1.6,
            lineWidth: 0.25,
            lineColor: [148, 163, 184],
            minCellHeight: 7.4,
            valign: 'middle'
          },
          alternateRowStyles: {
            fillColor: [248, 250, 252]
          },
          columnStyles
        });

        // Summary strip + Signatures on final page
        if (pageIdx === totalPages - 1) {
          const tableEndY = (doc as any).lastAutoTable?.finalY || pageHeight - 48;
          const stripY = Math.min(tableEndY + 4, pageHeight - 38);

          doc.setFillColor(248, 250, 252);
          doc.setDrawColor(203, 213, 225);
          doc.setLineWidth(0.25);
          doc.rect(margin, stripY, pageWidth - margin * 2, 6.5, 'FD');

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.5);
          doc.setTextColor(51, 65, 85);
          doc.text(criteriaSummaryText, pageWidth / 2, stripY + 4.2, { align: 'center' });

          const sigY = Math.min(stripY + 19, pageHeight - 19);
          const sigW = (pageWidth - margin * 2 - 24) / 2;

          doc.setDrawColor(51, 65, 85);
          doc.setLineWidth(0.35);
          doc.line(margin + 6, sigY, margin + 6 + sigW, sigY);
          doc.line(pageWidth - margin - 6 - sigW, sigY, pageWidth - margin - 6, sigY);

          doc.setFontSize(7.5);
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(15, 23, 42);
          doc.text(teacherName.toUpperCase(), margin + 6 + sigW / 2, sigY + 3.8, { align: 'center' });
          doc.text('SECRETARIA / COORDENAÇÃO ACADÊMICA', pageWidth - margin - 6 - sigW / 2, sigY + 3.8, { align: 'center' });

          doc.setFontSize(6.5);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(100, 116, 139);
          doc.text('Assinatura do(a) Professor(a)  •  Data: ____/____/________', margin + 6 + sigW / 2, sigY + 7.2, { align: 'center' });
          doc.text('Recebimento, Conferência e Lançamento no Sistema', pageWidth - margin - 6 - sigW / 2, sigY + 7.2, { align: 'center' });
        }

        // Standard footer
        const footerLineY = pageHeight - 13;
        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(0.45);
        doc.line(margin, footerLineY, pageWidth - margin, footerLineY);

        const address = institution?.address || 'Av. Venus, 195 - Itapegica';
        const cep = institution?.cep || '07044-170';
        const cityUf = institution?.city_uf || 'Guarulhos/SP';
        const phone = institution?.phone || '(11) 2421-2935';
        const email = (institution?.email || 'email@email.com.br').toLowerCase();

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(15, 23, 42);
        doc.text(`${address} • CEP: ${cep} - ${cityUf} • Tel: ${phone}`, margin, footerLineY + 4);

        doc.text(
          `${email}  •  Emissão: ${new Date().toLocaleDateString('pt-BR')}  •  Página ${pageIdx + 1} de ${totalPages}`,
          pageWidth - margin,
          footerLineY + 4,
          { align: 'right' }
        );
      }

      return doc.output('bloburl') as unknown as string;
    } catch (err) {
      console.error('Erro ao gerar PDF da pauta de notas:', err);
      return null;
    }
  };

  const handleDownloadPDF = async () => {
    setIsExportingPdf(true);
    setFeedbackMsg(null);
    try {
      const blobUrl = await generatePdfBlobUrl();
      if (!blobUrl) {
        setFeedbackMsg('Não foi possível gerar o arquivo PDF.');
        return;
      }
      const link = document.createElement('a');
      link.href = blobUrl;
      const safeClass = (selectedClass?.code || selectedClass?.name || 'turma').replace(/[^a-zA-Z0-9_-]/g, '_');
      const safeSub = (selectedSubject?.code || selectedSubject?.name || 'disciplina').replace(/[^a-zA-Z0-9_-]/g, '_');
      const modeTag = fillMode === 'blank' ? 'lancamento_escrito' : 'relatorio_notas';
      link.download = `pauta_${modeTag}_${safeClass}_${safeSub}_${selectedYear}.pdf`.toLowerCase();
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setFeedbackMsg('PDF gerado e baixado com sucesso.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrintSheet = async () => {
    setFeedbackMsg(null);
    const isLandscape = sheetMode === 'consolidated' && consolidatedCols.length >= 4;
    const dioceseLabel = institution?.city_uf
      ? `DIOCESE DE ${String(institution.city_uf).split('/')[0].toUpperCase()}`
      : (institution?.diocese_name || 'DIOCESE DE GUARULHOS');
    const schoolName = institution?.name || 'ESCOLA DIOCESANA DE MINISTÉRIO';
    const schoolSub = institution?.subtitle || 'PE. JOSÉ FERNANDO DE BRITO';
    const address = institution?.address || 'Av. Venus, 195 - Itapegica';
    const cep = institution?.cep || '07044-170';
    const cityUf = institution?.city_uf || 'Guarulhos/SP';
    const phone = institution?.phone || '(11) 2421-2935';
    const secretary = institution?.secretary || 'quarta a sexta-feira das 14h às 18h';
    const email = (institution?.email || 'email@email.com.br').toLowerCase();
    const hasWa = isInstitutionPhoneWhatsapp(institution);
    const logoSrc = institution?.logo || institution?.logo_url || DEFAULT_LOGO;
    const totalPages = studentPages.length;
    const nowFormatted = new Date().toLocaleString('pt-BR');

    const getPrintStatusClass = (status: string) => {
      const low = status.toLowerCase();
      if (low === 'aprovado') return 'st-apr';
      if (low === 'recuperação') return 'st-rec';
      if (low === 'reprovado') return 'st-rep';
      return 'st-pen';
    };

    const pagesHtml = studentPages
      .map((chunk, pageIdx) => {
        const startNum = pageIdx * ROWS_PER_PAGE;

        const theadHtml =
          sheetMode === 'single'
            ? `
              <tr>
                <th style="width: 32px; text-align: center;">Nº</th>
                <th style="width: 96px; text-align: center;">RA / MATRÍCULA</th>
                <th>NOME COMPLETO DO(A) ALUNO(A)</th>
                <th style="width: 66px; text-align: center;">NOTA</th>
                ${includeStatus ? '<th style="width: 88px; text-align: center;">SITUAÇÃO</th>' : ''}
                ${includeObservations ? '<th style="width: 145px;">OBSERVAÇÕES</th>' : ''}
              </tr>
            `
            : `
              <tr>
                <th style="width: 28px; text-align: center;">Nº</th>
                <th style="width: 88px; text-align: center;">RA / MATRÍCULA</th>
                <th>NOME COMPLETO DO(A) ALUNO(A)</th>
                ${consolidatedCols
                  .map(
                    col =>
                      `<th style="width: 56px; text-align: center;"><div>${escapeHtml(col.label)}</div><div style="font-size: 7px; font-weight: 600; color: #64748b;">${escapeHtml(col.subLabel)}</div></th>`
                  )
                  .join('')}
                <th style="width: 52px; text-align: center;">MÉDIA</th>
                ${includeStatus ? '<th style="width: 82px; text-align: center;">SITUAÇÃO</th>' : ''}
                ${includeObservations ? '<th style="width: 100px;">OBS.</th>' : ''}
              </tr>
            `;

        const totalColSpan =
          sheetMode === 'single'
            ? 4 + (includeStatus ? 1 : 0) + (includeObservations ? 1 : 0)
            : 4 + consolidatedCols.length + (includeStatus ? 1 : 0) + (includeObservations ? 1 : 0);

        const tbodyHtml =
          chunk.length === 0
            ? `
              <tr>
                <td colspan="${totalColSpan}" style="text-align: center; padding: 20px; color: #64748b;">
                  Nenhum aluno encontrado para os critérios selecionados.
                </td>
              </tr>
            `
            : chunk
                .map((student, idx) => {
                  const assessMap = gradeLookup.get(String(student.id));
                  if (sheetMode === 'single') {
                    const gradeRec = activeAssessment ? assessMap?.get(activeAssessment.id) : undefined;
                    const gradeVal = fillMode === 'filled' ? formatGradeValue(gradeRec?.value) : '';
                    const statusVal = fillMode === 'filled' ? resolveGradeStatus(gradeRec) : '';
                    const obsVal = fillMode === 'filled' ? gradeRec?.observations || '' : '';
                    return `
                      <tr>
                        <td style="text-align: center; color: #475569; font-weight: 600;">${startNum + idx + 1}</td>
                        <td style="text-align: center; font-family: monospace; font-weight: 700;">${escapeHtml(
                          formatRegistrationNumber(student.registration_number)
                        )}</td>
                        <td style="font-weight: 700; text-transform: uppercase;">${escapeHtml(
                          formatStudentDisplayName(student, true)
                        )}</td>
                        <td style="text-align: center; font-family: monospace; font-weight: 800; font-size: 11px;">${escapeHtml(gradeVal)}</td>
                        ${
                          includeStatus
                            ? `<td style="text-align: center;">${
                                fillMode === 'filled'
                                  ? `<span class="st-badge ${getPrintStatusClass(statusVal)}">${escapeHtml(statusVal.toUpperCase())}</span>`
                                  : ''
                              }</td>`
                            : ''
                        }
                        ${includeObservations ? `<td style="font-size: 9px;">${escapeHtml(obsVal)}</td>` : ''}
                      </tr>
                    `;
                  }
                  const cells = consolidatedCols
                    .map(c => {
                      const val =
                        fillMode === 'filled' && c.assessment
                          ? formatGradeValue(assessMap?.get(c.assessment.id)?.value)
                          : '';
                      return `<td style="text-align: center; font-family: monospace; font-weight: 700;">${escapeHtml(val)}</td>`;
                    })
                    .join('');
                  const avgNum = fillMode === 'filled' ? computeStudentAverageNum(student.id) : null;
                  const avgVal = fillMode === 'filled' && avgNum !== null ? formatGradeValue(avgNum) : '';
                  const statusVal = fillMode === 'filled' ? computeConsolidatedStatus(student.id) : '';
                  return `
                    <tr>
                      <td style="text-align: center; color: #475569; font-weight: 600;">${startNum + idx + 1}</td>
                      <td style="text-align: center; font-family: monospace; font-weight: 700;">${escapeHtml(
                        formatRegistrationNumber(student.registration_number)
                      )}</td>
                      <td style="font-weight: 700; text-transform: uppercase;">${escapeHtml(
                        formatStudentDisplayName(student, true)
                      )}</td>
                      ${cells}
                      <td style="text-align: center; font-family: monospace; font-weight: 800;">${escapeHtml(avgVal)}</td>
                      ${
                        includeStatus
                          ? `<td style="text-align: center;">${
                              fillMode === 'filled'
                                ? `<span class="st-badge ${getPrintStatusClass(statusVal)}">${escapeHtml(statusVal.toUpperCase())}</span>`
                                : ''
                            }</td>`
                          : ''
                      }
                      ${includeObservations ? '<td></td>' : ''}
                    </tr>
                  `;
                })
                .join('');

        const bottomBlockHtml =
          pageIdx === totalPages - 1
            ? `
              <div class="summary-strip">${escapeHtml(criteriaSummaryText)}</div>
              <div class="signatures">
                <div class="sig-col">
                  <div class="sig-line"></div>
                  <div class="sig-name">${escapeHtml(teacherName)}</div>
                  <div class="sig-role">Assinatura do(a) Professor(a) • Data: ____/____/________</div>
                </div>
                <div class="sig-col">
                  <div class="sig-line"></div>
                  <div class="sig-name">Secretaria / Coordenação Acadêmica</div>
                  <div class="sig-role">Recebimento, Conferência e Lançamento no Sistema</div>
                </div>
              </div>
            `
            : '';

        return `
          <div class="sheet">
            <div>
              <div class="inst-header">
                <div class="logo-box">
                  <img src="${logoSrc}" alt="Logo" />
                </div>
                <div>
                  <p class="diocese">${escapeHtml(dioceseLabel)}</p>
                  <h1 class="school">${escapeHtml(schoolName)}</h1>
                  <p class="sub">${escapeHtml(schoolSub)}</p>
                </div>
              </div>

              <div class="doc-title-wrap">
                <h2 class="doc-title">${escapeHtml(docTitle)}</h2>
              </div>

              <div class="context-line">
                <span>${escapeHtml(filterSummaryText)}</span>
                <span>EMISSÃO: ${escapeHtml(nowFormatted)}</span>
              </div>

              <div class="meta-box">
                <div><span class="meta-lbl">Unidade / Polo:</span> <strong>${escapeHtml(unitDisplay)}</strong></div>
                <div><span class="meta-lbl">Curso:</span> <strong>${escapeHtml(courseDisplay)}</strong></div>
                <div><span class="meta-lbl">Sala / Turno:</span> <strong>${escapeHtml(scheduleDisplay)}</strong></div>
                <div><span class="meta-lbl">Turma:</span> <strong>${escapeHtml(classDisplay)}</strong></div>
                <div><span class="meta-lbl">Disciplina:</span> <strong>${escapeHtml(subjectDisplay)}</strong></div>
                <div><span class="meta-lbl">Professor(a):</span> <strong>${escapeHtml(teacherName)}</strong></div>
                <div><span class="meta-lbl">Avaliação:</span> <strong>${escapeHtml(assessmentDisplay)}</strong></div>
                <div><span class="meta-lbl">Etapa:</span> <strong>${escapeHtml(periodDisplay)}</strong></div>
                <div><span class="meta-lbl">Data / Valor Máx.:</span> <strong>${escapeHtml(dateWeightDisplay)}</strong></div>
                ${
                  descriptionDisplay
                    ? `<div style="grid-column: 1 / -1; border-top: 1px dashed #cbd5e1; padding-top: 4px; margin-top: 1px;"><span class="meta-lbl">Conteúdo / Orientação:</span> <strong>${escapeHtml(descriptionDisplay)}</strong></div>`
                    : ''
                }
              </div>

              <table>
                <thead>${theadHtml}</thead>
                <tbody>${tbodyHtml}</tbody>
              </table>
            </div>

            <div>
              ${bottomBlockHtml}
              <div class="footer">
                <div>
                  <div>${escapeHtml(address)}</div>
                  <div>CEP: ${escapeHtml(cep)} - ${escapeHtml(cityUf)}</div>
                  <div>Telefone: ${escapeHtml(phone)} ${hasWa ? ' (WhatsApp)' : ''}</div>
                </div>
                <div style="text-align: right;">
                  <div style="text-decoration: underline;">ATENDIMENTO SECRETARIA:</div>
                  <div>${escapeHtml(secretary)}</div>
                  <div>${escapeHtml(email)} • Página ${pageIdx + 1} de ${totalPages}</div>
                </div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    const html = `
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>${escapeHtml(docTitle)} - ${escapeHtml(classDisplay)}</title>
          <style>
            @page { size: A4 ${isLandscape ? 'landscape' : 'portrait'}; margin: 0; }
            * { box-sizing: border-box; }
            body {
              margin: 0;
              padding: 0;
              font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
              color: #0f172a;
              background: #fff;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .sheet {
              width: ${isLandscape ? '297mm' : '210mm'};
              height: ${isLandscape ? '210mm' : '297mm'};
              padding: 11mm 14mm 10mm 14mm;
              display: flex;
              flex-direction: column;
              justify-content: space-between;
              page-break-after: always;
              break-after: page;
            }
            .sheet:last-child {
              page-break-after: auto;
              break-after: auto;
            }
            .inst-header {
              display: flex;
              align-items: center;
              gap: 14px;
              border-bottom: 2px solid #0f172a;
              padding-bottom: 7px;
              margin-bottom: 6px;
            }
            .logo-box { width: 62px; height: 62px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
            .logo-box img { max-width: 62px; max-height: 62px; object-fit: contain; }
            .diocese { font-size: 9px; font-weight: 800; letter-spacing: 1.8px; color: #475569; text-transform: uppercase; margin: 0 0 2px 0; }
            .school { font-size: 16px; font-weight: 900; color: #0f172a; text-transform: uppercase; margin: 0 0 2px 0; }
            .sub { font-size: 10px; font-weight: 700; color: #475569; text-transform: uppercase; margin: 0; }
            .doc-title-wrap { text-align: center; margin: 6px 0 5px 0; }
            .doc-title { display: inline-block; font-size: 12.5px; font-weight: 900; letter-spacing: 1.4px; text-transform: uppercase; border-bottom: 2px solid #0f172a; padding-bottom: 2px; margin: 0; }
            .context-line { display: flex; justify-content: space-between; font-size: 7.8px; font-weight: 700; color: #475569; text-transform: uppercase; margin-bottom: 5px; }
            .meta-box {
              display: grid;
              grid-template-columns: repeat(3, minmax(0, 1fr));
              gap: 5px 12px;
              background: #f8fafc;
              border: 1px solid #cbd5e1;
              padding: 6px 10px;
              margin-bottom: 8px;
              font-size: 9px;
              text-transform: uppercase;
            }
            .meta-lbl { color: #64748b; font-weight: 700; }
            table { width: 100%; border-collapse: collapse; }
            th {
              background: #f1f5f9;
              border: 1px solid #94a3b8;
              padding: 5px 5px;
              font-size: 8.2px;
              font-weight: 800;
              text-transform: uppercase;
              color: #0f172a;
              text-align: left;
            }
            td {
              border: 1px solid #94a3b8;
              padding: 4.5px 6px;
              font-size: 9.2px;
              color: #0f172a;
              height: 25px;
            }
            tbody tr:nth-child(even) td { background: #f8fafc; }
            .st-badge {
              display: inline-block;
              padding: 1.5px 5px;
              font-size: 7.5px;
              font-weight: 800;
              border: 1px solid transparent;
            }
            .st-apr { background: #ecfdf5; color: #065f46; border-color: #a7f3d0; }
            .st-rec { background: #fffbeb; color: #92400e; border-color: #fde68a; }
            .st-rep { background: #fff1f2; color: #9f1239; border-color: #fecdd3; }
            .st-pen { background: #f1f5f9; color: #475569; border-color: #cbd5e1; }
            .summary-strip {
              background: #f8fafc;
              border: 1px solid #cbd5e1;
              padding: 4px 8px;
              font-size: 8px;
              font-weight: 800;
              text-transform: uppercase;
              color: #334155;
              text-align: center;
              margin-top: 8px;
            }
            .signatures {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 44px;
              margin-top: 18px;
              margin-bottom: 8px;
            }
            .sig-col { text-align: center; }
            .sig-line { border-top: 1px solid #0f172a; margin-bottom: 4px; }
            .sig-name { font-size: 9px; font-weight: 800; text-transform: uppercase; }
            .sig-role { font-size: 8px; color: #475569; }
            .footer {
              border-top: 2px solid #0f172a;
              padding-top: 5px;
              display: flex;
              justify-content: space-between;
              font-size: 7.8px;
              font-weight: 700;
              color: #0f172a;
              line-height: 1.35;
            }
          </style>
        </head>
        <body>${pagesHtml}</body>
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
          handleDownloadPDF();
        } finally {
          setTimeout(() => {
            if (document.body.contains(iframe)) {
              document.body.removeChild(iframe);
            }
          }, 2500);
        }
      }, 300);
    } else {
      await handleDownloadPDF();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 no-print">
      <div className="bg-white w-full max-w-6xl h-[92vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-900 leading-tight">
              Documento de Lançamento e Relatório de Notas
            </h2>
            <p className="text-xs text-slate-500">
              Pauta estruturada para preenchimento escrito por professores sem acesso ao sistema e impressão idêntica após lançamento.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPDF}
              disabled={isExportingPdf || !selectedClassId}
              title="Baixar documento formatado em PDF"
              className={cn(SYS_BTN.doc, 'px-3.5 py-2 text-xs font-semibold gap-1.5 inline-flex items-center')}
            >
              <FileDown size={15} />
              {isExportingPdf ? 'Gerando PDF...' : 'Baixar PDF'}
            </button>

            <button
              type="button"
              onClick={handlePrintSheet}
              disabled={!selectedClassId}
              title="Enviar impresso para impressora"
              className={cn(SYS_BTN.printPrimary, 'px-4 py-2 text-xs font-semibold gap-1.5 inline-flex items-center')}
            >
              <Printer size={15} />
              Imprimir
            </button>

            <button
              type="button"
              onClick={onClose}
              title="Fechar visualização do impresso"
              className={cn(SYS_BTN.cancel, 'p-2')}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Interactive Configuration Bar */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-3 shrink-0">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            {/* Turma */}
            <div className="md:col-span-3 space-y-1">
              <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                Turma
              </label>
              <select
                value={selectedClassId}
                onChange={e => {
                  setSelectedClassId(e.target.value);
                  setSelectedSubjectId('');
                  setSelectedAssessmentId('');
                }}
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
              >
                <option value="">Selecione a turma...</option>
                {classes.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Disciplina */}
            <div className="md:col-span-4 space-y-1">
              <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                Disciplina
              </label>
              <select
                value={selectedSubjectId}
                disabled={!selectedClassId}
                onChange={e => {
                  setSelectedSubjectId(e.target.value);
                  setSelectedAssessmentId('');
                }}
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500 disabled:opacity-60"
              >
                <option value="">Selecione a disciplina...</option>
                {availableSubjects.map(s => (
                  <option key={s.id} value={s.id}>
                    {formatSubjectDisplayName(s, selectedClass || undefined)}
                  </option>
                ))}
              </select>
            </div>

            {/* Avaliação */}
            <div className="md:col-span-5 space-y-1">
              <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                {sheetMode === 'single' ? 'Avaliação Referência' : 'Avaliações na Pauta'}
              </label>
              {sheetMode === 'single' ? (
                <select
                  value={selectedAssessmentId}
                  disabled={classSubjectAssessments.length === 0}
                  onChange={e => setSelectedAssessmentId(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500 disabled:opacity-70"
                >
                  {classSubjectAssessments.length === 0 ? (
                    <option value="">Pauta Avulsa (campos livres p/ preencher à mão)</option>
                  ) : (
                    classSubjectAssessments.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.period} — {a.title} ({formatDateBR(a.date)})
                      </option>
                    ))
                  )}
                </select>
              ) : (
                <div className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 truncate">
                  {classSubjectAssessments.length > 0
                    ? `${classSubjectAssessments.length} avaliação(ões): ${classSubjectAssessments.map(a => a.period).join(', ')}`
                    : 'Pauta padrão em branco (4 colunas para avaliações)'}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              {/* Modelo de Impresso */}
              <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setSheetMode('single')}
                  className={cn(
                    'px-3 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer',
                    sheetMode === 'single'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  <ClipboardList size={13} />
                  Avaliação Única
                </button>
                <button
                  type="button"
                  onClick={() => setSheetMode('consolidated')}
                  className={cn(
                    'px-3 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer',
                    sheetMode === 'consolidated'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  <FileSpreadsheet size={13} />
                  Pauta da Disciplina
                </button>
              </div>

              {/* Preenchimento */}
              <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setFillMode('blank')}
                  className={cn(
                    'px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer',
                    fillMode === 'blank'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Em Branco (Lançamento Escrito)
                </button>
                <button
                  type="button"
                  onClick={() => setFillMode('filled')}
                  className={cn(
                    'px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer',
                    fillMode === 'filled'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Com Notas Lançadas
                </button>
              </div>

              {/* Colunas opcionais */}
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeStatus}
                    onChange={e => setIncludeStatus(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Situação</span>
                </label>

                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeObservations}
                    onChange={e => setIncludeObservations(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Observações</span>
                </label>
              </div>
            </div>

            <div className="text-xs font-semibold text-slate-500 tabular-nums">
              {sheetStudents.length} {sheetStudents.length === 1 ? 'aluno listado' : 'alunos listados'}
              <span className="mx-1.5 text-slate-300">·</span>
              {studentPages.length} {studentPages.length === 1 ? 'página' : 'páginas'}
            </div>
          </div>

          {feedbackMsg && (
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
              <CheckSquare size={14} />
              <span>{feedbackMsg}</span>
            </div>
          )}
        </div>

        {/* Visual A4 Preview Area */}
        <div className="flex-1 overflow-y-auto bg-slate-200/80 p-4 sm:p-6 flex flex-col items-center gap-6">
          {studentPages.map((chunk, pageIdx) => (
            <StandardReportSheet
              key={`preview-sheet-p${pageIdx}`}
              inst={institution}
              title={docTitle}
              filterText={filterSummaryText}
              pageNumber={pageIdx + 1}
              totalPages={studentPages.length}
              className="shrink-0"
            >
              {/* Complete Metadata Context Box (identical layout for blank & filled) */}
              <div className="grid grid-cols-3 gap-x-4 gap-y-1 bg-slate-50 border border-slate-300 px-3 py-1.5 mb-2 text-[7.2pt] uppercase shrink-0">
                <div className="truncate">
                  <span className="text-slate-500 font-bold mr-1">Unidade / Polo:</span>
                  <span className="font-extrabold text-slate-950">{unitDisplay}</span>
                </div>
                <div className="truncate">
                  <span className="text-slate-500 font-bold mr-1">Curso:</span>
                  <span className="font-extrabold text-slate-950">{courseDisplay}</span>
                </div>
                <div className="truncate">
                  <span className="text-slate-500 font-bold mr-1">Sala / Turno:</span>
                  <span className="font-extrabold text-slate-950">{scheduleDisplay}</span>
                </div>

                <div className="truncate">
                  <span className="text-slate-500 font-bold mr-1">Turma:</span>
                  <span className="font-extrabold text-slate-950">{classDisplay}</span>
                </div>
                <div className="truncate">
                  <span className="text-slate-500 font-bold mr-1">Disciplina:</span>
                  <span className="font-extrabold text-slate-950">{subjectDisplay}</span>
                </div>
                <div className="truncate">
                  <span className="text-slate-500 font-bold mr-1">Professor(a):</span>
                  <span className="font-extrabold text-slate-950">{teacherName}</span>
                </div>

                <div className="truncate">
                  <span className="text-slate-500 font-bold mr-1">Avaliação:</span>
                  <span className="font-extrabold text-slate-950">{assessmentDisplay}</span>
                </div>
                <div className="truncate">
                  <span className="text-slate-500 font-bold mr-1">Etapa:</span>
                  <span className="font-extrabold text-slate-950">{periodDisplay}</span>
                </div>
                <div className="truncate tabular-nums">
                  <span className="text-slate-500 font-bold mr-1">Data / Valor Máx.:</span>
                  <span className="font-extrabold text-slate-950">{dateWeightDisplay}</span>
                </div>

                {descriptionDisplay && (
                  <div className="col-span-3 border-t border-dashed border-slate-300 pt-1 mt-0.5 truncate">
                    <span className="text-slate-500 font-bold mr-1">Conteúdo / Orientação:</span>
                    <span className="font-bold text-slate-800">{descriptionDisplay}</span>
                  </div>
                )}
              </div>

              {/* Grades / Recording Table */}
              <div className="flex-1 min-h-0 overflow-hidden">
                <table className="w-full border-collapse text-[7.8pt]">
                  <thead>
                    <tr className="bg-slate-100 text-slate-900">
                      <th className="border border-slate-400 py-1 px-1.5 text-center font-extrabold w-8">
                        Nº
                      </th>
                      <th className="border border-slate-400 py-1 px-2 text-center font-extrabold w-24">
                        RA / MATRÍCULA
                      </th>
                      <th className="border border-slate-400 py-1 px-2 text-left font-extrabold">
                        NOME COMPLETO DO(A) ALUNO(A)
                      </th>
                      {sheetMode === 'single' ? (
                        <>
                          <th className="border border-slate-400 py-1 px-2 text-center font-extrabold w-16">
                            NOTA
                          </th>
                          {includeStatus && (
                            <th className="border border-slate-400 py-1 px-1.5 text-center font-extrabold w-24">
                              SITUAÇÃO
                            </th>
                          )}
                          {includeObservations && (
                            <th className="border border-slate-400 py-1 px-2 text-left font-extrabold w-36">
                              OBSERVAÇÕES
                            </th>
                          )}
                        </>
                      ) : (
                        <>
                          {consolidatedCols.map(col => (
                            <th
                              key={col.id}
                              className="border border-slate-400 py-1 px-1 text-center font-extrabold w-14"
                            >
                              <div className="leading-tight">{col.label}</div>
                              <div className="text-[5.5pt] font-semibold text-slate-500 tabular-nums">
                                {col.subLabel}
                              </div>
                            </th>
                          ))}
                          <th className="border border-slate-400 py-1 px-1.5 text-center font-extrabold w-13">
                            MÉDIA
                          </th>
                          {includeStatus && (
                            <th className="border border-slate-400 py-1 px-1.5 text-center font-extrabold w-22">
                              SITUAÇÃO
                            </th>
                          )}
                          {includeObservations && (
                            <th className="border border-slate-400 py-1 px-2 text-left font-extrabold w-24">
                              OBS.
                            </th>
                          )}
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {chunk.length === 0 ? (
                      <tr>
                        <td
                          colSpan={
                            sheetMode === 'single'
                              ? 4 + (includeStatus ? 1 : 0) + (includeObservations ? 1 : 0)
                              : 4 +
                                consolidatedCols.length +
                                (includeStatus ? 1 : 0) +
                                (includeObservations ? 1 : 0)
                          }
                          className="border border-slate-300 py-8 text-center text-slate-500 font-medium"
                        >
                          Nenhum aluno matriculado encontrado para esta turma.
                        </td>
                      </tr>
                    ) : (
                      chunk.map((student, idx) => {
                        const rowNumber = pageIdx * ROWS_PER_PAGE + idx + 1;
                        const assessMap = gradeLookup.get(String(student.id));
                        return (
                          <tr key={student.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                            <td className="border border-slate-300 py-1 px-1.5 text-center text-slate-600 font-semibold tabular-nums h-[23px]">
                              {rowNumber}
                            </td>
                            <td className="border border-slate-300 py-1 px-2 text-center font-mono font-bold text-slate-800 text-[7.2pt] tabular-nums">
                              {formatRegistrationNumber(student.registration_number)}
                            </td>
                            <td className="border border-slate-300 py-1 px-2 font-bold text-slate-900 uppercase truncate max-w-[210px]">
                              {formatStudentDisplayName(student, true)}
                            </td>
                            {sheetMode === 'single' ? (
                              <>
                                <td className="border border-slate-300 py-1 px-2 text-center font-mono font-extrabold text-[8.2pt] text-slate-950 tabular-nums">
                                  {fillMode === 'filled'
                                    ? formatGradeValue(activeAssessment ? assessMap?.get(activeAssessment.id)?.value : '')
                                    : ''}
                                </td>
                                {includeStatus && (
                                  <td className="border border-slate-300 py-0.5 px-1 text-center">
                                    {fillMode === 'filled' && (() => {
                                      const rec = activeAssessment ? assessMap?.get(activeAssessment.id) : undefined;
                                      const st = resolveGradeStatus(rec);
                                      return (
                                        <span
                                          className={cn(
                                            'inline-block px-1.5 py-0.5 text-[6.5pt] font-extrabold uppercase border',
                                            getStatusBadgeStyle(st)
                                          )}
                                        >
                                          {st}
                                        </span>
                                      );
                                    })()}
                                  </td>
                                )}
                                {includeObservations && (
                                  <td className="border border-slate-300 py-1 px-2 text-[7pt] text-slate-600 truncate max-w-[140px]">
                                    {fillMode === 'filled'
                                      ? activeAssessment
                                        ? assessMap?.get(activeAssessment.id)?.observations || ''
                                        : ''
                                      : ''}
                                  </td>
                                )}
                              </>
                            ) : (
                              <>
                                {consolidatedCols.map(c => (
                                  <td
                                    key={c.id}
                                    className="border border-slate-300 py-1 px-1 text-center font-mono font-bold text-slate-950 tabular-nums"
                                  >
                                    {fillMode === 'filled' && c.assessment
                                      ? formatGradeValue(assessMap?.get(c.assessment.id)?.value)
                                      : ''}
                                  </td>
                                ))}
                                <td className="border border-slate-300 py-1 px-1.5 text-center font-mono font-extrabold text-slate-950 tabular-nums">
                                  {fillMode === 'filled'
                                    ? formatGradeValue(computeStudentAverageNum(student.id))
                                    : ''}
                                </td>
                                {includeStatus && (
                                  <td className="border border-slate-300 py-0.5 px-1 text-center">
                                    {fillMode === 'filled' && (() => {
                                      const st = computeConsolidatedStatus(student.id);
                                      return (
                                        <span
                                          className={cn(
                                            'inline-block px-1.5 py-0.5 text-[6.2pt] font-extrabold uppercase border',
                                            getStatusBadgeStyle(st)
                                          )}
                                        >
                                          {st}
                                        </span>
                                      );
                                    })()}
                                  </td>
                                )}
                                {includeObservations && (
                                  <td className="border border-slate-300 py-1 px-2 text-[7pt] text-slate-600" />
                                )}
                              </>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Summary strip + Signatures on final page */}
              {pageIdx === studentPages.length - 1 && (
                <div className="shrink-0 space-y-2 mt-2">
                  <div className="bg-slate-50 border border-slate-300 px-2.5 py-1 text-center text-[6.8pt] font-extrabold text-slate-700 uppercase tracking-wide">
                    {criteriaSummaryText}
                  </div>
                  <div className="grid grid-cols-2 gap-10 pt-1 text-center">
                    <div>
                      <div className="border-t border-slate-700 mt-5 pt-1">
                        <p className="text-[7.5pt] font-extrabold uppercase text-slate-950 truncate">{teacherName}</p>
                        <p className="text-[6.5pt] text-slate-500">
                          Assinatura do(a) Professor(a) • Data: ____/____/________
                        </p>
                      </div>
                    </div>
                    <div>
                      <div className="border-t border-slate-700 mt-5 pt-1">
                        <p className="text-[7.5pt] font-extrabold uppercase text-slate-950">
                          Secretaria / Coordenação Acadêmica
                        </p>
                        <p className="text-[6.5pt] text-slate-500">Recebimento, Conferência e Lançamento no Sistema</p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </StandardReportSheet>
          ))}
        </div>
      </div>
    </div>
  );
};
