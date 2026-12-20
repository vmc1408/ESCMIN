import { FinancialSettings, Class } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { saveData } from '../lib/database';
import { detectCourseFromClass } from '../lib/utils';

export const DEFAULT_FINANCIAL_SETTINGS: FinancialSettings = {
  id: 'current',
  default_monthly_fee: 100,
  due_day: 10,
  late_fee_percentage: 0,
  year_fees: [],
  course_fees: [],
  class_fees: [],
  subject_fees: [],
  period_fees: [],
  custom_rules: []
};

let cachedSettings: FinancialSettings | null = null;

const cleanString = (val?: string | null): string => {
  if (!val) return '';
  return val
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
};

export const normalizeCompetenceMonth = (
  month: number | string | null | undefined,
  targetYear: number,
  nowDate: Date = new Date()
): number => {
  if (month === 0 || month === '0' || month === '00') {
    // Taxa de matrícula segue o valor vigente na abertura do exercício (Janeiro)
    return 1;
  }
  if (month !== undefined && month !== null && String(month).trim() !== '') {
    const parsed = Number(month);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 12) {
      return Math.floor(parsed);
    }
  }
  const currentYear = nowDate.getFullYear();
  if (targetYear === currentYear) {
    return nowDate.getMonth() + 1;
  }
  if (targetYear < currentYear) {
    return 12;
  }
  return 1;
};

export const toCompetenceKey = (year: number, month: number): number => {
  const safeYear = Math.max(1900, Math.floor(Number(year) || 0));
  const safeMonth = Math.min(12, Math.max(1, Math.floor(Number(month) || 1)));
  return safeYear * 100 + safeMonth;
};

const getRuleEffectiveKey = (
  effectiveYear?: number | null,
  effectiveMonth?: number | null
): number => {
  if (!effectiveYear || Number(effectiveYear) <= 0) {
    return 0; // Sem data de início específica: vigência base/atemporal
  }
  return toCompetenceKey(Number(effectiveYear), Number(effectiveMonth) || 1);
};

function pickLatestChronologicalRule<T extends { amount: number }>(
  items: T[] | undefined,
  predicate: (item: T) => boolean,
  getEffYear: (item: T) => number | undefined,
  getEffMonth: (item: T) => number | undefined,
  targetKey: number
): T | null {
  if (!items || items.length === 0) return null;

  let best: T | null = null;
  let bestKey = -1;

  for (const item of items) {
    if (!item || Number(item.amount) <= 0) continue;
    if (!predicate(item)) continue;

    const effKey = getRuleEffectiveKey(getEffYear(item), getEffMonth(item));
    if (effKey <= targetKey && effKey >= bestKey) {
      best = item;
      bestKey = effKey;
    }
  }

  return best;
}

