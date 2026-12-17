import { useEffect } from 'react';
import {
  BASE_MODAL_Z_INDEX,
  computeClampedModalOffset,
  computeElevatedModalZIndex,
  MODAL_INTERACTIVE_TARGET_SELECTOR,
  SYSTEM_PRIORITY_Z_THRESHOLD
} from '../lib/modalPositioning';

interface OffsetState {
  x: number;
  y: number;
}

interface ActiveDragSession {
  backdrop: HTMLElement;
  panel: HTMLElement;
  startClientX: number;
  startClientY: number;
  startOffsetX: number;
  startOffsetY: number;
  panelStartRect: DOMRect;
  pointerId: number;
}

function getNumericZIndex(el: HTMLElement): number {
  const inlineZ = Number.parseInt(el.style.zIndex || '', 10);
  if (!Number.isNaN(inlineZ)) return inlineZ;
  const computed = Number.parseInt(window.getComputedStyle(el).zIndex || '', 10);
  return Number.isNaN(computed) ? 0 : computed;
}

function isElementVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function getModalPanel(backdrop: HTMLElement): HTMLElement | null {
  if (
    backdrop.hasAttribute('data-modal-ignore') ||
    backdrop.closest('[data-modal-ignore]') ||
    backdrop.classList.contains('pointer-events-none') ||
    backdrop.classList.contains('lg:hidden') ||
    backdrop.getAttribute('role') === 'tooltip' ||
    backdrop.getAttribute('role') === 'status'
  ) {
    return null;
  }

  const children = Array.from(backdrop.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement
  );
  if (children.length === 0) return null;

  const panel =
    children.find(
      child =>
        !child.hasAttribute('data-modal-ignore') &&
        !(child.classList.contains('inset-0') && child.classList.contains('absolute'))
    ) || null;

  if (!panel || !isElementVisible(panel)) return null;

  const rect = panel.getBoundingClientRect();
  if (rect.width < 180 || rect.height < 90) return null;

  // Ignora telas em tela cheia (ex.: visualização de impressão 100% ou bloqueio full-viewport)
  const isFullViewportSheet =
    rect.width >= window.innerWidth - 6 && rect.height >= window.innerHeight - 6;
  if (isFullViewportSheet) return null;

  return panel;
}

function isLikelyModalBackdrop(el: HTMLElement): boolean {
  if (!el.classList.contains('fixed') || !el.classList.contains('inset-0')) return false;
  if (
    el.hasAttribute('data-modal-ignore') ||
    el.closest('[data-modal-ignore]') ||
    el.classList.contains('pointer-events-none') ||
    el.classList.contains('lg:hidden')
  ) {
    return false;
  }
  const style = window.getComputedStyle(el);
  if (style.position !== 'fixed' || style.display === 'none') return false;
  return getModalPanel(el) !== null;
}

function findHeaderDragElement(panel: HTMLElement): HTMLElement | null {
  const explicit = panel.querySelector<HTMLElement>('[data-modal-drag-handle="true"]');
  if (explicit && panel.contains(explicit)) return explicit;

  const panelRect = panel.getBoundingClientRect();
  const firstChild = panel.firstElementChild;
  if (!(firstChild instanceof HTMLElement)) return null;

  const childRect = firstChild.getBoundingClientRect();
  const spansMostWidth = childRect.width >= panelRect.width * 0.68;
  const reasonableHeaderHeight =
    childRect.height >= 28 &&
    childRect.height <= 130 &&
    childRect.height < panelRect.height * 0.45;

  if (!spansMostWidth || !reasonableHeaderHeight) return null;

  const hasHeaderSemiotics =
    Boolean(firstChild.querySelector('h1, h2, h3, h4, button')) ||
    firstChild.className.includes('border-b') ||
    firstChild.className.includes('bg-slate-900') ||
    firstChild.className.includes('bg-slate-800') ||
    firstChild.className.includes('bg-teal-') ||
    firstChild.className.includes('bg-blue-') ||
    firstChild.className.includes('bg-indigo-') ||
    firstChild.className.includes('bg-emerald-');

  return hasHeaderSemiotics ? firstChild : null;
}

