import { Contribution, Class, FinancialSettings, Student } from '../types';
import { financialConfigService } from '../services/financialConfigService';
import { resolveAcademicSettingsForUnit } from './academicUtils';
import {
  getStudentContributionPlan,
  isPeriodOverdue,
  isPeriodCurrent,
  isPeriodFuture
} from './contributionRules';
import { getItemUnitId } from './unitService';
import { detectCourseFromClass } from './utils';

export { isPeriodOverdue, isPeriodCurrent, isPeriodFuture };

/**
 * Fonte única para identificar contribuições abonadas / isentas administrativamente.
 */
export function isContributionWaived(c: Contribution | any): boolean {
  if (!c) return false;
  return Boolean(
    c.is_waived === true ||
    c.payment_method === 'Abono' ||
    c.status === 'abonado' ||
    (typeof c.observations === 'string' && c.observations.startsWith('[ABONO]'))
  );
}

/**
 * Fonte única para determinar os meses/períodos esperados (0 = Matrícula, 1..12 = Jan..Dez)
 * de um aluno em um determinado ano letivo.
 * Reconhece configurações acadêmicas tanto pelo ID puro da turma quanto com prefixo `academic_settings_`.
 */
export function getExpectedMonthsForStudentUnified(params: {
  student: Student;
  year: number;
  paidMonths?: number[];
  classes: Class[];
  academicSettingsList: any[];
  enrollments?: any[];
}): number[] {
  const {
    student,
    year,
    paidMonths = [],
    classes,
    academicSettingsList,
    enrollments = []
  } = params;

  const studentClass =
    classes.find(c => c.id === student.class_id) ||
    classes.find(c => enrollments.some((e: any) => e.student_id === student.id && e.class_id === c.id));

  const targetClassId = student.class_id || studentClass?.id;
  const classSettings = targetClassId
    ? academicSettingsList.find(
        s => s && (s.id === targetClassId || s.id === `academic_settings_${targetClassId}`)
      )
    : undefined;

  const studentUnit = getItemUnitId(student) || (studentClass ? getItemUnitId(studentClass) : 'matriz');
  const { settings: unitSettings } = resolveAcademicSettingsForUnit(studentUnit, academicSettingsList);
  const activeSettings = classSettings || unitSettings;

  const normalizedPaidMonths = Array.from(
    new Set(paidMonths.map(m => Number(m)).filter(m => Number.isFinite(m)))
  ).sort((a, b) => a - b);

  const plan = getStudentContributionPlan(student, studentClass, year, normalizedPaidMonths, activeSettings, {
    enrollments,
    classes
  });

  return plan.expectedPeriods;
}

/**
 * Fonte única para resolver o valor da mensalidade de um aluno em uma competência (ano/mês).
 * Prioridade:
 * 1. Regras configuradas pela Matriz em Configurações → Financeiro
 * 2. Histórico recente de contribuições do próprio aluno
 * 3. Histórico recente da turma no escopo ativo
 * 4. Histórico recente geral no escopo ativo
 * 5. Valor padrão configurado no sistema (ou R$ 100,00)
 */
export function resolveStudentMonthlyFee(params: {
  student: Student;
  year: number;
  month?: number | null;
  classes: Class[];
  financialSettings: FinancialSettings | null;
  contributions?: Contribution[];
  scopedStudents?: Student[];
}): number {
  const {
    student,
    year,
    month,
    classes,
    financialSettings,
    contributions = [],
    scopedStudents = []
  } = params;

  const studentClass = classes.find(
    c =>
      c.id === student.class_id ||
      ((student as any).enrollments && (student as any).enrollments.some((e: any) => e.class_id === c.id)) ||
      ((student as any).course && c.course && c.course.trim().toLowerCase() === (student as any).course.trim().toLowerCase()) ||
      ((student as any).course && c.name && c.name.toLowerCase().includes((student as any).course.toLowerCase()))
  );

  const resolved = financialConfigService.resolveFee(
    {
      year: Number(year) || new Date().getFullYear(),
      month,
      classId: student.class_id || studentClass?.id,
      className: studentClass?.name,
      studentClass,
      student,
      subjectId: (student as any).subject_id || (student as any).enrollments?.[0]?.subject_id || studentClass?.subject_id,
      courseName: studentClass?.course || (student as any).course || (studentClass ? detectCourseFromClass(studentClass) : ''),
      period: (student as any).period || studentClass?.period
    },
    financialSettings
  );

  if (resolved && resolved > 0) {
    return resolved;
  }

  // Fallback 1: histórico recente do próprio aluno (ignorando abonos zerados)
  const studentContrib = contributions.find(
    c => c.student_id === student.id && !isContributionWaived(c) && Number(c.amount) > 0
  );
  if (studentContrib && Number(studentContrib.amount) > 0) {
    return Number(studentContrib.amount);
  }

  // Fallback 2: histórico da turma dentro da unidade ativa
  if (scopedStudents.length > 0 && student.class_id) {
    const classContrib = contributions.find(c => {
      if (isContributionWaived(c) || Number(c.amount) <= 0) return false;
      const st = scopedStudents.find(s => s.id === c.student_id);
      return st?.class_id === student.class_id;
    });
    if (classContrib && Number(classContrib.amount) > 0) {
      return Number(classContrib.amount);
    }
  }

  // Fallback 3: qualquer contribuição válida na unidade ativa
  if (scopedStudents.length > 0) {
    const anyContrib = contributions.find(c => {
      if (isContributionWaived(c) || Number(c.amount) <= 0) return false;
      return scopedStudents.some(s => s.id === c.student_id);
    });
    if (anyContrib && Number(anyContrib.amount) > 0) {
      return Number(anyContrib.amount);
    }
  }

  return Number(financialSettings?.default_monthly_fee) || 100;
}
