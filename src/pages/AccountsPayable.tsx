import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Edit2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  AlertCircle
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useUnits } from '../contexts/UnitContext';
import { deleteData, fetchAll, saveData } from '../lib/database';
import { SYS_BTN } from '../lib/buttonStyles';
import {
  cn,
  formatCurrency,
  formatDateForDisplay,
  getTodayLocalYYYYMMDD,
  isValidDateString
} from '../lib/utils';
import { getItemUnitId, isItemInUnit } from '../lib/unitService';
import {
  AccountPayableReceivable,
  ChartOfAccount,
  FinancialAccount
} from '../types';
import {
  checkTreasuryTablesReady,
  normalizeDateKey,
  roundMoney,
  treasuryService
} from '../services/treasuryService';
import { TreasurySchemaBanner } from '../components/TreasurySchemaBanner';

type StatusTab = 'pendentes' | 'proximos30' | 'vencidas' | 'pagas';

export function AccountsPayable() {
  const navigate = useNavigate();
  const { user, canDelete } = useAuth();
  const { selectedUnitId, units } = useUnits();

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [missingTables, setMissingTables] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [items, setItems] = useState<AccountPayableReceivable[]>([]);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [chartAccounts, setChartAccounts] = useState<ChartOfAccount[]>([]);

  const [statusTab, setStatusTab] = useState<StatusTab>('pendentes');
  const [directionFilter, setDirectionFilter] = useState<'all' | 'pagar' | 'receber'>('all');
  const [search, setSearch] = useState('');

  // Modal Criar / Editar
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<AccountPayableReceivable | null>(null);
  const [form, setForm] = useState({
    title: '',
    payee_or_payer: '',
    direction: 'pagar' as 'pagar' | 'receber',
    due_date: getTodayLocalYYYYMMDD(),
    amount: '',
    doc_type: 'BOLETO',
    document_number: '',
    chart_reduced_code: '',
    chart_account_name: '',
    observations: '',
    unit_id: selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz'
  });

  // Modal Baixa / Liquidação
  const [settlingItem, setSettlingItem] = useState<AccountPayableReceivable | null>(null);
  const [settleAccountId, setSettleAccountId] = useState('');
  const [settleDate, setSettleDate] = useState(getTodayLocalYYYYMMDD());

  const showToast = (type: 'success' | 'error', message: string) => {
    setNotice({ type, message });
    setTimeout(() => setNotice(null), 5000);
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const schemaStatus = await checkTreasuryTablesReady([
        'accounts_payable',
        'financial_accounts',
        'chart_of_accounts',
        'financial_transactions'
      ]);
      setMissingTables(schemaStatus.missingTables);
      const missingSet = new Set(schemaStatus.missingTables);

      const [payData, accData, coaData] = await Promise.all([
        missingSet.has('accounts_payable') ? Promise.resolve([]) : fetchAll('accounts_payable').catch(() => []),
        missingSet.has('financial_accounts') ? Promise.resolve([]) : fetchAll('financial_accounts').catch(() => []),
        missingSet.has('chart_of_accounts') ? Promise.resolve([]) : fetchAll('chart_of_accounts').catch(() => [])
      ]);
      setItems((payData as AccountPayableReceivable[]) || []);
      setAccounts((accData as FinancialAccount[]) || []);
      setChartAccounts((coaData as ChartOfAccount[]) || []);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const scopedAccounts = useMemo(() => {
    return accounts
      .filter(a => a.active !== false)
      .filter(a => {
        if (!selectedUnitId || selectedUnitId === 'all') return true;
        return isItemInUnit(getItemUnitId(a) || 'matriz', selectedUnitId, units);
      });
  }, [accounts, selectedUnitId, units]);

  const analyticCharts = useMemo(() => {
    return chartAccounts
      .filter(c => c.active !== false && c.account_type === 'A')
      .sort((a, b) => Number(a.reduced_code || 999999) - Number(b.reduced_code || 999999));
  }, [chartAccounts]);

  const todayKey = getTodayLocalYYYYMMDD();
  const next30Key = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }, []);

  const scopedItems = useMemo(() => {
    return items.filter(it => {
      if (!selectedUnitId || selectedUnitId === 'all') return true;
      return isItemInUnit(getItemUnitId(it) || 'matriz', selectedUnitId, units);
    });
  }, [items, selectedUnitId, units]);

  const summary = useMemo(() => {
    let toPayNext30 = 0;
    let toReceiveNext30 = 0;
    let overduePay = 0;
    let overdueReceive = 0;

    for (const it of scopedItems) {
      if (it.status !== 'pendente') continue;
      const dk = normalizeDateKey(it.due_date);
      const amt = roundMoney(Number(it.amount || 0));
      if (dk < todayKey) {
        if (it.direction === 'pagar') overduePay = roundMoney(overduePay + amt);
        else overdueReceive = roundMoney(overdueReceive + amt);
      } else if (dk <= next30Key) {
        if (it.direction === 'pagar') toPayNext30 = roundMoney(toPayNext30 + amt);
        else toReceiveNext30 = roundMoney(toReceiveNext30 + amt);
      }
    }

    return { toPayNext30, toReceiveNext30, overduePay, overdueReceive };
  }, [scopedItems, todayKey, next30Key]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedItems
      .filter(it => {
        if (directionFilter !== 'all' && it.direction !== directionFilter) return false;
        const dk = normalizeDateKey(it.due_date);
        if (statusTab === 'pendentes' && it.status !== 'pendente') return false;
        if (statusTab === 'pagas' && it.status !== 'pago') return false;
        if (statusTab === 'vencidas' && (it.status !== 'pendente' || dk >= todayKey)) return false;
        if (statusTab === 'proximos30' && (it.status !== 'pendente' || dk < todayKey || dk > next30Key)) return false;
        if (q) {
          const hay = [it.title, it.payee_or_payer, it.document_number, it.chart_account_name, it.chart_reduced_code]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => normalizeDateKey(a.due_date).localeCompare(normalizeDateKey(b.due_date)));
  }, [scopedItems, directionFilter, statusTab, search, todayKey, next30Key]);

  const openNewModal = (defaultDirection: 'pagar' | 'receber' = 'pagar') => {
    setEditingItem(null);
    setForm({
      title: '',
      payee_or_payer: '',
      direction: defaultDirection,
      due_date: getTodayLocalYYYYMMDD(),
      amount: '',
      doc_type: 'BOLETO',
      document_number: '',
      chart_reduced_code: defaultDirection === 'receber' ? '357' : '532',
      chart_account_name: defaultDirection === 'receber' ? 'Contribuição Cursos e encontros' : 'TERCEIROS',
      observations: '',
      unit_id: selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz'
    });
    setShowModal(true);
  };

  const openEditModal = (it: AccountPayableReceivable) => {
    setEditingItem(it);
    setForm({
      title: it.title || '',
      payee_or_payer: it.payee_or_payer || '',
      direction: it.direction || 'pagar',
      due_date: normalizeDateKey(it.due_date) || getTodayLocalYYYYMMDD(),
      amount: String(it.amount ?? ''),
      doc_type: it.doc_type || 'BOLETO',
      document_number: it.document_number || '',
      chart_reduced_code:
        it.chart_reduced_code !== null && it.chart_reduced_code !== undefined ? String(it.chart_reduced_code) : '',
      chart_account_name: it.chart_account_name || '',
      observations: it.observations || '',
      unit_id: it.unit_id || 'matriz'
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.payee_or_payer.trim()) {
      showToast('error', 'Informe a descrição e o favorecido/pagador.');
      return;
    }
    if (!isValidDateString(form.due_date)) {
      showToast('error', 'Data de vencimento inválida.');
      return;
    }
    const amt = roundMoney(Number(String(form.amount).replace(',', '.')) || 0);
    if (amt <= 0) {
      showToast('error', 'Informe um valor maior que zero.');
      return;
    }

    const redNum = form.chart_reduced_code.trim() ? Number(form.chart_reduced_code.trim()) : null;
    const chartMatch =
      redNum !== null ? analyticCharts.find(c => Number(c.reduced_code) === redNum) : undefined;

    const now = new Date().toISOString();
    const id = editingItem?.id || crypto.randomUUID();
    const payload: AccountPayableReceivable = {
      id,
      title: form.title.trim(),
      payee_or_payer: form.payee_or_payer.trim(),
      direction: form.direction,
      due_date: form.due_date,
      payment_date: editingItem?.payment_date || null,
      amount: amt,
      status: editingItem?.status || 'pendente',
      doc_type: form.doc_type,
      document_number: form.document_number.trim() || undefined,
      chart_account_id: chartMatch?.id || null,
      chart_reduced_code: redNum,
      chart_account_name: chartMatch?.name || form.chart_account_name.trim() || undefined,
      financial_account_id: editingItem?.financial_account_id || null,
      linked_transaction_id: editingItem?.linked_transaction_id || null,
      observations: form.observations.trim() || undefined,
      unit_id: form.unit_id || 'matriz',
      user_id: user?.uid || '',
      created_at: editingItem?.created_at || now,
      updated_at: now
    };

    setIsSaving(true);
    try {
      await saveData('accounts_payable', id, payload);
      setShowModal(false);
      await loadData();
      showToast('success', editingItem ? 'Previsão atualizada!' : 'Conta cadastrada com sucesso!');
    } catch (err: any) {
      showToast('error', 'Erro ao salvar registro: ' + (err?.message || ''));
    } finally {
      setIsSaving(false);
    }
  };

  const openSettleModal = (it: AccountPayableReceivable) => {
    setSettlingItem(it);
    const defaultAcc =
      scopedAccounts.find(a => a.is_default_cash) ||
      scopedAccounts.find(a => a.is_default_bank) ||
      scopedAccounts[0];
    setSettleAccountId(defaultAcc?.id || '');
    setSettleDate(getTodayLocalYYYYMMDD());
  };

  const handleConfirmSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlingItem) return;
    const acc = scopedAccounts.find(a => a.id === settleAccountId);
    if (!acc) {
      showToast('error', 'Selecione a conta Caixa ou Banco para efetuar a baixa.');
      return;
    }
    if (!isValidDateString(settleDate)) {
      showToast('error', 'Data de pagamento inválida.');
      return;
    }

    setIsSaving(true);
    try {
      await treasuryService.settlePayableToTreasury({
        payable: settlingItem,
        account: acc,
        paymentDate: settleDate,
        userId: user?.uid
      });
      setSettlingItem(null);
      await loadData();
      showToast('success', `Baixa efetuada e lançada automaticamente na conta ${acc.name}!`);
    } catch (err: any) {
      showToast('error', 'Erro ao baixar título: ' + (err?.message || ''));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteItem = async (it: AccountPayableReceivable) => {
    if (!canDelete) return;
    try {
      await deleteData('accounts_payable', it.id);
      await loadData();
      showToast('success', 'Registro excluído.');
    } catch (err: any) {
      showToast('error', 'Erro ao excluir registro: ' + (err?.message || ''));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        icon={CalendarClock}
        title="Contas a Pagar & Previsões Financeiras"
        description="Agenda de obrigações a pagar, previsões a receber e baixa integrada ao Caixa/Banco"
        badge="Previsões 30d"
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
          onClick={() => openNewModal('receber')}
          className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
        >
          <TrendingUp size={14} className="text-emerald-600" />
          <span>Nova Previsão a Receber</span>
        </button>
        <button
          type="button"
          onClick={() => openNewModal('pagar')}
          className={cn('px-3.5 py-1.5 text-xs font-bold', SYS_BTN.new)}
        >
          <Plus size={14} />
          <span>Nova Conta a Pagar</span>
        </button>
      </PageHeader>

      {notice && (
        <div
          className={cn(
            'p-3 rounded-xl border flex items-center justify-between gap-3 text-xs font-bold',
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          )}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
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

      {/* CARDS DE PREVISÃO */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-emerald-600 text-white rounded-xl p-4 border border-emerald-500">
          <span className="block text-[10px] font-bold uppercase text-emerald-100">Próximos 30 dias: A Receber</span>
          <span className="text-xl font-black tabular-nums">{formatCurrency(summary.toReceiveNext30)}</span>
        </div>
        <div className="bg-rose-600 text-white rounded-xl p-4 border border-rose-500">
          <span className="block text-[10px] font-bold uppercase text-rose-100">Próximos 30 dias: A Pagar</span>
          <span className="text-xl font-black tabular-nums">{formatCurrency(summary.toPayNext30)}</span>
        </div>
        <div className="bg-white rounded-xl p-4 border border-slate-200">
          <span className="block text-[10px] font-bold uppercase text-amber-700">Vencidas a Receber</span>
          <span className="text-xl font-black text-slate-900 tabular-nums">{formatCurrency(summary.overdueReceive)}</span>
        </div>
        <div className="bg-white rounded-xl p-4 border border-slate-200">
          <span className="block text-[10px] font-bold uppercase text-rose-700">Vencidas a Pagar</span>
          <span className="text-xl font-black text-rose-600 tabular-nums">{formatCurrency(summary.overduePay)}</span>
        </div>
      </div>

      {/* BARRA DE ABAS E FILTROS */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'pendentes', label: 'Em Aberto' },
            { id: 'proximos30', label: 'Próximos 30 dias' },
            { id: 'vencidas', label: 'Vencidas' },
            { id: 'pagas', label: 'Pagas / Baixadas' }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusTab(tab.id as StatusTab)}
              className={cn(
                'px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer whitespace-nowrap',
                statusTab === tab.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar título ou fornecedor..."
              className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg bg-white w-48"
            />
          </div>
          <select
            value={directionFilter}
            onChange={e => setDirectionFilter(e.target.value as any)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
          >
            <option value="all">Todas (Pagar / Receber)</option>
            <option value="pagar">Somente A Pagar</option>
            <option value="receber">Somente A Receber</option>
          </select>
          <button type="button" onClick={loadData} className={cn('px-2.5 py-1.5 font-bold', SYS_BTN.doc)}>
            <RefreshCw size={13} className={cn(isLoading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* LISTAGEM */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-600 font-bold">
              <tr>
                <th className="py-2.5 px-3 w-24">Vencimento</th>
                <th className="py-2.5 px-2 w-24 text-center">Tipo</th>
                <th className="py-2.5 px-3">Descrição / Título</th>
                <th className="py-2.5 px-3">Favorecido / Pagador</th>
                <th className="py-2.5 px-2 w-20 text-center">Reduz.</th>
                <th className="py-2.5 px-3 w-28 text-right">Valor</th>
                <th className="py-2.5 px-2 w-24 text-center">Situação</th>
                <th className="py-2.5 px-3 w-36 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Nenhum registro encontrado nesta visão.
                  </td>
                </tr>
              ) : (
                filteredItems.map(it => {
                  const isOverdue = it.status === 'pendente' && normalizeDateKey(it.due_date) < todayKey;
                  return (
                    <tr key={it.id} className="hover:bg-slate-50">
                      <td
                        className={cn(
                          'py-2.5 px-3 font-mono whitespace-nowrap font-bold',
                          isOverdue ? 'text-rose-600' : 'text-slate-700'
                        )}
                      >
                        {formatDateForDisplay(it.due_date)}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded text-[10px] font-bold border uppercase inline-flex items-center gap-1',
                            it.direction === 'receber'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          )}
                        >
                          {it.direction === 'receber' ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
                          {it.direction === 'receber' ? 'Receber' : 'Pagar'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{it.title}</div>
                        {it.document_number && (
                          <div className="text-[10px] text-slate-500 font-mono">Doc: {it.document_number}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{it.payee_or_payer}</td>
                      <td className="py-2.5 px-2 text-center font-mono text-slate-600">
                        {it.chart_reduced_code || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-black tabular-nums text-slate-900">
                        {formatCurrency(it.amount)}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        {it.status === 'pago' ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            Baixada
                          </span>
                        ) : isOverdue ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            Vencida
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            Em Aberto
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {it.status === 'pendente' && (
                            <button
                              type="button"
                              onClick={() => openSettleModal(it)}
                              className={cn('px-2.5 py-1 text-[11px] font-bold', SYS_BTN.new)}
                              title="Baixar título e lançar automaticamente no Caixa/Banco"
                            >
                              <CreditCard size={12} />
                              <span>Baixar</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(it)}
                            className={cn('p-1.5', SYS_BTN.editSoft)}
                            title="Editar"
                          >
                            <Edit2 size={12} />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(it)}
                              className={cn('p-1.5', SYS_BTN.delete)}
                              title="Excluir"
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
      </div>

      {/* MODAL CADASTRO / EDIÇÃO */}
      {showModal && (
        <div className="fixed inset-0 z-[200] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 w-full max-w-lg overflow-hidden shadow-xl">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">{editingItem ? 'Editar Previsão / Título' : 'Nova Conta / Previsão'}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-300 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tipo</label>
                  <select
                    value={form.direction}
                    onChange={e => setForm(prev => ({ ...prev, direction: e.target.value as any }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold"
                  >
                    <option value="pagar">Conta a Pagar (Saída)</option>
                    <option value="receber">Previsão a Receber (Entrada)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Vencimento *</label>
                  <input
                    type="date"
                    required
                    value={form.due_date}
                    onChange={e => setForm(prev => ({ ...prev, due_date: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Descrição do Compromisso *</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={e => setForm(prev => ({ ...prev, title: e.target.value }))}
                  placeholder="Ex: Conta de Energia / Apostilas Teologia / Taxa Diocesana"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Favorecido / Pagador *</label>
                  <input
                    type="text"
                    required
                    value={form.payee_or_payer}
                    onChange={e => setForm(prev => ({ ...prev, payee_or_payer: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Valor (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={form.amount}
                    onChange={e => setForm(prev => ({ ...prev, amount: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold text-right"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Cód. Reduzido</label>
                  <input
                    type="number"
                    value={form.chart_reduced_code}
                    onChange={e => {
                      const v = e.target.value;
                      const m = analyticCharts.find(c => String(c.reduced_code) === v);
                      setForm(prev => ({
                        ...prev,
                        chart_reduced_code: v,
                        chart_account_name: m?.name || prev.chart_account_name
                      }));
                    }}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">Conta Contábil</label>
                  <input
                    type="text"
                    value={form.chart_account_name}
                    onChange={e => setForm(prev => ({ ...prev, chart_account_name: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nº Documento / Boleto</label>
                  <input
                    type="text"
                    value={form.document_number}
                    onChange={e => setForm(prev => ({ ...prev, document_number: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Polo / Unidade</label>
                  <select
                    value={form.unit_id}
                    onChange={e => setForm(prev => ({ ...prev, unit_id: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    {units.map(u => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setShowModal(false)} className={cn('px-3.5 py-2 text-xs font-bold', SYS_BTN.cancel)}>
                Cancelar
              </button>
              <button type="submit" disabled={isSaving} className={cn('px-4 py-2 text-xs font-bold', SYS_BTN.save)}>
                {isSaving ? 'Salvando...' : 'Salvar Previsão'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL DE BAIXA / LIQUIDAÇÃO INTEGRADA */}
      {settlingItem && (
        <div className="fixed inset-0 z-[200] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleConfirmSettle} className="bg-white rounded-xl border border-slate-200 w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Baixar / Liquidar Título na Tesouraria</h3>
              <button type="button" onClick={() => setSettlingItem(null)} className="text-slate-300 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <p className="font-bold text-slate-900">{settlingItem.title}</p>
                <p className="text-slate-600">{settlingItem.payee_or_payer}</p>
                <p className="text-base font-black text-slate-900 tabular-nums">{formatCurrency(settlingItem.amount)}</p>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Conta de Origem/Destino (Caixa ou Banco) *</label>
                <select
                  required
                  value={settleAccountId}
                  onChange={e => setSettleAccountId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
                >
                  <option value="">Selecione a conta...</option>
                  {scopedAccounts.map(acc => (
                    <option key={acc.id} value={acc.id}>
                      [{acc.origin}] {acc.code} - {acc.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Data Efetiva da Liquidação *</label>
                <input
                  type="date"
                  required
                  value={settleDate}
                  onChange={e => setSettleDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setSettlingItem(null)} className={cn('px-3.5 py-2 text-xs font-bold', SYS_BTN.cancel)}>
                Cancelar
              </button>
              <button type="submit" disabled={isSaving} className={cn('px-4 py-2 text-xs font-bold', SYS_BTN.save)}>
                {isSaving ? 'Baixando...' : 'Confirmar Baixa e Lançar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
