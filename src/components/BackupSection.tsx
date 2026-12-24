import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Database,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileJson,
  RefreshCw,
  Check,
  AlertTriangle,
  Lock,
  Search,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  FolderOpen,
  X,
  HardDriveDownload,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Building2,
  Globe
} from 'lucide-react';
import { cn } from '../lib/utils';
import { fetchAll } from '../lib/database';
import { isSupabaseConfigured } from '../lib/supabase';
import { SYS_BTN } from '../lib/buttonStyles';
import { isItemInUnit } from '../lib/unitService';
import { useAuth } from '../contexts/AuthContext';
import { useUnits } from '../contexts/UnitContext';
import {
  BACKUP_COLLECTIONS,
  BACKUP_CATEGORIES,
  BackupCategory,
  BackupUnitScope,
  BackupTargetUnitInfo,
  GeneratedBackupResult,
  ParsedBackupValidation,
  RestoreMode,
  RestoreReport,
  isMatrizUnitId,
  getCollectionsForScope,
  doesRecordMatchUnitScope,
  generateBackupPackage,
  supportsNativeSavePicker,
  saveBackupWithNativePicker,
  triggerFallbackDownload,
  parseAndValidateBackupFile,
  executeParameterizedRestore
} from '../services/backupService';

type BackupType = 'geral' | 'detalhado';

function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatNumber(value: number): string {
  return value.toLocaleString('pt-BR');
}

