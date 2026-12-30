import React, { useMemo } from 'react';
import {
  Scroll,
  Search,
  Plus,
  Edit2,
  Trash2,
  Eye,
  Printer,
  RotateCcw,
  Save,
  X,
  Loader2,
  CheckCircle2,
  MapPin,
  Users,
  Church,
  Map as MapIcon,
  User,
  PlusCircle,
  ArrowRight
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Parish, Foraria, ClergyLeity, ClergyRole } from '../../types';
import {
  formatCNPJ,
  formatParishAddress,
  formatPriestName,
  getParishClergy,
  getClergyRoleRank,
  formatClergyRoleLabel
} from '../../types/diocese';
import {
  cn,
  maskPhone,
  maskCNPJ,
  formatDate,
  HISTORICAL_DATE_INPUT_MIN,
  DATE_INPUT_MAX,
  isValidDateString,
  sanitizeDateInput
} from '../../lib/utils';
import { SYS_BTN } from '../../lib/buttonStyles';
import { PageHeader } from '../PageHeader';

export type DioceseManagementTab = 'dashboard' | 'parishes' | 'foranias' | 'clergy';
export type DioceseSortBy = 'name' | 'code' | 'date' | 'cnpj' | 'role';
export type DioceseEntityFilter = 'all' | 'forania' | 'parish' | 'clergy';

interface DioceseManagementViewProps {
  loading: boolean;
  canDelete: boolean;
  activeTab: DioceseManagementTab;
  setActiveTab: (tab: DioceseManagementTab) => void;
  parishes: Parish[];
  foraries: Foraria[];
  clergy: ClergyLeity[];
  filteredItems: any[];
  search: string;
  setSearch: (val: string) => void;
  filterForania: string;
  setFilterForania: (val: string) => void;
  filterParish: string;
  setFilterParish: (val: string) => void;
  filterClergyMember: string;
  setFilterClergyMember: (val: string) => void;
  filterRole: string;
  setFilterRole: (val: string) => void;
  filterEntityType: DioceseEntityFilter;
  setFilterEntityType: (val: DioceseEntityFilter) => void;
  sortBy: DioceseSortBy;
  setSortBy: (val: DioceseSortBy) => void;
  sortOrder: 'asc' | 'desc';
  setSortOrder: (val: 'asc' | 'desc') => void;
  isEditing: boolean;
  setIsEditing: (val: boolean) => void;
  isViewing: boolean;
  setIsViewing: (val: boolean) => void;
  selectedItem: any;
  forariaForm: Partial<Foraria>;
  setForariaForm: React.Dispatch<React.SetStateAction<Partial<Foraria>>>;
  parishForm: Partial<Parish>;
  setParishForm: React.Dispatch<React.SetStateAction<Partial<Parish>>>;
  clergyForm: Partial<ClergyLeity>;
  setClergyForm: React.Dispatch<React.SetStateAction<Partial<ClergyLeity>>>;
  loadingParishCep: boolean;
  parishCepSuccess: boolean;
  handleParishCepChange: (val: string) => void;
  onOpenReports: () => void;
  onAddNew: (forcedTab?: DioceseManagementTab) => void;
  onView: (item: any, itemType?: 'forania' | 'parish' | 'clergy') => void;
  onEdit: (item: any, itemType?: 'forania' | 'parish' | 'clergy') => void;
  onDelete: (item: any, itemType?: 'forania' | 'parish' | 'clergy') => void;
  onSave: (e: React.FormEvent) => void;
  onLinkNewClergyToParish: (parish: Parish) => void;
}

const STANDARD_ROLES: { value: ClergyRole; label: string }[] = [
  { value: 'pároco', label: 'Pároco' },
  { value: 'vigário', label: 'Vigário Paroquial' },
  { value: 'diácono', label: 'Diácono' },
  { value: 'seminarista', label: 'Seminarista' },
  { value: 'leigo formado', label: 'Leigo Formado' }
];

