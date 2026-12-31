/** True when the page was opened with `?debug=1`. */
export function isDebugEnabled(): boolean {
  return new URLSearchParams(window.location.search).get('debug') === '1'
}

/** The only place that writes to the browser console, and only with `?debug=1`. */
export function debugLog(...args: unknown[]): void {
  // oxlint-disable-next-line no-console
  if (isDebugEnabled()) console.log(...args)
}
