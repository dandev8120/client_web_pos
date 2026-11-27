import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

let detector: typeof import('disable-devtool')['default'] | undefined;
let reportDevTools: ((open: boolean) => void) | undefined;

export function installDevToolsDetection(onChange: (open: boolean) => void): () => void {
  reportDevTools = onChange;
  let blockTimer: number | undefined;
  void import('disable-devtool').then(({ default: disableDevtool }) => {
    if (reportDevTools !== onChange) return;
    detector = disableDevtool;
    if (!disableDevtool.isRunning) {
      disableDevtool({
        clearLog: false,
        disableMenu: false,
        disableIframeParents: false,
        interval: 1000,
        detectors: [disableDevtool.DetectorType.DefineId, disableDevtool.DetectorType.DateToString, disableDevtool.DetectorType.FuncToString, disableDevtool.DetectorType.DebugLib],
        ignore: () => !reportDevTools,
        ondevtoolopen: () => {
          reportDevTools?.(true);
          blockTimer = window.setTimeout(() => {
            if (reportDevTools) window.location.replace('about:blank');
          }, 150);
        },
        ondevtoolclose: () => reportDevTools?.(false),
      });
    }
    disableDevtool.isSuspend = false;
  }).catch(error => console.warn('installDevToolsDetection: Không khởi tạo được bộ phát hiện DevTools.', error));
  return () => {
    if (reportDevTools !== onChange) return;
    reportDevTools = undefined;
    if (detector) detector.isSuspend = true;
    if (blockTimer !== undefined) window.clearTimeout(blockTimer);
  };
}

/** Activate custom controls once, without intercepting keys from their nested inputs. */
export function activateOnKeyboard(event: ReactKeyboardEvent<HTMLElement>): void {
  if (event.target !== event.currentTarget || event.repeat || event.nativeEvent.isComposing) return;
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  event.currentTarget.click();
}

export function installDevToolsShortcutGuard(
  isProduction: boolean,
  onAttempt: (shortcut: string, blocked: boolean) => void,
): () => void {
  const listenerOptions = { capture: true };
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    const key = (event.code.startsWith('Key') ? event.code.slice(3) : event.key).toLowerCase();
    const toolKey = ['i', 'j', 'c', 'k', 'e'].includes(key);
    const windowsShortcut = event.ctrlKey && event.shiftKey && !event.metaKey
      && ((toolKey && !event.altKey) || (key === 'i' && event.altKey));
    const macShortcut = event.metaKey && !event.ctrlKey
      && ((event.altKey && toolKey) || (event.shiftKey && !event.altKey && key === 'c'));
    const f12 = key === 'f12' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    if (!f12 && !windowsShortcut && !macShortcut) return;

    if (isProduction) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (!event.repeat) {
      const shortcut = [event.ctrlKey && 'Ctrl', event.metaKey && 'Cmd', event.altKey && 'Alt', event.shiftKey && 'Shift', key.toUpperCase()]
        .filter(Boolean).join('+');
      onAttempt(shortcut, isProduction);
    }
  };
  const handleContextMenu = (event: MouseEvent) => {
    if (isProduction) event.preventDefault();
    onAttempt('ContextMenu', isProduction);
  };
  window.addEventListener('keydown', handleKeyDown, listenerOptions);
  document.addEventListener('contextmenu', handleContextMenu, listenerOptions);

  return () => {
    window.removeEventListener('keydown', handleKeyDown, listenerOptions);
    document.removeEventListener('contextmenu', handleContextMenu, listenerOptions);
  };
}
