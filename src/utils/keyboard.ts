import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

export const DEVTOOLS_BLOCK_ENABLED = import.meta.env.VITE_DEVTOOLS_BLOCK_ENABLED === 'true';

let detector: (typeof import('disable-devtool'))['default'] | undefined;
let reportDevTools: ((open: boolean) => void) | undefined;
let devToolsOpen = false;
let detectorOpen = false;
let debuggerOpen = false;

function reportDevToolsState(detected: boolean, source: 'detector' | 'debugger' = 'detector') {
  if (source === 'detector') detectorOpen = detected;
  else debuggerOpen = detected;
  const open = detectorOpen || debuggerOpen;
  if (open === devToolsOpen) return;
  devToolsOpen = open;
  reportDevTools?.(open);
}

export function installDevToolsDetection(onChange: (open: boolean) => void): () => void {
  reportDevTools = onChange;
  devToolsOpen = false;
  detectorOpen = false;
  debuggerOpen = false;
  const debuggerTimer = window.setInterval(() => {
    const startedAt = performance.now();
    console.clear();
    // DevTools detection relies on the debugger pause timing; keep the statement intentionally.
    // eslint-disable-next-line no-debugger
    debugger;
    reportDevToolsState(performance.now() - startedAt > 200, 'debugger');
  }, 1000);
  void import('disable-devtool')
    .then(({ default: disableDevtool }) => {
      if (reportDevTools !== onChange) return;
      detector = disableDevtool;
      if (!disableDevtool.isRunning) {
        disableDevtool({
          clearLog: true,
          disableMenu: false,
          disableSelect: false,
          disableInputSelect: false,
          disableCopy: false,
          disableCut: false,
          disablePaste: false,
          disableIframeParents: false,
          interval: 1000,
          detectors: [
            disableDevtool.DetectorType.DefineId,
            disableDevtool.DetectorType.DateToString,
            disableDevtool.DetectorType.FuncToString,
            disableDevtool.DetectorType.DebugLib,
          ],
          ignore: () => !reportDevTools,
          ondevtoolopen: () => reportDevToolsState(true),
          ondevtoolclose: () => reportDevToolsState(false),
        });
      }
      disableDevtool.isSuspend = false;
    })
    .catch((error) => console.warn('installDevToolsDetection: Không khởi tạo được bộ phát hiện DevTools.', error));
  return () => {
    if (reportDevTools !== onChange) return;
    reportDevTools = undefined;
    if (detector) detector.isSuspend = true;
    window.clearInterval(debuggerTimer);
  };
}

function isDevToolsShortcut(event: KeyboardEvent, key: string): boolean {
  const toolKey = ['i', 'j', 'c', 'k', 'e'].includes(key);
  const windowsShortcut =
    event.ctrlKey && event.shiftKey && !event.metaKey && ((toolKey && !event.altKey) || (key === 'i' && event.altKey));
  const macShortcut =
    event.metaKey && !event.ctrlKey && ((event.altKey && toolKey) || (event.shiftKey && !event.altKey && key === 'c'));
  const f12 = key === 'f12' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
  return f12 || windowsShortcut || macShortcut;
}

/** Activate custom controls once, without intercepting keys from their nested inputs. */
export function activateOnKeyboard(event: ReactKeyboardEvent<HTMLElement>): void {
  if (event.target !== event.currentTarget || event.repeat || event.nativeEvent.isComposing) return;
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  event.currentTarget.click();
}

export function installDevToolsShortcutGuard(
  blockEnabled: boolean,
  onAttempt: (shortcut: string, blocked: boolean) => void,
): () => void {
  const listenerOptions = { capture: true };
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    const code = event.code ?? '';
    const key = (code.startsWith('Key') ? code.slice(3) : event.key || code).toLowerCase();
    if (!key) return;
    if (!isDevToolsShortcut(event, key)) return;

    if (blockEnabled) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (!event.repeat) {
      const shortcut = [
        event.ctrlKey && 'Ctrl',
        event.metaKey && 'Cmd',
        event.altKey && 'Alt',
        event.shiftKey && 'Shift',
        key.toUpperCase(),
      ]
        .filter(Boolean)
        .join('+');
      onAttempt(shortcut, blockEnabled);
    }
  };
  const handleContextMenu = (_event: MouseEvent) => {
    onAttempt('ContextMenu', false);
  };
  window.addEventListener('keydown', handleKeyDown, listenerOptions);
  document.addEventListener('contextmenu', handleContextMenu, listenerOptions);

  return () => {
    window.removeEventListener('keydown', handleKeyDown, listenerOptions);
    document.removeEventListener('contextmenu', handleContextMenu, listenerOptions);
  };
}
