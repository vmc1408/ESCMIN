import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeYYYYMMDD,
  extractStudentInactivationDate,
  findRestorableClassStudents,
  buildEnrollmentRestorationPlan,
  buildStudentReactivationPatch,
  doesStudentMatchClassFilter,
  extractInactivationDateFromObservations,
  stampInactivationObservations,
  stripInactivationObservations
} from '../src/lib/studentRestoration.ts';
import { filterStudentsForClass } from '../src/lib/utils.ts';
import { buildDashboardPieOccupationData } from '../src/lib/classFiltering.ts';

describe('studentRestoration', () => {
  it('normalizes YYYY-MM-DD, DD/MM/YYYY and ISO strings safely', () => {
    assert.equal(normalizeYYYYMMDD('2026-12-15'), '2026-12-15');
    assert.equal(normalizeYYYYMMDD('15/12/2026'), '2026-12-15');
    assert.equal(normalizeYYYYMMDD('2026-12-15T10:30:00'), '2026-12-15');
    assert.equal(normalizeYYYYMMDD(''), '');
    assert.equal(normalizeYYYYMMDD(null), '');
  });

  it('stamps, extracts and strips inactivation date/reason tags in observations', () => {
    const stamped = stampInactivationObservations('[UNIT_ID:matriz]', '2026-12-15', 'Encerramento da turma');
    assert.equal(extractInactivationDateFromObservations(stamped), '2026-12-15');
    assert.ok(stamped.includes('[INATIVACAO_DATA:2026-12-15]'));
    assert.ok(stamped.includes('[INATIVACAO_MOTIVO:Encerramento da turma]'));

    const stripped = stripInactivationObservations(stamped);
    assert.equal(stripped, '[UNIT_ID:matriz]');
    assert.equal(extractInactivationDateFromObservations(stripped), '');
  });

  it('prioritizes explicit inactivation_date and observation fallback over updated_at', () => {
    const withExplicit = extractStudentInactivationDate(
      { id: 's1', status: 'Inativo', inactivation_date: '2026-12-15', updated_at: '2026-12-10T10:00:00' },
      []
    );
    assert.equal(withExplicit.date, '2026-12-15');
    assert.equal(withExplicit.isExplicit, true);

    const fromEnrollment = extractStudentInactivationDate(
      { id: 's2', status: 'Inativo', updated_at: '2026-12-10T10:00:00' },
      [{ id: 'e1', class_id: 'cls-1', student_id: 's2', status: 'Inativo', inactivation_date: '2026-12-14' }]
    );
    assert.equal(fromEnrollment.date, '2026-12-14');
    assert.equal(fromEnrollment.isExplicit, true);

    const fromObsTag = extractStudentInactivationDate(
      {
        id: 's-obs',
        status: 'Inativo',
        observations: '[UNIT_ID:matriz] [INATIVACAO_DATA:2026-12-15]',
        updated_at: '2026-12-10T10:00:00'
      },
      []
    );
    assert.equal(fromObsTag.date, '2026-12-15');
    assert.equal(fromObsTag.isExplicit, true);

    const fromFallback = extractStudentInactivationDate(
      { id: 's3', status: 'Inativo', updated_at: '2026-12-15T09:00:00' },
      []
    );
    assert.equal(fromFallback.date, '2026-12-15');
    assert.equal(fromFallback.isExplicit, false);
  });

  it('finds restorable inactive students via direct class_id, normalized RA enrollments, or attendance/grade history', () => {
    const students = [
      { id: 's-today', name: 'Ana Paula', status: 'Inativo', class_id: 'cls-1', inactivation_date: '2026-12-15' },
      { id: 's-enr-today', name: 'Bruno Silva', status: 'Inativo', registration_number: '000002/2026', updated_at: '2026-12-15T08:00:00' },
      { id: 's-old', name: 'Carlos Dias', status: 'Inativo', class_id: 'cls-1', inactivation_date: '2025-11-20' },
      { id: 's-history', name: 'Eva Mendes', status: 'Inativo', class_id: null, observations: '[INATIVACAO_DATA:2026-12-15]' },
      { id: 's-active', name: 'Daniela Luz', status: 'Ativo', class_id: 'cls-1' },
      { id: 's-active-hist', name: 'Felipe Gomes', status: 'Ativo', class_id: 'cls-2' },
      { id: 's-other', name: 'Eduardo Rocha', status: 'Inativo', class_id: 'cls-2', inactivation_date: '2026-12-15' }
    ];

    const enrollments = [
      { id: 'e-bruno', class_id: 'cls-1', student_id: '2/2026', status: 'Inativo', inactivation_date: '2026-12-15' },
      { id: 'e-daniela', class_id: 'cls-1', student_id: 's-active', status: 'Ativo' }
    ];

    const attendances = [
      { id: 'a1', class_id: 'cls-1', student_id: 's-history' },
      { id: 'a2', class_id: 'cls-1', student_id: 's-active-hist' }
    ];

    const todayOnly = findRestorableClassStudents({
      students,
      classId: 'cls-1',
      enrollments,
      attendances,
      dateFilterMode: 'date',
      targetDate: '2026-12-15'
    });

    assert.deepEqual(
      todayOnly.map(r => r.student.id),
      ['s-today', 's-enr-today', 's-history']
    );
    assert.equal(todayOnly[1].linkType, 'enrollment');
    assert.equal(todayOnly[2].linkType, 'history');

    const allInactive = findRestorableClassStudents({
      students,
      classId: 'cls-1',
      enrollments,
      attendances,
      dateFilterMode: 'all',
      targetDate: '2026-12-15'
    });

    assert.deepEqual(
      allInactive.map(r => r.student.id),
      ['s-today', 's-enr-today', 's-old', 's-history']
    );
  });

  it('filters class students cleanly across Ativo, Inativo, and Todos including inactive enrollments', () => {
    const inactiveWithClosedEnr = { id: 's1', status: 'Inativo', class_id: null, registration_number: '000010/2026' };
    const activeTransferredAway = { id: 's2', status: 'Ativo', class_id: 'cls-1' };
    const activeInClass = { id: 's3', status: 'Ativo', class_id: 'cls-1' };

    const enrollments = [
      { id: 'e1', class_id: 'cls-1', student_id: '10/2026', status: 'Inativo' },
      { id: 'e2-old', class_id: 'cls-1', student_id: 's2', status: 'Inativo' },
      { id: 'e2-new', class_id: 'cls-2', student_id: 's2', status: 'Ativo' },
      { id: 'e3', class_id: 'cls-1', student_id: 's3', status: 'Ativo' }
    ];

    assert.equal(
      doesStudentMatchClassFilter({ student: inactiveWithClosedEnr, classId: 'cls-1', enrollments, statusFilter: 'Inativo' }),
      true
    );
    assert.equal(
      doesStudentMatchClassFilter({ student: inactiveWithClosedEnr, classId: 'cls-1', enrollments, statusFilter: 'Todos' }),
      true
    );
    assert.equal(
      doesStudentMatchClassFilter({ student: inactiveWithClosedEnr, classId: 'cls-1', enrollments, statusFilter: 'Ativo' }),
      false
    );

    assert.equal(
      doesStudentMatchClassFilter({ student: activeTransferredAway, classId: 'cls-1', enrollments, statusFilter: 'Ativo' }),
      false
    );
    assert.equal(
      doesStudentMatchClassFilter({ student: activeInClass, classId: 'cls-1', enrollments, statusFilter: 'Ativo' }),
      true
    );
  });

  it('builds clean reactivation patch resetting legacy inactive flags and restoring valid class_id', () => {
    const validClassIds = new Set(['cls-target', 'cls-other']);
    const patch = buildStudentReactivationPatch({
      student: {
        id: 's1',
        status: 'Inativo',
        is_former_student: true,
        active: false,
        is_active: false,
        class_id: 'cls-deleted',
        inactivation_date: '2026-12-15',
        inactivation_reason: 'Turma fechada',
        observations: '[UNIT_ID:matriz] [INATIVACAO_DATA:2026-12-15] [INATIVACAO_MOTIVO:Turma fechada]'
      },
      targetClassId: 'cls-target',
      validClassIds,
      hasActiveOtherClass: false
    });

    assert.equal(patch.status, 'Ativo');
    assert.equal(patch.inactivation_date, null);
    assert.equal(patch.inactivation_reason, null);
    assert.equal(patch.is_former_student, false);
    assert.equal(patch.active, true);
    assert.equal(patch.is_active, true);
    assert.equal(patch.class_id, 'cls-target');
    assert.equal(patch.observations, '[UNIT_ID:matriz]');
  });

  it('reactivates matching closed enrollment without duplicating or splitting dates, and preserves older closed cycles', () => {
    const sameDayPlan = buildEnrollmentRestorationPlan({
      student: { id: 's1', inactivation_date: '2026-12-15' },
      studentEnrollments: [
        {
          id: 'enr-1',
          class_id: 'cls-1',
          student_id: 's1',
          status: 'Inativo',
          enrollment_date: '2026-02-01',
          inactivation_date: '2026-12-15'
        }
      ],
      targetClassId: 'cls-1',
      restorationTargetDate: '2026-12-15',
      todayDate: '2026-12-15'
    });

    assert.equal(sameDayPlan.alreadyActiveInTarget, false);
    assert.deepEqual(sameDayPlan.reactivateEnrollmentIds, ['enr-1']);
    assert.equal(sameDayPlan.createEnrollment, false);

    const oldCyclePlan = buildEnrollmentRestorationPlan({
      student: { id: 's2', inactivation_date: '2025-11-30' },
      studentEnrollments: [
        {
          id: 'enr-old',
          class_id: 'cls-1',
          student_id: 's2',
          status: 'Concluído',
          enrollment_date: '2025-02-01',
          inactivation_date: '2025-11-30'
        }
      ],
      targetClassId: 'cls-1',
      restorationTargetDate: '2025-11-30',
      todayDate: '2026-12-15'
    });

    assert.equal(oldCyclePlan.alreadyActiveInTarget, false);
    assert.deepEqual(oldCyclePlan.reactivateEnrollmentIds, []);
    assert.equal(oldCyclePlan.createEnrollment, true);
    assert.equal(oldCyclePlan.enrollmentDateForNew, '2026-12-15');

    const alreadyActivePlan = buildEnrollmentRestorationPlan({
      student: { id: 's3' },
      studentEnrollments: [
        { id: 'enr-active', class_id: 'cls-1', student_id: 's3', status: 'Ativo' }
      ],
      targetClassId: 'cls-1',
      todayDate: '2026-12-15'
    });

    assert.equal(alreadyActivePlan.alreadyActiveInTarget, true);
    assert.equal(alreadyActivePlan.createEnrollment, false);
    assert.deepEqual(alreadyActivePlan.reactivateEnrollmentIds, []);
  });

  it('aligns filterStudentsForClass with doesStudentMatchClassFilter on RA enrollments, stale class_id, and parallel seats', () => {
    const students = [
      { id: 's-ra', name: 'Aluno RA', status: 'Ativo', class_id: null, registration_number: '002530/2026' },
      { id: 's-stale-inact', name: 'Aluno Egresso Turma', status: 'Ativo', class_id: 'cls-a', registration_number: '002531/2026' },
      { id: 's-moved-ra', name: 'Aluno Transferido RA', status: 'Ativo', class_id: 'cls-a', registration_number: '002532/2026' },
      { id: 's-former', name: 'Aluno Flag Legada', status: 'Ativo', is_former_student: true, class_id: 'cls-a' }
    ];

    const enrollments = [
      { id: 'e1', class_id: 'cls-a', student_id: '2530/2026', status: 'Ativo' },
      { id: 'e2', class_id: 'cls-a', student_id: '2531/2026', status: 'Inativo' },
      { id: 'e3', class_id: 'cls-b', student_id: '2532/2026', status: 'Ativo' }
    ];

    const clsAMembers = filterStudentsForClass(students, 'cls-a', enrollments, true);
    const clsBMembers = filterStudentsForClass(students, 'cls-b', enrollments, true);

    assert.deepEqual(clsAMembers.map(s => s.id), ['s-ra']);
    assert.deepEqual(clsBMembers.map(s => s.id), ['s-moved-ra']);

    // Verify 100% parity with Students page doesStudentMatchClassFilter
    for (const s of students.filter(st => !st.is_former_student)) {
      assert.equal(
        clsAMembers.some(m => m.id === s.id),
        doesStudentMatchClassFilter({ student: s, classId: 'cls-a', enrollments, statusFilter: 'Ativo' })
      );
      assert.equal(
        clsBMembers.some(m => m.id === s.id),
        doesStudentMatchClassFilter({ student: s, classId: 'cls-b', enrollments, statusFilter: 'Ativo' })
      );
    }

    const pie = buildDashboardPieOccupationData(
      [
        { id: 'cls-a', code: 'A', name: 'Turma A', count: 2, percentage: 50, studentIds: ['s1', 's2'] },
        { id: 'cls-b', code: 'B', name: 'Turma B', count: 2, percentage: 50, studentIds: ['s2', 's3'] }
      ],
      ['#2563eb', '#059669']
    );
    const distinctIds = new Set(pie.flatMap(item => item.studentIds || []));
    assert.equal(distinctIds.size, 3);
  });
});
