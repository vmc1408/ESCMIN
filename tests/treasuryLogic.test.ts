import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIOCESAN_CHART_OF_ACCOUNTS_SEED,
  getSeedParentCode
} from '../src/data/diocesanChartOfAccounts';
import {
  buildBoletimFinanceiroData,
  buildPrestacaoContasData,
  buildTransferRedirectDraft,
  clampHistoryText,
  computeAccountBalance,
  exportBoletimFinanceiroPdf,
  exportPrestacaoContasPdf,
  filterTreasuryTransactions,
  findTransactionValidationIssue,
  formatBrazilianInputLive,
  formatBrazilianMoneyInput,
  formatLedgerNumber,
  hasMinimumHistorySearchCriteria,
  isChartAccountCompatibleWithDirection,
  isInternalTransferRedirectCode,
  isStandardHistoryCompatibleWithDirection,
  isTransferChartAccount,
  MAX_COMPLEMENTARY_HISTORY_LENGTH,
  MAX_HISTORY_TEMPLATE_LENGTH,
  parseBrazilianCurrency,
  resolveAutomaticCostCenterUnitId,
  resolveFinancialAccountByCode,
  resolveStandardHistoryByCode,
  validateTransactionEntries
} from '../src/services/treasuryService';
import {
  BoletimFilterOptions,
  ChartOfAccount,
  FinancialAccount,
  FinancialTransaction,
  PrestacaoContasFilterOptions,
  StandardEntry,
  Unit
} from '../src/types';

test('Diocesan Chart of Accounts seed integrity and key reduced codes', () => {
  assert.ok(DIOCESAN_CHART_OF_ACCOUNTS_SEED.length >= 250, 'Expected full diocesan chart of accounts');

  const codes = new Set<string>();
  const reducedCodes = new Set<number>();

  for (const item of DIOCESAN_CHART_OF_ACCOUNTS_SEED) {
    assert.ok(!codes.has(item.code), `Duplicate structural code: ${item.code}`);
    codes.add(item.code);

    if (item.reduced_code !== null && item.reduced_code !== undefined) {
      assert.ok(!reducedCodes.has(item.reduced_code), `Duplicate reduced code: ${item.reduced_code}`);
      reducedCodes.add(item.reduced_code);
    }

    const parent = getSeedParentCode(item.code);
    if (item.level > 1 && parent) {
      assert.ok(item.code.startsWith(parent), `Parent code ${parent} should prefix ${item.code}`);
    }
  }

  for (const requiredCode of [1, 2, 357, 359, 532, 661, 662, 663, 808, 809, 820, 835, 836, 837]) {
    assert.ok(reducedCodes.has(requiredCode), `Missing required reduced code ${requiredCode}`);
  }

  const acc359 = DIOCESAN_CHART_OF_ACCOUNTS_SEED.find(c => c.reduced_code === 359);
  const acc360 = DIOCESAN_CHART_OF_ACCOUNTS_SEED.find(c => c.reduced_code === 360);
  const acc808 = DIOCESAN_CHART_OF_ACCOUNTS_SEED.find(c => c.reduced_code === 808);
  assert.equal(acc359?.name, 'Contribuição Mensal / Mensalidade Escolar');
  assert.equal(acc360?.name, 'Donativos e Doações - Receitas');
  assert.equal(acc808?.name, 'Transferência entre Caixa e Banco / Unidades');
});

const SAMPLE_CASH_ACC: FinancialAccount = {
  id: 'acc-cax-1',
  code: '1',
  name: 'CAIXA GERAL',
  account_category: 'caixa',
  origin: 'CAX',
  initial_balance: 500,
  initial_date: '2026-11-01',
  active: true,
  unit_id: 'matriz'
};

const SAMPLE_TXS: FinancialTransaction[] = [
  {
    id: 'tx-prev',
    launch_number: '000001',
    origin: 'CAX',
    financial_account_id: 'acc-cax-1',
    financial_account_name: 'CAIXA GERAL',
    transaction_date: '2026-11-15',
    direction: 'entrada',
    total_amount: 200,
    chart_reduced_code: 357,
    chart_account_name: 'Contribuição Cursos e encontros',
    is_multipartida: false,
    entries: [],
    attachments: [],
    status: 'confirmado',
    unit_id: 'matriz'
  },
  {
    id: 'tx-day1-in',
    launch_number: '000002',
    origin: 'CAX',
    financial_account_id: 'acc-cax-1',
    financial_account_name: 'CAIXA GERAL',
    transaction_date: '2026-12-01',
    direction: 'entrada',
    total_amount: 300,
    document_number: 'REC-10',
    chart_reduced_code: 357,
    chart_account_name: 'Contribuição Cursos e encontros',
    is_multipartida: false,
    entries: [],
    attachments: [],
    status: 'confirmado',
    unit_id: 'matriz'
  },
  {
    id: 'tx-day1-out-multi',
    launch_number: '000003',
    origin: 'CAX',
    financial_account_id: 'acc-cax-1',
    financial_account_name: 'CAIXA GERAL',
    transaction_date: '2026-12-01',
    direction: 'saida',
    total_amount: 150,
    document_number: 'NF-44',
    is_multipartida: true,
    entries: [
      {
        id: 'p1',
        chart_reduced_code: 661,
        chart_account_name: 'Impressos e Livros',
        amount: 100
      },
      {
        id: 'p2',
        chart_reduced_code: 532,
        chart_account_name: 'TERCEIROS',
        amount: 50
      }
    ],
    attachments: [],
    status: 'confirmado',
    unit_id: 'matriz'
  },
  {
    id: 'tx-canceled',
    launch_number: '000004',
    origin: 'CAX',
    financial_account_id: 'acc-cax-1',
    financial_account_name: 'CAIXA GERAL',
    transaction_date: '2026-12-02',
    direction: 'saida',
    total_amount: 9999,
    chart_reduced_code: 532,
    chart_account_name: 'TERCEIROS',
    is_multipartida: false,
    entries: [],
    attachments: [],
    status: 'cancelado',
    unit_id: 'matriz'
  }
];

test('computeAccountBalance computes initial + entries - exits, respects upToDateInclusive, and ignores canceled transactions', () => {
  const balBeforeDec = computeAccountBalance(SAMPLE_CASH_ACC, SAMPLE_TXS, {
    beforeDateExclusive: '2026-12-01'
  });
  assert.equal(balBeforeDec, 700); // 500 initial + 200 (Nov 15)

  const balUpToNov30 = computeAccountBalance(SAMPLE_CASH_ACC, SAMPLE_TXS, {
    upToDateInclusive: '2026-11-30'
  });
  assert.equal(balUpToNov30, 700); // Excludes Dec 01 entries/exits

  const balUpToDec01 = computeAccountBalance(SAMPLE_CASH_ACC, SAMPLE_TXS, {
    upToDateInclusive: '2026-12-01'
  });
  assert.equal(balUpToDec01, 850); // Includes Dec 01 (+300 - 150)

  const currentBal = computeAccountBalance(SAMPLE_CASH_ACC, SAMPLE_TXS);
  assert.equal(currentBal, 850); // 700 + 300 - 150 (9999 cancelado ignorado)

  // Regressão: conta criada/reconciliada hoje (initial_date = 2026-12-13) com saldo inicial 0
  // deve considerar lançamentos anteriores (ex: 10/12/2026) ao calcular saldo na data
  const zeroInitialAccCreatedLater: FinancialAccount = {
    id: 'facc-matriz-1',
    code: '1',
    name: 'CAIXA MATRIZ',
    account_category: 'caixa',
    origin: 'CAX',
    initial_balance: 0,
    initial_date: '2026-12-13',
    active: true,
    unit_id: 'matriz'
  };
  const retroTx: FinancialTransaction[] = [
    {
      id: 'tx-retro-10',
      launch_number: '000001',
      origin: 'CAX',
      financial_account_id: 'facc-matriz-1',
      financial_account_name: 'CAIXA MATRIZ',
      transaction_date: '2026-12-10',
      direction: 'entrada',
      total_amount: 150,
      chart_reduced_code: 360,
      chart_account_name: 'Donativos e Doações - Receitas',
      is_multipartida: false,
      entries: [],
      attachments: [],
      status: 'confirmado',
      unit_id: 'matriz'
    }
  ];
  assert.equal(
    computeAccountBalance(zeroInitialAccCreatedLater, retroTx, { upToDateInclusive: '2026-12-09' }),
    0
  );
  assert.equal(
    computeAccountBalance(zeroInitialAccCreatedLater, retroTx, { upToDateInclusive: '2026-12-10' }),
    150
  );
  assert.equal(computeAccountBalance(zeroInitialAccCreatedLater, retroTx), 150);
});

