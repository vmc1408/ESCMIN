import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AccountPayableReceivable,
  BoletimFilterOptions,
  ChartOfAccount,
  FinancialAccount,
  FinancialAccountCategory,
  FinancialTransaction,
  PrestacaoContasFilterOptions,
  StandardEntry,
  TransactionEntryPart,
  TreasuryOrigin,
  Unit
} from '../types';
import { fetchAll, saveBatch, saveData, deleteData, deleteBatch, isMissingTableError, formatMissingTableMessage } from '../lib/database';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { isItemInUnit, getItemUnitId } from '../lib/unitService';
import { formatCurrency, formatDateForDisplay, formatLocalYYYYMMDD, parseSafeDateOrNull } from '../lib/utils';
import {
  DEFAULT_STANDARD_ENTRIES_SEED,
  DIOCESAN_CHART_OF_ACCOUNTS_SEED,
  LEGACY_CHART_ACCOUNT_RENAMES,
  LEGACY_STANDARD_ENTRY_RENAMES,
  getCanonicalUnitAccountSpecs,
  getDefaultFinancialAccountsForUnit,
  getSeedParentCode
} from '../data/diocesanChartOfAccounts';
import {
  drawStandardReportFooter,
  drawStandardReportHeader,
  preloadReportLogoDataUrl
} from '../lib/pdfReportHelper';

export function normalizeDateKey(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = parseSafeDateOrNull(trimmed);
  return parsed ? formatLocalYYYYMMDD(parsed) : '';
}

export const MAX_COMPLEMENTARY_HISTORY_LENGTH = 160;
export const MAX_HISTORY_TEMPLATE_LENGTH = 120;

export function clampHistoryText(
  value: string | null | undefined,
  maxLength: number = MAX_COMPLEMENTARY_HISTORY_LENGTH
): string {
  const normalized = String(value || '');
  if (maxLength <= 0) return '';
  return normalized.length > maxLength ? normalized.slice(0, maxLength) : normalized;
}

export function roundMoney(v: number): number {
  return Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
}

export function formatLedgerNumber(v: number): string {
  const num = Number(v || 0);
  const safe = Object.is(num, -0) || Math.abs(num) < 0.005 ? 0 : num;
  return safe.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function filterTreasuryRecordsByUnit<T extends { unit_id?: string; observations?: string }>(
  items: T[],
  selectedUnitId: string | null | undefined,
  activeUnits?: Unit[]
): T[] {
  if (!Array.isArray(items)) return [];
  if (!selectedUnitId || selectedUnitId === 'all') return items;
  return items.filter(item => {
    const itemUnit = getItemUnitId(item) || 'matriz';
    if (itemUnit === 'all') return true;
    return isItemInUnit(itemUnit, selectedUnitId, activeUnits);
  });
}

export function getEffectiveTransactionEntries(tx: FinancialTransaction): TransactionEntryPart[] {
  if (tx.is_multipartida && Array.isArray(tx.entries) && tx.entries.length > 0) {
    return tx.entries.map((entry, idx) => ({
      id: entry.id || `${tx.id}-part-${idx}`,
      chart_account_id: entry.chart_account_id ?? tx.chart_account_id ?? null,
      chart_reduced_code: entry.chart_reduced_code ?? tx.chart_reduced_code ?? null,
      chart_account_name: entry.chart_account_name || tx.chart_account_name || tx.history_template || 'Lançamento',
      doc_type: entry.doc_type || tx.doc_type,
      document_number: entry.document_number || tx.document_number,
      amount: roundMoney(Number(entry.amount || 0)),
      history_template: entry.history_template || tx.history_template,
      complementary_history: entry.complementary_history ?? tx.complementary_history,
      counterpart_bank: entry.counterpart_bank ?? tx.counterpart_bank,
      unit_id: entry.unit_id ?? tx.unit_id
    }));
  }

  return [
    {
      id: `${tx.id}-single`,
      chart_account_id: tx.chart_account_id ?? null,
      chart_reduced_code: tx.chart_reduced_code ?? null,
      chart_account_name: tx.chart_account_name || tx.history_template || 'Movimentação',
      doc_type: tx.doc_type,
      document_number: tx.document_number,
      amount: roundMoney(Number(tx.total_amount || 0)),
      history_template: tx.history_template,
      complementary_history: tx.complementary_history,
      counterpart_bank: tx.counterpart_bank,
      unit_id: tx.unit_id
    }
  ];
}

export function validateTransactionEntries(tx: Partial<FinancialTransaction>): { valid: boolean; error?: string } {
  if (!tx.financial_account_id) {
    return { valid: false, error: 'Selecione a Conta Caixa ou Conta Bancária.' };
  }
  const dateKey = normalizeDateKey(tx.transaction_date);
  if (!dateKey) {
    return { valid: false, error: 'Informe uma data válida para o lançamento.' };
  }
  const total = roundMoney(Number(tx.total_amount || 0));
  if (isNaN(total) || total <= 0) {
    return { valid: false, error: 'O valor total do lançamento deve ser maior que zero.' };
  }

  if (tx.is_multipartida) {
    const parts = tx.entries || [];
    if (parts.length === 0) {
      return { valid: false, error: 'Adicione ao menos uma partida no modo Lançamento Multipartidas.' };
    }
    const invalidPart = parts.find(p => roundMoney(Number(p.amount || 0)) <= 0 || !p.chart_account_name);
    if (invalidPart) {
      return { valid: false, error: 'Todas as partidas devem ter conta contábil selecionada e valor maior que zero.' };
    }
    const sum = roundMoney(parts.reduce((acc, p) => acc + Number(p.amount || 0), 0));
    if (Math.abs(sum - total) > 0.01) {
      return {
        valid: false,
        error: `A soma das partidas (${formatCurrency(sum)}) deve ser igual ao valor total (${formatCurrency(total)}).`
      };
    }
  } else {
    if (!tx.chart_account_id && !tx.chart_reduced_code && !tx.chart_account_name) {
      return { valid: false, error: 'Selecione a Conta Contábil (Código reduzido ou nome).' };
    }
  }

  return { valid: true };
}

export type TransactionValidationField =
  | 'account'
  | 'date'
  | 'chartAccount'
  | 'amount'
  | 'parts'
  | 'part-chart'
  | 'part-amount';

export interface TransactionValidationIssue {
  field: TransactionValidationField;
  partIndex?: number;
  message: string;
}

export function findTransactionValidationIssue(
  tx: Partial<FinancialTransaction> & { isDateValid?: boolean }
): TransactionValidationIssue | null {
  if (!tx.financial_account_id) {
    return {
      field: 'account',
      message: 'Digite um código de Caixa (1/2) ou Banco (10/20) válido.'
    };
  }

  const dateKey = normalizeDateKey(tx.transaction_date);
  if (tx.isDateValid === false || !dateKey) {
    return {
      field: 'date',
      message: 'Data inválida. Informe uma data válida entre 1900 e 2100.'
    };
  }

  if (tx.is_multipartida) {
    const parts = tx.entries || [];
    if (parts.length === 0) {
      return {
        field: 'parts',
        message: 'Adicione ao menos uma partida no modo Lançamento Multipartidas.'
      };
    }

    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (!p.chart_account_name && !p.chart_account_id && !p.chart_reduced_code) {
        return {
          field: 'part-chart',
          partIndex: i,
          message: `Selecione a conta contábil na partida ${i + 1}.`
        };
      }
      if (roundMoney(Number(p.amount || 0)) <= 0) {
        return {
          field: 'part-amount',
          partIndex: i,
          message: `Informe um valor maior que zero na partida ${i + 1}.`
        };
      }
    }

    const total = roundMoney(Number(tx.total_amount || 0));
    const sum = roundMoney(parts.reduce((acc, p) => acc + Number(p.amount || 0), 0));
    if (isNaN(total) || total <= 0) {
      return {
        field: 'amount',
        message: 'O valor total do lançamento deve ser maior que zero.'
      };
    }
    if (Math.abs(sum - total) > 0.01) {
      return {
        field: 'amount',
        message: `A soma das partidas (${formatCurrency(sum)}) deve ser igual ao valor total (${formatCurrency(total)}).`
      };
    }
    return null;
  }

  if (!tx.chart_account_id && !tx.chart_reduced_code && !String(tx.chart_account_name || '').trim()) {
    return {
      field: 'chartAccount',
      message: 'Selecione a Conta Contábil (Código reduzido ou nome).'
    };
  }

  const total = roundMoney(Number(tx.total_amount || 0));
  if (isNaN(total) || total <= 0) {
    return {
      field: 'amount',
      message: 'O valor total do lançamento deve ser maior que zero.'
    };
  }

  return null;
}

export function computeAccountBalance(
  account: FinancialAccount,
  transactions: FinancialTransaction[],
  options?: { upToDateInclusive?: string; beforeDateExclusive?: string }
): number {
  const initialBalance = roundMoney(Number(account.initial_balance || 0));
  let balance = initialBalance;
  const initDateKey = normalizeDateKey(account.initial_date);

  for (const tx of transactions) {
    if (!tx || tx.status === 'cancelado') continue;
    if (tx.financial_account_id !== account.id) continue;

    const txDate = normalizeDateKey(tx.transaction_date);
    if (!txDate) continue;
    // Se o saldo inicial for diferente de zero, a data inicial marca o ponto de corte contábil.
    // Quando o saldo inicial é 0, lançamentos com data anterior não devem ser ignorados.
    if (initDateKey && initialBalance !== 0 && txDate < initDateKey) continue;
    if (options?.beforeDateExclusive && txDate >= options.beforeDateExclusive) continue;
    if (options?.upToDateInclusive && txDate > options.upToDateInclusive) continue;

    const amt = roundMoney(Number(tx.total_amount || 0));
    if (tx.direction === 'entrada') {
      balance = roundMoney(balance + amt);
    } else {
      balance = roundMoney(balance - amt);
    }
  }

  return balance;
}

export interface TreasuryCategoryBalances {
  caixa: number;
  contaCorrente: number;
  poupanca: number;
  aplicacao: number;
  totalDisponivel: number;
  byAccountId: Record<string, number>;
}

export function computeTreasuryCategoryBalances(
  accounts: FinancialAccount[],
  transactions: FinancialTransaction[],
  selectedUnitId: string | null | undefined,
  activeUnits?: Unit[]
): TreasuryCategoryBalances {
  const scopedAccounts = filterTreasuryRecordsByUnit(accounts, selectedUnitId, activeUnits).filter(a => a.active !== false);
  const scopedTxs = filterTreasuryRecordsByUnit(transactions, selectedUnitId, activeUnits);

  let caixa = 0;
  let contaCorrente = 0;
  let poupanca = 0;
  let aplicacao = 0;
  const byAccountId: Record<string, number> = {};

  for (const acc of scopedAccounts) {
    const bal = computeAccountBalance(acc, scopedTxs);
    byAccountId[acc.id] = bal;
    if (acc.account_category === 'caixa' || acc.account_category === 'fundo_fixo') {
      caixa = roundMoney(caixa + bal);
    } else if (acc.account_category === 'poupanca') {
      poupanca = roundMoney(poupanca + bal);
    } else if (acc.account_category === 'aplicacao' || acc.account_category === 'capitalizacao') {
      aplicacao = roundMoney(aplicacao + bal);
    } else {
      contaCorrente = roundMoney(contaCorrente + bal);
    }
  }

  return {
    caixa,
    contaCorrente,
    poupanca,
    aplicacao,
    totalDisponivel: roundMoney(caixa + contaCorrente + poupanca + aplicacao),
    byAccountId
  };
}

export function computeMonthlyInflowOutflowSeries(
  transactions: FinancialTransaction[],
  year: number,
  selectedUnitId: string | null | undefined,
  activeUnits?: Unit[],
  monthFrom: number = 1,
  monthTo: number = 12
): Array<{ monthNum: number; label: string; entradas: number; saidas: number; saldo: number }> {
  const shortMonths = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const scopedTxs = filterTreasuryRecordsByUnit(transactions, selectedUnitId, activeUnits)
    .filter(tx => tx.status !== 'cancelado');

  const out: Array<{ monthNum: number; label: string; entradas: number; saidas: number; saldo: number }> = [];
  for (let m = monthFrom; m <= monthTo; m++) {
    const prefix = `${year}-${String(m).padStart(2, '0')}`;
    let entradas = 0;
    let saidas = 0;
    for (const tx of scopedTxs) {
      const dk = normalizeDateKey(tx.transaction_date);
      if (!dk.startsWith(prefix)) continue;
      const amt = roundMoney(Number(tx.total_amount || 0));
      if (tx.direction === 'entrada') entradas = roundMoney(entradas + amt);
      else saidas = roundMoney(saidas + amt);
    }
    out.push({
      monthNum: m,
      label: shortMonths[m - 1] || String(m),
      entradas,
      saidas,
      saldo: roundMoney(entradas - saidas)
    });
  }
  return out;
}

export interface BoletimTransactionRow {
  id: string;
  date: string;
  dateFormatted: string;
  reducedCode: string;
  docType?: string;
  docNumber: string;
  launchNumber?: string;
  description: string;
  costCenterLabel?: string;
  costCenterKey?: string;
  accountLabel?: string;
  entryAmount: number;
  exitAmount: number;
}

export interface BoletimDayGroup {
  date: string;
  dateFormatted: string;
  rows: BoletimTransactionRow[];
  subtotalEntries: number;
  subtotalExits: number;
  dayEndBalance: number;
}

export interface BoletimAccountSection {
  account: FinancialAccount;
  unitId?: string;
  unitName?: string;
  isConsolidated?: boolean;
  previousBalance: number;
  dayGroups: BoletimDayGroup[];
  totalEntries: number;
  totalExits: number;
  finalBalance: number;
}

export interface BoletimAccountSummary {
  accountId: string;
  label: string;
  origin: TreasuryOrigin;
  unitId: string;
  unitName: string;
  previousBalance: number;
  totalEntries: number;
  totalExits: number;
  finalBalance: number;
}

export interface BoletimUnitSummary {
  unitId: string;
  unitName: string;
  previousBalance: number;
  totalEntries: number;
  totalExits: number;
  finalBalance: number;
  cashBalance: number;
  voucherBalance: number;
}

export interface BoletimReportData {
  sections: BoletimAccountSection[];
  accountSummaries: BoletimAccountSummary[];
  unitSummaries: BoletimUnitSummary[];
  cashBalanceTotal: number;
  grandPreviousBalance: number;
  grandTotalEntries: number;
  grandTotalExits: number;
  grandFinalBalance: number;
  cumulativeCash?: boolean;
  groupedByUnit?: boolean;
  model?: 'modelo1' | 'modelo2';
}

function getSectionUnitOrder(unitId: string, unitName: string): string {
  const norm = (unitId || 'matriz').toLowerCase();
  if (norm === 'matriz' || norm === 'mat') return `0_${unitName}`;
  return `1_${unitName}`;
}