export function BackupSection() {
  const { isAdmin, profile } = useAuth();
  const { units, selectedUnitId, selectedUnit } = useUnits();

  const isMatrizActive = useMemo(() => isMatrizUnitId(selectedUnitId), [selectedUnitId]);

  // Escopo de unidade/polo: opção Global disponível SOMENTE quando a unidade Matriz estiver ativa
  const [backupScope, setBackupScope] = useState<BackupUnitScope>(() =>
    isMatrizUnitId(selectedUnitId) ? 'global' : 'unit'
  );
  const [backupTargetUnitId, setBackupTargetUnitId] = useState<string>(() => selectedUnitId || 'matriz');

  // Sincroniza escopo ao trocar a unidade no topo do sistema
  useEffect(() => {
    if (!isMatrizActive) {
      setBackupScope('unit');
      setBackupTargetUnitId(selectedUnitId || 'matriz');
    } else if (!backupTargetUnitId) {
      setBackupTargetUnitId('matriz');
    }
  }, [isMatrizActive, selectedUnitId, backupTargetUnitId]);

  const effectiveBackupScope: BackupUnitScope = isMatrizActive ? backupScope : 'unit';

  const effectiveTargetUnit: BackupTargetUnitInfo | null = useMemo(() => {
    if (effectiveBackupScope !== 'unit') return null;
    const idToFind = isMatrizActive ? backupTargetUnitId : selectedUnitId;
    const found =
      units.find(u => u.id === idToFind) ||
      (!isMatrizActive ? selectedUnit : null) ||
      units.find(u => isMatrizUnitId(idToFind) && (u.is_main || isMatrizUnitId(u.id)));
    if (found) {
      return {
        id: found.id,
        code: (found.code || found.id).toUpperCase(),
        name: found.name || found.id
      };
    }
    return {
      id: idToFind || 'matriz',
      code: isMatrizUnitId(idToFind) ? 'MAT' : (idToFind || '').toUpperCase().slice(0, 6),
      name: isMatrizUnitId(idToFind) ? 'Matriz - Itapegica' : idToFind || 'Unidade'
    };
  }, [effectiveBackupScope, isMatrizActive, backupTargetUnitId, selectedUnitId, units, selectedUnit]);

  const scopeCollections = useMemo(
    () => getCollectionsForScope(effectiveBackupScope),
    [effectiveBackupScope]
  );

  // Escopo de tabelas para exportação (modo Seletivo inicia sempre sem pré-seleção)
  const [backupType, setBackupType] = useState<BackupType>('geral');
  const [selectedTables, setSelectedTables] = useState<string[]>([]);
  const [backupSearchTerm, setBackupSearchTerm] = useState('');
  const [backupCategoryFilter, setBackupCategoryFilter] = useState<BackupCategory | 'Todas'>('Todas');
  const [showAllTablesInFull, setShowAllTablesInFull] = useState(false);

  // Refs para o input de arquivo na restauração (evita reabertura acidental ao arrastar/soltar)
  const restoreFileInputRef = useRef<HTMLInputElement | null>(null);
  const justDroppedRef = useRef(false);

  // Mantém selectedTables compatível com o escopo atual sem pré-selecionar todas
  useEffect(() => {
    const allowedIds = new Set(scopeCollections.map(c => c.id));
    setSelectedTables(prev => prev.filter(id => allowedIds.has(id)));
  }, [scopeCollections]);

  // Progresso da geração
  const [isBackupRunning, setIsBackupRunning] = useState(false);
  const [backupProgress, setBackupProgress] = useState({
    percent: 0,
    currentStep: '',
    completedTablesCount: 0,
    totalTablesCount: 0,
    recordsProcessed: 0
  });

  // Modal de salvamento
  const [pendingSaveBackup, setPendingSaveBackup] = useState<GeneratedBackupResult | null>(null);
  const [saveFileNameInput, setSaveFileNameInput] = useState('');
  const [savePickerHint, setSavePickerHint] = useState<string | null>(null);
  const [isSavingFile, setIsSavingFile] = useState(false);

  // Estado da restauração
  const [isRestoreRunning, setIsRestoreRunning] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState({
    percent: 0,
    currentStep: '',
    completedTablesCount: 0,
    totalTablesCount: 0,
    recordsRestored: 0
  });
  const [loadedFileName, setLoadedFileName] = useState<string | null>(null);
  const [parsedValidation, setParsedValidation] = useState<ParsedBackupValidation | null>(null);
  const [selectedRestoreTables, setSelectedRestoreTables] = useState<string[]>([]);
  const [restoreSearchTerm, setRestoreSearchTerm] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Parâmetros de restauração
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('replace');
  const [clearEmptyTablesInReplace, setClearEmptyTablesInReplace] = useState(true);
  const [preserveCurrentAdmin, setPreserveCurrentAdmin] = useState(true);
  const [restoreSystemCaches, setRestoreSystemCaches] = useState(true);
  const [runPostRestoreIntegrity, setRunPostRestoreIntegrity] = useState(true);
  const [confirmReplaceChecked, setConfirmReplaceChecked] = useState(false);
  const [showRestoreOptions, setShowRestoreOptions] = useState(false);
  const [showRestoreTablePicker, setShowRestoreTablePicker] = useState(false);
  const [restoreReport, setRestoreReport] = useState<RestoreReport | null>(null);
  const [showAllReportTables, setShowAllReportTables] = useState(false);

  // Cache local das linhas carregadas para recalcular contagens por polo instantaneamente
  const rawRowsRef = useRef<Record<string, any[]>>({});
  const [countsVersion, setCountsVersion] = useState(0);
  const [countsLoaded, setCountsLoaded] = useState(false);
  const [loadingCounts, setLoadingCounts] = useState(false);
  const [lastCountSync, setLastCountSync] = useState<Date | null>(null);
  const [notification, setNotification] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
    duration?: number;
  } | null>(null);

  useEffect(() => {
    if (!notification) return;
    const ms = notification.duration ?? 6000;
    if (ms <= 0) return;
    const timer = setTimeout(() => setNotification(null), ms);
    return () => clearTimeout(timer);
  }, [notification]);

  const fetchTableRecordsCounts = useCallback(async () => {
    setLoadingCounts(true);
    const cache: Record<string, any[]> = {};
    try {
      await Promise.all(
        BACKUP_COLLECTIONS.map(async (col) => {
          try {
            const list = await fetchAll(col.id, '*', '');
            cache[col.id] = Array.isArray(list) ? list : [];
          } catch {
            cache[col.id] = [];
          }
        })
      );
      rawRowsRef.current = cache;
      setCountsLoaded(true);
      setCountsVersion(v => v + 1);
      setLastCountSync(new Date());
    } catch (err) {
      console.error('Erro ao calcular contagem de registros:', err);
    } finally {
      setLoadingCounts(false);
    }
  }, []);

  useEffect(() => {
    fetchTableRecordsCounts();
  }, [fetchTableRecordsCounts]);

  // Contagens calculadas dinamicamente conforme o escopo (Global vs Unidade/Polo)
  const tableCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const rowsMap = rawRowsRef.current;

    for (const col of scopeCollections) {
      const rows = rowsMap[col.id] || [];
      if (effectiveBackupScope === 'global') {
        counts[col.id] = rows.length;
      } else if (effectiveTargetUnit?.id) {
        if (col.unitScope === 'unit_meta') {
          const matchCount = rows.filter((r: any) =>
            doesRecordMatchUnitScope(col.id, r, effectiveTargetUnit.id, units)
          ).length;
          counts[col.id] = Math.max(matchCount, 1);
        } else {
          counts[col.id] = rows.filter((r: any) =>
            doesRecordMatchUnitScope(col.id, r, effectiveTargetUnit.id, units)
          ).length;
        }
      } else {
        counts[col.id] = 0;
      }
    }

    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countsVersion, scopeCollections, effectiveBackupScope, effectiveTargetUnit, units]);

  const totalScopedRecords = useMemo(
    () => scopeCollections.reduce((sum, col) => sum + (tableCounts[col.id] || 0), 0),
    [scopeCollections, tableCounts]
  );

  const nonEmptyScopedTables = useMemo(
    () => scopeCollections.filter(c => (tableCounts[c.id] || 0) > 0).length,
    [scopeCollections, tableCounts]
  );

  const availableCategories = useMemo(
    () => BACKUP_CATEGORIES.filter(cat => scopeCollections.some(c => c.category === cat)),
    [scopeCollections]
  );

  const categorySummaries = useMemo(() => {
    return availableCategories.map((category) => {
      const cols = scopeCollections.filter(c => c.category === category);
      const records = cols.reduce((sum, col) => sum + (tableCounts[col.id] || 0), 0);
      return {
        category,
        tables: cols.length,
        records
      };
    });
  }, [availableCategories, scopeCollections, tableCounts]);

  const activeSelectedTables = useMemo(
    () =>
      backupType === 'geral'
        ? scopeCollections.map(c => c.id)
        : scopeCollections.map(c => c.id).filter(id => selectedTables.includes(id)),
    [backupType, scopeCollections, selectedTables]
  );

  const selectedLiveRecords = useMemo(
    () => activeSelectedTables.reduce((sum, tid) => sum + (tableCounts[tid] || 0), 0),
    [activeSelectedTables, tableCounts]
  );

  const filteredCollections = useMemo(() => {
    const query = backupSearchTerm.trim().toLowerCase();
    return scopeCollections.filter((c) => {
      const matchesCat = backupCategoryFilter === 'Todas' || c.category === backupCategoryFilter;
      if (!matchesCat) return false;
      if (!query) return true;
      return (
        c.label.toLowerCase().includes(query) ||
        c.category.toLowerCase().includes(query) ||
        c.id.toLowerCase().includes(query)
      );
    });
  }, [scopeCollections, backupSearchTerm, backupCategoryFilter]);

  const selectedRestoreRecordsCount = useMemo(() => {
    if (!parsedValidation) return 0;
    return selectedRestoreTables.reduce((sum, t) => {
      const arr = parsedValidation.manifest.data[t];
      return sum + (Array.isArray(arr) ? arr.length : 0);
    }, 0);
  }, [parsedValidation, selectedRestoreTables]);

  // Bloqueio de segurança por escopo/unidade na restauração
  const restoreScopeBlockMessage = useMemo(() => {
    if (!parsedValidation) return null;
    if (parsedValidation.backupScope === 'global' && !isMatrizActive) {
      return 'Este é um backup global (todas as unidades). Para restaurá-lo, selecione a unidade Matriz no topo do sistema.';
    }
    if (
      parsedValidation.backupScope === 'unit' &&
      parsedValidation.targetUnit?.id &&
      !isMatrizActive &&
      !isItemInUnit(selectedUnitId, parsedValidation.targetUnit.id, units)
    ) {
      return `Este backup pertence à unidade "${parsedValidation.targetUnit.name} (${parsedValidation.targetUnit.code})". Selecione essa unidade ou a Matriz no topo para restaurá-lo.`;
    }
    return null;
  }, [parsedValidation, isMatrizActive, selectedUnitId, units]);

  // Avisos de dependência referencial no modo Substituição
  const dependencyWarnings = useMemo(() => {
    const warnings: string[] = [];
    if (!parsedValidation || restoreMode !== 'replace') return warnings;

    const sel = new Set(selectedRestoreTables);
    if ((sel.has('enrollments') || sel.has('attendances') || sel.has('grades')) && !sel.has('students')) {
      warnings.push('Matrículas, frequência ou notas selecionadas sem "Alunos".');
    }
    if ((sel.has('enrollments') || sel.has('attendances') || sel.has('grades')) && !sel.has('classes')) {
      warnings.push('Matrículas, frequência ou notas selecionadas sem "Turmas".');
    }
    if ((sel.has('assessments') || sel.has('grades')) && !sel.has('subjects')) {
      warnings.push('Avaliações ou notas selecionadas sem "Disciplinas".');
    }
    if (sel.has('classes') && !sel.has('courses')) {
      warnings.push('"Turmas" selecionada sem "Cursos".');
    }
    if (parsedValidation.backupScope === 'global') {
      if (sel.has('parishes') && !sel.has('foraries')) {
        warnings.push('"Paróquias" selecionada sem "Foranias".');
      }
      if (sel.has('clergy_leity') && !sel.has('parishes')) {
        warnings.push('"Clero e Leigos" selecionado sem "Paróquias".');
      }
      if (sel.has('financial_transactions') && (!sel.has('financial_accounts') || !sel.has('chart_of_accounts'))) {
        warnings.push('"Movimentações de Caixa e Banco" selecionada sem "Caixas/Contas" ou "Plano de Contas".');
      }
      if (sel.has('accounts_payable') && !sel.has('chart_of_accounts')) {
        warnings.push('"Contas a Pagar" selecionada sem "Plano de Contas".');
      }
    } else {
      if (sel.has('financial_transactions') && !sel.has('financial_accounts')) {
        warnings.push('"Movimentações de Caixa e Banco" selecionada sem "Caixas e Contas Bancárias".');
      }
    }

    if (clearEmptyTablesInReplace && parsedValidation.backupScope === 'global') {
      const criticalEmpty = ['institution_settings', 'units', 'financial_settings'].filter(
        t => sel.has(t) && Array.isArray(parsedValidation.manifest.data[t]) && parsedValidation.manifest.data[t].length === 0
      );
      if (criticalEmpty.length > 0) {
        const labels = criticalEmpty.map(id => BACKUP_COLLECTIONS.find(c => c.id === id)?.label || id).join(', ');
        warnings.push(`Atenção: ${labels} está(ão) vazia(s) neste backup e serão zeradas se "Zerar tabelas vazias" permanecer ativo.`);
      }
    }

    return warnings;
  }, [parsedValidation, restoreMode, selectedRestoreTables, clearEmptyTablesInReplace]);

  const activeRestoreOptionsCount = useMemo(() => {
    let count = 0;
    const isGlobalFile = !parsedValidation || parsedValidation.backupScope === 'global';
    if (isGlobalFile && preserveCurrentAdmin) count++;
    if (restoreSystemCaches) count++;
    if (isGlobalFile && runPostRestoreIntegrity) count++;
    if (restoreMode === 'replace' && clearEmptyTablesInReplace) count++;
    return count;
  }, [parsedValidation, preserveCurrentAdmin, restoreSystemCaches, runPostRestoreIntegrity, restoreMode, clearEmptyTablesInReplace]);

  const canUseNativePicker = useMemo(() => supportsNativeSavePicker(), []);

  const showToast = (type: 'success' | 'error' | 'info', message: string, duration = 6000) => {
    setNotification({ type, message, duration });
  };

  // AÇÃO: GERAR BACKUP
  const handleRunBackup = async () => {
    if (isBackupRunning) return;

    const tablesToBackup =
      backupType === 'detalhado' ? activeSelectedTables : scopeCollections.map(c => c.id);

    if (tablesToBackup.length === 0) {
      showToast('error', 'Selecione ao menos uma tabela para gerar a cópia.');
      return;
    }

    setIsBackupRunning(true);
    setSavePickerHint(null);
    setBackupProgress({
      percent: 0,
      currentStep: 'Preparando leitura das tabelas...',
      completedTablesCount: 0,
      totalTablesCount: tablesToBackup.length,
      recordsProcessed: 0
    });

    try {
      const result = await generateBackupPackage({
        backupType,
        selectedTables: tablesToBackup,
        scope: effectiveBackupScope,
        targetUnit: effectiveTargetUnit,
        units,
        generatedBy: profile?.email || profile?.name || 'Administrador',
        onProgress: setBackupProgress
      });

      setSaveFileNameInput(result.defaultFileName);
      setPendingSaveBackup(result);
      fetchTableRecordsCounts();
    } catch (error: any) {
      console.error(error);
      showToast('error', `Falha ao gerar backup: ${error?.message || error}`);
    } finally {
      setIsBackupRunning(false);
    }
  };

  const handleSaveUsingNativePicker = async () => {
    if (!pendingSaveBackup || isSavingFile) return;
    setIsSavingFile(true);
    try {
      const targetName = saveFileNameInput.trim() || pendingSaveBackup.defaultFileName;
      const res = await saveBackupWithNativePicker(pendingSaveBackup.blob, targetName);
      if (res.status === 'saved') {
        setPendingSaveBackup(null);
        setSavePickerHint(null);
        showToast(
          'success',
          `Backup salvo em "${res.fileName}" (${formatNumber(pendingSaveBackup.manifest.records_count)} registros em ${pendingSaveBackup.manifest.tables_count} tabelas).`
        );
      } else if (res.status === 'cancelled') {
        setSavePickerHint('Seleção de pasta cancelada. Escolha outro local ou clique em "Baixar na pasta de Downloads".');
      } else {
        setSavePickerHint(
          res.reason ||
            'O navegador não permitiu abrir o seletor de pastas neste ambiente. Nenhum download automático foi feito — clique em "Baixar na pasta de Downloads" se desejar.'
        );
      }
    } finally {
      setIsSavingFile(false);
    }
  };

  const handleSaveDirectDownload = () => {
    if (!pendingSaveBackup) return;
    const targetName = saveFileNameInput.trim() || pendingSaveBackup.defaultFileName;
    const finalName = triggerFallbackDownload(pendingSaveBackup.blob, targetName);
    setPendingSaveBackup(null);
    setSavePickerHint(null);
    showToast(
      'success',
      `Download de "${finalName}" iniciado (${formatNumber(pendingSaveBackup.manifest.records_count)} registros em ${pendingSaveBackup.manifest.tables_count} tabelas).`
    );
  };

  // Drag & drop e seleção de arquivo
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true);
    else if (e.type === 'dragleave') setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    justDroppedRef.current = true;
    setTimeout(() => {
      justDroppedRef.current = false;
    }, 300);
    if (restoreFileInputRef.current) {
      restoreFileInputRef.current.value = '';
      restoreFileInputRef.current.blur();
    }
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      processFile(droppedFile);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) processFile(file);
  };

  const resetRestoreState = () => {
    setParsedValidation(null);
    setLoadedFileName(null);
    setSelectedRestoreTables([]);
    setRestoreSearchTerm('');
    setRestoreError(null);
    setConfirmReplaceChecked(false);
    setRestoreReport(null);
    setShowRestoreTablePicker(false);
    setShowRestoreOptions(false);
    setShowAllReportTables(false);
  };

  const processFile = (file: File) => {
    resetRestoreState();

    if (file.type !== 'application/json' && !file.name.toLowerCase().endsWith('.json')) {
      setRestoreError('Selecione um arquivo de backup no formato .json.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string;
        const validation = await parseAndValidateBackupFile(text);
        setLoadedFileName(file.name);
        setParsedValidation(validation);
        // Em backup por unidade, pré-seleciona apenas tabelas elegíveis (ignora eventuais tabelas globais)
        const preselected =
          validation.backupScope === 'unit'
            ? validation.availableTables.filter(id => {
                const meta = BACKUP_COLLECTIONS.find(c => c.id === id);
                return meta?.unitScope !== 'global';
              })
            : validation.availableTables;
        setSelectedRestoreTables(preselected);
      } catch (e: any) {
        setRestoreError(
          e?.message || 'Não foi possível ler o arquivo selecionado. Verifique se o JSON está íntegro.'
        );
      }
    };
    reader.readAsText(file);
  };

  const handleRunRestore = async () => {
    if (!parsedValidation || isRestoreRunning || restoreScopeBlockMessage) return;

    if (selectedRestoreTables.length === 0) {
      setRestoreError('Selecione ao menos uma tabela para restaurar.');
      return;
    }

    if (restoreMode === 'replace' && !confirmReplaceChecked) {
      setRestoreError('Confirme a substituição limpa antes de iniciar.');
      return;
    }

    setIsRestoreRunning(true);
    setRestoreError(null);
    setRestoreReport(null);
    setRestoreProgress({
      percent: 0,
      currentStep: 'Preparando restauração...',
      completedTablesCount: 0,
      totalTablesCount: selectedRestoreTables.length,
      recordsRestored: 0
    });

    try {
      const report = await executeParameterizedRestore(
        parsedValidation.manifest,
        {
          mode: restoreMode,
          selectedTables: selectedRestoreTables,
          clearEmptyTablesInReplace,
          preserveCurrentAdmin,
          restoreSystemCaches,
          runPostRestoreIntegrity,
          currentAdminProfile: profile,
          activeUnitId: selectedUnitId,
          units
        },
        setRestoreProgress
      );

      setRestoreReport(report);
      setShowAllReportTables(report.totalFailed === 0);
      fetchTableRecordsCounts();

      if (report.totalFailed === 0) {
        showToast(
          'success',
          `Restauração concluída: ${formatNumber(report.totalRecordsRestored)} registros em ${report.totalTablesProcessed} tabelas.`,
          8000
        );
      } else {
        showToast(
          'info',
          `Restauração concluída com ${report.totalFailed} aviso(s). Confira o relatório.`,
          0
        );
      }
    } catch (e: any) {
      console.error(e);
      setRestoreError(`Falha durante a restauração: ${e?.message || e}`);
      showToast('error', 'Ocorreu uma falha durante a restauração.');
    } finally {
      setIsRestoreRunning(false);
    }
  };

  const toggleSelectTable = (id: string) => {
    setSelectedTables(prev => (prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]));
  };

  const toggleSelectCategory = (category: BackupCategory) => {
    const ids = scopeCollections.filter(c => c.category === category).map(c => c.id);
    const allSelected = ids.every(id => selectedTables.includes(id));
    if (allSelected) {
      setSelectedTables(prev => prev.filter(id => !ids.includes(id)));
    } else {
      setSelectedTables(prev => Array.from(new Set([...prev, ...ids])));
    }
  };

  const reportItemsToShow = useMemo(() => {
    if (!restoreReport) return [];
    if (showAllReportTables) return restoreReport.tableResults;
    const withIssues = restoreReport.tableResults.filter(
      tr => tr.failedCount > 0 || tr.warnings.length > 0
    );
    return withIssues.length > 0 ? withIssues : restoreReport.tableResults;
  }, [restoreReport, showAllReportTables]);

  const scopeBadgeLabel =
    effectiveBackupScope === 'global'
      ? 'Global (todas as unidades)'
      : `Unidade: ${effectiveTargetUnit?.name || selectedUnitId}`;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      {/* Notificação */}
      {notification && (
        <div
          className={cn(
            'shrink-0 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-3',
            notification.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : notification.type === 'info'
                ? 'bg-blue-50 text-blue-900 border-blue-200'
                : 'bg-rose-50 text-rose-900 border-rose-200'
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {notification.type === 'success' ? (
              <CheckCircle2 size={17} className="text-emerald-600 shrink-0" />
            ) : notification.type === 'info' ? (
              <ShieldCheck size={17} className="text-blue-600 shrink-0" />
            ) : (
              <AlertCircle size={17} className="text-rose-600 shrink-0" />
            )}
            <span className="leading-snug">{notification.message}</span>
          </div>
          <button
            type="button"
            title="Fechar aviso"
            onClick={() => setNotification(null)}
            className="text-xs font-semibold hover:underline opacity-75 hover:opacity-100 cursor-pointer shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Faixa compacta de resumo do banco */}
      <div className="shrink-0 bg-white rounded-xl border border-slate-200 shadow-xs px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <div>
            <p className="text-xs font-medium text-slate-500">Escopo ativo da cópia</p>
            <p className="text-sm font-bold text-slate-900 leading-tight mt-0.5 flex items-center gap-1.5">
              {effectiveBackupScope === 'global' ? (
                <Globe size={15} className="text-blue-600 shrink-0" />
              ) : (
                <Building2 size={15} className="text-emerald-700 shrink-0" />
              )}
              <span>{scopeBadgeLabel}</span>
            </p>
          </div>
          <div className="hidden sm:block h-8 w-px bg-slate-200" />
          <div>
            <p className="text-xs font-medium text-slate-500">Registros no escopo</p>
            <p className="text-lg font-bold text-slate-900 tabular-nums leading-tight">
              {countsLoaded ? formatNumber(totalScopedRecords) : '—'}
            </p>
          </div>
          <div className="hidden sm:block h-8 w-px bg-slate-200" />
          <div>
            <p className="text-xs font-medium text-slate-500">Tabelas com dados</p>
            <p className="text-lg font-bold text-slate-900 tabular-nums leading-tight">
              {countsLoaded ? `${nonEmptyScopedTables} / ${scopeCollections.length}` : scopeCollections.length}
            </p>
          </div>
          <div className="hidden sm:block h-8 w-px bg-slate-200" />
          <div>
            <p className="text-xs font-medium text-slate-500">Última leitura</p>
            <p className="text-sm font-semibold text-slate-700 tabular-nums leading-tight mt-0.5">
              {!isSupabaseConfigured
                ? 'Sem conexão'
                : loadingCounts && !countsLoaded
                  ? 'Calculando...'
                  : lastCountSync
                    ? lastCountSync.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                    : '—'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchTableRecordsCounts}
          disabled={loadingCounts || isBackupRunning || isRestoreRunning}
          className={cn(SYS_BTN.doc, 'h-9 px-3.5 text-xs font-semibold')}
          title="Recalcular quantidade de registros em todas as tabelas"
        >
          <RefreshCw size={14} className={cn(loadingCounts && 'animate-spin text-blue-600')} />
          <span>{loadingCounts ? 'Atualizando...' : 'Atualizar contagens'}</span>
        </button>
      </div>

      {/* Modal: Escolher destino do backup gerado */}
      {pendingSaveBackup && (
        <div className="fixed inset-0 z-[200] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <FolderOpen size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Salvar cópia de segurança</h3>
                  <p className="text-xs text-slate-500">
                    {pendingSaveBackup.manifest.backup_scope === 'unit' && pendingSaveBackup.manifest.target_unit
                      ? `Unidade: ${pendingSaveBackup.manifest.target_unit.name}`
                      : 'Global — todas as unidades'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                title="Fechar"
                onClick={() => setPendingSaveBackup(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-3 gap-3 bg-slate-50 rounded-xl border border-slate-200/80 p-3.5 text-center">
                <div>
                  <p className="text-[11px] font-medium text-slate-500">Tabelas</p>
                  <p className="text-base font-bold text-slate-900 tabular-nums">
                    {pendingSaveBackup.manifest.tables_count}
                  </p>
                </div>
                <div className="border-x border-slate-200/80">
                  <p className="text-[11px] font-medium text-slate-500">Registros</p>
                  <p className="text-base font-bold text-blue-700 tabular-nums">
                    {formatNumber(pendingSaveBackup.manifest.records_count)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500">Tamanho</p>
                  <p className="text-base font-bold text-slate-900 tabular-nums">
                    {formatBytes(pendingSaveBackup.sizeBytes)}
                  </p>
                </div>
              </div>

              {pendingSaveBackup.manifest.integrity_sha256 && (
                <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50/70 border border-emerald-200/80 rounded-lg px-3 py-2">
                  <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
                  <span className="truncate font-medium">
                    Integridade: <code className="font-mono text-[11px]">{pendingSaveBackup.manifest.integrity_sha256.slice(0, 18)}…</code>
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nome do arquivo
                </label>
                <input
                  type="text"
                  value={saveFileNameInput}
                  onChange={(e) => setSaveFileNameInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg text-xs font-mono text-slate-900 bg-white border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  placeholder="escmin-backup.json"
                />
              </div>

              {savePickerHint && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-2">
                  <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                  <span>{savePickerHint}</span>
                </p>
              )}

              {!canUseNativePicker && !savePickerHint && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-snug">
                  A escolha manual de pasta não é permitida nesta janela embutida. Para escolher o diretório, abra o sistema em uma aba dedicada do Chrome ou Edge — ou clique abaixo para baixar na pasta Downloads.
                </p>
              )}

              <div className="space-y-2 pt-1">
                {canUseNativePicker && (
                  <button
                    type="button"
                    disabled={isSavingFile}
                    onClick={handleSaveUsingNativePicker}
                    className={cn(SYS_BTN.new, 'w-full h-10 text-xs font-semibold')}
                  >
                    {isSavingFile ? <Loader2 size={15} className="animate-spin" /> : <FolderOpen size={15} />}
                    <span>Escolher pasta e salvar</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isSavingFile}
                  onClick={handleSaveDirectDownload}
                  className={cn(
                    canUseNativePicker ? SYS_BTN.doc : SYS_BTN.new,
                    'w-full h-10 text-xs font-semibold'
                  )}
                >
                  <HardDriveDownload size={15} />
                  <span>Baixar na pasta de Downloads</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Duas colunas fixas na viewport: rolagem apenas dentro do formulário em foco */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* ============================================================
            COLUNA 1: CRIAR CÓPIA DE SEGURANÇA
        ============================================================ */}
        <section className="bg-white rounded-xl border border-slate-200 shadow-xs flex flex-col lg:h-full lg:min-h-0 overflow-hidden">
          <div className="shrink-0 px-4 py-3 border-b border-slate-100 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Database size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900">Criar cópia de segurança</h3>
              <p className="text-xs text-slate-500">
                Exportação com verificação SHA-256 — global (somente Matriz) ou por polo
              </p>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col p-4 gap-3">
            {/* Área superior fixa (controles de escopo) */}
            <div className="shrink-0 flex flex-col gap-3">
            {/* Seletor de escopo por unidade/polo */}
            {isMatrizActive ? (
              <div className="space-y-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <label className="block text-xs font-semibold text-slate-700">
                  Abrangência do backup
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBackupScope('global')}
                    className={cn(
                      'px-3 py-2 rounded-lg border text-left transition-all cursor-pointer flex items-center gap-2',
                      backupScope === 'global'
                        ? 'border-blue-600 bg-white text-slate-900 shadow-2xs'
                        : 'border-slate-200 bg-white/60 text-slate-600 hover:border-slate-300'
                    )}
                  >
                    <Globe size={15} className={backupScope === 'global' ? 'text-blue-600' : 'text-slate-400'} />
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-tight">Global</p>
                      <p className="text-[11px] text-slate-500 truncate">Todas as unidades</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBackupScope('unit')}
                    className={cn(
                      'px-3 py-2 rounded-lg border text-left transition-all cursor-pointer flex items-center gap-2',
                      backupScope === 'unit'
                        ? 'border-emerald-600 bg-white text-slate-900 shadow-2xs'
                        : 'border-slate-200 bg-white/60 text-slate-600 hover:border-slate-300'
                    )}
                  >
                    <Building2 size={15} className={backupScope === 'unit' ? 'text-emerald-700' : 'text-slate-400'} />
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-tight">Por unidade</p>
                      <p className="text-[11px] text-slate-500 truncate">Um polo específico</p>
                    </div>
                  </button>
                </div>

                {backupScope === 'unit' && (
                  <div className="pt-0.5">
                    <select
                      aria-label="Selecionar unidade ou polo para backup"
                      value={backupTargetUnitId}
                      onChange={(e) => setBackupTargetUnitId(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                    >
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({(u.code || u.id).toUpperCase()})
                          {u.is_main || isMatrizUnitId(u.id) ? ' — Matriz' : ''}
                          {u.active === false ? ' — Inativa' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80 flex items-start gap-2.5">
                <Building2 size={16} className="text-emerald-700 shrink-0 mt-0.5" />
                <div className="min-w-0 text-xs">
                  <p className="font-bold text-slate-900">
                    Unidade ativa: {effectiveTargetUnit?.name} ({effectiveTargetUnit?.code})
                  </p>
                  <p className="text-slate-600 mt-0.5 leading-snug">
                    Este backup inclui apenas os dados deste polo. A opção global está disponível somente na unidade Matriz.
                  </p>
                </div>
              </div>
            )}

            {/* Switch Completa vs Seletiva */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200/70">
              <button
                type="button"
                onClick={() => setBackupType('geral')}
                className={cn(
                  'h-9 rounded-md text-xs font-semibold transition-all cursor-pointer',
                  backupType === 'geral'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                Completa ({scopeCollections.length} tabelas)
              </button>
              <button
                type="button"
                onClick={() => {
                  setBackupType('detalhado');
                  setSelectedTables([]);
                  setBackupSearchTerm('');
                  setBackupCategoryFilter('Todas');
                }}
                className={cn(
                  'h-9 rounded-md text-xs font-semibold transition-all cursor-pointer',
                  backupType === 'detalhado'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                Seletiva
              </button>
            </div>

            {effectiveBackupScope === 'unit' && (
              <p className="text-[11px] text-slate-500 leading-snug -mt-1">
                Tabelas globais compartilhadas (instituição, taxas financeiras, foranias, paróquias, clero, plano de contas, padrões contábeis e histórico de importações) não entram no backup por polo para manter a integridade das demais unidades.
              </p>
            )}
            </div>

            {/* Área central com rolagem exclusiva desta coluna */}
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1">
            {backupType === 'geral' ? (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                  {categorySummaries.map((cat) => (
                    <div
                      key={cat.category}
                      className="px-3.5 py-2 flex items-center justify-between text-xs hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-slate-800">{cat.category}</span>
                        <span className="text-slate-400 tabular-nums">· {cat.tables} tab.</span>
                      </div>
                      <span
                        className={cn(
                          'font-semibold tabular-nums',
                          cat.records > 0 ? 'text-slate-700' : 'text-slate-400'
                        )}
                      >
                        {countsLoaded ? `${formatNumber(cat.records)} reg.` : '—'}
                      </span>
                    </div>
                  ))}
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setShowAllTablesInFull(v => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
                  >
                    {showAllTablesInFull ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    <span>
                      {showAllTablesInFull
                        ? 'Ocultar lista detalhada'
                        : `Ver todas as ${scopeCollections.length} tabelas incluídas`}
                    </span>
                  </button>

                  {showAllTablesInFull && (
                    <div className="mt-2 rounded-xl border border-slate-200 divide-y divide-slate-100">
                      {scopeCollections.map((col) => {
                        const count = tableCounts[col.id] ?? 0;
                        return (
                          <div
                            key={col.id}
                            className="px-3.5 py-2 flex items-center justify-between text-xs"
                          >
                            <div className="min-w-0 pr-2">
                              <p className="font-medium text-slate-800 truncate">{col.label}</p>
                              <p className="text-[11px] text-slate-400">{col.category}</p>
                            </div>
                            <span
                              className={cn(
                                'tabular-nums font-medium shrink-0',
                                count > 0 ? 'text-slate-700' : 'text-slate-400'
                              )}
                            >
                              {countsLoaded ? formatNumber(count) : '—'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="sticky top-0 z-10 bg-white pb-2 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={backupSearchTerm}
                      onChange={(e) => setBackupSearchTerm(e.target.value)}
                      placeholder="Buscar tabela..."
                      className="w-full h-9 pl-9 pr-3 rounded-lg text-xs bg-white border border-slate-300 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                    />
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setSelectedTables(scopeCollections.map(c => c.id))}
                      className="font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                    >
                      Todas
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setSelectedTables([])}
                      className="font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Limpar
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBackupCategoryFilter('Todas')}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer',
                      backupCategoryFilter === 'Todas'
                        ? 'bg-slate-800 text-white border-slate-800'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                    )}
                  >
                    Todas
                  </button>
                  {availableCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setBackupCategoryFilter(cat)}
                      onDoubleClick={() => toggleSelectCategory(cat)}
                      title="Clique para filtrar; clique duplo para marcar/desmarcar o grupo"
                      className={cn(
                        'px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer',
                        backupCategoryFilter === cat
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                      )}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                </div>

                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {filteredCollections.length === 0 ? (
                    <p className="p-4 text-center text-xs text-slate-400">Nenhuma tabela encontrada.</p>
                  ) : (
                    filteredCollections.map((col) => {
                      const count = tableCounts[col.id] ?? 0;
                      const isChecked = selectedTables.includes(col.id);
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => toggleSelectTable(col.id)}
                          className={cn(
                            'w-full px-3.5 py-2.5 flex items-center justify-between text-left transition-colors cursor-pointer hover:bg-slate-50',
                            isChecked ? 'bg-blue-50/40' : 'opacity-70'
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={cn(
                                'w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors',
                                isChecked
                                  ? 'bg-blue-600 border-blue-600 text-white'
                                  : 'bg-white border-slate-300'
                              )}
                            >
                              {isChecked && <Check size={11} strokeWidth={3} />}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-slate-800 truncate">{col.label}</p>
                              <p className="text-[11px] text-slate-400">{col.category}</p>
                            </div>
                          </div>
                          <span className="text-xs tabular-nums text-slate-600 shrink-0 ml-2">
                            {countsLoaded ? formatNumber(count) : '—'}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
            </div>

            {/* Rodapé fixo */}
            <div className="shrink-0 pt-2.5 space-y-2.5 border-t border-slate-100">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  Escopo:{' '}
                  <strong className="text-slate-900 tabular-nums">
                    {activeSelectedTables.length}
                  </strong>{' '}
                  de {scopeCollections.length} tabelas
                </span>
                <span className="tabular-nums font-semibold text-slate-800">
                  {countsLoaded ? `${formatNumber(selectedLiveRecords)} registros` : 'Calculando...'}
                </span>
              </div>

              {isBackupRunning && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200/80 space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-blue-900 gap-2">
                    <span className="flex items-center gap-2 truncate">
                      <Loader2 size={14} className="animate-spin text-blue-600 shrink-0" />
                      {backupProgress.currentStep}
                    </span>
                    <span className="font-mono font-semibold shrink-0">{backupProgress.percent}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-blue-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all duration-300"
                      style={{ width: `${backupProgress.percent}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-blue-700 tabular-nums">
                    <span>
                      {backupProgress.completedTablesCount} / {backupProgress.totalTablesCount} tabelas
                    </span>
                    <span>{formatNumber(backupProgress.recordsProcessed)} registros lidos</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleRunBackup}
                disabled={isBackupRunning || isRestoreRunning || !isSupabaseConfigured || activeSelectedTables.length === 0}
                className={cn(SYS_BTN.new, 'w-full h-11 text-xs font-semibold')}
              >
                {isBackupRunning ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Gerando cópia ({backupProgress.percent}%)...</span>
                  </>
                ) : (
                  <>
                    <Download size={16} />
                    <span>
                      {effectiveBackupScope === 'global'
                        ? 'Gerar backup global'
                        : `Gerar backup (${effectiveTargetUnit?.code || 'polo'})`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* ============================================================
            COLUNA 2: RESTAURAR BACKUP (.JSON)
        ============================================================ */}
        <section className="bg-white rounded-xl border border-slate-200 shadow-xs flex flex-col lg:h-full lg:min-h-0 overflow-hidden">
          <div className="shrink-0 px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Upload size={18} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Restaurar backup</h3>
                <p className="text-xs text-slate-500">
                  Importa cópias globais (na Matriz) ou isoladas por unidade/polo
                </p>
              </div>
            </div>

            {(parsedValidation || restoreReport) && (
              <button
                type="button"
                disabled={isRestoreRunning}
                onClick={resetRestoreState}
                className={cn(SYS_BTN.doc, 'h-8 px-2.5 text-xs font-medium shrink-0')}
                title="Selecionar outro arquivo"
              >
                <RotateCcw size={13} />
                <span>Trocar</span>
              </button>
            )}
          </div>

          <div className="flex-1 min-h-0 flex flex-col p-4 gap-3">
            {!isAdmin ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-10 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
                <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center">
                  <Lock size={20} />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-slate-900">Restauração restrita</h4>
                  <p className="text-xs text-slate-600 max-w-xs leading-relaxed">
                    Para proteger a integridade dos dados, apenas administradores podem restaurar cópias de segurança. Você continua podendo gerar e baixar cópias normalmente.
                  </p>
                </div>
              </div>
            ) : restoreReport ? (
              <div className="flex-1 min-h-0 flex flex-col gap-3">
                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1 space-y-3">
                <div
                  className={cn(
                    'p-4 rounded-xl border flex items-start gap-3',
                    restoreReport.totalFailed === 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  )}
                >
                  {restoreReport.totalFailed === 0 ? (
                    <CheckCircle2 size={20} className="text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1 min-w-0">
                    <h4 className="text-sm font-bold">
                      {restoreReport.totalFailed === 0
                        ? 'Restauração concluída com sucesso'
                        : 'Restauração concluída com avisos'}
                    </h4>
                    <p className="text-xs leading-relaxed tabular-nums">
                      Escopo:{' '}
                      <strong>
                        {restoreReport.backupScope === 'unit' && restoreReport.targetUnit
                          ? `Unidade ${restoreReport.targetUnit.name}`
                          : 'Global'}
                      </strong>{' '}
                      · Modo:{' '}
                      <strong>{restoreReport.mode === 'replace' ? 'Substituição limpa' : 'Mesclagem'}</strong> ·{' '}
                      <strong>{formatNumber(restoreReport.totalRecordsRestored)}</strong> registros restaurados
                      {restoreReport.mode === 'replace' && (
                        <> · <strong>{formatNumber(restoreReport.totalRecordsDeleted)}</strong> limpos</>
                      )}
                      {restoreReport.totalFailed > 0 && (
                        <> · <strong>{formatNumber(restoreReport.totalFailed)}</strong> falha(s)</>
                      )}
                      {' '}· {(restoreReport.durationMs / 1000).toFixed(1)}s
                    </p>
                    {restoreReport.integrityCheckResult && (
                      <p className="text-xs text-emerald-800 tabular-nums">
                        Integridade: {restoreReport.integrityCheckResult.deletedEnrollments} matrícula(s) órfã(s) removida(s) e{' '}
                        {restoreReport.integrityCheckResult.fixedStudents} vínculo(s) ajustado(s).
                      </p>
                    )}
                  </div>
                </div>

                {restoreReport.globalWarnings.length > 0 && (
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200/80 space-y-1">
                    {restoreReport.globalWarnings.map((w, idx) => (
                      <p key={idx} className="text-xs text-blue-900 leading-snug">
                        • {w}
                      </p>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">
                      Resumo por tabela ({restoreReport.tableResults.length})
                    </span>
                    {restoreReport.totalFailed > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowAllReportTables(v => !v)}
                        className="font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
                      >
                        {showAllReportTables ? 'Mostrar apenas avisos' : 'Mostrar todas'}
                      </button>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                    {reportItemsToShow.map((tr) => (
                      <div key={tr.tableId} className="px-3.5 py-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-800 truncate">{tr.label}</span>
                          <span
                            className={cn(
                              'tabular-nums font-semibold shrink-0',
                              tr.status === 'ok'
                                ? 'text-emerald-700'
                                : tr.status === 'skipped'
                                  ? 'text-slate-400'
                                  : 'text-amber-700'
                            )}
                          >
                            {tr.deletedCount > 0 ? `limpos ${formatNumber(tr.deletedCount)} · ` : ''}
                            {formatNumber(tr.restoredCount)} / {formatNumber(tr.attemptedCount)}
                          </span>
                        </div>
                        {tr.warnings.length > 0 && (
                          <div className="text-[11px] text-amber-800 bg-amber-50/70 rounded px-2 py-1 space-y-0.5">
                            {tr.warnings.map((w, i) => (
                              <div key={i}>{w}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                </div>
                <div className="shrink-0 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="w-full h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
                  >
                    <RefreshCw size={15} />
                    <span>Recarregar sistema e aplicar dados</span>
                  </button>
                </div>
              </div>
            ) : !parsedValidation ? (
              <div className="flex-1 min-h-0 flex flex-col justify-between gap-3">
                <div
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      restoreFileInputRef.current?.click();
                    }
                  }}
                  onDragEnter={handleDrag}
                  onDragOver={handleDrag}
                  onDragLeave={handleDrag}
                  onDrop={handleDrop}
                  onClick={() => {
                    if (justDroppedRef.current) return;
                    restoreFileInputRef.current?.click();
                  }}
                  className={cn(
                    'flex-1 min-h-[200px] rounded-xl border-2 border-dashed flex flex-col items-center justify-center text-center p-6 cursor-pointer transition-colors select-none gap-3',
                    dragActive
                      ? 'border-emerald-500 bg-emerald-50/50'
                      : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
                  )}
                >
                  <input
                    ref={restoreFileInputRef}
                    type="file"
                    id="restore-file-input"
                    title="Selecionar arquivo JSON de backup"
                    className="hidden"
                    accept=".json"
                    onChange={handleFileChange}
                  />
                  <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center shadow-2xs">
                    <FileJson size={24} className="text-emerald-700" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-800">
                      Arraste o arquivo de backup aqui
                    </p>
                    <p className="text-xs text-slate-500">
                      ou clique para escolher um arquivo <strong>.json</strong> (global ou por unidade)
                    </p>
                  </div>
                </div>

                {restoreError && (
                  <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2 text-xs font-medium">
                    <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-600" />
                    <span>{restoreError}</span>
                  </div>
                )}

                <p className="text-xs text-slate-500 flex items-center gap-2 pt-2 border-t border-slate-100">
                  <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
                  <span>
                    {isMatrizActive
                      ? 'Na Matriz você pode restaurar backups globais ou de qualquer unidade/polo.'
                      : `Na unidade ${effectiveTargetUnit?.name || selectedUnitId}, apenas backups deste polo podem ser restaurados.`}
                  </span>
                </p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col gap-3">
                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1 space-y-3">
                {/* Resumo do arquivo */}
                <div
                  className={cn(
                    'p-3.5 rounded-xl border space-y-1.5',
                    parsedValidation.integrityStatus === 'mismatch'
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-emerald-50/60 border-emerald-200/80'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {loadedFileName || 'Arquivo de backup'}
                      </p>
                      <p className="text-[11px] text-slate-600 tabular-nums mt-0.5">
                        {new Date(parsedValidation.manifest.timestamp).toLocaleString('pt-BR')}
                        {parsedValidation.manifest.generated_by && ` · ${parsedValidation.manifest.generated_by}`}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 text-[11px] font-semibold shrink-0',
                        parsedValidation.integrityStatus === 'valid'
                          ? 'text-emerald-700'
                          : parsedValidation.integrityStatus === 'mismatch'
                            ? 'text-amber-800'
                            : 'text-slate-600'
                      )}
                    >
                      {parsedValidation.integrityStatus === 'valid' ? (
                        <>
                          <ShieldCheck size={14} />
                          <span>Íntegro</span>
                        </>
                      ) : parsedValidation.integrityStatus === 'mismatch' ? (
                        <>
                          <ShieldAlert size={14} />
                          <span>Hash alterado</span>
                        </>
                      ) : (
                        <span>Formato legado</span>
                      )}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 flex items-center gap-1.5 font-medium">
                    {parsedValidation.backupScope === 'unit' && parsedValidation.targetUnit ? (
                      <>
                        <Building2 size={13} className="text-emerald-700 shrink-0" />
                        <span>
                          Escopo: <strong>Unidade {parsedValidation.targetUnit.name} ({parsedValidation.targetUnit.code})</strong>
                        </span>
                      </>
                    ) : (
                      <>
                        <Globe size={13} className="text-blue-600 shrink-0" />
                        <span>
                          Escopo: <strong>Global (todas as unidades)</strong>
                        </span>
                      </>
                    )}
                  </p>

                  <p className="text-xs text-slate-700 tabular-nums">
                    <strong>{formatNumber(parsedValidation.totalRecords)}</strong> registros em{' '}
                    <strong>{parsedValidation.availableTables.length}</strong> tabelas
                    {parsedValidation.manifest.backup_type === 'detalhado' ? ' (seletivo)' : ' (completo)'}
                  </p>

                  {parsedValidation.integrityStatus === 'mismatch' && (
                    <p className="text-[11px] text-amber-900 leading-snug pt-0.5">
                      A assinatura SHA-256 não confere com o conteúdo. Este arquivo pode ter sido editado manualmente ou corrompido.
                    </p>
                  )}

                  {parsedValidation.unknownTables.length > 0 && (
                    <p className="text-[11px] text-amber-900 leading-snug">
                      Contém {parsedValidation.unknownTables.length} tabela(s) desconhecida(s) neste schema: {parsedValidation.unknownTables.join(', ')}.
                    </p>
                  )}
                </div>

                {/* Bloqueio de segurança por escopo */}
                {restoreScopeBlockMessage && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2.5 text-xs">
                    <Lock size={16} className="text-amber-700 shrink-0 mt-0.5" />
                    <span className="leading-snug font-medium">{restoreScopeBlockMessage}</span>
                  </div>
                )}

                {/* Modo de restauração */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">Modo de restauração</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRestoreMode('replace');
                        setConfirmReplaceChecked(false);
                      }}
                      className={cn(
                        'p-2.5 rounded-lg border text-left transition-all cursor-pointer',
                        restoreMode === 'replace'
                          ? 'border-emerald-600 bg-emerald-50/70'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      )}
                    >
                      <p className="text-xs font-bold text-slate-900">Substituição limpa</p>
                      <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                        {parsedValidation.backupScope === 'unit' && parsedValidation.targetUnit
                          ? `Limpa somente os dados de ${parsedValidation.targetUnit.name} e recria do arquivo.`
                          : 'Limpa as tabelas escolhidas e recria o estado exato do arquivo.'}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRestoreMode('merge');
                        setConfirmReplaceChecked(false);
                      }}
                      className={cn(
                        'p-2.5 rounded-lg border text-left transition-all cursor-pointer',
                        restoreMode === 'merge'
                          ? 'border-emerald-600 bg-emerald-50/70'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      )}
                    >
                      <p className="text-xs font-bold text-slate-900">Mesclagem</p>
                      <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                        Mantém registros atuais e apenas atualiza ou insere os do arquivo.
                      </p>
                    </button>
                  </div>
                </div>

                {/* Opções avançadas recolhíveis */}
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowRestoreOptions(v => !v)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs bg-slate-50/60 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 font-semibold text-slate-700">
                      <SlidersHorizontal size={13} className="text-slate-500" />
                      Opções avançadas
                      <span className="font-normal text-slate-500 tabular-nums">({activeRestoreOptionsCount} ativas)</span>
                    </span>
                    {showRestoreOptions ? <ChevronUp size={15} className="text-slate-500" /> : <ChevronDown size={15} className="text-slate-500" />}
                  </button>

                  {showRestoreOptions && (
                    <div className="px-3.5 py-3 space-y-2 text-xs text-slate-700 border-t border-slate-200">
                      {parsedValidation.backupScope === 'global' && (
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={preserveCurrentAdmin}
                            onChange={(e) => setPreserveCurrentAdmin(e.target.checked)}
                            className="accent-emerald-700"
                          />
                          <span>Preservar administrador conectado (evita perda de acesso)</span>
                        </label>
                      )}
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={restoreSystemCaches}
                          onChange={(e) => setRestoreSystemCaches(e.target.checked)}
                          className="accent-emerald-700"
                        />
                        <span>
                          {parsedValidation.backupScope === 'unit'
                            ? 'Sincronizar caches e calendários desta unidade'
                            : 'Sincronizar instituição, financeiro, polos e calendários'}
                        </span>
                      </label>
                      {parsedValidation.backupScope === 'global' && (
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={runPostRestoreIntegrity}
                            onChange={(e) => setRunPostRestoreIntegrity(e.target.checked)}
                            className="accent-emerald-700"
                          />
                          <span>Validar e reconciliar vínculos após restaurar</span>
                        </label>
                      )}
                      {restoreMode === 'replace' && (
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={clearEmptyTablesInReplace}
                            onChange={(e) => setClearEmptyTablesInReplace(e.target.checked)}
                            className="accent-emerald-700"
                          />
                          <span>Zerar também tabelas vazias (0 reg.) presentes no arquivo</span>
                        </label>
                      )}
                    </div>
                  )}
                </div>

                {/* Escopo das tabelas recolhível */}
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowRestoreTablePicker(v => !v)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs bg-slate-50/60 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span className="font-semibold text-slate-700 tabular-nums">
                      Tabelas selecionadas: {selectedRestoreTables.length} / {parsedValidation.availableTables.length}
                      <span className="font-normal text-slate-500 ml-1.5">
                        ({formatNumber(selectedRestoreRecordsCount)} reg.)
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                      <span>{showRestoreTablePicker ? 'Fechar' : 'Ajustar'}</span>
                      {showRestoreTablePicker ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </span>
                  </button>

                  {showRestoreTablePicker && (
                    <div className="p-3 border-t border-slate-200 space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={restoreSearchTerm}
                            onChange={(e) => setRestoreSearchTerm(e.target.value)}
                            placeholder="Filtrar tabela..."
                            className="w-full h-8 pl-8 pr-2.5 rounded-lg text-xs bg-white border border-slate-300 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const eligible =
                              parsedValidation.backupScope === 'unit'
                                ? parsedValidation.availableTables.filter(id => {
                                    const meta = BACKUP_COLLECTIONS.find(c => c.id === id);
                                    return meta?.unitScope !== 'global';
                                  })
                                : parsedValidation.availableTables;
                            setSelectedRestoreTables(eligible);
                          }}
                          className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                        >
                          Todas
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() => setSelectedRestoreTables([])}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Limpar
                        </button>
                      </div>

                      <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
                        {parsedValidation.availableTables
                          .filter((tableId) => {
                            const tableMeta = BACKUP_COLLECTIONS.find(c => c.id === tableId);
                            const label = tableMeta?.label || tableId;
                            const q = restoreSearchTerm.trim().toLowerCase();
                            if (!q) return true;
                            return label.toLowerCase().includes(q) || tableId.toLowerCase().includes(q);
                          })
                          .map((tableId) => {
                            const items = parsedValidation.manifest.data[tableId];
                            const count = Array.isArray(items) ? items.length : 0;
                            const tableMeta = BACKUP_COLLECTIONS.find(c => c.id === tableId);
                            const isGlobalInUnitFile =
                              parsedValidation.backupScope === 'unit' && tableMeta?.unitScope === 'global';
                            const isChecked = selectedRestoreTables.includes(tableId);

                            return (
                              <button
                                key={tableId}
                                type="button"
                                disabled={isGlobalInUnitFile}
                                onClick={() =>
                                  setSelectedRestoreTables(prev =>
                                    isChecked ? prev.filter(id => id !== tableId) : [...prev, tableId]
                                  )
                                }
                                className={cn(
                                  'w-full px-3 py-2 flex items-center justify-between text-left transition-colors',
                                  isGlobalInUnitFile
                                    ? 'opacity-45 cursor-not-allowed bg-slate-50'
                                    : isChecked
                                      ? 'cursor-pointer bg-emerald-50/40 hover:bg-slate-50'
                                      : 'cursor-pointer opacity-65 hover:bg-slate-50'
                                )}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={cn(
                                      'w-4 h-4 rounded border flex items-center justify-center shrink-0',
                                      isChecked
                                        ? 'bg-emerald-600 border-emerald-600 text-white'
                                        : 'bg-white border-slate-300'
                                    )}
                                  >
                                    {isChecked && <Check size={11} strokeWidth={3} />}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="text-xs font-medium text-slate-800 truncate">
                                      {tableMeta?.label || tableId}
                                    </p>
                                    <p className="text-[11px] text-slate-400">
                                      {tableMeta?.category || 'Outro'}
                                      {isGlobalInUnitFile ? ' · Protegida (global)' : ''}
                                    </p>
                                  </div>
                                </div>
                                <span className="text-xs tabular-nums text-slate-600 shrink-0 ml-2">
                                  {formatNumber(count)}
                                </span>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Avisos de dependência */}
                {dependencyWarnings.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-1">
                    {dependencyWarnings.map((w, idx) => (
                      <p key={idx} className="text-xs text-amber-900 flex items-start gap-1.5 leading-snug">
                        <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </p>
                    ))}
                  </div>
                )}

                {/* Confirmação de segurança */}
                {restoreMode === 'replace' && !restoreScopeBlockMessage && (
                  <label className="p-3 rounded-xl bg-amber-50/80 border border-amber-300/80 flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={confirmReplaceChecked}
                      onChange={(e) => setConfirmReplaceChecked(e.target.checked)}
                      className="mt-0.5 accent-amber-700"
                    />
                    <span className="text-xs text-amber-950 leading-snug">
                      {parsedValidation.backupScope === 'unit' && parsedValidation.targetUnit ? (
                        <>
                          Entendo que a <strong>substituição limpa</strong> apagará somente os dados da unidade{' '}
                          <strong>{parsedValidation.targetUnit.name}</strong> nas tabelas selecionadas, preservando a Matriz e os demais polos.
                        </>
                      ) : (
                        <>
                          Entendo que a <strong>substituição limpa</strong> apagará os dados atuais das tabelas selecionadas antes de restaurar este arquivo global.
                        </>
                      )}
                    </span>
                  </label>
                )}

                {restoreError && (
                  <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2 text-xs font-medium">
                    <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-600" />
                    <span>{restoreError}</span>
                  </div>
                )}

                </div>
                {/* Progresso e botões fixos */}
                <div className="shrink-0 pt-2.5 space-y-2.5 border-t border-slate-100">
                  {isRestoreRunning && (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                      <div className="flex items-center justify-between text-xs font-medium text-emerald-950 gap-2">
                        <span className="flex items-center gap-2 truncate">
                          <Loader2 size={14} className="animate-spin text-emerald-700 shrink-0" />
                          {restoreProgress.currentStep}
                        </span>
                        <span className="font-mono font-semibold shrink-0">{restoreProgress.percent}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-emerald-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                          style={{ width: `${restoreProgress.percent}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[11px] text-emerald-800 tabular-nums">
                        <span>
                          {restoreProgress.completedTablesCount} / {restoreProgress.totalTablesCount} tabelas
                        </span>
                        <span>{formatNumber(restoreProgress.recordsRestored)} registros gravados</span>
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleRunRestore}
                      disabled={
                        isRestoreRunning ||
                        isBackupRunning ||
                        !isSupabaseConfigured ||
                        Boolean(restoreScopeBlockMessage) ||
                        selectedRestoreTables.length === 0 ||
                        (restoreMode === 'replace' && !confirmReplaceChecked)
                      }
                      className="flex-1 h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed"
                    >
                      {isRestoreRunning ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          <span>Restaurando ({restoreProgress.percent}%)...</span>
                        </>
                      ) : (
                        <>
                          <RefreshCw size={16} />
                          <span>Executar restauração</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isRestoreRunning}
                      onClick={resetRestoreState}
                      className={cn(SYS_BTN.cancel, 'h-11 px-4 text-xs font-semibold')}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
