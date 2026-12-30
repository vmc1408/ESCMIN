import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Database,
  Download,
  Edit2,
  FileDown,
  FileText,
  Filter,
  FolderCog,
  Landmark,
  Layers,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Wallet,
  X,
  AlertCircle
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { StandardReportFooter, StandardReportHeader } from '../components/print/StandardPrintLayout';
import { useAuth } from '../contexts/AuthContext';
import { useUnits } from '../contexts/UnitContext';
import { deleteData, fetchAll, getInstitutionSettings, saveData } from '../lib/database';
import { SYS_BTN } from '../lib/buttonStyles';
import {
  cn,
  formatCurrency,
  getTodayLocalYYYYMMDD,
  isValidDateString
} from '../lib/utils';
import { getItemUnitId, isItemInUnit } from '../lib/unitService';
import {
  AccountNature,
  ChartAccountType,
  ChartOfAccount,
  FinancialAccount,
  FinancialAccountCategory,
  FinancialTransaction,
  StandardEntry,
  TreasuryOrigin
} from '../types';
import {
  ChartOfAccountsPrintMode,
  checkTreasuryTablesReady,
  clampHistoryText,
  computeAccountBalance,
  exportChartOfAccountsListingPdf,
  exportFinancialAccountsListingPdf,
  exportStandardEntriesListingPdf,
  findNonStandardFinancialAccounts,
  formatBrazilianInputLive,
  formatBrazilianMoneyInput,
  formatLedgerNumber,
  getCategoriesForOrigin,
  isCategoryCompatibleWithOrigin,
  MAX_HISTORY_TEMPLATE_LENGTH,
  normalizeFinancialAccountPayload,
  parseBrazilianCurrency,
  suggestNextFinancialAccountCode,
  treasuryService
} from '../services/treasuryService';
import { getCanonicalUnitAccountSpecs } from '../data/diocesanChartOfAccounts';
import { TreasurySchemaBanner } from '../components/TreasurySchemaBanner';

type ActiveTab = 'plano' | 'contas' | 'padroes';

const NATURE_OPTIONS: AccountNature[] = [
  'Ativo',
  'Passivo',
  'Receita',
  'Despesa',
  'Transferencia',
  'Resultado'
];

const CATEGORY_LABELS: Record<FinancialAccountCategory, string> = {
  caixa: 'Caixa Físico / Geral',
  fundo_fixo: 'Fundo Fixo / Caixa Pequeno',
  banco_cc: 'Conta Corrente',
  poupanca: 'Conta Poupança',
  aplicacao: 'Aplicação Financeira',
  capitalizacao: 'Conta Capitalização',
  pix_cartao: 'Conta Digital / PIX / Cartão'
};

const DEFAULT_REDUCED_BY_CATEGORY: Record<FinancialAccountCategory, string> = {
  caixa: '1',
  fundo_fixo: '1',
  banco_cc: '2',
  poupanca: '21',
  aplicacao: '41',
  capitalizacao: '61',
  pix_cartao: '835'
};

