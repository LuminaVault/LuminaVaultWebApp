import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ApiClient, RequestOptions } from '#lib/api/client.js';
import { APIError } from '#lib/api/errors.js';
import type { Todo } from '#lib/parity/types.js';
import { byDue, dueDay, dueLabel, isOverdue, moveDue } from './due.js';
import { TodosStore } from './todos.svelte.js';

const CREATED = '2026-01-15T08:00:00Z';
const todo = (id: string, over: Partial<Todo> = {}): Todo => ({
	id,
	title: `Todo ${id}`,
	done: false,
	createdAt: CREATED,
	...over
});

/** One mock per test; see `news-ticker.test.ts` for why. */
function storeWith(
	todos: Todo[],
	write: (path: string, options: RequestOptions) => Promise<unknown> = async () => undefined
) {
	const request = vi.fn(async (path: string, options: RequestOptions = {}) =>
		options.method ? write(path, options) : { todos: [...todos] }
	);
	const store = new TodosStore(() => ({ request }) as unknown as ApiClient);
	const writes = () => request.mock.calls.filter(([, options]) => options?.method);
	return { store, request, writes };
}

/** A write that stays unanswered until the test settles it. */
function pending() {
	let resolve!: (value: unknown) => void;
	let reject!: (reason: unknown) => void;
	const promise = new Promise<unknown>((yes, no) => {
		resolve = yes;
		reject = no;
	});
	return { promise, resolve, reject };
}

/** What the Go server sends: a message and no code. */
function httpError(status: number, message: string) {
	return APIError.httpError(
		status,
		new TextEncoder().encode(JSON.stringify({ error: { message } }))
	);
}

describe('TodosStore', () => {
	it('splits open from done', async () => {
		const { store } = storeWith([todo('a'), todo('b', { done: true })]);
		await store.load();
		expect(store.open.map((t) => t.id)).toEqual(['a']);
		expect(store.done.map((t) => t.id)).toEqual(['b']);
		expect(store.loading).toBe(false);
	});

	it('orders open todos by due date, undated last', async () => {
		const { store } = storeWith([
			todo('none'),
			todo('late', { dueAt: '2026-03-02T00:00:00Z' }),
			todo('soon', { dueAt: '2026-03-01T00:00:00Z' })
		]);
		await store.load();
		expect(store.open.map((t) => t.id)).toEqual(['soon', 'late', 'none']);
	});

	it('reports a failed load', async () => {
		const store = new TodosStore(
			() => ({ request: () => Promise.reject(new Error('offline')) }) as unknown as ApiClient
		);
		await store.load();
		expect(store.loadError).toBe('offline');
	});

	it('adds with the exact keys the server reads', async () => {
		const { store, writes } = storeWith([], async () => todo('new', { title: 'Book flight' }));
		await store.load();
		expect(await store.add('  Book flight ', '2026-03-01')).toBe(true);
		expect(writes()).toEqual([
			[
				'/v1/todos',
				{
					method: 'POST',
					bodyEncoding: 'json',
					body: { title: 'Book flight', dueAt: '2026-03-01T00:00:00Z' }
				}
			]
		]);
		expect(store.open.map((t) => t.id)).toEqual(['new']);
	});

	it('leaves dueAt out when there is no date, and sends nothing for a blank title', async () => {
		const { store, writes } = storeWith([], async () => todo('new'));
		await store.load();
		expect(await store.add('   ', '')).toBe(false);
		expect(writes()).toHaveLength(0);
		await store.add('Call home', '');
		expect(writes()[0][1]?.body).toEqual({ title: 'Call home' });
	});

	it('says why an add failed and adds nothing', async () => {
		const { store } = storeWith([], () => Promise.reject(new Error('vault is full')));
		await store.load();
		expect(await store.add('Book flight', '')).toBe(false);
		expect(store.actionError).toBe('vault is full');
		expect(store.items).toEqual([]);
	});

	it('ticks at once, then takes the answer of the server', async () => {
		const answer = pending();
		const { store, writes } = storeWith([todo('a/b')], () => answer.promise);
		await store.load();
		const saving = store.update('a/b', { done: true });
		expect(store.done.map((t) => t.id)).toEqual(['a/b']);
		expect(store.isBusy('a/b')).toBe(true);
		answer.resolve(todo('a/b', { done: true, title: 'From the server' }));
		await saving;
		expect(store.done[0].title).toBe('From the server');
		expect(store.isBusy('a/b')).toBe(false);
		expect(writes()).toEqual([
			['/v1/todos/a%2Fb', { method: 'PATCH', bodyEncoding: 'json', body: { done: true } }]
		]);
	});

	it('puts a refused change back and says why', async () => {
		const { store } = storeWith([todo('a')], () => Promise.reject(new Error('refused')));
		await store.load();
		await store.update('a', { title: 'New name' });
		expect(store.open[0].title).toBe('Todo a');
		expect(store.actionError).toBe('refused');
	});

	it('puts an error of the API client into words', async () => {
		const { store } = storeWith([todo('a')], async () => {
			throw APIError.unauthorized();
		});
		await store.load();
		await store.update('a', { done: true });
		expect(store.actionError).toBe('Session expired. Please sign in again.');
	});

	it('repeats the reason the server gives, which has no code', async () => {
		const { store } = storeWith([todo('a')], async () => {
			throw httpError(404, 'project not found');
		});
		await store.load();
		await store.update('a', { done: true });
		expect(store.actionError).toBe('project not found');
	});

	it('takes a todo that is already gone as removed', async () => {
		const { store } = storeWith([todo('a')], async () => {
			throw httpError(404, 'todo not found');
		});
		await store.load();
		await store.remove('a');
		expect(store.items).toEqual([]);
		expect(store.actionError).toBeNull();
	});

	it('drops a list that was read during a change, and reads it again', async () => {
		const answer = pending();
		const server = [todo('a')];
		const { store, request } = storeWith(server, () => answer.promise);
		await store.load();
		const adding = store.add('Second', '');
		server.push(todo('b'));
		await store.load();
		expect(store.items.map((t) => t.id)).toEqual(['a']);
		answer.resolve(todo('b'));
		await adding;
		await vi.waitFor(() => expect(store.loading).toBe(false));
		expect(store.items.map((t) => t.id)).toEqual(['a', 'b']);
		expect(request.mock.calls.filter(([, options]) => !options?.method)).toHaveLength(3);
	});

	it('reads the list again when an add may have been saved, and not when refused', async () => {
		const server: Todo[] = [];
		let status = 500;
		const { store } = storeWith(server, async () => {
			if (status === 500) server.push(todo('saved'));
			throw httpError(status, 'no');
		});
		await store.load();
		expect(await store.add('Book flight', '')).toBe(false);
		await vi.waitFor(() => expect(store.items.map((t) => t.id)).toEqual(['saved']));
		expect(store.actionError).toBe('no');
		status = 400;
		server.push(todo('unread'));
		await store.add('Book flight', '');
		expect(store.items).toHaveLength(1);
	});

	it('takes one change per todo at a time', async () => {
		const answer = pending();
		const { store, writes } = storeWith([todo('a')], () => answer.promise);
		await store.load();
		const first = store.update('a', { done: true });
		await store.update('a', { done: false });
		await store.remove('a');
		expect(writes()).toHaveLength(1);
		answer.resolve(todo('a', { done: true }));
		await first;
	});

	it('removes at once, and brings the todo back where it was when refused', async () => {
		const answer = pending();
		const { store, writes } = storeWith([todo('a'), todo('b'), todo('c')], () => answer.promise);
		await store.load();
		const removing = store.remove('b');
		expect(store.items.map((t) => t.id)).toEqual(['a', 'c']);
		answer.reject(new Error('refused'));
		await removing;
		expect(store.items.map((t) => t.id)).toEqual(['a', 'b', 'c']);
		expect(store.actionError).toBe('refused');
		expect(writes()[0]).toEqual(['/v1/todos/b', { method: 'DELETE' }]);
	});

	it('clears an old error when the next change works', async () => {
		let fail = true;
		const { store } = storeWith([todo('a')], async () => {
			if (fail) throw new Error('refused');
			return todo('a', { done: true });
		});
		await store.load();
		await store.update('a', { done: true });
		fail = false;
		await store.update('a', { done: true });
		expect(store.actionError).toBeNull();
	});
});

