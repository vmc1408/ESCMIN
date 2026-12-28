import { useEffect, useState } from 'react';

export type ViewportMode = 'mobile' | 'tablet' | 'desktop';

/**
 * Faixas oficiais de exibição do sistema:
 * - mobile:  < 640px (experiência de aplicativo com navegação inferior e grade de toque)
 * - tablet:  640px – 1023px (identidade própria para toque com atalhos amplos e barra inferior)
 * - desktop: >= 1024px (layout completo preservado; resolução mínima recomendada 1360x768)
 */
export const DESKTOP_MIN_RECOMMENDED = { width: 1360, height: 768 } as const;
export const VIEWPORT_BREAKPOINTS = {
  mobileMax: 639,
  tabletMin: 640,
  tabletMax: 1023,
  desktopMin: 1024,
} as const;

function readViewportMode(): ViewportMode {
  if (typeof window === 'undefined') return 'desktop';
  const width = window.innerWidth;
  if (width < VIEWPORT_BREAKPOINTS.tabletMin) return 'mobile';
  if (width < VIEWPORT_BREAKPOINTS.desktopMin) return 'tablet';
  return 'desktop';
}

export function useViewportMode(): {
  mode: ViewportMode;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isTouchLayout: boolean;
} {
  const [mode, setMode] = useState<ViewportMode>(() => readViewportMode());

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;

    const mqMobile = window.matchMedia(`(max-width: ${VIEWPORT_BREAKPOINTS.mobileMax}px)`);
    const mqTablet = window.matchMedia(
      `(min-width: ${VIEWPORT_BREAKPOINTS.tabletMin}px) and (max-width: ${VIEWPORT_BREAKPOINTS.tabletMax}px)`
    );

    const sync = () => {
      if (mqMobile.matches) setMode('mobile');
      else if (mqTablet.matches) setMode('tablet');
      else setMode('desktop');
    };

    sync();

    if (mqMobile.addEventListener) {
      mqMobile.addEventListener('change', sync);
      mqTablet.addEventListener('change', sync);
      return () => {
        mqMobile.removeEventListener('change', sync);
        mqTablet.removeEventListener('change', sync);
      };
    }

    mqMobile.addListener(sync);
    mqTablet.addListener(sync);
    return () => {
      mqMobile.removeListener(sync);
      mqTablet.removeListener(sync);
    };
  }, []);

  return {
    mode,
    isMobile: mode === 'mobile',
    isTablet: mode === 'tablet',
    isDesktop: mode === 'desktop',
    isTouchLayout: mode !== 'desktop',
  };
}
