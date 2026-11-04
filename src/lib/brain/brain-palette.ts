// HER-235 3D viz — brand-aligned color ramp for the brain cluster. Activity
// (0 = cold/low, 1 = hot/recent) maps cyan → pale cyan → gold over the app's
// own palette so the viz reads native, not like the magenta reference clone.

type RGB = { r: number; g: number; b: number };

function hexToRgb(hex: string): RGB {
	const h = hex.replace('#', '').trim();
	const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
	return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function cssVar(name: string, fallback: string): string {
	if (typeof document === 'undefined') return fallback;
	const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	return v || fallback;
}

/** Reads the theme tokens once so the ramp matches the live app palette. */
export function brainPalette() {
	return {
		void: cssVar('--lv-background-base', '#0a0f18'),
		cold: hexToRgb(cssVar('--lv-primary', '#65dce5')), // cyan — low activity
		mid: hexToRgb(cssVar('--lv-secondary', '#a3f0ee')), // pale cyan — mid
		hot: hexToRgb(cssVar('--lv-accent', '#d8ae7e')) // gold — high activity
	};
}

function lerp(a: number, b: number, t: number): number {
	return Math.round(a + (b - a) * t);
}
function mix(a: RGB, b: RGB, t: number): RGB {
	return { r: lerp(a.r, b.r, t), g: lerp(a.g, b.g, t), b: lerp(a.b, b.b, t) };
}
function toHex(c: RGB): string {
	return '#' + [c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

const P = {
	cold: { r: 0, g: 212, b: 255 },
	mid: { r: 124, g: 92, b: 255 },
	hot: { r: 245, g: 158, b: 11 }
};

/**
 * Color for a node given its activity. Two-stop ramp (cold→mid→hot). Pass the
 * palette from `brainPalette()` to honor theme overrides, else uses defaults.
 */
export function activityColor(activity: number, palette = P): string {
	const t = Math.min(1, Math.max(0, activity));
	const c =
		t < 0.5
			? mix(palette.cold, palette.mid, t / 0.5)
			: mix(palette.mid, palette.hot, (t - 0.5) / 0.5);
	return toHex(c);
}

/** Log-normalized node radius from `score` (mirrors the iOS importance curve). */
export function radiusForScore(score: number): number {
	const norm = Math.min(1, Math.log1p(Math.max(0, score)) / Math.log1p(100));
	return 2 + norm * 8;
}

/** Fallback activity when the server predates the field: recency of `createdAt`. */
export function activityFromCreatedAt(createdAt: string): number {
	const ageDays = (Date.now() - new Date(createdAt).getTime()) / 86_400_000;
	return Math.min(1, Math.max(0, 1 - ageDays / 90));
}
