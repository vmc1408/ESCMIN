import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  Plus,
  Printer,
  Trash2,
  User,
  Loader2,
  AlertCircle,
  X
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { cn, formatDateForDisplay, parseDateToDB, parseSafeDateOrNull, getTodayLocalYYYYMMDD, DATE_INPUT_MIN, DATE_INPUT_MAX, isValidDateString, sanitizeDateInput, filterStudentsForClass, isStudentActive, formatRegistrationNumber, normalizeClass, normalizeSubject, getClassSubjects, matchesSearchText, mergeClassStudentsWithHistory, formatStudentDisplayName } from '../lib/utils';
import { getClassSchoolDays, calculateAttendanceMetrics, resolveAcademicSettingsForUnit } from '../lib/academicUtils';
import { SYS_BTN } from '../lib/buttonStyles';
import { PageHeader } from '../components/PageHeader';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CertificateSheet, getCertificateTypeLabel, isDiplomaCertificateType } from '../components/CertificateSheet';
import { fetchAll, saveData, deleteData, fetchQuery } from '../lib/database';
import { useAuth } from '../contexts/AuthContext';
import { useUnits } from '../contexts/UnitContext';
import { isItemInUnit, getItemUnitId } from '../lib/unitService';
import { UnitConflictBanner } from '../components/UnitConflictBanner';
import { financialService } from '../services/financialService';
import { motion, AnimatePresence } from 'motion/react';

interface Certificate {
  id: string;
  student_id: string;
  student_name?: string;
  type: 'conclusão' | 'participação' | 'honra' | 'diploma';
  issuance_date: string;
  course: string;
  verification_code: string;
  user_id: string;
}

interface Student {
  id: string;
  name: string;
  registration_number: string;
  class_id?: string;
  status?: string;
  email?: string;
  address_city?: string;
  address_state?: string;
  start_date?: string;
}

interface Class {
  id: string;
  name: string;
  subject_ids?: any;
  observations?: string;
  is_special?: boolean;
  year?: string;
  semester?: string;
  status?: string;
}

interface Subject {
  id: string;
  name: string;
}

interface Grade {
  id: string;
  student_id: string;
  class_id: string;
  subject_id: string;
  period: string;
  value: any;
}

interface Assessment {
  id: string;
  class_id: string;
  subject_id: string;
  title: string;
  weight?: number;
}

interface Attendance {
  id: string;
  student_id: string;
  class_id: string;
  status: 'P' | 'F' | 'J';
  date: string;
}


