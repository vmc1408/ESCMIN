import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import {
  ALL_SHORTCUT_REGISTRY,
  MAX_FAVORITES,
  ShortcutItem,
  getFavoritePaths,
  resetToDefaultFavorites,
  subscribeToFavorites,
} from '../lib/favoriteShortcuts';
import { RibbonIcon } from './RibbonIcons';
import { cn } from '../lib/utils';

type RibbonTabId = 'favoritos' | 'secretaria' | 'academico' | 'financeiro' | 'sistema';

interface RibbonGroupDef {
  id: string;
  label: string;
  primaryPath?: string;
  secondaryPaths: string[];
}

interface RibbonTabDef {
  id: RibbonTabId;
  label: string;
  groups: RibbonGroupDef[];
}

const RIBBON_MODULE_TABS: RibbonTabDef[] = [
  {
    id: 'secretaria',
    label: 'Secretaria',
    groups: [
      {
        id: 'alunos',
        label: 'Alunos',
        primaryPath: '/students',
        secondaryPaths: ['/student-ficha', '/archive', '/import'],
      },
      {
        id: 'turmas',
        label: 'Turmas e Cursos',
        primaryPath: '/classes',
        secondaryPaths: ['/courses', '/subjects', '/teachers'],
      },
      {
        id: 'impressos',
        label: 'Impressos',
        primaryPath: '/impressos',
        secondaryPaths: [
          '/impressos?type=ficha',
          '/impressos?type=declaracao',
          '/impressos?type=carta',
        ],
      },
      {
        id: 'listas',
        label: 'Etiquetas e Listas',
        secondaryPaths: [
          '/impressos?type=carteirinhas',
          '/impressos?type=etiquetas',
          '/cadastros-relatorios',
        ],
      },
    ],
  },
  {
    id: 'academico',
    label: 'Acadêmico',
    groups: [
      {
        id: 'frequencia',
        label: 'Frequência',
        primaryPath: '/attendance',
        secondaryPaths: ['/monthly-attendance'],
      },
      {
        id: 'notas',
        label: 'Avaliações e Notas',
        primaryPath: '/grades',
        secondaryPaths: ['/assessments', '/bulletin', '/documents'],
      },
      {
        id: 'calendario',
        label: 'Calendário',
        primaryPath: '/calendar?view=month',
        secondaryPaths: [
          '/calendar?view=annual',
          '/calendar?view=management',
          '/calendar?view=parameters',
          '/calendar?view=habilitation',
        ],
      },
    ],
  },
  {
    id: 'financeiro',
    label: 'Financeiro',
    groups: [
      {
        id: 'caixa-banco',
        label: 'Caixa e Bancos',
        primaryPath: '/treasury',
        secondaryPaths: ['/accounts-payable', '/receipts'],
      },
      {
        id: 'recebimentos',
        label: 'Recebimentos',
        primaryPath: '/contributions',
        secondaryPaths: ['/pix-conference', '/impressos?type=quitacao'],
      },
      {
        id: 'cadastros-fin',
        label: 'Cadastros',
        secondaryPaths: [
          '/chart-of-accounts',
          '/chart-of-accounts?tab=contas',
          '/chart-of-accounts?tab=padroes',
        ],
      },
      {
        id: 'relatorios-fin',
        label: 'Relatórios',
        primaryPath: '/boletim-financeiro',
        secondaryPaths: ['/prestacao-contas', '/financial-report', '/financial'],
      },
    ],
  },
  {
    id: 'sistema',
    label: 'Diocese e Sistema',
    groups: [
      {
        id: 'diocese',
        label: 'Diocese',
        primaryPath: '/parishes?view=management',
        secondaryPaths: ['/parishes?view=reports'],
      },
      {
        id: 'administracao',
        label: 'Administração',
        primaryPath: '/settings',
        secondaryPaths: ['/users', '/settings?tab=financial', '/settings?tab=database'],
      },
      {
        id: 'seguranca',
        label: 'Segurança',
        primaryPath: '/backup',
        secondaryPaths: [],
      },
    ],
  },
];

const FAVORITE_GROUP_ORDER = [
  { id: 'alunos', label: 'Alunos' },
  { id: 'turmas', label: 'Turmas' },
  { id: 'academico', label: 'Acadêmico' },
  { id: 'financeiro', label: 'Financeiro' },
  { id: 'impressos', label: 'Impressos' },
  { id: 'sistema', label: 'Diocese e Sistema' },
] as const;

type FavoriteGroupId = (typeof FAVORITE_GROUP_ORDER)[number]['id'];

