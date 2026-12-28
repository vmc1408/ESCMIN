import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_OVERRIDE_REASON_LENGTH,
  buildCertificateOverrideFields,
  evaluateCertificateEligibility,
  findDuplicateCertificate,
  formatOverrideAuditTooltip,
  isCertificateOverride,
  validateAdminOverride,
} from '../src/lib/certificateRules';
import { sanitizeCertificateOverrideFieldsForRestore } from '../src/services/backupService';

test('evaluateCertificateEligibility enforces Aprovado status for all document types', () => {
  const result = evaluateCertificateEligibility({
    student: { id: 's1', start_date: '2020-01-10', class_id: 'c1' },
    studentClass: { is_special: false },
    finalStatus: 'Reprovado',
    certificateType: 'conclusão',
    issuanceDate: '2026-12-27',
    grades: [],
    approvalGrade: 7,
  });

  assert.equal(result.eligible, false);
  assert.equal(result.blockKind, 'status');
  assert.match(result.blockMessage, /Reprovado/);
});

test('evaluateCertificateEligibility enforces diploma duration/disciplines criteria', () => {
  const blockedRegular = evaluateCertificateEligibility({
    student: { id: 's1', start_date: '2024-02-01', class_id: 'c1' },
    studentClass: { is_special: false },
    finalStatus: 'Aprovado',
    certificateType: 'diploma',
    issuanceDate: '2026-12-27',
    grades: Array.from({ length: 10 }, (_, i) => ({
      student_id: 's1',
      period: 'Resultado Final',
      value: 8.5 + (i * 0),
    })),
    approvalGrade: 7,
  });
  assert.equal(blockedRegular.eligible, false);
  assert.equal(blockedRegular.blockKind, 'diploma');
  assert.equal(blockedRegular.yearsCompleted, 2);
  assert.equal(blockedRegular.completedDisciplines, 10);

  const allowedByDisciplines = evaluateCertificateEligibility({
    student: { id: 's1', start_date: '2025-02-01', class_id: 'c1' },
    studentClass: { is_special: false },
    finalStatus: 'Aprovado',
    certificateType: 'diploma',
    issuanceDate: '2026-12-27',
    grades: Array.from({ length: 16 }, () => ({
      student_id: 's1',
      period: 'Resultado Final',
      value: '7,0',
    })),
    approvalGrade: 7,
  });
  assert.equal(allowedByDisciplines.eligible, true);
  assert.equal(allowedByDisciplines.blockKind, 'none');

  const blockedSpecial = evaluateCertificateEligibility({
    student: { id: 's2', start_date: '2026-03-01', class_id: 'c2' },
    studentClass: { is_special: true },
    finalStatus: 'Aprovado',
    certificateType: 'diploma',
    issuanceDate: '2026-12-27',
    grades: [],
    approvalGrade: 7,
  });
  assert.equal(blockedSpecial.eligible, false);
  assert.equal(blockedSpecial.minYearsRequired, 1);

  const allowedSpecial = evaluateCertificateEligibility({
    student: { id: 's2', start_date: '2025-03-01', class_id: 'c2' },
    studentClass: { is_special: true },
    finalStatus: 'Aprovado',
    certificateType: 'diploma',
    issuanceDate: '2026-12-27',
    grades: [],
    approvalGrade: 7,
  });
  assert.equal(allowedSpecial.eligible, true);
});

test('validateAdminOverride allows only Admin with toggle and minimum justification', () => {
  assert.equal(
    validateAdminOverride({ isAdmin: false, enabled: true, reason: 'Motivo válido longo' }).allowed,
    false
  );
  assert.equal(
    validateAdminOverride({ isAdmin: true, enabled: false, reason: 'Motivo válido longo' }).allowed,
    false
  );
  assert.equal(MIN_OVERRIDE_REASON_LENGTH, 1);
  assert.equal(
    validateAdminOverride({ isAdmin: true, enabled: true, reason: '    ' }).allowed,
    false
  );
  const oneCharOk = validateAdminOverride({
    isAdmin: true,
    enabled: true,
    reason: ' X ',
  });
  assert.equal(oneCharOk.allowed, true);
  assert.equal(oneCharOk.sanitizedReason, 'X');
  const ok = validateAdminOverride({
    isAdmin: true,
    enabled: true,
    reason: `  ${'A'.repeat(MIN_OVERRIDE_REASON_LENGTH)}  `,
  });
  assert.equal(ok.allowed, true);
  assert.equal(ok.sanitizedReason.length, MIN_OVERRIDE_REASON_LENGTH);
});

