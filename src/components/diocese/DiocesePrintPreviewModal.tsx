import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Printer,
  FileDown,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  Calendar,
  FileText,
  Layers
} from 'lucide-react';
import { Parish, Foraria, ClergyLeity, InstitutionSettings } from '../../types';
import {
  DioceseReportType,
  formatCNPJ,
  formatParishAddress,
  formatPriestName,
  getParishClergy,
  getParishResponsibleName,
  getClergyRoleRank
} from '../../types/diocese';
import { cn } from '../../lib/utils';
import { StandardReportHeader, StandardReportFooter } from '../print/StandardPrintLayout';
import type {
  DioceseReportDetailMode,
  DioceseReportOrientation,
  DioceseReportPrintMode
} from './DioceseReportsView';

export interface DioceseReportSectionRow {
  key: string;
  cells: React.ReactNode[];
}

export interface DioceseReportSection {
  key: string;
  bannerTitle?: string;
  bannerMeta?: string;
  bannerSubtext?: string;
  columns: { label: string; className?: string; widthClass?: string }[];
  rows: DioceseReportSectionRow[];
  emptyMessage?: string;
  footerCells?: { content: React.ReactNode; colSpan?: number; className?: string }[];
  compact?: boolean;
}

export function getRecommendedDioceseOrientation(
  reportType: DioceseReportType,
  detailMode: DioceseReportDetailMode
): DioceseReportOrientation {
  if (reportType === 'forania_summary') return 'portrait';
  if (detailMode === 'completo') return 'landscape';
  return 'portrait';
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

export function buildDioceseReportSections(params: {
  reportType: DioceseReportType;
  reportDetailMode: DioceseReportDetailMode;
  reportForaniaFilter: string;
  reportSearch: string;
  reportParishesByForaniaSort: 'name' | 'cnpj';
  reportParishesCnpjSort: 'name' | 'cnpj';
  reportClergyRoleFilter: string;
  reportClergyGroupBy: 'none' | 'forania' | 'role';
  parishes: Parish[];
  foraries: Foraria[];
  clergy: ClergyLeity[];
}): DioceseReportSection[] {
  const {
    reportType,
    reportDetailMode,
    reportForaniaFilter,
    reportSearch,
    reportParishesByForaniaSort,
    reportParishesCnpjSort,
    reportClergyRoleFilter,
    reportClergyGroupBy,
    parishes,
    foraries,
    clergy
  } = params;

  const isFull = reportDetailMode === 'completo';
  const isSimplified = reportDetailMode === 'simplificado';
  const isCompact = reportDetailMode === 'resumido';
  const q = reportSearch.toLowerCase().trim();

  // Model 1: Paróquias por Forania
  if (reportType === 'parishes_by_forania') {
    const effectiveSort: 'name' | 'cnpj' = isFull ? reportParishesByForaniaSort : 'name';
    const targetForaries =
      reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter);

    const columns = isFull
      ? [
          { label: 'Paróquia / Endereço / Contato', widthClass: 'w-[35%]' },
          { label: 'CNPJ', widthClass: 'w-[17%]', className: 'whitespace-nowrap' },
          { label: 'Padre(s) e Função', widthClass: 'w-[28%]' },
          { label: 'Diácono(s)', widthClass: 'w-[20%]' }
        ]
      : isSimplified
      ? [
          { label: 'Paróquia / Endereço', widthClass: 'w-[44%]' },
          { label: 'Responsável', widthClass: 'w-[28%]' },
          { label: 'Contato', widthClass: 'w-[28%]' }
        ]
      : [
          { label: 'Paróquia / Endereço', widthClass: 'w-[62%]' },
          { label: 'Contato', widthClass: 'w-[38%]' }
        ];

    const buildRows = (list: Parish[]): DioceseReportSectionRow[] =>
      list.map((parish, pIdx) => {
        const clergyData = getParishClergy(parish, clergy);
        const responsibleName = getParishResponsibleName(parish, clergy);
        const addressText = formatParishAddress(parish);
        const phone = (parish.phone || parish.phone_mobile || '').trim();
        const email = (parish.email || '').trim();

        if (isFull) {
          return {
            key: `p-${parish.id || pIdx}-${pIdx}`,
            cells: [
              <div key="info">
                <p className="font-bold text-slate-900 uppercase text-[7.6pt] leading-tight">{parish.name}</p>
                {addressText && <p className="text-[6.8pt] text-slate-600 mt-0.5 leading-snug">{addressText}</p>}
                {(phone || email) && (
                  <p className="text-[6.6pt] text-slate-500 mt-0.5 break-all leading-snug">
                    {[phone ? `Tel: ${phone}` : '', email].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>,
              <span key="cnpj" className="font-mono font-bold text-slate-800 text-[7.3pt] whitespace-nowrap tabular-nums">
                {formatCNPJ(parish.cnpj)}
              </span>,
              clergyData.priests.length > 0 ? (
                <div key="priests" className="space-y-0.5">
                  {clergyData.priests.map((p, idx) => (
                    <div key={`${p.name}-${idx}`} className="leading-tight">
                      <span className="font-bold text-slate-800 text-[7.3pt]">{p.name}</span>{' '}
                      <span className="text-[6.5pt] font-medium uppercase text-slate-500">({p.role})</span>
                    </div>
                  ))}
                </div>
              ) : (
                <span key="priests-empty" className="text-slate-400 italic text-[7pt]">A designar</span>
              ),
              clergyData.deacons.length > 0 ? (
                <div key="deacons" className="space-y-0.5">
                  {clergyData.deacons.map((d, idx) => (
                    <p key={`${d}-${idx}`} className="font-semibold text-slate-700 text-[7.3pt] leading-tight">{d}</p>
                  ))}
                </div>
              ) : (
                <span key="deacons-empty" className="text-slate-400 text-[7pt]">—</span>
              )
            ]
          };
        }

        if (isSimplified) {
          return {
            key: `p-${parish.id || pIdx}-${pIdx}`,
            cells: [
              <div key="info">
                <p className="font-bold text-slate-900 uppercase text-[7.5pt] leading-tight">{parish.name}</p>
                {addressText && <p className="text-[6.8pt] text-slate-600 mt-0.5 leading-snug">{addressText}</p>}
              </div>,
              responsibleName ? (
                <span key="resp" className="text-slate-800 text-[7.4pt] leading-snug">{responsibleName}</span>
              ) : (
                <span key="resp-empty" className="text-slate-400 italic text-[7pt]">A designar</span>
              ),
              phone || email ? (
                <div key="contact" className="text-slate-700 text-[7.1pt] leading-snug space-y-0.5">
                  {phone && <p className="whitespace-nowrap">{phone}</p>}
                  {email && <p className="text-slate-600 break-all">{email}</p>}
                </div>
              ) : (
                <span key="contact-empty" className="text-slate-400 text-[7pt]">—</span>
              )
            ]
          };
        }

        return {
          key: `p-${parish.id || pIdx}-${pIdx}`,
          cells: [
            <div key="info">
              <p className="font-bold text-slate-900 uppercase text-[7.4pt] leading-tight">{parish.name}</p>
              {addressText && <p className="text-[6.7pt] text-slate-600 mt-0.5 leading-snug">{addressText}</p>}
            </div>,
            phone || email ? (
              <div key="contact" className="text-slate-700 text-[7.1pt] leading-snug space-y-0.5">
                {phone && <p className="whitespace-nowrap">{phone}</p>}
                {email && <p className="text-slate-600 break-all">{email}</p>}
              </div>
            ) : (
              <span key="contact-empty" className="text-slate-400 text-[7pt]">—</span>
            )
          ]
        };
      });

    const sections: DioceseReportSection[] = [];

    targetForaries.forEach((forania, fIdx) => {
      const baseList = parishes.filter(p => p.forania_id === forania.id);
      const filtered = sortParishes(
        q
          ? baseList.filter(p => {
              const cData = getParishClergy(p, clergy);
              return (
                p.name.toLowerCase().includes(q) ||
                (p.cnpj && p.cnpj.toLowerCase().includes(q)) ||
                cData.priests.some(pr => pr.name.toLowerCase().includes(q)) ||
                cData.deacons.some(d => d.toLowerCase().includes(q))
              );
            })
          : baseList,
        effectiveSort
      );

      if (filtered.length === 0 && q) return;

      sections.push({
        key: `for-${forania.id || fIdx}`,
        bannerTitle: `${forania.code ? `FORANIA ${forania.code} — ` : 'FORANIA '}${forania.name}`,
        bannerSubtext:
          forania.priest_name && isFull ? `Padre Forâneo: ${formatPriestName(forania.priest_name)}` : undefined,
        bannerMeta: `${filtered.length} ${filtered.length === 1 ? 'Paróquia' : 'Paróquias'}`,
        columns,
        rows: buildRows(filtered),
        emptyMessage: 'Nenhuma paróquia vinculada.',
        compact: isCompact
      });
    });

    if (reportForaniaFilter === 'all') {
      const unassigned = sortParishes(
        parishes.filter(p => {
          if (p.forania_id && foraries.some(f => f.id === p.forania_id)) return false;
          if (!q) return true;
          const cData = getParishClergy(p, clergy);
          return (
            p.name.toLowerCase().includes(q) ||
            (p.cnpj && p.cnpj.toLowerCase().includes(q)) ||
            cData.priests.some(pr => pr.name.toLowerCase().includes(q)) ||
            cData.deacons.some(d => d.toLowerCase().includes(q))
          );
        }),
        effectiveSort
      );

      if (unassigned.length > 0) {
        sections.push({
          key: 'unassigned',
          bannerTitle: 'SEM FORANIA DEFINIDA',
          bannerMeta: `${unassigned.length} ${unassigned.length === 1 ? 'Paróquia' : 'Paróquias'}`,
          columns,
          rows: buildRows(unassigned),
          emptyMessage: 'Nenhuma paróquia encontrada.',
          compact: isCompact
        });
      }
    }

    return sections;
  }

  // Model 2: Quadro de Foranias
  if (reportType === 'forania_summary') {
    const summaryRows = (
      reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter)
    )
      .filter(f => {
        if (!q) return true;
        return f.name.toLowerCase().includes(q) || (f.priest_name && f.priest_name.toLowerCase().includes(q));
      })
      .map(forania => {
        const foraniaParishes = parishes.filter(p => p.forania_id === forania.id);
        let pCount = 0;
        let dCount = 0;
        foraniaParishes.forEach(p => {
          const cData = getParishClergy(p, clergy);
          pCount += cData.priests.length;
          dCount += cData.deacons.length;
        });
        return { forania, parishesCount: foraniaParishes.length, pCount, dCount };
      });

    const totalParishes = summaryRows.reduce((acc, r) => acc + r.parishesCount, 0);
    const totalPriests = summaryRows.reduce((acc, r) => acc + r.pCount, 0);
    const totalDeacons = summaryRows.reduce((acc, r) => acc + r.dCount, 0);

    const columns: DioceseReportSection['columns'] = [];
    if (isFull || isCompact) columns.push({ label: 'Cód.', widthClass: 'w-14', className: 'text-center' });
    columns.push({ label: 'Forania' });
    if (!isCompact) columns.push({ label: 'Vigário Forâneo' });
    columns.push({ label: 'Paróquias', widthClass: 'w-20', className: 'text-right' });
    if (isFull) {
      columns.push({ label: 'Padres', widthClass: 'w-16', className: 'text-right' });
      columns.push({ label: 'Diáconos', widthClass: 'w-20', className: 'text-right' });
      columns.push({ label: 'Total Clero', widthClass: 'w-20', className: 'text-right' });
    }

    const rows: DioceseReportSectionRow[] = summaryRows.map(({ forania, parishesCount, pCount, dCount }, fIdx) => {
      const cells: React.ReactNode[] = [];
      if (isFull || isCompact) {
        cells.push(
          <div key="code" className="text-center font-mono text-slate-600 tabular-nums">
            {forania.code || '—'}
          </div>
        );
      }
      cells.push(
        <div key="name" className="font-bold text-slate-900 uppercase">
          {forania.name}
        </div>
      );
      if (!isCompact) {
        cells.push(
          <div key="vicar" className="text-slate-800">
            {forania.priest_name ? (
              formatPriestName(forania.priest_name)
            ) : (
              <span className="text-slate-400 italic">A designar</span>
            )}
          </div>
        );
      }
      cells.push(
        <div key="par" className="text-right font-bold text-slate-900 tabular-nums">
          {parishesCount}
        </div>
      );
      if (isFull) {
        cells.push(<div key="pr" className="text-right text-slate-700 tabular-nums">{pCount}</div>);
        cells.push(<div key="dc" className="text-right text-slate-700 tabular-nums">{dCount}</div>);
        cells.push(
          <div key="tot" className="text-right font-bold text-slate-900 tabular-nums">
            {pCount + dCount}
          </div>
        );
      }
      return { key: `sum-${forania.id || fIdx}`, cells };
    });

    const footerCells: NonNullable<DioceseReportSection['footerCells']> = [
      {
        colSpan: isCompact ? 2 : isFull ? 3 : 2,
        content: `Total (${summaryRows.length} ${summaryRows.length === 1 ? 'forania' : 'foranias'})`,
        className: 'uppercase'
      },
      { content: totalParishes, className: 'text-right tabular-nums' }
    ];
    if (isFull) {
      footerCells.push({ content: totalPriests, className: 'text-right tabular-nums' });
      footerCells.push({ content: totalDeacons, className: 'text-right tabular-nums' });
      footerCells.push({ content: totalPriests + totalDeacons, className: 'text-right tabular-nums' });
    }

    return [
      {
        key: 'forania-summary',
        columns,
        rows,
        footerCells,
        emptyMessage: 'Nenhuma forania encontrada.',
        compact: isCompact
      }
    ];
  }

  // Model 3: Diretório do Clero
  if (reportType === 'clergy_directory') {
    const filteredClergy = clergy.filter(c => {
      if (reportForaniaFilter !== 'all') {
        const parish = parishes.find(p => p.id === c.parish_id);
        if ((parish?.forania_id || c.forania_id) !== reportForaniaFilter) return false;
      }
      if (
        reportClergyRoleFilter !== 'all' &&
        (c.role || '').toLowerCase() !== reportClergyRoleFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      const parish = parishes.find(p => p.id === c.parish_id);
      return (
        c.name.toLowerCase().includes(q) ||
        (c.role && c.role.toLowerCase().includes(q)) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        (parish?.name?.toLowerCase().includes(q) || false)
      );
    });

    if (reportClergyGroupBy === 'forania') {
      const targetForaries =
        reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter);

      const columns: DioceseReportSection['columns'] = [
        { label: 'Nome' },
        { label: 'Função', widthClass: 'w-[20%]' }
      ];
      if (!isCompact) columns.push({ label: 'Paróquia', widthClass: 'w-[28%]' });
      if (isFull) columns.push({ label: 'Contato', widthClass: 'w-[22%]' });

      const sections: DioceseReportSection[] = [];
      targetForaries.forEach((forania, fIdx) => {
        const list = filteredClergy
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

        if (list.length === 0 && (q || reportClergyRoleFilter !== 'all')) return;

        sections.push({
          key: `cf-${forania.id || fIdx}`,
          bannerTitle: `${forania.code ? `FORANIA ${forania.code} — ` : 'FORANIA '}${forania.name}`,
          bannerSubtext:
            forania.priest_name && !isCompact
              ? `Vigário Forâneo: ${formatPriestName(forania.priest_name)}`
              : undefined,
          bannerMeta: `${list.length}`,
          columns,
          rows: list.map((c, cIdx) => {
            const parish = parishes.find(p => p.id === c.parish_id);
            const cells: React.ReactNode[] = [
              <span key="n" className="font-bold text-slate-900">{c.name}</span>,
              <span key="r" className="font-semibold uppercase text-[6.9pt] text-slate-700">{c.role || 'Clérigo'}</span>
            ];
            if (!isCompact) {
              cells.push(<span key="p" className="text-slate-800">{parish ? parish.name : 'Cúria / Geral'}</span>);
            }
            if (isFull) {
              cells.push(
                <span key="ct" className="text-[6.9pt] text-slate-600 break-all">
                  {[c.phone, c.email].filter(Boolean).join(' · ') || '—'}
                </span>
              );
            }
            return { key: `cf-row-${c.id || cIdx}-${cIdx}`, cells };
          }),
          emptyMessage: 'Nenhum registro nesta forania.',
          compact: isCompact
        });
      });

      return sections;
    }

    if (reportClergyGroupBy === 'role') {
      const rolesList = Array.from(new Set(filteredClergy.map(c => c.role || 'Outros'))).sort((a, b) => {
        const rankA = getClergyRoleRank(a);
        const rankB = getClergyRoleRank(b);
        if (rankA !== rankB) return rankA - rankB;
        return a.localeCompare(b);
      });

      const columns: DioceseReportSection['columns'] = [{ label: 'Nome' }];
      if (!isCompact) columns.push({ label: 'Paróquia', widthClass: 'w-[30%]' });
      columns.push({ label: 'Forania', widthClass: 'w-[20%]' });
      if (isFull) columns.push({ label: 'Contato', widthClass: 'w-[22%]' });

      return rolesList.map((roleName, rIdx) => {
        const list = filteredClergy
          .filter(c => (c.role || 'Outros') === roleName)
          .sort((a, b) => a.name.localeCompare(b.name));

        return {
          key: `cr-${roleName}-${rIdx}`,
          bannerTitle: roleName.toUpperCase(),
          bannerMeta: `${list.length}`,
          columns,
          rows: list.map((c, cIdx) => {
            const parish = parishes.find(p => p.id === c.parish_id);
            const forania = foraries.find(f => f.id === (parish?.forania_id || c.forania_id));
            const cells: React.ReactNode[] = [
              <span key="n" className="font-bold text-slate-900">{c.name}</span>
            ];
            if (!isCompact) {
              cells.push(<span key="p" className="text-slate-800">{parish ? parish.name : 'Cúria / Geral'}</span>);
            }
            cells.push(<span key="f" className="text-slate-700">{forania ? forania.name : '—'}</span>);
            if (isFull) {
              cells.push(
                <span key="ct" className="text-[6.9pt] text-slate-600 break-all">
                  {[c.phone, c.email].filter(Boolean).join(' · ') || '—'}
                </span>
              );
            }
            return { key: `cr-row-${c.id || cIdx}-${cIdx}`, cells };
          }),
          emptyMessage: 'Nenhum registro nesta função.',
          compact: isCompact
        };
      });
    }

    // Flat clergy list
    const columns: DioceseReportSection['columns'] = [
      { label: 'Nome' },
      { label: 'Função', widthClass: 'w-[18%]' }
    ];
    if (!isCompact) columns.push({ label: 'Paróquia', widthClass: 'w-[26%]' });
    if (isFull) {
      columns.push({ label: 'Forania', widthClass: 'w-[15%]' });
      columns.push({ label: 'Contato', widthClass: 'w-[21%]' });
    }

    return [
      {
        key: 'clergy-flat',
        columns,
        rows: filteredClergy
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((c, cIdx) => {
            const parish = parishes.find(p => p.id === c.parish_id);
            const forania = foraries.find(f => f.id === (parish?.forania_id || c.forania_id));
            const cells: React.ReactNode[] = [
              <span key="n" className="font-bold text-slate-900">{c.name}</span>,
              <span key="r" className="font-semibold uppercase text-[6.9pt] text-slate-700">{c.role || 'Clérigo'}</span>
            ];
            if (!isCompact) {
              cells.push(<span key="p" className="text-slate-800">{parish ? parish.name : 'Cúria / Geral'}</span>);
            }
            if (isFull) {
              cells.push(<span key="f" className="text-slate-700">{forania ? forania.name : '—'}</span>);
              cells.push(
                <span key="ct" className="text-[6.9pt] text-slate-600 break-all">
                  {[c.phone, c.email].filter(Boolean).join(' · ') || '—'}
                </span>
              );
            }
            return { key: `cflat-${c.id || cIdx}-${cIdx}`, cells };
          }),
        emptyMessage: 'Nenhum clérigo encontrado.',
        compact: isCompact
      }
    ];
  }

  // Model 4: Paróquias & CNPJ
  const list = sortParishes(
    parishes.filter(p => {
      if (reportForaniaFilter !== 'all' && p.forania_id !== reportForaniaFilter) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || (p.cnpj && p.cnpj.toLowerCase().includes(q));
    }),
    reportParishesCnpjSort
  );

  const columns: DioceseReportSection['columns'] = [
    { label: 'Paróquia' },
    { label: 'CNPJ', widthClass: 'w-[19%]', className: 'whitespace-nowrap' }
  ];
  if (!isCompact) columns.push({ label: 'Forania', widthClass: 'w-[18%]' });
  if (isSimplified) columns.push({ label: 'Cidade', widthClass: 'w-[20%]' });
  if (isFull) {
    columns.push({ label: 'Bairro / Cidade', widthClass: 'w-[22%]' });
    columns.push({ label: 'Contato', widthClass: 'w-[18%]' });
  }

  return [
    {
      key: 'parishes-cnpj',
      columns,
      rows: list.map((p, pIdx) => {
        const f = foraries.find(forania => forania.id === p.forania_id);
        const cells: React.ReactNode[] = [
          <span key="n" className="font-bold text-slate-900">{p.name}</span>,
          <span key="cnpj" className="font-mono font-bold text-slate-800 whitespace-nowrap tabular-nums">
            {formatCNPJ(p.cnpj)}
          </span>
        ];
        if (!isCompact) {
          cells.push(<span key="f" className="text-slate-700">{f ? f.name : 'Sem Forania'}</span>);
        }
        if (isSimplified) {
          cells.push(<span key="city" className="text-slate-600">{p.address_city || '—'}</span>);
        }
        if (isFull) {
          cells.push(
            <span key="loc" className="text-slate-600">
              {[p.address_neighborhood, p.address_city].filter(Boolean).join(' · ') || '—'}
            </span>
          );
          cells.push(
            <span key="ct" className="text-slate-600 text-[6.9pt] break-all">
              {[p.phone, p.email].filter(Boolean).join(' · ') || '—'}
            </span>
          );
        }
        return { key: `cnpj-${p.id || pIdx}-${pIdx}`, cells };
      }),
      emptyMessage: 'Nenhuma paróquia encontrada.',
      compact: isCompact
    }
  ];
}

export interface PaginatedSectionChunk {
  key: string;
  section: DioceseReportSection;
  isContinuation: boolean;
  rows: DioceseReportSectionRow[];
  includeFooter: boolean;
}

export function DioceseSectionTable({ chunk }: { chunk: PaginatedSectionChunk }) {
  const { section, isContinuation, rows, includeFooter } = chunk;
  const colCount = section.columns.length;

  return (
    <section className={cn('w-full', section.bannerTitle ? 'mb-3.5 last:mb-0' : '')}>
      {section.bannerTitle && (
        <div className="bg-slate-100 px-3 py-1.5 flex items-center justify-between gap-2 border border-slate-300 border-b-0 text-slate-900">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="font-bold text-[8.2pt] uppercase tracking-wider">
              {section.bannerTitle}
              {isContinuation ? ' (CONT.)' : ''}
            </span>
            {section.bannerSubtext && (
              <span className="text-[7.2pt] font-medium text-slate-600 border-l border-slate-300 pl-2">
                {section.bannerSubtext}
              </span>
            )}
          </div>
          {section.bannerMeta && (
            <span className="text-[7.2pt] font-bold uppercase tracking-wider text-slate-700 whitespace-nowrap shrink-0">
              {section.bannerMeta}
            </span>
          )}
        </div>
      )}

      <table className="w-full text-left text-[7.5pt] border-collapse border border-slate-300">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-300 text-slate-900 font-bold uppercase text-[6.9pt]">
            {section.columns.map((col, idx) => (
              <th
                key={`${section.key}-th-${idx}`}
                className={cn(
                  'py-1.5 px-2.5 align-bottom',
                  idx < colCount - 1 && 'border-r border-slate-300',
                  col.widthClass,
                  col.className
                )}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {rows.length > 0 ? (
            rows.map((row) => (
              <tr key={row.key} className="border-b border-slate-200">
                {row.cells.map((cell, cIdx) => (
                  <td
                    key={`${row.key}-td-${cIdx}`}
                    className={cn(
                      section.compact ? 'py-1 px-2.5' : 'py-1.5 px-2.5',
                      'align-top',
                      cIdx < colCount - 1 && 'border-r border-slate-200'
                    )}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={colCount} className="py-2.5 text-center text-slate-400 italic text-[7.3pt]">
                {section.emptyMessage || 'Nenhum registro encontrado.'}
              </td>
            </tr>
          )}
        </tbody>
        {includeFooter && section.footerCells && (
          <tfoot>
            <tr className="bg-slate-50 border-t border-slate-300 font-bold text-slate-900 text-[7.4pt]">
              {section.footerCells.map((fc, idx) => (
                <td
                  key={`${section.key}-ft-${idx}`}
                  colSpan={fc.colSpan}
                  className={cn(
                    'py-1.5 px-2.5',
                    idx < section.footerCells!.length - 1 && 'border-r border-slate-200',
                    fc.className
                  )}
                >
                  {fc.content}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </section>
  );
}

interface DiocesePrintPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  institution: InstitutionSettings | null;
  reportType: DioceseReportType;
  reportDetailMode: DioceseReportDetailMode;
  reportTitle: string;
  filterSummary: string;
  sections: DioceseReportSection[];
  supportsGrouping: boolean;
  orientation: DioceseReportOrientation;
  setOrientation: (o: DioceseReportOrientation) => void;
  printMode: DioceseReportPrintMode;
  setPrintMode: (m: DioceseReportPrintMode) => void;
  includeEmissionDate: boolean;
  setIncludeEmissionDate: (v: boolean) => void;
  onConfirmPrint: (pages: PaginatedSectionChunk[][]) => void;
  onExportPDF: () => void;
}

export function DiocesePrintPreviewModal({
  isOpen,
  onClose,
  institution,
  reportType,
  reportDetailMode,
  reportTitle,
  filterSummary,
  sections,
  supportsGrouping,
  orientation,
  setOrientation,
  printMode,
  setPrintMode,
  includeEmissionDate,
  setIncludeEmissionDate,
  onConfirmPrint,
  onExportPDF
}: DiocesePrintPreviewModalProps) {
  const recommendedOrientation = getRecommendedDioceseOrientation(reportType, reportDetailMode);
  const effectivePrintMode: DioceseReportPrintMode = supportsGrouping ? printMode : 'continuous';

  const measureRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<PaginatedSectionChunk[][]>([]);
  const [zoomMode, setZoomMode] = useState<'fit' | number>('fit');
  const [viewportWidth, setViewportWidth] = useState(960);

  const pageWidthMm = orientation === 'landscape' ? 297 : 210;
  const pageHeightMm = orientation === 'landscape' ? 210 : 297;
  const padXmm = 12;
  const padYmm = 10;
  const innerWidthMm = pageWidthMm - padXmm * 2;
  const innerHeightMm = pageHeightMm - padYmm * 2;

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !viewportRef.current) return;
    const update = () => {
      if (viewportRef.current) {
        setViewportWidth(viewportRef.current.clientWidth);
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(viewportRef.current);
    return () => ro.disconnect();
  }, [isOpen]);

  // Measure actual rendered heights in an exact-mm offscreen container to paginate 1:1 with the real A4 page
  useLayoutEffect(() => {
    if (!isOpen) return;
    const raf = requestAnimationFrame(() => {
      const root = measureRef.current;
      if (!root) {
        setPages([]);
        return;
      }

      const mmProbe = root.querySelector('[data-measure-mm]') as HTMLElement | null;
      const pxPerMm = mmProbe ? mmProbe.getBoundingClientRect().height / 100 : 3.7795275591;
      const usablePagePx = innerHeightMm * pxPerMm;

      const headerEl = root.querySelector('[data-measure-header]') as HTMLElement | null;
      const footerEl = root.querySelector('[data-measure-footer]') as HTMLElement | null;
      const headerH = headerEl ? headerEl.getBoundingClientRect().height : 140;
      const footerH = footerEl ? footerEl.getBoundingClientRect().height : 64;

      const bodyBudgetPx = Math.max(120, usablePagePx - headerH - footerH - 8);
      const sectionGapPx = 3.5 * pxPerMm;

      const nextPages: PaginatedSectionChunk[][] = [];
      let currentPage: PaginatedSectionChunk[] = [];
      let usedPx = 0;

      const pushPage = () => {
        if (currentPage.length > 0) {
          nextPages.push(currentPage);
          currentPage = [];
          usedPx = 0;
        }
      };

      if (sections.length === 0) {
        setPages([[]]);
        return;
      }

      sections.forEach((section, sIdx) => {
        if (effectivePrintMode === 'group_per_page' && sIdx > 0) {
          pushPage();
        }

        const bannerEl = root.querySelector(`[data-measure-banner="${sIdx}"]`) as HTMLElement | null;
        const theadEl = root.querySelector(`[data-measure-thead="${sIdx}"]`) as HTMLElement | null;
        const tfootEl = root.querySelector(`[data-measure-tfoot="${sIdx}"]`) as HTMLElement | null;
        const rowEls = Array.from(
          root.querySelectorAll(`[data-measure-row="${sIdx}"]`)
        ) as HTMLElement[];

        const bannerH = bannerEl ? bannerEl.getBoundingClientRect().height : 0;
        const theadH = theadEl ? theadEl.getBoundingClientRect().height : 24;
        const tfootH = tfootEl ? tfootEl.getBoundingClientRect().height : 0;
        const chromeH = bannerH + theadH + 2;

        if (section.rows.length === 0) {
          const emptyH = chromeH + 34 + tfootH;
          const gap = currentPage.length > 0 ? sectionGapPx : 0;
          if (currentPage.length > 0 && usedPx + gap + emptyH > bodyBudgetPx) {
            pushPage();
          }
          currentPage.push({
            key: `${section.key}-empty`,
            section,
            isContinuation: false,
            rows: [],
            includeFooter: Boolean(section.footerCells)
          });
          usedPx += (currentPage.length > 1 ? sectionGapPx : 0) + emptyH;
          return;
        }

        let rowIdx = 0;
        let partIdx = 0;

        while (rowIdx < section.rows.length) {
          const firstRowH = rowEls[rowIdx]?.getBoundingClientRect().height || 26;
          const gap = currentPage.length > 0 ? sectionGapPx : 0;
          const minNeeded = gap + chromeH + firstRowH;

          // Avoid orphaned group heading + column header without at least 1 row
          if (currentPage.length > 0 && usedPx + minNeeded > bodyBudgetPx) {
            pushPage();
          }

          const startGap = currentPage.length > 0 ? sectionGapPx : 0;
          let chunkH = startGap + chromeH;
          const chunkRows: DioceseReportSectionRow[] = [];

          while (rowIdx < section.rows.length) {
            const rH = rowEls[rowIdx]?.getBoundingClientRect().height || 26;
            const isLastRow = rowIdx === section.rows.length - 1;
            const footerNeeded = isLastRow ? tfootH : 0;

            if (chunkRows.length > 0 && usedPx + chunkH + rH + footerNeeded > bodyBudgetPx) {
              break;
            }
            chunkRows.push(section.rows[rowIdx]);
            chunkH += rH;
            rowIdx += 1;
          }

          const isComplete = rowIdx >= section.rows.length;
          if (isComplete) chunkH += tfootH;

          currentPage.push({
            key: `${section.key}-p${partIdx}`,
            section,
            isContinuation: partIdx > 0,
            rows: chunkRows,
            includeFooter: Boolean(isComplete && section.footerCells)
          });
          usedPx += chunkH;
          partIdx += 1;

          if (!isComplete) {
            pushPage();
          }
        }
      });

      pushPage();
      setPages(nextPages.length > 0 ? nextPages : [[]]);
    });

    return () => cancelAnimationFrame(raf);
  }, [isOpen, sections, orientation, effectivePrintMode, includeEmissionDate, innerHeightMm]);

  const effectiveScale = useMemo(() => {
    const pxPerMmApprox = 96 / 25.4;
    const sheetPxW = pageWidthMm * pxPerMmApprox;
    const availableW = Math.max(300, viewportWidth - 48);
    const fitScale = Math.min(1, availableW / sheetPxW);
    if (zoomMode === 'fit') return fitScale;
    return zoomMode;
  }, [zoomMode, pageWidthMm, viewportWidth]);

  if (!isOpen) return null;

  const totalPages = Math.max(1, pages.length);
  const pxPerMmApprox = 96 / 25.4;
  const scaledSheetW = pageWidthMm * pxPerMmApprox * effectiveScale;
  const scaledSheetH = pageHeightMm * pxPerMmApprox * effectiveScale;

  const formatLabel =
    reportDetailMode === 'completo'
      ? 'Completo'
      : reportDetailMode === 'simplificado'
      ? 'Simplificado'
      : 'Resumido';

  return (
    <div
      data-modal-ignore="true"
      className="fixed inset-0 z-[260] bg-slate-900/75 backdrop-blur-xs flex flex-col print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Pré-visualização de impressão"
    >
      {/* Top Toolbar */}
      <div className="bg-white border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-md bg-slate-900 text-white flex items-center justify-center shrink-0">
            <FileText size={16} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[13px] font-bold text-slate-900 leading-tight truncate">
                Pré-visualização de Impressão
              </h2>
              <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                · {reportTitle} · {formatLabel} · {totalPages}{' '}
                {totalPages === 1 ? 'página' : 'páginas'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 leading-tight truncate">
              Visualização real página por página ({orientation === 'landscape' ? 'A4 Paisagem 297 × 210 mm' : 'A4 Retrato 210 × 297 mm'}).
            </p>
          </div>
        </div>

        {/* Live Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Orientation toggle */}
          <div
            className="inline-flex items-center bg-slate-100 border border-slate-200 rounded-md p-0.5"
            role="group"
            aria-label="Orientação da página"
          >
            {(['portrait', 'landscape'] as DioceseReportOrientation[]).map((mode) => {
              const active = orientation === mode;
              const isDefault = recommendedOrientation === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setOrientation(mode)}
                  className={cn(
                    'h-7 px-2.5 rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1',
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                  title={
                    isDefault
                      ? `Orientação padrão recomendada para este relatório`
                      : `Alterar para ${mode === 'portrait' ? 'Retrato' : 'Paisagem'}`
                  }
                >
                  <span>{mode === 'portrait' ? 'Retrato' : 'Paisagem'}</span>
                  {isDefault && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Grouping toggle */}
          {supportsGrouping && (
            <div
              className="inline-flex items-center bg-slate-100 border border-slate-200 rounded-md p-0.5"
              role="group"
              aria-label="Paginação"
            >
              <button
                type="button"
                onClick={() => setPrintMode('continuous')}
                className={cn(
                  'h-7 px-2.5 rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                  effectivePrintMode === 'continuous'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                Contínuo
              </button>
              <button
                type="button"
                onClick={() => setPrintMode('group_per_page')}
                className={cn(
                  'h-7 px-2.5 rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1',
                  effectivePrintMode === 'group_per_page'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                <Layers size={12} />
                Por grupo
              </button>
            </div>
          )}

          {/* Emission date toggle */}
          <button
            type="button"
            onClick={() => setIncludeEmissionDate(!includeEmissionDate)}
            className={cn(
              'h-8 px-2.5 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5',
              includeEmissionDate
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            )}
            title="Exibir ou ocultar a data de emissão no cabeçalho"
          >
            <Calendar size={12} />
            {includeEmissionDate ? 'Com data' : 'Sem data'}
          </button>

          {/* Zoom controls */}
          <div className="hidden sm:inline-flex items-center bg-slate-100 border border-slate-200 rounded-md p-0.5">
            <button
              type="button"
              onClick={() =>
                setZoomMode(Math.max(0.4, Math.round((effectiveScale - 0.1) * 10) / 10))
              }
              className="h-7 w-7 flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-white rounded cursor-pointer"
              title="Diminuir zoom"
            >
              <ZoomOut size={13} />
            </button>
            <button
              type="button"
              onClick={() => setZoomMode('fit')}
              className={cn(
                'h-7 px-2 text-[11px] font-semibold tabular-nums rounded cursor-pointer flex items-center gap-1',
                zoomMode === 'fit'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              )}
              title="Ajustar largura da folha à tela"
            >
              {zoomMode === 'fit' ? (
                <>
                  <Maximize2 size={11} />
                  Ajustar
                </>
              ) : (
                `${Math.round(effectiveScale * 100)}%`
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                setZoomMode(Math.min(1.4, Math.round((effectiveScale + 0.1) * 10) / 10))
              }
              className="h-7 w-7 flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-white rounded cursor-pointer"
              title="Aumentar zoom"
            >
              <ZoomIn size={13} />
            </button>
          </div>

          {orientation !== recommendedOrientation && (
            <button
              type="button"
              onClick={() => setOrientation(recommendedOrientation)}
              className="h-8 px-2.5 rounded-md border border-slate-300 bg-white text-slate-600 hover:text-slate-900 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              title="Voltar para orientação padrão recomendada"
            >
              <RotateCcw size={12} />
              Padrão
            </button>
          )}

          <div className="h-5 w-px bg-slate-200 hidden sm:block" aria-hidden="true" />

          <button
            type="button"
            onClick={onExportPDF}
            className="h-8 px-3 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileDown size={13} />
            Baixar PDF
          </button>

          <button
            type="button"
            onClick={() => onConfirmPrint(pages)}
            className="h-8 px-3.5 rounded-md bg-slate-900 text-white hover:bg-slate-800 text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Printer size={13} className="text-blue-300" />
            Imprimir
          </button>

          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-md border border-slate-200 bg-white text-slate-500 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center cursor-pointer shrink-0"
            title="Fechar pré-visualização (Esc)"
            aria-label="Fechar pré-visualização"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Scrollable Real Page-by-Page Desk */}
      <div
        ref={viewportRef}
        className="flex-1 overflow-auto bg-slate-200/90 px-4 py-6 sm:px-6 sm:py-8 custom-scrollbar"
      >
        <div className="flex flex-col items-center gap-6">
          {pages.length === 0 ? (
            <div className="text-xs font-medium text-slate-500 py-16">
              Calculando páginas no formato A4...
            </div>
          ) : (
            pages.map((chunks, pIdx) => (
              <div key={`preview-wrap-${pIdx}`} className="flex flex-col items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                  Página {pIdx + 1} de {totalPages}
                </span>
                <div
                  style={{
                    width: `${scaledSheetW}px`,
                    height: `${scaledSheetH}px`
                  }}
                  className="relative shrink-0"
                >
                  <div
                    style={{
                      width: `${pageWidthMm}mm`,
                      height: `${pageHeightMm}mm`,
                      padding: `${padYmm}mm ${padXmm}mm`,
                      transform: `scale(${effectiveScale})`,
                      transformOrigin: 'top left'
                    }}
                    className="bg-white text-slate-900 border border-slate-300 shadow-lg box-border flex flex-col justify-between overflow-hidden"
                  >
                    <StandardReportHeader
                      inst={institution}
                      title={reportTitle}
                      filterText={filterSummary}
                      hideEmission={!includeEmissionDate}
                    />

                    <div className="flex-1 min-h-0 overflow-hidden">
                      {chunks.length > 0 ? (
                        chunks.map((chunk) => (
                          <DioceseSectionTable key={`pv-${pIdx}-${chunk.key}`} chunk={chunk} />
                        ))
                      ) : (
                        <p className="py-12 text-center text-[8pt] text-slate-400 italic">
                          Nenhum registro encontrado para os filtros aplicados.
                        </p>
                      )}
                    </div>

                    <StandardReportFooter
                      inst={institution}
                      pageNumber={pIdx + 1}
                      totalPages={totalPages}
                    />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Offscreen Exact-mm Measurement Surface (invisible to user) */}
      <div
        ref={measureRef}
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-10000px',
          top: 0,
          width: `${innerWidthMm}mm`,
          visibility: 'hidden',
          pointerEvents: 'none',
          zIndex: -1
        }}
        className="bg-white text-slate-900 box-border"
      >
        <div data-measure-mm style={{ height: '100mm', width: '1px' }} />

        <div data-measure-header>
          <StandardReportHeader
            inst={institution}
            title={reportTitle}
            filterText={filterSummary}
            hideEmission={!includeEmissionDate}
          />
        </div>

        <div data-measure-footer>
          <StandardReportFooter inst={institution} pageNumber={1} totalPages={1} />
        </div>

        {sections.map((section, sIdx) => (
          <div key={`meas-${section.key}`}>
            {section.bannerTitle && (
              <div
                data-measure-banner={sIdx}
                className="bg-slate-100 px-3 py-1.5 flex items-center justify-between gap-2 border border-slate-300 border-b-0 text-slate-900"
              >
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  <span className="font-bold text-[8.2pt] uppercase tracking-wider">
                    {section.bannerTitle} (CONT.)
                  </span>
                  {section.bannerSubtext && (
                    <span className="text-[7.2pt] font-medium text-slate-600 border-l border-slate-300 pl-2">
                      {section.bannerSubtext}
                    </span>
                  )}
                </div>
                {section.bannerMeta && (
                  <span className="text-[7.2pt] font-bold uppercase tracking-wider whitespace-nowrap">
                    {section.bannerMeta}
                  </span>
                )}
              </div>
            )}
            <table className="w-full text-left text-[7.5pt] border-collapse border border-slate-300">
              <thead data-measure-thead={sIdx}>
                <tr className="bg-slate-50 border-b border-slate-300 font-bold uppercase text-[6.9pt]">
                  {section.columns.map((col, cIdx) => (
                    <th
                      key={`mth-${cIdx}`}
                      className={cn(
                        'py-1.5 px-2.5 align-bottom',
                        cIdx < section.columns.length - 1 && 'border-r border-slate-300',
                        col.widthClass,
                        col.className
                      )}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {section.rows.map((row) => (
                  <tr key={`mr-${row.key}`} data-measure-row={sIdx} className="border-b border-slate-200">
                    {row.cells.map((cell, cIdx) => (
                      <td
                        key={`mtd-${cIdx}`}
                        className={cn(
                          section.compact ? 'py-1 px-2.5' : 'py-1.5 px-2.5',
                          'align-top',
                          cIdx < section.columns.length - 1 && 'border-r border-slate-200'
                        )}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {section.footerCells && (
                <tfoot data-measure-tfoot={sIdx}>
                  <tr className="bg-slate-50 border-t border-slate-300 font-bold text-[7.4pt]">
                    {section.footerCells.map((fc, idx) => (
                      <td
                        key={`mft-${idx}`}
                        colSpan={fc.colSpan}
                        className={cn('py-1.5 px-2.5', fc.className)}
                      >
                        {fc.content}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        ))}
      </div>
    </div>
  );
}
