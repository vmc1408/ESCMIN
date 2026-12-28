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
 * Retorna a identificação oficial da Diocese (ex.: "DIOCESE DE GUARULHOS")
 * para cabeçalhos de certificados, diplomas e documentos institucionais.
 */
export const DEFAULT_OFFICIAL_DIOCESE_NAME = 'DIOCESE DE GUARULHOS';

export function resolveOfficialDioceseName(
  institution?: { diocese_name?: string | null; city_uf?: string | null; city?: string | null } | null,
  fallback: string = DEFAULT_OFFICIAL_DIOCESE_NAME
): string {
  const explicitDiocese = typeof institution?.diocese_name === 'string' ? institution.diocese_name.trim() : '';
  if (explicitDiocese) {
    const upper = explicitDiocese.toUpperCase();
    return upper.startsWith('DIOCESE') ? upper : `DIOCESE DE ${upper}`;
  }

  const rawLocation = String(institution?.city_uf || institution?.city || '').trim();
  if (rawLocation) {
    const upper = rawLocation.toUpperCase();
    if (upper.startsWith('DIOCESE')) return upper;
    // Remove sufixo de UF em formatos "Guarulhos/SP" ou "Guarulhos - SP"
    const cityOnly = rawLocation
      .split('/')[0]
      .replace(/\s*[-–—]\s*[A-Za-z]{2}\s*$/, '')
      .trim()
      .toUpperCase();
    if (cityOnly) return `DIOCESE DE ${cityOnly}`;
  }

  return fallback;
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
