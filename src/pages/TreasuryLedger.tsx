import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowLeftRight,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Eye,
  FileBarChart2,
  FileCheck2,
  FileText,
  FolderPlus,
  History,
  Landmark,
  LocateFixed,
  Paperclip,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
  X
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { TreasurySchemaBanner } from '../components/TreasurySchemaBanner';
import { useAuth } from '../contexts/AuthContext';
import { useUnits } from '../contexts/UnitContext';
import { SYS_BTN } from '../lib/buttonStyles';
import { deleteData, fetchAll, saveBatch, saveData } from '../lib/database';
import { getItemUnitId, isItemInUnit } from '../lib/unitService';
import {
  cn,
  formatCurrency,
  formatDateForDisplay,
  getTodayLocalYYYYMMDD,
  isValidDateString
} from '../lib/utils';
import {
  buildTransferRedirectDraft,
  checkTreasuryTablesReady,
  clampHistoryText,
  computeAccountBalance,
  exportSearchTransactionsPDF,
  filterTreasuryTransactions,
  findNonStandardFinancialAccounts,
  findTransactionValidationIssue,
  formatBrazilianInputLive,
  formatBrazilianMoneyInput,
  hasMinimumHistorySearchCriteria,
  isChartAccountCompatibleWithDirection,
  isInternalTransferRedirectCode,
  isStandardHistoryCompatibleWithDirection,
  isTransferChartAccount,
  MAX_COMPLEMENTARY_HISTORY_LENGTH,
  MAX_HISTORY_TEMPLATE_LENGTH,
  normalizeDateKey,
  parseBrazilianCurrency,
  resolveAutomaticCostCenterUnitId,
  resolveFinancialAccountByCode,
  resolveStandardHistoryByCode,
  roundMoney,
  TreasurySearchFilters,
  treasuryService,
  validateTransactionEntries
} from '../services/treasuryService';
import {
  ChartOfAccount,
  FinancialAccount,
  FinancialTransaction,
  StandardEntry,
  TransactionAttachment,
  TransactionEntryPart,
  TreasuryOrigin
} from '../types';

const DOC_TYPES = [
  { value: 'CF', label: 'CF - Cupom Fiscal' },
  { value: 'NF', label: 'NF - Nota Fiscal' },
  { value: 'REC', label: 'REC - Recibo' },
  { value: 'PIX', label: 'PIX - Transferência PIX' },
  { value: 'DOC', label: 'DOC - Transferência / TED' },
  { value: 'CHQ', label: 'CHQ - Cheque' },
  { value: 'BOLETO', label: 'BOLETO - Boleto Bancário' },
  { value: 'CARTAO', label: 'CARTAO - Cartão' },
  { value: 'OUTROS', label: 'OUTROS - Outros Documentos' }
];

const TRANSFER_TYPES = [
  { value: 'PIX', label: 'PIX - Transferência PIX' },
  { value: 'DOC', label: 'DOC - Transferência / TED' },
  { value: 'DEPOSITO', label: 'DEPOSITO - Depósito Bancário' },
  { value: 'DINHEIRO', label: 'DINHEIRO - Espécie / Caixa' },
  { value: 'CHQ', label: 'CHQ - Cheque' },
  { value: 'REC', label: 'REC - Recibo' },
  { value: 'CARTAO', label: 'CARTAO - Cartão' },
  { value: 'OUTROS', label: 'OUTROS - Outros' }
];

type ModeTab = 'LANCAMENTO' | 'TRANSFER';

