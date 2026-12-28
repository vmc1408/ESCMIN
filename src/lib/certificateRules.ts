import { isDiplomaCertificateType } from '../components/CertificateSheet';
import { formatDateForDisplay, parseSafeDateOrNull } from './utils';

export const MIN_OVERRIDE_REASON_LENGTH = 1;

export interface CertificateEligibilityInput {
  student?: {
    id?: string;
    start_date?: string | null;
    class_id?: string | null;
  } | null;
  studentClass?: {
    is_special?: boolean | null;
  } | null;
  finalStatus: string;
  certificateType: string;
  issuanceDate: string;
  grades: Array<{
    student_id?: string;
    period?: string;
    value?: any;
  }>;
  approvalGrade?: number;
}

export interface CertificateEligibilityResult {
  eligible: boolean;
  blockKind: 'none' | 'status' | 'diploma';
  finalStatus: string;
  isDiploma: boolean;
  isSpecialClass: boolean;
  yearsCompleted: number;
  minYearsRequired: number;
  completedDisciplines: number;
  minDisciplinesRequired: number;
  blockMessage: string;
}

export function calculateYearsCompleted(
  startDate: string | null | undefined,
  issuanceDate: string | null | undefined
): number {
  if (!startDate) return 0;
  let startYearStr = '';
  if (startDate.includes('/')) {
    startYearStr = startDate.split('/').pop() || '';
  } else if (startDate.includes('-')) {
    startYearStr = startDate.split('-')[0] || '';
  }
  const startYear = parseInt(startYearStr, 10);
  const issuanceYear = (parseSafeDateOrNull(issuanceDate || '') ?? new Date()).getFullYear();
  if (Number.isNaN(startYear) || Number.isNaN(issuanceYear)) return 0;
  return issuanceYear - startYear;
}

export function countCompletedDisciplines(
  grades: CertificateEligibilityInput['grades'],
  studentId: string | undefined,
  approvalGrade: number
): number {
  if (!studentId || !Array.isArray(grades)) return 0;
  return grades.filter((g) => {
    if (g.student_id !== studentId || g.period !== 'Resultado Final') return false;
    if (g.value === null || g.value === undefined || g.value === '') return false;
    const numericVal = typeof g.value === 'string' ? parseFloat(g.value.replace(',', '.')) : Number(g.value);
    return !Number.isNaN(numericVal) && numericVal >= approvalGrade;
  }).length;
}

export function evaluateCertificateEligibility(
  input: CertificateEligibilityInput
): CertificateEligibilityResult {
  const approvalGrade = Number(input.approvalGrade) > 0 ? Number(input.approvalGrade) : 7.0;
  const isDiploma = isDiplomaCertificateType(input.certificateType);
  const isSpecialClass = input.studentClass?.is_special === true;
  const minYearsRequired = isSpecialClass ? 1 : 4;
  const minDisciplinesRequired = isSpecialClass ? 0 : 16;
  const yearsCompleted = calculateYearsCompleted(input.student?.start_date, input.issuanceDate);
  const completedDisciplines = countCompletedDisciplines(input.grades, input.student?.id, approvalGrade);

  if (input.finalStatus !== 'Aprovado') {
    return {
      eligible: false,
      blockKind: 'status',
      finalStatus: input.finalStatus,
      isDiploma,
      isSpecialClass,
      yearsCompleted,
      minYearsRequired,
      completedDisciplines,
      minDisciplinesRequired,
      blockMessage: `Aluno está com o status "${input.finalStatus}". Qualquer certificado ou diploma exige "Aprovado" no boletim final.`,
    };
  }

  if (isDiploma) {
    const diplomaRequirementsMet = isSpecialClass
      ? yearsCompleted >= 1
      : yearsCompleted >= 4 || completedDisciplines >= 16;

    if (!diplomaRequirementsMet) {
      const msg = isSpecialClass
        ? `O curso especial exige no mínimo 1 ano letivo (concluído: ${yearsCompleted}/1 ano).`
        : `O aluno possui ${yearsCompleted}/4 anos de curso e concluiu ${completedDisciplines}/16 disciplinas (mínimo: 4 anos OU 16 disciplinas aprovadas).`;
      return {
        eligible: false,
        blockKind: 'diploma',
        finalStatus: input.finalStatus,
        isDiploma,
        isSpecialClass,
        yearsCompleted,
        minYearsRequired,
        completedDisciplines,
        minDisciplinesRequired,
        blockMessage: msg,
      };
    }
  }

  return {
    eligible: true,
    blockKind: 'none',
    finalStatus: input.finalStatus,
    isDiploma,
    isSpecialClass,
    yearsCompleted,
    minYearsRequired,
    completedDisciplines,
    minDisciplinesRequired,
    blockMessage: '',
  };
}

