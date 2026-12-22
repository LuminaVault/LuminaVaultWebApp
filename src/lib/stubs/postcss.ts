/**
 * Stands in for `postcss` in the browser bundle (see `resolve.alias` in
 * vite.config.ts). `sanitize-html` imports it to filter `style` attributes, and
 * no options here allow one, so it was a whole CSS parser nobody ran.
 *
 * It throws on purpose. `sanitize-html` drops a style attribute it cannot
 * parse, so allowing `style` one day would strip it, not let it through.
 */
export function parse(): never {
	throw new Error('Style attributes are not supported: postcss is left out of the bundle.');
}