export function buildBoletimFinanceiroData(
  accounts: FinancialAccount[],
  transactions: FinancialTransaction[],
  filters: BoletimFilterOptions,
  selectedUnitId: string | null | undefined,
  activeUnits?: Unit[],
  getUnitName?: (id?: string) => string
): BoletimReportData {
  const startKey = normalizeDateKey(filters.startDate);
  const endKey = normalizeDateKey(filters.endDate);
  const todayKey = formatLocalYYYYMMDD(new Date());
  const effectiveUnitId = filters.visionUnitId !== undefined ? filters.visionUnitId : selectedUnitId;
  const isCumulative = filters.cumulativeCash !== false;
  const showDetailed = filters.detailedResults !== false;

  let targetAccounts = filterTreasuryRecordsByUnit(accounts, effectiveUnitId, activeUnits);
  if (filters.hideInactiveAccounts) {
    targetAccounts = targetAccounts.filter(a => a.active !== false);
  }
  if (filters.origin !== 'TODOS') {
    targetAccounts = targetAccounts.filter(a => a.origin === filters.origin);
  }

  // Filtro por Caixa / Banco e modo de seleção de conta financeira
  if (filters.filterByFinancialAccount) {
    if (filters.financialAccountType === 'CAX' || filters.financialAccountType === 'BNC') {
      targetAccounts = targetAccounts.filter(a => a.origin === filters.financialAccountType);
    }
    const finMode =
      filters.financialSelectionMode ||
      (filters.financialAccountId && filters.financialAccountId !== 'all' ? 'especifico' : 'todos');

    if (finMode === 'especifico') {
      if (filters.financialAccountId && filters.financialAccountId !== 'all') {
        targetAccounts = targetAccounts.filter(a => a.id === filters.financialAccountId);
      } else if (filters.financialAccountCode && filters.financialAccountCode.trim() !== '') {
        const codeNorm = filters.financialAccountCode.trim().toLowerCase();
        targetAccounts = targetAccounts.filter(a => String(a.code || '').trim().toLowerCase() === codeNorm);
      }
    } else if (finMode === 'multi') {
      if (Array.isArray(filters.financialAccountIds) && filters.financialAccountIds.length > 0) {
        const finIdSet = new Set(filters.financialAccountIds);
        targetAccounts = targetAccounts.filter(a => finIdSet.has(a.id));
      }
    }
  } else if (filters.financialAccountId && filters.financialAccountId !== 'all') {
    targetAccounts = targetAccounts.filter(a => a.id === filters.financialAccountId);
  }

  const resolveUnitLabel = (id?: string): string => {
    const uid = id || 'matriz';
    if (getUnitName) return getUnitName(uid);
    const match = activeUnits?.find(u => u.id === uid || u.code === uid);
    return match?.name || (uid === 'matriz' ? 'Matriz' : uid);
  };

  targetAccounts = [...targetAccounts].sort((a, b) => {
    if (filters.groupByUnit) {
      const uA = getSectionUnitOrder(getItemUnitId(a) || 'matriz', resolveUnitLabel(getItemUnitId(a) || 'matriz'));
      const uB = getSectionUnitOrder(getItemUnitId(b) || 'matriz', resolveUnitLabel(getItemUnitId(b) || 'matriz'));
      const cmpUnit = uA.localeCompare(uB, 'pt-BR');
      if (cmpUnit !== 0) return cmpUnit;
    }
    if (a.origin !== b.origin) return a.origin === 'CAX' ? -1 : 1;
    return String(a.code || '').localeCompare(String(b.code || ''), 'pt-BR', { numeric: true });
  });

  const scopedTxs = filterTreasuryRecordsByUnit(transactions, effectiveUnitId, activeUnits).filter(tx => {
    if (!tx || tx.status === 'cancelado') return false;
    if (filters.includeFutureEntries === false) {
      if (tx.status === 'pendente') return false;
      const dk = normalizeDateKey(tx.transaction_date);
      if (dk && dk > todayKey) return false;
    }
    return true;
  });

  const chartMode =
    filters.chartSelectionMode ||
    (filters.reducedCodeFrom !== null && filters.reducedCodeFrom !== undefined) ||
    (filters.reducedCodeTo !== null && filters.reducedCodeTo !== undefined)
      ? filters.chartSelectionMode || 'intervalo'
      : 'todas';
  const chartMultiSet = new Set((filters.chartMultiCodes || []).map(Number));

  const doesPartMatchChartFilter = (
    part: TransactionEntryPart,
    tx: FinancialTransaction
  ): boolean => {
    const codeNum =
      part.chart_reduced_code !== null && part.chart_reduced_code !== undefined
        ? Number(part.chart_reduced_code)
        : null;

    if (chartMode === 'todas') return true;

    if (chartMode === 'especifica') {
      if (filters.chartSpecificCode !== null && filters.chartSpecificCode !== undefined) {
        return codeNum === Number(filters.chartSpecificCode);
      }
      const histQuery = String(filters.chartSpecificHistory || '').trim().toLowerCase();
      if (histQuery) {
        const hay = [
          part.history_template,
          part.chart_account_name,
          tx.chart_account_name,
          tx.history_template
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(histQuery);
      }
      return true;
    }

    if (chartMode === 'intervalo') {
      const hasFrom = filters.reducedCodeFrom !== null && filters.reducedCodeFrom !== undefined;
      const hasTo = filters.reducedCodeTo !== null && filters.reducedCodeTo !== undefined;
      if (!hasFrom && !hasTo) return true;
      if (codeNum === null || Number.isNaN(codeNum)) return false;
      if (hasFrom && codeNum < Number(filters.reducedCodeFrom)) return false;
      if (hasTo && codeNum > Number(filters.reducedCodeTo)) return false;
      return true;
    }

    if (chartMode === 'multi') {
      if (chartMultiSet.size === 0) return true;
      return codeNum !== null && !Number.isNaN(codeNum) && chartMultiSet.has(codeNum);
    }

    return true;
  };

  const buildSectionFromAccounts = (
    accsGroup: FinancialAccount[],
    syntheticAccount?: FinancialAccount
  ): BoletimAccountSection | null => {
    if (accsGroup.length === 0) return null;
    const accIdSet = new Set(accsGroup.map(a => a.id));
    const accCodeLookup = new Map(accsGroup.map(a => [a.id, a]));
    const primaryAcc = syntheticAccount || accsGroup[0];
    const isConsolidated = Boolean(syntheticAccount);
    const secUnitId = getItemUnitId(primaryAcc) || 'matriz';
    const secUnitName = isConsolidated && effectiveUnitId === 'all' && !filters.groupByUnit
      ? 'Todas as Unidades / Geral'
      : resolveUnitLabel(secUnitId);

    let previousBalance = 0;
    for (const acc of accsGroup) {
      previousBalance = roundMoney(
        previousBalance +
          computeAccountBalance(acc, scopedTxs, {
            beforeDateExclusive: startKey || undefined
          })
      );
    }

    const periodTxs = scopedTxs
      .filter(tx => {
        if (!accIdSet.has(tx.financial_account_id)) return false;
        const dk = normalizeDateKey(tx.transaction_date);
        if (!dk) return false;
        if (startKey && dk < startKey) return false;
        if (endKey && dk > endKey) return false;
        return true;
      })
      .sort((a, b) => {
        const da = normalizeDateKey(a.transaction_date);
        const db = normalizeDateKey(b.transaction_date);
        if (da !== db) return da.localeCompare(db);
        return (a.launch_number || a.id).localeCompare(b.launch_number || b.id);
      });

    const rowsByDate = new Map<string, BoletimTransactionRow[]>();

    for (const tx of periodTxs) {
      const dk = normalizeDateKey(tx.transaction_date);
      const parts = getEffectiveTransactionEntries(tx);
      const txAccount = accCodeLookup.get(tx.financial_account_id);

      for (const part of parts) {
        if (!doesPartMatchChartFilter(part, tx)) continue;

        const codeNum = part.chart_reduced_code;
        const primaryDesc = part.history_template || part.chart_account_name || tx.chart_account_name || '';
        const compDesc = showDetailed ? part.complementary_history || '' : '';
        const descParts = [primaryDesc, compDesc].filter(Boolean);
        const description = descParts.join(' — ') || 'MOVIMENTAÇÃO';

        const costCenterUnitId = part.unit_id || tx.unit_id || secUnitId;
        const costCenterLabel = filters.showCostCenter ? resolveUnitLabel(costCenterUnitId) : undefined;

        const row: BoletimTransactionRow = {
          id: `${tx.id}-${part.id}`,
          date: dk,
          dateFormatted: formatDateForDisplay(dk),
          reducedCode: codeNum !== null && codeNum !== undefined ? String(codeNum) : '---',
          docType: part.doc_type || tx.doc_type || '',
          docNumber: part.document_number || tx.document_number || '',
          launchNumber: tx.launch_number || '',
          description,
          costCenterLabel,
          costCenterKey: costCenterUnitId,
          accountLabel: isConsolidated && txAccount ? `${txAccount.code} - ${txAccount.name}` : undefined,
          entryAmount: tx.direction === 'entrada' ? roundMoney(part.amount) : 0,
          exitAmount: tx.direction === 'saida' ? roundMoney(part.amount) : 0
        };

        const list = rowsByDate.get(dk) || [];
        list.push(row);
        rowsByDate.set(dk, list);
      }
    }

    const sortedDates = Array.from(rowsByDate.keys()).sort();
    const dayGroups: BoletimDayGroup[] = [];
    let running = previousBalance;
    let secEntries = 0;
    let secExits = 0;

    for (const d of sortedDates) {
      const rows = rowsByDate.get(d) || [];
      const subIn = roundMoney(rows.reduce((s, r) => s + r.entryAmount, 0));
      const subOut = roundMoney(rows.reduce((s, r) => s + r.exitAmount, 0));
      running = roundMoney(running + subIn - subOut);
      secEntries = roundMoney(secEntries + subIn);
      secExits = roundMoney(secExits + subOut);
      dayGroups.push({
        date: d,
        dateFormatted: formatDateForDisplay(d),
        rows,
        subtotalEntries: subIn,
        subtotalExits: subOut,
        dayEndBalance: isCumulative ? running : roundMoney(subIn - subOut)
      });
    }

    const finalBalance = roundMoney(previousBalance + secEntries - secExits);
    const isExplicitlyChosen =
      (filters.financialAccountId && accsGroup.some(a => a.id === filters.financialAccountId)) ||
      (filters.financialSelectionMode === 'especifico' && Boolean(filters.financialAccountCode)) ||
      (filters.financialSelectionMode === 'multi' &&
        Array.isArray(filters.financialAccountIds) &&
        filters.financialAccountIds.length > 0);

    if (dayGroups.length > 0 || previousBalance !== 0 || isExplicitlyChosen) {
      return {
        account: primaryAcc,
        unitId: secUnitId,
        unitName: secUnitName,
        isConsolidated,
        previousBalance,
        dayGroups,
        totalEntries: secEntries,
        totalExits: secExits,
        finalBalance
      };
    }
    return null;
  };

  const sections: BoletimAccountSection[] = [];

  if (filters.groupByAccount) {
    for (const acc of targetAccounts) {
      const sec = buildSectionFromAccounts([acc]);
      if (sec) sections.push(sec);
    }
  } else if (filters.groupByUnit) {
    const byUnit = new Map<string, FinancialAccount[]>();
    for (const acc of targetAccounts) {
      const uid = getItemUnitId(acc) || 'matriz';
      const arr = byUnit.get(uid) || [];
      arr.push(acc);
      byUnit.set(uid, arr);
    }
    for (const [uid, unitAccs] of byUnit.entries()) {
      const uName = resolveUnitLabel(uid);
      const caxAccs = unitAccs.filter(a => a.origin === 'CAX');
      const bncAccs = unitAccs.filter(a => a.origin === 'BNC');

      if (caxAccs.length > 0) {
        const syntheticCax: FinancialAccount = {
          id: `consolidated-${uid}-cax`,
          code: 'CAX',
          name: `Caixa — ${uName}`,
          account_category: 'caixa',
          origin: 'CAX',
          initial_balance: 0,
          active: true,
          unit_id: uid
        };
        const sec = buildSectionFromAccounts(caxAccs, syntheticCax);
        if (sec) sections.push(sec);
      }

      if (bncAccs.length > 0) {
        const syntheticBnc: FinancialAccount = {
          id: `consolidated-${uid}-bnc`,
          code: 'BNC',
          name: `Bancos (Contas Bancárias) — ${uName}`,
          account_category: 'banco_cc',
          origin: 'BNC',
          initial_balance: 0,
          active: true,
          unit_id: uid
        };
        const sec = buildSectionFromAccounts(bncAccs, syntheticBnc);
        if (sec) sections.push(sec);
      }
    }
  } else if (targetAccounts.length > 0) {
    const caxAccs = targetAccounts.filter(a => a.origin === 'CAX');
    const bncAccs = targetAccounts.filter(a => a.origin === 'BNC');

    if (caxAccs.length > 0) {
      const syntheticCax: FinancialAccount = {
        id: 'consolidated-all-cax',
        code: 'CAX',
        name: 'Movimentação Consolidada — Caixa',
        account_category: 'caixa',
        origin: 'CAX',
        initial_balance: 0,
        active: true,
        unit_id: effectiveUnitId || 'matriz'
      };
      const sec = buildSectionFromAccounts(caxAccs, syntheticCax);
      if (sec) sections.push(sec);
    }

    if (bncAccs.length > 0) {
      const syntheticBnc: FinancialAccount = {
        id: 'consolidated-all-bnc',
        code: 'BNC',
        name: 'Movimentação Consolidada — Banco (Contas Bancárias)',
        account_category: 'banco_cc',
        origin: 'BNC',
        initial_balance: 0,
        active: true,
        unit_id: effectiveUnitId || 'matriz'
      };
      const sec = buildSectionFromAccounts(bncAccs, syntheticBnc);
      if (sec) sections.push(sec);
    }
  }

  // Calcula sempre o Detalhamento de Resultados por conta individual e Resumo por Unidade/Polo
  const accountSummaries: BoletimAccountSummary[] = [];
  const unitSummaryMap = new Map<string, BoletimUnitSummary>();

  for (const acc of targetAccounts) {
    const uid = getItemUnitId(acc) || 'matriz';
    const uName = resolveUnitLabel(uid);
    const prevBal = computeAccountBalance(acc, scopedTxs, {
      beforeDateExclusive: startKey || undefined
    });

    let accEntries = 0;
    let accExits = 0;
    let hasMatchedTx = false;

    for (const tx of scopedTxs) {
      if (tx.financial_account_id !== acc.id) continue;
      const dk = normalizeDateKey(tx.transaction_date);
      if (!dk) continue;
      if (startKey && dk < startKey) continue;
      if (endKey && dk > endKey) continue;

      const parts = getEffectiveTransactionEntries(tx);
      for (const part of parts) {
        if (!doesPartMatchChartFilter(part, tx)) continue;
        hasMatchedTx = true;
        const amt = roundMoney(Number(part.amount || 0));
        if (tx.direction === 'entrada') accEntries = roundMoney(accEntries + amt);
        else accExits = roundMoney(accExits + amt);
      }
    }

    const finalBal = roundMoney(prevBal + accEntries - accExits);
    const isExplicitlyChosen =
      (filters.financialAccountId && filters.financialAccountId === acc.id) ||
      (filters.financialSelectionMode === 'especifico' &&
        Boolean(filters.financialAccountCode) &&
        String(acc.code || '').trim().toLowerCase() === filters.financialAccountCode!.trim().toLowerCase()) ||
      (filters.financialSelectionMode === 'multi' &&
        Array.isArray(filters.financialAccountIds) &&
        filters.financialAccountIds.includes(acc.id));

    if (hasMatchedTx || prevBal !== 0 || accEntries !== 0 || accExits !== 0 || isExplicitlyChosen) {
      const bankMeta = [acc.agency && acc.account_number ? `${acc.agency}/${acc.account_number}` : '', acc.name]
        .filter(Boolean)
        .join(' - ');
      const fullLabel = `${acc.code} - ${bankMeta || acc.name}`;

      accountSummaries.push({
        accountId: acc.id,
        label: fullLabel,
        origin: acc.origin,
        unitId: uid,
        unitName: uName,
        previousBalance: roundMoney(prevBal),
        totalEntries: accEntries,
        totalExits: accExits,
        finalBalance: finalBal
      });

      const existingUnit = unitSummaryMap.get(uid) || {
        unitId: uid,
        unitName: uName,
        previousBalance: 0,
        totalEntries: 0,
        totalExits: 0,
        finalBalance: 0,
        cashBalance: 0,
        voucherBalance: 0
      };
      existingUnit.previousBalance = roundMoney(existingUnit.previousBalance + prevBal);
      existingUnit.totalEntries = roundMoney(existingUnit.totalEntries + accEntries);
      existingUnit.totalExits = roundMoney(existingUnit.totalExits + accExits);
      existingUnit.finalBalance = roundMoney(existingUnit.finalBalance + finalBal);
      if (acc.origin === 'CAX') {
        existingUnit.cashBalance = roundMoney(existingUnit.cashBalance + finalBal);
      }
      unitSummaryMap.set(uid, existingUnit);
    }
  }

  const unitSummaries = Array.from(unitSummaryMap.values());
  const cashBalanceTotal = roundMoney(unitSummaries.reduce((s, u) => s + u.cashBalance, 0));

  const grandPreviousBalance = roundMoney(sections.reduce((s, sec) => s + sec.previousBalance, 0));
  const grandTotalEntries = roundMoney(sections.reduce((s, sec) => s + sec.totalEntries, 0));
  const grandTotalExits = roundMoney(sections.reduce((s, sec) => s + sec.totalExits, 0));
  const grandFinalBalance = roundMoney(sections.reduce((s, sec) => s + sec.finalBalance, 0));

  return {
    sections,
    accountSummaries,
    unitSummaries,
    cashBalanceTotal,
    grandPreviousBalance,
    grandTotalEntries,
    grandTotalExits,
    grandFinalBalance,
    cumulativeCash: isCumulative,
    groupedByUnit: Boolean(filters.groupByUnit),
    model: filters.model || 'modelo1'
  };
}

export interface PrestacaoContasLineItem {
  reducedCode: string;
  sortCode: number;
  name: string;
  amount: number;
}

export interface PrestacaoContasAccountSection {
  account: FinancialAccount;
  unitId: string;
  unitName: string;
  isConsolidated?: boolean;
  previousBalance: number;
  entradas: PrestacaoContasLineItem[];
  saidas: PrestacaoContasLineItem[];
  totalEntradas: number;
  totalSaidas: number;
  finalBalance: number;
}

export interface PrestacaoContasReportData {
  sections: PrestacaoContasAccountSection[];
  accountSummaries: BoletimAccountSummary[];
  unitSummaries: BoletimUnitSummary[];
  previousBalance: number;
  entradas: PrestacaoContasLineItem[];
  saidas: PrestacaoContasLineItem[];
  totalEntradas: number;
  totalSaidas: number;
  finalBalance: number;
  grandPreviousBalance: number;
  grandTotalEntries: number;
  grandTotalExits: number;
  grandFinalBalance: number;
  accountLabel: string;
  groupedByUnit?: boolean;
  model?: 'modelo1' | 'modelo2';
}

export function buildPrestacaoContasData(
  accounts: FinancialAccount[],
  transactions: FinancialTransaction[],
  chartAccounts: ChartOfAccount[],
  filters: PrestacaoContasFilterOptions,
  selectedUnitId: string | null | undefined,
  activeUnits?: Unit[],
  getUnitName?: (id?: string) => string
): PrestacaoContasReportData {
  const startKey = normalizeDateKey(filters.startDate);
  const endKey = normalizeDateKey(filters.endDate);
  const todayKey = formatLocalYYYYMMDD(new Date());
  const effectiveUnitId =
    filters.visionUnitId !== undefined ? filters.visionUnitId : selectedUnitId;
  const hideInactive = filters.hideInactiveAccounts !== false;
  const sortBy = filters.sortBy || 'codigo';

  const resolveUnitLabel = (id?: string): string => {
    const uid = id || 'matriz';
    if (getUnitName) return getUnitName(uid);
    const match = activeUnits?.find(u => u.id === uid || u.code === uid);
    return match?.name || (uid === 'matriz' ? 'Matriz' : uid);
  };

  let targetAccounts = filterTreasuryRecordsByUnit(accounts, effectiveUnitId, activeUnits);
  if (hideInactive) {
    targetAccounts = targetAccounts.filter(a => a.active !== false);
  }
  if (filters.origin !== 'TODOS') {
    targetAccounts = targetAccounts.filter(a => a.origin === filters.origin);
  }

  if (filters.filterByFinancialAccount) {
    if (filters.financialAccountType === 'CAX' || filters.financialAccountType === 'BNC') {
      targetAccounts = targetAccounts.filter(a => a.origin === filters.financialAccountType);
    }
    const finMode =
      filters.financialSelectionMode ||
      (filters.financialAccountId && filters.financialAccountId !== 'all' ? 'especifico' : 'todos');

    if (finMode === 'especifico') {
      if (filters.financialAccountId && filters.financialAccountId !== 'all') {
        targetAccounts = targetAccounts.filter(a => a.id === filters.financialAccountId);
      } else if (filters.financialAccountCode && filters.financialAccountCode.trim() !== '') {
        const codeNorm = filters.financialAccountCode.trim().toLowerCase();
        targetAccounts = targetAccounts.filter(
          a => String(a.code || '').trim().toLowerCase() === codeNorm
        );
      }
    } else if (finMode === 'multi') {
      if (Array.isArray(filters.financialAccountIds) && filters.financialAccountIds.length > 0) {
        const finIdSet = new Set(filters.financialAccountIds);
        targetAccounts = targetAccounts.filter(a => finIdSet.has(a.id));
      }
    }
  } else if (filters.financialAccountId && filters.financialAccountId !== 'all') {
    targetAccounts = targetAccounts.filter(a => a.id === filters.financialAccountId);
  }

  // Ordenação padrão: Unidade (se agrupado), sempre Caixa (CAX) antes de Banco (BNC), depois código
  targetAccounts = [...targetAccounts].sort((a, b) => {
    if (filters.groupByUnit) {
      const uA = getSectionUnitOrder(
        getItemUnitId(a) || 'matriz',
        resolveUnitLabel(getItemUnitId(a) || 'matriz')
      );
      const uB = getSectionUnitOrder(
        getItemUnitId(b) || 'matriz',
        resolveUnitLabel(getItemUnitId(b) || 'matriz')
      );
      const cmpUnit = uA.localeCompare(uB, 'pt-BR');
      if (cmpUnit !== 0) return cmpUnit;
    }
    if (a.origin !== b.origin) return a.origin === 'CAX' ? -1 : 1;
    return String(a.code || '').localeCompare(String(b.code || ''), 'pt-BR', { numeric: true });
  });

  const scopedTxs = filterTreasuryRecordsByUnit(
    transactions,
    effectiveUnitId,
    activeUnits
  ).filter(tx => {
    if (!tx || tx.status === 'cancelado') return false;
    if (filters.includeFutureEntries === false) {
      if (tx.status === 'pendente') return false;
      const dk = normalizeDateKey(tx.transaction_date);
      if (dk && dk > todayKey) return false;
    }
    return true;
  });

  const chartByReduced = new Map<number, ChartOfAccount>();
  const chartById = new Map<string, ChartOfAccount>();
  for (const c of chartAccounts) {
    if (c.reduced_code !== null && c.reduced_code !== undefined) {
      chartByReduced.set(Number(c.reduced_code), c);
    }
    chartById.set(c.id, c);
  }

  const chartMode =
    filters.chartSelectionMode ||
    ((filters.reducedCodeFrom !== null && filters.reducedCodeFrom !== undefined) ||
    (filters.reducedCodeTo !== null && filters.reducedCodeTo !== undefined)
      ? 'intervalo'
      : 'todas');
  const chartMultiSet = new Set((filters.chartMultiCodes || []).map(Number));

  const doesPartMatchChartFilter = (
    part: TransactionEntryPart,
    tx: FinancialTransaction
  ): boolean => {
    const codeNum =
      part.chart_reduced_code !== null && part.chart_reduced_code !== undefined
        ? Number(part.chart_reduced_code)
        : null;

    if (chartMode === 'todas') return true;

    if (chartMode === 'especifica') {
      if (filters.chartSpecificCode !== null && filters.chartSpecificCode !== undefined) {
        return codeNum === Number(filters.chartSpecificCode);
      }
      const histQuery = String(filters.chartSpecificHistory || '').trim().toLowerCase();
      if (histQuery) {
        const hay = [
          part.history_template,
          part.chart_account_name,
          tx.chart_account_name,
          tx.history_template
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(histQuery);
      }
      return true;
    }

    if (chartMode === 'intervalo') {
      const hasFrom = filters.reducedCodeFrom !== null && filters.reducedCodeFrom !== undefined;
      const hasTo = filters.reducedCodeTo !== null && filters.reducedCodeTo !== undefined;
      if (!hasFrom && !hasTo) return true;
      if (codeNum === null || Number.isNaN(codeNum)) return false;
      if (hasFrom && codeNum < Number(filters.reducedCodeFrom)) return false;
      if (hasTo && codeNum > Number(filters.reducedCodeTo)) return false;
      return true;
    }

    if (chartMode === 'multi') {
      if (chartMultiSet.size === 0) return true;
      return codeNum !== null && !Number.isNaN(codeNum) && chartMultiSet.has(codeNum);
    }

    return true;
  };

  const sortLineItems = (a: PrestacaoContasLineItem, b: PrestacaoContasLineItem): number => {
    if (sortBy === 'descricao') {
      const cmpName = a.name.localeCompare(b.name, 'pt-BR');
      if (cmpName !== 0) return cmpName;
      return a.sortCode - b.sortCode;
    }
    if (sortBy === 'valor') {
      if (b.amount !== a.amount) return b.amount - a.amount;
      return a.sortCode - b.sortCode;
    }
    return a.sortCode !== b.sortCode
      ? a.sortCode - b.sortCode
      : a.name.localeCompare(b.name, 'pt-BR');
  };

  const aggregateForAccounts = (accsGroup: FinancialAccount[]) => {
    const accIdSet = new Set(accsGroup.map(a => a.id));
    let prevBal = 0;
    if (filters.includePreviousBalance) {
      for (const acc of accsGroup) {
        prevBal = roundMoney(
          prevBal +
            computeAccountBalance(acc, scopedTxs, {
              beforeDateExclusive: startKey || undefined
            })
        );
      }
    }

    const entradaMap = new Map<string, PrestacaoContasLineItem>();
    const saidaMap = new Map<string, PrestacaoContasLineItem>();

    for (const tx of scopedTxs) {
      if (!accIdSet.has(tx.financial_account_id)) continue;
      const dk = normalizeDateKey(tx.transaction_date);
      if (!dk) continue;
      if (startKey && dk < startKey) continue;
      if (endKey && dk > endKey) continue;

      const parts = getEffectiveTransactionEntries(tx);
      for (const part of parts) {
        if (!doesPartMatchChartFilter(part, tx)) continue;

        const reducedNum =
          part.chart_reduced_code !== null && part.chart_reduced_code !== undefined
            ? Number(part.chart_reduced_code)
            : null;
        const chartMatch =
          (part.chart_account_id && chartById.get(part.chart_account_id)) ||
          (reducedNum !== null ? chartByReduced.get(reducedNum) : undefined);

        const codeStr = reducedNum !== null ? String(reducedNum) : '---';
        const label =
          chartMatch?.name || part.chart_account_name || tx.chart_account_name || 'Sem classificação';
        const key = `${codeStr}::${label}`;
        const targetMap = tx.direction === 'entrada' ? entradaMap : saidaMap;

        const existing = targetMap.get(key);
        const amt = Number(part.amount || 0);
        if (existing) {
          existing.amount = roundMoney(existing.amount + amt);
        } else {
          targetMap.set(key, {
            reducedCode: codeStr,
            sortCode: reducedNum !== null ? reducedNum : 999999,
            name: label,
            amount: roundMoney(amt)
          });
        }
      }
    }

    const entradas = Array.from(entradaMap.values()).sort(sortLineItems);
    const saidas = Array.from(saidaMap.values()).sort(sortLineItems);
    const totalEntradas = roundMoney(entradas.reduce((s, r) => s + r.amount, 0));
    const totalSaidas = roundMoney(saidas.reduce((s, r) => s + r.amount, 0));
    const finalBalance = roundMoney(prevBal + totalEntradas - totalSaidas);

    return {
      previousBalance: prevBal,
      entradas,
      saidas,
      totalEntradas,
      totalSaidas,
      finalBalance
    };
  };

  const sections: PrestacaoContasAccountSection[] = [];
  const isConsolidatedOnly = Boolean(filters.consolidate) || filters.groupByAccount === false;

  if (!isConsolidatedOnly) {
    for (const acc of targetAccounts) {
      const uid = getItemUnitId(acc) || 'matriz';
      const uName = resolveUnitLabel(uid);
      const agg = aggregateForAccounts([acc]);
      const isExplicitlyChosen =
        (filters.financialAccountId && filters.financialAccountId === acc.id) ||
        (filters.financialSelectionMode === 'especifico' &&
          Boolean(filters.financialAccountCode) &&
          String(acc.code || '').trim().toLowerCase() ===
            filters.financialAccountCode!.trim().toLowerCase()) ||
        (filters.financialSelectionMode === 'multi' &&
          Array.isArray(filters.financialAccountIds) &&
          filters.financialAccountIds.includes(acc.id));

      if (
        agg.entradas.length > 0 ||
        agg.saidas.length > 0 ||
        agg.previousBalance !== 0 ||
        isExplicitlyChosen
      ) {
        sections.push({
          account: acc,
          unitId: uid,
          unitName: uName,
          isConsolidated: false,
          ...agg
        });
      }
    }
  } else if (filters.groupByUnit && !filters.consolidate) {
    const byUnit = new Map<string, FinancialAccount[]>();
    for (const acc of targetAccounts) {
      const uid = getItemUnitId(acc) || 'matriz';
      const arr = byUnit.get(uid) || [];
      arr.push(acc);
      byUnit.set(uid, arr);
    }
    for (const [uid, unitAccs] of byUnit.entries()) {
      const uName = resolveUnitLabel(uid);
      const agg = aggregateForAccounts(unitAccs);
      if (agg.entradas.length > 0 || agg.saidas.length > 0 || agg.previousBalance !== 0) {
        sections.push({
          account: {
            id: `consolidated-pc-${uid}`,
            code: filters.origin === 'TODOS' ? 'CONS' : filters.origin,
            name: `Consolidado — ${uName}`,
            account_category: filters.origin === 'BNC' ? 'banco_cc' : 'caixa',
            origin: filters.origin === 'BNC' ? 'BNC' : 'CAX',
            initial_balance: 0,
            active: true,
            unit_id: uid
          },
          unitId: uid,
          unitName: uName,
          isConsolidated: true,
          ...agg
        });
      }
    }
  } else if (targetAccounts.length > 0) {
    const agg = aggregateForAccounts(targetAccounts);
    const uid = effectiveUnitId && effectiveUnitId !== 'all' ? effectiveUnitId : 'matriz';
    const uName =
      effectiveUnitId === 'all' ? 'Todas as Unidades / Geral' : resolveUnitLabel(uid);
    sections.push({
      account: {
        id: 'consolidated-pc-all',
        code: filters.origin === 'TODOS' ? 'CONS' : filters.origin,
        name:
          effectiveUnitId === 'all'
            ? 'Consolidado Geral (Todas as Unidades)'
            : `Consolidado — ${uName}`,
        account_category: filters.origin === 'BNC' ? 'banco_cc' : 'caixa',
        origin: filters.origin === 'BNC' ? 'BNC' : 'CAX',
        initial_balance: 0,
        active: true,
        unit_id: uid
      },
      unitId: uid,
      unitName: uName,
      isConsolidated: true,
      ...agg
    });
  }

  // Detalhamento de Resultados por conta individual e Resumo por Unidade/Polo
  const accountSummaries: BoletimAccountSummary[] = [];
  const unitSummaryMap = new Map<string, BoletimUnitSummary>();

  for (const acc of targetAccounts) {
    const uid = getItemUnitId(acc) || 'matriz';
    const uName = resolveUnitLabel(uid);
    const prevBal = filters.includePreviousBalance
      ? computeAccountBalance(acc, scopedTxs, {
          beforeDateExclusive: startKey || undefined
        })
      : 0;

    let accEntries = 0;
    let accExits = 0;
    let hasMatchedTx = false;

    for (const tx of scopedTxs) {
      if (tx.financial_account_id !== acc.id) continue;
      const dk = normalizeDateKey(tx.transaction_date);
      if (!dk) continue;
      if (startKey && dk < startKey) continue;
      if (endKey && dk > endKey) continue;

      const parts = getEffectiveTransactionEntries(tx);
      for (const part of parts) {
        if (!doesPartMatchChartFilter(part, tx)) continue;
        hasMatchedTx = true;
        const amt = roundMoney(Number(part.amount || 0));
        if (tx.direction === 'entrada') accEntries = roundMoney(accEntries + amt);
        else accExits = roundMoney(accExits + amt);
      }
    }

    const finalBal = roundMoney(prevBal + accEntries - accExits);
    const isExplicitlyChosen =
      (filters.financialAccountId && filters.financialAccountId === acc.id) ||
      (filters.financialSelectionMode === 'especifico' &&
        Boolean(filters.financialAccountCode) &&
        String(acc.code || '').trim().toLowerCase() ===
          filters.financialAccountCode!.trim().toLowerCase()) ||
      (filters.financialSelectionMode === 'multi' &&
        Array.isArray(filters.financialAccountIds) &&
        filters.financialAccountIds.includes(acc.id));

    if (
      hasMatchedTx ||
      prevBal !== 0 ||
      accEntries !== 0 ||
      accExits !== 0 ||
      isExplicitlyChosen
    ) {
      const bankMeta = [
        acc.agency && acc.account_number ? `${acc.agency}/${acc.account_number}` : '',
        acc.name
      ]
        .filter(Boolean)
        .join(' - ');
      const fullLabel = `${acc.code} - ${bankMeta || acc.name}`;

      accountSummaries.push({
        accountId: acc.id,
        label: fullLabel,
        origin: acc.origin,
        unitId: uid,
        unitName: uName,
        previousBalance: roundMoney(prevBal),
        totalEntries: accEntries,
        totalExits: accExits,
        finalBalance: finalBal
      });

      const existingUnit = unitSummaryMap.get(uid) || {
        unitId: uid,
        unitName: uName,
        previousBalance: 0,
        totalEntries: 0,
        totalExits: 0,
        finalBalance: 0,
        cashBalance: 0,
        voucherBalance: 0
      };
      existingUnit.previousBalance = roundMoney(existingUnit.previousBalance + prevBal);
      existingUnit.totalEntries = roundMoney(existingUnit.totalEntries + accEntries);
      existingUnit.totalExits = roundMoney(existingUnit.totalExits + accExits);
      existingUnit.finalBalance = roundMoney(existingUnit.finalBalance + finalBal);
      if (acc.origin === 'CAX') {
        existingUnit.cashBalance = roundMoney(existingUnit.cashBalance + finalBal);
      }
      unitSummaryMap.set(uid, existingUnit);
    }
  }

  const unitSummaries = Array.from(unitSummaryMap.values());
  const globalAgg = aggregateForAccounts(targetAccounts);
  const grandPreviousBalance = roundMoney(
    sections.reduce((s, sec) => s + sec.previousBalance, 0)
  );
  const grandTotalEntries = roundMoney(sections.reduce((s, sec) => s + sec.totalEntradas, 0));
  const grandTotalExits = roundMoney(sections.reduce((s, sec) => s + sec.totalSaidas, 0));
  const grandFinalBalance = roundMoney(sections.reduce((s, sec) => s + sec.finalBalance, 0));

  let accountLabel = 'Todas as Contas (Caixa e Bancos)';
  if (filters.filterByFinancialAccount) {
    if (filters.financialSelectionMode === 'especifico' && targetAccounts.length === 1) {
      accountLabel = `${targetAccounts[0].code} - ${targetAccounts[0].name}`;
    } else if (filters.financialSelectionMode === 'multi') {
      accountLabel = `${targetAccounts.length} Conta(s) Selecionada(s)`;
    } else if (filters.financialAccountType === 'CAX') {
      accountLabel = 'Consolidado Caixa (CAX)';
    } else if (filters.financialAccountType === 'BNC') {
      accountLabel = 'Consolidado Bancos (BNC)';
    }
  } else if (
    filters.financialAccountId &&
    filters.financialAccountId !== 'all' &&
    targetAccounts.length === 1
  ) {
    accountLabel = `${targetAccounts[0].code} - ${targetAccounts[0].name}`;
  } else if (filters.origin === 'CAX') {
    accountLabel = 'Consolidado Caixa (CAX)';
  } else if (filters.origin === 'BNC') {
    accountLabel = 'Consolidado Bancos (BNC)';
  }

  return {
    sections,
    accountSummaries,
    unitSummaries,
    previousBalance: globalAgg.previousBalance,
    entradas: globalAgg.entradas,
    saidas: globalAgg.saidas,
    totalEntradas: globalAgg.totalEntradas,
    totalSaidas: globalAgg.totalSaidas,
    finalBalance: globalAgg.finalBalance,
    grandPreviousBalance:
      sections.length > 0 ? grandPreviousBalance : globalAgg.previousBalance,
    grandTotalEntries: sections.length > 0 ? grandTotalEntries : globalAgg.totalEntradas,
    grandTotalExits: sections.length > 0 ? grandTotalExits : globalAgg.totalSaidas,
    grandFinalBalance: sections.length > 0 ? grandFinalBalance : globalAgg.finalBalance,
    accountLabel,
    groupedByUnit: Boolean(filters.groupByUnit),
    model: filters.model || 'modelo1'
  };
}

export async function exportBoletimFinanceiroPdf(
  report: BoletimReportData,
  filters: BoletimFilterOptions,
  institution: any,
  unitLabel: string
): Promise<Blob> {
  const doc = new jsPDF('p', 'mm', 'a4');
  const margin = 14;
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const logoData = await preloadReportLogoDataUrl(institution?.logo_url);
  const isModel2 = (filters.model || report.model) === 'modelo2';
  const isCumulative = filters.cumulativeCash !== false;
  const showDetailed = filters.detailedResults !== false;
  const navyRule: [number, number, number] = [15, 44, 89];

  const titleStr = isModel2
    ? `BOLETIM FINANCEIRO SINTÉTICO NO PERÍODO DE ${formatDateForDisplay(filters.startDate)} A ${formatDateForDisplay(filters.endDate)}`
    : `BOLETIM FINANCEIRO AGRUPADO NO PERÍODO DE ${formatDateForDisplay(filters.startDate)} A ${formatDateForDisplay(filters.endDate)}`;
  const periodStr = `VISÃO / UNIDADE: ${unitLabel}  |  ${isCumulative ? 'ACUMULATIVO CAIXA' : 'MOVIMENTO DIÁRIO ISOLADO'}`;
  let y = drawStandardReportHeader(
    doc,
    institution,
    titleStr,
    periodStr,
    margin,
    logoData
  );

  const ensureSpace = (neededMm: number): number => {
    if (y + neededMm > pageHeight - 25) {
      doc.addPage();
      return drawStandardReportHeader(doc, institution, titleStr, periodStr, margin, logoData);
    }
    return y;
  };

  if (isModel2) {
    // Modelo 2: Quadro Resumo Consolidado limpo estilo contábil
    const summaryRows = report.sections.map(sec => [
      filters.groupByUnit ? sec.unitName || 'Matriz' : sec.account.origin,
      sec.isConsolidated ? sec.account.name : `${sec.account.code} - ${sec.account.name}`,
      formatLedgerNumber(sec.previousBalance),
      formatLedgerNumber(sec.totalEntries),
      formatLedgerNumber(sec.totalExits),
      formatLedgerNumber(sec.finalBalance)
    ]);

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 26 },
      head: [[
        filters.groupByUnit ? 'Unidade / Polo' : 'Origem',
        'Conta Financeira',
        'Saldo Anterior',
        'Entradas',
        'Saídas',
        'Saldo Atual'
      ]],
      body: summaryRows.length > 0 ? summaryRows : [['—', 'Sem movimentações para os filtros selecionados.', '0,00', '0,00', '0,00', '0,00']],
      foot: [[
        '',
        { content: 'Resumo Geral', styles: { halign: 'right', fontStyle: 'bold' } },
        { content: formatLedgerNumber(report.grandPreviousBalance), styles: { halign: 'right', fontStyle: 'bold' } },
        { content: formatLedgerNumber(report.grandTotalEntries), styles: { halign: 'right', fontStyle: 'bold' } },
        { content: formatLedgerNumber(report.grandTotalExits), styles: { halign: 'right', fontStyle: 'bold' } },
        { content: formatLedgerNumber(report.grandFinalBalance), styles: { halign: 'right', fontStyle: 'bold' } }
      ]],
      theme: 'plain',
      styles: {
        fontSize: 7.5,
        cellPadding: { top: 1.8, right: 1.5, bottom: 1.8, left: 1.5 },
        textColor: [15, 23, 42]
      },
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [15, 23, 42],
        fontStyle: 'bolditalic'
      },
      footStyles: {
        fillColor: [255, 255, 255],
        textColor: [15, 23, 42]
      },
      columnStyles: {
        0: { cellWidth: 28 },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 24, halign: 'right' },
        3: { cellWidth: 24, halign: 'right' },
        4: { cellWidth: 24, halign: 'right' },
        5: { cellWidth: 24, halign: 'right' }
      },
      didDrawCell: data => {
        if (data.section === 'head') {
          doc.setDrawColor(...navyRule);
          doc.setLineWidth(0.55);
          doc.line(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width, data.cell.y + data.cell.height);
        }
        if (data.section === 'foot') {
          doc.setDrawColor(15, 23, 42);
          doc.setLineWidth(0.45);
          doc.line(data.cell.x, data.cell.y, data.cell.x + data.cell.width, data.cell.y);
          doc.line(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width, data.cell.y + data.cell.height);
        }
      }
    });

    y = ((doc as any).lastAutoTable?.finalY || y + 20) + 6;
  } else {
    let lastUnitId: string | undefined;
    let lastOrigin: string | undefined;

    for (let sIdx = 0; sIdx < report.sections.length; sIdx++) {
      const sec = report.sections[sIdx];
      const currentUnitId = sec.unitId || 'matriz';
      const unitChanged = sIdx > 0 && currentUnitId !== lastUnitId;
      const originChanged = sIdx === 0 || unitChanged || sec.account.origin !== lastOrigin;

      if ((filters.pageBreakByUnitOrCostCenter && unitChanged) || y > pageHeight - 48) {
        doc.addPage();
        y = drawStandardReportHeader(doc, institution, titleStr, periodStr, margin, logoData);
      }

      if (filters.groupByUnit && (sIdx === 0 || unitChanged)) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        doc.setTextColor(15, 23, 42);
        doc.text(`Unidade / Polo: ${(sec.unitName || 'Matriz').toUpperCase()}`, margin, y + 2);
        y += 6;
      }

      if (originChanged) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(...navyRule);
        doc.text(
          sec.account.origin === 'CAX'
            ? 'Demonstrativo e Movimentos — Caixa'
            : 'Demonstrativo e Movimentos — Banco (Contas Bancárias)',
          margin,
          y + 2
        );
        y += 5;
      }

      lastUnitId = currentUnitId;
      lastOrigin = sec.account.origin;

      // Cabeçalho da conta + Saldo Anterior alinhado à direita (sem caixa cinza pesada)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      const bankMeta =
        sec.account.origin === 'BNC' && sec.account.agency && sec.account.account_number
          ? `${sec.account.agency}/${sec.account.account_number} - ${sec.account.name}`
          : sec.account.name;
      const secTitle = sec.isConsolidated
        ? sec.account.name
        : `Conta: ${sec.account.code} - ${bankMeta}`;
      doc.text(secTitle, margin, y + 2);

      doc.setFontSize(8.3);
      doc.text(`Saldo Anterior:`, pageWidth - margin - 26, y + 2, { align: 'right' });
      doc.text(formatLedgerNumber(sec.previousBalance), pageWidth - margin, y + 2, { align: 'right' });
      y += 4;

      const bodyRows: any[] = [];
      const rowMeta: Array<'tx' | 'subtotal' | 'balance' | 'empty'> = [];

      for (const day of sec.dayGroups) {
        for (const r of day.rows) {
          const descParts = [
            r.accountLabel ? `[${r.accountLabel}]` : '',
            r.description,
            r.costCenterLabel ? `[${r.costCenterLabel}]` : ''
          ].filter(Boolean);

          bodyRows.push([
            r.dateFormatted,
            r.reducedCode,
            r.docNumber || '',
            descParts.join(' '),
            r.entryAmount > 0 ? formatLedgerNumber(r.entryAmount) : '',
            r.exitAmount > 0 ? formatLedgerNumber(r.exitAmount) : ''
          ]);
          rowMeta.push('tx');
        }

        // Linha 1: Subtotal do dia (Entradas e Saídas em negrito, inclusive 0,00)
        bodyRows.push([
          '',
          '',
          '',
          {
            content: 'Subtotal:',
            styles: { fontStyle: 'bold', halign: 'right', textColor: [15, 23, 42] }
          },
          {
            content: formatLedgerNumber(day.subtotalEntries),
            styles: { fontStyle: 'bold', halign: 'right', textColor: [15, 23, 42] }
          },
          {
            content: formatLedgerNumber(day.subtotalExits),
            styles: { fontStyle: 'bold', halign: 'right', textColor: [15, 23, 42] }
          }
        ]);
        rowMeta.push('subtotal');

        // Linha 2: Saldo do dia (em itálico e destacado à direita, conforme modelo)
        bodyRows.push([
          {
            content: isCumulative ? 'Saldo do dia:' : 'Líquido do dia:',
            colSpan: 4,
            styles: { fontStyle: 'italic', halign: 'right', fontSize: 8.5, textColor: [15, 23, 42] }
          },
          {
            content: formatLedgerNumber(day.dayEndBalance),
            colSpan: 2,
            styles: { fontStyle: 'bolditalic', halign: 'right', fontSize: 9.2, textColor: [15, 23, 42] }
          }
        ]);
        rowMeta.push('balance');
      }

      if (bodyRows.length === 0) {
        bodyRows.push([
          '',
          '',
          '',
          'Sem movimentações registradas nesta conta no período selecionado.',
          '',
          ''
        ]);
        rowMeta.push('empty');
      }

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin, bottom: 26 },
        head: [['Data', 'Código', 'Doc.', 'Descrição', 'Entradas', 'Saídas']],
        body: bodyRows,
        theme: 'plain',
        styles: {
          fontSize: 7.2,
          cellPadding: { top: 1.35, right: 1.2, bottom: 1.35, left: 1.2 },
          textColor: [15, 23, 42],
          lineWidth: 0
        },
        headStyles: {
          fillColor: [255, 255, 255],
          textColor: [15, 23, 42],
          fontStyle: 'bolditalic',
          fontSize: 7.5,
          cellPadding: { top: 1.2, right: 1.2, bottom: 1.6, left: 1.2 }
        },
        columnStyles: {
          0: { cellWidth: 19 },
          1: { cellWidth: 13, halign: 'center' },
          2: { cellWidth: 16 },
          3: { cellWidth: 'auto' },
          4: { cellWidth: 24, halign: 'right' },
          5: { cellWidth: 24, halign: 'right' }
        },
        didDrawCell: data => {
          if (data.section === 'head') {
            // Linha superior fina e linha inferior azul marinho forte sob o cabeçalho (igual ao modelo)
            doc.setDrawColor(...navyRule);
            doc.setLineWidth(0.25);
            doc.line(data.cell.x, data.cell.y, data.cell.x + data.cell.width, data.cell.y);
            doc.setLineWidth(0.7);
            doc.line(
              data.cell.x,
              data.cell.y + data.cell.height,
              data.cell.x + data.cell.width,
              data.cell.y + data.cell.height
            );
          } else if (data.section === 'body') {
            const kind = rowMeta[data.row.index];
            if (kind === 'balance') {
              doc.setDrawColor(100, 116, 139);
              doc.setLineWidth(0.28);
              doc.line(
                data.cell.x,
                data.cell.y + data.cell.height,
                data.cell.x + data.cell.width,
                data.cell.y + data.cell.height
              );
            } else if (kind === 'tx' && filters.showSeparatorLine) {
              doc.setDrawColor(232, 236, 242);
              doc.setLineWidth(0.1);
              doc.line(
                data.cell.x,
                data.cell.y + data.cell.height,
                data.cell.x + data.cell.width,
                data.cell.y + data.cell.height
              );
            }
          }
        }
      });

      y = ((doc as any).lastAutoTable?.finalY || y + 20) + 6;
    }
  }

  // Bloco final estilo páginas 22-23 do modelo: Detalhamento de Resultados + Resumo Unidade + Resumo Geral (sem Vales/Dinheiro)
  if (showDetailed && report.accountSummaries.length > 0 && !isModel2) {
    y = ensureSpace(24 + report.accountSummaries.length * 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Detalhamento de Resultados', pageWidth / 2, y + 2, { align: 'center' });
    y += 3.5;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 26 },
      head: [['', 'Saldo Anterior', 'Entradas', 'Saídas', 'Saldo Atual']],
      body: report.accountSummaries.map(acc => [
        { content: acc.label, styles: { fontStyle: 'bold' } },
        formatLedgerNumber(acc.previousBalance),
        formatLedgerNumber(acc.totalEntries),
        formatLedgerNumber(acc.totalExits),
        formatLedgerNumber(acc.finalBalance)
      ]),
      theme: 'plain',
      styles: {
        fontSize: 7.4,
        cellPadding: { top: 1.4, right: 1.2, bottom: 1.4, left: 1.2 },
        textColor: [15, 23, 42]
      },
      headStyles: {
        fontStyle: 'bold',
        fontSize: 7.6,
        textColor: [15, 23, 42]
      },
      columnStyles: {
        0: { cellWidth: 'auto' },
        1: { cellWidth: 25, halign: 'right' },
        2: { cellWidth: 25, halign: 'right' },
        3: { cellWidth: 25, halign: 'right' },
        4: { cellWidth: 25, halign: 'right' }
      },
      didDrawCell: data => {
        if (data.section === 'body' && data.row.index === report.accountSummaries.length - 1) {
          doc.setDrawColor(15, 23, 42);
          doc.setLineWidth(0.5);
          doc.line(
            data.cell.x,
            data.cell.y + data.cell.height,
            data.cell.x + data.cell.width,
            data.cell.y + data.cell.height
          );
        }
      }
    });

    y = ((doc as any).lastAutoTable?.finalY || y + 18) + 6;
  }

  if (!isModel2) {
    for (const unitSum of report.unitSummaries) {
      y = ensureSpace(24);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(`Resumo: ${unitSum.unitName}`, pageWidth / 2, y + 2, { align: 'center' });
      y += 4;

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin, bottom: 26 },
        head: [['Saldo Anterior', 'Entradas', 'Saídas', 'Saldo Atual']],
        body: [[
          formatLedgerNumber(unitSum.previousBalance),
          formatLedgerNumber(unitSum.totalEntries),
          formatLedgerNumber(unitSum.totalExits),
          formatLedgerNumber(unitSum.finalBalance)
        ]],
        theme: 'plain',
        styles: {
          fontSize: 8.5,
          halign: 'right',
          cellPadding: { top: 1.6, right: 2, bottom: 1.6, left: 2 },
          textColor: [15, 23, 42]
        },
        headStyles: {
          fontStyle: 'bold',
          halign: 'right',
          fontSize: 8.2
        },
        didDrawCell: data => {
          if (data.section === 'head') {
            doc.setDrawColor(15, 23, 42);
            doc.setLineWidth(0.4);
            doc.line(
              data.cell.x,
              data.cell.y + data.cell.height,
              data.cell.x + data.cell.width,
              data.cell.y + data.cell.height
            );
          } else if (data.section === 'body') {
            doc.setDrawColor(15, 23, 42);
            doc.setLineWidth(0.75);
            doc.line(
              data.cell.x,
              data.cell.y + data.cell.height,
              data.cell.x + data.cell.width,
              data.cell.y + data.cell.height
            );
          }
        }
      });

      y = ((doc as any).lastAutoTable?.finalY || y + 12) + 7;
    }

    if (report.accountSummaries.length > 0 || report.sections.length > 0) {
      y = ensureSpace(24);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text('Resumo Geral', pageWidth / 2, y + 2, { align: 'center' });
      y += 4;

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin, bottom: 26 },
        head: [['Saldo Anterior', 'Entradas', 'Saídas', 'Saldo Atual']],
        body: [[
          formatLedgerNumber(report.grandPreviousBalance),
          formatLedgerNumber(report.grandTotalEntries),
          formatLedgerNumber(report.grandTotalExits),
          formatLedgerNumber(report.grandFinalBalance)
        ]],
        theme: 'plain',
        styles: {
          fontSize: 8.5,
          halign: 'right',
          cellPadding: { top: 1.6, right: 2, bottom: 1.6, left: 2 },
          textColor: [15, 23, 42]
        },
        headStyles: {
          fontStyle: 'bold',
          halign: 'right',
          fontSize: 8.2
        },
        didDrawCell: data => {
          if (data.section === 'head') {
            doc.setDrawColor(15, 23, 42);
            doc.setLineWidth(0.4);
            doc.line(
              data.cell.x,
              data.cell.y + data.cell.height,
              data.cell.x + data.cell.width,
              data.cell.y + data.cell.height
            );
          } else if (data.section === 'body') {
            doc.setDrawColor(15, 23, 42);
            doc.setLineWidth(0.75);
            doc.line(
              data.cell.x,
              data.cell.y + data.cell.height,
              data.cell.x + data.cell.width,
              data.cell.y + data.cell.height
            );
          }
        }
      });

      y = ((doc as any).lastAutoTable?.finalY || y + 12) + 8;
    }
  }

  if (filters.includeSignatures && filters.signatories.length > 0) {
    y = ensureSpace(38);
    drawSignatoriesBlock(doc, filters.signatories, margin, y + 10);
  }

  drawStandardReportFooter(doc, institution, margin);

  return doc.output('blob');
}