export function TreasuryLedger() {
  const navigate = useNavigate();
  const { user, canDelete } = useAuth();
  const { selectedUnitId, units } = useUnits();

  const [modeTab, setModeTab] = useState<ModeTab>('LANCAMENTO');
  const [innerTab, setInnerTab] = useState<'geral' | 'anexos'>('geral');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const [chartAccounts, setChartAccounts] = useState<ChartOfAccount[]>([]);
  const [financialAccounts, setFinancialAccounts] = useState<FinancialAccount[]>([]);
  const [standardEntries, setStandardEntries] = useState<StandardEntry[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [missingTables, setMissingTables] = useState<string[]>([]);

  // Refs para fluxo rápido pelo teclado e foco automático em campos faltantes
  const accountCodeRef = useRef<HTMLInputElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const directionGroupRef = useRef<HTMLDivElement | null>(null);
  const docTypeSelectRef = useRef<HTMLSelectElement | null>(null);
  const docNumberInputRef = useRef<HTMLInputElement | null>(null);
  const chartCodeInputRef = useRef<HTMLInputElement | null>(null);
  const amountInputRef = useRef<HTMLInputElement | null>(null);
  const counterpartSelectRef = useRef<HTMLSelectElement | null>(null);
  const historyCodeInputRef = useRef<HTMLInputElement | null>(null);
  const complementaryInputRef = useRef<HTMLTextAreaElement | null>(null);
  const addPartBtnRef = useRef<HTMLButtonElement | null>(null);
  const updatePartBtnRef = useRef<HTMLButtonElement | null>(null);
  const transferFromRef = useRef<HTMLSelectElement | null>(null);
  const transferToRef = useRef<HTMLSelectElement | null>(null);
  const transferCodeRef = useRef<HTMLSelectElement | null>(null);
  const transferDateRef = useRef<HTMLInputElement | null>(null);
  const transferAmountRef = useRef<HTMLInputElement | null>(null);
  const transferDocTypeRef = useRef<HTMLSelectElement | null>(null);
  const transferDocRef = useRef<HTMLInputElement | null>(null);
  const transferNotesRef = useRef<HTMLInputElement | null>(null);
  const transferSubmitBtnRef = useRef<HTMLButtonElement | null>(null);

  const [invalidField, setInvalidField] = useState<string | null>(null);
  const [centerCodeAlert, setCenterCodeAlert] = useState<{
    title: string;
    message: string;
    fieldKey: string;
    targetEl: HTMLInputElement | null;
  } | null>(null);
  const centerAlertOkBtnRef = useRef<HTMLButtonElement | null>(null);

  // Estado do formulário unificado Caixa / Banco
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const [accountCodeInput, setAccountCodeInput] = useState('');
  const [showAccountDropdown, setShowAccountDropdown] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [launchNumber, setLaunchNumber] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [transactionDate, setTransactionDate] = useState(getTodayLocalYYYYMMDD());
  const [direction, setDirection] = useState<'entrada' | 'saida'>('entrada');
  const [standardEntryId, setStandardEntryId] = useState('');
  const [manualUnitOverride, setManualUnitOverride] = useState<string | null>(null);
  const [docType, setDocType] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [amountText, setAmountText] = useState('');
  const [chartCodeInput, setChartCodeInput] = useState('');
  const [chartAccountId, setChartAccountId] = useState<string | null>(null);
  const [chartAccountName, setChartAccountName] = useState('');
  const [showInlineChartDropdown, setShowInlineChartDropdown] = useState(false);
  const [counterpartBank, setCounterpartBank] = useState('');
  const [counterpartAccountId, setCounterpartAccountId] = useState('');
  const [historyCodeInput, setHistoryCodeInput] = useState('');
  const [historyTemplate, setHistoryTemplate] = useState('');
  const [showInlineHistoryDropdown, setShowInlineHistoryDropdown] = useState(false);
  const [complementaryHistory, setComplementaryHistory] = useState('');
  const [isMultipartida, setIsMultipartida] = useState(false);
  const [parts, setParts] = useState<TransactionEntryPart[]>([]);
  const [editingPartIndex, setEditingPartIndex] = useState<number | null>(null);
  const [attachments, setAttachments] = useState<TransactionAttachment[]>([]);

  // Modal de busca de Conta Contábil
  const [showChartLookup, setShowChartLookup] = useState(false);
  const [showCadastroHubModal, setShowCadastroHubModal] = useState(false);
  const [chartLookupPartIdx, setChartLookupPartIdx] = useState<number | null>(null);
  const [chartLookupForSearch, setChartLookupForSearch] = useState(false);
  const [chartLookupSearch, setChartLookupSearch] = useState('');

  // Modal de busca de Histórico Padrão
  const [showHistoryLookup, setShowHistoryLookup] = useState(false);
  const [historyLookupForSearch, setHistoryLookupForSearch] = useState(false);
  const [historyLookupSearch, setHistoryLookupSearch] = useState('');

  // Módulo separado de Histórico / Busca de Movimentação (sem pré-preenchimento e com janela arrastável)
  const [showHistorySearchModal, setShowHistorySearchModal] = useState(false);
  const searchModalBoxRef = useRef<HTMLDivElement | null>(null);
  const searchModalOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const searchModalDragStartRef = useRef<{
    mouseX: number;
    mouseY: number;
    startX: number;
    startY: number;
  } | null>(null);
  const [isDraggingSearchModal, setIsDraggingSearchModal] = useState(false);
  const [searchFinAccCode, setSearchFinAccCode] = useState('');
  const [searchFinAccId, setSearchFinAccId] = useState('');
  const [showSearchFinAccDropdown, setShowSearchFinAccDropdown] = useState(false);
  const [searchChartCode, setSearchChartCode] = useState('');
  const [searchChartName, setSearchChartName] = useState('');
  const [searchHistoryCode, setSearchHistoryCode] = useState('');
  const [searchHistoryName, setSearchHistoryName] = useState('');
  const [searchHistoryStandardId, setSearchHistoryStandardId] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [searchSortOrder, setSearchSortOrder] = useState<'desc' | 'asc'>('desc');
  const [searchMinAmountText, setSearchMinAmountText] = useState('');
  const [searchMaxAmountText, setSearchMaxAmountText] = useState('');
  const [appliedSearchFilters, setAppliedSearchFilters] = useState<TreasurySearchFilters | null>(null);
  const [searchValidationError, setSearchValidationError] = useState<string | null>(null);
  const [searchInvalidTarget, setSearchInvalidTarget] = useState<'account' | 'date' | 'both' | null>(null);
  const [searchPage, setSearchPage] = useState(1);
  const [selectedSearchTxId, setSelectedSearchTxId] = useState<string | null>(null);

  const searchFinAccInputRef = useRef<HTMLInputElement | null>(null);
  const searchChartCodeInputRef = useRef<HTMLInputElement | null>(null);
  const searchStartDateInputRef = useRef<HTMLInputElement | null>(null);
  const searchEndDateInputRef = useRef<HTMLInputElement | null>(null);
  const searchHistoryCodeInputRef = useRef<HTMLInputElement | null>(null);
  const searchSortSelectRef = useRef<HTMLSelectElement | null>(null);
  const searchMinValInputRef = useRef<HTMLInputElement | null>(null);
  const searchMaxValInputRef = useRef<HTMLInputElement | null>(null);

  // Transferência Interna
  const [transferFromId, setTransferFromId] = useState('');
  const [transferToId, setTransferToId] = useState('');
  const [transferDate, setTransferDate] = useState(getTodayLocalYYYYMMDD());
  const [transferAmount, setTransferAmount] = useState('');
  const [transferCode, setTransferCode] = useState<number | ''>('');
  const [transferDocType, setTransferDocType] = useState('');
  const [transferDoc, setTransferDoc] = useState('');
  const [transferNotes, setTransferNotes] = useState('');
  const [editingTransferSource, setEditingTransferSource] = useState<{
    tx: FinancialTransaction;
    pairTx?: FinancialTransaction;
  } | null>(null);

  const [previewAttachment, setPreviewAttachment] = useState<TransactionAttachment | null>(null);

  const showToast = (type: 'success' | 'error' | 'info', message: string) => {
    setNotice({ type, message });
    setTimeout(() => setNotice(null), 6500);
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const schemaStatus = await checkTreasuryTablesReady([
        'chart_of_accounts',
        'financial_accounts',
        'standard_entries',
        'financial_transactions'
      ]);
      setMissingTables(schemaStatus.missingTables);
      const missingSet = new Set(schemaStatus.missingTables);

      const [coaData, finAccData, stdData, txData] = await Promise.all([
        missingSet.has('chart_of_accounts') ? Promise.resolve([]) : fetchAll('chart_of_accounts').catch(() => []),
        missingSet.has('financial_accounts') ? Promise.resolve([]) : fetchAll('financial_accounts').catch(() => []),
        missingSet.has('standard_entries') ? Promise.resolve([]) : fetchAll('standard_entries').catch(() => []),
        missingSet.has('financial_transactions') ? Promise.resolve([]) : fetchAll('financial_transactions').catch(() => [])
      ]);

      const synced = await treasuryService.syncSchoolDescriptionsOnLoad({
        chartAccounts: (coaData as ChartOfAccount[]) || [],
        standardEntries: (stdData as StandardEntry[]) || [],
        userId: user?.uid
      });
      setChartAccounts(synced.chartAccounts);
      setFinancialAccounts((finAccData as FinancialAccount[]) || []);
      setStandardEntries(synced.standardEntries);
      setTransactions((txData as FinancialTransaction[]) || []);
    } catch (err: any) {
      showToast('error', 'Erro ao carregar dados de tesouraria: ' + (err?.message || ''));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const scopedAccounts = useMemo(() => {
    return financialAccounts
      .filter(a => a.active !== false)
      .filter(a => {
        if (!selectedUnitId || selectedUnitId === 'all') return true;
        return isItemInUnit(getItemUnitId(a) || 'matriz', selectedUnitId, units);
      })
      .sort((a, b) => String(a.code).localeCompare(String(b.code), 'pt-BR', { numeric: true }));
  }, [financialAccounts, selectedUnitId, units]);

  // Resolução dinâmica em tempo real conforme o usuário digita o código da conta
  const accountResolution = useMemo(() => {
    return resolveFinancialAccountByCode(
      accountCodeInput,
      scopedAccounts,
      financialAccounts,
      manualUnitOverride || selectedUnitId
    );
  }, [accountCodeInput, scopedAccounts, financialAccounts, manualUnitOverride, selectedUnitId]);

  const activeAccount = useMemo(() => {
    if (accountResolution.account) return accountResolution.account;
    if (accountId && !accountCodeInput.trim()) {
      return scopedAccounts.find(a => a.id === accountId) || null;
    }
    return null;
  }, [accountResolution.account, accountId, accountCodeInput, scopedAccounts]);

  // Centro de Custo automático conforme filial selecionada no topo ou conta digitada
  const autoCostCenterUnitId = useMemo(() => {
    if (selectedUnitId && selectedUnitId !== 'all') {
      return selectedUnitId;
    }
    if (manualUnitOverride) {
      return manualUnitOverride;
    }
    return resolveAutomaticCostCenterUnitId(selectedUnitId, activeAccount, units);
  }, [selectedUnitId, manualUnitOverride, activeAccount, units]);

  const autoCostCenterLabel = useMemo(() => {
    const u = units.find(item => item.id === autoCostCenterUnitId);
    if (u) return u.name;
    return autoCostCenterUnitId === 'matriz' ? 'MATRIZ' : autoCostCenterUnitId;
  }, [units, autoCostCenterUnitId]);

  // Sincroniza accountId quando o código resolve uma conta
  useEffect(() => {
    if (accountResolution.account) {
      const resolved = accountResolution.account;
      if (accountId !== resolved.id) {
        setAccountId(resolved.id);
      }
    } else if (accountCodeInput.trim() && accountId) {
      setAccountId('');
    }
  }, [accountResolution.account, accountCodeInput, accountId]);

  // Ao trocar a filial selecionada no topo, limpa seleção se pertencer a outro polo (nunca pré-seleciona conta)
  useEffect(() => {
    if (isEditingExisting || modeTab === 'TRANSFER') return;
    setManualUnitOverride(null);
    if (selectedUnitId && selectedUnitId !== 'all' && accountCodeInput.trim()) {
      const matchedInScope = scopedAccounts.some(
        a => String(a.code).trim().toLowerCase() === accountCodeInput.trim().toLowerCase()
      );
      if (!matchedInScope) {
        setAccountCodeInput('');
        setAccountId('');
      }
    }
  }, [selectedUnitId, scopedAccounts, isEditingExisting, modeTab]);

  // Garante que a Conta de Origem da Transferência esteja sempre vinculada à unidade/polo ativa
  useEffect(() => {
    if (transferFromId && !scopedAccounts.some(a => a.id === transferFromId)) {
      setTransferFromId('');
    }
  }, [scopedAccounts, transferFromId]);

  const validDateForBalance = isValidDateString(transactionDate) ? transactionDate : undefined;

  // Recalcula saldo automaticamente de forma síncrona sempre que a conta, a data do lançamento ou os lançamentos mudarem
  const calculatedBalance = useMemo(() => {
    if (!activeAccount) return null;
    return computeAccountBalance(activeAccount, transactions, {
      upToDateInclusive: validDateForBalance
    });
  }, [activeAccount, transactions, validDateForBalance]);

  const selectAccountImmediately = (acc: FinancialAccount, moveFocusToDate = false) => {
    setAccountCodeInput(String(acc.code));
    setAccountId(acc.id);
    if (invalidField === 'account') setInvalidField(null);
    setShowAccountDropdown(false);
    if (selectedUnitId === 'all' && acc.unit_id) {
      setManualUnitOverride(null);
    }
    if (moveFocusToDate) {
      requestAnimationFrame(() => dateInputRef.current?.focus());
    }
  };

  const analyticChartAccounts = useMemo(() => {
    return [...chartAccounts]
      .filter(c => c.active !== false && c.account_type === 'A')
      .sort((a, b) => Number(a.reduced_code || 999999) - Number(b.reduced_code || 999999));
  }, [chartAccounts]);

  const directionChartAccounts = useMemo(() => {
    return analyticChartAccounts.filter(c => isChartAccountCompatibleWithDirection(c, direction));
  }, [analyticChartAccounts, direction]);

  const matchedFormChartAccount = useMemo(() => {
    if (chartAccountId) {
      return analyticChartAccounts.find(c => c.id === chartAccountId) || null;
    }
    const num = Number(chartCodeInput.trim());
    if (chartCodeInput.trim() && !isNaN(num)) {
      return analyticChartAccounts.find(c => Number(c.reduced_code) === num) || null;
    }
    return null;
  }, [analyticChartAccounts, chartAccountId, chartCodeInput]);

  const isTransferMode = useMemo(() => {
    if (isMultipartida) return false;
    const reducedVal = chartCodeInput.trim() ? Number(chartCodeInput.trim()) : null;
    return isTransferChartAccount(matchedFormChartAccount, reducedVal);
  }, [isMultipartida, matchedFormChartAccount, chartCodeInput]);

  const allTransferAccounts = useMemo(() => {
    const currentUnit =
      autoCostCenterUnitId || (selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz');
    return financialAccounts
      .filter(a => a.active !== false)
      .sort((a, b) => {
        const aSameUnit = getItemUnitId(a) === currentUnit ? 0 : 1;
        const bSameUnit = getItemUnitId(b) === currentUnit ? 0 : 1;
        if (aSameUnit !== bSameUnit) return aSameUnit - bSameUnit;
        return String(a.code).localeCompare(String(b.code), 'pt-BR', { numeric: true });
      });
  }, [financialAccounts, autoCostCenterUnitId, selectedUnitId]);

  const counterpartAccountOptions = useMemo(() => {
    return allTransferAccounts.filter(a => a.id !== activeAccount?.id);
  }, [allTransferAccounts, activeAccount?.id]);

  const selectedCounterpartAccount = useMemo(() => {
    return counterpartAccountOptions.find(a => a.id === counterpartAccountId) || null;
  }, [counterpartAccountOptions, counterpartAccountId]);

  useEffect(() => {
    if (counterpartAccountId && activeAccount?.id === counterpartAccountId) {
      setCounterpartAccountId('');
    }
  }, [counterpartAccountId, activeAccount?.id]);

  const filteredLookupAccounts = useMemo(() => {
    const q = chartLookupSearch.trim().toLowerCase();
    const base = chartLookupForSearch ? analyticChartAccounts : directionChartAccounts;
    return base.filter(c => {
      if (!q) return true;
      return (
        String(c.reduced_code || '').includes(q) ||
        String(c.code || '').toLowerCase().includes(q) ||
        String(c.name || '').toLowerCase().includes(q)
      );
    });
  }, [analyticChartAccounts, directionChartAccounts, chartLookupForSearch, chartLookupSearch]);

  // Sugestões dinâmicas ao digitar no campo Descrição da Conta Contábil (filtradas pelo Tipo Entrada/Saída)
  const inlineChartSuggestions = useMemo(() => {
    const q = chartAccountName.trim().toLowerCase();
    if (!q || chartAccountId) return [];
    return directionChartAccounts
      .filter(
        c =>
          String(c.name || '').toLowerCase().includes(q) ||
          String(c.reduced_code || '').includes(q) ||
          String(c.code || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [directionChartAccounts, chartAccountName, chartAccountId]);

  const redirectToTransferFromLedger = (code: number, customNotice?: string) => {
    const draft = buildTransferRedirectDraft({
      transferCode: code,
      activeAccountId: activeAccount?.id,
      direction,
      transactionDate,
      totalAmount: parseBrazilianCurrency(amountText) || roundMoney(parts.reduce((s, p) => s + Number(p.amount || 0), 0)),
      docType,
      documentNumber,
      complementaryHistory
    });

    setInvalidField(null);
    setCenterCodeAlert(null);
    setSelectedTxId(null);
    setIsEditingExisting(false);
    setShowChartLookup(false);
    setChartLookupForSearch(false);
    setChartLookupPartIdx(null);
    setShowHistoryLookup(false);
    setHistoryLookupForSearch(false);
    setShowInlineChartDropdown(false);
    setShowInlineHistoryDropdown(false);
    setChartCodeInput('');
    setChartAccountId(null);
    setChartAccountName('');
    setDocType('');
    setHistoryCodeInput('');
    setHistoryTemplate('');
    setStandardEntryId('');
    setCounterpartAccountId('');
    setCounterpartBank('');
    if (isMultipartida) {
      setParts(prev =>
        prev.map(p =>
          isInternalTransferRedirectCode(p.chart_reduced_code)
            ? { ...p, chart_account_id: null, chart_reduced_code: null, chart_account_name: '' }
            : p
        )
      );
    }

    setEditingTransferSource(null);
    setTransferCode(draft.transferCode);
    setTransferFromId(draft.transferFromId);
    setTransferToId(draft.transferToId);
    setTransferDate(draft.transferDate);
    setTransferAmount(draft.transferAmount);
    setTransferDocType(draft.transferDocType);
    setTransferDoc(draft.transferDoc);
    setTransferNotes(draft.transferNotes);
    setModeTab('TRANSFER');

    showToast(
      'info',
      customNotice ||
        `O código ${code} é exclusivo de Transferência Interna. A tela foi alterada para Transferência Interna (808/809) para evitar lançamento incorreto.`
    );

    requestAnimationFrame(() => {
      transferFromRef.current?.focus();
    });
  };

  const handleChartCodeChange = (rawVal: string) => {
    if (invalidField === 'chartAccount') setInvalidField(null);
    if (isInternalTransferRedirectCode(rawVal)) {
      redirectToTransferFromLedger(Number(rawVal.trim()));
      return;
    }
    setChartCodeInput(rawVal);
    const num = Number(rawVal.trim());
    if (!rawVal.trim() || isNaN(num)) {
      setChartAccountId(null);
      setChartAccountName('');
      return;
    }
    const found = analyticChartAccounts.find(c => Number(c.reduced_code) === num);
    if (found && isChartAccountCompatibleWithDirection(found, direction)) {
      setChartAccountId(found.id);
      setChartAccountName(found.name);
      setShowInlineChartDropdown(false);
    } else {
      setChartAccountId(null);
      setChartAccountName('');
    }
  };

  const applyChartAccountToTarget = (acc: ChartOfAccount) => {
    if (chartLookupForSearch) {
      setSearchChartCode(
        acc.reduced_code !== null && acc.reduced_code !== undefined ? String(acc.reduced_code) : ''
      );
      setSearchChartName(acc.name);
      setSearchValidationError(null);
      setSearchInvalidTarget(null);
      setSearchPage(1);
      setShowChartLookup(false);
      setChartLookupForSearch(false);
      setChartLookupPartIdx(null);
      return;
    }

    if (isInternalTransferRedirectCode(acc.reduced_code)) {
      redirectToTransferFromLedger(Number(acc.reduced_code));
      return;
    }

    if (!isChartAccountCompatibleWithDirection(acc, direction)) {
      showToast(
        'error',
        `A conta "${acc.reduced_code ?? acc.code} - ${acc.name}" não é compatível com o tipo ${
          direction === 'entrada' ? 'Entrada (+)' : 'Saída (-)'
        }.`
      );
      return;
    }
    if (chartLookupPartIdx !== null) {
      if (invalidField === `part-chart-${chartLookupPartIdx}`) setInvalidField(null);
      setParts(prev =>
        prev.map((p, i) =>
          i === chartLookupPartIdx
            ? {
                ...p,
                chart_account_id: acc.id,
                chart_reduced_code: acc.reduced_code ?? null,
                chart_account_name: acc.name,
                history_template: p.history_template || acc.name.toUpperCase()
              }
            : p
        )
      );
    } else {
      if (invalidField === 'chartAccount') setInvalidField(null);
      setChartCodeInput(acc.reduced_code !== null && acc.reduced_code !== undefined ? String(acc.reduced_code) : '');
      setChartAccountId(acc.id);
      setChartAccountName(acc.name);
      setShowInlineChartDropdown(false);
    }
    setShowChartLookup(false);
    setChartLookupPartIdx(null);
  };

  // Opções combinadas de Histórico Padrão filtradas pelo Tipo (Entrada / Saída)
  const historyCatalogOptions = useMemo(() => {
    const byCode = new Map<
      string,
      { code: string; description: string; standardEntryId?: string; sourceLabel: string }
    >();

    for (const s of standardEntries) {
      if (s.active === false) continue;
      const code = String(s.code || '').trim();
      if (!code) continue;
      if (!isStandardHistoryCompatibleWithDirection({ standardEntry: s, chartAccount: null }, direction, chartAccounts)) {
        continue;
      }
      byCode.set(code.toLowerCase(), {
        code,
        description: s.history_template || s.name || '',
        standardEntryId: s.id,
        sourceLabel: 'Histórico Padrão'
      });
    }

    for (const c of directionChartAccounts) {
      if (c.reduced_code === null || c.reduced_code === undefined) continue;
      const code = String(c.reduced_code);
      if (!byCode.has(code.toLowerCase())) {
        byCode.set(code.toLowerCase(), {
          code,
          description: String(c.name || '').toUpperCase(),
          sourceLabel: 'Plano de Contas'
        });
      }
    }

    return Array.from(byCode.values()).sort((a, b) =>
      a.code.localeCompare(b.code, 'pt-BR', { numeric: true })
    );
  }, [standardEntries, directionChartAccounts, direction, chartAccounts]);

  // Todas as opções de Histórico Padrão (para a lupa do módulo de busca, sem restrição de Entrada/Saída)
  const allHistoryCatalogOptions = useMemo(() => {
    const byCode = new Map<
      string,
      { code: string; description: string; standardEntryId?: string; sourceLabel: string }
    >();

    for (const s of standardEntries) {
      if (s.active === false) continue;
      const code = String(s.code || '').trim();
      if (!code) continue;
      byCode.set(code.toLowerCase(), {
        code,
        description: s.history_template || s.name || '',
        standardEntryId: s.id,
        sourceLabel: 'Histórico Padrão'
      });
    }

    for (const c of analyticChartAccounts) {
      if (c.reduced_code === null || c.reduced_code === undefined) continue;
      const code = String(c.reduced_code);
      if (!byCode.has(code.toLowerCase())) {
        byCode.set(code.toLowerCase(), {
          code,
          description: String(c.name || '').toUpperCase(),
          sourceLabel: 'Plano de Contas'
        });
      }
    }

    return Array.from(byCode.values()).sort((a, b) =>
      a.code.localeCompare(b.code, 'pt-BR', { numeric: true })
    );
  }, [standardEntries, analyticChartAccounts]);

  const inlineHistorySuggestions = useMemo(() => {
    const q = historyTemplate.trim().toLowerCase();
    if (!q || historyCodeInput.trim()) return [];
    return historyCatalogOptions
      .filter(
        opt =>
          opt.code.toLowerCase().includes(q) ||
          opt.description.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [historyCatalogOptions, historyTemplate, historyCodeInput]);

  const filteredHistoryLookupOptions = useMemo(() => {
    const q = historyLookupSearch.trim().toLowerCase();
    const base = historyLookupForSearch ? allHistoryCatalogOptions : historyCatalogOptions;
    if (!q) return base;
    return base.filter(
      opt =>
        opt.code.toLowerCase().includes(q) ||
        opt.description.toLowerCase().includes(q)
    );
  }, [historyCatalogOptions, allHistoryCatalogOptions, historyLookupForSearch, historyLookupSearch]);

  const handleHistoryCodeChange = (rawVal: string) => {
    if (invalidField === 'historyCode') setInvalidField(null);
    const resolved = resolveStandardHistoryByCode(rawVal, standardEntries, chartAccounts);
    const transferNum = isInternalTransferRedirectCode(rawVal)
      ? Number(rawVal.trim())
      : isInternalTransferRedirectCode(resolved.standardEntry?.chart_reduced_code)
        ? Number(resolved.standardEntry?.chart_reduced_code)
        : isInternalTransferRedirectCode(resolved.chartAccount?.reduced_code)
          ? Number(resolved.chartAccount?.reduced_code)
          : null;
    if (transferNum !== null) {
      redirectToTransferFromLedger(transferNum);
      return;
    }

    setHistoryCodeInput(rawVal);
    if (
      (resolved.standardEntry || resolved.chartAccount) &&
      isStandardHistoryCompatibleWithDirection(resolved, direction, chartAccounts)
    ) {
      setStandardEntryId(resolved.standardEntry?.id || '');
      setHistoryTemplate(resolved.description);
      setShowInlineHistoryDropdown(false);
    } else {
      setStandardEntryId('');
      setHistoryTemplate('');
    }
  };

  const applyHistoryOption = (opt: {
    code: string;
    description: string;
    standardEntryId?: string;
  }) => {
    if (historyLookupForSearch) {
      setSearchHistoryCode(opt.code);
      setSearchHistoryName(opt.description);
      setSearchHistoryStandardId(opt.standardEntryId || '');
      setSearchPage(1);
      setShowHistoryLookup(false);
      setHistoryLookupForSearch(false);
      return;
    }

    const linkedStd = opt.standardEntryId
      ? standardEntries.find(s => s.id === opt.standardEntryId)
      : undefined;
    const transferNum = isInternalTransferRedirectCode(opt.code)
      ? Number(opt.code)
      : isInternalTransferRedirectCode(linkedStd?.chart_reduced_code)
        ? Number(linkedStd?.chart_reduced_code)
        : null;
    if (transferNum !== null) {
      redirectToTransferFromLedger(transferNum);
      return;
    }

    if (invalidField === 'historyCode') setInvalidField(null);
    setHistoryCodeInput(opt.code);
    setStandardEntryId(opt.standardEntryId || '');
    setHistoryTemplate(opt.description);
    setShowInlineHistoryDropdown(false);
    setShowHistoryLookup(false);
  };

  const handleDirectionChange = (nextDir: 'entrada' | 'saida') => {
    if (nextDir === direction) return;
    setDirection(nextDir);

    const clearedLabels: string[] = [];

    // Verifica compatibilidade da Conta Contábil selecionada/digitada
    if (chartAccountId || chartCodeInput.trim()) {
      const currentChart =
        analyticChartAccounts.find(c => c.id === chartAccountId) ||
        (chartCodeInput.trim() && !isNaN(Number(chartCodeInput.trim()))
          ? analyticChartAccounts.find(c => Number(c.reduced_code) === Number(chartCodeInput.trim()))
          : undefined);
      if (currentChart && !isChartAccountCompatibleWithDirection(currentChart, nextDir)) {
        setChartCodeInput('');
        setChartAccountId(null);
        setChartAccountName('');
        if (invalidField === 'chartAccount') setInvalidField(null);
        clearedLabels.push('Conta Contábil');
      }
    }

    // Verifica compatibilidade do Histórico Padrão selecionado/digitado
    if (historyCodeInput.trim() || standardEntryId) {
      const resolved = historyCodeInput.trim()
        ? resolveStandardHistoryByCode(historyCodeInput, standardEntries, chartAccounts)
        : {
            standardEntry: standardEntries.find(s => s.id === standardEntryId) || null,
            chartAccount: null
          };
      if (
        (resolved.standardEntry || resolved.chartAccount) &&
        !isStandardHistoryCompatibleWithDirection(resolved, nextDir, chartAccounts)
      ) {
        setHistoryCodeInput('');
        setStandardEntryId('');
        setHistoryTemplate('');
        if (invalidField === 'historyCode') setInvalidField(null);
        clearedLabels.push('Histórico Padrão');
      }
    }

    // Verifica compatibilidade das linhas de Multipartida
    if (parts.length > 0) {
      let partCleared = false;
      setParts(prev =>
        prev.map(p => {
          if (!p.chart_account_id && (p.chart_reduced_code === null || p.chart_reduced_code === undefined)) {
            return p;
          }
          const matched =
            analyticChartAccounts.find(c => c.id === p.chart_account_id) ||
            analyticChartAccounts.find(c => Number(c.reduced_code) === Number(p.chart_reduced_code));
          if (matched && !isChartAccountCompatibleWithDirection(matched, nextDir)) {
            partCleared = true;
            return {
              ...p,
              chart_account_id: null,
              chart_reduced_code: null,
              chart_account_name: ''
            };
          }
          return p;
        })
      );
      if (partCleared) clearedLabels.push('Contas de Partidas');
    }

    if (clearedLabels.length > 0) {
      showToast(
        'error',
        `${clearedLabels.join(' e ')} limpo(s) porque não pertencem ao tipo ${
          nextDir === 'entrada' ? 'Entrada (+)' : 'Saída (-)'
        }.`
      );
    }
  };

  const openCenterCodeAlert = (
    fieldKey: string,
    title: string,
    message: string,
    targetEl: HTMLInputElement | null
  ) => {
    setInvalidField(fieldKey);
    setCenterCodeAlert({ title, message, fieldKey, targetEl });
    requestAnimationFrame(() => {
      centerAlertOkBtnRef.current?.focus();
    });
  };

  const closeCenterCodeAlert = () => {
    if (!centerCodeAlert) return;
    const { targetEl } = centerCodeAlert;
    setCenterCodeAlert(null);
    requestAnimationFrame(() => {
      if (!targetEl) return;
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetEl.focus();
      targetEl.select?.();
    });
  };

  const validateAccountCodeOnExit = (): boolean => {
    const trimmed = accountCodeInput.trim();
    if (!trimmed || accountResolution.account) return true;
    const msg = accountResolution.otherUnitMatch
      ? `O código "${trimmed}" pertence a outro polo (${
          units.find(u => u.id === accountResolution.otherUnitMatch?.unit_id)?.name ||
          accountResolution.otherUnitMatch.unit_id
        }). Informe um código válido para o polo atual.`
      : `O código de Caixa/Banco "${trimmed}" não foi encontrado. Use Caixa (1/2) ou Banco (10/20), ou pesquise na lupa.`;
    openCenterCodeAlert('account', 'Código de Caixa / Banco Inválido', msg, accountCodeRef.current);
    return false;
  };

  const validateChartCodeOnExit = (): boolean => {
    const trimmed = chartCodeInput.trim();
    if (!trimmed) return true;
    if (isInternalTransferRedirectCode(trimmed)) {
      redirectToTransferFromLedger(Number(trimmed));
      return false;
    }
    const num = Number(trimmed);
    const found = !isNaN(num)
      ? analyticChartAccounts.find(c => Number(c.reduced_code) === num)
      : undefined;
    if (!found) {
      openCenterCodeAlert(
        'chartAccount',
        'Código Reduzido Não Encontrado',
        `O código reduzido "${trimmed}" não existe no Plano de Contas. Corrija o código ou pesquise na lupa.`,
        chartCodeInputRef.current
      );
      return false;
    }
    if (!isChartAccountCompatibleWithDirection(found, direction)) {
      const currentDirLabel = direction === 'saida' ? 'SAÍDA (-)' : 'ENTRADA (+)';
      const oppositeDirLabel = direction === 'saida' ? 'ENTRADA (+)' : 'SAÍDA (-)';
      openCenterCodeAlert(
        'chartAccount',
        'Conta Incompatível com o Tipo do Lançamento',
        `A conta "${found.reduced_code} - ${found.name}" (${found.nature}) é de ${oppositeDirLabel} e não pode ser usada em lançamento de ${currentDirLabel}.`,
        chartCodeInputRef.current
      );
      return false;
    }
    return true;
  };

  const validateHistoryCodeOnExit = (): boolean => {
    const trimmed = historyCodeInput.trim();
    if (!trimmed) return true;
    if (isInternalTransferRedirectCode(trimmed)) {
      redirectToTransferFromLedger(Number(trimmed));
      return false;
    }
    const resolved = resolveStandardHistoryByCode(trimmed, standardEntries, chartAccounts);
    if (!resolved.standardEntry && !resolved.chartAccount) {
      openCenterCodeAlert(
        'historyCode',
        'Código de Histórico Padrão Não Encontrado',
        `O código de Histórico Padrão "${trimmed}" não foi encontrado. Informe um código válido ou pesquise na lupa.`,
        historyCodeInputRef.current
      );
      return false;
    }
    if (!isStandardHistoryCompatibleWithDirection(resolved, direction, chartAccounts)) {
      const currentDirLabel = direction === 'saida' ? 'SAÍDA (-)' : 'ENTRADA (+)';
      const oppositeDirLabel = direction === 'saida' ? 'ENTRADA (+)' : 'SAÍDA (-)';
      openCenterCodeAlert(
        'historyCode',
        'Histórico Padrão Incompatível com o Tipo',
        `O histórico "${trimmed} - ${resolved.description}" é exclusivo de ${oppositeDirLabel} e não pode ser usado em lançamento de ${currentDirLabel}.`,
        historyCodeInputRef.current
      );
      return false;
    }
    return true;
  };

  const clearPartEditorFields = () => {
    setDocType('');
    setDocumentNumber('');
    setAmountText('');
    setChartCodeInput('');
    setChartAccountId(null);
    setChartAccountName('');
    setShowInlineChartDropdown(false);
    setCounterpartBank('');
    setCounterpartAccountId('');
    setHistoryCodeInput('');
    setStandardEntryId('');
    setHistoryTemplate('');
    setShowInlineHistoryDropdown(false);
    setComplementaryHistory('');
  };

  const resetForm = async (keepAccount = false) => {
    setInvalidField(null);
    setCenterCodeAlert(null);
    setSelectedTxId(null);
    setIsEditingExisting(false);
    if (!keepAccount) {
      setAccountCodeInput('');
      setAccountId('');
    }
    const nextNum = await treasuryService
      .generateNextLaunchNumber(autoCostCenterUnitId || 'matriz')
      .catch(() => '000001');
    setLaunchNumber(nextNum);
    setReceiptNumber('');
    setTransactionDate(getTodayLocalYYYYMMDD());
    setDirection('entrada');
    setManualUnitOverride(null);
    clearPartEditorFields();
    setIsMultipartida(false);
    setEditingPartIndex(null);
    setParts([]);
    setAttachments([]);
    setInnerTab('geral');
    requestAnimationFrame(() => accountCodeRef.current?.focus());
  };

  const loadTransactionIntoForm = (tx: FinancialTransaction) => {
    setInvalidField(null);
    setCenterCodeAlert(null);

    if (isInternalTransferRedirectCode(tx.chart_reduced_code)) {
      const pairTx = tx.transfer_pair_id
        ? transactions.find(other => other.id !== tx.id && other.transfer_pair_id === tx.transfer_pair_id)
        : undefined;
      const codeNum: 808 | 809 = Number(tx.chart_reduced_code) === 809 ? 809 : 808;
      let fromId = '';
      let toId = '';
      if (tx.direction === 'saida') {
        fromId = tx.financial_account_id;
        toId = pairTx?.financial_account_id || '';
      } else {
        toId = tx.financial_account_id;
        fromId = pairTx?.financial_account_id || '';
      }
      if (!fromId || !toId) {
        const cpText = String(tx.counterpart_bank || '').trim().toLowerCase();
        const matchedCp = cpText
          ? financialAccounts.find(
              a =>
                a.id !== tx.financial_account_id &&
                (`${a.code} - ${a.name}`.toLowerCase() === cpText ||
                  a.name.toLowerCase() === cpText ||
                  String(a.code).toLowerCase() === cpText)
            )
          : undefined;
        if (matchedCp) {
          if (tx.direction === 'saida' && !toId) toId = matchedCp.id;
          if (tx.direction === 'entrada' && !fromId) fromId = matchedCp.id;
        }
      }

      const safeFromId = fromId && scopedAccounts.some(a => a.id === fromId) ? fromId : '';

      setModeTab('TRANSFER');
      setEditingTransferSource({ tx, pairTx });
      setTransferCode(codeNum);
      setTransferFromId(safeFromId);
      setTransferToId(toId);
      setTransferDate(normalizeDateKey(tx.transaction_date) || getTodayLocalYYYYMMDD());
      setTransferAmount(formatBrazilianMoneyInput(Number(tx.total_amount || 0)));
      setTransferDocType(tx.doc_type || '');
      setTransferDoc(tx.document_number || '');
      setTransferNotes(tx.complementary_history || '');
      showToast(
        'info',
        pairTx
          ? `Transferência (${codeNum}) aberta na tela de Transferência Interna.`
          : `O lançamento ${codeNum} estava sem contra-partida. Informe a conta faltante e confirme para gerar o par corretamente.`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      requestAnimationFrame(() => {
        if (!safeFromId) transferFromRef.current?.focus();
        else if (!toId) transferToRef.current?.focus();
        else transferAmountRef.current?.focus();
      });
      return;
    }

    setModeTab('LANCAMENTO');
    setSelectedTxId(tx.id);
    setIsEditingExisting(true);
    const matchedAcc =
      financialAccounts.find(a => a.id === tx.financial_account_id) ||
      scopedAccounts.find(a => a.id === tx.financial_account_id) ||
      null;
    setAccountCodeInput(matchedAcc ? String(matchedAcc.code) : '');
    setAccountId(tx.financial_account_id);
    setLaunchNumber(tx.launch_number || '');
    setReceiptNumber(tx.receipt_number || '');
    setTransactionDate(normalizeDateKey(tx.transaction_date) || getTodayLocalYYYYMMDD());
    setDirection(tx.direction || 'entrada');
    setStandardEntryId(tx.standard_entry_id || '');
    setManualUnitOverride(tx.unit_id || null);
    setEditingPartIndex(null);

    const loadedParts = Array.isArray(tx.entries) ? tx.entries : [];
    const isMulti = Boolean(tx.is_multipartida);
    setIsMultipartida(isMulti);
    setParts(isMulti ? loadedParts : []);

    if (isMulti) {
      clearPartEditorFields();
    } else {
      setDocType(tx.doc_type || '');
      setDocumentNumber(tx.document_number || '');
      setAmountText(formatBrazilianMoneyInput(Number(tx.total_amount || 0)));
      setChartCodeInput(
        tx.chart_reduced_code !== null && tx.chart_reduced_code !== undefined ? String(tx.chart_reduced_code) : ''
      );
      setChartAccountId(tx.chart_account_id || null);
      setChartAccountName(tx.chart_account_name || '');
      setShowInlineChartDropdown(false);
      setCounterpartBank(tx.counterpart_bank || '');
      let resolvedCounterpartAccId = '';
      if (tx.transfer_pair_id) {
        const pairTx = transactions.find(
          other => other.id !== tx.id && other.transfer_pair_id === tx.transfer_pair_id
        );
        if (pairTx) resolvedCounterpartAccId = pairTx.financial_account_id;
      }
      if (!resolvedCounterpartAccId && tx.counterpart_bank) {
        const cpText = tx.counterpart_bank.trim().toLowerCase();
        const matchedCp = financialAccounts.find(
          a =>
            a.id !== tx.financial_account_id &&
            (`${a.code} - ${a.name}`.toLowerCase() === cpText ||
              a.name.toLowerCase() === cpText ||
              String(a.code).toLowerCase() === cpText)
        );
        if (matchedCp) resolvedCounterpartAccId = matchedCp.id;
      }
      setCounterpartAccountId(resolvedCounterpartAccId);
      const matchedStd = tx.standard_entry_id
        ? standardEntries.find(s => s.id === tx.standard_entry_id)
        : undefined;
      setStandardEntryId(tx.standard_entry_id || '');
      setHistoryCodeInput(matchedStd?.code || '');
      setHistoryTemplate(tx.history_template || '');
      setShowInlineHistoryDropdown(false);
      setComplementaryHistory(tx.complementary_history || '');
    }

    setAttachments(Array.isArray(tx.attachments) ? tx.attachments : []);
    setInnerTab('geral');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDuplicateCurrent = async () => {
    if (!selectedTxId && !amountText && !(isMultipartida && parts.length > 0)) return;
    const nextNum = await treasuryService
      .generateNextLaunchNumber(autoCostCenterUnitId || 'matriz')
      .catch(() => '000001');
    setSelectedTxId(null);
    setIsEditingExisting(false);
    setLaunchNumber(nextNum);
    setTransactionDate(getTodayLocalYYYYMMDD());
    showToast('success', 'Lançamento copiado como novo rascunho. Ajuste data/valor e clique em Salvar.');
  };

  const validateAndBuildPartFromEditor = (existingId?: string): TransactionEntryPart | null => {
    if (isInternalTransferRedirectCode(chartCodeInput)) {
      redirectToTransferFromLedger(Number(chartCodeInput.trim()));
      return null;
    }
    if (isInternalTransferRedirectCode(historyCodeInput)) {
      redirectToTransferFromLedger(Number(historyCodeInput.trim()));
      return null;
    }
    if (!validateChartCodeOnExit()) return null;
    if (!validateHistoryCodeOnExit()) return null;

    const matchedChart =
      (chartAccountId && analyticChartAccounts.find(c => c.id === chartAccountId)) ||
      (chartCodeInput.trim() && !isNaN(Number(chartCodeInput.trim()))
        ? analyticChartAccounts.find(c => Number(c.reduced_code) === Number(chartCodeInput.trim()))
        : undefined);

    if (!matchedChart && !chartAccountName.trim()) {
      showToast('error', 'Informe a Conta Contábil da partida.');
      focusInvalidElement('chartAccount', chartCodeInputRef.current);
      return null;
    }
    if (matchedChart && !isChartAccountCompatibleWithDirection(matchedChart, direction)) {
      showToast(
        'error',
        `A conta "${matchedChart.reduced_code ?? matchedChart.code} - ${matchedChart.name}" não é compatível com ${
          direction === 'entrada' ? 'Entrada (+)' : 'Saída (-)'
        }.`
      );
      focusInvalidElement('chartAccount', chartCodeInputRef.current);
      return null;
    }

    const amt = parseBrazilianCurrency(amountText);
    if (isNaN(amt) || amt <= 0) {
      showToast('error', 'Informe o valor da partida maior que zero.');
      focusInvalidElement('amount', amountInputRef.current);
      return null;
    }

    const resolvedName = matchedChart?.name || chartAccountName.trim();
    const resolvedReduced =
      matchedChart?.reduced_code ?? (chartCodeInput.trim() ? Number(chartCodeInput.trim()) : null);
    const resolvedHistoryCode =
      historyCodeInput.trim() ||
      (standardEntryId ? standardEntries.find(s => s.id === standardEntryId)?.code : undefined) ||
      undefined;

    return {
      id: existingId || crypto.randomUUID(),
      chart_account_id: matchedChart?.id || chartAccountId || null,
      chart_reduced_code: resolvedReduced,
      chart_account_name: resolvedName,
      doc_type: docType || undefined,
      document_number: documentNumber.trim() || undefined,
      amount: roundMoney(amt),
      standard_entry_id: standardEntryId || null,
      history_code: resolvedHistoryCode,
      history_template: clampHistoryText(
        historyTemplate.trim() || resolvedName.toUpperCase(),
        MAX_HISTORY_TEMPLATE_LENGTH
      ),
      complementary_history:
        clampHistoryText(complementaryHistory.trim(), MAX_COMPLEMENTARY_HISTORY_LENGTH) || undefined,
      counterpart_bank: counterpartBank.trim() || undefined,
      unit_id: autoCostCenterUnitId
    };
  };

  const handleAddPartFromEditor = () => {
    const newPart = validateAndBuildPartFromEditor();
    if (!newPart) return;
    if (invalidField === 'parts' || invalidField === 'amount' || invalidField === 'chartAccount') {
      setInvalidField(null);
    }
    setParts(prev => [...prev, newPart]);
    clearPartEditorFields();
    requestAnimationFrame(() => docTypeSelectRef.current?.focus());
  };

  const handleStartEditPart = (idx: number) => {
    const part = parts[idx];
    if (!part) return;
    setInvalidField(null);
    setEditingPartIndex(idx);
    setDocType(part.doc_type || '');
    setDocumentNumber(part.document_number || '');
    setAmountText(formatBrazilianMoneyInput(Number(part.amount || 0)));
    setChartCodeInput(
      part.chart_reduced_code !== null && part.chart_reduced_code !== undefined
        ? String(part.chart_reduced_code)
        : ''
    );
    setChartAccountId(part.chart_account_id || null);
    setChartAccountName(part.chart_account_name || '');
    setShowInlineChartDropdown(false);
    setCounterpartBank(part.counterpart_bank || '');
    setCounterpartAccountId('');
    const matchedStd = part.standard_entry_id
      ? standardEntries.find(s => s.id === part.standard_entry_id)
      : undefined;
    setStandardEntryId(part.standard_entry_id || '');
    setHistoryCodeInput(part.history_code || matchedStd?.code || '');
    setHistoryTemplate(part.history_template || '');
    setShowInlineHistoryDropdown(false);
    setComplementaryHistory(part.complementary_history || '');
    requestAnimationFrame(() => amountInputRef.current?.focus());
  };

  const handleUpdatePartFromEditor = () => {
    if (editingPartIndex === null) return;
    const current = parts[editingPartIndex];
    if (!current) return;
    const updated = validateAndBuildPartFromEditor(current.id);
    if (!updated) return;
    setParts(prev => prev.map((p, i) => (i === editingPartIndex ? updated : p)));
    setEditingPartIndex(null);
    setInvalidField(null);
    clearPartEditorFields();
    requestAnimationFrame(() => docTypeSelectRef.current?.focus());
  };

  const handleCancelEditPart = () => {
    setEditingPartIndex(null);
    setInvalidField(null);
    clearPartEditorFields();
  };

  const handleRemovePart = (idx: number) => {
    setParts(prev => prev.filter((_, i) => i !== idx));
    if (editingPartIndex === idx) {
      setEditingPartIndex(null);
      clearPartEditorFields();
    } else if (editingPartIndex !== null && editingPartIndex > idx) {
      setEditingPartIndex(editingPartIndex - 1);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      showToast('error', 'O anexo deve ter no máximo 1,5 MB.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setAttachments(prev => [
        ...prev,
        {
          id: crypto.randomUUID(),
          name: file.name,
          mime_type: file.type,
          size: file.size,
          data_url: dataUrl,
          uploaded_at: new Date().toISOString()
        }
      ]);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const parsedTotalAmount = parseBrazilianCurrency(amountText);
  const partsSum = roundMoney(parts.reduce((s, p) => s + Number(p.amount || 0), 0));
  const effectiveTotalAmount = isMultipartida ? partsSum : parsedTotalAmount;
  const hasPendingPartEditorDraft = Boolean(
    isMultipartida &&
      (chartAccountId ||
        chartCodeInput.trim() ||
        chartAccountName.trim() ||
        parsedTotalAmount > 0 ||
        historyCodeInput.trim() ||
        historyTemplate.trim() ||
        complementaryHistory.trim())
  );

  const projectedBalance = useMemo(() => {
    if (calculatedBalance === null || effectiveTotalAmount <= 0) return null;
    if (isEditingExisting) return null;
    return direction === 'entrada'
      ? roundMoney(calculatedBalance + effectiveTotalAmount)
      : roundMoney(calculatedBalance - effectiveTotalAmount);
  }, [calculatedBalance, effectiveTotalAmount, direction, isEditingExisting]);

  const focusInvalidElement = (fieldKey: string, targetEl: HTMLElement | null | undefined) => {
    setInvalidField(fieldKey);
    requestAnimationFrame(() => {
      if (!targetEl) return;
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetEl.focus();
      if (targetEl instanceof HTMLInputElement && targetEl.type !== 'date') {
        targetEl.select?.();
      }
    });
  };

  const handleSaveTransaction = async (options?: { fromNewButton?: boolean }) => {
    if (modeTab === 'TRANSFER') return;
    setNotice(null);

    const partTransferCode = isMultipartida
      ? parts.find(p => isInternalTransferRedirectCode(p.chart_reduced_code))?.chart_reduced_code
      : null;
    if (
      isInternalTransferRedirectCode(chartCodeInput) ||
      isInternalTransferRedirectCode(historyCodeInput) ||
      isInternalTransferRedirectCode(partTransferCode)
    ) {
      const codeToUse = isInternalTransferRedirectCode(chartCodeInput)
        ? Number(chartCodeInput.trim())
        : isInternalTransferRedirectCode(historyCodeInput)
          ? Number(historyCodeInput.trim())
          : Number(partTransferCode);
      redirectToTransferFromLedger(
        codeToUse,
        `O código ${codeToUse} não pode ser gravado em Movimentação Caixa / Banco. Utilize a tela de Transferência Interna.`
      );
      return;
    }

    if (!validateAccountCodeOnExit()) return;

    if (isMultipartida) {
      if (editingPartIndex !== null) {
        if (innerTab !== 'geral') setInnerTab('geral');
        showToast(
          'error',
          'Você está editando uma partida. Clique em "Atualizar" ou "Cancelar" antes de salvar o lançamento.'
        );
        focusInvalidElement('parts', updatePartBtnRef.current);
        return;
      }
      if (parts.length === 0) {
        if (innerTab !== 'geral') setInnerTab('geral');
        showToast(
          'error',
          hasPendingPartEditorDraft
            ? 'Clique em "Adicionar Partida" para incluir a partida na tabela antes de salvar.'
            : 'Adicione ao menos uma partida no modo Lançamento Multipartidas.'
        );
        focusInvalidElement('parts', addPartBtnRef.current);
        return;
      }
      if (hasPendingPartEditorDraft) {
        if (innerTab !== 'geral') setInnerTab('geral');
        showToast(
          'error',
          'Há uma partida preenchida acima que ainda não foi adicionada à tabela. Clique em "Adicionar Partida" ou limpe os campos.'
        );
        focusInvalidElement('parts', addPartBtnRef.current);
        return;
      }
    } else {
      if (!validateChartCodeOnExit()) return;
      if (!validateHistoryCodeOnExit()) return;
    }

    const isDateValid = isValidDateString(transactionDate);
    const totalForSave = isMultipartida ? partsSum : parsedTotalAmount;
    const preValidationIssue = findTransactionValidationIssue({
      financial_account_id: activeAccount?.id || '',
      transaction_date: transactionDate,
      isDateValid,
      total_amount: totalForSave,
      chart_account_id: chartAccountId,
      chart_reduced_code: chartCodeInput.trim() ? Number(chartCodeInput.trim()) : null,
      chart_account_name: chartAccountName.trim(),
      is_multipartida: isMultipartida,
      entries: parts
    });

    if (preValidationIssue) {
      if (innerTab !== 'geral') setInnerTab('geral');
      showToast('error', preValidationIssue.message);
      if (preValidationIssue.field === 'account') {
        focusInvalidElement('account', accountCodeRef.current);
      } else if (preValidationIssue.field === 'date') {
        focusInvalidElement('date', dateInputRef.current);
      } else if (preValidationIssue.field === 'chartAccount') {
        focusInvalidElement('chartAccount', chartCodeInputRef.current);
      } else if (preValidationIssue.field === 'amount') {
        focusInvalidElement('amount', amountInputRef.current);
      } else if (preValidationIssue.field === 'parts') {
        focusInvalidElement('parts', addPartBtnRef.current);
      }
      return;
    }

    if (!activeAccount) return;

    if (isTransferMode && !selectedCounterpartAccount) {
      if (innerTab !== 'geral') setInnerTab('geral');
      showToast(
        'error',
        direction === 'saida'
          ? 'Em lançamentos de transferência (Saída), informe a conta de destino no campo Banco / Caixa Contra-partida.'
          : 'Em lançamentos de transferência (Entrada), informe a conta de origem no campo Banco / Caixa Contra-partida.'
      );
      focusInvalidElement('counterpartAccount', counterpartSelectRef.current);
      return;
    }

    const now = new Date().toISOString();
    const id = selectedTxId || crypto.randomUUID();
    const existingTx = selectedTxId ? transactions.find(t => t.id === selectedTxId) : undefined;
    const existingPairTx = existingTx?.transfer_pair_id
      ? transactions.find(t => t.id !== existingTx.id && t.transfer_pair_id === existingTx.transfer_pair_id)
      : undefined;
    const effectiveUnitId = autoCostCenterUnitId || activeAccount.unit_id || 'matriz';
    const resolvedLaunch =
      launchNumber.trim() || (await treasuryService.generateNextLaunchNumber(effectiveUnitId));

    const transferPairId =
      isTransferMode && selectedCounterpartAccount
        ? existingTx?.transfer_pair_id || crypto.randomUUID()
        : undefined;

    const counterpartLabel =
      isTransferMode && selectedCounterpartAccount
        ? `${selectedCounterpartAccount.code} - ${selectedCounterpartAccount.name}`
        : counterpartBank.trim() || undefined;

    const multiSummaryAccountName =
      parts.length === 1
        ? parts[0].chart_account_name
        : `${parts[0]?.chart_account_name || 'Rateio'} (+${parts.length - 1})`;
    const multiSummaryHistory = clampHistoryText(
      parts
        .map(p => p.complementary_history || p.history_template)
        .filter(Boolean)
        .slice(0, 2)
        .join(' | '),
      MAX_COMPLEMENTARY_HISTORY_LENGTH
    );

    const payload: FinancialTransaction = {
      id,
      launch_number: resolvedLaunch,
      receipt_number: receiptNumber.trim() || undefined,
      origin: activeAccount.origin as TreasuryOrigin,
      financial_account_id: activeAccount.id,
      financial_account_name: activeAccount.name,
      transaction_date: transactionDate,
      direction,
      total_amount: totalForSave,
      doc_type: isMultipartida ? parts[0]?.doc_type || undefined : docType || undefined,
      document_number: isMultipartida
        ? parts.find(p => p.document_number)?.document_number || undefined
        : documentNumber.trim() || undefined,
      nominal_check: existingTx?.nominal_check || undefined,
      standard_entry_id: isMultipartida
        ? parts.length === 1
          ? parts[0]?.standard_entry_id || null
          : null
        : standardEntryId || null,
      chart_account_id: isMultipartida
        ? parts.length === 1
          ? parts[0]?.chart_account_id || null
          : null
        : chartAccountId,
      chart_reduced_code: isMultipartida
        ? parts.length === 1
          ? parts[0]?.chart_reduced_code ?? null
          : null
        : chartCodeInput.trim()
          ? Number(chartCodeInput.trim())
          : null,
      chart_account_name: isMultipartida
        ? multiSummaryAccountName
        : chartAccountName.trim() || historyTemplate.trim() || 'Lançamento',
      counterpart_bank: isMultipartida
        ? parts.find(p => p.counterpart_bank)?.counterpart_bank || undefined
        : counterpartLabel,
      history_template: clampHistoryText(
        isMultipartida
          ? parts.length === 1
            ? parts[0]?.history_template || ''
            : `RATEIO MULTIPARTIDAS (${parts.length} PARTIDAS)`
          : historyTemplate.trim(),
        MAX_HISTORY_TEMPLATE_LENGTH
      ),
      complementary_history: clampHistoryText(
        isMultipartida ? multiSummaryHistory : complementaryHistory.trim(),
        MAX_COMPLEMENTARY_HISTORY_LENGTH
      ),
      is_multipartida: isMultipartida,
      entries: isMultipartida ? parts : [],
      attachments,
      transfer_pair_id: transferPairId,
      source_type: transferPairId
        ? 'transfer'
        : existingTx?.source_type === 'transfer'
          ? 'manual'
          : existingTx?.source_type || 'manual',
      source_id: transferPairId || (existingTx?.source_type === 'transfer' ? undefined : existingTx?.source_id),
      status: existingTx?.status || 'confirmado',
      unit_id: effectiveUnitId,
      user_id: user?.uid || '',
      created_at: existingTx?.created_at || now,
      updated_at: now
    };

    const validation = validateTransactionEntries(payload);
    if (!validation.valid) {
      showToast('error', validation.error || 'Dados inválidos.');
      return;
    }

    setInvalidField(null);
    setIsSaving(true);
    try {
      if (isTransferMode && selectedCounterpartAccount && transferPairId) {
        const pairBaseNum = parseInt(resolvedLaunch, 10);
        const pairLaunch =
          existingPairTx?.launch_number ||
          (!isNaN(pairBaseNum) ? String(pairBaseNum + 1).padStart(6, '0') : resolvedLaunch);
        const pairDirection: 'entrada' | 'saida' = direction === 'saida' ? 'entrada' : 'saida';
        const pairPayload: FinancialTransaction = {
          id: existingPairTx?.id || crypto.randomUUID(),
          launch_number: pairLaunch,
          receipt_number: receiptNumber.trim() || undefined,
          origin: selectedCounterpartAccount.origin as TreasuryOrigin,
          financial_account_id: selectedCounterpartAccount.id,
          financial_account_name: selectedCounterpartAccount.name,
          transaction_date: transactionDate,
          direction: pairDirection,
          total_amount: parsedTotalAmount,
          doc_type: docType || undefined,
          document_number: documentNumber.trim() || undefined,
          standard_entry_id: standardEntryId || null,
          chart_account_id: chartAccountId,
          chart_reduced_code: chartCodeInput.trim() ? Number(chartCodeInput.trim()) : null,
          chart_account_name: chartAccountName.trim() || historyTemplate.trim() || 'Transferência',
          counterpart_bank: `${activeAccount.code} - ${activeAccount.name}`,
          history_template: clampHistoryText(
            historyTemplate.trim() ||
              `${pairDirection === 'entrada' ? 'TRANSF. DE' : 'TRANSF. P/'} ${activeAccount.name}`,
            MAX_HISTORY_TEMPLATE_LENGTH
          ),
          complementary_history: clampHistoryText(
            complementaryHistory.trim() ||
              `${
                pairDirection === 'entrada' ? 'Recebimento de transferência de' : 'Transferência para'
              } ${activeAccount.name}`,
            MAX_COMPLEMENTARY_HISTORY_LENGTH
          ),
          is_multipartida: false,
          entries: [],
          attachments: [],
          transfer_pair_id: transferPairId,
          source_type: 'transfer',
          source_id: transferPairId,
          status: existingPairTx?.status || 'confirmado',
          unit_id: selectedCounterpartAccount.unit_id || effectiveUnitId,
          user_id: user?.uid || '',
          created_at: existingPairTx?.created_at || now,
          updated_at: now
        };
        await saveBatch('financial_transactions', [payload, pairPayload]);
      } else {
        await saveData('financial_transactions', id, payload);
        if (existingPairTx) {
          await deleteData('financial_transactions', existingPairTx.id);
        }
      }

      await loadData();
      await resetForm(false);
      showToast(
        'success',
        options?.fromNewButton
          ? isTransferMode && selectedCounterpartAccount
            ? 'Transferência e contra-partida salvas! Formulário habilitado para novo lançamento.'
            : 'Lançamento salvo! Formulário habilitado para novo lançamento.'
          : isTransferMode && selectedCounterpartAccount
          ? selectedTxId
            ? 'Transferência e contra-partida atualizadas com sucesso!'
            : 'Transferência registrada em ambas as contas (origem e destino)!'
          : selectedTxId
          ? 'Lançamento atualizado com sucesso!'
          : 'Lançamento gravado com sucesso!'
      );
    } catch (err: any) {
      showToast('error', 'Erro ao salvar lançamento: ' + (err?.message || ''));
    } finally {
      setIsSaving(false);
    }
  };

  const handleNewTransaction = async () => {
    if (modeTab === 'TRANSFER' || isSaving) return;

    const hasDraft = Boolean(
      selectedTxId ||
        accountCodeInput.trim() ||
        chartCodeInput.trim() ||
        chartAccountId ||
        chartAccountName.trim() ||
        parsedTotalAmount > 0 ||
        historyCodeInput.trim() ||
        historyTemplate.trim() ||
        complementaryHistory.trim() ||
        documentNumber.trim() ||
        docType ||
        counterpartAccountId ||
        (isMultipartida && parts.length > 0) ||
        attachments.length > 0
    );

    if (!hasDraft) {
      await resetForm(false);
      return;
    }

    await handleSaveTransaction({ fromNewButton: true });
  };

  const handleDeleteSelected = async (txToDelete?: FinancialTransaction) => {
    if (!canDelete) return;
    const target = txToDelete || transactions.find(t => t.id === selectedTxId);
    if (!target) return;
    setIsSaving(true);
    try {
      await treasuryService.deleteTransactionWithPair(target);
      await loadData();
      if (target.id === selectedTxId) await resetForm(false);
      showToast(
        'success',
        target.transfer_pair_id
          ? 'Transferência e contra-partida excluídas.'
          : 'Lançamento excluído com sucesso.'
      );
    } catch (err: any) {
      showToast('error', 'Erro ao excluir lançamento: ' + (err?.message || ''));
    } finally {
      setIsSaving(false);
    }
  };

  const handleTransferFieldEnter = (e: React.KeyboardEvent, nextEl: HTMLElement | null) => {
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      nextEl?.focus();
    }
  };

  const executeTransferSave = async () => {
    const fromAcc = scopedAccounts.find(a => a.id === transferFromId);
    const toAcc = allTransferAccounts.find(a => a.id === transferToId);
    if (!fromAcc) {
      const outOfUnit = Boolean(
        transferFromId && allTransferAccounts.some(a => a.id === transferFromId)
      );
      showToast(
        'error',
        outOfUnit
          ? 'A conta de origem deve pertencer à unidade/polo ativa.'
          : 'Selecione a conta de origem.'
      );
      focusInvalidElement('transferFrom', transferFromRef.current);
      return;
    }
    if (!toAcc || fromAcc.id === toAcc.id) {
      showToast(
        'error',
        !toAcc
          ? 'Selecione a conta de destino.'
          : 'Selecione contas distintas para origem e destino da transferência.'
      );
      focusInvalidElement('transferTo', transferToRef.current);
      return;
    }
    if (transferCode !== 808 && transferCode !== 809 && transferCode !== 836) {
      showToast('error', 'Selecione a natureza contábil da transferência.');
      focusInvalidElement('transferCode', transferCodeRef.current);
      return;
    }
    if (!isValidDateString(transferDate)) {
      showToast('error', 'Informe uma data válida para a transferência.');
      focusInvalidElement('transferDate', transferDateRef.current);
      return;
    }
    const amt = parseBrazilianCurrency(transferAmount);
    if (amt <= 0) {
      showToast('error', 'O valor da transferência deve ser maior que zero.');
      focusInvalidElement('transferAmount', transferAmountRef.current);
      return;
    }
    setInvalidField(null);
    setIsSaving(true);
    try {
      if (editingTransferSource) {
        const now = new Date().toISOString();
        const existingOut =
          editingTransferSource.tx.direction === 'saida'
            ? editingTransferSource.tx
            : editingTransferSource.pairTx;
        const existingIn =
          editingTransferSource.tx.direction === 'entrada'
            ? editingTransferSource.tx
            : editingTransferSource.pairTx;
        const transferPairId =
          editingTransferSource.tx.transfer_pair_id || crypto.randomUUID();
        const chartName =
          transferCode === 808
            ? 'Transferência entre Caixa e Banco / Unidades'
            : transferCode === 836
              ? 'Transitória para PIX'
              : 'Transferência entre Bancos / Unidades';
        const baseLaunch = await treasuryService
          .generateNextLaunchNumber(fromAcc.unit_id || autoCostCenterUnitId || 'matriz')
          .catch(() => '000001');
        const baseNum = parseInt(baseLaunch, 10);

        const outTx: FinancialTransaction = {
          id: existingOut?.id || crypto.randomUUID(),
          launch_number:
            existingOut?.launch_number || String(isNaN(baseNum) ? 1 : baseNum).padStart(6, '0'),
          origin: fromAcc.origin,
          financial_account_id: fromAcc.id,
          financial_account_name: fromAcc.name,
          transaction_date: normalizeDateKey(transferDate),
          direction: 'saida',
          total_amount: roundMoney(amt),
          doc_type: transferDocType || undefined,
          document_number: transferDoc || '',
          chart_reduced_code: transferCode,
          chart_account_name: chartName,
          counterpart_bank: `${toAcc.code} - ${toAcc.name}`,
          history_template: clampHistoryText(`TRANSF. P/ ${toAcc.name}`, MAX_HISTORY_TEMPLATE_LENGTH),
          complementary_history: clampHistoryText(
            transferNotes.trim() || `Transferência de ${fromAcc.name} para ${toAcc.name}`,
            MAX_COMPLEMENTARY_HISTORY_LENGTH
          ),
          is_multipartida: false,
          entries: [],
          attachments: existingOut?.attachments || [],
          transfer_pair_id: transferPairId,
          source_type: 'transfer',
          source_id: transferPairId,
          status: existingOut?.status || 'confirmado',
          unit_id: fromAcc.unit_id || autoCostCenterUnitId || 'matriz',
          user_id: user?.uid || '',
          created_at: existingOut?.created_at || now,
          updated_at: now
        };

        const inTx: FinancialTransaction = {
          id: existingIn?.id || crypto.randomUUID(),
          launch_number:
            existingIn?.launch_number || String(isNaN(baseNum) ? 2 : baseNum + 1).padStart(6, '0'),
          origin: toAcc.origin,
          financial_account_id: toAcc.id,
          financial_account_name: toAcc.name,
          transaction_date: normalizeDateKey(transferDate),
          direction: 'entrada',
          total_amount: roundMoney(amt),
          doc_type: transferDocType || undefined,
          document_number: transferDoc || '',
          chart_reduced_code: transferCode,
          chart_account_name: chartName,
          counterpart_bank: `${fromAcc.code} - ${fromAcc.name}`,
          history_template: clampHistoryText(`TRANSF. DE ${fromAcc.name}`, MAX_HISTORY_TEMPLATE_LENGTH),
          complementary_history: clampHistoryText(
            transferNotes.trim() || `Recebimento de transferência de ${fromAcc.name}`,
            MAX_COMPLEMENTARY_HISTORY_LENGTH
          ),
          is_multipartida: false,
          entries: [],
          attachments: existingIn?.attachments || [],
          transfer_pair_id: transferPairId,
          source_type: 'transfer',
          source_id: transferPairId,
          status: existingIn?.status || 'confirmado',
          unit_id: toAcc.unit_id || autoCostCenterUnitId || 'matriz',
          user_id: user?.uid || '',
          created_at: existingIn?.created_at || now,
          updated_at: now
        };

        await saveBatch('financial_transactions', [outTx, inTx]);
        setEditingTransferSource(null);
      } else {
        await treasuryService.createInternalTransfer({
          fromAccount: fromAcc,
          toAccount: toAcc,
          amount: amt,
          date: transferDate,
          chartReducedCode: transferCode,
          docType: transferDocType || undefined,
          documentNumber: transferDoc,
          complementaryHistory: transferNotes,
          unitId: fromAcc.unit_id || autoCostCenterUnitId || 'matriz',
          userId: user?.uid
        });
      }
      await loadData();
      setEditingTransferSource(null);
      setTransferFromId('');
      setTransferToId('');
      setTransferCode('');
      setTransferAmount('');
      setTransferDocType('');
      setTransferDoc('');
      setTransferNotes('');
      await resetForm(false);
      setModeTab('LANCAMENTO');
      showToast('success', 'Transferência interna registrada e pareada em ambas as contas!');
      requestAnimationFrame(() => accountCodeRef.current?.focus());
    } catch (err: any) {
      showToast('error', err?.message || 'Erro ao registrar transferência.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeTransferSave();
  };

  const handleQuickInitAccounts = async () => {
    setIsSaving(true);
    try {
      const targetUnit = !selectedUnitId || selectedUnitId === 'all' ? 'all' : selectedUnitId;
      await treasuryService.seedDiocesanChartOfAccounts('all', user?.uid);
      await treasuryService.seedDefaultTreasurySetup(targetUnit, user?.uid, units);
      await loadData();
      showToast('success', 'Plano de Contas e Caixas/Bancos (Caixa 1/2 • Banco 10/20) configurados!');
    } catch (err: any) {
      showToast('error', err?.message || 'Erro na inicialização.');
    } finally {
      setIsSaving(false);
    }
  };

  const nonStandardAccounts = useMemo(
    () => findNonStandardFinancialAccounts(financialAccounts, units),
    [financialAccounts, units]
  );

  const handleCleanAndRelinkAccounts = async () => {
    setIsSaving(true);
    try {
      const res = await treasuryService.reconcileAndCleanFinancialAccounts({
        scopeUnitId: 'all',
        unitsList: units,
        userId: user?.uid
      });
      await loadData();
      showToast(
        'success',
        `Contas padronizadas! ${res.accountsRemoved} conta(s) extra(s) removida(s) e ${res.transactionsRelinked + res.payablesRelinked} vínculo(s) corrigido(s).`
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Erro ao padronizar contas e vínculos.');
    } finally {
      setIsSaving(false);
    }
  };

  const SEARCH_PAGE_SIZE = 15;

  const searchSelectedFinAccount = useMemo(() => {
    if (searchFinAccId) {
      return financialAccounts.find(a => a.id === searchFinAccId) || null;
    }
    return null;
  }, [financialAccounts, searchFinAccId]);

  const unitTransactionCount = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return transactions.length;
    return transactions.filter(tx => isItemInUnit(getItemUnitId(tx) || 'matriz', selectedUnitId, units)).length;
  }, [transactions, selectedUnitId, units]);

  const centerSearchModal = () => {
    searchModalOffsetRef.current = { x: 0, y: 0 };
    if (searchModalBoxRef.current) {
      searchModalBoxRef.current.style.transform = '';
    }
  };

  useEffect(() => {
    if (!isDraggingSearchModal) return;

    const handleMouseMove = (ev: MouseEvent) => {
      const start = searchModalDragStartRef.current;
      if (!start) return;
      const dx = ev.clientX - start.mouseX;
      const dy = ev.clientY - start.mouseY;
      const maxX = Math.max(240, window.innerWidth * 0.45);
      const maxY = Math.max(160, window.innerHeight * 0.42);
      const nextX = Math.max(-maxX, Math.min(maxX, start.startX + dx));
      const nextY = Math.max(-maxY, Math.min(maxY, start.startY + dy));
      searchModalOffsetRef.current = { x: nextX, y: nextY };
      if (searchModalBoxRef.current) {
        searchModalBoxRef.current.style.transform = `translate3d(${nextX}px, ${nextY}px, 0)`;
      }
    };

    const handleMouseUp = () => {
      searchModalDragStartRef.current = null;
      setIsDraggingSearchModal(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingSearchModal]);

  const handleSearchModalHeaderMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    searchModalDragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startX: searchModalOffsetRef.current.x,
      startY: searchModalOffsetRef.current.y
    };
    setIsDraggingSearchModal(true);
  };

  const buildCurrentSearchFilters = (): TreasurySearchFilters => {
    const unitScope = selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'all';
    return {
      financialAccountId: searchFinAccId || undefined,
      chartReducedCode: searchChartCode.trim() || undefined,
      historyCode: searchHistoryCode.trim() || undefined,
      historyStandardEntryId: searchHistoryStandardId || undefined,
      historyTemplateText: searchHistoryName.trim() || undefined,
      startDate: filterStartDate || undefined,
      endDate: filterEndDate || undefined,
      sortOrder: searchSortOrder,
      costCenterUnitId: unitScope,
      minAmount: parseBrazilianCurrency(searchMinAmountText),
      maxAmount: parseBrazilianCurrency(searchMaxAmountText)
    };
  };

  const handleExecuteHistorySearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    setShowSearchFinAccDropdown(false);
    const check = hasMinimumHistorySearchCriteria({
      financialAccountId: searchFinAccId,
      chartCodeOrResolved: searchChartName.trim(),
      startDate: filterStartDate,
      endDate: filterEndDate
    });
    if (!check.valid) {
      setSearchValidationError(
        check.message || 'Informe uma conta e ao menos uma data no Período para buscar.'
      );
      setSearchInvalidTarget(check.missing);
      setAppliedSearchFilters(null);
      setSelectedSearchTxId(null);
      requestAnimationFrame(() => {
        if (check.missing === 'account' || check.missing === 'both') {
          searchFinAccInputRef.current?.focus();
        } else if (check.missing === 'date') {
          searchStartDateInputRef.current?.focus();
        }
      });
      return;
    }
    setSearchValidationError(null);
    setSearchInvalidTarget(null);
    setAppliedSearchFilters(buildCurrentSearchFilters());
    setSearchPage(1);
    setSelectedSearchTxId(null);
  };

  const resetHistorySearchFilters = () => {
    setSearchFinAccCode('');
    setSearchFinAccId('');
    setShowSearchFinAccDropdown(false);
    setSearchChartCode('');
    setSearchChartName('');
    setSearchHistoryCode('');
    setSearchHistoryName('');
    setSearchHistoryStandardId('');
    setFilterStartDate('');
    setFilterEndDate('');
    setSearchSortOrder('desc');
    setSearchMinAmountText('');
    setSearchMaxAmountText('');
    setSearchValidationError(null);
    setSearchInvalidTarget(null);
    setAppliedSearchFilters(null);
    setSearchPage(1);
    setSelectedSearchTxId(null);
  };

  const openHistorySearchModal = () => {
    resetHistorySearchFilters();
    setShowHistorySearchModal(true);
    requestAnimationFrame(() => {
      centerSearchModal();
      searchFinAccInputRef.current?.focus();
    });
  };

  const filteredTransactions = useMemo(() => {
    if (!appliedSearchFilters) return [];
    const unitScope = selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'all';
    return filterTreasuryTransactions(
      transactions,
      {
        ...appliedSearchFilters,
        costCenterUnitId: unitScope
      },
      units
    );
  }, [transactions, appliedSearchFilters, selectedUnitId, units]);

  const totalSearchPages = Math.max(1, Math.ceil(filteredTransactions.length / SEARCH_PAGE_SIZE));
  const safeSearchPage = Math.min(searchPage, totalSearchPages);
  const paginatedTransactions = useMemo(() => {
    const start = (safeSearchPage - 1) * SEARCH_PAGE_SIZE;
    return filteredTransactions.slice(start, start + SEARCH_PAGE_SIZE);
  }, [filteredTransactions, safeSearchPage]);

  const listTotals = useMemo(() => {
    let entries = 0;
    let exits = 0;
    for (const tx of filteredTransactions) {
      if (tx.status === 'cancelado') continue;
      if (tx.direction === 'entrada') entries += Number(tx.total_amount || 0);
      else exits += Number(tx.total_amount || 0);
    }
    return {
      entries: roundMoney(entries),
      exits: roundMoney(exits),
      net: roundMoney(entries - exits)
    };
  }, [filteredTransactions]);

  const activeUnitDisplayLabel = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === 'all') return 'Todas as Unidades (Matriz e Filiais)';
    return units.find(u => u.id === selectedUnitId)?.name || selectedUnitId;
  }, [selectedUnitId, units]);

  const handleSelectSearchTransaction = (tx: FinancialTransaction) => {
    loadTransactionIntoForm(tx);
    setShowHistorySearchModal(false);
  };

  const isBankOrigin = activeAccount?.origin === 'BNC';

  return (
    <div
      className="space-y-4"
      onKeyDown={e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          if (modeTab === 'LANCAMENTO') {
            handleSaveTransaction();
          } else if (modeTab === 'TRANSFER') {
            executeTransferSave();
          }
        }
      }}
    >
      <PageHeader
        icon={Wallet}
        title="Tesouraria — Movimentação Caixa e Banco"
        description="Tela unificada e dinâmica: digite o código da conta (1, 2, 10 ou 20), informe data, entrada/saída e conta contábil"
        badge="Tesouraria"
      >
        <button
          type="button"
          onClick={() => setShowCadastroHubModal(true)}
          className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
          title="Acessar cadastros de Contas de Movimentação (Caixa / Banco) e Plano Financeiro"
        >
          <FolderPlus size={14} className="text-teal-600" />
          <span>Cadastro</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/boletim-financeiro')}
          className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
        >
          <FileBarChart2 size={14} className="text-emerald-600" />
          <span>Boletim Financeiro</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/prestacao-contas')}
          className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
        >
          <FileCheck2 size={14} className="text-indigo-600" />
          <span>Prestação de Contas</span>
        </button>
      </PageHeader>

      <div className="max-w-7xl mx-auto space-y-4">
      {notice && (
        <div
          className={cn(
            'p-3 rounded-xl border flex items-center justify-between gap-3 text-xs font-bold',
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : notice.type === 'info'
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          )}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? (
              <CheckCircle2 size={16} />
            ) : notice.type === 'info' ? (
              <ArrowLeftRight size={16} />
            ) : (
              <AlertCircle size={16} />
            )}
            <span>{notice.message}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="p-1 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      <TreasurySchemaBanner
        missingTables={missingTables}
        onRecheck={loadData}
        isChecking={isLoading}
      />

      {!isLoading && missingTables.length === 0 && scopedAccounts.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-900">
            <p className="font-bold text-sm">Configuração Inicial de Tesouraria Pendente</p>
            <p className="mt-0.5">
              Para registrar lançamentos de Caixa e Bancos (Caixa: 1 Matriz / 2 Filial · Banco: 10 Matriz / 20 Filial), inicialize o Plano de Contas e as contas padrão.
            </p>
          </div>
          <button
            type="button"
            onClick={handleQuickInitAccounts}
            disabled={isSaving}
            className={cn('px-4 py-2 text-xs font-bold shrink-0', SYS_BTN.new)}
          >
            <Sparkles size={14} />
            <span>Inicializar Tesouraria Agora</span>
          </button>
        </div>
      )}

      {!isLoading && missingTables.length === 0 && nonStandardAccounts.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-900">
            <p className="font-bold text-sm">Contas inconsistentes ou duplicadas detectadas na Tesouraria</p>
            <p className="mt-0.5">
              Foram encontradas {nonStandardAccounts.length} conta(s) com categoria incompatível à origem (Caixa/Banco), código duplicado ou conflito de numeração oficial. Corrija os vínculos automaticamente.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCleanAndRelinkAccounts}
            disabled={isSaving}
            className={cn('px-3.5 py-2 text-xs font-bold shrink-0', SYS_BTN.new)}
          >
            <Sparkles size={14} />
            <span>Corrigir Contas & Vínculos</span>
          </button>
        </div>
      )}

      {/* Barra Unificada: Movimentação Caixa / Banco | Transferência + Acesso Rápido às Contas */}
      <div className="bg-white rounded-xl border border-slate-200 p-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-skip-code-blur="true"
            onClick={() => setModeTab('LANCAMENTO')}
            className={cn(
              'px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0',
              modeTab === 'LANCAMENTO' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            )}
          >
            <Wallet size={14} />
            <span>Movimentação Caixa / Banco</span>
          </button>
          <button
            type="button"
            data-skip-code-blur="true"
            onClick={() => {
              if (modeTab !== 'TRANSFER') {
                setEditingTransferSource(null);
                setTransferFromId('');
                setTransferToId('');
                setTransferCode('');
                setTransferAmount('');
                setTransferDocType('');
                setTransferDoc('');
                setTransferNotes('');
                setInvalidField(null);
                setModeTab('TRANSFER');
                requestAnimationFrame(() => transferFromRef.current?.focus());
              }
            }}
            className={cn(
              'px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0',
              modeTab === 'TRANSFER' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            )}
          >
            <ArrowLeftRight size={14} />
            <span>Transferência Interna (808/809)</span>
          </button>
        </div>

        {/* Saldos rápidos clicáveis para seleção em 1 clique */}
        <div className="flex flex-wrap items-center gap-1.5">
          {scopedAccounts.map(acc => {
            const bal = computeAccountBalance(acc, transactions);
            const isSelected = activeAccount?.id === acc.id && modeTab === 'LANCAMENTO';
            return (
              <button
                key={acc.id}
                type="button"
                data-skip-code-blur="true"
                onClick={() => {
                  setModeTab('LANCAMENTO');
                  selectAccountImmediately(acc, true);
                }}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap tabular-nums',
                  isSelected
                    ? acc.origin === 'BNC'
                      ? 'bg-blue-50 border-blue-400 text-blue-900'
                      : 'bg-teal-50 border-teal-400 text-teal-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                )}
                title={`Selecionar ${acc.code} - ${acc.name}`}
              >
                {acc.origin === 'BNC' ? <Landmark size={12} /> : <Wallet size={12} />}
                <span className="font-mono">{acc.code}</span>
                <span className="text-slate-400">·</span>
                <span className="hidden sm:inline">{acc.origin === 'CAX' ? 'Caixa' : 'Banco'}</span>
                <span className="text-slate-400 hidden sm:inline">·</span>
                <span className={cn(bal >= 0 ? 'text-slate-900' : 'text-rose-600')}>
                  {formatCurrency(bal)}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className={cn('px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0', SYS_BTN.doc)}
          >
            <RefreshCw size={13} className={cn(isLoading && 'animate-spin')} />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      {/* TRANSFERÊNCIA INTERNA ENTRE CONTAS */}
      {modeTab === 'TRANSFER' ? (
        <form noValidate onSubmit={handleSaveTransfer} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider flex items-center gap-2">
              <ArrowLeftRight size={14} />
              <span>
                Transferência Entre Caixa e Bancos
                {editingTransferSource ? ' — Editando / Pareando Lançamento' : ''}
              </span>
            </span>
            <button
              type="button"
              data-skip-code-blur="true"
              onClick={openHistorySearchModal}
              className="px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer bg-white/15 hover:bg-white/25 text-white border border-white/25 transition-colors"
              title="Abrir módulo de Busca / Histórico de Lançamentos"
            >
              <History size={11} />
              <span>Histórico ({unitTransactionCount})</span>
            </button>
          </div>
          <div className="p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
            <div className="sm:col-span-4">
              <label className="block text-xs font-bold text-slate-700 mb-1">Conta de Origem (Saída) *</label>
              <select
                ref={transferFromRef}
                aria-invalid={invalidField === 'transferFrom'}
                value={transferFromId}
                onKeyDown={e => handleTransferFieldEnter(e, transferToRef.current)}
                onChange={e => {
                  setTransferFromId(e.target.value);
                  if (invalidField === 'transferFrom') setInvalidField(null);
                }}
                className={cn(
                  'w-full h-9 px-2.5 border rounded-lg bg-white font-semibold text-xs',
                  invalidField === 'transferFrom'
                    ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30'
                    : 'border-slate-300'
                )}
              >
                <option value="">Selecione a conta de origem...</option>
                {scopedAccounts.map(a => {
                  const unitName = units.find(u => u.id === getItemUnitId(a))?.name || getItemUnitId(a);
                  return (
                    <option key={a.id} value={a.id}>
                      [{a.origin}] {a.code} - {a.name} · {unitName} ({formatCurrency(computeAccountBalance(a, transactions))})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-bold text-slate-700 mb-1">Conta de Destino (Entrada) *</label>
              <select
                ref={transferToRef}
                aria-invalid={invalidField === 'transferTo'}
                value={transferToId}
                onKeyDown={e => handleTransferFieldEnter(e, transferCodeRef.current)}
                onChange={e => {
                  setTransferToId(e.target.value);
                  if (invalidField === 'transferTo') setInvalidField(null);
                }}
                className={cn(
                  'w-full h-9 px-2.5 border rounded-lg bg-white font-semibold text-xs',
                  invalidField === 'transferTo'
                    ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30'
                    : 'border-slate-300'
                )}
              >
                <option value="">Selecione a conta de destino...</option>
                {allTransferAccounts
                  .filter(a => a.id !== transferFromId)
                  .map(a => {
                    const unitName = units.find(u => u.id === getItemUnitId(a))?.name || getItemUnitId(a);
                    return (
                      <option key={a.id} value={a.id}>
                        [{a.origin}] {a.code} - {a.name} · {unitName} ({formatCurrency(computeAccountBalance(a, transactions))})
                      </option>
                    );
                  })}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-bold text-slate-700 mb-1">Natureza Contábil da Transferência *</label>
              <select
                ref={transferCodeRef}
                aria-invalid={invalidField === 'transferCode'}
                value={transferCode === '' ? '' : String(transferCode)}
                onKeyDown={e => handleTransferFieldEnter(e, transferDateRef.current)}
                onChange={e => {
                  setTransferCode(e.target.value ? Number(e.target.value) : '');
                  if (invalidField === 'transferCode') setInvalidField(null);
                }}
                className={cn(
                  'w-full h-9 px-2.5 border rounded-lg bg-white font-semibold text-xs',
                  invalidField === 'transferCode'
                    ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30'
                    : 'border-slate-300'
                )}
              >
                <option value=""></option>
                <option value={808}>808 - Transferência entre Caixa e Banco / Unidades</option>
                <option value={809}>809 - Transferência entre Bancos / Unidades</option>
                <option value={836}>836 - Transitória para PIX / Compensação</option>
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-bold text-slate-700 mb-1">Data *</label>
              <input
                ref={transferDateRef}
                aria-invalid={invalidField === 'transferDate'}
                type="date"
                value={transferDate}
                onKeyDown={e => handleTransferFieldEnter(e, transferAmountRef.current)}
                onChange={e => {
                  setTransferDate(e.target.value);
                  if (invalidField === 'transferDate') setInvalidField(null);
                }}
                className={cn(
                  'w-full h-9 px-2.5 border rounded-lg text-xs',
                  invalidField === 'transferDate'
                    ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30'
                    : 'border-slate-300'
                )}
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-bold text-slate-700 mb-1">Valor da Transferência (R$) *</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                  R$
                </span>
                <input
                  ref={transferAmountRef}
                  aria-invalid={invalidField === 'transferAmount'}
                  type="text"
                  inputMode="decimal"
                  value={transferAmount}
                  onFocus={e => e.currentTarget.select()}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      const parsed = parseBrazilianCurrency(transferAmount);
                      setTransferAmount(parsed > 0 ? formatBrazilianMoneyInput(parsed) : '');
                      transferDocTypeRef.current?.focus();
                    }
                  }}
                  onChange={e => {
                    setTransferAmount(prev => formatBrazilianInputLive(e.target.value, prev));
                    if (invalidField === 'transferAmount') setInvalidField(null);
                  }}
                  onBlur={() => {
                    const parsed = parseBrazilianCurrency(transferAmount);
                    setTransferAmount(parsed > 0 ? formatBrazilianMoneyInput(parsed) : '');
                  }}
                  className={cn(
                    'w-full h-9 pl-9 pr-3 border rounded-lg font-mono font-bold text-right text-xs tabular-nums focus:outline-none focus:ring-2',
                    invalidField === 'transferAmount'
                      ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30'
                      : 'border-slate-300 focus:ring-blue-500/25'
                  )}
                />
              </div>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-bold text-slate-700 mb-1">Tipo de Transação</label>
              <select
                ref={transferDocTypeRef}
                value={transferDocType}
                onKeyDown={e => handleTransferFieldEnter(e, transferDocRef.current)}
                onChange={e => setTransferDocType(e.target.value)}
                className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white font-semibold text-xs"
              >
                <option value=""></option>
                {TRANSFER_TYPES.map(t => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-bold text-slate-700 mb-1">Nº Documento / Comprovante</label>
              <input
                ref={transferDocRef}
                type="text"
                value={transferDoc}
                onKeyDown={e => handleTransferFieldEnter(e, transferNotesRef.current)}
                onChange={e => setTransferDoc(e.target.value)}
                className="w-full h-9 px-3 border border-slate-300 rounded-lg font-mono text-xs"
              />
            </div>

            <div className="sm:col-span-12">
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-xs font-bold text-slate-700 leading-4">
                  Observação / Histórico Complementar
                </label>
                <span
                  className={cn(
                    'text-[11px] font-medium tabular-nums leading-4',
                    transferNotes.length >= MAX_COMPLEMENTARY_HISTORY_LENGTH
                      ? 'text-rose-600 font-bold'
                      : transferNotes.length >= MAX_COMPLEMENTARY_HISTORY_LENGTH - 20
                        ? 'text-amber-600 font-bold'
                        : 'text-slate-400'
                  )}
                >
                  {transferNotes.length}/{MAX_COMPLEMENTARY_HISTORY_LENGTH}
                </span>
              </div>
              <input
                ref={transferNotesRef}
                type="text"
                maxLength={MAX_COMPLEMENTARY_HISTORY_LENGTH}
                value={transferNotes}
                onKeyDown={e => handleTransferFieldEnter(e, transferSubmitBtnRef.current)}
                onChange={e => setTransferNotes(e.target.value.slice(0, MAX_COMPLEMENTARY_HISTORY_LENGTH))}
                placeholder="Ex.: Depósito de caixa na conta corrente, comprovante nº..."
                className="w-full h-9 px-3 border border-slate-300 rounded-lg text-xs"
              />
            </div>
          </div>

          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingTransferSource(null);
                setModeTab('LANCAMENTO');
                requestAnimationFrame(() => accountCodeRef.current?.focus());
              }}
              className={cn('px-3.5 py-2 text-xs font-bold', SYS_BTN.cancel)}
            >
              <ChevronLeft size={14} />
              <span>Voltar p/ Movimentação</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingTransferSource(null);
                  setTransferFromId('');
                  setTransferToId('');
                  setTransferCode('');
                  setTransferAmount('');
                  setTransferDocType('');
                  setTransferDoc('');
                  setTransferNotes('');
                  setInvalidField(null);
                  requestAnimationFrame(() => transferFromRef.current?.focus());
                }}
                className={cn('px-3.5 py-2 text-xs font-bold', SYS_BTN.doc)}
              >
                <RotateCcw size={13} />
                <span>Limpar</span>
              </button>
              <button
                ref={transferSubmitBtnRef}
                type="submit"
                disabled={isSaving}
                className={cn('px-4 py-2 text-xs font-bold', SYS_BTN.save)}
              >
                <ArrowLeftRight size={14} />
                <span>
                  {isSaving
                    ? 'Registrando...'
                    : editingTransferSource
                      ? 'Salvar e Parear Transferência'
                      : 'Executar Transferência Pareada'}
                </span>
              </button>
            </div>
          </div>
        </form>
      ) : (
        /* FICHA UNIFICADA E DINÂMICA DE MOVIMENTAÇÃO CAIXA / BANCO */
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div
            className={cn(
              'px-4 py-2.5 text-white flex items-center justify-between transition-colors',
              isBankOrigin ? 'bg-slate-900' : 'bg-teal-700'
            )}
          >
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
              {isBankOrigin ? <Landmark size={14} /> : <Wallet size={14} />}
              <span>
                {activeAccount
                  ? activeAccount.origin === 'BNC'
                    ? `Movimentação Bancária (BNC · Cód. ${activeAccount.code})`
                    : `Movimentação de Caixa (CAX · Cód. ${activeAccount.code})`
                  : 'Movimentação Caixa / Banco (Digite o código)'}
                {isEditingExisting ? ` — Editando Nº ${launchNumber}` : ' — Novo Lançamento'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setInnerTab('geral')}
                className={cn(
                  'px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer',
                  innerTab === 'geral'
                    ? 'bg-white text-slate-900'
                    : 'text-white/80 hover:bg-white/15'
                )}
              >
                Geral
              </button>
              <button
                type="button"
                onClick={() => setInnerTab('anexos')}
                className={cn(
                  'px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer',
                  innerTab === 'anexos'
                    ? 'bg-white text-slate-900'
                    : 'text-white/80 hover:bg-white/15'
                )}
              >
                <Paperclip size={11} />
                <span>Anexos ({attachments.length})</span>
              </button>
              <button
                type="button"
                data-skip-code-blur="true"
                onClick={openHistorySearchModal}
                className="px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer bg-white/15 hover:bg-white/25 text-white border border-white/25 transition-colors"
                title="Abrir módulo de Busca / Histórico de Lançamentos"
              >
                <History size={11} />
                <span>Histórico ({unitTransactionCount})</span>
              </button>
            </div>
          </div>

          {innerTab === 'geral' ? (
            <div className="p-4 space-y-4 text-xs">
              {/* Bloco 1: Identificação Dinâmica de Caixa / Banco e Saldo automático na Data */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-2 relative">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Cód. Caixa / Banco *
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={accountCodeRef}
                      aria-invalid={invalidField === 'account' || (Boolean(accountCodeInput.trim()) && !activeAccount)}
                      type="text"
                      inputMode="numeric"
                      value={accountCodeInput}
                      onBlur={e => {
                        setTimeout(() => setShowAccountDropdown(false), 180);
                        const rel = e.relatedTarget as HTMLElement | null;
                        if (rel?.closest('[data-skip-code-blur="true"]')) return;
                        if (!centerCodeAlert) {
                          validateAccountCodeOnExit();
                        }
                      }}
                      onChange={e => {
                        const val = e.target.value;
                        setAccountCodeInput(val);
                        const res = resolveFinancialAccountByCode(
                          val,
                          scopedAccounts,
                          financialAccounts,
                          manualUnitOverride || selectedUnitId
                        );
                        setShowAccountDropdown(!res.account && Boolean(val.trim()) && res.suggestions.length > 0);
                        if (invalidField === 'account') setInvalidField(null);
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Tab') {
                          if (!validateAccountCodeOnExit()) {
                            e.preventDefault();
                          }
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          if (accountResolution.account) {
                            setShowAccountDropdown(false);
                            dateInputRef.current?.focus();
                          } else if (accountResolution.suggestions.length > 0) {
                            selectAccountImmediately(accountResolution.suggestions[0], true);
                          } else {
                            validateAccountCodeOnExit();
                          }
                        } else if (e.key === 'Escape') {
                          setShowAccountDropdown(false);
                        }
                      }}
                      className={cn(
                        'w-full h-9 px-2.5 border rounded-lg bg-white font-mono font-bold text-slate-900 text-xs focus:outline-none focus:ring-2',
                        invalidField === 'account'
                          ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30 focus:ring-rose-500/40'
                          : activeAccount
                          ? 'border-emerald-500 focus:ring-emerald-500/25'
                          : accountCodeInput.trim()
                          ? 'border-rose-500 focus:ring-rose-500/25'
                          : 'border-slate-300 focus:ring-blue-500/25'
                      )}
                    />
                    <button
                      type="button"
                      data-skip-code-blur="true"
                      onClick={() => setShowAccountDropdown(prev => !prev)}
                      className="h-9 w-9 flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 cursor-pointer shrink-0 transition-colors"
                      title="Ver contas Caixa e Banco disponíveis"
                    >
                      <Search size={14} />
                    </button>
                  </div>

                  {showAccountDropdown && accountResolution.suggestions.length > 0 && (
                    <div className="absolute left-0 top-full mt-1 w-72 bg-white border border-slate-200 rounded-xl shadow-lg z-30 overflow-hidden divide-y divide-slate-100">
                      {accountResolution.suggestions.map(acc => {
                        const bal = computeAccountBalance(acc, transactions, {
                          upToDateInclusive: validDateForBalance
                        });
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            onMouseDown={ev => {
                              ev.preventDefault();
                              selectAccountImmediately(acc, true);
                            }}
                            className="w-full text-left px-3 py-2 hover:bg-blue-50 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">
                                <span className="font-mono text-teal-700 mr-1.5">{acc.code}</span>
                                <span>{acc.name}</span>
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {acc.origin === 'CAX' ? 'CAX - Caixa' : 'BNC - Banco'}
                              </div>
                            </div>
                            <span className="font-mono font-bold tabular-nums text-slate-800 shrink-0">
                              {formatCurrency(bal)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <span className="block text-xs font-bold text-slate-700 mb-1">
                    Origem
                  </span>
                  <div
                    className={cn(
                      'h-9 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap',
                      activeAccount
                        ? activeAccount.origin === 'BNC'
                          ? 'bg-blue-50 border-blue-200 text-blue-900'
                          : 'bg-teal-50 border-teal-200 text-teal-900'
                        : 'bg-slate-100 border-slate-300 text-slate-500'
                    )}
                  >
                    {activeAccount ? (
                      <>
                        {activeAccount.origin === 'BNC' ? <Landmark size={13} /> : <Wallet size={13} />}
                        <span>{activeAccount.origin === 'CAX' ? 'CAX - Caixa' : 'BNC - Banco'}</span>
                      </>
                    ) : (
                      <span>—</span>
                    )}
                  </div>
                </div>

                <div className="sm:col-span-5">
                  <span className="block text-xs font-bold text-slate-700 mb-1">
                    Conta Identificada
                  </span>
                  <div className="h-9 px-3 bg-slate-100/80 border border-slate-300 rounded-lg font-bold text-xs text-slate-900 flex items-center justify-between gap-2">
                    {activeAccount ? (
                      <>
                        <span className="truncate">{activeAccount.name}</span>
                        {activeAccount.bank_name && activeAccount.origin === 'BNC' && (
                          <span className="text-[11px] font-medium text-slate-500 truncate shrink-0">
                            · {activeAccount.bank_name}
                          </span>
                        )}
                      </>
                    ) : accountResolution.otherUnitMatch ? (
                      <span className="text-[11px] font-semibold text-amber-700 truncate">
                        Cód. {accountResolution.otherUnitMatch.code} pertence a outro polo (
                        {units.find(u => u.id === accountResolution.otherUnitMatch?.unit_id)?.name ||
                          accountResolution.otherUnitMatch.unit_id}
                        ).
                      </span>
                    ) : (
                      <span className="text-slate-400 font-normal truncate">
                        {accountCodeInput.trim() ? 'Código não encontrado neste polo' : '—'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <span className="block text-xs font-bold text-slate-700 mb-1">
                    {validDateForBalance ? `Saldo em ${formatDateForDisplay(validDateForBalance)}` : 'Saldo Atual'}
                  </span>
                  <div
                    className={cn(
                      'h-9 px-3 bg-white border border-slate-300 rounded-lg font-mono font-black text-xs tabular-nums text-right flex items-center justify-end',
                      (calculatedBalance ?? 0) >= 0 ? 'text-slate-900' : 'text-rose-600'
                    )}
                  >
                    {calculatedBalance !== null ? formatCurrency(calculatedBalance) : 'R$ 0,00'}
                  </div>
                  {projectedBalance !== null && (
                    <div className="text-[11px] text-slate-500 text-right mt-1 tabular-nums">
                      Após lançamento:{' '}
                      <span
                        className={cn(
                          'font-bold',
                          projectedBalance >= 0 ? 'text-slate-800' : 'text-rose-600'
                        )}
                      >
                        {formatCurrency(projectedBalance)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Bloco 2: Data -> Entrada/Saída -> Centro de Custo Automático */}
              <div className="border border-slate-200 rounded-xl p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <span className="text-[11px] font-black uppercase tracking-wider text-teal-800">
                    Lançamento
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Atalhos: Enter avança · E / S alterna Entrada/Saída · Ctrl+Enter salva
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                  {/* 1. Data do Lançamento */}
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-slate-700 mb-1">1. Data do Lançamento *</label>
                    <input
                      ref={dateInputRef}
                      aria-invalid={invalidField === 'date'}
                      type="date"
                      value={transactionDate}
                      onChange={e => {
                        setTransactionDate(e.target.value);
                        if (invalidField === 'date') setInvalidField(null);
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          directionGroupRef.current?.focus();
                        }
                      }}
                      className={cn(
                        'w-full h-9 px-2.5 border rounded-lg font-semibold text-xs bg-white focus:outline-none focus:ring-2',
                        invalidField === 'date'
                          ? 'border-rose-500 ring-2 ring-rose-500/30 bg-rose-50/30 focus:ring-rose-500/40'
                          : 'border-slate-300 focus:ring-blue-500/25'
                      )}
                    />
                  </div>

                  {/* 2. Tipo: Entrada / Saída */}
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-bold text-slate-700 mb-1">2. Tipo (Entrada / Saída) *</label>
                    <div
                      ref={directionGroupRef}
                      tabIndex={0}
                      role="radiogroup"
                      aria-label="Tipo do lançamento"
                      onKeyDown={e => {
                        const k = e.key.toLowerCase();
                        if (k === 'e' || k === '+' || e.key === 'ArrowLeft') {
                          e.preventDefault();
                          handleDirectionChange('entrada');
                        } else if (k === 's' || k === '-' || e.key === 'ArrowRight') {
                          e.preventDefault();
                          handleDirectionChange('saida');
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          docTypeSelectRef.current?.focus();
                        }
                      }}
                      className="h-9 grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    >
                      <button
                        type="button"
                        data-skip-code-blur="true"
                        role="radio"
                        aria-checked={direction === 'entrada'}
                        onClick={() => handleDirectionChange('entrada')}
                        className={cn(
                          'h-full px-2 rounded-md text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
                          direction === 'entrada'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 hover:bg-white'
                        )}
                      >
                        <ArrowDownCircle size={13} />
                        <span>Entrada (+)</span>
                      </button>
                      <button
                        type="button"
                        data-skip-code-blur="true"
                        role="radio"
                        aria-checked={direction === 'saida'}
                        onClick={() => handleDirectionChange('saida')}
                        className={cn(
                          'h-full px-2 rounded-md text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
                          direction === 'saida'
                            ? 'bg-rose-600 text-white'
                            : 'text-slate-600 hover:bg-white'
                        )}
                      >
                        <ArrowUpCircle size={13} />
                        <span>Saída (-)</span>
                      </button>
                    </div>
                  </div>

                  {/* 3. Centro de Custo Automático conforme Filial selecionada */}
                  <div className="sm:col-span-5">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      3. Centro de Custo (Automático)
                    </label>
                    {selectedUnitId && selectedUnitId !== 'all' ? (
                      <div className="h-9 px-3 border border-slate-300 rounded-lg bg-slate-100/80 font-bold text-xs text-slate-800 flex items-center justify-between gap-2">
                        <span className="truncate">{autoCostCenterLabel}</span>
                        <span className="text-[11px] font-medium text-slate-500 shrink-0">
                          Filial ativa
                        </span>
                      </div>
                    ) : (
                      <select
                        value={autoCostCenterUnitId}
                        onChange={e => setManualUnitOverride(e.target.value)}
                        className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-slate-50 font-bold text-xs text-slate-800"
                        title="Definido automaticamente pelo código da conta digitada"
                      >
                        {units.map(u => (
                          <option key={u.id} value={u.id}>
                            {u.name} (Auto)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </div>

              {/* Bloco 3: Partidas Contábeis (Editor unificado de partida + Grade Multipartidas) */}
              <div className="border border-slate-200 rounded-xl p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-teal-800">
                      Partidas Contábeis
                    </span>
                    {isMultipartida && (
                      <span className="text-[11px] font-semibold text-slate-500">
                        · {editingPartIndex !== null ? `Editando partida #${editingPartIndex + 1}` : 'Rateio em múltiplas contas'}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {isMultipartida
                      ? 'Preencha cada partida e clique em Adicionar Partida · O total é calculado automaticamente'
                      : 'Informe documento, valor, conta contábil e histórico'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                  {/* Linha 1: Tipo de Documento + Documento Nº (iguais à esquerda) + espaço + Valor (à direita) */}
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Tipo de Documento</label>
                    <select
                      ref={docTypeSelectRef}
                      value={docType}
                      onChange={e => setDocType(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          docNumberInputRef.current?.focus();
                        }
                      }}
                      className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white text-xs"
                    >
                      <option value=""></option>
                      {DOC_TYPES.map(d => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Documento Nº</label>
                    <input
                      ref={docNumberInputRef}
                      type="text"
                      value={documentNumber}
                      onChange={e => setDocumentNumber(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          amountInputRef.current?.focus();
                        }
                      }}
                      className="w-full h-9 px-3 border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>

                  <div className="sm:col-span-3 sm:col-start-10">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {isMultipartida ? 'Valor da Partida (R$) *' : 'Valor (R$) *'}
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                        R$
                      </span>
                      <input
                        ref={amountInputRef}
                        aria-invalid={invalidField === 'amount'}
                        type="text"
                        inputMode="decimal"
                        value={amountText}
                        onFocus={e => e.currentTarget.select()}
                        onChange={e => {
                          setAmountText(prev => formatBrazilianInputLive(e.target.value, prev));
                          if (invalidField === 'amount') setInvalidField(null);
                        }}
                        onBlur={() => {
                          const parsed = parseBrazilianCurrency(amountText);
                          setAmountText(parsed > 0 ? formatBrazilianMoneyInput(parsed) : '');
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const parsed = parseBrazilianCurrency(amountText);
                            setAmountText(parsed > 0 ? formatBrazilianMoneyInput(parsed) : '');
                            chartCodeInputRef.current?.focus();
                          }
                        }}
                        className={cn(
                          'w-full h-9 pl-9 pr-3 border rounded-lg font-mono font-black text-right text-slate-900 text-xs tabular-nums focus:outline-none focus:ring-2',
                          invalidField === 'amount'
                            ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30 focus:ring-rose-500/40'
                            : parsedTotalAmount > 0
                            ? 'border-emerald-500 focus:ring-emerald-500/25'
                            : 'border-slate-300 focus:ring-blue-500/25'
                        )}
                      />
                    </div>
                  </div>

                  {/* Linha 2: Conta (Código Reduzido + Descrição da Conta Contábil) */}
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Conta (Cód. Reduzido) *</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        ref={chartCodeInputRef}
                        aria-invalid={
                          invalidField === 'chartAccount' ||
                          (Boolean(chartCodeInput.trim()) && !chartAccountId)
                        }
                        type="number"
                        value={chartCodeInput}
                        onChange={e => handleChartCodeChange(e.target.value)}
                        onBlur={e => {
                          const rel = e.relatedTarget as HTMLElement | null;
                          if (rel?.closest('[data-skip-code-blur="true"]')) return;
                          if (!centerCodeAlert) {
                            validateChartCodeOnExit();
                          }
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Tab') {
                            if (!validateChartCodeOnExit()) {
                              e.preventDefault();
                            }
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            if (validateChartCodeOnExit()) {
                              if (isTransferMode && counterpartSelectRef.current) {
                                counterpartSelectRef.current.focus();
                              } else {
                                historyCodeInputRef.current?.focus();
                              }
                            }
                          }
                        }}
                        className={cn(
                          'w-full h-9 px-2.5 border rounded-lg font-mono font-bold text-xs focus:outline-none focus:ring-2',
                          invalidField === 'chartAccount'
                            ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30 focus:ring-rose-500/40'
                            : chartAccountId
                            ? 'border-emerald-500 bg-white focus:ring-emerald-500/25'
                            : 'border-slate-300 bg-white focus:ring-blue-500/25'
                        )}
                      />
                      <button
                        type="button"
                        data-skip-code-blur="true"
                        onClick={() => {
                          setChartLookupForSearch(false);
                          setChartLookupPartIdx(null);
                          setChartLookupSearch('');
                          setShowChartLookup(true);
                        }}
                        className="h-9 w-9 flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 cursor-pointer shrink-0 transition-colors"
                        title="Pesquisar no Plano de Contas"
                      >
                        <Search size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="sm:col-span-9 relative">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Descrição da Conta Contábil *
                    </label>
                    <input
                      type="text"
                      aria-invalid={invalidField === 'chartAccount'}
                      value={chartAccountName}
                      onFocus={() => setShowInlineChartDropdown(true)}
                      onBlur={() => setTimeout(() => setShowInlineChartDropdown(false), 180)}
                      onChange={e => {
                        setChartAccountName(e.target.value);
                        setChartAccountId(null);
                        setShowInlineChartDropdown(true);
                        if (invalidField === 'chartAccount') setInvalidField(null);
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && inlineChartSuggestions.length > 0) {
                          e.preventDefault();
                          applyChartAccountToTarget(inlineChartSuggestions[0]);
                          if (isTransferMode && counterpartSelectRef.current) {
                            counterpartSelectRef.current.focus();
                          } else {
                            historyCodeInputRef.current?.focus();
                          }
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          if (isTransferMode && counterpartSelectRef.current) {
                            counterpartSelectRef.current.focus();
                          } else {
                            historyCodeInputRef.current?.focus();
                          }
                        }
                      }}
                      className={cn(
                        'w-full h-9 px-3 border rounded-lg font-semibold text-xs focus:outline-none focus:ring-2',
                        invalidField === 'chartAccount'
                          ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30 focus:ring-rose-500/40'
                          : 'border-slate-300 bg-slate-50 focus:ring-blue-500/25'
                      )}
                    />

                    {showInlineChartDropdown && inlineChartSuggestions.length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-30 max-h-56 overflow-y-auto divide-y divide-slate-100">
                        {inlineChartSuggestions.map(acc => (
                          <button
                            key={acc.id}
                            type="button"
                            onMouseDown={ev => {
                              ev.preventDefault();
                              applyChartAccountToTarget(acc);
                              historyCodeInputRef.current?.focus();
                            }}
                            className="w-full text-left px-3 py-2 hover:bg-blue-50 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono font-bold text-slate-900 w-10 shrink-0">
                                {acc.reduced_code ?? '—'}
                              </span>
                              <span className="font-semibold text-slate-800 truncate">{acc.name}</span>
                            </div>
                            <span className="text-[10px] font-bold text-slate-500 uppercase shrink-0">
                              {acc.nature}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Contra-partida opcional somente em códigos de transferência */}
                  {isTransferMode && (
                    <div className="sm:col-span-12">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {direction === 'saida'
                          ? 'Banco / Caixa Contra-partida (Destino) *'
                          : 'Banco / Caixa Contra-partida (Origem) *'}
                      </label>
                      <select
                        ref={counterpartSelectRef}
                        aria-invalid={invalidField === 'counterpartAccount'}
                        value={counterpartAccountId}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            historyCodeInputRef.current?.focus();
                          }
                        }}
                        onChange={e => {
                          const nextId = e.target.value;
                          setCounterpartAccountId(nextId);
                          const foundAcc = financialAccounts.find(a => a.id === nextId);
                          setCounterpartBank(foundAcc ? `${foundAcc.code} - ${foundAcc.name}` : '');
                          if (invalidField === 'counterpartAccount') setInvalidField(null);
                        }}
                        className={cn(
                          'w-full h-9 px-2.5 border rounded-lg bg-white font-semibold text-xs focus:outline-none focus:ring-2',
                          invalidField === 'counterpartAccount'
                            ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30 focus:ring-rose-500/40'
                            : counterpartAccountId
                            ? 'border-emerald-500 focus:ring-emerald-500/25'
                            : 'border-amber-500 bg-amber-50/30 focus:ring-amber-500/30'
                        )}
                      >
                        <option value="">
                          {direction === 'saida'
                            ? 'Selecione a conta de destino...'
                            : 'Selecione a conta de origem...'}
                        </option>
                        {counterpartAccountOptions.map(acc => {
                          const unitName =
                            units.find(u => u.id === getItemUnitId(acc))?.name || getItemUnitId(acc);
                          return (
                            <option key={acc.id} value={acc.id}>
                              [{acc.origin}] {acc.code} - {acc.name} ({unitName})
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}

                  {/* Linha 3: Histórico Padrão */}
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Histórico Padrão</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        ref={historyCodeInputRef}
                        aria-invalid={
                          invalidField === 'historyCode' ||
                          (Boolean(historyCodeInput.trim()) && !historyTemplate.trim())
                        }
                        type="text"
                        inputMode="numeric"
                        value={historyCodeInput}
                        onChange={e => handleHistoryCodeChange(e.target.value)}
                        onBlur={e => {
                          const rel = e.relatedTarget as HTMLElement | null;
                          if (rel?.closest('[data-skip-code-blur="true"]')) return;
                          if (!centerCodeAlert) {
                            validateHistoryCodeOnExit();
                          }
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Tab') {
                            if (!validateHistoryCodeOnExit()) {
                              e.preventDefault();
                            }
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            if (validateHistoryCodeOnExit()) {
                              complementaryInputRef.current?.focus();
                            }
                          }
                        }}
                        className={cn(
                          'w-full h-9 px-2.5 border rounded-lg font-mono font-bold text-xs focus:outline-none focus:ring-2',
                          invalidField === 'historyCode' || (Boolean(historyCodeInput.trim()) && !historyTemplate.trim())
                            ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30 focus:ring-rose-500/40'
                            : historyCodeInput.trim() && historyTemplate.trim()
                            ? 'border-emerald-500 bg-white focus:ring-emerald-500/25'
                            : 'border-slate-300 bg-white focus:ring-blue-500/25'
                        )}
                      />
                      <button
                        type="button"
                        data-skip-code-blur="true"
                        onClick={() => {
                          setHistoryLookupSearch('');
                          setShowHistoryLookup(true);
                        }}
                        className="h-9 w-9 flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 cursor-pointer shrink-0 transition-colors"
                        title="Pesquisar Histórico Padrão"
                      >
                        <Search size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="sm:col-span-9 relative">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Descrição do Histórico Padrão
                    </label>
                    <input
                      type="text"
                      maxLength={MAX_HISTORY_TEMPLATE_LENGTH}
                      value={historyTemplate}
                      onFocus={() => setShowInlineHistoryDropdown(true)}
                      onBlur={() => setTimeout(() => setShowInlineHistoryDropdown(false), 180)}
                      onChange={e => {
                        setHistoryTemplate(e.target.value.slice(0, MAX_HISTORY_TEMPLATE_LENGTH));
                        setHistoryCodeInput('');
                        setStandardEntryId('');
                        setShowInlineHistoryDropdown(true);
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && inlineHistorySuggestions.length > 0) {
                          e.preventDefault();
                          applyHistoryOption(inlineHistorySuggestions[0]);
                          complementaryInputRef.current?.focus();
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          complementaryInputRef.current?.focus();
                        }
                      }}
                      className="w-full h-9 px-3 border border-slate-300 rounded-lg bg-slate-50 font-semibold uppercase text-xs"
                    />

                    {showInlineHistoryDropdown && inlineHistorySuggestions.length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-30 max-h-56 overflow-y-auto divide-y divide-slate-100">
                        {inlineHistorySuggestions.map(opt => (
                          <button
                            key={`hist-inline-${opt.code}`}
                            type="button"
                            onMouseDown={ev => {
                              ev.preventDefault();
                              applyHistoryOption(opt);
                              complementaryInputRef.current?.focus();
                            }}
                            className="w-full text-left px-3 py-2 hover:bg-blue-50 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono font-bold text-slate-900 w-10 shrink-0">
                                {opt.code}
                              </span>
                              <span className="font-semibold text-slate-800 truncate">{opt.description}</span>
                            </div>
                            <span className="text-[10px] font-bold text-slate-500 uppercase shrink-0">
                              {opt.sourceLabel}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Linha 4: Histórico Complementar alinhado à esquerda + Opção Multipartidas & Total/Ações à direita */}
                  <div className="sm:col-span-8 flex flex-col">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="text-xs font-bold text-slate-700 leading-4">
                        Histórico Complementar / Detalhes
                      </label>
                      <span
                        className={cn(
                          'text-[11px] font-medium tabular-nums leading-4',
                          complementaryHistory.length >= MAX_COMPLEMENTARY_HISTORY_LENGTH
                            ? 'text-rose-600 font-bold'
                            : complementaryHistory.length >= MAX_COMPLEMENTARY_HISTORY_LENGTH - 20
                              ? 'text-amber-600 font-bold'
                              : 'text-slate-400'
                        )}
                      >
                        {complementaryHistory.length}/{MAX_COMPLEMENTARY_HISTORY_LENGTH}
                      </span>
                    </div>
                    <textarea
                      ref={complementaryInputRef}
                      rows={3}
                      maxLength={MAX_COMPLEMENTARY_HISTORY_LENGTH}
                      value={complementaryHistory}
                      onChange={e =>
                        setComplementaryHistory(e.target.value.slice(0, MAX_COMPLEMENTARY_HISTORY_LENGTH))
                      }
                      placeholder="Informe detalhes objetivos do movimento (fornecedor/pagador, referência, parcela...)"
                      className="w-full h-[84px] px-3 py-2 border border-slate-300 rounded-lg text-xs resize-none"
                    />
                  </div>

                  <div className="sm:col-span-4 flex flex-col">
                    <span className="hidden sm:block text-xs font-bold text-transparent mb-1 select-none" aria-hidden="true">
                      Opções
                    </span>
                    <div className="h-[84px] flex flex-col justify-between gap-2">
                      <label className="h-9 px-3 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 flex items-center gap-2 font-bold text-slate-800 cursor-pointer select-none transition-colors">
                        <input
                          type="checkbox"
                          checked={isMultipartida}
                          onChange={e => {
                            const checked = e.target.checked;
                            setIsMultipartida(checked);
                            setEditingPartIndex(null);
                            if (invalidField === 'parts') setInvalidField(null);
                            if (!checked && parts.length === 1 && !chartAccountId && parsedTotalAmount <= 0) {
                              const single = parts[0];
                              setDocType(single.doc_type || '');
                              setDocumentNumber(single.document_number || '');
                              setAmountText(formatBrazilianMoneyInput(Number(single.amount || 0)));
                              setChartCodeInput(
                                single.chart_reduced_code !== null && single.chart_reduced_code !== undefined
                                  ? String(single.chart_reduced_code)
                                  : ''
                              );
                              setChartAccountId(single.chart_account_id || null);
                              setChartAccountName(single.chart_account_name || '');
                              setCounterpartBank(single.counterpart_bank || '');
                              setStandardEntryId(single.standard_entry_id || '');
                              setHistoryCodeInput(single.history_code || '');
                              setHistoryTemplate(single.history_template || '');
                              setComplementaryHistory(single.complementary_history || '');
                              setParts([]);
                            }
                          }}
                        />
                        <span>Lançamento multipartidas</span>
                      </label>

                      {isMultipartida ? (
                        editingPartIndex !== null ? (
                          <div className="grid grid-cols-3 gap-1.5 h-10">
                            <button
                              type="button"
                              data-skip-code-blur="true"
                              onClick={handleCancelEditPart}
                              className="h-10 px-2 rounded-lg font-bold text-xs bg-amber-500 hover:bg-amber-600 text-white border border-amber-600 cursor-pointer whitespace-nowrap"
                            >
                              Cancelar
                            </button>
                            <button
                              ref={updatePartBtnRef}
                              type="button"
                              data-skip-code-blur="true"
                              onClick={handleUpdatePartFromEditor}
                              className="h-10 px-2 rounded-lg font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-700 cursor-pointer whitespace-nowrap"
                            >
                              Atualizar
                            </button>
                            <button
                              type="button"
                              data-skip-code-blur="true"
                              onClick={() => handleRemovePart(editingPartIndex)}
                              className={cn('h-10 px-2 text-xs font-bold', SYS_BTN.deleteConfirm)}
                            >
                              Remover
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 h-10">
                            <button
                              ref={addPartBtnRef}
                              type="button"
                              data-skip-code-blur="true"
                              onClick={handleAddPartFromEditor}
                              className={cn(
                                'flex-1 h-10 px-3 text-xs font-bold',
                                SYS_BTN.new,
                                invalidField === 'parts' && 'ring-2 ring-rose-500 border-rose-500'
                              )}
                            >
                              <Plus size={14} />
                              <span>Adicionar Partida</span>
                            </button>
                            {hasPendingPartEditorDraft && (
                              <button
                                type="button"
                                data-skip-code-blur="true"
                                onClick={clearPartEditorFields}
                                className={cn('h-10 px-3 text-xs font-bold', SYS_BTN.cancel)}
                                title="Limpar campos da partida atual"
                              >
                                Limpar
                              </button>
                            )}
                          </div>
                        )
                      ) : (
                        <div className="h-10 px-3 bg-slate-100 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 tabular-nums flex items-center justify-between">
                          <span>Total do Lançamento:</span>
                          <span className="font-mono text-sm font-black text-slate-900">
                            {formatCurrency(effectiveTotalAmount)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Tabela Estruturada de Partidas (somente no modo Multipartidas) */}
                {isMultipartida && (
                  <div className="pt-2 space-y-2.5">
                    <div className="border border-slate-200 rounded-lg overflow-x-auto bg-white">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-slate-100 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-600 font-bold">
                          <tr>
                            <th className="py-2 px-3 w-40 whitespace-nowrap">Ações</th>
                            <th className="py-2 px-3 whitespace-nowrap">Tipo de documento</th>
                            <th className="py-2 px-3 whitespace-nowrap">Documento</th>
                            <th className="py-2 px-3 text-right whitespace-nowrap">Valor</th>
                            <th className="py-2 px-3 whitespace-nowrap">Conta</th>
                            <th className="py-2 px-3 whitespace-nowrap">Histórico Padrão</th>
                            <th className="py-2 px-3 whitespace-nowrap">Histórico Complementar</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {parts.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="py-6 px-4 text-center text-slate-400">
                                Nenhuma partida adicionada. Preencha os campos acima e clique em "Adicionar Partida".
                              </td>
                            </tr>
                          ) : (
                            parts.map((part, idx) => {
                              const docLabel =
                                DOC_TYPES.find(d => d.value === part.doc_type)?.label || part.doc_type || '—';
                              const isEditingThis = editingPartIndex === idx;
                              return (
                                <tr
                                  key={part.id}
                                  className={cn(
                                    'transition-colors',
                                    isEditingThis ? 'bg-amber-50/80' : 'hover:bg-slate-50/80'
                                  )}
                                >
                                  <td className="py-2 px-3 whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        data-skip-code-blur="true"
                                        onClick={() => handleStartEditPart(idx)}
                                        className={cn('px-2 py-1 text-[11px] font-bold', SYS_BTN.editSoft)}
                                        title="Alterar esta partida nos campos acima"
                                      >
                                        <Edit3 size={11} />
                                        <span>Alterar</span>
                                      </button>
                                      <button
                                        type="button"
                                        data-skip-code-blur="true"
                                        onClick={() => handleRemovePart(idx)}
                                        className={cn('px-2 py-1 text-[11px] font-bold', SYS_BTN.delete)}
                                        title="Remover esta partida"
                                      >
                                        <Trash2 size={11} />
                                        <span>Remover</span>
                                      </button>
                                    </div>
                                  </td>
                                  <td className="py-2 px-3 font-semibold text-slate-700 whitespace-nowrap">
                                    {docLabel}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                                    {part.document_number || '—'}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                    {formatCurrency(part.amount)}
                                  </td>
                                  <td className="py-2 px-3 font-semibold text-slate-900 min-w-[200px]">
                                    {part.chart_reduced_code !== null && part.chart_reduced_code !== undefined
                                      ? `${part.chart_reduced_code} - ${part.chart_account_name}`
                                      : part.chart_account_name || '—'}
                                  </td>
                                  <td className="py-2 px-3 text-slate-700 min-w-[220px]">
                                    {part.history_code
                                      ? `${part.history_code} - ${part.history_template || ''}`
                                      : part.history_template || '—'}
                                  </td>
                                  <td className="py-2 px-3 text-slate-600 max-w-sm truncate" title={part.complementary_history || ''}>
                                    {part.complementary_history || '—'}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-semibold text-slate-500 tabular-nums">
                        {parts.length} partida(s) incluída(s) no rateio
                      </div>
                      <div className="h-10 px-4 bg-slate-100 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 tabular-nums flex items-center gap-2">
                        <span>Total do Lançamento:</span>
                        <span className="font-mono text-sm font-black text-slate-900">
                          {formatCurrency(effectiveTotalAmount)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ABA ANEXOS */
            <div className="p-4 space-y-4 text-xs">
              <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center space-y-2">
                <Upload size={28} className="mx-auto text-slate-400" />
                <p className="font-bold text-slate-700">
                  Anexar Nota Fiscal, Cupom, Recibo ou Comprovante (Imagem / PDF até 1,5 MB)
                </p>
                <label className={cn('px-4 py-2 text-xs font-bold inline-flex', SYS_BTN.new)}>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <span>Selecionar Arquivo</span>
                </label>
              </div>

              {attachments.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {attachments.map(att => (
                    <div
                      key={att.id}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 truncate">{att.name}</p>
                        <p className="text-[10px] text-slate-500">
                          {att.size ? `${(att.size / 1024).toFixed(1)} KB` : 'Documento'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewAttachment(att)}
                          className={cn('p-1.5', SYS_BTN.doc)}
                          title="Visualizar anexo"
                        >
                          <Eye size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setAttachments(prev => prev.filter(a => a.id !== att.id))}
                          className={cn('p-1.5', SYS_BTN.delete)}
                          title="Remover anexo"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Barra Inferior de Ações */}
          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              data-skip-code-blur="true"
              disabled={isSaving}
              onClick={handleNewTransaction}
              title="Salva o lançamento válido atual e habilita para um novo lançamento"
              className={cn('px-4 py-2 text-xs font-bold', SYS_BTN.new)}
            >
              <Plus size={14} />
              <span>Novo</span>
            </button>

            {canDelete && (
              <button
                type="button"
                data-skip-code-blur="true"
                disabled={!selectedTxId || isSaving}
                onClick={() => handleDeleteSelected()}
                className={cn('px-4 py-2 text-xs font-bold', SYS_BTN.delete)}
              >
                <Trash2 size={14} />
                <span>Excluir</span>
              </button>
            )}

            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleSaveTransaction()}
              className={cn('px-5 py-2 text-xs font-bold', SYS_BTN.save)}
            >
              <Save size={14} />
              <span>{isSaving ? 'Salvando...' : isEditingExisting ? 'Salvar Alterações' : 'Salvar'}</span>
            </button>

            <button
              type="button"
              data-skip-code-blur="true"
              onClick={() => resetForm(false)}
              className={cn('px-4 py-2 text-xs font-bold', SYS_BTN.cancel)}
            >
              <RotateCcw size={14} />
              <span>Desfazer</span>
            </button>

            <button
              type="button"
              disabled={!amountText && !selectedTxId && !(isMultipartida && parts.length > 0)}
              onClick={handleDuplicateCurrent}
              className={cn('px-4 py-2 text-xs font-bold', SYS_BTN.doc)}
            >
              <Copy size={14} />
              <span>Copiar</span>
            </button>
          </div>
        </div>
      )}
      </div>

      {/* MÓDULO SEPARADO DE HISTÓRICO / BUSCA DE MOVIMENTAÇÃO (ARRASTÁVEL E CENTRALIZÁVEL) */}
      {showHistorySearchModal && (
        <div className="fixed inset-0 z-[200] bg-slate-900/30 flex items-center justify-center p-2 sm:p-4">
          <div
            ref={searchModalBoxRef}
            data-custom-modal-drag="true"
            className="bg-white rounded-xl border border-slate-300 w-full max-w-[94vw] xl:max-w-6xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Barra superior arrastável + botão Centralizar */}
            <div
              onMouseDown={handleSearchModalHeaderMouseDown}
              onDoubleClick={e => {
                if (!(e.target as HTMLElement).closest('button')) {
                  centerSearchModal();
                }
              }}
              className="px-4 py-2.5 bg-teal-700 text-white flex items-center justify-between shrink-0 cursor-move select-none"
              title="Arraste pela barra para mover ou dê duplo clique para centralizar"
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                <Search size={14} />
                <span>Busca de Movimentação — Caixa e Banco</span>
                <span className="hidden sm:inline text-[10px] font-normal text-white/75 ml-1">
                  (Arraste para mover)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={centerSearchModal}
                  className="px-2 py-1 rounded bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  title="Centralizar janela na tela"
                >
                  <LocateFixed size={12} />
                  <span>Centralizar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowHistorySearchModal(false)}
                  className="text-white/80 hover:text-white cursor-pointer p-1"
                  title="Fechar busca"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Subtítulo da unidade */}
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div>
                <p className="text-xs font-black uppercase text-slate-700 tracking-wide">
                  Escola Diocesana de Ministério
                </p>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">
                  {activeUnitDisplayLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={resetHistorySearchFilters}
                className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw size={11} />
                <span>Limpar Filtros</span>
              </button>
            </div>

            {/* Painel de Filtros Alinhados e Limpos (histórico só aparece após Buscar com filtros estabelecidos) */}
            <form
              autoComplete="off"
              onSubmit={handleExecuteHistorySearch}
              className="px-4 py-3 bg-white border-b border-slate-200 space-y-2.5 text-xs shrink-0"
            >
              {/* Linha 1: Caixa / Banco + Conta Contábil */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-4 gap-y-2.5 items-center">
                <div className="lg:col-span-6 flex items-center gap-2 relative">
                  <label className="w-28 text-right font-bold text-slate-700 shrink-0 whitespace-nowrap">
                    Caixa / Banco
                  </label>
                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                    <div className="flex items-center gap-1 w-32 shrink-0">
                      <input
                        ref={searchFinAccInputRef}
                        aria-invalid={searchInvalidTarget === 'account' || searchInvalidTarget === 'both'}
                        type="text"
                        name="treasury_search_fin_code"
                        autoComplete="new-password"
                        inputMode="numeric"
                        value={searchFinAccCode}
                        onBlur={() => setTimeout(() => setShowSearchFinAccDropdown(false), 180)}
                        onChange={e => {
                          const val = e.target.value;
                          setSearchFinAccCode(val);
                          setSearchValidationError(null);
                          setSearchInvalidTarget(null);
                          if (!val.trim()) {
                            setSearchFinAccId('');
                            setShowSearchFinAccDropdown(false);
                            return;
                          }
                          const res = resolveFinancialAccountByCode(
                            val,
                            scopedAccounts,
                            financialAccounts,
                            selectedUnitId
                          );
                          if (res.account) {
                            setSearchFinAccId(res.account.id);
                            setShowSearchFinAccDropdown(false);
                          } else {
                            setSearchFinAccId('');
                            setShowSearchFinAccDropdown(res.suggestions.length > 0);
                          }
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const res = resolveFinancialAccountByCode(
                              searchFinAccCode,
                              scopedAccounts,
                              financialAccounts,
                              selectedUnitId
                            );
                            if (res.account) {
                              setSearchFinAccCode(String(res.account.code));
                              setSearchFinAccId(res.account.id);
                            } else if (res.suggestions.length === 1) {
                              setSearchFinAccCode(String(res.suggestions[0].code));
                              setSearchFinAccId(res.suggestions[0].id);
                            }
                            setShowSearchFinAccDropdown(false);
                            searchChartCodeInputRef.current?.focus();
                          } else if (e.key === 'Tab') {
                            const res = resolveFinancialAccountByCode(
                              searchFinAccCode,
                              scopedAccounts,
                              financialAccounts,
                              selectedUnitId
                            );
                            if (!res.account && res.suggestions.length === 1) {
                              setSearchFinAccCode(String(res.suggestions[0].code));
                              setSearchFinAccId(res.suggestions[0].id);
                            }
                            setShowSearchFinAccDropdown(false);
                          } else if (e.key === 'Escape') {
                            setShowSearchFinAccDropdown(false);
                          }
                        }}
                        className={cn(
                          'w-full h-8 px-2 border rounded-md font-mono font-bold text-slate-900 bg-white focus:outline-none focus:ring-2',
                          searchInvalidTarget === 'account' || searchInvalidTarget === 'both'
                            ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30 focus:ring-rose-500/40'
                            : searchSelectedFinAccount
                            ? 'border-emerald-500 bg-emerald-50/20 focus:ring-emerald-500/25'
                            : 'border-slate-300 focus:ring-blue-500/25'
                        )}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setSearchFinAccCode('');
                          setSearchFinAccId('');
                          setShowSearchFinAccDropdown(false);
                          setSearchValidationError(null);
                          setSearchInvalidTarget(null);
                        }}
                        className="h-8 w-8 flex items-center justify-center border border-slate-300 rounded-md bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer shrink-0"
                        title="Limpar Caixa/Banco"
                      >
                        <X size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowSearchFinAccDropdown(prev => !prev)}
                        className="h-8 w-8 flex items-center justify-center border border-slate-300 rounded-md bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer shrink-0"
                        title="Selecionar Caixa ou Banco"
                      >
                        <Search size={12} />
                      </button>
                    </div>
                    <input
                      type="text"
                      readOnly
                      value={
                        searchSelectedFinAccount
                          ? `[${searchSelectedFinAccount.origin}] ${searchSelectedFinAccount.name}`
                          : ''
                      }
                      className={cn(
                        'flex-1 min-w-0 h-8 px-2.5 border rounded-md font-semibold text-slate-800',
                        searchSelectedFinAccount
                          ? 'border-emerald-500 bg-emerald-50/30 text-emerald-950'
                          : 'border-slate-300 bg-slate-50'
                      )}
                    />
                  </div>

                  {showSearchFinAccDropdown && scopedAccounts.length > 0 && (
                    <div className="absolute left-30 top-full mt-1 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-30 divide-y divide-slate-100 max-h-52 overflow-y-auto">
                      {scopedAccounts.map(acc => (
                        <button
                          key={`search-acc-${acc.id}`}
                          type="button"
                          onMouseDown={ev => {
                            ev.preventDefault();
                            setSearchFinAccCode(String(acc.code));
                            setSearchFinAccId(acc.id);
                            setSearchValidationError(null);
                            setSearchInvalidTarget(null);
                            setShowSearchFinAccDropdown(false);
                            requestAnimationFrame(() => searchChartCodeInputRef.current?.focus());
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-blue-50 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-bold text-teal-700 w-7 shrink-0">{acc.code}</span>
                            <span className="font-semibold text-slate-800 truncate">{acc.name}</span>
                          </div>
                          <span className="text-[10px] font-bold text-slate-500 shrink-0">{acc.origin}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-6 flex items-center gap-2">
                  <label className="w-28 text-right font-bold text-slate-700 shrink-0 whitespace-nowrap">
                    Conta Contábil
                  </label>
                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                    <div className="flex items-center gap-1 w-32 shrink-0">
                      <input
                        ref={searchChartCodeInputRef}
                        aria-invalid={searchInvalidTarget === 'account' || searchInvalidTarget === 'both'}
                        type="text"
                        name="treasury_search_chart_code"
                        autoComplete="new-password"
                        inputMode="numeric"
                        value={searchChartCode}
                        onChange={e => {
                          const val = e.target.value;
                          setSearchChartCode(val);
                          setSearchValidationError(null);
                          setSearchInvalidTarget(null);
                          const num = Number(val.trim());
                          if (!val.trim() || isNaN(num)) {
                            setSearchChartName('');
                            return;
                          }
                          const matched = analyticChartAccounts.find(c => Number(c.reduced_code) === num);
                          setSearchChartName(matched?.name || '');
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            searchStartDateInputRef.current?.focus();
                          }
                        }}
                        className={cn(
                          'w-full h-8 px-2 border rounded-md font-mono font-bold text-slate-900 bg-white focus:outline-none focus:ring-2',
                          searchInvalidTarget === 'account' || searchInvalidTarget === 'both'
                            ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30 focus:ring-rose-500/40'
                            : searchChartName
                            ? 'border-emerald-500 bg-emerald-50/20 focus:ring-emerald-500/25'
                            : 'border-slate-300 focus:ring-blue-500/25'
                        )}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setSearchChartCode('');
                          setSearchChartName('');
                          setSearchValidationError(null);
                          setSearchInvalidTarget(null);
                        }}
                        className="h-8 w-8 flex items-center justify-center border border-slate-300 rounded-md bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer shrink-0"
                        title="Limpar Conta Contábil"
                      >
                        <X size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setChartLookupForSearch(true);
                          setChartLookupPartIdx(null);
                          setChartLookupSearch('');
                          setShowChartLookup(true);
                        }}
                        className="h-8 w-8 flex items-center justify-center border border-slate-300 rounded-md bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer shrink-0"
                        title="Pesquisar Conta Contábil"
                      >
                        <Search size={12} />
                      </button>
                    </div>
                    <input
                      type="text"
                      readOnly
                      value={searchChartName}
                      className={cn(
                        'flex-1 min-w-0 h-8 px-2.5 border rounded-md font-semibold text-slate-800',
                        searchChartName
                          ? 'border-emerald-500 bg-emerald-50/30 text-emerald-950'
                          : 'border-slate-300 bg-slate-50'
                      )}
                    />
                  </div>
                </div>
              </div>

              {/* Linha 2: Período + Histórico (mesma funcionalidade da Conta Contábil) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-4 gap-y-2.5 items-center">
                <div className="lg:col-span-6 flex items-center gap-2">
                  <label className="w-28 text-right font-bold text-slate-700 shrink-0 whitespace-nowrap">
                    Período
                  </label>
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <input
                      ref={searchStartDateInputRef}
                      aria-invalid={searchInvalidTarget === 'date' || searchInvalidTarget === 'both'}
                      type="date"
                      name="treasury_search_start_date"
                      autoComplete="off"
                      value={filterStartDate}
                      onChange={e => {
                        setFilterStartDate(e.target.value);
                        setSearchValidationError(null);
                        setSearchInvalidTarget(null);
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          searchEndDateInputRef.current?.focus();
                        }
                      }}
                      className={cn(
                        'flex-1 min-w-0 h-8 px-2 border rounded-md bg-white font-semibold focus:outline-none focus:ring-2',
                        searchInvalidTarget === 'date' || searchInvalidTarget === 'both'
                          ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30 focus:ring-rose-500/40'
                          : 'border-slate-300 focus:ring-blue-500/25'
                      )}
                    />
                    <span className="text-slate-500 font-semibold shrink-0">à</span>
                    <input
                      ref={searchEndDateInputRef}
                      aria-invalid={searchInvalidTarget === 'date' || searchInvalidTarget === 'both'}
                      type="date"
                      name="treasury_search_end_date"
                      autoComplete="off"
                      value={filterEndDate}
                      onChange={e => {
                        setFilterEndDate(e.target.value);
                        setSearchValidationError(null);
                        setSearchInvalidTarget(null);
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          searchHistoryCodeInputRef.current?.focus();
                        }
                      }}
                      className={cn(
                        'flex-1 min-w-0 h-8 px-2 border rounded-md bg-white font-semibold focus:outline-none focus:ring-2',
                        searchInvalidTarget === 'date' || searchInvalidTarget === 'both'
                          ? 'border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/30 focus:ring-rose-500/40'
                          : 'border-slate-300 focus:ring-blue-500/25'
                      )}
                    />
                  </div>
                </div>

                <div className="lg:col-span-6 flex items-center gap-2">
                  <label className="w-28 text-right font-bold text-slate-700 shrink-0 whitespace-nowrap">
                    Histórico
                  </label>
                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                    <div className="flex items-center gap-1 w-32 shrink-0">
                      <input
                        ref={searchHistoryCodeInputRef}
                        type="text"
                        name="treasury_search_history_code"
                        autoComplete="new-password"
                        inputMode="numeric"
                        value={searchHistoryCode}
                        onChange={e => {
                          const val = e.target.value;
                          setSearchHistoryCode(val);
                          if (!val.trim()) {
                            setSearchHistoryName('');
                            setSearchHistoryStandardId('');
                            return;
                          }
                          const resolved = resolveStandardHistoryByCode(
                            val,
                            standardEntries,
                            chartAccounts
                          );
                          if (resolved.standardEntry || resolved.chartAccount) {
                            setSearchHistoryName(resolved.description);
                            setSearchHistoryStandardId(resolved.standardEntry?.id || '');
                          } else {
                            setSearchHistoryName('');
                            setSearchHistoryStandardId('');
                          }
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            searchSortSelectRef.current?.focus();
                          }
                        }}
                        className={cn(
                          'w-full h-8 px-2 border rounded-md font-mono font-bold text-slate-900 bg-white focus:outline-none focus:ring-2',
                          searchHistoryName
                            ? 'border-emerald-500 bg-emerald-50/20 focus:ring-emerald-500/25'
                            : 'border-slate-300 focus:ring-blue-500/25'
                        )}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setSearchHistoryCode('');
                          setSearchHistoryName('');
                          setSearchHistoryStandardId('');
                        }}
                        className="h-8 w-8 flex items-center justify-center border border-slate-300 rounded-md bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer shrink-0"
                        title="Limpar Histórico"
                      >
                        <X size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHistoryLookupForSearch(true);
                          setHistoryLookupSearch('');
                          setShowHistoryLookup(true);
                        }}
                        className="h-8 w-8 flex items-center justify-center border border-slate-300 rounded-md bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer shrink-0"
                        title="Pesquisar Histórico Padrão"
                      >
                        <Search size={12} />
                      </button>
                    </div>
                    <input
                      type="text"
                      readOnly
                      value={searchHistoryName}
                      className={cn(
                        'flex-1 min-w-0 h-8 px-2.5 border rounded-md font-semibold text-slate-800',
                        searchHistoryName
                          ? 'border-emerald-500 bg-emerald-50/30 text-emerald-950'
                          : 'border-slate-300 bg-slate-50'
                      )}
                    />
                  </div>
                </div>
              </div>

              {/* Linha 3: Ordenação Data + Faixa de Valor + Botão Buscar */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-4 gap-y-2.5 items-center">
                <div className="lg:col-span-6 flex items-center gap-2">
                  <label className="w-28 text-right font-bold text-slate-700 shrink-0 whitespace-nowrap">
                    Ordenação data
                  </label>
                  <select
                    ref={searchSortSelectRef}
                    value={searchSortOrder}
                    onChange={e => setSearchSortOrder(e.target.value as 'desc' | 'asc')}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        searchMinValInputRef.current?.focus();
                      }
                    }}
                    className="flex-1 min-w-0 h-8 px-2 border border-slate-300 rounded-md bg-white font-semibold"
                  >
                    <option value="desc">Decrescente</option>
                    <option value="asc">Crescente</option>
                  </select>
                </div>

                <div className="lg:col-span-6 flex items-center gap-2">
                  <label className="w-28 text-right font-bold text-slate-700 shrink-0 whitespace-nowrap">
                    Valor
                  </label>
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <input
                      ref={searchMinValInputRef}
                      type="text"
                      name="treasury_search_min_val"
                      autoComplete="new-password"
                      inputMode="decimal"
                      value={searchMinAmountText}
                      onFocus={e => e.currentTarget.select()}
                      onChange={e => setSearchMinAmountText(prev => formatBrazilianInputLive(e.target.value, prev))}
                      onBlur={() => {
                        const parsed = parseBrazilianCurrency(searchMinAmountText);
                        setSearchMinAmountText(parsed > 0 ? formatBrazilianMoneyInput(parsed) : '');
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          searchMaxValInputRef.current?.focus();
                        }
                      }}
                      className="w-28 sm:flex-1 min-w-0 h-8 px-2.5 border border-slate-300 rounded-md font-mono font-bold text-right tabular-nums bg-white"
                    />
                    <span className="text-slate-500 font-semibold shrink-0">à</span>
                    <input
                      ref={searchMaxValInputRef}
                      type="text"
                      name="treasury_search_max_val"
                      autoComplete="new-password"
                      inputMode="decimal"
                      value={searchMaxAmountText}
                      onFocus={e => e.currentTarget.select()}
                      onChange={e => setSearchMaxAmountText(prev => formatBrazilianInputLive(e.target.value, prev))}
                      onBlur={() => {
                        const parsed = parseBrazilianCurrency(searchMaxAmountText);
                        setSearchMaxAmountText(parsed > 0 ? formatBrazilianMoneyInput(parsed) : '');
                      }}
                      className="w-28 sm:flex-1 min-w-0 h-8 px-2.5 border border-slate-300 rounded-md font-mono font-bold text-right tabular-nums bg-white"
                    />
                    <button
                      type="submit"
                      className="h-8 px-5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-2 cursor-pointer shadow-sm shrink-0"
                      title="Executar busca com os filtros informados"
                    >
                      <Search size={14} />
                      <span>Buscar</span>
                    </button>
                  </div>
                </div>
              </div>
              {searchValidationError && (
                <div className="px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{searchValidationError}</span>
                </div>
              )}
            </form>

            {/* Grade de Resultados Limpa */}
            <div className="flex-1 overflow-auto bg-white">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-600 font-bold sticky top-0 z-10">
                  <tr>
                    <th className="py-2.5 px-3 w-24">Data</th>
                    <th className="py-2.5 px-3">Caixa / Banco</th>
                    <th className="py-2.5 px-3 w-32 text-right">Valor</th>
                    <th className="py-2.5 px-2 w-16 text-center">Cód.</th>
                    <th className="py-2.5 px-3">Descrição da Conta</th>
                    <th className="py-2.5 px-3">Complemento do Histórico</th>
                    <th className="py-2.5 px-3 w-20 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!appliedSearchFilters ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        Informe os filtros desejados acima e clique em Buscar para exibir o histórico.
                      </td>
                    </tr>
                  ) : paginatedTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        Nenhum lançamento encontrado para os filtros informados.
                      </td>
                    </tr>
                  ) : (
                    paginatedTransactions.map(tx => {
                      const isRowSelected = selectedSearchTxId === tx.id;
                      return (
                        <tr
                          key={tx.id}
                          onClick={() => setSelectedSearchTxId(tx.id)}
                          onDoubleClick={() => handleSelectSearchTransaction(tx)}
                          className={cn(
                            'cursor-pointer transition-colors',
                            isRowSelected ? 'bg-blue-100/80' : 'hover:bg-blue-50/50'
                          )}
                        >
                          <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                            {formatDateForDisplay(tx.transaction_date)}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-800 whitespace-nowrap">
                            {tx.financial_account_name || '—'}
                          </td>
                          <td
                            className={cn(
                              'py-2 px-3 text-right font-mono font-black tabular-nums whitespace-nowrap',
                              tx.direction === 'entrada' ? 'text-emerald-700' : 'text-rose-600'
                            )}
                          >
                            {tx.direction === 'entrada' ? '+ ' : '- '}
                            {formatCurrency(tx.total_amount)}
                          </td>
                          <td className="py-2 px-2 text-center font-mono font-bold tabular-nums">
                            {tx.is_multipartida ? 'MULTI' : tx.chart_reduced_code || '—'}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-900">
                            {tx.chart_account_name || '—'}
                          </td>
                          <td className="py-2 px-3 text-slate-600">
                            {tx.complementary_history || tx.history_template || '—'}
                          </td>
                          <td className="py-2 px-3 text-right" onClick={e => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleSelectSearchTransaction(tx)}
                                className={cn('p-1.5', SYS_BTN.editSoft)}
                                title="Carregar lançamento para edição"
                              >
                                <Edit3 size={12} />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSelected(tx)}
                                  className={cn('p-1.5', SYS_BTN.delete)}
                                  title="Excluir lançamento"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Paginação + Totais + Ações do Rodapé */}
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeSearchPage <= 1}
                  onClick={() => setSearchPage(1)}
                  className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold cursor-pointer"
                >
                  Primeira
                </button>
                <button
                  type="button"
                  disabled={safeSearchPage <= 1}
                  onClick={() => setSearchPage(p => Math.max(1, p - 1))}
                  className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  title="Página anterior"
                >
                  <ChevronLeft size={13} />
                </button>
                <span className="px-2.5 py-1 rounded bg-blue-600 text-white font-bold tabular-nums">
                  {safeSearchPage}
                </span>
                <button
                  type="button"
                  disabled={safeSearchPage >= totalSearchPages}
                  onClick={() => setSearchPage(p => Math.min(totalSearchPages, p + 1))}
                  className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  title="Próxima página"
                >
                  <ChevronRight size={13} />
                </button>
                <button
                  type="button"
                  disabled={safeSearchPage >= totalSearchPages}
                  onClick={() => setSearchPage(totalSearchPages)}
                  className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold cursor-pointer"
                >
                  Última
                </button>
                <span className="ml-2 text-[11px] font-semibold text-slate-600 tabular-nums">
                  Página {safeSearchPage} de {totalSearchPages} · {filteredTransactions.length} registro(s)
                </span>
              </div>

              <div className="text-[11px] text-slate-600 tabular-nums">
                Entradas: <span className="font-bold text-emerald-700">{formatCurrency(listTotals.entries)}</span> ·{' '}
                Saídas: <span className="font-bold text-rose-700">{formatCurrency(listTotals.exits)}</span> ·{' '}
                Resultado:{' '}
                <span className={cn('font-bold', listTotals.net >= 0 ? 'text-slate-900' : 'text-rose-700')}>
                  {formatCurrency(listTotals.net)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowHistorySearchModal(false)}
                  className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <X size={13} />
                  <span>Fechar</span>
                </button>
                <button
                  type="button"
                  disabled={filteredTransactions.length === 0}
                  onClick={() =>
                    exportSearchTransactionsPDF(
                      filteredTransactions,
                      activeUnitDisplayLabel,
                      filterStartDate || filterEndDate
                        ? `${filterStartDate ? formatDateForDisplay(filterStartDate) : 'Início'} a ${
                            filterEndDate ? formatDateForDisplay(filterEndDate) : 'Hoje'
                          }`
                        : 'Todo o período'
                    )
                  }
                  className="px-4 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 disabled:opacity-40 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer size={13} />
                  <span>Imprimir</span>
                </button>
                <button
                  type="button"
                  disabled={!selectedSearchTxId}
                  onClick={() => {
                    const target = filteredTransactions.find(t => t.id === selectedSearchTxId);
                    if (target) handleSelectSearchTransaction(target);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check size={13} />
                  <span>Selecionar</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE PESQUISA NO PLANO DE CONTAS */}
      {showChartLookup && (
        <div className="fixed inset-0 z-[200] bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {chartLookupForSearch
                  ? 'Pesquisar Conta Contábil (Filtro da Busca)'
                  : `Pesquisar Conta Contábil (${direction === 'entrada' ? 'Entrada (+)' : 'Saída (-)'})`}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowChartLookup(false);
                  setChartLookupForSearch(false);
                }}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-3 border-b border-slate-200 bg-slate-50">
              <input
                type="text"
                autoFocus
                value={chartLookupSearch}
                onChange={e => setChartLookupSearch(e.target.value)}
                placeholder="Digite código reduzido (ex: 357, 661, 808) ou descrição..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 text-xs">
              {filteredLookupAccounts.map(acc => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => applyChartAccountToTarget(acc)}
                  className="w-full text-left px-4 py-2.5 hover:bg-blue-50 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono font-bold text-slate-900 w-14 text-center shrink-0">
                      {acc.reduced_code ?? '—'}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 shrink-0">{acc.code}</span>
                    <span className="font-semibold text-slate-800 truncate">{acc.name}</span>
                  </div>
                  <span className="text-[10px] font-bold uppercase text-slate-500 shrink-0">
                    {!chartLookupForSearch && isInternalTransferRedirectCode(acc.reduced_code)
                      ? 'Abre Transferência'
                      : acc.nature}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE PESQUISA DE HISTÓRICO PADRÃO */}
      {showHistoryLookup && (
        <div className="fixed inset-0 z-[200] bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {historyLookupForSearch
                  ? 'Pesquisar Histórico Padrão (Filtro da Busca)'
                  : `Pesquisar Histórico Padrão (${direction === 'entrada' ? 'Entrada (+)' : 'Saída (-)'})`}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowHistoryLookup(false);
                  setHistoryLookupForSearch(false);
                }}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-3 border-b border-slate-200 bg-slate-50">
              <input
                type="text"
                autoFocus
                value={historyLookupSearch}
                onChange={e => setHistoryLookupSearch(e.target.value)}
                placeholder="Digite código (ex: 357, 605, 808) ou descrição do histórico..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 text-xs">
              {filteredHistoryLookupOptions.map(opt => (
                <button
                  key={`hist-modal-${opt.code}`}
                  type="button"
                  onClick={() => applyHistoryOption(opt)}
                  className="w-full text-left px-4 py-2.5 hover:bg-blue-50 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono font-bold text-slate-900 w-14 text-center shrink-0">
                      {opt.code}
                    </span>
                    <span className="font-semibold text-slate-800 truncate">{opt.description}</span>
                  </div>
                  <span className="text-[10px] font-bold uppercase text-slate-500 shrink-0">
                    {!historyLookupForSearch && isInternalTransferRedirectCode(opt.code)
                      ? 'Abre Transferência'
                      : opt.sourceLabel}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL VISUALIZAÇÃO DE ANEXO */}
      {previewAttachment && (
        <div className="fixed inset-0 z-[200] bg-slate-900/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <span className="text-xs font-bold truncate">{previewAttachment.name}</span>
              <div className="flex items-center gap-2">
                <a
                  href={previewAttachment.data_url}
                  download={previewAttachment.name}
                  className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1"
                >
                  <Download size={12} />
                  <span>Baixar</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  className="text-slate-300 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="p-4 flex-1 overflow-auto bg-slate-100 flex items-center justify-center">
              {previewAttachment.mime_type?.startsWith('image/') ? (
                <img
                  src={previewAttachment.data_url}
                  alt={previewAttachment.name}
                  className="max-w-full max-h-[70vh] object-contain"
                />
              ) : (
                <iframe
                  src={previewAttachment.data_url}
                  title={previewAttachment.name}
                  className="w-full h-[68vh] bg-white rounded border"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* ALERTA CENTRALIZADO PARA CÓDIGO DIGITADO INVÁLIDO */}
      {centerCodeAlert && (
        <div
          className="fixed inset-0 z-[210] bg-slate-900/50 flex items-center justify-center p-4"
          onKeyDown={e => {
            if (e.key === 'Escape' || e.key === 'Enter') {
              e.preventDefault();
              closeCenterCodeAlert();
            }
          }}
        >
          <div className="bg-white rounded-2xl border-2 border-rose-500 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-rose-600 text-white flex items-center gap-2.5">
              <AlertCircle size={18} />
              <h3 className="text-sm font-bold">{centerCodeAlert.title}</h3>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-800 leading-relaxed font-medium">
                {centerCodeAlert.message}
              </p>
              <div className="flex justify-end">
                <button
                  ref={centerAlertOkBtnRef}
                  type="button"
                  data-skip-code-blur="true"
                  onClick={closeCenterCodeAlert}
                  className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer focus:outline-none focus:ring-2 focus:ring-rose-500/50"
                >
                  OK — Corrigir Código
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CENTRAL DE CADASTRO (MOVIMENTAÇÃO CX/BNC & PLANO FINANCEIRO) */}
      {showCadastroHubModal && (
        <div
          className="fixed inset-0 z-[200] bg-slate-900/55 flex items-center justify-center p-4"
          onClick={() => setShowCadastroHubModal(false)}
          onKeyDown={e => {
            if (e.key === 'Escape') {
              e.preventDefault();
              setShowCadastroHubModal(false);
            }
          }}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <FolderPlus size={18} className="text-teal-400" />
                <div>
                  <h3 className="text-sm font-bold leading-tight">Cadastros Financeiros</h3>
                  <p className="text-[11px] text-slate-300">
                    Escolha o módulo independente que deseja acessar ou cadastrar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCadastroHubModal(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/70">
              {/* Bloco 1: Contas de Movimentação (Caixa e Bancos) */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-slate-900">
                    <Wallet size={17} className="text-teal-600 shrink-0" />
                    <h4 className="text-sm font-bold">Contas de Movimentação</h4>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Cadastre caixas físicos (CAX) ou contas bancárias, poupança, aplicações financeiras e contas digitais (BNC) por unidade.
                  </p>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowCadastroHubModal(false);
                        navigate('/chart-of-accounts?tab=contas&new=CAX');
                      }}
                      className={cn('px-3 py-2 text-xs font-bold justify-center whitespace-nowrap', SYS_BTN.new)}
                    >
                      <Wallet size={13} />
                      <span>Novo Caixa (CX)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCadastroHubModal(false);
                        navigate('/chart-of-accounts?tab=contas&new=BNC');
                      }}
                      className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Landmark size={13} />
                      <span>Novo Banco (BNC)</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCadastroHubModal(false);
                      navigate('/chart-of-accounts?tab=contas');
                    }}
                    className={cn('w-full px-3 py-2 text-xs font-bold justify-center whitespace-nowrap', SYS_BTN.cancel)}
                  >
                    <span>Gerenciar Caixas e Bancos</span>
                  </button>
                </div>
              </div>

              {/* Bloco 2: Plano Financeiro (Plano de Contas & Históricos) */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-slate-900">
                    <FileText size={17} className="text-blue-600 shrink-0" />
                    <h4 className="text-sm font-bold">Plano Financeiro</h4>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Gerencie contas analíticas e sintéticas de receitas, despesas e ativo, além dos códigos reduzidos e históricos padrão.
                  </p>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCadastroHubModal(false);
                      navigate('/chart-of-accounts?tab=plano');
                    }}
                    className={cn('w-full px-3 py-2 text-xs font-bold justify-center whitespace-nowrap', SYS_BTN.doc)}
                  >
                    <FileText size={13} className="text-blue-600" />
                    <span>Plano de Contas</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCadastroHubModal(false);
                      navigate('/chart-of-accounts?tab=padroes');
                    }}
                    className={cn('w-full px-3 py-2 text-xs font-bold justify-center whitespace-nowrap', SYS_BTN.cancel)}
                  >
                    <History size={13} className="text-slate-600" />
                    <span>Históricos Padrão</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-white border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowCadastroHubModal(false)}
                className={cn('px-4 py-1.5 text-xs font-bold whitespace-nowrap', SYS_BTN.cancel)}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
