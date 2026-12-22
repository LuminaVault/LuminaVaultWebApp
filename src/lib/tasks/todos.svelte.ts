/**
 * The todo list on `/tasks`.
 *
 * A change shows at once and is put back, with a reason, when the server
 * refuses it. One change per todo at a time: a second click while the first is
 * in flight would race it, and the later answer is not always the later click.
 *
 * On the server a todo is a note with a todo flag, so removing one moves that
 * note to Trash. A due date can be changed there but not cleared.
 */
import type { ApiClient } from '#lib/api/client.js';
import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import { formatDateTime } from '#lib/parity/format.js';
import type { Todo, TodoListResponse } from '#lib/parity/types.js';
import type { components } from '#lib/types/generated/api.js';

type TodoCreate = components['schemas']['TodoCreateRequest'];
type TodoPatch = components['schemas']['TodoPatchRequest'];

const MIDNIGHT_UTC = /T00:00(:00(\.0+)?)?Z$/;

/** The server keeps a date without a time as midnight UTC. */
export function dueAtFromDay(day: string): string {
	return `${day}T00:00:00Z`;
}

function localDay(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The day a todo is due, `YYYY-MM-DD`: what a date input wants. */
export function dueDay(dueAt: string): string {
	return MIDNIGHT_UTC.test(dueAt) ? dueAt.slice(0, 10) : localDay(new Date(dueAt));
}

/** Read in UTC when it is a plain day, or it slips to the day before west of London. */
export function dueLabel(dueAt: string, locale?: string): string {
	if (!MIDNIGHT_UTC.test(dueAt)) {
		return locale
			? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
					new Date(dueAt)
				)
			: formatDateTime(dueAt);
	}
	return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
		new Date(dueAt)
	);
}

export function isOverdue(todo: Todo, now = new Date()): boolean {
	return !todo.done && Boolean(todo.dueAt) && dueDay(todo.dueAt as string) < localDay(now);
}

/** The client throws an `APIError`, which is a plain object and not an `Error`. */
function reason(error: unknown, fallback: string): string {
	if (isAPIError(error)) return apiErrorMessage(error);
	return error instanceof Error && error.message ? error.message : fallback;
}

export class TodosStore {
	items = $state<Todo[]>([]);
	loading = $state(true);
	/** Nothing could be read. Replaces the list. */
	loadError = $state<string | null>(null);
	/** The last change that failed. Shown beside the list. */
	actionError = $state<string | null>(null);
	adding = $state(false);
	private busy = $state<string[]>([]);

	readonly open = $derived(
		this.items
			.filter((todo) => !todo.done)
			.toSorted((a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'))
	);
	readonly done = $derived(this.items.filter((todo) => todo.done));

	constructor(private readonly api: () => ApiClient) {}

	isBusy(id: string): boolean {
		return this.busy.includes(id);
	}

	async load(): Promise<void> {
		this.loading = true;
		this.loadError = null;
		try {
			const response = await this.api().request<TodoListResponse>(parityEndpoints.work.todos());
			this.items = response.todos ?? [];
		} catch (error) {
			this.loadError = reason(error, 'Could not load your todos.');
		} finally {
			this.loading = false;
		}
	}

	/** True when it was saved, so the caller knows to clear the form. `day` may be ''. */
	async add(title: string, day: string): Promise<boolean> {
		const trimmed = title.trim();
		if (!trimmed || this.adding) return false;
		const body: TodoCreate = { title: trimmed };
		if (day) body.dueAt = dueAtFromDay(day);
		this.adding = true;
		this.actionError = null;
		try {
			const created = await this.api().request<Todo>(parityEndpoints.work.todos(), {
				method: 'POST',
				bodyEncoding: 'json',
				body
			});
			this.items = [...this.items, created];
			return true;
		} catch (error) {
			this.actionError = reason(error, 'Could not add that todo.');
			return false;
		} finally {
			this.adding = false;
		}
	}

	async update(id: string, patch: TodoPatch): Promise<void> {
		const before = this.items.find((todo) => todo.id === id);
		if (!before || this.isBusy(id)) return;
		this.busy = [...this.busy, id];
		this.actionError = null;
		this.replace(id, { ...before, ...patch });
		try {
			this.replace(
				id,
				await this.api().request<Todo>(parityEndpoints.work.todo(id), {
					method: 'PATCH',
					bodyEncoding: 'json',
					body: patch
				})
			);
		} catch (error) {
			this.replace(id, before);
			this.actionError = reason(error, 'Could not save that change.');
		} finally {
			this.release(id);
		}
	}

	async remove(id: string): Promise<void> {
		const index = this.items.findIndex((todo) => todo.id === id);
		if (index < 0 || this.isBusy(id)) return;
		const removed = this.items[index];
		this.busy = [...this.busy, id];
		this.actionError = null;
		this.items = this.items.filter((todo) => todo.id !== id);
		try {
			await this.api().request<void>(parityEndpoints.work.todo(id), { method: 'DELETE' });
		} catch (error) {
			this.items = this.items.toSpliced(index, 0, removed);
			this.actionError = reason(error, 'Could not move that todo to Trash.');
		} finally {
			this.release(id);
		}
	}

	private replace(id: string, next: Todo): void {
		this.items = this.items.map((todo) => (todo.id === id ? next : todo));
	}

	private release(id: string): void {
		this.busy = this.busy.filter((other) => other !== id);
	}
}