export async function exportPrestacaoContasPdf(
  report: PrestacaoContasReportData,
  filters: PrestacaoContasFilterOptions,
  institution: any,
  unitLabel: string
): Promise<Blob> {
  const doc = new jsPDF('p', 'mm', 'a4');
  const margin = 14;
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const logoData = await preloadReportLogoDataUrl(institution?.logo_url);
  const isModel2 = (filters.model || report.model) === 'modelo2';
  const hideBalances = Boolean(filters.hideBalancesForMural);
  const showDetailed = filters.detailedResults !== false && !hideBalances;
  const navyRule: [number, number, number] = [15, 44, 89];

  const titleStr = isModel2
    ? `PRESTAÇÃO DE CONTAS SINTÉTICO NO PERÍODO DE ${formatDateForDisplay(filters.startDate)} A ${formatDateForDisplay(filters.endDate)}`
    : `PRESTAÇÃO CONTAS AGRUPADO NO PERÍODO DE ${formatDateForDisplay(filters.startDate)} A ${formatDateForDisplay(filters.endDate)}`;
  const periodStr = `VISÃO / UNIDADE: ${unitLabel}  |  CONTA: ${report.accountLabel}${hideBalances ? '  |  MURAL' : ''}`;

  let y = drawStandardReportHeader(
    doc,
    institution,
    titleStr,
    periodStr,
    margin,
    logoData
  );

  const ensureSpace = (neededMm: number): number => {
    if (y + neededMm > pageHeight - 25) {
      doc.addPage();
      return drawStandardReportHeader(doc, institution, titleStr, periodStr, margin, logoData);
    }
    return y;
  };

  const activeSections: PrestacaoContasAccountSection[] =
    report.sections && report.sections.length > 0
      ? report.sections
      : [
          {
            account: {
              id: 'fallback',
              code: '1',
              name: report.accountLabel,
              account_category: 'caixa',
              origin: 'CAX',
              initial_balance: 0,
              active: true
            },
            unitId: 'matriz',
            unitName: unitLabel,
            isConsolidated: true,
            previousBalance: report.previousBalance,
            entradas: report.entradas,
            saidas: report.saidas,
            totalEntradas: report.totalEntradas,
            totalSaidas: report.totalSaidas,
            finalBalance: report.finalBalance
          }
        ];

  let lastUnitId: string | undefined;

  for (let sIdx = 0; sIdx < activeSections.length; sIdx++) {
    const sec = activeSections[sIdx];
    const currentUnitId = sec.unitId || 'matriz';
    const unitChanged = sIdx > 0 && currentUnitId !== lastUnitId;

    if ((filters.pageBreakByUnitOrCostCenter && unitChanged) || y > pageHeight - 52) {
      doc.addPage();
      y = drawStandardReportHeader(doc, institution, titleStr, periodStr, margin, logoData);
    }

    if (filters.groupByUnit && (sIdx === 0 || unitChanged)) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(`Unidade / Polo: ${(sec.unitName || unitLabel).toUpperCase()}`, margin, y + 2);
      y += 5.5;
    }

    lastUnitId = currentUnitId;

    // Cabeçalho da Conta + Saldo Anterior (oculto se MURAL)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(15, 23, 42);
    const bankMeta =
      sec.account.origin === 'BNC' && sec.account.agency && sec.account.account_number
        ? `${sec.account.agency}/${sec.account.account_number} - ${sec.account.name}`
        : sec.account.name;
    const secTitle = sec.isConsolidated
      ? sec.account.name
      : `Conta: ${sec.account.code} - ${bankMeta}`;
    doc.text(secTitle, margin, y + 2);

    if (!hideBalances && filters.includePreviousBalance) {
      doc.setFontSize(8.2);
      doc.text('Saldo Anterior:', pageWidth - margin - 26, y + 2, { align: 'right' });
      doc.text(formatCurrency(sec.previousBalance), pageWidth - margin, y + 2, { align: 'right' });
    }
    y += 4;

    if (!isModel2) {
      const maxLen = Math.max(sec.entradas.length, sec.saidas.length, 1);
      const rows: any[] = [];
      for (let i = 0; i < maxLen; i++) {
        const ent = sec.entradas[i];
        const sai = sec.saidas[i];
        rows.push([
          ent ? ent.reducedCode : '',
          ent ? ent.name : i === 0 && sec.entradas.length === 0 ? 'Sem entradas no período' : '',
          ent ? formatCurrency(ent.amount) : '',
          sai ? sai.reducedCode : '',
          sai ? sai.name : i === 0 && sec.saidas.length === 0 ? 'Sem saídas no período' : '',
          sai ? formatCurrency(sai.amount) : ''
        ]);
      }

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin, bottom: 26 },
        head: [
          [
            {
              content: 'ENTRADAS',
              colSpan: 3,
              styles: { halign: 'center', fontStyle: 'bold', fontSize: 8.5, textColor: [15, 23, 42] }
            },
            {
              content: 'SAÍDAS',
              colSpan: 3,
              styles: { halign: 'center', fontStyle: 'bold', fontSize: 8.5, textColor: [15, 23, 42] }
            }
          ],
          [
            { content: 'Cód.', styles: { fontStyle: 'bolditalic', halign: 'center' } },
            { content: 'Referência', styles: { fontStyle: 'bolditalic' } },
            { content: 'Valor', styles: { fontStyle: 'bolditalic', halign: 'right' } },
            { content: 'Cód.', styles: { fontStyle: 'bolditalic', halign: 'center' } },
            { content: 'Referência', styles: { fontStyle: 'bolditalic' } },
            { content: 'Valor', styles: { fontStyle: 'bolditalic', halign: 'right' } }
          ]
        ],
        body: rows,
        foot: [
          [
            '',
            { content: 'Total das Entradas:', styles: { fontStyle: 'bold' } },
            { content: formatLedgerNumber(sec.totalEntradas), styles: { halign: 'right', fontStyle: 'bold' } },
            '',
            { content: 'Total das Saídas:', styles: { fontStyle: 'bold' } },
            { content: formatLedgerNumber(sec.totalSaidas), styles: { halign: 'right', fontStyle: 'bold' } }
          ]
        ],
        theme: 'plain',
        styles: {
          fontSize: 7.2,
          cellPadding: { top: 1.3, right: 1.4, bottom: 1.3, left: 1.4 },
          textColor: [15, 23, 42],
          lineWidth: 0
        },
        headStyles: {
          fillColor: [255, 255, 255],
          textColor: [15, 23, 42]
        },
        footStyles: {
          fillColor: [255, 255, 255],
          textColor: [15, 23, 42],
          fontSize: 8
        },
        columnStyles: {
          0: { cellWidth: 11, halign: 'center' },
          1: { cellWidth: 55 },
          2: { cellWidth: 25, halign: 'right' },
          3: { cellWidth: 11, halign: 'center' },
          4: { cellWidth: 55 },
          5: { cellWidth: 25, halign: 'right' }
        },
        didDrawCell: data => {
          if (data.section === 'head' && data.row.index === 0) {
            doc.setDrawColor(...navyRule);
            doc.setLineWidth(0.55);
            doc.line(data.cell.x, data.cell.y, data.cell.x + data.cell.width, data.cell.y);
            doc.setLineWidth(0.35);
            doc.line(
              data.cell.x,
              data.cell.y + data.cell.height,
              data.cell.x + data.cell.width,
              data.cell.y + data.cell.height
            );
          } else if (data.section === 'head' && data.row.index === 1) {
            doc.setDrawColor(...navyRule);
            doc.setLineWidth(0.55);
            doc.line(
              data.cell.x,
              data.cell.y + data.cell.height,
              data.cell.x + data.cell.width,
              data.cell.y + data.cell.height
            );
          } else if (data.section === 'body' && filters.showSeparatorLine) {
            doc.setDrawColor(232, 236, 242);
            doc.setLineWidth(0.1);
            doc.line(
              data.cell.x,
              data.cell.y + data.cell.height,
              data.cell.x + data.cell.width,
              data.cell.y + data.cell.height
            );
          } else if (data.section === 'foot') {
            doc.setDrawColor(100, 116, 139);
            doc.setLineWidth(0.25);
            doc.line(data.cell.x, data.cell.y, data.cell.x + data.cell.width, data.cell.y);
            doc.setDrawColor(...navyRule);
            doc.setLineWidth(0.65);
            doc.line(
              data.cell.x,
              data.cell.y + data.cell.height,
              data.cell.x + data.cell.width,
              data.cell.y + data.cell.height
            );
          }
        }
      });

      y = ((doc as any).lastAutoTable?.finalY || y + 20) + 2;

      if (!hideBalances) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.4);
        doc.setTextColor(15, 23, 42);
        doc.text('Saldo Atual:', pageWidth - margin - 26, y + 3, { align: 'right' });
        doc.text(formatCurrency(sec.finalBalance), pageWidth - margin, y + 3, { align: 'right' });
        y += 7;
      } else {
        y += 4;
      }
    } else {
      const renderSideTable = (
        title: string,
        items: PrestacaoContasLineItem[],
        totalLabel: string,
        totalVal: number
      ) => {
        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin, bottom: 26 },
          head: [
            [
              {
                content: title,
                colSpan: 3,
                styles: { halign: 'left', fontStyle: 'bold', fontSize: 8.2, textColor: [15, 23, 42] }
              }
            ],
            [
              { content: 'Cód.', styles: { fontStyle: 'bolditalic', halign: 'center' } },
              { content: 'Referência', styles: { fontStyle: 'bolditalic' } },
              { content: 'Valor', styles: { fontStyle: 'bolditalic', halign: 'right' } }
            ]
          ],
          body:
            items.length > 0
              ? items.map(it => [it.reducedCode, it.name, formatCurrency(it.amount)])
              : [['—', 'Sem lançamentos no período.', 'R$ 0,00']],
          foot: [
            [
              '',
              { content: totalLabel, styles: { fontStyle: 'bold' } },
              { content: formatCurrency(totalVal), styles: { halign: 'right', fontStyle: 'bold' } }
            ]
          ],
          theme: 'plain',
          styles: { fontSize: 7.3, cellPadding: { top: 1.3, right: 1.4, bottom: 1.3, left: 1.4 }, textColor: [15, 23, 42] },
          headStyles: { fillColor: [255, 255, 255], textColor: [15, 23, 42] },
          footStyles: { fillColor: [255, 255, 255], textColor: [15, 23, 42] },
          columnStyles: {
            0: { cellWidth: 16, halign: 'center' },
            1: { cellWidth: 'auto' },
            2: { cellWidth: 34, halign: 'right' }
          },
          didDrawCell: data => {
            if (data.section === 'head' && data.row.index === 1) {
              doc.setDrawColor(...navyRule);
              doc.setLineWidth(0.5);
              doc.line(
                data.cell.x,
                data.cell.y + data.cell.height,
                data.cell.x + data.cell.width,
                data.cell.y + data.cell.height
              );
            } else if (data.section === 'foot') {
              doc.setDrawColor(15, 23, 42);
              doc.setLineWidth(0.5);
              doc.line(data.cell.x, data.cell.y, data.cell.x + data.cell.width, data.cell.y);
            }
          }
        });
        y = ((doc as any).lastAutoTable?.finalY || y + 16) + 3;
      };

      renderSideTable('ENTRADAS', sec.entradas, 'Total das Entradas:', sec.totalEntradas);
      renderSideTable('SAÍDAS', sec.saidas, 'Total das Saídas:', sec.totalSaidas);

      if (!hideBalances) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.4);
        doc.setTextColor(15, 23, 42);
        doc.text('Saldo Atual:', pageWidth - margin - 26, y + 2, { align: 'right' });
        doc.text(formatCurrency(sec.finalBalance), pageWidth - margin, y + 2, { align: 'right' });
        y += 7;
      }
    }
  }

  // Bloco Final: Detalhamento de Resultados + Resumo Unidade + Resumo Geral (oculto quando MURAL ativo)
  if (showDetailed && report.accountSummaries && report.accountSummaries.length > 0) {
    y = ensureSpace(24 + report.accountSummaries.length * 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Detalhamento de Resultados', pageWidth / 2, y + 2, { align: 'center' });
    y += 3.5;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 26 },
      head: [['', 'Saldo Anterior', 'Entradas', 'Saídas', 'Saldo Atual']],
      body: report.accountSummaries.map(acc => [
        { content: acc.label, styles: { fontStyle: 'bold' } },
        formatLedgerNumber(acc.previousBalance),
        formatLedgerNumber(acc.totalEntries),
        formatLedgerNumber(acc.totalExits),
        formatLedgerNumber(acc.finalBalance)
      ]),
      theme: 'plain',
      styles: {
        fontSize: 7.4,
        cellPadding: { top: 1.4, right: 1.2, bottom: 1.4, left: 1.2 },
        textColor: [15, 23, 42]
      },
      headStyles: {
        fontStyle: 'bold',
        fontSize: 7.6,
        textColor: [15, 23, 42]
      },
      columnStyles: {
        0: { cellWidth: 'auto' },
        1: { cellWidth: 25, halign: 'right' },
        2: { cellWidth: 25, halign: 'right' },
        3: { cellWidth: 25, halign: 'right' },
        4: { cellWidth: 25, halign: 'right' }
      },
      didDrawCell: data => {
        if (data.section === 'body' && data.row.index === report.accountSummaries.length - 1) {
          doc.setDrawColor(15, 23, 42);
          doc.setLineWidth(0.5);
          doc.line(
            data.cell.x,
            data.cell.y + data.cell.height,
            data.cell.x + data.cell.width,
            data.cell.y + data.cell.height
          );
        }
      }
    });

    y = ((doc as any).lastAutoTable?.finalY || y + 18) + 6;
  }

  if (!hideBalances) {
    if (report.unitSummaries && (filters.groupByUnit || report.unitSummaries.length > 1)) {
      for (const unitSum of report.unitSummaries) {
        y = ensureSpace(24);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(15, 23, 42);
        doc.text(`Resumo: ${unitSum.unitName}`, pageWidth / 2, y + 2, { align: 'center' });
        y += 4;

        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin, bottom: 26 },
          head: [['Saldo Anterior', 'Entradas', 'Saídas', 'Saldo Atual']],
          body: [[
            formatLedgerNumber(unitSum.previousBalance),
            formatLedgerNumber(unitSum.totalEntries),
            formatLedgerNumber(unitSum.totalExits),
            formatLedgerNumber(unitSum.finalBalance)
          ]],
          theme: 'plain',
          styles: {
            fontSize: 8.5,
            halign: 'right',
            cellPadding: { top: 1.6, right: 2, bottom: 1.6, left: 2 },
            textColor: [15, 23, 42]
          },
          headStyles: { fontStyle: 'bold', halign: 'right', fontSize: 8.2 },
          didDrawCell: data => {
            if (data.section === 'head') {
              doc.setDrawColor(15, 23, 42);
              doc.setLineWidth(0.4);
              doc.line(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width, data.cell.y + data.cell.height);
            } else if (data.section === 'body') {
              doc.setDrawColor(15, 23, 42);
              doc.setLineWidth(0.75);
              doc.line(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width, data.cell.y + data.cell.height);
            }
          }
        });

        y = ((doc as any).lastAutoTable?.finalY || y + 12) + 7;
      }
    }

    if (report.accountSummaries.length > 0 || activeSections.length > 0) {
      y = ensureSpace(24);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text('Resumo Geral', pageWidth / 2, y + 2, { align: 'center' });
      y += 4;

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin, bottom: 26 },
        head: [['Saldo Anterior', 'Entradas', 'Saídas', 'Saldo Atual']],
        body: [[
          formatLedgerNumber(report.grandPreviousBalance),
          formatLedgerNumber(report.grandTotalEntries),
          formatLedgerNumber(report.grandTotalExits),
          formatLedgerNumber(report.grandFinalBalance)
        ]],
        theme: 'plain',
        styles: {
          fontSize: 8.5,
          halign: 'right',
          cellPadding: { top: 1.6, right: 2, bottom: 1.6, left: 2 },
          textColor: [15, 23, 42]
        },
        headStyles: { fontStyle: 'bold', halign: 'right', fontSize: 8.2 },
        didDrawCell: data => {
          if (data.section === 'head') {
            doc.setDrawColor(15, 23, 42);
            doc.setLineWidth(0.4);
            doc.line(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width, data.cell.y + data.cell.height);
          } else if (data.section === 'body') {
            doc.setDrawColor(15, 23, 42);
            doc.setLineWidth(0.75);
            doc.line(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width, data.cell.y + data.cell.height);
          }
        }
      });

      y = ((doc as any).lastAutoTable?.finalY || y + 12) + 8;
    }
  }

  if (filters.includeSignatures && filters.signatories.length > 0) {
    y = ensureSpace(38);
    drawSignatoriesBlock(doc, filters.signatories, margin, y + 10);
  }

  drawStandardReportFooter(doc, institution, margin);

  return doc.output('blob');
}

