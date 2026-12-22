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
import { serverReason } from '#lib/api/structured-error.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type { Todo, TodoListResponse } from '#lib/parity/types.js';
import type { components } from '#lib/types/generated/api.js';
import { byDue, dueAtFromDay } from './due.js';

type TodoCreate = components['schemas']['TodoCreateRequest'];
type TodoPatch = components['schemas']['TodoPatchRequest'];

/** The client throws an `APIError`, which is a plain object and not an `Error`. */
function reason(error: unknown, fallback: string): string {
	if (isAPIError(error)) {
		return (error.kind === 'httpError' && serverReason(error.data)) || apiErrorMessage(error);
	}
	return error instanceof Error && error.message ? error.message : fallback;
}

const isStatus = (error: unknown, matches: (status: number) => boolean) =>
	isAPIError(error) && error.kind === 'httpError' && matches(error.statusCode);

/** No clear no from the server: the change may have been saved. */
const mayHaveLanded = (error: unknown) =>
	!isAPIError(error) ||
	error.kind === 'networkFailure' ||
	error.kind === 'decodingFailed' ||
	isStatus(error, (status) => status >= 500);

export class TodosStore {
	items = $state<Todo[]>([]);
	loading = $state(true);
	/** Nothing could be read. Replaces the list. */
	loadError = $state<string | null>(null);
	/** The last change that failed. Shown beside the list. */
	actionError = $state<string | null>(null);
	adding = $state(false);
	private busy = $state<string[]>([]);

	/** Writes in flight, and how many were ever started. See `load`. */
	#writing = 0;
	#started = 0;
	#reloadAfterWrites = false;

	readonly open = $derived(this.items.filter((todo) => !todo.done).toSorted(byDue));
	readonly done = $derived(this.items.filter((todo) => todo.done));

	constructor(private readonly api: () => ApiClient) {}

	isBusy(id: string): boolean {
		return this.busy.includes(id);
	}

	/**
	 * Reads the list. An answer that overlapped a write may or may not include
	 * it, so it is dropped and the list is read again once the writes are done.
	 */
	async load(): Promise<void> {
		this.loading = true;
		this.loadError = null;
		const started = this.#started;
		const clean = this.#writing === 0;
		try {
			const response = await this.api().request<TodoListResponse>(parityEndpoints.work.todos());
			if (!clean || started !== this.#started) {
				if (this.#writing === 0) return await this.load();
				this.#reloadAfterWrites = true;
				return;
			}
			this.items = response.todos ?? [];
		} catch (error) {
			this.loadError = reason(error, 'Could not load your todos.');
		}
		this.loading = false;
	}

	/** True when it was saved, so the caller knows to clear the form. `day` may be ''. */
	async add(title: string, day: string): Promise<boolean> {
		const trimmed = title.trim();
		if (!trimmed || this.adding) return false;
		const body: TodoCreate = { title: trimmed };
		if (day) body.dueAt = dueAtFromDay(day);
		this.adding = true;
		this.begin();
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
			// Read the list again, so a retry does not make a second note.
			if (mayHaveLanded(error)) this.#reloadAfterWrites = true;
			return false;
		} finally {
			this.adding = false;
			this.end();
		}
	}

	async update(id: string, patch: TodoPatch): Promise<void> {
		const before = this.items.find((todo) => todo.id === id);
		if (!before || this.isBusy(id)) return;
		this.busy = [...this.busy, id];
		this.begin();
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
		this.begin();
		this.items = this.items.filter((todo) => todo.id !== id);
		try {
			await this.api().request<void>(parityEndpoints.work.todo(id), { method: 'DELETE' });
		} catch (error) {
			// Already gone, from another tab or the phone: that is what was asked.
			if (isStatus(error, (status) => status === 404)) return;
			this.items = this.items.toSpliced(index, 0, removed);
			this.actionError = reason(error, 'Could not move that todo to Trash.');
		} finally {
			this.release(id);
		}
	}

	private begin(): void {
		this.actionError = null;
		this.#started += 1;
		this.#writing += 1;
	}

	private end(): void {
		this.#writing -= 1;
		if (this.#writing > 0 || !this.#reloadAfterWrites) return;
		this.#reloadAfterWrites = false;
		void this.load();
	}

	private replace(id: string, next: Todo): void {
		this.items = this.items.map((todo) => (todo.id === id ? next : todo));
	}

	private release(id: string): void {
		this.busy = this.busy.filter((other) => other !== id);
		this.end();
	}
}