test('validateTransactionEntries validates multipartida sum equality and required fields', () => {
  const mismatch = validateTransactionEntries({
    financial_account_id: 'acc-cax-1',
    transaction_date: '2026-12-01',
    total_amount: 150,
    is_multipartida: true,
    entries: [
      { id: '1', chart_reduced_code: 661, chart_account_name: 'Impressos e Livros', amount: 100 },
      { id: '2', chart_reduced_code: 532, chart_account_name: 'TERCEIROS', amount: 40 }
    ]
  });
  assert.equal(mismatch.valid, false);

  const valid = validateTransactionEntries({
    financial_account_id: 'acc-cax-1',
    transaction_date: '2026-12-01',
    total_amount: 150,
    is_multipartida: true,
    entries: [
      { id: '1', chart_reduced_code: 661, chart_account_name: 'Impressos e Livros', amount: 100 },
      { id: '2', chart_reduced_code: 532, chart_account_name: 'TERCEIROS', amount: 50 }
    ]
  });
  assert.equal(valid.valid, true);

  assert.equal(
    findTransactionValidationIssue({ transaction_date: '2026-12-13', total_amount: 10 })?.field,
    'account'
  );
  assert.equal(
    findTransactionValidationIssue({
      financial_account_id: 'acc-cax-1',
      transaction_date: '2026-12-13',
      isDateValid: false,
      total_amount: 10
    })?.field,
    'date'
  );
  assert.equal(
    findTransactionValidationIssue({
      financial_account_id: 'acc-cax-1',
      transaction_date: '2026-12-13',
      total_amount: 0
    })?.field,
    'chartAccount'
  );
  assert.equal(
    findTransactionValidationIssue({
      financial_account_id: 'acc-cax-1',
      transaction_date: '2026-12-13',
      chart_reduced_code: 741,
      chart_account_name: 'Tarifa Bancária',
      total_amount: 0
    })?.field,
    'amount'
  );
  assert.equal(
    findTransactionValidationIssue({
      financial_account_id: 'acc-cax-1',
      transaction_date: '2026-12-13',
      chart_reduced_code: 741,
      chart_account_name: 'Tarifa Bancária',
      total_amount: 10
    }),
    null
  );
});

test('buildBoletimFinanceiroData computes chronological Saldo Anterior, Subtotals, and Saldo do dia', () => {
  const filters: BoletimFilterOptions = {
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    origin: 'TODOS',
    financialAccountId: 'all',
    groupByAccount: true,
    showCostCenter: false,
    showSeparatorLine: true,
    hideInactiveAccounts: true,
    includeSignatures: false,
    signatories: []
  };

  const report = buildBoletimFinanceiroData([SAMPLE_CASH_ACC], SAMPLE_TXS, filters, 'matriz');
  assert.equal(report.sections.length, 1);

  const sec = report.sections[0];
  assert.equal(sec.previousBalance, 700);
  assert.equal(sec.dayGroups.length, 1);
  assert.equal(sec.dayGroups[0].rows.length, 3); // 1 single entry + 2 multipartida rows
  assert.equal(sec.dayGroups[0].subtotalEntries, 300);
  assert.equal(sec.dayGroups[0].subtotalExits, 150);
  assert.equal(sec.dayGroups[0].dayEndBalance, 850);
  assert.equal(sec.finalBalance, 850);
});

test('buildPrestacaoContasData aggregates entries and exits by reduced code', () => {
  const filters: PrestacaoContasFilterOptions = {
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    origin: 'TODOS',
    financialAccountId: 'all',
    model: 'modelo1',
    includePreviousBalance: true,
    includeSignatures: false,
    signatories: []
  };

  const charts: ChartOfAccount[] = [
    {
      id: 'c357',
      code: '3.1.01.001.0017',
      reduced_code: 357,
      name: 'Contribuição Cursos e encontros',
      level: 5,
      account_type: 'A',
      nature: 'Receita',
      active: true
    },
    {
      id: 'c661',
      code: '4.1.04.001.0005',
      reduced_code: 661,
      name: 'Impressos e Livros',
      level: 5,
      account_type: 'A',
      nature: 'Despesa',
      active: true
    },
    {
      id: 'c532',
      code: '4.1.01.001.0012',
      reduced_code: 532,
      name: 'TERCEIROS',
      level: 5,
      account_type: 'A',
      nature: 'Despesa',
      active: true
    }
  ];

  const report = buildPrestacaoContasData([SAMPLE_CASH_ACC], SAMPLE_TXS, charts, filters, 'matriz');
  assert.equal(report.previousBalance, 700);
  assert.equal(report.totalEntradas, 300);
  assert.equal(report.totalSaidas, 150);
  assert.equal(report.finalBalance, 850);
  assert.equal(report.entradas[0].reducedCode, '357');
  assert.equal(report.saidas.length, 2);
});

test('isMissingTableError detects Supabase schema cache / 42P01 errors cleanly', async () => {
  const { isMissingTableError, formatMissingTableMessage } = await import('../src/lib/database');
  const { schemaService } = await import('../src/services/schemaService');

  assert.equal(
    isMissingTableError({
      code: 'PGRST205',
      message: "Could not find the table 'public.chart_of_accounts' in the schema cache"
    }),
    true
  );
  assert.equal(
    isMissingTableError({ code: '42P01', message: 'relation "public.chart_of_accounts" does not exist' }),
    true
  );
  assert.equal(isMissingTableError({ code: '23505', message: 'duplicate key value violates unique constraint' }), false);

  const msg = formatMissingTableMessage('chart_of_accounts');
  assert.ok(msg.includes('Configurações') && msg.includes('chart_of_accounts'));

  assert.ok(schemaService.getFullSchemaSQL().includes("NOTIFY pgrst, 'reload schema';"));
  const fixSql = schemaService.generateFixSQL({
    report: {
      chart_of_accounts: { status: 'missing_table', existing: [], missing: ['id', 'code', 'name'] }
    }
  });
  assert.ok(fixSql.includes('CREATE TABLE IF NOT EXISTS public.chart_of_accounts'));
  assert.ok(fixSql.includes("NOTIFY pgrst, 'reload schema';"));
});