function resolveFavoriteGroupId(path: string): FavoriteGroupId {
  const base = path.split('?')[0];
  if (['/students', '/student-ficha', '/archive', '/import'].includes(base)) return 'alunos';
  if (['/classes', '/courses', '/subjects', '/teachers'].includes(base)) return 'turmas';
  if (['/attendance', '/monthly-attendance', '/assessments', '/grades', '/bulletin', '/documents', '/calendar'].includes(base)) {
    return 'academico';
  }
  if (
    ['/financial', '/contributions', '/financial-report', '/pix-conference', '/receipts', '/treasury', '/chart-of-accounts', '/accounts-payable', '/boletim-financeiro', '/prestacao-contas'].includes(base) ||
    path === '/impressos?type=quitacao' ||
    path === '/settings?tab=financial'
  ) {
    return 'financeiro';
  }
  if (['/impressos', '/cadastros-relatorios'].includes(base)) return 'impressos';
  return 'sistema';
}

function chunkIntoColumns<T>(items: T[], size = 3): T[][] {
  const cols: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    cols.push(items.slice(i, i + size));
  }
  return cols;
}

const STORAGE_TAB_KEY = 'escmin_ribbon_active_tab';
const STORAGE_COLLAPSED_KEY = 'escmin_ribbon_collapsed';

interface ResolvedGroup {
  id: string;
  label: string;
  primary?: ShortcutItem;
  secondary: ShortcutItem[];
}

interface DashboardRibbonProps {
  canAccess: (path: string) => boolean;
}