const normalizeText = (s?: string | null) =>
  (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const formatEntityTypeLabel = (type?: string) => {
  if (type === 'forania') return 'Forania';
  if (type === 'parish') return 'Paróquia';
  return 'Clero / Diaconia';
};

const formatClergyAddress = (item: Partial<ClergyLeity>) => {
  const street = [item.address || item.address_street, item.address_number].filter(Boolean).join(', ');
  const cityUf = item.address_city
    ? `${item.address_city}${item.address_state ? `/${item.address_state}` : ''}`
    : '';
  return [street, item.address_complement, item.address_neighborhood, cityUf].filter(Boolean).join(' · ');
};

const formatPhoneDisplay = (item: any) => {
  const primary = (item.phone || '').trim();
  const mobile = (item.phone_mobile || '').trim();
  const whatsapp = (item.phone_whatsapp || '').trim();
  return primary || mobile || whatsapp || '';
};

const isPriestlyRole = (role?: string | null) => {
  const r = normalizeText(role);
  if (!r) return false;
  if (r.includes('diacono') || r.includes('seminarista') || r.includes('leigo')) return false;
  return true;
};

const isDeaconRole = (role?: string | null) => normalizeText(role).includes('diacono');

const labelClass = 'flex items-center h-4 text-[11px] font-medium text-slate-600 leading-none mb-1.5 whitespace-nowrap';
const controlClass =
  'w-full h-9 bg-white border border-slate-300 rounded-md px-2.5 text-[12.5px] font-medium text-slate-800 placeholder:text-slate-400 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200 transition-colors disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed';

const InfoRow = ({
  label,
  value,
  mono = false,
  className
}: {
  label: string;
  value?: React.ReactNode;
  mono?: boolean;
  className?: string;
}) => (
  <div className={cn('py-2.5 border-b border-slate-100 min-w-0', className)}>
    <dt className="text-[11px] font-medium text-slate-500 mb-0.5">{label}</dt>
    <dd className={cn('text-[13px] font-medium text-slate-900 break-words', mono && 'font-mono tabular-nums')}>
      {value || <span className="text-slate-400 font-normal">Não informado</span>}
    </dd>
  </div>
);

export function DioceseManagementView({
  loading,
  canDelete,
  activeTab,
  setActiveTab,
  parishes,
  foraries,
  clergy,
  filteredItems,
  search,
  setSearch,
  filterForania,
  setFilterForania,
  filterParish,
  setFilterParish,
  filterClergyMember,
  setFilterClergyMember,
  filterRole,
  setFilterRole,
  filterEntityType,
  setFilterEntityType,
  sortBy,
  setSortBy,
  sortOrder,
  setSortOrder,
  isEditing,
  setIsEditing,
  isViewing,
  setIsViewing,
  selectedItem,
  forariaForm,
  setForariaForm,
  parishForm,
  setParishForm,
  clergyForm,
  setClergyForm,
  loadingParishCep,
  parishCepSuccess,
  handleParishCepChange,
  onOpenReports,
  onAddNew,
  onView,
  onEdit,
  onDelete,
  onSave,
  onLinkNewClergyToParish
}: DioceseManagementViewProps) {
  // Accurate diocesan summary counts
  const summaryStats = useMemo(() => {
    const priestsCount = clergy.filter(c => isPriestlyRole(c.role)).length;
    const deaconsCount = clergy.filter(c => isDeaconRole(c.role)).length;
    const othersCount = Math.max(0, clergy.length - priestsCount - deaconsCount);
    const unassignedParishesCount = parishes.filter(
      p => !p.forania_id || !foraries.some(f => f.id === p.forania_id)
    ).length;

    return {
      foraniasCount: foraries.length,
      parishesCount: parishes.length,
      unassignedParishesCount,
      priestsCount,
      deaconsCount,
      othersCount,
      totalClergy: clergy.length
    };
  }, [foraries, parishes, clergy]);

  // Pre-computed stats per forania for accurate oversight
  const foraniaRows = useMemo(() => {
    return foraries.map(forania => {
      const fParishes = parishes.filter(p => p.forania_id === forania.id);
      let priests = 0;
      let deacons = 0;
      fParishes.forEach(p => {
        const cData = getParishClergy(p, clergy);
        priests += cData.priests.length;
        deacons += cData.deacons.length;
      });
      return {
        forania,
        parishesCount: fParishes.length,
        priests,
        deacons
      };
    });
  }, [foraries, parishes, clergy]);

  // Available parishes scoped intelligently by selected Forania
  const availableParishes = useMemo(() => {
    const base =
      filterForania && filterForania !== 'all' && filterForania !== 'none'
        ? parishes.filter(p => p.forania_id === filterForania)
        : parishes;
    return base.slice().sort((a, b) => a.name.localeCompare(b.name));
  }, [parishes, filterForania]);

  // Available role options merged from standard list + database records
  const availableRoles = useMemo(() => {
    const map = new Map<string, string>();
    STANDARD_ROLES.forEach(r => map.set(normalizeText(r.value), r.value));
    clergy.forEach(c => {
      const raw = (c.role || '').trim();
      if (!raw) return;
      const key = normalizeText(raw);
      if (!map.has(key)) map.set(key, raw);
    });
    return Array.from(map.values()).sort((a, b) => {
      const rankA = getClergyRoleRank(a);
      const rankB = getClergyRoleRank(b);
      if (rankA !== rankB) return rankA - rankB;
      return a.localeCompare(b);
    });
  }, [clergy]);

  // Sorted clergy options for selects (alphabetical, prioritized neatly)
  const sortedClergyForSelect = useMemo(() => {
    return clergy.slice().sort((a, b) => a.name.localeCompare(b.name));
  }, [clergy]);

  const sortedForariesForSelect = useMemo(() => {
    return foraries.slice().sort((a, b) => {
      const codeA = parseInt(a.code || '9999', 10);
      const codeB = parseInt(b.code || '9999', 10);
      if (!isNaN(codeA) && !isNaN(codeB) && codeA !== codeB) return codeA - codeB;
      return a.name.localeCompare(b.name);
    });
  }, [foraries]);

  const hasActiveFilters = Boolean(
    search.trim() ||
      (filterForania && filterForania !== 'all') ||
      (filterParish && filterParish !== 'all') ||
      (filterClergyMember && filterClergyMember !== 'all') ||
      filterRole ||
      (activeTab === 'dashboard' && filterEntityType !== 'all')
  );

  const clearFilters = () => {
    setSearch('');
    setFilterForania('');
    setFilterParish('');
    setFilterClergyMember('');
    setFilterRole('');
    setFilterEntityType('all');
  };

  const primaryActionLabel =
    activeTab === 'foranias'
      ? 'Nova Forania'
      : activeTab === 'clergy'
      ? 'Novo Membro'
      : 'Nova Paróquia';

  const handleTabChange = (nextTab: DioceseManagementTab) => {
    setActiveTab(nextTab);
    setIsEditing(false);
    setFilterClergyMember('');
    if (nextTab === 'foranias') {
      setFilterForania('');
      setFilterParish('');
      setFilterRole('');
      setSortBy('code');
      setSortOrder('asc');
    } else if (nextTab === 'parishes') {
      setFilterParish('');
      setFilterRole('');
      if (filterForania === 'none' && summaryStats.unassignedParishesCount === 0) {
        setFilterForania('');
      }
      setSortBy('name');
      setSortOrder('asc');
    } else if (nextTab === 'clergy') {
      if (filterForania === 'none') setFilterForania('');
      setSortBy('name');
      setSortOrder('asc');
    } else {
      setFilterEntityType('all');
      setFilterRole('');
      setSortBy('name');
      setSortOrder('asc');
    }
  };

  const jumpToForaniaParishes = (foraniaId: string) => {
    setActiveTab('parishes');
    setSearch('');
    setFilterForania(foraniaId);
    setFilterParish('');
    setFilterRole('');
    setSortBy('name');
    setSortOrder('asc');
  };

  const sortSelectValue = `${sortBy}:${sortOrder}`;
  const handleSortSelectChange = (value: string) => {
    const [nextBy, nextOrder] = value.split(':') as [DioceseSortBy, 'asc' | 'desc'];
    setSortBy(nextBy);
    setSortOrder(nextOrder || 'asc');
  };

  const viewEntityType: 'forania' | 'parish' | 'clergy' =
    selectedItem?._type ||
    (activeTab === 'foranias' ? 'forania' : activeTab === 'clergy' ? 'clergy' : 'parish');

  const formEntityType: 'forania' | 'parish' | 'clergy' =
    activeTab === 'foranias' ? 'forania' : activeTab === 'clergy' ? 'clergy' : 'parish';

  const getItemForaniaName = (item: any) => {
    if (item._type === 'forania') return '—';
    const parish = item._type === 'clergy' ? parishes.find(p => p.id === item.parish_id) : item;
    const fId = parish?.forania_id || item.forania_id;
    const found = foraries.find(f => f.id === fId);
    return found ? found.name : 'Sem forania';
  };

  const renderActions = (item: any, type: 'forania' | 'parish' | 'clergy') => (
    <div className="flex items-center justify-end gap-1">
      <button
        type="button"
        onClick={() => onView(item, type)}
        title={`Visualizar ficha de ${item.name}`}
        className="h-7 w-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:border-slate-300 hover:bg-slate-50 inline-flex items-center justify-center transition-colors cursor-pointer"
      >
        <Eye size={13} />
      </button>
      <button
        type="button"
        onClick={() => onEdit(item, type)}
        title={`Editar ${item.name}`}
        className="h-7 w-7 rounded-md border border-slate-200 bg-white text-indigo-600 hover:text-white hover:bg-indigo-600 hover:border-indigo-600 inline-flex items-center justify-center transition-colors cursor-pointer"
      >
        <Edit2 size={13} />
      </button>
      {canDelete && (
        <button
          type="button"
          onClick={() => onDelete(item, type)}
          title={`Excluir ${item.name}`}
          className="h-7 w-7 rounded-md border border-slate-200 bg-white text-rose-600 hover:text-white hover:bg-rose-600 hover:border-rose-600 inline-flex items-center justify-center transition-colors cursor-pointer"
        >
          <Trash2 size={13} />
        </button>
      )}
    </div>
  );

  // Dashboard without active filters shows clean diocesan overview by forania
  const showDashboardOverview = activeTab === 'dashboard' && !hasActiveFilters;

  const isFoundationDateInvalid =
    Boolean(parishForm.foundation_date) &&
    !isValidDateString(parishForm.foundation_date || '', { minYear: 1500, maxYear: 2100 });

  const selectedClergyParish = parishes.find(p => p.id === clergyForm.parish_id);
  const derivedClergyForania = selectedClergyParish
    ? foraries.find(f => f.id === selectedClergyParish.forania_id)
    : undefined;

  return (
    <div className="max-w-7xl mx-auto space-y-4 pb-12 print:hidden">
      {/* Standardized Page Header */}
      <PageHeader
        title="Gestão da Diocese"
        description="Cadastro central de foranias, paróquias e membros do clero e diaconia."
        icon={Scroll}
      >
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenReports}
            className={cn(SYS_BTN.doc, 'h-9 px-3.5 text-[12px] font-semibold')}
            title="Abrir relatórios e impressão da diocese"
          >
            <Printer size={14} className="text-slate-600 shrink-0" />
            Relatórios
          </button>
          <button
            type="button"
            onClick={() => onAddNew(activeTab)}
            className={cn(SYS_BTN.new, 'h-9 px-4 text-[12px] font-semibold')}
            title={`Cadastrar ${primaryActionLabel.toLowerCase()}`}
          >
            <Plus size={15} className="shrink-0" />
            {primaryActionLabel}
          </button>
        </div>
      </PageHeader>

      {/* Compact Single-Elevation Summary Strip */}
      <div className="bg-white rounded-lg border border-slate-200 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 overflow-hidden">
        <button
          type="button"
          onClick={() => handleTabChange('foranias')}
          className="px-5 py-3.5 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-medium text-slate-500">Foranias</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-semibold text-slate-900 tabular-nums leading-none">
              {summaryStats.foraniasCount}
            </span>
            <span className="text-[11px] text-slate-400">regiões ativas</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            handleTabChange('parishes');
          }}
          className="px-5 py-3.5 text-left hover:bg-slate-50/70 transition-colors cursor-pointer border-l border-slate-100 lg:border-l-0"
        >
          <p className="text-[11px] font-medium text-slate-500">Paróquias</p>
          <div className="mt-1 flex items-baseline gap-2 flex-wrap">
            <span className="text-[22px] font-semibold text-slate-900 tabular-nums leading-none">
              {summaryStats.parishesCount}
            </span>
            {summaryStats.unassignedParishesCount > 0 ? (
              <span className="text-[11px] text-amber-700 font-medium tabular-nums">
                {summaryStats.unassignedParishesCount} sem forania
              </span>
            ) : (
              <span className="text-[11px] text-slate-400">todas vinculadas</span>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('clergy');
            setFilterForania('');
            setFilterParish('');
            setFilterRole('pároco');
            setSortBy('name');
            setSortOrder('asc');
          }}
          className="px-5 py-3.5 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-medium text-slate-500">Padres e Vigários</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-semibold text-slate-900 tabular-nums leading-none">
              {summaryStats.priestsCount}
            </span>
            {summaryStats.othersCount > 0 && (
              <span className="text-[11px] text-slate-400 tabular-nums">
                +{summaryStats.othersCount} outros
              </span>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('clergy');
            setFilterForania('');
            setFilterParish('');
            setFilterRole('diácono');
            setSortBy('name');
            setSortOrder('asc');
          }}
          className="px-5 py-3.5 text-left hover:bg-slate-50/70 transition-colors cursor-pointer border-l border-slate-100 lg:border-l-0"
        >
          <p className="text-[11px] font-medium text-slate-500">Diáconos</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-semibold text-slate-900 tabular-nums leading-none">
              {summaryStats.deaconsCount}
            </span>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {summaryStats.totalClergy} no total
            </span>
          </div>
        </button>
      </div>

      {/* Unified Tabs + Filter Hub Card */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        {/* Clean Navigation Tab Strip */}
        <div className="px-4 border-b border-slate-200 flex items-center justify-between gap-4 overflow-x-auto">
          <nav className="flex items-center gap-1 -mb-px" aria-label="Categorias da Diocese">
            {[
              { id: 'dashboard' as DioceseManagementTab, label: 'Visão Geral', count: undefined },
              { id: 'parishes' as DioceseManagementTab, label: 'Paróquias', count: parishes.length },
              { id: 'foranias' as DioceseManagementTab, label: 'Foranias', count: foraries.length },
              { id: 'clergy' as DioceseManagementTab, label: 'Clero e Diaconia', count: clergy.length }
            ].map(tab => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={cn(
                    'px-3.5 py-3 text-[12.5px] font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer',
                    active
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
                  )}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span className={cn('text-[11px] tabular-nums', active ? 'text-slate-600' : 'text-slate-400')}>
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer py-2"
            >
              <RotateCcw size={12} />
              Limpar filtros
            </button>
          )}
        </div>

        {/* Symmetrical 12-Column Filter Row */}
        <div className="px-4 py-3.5 bg-slate-50/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          {activeTab === 'dashboard' && (
            <>
              <div className="lg:col-span-2 min-w-0">
                <label htmlFor="dio-flt-entity" className={labelClass}>Tipo</label>
                <select
                  id="dio-flt-entity"
                  value={filterEntityType}
                  onChange={e => setFilterEntityType(e.target.value as DioceseEntityFilter)}
                  className={cn(controlClass, 'cursor-pointer')}
                >
                  <option value="all">Todos os registros</option>
                  <option value="forania">Foranias ({foraries.length})</option>
                  <option value="parish">Paróquias ({parishes.length})</option>
                  <option value="clergy">Clero e Diaconia ({clergy.length})</option>
                </select>
              </div>
              <div className="lg:col-span-3 min-w-0">
                <label htmlFor="dio-flt-forania" className={labelClass}>Forania</label>
                <select
                  id="dio-flt-forania"
                  value={filterForania || 'all'}
                  onChange={e => {
                    const val = e.target.value;
                    setFilterForania(val === 'all' ? '' : val);
                    setFilterParish('');
                    setFilterClergyMember('');
                  }}
                  className={cn(controlClass, 'cursor-pointer')}
                >
                  <option value="all">Todas ({foraries.length})</option>
                  {sortedForariesForSelect.map(f => (
                    <option key={f.id} value={f.id}>
                      {f.code ? `${f.code} — ` : ''}{f.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-3 min-w-0">
                <label htmlFor="dio-flt-parish" className={labelClass}>Paróquia</label>
                <select
                  id="dio-flt-parish"
                  value={filterParish || 'all'}
                  onChange={e => {
                    const val = e.target.value;
                    setFilterParish(val === 'all' ? '' : val);
                    if (val !== 'all' && !filterForania) {
                      const p = parishes.find(item => item.id === val);
                      if (p?.forania_id) setFilterForania(p.forania_id);
                    }
                    setFilterClergyMember('');
                  }}
                  className={cn(controlClass, 'cursor-pointer')}
                >
                  <option value="all">Todas ({availableParishes.length})</option>
                  {availableParishes.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2 min-w-0">
                <label htmlFor="dio-flt-sort" className={labelClass}>Ordenar por</label>
                <select
                  id="dio-flt-sort"
                  value={sortSelectValue}
                  onChange={e => handleSortSelectChange(e.target.value)}
                  className={cn(controlClass, 'cursor-pointer')}
                >
                  <option value="name:asc">Nome (A–Z)</option>
                  <option value="name:desc">Nome (Z–A)</option>
                  <option value="code:asc">Código</option>
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-2 min-w-0">
                <label htmlFor="dio-flt-search" className={labelClass}>Busca</label>
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    id="dio-flt-search"
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Nome, CNPJ, padre..."
                    className={cn(controlClass, 'pl-8 pr-3')}
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'parishes' && (
            <>
              <div className="lg:col-span-3 min-w-0">
                <label htmlFor="dio-flt-forania-p" className={labelClass}>Forania</label>
                <select
                  id="dio-flt-forania-p"
                  value={filterForania || 'all'}
                  onChange={e => {
                    const val = e.target.value;
                    setFilterForania(val === 'all' ? '' : val);
                  }}
                  className={cn(controlClass, 'cursor-pointer')}
                >
                  <option value="all">Todas ({foraries.length})</option>
                  {sortedForariesForSelect.map(f => (
                    <option key={f.id} value={f.id}>
                      {f.code ? `${f.code} — ` : ''}{f.name}
                    </option>
                  ))}
                  {summaryStats.unassignedParishesCount > 0 && (
                    <option value="none">Sem forania ({summaryStats.unassignedParishesCount})</option>
                  )}
                </select>
              </div>
              <div className="lg:col-span-3 min-w-0">
                <label htmlFor="dio-flt-sort-p" className={labelClass}>Ordenar por</label>
                <select
                  id="dio-flt-sort-p"
                  value={sortSelectValue}
                  onChange={e => handleSortSelectChange(e.target.value)}
                  className={cn(controlClass, 'cursor-pointer')}
                >
                  <option value="name:asc">Nome (A–Z)</option>
                  <option value="name:desc">Nome (Z–A)</option>
                  <option value="cnpj:asc">CNPJ</option>
                  <option value="code:asc">Código</option>
                  <option value="date:desc">Fundação (recentes)</option>
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-6 min-w-0">
                <label htmlFor="dio-flt-search-p" className={labelClass}>Busca</label>
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    id="dio-flt-search-p"
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Buscar paróquia, CNPJ, pároco, bairro ou telefone..."
                    className={cn(controlClass, 'pl-8 pr-3')}
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'foranias' && (
            <>
              <div className="lg:col-span-3 min-w-0">
                <label htmlFor="dio-flt-sort-f" className={labelClass}>Ordenar por</label>
                <select
                  id="dio-flt-sort-f"
                  value={sortSelectValue}
                  onChange={e => handleSortSelectChange(e.target.value)}
                  className={cn(controlClass, 'cursor-pointer')}
                >
                  <option value="code:asc">Código</option>
                  <option value="name:asc">Nome (A–Z)</option>
                  <option value="name:desc">Nome (Z–A)</option>
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-9 min-w-0">
                <label htmlFor="dio-flt-search-f" className={labelClass}>Busca</label>
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    id="dio-flt-search-f"
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Buscar forania, código ou vigário forâneo..."
                    className={cn(controlClass, 'pl-8 pr-3')}
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'clergy' && (
            <>
              <div className="lg:col-span-2 min-w-0">
                <label htmlFor="dio-flt-forania-c" className={labelClass}>Forania</label>
                <select
                  id="dio-flt-forania-c"
                  value={filterForania || 'all'}
                  onChange={e => {
                    const val = e.target.value;
                    setFilterForania(val === 'all' ? '' : val);
                    setFilterParish('');
                  }}
                  className={cn(controlClass, 'cursor-pointer')}
                >
                  <option value="all">Todas ({foraries.length})</option>
                  {sortedForariesForSelect.map(f => (
                    <option key={f.id} value={f.id}>
                      {f.code ? `${f.code} — ` : ''}{f.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-3 min-w-0">
                <label htmlFor="dio-flt-parish-c" className={labelClass}>Paróquia</label>
                <select
                  id="dio-flt-parish-c"
                  value={filterParish || 'all'}
                  onChange={e => {
                    const val = e.target.value;
                    setFilterParish(val === 'all' ? '' : val);
                    if (val !== 'all' && !filterForania) {
                      const p = parishes.find(item => item.id === val);
                      if (p?.forania_id) setFilterForania(p.forania_id);
                    }
                  }}
                  className={cn(controlClass, 'cursor-pointer')}
                >
                  <option value="all">Todas ({availableParishes.length})</option>
                  {availableParishes.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2 min-w-0">
                <label htmlFor="dio-flt-role-c" className={labelClass}>Função</label>
                <select
                  id="dio-flt-role-c"
                  value={filterRole || 'all'}
                  onChange={e => setFilterRole(e.target.value === 'all' ? '' : e.target.value)}
                  className={cn(controlClass, 'cursor-pointer')}
                >
                  <option value="all">Todas ({clergy.length})</option>
                  {availableRoles.map(role => (
                    <option key={role} value={role}>
                      {formatClergyRoleLabel(role)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2 min-w-0">
                <label htmlFor="dio-flt-sort-c" className={labelClass}>Ordenar por</label>
                <select
                  id="dio-flt-sort-c"
                  value={sortSelectValue}
                  onChange={e => handleSortSelectChange(e.target.value)}
                  className={cn(controlClass, 'cursor-pointer')}
                >
                  <option value="name:asc">Nome (A–Z)</option>
                  <option value="role:asc">Hierarquia</option>
                  <option value="code:asc">Código</option>
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-3 min-w-0">
                <label htmlFor="dio-flt-search-c" className={labelClass}>Busca</label>
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    id="dio-flt-search-c"
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Nome, função ou contato..."
                    className={cn(controlClass, 'pl-8 pr-3')}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Main Content Table Panel */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-semibold text-slate-800">
              {showDashboardOverview
                ? 'Panorama por forania'
                : activeTab === 'parishes'
                ? 'Paróquias cadastradas'
                : activeTab === 'foranias'
                ? 'Foranias cadastradas'
                : activeTab === 'clergy'
                ? 'Clero e diaconia'
                : 'Resultados da pesquisa'}
            </span>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <span className="text-slate-500 tabular-nums">
              {showDashboardOverview
                ? `${foraniaRows.length} ${foraniaRows.length === 1 ? 'forania' : 'foranias'} · ${summaryStats.parishesCount} ${summaryStats.parishesCount === 1 ? 'paróquia' : 'paróquias'}`
                : `${filteredItems.length} ${filteredItems.length === 1 ? 'registro' : 'registros'}`}
            </span>
          </div>

          {showDashboardOverview && (
            <span className="text-[11px] text-slate-500">
              Clique na quantidade de paróquias para filtrar a listagem por forania.
            </span>
          )}
        </div>

        {loading ? (
          <div className="divide-y divide-slate-100">
            {[0, 1, 2, 3, 4].map(i => (
              <div key={i} className="px-4 py-3.5 flex items-center gap-4 animate-pulse">
                <div className="h-4 w-10 bg-slate-100 rounded" />
                <div className="h-4 w-1/3 bg-slate-100 rounded" />
                <div className="h-4 w-1/4 bg-slate-100 rounded" />
                <div className="h-4 w-24 bg-slate-100 rounded ml-auto" />
              </div>
            ))}
          </div>
        ) : showDashboardOverview ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4 w-16 text-center">Cód.</th>
                  <th className="py-2.5 px-4">Forania</th>
                  <th className="py-2.5 px-4">Vigário Forâneo</th>
                  <th className="py-2.5 px-4 text-right w-28">Paróquias</th>
                  <th className="py-2.5 px-4 text-right w-24">Padres</th>
                  <th className="py-2.5 px-4 text-right w-24">Diáconos</th>
                  <th className="py-2.5 px-4 text-right w-28">Total Clero</th>
                  <th className="py-2.5 px-4 text-right w-28">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {foraniaRows.length > 0 ? (
                  foraniaRows.map(({ forania, parishesCount, priests, deacons }) => (
                    <tr key={forania.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-4 text-center font-mono text-[12px] text-slate-500 tabular-nums">
                        {forania.code || '—'}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {forania.name}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {forania.priest_name ? (
                          formatPriestName(forania.priest_name)
                        ) : (
                          <span className="text-slate-400 italic">A designar</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">
                        <button
                          type="button"
                          onClick={() => jumpToForaniaParishes(forania.id)}
                          className="inline-flex items-center gap-1 font-semibold text-slate-800 hover:text-blue-700 transition-colors cursor-pointer"
                          title={`Ver paróquias da forania ${forania.name}`}
                        >
                          <span>{parishesCount}</span>
                          <ArrowRight size={12} className="text-slate-400" />
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums">{priests}</td>
                      <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums">{deacons}</td>
                      <td className="py-2.5 px-4 text-right font-semibold text-slate-900 tabular-nums">
                        {priests + deacons}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {renderActions(forania, 'forania')}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8} className="py-12 px-4 text-center text-slate-500">
                      <p className="text-[13px] font-medium text-slate-700">Nenhuma forania cadastrada</p>
                      <p className="text-[12px] text-slate-500 mt-1">
                        Comece cadastrando uma forania para organizar paróquias e membros do clero.
                      </p>
                      <button
                        type="button"
                        onClick={() => onAddNew('foranias')}
                        className={cn(SYS_BTN.new, 'mt-4 h-9 px-4 text-[12px] font-semibold')}
                      >
                        <Plus size={14} />
                        Cadastrar primeira forania
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
              {foraniaRows.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                    <td colSpan={3} className="py-2.5 px-4 text-[12px]">
                      Total ({foraniaRows.length} {foraniaRows.length === 1 ? 'forania' : 'foranias'})
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">
                      {foraniaRows.reduce((acc, r) => acc + r.parishesCount, 0)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">
                      {foraniaRows.reduce((acc, r) => acc + r.priests, 0)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">
                      {foraniaRows.reduce((acc, r) => acc + r.deacons, 0)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">
                      {foraniaRows.reduce((acc, r) => acc + r.priests + r.deacons, 0)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <p className="text-[13px] font-semibold text-slate-800">Nenhum registro encontrado</p>
            <p className="text-[12px] text-slate-500 mt-1">
              Ajuste os filtros ou a busca para visualizar outros cadastros.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className={cn(SYS_BTN.cancel, 'h-9 px-4 text-[12px] font-semibold')}
                >
                  <RotateCcw size={13} />
                  Limpar filtros
                </button>
              )}
              <button
                type="button"
                onClick={() => onAddNew(activeTab)}
                className={cn(SYS_BTN.new, 'h-9 px-4 text-[12px] font-semibold')}
              >
                <Plus size={14} />
                {primaryActionLabel}
              </button>
            </div>
          </div>
        ) : activeTab === 'foranias' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4 w-16 text-center">Cód.</th>
                  <th className="py-2.5 px-4">Forania</th>
                  <th className="py-2.5 px-4">Vigário Forâneo</th>
                  <th className="py-2.5 px-4 text-right w-28">Paróquias</th>
                  <th className="py-2.5 px-4 text-right w-24">Padres</th>
                  <th className="py-2.5 px-4 text-right w-24">Diáconos</th>
                  <th className="py-2.5 px-4 text-right w-28">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((forania: any) => {
                  const rowStats = foraniaRows.find(r => r.forania.id === forania.id);
                  return (
                    <tr key={`for-${forania.id}`} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-4 text-center font-mono text-[12px] text-slate-500 tabular-nums">
                        {forania.code || '—'}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{forania.name}</td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {forania.priest_name ? (
                          formatPriestName(forania.priest_name)
                        ) : (
                          <span className="text-slate-400 italic">A designar</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">
                        <button
                          type="button"
                          onClick={() => jumpToForaniaParishes(forania.id)}
                          className="inline-flex items-center gap-1 font-semibold text-slate-800 hover:text-blue-700 transition-colors cursor-pointer"
                        >
                          <span>{rowStats?.parishesCount ?? 0}</span>
                          <ArrowRight size={12} className="text-slate-400" />
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums">
                        {rowStats?.priests ?? 0}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums">
                        {rowStats?.deacons ?? 0}
                      </td>
                      <td className="py-2.5 px-4 text-right">{renderActions(forania, 'forania')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : activeTab === 'parishes' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4 w-16 text-center">Cód.</th>
                  <th className="py-2.5 px-4 min-w-[230px]">Paróquia</th>
                  <th className="py-2.5 px-4 w-36">Forania</th>
                  <th className="py-2.5 px-4 w-48">Pároco / Responsável</th>
                  <th className="py-2.5 px-4 w-40 whitespace-nowrap">CNPJ</th>
                  <th className="py-2.5 px-4 w-44">Contato</th>
                  <th className="py-2.5 px-4 text-right w-28">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((parish: any) => {
                  const foraniaObj = foraries.find(f => f.id === parish.forania_id);
                  const clergyData = getParishClergy(parish, clergy);
                  const responsible = clergyData.priests[0]?.name || (parish.priest_name ? formatPriestName(parish.priest_name) : '');
                  const addressShort = [parish.address_neighborhood, parish.address_city].filter(Boolean).join(' · ');
                  const phone = (parish.phone || parish.phone_mobile || '').trim();
                  const teamCount = clergy.filter(c => c.parish_id === parish.id).length;

                  return (
                    <tr key={`par-${parish.id}`} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-4 text-center font-mono text-[12px] text-slate-500 tabular-nums align-top">
                        {parish.code || '—'}
                      </td>
                      <td className="py-2.5 px-4 align-top">
                        <p className="font-semibold text-slate-900 leading-snug">{parish.name}</p>
                        {(addressShort || parish.foundation_date) && (
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            {[addressShort, parish.foundation_date ? `Fund. ${formatDate(parish.foundation_date)}` : '']
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-4 align-top text-slate-700">
                        {foraniaObj ? (
                          foraniaObj.name
                        ) : (
                          <span className="text-amber-700 font-medium">Sem forania</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 align-top">
                        {responsible ? (
                          <p className="text-slate-800 leading-snug">{responsible}</p>
                        ) : (
                          <span className="text-slate-400 italic">A designar</span>
                        )}
                        {teamCount > 0 && (
                          <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                            {teamCount} {teamCount === 1 ? 'membro vinculado' : 'membros vinculados'}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-4 align-top font-mono text-[11.5px] text-slate-700 whitespace-nowrap tabular-nums">
                        {parish.cnpj ? formatCNPJ(parish.cnpj) : <span className="text-slate-400 font-sans">—</span>}
                      </td>
                      <td className="py-2.5 px-4 align-top text-[11.5px] text-slate-600">
                        {phone || parish.email ? (
                          <div className="space-y-0.5">
                            {phone && <p className="whitespace-nowrap tabular-nums">{phone}</p>}
                            {parish.email && <p className="text-slate-500 truncate max-w-[180px]" title={parish.email}>{parish.email}</p>}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right align-top">
                        {renderActions(parish, 'parish')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : activeTab === 'clergy' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4 w-16 text-center">Cód.</th>
                  <th className="py-2.5 px-4 min-w-[200px]">Nome</th>
                  <th className="py-2.5 px-4 w-40">Função</th>
                  <th className="py-2.5 px-4 min-w-[180px]">Paróquia</th>
                  <th className="py-2.5 px-4 w-36">Forania</th>
                  <th className="py-2.5 px-4 w-48">Contato</th>
                  <th className="py-2.5 px-4 text-right w-28">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((member: any) => {
                  const parish = parishes.find(p => p.id === member.parish_id);
                  const forania = foraries.find(f => f.id === (parish?.forania_id || member.forania_id));
                  const phone = (member.phone_mobile || member.phone_whatsapp || member.phone || '').trim();
                  return (
                    <tr key={`cle-${member.id}`} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-4 text-center font-mono text-[12px] text-slate-500 tabular-nums align-top">
                        {member.code || '—'}
                      </td>
                      <td className="py-2.5 px-4 align-top font-semibold text-slate-900">
                        {member.name}
                      </td>
                      <td className="py-2.5 px-4 align-top text-slate-700">
                        {formatClergyRoleLabel(member.role)}
                      </td>
                      <td className="py-2.5 px-4 align-top text-slate-700">
                        {parish ? parish.name : <span className="text-slate-400">Cúria / Sem vínculo</span>}
                      </td>
                      <td className="py-2.5 px-4 align-top text-slate-600">
                        {forania ? forania.name : '—'}
                      </td>
                      <td className="py-2.5 px-4 align-top text-[11.5px] text-slate-600">
                        {phone || member.email ? (
                          <div className="space-y-0.5">
                            {phone && <p className="whitespace-nowrap tabular-nums">{phone}</p>}
                            {member.email && <p className="text-slate-500 truncate max-w-[190px]" title={member.email}>{member.email}</p>}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right align-top">
                        {renderActions(member, 'clergy')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Filtered Unified Search Table */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4 w-32">Tipo</th>
                  <th className="py-2.5 px-4 min-w-[220px]">Nome</th>
                  <th className="py-2.5 px-4 w-44">Forania</th>
                  <th className="py-2.5 px-4 w-52">Responsável / Vínculo</th>
                  <th className="py-2.5 px-4 w-44">Contato</th>
                  <th className="py-2.5 px-4 text-right w-28">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item: any) => {
                  const type: 'forania' | 'parish' | 'clergy' = item._type;
                  const phone = formatPhoneDisplay(item);
                  const parish = type === 'clergy' ? parishes.find(p => p.id === item.parish_id) : undefined;
                  return (
                    <tr key={`${type}-${item.id}`} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-4 text-[11.5px] font-medium text-slate-500 align-top">
                        {formatEntityTypeLabel(type)}
                      </td>
                      <td className="py-2.5 px-4 align-top font-semibold text-slate-900">
                        {item.name}
                      </td>
                      <td className="py-2.5 px-4 align-top text-slate-700">
                        {getItemForaniaName(item)}
                      </td>
                      <td className="py-2.5 px-4 align-top text-slate-700">
                        {type === 'clergy'
                          ? [formatClergyRoleLabel(item.role), parish?.name].filter(Boolean).join(' · ')
                          : item.priest_name
                          ? formatPriestName(item.priest_name)
                          : <span className="text-slate-400 italic">A designar</span>}
                      </td>
                      <td className="py-2.5 px-4 align-top text-[11.5px] text-slate-600 tabular-nums">
                        {phone || item.email ? (
                          <div className="space-y-0.5">
                            {phone && <p className="whitespace-nowrap">{phone}</p>}
                            {item.email && <p className="text-slate-500 truncate max-w-[175px]" title={item.email}>{item.email}</p>}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right align-top">
                        {renderActions(item, type)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Redesigned Form Modal (Symmetric 12-Column Grid, Smart Cascading Fields) */}
      <AnimatePresence>
        {isEditing && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs print:hidden">
            <motion.div
              initial={{ scale: 0.98, opacity: 0, y: 8 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.98, opacity: 0, y: 8 }}
              transition={{ duration: 0.16 }}
              className="bg-white w-full max-w-3xl max-h-[90vh] flex flex-col rounded-lg shadow-xl border border-slate-200 overflow-hidden"
            >
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-md bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                    {formEntityType === 'forania' ? (
                      <MapIcon size={18} />
                    ) : formEntityType === 'parish' ? (
                      <Church size={18} />
                    ) : (
                      <User size={18} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold text-slate-900 leading-tight truncate">
                      {selectedItem ? 'Editar' : 'Novo'}{' '}
                      {formEntityType === 'forania'
                        ? 'Forania'
                        : formEntityType === 'parish'
                        ? 'Paróquia'
                        : 'Membro do Clero / Diaconia'}
                    </h3>
                    <p className="text-[11.5px] text-slate-500 mt-0.5 tabular-nums">
                      Código {formEntityType === 'forania' ? forariaForm.code : formEntityType === 'parish' ? parishForm.code : clergyForm.code}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="h-8 w-8 rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  title="Fechar formulário"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Scrollable Form Body */}
              <form id="diocese-entity-form" onSubmit={onSave} className="overflow-y-auto flex-1 px-6 py-5 space-y-5">
                {/* FORANIA FORM */}
                {formEntityType === 'forania' && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    <div className="sm:col-span-3">
                      <label htmlFor="for-code" className={labelClass}>Código</label>
                      <input
                        id="for-code"
                        type="text"
                        readOnly
                        value={forariaForm.code || ''}
                        className={cn(controlClass, 'font-mono tabular-nums')}
                      />
                    </div>
                    <div className="sm:col-span-9">
                      <label htmlFor="for-name" className={labelClass}>Nome da forania *</label>
                      <input
                        id="for-name"
                        type="text"
                        required
                        value={forariaForm.name || ''}
                        onChange={e => setForariaForm({ ...forariaForm, name: e.target.value })}
                        placeholder="Ex: Imaculada"
                        className={controlClass}
                      />
                    </div>
                    <div className="sm:col-span-12">
                      <label htmlFor="for-priest" className={labelClass}>Vigário forâneo</label>
                      <select
                        id="for-priest"
                        value={forariaForm.priest_id || ''}
                        onChange={e => {
                          const priest = clergy.find(c => c.id === e.target.value);
                          setForariaForm({
                            ...forariaForm,
                            priest_id: e.target.value,
                            priest_name: priest ? priest.name : ''
                          });
                        }}
                        className={cn(controlClass, 'cursor-pointer')}
                      >
                        <option value="">A designar</option>
                        {sortedClergyForSelect.map(c => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({formatClergyRoleLabel(c.role)})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {/* PARISH FORM */}
                {formEntityType === 'parish' && (
                  <>
                    {/* Identificação */}
                    <section className="space-y-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                        <div className="sm:col-span-2">
                          <label htmlFor="par-code" className={labelClass}>Código</label>
                          <input
                            id="par-code"
                            type="text"
                            readOnly
                            value={parishForm.code || ''}
                            className={cn(controlClass, 'font-mono tabular-nums')}
                          />
                        </div>
                        <div className="sm:col-span-10">
                          <label htmlFor="par-name" className={labelClass}>Nome da paróquia *</label>
                          <input
                            id="par-name"
                            type="text"
                            required
                            value={parishForm.name || ''}
                            onChange={e => setParishForm({ ...parishForm, name: e.target.value })}
                            placeholder="Nome completo da paróquia"
                            className={controlClass}
                          />
                        </div>

                        <div className="sm:col-span-4">
                          <label htmlFor="par-forania" className={labelClass}>Forania *</label>
                          <select
                            id="par-forania"
                            required
                            value={parishForm.forania_id || ''}
                            onChange={e => setParishForm({ ...parishForm, forania_id: e.target.value })}
                            className={cn(controlClass, 'cursor-pointer')}
                          >
                            <option value="">Selecione...</option>
                            {sortedForariesForSelect.map(f => (
                              <option key={f.id} value={f.id}>
                                {f.code ? `${f.code} — ` : ''}{f.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-5">
                          <label htmlFor="par-priest" className={labelClass}>Pároco / Responsável</label>
                          <select
                            id="par-priest"
                            value={parishForm.priest_id || ''}
                            onChange={e => {
                              const selected = clergy.find(c => c.id === e.target.value);
                              setParishForm({
                                ...parishForm,
                                priest_id: e.target.value,
                                priest_name: selected?.name || ''
                              });
                            }}
                            className={cn(controlClass, 'cursor-pointer')}
                          >
                            <option value="">A designar</option>
                            {sortedClergyForSelect.map(c => (
                              <option key={c.id} value={c.id}>
                                {c.name} ({formatClergyRoleLabel(c.role)})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-3">
                          <label htmlFor="par-cnpj" className={labelClass}>CNPJ</label>
                          <input
                            id="par-cnpj"
                            type="text"
                            value={parishForm.cnpj || ''}
                            onChange={e => setParishForm({ ...parishForm, cnpj: maskCNPJ(e.target.value) })}
                            placeholder="00.000.000/0000-00"
                            maxLength={18}
                            className={cn(controlClass, 'font-mono tabular-nums')}
                          />
                        </div>
                      </div>
                    </section>

                    {/* Dados Históricos e Contato */}
                    <section className="pt-4 border-t border-slate-100 space-y-3.5">
                      <h4 className="text-[12px] font-semibold text-slate-800">Contato e fundação</h4>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                        <div className="sm:col-span-3">
                          <label htmlFor="par-foundation" className={labelClass}>
                            Data de fundação
                          </label>
                          <input
                            id="par-foundation"
                            type="date"
                            min={HISTORICAL_DATE_INPUT_MIN}
                            max={DATE_INPUT_MAX}
                            value={parishForm.foundation_date || ''}
                            onChange={e =>
                              setParishForm({
                                ...parishForm,
                                foundation_date: sanitizeDateInput(e.target.value, parishForm.foundation_date)
                              })
                            }
                            className={cn(
                              controlClass,
                              'tabular-nums',
                              isFoundationDateInvalid && 'border-rose-500 bg-rose-50/40 focus:border-rose-600 focus:ring-rose-100'
                            )}
                          />
                          {isFoundationDateInvalid && (
                            <p className="text-[11px] text-rose-600 mt-1">Informe uma data válida (1500–2100).</p>
                          )}
                        </div>
                        <div className="sm:col-span-3">
                          <label htmlFor="par-phone" className={labelClass}>Telefone fixo</label>
                          <input
                            id="par-phone"
                            type="text"
                            value={parishForm.phone || ''}
                            onChange={e => setParishForm({ ...parishForm, phone: maskPhone(e.target.value) })}
                            placeholder="(11) 0000-0000"
                            className={cn(controlClass, 'tabular-nums')}
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label htmlFor="par-mobile" className={labelClass}>Celular</label>
                          <input
                            id="par-mobile"
                            type="text"
                            value={parishForm.phone_mobile || ''}
                            onChange={e => setParishForm({ ...parishForm, phone_mobile: maskPhone(e.target.value) })}
                            placeholder="(11) 00000-0000"
                            className={cn(controlClass, 'tabular-nums')}
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label htmlFor="par-email" className={labelClass}>E-mail</label>
                          <input
                            id="par-email"
                            type="email"
                            value={parishForm.email || ''}
                            onChange={e => setParishForm({ ...parishForm, email: e.target.value })}
                            placeholder="paroquia@diocese.org.br"
                            className={controlClass}
                          />
                        </div>
                      </div>
                    </section>

                    {/* Endereço */}
                    <section className="pt-4 border-t border-slate-100 space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-[12px] font-semibold text-slate-800 flex items-center gap-1.5">
                          <MapPin size={14} className="text-slate-500" />
                          Endereço
                        </h4>
                        {loadingParishCep && (
                          <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                            <Loader2 size={11} className="animate-spin" />
                            Consultando CEP...
                          </span>
                        )}
                        {!loadingParishCep && parishCepSuccess && (
                          <span className="text-[11px] text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 size={12} />
                            Endereço preenchido
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                        <div className="sm:col-span-3">
                          <label htmlFor="par-cep" className={labelClass}>CEP</label>
                          <input
                            id="par-cep"
                            type="text"
                            value={parishForm.address_zip || ''}
                            onChange={e => handleParishCepChange(e.target.value)}
                            placeholder="00000-000"
                            maxLength={9}
                            className={cn(controlClass, 'font-mono tabular-nums')}
                          />
                        </div>
                        <div className="sm:col-span-7">
                          <label htmlFor="par-street" className={labelClass}>Logradouro</label>
                          <input
                            id="par-street"
                            type="text"
                            value={parishForm.address_street || ''}
                            onChange={e => setParishForm({ ...parishForm, address_street: e.target.value })}
                            placeholder="Rua, avenida ou praça"
                            className={controlClass}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor="par-num" className={labelClass}>Número</label>
                          <input
                            id="par-num"
                            type="text"
                            value={parishForm.address_number || ''}
                            onChange={e => setParishForm({ ...parishForm, address_number: e.target.value })}
                            placeholder="S/N"
                            maxLength={10}
                            className={cn(controlClass, 'font-mono tabular-nums')}
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label htmlFor="par-comp" className={labelClass}>Complemento</label>
                          <input
                            id="par-comp"
                            type="text"
                            value={parishForm.address_complement || ''}
                            onChange={e => setParishForm({ ...parishForm, address_complement: e.target.value })}
                            placeholder="Opcional"
                            className={controlClass}
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label htmlFor="par-neigh" className={labelClass}>Bairro</label>
                          <input
                            id="par-neigh"
                            type="text"
                            value={parishForm.address_neighborhood || ''}
                            onChange={e => setParishForm({ ...parishForm, address_neighborhood: e.target.value })}
                            placeholder="Bairro"
                            className={controlClass}
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label htmlFor="par-city" className={labelClass}>Cidade</label>
                          <input
                            id="par-city"
                            type="text"
                            value={parishForm.address_city || ''}
                            onChange={e => setParishForm({ ...parishForm, address_city: e.target.value })}
                            placeholder="Cidade"
                            className={controlClass}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor="par-state" className={labelClass}>UF</label>
                          <input
                            id="par-state"
                            type="text"
                            value={parishForm.address_state || ''}
                            onChange={e => setParishForm({ ...parishForm, address_state: e.target.value.toUpperCase() })}
                            placeholder="SP"
                            maxLength={2}
                            className={cn(controlClass, 'uppercase text-center')}
                          />
                        </div>
                      </div>
                    </section>

                    {/* Observações */}
                    <section className="pt-4 border-t border-slate-100 space-y-1.5">
                      <label htmlFor="par-notes" className={labelClass}>Observações</label>
                      <textarea
                        id="par-notes"
                        rows={2}
                        value={parishForm.notes || ''}
                        onChange={e => setParishForm({ ...parishForm, notes: e.target.value })}
                        placeholder="Informações adicionais sobre a paróquia..."
                        className="w-full bg-white border border-slate-300 rounded-md px-3 py-2 text-[12.5px] font-medium text-slate-800 placeholder:text-slate-400 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200 resize-none"
                      />
                    </section>

                    {/* Equipe vinculada (only when editing existing parish) */}
                    {selectedItem && (
                      <section className="pt-4 border-t border-slate-100 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-[12px] font-semibold text-slate-800 flex items-center gap-1.5">
                            <Users size={14} className="text-slate-500" />
                            Clero e diaconia vinculados
                            <span className="text-slate-400 font-normal tabular-nums">
                              ({clergy.filter(c => c.parish_id === selectedItem.id).length})
                            </span>
                          </h4>
                          <button
                            type="button"
                            onClick={() => onLinkNewClergyToParish(selectedItem)}
                            className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                          >
                            <PlusCircle size={13} />
                            Vincular membro
                          </button>
                        </div>

                        {(() => {
                          const members = clergy
                            .filter(c => c.parish_id === selectedItem.id)
                            .sort((a, b) => {
                              const rankA = getClergyRoleRank(a.role);
                              const rankB = getClergyRoleRank(b.role);
                              if (rankA !== rankB) return rankA - rankB;
                              return a.name.localeCompare(b.name);
                            });

                          if (members.length === 0) {
                            return (
                              <p className="text-[12px] text-slate-400 py-3">
                                Nenhum membro vinculado a esta paróquia.
                              </p>
                            );
                          }

                          return (
                            <div className="border border-slate-200 rounded-md divide-y divide-slate-100 overflow-hidden">
                              {members.map(m => (
                                <div key={m.id} className="px-3.5 py-2 flex items-center justify-between gap-3 bg-white">
                                  <div className="min-w-0">
                                    <p className="text-[12.5px] font-semibold text-slate-900 truncate">{m.name}</p>
                                    <p className="text-[11px] text-slate-500">{formatClergyRoleLabel(m.role)}</p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onEdit(m, 'clergy')}
                                    className="h-7 px-2.5 rounded-md border border-slate-200 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer shrink-0"
                                  >
                                    <Edit2 size={11} />
                                    Editar
                                  </button>
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </section>
                    )}
                  </>
                )}

                {/* CLERGY FORM */}
                {formEntityType === 'clergy' && (
                  <>
                    <section className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                      <div className="sm:col-span-2">
                        <label htmlFor="cle-code" className={labelClass}>Código</label>
                        <input
                          id="cle-code"
                          type="text"
                          readOnly
                          value={clergyForm.code || ''}
                          className={cn(controlClass, 'font-mono tabular-nums')}
                        />
                      </div>
                      <div className="sm:col-span-7">
                        <label htmlFor="cle-name" className={labelClass}>Nome completo *</label>
                        <input
                          id="cle-name"
                          type="text"
                          required
                          value={clergyForm.name || ''}
                          onChange={e => setClergyForm({ ...clergyForm, name: e.target.value })}
                          placeholder="Nome completo"
                          className={controlClass}
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label htmlFor="cle-role" className={labelClass}>Função *</label>
                        <select
                          id="cle-role"
                          required
                          value={clergyForm.role || 'pároco'}
                          onChange={e => setClergyForm({ ...clergyForm, role: e.target.value as ClergyRole })}
                          className={cn(controlClass, 'cursor-pointer')}
                        >
                          {STANDARD_ROLES.map(r => (
                            <option key={r.value} value={r.value}>{r.label}</option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-7">
                        <label htmlFor="cle-parish" className={labelClass}>Paróquia vinculada *</label>
                        <select
                          id="cle-parish"
                          required
                          value={clergyForm.parish_id || ''}
                          onChange={e => {
                            const nextParish = parishes.find(p => p.id === e.target.value);
                            setClergyForm({
                              ...clergyForm,
                              parish_id: e.target.value,
                              forania_id: nextParish?.forania_id || ''
                            });
                          }}
                          className={cn(controlClass, 'cursor-pointer')}
                        >
                          <option value="">Selecione a paróquia...</option>
                          {parishes
                            .slice()
                            .sort((a, b) => a.name.localeCompare(b.name))
                            .map(p => (
                              <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                        </select>
                      </div>
                      <div className="sm:col-span-5">
                        <label htmlFor="cle-forania" className={labelClass}>Forania (automática)</label>
                        <input
                          id="cle-forania"
                          type="text"
                          readOnly
                          value={derivedClergyForania ? `${derivedClergyForania.code ? `${derivedClergyForania.code} — ` : ''}${derivedClergyForania.name}` : 'Vinculada à paróquia'}
                          className={controlClass}
                        />
                      </div>
                    </section>

                    <section className="pt-4 border-t border-slate-100 space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-[12px] font-semibold text-slate-800">Contato</h4>
                        <label className="inline-flex items-center gap-1.5 text-[11.5px] text-slate-600 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(clergyForm.phone_mobile_is_whatsapp)}
                            onChange={e => {
                              const checked = e.target.checked;
                              setClergyForm({
                                ...clergyForm,
                                phone_mobile_is_whatsapp: checked,
                                phone_whatsapp: checked ? (clergyForm.phone_mobile || '') : (clergyForm.phone_whatsapp || '')
                              });
                            }}
                            className="rounded border-slate-300 text-slate-900 focus:ring-slate-300"
                          />
                          Celular é WhatsApp
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                        <div className="sm:col-span-4">
                          <label htmlFor="cle-mobile" className={labelClass}>Celular</label>
                          <input
                            id="cle-mobile"
                            type="text"
                            value={clergyForm.phone_mobile || ''}
                            onChange={e => {
                              const masked = maskPhone(e.target.value);
                              setClergyForm(prev => ({
                                ...prev,
                                phone_mobile: masked,
                                phone_whatsapp: prev.phone_mobile_is_whatsapp ? masked : prev.phone_whatsapp
                              }));
                            }}
                            placeholder="(11) 00000-0000"
                            className={cn(controlClass, 'tabular-nums')}
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label htmlFor="cle-whatsapp" className={labelClass}>WhatsApp</label>
                          <input
                            id="cle-whatsapp"
                            type="text"
                            disabled={Boolean(clergyForm.phone_mobile_is_whatsapp)}
                            value={clergyForm.phone_mobile_is_whatsapp ? (clergyForm.phone_mobile || '') : (clergyForm.phone_whatsapp || '')}
                            onChange={e => setClergyForm({ ...clergyForm, phone_whatsapp: maskPhone(e.target.value) })}
                            placeholder="(11) 00000-0000"
                            className={cn(controlClass, 'tabular-nums')}
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label htmlFor="cle-email" className={labelClass}>E-mail</label>
                          <input
                            id="cle-email"
                            type="email"
                            value={clergyForm.email || ''}
                            onChange={e => setClergyForm({ ...clergyForm, email: e.target.value })}
                            placeholder="nome@diocese.org.br"
                            className={controlClass}
                          />
                        </div>
                      </div>
                    </section>

                    <section className="pt-4 border-t border-slate-100 space-y-3.5">
                      <h4 className="text-[12px] font-semibold text-slate-800">Endereço residencial</h4>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                        <div className="sm:col-span-9">
                          <label htmlFor="cle-address" className={labelClass}>Logradouro</label>
                          <input
                            id="cle-address"
                            type="text"
                            value={clergyForm.address || ''}
                            onChange={e => setClergyForm({ ...clergyForm, address: e.target.value })}
                            placeholder="Rua, avenida ou praça"
                            className={controlClass}
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label htmlFor="cle-num" className={labelClass}>Número</label>
                          <input
                            id="cle-num"
                            type="text"
                            value={clergyForm.address_number || ''}
                            onChange={e => setClergyForm({ ...clergyForm, address_number: e.target.value })}
                            placeholder="S/N"
                            className={cn(controlClass, 'font-mono tabular-nums')}
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <label htmlFor="cle-neigh" className={labelClass}>Bairro</label>
                          <input
                            id="cle-neigh"
                            type="text"
                            value={clergyForm.address_neighborhood || ''}
                            onChange={e => setClergyForm({ ...clergyForm, address_neighborhood: e.target.value })}
                            placeholder="Bairro"
                            className={controlClass}
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <label htmlFor="cle-city" className={labelClass}>Cidade</label>
                          <input
                            id="cle-city"
                            type="text"
                            value={clergyForm.address_city || ''}
                            onChange={e => setClergyForm({ ...clergyForm, address_city: e.target.value })}
                            placeholder="Cidade"
                            className={controlClass}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor="cle-state" className={labelClass}>UF</label>
                          <input
                            id="cle-state"
                            type="text"
                            value={clergyForm.address_state || ''}
                            onChange={e => setClergyForm({ ...clergyForm, address_state: e.target.value.toUpperCase() })}
                            placeholder="SP"
                            maxLength={2}
                            className={cn(controlClass, 'uppercase text-center')}
                          />
                        </div>
                      </div>
                    </section>
                  </>
                )}
              </form>

              {/* Modal Footer */}
              <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className={cn(SYS_BTN.cancel, 'h-9 px-4 text-[12px] font-semibold')}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  form="diocese-entity-form"
                  disabled={loading}
                  className={cn(SYS_BTN.save, 'h-9 px-5 text-[12px] font-semibold')}
                >
                  {loading ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Salvar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Redesigned Detail Modal (Clean Unboxed Hairline Rows) */}
      <AnimatePresence>
        {isViewing && selectedItem && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs print:hidden">
            <motion.div
              initial={{ opacity: 0, scale: 0.98, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 8 }}
              transition={{ duration: 0.16 }}
              className="bg-white rounded-lg shadow-xl border border-slate-200 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-md bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                    {viewEntityType === 'forania' ? (
                      <MapIcon size={18} />
                    ) : viewEntityType === 'parish' ? (
                      <Church size={18} />
                    ) : (
                      <User size={18} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold text-slate-900 leading-tight truncate">
                      {selectedItem.name}
                    </h3>
                    <p className="text-[11.5px] text-slate-500 mt-0.5 tabular-nums">
                      {formatEntityTypeLabel(viewEntityType)}
                      {selectedItem.code ? ` · Código ${selectedItem.code}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsViewing(false)}
                  className="h-8 w-8 rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  title="Fechar ficha"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="px-6 py-4 overflow-y-auto flex-1 space-y-5">
                {viewEntityType === 'forania' && (() => {
                  const rowStats = foraniaRows.find(r => r.forania.id === selectedItem.id);
                  return (
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                      <InfoRow label="Vigário forâneo" value={selectedItem.priest_name ? formatPriestName(selectedItem.priest_name) : ''} className="sm:col-span-2" />
                      <InfoRow label="Paróquias vinculadas" value={<span className="tabular-nums">{rowStats?.parishesCount ?? 0}</span>} />
                      <InfoRow label="Clero e diáconos" value={<span className="tabular-nums">{(rowStats?.priests ?? 0) + (rowStats?.deacons ?? 0)} ({rowStats?.priests ?? 0} padres · {rowStats?.deacons ?? 0} diáconos)</span>} />
                    </dl>
                  );
                })()}

                {viewEntityType === 'parish' && (() => {
                  const foraniaObj = foraries.find(f => f.id === selectedItem.forania_id);
                  const addressText = formatParishAddress(selectedItem);
                  const members = clergy
                    .filter(c => c.parish_id === selectedItem.id)
                    .sort((a, b) => {
                      const rankA = getClergyRoleRank(a.role);
                      const rankB = getClergyRoleRank(b.role);
                      if (rankA !== rankB) return rankA - rankB;
                      return a.name.localeCompare(b.name);
                    });

                  return (
                    <>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                        <InfoRow label="Forania" value={foraniaObj ? foraniaObj.name : 'Sem forania'} />
                        <InfoRow label="Pároco / Responsável" value={selectedItem.priest_name ? formatPriestName(selectedItem.priest_name) : ''} />
                        <InfoRow label="CNPJ" value={selectedItem.cnpj ? formatCNPJ(selectedItem.cnpj) : ''} mono />
                        <InfoRow
                          label="Data de fundação"
                          value={selectedItem.foundation_date ? formatDate(selectedItem.foundation_date) : ''}
                          mono
                        />
                        <InfoRow label="Endereço" value={addressText} className="sm:col-span-2" />
                        <InfoRow label="Telefone fixo" value={selectedItem.phone} mono />
                        <InfoRow label="Celular" value={selectedItem.phone_mobile} mono />
                        <InfoRow label="E-mail institucional" value={selectedItem.email} className="sm:col-span-2" />
                        {selectedItem.notes && (
                          <InfoRow label="Observações" value={selectedItem.notes} className="sm:col-span-2 border-b-0" />
                        )}
                      </dl>

                      <div className="pt-3 border-t border-slate-200 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <h4 className="text-[12px] font-semibold text-slate-800">
                            Clero e diaconia vinculados
                          </h4>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {members.length} {members.length === 1 ? 'membro' : 'membros'}
                          </span>
                        </div>
                        {members.length === 0 ? (
                          <p className="text-[12px] text-slate-400">Nenhum membro cadastrado nesta paróquia.</p>
                        ) : (
                          <div className="border border-slate-200 rounded-md divide-y divide-slate-100 overflow-hidden">
                            {members.map(m => (
                              <div key={m.id} className="px-3.5 py-2 flex items-center justify-between gap-3">
                                <div>
                                  <p className="text-[12.5px] font-semibold text-slate-900">{m.name}</p>
                                  <p className="text-[11px] text-slate-500">{formatClergyRoleLabel(m.role)}</p>
                                </div>
                                {(m.phone_mobile || m.phone_whatsapp) && (
                                  <span className="text-[11.5px] text-slate-500 tabular-nums whitespace-nowrap">
                                    {m.phone_mobile || m.phone_whatsapp}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  );
                })()}

                {viewEntityType === 'clergy' && (() => {
                  const parish = parishes.find(p => p.id === selectedItem.parish_id);
                  const forania = foraries.find(f => f.id === (parish?.forania_id || selectedItem.forania_id));
                  return (
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                      <InfoRow label="Função" value={formatClergyRoleLabel(selectedItem.role)} />
                      <InfoRow label="Forania" value={forania?.name} />
                      <InfoRow label="Paróquia vinculada" value={parish?.name} className="sm:col-span-2" />
                      <InfoRow label="Celular" value={selectedItem.phone_mobile} mono />
                      <InfoRow
                        label="WhatsApp"
                        value={selectedItem.phone_mobile_is_whatsapp ? (selectedItem.phone_mobile || selectedItem.phone_whatsapp) : selectedItem.phone_whatsapp}
                        mono
                      />
                      <InfoRow label="E-mail" value={selectedItem.email} className="sm:col-span-2" />
                      <InfoRow label="Endereço residencial" value={formatClergyAddress(selectedItem)} className="sm:col-span-2 border-b-0" />
                    </dl>
                  );
                })()}
              </div>

              <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsViewing(false)}
                  className={cn(SYS_BTN.cancel, 'h-9 px-4 text-[12px] font-semibold')}
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsViewing(false);
                    onEdit(selectedItem, viewEntityType);
                  }}
                  className={cn(SYS_BTN.edit, 'h-9 px-4 text-[12px] font-semibold')}
                >
                  <Edit2 size={13} />
                  Editar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