function drawSignatoriesBlock(doc: jsPDF, signatories: { role: string; name: string }[], margin: number, startY: number) {
  const pageWidth = doc.internal.pageSize.width;
  const usableW = pageWidth - margin * 2;
  const cols = Math.min(3, Math.max(1, signatories.length));
  const slotW = usableW / cols;

  signatories.forEach((sig, idx) => {
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    const cx = margin + col * slotW + slotW / 2;
    const lineY = startY + row * 24 + 8;

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.45);
    doc.line(cx - (slotW * 0.36), lineY, cx + (slotW * 0.36), lineY);

    const trimmedName = String(sig.name || '').trim();
    const roleLabel = String(sig.role || 'Assinatura').trim();

    if (trimmedName) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(trimmedName.toUpperCase(), cx, lineY + 4.5, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(51, 65, 85);
      doc.text(roleLabel.toUpperCase(), cx, lineY + 8.5, { align: 'center' });
    } else {
      // Campo genérico: apenas linha limpa + identificação do cargo abaixo
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(15, 23, 42);
      doc.text(roleLabel.toUpperCase(), cx, lineY + 5, { align: 'center' });
    }
  });
}

export const TREASURY_TABLES = [
  'chart_of_accounts',
  'financial_accounts',
  'standard_entries',
  'financial_transactions',
  'accounts_payable'
] as const;

