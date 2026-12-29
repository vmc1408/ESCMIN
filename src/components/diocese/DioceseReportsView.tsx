import React from 'react';
import {
  Printer,
  FileDown,
  Bookmark,
  Target,
  LayoutGrid,
  Search,
  Map as MapIcon,
  ShieldCheck,
  RotateCcw
} from 'lucide-react';
import { PageHeader } from '../PageHeader';
import { StandardReportHeader, StandardReportFooter } from '../print/StandardPrintLayout';
import { Parish, Foraria, ClergyLeity, InstitutionSettings } from '../../types';
import { cn } from '../../lib/utils';
import { formatCNPJ, getParishClergy, DioceseReportType, getClergyRoleRank } from '../../types/diocese';

export type DioceseReportOrientation = 'landscape' | 'portrait';
export type DioceseReportPrintMode = 'continuous' | 'group_per_page';
export type DioceseReportDetailMode = 'completo' | 'simplificado' | 'resumido';

interface DioceseReportsViewProps {
  parishes: Parish[];
  foraries: Foraria[];
  clergy: ClergyLeity[];
  institution: InstitutionSettings | null;
  reportType: DioceseReportType;
  setReportType: (type: DioceseReportType) => void;
  reportForaniaFilter: string;
  setReportForaniaFilter: (filter: string) => void;
  reportSearch: string;
  setReportSearch: (search: string) => void;
  reportParishesByForaniaSort: 'name' | 'cnpj';
  setReportParishesByForaniaSort: (sort: 'name' | 'cnpj') => void;
  reportClergyRoleFilter: string;
  setReportClergyRoleFilter: (role: string) => void;
  reportClergyGroupBy: 'none' | 'forania' | 'role';
  setReportClergyGroupBy: (group: 'none' | 'forania' | 'role') => void;
  reportParishesCnpjSort: 'name' | 'cnpj';
  setReportParishesCnpjSort: (sort: 'name' | 'cnpj') => void;
  reportOrientation: DioceseReportOrientation;
  setReportOrientation: (orientation: DioceseReportOrientation) => void;
  reportPrintMode: DioceseReportPrintMode;
  setReportPrintMode: (mode: DioceseReportPrintMode) => void;
  reportDetailMode: DioceseReportDetailMode;
  setReportDetailMode: (mode: DioceseReportDetailMode) => void;
  includeEmissionDate: boolean;
  setIncludeEmissionDate: (include: boolean) => void;
  handlePrint: () => void;
  handleExportPDF: () => void;
  getFilteredReportStats: () => {
    foraniasCount: number;
    parishesCount: number;
    priestsCount: number;
    deaconsCount: number;
  };
  getReportTitle: () => string;
  getReportFilterSummary: () => string;
}

const sortParishes = (list: Parish[], sortMode: 'name' | 'cnpj') =>
  list.slice().sort((a, b) => {
    if (sortMode === 'cnpj') {
      const cnpjA = (a.cnpj || '').replace(/\D/g, '');
      const cnpjB = (b.cnpj || '').replace(/\D/g, '');
      if (!cnpjA && !cnpjB) return a.name.localeCompare(b.name);
      if (!cnpjA) return 1;
      if (!cnpjB) return -1;
      return cnpjA.localeCompare(cnpjB);
    }
    return a.name.localeCompare(b.name);
  });

const formatCompactClergyCount = (priestsCount: number, deaconsCount: number) => {
  const parts: string[] = [];
  if (priestsCount > 0) parts.push(`${priestsCount} Pe.`);
  if (deaconsCount > 0) parts.push(`${deaconsCount} Diác.`);
  return parts.length > 0 ? parts.join(' · ') : '—';
};

