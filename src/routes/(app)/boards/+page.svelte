<script lang="ts">
	import { onMount } from 'svelte';
	import { session } from '$lib/stores/session.svelte';
	import { Button } from '$lib/components/ui/button';
	import type { components } from '$lib/types/generated/api';

	type BoardSummary = components['schemas']['KanbanBoardSummary'];
	type Board = components['schemas']['KanbanBoard'];
	let boards = $state<BoardSummary[]>([]);
	let board = $state<Board | null>(null);
	let error = $state<string | null>(null);

	onMount(() => void loadBoards());

	async function loadBoards() {
		try {
			boards = await session.api.request<BoardSummary[]>('/v1/boards');
			if (boards[0]) await selectBoard(boards[0].id);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Could not load boards.';
		}
	}

	async function selectBoard(id: string) {
		board = await session.api.request<Board>(`/v1/boards/${id}`);
	}
</script>

<div class="mx-auto max-w-[1500px]">
	<header class="flex items-end justify-between gap-4">
		<div>
			<h1 class="text-2xl font-semibold">Shared boards</h1>
			<p class="text-muted-foreground text-sm">Kanban for the active vault.</p>
		</div>
		<select
			class="border-border bg-background rounded-lg border px-3 py-2"
			onchange={(event) => selectBoard(event.currentTarget.value)}
		>
			{#each boards as summary (summary.id)}<option value={summary.id}>{summary.title}</option
				>{/each}
		</select>
	</header>
	{#if error}<p class="text-destructive mt-4" role="alert">{error}</p>{/if}
	{#if board}
		<div class="mt-6 grid auto-cols-[minmax(280px,1fr)] grid-flow-col gap-4 overflow-x-auto pb-6">
			{#each board.columns as column (column.id)}
				<section class="bg-muted/30 border-border rounded-2xl border p-3">
					<h2 class="px-2 py-1 font-semibold">
						{column.title} <span class="text-muted-foreground text-sm">{column.cards.length}</span>
					</h2>
					<div class="mt-3 space-y-3">
						{#each column.cards as card (card.id)}
							<article class="bg-background border-border rounded-xl border p-4">
								<h3 class="font-medium">{card.title}</h3>
								{#if card.body}<p class="text-muted-foreground mt-2 line-clamp-3 text-sm">
										{card.body}
									</p>{/if}
							</article>
						{/each}
					</div>
				</section>
			{/each}
		</div>
	{:else if boards.length === 0}
		<div class="mt-8 rounded-xl border border-dashed p-10 text-center">
			<p class="text-muted-foreground">No board is available.</p>
			<Button class="mt-4" onclick={loadBoards}>Retry</Button>
		</div>
	{/if}
</div>
