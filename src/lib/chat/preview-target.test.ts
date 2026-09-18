import { describe, expect, it } from 'vitest';
import {
	formatPreviewTarget,
	parsePreviewTarget,
	previewLabel,
	type PreviewTarget
} from './preview-target';

const cases: PreviewTarget[] = [
	{ kind: 'artifact', id: 'b3f1c2d4-0000-4000-8000-000000000001' },
	{ kind: 'vaultFile', path: 'notes/2026/plan.md' },
	{ kind: 'toolOutput', runID: 'run-abc', seq: 17 },
	{ kind: 'url', url: 'https://example.com/a/b?c=d' }
];

describe('preview addresses', () => {
	it.each(cases)('round-trips a $kind target', (target) => {
		// The address is the tab identity, the deep link and the dedupe key at
		// once, so a lossy round-trip would silently split one thing into two.
		expect(parsePreviewTarget(formatPreviewTarget(target))).toEqual(target);
	});

	it('keeps vault path structure while escaping the segments', () => {
		const address = formatPreviewTarget({ kind: 'vaultFile', path: 'a b/c&d/e.md' });
		expect(address.startsWith('lv://vault/')).toBe(true);
		expect(parsePreviewTarget(address)).toEqual({ kind: 'vaultFile', path: 'a b/c&d/e.md' });
	});

	it('addresses a URL as itself so one page cannot become two tabs', () => {
		expect(formatPreviewTarget({ kind: 'url', url: 'https://example.com' })).toBe(
			'https://example.com'
		);
	});

	it('refuses non-http schemes', () => {
		// These would otherwise reach a renderer as a "previewable URL".
		for (const address of [
			'javascript:alert(1)',
			'data:text/html,<script>alert(1)</script>',
			'file:///etc/passwd',
			'vbscript:msgbox'
		]) {
			expect(parsePreviewTarget(address)).toBeNull();
		}
	});

	it('returns null for malformed addresses rather than throwing', () => {
		// Addresses arrive from query strings and stored state; a bad one must
		// open nothing, not break the page.
		for (const address of [
			'',
			'lv://',
			'lv://artifact/',
			'lv://artifact/a/b',
			'lv://vault/',
			'lv://run/abc/event/',
			'lv://run/abc/event/not-a-number',
			'lv://run/abc/event/1/extra',
			'lv://unknown/thing',
			'not an address'
		]) {
			expect(parsePreviewTarget(address), address).toBeNull();
		}
	});

	it('labels a vault file by filename and a URL by host', () => {
		expect(previewLabel({ kind: 'vaultFile', path: 'notes/2026/plan.md' })).toBe('plan.md');
		expect(previewLabel({ kind: 'url', url: 'https://example.com/deep/path' })).toBe('example.com');
	});

	it('labels an unparseable URL with the raw string instead of throwing', () => {
		expect(previewLabel({ kind: 'url', url: 'not-a-url' })).toBe('not-a-url');
	});
});
