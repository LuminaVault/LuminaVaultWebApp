import { describe, expect, it, vi } from 'vitest';
import { APIError } from '#lib/api/errors.js';
import { NoteConflictError } from './editor';
import {
	formatValue,
	inputValue,
	loadPropertyTypes,
	parseInput,
	patchProperties,
	PropertyRefusedError,
	propertyTypes,
	safeHref,
	stripFrontmatter
} from './properties';

const errorBody = (message: string) =>
	new TextEncoder().encode(JSON.stringify({ error: { message } }));

describe('property types', () => {
	it('reads the registry, ignoring case, with reserved names and text as fallbacks', () => {
		const types = propertyTypes([
			{ name: 'Status', type: 'select', options: ['Doing', 'Done'] },
			{ name: 'due', type: 'datetime', options: [] }
		]);
		expect(types.typeOf('status')).toBe('select');
		expect(types.options('STATUS')).toEqual(['Doing', 'Done']);
		expect(types.typeOf('due')).toBe('datetime');
		expect(types.typeOf('done')).toBe('checkbox');
		expect(types.typeOf('tags')).toBe('multiselect');
		expect(types.typeOf('anything')).toBe('text');
		expect(types.options('anything')).toEqual([]);
	});

	it('is null while properties are off', async () => {
		const off = vi.fn(async () => {
			throw APIError.httpError(404, new Uint8Array());
		});
		expect(await loadPropertyTypes({ request: off } as never)).toBeNull();
		const on = vi.fn(async () => ({ types: [{ name: 'rating', type: 'number', options: [] }] }));
		expect((await loadPropertyTypes({ request: on } as never))?.typeOf('rating')).toBe('number');
		expect(on).toHaveBeenCalledWith('/v1/vault/property-types', { responseKeys: 'asIs' });
	});
});

describe('patchProperties', () => {
	type Options = { method: string; body: unknown; headers: Record<string, string> };

	it('sends set and unset with If-Match', async () => {
		const request = vi.fn<(path: string, options: Options) => Promise<object>>(async () => ({
			path: 'inbox/a b.md'
		}));
		await patchProperties({ request } as never, 'inbox/a b.md', { set: { status: 'Done' } }, 'abc');
		const [url, options] = request.mock.calls[0];
		expect(url).toBe('/v1/vault/properties?path=inbox%2Fa%20b.md');
		expect(options.method).toBe('PATCH');
		expect(options.body).toEqual({ set: { status: 'Done' } });
		expect(options.headers['If-Match']).toBe('"abc"');
	});

	it('maps 412 to a conflict and 400/422 to the server reason', async () => {
		const fail = (status: number, message = 'nope') =>
			vi.fn(async () => {
				throw APIError.httpError(status, errorBody(message));
			});
		await expect(
			patchProperties({ request: fail(412) } as never, 'a.md', { unset: ['x'] }, 's')
		).rejects.toBeInstanceOf(NoteConflictError);
		const refused = patchProperties(
			{ request: fail(422, '"rating" is a number property') } as never,
			'a.md',
			{ set: { rating: 'x' } },
			null
		);
		await expect(refused).rejects.toBeInstanceOf(PropertyRefusedError);
		await expect(refused).rejects.toThrow('"rating" is a number property');
	});
});

describe('stripFrontmatter', () => {
	it('drops a closed leading block and the blank lines after it', () => {
		expect(stripFrontmatter('---\na: 1\n---\n\n# Hi\n')).toBe('# Hi\n');
		expect(stripFrontmatter('---\r\na: 1\r\n---\r\nBody')).toBe('Body');
		expect(stripFrontmatter('﻿---\na: 1\n...\nBody')).toBe('Body');
		expect(stripFrontmatter('---\n---\nBody')).toBe('Body');
	});

	it('leaves text without a closed block alone', () => {
		expect(stripFrontmatter('# Hi\n---\na: 1\n---\n')).toBe('# Hi\n---\na: 1\n---\n');
		expect(stripFrontmatter('---\na: 1\nno close')).toBe('---\na: 1\nno close');
		expect(stripFrontmatter('----\na\n---\n')).toBe('----\na\n---\n');
	});
});

describe('values', () => {
	it('formats for display', () => {
		expect(formatValue(['a', 'b'], 'multiselect')).toBe('a, b');
		expect(formatValue(true, 'checkbox')).toBe('Yes');
		expect(formatValue(4, 'number')).toBe('4');
		expect(formatValue(null, 'text')).toBe('');
		expect(inputValue(['a', 'b'], 'multiselect')).toBe('a, b');
	});

	it('parses input by type', () => {
		expect(parseInput(' 4.5 ', 'number')).toEqual({ ok: true, value: 4.5 });
		expect(parseInput('lots', 'number').ok).toBe(false);
		expect(parseInput('#a, b, a, ', 'multiselect')).toEqual({ ok: true, value: ['a', 'b'] });
		expect(parseInput('', 'multiselect')).toEqual({ ok: true, value: [] });
		expect(parseInput('yes', 'checkbox')).toEqual({ ok: true, value: true });
		expect(parseInput('maybe', 'checkbox').ok).toBe(false);
		expect(parseInput('2026-12-01', 'date')).toEqual({ ok: true, value: '2026-12-01' });
		expect(parseInput('12/01/2026', 'date').ok).toBe(false);
		expect(parseInput('2026-12-01T10:00:00Z', 'datetime')).toEqual({
			ok: true,
			value: '2026-12-01T10:00:00Z'
		});
		expect(parseInput('javascript:alert(1)', 'url').ok).toBe(false);
		expect(parseInput('https://example.com', 'url')).toEqual({
			ok: true,
			value: 'https://example.com'
		});
		expect(parseInput('  ', 'text')).toEqual({ ok: true, value: null });
	});

	it('links only http and https', () => {
		expect(safeHref('https://a.example/x')).toBe('https://a.example/x');
		expect(safeHref('javascript:alert(1)')).toBeNull();
		expect(safeHref(3)).toBeNull();
	});
});

describe('parseInput from a number input', () => {
	it('takes the number a bound <input type="number"> hands back', () => {
		expect(parseInput(5, 'number')).toEqual({ ok: true, value: 5 });
		expect(parseInput(0, 'number')).toEqual({ ok: true, value: 0 });
	});
});
