import { supabase, fetchRecursive, isSupabaseConfigured, fetchWithTimeout, isDbConnected, connectionError, isJwtOrTokenError, clearCorruptedAuthTokens } from './supabase';
import { detectCourseFromClass, normalizeSearchString, normalizeRegistrationNumber } from './utils';
import { academicSecurityService } from '../services/academicSecurityService';
import { DEFAULT_OFFICIAL_INSTITUTION_NAME, sanitizeInstitutionSettings } from './institutionIdentity';

// Auto-purga de caches locais residuais para garantir operação 100% direta no banco de dados real
export const clearAllDatabaseFallbacks = () => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (
        key && 
        (
          key.startsWith('db_fallback_') || 
          key.startsWith('cached_institution_settings') || 
          key.startsWith('app_local_units_') || 
          key.startsWith('academic_settings_') ||
          key === 'inst_admission_norms' || 
          key === 'inst_presentation_info'
        )
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  } catch (e) {}
};

// Executa na inicialização do módulo
clearAllDatabaseFallbacks();

export const deleteLocalItem = (_collectionName: string, _id: string) => {};

// Helper to handle Errors
export interface DbErrorInfo {
  error: string;
  operationType: 'create' | 'update' | 'delete' | 'list' | 'get' | 'write';
  path: string | null;
  authInfo: {
    userId: string | null;
    email: string | null;
  }
}

export function handleDbError(error: any, operation: any, path: string | null = null): never {
  const info: DbErrorInfo = {
    error: error.message || 'Unknown error',
    operationType: operation,
    path,
    authInfo: {
      userId: null,
      email: null,
    }
  };
  
  throw new Error(JSON.stringify(info));
}

export const isMissingTableError = (err: any): boolean => {
  if (!err) return false;
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST106' ||
    msg.includes('could not find the table') ||
    (msg.includes('schema cache') && msg.includes('table')) ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
};

export const formatMissingTableMessage = (collectionName: string): string =>
  `Tabela "${collectionName}" ainda não existe no Supabase. Acesse Configurações → Base de Dados & SQL, copie e execute o Script de Correção (ou Script Mestre) no SQL Editor do Supabase e clique em Atualizar.`;

/**
 * Busca direta e sem cache de todos os registros de uma coleção no Supabase.
 * Tanto o ambiente de desenvolvimento quanto o publicado leem e escrevem
 * diretamente na mesma base de dados real.
 */
export const fetchAll = async (collectionName: string, select = '*', orderCol = 'created_at', ascending = false) => {
  let effectiveOrderCol = orderCol;
  if (orderCol === 'created_at') {
    const tablesWithoutCreatedAt = ['academic_parameters', 'academic_settings', 'institution_settings', 'financial_settings'];
    if (tablesWithoutCreatedAt.includes(collectionName)) {
      effectiveOrderCol = '';
    }
  }

  if (!isSupabaseConfigured) {
    console.warn(`[Supabase] Supabase não configurado ao buscar lista em ${collectionName}.`);
    return [];
  }

  try {
    const sbData = await fetchRecursive(collectionName, { 
      select, 
      orderCol: effectiveOrderCol, 
      ascending, 
      timeoutMs: 30000 
    });

    if (Array.isArray(sbData)) {
      return collectionName === 'institution_settings'
        ? sbData.map((row: any) => sanitizeInstitutionSettings(row))
        : sbData;
    }
    return [];
  } catch (err: any) {
    if (isJwtOrTokenError(err)) {
      console.warn(`[Supabase Fetch] Token/JWT dessincronizado em ${collectionName}. Limpando credenciais locais.`);
      clearCorruptedAuthTokens();
      supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      return [];
    }

    // Se o erro for de coluna inexistente ao ordenar por created_at ou orderCol, tenta sem ordenação
    if (effectiveOrderCol && err?.message && (err.message.includes('column') || err.message.includes('order'))) {
      try {
        const retryData = await fetchRecursive(collectionName, { select, orderCol: '', ascending, timeoutMs: 30000 });
        if (Array.isArray(retryData)) {
          return collectionName === 'institution_settings'
            ? retryData.map((row: any) => sanitizeInstitutionSettings(row))
            : retryData;
        }
      } catch (retryErr) {}
    }

    if (isMissingTableError(err)) {
      console.warn(`[Supabase] Tabela "${collectionName}" ainda não existe no banco (execute o script SQL em Configurações → Base de Dados).`);
      return [];
    }

    const errorMsg = err?.message || String(err || '');
    if (err?.isTimeout || errorMsg.includes('TIMEOUT') || errorMsg.includes('Operação lenta') || errorMsg.includes('sem resposta')) {
      console.warn(`[Supabase] Timeout ao buscar lista em ${collectionName}. Continuando com dados em cache/vazios.`);
      return [];
    }

    console.error(`[Supabase] Erro ao buscar lista em ${collectionName}:`, errorMsg);
    return [];
  }
};

/**
 * Busca direta de um único documento no Supabase por ID.
 */
export const fetchById = async (collectionName: string, id: string, timeoutMs = 20000) => {
  if (!id) return null;
  if (!isSupabaseConfigured) return null;

  try {
    const result = await fetchWithTimeout(
      () => supabase
        .from(collectionName)
        .select('*')
        .eq('id', id)
        .maybeSingle(),
      timeoutMs
    );

    if (result?.error) {
      if (result.error.code === 'PGRST116') return null;
      throw result.error;
    }
    return result?.data || null;
  } catch (err: any) {
    if (isJwtOrTokenError(err)) {
      console.warn(`[Supabase Fetch] Token/JWT dessincronizado ao buscar ID ${id} em ${collectionName}. Limpando credenciais locais.`);
      clearCorruptedAuthTokens();
      supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      return null;
    }

    if (isMissingTableError(err)) {
      console.warn(`[Supabase] Tabela "${collectionName}" ainda não existe no banco ao buscar ID "${id}".`);
      return null;
    }

    const errorMsg = err?.message || String(err || '');
    if (err?.isTimeout || errorMsg.includes('TIMEOUT') || errorMsg.includes('Operação lenta') || errorMsg.includes('sem resposta')) {
      console.warn(`[Supabase] Timeout ao buscar ID "${id}" em ${collectionName}. Continuando com dados locais/cache.`);
      return null;
    }

    console.error(`[Supabase] Erro ao buscar ID em ${collectionName}:`, errorMsg);
    return null;
  }
};

