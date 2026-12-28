/**
 * Two files set `Permissions-Policy`: the server hook for pages, and `_headers`
 * for static files. They have to agree, or dictation depends on which one answered.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (path: string) =>
	readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), 'utf8');

describe('Permissions-Policy', () => {
	const hook = /'Permissions-Policy', '([^']+)'/.exec(read('src/hooks.server.ts'))?.[1];
	const headers = /^\s*Permissions-Policy: (.+)$/m.exec(read('_headers'))?.[1];

	it('lets our own pages use the microphone, and blocks the camera and location', () => {
		expect(hook).toBe('geolocation=(), camera=(), microphone=(self)');
	});

	it('is the same in _headers', () => {
		expect(headers).toBe(hook);
	});
});