export function Documents() {
  const { userAuth, isAdmin, isDirector, canDelete } = useAuth();
  const { selectedUnitId, selectedUnit, activeUnits, getUnitName } = useUnits();
  
  // Tabs & Filters
  const [activeTab, setActiveTab] = useState<'issue' | 'list' | 'student_file'>('issue');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedFichaStudentId, setSelectedFichaStudentId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Database States
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [dbGrades, setDbGrades] = useState<Grade[]>([]);
  const [attendanceData, setAttendanceData] = useState<Attendance[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);
  const [institution, setInstitution] = useState<any>(null);
  
  const [academicParams, setAcademicParams] = useState<any>({
    approval_grade: 7.0,
    recovery_grade: 5.0,
    absence_limit_percentage: 25
  });
  const [academicSettingsList, setAcademicSettingsList] = useState<any[]>([]);

  const [loading, setLoading] = useState(true);

  // Scoped Classes to active unit
  const scopedClasses = React.useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return classes;
    return classes.filter(c => isItemInUnit(getItemUnitId(c), selectedUnitId, activeUnits));
  }, [classes, selectedUnitId, activeUnits]);

  // Scoped Students to active unit
  const scopedStudents = React.useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return students;
    return students.filter(s => {
      const studentClass = classes.find(c => c.id === s.class_id);
      const studentUnit = getItemUnitId(s) || (studentClass ? getItemUnitId(studentClass) : 'matriz');
      return isItemInUnit(studentUnit, selectedUnitId, activeUnits);
    });
  }, [students, classes, selectedUnitId, activeUnits]);

  // Scoped Certificates to active unit
  const scopedCertificates = React.useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return certificates;
    return certificates.filter(c => {
      const student = students.find(s => s.id === c.student_id);
      const studentClass = student ? classes.find(cls => cls.id === student.class_id) : undefined;
      const certUnit = (c as any).unit_id || (student ? getItemUnitId(student) : undefined) || (studentClass ? getItemUnitId(studentClass) : 'matriz');
      return isItemInUnit(certUnit, selectedUnitId, activeUnits);
    });
  }, [certificates, students, classes, selectedUnitId, activeUnits]);

  // Auto clear selected class or student if not in active unit
  useEffect(() => {
    if (selectedClassId && scopedClasses.length > 0) {
      const exists = scopedClasses.some(c => c.id === selectedClassId);
      if (!exists) {
        setSelectedClassId('');
      }
    }
  }, [selectedClassId, scopedClasses]);

  useEffect(() => {
    if (selectedFichaStudentId && students.length > 0 && !scopedStudents.some(s => s.id === selectedFichaStudentId)) {
      setSelectedFichaStudentId('');
    }
  }, [selectedFichaStudentId, students.length, scopedStudents]);
  
  // Modals / Issue Action State
  const [isIssuing, setIsIssuing] = useState(false);
  const [viewingCertificate, setViewingCertificate] = useState<Certificate | null>(null);
  const [issuingStudentData, setIssuingStudentData] = useState<any | null>(null);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<{ id: string; name: string } | null>(null);
  const [notification, setNotification] = useState<{ type: 'success' | 'error', message: string } | null>(null);
  
  const [formData, setFormData] = useState({
    student_id: '',
    type: 'conclusão' as Certificate['type'],
    issuance_date: getTodayLocalYYYYMMDD(),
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

  const fetchData = React.useCallback(async () => {
    try {
      setLoading(true);
      const [certs, studs, clss, subs, assms, grds, atts, calEvts, instSettings, academicParamsData, enrolls, acadSettings] = await Promise.all([
        fetchAll('certificates', '*', 'created_at', true),
        fetchAll('students', '*', 'name'),
        fetchAll('classes', '*', 'name'),
        fetchAll('subjects'),
        fetchAll('assessments'),
        fetchAll('grades'),
        fetchAll('attendances'),
        fetchQuery('calendar_events', [{ field: 'type', operator: '==', value: 'class_day' }]),
        financialService.getInstitutionSettings(),
        fetchAll('academic_parameters', '*', ''),
        fetchAll('enrollments').catch(() => []),
        fetchAll('academic_settings', '*', '').catch(() => [])
      ]);
      
      setStudents(studs || []);
      setEnrollments(enrolls || []);
      setAcademicSettingsList(acadSettings || []);
      const enrichedCerts = (certs || []).map((cert: any) => {
        const student = (studs || []).find((s: any) => s.id === cert.student_id);
        return {
          ...cert,
          student_name: student?.name || cert.student_name || 'Estudante Sem Nome'
        };
      });
      setCertificates(enrichedCerts);
      const normalizedSubjects = (subs || []).map((s: any) => normalizeSubject(s));
      const normalizedClasses = (clss || []).map((cls: Class) => normalizeClass(cls, normalizedSubjects));
      
      const sortedClasses = [...normalizedClasses].sort((a: any, b: any) => {
        const activeA = !a.status || a.status === 'Ativo';
        const activeB = !b.status || b.status === 'Ativo';
        if (activeA !== activeB) return activeA ? -1 : 1;
        return (a.name || '').localeCompare(b.name || '', 'pt-BR');
      });

      setClasses(sortedClasses);
      setSubjects(normalizedSubjects);
      setAssessments(assms || []);
      setDbGrades(grds || []);
      setAttendanceData(atts || []);
      setCalendarEvents(calEvts || []);
      
      if (academicParamsData && academicParamsData.length > 0) {
        setAcademicParams(academicParamsData[0]);
      } else if (instSettings) {
        setAcademicParams({
          approval_grade: instSettings.approval_grade || 7.0,
          absence_limit_percentage: instSettings.absence_limit_percentage || 25,
          recovery_grade: 5.0,
          failure_grade: 4.9
        });
      }
      if (instSettings) {
        setInstitution(instSettings);
      }
    } catch (error) {
      console.error('Error fetching documents data:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(
      () => setNotification(null),
      notification.type === 'error' ? 5000 : 4000
    );
    return () => clearTimeout(timer);
  }, [notification]);

  // Handle trigger notification
  const showToast = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
  };

  // Run dynamic results per class
  const classObj = classes.find(c => c.id === selectedClassId);
  const classSchoolDays = React.useMemo(() => {
    if (!classObj) return [];
    const unitId = getItemUnitId(classObj);
    const { settings } = resolveAcademicSettingsForUnit(unitId, academicSettingsList);
    const classAtts = attendanceData.filter(a => a.class_id === classObj.id);
    return getClassSchoolDays(classObj, calendarEvents, settings, classAtts);
  }, [classObj, calendarEvents, academicSettingsList, attendanceData]);

  const totalClassDays = React.useMemo(() => {
    if (classSchoolDays.length > 0) return classSchoolDays.length;
    if (selectedClassId) {
      const markedDates = new Set(
        attendanceData.filter(a => a.class_id === selectedClassId && a.date).map(a => a.date)
      );
      if (markedDates.size > 0) return markedDates.size;
    }
    return 33;
  }, [classSchoolDays, selectedClassId, attendanceData]);

  const computeWeightedSubGrade = (studentId: string, clsId: string, subId: string): number | null => {
    const subAssessments = assessments.filter(a => a.class_id === clsId && a.subject_id === subId);
    if (subAssessments.length === 0) return null;
    const studGrades = dbGrades.filter(
      g => g.student_id === studentId && g.class_id === clsId && g.subject_id === subId && g.value !== null && g.value !== undefined && g.value !== ''
    );
    let weightedSum = 0;
    let totalWeight = 0;
    let hasAny = false;
    for (const a of subAssessments) {
      const weight = Number(a.weight) > 0 ? Number(a.weight) : 1;
      totalWeight += weight;
      const rec = studGrades.find(g => g.period === a.id) || studGrades.find(g => g.period === a.title);
      if (rec) {
        const val = typeof rec.value === 'string' ? parseFloat(rec.value.replace(',', '.')) : Number(rec.value);
        if (!isNaN(val)) {
          weightedSum += val * weight;
          hasAny = true;
        }
      }
    }
    return hasAny && totalWeight > 0 ? weightedSum / totalWeight : null;
  };

  const calculatedClassStudents = React.useMemo(() => {
    if (!selectedClassId) return [];

    const classSubjects = getClassSubjects(classObj, subjects, assessments, dbGrades, attendanceData);

    const historyIds = new Set<string>();
    attendanceData.forEach(a => {
      if (a.class_id === selectedClassId && a.student_id && a.status) historyIds.add(String(a.student_id));
    });
    dbGrades.forEach(g => {
      if (g.class_id === selectedClassId && g.student_id && g.value !== null && g.value !== undefined && g.value !== '') {
        historyIds.add(String(g.student_id));
      }
    });
    certificates.forEach(cert => {
      if (cert.student_id && (!classObj?.name || (cert.course || '').includes(classObj.name))) {
        historyIds.add(String(cert.student_id));
      }
    });

    const enrolledStudents = classObj && classObj.status && classObj.status !== 'Ativo'
      ? filterStudentsForClass(scopedStudents, selectedClassId, enrollments, false)
      : mergeClassStudentsWithHistory(scopedStudents, selectedClassId, enrollments, historyIds);

    return enrolledStudents
      .map(student => {
        // Attendance
        const studentAbsences = attendanceData.filter(a => a.student_id === student.id && a.class_id === selectedClassId && a.status === 'F').length;
        const studentPresences = attendanceData.filter(a => a.student_id === student.id && a.class_id === selectedClassId && a.status === 'P').length;
        const attMetrics = calculateAttendanceMetrics({
          presences: studentPresences,
          absences: studentAbsences,
          subjectTotalClassDays: totalClassDays,
          absenceLimitPercentage: academicParams.absence_limit_percentage || 25
        });
        const presencePercentage = Math.round(attMetrics.presencePercentage);
        const isAttendanceApproved = attMetrics.isAttendanceApproved;

        // Grades
        let sumGrades = 0;
        let countGrades = 0;

        const subjectGradesArray = classSubjects.map(sub => {
          const finalGradeRecord = dbGrades.find(g => 
            g.student_id === student.id && 
            g.class_id === selectedClassId && 
            g.subject_id === sub.id && 
            g.period === 'Resultado Final'
          );

          let gradeValue: number | null = null;
          if (finalGradeRecord && finalGradeRecord.value !== null && finalGradeRecord.value !== undefined && finalGradeRecord.value !== '') {
            gradeValue = typeof finalGradeRecord.value === 'string' 
              ? parseFloat(finalGradeRecord.value.replace(',', '.')) 
              : finalGradeRecord.value;
          } else {
            gradeValue = computeWeightedSubGrade(student.id, selectedClassId, sub.id);
          }

          if (gradeValue !== null) {
            sumGrades += gradeValue;
            countGrades++;
          }

          return {
            subjectId: sub.id,
            grade: gradeValue
          };
        });

        const minApp = academicParams.approval_grade || 7.0;
        const minRec = academicParams.recovery_grade !== undefined && academicParams.recovery_grade !== null
          ? academicParams.recovery_grade
          : 5.0;
        let finalStatus: 'Aprovado' | 'Recuperação' | 'Reprovado' | 'Pendente' = 'Aprovado';
        const hasMissingGrades = subjectGradesArray.some(sg => sg.grade === null);
        const hasDirectFailSubject = subjectGradesArray.some(sg => sg.grade !== null && sg.grade < minRec);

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

        const averageGrade = countGrades > 0 ? (sumGrades / countGrades) : 0;
        const isEligible = finalStatus === 'Aprovado';

        // Check already issued certificates
        const issuedCerts = certificates.filter(cert => 
          cert.student_id === student.id && 
          cert.course.toLowerCase().trim() === (classObj?.name || '').toLowerCase().trim()
        );

        return {
          student,
          absences: studentAbsences,
          presencePercentage,
          averageGrade,
          finalStatus,
          isEligible,
          issuedCerts
        };
      });
  }, [selectedClassId, classObj, classes, scopedStudents, enrollments, totalClassDays, attendanceData, dbGrades, assessments, academicParams, certificates, subjects]);

  const fichaStudent = scopedStudents.find(s => s.id === selectedFichaStudentId);

  const studentFichaData = React.useMemo(() => {
    if (!fichaStudent) return null;
    
    const classId = fichaStudent.class_id;
    if (!classId) {
      return { 
        fichaStudent, 
        cls: null, 
        totalDays: 0, 
        absences: 0, 
        presences: 0, 
        presencePercentage: 100, 
        subjectRecords: [], 
        studentDocs: certificates.filter(c => c.student_id === fichaStudent.id) 
      };
    }

    const cls = classes.find(c => c.id === classId);
    
    let sIds: string[] = [];
    if (cls) {
      if (Array.isArray(cls.subject_ids)) {
        sIds = [...cls.subject_ids];
      } else if (typeof cls.subject_ids === 'string') {
        try {
          const parsed = JSON.parse(cls.subject_ids);
          sIds = Array.isArray(parsed) ? parsed : [parsed];
        } catch (e) {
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

        if (Array.isArray(cls.subject_ids)) {
          const idx = cls.subject_ids.indexOf(sub.id);
          if (idx !== -1) {
            const sem = ((sub as any).semester || '').toString().toLowerCase();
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

      const name = (sub.name || '').toUpperCase();
      const sem = ((sub as any).semester || '').toString().toUpperCase();
      if (sem === '1' || sem.includes('1') || name.includes('1º SEM') || name.includes('1° SEM') || name.includes('1 SEM') || name.includes('1º SEMESTRE')) {
        return { semester: '1º Semestre', slot: 100, slotLabel: '1º Semestre' };
      }
      if (sem === '2' || sem.includes('2') || name.includes('2º SEM') || name.includes('2° SEM') || name.includes('2 SEM') || name.includes('2º SEMESTRE')) {
        return { semester: '2º Semestre', slot: 200, slotLabel: '2º Semestre' };
      }
      return { semester: '1º Semestre', slot: 300, slotLabel: '1º Semestre' };
    };

    const studentAbsences = attendanceData.filter(a => a.student_id === fichaStudent.id && a.class_id === classId && a.status === 'F').length;
    const studentPresences = attendanceData.filter(a => a.student_id === fichaStudent.id && a.class_id === classId && a.status === 'P').length;
    
    const fichaUnitId = cls ? getItemUnitId(cls) : 'matriz';
    const { settings: fichaSettings } = resolveAcademicSettingsForUnit(fichaUnitId, academicSettingsList);
    const fichaSchoolDays = cls
      ? getClassSchoolDays(cls, calendarEvents, fichaSettings, attendanceData.filter(a => a.class_id === classId))
      : [];
    const markedFichaDates = new Set(attendanceData.filter(a => a.class_id === classId && a.date).map(a => a.date));
    const totalDays = fichaSchoolDays.length > 0 ? fichaSchoolDays.length : (markedFichaDates.size > 0 ? markedFichaDates.size : 33);
    const fichaAttMetrics = calculateAttendanceMetrics({
      presences: studentPresences,
      absences: studentAbsences,
      subjectTotalClassDays: totalDays,
      absenceLimitPercentage: academicParams.absence_limit_percentage || 25
    });
    const presencePercentage = Math.round(fichaAttMetrics.presencePercentage);

    // Calculate grades per subject
    const subjectRecords = classSubjects.map(sub => {
      const info = getSubjectClassInfo(sub);
      const semGroup = info.semester;
      const finalGradeRecord = dbGrades.find(g => 
        g.student_id === fichaStudent.id && 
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
        gradeValue = computeWeightedSubGrade(fichaStudent.id, classId, sub.id);
      }

      return {
        subject: sub,
        semester: semGroup,
        slot: info.slot,
        grade: gradeValue
      };
    });

    subjectRecords.sort((a, b) => {
      if (a.slot !== b.slot) return a.slot - b.slot;
      return (a.subject.name || '').localeCompare(b.subject.name || '', 'pt-BR');
    });

    const studentDocs = certificates.filter(c => c.student_id === fichaStudent.id);

    return {
      fichaStudent,
      cls,
      totalDays,
      absences: studentAbsences,
      presences: studentPresences,
      presencePercentage,
      subjectRecords,
      studentDocs
    };
  }, [fichaStudent, classes, subjects, dbGrades, assessments, attendanceData, totalClassDays, certificates]);

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userAuth) return;

    const student = scopedStudents.find(s => s.id === formData.student_id);
    if (!student) {
      showToast('error', 'Estudante não encontrado ou pertence a outro polo/unidade.');
      return;
    }

    if (!formData.issuance_date || !isValidDateString(formData.issuance_date)) {
      showToast('error', 'Data de emissão inválida. Informe uma data real com ano entre 1900 e 2100.');
      return;
    }

    // 1. Get student status and check if approved
    const foundCs = calculatedClassStudents.find(c => c.student.id === student.id);
    let finalStatus = foundCs ? foundCs.finalStatus : 'Aprovado';

    // fallback computation in case student is not in the active class list
    if (!foundCs && student.class_id) {
      const studentAbsences = attendanceData.filter(a => a.student_id === student.id && a.class_id === student.class_id && a.status === 'F').length;
      const studentPresences = attendanceData.filter(a => a.student_id === student.id && a.class_id === student.class_id && a.status === 'P').length;
      const totalDays = totalClassDays > 0 ? totalClassDays : 33;
      const presencePercentage = totalDays > 0 ? Math.max(0, Math.min(100, Math.round((studentPresences / totalDays) * 100))) : 0;
      const maxAllowed = Math.floor(totalDays * ((academicParams.absence_limit_percentage || 25) / 100));
      const isApproved = studentAbsences <= maxAllowed;
      if (!isApproved) {
        finalStatus = 'Reprovado';
      } else {
        const failedGradesCount = dbGrades.filter(g => 
          g.student_id === student.id && 
          g.class_id === student.class_id && 
          g.period === 'Resultado Final' && 
          g.value !== null && g.value !== undefined && g.value !== '' &&
          (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) < (academicParams.approval_grade || 7.0)
        ).length;
        if (failedGradesCount > 0) {
          finalStatus = failedGradesCount <= 2 ? 'Recuperação' : 'Reprovado';
        }
      }
    }

    if (finalStatus !== 'Aprovado') {
      showToast('error', `Emissão Bloqueada! Aluno está com o status de "${finalStatus}". Qualquer certificado ou diploma exige "Aprovado" no boletim final.`);
      return;
    }

    // 2. Validate Diploma criteria: 4 years or 16 completed disciplines
    if (isDiplomaCertificateType(formData.type)) {
      let yearsCompleted = 0;
      if (student.start_date) {
        let startYearStr = '';
        if (student.start_date.includes('/')) {
          startYearStr = student.start_date.split('/').pop() || '';
        } else if (student.start_date.includes('-')) {
          startYearStr = student.start_date.split('-')[0] || '';
        }
        const startYear = parseInt(startYearStr, 10);
        const issuanceYear = (parseSafeDateOrNull(formData.issuance_date) ?? new Date()).getFullYear();
        if (!isNaN(startYear) && !isNaN(issuanceYear)) {
          yearsCompleted = issuanceYear - startYear;
        }
      }

      const completedDisciplines = dbGrades.filter(g => 
        g.student_id === student.id && 
        g.period === 'Resultado Final' && 
        g.value !== null && g.value !== undefined && g.value !== '' &&
        (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) >= (academicParams.approval_grade || 7.0)
      ).length;

      const studentClass = classes.find(c => c.id === student.class_id);
      const isSpecialClass = studentClass?.is_special === true;

      const isYearsComplete = isSpecialClass ? (yearsCompleted >= 1) : (yearsCompleted >= 4);
      const isDisciplinesComplete = isSpecialClass ? true : (completedDisciplines >= 16);

      if (!isYearsComplete && !isDisciplinesComplete) {
        if (isSpecialClass) {
          showToast('error', `Emissão de Diploma Bloqueada! O aluno em curso especial possui atualmente ${yearsCompleted}/1 ano de curso. O diploma especial exige no mínimo 1 ano de curso.`);
        } else {
          showToast('error', `Emissão de Diploma Bloqueada! O aluno possui atualmente ${yearsCompleted}/4 anos de curso e concluiu ${completedDisciplines}/16 disciplinas. O diploma exige no mínimo 4 anos de curso OU 16 disciplinas cumpridas.`);
        }
        return;
      }
    }

    const verificationCode = Math.random().toString(36).substring(2, 10).toUpperCase();

    try {
      const newDocId = crypto.randomUUID();
      const payload = {
        id: newDocId,
        student_id: formData.student_id,
        student_name: student?.name,
        type: formData.type,
        course: formData.course,
        issuance_date: formData.issuance_date,
        verification_code: verificationCode,
        unit_id: (student as any)?.unit_id || (selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz'),
        user_id: userAuth.uid,
        created_at: new Date().toISOString()
      };

      await saveData('certificates', newDocId, payload);

      setIsIssuing(false);
      setFormData({
        student_id: '',
        type: 'conclusão',
        issuance_date: getTodayLocalYYYYMMDD(),
        course: ''
      });
      
      showToast('success', 'Documento emitido e registrado com sucesso!');
      fetchData();
    } catch (error) {
      console.error("Error issuing certificate:", error);
      showToast('error', 'Houve um erro técnico ao registrar o documento no banco de dados.');
    }
  };

  const handleDelete = (id: string, name: string) => {
    if (!canDelete) {
      showToast('error', 'Acesso restrito: seu perfil não possui permissão para excluir documentos.');
      return;
    }
    setConfirmDeleteDoc({ id, name });
  };

  const executeDeleteDoc = async () => {
    if (!canDelete || !confirmDeleteDoc) return;
    const { id } = confirmDeleteDoc;
    setConfirmDeleteDoc(null);
    try {
      await deleteData('certificates', id);
      showToast('success', 'Documento excluído com sucesso.');
      fetchData();
    } catch (error) {
      console.error("Error deleting document:", error);
      showToast('error', 'Erro ao excluir o documento do servidor.');
    }
  };

  const printCertificate = () => {
    try {
      window.print();
    } catch (err) {
      console.error("Print failed:", err);
      showToast('error', 'Seu navegador bloqueou a impressão direta. Use Ctrl+P.');
    }
  };

  // Filtering list
  const filteredCertificates = scopedCertificates.filter(cert => {
    const term = searchQuery.trim();
    if (!term) return true;
    const studentName = cert.student_name || '';
    const courseName = cert.course || '';
    return (
      matchesSearchText(studentName, term) || 
      matchesSearchText(courseName, term) || 
      matchesSearchText(cert.verification_code, term)
    );
  });

  return (
    <div className="w-full space-y-3 sm:space-y-4 pb-10">
      {/* Clean Toast Notification */}
      {notification && (
        <div className={cn(
          "fixed top-5 right-5 z-[10000] px-4 py-3 rounded-lg border shadow-lg text-xs font-semibold animate-in slide-in-from-top-12 duration-200",
          notification.type === 'success'
            ? "bg-emerald-900 text-white border-emerald-700"
            : "bg-rose-900 text-white border-rose-700"
        )}>
          {notification.message}
        </div>
      )}

      {/* Clean Minimal Header */}
      <PageHeader title="Certificados e Diplomas">
        <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('issue')}
            title="Abrir emissão de certificados por turma"
            className={cn(
              "px-4 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap",
              activeTab === 'issue'
                ? "bg-white text-indigo-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            Emitir
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('student_file')}
            title="Acessar módulo de ficha cadastral e histórico do aluno"
            className={cn(
              "px-4 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap",
              activeTab === 'student_file'
                ? "bg-white text-indigo-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            Ficha do Aluno
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            title="Visualizar documentos e certificados já emitidos"
            className={cn(
              "px-4 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap tabular-nums",
              activeTab === 'list'
                ? "bg-white text-indigo-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            Emitidos ({scopedCertificates.length})
          </button>
        </div>
      </PageHeader>

      {/* Unit Conflict Banner */}
      <div className="print:hidden">
        <UnitConflictBanner
          moduleName="Certificados & Documentos"
          entityNameSingular="documento"
          entityNamePlural="documentos"
          totalRecordsAllUnits={certificates.length}
          recordsInActiveUnit={scopedCertificates.length}
          selectedItemUnit={selectedClassId ? getItemUnitId(classes.find(c => c.id === selectedClassId)) : undefined}
          selectedItemName={classes.find(c => c.id === selectedClassId)?.name}
        />
      </div>

      {loading ? (
        <div className="py-20 flex justify-center print:hidden">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        </div>
      ) : (
        <div className="space-y-5">
          {/* TAB 1: ISSUE WORKFLOW */}
          {activeTab === 'issue' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 print:hidden">
              {/* Left Selector Side: Class select */}
              <div className="lg:col-span-4 space-y-3">
                <div className="bg-white border border-slate-200 p-4 sm:p-5 rounded-xl space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Turma</label>
                    <select
                      value={selectedClassId}
                      onChange={e => setSelectedClassId(e.target.value)}
                      title="Selecionar turma para verificar elegibilidade e emitir certificados"
                      className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-sm text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 transition-colors cursor-pointer"
                    >
                      <option value="">Selecione uma turma...</option>
                      {scopedClasses.map((c, cIdx) => {
                        const statusTag = c.status && c.status !== 'Ativo' ? ` · ${String(c.status).toUpperCase()}` : '';
                        return (
                          <option key={`doc-cls-opt-${c.id || cIdx}-${cIdx}`} value={c.id}>{c.name}{statusTag}</option>
                        );
                      })}
                    </select>
                  </div>

                  {selectedClassId && (
                    <p className="text-xs text-slate-500 pt-2 border-t border-slate-100 tabular-nums">
                      Critérios: aprovação <strong className="text-slate-700">≥ {(academicParams.approval_grade || 7.0).toFixed(1).replace('.', ',')}</strong>
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                      limite de faltas <strong className="text-slate-700">{academicParams.absence_limit_percentage}%</strong>
                    </p>
                  )}
                </div>
              </div>

              {/* Right Side: Eligible Student Listing */}
              <div className="lg:col-span-8">
                {!selectedClassId ? (
                  <div className="bg-white border border-dashed border-slate-200 py-14 px-6 text-center rounded-xl">
                    <p className="text-sm font-medium text-slate-500">
                      Selecione uma turma ao lado para consultar a elegibilidade e emitir documentos.
                    </p>
                  </div>
                ) : (
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-slate-800">
                        Elegibilidade para Certificação
                      </h4>
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        {classObj?.name}
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        {calculatedClassStudents.length} {calculatedClassStudents.length === 1 ? 'aluno' : 'alunos'}
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {calculatedClassStudents.length === 0 ? (
                        <div className="p-10 text-center text-sm font-medium text-slate-500">
                          Nenhum estudante matriculado nesta turma.
                        </div>
                      ) : (
                        calculatedClassStudents.map(cs => (
                          <div key={cs.student.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50 transition-colors">
                            <div className="space-y-1 min-w-0">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {formatStudentDisplayName(cs.student)}
                              </p>
                              <p className="text-xs text-slate-500 tabular-nums">
                                <span className="font-mono">RA {formatRegistrationNumber(cs.student.registration_number, 'N/D')}</span>
                                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                                <span>
                                  Média{' '}
                                  <strong className={cn("font-semibold", cs.averageGrade >= (academicParams.approval_grade || 7.0) ? "text-slate-700" : "text-rose-600")}>
                                    {cs.averageGrade.toFixed(1).replace('.', ',')}
                                  </strong>
                                </span>
                                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                                <span>Frequência <strong className="font-semibold text-slate-700">{Math.round(cs.presencePercentage)}%</strong></span>
                              </p>
                            </div>

                            <div className="flex items-center gap-3 self-end sm:self-auto shrink-0">
                              <span className={cn(
                                "text-xs font-semibold",
                                cs.finalStatus === 'Aprovado'
                                  ? "text-emerald-700"
                                  : cs.finalStatus === 'Pendente'
                                  ? "text-amber-700"
                                  : "text-rose-700"
                              )}>
                                {cs.finalStatus}
                              </span>

                              {cs.issuedCerts.length > 0 ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveTab('list');
                                      setSearchQuery(cs.student.name);
                                    }}
                                    className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 bg-white rounded-lg text-xs font-semibold transition-colors cursor-pointer tabular-nums"
                                    title="Ver documentos emitidos no histórico"
                                  >
                                    Ver ({cs.issuedCerts.length})
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFormData({
                                        student_id: cs.student.id,
                                        type: 'conclusão',
                                        issuance_date: getTodayLocalYYYYMMDD(),
                                        course: classObj?.name || 'Curso de Formação'
                                      });
                                      setIssuingStudentData(cs);
                                      setIsIssuing(true);
                                    }}
                                    title={`Emitir novo documento para ${cs.student.name}`}
                                    className={cn(SYS_BTN.new, "px-3 py-1.5 text-xs font-semibold")}
                                  >
                                    Emitir Outro
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormData({
                                      student_id: cs.student.id,
                                      type: 'conclusão',
                                      issuance_date: getTodayLocalYYYYMMDD(),
                                      course: classObj?.name || 'Curso de Formação'
                                    });
                                    setIssuingStudentData(cs);
                                    setIsIssuing(true);
                                  }}
                                  title={`Emitir certificado ou diploma para ${cs.student.name}`}
                                  className={cn(SYS_BTN.new, "px-3.5 py-1.5 text-xs font-semibold")}
                                >
                                  Emitir Doc
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: REGISTER VIEW & PRINT */}
          {activeTab === 'list' && (
            <div className="space-y-4 print:hidden">
              {/* Single Lightweight Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-1 max-w-md">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    title="Pesquisar documentos emitidos por código, nome do aluno ou curso"
                    placeholder="Pesquisar por código, aluno ou curso..."
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      title="Limpar pesquisa"
                      className={cn(SYS_BTN.cancel, "px-3 py-2 text-xs font-semibold whitespace-nowrap")}
                    >
                      Limpar
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4">
                  <span className="text-xs font-medium text-slate-500 tabular-nums">
                    {filteredCertificates.length} de {certificates.length} documentos
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('issue');
                      setSearchQuery('');
                    }}
                    title="Voltar para emissão por turma"
                    className={cn(SYS_BTN.doc, "px-3.5 py-2 text-xs font-semibold whitespace-nowrap")}
                  >
                    Voltar para Emissão
                  </button>
                </div>
              </div>

              {/* Grid cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredCertificates.length > 0 ? (
                  filteredCertificates.map((cert, certIdx) => (
                    <motion.div 
                      layout
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      key={`doc-cert-${cert.id || certIdx}-${certIdx}`} 
                      className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 flex flex-col justify-between transition-colors"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className={cn(
                            "text-xs font-semibold capitalize",
                            cert.type === 'conclusão' ? "text-slate-600" :
                            isDiplomaCertificateType(cert.type) ? "text-amber-700" :
                            "text-indigo-700"
                          )}>
                            {getCertificateTypeLabel(cert.type)}
                          </span>

                          <div className="flex items-center gap-1">
                            <button 
                              type="button"
                              onClick={() => setViewingCertificate(cert)}
                              className={cn(SYS_BTN.doc, "p-1.5 rounded-md")}
                              title="Visualizar e Imprimir"
                            >
                              <Printer size={14} />
                            </button>
                            {canDelete && (
                              <button 
                                type="button"
                                onClick={() => handleDelete(cert.id, cert.student_name || 'Estudante')}
                                className={cn(SYS_BTN.delete, "p-1.5 rounded-md")}
                                title="Excluir"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <h4 className="text-sm font-bold text-slate-900 leading-snug line-clamp-2">
                            {cert.student_name}
                          </h4>
                          <p className="text-xs text-slate-500">
                            {cert.course}
                          </p>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-100 mt-4 flex items-center justify-between text-xs text-slate-500 tabular-nums">
                        <span>Emitido em {formatDateForDisplay(cert.issuance_date)}</span>
                      </div>
                    </motion.div>
                  ))
                ) : (
                  <div className="col-span-full py-14 text-center bg-white border border-dashed border-slate-200 rounded-xl">
                    <p className="text-sm font-medium text-slate-500">
                      Nenhum certificado encontrado.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: FICHA DE ALUNO INTEGRADA */}
          {activeTab === 'student_file' && (
            <div className="print:hidden">
              <div className="bg-white border border-slate-200 p-6 sm:p-8 rounded-xl text-center space-y-4 max-w-lg mx-auto my-8">
                <h3 className="text-sm font-bold text-slate-900">
                  Ficha do Aluno
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Consulte dados cadastrais, histórico acadêmico completo, boletins consolidados e impressões no módulo dedicado.
                </p>
                <div className="pt-1">
                  <Link 
                    to="/student-ficha"
                    title="Abrir tela dedicada de Controle e Histórico do Aluno"
                    className={cn(SYS_BTN.save, "px-4 py-2 text-xs font-semibold inline-flex")}
                  >
                    Abrir Ficha do Aluno
                  </Link>
                </div>
              </div>
            </div>
          )}

          {false && activeTab === 'student_file' && (
            <div className="space-y-6 print:hidden">
              <div className="bg-white border border-slate-200 p-6 rounded-lg space-y-4 shadow-sm">
                <div className="max-w-md space-y-1">
                  <h4 className="text-[10px] font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2">
                    <User size={13} className="text-amber-500" /> Selecionar Aluno
                  </h4>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Selecione um aluno para consultar as suas notas, registrar faltas e visualizar ou imprimir certificados gerados.
                  </p>
                  <select
                    value={selectedFichaStudentId}
                    onChange={e => setSelectedFichaStudentId(e.target.value)}
                    title="Selecionar aluno para consultar ficha acadêmica, notas e frequência"
                    className="w-full mt-2 px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold uppercase tracking-wider focus:outline-none focus:border-slate-800 focus:bg-white"
                  >
                    <option value="">Selecione um aluno...</option>
                    {students.map((s, sIdx) => (
                      <option key={`doc-ficha-st-${s.id || sIdx}-${sIdx}`} value={s.id}>
                        {s.name} ({s.registration_number ? `Matrícula: ${formatRegistrationNumber(s.registration_number)}` : 'Sem Matrícula'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!studentFichaData ? (
                <div className="bg-white border-2 border-dashed border-slate-200 py-16 text-center space-y-4 rounded-lg">
                  <div className="w-14 h-14 bg-slate-50 text-slate-300 border border-slate-100 rounded-lg flex items-center justify-center mx-auto">
                    <User size={24} />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">Nenhum aluno selecionado</p>
                    <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1">
                      Selecione um aluno do menu acima para visualizar as notas, faltas e o histórico de certificados do aluno.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left Column: Cadastral Info & Attendance Summary */}
                  <div className="lg:col-span-4 space-y-6">
                    {/* Cadastral Info Card */}
                    <div className="bg-white border border-slate-200 p-5 rounded-lg space-y-4 shadow-sm">
                      <div className="border-b border-slate-100 pb-3">
                        <span className="text-[8px] font-bold text-[#00174b] bg-amber-400 px-2 py-0.5 uppercase tracking-widest">
                          Ficha Acadêmica
                        </span>
                        <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight mt-1">
                          {studentFichaData.fichaStudent.name}
                        </h3>
                        <p className="text-[10.5px] font-bold text-slate-600 font-mono tracking-wider mt-0.5">
                          Matrícula: {formatRegistrationNumber(studentFichaData.fichaStudent.registration_number, 'Não cadastrado')}
                        </p>
                      </div>

                      <div className="space-y-3.5 text-xs">
                        <div>
                          <p className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider">Turma Atual</p>
                          <p className="font-bold text-slate-700 uppercase mt-0.5">
                            {studentFichaData.cls?.name || 'Sem turma vinculada'}
                          </p>
                        </div>

                        <div>
                          <p className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider">Email para Contato</p>
                          <p className="font-semibold text-slate-600 mt-0.5 truncate">
                            {studentFichaData.fichaStudent.email || 'Nenhum email fornecido'}
                          </p>
                        </div>

                        <div>
                          <p className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider">Cidade / Estado</p>
                          <p className="font-semibold text-slate-600 mt-0.5">
                            {studentFichaData.fichaStudent.address_city || 'Não informado'} - {studentFichaData.fichaStudent.address_state || 'SP'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Attendance Analysis Card */}
                    <div className="bg-white border border-slate-200 p-5 rounded-lg space-y-4 shadow-sm">
                      <h4 className="text-[10px] font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 border-b border-slate-200 pb-2">
                        Controle de Frequência
                      </h4>

                      <div className="grid grid-cols-2 gap-3 text-center">
                        <div className="bg-slate-50 p-2.5 border border-slate-100">
                          <p className="text-[9px] font-extrabold text-slate-500 uppercase tracking-wider">Faltas</p>
                          <p className="text-xl font-bold font-mono text-rose-600 mt-0.5">{studentFichaData.absences}</p>
                        </div>
                        <div className="bg-slate-50 p-2.5 border border-slate-100">
                          <p className="text-[9px] font-extrabold text-slate-500 uppercase tracking-wider">Presenças</p>
                          <p className="text-xl font-bold font-mono text-slate-700 mt-0.5">{studentFichaData.presences}</p>
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-1">
                        <div className="flex justify-between items-center text-[10px] uppercase tracking-wider font-extrabold">
                          <span className="text-slate-500">Porcentagem de Frequência</span>
                          <span className={cn(
                            "font-mono font-black",
                            studentFichaData.presencePercentage >= (100 - (academicParams.absence_limit_percentage || 25)) 
                              ? "text-emerald-700" 
                              : "text-rose-600"
                          )}>
                            {Math.round(studentFichaData.presencePercentage)}%
                          </span>
                        </div>
                        
                        <div className="w-full bg-slate-100 h-2 rounded-lg overflow-hidden border border-slate-200/50">
                          <div 
                            className={cn(
                              "h-full transition-all duration-500",
                              studentFichaData.presencePercentage >= (100 - (academicParams.absence_limit_percentage || 25))
                                ? "bg-emerald-600" 
                                : "bg-rose-600"
                            )} 
                            style={{ width: `${studentFichaData.presencePercentage}%` }}
                          />
                        </div>

                        <p className="text-[9px] text-slate-400 font-medium">
                          Limite tolerado de faltas pelas regras da diocese: <strong>{academicParams.absence_limit_percentage}%</strong>.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Grades and Generated Documents */}
                  <div className="lg:col-span-8 space-y-6">
                    {/* Grades Card */}
                    <div className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/50">
                        <h4 className="text-[10px] font-extrabold text-slate-800 uppercase tracking-widest">
                          Aproveitamento Acadêmico (Notas Gerais por Disciplina)
                        </h4>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {studentFichaData.subjectRecords.length === 0 ? (
                          <div className="p-8 text-center text-xs font-bold uppercase tracking-widest text-slate-400">
                            Nenhuma disciplina cadastrada para a turma deste aluno.
                          </div>
                        ) : (
                          studentFichaData.subjectRecords.map((rec, rIdx) => (
                            <div key={`doc-subj-rec-${rec.subject.id || rIdx}-${rIdx}`} className="p-4 flex items-center justify-between hover:bg-slate-50/50 transition-colors">
                              <span className="text-xs font-bold text-slate-700 uppercase">{rec.subject.name}</span>
                              <div className="flex items-center gap-4">
                                <span className={cn(
                                  "text-xs font-black font-mono px-2 py-0.5 rounded-lg border",
                                  rec.grade !== null 
                                    ? rec.grade >= (academicParams.approval_grade || 7.0)
                                      ? "text-emerald-700 bg-emerald-50 border-emerald-200" 
                                      : "text-rose-700 bg-rose-50 border-rose-200"
                                    : "text-slate-400 bg-slate-50 border-slate-200"
                                )}>
                                  {rec.grade !== null ? rec.grade.toFixed(1).replace('.', ',') : 'N/D'}
                                </span>
                                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider w-16 text-right">
                                  {rec.grade !== null 
                                    ? rec.grade >= (academicParams.approval_grade || 7.0) 
                                      ? 'Aprovado' 
                                      : 'Reprovado/Rec.'
                                    : 'Sem nota'}
                                </span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Generated Documents Card */}
                    <div className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between">
                        <h4 className="text-[10px] font-extrabold text-slate-800 uppercase tracking-widest">
                          Documentos Emitidos (Certificados & Diplomas)
                        </h4>
                        
                        <button
                          onClick={() => {
                            setFormData({
                              student_id: studentFichaData.fichaStudent.id,
                              type: 'conclusão',
                              issuance_date: getTodayLocalYYYYMMDD(),
                              course: studentFichaData.cls?.name || 'Curso de Formação'
                            });
                            // Create dummy CS object
                            const dummyCS = {
                              student: studentFichaData.fichaStudent,
                              averageGrade: studentFichaData.subjectRecords.length > 0
                                ? studentFichaData.subjectRecords.filter(r => r.grade !== null).reduce((acc, curr) => acc + (curr.grade || 0), 0) / (studentFichaData.subjectRecords.filter(r => r.grade !== null).length || 1)
                                : 0,
                              presencePercentage: studentFichaData.presencePercentage,
                              absences: studentFichaData.absences,
                              finalStatus: 'Aprovado',
                              isEligible: true,
                              issuedCerts: studentFichaData.studentDocs
                            };
                            setIssuingStudentData(dummyCS);
                            setIsIssuing(true);
                          }}
                          title="Emitir novo certificado ou diploma para este aluno"
                          className={cn(SYS_BTN.new, "px-3 py-1 text-[9px] font-bold uppercase tracking-widest")}
                        >
                          <Plus size={10} /> Novo Certificado
                        </button>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {studentFichaData.studentDocs.length === 0 ? (
                          <div className="p-8 text-center text-xs font-bold uppercase tracking-widest text-slate-400">
                            Nenhum certificado ou diploma emitido para este aluno ainda.
                          </div>
                        ) : (
                          studentFichaData.studentDocs.map((doc, docIdx) => (
                            <div key={`doc-stdoc-${doc.id || docIdx}-${docIdx}`} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50 transition-colors">
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className={cn(
                                    "px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-wider border shadow-none",
                                    doc.type === 'conclusão' ? "bg-slate-50 text-slate-700 border-slate-200" :
                                    isDiplomaCertificateType(doc.type) ? "bg-amber-50 text-amber-700 border-amber-200" :
                                    "bg-indigo-50 text-indigo-700 border-indigo-200"
                                  )}>
                                    {getCertificateTypeLabel(doc.type)}
                                  </span>
                                  <span className="text-xs font-bold text-slate-800 uppercase">{doc.course}</span>
                                </div>
                                <p className="text-[9.5px] font-semibold text-slate-400">
                                  Emitido em: {formatDateForDisplay(doc.issuance_date)}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5 self-end sm:self-auto">
                                <button 
                                  onClick={() => setViewingCertificate(doc)}
                                  className={cn(SYS_BTN.doc, "px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest")}
                                  title="Visualizar e Imprimir"
                                >
                                  <Printer size={11} /> Impressão
                                </button>
                                {canDelete && (
                                  <button 
                                    onClick={() => handleDelete(doc.id, doc.student_name || doc.student_id)}
                                    className={cn(SYS_BTN.delete, "p-1.5")}
                                    title="Excluir Registro"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* FORM MODAL: REGISTER AND EMIT CERTIFICATE */}
      <AnimatePresence>
        {isIssuing && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4 print:hidden">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white max-w-md w-full rounded-lg border border-slate-200 shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Emitir Documento Oficial
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setIsIssuing(false);
                    setIssuingStudentData(null);
                  }}
                  title="Fechar"
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleIssueSubmit} className="p-6 space-y-4 font-sans">
                {issuingStudentData && (
                  <div className="bg-slate-50 border border-slate-200 px-4 py-3 rounded-lg text-xs text-slate-600 space-y-0.5 tabular-nums">
                    <p className="font-semibold text-slate-900">{issuingStudentData.student.name}</p>
                    <p>
                      Média <strong className="text-slate-800">{issuingStudentData.averageGrade.toFixed(1).replace('.', ',')}</strong>
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                      Frequência <strong className="text-slate-800">{Math.round(issuingStudentData.presencePercentage)}%</strong> ({issuingStudentData.absences} faltas)
                    </p>
                  </div>
                )}

                {/* Requisitions Validation Alert */}
                {(() => {
                  const currentStudId = formData.student_id || (issuingStudentData?.student.id);
                  const currentStud = scopedStudents.find(s => s.id === currentStudId);
                  if (!currentStud) return null;

                  const foundCs = calculatedClassStudents.find(c => c.student.id === currentStud.id) || issuingStudentData;
                  const fStatus = foundCs ? foundCs.finalStatus : 'Aprovado';

                  let yearsCompleted = 0;
                  if (currentStud.start_date) {
                    let startYearStr = '';
                    if (currentStud.start_date.includes('/')) {
                      startYearStr = currentStud.start_date.split('/').pop() || '';
                    } else if (currentStud.start_date.includes('-')) {
                      startYearStr = currentStud.start_date.split('-')[0] || '';
                    }
                    const startYear = parseInt(startYearStr, 10);
                    const issuanceYear = (parseSafeDateOrNull(formData.issuance_date) ?? new Date()).getFullYear();
                    if (!isNaN(startYear) && !isNaN(issuanceYear)) {
                      yearsCompleted = issuanceYear - startYear;
                    }
                  }

                  const completedDisciplines = dbGrades.filter(g => 
                    g.student_id === currentStud.id && 
                    g.period === 'Resultado Final' && 
                    g.value !== null && g.value !== undefined && g.value !== '' &&
                    (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) >= (academicParams.approval_grade || 7.0)
                  ).length;

                  const studentClass = classes.find(c => c.id === currentStud.class_id);
                  const isSpecialClass = studentClass?.is_special === true;
                  const diplomaRequirementsMet = isSpecialClass 
                    ? yearsCompleted >= 1 
                    : (yearsCompleted >= 4 || completedDisciplines >= 16);
                  
                  if (fStatus !== 'Aprovado') {
                    return (
                      <div className="bg-rose-50 border border-rose-300 p-4 rounded-lg space-y-1 text-rose-800 text-[10.5px] font-medium leading-normal">
                        <h5 className="font-bold text-rose-800 text-xs uppercase flex items-center gap-1">
                          <AlertCircle size={14} /> IMPEDIMENTO DETECTADO
                        </h5>
                        <p>Este aluno está atualmente com o status de <strong>"{fStatus}"</strong>.</p>
                        <p className="font-bold">Para emissão de qualquer documento, o estudante deve estar "Aprovado" cumprindo a média e presença mínimas.</p>
                      </div>
                    );
                  }

                  if (isDiplomaCertificateType(formData.type) && !diplomaRequirementsMet) {
                    return (
                      <div className="bg-amber-50 border border-amber-300 p-4 rounded-lg space-y-1.5 text-amber-800 text-[10.5px] font-medium leading-normal">
                        <h5 className="font-bold text-amber-800 text-xs uppercase flex items-center gap-1">
                          <AlertCircle size={14} /> REPOSITÓRIO: DIPLOMA PENDENTE
                        </h5>
                        {isSpecialClass ? (
                          <>
                            <p>O Diploma Especial exige a seguinte condição:</p>
                            <ul className="list-disc pl-4 space-y-0.5">
                              <li><strong>Tempo mínimo de 1 Ano Letivo</strong> (Concluído: <span className="underline">{yearsCompleted} de 1 ano</span>)</li>
                            </ul>
                          </>
                        ) : (
                          <>
                            <p>O Diploma exige pelo menos uma das condições:</p>
                            <ul className="list-disc pl-4 space-y-0.5">
                              <li><strong>Tempo mínimo de 4 Anos</strong> (Concluído: <span className="underline">{yearsCompleted} de 4 anos</span>)</li>
                              <li><strong>Mínimo de 16 disciplinas cumpridas</strong> (Concluiu: <span className="underline">{completedDisciplines} de 16 disciplinas</span>)</li>
                            </ul>
                          </>
                        )}
                        <p className="text-[9.5px] text-amber-700 font-bold mt-1">O botão de emissão está bloqueado para este aluno.</p>
                      </div>
                    );
                  }

                  return null;
                })()}

                <div className="space-y-4">
                  {/* Read-only selection */}
                  {!issuingStudentData && (
                    <div className="space-y-1">
                      <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest pl-0.5">Aluno</label>
                      <select 
                        required
                        value={formData.student_id}
                        onChange={e => setFormData({...formData, student_id: e.target.value})}
                        title="Selecionar estudante para emissão do certificado ou diploma"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold uppercase focus:outline-none focus:border-slate-800"
                      >
                        <option value="">Selecione o aluno...</option>
                        {scopedStudents.map((s, sIdx) => <option key={`doc-form-st-${s.id || sIdx}-${sIdx}`} value={s.id}>{s.name} ({formatRegistrationNumber(s.registration_number)})</option>)}
                      </select>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest pl-0.5 font-sans">Desenho / Estilo do Documento & Margens</label>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { type: 'conclusão', label: 'Conclusão', style: 'Borda Dupla' },
                        { type: 'participação', label: 'Participação', style: 'Borda Fina L-Corner' },
                        { type: 'diploma', label: 'Diploma', style: 'Borda Frame Star' }
                      ].map(item => (
                        <button
                          key={item.type}
                          type="button"
                          onClick={() => setFormData({...formData, type: item.type as any})}
                          title={`Selecionar modelo ${item.label} (${item.style})`}
                          className={cn(
                            "p-2.5 rounded-lg border text-center transition-all flex flex-col justify-center items-center gap-1",
                            formData.type === item.type 
                              ? "bg-slate-900 border-slate-900 text-white" 
                              : "bg-slate-50 border-slate-200 text-slate-500 hover:border-slate-300"
                          )}
                        >
                          <span className="text-[9.5px] font-black uppercase tracking-wider">{item.label}</span>
                          <span className={cn("text-[7.5px] font-bold font-mono tracking-tighter uppercase", formData.type === item.type ? "text-amber-400" : "text-slate-400")}>{item.style}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest pl-0.5">Programa Acadêmico / Curso</label>
                    <input 
                      required
                      type="text"
                      value={formData.course}
                      onChange={e => setFormData({...formData, course: e.target.value})}
                      title="Informar nome do curso ou programa acadêmico que constará no documento"
                      placeholder="Curso de Teologia"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold uppercase focus:outline-none focus:border-slate-800"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest pl-0.5">Data de Emissão do Documento</label>
                      {formData.issuance_date && !isValidDateString(formData.issuance_date) && (
                        <span className="text-[9px] font-bold text-rose-600">Data inválida (1900–2100)</span>
                      )}
                    </div>
                    <input 
                      required
                      type="date"
                      min={DATE_INPUT_MIN}
                      max={DATE_INPUT_MAX}
                      value={formData.issuance_date}
                      onChange={e => setFormData({...formData, issuance_date: sanitizeDateInput(e.target.value, formData.issuance_date)})}
                      title="Definir data oficial de emissão impressa no certificado"
                      className={cn(
                        "w-full px-3 py-2 border rounded-lg text-xs font-bold uppercase focus:outline-none",
                        formData.issuance_date && !isValidDateString(formData.issuance_date)
                          ? "bg-rose-50/40 border-rose-500 focus:border-rose-600"
                          : "bg-slate-50 border-slate-300 focus:border-slate-800"
                      )}
                    />
                  </div>
                </div>

                <div className="flex gap-2 pt-4 border-t border-slate-100">
                  <button 
                    type="button"
                    onClick={() => {
                      setIsIssuing(false);
                      setIssuingStudentData(null);
                    }}
                    title="Cancelar emissão e fechar janela"
                    className={cn(SYS_BTN.cancel, "flex-1 py-2.5 text-[10px] font-bold uppercase tracking-widest")}
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit"
                    title="Registrar emissão oficial e salvar documento no acervo"
                    disabled={(() => {
                      const currentStudId = formData.student_id || (issuingStudentData?.student.id);
                      if (!currentStudId) return true;
                      const currentStud = scopedStudents.find(s => s.id === currentStudId);
                      if (!currentStud) return true;

                      const foundCs = calculatedClassStudents.find(c => c.student.id === currentStud.id) || issuingStudentData;
                      const fStatus = foundCs ? foundCs.finalStatus : 'Aprovado';

                      if (fStatus !== 'Aprovado') return true;

                      if (isDiplomaCertificateType(formData.type)) {
                        let yearsCompleted = 0;
                        if (currentStud.start_date) {
                          let startYearStr = '';
                          if (currentStud.start_date.includes('/')) {
                            startYearStr = currentStud.start_date.split('/').pop() || '';
                          } else if (currentStud.start_date.includes('-')) {
                            startYearStr = currentStud.start_date.split('-')[0] || '';
                          }
                          const startYear = parseInt(startYearStr, 10);
                          const issuanceYear = (parseSafeDateOrNull(formData.issuance_date) ?? new Date()).getFullYear();
                          if (!isNaN(startYear) && !isNaN(issuanceYear)) {
                            yearsCompleted = issuanceYear - startYear;
                          }
                        }

                        const studentClass = classes.find(c => c.id === currentStud.class_id);
                        const isSpecialClass = studentClass?.is_special === true;

                        if (isSpecialClass) {
                          return yearsCompleted < 1;
                        }

                        const completedDisciplines = dbGrades.filter(g => 
                          g.student_id === currentStud.id && 
                          g.period === 'Resultado Final' && 
                          g.value !== null && g.value !== undefined && g.value !== '' &&
                          (typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : g.value) >= (academicParams.approval_grade || 7.0)
                        ).length;

                        return yearsCompleted < 4 && completedDisciplines < 16;
                      }
                      return false;
                    })()}
                    className={cn(SYS_BTN.save, "flex-1 py-2.5 text-[10px] font-bold uppercase tracking-widest")}
                  >
                    Emitir & Registrar
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* FULL-SCREEN PRINT MODAL (CREATE PORTAL TO RENDER AT ROOT LEVEL FOR PERFECT LANDSCAPE AND ZERO SCREEN CLUTTER) */}
      <AnimatePresence>
        {viewingCertificate && (
          <div data-modal-ignore="true" className="fixed inset-0 bg-white z-[12000] flex flex-col items-center justify-start overflow-auto p-4 md:p-12 print:hidden">
             {/* Toolbar Controls */}
             <div className="w-full max-w-5xl flex items-center justify-between border-b border-slate-200 pb-4 mb-6 print:hidden">
                <h3 className="text-sm font-bold text-slate-900">
                  Visualização do Documento
                </h3>

                <div className="flex gap-2 font-sans">
                   <button
                     type="button"
                     onClick={printCertificate}
                     title="Enviar documento formatado em paisagem A4 para impressão ou PDF"
                     className={cn(SYS_BTN.printPrimary, "px-4 py-2 text-xs font-semibold")}
                   >
                     <Printer size={14} /> Imprimir Documento
                   </button>
                   <button
                     type="button"
                     onClick={() => setViewingCertificate(null)}
                     title="Fechar visualização do certificado"
                     className={cn(SYS_BTN.cancel, "px-4 py-2 text-xs font-semibold")}
                   >
                     Fechar
                   </button>
                </div>
             </div>

             {/* SCREEN VIEW REPRESENTATION OF THE PREMIUM CERTIFICATE */}
             <div className="w-full max-w-5xl mx-auto flex justify-center">
                <div 
                  ref={certWrapperRef} 
                  className="w-full bg-slate-100 overflow-hidden relative border border-slate-200"
                  style={{ height: `${700 * certScale}px` }}
                >
                  <CertificateSheet
                    type={viewingCertificate.type}
                    studentName={viewingCertificate.student_name || scopedStudents.find(s => s.id === viewingCertificate.student_id)?.name || 'Estudante Sem Nome'}
                    courseName={viewingCertificate.course || ''}
                    issuanceDate={viewingCertificate.issuance_date}
                    institution={institution}
                    scale={certScale}
                  />
                </div>
             </div>
          </div>
        )}
      </AnimatePresence>

      {/* STYLESHEET FOR PRINT MULTIPAGE A4 LANDSCAPE FORMATTING */}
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
            
            /* Hide the main #root layout so only the React Portal-rendered certificate is rendered */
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

            #certificate-printable {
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
            #certificate-printable * {
               visibility: visible !important;
            }
          }
        `}} />
      )}

      {/* PORTAL FOR DECOUPLING PRINT VIEW TO BODY ROOT LEVEL */}
      {viewingCertificate && typeof document !== 'undefined' && createPortal(
        <div 
          id="certificate-printable" 
          className="hidden print:block absolute left-0 top-0 bg-white select-none pointer-events-none z-[99999] overflow-hidden box-border w-[297mm] h-[210mm] max-w-[297mm] max-h-[210mm] m-0 p-0"
        >
          <CertificateSheet
            type={viewingCertificate.type}
            studentName={viewingCertificate.student_name || scopedStudents.find(s => s.id === viewingCertificate.student_id)?.name || 'Estudante Sem Nome'}
            courseName={viewingCertificate.course || ''}
            issuanceDate={viewingCertificate.issuance_date}
            institution={institution}
          />
        </div>,
        document.body
      )}

      <ConfirmDialog
        isOpen={Boolean(confirmDeleteDoc)}
        title="Excluir Documento"
        message={confirmDeleteDoc ? `Deseja realmente cancelar e excluir o registro do documento de ${confirmDeleteDoc.name}? Esta ação é irreversível.` : ''}
        confirmLabel="Excluir"
        variant="danger"
        onConfirm={executeDeleteDoc}
        onCancel={() => setConfirmDeleteDoc(null)}
      />
    </div>
  );
}
