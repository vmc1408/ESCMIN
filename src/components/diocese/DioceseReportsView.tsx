import React from 'react';
import {
  Printer,
  FileDown,
  Bookmark,
  Target,
  LayoutGrid,
  Filter,
  Search,
  Church,
  Map as MapIcon,
  MapPin,
  ArrowUpDown,
  Layers,
  ShieldCheck,
  Calendar,
  FileText,
  AlignJustify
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

  const isCompact = reportDetailMode === 'resumido';
  const isSimplified = reportDetailMode === 'simplificado';
  const isFull = reportDetailMode === 'completo';

  const parishesWithoutForania = parishes.filter(
    p => !p.forania_id || !foraries.some(f => f.id === p.forania_id)
  );

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-20 print:hidden">
      <PageHeader
        title="Relatórios e Impressão"
        description="Visualização, impressão e exportação em PDF dos relatórios diocesanos."
        icon={Printer}
      >
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={handlePrint}
            className="h-10 px-4 bg-white border border-slate-200 text-slate-700 rounded-lg text-[10px] font-bold uppercase tracking-widest hover:bg-slate-50 transition-all flex items-center gap-2 shadow-sm cursor-pointer"
            title="Imprimir documento via navegador"
          >
            <Printer size={14} className="text-slate-600" />
            Imprimir
          </button>
          <button
            onClick={handleExportPDF}
            className="h-10 px-4 bg-slate-900 text-white rounded-lg text-[10px] font-bold uppercase tracking-widest hover:bg-slate-800 transition-all flex items-center gap-2 shadow-sm cursor-pointer"
            title="Baixar arquivo PDF formatado"
          >
            <FileDown size={14} className="text-blue-400" />
            Gerar PDF
          </button>
        </div>
      </PageHeader>

      {/* 4 Selectable Report Models */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 print:hidden">
        {[
          {
            id: 'parishes_by_forania' as DioceseReportType,
            title: 'Paróquias por Forania',
            icon: FileDown,
            tag: 'Completo',
            desc: 'CNPJ, padres e diáconos por forania.'
          },
          {
            id: 'forania_summary' as DioceseReportType,
            title: 'Quadro de Foranias',
            icon: Bookmark,
            tag: 'Resumido',
            desc: 'Vigário forâneo e totais por forania.'
          },
          {
            id: 'clergy_directory' as DioceseReportType,
            title: 'Diretório do Clero',
            icon: Target,
            tag: 'Detalhado',
            desc: 'Padres, vigários e diáconos.'
          },
          {
            id: 'parishes_cnpj_list' as DioceseReportType,
            title: 'Paróquias & CNPJ',
            icon: LayoutGrid,
            tag: 'Simplificado',
            desc: 'Relação cadastral com CNPJ.'
          }
        ].map((option, optIdx) => (
          <button
            key={`dio-rep-opt-${option.id || optIdx}-${optIdx}`}
            onClick={() => setReportType(option.id)}
            title={`Selecionar modelo: ${option.title}`}
            className={cn(
              'p-4 rounded-lg border-2 transition-all text-left flex flex-col gap-2 cursor-pointer',
              reportType === option.id
                ? 'bg-slate-800 border-blue-600 text-white shadow-lg'
                : 'bg-white border-slate-200 hover:border-slate-300 text-slate-600 shadow-sm'
            )}
          >
            <div className="flex items-center justify-between w-full gap-2">
              <option.icon size={20} className={reportType === option.id ? 'text-white' : 'text-slate-700'} />
              <span
                className={cn(
                  'text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded',
                  reportType === option.id
                    ? 'bg-blue-600/80 text-white'
                    : 'bg-slate-100 text-slate-600'
                )}
              >
                {option.tag}
              </span>
            </div>
            <div>
              <h3 className="text-[11px] font-bold uppercase tracking-wider leading-tight">{option.title}</h3>
              <p className={cn('text-[10px] mt-1 font-medium leading-snug', reportType === option.id ? 'text-blue-100' : 'text-slate-400')}>
                {option.desc}
              </p>
            </div>
          </button>
        ))}
      </div>

      {/* Filters & Print Options */}
      <div className="space-y-4 p-4 sm:p-5 bg-white rounded-lg border border-slate-200 shadow-sm print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
            <Filter size={14} /> Filtros e Impressão
          </h4>
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-600 bg-slate-50 px-2.5 py-1 border border-slate-200 rounded w-fit whitespace-nowrap">
            {stats.parishesCount} Paróquias • {stats.priestsCount} Padres • {stats.deaconsCount} Diáconos
          </span>
        </div>

        {/* Data Filters Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="space-y-1">
            <label className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.18em] ml-0.5">Forania</label>
            <select
              value={reportForaniaFilter}
              onChange={(e) => setReportForaniaFilter(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-slate-200 cursor-pointer"
            >
              <option value="all">Todas ({foraries.length})</option>
              {foraries.map((f, fIdx) => (
                <option key={`dio-rep-for-opt-${f.id || fIdx}-${fIdx}`} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          {reportType === 'parishes_by_forania' && (
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.18em] ml-0.5 flex items-center gap-1">
                <ArrowUpDown size={11} className="text-slate-400" />
                Ordenar por
              </label>
              <select
                value={reportParishesByForaniaSort}
                onChange={(e) => setReportParishesByForaniaSort(e.target.value as 'name' | 'cnpj')}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-slate-200 cursor-pointer"
              >
                <option value="name">Nome (A-Z)</option>
                <option value="cnpj">CNPJ</option>
              </select>
            </div>
          )}

          {reportType === 'clergy_directory' && (
            <>
              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.18em] ml-0.5 flex items-center gap-1">
                  <ShieldCheck size={11} className="text-slate-400" />
                  Função
                </label>
                <select
                  value={reportClergyRoleFilter}
                  onChange={(e) => setReportClergyRoleFilter(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-slate-200 cursor-pointer"
                >
                  <option value="all">Todas ({clergy.length})</option>
                  {distinctRoles.map((role, rIdx) => (
                    <option key={`dio-rep-role-opt-${role || rIdx}-${rIdx}`} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.18em] ml-0.5 flex items-center gap-1">
                  <Layers size={11} className="text-slate-400" />
                  Agrupar por
                </label>
                <select
                  value={reportClergyGroupBy}
                  onChange={(e) => setReportClergyGroupBy(e.target.value as 'none' | 'forania' | 'role')}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-slate-200 cursor-pointer"
                >
                  <option value="none">Lista geral (A-Z)</option>
                  <option value="forania">Forania</option>
                  <option value="role">Função</option>
                </select>
              </div>
            </>
          )}

          {reportType === 'parishes_cnpj_list' && (
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.18em] ml-0.5 flex items-center gap-1">
                <ArrowUpDown size={11} className="text-slate-400" />
                Ordenar por
              </label>
              <select
                value={reportParishesCnpjSort}
                onChange={(e) => setReportParishesCnpjSort(e.target.value as 'name' | 'cnpj')}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-slate-200 cursor-pointer"
              >
                <option value="name">Nome (A-Z)</option>
                <option value="cnpj">CNPJ</option>
              </select>
            </div>
          )}

          <div
            className={cn(
              'space-y-1',
              reportType === 'forania_summary'
                ? 'sm:col-span-1 lg:col-span-3'
                : reportType === 'parishes_by_forania' || reportType === 'parishes_cnpj_list'
                ? 'sm:col-span-2 lg:col-span-2'
                : 'sm:col-span-2 lg:col-span-1'
            )}
          >
            <label className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.18em] ml-0.5">Busca</label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Nome, CNPJ, padre, diácono..."
                value={reportSearch}
                onChange={(e) => setReportSearch(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs font-medium text-slate-700 outline-none focus:ring-2 focus:ring-slate-200"
              />
            </div>
          </div>
        </div>

        {/* Print Configuration Row */}
        <div className="pt-3.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
          {/* Orientation */}
          <div className="space-y-1">
            <label className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.18em] ml-0.5 flex items-center gap-1">
              <FileText size={11} className="text-slate-400" />
              Orientação
            </label>
            <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setReportOrientation('landscape')}
                className={cn(
                  'py-1.5 text-[10px] font-bold uppercase tracking-wider rounded-md transition-all cursor-pointer',
                  reportOrientation === 'landscape'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                )}
              >
                Paisagem
              </button>
              <button
                type="button"
                onClick={() => setReportOrientation('portrait')}
                className={cn(
                  'py-1.5 text-[10px] font-bold uppercase tracking-wider rounded-md transition-all cursor-pointer',
                  reportOrientation === 'portrait'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                )}
              >
                Retrato
              </button>
            </div>
          </div>

          {/* Print Flow / Pagination Mode */}
          <div className="space-y-1">
            <label className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.18em] ml-0.5 flex items-center gap-1">
              <Printer size={11} className="text-slate-400" />
              Modo de impressão
            </label>
            <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setReportPrintMode('continuous')}
                className={cn(
                  'py-1.5 text-[10px] font-bold uppercase tracking-wider rounded-md transition-all cursor-pointer',
                  reportPrintMode === 'continuous'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                )}
              >
                Contínuo
              </button>
              <button
                type="button"
                onClick={() => setReportPrintMode('group_per_page')}
                className={cn(
                  'py-1.5 text-[10px] font-bold uppercase tracking-wider rounded-md transition-all cursor-pointer',
                  reportPrintMode === 'group_per_page'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                )}
              >
                Por bloco
              </button>
            </div>
          </div>

          {/* Content Detail Level */}
          <div className="space-y-1">
            <label className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.18em] ml-0.5 flex items-center gap-1">
              <AlignJustify size={11} className="text-slate-400" />
              Nível de detalhe
            </label>
            <select
              value={reportDetailMode}
              onChange={(e) => setReportDetailMode(e.target.value as DioceseReportDetailMode)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-slate-200 cursor-pointer"
            >
              <option value="completo">Completo / Detalhado</option>
              <option value="simplificado">Simplificado</option>
              <option value="resumido">Resumido</option>
            </select>
          </div>

          {/* Optional Emission Date Toggle */}
          <div className="flex items-center h-[38px]">
            <label className="inline-flex items-center gap-2.5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-100 transition-colors w-full">
              <input
                type="checkbox"
                checked={includeEmissionDate}
                onChange={(e) => setIncludeEmissionDate(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-400 cursor-pointer"
              />
              <Calendar size={14} className="text-slate-500 shrink-0" />
              <span className="text-[11px] font-bold text-slate-700 select-none">Exibir data de emissão</span>
            </label>
          </div>
        </div>
      </div>

      {/* Live Document Preview */}
      <div className="bg-slate-100 border border-slate-200 p-3 sm:p-6 md:p-8 print:hidden shadow-inner overflow-x-auto">
        <div
          className={cn(
            'mx-auto bg-white rounded-md shadow-xl border border-slate-300 p-6 md:p-10 text-slate-900 flex flex-col transition-all',
            reportOrientation === 'landscape' ? 'w-full max-w-[1120px]' : 'w-full max-w-[794px]'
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
            {reportType === 'parishes_by_forania' && (
              <div className="space-y-6">
                {(reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter)).map((forania, fIdx) => {
                  const foraniaParishes = parishes.filter(p => p.forania_id === forania.id);
                  const filteredForaniaParishes = sortParishes(
                    reportSearch.trim()
                      ? foraniaParishes.filter(p => {
                          const q = reportSearch.toLowerCase().trim();
                          const cData = getParishClergy(p, clergy);
                          const priestMatch = cData.priests.some(pr => pr.name.toLowerCase().includes(q));
                          const deaconMatch = cData.deacons.some(d => d.toLowerCase().includes(q));
                          return (
                            p.name.toLowerCase().includes(q) ||
                            (p.cnpj && p.cnpj.toLowerCase().includes(q)) ||
                            priestMatch ||
                            deaconMatch
                          );
                        })
                      : foraniaParishes,
                    reportParishesByForaniaSort
                  );

                  if (filteredForaniaParishes.length === 0 && reportSearch.trim()) return null;

                  return (
                    <div key={`dio-rep-for-${forania.id || fIdx}-${fIdx}`} className="border border-slate-300 rounded overflow-hidden">
                      <div className="bg-slate-100 text-slate-900 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-300">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <MapIcon size={15} className="text-slate-700 shrink-0" />
                          <span className="font-bold text-xs uppercase tracking-wide">
                            {forania.code ? `FORANIA ${forania.code} — ` : 'FORANIA '}
                            {forania.name}
                          </span>
                          {forania.priest_name && !isCompact && (
                            <span className="text-[11px] text-slate-600 font-normal">
                              • Padre Forâneo: <strong className="text-slate-900 font-bold">Pe. {forania.priest_name}</strong>
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-wider bg-white px-2 py-0.5 rounded text-slate-800 border border-slate-300 whitespace-nowrap">
                          {filteredForaniaParishes.length} {filteredForaniaParishes.length === 1 ? 'Paróquia' : 'Paróquias'}
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-300 text-slate-800 font-bold uppercase text-[9.5px]">
                              <th className={cn('py-2 px-3 border-r border-slate-200', isCompact ? 'w-[42%]' : 'w-[34%]')}>
                                {isFull ? 'Paróquia / Localização' : 'Paróquia'}
                              </th>
                              <th className="py-2 px-3 border-r border-slate-200 whitespace-nowrap w-[18%]">CNPJ</th>
                              <th className={cn('py-2 px-3 border-r border-slate-200', isCompact ? 'w-[28%]' : 'w-[28%]')}>
                                Padre(s)
                              </th>
                              <th className={cn('py-2 px-3', isCompact ? 'w-[12%] text-center' : 'w-[20%]')}>
                                {isCompact ? 'Diác.' : 'Diácono(s)'}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {filteredForaniaParishes.length > 0 ? (
                              filteredForaniaParishes.map((parish, pIdx) => {
                                const clergyData = getParishClergy(parish, clergy);
                                return (
                                  <tr key={`dio-rep-par-${parish.id || pIdx}-${pIdx}`} className="hover:bg-slate-50/70">
                                    <td className={cn('px-3 align-top border-r border-slate-200', isCompact ? 'py-1.5' : 'py-2.5')}>
                                      <div className="flex items-start gap-2">
                                        {isFull && <Church size={13} className="text-slate-500 shrink-0 mt-0.5" />}
                                        <div className="min-w-0">
                                          <p className="font-bold text-slate-900 uppercase text-[11px] leading-tight">
                                            {parish.name}
                                          </p>
                                          {isSimplified && parish.address_neighborhood && (
                                            <p className="text-[10px] text-slate-500 mt-0.5">{parish.address_neighborhood}</p>
                                          )}
                                          {isFull && (parish.address_neighborhood || parish.address_city) && (
                                            <p className="text-[10px] text-slate-600 mt-0.5 flex items-center gap-1">
                                              <MapPin size={10} className="text-slate-400 shrink-0" />
                                              {[
                                                parish.address_neighborhood,
                                                parish.address_city
                                                  ? `${parish.address_city}${parish.address_state ? `/${parish.address_state}` : ''}`
                                                  : ''
                                              ]
                                                .filter(Boolean)
                                                .join(' • ')}
                                            </p>
                                          )}
                                          {isFull && (parish.phone || parish.email) && (
                                            <p className="text-[9.5px] text-slate-500 mt-0.5 break-all">
                                              {[parish.phone ? `Tel: ${parish.phone}` : '', parish.email]
                                                .filter(Boolean)
                                                .join(' | ')}
                                            </p>
                                          )}
                                        </div>
                                      </div>
                                    </td>
                                    <td className={cn('px-3 align-top border-r border-slate-200 whitespace-nowrap', isCompact ? 'py-1.5' : 'py-2.5')}>
                                      <span className="font-mono font-semibold text-slate-800 text-[10.5px] whitespace-nowrap">
                                        {formatCNPJ(parish.cnpj)}
                                      </span>
                                    </td>
                                    <td className={cn('px-3 align-top border-r border-slate-200', isCompact ? 'py-1.5' : 'py-2.5')}>
                                      {clergyData.priests.length > 0 ? (
                                        <div className={cn(isCompact ? 'space-y-0.5' : 'space-y-1')}>
                                          {clergyData.priests.map((p, idx) => (
                                            <div key={`dio-priest-${p.name}-${idx}`} className="leading-tight">
                                              <p className="font-bold text-slate-800 text-[11px]">{p.name}</p>
                                              {isFull && (
                                                <span className="text-[9px] font-semibold uppercase text-slate-500">
                                                  {p.role}
                                                </span>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <span className="text-slate-400 italic text-[11px]">A designar</span>
                                      )}
                                    </td>
                                    <td className={cn('px-3 align-top', isCompact ? 'py-1.5 text-center' : 'py-2.5')}>
                                      {isCompact ? (
                                        <span className="font-semibold text-slate-700 text-[11px]">
                                          {clergyData.deacons.length || '—'}
                                        </span>
                                      ) : clergyData.deacons.length > 0 ? (
                                        <div className="space-y-0.5">
                                          {clergyData.deacons.map((d, idx) => (
                                            <p key={`dio-deacon-${d}-${idx}`} className="font-semibold text-slate-700 text-[11px] leading-tight">
                                              {d}
                                            </p>
                                          ))}
                                        </div>
                                      ) : (
                                        <span className="text-slate-400 text-[11px]">—</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })
                            ) : (
                              <tr>
                                <td colSpan={4} className="py-3 text-center text-slate-400 italic text-xs">
                                  Nenhuma paróquia vinculada.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}

                {reportForaniaFilter === 'all' && parishesWithoutForania.length > 0 && (() => {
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
                  if (unassigned.length === 0) return null;

                  return (
                    <div className="border border-slate-300 rounded overflow-hidden">
                      <div className="bg-slate-100 text-slate-900 px-3.5 py-2 flex items-center justify-between gap-2 border-b border-slate-300">
                        <span className="font-bold text-xs uppercase tracking-wide">Sem Forania Definida</span>
                        <span className="text-[10px] font-bold uppercase tracking-wider bg-white px-2 py-0.5 rounded text-slate-800 border border-slate-300 whitespace-nowrap">
                          {unassigned.length} {unassigned.length === 1 ? 'Paróquia' : 'Paróquias'}
                        </span>
                      </div>
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-300 text-slate-800 font-bold uppercase text-[9.5px]">
                            <th className="py-2 px-3 border-r border-slate-200 w-[34%]">Paróquia</th>
                            <th className="py-2 px-3 border-r border-slate-200 whitespace-nowrap w-[18%]">CNPJ</th>
                            <th className="py-2 px-3 border-r border-slate-200 w-[28%]">Padre(s)</th>
                            <th className="py-2 px-3 w-[20%]">Diácono(s)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {unassigned.map((parish, pIdx) => {
                            const clergyData = getParishClergy(parish, clergy);
                            return (
                              <tr key={`dio-rep-un-par-${parish.id || pIdx}-${pIdx}`}>
                                <td className="py-2 px-3 font-bold text-slate-900 uppercase text-[11px] border-r border-slate-200">{parish.name}</td>
                                <td className="py-2 px-3 font-mono font-semibold text-slate-800 text-[10.5px] whitespace-nowrap border-r border-slate-200">
                                  {formatCNPJ(parish.cnpj)}
                                </td>
                                <td className="py-2 px-3 border-r border-slate-200 text-[11px]">
                                  {clergyData.priests.length > 0
                                    ? clergyData.priests.map(pr => (isFull ? `${pr.name} (${pr.role})` : pr.name)).join('; ')
                                    : <span className="text-slate-400 italic">A designar</span>}
                                </td>
                                <td className="py-2 px-3 text-[11px]">
                                  {clergyData.deacons.length > 0 ? clergyData.deacons.join('; ') : <span className="text-slate-400">—</span>}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Model 2: forania_summary */}
            {reportType === 'forania_summary' && (
              <div className="border border-slate-300 rounded overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-slate-900 font-bold uppercase text-[10px]">
                      <th className="py-2.5 px-3 border-r border-slate-200">Forania</th>
                      <th className="py-2.5 px-3 border-r border-slate-200">Vigário Forâneo</th>
                      <th className="py-2.5 px-3 text-center w-24 border-r border-slate-200">Paróquias</th>
                      {!isCompact && (
                        <>
                          <th className="py-2.5 px-3 text-center w-20 border-r border-slate-200">Padres</th>
                          <th className="py-2.5 px-3 text-center w-20">Diáconos</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter))
                      .filter(f => {
                        const q = reportSearch.toLowerCase().trim();
                        if (!q) return true;
                        return (
                          f.name.toLowerCase().includes(q) ||
                          (f.priest_name && f.priest_name.toLowerCase().includes(q))
                        );
                      })
                      .map((forania, fIdx) => {
                        const foraniaParishes = parishes.filter(p => p.forania_id === forania.id);
                        let pCount = 0;
                        let dCount = 0;
                        foraniaParishes.forEach(p => {
                          const cData = getParishClergy(p, clergy);
                          pCount += cData.priests.length;
                          dCount += cData.deacons.length;
                        });
                        return (
                          <tr key={`dio-rep-sum-for-${forania.id || fIdx}-${fIdx}`} className="hover:bg-slate-50">
                            <td className="py-2 px-3 font-bold text-slate-900 uppercase border-r border-slate-200">
                              {forania.code ? `${forania.code} — ` : ''}{forania.name}
                            </td>
                            <td className="py-2 px-3 text-slate-800 border-r border-slate-200">
                              {forania.priest_name ? `Pe. ${forania.priest_name}` : <span className="text-slate-400 italic">A designar</span>}
                            </td>
                            <td className="py-2 px-3 text-center font-bold text-slate-800 border-r border-slate-200">{foraniaParishes.length}</td>
                            {!isCompact && (
                              <>
                                <td className="py-2 px-3 text-center font-semibold text-slate-700 border-r border-slate-200">{pCount}</td>
                                <td className="py-2 px-3 text-center font-semibold text-slate-700">{dCount}</td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Model 3: clergy_directory */}
            {reportType === 'clergy_directory' && (() => {
              const filteredClergy = getFilteredClergy();

              if (reportClergyGroupBy === 'forania') {
                const foraniasToDisplay = reportForaniaFilter === 'all'
                  ? foraries
                  : foraries.filter(f => f.id === reportForaniaFilter);

                return (
                  <div className="space-y-6">
                    {foraniasToDisplay.map((forania, fIdx) => {
                      const clergyInForania = filteredClergy
                        .filter(c => {
                          const parish = parishes.find(p => p.id === c.parish_id);
                          const fId = parish?.forania_id || c.forania_id;
                          return fId === forania.id;
                        })
                        .sort((a, b) => {
                          const rankA = getClergyRoleRank(a.role);
                          const rankB = getClergyRoleRank(b.role);
                          if (rankA !== rankB) return rankA - rankB;
                          return a.name.localeCompare(b.name);
                        });

                      if (clergyInForania.length === 0 && (reportSearch.trim() || reportClergyRoleFilter !== 'all')) return null;

                      return (
                        <div key={`dio-rep-c-for-${forania.id || fIdx}-${fIdx}`} className="border border-slate-300 rounded overflow-hidden">
                          <div className="bg-slate-100 text-slate-900 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-300">
                            <div className="flex items-center gap-2 flex-wrap">
                              <MapIcon size={15} className="text-slate-700" />
                              <span className="font-bold text-xs uppercase tracking-wide">
                                {forania.code ? `FORANIA ${forania.code} — ` : 'FORANIA '}{forania.name}
                              </span>
                              {forania.priest_name && !isCompact && (
                                <span className="text-[11px] text-slate-600 font-normal">
                                  • Vigário Forâneo: <strong className="text-slate-900 font-bold">Pe. {forania.priest_name}</strong>
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] font-bold uppercase tracking-wider bg-white px-2 py-0.5 rounded text-slate-800 border border-slate-300 whitespace-nowrap">
                              {clergyInForania.length} {clergyInForania.length === 1 ? 'Clérigo' : 'Clérigos'}
                            </span>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-300 text-slate-800 font-bold uppercase text-[9.5px]">
                                  <th className="py-2 px-3 border-r border-slate-200">Nome</th>
                                  <th className="py-2 px-3 border-r border-slate-200 w-[20%]">Função</th>
                                  {!isCompact && <th className="py-2 px-3 border-r border-slate-200 w-[28%]">Paróquia</th>}
                                  {isFull && <th className="py-2 px-3 w-[22%]">Contato</th>}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {clergyInForania.length > 0 ? (
                                  clergyInForania.map((c, cIdx) => {
                                    const parish = parishes.find(p => p.id === c.parish_id);
                                    return (
                                      <tr key={`dio-rep-c-row-${c.id || cIdx}-${cIdx}`}>
                                        <td className="py-2 px-3 font-bold text-slate-900 border-r border-slate-200">{c.name}</td>
                                        <td className="py-2 px-3 font-semibold text-slate-700 uppercase text-[10px] border-r border-slate-200">
                                          {c.role || 'Clérigo'}
                                        </td>
                                        {!isCompact && (
                                          <td className="py-2 px-3 text-slate-800 border-r border-slate-200">
                                            {parish ? parish.name : <span className="text-slate-400 italic">Cúria / Geral</span>}
                                          </td>
                                        )}
                                        {isFull && (
                                          <td className="py-2 px-3 text-slate-600 text-[10.5px] break-all">
                                            {[c.phone, c.email].filter(Boolean).join(' • ') || '—'}
                                          </td>
                                        )}
                                      </tr>
                                    );
                                  })
                                ) : (
                                  <tr>
                                    <td colSpan={isFull ? 4 : isCompact ? 2 : 3} className="py-3 text-center text-slate-400 italic text-xs">
                                      Nenhum registro nesta forania.
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              }

              if (reportClergyGroupBy === 'role') {
                const rolesList = Array.from(new Set(filteredClergy.map(c => c.role || 'Outros'))).sort((a, b) => {
                  const rankA = getClergyRoleRank(a);
                  const rankB = getClergyRoleRank(b);
                  if (rankA !== rankB) return rankA - rankB;
                  return a.localeCompare(b);
                });
                return (
                  <div className="space-y-6">
                    {rolesList.map((roleName, rIdx) => {
                      const clergyInRole = filteredClergy
                        .filter(c => (c.role || 'Outros') === roleName)
                        .sort((a, b) => a.name.localeCompare(b.name));
                      return (
                        <div key={`dio-rep-role-box-${roleName || rIdx}-${rIdx}`} className="border border-slate-300 rounded overflow-hidden">
                          <div className="bg-slate-100 text-slate-900 px-3.5 py-2 flex items-center justify-between gap-2 border-b border-slate-300">
                            <div className="flex items-center gap-2">
                              <ShieldCheck size={15} className="text-slate-700" />
                              <span className="font-bold text-xs uppercase tracking-wide">{roleName}</span>
                            </div>
                            <span className="text-[10px] font-bold uppercase tracking-wider bg-white px-2 py-0.5 rounded text-slate-800 border border-slate-300 whitespace-nowrap">
                              {clergyInRole.length}
                            </span>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-300 text-slate-800 font-bold uppercase text-[9.5px]">
                                  <th className="py-2 px-3 border-r border-slate-200">Nome</th>
                                  {!isCompact && <th className="py-2 px-3 border-r border-slate-200 w-[30%]">Paróquia</th>}
                                  <th className="py-2 px-3 border-r border-slate-200 w-[20%]">Forania</th>
                                  {isFull && <th className="py-2 px-3 w-[22%]">Contato</th>}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {clergyInRole.map((c, cIdx) => {
                                  const parish = parishes.find(p => p.id === c.parish_id);
                                  const forania = foraries.find(f => f.id === (parish?.forania_id || c.forania_id));
                                  return (
                                    <tr key={`dio-rep-role-c-${c.id || cIdx}-${cIdx}`}>
                                      <td className="py-2 px-3 font-bold text-slate-900 border-r border-slate-200">{c.name}</td>
                                      {!isCompact && (
                                        <td className="py-2 px-3 text-slate-800 border-r border-slate-200">
                                          {parish ? parish.name : <span className="text-slate-400 italic">Cúria / Geral</span>}
                                        </td>
                                      )}
                                      <td className="py-2 px-3 text-slate-700 border-r border-slate-200">{forania ? forania.name : '—'}</td>
                                      {isFull && (
                                        <td className="py-2 px-3 text-slate-600 text-[10.5px] break-all">
                                          {[c.phone, c.email].filter(Boolean).join(' • ') || '—'}
                                        </td>
                                      )}
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              }

              return (
                <div className="border border-slate-300 rounded overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-300 text-slate-900 font-bold uppercase text-[9.5px]">
                        <th className="py-2 px-3 border-r border-slate-200">Nome</th>
                        <th className="py-2 px-3 border-r border-slate-200 w-[18%]">Função</th>
                        {!isCompact && <th className="py-2 px-3 border-r border-slate-200 w-[28%]">Paróquia</th>}
                        {isFull && <th className="py-2 px-3 border-r border-slate-200 w-[15%]">Forania</th>}
                        {isFull && <th className="py-2 px-3 w-[20%]">Contato</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredClergy.length > 0 ? (
                        filteredClergy
                          .slice()
                          .sort((a, b) => a.name.localeCompare(b.name))
                          .map((c, cIdx) => {
                            const parish = parishes.find(p => p.id === c.parish_id);
                            const forania = foraries.find(f => f.id === (parish?.forania_id || c.forania_id));
                            return (
                              <tr key={`dio-rep-flat-c-${c.id || cIdx}-${cIdx}`}>
                                <td className="py-2 px-3 font-bold text-slate-900 border-r border-slate-200">{c.name}</td>
                                <td className="py-2 px-3 font-semibold text-slate-700 uppercase text-[10px] border-r border-slate-200">
                                  {c.role || 'Clérigo'}
                                </td>
                                {!isCompact && (
                                  <td className="py-2 px-3 text-slate-800 border-r border-slate-200">
                                    {parish ? parish.name : <span className="text-slate-400 italic">Cúria / Geral</span>}
                                  </td>
                                )}
                                {isFull && (
                                  <td className="py-2 px-3 text-slate-700 border-r border-slate-200">{forania ? forania.name : '—'}</td>
                                )}
                                {isFull && (
                                  <td className="py-2 px-3 text-slate-600 text-[10.5px] break-all">
                                    {[c.phone, c.email].filter(Boolean).join(' • ') || '—'}
                                  </td>
                                )}
                              </tr>
                            );
                          })
                      ) : (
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
              <div className="border border-slate-300 rounded overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-slate-900 font-bold uppercase text-[9.5px]">
                      <th className="py-2 px-3 border-r border-slate-200">Paróquia</th>
                      <th className="py-2 px-3 border-r border-slate-200 whitespace-nowrap w-[19%]">CNPJ</th>
                      {!isCompact && <th className="py-2 px-3 border-r border-slate-200 w-[18%]">Forania</th>}
                      {!isCompact && <th className="py-2 px-3 border-r border-slate-200 w-[22%]">Bairro / Cidade</th>}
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
                        <tr key={`dio-rep-cnpj-p-${p.id || pIdx}-${pIdx}`}>
                          <td className="py-2 px-3 font-bold text-slate-900 border-r border-slate-200">{p.name}</td>
                          <td className="py-2 px-3 font-mono font-bold text-slate-800 whitespace-nowrap border-r border-slate-200">
                            {formatCNPJ(p.cnpj)}
                          </td>
                          {!isCompact && (
                            <td className="py-2 px-3 text-slate-700 border-r border-slate-200">{f ? f.name : 'Sem Forania'}</td>
                          )}
                          {!isCompact && (
                            <td className="py-2 px-3 text-slate-600 border-r border-slate-200">
                              {[p.address_neighborhood, p.address_city].filter(Boolean).join(' - ') || '—'}
                            </td>
                          )}
                          {isFull && (
                            <td className="py-2 px-3 text-slate-600 text-[10.5px] break-all">
                              {[p.phone, p.email].filter(Boolean).join(' | ') || '—'}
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
  );
}
