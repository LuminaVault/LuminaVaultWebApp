import { describe, expect, it, vi } from 'vitest';
import { APIError } from '#lib/api/errors.js';
import { PropertyRefusedError } from './properties';
import {
	cleanScope,
	cycleSort,
	emptyState,
	groupCount,
	groupKey,
	groupLabel,
	hiddenColumns,
	hideColumn,
	moveColumn,
	noteName,
	opsFor,
	queryRequest,
	runQuery,
	saveView,
	setPropertyType,
	showColumn,
	stateFromView,
	typeIsFixed,
	viewInput,
	visibleColumns,
	type PresentColumn
} from './table';

const errorBody = (message: string) =>
	new TextEncoder().encode(JSON.stringify({ error: { message } }));

const PRESENT: PresentColumn[] = [
	{ name: 'rating', type: 'number', options: [] },
	{ name: 'status', type: 'select', options: ['Doing', 'Done'] },
	{ name: 'tags', type: 'multiselect', options: [] }
];

describe('the query request', () => {
	it('trims the scope and drops what is empty', () => {
		expect(cleanScope({ folder: ' /projects/ ', tag: '#work', spaceId: ' ' })).toEqual({
			folder: 'projects',
			tag: 'work'
		});
	});

	it('sends only complete filters, at most three sorts, and the group', () => {
		const state = {
			...emptyState({ folder: 'projects' }),
			filter: [
				{ property: 'status', op: 'eq' as const, value: 'Doing' },
				{ property: 'rating', op: 'gt' as const, value: '' },
				{ property: 'due', op: 'isEmpty' as const, value: 'ignored' },
				{ property: '', op: 'eq' as const, value: 'x' }
			],
			sort: [
				{ property: 'a', dir: 'asc' as const },
				{ property: 'b', dir: 'asc' as const },
				{ property: 'c', dir: 'asc' as const },
				{ property: 'd', dir: 'asc' as const }
			],
			group: 'status'
		};
		expect(queryRequest(state, 'o:100')).toEqual({
			scope: { folder: 'projects' },
			limit: 100,
			filter: [
				{ property: 'status', op: 'eq', value: 'Doing' },
				{ property: 'due', op: 'isEmpty' }
			],
			sort: state.sort.slice(0, 3),
			group: 'status',
			cursor: 'o:100'
		});
		expect(queryRequest(emptyState({ tag: 'work' }))).toEqual({
			scope: { tag: 'work' },
			limit: 100
		});
	});

	it('round-trips a saved view', () => {
		const view = {
			id: 'v1',
			name: 'Doing',
			scope: { folder: 'projects' },
			columns: [{ property: 'status' }],
			filter: [{ property: 'status', op: 'eq' as const, value: 'Doing' }],
			sort: [{ property: 'rating', dir: 'desc' as const }],
			group: '',
			createdAt: '',
			updatedAt: ''
		};
		const state = stateFromView(view);
		expect(state.group).toBeNull();
		expect(viewInput(' Doing ', state)).toEqual({
			name: 'Doing',
			scope: { folder: 'projects' },
			columns: [{ property: 'status' }],
			filter: view.filter,
			sort: view.sort
		});
	});

	it('offers ops by type', () => {
		expect(opsFor('number')).toContain('gt');
		expect(opsFor('number')).not.toContain('contains');
		expect(opsFor('multiselect')).toContain('contains');
		expect(opsFor('checkbox')).not.toContain('gt');
	});
});