test('buildCertificateOverrideFields produces clean audit fields for normal and override flows', () => {
  const normal = buildCertificateOverrideFields({
    isAdmin: true,
    enabled: false,
    reason: '',
    userId: 'u1',
    userName: 'Admin',
  });
  assert.deepEqual(normal, {
    is_override: false,
    override_reason: null,
    override_by: null,
    override_by_name: null,
    override_at: null,
  });

  const override = buildCertificateOverrideFields({
    isAdmin: true,
    enabled: true,
    reason: 'Emissão emergencial em implantação',
    userId: 'admin-1',
    userName: 'Mauricio Admin',
    nowIso: '2026-12-27T18:00:00.000Z',
  });
  assert.deepEqual(override, {
    is_override: true,
    override_reason: 'Emissão emergencial em implantação',
    override_by: 'admin-1',
    override_by_name: 'Mauricio Admin',
    override_at: '2026-12-27T18:00:00.000Z',
  });

  assert.equal(isCertificateOverride(override), true);
  assert.equal(isCertificateOverride(normal), false);
  const tooltip = formatOverrideAuditTooltip(override);
  assert.match(tooltip, /Mauricio Admin/);
  assert.match(tooltip, /Emissão emergencial/);
});

test('sanitizeCertificateOverrideFieldsForRestore safely handles legacy and v5+ backup records', () => {
  const legacy: any = { id: 'c1', student_id: 's1', type: 'conclusão' };
  sanitizeCertificateOverrideFieldsForRestore(legacy);
  assert.equal(typeof legacy.issuance_date, 'string');
  assert.equal(legacy.is_override, false);
  assert.equal(legacy.override_reason, null);
  assert.equal(legacy.override_by, null);
  assert.equal(legacy.override_by_name, null);
  assert.equal(legacy.override_at, null);

  const staleNonOverride: any = {
    id: 'c2',
    issuance_date: '2026-12-01',
    is_override: 'false',
    override_reason: 'sobra antiga',
    override_by: 'x',
    override_at: '2026-12-01T00:00:00.000Z',
  };
  sanitizeCertificateOverrideFieldsForRestore(staleNonOverride);
  assert.equal(staleNonOverride.is_override, false);
  assert.equal(staleNonOverride.override_reason, null);
  assert.equal(staleNonOverride.override_at, null);

  const restoredOverride: any = {
    id: 'c3',
    issuance_date: '2026-12-10',
    is_override: 'true',
    override_reason: '  Histórico físico validado  ',
    override_by: '  admin-9 ',
    override_by_name: '',
    override_at: '',
    created_at: '2026-12-10T15:30:00.000Z',
  };
  sanitizeCertificateOverrideFieldsForRestore(restoredOverride);
  assert.equal(restoredOverride.is_override, true);
  assert.equal(restoredOverride.override_reason, 'Histórico físico validado');
  assert.equal(restoredOverride.override_by, 'admin-9');
  assert.equal(restoredOverride.override_by_name, 'Administrador');
  assert.equal(restoredOverride.override_at, '2026-12-10T15:30:00.000Z');
});

test('findDuplicateCertificate prevents same student + type + course regardless of case, accents, or extra spaces', () => {
  const existing = [
    {
      id: 'doc-1',
      student_id: 'student-1',
      type: 'conclusão',
      course: 'Doutrina Social da Igreja 2026',
      issuance_date: '2026-12-27',
      verification_code: 'ABC123',
    },
  ];

  // Exact match with different case, missing accent, and extra spaces
  const dup = findDuplicateCertificate(existing, {
    studentId: 'student-1',
    type: 'CONCLUSAO',
    course: '  doutrina   social da igreja 2026  ',
  });
  assert.equal(dup?.id, 'doc-1');

  // Different document type is allowed
  assert.equal(
    findDuplicateCertificate(existing, {
      studentId: 'student-1',
      type: 'diploma',
      course: 'Doutrina Social da Igreja 2026',
    }),
    null
  );

  // Different course is allowed
  assert.equal(
    findDuplicateCertificate(existing, {
      studentId: 'student-1',
      type: 'conclusão',
      course: 'Teologia Pastoral 2026',
    }),
    null
  );

  // Different student is allowed
  assert.equal(
    findDuplicateCertificate(existing, {
      studentId: 'student-2',
      type: 'conclusão',
      course: 'Doutrina Social da Igreja 2026',
    }),
    null
  );
});
