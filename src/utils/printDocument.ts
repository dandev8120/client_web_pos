/** Replace a same-origin print window's document while preserving its markup and styles. */
export function renderPrintDocument(target: Document, markup: string): void {
  const parsed = new DOMParser().parseFromString(markup, 'text/html');
  const root = target.importNode(parsed.documentElement, true);
  target.replaceChild(root, target.documentElement);
}
