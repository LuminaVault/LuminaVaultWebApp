<script lang="ts">
	import { tick } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import type { Todo } from '#lib/parity/types.js';
	import { dueAtFromDay, dueDay, dueLabel, isOverdue } from '#lib/tasks/todos.svelte.js';
	import { Trash2 } from '@lucide/svelte';

	let {
		todo,
		busy = false,
		onUpdate,
		onTrash
	}: {
		todo: Todo;
		busy?: boolean;
		onUpdate: (patch: { title?: string; done?: boolean; dueAt?: string }) => void;
		onTrash: () => void;
	} = $props();

	let editing = $state(false);
	let title = $state('');
	let day = $state('');
	let titleInput = $state<HTMLInputElement | null>(null);
	let editButton = $state<HTMLButtonElement | null>(null);

	const savedDay = $derived(todo.dueAt ? dueDay(todo.dueAt) : '');

	async function edit() {
		title = todo.title;
		day = savedDay;
		editing = true;
		await tick();
		titleInput?.focus();
	}

	async function close() {
		editing = false;
		await tick();
		editButton?.focus();
	}

	function save(event: SubmitEvent) {
		event.preventDefault();
		const next = title.trim();
		if (!next) return;
		const patch: { title?: string; dueAt?: string } = {};
		if (next !== todo.title) patch.title = next;
		// Only a day that changed: a todo due at 15:30 keeps its time on a rename.
		if (day && day !== savedDay) patch.dueAt = dueAtFromDay(day);
		if (Object.keys(patch).length > 0) onUpdate(patch);
		void close();
	}
</script>

<li class="border-border/70 bg-card/40 rounded-lg border px-3 py-2">
	{#if editing}
		<form class="flex flex-wrap items-center gap-2" onsubmit={save}>
			<Input
				bind:ref={titleInput}
				bind:value={title}
				class="basis-full sm:flex-1 sm:basis-40"
				aria-label="Title"
				required
				onkeydown={(event: KeyboardEvent) => event.key === 'Escape' && void close()}
			/>
			<!-- The server can change a due date but not clear one, so an existing one is required. -->
			<Input
				type="date"
				bind:value={day}
				class="w-40"
				aria-label="Due date"
				max="9999-12-31"
				required={Boolean(savedDay)}
			/>
			<Button type="submit" size="sm">Save</Button>
			<Button type="button" size="sm" variant="ghost" onclick={() => void close()}>Cancel</Button>
		</form>
	{:else}
		<div class="flex items-center gap-3">
			<input
				type="checkbox"
				class="accent-primary size-4 shrink-0"
				checked={todo.done}
				disabled={busy}
				aria-label={`Done: ${todo.title}`}
				onchange={(event) => onUpdate({ done: event.currentTarget.checked })}
			/>
			<button
				bind:this={editButton}
				type="button"
				class="min-w-0 flex-1 text-left disabled:opacity-60"
				disabled={busy}
				aria-label={`Edit ${todo.title}`}
				onclick={() => void edit()}
			>
				<span
					class={[
						'block font-medium wrap-anywhere',
						todo.done && 'text-muted-foreground line-through'
					]}>{todo.title}</span
				>
				{#if todo.dueAt}
					<span class={['text-xs', isOverdue(todo) ? 'text-destructive' : 'text-muted-foreground']}>
						{isOverdue(todo) ? 'Overdue' : 'Due'}
						{dueLabel(todo.dueAt)}
					</span>
				{/if}
			</button>
			<Button
				variant="ghost"
				size="icon-sm"
				disabled={busy}
				aria-label={`Move ${todo.title} to Trash`}
				onclick={onTrash}
			>
				<Trash2 class="size-4" />
			</Button>
		</div>
	{/if}
</li>