const extractFinancialSettingsFromText = (text?: string | null): FinancialSettings | null => {
  if (!text) return null;
  const prefix = '[FINANCIAL_SETTINGS:';
  const startIdx = text.indexOf(prefix);
  if (startIdx === -1) return null;

  const contentStart = startIdx + prefix.length;
  let depth = 1;
  let endIdx = -1;
  for (let i = contentStart; i < text.length; i++) {
    if (text[i] === '[') depth++;
    else if (text[i] === ']') {
      depth--;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }

  if (endIdx === -1) return null;
  const rawJson = text.substring(contentStart, endIdx).trim();
  try {
    return JSON.parse(rawJson);
  } catch (e) {
    console.warn('Erro ao decodificar JSON de configurações financeiras:', e);
    return null;
  }
};

const replaceFinancialSettingsInText = (text: string, newSettings: FinancialSettings): string => {
  const prefix = '[FINANCIAL_SETTINGS:';
  const startIdx = text.indexOf(prefix);
  const tag = `${prefix}${JSON.stringify(newSettings)}]`;

  if (startIdx === -1) {
    return (text ? text + '\n' : '') + tag;
  }

  let depth = 1;
  let endIdx = -1;
  for (let i = startIdx + prefix.length; i < text.length; i++) {
    if (text[i] === '[') depth++;
    else if (text[i] === ']') {
      depth--;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }

  if (endIdx === -1) {
    return text + '\n' + tag;
  }

  return text.substring(0, startIdx) + tag + text.substring(endIdx + 1);
};

export interface FeeResolveParams {
  year?: number | string | null;
  month?: number | string | null;
  classId?: string | null;
  className?: string | null;
  courseId?: string | null;
  courseName?: string | null;
  subjectId?: string | null;
  subjectName?: string | null;
  subject?: any | null;
  period?: string | null;
  studentClass?: Class | null;
  student?: any | null;
}

export const financialConfigService = {
  /**
   * Obtém a versão SQL da migração para criação/atualização da tabela no Supabase.
   */
  getMigrationSql(): string {
    return `-- =========================================================
-- Atualização da Base de Dados: Tabela de Configurações Financeiras
-- Define valores de referência por Competência (Mês/Ano) e Mensalidades por Curso/Turma/Disciplina
-- =========================================================

CREATE TABLE IF NOT EXISTS public.financial_settings (
    id TEXT PRIMARY KEY,
    default_monthly_fee NUMERIC(10,2) DEFAULT 100.00,
    due_day INTEGER DEFAULT 10,
    late_fee_percentage NUMERIC(5,2) DEFAULT 0.00,
    year_fees JSONB DEFAULT '[]'::jsonb,
    course_fees JSONB DEFAULT '[]'::jsonb,
    class_fees JSONB DEFAULT '[]'::jsonb,
    subject_fees JSONB DEFAULT '[]'::jsonb,
    period_fees JSONB DEFAULT '[]'::jsonb,
    custom_rules JSONB DEFAULT '[]'::jsonb,
    unit_id TEXT DEFAULT 'matriz',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Garantir que as colunas existam caso a tabela já tenha sido criada
ALTER TABLE public.financial_settings ADD COLUMN IF NOT EXISTS class_fees JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.financial_settings ADD COLUMN IF NOT EXISTS subject_fees JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.financial_settings ADD COLUMN IF NOT EXISTS period_fees JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.financial_settings ADD COLUMN IF NOT EXISTS custom_rules JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.financial_settings ADD COLUMN IF NOT EXISTS unit_id TEXT DEFAULT 'matriz';
ALTER TABLE public.financial_settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now());

-- Habilitar RLS e restringir acesso a usuários autenticados
ALTER TABLE public.financial_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public Access financial_settings" ON public.financial_settings;
DROP POLICY IF EXISTS "Authenticated Access financial_settings" ON public.financial_settings;
CREATE POLICY "Authenticated Access financial_settings" ON public.financial_settings FOR ALL TO authenticated USING (true) WITH CHECK (true);
REVOKE ALL ON TABLE public.financial_settings FROM anon;
GRANT ALL ON TABLE public.financial_settings TO authenticated, service_role;

-- Inserir configuração inicial padrão se ainda não existir
INSERT INTO public.financial_settings (id, default_monthly_fee, due_day, year_fees, course_fees, class_fees, subject_fees, period_fees, custom_rules)
VALUES (
    'current',
    100.00,
    10,
    '[]'::jsonb,
    '[]'::jsonb,
    '[]'::jsonb,
    '[]'::jsonb,
    '[]'::jsonb,
    '[]'::jsonb
)
ON CONFLICT (id) DO NOTHING;`;
  },

  /**
   * Invalida o cache em memória para forçar releitura real do banco (usado após restauração de backup).
   */
  invalidateCache(): void {
    cachedSettings = null;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.removeItem('cached_financial_settings');
      }
    } catch {}
  },

  /**
   * Carrega as configurações financeiras vigentes (memória -> Supabase / institution_settings -> localStorage -> Padrão).
   */
  async getSettings(): Promise<FinancialSettings> {
    if (cachedSettings) {
      return cachedSettings;
    }

    let localData: FinancialSettings | null = null;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = localStorage.getItem('cached_financial_settings');
        if (raw) {
          localData = JSON.parse(raw);
        }
      } catch (e) {
        console.warn('Erro ao ler cached_financial_settings:', e);
      }
    }

    if (!isSupabaseConfigured) {
      cachedSettings = localData || DEFAULT_FINANCIAL_SETTINGS;
      return cachedSettings;
    }

    let dbData: any = null;
    // 1. Tentar ler da tabela dedicada financial_settings
    try {
      const { data, error } = await supabase
        .from('financial_settings')
        .select('*')
        .eq('id', 'current')
        .maybeSingle();

      if (!error && data) {
        dbData = data;
      }
    } catch (err) {
      // Ignora erro se a tabela não existir no Supabase
    }

    // 2. Fallback persistente de alta confiabilidade: ler de institution_settings
    let instParsed: FinancialSettings | null = null;
    try {
      const { data: instData } = await supabase
        .from('institution_settings')
        .select('presentation_info')
        .limit(1)
        .maybeSingle();

      if (instData?.presentation_info) {
        instParsed = extractFinancialSettingsFromText(instData.presentation_info);
      }
    } catch (instErr) {
      console.warn('Aviso ao consultar configurações financeiras em institution_settings:', instErr);
    }

    // Mescla dados de forma inteligente priorizando o banco real
    const base = localData || DEFAULT_FINANCIAL_SETTINGS;
    const yearFees = Array.isArray(dbData?.year_fees)
      ? dbData.year_fees
      : Array.isArray(instParsed?.year_fees)
        ? instParsed.year_fees
        : (base.year_fees || []);

    const courseFees = Array.isArray(dbData?.course_fees)
      ? dbData.course_fees
      : Array.isArray(instParsed?.course_fees)
        ? instParsed.course_fees
        : (base.course_fees || []);

    const classFees = Array.isArray(dbData?.class_fees)
      ? dbData.class_fees
      : Array.isArray(instParsed?.class_fees)
        ? instParsed.class_fees
        : (base.class_fees || []);

    const subjectFees = Array.isArray(dbData?.subject_fees)
      ? dbData.subject_fees
      : Array.isArray(instParsed?.subject_fees)
        ? instParsed.subject_fees
        : (base.subject_fees || []);

    const periodFees = Array.isArray(dbData?.period_fees)
      ? dbData.period_fees
      : Array.isArray(instParsed?.period_fees)
        ? instParsed.period_fees
        : (base.period_fees || []);

    const customRules = Array.isArray(dbData?.custom_rules)
      ? dbData.custom_rules
      : Array.isArray(instParsed?.custom_rules)
        ? instParsed.custom_rules
        : (base.custom_rules || []);

    const pickPositiveNumber = (...values: unknown[]): number | undefined => {
      for (const v of values) {
        if (v !== null && v !== undefined && v !== '') {
          const n = Number(v);
          if (Number.isFinite(n) && n > 0) return n;
        }
      }
      return undefined;
    };

    const pickNonNegativeNumber = (...values: unknown[]): number | undefined => {
      for (const v of values) {
        if (v !== null && v !== undefined && v !== '') {
          const n = Number(v);
          if (Number.isFinite(n) && n >= 0) return n;
        }
      }
      return undefined;
    };

    const merged: FinancialSettings = {
      id: dbData?.id || instParsed?.id || 'current',
      default_monthly_fee: pickPositiveNumber(dbData?.default_monthly_fee, instParsed?.default_monthly_fee, base.default_monthly_fee) ?? 100,
      due_day: pickPositiveNumber(dbData?.due_day, instParsed?.due_day, base.due_day) ?? 10,
      late_fee_percentage: pickNonNegativeNumber(dbData?.late_fee_percentage, instParsed?.late_fee_percentage, base.late_fee_percentage) ?? 0,
      year_fees: yearFees,
      course_fees: courseFees,
      class_fees: classFees,
      subject_fees: subjectFees,
      period_fees: periodFees,
      custom_rules: customRules,
      unit_id: dbData?.unit_id || instParsed?.unit_id || base.unit_id || 'matriz',
      updated_at: dbData?.updated_at || instParsed?.updated_at || new Date().toISOString()
    };

    cachedSettings = merged;
    try { localStorage.setItem('cached_financial_settings', JSON.stringify(merged)); } catch {}
    return merged;
  },

  /**
   * Salva as configurações financeiras e propaga no banco, cache e storage.
   */
  async saveSettings(settings: FinancialSettings): Promise<void> {
    const toSave: FinancialSettings = {
      ...settings,
      id: 'current',
      updated_at: new Date().toISOString()
    };

    cachedSettings = toSave;
    try {
      localStorage.setItem('cached_financial_settings', JSON.stringify(toSave));
    } catch {}

    if (isSupabaseConfigured) {
      // 1. Persistir diretamente na tabela financial_settings (saveData faz poda segura se alguma coluna opcional não existir)
      try {
        const dbPayload: any = {
          id: 'current',
          default_monthly_fee: Number(toSave.default_monthly_fee) || 100,
          due_day: Number(toSave.due_day) || 10,
          late_fee_percentage: Number(toSave.late_fee_percentage) || 0,
          year_fees: Array.isArray(toSave.year_fees) ? toSave.year_fees : [],
          course_fees: Array.isArray(toSave.course_fees) ? toSave.course_fees : [],
          class_fees: Array.isArray(toSave.class_fees) ? toSave.class_fees : [],
          subject_fees: Array.isArray(toSave.subject_fees) ? toSave.subject_fees : [],
          period_fees: Array.isArray(toSave.period_fees) ? toSave.period_fees : [],
          custom_rules: Array.isArray(toSave.custom_rules) ? toSave.custom_rules : [],
          unit_id: toSave.unit_id || 'matriz',
          updated_at: toSave.updated_at
        };
        await saveData('financial_settings', 'current', dbPayload);
      } catch (err: any) {
        // Tabela pode não existir no schema cache, prossegue com institution_settings
      }

      // 2. Persistir a configuração COMPLETA (incluindo subject_fees, vigências, etc.) em institution_settings
      try {
        const { data: instData } = await supabase
          .from('institution_settings')
          .select('id, presentation_info')
          .limit(1)
          .maybeSingle();

        if (instData?.id) {
          const updatedText = replaceFinancialSettingsInText(instData.presentation_info || '', toSave);
          await supabase
            .from('institution_settings')
            .update({ presentation_info: updatedText })
            .eq('id', instData.id);
        }
      } catch (instErr: any) {
        console.warn('Aviso ao sincronizar configurações financeiras em institution_settings:', instErr);
      }

      // 3. Sincronizar apenas regras fixas (sem vigência futura) de turmas no metadata da turma
      const permanentClassFees = (toSave.class_fees || []).filter(cf => !cf.effective_year);
      if (permanentClassFees.length > 0) {
        try {
          for (const cf of permanentClassFees) {
            if (!cf.class_id || !Number(cf.amount)) continue;
            const { data: clsData } = await supabase
              .from('classes')
              .select('id, observations')
              .eq('id', cf.class_id)
              .maybeSingle();

            if (clsData) {
              let obs = clsData.observations || '';
              const match = obs.match(/\[METADATA:(\{[\s\S]*?\})\]/);
              let meta: any = {};
              if (match && match[1]) {
                try { meta = JSON.parse(match[1]); } catch {}
              }
              meta.monthly_fee = Number(cf.amount);
              const newMetaStr = `[METADATA:${JSON.stringify(meta)}]`;
              if (match) {
                obs = obs.replace(/\[METADATA:\{[\s\S]*?\}\]/, newMetaStr);
              } else {
                obs = (obs ? obs + '\n' : '') + newMetaStr;
              }
              await supabase
                .from('classes')
                .update({ observations: obs })
                .eq('id', clsData.id);
            }
          }
        } catch (clsErr) {
          console.warn('Aviso ao sincronizar mensalidades das turmas:', clsErr);
        }
      }

      // 4. Sincronizar apenas regras fixas (sem vigência futura) de disciplinas no metadata da disciplina
      const permanentSubjectFees = (toSave.subject_fees || []).filter(sf => !sf.effective_year);
      if (permanentSubjectFees.length > 0) {
        try {
          for (const sf of permanentSubjectFees) {
            if (!sf.subject_id || !Number(sf.amount)) continue;
            const { data: subData } = await supabase
              .from('subjects')
              .select('id, program_content')
              .eq('id', sf.subject_id)
              .maybeSingle();

            if (subData) {
              let pc = subData.program_content || '';
              const match = pc.match(/\[METADATA:(\{[\s\S]*?\})\]/);
              let meta: any = {};
              if (match && match[1]) {
                try { meta = JSON.parse(match[1]); } catch {}
              }
              meta.monthly_fee = Number(sf.amount);
              const newMetaStr = `[METADATA:${JSON.stringify(meta)}]`;
              if (match) {
                pc = pc.replace(/\[METADATA:\{[\s\S]*?\}\]/, newMetaStr);
              } else {
                pc = (pc ? pc + '\n' : '') + newMetaStr;
              }
              await supabase
                .from('subjects')
                .update({ program_content: pc })
                .eq('id', subData.id);
            }
          }
        } catch (subErr) {
          console.warn('Aviso ao sincronizar mensalidades das disciplinas:', subErr);
        }
      }
    }

    // Dispara evento para atualização imediata de telas abertas
    try {
      window.dispatchEvent(new CustomEvent('financial_settings_updated', { detail: toSave }));
    } catch {}
  },

  /**
   * Resolve o valor oficial da contribuição mensal para uma competência (Mês/Ano) específica,
   * respeitando a hierarquia cronológica (vigência <= competência alvo):
   * 1. Definição específica para a Turma (class_fees por vigência <= competência, ou monthly_fee no cadastro da Turma)
   * 2. Definição específica para a Disciplina (subject_fees por vigência <= competência, ou monthly_fee na Disciplina)
   * 3. Definição específica para o Curso (course_fees por vigência <= competência)
   * 4. Linha do tempo geral por Competência (year_fees: regra mais recente com início <= Mês/Ano alvo)
   * 5. Mensalidade padrão global institucional (default_monthly_fee)
   */
  resolveFee(
    params: FeeResolveParams,
    settings?: FinancialSettings | null
  ): number {
    const config = settings || cachedSettings || DEFAULT_FINANCIAL_SETTINGS;
    const fallbackDefault = Number(config.default_monthly_fee) || 100;

    const studentClass = params.studentClass;
    const targetYearNum = Number(
      params.year ||
      studentClass?.start_year ||
      (studentClass?.name ? studentClass.name.match(/\b(20\d\d)\b/)?.[1] : null) ||
      new Date().getFullYear()
    );
    const targetMonthNum = normalizeCompetenceMonth(params.month, targetYearNum);
    const targetKey = toCompetenceKey(targetYearNum, targetMonthNum);

    const classId = params.classId || studentClass?.id || params.student?.class_id || '';
    const cleanClsName = cleanString(params.className || studentClass?.name);

    // -------------------------------------------------------------------------
    // 1. DEFINIÇÃO ESPECÍFICA PARA A TURMA (com suporte a vigência por Mês/Ano)
    // -------------------------------------------------------------------------
    if (config.class_fees && config.class_fees.length > 0 && (classId || cleanClsName)) {
      const classMatch = pickLatestChronologicalRule(
        config.class_fees,
        (cf) => {
          if (classId && cf.class_id && cf.class_id === classId) return true;
          if (cleanClsName && cf.class_name) {
            const cfClean = cleanString(cf.class_name);
            if (cfClean === cleanClsName || cleanClsName.includes(cfClean) || cfClean.includes(cleanClsName)) return true;
          }
          return false;
        },
        (cf) => cf.effective_year,
        (cf) => cf.effective_month,
        targetKey
      );

      if (classMatch && Number(classMatch.amount) > 0) {
        return Number(classMatch.amount);
      }
    }

    // Fallback para mensalidade definida diretamente no cadastro da Turma
    if (studentClass) {
      if (studentClass.monthly_fee !== undefined && studentClass.monthly_fee !== null && Number(studentClass.monthly_fee) > 0) {
        return Number(studentClass.monthly_fee);
      }

      if (studentClass.observations) {
        try {
          const match = String(studentClass.observations).match(/\[METADATA:(\{[\s\S]*?\})\]/);
          if (match && match[1]) {
            const meta = JSON.parse(match[1]);
            if (meta.monthly_fee !== undefined && meta.monthly_fee !== null && Number(meta.monthly_fee) > 0) {
              return Number(meta.monthly_fee);
            }
          }
        } catch {}
      }
    }

    // Legado: verificar se regra de turma foi gravada em course_fees
    if (config.course_fees && config.course_fees.length > 0 && (classId || cleanClsName)) {
      const matchInCourseFees = pickLatestChronologicalRule(
        config.course_fees,
        (cf) => {
          if (classId && cf.course_id === classId) return true;
          if (cleanClsName && cf.course_name) {
            const cfClean = cleanString(cf.course_name);
            if (cfClean === cleanClsName || cleanClsName.includes(cfClean) || cfClean.includes(cleanClsName)) return true;
          }
          return false;
        },
        (cf) => cf.effective_year,
        (cf) => cf.effective_month,
        targetKey
      );

      if (matchInCourseFees && Number(matchInCourseFees.amount) > 0) {
        return Number(matchInCourseFees.amount);
      }
    }

    // -------------------------------------------------------------------------
    // 2. DEFINIÇÃO ESPECÍFICA PARA A DISCIPLINA (Subject)
    // -------------------------------------------------------------------------
    const targetSubjectId = params.subjectId || params.subject?.id || studentClass?.subject_id || '';
    const cleanSubjName = cleanString(params.subjectName || params.subject?.name);
    const classSubjectIds: string[] = Array.isArray(studentClass?.subject_ids)
      ? studentClass.subject_ids
      : (studentClass?.subject_id ? [studentClass.subject_id] : []);

    if (config.subject_fees && config.subject_fees.length > 0 && (targetSubjectId || cleanSubjName || classSubjectIds.length > 0)) {
      const subjectMatch = pickLatestChronologicalRule(
        config.subject_fees,
        (sf) => {
          if (targetSubjectId && sf.subject_id && sf.subject_id === targetSubjectId) return true;
          if (classSubjectIds.length > 0 && sf.subject_id && classSubjectIds.includes(sf.subject_id)) return true;
          if (cleanSubjName && sf.subject_name) {
            const sfClean = cleanString(sf.subject_name);
            if (sfClean === cleanSubjName || cleanSubjName.includes(sfClean) || sfClean.includes(cleanSubjName)) return true;
          }
          return false;
        },
        (sf) => sf.effective_year,
        (sf) => sf.effective_month,
        targetKey
      );

      if (subjectMatch && Number(subjectMatch.amount) > 0) {
        return Number(subjectMatch.amount);
      }
    }

    // Fallback para mensalidade definida diretamente no cadastro da Disciplina
    if (params.subject) {
      if (params.subject.monthly_fee !== undefined && params.subject.monthly_fee !== null && Number(params.subject.monthly_fee) > 0) {
        return Number(params.subject.monthly_fee);
      }
      const subContent = params.subject.program_content || params.subject.observations;
      if (subContent) {
        try {
          const match = String(subContent).match(/\[METADATA:(\{[\s\S]*?\})\]/);
          if (match && match[1]) {
            const meta = JSON.parse(match[1]);
            if (meta.monthly_fee !== undefined && meta.monthly_fee !== null && Number(meta.monthly_fee) > 0) {
              return Number(meta.monthly_fee);
            }
          }
        } catch {}
      }
    }

    // -------------------------------------------------------------------------
    // 3. DEFINIÇÃO ESPECÍFICA PARA O CURSO (course_fees)
    // -------------------------------------------------------------------------
    const detectedCourse = studentClass ? detectCourseFromClass(studentClass) : '';
    const cleanCrsName = cleanString(
      params.courseName ||
      studentClass?.course ||
      params.student?.course ||
      detectedCourse
    );

    const targetCourseId = params.courseId || (studentClass as any)?.course_id || '';

    if (config.course_fees && config.course_fees.length > 0 && (cleanCrsName || targetCourseId || cleanClsName)) {
      const courseMatch = pickLatestChronologicalRule(
        config.course_fees,
        (cf) => {
          if (targetCourseId && cf.course_id && cf.course_id === targetCourseId) return true;
          if (!cf.course_name) return false;

          const cfClean = cleanString(cf.course_name);
          if (cleanCrsName && (cfClean === cleanCrsName || cleanCrsName.includes(cfClean) || cfClean.includes(cleanCrsName))) {
            return true;
          }

          if (cleanClsName && (cleanClsName.includes(cfClean) || cfClean.includes(cleanClsName))) {
            return true;
          }

          return false;
        },
        (cf) => cf.effective_year,
        (cf) => cf.effective_month,
        targetKey
      );

      if (courseMatch && Number(courseMatch.amount) > 0) {
        return Number(courseMatch.amount);
      }
    }

    // -------------------------------------------------------------------------
    // 4. REGRA GERAL POR VIGÊNCIA CRONOLÓGICA (year_fees com ano + mês)
    // -------------------------------------------------------------------------
    if (config.year_fees && config.year_fees.length > 0 && targetYearNum) {
      const yearMatch = pickLatestChronologicalRule(
        config.year_fees,
        () => true,
        (yf) => Number(yf.year),
        (yf) => Number(yf.month) || 1,
        targetKey
      );

      if (yearMatch && Number(yearMatch.amount) > 0) {
        return Number(yearMatch.amount);
      }
    }

    // -------------------------------------------------------------------------
    // 5. Fallback institucional global (default_monthly_fee)
    // -------------------------------------------------------------------------
    return fallbackDefault;
  },

  /**
   * Resolve o valor mês a mês para uma lista de competências dentro do mesmo ano,
   * retornando o somatório exato e o mapa por mês.
   */
  resolveMonthlyBreakdown(
    months: number[],
    baseParams: Omit<FeeResolveParams, 'month'>,
    settings?: FinancialSettings | null
  ): { total: number; byMonth: Record<number, number> } {
    const byMonth: Record<number, number> = {};
    let total = 0;

    for (const m of months) {
      const fee = this.resolveFee({ ...baseParams, month: m }, settings);
      byMonth[m] = fee;
      total += fee;
    }

    return { total, byMonth };
  }
};
