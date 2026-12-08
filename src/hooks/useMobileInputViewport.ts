import { useEffect, useRef } from 'react';

const editable = (element: Element | null): element is HTMLElement =>
  element instanceof HTMLElement &&
  element.matches(
    'input:not([readonly]):not([disabled]),textarea:not([readonly]):not([disabled]),[contenteditable="true"]',
  );

export function useMobileInputViewport(route: string) {
  const finishRef = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    const viewport = window.visualViewport;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!viewport || !meta || !window.matchMedia('(pointer: coarse)').matches) return;
    let baseline: number | undefined;
    let pinched = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let restoreTimer: ReturnType<typeof setTimeout> | undefined;
    let original: string | undefined;
    const restore = () => {
      if (original !== undefined) meta.content = original;
      original = undefined;
    };
    const finish = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (editable(document.activeElement)) return;
        const reset = baseline !== undefined && baseline <= 1.05 && viewport.scale > baseline + 0.05 && !pinched;
        baseline = undefined;
        if (!reset) return;
        restore();
        original = meta.content;
        const content = original.replace(/(?:minimum|maximum)-scale\s*=\s*[^,;]+[,;]?/gi, '');
        // Release the temporary constraint immediately after Safari applies the input-zoom reset.
        meta.content = `${content}, minimum-scale=1, maximum-scale=1`;
        clearTimeout(restoreTimer);
        restoreTimer = setTimeout(restore, 100);
      }, 250);
    };
    const focus = (event: FocusEvent) => {
      if (!editable(event.target instanceof Element ? event.target : null)) return;
      clearTimeout(timer);
      clearTimeout(restoreTimer);
      restore();
      if (baseline === undefined) {
        baseline = viewport.scale;
        pinched = false;
      }
    };
    const touch = (event: TouchEvent) => {
      if (event.touches.length > 1) {
        pinched = true;
        clearTimeout(restoreTimer);
        restore();
      }
    };
    const outside = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (
        editable(document.activeElement) &&
        target &&
        !target.closest(
          'input,textarea,select,[contenteditable="true"],.ant-select,.ant-select-dropdown,.ant-picker,.ant-picker-dropdown',
        )
      ) {
        document.activeElement.blur();
      }
    };
    finishRef.current = () => {
      if (editable(document.activeElement)) {
        document.activeElement.blur();
      }
      finish();
    };
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', finish);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('touchstart', touch, { passive: true });
    return () => {
      clearTimeout(timer);
      clearTimeout(restoreTimer);
      restore();
      finishRef.current = undefined;
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', finish);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('touchstart', touch);
    };
  }, []);
  useEffect(() => {
    finishRef.current?.();
  }, [route]);
}
