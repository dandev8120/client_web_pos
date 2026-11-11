import type { KeyboardEvent } from 'react';

/** Activate custom controls once, without intercepting keys from their nested inputs. */
export function activateOnKeyboard(event: KeyboardEvent<HTMLElement>): void {
  if (event.target !== event.currentTarget || event.repeat || event.nativeEvent.isComposing) return;
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  event.currentTarget.click();
}