describe('due dates', () => {
	const zone = process.env.TZ;
	beforeAll(() => void (process.env.TZ = 'America/Los_Angeles'));
	afterAll(() => {
		if (zone === undefined) delete process.env.TZ;
		else process.env.TZ = zone;
	});

	it('uses the local day of one that has a time', () => {
		expect(dueDay('2026-03-02T02:00:00Z')).toBe('2026-03-01');
	});

	it('sorts by day, so a plain day comes after the evening before it', () => {
		const evening = todo('evening', { dueAt: '2026-03-02T02:00:00Z' });
		const plain = todo('plain', { dueAt: '2026-03-02T00:00:00Z' });
		expect([todo('none'), plain, evening].toSorted(byDue).map((t) => t.id)).toEqual([
			'evening',
			'plain',
			'none'
		]);
	});

	it('keeps the time when the day moves', () => {
		expect(moveDue('2026-03-02T02:00:00Z', '2026-03-05')).toBe('2026-03-06T02:00:00Z');
		expect(moveDue('2026-03-02T00:00:00Z', '2026-03-05')).toBe('2026-03-05T00:00:00Z');
		expect(moveDue(undefined, '2026-03-05')).toBe('2026-03-05T00:00:00Z');
	});

	it('reads a midnight UTC due date as a plain day, in any time zone', () => {
		expect(dueDay('2026-03-01T00:00:00Z')).toBe('2026-03-01');
		expect(dueDay('2026-03-01T00:00:00.000Z')).toBe('2026-03-01');
		expect(dueLabel('2026-03-01T00:00:00Z', 'en-GB')).toBe('1 Mar 2026');
	});

	it('keeps the time of one that has a time', () => {
		expect(dueLabel('2026-03-01T15:30:00Z', 'en-GB')).toMatch(/2026.*\d\d:\d\d/);
	});

	it('is overdue the day after, not on the day', () => {
		const due = todo('a', { dueAt: '2026-03-01T00:00:00Z' });
		expect(isOverdue(due, new Date(2026, 2, 1, 23, 0))).toBe(false);
		expect(isOverdue(due, new Date(2026, 2, 2, 0, 1))).toBe(true);
		expect(isOverdue({ ...due, done: true }, new Date(2026, 2, 5))).toBe(false);
		expect(isOverdue(todo('b'), new Date(2026, 2, 5))).toBe(false);
	});
});
