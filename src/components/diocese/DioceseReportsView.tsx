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

  const supportsGrouping =
    reportType === 'parishes_by_forania' ||
    (reportType === 'clergy_directory' && reportClergyGroupBy !== 'none');

  const isCompact = reportDetailMode === 'resumido';
  const isSimplified = reportDetailMode === 'simplificado';
  const isFull = reportDetailMode === 'completo';

  const parishesWithoutForania = parishes.filter(
    p => !p.forania_id || !foraries.some(f => f.id === p.forania_id)
  );

  const labelClass = 'flex items-center h-4 text-[11px] font-medium text-slate-500 leading-none mb-1.5 whitespace-nowrap';
  const controlClass =
    'w-full h-9 bg-white border border-slate-300 rounded-md px-2.5 text-[12px] font-medium text-slate-800 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200 transition-colors disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed';

  const formatLabel =
    reportDetailMode === 'completo'
      ? 'Completo'
      : reportDetailMode === 'simplificado'
      ? 'Simplificado'
      : 'Resumido';

  const printSummaryText = [
    reportOrientation === 'landscape' ? 'Paisagem' : 'Retrato',
    supportsGrouping
      ? reportPrintMode === 'group_per_page'
        ? 'Separado por grupo'
        : 'Contínuo'
      : 'Contínuo',
    includeEmissionDate ? 'Com data' : 'Sem data'
  ].join(' · ');

  return (
    <div className="max-w-7xl mx-auto space-y-4 pb-16 print:hidden">
      <PageHeader
        title="Relatórios e Impressão"
        description="Configure os filtros e gere a impressão ou o arquivo PDF dos relatórios diocesanos."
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

      {/* 4 Report Model Selector Cards */}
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

      {/* Unified Filter & Print Settings Panel — Identical h-9 native selects/inputs across both rows */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 text-[12px]">
            <span className="font-semibold text-slate-800">Configuração e filtros</span>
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

        {/* Row 1: Data Filters */}
        <div className="px-4 py-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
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

        {/* Row 2: Print & PDF Settings — Symmetrical 3-column grid of uniform h-9 selects */}
        <div className="px-4 py-3.5 bg-slate-50/70 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="min-w-0">
            <label htmlFor="dio-rep-orientation" className={labelClass}>Orientação</label>
            <select
              id="dio-rep-orientation"
              value={reportOrientation}
              onChange={(e) => setReportOrientation(e.target.value as DioceseReportOrientation)}
              className={cn(controlClass, 'cursor-pointer')}
            >
              <option value="landscape">Paisagem (A4 — 297 × 210 mm)</option>
              <option value="portrait">Retrato (A4 — 210 × 297 mm)</option>
            </select>
          </div>

          <div className="min-w-0">
            <label htmlFor="dio-rep-pagination" className={labelClass}>Paginação</label>
            <select
              id="dio-rep-pagination"
              value={supportsGrouping ? reportPrintMode : 'continuous'}
              disabled={!supportsGrouping}
              onChange={(e) => setReportPrintMode(e.target.value as DioceseReportPrintMode)}
              className={cn(controlClass, supportsGrouping ? 'cursor-pointer' : '')}
            >
              <option value="continuous">Contínuo</option>
              {supportsGrouping && (
                <option value="group_per_page">Separar por grupo</option>
              )}
            </select>
          </div>

          <div className="min-w-0">
            <label htmlFor="dio-rep-emission" className={labelClass}>Data de emissão</label>
            <select
              id="dio-rep-emission"
              value={includeEmissionDate ? 'show' : 'hide'}
              onChange={(e) => setIncludeEmissionDate(e.target.value === 'show')}
              className={cn(controlClass, 'cursor-pointer')}
            >
              <option value="hide">Não exibir</option>
              <option value="show">Exibir data</option>
            </select>
          </div>
        </div>
      </div>

      {/* Clean Full-Width Filtered Records Panel (no fake A4 frame, no resizing on orientation toggle) */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-semibold text-slate-800">{getReportTitle()}</span>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <span className="text-slate-600">{formatLabel}</span>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <span className="text-slate-500">{printSummaryText}</span>
          </div>
          <span className="text-[11px] text-slate-500">
            Cabeçalho, rodapé e quebras de página são aplicados na impressão e no PDF.
          </span>
        </div>

        <div className="p-4 space-y-4">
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

              blocks.push(
                <div
                  key={`dio-rep-for-${forania.id || fIdx}`}
                  className="border border-slate-200 rounded-md overflow-hidden"
                >
                  <div className="bg-slate-50 text-slate-900 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200">
                    <div className="flex items-center gap-2 flex-wrap">
                      <MapIcon size={14} className="text-slate-500 shrink-0" />
                      <span className="font-semibold text-[11.5px] uppercase tracking-wide">
                        {forania.code ? `Forania ${forania.code} — ` : 'Forania '}
                        {forania.name}
                      </span>
                      {forania.priest_name && isFull && (
                        <span className="text-[11px] text-slate-500 font-normal">
                          · Padre Forâneo: <strong className="text-slate-800 font-semibold">Pe. {forania.priest_name}</strong>
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-slate-500 tabular-nums whitespace-nowrap">
                      {filteredForaniaParishes.length} {filteredForaniaParishes.length === 1 ? 'paróquia' : 'paróquias'}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-white border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px]">
                          {isFull && (
                            <>
                              <th className="py-2 px-3.5 border-r border-slate-100 w-[35%]">Paróquia / Endereço / Contato</th>
                              <th className="py-2 px-3.5 border-r border-slate-100 whitespace-nowrap w-[17%]">CNPJ</th>
                              <th className="py-2 px-3.5 border-r border-slate-100 w-[28%]">Padre(s) e Função</th>
                              <th className="py-2 px-3.5 w-[20%]">Diácono(s)</th>
                            </>
                          )}
                          {isSimplified && (
                            <>
                              <th className="py-2 px-3.5 border-r border-slate-100 w-[40%]">Paróquia</th>
                              <th className="py-2 px-3.5 border-r border-slate-100 whitespace-nowrap w-[19%]">CNPJ</th>
                              <th className="py-2 px-3.5 w-[41%]">Clero Responsável</th>
                            </>
                          )}
                          {isCompact && (
                            <>
                              <th className="py-2 px-3.5 border-r border-slate-100 w-[42%]">Paróquia</th>
                              <th className="py-2 px-3.5 border-r border-slate-100 whitespace-nowrap w-[19%]">CNPJ</th>
                              <th className="py-2 px-3.5 border-r border-slate-100 w-[26%]">Pároco / Resp.</th>
                              <th className="py-2 px-3.5 text-right whitespace-nowrap w-[13%]">Clero</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredForaniaParishes.length > 0 ? (
                          filteredForaniaParishes.map((parish, pIdx) => {
                            const clergyData = getParishClergy(parish, clergy);
                            const primaryPriest = clergyData.priests[0];
                            const clergyNames = [
                              ...clergyData.priests.map(pr => pr.name),
                              ...clergyData.deacons
                            ];
                            return (
                              <tr key={`dio-rep-par-${parish.id || pIdx}`} className="hover:bg-slate-50/50">
                                {isFull && (
                                  <>
                                    <td className="py-2 px-3.5 align-top border-r border-slate-100">
                                      <p className="font-semibold text-slate-900 uppercase text-[11.5px] leading-tight">{parish.name}</p>
                                      {(parish.address_neighborhood || parish.address_city) && (
                                        <p className="text-[10.5px] text-slate-600 mt-0.5">
                                          {[
                                            parish.address_neighborhood,
                                            parish.address_city ? `${parish.address_city}${parish.address_state ? `/${parish.address_state}` : ''}` : ''
                                          ].filter(Boolean).join(' · ')}
                                        </p>
                                      )}
                                      {(parish.phone || parish.email) && (
                                        <p className="text-[10px] text-slate-500 mt-0.5 break-all">
                                          {[parish.phone ? `Tel: ${parish.phone}` : '', parish.email].filter(Boolean).join(' · ')}
                                        </p>
                                      )}
                                    </td>
                                    <td className="py-2 px-3.5 align-top border-r border-slate-100 font-mono font-medium text-slate-800 text-[11px] whitespace-nowrap tabular-nums">
                                      {formatCNPJ(parish.cnpj)}
                                    </td>
                                    <td className="py-2 px-3.5 align-top border-r border-slate-100">
                                      {clergyData.priests.length > 0 ? (
                                        <div className="space-y-1">
                                          {clergyData.priests.map((p, idx) => (
                                            <div key={`dio-priest-${p.name}-${idx}`} className="leading-tight">
                                              <p className="font-medium text-slate-900 text-[11.5px]">{p.name}</p>
                                              <p className="text-[9.5px] text-slate-500 uppercase">{p.role}</p>
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <span className="text-slate-400 italic text-[11px]">A designar</span>
                                      )}
                                    </td>
                                    <td className="py-2 px-3.5 align-top">
                                      {clergyData.deacons.length > 0 ? (
                                        <div className="space-y-0.5">
                                          {clergyData.deacons.map((d, idx) => (
                                            <p key={`dio-deacon-${d}-${idx}`} className="text-slate-700 text-[11.5px] leading-tight">{d}</p>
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
                                    <td className="py-2 px-3.5 align-top border-r border-slate-100 font-semibold text-slate-900 uppercase text-[11.5px] leading-tight">
                                      {parish.name}
                                    </td>
                                    <td className="py-2 px-3.5 align-top border-r border-slate-100 font-mono font-medium text-slate-800 text-[11px] whitespace-nowrap tabular-nums">
                                      {formatCNPJ(parish.cnpj)}
                                    </td>
                                    <td className="py-2 px-3.5 align-top text-slate-700 text-[11.5px] leading-snug">
                                      {clergyNames.length > 0 ? clergyNames.join(' · ') : <span className="text-slate-400 italic">A designar</span>}
                                    </td>
                                  </>
                                )}

                                {isCompact && (
                                  <>
                                    <td className="py-1.5 px-3.5 align-middle border-r border-slate-100 font-semibold text-slate-900 uppercase text-[11px] leading-tight">
                                      {parish.name}
                                    </td>
                                    <td className="py-1.5 px-3.5 align-middle border-r border-slate-100 font-mono font-medium text-slate-800 text-[11px] whitespace-nowrap tabular-nums">
                                      {formatCNPJ(parish.cnpj)}
                                    </td>
                                    <td className="py-1.5 px-3.5 align-middle border-r border-slate-100 text-slate-700 text-[11px] leading-tight">
                                      {primaryPriest ? primaryPriest.name : <span className="text-slate-400 italic">A designar</span>}
                                    </td>
                                    <td className="py-1.5 px-3.5 align-middle text-right text-slate-700 text-[11px] whitespace-nowrap tabular-nums">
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
                blocks.push(
                  <div key="dio-rep-unassigned" className="border border-slate-200 rounded-md overflow-hidden">
                    <div className="bg-slate-50 text-slate-900 px-3.5 py-2 flex items-center justify-between border-b border-slate-200">
                      <span className="font-semibold text-[11.5px] uppercase tracking-wide">Sem Forania Definida</span>
                      <span className="text-[11px] font-medium text-slate-500 tabular-nums">{unassigned.length}</span>
                    </div>
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-white border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px]">
                          <th className="py-2 px-3.5 border-r border-slate-100 w-[40%]">Paróquia</th>
                          <th className="py-2 px-3.5 border-r border-slate-100 whitespace-nowrap w-[19%]">CNPJ</th>
                          <th className="py-2 px-3.5 w-[41%]">Clero</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {unassigned.map((parish, pIdx) => {
                          const cData = getParishClergy(parish, clergy);
                          const names = [...cData.priests.map(pr => pr.name), ...cData.deacons];
                          return (
                            <tr key={`dio-rep-un-par-${parish.id || pIdx}`}>
                              <td className="py-2 px-3.5 font-semibold text-slate-900 uppercase text-[11.5px] border-r border-slate-100">{parish.name}</td>
                              <td className="py-2 px-3.5 font-mono font-medium text-slate-800 text-[11px] whitespace-nowrap border-r border-slate-100">{formatCNPJ(parish.cnpj)}</td>
                              <td className="py-2 px-3.5 text-[11.5px] text-slate-700">{names.length > 0 ? names.join(' · ') : '—'}</td>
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
              <div className="space-y-4">{blocks}</div>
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
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px]">
                      {(isFull || isCompact) && <th className="py-2 px-3.5 border-r border-slate-100 w-16 text-center">Cód.</th>}
                      <th className="py-2 px-3.5 border-r border-slate-100">Forania</th>
                      {!isCompact && <th className="py-2 px-3.5 border-r border-slate-100">Vigário Forâneo</th>}
                      <th className="py-2 px-3.5 text-right w-24 border-r border-slate-100">Paróquias</th>
                      {isFull && (
                        <>
                          <th className="py-2 px-3.5 text-right w-20 border-r border-slate-100">Padres</th>
                          <th className="py-2 px-3.5 text-right w-20 border-r border-slate-100">Diáconos</th>
                          <th className="py-2 px-3.5 text-right w-24">Total Clero</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map(({ forania, parishesCount, priests, deacons }, fIdx) => (
                      <tr key={`dio-rep-sum-for-${forania.id || fIdx}`} className="hover:bg-slate-50/50">
                        {(isFull || isCompact) && (
                          <td className="py-2 px-3.5 text-center font-mono text-slate-600 border-r border-slate-100 tabular-nums">
                            {forania.code || '—'}
                          </td>
                        )}
                        <td className="py-2 px-3.5 font-semibold text-slate-900 uppercase border-r border-slate-100">
                          {forania.name}
                        </td>
                        {!isCompact && (
                          <td className="py-2 px-3.5 text-slate-800 border-r border-slate-100">
                            {forania.priest_name ? `Pe. ${forania.priest_name}` : <span className="text-slate-400 italic">A designar</span>}
                          </td>
                        )}
                        <td className="py-2 px-3.5 text-right font-semibold text-slate-900 border-r border-slate-100 tabular-nums">
                          {parishesCount}
                        </td>
                        {isFull && (
                          <>
                            <td className="py-2 px-3.5 text-right text-slate-700 border-r border-slate-100 tabular-nums">{priests}</td>
                            <td className="py-2 px-3.5 text-right text-slate-700 border-r border-slate-100 tabular-nums">{deacons}</td>
                            <td className="py-2 px-3.5 text-right font-semibold text-slate-900 tabular-nums">{priests + deacons}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                      <td colSpan={isCompact ? 2 : isFull ? 3 : 2} className="py-2 px-3.5 uppercase text-[10.5px] border-r border-slate-100">
                        Total ({rows.length} {rows.length === 1 ? 'forania' : 'foranias'})
                      </td>
                      <td className="py-2 px-3.5 text-right border-r border-slate-100 tabular-nums">{totalParishes}</td>
                      {isFull && (
                        <>
                          <td className="py-2 px-3.5 text-right border-r border-slate-100 tabular-nums">{totalPriests}</td>
                          <td className="py-2 px-3.5 text-right border-r border-slate-100 tabular-nums">{totalDeacons}</td>
                          <td className="py-2 px-3.5 text-right tabular-nums">{totalPriests + totalDeacons}</td>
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

                blocks.push(
                  <div key={`dio-rep-c-for-${forania.id || fIdx}`} className="border border-slate-200 rounded-md overflow-hidden">
                    <div className="bg-slate-50 text-slate-900 px-3.5 py-2 flex items-center justify-between border-b border-slate-200">
                      <span className="font-semibold text-[11.5px] uppercase tracking-wide">
                        {forania.code ? `Forania ${forania.code} — ` : 'Forania '}{forania.name}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 tabular-nums">{clergyInForania.length}</span>
                    </div>
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-white border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px]">
                          <th className="py-2 px-3.5 border-r border-slate-100">Nome</th>
                          <th className="py-2 px-3.5 border-r border-slate-100 w-[20%]">Função</th>
                          {!isCompact && <th className="py-2 px-3.5 border-r border-slate-100 w-[28%]">Paróquia</th>}
                          {isFull && <th className="py-2 px-3.5 w-[24%]">Telefone / E-mail</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {clergyInForania.length > 0 ? clergyInForania.map((c, cIdx) => {
                          const parish = parishes.find(p => p.id === c.parish_id);
                          return (
                            <tr key={`dio-rep-c-row-${c.id || cIdx}`} className="hover:bg-slate-50/50">
                              <td className="py-2 px-3.5 font-semibold text-slate-900 border-r border-slate-100">{c.name}</td>
                              <td className="py-2 px-3.5 text-slate-700 uppercase text-[10.5px] border-r border-slate-100">{c.role || 'Clérigo'}</td>
                              {!isCompact && (
                                <td className="py-2 px-3.5 text-slate-800 border-r border-slate-100">{parish ? parish.name : 'Cúria / Geral'}</td>
                              )}
                              {isFull && (
                                <td className="py-2 px-3.5 text-slate-600 text-[11px] break-all">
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

              return <div className="space-y-4">{blocks}</div>;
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

                blocks.push(
                  <div key={`dio-rep-role-box-${roleName}-${rIdx}`} className="border border-slate-200 rounded-md overflow-hidden">
                    <div className="bg-slate-50 text-slate-900 px-3.5 py-2 flex items-center justify-between border-b border-slate-200">
                      <div className="flex items-center gap-2">
                        <ShieldCheck size={14} className="text-slate-500" />
                        <span className="font-semibold text-[11.5px] uppercase tracking-wide">{roleName}</span>
                      </div>
                      <span className="text-[11px] font-medium text-slate-500 tabular-nums">{clergyInRole.length}</span>
                    </div>
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-white border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px]">
                          <th className="py-2 px-3.5 border-r border-slate-100">Nome</th>
                          {!isCompact && <th className="py-2 px-3.5 border-r border-slate-100 w-[30%]">Paróquia</th>}
                          <th className="py-2 px-3.5 border-r border-slate-100 w-[20%]">Forania</th>
                          {isFull && <th className="py-2 px-3.5 w-[24%]">Telefone / E-mail</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {clergyInRole.map((c, cIdx) => {
                          const parish = parishes.find(p => p.id === c.parish_id);
                          const forania = foraries.find(f => f.id === (parish?.forania_id || c.forania_id));
                          return (
                            <tr key={`dio-rep-role-c-${c.id || cIdx}`} className="hover:bg-slate-50/50">
                              <td className="py-2 px-3.5 font-semibold text-slate-900 border-r border-slate-100">{c.name}</td>
                              {!isCompact && (
                                <td className="py-2 px-3.5 text-slate-800 border-r border-slate-100">{parish ? parish.name : 'Cúria / Geral'}</td>
                              )}
                              <td className="py-2 px-3.5 text-slate-700 border-r border-slate-100">{forania ? forania.name : '—'}</td>
                              {isFull && (
                                <td className="py-2 px-3.5 text-slate-600 text-[11px] break-all">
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

              return <div className="space-y-4">{blocks}</div>;
            }

            return (
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px]">
                      <th className="py-2 px-3.5 border-r border-slate-100">Nome</th>
                      <th className="py-2 px-3.5 border-r border-slate-100 w-[18%]">Função</th>
                      {!isCompact && <th className="py-2 px-3.5 border-r border-slate-100 w-[26%]">Paróquia</th>}
                      {isFull && <th className="py-2 px-3.5 border-r border-slate-100 w-[14%]">Forania</th>}
                      {isFull && <th className="py-2 px-3.5 w-[22%]">Telefone / E-mail</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredClergy.length > 0 ? filteredClergy.slice().sort((a, b) => a.name.localeCompare(b.name)).map((c, cIdx) => {
                      const parish = parishes.find(p => p.id === c.parish_id);
                      const forania = foraries.find(f => f.id === (parish?.forania_id || c.forania_id));
                      return (
                        <tr key={`dio-rep-flat-c-${c.id || cIdx}`} className="hover:bg-slate-50/50">
                          <td className="py-2 px-3.5 font-semibold text-slate-900 border-r border-slate-100">{c.name}</td>
                          <td className="py-2 px-3.5 text-slate-700 uppercase text-[10.5px] border-r border-slate-100">{c.role || 'Clérigo'}</td>
                          {!isCompact && (
                            <td className="py-2 px-3.5 text-slate-800 border-r border-slate-100">{parish ? parish.name : 'Cúria / Geral'}</td>
                          )}
                          {isFull && (
                            <td className="py-2 px-3.5 text-slate-700 border-r border-slate-100">{forania ? forania.name : '—'}</td>
                          )}
                          {isFull && (
                            <td className="py-2 px-3.5 text-slate-600 text-[11px] break-all">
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
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px]">
                    <th className="py-2 px-3.5 border-r border-slate-100">Paróquia</th>
                    <th className="py-2 px-3.5 border-r border-slate-100 whitespace-nowrap w-[19%]">CNPJ</th>
                    {!isCompact && <th className="py-2 px-3.5 border-r border-slate-100 w-[18%]">Forania</th>}
                    {isSimplified && <th className="py-2 px-3.5 w-[20%]">Cidade</th>}
                    {isFull && <th className="py-2 px-3.5 border-r border-slate-100 w-[22%]">Bairro / Cidade</th>}
                    {isFull && <th className="py-2 px-3.5 w-[18%]">Contato</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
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
                      <tr key={`dio-rep-cnpj-p-${p.id || pIdx}`} className="hover:bg-slate-50/50">
                        <td className="py-2 px-3.5 font-semibold text-slate-900 border-r border-slate-100">{p.name}</td>
                        <td className="py-2 px-3.5 font-mono font-medium text-slate-800 whitespace-nowrap tabular-nums border-r border-slate-100">
                          {formatCNPJ(p.cnpj)}
                        </td>
                        {!isCompact && (
                          <td className="py-2 px-3.5 text-slate-700 border-r border-slate-100">{f ? f.name : 'Sem Forania'}</td>
                        )}
                        {isSimplified && (
                          <td className="py-2 px-3.5 text-slate-600">{p.address_city || '—'}</td>
                        )}
                        {isFull && (
                          <td className="py-2 px-3.5 text-slate-600 border-r border-slate-100">
                            {[p.address_neighborhood, p.address_city].filter(Boolean).join(' · ') || '—'}
                          </td>
                        )}
                        {isFull && (
                          <td className="py-2 px-3.5 text-slate-600 text-[11px] break-all">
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
      </div>
    </div>
  );
}