/**
 * Busca direta com filtros no Supabase.
 */
export const fetchQuery = async (
  collectionName: string, 
  fieldOrFilters: string | { field: string; operator: string; value: any }[], 
  operator?: string, 
  value?: any
) => {
  if (!isSupabaseConfigured) return [];

  try {
    const buildQuery = (from: number, to: number) => {
      let queryBuilder = supabase.from(collectionName).select('*');
      
      if (Array.isArray(fieldOrFilters)) {
        fieldOrFilters.forEach(filter => {
          const op = filter.operator === '==' ? 'eq' : filter.operator;
          if (op === 'eq') queryBuilder = queryBuilder.eq(filter.field, filter.value);
          else if (op === 'is') queryBuilder = queryBuilder.is(filter.field, filter.value);
          else if (op === '>=') queryBuilder = queryBuilder.gte(filter.field, filter.value);
          else if (op === '<=') queryBuilder = queryBuilder.lte(filter.field, filter.value);
          else if (op === 'in') queryBuilder = queryBuilder.in(filter.field, filter.value);
          else if (op === '!=') queryBuilder = queryBuilder.neq(filter.field, filter.value);
          else if (op === 'array-contains') queryBuilder = queryBuilder.contains(filter.field, [filter.value]);
          else if (op === 'like') queryBuilder = queryBuilder.like(filter.field, filter.value);
          else if (op === 'ilike') queryBuilder = queryBuilder.ilike(filter.field, filter.value);
        });
      } else if (typeof fieldOrFilters === 'string' && operator) {
        const op = operator === '==' ? 'eq' : operator;
        if (op === 'eq') queryBuilder = queryBuilder.eq(fieldOrFilters, value);
        else if (op === '>=') queryBuilder = queryBuilder.gte(fieldOrFilters, value);
        else if (op === '<=') queryBuilder = queryBuilder.lte(fieldOrFilters, value);
        else if (op === 'in') queryBuilder = queryBuilder.in(fieldOrFilters, value);
        else if (op === 'like') queryBuilder = queryBuilder.like(fieldOrFilters, value);
        else if (op === 'ilike') queryBuilder = queryBuilder.ilike(fieldOrFilters, value);
      }
      return queryBuilder.range(from, to);
    };

    const step = 1000;
    let from = 0;
    let allRows: any[] = [];
    for (let page = 0; page < 25; page++) {
      const result = await fetchWithTimeout(() => buildQuery(from, from + step - 1));
      if (result?.error) throw result.error;
      const chunk = result?.data || [];
      allRows = allRows.length === 0 ? chunk : [...allRows, ...chunk];
      if (chunk.length < step) break;
      from += step;
    }
    return allRows;
  } catch (err: any) {
    if (isJwtOrTokenError(err)) {
      console.warn(`[Supabase Fetch] Token/JWT dessincronizado ao executar query em ${collectionName}. Limpando credenciais locais.`);
      clearCorruptedAuthTokens();
      supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      return [];
    }

    if (isMissingTableError(err)) {
      console.warn(`[Supabase] Tabela "${collectionName}" ainda não existe no banco ao executar query.`);
      return [];
    }

    const errorMsg = err?.message || String(err || '');
    if (err?.isTimeout || errorMsg.includes('TIMEOUT') || errorMsg.includes('Operação lenta') || errorMsg.includes('sem resposta')) {
      console.warn(`[Supabase] Timeout ao executar query em ${collectionName}. Retornando lista vazia.`);
      return [];
    }

    console.error(`[Supabase] Erro ao executar query em ${collectionName}:`, errorMsg);
    return [];
  }
};

/**
 * Contagem direta de registros no Supabase.
 */
export const fetchCount = async (collectionName: string, status?: string) => {
  if (!isSupabaseConfigured) return 0;

  try {
    const buildCountQuery = () => {
      let q = supabase.from(collectionName).select('*', { count: 'exact', head: true });
      if (status === 'Ativo') {
        q = q.or('status.eq.Ativo,status.is.null');
      } else if (status) {
        q = q.eq('status', status);
      }
      return q;
    };
    
    const result = await fetchWithTimeout(buildCountQuery);
    if (result?.error) throw result.error;
    
    return result?.count || 0;
  } catch (err: any) {
    if (isMissingTableError(err)) {
      console.warn(`[Supabase] Tabela "${collectionName}" ainda não existe no banco ao contar registros.`);
      return 0;
    }

    const errorMsg = err?.message || String(err || '');
    if (err?.isTimeout || errorMsg.includes('TIMEOUT') || errorMsg.includes('Operação lenta') || errorMsg.includes('sem resposta')) {
      console.warn(`[Supabase] Timeout ao contar em ${collectionName}. Retornando contagem 0.`);
      return 0;
    }

    console.error(`[Supabase] Erro ao contar em ${collectionName}:`, errorMsg);
    return 0;
  }
};

/**
 * Verifica se o usuário ativo possui o perfil Assistente.
 * Conforme a diretriz de governança do sistema: é vedado ao assistente a exclusão de qualquer registro,
 * podendo este perfil no máximo inativar ou desabilitar registros.
 */
export const isAssistantUserBlockedFromDelete = (): boolean => {
  try {
    const raw = localStorage.getItem('current_user_profile') || sessionStorage.getItem('current_user_profile');
    if (raw) {
      const p = JSON.parse(raw);
      if (p?.role === 'assistente') {
        return true;
      }
    }
  } catch {}
  return false;
};

/**
 * Exclusão de múltiplos registros via query diretamente no Supabase.
 */
