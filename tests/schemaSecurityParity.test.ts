import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import blueprint from '../blueprint.json';
import { schemaService } from '../src/services/schemaService';
import { SUPABASE_UNITS_MIGRATION_SQL } from '../src/lib/unitService';
import { financialConfigService } from '../src/services/financialConfigService';

function extractSqlTableColumns(sql: string): Map<string, Set<string>> {
  const tables = new Map<string, Set<string>>();

  const createRegex = /CREATE TABLE IF NOT EXISTS public\.([a-z0-9_]+)\s*\(([\s\S]*?)\);/gi;
  let match: RegExpExecArray | null;
  while ((match = createRegex.exec(sql)) !== null) {
    const tableName = match[1];
    const body = match[2];
    const cols = tables.get(tableName) ?? new Set<string>();

    const likeMatch = body.match(/LIKE\s+public\.([a-z0-9_]+)\s+INCLUDING ALL/i);
    if (likeMatch) {
      const sourceCols = tables.get(likeMatch[1]);
      if (sourceCols) {
        sourceCols.forEach(c => cols.add(c));
      }
    } else {
      for (const line of body.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('--') || /^(CONSTRAINT|PRIMARY|UNIQUE|CHECK|FOREIGN)/i.test(trimmed)) {
          continue;
        }
        const colMatch = trimmed.match(/^([a-z0-9_]+)\s+/i);
        if (colMatch) cols.add(colMatch[1]);
      }
    }
    tables.set(tableName, cols);
  }

  const alterRegex = /ALTER TABLE(?:\s+IF EXISTS)?\s+public\.([a-z0-9_]+)\s+ADD COLUMN(?:\s+IF NOT EXISTS)?\s+([a-z0-9_]+)\s+/gi;
  while ((match = alterRegex.exec(sql)) !== null) {
    const tableName = match[1];
    const colName = match[2];
    const cols = tables.get(tableName) ?? new Set<string>();
    cols.add(colName);
    tables.set(tableName, cols);
  }

  return tables;
}

