/**
 * The share card is a picture of numbers, not of the vault. These tests pin
 * the omissions: whatever the response holds, highlight titles, kinds and
 * Space names never reach the SVG.
 */

import { describe, expect, it } from 'vitest';
import { sampleRecap } from './fixtures';
import { buildShareSvg, shareFilename } from './share';

describe('buildShareSvg', () => {
	const recap = sampleRecap();
	const svg = buildShareSvg(recap, 'en-US');

	it('is a standalone SVG', () => {
		expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
		expect(svg.endsWith('</svg>')).toBe(true);
	});

	it('carries the four totals, the range and the name', () => {
		for (const label of ['Captures', 'Learned', 'Asked', 'Reviewed']) {
			expect(svg).toContain(`>${label}<`);
		}
		for (const value of [4, 2, 3, 1]) expect(svg).toContain(`>${value}</text>`);
		expect(svg).toContain('Oct 10 – Oct 16');
		expect(svg).toContain('LAST 7 DAYS');
		expect(svg).toContain('LuminaVault');
		expect(svg).toContain('3 active days · 2-day streak');
	});

	it('draws a stacked segment per series per active day, and a baseline per empty one', () => {
		// Oct 15 has all four series, Oct 11 and Oct 16 two each: eight segments.
		const segments = svg.match(/<rect [^>]*fill="#(67e8f9|34d399|fbbf24|c4b5fd)"\/>/g) ?? [];
		expect(segments).toHaveLength(8);
		const baselines = svg.match(/<rect [^>]*height="2" fill="#f5f1e9"/g) ?? [];
		expect(baselines).toHaveLength(4);
	});

	it('never includes highlights, their titles, kinds or ids', () => {
		for (const highlight of recap.highlights) {
			expect(svg).not.toContain(highlight.title);
			expect(svg).not.toContain(highlight.refId);
		}
		for (const word of ['Decision', 'Preference', 'Fact', 'Note', 'Highlight', 'Achievement']) {
			expect(svg).not.toContain(word);
		}
		expect(svg).not.toContain(recap.timezone);
	});

	it('escapes what it prints', () => {
		const odd = buildShareSvg(sampleRecap({ range: '30d' }), 'en-US');
		expect(odd).toContain('LAST 30 DAYS');
		expect(odd).not.toMatch(/<(?!\/?(svg|defs|linearGradient|stop|rect|text|g|circle)\b)/);
	});
});

describe('shareFilename', () => {
	it('names the file after the range and its last day', () => {
		expect(shareFilename(sampleRecap())).toBe('luminavault-recap-7d-2026-10-16.png');
	});
});
