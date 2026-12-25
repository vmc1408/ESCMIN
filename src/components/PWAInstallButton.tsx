import React, { useState } from 'react';
import { Download, Share, PlusSquare, X, Check, Copy, MonitorSmartphone, Globe } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstalled, isInstalling, canAutoInstall, guideMode, promptInstall, closeGuide } =
    usePWAInstall();
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={promptInstall}
        disabled={isInstalling}
        aria-label="Instalar aplicativo ESCMIN neste dispositivo"
        title={
          canAutoInstall
            ? 'Instalar o ESCMIN neste dispositivo com o ícone oficial'
            : 'Ver instruções para instalar o ESCMIN neste dispositivo'
        }
        className="group inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium tracking-wide text-teal-50/60 transition-all duration-200 hover:bg-white/[0.07] hover:text-white focus:outline-none focus:ring-1 focus:ring-amber-300/40 cursor-pointer disabled:opacity-50"
      >
        <Download
          size={13}
          strokeWidth={1.75}
          className="text-amber-300/70 shrink-0 transition-transform duration-200 group-hover:translate-y-[1px] group-hover:text-amber-300"
        />
        <span className="border-b border-transparent transition-colors duration-200 group-hover:border-white/30">
          {isInstalling ? 'Instalando...' : 'Instalar app'}
        </span>
      </button>

      <AnimatePresence>
        {guideMode && (
          <motion.div
            key="pwa-guide-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeGuide}
            className="fixed inset-0 z-[9998] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
          >
            <motion.div
              key="pwa-guide-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="pwa-guide-title"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-left text-slate-800 shadow-2xl"
            >
              <button
                type="button"
                onClick={closeGuide}
                aria-label="Fechar instruções de instalação"
                className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X size={16} />
              </button>

              <div className="mb-4 flex items-center gap-3 pr-6">
                <img
                  src="/pwa-192x192.png"
                  alt="ESCMIN"
                  className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 bg-white p-0.5 object-contain shadow-sm"
                />
                <div>
                  <h3
                    id="pwa-guide-title"
                    className="text-sm font-bold text-slate-900 leading-tight"
                  >
                    Instalar ESCMIN
                  </h3>
                  <p className="text-[11px] font-medium text-slate-500">
                    Acesso rápido como aplicativo
                  </p>
                </div>
              </div>

              {guideMode === 'ios' && (
                <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
                  <p>
                    No Safari do iPhone ou iPad, adicione o sistema manualmente à tela inicial:
                  </p>
                  <ol className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <li className="flex items-start gap-2.5">
                      <Share size={15} className="mt-0.5 shrink-0 text-teal-700" />
                      <span>
                        Toque no botão <strong className="text-slate-900">Compartilhar</strong> na
                        barra do navegador.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <PlusSquare size={15} className="mt-0.5 shrink-0 text-teal-700" />
                      <span>
                        Escolha <strong className="text-slate-900">Adicionar à Tela de Início</strong>{' '}
                        e confirme.
                      </span>
                    </li>
                  </ol>
                </div>
              )}

              {guideMode === 'iframe' && (
                <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
                    <Globe size={15} className="mt-0.5 shrink-0 text-amber-600" />
                    <span>
                      A instalação automática não pode ser iniciada dentro da janela embutida de
                      visualização.
                    </span>
                  </div>
                  <p>
                    Copie o endereço do sistema e abra em uma aba própria do{' '}
                    <strong className="text-slate-900">Chrome</strong> ou{' '}
                    <strong className="text-slate-900">Edge</strong> para instalar com um clique.
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-700 transition-colors hover:bg-slate-100 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check size={14} className="text-emerald-600" />
                        <span className="text-emerald-700">Endereço copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy size={14} />
                        <span>Copiar endereço do sistema</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {guideMode === 'desktop' && (
                <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
                  <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <MonitorSmartphone size={16} className="mt-0.5 shrink-0 text-teal-700" />
                    <span>
                      No <strong className="text-slate-900">Chrome</strong> ou{' '}
                      <strong className="text-slate-900">Edge</strong>, clique no ícone de
                      instalação no lado direito da barra de endereço (ou no menu do navegador em{' '}
                      <strong className="text-slate-900">Instalar aplicativo</strong>).
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    No Firefox para computador, adicione aos favoritos ou fixe a aba para acesso
                    rápido.
                  </p>
                </div>
              )}

              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={closeGuide}
                  className="rounded-xl bg-[#0C5A60] px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#09474C] cursor-pointer"
                >
                  Entendi
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
