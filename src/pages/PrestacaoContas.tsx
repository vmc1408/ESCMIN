import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FileBarChart2,
  FileCheck2,
  Filter,
  HelpCircle,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Users,
  Wallet,
  X
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { TreasurySchemaBanner } from '../components/TreasurySchemaBanner';
import { useUnits } from '../contexts/UnitContext';
import {
  DEFAULT_STANDARD_ENTRIES_SEED,
  DIOCESAN_CHART_OF_ACCOUNTS_SEED
} from '../data/diocesanChartOfAccounts';
import { StandardReportSheet } from '../components/print/StandardPrintLayout';
import { SYS_BTN } from '../lib/buttonStyles';
import { fetchAll, getInstitutionSettings } from '../lib/database';
import { getItemUnitId, isItemInUnit } from '../lib/unitService';
import {
  cn,
  formatCurrency,
  formatDateForDisplay,
  getTodayLocalYYYYMMDD,
  isValidDateString
} from '../lib/utils';
import {
  buildPrestacaoContasData,
  checkTreasuryTablesReady,
  exportPrestacaoContasPdf,
  formatLedgerNumber
} from '../services/treasuryService';
import {
  BoletimAccountSelectionMode,
  BoletimFinancialSelectionMode,
  ChartOfAccount,
  FinancialAccount,
  FinancialTransaction,
  PrestacaoContasFilterOptions,
  PrestacaoSortOption,
  ReportSignatory,
  StandardEntry
} from '../types';

interface ChartLookupItem {
  reducedCode: number;
  code: string;
  accountName: string;
  standardHistory: string;
  nature?: string;
}

type ChartLookupTarget = 'specific' | 'from' | 'to' | 'multi';

function createInitialFilters(activeUnitId: string): PrestacaoContasFilterOptions {
  const now = new Date();
  const firstDay = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  return {
    visionUnitId: activeUnitId || 'matriz',
    startDate: firstDay,
    endDate: getTodayLocalYYYYMMDD(),
    origin: 'TODOS',
    model: 'modelo1',
    sortBy: 'codigo',
    groupByAccount: true,
    groupByUnit: true,
    pageBreakByUnitOrCostCenter: false,
    pageBreakScope: 'unidade',
    includePreviousBalance: true,
    hideBalancesForMural: false,
    includeFutureEntries: false,
    detailedResults: true,
    showSeparatorLine: true,
    hideInactiveAccounts: true,
    consolidate: false,
    includeSignatures: true,
    signatories: [
      { role: 'Secretário(a)', name: '' },
      { role: 'Diretor(a) da Escola', name: '' }
    ],
    chartSelectionMode: 'todas',
    chartSpecificCode: null,
    chartSpecificHistory: '',
    reducedCodeFrom: null,
    reducedCodeTo: null,
    chartFromHistory: '',
    chartToHistory: '',
    chartMultiCodes: [],
    filterByFinancialAccount: false,
    financialAccountType: undefined,
    financialSelectionMode: 'todos',
    financialAccountId: 'all',
    financialAccountCode: '',
    financialAccountIds: []
  };
}