export function DashboardRibbon({ canAccess }: DashboardRibbonProps) {
  const navigate = useNavigate();
  const [favoritePaths, setFavoritePaths] = useState<string[]>(() => getFavoritePaths());
  const [activeTab, setActiveTab] = useState<RibbonTabId>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_TAB_KEY) as RibbonTabId | null;
      if (saved && ['favoritos', 'secretaria', 'academico', 'financeiro', 'sistema'].includes(saved)) {
        return saved;
      }
    } catch {}
    return 'favoritos';
  });
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    return subscribeToFavorites((paths) => setFavoritePaths(paths));
  }, []);

  const handleSelectTab = (tabId: RibbonTabId) => {
    setActiveTab(tabId);
    if (collapsed) {
      setCollapsed(false);
      try {
        localStorage.setItem(STORAGE_COLLAPSED_KEY, '0');
      } catch {}
    }
    try {
      localStorage.setItem(STORAGE_TAB_KEY, tabId);
    } catch {}
  };

  const handleToggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_COLLAPSED_KEY, next ? '1' : '0');
      } catch {}
      return next;
    });
  };

  const handleNavigate = (item: ShortcutItem) => {
    if (item.path && item.path !== '#') {
      navigate(item.path, item.state ? { state: item.state } : undefined);
    }
  };

  const favoriteGroups = useMemo<ResolvedGroup[]>(() => {
    const allowedItems = favoritePaths
      .filter((path) => canAccess(path.split('?')[0]))
      .map((path) => ALL_SHORTCUT_REGISTRY[path])
      .filter(Boolean);

    const grouped = new Map<FavoriteGroupId, ShortcutItem[]>();
    for (const item of allowedItems) {
      const gid = resolveFavoriteGroupId(item.path);
      const list = grouped.get(gid) ?? [];
      list.push(item);
      grouped.set(gid, list);
    }

    return FAVORITE_GROUP_ORDER.reduce<ResolvedGroup[]>((acc, meta) => {
      const items = grouped.get(meta.id);
      if (!items || items.length === 0) return acc;
      acc.push({
        id: meta.id,
        label: meta.label,
        primary: items[0],
        secondary: items.slice(1),
      });
      return acc;
    }, []);
  }, [favoritePaths, canAccess]);

  const moduleTabs = useMemo(() => {
    return RIBBON_MODULE_TABS.map((tab) => {
      const groups: ResolvedGroup[] = tab.groups
        .map((group) => {
          const primaryItem =
            group.primaryPath && canAccess(group.primaryPath.split('?')[0])
              ? ALL_SHORTCUT_REGISTRY[group.primaryPath]
              : undefined;
          const secondaryItems = group.secondaryPaths
            .filter((p) => canAccess(p.split('?')[0]))
            .map((p) => ALL_SHORTCUT_REGISTRY[p])
            .filter(Boolean);

          // Promote first secondary item to primary if primary was restricted
          const resolvedPrimary = primaryItem ?? (secondaryItems.length === 1 ? secondaryItems[0] : undefined);
          const resolvedSecondary =
            primaryItem ? secondaryItems : secondaryItems.length === 1 ? [] : secondaryItems;

          return {
            id: group.id,
            label: group.label,
            primary: resolvedPrimary,
            secondary: resolvedSecondary,
          };
        })
        .filter((g) => Boolean(g.primary) || g.secondary.length > 0);

      return { id: tab.id, label: tab.label, groups };
    }).filter((tab) => tab.groups.length > 0);
  }, [canAccess]);

  const allTabs = useMemo(
    () => [
      { id: 'favoritos' as RibbonTabId, label: 'Favoritos', groups: favoriteGroups },
      ...moduleTabs,
    ],
    [favoriteGroups, moduleTabs]
  );

  const currentTab = allTabs.find((t) => t.id === activeTab) ?? allTabs[0];

  return (
    <section
      aria-label="Barra de atalhos por módulo"
      className="bg-white rounded-lg border border-slate-200 overflow-hidden"
    >
      {/* Faixa superior de módulos (abas estilo Ribbon compacta, sem barra vertical) */}
      <div className="flex items-stretch justify-between bg-slate-50 px-1.5 pt-1">
        <div
          role="tablist"
          aria-label="Módulos do sistema"
          className="flex items-end min-w-0 flex-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {allTabs.map((tab) => {
            const isActive = currentTab.id === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectTab(tab.id)}
                className={cn(
                  'px-3 py-[5px] text-[11.5px] leading-none rounded-t-md whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40',
                  isActive
                    ? 'bg-white text-slate-900 font-semibold border-t border-x border-slate-200 border-b border-b-white'
                    : 'text-slate-600 font-medium border-t border-x border-transparent border-b border-b-slate-200 hover:text-slate-900 hover:bg-white/60'
                )}
              >
                {tab.label}
              </button>
            );
          })}
          <div className="flex-1 border-b border-slate-200 self-stretch min-w-2" aria-hidden="true" />
        </div>

        <div className="flex items-center border-b border-slate-200 pl-1 pb-[2px] shrink-0">
          <button
            type="button"
            onClick={handleToggleCollapse}
            title={collapsed ? 'Expandir barra de atalhos' : 'Recolher barra de atalhos'}
            aria-expanded={!collapsed}
            className="p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40"
          >
            {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
        </div>
      </div>

      {/* Corpo compacto da faixa com grupos separados e legenda inferior */}
      {!collapsed && (
        <div className="overflow-x-auto bg-white">
          {currentTab.groups.length > 0 ? (
            <div className="flex items-stretch min-w-max py-1 px-0.5">
              {currentTab.groups.map((group) => {
                const secondaryCols = chunkIntoColumns(group.secondary, 3);
                return (
                  <div
                    key={group.id}
                    className="flex flex-col justify-between px-2.5 border-r border-slate-200/80 last:border-r-0 shrink-0"
                  >
                    <div className="flex items-center gap-1.5 flex-1">
                      {group.primary && (
                        <button
                          type="button"
                          onClick={() => handleNavigate(group.primary!)}
                          title={`${group.primary.label} — ${group.primary.subtitle}`}
                          className="flex flex-col items-center justify-center gap-1 px-1.5 py-1 min-w-[66px] max-w-[84px] rounded-md hover:bg-slate-100/80 active:bg-slate-200/70 transition-colors group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40"
                        >
                          <div className="transition-transform duration-150 group-hover:scale-105 flex items-center justify-center">
                            <RibbonIcon
                              path={group.primary.path}
                              size={30}
                              fallbackIcon={group.primary.icon}
                              fallbackColor={group.primary.iconColor}
                            />
                          </div>
                          <span className="text-[10.5px] font-medium text-slate-800 group-hover:text-blue-900 leading-[1.15] text-center line-clamp-2">
                            {group.primary.label}
                          </span>
                        </button>
                      )}

                      {secondaryCols.map((col, colIdx) => (
                        <div key={`${group.id}-col-${colIdx}`} className="flex flex-col justify-center gap-[1px]">
                          {col.map((item) => (
                            <button
                              key={item.path}
                              type="button"
                              onClick={() => handleNavigate(item)}
                              title={`${item.label} — ${item.subtitle}`}
                              className="flex items-center gap-1.5 px-1.5 py-[2.5px] rounded text-[11px] font-normal text-slate-700 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer text-left leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40"
                            >
                              <RibbonIcon
                                path={item.path}
                                size={15}
                                fallbackIcon={item.icon}
                                fallbackColor={item.iconColor}
                              />
                              <span>{item.label}</span>
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>

                    <div className="mt-0.5 text-center leading-none pb-[1px]">
                      <span className="text-[9.5px] font-medium text-slate-400 tracking-wide whitespace-nowrap">
                        {group.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-4 px-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-slate-500">
              <span className="text-xs">
                Nenhum atalho fixado nos favoritos. Use a estrela ao lado dos itens do menu lateral para personalizar esta aba (até {MAX_FAVORITES} atalhos) ou navegue pelas abas de módulos acima.
              </span>
              <button
                type="button"
                onClick={() => resetToDefaultFavorites()}
                title="Restaurar os atalhos rápidos padrão do sistema"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors shrink-0 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw size={13} />
                Restaurar atalhos padrão
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