test('Unit financial accounts enforce origin-category compatibility, clean CAX payloads and allow valid Poupança/Aplicação/PIX accounts', async () => {
  const { getDefaultFinancialAccountsForUnit, getCanonicalUnitAccountSpecs } = await import(
    '../src/data/diocesanChartOfAccounts'
  );
  const {
    findNonStandardFinancialAccounts,
    getCategoriesForOrigin,
    normalizeFinancialAccountPayload,
    suggestNextFinancialAccountCode
  } = await import('../src/services/treasuryService');

  const matrizSpecs = getCanonicalUnitAccountSpecs('matriz');
  assert.equal(matrizSpecs.cashCode, '1');
  assert.equal(matrizSpecs.bankCode, '10');

  const filialSpecs = getCanonicalUnitAccountSpecs('pimentas');
  assert.equal(filialSpecs.cashCode, '2');
  assert.equal(filialSpecs.bankCode, '20');

  const matrizAccounts = getDefaultFinancialAccountsForUnit('matriz');
  assert.equal(matrizAccounts.length, 2);
  assert.deepEqual(
    matrizAccounts.map(a => a.code),
    ['1', '10']
  );

  const filialAccounts = getDefaultFinancialAccountsForUnit('pimentas');
  assert.equal(filialAccounts.length, 2);
  assert.deepEqual(
    filialAccounts.map(a => a.code),
    ['2', '20']
  );

  assert.deepEqual(getCategoriesForOrigin('CAX'), ['caixa', 'fundo_fixo']);
  assert.deepEqual(getCategoriesForOrigin('BNC'), [
    'banco_cc',
    'poupanca',
    'aplicacao',
    'capitalizacao',
    'pix_cartao'
  ]);

  const normalizedCax = normalizeFinancialAccountPayload({
    id: 'facc-cax-test',
    code: '1',
    name: 'Caixa Matriz',
    account_category: 'banco_cc',
    origin: 'CAX',
    bank_name: 'Santander',
    agency: '0001',
    account_number: '12345-6',
    is_default_bank: true,
    is_default_cash: true,
    initial_balance: 100,
    active: true
  });
  assert.equal(normalizedCax.account_category, 'caixa');
  assert.equal(normalizedCax.bank_name, undefined);
  assert.equal(normalizedCax.agency, undefined);
  assert.equal(normalizedCax.account_number, undefined);
  assert.equal(normalizedCax.is_default_bank, false);
  assert.equal(normalizedCax.is_default_cash, true);

  const sampleMixed: FinancialAccount[] = [
    { id: 'facc-matriz-1', code: '1', name: 'CAIXA MATRIZ', account_category: 'caixa', origin: 'CAX', unit_id: 'matriz', initial_balance: 0, active: true },
    { id: 'facc-matriz-10', code: '10', name: 'BANCO MATRIZ', account_category: 'banco_cc', origin: 'BNC', unit_id: 'matriz', initial_balance: 0, active: true },
    { id: 'facc-matriz-2', code: '2', name: 'BANCO ANTIGO MATRIZ', account_category: 'banco_cc', origin: 'BNC', unit_id: 'matriz', initial_balance: 0, active: true },
    { id: 'facc-matriz-835', code: '835', name: 'PIX', account_category: 'pix_cartao', origin: 'BNC', unit_id: 'matriz', initial_balance: 0, active: true },
    { id: 'facc-matriz-21', code: '21', name: 'POUPANCA', account_category: 'poupanca', origin: 'BNC', unit_id: 'matriz', initial_balance: 0, active: true },
    { id: 'facc-matriz-incomp', code: '11', name: 'CAIXA ERRADO', account_category: 'banco_cc', origin: 'CAX', unit_id: 'matriz', initial_balance: 0, active: true },
    { id: 'facc-pimentas-10', code: '10', name: 'CAIXA ANTIGO FILIAL', account_category: 'caixa', origin: 'CAX', unit_id: 'pimentas', initial_balance: 0, active: true },
    { id: 'facc-pimentas-2', code: '2', name: 'CAIXA FILIAL', account_category: 'caixa', origin: 'CAX', unit_id: 'pimentas', initial_balance: 0, active: true },
    { id: 'facc-pimentas-20', code: '20', name: 'BANCO FILIAL', account_category: 'banco_cc', origin: 'BNC', unit_id: 'pimentas', initial_balance: 0, active: true }
  ];

  const flagged = findNonStandardFinancialAccounts(sampleMixed);
  assert.deepEqual(
    flagged.map(a => a.id),
    ['facc-matriz-2', 'facc-matriz-incomp', 'facc-pimentas-10']
  );

  const fullMatrizAccounts: FinancialAccount[] = matrizAccounts.map(a => ({
    ...a,
    id: `facc-matriz-${a.code}`,
    unit_id: 'matriz'
  }));
  const fullFilialAccounts: FinancialAccount[] = filialAccounts.map(a => ({
    ...a,
    id: `facc-pimentas-${a.code}`,
    unit_id: 'pimentas'
  }));
  assert.equal(suggestNextFinancialAccountCode('BNC', 'matriz', fullMatrizAccounts), '11');
  assert.equal(suggestNextFinancialAccountCode('CAX', 'pimentas', fullFilialAccounts), '4');
});

test('resolveFinancialAccountByCode & resolveAutomaticCostCenterUnitId resolve Caixa/Banco dynamically by typed code and selected filial', () => {
  const units: Unit[] = [
    { id: 'matriz', code: '01', name: 'Matriz São Francisco', is_main: true, active: true },
    { id: 'pimentas', code: '02', name: 'Filial Pimentas', is_main: false, active: true }
  ];

  const allAccounts: FinancialAccount[] = [
    { id: 'facc-matriz-1', code: '1', name: 'CAIXA MATRIZ', account_category: 'caixa', origin: 'CAX', unit_id: 'matriz', initial_balance: 0, active: true },
    { id: 'facc-matriz-10', code: '10', name: 'BANCO MATRIZ', account_category: 'banco_cc', origin: 'BNC', unit_id: 'matriz', initial_balance: 0, active: true },
    { id: 'facc-pimentas-2', code: '2', name: 'CAIXA FILIAL', account_category: 'caixa', origin: 'CAX', unit_id: 'pimentas', initial_balance: 0, active: true },
    { id: 'facc-pimentas-20', code: '20', name: 'BANCO FILIAL', account_category: 'banco_cc', origin: 'BNC', unit_id: 'pimentas', initial_balance: 0, active: true }
  ];

  // Em visão global ('all'), digitar 1, 2, 10 ou 20 resolve Caixa/Banco + Centro de Custo automático
  const res1 = resolveFinancialAccountByCode('1', allAccounts, allAccounts);
  assert.equal(res1.account?.origin, 'CAX');
  assert.equal(res1.account?.id, 'facc-matriz-1');
  assert.equal(resolveAutomaticCostCenterUnitId('all', res1.account, units), 'matriz');

  const res2 = resolveFinancialAccountByCode('2', allAccounts, allAccounts);
  assert.equal(res2.account?.origin, 'CAX');
  assert.equal(res2.account?.id, 'facc-pimentas-2');
  assert.equal(resolveAutomaticCostCenterUnitId('all', res2.account, units), 'pimentas');

  const res10 = resolveFinancialAccountByCode('10', allAccounts, allAccounts);
  assert.equal(res10.account?.origin, 'BNC');
  assert.equal(res10.account?.id, 'facc-matriz-10');
  assert.equal(resolveAutomaticCostCenterUnitId('all', res10.account, units), 'matriz');

  const res20 = resolveFinancialAccountByCode('20', allAccounts, allAccounts);
  assert.equal(res20.account?.origin, 'BNC');
  assert.equal(res20.account?.id, 'facc-pimentas-20');
  assert.equal(resolveAutomaticCostCenterUnitId('all', res20.account, units), 'pimentas');

  // Quando uma filial específica está selecionada no topo, centro de custo segue a filial e aponta cross-unit caso digite código de outra unidade
  const filialScoped = allAccounts.filter(a => a.unit_id === 'pimentas');
  const crossUnitTry = resolveFinancialAccountByCode('1', filialScoped, allAccounts);
  assert.equal(crossUnitTry.account, null);
  assert.equal(crossUnitTry.otherUnitMatch?.id, 'facc-matriz-1');
  assert.equal(resolveAutomaticCostCenterUnitId('pimentas', res20.account, units), 'pimentas');
});

