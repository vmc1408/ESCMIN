import { supabase } from '../lib/supabase';
import blueprint from '../../blueprint.json';
import { financialConfigService } from './financialConfigService';
import { SUPABASE_UNITS_MIGRATION_SQL } from '../lib/unitService';

export const schemaService = {
  /**
   * Retorna o tipo PostgreSQL apropriado para uma coluna baseando-se no nome e contexto
   */
  getColumnType(col: string, tableName?: string) {
    if (col === 'id') return 'TEXT PRIMARY KEY';
    if (
      col === 'metadata' ||
      col === 'details' ||
      col === 'class_weekdays' ||
      col === 'weekday_titles' ||
      col === 'target_class_ids' ||
      col === 'weekday_classes' ||
      col === 'weekday_terms' ||
      col === 'class_days_by_month' ||
      col === 'class_days_by_period' ||
      col === 'days' ||
      col === 'parameters_snapshot'
    ) {
      return "JSONB DEFAULT '{}'::jsonb";
    }
    
    // Booleans (default false)
    if (
      col === 'is_main' ||
      col === 'is_former_student' ||
      col === 'is_special' ||
      col === 'is_manual' ||
      col === 'unallocated' ||
      col === 'is_waived' ||
      col === 'is_pre_registered' ||
      col === 'skip_holiday_neighbors' ||
      col === 'app_lock_enabled' ||
      col.endsWith('_whatsapp') ||
      col === 'pastoral_participates_bool'
    ) {
      return 'BOOLEAN DEFAULT false';
    }
    if (col === 'active') {
      return 'BOOLEAN DEFAULT true';
    }
    // Booleans (default true)
    if (col.startsWith('show_') || col === 'phone_is_whatsapp') {
      return 'BOOLEAN DEFAULT TRUE';
    }
    if (col.startsWith('is_')) {
      return 'BOOLEAN DEFAULT false';
    }

    // JSONB Arrays
    if (
      col === 'year_fees' || 
      col === 'course_fees' || 
      col === 'class_fees' || 
      col === 'subject_fees' || 
      col === 'period_fees' || 
      col === 'custom_rules' ||
      col === 'periods' ||
      col === 'recesses' ||
      col === 'holidays' ||
      col === 'entries' ||
      col === 'attachments'
    ) {
      return "JSONB DEFAULT '[]'::jsonb";
    }

    if (col === 'due_day') {
      return 'INTEGER DEFAULT 10';
    }

    if (col === 'late_fee_percentage') {
      return 'NUMERIC(5,2) DEFAULT 0.00';
    }

    if (col === 'default_monthly_fee') {
      return 'NUMERIC(10,2) DEFAULT 100.00';
    }

    if (col === 'initial_balance') {
      return 'NUMERIC(10,2) DEFAULT 0.00';
    }

    // Integers
    if (
      col === 'reference_month' || 
      col === 'reference_year' || 
      col === 'duration_years' || 
      col === 'duration_semesters' || 
      col === 'meetings_per_week' || 
      col === 'workload_hours' || 
      col === 'workload' ||
      col === 'app_lock_timeout' || 
      col === 'app_inactivity_timeout' ||
      col === 'class_weekday' ||
      col === 'version' ||
      col === 'minimum_class_days_target' ||
      col === 'total_class_days' ||
      col === 'total_holidays' ||
      col === 'total_recess_days' ||
      col === 'manual_overrides_count' ||
      col === 'record_count' ||
      col === 'reduced_code' ||
      col === 'level' ||
      col === 'chart_account_reduced_code' ||
      col === 'chart_reduced_code' ||
      (col === 'year' && tableName === 'academic_calendar_versions')
    ) {
      return 'INTEGER';
    }

    // Numerics com padrões acadêmicos e de avaliação
    if (col === 'approval_grade') {
      return 'NUMERIC(5,2) DEFAULT 7.0';
    }
    if (col === 'recovery_grade') {
      return 'NUMERIC(5,2) DEFAULT 5.0';
    }
    if (col === 'failure_grade') {
      return 'NUMERIC(5,2) DEFAULT 4.9';
    }
    if (col === 'absence_limit_percentage') {
      return 'NUMERIC(5,2) DEFAULT 25.0';
    }
    if (col === 'weight' && tableName === 'assessments') {
      return 'NUMERIC(5,2) DEFAULT 10.0';
    }
    if (
      col.includes('amount') ||
      col.includes('price') ||
      col === 'monthly_fee' ||
      col === 'weight' ||
      col === 'value' ||
      col.includes('grade')
    ) {
      return 'NUMERIC(10,2)';
    }

    // Identificadores com índice único parcial aplicado separadamente (evita conflito em strings vazias)
    if (col === 'registration_number' || col === 'transaction_id') {
      return 'TEXT';
    }
    if (col === 'code' && tableName !== 'units') {
      return 'TEXT';
    }

    // Arrays
    if (col === 'weekdays') {
      return 'INTEGER[]';
    }
    if (
      col === 'days_of_week' ||
      col === 'subject_ids' ||
      col === 'meeting_days' ||
      col === 'enabled_years' ||
      col === 'inserted_ids' ||
      col === 'favorite_shortcuts'
    ) {
      return 'TEXT[]';
    }

    // Multitenancy / Polos
    if (col === 'unit_id') {
      if (tableName === 'users' || tableName === 'email_registry') {
        return "TEXT DEFAULT 'all'";
      }
      return "TEXT DEFAULT 'matriz'";
    }

    // Dates & Timestamps
    if (
      col === 'birth_date' || 
      col === 'start_date' || 
      col === 'end_date' ||
      col === 'payment_date' || 
      col === 'foundation_date' || 
      col === 'enrollment_date' ||
      col === 'inactivation_date' ||
      col === 'issue_date' ||
      col === 'issuance_date' ||
      col === 'fee_payment_date' ||
      (col.endsWith('_date') && !col.includes('created') && !col.includes('updated'))
    ) {
      return 'TEXT';
    } 
    if (col === 'override_at') {
      return 'TIMESTAMP WITH TIME ZONE';
    }
    else if (col.includes('timestamp') || col === 'created_at' || col === 'updated_at' || col.endsWith('_at') || col === 'last_login') {
      return "TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())";
    }

    return 'TEXT';
  },

  /**
   * Executa uma auditoria completa do schema no Supabase confrontando o modelo com a base real.
   */
  async checkup() {
    const report: any = {};
    const entities = (blueprint as any).entities || {};
    
    let totalTables = 0;
    let syncedTables = 0;
    let incompleteTables = 0;
    let missingTables = 0;

    for (const [path, config] of Object.entries((blueprint as any).firestore || {})) {
      totalTables++;
      const entityName = typeof (config as any).schema === 'string' 
        ? (config as any).schema 
        : (config as any).schema.$ref.split('/').pop();
        
      const entityDef = entities[entityName];
      if (!entityDef) continue;

      const actualTableName = path.replace(/^\//, '').split('/')[0];
      
      try {
        const properties = (entityDef as any).properties || {};
        const expectedColumns = Object.keys(properties);
        const missing: string[] = [];
        const existing: string[] = [];

        // Verifica existência da tabela via query simples
        const { error: existError } = await supabase
          .from(actualTableName)
          .select('id')
          .limit(1);

        const existErrMsg = (existError?.message || '').toLowerCase();
        const isMissing = Boolean(existError) && (
          existError?.code === '42P01' ||
          existError?.code === 'PGRST205' ||
          existError?.code === 'PGRST106' ||
          existErrMsg.includes('does not exist') ||
          existErrMsg.includes('não existe') ||
          existErrMsg.includes('relation') ||
          existErrMsg.includes('could not find the table') ||
          existErrMsg.includes('schema cache')
        );

        if (isMissing) {
          missingTables++;
          report[actualTableName] = {
            status: 'missing_table',
            existing: [],
            missing: expectedColumns,
            message: 'Tabela não encontrada no banco de dados.'
          };
          continue;
        }

        // Se a tabela existe, testa se todas as colunas esperadas estão presentes
        const colsToProbe = expectedColumns.filter(c => c !== 'id' && c !== 'created_at');
        const selectPayload = colsToProbe.length > 0 ? colsToProbe.join(',') : 'id';

        const { error: probeError } = await supabase
          .from(actualTableName)
          .select(selectPayload)
          .limit(0);

        if (probeError) {
          // Se a seleção em lote falhou por coluna ausente, verifica individualmente
          for (const col of expectedColumns) {
            if (col === 'id' || col === 'created_at') {
              existing.push(col);
              continue;
            }
            try {
              const { error: colError } = await supabase
                .from(actualTableName)
                .select(col)
                .limit(0);
              
              if (colError) {
                missing.push(col);
              } else {
                existing.push(col);
              }
            } catch (e) {
              missing.push(col);
            }
          }
        } else {
          existing.push(...expectedColumns);
        }
        
        if (missing.length === 0) {
          syncedTables++;
          report[actualTableName] = {
            status: 'up_to_date',
            existing,
            missing: [],
            message: 'Tudo em ordem e sincronizado.'
          };
        } else {
          incompleteTables++;
          report[actualTableName] = {
            status: 'incomplete',
            existing,
            missing,
            message: `${missing.length} coluna(s) ausente(s).`
          };
        }
      } catch (err: any) {
        report[actualTableName] = { status: 'fatal', message: err.message };
      }
    }
    
    return {
      report,
      summary: {
        totalTables,
        syncedTables,
        incompleteTables,
        missingTables,
        isFullySynchronized: missingTables === 0 && incompleteTables === 0
      }
    };
  },

  /**
   * Gera o SQL de Correção contendo apenas as alterações necessárias (tabelas e colunas faltantes)
   */
  generateFixSQL(checkupResult: any) {
    const report = checkupResult?.report || checkupResult;
    let sql = '-- ============================================================================\n';
    sql += '-- SCRIPT DE CORREÇÃO E ALINHAMENTO DE SCHEMA (SUPABASE)\n';
    sql += '-- Gerado automaticamente pela ferramenta de Manutenção do Sistema\n';
    sql += '-- ============================================================================\n\n';

    let hasChanges = false;
    
    for (const [tableName, info] of Object.entries(report)) {
      const typedInfo = info as any;

      if (typedInfo.status === 'missing_table') {
        hasChanges = true;
        sql += `-- Criar Tabela: ${tableName}\n`;
        sql += `DROP VIEW IF EXISTS public.${tableName} CASCADE;\n`;
        sql += `CREATE TABLE IF NOT EXISTS public.${tableName} (\n`;
        sql += `  id TEXT PRIMARY KEY,\n`;
        
        const cols = typedInfo.missing.filter((c: string) => c !== 'id' && c !== 'created_at');
        cols.forEach((col: string) => {
          const type = schemaService.getColumnType(col, tableName);
          sql += `  ${col} ${type},\n`;
        });
        
        sql += `  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL\n`;
        sql += `);\n\n`;
        
        sql += `-- Permissões e RLS para ${tableName}\n`;
        sql += `ALTER TABLE public.${tableName} ENABLE ROW LEVEL SECURITY;\n`;
        sql += `DROP POLICY IF EXISTS "Public Access ${tableName}" ON public.${tableName};\n`;
        sql += `DROP POLICY IF EXISTS "Authenticated Access ${tableName}" ON public.${tableName};\n`;
        sql += `CREATE POLICY "Authenticated Access ${tableName}" ON public.${tableName} FOR ALL TO authenticated USING (true) WITH CHECK (true);\n`;
        sql += `REVOKE ALL ON TABLE public.${tableName} FROM anon;\n`;
        sql += `GRANT ALL ON TABLE public.${tableName} TO authenticated, service_role;\n`;
        if (['institution_settings', 'units'].includes(tableName)) {
          sql += `DROP POLICY IF EXISTS "Anon Read ${tableName}" ON public.${tableName};\n`;
          sql += `CREATE POLICY "Anon Read ${tableName}" ON public.${tableName} FOR SELECT TO anon USING (true);\n`;
          sql += `GRANT SELECT ON TABLE public.${tableName} TO anon;\n`;
        } else if (tableName === 'email_registry') {
          sql += `DROP POLICY IF EXISTS "Anon Read email_registry" ON public.email_registry;\n`;
        }
        sql += `\n`;

        if (tableName === 'students') {
          sql += `ALTER TABLE IF EXISTS public.students DROP CONSTRAINT IF EXISTS students_registration_number_key;\n`;
          sql += `CREATE UNIQUE INDEX IF NOT EXISTS idx_students_registration_number_unique ON public.students(registration_number) WHERE registration_number IS NOT NULL AND btrim(registration_number) <> '';\n\n`;
        } else if (tableName === 'pix_reconciliations') {
          sql += `ALTER TABLE IF EXISTS public.pix_reconciliations DROP CONSTRAINT IF EXISTS pix_reconciliations_transaction_id_key;\n`;
          sql += `CREATE UNIQUE INDEX IF NOT EXISTS idx_pix_reconciliations_transaction_id_unique ON public.pix_reconciliations(transaction_id) WHERE transaction_id IS NOT NULL AND btrim(transaction_id) <> '';\n\n`;
        } else if (tableName === 'units') {
          sql += `-- Inserir Unidade Matriz Padrão\n`;
          sql += `INSERT INTO public.units (id, code, name, is_main, active)\n`;
          sql += `VALUES ('matriz', 'MAT', 'Matriz - Itapegica', true, true)\n`;
          sql += `ON CONFLICT (id) DO NOTHING;\n\n`;
        } else if (tableName === 'financial_settings') {
          sql += `-- Inserir Configuração Financeira Padrão\n`;
          sql += `INSERT INTO public.financial_settings (id, default_monthly_fee, due_day, late_fee_percentage, year_fees, course_fees, class_fees, subject_fees, period_fees, custom_rules)\n`;
          sql += `VALUES ('current', 100.00, 10, 0.00, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb)\n`;
          sql += `ON CONFLICT (id) DO NOTHING;\n\n`;
        }

      } else if (typedInfo.status === 'incomplete' && typedInfo.missing.length > 0) {
        hasChanges = true;
        sql += `-- Ajustar Colunas na Tabela: ${tableName}\n`;
        typedInfo.missing.forEach((col: string) => {
          const type = schemaService.getColumnType(col, tableName);
          sql += `ALTER TABLE public.${tableName} ADD COLUMN IF NOT EXISTS ${col} ${type};\n`;
        });
        sql += `GRANT ALL ON TABLE public.${tableName} TO authenticated, service_role;\n`;

        if (typedInfo.missing.includes('unit_id')) {
          sql += `ALTER TABLE IF EXISTS public.${tableName} DROP CONSTRAINT IF EXISTS ${tableName}_unit_id_fkey;\n`;
          sql += `CREATE INDEX IF NOT EXISTS idx_${tableName}_unit_id ON public.${tableName}(unit_id);\n`;
        }

        if (tableName === 'students' && typedInfo.missing.includes('registration_number')) {
          sql += `ALTER TABLE IF EXISTS public.students DROP CONSTRAINT IF EXISTS students_registration_number_key;\n`;
          sql += `CREATE UNIQUE INDEX IF NOT EXISTS idx_students_registration_number_unique ON public.students(registration_number) WHERE registration_number IS NOT NULL AND btrim(registration_number) <> '';\n`;
        } else if (tableName === 'pix_reconciliations' && typedInfo.missing.includes('transaction_id')) {
          sql += `ALTER TABLE IF EXISTS public.pix_reconciliations DROP CONSTRAINT IF EXISTS pix_reconciliations_transaction_id_key;\n`;
          sql += `CREATE UNIQUE INDEX IF NOT EXISTS idx_pix_reconciliations_transaction_id_unique ON public.pix_reconciliations(transaction_id) WHERE transaction_id IS NOT NULL AND btrim(transaction_id) <> '';\n`;
        }

        if (tableName === 'units') {
          sql += `INSERT INTO public.units (id, code, name, is_main, active)\n`;
          sql += `VALUES ('matriz', 'MAT', 'Matriz - Itapegica', true, true)\n`;
          sql += `ON CONFLICT (id) DO NOTHING;\n`;
        }
        sql += '\n';
      }
    }
    
    if (!hasChanges) {
      return '-- Nenhuma alteração pendente! Todas as tabelas e colunas estão 100% sincronizadas.';
    }

    sql += '-- Recarregar cache de schema da API PostgREST do Supabase imediatamente\n';
    sql += "NOTIFY pgrst, 'reload schema';\n";

    return sql;
  },

  /**
   * Gera o script SQL mestre e idempotente com TODAS as tabelas, índices, permissões e dados base do sistema
   */
  getFullSchemaSQL() {
    let sql = '-- ============================================================================\n';
    sql += '-- SCHEMA COMPLETO DO SISTEMA (SCRIPT MESTRE IDEMPOTENTE - 35 TABELAS)\n';
    sql += '-- Execute este script no SQL Editor do Supabase para criar/atualizar tudo\n';
    sql += '-- ============================================================================\n\n';
    sql += '-- Limpeza de views legadas não utilizadas pela aplicação\n';
    sql += 'DROP VIEW IF EXISTS public.foraria;\n\n';

    const entities = (blueprint as any).entities || {};
    
    for (const [path, config] of Object.entries((blueprint as any).firestore || {})) {
      const entityName = typeof (config as any).schema === 'string' 
        ? (config as any).schema 
        : (config as any).schema.$ref.split('/').pop();
        
      const entityDef = entities[entityName];
      if (!entityDef) continue;

      const tableName = path.replace(/^\//, '').split('/')[0];
      const properties = (entityDef as any).properties || {};
      const cols = Object.keys(properties).filter(c => c !== 'id' && c !== 'created_at');

      sql += `-- Tabela: ${tableName}\n`;
      sql += `CREATE TABLE IF NOT EXISTS public.${tableName} (\n`;
      sql += `  id TEXT PRIMARY KEY,\n`;
      cols.forEach((col) => {
        const type = schemaService.getColumnType(col, tableName);
        sql += `  ${col} ${type},\n`;
      });
      sql += `  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL\n`;
      sql += `);\n\n`;

      // Garante colunas individuais para bancos preexistentes
      cols.forEach((col) => {
        const type = schemaService.getColumnType(col, tableName);
        sql += `ALTER TABLE public.${tableName} ADD COLUMN IF NOT EXISTS ${col} ${type};\n`;
      });

      if (cols.includes('unit_id')) {
        sql += `ALTER TABLE IF EXISTS public.${tableName} DROP CONSTRAINT IF EXISTS ${tableName}_unit_id_fkey;\n`;
        sql += `CREATE INDEX IF NOT EXISTS idx_${tableName}_unit_id ON public.${tableName}(unit_id);\n`;
      }

      sql += `ALTER TABLE public.${tableName} ENABLE ROW LEVEL SECURITY;\n`;
      sql += `DROP POLICY IF EXISTS "Public Access ${tableName}" ON public.${tableName};\n`;
      sql += `DROP POLICY IF EXISTS "Authenticated Access ${tableName}" ON public.${tableName};\n`;
      sql += `CREATE POLICY "Authenticated Access ${tableName}" ON public.${tableName} FOR ALL TO authenticated USING (true) WITH CHECK (true);\n`;
      sql += `REVOKE ALL ON TABLE public.${tableName} FROM anon;\n`;
      sql += `GRANT ALL ON TABLE public.${tableName} TO authenticated, service_role;\n`;
      if (['institution_settings', 'units'].includes(tableName)) {
        sql += `DROP POLICY IF EXISTS "Anon Read ${tableName}" ON public.${tableName};\n`;
        sql += `CREATE POLICY "Anon Read ${tableName}" ON public.${tableName} FOR SELECT TO anon USING (true);\n`;
        sql += `GRANT SELECT ON TABLE public.${tableName} TO anon;\n`;
      } else if (tableName === 'email_registry') {
        sql += `DROP POLICY IF EXISTS "Anon Read email_registry" ON public.email_registry;\n`;
      }
      sql += `\n`;
    }

    sql += `-- ============================================================================\n`;
    sql += `-- ÍNDICES ESTRATÉGICOS E RESTRIÇÕES ÚNICAS PARCIAIS\n`;
    sql += `-- ============================================================================\n`;
    sql += `ALTER TABLE IF EXISTS public.students DROP CONSTRAINT IF EXISTS students_registration_number_key;\n`;
    sql += `ALTER TABLE IF EXISTS public.pix_reconciliations DROP CONSTRAINT IF EXISTS pix_reconciliations_transaction_id_key;\n`;
    sql += `CREATE UNIQUE INDEX IF NOT EXISTS idx_students_registration_number_unique ON public.students(registration_number) WHERE registration_number IS NOT NULL AND btrim(registration_number) <> '';\n`;
    sql += `CREATE UNIQUE INDEX IF NOT EXISTS idx_pix_reconciliations_transaction_id_unique ON public.pix_reconciliations(transaction_id) WHERE transaction_id IS NOT NULL AND btrim(transaction_id) <> '';\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_students_class_id ON public.students(class_id);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_students_status ON public.students(status);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_enrollments_student_id ON public.enrollments(student_id);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_enrollments_class_id ON public.enrollments(class_id);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_attendances_student_id ON public.attendances(student_id);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_attendances_class_id ON public.attendances(class_id);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_attendances_date ON public.attendances(date);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_grades_student_id ON public.grades(student_id);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_calendar_events_start_date ON public.calendar_events(start_date);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_calendar_versions_year_unit ON public.academic_calendar_versions(year, unit_id);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_contributions_student_id ON public.contributions(student_id);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_contributions_ref ON public.contributions(reference_year, reference_month);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_chart_of_accounts_code ON public.chart_of_accounts(code);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_chart_of_accounts_reduced ON public.chart_of_accounts(reduced_code);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_financial_transactions_date ON public.financial_transactions(transaction_date);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_financial_transactions_account ON public.financial_transactions(financial_account_id);\n`;
    sql += `CREATE INDEX IF NOT EXISTS idx_accounts_payable_due ON public.accounts_payable(due_date);\n\n`;

    sql += `-- ============================================================================\n`;
    sql += `-- FUNÇÃO RPC SEGURA PARA VALIDAÇÃO DE PRIMEIRO ACESSO\n`;
    sql += `-- ============================================================================\n`;
    sql += `CREATE OR REPLACE FUNCTION public.verify_pre_registration(p_email TEXT)\n`;
    sql += `RETURNS JSONB\n`;
    sql += `LANGUAGE plpgsql\n`;
    sql += `SECURITY DEFINER\n`;
    sql += `SET search_path = public\n`;
    sql += `AS $$\n`;
    sql += `DECLARE\n`;
    sql += `  v_email TEXT := lower(btrim(COALESCE(p_email, '')));\n`;
    sql += `  v_is_empty BOOLEAN := false;\n`;
    sql += `  v_reg RECORD;\n`;
    sql += `  v_user RECORD;\n`;
    sql += `  v_already_active BOOLEAN := false;\n`;
    sql += `  v_has_reg BOOLEAN := false;\n`;
    sql += `  v_has_user BOOLEAN := false;\n`;
    sql += `BEGIN\n`;
    sql += `  SELECT NOT EXISTS (\n`;
    sql += `    SELECT 1 FROM public.email_registry WHERE id <> 'system_units_registry' AND COALESCE(role, '') <> 'system_units'\n`;
    sql += `  ) AND NOT EXISTS (\n`;
    sql += `    SELECT 1 FROM public.users WHERE COALESCE(is_pre_registered, false) = false\n`;
    sql += `  ) INTO v_is_empty;\n`;
    sql += `  IF v_email <> '' THEN\n`;
    sql += `    SELECT id, email, role, status, unit_id, metadata INTO v_reg FROM public.email_registry\n`;
    sql += `    WHERE id <> 'system_units_registry' AND COALESCE(role, '') <> 'system_units' AND lower(btrim(email)) = v_email LIMIT 1;\n`;
    sql += `    v_has_reg := FOUND;\n`;
    sql += `    SELECT id, name, full_name, role, unit_id, teacher_id, is_pre_registered INTO v_user FROM public.users\n`;
    sql += `    WHERE lower(btrim(email)) = v_email LIMIT 1;\n`;
    sql += `    v_has_user := FOUND;\n`;
    sql += `    IF v_has_user THEN\n`;
    sql += `      v_already_active := (COALESCE(v_user.is_pre_registered, false) = false)\n`;
    sql += `        OR (v_user.id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND v_user.is_pre_registered IS DISTINCT FROM true);\n`;
    sql += `    END IF;\n`;
    sql += `  END IF;\n`;
    sql += `  RETURN jsonb_build_object(\n`;
    sql += `    'authorized', v_has_reg,\n`;
    sql += `    'is_system_empty', v_is_empty,\n`;
    sql += `    'already_active', v_already_active,\n`;
    sql += `    'has_pre_reg_user', v_has_user,\n`;
    sql += `    'pre_reg_user_id', CASE WHEN v_has_user AND NOT v_already_active THEN v_user.id ELSE NULL END,\n`;
    sql += `    'name', COALESCE(CASE WHEN v_has_user THEN COALESCE(v_user.full_name, v_user.name) ELSE NULL END, CASE WHEN v_has_reg THEN v_reg.metadata->>'name' ELSE NULL END),\n`;
    sql += `    'role', COALESCE(CASE WHEN v_has_user THEN v_user.role ELSE NULL END, CASE WHEN v_has_reg THEN v_reg.role ELSE NULL END),\n`;
    sql += `    'unit_id', COALESCE(NULLIF(btrim(CASE WHEN v_has_user THEN v_user.unit_id ELSE NULL END), ''), NULLIF(btrim(CASE WHEN v_has_reg THEN v_reg.unit_id ELSE NULL END), ''), 'all'),\n`;
    sql += `    'teacher_id', COALESCE(CASE WHEN v_has_user THEN v_user.teacher_id ELSE NULL END, CASE WHEN v_has_reg THEN v_reg.metadata->>'teacher_id' ELSE NULL END)\n`;
    sql += `  );\n`;
    sql += `END;\n`;
    sql += `$$;\n`;
    sql += `REVOKE ALL ON FUNCTION public.verify_pre_registration(TEXT) FROM PUBLIC;\n`;
    sql += `GRANT EXECUTE ON FUNCTION public.verify_pre_registration(TEXT) TO anon, authenticated, service_role;\n\n`;

    sql += `-- ============================================================================\n`;
    sql += `-- SEEDS E CONFIGURAÇÕES PADRÃO\n`;
    sql += `-- ============================================================================\n`;
    sql += `INSERT INTO public.units (id, code, name, is_main, active)\n`;
    sql += `VALUES ('matriz', 'MAT', 'Matriz - Itapegica', true, true)\n`;
    sql += `ON CONFLICT (id) DO NOTHING;\n\n`;
    sql += `INSERT INTO public.financial_settings (id, default_monthly_fee, due_day, late_fee_percentage, year_fees, course_fees, class_fees, subject_fees, period_fees, custom_rules)\n`;
    sql += `VALUES ('current', 100.00, 10, 0.00, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb)\n`;
    sql += `ON CONFLICT (id) DO NOTHING;\n\n`;

    sql += `-- Recarregar cache de schema da API PostgREST do Supabase imediatamente\n`;
    sql += `NOTIFY pgrst, 'reload schema';\n`;

    return sql;
  },

  /**
   * Retorna o script SQL específico do Módulo Financeiro (financial_settings)
   */
  getFinancialSQL() {
    return financialConfigService.getMigrationSql();
  },

  /**
   * Retorna o script SQL específico do Módulo Multi-Unidades / Polos (units e unit_id)
   */
  getUnitsSQL() {
    return SUPABASE_UNITS_MIGRATION_SQL;
  },

  /**
   * Retorna o script SQL de otimização de consultas e índices recomendados
   */
  getPerformanceIndexesSQL() {
    return `-- ============================================================================
-- SCRIPT DE OTIMIZAÇÃO E ÍNDICES DE PERFORMANCE (POSTGRESQL / SUPABASE)
-- Cria índices estratégicos apenas nas tabelas existentes (seguro contra erro 42P01)
-- ============================================================================

DO $$
BEGIN
  -- Índices de Alunos
  IF to_regclass('public.students') IS NOT NULL THEN
    ALTER TABLE public.students DROP CONSTRAINT IF EXISTS students_registration_number_key;
    CREATE INDEX IF NOT EXISTS idx_students_class_id ON public.students(class_id);
    CREATE INDEX IF NOT EXISTS idx_students_status ON public.students(status);
    CREATE INDEX IF NOT EXISTS idx_students_unit_id ON public.students(unit_id);
    CREATE INDEX IF NOT EXISTS idx_students_registration ON public.students(registration_number);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_students_registration_number_unique ON public.students(registration_number) WHERE registration_number IS NOT NULL AND btrim(registration_number) <> '';
  END IF;

  -- Índices de Turmas, Cursos e Disciplinas
  IF to_regclass('public.classes') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_classes_status ON public.classes(status);
    CREATE INDEX IF NOT EXISTS idx_classes_unit_id ON public.classes(unit_id);
  END IF;
  IF to_regclass('public.subjects') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_subjects_unit_id ON public.subjects(unit_id);
  END IF;
  IF to_regclass('public.courses') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_courses_unit_id ON public.courses(unit_id);
  END IF;

  -- Índices de Matrículas
  IF to_regclass('public.enrollments') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_enrollments_student_id ON public.enrollments(student_id);
    CREATE INDEX IF NOT EXISTS idx_enrollments_class_id ON public.enrollments(class_id);
    CREATE INDEX IF NOT EXISTS idx_enrollments_unit_id ON public.enrollments(unit_id);
  END IF;

  -- Índices de Chamada e Frequência
  IF to_regclass('public.attendances') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_attendances_student_id ON public.attendances(student_id);
    CREATE INDEX IF NOT EXISTS idx_attendances_class_id ON public.attendances(class_id);
    CREATE INDEX IF NOT EXISTS idx_attendances_date ON public.attendances(date);
    CREATE INDEX IF NOT EXISTS idx_attendances_unit_id ON public.attendances(unit_id);
  END IF;

  -- Índices de Notas e Avaliações
  IF to_regclass('public.grades') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_grades_student_id ON public.grades(student_id);
    CREATE INDEX IF NOT EXISTS idx_grades_class_id ON public.grades(class_id);
    CREATE INDEX IF NOT EXISTS idx_grades_subject_id ON public.grades(subject_id);
    CREATE INDEX IF NOT EXISTS idx_grades_unit_id ON public.grades(unit_id);
  END IF;
  IF to_regclass('public.assessments') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_assessments_class_id ON public.assessments(class_id);
    CREATE INDEX IF NOT EXISTS idx_assessments_subject_id ON public.assessments(subject_id);
    CREATE INDEX IF NOT EXISTS idx_assessments_unit_id ON public.assessments(unit_id);
  END IF;

  -- Índices de Calendário Acadêmico e Importações
  IF to_regclass('public.calendar_events') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_calendar_events_start_date ON public.calendar_events(start_date);
    CREATE INDEX IF NOT EXISTS idx_calendar_events_unit_id ON public.calendar_events(unit_id);
  END IF;
  IF to_regclass('public.academic_calendar_versions') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_calendar_versions_year_unit ON public.academic_calendar_versions(year, unit_id);
  END IF;
  IF to_regclass('public.import_history') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_import_history_created_at ON public.import_history(created_at DESC);
  END IF;

  -- Índices Financeiros, Recibos e Contribuições
  IF to_regclass('public.contributions') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_contributions_student_id ON public.contributions(student_id);
    CREATE INDEX IF NOT EXISTS idx_contributions_ref ON public.contributions(reference_year, reference_month);
    CREATE INDEX IF NOT EXISTS idx_contributions_unit_id ON public.contributions(unit_id);
  END IF;
  IF to_regclass('public.pix_reconciliations') IS NOT NULL THEN
    ALTER TABLE public.pix_reconciliations DROP CONSTRAINT IF EXISTS pix_reconciliations_transaction_id_key;
    CREATE INDEX IF NOT EXISTS idx_pix_reconciliations_status ON public.pix_reconciliations(status);
    CREATE INDEX IF NOT EXISTS idx_pix_reconciliations_batch ON public.pix_reconciliations(batch_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_pix_reconciliations_transaction_id_unique ON public.pix_reconciliations(transaction_id) WHERE transaction_id IS NOT NULL AND btrim(transaction_id) <> '';
  END IF;
  IF to_regclass('public.receipts') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_receipts_unit_id ON public.receipts(unit_id);
  END IF;
  IF to_regclass('public.chart_of_accounts') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_chart_of_accounts_code ON public.chart_of_accounts(code);
    CREATE INDEX IF NOT EXISTS idx_chart_of_accounts_reduced ON public.chart_of_accounts(reduced_code);
  END IF;
  IF to_regclass('public.financial_transactions') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_financial_transactions_date ON public.financial_transactions(transaction_date);
    CREATE INDEX IF NOT EXISTS idx_financial_transactions_account ON public.financial_transactions(financial_account_id);
    CREATE INDEX IF NOT EXISTS idx_financial_transactions_unit_id ON public.financial_transactions(unit_id);
  END IF;
  IF to_regclass('public.accounts_payable') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_accounts_payable_due ON public.accounts_payable(due_date);
    CREATE INDEX IF NOT EXISTS idx_accounts_payable_unit_id ON public.accounts_payable(unit_id);
  END IF;
  IF to_regclass('public.certificates') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_certificates_student_id ON public.certificates(student_id);
    CREATE INDEX IF NOT EXISTS idx_certificates_unit_id ON public.certificates(unit_id);
    CREATE INDEX IF NOT EXISTS idx_certificates_is_override ON public.certificates(is_override) WHERE is_override = true;
  END IF;
END $$;
`;
  }
};