export async function checkTreasuryTablesReady(
  tables: readonly string[] = TREASURY_TABLES
): Promise<{ ready: boolean; missingTables: string[] }> {
  if (!isSupabaseConfigured) {
    return { ready: false, missingTables: [...tables] };
  }
  const missingTables: string[] = [];
  await Promise.all(
    tables.map(async tableName => {
      try {
        const { error } = await supabase.from(tableName).select('id').limit(1);
        if (error && isMissingTableError(error)) {
          missingTables.push(tableName);
        }
      } catch (err) {
        if (isMissingTableError(err)) {
          missingTables.push(tableName);
        }
      }
    })
  );
  return {
    ready: missingTables.length === 0,
    missingTables: tables.filter(t => missingTables.includes(t))
  };
}

export const CASH_ACCOUNT_CATEGORIES: FinancialAccountCategory[] = ['caixa', 'fundo_fixo'];

export const BANK_ACCOUNT_CATEGORIES: FinancialAccountCategory[] = [
  'banco_cc',
  'poupanca',
  'aplicacao',
  'capitalizacao',
  'pix_cartao'
];

export function getCategoriesForOrigin(origin: TreasuryOrigin): FinancialAccountCategory[] {
  return origin === 'CAX' ? CASH_ACCOUNT_CATEGORIES : BANK_ACCOUNT_CATEGORIES;
}

export function isCategoryCompatibleWithOrigin(
  category: FinancialAccountCategory | string | undefined,
  origin: TreasuryOrigin
): boolean {
  if (!category) return false;
  return getCategoriesForOrigin(origin).includes(category as FinancialAccountCategory);
}

export function suggestNextFinancialAccountCode(
  origin: TreasuryOrigin,
  unitId: string,
  existingAccounts: FinancialAccount[],
  unitsList?: Unit[]
): string {
  const specs = getCanonicalUnitAccountSpecs(unitId, unitsList);
  const usedInUnit = new Set(
    existingAccounts
      .filter(a => (a.unit_id || 'matriz') === unitId)
      .map(a => String(a.code || '').trim())
  );

  if (origin === 'CAX') {
    if (!usedInUnit.has(specs.cashCode)) return specs.cashCode;
    let candidate = specs.isMain ? 3 : 4;
    while (usedInUnit.has(String(candidate)) || candidate === 10 || candidate === 20 || candidate === 1 || candidate === 2) {
      candidate++;
    }
    return String(candidate);
  }

  if (!usedInUnit.has(specs.bankCode)) return specs.bankCode;
  let candidate = specs.isMain ? 11 : 21;
  while (usedInUnit.has(String(candidate)) || candidate === 1 || candidate === 2 || candidate === 10 || candidate === 20) {
    candidate++;
  }
  return String(candidate);
}

export function normalizeFinancialAccountPayload(
  input: Omit<FinancialAccount, 'id'> & { id?: string }
): FinancialAccount {
  const origin: TreasuryOrigin = input.origin === 'BNC' ? 'BNC' : 'CAX';
  const fallbackCategory: FinancialAccountCategory = origin === 'CAX' ? 'caixa' : 'banco_cc';
  const accountCategory: FinancialAccountCategory = isCategoryCompatibleWithOrigin(
    input.account_category,
    origin
  )
    ? input.account_category
    : fallbackCategory;

  return {
    ...input,
    id: input.id || crypto.randomUUID(),
    code: String(input.code || '').trim(),
    name: String(input.name || '').trim(),
    origin,
    account_category: accountCategory,
    bank_name: origin === 'BNC' ? String(input.bank_name || '').trim() || undefined : undefined,
    agency: origin === 'BNC' ? String(input.agency || '').trim() || undefined : undefined,
    account_number: origin === 'BNC' ? String(input.account_number || '').trim() || undefined : undefined,
    is_default_cash: origin === 'CAX' ? Boolean(input.is_default_cash) : false,
    is_default_bank: origin === 'BNC' ? Boolean(input.is_default_bank) : false
  };
}

export function findNonStandardFinancialAccounts(
  accounts: FinancialAccount[],
  unitsList?: Unit[]
): FinancialAccount[] {
  if (!Array.isArray(accounts) || accounts.length === 0) return [];
  const seenKeys = new Set<string>();
  const nonStandard: FinancialAccount[] = [];

  for (const acc of accounts) {
    const unitId = acc.unit_id || 'matriz';
    const specs = getCanonicalUnitAccountSpecs(unitId, unitsList);
    const code = String(acc.code || '').trim();
    const compatibleCategory = isCategoryCompatibleWithOrigin(acc.account_category, acc.origin);
    const isWrongUnitCanonical = specs.isMain
      ? code === '2' || code === '20'
      : code === '1' || code === '10';
    const isCrossOriginCanonical =
      (acc.origin === 'CAX' && (code === '10' || code === '20')) ||
      (acc.origin === 'BNC' && (code === '1' || code === '2'));
    const key = `${unitId}:${code}`;

    if (!compatibleCategory || isWrongUnitCanonical || isCrossOriginCanonical || seenKeys.has(key)) {
      nonStandard.push(acc);
    } else {
      seenKeys.add(key);
    }
  }

  return nonStandard;
}