test('resolveStandardHistoryByCode resolves standard entries and falls back to analytical chart reduced code', () => {
  const stdEntries: StandardEntry[] = [
    {
      id: 'std-605',
      code: '605',
      name: 'ÁGUA E ESGOTO',
      history_template: 'PGTO CONTA DE ÁGUA E ESGOTO - {DOCUMENTO}',
      direction: 'saida',
      default_origin: 'BNC',
      chart_reduced_code: 605,
      active: true
    }
  ];

  const chartAccounts: ChartOfAccount[] = [
    {
      id: 'coa-642',
      code: '3.01.02.01.01.0010',
      reduced_code: 642,
      name: 'Serviço de Monitoramento',
      level: 6,
      account_type: 'A',
      nature: 'Despesa',
      active: true
    }
  ];

  const matchStd = resolveStandardHistoryByCode('605', stdEntries, chartAccounts);
  assert.equal(matchStd.standardEntry?.id, 'std-605');
  assert.equal(matchStd.description, 'PGTO CONTA DE ÁGUA E ESGOTO - {DOCUMENTO}');

  const matchCoaFallback = resolveStandardHistoryByCode('642', stdEntries, chartAccounts);
  assert.equal(matchCoaFallback.standardEntry, null);
  assert.equal(matchCoaFallback.chartAccount?.id, 'coa-642');
  assert.equal(matchCoaFallback.description, 'SERVIÇO DE MONITORAMENTO');

  const noMatch = resolveStandardHistoryByCode('9999', stdEntries, chartAccounts);
  assert.equal(noMatch.description, '');
});

test('isChartAccountCompatibleWithDirection and isStandardHistoryCompatibleWithDirection enforce Entrada vs Saida locks', () => {
  const recAccount: ChartOfAccount = {
    id: 'coa-360',
    code: '3.1.01.001.0020',
    reduced_code: 360,
    name: 'Donativos e Doações - Receitas',
    level: 5,
    account_type: 'A',
    nature: 'Receita',
    active: true
  };
  const repasseDeduction: ChartOfAccount = {
    id: 'coa-441',
    code: '3.1.01.004.0001',
    reduced_code: 441,
    name: '( - ) REPASSE DE COLETAS ESPECIAIS',
    level: 5,
    account_type: 'A',
    nature: 'Receita',
    dre_group: '20',
    active: true
  };
  const despAccount: ChartOfAccount = {
    id: 'coa-741',
    code: '4.1.04.002.0001',
    reduced_code: 741,
    name: 'Tarifa Manutenção de Conta e Despesas Bancarias',
    level: 5,
    account_type: 'A',
    nature: 'Despesa',
    active: true
  };
  const transferAccount: ChartOfAccount = {
    id: 'coa-808',
    code: '5.1.01.001.0001',
    reduced_code: 808,
    name: 'Transferência entre Caixa e Banco',
    level: 5,
    account_type: 'A',
    nature: 'Transferencia',
    active: true
  };

  assert.equal(isChartAccountCompatibleWithDirection(recAccount, 'entrada'), true);
  assert.equal(isChartAccountCompatibleWithDirection(recAccount, 'saida'), false);

  assert.equal(isChartAccountCompatibleWithDirection(despAccount, 'saida'), true);
  assert.equal(isChartAccountCompatibleWithDirection(despAccount, 'entrada'), false);

  assert.equal(isChartAccountCompatibleWithDirection(repasseDeduction, 'saida'), true);
  assert.equal(isChartAccountCompatibleWithDirection(repasseDeduction, 'entrada'), false);

  assert.equal(isChartAccountCompatibleWithDirection(transferAccount, 'entrada'), true);
  assert.equal(isChartAccountCompatibleWithDirection(transferAccount, 'saida'), true);

  const stdEntries: StandardEntry[] = [
    {
      id: 'std-360',
      code: '360',
      name: 'DOAÇÕES',
      history_template: 'RECEBIMENTO DE DOAÇÃO / OFERTA - {DOCUMENTO}',
      direction: 'entrada',
      default_origin: 'CAX',
      chart_reduced_code: 360,
      active: true
    },
    {
      id: 'std-741',
      code: '741',
      name: 'TARIFA BANCÁRIA',
      history_template: 'DÉBITO TARIFA BANCÁRIA - {DOCUMENTO}',
      direction: 'saida',
      default_origin: 'BNC',
      chart_reduced_code: 741,
      active: true
    },
    {
      id: 'std-808',
      code: '808',
      name: 'TRANSFERÊNCIA',
      history_template: 'TRANSFERÊNCIA ENTRE CAIXA E BANCO',
      direction: 'ambos',
      default_origin: 'CAX',
      chart_reduced_code: 808,
      active: true
    }
  ];

  const charts = [recAccount, repasseDeduction, despAccount, transferAccount];
  const r360 = resolveStandardHistoryByCode('360', stdEntries, charts);
  const r741 = resolveStandardHistoryByCode('741', stdEntries, charts);
  const r808 = resolveStandardHistoryByCode('808', stdEntries, charts);

  assert.equal(isStandardHistoryCompatibleWithDirection(r360, 'entrada', charts), true);
  assert.equal(isStandardHistoryCompatibleWithDirection(r360, 'saida', charts), false);

  assert.equal(isStandardHistoryCompatibleWithDirection(r741, 'saida', charts), true);
  assert.equal(isStandardHistoryCompatibleWithDirection(r741, 'entrada', charts), false);

  assert.equal(isStandardHistoryCompatibleWithDirection(r808, 'entrada', charts), true);
  assert.equal(isStandardHistoryCompatibleWithDirection(r808, 'saida', charts), true);
});

test('Brazilian currency parsing and live/blur formatting handle dots, commas, and cents cleanly', () => {
  assert.equal(parseBrazilianCurrency('86'), 86);
  assert.equal(parseBrazilianCurrency('86,00'), 86);
  assert.equal(parseBrazilianCurrency('1.250,75'), 1250.75);
  assert.equal(parseBrazilianCurrency('R$ 12.345,67'), 12345.67);
  assert.equal(parseBrazilianCurrency('1234.56'), 1234.56);
  assert.equal(parseBrazilianCurrency(''), 0);

  assert.equal(formatBrazilianMoneyInput(86), '86,00');
  assert.equal(formatBrazilianMoneyInput(1250.5), '1.250,50');
  assert.equal(formatBrazilianMoneyInput(0), '');

  assert.equal(formatBrazilianInputLive('1250', '125'), '1.250');
  assert.equal(formatBrazilianInputLive('86.', '86'), '86,');
  assert.equal(formatBrazilianInputLive('1.250,759', '1.250,75'), '1.250,75');
  assert.equal(formatBrazilianInputLive('1234.56', ''), '1.234,56');
});

