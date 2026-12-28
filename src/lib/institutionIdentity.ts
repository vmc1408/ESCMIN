export const DEFAULT_OFFICIAL_INSTITUTION_NAME = 'Escola Diocesana de Ministérios';

function normalizeIdentityText(value?: string | null): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Identifica se um valor de nome institucional está vazio ou foi corrompido
 * com um rótulo de unidade/polo (ex.: "Matriz - Itapegica", "Sede / Matriz", "Filial ...").
 */
export function isUnitLabelAsInstitutionName(
  value?: string | null,
  knownUnitNames: string[] = []
): boolean {
  const norm = normalizeIdentityText(value);
  if (!norm) return true;

  const exactUnitLabels = new Set([
    'matriz',
    'sede',
    'sede matriz',
    'sede / matriz',
    'sede - matriz',
    'matriz - itapegica',
    'matriz / itapegica',
    'matriz itapegica',
    'filial',
    'polo',
    'unidade',
    'unidade matriz',
  ]);
  if (exactUnitLabels.has(norm)) return true;

  if (
    norm.startsWith('matriz -') ||
    norm.startsWith('matriz /') ||
    norm.startsWith('matriz:') ||
    norm.startsWith('sede -') ||
    norm.startsWith('sede /') ||
    norm.startsWith('filial -') ||
    norm.startsWith('filial /') ||
    norm.startsWith('polo -') ||
    norm.startsWith('polo /') ||
    norm.startsWith('unidade -') ||
    norm.startsWith('unidade /')
  ) {
    return true;
  }

  for (const unitName of knownUnitNames) {
    const normUnit = normalizeIdentityText(unitName);
    if (normUnit && norm === normUnit) return true;
  }

  return false;
}

/**
 * Retorna exclusivamente a identificação oficial da instituição para uso em
 * certificados, diplomas, recibos, declarações, relatórios e cabeçalhos.
 * Nunca permite que um nome de unidade/polo substitua o nome da instituição.
 */
export function resolveOfficialInstitutionName(
  institution?: { name?: string | null } | null,
  fallback: string = DEFAULT_OFFICIAL_INSTITUTION_NAME,
  knownUnitNames: string[] = []
): string {
  const rawName = typeof institution?.name === 'string' ? institution.name.trim() : '';
  if (!rawName || isUnitLabelAsInstitutionName(rawName, knownUnitNames)) {
    return fallback;
  }
  return rawName;
}

/**
 * Sanitiza um objeto de configurações institucionais garantindo que `name`
 * contenha a identificação oficial e nunca um nome de unidade/polo.
 */
export function sanitizeInstitutionSettings<T extends Record<string, any>>(
  institution: T | null | undefined,
  knownUnitNames: string[] = []
): T {
  const base = (institution && typeof institution === 'object' ? { ...institution } : {}) as T & {
    name?: string;
  };
  base.name = resolveOfficialInstitutionName(base, DEFAULT_OFFICIAL_INSTITUTION_NAME, knownUnitNames);
  return base;
}
