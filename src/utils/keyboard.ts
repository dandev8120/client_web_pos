import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

/** Activate custom controls once, without intercepting keys from their nested inputs. */
export function activateOnKeyboard(event: ReactKeyboardEvent<HTMLElement>): void {
  if (event.target !== event.currentTarget || event.repeat || event.nativeEvent.isComposing) return;
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  event.currentTarget.click();
}

export function installDevToolsShortcutGuard(isProduction: boolean, onBlocked: (shortcut: string) => void): () => void {
  if (!isProduction) return () => {};

  const handleKeyDown = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();
    const inspectorShortcut = ((event.ctrlKey && event.shiftKey) || (event.metaKey && event.altKey))
      && ['i', 'j', 'c'].includes(key);
    if (key !== 'f12' && !inspectorShortcut) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) {
      const shortcut = [event.ctrlKey && 'Ctrl', event.metaKey && 'Meta', event.altKey && 'Alt', event.shiftKey && 'Shift', event.key]
        .filter(Boolean).join('+');
      onBlocked(shortcut);
    }
  };
  const handleContextMenu = (event: MouseEvent) => event.preventDefault();
  const options = { capture: true };
  window.addEventListener('keydown', handleKeyDown, options);
  document.addEventListener('contextmenu', handleContextMenu, options);

  return () => {
    window.removeEventListener('keydown', handleKeyDown, options);
    document.removeEventListener('contextmenu', handleContextMenu, options);
  };
}
