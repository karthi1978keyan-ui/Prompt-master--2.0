export function trackEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): void {
  try {
    const win = window as unknown as {
      gtag?: (...args: unknown[]) => void;
    };
    if (typeof win.gtag === 'function') {
      win.gtag('event', eventName, params ?? {});
    }
  } catch {
    // Ignore analytics errors silently
  }
}
