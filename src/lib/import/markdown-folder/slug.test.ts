/**
 * The same table as the Go `TestSlugVectors`
 * (LuminaVaultServerV2 internal/modules/imports/slug_vectors_test.go). If the
 * server's rules change, both change together, or the dry run starts
 * predicting paths the server does not write.
 */

import { describe, expect, it } from 'vitest';
import { pathExtension, safePath, spaceSlug } from './slug';

const SPACES: Record<string, string> = {
	World: 'world',
	'Lore & Legends': 'lore-legends',
	My_Vault: 'my-vault',
	Café: 'café',
	'Ünïcödé Notes': 'ünïcödé-notes',
	'🚀': 'imported',
	A: 'imported',
	['x'.repeat(40)]: 'x'.repeat(31),
	'  2024 Journal  ': '2024-journal'
};

const PATHS: Record<string, string> = {
	'Lore/The Last Light.md': 'world/lore/the-last-light.md',
	'My Note [draft].md': 'world/my-note-draft.md',
	'a/../b.md': 'world/a/b.md',
	'Bible v0.1.md': 'world/bible-v0.1.md',
	README: 'world/readme.md',
	'🚀.md': 'world/x.md',
	'notes.txt': 'world/notes.md',
	'Ćwiczenia/Zażółć.md': 'world/ćwiczenia/zażółć.md',
	'Daily/2024-01-01.md': 'world/daily/2024-01-01.md',
	'snake_case_name.md': 'world/snake_case_name.md'
};

describe('server slug parity', () => {
	it.each(Object.entries(SPACES))('spaceSlug(%j) is %j', (input, want) => {
		expect(spaceSlug(input)).toBe(want);
	});

	it.each(Object.entries(PATHS))('safePath("world", %j) is %j', (input, want) => {
		expect(safePath('world', input)).toBe(want);
	});
});

describe('pathExtension', () => {
	it('reads the last dot of the name, never a leading or trailing one', () => {
		expect(pathExtension('a.md')).toBe('md');
		expect(pathExtension('Bible v0.1.md')).toBe('md');
		expect(pathExtension('.draft')).toBe('');
		expect(pathExtension('trailing.')).toBe('');
		expect(pathExtension('README')).toBe('');
	});
});
