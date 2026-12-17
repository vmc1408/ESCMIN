import React, { useState, useEffect } from 'react';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { Outlet, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { cn } from '../lib/utils';

export function Layout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const location = useLocation();

  // Fechar sidebar ao mudar de rota ou parâmetros no mobile
  useEffect(() => {
    setIsSidebarOpen(false);
  }, [location.pathname, location.search]);

  // Prevenir scroll quando sidebar aberto no mobile
  useEffect(() => {
    if (isSidebarOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
  }, [isSidebarOpen]);

  return (
    <div className="h-screen max-h-screen bg-[#DCE5EE] flex overflow-hidden print:block print:w-full print:overflow-visible print:h-auto print:bg-white print:m-0 font-sans">
      {/* Botão de Menu Mobile */}
      <button
        onClick={() => setIsSidebarOpen(true)}
        title="Abrir menu de navegação"
        className="lg:hidden fixed top-4 left-4 z-40 p-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg shadow-lg active:scale-90 transition-transform print:hidden"
      >
        <Menu size={20} />
      </button>

      {/* Overlay para fechar no Mobile */}
      {isSidebarOpen && (
        <div 
          data-modal-ignore="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[35] lg:hidden print:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar com classes responsivas */}
      <div className={cn(
        "fixed inset-y-0 left-0 z-40 lg:relative lg:z-30 lg:flex lg:flex-col h-screen max-h-screen overflow-hidden shrink-0 transition-transform duration-300 ease-in-out print:hidden",
        isSidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
      )}>
        <Sidebar onClose={() => setIsSidebarOpen(false)} />
      </div>

      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden print:block print:w-full print:overflow-visible print:h-auto">
        <div className="print:hidden sticky top-0 z-30 bg-white shadow-2xs shrink-0">
          <Navbar />
        </div>
        <main 
          className="flex-1 overflow-y-auto px-2 sm:px-3.5 lg:px-5 pb-6 pt-2 custom-scrollbar print:block print:w-full print:overflow-visible print:p-0 [overflow-anchor:none]"
          style={{ overflowAnchor: 'none' }}
        >
          <div className="max-w-[1560px] w-full mx-auto print:block print:w-full print:max-w-none">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
