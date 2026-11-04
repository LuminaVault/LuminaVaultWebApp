/**
 * The registry, `palette.css` and the no-flash script have to agree.
 *
 * Three places know about a theme variant, and only one of them is TypeScript:
 * the list in `themes.ts`, the pair of blocks in `palette.css`, and the inline
 * script in `app.html` that stamps the attribute before the first paint. The
 * script cannot import anything — it runs before any module loads — so its copy
 * of the ids and keys is a literal duplicate.
 *
 * Nothing about a missing CSS block fails loudly at runtime: the variant is
 * stamped, no rule matches, and the app renders the default while the picker
 * shows the theme as selected. These read the real files so that cannot ship.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
	DEFAULT_VARIANT,
	isThemeVariant,
	THEME_ATTRIBUTE,
	THEME_STORAGE_KEY,
	themeDefinition,
	themeVariants
} from './themes';

const palette = readFileSync(fileURLToPath(new URL('./palette.css', import.meta.url)), 'utf8');
const appHtml = readFileSync(fileURLToPath(new URL('../../app.html', import.meta.url)), 'utf8');

const variants = themeVariants.filter((theme) => theme.id !== DEFAULT_VARIANT);

/** The declarations inside one selector's block. */
function block(selector: string): string | null {
	const start = palette.indexOf(selector + ' {');
	if (start === -1) return null;
	const end = palette.indexOf('}', start);
	return palette.slice(start, end);
}

function declaration(source: string, property: string): string | null {
	const match = new RegExp(`\\${''}${property}:\\s*([^;]+);`).exec(source);
	return match ? match[1].trim() : null;
}

function hexToChannels(hex: string): [number, number, number] {
	const value = hex.replace('#', '');
	return [
		parseInt(value.slice(0, 2), 16),
		parseInt(value.slice(2, 4), 16),
		parseInt(value.slice(4, 6), 16)
	];
}

describe('theme registry', () => {
	it('recognises its own ids and nothing else', () => {
		for (const theme of themeVariants) expect(isThemeVariant(theme.id)).toBe(true);
		expect(isThemeVariant('cyan-goldd')).toBe(false);
		expect(isThemeVariant(null)).toBe(false);
		expect(isThemeVariant(undefined)).toBe(false);
	});

	it('resolves every id to a definition', () => {
		for (const theme of themeVariants) {
			expect(themeDefinition(theme.id).label).toBe(theme.label);
		}
	});

	it('has unique ids and labels', () => {
		const ids = themeVariants.map((t) => t.id);
		const labels = themeVariants.map((t) => t.label);
		expect(new Set(ids).size).toBe(ids.length);
		expect(new Set(labels).size).toBe(labels.length);
	});

	it('includes the default', () => {
		expect(themeVariants.some((t) => t.id === DEFAULT_VARIANT)).toBe(true);
	});
});

