import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, RotateCcw } from 'lucide-react';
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
type FitMode = 'full' | 'compact';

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
        id: 'relatorios-fin',
        label: 'Relatórios',
        primaryPath: '/boletim-financeiro',
        secondaryPaths: ['/prestacao-contas', '/financial-report', '/financial'],
      },
      {
        id: 'cadastros-fin',
        label: 'Parâmetros',
        secondaryPaths: [
          '/chart-of-accounts',
          '/chart-of-accounts?tab=contas',
          '/chart-of-accounts?tab=padroes',
        ],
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

// Rótulos encurtados exclusivamente para o corpo compacto da barra (tooltips e menus mantêm sempre o nome completo)
const RIBBON_COMPACT_LABELS: Record<string, string> = {
  '/student-ficha': 'Histórico / Ficha',
  '/impressos?type=ficha': 'Ficha Inscrição',
  '/impressos?type=declaracao': 'Decl. Matrícula',
  '/impressos?type=carta': 'Carta Apresent.',
  '/impressos?type=carteirinhas': 'Etiq. Carteirinha',
  '/impressos?type=etiquetas': 'Etiq. Endereço',
  '/impressos?type=quitacao': 'Decl. Financeira',
  '/grades': 'Lançar Notas',
  '/assessments': 'Avaliações',
  '/documents': 'Certificados',
  '/calendar?view=parameters': 'Parâm. Letivos',
  '/chart-of-accounts': 'Cad. Financeiro',
  '/chart-of-accounts?tab=contas': 'Caixa / Banco',
  '/prestacao-contas': 'Prest. de Contas',
  '/financial': 'Painel Financeiro',
  '/parishes?view=reports': 'Rel. da Diocese',
  '/settings?tab=financial': 'Mensalidades',
  '/settings?tab=database': 'Base de Dados',
};

function getRibbonLabel(item: ShortcutItem): string {
  return RIBBON_COMPACT_LABELS[item.path] ?? item.label;
}

const RIBBON_SHORT_GROUP_LABELS: Record<string, string> = {
  sistema: 'Diocese',
  listas: 'Etiquetas',
  notas: 'Notas',
  'caixa-banco': 'Caixa',
  administracao: 'Admin.',
  turmas: 'Turmas',
};

function getShortGroupLabel(group: ResolvedGroup): string {
  return RIBBON_SHORT_GROUP_LABELS[group.id] ?? group.label;
}

const STORAGE_TAB_KEY = 'escmin_ribbon_active_tab';
const STORAGE_COLLAPSED_KEY = 'escmin_ribbon_collapsed';

interface ResolvedGroup {
  id: string;
  label: string;
  primary?: ShortcutItem;
  secondary: ShortcutItem[];
}

interface PopoverState {
  groupId: string;
  anchorRect: DOMRect;
}

interface DashboardRibbonProps {
  canAccess: (path: string) => boolean;
}

export function DashboardRibbon({ canAccess }: DashboardRibbonProps) {
  const navigate = useNavigate();
  const [favoritePaths, setFavoritePaths] = useState<string[]>(() => getFavoritePaths());
  const [activeTab, setActiveTab] = useState<RibbonTabId>(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_TAB_KEY) as RibbonTabId | null;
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

  // Adaptação progressiva em linha única:
  // fitStep 0 = confortável completo | fitStep 1 = compacto | fitStep >= 2 = recolhe grupos extras da direita em menus suspensos
  // measureTick força reavaliação mesmo quando fitStep já é 0 (ex: redimensionamento ou carregamento de fontes).
  const [fitStep, setFitStep] = useState<number>(0);
  const [measureTick, setMeasureTick] = useState<number>(0);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number } | null>(null);

  const [tabOverflow, setTabOverflow] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });
  const [bodyOverflow, setBodyOverflow] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });

  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const groupsRowRef = useRef<HTMLDivElement>(null);
  const tabScrollRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const lastBodyWidthRef = useRef<number>(0);

  useEffect(() => {
    return subscribeToFavorites((paths) => setFavoritePaths(paths));
  }, []);

  useEffect(() => {
    const handleResetToFavorites = () => {
      setActiveTab('favoritos');
      setPopover(null);
      setPopoverCoords(null);
      try {
        sessionStorage.setItem(STORAGE_TAB_KEY, 'favoritos');
        localStorage.removeItem(STORAGE_TAB_KEY);
      } catch {}
    };
    window.addEventListener('escmin-ribbon-reset-favorites', handleResetToFavorites);
    return () => window.removeEventListener('escmin-ribbon-reset-favorites', handleResetToFavorites);
  }, []);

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

          const resolvedPrimary =
            primaryItem ?? (secondaryItems.length === 1 ? secondaryItems[0] : undefined);
          const resolvedSecondary = primaryItem
            ? secondaryItems
            : secondaryItems.length === 1
              ? []
              : secondaryItems;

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

  // Assinatura estável dos grupos visíveis (evita resets desnecessários por referência nova de array)
  const groupSignature = useMemo(() => {
    return currentTab.groups
      .map((g) => `${g.id}:${g.primary?.path ?? ''}:${g.secondary.map((s) => s.path).join(',')}`)
      .join('|');
  }, [currentTab.groups]);

  // Ordem de recolhimento: da direita para a esquerda, apenas grupos com 2+ atalhos
  // (grupos com apenas 1 botão já ocupam o espaço mínimo e continuam em 1 clique).
  const collapsibleOrder = useMemo(() => {
    return [...currentTab.groups]
      .reverse()
      .filter((g) => (g.primary ? 1 : 0) + g.secondary.length > 1)
      .map((g) => g.id);
  }, [currentTab.groups]);

  const maxFitStep = 1 + collapsibleOrder.length;
  const effectiveFitStep = Math.min(fitStep, maxFitStep);
  const fitMode: FitMode = effectiveFitStep === 0 ? 'full' : 'compact';

  const collapsedGroupIds = useMemo(() => {
    const count = Math.max(0, effectiveFitStep - 1);
    return new Set(collapsibleOrder.slice(0, count));
  }, [effectiveFitStep, collapsibleOrder]);

  const activePopoverGroup = useMemo(() => {
    if (!popover) return null;
    return currentTab.groups.find((g) => g.id === popover.groupId) ?? null;
  }, [popover, currentTab.groups]);

  const closePopover = useCallback(() => {
    setPopover(null);
    setPopoverCoords(null);
  }, []);

  const triggerRemeasure = useCallback((resetStep: boolean) => {
    if (resetStep) {
      setFitStep(0);
    }
    setMeasureTick((t) => t + 1);
  }, []);

  const handleSelectTab = (tabId: RibbonTabId) => {
    closePopover();
    setActiveTab(tabId);
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollLeft = 0;
    }
    if (collapsed) {
      setCollapsed(false);
      try {
        localStorage.setItem(STORAGE_COLLAPSED_KEY, '0');
      } catch {}
    }
    triggerRemeasure(true);
    try {
      sessionStorage.setItem(STORAGE_TAB_KEY, tabId);
      localStorage.removeItem(STORAGE_TAB_KEY);
    } catch {}
  };

  const handleToggleCollapse = () => {
    closePopover();
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_COLLAPSED_KEY, next ? '1' : '0');
      } catch {}
      if (!next) {
        triggerRemeasure(true);
      }
      return next;
    });
  };

  const handleNavigate = (item: ShortcutItem) => {
    closePopover();
    if (item.path && item.path !== '#') {
      navigate(item.path, item.state ? { state: item.state } : undefined);
    }
  };

  const handleToggleGroupPopover = (
    groupId: string,
    event: React.MouseEvent<HTMLButtonElement>
  ) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setPopover((prev) =>
      prev?.groupId === groupId ? null : { groupId, anchorRect: rect }
    );
  };

  const scrollBodyBy = (direction: 'left' | 'right') => {
    const el = bodyScrollRef.current;
    if (!el) return;
    const step = Math.max(160, Math.floor(el.clientWidth * 0.7));
    el.scrollBy({ left: direction === 'left' ? -step : step, behavior: 'smooth' });
  };

  const updateTabOverflow = useCallback(() => {
    const el = tabScrollRef.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setTabOverflow((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right }
    );
  }, []);

  const updateBodyOverflow = useCallback(() => {
    const el = bodyScrollRef.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setBodyOverflow((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right }
    );
  }, []);

  // Reinicia medição de forma síncrona quando muda a aba ou o conteúdo real dos grupos
  useLayoutEffect(() => {
    closePopover();
    setFitStep(0);
    setMeasureTick((t) => t + 1);
  }, [currentTab.id, groupSignature, closePopover]);

  // Adaptação determinística antes da pintura: aperta espaçamento e recolhe grupos da direita até caber sem corte
  useLayoutEffect(() => {
    if (collapsed) return;
    const scroller = bodyScrollRef.current;
    const row = groupsRowRef.current;
    if (!scroller || !row || currentTab.groups.length === 0) return;

    const available = scroller.clientWidth;
    if (available <= 0) return;

    const required = Math.max(row.scrollWidth, scroller.scrollWidth);
    if (required > available + 1 && effectiveFitStep < maxFitStep) {
      setFitStep((prev) => Math.min(maxFitStep, prev + 1));
      return;
    }

    updateBodyOverflow();
  }, [collapsed, groupSignature, effectiveFitStep, maxFitStep, measureTick, currentTab.groups.length, updateBodyOverflow]);

  // Observa redimensionamento real da área útil, janela e carregamento de fontes web
  useEffect(() => {
    if (collapsed) return;
    const scroller = bodyScrollRef.current;
    if (!scroller) return;

    lastBodyWidthRef.current = scroller.clientWidth;

    const handleResizeCheck = (nextWidth: number) => {
      if (nextWidth <= 0) return;
      const diff = nextWidth - lastBodyWidthRef.current;
      if (Math.abs(diff) >= 2) {
        lastBodyWidthRef.current = nextWidth;
        closePopover();
        // Cresceu → reexpande a partir do 0; encolheu → garante reavaliação imediata mesmo se já estiver no passo 0
        triggerRemeasure(diff > 0);
      } else {
        updateBodyOverflow();
      }
    };

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const nextWidth = entries[0]?.contentRect.width ?? scroller.clientWidth;
            handleResizeCheck(nextWidth);
          })
        : null;
    observer?.observe(scroller);

    const onWindowResize = () => handleResizeCheck(scroller.clientWidth);
    window.addEventListener('resize', onWindowResize);

    let active = true;
    const rafId = window.requestAnimationFrame(() => {
      if (active) setMeasureTick((t) => t + 1);
    });
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (active) setMeasureTick((t) => t + 1);
      });
    }

    return () => {
      active = false;
      observer?.disconnect();
      window.removeEventListener('resize', onWindowResize);
      window.cancelAnimationFrame(rafId);
    };
  }, [collapsed, closePopover, triggerRemeasure, updateBodyOverflow]);

  useEffect(() => {
    updateTabOverflow();
    const el = tabScrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updateTabOverflow());
    observer.observe(el);
    return () => observer.disconnect();
  }, [allTabs, updateTabOverflow]);

  // Posiciona o menu suspenso dentro dos limites da viewport (tablet/mobile/desktop)
  useLayoutEffect(() => {
    if (!popover || !popoverRef.current) {
      setPopoverCoords(null);
      return;
    }
    const popRect = popoverRef.current.getBoundingClientRect();
    const { anchorRect } = popover;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    let left = anchorRect.left;
    if (left + popRect.width > vw - margin) {
      left = anchorRect.right - popRect.width;
    }
    left = Math.max(margin, Math.min(left, vw - popRect.width - margin));

    let top = anchorRect.bottom + 4;
    if (top + popRect.height > vh - margin) {
      top = Math.max(margin, anchorRect.top - popRect.height - 4);
    }

    setPopoverCoords({ top, left });
  }, [popover, activePopoverGroup]);

  // Fecha popover ao clicar fora, pressionar Escape ou rolar fora do menu
  useEffect(() => {
    if (!popover) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target)) return;
      const trigger = groupsRowRef.current?.querySelector(
        `[data-group-trigger="${popover.groupId}"]`
      );
      if (trigger?.contains(target)) return;
      closePopover();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePopover();
    };
    const handleScroll = (e: Event) => {
      if (popoverRef.current?.contains(e.target as Node)) return;
      closePopover();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [popover, closePopover]);

  return (
    <section
      aria-label="Barra de atalhos por módulo"
      className="w-full max-w-full min-w-0 bg-white rounded-lg border border-slate-200 overflow-hidden"
    >
      {/* Faixa superior de módulos */}
      <div className="relative flex items-stretch justify-between bg-slate-50 px-1 sm:px-1.5 pt-1 min-w-0">
        {tabOverflow.left && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 bottom-0 w-5 bg-gradient-to-r from-slate-50 to-transparent z-10"
          />
        )}
        <div
          ref={tabScrollRef}
          onScroll={updateTabOverflow}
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
                  'px-2 sm:px-3 py-[6px] sm:py-[5px] text-[10.5px] sm:text-[11.5px] leading-[1.3] rounded-t-md whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40',
                  isActive
                    ? 'bg-white text-slate-900 font-semibold border-t border-x border-slate-200 border-b border-b-white'
                    : 'text-slate-600 font-medium border-t border-x border-transparent border-b border-b-slate-200 hover:text-slate-900 hover:bg-white/60'
                )}
              >
                {tab.label}
              </button>
            );
          })}
          <div className="flex-1 border-b border-slate-200 self-stretch min-w-1" aria-hidden="true" />
        </div>

        <div className="relative flex items-center border-b border-slate-200 pl-1 pb-[2px] shrink-0 bg-slate-50 z-10">
          {tabOverflow.right && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-5 top-0 bottom-0 w-5 bg-gradient-to-l from-slate-50 to-transparent z-10"
            />
          )}
          <button
            type="button"
            onClick={handleToggleCollapse}
            title={collapsed ? 'Expandir barra de atalhos' : 'Recolher barra de atalhos'}
            aria-expanded={!collapsed}
            className="p-1 sm:p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40"
          >
            {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
        </div>
      </div>

      {/* Corpo adaptativo sempre em uma única linha (altura estável) */}
      {!collapsed && (
        <div className="relative w-full max-w-full min-w-0 bg-white">
          {bodyOverflow.left && (
            <div className="absolute left-0 top-0 bottom-0 z-10 flex items-center bg-gradient-to-r from-white via-white/95 to-transparent pr-3 pl-0.5 pointer-events-none">
              <button
                type="button"
                onClick={() => scrollBodyBy('left')}
                aria-label="Ver grupos anteriores"
                className="pointer-events-auto w-5 h-5 rounded-full bg-white border border-slate-200 shadow-xs flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                <ChevronLeft size={12} />
              </button>
            </div>
          )}
          {bodyOverflow.right && (
            <div className="absolute right-0 top-0 bottom-0 z-10 flex items-center bg-gradient-to-l from-white via-white/95 to-transparent pl-3 pr-0.5 pointer-events-none">
              <button
                type="button"
                onClick={() => scrollBodyBy('right')}
                aria-label="Ver mais grupos"
                className="pointer-events-auto w-5 h-5 rounded-full bg-white border border-slate-200 shadow-xs flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                <ChevronRight size={12} />
              </button>
            </div>
          )}

          {currentTab.groups.length > 0 ? (
            <div
              ref={bodyScrollRef}
              onScroll={updateBodyOverflow}
              className="w-full max-w-full min-w-0 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <div
                ref={groupsRowRef}
                className="flex items-stretch flex-nowrap min-w-max py-1.5 px-0.5"
              >
                {currentTab.groups.map((group) => {
                  const isCollapsedGroup = collapsedGroupIds.has(group.id);
                  const totalItems = (group.primary ? 1 : 0) + group.secondary.length;
                  const repItem = group.primary ?? group.secondary[0];

                  if (isCollapsedGroup && repItem) {
                    const isOpen = popover?.groupId === group.id;
                    return (
                      <div
                        key={group.id}
                        className="flex flex-col justify-between px-1 sm:px-1.5 border-r border-slate-200/80 last:border-r-0 shrink-0"
                      >
                        <button
                          type="button"
                          data-group-trigger={group.id}
                          aria-haspopup="menu"
                          aria-expanded={isOpen}
                          onClick={(e) => handleToggleGroupPopover(group.id, e)}
                          title={`Abrir atalhos de ${group.label} (${totalItems} itens)`}
                          className={cn(
                            'flex flex-col items-center justify-center gap-1 px-2 py-1 min-w-[68px] max-w-[104px] flex-1 rounded-md transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40',
                            isOpen
                              ? 'bg-slate-100 ring-1 ring-slate-200'
                              : 'hover:bg-slate-100/80 active:bg-slate-200/70'
                          )}
                        >
                          <div className="transition-transform duration-150 group-hover:scale-105 flex items-center justify-center">
                            <RibbonIcon
                              path={repItem.path}
                              size={fitMode === 'compact' ? 24 : 28}
                              fallbackIcon={repItem.icon}
                              fallbackColor={repItem.iconColor}
                            />
                          </div>
                          <span className="inline-flex items-center justify-center gap-0.5 text-[10px] font-medium text-slate-800 group-hover:text-blue-900 leading-[1.28] pb-[1px] text-center max-w-full whitespace-nowrap">
                            <span>{getShortGroupLabel(group)}</span>
                            <ChevronDown
                              size={10}
                              className={cn(
                                'shrink-0 text-slate-500 transition-transform duration-150',
                                isOpen && 'rotate-180'
                              )}
                            />
                          </span>
                        </button>
                        <div className="mt-0.5 text-center leading-[1.25] pb-[2px]">
                          <span className="text-[9px] font-medium text-slate-400 tracking-wide whitespace-nowrap">
                            {totalItems} itens
                          </span>
                        </div>
                      </div>
                    );
                  }

                  const secondaryCols = chunkIntoColumns(group.secondary, 3);
                  const isCompact = fitMode === 'compact';

                  return (
                    <div
                      key={group.id}
                      className={cn(
                        'flex flex-col justify-between border-r border-slate-200/80 last:border-r-0 shrink-0',
                        isCompact ? 'px-1.5' : 'px-2.5'
                      )}
                    >
                      <div
                        className={cn(
                          'flex items-center flex-1',
                          isCompact ? 'gap-1' : 'gap-1.5'
                        )}
                      >
                        {group.primary && (
                          <button
                            type="button"
                            onClick={() => handleNavigate(group.primary!)}
                            title={`${group.primary.label} — ${group.primary.subtitle}`}
                            className={cn(
                              'flex flex-col items-center justify-center gap-1 rounded-md hover:bg-slate-100/80 active:bg-slate-200/70 transition-colors group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 shrink-0',
                              isCompact
                                ? 'px-1.5 py-1 min-w-[62px] max-w-[92px]'
                                : 'px-2 py-1 min-w-[72px] max-w-[104px]'
                            )}
                          >
                            <div className="transition-transform duration-150 group-hover:scale-105 flex items-center justify-center">
                              <RibbonIcon
                                path={group.primary.path}
                                size={isCompact ? 26 : 30}
                                fallbackIcon={group.primary.icon}
                                fallbackColor={group.primary.iconColor}
                              />
                            </div>
                            <span
                              className={cn(
                                'font-medium text-slate-800 group-hover:text-blue-900 leading-[1.28] text-center whitespace-normal break-normal pb-[2px] w-full',
                                isCompact ? 'text-[9.5px]' : 'text-[10.5px]'
                              )}
                            >
                              {getRibbonLabel(group.primary)}
                            </span>
                          </button>
                        )}

                        {secondaryCols.map((col, colIdx) => (
                          <div
                            key={`${group.id}-col-${colIdx}`}
                            className="flex flex-col justify-center gap-[1px]"
                          >
                            {col.map((item) => (
                              <button
                                key={item.path}
                                type="button"
                                onClick={() => handleNavigate(item)}
                                title={`${item.label} — ${item.subtitle}`}
                                className={cn(
                                  'flex items-center rounded font-normal text-slate-700 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer text-left leading-[1.3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40',
                                  isCompact
                                    ? 'gap-1 px-1 py-[2px] text-[10.5px]'
                                    : 'gap-1.5 px-1.5 py-[2.5px] text-[11px]'
                                )}
                              >
                                <span className="shrink-0 flex items-center justify-center">
                                  <RibbonIcon
                                    path={item.path}
                                    size={isCompact ? 13 : 15}
                                    fallbackIcon={item.icon}
                                    fallbackColor={item.iconColor}
                                  />
                                </span>
                                <span>{getRibbonLabel(item)}</span>
                              </button>
                            ))}
                          </div>
                        ))}
                      </div>

                      <div className="mt-0.5 text-center leading-[1.25] pb-[2px]">
                        <span
                          className={cn(
                            'font-medium text-slate-400 tracking-wide whitespace-nowrap',
                            isCompact ? 'text-[9px]' : 'text-[9.5px]'
                          )}
                        >
                          {group.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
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

      {/* Menu suspenso flutuante para grupos recolhidos em tablets e celulares */}
      {activePopoverGroup &&
        popover &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              aria-hidden="true"
              onClick={closePopover}
              className="fixed inset-0 z-[9989] bg-slate-900/15 sm:bg-transparent"
            />
            <div
              ref={popoverRef}
              role="menu"
              aria-label={`Atalhos de ${activePopoverGroup.label}`}
              style={
                popoverCoords
                  ? { top: popoverCoords.top, left: popoverCoords.left }
                  : { top: -9999, left: -9999 }
              }
              className={cn(
                'fixed z-[9990] min-w-[225px] max-w-[min(290px,calc(100vw-16px))] bg-white rounded-lg border border-slate-200 shadow-lg p-1.5 transition-opacity duration-100',
                popoverCoords ? 'opacity-100' : 'opacity-0'
              )}
            >
              <div className="px-2 py-1 mb-1 border-b border-slate-100 flex items-center justify-between gap-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
                  {activePopoverGroup.label}
                </span>
                <span className="text-[9.5px] font-medium text-slate-400 shrink-0">
                  {(activePopoverGroup.primary ? 1 : 0) + activePopoverGroup.secondary.length} itens
                </span>
              </div>

              <div className="flex flex-col gap-0.5 max-h-[60vh] overflow-y-auto overscroll-contain">
                {[
                  ...(activePopoverGroup.primary ? [activePopoverGroup.primary] : []),
                  ...activePopoverGroup.secondary,
                ].map((item, idx) => {
                  const isPrimary = Boolean(activePopoverGroup.primary) && idx === 0;
                  return (
                    <button
                      key={item.path}
                      type="button"
                      role="menuitem"
                      onClick={() => handleNavigate(item)}
                      className={cn(
                        'flex items-center gap-2.5 w-full px-2.5 py-2 sm:py-1.5 rounded-md text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40',
                        isPrimary ? 'bg-slate-50 hover:bg-slate-100' : 'hover:bg-slate-100 active:bg-slate-200/70'
                      )}
                    >
                      <span className="shrink-0 flex items-center justify-center">
                        <RibbonIcon
                          path={item.path}
                          size={18}
                          fallbackIcon={item.icon}
                          fallbackColor={item.iconColor}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11.5px] font-medium text-slate-800 leading-[1.3] pb-[1px] truncate">
                          {item.label}
                        </span>
                        <span className="block text-[10px] text-slate-400 leading-[1.3] pb-[1px] truncate">
                          {item.subtitle}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>,
          document.body
        )}
    </section>
  );
}
