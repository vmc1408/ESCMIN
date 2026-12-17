export type CanonicalClassStatus = 'Ativo' | 'Inativo' | 'Encerrada';
export type ClassStatusFilter = CanonicalClassStatus | 'Todos';

const CLOSED_CLASS_STATUSES = new Set([
  'encerrada',
  'encerrado',
  'concluída',
  'concluida',
  'concluído',
  'concluido',
  'curso concluído',
  'curso concluido',
  'finalizada',
  'finalizado',
  'arquivada',
  'arquivado',
  'fechada',
  'fechado'
]);

/**
 * Normaliza variações de status de turma para um dos valores canônicos.
 */
export function normalizeClassStatus(status?: string | null): CanonicalClassStatus {
  const normalized = String(status || '').trim().toLowerCase();
  if (!normalized || normalized === 'ativo' || normalized === 'ativa') {
    return 'Ativo';
  }
  if (normalized === 'inativo' || normalized === 'inativa') {
    return 'Inativo';
  }
  if (CLOSED_CLASS_STATUSES.has(normalized)) {
    return 'Encerrada';
  }
  return 'Ativo';
}

/**
 * Verifica se o status da turma atende ao filtro selecionado.
 */
export function matchesClassStatusFilter(
  classStatus: string | null | undefined,
  filter: ClassStatusFilter
): boolean {
  if (filter === 'Todos') return true;
  return normalizeClassStatus(classStatus) === filter;
}

/**
 * Resolve o filtro efetivo de ano letivo ao listar turmas:
 * Quando o usuário seleciona "Turmas Encerradas" ou "Inativos" mantendo o filtro
 * implícito "ATUAL", expande para "Todos" para que turmas encerradas em qualquer
 * ano letivo sejam localizadas imediatamente. Se o usuário escolher um ano
 * específico (ex: 2025, 2026), o ano escolhido continua sendo respeitado.
 */
export function resolveEffectiveClassAcademicYearFilter(
  selectedAcademicYearFilter: string,
  statusFilter: ClassStatusFilter
): string {
  if (
    selectedAcademicYearFilter === 'ATUAL' &&
    (statusFilter === 'Encerrada' || statusFilter === 'Inativo')
  ) {
    return 'Todos';
  }
  return selectedAcademicYearFilter;
}

/**
 * Remove campos auxiliares/computados antes de enviar payload de turma para persistência.
 */
export function sanitizeClassPersistPayload<T extends Record<string, any>>(cls: T): Record<string, any> {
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
  } = cls;
  return cleanPayload;
}

export interface ClassYearVisibilityParams {
  cls: any;
  selectedYear: string;
  currentYearNum: number;
  startYear: number;
  habilitatedMap?: Record<string, string[]>;
  requireActiveStatusInCurrentYear?: boolean;
}

/**
 * Determina se uma turma pertence ao ano/ciclo selecionado (Dashboard ou Cadastro de Turmas):
 * - Em 'ATUAL' ou no ano vigente: qualquer turma com status canônico 'Ativo' e início <= ano vigente
 *   permanece visível no ciclo atual (incluindo turmas reativadas de coortes anteriores ou com end_date antigo),
 *   enquanto turmas futuras (> ano vigente) só aparecem se expressamente habilitadas para o ano atual.
 * - Em anos anteriores (< ano vigente): respeita a janela startYear..endYear do histórico.
 * - Em anos futuros (> ano vigente): exige criação direta para o ano ou habilitação explícita.
 */
export function isClassActiveInAcademicYearCycle(params: ClassYearVisibilityParams): boolean {
  const {
    cls,
    selectedYear,
    currentYearNum,
    startYear,
    habilitatedMap = {},
    requireActiveStatusInCurrentYear = false
  } = params;

  if (!cls) return false;
  if (!selectedYear || selectedYear === 'Todos') return true;
  if (cls.unallocated) return false;

  const targetYearNum = selectedYear === 'ATUAL' ? currentYearNum : parseInt(selectedYear, 10);
  if (isNaN(targetYearNum)) return true;

  const isCurrentlyActive = normalizeClassStatus(cls.status) === 'Ativo';

  // 1. Momento Vigente (ano atual ou 'ATUAL')
  if (selectedYear === 'ATUAL' || targetYearNum === currentYearNum) {
    if (requireActiveStatusInCurrentYear && !isCurrentlyActive) {
      return false;
    }

    if (isCurrentlyActive) {
      if (startYear <= currentYearNum) {
        return true;
      }

      // Turma de ano futuro expressamente habilitada para o ano atual
      const currentYrStr = String(currentYearNum);
      const isHabilitatedNow =
        (habilitatedMap[currentYrStr] || []).includes(cls.id) ||
        Boolean(
          (cls.observations &&
            (cls.observations.includes(`habilitada_${currentYrStr}`) ||
              cls.observations.includes(`enabled_for_${currentYrStr}`))) ||
            (Array.isArray(cls.enabled_years) && cls.enabled_years.includes(currentYrStr))
        );
      return isHabilitatedNow;
    }

    // Turma não-ativa no filtro de gestão (Inativo / Encerrada): mantém faixa de ciclo padrão
    let endYr = startYear + 3;
    if (cls.end_date) {
      const parsedEnd = parseInt(String(cls.end_date).substring(0, 4), 10);
      if (!isNaN(parsedEnd)) endYr = parsedEnd;
    }
    return currentYearNum >= startYear && currentYearNum <= endYr;
  }

  // 2. Anos Anteriores / Histórico
  if (targetYearNum < currentYearNum) {
    let endYr = startYear + 3;
    if (cls.end_date) {
      const parsedEnd = parseInt(String(cls.end_date).substring(0, 4), 10);
      if (!isNaN(parsedEnd)) endYr = parsedEnd;
    }
    return targetYearNum >= startYear && targetYearNum <= endYr;
  }

  // 3. Anos Futuros (> ano atual)
  const targetYrStr = String(targetYearNum);
  const isDirectlyForFutureYear =
    startYear === targetYearNum ||
    cls.year === targetYrStr ||
    String(cls.start_year || '').includes(targetYrStr) ||
    String(cls.name || '').includes(targetYrStr) ||
    String(cls.code || '').includes(targetYrStr.slice(2));

  if (isDirectlyForFutureYear) return true;

  const yearHabilitatedList = habilitatedMap[targetYrStr] || [];
  if (yearHabilitatedList.includes(cls.id)) return true;

  return Boolean(
    (cls.observations &&
      (cls.observations.includes(`habilitada_${targetYrStr}`) ||
        cls.observations.includes(`enabled_for_${targetYrStr}`))) ||
      (Array.isArray(cls.enabled_years) && cls.enabled_years.includes(targetYrStr))
  );
}

/**
 * Monta os dados de ocupação por turma para o painel do Dashboard preservando turmas ativas
 * mesmo quando possuem 0 alunos ativos (ex.: após reativação aguardando restauração dos alunos).
 */
export function buildDashboardPieOccupationData<
  T extends { id: string; code?: string; name: string; count: number; percentage: number; unallocated?: boolean; studentIds?: string[] }
>(studentsByClass: T[], chartColors: string[]) {
  const total = studentsByClass.reduce((acc, c) => acc + c.count, 0);
  return studentsByClass.map((c, idx) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    count: c.count,
    percentage: total > 0 ? Math.round((c.count / total) * 100) : 0,
    capacityPercentage: c.percentage,
    unallocated: !!c.unallocated,
    studentIds: c.studentIds,
    color: chartColors[idx % chartColors.length]
  }));
}