describe('palette.css', () => {
	// Without both, a variant applies in one mode and silently falls back to the
	// other palette in the other — legible, but not the theme that was chosen.
	it('defines a dark and a light block for every non-default variant', () => {
		for (const theme of variants) {
			expect(
				block(`:root.dark[${THEME_ATTRIBUTE}='${theme.id}']`),
				`dark ${theme.id}`
			).not.toBeNull();
			expect(
				block(`:root:not(.dark)[${THEME_ATTRIBUTE}='${theme.id}']`),
				`light ${theme.id}`
			).not.toBeNull();
		}
	});

	// The default is bare `:root`. An attribute block for it would be dead code
	// that nothing stamps, since `stampVariant` removes the attribute instead.
	it('gives the default no attribute block', () => {
		expect(palette).not.toContain(`[${THEME_ATTRIBUTE}='${DEFAULT_VARIANT}']`);
	});

	// The motif utilities tint with the channel triplets. If a triplet drifts
	// from its hex, every glow, seam and glass edge is a different colour from
	// the text and borders beside it — subtly, in one theme only.
	it('channel triplets match their hexes, in every block', () => {
		const blocks = [
			[':root', '--lv-primary', '--lv-primary-rgb'],
			[':root', '--lv-accent', '--lv-accent-rgb'],
			[':root:not(.dark)', '--lv-primary', '--lv-primary-rgb'],
			[':root:not(.dark)', '--lv-accent', '--lv-accent-rgb'],
			...variants.flatMap((theme) => [
				[`:root.dark[${THEME_ATTRIBUTE}='${theme.id}']`, '--lv-primary', '--lv-primary-rgb'],
				[`:root.dark[${THEME_ATTRIBUTE}='${theme.id}']`, '--lv-accent', '--lv-accent-rgb'],
				[`:root:not(.dark)[${THEME_ATTRIBUTE}='${theme.id}']`, '--lv-primary', '--lv-primary-rgb'],
				[`:root:not(.dark)[${THEME_ATTRIBUTE}='${theme.id}']`, '--lv-accent', '--lv-accent-rgb']
			])
		];

		for (const [selector, hexProp, rgbProp] of blocks) {
			const source = block(selector);
			expect(source, selector).not.toBeNull();
			const hex = declaration(source!, hexProp);
			const rgb = declaration(source!, rgbProp);
			expect(hex, `${selector} ${hexProp}`).toMatch(/^#[0-9a-f]{6}$/i);
			expect(rgb, `${selector} ${rgbProp}`).not.toBeNull();
			expect(rgb!.split(/\s+/).map(Number), `${selector} ${rgbProp}`).toEqual(hexToChannels(hex!));
		}
	});

	// Also a background triplet, because the composer strip and mobile dock
	// paint with it. Dark literals there were what made those two surfaces
	// render as dark bars in light mode.
	it('defines a background triplet wherever it defines a background', () => {
		for (const selector of [
			':root',
			':root:not(.dark)',
			...variants.flatMap((t) => [
				`:root.dark[${THEME_ATTRIBUTE}='${t.id}']`,
				`:root:not(.dark)[${THEME_ATTRIBUTE}='${t.id}']`
			])
		]) {
			const source = block(selector)!;
			const hex = declaration(source, '--lv-background-base');
			const rgb = declaration(source, '--lv-background-rgb');
			expect(rgb, `${selector} --lv-background-rgb`).not.toBeNull();
			expect(rgb!.split(/\s+/).map(Number), selector).toEqual(hexToChannels(hex!));
		}
	});

	// A literal here is a colour that cannot follow the theme.
	it('leaves no hardcoded brand channels in the motif utilities', () => {
		const utilities = palette.slice(palette.indexOf('.lv-display {'));
		expect(utilities).not.toContain('101 220 229');
		expect(utilities).not.toContain('216 174 126');
		expect(utilities).not.toContain('10 15 24');
	});

	// The Muse contract asks for #0096ff behind white text, which measures about
	// 3.1:1. A user's own words are body copy, so the bubble has to clear AA.
	it('muse user bubble text clears WCAG AA in both modes', () => {
		const luminance = (hex: string) => {
			const [r, g, b] = hexToChannels(hex).map((c) => {
				const s = c / 255;
				return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * r + 0.7152 * g + 0.0722 * b;
		};
		for (const selector of [':root', ':root:not(.dark)']) {
			const source = block(selector)!;
			const bubble = declaration(source, '--muse-user-bubble');
			const text = declaration(source, '--muse-user-text');
			expect(bubble, selector).toMatch(/^#[0-9a-f]{6}$/i);
			expect(text, selector).toMatch(/^#[0-9a-f]{6}$/i);
			const [hi, lo] = [luminance(bubble!), luminance(text!)].sort((a, b) => b - a);
			expect((hi + 0.05) / (lo + 0.05), selector).toBeGreaterThanOrEqual(4.5);
		}
	});

	it('the swatch matches the palette it previews', () => {
		for (const theme of variants) {
			const dark = block(`:root.dark[${THEME_ATTRIBUTE}='${theme.id}']`)!;
			expect(declaration(dark, '--lv-primary')?.toLowerCase()).toBe(theme.swatch[0].toLowerCase());
			expect(declaration(dark, '--lv-accent')?.toLowerCase()).toBe(theme.swatch[1].toLowerCase());
		}
	});
});

describe('the no-flash script in app.html', () => {
	// It runs before any module, so it cannot import these. Duplicated literals
	// are the correct trade; an undetected drift is not.
	it('uses the same storage key and attribute as the store', () => {
		expect(appHtml).toContain(`'${THEME_STORAGE_KEY}'`);
		expect(appHtml).toContain(`'${THEME_ATTRIBUTE}'`);
	});

	it('knows every non-default variant, and only those', () => {
		const listed = /\[([^\]]*)\]\.indexOf\(v\)/.exec(appHtml)?.[1];
		expect(listed, 'could not find the id list in the inline script').toBeTruthy();
		const ids = listed!.split(',').map((s) => s.trim().replace(/'/g, ''));
		expect(ids.sort()).toEqual(variants.map((t) => t.id).sort());
	});

	it('treats the default as an absence rather than stamping it', () => {
		expect(appHtml).toContain(`v !== '${DEFAULT_VARIANT}'`);
	});
});
