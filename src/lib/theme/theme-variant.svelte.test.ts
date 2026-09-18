/**
 * The variant store, against a real DOM and a real `localStorage`.
 *
 * The behaviours worth pinning are the ones that only show up in a browser:
 * the attribute actually lands on the root element, the default is an absence
 * rather than a value, and a storage that throws does not take the app down
 * with it.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { stampVariant, storedVariant, themeVariant } from './theme-variant.svelte';
import { DEFAULT_VARIANT, THEME_ATTRIBUTE, THEME_STORAGE_KEY } from './themes';

afterEach(() => {
	document.documentElement.removeAttribute(THEME_ATTRIBUTE);
	try {
		localStorage.removeItem(THEME_STORAGE_KEY);
	} catch {
		// Nothing to clean up if storage was never reachable.
	}
});

describe('storedVariant', () => {
	it('reads a remembered choice', () => {
		expect(storedVariant({ getItem: () => 'verdant' })).toBe('verdant');
	});

	// Anything could be in storage: an older build's id, a hand-edited value, a
	// key another app took. None of them should render an unstyled page.
	it('falls back to the default for anything it does not recognise', () => {
		expect(storedVariant({ getItem: () => 'chartreuse' })).toBe(DEFAULT_VARIANT);
		expect(storedVariant({ getItem: () => null })).toBe(DEFAULT_VARIANT);
		expect(storedVariant(undefined)).toBe(DEFAULT_VARIANT);
	});

	// A private window throws on access rather than returning null, which is
	// why this is a try/catch and not a null check.
	it('survives a storage that throws', () => {
		expect(
			storedVariant({
				getItem() {
					throw new DOMException('denied', 'SecurityError');
				}
			})
		).toBe(DEFAULT_VARIANT);
	});
});

describe('stampVariant', () => {
	it('stamps a non-default variant', () => {
		const root = document.createElement('html');
		stampVariant(root, 'ember');
		expect(root.getAttribute(THEME_ATTRIBUTE)).toBe('ember');
	});

	// `palette.css` defines the default at bare `:root`, with no attribute
	// selector, so the attribute has to come off rather than be set to it.
	it('clears the attribute for the default', () => {
		const root = document.createElement('html');
		stampVariant(root, 'violet');
		stampVariant(root, DEFAULT_VARIANT);
		expect(root.hasAttribute(THEME_ATTRIBUTE)).toBe(false);
	});
});

describe('the store', () => {
	it('applies a choice to the document and remembers it', () => {
		themeVariant.set('violet');

		expect(themeVariant.current).toBe('violet');
		expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('violet');
		expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('violet');
	});

	it('going back to the default clears both', () => {
		themeVariant.set('ember');
		themeVariant.set(DEFAULT_VARIANT);

		expect(themeVariant.current).toBe(DEFAULT_VARIANT);
		expect(document.documentElement.hasAttribute(THEME_ATTRIBUTE)).toBe(false);
		expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe(DEFAULT_VARIANT);
	});
});
