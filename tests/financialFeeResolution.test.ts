import assert from 'node:assert/strict';
import {
  financialConfigService,
  normalizeCompetenceMonth,
  toCompetenceKey
} from '../src/services/financialConfigService';
import { FinancialSettings } from '../src/types';

function runTests() {
  // 1. Mid-year general readjustment: 03/2027 -> 120, keeping Jan & Feb 2027 at 100
  {
    const settings: FinancialSettings = {
      id: 'current',
      default_monthly_fee: 90,
      year_fees: [
        { year: 2026, amount: 100 }, // legacy without month -> 01/2026
        { year: 2027, month: 3, amount: 120 }
      ],
      course_fees: [],
      class_fees: [],
      subject_fees: []
    };

    assert.equal(financialConfigService.resolveFee({ year: 2025, month: 6 }, settings), 90);
    assert.equal(financialConfigService.resolveFee({ year: 2026, month: 1 }, settings), 100);
    assert.equal(financialConfigService.resolveFee({ year: 2026, month: 12 }, settings), 100);
    assert.equal(financialConfigService.resolveFee({ year: 2027, month: 0 }, settings), 100); // Matrícula 2027
    assert.equal(financialConfigService.resolveFee({ year: 2027, month: 1 }, settings), 100);
    assert.equal(financialConfigService.resolveFee({ year: 2027, month: 2 }, settings), 100);
    assert.equal(financialConfigService.resolveFee({ year: 2027, month: 3 }, settings), 120);
    assert.equal(financialConfigService.resolveFee({ year: 2027, month: 12 }, settings), 120);
    assert.equal(financialConfigService.resolveFee({ year: 2028, month: 1 }, settings), 120);

    const breakdown = financialConfigService.resolveMonthlyBreakdown([1, 2, 3, 4], { year: 2027 }, settings);
    assert.equal(breakdown.total, 440);
    assert.deepEqual(breakdown.byMonth, { 1: 100, 2: 100, 3: 120, 4: 120 });
  }

  // 2. Class, Subject, Course mid-year readjustments and precedence hierarchy
  {
    const settings: FinancialSettings = {
      id: 'current',
      default_monthly_fee: 100,
      year_fees: [
        { year: 2027, month: 1, amount: 100 },
        { year: 2027, month: 3, amount: 110 }
      ],
      course_fees: [
        { course_id: 'c1', course_name: 'Teologia', amount: 130 }, // fixed base for Teologia
        { course_id: 'c1', course_name: 'Teologia', amount: 150, effective_year: 2027, effective_month: 5 }
      ],
      subject_fees: [
        { subject_id: 's1', subject_name: 'Latim', amount: 140, effective_year: 2027, effective_month: 2 },
        { subject_id: 's1', subject_name: 'Latim', amount: 160, effective_year: 2027, effective_month: 6 }
      ],
      class_fees: [
        { class_id: 't1', class_name: 'TEO-2027', amount: 180, effective_year: 2027, effective_month: 4 }
      ]
    };

    // Student in TEO-2027 (Course Teologia, Subject Latim)
    const params = {
      year: 2027,
      classId: 't1',
      className: 'TEO-2027',
      courseId: 'c1',
      courseName: 'Teologia',
      subjectId: 's1',
      subjectName: 'Latim'
    };

    // Month 1 (Jan): neither Class (04/27) nor Subject (02/27) active -> Course Teologia (Fixed 130)
    assert.equal(financialConfigService.resolveFee({ ...params, month: 1 }, settings), 130);
    // Month 2 (Feb): Subject Latim active from 02/27 (140 > Course)
    assert.equal(financialConfigService.resolveFee({ ...params, month: 2 }, settings), 140);
    // Month 3 (Mar): Subject Latim still 140
    assert.equal(financialConfigService.resolveFee({ ...params, month: 3 }, settings), 140);
    // Month 4 (Apr): Class TEO-2027 active from 04/27 (180 > Subject > Course)
    assert.equal(financialConfigService.resolveFee({ ...params, month: 4 }, settings), 180);
    // Month 6 (Jun): Class TEO-2027 still takes precedence over Subject/Course adjustments
    assert.equal(financialConfigService.resolveFee({ ...params, month: 6 }, settings), 180);

    // Course-only student (not in TEO-2027 or Latim):
    const courseOnly = { year: 2027, courseId: 'c1', courseName: 'Teologia' };
    assert.equal(financialConfigService.resolveFee({ ...courseOnly, month: 4 }, settings), 130);
    assert.equal(financialConfigService.resolveFee({ ...courseOnly, month: 5 }, settings), 150);
  }

  // 3. Direct studentClass.monthly_fee is preserved for months before a future class_fees readjustment
  {
    const settings: FinancialSettings = {
      id: 'current',
      default_monthly_fee: 100,
      year_fees: [],
      course_fees: [],
      class_fees: [
        { class_id: 't2', class_name: 'BIB-2027', amount: 135, effective_year: 2027, effective_month: 3 }
      ],
      subject_fees: []
    };

    const studentClass = {
      id: 't2',
      name: 'BIB-2027',
      monthly_fee: 115
    } as any;

    assert.equal(financialConfigService.resolveFee({ year: 2027, month: 1, studentClass }, settings), 115);
    assert.equal(financialConfigService.resolveFee({ year: 2027, month: 2, studentClass }, settings), 115);
    assert.equal(financialConfigService.resolveFee({ year: 2027, month: 3, studentClass }, settings), 135);
  }

  // 4. Competence key helpers
  {
    assert.equal(toCompetenceKey(2027, 3), 202703);
    assert.equal(normalizeCompetenceMonth(0, 2027), 1);
    assert.equal(normalizeCompetenceMonth('03', 2027), 3);
  }

  console.log('All financial fee resolution tests passed!');
}

runTests();
