/**
 * The chosen theme variant, remembered per browser.
 *
 * Deliberately shaped like `mode-watcher`, which owns the other axis: a
 * module singleton holding one value, stamped onto `<html>` as an attribute so
 * the whole cascade follows without a single component subscribing to it.
 *
 * Two things this must survive, both learned from the mode toggle:
 *
 *  - **No flash.** The attribute is stamped by an inline script in
 *    `src/app.html` before the first paint. This store adopts whatever it
 *    finds there rather than re-deciding, so hydration never repaints.
 *  - **No storage.** A private window, blocked site data or an opaque origin
 *    makes every `localStorage` access throw. Reads and writes are wrapped and
 *    the app renders the default rather than dying.
 */
import { browser } from '$app/environment';
import {
	DEFAULT_VARIANT,
	isThemeVariant,
	THEME_ATTRIBUTE,
	THEME_STORAGE_KEY,
	type ThemeVariant
} from './themes';

/** Reads the remembered choice, or the default if there is nothing usable. */
export function storedVariant(storage: Pick<Storage, 'getItem'> | undefined): ThemeVariant {
	try {
		const value = storage?.getItem(THEME_STORAGE_KEY);
		return isThemeVariant(value) ? value : DEFAULT_VARIANT;
	} catch {
		// Private windows and blocked site data throw on access, not on read.
		return DEFAULT_VARIANT;
	}
}

/** Stamps the variant onto an element, or clears it for the default.
 *
 *  The default is an absence rather than `data-lv-theme="cyan-gold"`, because
 *  `palette.css` defines it at bare `:root` with no attribute selector. Writing
 *  it would be harmless but would imply a block that does not exist. */
export function stampVariant(root: Element, variant: ThemeVariant): void {
	if (variant === DEFAULT_VARIANT) root.removeAttribute(THEME_ATTRIBUTE);
	else root.setAttribute(THEME_ATTRIBUTE, variant);
}

class ThemeVariantStore {
	#current = $state<ThemeVariant>(DEFAULT_VARIANT);

	constructor() {
		if (!browser) return;
		// Adopt what the inline script already decided. Re-reading storage here
		// would give the same answer, but going through the DOM means the store
		// and the painted page cannot disagree.
		const stamped = document.documentElement.getAttribute(THEME_ATTRIBUTE);
		this.#current = isThemeVariant(stamped) ? stamped : storedVariant(safeStorage());
	}

	get current(): ThemeVariant {
		return this.#current;
	}

	set(variant: ThemeVariant): void {
		this.#current = variant;
		if (!browser) return;
		stampVariant(document.documentElement, variant);
		try {
			safeStorage()?.setItem(THEME_STORAGE_KEY, variant);
		} catch {
			// The choice still applies to this tab; it just will not outlive it.
		}
	}
}

function safeStorage(): Storage | undefined {
	try {
		return localStorage;
	} catch {
		return undefined;
	}
}

export const themeVariant = new ThemeVariantStore();