export function ChartOfAccounts() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, canDelete, canAccess } = useAuth();
  const { selectedUnitId, units } = useUnits();

  const tabParam = searchParams.get('tab');
  const initialTab: ActiveTab =
    tabParam === 'contas' || tabParam === 'padroes' || tabParam === 'plano' ? tabParam : 'plano';
  const [activeTab, setActiveTabState] = useState<ActiveTab>(initialTab);

  useEffect(() => {
    if (tabParam === 'parametros') {
      if (canAccess('/settings')) {
        navigate('/settings?tab=financial', { replace: true });
      } else {
        setActiveTabState('plano');
        setSearchParams({}, { replace: true });
      }
      return;
    }
    if (tabParam === 'contas' || tabParam === 'padroes' || tabParam === 'plano') {
      setActiveTabState(tabParam);
    } else if (!tabParam) {
      setActiveTabState('plano');
    }
  }, [tabParam, canAccess, navigate, setSearchParams]);

  const setActiveTab = (tab: ActiveTab) => {
    setActiveTabState(tab);
    setSearchParams(tab === 'plano' ? {} : { tab }, { replace: true });
  };
  const [isLoading, setIsLoading] = useState(true);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isSavingModal, setIsSavingModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [missingTables, setMissingTables] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [institution, setInstitution] = useState<any>(null);

  const [chartAccounts, setChartAccounts] = useState<ChartOfAccount[]>([]);
  const [financialAccounts, setFinancialAccounts] = useState<FinancialAccount[]>([]);
  const [standardEntries, setStandardEntries] = useState<StandardEntry[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);

  // Filtros do Plano de Contas
  const [coaSearch, setCoaSearch] = useState('');
  const [coaNatureFilter, setCoaNatureFilter] = useState<string>('all');
  const [coaTypeFilter, setCoaTypeFilter] = useState<string>('all');
  const [coaSchoolOnly, setCoaSchoolOnly] = useState(false);
  const [coaShowInactive, setCoaShowInactive] = useState(false);
  const [coaPrintMode, setCoaPrintMode] = useState<ChartOfAccountsPrintMode>('detalhada');

  // Filtros de Caixas e Bancos
  const [finSearch, setFinSearch] = useState('');
  const [finOriginFilter, setFinOriginFilter] = useState<'all' | 'CAX' | 'BNC'>('all');
  const [finShowInactive, setFinShowInactive] = useState(true);

  // Filtros de Históricos Padrão
  const [stdSearch, setStdSearch] = useState('');
  const [stdDirectionFilter, setStdDirectionFilter] = useState<'all' | 'entrada' | 'saida' | 'ambos'>('all');
  const [stdShowInactive, setStdShowInactive] = useState(true);

  // Modal Plano de Contas
  const [editingCoa, setEditingCoa] = useState<ChartOfAccount | null>(null);
  const [showCoaModal, setShowCoaModal] = useState(false);
  const [coaForm, setCoaForm] = useState({
    code: '',
    reduced_code: '',
    name: '',
    level: 5,
    account_type: 'A' as ChartAccountType,
    nature: 'Despesa' as AccountNature,
    dre_group: '50',
    parent_code: '',
    is_school_default: false,
    active: true
  });

  // Modal Conta Caixa / Banco
  const [editingFinAcc, setEditingFinAcc] = useState<FinancialAccount | null>(null);
  const [showFinAccModal, setShowFinAccModal] = useState(false);
  const [finAccForm, setFinAccForm] = useState({
    code: '',
    name: '',
    account_category: 'caixa' as FinancialAccountCategory,
    origin: 'CAX' as TreasuryOrigin,
    chart_account_reduced_code: '1',
    bank_name: '',
    agency: '',
    account_number: '',
    initial_balance: '0',
    initial_date: getTodayLocalYYYYMMDD(),
    unit_id: 'matriz',
    is_default_cash: false,
    is_default_bank: false,
    active: true
  });

  // Modal Lançamento Padrão
  const [editingStd, setEditingStd] = useState<StandardEntry | null>(null);
  const [showStdModal, setShowStdModal] = useState(false);
  const [stdForm, setStdForm] = useState({
    code: '',
    name: '',
    history_template: '',
    direction: 'entrada' as 'entrada' | 'saida' | 'ambos',
    default_origin: 'AMBOS' as 'CAX' | 'BNC' | 'AMBOS',
    chart_reduced_code: '',
    default_doc_type: 'REC',
    active: true
  });

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setNotice({ type, message });
    setTimeout(() => setNotice(null), 5000);
  }, []);

  const loadData = async (): Promise<FinancialAccount[] | null> => {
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

      const [coaData, finAccData, stdData, txData, instData] = await Promise.all([
        missingSet.has('chart_of_accounts') ? Promise.resolve([]) : fetchAll('chart_of_accounts').catch(() => []),
        missingSet.has('financial_accounts') ? Promise.resolve([]) : fetchAll('financial_accounts').catch(() => []),
        missingSet.has('standard_entries') ? Promise.resolve([]) : fetchAll('standard_entries').catch(() => []),
        missingSet.has('financial_transactions') ? Promise.resolve([]) : fetchAll('financial_transactions').catch(() => []),
        getInstitutionSettings().catch(() => null)
      ]);
      const synced = await treasuryService.syncSchoolDescriptionsOnLoad({
        chartAccounts: (coaData as ChartOfAccount[]) || [],
        standardEntries: (stdData as StandardEntry[]) || [],
        userId: user?.uid
      });
      const loadedFinAccounts = (finAccData as FinancialAccount[]) || [];
      setChartAccounts(synced.chartAccounts);
      setFinancialAccounts(loadedFinAccounts);
      setStandardEntries(synced.standardEntries);
      setTransactions((txData as FinancialTransaction[]) || []);
      setInstitution(instData);
      return loadedFinAccounts;
    } catch (err: any) {
      showToast('error', 'Falha ao carregar cadastros contábeis: ' + (err?.message || ''));
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const newOriginParam = searchParams.get('new');
  useEffect(() => {
    if (isLoading) return;
    if (newOriginParam === 'CAX' || newOriginParam === 'BNC') {
      setActiveTabState('contas');
      openNewFinAccModal(newOriginParam);
      setSearchParams({ tab: 'contas' }, { replace: true });
    }
  }, [isLoading, newOriginParam]);

  const handleSeedDiocesanChart = async () => {
    setIsSeeding(true);
    try {
      const res = await treasuryService.seedDiocesanChartOfAccounts('all', user?.uid);
      await loadData();
      if (res.inserted > 0 || res.updated > 0) {
        showToast(
          'success',
          `Plano Escolar sincronizado (${res.inserted} conta(s) importada(s), ${res.updated} atualizada(s))!`
        );
      } else {
        showToast('success', `Plano Escolar já completo (${res.total} contas verificadas).`);
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Erro ao importar Plano Contábil.');
      await loadData();
    } finally {
      setIsSeeding(false);
    }
  };

  const handleSeedTreasurySetup = async () => {
    setIsSeeding(true);
    try {
      const targetScope = !selectedUnitId || selectedUnitId === 'all' ? 'all' : selectedUnitId;
      const res = await treasuryService.seedDefaultTreasurySetup(targetScope, user?.uid, units);
      await loadData();
      const parts = [
        `${res.accountsInserted} conta(s) garantida(s)`,
        `${res.entriesInserted} lançamento(s) padrão`
      ];
      if (res.accountsRemoved > 0) {
        parts.push(`${res.accountsRemoved} conta(s) inexistente(s) removida(s)`);
      }
      if (res.transactionsRelinked > 0 || res.payablesRelinked > 0) {
        parts.push(
          `${res.transactionsRelinked + res.payablesRelinked} vínculo(s) corrigido(s)`
        );
      }
      showToast('success', `Padronização concluída: ${parts.join(', ')}.`);
    } catch (err: any) {
      showToast('error', err?.message || 'Erro ao padronizar contas padrão.');
      await loadData();
    } finally {
      setIsSeeding(false);
    }
  };

  const handleReconcileAllAccounts = async () => {
    setIsSeeding(true);
    try {
      const res = await treasuryService.reconcileAndCleanFinancialAccounts({
        scopeUnitId: 'all',
        unitsList: units,
        userId: user?.uid
      });
      await loadData();
      showToast(
        'success',
        `Contas padronizadas (Caixa: 1 Matriz / 2 Filial • Banco: 10 Matriz / 20 Filial). Removida(s): ${res.accountsRemoved} • Vínculos corrigidos: ${res.transactionsRelinked} lançamento(s) e ${res.payablesRelinked} título(s).`
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Erro ao limpar contas extras e corrigir vínculos.');
    } finally {
      setIsSeeding(false);
    }
  };

  // --- Plano de Contas ordenado e filtrado ---
  const filteredChartAccounts = useMemo(() => {
    const q = coaSearch.trim().toLowerCase();
    return [...chartAccounts]
      .sort((a, b) => String(a.code || '').localeCompare(String(b.code || ''), 'pt-BR'))
      .filter(acc => {
        if (!coaShowInactive && acc.active === false) return false;
        if (coaNatureFilter !== 'all' && acc.nature !== coaNatureFilter) return false;
        if (coaTypeFilter !== 'all' && acc.account_type !== coaTypeFilter) return false;
        if (coaSchoolOnly && !acc.is_school_default) return false;
        if (q) {
          const codeMatch = String(acc.code || '').toLowerCase().includes(q);
          const redMatch =
            acc.reduced_code !== null &&
            acc.reduced_code !== undefined &&
            String(acc.reduced_code).toLowerCase().includes(q);
          const nameMatch = String(acc.name || '').toLowerCase().includes(q);
          if (!codeMatch && !redMatch && !nameMatch) return false;
        }
        return true;
      });
  }, [chartAccounts, coaSearch, coaNatureFilter, coaTypeFilter, coaSchoolOnly, coaShowInactive]);

  const displayedChartAccounts = useMemo(() => {
    if (coaPrintMode === 'simplificada') {
      const withReduced = filteredChartAccounts
        .filter(a => a.reduced_code !== null && a.reduced_code !== undefined)
        .sort((a, b) => Number(a.reduced_code) - Number(b.reduced_code));
      return withReduced.length > 0 ? withReduced : filteredChartAccounts;
    }
    return filteredChartAccounts;
  }, [filteredChartAccounts, coaPrintMode]);

  const scopedFinAccounts = useMemo(() => {
    return financialAccounts
      .filter(acc => {
        if (!selectedUnitId || selectedUnitId === 'all') return true;
        return isItemInUnit(getItemUnitId(acc) || 'matriz', selectedUnitId, units);
      })
      .sort((a, b) => String(a.code || '').localeCompare(String(b.code || ''), 'pt-BR', { numeric: true }));
  }, [financialAccounts, selectedUnitId, units]);

  const filteredFinAccounts = useMemo(() => {
    const q = finSearch.trim().toLowerCase();
    return scopedFinAccounts.filter(acc => {
      if (!finShowInactive && acc.active === false) return false;
      if (finOriginFilter !== 'all' && acc.origin !== finOriginFilter) return false;
      if (q) {
        const hay = [
          acc.code,
          acc.name,
          acc.bank_name,
          acc.agency,
          acc.account_number,
          acc.chart_account_reduced_code
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedFinAccounts, finSearch, finOriginFilter, finShowInactive]);

  const nonStandardFinAccounts = useMemo(
    () => findNonStandardFinancialAccounts(financialAccounts, units),
    [financialAccounts, units]
  );

  const scopedTransactions = useMemo(() => {
    return transactions.filter(tx => {
      if (!selectedUnitId || selectedUnitId === 'all') return true;
      return isItemInUnit(getItemUnitId(tx) || 'matriz', selectedUnitId, units);
    });
  }, [transactions, selectedUnitId, units]);

  const sortedStandardEntries = useMemo(() => {
    return [...standardEntries].sort((a, b) =>
      String(a.code || '').localeCompare(String(b.code || ''), 'pt-BR', { numeric: true })
    );
  }, [standardEntries]);

  const filteredStandardEntries = useMemo(() => {
    const q = stdSearch.trim().toLowerCase();
    return sortedStandardEntries.filter(entry => {
      if (!stdShowInactive && entry.active === false) return false;
      if (stdDirectionFilter !== 'all' && entry.direction !== stdDirectionFilter) return false;
      if (q) {
        const hay = [
          entry.code,
          entry.name,
          entry.history_template,
          entry.chart_reduced_code,
          entry.default_doc_type
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedStandardEntries, stdSearch, stdDirectionFilter, stdShowInactive]);

  // CRUD Plano de Contas
  const openNewCoaModal = () => {
    setModalError(null);
    setEditingCoa(null);
    setCoaForm({
      code: '',
      reduced_code: '',
      name: '',
      level: 5,
      account_type: 'A',
      nature: 'Despesa',
      dre_group: '50',
      parent_code: '',
      is_school_default: false,
      active: true
    });
    setShowCoaModal(true);
  };

  const openEditCoaModal = (acc: ChartOfAccount) => {
    setModalError(null);
    setEditingCoa(acc);
    setCoaForm({
      code: acc.code || '',
      reduced_code: acc.reduced_code !== null && acc.reduced_code !== undefined ? String(acc.reduced_code) : '',
      name: acc.name || '',
      level: acc.level || 5,
      account_type: acc.account_type || 'A',
      nature: acc.nature || 'Despesa',
      dre_group: acc.dre_group || '',
      parent_code: acc.parent_code || '',
      is_school_default: Boolean(acc.is_school_default),
      active: acc.active !== false
    });
    setShowCoaModal(true);
  };

  const handleSaveCoa = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!coaForm.code.trim() || !coaForm.name.trim()) {
      setModalError('Informe o código estrutural e a descrição da conta.');
      return;
    }
    const redNum = coaForm.reduced_code.trim() ? Number(coaForm.reduced_code.trim()) : null;
    if (coaForm.reduced_code.trim() && isNaN(Number(coaForm.reduced_code.trim()))) {
      setModalError('O código reduzido deve ser numérico.');
      return;
    }

    const now = new Date().toISOString();
    const id = editingCoa?.id || `coa-${coaForm.code.trim().replace(/\./g, '-')}`;
    const payload: ChartOfAccount = {
      id,
      code: coaForm.code.trim(),
      reduced_code: redNum,
      name: coaForm.name.trim(),
      level: Number(coaForm.level) || 5,
      account_type: coaForm.account_type,
      nature: coaForm.nature,
      dre_group: coaForm.dre_group.trim() || undefined,
      parent_code: coaForm.parent_code.trim() || null,
      is_school_default: coaForm.is_school_default,
      active: coaForm.active,
      unit_id: 'all',
      user_id: editingCoa?.user_id || user?.uid || '',
      created_at: editingCoa?.created_at || now,
      updated_at: now
    };

    setIsSavingModal(true);
    try {
      await saveData('chart_of_accounts', id, payload);
      setShowCoaModal(false);
      await loadData();
      showToast('success', editingCoa ? 'Conta contábil atualizada!' : 'Conta contábil cadastrada!');
    } catch (err: any) {
      setModalError('Erro ao salvar conta contábil: ' + (err?.message || ''));
    } finally {
      setIsSavingModal(false);
    }
  };

  const handleDeleteCoa = async (acc: ChartOfAccount) => {
    if (!canDelete) return;
    try {
      await deleteData('chart_of_accounts', acc.id);
      await loadData();
      showToast('success', `Conta ${acc.code} removida.`);
    } catch (err: any) {
      showToast('error', 'Erro ao excluir conta: ' + (err?.message || ''));
    }
  };

  const assetChartOptions = useMemo(() => {
    const analytics = chartAccounts
      .filter(c => c.active !== false && c.account_type === 'A' && c.reduced_code != null)
      .filter(c => String(c.code || '').startsWith('1.1.01'));
    const filtered = analytics.filter(c =>
      finAccForm.origin === 'CAX'
        ? String(c.code || '').startsWith('1.1.01.001')
        : !String(c.code || '').startsWith('1.1.01.001')
    );
    return filtered.sort((a, b) => Number(a.reduced_code || 0) - Number(b.reduced_code || 0));
  }, [chartAccounts, finAccForm.origin]);

  // CRUD Contas Caixa / Bancos
  const openNewFinAccModal = (preferredOrigin?: TreasuryOrigin) => {
    const targetUnit = selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz';
    const specs = getCanonicalUnitAccountSpecs(targetUnit, units);
    const hasCash = scopedFinAccounts.some(a => (a.unit_id || 'matriz') === targetUnit && a.origin === 'CAX');
    const origin: TreasuryOrigin = preferredOrigin || (hasCash ? 'BNC' : 'CAX');
    const category: FinancialAccountCategory = origin === 'CAX' ? 'caixa' : 'banco_cc';
    const suggestedCode = suggestNextFinancialAccountCode(origin, targetUnit, financialAccounts, units);
    const hasSameUnitDefaultCash = financialAccounts.some(
      a => (a.unit_id || 'matriz') === targetUnit && a.origin === 'CAX' && a.is_default_cash
    );
    const hasSameUnitDefaultBank = financialAccounts.some(
      a => (a.unit_id || 'matriz') === targetUnit && a.origin === 'BNC' && a.is_default_bank
    );

    setModalError(null);
    setEditingFinAcc(null);
    setFinAccForm({
      code: suggestedCode,
      name:
        origin === 'CAX'
          ? suggestedCode === specs.cashCode
            ? specs.cashName
            : ''
          : suggestedCode === specs.bankCode
            ? specs.bankName
            : '',
      account_category: category,
      origin,
      chart_account_reduced_code: DEFAULT_REDUCED_BY_CATEGORY[category],
      bank_name: '',
      agency: '',
      account_number: '',
      initial_balance: '0,00',
      initial_date: getTodayLocalYYYYMMDD(),
      unit_id: targetUnit,
      is_default_cash: origin === 'CAX' && !hasSameUnitDefaultCash,
      is_default_bank: origin === 'BNC' && !hasSameUnitDefaultBank,
      active: true
    });
    setShowFinAccModal(true);
  };

  const openEditFinAccModal = (acc: FinancialAccount) => {
    const origin: TreasuryOrigin = acc.origin === 'BNC' ? 'BNC' : 'CAX';
    const compatibleCat: FinancialAccountCategory = isCategoryCompatibleWithOrigin(
      acc.account_category,
      origin
    )
      ? acc.account_category
      : origin === 'CAX'
        ? 'caixa'
        : 'banco_cc';

    setModalError(null);
    setEditingFinAcc(acc);
    setFinAccForm({
      code: acc.code || '',
      name: acc.name || '',
      account_category: compatibleCat,
      origin,
      chart_account_reduced_code:
        acc.chart_account_reduced_code !== null && acc.chart_account_reduced_code !== undefined
          ? String(acc.chart_account_reduced_code)
          : DEFAULT_REDUCED_BY_CATEGORY[compatibleCat],
      bank_name: origin === 'BNC' ? acc.bank_name || '' : '',
      agency: origin === 'BNC' ? acc.agency || '' : '',
      account_number: origin === 'BNC' ? acc.account_number || '' : '',
      initial_balance: formatBrazilianMoneyInput(Number(acc.initial_balance ?? 0)),
      initial_date: acc.initial_date || getTodayLocalYYYYMMDD(),
      unit_id: acc.unit_id || 'matriz',
      is_default_cash: origin === 'CAX' ? Boolean(acc.is_default_cash) : false,
      is_default_bank: origin === 'BNC' ? Boolean(acc.is_default_bank) : false,
      active: acc.active !== false
    });
    setShowFinAccModal(true);
  };

  const handleFinAccOriginChange = (nextOrigin: TreasuryOrigin) => {
    const nextCategory: FinancialAccountCategory = nextOrigin === 'CAX' ? 'caixa' : 'banco_cc';
    const targetUnit = finAccForm.unit_id || 'matriz';
    setFinAccForm(prev => {
      const nextCode = editingFinAcc
        ? prev.code
        : suggestNextFinancialAccountCode(nextOrigin, targetUnit, financialAccounts, units);
      return {
        ...prev,
        origin: nextOrigin,
        account_category: nextCategory,
        code: nextCode,
        chart_account_reduced_code: DEFAULT_REDUCED_BY_CATEGORY[nextCategory],
        bank_name: nextOrigin === 'BNC' ? prev.bank_name : '',
        agency: nextOrigin === 'BNC' ? prev.agency : '',
        account_number: nextOrigin === 'BNC' ? prev.account_number : '',
        is_default_cash: nextOrigin === 'CAX' ? prev.is_default_cash : false,
        is_default_bank: nextOrigin === 'BNC' ? prev.is_default_bank : false
      };
    });
  };

  const handleFinAccCategoryChange = (nextCategory: FinancialAccountCategory) => {
    setFinAccForm(prev => {
      const prevDefaultRed = DEFAULT_REDUCED_BY_CATEGORY[prev.account_category];
      const shouldUpdateReduced =
        !editingFinAcc ||
        !prev.chart_account_reduced_code ||
        prev.chart_account_reduced_code === prevDefaultRed;
      return {
        ...prev,
        account_category: nextCategory,
        chart_account_reduced_code: shouldUpdateReduced
          ? DEFAULT_REDUCED_BY_CATEGORY[nextCategory]
          : prev.chart_account_reduced_code
      };
    });
  };

  const handleFinAccUnitChange = (nextUnitId: string) => {
    setFinAccForm(prev => ({
      ...prev,
      unit_id: nextUnitId,
      code: editingFinAcc
        ? prev.code
        : suggestNextFinancialAccountCode(prev.origin, nextUnitId, financialAccounts, units)
    }));
  };

  const handleSaveFinAcc = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const trimmedCode = finAccForm.code.trim();
    const trimmedName = finAccForm.name.trim();
    if (!trimmedCode || !trimmedName) {
      setModalError('Informe o código e o nome da conta financeira.');
      return;
    }
    const targetUnit = finAccForm.unit_id || 'matriz';
    const duplicate = financialAccounts.find(
      a =>
        a.id !== editingFinAcc?.id &&
        (a.unit_id || 'matriz') === targetUnit &&
        String(a.code || '').trim().toLowerCase() === trimmedCode.toLowerCase()
    );
    if (duplicate) {
      setModalError(
        `Já existe a conta "${duplicate.code} - ${duplicate.name}" nesta unidade. Informe outro código.`
      );
      return;
    }
    if (finAccForm.initial_date && !isValidDateString(finAccForm.initial_date)) {
      setModalError('Data de saldo inicial inválida.');
      return;
    }
    const initBal = parseBrazilianCurrency(finAccForm.initial_balance);
    const redCode = finAccForm.chart_account_reduced_code.trim()
      ? Number(finAccForm.chart_account_reduced_code.trim())
      : null;

    const now = new Date().toISOString();
    const id = editingFinAcc?.id || crypto.randomUUID();
    const payload = normalizeFinancialAccountPayload({
      id,
      code: trimmedCode,
      name: trimmedName,
      account_category: finAccForm.account_category,
      origin: finAccForm.origin,
      chart_account_reduced_code: redCode,
      bank_name: finAccForm.bank_name,
      agency: finAccForm.agency,
      account_number: finAccForm.account_number,
      initial_balance: initBal,
      initial_date: finAccForm.initial_date || getTodayLocalYYYYMMDD(),
      active: finAccForm.active,
      is_default_cash: finAccForm.is_default_cash,
      is_default_bank: finAccForm.is_default_bank,
      unit_id: targetUnit,
      user_id: editingFinAcc?.user_id || user?.uid || '',
      created_at: editingFinAcc?.created_at || now,
      updated_at: now
    });

    // Converte opcionais ausentes para null para garantir limpeza real no UPDATE do Postgres
    // e evitar erro PGRST102 ("All object keys must match") em lotes.
    const dbPayload = {
      ...payload,
      bank_name: payload.bank_name ?? null,
      agency: payload.agency ?? null,
      account_number: payload.account_number ?? null
    };

    const accountsToUnsetDefaultCash = payload.is_default_cash
      ? financialAccounts.filter(
          a => a.id !== id && (a.unit_id || 'matriz') === targetUnit && a.is_default_cash
        )
      : [];
    const accountsToUnsetDefaultBank = payload.is_default_bank
      ? financialAccounts.filter(
          a => a.id !== id && (a.unit_id || 'matriz') === targetUnit && a.is_default_bank
        )
      : [];

    setIsSavingModal(true);
    try {
      await saveData('financial_accounts', id, dbPayload);
      for (const other of accountsToUnsetDefaultCash) {
        await saveData('financial_accounts', other.id, {
          is_default_cash: false,
          updated_at: now
        });
      }
      for (const other of accountsToUnsetDefaultBank) {
        await saveData('financial_accounts', other.id, {
          is_default_bank: false,
          updated_at: now
        });
      }

      const reloaded = await loadData();
      if (reloaded) {
        const persisted = reloaded.find(a => a.id === id);
        if (!persisted || String(persisted.code || '').trim() !== trimmedCode) {
          setModalError(
            'A alteração foi enviada, mas o banco de dados não confirmou o novo código. Verifique permissões ou tente novamente.'
          );
          return;
        }
      }

      setShowFinAccModal(false);
      showToast('success', editingFinAcc ? 'Conta financeira atualizada!' : 'Conta financeira criada!');
    } catch (err: any) {
      setModalError('Erro ao salvar conta financeira: ' + (err?.message || ''));
    } finally {
      setIsSavingModal(false);
    }
  };

  const handleDeleteFinAcc = async (acc: FinancialAccount) => {
    if (!canDelete) return;
    const hasTx = transactions.some(t => t.financial_account_id === acc.id);
    if (hasTx) {
      showToast('error', 'Esta conta possui lançamentos vinculados. Inative-a em vez de excluir.');
      return;
    }
    try {
      await deleteData('financial_accounts', acc.id);
      await loadData();
      showToast('success', `Conta ${acc.name} excluída.`);
    } catch (err: any) {
      showToast('error', 'Erro ao excluir conta: ' + (err?.message || ''));
    }
  };

  // CRUD Históricos / Lançamentos Padrão
  const openNewStdModal = () => {
    setModalError(null);
    setEditingStd(null);
    setStdForm({
      code: String(standardEntries.length + 1),
      name: '',
      history_template: '',
      direction: 'entrada',
      default_origin: 'AMBOS',
      chart_reduced_code: '',
      default_doc_type: 'REC',
      active: true
    });
    setShowStdModal(true);
  };

  const openEditStdModal = (entry: StandardEntry) => {
    setModalError(null);
    setEditingStd(entry);
    setStdForm({
      code: entry.code || '',
      name: entry.name || '',
      history_template: entry.history_template || '',
      direction: entry.direction || 'entrada',
      default_origin: entry.default_origin || 'AMBOS',
      chart_reduced_code:
        entry.chart_reduced_code !== null && entry.chart_reduced_code !== undefined
          ? String(entry.chart_reduced_code)
          : '',
      default_doc_type: entry.default_doc_type || 'REC',
      active: entry.active !== false
    });
    setShowStdModal(true);
  };

  const handleSaveStd = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!stdForm.code.trim() || !stdForm.name.trim() || !stdForm.history_template.trim()) {
      setModalError('Preencha código, título e modelo de histórico padrão.');
      return;
    }

    const redCode = stdForm.chart_reduced_code.trim()
      ? Number(stdForm.chart_reduced_code.trim())
      : null;
    const linkedChart =
      redCode !== null ? chartAccounts.find(c => Number(c.reduced_code) === redCode) : undefined;

    const now = new Date().toISOString();
    const id = editingStd?.id || crypto.randomUUID();
    const payload: StandardEntry = {
      id,
      code: stdForm.code.trim(),
      name: stdForm.name.trim(),
      history_template: clampHistoryText(
        stdForm.history_template.trim().toUpperCase(),
        MAX_HISTORY_TEMPLATE_LENGTH
      ),
      direction: stdForm.direction,
      default_origin: stdForm.default_origin,
      chart_account_id: linkedChart?.id || null,
      chart_reduced_code: redCode,
      default_doc_type: stdForm.default_doc_type,
      active: stdForm.active,
      unit_id: 'all',
      user_id: editingStd?.user_id || user?.uid || '',
      created_at: editingStd?.created_at || now,
      updated_at: now
    };

    setIsSavingModal(true);
    try {
      await saveData('standard_entries', id, payload);
      setShowStdModal(false);
      await loadData();
      showToast('success', editingStd ? 'Lançamento padrão atualizado!' : 'Lançamento padrão criado!');
    } catch (err: any) {
      setModalError('Erro ao salvar lançamento padrão: ' + (err?.message || ''));
    } finally {
      setIsSavingModal(false);
    }
  };

  const handleDeleteStd = async (entry: StandardEntry) => {
    if (!canDelete) return;
    try {
      await deleteData('standard_entries', entry.id);
      await loadData();
      showToast('success', `Padrão "${entry.name}" removido.`);
    } catch (err: any) {
      showToast('error', 'Erro ao excluir padrão: ' + (err?.message || ''));
    }
  };

  const natureBadgeColor = (nature: AccountNature) => {
    switch (nature) {
      case 'Receita':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Despesa':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'Ativo':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'Passivo':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'Transferencia':
        return 'bg-indigo-50 text-indigo-700 border-indigo-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const handleExportActiveListingPdf = async () => {
    setIsExportingPdf(true);
    try {
      let blob: Blob;
      let filename = 'listagem_contabil.pdf';
      const activeUnitLabel =
        !selectedUnitId || selectedUnitId === 'all'
          ? 'Todas as Unidades (Matriz e Filiais)'
          : units.find(u => u.id === selectedUnitId)?.name || selectedUnitId;

      if (activeTab === 'plano') {
        const filtersUsed = [
          coaNatureFilter !== 'all' ? `Natureza: ${coaNatureFilter}` : null,
          coaTypeFilter !== 'all' ? `Tipo: ${coaTypeFilter}` : null,
          coaSchoolOnly ? 'Prioritárias da Escola' : null,
          coaSearch.trim() ? `Busca: "${coaSearch.trim()}"` : null
        ].filter(Boolean);
        const summary = filtersUsed.length
          ? `${filtersUsed.join(' · ')} (${filteredChartAccounts.length} conta(s))`
          : `Listagem completa (${filteredChartAccounts.length} conta(s))`;
        blob = await exportChartOfAccountsListingPdf(
          filteredChartAccounts,
          institution,
          summary,
          coaPrintMode
        );
        filename =
          coaPrintMode === 'simplificada'
            ? 'listagem_plano_de_contas_simplificada.pdf'
            : 'listagem_plano_de_contas.pdf';
      } else if (activeTab === 'contas') {
        blob = await exportFinancialAccountsListingPdf(
          filteredFinAccounts,
          scopedTransactions,
          units,
          institution,
          activeUnitLabel
        );
        filename = 'listagem_caixas_e_bancos.pdf';
      } else {
        blob = await exportStandardEntriesListingPdf(filteredStandardEntries, institution);
        filename = 'listagem_historicos_padrao.pdf';
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      showToast('success', 'PDF da listagem contábil gerado com sucesso!');
    } catch (err: any) {
      showToast('error', 'Erro ao gerar PDF da listagem: ' + (err?.message || ''));
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="print:hidden">
        <PageHeader
          icon={FolderCog}
          title="Cadastro"
          description="Plano de Contas, Caixas e Bancos e Históricos Padrão"
          badge="Financeiro"
        >
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
            title="Recarregar os registros financeiros do banco de dados"
          >
            <RefreshCw size={14} className={cn(isLoading && 'animate-spin')} />
            <span>Atualizar</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/treasury')}
            className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
            title="Abrir a tela de movimentação de Caixa e Bancos"
          >
            <Wallet size={14} className="text-emerald-600" />
            <span>Caixa e Bancos</span>
            <ArrowRight size={13} className="text-slate-400" />
          </button>
        </PageHeader>
      </div>

      {/* DOCUMENTO OFICIAL A4 EXCLUSIVO PARA IMPRESSÃO DE TELA (IDÊNTICO AO PDF) */}
      <div className="hidden print:block w-[210mm] mx-auto bg-white text-slate-950 font-sans px-[14mm] box-border">
        {(() => {
          const activeUnitLabel =
            !selectedUnitId || selectedUnitId === 'all'
              ? 'Todas as Unidades (Matriz e Filiais)'
              : units.find(u => u.id === selectedUnitId)?.name || selectedUnitId;

          const filtersUsed = [
            coaNatureFilter !== 'all' ? `Natureza: ${coaNatureFilter}` : null,
            coaTypeFilter !== 'all' ? `Tipo: ${coaTypeFilter}` : null,
            coaSchoolOnly ? 'Prioritárias da Escola' : null,
            coaSearch.trim() ? `Busca: "${coaSearch.trim()}"` : null
          ].filter(Boolean);

          const isSimplified = coaPrintMode === 'simplificada';
          const printCoaRows = displayedChartAccounts;

          const docTitle =
            activeTab === 'plano'
              ? isSimplified
                ? 'LISTAGEM SIMPLIFICADA'
                : 'LISTAGEM DO PLANO DE CONTAS'
              : activeTab === 'contas'
              ? 'CAIXAS E CONTAS BANCÁRIAS'
              : 'HISTÓRICOS E LANÇAMENTOS PADRÃO';

          const metaText =
            activeTab === 'plano'
              ? isSimplified
                ? `Plano de Contas (Cód. Reduzido e Descrição) · ${printCoaRows.length} conta(s)`
                : `${filtersUsed.length ? filtersUsed.join(' · ') : 'Listagem completa'} (${printCoaRows.length} conta(s))`
              : activeTab === 'contas'
              ? `Unidade: ${activeUnitLabel} · Total listado: ${filteredFinAccounts.length} conta(s)`
              : `Total listado: ${filteredStandardEntries.length} modelo(s) cadastrado(s)`;

          const colSpan =
            activeTab === 'plano' ? (isSimplified ? 2 : 8) : activeTab === 'contas' ? 8 : 7;

          const totalCurrentBalance = filteredFinAccounts.reduce(
            (sum, acc) =>
              acc.active !== false ? sum + computeAccountBalance(acc, scopedTransactions) : sum,
            0
          );

          return (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <td colSpan={colSpan} className="px-0 pt-[10mm] pb-[2mm]">
                    <StandardReportHeader inst={institution} title={docTitle} filterText={metaText} />
                  </td>
                </tr>
                {activeTab === 'plano' && isSimplified && (
                  <tr className="border-t border-[#0f2c59] border-b-2 border-b-[#0f2c59] text-[8.2pt] italic font-bold text-[#0f172a]">
                    <th className="py-1.5 px-2 w-[26mm] text-center">Cód. Reduzido</th>
                    <th className="py-1.5 px-2">Descrição da Conta</th>
                  </tr>
                )}
                {activeTab === 'plano' && !isSimplified && (
                  <tr className="border-t border-[#0f2c59] border-b-2 border-b-[#0f2c59] text-[7.2pt] italic font-bold text-[#0f172a]">
                    <th className="py-1.5 px-1 w-[26mm]">Código</th>
                    <th className="py-1.5 px-1 w-[13mm] text-center">Reduz.</th>
                    <th className="py-1.5 px-1.5">Descrição da Conta</th>
                    <th className="py-1.5 px-1 w-[9mm] text-center">Nív.</th>
                    <th className="py-1.5 px-1 w-[9mm] text-center">Tipo</th>
                    <th className="py-1.5 px-1 w-[20mm]">Natureza</th>
                    <th className="py-1.5 px-1 w-[10mm] text-center">DRE</th>
                    <th className="py-1.5 px-1 w-[13mm] text-center">Escolar</th>
                  </tr>
                )}
                {activeTab === 'contas' && (
                  <tr className="border-t border-[#0f2c59] border-b-2 border-b-[#0f2c59] text-[7.2pt] italic font-bold text-[#0f172a]">
                    <th className="py-1.5 px-1 w-[12mm] text-center">Orig.</th>
                    <th className="py-1.5 px-1 w-[11mm] text-center">Cód.</th>
                    <th className="py-1.5 px-1.5">Nome da Conta</th>
                    <th className="py-1.5 px-1 w-[28mm]">Categoria</th>
                    <th className="py-1.5 px-1 w-[26mm]">Unidade / Polo</th>
                    <th className="py-1.5 px-1 w-[12mm] text-center">Reduz.</th>
                    <th className="py-1.5 px-1 w-[22mm] text-right">Saldo Inicial</th>
                    <th className="py-1.5 px-1 w-[22mm] text-right">Saldo Atual</th>
                  </tr>
                )}
                {activeTab === 'padroes' && (
                  <tr className="border-t border-[#0f2c59] border-b-2 border-b-[#0f2c59] text-[7.2pt] italic font-bold text-[#0f172a]">
                    <th className="py-1.5 px-1 w-[13mm] text-center">Cód.</th>
                    <th className="py-1.5 px-1.5 w-[44mm]">Nome do Atalho</th>
                    <th className="py-1.5 px-1.5">Histórico Padrão Aplicado</th>
                    <th className="py-1.5 px-1 w-[17mm] text-center">Oper.</th>
                    <th className="py-1.5 px-1 w-[14mm] text-center">Origem</th>
                    <th className="py-1.5 px-1 w-[13mm] text-center">Reduz.</th>
                    <th className="py-1.5 px-1 w-[13mm] text-center">Doc.</th>
                  </tr>
                )}
              </thead>

              <tbody>
                {activeTab === 'plano' &&
                  isSimplified &&
                  (printCoaRows.length === 0 ? (
                    <tr className="border-b border-slate-200">
                      <td colSpan={2} className="py-4 text-center text-[8pt] text-slate-500">
                        Nenhuma conta encontrada para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    printCoaRows.map(acc => (
                      <tr
                        key={acc.id}
                        className="border-b border-slate-200 text-[7.8pt] leading-snug break-inside-avoid"
                      >
                        <td className="py-1 px-2 text-center font-mono font-bold tabular-nums">
                          {acc.reduced_code !== null && acc.reduced_code !== undefined
                            ? acc.reduced_code
                            : '—'}
                        </td>
                        <td className="py-1 px-2 text-slate-950">{acc.name}</td>
                      </tr>
                    ))
                  ))}

                {activeTab === 'plano' &&
                  !isSimplified &&
                  (printCoaRows.length === 0 ? (
                    <tr className="border-b border-slate-200">
                      <td colSpan={8} className="py-4 text-center text-[8pt] text-slate-500">
                        Nenhuma conta encontrada para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    printCoaRows.map(acc => {
                      const isSynth = acc.account_type === 'S';
                      const indentPx = Math.min(4, Math.max(0, Number(acc.level || 1) - 1)) * 7;
                      return (
                        <tr
                          key={acc.id}
                          className={cn(
                            'border-b border-slate-200 text-[6.9pt] leading-snug break-inside-avoid',
                            isSynth && 'bg-slate-50 font-bold text-slate-950'
                          )}
                        >
                          <td className="py-[3px] px-1 font-mono whitespace-nowrap">{acc.code || '—'}</td>
                          <td className="py-[3px] px-1 text-center font-mono tabular-nums">
                            {acc.reduced_code !== null && acc.reduced_code !== undefined
                              ? acc.reduced_code
                              : '—'}
                          </td>
                          <td className="py-[3px] px-1.5" style={{ paddingLeft: `${4 + indentPx}px` }}>
                            {acc.name}
                          </td>
                          <td className="py-[3px] px-1 text-center tabular-nums">{acc.level || ''}</td>
                          <td className="py-[3px] px-1 text-center">{acc.account_type || 'A'}</td>
                          <td className="py-[3px] px-1">{acc.nature || '—'}</td>
                          <td className="py-[3px] px-1 text-center font-mono">{acc.dre_group || '—'}</td>
                          <td className="py-[3px] px-1 text-center">{acc.is_school_default ? 'Sim' : '—'}</td>
                        </tr>
                      );
                    })
                  ))}

                {activeTab === 'contas' &&
                  (filteredFinAccounts.length === 0 ? (
                    <tr className="border-b border-slate-200">
                      <td colSpan={8} className="py-4 text-center text-[8pt] text-slate-500">
                        Nenhuma conta financeira encontrada.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {filteredFinAccounts.map(acc => {
                        const bal = computeAccountBalance(acc, scopedTransactions);
                        const unitName =
                          units.find(u => u.id === acc.unit_id)?.name || acc.unit_id || 'Matriz';
                        return (
                          <tr
                            key={acc.id}
                            className="border-b border-slate-200 text-[7.1pt] leading-snug break-inside-avoid"
                          >
                            <td className="py-1 px-1 text-center font-bold">{acc.origin || 'CAX'}</td>
                            <td className="py-1 px-1 text-center font-mono tabular-nums">{acc.code || '—'}</td>
                            <td className="py-1 px-1.5 font-semibold">
                              {acc.name}
                              {acc.active === false ? ' (Inativa)' : ''}
                            </td>
                            <td className="py-1 px-1">
                              {CATEGORY_LABELS[acc.account_category] || acc.account_category}
                            </td>
                            <td className="py-1 px-1">{unitName}</td>
                            <td className="py-1 px-1 text-center font-mono tabular-nums">
                              {acc.chart_account_reduced_code || '—'}
                            </td>
                            <td className="py-1 px-1 text-right tabular-nums">
                              {formatLedgerNumber(acc.initial_balance || 0)}
                            </td>
                            <td className="py-1 px-1 text-right tabular-nums font-bold">
                              {formatLedgerNumber(bal)}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="border-t border-slate-900 border-b-2 border-b-slate-900 text-[7.6pt] font-bold">
                        <td colSpan={7} className="py-1.5 px-1 text-right">
                          TOTAL ATIVO:
                        </td>
                        <td className="py-1.5 px-1 text-right tabular-nums">
                          {formatLedgerNumber(totalCurrentBalance)}
                        </td>
                      </tr>
                    </>
                  ))}

                {activeTab === 'padroes' &&
                  (filteredStandardEntries.length === 0 ? (
                    <tr className="border-b border-slate-200">
                      <td colSpan={7} className="py-4 text-center text-[8pt] text-slate-500">
                        Nenhum histórico padrão cadastrado.
                      </td>
                    </tr>
                  ) : (
                    filteredStandardEntries.map(entry => (
                      <tr
                        key={entry.id}
                        className="border-b border-slate-200 text-[7pt] leading-snug break-inside-avoid"
                      >
                        <td className="py-1 px-1 text-center font-mono font-bold">{entry.code || '—'}</td>
                        <td className="py-1 px-1.5 font-semibold">{entry.name || '—'}</td>
                        <td className="py-1 px-1.5">{entry.history_template || '—'}</td>
                        <td className="py-1 px-1 text-center uppercase">{entry.direction || '—'}</td>
                        <td className="py-1 px-1 text-center">{entry.default_origin || 'AMBOS'}</td>
                        <td className="py-1 px-1 text-center font-mono tabular-nums">
                          {entry.chart_reduced_code !== null && entry.chart_reduced_code !== undefined
                            ? entry.chart_reduced_code
                            : '—'}
                        </td>
                        <td className="py-1 px-1 text-center font-mono">{entry.default_doc_type || '—'}</td>
                      </tr>
                    ))
                  ))}
              </tbody>

              <tfoot className="printable-footer-group print:table-footer-group">
                <tr>
                  <td colSpan={colSpan} className="p-0 border-none" aria-hidden="true">
                    <div className="h-[24mm]" aria-hidden="true" />
                  </td>
                </tr>
              </tfoot>
            </table>
          );
        })()}
        <div className="print:fixed print:bottom-0 print:left-0 print:right-0 bg-white px-[14mm] pb-[8mm] pt-[2mm] box-border">
          <StandardReportFooter inst={institution} hidePagination />
        </div>
      </div>

      {notice && (
        <div
          className={cn(
            'p-3 rounded-xl border flex items-center justify-between gap-3 text-xs font-bold print:hidden',
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          )}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{notice.message}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="p-1 hover:opacity-70 cursor-pointer">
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

      {/* Abas Principais (largura total, sem botões competindo) */}
      <div className="bg-white rounded-xl border border-slate-200 p-1.5 flex flex-wrap items-center gap-1.5 print:hidden">
        <button
          type="button"
          onClick={() => setActiveTab('plano')}
          className={cn(
            'px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap',
            activeTab === 'plano'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          )}
        >
          <Layers size={14} />
          <span>Plano de Contas ({chartAccounts.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('contas')}
          className={cn(
            'px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap',
            activeTab === 'contas'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          )}
        >
          <Landmark size={14} />
          <span>Caixas e Bancos ({scopedFinAccounts.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('padroes')}
          className={cn(
            'px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap',
            activeTab === 'padroes'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          )}
        >
          <Tag size={14} />
          <span>Históricos Padrão ({standardEntries.length})</span>
        </button>
      </div>

      {/* Barra de Comandos Contextual da Aba Ativa (Cadastro à esquerda • Impressão/PDF à direita) */}
      <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'plano' && (
              <>
                <button
                  type="button"
                  onClick={openNewCoaModal}
                  className={cn('px-3.5 py-1.5 text-xs font-bold', SYS_BTN.new)}
                  title="Cadastrar nova conta contábil analítica ou sintética"
                >
                  <Plus size={14} />
                  <span>Nova Conta</span>
                </button>
                <button
                  type="button"
                  onClick={handleSeedDiocesanChart}
                  disabled={isSeeding}
                  className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
                  title="Importar ou atualizar a estrutura padrão escolar do Plano de Contas"
                >
                  <Download size={14} className="text-blue-600" />
                  <span>{isSeeding ? 'Importando...' : 'Importar Padrão Escolar'}</span>
                </button>
              </>
            )}
            {activeTab === 'contas' && (
              <>
                <button
                  type="button"
                  onClick={() => openNewFinAccModal('CAX')}
                  className={cn('px-3.5 py-1.5 text-xs font-bold', SYS_BTN.new)}
                  title="Cadastrar nova conta de caixa físico (CAX)"
                >
                  <Plus size={14} />
                  <span>Novo Caixa</span>
                </button>
                <button
                  type="button"
                  onClick={() => openNewFinAccModal('BNC')}
                  className={cn('px-3.5 py-1.5 text-xs font-bold', SYS_BTN.new)}
                  title="Cadastrar nova conta bancária, poupança, aplicação ou digital (BNC)"
                >
                  <Plus size={14} />
                  <span>Novo Banco</span>
                </button>
                <button
                  type="button"
                  onClick={handleReconcileAllAccounts}
                  disabled={isSeeding}
                  className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
                  title="Conferir e corrigir contas inconsistentes ou duplicadas entre unidades"
                >
                  <Sparkles size={14} className="text-amber-600" />
                  <span>{isSeeding ? 'Verificando...' : 'Verificar Vínculos'}</span>
                </button>
              </>
            )}
            {activeTab === 'padroes' && (
              <>
                <button
                  type="button"
                  onClick={openNewStdModal}
                  className={cn('px-3.5 py-1.5 text-xs font-bold', SYS_BTN.new)}
                  title="Cadastrar novo modelo de histórico e lançamento padrão"
                >
                  <Plus size={14} />
                  <span>Novo Histórico</span>
                </button>
                <button
                  type="button"
                  onClick={handleSeedTreasurySetup}
                  disabled={isSeeding}
                  className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
                  title="Importar modelos padrão escolares de históricos e lançamentos"
                >
                  <Sparkles size={14} className="text-amber-600" />
                  <span>{isSeeding ? 'Importando...' : 'Importar Padrões'}</span>
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'plano' && (
              <div className="flex items-center gap-1.5 text-xs">
                <FileText size={13} className="text-slate-500" />
                <select
                  value={coaPrintMode}
                  onChange={e => setCoaPrintMode(e.target.value as ChartOfAccountsPrintMode)}
                  title="Selecione o modelo usado ao imprimir ou exportar o PDF do Plano de Contas"
                  className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-700"
                >
                  <option value="detalhada">Modelo: Detalhada</option>
                  <option value="simplificada">Modelo: Simplificada</option>
                </select>
              </div>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              disabled={isLoading}
              className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
              title="Imprimir listagem oficial A4 diretamente pela impressora do navegador"
            >
              <Printer size={14} className="text-slate-700" />
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              onClick={handleExportActiveListingPdf}
              disabled={isExportingPdf || isLoading}
              className={cn('px-3.5 py-1.5 text-xs font-bold', SYS_BTN.printPrimary)}
              title="Gerar e baixar arquivo PDF A4 oficial da listagem exibida"
            >
              <FileDown size={14} />
              <span>{isExportingPdf ? 'Gerando PDF...' : 'Exportar PDF'}</span>
            </button>
          </div>
        </div>

      {/* ABA 1: PLANO DE CONTAS */}
      {activeTab === 'plano' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden print:hidden">
          <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 print:hidden">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={coaSearch}
                onChange={e => setCoaSearch(e.target.value)}
                placeholder="Buscar por código reduzido (ex: 357), código ou nome..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <Filter size={13} className="text-slate-500" />
                <select
                  value={coaNatureFilter}
                  onChange={e => setCoaNatureFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                >
                  <option value="all">Todas as Naturezas</option>
                  {NATURE_OPTIONS.map(n => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>

              <select
                value={coaTypeFilter}
                onChange={e => setCoaTypeFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
              >
                <option value="all">Tipo: Todos (S/A)</option>
                <option value="A">Analíticas (A)</option>
                <option value="S">Sintéticas (S)</option>
              </select>

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={coaSchoolOnly}
                  onChange={e => setCoaSchoolOnly(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Prioritárias da Escola</span>
              </label>

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={coaShowInactive}
                  onChange={e => setCoaShowInactive(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Mostrar Inativas</span>
              </label>
            </div>
          </div>

          {chartAccounts.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Database size={36} className="mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-700">
                Nenhuma conta contábil carregada ainda.
              </p>
              <p className="text-xs text-slate-500 max-w-lg mx-auto">
                Clique abaixo para importar automaticamente a estrutura completa do Plano de Contas Escolar (Ativo, Passivo, Receitas de Cursos/Mensalidades/Eventos, Despesas Gerais/Operacionais e Transferências).
              </p>
              <button
                type="button"
                onClick={handleSeedDiocesanChart}
                disabled={isSeeding}
                className={cn('px-4 py-2 text-xs font-bold mx-auto', SYS_BTN.new)}
              >
                <Download size={14} />
                <span>{isSeeding ? 'Importando...' : 'Importar Plano de Contas Escolar'}</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[65vh] print:max-h-none print:overflow-visible">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 z-10 text-[10px] uppercase tracking-wider text-slate-600 font-bold">
                  {coaPrintMode === 'simplificada' ? (
                    <tr>
                      <th className="py-2.5 px-3 w-32 text-center">Cód. Reduzido</th>
                      <th className="py-2.5 px-3">Descrição da Conta</th>
                      <th className="py-2.5 px-3 w-24 text-right print:hidden">Ações</th>
                    </tr>
                  ) : (
                    <tr>
                      <th className="py-2.5 px-3 w-36">Código</th>
                      <th className="py-2.5 px-2 w-20 text-center">Reduz.</th>
                      <th className="py-2.5 px-3">Descrição da Conta Contábil</th>
                      <th className="py-2.5 px-2 w-14 text-center">Nível</th>
                      <th className="py-2.5 px-2 w-14 text-center">Tipo</th>
                      <th className="py-2.5 px-3 w-28">Natureza</th>
                      <th className="py-2.5 px-2 w-16 text-center">DRE</th>
                      <th className="py-2.5 px-3 w-24 text-right print:hidden">Ações</th>
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedChartAccounts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={coaPrintMode === 'simplificada' ? 3 : 8}
                        className="py-8 text-center text-xs text-slate-500"
                      >
                        Nenhuma conta encontrada para os filtros selecionados.
                      </td>
                    </tr>
                  ) : coaPrintMode === 'simplificada' ? (
                    displayedChartAccounts.map(acc => {
                      const hasReduced = acc.reduced_code !== null && acc.reduced_code !== undefined;
                      return (
                        <tr
                          key={acc.id}
                          className={cn(
                            'hover:bg-blue-50/40 transition-colors',
                            acc.active === false && 'opacity-50'
                          )}
                        >
                          <td className="py-2 px-3 text-center font-mono font-bold tabular-nums">
                            {hasReduced ? (
                              <span className="inline-block px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 text-[11px]">
                                {acc.reduced_code}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900">{acc.name}</td>
                          <td className="py-2 px-3 text-right print:hidden">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditCoaModal(acc)}
                                className={cn('p-1.5', SYS_BTN.editSoft)}
                                title="Editar conta"
                              >
                                <Edit2 size={12} />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCoa(acc)}
                                  className={cn('p-1.5', SYS_BTN.delete)}
                                  title="Excluir conta"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    displayedChartAccounts.map(acc => {
                      const isSynth = acc.account_type === 'S';
                      const hasReduced = acc.reduced_code !== null && acc.reduced_code !== undefined;
                      const indent = Math.max(0, (Number(acc.level || 1) - 1) * 14);
                      return (
                        <tr
                          key={acc.id}
                          className={cn(
                            'hover:bg-blue-50/40 transition-colors',
                            isSynth && 'bg-slate-50/80 font-bold text-slate-900',
                            acc.active === false && 'opacity-50'
                          )}
                        >
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {acc.code}
                          </td>
                          <td className="py-2 px-2 text-center font-mono font-bold tabular-nums">
                            {hasReduced ? (
                              <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 text-[11px]">
                                {acc.reduced_code}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-2" style={{ paddingLeft: `${indent}px` }}>
                              <span className={cn(isSynth ? 'font-bold text-slate-900' : 'text-slate-800')}>
                                {acc.name}
                              </span>
                              {acc.is_school_default && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
                                  Escola
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-2 text-center tabular-nums text-slate-500">
                            {acc.level}
                          </td>
                          <td className="py-2 px-2 text-center">
                            <span
                              className={cn(
                                'px-1.5 py-0.5 rounded text-[10px] font-bold border',
                                isSynth
                                  ? 'bg-slate-200 text-slate-800 border-slate-300'
                                  : 'bg-white text-slate-600 border-slate-200'
                              )}
                            >
                              {acc.account_type}
                            </span>
                          </td>
                          <td className="py-2 px-3">
                            <span className={cn('px-2 py-0.5 rounded text-[10px] font-bold border', natureBadgeColor(acc.nature))}>
                              {acc.nature}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-slate-500">
                            {acc.dre_group || '—'}
                          </td>
                          <td className="py-2 px-3 text-right print:hidden">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditCoaModal(acc)}
                                className={cn('p-1.5', SYS_BTN.editSoft)}
                                title="Editar conta"
                              >
                                <Edit2 size={12} />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCoa(acc)}
                                  className={cn('p-1.5', SYS_BTN.delete)}
                                  title="Excluir conta"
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
          )}
        </div>
      )}

      {/* ABA 2: CAIXAS E CONTAS BANCÁRIAS */}
      {activeTab === 'contas' && (
        <div className="space-y-3 print:hidden">
          {nonStandardFinAccounts.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-amber-900 space-y-0.5">
                <p className="font-bold text-sm">
                  {nonStandardFinAccounts.length} conta(s) inconsistente(s) ou duplicada(s) detectada(s)
                </p>
                <p>
                  Contas encontradas com origem incompatível com a categoria, código duplicado na unidade ou numeração oficial invertida ({nonStandardFinAccounts.map(a => `${a.code} - ${a.name}`).join(', ')}). Clique ao lado para corrigir os vínculos.
                </p>
              </div>
              <button
                type="button"
                onClick={handleReconcileAllAccounts}
                disabled={isSeeding}
                className={cn('px-3.5 py-2 text-xs font-bold shrink-0', SYS_BTN.new)}
              >
                <Sparkles size={14} />
                <span>{isSeeding ? 'Corrigindo...' : 'Corrigir Inconsistências & Vínculos'}</span>
              </button>
            </div>
          )}

          {/* Barra de busca e filtros de Caixas e Bancos */}
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={finSearch}
                onChange={e => setFinSearch(e.target.value)}
                placeholder="Buscar por código, nome da conta, banco ou agência..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <Filter size={13} className="text-slate-500" />
                <select
                  value={finOriginFilter}
                  onChange={e => setFinOriginFilter(e.target.value as 'all' | 'CAX' | 'BNC')}
                  className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                >
                  <option value="all">Origem: Todas</option>
                  <option value="CAX">Caixas (CAX)</option>
                  <option value="BNC">Bancos (BNC)</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={finShowInactive}
                  onChange={e => setFinShowInactive(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Mostrar Inativas</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {scopedFinAccounts.length === 0 ? (
              <div className="col-span-full bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3">
                <Building2 size={36} className="mx-auto text-slate-300" />
                <p className="text-sm font-bold text-slate-700">Nenhuma conta Caixa ou Banco configurada neste polo.</p>
                <button
                  type="button"
                  onClick={handleSeedTreasurySetup}
                  className={cn('px-4 py-2 text-xs font-bold mx-auto', SYS_BTN.new)}
                >
                  <Sparkles size={14} />
                  <span>Criar Caixa e Banco Padrão (Caixa 1/2 • Banco 10/20)</span>
                </button>
              </div>
            ) : filteredFinAccounts.length === 0 ? (
              <div className="col-span-full bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                Nenhuma conta encontrada para os filtros selecionados.
              </div>
            ) : (
            filteredFinAccounts.map(acc => {
              const bal = computeAccountBalance(acc, scopedTransactions);
              const unitName = units.find(u => u.id === acc.unit_id)?.name || acc.unit_id || 'Matriz';
              return (
                <div
                  key={acc.id}
                  className={cn(
                    'bg-white rounded-xl border p-4 flex flex-col justify-between gap-3',
                    acc.active === false ? 'border-slate-200 opacity-60' : 'border-slate-200'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded text-[10px] font-black border',
                            acc.origin === 'CAX'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          )}
                        >
                          {acc.origin} #{acc.code}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                          {CATEGORY_LABELS[acc.account_category] || acc.account_category}
                        </span>
                        {acc.is_default_cash && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            Caixa Padrão
                          </span>
                        )}
                        {acc.is_default_bank && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                            Banco Padrão
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 mt-2">{acc.name}</h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Polo: {unitName}
                        {acc.chart_account_reduced_code ? ` • Reduzido Contábil: ${acc.chart_account_reduced_code}` : ''}
                      </p>
                      {(acc.origin === 'BNC' && (acc.bank_name || acc.agency || acc.account_number)) && (
                        <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                          {[acc.bank_name, acc.agency && `Ag ${acc.agency}`, acc.account_number && `Conta ${acc.account_number}`]
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0 print:hidden">
                      <button
                        type="button"
                        onClick={() => openEditFinAccModal(acc)}
                        className={cn('p-1.5', SYS_BTN.editSoft)}
                        title="Editar conta"
                      >
                        <Edit2 size={13} />
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteFinAcc(acc)}
                          className={cn('p-1.5', SYS_BTN.delete)}
                          title="Excluir conta"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <div>
                      <span className="block text-[10px] font-bold uppercase text-slate-400">Saldo Calculado</span>
                      <span
                        className={cn(
                          'text-lg font-black tabular-nums',
                          bal >= 0 ? 'text-slate-900' : 'text-rose-600'
                        )}
                      >
                        {formatCurrency(bal)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[10px] font-bold uppercase text-slate-400">Saldo Inicial</span>
                      <span className="text-xs font-semibold text-slate-600 tabular-nums">
                        {formatCurrency(acc.initial_balance || 0)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
          </div>
        </div>
      )}

      {/* ABA 3: LANÇAMENTOS E HISTÓRICOS PADRÃO */}
      {activeTab === 'padroes' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden print:hidden">
          <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={stdSearch}
                onChange={e => setStdSearch(e.target.value)}
                placeholder="Buscar por código, nome do atalho, histórico ou reduzido..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <Filter size={13} className="text-slate-500" />
                <select
                  value={stdDirectionFilter}
                  onChange={e =>
                    setStdDirectionFilter(e.target.value as 'all' | 'entrada' | 'saida' | 'ambos')
                  }
                  className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                >
                  <option value="all">Operação: Todas</option>
                  <option value="entrada">Entrada</option>
                  <option value="saida">Saída</option>
                  <option value="ambos">Ambos</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stdShowInactive}
                  onChange={e => setStdShowInactive(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Mostrar Inativos</span>
              </label>
            </div>
          </div>

          {sortedStandardEntries.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Tag size={36} className="mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-700">Nenhum lançamento padrão cadastrado.</p>
              <button
                type="button"
                onClick={handleSeedTreasurySetup}
                className={cn('px-4 py-2 text-xs font-bold mx-auto', SYS_BTN.new)}
              >
                <Sparkles size={14} />
                <span>Importar Modelos da Escola</span>
              </button>
            </div>
          ) : filteredStandardEntries.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Nenhum histórico padrão encontrado para os filtros selecionados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-600 font-bold">
                  <tr>
                    <th className="py-2.5 px-3 w-20">Cód.</th>
                    <th className="py-2.5 px-3">Nome do Atalho</th>
                    <th className="py-2.5 px-3">Histórico Padrão Aplicado</th>
                    <th className="py-2.5 px-2 w-24 text-center">Operação</th>
                    <th className="py-2.5 px-2 w-20 text-center">Origem</th>
                    <th className="py-2.5 px-2 w-20 text-center">Reduzido</th>
                    <th className="py-2.5 px-2 w-20 text-center">Doc.</th>
                    <th className="py-2.5 px-3 w-24 text-right print:hidden">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStandardEntries.map(entry => (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-700">{entry.code}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-900">{entry.name}</td>
                      <td className="py-2.5 px-3 text-slate-600">{entry.history_template}</td>
                      <td className="py-2.5 px-2 text-center">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded text-[10px] font-bold border uppercase',
                            entry.direction === 'entrada'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : entry.direction === 'saida'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-blue-50 text-blue-700 border-blue-200'
                          )}
                        >
                          {entry.direction}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono text-slate-600">{entry.default_origin || 'AMBOS'}</td>
                      <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-800">
                        {entry.chart_reduced_code || '—'}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono text-slate-600">{entry.default_doc_type || '—'}</td>
                      <td className="py-2.5 px-3 text-right print:hidden">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditStdModal(entry)}
                            className={cn('p-1.5', SYS_BTN.editSoft)}
                          >
                            <Edit2 size={12} />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteStd(entry)}
                              className={cn('p-1.5', SYS_BTN.delete)}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL: CONTA CONTÁBIL */}
      {showCoaModal && (
        <div className="fixed inset-0 z-[200] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveCoa} className="bg-white rounded-xl border border-slate-200 w-full max-w-lg overflow-hidden shadow-xl">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">{editingCoa ? 'Editar Conta Contábil' : 'Nova Conta Contábil'}</h3>
              <button type="button" onClick={() => setShowCoaModal(false)} className="text-slate-300 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              {modalError && (
                <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 flex items-start gap-2 font-semibold">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Código Estrutural *</label>
                  <input
                    type="text"
                    required
                    value={coaForm.code}
                    onChange={e => setCoaForm(prev => ({ ...prev, code: e.target.value }))}
                    placeholder="Ex: 3.1.01.001.0017"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Código Reduzido</label>
                  <input
                    type="number"
                    value={coaForm.reduced_code}
                    onChange={e => setCoaForm(prev => ({ ...prev, reduced_code: e.target.value }))}
                    placeholder="Ex: 357"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Descrição da Conta *</label>
                <input
                  type="text"
                  required
                  value={coaForm.name}
                  onChange={e => setCoaForm(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nível (1-5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={coaForm.level}
                    onChange={e => setCoaForm(prev => ({ ...prev, level: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tipo</label>
                  <select
                    value={coaForm.account_type}
                    onChange={e => setCoaForm(prev => ({ ...prev, account_type: e.target.value as ChartAccountType }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="A">A - Analítica</option>
                    <option value="S">S - Sintética</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Grupo DRE</label>
                  <input
                    type="text"
                    value={coaForm.dre_group}
                    onChange={e => setCoaForm(prev => ({ ...prev, dre_group: e.target.value }))}
                    placeholder="10, 50, 51..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Natureza</label>
                  <select
                    value={coaForm.nature}
                    onChange={e => setCoaForm(prev => ({ ...prev, nature: e.target.value as AccountNature }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    {NATURE_OPTIONS.map(n => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Conta Pai</label>
                  <input
                    type="text"
                    value={coaForm.parent_code}
                    onChange={e => setCoaForm(prev => ({ ...prev, parent_code: e.target.value }))}
                    placeholder="Opcional"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="flex items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={coaForm.is_school_default}
                    onChange={e => setCoaForm(prev => ({ ...prev, is_school_default: e.target.checked }))}
                  />
                  <span>Conta prioritária da Escola</span>
                </label>
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={coaForm.active}
                    onChange={e => setCoaForm(prev => ({ ...prev, active: e.target.checked }))}
                  />
                  <span>Ativa</span>
                </label>
              </div>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setShowCoaModal(false)} disabled={isSavingModal} className={cn('px-3.5 py-2 text-xs font-bold', SYS_BTN.cancel)}>
                Cancelar
              </button>
              <button type="submit" disabled={isSavingModal} className={cn('px-4 py-2 text-xs font-bold', SYS_BTN.save)}>
                {isSavingModal ? 'Salvando...' : 'Salvar Conta'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: CONTA CAIXA / BANCO */}
      {showFinAccModal && (
        <div className="fixed inset-0 z-[200] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveFinAcc} className="bg-white rounded-xl border border-slate-200 w-full max-w-xl overflow-hidden shadow-xl">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                {finAccForm.origin === 'CAX' ? <Wallet size={16} /> : <Landmark size={16} />}
                <h3 className="text-sm font-bold">
                  {editingFinAcc
                    ? `Editar ${finAccForm.origin === 'CAX' ? 'Caixa' : 'Conta Bancária'}`
                    : `Cadastrar ${finAccForm.origin === 'CAX' ? 'Novo Caixa (CAX)' : 'Nova Conta Bancária (BNC)'}`}
                </h3>
              </div>
              <button type="button" onClick={() => setShowFinAccModal(false)} className="text-slate-300 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-3.5 text-xs">
              {modalError && (
                <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 flex items-start gap-2 font-semibold">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}
              {/* 1. Origem e Categoria */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Origem da Conta *</label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => handleFinAccOriginChange('CAX')}
                      className={cn(
                        'py-1.5 px-2.5 rounded-md font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer',
                        finAccForm.origin === 'CAX'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-600 hover:bg-white/70'
                      )}
                    >
                      <Wallet size={13} />
                      <span>CAX · Caixa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFinAccOriginChange('BNC')}
                      className={cn(
                        'py-1.5 px-2.5 rounded-md font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer',
                        finAccForm.origin === 'BNC'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-600 hover:bg-white/70'
                      )}
                    >
                      <Landmark size={13} />
                      <span>BNC · Banco</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Categoria *</label>
                  <select
                    value={finAccForm.account_category}
                    onChange={e => handleFinAccCategoryChange(e.target.value as FinancialAccountCategory)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                  >
                    {getCategoriesForOrigin(finAccForm.origin).map(cat => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 2. Código, Nome e Unidade */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-3">
                  <label className="block font-bold text-slate-700 mb-1">Código *</label>
                  <input
                    type="text"
                    required
                    value={finAccForm.code}
                    onChange={e => setFinAccForm(prev => ({ ...prev, code: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block font-bold text-slate-700 mb-1">Nome da Conta *</label>
                  <input
                    type="text"
                    required
                    value={finAccForm.name}
                    onChange={e => setFinAccForm(prev => ({ ...prev, name: e.target.value }))}
                    placeholder={
                      finAccForm.origin === 'CAX'
                        ? 'Ex: CAIXA MATRIZ ou FUNDO FIXO'
                        : 'Ex: BANCO SANTANDER C/C ou POUPANÇA'
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block font-bold text-slate-700 mb-1">Polo / Unidade *</label>
                  <select
                    value={finAccForm.unit_id}
                    onChange={e => handleFinAccUnitChange(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {units.map(u => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 3. Dados Bancários (visível exclusivamente quando Origem = BNC) */}
              {finAccForm.origin === 'BNC' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Instituição / Banco</label>
                    <input
                      type="text"
                      value={finAccForm.bank_name}
                      onChange={e => setFinAccForm(prev => ({ ...prev, bank_name: e.target.value }))}
                      placeholder="Ex: Santander, Itaú, BB"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Agência</label>
                    <input
                      type="text"
                      value={finAccForm.agency}
                      onChange={e => setFinAccForm(prev => ({ ...prev, agency: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Nº da Conta</label>
                    <input
                      type="text"
                      value={finAccForm.account_number}
                      onChange={e => setFinAccForm(prev => ({ ...prev, account_number: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
              )}

              {/* 4. Saldo Inicial, Data Inicial e Vínculo Contábil */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Saldo Inicial (R$)</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-bold text-slate-500">
                      R$
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={finAccForm.initial_balance}
                      onFocus={e => e.currentTarget.select()}
                      onChange={e =>
                        setFinAccForm(prev => ({
                          ...prev,
                          initial_balance: formatBrazilianInputLive(e.target.value, prev.initial_balance)
                        }))
                      }
                      onBlur={() => {
                        const parsed = parseBrazilianCurrency(finAccForm.initial_balance);
                        setFinAccForm(prev => ({
                          ...prev,
                          initial_balance: parsed > 0 ? formatBrazilianMoneyInput(parsed) : '0,00'
                        }));
                      }}
                      className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg font-mono font-bold text-right tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Data Inicial</label>
                  <input
                    type="date"
                    value={finAccForm.initial_date}
                    onChange={e => setFinAccForm(prev => ({ ...prev, initial_date: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Conta Contábil (Ativo)</label>
                  {assetChartOptions.length > 0 ? (
                    <select
                      value={finAccForm.chart_account_reduced_code}
                      onChange={e =>
                        setFinAccForm(prev => ({ ...prev, chart_account_reduced_code: e.target.value }))
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Sem vínculo específico</option>
                      {assetChartOptions.map(c => (
                        <option key={c.id} value={String(c.reduced_code)}>
                          {c.reduced_code} - {c.name}
                        </option>
                      ))}
                      {finAccForm.chart_account_reduced_code &&
                        !assetChartOptions.some(
                          c => String(c.reduced_code) === finAccForm.chart_account_reduced_code
                        ) && (
                          <option value={finAccForm.chart_account_reduced_code}>
                            {finAccForm.chart_account_reduced_code} - Código personalizado
                          </option>
                        )}
                    </select>
                  ) : (
                    <input
                      type="number"
                      value={finAccForm.chart_account_reduced_code}
                      onChange={e =>
                        setFinAccForm(prev => ({ ...prev, chart_account_reduced_code: e.target.value }))
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  )}
                </div>
              </div>

              {/* 5. Opções coerentes com a Origem */}
              <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-slate-100">
                {finAccForm.origin === 'CAX' ? (
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={finAccForm.is_default_cash}
                      onChange={e => setFinAccForm(prev => ({ ...prev, is_default_cash: e.target.checked }))}
                    />
                    <span>Caixa padrão de recebimentos</span>
                  </label>
                ) : (
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={finAccForm.is_default_bank}
                      onChange={e => setFinAccForm(prev => ({ ...prev, is_default_bank: e.target.checked }))}
                    />
                    <span>Banco padrão da unidade</span>
                  </label>
                )}
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={finAccForm.active}
                    onChange={e => setFinAccForm(prev => ({ ...prev, active: e.target.checked }))}
                  />
                  <span>Conta Ativa</span>
                </label>
              </div>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setShowFinAccModal(false)} disabled={isSavingModal} className={cn('px-3.5 py-2 text-xs font-bold', SYS_BTN.cancel)}>
                Cancelar
              </button>
              <button type="submit" disabled={isSavingModal} className={cn('px-4 py-2 text-xs font-bold', SYS_BTN.save)}>
                {isSavingModal ? 'Salvando...' : 'Salvar Conta'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: LANÇAMENTO PADRÃO */}
      {showStdModal && (
        <div className="fixed inset-0 z-[200] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveStd} className="bg-white rounded-xl border border-slate-200 w-full max-w-lg overflow-hidden shadow-xl">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">{editingStd ? 'Editar Lançamento Padrão' : 'Novo Lançamento Padrão'}</h3>
              <button type="button" onClick={() => setShowStdModal(false)} className="text-slate-300 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              {modalError && (
                <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 flex items-start gap-2 font-semibold">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Código *</label>
                  <input
                    type="text"
                    required
                    value={stdForm.code}
                    onChange={e => setStdForm(prev => ({ ...prev, code: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">Nome do Atalho *</label>
                  <input
                    type="text"
                    required
                    value={stdForm.name}
                    onChange={e => setStdForm(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="font-bold text-slate-700">Histórico Padrão *</label>
                  <span
                    className={cn(
                      'text-[11px] font-medium tabular-nums',
                      stdForm.history_template.length >= MAX_HISTORY_TEMPLATE_LENGTH
                        ? 'text-rose-600 font-bold'
                        : stdForm.history_template.length >= MAX_HISTORY_TEMPLATE_LENGTH - 15
                          ? 'text-amber-600 font-bold'
                          : 'text-slate-400'
                    )}
                  >
                    {stdForm.history_template.length}/{MAX_HISTORY_TEMPLATE_LENGTH}
                  </span>
                </div>
                <input
                  type="text"
                  required
                  maxLength={MAX_HISTORY_TEMPLATE_LENGTH}
                  value={stdForm.history_template}
                  onChange={e =>
                    setStdForm(prev => ({
                      ...prev,
                      history_template: e.target.value.slice(0, MAX_HISTORY_TEMPLATE_LENGTH)
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg uppercase"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Operação</label>
                  <select
                    value={stdForm.direction}
                    onChange={e => setStdForm(prev => ({ ...prev, direction: e.target.value as any }))}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="entrada">Entrada</option>
                    <option value="saida">Saída</option>
                    <option value="ambos">Ambos</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Origem</label>
                  <select
                    value={stdForm.default_origin}
                    onChange={e => setStdForm(prev => ({ ...prev, default_origin: e.target.value as any }))}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="AMBOS">AMBOS</option>
                    <option value="CAX">CAX</option>
                    <option value="BNC">BNC</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Cód. Reduzido</label>
                  <input
                    type="number"
                    value={stdForm.chart_reduced_code}
                    onChange={e => setStdForm(prev => ({ ...prev, chart_reduced_code: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tipo Doc.</label>
                  <select
                    value={stdForm.default_doc_type}
                    onChange={e => setStdForm(prev => ({ ...prev, default_doc_type: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="REC">REC</option>
                    <option value="NF">NF</option>
                    <option value="CF">CF</option>
                    <option value="PIX">PIX</option>
                    <option value="DOC">DOC</option>
                    <option value="CHQ">CHQ</option>
                    <option value="BOLETO">BOLETO</option>
                    <option value="OUTROS">OUTROS</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setShowStdModal(false)} disabled={isSavingModal} className={cn('px-3.5 py-2 text-xs font-bold', SYS_BTN.cancel)}>
                Cancelar
              </button>
              <button type="submit" disabled={isSavingModal} className={cn('px-4 py-2 text-xs font-bold', SYS_BTN.save)}>
                {isSavingModal ? 'Salvando...' : 'Salvar Padrão'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