export const deleteQuery = async (collectionName: string, filters: { field: string; operator: string; value: any }[]) => {
  if (isAssistantUserBlockedFromDelete()) {
    console.warn(`[deleteQuery] Tentativa de exclusão bloqueada na coleção "${collectionName}". O perfil de Assistente é vedado de excluir registros.`);
    throw new Error('Ação não permitida: O perfil de Assistente não possui autorização para exclusão de registros. É permitido apenas inativar ou desabilitar o registro.');
  }
  if (!isSupabaseConfigured) return;

  try {
    let queryBuilder = supabase.from(collectionName).delete();
    
    filters.forEach(filter => {
      const op = filter.operator === '==' ? 'eq' : filter.operator;
      if (op === 'eq') queryBuilder = queryBuilder.eq(filter.field, filter.value);
      else if (op === '>=') queryBuilder = queryBuilder.gte(filter.field, filter.value);
      else if (op === '<=') queryBuilder = queryBuilder.lte(filter.field, filter.value);
      else if (op === 'in') queryBuilder = queryBuilder.in(filter.field, filter.value);
      else if (op === 'like') queryBuilder = queryBuilder.like(filter.field, filter.value);
      else if (op === 'ilike') queryBuilder = queryBuilder.ilike(filter.field, filter.value);
      else if (op === 'is') queryBuilder = queryBuilder.is(filter.field, filter.value);
    });
    
    const { error } = await queryBuilder;
    if (error) throw error;
  } catch (err: any) {
    console.error(`[deleteQuery] Erro em "${collectionName}":`, err.message);
    throw err;
  }
};

/**
 * Wait utility
 */
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Salva dados diretamente no Supabase via Upsert real.
 * Não salva em cache local ou no navegador para garantir paridade total entre Dev e Produção.
 */
