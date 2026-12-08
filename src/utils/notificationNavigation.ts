export function notificationDestination(value?: string | null) {
  if (!value || /[\\\u0000-\u001f\u007f]/.test(value)) return undefined;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

export function goToNotification(value: string | null | undefined, navigate: (path: string) => void) {
  const destination = notificationDestination(value);
  if (!destination) return;
  if (destination.startsWith('/')) navigate(destination);
  else window.location.assign(destination);
}