describe('requests', () => {
	it('posts the query and reads property names as sent', async () => {
		const request = vi.fn(async () => ({ rows: [], columns: [] }));
		await runQuery({ request } as never, { scope: { tag: 'work' }, limit: 100 });
		expect(request).toHaveBeenCalledWith('/v1/vault/query', {
			method: 'POST',
			body: { scope: { tag: 'work' }, limit: 100 },
			responseKeys: 'asIs'
		});
	});

	it('turns a refused query or view into the server reason', async () => {
		const refused = vi.fn(async () => {
			throw APIError.httpError(400, errorBody('unknown op "near"'));
		});
		await expect(runQuery({ request: refused } as never, { scope: {}, limit: 1 })).rejects.toEqual(
			new PropertyRefusedError('unknown op "near"')
		);
		const full = vi.fn(async () => {
			throw APIError.httpError(409, errorBody('a vault holds at most 200 views'));
		});
		await expect(
			saveView({ request: full } as never, { name: 'x', scope: { tag: 'a' } })
		).rejects.toBeInstanceOf(PropertyRefusedError);
	});

	it('creates with POST and updates with PUT', async () => {
		const request = vi.fn(async (_path: string, _options?: unknown) => ({}));
		await saveView({ request } as never, { name: 'x', scope: { tag: 'a' } });
		await saveView({ request } as never, { name: 'x', scope: { tag: 'a' } }, 'v/1');
		expect(request.mock.calls.map((c) => [c[0], (c[1] as { method: string }).method])).toEqual([
			['/v1/vault/views', 'POST'],
			['/v1/vault/views/v%2F1', 'PUT']
		]);
	});

	it('sends options only for select types', async () => {
		const request = vi.fn(async (_path: string, _options?: unknown) => ({}));
		await setPropertyType({ request } as never, 'rating', 'number', ['ignored']);
		await setPropertyType({ request } as never, 'status', 'select', ['Doing']);
		expect(request.mock.calls.map((c) => (c[1] as { body: unknown }).body)).toEqual([
			{ type: 'number' },
			{ type: 'select', options: ['Doing'] }
		]);
		expect(typeIsFixed('Tags')).toBe(true);
		expect(typeIsFixed('status')).toBe(false);
	});
});

describe('columns', () => {
	it('shows every column present until the view orders them', () => {
		expect(visibleColumns(PRESENT, []).map((c) => c.name)).toEqual(['rating', 'status', 'tags']);
		expect(hiddenColumns(PRESENT, [])).toEqual([]);
	});

	it('keeps a view order, including a column no note has any more', () => {
		const cols = visibleColumns(PRESENT, [{ property: 'status', width: 120 }, { property: 'due' }]);
		expect(cols).toEqual([
			{ name: 'status', type: 'select', options: ['Doing', 'Done'], width: 120 },
			{ name: 'due', type: 'date', options: [] }
		]);
		expect(hiddenColumns(PRESENT, [{ property: 'status' }])).toEqual(['rating', 'tags']);
	});

	it('hides, shows back and moves columns', () => {
		const hidden = hideColumn(PRESENT, [], 'status');
		expect(hidden).toEqual([{ property: 'rating' }, { property: 'tags' }]);
		expect(showColumn(hidden, 'status').map((c) => c.property)).toEqual([
			'rating',
			'tags',
			'status'
		]);
		expect(moveColumn(PRESENT, [], 'status', -1).map((c) => c.property)).toEqual([
			'status',
			'rating',
			'tags'
		]);
		expect(moveColumn(PRESENT, [], 'rating', -1).map((c) => c.property)).toEqual([
			'rating',
			'status',
			'tags'
		]);
	});

	it('cycles a header sort: ascending, descending, off', () => {
		const asc = cycleSort([], 'rating');
		expect(asc).toEqual([{ property: 'rating', dir: 'asc' }]);
		const desc = cycleSort(asc, 'rating');
		expect(desc).toEqual([{ property: 'rating', dir: 'desc' }]);
		expect(cycleSort(desc, 'rating')).toEqual([]);
		expect(cycleSort(desc, 'status')).toEqual([{ property: 'status', dir: 'asc' }]);
	});
});

describe('groups', () => {
	it('keys a date by day and empty values together', () => {
		expect(groupKey('2026-11-18T10:00:00Z', 'datetime')).toBe(groupKey('2026-11-18', 'date'));
		expect(groupKey(null, 'text')).toBe('');
		expect(groupKey([], 'multiselect')).toBe('');
		expect(groupKey(true, 'checkbox')).not.toBe(groupKey(false, 'checkbox'));
	});

	it('labels and counts groups', () => {
		expect(groupLabel(undefined, 'select')).toBe('No value');
		expect(groupLabel(true, 'checkbox')).toBe('Yes');
		expect(groupLabel(['a', 'b'], 'multiselect')).toBe('a, b');
		const groups = [{ value: 'Doing', count: 3 }, { count: 2 }];
		expect(groupCount(groups, 'Doing', 'select')).toBe(3);
		expect(groupCount(groups, null, 'select')).toBe(2);
		expect(groupCount(groups, ['a'], 'multiselect')).toBeNull();
	});

	it('names a note by its file', () => {
		expect(noteName('projects/Launch plan.md')).toBe('Launch plan');
	});
});
