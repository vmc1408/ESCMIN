import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  Users,
  ClipboardCheck,
  Wallet,
  Menu,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useUnits } from '../contexts/UnitContext';
import { getUnitColorTheme } from '../lib/unitColors';
import { cn } from '../lib/utils';

interface MobileBottomNavProps {
  onOpenMenu: () => void;
}

interface NavItem {
  key: string;
  label: string;
  path?: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  matchPaths?: string[];
  action?: () => void;
}

export function MobileBottomNav({ onOpenMenu }: MobileBottomNavProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { canAccess } = useAuth();
  const { selectedUnit, selectedUnitId } = useUnits();
  const unitTheme = getUnitColorTheme(selectedUnit || selectedUnitId);

  const financialTarget = canAccess('/contributions')
    ? '/contributions'
    : canAccess('/treasury')
      ? '/treasury'
      : canAccess('/financial')
        ? '/financial'
        : null;

  const items: NavItem[] = [
    {
      key: 'home',
      label: 'Início',
      path: '/',
      icon: Home,
      matchPaths: ['/'],
    },
    ...(canAccess('/students')
      ? [
          {
            key: 'students',
            label: 'Alunos',
            path: '/students',
            icon: Users,
            matchPaths: ['/students', '/student-ficha', '/archive', '/import'],
          },
        ]
      : []),
    ...(canAccess('/attendance')
      ? [
          {
            key: 'attendance',
            label: 'Chamada',
            path: '/attendance',
            icon: ClipboardCheck,
            matchPaths: ['/attendance', '/monthly-attendance', '/grades', '/assessments'],
          },
        ]
      : []),
    ...(financialTarget
      ? [
          {
            key: 'finance',
            label: 'Financeiro',
            path: financialTarget,
            icon: Wallet,
            matchPaths: [
              '/contributions',
              '/treasury',
              '/financial',
              '/financial-report',
              '/pix-conference',
              '/receipts',
              '/accounts-payable',
              '/boletim-financeiro',
              '/prestacao-contas',
            ],
          },
        ]
      : []),
    {
      key: 'menu',
      label: 'Menu',
      icon: Menu,
      action: onOpenMenu,
    },
  ];

  const isActiveItem = (item: NavItem) => {
    if (!item.matchPaths) return false;
    return item.matchPaths.includes(location.pathname);
  };

  return (
    <nav
      aria-label="Navegação rápida móvel"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_20px_-8px_rgba(15,23,42,0.12)] print:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="max-w-2xl mx-auto h-16 px-1.5 flex items-stretch justify-around">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActiveItem(item);
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                if (item.action) {
                  item.action();
                } else if (item.path) {
                  navigate(item.path);
                }
              }}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex-1 min-w-0 flex flex-col items-center justify-center gap-1 rounded-xl mx-0.5 my-1.5 transition-colors cursor-pointer active:scale-95',
                active
                  ? 'bg-slate-100 text-slate-900 font-semibold'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50'
              )}
            >
              <span className="relative flex items-center justify-center">
                <Icon size={20} className={active ? 'text-slate-900' : 'text-slate-500'} />
                {active && (
                  <span
                    className={cn(
                      'absolute -top-1 -right-1.5 w-1.5 h-1.5 rounded-full',
                      unitTheme.dotIndicator
                    )}
                  />
                )}
              </span>
              <span className="text-[10.5px] leading-[1.25] pb-[1px] truncate max-w-full px-0.5">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
