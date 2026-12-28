import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import {
  ALL_SHORTCUT_REGISTRY,
  ShortcutItem,
  getFavoritePaths,
  resetToDefaultFavorites,
  subscribeToFavorites,
} from '../lib/favoriteShortcuts';
import { RibbonIcon } from './RibbonIcons';
import { cn } from '../lib/utils';

type LauncherTabId = 'favoritos' | 'secretaria' | 'academico' | 'financeiro' | 'sistema';

const LAUNCHER_TABS: { id: LauncherTabId; label: string; paths?: string[] }[] = [
  { id: 'favoritos', label: 'Favoritos' },
  {
    id: 'secretaria',
    label: 'Secretaria',
    paths: [
      '/students',
      '/student-ficha',
      '/classes',
      '/courses',
      '/subjects',
      '/teachers',
      '/impressos',
      '/cadastros-relatorios',
      '/archive',
      '/import',
    ],
  },
  {
    id: 'academico',
    label: 'Acadêmico',
    paths: [
      '/attendance',
      '/monthly-attendance',
      '/grades',
      '/assessments',
      '/bulletin',
      '/documents',
      '/calendar?view=month',
      '/calendar?view=annual',
      '/calendar?view=management',
    ],
  },
  {
    id: 'financeiro',
    label: 'Financeiro',
    paths: [
      '/contributions',
      '/treasury',
      '/accounts-payable',
      '/pix-conference',
      '/receipts',
      '/boletim-financeiro',
      '/prestacao-contas',
      '/financial-report',
      '/financial',
      '/chart-of-accounts',
    ],
  },
  {
    id: 'sistema',
    label: 'Sistema',
    paths: [
      '/parishes?view=management',
      '/parishes?view=reports',
      '/settings',
      '/users',
      '/settings?tab=financial',
      '/backup',
    ],
  },
];

const SHORT_TILE_LABELS: Record<string, string> = {
  '/student-ficha': 'Histórico / Ficha',
  '/impressos?type=declaracao': 'Decl. Matrícula',
  '/impressos?type=carteirinhas': 'Carteirinhas',
  '/impressos?type=etiquetas': 'Etiquetas',
  '/documents': 'Certificados',
  '/assessments': 'Avaliações',
  '/grades': 'Lançar Notas',
  '/bulletin': 'Boletim',
  '/monthly-attendance': 'Lista Chamada',
  '/calendar?view=month': 'Calendário',
  '/calendar?view=annual': 'Cal. Anual',
  '/calendar?view=management': 'Grade Horária',
  '/chart-of-accounts': 'Cad. Financeiro',
  '/prestacao-contas': 'Prest. Contas',
  '/boletim-financeiro': 'Boletim Fin.',
  '/financial-report': 'Rel. Financeiro',
  '/financial': 'Painel Fin.',
  '/parishes?view=management': 'Diocese',
  '/parishes?view=reports': 'Rel. Diocese',
  '/settings?tab=financial': 'Mensalidades',
  '/backup': 'Backup',
};

const STORAGE_TAB_KEY = 'escmin_touch_launcher_tab';
const STORAGE_COLLAPSED_KEY = 'escmin_touch_launcher_collapsed';

interface CompactAppLauncherProps {
  canAccess: (path: string) => boolean;
}

export function CompactAppLauncher({ canAccess }: CompactAppLauncherProps) {
  const navigate = useNavigate();
  const [favoritePaths, setFavoritePaths] = useState<string[]>(() => getFavoritePaths());
  const [activeTab, setActiveTab] = useState<LauncherTabId>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_TAB_KEY) as LauncherTabId | null;
      if (saved && LAUNCHER_TABS.some((t) => t.id === saved)) return saved;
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

  const resolvedTabs = useMemo(() => {
    return LAUNCHER_TABS.map((tab) => {
      const sourcePaths = tab.id === 'favoritos' ? favoritePaths : tab.paths ?? [];
      const items: ShortcutItem[] = sourcePaths
        .filter((p) => canAccess(p.split('?')[0]))
        .map((p) => ALL_SHORTCUT_REGISTRY[p])
        .filter(Boolean);
      return { id: tab.id, label: tab.label, items };
    }).filter((tab) => tab.id === 'favoritos' || tab.items.length > 0);
  }, [favoritePaths, canAccess]);

  const currentTab = resolvedTabs.find((t) => t.id === activeTab) ?? resolvedTabs[0];

  const handleSelectTab = (tabId: LauncherTabId) => {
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

  return (
    <section
      aria-label="Acesso rápido para toque"
      className="w-full bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden"
    >
      {/* Abas superiores confortáveis ao toque */}
      <div className="flex items-stretch justify-between bg-slate-50 border-b border-slate-200 px-2 pt-1.5 gap-1">
        <div
          role="tablist"
          aria-label="Módulos rápidos"
          className="flex items-end flex-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden gap-0.5"
        >
          {resolvedTabs.map((tab) => {
            const isActive = currentTab.id === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectTab(tab.id)}
                className={cn(
                  'px-3 py-2 text-xs leading-none whitespace-nowrap shrink-0 rounded-t-lg transition-colors cursor-pointer',
                  isActive
                    ? 'bg-white text-slate-900 font-semibold border-t border-x border-slate-200 -mb-px pb-[9px]'
                    : 'text-slate-600 font-medium hover:text-slate-900 hover:bg-white/60'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleToggleCollapse}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expandir atalhos' : 'Recolher atalhos'}
          className="p-2 text-slate-400 hover:text-slate-700 rounded-lg shrink-0 mb-0.5 cursor-pointer"
        >
          {collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
      </div>

      {/* Grade de toque: 2 cols (celular) | 3 cols (>=480px) | 4 cols (tablet pequeno) | 5 cols (tablet horizontal) */}
      {!collapsed && (
        <div className="p-2.5 sm:p-3">
          {currentTab.items.length > 0 ? (
            <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
              {currentTab.items.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  onClick={() =>
                    navigate(item.path, item.state ? { state: item.state } : undefined)
                  }
                  className="flex flex-col items-center justify-center gap-1.5 min-h-[72px] p-2.5 rounded-xl bg-slate-50/70 hover:bg-slate-100 active:bg-slate-200/70 border border-slate-200/80 transition-all active:scale-[0.98] cursor-pointer text-center"
                >
                  <span className="flex items-center justify-center shrink-0">
                    <RibbonIcon
                      path={item.path}
                      size={26}
                      fallbackIcon={item.icon}
                      fallbackColor={item.iconColor}
                    />
                  </span>
                  <span className="text-[11px] font-semibold text-slate-800 leading-tight line-clamp-2 w-full">
                    {SHORT_TILE_LABELS[item.path] ?? item.label}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="py-4 px-3 flex flex-col items-center text-center gap-2.5 text-slate-500">
              <p className="text-xs leading-relaxed">
                Nenhum atalho nos seus favoritos ainda. Explore as abas acima ou restaure os atalhos padrão.
              </p>
              <button
                type="button"
                onClick={() => resetToDefaultFavorites()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-xl hover:bg-blue-100 cursor-pointer"
              >
                <RotateCcw size={14} />
                Restaurar padrão
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
