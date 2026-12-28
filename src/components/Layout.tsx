import React, { useState, useEffect, useRef } from 'react';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Menu, CheckCircle2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { MobileBottomNav } from './MobileBottomNav';
import { useUnits } from '../contexts/UnitContext';

export function Layout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [unitSwitchNotice, setUnitSwitchNotice] = useState<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { selectedUnitId, selectedUnit, getUnitName } = useUnits();
  const mainRef = useRef<HTMLElement>(null);
  const prevUnitIdRef = useRef<string>(selectedUnitId);

  // Fechar sidebar ao mudar de rota ou parâmetros no mobile
  useEffect(() => {
    setIsSidebarOpen(false);
  }, [location.pathname, location.search]);

  // Ao trocar de unidade/polo: fecha formulários e modais via remount por key,
  // limpa location.state antigo, volta ao topo e notifica a unidade carregada.
  useEffect(() => {
    if (prevUnitIdRef.current === selectedUnitId) return;
    prevUnitIdRef.current = selectedUnitId;

    setIsSidebarOpen(false);
    mainRef.current?.scrollTo({ top: 0, behavior: 'auto' });

    if (location.state !== null && location.state !== undefined) {
      navigate(location.pathname + location.search, { replace: true, state: null });
    }

    const label = selectedUnitId === 'all'
      ? 'Todas as unidades'
      : (getUnitName(selectedUnitId) || selectedUnit?.name || selectedUnitId);
    setUnitSwitchNotice(`Dados carregados para: ${label}`);
  }, [selectedUnitId, selectedUnit, getUnitName, location.pathname, location.search, location.state, navigate]);

  useEffect(() => {
    if (!unitSwitchNotice) return;
    const timer = window.setTimeout(() => setUnitSwitchNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [unitSwitchNotice]);

  // Prevenir scroll quando sidebar aberto no mobile
  useEffect(() => {
    if (isSidebarOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
  }, [isSidebarOpen]);

  return (
    <div className="h-[100dvh] max-h-[100dvh] lg:h-screen lg:max-h-screen bg-[#DCE5EE] flex overflow-hidden print:block print:w-full print:overflow-visible print:h-auto print:bg-white print:m-0 font-sans">
      {/* Botão de Menu Mobile / Tablet */}
      <button
        onClick={() => setIsSidebarOpen(true)}
        title="Abrir menu de navegação"
        aria-label="Abrir menu de navegação"
        className="lg:hidden fixed top-3.5 left-2.5 sm:left-3.5 z-40 w-9 h-9 flex items-center justify-center bg-slate-900 hover:bg-slate-800 text-white rounded-lg shadow-lg active:scale-90 transition-transform print:hidden cursor-pointer"
      >
        <Menu size={19} />
      </button>

      {/* Overlay para fechar no Mobile / Tablet */}
      {isSidebarOpen && (
        <div 
          data-modal-ignore="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[35] lg:hidden print:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar com classes responsivas */}
      <div className={cn(
        "fixed inset-y-0 left-0 z-40 lg:relative lg:z-30 lg:flex lg:flex-col h-[100dvh] max-h-[100dvh] lg:h-screen lg:max-h-screen max-w-[85vw] lg:max-w-none overflow-hidden shrink-0 transition-transform duration-300 ease-in-out print:hidden",
        isSidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
      )}>
        <Sidebar onClose={() => setIsSidebarOpen(false)} />
      </div>

      <div className="flex-1 flex flex-col min-w-0 h-[100dvh] lg:h-screen overflow-hidden print:block print:w-full print:overflow-visible print:h-auto">
        <div className="print:hidden sticky top-0 z-30 bg-white shadow-2xs shrink-0">
          <Navbar />
        </div>
        <main 
          ref={mainRef}
          className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 sm:px-3.5 lg:px-5 pb-24 lg:pb-6 pt-0 custom-scrollbar print:block print:w-full print:overflow-visible print:p-0 [overflow-anchor:none]"
          style={{ overflowAnchor: 'none' }}
        >
          <div
            key={selectedUnitId}
            className="max-w-[1560px] w-full min-w-0 mx-auto print:block print:w-full print:max-w-none"
          >
            <Outlet />
          </div>
        </main>
        <MobileBottomNav onOpenMenu={() => setIsSidebarOpen(true)} />
      </div>

      {unitSwitchNotice && (
        <div
          role="status"
          aria-live="polite"
          data-modal-ignore="true"
          className="fixed bottom-20 lg:bottom-5 right-4 z-[450] flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold border border-slate-700 shadow-xl print:hidden animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
          <span>{unitSwitchNotice}</span>
        </div>
      )}
    </div>
  );
}