function isWithinTopDragStrip(panel: HTMLElement, clientX: number, clientY: number): boolean {
  const rect = panel.getBoundingClientRect();
  if (clientX < rect.left || clientX > rect.right) return false;
  // Evita conflito com barra de rolagem à direita quando o próprio painel rola
  if (panel.scrollHeight > panel.clientHeight && clientX > rect.right - 18) return false;
  return clientY >= rect.top && clientY <= rect.top + 60;
}

export function GlobalModalManager() {
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const trackedBackdrops = new Map<HTMLElement, number>();
    const panelOffsets = new WeakMap<HTMLElement, OffsetState>();
    const panelHandles = new WeakMap<HTMLElement, HTMLElement>();
    let activeDrag: ActiveDragSession | null = null;
    let rafScanId: number | null = null;

    const getOffset = (panel: HTMLElement): OffsetState => {
      return panelOffsets.get(panel) || { x: 0, y: 0 };
    };

    const applyOffset = (panel: HTMLElement, offset: OffsetState) => {
      panelOffsets.set(panel, offset);
      if (offset.x === 0 && offset.y === 0) {
        if (panel.dataset.modalMoved === 'true') {
          panel.style.left = '0px';
          panel.style.top = '0px';
          delete panel.dataset.modalMoved;
        }
        return;
      }
      if (window.getComputedStyle(panel).position === 'static') {
        panel.style.position = 'relative';
      }
      panel.dataset.modalMoved = 'true';
      panel.style.left = `${offset.x}px`;
      panel.style.top = `${offset.y}px`;
    };

    const enhanceModals = () => {
      const candidates = Array.from(document.querySelectorAll<HTMLElement>('.fixed.inset-0'));
      const activeSet = new Set<HTMLElement>();

      // Remove backdrops desmontados
      for (const existing of Array.from(trackedBackdrops.keys())) {
        if (!existing.isConnected || !isLikelyModalBackdrop(existing)) {
          trackedBackdrops.delete(existing);
        }
      }

      for (const backdrop of candidates) {
        if (!isLikelyModalBackdrop(backdrop)) continue;
        activeSet.add(backdrop);

        if (!trackedBackdrops.has(backdrop)) {
          const declaredZ = getNumericZIndex(backdrop);
          const activeRegularZs = Array.from(trackedBackdrops.values());
          const assignedZ = computeElevatedModalZIndex(declaredZ, activeRegularZs);
          trackedBackdrops.set(backdrop, assignedZ);

          if (assignedZ > declaredZ) {
            backdrop.style.zIndex = String(assignedZ);
          }
          backdrop.dataset.modalEnhanced = 'true';
        }

        const panel = getModalPanel(backdrop);
        if (panel && !panel.hasAttribute('data-custom-modal-drag')) {
          const existingHandle = panelHandles.get(panel);
          if (!existingHandle || !existingHandle.isConnected) {
            const headerEl = findHeaderDragElement(panel);
            if (headerEl) {
              headerEl.setAttribute('data-modal-drag-handle', 'true');
              panelHandles.set(panel, headerEl);
            }
          }
        }
      }

      // Garante limpeza se algum backdrop antigo não está mais no conjunto ativo
      for (const existing of Array.from(trackedBackdrops.keys())) {
        if (!activeSet.has(existing)) {
          trackedBackdrops.delete(existing);
        }
      }
    };

    const scheduleScan = () => {
      if (rafScanId !== null) return;
      rafScanId = window.requestAnimationFrame(() => {
        rafScanId = null;
        enhanceModals();
      });
    };

    const bringBackdropForward = (backdrop: HTMLElement) => {
      const currentZ = getNumericZIndex(backdrop);
      if (currentZ >= SYSTEM_PRIORITY_Z_THRESHOLD) return;
      const activeRegularZs = Array.from(trackedBackdrops.values());
      const maxRegular = activeRegularZs.reduce(
        (max, z) => (z < SYSTEM_PRIORITY_Z_THRESHOLD && z > max ? z : max),
        BASE_MODAL_Z_INDEX
      );
      if (currentZ < maxRegular) {
        const nextZ = Math.min(480, maxRegular + 1);
        trackedBackdrops.set(backdrop, nextZ);
        backdrop.style.zIndex = String(nextZ);
      }
    };

    const canStartDragFromTarget = (
      target: EventTarget | null,
      clientX: number,
      clientY: number
    ): { backdrop: HTMLElement; panel: HTMLElement } | null => {
      if (!(target instanceof Element)) return null;
      if (target.closest(MODAL_INTERACTIVE_TARGET_SELECTOR)) return null;

      const backdrop = target.closest<HTMLElement>('.fixed.inset-0');
      if (!backdrop || !isLikelyModalBackdrop(backdrop)) return null;

      const panel = getModalPanel(backdrop);
      if (!panel || panel.hasAttribute('data-custom-modal-drag')) return null;
      if (!panel.contains(target)) return null;

      const handle = panelHandles.get(panel) || findHeaderDragElement(panel);
      if (handle) {
        panelHandles.set(panel, handle);
        if (!handle.contains(target) && !isWithinTopDragStrip(panel, clientX, clientY)) {
          return null;
        }
      } else if (!isWithinTopDragStrip(panel, clientX, clientY)) {
        return null;
      }

      return { backdrop, panel };
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      // Mesmo ao clicar dentro do corpo do modal, traz o modal clicado para frente caso haja outro aberto
      if (e.target instanceof Element) {
        const clickedBackdrop = e.target.closest<HTMLElement>('.fixed.inset-0');
        if (clickedBackdrop && trackedBackdrops.has(clickedBackdrop)) {
          bringBackdropForward(clickedBackdrop);
        }
      }

      const match = canStartDragFromTarget(e.target, e.clientX, e.clientY);
      if (!match) return;

      const { backdrop, panel } = match;
      const currentOffset = getOffset(panel);
      const panelStartRect = panel.getBoundingClientRect();

      if (window.getComputedStyle(panel).position === 'static') {
        panel.style.position = 'relative';
      }
      panel.setAttribute('data-modal-dragging', 'true');

      activeDrag = {
        backdrop,
        panel,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startOffsetX: currentOffset.x,
        startOffsetY: currentOffset.y,
        panelStartRect,
        pointerId: e.pointerId
      };
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!activeDrag || e.pointerId !== activeDrag.pointerId) return;
      if (!activeDrag.panel.isConnected) {
        activeDrag = null;
        return;
      }

      const nextOffset = computeClampedModalOffset({
        panelRect: activeDrag.panelStartRect,
        startOffsetX: activeDrag.startOffsetX,
        startOffsetY: activeDrag.startOffsetY,
        deltaX: e.clientX - activeDrag.startClientX,
        deltaY: e.clientY - activeDrag.startClientY,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight
      });

      applyOffset(activeDrag.panel, nextOffset);
    };

    const endDrag = (e?: PointerEvent) => {
      if (!activeDrag) return;
      if (e && e.pointerId !== activeDrag.pointerId) return;
      activeDrag.panel.removeAttribute('data-modal-dragging');
      activeDrag = null;
    };

    const handleDoubleClick = (e: MouseEvent) => {
      const match = canStartDragFromTarget(e.target, e.clientX, e.clientY);
      if (!match) return;
      applyOffset(match.panel, { x: 0, y: 0 });
    };

    const handleWindowResize = () => {
      for (const backdrop of Array.from(trackedBackdrops.keys())) {
        if (!backdrop.isConnected) continue;
        const panel = getModalPanel(backdrop);
        if (!panel || panel.dataset.modalMoved !== 'true') continue;
        const offset = getOffset(panel);
        const clamped = computeClampedModalOffset({
          panelRect: panel.getBoundingClientRect(),
          startOffsetX: offset.x,
          startOffsetY: offset.y,
          deltaX: 0,
          deltaY: 0,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight
        });
        applyOffset(panel, clamped);
      }
    };

    enhanceModals();

    const observer = new MutationObserver(() => {
      scheduleScan();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style']
    });

    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('pointermove', handlePointerMove, true);
    window.addEventListener('pointerup', endDrag, true);
    window.addEventListener('pointercancel', endDrag, true);
    document.addEventListener('dblclick', handleDoubleClick, true);
    window.addEventListener('resize', handleWindowResize);

    return () => {
      if (rafScanId !== null) window.cancelAnimationFrame(rafScanId);
      observer.disconnect();
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('pointermove', handlePointerMove, true);
      window.removeEventListener('pointerup', endDrag, true);
      window.removeEventListener('pointercancel', endDrag, true);
      document.removeEventListener('dblclick', handleDoubleClick, true);
      window.removeEventListener('resize', handleWindowResize);
    };
  }, []);

  return null;
}
