/**
 * Reads a theme token for code that paints outside CSS (chart.js, canvas),
 * where `var(--x)` does not resolve. Read when drawing, so it matches the live
 * mode and variant; the fallback covers SSR.
 */
export function cssVar(name: string, fallback: string): string {
	if (typeof document === 'undefined') return fallback;
	return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}