export const treasuryService = {
  async seedDiocesanChartOfAccounts(
    unitId: string = 'all',
    userId?: string
  ): Promise<{ inserted: number; updated: number; total: number }> {
    const schemaCheck = await checkTreasuryTablesReady(['chart_of_accounts']);
    if (!schemaCheck.ready) {
      throw new Error(formatMissingTableMessage('chart_of_accounts'));
    }

    const existing = (await fetchAll('chart_of_accounts')) as ChartOfAccount[];
    const existingCodes = new Set(existing.map(c => String(c.code).trim()));
    const seedByCode = new Map(DIOCESAN_CHART_OF_ACCOUNTS_SEED.map(item => [item.code, item]));

    const now = new Date().toISOString();
    const toInsert = DIOCESAN_CHART_OF_ACCOUNTS_SEED
      .filter(item => !existingCodes.has(item.code))
      .map(item => ({
        id: `coa-${item.code.replace(/\./g, '-')}`,
        code: item.code,
        reduced_code: item.reduced_code ?? null,
        name: item.name,
        level: item.level,
        account_type: item.account_type,
        nature: item.nature,
        dre_group: item.dre_group,
        parent_code: getSeedParentCode(item.code),
        is_school_default: Boolean(item.is_school_default),
        active: true,
        unit_id: unitId || 'all',
        user_id: userId || '',
        created_at: now,
        updated_at: now
      }));

    const toUpdate = existing
      .map(acc => {
        const currentName = String(acc.name || '').trim();
        const mappedName = LEGACY_CHART_ACCOUNT_RENAMES[currentName];
        const seedItem = seedByCode.get(String(acc.code || '').trim());
        const nextName =
          mappedName ||
          (seedItem && acc.id === `coa-${seedItem.code.replace(/\./g, '-')}` && currentName === 'Transferencia entre Bancos / Comunidade / Paroquia'
            ? seedItem.name
            : undefined);
        const nextSchoolFlag = seedItem ? Boolean(seedItem.is_school_default) : Boolean(acc.is_school_default);

        if ((nextName && nextName !== acc.name) || (seedItem && nextSchoolFlag !== Boolean(acc.is_school_default))) {
          return {
            ...acc,
            name: nextName || acc.name,
            is_school_default: nextSchoolFlag,
            updated_at: now
          };
        }
        return null;
      })
      .filter(Boolean) as ChartOfAccount[];

    if (toInsert.length > 0) {
      await saveBatch('chart_of_accounts', toInsert);
    }
    if (toUpdate.length > 0) {
      await saveBatch('chart_of_accounts', toUpdate);
    }

    return {
      inserted: toInsert.length,
      updated: toUpdate.length,
      total: DIOCESAN_CHART_OF_ACCOUNTS_SEED.length
    };
  },

  async syncSchoolDescriptionsOnLoad(params: {
    chartAccounts: ChartOfAccount[];
    standardEntries: StandardEntry[];
    userId?: string;
  }): Promise<{
    chartAccounts: ChartOfAccount[];
    standardEntries: StandardEntry[];
    updatedCount: number;
  }> {
    const now = new Date().toISOString();
    const coaUpdates: ChartOfAccount[] = [];
    const nextChartAccounts = params.chartAccounts.map(acc => {
      const trimmed = String(acc.name || '').trim();
      const targetName = LEGACY_CHART_ACCOUNT_RENAMES[trimmed];
      if (targetName && targetName !== acc.name) {
        const updated = { ...acc, name: targetName, updated_at: now };
        coaUpdates.push(updated);
        return updated;
      }
      return acc;
    });

    const stdUpdates: StandardEntry[] = [];
    const nextStandardEntries = params.standardEntries.map(entry => {
      const code = String(entry.code || '').trim();
      const mapping = LEGACY_STANDARD_ENTRY_RENAMES[code];
      if (!mapping) return entry;
      const isLegacyName =
        entry.name === 'RECEBIMENTO DE CONTRIBUIÇÕES DE CURSOS E ENCONTROS' ||
        entry.name === 'PAGAMENTO DE DOCENTES / TERCEIROS' ||
        entry.name === 'TRANSFERÊNCIA ENTRE CAIXA E BANCO';
      const isLegacyTemplate =
        entry.history_template === 'RECEBIMENTO DE CONTRIBUIÇÃO CURSO/MENSALIDADE - {DOCUMENTO}' ||
        entry.history_template === 'RECEBIMENTO DE DOAÇÃO / OFERTA - {DOCUMENTO}' ||
        entry.history_template === 'PGTO AJUDA DE CUSTO / SERVIÇOS DE TERCEIROS - {DOCUMENTO}' ||
        entry.history_template === 'TRANSF. ENTRE CONTAS CAIXA/BCO - {DOCUMENTO}';

      if (isLegacyName || isLegacyTemplate) {
        const updated: StandardEntry = {
          ...entry,
          name: isLegacyName ? mapping.name : entry.name,
          history_template: isLegacyTemplate ? mapping.history_template : entry.history_template,
          updated_at: now
        };
        stdUpdates.push(updated);
        return updated;
      }
      return entry;
    });

    const entryCodes = new Set(nextStandardEntries.map(e => String(e.code || '').trim()));
    const seed359 = DEFAULT_STANDARD_ENTRIES_SEED.find(e => e.code === '359');
    if (seed359 && !entryCodes.has('359') && params.standardEntries.length > 0) {
      const new359: StandardEntry = {
        id: 'std-359',
        ...seed359,
        unit_id: 'all',
        user_id: params.userId || '',
        created_at: now,
        updated_at: now
      };
      nextStandardEntries.push(new359);
      stdUpdates.push(new359);
    }

    if (coaUpdates.length > 0) {
      await saveBatch('chart_of_accounts', coaUpdates).catch(() => {});
    }
    if (stdUpdates.length > 0) {
      await saveBatch('standard_entries', stdUpdates).catch(() => {});
    }

    return {
      chartAccounts: nextChartAccounts,
      standardEntries: nextStandardEntries,
      updatedCount: coaUpdates.length + stdUpdates.length
    };
  },

  async reconcileAndCleanFinancialAccounts(params?: {
    scopeUnitId?: string;
    unitsList?: Unit[];
    userId?: string;
  }): Promise<{
    accountsEnsured: number;
    accountsRemoved: number;
    transactionsRelinked: number;
    payablesRelinked: number;
  }> {
    const schemaCheck = await checkTreasuryTablesReady([
      'financial_accounts',
      'financial_transactions',
      'accounts_payable'
    ]);
    if (schemaCheck.missingTables.includes('financial_accounts')) {
      throw new Error(formatMissingTableMessage('financial_accounts'));
    }

    const missingSet = new Set(schemaCheck.missingTables);
    const [existingAccs, existingTxs, existingPayables, fetchedUnits] = await Promise.all([
      fetchAll('financial_accounts') as Promise<FinancialAccount[]>,
      missingSet.has('financial_transactions')
        ? Promise.resolve([] as FinancialTransaction[])
        : (fetchAll('financial_transactions') as Promise<FinancialTransaction[]>),
      missingSet.has('accounts_payable')
        ? Promise.resolve([] as AccountPayableReceivable[])
        : (fetchAll('accounts_payable') as Promise<AccountPayableReceivable[]>),
      params?.unitsList && params.unitsList.length > 0
        ? Promise.resolve(params.unitsList)
        : (fetchAll('units').catch(() => []) as Promise<Unit[]>)
    ]);

    const unitsList = params?.unitsList && params.unitsList.length > 0 ? params.unitsList : fetchedUnits;
    const scopeUnitId = params?.scopeUnitId;

    const targetUnitIds = new Set<string>();
    if (scopeUnitId && scopeUnitId !== 'all') {
      targetUnitIds.add(scopeUnitId);
    } else {
      targetUnitIds.add('matriz');
      (unitsList || []).forEach(u => {
        if (u?.id && u.id !== 'all') targetUnitIds.add(u.id);
      });
      (existingAccs || []).forEach(a => {
        targetUnitIds.add(a.unit_id || 'matriz');
      });
    }

    const now = new Date().toISOString();
    const yearStart = `${new Date().getFullYear()}-01-01`;
    const accountsToUpsert: FinancialAccount[] = [];
    const removedIds: string[] = [];
    const relinkByOldAccountId = new Map<string, FinancialAccount>();
    const canonicalById = new Map<string, FinancialAccount>();

    let accountsEnsured = 0;

    for (const uId of targetUnitIds) {
      const specs = getCanonicalUnitAccountSpecs(uId, unitsList);
      const defaults = getDefaultFinancialAccountsForUnit(uId, unitsList);
      const defaultCash = defaults[0];
      const defaultBank = defaults[1];

      const unitAccs = (existingAccs || []).filter(a => (a.unit_id || 'matriz') === uId);

      const canonicalCashId = `facc-${uId}-${specs.cashCode}`;
      const existingCash =
        unitAccs.find(
          a => a.id === canonicalCashId && (a.origin === 'CAX' || a.account_category === 'caixa')
        ) ||
        unitAccs.find(a => String(a.code).trim() === specs.cashCode && a.origin === 'CAX') ||
        unitAccs.find(a => a.origin === 'CAX' || a.account_category === 'caixa');

      const canonicalCash: FinancialAccount = {
        id: canonicalCashId,
        code: specs.cashCode,
        name: specs.cashName,
        account_category: 'caixa',
        origin: 'CAX',
        chart_account_reduced_code: defaultCash.chart_account_reduced_code,
        bank_name: existingCash?.bank_name || '',
        agency: existingCash?.agency || '',
        account_number: existingCash?.account_number || '',
        initial_balance: Number(existingCash?.initial_balance || 0),
        initial_date: existingCash?.initial_date || yearStart,
        active: true,
        is_default_cash: true,
        is_default_bank: false,
        unit_id: uId,
        user_id: existingCash?.user_id || params?.userId || '',
        created_at: existingCash?.created_at || now,
        updated_at: now
      };

      const canonicalBankId = `facc-${uId}-${specs.bankCode}`;
      const existingBank =
        unitAccs.find(
          a => a.id === canonicalBankId && (a.origin === 'BNC' || a.account_category === 'banco_cc')
        ) ||
        unitAccs.find(a => String(a.code).trim() === specs.bankCode && a.origin === 'BNC') ||
        unitAccs.find(a => a.account_category === 'banco_cc' && a.is_default_bank) ||
        unitAccs.find(a => a.account_category === 'banco_cc');

      const canonicalBank: FinancialAccount = {
        id: canonicalBankId,
        code: specs.bankCode,
        name: specs.bankName,
        account_category: 'banco_cc',
        origin: 'BNC',
        chart_account_reduced_code: defaultBank.chart_account_reduced_code,
        bank_name: existingBank?.bank_name || defaultBank.bank_name,
        agency: existingBank?.agency || '',
        account_number: existingBank?.account_number || '',
        initial_balance: Number(existingBank?.initial_balance || 0),
        initial_date: existingBank?.initial_date || yearStart,
        active: true,
        is_default_cash: false,
        is_default_bank: true,
        unit_id: uId,
        user_id: existingBank?.user_id || params?.userId || '',
        created_at: existingBank?.created_at || now,
        updated_at: now
      };

      accountsToUpsert.push(canonicalCash, canonicalBank);
      canonicalById.set(canonicalCash.id, canonicalCash);
      canonicalById.set(canonicalBank.id, canonicalBank);
      if (!unitAccs.some(a => a.id === canonicalCash.id)) accountsEnsured++;
      if (!unitAccs.some(a => a.id === canonicalBank.id)) accountsEnsured++;

      for (const acc of unitAccs) {
        if (acc.id === canonicalCash.id || acc.id === canonicalBank.id) continue;
        removedIds.push(acc.id);
        const targetCanonical =
          acc.origin === 'CAX' || acc.account_category === 'caixa' ? canonicalCash : canonicalBank;
        relinkByOldAccountId.set(acc.id, targetCanonical);
      }
    }

    if (accountsToUpsert.length > 0) {
      await saveBatch('financial_accounts', accountsToUpsert);
    }

    const txsToUpdate: FinancialTransaction[] = [];
    for (const tx of existingTxs || []) {
      const relinkTarget = relinkByOldAccountId.get(tx.financial_account_id);
      const canonicalExisting = canonicalById.get(tx.financial_account_id);
      const target = relinkTarget || canonicalExisting;
      if (target) {
        const needsUpdate =
          tx.financial_account_id !== target.id ||
          tx.financial_account_name !== target.name ||
          tx.origin !== target.origin;
        if (needsUpdate) {
          txsToUpdate.push({
            ...tx,
            financial_account_id: target.id,
            financial_account_name: target.name,
            origin: target.origin,
            updated_at: now
          });
        }
      }
    }

    if (txsToUpdate.length > 0) {
      await saveBatch('financial_transactions', txsToUpdate);
    }

    const payablesToUpdate: AccountPayableReceivable[] = [];
    for (const payable of existingPayables || []) {
      if (!payable.financial_account_id) continue;
      const target = relinkByOldAccountId.get(payable.financial_account_id);
      if (target && payable.financial_account_id !== target.id) {
        payablesToUpdate.push({
          ...payable,
          financial_account_id: target.id,
          updated_at: now
        });
      }
    }

    if (payablesToUpdate.length > 0) {
      await saveBatch('accounts_payable', payablesToUpdate);
    }

    if (removedIds.length > 0) {
      await deleteBatch('financial_accounts', removedIds);
    }

    return {
      accountsEnsured,
      accountsRemoved: removedIds.length,
      transactionsRelinked: txsToUpdate.length,
      payablesRelinked: payablesToUpdate.length
    };
  },

  async seedDefaultTreasurySetup(
    unitId: string = 'matriz',
    userId?: string,
    unitsList?: Unit[]
  ): Promise<{
    accountsInserted: number;
    entriesInserted: number;
    accountsRemoved: number;
    transactionsRelinked: number;
    payablesRelinked: number;
  }> {
    const schemaCheck = await checkTreasuryTablesReady(['financial_accounts', 'standard_entries']);
    if (!schemaCheck.ready) {
      throw new Error(formatMissingTableMessage(schemaCheck.missingTables[0] || 'financial_accounts'));
    }

    const effectiveUnit = unitId || 'matriz';
    const reconcileRes = await this.reconcileAndCleanFinancialAccounts({
      scopeUnitId: effectiveUnit,
      unitsList,
      userId
    });

    const existingEntries = (await fetchAll('standard_entries')) as StandardEntry[];
    const now = new Date().toISOString();
    const entryCodes = new Set(existingEntries.map(e => String(e.code).trim()));
    const entriesToInsert = DEFAULT_STANDARD_ENTRIES_SEED
      .filter(e => !entryCodes.has(e.code))
      .map(e => ({
        id: `std-${e.code}`,
        ...e,
        unit_id: 'all',
        user_id: userId || '',
        created_at: now,
        updated_at: now
      }));

    const entriesToUpdate = existingEntries
      .map(entry => {
        const mapping = LEGACY_STANDARD_ENTRY_RENAMES[String(entry.code || '').trim()];
        if (!mapping) return null;
        if (entry.name !== mapping.name || entry.history_template !== mapping.history_template) {
          return {
            ...entry,
            name: mapping.name,
            history_template: mapping.history_template,
            updated_at: now
          };
        }
        return null;
      })
      .filter(Boolean) as StandardEntry[];

    if (entriesToInsert.length > 0) {
      await saveBatch('standard_entries', entriesToInsert);
    }
    if (entriesToUpdate.length > 0) {
      await saveBatch('standard_entries', entriesToUpdate);
    }

    return {
      accountsInserted: reconcileRes.accountsEnsured,
      entriesInserted: entriesToInsert.length + entriesToUpdate.length,
      accountsRemoved: reconcileRes.accountsRemoved,
      transactionsRelinked: reconcileRes.transactionsRelinked,
      payablesRelinked: reconcileRes.payablesRelinked
    };
  },

  async generateNextLaunchNumber(unitId: string): Promise<string> {
    const all = (await fetchAll('financial_transactions')) as FinancialTransaction[];
    const scoped = all.filter(t => (t.unit_id || 'matriz') === (unitId || 'matriz'));
    let maxNum = 0;
    for (const tx of scoped) {
      const n = parseInt(String(tx.launch_number || '').replace(/\D/g, ''), 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
    return String(maxNum + 1).padStart(6, '0');
  },

  async createInternalTransfer(params: {
    fromAccount: FinancialAccount;
    toAccount: FinancialAccount;
    amount: number;
    date: string;
    chartReducedCode?: number;
    docType?: string;
    documentNumber?: string;
    complementaryHistory?: string;
    unitId: string;
    userId?: string;
  }): Promise<{ outId: string; inId: string; transferPairId: string }> {
    const {
      fromAccount,
      toAccount,
      amount,
      date,
      docType,
      documentNumber,
      complementaryHistory,
      unitId,
      userId
    } = params;

    if (fromAccount.id === toAccount.id) {
      throw new Error('Selecione contas distintas para origem e destino da transferência.');
    }

    const rounded = roundMoney(amount);
    if (rounded <= 0) {
      throw new Error('O valor da transferência deve ser maior que zero.');
    }

    const reducedCode =
      params.chartReducedCode ||
      (fromAccount.origin === 'CAX' || toAccount.origin === 'CAX' ? 808 : 809);
    const chartName =
      reducedCode === 808
        ? 'Transferência entre Caixa e Banco / Unidades'
        : reducedCode === 836
          ? 'Transitória para PIX'
          : 'Transferência entre Bancos / Unidades';

    const transferPairId = crypto.randomUUID();
    const now = new Date().toISOString();
    const baseNum = parseInt(await this.generateNextLaunchNumber(unitId), 10);

    const outTx: FinancialTransaction = {
      id: crypto.randomUUID(),
      launch_number: String(baseNum).padStart(6, '0'),
      origin: fromAccount.origin,
      financial_account_id: fromAccount.id,
      financial_account_name: fromAccount.name,
      transaction_date: normalizeDateKey(date),
      direction: 'saida',
      total_amount: rounded,
      doc_type: docType || undefined,
      document_number: documentNumber || '',
      chart_reduced_code: reducedCode,
      chart_account_name: chartName,
      counterpart_bank: `${toAccount.code} - ${toAccount.name}`,
      history_template: clampHistoryText(`TRANSF. P/ ${toAccount.name}`, MAX_HISTORY_TEMPLATE_LENGTH),
      complementary_history: clampHistoryText(
        complementaryHistory || `Transferência de ${fromAccount.name} para ${toAccount.name}`,
        MAX_COMPLEMENTARY_HISTORY_LENGTH
      ),
      is_multipartida: false,
      entries: [],
      attachments: [],
      transfer_pair_id: transferPairId,
      source_type: 'transfer',
      source_id: transferPairId,
      status: 'confirmado',
      unit_id: fromAccount.unit_id || unitId || 'matriz',
      user_id: userId || '',
      created_at: now,
      updated_at: now
    };

    const inTx: FinancialTransaction = {
      id: crypto.randomUUID(),
      launch_number: String(baseNum + 1).padStart(6, '0'),
      origin: toAccount.origin,
      financial_account_id: toAccount.id,
      financial_account_name: toAccount.name,
      transaction_date: normalizeDateKey(date),
      direction: 'entrada',
      total_amount: rounded,
      doc_type: docType || undefined,
      document_number: documentNumber || '',
      chart_reduced_code: reducedCode,
      chart_account_name: chartName,
      counterpart_bank: `${fromAccount.code} - ${fromAccount.name}`,
      history_template: clampHistoryText(`TRANSF. DE ${fromAccount.name}`, MAX_HISTORY_TEMPLATE_LENGTH),
      complementary_history: clampHistoryText(
        complementaryHistory || `Recebimento de transferência de ${fromAccount.name}`,
        MAX_COMPLEMENTARY_HISTORY_LENGTH
      ),
      is_multipartida: false,
      entries: [],
      attachments: [],
      transfer_pair_id: transferPairId,
      source_type: 'transfer',
      source_id: transferPairId,
      status: 'confirmado',
      unit_id: toAccount.unit_id || unitId || 'matriz',
      user_id: userId || '',
      created_at: now,
      updated_at: now
    };

    await saveBatch('financial_transactions', [outTx, inTx]);
    return { outId: outTx.id, inId: inTx.id, transferPairId };
  },

  async deleteTransactionWithPair(tx: FinancialTransaction): Promise<void> {
    if (tx.transfer_pair_id) {
      const all = (await fetchAll('financial_transactions')) as FinancialTransaction[];
      const pair = all.filter(t => t.transfer_pair_id === tx.transfer_pair_id);
      for (const item of pair) {
        await deleteData('financial_transactions', item.id);
      }
      return;
    }
    await deleteData('financial_transactions', tx.id);
  },

  /**
   * Fase 3: Espelhamento automático de Contribuição / Mensalidade / PIX do aluno para o Caixa/Banco
   * Opera de forma segura e não-bloqueante para preservar o fluxo principal caso as novas tabelas ainda não tenham sido criadas.
   */
  async postContributionToTreasury(params: {
    contribution: {
      id: string;
      student_id: string;
      amount: number;
      reference_month: number;
      reference_year: number;
      payment_date: string;
      payment_method?: string;
      is_waived?: boolean;
      pix_id?: string | null;
      observations?: string;
      unit_id?: string;
    };
    studentName?: string;
    registrationNumber?: string;
    unitId?: string;
    userId?: string;
  }): Promise<string | null> {
    try {
      const { contribution, studentName, registrationNumber, unitId, userId } = params;
      if (!contribution || contribution.is_waived || contribution.payment_method === 'Abono') {
        return null;
      }
      const amt = roundMoney(Number(contribution.amount || 0));
      if (amt <= 0) return null;

      const schemaStatus = await checkTreasuryTablesReady(['financial_accounts', 'financial_transactions']);
      if (!schemaStatus.ready) return null;

      const targetUnit = unitId || contribution.unit_id || 'matriz';
      const existingTxs = (await fetchAll('financial_transactions')) as FinancialTransaction[];
      const alreadyPosted = existingTxs.find(
        t => (t.source_type === 'contribution' || t.source_type === 'pix') && t.source_id === contribution.id
      );
      if (alreadyPosted) return alreadyPosted.id;

      let accounts = (await fetchAll('financial_accounts')) as FinancialAccount[];
      let unitAccounts = accounts.filter(a => a.active !== false && (a.unit_id || 'matriz') === targetUnit);

      if (unitAccounts.length === 0) {
        await this.seedDefaultTreasurySetup(targetUnit, userId);
        accounts = (await fetchAll('financial_accounts')) as FinancialAccount[];
        unitAccounts = accounts.filter(a => a.active !== false && (a.unit_id || 'matriz') === targetUnit);
      }

      if (unitAccounts.length === 0) return null;

      const method = (contribution.payment_method || 'Dinheiro').toLowerCase();
      const isCash = method.includes('dinheiro') && !contribution.pix_id;
      const isPix = method.includes('pix') || Boolean(contribution.pix_id);
      const specs = getCanonicalUnitAccountSpecs(targetUnit);

      let chosenAccount: FinancialAccount | undefined;
      if (isCash) {
        chosenAccount =
          unitAccounts.find(a => String(a.code).trim() === specs.cashCode && a.origin === 'CAX') ||
          unitAccounts.find(a => a.is_default_cash) ||
          unitAccounts.find(a => a.account_category === 'caixa') ||
          unitAccounts[0];
      } else {
        chosenAccount =
          unitAccounts.find(a => String(a.code).trim() === specs.bankCode && a.origin === 'BNC') ||
          unitAccounts.find(a => a.is_default_bank) ||
          unitAccounts.find(a => a.account_category === 'banco_cc') ||
          unitAccounts.find(a => a.origin === 'BNC') ||
          unitAccounts[0];
      }

      if (!chosenAccount) return null;

      const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
      const refLabel =
        contribution.reference_month === 0
          ? `Matrícula/${contribution.reference_year}`
          : `${monthNames[contribution.reference_month - 1] || contribution.reference_month}/${contribution.reference_year}`;

      const now = new Date().toISOString();
      const txId = crypto.randomUUID();
      const nextLaunch = await this.generateNextLaunchNumber(targetUnit);

      const txPayload: FinancialTransaction = {
        id: txId,
        launch_number: nextLaunch,
        origin: chosenAccount.origin,
        financial_account_id: chosenAccount.id,
        financial_account_name: chosenAccount.name,
        transaction_date: normalizeDateKey(contribution.payment_date) || formatLocalYYYYMMDD(new Date()),
        direction: 'entrada',
        total_amount: amt,
        doc_type: isPix ? 'PIX' : isCash ? 'REC' : 'CARTAO',
        document_number: contribution.pix_id ? String(contribution.pix_id).slice(0, 18) : '',
        chart_reduced_code: 357,
        chart_account_name: 'Contribuição Cursos e encontros',
        history_template: 'RECEBIMENTO DE CONTRIBUIÇÃO CURSO/MENSALIDADE',
        complementary_history: `${studentName || 'Aluno'}${registrationNumber ? ` (RA ${registrationNumber})` : ''} — Ref: ${refLabel} (${contribution.payment_method || 'Dinheiro'})`,
        is_multipartida: false,
        entries: [],
        attachments: [],
        source_type: contribution.pix_id ? 'pix' : 'contribution',
        source_id: contribution.id,
        status: 'confirmado',
        unit_id: targetUnit,
        user_id: userId || '',
        created_at: now,
        updated_at: now
      };

      await saveData('financial_transactions', txId, txPayload);
      return txId;
    } catch (err) {
      console.warn('[treasuryService.postContributionToTreasury] Aviso ao espelhar lançamento:', err);
      return null;
    }
  },

  /**
   * Fase 3: Espelhamento automático de Recibo emitido (Saída de Caixa/Despesa)
   */
  async postReceiptToTreasury(params: {
    receipt: {
      id: string;
      receipt_number: string;
      amount: number;
      payee_name: string;
      description: string;
      payment_date: string;
      unit_id?: string;
    };
    unitId?: string;
    userId?: string;
  }): Promise<string | null> {
    try {
      const { receipt, unitId, userId } = params;
      const amt = roundMoney(Number(receipt.amount || 0));
      if (!receipt || amt <= 0) return null;

      const schemaStatus = await checkTreasuryTablesReady(['financial_accounts', 'financial_transactions']);
      if (!schemaStatus.ready) return null;

      const targetUnit = unitId || receipt.unit_id || 'matriz';
      const existingTxs = (await fetchAll('financial_transactions')) as FinancialTransaction[];
      const alreadyPosted = existingTxs.find(
        t => t.source_type === 'receipt' && t.source_id === receipt.id
      );
      if (alreadyPosted) return alreadyPosted.id;

      let accounts = (await fetchAll('financial_accounts')) as FinancialAccount[];
      let unitAccounts = accounts.filter(a => a.active !== false && (a.unit_id || 'matriz') === targetUnit);
      if (unitAccounts.length === 0) {
        await this.seedDefaultTreasurySetup(targetUnit, userId);
        accounts = (await fetchAll('financial_accounts')) as FinancialAccount[];
        unitAccounts = accounts.filter(a => a.active !== false && (a.unit_id || 'matriz') === targetUnit);
      }

      const cashSpecs = getCanonicalUnitAccountSpecs(targetUnit);
      const cashAcc =
        unitAccounts.find(a => String(a.code).trim() === cashSpecs.cashCode && a.origin === 'CAX') ||
        unitAccounts.find(a => a.is_default_cash) ||
        unitAccounts.find(a => a.account_category === 'caixa') ||
        unitAccounts[0];
      if (!cashAcc) return null;

      const descLower = (receipt.description || '').toLowerCase();
      let reducedCode = 532;
      let chartName = 'TERCEIROS';
      if (descLower.includes('teologia')) {
        reducedCode = 663;
        chartName = 'curso de teologia';
      } else if (descLower.includes('filosofia')) {
        reducedCode = 662;
        chartName = 'curso de filosofia';
      } else if (descLower.includes('livro') || descLower.includes('apostila') || descLower.includes('impresso')) {
        reducedCode = 661;
        chartName = 'Impressos e Livros';
      }

      const now = new Date().toISOString();
      const txId = crypto.randomUUID();
      const nextLaunch = await this.generateNextLaunchNumber(targetUnit);

      const txPayload: FinancialTransaction = {
        id: txId,
        launch_number: nextLaunch,
        receipt_number: receipt.receipt_number,
        origin: cashAcc.origin,
        financial_account_id: cashAcc.id,
        financial_account_name: cashAcc.name,
        transaction_date: normalizeDateKey(receipt.payment_date) || formatLocalYYYYMMDD(new Date()),
        direction: 'saida',
        total_amount: amt,
        doc_type: 'REC',
        document_number: receipt.receipt_number,
        chart_reduced_code: reducedCode,
        chart_account_name: chartName,
        history_template: `PGTO RECIBO Nº ${receipt.receipt_number}`,
        complementary_history: `${receipt.payee_name} — ${receipt.description}`,
        is_multipartida: false,
        entries: [],
        attachments: [],
        source_type: 'receipt',
        source_id: receipt.id,
        status: 'confirmado',
        unit_id: targetUnit,
        user_id: userId || '',
        created_at: now,
        updated_at: now
      };

      await saveData('financial_transactions', txId, txPayload);
      return txId;
    } catch (err) {
      console.warn('[treasuryService.postReceiptToTreasury] Aviso ao espelhar recibo:', err);
      return null;
    }
  },

  /**
   * Fase 3: Baixa de Conta a Pagar / Previsão a Receber criando o lançamento efetivo em financial_transactions
   */
  async settlePayableToTreasury(params: {
    payable: AccountPayableReceivable;
    account: FinancialAccount;
    paymentDate: string;
    userId?: string;
  }): Promise<string> {
    const { payable, account, paymentDate, userId } = params;
    const unitId = payable.unit_id || account.unit_id || 'matriz';
    const dateKey = normalizeDateKey(paymentDate) || formatLocalYYYYMMDD(new Date());
    const txId = crypto.randomUUID();
    const now = new Date().toISOString();
    const nextLaunch = await this.generateNextLaunchNumber(unitId);

    const txPayload: FinancialTransaction = {
      id: txId,
      launch_number: nextLaunch,
      origin: account.origin,
      financial_account_id: account.id,
      financial_account_name: account.name,
      transaction_date: dateKey,
      direction: payable.direction === 'receber' ? 'entrada' : 'saida',
      total_amount: roundMoney(payable.amount),
      doc_type: payable.doc_type || 'DOC',
      document_number: payable.document_number || '',
      chart_account_id: payable.chart_account_id ?? null,
      chart_reduced_code: payable.chart_reduced_code ?? null,
      chart_account_name: payable.chart_account_name || payable.title,
      history_template: payable.direction === 'receber' ? 'RECEBIMENTO DE TÍTULO / PREVISÃO' : 'PAGAMENTO DE CONTA AGENDADA',
      complementary_history: `${payable.title}${payable.payee_or_payer ? ` (${payable.payee_or_payer})` : ''}`,
      is_multipartida: false,
      entries: [],
      attachments: [],
      source_type: 'payable',
      source_id: payable.id,
      status: 'confirmado',
      unit_id: unitId,
      user_id: userId || '',
      created_at: now,
      updated_at: now
    };

    await saveData('financial_transactions', txId, txPayload);
    await saveData('accounts_payable', payable.id, {
      ...payable,
      status: 'pago',
      payment_date: dateKey,
      financial_account_id: account.id,
      linked_transaction_id: txId,
      updated_at: now
    });

    return txId;
  }
};

export function resolveFinancialAccountByCode(
  rawCode: string,
  scopedAccounts: FinancialAccount[],
  allAccounts?: FinancialAccount[],
  preferredUnitId?: string | null
): {
  account: FinancialAccount | null;
  otherUnitMatch: FinancialAccount | null;
  suggestions: FinancialAccount[];
} {
  const trimmed = String(rawCode || '').trim().toLowerCase();
  const activeScoped = (scopedAccounts || []).filter(a => a.active !== false);

  if (!trimmed) {
    return {
      account: null,
      otherUnitMatch: null,
      suggestions: activeScoped
    };
  }

  const exactMatches = activeScoped.filter(
    a => String(a.code || '').trim().toLowerCase() === trimmed
  );

  let exactScoped: FinancialAccount | null = null;
  if (exactMatches.length === 1) {
    exactScoped = exactMatches[0];
  } else if (exactMatches.length > 1) {
    exactScoped =
      (preferredUnitId &&
        exactMatches.find(a => (a.unit_id || 'matriz') === preferredUnitId)) ||
      exactMatches[0];
  }

  const otherUnitMatch =
    !exactScoped && Array.isArray(allAccounts)
      ? allAccounts.find(
          a =>
            a.active !== false &&
            String(a.code || '').trim().toLowerCase() === trimmed
        ) || null
      : null;

  const suggestions = activeScoped.filter(a => {
    const codeStr = String(a.code || '').trim().toLowerCase();
    const nameStr = String(a.name || '').trim().toLowerCase();
    return codeStr.startsWith(trimmed) || nameStr.includes(trimmed);
  });

  return {
    account: exactScoped,
    otherUnitMatch,
    suggestions
  };
}

export function resolveAutomaticCostCenterUnitId(
  selectedUnitId: string | null | undefined,
  matchedAccount: FinancialAccount | null,
  units: Unit[]
): string {
  if (selectedUnitId && selectedUnitId !== 'all') {
    return selectedUnitId;
  }
  if (matchedAccount?.unit_id) {
    return matchedAccount.unit_id;
  }
  const mainUnit = (units || []).find(u => u.is_main);
  return mainUnit?.id || units?.[0]?.id || 'matriz';
}

export function resolveStandardHistoryByCode(
  rawCode: string,
  standardEntries: StandardEntry[],
  chartAccounts: ChartOfAccount[]
): {
  standardEntry: StandardEntry | null;
  chartAccount: ChartOfAccount | null;
  description: string;
} {
  const trimmed = String(rawCode || '').trim();
  if (!trimmed) {
    return { standardEntry: null, chartAccount: null, description: '' };
  }

  const lower = trimmed.toLowerCase();
  const num = Number(trimmed);
  const isNumeric = !isNaN(num);

  const activeStandards = (standardEntries || []).filter(s => s.active !== false);
  const matchedStandard =
    activeStandards.find(s => String(s.code || '').trim().toLowerCase() === lower) ||
    (isNumeric
      ? activeStandards.find(
          s =>
            s.chart_reduced_code !== null &&
            s.chart_reduced_code !== undefined &&
            Number(s.chart_reduced_code) === num
        )
      : undefined) ||
    null;

  if (matchedStandard) {
    return {
      standardEntry: matchedStandard,
      chartAccount: null,
      description: matchedStandard.history_template || matchedStandard.name || ''
    };
  }

  if (isNumeric) {
    const matchedChart =
      (chartAccounts || []).find(
        c =>
          c.active !== false &&
          c.account_type === 'A' &&
          c.reduced_code !== null &&
          c.reduced_code !== undefined &&
          Number(c.reduced_code) === num
      ) || null;

    if (matchedChart) {
      return {
        standardEntry: null,
        chartAccount: matchedChart,
        description: String(matchedChart.name || '').toUpperCase()
      };
    }
  }

  return { standardEntry: null, chartAccount: null, description: '' };
}

export function isChartAccountCompatibleWithDirection(
  account: ChartOfAccount | null | undefined,
  direction: 'entrada' | 'saida'
): boolean {
  if (!account) return false;
  const nameTrim = String(account.name || '').trim();
  const isDeductionOrRepasse = account.dre_group === '20' || nameTrim.startsWith('( - )') || nameTrim.startsWith('(-)');

  if (account.nature === 'Receita') {
    return isDeductionOrRepasse ? direction === 'saida' : direction === 'entrada';
  }
  if (account.nature === 'Despesa') {
    return direction === 'saida';
  }
  // Ativo, Passivo, Transferencia e Resultado podem ocorrer em ambos os sentidos
  return true;
}

export function isInternalTransferRedirectCode(
  reducedCode?: number | string | null
): boolean {
  if (reducedCode === null || reducedCode === undefined) return false;
  const trimmed = String(reducedCode).trim();
  if (!trimmed) return false;
  const num = Number(trimmed);
  return num === 808 || num === 809;
}

export function isTransferChartAccount(
  chartAccount?: Pick<ChartOfAccount, 'nature' | 'dre_group' | 'reduced_code' | 'code'> | null,
  reducedCode?: number | string | null
): boolean {
  const rawNum =
    reducedCode !== null && reducedCode !== undefined && String(reducedCode).trim() !== ''
      ? Number(reducedCode)
      : chartAccount?.reduced_code !== null && chartAccount?.reduced_code !== undefined
        ? Number(chartAccount.reduced_code)
        : NaN;

  if (!isNaN(rawNum) && (rawNum === 808 || rawNum === 809 || rawNum === 836)) {
    return true;
  }
  return false;
}

export function buildTransferRedirectDraft(params: {
  transferCode: number | string;
  activeAccountId?: string | null;
  direction: 'entrada' | 'saida';
  transactionDate?: string;
  totalAmount?: number;
  docType?: string;
  documentNumber?: string;
  complementaryHistory?: string;
}): {
  transferCode: number | '';
  transferFromId: string;
  transferToId: string;
  transferDate: string;
  transferAmount: string;
  transferDocType: string;
  transferDoc: string;
  transferNotes: string;
  focusTarget: 'from' | 'to';
} {
  const amt = roundMoney(Number(params.totalAmount || 0));
  const rawDate = String(params.transactionDate || '').trim();
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : formatLocalYYYYMMDD(new Date());

  return {
    transferCode: '',
    transferFromId: '',
    transferToId: '',
    transferDate: validDate,
    transferAmount: amt > 0 ? formatBrazilianMoneyInput(amt) : '',
    transferDocType: String(params.docType || '').trim(),
    transferDoc: String(params.documentNumber || '').trim(),
    transferNotes: String(params.complementaryHistory || '').trim(),
    focusTarget: 'from'
  };
}

export function hasMinimumHistorySearchCriteria(criteria: {
  financialAccountId?: string;
  chartCodeOrResolved?: string;
  startDate?: string;
  endDate?: string;
}): {
  valid: boolean;
  missing: 'account' | 'date' | 'both' | null;
  message?: string;
} {
  const hasAccount = Boolean(
    String(criteria.financialAccountId || '').trim() ||
      String(criteria.chartCodeOrResolved || '').trim()
  );
  const start = String(criteria.startDate || '').trim();
  const end = String(criteria.endDate || '').trim();
  const hasDate = Boolean(start || end);

  if (!hasAccount && !hasDate) {
    return {
      valid: false,
      missing: 'both',
      message: 'Informe uma conta (Caixa / Banco ou Conta Contábil) e ao menos uma data no Período para buscar.'
    };
  }
  if (!hasAccount) {
    return {
      valid: false,
      missing: 'account',
      message: 'Informe uma conta (Caixa / Banco ou Conta Contábil) válida para buscar.'
    };
  }
  if (!hasDate) {
    return {
      valid: false,
      missing: 'date',
      message: 'Informe ao menos uma data no Período para buscar.'
    };
  }
  if (start && end && start > end) {
    return {
      valid: false,
      missing: 'date',
      message: 'A data inicial do Período não pode ser maior que a data final.'
    };
  }
  return { valid: true, missing: null };
}

export function isStandardHistoryCompatibleWithDirection(
  resolved: { standardEntry: StandardEntry | null; chartAccount: ChartOfAccount | null },
  direction: 'entrada' | 'saida',
  chartAccounts?: ChartOfAccount[]
): boolean {
  if (resolved.standardEntry) {
    const stdDir = resolved.standardEntry.direction;
    if (stdDir === 'entrada' && direction !== 'entrada') return false;
    if (stdDir === 'saida' && direction !== 'saida') return false;

    if (
      stdDir !== 'ambos' &&
      resolved.standardEntry.chart_reduced_code !== null &&
      resolved.standardEntry.chart_reduced_code !== undefined &&
      Array.isArray(chartAccounts)
    ) {
      const linked = chartAccounts.find(
        c => Number(c.reduced_code) === Number(resolved.standardEntry?.chart_reduced_code)
      );
      if (linked && !isChartAccountCompatibleWithDirection(linked, direction)) {
        return false;
      }
    }
    return true;
  }

  if (resolved.chartAccount) {
    return isChartAccountCompatibleWithDirection(resolved.chartAccount, direction);
  }

  return false;
}

export function parseBrazilianCurrency(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') {
    return isNaN(raw) ? 0 : roundMoney(raw);
  }
  const str = String(raw || '')
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!str) return 0;

  let normalized = str;
  if (str.includes(',')) {
    normalized = str.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+\.\d{1,2}$/.test(str)) {
    normalized = str;
  } else {
    normalized = str.replace(/\./g, '');
  }

  const num = Number(normalized);
  return isNaN(num) ? 0 : roundMoney(num);
}