export interface AdminOverrideValidation {
  allowed: boolean;
  sanitizedReason: string;
  error?: string;
}

export function validateAdminOverride(params: {
  isAdmin: boolean;
  enabled: boolean;
  reason: string;
}): AdminOverrideValidation {
  const sanitizedReason = (params.reason || '').trim();
  if (!params.isAdmin) {
    return {
      allowed: false,
      sanitizedReason,
      error: 'Apenas administradores podem autorizar emissão excepcional.',
    };
  }
  if (!params.enabled) {
    return {
      allowed: false,
      sanitizedReason,
      error: 'Confirme a autorização de emissão excepcional para prosseguir.',
    };
  }
  if (sanitizedReason.length < MIN_OVERRIDE_REASON_LENGTH) {
    return {
      allowed: false,
      sanitizedReason,
      error: MIN_OVERRIDE_REASON_LENGTH === 1
        ? 'Informe uma justificativa (mínimo de 1 caractere).'
        : `Informe uma justificativa com pelo menos ${MIN_OVERRIDE_REASON_LENGTH} caracteres.`,
    };
  }
  return {
    allowed: true,
    sanitizedReason,
  };
}

export interface CertificateOverrideAuditFields {
  is_override: boolean;
  override_reason: string | null;
  override_by: string | null;
  override_by_name: string | null;
  override_at: string | null;
}

export function buildCertificateOverrideFields(params: {
  isAdmin: boolean;
  enabled: boolean;
  reason: string;
  userId?: string | null;
  userName?: string | null;
  nowIso?: string;
}): CertificateOverrideAuditFields {
  const check = validateAdminOverride({
    isAdmin: params.isAdmin,
    enabled: params.enabled,
    reason: params.reason,
  });

  if (!check.allowed) {
    return {
      is_override: false,
      override_reason: null,
      override_by: null,
      override_by_name: null,
      override_at: null,
    };
  }

  return {
    is_override: true,
    override_reason: check.sanitizedReason,
    override_by: params.userId?.trim() || null,
    override_by_name: params.userName?.trim() || 'Administrador',
    override_at: params.nowIso || new Date().toISOString(),
  };
}

export function isCertificateOverride(cert: any): boolean {
  return Boolean(cert?.is_override === true || cert?.is_override === 'true');
}

export function formatOverrideAuditTooltip(cert: any): string {
  if (!isCertificateOverride(cert)) return '';
  const parts: string[] = ['Emissão excepcional autorizada por Administrador'];
  if (cert.override_by_name) {
    parts.push(`Responsável: ${cert.override_by_name}`);
  }
  if (cert.override_at) {
    parts.push(`Data: ${formatDateForDisplay(String(cert.override_at).slice(0, 10))}`);
  }
  if (cert.override_reason) {
    parts.push(`Motivo: ${cert.override_reason}`);
  }
  return parts.join(' • ');
}

export function normalizeCertificateText(value?: string | null): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export interface DuplicateCertificateCandidate {
  id?: string;
  student_id?: string | null;
  type?: string | null;
  course?: string | null;
  issuance_date?: string | null;
  verification_code?: string | null;
}

/**
 * Localiza se já existe documento idêntico emitido para o mesmo aluno
 * (mesmo tipo + mesmo curso, ignorando maiúsculas, acentos e espaços extras).
 */
export function findDuplicateCertificate<T extends DuplicateCertificateCandidate>(
  existingCertificates: T[],
  target: {
    studentId?: string | null;
    type?: string | null;
    course?: string | null;
  }
): T | null {
  const targetStudentId = String(target.studentId ?? '').trim();
  const targetType = normalizeCertificateText(target.type);
  const targetCourse = normalizeCertificateText(target.course);

  if (!targetStudentId || !targetType || !targetCourse || !Array.isArray(existingCertificates)) {
    return null;
  }

  return (
    existingCertificates.find((cert) => {
      if (!cert) return false;
      return (
        String(cert.student_id ?? '').trim() === targetStudentId &&
        normalizeCertificateText(cert.type) === targetType &&
        normalizeCertificateText(cert.course) === targetCourse
      );
    }) ?? null
  );
}