export const saveData = async (collectionName: string, id: string | undefined, data: any, timeoutMs = 30000): Promise<string> => {
  const finalId = id || data.id || crypto.randomUUID();
  let payload = { ...data, id: finalId };
  if (collectionName === 'students' && payload.registration_number !== undefined && payload.registration_number !== null) {
    const normalizedReg = normalizeRegistrationNumber(payload.registration_number);
    payload.registration_number = normalizedReg || null;
  }

  if (!isSupabaseConfigured) {
    throw new Error(`[Supabase] Supabase não configurado. Impossível salvar em ${collectionName}.`);
  }

  let columnPrunes = 0;
  const maxColumnPrunes = 25;
  let networkAttempts = 0;
  const maxNetworkAttempts = 3;
  let lastError: any = null;
  
  while (columnPrunes < maxColumnPrunes && networkAttempts < maxNetworkAttempts) {
    try {
      let result: any;
      if (id) {
        // Tentativa de UPDATE quando id fornecido (atualização de registro existente).
        // O UPDATE no PostgreSQL atua apenas nas colunas passadas, evitando disparar
        // restrições NOT NULL sobre colunas obrigatórias não incluídas em atualizações parciais.
        const updatePayload = { ...payload };
        delete (updatePayload as any).id;

        result = await fetchWithTimeout(
          () => supabase.from(collectionName).update(updatePayload).eq('id', id).select('id'),
          timeoutMs
        );

        // Se o registro não existia no banco (0 linhas afetadas) e não houve erro, realiza upsert completo
        if (!result?.error && (!result?.data || (Array.isArray(result.data) && result.data.length === 0))) {
          result = await fetchWithTimeout(() => supabase.from(collectionName).upsert(payload), timeoutMs);
        }
      } else {
        result = await fetchWithTimeout(() => supabase.from(collectionName).upsert(payload), timeoutMs);
      }
      
      if (result?.error) {
        const errorVal = result.error;
        const errorMsg = (typeof errorVal === 'object' && errorVal !== null) 
          ? (errorVal.message || String(errorVal)) 
          : String(errorVal);

        const errorMsgLower = errorMsg.toLowerCase();
        lastError = errorVal;

        // Tratamento de coluna ainda não criada no banco para permitir salvamento do restante dos dados
        const isMissingCol = 
          errorMsgLower.includes('column') && 
          (errorMsgLower.includes('not found') || 
           errorMsgLower.includes('schema cache') || 
           errorMsgLower.includes('does not exist') ||
           errorMsgLower.includes('missing') ||
           errorMsgLower.includes('pgrst204'));

        if (isMissingCol) {
          const match = errorMsg.match(/['"](.+?)['"] column/) || 
                        errorMsg.match(/column ['"](.+?)['"]/) ||
                        errorMsg.match(/column (.+?) of/) ||
                        errorMsg.match(/column (.+?) not found/) ||
                        errorMsg.match(/property ['"](.+?)['"] not found/) ||
                        errorMsg.match(/column (.+?) in the schema cache/);
          
          if (match && match[1]) {
            const missingCol = match[1].replace(/['"]/g, '').trim();
            console.warn(`[Supabase] Removendo coluna inexistente "${missingCol}" de "${collectionName}" para persistir no banco real.`);
            
            // PRESERVAÇÃO CRÍTICA DE UNIDADE: Se a coluna unit_id não existe na tabela,
            // preserva o valor de unit_id em observations para garantir isolamento por polo/filial
            if (missingCol === 'unit_id' && (payload as any).unit_id) {
              const unitVal = (payload as any).unit_id;
              const currentObs = (payload as any).observations || '';
              if (!currentObs.includes('[UNIT_ID:')) {
                (payload as any).observations = `${currentObs} [UNIT_ID:${unitVal}]`.trim();
              }
            }

            delete (payload as any)[missingCol];
            columnPrunes++;
            continue; 
          } else if (errorMsgLower.includes('updated_at')) {
            console.warn(`[Supabase] Forçando remoção de "updated_at" de "${collectionName}".`);
            delete (payload as any).updated_at;
            columnPrunes++;
            continue;
          }
        }
        
        throw errorVal;
      }
      
      // Upsert succeeded!
      return finalId;
    } catch (innerErr: any) {
      lastError = innerErr;
      if (isMissingTableError(innerErr)) {
        const friendlyMsg = formatMissingTableMessage(collectionName);
        console.warn(`[saveData] ${friendlyMsg}`);
        throw new Error(friendlyMsg);
      }
      const errMsg = innerErr?.message || String(innerErr);
      const isColErr = errMsg.toLowerCase().includes('column') && 
        (errMsg.toLowerCase().includes('not found') || errMsg.toLowerCase().includes('schema cache') || errMsg.toLowerCase().includes('does not exist') || errMsg.toLowerCase().includes('pgrst204'));
      
      if (!isColErr) {
        networkAttempts++;
        if (networkAttempts >= maxNetworkAttempts) {
          console.error(`[saveData] Erro de rede/banco ao salvar no Supabase em "${collectionName}":`, errMsg);
          throw innerErr;
        }
        await wait(600 * networkAttempts);
      }
    }
  }

  // Se o loop finalizou sem retornar sucesso, NUNCA retorne silenciosamente um ID falso
  if (isMissingTableError(lastError)) {
    const friendlyMsg = formatMissingTableMessage(collectionName);
    console.warn(`[saveData] ${friendlyMsg}`);
    throw new Error(friendlyMsg);
  }
  console.error(`[saveData] Falha ao persistir em "${collectionName}". Último erro:`, lastError?.message || lastError);
  throw lastError || new Error(`Não foi possível salvar o registro em "${collectionName}". Verifique a conexão.`);
};

/**
 * Salva lote diretamente no Supabase via Upsert real sem armazenamento local.
 */
export const saveBatch = async (collectionName: string, items: any[], timeoutMs = 30000) => {
  if (!items || items.length === 0) return [];
  if (!isSupabaseConfigured) {
    throw new Error(`[Supabase] Supabase não configurado. Impossível salvar lote em ${collectionName}.`);
  }

  const currentYear = new Date().getFullYear();
  let nextStudentSeq = 0;
  const usedRegNumbers = new Set<string>();

  if (collectionName === 'students') {
    const needsFallbackReg = items.some((item) => {
      const regNum = item?.registration_number ? String(item.registration_number).trim() : '';
      return !regNum || regNum === 'null' || regNum === 'undefined';
    });

    items.forEach((item) => {
      const regNum = item?.registration_number ? String(item.registration_number).trim() : '';
      if (regNum && regNum !== 'null' && regNum !== 'undefined') {
        const normalized = normalizeRegistrationNumber(regNum);
        usedRegNumbers.add(normalized);
        const match = normalized.match(/^(\d+)\/(\d{4})$/);
        if (match && Number(match[2]) === currentYear) {
          const seq = parseInt(match[1], 10);
          if (!isNaN(seq) && seq > nextStudentSeq) nextStudentSeq = seq;
        }
      }
    });

    if (needsFallbackReg) {
      try {
        const { data: existingRegs } = await fetchWithTimeout(
          () => supabase.from('students').select('registration_number'),
          timeoutMs
        );
        (existingRegs || []).forEach((row: any) => {
          const raw = row?.registration_number ? String(row.registration_number).trim() : '';
          if (!raw) return;
          const normalized = normalizeRegistrationNumber(raw);
          usedRegNumbers.add(normalized);
          const match = normalized.match(/^(\d+)\/(\d{4})$/);
          if (match && Number(match[2]) === currentYear) {
            const seq = parseInt(match[1], 10);
            if (!isNaN(seq) && seq > nextStudentSeq) nextStudentSeq = seq;
          }
        });
      } catch (seqErr) {
        console.warn('[Supabase] Falha ao consultar maior RA existente antes de saveBatch:', seqErr);
      }
    }
  }

  const nextAvailableReg = () => {
    let candidate = '';
    do {
      nextStudentSeq += 1;
      candidate = `${String(nextStudentSeq).padStart(6, '0')}/${currentYear}`;
    } while (usedRegNumbers.has(candidate));
    usedRegNumbers.add(candidate);
    return candidate;
  };

  let payloads = items.map((item) => {
    const p = {
      ...item,
      id: item.id || crypto.randomUUID()
    };
    if (collectionName === 'students') {
      const regNum = p.registration_number ? String(p.registration_number).trim() : '';
      if (!regNum || regNum === 'null' || regNum === 'undefined') {
        p.registration_number = nextAvailableReg();
      } else {
        p.registration_number = normalizeRegistrationNumber(regNum);
      }
    }
    return p;
  });

  let columnPrunes = 0;
  const maxColumnPrunes = 25;
  let networkAttempts = 0;
  const maxNetworkAttempts = 3;
  let lastError: any = null;

  while (columnPrunes < maxColumnPrunes && networkAttempts < maxNetworkAttempts) {
    try {
      const result = await fetchWithTimeout(() => supabase.from(collectionName).upsert(payloads), timeoutMs);
      
      if (result?.error) {
        const errorVal = result.error;
        const errorMsg = (typeof errorVal === 'object' && errorVal !== null) 
          ? (errorVal.message || String(errorVal)) 
          : String(errorVal);

        const errorMsgLower = errorMsg.toLowerCase();
        lastError = errorVal;

        // Fallback para constraint de registration_number em students
        if (collectionName === 'students' && errorMsgLower.includes('registration_number') && errorMsgLower.includes('not-null')) {
          console.warn(`[Supabase] Corrigindo registration_number ausente em lote de "${collectionName}".`);
          payloads = payloads.map((p: any) => {
            const reg = p.registration_number ? String(p.registration_number).trim() : '';
            return {
              ...p,
              registration_number: (!reg || reg === 'null' || reg === 'undefined')
                ? nextAvailableReg()
                : normalizeRegistrationNumber(reg)
            };
          });
          columnPrunes++;
          continue;
        }

        // Missing column fallback
        const isMissingCol = errorMsgLower.includes('column') && 
                            (errorMsg.includes('not found') || 
                             errorMsg.includes('schema cache') || 
                             errorMsg.includes('does not exist') ||
                             errorMsg.includes('missing') ||
                             errorMsg.includes('pgrst204'));

        if (isMissingCol) {
          const match = errorMsg.match(/['"](.+?)['"] column/) || 
                        errorMsg.match(/column ['"](.+?)['"]/) ||
                        errorMsg.match(/column (.+?) of/) ||
                        errorMsg.match(/column (.+?) not found/) ||
                        errorMsg.match(/property ['"](.+?)['"] not found/) ||
                        errorMsg.match(/column (.+?) in the schema cache/);
          
          if (match && match[1]) {
            const missingCol = match[1].replace(/['"]/g, '').trim();
            console.warn(`[Supabase] Removendo coluna inexistente "${missingCol}" de lote em "${collectionName}".`);
            payloads = payloads.map((p: any) => {
              const newP = { ...p };
              if (missingCol === 'unit_id' && newP.unit_id) {
                const currentObs = newP.observations || '';
                if (!currentObs.includes('[UNIT_ID:')) {
                  newP.observations = `${currentObs} [UNIT_ID:${newP.unit_id}]`.trim();
                }
              }
              delete newP[missingCol];
              return newP;
            });
            columnPrunes++;
            continue; 
          } else if (errorMsgLower.includes('updated_at')) {
            console.warn(`[Supabase] Removendo "updated_at" de lote em "${collectionName}".`);
            payloads = payloads.map((p: any) => {
              const newP = { ...p };
              delete newP.updated_at;
              return newP;
            });
            columnPrunes++;
            continue;
          }
        }
        
        throw errorVal;
      }
      
      return payloads.map(p => p.id);
    } catch (innerErr: any) {
      lastError = innerErr;
      if (isMissingTableError(innerErr)) {
        const friendlyMsg = formatMissingTableMessage(collectionName);
        console.warn(`[saveBatch] ${friendlyMsg}`);
        throw new Error(friendlyMsg);
      }
      const errMsg = innerErr?.message || String(innerErr);
      const isColErr = errMsg.toLowerCase().includes('column') && 
        (errMsg.toLowerCase().includes('not found') || errMsg.toLowerCase().includes('schema cache') || errMsg.toLowerCase().includes('does not exist') || errMsg.toLowerCase().includes('pgrst204'));
      
      if (!isColErr) {
        networkAttempts++;
        if (networkAttempts >= maxNetworkAttempts) {
          console.error(`[saveBatch] Erro ao salvar lote no Supabase em "${collectionName}":`, errMsg);
          throw innerErr;
        }
        await wait(600 * networkAttempts);
      }
    }
  }

  if (isMissingTableError(lastError)) {
    const friendlyMsg = formatMissingTableMessage(collectionName);
    console.warn(`[saveBatch] ${friendlyMsg}`);
    throw new Error(friendlyMsg);
  }
  console.error(`[saveBatch] Falha ao persistir lote em "${collectionName}". Último erro:`, lastError?.message || lastError);
  throw lastError || new Error(`Não foi possível salvar o lote em "${collectionName}".`);
};

/**
 * Exclui diretamente do Supabase garantindo integridade relacional.
 */
export const deleteData = async (collectionName: string, id: string) => {
  if (!id) return;
  if (isAssistantUserBlockedFromDelete()) {
    console.warn(`[deleteData] Tentativa de exclusão bloqueada na coleção "${collectionName}". O perfil de Assistente é vedado de excluir registros.`);
    throw new Error('Ação não permitida: O perfil de Assistente não possui autorização para exclusão definitiva de registros. É permitido apenas inativar ou desabilitar o registro.');
  }
  if (!isSupabaseConfigured) return;
  
  try {
    // 0. Validações de Segurança Acadêmica e Preservação Histórica Rígidas
    if (collectionName === 'courses') {
      const courseCheck = await academicSecurityService.checkCourseDeletionSafetyLive(id);
      if (!courseCheck.canDelete) {
        console.warn(`[deleteData] Exclusão bloqueada para o curso "${id}": ${courseCheck.message}`);
        throw new Error(courseCheck.message);
      }
    } else if (collectionName === 'classes') {
      const classCheck = await academicSecurityService.checkClassDeletionSafetyLive(id);
      if (!classCheck.canDelete) {
        console.warn(`[deleteData] Exclusão bloqueada para a turma "${id}": ${classCheck.message}`);
        throw new Error(classCheck.message);
      }
    } else if (collectionName === 'students') {
      const studentCheck = await academicSecurityService.checkStudentDeletionSafetyLive(id);
      if (!studentCheck.canDelete) {
        console.warn(`[deleteData] Exclusão bloqueada para o aluno "${id}": ${studentCheck.message}`);
        throw new Error(studentCheck.message);
      }
    } else if (collectionName === 'subjects') {
      const subjectCheck = await academicSecurityService.checkSubjectDeletionSafetyLive(id);
      if (!subjectCheck.canDelete) {
        console.warn(`[deleteData] Exclusão bloqueada para a disciplina "${id}": ${subjectCheck.message}`);
        throw new Error(subjectCheck.message);
      }
    } else if (collectionName === 'teachers') {
      const teacherCheck = await academicSecurityService.checkTeacherDeletionSafetyLive(id);
      if (!teacherCheck.canDelete) {
        console.warn(`[deleteData] Exclusão bloqueada para o professor "${id}": ${teacherCheck.message}`);
        throw new Error(teacherCheck.message);
      }
    }

    // 1. Limpeza segura apenas de vínculos vazios/nuláveis (nunca apagar tabelas históricas de frequência/notas/financeiro/certificados)
    if (collectionName === 'classes') {
      try {
        await supabase.from('students').update({ class_id: null }).eq('class_id', id);
      } catch (e: any) {}
      try {
        await supabase.from('calendar_events').delete().eq('class_id', id);
      } catch (e: any) {}
      try {
        await supabase.from('subjects').update({ class_id: null }).eq('class_id', id);
      } catch (e: any) {}
    } else if (collectionName === 'students') {
      try {
        await supabase.from('enrollments').delete().eq('student_id', id);
      } catch (e) {}
    } else if (collectionName === 'teachers') {
      try {
        await supabase.from('subjects').update({ teacher_id: null }).eq('teacher_id', id);
      } catch (e) {}
      try {
        await supabase.from('classes').update({ teacher_id: null }).eq('teacher_id', id);
      } catch (e) {}
      try {
        await supabase.from('calendar_events').delete().eq('user_id', id);
      } catch (e) {}
    } else if (collectionName === 'subjects') {
      try {
        await supabase.from('calendar_events').delete().eq('subject_id', id);
      } catch (e) {}
      try {
        await supabase.from('classes').update({ subject_id: null }).eq('subject_id', id);
      } catch (e) {}
      try {
        await supabase.from('classes').update({ subject_id_sem1: null }).eq('subject_id_sem1', id);
      } catch (e) {}
      try {
        await supabase.from('classes').update({ subject_id_sem2: null }).eq('subject_id_sem2', id);
      } catch (e) {}
    } else if (collectionName === 'courses') {
      let courseRefs = [id];
      try {
        const { data: courseRow } = await supabase.from('courses').select('name').eq('id', id).maybeSingle();
        if (courseRow?.name) courseRefs.push(courseRow.name);
      } catch (e) {}
      try {
        await supabase.from('classes').update({ course: null }).in('course', courseRefs);
      } catch (e) {}
      try {
        await supabase.from('students').update({ course: null }).in('course', courseRefs);
      } catch (e) {}
    } else if (collectionName === 'foraries') {
      try {
        await supabase.from('parishes').update({ forania_id: null }).eq('forania_id', id);
      } catch (e) {}
    } else if (collectionName === 'parishes') {
      try {
        await supabase.from('students').update({ parish_id: null }).eq('parish_id', id);
      } catch (e) {}
    }

    const { error } = await supabase.from(collectionName).delete().eq('id', id);
    if (error) {
      throw error;
    }
  } catch (err: any) {
    console.error(`[deleteData] Erro ao excluir do Supabase em "${collectionName}":`, err?.message || err);
    throw err;
  }
};

/**
 * Exclui múltiplos registros em lote diretamente do Supabase garantindo validação de segurança histórica.
 */
export const deleteBatch = async (collectionName: string, ids: string[]) => {
  if (!ids || ids.length === 0) return;
  if (isAssistantUserBlockedFromDelete()) {
    console.warn(`[deleteBatch] Tentativa de exclusão em lote bloqueada na coleção "${collectionName}". O perfil de Assistente é vedado de excluir registros.`);
    throw new Error('Ação não permitida: O perfil de Assistente não possui autorização para exclusão definitiva de registros. É permitido apenas inativar ou desabilitar o registro.');
  }
  if (!isSupabaseConfigured) return;

  // Validação de segurança acadêmica e histórica para cadastros principais em lote
  if (['courses', 'classes', 'students', 'subjects', 'teachers'].includes(collectionName)) {
    for (const id of ids) {
      let checkResult: { canDelete: boolean; message: string } = { canDelete: true, message: '' };
      if (collectionName === 'courses') checkResult = await academicSecurityService.checkCourseDeletionSafetyLive(id);
      else if (collectionName === 'classes') checkResult = await academicSecurityService.checkClassDeletionSafetyLive(id);
      else if (collectionName === 'students') checkResult = await academicSecurityService.checkStudentDeletionSafetyLive(id);
      else if (collectionName === 'subjects') checkResult = await academicSecurityService.checkSubjectDeletionSafetyLive(id);
      else if (collectionName === 'teachers') checkResult = await academicSecurityService.checkTeacherDeletionSafetyLive(id);

      if (!checkResult.canDelete) {
        console.warn(`[deleteBatch] Exclusão em lote bloqueada em "${collectionName}" para "${id}": ${checkResult.message}`);
        throw new Error(checkResult.message);
      }
    }
  }

  // Limpeza segura apenas de vínculos vazios/nuláveis (nunca apagar tabelas históricas em lote)
  if (collectionName === 'classes') {
    try {
      await supabase.from('students').update({ class_id: null }).in('class_id', ids);
    } catch (e) {}
    try {
      await supabase.from('calendar_events').delete().in('class_id', ids);
    } catch (e) {}
    try {
      await supabase.from('subjects').update({ class_id: null }).in('class_id', ids);
    } catch (e) {}
  } else if (collectionName === 'students') {
    try {
      await supabase.from('enrollments').delete().in('student_id', ids);
    } catch (e) {}
  } else if (collectionName === 'teachers') {
    try {
      await supabase.from('subjects').update({ teacher_id: null }).in('teacher_id', ids);
    } catch (e) {}
    try {
      await supabase.from('classes').update({ teacher_id: null }).in('teacher_id', ids);
    } catch (e) {}
    try {
      await supabase.from('calendar_events').delete().in('user_id', ids);
    } catch (e) {}
  } else if (collectionName === 'subjects') {
    try {
      await supabase.from('calendar_events').delete().in('subject_id', ids);
    } catch (e) {}
    try {
      await supabase.from('classes').update({ subject_id: null }).in('subject_id', ids);
    } catch (e) {}
    try {
      await supabase.from('classes').update({ subject_id_sem1: null }).in('subject_id_sem1', ids);
    } catch (e) {}
    try {
      await supabase.from('classes').update({ subject_id_sem2: null }).in('subject_id_sem2', ids);
    } catch (e) {}
  } else if (collectionName === 'courses') {
    const courseRefs = [...ids];
    try {
      const { data: courseRows } = await supabase.from('courses').select('name').in('id', ids);
      if (Array.isArray(courseRows)) {
        courseRows.forEach((r: any) => {
          if (r?.name) courseRefs.push(r.name);
        });
      }
    } catch (e) {}
    try {
      await supabase.from('classes').update({ course: null }).in('course', courseRefs);
    } catch (e) {}
    try {
      await supabase.from('students').update({ course: null }).in('course', courseRefs);
    } catch (e) {}
  } else if (collectionName === 'foraries') {
    try {
      await supabase.from('parishes').update({ forania_id: null }).in('forania_id', ids);
    } catch (e) {}
  } else if (collectionName === 'parishes') {
    try {
      await supabase.from('students').update({ parish_id: null }).in('parish_id', ids);
    } catch (e) {}
  }

  try {
    const { error } = await supabase.from(collectionName).delete().in('id', ids);
    if (error) {
      throw error;
    }
  } catch (err: any) {
    console.warn(`[deleteBatch] Fallback individual para "${collectionName}":`, err?.message || err);
    for (const id of ids) {
      try {
        await supabase.from(collectionName).delete().eq('id', id);
      } catch (e) {}
    }
  }
};

/**
 * Verifies relational integrity between classes, students and enrollments.
 * Automatically purges orphan enrollments that reference non-existent classes or students,
 * and clears invalid class_id from students referencing deleted classes.
 */
export const cleanOrphanEnrollments = async (): Promise<{ deletedEnrollments: number; fixedStudents: number }> => {
  try {
    const [allStudents, allClasses, allEnrollments] = await Promise.all([
      fetchAll('students').catch(() => []),
      fetchAll('classes').catch(() => []),
      fetchAll('enrollments').catch(() => [])
    ]);

    const validClassIds = new Set((allClasses || []).map((c: any) => c.id));
    const validStudentIds = new Set((allStudents || []).map((s: any) => s.id));

    let deletedEnrollments = 0;
    let fixedStudents = 0;

    // 1. Find and purge orphan enrollments referencing deleted/non-existent classes or students
    const orphanEnrollmentIds = (allEnrollments || [])
      .filter((e: any) => !e.class_id || !validClassIds.has(e.class_id) || !e.student_id || !validStudentIds.has(e.student_id))
      .map((e: any) => e.id);

    if (orphanEnrollmentIds.length > 0) {
      await deleteBatch('enrollments', orphanEnrollmentIds);
      deletedEnrollments = orphanEnrollmentIds.length;
      console.info(`[Integrity] Limpas ${deletedEnrollments} matrículas órfãs vinculadas a turmas inexistentes.`);
    }

    // 2. Find and fix students with invalid class_id (ignoring inactive students)
    for (const student of allStudents || []) {
      if (student.status === 'Inativo') continue;
      if (student.class_id && !validClassIds.has(student.class_id)) {
        // Find if student has another valid active enrollment
        const validEnr = (allEnrollments || []).find((e: any) => 
          e.student_id === student.id && 
          (e.status || 'Ativo') === 'Ativo' && 
          e.class_id && 
          validClassIds.has(e.class_id)
        );
        const newClassId = validEnr ? validEnr.class_id : null;
        await saveData('students', student.id, { class_id: newClassId });
        fixedStudents++;
      }
    }

    return { deletedEnrollments, fixedStudents };
  } catch (err: any) {
    console.warn('[cleanOrphanEnrollments] Erro durante verificação de integridade:', err);
    return { deletedEnrollments: 0, fixedStudents: 0 };
  }
};

/**
 * Automatically identifies and updates the 'course' field for all students in the database
 * based on their class, active enrollments, and available courses matrix.
 */
export const autoIdentifyAllStudentsCourses = async (): Promise<{ totalStudents: number; updatedStudents: number }> => {
  try {
    const [allStudents, allClasses, allEnrollments, allCourses] = await Promise.all([
      fetchAll('students').catch(() => []),
      fetchAll('classes').catch(() => []),
      fetchAll('enrollments').catch(() => []),
      fetchAll('courses').catch(() => [])
    ]);

    const validClassIds = new Set((allClasses || []).map((c: any) => c.id));
    const classesMap = new Map<string, any>((allClasses || []).map((c: any) => [c.id, c]));

    let updatedCount = 0;
    const updatesToSave: Array<{ id: string; course: string; class_id?: string; start_date?: string; registration_number?: string }> = [];

    for (const student of allStudents || []) {
      if (student.status === 'Inativo') continue;
      const currentCourse = (student.course || '').trim();
      
      // Determine effective class
      let effectiveClassId = (student.class_id && validClassIds.has(student.class_id)) ? student.class_id : '';
      if (!effectiveClassId) {
        const activeEnr = (allEnrollments || []).find((e: any) => 
          e.student_id === student.id && 
          (e.status || 'Ativo') === 'Ativo' && 
          e.class_id && 
          validClassIds.has(e.class_id)
        );
        if (activeEnr) {
          effectiveClassId = activeEnr.class_id;
        }
      }

      const targetClass = effectiveClassId ? classesMap.get(effectiveClassId) : null;
      let detectedCourse = targetClass ? detectCourseFromClass(targetClass, allCourses) : '';

      // Fallback heuristics if course not resolved directly
      if (!detectedCourse && targetClass?.name) {
        const nameLower = (targetClass.name || '').toLowerCase();
        if (nameLower.includes('doutrina') || nameLower.includes('dsi')) detectedCourse = 'Doutrina Social da Igreja';
        else if (nameLower.includes('santos') || nameLower.includes('negros') || nameLower.includes('hsn')) detectedCourse = 'História dos Santos Negros';
        else if (nameLower.includes('latim') || nameLower.includes('lat')) detectedCourse = 'Latim';
        else if (nameLower.includes('teologia') || nameLower.includes('teo')) detectedCourse = 'Teologia';
      }

      // Check if student has no course or placeholder or course doesn't match detected class course
      const isMissingCourse = !currentCourse || 
                              currentCourse === 'Identificar Curso...' || 
                              currentCourse === 'null' || 
                              currentCourse === 'undefined' || 
                              currentCourse === 'Sem Curso Informado';
      
      if (detectedCourse && (isMissingCourse || (currentCourse !== detectedCourse && targetClass))) {
        const payload: any = {
          ...student,
          id: student.id,
          course: detectedCourse
        };
        if (effectiveClassId && (!student.class_id || !validClassIds.has(student.class_id))) {
          payload.class_id = effectiveClassId;
        }
        if (targetClass?.start_date && !student.start_date) {
          payload.start_date = targetClass.start_date;
        }
        const regStr = payload.registration_number ? String(payload.registration_number).trim() : '';
        if (!regStr || regStr === 'null' || regStr === 'undefined') {
          const currentYearStr = String(new Date().getFullYear());
          const usedRegs = new Set<string>(
            (allStudents || [])
              .map((s: any) => (s?.registration_number ? normalizeRegistrationNumber(String(s.registration_number).trim()) : ''))
              .filter(Boolean)
          );
          let maxSeq = 0;
          usedRegs.forEach((norm) => {
            const m = norm.match(/^(\d+)\/(\d{4})$/);
            if (m && m[2] === currentYearStr) {
              const seq = parseInt(m[1], 10);
              if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
            }
          });
          updatesToSave.forEach((u) => {
            if (u.registration_number) usedRegs.add(u.registration_number);
          });
          let candidate = '';
          let seqCursor = maxSeq + updatesToSave.length;
          do {
            seqCursor += 1;
            candidate = `${String(seqCursor).padStart(6, '0')}/${currentYearStr}`;
          } while (usedRegs.has(candidate));
          payload.registration_number = candidate;
        }
        updatesToSave.push(payload);
      }
    }

    if (updatesToSave.length > 0) {
      await saveBatch('students', updatesToSave);
      updatedCount = updatesToSave.length;
      console.info(`[autoIdentifyAllStudentsCourses] Auto-identificados e persistidos cursos de ${updatedCount} alunos.`);
    }

    return { totalStudents: (allStudents || []).length, updatedStudents: updatedCount };
  } catch (err: any) {
    console.warn('[autoIdentifyAllStudentsCourses] Erro ao auto-identificar cursos:', err);
    return { totalStudents: 0, updatedStudents: 0 };
  }
};

/**
 * Padroniza os números de matrícula (RA) de todos os alunos já cadastrados no banco
 * para o formato canônico `000000/AAAA`, evitando colisões com restrição UNIQUE.
 */
export const standardizeStudentRegistrationNumbers = async (): Promise<{
  totalChecked: number;
  updatedCount: number;
  skippedDuplicates: number;
  details: string[];
}> => {
  if (!isSupabaseConfigured) {
    return { totalChecked: 0, updatedCount: 0, skippedDuplicates: 0, details: [] };
  }

  try {
    const allStudents = await fetchAll('students', 'id,name,registration_number', '');
    if (!Array.isArray(allStudents) || allStudents.length === 0) {
      return { totalChecked: 0, updatedCount: 0, skippedDuplicates: 0, details: [] };
    }

    const ownerByReg = new Map<string, string>();
    for (const st of allStudents) {
      const raw = st?.registration_number ? String(st.registration_number).trim() : '';
      if (raw && st?.id) {
        ownerByReg.set(raw.toLowerCase(), String(st.id));
      }
    }

    let updatedCount = 0;
    let skippedDuplicates = 0;
    const details: string[] = [];

    for (const st of allStudents) {
      if (!st?.id) continue;
      const raw = st.registration_number ? String(st.registration_number).trim() : '';
      if (!raw) continue;

      const normalized = normalizeRegistrationNumber(raw);
      if (!normalized || normalized === raw) continue;

      const existingOwner = ownerByReg.get(normalized.toLowerCase());
      if (existingOwner && existingOwner !== String(st.id)) {
        skippedDuplicates++;
        details.push(`${st.name || st.id}: ${raw} -> ${normalized} (colisão com registro existente)`);
        continue;
      }

      const res = await fetchWithTimeout(
        () => supabase.from('students').update({ registration_number: normalized }).eq('id', st.id).select('id'),
        15000
      );

      if (!res?.error) {
        ownerByReg.delete(raw.toLowerCase());
        ownerByReg.set(normalized.toLowerCase(), String(st.id));
        updatedCount++;
      } else {
        const msg = res.error?.message || String(res.error);
        if (msg.includes('23505') || msg.toLowerCase().includes('unique') || msg.toLowerCase().includes('duplicate')) {
          skippedDuplicates++;
          details.push(`${st.name || st.id}: ${raw} -> ${normalized} (duplicidade no banco)`);
        } else {
          console.warn(`[standardizeStudentRegistrationNumbers] Falha ao atualizar aluno ${st.id}:`, msg);
        }
      }
    }

    if (updatedCount > 0) {
      console.info(`[standardizeStudentRegistrationNumbers] ${updatedCount} matrícula(s) padronizada(s) para o formato 000000/AAAA.`);
    }

    return {
      totalChecked: allStudents.length,
      updatedCount,
      skippedDuplicates,
      details
    };
  } catch (err: any) {
    console.warn('[standardizeStudentRegistrationNumbers] Erro ao padronizar matrículas:', err);
    return { totalChecked: 0, updatedCount: 0, skippedDuplicates: 0, details: [] };
  }
};

/**
 * Busca direta das configurações da instituição no Supabase.
 */
export const getInstitutionSettings = async () => {
  const defaultFallback = {
    id: '1',
    name: DEFAULT_OFFICIAL_INSTITUTION_NAME,
    city: 'Diocese de Guarulhos',
    admission_norms: '',
    presentation_info: ''
  };
  try {
    let cachedInst: any = null;
    try {
      const raw = localStorage.getItem('cached_institution_settings');
      if (raw) {
        const parsed = JSON.parse(raw);
        cachedInst = sanitizeInstitutionSettings(parsed);
        if (parsed?.name !== cachedInst.name) {
          localStorage.setItem('cached_institution_settings', JSON.stringify(cachedInst));
        }
      }
    } catch {}

    if (!isSupabaseConfigured) {
      return cachedInst || defaultFallback;
    }
    const result = await fetchWithTimeout(
      supabase
        .from('institution_settings')
        .select('*')
        .limit(1)
        .maybeSingle(),
      8000
    );
    
    if (result?.error) {
      if (result.error.code === 'PGRST116') {
        return cachedInst || defaultFallback;
      }
      throw result.error;
    }

    const rawData = result?.data || cachedInst || defaultFallback;
    const data = sanitizeInstitutionSettings(rawData);
    if (data && data.name) {
      try {
        localStorage.setItem('cached_institution_settings', JSON.stringify(data));
      } catch {}
    }
    return data;
  } catch (err: any) {
    console.warn('[Supabase] Aviso ao buscar configurações da instituição:', err?.message || err);
    try {
      const raw = localStorage.getItem('cached_institution_settings');
      if (raw) {
        const sanitized = sanitizeInstitutionSettings(JSON.parse(raw));
        localStorage.setItem('cached_institution_settings', JSON.stringify(sanitized));
        return sanitized;
      }
    } catch {}
    return defaultFallback;
  }
};

export const fetchAcademicSettings = async (): Promise<any> => {
  try {
    const list = await fetchAll('academic_settings');
    if (list && list.length > 0) {
      return list[0];
    }
    return null;
  } catch (err: any) {
    console.warn('[Supabase] Aviso ao buscar academic_settings:', err?.message || err);
    return null;
  }
};

export const uploadImage = async (file: File, bucketName: string, path: string): Promise<string> => {
  try {
    if (!isSupabaseConfigured) return "";
    
    const fileExt = file.name.split('.').pop();
    const fileName = `${Math.random()}.${fileExt}`;
    const filePath = `${path}/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from(bucketName)
      .upload(filePath, file);

    if (uploadError) throw uploadError;

    const { data } = supabase.storage
      .from(bucketName)
      .getPublicUrl(filePath);

    return data.publicUrl;
  } catch (error: any) {
    console.error('Erro ao fazer upload da imagem:', error.message);
    return "";
  }
};





