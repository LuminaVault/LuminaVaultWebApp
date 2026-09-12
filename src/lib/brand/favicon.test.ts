import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const layout = readFileSync(
	fileURLToPath(new URL('../../routes/+layout.svelte', import.meta.url)),
	'utf8'
);

describe('favicon', () => {
	// The scaffold favicon shipped for months without anyone noticing, because
	// a wrong tab icon looks like a loading state. Assert on the artifact, not
	// on a rendered head: the bug was a stale import, and an import is what
	// this catches.
	it('does not ship the SvelteKit scaffold logo', () => {
		expect(existsSync(fileURLToPath(new URL('../assets/favicon.svg', import.meta.url)))).toBe(
			false
		);
		expect(layout).not.toContain('$lib/assets/favicon.svg');
	});

	it('points the tab icon at the canonical Lumina mark', () => {
		expect(layout).toContain('/icons/pwa-192.png');
	});
});
