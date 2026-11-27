// URL contains only an allowlisted screen identifier; group openness is never persisted.
export function readNavigationLocation(fallback: string, allowed: readonly string[]) {
  try {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("pusula-view");
    return value && allowed.includes(value) ? value : fallback;
  } catch { return fallback; }
}
export function writeNavigationLocation(value: string) {
  try {
    const url = new URL(window.location.href);
    url.hash = new URLSearchParams({"pusula-view":value}).toString();
    window.history.replaceState(window.history.state, "", url);
  } catch { /* Navigation still works if browser history is unavailable. */ }
}