test('filterTreasuryTransactions filters by account, chart code, date range, sort order, doc match, attachments, and amount range', () => {
  const withAttachment: FinancialTransaction = {
    ...SAMPLE_TXS[1],
    id: 'tx-att',
    doc_type: 'REC',
    document_number: '9335966',
    attachments: [
      {
        id: 'att-1',
        name: 'comprovante.pdf',
        mime_type: 'application/pdf',
        size: 1200,
        data_url: 'data:...',
        uploaded_at: '2026-12-01T10:00:00Z'
      }
    ]
  };
  const allTxs = [...SAMPLE_TXS, withAttachment];

  // Order asc vs desc
  const asc = filterTreasuryTransactions(allTxs, { sortOrder: 'asc' });
  assert.equal(asc[0].id, 'tx-prev');
  const desc = filterTreasuryTransactions(allTxs, { sortOrder: 'desc' });
  assert.equal(desc[0].id, 'tx-canceled');

  // Attachment filter
  const onlyWithAtt = filterTreasuryTransactions(allTxs, { hasAttachment: 'yes' });
  assert.deepEqual(
    onlyWithAtt.map(t => t.id),
    ['tx-att']
  );

  // Document match modes
  assert.equal(
    filterTreasuryTransactions(allTxs, { documentMatchMode: 'contains', documentNumber: '3359' }).length,
    1
  );
  assert.equal(
    filterTreasuryTransactions(allTxs, { documentMatchMode: 'equals', documentNumber: '3359' }).length,
    0
  );
  assert.equal(
    filterTreasuryTransactions(allTxs, { documentMatchMode: 'equals', documentNumber: '9335966' }).length,
    1
  );

  // Amount range
  const ranged = filterTreasuryTransactions(allTxs, { minAmount: 150, maxAmount: 250 });
  assert.deepEqual(
    ranged.map(t => t.id).sort(),
    ['tx-day1-out-multi', 'tx-prev']
  );

  // Chart reduced code filter including multipartida rows
  const byMultiPartCode = filterTreasuryTransactions(allTxs, { chartReducedCode: '661' });
  assert.deepEqual(
    byMultiPartCode.map(t => t.id),
    ['tx-day1-out-multi']
  );

  // History filter matching standard entry / template / code
  const withHistory: FinancialTransaction = {
    ...SAMPLE_TXS[0],
    id: 'tx-hist-357',
    standard_entry_id: 'std-357',
    history_template: 'RECEBIMENTO DE CONTRIBUIÇÃO - {DOCUMENTO}'
  };
  const withHistList = [...allTxs, withHistory];
  assert.deepEqual(
    filterTreasuryTransactions(withHistList, {
      historyCode: '357',
      historyStandardEntryId: 'std-357',
      historyTemplateText: 'RECEBIMENTO DE CONTRIBUIÇÃO - {DOCUMENTO}'
    }).map(t => t.id),
    ['tx-day1-in', 'tx-att', 'tx-prev', 'tx-hist-357']
  );
  assert.deepEqual(
    filterTreasuryTransactions(withHistList, {
      historyTemplateText: 'RECEBIMENTO DE CONTRIBUIÇÃO - {DOCUMENTO}'
    }).map(t => t.id),
    ['tx-hist-357']
  );
});

test('isInternalTransferRedirectCode & buildTransferRedirectDraft handle codes 808/809 and prefill transfer state', () => {
  const transfer808: ChartOfAccount = {
    id: 'coa-808',
    code: '5.1.01.001.0008',
    reduced_code: 808,
    name: 'Transferência entre Caixa e Banco / Unidades',
    level: 5,
    account_type: 'A',
    nature: 'Transferencia',
    dre_group: '71',
    active: true
  };
  const remittance829: ChartOfAccount = {
    id: 'coa-829',
    code: '5.1.01.001.0023',
    reduced_code: 829,
    name: 'Transferência Campanha Ação Social Escolar',
    level: 5,
    account_type: 'A',
    nature: 'Transferencia',
    dre_group: '71',
    active: true
  };
  const regularExpense: ChartOfAccount = {
    id: 'coa-741',
    code: '4.1.04.002.0001',
    reduced_code: 741,
    name: 'Tarifa Manutenção de Conta',
    level: 5,
    account_type: 'A',
    nature: 'Despesa',
    active: true
  };

  assert.equal(isInternalTransferRedirectCode(808), true);
  assert.equal(isInternalTransferRedirectCode('809'), true);
  assert.equal(isInternalTransferRedirectCode('836'), false);
  assert.equal(isInternalTransferRedirectCode('741'), false);

  assert.equal(isTransferChartAccount(transfer808, 808), true);
  assert.equal(isTransferChartAccount(null, 809), true);
  assert.equal(isTransferChartAccount(null, 836), true);
  assert.equal(isTransferChartAccount(remittance829, 829), false);
  assert.equal(isTransferChartAccount(regularExpense, 741), false);
  assert.equal(isTransferChartAccount(null, ''), false);

  const saidaDraft = buildTransferRedirectDraft({
    transferCode: 809,
    activeAccountId: 'facc-matriz-1',
    direction: 'saida',
    transactionDate: '2026-12-13',
    totalAmount: 80,
    docType: 'PIX',
    documentNumber: 'DOC-80',
    complementaryHistory: 'Depósito no banco'
  });
  assert.equal(saidaDraft.transferCode, '');
  assert.equal(saidaDraft.transferFromId, '');
  assert.equal(saidaDraft.transferToId, '');
  assert.equal(saidaDraft.transferAmount, '80,00');
  assert.equal(saidaDraft.transferDocType, 'PIX');
  assert.equal(saidaDraft.focusTarget, 'from');

  const entradaDraft = buildTransferRedirectDraft({
    transferCode: 808,
    activeAccountId: 'facc-matriz-10',
    direction: 'entrada',
    transactionDate: '2026-12-13',
    totalAmount: 150
  });
  assert.equal(entradaDraft.transferCode, '');
  assert.equal(entradaDraft.transferFromId, '');
  assert.equal(entradaDraft.transferToId, '');
  assert.equal(entradaDraft.transferAmount, '150,00');
  assert.equal(entradaDraft.transferDocType, '');
  assert.equal(entradaDraft.focusTarget, 'from');
});

test('hasMinimumHistorySearchCriteria requires at least an account reference and a date', () => {
  assert.deepEqual(
    hasMinimumHistorySearchCriteria({}),
    {
      valid: false,
      missing: 'both',
      message: 'Informe uma conta (Caixa / Banco ou Conta Contábil) e ao menos uma data no Período para buscar.'
    }
  );
  assert.equal(
    hasMinimumHistorySearchCriteria({ startDate: '2026-12-01' }).missing,
    'account'
  );
  assert.equal(
    hasMinimumHistorySearchCriteria({ financialAccountId: 'acc-1' }).missing,
    'date'
  );
  assert.equal(
    hasMinimumHistorySearchCriteria({ chartCodeOrResolved: 'Contribuições Avulsas em Aula / Eventos' }).missing,
    'date'
  );
  assert.equal(
    hasMinimumHistorySearchCriteria({
      financialAccountId: 'acc-1',
      startDate: '2026-12-13',
      endDate: '2026-12-01'
    }).valid,
    false
  );
  assert.equal(
    hasMinimumHistorySearchCriteria({
      financialAccountId: 'acc-1',
      startDate: '2026-12-01'
    }).valid,
    true
  );
  assert.equal(
    hasMinimumHistorySearchCriteria({
      chartCodeOrResolved: 'Transferência entre Bancos / Unidades',
      endDate: '2026-12-13'
    }).valid,
    true
  );
});