export function DioceseReportsView({
  parishes,
  foraries,
  clergy,
  institution,
  reportType,
  setReportType,
  reportForaniaFilter,
  setReportForaniaFilter,
  reportSearch,
  setReportSearch,
  reportParishesByForaniaSort,
  setReportParishesByForaniaSort,
  reportClergyRoleFilter,
  setReportClergyRoleFilter,
  reportClergyGroupBy,
  setReportClergyGroupBy,
  reportParishesCnpjSort,
  setReportParishesCnpjSort,
  reportOrientation,
  setReportOrientation,
  reportPrintMode,
  setReportPrintMode,
  reportDetailMode,
  setReportDetailMode,
  includeEmissionDate,
  setIncludeEmissionDate,
  handlePrint,
  handleExportPDF,
  getFilteredReportStats,
  getReportTitle,
  getReportFilterSummary,
}: DioceseReportsViewProps) {
  const stats = getFilteredReportStats();

  const distinctRoles = Array.from(
    new Set(clergy.map(c => (c.role || '').trim()).filter(Boolean))
  ).sort((a, b) => {
    const rankA = getClergyRoleRank(a);
    const rankB = getClergyRoleRank(b);
    if (rankA !== rankB) return rankA - rankB;
    return a.localeCompare(b);
  });

  const getFilteredClergy = () => {
    return clergy.filter(c => {
      if (reportForaniaFilter !== 'all') {
        const parish = parishes.find(p => p.id === c.parish_id);
        const foraniaId = parish?.forania_id || c.forania_id;
        if (foraniaId !== reportForaniaFilter) return false;
      }

      if (reportClergyRoleFilter !== 'all') {
        const role = (c.role || '').toLowerCase();
        if (role !== reportClergyRoleFilter.toLowerCase()) return false;
      }

      const q = reportSearch.toLowerCase().trim();
      if (!q) return true;

      const parish = parishes.find(p => p.id === c.parish_id);
      const parishName = parish?.name?.toLowerCase() || '';
      return (
        c.name.toLowerCase().includes(q) ||
        (c.role && c.role.toLowerCase().includes(q)) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        parishName.includes(q)
      );
    });
  };

  const hasActiveFilters =
    reportForaniaFilter !== 'all' ||
    reportSearch.trim() !== '' ||
    (reportType === 'clergy_directory' && (reportClergyRoleFilter !== 'all' || reportClergyGroupBy !== 'none'));

  const resetFilters = () => {
    setReportForaniaFilter('all');
    setReportSearch('');
    setReportClergyRoleFilter('all');
    setReportClergyGroupBy('none');
  };

  const isCompact = reportDetailMode === 'resumido';
  const isSimplified = reportDetailMode === 'simplificado';
  const isFull = reportDetailMode === 'completo';

  const parishesWithoutForania = parishes.filter(
    p => !p.forania_id || !foraries.some(f => f.id === p.forania_id)
  );

  const labelClass = 'flex items-center h-4 text-[11px] font-medium text-slate-500 leading-none mb-1.5 whitespace-nowrap';
  const controlClass =
    'w-full h-9 bg-white border border-slate-300 rounded-md px-2.5 text-[12px] font-medium text-slate-800 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200 transition-colors';

  const renderPageBreakDivider = (key: string) =>
    reportPrintMode === 'group_per_page' ? (
      <div key={key} className="flex items-center gap-3 my-5 select-none print:hidden">
        <div className="flex-1 border-t border-dashed border-slate-300" />
        <span className="text-[10px] font-medium text-slate-400 tracking-wide whitespace-nowrap">
          Nova página na impressão
        </span>
        <div className="flex-1 border-t border-dashed border-slate-300" />
      </div>
    ) : null;

  return (
    <div className="max-w-7xl mx-auto space-y-4 pb-16 print:hidden">
      <PageHeader
        title="Relatórios e Impressão"
        description="Visualização, impressão e exportação em PDF dos relatórios diocesanos."
        icon={Printer}
      >
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePrint}
            className="h-9 px-3.5 bg-white border border-slate-300 text-slate-700 rounded-md text-[12px] font-semibold hover:bg-slate-50 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Printer size={14} className="text-slate-600 shrink-0" />
            Imprimir
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            className="h-9 px-3.5 bg-slate-900 text-white rounded-md text-[12px] font-semibold hover:bg-slate-800 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <FileDown size={14} className="text-blue-300 shrink-0" />
            Gerar PDF
          </button>
        </div>
      </PageHeader>

      {/* 4 Clean Report Model Selectors (Zero contradicting badges) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            id: 'parishes_by_forania' as DioceseReportType,
            title: 'Paróquias por Forania',
            icon: FileDown,
            desc: 'Paróquias, CNPJ e clero por forania.'
          },
          {
            id: 'forania_summary' as DioceseReportType,
            title: 'Quadro de Foranias',
            icon: Bookmark,
            desc: 'Vigário forâneo e totais por forania.'
          },
          {
            id: 'clergy_directory' as DioceseReportType,
            title: 'Diretório do Clero',
            icon: Target,
            desc: 'Relação de padres, vigários e diáconos.'
          },
          {
            id: 'parishes_cnpj_list' as DioceseReportType,
            title: 'Paróquias & CNPJ',
            icon: LayoutGrid,
            desc: 'Listagem cadastral oficial de CNPJ.'
          }
        ].map((option) => {
          const active = reportType === option.id;
          return (
            <button
              key={`dio-rep-opt-${option.id}`}
              type="button"
              onClick={() => setReportType(option.id)}
              className={cn(
                'px-4 py-3.5 rounded-lg border text-left flex items-start gap-3 transition-colors cursor-pointer',
                active
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
              )}
            >
              <option.icon
                size={18}
                className={cn('shrink-0 mt-0.5', active ? 'text-blue-300' : 'text-slate-500')}
              />
              <div className="min-w-0">
                <h3 className={cn('text-[12.5px] font-semibold leading-tight', active ? 'text-white' : 'text-slate-900')}>
                  {option.title}
                </h3>
                <p className={cn('text-[11px] mt-1 leading-snug', active ? 'text-slate-300' : 'text-slate-500')}>
                  {option.desc}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Unified Filter & Print Settings Panel — Strict h-9 alignment across all controls */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        {/* Header Line: Quiet title + unboxed metadata + reset action */}
        <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 text-[12px]">
            <span className="font-semibold text-slate-800">Filtros e configuração</span>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <span className="text-slate-500 tabular-nums whitespace-nowrap">
              {stats.parishesCount} {stats.parishesCount === 1 ? 'paróquia' : 'paróquias'} · {stats.priestsCount} {stats.priestsCount === 1 ? 'padre' : 'padres'} · {stats.deaconsCount} {stats.deaconsCount === 1 ? 'diácono' : 'diáconos'}
            </span>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <RotateCcw size={12} />
              Limpar filtros
            </button>
          )}
        </div>

        {/* Row 1: Strict 12-column grid for data filters */}
        <div className="px-4 py-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          {/* Forania Filter */}
          <div className="lg:col-span-3 min-w-0">
            <label htmlFor="dio-rep-forania" className={labelClass}>Forania</label>
            <select
              id="dio-rep-forania"
              value={reportForaniaFilter}
              onChange={(e) => setReportForaniaFilter(e.target.value)}
              className={cn(controlClass, 'cursor-pointer')}
            >
              <option value="all">Todas as foranias ({foraries.length})</option>
              {foraries.map((f, fIdx) => (
                <option key={`dio-rep-for-opt-${f.id || fIdx}`} value={f.id}>
                  {f.code ? `${f.code} — ` : ''}{f.name}
                </option>
              ))}
            </select>
          </div>

          {/* Model-specific controls */}
          {(reportType === 'parishes_by_forania' || reportType === 'parishes_cnpj_list') && (
            <div className="lg:col-span-2 min-w-0">
              <label htmlFor="dio-rep-sort" className={labelClass}>Ordenar por</label>
              <select
                id="dio-rep-sort"
                value={reportType === 'parishes_by_forania' ? reportParishesByForaniaSort : reportParishesCnpjSort}
                onChange={(e) => {
                  const val = e.target.value as 'name' | 'cnpj';
                  if (reportType === 'parishes_by_forania') setReportParishesByForaniaSort(val);
                  else setReportParishesCnpjSort(val);
                }}
                className={cn(controlClass, 'cursor-pointer')}
              >
                <option value="name">Nome (A–Z)</option>
                <option value="cnpj">CNPJ</option>
              </select>
            </div>
          )}

          {reportType === 'clergy_directory' && (
            <>
              <div className="lg:col-span-2 min-w-0">
                <label htmlFor="dio-rep-role" className={labelClass}>Função</label>
                <select
                  id="dio-rep-role"
                  value={reportClergyRoleFilter}
                  onChange={(e) => setReportClergyRoleFilter(e.target.value)}
                  className={cn(controlClass, 'cursor-pointer')}
                >
                  <option value="all">Todas ({clergy.length})</option>
                  {distinctRoles.map((role, rIdx) => (
                    <option key={`dio-rep-role-opt-${role || rIdx}`} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2 min-w-0">
                <label htmlFor="dio-rep-groupby" className={labelClass}>Agrupar por</label>
                <select
                  id="dio-rep-groupby"
                  value={reportClergyGroupBy}
                  onChange={(e) => setReportClergyGroupBy(e.target.value as 'none' | 'forania' | 'role')}
                  className={cn(controlClass, 'cursor-pointer')}
                >
                  <option value="none">Sem agrupamento</option>
                  <option value="forania">Forania</option>
                  <option value="role">Função</option>
                </select>
              </div>
            </>
          )}

          {/* Format / Detail Mode — ALWAYS matches genuine column/content differences */}
          <div className={cn('min-w-0', reportType === 'clergy_directory' ? 'lg:col-span-2' : 'lg:col-span-3')}>
            <label htmlFor="dio-rep-detail" className={labelClass}>Formato</label>
            <select
              id="dio-rep-detail"
              value={reportDetailMode}
              onChange={(e) => setReportDetailMode(e.target.value as DioceseReportDetailMode)}
              className={cn(controlClass, 'cursor-pointer')}
            >
              <option value="completo">Completo</option>
              <option value="simplificado">Simplificado</option>
              <option value="resumido">Resumido</option>
            </select>
          </div>

          {/* Search */}
          <div
            className={cn(
              'min-w-0',
              reportType === 'forania_summary'
                ? 'sm:col-span-2 lg:col-span-6'
                : reportType === 'clergy_directory'
                ? 'sm:col-span-2 lg:col-span-3'
                : 'sm:col-span-2 lg:col-span-4'
            )}
          >
            <label htmlFor="dio-rep-search" className={labelClass}>Busca</label>
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                id="dio-rep-search"
                type="text"
                placeholder={
                  reportType === 'forania_summary'
                    ? 'Buscar forania ou vigário...'
                    : reportType === 'clergy_directory'
                    ? 'Buscar nome, função ou paróquia...'
                    : 'Buscar paróquia, CNPJ ou clero...'
                }
                value={reportSearch}
                onChange={(e) => setReportSearch(e.target.value)}
                className={cn(controlClass, 'pl-8 pr-3')}
              />
            </div>
          </div>
        </div>

        {/* Row 2: Slim aligned print toolbar (every item centered on one horizontal axis) */}
        <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {/* Orientation */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">Orientação</span>
              <div className="inline-flex h-8 p-0.5 bg-slate-200/70 rounded-md">
                <button
                  type="button"
                  onClick={() => setReportOrientation('landscape')}
                  className={cn(
                    'h-full px-2.5 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    reportOrientation === 'landscape'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Paisagem
                </button>
                <button
                  type="button"
                  onClick={() => setReportOrientation('portrait')}
                  className={cn(
                    'h-full px-2.5 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    reportOrientation === 'portrait'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Retrato
                </button>
              </div>
            </div>

            <span className="hidden sm:block h-4 w-px bg-slate-200" aria-hidden="true" />

            {/* Flow Mode */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">Paginação</span>
              <div className="inline-flex h-8 p-0.5 bg-slate-200/70 rounded-md">
                <button
                  type="button"
                  onClick={() => setReportPrintMode('continuous')}
                  className={cn(
                    'h-full px-2.5 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    reportPrintMode === 'continuous'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Contínuo
                </button>
                <button
                  type="button"
                  onClick={() => setReportPrintMode('group_per_page')}
                  className={cn(
                    'h-full px-2.5 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    reportPrintMode === 'group_per_page'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Um grupo por página
                </button>
              </div>
            </div>

            <span className="hidden sm:block h-4 w-px bg-slate-200" aria-hidden="true" />

            {/* Optional Date Toggle — clean inline checkbox */}
            <label className="inline-flex items-center gap-2 h-8 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeEmissionDate}
                onChange={(e) => setIncludeEmissionDate(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-400 cursor-pointer"
              />
              <span className="text-[11.5px] font-medium text-slate-700 whitespace-nowrap">
                Incluir data de emissão
              </span>
            </label>
          </div>

          <span className="text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
            A4 {reportOrientation === 'landscape' ? 'Paisagem (297 × 210 mm)' : 'Retrato (210 × 297 mm)'}
          </span>
        </div>
      </div>

      {/* Document Preview Canvas — Clean paper presentation with exact A4 proportions */}
      <div className="rounded-lg border border-slate-200 bg-slate-200/55 overflow-hidden">
        <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2 text-[11px] text-slate-600">
          <span className="font-medium">Pré-visualização do documento</span>
          <span className="tabular-nums text-slate-500">
            {reportDetailMode === 'completo' ? 'Completo' : reportDetailMode === 'simplificado' ? 'Simplificado' : 'Resumido'} · {reportPrintMode === 'continuous' ? 'Contínuo' : 'Por grupo'}
          </span>
        </div>

        <div className="p-4 sm:p-7 overflow-x-auto">
          <div
            className={cn(
              'mx-auto bg-white border border-slate-300/90 rounded-[2px] shadow-[0_8px_28px_rgba(15,23,42,0.08)] p-6 sm:p-10 text-slate-900 flex flex-col',
              reportOrientation === 'landscape'
                ? 'w-full max-w-[1040px] min-h-[520px]'
                : 'w-full max-w-[735px] min-h-[680px]'
            )}
          >
            <StandardReportHeader
              inst={institution}
              title={getReportTitle()}
              filterText={getReportFilterSummary()}
              hideEmission={!includeEmissionDate}
            />

            <div className="mt-3 flex-1">
              {/* Model 1: parishes_by_forania */}
              {reportType === 'parishes_by_forania' && (() => {
                const targetForaries = reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter);
                const blocks: React.ReactNode[] = [];

                targetForaries.forEach((forania, fIdx) => {
                  const foraniaParishes = parishes.filter(p => p.forania_id === forania.id);
                  const filteredForaniaParishes = sortParishes(
                    reportSearch.trim()
                      ? foraniaParishes.filter(p => {
                          const q = reportSearch.toLowerCase().trim();
                          const cData = getParishClergy(p, clergy);
                          return (
                            p.name.toLowerCase().includes(q) ||
                            (p.cnpj && p.cnpj.toLowerCase().includes(q)) ||
                            cData.priests.some(pr => pr.name.toLowerCase().includes(q)) ||
                            cData.deacons.some(d => d.toLowerCase().includes(q))
                          );
                        })
                      : foraniaParishes,
                    reportParishesByForaniaSort
                  );

                  if (filteredForaniaParishes.length === 0 && reportSearch.trim()) return;

                  if (blocks.length > 0) {
                    const brk = renderPageBreakDivider(`brk-for-${forania.id || fIdx}`);
                    if (brk) blocks.push(brk);
                  }

                  blocks.push(
                    <div
                      key={`dio-rep-for-${forania.id || fIdx}`}
                      className={cn('border border-slate-300 overflow-hidden', blocks.length > 0 && reportPrintMode === 'continuous' ? 'mt-5' : '')}
                    >
                      <div className="bg-slate-100 text-slate-900 px-3 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-300">
                        <div className="flex items-center gap-2 flex-wrap">
                          <MapIcon size={14} className="text-slate-600 shrink-0" />
                          <span className="font-bold text-[11.5px] uppercase tracking-wide">
                            {forania.code ? `FORANIA ${forania.code} — ` : 'FORANIA '}
                            {forania.name}
                          </span>
                          {forania.priest_name && isFull && (
                            <span className="text-[11px] text-slate-600 font-normal">
                              · Padre Forâneo: <strong className="text-slate-900 font-semibold">Pe. {forania.priest_name}</strong>
                            </span>
                          )}
                        </div>
                        <span className="text-[10.5px] font-semibold text-slate-600 tabular-nums whitespace-nowrap">
                          {filteredForaniaParishes.length} {filteredForaniaParishes.length === 1 ? 'paróquia' : 'paróquias'}
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-300 text-slate-800 font-bold uppercase text-[9.5px]">
                              {isFull && (
                                <>
                                  <th className="py-2 px-3 border-r border-slate-200 w-[35%]">Paróquia / Endereço / Contato</th>
                                  <th className="py-2 px-3 border-r border-slate-200 whitespace-nowrap w-[17%]">CNPJ</th>
                                  <th className="py-2 px-3 border-r border-slate-200 w-[28%]">Padre(s) e Função</th>
                                  <th className="py-2 px-3 w-[20%]">Diácono(s)</th>
                                </>
                              )}
                              {isSimplified && (
                                <>
                                  <th className="py-2 px-3 border-r border-slate-200 w-[40%]">Paróquia</th>
                                  <th className="py-2 px-3 border-r border-slate-200 whitespace-nowrap w-[19%]">CNPJ</th>
                                  <th className="py-2 px-3 w-[41%]">Clero Responsável</th>
                                </>
                              )}
                              {isCompact && (
                                <>
                                  <th className="py-1.5 px-3 border-r border-slate-200 w-[42%]">Paróquia</th>
                                  <th className="py-1.5 px-3 border-r border-slate-200 whitespace-nowrap w-[19%]">CNPJ</th>
                                  <th className="py-1.5 px-3 border-r border-slate-200 w-[26%]">Pároco / Resp.</th>
                                  <th className="py-1.5 px-3 text-right whitespace-nowrap w-[13%]">Clero</th>
                                </>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {filteredForaniaParishes.length > 0 ? (
                              filteredForaniaParishes.map((parish, pIdx) => {
                                const clergyData = getParishClergy(parish, clergy);
                                const primaryPriest = clergyData.priests[0];
                                const clergyNames = [
                                  ...clergyData.priests.map(pr => pr.name),
                                  ...clergyData.deacons
                                ];
                                return (
                                  <tr key={`dio-rep-par-${parish.id || pIdx}`}>
                                    {isFull && (
                                      <>
                                        <td className="py-2 px-3 align-top border-r border-slate-200">
                                          <p className="font-bold text-slate-900 uppercase text-[11px] leading-tight">{parish.name}</p>
                                          {(parish.address_neighborhood || parish.address_city) && (
                                            <p className="text-[10px] text-slate-600 mt-0.5">
                                              {[
                                                parish.address_neighborhood,
                                                parish.address_city ? `${parish.address_city}${parish.address_state ? `/${parish.address_state}` : ''}` : ''
                                              ].filter(Boolean).join(' · ')}
                                            </p>
                                          )}
                                          {(parish.phone || parish.email) && (
                                            <p className="text-[9.5px] text-slate-500 mt-0.5 break-all">
                                              {[parish.phone ? `Tel: ${parish.phone}` : '', parish.email].filter(Boolean).join(' · ')}
                                            </p>
                                          )}
                                        </td>
                                        <td className="py-2 px-3 align-top border-r border-slate-200 font-mono font-semibold text-slate-800 text-[10.5px] whitespace-nowrap tabular-nums">
                                          {formatCNPJ(parish.cnpj)}
                                        </td>
                                        <td className="py-2 px-3 align-top border-r border-slate-200">
                                          {clergyData.priests.length > 0 ? (
                                            <div className="space-y-1">
                                              {clergyData.priests.map((p, idx) => (
                                                <div key={`dio-priest-${p.name}-${idx}`} className="leading-tight">
                                                  <p className="font-semibold text-slate-900 text-[11px]">{p.name}</p>
                                                  <p className="text-[9px] text-slate-500 uppercase">{p.role}</p>
                                                </div>
                                              ))}
                                            </div>
                                          ) : (
                                            <span className="text-slate-400 italic text-[11px]">A designar</span>
                                          )}
                                        </td>
                                        <td className="py-2 px-3 align-top">
                                          {clergyData.deacons.length > 0 ? (
                                            <div className="space-y-0.5">
                                              {clergyData.deacons.map((d, idx) => (
                                                <p key={`dio-deacon-${d}-${idx}`} className="text-slate-700 text-[11px] leading-tight">{d}</p>
                                              ))}
                                            </div>
                                          ) : (
                                            <span className="text-slate-400 text-[11px]">—</span>
                                          )}
                                        </td>
                                      </>
                                    )}

                                    {isSimplified && (
                                      <>
                                        <td className="py-1.5 px-3 align-top border-r border-slate-200 font-semibold text-slate-900 uppercase text-[11px] leading-tight">
                                          {parish.name}
                                        </td>
                                        <td className="py-1.5 px-3 align-top border-r border-slate-200 font-mono font-semibold text-slate-800 text-[10.5px] whitespace-nowrap tabular-nums">
                                          {formatCNPJ(parish.cnpj)}
                                        </td>
                                        <td className="py-1.5 px-3 align-top text-slate-700 text-[11px] leading-snug">
                                          {clergyNames.length > 0 ? clergyNames.join(' · ') : <span className="text-slate-400 italic">A designar</span>}
                                        </td>
                                      </>
                                    )}

                                    {isCompact && (
                                      <>
                                        <td className="py-1.5 px-3 align-middle border-r border-slate-200 font-semibold text-slate-900 uppercase text-[10.5px] leading-tight">
                                          {parish.name}
                                        </td>
                                        <td className="py-1.5 px-3 align-middle border-r border-slate-200 font-mono font-semibold text-slate-800 text-[10.5px] whitespace-nowrap tabular-nums">
                                          {formatCNPJ(parish.cnpj)}
                                        </td>
                                        <td className="py-1.5 px-3 align-middle border-r border-slate-200 text-slate-700 text-[10.5px] leading-tight">
                                          {primaryPriest ? primaryPriest.name : <span className="text-slate-400 italic">A designar</span>}
                                        </td>
                                        <td className="py-1.5 px-3 align-middle text-right text-slate-700 text-[10.5px] whitespace-nowrap tabular-nums">
                                          {formatCompactClergyCount(clergyData.priests.length, clergyData.deacons.length)}
                                        </td>
                                      </>
                                    )}
                                  </tr>
                                );
                              })
                            ) : (
                              <tr>
                                <td colSpan={isSimplified ? 3 : 4} className="py-3 text-center text-slate-400 italic text-xs">
                                  Nenhuma paróquia vinculada.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                });

                if (reportForaniaFilter === 'all' && parishesWithoutForania.length > 0) {
                  const unassigned = sortParishes(
                    reportSearch.trim()
                      ? parishesWithoutForania.filter(p => {
                          const q = reportSearch.toLowerCase().trim();
                          const cData = getParishClergy(p, clergy);
                          return (
                            p.name.toLowerCase().includes(q) ||
                            (p.cnpj && p.cnpj.toLowerCase().includes(q)) ||
                            cData.priests.some(pr => pr.name.toLowerCase().includes(q)) ||
                            cData.deacons.some(d => d.toLowerCase().includes(q))
                          );
                        })
                      : parishesWithoutForania,
                    reportParishesByForaniaSort
                  );

                  if (unassigned.length > 0) {
                    if (blocks.length > 0) {
                      const brk = renderPageBreakDivider('brk-unassigned');
                      if (brk) blocks.push(brk);
                    }
                    blocks.push(
                      <div key="dio-rep-unassigned" className={cn('border border-slate-300 overflow-hidden', blocks.length > 0 && reportPrintMode === 'continuous' ? 'mt-5' : '')}>
                        <div className="bg-slate-100 text-slate-900 px-3 py-2 flex items-center justify-between border-b border-slate-300">
                          <span className="font-bold text-[11.5px] uppercase tracking-wide">Sem Forania Definida</span>
                          <span className="text-[10.5px] font-semibold text-slate-600 tabular-nums">{unassigned.length}</span>
                        </div>
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-300 text-slate-800 font-bold uppercase text-[9.5px]">
                              <th className="py-2 px-3 border-r border-slate-200 w-[40%]">Paróquia</th>
                              <th className="py-2 px-3 border-r border-slate-200 whitespace-nowrap w-[19%]">CNPJ</th>
                              <th className="py-2 px-3 w-[41%]">Clero</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {unassigned.map((parish, pIdx) => {
                              const cData = getParishClergy(parish, clergy);
                              const names = [...cData.priests.map(pr => pr.name), ...cData.deacons];
                              return (
                                <tr key={`dio-rep-un-par-${parish.id || pIdx}`}>
                                  <td className="py-1.5 px-3 font-semibold text-slate-900 uppercase text-[11px] border-r border-slate-200">{parish.name}</td>
                                  <td className="py-1.5 px-3 font-mono font-semibold text-slate-800 text-[10.5px] whitespace-nowrap border-r border-slate-200">{formatCNPJ(parish.cnpj)}</td>
                                  <td className="py-1.5 px-3 text-[11px] text-slate-700">{names.length > 0 ? names.join(' · ') : '—'}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  }
                }

                return blocks.length > 0 ? (
                  <div>{blocks}</div>
                ) : (
                  <p className="py-10 text-center text-xs text-slate-400 italic">Nenhum registro encontrado para os filtros aplicados.</p>
                );
              })()}

              {/* Model 2: forania_summary */}
              {reportType === 'forania_summary' && (() => {
                const rows = (reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter))
                  .filter(f => {
                    const q = reportSearch.toLowerCase().trim();
                    if (!q) return true;
                    return f.name.toLowerCase().includes(q) || (f.priest_name && f.priest_name.toLowerCase().includes(q));
                  })
                  .map(forania => {
                    const foraniaParishes = parishes.filter(p => p.forania_id === forania.id);
                    let priests = 0;
                    let deacons = 0;
                    foraniaParishes.forEach(p => {
                      const cData = getParishClergy(p, clergy);
                      priests += cData.priests.length;
                      deacons += cData.deacons.length;
                    });
                    return { forania, parishesCount: foraniaParishes.length, priests, deacons };
                  });

                const totalParishes = rows.reduce((acc, r) => acc + r.parishesCount, 0);
                const totalPriests = rows.reduce((acc, r) => acc + r.priests, 0);
                const totalDeacons = rows.reduce((acc, r) => acc + r.deacons, 0);

                return (
                  <div className="border border-slate-300 overflow-hidden">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-300 text-slate-900 font-bold uppercase text-[9.5px]">
                          {(isFull || isCompact) && <th className="py-2 px-3 border-r border-slate-200 w-16 text-center">Cód.</th>}
                          <th className="py-2 px-3 border-r border-slate-200">Forania</th>
                          {!isCompact && <th className="py-2 px-3 border-r border-slate-200">Vigário Forâneo</th>}
                          <th className="py-2 px-3 text-right w-24 border-r border-slate-200">Paróquias</th>
                          {isFull && (
                            <>
                              <th className="py-2 px-3 text-right w-20 border-r border-slate-200">Padres</th>
                              <th className="py-2 px-3 text-right w-20 border-r border-slate-200">Diáconos</th>
                              <th className="py-2 px-3 text-right w-20">Total Clero</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {rows.map(({ forania, parishesCount, priests, deacons }, fIdx) => (
                          <tr key={`dio-rep-sum-for-${forania.id || fIdx}`}>
                            {(isFull || isCompact) && (
                              <td className="py-1.5 px-3 text-center font-mono text-slate-600 border-r border-slate-200 tabular-nums">
                                {forania.code || '—'}
                              </td>
                            )}
                            <td className="py-1.5 px-3 font-semibold text-slate-900 uppercase border-r border-slate-200">
                              {forania.name}
                            </td>
                            {!isCompact && (
                              <td className="py-1.5 px-3 text-slate-800 border-r border-slate-200">
                                {forania.priest_name ? `Pe. ${forania.priest_name}` : <span className="text-slate-400 italic">A designar</span>}
                              </td>
                            )}
                            <td className="py-1.5 px-3 text-right font-semibold text-slate-900 border-r border-slate-200 tabular-nums">
                              {parishesCount}
                            </td>
                            {isFull && (
                              <>
                                <td className="py-1.5 px-3 text-right text-slate-700 border-r border-slate-200 tabular-nums">{priests}</td>
                                <td className="py-1.5 px-3 text-right text-slate-700 border-r border-slate-200 tabular-nums">{deacons}</td>
                                <td className="py-1.5 px-3 text-right font-semibold text-slate-900 tabular-nums">{priests + deacons}</td>
                              </>
                            )}
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-50 border-t border-slate-300 font-bold text-slate-900">
                          <td colSpan={isCompact ? 2 : isFull ? 3 : 2} className="py-2 px-3 uppercase text-[10px] border-r border-slate-200">
                            Total ({rows.length} {rows.length === 1 ? 'forania' : 'foranias'})
                          </td>
                          <td className="py-2 px-3 text-right border-r border-slate-200 tabular-nums">{totalParishes}</td>
                          {isFull && (
                            <>
                              <td className="py-2 px-3 text-right border-r border-slate-200 tabular-nums">{totalPriests}</td>
                              <td className="py-2 px-3 text-right border-r border-slate-200 tabular-nums">{totalDeacons}</td>
                              <td className="py-2 px-3 text-right tabular-nums">{totalPriests + totalDeacons}</td>
                            </>
                          )}
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                );
              })()}

              {/* Model 3: clergy_directory */}
              {reportType === 'clergy_directory' && (() => {
                const filteredClergy = getFilteredClergy();

                if (reportClergyGroupBy === 'forania') {
                  const foraniasToDisplay = reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter);
                  const blocks: React.ReactNode[] = [];

                  foraniasToDisplay.forEach((forania, fIdx) => {
                    const clergyInForania = filteredClergy
                      .filter(c => {
                        const parish = parishes.find(p => p.id === c.parish_id);
                        return (parish?.forania_id || c.forania_id) === forania.id;
                      })
                      .sort((a, b) => {
                        const rankA = getClergyRoleRank(a.role);
                        const rankB = getClergyRoleRank(b.role);
                        if (rankA !== rankB) return rankA - rankB;
                        return a.name.localeCompare(b.name);
                      });

                    if (clergyInForania.length === 0 && (reportSearch.trim() || reportClergyRoleFilter !== 'all')) return;

                    if (blocks.length > 0) {
                      const brk = renderPageBreakDivider(`brk-cf-${forania.id || fIdx}`);
                      if (brk) blocks.push(brk);
                    }

                    blocks.push(
                      <div key={`dio-rep-c-for-${forania.id || fIdx}`} className={cn('border border-slate-300 overflow-hidden', blocks.length > 0 && reportPrintMode === 'continuous' ? 'mt-5' : '')}>
                        <div className="bg-slate-100 text-slate-900 px-3 py-2 flex items-center justify-between border-b border-slate-300">
                          <span className="font-bold text-[11.5px] uppercase tracking-wide">
                            {forania.code ? `FORANIA ${forania.code} — ` : 'FORANIA '}{forania.name}
                          </span>
                          <span className="text-[10.5px] font-semibold text-slate-600 tabular-nums">{clergyInForania.length}</span>
                        </div>
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-300 text-slate-800 font-bold uppercase text-[9.5px]">
                              <th className="py-1.5 px-3 border-r border-slate-200">Nome</th>
                              <th className="py-1.5 px-3 border-r border-slate-200 w-[20%]">Função</th>
                              {!isCompact && <th className="py-1.5 px-3 border-r border-slate-200 w-[28%]">Paróquia</th>}
                              {isFull && <th className="py-1.5 px-3 w-[24%]">Telefone / E-mail</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {clergyInForania.length > 0 ? clergyInForania.map((c, cIdx) => {
                              const parish = parishes.find(p => p.id === c.parish_id);
                              return (
                                <tr key={`dio-rep-c-row-${c.id || cIdx}`}>
                                  <td className="py-1.5 px-3 font-semibold text-slate-900 border-r border-slate-200">{c.name}</td>
                                  <td className="py-1.5 px-3 text-slate-700 uppercase text-[10px] border-r border-slate-200">{c.role || 'Clérigo'}</td>
                                  {!isCompact && (
                                    <td className="py-1.5 px-3 text-slate-800 border-r border-slate-200">{parish ? parish.name : 'Cúria / Geral'}</td>
                                  )}
                                  {isFull && (
                                    <td className="py-1.5 px-3 text-slate-600 text-[10.5px] break-all">
                                      {[c.phone, c.email].filter(Boolean).join(' · ') || '—'}
                                    </td>
                                  )}
                                </tr>
                              );
                            }) : (
                              <tr>
                                <td colSpan={isFull ? 4 : isCompact ? 2 : 3} className="py-2.5 text-center text-slate-400 italic text-xs">
                                  Nenhum registro nesta forania.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    );
                  });

                  return <div>{blocks}</div>;
                }

                if (reportClergyGroupBy === 'role') {
                  const rolesList = Array.from(new Set(filteredClergy.map(c => c.role || 'Outros'))).sort((a, b) => {
                    const rankA = getClergyRoleRank(a);
                    const rankB = getClergyRoleRank(b);
                    if (rankA !== rankB) return rankA - rankB;
                    return a.localeCompare(b);
                  });
                  const blocks: React.ReactNode[] = [];

                  rolesList.forEach((roleName, rIdx) => {
                    const clergyInRole = filteredClergy
                      .filter(c => (c.role || 'Outros') === roleName)
                      .sort((a, b) => a.name.localeCompare(b.name));

                    if (blocks.length > 0) {
                      const brk = renderPageBreakDivider(`brk-cr-${roleName}-${rIdx}`);
                      if (brk) blocks.push(brk);
                    }

                    blocks.push(
                      <div key={`dio-rep-role-box-${roleName}-${rIdx}`} className={cn('border border-slate-300 overflow-hidden', blocks.length > 0 && reportPrintMode === 'continuous' ? 'mt-5' : '')}>
                        <div className="bg-slate-100 text-slate-900 px-3 py-2 flex items-center justify-between border-b border-slate-300">
                          <div className="flex items-center gap-2">
                            <ShieldCheck size={14} className="text-slate-600" />
                            <span className="font-bold text-[11.5px] uppercase tracking-wide">{roleName}</span>
                          </div>
                          <span className="text-[10.5px] font-semibold text-slate-600 tabular-nums">{clergyInRole.length}</span>
                        </div>
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-300 text-slate-800 font-bold uppercase text-[9.5px]">
                              <th className="py-1.5 px-3 border-r border-slate-200">Nome</th>
                              {!isCompact && <th className="py-1.5 px-3 border-r border-slate-200 w-[30%]">Paróquia</th>}
                              <th className="py-1.5 px-3 border-r border-slate-200 w-[20%]">Forania</th>
                              {isFull && <th className="py-1.5 px-3 w-[24%]">Telefone / E-mail</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {clergyInRole.map((c, cIdx) => {
                              const parish = parishes.find(p => p.id === c.parish_id);
                              const forania = foraries.find(f => f.id === (parish?.forania_id || c.forania_id));
                              return (
                                <tr key={`dio-rep-role-c-${c.id || cIdx}`}>
                                  <td className="py-1.5 px-3 font-semibold text-slate-900 border-r border-slate-200">{c.name}</td>
                                  {!isCompact && (
                                    <td className="py-1.5 px-3 text-slate-800 border-r border-slate-200">{parish ? parish.name : 'Cúria / Geral'}</td>
                                  )}
                                  <td className="py-1.5 px-3 text-slate-700 border-r border-slate-200">{forania ? forania.name : '—'}</td>
                                  {isFull && (
                                    <td className="py-1.5 px-3 text-slate-600 text-[10.5px] break-all">
                                      {[c.phone, c.email].filter(Boolean).join(' · ') || '—'}
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  });

                  return <div>{blocks}</div>;
                }

                return (
                  <div className="border border-slate-300 overflow-hidden">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-300 text-slate-900 font-bold uppercase text-[9.5px]">
                          <th className="py-2 px-3 border-r border-slate-200">Nome</th>
                          <th className="py-2 px-3 border-r border-slate-200 w-[18%]">Função</th>
                          {!isCompact && <th className="py-2 px-3 border-r border-slate-200 w-[26%]">Paróquia</th>}
                          {isFull && <th className="py-2 px-3 border-r border-slate-200 w-[14%]">Forania</th>}
                          {isFull && <th className="py-2 px-3 w-[22%]">Telefone / E-mail</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {filteredClergy.length > 0 ? filteredClergy.slice().sort((a, b) => a.name.localeCompare(b.name)).map((c, cIdx) => {
                          const parish = parishes.find(p => p.id === c.parish_id);
                          const forania = foraries.find(f => f.id === (parish?.forania_id || c.forania_id));
                          return (
                            <tr key={`dio-rep-flat-c-${c.id || cIdx}`}>
                              <td className="py-1.5 px-3 font-semibold text-slate-900 border-r border-slate-200">{c.name}</td>
                              <td className="py-1.5 px-3 text-slate-700 uppercase text-[10px] border-r border-slate-200">{c.role || 'Clérigo'}</td>
                              {!isCompact && (
                                <td className="py-1.5 px-3 text-slate-800 border-r border-slate-200">{parish ? parish.name : 'Cúria / Geral'}</td>
                              )}
                              {isFull && (
                                <td className="py-1.5 px-3 text-slate-700 border-r border-slate-200">{forania ? forania.name : '—'}</td>
                              )}
                              {isFull && (
                                <td className="py-1.5 px-3 text-slate-600 text-[10.5px] break-all">
                                  {[c.phone, c.email].filter(Boolean).join(' · ') || '—'}
                                </td>
                              )}
                            </tr>
                          );
                        }) : (
                          <tr>
                            <td colSpan={isFull ? 5 : isCompact ? 2 : 3} className="py-4 text-center text-slate-400 italic text-xs">
                              Nenhum clérigo encontrado.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                );
              })()}

              {/* Model 4: parishes_cnpj_list */}
              {reportType === 'parishes_cnpj_list' && (
                <div className="border border-slate-300 overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-300 text-slate-900 font-bold uppercase text-[9.5px]">
                        <th className="py-2 px-3 border-r border-slate-200">Paróquia</th>
                        <th className="py-2 px-3 border-r border-slate-200 whitespace-nowrap w-[19%]">CNPJ</th>
                        {!isCompact && <th className="py-2 px-3 border-r border-slate-200 w-[18%]">Forania</th>}
                        {isSimplified && <th className="py-2 px-3 w-[20%]">Cidade</th>}
                        {isFull && <th className="py-2 px-3 border-r border-slate-200 w-[22%]">Bairro / Cidade</th>}
                        {isFull && <th className="py-2 px-3 w-[18%]">Contato</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sortParishes(
                        parishes.filter(p => {
                          if (reportForaniaFilter !== 'all' && p.forania_id !== reportForaniaFilter) return false;
                          const q = reportSearch.toLowerCase().trim();
                          if (!q) return true;
                          return p.name.toLowerCase().includes(q) || (p.cnpj && p.cnpj.toLowerCase().includes(q));
                        }),
                        reportParishesCnpjSort
                      ).map((p, pIdx) => {
                        const f = foraries.find(forania => forania.id === p.forania_id);
                        return (
                          <tr key={`dio-rep-cnpj-p-${p.id || pIdx}`}>
                            <td className="py-1.5 px-3 font-semibold text-slate-900 border-r border-slate-200">{p.name}</td>
                            <td className="py-1.5 px-3 font-mono font-semibold text-slate-800 whitespace-nowrap tabular-nums border-r border-slate-200">
                              {formatCNPJ(p.cnpj)}
                            </td>
                            {!isCompact && (
                              <td className="py-1.5 px-3 text-slate-700 border-r border-slate-200">{f ? f.name : 'Sem Forania'}</td>
                            )}
                            {isSimplified && (
                              <td className="py-1.5 px-3 text-slate-600">{p.address_city || '—'}</td>
                            )}
                            {isFull && (
                              <td className="py-1.5 px-3 text-slate-600 border-r border-slate-200">
                                {[p.address_neighborhood, p.address_city].filter(Boolean).join(' · ') || '—'}
                              </td>
                            )}
                            {isFull && (
                              <td className="py-1.5 px-3 text-slate-600 text-[10.5px] break-all">
                                {[p.phone, p.email].filter(Boolean).join(' · ') || '—'}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="mt-8">
              <StandardReportFooter inst={institution} hidePagination />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
