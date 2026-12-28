import React from 'react';
import { LucideIcon } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useUnits } from '../contexts/UnitContext';
import { getUnitColorTheme } from '../lib/unitColors';
import { RibbonIcon, hasRibbonIcon } from './RibbonIcons';
import { cn } from '../lib/utils';

interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  badge?: string;
  children?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, description, icon: Icon, badge, children, className }: PageHeaderProps) {
  const location = useLocation();
  const { selectedUnit, selectedUnitId, hasMultipleUnits, getUnitName } = useUnits();
  const unitTheme = getUnitColorTheme(selectedUnit || selectedUnitId);
  const isMainUnit = Boolean(selectedUnit?.is_main || selectedUnitId === 'matriz');
  const unitLabel = getUnitName(selectedUnitId) || selectedUnit?.name || (isMainUnit ? 'Matriz' : 'Filial');
  const unitBadgeText = isMainUnit && unitLabel.toLowerCase().startsWith('matriz')
    ? unitLabel
    : `${isMainUnit ? 'Matriz' : 'Filial'} · ${unitLabel}`;
  const fullPath = `${location.pathname}${location.search}`;
  const useUnifiedIcon = hasRibbonIcon(fullPath);

  return (
    <header
      className={cn(
        "sticky top-0 z-[25] shrink-0 w-[calc(100%+1.25rem)] sm:w-[calc(100%+1.75rem)] lg:w-[calc(100%+2.5rem)] -mx-2.5 sm:-mx-3.5 lg:-mx-5 px-2.5 sm:px-3.5 lg:px-5 py-2.5 sm:py-3 mb-2.5 sm:mb-3.5",
        "bg-[#E7EEF5] shadow-xs",
        unitTheme.pageHeaderBorder,
        "transition-colors duration-200",
        "print:static print:w-full print:m-0 print:p-0 print:bg-transparent print:border-none print:shadow-none",
        className
      )}
    >
      <div className="max-w-[1560px] mx-auto w-full min-w-0 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3.5">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {/* Standardized Unified Icon Container */}
          {(useUnifiedIcon || Icon) && (
            <div
              className={cn(
                "w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center overflow-hidden shrink-0",
                useUnifiedIcon
                  ? "bg-white border border-slate-200/90 shadow-2xs"
                  : "bg-slate-800 border border-slate-900 shadow-xs"
              )}
            >
              {useUnifiedIcon ? (
                <RibbonIcon path={fullPath} size={22} fallbackIcon={Icon} fallbackColor="text-slate-700" />
              ) : (
                Icon && <Icon className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-white" />
              )}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2.5 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight uppercase font-sans leading-tight break-words sm:truncate">
                {title}
              </h2>
              {badge && (
                <span className={cn(
                  "text-[9.5px] font-black uppercase tracking-widest px-2 py-0.5 rounded border shrink-0",
                  unitTheme.badgeBg,
                  unitTheme.badgeText,
                  unitTheme.badgeBorder
                )}>
                  {badge}
                </span>
              )}
              {hasMultipleUnits && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 text-[9px] sm:text-[9.5px] font-bold uppercase tracking-wider px-1.5 sm:px-2 py-0.5 rounded border shrink-0 max-w-full print:hidden",
                    unitTheme.badgeBg,
                    unitTheme.badgeText,
                    unitTheme.badgeBorder
                  )}
                  title={`Unidade ativa: ${unitLabel} (${isMainUnit ? 'Matriz' : 'Filial / Polo'})`}
                >
                  <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", unitTheme.dotIndicator)} />
                  <span className="truncate">{unitBadgeText}</span>
                </span>
              )}
            </div>
            {description && (
              <p className="text-[9px] sm:text-[9.5px] font-semibold text-slate-600 mt-0.5 uppercase tracking-wider leading-relaxed line-clamp-2 sm:line-clamp-none sm:whitespace-normal">
                {description}
              </p>
            )}
          </div>
        </div>
        {children && (
          <div className="w-full lg:w-auto flex flex-wrap items-center gap-1.5 sm:gap-2 lg:shrink-0">
            {children}
          </div>
        )}
      </div>
    </header>
  );
}
