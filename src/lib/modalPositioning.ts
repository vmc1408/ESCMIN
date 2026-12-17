export interface ModalDragBoundsInput {
  panelRect: { left: number; top: number; width: number; height: number };
  startOffsetX: number;
  startOffsetY: number;
  deltaX: number;
  deltaY: number;
  viewportWidth: number;
  viewportHeight: number;
}

export const BASE_MODAL_Z_INDEX = 200;
export const MAX_REGULAR_MODAL_Z_INDEX = 480;
export const SYSTEM_PRIORITY_Z_THRESHOLD = 500;

export const MODAL_INTERACTIVE_TARGET_SELECTOR =
  'button, a, input, select, textarea, option, label, [role="button"], [role="combobox"], [role="listbox"], [contenteditable="true"], [data-no-drag]';

/**
 * Calcula o deslocamento (left/top) seguro mantendo o cabeçalho do modal
 * sempre acessível dentro da área visível da tela.
 */
export function computeClampedModalOffset({
  panelRect,
  startOffsetX,
  startOffsetY,
  deltaX,
  deltaY,
  viewportWidth,
  viewportHeight
}: ModalDragBoundsInput): { x: number; y: number } {
  const minVisibleHorizontal = Math.min(100, Math.max(48, panelRect.width * 0.25));
  const minLeft = minVisibleHorizontal - panelRect.width;
  const maxLeft = Math.max(minLeft, viewportWidth - minVisibleHorizontal);
  const targetLeft = Math.max(minLeft, Math.min(maxLeft, panelRect.left + deltaX));
  const clampedDeltaX = targetLeft - panelRect.left;

  const minTop = Math.min(8, panelRect.top);
  const maxTop = Math.max(minTop, viewportHeight - 56);
  const targetTop = Math.max(minTop, Math.min(maxTop, panelRect.top + deltaY));
  const clampedDeltaY = targetTop - panelRect.top;

  return {
    x: Math.round(startOffsetX + clampedDeltaX),
    y: Math.round(startOffsetY + clampedDeltaY)
  };
}

/**
 * Calcula o z-index adequado para garantir que todo modal fique no plano
 * correto (acima do Navbar, Sidebar e PageHeader) e respeite modais aninhados.
 */
export function computeElevatedModalZIndex(
  declaredZ: number,
  activeRegularModalZIndexes: number[]
): number {
  if (Number.isFinite(declaredZ) && declaredZ >= SYSTEM_PRIORITY_Z_THRESHOLD) {
    return declaredZ;
  }

  const base = Number.isFinite(declaredZ) && declaredZ >= BASE_MODAL_Z_INDEX
    ? declaredZ
    : BASE_MODAL_Z_INDEX;

  const highestActive = activeRegularModalZIndexes.reduce(
    (max, z) => (Number.isFinite(z) && z < SYSTEM_PRIORITY_Z_THRESHOLD && z > max ? z : max),
    BASE_MODAL_Z_INDEX - 1
  );

  if (highestActive >= base) {
    return Math.min(MAX_REGULAR_MODAL_Z_INDEX, highestActive + 1);
  }

  return Math.min(MAX_REGULAR_MODAL_Z_INDEX, base);
}
