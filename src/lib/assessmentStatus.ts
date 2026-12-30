import { Assessment, Class } from '../types';

export const ASSESSMENT_CLOSURE_TITLE = 'SISTEMA_FECHAMENTO_AVALIACAO';
export const ASSESSMENT_CLOSURE_PREFIX = 'CLOSURE_ASSESSMENT_';

export type AssessmentLifecycleState = 'agendada' | 'pendente' | 'concluida' | 'encerrada';

export interface AssessmentClosureMeta {
  closed_at?: string;
  closed_by?: string;
  closed_by_id?: string;
}

export interface AssessmentLifecycleInfo {
  state: AssessmentLifecycleState;
  daysElapsed: number;
  isPastDate: boolean;
  isClassClosed: boolean;
  isManuallyClosed: boolean;
  isClosed: boolean;
  closedAt?: string;
  closedBy?: string;
  launchPercentage: number;
  registeredGradesCount: number;
  totalStudentsCount: number;
  isComplete: boolean;
}

export const getAssessmentClosureId = (assessmentId: string): string =>
  `${ASSESSMENT_CLOSURE_PREFIX}${assessmentId}`;

export const parseAssessmentClosureMap = (events: any[]): Map<string, AssessmentClosureMeta> => {
  const map = new Map<string, AssessmentClosureMeta>();
  if (!Array.isArray(events)) return map;

  events.forEach((ev) => {
    if (!ev || ev.title !== ASSESSMENT_CLOSURE_TITLE) return;
    let parsed: any = {};
    const rawDesc = typeof ev.description === 'string' ? ev.description.trim() : '';
    if (rawDesc) {
      try {
        const jsonStart = rawDesc.indexOf('{');
        if (jsonStart >= 0) {
          parsed = JSON.parse(rawDesc.slice(jsonStart));
        }
      } catch {
        parsed = {};
      }
    }

    const rawId = String(ev.id || '');
    const assessmentId = String(
      parsed.assessment_id ||
        (rawId.startsWith(ASSESSMENT_CLOSURE_PREFIX)
          ? rawId.slice(ASSESSMENT_CLOSURE_PREFIX.length)
          : '')
    ).trim();

    if (!assessmentId) return;
    map.set(assessmentId, {
      closed_at: parsed.closed_at || ev.created_at || undefined,
      closed_by: parsed.closed_by || undefined,
      closed_by_id: parsed.closed_by_id || ev.user_id || undefined,
    });
  });

  return map;
};

/**
 * Parses YYYY-MM-DD strictly in local time to prevent UTC timezone drift.
 */
export const parseLocalDateOnly = (dateStr?: string): Date | null => {
  if (!dateStr) return null;
  const clean = String(dateStr).split('T')[0].trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt;
};

export const getDaysElapsedSinceDate = (dateStr?: string, referenceDate?: Date): number => {
  const target = parseLocalDateOnly(dateStr);
  if (!target) return 0;
  const ref = referenceDate ? new Date(referenceDate) : new Date();
  const todayLocal = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), 0, 0, 0, 0);
  const diffMs = todayLocal.getTime() - target.getTime();
  return Math.round(diffMs / 86_400_000);
};

export const formatElapsedDaysLabel = (daysElapsed: number): string => {
  if (daysElapsed === 1) return 'Aplicada há 1 dia';
  return `Aplicada há ${daysElapsed} dias`;
};

export const getAssessmentLifecycle = ({
  assessment,
  parentClass,
  closureMeta,
  registeredGradesCount,
  totalStudentsCount,
}: {
  assessment: Assessment;
  parentClass?: Class | null;
  closureMeta?: AssessmentClosureMeta | null;
  registeredGradesCount: number;
  totalStudentsCount: number;
}): AssessmentLifecycleInfo => {
  const daysElapsed = getDaysElapsedSinceDate(assessment.date);
  const isPastDate = daysElapsed > 0;
  const isClassClosed = parentClass?.status === 'Encerrada';
  const isManuallyClosed = assessment.status === 'Encerrada' || Boolean(closureMeta);
  const isClosed = isClassClosed || isManuallyClosed;
  const isComplete = totalStudentsCount > 0 && registeredGradesCount >= totalStudentsCount;
  const launchPercentage =
    totalStudentsCount > 0 ? Math.min(100, Math.round((registeredGradesCount / totalStudentsCount) * 100)) : 0;

  let state: AssessmentLifecycleState = 'agendada';
  if (isClosed) {
    state = 'encerrada';
  } else if (isComplete) {
    state = 'concluida';
  } else if (isPastDate) {
    state = 'pendente';
  }

  return {
    state,
    daysElapsed,
    isPastDate,
    isClassClosed,
    isManuallyClosed,
    isClosed,
    closedAt: closureMeta?.closed_at || assessment.closed_at,
    closedBy: closureMeta?.closed_by || assessment.closed_by,
    launchPercentage,
    registeredGradesCount,
    totalStudentsCount,
    isComplete,
  };
};