test('Accounting listing PDF exporters produce valid PDF blobs for Plano de Contas, Caixas/Bancos, and Históricos Padrão', async () => {
  const {
    exportChartOfAccountsListingPdf,
    exportFinancialAccountsListingPdf,
    exportStandardEntriesListingPdf
  } = await import('../src/services/treasuryService');

  const sampleCoa: ChartOfAccount[] = [
    {
      id: 'coa-1',
      code: '3.1.01.001.0017',
      reduced_code: 357,
      name: 'Contribuição Cursos e encontros',
      level: 5,
      account_type: 'A',
      nature: 'Receita',
      dre_group: '10',
      is_school_default: true,
      active: true
    }
  ];
  const sampleAcc: FinancialAccount[] = [
    {
      id: 'facc-1',
      code: '1',
      name: 'CAIXA MATRIZ',
      account_category: 'caixa',
      origin: 'CAX',
      unit_id: 'matriz',
      initial_balance: 100,
      active: true
    }
  ];
  const sampleStd: StandardEntry[] = [
    {
      id: 'std-1',
      code: '357',
      name: 'RECEBIMENTO DE CONTRIBUIÇÕES DE CURSOS',
      history_template: 'RECEBIMENTO DE CONTRIBUIÇÃO CURSO - {DOCUMENTO}',
      direction: 'entrada',
      default_origin: 'AMBOS',
      chart_reduced_code: 357,
      default_doc_type: 'REC',
      active: true
    }
  ];

  const pdfCoa = await exportChartOfAccountsListingPdf(sampleCoa, { name: 'Escola Teste' }, 'Listagem completa', 'detalhada');
  const pdfCoaSimple = await exportChartOfAccountsListingPdf(sampleCoa, { name: 'Escola Teste' }, 'Listagem simplificada', 'simplificada');
  const pdfFin = await exportFinancialAccountsListingPdf(sampleAcc, [], [{ id: 'matriz', code: '01', name: 'Matriz', is_main: true, active: true }], { name: 'Escola Teste' }, 'Matriz');
  const pdfStd = await exportStandardEntriesListingPdf(sampleStd, { name: 'Escola Teste' });

  assert.equal(pdfCoa.type, 'application/pdf');
  assert.ok(pdfCoa.size > 500);
  assert.equal(pdfCoaSimple.type, 'application/pdf');
  assert.ok(pdfCoaSimple.size > 500);
  assert.equal(pdfFin.type, 'application/pdf');
  assert.ok(pdfFin.size > 500);
  assert.equal(pdfStd.type, 'application/pdf');
  assert.ok(pdfStd.size > 500);
});

test('Multipartida validation prioritizes missing parts over zero total and search filters match part doc/history/account fields', () => {
  const emptyPartsIssue = findTransactionValidationIssue({
    financial_account_id: 'acc-cax-1',
    transaction_date: '2026-12-14',
    total_amount: 0,
    is_multipartida: true,
    entries: []
  });
  assert.equal(emptyPartsIssue?.field, 'parts');

  const multiTx: FinancialTransaction = {
    id: 'tx-multi-parts-detail',
    launch_number: '000099',
    origin: 'BNC',
    financial_account_id: 'acc-bnc-10',
    financial_account_name: 'BANCO MATRIZ',
    transaction_date: '2026-12-14',
    direction: 'saida',
    total_amount: 966.3,
    is_multipartida: true,
    entries: [
      {
        id: 'mp-1',
        chart_reduced_code: 605,
        chart_account_name: 'Água e Esgoto',
        doc_type: 'NF',
        document_number: 'NF-901',
        amount: 315.0,
        standard_entry_id: 'std-605',
        history_code: '605',
        history_template: 'PGTO CONTA DE ÁGUA',
        complementary_history: 'Unidade Matriz - Mês 12',
        counterpart_bank: 'SABESP'
      },
      {
        id: 'mp-2',
        chart_reduced_code: 621,
        chart_account_name: 'Taxas e Emolumentos',
        doc_type: 'BOLETO',
        document_number: 'BOL-902',
        amount: 651.3,
        standard_entry_id: 'std-621',
        history_code: '621',
        history_template: 'PGTO TAXAS',
        complementary_history: 'Parcela 02/06',
        counterpart_bank: 'PREFEITURA'
      }
    ],
    attachments: [],
    status: 'confirmado',
    unit_id: 'matriz'
  };

  assert.equal(filterTreasuryTransactions([multiTx], { docType: 'BOLETO' }).length, 1);
  assert.equal(filterTreasuryTransactions([multiTx], { documentNumber: 'BOL-902', documentMatchMode: 'equals' }).length, 1);
  assert.equal(filterTreasuryTransactions([multiTx], { historyStandardEntryId: 'std-621' }).length, 1);
  assert.equal(filterTreasuryTransactions([multiTx], { chartReducedCode: '605' }).length, 1);

  const bankAcc: FinancialAccount = {
    id: 'acc-bnc-10',
    code: '10',
    name: 'BANCO MATRIZ',
    account_category: 'banco_cc',
    origin: 'BNC',
    initial_balance: 2000,
    active: true,
    unit_id: 'matriz'
  };

  const boletim = buildBoletimFinanceiroData(
    [bankAcc],
    [multiTx],
    {
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      origin: 'BNC',
      financialAccountId: 'acc-bnc-10',
      groupByAccount: true,
      showCostCenter: false,
      showSeparatorLine: true,
      hideInactiveAccounts: true,
      includeSignatures: false,
      signatories: []
    },
    'matriz'
  );

  assert.equal(boletim.sections.length, 1);
  assert.equal(boletim.sections[0].dayGroups[0].rows.length, 2);
  assert.equal(boletim.sections[0].dayGroups[0].rows[0].docNumber, 'NF-901');
  assert.equal(boletim.sections[0].dayGroups[0].rows[1].docNumber, 'BOL-902');
  assert.equal(boletim.sections[0].totalExits, 966.3);
  assert.equal(boletim.sections[0].finalBalance, 1033.7);
});

test('History field comfortable length limits and clampHistoryText helper', () => {
  assert.equal(MAX_COMPLEMENTARY_HISTORY_LENGTH, 160);
  assert.equal(MAX_HISTORY_TEMPLATE_LENGTH, 120);

  const comfortableDetails =
    'Pagamento NF 45892 - Papelaria Central Ltda referente materiais pedagogicos turma B, parcela 02/03 via PIX.';
  assert.ok(comfortableDetails.length < MAX_COMPLEMENTARY_HISTORY_LENGTH);
  assert.equal(clampHistoryText(comfortableDetails), comfortableDetails);

  const longDetails = 'A'.repeat(240);
  const clampedDetails = clampHistoryText(longDetails, MAX_COMPLEMENTARY_HISTORY_LENGTH);
  assert.equal(clampedDetails.length, MAX_COMPLEMENTARY_HISTORY_LENGTH);

  const longTemplate = 'B'.repeat(180);
  const clampedTemplate = clampHistoryText(longTemplate, MAX_HISTORY_TEMPLATE_LENGTH);
  assert.equal(clampedTemplate.length, MAX_HISTORY_TEMPLATE_LENGTH);

  assert.equal(clampHistoryText(undefined), '');
  assert.equal(clampHistoryText(null), '');
});