export function PrestacaoContas() {
  const navigate = useNavigate();
  const { selectedUnitId, units, isRestricted } = useUnits();

  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [missingTables, setMissingTables] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [chartAccounts, setChartAccounts] = useState<ChartOfAccount[]>([]);
  const [standardEntries, setStandardEntries] = useState<StandardEntry[]>([]);
  const [institution, setInstitution] = useState<any>(null);

  const [draftFilters, setDraftFilters] = useState<PrestacaoContasFilterOptions>(() =>
    createInitialFilters(selectedUnitId)
  );
  const [appliedFilters, setAppliedFilters] = useState<PrestacaoContasFilterOptions>(() =>
    createInitialFilters(selectedUnitId)
  );
  const [visionTouched, setVisionTouched] = useState(false);
  const [generatedAt, setGeneratedAt] = useState<string>(() =>
    new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

  // Inputs de código rápido
  const [specificCodeInput, setSpecificCodeInput] = useState('');
  const [fromCodeInput, setFromCodeInput] = useState('');
  const [toCodeInput, setToCodeInput] = useState('');
  const [multiChartCodeInput, setMultiChartCodeInput] = useState('');
  const [finCodeInput, setFinCodeInput] = useState('');
  const [finCodeError, setFinCodeError] = useState<string | null>(null);
  const finCodeInputRef = useRef<HTMLInputElement | null>(null);

  // Modais
  const [showSignatoriesModal, setShowSignatoriesModal] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  // Modal de busca/seleção de Conta Contábil + Histórico Padrão
  const [chartLookupTarget, setChartLookupTarget] = useState<ChartLookupTarget | null>(null);
  const [chartLookupQuery, setChartLookupQuery] = useState('');

  // Modal de busca/seleção de Conta Financeira (Caixa / Banco)
  const [showFinLookupModal, setShowFinLookupModal] = useState(false);
  const [finLookupQuery, setFinLookupQuery] = useState('');

  // Mantém a visão sincronizada com a unidade ativa caso o usuário não tenha alterado manualmente
  useEffect(() => {
    if (!visionTouched && selectedUnitId) {
      setDraftFilters(prev => ({ ...prev, visionUnitId: selectedUnitId }));
      setAppliedFilters(prev => ({ ...prev, visionUnitId: selectedUnitId }));
    }
  }, [selectedUnitId, visionTouched]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const schemaStatus = await checkTreasuryTablesReady([
        'financial_accounts',
        'financial_transactions',
        'chart_of_accounts',
        'standard_entries'
      ]);
      setMissingTables(schemaStatus.missingTables);
      const missingSet = new Set(schemaStatus.missingTables);

      const [accs, txs, coas, stds, inst] = await Promise.all([
        missingSet.has('financial_accounts') ? Promise.resolve([]) : fetchAll('financial_accounts').catch(() => []),
        missingSet.has('financial_transactions') ? Promise.resolve([]) : fetchAll('financial_transactions').catch(() => []),
        missingSet.has('chart_of_accounts') ? Promise.resolve([]) : fetchAll('chart_of_accounts').catch(() => []),
        missingSet.has('standard_entries') ? Promise.resolve([]) : fetchAll('standard_entries').catch(() => []),
        getInstitutionSettings().catch(() => null)
      ]);
      setAccounts((accs as FinancialAccount[]) || []);
      setTransactions((txs as FinancialTransaction[]) || []);
      setChartAccounts((coas as ChartOfAccount[]) || []);
      setStandardEntries((stds as StandardEntry[]) || []);
      setInstitution(inst);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const activeUnits = useMemo(
    () => units.filter(u => u.active !== false),
    [units]
  );

  // Catálogo unificado de Contas Contábeis + Histórico Padrão por Código Reduzido (sem truncamento)
  const chartCatalog = useMemo<ChartLookupItem[]>(() => {
    const stdByReduced = new Map<number, StandardEntry>();
    const stdSource: Array<Partial<StandardEntry>> =
      standardEntries.length > 0 ? standardEntries : DEFAULT_STANDARD_ENTRIES_SEED;
    for (const s of stdSource) {
      if (s.chart_reduced_code !== null && s.chart_reduced_code !== undefined) {
        stdByReduced.set(Number(s.chart_reduced_code), s as StandardEntry);
      }
    }

    const coaSource: Array<Partial<ChartOfAccount>> =
      chartAccounts.length > 0
        ? chartAccounts.filter(c => c.active !== false)
        : DIOCESAN_CHART_OF_ACCOUNTS_SEED.map(seed => ({
            code: seed.code,
            reduced_code: seed.reduced_code,
            name: seed.name,
            account_type: seed.account_type,
            nature: seed.nature
          }));

    const byReduced = new Map<number, ChartLookupItem>();
    for (const c of coaSource) {
      if (c.reduced_code === null || c.reduced_code === undefined) continue;
      const rc = Number(c.reduced_code);
      if (Number.isNaN(rc)) continue;
      const std = stdByReduced.get(rc);
      byReduced.set(rc, {
        reducedCode: rc,
        code: String(c.code || ''),
        accountName: String(c.name || ''),
        standardHistory: std?.history_template || std?.name || String(c.name || ''),
        nature: c.nature
      });
    }

    for (const [rc, std] of stdByReduced.entries()) {
      if (!byReduced.has(rc)) {
        byReduced.set(rc, {
          reducedCode: rc,
          code: String(std.code || ''),
          accountName: std.name || '',
          standardHistory: std.history_template || std.name || ''
        });
      }
    }

    return Array.from(byReduced.values()).sort((a, b) => a.reducedCode - b.reducedCode);
  }, [chartAccounts, standardEntries]);

  const chartByReducedMap = useMemo(() => {
    const map = new Map<number, ChartLookupItem>();
    chartCatalog.forEach(item => map.set(item.reducedCode, item));
    return map;
  }, [chartCatalog]);

  // Contas financeiras disponíveis na visão/tipo selecionado
  const scopedFinancialAccounts = useMemo(() => {
    const effUnit = draftFilters.visionUnitId || selectedUnitId || 'matriz';
    return accounts
      .filter(a => !draftFilters.hideInactiveAccounts || a.active !== false)
      .filter(a => {
        if (!effUnit || effUnit === 'all') return true;
        return isItemInUnit(getItemUnitId(a) || 'matriz', effUnit, units);
      })
      .filter(a => {
        if (draftFilters.filterByFinancialAccount && draftFilters.financialAccountType) {
          return a.origin === draftFilters.financialAccountType;
        }
        if (draftFilters.origin !== 'TODOS') {
          return a.origin === draftFilters.origin;
        }
        return true;
      })
      .sort((a, b) => String(a.code || '').localeCompare(String(b.code || ''), 'pt-BR', { numeric: true }));
  }, [
    accounts,
    draftFilters.hideInactiveAccounts,
    draftFilters.visionUnitId,
    draftFilters.filterByFinancialAccount,
    draftFilters.financialAccountType,
    draftFilters.origin,
    selectedUnitId,
    units
  ]);

  const unitNameMap = useMemo(() => {
    const map = new Map<string, string>();
    units.forEach(u => map.set(u.id, u.name));
    return map;
  }, [units]);

  const getVisionUnitLabel = (visionId?: string) => {
    if (!visionId || visionId === 'all') return 'Todas as Unidades / Geral';
    return unitNameMap.get(visionId) || (visionId === 'matriz' ? 'Matriz' : visionId);
  };

  const appliedUnitLabel = getVisionUnitLabel(appliedFilters.visionUnitId);

  const reportData = useMemo(() => {
    if (!isValidDateString(appliedFilters.startDate) || !isValidDateString(appliedFilters.endDate)) {
      return {
        sections: [],
        accountSummaries: [],
        unitSummaries: [],
        previousBalance: 0,
        entradas: [],
        saidas: [],
        totalEntradas: 0,
        totalSaidas: 0,
        finalBalance: 0,
        grandPreviousBalance: 0,
        grandTotalEntries: 0,
        grandTotalExits: 0,
        grandFinalBalance: 0,
        accountLabel: 'Caixa e Bancos',
        groupedByUnit: Boolean(appliedFilters.groupByUnit),
        model: appliedFilters.model || 'modelo1'
      };
    }
    return buildPrestacaoContasData(
      accounts,
      transactions,
      chartAccounts,
      appliedFilters,
      appliedFilters.visionUnitId || selectedUnitId,
      units,
      (id?: string) => (id ? unitNameMap.get(id) || (id === 'matriz' ? 'Matriz' : id) : 'Matriz')
    );
  }, [accounts, transactions, chartAccounts, appliedFilters, selectedUnitId, units, unitNameMap]);

  const hasPendingChanges = useMemo(
    () => JSON.stringify(draftFilters) !== JSON.stringify(appliedFilters),
    [draftFilters, appliedFilters]
  );

  // Handlers de código reduzido + histórico padrão
  const handleChartCodeChange = (target: 'specific' | 'from' | 'to', rawVal: string) => {
    const cleaned = rawVal.replace(/[^\d]/g, '');
    const num = cleaned ? Number(cleaned) : null;
    const match = num !== null ? chartByReducedMap.get(num) : undefined;

    if (target === 'specific') {
      setSpecificCodeInput(cleaned);
      setDraftFilters(prev => ({
        ...prev,
        chartSpecificCode: num,
        chartSpecificHistory: match ? match.standardHistory : ''
      }));
    } else if (target === 'from') {
      setFromCodeInput(cleaned);
      setDraftFilters(prev => ({
        ...prev,
        reducedCodeFrom: num,
        chartFromHistory: match ? match.standardHistory : ''
      }));
    } else {
      setToCodeInput(cleaned);
      setDraftFilters(prev => ({
        ...prev,
        reducedCodeTo: num,
        chartToHistory: match ? match.standardHistory : ''
      }));
    }
  };

  const handleSelectChartLookupItem = (item: ChartLookupItem) => {
    if (chartLookupTarget === 'specific') {
      setSpecificCodeInput(String(item.reducedCode));
      setDraftFilters(prev => ({
        ...prev,
        chartSelectionMode: 'especifica',
        chartSpecificCode: item.reducedCode,
        chartSpecificHistory: item.standardHistory
      }));
      setChartLookupTarget(null);
    } else if (chartLookupTarget === 'from') {
      setFromCodeInput(String(item.reducedCode));
      setDraftFilters(prev => ({
        ...prev,
        chartSelectionMode: 'intervalo',
        reducedCodeFrom: item.reducedCode,
        chartFromHistory: item.standardHistory
      }));
      setChartLookupTarget(null);
    } else if (chartLookupTarget === 'to') {
      setToCodeInput(String(item.reducedCode));
      setDraftFilters(prev => ({
        ...prev,
        chartSelectionMode: 'intervalo',
        reducedCodeTo: item.reducedCode,
        chartToHistory: item.standardHistory
      }));
      setChartLookupTarget(null);
    } else if (chartLookupTarget === 'multi') {
      setDraftFilters(prev => {
        const current = new Set(prev.chartMultiCodes || []);
        if (current.has(item.reducedCode)) {
          current.delete(item.reducedCode);
        } else {
          current.add(item.reducedCode);
        }
        return {
          ...prev,
          chartSelectionMode: 'multi',
          chartMultiCodes: Array.from(current).sort((a, b) => a - b)
        };
      });
    }
  };

  const handleAddMultiChartCode = () => {
    const cleaned = multiChartCodeInput.replace(/[^\d]/g, '');
    if (!cleaned) return;
    const num = Number(cleaned);
    setDraftFilters(prev => {
      const current = new Set(prev.chartMultiCodes || []);
      current.add(num);
      return {
        ...prev,
        chartSelectionMode: 'multi',
        chartMultiCodes: Array.from(current).sort((a, b) => a - b)
      };
    });
    setMultiChartCodeInput('');
  };

  const validFinCodes = useMemo(
    () => scopedFinancialAccounts.map(a => String(a.code || '').trim()).filter(Boolean),
    [scopedFinancialAccounts]
  );
  const allScopedFinCodesNumeric = useMemo(
    () => validFinCodes.length > 0 && validFinCodes.every(c => /^\d+$/.test(c)),
    [validFinCodes]
  );

  const buildInvalidFinCodeMessage = (): string => {
    const label = draftFilters.financialAccountType === 'CAX' ? 'Caixa' : 'Banco';
    if (scopedFinancialAccounts.length === 0) {
      return `Nenhum(a) ${label.toLowerCase()} cadastrado(a) nesta visão.`;
    }
    return `Código inválido para ${label}.`;
  };

  // Mantém o código/conta financeira limpos se deixarem de existir no escopo atual
  useEffect(() => {
    if (!draftFilters.filterByFinancialAccount) {
      setFinCodeError(null);
      return;
    }
    if (
      draftFilters.financialAccountId &&
      draftFilters.financialAccountId !== 'all' &&
      !scopedFinancialAccounts.some(a => a.id === draftFilters.financialAccountId)
    ) {
      setFinCodeInput('');
      setFinCodeError(null);
      setDraftFilters(prev => ({
        ...prev,
        financialAccountId: 'all',
        financialAccountCode: ''
      }));
    }
  }, [
    draftFilters.filterByFinancialAccount,
    draftFilters.financialAccountId,
    scopedFinancialAccounts
  ]);

  // Handlers de conta financeira (Caixa / Banco)
  const handleFinCodeChange = (rawVal: string) => {
    const cleaned = allScopedFinCodesNumeric
      ? rawVal.replace(/\D/g, '')
      : rawVal.trimStart();
    const trimmed = cleaned.trim();

    if (!trimmed) {
      setFinCodeInput('');
      setFinCodeError(null);
      setDraftFilters(prev => ({
        ...prev,
        financialSelectionMode: prev.financialSelectionMode === 'multi' ? 'multi' : 'todos',
        financialAccountCode: '',
        financialAccountId: 'all'
      }));
      return;
    }

    if (scopedFinancialAccounts.length === 0) {
      setFinCodeError(buildInvalidFinCodeMessage());
      return;
    }

    const lower = trimmed.toLowerCase();
    const matched = scopedFinancialAccounts.find(
      a => String(a.code || '').trim().toLowerCase() === lower
    );
    const isPrefix = validFinCodes.some(c => c.toLowerCase().startsWith(lower));

    // Rejeita imediatamente caracteres que não correspondem nem iniciam nenhum código válido
    if (!matched && !isPrefix) {
      setFinCodeError(buildInvalidFinCodeMessage());
      return;
    }

    setFinCodeError(null);
    setFinCodeInput(cleaned);
    setDraftFilters(prev => ({
      ...prev,
      financialSelectionMode: matched ? 'especifico' : prev.financialSelectionMode,
      financialAccountCode: matched ? String(matched.code).trim() : '',
      financialAccountId: matched ? matched.id : 'all'
    }));
  };

  const commitFinCodeInput = (clearOnInvalid: boolean): boolean => {
    if (!draftFilters.filterByFinancialAccount || !draftFilters.financialAccountType || (draftFilters.financialSelectionMode || 'todos') === 'multi') {
      return true;
    }
    const trimmed = finCodeInput.trim();
    if (!trimmed) {
      setFinCodeError(null);
      return true;
    }
    const matched = scopedFinancialAccounts.find(
      a => String(a.code || '').trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (matched) {
      setFinCodeInput(String(matched.code).trim());
      setFinCodeError(null);
      setDraftFilters(prev => ({
        ...prev,
        financialSelectionMode: 'especifico',
        financialAccountCode: String(matched.code).trim(),
        financialAccountId: matched.id
      }));
      return true;
    }
    const msg = buildInvalidFinCodeMessage();
    setFinCodeError(msg);
    if (clearOnInvalid) {
      setFinCodeInput('');
      setDraftFilters(prev => ({
        ...prev,
        financialSelectionMode: 'todos',
        financialAccountCode: '',
        financialAccountId: 'all'
      }));
    }
    return false;
  };

  const selectedSpecificFinAccount = useMemo(() => {
    if (draftFilters.financialAccountId && draftFilters.financialAccountId !== 'all') {
      return scopedFinancialAccounts.find(a => a.id === draftFilters.financialAccountId) || null;
    }
    if (draftFilters.financialAccountCode?.trim()) {
      const norm = draftFilters.financialAccountCode.trim().toLowerCase();
      return (
        scopedFinancialAccounts.find(a => String(a.code || '').trim().toLowerCase() === norm) || null
      );
    }
    return null;
  }, [scopedFinancialAccounts, draftFilters.financialAccountId, draftFilters.financialAccountCode]);

  const validateFinancialSelection = (): boolean => {
    if (!draftFilters.filterByFinancialAccount) return true;
    if (!draftFilters.financialAccountType) {
      const msg = 'Selecione Caixa ou Banco para filtrar por caixa/banco.';
      setFinCodeError(msg);
      setNotice({ type: 'error', message: msg });
      return false;
    }
    if ((draftFilters.financialSelectionMode || 'todos') !== 'especifico') {
      if (finCodeInput.trim()) {
        const matched = scopedFinancialAccounts.find(
          a => String(a.code || '').trim().toLowerCase() === finCodeInput.trim().toLowerCase()
        );
        if (!matched) {
          const msg = buildInvalidFinCodeMessage();
          setFinCodeError(msg);
          setNotice({ type: 'error', message: msg });
          finCodeInputRef.current?.focus();
          return false;
        }
      }
      return true;
    }
    const label = draftFilters.financialAccountType === 'CAX' ? 'Caixa' : 'Banco';
    const trimmed = finCodeInput.trim();
    if (trimmed) {
      const matched = scopedFinancialAccounts.find(
        a => String(a.code || '').trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (!matched) {
        const msg = buildInvalidFinCodeMessage();
        setFinCodeError(msg);
        setNotice({ type: 'error', message: msg });
        finCodeInputRef.current?.focus();
        return false;
      }
    }
    if (!selectedSpecificFinAccount) {
      const msg =
        validFinCodes.length > 0
          ? `Selecione um código de ${label} válido.`
          : `Nenhum(a) ${label.toLowerCase()} cadastrado(a) nesta visão.`;
      setFinCodeError(msg);
      setNotice({ type: 'error', message: msg });
      finCodeInputRef.current?.focus();
      return false;
    }
    setFinCodeError(null);
    return true;
  };

  const validateDates = (): boolean => {
    if (!isValidDateString(draftFilters.startDate) || !isValidDateString(draftFilters.endDate)) {
      setNotice({ type: 'error', message: 'Informe um período inicial e final válidos.' });
      return false;
    }
    if (draftFilters.startDate > draftFilters.endDate) {
      setNotice({ type: 'error', message: 'A data inicial não pode ser maior que a data final.' });
      return false;
    }
    return true;
  };

  const handleGenerate = () => {
    if (!validateDates() || !validateFinancialSelection()) return;
    setAppliedFilters({ ...draftFilters });
    setGeneratedAt(
      new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
    setNotice({
      type: 'success',
      message: 'Prestação de Contas gerada com os filtros atuais. Use Visualizar ou Exportar PDF.'
    });
  };

  const handleOpenPreview = () => {
    if (!validateDates() || !validateFinancialSelection()) return;
    setAppliedFilters({ ...draftFilters });
    setGeneratedAt(
      new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
    setShowPreviewModal(true);
  };

  const handleExportPdf = async () => {
    if (!validateDates() || !validateFinancialSelection()) return;
    const filtersToExport = { ...draftFilters };
    setAppliedFilters(filtersToExport);
    setIsExporting(true);
    try {
      const exportData = buildPrestacaoContasData(
        accounts,
        transactions,
        chartAccounts,
        filtersToExport,
        filtersToExport.visionUnitId || selectedUnitId,
        units,
        (id?: string) => (id ? unitNameMap.get(id) || (id === 'matriz' ? 'Matriz' : id) : 'Matriz')
      );
      const blob = await exportPrestacaoContasPdf(
        exportData,
        filtersToExport,
        institution,
        getVisionUnitLabel(filtersToExport.visionUnitId)
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `prestacao_contas_${filtersToExport.startDate}_a_${filtersToExport.endDate}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice({ type: 'success', message: 'PDF da Prestação de Contas exportado com sucesso!' });
    } catch (err: any) {
      setNotice({ type: 'error', message: 'Erro ao exportar PDF: ' + (err?.message || '') });
    } finally {
      setIsExporting(false);
    }
  };

  const addSignatory = () => {
    setDraftFilters(prev => ({
      ...prev,
      signatories: [...prev.signatories, { role: 'Assinatura', name: '' }]
    }));
  };

  const updateSignatory = (idx: number, field: keyof ReportSignatory, value: string) => {
    setDraftFilters(prev => ({
      ...prev,
      signatories: prev.signatories.map((s, i) => (i === idx ? { ...s, [field]: value } : s))
    }));
  };

  const filteredChartLookup = useMemo(() => {
    const q = chartLookupQuery.trim().toLowerCase();
    if (!q) return chartCatalog;
    return chartCatalog.filter(
      item =>
        String(item.reducedCode).includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.accountName.toLowerCase().includes(q) ||
        item.standardHistory.toLowerCase().includes(q)
    );
  }, [chartCatalog, chartLookupQuery]);

  const filteredFinLookup = useMemo(() => {
    const q = finLookupQuery.trim().toLowerCase();
    if (!q) return scopedFinancialAccounts;
    return scopedFinancialAccounts.filter(
      a =>
        String(a.code || '').toLowerCase().includes(q) ||
        String(a.name || '').toLowerCase().includes(q) ||
        String(a.bank_name || '').toLowerCase().includes(q)
    );
  }, [scopedFinancialAccounts, finLookupQuery]);

  const hasFinTypeSelected = Boolean(
    draftFilters.filterByFinancialAccount && draftFilters.financialAccountType
  );
  const finTypeLabel =
    draftFilters.financialAccountType === 'CAX'
      ? 'Caixa'
      : draftFilters.financialAccountType === 'BNC'
        ? 'Banco'
        : 'Caixa / Banco';
  const chartMode: BoletimAccountSelectionMode = draftFilters.chartSelectionMode || 'todas';
  const finMode: BoletimFinancialSelectionMode = draftFilters.financialSelectionMode || 'todos';
  const isModel2 = (appliedFilters.model || reportData.model) === 'modelo2';
  const hideBalances = Boolean(appliedFilters.hideBalancesForMural);
  const showDetailedResults = appliedFilters.detailedResults !== false && !hideBalances;

  const renderReportPages = () => {
    const sigCount = appliedFilters.signatories.length;
    const reportTitle = isModel2
      ? 'PRESTAÇÃO DE CONTAS SINTÉTICO'
      : 'PRESTAÇÃO DE CONTAS AGRUPADO';
    const originShort =
      appliedFilters.origin === 'TODOS'
        ? 'CAIXA E BANCOS'
        : appliedFilters.origin === 'CAX'
          ? 'CAIXA (CAX)'
          : 'BANCOS (BNC)';
    const extraTags = [
      originShort,
      appliedFilters.consolidate ? 'CONSOLIDADO' : '',
      hideBalances ? 'MODO MURAL' : ''
    ]
      .filter(Boolean)
      .join('  •  ');
    const headerFilterText = `PERÍODO: ${formatDateForDisplay(appliedFilters.startDate)} A ${formatDateForDisplay(appliedFilters.endDate)}  •  ${appliedUnitLabel}  •  ${extraTags}`;

    // Altura útil real dentro de StandardReportSheet:
    // Página 1 (com linha de período/emissão): 297 - 12 - 10 - ~43 header - ~15 footer = 217mm (segurança => 208mm)
    // Páginas 2+ (sem repetir período/emissão): 297 - 12 - 10 - ~37 header - ~15 footer = 223mm (segurança => 214mm)
    const getPageBudgetMm = (pageIndex: number) => (pageIndex === 0 ? 208 : 214);

    const estimateLines = (text: string, charsPerLine: number) => {
      if (!text) return 1;
      return text
        .split('\n')
        .reduce((acc, part) => acc + Math.max(1, Math.ceil(part.length / charsPerLine)), 0);
    };

    const estimateModel1RowMm = (entName: string, saiName: string) => {
      // Cada metade tem ~90mm -> Referência ~52mm (~38 caracteres/linha em 9.5px)
      const entLines = estimateLines(entName, 36);
      const saiLines = estimateLines(saiName, 36);
      return Math.max(entLines, saiLines) * 3.5 + 2.1;
    };

    const estimateModel2RowMm = (name: string) => estimateLines(name, 78) * 3.5 + 2.1;
    const estimateSummaryLabelLines = (label: string) => estimateLines(label, 58);

    type SectionType = (typeof reportData.sections)[number];
    type ItemType = SectionType['entradas'][number];
    type UnitSummaryType = NonNullable<typeof reportData.unitSummaries>[number];

    type PageBlock =
      | { kind: 'empty' }
      | {
          kind: 'model1Section';
          section: SectionType;
          showUnitHeader: boolean;
          isContinuation: boolean;
          rowIndices: number[];
          includeTotals: boolean;
          includeSaldoAtual: boolean;
        }
      | {
          kind: 'model2Header';
          section: SectionType;
          showUnitHeader: boolean;
          isContinuation: boolean;
        }
      | {
          kind: 'model2List';
          sectionId: string;
          title: 'ENTRADAS' | 'SAÍDAS';
          items: ItemType[];
          isEmptySection: boolean;
          totalLabel: string;
          totalVal: number;
          includeTotal: boolean;
          isContinuation: boolean;
        }
      | {
          kind: 'model2SaldoAtual';
          section: SectionType;
        }
      | { kind: 'detailedResults' }
      | { kind: 'unitSummary'; unitSum: UnitSummaryType }
      | { kind: 'grandSummary' }
      | { kind: 'signatures' };

    const pages: PageBlock[][] = [];
    let currentPage: PageBlock[] = [];
    let usedMm = 0;

    const currentBudget = () => getPageBudgetMm(pages.length);

    const pushNewPage = () => {
      if (currentPage.length > 0) {
        pages.push(currentPage);
      }
      currentPage = [];
      usedMm = 0;
    };

    const ensureSpace = (neededMm: number) => {
      if (currentPage.length > 0 && usedMm + neededMm > currentBudget()) {
        pushNewPage();
      }
    };

    const getAccountHeaderMm = (showUnit: boolean, isFirstOnPage: boolean) => {
      let mm = isFirstOnPage ? 0.5 : 4;
      if (showUnit) mm += 4.6;
      mm += 4.8; // Linha "Conta: ... Saldo Anterior: ..."
      return mm;
    };

    const hasMultipleUnits = (reportData.unitSummaries?.length || 0) > 1;

    if (reportData.sections.length === 0) {
      currentPage.push({ kind: 'empty' });
      usedMm = 30;
    } else {
      for (let sIdx = 0; sIdx < reportData.sections.length; sIdx++) {
        const sec = reportData.sections[sIdx];
        const prevSec = sIdx > 0 ? reportData.sections[sIdx - 1] : undefined;
        const unitChanged = sIdx > 0 && sec.unitId !== prevSec?.unitId;
        // Evita repetir "UNIDADE / POLO: MATRIZ - ITAPEGICA" quando já aparece na linha de metadados da Página 1
        const showUnitHeader =
          appliedFilters.groupByUnit && (unitChanged || (sIdx === 0 && hasMultipleUnits));

        if (appliedFilters.pageBreakByUnitOrCostCenter && unitChanged && currentPage.length > 0) {
          pushNewPage();
        }

        if (!isModel2) {
          const rowMax = Math.max(sec.entradas.length, sec.saidas.length, 1);
          const tableHeaderMm = 11; // Duas linhas: ENTRADAS/SAÍDAS + Cód./Referência/Valor
          const totalsMm = 7;
          const saldoAtualMm = !hideBalances ? 6.5 : 0;

          const rowHeights = Array.from({ length: rowMax }, (_, i) =>
            estimateModel1RowMm(sec.entradas[i]?.name || '', sec.saidas[i]?.name || '')
          );
          const fullSectionMm =
            getAccountHeaderMm(showUnitHeader, currentPage.length === 0) +
            tableHeaderMm +
            rowHeights.reduce((a, b) => a + b, 0) +
            totalsMm +
            saldoAtualMm;

          // Se a conta inteira couber em uma folha e não couber no restante desta, inicia na próxima
          if (
            currentPage.length > 0 &&
            fullSectionMm <= currentBudget() &&
            usedMm + fullSectionMm > currentBudget()
          ) {
            pushNewPage();
          }

          let activeBlock: Extract<PageBlock, { kind: 'model1Section' }> | null = null;
          let placedAny = false;

          const openM1Block = (isContinuation: boolean) => {
            const firstOnPage = currentPage.length === 0;
            const actualShowUnit = !isContinuation && showUnitHeader;
            const hdrMm = getAccountHeaderMm(actualShowUnit, firstOnPage) + tableHeaderMm;
            activeBlock = {
              kind: 'model1Section',
              section: sec,
              showUnitHeader: actualShowUnit,
              isContinuation,
              rowIndices: [],
              includeTotals: false,
              includeSaldoAtual: false
            };
            currentPage.push(activeBlock);
            usedMm += hdrMm;
          };

          for (let i = 0; i < rowMax; i++) {
            const rMm = rowHeights[i];
            const isLast = i === rowMax - 1;
            const needed = isLast ? rMm + totalsMm + saldoAtualMm : rMm;

            if (!activeBlock) {
              const firstHdrMm = getAccountHeaderMm(showUnitHeader, currentPage.length === 0) + tableHeaderMm;
              if (currentPage.length > 0 && usedMm + firstHdrMm + rMm > currentBudget()) {
                pushNewPage();
              }
              openM1Block(placedAny);
              placedAny = true;
            } else if (activeBlock.rowIndices.length > 0 && usedMm + needed > currentBudget()) {
              pushNewPage();
              openM1Block(true);
            }

            activeBlock!.rowIndices.push(i);
            usedMm += rMm;
          }

          if (activeBlock) {
            activeBlock.includeTotals = true;
            activeBlock.includeSaldoAtual = !hideBalances;
            usedMm += totalsMm + saldoAtualMm;
          }
        } else {
          // Modelo 2: ENTRADAS e SAÍDAS em sequência vertical
          const accHdrMm = getAccountHeaderMm(showUnitHeader, currentPage.length === 0);
          const listHdrMm = 11;
          const listTotalMm = 7;
          const saldoAtualMm = !hideBalances ? 6.5 : 0;

          if (currentPage.length > 0 && usedMm + accHdrMm + listHdrMm + 8 > currentBudget()) {
            pushNewPage();
          }

          currentPage.push({
            kind: 'model2Header',
            section: sec,
            showUnitHeader,
            isContinuation: false
          });
          usedMm += getAccountHeaderMm(showUnitHeader, currentPage.length === 1);

          const lists: Array<{
            title: 'ENTRADAS' | 'SAÍDAS';
            items: ItemType[];
            totalLabel: string;
            totalVal: number;
          }> = [
            {
              title: 'ENTRADAS',
              items: sec.entradas,
              totalLabel: 'Total das Entradas:',
              totalVal: sec.totalEntradas
            },
            {
              title: 'SAÍDAS',
              items: sec.saidas,
              totalLabel: 'Total das Saídas:',
              totalVal: sec.totalSaidas
            }
          ];

          for (const lst of lists) {
            if (lst.items.length === 0) {
              ensureSpace(listHdrMm + 7 + listTotalMm);
              currentPage.push({
                kind: 'model2List',
                sectionId: sec.account.id,
                title: lst.title,
                items: [],
                isEmptySection: true,
                totalLabel: lst.totalLabel,
                totalVal: lst.totalVal,
                includeTotal: true,
                isContinuation: false
              });
              usedMm += listHdrMm + 7 + listTotalMm;
              continue;
            }

            let batch: ItemType[] = [];
            let batchCont = false;
            usedMm += listHdrMm;

            for (let i = 0; i < lst.items.length; i++) {
              const it = lst.items[i];
              const rMm = estimateModel2RowMm(it.name);
              const isLast = i === lst.items.length - 1;
              const needed = isLast ? rMm + listTotalMm : rMm;

              if (batch.length > 0 && usedMm + needed > currentBudget()) {
                currentPage.push({
                  kind: 'model2List',
                  sectionId: sec.account.id,
                  title: lst.title,
                  items: batch,
                  isEmptySection: false,
                  totalLabel: lst.totalLabel,
                  totalVal: lst.totalVal,
                  includeTotal: false,
                  isContinuation: batchCont
                });
                pushNewPage();
                batch = [];
                batchCont = true;
                currentPage.push({
                  kind: 'model2Header',
                  section: sec,
                  showUnitHeader: false,
                  isContinuation: true
                });
                usedMm += getAccountHeaderMm(false, true) + listHdrMm;
              }

              batch.push(it);
              usedMm += rMm;
            }

            if (batch.length > 0) {
              currentPage.push({
                kind: 'model2List',
                sectionId: sec.account.id,
                title: lst.title,
                items: batch,
                isEmptySection: false,
                totalLabel: lst.totalLabel,
                totalVal: lst.totalVal,
                includeTotal: true,
                isContinuation: batchCont
              });
              usedMm += listTotalMm;
            }
          }

          if (!hideBalances) {
            ensureSpace(saldoAtualMm);
            currentPage.push({ kind: 'model2SaldoAtual', section: sec });
            usedMm += saldoAtualMm;
          }
        }
      }

      // Quadros finais calibrados à altura real
      const detailedMm =
        showDetailedResults && reportData.accountSummaries.length > 0
          ? 15 +
            reportData.accountSummaries.reduce(
              (acc, a) => acc + estimateSummaryLabelLines(a.label) * 3.4 + 2.4,
              0
            )
          : 0;

      if (detailedMm > 0) {
        ensureSpace(detailedMm);
        currentPage.push({ kind: 'detailedResults' });
        usedMm += detailedMm;
      }

      if (
        !hideBalances &&
        reportData.unitSummaries &&
        (appliedFilters.groupByUnit || reportData.unitSummaries.length > 1)
      ) {
        for (const unitSum of reportData.unitSummaries) {
          const unitMm = 20;
          ensureSpace(unitMm);
          currentPage.push({ kind: 'unitSummary', unitSum });
          usedMm += unitMm;
        }
      }

      if (!hideBalances && (reportData.accountSummaries.length > 0 || reportData.sections.length > 0)) {
        const grandMm = 20;
        ensureSpace(grandMm);
        currentPage.push({ kind: 'grandSummary' });
        usedMm += grandMm;
      }
    }

    if (appliedFilters.includeSignatures && sigCount > 0) {
      const sigMm = 23;
      ensureSpace(sigMm);
      currentPage.push({ kind: 'signatures' });
      usedMm += sigMm;
    }

    if (currentPage.length > 0) {
      pages.push(currentPage);
    }
    if (pages.length === 0) {
      pages.push([{ kind: 'empty' }]);
    }

    const totalPages = pages.length;

    const renderAccountHeader = (
      sec: SectionType,
      showUnitHeader: boolean,
      isContinuation: boolean,
      topPadClass: string
    ) => {
      const bankMeta =
        sec.account.origin === 'BNC' && sec.account.agency && sec.account.account_number
          ? `${sec.account.agency}/${sec.account.account_number} - ${sec.account.name}`
          : sec.account.name;

      return (
        <div className={topPadClass}>
          {showUnitHeader && (
            <div className="pb-1 text-[10px] font-bold uppercase text-slate-900">
              Unidade / Polo: {sec.unitName || 'Matriz'}
            </div>
          )}
          <div className="flex items-baseline justify-between gap-2 pb-1 text-[10px] font-bold text-slate-950">
            <span>
              {sec.isConsolidated
                ? sec.account.name
                : `Conta: ${sec.account.code} - ${bankMeta}`}
              {isContinuation && (
                <span className="ml-1.5 text-[9px] font-semibold italic text-slate-500">
                  (continuação)
                </span>
              )}
            </span>
            {!isContinuation && !hideBalances && appliedFilters.includePreviousBalance && (
              <span className="tabular-nums flex items-baseline gap-3 whitespace-nowrap">
                <span>Saldo Anterior:</span>
                <span className="min-w-[20mm] text-right">
                  {formatCurrency(sec.previousBalance)}
                </span>
              </span>
            )}
          </div>
        </div>
      );
    };

    const renderBlock = (block: PageBlock, bIdx: number) => {
      if (block.kind === 'empty') {
        return (
          <div
            key={`empty-${bIdx}`}
            className="py-12 text-center text-xs text-slate-500 border-t border-b border-slate-200"
          >
            Nenhuma conta ou movimentação encontrada para o período e filtros selecionados.
          </div>
        );
      }

      if (block.kind === 'model1Section') {
        const { section: sec, showUnitHeader, isContinuation, rowIndices, includeTotals, includeSaldoAtual } =
          block;
        return (
          <div key={`m1-${sec.account.id}-${bIdx}`}>
            {renderAccountHeader(sec, showUnitHeader, isContinuation, bIdx > 0 ? 'pt-3.5' : 'pt-0.5')}
            <table className="w-full text-left border-collapse table-fixed text-[9.5px] leading-snug">
              <colgroup>
                <col className="w-[10mm]" />
                <col />
                <col className="w-[21mm]" />
                <col className="w-[10mm]" />
                <col />
                <col className="w-[21mm]" />
              </colgroup>
              <thead>
                <tr className="border-t-2 border-b border-[#0f2c59] font-bold text-slate-950 text-[9.5px]">
                  <th colSpan={3} className="py-1 px-1 text-center border-r border-slate-200">
                    ENTRADAS
                  </th>
                  <th colSpan={3} className="py-1 px-1 text-center">
                    SAÍDAS
                  </th>
                </tr>
                <tr className="border-b-2 border-[#0f2c59] italic font-bold text-[#0f2c59]">
                  <th className="py-1 px-1 text-center">Cód.</th>
                  <th className="py-1 px-1">Referência</th>
                  <th className="py-1 px-1 text-right border-r border-slate-200 whitespace-nowrap">
                    Valor
                  </th>
                  <th className="py-1 px-1 text-center">Cód.</th>
                  <th className="py-1 px-1">Referência</th>
                  <th className="py-1 px-1 text-right whitespace-nowrap">Valor</th>
                </tr>
              </thead>
              <tbody>
                {rowIndices.map(i => {
                  const ent = sec.entradas[i];
                  const sai = sec.saidas[i];
                  return (
                    <tr
                      key={i}
                      className={cn(
                        appliedFilters.showSeparatorLine && 'border-b border-slate-100',
                        'align-top'
                      )}
                    >
                      <td className="py-1 px-1 text-center tabular-nums text-slate-800">
                        {ent ? ent.reducedCode : ''}
                      </td>
                      <td className="py-1 px-1 text-slate-900 break-words">
                        {ent ? (
                          ent.name
                        ) : i === 0 && sec.entradas.length === 0 ? (
                          <span className="text-slate-400 italic">Sem entradas no período</span>
                        ) : (
                          ''
                        )}
                      </td>
                      <td className="py-1 px-1 text-right tabular-nums text-slate-900 whitespace-nowrap border-r border-slate-200">
                        {ent ? formatCurrency(ent.amount) : ''}
                      </td>
                      <td className="py-1 px-1 text-center tabular-nums text-slate-800">
                        {sai ? sai.reducedCode : ''}
                      </td>
                      <td className="py-1 px-1 text-slate-900 break-words">
                        {sai ? (
                          sai.name
                        ) : i === 0 && sec.saidas.length === 0 ? (
                          <span className="text-slate-400 italic">Sem saídas no período</span>
                        ) : (
                          ''
                        )}
                      </td>
                      <td className="py-1 px-1 text-right tabular-nums text-slate-900 whitespace-nowrap">
                        {sai ? formatCurrency(sai.amount) : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {includeTotals && (
                <tfoot>
                  <tr className="border-t border-slate-500 border-b-2 border-[#0f2c59] font-bold text-slate-950 text-[9.5px]">
                    <td />
                    <td className="py-1 px-1">Total das Entradas:</td>
                    <td className="py-1 px-1 text-right tabular-nums whitespace-nowrap border-r border-slate-200">
                      {formatLedgerNumber(sec.totalEntradas)}
                    </td>
                    <td />
                    <td className="py-1 px-1">Total das Saídas:</td>
                    <td className="py-1 px-1 text-right tabular-nums whitespace-nowrap">
                      {formatLedgerNumber(sec.totalSaidas)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
            {includeSaldoAtual && (
              <div className="flex items-baseline justify-end gap-5 pt-1 pb-1 border-b border-slate-300 text-[10px] font-bold text-slate-950 tabular-nums">
                <span>Saldo Atual:</span>
                <span className="min-w-[21mm] text-right">{formatCurrency(sec.finalBalance)}</span>
              </div>
            )}
          </div>
        );
      }

      if (block.kind === 'model2Header') {
        return (
          <React.Fragment key={`m2h-${block.section.account.id}-${bIdx}`}>
            {renderAccountHeader(
              block.section,
              block.showUnitHeader,
              block.isContinuation,
              bIdx > 0 ? 'pt-3.5' : 'pt-0.5'
            )}
          </React.Fragment>
        );
      }

      if (block.kind === 'model2List') {
        return (
          <div key={`m2l-${block.sectionId}-${block.title}-${bIdx}`} className="pt-1.5">
            <table className="w-full text-left border-collapse table-fixed text-[9.5px] leading-snug">
              <colgroup>
                <col className="w-[14mm]" />
                <col />
                <col className="w-[26mm]" />
              </colgroup>
              <thead>
                <tr className="border-t border-slate-400 text-slate-950 font-bold">
                  <th colSpan={3} className="py-1 px-1.5">
                    {block.title}
                    {block.isContinuation && (
                      <span className="ml-1.5 text-[8.5px] font-semibold italic text-slate-500">
                        (continuação)
                      </span>
                    )}
                  </th>
                </tr>
                <tr className="border-b-2 border-[#0f2c59] italic font-bold text-[#0f2c59]">
                  <th className="py-1 px-1.5 text-center">Cód.</th>
                  <th className="py-1 px-1.5">Referência</th>
                  <th className="py-1 px-1.5 text-right whitespace-nowrap">Valor</th>
                </tr>
              </thead>
              <tbody>
                {block.isEmptySection ? (
                  <tr>
                    <td colSpan={3} className="py-2 px-2 text-center text-slate-400 italic">
                      Sem lançamentos no período.
                    </td>
                  </tr>
                ) : (
                  block.items.map((it, idx) => (
                    <tr
                      key={`${it.reducedCode}-${idx}`}
                      className={cn(appliedFilters.showSeparatorLine && 'border-b border-slate-100')}
                    >
                      <td className="py-1 px-1.5 text-center tabular-nums">{it.reducedCode}</td>
                      <td className="py-1 px-1.5 break-words">{it.name}</td>
                      <td className="py-1 px-1.5 text-right tabular-nums whitespace-nowrap">
                        {formatCurrency(it.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {block.includeTotal && (
                <tfoot>
                  <tr className="border-t border-slate-700 border-b border-slate-900 font-bold text-slate-950">
                    <td />
                    <td className="py-1 px-1.5">{block.totalLabel}</td>
                    <td className="py-1 px-1.5 text-right tabular-nums whitespace-nowrap">
                      {formatCurrency(block.totalVal)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        );
      }

      if (block.kind === 'model2SaldoAtual') {
        return (
          <div
            key={`m2s-${block.section.account.id}-${bIdx}`}
            className="flex items-baseline justify-end gap-5 pt-1 pb-1 border-b border-slate-300 text-[10px] font-bold text-slate-950 tabular-nums"
          >
            <span>Saldo Atual:</span>
            <span className="min-w-[21mm] text-right">
              {formatCurrency(block.section.finalBalance)}
            </span>
          </div>
        );
      }

      if (block.kind === 'detailedResults') {
        return (
          <div key={`det-${bIdx}`} className={cn('space-y-1', bIdx > 0 ? 'pt-5' : 'pt-1')}>
            <h4 className="text-center text-[10.5px] font-bold uppercase tracking-wide text-slate-950">
              Detalhamento de Resultados
            </h4>
            <table className="w-full text-left border-collapse table-fixed text-[9.5px]">
              <colgroup>
                <col />
                <col className="w-[24mm]" />
                <col className="w-[24mm]" />
                <col className="w-[24mm]" />
                <col className="w-[24mm]" />
              </colgroup>
              <thead>
                <tr className="border-t border-slate-400 border-b-2 border-[#0f2c59] italic font-bold text-[#0f2c59]">
                  <th className="py-1 px-1.5 text-left">Conta Financeira</th>
                  <th className="py-1 px-1.5 text-right whitespace-nowrap">Saldo Anterior</th>
                  <th className="py-1 px-1.5 text-right whitespace-nowrap">Entradas</th>
                  <th className="py-1 px-1.5 text-right whitespace-nowrap">Saídas</th>
                  <th className="py-1 px-1.5 text-right whitespace-nowrap">Saldo Atual</th>
                </tr>
              </thead>
              <tbody>
                {reportData.accountSummaries.map((acc, idx) => (
                  <tr
                    key={acc.accountId}
                    className={cn(
                      idx === reportData.accountSummaries.length - 1
                        ? 'border-b-2 border-slate-950'
                        : 'border-b border-slate-200'
                    )}
                  >
                    <td className="py-1 px-1.5 font-bold text-slate-900">{acc.label}</td>
                    <td className="py-1 px-1.5 text-right tabular-nums whitespace-nowrap text-slate-800">
                      {formatLedgerNumber(acc.previousBalance)}
                    </td>
                    <td className="py-1 px-1.5 text-right tabular-nums whitespace-nowrap text-slate-800">
                      {formatLedgerNumber(acc.totalEntries)}
                    </td>
                    <td className="py-1 px-1.5 text-right tabular-nums whitespace-nowrap text-slate-800">
                      {formatLedgerNumber(acc.totalExits)}
                    </td>
                    <td className="py-1 px-1.5 text-right tabular-nums whitespace-nowrap font-bold text-slate-950">
                      {formatLedgerNumber(acc.finalBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }

      if (block.kind === 'unitSummary') {
        const { unitSum } = block;
        return (
          <div key={`us-${unitSum.unitId}-${bIdx}`} className="pt-4 space-y-1">
            <h4 className="text-center text-[10.5px] font-bold uppercase tracking-wide text-slate-950">
              Resumo: {unitSum.unitName}
            </h4>
            <table className="w-full border-collapse table-fixed text-[9.5px]">
              <colgroup>
                <col />
                <col className="w-[24mm]" />
                <col className="w-[24mm]" />
                <col className="w-[24mm]" />
                <col className="w-[24mm]" />
              </colgroup>
              <thead>
                <tr className="border-t border-slate-400 border-b-2 border-[#0f2c59] italic font-bold text-[#0f2c59]">
                  <th className="py-1 px-1.5 text-left">Unidade / Polo</th>
                  <th className="py-1 px-1.5 text-right whitespace-nowrap">Saldo Anterior</th>
                  <th className="py-1 px-1.5 text-right whitespace-nowrap">Entradas</th>
                  <th className="py-1 px-1.5 text-right whitespace-nowrap">Saídas</th>
                  <th className="py-1 px-1.5 text-right whitespace-nowrap">Saldo Atual</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b-2 border-slate-950 tabular-nums font-medium text-slate-950">
                  <td className="py-1 px-1.5 font-bold">{unitSum.unitName}</td>
                  <td className="py-1 px-1.5 text-right whitespace-nowrap">
                    {formatLedgerNumber(unitSum.previousBalance)}
                  </td>
                  <td className="py-1 px-1.5 text-right whitespace-nowrap">
                    {formatLedgerNumber(unitSum.totalEntries)}
                  </td>
                  <td className="py-1 px-1.5 text-right whitespace-nowrap">
                    {formatLedgerNumber(unitSum.totalExits)}
                  </td>
                  <td className="py-1 px-1.5 text-right whitespace-nowrap font-bold">
                    {formatLedgerNumber(unitSum.finalBalance)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        );
      }

      if (block.kind === 'grandSummary') {
        return (
          <div key={`gs-${bIdx}`} className="pt-4 space-y-1">
            <h4 className="text-center text-[10.5px] font-bold uppercase tracking-wide text-slate-950">
              Resumo Geral
            </h4>
            <table className="w-full border-collapse table-fixed text-[9.5px]">
              <colgroup>
                <col />
                <col className="w-[24mm]" />
                <col className="w-[24mm]" />
                <col className="w-[24mm]" />
                <col className="w-[24mm]" />
              </colgroup>
              <thead>
                <tr className="border-t border-slate-400 border-b-2 border-[#0f2c59] italic font-bold text-[#0f2c59]">
                  <th className="py-1 px-1.5 text-left">Consolidado</th>
                  <th className="py-1 px-1.5 text-right whitespace-nowrap">Saldo Anterior</th>
                  <th className="py-1 px-1.5 text-right whitespace-nowrap">Entradas</th>
                  <th className="py-1 px-1.5 text-right whitespace-nowrap">Saídas</th>
                  <th className="py-1 px-1.5 text-right whitespace-nowrap">Saldo Atual</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b-2 border-slate-950 tabular-nums font-bold text-slate-950">
                  <td className="py-1 px-1.5">Total Geral do Período</td>
                  <td className="py-1 px-1.5 text-right whitespace-nowrap">
                    {formatLedgerNumber(reportData.grandPreviousBalance)}
                  </td>
                  <td className="py-1 px-1.5 text-right whitespace-nowrap">
                    {formatLedgerNumber(reportData.grandTotalEntries)}
                  </td>
                  <td className="py-1 px-1.5 text-right whitespace-nowrap">
                    {formatLedgerNumber(reportData.grandTotalExits)}
                  </td>
                  <td className="py-1 px-1.5 text-right whitespace-nowrap">
                    {formatLedgerNumber(reportData.grandFinalBalance)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        );
      }

      // Assinaturas ancoradas acima do rodapé institucional
      return (
        <div
          key={`sig-${bIdx}`}
          className={cn(
            'mt-auto pt-10 pb-5 w-full max-w-[160mm] mx-auto grid gap-12',
            sigCount === 1
              ? 'grid-cols-1 max-w-xs'
              : sigCount === 2
                ? 'grid-cols-2'
                : 'grid-cols-3'
          )}
        >
          {appliedFilters.signatories.map((sig, i) => {
            const trimmedName = String(sig.name || '').trim();
            return (
              <div key={i} className="text-center pt-5">
                <div className="border-t border-slate-900 pt-1.5 space-y-0.5">
                  {trimmedName && (
                    <div className="text-[9.5px] font-bold uppercase text-slate-950">
                      {trimmedName}
                    </div>
                  )}
                  <div className="text-[9.5px] font-bold uppercase text-slate-900">
                    {sig.role || 'Assinatura'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      );
    };

    return pages.map((pageBlocks, pIdx) => (
      <StandardReportSheet
        key={`prestacao-page-${pIdx}`}
        inst={institution}
        title={reportTitle}
        filterText={pIdx === 0 ? headerFilterText : ''}
        hideEmission={pIdx > 0}
        pageNumber={pIdx + 1}
        totalPages={totalPages}
      >
        <div className="flex-1 min-h-0 flex flex-col">
          {pageBlocks.map((block, bIdx) => renderBlock(block, bIdx))}
        </div>
      </StandardReportSheet>
    ));
  };

  return (
    <div className="space-y-2.5 print:space-y-0">
      <div className="print:hidden">
        <PageHeader
          icon={FileCheck2}
          title="Prestação de Contas"
          description="Demonstrativo consolidado de receitas e despesas por conta contábil e financeira com impressão e exportação A4"
          className="mb-1 sm:mb-1.5"
        >
          <button
            type="button"
            onClick={() => navigate('/treasury')}
            className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
          >
            <Wallet size={14} className="text-slate-600" />
            <span>Caixa e Bancos</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/boletim-financeiro')}
            className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
          >
            <FileBarChart2 size={14} className="text-indigo-600" />
            <span>Boletim Financeiro</span>
          </button>
        </PageHeader>
      </div>

      {notice && (
        <div
          className={cn(
            'px-3 py-2 rounded-xl border flex items-center justify-between gap-3 text-xs font-bold print:hidden',
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          )}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            <span>{notice.message}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="p-0.5 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="print:hidden">
        <TreasurySchemaBanner
          missingTables={missingTables}
          onRecheck={loadData}
          isChecking={isLoading}
        />
      </div>

      {/* PAINEL DE FILTROS DA PRESTAÇÃO DE CONTAS (COMPACTO PARA TELA CHEIA 1366x768) */}
      <div className="bg-white rounded-xl border border-slate-300 p-3 sm:p-4 space-y-3 text-xs print:hidden shadow-xs">
        {/* BLOCO 1: GERAL */}
        <fieldset className="border border-slate-300 rounded-lg px-3 pt-1.5 pb-2.5">
          <legend className="px-1.5 text-[11px] font-bold text-slate-800">Geral</legend>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            {/* 1. Visão (Unidade/Polo - inicia com unidade ativa) */}
            <div className="md:col-span-6 lg:col-span-3">
              <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                Visão <span className="text-rose-600">*</span>
              </label>
              <select
                value={draftFilters.visionUnitId || selectedUnitId || 'matriz'}
                disabled={isRestricted}
                onChange={e => {
                  const nextVision = e.target.value;
                  setVisionTouched(true);
                  setFinCodeInput('');
                  setFinCodeError(null);
                  setDraftFilters(prev => ({
                    ...prev,
                    visionUnitId: nextVision,
                    financialAccountId: 'all',
                    financialAccountCode: '',
                    financialAccountIds: []
                  }));
                }}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-slate-900 text-xs"
              >
                {!isRestricted && <option value="all">Todas as Unidades / Geral</option>}
                {activeUnits.map(u => (
                  <option key={u.id} value={u.id}>
                    {u.name} {u.id === selectedUnitId ? '(Ativa)' : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Período Inicial e Final (1º dia do mês vigente até data atual) */}
            <div className="md:col-span-6 lg:col-span-4">
              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1">
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                    Período inicial <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    value={draftFilters.startDate}
                    onChange={e =>
                      setDraftFilters(prev => ({ ...prev, startDate: e.target.value }))
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg font-medium text-xs"
                  />
                </div>
                <span className="px-2 py-1.5 bg-slate-100 border border-slate-300 rounded-lg font-bold text-slate-600 text-center text-xs">
                  a
                </span>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                    Período final <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    value={draftFilters.endDate}
                    onChange={e =>
                      setDraftFilters(prev => ({ ...prev, endDate: e.target.value }))
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg font-medium text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Origem Lançamento */}
            <div className="md:col-span-4 lg:col-span-2">
              <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                Origem lançamento <span className="text-rose-600">*</span>
              </label>
              <div className="relative flex items-center">
                <select
                  value={draftFilters.origin}
                  onChange={e => {
                    const nextOrigin = e.target.value as 'TODOS' | 'CAX' | 'BNC';
                    setFinCodeInput('');
                    setFinCodeError(null);
                    setDraftFilters(prev => ({
                      ...prev,
                      origin: nextOrigin,
                      financialAccountType:
                        nextOrigin === 'CAX' || nextOrigin === 'BNC'
                          ? nextOrigin
                          : prev.financialAccountType,
                      financialAccountId: 'all',
                      financialAccountCode: '',
                      financialAccountIds: []
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 pr-7 border border-slate-300 rounded-lg bg-white font-semibold text-xs"
                >
                  <option value="TODOS">Todos(as)</option>
                  <option value="CAX">CAX - Caixa</option>
                  <option value="BNC">BNC - Banco</option>
                </select>
                {draftFilters.origin !== 'TODOS' && (
                  <button
                    type="button"
                    title="Limpar filtro de origem (Todos)"
                    onClick={() =>
                      setDraftFilters(prev => ({
                        ...prev,
                        origin: 'TODOS',
                        financialAccountId: 'all',
                        financialAccountCode: ''
                      }))
                    }
                    className="absolute right-6 p-0.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            {/* Modelo + Ordenar por */}
            <div className="md:col-span-8 lg:col-span-3">
              <div className="grid grid-cols-12 gap-1.5 items-end">
                <div className="col-span-7">
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                    Modelo
                  </label>
                  <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 border border-slate-200 rounded-lg bg-slate-50/70">
                    <label
                      title="Modelo 1: Entradas e Saídas lado a lado por conta"
                      className="inline-flex items-center gap-1 cursor-pointer font-semibold text-slate-700 text-[11px]"
                    >
                      <input
                        type="radio"
                        name="prestacao_model"
                        checked={(draftFilters.model || 'modelo1') === 'modelo1'}
                        onChange={() => setDraftFilters(prev => ({ ...prev, model: 'modelo1' }))}
                      />
                      <span>Modelo 1</span>
                    </label>
                    <label
                      title="Modelo 2: Entradas e Saídas em blocos verticais"
                      className="inline-flex items-center gap-1 cursor-pointer font-semibold text-slate-700 text-[11px]"
                    >
                      <input
                        type="radio"
                        name="prestacao_model"
                        checked={draftFilters.model === 'modelo2'}
                        onChange={() => setDraftFilters(prev => ({ ...prev, model: 'modelo2' }))}
                      />
                      <span>Modelo 2</span>
                    </label>
                  </div>
                </div>
                <div className="col-span-5">
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                    Ordenar por
                  </label>
                  <select
                    value={draftFilters.sortBy || 'codigo'}
                    onChange={e =>
                      setDraftFilters(prev => ({
                        ...prev,
                        sortBy: e.target.value as PrestacaoSortOption
                      }))
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-xs"
                  >
                    <option value="codigo">Código</option>
                    <option value="descricao">Descrição</option>
                    <option value="valor">Valor</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        </fieldset>

        {/* GRADE PRINCIPAL: OPÇÕES DE IMPRESSÃO (ESQUERDA) + SELEÇÕES DE CONTAS (DIREITA) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
          {/* BLOCO 2: OPÇÕES DE IMPRESSÃO */}
          <fieldset className="lg:col-span-5 border border-slate-300 rounded-lg px-3 pt-1.5 pb-2.5 flex flex-col justify-between">
            <legend className="px-1.5 text-[11px] font-bold text-slate-800">
              Opções de impressão
            </legend>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5 text-slate-700 font-semibold text-[11px]">
              {/* Coluna 1 */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftFilters.groupByAccount !== false}
                    onChange={e =>
                      setDraftFilters(prev => ({ ...prev, groupByAccount: e.target.checked }))
                    }
                  />
                  <span>Agrupar por conta/banco</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draftFilters.groupByUnit)}
                    onChange={e =>
                      setDraftFilters(prev => ({ ...prev, groupByUnit: e.target.checked }))
                    }
                  />
                  <span>Agrupar unidades/polos</span>
                </label>

                <div className="space-y-1">
                  <label className="flex items-start gap-2 cursor-pointer leading-snug">
                    <input
                      type="checkbox"
                      className="mt-0.5 shrink-0"
                      checked={Boolean(draftFilters.pageBreakByUnitOrCostCenter)}
                      onChange={e =>
                        setDraftFilters(prev => ({
                          ...prev,
                          pageBreakByUnitOrCostCenter: e.target.checked
                        }))
                      }
                    />
                    <span>Quebrar página por unidade/centro</span>
                  </label>
                  {draftFilters.pageBreakByUnitOrCostCenter && (
                    <select
                      value={draftFilters.pageBreakScope || 'unidade'}
                      onChange={e =>
                        setDraftFilters(prev => ({
                          ...prev,
                          pageBreakScope: e.target.value as 'unidade' | 'centro_custo'
                        }))
                      }
                      className="ml-5 px-2 py-0.5 text-[10.5px] border border-slate-300 rounded bg-white font-semibold"
                    >
                      <option value="unidade">Unidade / Polo</option>
                      <option value="centro_custo">Centro de Custo</option>
                    </select>
                  )}
                </div>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draftFilters.hideBalancesForMural)}
                    onChange={e =>
                      setDraftFilters(prev => ({
                        ...prev,
                        hideBalancesForMural: e.target.checked
                      }))
                    }
                  />
                  <span>Ocultar saldos para mural</span>
                </label>

                <div className="flex items-center gap-1.5">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draftFilters.includeFutureEntries)}
                      onChange={e =>
                        setDraftFilters(prev => ({
                          ...prev,
                          includeFutureEntries: e.target.checked
                        }))
                      }
                    />
                    <span>Mostrar lançamentos futuros</span>
                  </label>
                  <span
                    title="Inclui lançamentos pendentes e movimentações com data posterior à data atual dentro do período informado."
                    className="text-slate-500 hover:text-slate-800 cursor-help inline-flex items-center"
                  >
                    <HelpCircle size={13} />
                  </span>
                </div>
              </div>

              {/* Coluna 2 */}
              <div className="space-y-1.5">
                <label
                  className={cn(
                    'flex items-center gap-2 cursor-pointer',
                    draftFilters.hideBalancesForMural && 'opacity-50'
                  )}
                >
                  <input
                    type="checkbox"
                    disabled={Boolean(draftFilters.hideBalancesForMural)}
                    checked={draftFilters.detailedResults !== false}
                    onChange={e =>
                      setDraftFilters(prev => ({ ...prev, detailedResults: e.target.checked }))
                    }
                  />
                  <span>Detalhar resultados</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftFilters.showSeparatorLine !== false}
                    onChange={e =>
                      setDraftFilters(prev => ({ ...prev, showSeparatorLine: e.target.checked }))
                    }
                  />
                  <span>Desenhar linha de separação</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftFilters.hideInactiveAccounts !== false}
                    onChange={e =>
                      setDraftFilters(prev => ({
                        ...prev,
                        hideInactiveAccounts: e.target.checked
                      }))
                    }
                  />
                  <span>Não mostrar bancos/contas inativas</span>
                </label>

                <label
                  className={cn(
                    'flex items-center gap-2 cursor-pointer',
                    draftFilters.hideBalancesForMural && 'opacity-50'
                  )}
                >
                  <input
                    type="checkbox"
                    disabled={Boolean(draftFilters.hideBalancesForMural)}
                    checked={draftFilters.includePreviousBalance}
                    onChange={e =>
                      setDraftFilters(prev => ({
                        ...prev,
                        includePreviousBalance: e.target.checked
                      }))
                    }
                  />
                  <span>Incluir saldo anterior</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draftFilters.consolidate)}
                    onChange={e =>
                      setDraftFilters(prev => ({ ...prev, consolidate: e.target.checked }))
                    }
                  />
                  <span>Consolidar</span>
                </label>
              </div>
            </div>

            {/* Assinaturas e botão Assinantes */}
            <div className="pt-2 mt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftFilters.includeSignatures}
                  onChange={e =>
                    setDraftFilters(prev => ({ ...prev, includeSignatures: e.target.checked }))
                  }
                />
                <span>Apresentar campos para assinatura no relatório</span>
              </label>

              <button
                type="button"
                onClick={() => setShowSignatoriesModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#2f4b7c] hover:bg-[#253c66] text-white font-bold text-[11px] shadow-xs transition-colors cursor-pointer"
              >
                <Users size={13} />
                <span>Assinantes ({draftFilters.signatories.length})</span>
              </button>
            </div>
          </fieldset>

          {/* COLUNA DIREITA: SELEÇÃO DE CONTAS CONTÁBEIS + CONTAS FINANCEIRAS */}
          <div className="lg:col-span-7 flex flex-col gap-3">
            {/* BLOCO 3: TIPO DE SELEÇÃO DE CONTA(S) */}
            <fieldset className="border border-slate-300 rounded-lg px-3 pt-1.5 pb-2.5 space-y-2">
              <legend className="px-1.5 text-[11px] font-bold text-slate-800">
                Tipo de seleção de conta(s)
              </legend>

              <div className="flex flex-wrap items-end gap-2">
                <div className="w-full sm:w-48">
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                    Conta
                  </label>
                  <select
                    value={chartMode}
                    onChange={e => {
                      const nextMode = e.target.value as BoletimAccountSelectionMode;
                      setDraftFilters(prev => ({ ...prev, chartSelectionMode: nextMode }));
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-xs"
                  >
                    <option value="todas">Todas</option>
                    <option value="especifica">Específica</option>
                    <option value="intervalo">Intervalo (De X a X)</option>
                    <option value="multi">Multi-seleção</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setChartLookupQuery('');
                    setChartLookupTarget(
                      chartMode === 'especifica'
                        ? 'specific'
                        : chartMode === 'intervalo'
                          ? 'from'
                          : 'multi'
                    );
                  }}
                  className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
                >
                  <Search size={13} />
                  <span>Visualizar</span>
                </button>

                {chartMode === 'todas' && (
                  <p className="text-[11px] text-slate-500 font-medium pb-1 flex-1 min-w-[200px]">
                    Todas as contas contábeis e históricos padrão serão incluídos.
                  </p>
                )}
              </div>

              {chartMode === 'especifica' && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <div className="md:col-span-3 relative">
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                      Código *
                    </label>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={specificCodeInput}
                        onChange={e => handleChartCodeChange('specific', e.target.value)}
                        placeholder="Cód."
                        className="w-full px-2 py-1.5 pr-7 border border-slate-300 rounded-lg font-mono text-xs"
                      />
                      <button
                        type="button"
                        title="Pesquisar conta por código"
                        onClick={() => {
                          setChartLookupQuery(specificCodeInput);
                          setChartLookupTarget('specific');
                        }}
                        className="absolute right-2 text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        <Search size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="md:col-span-9">
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                      Histórico padrão / Conta contábil *
                    </label>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        value={draftFilters.chartSpecificHistory || ''}
                        onChange={e =>
                          setDraftFilters(prev => ({
                            ...prev,
                            chartSpecificHistory: e.target.value
                          }))
                        }
                        placeholder="Digite ou pesquise o histórico padrão da conta"
                        className="w-full px-2.5 py-1.5 pr-12 border border-slate-300 rounded-lg text-xs"
                      />
                      {draftFilters.chartSpecificHistory && (
                        <button
                          type="button"
                          title="Limpar conta específica"
                          onClick={() => {
                            setSpecificCodeInput('');
                            setDraftFilters(prev => ({
                              ...prev,
                              chartSpecificCode: null,
                              chartSpecificHistory: ''
                            }));
                          }}
                          className="absolute right-7 text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          <X size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Pesquisar conta contábil e histórico padrão"
                        onClick={() => {
                          setChartLookupQuery(draftFilters.chartSpecificHistory || '');
                          setChartLookupTarget('specific');
                        }}
                        className="absolute right-2 text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        <Search size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {chartMode === 'intervalo' && (
                <div className="grid grid-cols-1 xl:grid-cols-[1fr_auto_1fr] gap-2 items-end">
                  <div className="grid grid-cols-12 gap-1.5 items-end">
                    <div className="col-span-4">
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                        Cód. (De) *
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={fromCodeInput}
                          onChange={e => handleChartCodeChange('from', e.target.value)}
                          placeholder="Cód."
                          className="w-full px-2 py-1.5 pr-6 border border-slate-300 rounded-lg font-mono text-xs"
                        />
                        <button
                          type="button"
                          title="Buscar conta inicial"
                          onClick={() => {
                            setChartLookupQuery(fromCodeInput);
                            setChartLookupTarget('from');
                          }}
                          className="absolute right-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          <Search size={12} />
                        </button>
                      </div>
                    </div>
                    <div className="col-span-8">
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                        Histórico padrão *
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          value={draftFilters.chartFromHistory || ''}
                          onChange={e =>
                            setDraftFilters(prev => ({
                              ...prev,
                              chartFromHistory: e.target.value
                            }))
                          }
                          placeholder="Conta inicial"
                          className="w-full px-2 py-1.5 pr-11 border border-slate-300 rounded-lg text-xs"
                        />
                        {(fromCodeInput || draftFilters.chartFromHistory) && (
                          <button
                            type="button"
                            title="Limpar conta inicial"
                            onClick={() => {
                              setFromCodeInput('');
                              setDraftFilters(prev => ({
                                ...prev,
                                reducedCodeFrom: null,
                                chartFromHistory: ''
                              }));
                            }}
                            className="absolute right-6 text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        )}
                        <button
                          type="button"
                          title="Pesquisar conta inicial"
                          onClick={() => {
                            setChartLookupQuery(draftFilters.chartFromHistory || '');
                            setChartLookupTarget('from');
                          }}
                          className="absolute right-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          <Search size={12} />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="text-center font-bold text-slate-700 py-1.5 px-0.5">a</div>

                  <div className="grid grid-cols-12 gap-1.5 items-end">
                    <div className="col-span-4">
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                        Cód. (Até) *
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={toCodeInput}
                          onChange={e => handleChartCodeChange('to', e.target.value)}
                          placeholder="Cód."
                          className="w-full px-2 py-1.5 pr-6 border border-slate-300 rounded-lg font-mono text-xs"
                        />
                        <button
                          type="button"
                          title="Buscar conta final"
                          onClick={() => {
                            setChartLookupQuery(toCodeInput);
                            setChartLookupTarget('to');
                          }}
                          className="absolute right-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          <Search size={12} />
                        </button>
                      </div>
                    </div>
                    <div className="col-span-8">
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                        Histórico padrão *
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          value={draftFilters.chartToHistory || ''}
                          onChange={e =>
                            setDraftFilters(prev => ({ ...prev, chartToHistory: e.target.value }))
                          }
                          placeholder="Conta final"
                          className="w-full px-2 py-1.5 pr-11 border border-slate-300 rounded-lg text-xs"
                        />
                        {(toCodeInput || draftFilters.chartToHistory) && (
                          <button
                            type="button"
                            title="Limpar conta final"
                            onClick={() => {
                              setToCodeInput('');
                              setDraftFilters(prev => ({
                                ...prev,
                                reducedCodeTo: null,
                                chartToHistory: ''
                              }));
                            }}
                            className="absolute right-6 text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        )}
                        <button
                          type="button"
                          title="Pesquisar conta final"
                          onClick={() => {
                            setChartLookupQuery(draftFilters.chartToHistory || '');
                            setChartLookupTarget('to');
                          }}
                          className="absolute right-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          <Search size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {chartMode === 'multi' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="w-36">
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                        Cód. Reduzido
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={multiChartCodeInput}
                        onChange={e => setMultiChartCodeInput(e.target.value.replace(/[^\d]/g, ''))}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddMultiChartCode();
                          }
                        }}
                        placeholder="Ex: 357"
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-lg font-mono text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAddMultiChartCode}
                      className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.new)}
                    >
                      <Plus size={13} />
                      <span>Adicionar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChartLookupQuery('');
                        setChartLookupTarget('multi');
                      }}
                      className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
                    >
                      <Search size={13} />
                      <span>Selecionar ({(draftFilters.chartMultiCodes || []).length})</span>
                    </button>
                  </div>

                  {(draftFilters.chartMultiCodes || []).length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 max-h-16 overflow-y-auto">
                      {(draftFilters.chartMultiCodes || []).map(rc => {
                        const info = chartByReducedMap.get(rc);
                        return (
                          <div
                            key={rc}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 border border-slate-300 rounded text-[10.5px] font-semibold text-slate-800"
                          >
                            <span className="font-mono font-bold">{rc}</span>
                            {info && (
                              <span className="truncate max-w-[180px] text-slate-600">
                                · {info.standardHistory}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setDraftFilters(prev => ({
                                  ...prev,
                                  chartMultiCodes: (prev.chartMultiCodes || []).filter(
                                    c => c !== rc
                                  )
                                }))
                              }
                              className="text-slate-500 hover:text-rose-600 cursor-pointer"
                            >
                              <X size={11} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Nenhuma conta adicionada ainda (todas serão consideradas até selecionar).
                    </p>
                  )}
                </div>
              )}
            </fieldset>

            {/* BLOCO 4: TIPOS DE SELEÇÃO DE CONTAS FINANCEIRAS (CAIXA / BANCO) */}
            <fieldset className="border border-slate-300 rounded-lg px-3 pt-1.5 pb-2.5 space-y-2 flex-1">
              <legend className="px-1.5 text-[11px] font-bold text-slate-800">
                Tipos de seleção de contas financeiras
              </legend>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800 text-[11px]">
                  <input
                    type="checkbox"
                    checked={Boolean(draftFilters.filterByFinancialAccount)}
                    onChange={e => {
                      const checked = e.target.checked;
                      setFinCodeInput('');
                      setFinCodeError(null);
                      setDraftFilters(prev => ({
                        ...prev,
                        filterByFinancialAccount: checked,
                        financialAccountType: undefined,
                        financialSelectionMode: 'todos',
                        financialAccountId: 'all',
                        financialAccountCode: '',
                        financialAccountIds: []
                      }));
                    }}
                  />
                  <span>Filtrar por caixa/banco</span>
                </label>

                <div className="flex items-center gap-4 text-[11px]">
                  <label
                    className={cn(
                      'inline-flex items-center gap-1.5 font-semibold',
                      draftFilters.filterByFinancialAccount
                        ? 'cursor-pointer text-slate-800'
                        : 'opacity-50 cursor-not-allowed text-slate-500'
                    )}
                  >
                    <input
                      type="radio"
                      name="pc_fin_acc_type"
                      disabled={!draftFilters.filterByFinancialAccount}
                      checked={draftFilters.financialAccountType === 'CAX'}
                      onChange={() => {
                        setFinCodeInput('');
                        setFinCodeError(null);
                        setDraftFilters(prev => ({
                          ...prev,
                          origin:
                            prev.origin !== 'TODOS' && prev.origin !== 'CAX' ? 'TODOS' : prev.origin,
                          financialAccountType: 'CAX',
                          financialSelectionMode: 'todos',
                          financialAccountId: 'all',
                          financialAccountCode: '',
                          financialAccountIds: []
                        }));
                        setTimeout(() => finCodeInputRef.current?.focus(), 0);
                      }}
                    />
                    <span>Caixa</span>
                  </label>

                  <label
                    className={cn(
                      'inline-flex items-center gap-1.5 font-semibold',
                      draftFilters.filterByFinancialAccount
                        ? 'cursor-pointer text-slate-800'
                        : 'opacity-50 cursor-not-allowed text-slate-500'
                    )}
                  >
                    <input
                      type="radio"
                      name="pc_fin_acc_type"
                      disabled={!draftFilters.filterByFinancialAccount}
                      checked={draftFilters.financialAccountType === 'BNC'}
                      onChange={() => {
                        setFinCodeInput('');
                        setFinCodeError(null);
                        setDraftFilters(prev => ({
                          ...prev,
                          origin:
                            prev.origin !== 'TODOS' && prev.origin !== 'BNC' ? 'TODOS' : prev.origin,
                          financialAccountType: 'BNC',
                          financialSelectionMode: 'todos',
                          financialAccountId: 'all',
                          financialAccountCode: '',
                          financialAccountIds: []
                        }));
                        setTimeout(() => finCodeInputRef.current?.focus(), 0);
                      }}
                    />
                    <span>Banco</span>
                  </label>
                </div>
              </div>

              <div
                className={cn(
                  'transition-opacity',
                  !hasFinTypeSelected && 'opacity-50 pointer-events-none'
                )}
              >
                {finMode !== 'multi' ? (
                  <div className="space-y-1">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                          {finTypeLabel}
                        </label>
                        <select
                          disabled={!hasFinTypeSelected}
                          value={finMode}
                          onChange={e => {
                            const nextFinMode = e.target.value as BoletimFinancialSelectionMode;
                            setFinCodeError(null);
                            if (nextFinMode !== 'especifico') {
                              setFinCodeInput('');
                            }
                            setDraftFilters(prev => ({
                              ...prev,
                              financialSelectionMode: nextFinMode,
                              financialAccountId: nextFinMode === 'especifico' ? prev.financialAccountId : 'all',
                              financialAccountCode: nextFinMode === 'especifico' ? prev.financialAccountCode : ''
                            }));
                            if (nextFinMode === 'especifico') {
                              setTimeout(() => finCodeInputRef.current?.focus(), 0);
                            }
                          }}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-xs"
                        >
                          <option value="todos">Todos</option>
                          <option value="especifico">Específico</option>
                          <option value="multi">Multi-seleção</option>
                        </select>
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                          Código {finMode === 'especifico' && <span className="text-rose-600">*</span>}
                        </label>
                        <div className="relative flex items-center">
                          <input
                            ref={finCodeInputRef}
                            type="text"
                            inputMode={allScopedFinCodesNumeric ? 'numeric' : 'text'}
                            disabled={!hasFinTypeSelected}
                            value={finCodeInput}
                            onChange={e => handleFinCodeChange(e.target.value)}
                            onBlur={() => commitFinCodeInput(true)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitFinCodeInput(true);
                              }
                            }}
                            aria-invalid={Boolean(finCodeError)}
                            placeholder=""
                            className={cn(
                              'w-full px-2 py-1.5 pr-7 border rounded-lg font-mono text-xs focus:outline-none',
                              finCodeError
                                ? 'border-rose-500 bg-rose-50/40 ring-1 ring-rose-300'
                                : selectedSpecificFinAccount
                                  ? 'border-emerald-400 bg-emerald-50/30'
                                  : 'border-slate-300'
                            )}
                          />
                          <button
                            type="button"
                            disabled={!hasFinTypeSelected}
                            onClick={() => {
                              setFinLookupQuery('');
                              setShowFinLookupModal(true);
                            }}
                            className="absolute right-2 text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            <Search size={13} />
                          </button>
                        </div>
                      </div>

                      <div className="sm:col-span-6">
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                          {draftFilters.financialAccountType ? `Conta (${finTypeLabel})` : 'Conta'}{' '}
                          {finMode === 'especifico' && <span className="text-rose-600">*</span>}
                        </label>
                        <select
                          disabled={!hasFinTypeSelected}
                          value={selectedSpecificFinAccount?.id || 'all'}
                          onChange={e => {
                            const chosenId = e.target.value;
                            const matched = scopedFinancialAccounts.find(a => a.id === chosenId);
                            setFinCodeInput(matched ? String(matched.code) : '');
                            setFinCodeError(null);
                            setDraftFilters(prev => ({
                              ...prev,
                              financialSelectionMode: matched ? 'especifico' : 'todos',
                              financialAccountId: chosenId,
                              financialAccountCode: matched ? String(matched.code) : ''
                            }));
                          }}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-xs"
                        >
                          <option value="all">
                            {!hasFinTypeSelected
                              ? ''
                              : finMode === 'todos'
                                ? `Todos (${scopedFinancialAccounts.length})`
                                : `Selecione o ${finTypeLabel.toLowerCase()}`}
                          </option>
                          {scopedFinancialAccounts.map(acc => (
                            <option key={acc.id} value={acc.id}>
                              {acc.code} - {acc.name}
                              {acc.bank_name ? ` (${acc.bank_name})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {finCodeError && (
                      <p className="text-[10.5px] font-semibold text-rose-600">{finCodeError}</p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="w-40">
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                          {finTypeLabel}
                        </label>
                        <select
                          disabled={!draftFilters.filterByFinancialAccount}
                          value={finMode}
                          onChange={e => {
                            const nextFinMode = e.target.value as BoletimFinancialSelectionMode;
                            setDraftFilters(prev => ({
                              ...prev,
                              financialSelectionMode: nextFinMode
                            }));
                          }}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-xs"
                        >
                          <option value="todos">Todos</option>
                          <option value="especifico">Específico</option>
                          <option value="multi">Multi-seleção</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFinLookupQuery('');
                          setShowFinLookupModal(true);
                        }}
                        className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
                      >
                        <Filter size={13} />
                        <span>
                          Selecionar Contas ({(draftFilters.financialAccountIds || []).length})
                        </span>
                      </button>
                      {(draftFilters.financialAccountIds || []).length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftFilters(prev => ({ ...prev, financialAccountIds: [] }))
                          }
                          className="text-[11px] font-bold text-rose-600 hover:underline pb-1.5 cursor-pointer"
                        >
                          Limpar seleção
                        </button>
                      )}
                    </div>

                    {(draftFilters.financialAccountIds || []).length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 max-h-16 overflow-y-auto">
                        {(draftFilters.financialAccountIds || []).map(fid => {
                          const acc = accounts.find(a => a.id === fid);
                          if (!acc) return null;
                          return (
                            <div
                              key={fid}
                              className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 border border-slate-300 rounded text-[10.5px] font-semibold text-slate-800"
                            >
                              <span className="font-mono font-bold">{acc.code}</span>
                              <span>· {acc.name}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftFilters(prev => ({
                                    ...prev,
                                    financialAccountIds: (
                                      prev.financialAccountIds || []
                                    ).filter(id => id !== fid)
                                  }))
                                }
                                className="text-slate-500 hover:text-rose-600 cursor-pointer"
                              >
                                <X size={11} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        Nenhuma conta selecionada (clique em Selecionar Contas).
                      </p>
                    )}
                  </div>
                )}
              </div>
            </fieldset>
          </div>
        </div>

        {/* BARRA DE AÇÕES: GERAR, VISUALIZAR, EXPORTAR PDF */}
        <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 text-[11px] text-slate-600">
            <span>
              Última geração:{' '}
              <strong className="text-slate-800 tabular-nums">{generatedAt}</strong>
            </span>
            {hasPendingChanges && (
              <span className="text-amber-700 font-bold">
                · Filtros alterados (clique em Gerar, Visualizar ou Exportar PDF)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadData}
              className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
            >
              <RefreshCw size={13} className={cn(isLoading && 'animate-spin')} />
              <span>Atualizar Dados</span>
            </button>

            <button
              type="button"
              onClick={handleGenerate}
              disabled={isLoading}
              className={cn('px-3.5 py-1.5 text-xs font-bold', SYS_BTN.save)}
            >
              <Play size={13} />
              <span>Gerar</span>
            </button>

            <button
              type="button"
              onClick={handleOpenPreview}
              disabled={isLoading}
              className={cn('px-3.5 py-1.5 text-xs font-bold', SYS_BTN.doc)}
            >
              <Eye size={13} />
              <span>Visualizar</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isExporting || isLoading}
              className={cn('px-3.5 py-1.5 text-xs font-bold', SYS_BTN.printPrimary)}
            >
              <Download size={13} />
              <span>{isExporting ? 'Exportando...' : 'Exportar PDF'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* VERSÃO IMPRESSÃO NATIVA (FOLHAS A4 PADRONIZADAS 1:1 COM VISUALIZAÇÃO) */}
      <div className="hidden print:block">{renderReportPages()}</div>

      {/* MODAL DE VISUALIZAÇÃO A4 */}
      {showPreviewModal && (
        <div className="fixed inset-0 z-[200] bg-slate-900/65 flex items-center justify-center p-3 sm:p-6 print:hidden">
          <div className="bg-slate-100 rounded-xl border border-slate-300 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Eye size={16} />
                <h3 className="text-sm font-bold truncate">
                  Visualização da Prestação de Contas ({formatDateForDisplay(appliedFilters.startDate)} a{' '}
                  {formatDateForDisplay(appliedFilters.endDate)})
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
                >
                  <Printer size={13} />
                  <span>Imprimir</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportPdf}
                  disabled={isExporting}
                  className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.printPrimary)}
                >
                  <Download size={13} />
                  <span>{isExporting ? 'Exportando...' : 'Exportar PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPreviewModal(false)}
                  className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-200/80">
              <div className="max-w-[210mm] mx-auto space-y-6">{renderReportPages()}</div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE BUSCA DE CONTA CONTÁBIL / HISTÓRICO PADRÃO (LISTA COMPLETA SEM TRUNCAMENTO) */}
      {chartLookupTarget && (
        <div className="fixed inset-0 z-[210] bg-slate-900/55 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold">
                {chartLookupTarget === 'multi'
                  ? 'Selecionar Contas Contábeis / Históricos Padrão'
                  : 'Localizar Conta Contábil / Histórico Padrão'}
              </h3>
              <button
                type="button"
                onClick={() => setChartLookupTarget(null)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-3 border-b border-slate-200 bg-slate-50">
              <input
                type="text"
                autoFocus
                value={chartLookupQuery}
                onChange={e => setChartLookupQuery(e.target.value)}
                placeholder="Buscar por código reduzido, conta contábil ou histórico padrão..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 text-xs">
              {filteredChartLookup.length === 0 ? (
                <div className="py-10 text-center text-slate-500">
                  Nenhuma conta ou histórico padrão encontrado.
                </div>
              ) : (
                filteredChartLookup.map(item => {
                  const isSelected =
                    chartLookupTarget === 'multi'
                      ? (draftFilters.chartMultiCodes || []).includes(item.reducedCode)
                      : chartLookupTarget === 'specific'
                        ? draftFilters.chartSpecificCode === item.reducedCode
                        : chartLookupTarget === 'from'
                          ? draftFilters.reducedCodeFrom === item.reducedCode
                          : draftFilters.reducedCodeTo === item.reducedCode;

                  return (
                    <button
                      key={item.reducedCode}
                      type="button"
                      onClick={() => handleSelectChartLookupItem(item)}
                      className={cn(
                        'w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer transition-colors',
                        isSelected && 'bg-teal-50'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-slate-900">
                            Cód. {item.reducedCode}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">{item.code}</span>
                          <span className="font-bold text-slate-800 truncate">{item.accountName}</span>
                        </div>
                        {item.standardHistory && item.standardHistory !== item.accountName && (
                          <div className="text-[11px] text-slate-600 truncate mt-0.5">
                            Histórico padrão: {item.standardHistory}
                          </div>
                        )}
                      </div>
                      {isSelected && <Check size={16} className="text-teal-700 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-between items-center text-xs shrink-0">
              <span className="text-slate-500">
                {chartLookupTarget === 'multi'
                  ? `${(draftFilters.chartMultiCodes || []).length} selecionada(s) · ${filteredChartLookup.length} conta(s)`
                  : `Clique em uma linha para selecionar (${filteredChartLookup.length} conta(s))`}
              </span>
              <button
                type="button"
                onClick={() => setChartLookupTarget(null)}
                className={cn('px-4 py-1.5 font-bold', SYS_BTN.save)}
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE BUSCA DE CONTAS FINANCEIRAS (CAIXA / BANCO) */}
      {showFinLookupModal && (
        <div className="fixed inset-0 z-[210] bg-slate-900/55 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl max-h-[82vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold">
                Selecionar {finTypeLabel}(s) — {getVisionUnitLabel(draftFilters.visionUnitId)}
              </h3>
              <button
                type="button"
                onClick={() => setShowFinLookupModal(false)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-3 border-b border-slate-200 bg-slate-50">
              <input
                type="text"
                autoFocus
                value={finLookupQuery}
                onChange={e => setFinLookupQuery(e.target.value)}
                placeholder={`Filtrar ${finTypeLabel.toLowerCase()} por código ou nome...`}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 text-xs">
              {filteredFinLookup.length === 0 ? (
                <div className="py-10 text-center text-slate-500">
                  Nenhuma conta de {finTypeLabel.toLowerCase()} encontrada nesta visão.
                </div>
              ) : (
                filteredFinLookup.map(acc => {
                  const isMulti = finMode === 'multi';
                  const isSelected = isMulti
                    ? (draftFilters.financialAccountIds || []).includes(acc.id)
                    : selectedSpecificFinAccount?.id === acc.id;

                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => {
                        if (isMulti) {
                          setDraftFilters(prev => {
                            const curr = new Set(prev.financialAccountIds || []);
                            if (curr.has(acc.id)) curr.delete(acc.id);
                            else curr.add(acc.id);
                            return {
                              ...prev,
                              financialSelectionMode: 'multi',
                              financialAccountIds: Array.from(curr)
                            };
                          });
                        } else {
                          setFinCodeInput(String(acc.code || ''));
                          setFinCodeError(null);
                          setDraftFilters(prev => ({
                            ...prev,
                            financialSelectionMode: 'especifico',
                            financialAccountId: acc.id,
                            financialAccountCode: String(acc.code || '')
                          }));
                          setShowFinLookupModal(false);
                        }
                      }}
                      className={cn(
                        'w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer',
                        isSelected && 'bg-teal-50'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-slate-900">
                            Cód. {acc.code}
                          </span>
                          <span className="font-bold text-slate-800 truncate">{acc.name}</span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {acc.origin === 'CAX' ? 'Caixa' : acc.bank_name || 'Banco'} ·{' '}
                          {getVisionUnitLabel(getItemUnitId(acc) || 'matriz')}
                        </div>
                      </div>
                      {isSelected && <Check size={16} className="text-teal-700 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-between items-center text-xs shrink-0">
              <span className="text-slate-500">
                {finMode === 'multi'
                  ? `${(draftFilters.financialAccountIds || []).length} selecionada(s)`
                  : 'Clique para selecionar a conta'}
              </span>
              <button
                type="button"
                onClick={() => setShowFinLookupModal(false)}
                className={cn('px-4 py-1.5 font-bold', SYS_BTN.save)}
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE ASSINANTES */}
      {showSignatoriesModal && (
        <div className="fixed inset-0 z-[200] bg-slate-900/50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Assinantes do Relatório</h3>
              <button
                type="button"
                onClick={() => setShowSignatoriesModal(false)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              {draftFilters.signatories.map((sig, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={sig.role}
                    onChange={e => updateSignatory(idx, 'role', e.target.value)}
                    placeholder="Cargo"
                    className="w-1/2 px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    value={sig.name}
                    onChange={e => updateSignatory(idx, 'name', e.target.value)}
                    placeholder="Nome completo"
                    className="w-1/2 px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraftFilters(prev => ({
                        ...prev,
                        signatories: prev.signatories.filter((_, i) => i !== idx)
                      }))
                    }
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              <button type="button" onClick={addSignatory} className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.new)}>
                <Plus size={13} />
                <span>Adicionar Assinante</span>
              </button>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowSignatoriesModal(false)}
                className={cn('px-4 py-1.5 text-xs font-bold', SYS_BTN.save)}
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
