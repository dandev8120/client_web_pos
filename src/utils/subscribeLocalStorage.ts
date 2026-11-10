// Subscribe to persisted state without sharing tab-local drafts or URL navigation.
export function subscribeLocalStorage(keys: readonly string[], onChange: () => void, eventName?: string): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.storageArea && event.storageArea !== window.localStorage) return;
    if (event.key === null || keys.includes(event.key)) onChange();
  };
  window.addEventListener('storage', onStorage);
  if (eventName) window.addEventListener(eventName, onChange);
  return () => {
    window.removeEventListener('storage', onStorage);
    if (eventName) window.removeEventListener(eventName, onChange);
  };
}
