import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatLocalYYYYMMDD,
  getTodayLocalYYYYMMDD,
  parseSafeDateOrNull,
  parseSafeDate
} from '../src/lib/utils';

function runTests() {
  // 1. Timezone-safe local YYYY-MM-DD formatting (avoiding late-night UTC day shift)
  const lateNightLocal = new Date(2026, 11, 31, 23, 55, 0); // 31/12/2026 23:55 hora local
  assert.equal(
    formatLocalYYYYMMDD(lateNightLocal),
    '2026-12-31',
    'formatLocalYYYYMMDD deve preservar o dia calendário local mesmo próximo à meia-noite'
  );

  const earlyMorningJan1 = new Date(2026, 0, 1, 0, 5, 0); // 01/01/2026 00:05 hora local
  assert.equal(
    formatLocalYYYYMMDD(earlyMorningJan1),
    '2026-01-01',
    'formatLocalYYYYMMDD deve preservar 01/01 sem voltar para 31/12 do ano anterior'
  );

  assert.match(
    getTodayLocalYYYYMMDD(),
    /^\d{4}-\d{2}-\d{2}$/,
    'getTodayLocalYYYYMMDD deve retornar formato YYYY-MM-DD válido'
  );

  // 2. parseSafeDateOrNull: pure date strings and BR dates without UTC year/day shift
  const jan1Iso = parseSafeDateOrNull('2026-01-01');
  assert.ok(jan1Iso !== null);
  assert.equal(jan1Iso!.getFullYear(), 2026);
  assert.equal(jan1Iso!.getMonth(), 0);
  assert.equal(jan1Iso!.getDate(), 1);

  const novBr = parseSafeDateOrNull('02/11/2026');
  assert.ok(novBr !== null);
  assert.equal(novBr!.getFullYear(), 2026);
  assert.equal(novBr!.getMonth(), 10);
  assert.equal(novBr!.getDate(), 2);

  assert.equal(parseSafeDateOrNull(''), null);
  assert.equal(parseSafeDateOrNull(undefined), null);
  assert.equal(parseSafeDateOrNull('data-invalida'), null);
  assert.equal(parseSafeDateOrNull('2026-02-31'), null);
  assert.equal(parseSafeDateOrNull('275760-01-01'), null);

  // parseSafeDate keeps valid date intact
  const parsedSafe = parseSafeDate('2025-05-15');
  assert.equal(parsedSafe.getFullYear(), 2025);
  assert.equal(parsedSafe.getMonth(), 4);
  assert.equal(parsedSafe.getDate(), 15);

  // 3. RBAC route guards alignment in App.tsx (no privilege bypass via direct route)
  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(
    appSrc.includes('path="bulletin" element={<ProtectedRoute requiredModule="/bulletin">'),
    'Rota /bulletin deve exigir permissão específica /bulletin (bloqueando professores)'
  );
  assert.ok(
    appSrc.includes('path="backup" element={<ProtectedRoute requiredModule="/backup">'),
    'Rota /backup deve exigir permissão específica /backup'
  );
  assert.ok(
    appSrc.includes('path="archive" element={<ProtectedRoute requiredModule="/archive">'),
    'Rota /archive deve exigir permissão específica /archive (exclusiva admin)'
  );

  // 4. Users.tsx privilege escalation guards
  const usersSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/Users.tsx'), 'utf8');
  assert.ok(
    usersSrc.includes("if (!isAdmin) {") && usersSrc.includes("if (formData.role === 'admin')"),
    'Users.tsx deve bloquear atribuição de perfil Administrador por usuários não-admin'
  );
  assert.ok(
    usersSrc.includes("{isAdmin && <option value=\"admin\">Administrador Geral</option>}"),
    'Opção de cargo Administrador só deve estar disponível para Administradores'
  );

  // 5. No remaining UTC toISOString().split('T')[0] calls in src/
  const walkSrc = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkSrc(full));
      else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
    }
    return out;
  };
  for (const file of walkSrc(path.resolve(process.cwd(), 'src'))) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(process.cwd(), file);
    assert.ok(
      !content.includes("toISOString().split('T')[0]") && !content.includes('toISOString().slice(0, 10)'),
      `Arquivo ${rel} não deve usar toISOString().split('T')[0] / slice(0, 10)`
    );

    const invalidShadeRegex = /\b(?:bg|text|border|ring|from|to|via|divide|placeholder)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(\d+)\b/g;
    const validScales = new Set(['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950']);
    let m: RegExpExecArray | null;
    while ((m = invalidShadeRegex.exec(content)) !== null) {
      assert.ok(
        validScales.has(m[1]),
        `Classe Tailwind inválida encontrada em ${rel}: ${m[0]}`
      );
    }
  }

  // 6. Excel serial number parsing at local noon (no -1 day UTC-3 shift)
  const excel2026Jan1 = parseSafeDateOrNull(46023);
  assert.ok(excel2026Jan1 !== null);
  assert.equal(excel2026Jan1!.getFullYear(), 2026);
  assert.equal(excel2026Jan1!.getMonth(), 0);
  assert.equal(excel2026Jan1!.getDate(), 1);
  assert.equal(excel2026Jan1!.getHours(), 12);

  const excel2025Jan1 = parseSafeDateOrNull(45658);
  assert.ok(excel2025Jan1 !== null);
  assert.equal(formatLocalYYYYMMDD(excel2025Jan1!), '2025-01-01');

  // 7. Import.tsx unit scoping, canonical class_id resolution, and date normalization
  const importSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/Import.tsx'), 'utf8');
  assert.ok(
    importSrc.includes('useUnits()') && importSrc.includes('selectedUnitId'),
    'Import.tsx deve integrar useUnits() para respeitar o polo selecionado'
  );
  assert.ok(
    importSrc.includes('matchedCls.id') && importSrc.includes('unit_id'),
    'Import.tsx deve resolver class_id canônico da turma e atribuir unit_id'
  );

  // 8. Reports.tsx timezone-safe diploma issuance year check
  const reportsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/Reports.tsx'), 'utf8');
  assert.ok(
    !reportsSrc.includes('new Date(certificateForm.issuance_date)'),
    'Reports.tsx não deve usar new Date(certificateForm.issuance_date) diretamente (risco de fuso horário)'
  );

  // 9. canDelete RBAC guards in Documents, StudentFicha, PixConference, Diocese & Sidebar admin guard
  for (const guardedPage of [
    'src/pages/Documents.tsx',
    'src/pages/StudentFicha.tsx',
    'src/pages/PixConference.tsx',
    'src/pages/Diocese.tsx'
  ]) {
    const srcText = fs.readFileSync(path.resolve(process.cwd(), guardedPage), 'utf8');
    assert.ok(
      srcText.includes('canDelete') && srcText.includes('{canDelete &&'),
      `${guardedPage} deve verificar canDelete e ocultar ações de exclusão para perfis sem privilégio`
    );
  }

  const sidebarSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Sidebar.tsx'), 'utf8');
  assert.ok(
    sidebarSrc.includes("/settings?tab=database") && sidebarSrc.includes("requiredRole: 'admin'"),
    'Sidebar.tsx deve restringir o atalho /settings?tab=database ao perfil admin'
  );

  console.log('✓ Todos os testes de lógica, datas, UI e segurança da Fase 2 passaram!');
}

runTests();