function runTests() {
  const schemaPath = path.resolve(process.cwd(), 'supabase_schema.sql');
  const supabaseSchemaSql = fs.readFileSync(schemaPath, 'utf8');
  const fullSchemaSql = schemaService.getFullSchemaSQL();
  const perfSql = schemaService.getPerformanceIndexesSQL();
  const finSql = financialConfigService.getMigrationSql();

  const entities = (blueprint as any).entities || {};
  const collections = (blueprint as any).firestore || {};
  const sqlColumns = extractSqlTableColumns(supabaseSchemaSql);

  // 1. Paridade de todas as tabelas e colunas entre blueprint.json, supabase_schema.sql e schemaService
  const tableNames = Object.keys(collections);
  assert.equal(tableNames.length, 30, 'blueprint.json deve conter 30 tabelas');

  for (const tableName of tableNames) {
    const config = collections[tableName];
    const entityName = typeof config.schema === 'string' ? config.schema : config.schema.$ref.split('/').pop();
    const expectedCols = Object.keys(entities[entityName]?.properties || {});

    assert.ok(sqlColumns.has(tableName), `Tabela ${tableName} ausente em supabase_schema.sql`);
    const actualCols = sqlColumns.get(tableName)!;
    for (const col of expectedCols) {
      assert.ok(actualCols.has(col), `Coluna ${tableName}.${col} ausente em supabase_schema.sql`);
    }

    assert.ok(
      fullSchemaSql.includes(`CREATE TABLE IF NOT EXISTS public.${tableName}`),
      `Tabela ${tableName} ausente em schemaService.getFullSchemaSQL()`
    );
  }

  // 2. Endurecimento de segurança: email_registry nunca pode ter leitura anônima ampla
  for (const [label, sql] of [
    ['supabase_schema.sql', supabaseSchemaSql],
    ['schemaService.getFullSchemaSQL()', fullSchemaSql]
  ] as const) {
    assert.ok(!sql.includes('CREATE POLICY "Anon Read email_registry"'), `${label} não deve expor email_registry para anon`);
    assert.ok(!sql.includes('CREATE POLICY "Public Access '), `${label} não deve criar políticas Public Access`);
    assert.ok(sql.includes('DROP POLICY IF EXISTS "Anon Read email_registry" ON public.email_registry;'), `${label} deve remover política anônima antiga de email_registry`);
    assert.ok(sql.includes('REVOKE ALL ON TABLE public.email_registry FROM anon;'), `${label} deve revogar acesso anon em email_registry`);
    assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.verify_pre_registration(p_email TEXT)'), `${label} deve criar RPC verify_pre_registration`);
    assert.ok(sql.includes('SECURITY DEFINER'), `${label} deve marcar verify_pre_registration como SECURITY DEFINER`);
    assert.ok(sql.includes("id <> 'system_units_registry'"), `${label} deve ignorar system_units_registry na verificação de primeiro acesso`);
    assert.ok(!sql.includes("'pin'"), `${label} não deve expor PIN via RPC`);
  }

  // 3. Tipos de coluna e padrões acadêmicos
  assert.equal(schemaService.getColumnType('registration_number', 'students'), 'TEXT');
  assert.equal(schemaService.getColumnType('transaction_id', 'pix_reconciliations'), 'TEXT');
  assert.equal(schemaService.getColumnType('approval_grade', 'academic_parameters'), 'NUMERIC(5,2) DEFAULT 7.0');
  assert.equal(schemaService.getColumnType('recovery_grade', 'academic_parameters'), 'NUMERIC(5,2) DEFAULT 5.0');
  assert.equal(schemaService.getColumnType('failure_grade', 'academic_parameters'), 'NUMERIC(5,2) DEFAULT 4.9');
  assert.equal(schemaService.getColumnType('absence_limit_percentage', 'academic_parameters'), 'NUMERIC(5,2) DEFAULT 25.0');
  assert.equal(schemaService.getColumnType('weight', 'assessments'), 'NUMERIC(5,2) DEFAULT 10.0');

  assert.ok(supabaseSchemaSql.includes('approval_grade NUMERIC(5,2) DEFAULT 7.0'));
  assert.ok(supabaseSchemaSql.includes('recovery_grade NUMERIC(5,2) DEFAULT 5.0'));
  assert.ok(supabaseSchemaSql.includes('failure_grade NUMERIC(5,2) DEFAULT 4.9'));

  // 4. Índices únicos parciais e remoção de UNIQUE legados em strings vazias
  for (const [label, sql] of [
    ['supabase_schema.sql', supabaseSchemaSql],
    ['schemaService.getFullSchemaSQL()', fullSchemaSql],
    ['schemaService.getPerformanceIndexesSQL()', perfSql]
  ] as const) {
    assert.ok(sql.includes('DROP CONSTRAINT IF EXISTS students_registration_number_key'), `${label} deve remover constraint UNIQUE antiga de RA`);
    assert.ok(sql.includes('DROP CONSTRAINT IF EXISTS pix_reconciliations_transaction_id_key'), `${label} deve remover constraint UNIQUE antiga de PIX`);
    assert.ok(sql.includes("WHERE registration_number IS NOT NULL AND btrim(registration_number) <> ''"), `${label} deve usar índice único parcial para RA`);
    assert.ok(sql.includes("WHERE transaction_id IS NOT NULL AND btrim(transaction_id) <> ''"), `${label} deve usar índice único parcial para PIX`);
  }

  const fixMissingSql = schemaService.generateFixSQL({
    report: {
      email_registry: { status: 'missing_table', existing: [], missing: ['id', 'email', 'role'] },
      students: { status: 'missing_table', existing: [], missing: ['id', 'registration_number', 'name'] }
    }
  });
  assert.ok(!fixMissingSql.includes('registration_number TEXT UNIQUE'), 'generateFixSQL não deve gerar TEXT UNIQUE em registration_number');
  assert.ok(!fixMissingSql.includes('CREATE POLICY "Anon Read email_registry"'), 'generateFixSQL não deve gerar leitura anônima em email_registry');

  // 5. Cobertura dos scripts de Unidades e Financeiro
  assert.ok(SUPABASE_UNITS_MIGRATION_SQL.includes('ADD COLUMN IF NOT EXISTS color TEXT'));
  assert.ok(SUPABASE_UNITS_MIGRATION_SQL.includes('public.financial_settings ADD COLUMN IF NOT EXISTS unit_id'));
  assert.ok(SUPABASE_UNITS_MIGRATION_SQL.includes('public.academic_calendar_versions ADD COLUMN IF NOT EXISTS unit_id'));
  assert.ok(SUPABASE_UNITS_MIGRATION_SQL.includes('idx_calendar_versions_year_unit'));
  assert.ok(finSql.includes('ADD COLUMN IF NOT EXISTS unit_id'));
  assert.ok(finSql.includes('ADD COLUMN IF NOT EXISTS updated_at'));

  console.log('All schema & security parity tests passed!');
}

runTests();
