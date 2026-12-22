<script lang="ts">
	import { onMount } from 'svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import TodoRow from '#lib/components/tasks/TodoRow.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import type { Todo } from '#lib/parity/types.js';
	import type { TodosStore } from '#lib/tasks/todos.svelte.js';

	let { store }: { store: TodosStore } = $props();

	let title = $state('');
	let day = $state('');
	let trashing = $state<Todo | null>(null);

	onMount(() => void store.load());

	async function add(event: SubmitEvent) {
		event.preventDefault();
		const sent = title;
		if (!(await store.add(title, day))) return;
		day = '';
		// Anything typed while it was saving is the start of the next one.
		if (title === sent) title = '';
	}

	function confirmTrash() {
		if (trashing) void store.remove(trashing.id);
		trashing = null;
	}
</script>

{#snippet row(todo: Todo)}
	<TodoRow
		{todo}
		busy={store.isBusy(todo.id)}
		onUpdate={(patch) => void store.update(todo.id, patch)}
		onTrash={() => (trashing = todo)}
	/>
{/snippet}

<section class="flex flex-col gap-3" aria-label="Todos">
	<form class="flex flex-wrap items-center gap-2" onsubmit={add}>
		<Input
			bind:value={title}
			class="min-w-48 flex-1"
			placeholder="Add a todo"
			aria-label="New todo"
			autocomplete="off"
		/>
		<Input
			type="date"
			bind:value={day}
			class="w-40"
			aria-label="Due date for the new todo"
			max="9999-12-31"
		/>
		<Button type="submit" disabled={store.adding || !title.trim()}>Add</Button>
	</form>

	{#if store.actionError}
		<p class="text-destructive text-sm" role="alert">{store.actionError}</p>
	{/if}

	<StatePanel
		loading={store.loading && store.items.length === 0}
		error={store.loadError}
		empty={store.items.length === 0}
		emptyTitle="No todos yet"
		emptyDescription="Add the first one above."
		onRetry={() => void store.load()}
	>
		{#if store.open.length > 0}
			<ul class="flex flex-col gap-2" aria-label="Open todos">
				{#each store.open as todo (todo.id)}
					{@render row(todo)}
				{/each}
			</ul>
		{:else}
			<p class="text-muted-foreground text-sm">Nothing open.</p>
		{/if}

		{#if store.done.length > 0}
			<details>
				<summary class="text-muted-foreground cursor-pointer py-1 text-sm">
					Done ({store.done.length})
				</summary>
				<ul class="mt-2 flex flex-col gap-2" aria-label="Done todos">
					{#each store.done as todo (todo.id)}
						{@render row(todo)}
					{/each}
				</ul>
			</details>
		{/if}
	</StatePanel>
</section>

<Dialog.Root bind:open={() => trashing !== null, (value) => !value && (trashing = null)}>
	<Dialog.Content class="sm:max-w-sm">
		<Dialog.Header>
			<Dialog.Title>Move this todo to Trash?</Dialog.Title>
			<Dialog.Description>
				“{trashing?.title}” is a note in your vault. The note moves to Trash with everything written
				in it.
			</Dialog.Description>
		</Dialog.Header>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (trashing = null)}>Cancel</Button>
			<Button variant="destructive" onclick={confirmTrash}>Move to Trash</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