export function formatBrazilianMoneyInput(amount: number): string {
  const rounded = roundMoney(Number(amount || 0));
  if (!rounded || isNaN(rounded) || rounded <= 0) return '';
  return rounded.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function formatBrazilianInputLive(raw: string, prevRaw: string = ''): string {
  let cleaned = String(raw || '').replace(/[^\d.,]/g, '');
  if (!cleaned) return '';

  // Se o usuário acabou de digitar '.' sem existir ',' antes (ex: ponto do teclado numérico), converte para ','
  if (
    !prevRaw.includes(',') &&
    cleaned.endsWith('.') &&
    cleaned.length > prevRaw.length
  ) {
    cleaned = cleaned.slice(0, -1).replace(/\./g, '') + ',';
  } else if (!cleaned.includes(',') && /^\d+\.\d{1,2}$/.test(cleaned) && prevRaw === '') {
    // Cola ou carregamento no formato americano "1234.56" -> "1.234,56"
    cleaned = cleaned.replace('.', ',');
  }

  const hasComma = cleaned.includes(',');
  const commaIdx = cleaned.indexOf(',');
  const intDigits = (hasComma ? cleaned.slice(0, commaIdx) : cleaned).replace(/\D/g, '');
  const decDigits = hasComma ? cleaned.slice(commaIdx + 1).replace(/\D/g, '').slice(0, 2) : '';

  const formattedInt = intDigits
    ? Number(intDigits).toLocaleString('pt-BR')
    : hasComma
    ? '0'
    : '';

  if (hasComma) {
    return `${formattedInt},${decDigits}`;
  }
  return formattedInt;
}

export interface TreasurySearchFilters {
  financialAccountId?: string;
  chartReducedCode?: string;
  historyCode?: string;
  historyStandardEntryId?: string;
  historyTemplateText?: string;
  startDate?: string;
  endDate?: string;
  sortOrder?: 'desc' | 'asc';
  costCenterUnitId?: string;
  origin?: 'all' | 'CAX' | 'BNC';
  docType?: string;
  documentMatchMode?: 'contains' | 'equals';
  documentNumber?: string;
  direction?: 'all' | 'entrada' | 'saida';
  hasAttachment?: 'all' | 'yes' | 'no';
  minAmount?: number;
  maxAmount?: number;
  searchText?: string;
}

export function filterTreasuryTransactions(
  transactions: FinancialTransaction[],
  filters: TreasurySearchFilters,
  units: Unit[] = []
): FinancialTransaction[] {
  const docQuery = String(filters.documentNumber || '').trim().toLowerCase();
  const textQuery = String(filters.searchText || '').trim().toLowerCase();
  const chartCodeFilter = String(filters.chartReducedCode || '').trim();
  const historyCodeFilter = String(filters.historyCode || '').trim().toLowerCase();
  const historyStdIdFilter = String(filters.historyStandardEntryId || '').trim();
  const historyTemplateFilter = String(filters.historyTemplateText || '').trim().toLowerCase();
  const minAmt = Number(filters.minAmount || 0);
  const maxAmt = Number(filters.maxAmount || 0);
  const sortOrder = filters.sortOrder === 'asc' ? 'asc' : 'desc';

  return transactions
    .filter(tx => {
      if (filters.costCenterUnitId && filters.costCenterUnitId !== 'all') {
        if (!isItemInUnit(getItemUnitId(tx) || 'matriz', filters.costCenterUnitId, units)) {
          return false;
        }
      }
      if (filters.financialAccountId && tx.financial_account_id !== filters.financialAccountId) {
        return false;
      }
      if (filters.origin && filters.origin !== 'all' && tx.origin !== filters.origin) {
        return false;
      }
      if (filters.direction && filters.direction !== 'all' && tx.direction !== filters.direction) {
        return false;
      }
      if (filters.docType) {
        const targetDocType = filters.docType.toUpperCase();
        const matchesMainDocType = String(tx.doc_type || '').toUpperCase() === targetDocType;
        const matchesPartDocType =
          Array.isArray(tx.entries) &&
          tx.entries.some(p => String(p.doc_type || '').toUpperCase() === targetDocType);
        if (!matchesMainDocType && !matchesPartDocType) return false;
      }
      if (docQuery) {
        const docsToCheck = [
          String(tx.document_number || '').trim().toLowerCase(),
          ...(Array.isArray(tx.entries)
            ? tx.entries.map(p => String(p.document_number || '').trim().toLowerCase())
            : [])
        ].filter(Boolean);
        const matchesDoc = docsToCheck.some(docVal =>
          filters.documentMatchMode === 'equals' ? docVal === docQuery : docVal.includes(docQuery)
        );
        if (!matchesDoc) return false;
      }
      if (chartCodeFilter) {
        const numFilter = Number(chartCodeFilter);
        const matchesMain =
          tx.chart_reduced_code !== null &&
          tx.chart_reduced_code !== undefined &&
          (!isNaN(numFilter)
            ? Number(tx.chart_reduced_code) === numFilter
            : String(tx.chart_reduced_code) === chartCodeFilter);
        const matchesParts =
          Array.isArray(tx.entries) &&
          tx.entries.some(
            p =>
              p.chart_reduced_code !== null &&
              p.chart_reduced_code !== undefined &&
              (!isNaN(numFilter)
                ? Number(p.chart_reduced_code) === numFilter
                : String(p.chart_reduced_code) === chartCodeFilter)
          );
        if (!matchesMain && !matchesParts) return false;
      }
      if (historyCodeFilter || historyStdIdFilter || historyTemplateFilter) {
        const numHist = Number(historyCodeFilter);
        const matchesStdId = Boolean(
          historyStdIdFilter &&
            (tx.standard_entry_id === historyStdIdFilter ||
              (Array.isArray(tx.entries) &&
                tx.entries.some(p => p.standard_entry_id === historyStdIdFilter)))
        );
        const matchesTemplate = Boolean(
          historyTemplateFilter &&
            (String(tx.history_template || '').trim().toLowerCase() === historyTemplateFilter ||
              (Array.isArray(tx.entries) &&
                tx.entries.some(
                  p => String(p.history_template || '').trim().toLowerCase() === historyTemplateFilter
                )))
        );
        const matchesCode = Boolean(
          historyCodeFilter &&
            ((tx.chart_reduced_code !== null &&
              tx.chart_reduced_code !== undefined &&
              !isNaN(numHist) &&
              Number(tx.chart_reduced_code) === numHist) ||
              (Array.isArray(tx.entries) &&
                tx.entries.some(
                  p =>
                    (p.history_code && String(p.history_code).trim().toLowerCase() === historyCodeFilter) ||
                    (p.chart_reduced_code !== null &&
                      p.chart_reduced_code !== undefined &&
                      !isNaN(numHist) &&
                      Number(p.chart_reduced_code) === numHist)
                )))
        );
        const matchesFreeText = Boolean(
          historyCodeFilter &&
            !historyStdIdFilter &&
            !historyTemplateFilter &&
            [
              tx.history_template,
              tx.complementary_history,
              tx.chart_account_name,
              ...(Array.isArray(tx.entries)
                ? tx.entries.flatMap(p => [p.history_template, p.complementary_history, p.chart_account_name])
                : [])
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase()
              .includes(historyCodeFilter)
        );
        if (!matchesStdId && !matchesTemplate && !matchesCode && !matchesFreeText) return false;
      }
      const dk = normalizeDateKey(tx.transaction_date);
      if (filters.startDate && dk < filters.startDate) return false;
      if (filters.endDate && dk > filters.endDate) return false;

      if (filters.hasAttachment === 'yes' && (!Array.isArray(tx.attachments) || tx.attachments.length === 0)) {
        return false;
      }
      if (filters.hasAttachment === 'no' && Array.isArray(tx.attachments) && tx.attachments.length > 0) {
        return false;
      }

      const amt = roundMoney(Number(tx.total_amount || 0));
      if (minAmt > 0 && amt < minAmt) return false;
      if (maxAmt > 0 && amt > maxAmt) return false;

      if (textQuery) {
        const partsHay = Array.isArray(tx.entries)
          ? tx.entries.flatMap(p => [p.chart_account_name, p.history_template, p.complementary_history])
          : [];
        const hay = [
          tx.financial_account_name,
          tx.chart_reduced_code,
          tx.chart_account_name,
          tx.history_template,
          tx.complementary_history,
          tx.document_number,
          tx.doc_type,
          ...partsHay
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(textQuery)) return false;
      }

      return true;
    })
    .sort((a, b) => {
      const da = normalizeDateKey(a.transaction_date);
      const db = normalizeDateKey(b.transaction_date);
      if (da !== db) {
        return sortOrder === 'asc' ? da.localeCompare(db) : db.localeCompare(da);
      }
      return sortOrder === 'asc'
        ? String(a.launch_number || '').localeCompare(String(b.launch_number || ''))
        : String(b.launch_number || '').localeCompare(String(a.launch_number || ''));
    });
}

export async function exportSearchTransactionsPDF(
  rows: FinancialTransaction[],
  unitLabel: string,
  periodLabel: string
): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 14;
  const logoData = await preloadReportLogoDataUrl().catch(() => undefined);
  const startY = drawStandardReportHeader(
    doc,
    null,
    'RELATÓRIO DE BUSCA — MOVIMENTAÇÃO CAIXA E BANCO',
    `${unitLabel} · ${periodLabel}`,
    margin,
    logoData
  );

  let entries = 0;
  let exits = 0;
  const body = rows.map(tx => {
    if (tx.status !== 'cancelado') {
      if (tx.direction === 'entrada') entries += Number(tx.total_amount || 0);
      else exits += Number(tx.total_amount || 0);
    }
    return [
      formatDateForDisplay(tx.transaction_date),
      `[${tx.origin}] ${tx.financial_account_name || ''}`,
      `${tx.direction === 'entrada' ? '+ ' : '- '}${formatCurrency(tx.total_amount)}`,
      tx.is_multipartida ? 'MULTI' : String(tx.chart_reduced_code || '—'),
      tx.chart_account_name || '—',
      tx.complementary_history || tx.history_template || '—'
    ];
  });

  autoTable(doc, {
    startY,
    head: [['Data', 'Caixa / Banco', 'Valor', 'Cód.', 'Descrição da Conta', 'Complemento do Histórico']],
    body,
    styles: { fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 44 },
      2: { cellWidth: 28, halign: 'right' },
      3: { cellWidth: 14, halign: 'center' },
      4: { cellWidth: 68 }
    }
  });

  const finalY = ((doc as any).lastAutoTable?.finalY || startY + 20) + 6;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `Entradas: ${formatCurrency(roundMoney(entries))}   |   Saídas: ${formatCurrency(roundMoney(exits))}   |   Resultado: ${formatCurrency(roundMoney(entries - exits))}`,
    margin,
    finalY
  );

  drawStandardReportFooter(doc, null, margin);
  doc.save(`busca-movimentacao-${formatLocalYYYYMMDD(new Date())}.pdf`);
}

