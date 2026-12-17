import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeClassStatus,
  matchesClassStatusFilter,
  resolveEffectiveClassAcademicYearFilter,
  sanitizeClassPersistPayload,
  isClassActiveInAcademicYearCycle,
  buildDashboardPieOccupationData
} from '../src/lib/classFiltering.ts';

describe('classFiltering', () => {
  it('normalizes canonical and legacy closed class statuses to Encerrada', () => {
    assert.equal(normalizeClassStatus('Encerrada'), 'Encerrada');
    assert.equal(normalizeClassStatus('  encerrado '), 'Encerrada');
    assert.equal(normalizeClassStatus('Concluída'), 'Encerrada');
    assert.equal(normalizeClassStatus('Curso Concluído'), 'Encerrada');
    assert.equal(normalizeClassStatus('Arquivado'), 'Encerrada');
    assert.equal(normalizeClassStatus('Inativo'), 'Inativo');
    assert.equal(normalizeClassStatus('Ativo'), 'Ativo');
    assert.equal(normalizeClassStatus(undefined), 'Ativo');
  });

  it('matches class status filters accurately regardless of casing or legacy labels', () => {
    assert.equal(matchesClassStatusFilter('Encerrada', 'Encerrada'), true);
    assert.equal(matchesClassStatusFilter('Curso Concluído', 'Encerrada'), true);
    assert.equal(matchesClassStatusFilter('Ativo', 'Encerrada'), false);
    assert.equal(matchesClassStatusFilter('Inativo', 'Inativo'), true);
    assert.equal(matchesClassStatusFilter('Encerrada', 'Todos'), true);
  });

  it('expands implicit ATUAL year filter to Todos when viewing Encerrada or Inativo classes', () => {
    assert.equal(resolveEffectiveClassAcademicYearFilter('ATUAL', 'Encerrada'), 'Todos');
    assert.equal(resolveEffectiveClassAcademicYearFilter('ATUAL', 'Inativo'), 'Todos');
    assert.equal(resolveEffectiveClassAcademicYearFilter('ATUAL', 'Ativo'), 'ATUAL');
    assert.equal(resolveEffectiveClassAcademicYearFilter('ATUAL', 'Todos'), 'ATUAL');
    // Explicit year selection must be preserved
    assert.equal(resolveEffectiveClassAcademicYearFilter('2025', 'Encerrada'), '2025');
    assert.equal(resolveEffectiveClassAcademicYearFilter('2026', 'Encerrada'), '2026');
  });

  it('sanitizes synthetic UI fields before saving class updates', () => {
    const clean = sanitizeClassPersistPayload({
      id: 'cls-1',
      name: 'TEOLOGIA 2023/2026',
      status: 'Encerrada',
      is_special: false,
      start_year: '2023',
      subject_id_sem1_h1: 'sub-1',
      monthly_fee: 100
    });

    assert.equal(clean.id, 'cls-1');
    assert.equal(clean.status, 'Encerrada');
    assert.equal('is_special' in clean, false);
    assert.equal('start_year' in clean, false);
    assert.equal('subject_id_sem1_h1' in clean, false);
    assert.equal('monthly_fee' in clean, false);
  });

  it('keeps reactivated older cohorts and classes with stale end_date visible on Dashboard ATUAL', () => {
    const reactivated2022 = { id: 'c-2022', status: 'Ativo', end_date: '2025-12-20' };
    const closed2024 = { id: 'c-2024', status: 'Encerrada' };
    const future2027 = { id: 'c-2027', status: 'Ativo', year: '2027', start_year: '2027' };

    assert.equal(
      isClassActiveInAcademicYearCycle({
        cls: reactivated2022,
        selectedYear: 'ATUAL',
        currentYearNum: 2026,
        startYear: 2022,
        requireActiveStatusInCurrentYear: true
      }),
      true
    );

    assert.equal(
      isClassActiveInAcademicYearCycle({
        cls: closed2024,
        selectedYear: 'ATUAL',
        currentYearNum: 2026,
        startYear: 2024,
        requireActiveStatusInCurrentYear: true
      }),
      false
    );

    // Closed classes remain visible in Classes management ATUAL when requireActiveStatusInCurrentYear is false
    assert.equal(
      isClassActiveInAcademicYearCycle({
        cls: closed2024,
        selectedYear: 'ATUAL',
        currentYearNum: 2026,
        startYear: 2024,
        requireActiveStatusInCurrentYear: false
      }),
      true
    );

    // Future cohort stays separated unless habilitated
    assert.equal(
      isClassActiveInAcademicYearCycle({
        cls: future2027,
        selectedYear: 'ATUAL',
        currentYearNum: 2026,
        startYear: 2027,
        requireActiveStatusInCurrentYear: true
      }),
      false
    );

    assert.equal(
      isClassActiveInAcademicYearCycle({
        cls: future2027,
        selectedYear: 'ATUAL',
        currentYearNum: 2026,
        startYear: 2027,
        habilitatedMap: { '2026': ['c-2027'] },
        requireActiveStatusInCurrentYear: true
      }),
      true
    );
  });

  it('preserves active classes with 0 students in Dashboard pie occupation data', () => {
    const result = buildDashboardPieOccupationData(
      [
        { id: 'c1', code: '001', name: 'Turma A', count: 10, percentage: 50 },
        { id: 'c2', code: '002', name: 'Turma Reativada', count: 0, percentage: 0 }
      ],
      ['#111', '#222']
    );

    assert.equal(result.length, 2);
    assert.equal(result[0].percentage, 100);
    assert.equal(result[1].id, 'c2');
    assert.equal(result[1].count, 0);
    assert.equal(result[1].percentage, 0);
  });
});