test('buildBoletimFinanceiroData supports vision, chart selection modes, financial code/multi filters, cumulative cash, and future entries', () => {
  const cashMatriz: FinancialAccount = {
    id: 'acc-mat-1',
    code: '1',
    name: 'CAIXA MATRIZ',
    account_category: 'caixa',
    origin: 'CAX',
    initial_balance: 500,
    active: true,
    unit_id: 'matriz'
  };
  const bankMatriz: FinancialAccount = {
    id: 'acc-mat-10',
    code: '10',
    name: 'BANCO ITAU MATRIZ',
    account_category: 'banco_cc',
    origin: 'BNC',
    initial_balance: 1000,
    active: true,
    unit_id: 'matriz'
  };
  const bankPolo: FinancialAccount = {
    id: 'acc-polo-20',
    code: '20',
    name: 'BANCO BRASIL POLO',
    account_category: 'banco_cc',
    origin: 'BNC',
    initial_balance: 300,
    active: true,
    unit_id: 'polo-1'
  };

  const txs: FinancialTransaction[] = [
    {
      id: 't1',
      launch_number: '000001',
      origin: 'CAX',
      financial_account_id: 'acc-mat-1',
      transaction_date: '2026-12-05',
      direction: 'entrada',
      total_amount: 200,
      chart_reduced_code: 357,
      chart_account_name: 'Contribuições Mensais',
      is_multipartida: false,
      entries: [],
      attachments: [],
      status: 'confirmado',
      unit_id: 'matriz'
    },
    {
      id: 't2',
      launch_number: '000002',
      origin: 'BNC',
      financial_account_id: 'acc-mat-10',
      transaction_date: '2026-12-06',
      direction: 'saida',
      total_amount: 150,
      chart_reduced_code: 605,
      chart_account_name: 'Material de Secretaria',
      is_multipartida: false,
      entries: [],
      attachments: [],
      status: 'confirmado',
      unit_id: 'matriz'
    },
    {
      id: 't3',
      launch_number: '000003',
      origin: 'BNC',
      financial_account_id: 'acc-mat-10',
      transaction_date: '2026-12-08',
      direction: 'entrada',
      total_amount: 400,
      chart_reduced_code: 359,
      chart_account_name: 'Taxa de Matrícula',
      is_multipartida: false,
      entries: [],
      attachments: [],
      status: 'pendente', // lançamento futuro/pendente
      unit_id: 'matriz'
    },
    {
      id: 't4',
      launch_number: '000004',
      origin: 'BNC',
      financial_account_id: 'acc-polo-20',
      transaction_date: '2026-12-07',
      direction: 'entrada',
      total_amount: 250,
      chart_reduced_code: 357,
      chart_account_name: 'Contribuições Polo',
      is_multipartida: false,
      entries: [],
      attachments: [],
      status: 'confirmado',
      unit_id: 'polo-1'
    }
  ];

  const baseFilters: BoletimFilterOptions = {
    visionUnitId: 'all',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    origin: 'TODOS',
    model: 'modelo1',
    groupByAccount: true,
    groupByUnit: true,
    cumulativeCash: true,
    includeFutureEntries: false,
    detailedResults: true,
    showCostCenter: false,
    showSeparatorLine: true,
    hideInactiveAccounts: true,
    includeSignatures: false,
    signatories: []
  };

  // 1. Sem futuros: ignora t3 (pendente)
  const allUnitsReport = buildBoletimFinanceiroData(
    [cashMatriz, bankMatriz, bankPolo],
    txs,
    baseFilters,
    'matriz',
    [
      { id: 'matriz', code: 'MAT', name: 'Matriz - Itapegica', is_main: true, active: true },
      { id: 'polo-1', code: 'POL1', name: 'Polo Guarulhos Sul', is_main: false, active: true }
    ]
  );
  assert.equal(allUnitsReport.sections.length, 3);
  assert.equal(allUnitsReport.grandTotalEntries, 450); // 200 + 250 (sem 400 pendente)

  // 2. Com lançamentos futuros habilitado: inclui t3
  const withFuture = buildBoletimFinanceiroData(
    [cashMatriz, bankMatriz, bankPolo],
    txs,
    { ...baseFilters, includeFutureEntries: true },
    'matriz'
  );
  assert.equal(withFuture.grandTotalEntries, 850);

  // 3. Filtro por Banco específico digitando o código '10'
  const specificBankByCode = buildBoletimFinanceiroData(
    [cashMatriz, bankMatriz, bankPolo],
    txs,
    {
      ...baseFilters,
      filterByFinancialAccount: true,
      financialAccountType: 'BNC',
      financialSelectionMode: 'especifico',
      financialAccountCode: '10'
    },
    'matriz'
  );
  assert.equal(specificBankByCode.sections.length, 1);
  assert.equal(specificBankByCode.sections[0].account.code, '10');
  assert.equal(specificBankByCode.grandTotalExits, 150);

  // 4. Seleção multi de contas contábeis [357, 359] com futuros
  const multiChart = buildBoletimFinanceiroData(
    [cashMatriz, bankMatriz, bankPolo],
    txs,
    {
      ...baseFilters,
      includeFutureEntries: true,
      chartSelectionMode: 'multi',
      chartMultiCodes: [357, 359]
    },
    'matriz'
  );
  assert.equal(multiChart.grandTotalEntries, 850);
  assert.equal(multiChart.grandTotalExits, 0);

  // 5. Intervalo reduzido (De 600 a 700) pega apenas 605
  const rangeChart = buildBoletimFinanceiroData(
    [cashMatriz, bankMatriz, bankPolo],
    txs,
    {
      ...baseFilters,
      chartSelectionMode: 'intervalo',
      reducedCodeFrom: 600,
      reducedCodeTo: 700
    },
    'matriz'
  );
  assert.equal(rangeChart.grandTotalEntries, 0);
  assert.equal(rangeChart.grandTotalExits, 150);

  // 6. Acumulativo caixa = false mostra líquido do dia sem somar saldo anterior
  const nonCumulative = buildBoletimFinanceiroData(
    [cashMatriz],
    txs,
    { ...baseFilters, visionUnitId: 'matriz', cumulativeCash: false },
    'matriz'
  );
  assert.equal(nonCumulative.sections[0].dayGroups[0].dayEndBalance, 200);
  assert.equal(nonCumulative.sections[0].finalBalance, 700);
});

test('Boletim report includes executive summaries, cash composition, ledger numbers, and exports valid PDF with 2 generic signatures', async () => {
  const cashMatriz: FinancialAccount = {
    id: 'acc-mat-1',
    code: '1',
    name: 'Caixa',
    account_category: 'caixa',
    origin: 'CAX',
    initial_balance: 500,
    active: true,
    unit_id: 'matriz'
  };
  const bankMatriz: FinancialAccount = {
    id: 'acc-mat-10',
    code: '25',
    name: 'BCO ITAU C/C 60032-6',
    account_category: 'banco_cc',
    origin: 'BNC',
    initial_balance: 1000,
    active: true,
    unit_id: 'matriz'
  };

  const txs: FinancialTransaction[] = [
    {
      id: 't1',
      launch_number: '000001',
      origin: 'CAX',
      financial_account_id: 'acc-mat-1',
      transaction_date: '2026-12-05',
      direction: 'entrada',
      total_amount: 250,
      chart_reduced_code: 359,
      chart_account_name: 'RECEBIMENTO DE CONTRIBUICOES',
      is_multipartida: false,
      entries: [],
      attachments: [],
      status: 'confirmado',
      unit_id: 'matriz'
    },
    {
      id: 't2',
      launch_number: '000002',
      origin: 'BNC',
      financial_account_id: 'acc-mat-10',
      transaction_date: '2026-12-06',
      direction: 'saida',
      total_amount: 120,
      chart_reduced_code: 605,
      chart_account_name: 'PGTO DE AGUA E ESGOTO',
      document_number: '534',
      is_multipartida: false,
      entries: [],
      attachments: [],
      status: 'confirmado',
      unit_id: 'matriz'
    }
  ];

  const filters: BoletimFilterOptions = {
    visionUnitId: 'matriz',
    startDate: '2026-12-01',
    endDate: '2026-12-16',
    origin: 'TODOS',
    model: 'modelo1',
    groupByAccount: false,
    groupByUnit: true,
    cumulativeCash: true,
    includeFutureEntries: false,
    detailedResults: true,
    showCostCenter: false,
    showSeparatorLine: true,
    hideInactiveAccounts: true,
    includeSignatures: true,
    signatories: [
      { role: 'Secretário(a)', name: '' },
      { role: 'Diretor(a) da Escola', name: '' }
    ]
  };

  const report = buildBoletimFinanceiroData(
    [cashMatriz, bankMatriz],
    txs,
    filters,
    'matriz',
    [{ id: 'matriz', code: '01', name: 'Matriz - Itapegica', is_main: true, active: true }]
  );

  // Mesmo com groupByAccount = false, separa Caixa primeiro e Bancos depois (1º CAX, 2º BNC) e mantém accountSummaries detalhado
  assert.equal(report.sections.length, 2);
  assert.equal(report.sections[0].account.origin, 'CAX');
  assert.equal(report.sections[1].account.origin, 'BNC');
  assert.equal(report.accountSummaries.length, 2);
  assert.equal(report.accountSummaries[0].origin, 'CAX');
  assert.equal(report.accountSummaries[1].origin, 'BNC');
  assert.equal(report.unitSummaries.length, 1);
  assert.equal(report.unitSummaries[0].cashBalance, 750); // 500 + 250 apenas do CAX
  assert.equal(report.cashBalanceTotal, 750);
  assert.equal(report.grandFinalBalance, 1630); // (500 + 250) + (1000 - 120)
  assert.equal(formatLedgerNumber(5116.74), '5.116,74');
  assert.equal(formatLedgerNumber(-0), '0,00');

  const pdfBlob = await exportBoletimFinanceiroPdf(
    report,
    filters,
    { name: 'Escola Diocesana de Ministérios', city_uf: 'Guarulhos/SP' },
    'Matriz - Itapegica'
  );
  assert.ok(pdfBlob.size > 1000);
  const rawPdf = await pdfBlob.text();
  assert.ok(rawPdf.startsWith('%PDF-'));
  assert.ok(!rawPdf.includes('Vales:'));
});