const FIN_ACC_CATEGORY_PT: Record<string, string> = {
  caixa: 'Caixa Físico / Geral',
  fundo_fixo: 'Fundo Fixo / Caixa Pequeno',
  banco_cc: 'Conta Corrente',
  poupanca: 'Conta Poupança',
  aplicacao: 'Aplicação Financeira',
  capitalizacao: 'Conta Capitalização',
  pix_cartao: 'Conta Digital / PIX / Cartão'
};

export type ChartOfAccountsPrintMode = 'detalhada' | 'simplificada';

const REPORT_NAVY_RULE: [number, number, number] = [15, 44, 89];

function applyCleanAccountingTableCellBorders(
  doc: jsPDF,
  data: any,
  showBodySeparator: boolean = true
) {
  if (data.section === 'head') {
    doc.setDrawColor(...REPORT_NAVY_RULE);
    doc.setLineWidth(0.25);
    doc.line(data.cell.x, data.cell.y, data.cell.x + data.cell.width, data.cell.y);
    doc.setLineWidth(0.7);
    doc.line(
      data.cell.x,
      data.cell.y + data.cell.height,
      data.cell.x + data.cell.width,
      data.cell.y + data.cell.height
    );
  } else if (data.section === 'body' && showBodySeparator) {
    doc.setDrawColor(232, 236, 242);
    doc.setLineWidth(0.1);
    doc.line(
      data.cell.x,
      data.cell.y + data.cell.height,
      data.cell.x + data.cell.width,
      data.cell.y + data.cell.height
    );
  } else if (data.section === 'foot') {
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.45);
    doc.line(data.cell.x, data.cell.y, data.cell.x + data.cell.width, data.cell.y);
    doc.setLineWidth(0.75);
    doc.line(
      data.cell.x,
      data.cell.y + data.cell.height,
      data.cell.x + data.cell.width,
      data.cell.y + data.cell.height
    );
  }
}

export async function exportChartOfAccountsListingPdf(
  accounts: ChartOfAccount[],
  institution: any,
  filterSummary: string,
  mode: ChartOfAccountsPrintMode = 'detalhada'
): Promise<Blob> {
  const doc = new jsPDF('p', 'mm', 'a4');
  const margin = 14;
  const logoData = await preloadReportLogoDataUrl(institution?.logo_url).catch(() => undefined);
  const isSimplified = mode === 'simplificada';

  const accountsWithReduced = isSimplified
    ? accounts
        .filter(acc => acc.reduced_code !== null && acc.reduced_code !== undefined)
        .sort((a, b) => Number(a.reduced_code) - Number(b.reduced_code))
    : accounts;

  const sourceAccounts =
    isSimplified && accountsWithReduced.length > 0 ? accountsWithReduced : accounts;

  const docTitle = isSimplified
    ? 'LISTAGEM SIMPLIFICADA DO PLANO DE CONTAS'
    : 'LISTAGEM DO PLANO DE CONTAS';
  const metaLine = isSimplified
    ? `${filterSummary || 'Listagem simplificada'} · Código Reduzido e Descrição (${sourceAccounts.length} conta(s))`
    : filterSummary || `Total listado: ${sourceAccounts.length} conta(s)`;

  const startY = 56;

  if (isSimplified) {
    const body: string[][] = sourceAccounts.map(acc => [
      acc.reduced_code !== null && acc.reduced_code !== undefined ? String(acc.reduced_code) : '—',
      String(acc.name || '')
    ]);

    autoTable(doc, {
      startY,
      margin: { top: startY, left: margin, right: margin, bottom: 26 },
      head: [['Cód. Reduzido', 'Descrição da Conta']],
      body: body.length > 0 ? body : [['—', 'Nenhuma conta encontrada para os filtros selecionados.']],
      theme: 'plain',
      styles: {
        fontSize: 7.8,
        cellPadding: { top: 1.5, right: 1.6, bottom: 1.5, left: 1.6 },
        textColor: [15, 23, 42],
        lineWidth: 0
      },
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [15, 23, 42],
        fontStyle: 'bolditalic',
        fontSize: 8.2,
        cellPadding: { top: 1.3, right: 1.6, bottom: 1.7, left: 1.6 }
      },
      columnStyles: {
        0: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 'auto' }
      },
      didDrawPage: () => {
        drawStandardReportHeader(doc, institution, docTitle, metaLine, margin, logoData);
      },
      didDrawCell: data => {
        applyCleanAccountingTableCellBorders(doc, data, true);
      }
    });
  } else {
    const isSynthFlags = sourceAccounts.map(acc => acc.account_type === 'S');
    const body: string[][] = sourceAccounts.map(acc => {
      const indent = acc.level > 1 ? '  '.repeat(Math.min(4, acc.level - 1)) : '';
      return [
        acc.code || '—',
        acc.reduced_code !== null && acc.reduced_code !== undefined ? String(acc.reduced_code) : '—',
        `${indent}${acc.name || ''}`,
        String(acc.level || ''),
        acc.account_type || 'A',
        acc.nature || '—',
        acc.dre_group || '—',
        acc.is_school_default ? 'Sim' : '—'
      ];
    });

    autoTable(doc, {
      startY,
      margin: { top: startY, left: margin, right: margin, bottom: 26 },
      head: [['Código', 'Reduz.', 'Descrição da Conta', 'Nív.', 'Tipo', 'Natureza', 'DRE', 'Escolar']],
      body: body.length > 0 ? body : [['—', '—', 'Nenhuma conta encontrada para os filtros selecionados.', '', '', '', '', '']],
      theme: 'plain',
      didParseCell: data => {
        if (data.section === 'body' && isSynthFlags[data.row.index]) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fillColor = [248, 250, 252];
        }
      },
      styles: {
        fontSize: 7.0,
        cellPadding: { top: 1.3, right: 1.1, bottom: 1.3, left: 1.1 },
        textColor: [15, 23, 42],
        lineWidth: 0
      },
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [15, 23, 42],
        fontStyle: 'bolditalic',
        fontSize: 7.4,
        cellPadding: { top: 1.2, right: 1.1, bottom: 1.6, left: 1.1 }
      },
      columnStyles: {
        0: { cellWidth: 27 },
        1: { cellWidth: 13, halign: 'center' },
        2: { cellWidth: 'auto' },
        3: { cellWidth: 9, halign: 'center' },
        4: { cellWidth: 9, halign: 'center' },
        5: { cellWidth: 21 },
        6: { cellWidth: 10, halign: 'center' },
        7: { cellWidth: 13, halign: 'center' }
      },
      didDrawPage: () => {
        drawStandardReportHeader(doc, institution, docTitle, metaLine, margin, logoData);
      },
      didDrawCell: data => {
        applyCleanAccountingTableCellBorders(doc, data, true);
      }
    });
  }

  drawStandardReportFooter(doc, institution, margin);
  return doc.output('blob');
}

export async function exportFinancialAccountsListingPdf(
  accounts: FinancialAccount[],
  transactions: FinancialTransaction[],
  units: Unit[],
  institution: any,
  unitLabel: string
): Promise<Blob> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 14;
  const logoData = await preloadReportLogoDataUrl(institution?.logo_url).catch(() => undefined);
  const docTitle = 'LISTAGEM DE CAIXAS E CONTAS BANCÁRIAS';
  const metaLine = `Unidade: ${unitLabel} · Total listado: ${accounts.length} conta(s)`;
  const startY = 56;

  let totalCurrent = 0;
  const body = accounts.map(acc => {
    const unitName = units.find(u => u.id === acc.unit_id)?.name || acc.unit_id || 'Matriz';
    const currentBal = computeAccountBalance(acc, transactions);
    if (acc.active !== false) {
      totalCurrent += currentBal;
    }
    const bankDetails =
      acc.origin === 'BNC'
        ? [acc.bank_name, acc.agency && `Ag ${acc.agency}`, acc.account_number && `C/C ${acc.account_number}`]
            .filter(Boolean)
            .join(' · ') || '—'
        : '—';

    return [
      acc.origin || 'CAX',
      acc.code || '—',
      acc.name || '—',
      FIN_ACC_CATEGORY_PT[acc.account_category] || acc.account_category,
      bankDetails,
      unitName,
      acc.chart_account_reduced_code ? String(acc.chart_account_reduced_code) : '—',
      formatLedgerNumber(acc.initial_balance || 0),
      formatLedgerNumber(currentBal),
      acc.active === false ? 'Inativa' : 'Ativa'
    ];
  });

  autoTable(doc, {
    startY,
    margin: { top: startY, left: margin, right: margin, bottom: 26 },
    head: [['Orig.', 'Cód.', 'Nome da Conta', 'Categoria', 'Dados Bancários', 'Unidade / Polo', 'Reduz.', 'Saldo Inicial', 'Saldo Atual', 'Status']],
    body: body.length > 0 ? body : [['—', '—', 'Nenhuma conta financeira encontrada.', '', '', '', '', '0,00', '0,00', '']],
    foot: [[
      '', '', '', '', '', '',
      { content: 'TOTAL ATIVO:', colSpan: 2, styles: { halign: 'right', fontStyle: 'bold' } },
      { content: formatLedgerNumber(roundMoney(totalCurrent)), styles: { halign: 'right', fontStyle: 'bold' } },
      ''
    ]],
    theme: 'plain',
    styles: {
      fontSize: 7.4,
      cellPadding: { top: 1.5, right: 1.3, bottom: 1.5, left: 1.3 },
      textColor: [15, 23, 42],
      lineWidth: 0
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [15, 23, 42],
      fontStyle: 'bolditalic',
      fontSize: 7.6,
      cellPadding: { top: 1.2, right: 1.3, bottom: 1.6, left: 1.3 }
    },
    footStyles: {
      fillColor: [255, 255, 255],
      textColor: [15, 23, 42],
      fontSize: 8
    },
    columnStyles: {
      0: { cellWidth: 13, halign: 'center' },
      1: { cellWidth: 14, halign: 'center' },
      2: { cellWidth: 46 },
      3: { cellWidth: 35 },
      4: { cellWidth: 'auto' },
      5: { cellWidth: 32 },
      6: { cellWidth: 14, halign: 'center' },
      7: { cellWidth: 25, halign: 'right' },
      8: { cellWidth: 25, halign: 'right' },
      9: { cellWidth: 16, halign: 'center' }
    },
    didDrawPage: () => {
      drawStandardReportHeader(doc, institution, docTitle, metaLine, margin, logoData);
    },
    didDrawCell: data => {
      applyCleanAccountingTableCellBorders(doc, data, true);
    }
  });

  drawStandardReportFooter(doc, institution, margin);
  return doc.output('blob');
}

export async function exportStandardEntriesListingPdf(
  entries: StandardEntry[],
  institution: any
): Promise<Blob> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 14;
  const logoData = await preloadReportLogoDataUrl(institution?.logo_url).catch(() => undefined);
  const docTitle = 'LISTAGEM DE HISTÓRICOS E LANÇAMENTOS PADRÃO';
  const metaLine = `Total listado: ${entries.length} modelo(s) cadastrado(s)`;
  const startY = 56;

  const body = entries.map(entry => [
    entry.code || '—',
    entry.name || '—',
    entry.history_template || '—',
    (entry.direction || '').toUpperCase(),
    entry.default_origin || 'AMBOS',
    entry.chart_reduced_code !== null && entry.chart_reduced_code !== undefined
      ? String(entry.chart_reduced_code)
      : '—',
    entry.default_doc_type || '—',
    entry.active === false ? 'Inativo' : 'Ativo'
  ]);

  autoTable(doc, {
    startY,
    margin: { top: startY, left: margin, right: margin, bottom: 26 },
    head: [['Cód.', 'Nome do Atalho', 'Histórico Padrão Aplicado', 'Operação', 'Origem', 'Reduz.', 'Doc.', 'Status']],
    body: body.length > 0 ? body : [['—', 'Nenhum histórico padrão cadastrado.', '', '', '', '', '', '']],
    theme: 'plain',
    styles: {
      fontSize: 7.4,
      cellPadding: { top: 1.5, right: 1.3, bottom: 1.5, left: 1.3 },
      textColor: [15, 23, 42],
      lineWidth: 0
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [15, 23, 42],
      fontStyle: 'bolditalic',
      fontSize: 7.6,
      cellPadding: { top: 1.2, right: 1.3, bottom: 1.6, left: 1.3 }
    },
    columnStyles: {
      0: { cellWidth: 16, halign: 'center' },
      1: { cellWidth: 68 },
      2: { cellWidth: 'auto' },
      3: { cellWidth: 22, halign: 'center' },
      4: { cellWidth: 18, halign: 'center' },
      5: { cellWidth: 16, halign: 'center' },
      6: { cellWidth: 18, halign: 'center' },
      7: { cellWidth: 16, halign: 'center' }
    },
    didDrawPage: () => {
      drawStandardReportHeader(doc, institution, docTitle, metaLine, margin, logoData);
    },
    didDrawCell: data => {
      applyCleanAccountingTableCellBorders(doc, data, true);
    }
  });

  drawStandardReportFooter(doc, institution, margin);
  return doc.output('blob');
}





