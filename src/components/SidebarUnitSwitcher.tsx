import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Building2, ChevronDown, Check, GraduationCap, ExternalLink } from 'lucide-react';
import { useUnits } from '../contexts/UnitContext';
import { useAuth } from '../contexts/AuthContext';
import { getUnitColorTheme } from '../lib/unitColors';
import { cn } from '../lib/utils';
import { ConfirmDialog } from './ConfirmDialog';

interface SidebarUnitSwitcherProps {
  onUnitSwitched?: () => void;
}

export function SidebarUnitSwitcher({ onUnitSwitched }: SidebarUnitSwitcherProps = {}) {
  const { profile } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { 
    activeUnits, 
    hasMultipleUnits, 
    selectedUnitId, 
    setSelectedUnitId, 
    selectedUnit, 
    isRestricted, 
    canSwitchUnit, 
    isTeacherUser, 
    getUnitName 
  } = useUnits();

  const [isOpen, setIsOpen] = useState(false);
  const [pendingUnit, setPendingUnit] = useState<{ id: string; name: string; isMain: boolean } | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Se o usuário pode alternar unidades e a unidade ativa estiver como 'all' (legado), migra para a Matriz
  useEffect(() => {
    if (canSwitchUnit && selectedUnitId === 'all' && activeUnits.length > 0) {
      const mainUnit = activeUnits.find(u => u.is_main || u.id === 'matriz') || activeUnits[0];
      if (mainUnit) {
        setSelectedUnitId(mainUnit.id);
      }
    }
  }, [canSwitchUnit, selectedUnitId, activeUnits, setSelectedUnitId]);

  // Fechar ao clicar fora (sem desfocar o restante da tela)
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Fechar com a tecla Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Se não há unidades cadastradas, não exibe
  if (!hasMultipleUnits && !isRestricted && activeUnits.length === 0) {
    return null;
  }

  const currentUnitTheme = getUnitColorTheme(selectedUnit || selectedUnitId);
  const isCurrentMain = Boolean(selectedUnit?.is_main || selectedUnitId === 'matriz');
  const rawUnitName = getUnitName(selectedUnitId) || selectedUnit?.name || 'Matriz - Itapegica';
  const currentUnitDisplayName = (rawUnitName === 'Sede / Matriz' || rawUnitName === 'Sede - Matriz') 
    ? 'Matriz - Itapegica' 
    : rawUnitName;

  return (
    <div className="px-3 pt-2 pb-2 border-b border-[#1F4A54] shrink-0 select-none relative" ref={dropdownRef}>
      {!canSwitchUnit ? (
        // Modo estático para Usuários com Unidade Fixa ou Docentes
        isTeacherUser ? (
          <div 
            className={cn(
              "flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg border shadow-2xs transition-colors duration-200",
              currentUnitTheme.sidebarCardBg
            )}
            title={isRestricted ? `Docente restrito ao polo: ${currentUnitDisplayName}` : 'Perfil Docente: Acesso direto às turmas sob sua regência pedagógica.'}
          >
            <div className={cn("w-6 h-6 rounded-md flex items-center justify-center shrink-0", currentUnitTheme.sidebarIconBox)}>
              <GraduationCap size={13} />
            </div>
            <div className="flex flex-col min-w-0 text-left flex-1">
              <span className="font-bold text-white text-xs truncate">
                {profile?.name || 'Docente'}
              </span>
              <span className={cn("text-[8px] font-bold uppercase tracking-wider flex items-center gap-1 mt-0.5 truncate", currentUnitTheme.sidebarAccentText)}>
                <span className={cn("w-1.5 h-1.5 rounded-full inline-block shrink-0", currentUnitTheme.dotIndicator)}></span>
                {isRestricted ? `Docente • ${currentUnitDisplayName}` : 'Área Docente'}
              </span>
            </div>
          </div>
        ) : (
          <div 
            className={cn(
              "flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg border shadow-2xs transition-colors duration-200",
              currentUnitTheme.sidebarCardBg
            )}
            title={`Acesso restrito exclusivamente à unidade: ${currentUnitDisplayName}`}
          >
            <div className={cn("w-6 h-6 rounded-md flex items-center justify-center shrink-0", currentUnitTheme.sidebarIconBox)}>
              <Building2 size={13} />
            </div>
            <div className="flex flex-col min-w-0 text-left flex-1">
              <span className="font-bold text-white text-xs truncate">
                {currentUnitDisplayName}
              </span>
              <span className={cn("text-[8px] font-bold uppercase tracking-wider flex items-center gap-1 mt-0.5", currentUnitTheme.sidebarAccentText)}>
                <span className={cn("w-1.5 h-1.5 rounded-full inline-block shrink-0", currentUnitTheme.dotIndicator)}></span>
                {isCurrentMain ? 'Matriz' : 'Filial'} • Atribuída
              </span>
            </div>
          </div>
        )
      ) : (
        // Seletor com Menu Flutuante Suave (não empurra nem desfoca a sidebar)
        <>
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className={cn(
              "w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left transition-all duration-200 cursor-pointer group shadow-2xs",
              isOpen 
                ? currentUnitTheme.sidebarCardOpenBg
                : currentUnitTheme.sidebarCardBg
            )}
            title="Clique para alternar a unidade operacional"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className={cn(
                "w-2.5 h-2.5 rounded-full inline-block shrink-0 ring-2 ring-white/20 shadow-2xs",
                currentUnitTheme.dotIndicator
              )} />
              <div className="flex flex-col min-w-0">
                <span className="font-bold text-white text-xs truncate transition-colors">
                  {currentUnitDisplayName}
                </span>
                <span className={cn("text-[8px] font-bold uppercase tracking-wider mt-0.5 flex items-center gap-1.5", currentUnitTheme.sidebarAccentText)}>
                  <span>{isCurrentMain ? 'Matriz' : 'Filial / Polo'}</span>
                </span>
              </div>
            </div>

            <ChevronDown 
              size={13} 
              className={cn(
                "transition-transform duration-150 shrink-0",
                currentUnitTheme.sidebarAccentText,
                "group-hover:text-white",
                isOpen && "rotate-180 text-white"
              )} 
            />
          </button>

          {/* Menu Flutuante Suspenso (Overlay Suave - não empurra o layout) */}
          {isOpen && (
            <div 
              className="absolute left-2 right-2 top-full mt-1.5 bg-[#0B2025] border border-[#245661] shadow-2xl rounded-xl p-1.5 z-50 animate-in fade-in zoom-in-95 duration-100"
            >
              <div className="px-2 py-1 text-[8.5px] font-bold uppercase tracking-wider text-slate-200 flex items-center justify-between border-b border-[#1F4A54] pb-1 mb-1">
                <span>Unidades Operacionais</span>
                <span className="text-[8px] text-slate-200 font-semibold bg-white/10 px-1.5 py-0.2 rounded border border-white/15">
                  {activeUnits.length} {activeUnits.length === 1 ? 'Polo' : 'Polos'}
                </span>
              </div>

              {/* Lista apenas com as Unidades Reais (sem opção "Todas as unidades") */}
              <div className="space-y-0.5 max-h-52 overflow-y-auto sidebar-scrollbar">
                {activeUnits.map(u => {
                  const isMain = u.is_main || u.id === 'matriz';
                  const isSelected = (selectedUnitId || '').trim().toLowerCase() === (u.id || '').trim().toLowerCase();
                  const uTheme = getUnitColorTheme(u);

                  return (
                    <button
                      key={u.id}
                      type="button"
                      title={`Alternar contexto operacional para ${u.name}${isMain ? ' (Matriz)' : ' (Filial)'}`}
                      onClick={() => {
                        setIsOpen(false);
                        if (!isSelected) {
                          setPendingUnit({ id: u.id, name: u.name, isMain });
                        }
                      }}
                      className={cn(
                        "w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer text-left border",
                        isSelected
                          ? uTheme.sidebarActiveBg
                          : cn("text-slate-200 hover:text-white border-transparent", uTheme.sidebarHoverBg)
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0 pr-1.5">
                        <span className={cn(
                          "w-2 h-2 rounded-full inline-block shrink-0 ring-1",
                          isSelected ? "bg-white ring-white/40" : `${uTheme.dotIndicator} ring-white/15`
                        )} />
                        <div className="flex flex-col min-w-0">
                          <span className="truncate text-[11px] font-bold">{u.name}</span>
                          {u.code && (
                            <span className={cn(
                              "text-[8.5px] font-mono leading-tight",
                              isSelected ? "text-white/85" : "text-slate-300"
                            )}>
                              {u.code}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span className={cn(
                          "text-[8px] font-bold px-1.5 py-0.2 rounded border",
                          isSelected
                            ? "bg-white/20 border-white/35 text-white"
                            : uTheme.sidebarBadge
                        )}>
                          {isMain ? 'Matriz' : 'Filial'}
                        </span>
                        {isSelected && <Check size={13} className="text-white shrink-0 ml-0.5" />}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Atalho para Gerenciamento */}
              <div className="pt-1 mt-1 border-t border-[#1F4A54]">
                <Link
                  to="/settings?tab=units"
                  onClick={() => setIsOpen(false)}
                  title="Cadastrar, editar ou gerenciar polos e unidades da instituição"
                  className="w-full flex items-center justify-center gap-1 py-1 text-[10px] font-bold text-slate-200 hover:text-teal-300 hover:bg-[#163D46] rounded-md transition-colors"
                >
                  <Building2 size={11} />
                  <span>Gerenciar Unidades</span>
                  <ExternalLink size={9} className="opacity-70" />
                </Link>
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingUnit)}
        variant="warning"
        title="Trocar de unidade operacional?"
        message={
          pendingUnit
            ? `Você está alternando de "${currentUnitDisplayName}" para "${pendingUnit.name}${pendingUnit.isMain ? ' (Matriz)' : ' (Filial / Polo)'}".\n\nTodos os formulários, cadastros, filtros e janelas abertos serão fechados para carregar exclusivamente os dados da unidade selecionada. Alterações não salvas serão descartadas.`
            : ''
        }
        confirmLabel="Trocar e recarregar"
        cancelLabel="Manter unidade atual"
        onCancel={() => setPendingUnit(null)}
        onConfirm={() => {
          if (pendingUnit) {
            if (location.state !== null && location.state !== undefined) {
              navigate(location.pathname + location.search, { replace: true, state: null });
            }
            setSelectedUnitId(pendingUnit.id);
            onUnitSwitched?.();
          }
          setPendingUnit(null);
        }}
      />
    </div>
  );
}