test('buildPrestacaoContasData & exportPrestacaoContasPdf support CAX-first sections, sorting, consolidate, chart range, and mural mode', async () => {
  const cashMatriz: FinancialAccount = {
    id: 'pc-cax-1',
    code: '1',
    name: 'Caixa',
    account_category: 'caixa',
    origin: 'CAX',
    initial_balance: 500,
    active: true,
    unit_id: 'matriz'
  };
  const bankMatriz: FinancialAccount = {
    id: 'pc-bnc-25',
    code: '25',
    name: 'BCO ITAU C/C 60032-6',
    account_category: 'banco_cc',
    origin: 'BNC',
    initial_balance: 1000,
    active: true,
    unit_id: 'matriz'
  };

  const txs: FinancialTransaction[] = [
    {
      id: 'pc-t1',
      launch_number: '000001',
      origin: 'CAX',
      financial_account_id: 'pc-cax-1',
      transaction_date: '2026-12-05',
      direction: 'entrada',
      total_amount: 100,
      chart_reduced_code: 358,
      chart_account_name: 'Coletas Dominicais',
      is_multipartida: false,
      entries: [],
      attachments: [],
      status: 'confirmado',
      unit_id: 'matriz'
    },
    {
      id: 'pc-t2',
      launch_number: '000002',
      origin: 'CAX',
      financial_account_id: 'pc-cax-1',
      transaction_date: '2026-12-06',
      direction: 'entrada',
      total_amount: 450,
      chart_reduced_code: 359,
      chart_account_name: 'Dízimo',
      is_multipartida: false,
      entries: [],
      attachments: [],
      status: 'confirmado',
      unit_id: 'matriz'
    },
    {
      id: 'pc-t3',
      launch_number: '000003',
      origin: 'BNC',
      financial_account_id: 'pc-bnc-25',
      transaction_date: '2026-12-07',
      direction: 'saida',
      total_amount: 200,
      chart_reduced_code: 606,
      chart_account_name: 'LUZ - Energia elétrica',
      is_multipartida: false,
      entries: [],
      attachments: [],
      status: 'confirmado',
      unit_id: 'matriz'
    }
  ];

  const charts: ChartOfAccount[] = [
    {
      id: 'ch-358',
      code: '3.1.01.001.0001',
      reduced_code: 358,
      name: 'Coletas Dominicais',
      level: 5,
      account_type: 'A',
      nature: 'Receita',
      active: true
    },
    {
      id: 'ch-359',
      code: '3.1.01.001.0002',
      reduced_code: 359,
      name: 'Dízimo',
      level: 5,
      account_type: 'A',
      nature: 'Receita',
      active: true
    },
    {
      id: 'ch-606',
      code: '4.1.03.001.0001',
      reduced_code: 606,
      name: 'LUZ - Energia elétrica',
      level: 5,
      account_type: 'A',
      nature: 'Despesa',
      active: true
    }
  ];

  const baseFilters: PrestacaoContasFilterOptions = {
    visionUnitId: 'matriz',
    startDate: '2026-12-01',
    endDate: '2026-12-16',
    origin: 'TODOS',
    model: 'modelo1',
    sortBy: 'valor',
    groupByAccount: true,
    groupByUnit: true,
    includePreviousBalance: true,
    hideBalancesForMural: false,
    detailedResults: true,
    includeSignatures: true,
    signatories: [
      { role: 'Secretário(a)', name: '' },
      { role: 'Diretor(a) da Escola', name: '' }
    ]
  };

  const report = buildPrestacaoContasData(
    [bankMatriz, cashMatriz],
    txs,
    charts,
    baseFilters,
    'matriz',
    [{ id: 'matriz', code: '01', name: 'Matriz - Itapegica', is_main: true, active: true }]
  );

  // Caixa vem antes de Banco mesmo quando enviado invertido; ordenação por maior valor coloca 359 (450) antes de 358 (100)
  assert.equal(report.sections.length, 2);
  assert.equal(report.sections[0].account.origin, 'CAX');
  assert.equal(report.sections[1].account.origin, 'BNC');
  assert.equal(report.sections[0].entradas[0].reducedCode, '359');
  assert.equal(report.sections[0].entradas[1].reducedCode, '358');
  assert.equal(report.grandPreviousBalance, 1500);
  assert.equal(report.grandTotalEntries, 550);
  assert.equal(report.grandTotalExits, 200);
  assert.equal(report.grandFinalBalance, 1850);

  // Modo consolidado reúne todas as contas em 1 seção consolidada
  const consolidatedReport = buildPrestacaoContasData(
    [bankMatriz, cashMatriz],
    txs,
    charts,
    { ...baseFilters, consolidate: true },
    'matriz'
  );
  assert.equal(consolidatedReport.sections.length, 1);
  assert.equal(consolidatedReport.sections[0].isConsolidated, true);
  assert.equal(consolidatedReport.totalEntradas, 550);
  assert.equal(consolidatedReport.totalSaidas, 200);

  // PDF padrão + modo Mural
  const pdfNormal = await exportPrestacaoContasPdf(
    report,
    baseFilters,
    { name: 'Escola Diocesana de Ministérios', city_uf: 'Guarulhos/SP' },
    'Matriz - Itapegica'
  );
  const rawNormal = await pdfNormal.text();
  assert.ok(rawNormal.startsWith('%PDF-'));
  assert.ok(pdfNormal.size > 1000);

  const pdfMural = await exportPrestacaoContasPdf(
    report,
    { ...baseFilters, hideBalancesForMural: true },
    { name: 'Escola Diocesana de Ministérios', city_uf: 'Guarulhos/SP' },
    'Matriz - Itapegica'
  );
  const rawMural = await pdfMural.text();
  assert.ok(rawMural.startsWith('%PDF-'));
  assert.ok(pdfMural.size > 1000);
});




