/**
 * The theme variants: an accent identity, orthogonal to light and dark.
 *
 * Mode and variant are two separate axes. `mode-watcher` owns the first by
 * stamping `.dark` on the root element; this owns the second by stamping
 * `data-lv-theme`. Every variant defines tokens for *both* modes, because a
 * palette tuned for a near-black surface is unreadable on a near-white one —
 * that is the whole reason `:root:not(.dark)` exists in `palette.css`.
 *
 * Adding a variant is two places: an entry here, and a matching pair of blocks
 * in `palette.css`. The unit test asserts the two agree, so a half-added theme
 * fails rather than silently rendering as the default.
 */

/** The attribute stamped on `<html>`. Also read by the no-flash inline script
 *  in `src/app.html`, which cannot import from here. */
export const THEME_ATTRIBUTE = 'data-lv-theme';

/** Where the choice is remembered. Same note as above about `app.html`. */
export const THEME_STORAGE_KEY = 'lv-theme-variant';

export type ThemeVariant = 'cyan-gold' | 'ember' | 'verdant' | 'violet';

/** The built-in palette, and the one `palette.css` defines at `:root` with no
 *  attribute selector. Stamping it is harmless but unnecessary. */
export const DEFAULT_VARIANT: ThemeVariant = 'cyan-gold';

export interface ThemeDefinition {
	id: ThemeVariant;
	label: string;
	/** One line, shown under the label in Appearance. */
	description: string;
	/** `[primary, accent]` in dark mode, for the swatch in the picker. These
	 *  are for the preview dot only — the real values live in CSS, because the
	 *  tokens have to resolve before any JavaScript runs. */
	swatch: [string, string];
}

export const themeVariants: readonly ThemeDefinition[] = [
	{
		id: 'cyan-gold',
		label: 'Memory Keeper',
		description: 'The vault default. Obsidian and navy, cyan light, archive gold.',
		swatch: ['#65dce5', '#d8ae7e']
	},
	{
		id: 'ember',
		label: 'Ember',
		description: 'Warm and low. Ember orange against a banked fire.',
		swatch: ['#ff6b3d', '#ffc857']
	},
	{
		id: 'verdant',
		label: 'Verdant',
		description: 'Growing things. Emerald and lime on deep moss.',
		swatch: ['#34d399', '#a3e635']
	},
	{
		id: 'violet',
		label: 'Violet',
		description: 'Quiet and late. Soft violet with a fuchsia edge.',
		swatch: ['#a78bfa', '#f0abfc']
	}
];

export function isThemeVariant(value: unknown): value is ThemeVariant {
	return themeVariants.some((theme) => theme.id === value);
}

export function themeDefinition(id: ThemeVariant): ThemeDefinition {
	// Non-null: `id` is the union, and the list covers it. The test asserts it.
	return themeVariants.find((theme) => theme.id === id)!;
}
